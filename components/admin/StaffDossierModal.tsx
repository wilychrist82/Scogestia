'use client'

import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react'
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
  ChevronDown,
  Calendar,
  Check,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { saveStaffProfile } from '@/app/actions/staff'
import {
  adaptFunctionToGender,
  formatStaffFullName,
  groupClassesByCycleForStaff,
  inferCategoryFromDiploma,
  STAFF_ACADEMIC_DIPLOMAS,
  STAFF_CATEGORIES,
  STAFF_CORPS_LIST,
  STAFF_JOB_FUNCTION_OPTIONS,
  STAFF_PROFESSIONAL_DIPLOMAS,
  STAFF_YEAR_OPTIONS,
  type StaffCycleGroupKey,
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
  { val: '01', label: '01 - Janv.' },
  { val: '02', label: '02 - Févr.' },
  { val: '03', label: '03 - Mars' },
  { val: '04', label: '04 - Avr.' },
  { val: '05', label: '05 - Mai' },
  { val: '06', label: '06 - Juin' },
  { val: '07', label: '07 - Juil.' },
  { val: '08', label: '08 - Août' },
  { val: '09', label: '09 - Sept.' },
  { val: '10', label: '10 - Oct.' },
  { val: '11', label: '11 - Nov.' },
  { val: '12', label: '12 - Déc.' },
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

function toIsoDateIfValid(frOrIso: string): string {
  const parts = parseFlexibleDateParts(frOrIso)
  if (parts.day && parts.month && parts.year) {
    return `${parts.year}-${parts.month}-${parts.day}`
  }
  return ''
}

function formatAutoDateInput(raw: string, prevValue: string): string {
  // Si l'utilisateur efface un caractère, laisser l'édition libre sans bloquer sur "/"
  if (raw.length < prevValue.length) return raw
  const digitsOnly = raw.replace(/\D/g, '').slice(0, 8)
  if (/^\d+$/.test(raw.replace(/\//g, '')) && digitsOnly.length >= 2) {
    if (digitsOnly.length <= 2) return digitsOnly
    if (digitsOnly.length <= 4) return `${digitsOnly.slice(0, 2)}/${digitsOnly.slice(2)}`
    return `${digitsOnly.slice(0, 2)}/${digitsOnly.slice(2, 4)}/${digitsOnly.slice(4)}`
  }
  return raw
}

function BirthDateSelect({
  value,
  onChange,
  selectCls,
}: {
  value: string
  onChange: (formatted: string) => void
  selectCls: string
}) {
  const [parts, setParts] = useState(() => parseFlexibleDateParts(value))

  useEffect(() => {
    const parsed = parseFlexibleDateParts(value)
    setParts(prev => {
      if (prev.day === parsed.day && prev.month === parsed.month && prev.year === parsed.year) {
        return prev
      }
      if (!value) return { day: '', month: '', year: '' }
      return parsed
    })
  }, [value])

  const handlePart = (key: 'day' | 'month' | 'year', nextVal: string) => {
    const updated = { ...parts, [key]: nextVal }
    setParts(updated)
    if (updated.day && updated.month && updated.year) {
      onChange(`${updated.day}/${updated.month}/${updated.year}`)
    } else if (!updated.day && !updated.month && !updated.year) {
      onChange('')
    }
  }

  const yearList =
    parts.year && !BIRTH_YEARS_LIST.includes(parts.year)
      ? [parts.year, ...BIRTH_YEARS_LIST]
      : BIRTH_YEARS_LIST

  return (
    <div className="grid grid-cols-3 gap-1.5">
      <select
        value={parts.day}
        onChange={e => handlePart('day', e.target.value)}
        aria-label="Jour de naissance"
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
        aria-label="Mois de naissance"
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
        aria-label="Année de naissance"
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

/**
 * Sélecteur hiérarchique de Classe tenue :
 * Au clic, affiche dans l'ordre : 1. Primaire, 2. Maternelle, 3. Secondaire, puis permet de choisir la classe ou section.
 */
function HierarchicalClassPicker({
  value,
  onChange,
  availableClasses,
  buttonCls,
}: {
  value: string
  onChange: (nextClass: string) => void
  availableClasses: string[]
  buttonCls: string
}) {
  const [open, setOpen] = useState(false)
  const [activeCycle, setActiveCycle] = useState<StaffCycleGroupKey>('primaire')
  const [customInput, setCustomInput] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)

  const groups = useMemo(
    () => groupClassesByCycleForStaff(availableClasses),
    [availableClasses]
  )

  useEffect(() => {
    if (!value) return
    const found = groups.find(g =>
      g.items.some(item => item.toLowerCase() === value.toLowerCase())
    )
    if (found) setActiveCycle(found.key)
  }, [value, groups])

  useEffect(() => {
    if (!open) return
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [open])

  const currentGroup = groups.find(g => g.key === activeCycle) || groups[0]

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`${buttonCls} flex items-center justify-between text-left`}
      >
        <span className={value ? 'font-semibold text-slate-900 truncate' : 'text-slate-400 truncate'}>
          {value || 'Choisir un cycle puis la classe...'}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-11 z-40 w-full min-w-[290px] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl space-y-3">
          {/* Étape 1 : Choix du cycle (1. Primaire, 2. Maternelle, 3. Secondaire) */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {groups.map(grp => {
              const isAct = grp.key === activeCycle
              return (
                <button
                  key={grp.key}
                  type="button"
                  onClick={() => setActiveCycle(grp.key)}
                  className={`rounded-lg py-1.5 px-2 text-xs font-bold transition-all ${
                    isAct
                      ? 'bg-white text-blue-700 shadow-xs ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {grp.label}
                </button>
              )
            })}
          </div>

          {/* Étape 2 : Classes / sections du cycle sélectionné */}
          <div className="max-h-40 overflow-y-auto grid grid-cols-3 gap-1.5 pr-0.5">
            {currentGroup.items.map(clsName => {
              const selected = value.toLowerCase() === clsName.toLowerCase()
              return (
                <button
                  key={clsName}
                  type="button"
                  onClick={() => {
                    onChange(clsName)
                    setOpen(false)
                  }}
                  className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-bold transition-colors ${
                    selected
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {selected && <Check className="h-3 w-3 shrink-0 text-blue-600" />}
                  <span className="truncate">{clsName}</span>
                </button>
              )
            })}
          </div>

          {/* Option Aucune / Saisie libre */}
          <div className="flex items-center gap-1.5 border-t border-slate-100 pt-2">
            <button
              type="button"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
            >
              Aucune / Direction
            </button>
            <input
              type="text"
              value={customInput}
              onChange={e => setCustomInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && customInput.trim()) {
                  e.preventDefault()
                  onChange(customInput.trim())
                  setCustomInput('')
                  setOpen(false)
                }
              }}
              placeholder="Ou saisir (ex: CE1 B)..."
              className="h-7 flex-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-800 outline-none focus:border-blue-600"
            />
            {customInput.trim() && (
              <button
                type="button"
                onClick={() => {
                  onChange(customInput.trim())
                  setCustomInput('')
                  setOpen(false)
                }}
                className="rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white"
              >
                OK
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

const sectionCardCls =
  'rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 sm:p-5 space-y-4'
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5'
const inputCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15'
const compactSelectCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-2 text-xs sm:text-sm font-medium text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15'

export function StaffDossierModal({
  isOpen,
  staff,
  availableClasses,
  schoolName,
  onClose,
  onSaved,
}: Props) {
  const [isPending, startTransition] = useTransition()
  const hiddenServiceDateRef = useRef<HTMLInputElement>(null)
  const [role, setRole] = useState<string>('enseignant')
  const [matriculeMode, setMatriculeMode] = useState<'prive' | 'custom'>('prive')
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
    category: '',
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

    const adaptedFn = adaptFunctionToGender(staff.job_function || '', staff.gender || '')
    const isStandardFour = (STAFF_JOB_FUNCTION_OPTIONS as readonly string[]).includes(adaptedFn)
    setCustomFunctionMode(Boolean(adaptedFn && !isStandardFour))

    const rawCorps = (staff.corps || '').trim().toUpperCase()
    setCustomCorpsMode(
      Boolean(rawCorps && !(STAFF_CORPS_LIST as readonly string[]).includes(rawCorps))
    )

    const normalizedDiploma =
      staff.academic_diploma === 'CEP' ? 'CEPD' : staff.academic_diploma || ''
    const resolvedCat =
      (staff.category || '').trim().toUpperCase() ||
      inferCategoryFromDiploma(normalizedDiploma)

    setForm({
      last_name: staff.last_name || '',
      first_name: staff.first_name || '',
      gender: staff.gender || '',
      matricule: isPrive ? 'Privé' : rawMat,
      assigned_class: (staff.assigned_class || '').trim(),
      date_of_birth: staff.date_of_birth || '',
      academic_diploma: normalizedDiploma,
      academic_diploma_year: staff.academic_diploma_year || '',
      professional_diploma: staff.professional_diploma || '',
      professional_diploma_year: staff.professional_diploma_year || '',
      category: resolvedCat,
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
  }, [isOpen, staff, schoolName])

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

  const handleAcademicDiplomaChange = (nextDiploma: string) => {
    const autoCat = inferCategoryFromDiploma(nextDiploma)
    setForm(prev => ({
      ...prev,
      academic_diploma: nextDiploma,
      category: autoCat || prev.category,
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

  const categoryOptions =
    form.category && !(STAFF_CATEGORIES as readonly string[]).includes(form.category)
      ? [form.category, ...STAFF_CATEGORIES]
      : [...STAFF_CATEGORIES]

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
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Informations complémentaires de ${displayName}`}
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl max-h-[92vh] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* En-tête Éditorial Épuré & Professionnel */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-gradient-to-b from-white to-slate-50/90 px-5 py-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-white shadow-xs ring-4 ring-slate-100">
              {initials || 'PR'}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                  Informations complémentaires
                </h2>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
                  {matriculeMode === 'prive' ? 'Privé' : form.matricule || 'Sans matricule'}
                </span>
                {form.corps && (
                  <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-800 ring-1 ring-inset ring-blue-200">
                    Corps :{' '}
                    {form.corps === 'I' ? (
                      <span className="italic font-serif font-black">I</span>
                    ) : (
                      form.corps
                    )}
                  </span>
                )}
                {form.category && (
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                    Catégorie {form.category}
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
                {displayName}
                {form.job_function ? ` • ${form.job_function}` : ''}
                {form.assigned_class ? ` • Classe : ${form.assigned_class}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-xl border border-slate-200 bg-white p-2 text-slate-500 shadow-2xs hover:bg-slate-100 hover:text-slate-900 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Formulaire structuré en 4 sections */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-white">
            {/* Section 1 : Identité, Matricule compact, Fonction & Corps */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <User className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Identité, Fonction &amp; Corps
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                {/* Ligne 1 : Nom (5) | Prénoms (5) | Sexe M/F (2) */}
                <div className="lg:col-span-5">
                  <label className={labelCls}>
                    Nom <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={form.last_name}
                    onChange={e => updateField('last_name', e.target.value.toUpperCase())}
                    placeholder="ex: ADELAN"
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
                    placeholder="ex: Yannick"
                    className={inputCls}
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className={labelCls}>Sexe</label>
                  <select
                    value={form.gender}
                    onChange={e => handleGenderChange(e.target.value as StaffGender)}
                    className={inputCls}
                  >
                    <option value="">—</option>
                    <option value="M">M</option>
                    <option value="F">F</option>
                  </select>
                </div>

                {/* Ligne 2 : N° Matricule réduit (4) | Date de naissance (5) | Corps officiel (3) */}
                <div className="lg:col-span-4">
                  <div className="flex items-center justify-between mb-1.5 gap-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      N° Matricule
                    </label>
                    <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => {
                          setMatriculeMode('prive')
                          updateField('matricule', 'Privé')
                        }}
                        className={`rounded px-2 py-0.5 transition-colors ${
                          matriculeMode === 'prive'
                            ? 'bg-slate-900 text-white'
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
                        className={`rounded px-2 py-0.5 transition-colors ${
                          matriculeMode === 'custom'
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Perso.
                      </button>
                    </div>
                  </div>
                  {matriculeMode === 'prive' ? (
                    <div className="flex h-10 items-center justify-between rounded-xl border border-slate-200 bg-slate-100/80 px-3 text-sm font-semibold text-slate-700">
                      <span>Privé</span>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={form.matricule}
                      onChange={e => updateField('matricule', e.target.value)}
                      placeholder="ex: 120325-B"
                      className={`${inputCls} font-mono`}
                    />
                  )}
                </div>

                <div className="lg:col-span-5">
                  <label className={labelCls}>Date de naissance</label>
                  <BirthDateSelect
                    value={form.date_of_birth}
                    onChange={val => updateField('date_of_birth', val)}
                    selectCls={compactSelectCls}
                  />
                </div>

                <div className="lg:col-span-3">
                  <label className={labelCls}>Corps</label>
                  {!customCorpsMode ? (
                    <select
                      value={form.corps}
                      onChange={e => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomCorpsMode(true)
                          updateField('corps', '')
                        } else {
                          updateField('corps', e.target.value)
                        }
                      }}
                      className={inputCls}
                    >
                      <option value="">Sélectionner</option>
                      {STAFF_CORPS_LIST.map(c => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                      <option value="__CUSTOM__">Autre...</option>
                    </select>
                  ) : (
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={form.corps}
                        onChange={e => updateField('corps', e.target.value.toUpperCase())}
                        placeholder="Corps..."
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setCustomCorpsMode(false)
                          updateField('corps', 'I')
                        }}
                        className="shrink-0 rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
                      >
                        Liste
                      </button>
                    </div>
                  )}
                </div>

                {/* Ligne 3 : Classe tenue par cycle Primaire -> Maternelle -> Secondaire (6) | Fonction occupée (6) */}
                <div className="lg:col-span-6">
                  <label className={labelCls}>
                    Classe tenue (Primaire • Maternelle • Secondaire)
                  </label>
                  <HierarchicalClassPicker
                    value={form.assigned_class}
                    onChange={val => updateField('assigned_class', val)}
                    availableClasses={availableClasses}
                    buttonCls={inputCls}
                  />
                </div>

                <div className="lg:col-span-6">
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
                        Directeur
                      </option>
                      <option value="Directrice" disabled={form.gender === 'M'}>
                        Directrice
                      </option>
                      <option value="Adjoint" disabled={form.gender === 'F'}>
                        Adjoint
                      </option>
                      <option value="Adjointe" disabled={form.gender === 'M'}>
                        Adjointe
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
                        Liste
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Section 2 : Qualifications, Diplômes & Catégorie (auto-calculée selon diplôme académique) */}
            <section className={sectionCardCls}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
                    <GraduationCap className="h-4 w-4" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Qualifications, Diplômes &amp; Catégorie
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  CEPD→D • BEPC→C • BAC 2→B • BAC+2→A3 • Licence→A2 • Master/Doctorat→A1
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-3">
                  <label className={labelCls}>Diplôme académique</label>
                  <select
                    value={form.academic_diploma}
                    onChange={e => handleAcademicDiplomaChange(e.target.value)}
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

                <div className="lg:col-span-2">
                  <label className={labelCls}>Année (Acad.)</label>
                  <select
                    value={form.academic_diploma_year}
                    onChange={e => updateField('academic_diploma_year', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Année</option>
                    {withExtraYear(form.academic_diploma_year).map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label className={labelCls}>Catégorie</label>
                  <select
                    value={form.category}
                    onChange={e => updateField('category', e.target.value)}
                    className={`${inputCls} font-bold text-emerald-800`}
                  >
                    <option value="">—</option>
                    {categoryOptions.map(cat => (
                      <option key={cat} value={cat}>
                        Catégorie {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-3">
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

                <div className="lg:col-span-2">
                  <label className={labelCls}>Année (Prof.)</label>
                  <select
                    value={form.professional_diploma_year}
                    onChange={e => updateField('professional_diploma_year', e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Année</option>
                    {withExtraYear(form.professional_diploma_year).map(y => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Section 3 : Carrière & Prise de service (1ère prise en un seul champ JJ/MM/AAAA) */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-600 text-white">
                  <Briefcase className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  Carrière &amp; Prise de service
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
                <div className="lg:col-span-3">
                  <label className={labelCls}>Première prise de service</label>
                  <div className="relative">
                    <input
                      type="text"
                      value={form.first_service_date}
                      onChange={e =>
                        updateField(
                          'first_service_date',
                          formatAutoDateInput(e.target.value, form.first_service_date)
                        )
                      }
                      placeholder="JJ/MM/AAAA"
                      className={`${inputCls} pr-9 tabular-nums`}
                    />
                    <button
                      type="button"
                      onClick={() => hiddenServiceDateRef.current?.showPicker?.()}
                      title="Choisir dans le calendrier"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-600"
                    >
                      <Calendar className="h-4 w-4" />
                    </button>
                    <input
                      ref={hiddenServiceDateRef}
                      type="date"
                      tabIndex={-1}
                      aria-hidden="true"
                      value={toIsoDateIfValid(form.first_service_date)}
                      onChange={e => {
                        const iso = e.target.value
                        if (!iso) return
                        const [y, m, d] = iso.split('-')
                        if (y && m && d) {
                          updateField('first_service_date', `${d}/${m}/${y}`)
                        }
                      }}
                      className="pointer-events-none absolute right-0 top-0 h-0 w-0 opacity-0"
                    />
                  </div>
                </div>

                <div className="lg:col-span-4">
                  <label className={labelCls}>Premier poste</label>
                  <input
                    type="text"
                    value={form.first_post}
                    onChange={e => updateField('first_post', e.target.value)}
                    placeholder="ex: EPP KOKOUSSE KONDJI"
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

                <div className="lg:col-span-3">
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
                <h3 className="text-sm font-bold text-slate-900">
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
                className="h-10 rounded-xl border border-slate-300 bg-white px-4 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                Fermer
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 transition-all"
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
