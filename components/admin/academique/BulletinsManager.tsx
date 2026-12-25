'use client'

import React, { useState, useRef, useEffect, useTransition, useMemo } from 'react'
import { saveBulletinPrimaryGrades, saveBulletinSecondaryGrades } from '@/app/actions/academique'
import { updateSchoolReentryDate } from '@/app/actions/parametres'
import { saveClassTitulaireByName } from '@/app/actions/classes'
import html2canvas from 'html2canvas'
import { jsPDF } from 'jspdf'
import { createClient } from '@/lib/supabase/client'
import { sortClasses } from '@/lib/classes'
import { ShieldCheck, FileDown, GraduationCap, Loader2, Printer, Send } from 'lucide-react'
import toast from 'react-hot-toast'
import { isCapacitorNative, saveOrShareBlob, triggerPrintOrNotify } from '@/lib/mobile-file-share'
import {
  getCoefficientForSubject,
  detectClassSeriesKey,
  LYCEE_SERIES_CONFIG,
  getPrimarySubjectMaxScore,
  isPrimarySubjectAllowedForClass,
  resolvePrimarySubjectMaxScore,
  calculateCollegeAnnualAverage,
  calculateLyceeAnnualAverage,
  computePrimaryMonthClassRanks,
  computeSecondaryClassRanks,
  assignAlphabeticalTieRanks,
  compareStudentNamesAlpha,
} from '@/lib/academic-curriculum'
import {
  formatAcademicYearDisplay,
  getDefaultSchoolReentryDate,
  getDynamicAcademicYear,
} from '@/lib/academic-year'
import {
  buildStudentBulletinData,
  computeStudentSecondaryTermAverage,
  type BuiltBulletinData,
} from '@/lib/bulletin-builder'
import {
  createEmptyPrimaryBulletinExtras,
  getPrimaryTrimesterObservations,
  isObservationPositive,
  mapSubjectsToPrimaryBulletinTemplate,
  parsePrimaryBulletinInfoRecord,
  sumPrimaryBulletinCoefs,
  type PrimaryBulletinExtras,
} from '@/lib/primary-bulletin-template'

type ClassItem = { id: string; name: string; level?: string }
type StudentItem = { id: string; last_name: string; first_name: string; matricule: string; class_id: string; enrollment_date?: string | null }
type SubjectItem = { id: string; name: string; cycle: string; category: string | null; coefficient: number }

type PrimaryGradeItem = { student_id: string; subject_id: string; month_number: number; score: number; max_score?: number | null }
type SecondaryGradeItem = { student_id: string; subject_id: string; term: string; class_score: number | null; comp_score: number | null }

type Props = {
  classes: ClassItem[]
  students: StudentItem[]
  subjects: SubjectItem[]
  primaryGrades: PrimaryGradeItem[]
  secondaryGrades: SecondaryGradeItem[]
  primaryRanks?: any[]
  primaryInfo?: any[]
  schoolName: string
  schoolLogo?: string | null
  schoolStamp?: string | null
  schoolSignature?: string | null
  schoolDirector?: string | null
  schoolCity?: string | null
  schoolPhone?: string | null
  schoolId: string
  schoolReentryDate?: string | null
  teacherByClassId?: Record<string, string>
  staffNames?: string[]
}

