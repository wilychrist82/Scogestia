'use client'

import React, { useState, useTransition } from 'react'
import {
  CalendarPlus,
  CheckCircle,
  Loader2,
  Settings,
  ShieldOff,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  reactivateOrExtendSchool,
  toggleSchoolStatus,
  updateSchoolOverrides,
  updateSchoolPlan,
} from '@/app/actions/super_admin'
import toast from 'react-hot-toast'

type Props = {
  schoolId: string
  schoolName?: string
  currentPlan: string
  currentBillingCycle?: string | null
  currentStatus: string
  isTestSchool?: boolean
  studentLimitOverride?: number | null
  founderDiscountPercent?: number | null
  founderDiscountExpiresAt?: string | null
  overrideNotes?: string | null
}

export function SchoolRowActions({
  schoolId,
  schoolName,
  currentPlan,
  currentBillingCycle,
  currentStatus,
  isTestSchool = false,
  studentLimitOverride = null,
  founderDiscountPercent = null,
  founderDiscountExpiresAt = null,
  overrideNotes = null,
}: Props) {
  const resolveInitialPlan = () => {
    if (currentPlan === 'premium') return 'premium'
    const cycle = currentBillingCycle === 'yearly' ? 'yearly' : 'monthly'
    if (currentPlan === 'pro') return `pro_${cycle}`
    return `standard_${cycle}`
  }

  const [plan, setPlan] = useState(resolveInitialPlan())
  const [status, setStatus] = useState(currentStatus || 'active')
  const [isPending, startTransition] = useTransition()
  const [actionType, setActionType] = useState<string | null>(null)
  const [isOverrideOpen, setIsOverrideOpen] = useState(false)

  // Champs Dérogation & Tarif fondateur
  const [testSchoolFlag, setTestSchoolFlag] = useState(isTestSchool)
  const [limitOverrideInput, setLimitOverrideInput] = useState(
    studentLimitOverride ? String(studentLimitOverride) : '',
  )
  const [discountInput, setDiscountInput] = useState(
    founderDiscountPercent ? String(founderDiscountPercent) : '',
  )
  const [discountDaysInput, setDiscountDaysInput] = useState('365')
  const [notesInput, setNotesInput] = useState(overrideNotes || '')

  const handleUpdatePlan = () => {
    setActionType('plan')
    startTransition(async () => {
      const res = await updateSchoolPlan(schoolId, plan)
      if (res?.error) {
        toast.error(`Erreur: ${res.error}`)
      } else {
        toast.success(`Plan mis à jour (${plan}) !`)
      }
      setActionType(null)
    })
  }

  const handleExtend = () => {
    setActionType('extend')
    startTransition(async () => {
      const res = await reactivateOrExtendSchool(schoolId, 30)
      if (res?.error) {
        toast.error(`Erreur: ${res.error}`)
      } else {
        setStatus('active')
        toast.success('Établissement réactivé et prolongé de 30 jours !')
      }
      setActionType(null)
    })
  }

  const handleToggle = () => {
    setActionType('toggle')
    startTransition(async () => {
      const res = await toggleSchoolStatus(schoolId, status)
      if (res?.error) {
        toast.error(`Erreur: ${res.error}`)
      } else {
        const nextStatus = status === 'active' ? 'suspended' : 'active'
        setStatus(nextStatus)
        toast.success(nextStatus === 'active' ? 'Établissement réactivé !' : 'Établissement suspendu !')
      }
      setActionType(null)
    })
  }

  const handleSaveOverrides = (e: React.FormEvent) => {
    e.preventDefault()
    setActionType('override')
    startTransition(async () => {
      const parsedLimit = limitOverrideInput.trim() ? parseInt(limitOverrideInput.trim(), 10) : null
      const parsedDiscount = discountInput.trim() ? parseInt(discountInput.trim(), 10) : null
      const parsedDays = discountDaysInput.trim() ? parseInt(discountDaysInput.trim(), 10) : null

      const res = await updateSchoolOverrides(schoolId, {
        isTestSchool: testSchoolFlag,
        studentLimitOverride: parsedLimit && parsedLimit > 0 ? parsedLimit : null,
        founderDiscountPercent: parsedDiscount && parsedDiscount > 0 ? parsedDiscount : null,
        founderDiscountDays: parsedDays && parsedDays > 0 ? parsedDays : null,
        overrideNotes: notesInput,
      })

      if (res?.error) {
        toast.error(`Erreur: ${res.error}`)
      } else {
        toast.success('Dérogation & tarif fondateur enregistrés !')
        setIsOverrideOpen(false)
      }
      setActionType(null)
    })
  }

  const hasAnyOverride =
    isTestSchool || Boolean(studentLimitOverride) || Boolean(founderDiscountPercent)

  return (
    <>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <select
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          disabled={isPending}
          className="text-xs border border-gray-300 rounded-md py-1 px-2 bg-white shadow-sm"
        >
          <option value="trial">Essai Gratuit (14j)</option>
          <option value="standard_monthly">Standard Mensuel (150)</option>
          <option value="standard_yearly">Standard Annuel (150)</option>
          <option value="pro_monthly">Pro Mensuel (400)</option>
          <option value="pro_yearly">Pro Annuel (400)</option>
          <option value="premium">Premium (Illimité)</option>
        </select>

        <button
          onClick={handleUpdatePlan}
          disabled={isPending}
          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-md transition-colors disabled:opacity-50"
          title="Sauvegarder le plan"
        >
          {isPending && actionType === 'plan' ? (
            <Loader2 size={16} className="animate-spin text-blue-600" />
          ) : (
            <Settings size={16} />
          )}
        </button>

        <button
          type="button"
          onClick={() => setIsOverrideOpen(true)}
          disabled={isPending}
          className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-md border transition-colors ${
            hasAnyOverride
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
          title="Dérogation effectif & tarif fondateur"
        >
          <SlidersHorizontal size={13} />
          <span>Dérogation</span>
        </button>

        <button
          onClick={handleExtend}
          disabled={isPending}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md border border-emerald-200 transition-colors disabled:opacity-50"
          title="Réactiver ou prolonger de 30 jours"
        >
          {isPending && actionType === 'extend' ? (
            <Loader2 size={14} className="animate-spin text-emerald-700" />
          ) : (
            <CalendarPlus size={14} />
          )}
          <span>+30j</span>
        </button>

        <button
          onClick={handleToggle}
          disabled={isPending}
          className={`p-1.5 rounded-md transition-colors disabled:opacity-50 ${
            status === 'active'
              ? 'text-red-600 hover:bg-red-50'
              : 'text-green-600 hover:bg-green-50'
          }`}
          title={status === 'active' ? "Suspendre l'école" : "Réactiver l'école"}
        >
          {isPending && actionType === 'toggle' ? (
            <Loader2 size={16} className="animate-spin" />
          ) : status === 'active' ? (
            <ShieldOff size={16} />
          ) : (
            <CheckCircle size={16} />
          )}
        </button>
      </div>

      {isOverrideOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 text-left"
          onClick={() => setIsOverrideOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Dérogation &amp; Tarif fondateur
                </h3>
                {schoolName && <p className="text-xs text-slate-500">{schoolName}</p>}
              </div>
              <button
                type="button"
                onClick={() => setIsOverrideOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveOverrides} className="space-y-4 text-sm">
              <label className="flex items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={testSchoolFlag}
                  onChange={(e) => setTestSchoolFlag(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <div>
                  <span className="font-bold text-slate-900 block text-xs">
                    École de test / pilote (accès gratuit préservé)
                  </span>
                  <span className="text-[11px] text-slate-600">
                    Conserve l&apos;accès complet sans expiration ni facturation.
                  </span>
                </div>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Dérogation limite d&apos;élèves (laisser vide = limite du plan)
                </label>
                <input
                  type="number"
                  min={1}
                  value={limitOverrideInput}
                  onChange={(e) => setLimitOverrideInput(e.target.value)}
                  placeholder="Ex: 600"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Remise tarif fondateur (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder="Ex: 30"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Durée remise (jours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={discountDaysInput}
                    onChange={(e) => setDiscountDaysInput(e.target.value)}
                    placeholder="365"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {founderDiscountExpiresAt && (
                <p className="text-[11px] text-slate-500">
                  Échéance remise actuelle :{' '}
                  {new Date(founderDiscountExpiresAt).toLocaleDateString('fr-FR')}
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Note interne (facultatif)
                </label>
                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Ex: École fondatrice Lomé 2026"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm text-slate-900 outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsOverrideOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 disabled:opacity-50"
                >
                  {isPending && actionType === 'override' ? 'Enregistrement...' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}
