'use client'

import { useState, useTransition, FormEvent, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Building2, CheckCircle2, UserCircle, Sparkles } from 'lucide-react'
import { updateSchoolSettings, updateUserAvatar } from '@/app/actions/parametres'
import { ImageUpload } from '@/components/shared/ImageUpload'
import { emitAvatarUpdated } from '@/lib/avatar-sync'
import { getDefaultSchoolReentryDate } from '@/lib/academic-year'
import { ParametresNavTabs } from './ParametresNavTabs'

type School = {
  id: string
  name: string
  city: string | null
  phone: string | null
  email: string | null
  current_academic_year: string
  reentry_date?: string | null
  director_name?: string | null
  logo_url?: string | null
  signature_url?: string | null
  stamp_url?: string | null
}

type Props = {
  school: School
  userAvatar?: string
}

export function ParametresManager({ school, userAvatar }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<boolean>(false)

  const [logoUrl, setLogoUrl] = useState(school.logo_url || '')
  const [signatureUrl, setSignatureUrl] = useState(school.signature_url || '')
  const [stampUrl, setStampUrl] = useState(school.stamp_url || '')
  const [profilePhotoUrl, setProfilePhotoUrl] = useState(userAvatar || '')
  const [avatarSyncing, setAvatarSyncing] = useState(false)

  useEffect(() => {
    setProfilePhotoUrl(userAvatar || '')
  }, [userAvatar])

  const handleAvatarQuickSave = async (nextUrl: string) => {
    const clean = nextUrl.trim()
    setProfilePhotoUrl(clean)
    setError(null)
    emitAvatarUpdated(clean || null)
    setAvatarSyncing(true)
    try {
      const res = await updateUserAvatar(clean || null)
      if (res?.error) {
        setError(res.error)
      } else {
        setSuccess(true)
        router.refresh()
        setTimeout(() => setSuccess(false), 3000)
      }
    } finally {
      setAvatarSyncing(false)
    }
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)
    const formData = new FormData(e.currentTarget)

    startTransition(async () => {
      const result = await updateSchoolSettings({}, formData)
      if (result?.error) {
        setError(result.error)
      } else {
        emitAvatarUpdated(profilePhotoUrl.trim() || null)
        setSuccess(true)
        router.refresh()
        setTimeout(() => setSuccess(false), 3000)
      }
    })
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 bg-[var(--color-surface)]">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* En-tête Exécutif — Stripe Royal Indigo & Sapphire */}
        <div className="relative flex flex-col justify-between gap-5 overflow-hidden rounded-2xl bg-gradient-to-r from-[#1E293B] via-[#312E81] to-[#4338CA] px-6 py-5 text-white shadow-[0_14px_34px_-12px_rgba(67,56,202,0.45)] ring-1 ring-indigo-400/25 sm:px-7 sm:py-6 lg:flex-row lg:items-center">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -right-12 -top-16 h-56 w-56 rounded-full bg-indigo-400/25 blur-3xl" />
            <div className="absolute -bottom-20 left-1/3 h-48 w-72 rounded-full bg-sky-400/15 blur-3xl" />
          </div>
          <div className="relative z-10">
            <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-indigo-50 ring-1 ring-inset ring-white/25 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-300" />
              Paramètres & Administration
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">Configuration de l'École</h2>
            <p className="mt-1 text-[13px] font-medium text-indigo-100/90 sm:text-sm">Gérez les informations globales, le logo, le cachet et la signature officielle.</p>
          </div>
        </div>

        {/* Navigation Onglets Paramètres */}
        <ParametresNavTabs />

        {error && (
          <div className="bg-[var(--color-status-retard-bg)] text-[var(--color-status-retard-text)] p-3 rounded-xl border border-[var(--color-status-retard-bg)] text-sm font-medium">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-[#e6f4ea] text-[#1e8e3e] p-3 rounded-xl border border-[#ceead6] text-sm font-medium flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            Paramètres enregistrés avec succès.
          </div>
        )}

        <div className="bg-[var(--color-surface-container-lowest)] rounded-xl border border-[var(--color-outline-variant)] shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-[var(--color-outline-variant)] bg-[var(--color-surface-bright)]">
            <h3 className="font-bold text-[var(--color-on-surface)] flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[var(--color-primary)]" />
              Informations de l'Établissement
            </h3>
          </div>
          <form onSubmit={handleSubmit} className="p-6 flex flex-col gap-6">

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">
                  Nom de l'établissement <span className="text-[var(--color-status-retard-text)]">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  defaultValue={school.name}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  required
                />
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Ville</label>
                <input
                  type="text"
                  name="city"
                  defaultValue={school.city || ''}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  placeholder="Ville"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Téléphone de contact</label>
                <input
                  type="text"
                  name="phone"
                  defaultValue={school.phone || ''}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  placeholder="+228 XX XX XX XX"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Email de contact</label>
                <input
                  type="email"
                  name="email"
                  defaultValue={school.email || ''}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  placeholder="contact@ecole.com"
                />
              </div>
              <div className="flex flex-col gap-1.5 md:col-span-2 mt-4 pt-4 border-t border-[var(--color-outline-variant)]">
                <h4 className="font-bold text-[var(--color-on-surface)] text-sm mb-2">Signatures & Cachets Officiels (Pour les bulletins et reçus)</h4>
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Nom complet du Directeur / Fondateur</label>
                <input
                  type="text"
                  name="directorName"
                  defaultValue={school.director_name || ''}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  placeholder="Ex: M. Jean DUPONT"
                />
              </div>

              <div className="flex flex-col gap-3 md:col-span-2 p-4 rounded-xl border border-emerald-200/80 bg-emerald-50/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="text-sm font-bold text-[var(--color-on-surface)] flex items-center gap-2">
                      <UserCircle className="w-4 h-4 text-emerald-700" />
                      <span>Photo Administrateur / Image affichée (Menu latéral &amp; En-tête)</span>
                    </label>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Uploadez la photo de l&apos;administrateur, de l&apos;école ou toute autre image : elle s&apos;affiche instantanément en haut et en bas à gauche dans la sidebar.
                    </p>
                  </div>
                  {logoUrl && (
                    <button
                      type="button"
                      disabled={avatarSyncing}
                      onClick={() => handleAvatarQuickSave(logoUrl)}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Utiliser le logo de l&apos;école</span>
                    </button>
                  )}
                </div>
                <ImageUpload
                  name="profilePhotoUrl"
                  bucket="avatars"
                  folder={`admin_${school.id}`}
                  defaultUrl={profilePhotoUrl || null}
                  onUploadSuccess={handleAvatarQuickSave}
                  allowRemove={true}
                  label={avatarSyncing ? 'Synchronisation...' : "Choisir une photo (Admin, École ou image)"}
                />
              </div>

              <div className="flex flex-col gap-1.5 md:col-span-2">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Logo de l'École (affiché sur le reçu)</label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-2 justify-center">
                    <p className="text-xs text-gray-500">Option 1 : Télécharger une image</p>
                    <ImageUpload
                      bucket="avatars"
                      folder={`school_${school.id}/logo`}
                      defaultUrl={logoUrl}
                      onUploadSuccess={setLogoUrl}
                    />
                  </div>
                  <div className="flex flex-col gap-2 justify-center">
                    <p className="text-xs text-gray-500">Option 2 : Coller un lien (URL)</p>
                    <input
                      type="url"
                      name="logoUrl"
                      value={logoUrl}
                      onChange={(e) => setLogoUrl(e.target.value)}
                      className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                      placeholder="https://..."
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Signature Numérique</label>
                <div className="flex flex-col gap-3">
                  <ImageUpload
                    bucket="avatars"
                    folder={`school_${school.id}/signature`}
                    defaultUrl={signatureUrl}
                    onUploadSuccess={setSignatureUrl}
                  />
                  <input
                    type="url"
                    name="signatureUrl"
                    value={signatureUrl}
                    onChange={(e) => setSignatureUrl(e.target.value)}
                    className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                    placeholder="Ou collez un lien HTTP..."
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">Cachet de l'École</label>
                <div className="flex flex-col gap-3">
                  <ImageUpload
                    bucket="avatars"
                    folder={`school_${school.id}/stamp`}
                    defaultUrl={stampUrl}
                    onUploadSuccess={setStampUrl}
                  />
                  <input
                    type="url"
                    name="stampUrl"
                    value={stampUrl}
                    onChange={(e) => setStampUrl(e.target.value)}
                    className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                    placeholder="Ou collez un lien HTTP..."
                  />
                </div>
              </div>
            </div>

            <hr className="border-[var(--color-outline-variant)]" />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">
                  Année Académique Active <span className="text-[var(--color-status-retard-text)]">*</span>
                </label>
                <select 
                  name="currentAcademicYear"
                  defaultValue={school.current_academic_year || '2026-2027'}
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                  required
                >
                  <option value="2025-2026">2025 - 2026</option>
                  <option value="2026-2027">2026 - 2027</option>
                  <option value="2027-2028">2027 - 2028</option>
                  <option value="2028-2029">2028 - 2029</option>
                </select>
                <p className="text-xs text-[var(--color-on-surface-variant)] mt-1">
                  La modification de l&apos;année scolaire active basculera l&apos;ensemble du système sur cette année.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-semibold text-[var(--color-on-surface)]">
                  Date de la Rentrée Scolaire (Bulletins)
                </label>
                <input
                  type="text"
                  name="reentryDate"
                  defaultValue={school.reentry_date || getDefaultSchoolReentryDate(school.current_academic_year)}
                  placeholder="14/09/2026"
                  className="w-full h-12 px-4 border border-[var(--color-outline-variant)] rounded-lg text-base focus:border-[var(--color-primary)] outline-none bg-[var(--color-surface)]"
                />
                <p className="text-xs text-[var(--color-on-surface-variant)] mt-1">
                  S&apos;affiche automatiquement comme « Date d&apos;entrée » sur les bulletins de tous les élèves (ex: 14/09/2026).
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-[var(--color-outline-variant)]">
              <button
                type="submit"
                disabled={isPending}
                className="bg-[var(--color-primary)] text-white px-8 py-3 rounded-lg font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {isPending ? 'Enregistrement...' : 'Enregistrer les modifications'}
              </button>
            </div>
          </form>
        </div>

      </div>
    </div>
  )
}
