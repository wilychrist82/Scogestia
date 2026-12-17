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
  CheckCircle2,
  BadgeCheck,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { saveStaffProfile } from '@/app/actions/staff'
import {
  computeStaffDossierCompletion,
  formatStaffFullName,
  STAFF_JOB_FUNCTION_SUGGESTIONS,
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

const sectionCardCls =
  'rounded-2xl border border-slate-200/90 bg-slate-50/55 p-4 sm:p-5 space-y-4'
const labelCls = 'block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5'
const inputCls =
  'w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/15'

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
  const [form, setForm] = useState<StaffProfileFields>({
    last_name: '',
    first_name: '',
    gender: '',
    matricule: '',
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
    phone: '',
    emergency_contact: '',
    bank_name: '',
    bank_account_number: '',
  })

  useEffect(() => {
    if (!isOpen || !staff) return
    setRole(staff.role || 'enseignant')
    setForm({
      last_name: staff.last_name || '',
      first_name: staff.first_name || '',
      gender: staff.gender || '',
      matricule: staff.matricule || '',
      assigned_class: staff.assigned_class || '',
      date_of_birth: staff.date_of_birth || '',
      academic_diploma: staff.academic_diploma || '',
      academic_diploma_year: staff.academic_diploma_year || '',
      professional_diploma: staff.professional_diploma || '',
      professional_diploma_year: staff.professional_diploma_year || '',
      first_service_date: staff.first_service_date || '',
      first_post: staff.first_post || '',
      first_post_year: staff.first_post_year || '',
      current_post: staff.current_post || schoolName || '',
      job_function: staff.job_function || '',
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

  const completion = computeStaffDossierCompletion(form)
  const displayName = formatStaffFullName(form.last_name, form.first_name, staff.full_name)
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p[0])
    .join('')
    .toUpperCase()

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await saveStaffProfile({
        profileId: staff.profile_id,
        userSchoolRoleId: staff.user_school_role_id,
        role,
        ...form,
      })
      if (res.error) {
        toast.error(res.error)
      } else {
        toast.success(`Dossier de ${displayName} enregistré.`)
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
      aria-label={`Dossier administratif de ${displayName}`}
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl max-h-[92vh] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Exécutif */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#312E81] px-5 py-4 text-white shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-base font-extrabold text-white ring-1 ring-white/25">
              {initials || 'PR'}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                  {displayName}
                </h2>
                {form.matricule && (
                  <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold text-indigo-100 ring-1 ring-white/20">
                    Mle : {form.matricule}
                  </span>
                )}
              </div>
              <p className="text-xs text-indigo-100/85 mt-0.5 truncate">
                Dossier administratif et professionnel complet • {form.job_function || 'Personnel'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5 ring-1 ring-white/15">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              <div className="text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-100">
                  Complétude
                </div>
                <div className="text-xs font-extrabold text-white tabular-nums">
                  {completion.filled} / {completion.total} ({completion.percent}%)
                </div>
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
        </div>

        {/* Formulaire structuré en 4 sections */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-white">
            {/* Section 1 : Identité & Affectation */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <User className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Identité &amp; Affectation
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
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

                <div>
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

                <div>
                  <label className={labelCls}>Sexe</label>
                  <select
                    value={form.gender}
                    onChange={e => updateField('gender', e.target.value as StaffGender)}
                    className={inputCls}
                  >
                    <option value="">Non précisé</option>
                    <option value="M">M (Masculin)</option>
                    <option value="F">F (Féminin)</option>
                  </select>
                </div>

                <div>
                  <label className={labelCls}>N° Matricule</label>
                  <input
                    type="text"
                    value={form.matricule}
                    onChange={e => updateField('matricule', e.target.value)}
                    placeholder="ex: MAT-2018-042"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Date de naissance</label>
                  <input
                    type="text"
                    value={form.date_of_birth}
                    onChange={e => updateField('date_of_birth', e.target.value)}
                    placeholder="jj/mm/aaaa"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Classe tenue / affectée</label>
                  <input
                    type="text"
                    list="staff-classes-datalist"
                    value={form.assigned_class}
                    onChange={e => updateField('assigned_class', e.target.value)}
                    placeholder="ex: CE1, CM2, 6ème A..."
                    className={inputCls}
                  />
                  <datalist id="staff-classes-datalist">
                    {availableClasses.map(c => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={labelCls}>Fonction occupée</label>
                  <input
                    type="text"
                    list="staff-functions-datalist"
                    value={form.job_function}
                    onChange={e => updateField('job_function', e.target.value)}
                    placeholder="Agent, Agente, Directeur..."
                    className={inputCls}
                  />
                  <datalist id="staff-functions-datalist">
                    {STAFF_JOB_FUNCTION_SUGGESTIONS.map(fn => (
                      <option key={fn} value={fn} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={labelCls}>Rôle système</label>
                  <select
                    value={role}
                    onChange={e => setRole(e.target.value)}
                    className={inputCls}
                  >
                    <option value="enseignant">Enseignant</option>
                    <option value="directeur">Directeur</option>
                    <option value="censeur">Censeur</option>
                    <option value="secretaire">Secrétaire</option>
                    <option value="comptable">Comptable</option>
                    <option value="surveillant">Surveillant</option>
                    <option value="conseiller">Conseiller</option>
                    <option value="admin">Administrateur</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Section 2 : Diplômes & Qualifications */}
            <section className={sectionCardCls}>
              <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Diplômes &amp; Qualifications
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="lg:col-span-1">
                  <label className={labelCls}>Diplôme académique</label>
                  <input
                    type="text"
                    value={form.academic_diploma}
                    onChange={e => updateField('academic_diploma', e.target.value)}
                    placeholder="BEPC, BAC, Licence, Master..."
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Année d&apos;obtention (Acad.)</label>
                  <input
                    type="text"
                    value={form.academic_diploma_year}
                    onChange={e => updateField('academic_diploma_year', e.target.value)}
                    placeholder="ex: 2015"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Diplôme professionnel</label>
                  <input
                    type="text"
                    value={form.professional_diploma}
                    onChange={e => updateField('professional_diploma', e.target.value)}
                    placeholder="CEAP, CAP, BT, ENS..."
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Année d&apos;obtention (Prof.)</label>
                  <input
                    type="text"
                    value={form.professional_diploma_year}
                    onChange={e => updateField('professional_diploma_year', e.target.value)}
                    placeholder="ex: 2018"
                    className={inputCls}
                  />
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

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className={labelCls}>1ère prise de service</label>
                  <input
                    type="text"
                    value={form.first_service_date}
                    onChange={e => updateField('first_service_date', e.target.value)}
                    placeholder="ex: 01/10/2015"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Premier poste</label>
                  <input
                    type="text"
                    value={form.first_post}
                    onChange={e => updateField('first_post', e.target.value)}
                    placeholder="ex: EPP Agodéké"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>Année obtention 1er poste</label>
                  <input
                    type="text"
                    value={form.first_post_year}
                    onChange={e => updateField('first_post_year', e.target.value)}
                    placeholder="ex: 2015"
                    className={inputCls}
                  />
                </div>

                <div>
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
                  Contacts d&apos;urgence &amp; Coordonnées bancaires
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
                  ? 'Compte Scogestia lié — les coordonnées restent synchronisées.'
                  : 'Fiche RH administrative (sans compte de connexion actif).'}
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
                {isPending ? 'Enregistrement...' : 'Enregistrer le dossier'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