export function BulletinsManager({
  classes,
  students,
  subjects,
  primaryGrades,
  secondaryGrades,
  primaryRanks,
  primaryInfo,
  schoolName,
  schoolLogo,
  schoolStamp,
  schoolSignature,
  schoolDirector,
  schoolCity,
  schoolPhone,
  schoolId,
  schoolReentryDate,
  teacherByClassId = {},
  staffNames = [],
}: Props) {
  const [selectedLevel, setSelectedLevel] = useState<string>('')
  const [selectedClass, setSelectedClass] = useState<string>('')
  const [selectedTerm, setSelectedTerm] = useState<string>('1er_trimestre')
  const [selectedStudent, setSelectedStudent] = useState<string>('')

  const [isPending, startTransition] = useTransition()
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [publishStatus, setPublishStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [isPrintingAllClass, setIsPrintingAllClass] = useState(false)
  const [isPublishingClass, setIsPublishingClass] = useState(false)
  const [isDownloadingSinglePdf, setIsDownloadingSinglePdf] = useState(false)
  const [stampText, setStampText] = useState(schoolName.toUpperCase())

  useEffect(() => {
    setStampText(schoolName.toUpperCase())
  }, [schoolName])

  // Titre officiel de l'école (défini dans Paramètres, ex: Complexe Scolaire EPL LE ROI)
  const getDisplaySchoolTitle = () => {
    return schoolName || 'ÉTABLISSEMENT SCOLAIRE';
  };
  const currentAcademicYear = getDynamicAcademicYear('-');
  const academicYearDisplay = formatAcademicYearDisplay(currentAcademicYear);

  const [reentryDateValue, setReentryDateValue] = useState<string>(
    () => (schoolReentryDate && schoolReentryDate.trim()) || getDefaultSchoolReentryDate(currentAcademicYear)
  )
  const [classTeacherOverrides, setClassTeacherOverrides] = useState<Record<string, string>>({})

  useEffect(() => {
    if (typeof window === 'undefined' || !schoolId) return
    const stored = window.localStorage.getItem(`scogestia_reentry_${schoolId}`)
    if (stored && stored.trim() && (!schoolReentryDate || schoolReentryDate === getDefaultSchoolReentryDate(currentAcademicYear))) {
      setReentryDateValue(stored.trim())
    }
  }, [schoolId, schoolReentryDate, currentAcademicYear])

  const effectiveTeacherByClassId = useMemo(
    () => ({ ...teacherByClassId, ...classTeacherOverrides }),
    [teacherByClassId, classTeacherOverrides]
  )

  const handleGlobalReentryDateBlur = async (val: string) => {
    const clean = val.trim() || getDefaultSchoolReentryDate(currentAcademicYear)
    setReentryDateValue(clean)
    if (typeof window !== 'undefined' && schoolId) {
      window.localStorage.setItem(`scogestia_reentry_${schoolId}`, clean)
    }
    await updateSchoolReentryDate(clean)
  }

  const persistClassTitulaire = async (classId: string, val: string) => {
    if (!classId) return
    const clean = val.trim()
    setClassTeacherOverrides(prev => ({ ...prev, [classId]: clean }))
    await saveClassTitulaireByName(classId, clean)
  }

  // Local state for interactive editing
  const [localPrimGrades, setLocalPrimGrades] = useState<Record<string, string>>({})
  const [localPrimRanks, setLocalPrimRanks] = useState<Record<number, string>>({})
  const [localPrimInfo, setLocalPrimInfo] = useState<{ appreciation: string, decision: string }>({ appreciation: '', decision: '' })
  const [localPrimExtras, setLocalPrimExtras] = useState<PrimaryBulletinExtras>(createEmptyPrimaryBulletinExtras())
  const [primaryScale, setPrimaryScale] = useState<10 | 20>(20)

  const [localSecGrades, setLocalSecGrades] = useState<Record<string, { cScore: string, compScore: string }>>({})
  const [secAppr, setSecAppr] = useState<Record<string, string>>({})
  const [secTeachers, setSecTeachers] = useState<Record<string, string>>({})
  const [secFooterInfo, setSecFooterInfo] = useState<{ appreciation: string, decision: string }>({ appreciation: '', decision: '' })
  const [secRank, setSecRank] = useState<string>('')
  const [secTotalStudents, setSecTotalStudents] = useState<string>('')
  const [secStats, setSecStats] = useState<{ min: string, max: string, annual: string, t1: string, t2: string, annual_t3: string }>({ min: '', max: '', annual: '', t1: '', t2: '', annual_t3: '' })

  const printRef = useRef<HTMLDivElement>(null)

  const availableClasses = sortClasses(classes.filter(c => {
    if (!selectedLevel) return false;
    const full = ((c.level || '') + ' ' + (c.name || '')).toLowerCase();

    if (selectedLevel === 'maternelle') {
      return ['s1', 's2', 'section1', 'section2', 'maternelle', 'ps', 'ms', 'gs'].some(k => full.includes(k));
    }
    if (selectedLevel === 'primaire') {
      return ['cp1', 'cp2', 'cp', 'ce1', 'ce2', 'ce', 'cm1', 'cm2', 'cm', 'ci', 'primaire'].some(k => full.includes(k));
    }
    if (selectedLevel === 'college') {
      return ['6eme', '6ème', '5eme', '5ème', '4eme', '4ème', '3eme', '3ème', 'college', 'collège', '6e', '5e', '4e', '3e'].some(k => full.includes(k));
    }
    if (selectedLevel === 'lycee') {
      return ['2nde', 'seconde', '1ere', '1ère', 'premiere', 'tle', 'terminale', 'lycee', 'lycée'].some(k => full.includes(k));
    }
    if (selectedLevel === 'secondaire') {
      return ['6eme', '6ème', '5eme', '5ème', '4eme', '4ème', '3eme', '3ème', 'college', 'collège', '2nde', 'seconde', '1ere', '1ère', 'tle', 'terminale', 'lycee', 'lycée', 'secondaire'].some(k => full.includes(k));
    }
    return false;
  }))
  const availableStudents = selectedClass ? students.filter(s => s.class_id === selectedClass) : []
  const student = students.find(s => s.id === selectedStudent)
  const cls = classes.find(c => c.id === selectedClass)

  // Calcul automatique du classement de toute la classe pour le Primaire (pour chaque mois de 1 à 9)
  const computedPrimaryRanks = useMemo(() => {
    if (selectedLevel !== 'primaire' && selectedLevel !== 'maternelle') return {}
    return computePrimaryMonthClassRanks({
      students: availableStudents,
      primaryGrades,
      subjects,
      className: cls?.name,
      classLevel: cls?.level,
      localScoresOverride: localPrimGrades,
      activeStudentId: student?.id,
    })
  }, [availableStudents, primaryGrades, subjects, cls, localPrimGrades, student?.id, selectedLevel])

  // Calcul automatique du classement de toute la classe pour le Secondaire (Collège / Lycée)
  const computedSecondaryRanks = useMemo(() => {
    if (selectedLevel === 'primaire' || selectedLevel === 'maternelle') {
      return { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 }
    }
    return computeSecondaryClassRanks({
      students: availableStudents,
      secondaryGrades,
      subjects,
      className: cls?.name,
      classLevel: cls?.level,
      term: selectedTerm,
      localScoresOverride: localSecGrades,
      activeStudentId: student?.id,
    })
  }, [availableStudents, secondaryGrades, subjects, cls, selectedTerm, localSecGrades, student?.id, selectedLevel])


  // Initialize local state when student changes
  useEffect(() => {
    if (!student) return
    if (selectedLevel === 'primaire' || selectedLevel === 'maternelle') {
      const newPrim: Record<string, string> = {}
      primaryGrades.forEach(g => {
        if (g.student_id === student.id) {
          newPrim[`${g.subject_id}_${g.month_number}`] = g.score.toString()
        }
      })
      setLocalPrimGrades(newPrim)

      const newRanks: Record<number, string> = {}
      if (primaryRanks) {
        primaryRanks.forEach(r => {
          if (r.student_id === student.id) {
            newRanks[r.month_number] = r.rank_text || ''
          }
        })
      }
      setLocalPrimRanks(newRanks)

      if (primaryInfo) {
        const info = primaryInfo.find(i => i.student_id === student.id)
        const parsed = parsePrimaryBulletinInfoRecord(info)
        setLocalPrimInfo({
          appreciation: parsed.appreciation,
          decision: parsed.decision,
        })
        setLocalPrimExtras({
          ...parsed.extras,
          scale: parsed.extras.scale || primaryScale,
        })
      } else {
        setLocalPrimInfo({ appreciation: '', decision: '' })
        setLocalPrimExtras(createEmptyPrimaryBulletinExtras())
      }
    } else {
      const newSec: Record<string, { cScore: string, compScore: string }> = {}
      secondaryGrades.forEach(g => {
        if (g.student_id === student.id && g.term === selectedTerm) {
          newSec[g.subject_id] = {
            cScore: g.class_score !== null ? g.class_score.toString() : '',
            compScore: g.comp_score !== null ? g.comp_score.toString() : ''
          }
        }
      })
      setLocalSecGrades(newSec)
      setSecTotalStudents(availableStudents.length.toString())

      // Auto-calcul des moyennes des trimestres/semestres précédents
      const autoT1 = computeStudentSecondaryTermAverage({
        studentId: student.id,
        term: selectedLevel === 'lycee' ? '1er_semestre' : '1er_trimestre',
        secondaryGrades,
        subjects,
        className: cls?.name,
        classLevel: cls?.level,
      })
      const autoT2 = computeStudentSecondaryTermAverage({
        studentId: student.id,
        term: '2e_trimestre',
        secondaryGrades,
        subjects,
        className: cls?.name,
        classLevel: cls?.level,
      })

      setSecStats(prev => ({
        ...prev,
        t1: autoT1 || prev.t1,
        t2: autoT2 || prev.t2,
      }))
    }
  }, [student, selectedLevel, selectedTerm, primaryGrades, secondaryGrades, availableStudents.length, subjects, cls])

  const handlePrint = () => {
    if (isCapacitorNative()) {
      void handleDownloadSinglePDF()
      return
    }
    setIsPrintingAllClass(false)
    setTimeout(() => {
      triggerPrintOrNotify((msg) => toast(msg, { icon: '📱' }))
    }, 100)
  }

  const handlePrintAllClass = () => {
    if (!selectedClass || availableStudents.length === 0) return
    if (isCapacitorNative()) {
      void handleGenerateClassPDF()
      return
    }
    setIsPrintingAllClass(true)
    setTimeout(() => {
      triggerPrintOrNotify((msg) => toast(msg, { icon: '📱' }))
      setIsPrintingAllClass(false)
    }, 400)
  }

  const handleSavePrimary = () => {
    if (!student || !cls) return
    setSaveSuccess(false)
    startTransition(async () => {
      // Si un mois n'a pas de rang saisi manuellement, on injecte le rang officiel calculé automatiquement
      const effectiveRanks: Record<number, string> = { ...localPrimRanks }
      for (let m = 1; m <= 9; m++) {
        if (!effectiveRanks[m] || effectiveRanks[m].trim() === '') {
          const auto = computedPrimaryRanks[m]?.[student.id]?.rankText
          if (auto) effectiveRanks[m] = auto
        }
      }
      if (classTeacherOverrides[cls.id] !== undefined) {
        await saveClassTitulaireByName(cls.id, classTeacherOverrides[cls.id])
      }
      const res = await saveBulletinPrimaryGrades(student.id, localPrimGrades, effectiveRanks, {
        ...localPrimInfo,
        extras: {
          ...localPrimExtras,
          scale: primaryScale,
        },
      })
      if (res?.success) {
        setSaveSuccess(true)
        setTimeout(() => setSaveSuccess(false), 3000)
      } else {
        toast.error(res?.error || 'Erreur lors de la sauvegarde')
      }
    })
  }

  const handleSaveSecondary = () => {
    if (!student || !cls) return
    setSaveSuccess(false)
    startTransition(async () => {
      const res = await saveBulletinSecondaryGrades(student.id, selectedTerm, localSecGrades)
      if (res?.success) {
        setSaveSuccess(true)
        setTimeout(() => setSaveSuccess(false), 3000)
      } else {
        toast.error(res?.error || 'Erreur lors de la sauvegarde')
      }
    })
  }

  const buildBulletinPayload = (stuId: string) =>
    buildStudentBulletinData({
      studentId: stuId,
      selectedStudentId: selectedStudent,
      selectedLevel,
      selectedClassId: selectedClass,
      selectedTerm,
      schoolName,
      schoolStamp,
      schoolSignature,
      schoolDirector,
      schoolReentryDate: reentryDateValue,
      academicYear: currentAcademicYear,
      students,
      classes,
      subjects,
      primaryGrades,
      secondaryGrades,
      primaryRanks,
      primaryInfo,
      computedPrimaryRanks,
      computedSecondaryRanks,
      localPrimGrades,
      localPrimRanks,
      localPrimInfo: {
        ...localPrimInfo,
        extras: {
          ...localPrimExtras,
          scale: primaryScale,
        },
      },
      primaryScale,
      teacherByClassId: effectiveTeacherByClassId,
      localSecGrades,
      secAppr,
      secRank,
      secTotalStudents,
      secStats,
      secFooterInfo,
    })

  const saveActiveStudentGrades = async () => {
    if (!selectedStudent) return
    if (selectedLevel === 'primaire' || selectedLevel === 'maternelle') {
      const effectiveRanks: Record<number, string> = { ...localPrimRanks }
      for (let m = 1; m <= 9; m++) {
        if (!effectiveRanks[m] || effectiveRanks[m].trim() === '') {
          const auto = computedPrimaryRanks[m]?.[selectedStudent]?.rankText
          if (auto) effectiveRanks[m] = auto
        }
      }
      if (selectedClass && classTeacherOverrides[selectedClass] !== undefined) {
        await saveClassTitulaireByName(selectedClass, classTeacherOverrides[selectedClass])
      }
      await saveBulletinPrimaryGrades(selectedStudent, localPrimGrades, effectiveRanks, {
        ...localPrimInfo,
        extras: {
          ...localPrimExtras,
          scale: primaryScale,
        },
      })
    } else {
      await saveBulletinSecondaryGrades(selectedStudent, selectedTerm, localSecGrades)
    }
  }

  const callBulletinsApi = async (dataList: BuiltBulletinData[], action: 'download' | 'publish') => {
    const response = await fetch('/api/bulletins/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataList, action }),
    })

    if (!response.ok) {
      let errDetails = 'Erreur de génération API'
      try {
        const json = await response.json()
        errDetails = json.details || json.error || errDetails
      } catch { }
      throw new Error(errDetails)
    }

    return response
  }

  const handleDownloadSinglePDF = async () => {
    if (!selectedStudent || isDownloadingSinglePdf) return
    try {
      setIsDownloadingSinglePdf(true)
      await saveActiveStudentGrades()
      const payload = buildBulletinPayload(selectedStudent)
      if (!payload) return
      const response = await callBulletinsApi([payload], 'download')
      const blob = await response.blob()
      const safeStu =
        `${student?.last_name || ''}_${student?.first_name || ''}`
          .trim()
          .replace(/\s+/g, '_') || 'Eleve'
      const fileName = `Bulletin_${safeStu}_${cls?.name || 'Classe'}.pdf`
      const outcome = await saveOrShareBlob({
        blob,
        filename: fileName,
        title: `Bulletin - ${student?.last_name || ''} ${student?.first_name || ''}`.trim(),
      })
      if (outcome === 'shared') {
        toast.success('Bulletin PDF prêt à être partagé ou enregistré !')
      } else if (outcome === 'downloaded') {
        toast.success('Bulletin PDF téléchargé !')
      }
    } catch (err: any) {
      console.error(err)
      toast.error('Erreur génération PDF : ' + (err?.message || 'Impossible de générer le bulletin PDF'))
    } finally {
      setIsDownloadingSinglePdf(false)
    }
  }

  const handlePublishPDF = async () => {
    if (!selectedStudent) return

    try {
      setPublishStatus('loading')
      await saveActiveStudentGrades()
      const dataList = [buildBulletinPayload(selectedStudent)].filter((d): d is BuiltBulletinData => d !== null)
      if (dataList.length === 0) return
      await callBulletinsApi(dataList, 'publish')

      setPublishStatus('success')
      toast.success("Bulletin publié vers l'Espace Parent")
      setTimeout(() => setPublishStatus('idle'), 3000)
    } catch (err: any) {
      console.error(err)
      setPublishStatus('error')
      toast.error('Erreur: ' + err.message)
      setTimeout(() => setPublishStatus('idle'), 3000)
    }
  }

  const handlePublishClassPDF = async () => {
    if (!selectedClass || availableStudents.length === 0) return

    try {
      setIsPublishingClass(true)
      await saveActiveStudentGrades()

      const dataList = availableStudents
        .map((s) => buildBulletinPayload(s.id))
        .filter((d): d is BuiltBulletinData => d !== null)
      const response = await callBulletinsApi(dataList, 'publish')

      let publishedCount = dataList.length
      const contentType = response.headers.get('content-type') || ''
      if (contentType.includes('application/json')) {
        const result = await response.json()
        publishedCount = result.publishedCount ?? dataList.length
      }

      toast.success(`${publishedCount} bulletin(s) publié(s) vers l'Espace Parent !`)
    } catch (err: any) {
      console.error(err)
      toast.error('Erreur publication classe: ' + err.message)
    } finally {
      setIsPublishingClass(false)
    }
  }

  const handleGenerateClassPDF = async () => {
    if (!selectedClass) return
    try {
      setPublishStatus('loading')
      await saveActiveStudentGrades()

      const classStudents = students.filter((s) => s.class_id === selectedClass)
      const dataList = classStudents
        .map((s) => buildBulletinPayload(s.id))
        .filter((d): d is BuiltBulletinData => d !== null)
      const response = await callBulletinsApi(dataList, 'download')

      const blob = await response.blob()
      const fileName = `Bulletins_Classe_${cls?.name}_${selectedTerm}.pdf`
      const outcome = await saveOrShareBlob({ blob, filename: fileName, title: fileName })

      setPublishStatus(outcome === 'cancelled' ? 'idle' : 'success')
      setTimeout(() => setPublishStatus('idle'), 3000)
    } catch (err: any) {
      console.error(err)
      setPublishStatus('error')
      toast.error('Erreur: ' + err.message)
      setTimeout(() => setPublishStatus('idle'), 3000)
    }
  }


  const renderStamp = () => {
    return (
      <div className="flex flex-col items-center mt-2">
        {schoolStamp ? (
          <div className="relative flex flex-col items-center justify-center">
            <img
              src={schoolStamp}
              alt="Cachet de l'établissement"
              className="w-24 h-24 object-contain mix-blend-multiply opacity-95"
              crossOrigin="anonymous"
            />
          </div>
        ) : (
          <>
            <input
              type="text"
              value={stampText}
              onChange={e => setStampText(e.target.value)}
              placeholder="Texte du cachet (vide = cacher)"
              className="print-input print:hidden text-center text-xs border-b border-gray-300 focus:border-blue-500 outline-none mb-2 text-blue-800 bg-transparent w-48"
            />
            {stampText && (
              <div className="relative w-24 h-24 text-blue-800 flex flex-col items-center justify-center opacity-90" style={{ border: '4px double #1e40af', borderRadius: '50%' }}>
                <span className="text-[9px] font-black uppercase tracking-widest mt-1">Direction</span>
                <div className="w-10 h-px bg-blue-800 my-0.5"></div>
                <ShieldCheck className="w-5 h-5 text-blue-800" />
                <div className="w-10 h-px bg-blue-800 my-0.5"></div>
                <span className="text-[7.5px] font-bold uppercase text-center px-1 leading-tight">
                  {stampText}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    )
  }

  const renderPrimaryLivret = (targetStu?: StudentItem) => {
    const curStu = targetStu || student
    if (!curStu || !cls) return null
    const isCurrent = curStu.id === student?.id
    const months = [1, 2, 3, 4, 5, 6, 7, 8, 9]

    const storedRecord = primaryInfo?.find(p => p.student_id === curStu.id)
    const parsedStored = parsePrimaryBulletinInfoRecord(storedRecord)
    const curExtras: PrimaryBulletinExtras = isCurrent ? localPrimExtras : parsedStored.extras
    const activeScale: 10 | 20 = isCurrent ? primaryScale : curExtras.scale || primaryScale

    const getScoreVal = (subjId: string, m: number): string => {
      if (isCurrent) return localPrimGrades[`${subjId}_${m}`] || ''
      const g = primaryGrades.find(g => g.student_id === curStu.id && g.subject_id === subjId && g.month_number === m)
      return g ? g.score.toString() : ''
    }

    const templateRows = mapSubjectsToPrimaryBulletinTemplate(subjects, {
      customOtherLabel: curExtras.otherSubjectLabel,
      hasGradesForSubjectId: (subId) => months.some(m => getScoreVal(subId, m).trim() !== ''),
    })

    const classStuIds = new Set(availableStudents.map(s => s.id))
    const fmtNum = (val?: string) => {
      if (!val) return ''
      const n = Number(val.replace(',', '.'))
      if (!isNaN(n)) return n.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1').replace('.', ',')
      return val
    }

    // Construire la liste des matières autorisées pour cette classe à sommer (ex: pas de Langage oral au CE, pas de Sciences au CP)
    const activePrimSubjectsForTotals = [
      ...subjects.filter(
        s =>
          (!s.cycle || s.cycle === 'primaire' || s.cycle === 'maternelle') &&
          isPrimarySubjectAllowedForClass(s.name, cls.name, cls.level)
      ),
      ...templateRows
        .filter(
          tr =>
            !tr.dbSubject &&
            (tr.template.isOther ||
              isPrimarySubjectAllowedForClass(tr.template.defaultCreateName, cls.name, cls.level)) &&
            months.some(m => getScoreVal(tr.effectiveSubjectId, m).trim() !== '')
        )
        .map(tr => ({
          id: tr.effectiveSubjectId,
          name: tr.template.defaultCreateName,
          cycle: 'primaire',
          category: tr.template.defaultCategory,
          coefficient: 1,
        })),
    ]

    // Dédupliquer par id
    const seenSubIds = new Set<string>()
    const dedupedSubjs = activePrimSubjectsForTotals.filter(s => {
      if (seenSubIds.has(s.id)) return false
      seenSubIds.add(s.id)
      return true
    })

    const monthTotals: Record<number, string> = {}
    const monthAvgs: Record<number, string> = {}
    const monthAvgNums: Record<number, number | null> = {}

    for (const m of months) {
      let mTotal = 0
      let maxPossible = 0
      for (const s of dedupedSubjs) {
        const rawVal = getScoreVal(s.id, m)
        const val = parseFloat(rawVal.replace(',', '.'))
        if (!isNaN(val)) {
          const monthSubGrades = primaryGrades.filter(
            pg => pg.subject_id === s.id && pg.month_number === m && classStuIds.has(pg.student_id)
          )
          const maxS = resolvePrimarySubjectMaxScore({
            subjectName: s.name,
            className: cls.name,
            classLevel: cls.level,
            subjectGrades: monthSubGrades,
          })
          mTotal += val
          maxPossible += maxS
        }
      }
      if (maxPossible > 0) {
        monthTotals[m] = mTotal.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1').replace('.', ',')
        const avgNum = (mTotal / maxPossible) * activeScale
        monthAvgs[m] = avgNum.toFixed(2).replace('.', ',')
        monthAvgNums[m] = avgNum
      } else {
        monthTotals[m] = ''
        monthAvgs[m] = ''
        monthAvgNums[m] = null
      }
    }

    // Moyennes par trimestre (T1: M1..M3, T2: M4..M6, T3: M7..M9)
    const trimesterAvgs: [number | null, number | null, number | null] = [0, 1, 2].map(tIdx => {
      const mList = [tIdx * 3 + 1, tIdx * 3 + 2, tIdx * 3 + 3]
      const vals = mList.map(m => monthAvgNums[m]).filter((v): v is number => v !== null)
      return vals.length > 0 ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)) : null
    }) as [number | null, number | null, number | null]

    const hasT3Grades = trimesterAvgs[2] !== null
    const composedTrimesters = trimesterAvgs.filter((v): v is number => v !== null)

    // Moyenne annuelle & Rang annuel calculés UNIQUEMENT au 3e trimestre (fin d'année)
    const computedAnnualAvg = hasT3Grades
      ? (composedTrimesters.reduce((a, b) => a + b, 0) / composedTrimesters.length).toFixed(2).replace('.', ',')
      : ''

    // Rang annuel automatique sur la classe uniquement au 3e trimestre
    let autoAnnualRank = ''
    if (hasT3Grades) {
      const classAnnualEntries = availableStudents
        .map(s => {
          const trimAvgs: number[] = []
          for (let tIdx = 0; tIdx < 3; tIdx++) {
            const mVals: number[] = []
            for (let m = tIdx * 3 + 1; m <= tIdx * 3 + 3; m++) {
              let tot = 0
              let maxP = 0
              for (const sub of dedupedSubjs) {
                const valStr =
                  s.id === student?.id && localPrimGrades[`${sub.id}_${m}`] !== undefined
                    ? localPrimGrades[`${sub.id}_${m}`]
                    : primaryGrades.find(pg => pg.student_id === s.id && pg.subject_id === sub.id && pg.month_number === m)?.score?.toString() || ''
                const val = parseFloat(valStr.replace(',', '.'))
                if (!isNaN(val)) {
                  const monthSubGrades = primaryGrades.filter(
                    pg => pg.subject_id === sub.id && pg.month_number === m && classStuIds.has(pg.student_id)
                  )
                  tot += val
                  maxP += resolvePrimarySubjectMaxScore({
                    subjectName: sub.name,
                    className: cls.name,
                    classLevel: cls.level,
                    subjectGrades: monthSubGrades,
                  })
                }
              }
              if (maxP > 0) mVals.push((tot / maxP) * activeScale)
            }
            if (mVals.length > 0) {
              trimAvgs.push(Number((mVals.reduce((a, b) => a + b, 0) / mVals.length).toFixed(2)))
            }
          }
          return {
            studentId: s.id,
            fullName: `${(s.last_name || '').toUpperCase()} ${s.first_name || ''}`.trim(),
            annualAvg: trimAvgs.length > 0 ? Number((trimAvgs.reduce((a, b) => a + b, 0) / trimAvgs.length).toFixed(2)) : null,
          }
        })
        .filter((e): e is { studentId: string; fullName: string; annualAvg: number } => e.annualAvg !== null)
        .sort((a, b) => {
          if (b.annualAvg !== a.annualAvg) return b.annualAvg - a.annualAvg
          return compareStudentNamesAlpha(a.fullName, b.fullName)
        })
      const annualRanked = assignAlphabeticalTieRanks(
        classAnnualEntries,
        (a, b) => Math.abs(a.annualAvg - b.annualAvg) < 0.001
      )
      autoAnnualRank = annualRanked.find(r => r.item.studentId === curStu.id)?.rankText || ''
    }

    const defaultSchoolLabel = schoolName
    const defaultYearLabel = academicYearDisplay.replace('-', ' / ')
    const defaultClassLabel = cls.name
    const defaultMatricule = curStu.matricule || ''
    const defaultEffectif = availableStudents.length.toString()
    const defaultTeacher = effectiveTeacherByClassId[cls.id] || ''
    const defaultEntryDate = reentryDateValue || getDefaultSchoolReentryDate(currentAcademicYear)

    const updateExtras = (patch: Partial<PrimaryBulletinExtras>) => {
      setLocalPrimExtras(prev => ({ ...prev, ...patch }))
    }

    const obsByTrim = trimesterAvgs.map(tAvg => getPrimaryTrimesterObservations(tAvg, activeScale))
    const rawDirObs = curExtras.dirObs || ['', '', '']
    const rawMasterObs = curExtras.masterObs || ['', '', '']
    const effectiveDirObs: [string, string, string] = [0, 1, 2].map(i =>
      rawDirObs[i]?.trim() ? rawDirObs[i] : obsByTrim[i]?.directorObs || ''
    ) as [string, string, string]
    const effectiveMasterObs: [string, string, string] = [0, 1, 2].map(i =>
      rawMasterObs[i]?.trim() ? rawMasterObs[i] : obsByTrim[i]?.masterObs || ''
    ) as [string, string, string]
    const parentSign = curExtras.parentSign || ['', '', '']

    const refAvgForAdmis = hasT3Grades
      ? parseFloat(computedAnnualAvg.replace(',', '.'))
      : composedTrimesters.length > 0
        ? composedTrimesters[composedTrimesters.length - 1]
        : null
    const passThreshold = activeScale === 10 ? 5 : 10
    const autoAdmis: 'oui' | 'non' | '' =
      refAvgForAdmis !== null && !isNaN(refAvgForAdmis)
        ? refAvgForAdmis >= passThreshold
          ? 'oui'
          : 'non'
        : ''
    const admis: 'oui' | 'non' | '' =
      curExtras.admis === 'oui' || curExtras.admis === 'non' ? curExtras.admis : autoAdmis

    const mathGroupRows = templateRows.filter(tr => tr.template.mathGroup)
    const mathStartIndex = templateRows.findIndex(tr => tr.template.mathGroup === 'start')

    const totalPrimaryCoef = sumPrimaryBulletinCoefs(
      templateRows.map(tr => {
        const subjectLabelForCheck = tr.dbSubject?.name || tr.template.defaultCreateName
        if (!tr.template.isOther && !isPrimarySubjectAllowedForClass(subjectLabelForCheck, cls.name, cls.level)) {
          return ''
        }
        const subClassGrades = primaryGrades.filter(
          pg => pg.subject_id === tr.effectiveSubjectId && classStuIds.has(pg.student_id)
        )
        const maxS = tr.dbSubject
          ? resolvePrimarySubjectMaxScore({
            subjectName: tr.dbSubject.name,
            className: cls.name,
            classLevel: cls.level,
            subjectGrades: subClassGrades,
          })
          : getPrimarySubjectMaxScore(tr.template.defaultCreateName, cls.name, cls.level)
        const hasAnyRowScore = months.some(m => getScoreVal(tr.effectiveSubjectId, m).trim() !== '')
        const customCoef = curExtras.coefs?.[tr.template.key]
        const autoCoef = hasAnyRowScore ? (maxS >= 20 ? '2' : '1') : ''
        return customCoef !== undefined ? customCoef : autoCoef
      })
    )
    const defaultSignatory = schoolDirector || defaultTeacher || ''
    const signatoryNameValue = curExtras.signatoryName ?? defaultSignatory

    const renderScoreCells = (
      rowKey: string,
      subjectId: string,
      maxS: number,
      isBlankDefault: boolean,
      isExcludedForClass: boolean = false
    ) => {
      if (isExcludedForClass) {
        return (
          <>
            <td className="border-r-[1.5px] border-slate-900 border-b border-slate-500 p-0 text-center w-[5%] bg-[#F8FBFF]/60" />
            {months.map((m, mIdx) => (
              <td
                key={m}
                className={`border-b border-slate-500 p-0 text-center w-[5%] bg-[#F8FBFF]/60 ${mIdx === 2 || mIdx === 5
                  ? 'border-r-[1.5px] border-slate-900'
                  : mIdx < 8
                    ? 'border-r border-slate-400'
                    : ''
                  }`}
              />
            ))}
          </>
        )
      }
      const hasAnyRowScore = months.some(m => getScoreVal(subjectId, m).trim() !== '')
      const customCoef = curExtras.coefs?.[rowKey]
      const autoCoef = hasAnyRowScore ? (maxS >= 20 ? '2' : '1') : ''
      const displayedCoef = customCoef !== undefined ? customCoef : autoCoef

      return (
        <>
          <td className="border-r-[1.5px] border-slate-900 border-b border-slate-500 p-0 text-center w-[5%] bg-white/60">
            {isCurrent ? (
              <input
                type="text"
                value={displayedCoef}
                onChange={e =>
                  updateExtras({
                    coefs: {
                      ...(localPrimExtras.coefs || {}),
                      [rowKey]: e.target.value,
                    },
                  })
                }
                aria-label={`Coefficient ${rowKey}`}
                className="w-full h-6 print:h-[18px] text-center text-xs print:text-[10px] font-extrabold text-black bg-transparent outline-none focus:bg-blue-50 print-input"
              />
            ) : (
              <span className="text-xs print:text-[10px] font-extrabold text-black">{displayedCoef}</span>
            )}
          </td>
          {months.map((m, mIdx) => {
            const valStr = getScoreVal(subjectId, m)
            return (
              <td
                key={m}
                className={`border-b border-slate-500 p-0 text-center w-[5%] ${mIdx === 2 || mIdx === 5
                  ? 'border-r-[1.5px] border-slate-900'
                  : mIdx < 8
                    ? 'border-r border-slate-400'
                    : ''
                  } ${isBlankDefault && !valStr ? 'bg-[#F8FBFF]/60' : 'bg-white/75'}`}
              >
                {isCurrent ? (
                  <input
                    type="text"
                    value={valStr}
                    onChange={e =>
                      setLocalPrimGrades(prev => ({
                        ...prev,
                        [`${subjectId}_${m}`]: e.target.value,
                      }))
                    }
                    aria-label={`${rowKey} composition ${m}`}
                    className="w-full h-6 print:h-[18px] text-center text-xs print:text-[10px] font-extrabold text-black bg-transparent outline-none hover:bg-blue-50/70 focus:bg-blue-100/70 print-input"
                  />
                ) : (
                  <span className="text-xs print:text-[10px] font-extrabold text-black">
                    {fmtNum(valStr)}
                  </span>
                )}
              </td>
            )
          })}
        </>
      )
    }

    return (
      <div
        ref={printRef}
        className="mx-auto max-w-[820px] print:max-w-none print:w-full rounded-[14px] border-[2.5px] border-[#1D4ED8] p-[3px] bg-[#F1F6FD] text-slate-900 shadow-sm print:shadow-none bulletin-page"
        style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}
      >
        <div
          className="rounded-[10px] border-[1.5px] border-[#1D4ED8] px-4 py-3 print:px-3 print:py-2 bg-[#F1F6FD]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        >
          {/* En-tête CLASSE : ............ */}
          <div className="flex items-center justify-center gap-1.5 mb-2 print:mb-1">
            <span className="text-lg print:text-[14.5px] font-black tracking-wide text-[#1D4ED8]">
              CLASSE :
            </span>
            {isCurrent ? (
              <input
                type="text"
                value={curExtras.classLabel ?? defaultClassLabel}
                onChange={e => updateExtras({ classLabel: e.target.value })}
                className="w-40 print:w-32 text-center text-[17px] print:text-[14.5px] font-black text-black bg-transparent border-b border-dotted border-[#1D4ED8] outline-none focus:bg-white/70 prim-dotted-blue"
              />
            ) : (
              <span className="min-w-[110px] text-center text-[17px] print:text-[14.5px] font-black text-black border-b border-dotted border-[#1D4ED8]">
                {curExtras.classLabel || defaultClassLabel}
              </span>
            )}
          </div>

          {/* Bloc Métadonnées Établissement / Élève */}
          <div className="grid grid-cols-12 gap-x-4 gap-y-1.5 text-[13px] print:text-[10.5px] mb-2.5 print:mb-1.5">
            <div className="col-span-7 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Ecole :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.schoolLabel ?? defaultSchoolLabel}
                  onChange={e => updateExtras({ schoolLabel: e.target.value })}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500 truncate">
                  {curExtras.schoolLabel || defaultSchoolLabel}
                </span>
              )}
            </div>

            <div className="col-span-5 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Année Scolaire :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.academicYearLabel ?? defaultYearLabel}
                  onChange={e => updateExtras({ academicYearLabel: e.target.value })}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500">
                  {curExtras.academicYearLabel || defaultYearLabel}
                </span>
              )}
            </div>

            <div className="col-span-7 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Nom et Prénom(s) :</span>
              <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500 truncate">
                {curStu.last_name} {curStu.first_name}
              </span>
            </div>

            <div className="col-span-5 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">N° Matricule :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.matricule ?? defaultMatricule}
                  onChange={e => updateExtras({ matricule: e.target.value })}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500">
                  {curExtras.matricule || defaultMatricule}
                </span>
              )}
            </div>

            <div className="col-span-7 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Date d&apos;entrée :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.entryDate ?? defaultEntryDate}
                  placeholder="14/09/2026"
                  onChange={e => updateExtras({ entryDate: e.target.value })}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500 min-h-[14px]">
                  {curExtras.entryDate || defaultEntryDate}
                </span>
              )}
            </div>

            <div className="col-span-5 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Effectif :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.effectif ?? defaultEffectif}
                  onChange={e => updateExtras({ effectif: e.target.value })}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500">
                  {curExtras.effectif || defaultEffectif}
                </span>
              )}
            </div>

            <div className="col-span-12 flex items-end gap-1.5">
              <span className="font-bold text-slate-900 whitespace-nowrap text-xs print:text-[9.5px]">Chargé du cours :</span>
              {isCurrent ? (
                <input
                  type="text"
                  list="scogestia-staff-names"
                  value={curExtras.teacherName ?? defaultTeacher}
                  placeholder="Nom et prénom du maître / de la maîtresse..."
                  onChange={e => {
                    const val = e.target.value
                    updateExtras({ teacherName: val })
                    setClassTeacherOverrides(prev => ({ ...prev, [cls.id]: val }))
                  }}
                  onBlur={e => void persistClassTitulaire(cls.id, e.target.value)}
                  className="w-full font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                />
              ) : (
                <span className="w-full font-extrabold text-black border-b border-dotted border-slate-500 min-h-[14px]">
                  {curExtras.teacherName || defaultTeacher}
                </span>
              )}
            </div>
          </div>

          {/* Tableau Officiel aux coins arrondis */}
          <div className="rounded-[10px] border-[2px] border-slate-900 overflow-hidden bg-white/75">
            <table className="w-full table-fixed border-collapse text-xs print:text-[8.5px]">
              <thead>
                <tr className="bg-[#E7EFFB]">
                  <th
                    rowSpan={3}
                    colSpan={2}
                    className="w-[50%] border-r-[1.5px] border-b-[1.5px] border-slate-900 py-1 px-2 text-center align-middle"
                  >
                    <span className="text-xl print:text-[16px] font-black tracking-widest text-[#1D4ED8]">
                      DISCIPLINES
                    </span>
                  </th>
                  <th
                    rowSpan={3}
                    className="w-[5%] border-r-[1.5px] border-b-[1.5px] border-slate-900 py-1 text-center align-middle"
                  >
                    <div className="flex flex-col items-center justify-center text-[10px] print:text-[7.5px] font-black leading-[1.05] text-[#1D4ED8]">
                      <span>C</span>
                      <span>O</span>
                      <span>E</span>
                      <span>F</span>
                    </div>
                  </th>
                  <th
                    colSpan={9}
                    className="border-b border-slate-900 py-0.5 text-center font-black tracking-widest text-sm print:text-[11px] text-[#DC2626]"
                  >
                    COMPOSITIONS
                  </th>
                </tr>
                <tr className="bg-[#E7EFFB]">
                  <th
                    colSpan={3}
                    className="border-r-[1.5px] border-b border-slate-900 py-0.5 text-center font-extrabold text-[10.5px] print:text-[7.5px] text-[#1D4ED8]"
                  >
                    1<sup>er</sup> Trimestre
                  </th>
                  <th
                    colSpan={3}
                    className="border-r-[1.5px] border-b border-slate-900 py-0.5 text-center font-extrabold text-[10.5px] print:text-[7.5px] text-[#1D4ED8]"
                  >
                    2<sup>e</sup> Trimestre
                  </th>
                  <th
                    colSpan={3}
                    className="border-b border-slate-900 py-0.5 text-center font-extrabold text-[10.5px] print:text-[7.5px] text-[#1D4ED8]"
                  >
                    3<sup>e</sup> Trimestre
                  </th>
                </tr>
                <tr className="bg-[#E7EFFB]">
                  {months.map((m, idx) => (
                    <th
                      key={m}
                      className={`w-[5%] border-b-[1.5px] border-slate-900 py-0.5 text-center font-black text-xs print:text-[9px] text-[#DC2626] ${idx === 2 || idx === 5
                        ? 'border-r-[1.5px] border-slate-900'
                        : idx < 8
                          ? 'border-r border-slate-400'
                          : ''
                        }`}
                    >
                      {m}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {templateRows.map((row, rIdx) => {
                  const { template, dbSubject, effectiveSubjectId, displayName } = row
                  const subClassGrades = primaryGrades.filter(
                    pg => pg.subject_id === effectiveSubjectId && classStuIds.has(pg.student_id)
                  )
                  const maxS = dbSubject
                    ? resolvePrimarySubjectMaxScore({
                      subjectName: dbSubject.name,
                      className: cls.name,
                      classLevel: cls.level,
                      subjectGrades: subClassGrades,
                    })
                    : getPrimarySubjectMaxScore(template.defaultCreateName, cls.name, cls.level)

                  // Groupe Mathématiques avec accolade sur 3 lignes
                  if (template.mathGroup === 'middle' || template.mathGroup === 'end') {
                    return null
                  }
                  if (template.mathGroup === 'start' && mathGroupRows.length === 3 && rIdx === mathStartIndex) {
                    return (
                      <React.Fragment key="math-group-html">
                        {mathGroupRows.map((mRow, mSubIdx) => {
                          const mSubGrades = primaryGrades.filter(
                            pg => pg.subject_id === mRow.effectiveSubjectId && classStuIds.has(pg.student_id)
                          )
                          const mMaxS = mRow.dbSubject
                            ? resolvePrimarySubjectMaxScore({
                              subjectName: mRow.dbSubject.name,
                              className: cls.name,
                              classLevel: cls.level,
                              subjectGrades: mSubGrades,
                            })
                            : getPrimarySubjectMaxScore(mRow.template.defaultCreateName, cls.name, cls.level)
                          return (
                            <tr key={mRow.template.key}>
                              {mSubIdx === 0 && (
                                <td
                                  rowSpan={3}
                                  className="w-[23%] border-b border-slate-500 pl-2 pr-1 font-medium text-slate-900 align-middle"
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="whitespace-nowrap font-bold">Mathématiques</span>
                                    <svg
                                      viewBox="0 0 14 60"
                                      className="w-3.5 h-14 print:h-11 shrink-0 text-slate-900"
                                      aria-hidden="true"
                                    >
                                      <path
                                        d="M 12 2 C 6 2 6 10 6 20 C 6 27 2 29 1 30 C 2 31 6 33 6 40 C 6 50 6 58 12 58"
                                        stroke="currentColor"
                                        strokeWidth="1.6"
                                        fill="none"
                                      />
                                    </svg>
                                  </div>
                                </td>
                              )}
                              <td className="w-[27%] border-r-[1.5px] border-slate-900 border-b border-slate-500 py-[2px] px-1.5 font-semibold text-slate-900">
                                {mRow.template.label}
                              </td>
                              {renderScoreCells(mRow.template.key, mRow.effectiveSubjectId, mMaxS, false)}
                            </tr>
                          )
                        })}
                      </React.Fragment>
                    )
                  }

                  // Ligne "Autre :" éditable
                  if (template.isOther) {
                    return (
                      <tr key={template.key}>
                        <td
                          colSpan={2}
                          className="border-r-[1.5px] border-slate-900 border-b border-slate-500 px-2 py-[2px] font-medium text-slate-900"
                        >
                          <div className="flex items-center gap-1">
                            <span className="whitespace-nowrap">Autre :</span>
                            {isCurrent ? (
                              <input
                                type="text"
                                value={curExtras.otherSubjectLabel ?? displayName}
                                placeholder=".................................................."
                                onChange={e => updateExtras({ otherSubjectLabel: e.target.value })}
                                className="w-full text-xs print:text-[9.5px] font-semibold text-slate-900 bg-transparent border-b border-dotted border-slate-400 outline-none focus:bg-white/70 prim-dotted-input"
                              />
                            ) : (
                              <span className="w-full border-b border-dotted border-slate-400">
                                {curExtras.otherSubjectLabel || displayName}
                              </span>
                            )}
                          </div>
                        </td>
                        {renderScoreCells(template.key, effectiveSubjectId, maxS, true)}
                      </tr>
                    )
                  }

                  const isExcludedForClass =
                    !template.isOther &&
                    !isPrimarySubjectAllowedForClass(
                      dbSubject?.name || template.defaultCreateName,
                      cls.name,
                      cls.level
                    )

                  return (
                    <tr key={template.key}>
                      <td
                        colSpan={2}
                        className="border-r-[1.5px] border-slate-900 border-b border-slate-500 px-2 py-[2px] font-semibold text-slate-900 truncate"
                      >
                        {template.label}
                      </td>
                      {renderScoreCells(template.key, effectiveSubjectId, maxS, false, isExcludedForClass)}
                    </tr>
                  )
                })}

                {/* TOTAL */}
                <tr className="bg-[#E7EFFB] font-extrabold border-t-[1.5px] border-slate-900">
                  <td colSpan={2} className="border-r-[1.5px] border-b border-slate-900 px-2 py-1 print:py-[2px] text-[#DC2626] tracking-wide">
                    TOTAL
                  </td>
                  <td className="border-r-[1.5px] border-b border-slate-900 text-center text-xs print:text-[9.5px] font-extrabold text-black">
                    {totalPrimaryCoef}
                  </td>
                  {months.map((m, idx) => (
                    <td
                      key={`tot-${m}`}
                      className={`border-b border-slate-900 text-center text-xs print:text-[9.5px] font-extrabold text-black ${idx === 2 || idx === 5
                        ? 'border-r-[1.5px] border-slate-900'
                        : idx < 8
                          ? 'border-r border-slate-400'
                          : ''
                        }`}
                    >
                      {monthTotals[m] || ''}
                    </td>
                  ))}
                </tr>

                {/* MOYENNE */}
                <tr className="bg-[#E7EFFB] font-extrabold">
                  <td colSpan={2} className="border-r-[1.5px] border-b border-slate-900 px-2 py-1 print:py-[2px] text-[#DC2626] tracking-wide">
                    MOYENNE <span className="text-[10px] print:text-[8px] font-bold text-slate-700">(/ {activeScale})</span>
                  </td>
                  <td className="border-r-[1.5px] border-b border-slate-900"></td>
                  {months.map((m, idx) => (
                    <td
                      key={`avg-${m}`}
                      className={`border-b border-slate-900 text-center text-xs print:text-[9.5px] font-extrabold text-[#1D4ED8] ${idx === 2 || idx === 5
                        ? 'border-r-[1.5px] border-slate-900'
                        : idx < 8
                          ? 'border-r border-slate-400'
                          : ''
                        }`}
                    >
                      {monthAvgs[m] || ''}
                    </td>
                  ))}
                </tr>

                {/* RANG */}
                <tr className="bg-[#E7EFFB] font-extrabold">
                  <td colSpan={2} className="border-r-[1.5px] border-slate-900 px-2 py-1 print:py-[2px] text-[#DC2626] tracking-wide">
                    RANG
                  </td>
                  <td className="border-r-[1.5px] border-slate-900"></td>
                  {months.map((m, idx) => {
                    const autoRank = computedPrimaryRanks[m]?.[curStu.id]?.rankText || ''
                    const currentRank = isCurrent
                      ? (localPrimRanks[m] !== undefined && localPrimRanks[m] !== '' ? localPrimRanks[m] : autoRank)
                      : (primaryRanks?.find(r => r.student_id === curStu.id && r.month_number === m)?.rank_text || autoRank)
                    return (
                      <td
                        key={`rk-${m}`}
                        className={`p-0 text-center text-xs print:text-[9.5px] font-extrabold text-[#15803D] ${idx === 2 || idx === 5
                          ? 'border-r-[1.5px] border-slate-900'
                          : idx < 8
                            ? 'border-r border-slate-400'
                            : ''
                          }`}
                      >
                        {isCurrent ? (
                          <input
                            type="text"
                            placeholder={autoRank || ''}
                            value={currentRank}
                            onChange={e => setLocalPrimRanks({ ...localPrimRanks, [m]: e.target.value })}
                            className="w-full h-6 print:h-[18px] text-center bg-transparent outline-none focus:bg-white font-extrabold text-xs print:text-[9.5px] text-[#15803D] print-input"
                          />
                        ) : (
                          <span className="text-[#15803D] font-extrabold">{currentRank}</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          {/* Barre Moy. Annuelle / Rang Annuel */}
          <div className="mt-2.5 print:mt-1.5 rounded-[10px] border-[1.5px] border-slate-900 bg-white/80 px-3 py-1.5 print:py-1 grid grid-cols-2 gap-4 text-[13px] print:text-[10px]">
            <div className="flex items-end gap-1.5">
              <span className="font-extrabold text-[#DC2626] whitespace-nowrap">Moy. Annuelle :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.annualAvg !== undefined && curExtras.annualAvg !== '' ? curExtras.annualAvg : computedAnnualAvg}
                  placeholder={computedAnnualAvg || ''}
                  onChange={e => updateExtras({ annualAvg: e.target.value })}
                  className="w-full text-center font-extrabold text-black bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-blue-50 prim-dotted-input"
                />
              ) : (
                <span className="w-full text-center font-extrabold text-black border-b border-dotted border-slate-500">
                  {curExtras.annualAvg || computedAnnualAvg}
                </span>
              )}
            </div>
            <div className="flex items-end gap-1.5">
              <span className="font-extrabold text-[#DC2626] whitespace-nowrap">Rang Annuel :</span>
              {isCurrent ? (
                <input
                  type="text"
                  value={curExtras.annualRank !== undefined && curExtras.annualRank !== '' ? curExtras.annualRank : autoAnnualRank}
                  placeholder={autoAnnualRank || ''}
                  onChange={e => updateExtras({ annualRank: e.target.value })}
                  className="w-full text-center font-extrabold text-[#15803D] bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-blue-50 prim-dotted-input"
                />
              ) : (
                <span className="w-full text-center font-extrabold text-[#15803D] border-b border-dotted border-slate-500">
                  {curExtras.annualRank || autoAnnualRank}
                </span>
              )}
            </div>
          </div>

          {/* Observations Directeur / Maître + Signatures Parents + ADMIS oui / non */}
          <div className="mt-2.5 print:mt-1.5 grid grid-cols-2 gap-5 text-xs print:text-[9.2px]">
            {/* Colonne Gauche */}
            <div className="space-y-2 print:space-y-1">
              <div>
                <p className="font-extrabold text-slate-900 mb-0.5">Observations générales du Directeur :</p>
                {[0, 1, 2].map(i => {
                  const val = effectiveDirObs[i]
                  const positive = isObservationPositive(val, obsByTrim[i]?.isPassing)
                  const obsColorClass = val ? (positive ? 'text-[#15803D] font-extrabold' : 'text-[#DC2626] font-extrabold') : 'text-slate-900'
                  return (
                    <div key={`do-${i}`} className="flex items-end gap-1.5 mb-1 print:mb-[2px]">
                      <span className="whitespace-nowrap w-20 print:w-16 font-semibold text-slate-800">{i + 1}{i === 0 ? 'er' : 'e'} Trimestre :</span>
                      {isCurrent ? (
                        <input
                          type="text"
                          value={val}
                          onChange={e => {
                            const next: [string, string, string] = [rawDirObs[0], rawDirObs[1], rawDirObs[2]]
                            next[i] = e.target.value
                            updateExtras({ dirObs: next })
                          }}
                          className={`w-full bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input ${obsColorClass}`}
                        />
                      ) : (
                        <span className={`w-full border-b border-dotted border-slate-500 min-h-[13px] ${obsColorClass}`}>{val}</span>
                      )}
                    </div>
                  )
                })}
              </div>

              <div>
                <p className="font-extrabold text-slate-900 mb-0.5">Signatures du parent :</p>
                {[0, 1, 2].map(i => (
                  <div key={`ps-${i}`} className="flex items-end gap-1.5 mb-1 print:mb-[2px]">
                    <span className="whitespace-nowrap w-20 print:w-16 font-semibold text-slate-800">{i + 1}{i === 0 ? 'er' : 'e'} Trimestre :</span>
                    {isCurrent ? (
                      <input
                        type="text"
                        value={parentSign[i]}
                        onChange={e => {
                          const next: [string, string, string] = [parentSign[0], parentSign[1], parentSign[2]]
                          next[i] = e.target.value
                          updateExtras({ parentSign: next })
                        }}
                        className="w-full bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input"
                      />
                    ) : (
                      <span className="w-full border-b border-dotted border-slate-500 min-h-[13px]">{parentSign[i]}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Colonne Droite */}
            <div className="flex flex-col justify-between">
              <div>
                <p className="font-extrabold text-slate-900 mb-0.5">Observations générales du Maître :</p>
                {[0, 1, 2].map(i => {
                  const val = effectiveMasterObs[i]
                  const positive = isObservationPositive(val, obsByTrim[i]?.isPassing)
                  const obsColorClass = val ? (positive ? 'text-[#15803D] font-extrabold' : 'text-[#DC2626] font-extrabold') : 'text-slate-900'
                  return (
                    <div key={`mo-${i}`} className="flex items-end gap-1.5 mb-1 print:mb-[2px]">
                      <span className="whitespace-nowrap w-20 print:w-16 font-semibold text-slate-800">{i + 1}{i === 0 ? 'er' : 'e'} Trimestre :</span>
                      {isCurrent ? (
                        <input
                          type="text"
                          value={val}
                          onChange={e => {
                            const next: [string, string, string] = [rawMasterObs[0], rawMasterObs[1], rawMasterObs[2]]
                            next[i] = e.target.value
                            updateExtras({ masterObs: next })
                          }}
                          className={`w-full bg-transparent border-b border-dotted border-slate-500 outline-none focus:bg-white/70 prim-dotted-input ${obsColorClass}`}
                        />
                      ) : (
                        <span className={`w-full border-b border-dotted border-slate-500 min-h-[13px] ${obsColorClass}`}>{val}</span>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Encadré Visa / Signature & Cachet (Directeur ou Maître) — Cachet agrandi & net */}
              <div className="mt-1.5 mb-1.5 rounded-[8px] border border-slate-700 bg-white/85 px-3 py-1.5 print:py-1 flex items-center justify-between gap-3 min-h-[90px] print:min-h-[78px]">
                <div className="flex-1 flex flex-col justify-between min-w-0 self-stretch py-0.5">
                  <span className="text-[9.5px] print:text-[8px] font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                    Visa / Signature &amp; Cachet
                  </span>
                  <div className="h-12 print:h-10 flex items-center my-0.5">
                    {schoolSignature ? (
                      <img
                        src={schoolSignature}
                        alt="Signature"
                        className="max-h-12 print:max-h-10 max-w-[165px] object-contain mix-blend-multiply"
                        crossOrigin="anonymous"
                      />
                    ) : null}
                  </div>
                  {isCurrent ? (
                    <input
                      type="text"
                      value={signatoryNameValue}
                      placeholder="Nom du Directeur ou du Maître..."
                      onChange={e => updateExtras({ signatoryName: e.target.value })}
                      className="w-full text-xs print:text-[10px] font-extrabold text-black bg-transparent border-t border-dotted border-slate-400 pt-0.5 outline-none focus:bg-blue-50/70 prim-dotted-top"
                    />
                  ) : (
                    <span className="w-full text-xs print:text-[10px] font-extrabold text-black border-t border-dotted border-slate-400 pt-0.5 truncate">
                      {signatoryNameValue || '\u00A0'}
                    </span>
                  )}
                </div>
                {schoolStamp && (
                  <img
                    src={schoolStamp}
                    alt="Cachet de l'établissement"
                    className="w-28 h-28 print:w-24 print:h-24 -my-1.5 object-contain mix-blend-multiply opacity-100 shrink-0"
                    crossOrigin="anonymous"
                  />
                )}
              </div>

              {/* Encadré ADMIS oui / non */}
              <div className="rounded-[12px] border-[1.8px] border-dashed border-[#1D4ED8] bg-white/80 px-3.5 py-2 print:py-1 flex items-center justify-between">
                <span className="text-base print:text-[13px] font-black tracking-wider text-slate-950">
                  ADMIS
                </span>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => isCurrent && updateExtras({ admis: admis === 'oui' ? 'non' : 'oui' })}
                    className="flex flex-col items-center cursor-pointer"
                  >
                    <span
                      className={`w-9 h-5 print:w-8 print:h-4 rounded border-[1.5px] flex items-center justify-center font-black text-sm leading-none ${admis === 'oui'
                        ? 'border-[#15803D] bg-emerald-50 text-[#15803D]'
                        : 'border-[#DC2626] bg-white text-slate-950'
                        }`}
                    >
                      {admis === 'oui' ? '✓' : ''}
                    </span>
                    <span
                      className={`text-xs print:text-[10px] font-extrabold leading-tight ${admis === 'oui' ? 'text-[#15803D]' : 'text-[#DC2626]'
                        }`}
                    >
                      oui
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => isCurrent && updateExtras({ admis: admis === 'non' ? 'oui' : 'non' })}
                    className="flex flex-col items-center cursor-pointer"
                  >
                    <span
                      className={`w-9 h-5 print:w-8 print:h-4 rounded border-[1.5px] border-[#DC2626] flex items-center justify-center font-black text-sm leading-none ${admis === 'non' ? 'bg-red-50 text-[#DC2626]' : 'bg-white text-slate-950'
                        }`}
                    >
                      {admis === 'non' ? '✗' : ''}
                    </span>
                    <span className="text-xs print:text-[10px] font-extrabold text-[#DC2626] leading-tight">
                      non
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const renderSecondaryBulletin = (targetStu?: StudentItem) => {
    const curStu = targetStu || student
    if (!curStu || !cls) return null
    const isCurrent = curStu.id === student?.id

    const secondarySubjects = subjects.filter(s => s.cycle === 'secondaire')
    let totalCoef = 0
    let totalProduct = 0

    const rows = secondarySubjects.map(subj => {
      let cScoreVal = ''
      let compScoreVal = ''
      let teacherVal = ''
      let apprVal = ''

      if (isCurrent) {
        const grades = localSecGrades[subj.id] || { cScore: '', compScore: '' }
        cScoreVal = grades.cScore
        compScoreVal = grades.compScore
        teacherVal = secTeachers[subj.id] || ''
        apprVal = secAppr[subj.id] !== undefined ? secAppr[subj.id] : ''
      } else {
        const g = secondaryGrades.find(g => g.student_id === curStu.id && g.subject_id === subj.id && g.term === selectedTerm)
        cScoreVal = g?.class_score !== null && g?.class_score !== undefined ? g.class_score.toString() : ''
        compScoreVal = g?.comp_score !== null && g?.comp_score !== undefined ? g.comp_score.toString() : ''
      }

      const cScore = parseFloat(cScoreVal)
      const compScore = parseFloat(compScoreVal)

      let moy = null
      if (!isNaN(cScore) && !isNaN(compScore)) {
        moy = (cScore + compScore) / 2
      } else if (!isNaN(cScore)) {
        moy = cScore
      } else if (!isNaN(compScore)) {
        moy = compScore
      }

      const realCoef = getCoefficientForSubject(subj.name, cls.name, cls.level, subj.coefficient)
      let produit = null
      if (moy !== null) {
        produit = moy * realCoef
        totalCoef += realCoef
        totalProduct += produit
      }

      let defaultAppr = ''
      if (moy !== null) {
        if (moy >= 16) defaultAppr = 'Très Bien'
        else if (moy >= 14) defaultAppr = 'Bien'
        else if (moy >= 12) defaultAppr = 'Assez Bien'
        else if (moy >= 10) defaultAppr = 'Passable'
        else defaultAppr = 'Insuffisant'
      }

      return {
        ...subj,
        coefficient: realCoef,
        cScore: cScoreVal,
        compScore: compScoreVal,
        moy,
        produit,
        teacher: teacherVal,
        appr: apprVal || defaultAppr
      }
    })

    const termAvg = totalCoef > 0 ? (totalProduct / totalCoef).toFixed(2) : '0.00'

    const isLyceeEnd = selectedTerm === '2e_semestre'
    const isCollegeEnd = selectedTerm === '3eme_trimestre' || selectedTerm === '3e_trimestre'

    const computeStuTermAvg = (t: string) => {
      const tGrades = secondaryGrades.filter(g => g.student_id === curStu.id && g.term === t)
      if (tGrades.length === 0) return ''
      let coefSum = 0, prodSum = 0
      tGrades.forEach(g => {
        const sub = subjects.find(s => s.id === g.subject_id)
        const cVal = g.class_score !== null ? Number(g.class_score) : NaN
        const compVal = g.comp_score !== null ? Number(g.comp_score) : NaN
        let moy = null
        if (!isNaN(cVal) && !isNaN(compVal)) moy = (cVal + compVal) / 2
        else if (!isNaN(cVal)) moy = cVal
        else if (!isNaN(compVal)) moy = compVal
        if (moy !== null) {
          const coef = getCoefficientForSubject(sub?.name || '', cls.name, cls.level, sub?.coefficient || 2)
          coefSum += coef
          prodSum += moy * coef
        }
      })
      return coefSum > 0 ? (prodSum / coefSum).toFixed(2) : ''
    }

    const t1Val = isCurrent ? secStats.t1 : computeStuTermAvg(selectedLevel === 'lycee' ? '1er_semestre' : '1er_trimestre')
    const t2Val = isCurrent ? secStats.t2 : computeStuTermAvg('2e_trimestre')

    let computedAnnualCollege = ''
    if (isCollegeEnd) {
      const v1 = parseFloat(t1Val)
      const v2 = parseFloat(t2Val)
      const v3 = parseFloat(termAvg)
      if (!isNaN(v1) && !isNaN(v2) && !isNaN(v3)) {
        computedAnnualCollege = calculateCollegeAnnualAverage(v1, v2, v3)?.toFixed(2) || ''
      }
    }

    let computedAnnualLycee = ''
    if (isLyceeEnd) {
      const v1 = parseFloat(t1Val)
      const v2 = parseFloat(termAvg)
      if (!isNaN(v1) && !isNaN(v2)) {
        computedAnnualLycee = calculateLyceeAnnualAverage(v1, v2)?.toFixed(2) || ''
      }
    }

    const effectiveAnnual = isCurrent
      ? (secStats.annual_t3 || (isCollegeEnd ? computedAnnualCollege : isLyceeEnd ? computedAnnualLycee : ''))
      : (isCollegeEnd ? computedAnnualCollege : isLyceeEnd ? computedAnnualLycee : '')

    return (
      <div className="bg-white p-6 sm:p-8 print:p-0 rounded-xl shadow-sm border border-[var(--color-outline-variant)] print:border-none print:shadow-none print:rounded-none text-black relative bulletin-page" ref={printRef}>

        {/* Header */}
        <div className="flex justify-between items-center gap-2 border-b-2 border-black pb-3 print:pb-2 mb-5 print:mb-3">
          <div className="w-[34%] text-left">
            <h2 className="font-bold text-xs sm:text-sm print:text-[10.5px] uppercase tracking-wide whitespace-nowrap">RÉPUBLIQUE TOGOLAISE</h2>
            <p className="text-xs print:text-[9px] italic text-gray-600">Travail - Liberté - Patrie</p>
            <p className="text-[11px] print:text-[8.5px] text-gray-600 font-medium mt-0.5">Ministère des Enseignements Primaire, Secondaire et Technique</p>
            {schoolCity && <p className="text-xs print:text-[9px] text-gray-600 font-medium">Ville : {schoolCity}</p>}
            {schoolPhone && <p className="text-xs print:text-[9px] text-gray-600 font-medium">Tél : {schoolPhone}</p>}
          </div>

          <div className="w-[32%] text-center flex flex-col items-center">
            {schoolLogo ? (
              <img
                src={schoolLogo}
                alt="Logo Établissement"
                className="h-14 w-14 print:h-11 print:w-11 object-contain mb-1 rounded-full border border-gray-200"
                crossOrigin="anonymous"
              />
            ) : null}
            <h1 className="font-black text-lg sm:text-xl print:text-[14px] uppercase tracking-wide leading-tight">{getDisplaySchoolTitle()}</h1>
            <div className="mt-1 px-2.5 py-0.5 border border-black inline-block rounded text-[11px] print:text-[9px] font-bold uppercase tracking-wider bg-gray-50">
              {selectedLevel === 'lycee'
                ? `BULLETIN DU ${selectedTerm === '2e_semestre' ? '2E SEMESTRE' : '1ER SEMESTRE'} - LYCÉE`
                : selectedLevel === 'college'
                  ? `BULLETIN DU ${selectedTerm === '3e_trimestre' ? '3E TRIMESTRE' : selectedTerm === '2e_trimestre' ? '2E TRIMESTRE' : '1ER TRIMESTRE'} - COLLÈGE`
                  : 'BULLETIN DE NOTES'}
            </div>
          </div>

          <div className="w-[34%] text-right">
            <p className="font-bold text-xs sm:text-sm print:text-[10.5px] whitespace-nowrap">Année Scolaire : {academicYearDisplay}</p>
            <p className="font-semibold text-gray-700 text-xs mt-1 uppercase">
              {selectedTerm === '1er_semestre' ? '1er Semestre' :
                selectedTerm === '2e_semestre' ? '2e Semestre' :
                  selectedTerm === '1er_trimestre' ? '1er Trimestre' :
                    selectedTerm === '2e_trimestre' ? '2e Trimestre' :
                      selectedTerm === '3e_trimestre' ? '3e Trimestre' :
                        selectedTerm.replace('_', ' ')}
            </p>
          </div>
        </div>

        {/* Student Info */}
        <div className="flex justify-between items-center mb-8 bg-gray-50 p-4 rounded-lg border border-gray-200">
          <div>
            <p className="text-sm text-gray-600">Nom et Prénom(s)</p>
            <p className="text-lg font-bold">{curStu.last_name} {curStu.first_name}</p>
          </div>
          <div className="text-center">
            <p className="text-sm text-gray-600">Classe / Série</p>
            <p className="text-lg font-bold">{cls.name}</p>
            {(() => {
              const sKey = detectClassSeriesKey(cls.name, cls.level);
              if (!sKey) return null;
              return (
                <span className="inline-block mt-0.5 px-2 py-0.5 text-xs font-bold bg-blue-100 text-blue-900 rounded">
                  {LYCEE_SERIES_CONFIG[sKey].label}
                </span>
              );
            })()}
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-600">Matricule</p>
            <p className="text-lg font-bold">{curStu.matricule}</p>
          </div>
        </div>

        {/* Grades Table */}
        <div className="overflow-x-auto mb-8">
          <table className="w-full text-sm border-collapse border border-black bulletin-table">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black p-2 text-left">MATIÈRES</th>
                <th className="border border-black p-2 text-center w-16">{selectedLevel === 'lycee' ? 'DEVOIR' : 'NOTE CL.'}</th>
                <th className="border border-black p-2 text-center w-16">COMPO.</th>
                <th className="border border-black p-2 text-center w-16 bg-gray-200">MOY. /20</th>
                <th className="border border-black p-2 text-center w-12">COEF</th>
                <th className="border border-black p-2 text-center w-20 bg-gray-200">PRODUIT</th>
                <th className="border border-black p-2 text-left w-32">NOM DES PROFESSEURS</th>
                <th className="border border-black p-2 text-left pl-4">APPRÉCIATION</th>
                <th className="border border-black p-2 text-center w-24">SIGNATURE</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.id}>
                  <td className="border border-black p-2 font-semibold">{row.name}</td>
                  <td className="border border-black p-0 text-center">
                    {isCurrent ? (
                      <input
                        type="text"
                        className="w-full h-full p-2 text-center outline-none bg-transparent hover:bg-gray-50 focus:bg-blue-50 font-medium print-input"
                        value={row.cScore}
                        onChange={e => setLocalSecGrades({ ...localSecGrades, [row.id]: { ...localSecGrades[row.id], cScore: e.target.value } })}
                      />
                    ) : (
                      <span className="p-2 inline-block font-medium">{row.cScore}</span>
                    )}
                  </td>
                  <td className="border border-black p-0 text-center">
                    {isCurrent ? (
                      <input
                        type="text"
                        className="w-full h-full p-2 text-center outline-none bg-transparent hover:bg-gray-50 focus:bg-blue-50 font-medium print-input"
                        value={row.compScore}
                        onChange={e => setLocalSecGrades({ ...localSecGrades, [row.id]: { ...localSecGrades[row.id], compScore: e.target.value } })}
                      />
                    ) : (
                      <span className="p-2 inline-block font-medium">{row.compScore}</span>
                    )}
                  </td>
                  <td className="border border-black p-2 text-center font-bold bg-gray-100">{row.moy !== null ? row.moy.toFixed(2) : ''}</td>
                  <td className="border border-black p-2 text-center">{row.coefficient}</td>
                  <td className="border border-black p-2 text-center font-bold bg-gray-100">{row.produit !== null ? row.produit.toFixed(2) : ''}</td>
                  <td className="border border-black p-0 text-left">
                    {isCurrent ? (
                      <input
                        type="text"
                        className="w-full h-full p-2 outline-none bg-transparent hover:bg-gray-50 focus:bg-blue-50 text-xs print-input text-left"
                        value={secTeachers[row.id] || ''}
                        onChange={e => setSecTeachers({ ...secTeachers, [row.id]: e.target.value })}
                      />
                    ) : (
                      <span className="p-2 text-xs text-left inline-block">{row.teacher}</span>
                    )}
                  </td>
                  <td className="border border-black p-0 text-left">
                    {isCurrent ? (
                      <input
                        type="text"
                        className="w-full h-full p-2 pl-4 outline-none bg-transparent hover:bg-gray-50 focus:bg-blue-50 italic print-input text-left"
                        value={row.appr}
                        onChange={e => setSecAppr({ ...secAppr, [row.id]: e.target.value })}
                      />
                    ) : (
                      <span className="p-2 pl-4 italic text-left inline-block">{row.appr}</span>
                    )}
                  </td>
                  <td className="border border-black p-2"></td>
                </tr>
              ))}
              {/* Totals */}
              <tr className="bg-gray-100 font-bold border-t-2 border-black">
                <td colSpan={4} className="border border-black p-2 text-right">TOTAL</td>
                <td className="border border-black p-2 text-center">{totalCoef}</td>
                <td className="border border-black p-2 text-center">{totalProduct.toFixed(2)}</td>
                <td colSpan={3} className="border border-black p-2"></td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Results */}
        <div className="flex gap-8 mb-8">
          <div className="w-1/2 p-6 bg-gray-50 border border-gray-200 rounded-xl flex flex-col justify-center items-center relative overflow-hidden">
            <p className="text-gray-600 font-semibold mb-2 relative z-10">MOYENNE TRIMESTRIELLE</p>
            <p className="text-4xl font-black text-black relative z-10">{termAvg} <span className="text-xl text-gray-500 font-medium">/ 20</span></p>
          </div>
          <div className="w-1/2 p-6 bg-gray-50 border border-gray-200 rounded-xl flex flex-col justify-center items-center">
            <p className="text-gray-600 font-semibold mb-2">RANG</p>
            <div className="text-4xl font-black text-black flex items-center justify-center">
              {isCurrent ? (
                <>
                  <input
                    type="text"
                    className="w-24 text-center bg-transparent outline-none border-b-2 border-transparent hover:border-gray-300 focus:border-[var(--color-primary)] print-input"
                    placeholder={computedSecondaryRanks.ranks[curStu.id]?.rankText || "-"}
                    value={secRank !== '' ? secRank : (computedSecondaryRanks.ranks[curStu.id]?.rankText || '')}
                    onChange={e => setSecRank(e.target.value)}
                  />
                  <span className="text-sm font-medium text-gray-500 mx-1">/</span>
                  <input
                    type="text"
                    className="w-12 text-sm font-medium text-gray-500 text-center bg-transparent outline-none border-b border-transparent hover:border-gray-300 focus:border-[var(--color-primary)] print-input print:text-gray-500"
                    value={secTotalStudents !== '' ? secTotalStudents : (computedSecondaryRanks.totalClassed > 0 ? computedSecondaryRanks.totalClassed.toString() : availableStudents.length.toString())}
                    onChange={e => setSecTotalStudents(e.target.value)}
                  />
                </>
              ) : (
                <span>
                  {computedSecondaryRanks.ranks[curStu.id]?.rankText || '-'}
                  <span className="text-sm font-medium text-gray-500 mx-1">
                    / {computedSecondaryRanks.totalClassed > 0 ? computedSecondaryRanks.totalClassed : availableStudents.length}
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Statistics Block */}
        {selectedTerm === '2e_semestre' ? (
          <div className="grid grid-cols-3 gap-4 mb-8">
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moy. 1er Semestre</p>
              {isCurrent ? (
                <input type="text" className="w-full text-center font-bold bg-transparent outline-none mt-1 print-input" placeholder="-" value={secStats.t1} onChange={e => setSecStats({ ...secStats, t1: e.target.value })} />
              ) : (
                <div className="text-center font-bold mt-1">{t1Val || '-'}</div>
              )}
            </div>
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moy. 2ème Semestre</p>
              <div className="text-center font-bold mt-1">{termAvg}</div>
            </div>
            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xl text-center">
              <p className="text-xs text-blue-900 font-bold uppercase">Moy. Annuelle (S1+S2)/2</p>
              {isCurrent ? (
                <input
                  type="text"
                  className="w-full text-center font-black text-blue-900 bg-transparent outline-none mt-1 print-input text-lg"
                  placeholder={computedAnnualLycee || "-"}
                  value={effectiveAnnual}
                  onChange={e => setSecStats({ ...secStats, annual_t3: e.target.value })}
                />
              ) : (
                <div className="text-center font-black text-blue-900 text-lg mt-1">{effectiveAnnual || '-'}</div>
              )}
              <span className="text-[10px] text-blue-800 font-semibold">Passage si ≥ 10/20</span>
            </div>
          </div>
        ) : selectedTerm === '3eme_trimestre' || selectedTerm === '3e_trimestre' ? (
          <div className="grid grid-cols-4 gap-4 mb-8">
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moy. 1er Trim.</p>
              {isCurrent ? (
                <input type="text" className="w-full text-center font-bold bg-transparent outline-none mt-1 print-input" placeholder="-" value={secStats.t1} onChange={e => setSecStats({ ...secStats, t1: e.target.value })} />
              ) : (
                <div className="text-center font-bold mt-1">{t1Val || '-'}</div>
              )}
            </div>
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moy. 2ème Trim.</p>
              {isCurrent ? (
                <input type="text" className="w-full text-center font-bold bg-transparent outline-none mt-1 print-input" placeholder="-" value={secStats.t2} onChange={e => setSecStats({ ...secStats, t2: e.target.value })} />
              ) : (
                <div className="text-center font-bold mt-1">{t2Val || '-'}</div>
              )}
            </div>
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moy. 3ème Trim.</p>
              <div className="text-center font-bold mt-1">{termAvg}</div>
            </div>
            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xl text-center">
              <p className="text-xs text-blue-900 font-bold uppercase">Moy. Annuelle (T1+T2+T3)/3</p>
              {isCurrent ? (
                <input
                  type="text"
                  className="w-full text-center font-black text-blue-900 bg-transparent outline-none mt-1 print-input text-lg"
                  placeholder={computedAnnualCollege || "-"}
                  value={effectiveAnnual}
                  onChange={e => setSecStats({ ...secStats, annual_t3: e.target.value })}
                />
              ) : (
                <div className="text-center font-black text-blue-900 text-lg mt-1">{effectiveAnnual || '-'}</div>
              )}
              <span className="text-[10px] text-blue-800 font-semibold">Passage si ≥ 10/20</span>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4 mb-8">
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moyenne la plus faible</p>
              {isCurrent ? (
                <input
                  type="text"
                  className="w-full text-center font-bold bg-transparent outline-none mt-1 print-input"
                  placeholder={computedSecondaryRanks.minAvg}
                  value={secStats.min !== '' ? secStats.min : (computedSecondaryRanks.minAvg !== '-' ? computedSecondaryRanks.minAvg : '')}
                  onChange={e => setSecStats({ ...secStats, min: e.target.value })}
                />
              ) : (
                <div className="text-center font-bold mt-1">{computedSecondaryRanks.minAvg}</div>
              )}
            </div>
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moyenne la plus forte</p>
              {isCurrent ? (
                <input
                  type="text"
                  className="w-full text-center font-bold bg-transparent outline-none mt-1 print-input"
                  placeholder={computedSecondaryRanks.maxAvg}
                  value={secStats.max !== '' ? secStats.max : (computedSecondaryRanks.maxAvg !== '-' ? computedSecondaryRanks.maxAvg : '')}
                  onChange={e => setSecStats({ ...secStats, max: e.target.value })}
                />
              ) : (
                <div className="text-center font-bold mt-1">{computedSecondaryRanks.maxAvg}</div>
              )}
            </div>
            <div className="bg-gray-50 border border-gray-200 p-3 rounded-xl text-center">
              <p className="text-xs text-gray-600 font-semibold uppercase">Moyenne {selectedLevel === 'lycee' ? '1er Semestre' : 'Trimestrielle'}</p>
              <div className="text-center font-bold mt-1">{termAvg}</div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex justify-between items-start mt-12 print:mt-4 px-8 print:px-2">
          <div className="text-center w-1/3 flex flex-col items-center">
            <p className="font-bold underline mb-10">Le Professeur Principal</p>
            <input
              type="text"
              placeholder="Saisir le nom..."
              className="print-input text-center font-bold text-gray-800 outline-none hover:bg-gray-50 focus:bg-blue-50 p-2 w-56 border-b border-transparent focus:border-gray-300 mb-4"
            />
            <div className="w-full text-left flex flex-col items-center">
              <p className="font-bold underline mb-2">Appréciation :</p>
              {isCurrent ? (
                <input
                  type="text"
                  placeholder="Appréciation..."
                  className="print-input text-center text-gray-800 outline-none hover:bg-gray-50 focus:bg-blue-50 p-1 w-full border-b border-gray-300 focus:border-[var(--color-primary)]"
                  value={secFooterInfo.appreciation}
                  onChange={e => setSecFooterInfo({ ...secFooterInfo, appreciation: e.target.value })}
                />
              ) : (
                <span className="text-sm font-semibold text-gray-800">{secFooterInfo.appreciation || '—'}</span>
              )}
            </div>
          </div>
          <div className="text-center w-1/3 flex flex-col items-center">
            <div className="border border-black p-4 rounded-lg inline-block text-left w-full mb-4">
              <p className="font-bold mb-2 underline">Décision du conseil</p>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Number(termAvg) >= 14} readOnly className="print-checkbox" /> Félicitations</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Number(termAvg) >= 12 && Number(termAvg) < 14} readOnly className="print-checkbox" /> Encouragements</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Number(termAvg) >= 10 && Number(termAvg) < 12} readOnly className="print-checkbox" /> Tableau d'honneur</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={Number(termAvg) > 0 && Number(termAvg) < 10} readOnly className="print-checkbox" /> Avertissement</label>
            </div>
            {renderStamp()}
          </div>
          <div className="text-center w-1/3 flex flex-col items-center">
            <p className="font-bold underline mb-2">Le Chef d'Établissement</p>
            {schoolSignature && (
              <img
                src={schoolSignature}
                alt="Signature Direction"
                className="h-12 object-contain mix-blend-multiply my-1"
                crossOrigin="anonymous"
              />
            )}
            <input
              type="text"
              placeholder="Saisir le nom..."
              defaultValue={schoolDirector || ''}
              className="print-input text-center font-bold text-gray-800 outline-none hover:bg-gray-50 focus:bg-blue-50 p-1 w-56 border-b border-transparent focus:border-gray-300 mb-4"
            />
            <div className="w-full text-left flex flex-col items-center">
              <p className="font-bold underline mb-2">Décision du chef d'établissement :</p>
              {isCurrent ? (
                <input
                  type="text"
                  placeholder={effectiveAnnual ? (Number(effectiveAnnual) >= 10 ? 'Passe en classe supérieure (Admis)' : 'Redouble la classe') : 'Décision...'}
                  className="print-input text-center text-gray-800 outline-none hover:bg-gray-50 focus:bg-blue-50 p-1 w-full border-b border-gray-300 focus:border-[var(--color-primary)]"
                  value={secFooterInfo.decision}
                  onChange={e => setSecFooterInfo({ ...secFooterInfo, decision: e.target.value })}
                />
              ) : (
                <span className="text-sm font-semibold text-gray-800">
                  {secFooterInfo.decision || (effectiveAnnual ? (Number(effectiveAnnual) >= 10 ? 'Passe en classe supérieure (Admis)' : 'Redouble la classe') : '—')}
                </span>
              )}
              {isCurrent && effectiveAnnual && !secFooterInfo.decision && (
                <p className="text-[10px] text-blue-800 mt-1 font-semibold print:hidden">
                  Décision annuelle calculée ({effectiveAnnual}/20) : {Number(effectiveAnnual) >= 10 ? 'Passage en classe supérieure' : 'Redoublement'}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 print:p-0 print:overflow-visible bg-[var(--color-surface)] print:bg-white custom-scrollbar">
      <div className="max-w-[1280px] print:max-w-none mx-auto space-y-6 print:space-y-0">

        {/* En-tête Exécutif — Stripe Royal Indigo & Sapphire */}
        <div className="print:hidden relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#1E293B] via-[#312E81] to-[#4338CA] px-6 py-5 text-white shadow-[0_14px_34px_-12px_rgba(67,56,202,0.45)] ring-1 ring-indigo-400/25 sm:px-7 sm:py-6">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-indigo-400/25 blur-3xl" />
            <div className="absolute -bottom-20 left-1/3 h-48 w-72 rounded-full bg-sky-400/15 blur-3xl" />
          </div>
          <div className="relative z-10">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-50 ring-1 ring-inset ring-white/25 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              Académique · Éditions Officielles
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">Bulletins & Livrets Scolaires</h2>
            <p className="mt-1 text-[13px] font-medium text-indigo-100/90 sm:text-sm">Saisissez les notes directement sur le bulletin officiel et imprimez en individuel ou par classe entière.</p>
          </div>
        </div>

        {/* Filtres de sélection */}
        <div className="print:hidden flex flex-col gap-4 bg-[var(--color-surface-container-lowest)] p-6 rounded-2xl border border-[var(--color-outline-variant)] shadow-xs">
          <div className="flex flex-wrap gap-4 items-end">
            <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-[var(--color-on-surface)]">Niveau</label>
              <select
                value={selectedLevel}
                onChange={(e) => {
                  const val = e.target.value
                  setSelectedLevel(val)
                  setSelectedClass('')
                  setSelectedStudent('')
                  if (val === 'lycee') {
                    setSelectedTerm('1er_semestre')
                  } else if (val === 'college') {
                    setSelectedTerm('1er_trimestre')
                  }
                }}
                className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
              >
                <option value="">Sélectionner un niveau...</option>
                <option value="maternelle">Maternelle</option>
                <option value="primaire">Primaire</option>
                <option value="college">Collège</option>
                <option value="lycee">Lycée</option>
              </select>
            </div>

            <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-[var(--color-on-surface)]">Classe</label>
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value)
                  setSelectedStudent('')
                }}
                className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                disabled={!selectedLevel}
              >
                <option value="">Sélectionner une classe...</option>
                {availableClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            {selectedLevel === 'college' && (
              <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Trimestre</label>
                <select
                  value={selectedTerm}
                  onChange={(e) => setSelectedTerm(e.target.value)}
                  className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                >
                  <option value="1er_trimestre">1er Trimestre</option>
                  <option value="2e_trimestre">2e Trimestre</option>
                  <option value="3e_trimestre">3e Trimestre</option>
                </select>
              </div>
            )}

            {selectedLevel === 'lycee' && (
              <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Semestre</label>
                <select
                  value={selectedTerm}
                  onChange={(e) => setSelectedTerm(e.target.value)}
                  className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                >
                  <option value="1er_semestre">1er Semestre</option>
                  <option value="2e_semestre">2e Semestre</option>
                </select>
              </div>
            )}

            {selectedLevel === 'secondaire' && (
              <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Période</label>
                <select
                  value={selectedTerm}
                  onChange={(e) => setSelectedTerm(e.target.value)}
                  className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                >
                  <option value="1er_trimestre">1er Trimestre</option>
                  <option value="2e_trimestre">2e Trimestre</option>
                  <option value="3e_trimestre">3e Trimestre</option>
                  <option value="1er_semestre">1er Semestre</option>
                  <option value="2e_semestre">2e Semestre</option>
                </select>
              </div>
            )}

            <div className="flex-1 min-w-[150px] flex flex-col gap-1.5">
              <label className="text-sm font-semibold text-[var(--color-on-surface)]">Élève</label>
              <select
                value={selectedStudent}
                onChange={(e) => setSelectedStudent(e.target.value)}
                className="w-full h-11 px-3 border border-[var(--color-outline-variant)] rounded-lg text-sm focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                disabled={!selectedClass}
              >
                <option value="">Sélectionner un élève...</option>
                {availableStudents.map(s => <option key={s.id} value={s.id}>{s.last_name} {s.first_name}</option>)}
              </select>
            </div>

            {selectedClass && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={handlePrintAllClass}
                  disabled={availableStudents.length === 0 || isPrintingAllClass || isPublishingClass}
                  className="h-11 px-4 bg-blue-700 hover:bg-blue-800 text-white font-bold rounded-lg disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm"
                  title="Lancer l'impression directe pour tous les élèves de la classe"
                >
                  <Printer className="w-5 h-5" />
                  {isPrintingAllClass ? 'Impression...' : 'Imprimer toute la classe'}
                </button>
                <button
                  onClick={handleGenerateClassPDF}
                  disabled={publishStatus === 'loading' || isPublishingClass || availableStudents.length === 0}
                  className="h-11 px-5 bg-[#004532] text-white font-bold rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm"
                >
                  <FileDown className="w-5 h-5" />
                  {publishStatus === 'loading' ? 'Génération...' : 'Télécharger PDF Classe'}
                </button>
                <button
                  onClick={handlePublishClassPDF}
                  disabled={isPublishingClass || publishStatus === 'loading' || availableStudents.length === 0}
                  className="h-11 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm"
                  title="Publier les bulletins de toute la classe vers l'Espace Parent"
                >
                  <Send className="w-5 h-5" />
                  {isPublishingClass ? 'Publication...' : 'Publier toute la classe'}
                </button>
              </div>
            )}
          </div>
        </div>

        {isPrintingAllClass ? (
          <div className="print-container space-y-8 print:space-y-0">
            {availableStudents.map((stu, idx) => (
              <div
                key={stu.id}
                className={idx < availableStudents.length - 1 ? "page-break-after-always mb-8 print:mb-0" : ""}
              >
                {selectedLevel === 'primaire' || selectedLevel === 'maternelle'
                  ? renderPrimaryLivret(stu)
                  : renderSecondaryBulletin(stu)}
              </div>
            ))}
          </div>
        ) : selectedStudent ? (
          <div className="bg-[var(--color-surface-container-lowest)] p-6 print:p-0 print:bg-white rounded-xl border border-[var(--color-outline-variant)] print:border-none shadow-sm print:shadow-none">
            <div className="print:hidden flex flex-wrap justify-between items-center gap-3 mb-6">
              <p className="text-sm text-[var(--color-on-surface-variant)]">
                💡 Vous pouvez cliquer sur toutes les cases et lignes pointillées ci-dessous pour compléter et modifier les notes, coefficients, observations et décisions directement.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                {(selectedLevel === 'primaire' || selectedLevel === 'maternelle') && (
                  <>
                    {selectedClass && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700">
                        <span className="text-slate-500 whitespace-nowrap">Chargé du cours :</span>
                        <input
                          type="text"
                          list="scogestia-staff-names"
                          value={localPrimExtras.teacherName ?? effectiveTeacherByClassId[selectedClass] ?? ''}
                          onChange={e => {
                            const val = e.target.value
                            setLocalPrimExtras(prev => ({ ...prev, teacherName: val }))
                            setClassTeacherOverrides(prev => ({ ...prev, [selectedClass]: val }))
                          }}
                          onBlur={e => void persistClassTitulaire(selectedClass, e.target.value)}
                          placeholder="Titulaire..."
                          title="Titulaire / Chargé du cours de toute la classe"
                          className="w-36 bg-transparent font-extrabold text-slate-900 outline-none"
                        />
                      </div>
                    )}
                    <datalist id="scogestia-staff-names">
                      {staffNames.map(nm => (
                        <option key={nm} value={nm} />
                      ))}
                    </datalist>
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700">
                      <span className="text-slate-500 whitespace-nowrap">Rentrée :</span>
                      <input
                        type="text"
                        value={reentryDateValue}
                        onChange={e => setReentryDateValue(e.target.value)}
                        onBlur={e => void handleGlobalReentryDateBlur(e.target.value)}
                        placeholder="14/09/2026"
                        title="Date de la rentrée scolaire (s'applique à tous les élèves)"
                        className="w-24 bg-transparent font-extrabold text-[#1D4ED8] outline-none"
                      />
                    </div>
                    <div className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs font-bold">
                      <span className="px-2 text-slate-600">Moyenne :</span>
                      <button
                        type="button"
                        onClick={() => setPrimaryScale(20)}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${primaryScale === 20 ? 'bg-[#1D4ED8] text-white shadow-2xs' : 'text-slate-700 hover:bg-white/60'
                          }`}
                      >
                        / 20
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrimaryScale(10)}
                        className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${primaryScale === 10 ? 'bg-[#1D4ED8] text-white shadow-2xs' : 'text-slate-700 hover:bg-white/60'
                          }`}
                      >
                        / 10
                      </button>
                    </div>
                  </>
                )}
                <button
                  onClick={handlePublishPDF}
                  disabled={!selectedStudent || publishStatus === 'loading'}
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {publishStatus === 'loading' ? 'Génération...' : publishStatus === 'success' ? '✔ Publié' : publishStatus === 'error' ? '✖ Erreur' : 'Publier vers Espace Parent'}
                </button>
                <button
                  onClick={handleDownloadSinglePDF}
                  disabled={!selectedStudent || isDownloadingSinglePdf}
                  className="px-4 py-2 bg-[#004532] text-white rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Télécharger ou partager le bulletin en PDF"
                >
                  {isDownloadingSinglePdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileDown className="w-4 h-4" />
                  )}
                  <span>{isDownloadingSinglePdf ? 'Préparation PDF…' : 'Télécharger PDF'}</span>
                </button>
                <button
                  onClick={handlePrint}
                  disabled={!selectedStudent || isDownloadingSinglePdf}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimer / PDF</span>
                </button>
                <button
                  onClick={selectedLevel === 'primaire' || selectedLevel === 'maternelle' ? handleSavePrimary : handleSaveSecondary}
                  disabled={isPending || !selectedStudent}
                  className="px-4 py-2 bg-[var(--color-primary)] text-white rounded-lg hover:bg-opacity-90 disabled:opacity-50 transition-colors flex items-center gap-2 cursor-pointer"
                >
                  {isPending ? 'Enregistrement...' : saveSuccess ? 'Enregistré ✔' : 'Enregistrer'}
                </button>
              </div>
            </div>

            {/* Render appropriate bulletin */}
            <div className="print-container overflow-x-auto print:overflow-visible custom-scrollbar pb-4 print:pb-0">
              <div className="min-w-[780px] print:min-w-0 print:w-full print:mx-auto">
                {selectedLevel === 'primaire' || selectedLevel === 'maternelle' ? renderPrimaryLivret() : renderSecondaryBulletin()}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[var(--color-surface-container-lowest)] p-12 rounded-xl border border-[var(--color-outline-variant)] flex flex-col items-center justify-center text-[var(--color-on-surface-variant)] shadow-sm">
            <GraduationCap className="w-12 h-12 mb-4 opacity-50" />
            <p className="text-lg font-medium">Sélectionnez un niveau, une classe et un élève</p>
            <p className="text-sm mt-1">Le bulletin s&apos;affichera ici. Vous pouvez également cliquer sur &quot;Imprimer toute la classe&quot;, &quot;Télécharger PDF Classe&quot; ou &quot;Publier toute la classe&quot;.</p>
          </div>
        )}
      </div>

      <style dangerouslySetInnerHTML={{
        __html: `
        @page {
          size: A4 portrait;
          margin: 6mm;
        }
        @media print {
          .print-container {
            position: static !important;
            width: 100% !important;
            max-width: 196mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .page-break-after-always {
            break-after: page;
            page-break-after: always;
          }
          .print-input {
            border: none !important;
            background: transparent !important;
            padding: 0 !important;
          }
          .prim-dotted-input {
            border-top: none !important;
            border-left: none !important;
            border-right: none !important;
            border-bottom: 1px dotted #64748b !important;
            background: transparent !important;
            padding: 0 !important;
          }
          .prim-dotted-blue {
            border-top: none !important;
            border-left: none !important;
            border-right: none !important;
            border-bottom: 1px dotted #1d4ed8 !important;
            background: transparent !important;
            padding: 0 !important;
          }
          .prim-dotted-top {
            border-bottom: none !important;
            border-left: none !important;
            border-right: none !important;
            border-top: 1px dotted #94a3b8 !important;
            background: transparent !important;
            padding: 2px 0 0 0 !important;
          }
          /* Print checkboxes beautifully */
          .print-checkbox {
            appearance: none;
            width: 14px;
            height: 14px;
            border: 1px solid black;
            display: inline-block;
            position: relative;
          }
          .print-checkbox:checked::after {
            content: "X";
            position: absolute;
            top: -2px;
            left: 2px;
            font-size: 14px;
            font-weight: bold;
          }
        }
      `}} />
    </div>
  )
}
