'use client'

import { useState, useTransition, useMemo, useEffect, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import {
  inviteStaff,
  deleteStaff,
  deleteStaffProfileOnly,
  editStaff,
  editStaffProfileAccess,
} from '@/app/actions/staff'
import { TeacherAssignmentModal } from '@/components/admin/TeacherAssignmentModal'
import { StaffDossierModal } from '@/components/admin/StaffDossierModal'
import { ImportStaffModal } from '@/components/admin/ImportStaffModal'
import {
  exportStaffDirectoryExcel,
  formatStaffRoleLabel,
  type StaffMemberRecord,
} from '@/lib/staff-profiles'
import toast from 'react-hot-toast'
import {
  UserPlus,
  Search,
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
  FileText,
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
  const [selectedStaffProfileId, setSelectedStaffProfileId] = useState<string | null>(null)
  const [selectedStaffInvitationId, setSelectedStaffInvitationId] = useState<string | null>(null)
  const [selectedTeacherName, setSelectedTeacherName] = useState<string>('')

  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  useEffect(() => {
    if (!openActionId) return
    const closeMenu = () => setOpenActionId(null)
    window.addEventListener('click', closeMenu)
    return () => window.removeEventListener('click', closeMenu)
  }, [openActionId])

  const rowKey = (s: StaffMemberRecord) =>
    s.user_school_role_id || s.profile_id || s.invitation_id || s.full_name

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
          staff.corps,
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
            Cette action est irréversible.
          </p>
          <div className="flex gap-2 mt-1">
            <button
              onClick={() => {
                toast.dismiss(t.id)
                startTransition(async () => {
                  const result = staff.user_school_role_id
                    ? await deleteStaff(staff.user_school_role_id)
                    : staff.profile_id || staff.invitation_id
                      ? await deleteStaffProfileOnly(staff.profile_id, staff.invitation_id)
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
    if (!staffToEdit) return
    setError(null)
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = staffToEdit.user_school_role_id
        ? await editStaff(staffToEdit.user_school_role_id, formData)
        : await editStaffProfileAccess(
            {
              profileId: staffToEdit.profile_id,
              invitationId: staffToEdit.invitation_id,
            },
            formData,
          )
      if (result?.error) {
        setError(result.error)
      } else {
        setIsEditModalOpen(false)
        setStaffToEdit(null)
        toast.success('Accès et rôle mis à jour.')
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

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--color-surface)] p-4 md:p-6 lg:p-8">
      <div className="mx-auto max-w-[1280px] space-y-6">
        {/* En-tête Éditorial Structuré & Professionnel */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_16px_-4px_rgba(15,23,42,0.06)]">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-100 px-6 py-5 lg:flex-row lg:items-center">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs">
                <FileText className="h-5 w-5 text-emerald-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                    Personnel de l&apos;Établissement
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {schoolName}
                  </span>
                </div>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                  Répertoire officiel, informations complémentaires (corps, catégorie, diplômes, carrière) et export Excel.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExporting || filteredStaff.length === 0}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                ) : (
                  <Download className="h-4 w-4 text-blue-600" />
                )}
                Exporter Excel
              </button>

              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs sm:text-sm font-bold text-emerald-900 transition-colors hover:bg-emerald-100"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                Importer Excel
              </button>

              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors hover:bg-slate-800"
              >
                <UserPlus className="h-4 w-4 text-emerald-300" />
                Inviter
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200/80 bg-slate-50/70 px-2 py-2.5 text-center sm:px-6">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Effectif total
              </p>
              <p className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-slate-900">
                {totalStaff}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Enseignants
              </p>
              <p className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-emerald-700">
                {teacherCount}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Direction &amp; Adm.
              </p>
              <p className="mt-0.5 text-base sm:text-lg font-extrabold tabular-nums text-blue-700">
                {adminStaffCount}
              </p>
            </div>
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
              placeholder="Rechercher par nom et prénom, fonction ou numéro de téléphone..."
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
              <option value="rh_only">Fiche importée</option>
            </select>
          </div>
        </div>

        {/* Tableau principal épuré : N° | Nom et Prénom | Sexe | Fonction | Classe attribuée | Numéro de téléphone | Actions (⋮) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.04)]">
          <div className="min-h-[320px] overflow-x-auto pb-40">
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="w-16 px-5 py-3.5 text-center">N°</th>
                  <th className="px-5 py-3.5">Nom et Prénom</th>
                  <th className="w-20 px-4 py-3.5 text-center">Sexe</th>
                  <th className="px-5 py-3.5">Fonction</th>
                  <th className="px-5 py-3.5">Classe attribuée</th>
                  <th className="px-5 py-3.5">Numéro de téléphone</th>
                  <th className="w-20 px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredStaff.map((staff, index) => {
                  const key = rowKey(staff)

                  return (
                    <tr
                      key={key}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3.5 text-center font-bold tabular-nums text-slate-500">
                        {index + 1}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ring-1 ring-inset ${avatarTone(key)}`}
                          >
                            {getInitials(staff.full_name)}
                          </div>
                          <span className="font-bold text-slate-900">
                            {staff.full_name}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        {staff.gender ? (
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ring-1 ring-inset ${staff.gender === 'F'
                              ? 'bg-rose-50 text-rose-700 ring-rose-200'
                              : 'bg-sky-50 text-sky-700 ring-sky-200'
                              }`}
                          >
                            {staff.gender}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ${ROLE_TONES[staff.role] || 'bg-slate-100 text-slate-800 ring-slate-200'
                            }`}
                        >
                          {staff.job_function || formatStaffRoleLabel(staff.role)}
                        </span>
                      </td>

                      <td className="px-5 py-3.5">
                        {staff.assigned_class ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {staff.assigned_class
                              .split(/[,;/]+/)
                              .map(c => c.trim())
                              .filter(Boolean)
                              .map(clsLabel => (
                                <span
                                  key={clsLabel}
                                  className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-inset ring-emerald-200"
                                >
                                  {clsLabel}
                                </span>
                              ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 font-semibold tabular-nums text-slate-800">
                        {staff.phone || '—'}
                      </td>

                      <td
                        className="relative px-5 py-3.5 text-right"
                        onClick={e => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenActionId(openActionId === key ? null : key)}
                          aria-label="Menu d'actions"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {openActionId === key && (
                          <div className="absolute right-5 top-11 z-30 flex w-60 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl">
                            <button
                              type="button"
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold text-indigo-900 transition-colors hover:bg-indigo-50"
                              onClick={() => {
                                setOpenActionId(null)
                                setDossierStaff(staff)
                              }}
                            >
                              <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
                              Informations complémentaires
                            </button>

                            <button
                              type="button"
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                              onClick={() => {
                                setOpenActionId(null)
                                setStaffToEdit(staff)
                                setError(null)
                                setIsEditModalOpen(true)
                              }}
                            >
                              <Edit2 className="h-4 w-4 text-slate-500 shrink-0" />
                              Modifier accès / rôle
                            </button>

                            <button
                              type="button"
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
                              onClick={() => {
                                setOpenActionId(null)
                                setSelectedTeacherId(staff.user_id || null)
                                setSelectedStaffProfileId(staff.profile_id || null)
                                setSelectedStaffInvitationId(staff.invitation_id || null)
                                setSelectedTeacherName(staff.full_name)
                                setIsAssignmentModalOpen(true)
                              }}
                            >
                              <ListOrdered className="h-4 w-4 text-slate-500 shrink-0" />
                              Affectations classes
                            </button>

                            {staff.invitation_code && !staff.has_account && (
                              <button
                                type="button"
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50"
                                onClick={() => {
                                  setOpenActionId(null)
                                  const link = `${window.location.origin}/activer-personnel?code=${staff.invitation_code}`
                                  navigator.clipboard
                                    .writeText(`Bonjour ! Voici ton lien d'activation pour ton espace Scogestia (Code: ${staff.invitation_code}) : ${link}`)
                                    .then(() => toast.success(`Lien d'invitation (${staff.invitation_code}) copié !`))
                                    .catch(() => toast.error('Impossible de copier le lien.'))
                                }}
                              >
                                <Copy className="h-4 w-4 text-emerald-600 shrink-0" />
                                Copier invitation ({staff.invitation_code})
                              </button>
                            )}

                            <div className="my-1 h-px bg-slate-100" />

                            <button
                              type="button"
                              onClick={() => {
                                setOpenActionId(null)
                                handleDelete(staff)
                              }}
                              disabled={isPending}
                              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-4 w-4 shrink-0" />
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
                    <td colSpan={7} className="py-12 text-center text-sm font-semibold text-slate-600">
                      {staffList?.length === 0
                        ? 'Aucun membre du personnel enregistré.'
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
            <span>Utilisez le menu (⋮) sur une ligne pour ouvrir les informations complémentaires.</span>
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
                    router.refresh()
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

                  <div className="flex flex-col gap-1.5">
                    <label className={labelCls} htmlFor="assignedClass">
                      Classe attribuée (Titulaire / Chargé du cours — Optionnel)
                    </label>
                    <select className={fieldCls} id="assignedClass" name="assignedClass" defaultValue="">
                      <option value="">Aucune classe (ou choisir plus tard)</option>
                      {availableClasses.map(clsName => (
                        <option key={clsName} value={clsName}>
                          {clsName}
                        </option>
                      ))}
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
                      Laissez vide pour générer un code d&apos;invitation WhatsApp.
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

                <div className="flex flex-col gap-1.5">
                  <label className={labelCls} htmlFor="edit-assignedClass">
                    Classe attribuée (Titulaire / Chargé du cours)
                  </label>
                  <select
                    className={fieldCls}
                    id="edit-assignedClass"
                    name="assignedClass"
                    defaultValue={(staffToEdit.assigned_class || '').split(/[,;/]+/)[0]?.trim() || ''}
                  >
                    <option value="">Aucune classe attribuée</option>
                    {availableClasses.map(clsName => (
                      <option key={clsName} value={clsName}>
                        {clsName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <label className={labelCls} htmlFor="edit-password">
                    {staffToEdit.user_school_role_id
                      ? 'Nouveau mot de passe (Optionnel)'
                      : 'Activer un compte avec mot de passe (Optionnel)'}
                  </label>
                  <input
                    className={fieldCls}
                    id="edit-password"
                    name="password"
                    placeholder={
                      staffToEdit.user_school_role_id
                        ? "Laissez vide pour conserver l'actuel"
                        : 'Min. 6 caractères pour créer son accès connexion'
                    }
                    type="text"
                  />
                  {!staffToEdit.user_school_role_id && (
                    <p className="mt-1 text-xs font-medium text-slate-600">
                      Laissez vide pour modifier uniquement le nom, le rôle, le téléphone ou la classe attribuée.
                    </p>
                  )}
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

      {/* Modal Informations complémentaires */}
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

      {/* Modal Affectations de l'enseignant / directeur */}
      <TeacherAssignmentModal
        isOpen={isAssignmentModalOpen}
        onClose={() => {
          setIsAssignmentModalOpen(false)
          setSelectedTeacherId(null)
          setSelectedStaffProfileId(null)
          setSelectedStaffInvitationId(null)
          router.refresh()
        }}
        teacherId={selectedTeacherId || ''}
        staffProfileId={selectedStaffProfileId}
        staffInvitationId={selectedStaffInvitationId}
        teacherName={selectedTeacherName}
      />
    </div>
  )
}
