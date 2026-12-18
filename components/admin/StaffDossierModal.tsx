'use client'

import React, { useEffect, useState, useTransition } from 'react'
import {
  X,
  User,
  GraduationCap,
  Briefcase,
  Phone,
  Landmark,
  Save,
  Loader2,
  BadgeCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { saveStaffProfile } from '@/app/actions/staff'
import {
  adaptFunctionToGender,
  formatStaffFullName,
  STAFF_ACADEMIC_DIPLOMAS,
  STAFF_JOB_FUNCTION_OPTIONS,
  STAFF_PROFESSIONAL_DIPLOMAS,
  STAFF_YEAR_OPTIONS,
  type StaffGender,
  type StaffMemberRecord,
  type StaffProfileFields,
} from '@/lib/staff-profiles'

type Props = {
  isOpen: boolean
  staff: StaffMemberRecord | null
  availableClasses: string[]
  schoolName: string
  onClose: () => void
  onSaved: () => void
}

const MONTHS_FR = [
  { val: '01', label: 'Janvier' },
  { val: '02', label: 'Février' },
  { val: '03', label: 'Mars' },
  { val: '04', label: 'Avril' },
  { val: '05', label: 'Mai' },
  { val: '06', label: 'Juin' },
  { val: '07', label: 'Juillet' },
  { val: '08', label: 'Août' },
  { val: '09', label: 'Septembre' },
  { val: '10', label: 'Octobre' },
  { val: '11', label: 'Novembre' },
  { val: '12', label: 'Décembre' },
]

const DAYS_LIST = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))
const BIRTH_YEARS_LIST = Array.from({ length: 2015 - 1945 + 1 }, (_, i) => String(1945 + i))

function parseFlexibleDateParts(raw?: string | null): { day: string; month: string; year: string } {
  const s = (raw || '').trim()
  if (!s) return { day: '', month: '', year: '' }
  if (/^\d{4}$/.test(s)) {
    return { day: '', month: '', year: s }
  }
  const frMatch = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/)
  if (frMatch) {
    return {
      day: frMatch[1].padStart(2, '0'),
      month: frMatch[2].padStart(2, '0'),
      year: frMatch[3],
    }
  }
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (isoMatch) {
    return {
      day: isoMatch[3].padStart(2, '0'),
      month: isoMatch[2].padStart(2, '0'),
      year: isoMatch[1],
    }
  }
  return { day: '', month: '', year: '' }
}

function buildDateFromParts(
  parts: { day: string; month: string; year: string },
  allowYearOnly = false
): string {
  const { day, month, year } = parts
  if (day && month && year) return `${day}/${month}/${year}`
  if (allowYearOnly && year && !day && !month) return year
  if (allowYearOnly && year && month && !day) return `01/${month}/${year}`
  return ''
}

