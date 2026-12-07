'use client'

import Link from 'next/link'
import { ArrowRight, CheckCircle2, Lock, Sparkles } from 'lucide-react'
import { PRO_FEATURE_LABELS, type PlanFeatureKey } from '@/lib/plans'

type Props = {
  feature: PlanFeatureKey
  currentPlanLabel?: string
  showUpgradeCta?: boolean
}

export function PlanFeatureLockedScreen({
  feature,
  currentPlanLabel = 'Plan Standard',
  showUpgradeCta = true,
}: Props) {
  const meta = PRO_FEATURE_LABELS[feature] ?? {
    title: 'Fonctionnalité réservée au Plan Pro',
    description:
      'Ce module fait partie des fonctionnalités avancées incluses dans les formules Pro et Premium de Scogestia.',
  }

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-xl rounded-3xl border border-amber-200/70 bg-[var(--color-surface-container-lowest)] p-6 sm:p-10 shadow-xl text-center relative overflow-hidden">
        <div className="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 shadow-inner">
            <Lock size={28} strokeWidth={2.2} />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800 mb-3">
            <Sparkles size={12} />
            <span>Module Plan Pro · Recommandé</span>
          </div>

          <h2 className="text-2xl font-extrabold text-[var(--color-on-surface)] tracking-tight mb-2">
            {meta.title}
          </h2>

          <p className="text-sm text-[var(--color-on-surface-variant)] leading-relaxed mb-5">
            {meta.description}
          </p>

          <div className="rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface)] p-4 text-left mb-6 space-y-2 text-xs text-[var(--color-on-surface-variant)]">
            <p className="font-bold text-[var(--color-on-surface)]">
              Votre formule actuelle : <span className="text-amber-700">{currentPlanLabel}</span>
            </p>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              <span>Jusqu&apos;à 400 élèves et tous les modules Pro débloqués immédiatement après paiement</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
              <span>Cartes scolaires, Devoirs, Communication, Notifications push, RH/Paie, Multi-campus &amp; Analytics</span>
            </div>
          </div>

          {showUpgradeCta ? (
            <Link
              href="/admin/abonnement"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#006039] to-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg hover:from-[#004d2e] hover:to-emerald-700 transition-all"
            >
              <span>Passer au plan Pro</span>
              <ArrowRight size={16} />
            </Link>
          ) : (
            <p className="text-xs font-semibold text-amber-700">
              Veuillez contacter l&apos;administrateur de votre établissement pour passer au Plan Pro.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
