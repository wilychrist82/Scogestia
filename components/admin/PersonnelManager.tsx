'use client'

import { useState, useTransition, useMemo, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  inviteStaff,
  deleteStaff,
  deleteStaffProfileOnly,
  editStaff,
} from '@/app/actions/staff'
import { TeacherAssignmentModal } from '@/components/admin/TeacherAssignmentModal'
import { StaffDossierModal } from '@/components/admin/StaffDossierModal'
import { ImportStaffModal } from '@/components/admin/ImportStaffModal'
import {
  computeStaffDossierCompletion,
  exportStaffDirectoryExcel,
  formatStaffRoleLabel,
  type StaffMemberRecord,
} from '@/lib/staff-profiles'
import toast from 'react-hot-toast'
import {
  UserPlus,
  Search,
  Clock,
  MoreVertical,
  Edit2,
  ListOrdered,
  Trash2,
  X,
  MailCheck,
  Copy,
  AlertTriangle,
  FileSpreadsheet,
  Download,
  FolderOpen,
  Phone,
  Landmark,
  GraduationCap,
  Briefcase,
  Loader2,
} from 'lucide-react'

type Props = {
  staffList: StaffMemberRecord[]
  schoolName: string
  availableClasses: string[]
}

const labelCls = 'text-xs font-bold uppercase tracking-wider text-slate-700'
const fieldCls =
  'w-full h-11 px-3.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 outline-none transition-all focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20'
const toolbarFieldCls =
  'h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900 placeholder:text-slate-500 outline-none transition-all focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20'

const ROLE_TONES: Record<string, string> = {
  admin: 'bg-violet-50 text-violet-800 ring-violet-200',
  directeur: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  censeur: 'bg-sky-50 text-sky-800 ring-sky-200',
  enseignant: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  comptable: 'bg-amber-50 text-amber-800 ring-amber-200',
  secretaire: 'bg-blue-50 text-blue-800 ring-blue-200',
  surveillant: 'bg-teal-50 text-teal-800 ring-teal-200',
  conseiller: 'bg-rose-50 text-rose-800 ring-rose-200',
}

const AVATAR_TONES = [
  'bg-emerald-100 text-emerald-900 ring-emerald-300',
  'bg-sky-100 text-sky-900 ring-sky-300',
  'bg-violet-100 text-violet-900 ring-violet-300',
  'bg-amber-100 text-amber-900 ring-amber-300',
  'bg-rose-100 text-rose-900 ring-rose-300',
  'bg-teal-100 text-teal-900 ring-teal-300',
]

const avatarTone = (seed: string) => {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return AVATAR_TONES[h % AVATAR_TONES.length]
}

