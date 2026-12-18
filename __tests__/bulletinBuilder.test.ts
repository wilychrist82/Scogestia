import { describe, it, expect } from 'vitest'
import { renderToBuffer } from '@react-pdf/renderer'
import { BulletinDocument } from '../components/pdf/BulletinDocument'
import { resolveTeacherByClassId } from '../lib/class-titulaire'
import {
  buildStudentBulletinData,
  preparePrimarySubjects,
  type BulletinClassItem,
  type BulletinStudentItem,
  type BulletinSubjectItem,
} from '../lib/bulletin-builder'
import { computePrimaryMonthClassRanks, computeSecondaryClassRanks } from '../lib/academic-curriculum'
import {
  getPrimaryTrimesterObservations,
  isObservationPositive,
  mapSubjectsToPrimaryBulletinTemplate,
  parsePrimaryBulletinInfoRecord,
  serializePrimaryBulletinInfoRecord,
  sumPrimaryBulletinCoefs,
} from '../lib/primary-bulletin-template'

describe('bulletin-builder helpers', () => {
  describe('preparePrimarySubjects', () => {
    it('filters out secondary subjects, deduplicates accents, and injects virtual Étude de texte when missing', () => {
      const subjects: BulletinSubjectItem[] = [
        { id: 'sec-1', name: 'Physique-Chimie', cycle: 'secondaire', category: 'Sciences', coefficient: 2 },
        { id: 'p-1', name: 'Lecture', cycle: 'primaire', category: 'Français', coefficient: 1 },
        { id: 'p-2', name: 'lecture', cycle: 'primaire', category: 'Français', coefficient: 1 },
        { id: 'p-3', name: 'Calcul', cycle: 'primaire', category: 'Mathématiques', coefficient: 1 },
      ]

      const prepared = preparePrimarySubjects(subjects)
      const names = prepared.map((s) => s.name)
      expect(names).toContain('Lecture')
      expect(names).toContain('Calcul')
      expect(names).toContain('Étude de texte')
      expect(names).not.toContain('Physique-Chimie')
      expect(prepared.filter((s) => s.name.toLowerCase() === 'lecture')).toHaveLength(1)
    })

    it('does not duplicate Étude de texte if already present in DB subjects', () => {
      const subjects: BulletinSubjectItem[] = [
        { id: 'p-etude', name: 'Etude de texte', cycle: 'primaire', category: 'Français', coefficient: 1 },
      ]
      const prepared = preparePrimarySubjects(subjects)
      expect(prepared).toHaveLength(1)
      expect(prepared[0].id).toBe('p-etude')
    })
  })

  describe('buildStudentBulletinData - Primaire', () => {
    const classes: BulletinClassItem[] = [{ id: 'cls-cm1', name: 'CM1', level: 'Primaire' }]
    const students: BulletinStudentItem[] = [
      { id: 'stu-1', first_name: 'Kofi', last_name: 'MENSAH', matricule: 'MAT-01', class_id: 'cls-cm1' },
      { id: 'stu-2', first_name: 'Afi', last_name: 'KODJO', matricule: 'MAT-02', class_id: 'cls-cm1' },
    ]
    const subjects: BulletinSubjectItem[] = [
      { id: 'sub-calc', name: 'Calcul', cycle: 'primaire', category: 'Mathématiques', coefficient: 1 },
    ]

    it('builds primary bulletin totals and keeps local edits isolated to selected student', () => {
      const primaryGrades = [
        { student_id: 'stu-1', subject_id: 'sub-calc', month_number: 1, score: 8 },
        { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 1, score: 9 },
      ]
      const localPrimGrades = { 'sub-calc_1': '10' }
      const computedPrimaryRanks = computePrimaryMonthClassRanks({
        students,
        primaryGrades,
        subjects,
        className: 'CM1',
        classLevel: 'Primaire',
        localScoresOverride: localPrimGrades,
        activeStudentId: 'stu-1',
      })

      const dataStu2 = buildStudentBulletinData({
        studentId: 'stu-2',
        selectedStudentId: 'stu-1',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-cm1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades,
        secondaryGrades: [],
        primaryInfo: [{ student_id: 'stu-2', appreciation: 'Très bien', director_decision: 'Encouragements' }],
        computedPrimaryRanks,
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
        localPrimGrades,
        localPrimInfo: { appreciation: 'Persévérer', decision: 'Passable' },
      })

      expect(dataStu2).not.toBeNull()
      expect(dataStu2?.academicYear).toBe('2026-2027')
      expect(dataStu2?.monthTotals?.['1']).toBe('9.00')
      expect(dataStu2?.primaryRows).toHaveLength(17)
      expect(dataStu2?.footerInfo).toEqual({ appreciation: 'Très bien', decision: 'Encouragements' })
      // Au 1er trimestre (sans notes au T3), Moy. Annuelle et Rang Annuel restent vides
      expect(dataStu2?.annualAvg).toBe('')
      expect(dataStu2?.annualRank).toBe('')
    })

    it('auto-computes annual avg/rank ONLY in 3rd term, fills trimester observations & ADMIS, and assigns teacher name', () => {
      const t1Only = buildStudentBulletinData({
        studentId: 'stu-2',
        selectedStudentId: 'stu-1',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-cm1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades: [
          { student_id: 'stu-1', subject_id: 'sub-calc', month_number: 1, score: 4 }, // 8/20 (<10 => non)
          { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 1, score: 9 }, // 18/20 (>=10 => oui)
        ],
        secondaryGrades: [],
        computedPrimaryRanks: {},
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
        teacherByClassId: { 'cls-cm1': 'M. AGBO Kossi' },
      })

      expect(t1Only?.teacherName).toBe('M. AGBO Kossi')
      expect(t1Only?.annualAvg).toBe('')
      expect(t1Only?.annualRank).toBe('')
      expect(t1Only?.primaryExtras?.dirObs?.[0]).toBe('Travail excellent')
      expect(t1Only?.primaryExtras?.dirObs?.[1]).toBe('')
      expect(t1Only?.primaryExtras?.admis).toBe('oui')

      const t1Fail = buildStudentBulletinData({
        studentId: 'stu-1',
        selectedStudentId: 'stu-2',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-cm1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades: [
          { student_id: 'stu-1', subject_id: 'sub-calc', month_number: 1, score: 4 }, // 8/20
          { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 1, score: 9 },
        ],
        secondaryGrades: [],
        computedPrimaryRanks: {},
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
      })
      expect(t1Fail?.primaryExtras?.dirObs?.[0]).toBe('Travail médiocre')
      expect(isObservationPositive(t1Fail?.primaryExtras?.dirObs?.[0] || '')).toBe(false)
      expect(t1Fail?.primaryExtras?.admis).toBe('non')

      const withT3 = buildStudentBulletinData({
        studentId: 'stu-2',
        selectedStudentId: 'stu-1',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-cm1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades: [
          { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 1, score: 8 }, // T1: 16
          { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 4, score: 9 }, // T2: 18
          { student_id: 'stu-2', subject_id: 'sub-calc', month_number: 7, score: 10 }, // T3: 20 => Annual: (16+18+20)/3 = 18.00
        ],
        secondaryGrades: [],
        computedPrimaryRanks: {},
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
      })
      expect(withT3?.annualAvg).toBe('18.00')
      expect(withT3?.annualRank).toBe('1er')
      expect(getPrimaryTrimesterObservations(15, 20)?.isPassing).toBe(true)
    })

    it('renders all 17 rows on the official primary template (leaving ungraded disciplines blank) and round-trips editable bulletin extras', () => {
      const mapped = mapSubjectsToPrimaryBulletinTemplate([
        { id: 's-lec', name: 'Lecture', cycle: 'primaire' },
        { id: 's-cm', name: 'Calcul mental', cycle: 'primaire' },
      ])
      expect(mapped).toHaveLength(17)
      expect(mapped[0].template.label).toBe('Je sais lire (Lecture)')
      expect(mapped[0].dbSubject?.id).toBe('s-lec')
      expect(mapped[1].template.label).toBe('Education sociale (Ecm)')
      expect(mapped[1].dbSubject).toBeNull()
      expect(mapped[1].effectiveSubjectId).toBe('virtual-education-sociale')

      const packed = serializePrimaryBulletinInfoRecord({
        extras: {
          teacherName: 'M. KOFFI',
          dirObs: ['Bon trimestre', '', ''],
          masterObs: ['Sérieux', '', ''],
          parentSign: ['Vu', '', ''],
          admis: 'oui',
          scale: 20,
        },
      })
      const unpacked = parsePrimaryBulletinInfoRecord({
        appreciation: packed.appreciation,
        director_decision: packed.director_decision,
      })
      expect(unpacked.extras.teacherName).toBe('M. KOFFI')
      expect(unpacked.extras.dirObs?.[0]).toBe('Bon trimestre')
      expect(unpacked.extras.admis).toBe('oui')
      expect(unpacked.extras.scale).toBe(20)
    })

    it('sums primary coefficients automatically and propagates stamp, signature and director signatory into PDF payload', () => {
      expect(sumPrimaryBulletinCoefs(['1', '1', '2', '', '1', '1.5'])).toBe('6,5')
      expect(sumPrimaryBulletinCoefs(['', undefined, null])).toBe('')

      const bulletin = buildStudentBulletinData({
        studentId: 'stu-1',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-ce1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        schoolStamp: 'https://cdn.example.com/stamp.png',
        schoolSignature: 'https://cdn.example.com/sig.png',
        schoolDirector: 'M. AMEGANDJE',
        academicYear: '2026-2027',
        students: [
          {
            id: 'stu-1',
            first_name: 'Jeanne',
            last_name: 'AGLO',
            matricule: '1022',
            class_id: 'cls-ce1',
            enrollment_date: '2026-12-18', // Date d'import logiciel (ne doit PAS écraser la rentrée scolaire 14/09/2026)
          },
        ],
        classes: [{ id: 'cls-ce1', name: 'CE1', level: 'Primaire' }],
        subjects: [
          { id: 'sub-lec', name: 'Lecture', cycle: 'primaire', category: 'Français', coefficient: 1 },
          { id: 'sub-dic', name: 'Je sais écrire les mots (dictée, questions)', cycle: 'primaire', category: 'Français', coefficient: 1 },
        ],
        primaryGrades: [
          { student_id: 'stu-1', subject_id: 'sub-lec', month_number: 3, score: 8 },
          { student_id: 'stu-1', subject_id: 'sub-dic', month_number: 3, score: 15 },
        ],
        secondaryGrades: [],
        computedPrimaryRanks: {},
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
      })

      expect(bulletin?.primaryTotalCoef).toBe('3')
      expect(bulletin?.entryDate).toBe('14/09/2026')
      expect(bulletin?.primaryExtras?.entryDate).toBe('14/09/2026')
      expect(bulletin?.schoolStamp).toBe('https://cdn.example.com/stamp.png')
      expect(bulletin?.schoolSignature).toBe('https://cdn.example.com/sig.png')
      expect(bulletin?.schoolDirector).toBe('M. AMEGANDJE')
      expect(bulletin?.primaryExtras?.signatoryName).toBe('M. AMEGANDJE')
    })

    it('strictly ignores stale Langage oral grades on CE1 bulletins, coef sum, totals, and class ranks', () => {
      const ce1Students: BulletinStudentItem[] = [
        { id: 'stu-1', first_name: 'Jeanne', last_name: 'AGLO', matricule: '1022', class_id: 'cls-ce1' },
      ]
      const ce1Subjects: BulletinSubjectItem[] = [
        { id: 'sub-lec', name: 'Lecture', cycle: 'primaire', category: 'Français', coefficient: 1 },
        { id: 'sub-lang', name: 'Je sais parler (langage)', cycle: 'primaire', category: 'Français', coefficient: 1 },
      ]
      const ce1Grades = [
        { student_id: 'stu-1', subject_id: 'sub-lec', month_number: 3, score: 8 },
        { student_id: 'stu-1', subject_id: 'sub-lang', month_number: 3, score: 6 }, // Ancienne note résiduelle en base
      ]

      const ranks = computePrimaryMonthClassRanks({
        students: ce1Students,
        primaryGrades: ce1Grades,
        subjects: ce1Subjects,
        className: 'CE1',
        classLevel: 'Primaire',
      })
      // Seule Lecture (8/10) est comptée, jamais Langage oral (6/10)
      expect(ranks[3]['stu-1'].totalPoints).toBe(8)
      expect(ranks[3]['stu-1'].maxPossible).toBe(10)

      const bulletin = buildStudentBulletinData({
        studentId: 'stu-1',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-ce1',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students: ce1Students,
        classes: [{ id: 'cls-ce1', name: 'CE1', level: 'Primaire' }],
        subjects: ce1Subjects,
        primaryGrades: ce1Grades,
        secondaryGrades: [],
        computedPrimaryRanks: ranks,
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
      })

      const langageRow = bulletin?.primaryRows?.find((r) => r.key === 'langage')
      expect(langageRow?.coef).toBe('')
      expect(langageRow?.monthScores['3']).toBe('')
      expect(bulletin?.primaryTotalCoef).toBe('1')
      expect(bulletin?.monthTotals?.['3']).toBe('8.00')
      expect(bulletin?.monthAvgs?.['3']).toBe('16.00')
    })
  })

  describe('buildStudentBulletinData - Secondaire batch isolation', () => {
    const classes: BulletinClassItem[] = [
      { id: 'cls-3e', name: '3ème A', level: 'Collège' },
      { id: 'cls-tle', name: 'Terminale D', level: 'Lycée' },
    ]
    const students: BulletinStudentItem[] = [
      { id: 'stu-a', first_name: 'Jean', last_name: 'AKAKPO', matricule: 'C-01', class_id: 'cls-3e' },
      { id: 'stu-b', first_name: 'Marie', last_name: 'ADJO', matricule: 'C-02', class_id: 'cls-3e' },
      { id: 'stu-c', first_name: 'Paul', last_name: 'SENA', matricule: 'L-01', class_id: 'cls-tle' },
    ]
    const subjects: BulletinSubjectItem[] = [
      { id: 'sub-math', name: 'Mathématiques', cycle: 'secondaire', category: 'Sciences', coefficient: 4 },
    ]

    it('computes independent T1/T2/annual average and pass decision for non-selected class students in Collège', () => {
      const secondaryGrades = [
        // stu-a (selected): faible, moyenne annuelle < 10
        { student_id: 'stu-a', subject_id: 'sub-math', term: '1er_trimestre', class_score: 7, comp_score: 7 },
        { student_id: 'stu-a', subject_id: 'sub-math', term: '2e_trimestre', class_score: 8, comp_score: 8 },
        { student_id: 'stu-a', subject_id: 'sub-math', term: '3e_trimestre', class_score: 9, comp_score: 9 },
        // stu-b (batch peer): T1=13, T2=14, T3=15 -> Annuelle=14.00 -> Admis
        { student_id: 'stu-b', subject_id: 'sub-math', term: '1er_trimestre', class_score: 13, comp_score: 13 },
        { student_id: 'stu-b', subject_id: 'sub-math', term: '2e_trimestre', class_score: 14, comp_score: 14 },
        { student_id: 'stu-b', subject_id: 'sub-math', term: '3e_trimestre', class_score: 15, comp_score: 15 },
      ]

      const classStudents = students.filter((s) => s.class_id === 'cls-3e')
      const computedSecondaryRanks = computeSecondaryClassRanks({
        students: classStudents,
        secondaryGrades,
        subjects,
        className: '3ème A',
        classLevel: 'Collège',
        term: '3e_trimestre',
      })

      const stuBBulletin = buildStudentBulletinData({
        studentId: 'stu-b',
        selectedStudentId: 'stu-a',
        selectedLevel: 'college',
        selectedClassId: 'cls-3e',
        selectedTerm: '3e_trimestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades: [],
        secondaryGrades,
        computedPrimaryRanks: {},
        computedSecondaryRanks,
        secStats: { min: '', max: '', annual: '', t1: '7.00', t2: '8.00', annual_t3: '8.00' },
        secFooterInfo: { appreciation: 'Effort requis', decision: 'Redouble la classe' },
      })

      expect(stuBBulletin?.termAvg).toBe('15.00')
      expect(stuBBulletin?.stats?.t1).toBe('13.00')
      expect(stuBBulletin?.stats?.t2).toBe('14.00')
      expect(stuBBulletin?.stats?.annual).toBe('14.00')
      expect(stuBBulletin?.footerInfo).toEqual({
        appreciation: '',
        decision: 'Passe en classe supérieure (Admis)',
      })
    })

    it('computes Lycée 2e_semestre annual average cleanly from S1 and S2', () => {
      const secondaryGrades = [
        { student_id: 'stu-c', subject_id: 'sub-math', term: '1er_semestre', class_score: 10, comp_score: 12 }, // moy = 11.00
        { student_id: 'stu-c', subject_id: 'sub-math', term: '2e_semestre', class_score: 12, comp_score: 14 }, // moy = 13.00
      ]

      const computedSecondaryRanks = computeSecondaryClassRanks({
        students: [students[2]],
        secondaryGrades,
        subjects,
        className: 'Terminale D',
        classLevel: 'Lycée',
        term: '2e_semestre',
      })

      const stuCBulletin = buildStudentBulletinData({
        studentId: 'stu-c',
        selectedStudentId: 'stu-a',
        selectedLevel: 'lycee',
        selectedClassId: 'cls-tle',
        selectedTerm: '2e_semestre',
        schoolName: 'EPL LE ROI',
        academicYear: '2026-2027',
        students,
        classes,
        subjects,
        primaryGrades: [],
        secondaryGrades,
        computedPrimaryRanks: {},
        computedSecondaryRanks,
      })

      expect(stuCBulletin?.termAvg).toBe('13.00')
      expect(stuCBulletin?.stats?.annual).toBe('12.00')
      expect(stuCBulletin?.footerInfo?.decision).toBe('Passe en classe supérieure (Admis)')
    })

    it('populates class titulaire (Chargé du cours) even if an empty teacherName was previously saved, and renders a 1-page A4 PDF', async () => {
      const previouslySavedEmpty = serializePrimaryBulletinInfoRecord({
        extras: {
          teacherName: '   ',
          entryDate: '',
        },
      })

      const bulletin = buildStudentBulletinData({
        studentId: 'stu-ce2',
        selectedLevel: 'primaire',
        selectedClassId: 'cls-ce2',
        selectedTerm: '1er_trimestre',
        schoolName: 'EPP KOKOUSSE-KONDJI',
        schoolDirector: 'JOHNSON Apam',
        academicYear: '2026-2027',
        teacherByClassId: { 'cls-ce2': 'JOHNSON Apam' },
        students: [
          {
            id: 'stu-ce2',
            first_name: 'Sabine',
            last_name: 'KUE-GAH',
            matricule: '1031',
            class_id: 'cls-ce2',
          },
        ],
        classes: [{ id: 'cls-ce2', name: 'CE2', level: 'ce2' }],
        subjects: [
          { id: 'sub-lec', name: 'Lecture', cycle: 'primaire', category: 'Français', coefficient: 1 },
          { id: 'sub-cm', name: 'Calcul mental', cycle: 'primaire', category: 'Mathématiques', coefficient: 1 },
          { id: 'sub-pb', name: 'Problème', cycle: 'primaire', category: 'Mathématiques', coefficient: 1 },
          { id: 'sub-ce', name: 'Calcul Écrit', cycle: 'primaire', category: 'Mathématiques', coefficient: 1 },
          { id: 'sub-dic', name: 'Je sais écrire les mots (dictée, questions)', cycle: 'primaire', category: 'Français', coefficient: 1 },
        ],
        primaryGrades: [
          { student_id: 'stu-ce2', subject_id: 'sub-lec', month_number: 3, score: 6 },
          { student_id: 'stu-ce2', subject_id: 'sub-cm', month_number: 3, score: 8 },
          { student_id: 'stu-ce2', subject_id: 'sub-pb', month_number: 3, score: 7 },
          { student_id: 'stu-ce2', subject_id: 'sub-ce', month_number: 3, score: 8 },
          { student_id: 'stu-ce2', subject_id: 'sub-dic', month_number: 3, score: 14 },
        ],
        primaryInfo: [
          {
            student_id: 'stu-ce2',
            appreciation: previouslySavedEmpty.appreciation,
            director_decision: previouslySavedEmpty.director_decision,
          },
        ],
        secondaryGrades: [],
        computedPrimaryRanks: {},
        computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
      })

      expect(bulletin).not.toBeNull()
      expect(bulletin?.teacherName).toBe('JOHNSON Apam')
      expect(bulletin?.primaryExtras?.teacherName).toBe('JOHNSON Apam')
      expect(bulletin?.entryDate).toBe('14/09/2026')

      const pdfBuffer = await renderToBuffer(BulletinDocument({ data: bulletin! }))
      expect(pdfBuffer.byteLength).toBeGreaterThan(1500)
      const pdfAscii = pdfBuffer.toString('latin1')
      const pageMatches = pdfAscii.match(/\/Type\s*\/Page\b/g) || []
      expect(pageMatches).toHaveLength(1)
    })

    it('auto-resolves Chargé du cours from single-class grade entry (e.g. ATTIVI Akou on CE2) without misassigning multi-class admins', () => {
      // Cas 1 : EPP KOKOUSSE-KONDJI (HOHNSON Apam assigné au CE1, ATTIVI Akou a saisi uniquement les notes du CE2)
      const kokousse = resolveTeacherByClassId({
        classes: [
          { id: 'c-ce1', name: 'CE1', level: 'primaire', main_teacher_id: null },
          { id: 'c-ce2', name: 'CE2', level: 'primaire', main_teacher_id: null },
        ],
        staffRoles: [{ id: 'r-1', user_id: 'u-attivi', full_name: 'ATTIVI Akou', role: 'admin' }],
        staffProfiles: [
          { id: 'p-1', last_name: 'HOHNSON', first_name: 'Apam', assigned_class: 'CE1', role: 'enseignant' },
        ],
        students: [{ id: 's-ce2-1', class_id: 'c-ce2' }],
        primaryGrades: [{ student_id: 's-ce2-1', entered_by: 'u-attivi' }],
      })

      expect(kokousse.teacherByClassId['c-ce1']).toBe('HOHNSON Apam')
      expect(kokousse.teacherByClassId['c-ce2']).toBe('ATTIVI Akou')

      // Cas 2 : EPL LE ROI (Admin ayant importé plusieurs classes CE1 + CM2 -> ne doit PAS être affecté au CE1)
      const epl = resolveTeacherByClassId({
        classes: [
          { id: 'c-ce1', name: 'CE1', level: 'ce1', main_teacher_id: null },
          { id: 'c-cm2', name: 'CM2', level: 'cm2', main_teacher_id: 'u-alognon' },
        ],
        staffRoles: [
          { id: 'r-w', user_id: 'u-wilfried', full_name: 'Wilfried AMEGANDJE', role: 'admin' },
          { id: 'r-a', user_id: 'u-alognon', full_name: 'ALOGNON ablodevi', role: 'enseignant' },
        ],
        students: [
          { id: 's-ce1', class_id: 'c-ce1' },
          { id: 's-cm2', class_id: 'c-cm2' },
        ],
        primaryGrades: [
          { student_id: 's-ce1', entered_by: 'u-wilfried' },
          { student_id: 's-cm2', entered_by: 'u-wilfried' },
        ],
      })

      expect(epl.teacherByClassId['c-cm2']).toBe('ALOGNON ablodevi')
      expect(epl.teacherByClassId['c-ce1']).toBeUndefined()
    })

    it('returns null when student does not exist', () => {
      expect(
        buildStudentBulletinData({
          studentId: 'unknown',
          selectedLevel: 'college',
          selectedTerm: '1er_trimestre',
          schoolName: 'EPL LE ROI',
          students,
          classes,
          subjects,
          primaryGrades: [],
          secondaryGrades: [],
          computedPrimaryRanks: {},
          computedSecondaryRanks: { ranks: {}, minAvg: '-', maxAvg: '-', totalClassed: 0 },
        })
      ).toBeNull()
    })
  })
})