function StructuredDateSelect({
  value,
  onChange,
  years,
  allowYearOnly = false,
  selectCls,
}: {
  value: string
  onChange: (formatted: string) => void
  years: string[]
  allowYearOnly?: boolean
  selectCls: string
}) {
  const [parts, setParts] = useState(() => parseFlexibleDateParts(value))

  useEffect(() => {
    const parsed = parseFlexibleDateParts(value)
    setParts(prev => {
      if (
        prev.day === parsed.day &&
        prev.month === parsed.month &&
        prev.year === parsed.year
      ) {
        return prev
      }
      if (!value) return { day: '', month: '', year: '' }
      return parsed
    })
  }, [value])

  const handlePart = (key: 'day' | 'month' | 'year', nextVal: string) => {
    const updated = { ...parts, [key]: nextVal }
    setParts(updated)
    const built = buildDateFromParts(updated, allowYearOnly)
    if (built || (!updated.day && !updated.month && !updated.year)) {
      onChange(built)
    }
  }

  const yearList =
    parts.year && !years.includes(parts.year) ? [parts.year, ...years] : years

  return (
    <div className="grid grid-cols-3 gap-1.5">
      <select
        value={parts.day}
        onChange={e => handlePart('day', e.target.value)}
        aria-label="Jour"
        className={selectCls}
      >
        <option value="">Jour</option>
        {DAYS_LIST.map(d => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <select
        value={parts.month}
        onChange={e => handlePart('month', e.target.value)}
        aria-label="Mois"
        className={selectCls}
      >
        <option value="">Mois</option>
        {MONTHS_FR.map(m => (
          <option key={m.val} value={m.val}>
            {m.label}
          </option>
        ))}
      </select>

      <select
        value={parts.year}
        onChange={e => handlePart('year', e.target.value)}
        aria-label="Année"
        className={selectCls}
      >
        <option value="">Année</option>
        {yearList.map(y => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  )
}

const sectionCardCls =
  'rounded-2xl border border-slate-200/90 bg-slate-50/55 p-4 sm:p-5 space-y-4'
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5'
const inputCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15'
const compactSelectCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs sm:text-sm font-medium text-slate-900 outline-none transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15'

export function StaffDossierModal({
  isOpen,
  staff,
  availableClasses,
  schoolName,
  onClose,
  onSaved,
}: Props) {
  const [isPending, startTransition] = useTransition()
  const [role, setRole] = useState<string>('enseignant')
  const [matriculeMode, setMatriculeMode] = useState<'prive' | 'custom'>('prive')
  const [customClassMode, setCustomClassMode] = useState<boolean>(false)
  const [customFunctionMode, setCustomFunctionMode] = useState<boolean>(false)
  const [customCorpsMode, setCustomCorpsMode] = useState<boolean>(false)

  const [form, setForm] = useState<StaffProfileFields>({
    last_name: '',
    first_name: '',
    gender: '',
    matricule: 'Privé',
    assigned_class: '',
    date_of_birth: '',
    academic_diploma: '',
    academic_diploma_year: '',
    professional_diploma: '',
    professional_diploma_year: '',
    first_service_date: '',
    first_post: '',
    first_post_year: '',
    current_post: '',
    job_function: '',
    corps: '',
    phone: '',
    emergency_contact: '',
    bank_name: '',
    bank_account_number: '',
  })

  useEffect(() => {
    if (!isOpen || !staff) return
    setRole(staff.role || 'enseignant')

    const rawMat = (staff.matricule || '').trim()
    const isPrive = !rawMat || rawMat.toLowerCase() === 'privé' || rawMat.toLowerCase() === 'prive'
    setMatriculeMode(isPrive ? 'prive' : 'custom')

    const rawClass = (staff.assigned_class || '').trim()
    setCustomClassMode(Boolean(rawClass && !availableClasses.includes(rawClass)))

    const adaptedFn = adaptFunctionToGender(staff.job_function || '', staff.gender || '')
    const isStandardFour = (STAFF_JOB_FUNCTION_OPTIONS as readonly string[]).includes(adaptedFn)
    setCustomFunctionMode(Boolean(adaptedFn && !isStandardFour))

    const rawCorps = (staff.corps || '').trim()
    setCustomCorpsMode(Boolean(rawCorps && rawCorps !== 'I' && rawCorps !== 'IS'))

    setForm({
      last_name: staff.last_name || '',
      first_name: staff.first_name || '',
      gender: staff.gender || '',
      matricule: isPrive ? 'Privé' : rawMat,
      assigned_class: rawClass,
      date_of_birth: staff.date_of_birth || '',
      academic_diploma: staff.academic_diploma || '',
      academic_diploma_year: staff.academic_diploma_year || '',
      professional_diploma: staff.professional_diploma || '',
      professional_diploma_year: staff.professional_diploma_year || '',
      first_service_date: staff.first_service_date || '',
      first_post: staff.first_post || '',
      first_post_year: staff.first_post_year || '',
      current_post: staff.current_post || schoolName || '',
      job_function: adaptedFn,
      corps: rawCorps,
      phone: staff.phone || '',
      emergency_contact: staff.emergency_contact || '',
      bank_name: staff.bank_name || '',
      bank_account_number: staff.bank_account_number || '',
    })
  }, [isOpen, staff, schoolName, availableClasses])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen || !staff) return null

  const updateField = <K extends keyof StaffProfileFields>(key: K, val: StaffProfileFields[K]) => {
    setForm(prev => ({ ...prev, [key]: val }))
  }

  const handleGenderChange = (nextGender: StaffGender) => {
    setForm(prev => ({
      ...prev,
      gender: nextGender,
      job_function: adaptFunctionToGender(prev.job_function, nextGender),
    }))
  }

  const displayName = formatStaffFullName(form.last_name, form.first_name, staff.full_name)
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0])
    .join('')
    .toUpperCase()

  const academicOptions =
    form.academic_diploma &&
    !(STAFF_ACADEMIC_DIPLOMAS as readonly string[]).includes(form.academic_diploma)
      ? [form.academic_diploma, ...STAFF_ACADEMIC_DIPLOMAS]
      : [...STAFF_ACADEMIC_DIPLOMAS]

  const professionalOptions =
    form.professional_diploma &&
    !(STAFF_PROFESSIONAL_DIPLOMAS as readonly string[]).includes(form.professional_diploma)
      ? [form.professional_diploma, ...STAFF_PROFESSIONAL_DIPLOMAS]
      : [...STAFF_PROFESSIONAL_DIPLOMAS]

  const withExtraYear = (currentYear: string) =>
    currentYear && !STAFF_YEAR_OPTIONS.includes(currentYear)
      ? [currentYear, ...STAFF_YEAR_OPTIONS]
      : STAFF_YEAR_OPTIONS

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await saveStaffProfile({
        profileId: staff.profile_id,
        userSchoolRoleId: staff.user_school_role_id,
        role,
        ...form,
        matricule: matriculeMode === 'prive' ? 'Privé' : form.matricule.trim() || 'Privé',
      })
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success(`Informations complémentaires de ${displayName} enregistrées.`)
        onSaved()
        onClose()
      }
    })
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Informations complémentaires de ${displayName}`}
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl max-h-[92vh] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Exécutif */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#312E81] px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-sm font-extrabold text-white ring-1 ring-white/25">
              {initials || 'PR'}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                  Informations complémentaires
                </h2>
                {form.corps && (
                  <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-300/30">
                    Corps :{' '}
                    {form.corps === 'I' ? (
                      <span className="italic font-serif font-black">I</span>
                    ) : (
                      form.corps
                    )}
                  </span>
                )}
              </div>
              <p className="text-xs text-indigo-100/85 mt-0.5 truncate">
                {displayName} • Matricule : {matriculeMode === 'prive' ? 'Privé' : form.matricule || '—'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-xl bg-white/10 p-2 text-white/85 hover:bg-white/20 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Formulaire structuré en 4 sections */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-white">
            {/* Section 1 : Identité, Matricule, Fonction & Corps */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <User className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Identité, Fonction &amp; Corps
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-4">
                  <label className={labelCls}>
                    Nom <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.last_name}
                    onChange={e => updateField('last_name', e.target.value.toUpperCase())}
                    placeholder="ex: GNAMAVO"
                    className={`${inputCls} uppercase font-bold`}
                  />
                </div>

                <div className="lg:col-span-5">
                  <label className={labelCls}>
                    Prénom(s) <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.first_name}
                    onChange={e => updateField('first_name', e.target.value)}
                    placeholder="ex: Kodjo"
                    className={inputCls}
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className={labelCls}>Sexe</label>
                  <select
                    value={form.gender}
                    onChange={e => handleGenderChange(e.target.value as StaffGender)}
                    className={inputCls}
                  >
                    <option value="">Sélectionner</option>
                    <option value="M">M (Homme)</option>
                    <option value="F">F (Femme)</option>
                  </select>
                </div>

                {/* Matricule : Privé ou Personnalisé alphanumérique */}
                <div className="lg:col-span-6">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      N° Matricule
                    </label>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setMatriculeMode('prive')
                          updateField('matricule', 'Privé')
                        }}
                        className={`rounded-md px-2.5 py-0.5 transition-colors ${
                          matriculeMode === 'prive'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Privé
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMatriculeMode('custom')
                          if (form.matricule.toLowerCase() === 'privé' || form.matricule.toLowerCase() === 'prive') {
                            updateField('matricule', '')
                          }
                        }}
                        className={`rounded-md px-2.5 py-0.5 transition-colors ${
                          matriculeMode === 'custom'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Personnaliser
                      </button>
                    </div>
                  </div>
                  {matriculeMode === 'prive' ? (
                    <div className="flex h-10 items-center justify-between rounded-xl border border-slate-200 bg-slate-100/80 px-3 text-sm font-bold text-slate-700">
                      <span>Privé</span>
                      <span className="text-[11px] font-medium text-slate-500">
                        Cliquez sur « Personnaliser » pour saisir un code
                      </span>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={form.matricule}
                      onChange={e => updateField('matricule', e.target.value)}
                      placeholder="Saisir le matricule alphanumérique (ex: EP-2024-A12)"
                      className={`${inputCls} font-mono`}
                    />
                  )}
                </div>

                {/* Date de naissance : Jour / Mois / Année */}
                <div className="lg:col-span-6">
                  <label className={labelCls}>Date de naissance (Jour / Mois / Année)</label>
                  <StructuredDateSelect
                    value={form.date_of_birth}
                    onChange={val => updateField('date_of_birth', val)}
                    years={BIRTH_YEARS_LIST}
                    selectCls={compactSelectCls}
                  />
                </div>

                {/* Classe tenue */}
                <div className="lg:col-span-4">
                  <label className={labelCls}>Classe tenue</label>
                  {!customClassMode ? (
                    <select
                      value={form.assigned_class}
                      onChange={e => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomClassMode(true)
                          updateField('assigned_class', '')
                        } else {
                          updateField('assigned_class', e.target.value)
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="">Aucune / Direction</option>
                      {availableClasses.map(c => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                      <option value="__CUSTOM__">Autre classe (saisir)...</option>
                    </select>
                  ) : (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.assigned_class}
                        onChange={e => updateField('assigned_class', e.target.value)}
                        placeholder="ex: CE1 A, CM2..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setCustomClassMode(false)}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        Liste
                      </button>
                    </div>
                  )}
                </div>

                {/* Fonction occupée (4 éléments adaptés selon Sexe M/F) */}
                <div className="lg:col-span-4">
                  <label className={labelCls}>Fonction occupée</label>
                  {!customFunctionMode ? (
                    <select
                      value={form.job_function}
                      onChange={e => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomFunctionMode(true)
                          updateField('job_function', '')
                        } else {
                          updateField('job_function', e.target.value)
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="">Sélectionner la fonction</option>
                      <option value="Directeur" disabled={form.gender === 'F'}>
                        Directeur {form.gender === 'M' ? '(Homme)' : ''}
                      </option>
                      <option value="Directrice" disabled={form.gender === 'M'}>
                        Directrice {form.gender === 'F' ? '(Femme)' : ''}
                      </option>
                      <option value="Adjoint" disabled={form.gender === 'F'}>
                        Adjoint {form.gender === 'M' ? '(Homme)' : ''}
                      </option>
                      <option value="Adjointe" disabled={form.gender === 'M'}>
                        Adjointe {form.gender === 'F' ? '(Femme)' : ''}
                      </option>
                      <option value="__CUSTOM__">Autre fonction...</option>
                    </select>
                  ) : (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.job_function}
                        onChange={e => updateField('job_function', e.target.value)}
                        placeholder="ex: Comptable, Secrétaire..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCustomFunctionMode(false)
                          updateField('job_function', adaptFunctionToGender('Adjoint', form.gender))
                        }}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        4 choix
                      </button>
                    </div>
                  )}
                </div>

                {/* Corps : I (italique) ou IS */}
                <div className="lg:col-span-4">
                  <label className={labelCls}>Corps</label>
                  {!customCorpsMode ? (
                    <div className="grid grid-cols-3 gap-1.5 h-10">
                      <button
                        type="button"
                        onClick={() => updateField('corps', form.corps === 'I' ? '' : 'I')}
                        className={`rounded-xl border text-sm font-bold transition-all flex items-center justify-center ${
                          form.corps === 'I'
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                        title="Corps I (en italique)"
                      >
                        <span className="italic font-serif font-black text-base">I</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => updateField('corps', form.corps === 'IS' ? '' : 'IS')}
                        className={`rounded-xl border text-sm font-extrabold transition-all flex items-center justify-center ${
                          form.corps === 'IS'
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                        title="Corps IS"
                      >
                        IS
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setCustomCorpsMode(true)
                          if (form.corps === 'I' || form.corps === 'IS') {
                            updateField('corps', '')
                          }
                        }}
                        className="rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50"
                      >
                        Autre
                      </button>
                    </div>
                  ) : (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={form.corps}
                        onChange={e => updateField('corps', e.target.value)}
                        placeholder="ex: IA, PA..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCustomCorpsMode(false)
                          updateField('corps', 'I')
                        }}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        I / IS
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Section 2 : Qualifications (listes verticales CEP..Master & CAP/DPE/BT/BTS + Années 1980..2030) */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Qualifications &amp; Diplômes
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className={labelCls}>Diplôme académique</label>
                  <select
                    value={form.academic_diploma}
                    onChange={e => updateField('academic_diploma', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Sélectionner</option>
                    {academicOptions.map(dip => (
                      <option key={dip} value={dip}>
                        {dip}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Année d&apos;obtention (Acad.)</label>
                  <select
                    value={form.academic_diploma_year}
                    onChange={e => updateField('academic_diploma_year', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Choisir l&apos;année (1980–2030)</option>
                    {withExtraYear(form.academic_diploma_year).map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Diplôme professionnel</label>
                  <select
                    value={form.professional_diploma}
                    onChange={e => updateField('professional_diploma', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Sélectionner</option>
                    {professionalOptions.map(dip => (
                      <option key={dip} value={dip}>
                        {dip}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Année d&apos;obtention (Prof.)</label>
                  <select
                    value={form.professional_diploma_year}
                    onChange={e => updateField('professional_diploma_year', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Choisir l&apos;année (1980–2030)</option>
                    {withExtraYear(form.professional_diploma_year).map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Section 3 : Carrière & Prise de service */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-600 text-white">
                  <Briefcase className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Carrière &amp; Prise de service
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-5">
                  <label className={labelCls}>
                    Première prise de service (Date complète ou Année)
                  </label>
                  <StructuredDateSelect
                    value={form.first_service_date}
                    onChange={val => updateField('first_service_date', val)}
                    years={STAFF_YEAR_OPTIONS}
                    allowYearOnly={true}
                    selectCls={compactSelectCls}
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className={labelCls}>Premier poste</label>
                  <input
                    type="text"
                    value={form.first_post}
                    onChange={e => updateField('first_post', e.target.value)}
                    placeholder="ex: EPP Agodéké"
                    className={inputCls}
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className={labelCls}>Année 1er poste</label>
                  <select
                    value={form.first_post_year}
                    onChange={e => updateField('first_post_year', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Année</option>
                    {withExtraYear(form.first_post_year).map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className={labelCls}>Poste actuel</label>
                  <input
                    type="text"
                    value={form.current_post}
                    onChange={e => updateField('current_post', e.target.value)}
                    placeholder="ex: EPL LE ROI"
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            {/* Section 4 : Contacts & Coordonnées bancaires */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-600 text-white">
                  <Landmark className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Contacts &amp; Coordonnées bancaires
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className={labelCls}>
                    <span className="inline-flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-500" />
                      Numéro de téléphone
                    </span>
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={e => updateField('phone', e.target.value)}
                    placeholder="+228 90 00 00 00"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Personne à prévenir</label>
                  <input
                    type="text"
                    value={form.emergency_contact}
                    onChange={e => updateField('emergency_contact', e.target.value)}
                    placeholder="Nom et Tél. d'urgence"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Banque</label>
                  <input
                    type="text"
                    value={form.bank_name}
                    onChange={e => updateField('bank_name', e.target.value)}
                    placeholder="UTB, Ecobank, Orabank..."
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Numéro bancaire / RIB</label>
                  <input
                    type="text"
                    value={form.bank_account_number}
                    onChange={e => updateField('bank_account_number', e.target.value)}
                    placeholder="Numéro de compte bancaire"
                    className={inputCls}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 shrink-0">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <BadgeCheck className="h-4 w-4 text-emerald-600" />
              <span>
                {staff.has_account
                  ? 'Compte Scogestia lié — les informations sont synchronisées.'
                  : 'Fiche administrative du personnel.'}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-[#0F172A] to-[#312E81] px-5 text-xs sm:text-sm font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 transition-all"
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