export function PersonnelManager({ staffList, schoolName, availableClasses }: Props) {
  const router = useRouter()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [openActionId, setOpenActionId] = useState<string | null>(null)

  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [generatedCode, setGeneratedCode] = useState<string | null>(null)

  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [staffToEdit, setStaffToEdit] = useState<StaffMemberRecord | null>(null)

  const [dossierStaff, setDossierStaff] = useState<StaffMemberRecord | null>(null)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [isExporting, setIsExporting] = useState(false)

  const [isAssignmentModalOpen, setIsAssignmentModalOpen] = useState(false)
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null)
  const [selectedTeacherName, setSelectedTeacherName] = useState<string>('')

  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const rowKey = (s: StaffMemberRecord) =>
    s.user_school_role_id || s.profile_id || s.full_name

  const filteredStaff = useMemo(() => {
    return (staffList || []).filter(staff => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim()
        const haystack = [
          staff.full_name,
          staff.matricule,
          staff.phone,
          staff.job_function,
          staff.assigned_class,
          staff.academic_diploma,
          staff.professional_diploma,
          staff.current_post,
          staff.bank_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(q)) return false
      }
      if (roleFilter && staff.role !== roleFilter) {
        return false
      }
      if (statusFilter) {
        if (statusFilter === 'rh_only') {
          if (staff.has_account) return false
        } else {
          const isActive = statusFilter === 'actif'
          if (staff.is_active !== isActive) return false
        }
      }
      return true
    })
  }, [staffList, searchTerm, roleFilter, statusFilter])

  const openAddModal = () => {
    setError(null)
    setIsModalOpen(true)
  }

  const handleExportExcel = async () => {
    if (filteredStaff.length === 0) {
      toast.error('Aucun membre du personnel à exporter.')
      return
    }
    setIsExporting(true)
    try {
      await exportStaffDirectoryExcel({
        staffList: filteredStaff,
        schoolName,
        templateOnly: false,
      })
      toast.success('Répertoire du personnel exporté en Excel.')
    } catch (err: any) {
      toast.error(err?.message || "Erreur lors de l'export Excel.")
    } finally {
      setIsExporting(false)
    }
  }

  const handleDelete = (staff: StaffMemberRecord) => {
    toast(
      (t) => (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-extrabold text-slate-900">
            Supprimer {staff.full_name} ?
          </p>
          <p className="text-xs font-medium text-slate-700">
            Cette action supprimera définitivement ce dossier.
          </p>
          <div className="flex gap-2 mt-1">
            <button
              onClick={() => {
                toast.dismiss(t.id)
                startTransition(async () => {
                  const result = staff.user_school_role_id
                    ? await deleteStaff(staff.user_school_role_id)
                    : staff.profile_id
                      ? await deleteStaffProfileOnly(staff.profile_id)
                      : { error: 'Identifiant introuvable.' }
                  if (result?.error) {
                    toast.error(result.error)
                  } else {
                    toast.success(`${staff.full_name} a été supprimé.`)
                    router.refresh()
                  }
                })
              }}
              className="flex-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-rose-700"
            >
              Supprimer
            </button>
            <button
              onClick={() => toast.dismiss(t.id)}
              className="flex-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 transition-colors hover:bg-slate-200"
            >
              Annuler
            </button>
          </div>
        </div>
      ),
      { duration: 8000, style: { maxWidth: '300px' } }
    )
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = await inviteStaff(null, formData)
      if (result?.error) {
        setError(result.error)
      } else if (result?.code) {
        setGeneratedCode(result.code)
        router.refresh()
      } else {
        setIsModalOpen(false)
        router.refresh()
      }
    })
  }

  const handleEditSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!staffToEdit?.user_school_role_id) return
    setError(null)
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = await editStaff(staffToEdit.user_school_role_id!, formData)
      if (result?.error) {
        setError(result.error)
      } else {
        setIsEditModalOpen(false)
        setStaffToEdit(null)
        toast.success('Accès mis à jour.')
        router.refresh()
      }
    })
  }

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .filter(Boolean)
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2)
  }

  const totalStaff = staffList?.length || 0
  const teacherCount = staffList?.filter(s => s.role === 'enseignant').length || 0
  const adminStaffCount = totalStaff - teacherCount
  const completeDossiersCount =
    staffList?.filter(s => computeStaffDossierCompletion(s).percent >= 80).length || 0

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-surface)] p-4 md:p-6 lg:p-8">
      <div className="mx-auto max-w-[1340px] space-y-6">
        {/* En-tête Exécutif */}
        <div className="relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#312E81] px-6 py-5 text-white shadow-[0_14px_34px_-12px_rgba(30,41,59,0.45)] ring-1 ring-indigo-400/25 sm:px-7 sm:py-6 xl:flex-row xl:items-center">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-indigo-400/20 blur-3xl" />
            <div className="absolute -bottom-20 left-1/3 h-48 w-72 rounded-full bg-sky-400/15 blur-3xl" />
          </div>

          <div className="relative z-10">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-50 ring-1 ring-inset ring-white/25 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Ressources Humaines &amp; Dossiers Administratifs
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
              Personnel de l&apos;Établissement
            </h2>
            <p className="mt-1 text-[13px] font-medium text-indigo-100/90 sm:text-sm">
              Dossiers complets (identité, diplômes, carrière, prise de service, banque) avec import &amp; export Excel.
            </p>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2.5">
            {[
              { label: 'Effectif', value: totalStaff },
              { label: 'Enseignants', value: teacherCount },
              { label: 'Direction / Adm.', value: adminStaffCount },
              { label: 'Dossiers ≥80%', value: completeDossiersCount },
            ].map(stat => (
              <div
                key={stat.label}
                className="min-w-[92px] rounded-xl bg-white/12 px-3.5 py-2 ring-1 ring-white/20 backdrop-blur-md"
              >
                <p className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-100">
                  {stat.label}
                </p>
                <p className="text-lg font-extrabold leading-none tabular-nums tracking-tight text-white">
                  {stat.value}
                </p>
              </div>
            ))}

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || filteredStaff.length === 0}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white/12 px-4 text-xs sm:text-sm font-bold text-white ring-1 ring-white/25 backdrop-blur-md transition-all hover:bg-white/20 disabled:opacity-50"
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4 text-emerald-300" />
              )}
              Exporter Excel
            </button>

            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-xs sm:text-sm font-extrabold text-slate-950 shadow-md transition-all hover:bg-emerald-400 active:scale-95"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Importer Excel
            </button>

            <button
              type="button"
              onClick={openAddModal}
              className="group inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-white px-4 text-xs sm:text-sm font-extrabold text-slate-900 shadow-md transition-all hover:-translate-y-0.5 hover:bg-indigo-50 active:scale-95"
            >
              <UserPlus className="h-4 w-4 text-indigo-700 transition-transform group-hover:scale-110" />
              Inviter
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-sm font-semibold text-rose-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        {/* Barre d'outils */}
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-grow">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className={`${toolbarFieldCls} w-full pl-10 pr-4`}
              placeholder="Rechercher par nom, matricule, fonction, diplôme, classe, téléphone ou banque..."
              type="text"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={`${toolbarFieldCls} min-w-[160px]`}
            >
              <option value="">Tous les rôles</option>
              <option value="enseignant">Enseignant</option>
              <option value="directeur">Directeur</option>
              <option value="censeur">Censeur</option>
              <option value="secretaire">Secrétaire</option>
              <option value="comptable">Comptable</option>
              <option value="surveillant">Surveillant</option>
              <option value="conseiller">Conseiller</option>
              <option value="admin">Administrateur</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${toolbarFieldCls} min-w-[160px]`}
            >
              <option value="">Tous les statuts</option>
              <option value="actif">Compte actif</option>
              <option value="inactif">En attente</option>
              <option value="rh_only">Fiche RH importée</option>
            </select>
          </div>
        </div>

        {/* Tableau du Personnel */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
          <div className="min-h-[320px] overflow-x-auto pb-28">
            <table className="w-full min-w-[960px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="px-5 py-3.5">Personnel &amp; Matricule</th>
                  <th className="px-4 py-3.5">Fonction &amp; Classe</th>
                  <th className="px-4 py-3.5">Diplômes &amp; Carrière</th>
                  <th className="px-4 py-3.5">Contacts &amp; Banque</th>
                  <th className="px-4 py-3.5 text-center">Dossier</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStaff.map((staff) => {
                  const key = rowKey(staff)
                  const comp = computeStaffDossierCompletion(staff)
                  const compTone =
                    comp.percent >= 80
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      : comp.percent >= 40
                        ? 'bg-amber-50 text-amber-800 ring-amber-200'
                        : 'bg-slate-100 text-slate-600 ring-slate-200'

                  return (
                    <tr
                      key={key}
                      onClick={() => setDossierStaff(staff)}
                      className="cursor-pointer transition-colors hover:bg-indigo-50/35"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ring-1 ring-inset ${avatarTone(key)}`}
                          >
                            {getInitials(staff.full_name)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-extrabold text-slate-900 truncate">
                                {staff.full_name}
                              </span>
                              {staff.gender && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                                  {staff.gender}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-slate-600">
                                {staff.matricule ? `Mle: ${staff.matricule}` : 'Matricule non renseigné'}
                              </span>
                              {staff.date_of_birth && (
                                <span>• Né(e) {staff.date_of_birth}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ring-inset ${
                              ROLE_TONES[staff.role] || 'bg-slate-100 text-slate-800 ring-slate-200'
                            }`}
                          >
                            {staff.job_function || formatStaffRoleLabel(staff.role)}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                            {staff.assigned_class && (
                              <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-800">
                                Classe : {staff.assigned_class}
                              </span>
                            )}
                            {!staff.has_account ? (
                              <span className="text-slate-400">Fiche RH</span>
                            ) : !staff.is_active ? (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <Clock className="h-3 w-3" /> En attente
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-slate-800 font-medium">
                            <GraduationCap className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            <span className="truncate max-w-[230px]">
                              {[
                                staff.academic_diploma
                                  ? `${staff.academic_diploma}${staff.academic_diploma_year ? ` (${staff.academic_diploma_year})` : ''}`
                                  : '',
                                staff.professional_diploma
                                  ? `${staff.professional_diploma}${staff.professional_diploma_year ? ` (${staff.professional_diploma_year})` : ''}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' • ') || 'Diplômes à renseigner'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-500">
                            <Briefcase className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            <span className="truncate max-w-[230px]">
                              {staff.current_post || staff.first_post || 'Poste à renseigner'}
                              {staff.first_service_date ? ` • Prise : ${staff.first_service_date}` : ''}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold tabular-nums text-slate-800">
                            <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>{staff.phone || '—'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-500">
                            <Landmark className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                            <span className="truncate max-w-[190px]">
                              {[staff.bank_name, staff.bank_account_number].filter(Boolean).join(' · ') || 'Banque non renseignée'}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ring-1 ring-inset ${compTone}`}
                        >
                          {comp.filled}/{comp.total}
                        </span>
                      </td>

                      <td
                        className="relative px-5 py-3.5 text-right"
                        onClick={e => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDossierStaff(staff)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 transition-colors"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Dossier
                          </button>

                          <button
                            type="button"
                            onClick={() => setOpenActionId(openActionId === key ? null : key)}
                            aria-label="Actions"
                            className="inline-block rounded-lg p-1.5 text-slate-600 transition-all hover:bg-slate-100 hover:text-slate-900"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                        </div>

                        {openActionId === key && (
                          <div className="absolute right-5 top-12 z-20 flex w-48 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-left shadow-xl">
                            <button
                              type="button"
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-indigo-50 hover:text-indigo-900"
                              onClick={() => {
                                setOpenActionId(null)
                                setDossierStaff(staff)
                              }}
                            >
                              <FolderOpen className="h-4 w-4 text-indigo-600" />
                              Ouvrir fiche complète
                            </button>

                            {staff.user_school_role_id && (
                              <button
                                type="button"
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-emerald-50 hover:text-emerald-900"
                                onClick={() => {
                                  setOpenActionId(null)
                                  setStaffToEdit(staff)
                                  setError(null)
                                  setIsEditModalOpen(true)
                                }}
                              >
                                <Edit2 className="h-4 w-4" />
                                Modifier mot de passe / rôle
                              </button>
                            )}

                            {staff.role === 'enseignant' && staff.user_id && (
                              <button
                                type="button"
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-emerald-50 hover:text-emerald-900"
                                onClick={() => {
                                  setOpenActionId(null)
                                  setSelectedTeacherId(staff.user_id)
                                  setSelectedTeacherName(staff.full_name)
                                  setIsAssignmentModalOpen(true)
                                }}
                              >
                                <ListOrdered className="h-4 w-4" />
                                Affectations classes
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setOpenActionId(null)
                                handleDelete(staff)
                              }}
                              disabled={isPending}
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4" />
                              Supprimer
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {filteredStaff.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-sm font-semibold text-slate-600">
                      {staffList?.length === 0
                        ? 'Aucun membre du personnel enregistré. Utilisez « Imprimer / Importer Excel » ou « Inviter ».'
                        : 'Aucun membre ne correspond à votre recherche.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200/80 bg-slate-50/70 px-6 py-3.5 text-xs font-medium text-slate-600">
            <span>
              Affichage de {filteredStaff.length} membre{filteredStaff.length > 1 ? 's' : ''} sur {staffList?.length || 0}
            </span>
            <span>Cliquez sur une ligne pour consulter ou compléter la fiche RH complète.</span>
          </div>
        </div>
      </div>

      {/* Modal Overlay: Inviter un membre */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-4 transition-opacity">
          <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                Inviter un membre du personnel
              </h2>
              <button
                onClick={() => {
                  setIsModalOpen(false)
                  setGeneratedCode(null)
                }}
                aria-label="Fermer"
                className="rounded-full p-1.5 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {generatedCode ? (
              <div className="flex flex-col items-center space-y-4 p-6 text-center">
                <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 ring-1 ring-inset ring-emerald-200">
                  <MailCheck className="h-8 w-8 text-emerald-700" />
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Invitation générée avec succès
                </h3>
                <p className="text-sm font-medium text-slate-700">
                  Envoyez ce code au membre du personnel pour qu&apos;il active son compte via WhatsApp ou SMS.
                </p>

                <div className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <span className="font-mono text-2xl font-extrabold tracking-widest text-emerald-800">
                    {generatedCode}
                  </span>
                  <button
                    onClick={() => {
                      const link = `${window.location.origin}/activer-personnel?code=${generatedCode}`
                      navigator.clipboard
                        .writeText(`Bonjour ! Voici ton lien d'activation pour ton espace Scogestia : ${link}`)
                        .then(() => toast.success('Lien copié dans le presse-papier !'))
                        .catch(() => toast.error('Impossible de copier le lien.'))
                    }}
                    className="flex items-center gap-2 rounded-xl border border-emerald-600 bg-white px-3 py-2 text-sm font-bold text-emerald-800 transition-colors hover:bg-emerald-50"
                  >
                    <Copy className="h-4 w-4" />
                    Copier le lien
                  </button>
                </div>

                <button
                  onClick={() => {
                    setIsModalOpen(false)
                    setGeneratedCode(null)
                  }}
                  className="mt-4 h-11 rounded-xl bg-gradient-to-r from-[#006039] to-emerald-600 px-6 text-sm font-bold text-white shadow-sm"
                >
                  Terminer
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col">
                <div className="max-h-[70vh] space-y-4 overflow-y-auto p-6">
                  <div className="flex flex-col gap-1.5">
                    <label className={labelCls} htmlFor="fullName">
                      Nom complet <span className="text-rose-600">*</span>
                    </label>
                    <input
                      className={fieldCls}
                      id="fullName"
                      name="fullName"
                      placeholder="ex: GNAMAVO Kodjo"
                      required
                      type="text"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelCls} htmlFor="email">
                      Adresse email
                    </label>
                    <input
                      className={fieldCls}
                      id="email"
                      name="email"
                      placeholder="ex: jean.dupont@ecole.com"
                      type="email"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelCls} htmlFor="phone">
                      Téléphone
                    </label>
                    <input
                      className={fieldCls}
                      id="phone"
                      name="phone"
                      placeholder="ex: +228 90 00 00 00"
                      type="tel"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className={labelCls} htmlFor="role">
                      Rôle <span className="text-rose-600">*</span>
                    </label>
                    <select className={fieldCls} id="role" name="role" required defaultValue="">
                      <option disabled value="">
                        Sélectionner un rôle
                      </option>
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

                  <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <label className={labelCls} htmlFor="password">
                      Mot de passe (Optionnel)
                    </label>
                    <input
                      className={fieldCls}
                      id="password"
                      name="password"
                      placeholder="ex: scogestia2026"
                      type="text"
                    />
                    <p className="mt-1 text-xs font-medium text-slate-600">
                      Laissez vide pour générer un code d&apos;invitation WhatsApp. Vous pourrez ensuite compléter son dossier RH complet.
                    </p>
                  </div>
                </div>

                <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
                  <button
                    onClick={() => {
                      setIsModalOpen(false)
                      setGeneratedCode(null)
                    }}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                    type="button"
                    disabled={isPending}
                  >
                    Annuler
                  </button>
                  <button
                    className="h-10 rounded-xl bg-gradient-to-r from-[#0F172A] to-[#312E81] px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
                    type="submit"
                    disabled={isPending}
                  >
                    {isPending ? 'Envoi...' : 'Inviter'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Overlay: Modifier accès rapide */}
      {isEditModalOpen && staffToEdit && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-4 transition-opacity">
          <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                Modifier l&apos;accès du membre
              </h2>
              <button
                onClick={() => {
                  setIsEditModalOpen(false)
                  setStaffToEdit(null)
                }}
                aria-label="Fermer"
                className="rounded-full p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="flex flex-col">
              <div className="space-y-4 p-6">
                <div className="flex flex-col gap-1.5">
                  <label className={labelCls} htmlFor="edit-fullName">
                    Nom complet <span className="text-rose-600">*</span>
                  </label>
                  <input
                    className={fieldCls}
                    id="edit-fullName"
                    name="fullName"
                    defaultValue={staffToEdit.full_name}
                    required
                    type="text"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className={labelCls} htmlFor="edit-phone">
                    Téléphone
                  </label>
                  <input
                    className={fieldCls}
                    id="edit-phone"
                    name="phone"
                    defaultValue={staffToEdit.phone || ''}
                    type="tel"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className={labelCls} htmlFor="edit-role">
                    Rôle <span className="text-rose-600">*</span>
                  </label>
                  <select
                    className={fieldCls}
                    id="edit-role"
                    name="role"
                    required
                    defaultValue={staffToEdit.role}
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

                <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <label className={labelCls} htmlFor="edit-password">
                    Nouveau mot de passe (Optionnel)
                  </label>
                  <input
                    className={fieldCls}
                    id="edit-password"
                    name="password"
                    placeholder="Laissez vide pour conserver l'actuel"
                    type="text"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-4">
                <button
                  onClick={() => {
                    setIsEditModalOpen(false)
                    setStaffToEdit(null)
                  }}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-5 text-sm font-bold text-slate-800 hover:bg-slate-50"
                  type="button"
                  disabled={isPending}
                >
                  Annuler
                </button>
                <button
                  className="h-10 rounded-xl bg-gradient-to-r from-[#0F172A] to-[#312E81] px-5 text-sm font-bold text-white shadow-sm disabled:opacity-50"
                  type="submit"
                  disabled={isPending}
                >
                  {isPending ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Dossier Administratif & RH complet (19 champs) */}
      <StaffDossierModal
        isOpen={Boolean(dossierStaff)}
        staff={dossierStaff}
        availableClasses={availableClasses}
        schoolName={schoolName}
        onClose={() => setDossierStaff(null)}
        onSaved={() => router.refresh()}
      />

      {/* Modal Import Excel Personnel */}
      <ImportStaffModal
        isOpen={isImportModalOpen}
        schoolName={schoolName}
        onClose={() => setIsImportModalOpen(false)}
        onImported={() => router.refresh()}
      />

      {/* Modal Affectations de l'enseignant */}
      <TeacherAssignmentModal
        isOpen={isAssignmentModalOpen}
        onClose={() => setIsAssignmentModalOpen(false)}
        teacherId={selectedTeacherId || ''}
        teacherName={selectedTeacherName}
      />
    </div>
  )
}
