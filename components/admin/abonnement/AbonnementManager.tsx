'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChariowCheckout } from './ChariowCheckout'
import { AlertCircle, CheckCircle2, MessageCircle, PackageX, RefreshCw, ShieldCheck, Smartphone, Sparkles } from 'lucide-react'
import { isCapacitorNative } from '@/lib/mobile-file-share'
import {
  type BillingPeriod,
  buildPremiumWhatsAppUrl,
  type CanonicalPlanKey,
  evaluatePlanTransition,
  PLAN_DEFINITIONS,
  type PlanPriceRow,
  type PlanTransitionPreview,
  resolveEffectivePrice,
} from '@/lib/plans'
import type { PlanTierKey } from '@/lib/subscription'

type Props = {
  plansPrices: PlanPriceRow[]
  whatsappNumber: string
  schoolName?: string | null
  currentPlanTier?: PlanTierKey
  currentStatus?: 'active' | 'trial' | 'grace' | 'expired'
  currentBillingPeriod?: BillingPeriod
  currentPeriodEnd?: string | null
  currentStudentsCount?: number
  founderDiscountPercent?: number | null
  founderDiscountExpiresAt?: string | null
}

export function AbonnementManager({
  plansPrices,
  whatsappNumber,
  schoolName,
  currentPlanTier = 'trial',
  currentStatus = 'trial',
  currentBillingPeriod = 'monthly',
  currentPeriodEnd = null,
  currentStudentsCount = 0,
  founderDiscountPercent = null,
  founderDiscountExpiresAt = null,
}: Props) {
  const router = useRouter()
  const [period, setPeriod] = useState<BillingPeriod>('monthly')
  const [checkoutTarget, setCheckoutTarget] = useState<{
    priceRow: PlanPriceRow
    transition: PlanTransitionPreview
  } | null>(null)
  const [isNativeApp, setIsNativeApp] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)

  useEffect(() => {
    setIsNativeApp(isCapacitorNative())
  }, [])

  // Mode compagnon mobile conforme aux règles Google Play pour les SaaS B2B multi-utilisateurs :
  // aucun formulaire d'achat numérique ni lien de vente externe n'est affiché dans l'application Android.
  if (isNativeApp) {
    return (
      <div className="max-w-2xl mx-auto bg-[var(--color-surface-container-lowest)] rounded-2xl border border-[var(--color-outline-variant)] p-6 sm:p-8 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
            <Smartphone className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Application Compagnon Établissement</span>
            </div>
            <h3 className="text-lg font-bold text-[var(--color-on-surface)]">
              Accès mobile rattaché à {schoolName || 'votre établissement'}
            </h3>
            <p className="text-sm text-[var(--color-on-surface-variant)] leading-relaxed">
              L&apos;application mobile Scogestia permet aux directeurs, enseignants, comptables et parents d&apos;accéder au compte de leur établissement scolaire. Aucune facturation ni souscription n&apos;est effectuée depuis l&apos;application mobile.
            </p>
            <p className="text-xs text-[var(--color-on-surface-variant)] leading-relaxed pt-1">
              Si l&apos;administration de votre établissement vient de mettre à jour son compte, appuyez ci-dessous pour synchroniser immédiatement vos accès.
            </p>
            <div className="pt-3">
              <button
                type="button"
                onClick={() => {
                  setIsRefreshing(true)
                  router.refresh()
                  window.setTimeout(() => setIsRefreshing(false), 1200)
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors shadow-xs cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Actualiser le statut du compte</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const stdMonthly = plansPrices.find((p) => p.id === 'standard_monthly' || (p.plan === 'standard' && p.periode === 'monthly'))
  const stdYearly = plansPrices.find((p) => p.id === 'standard_yearly' || (p.plan === 'standard' && p.periode === 'yearly'))
  const proMonthly = plansPrices.find((p) => p.id === 'pro_monthly' || (p.plan === 'pro' && p.periode === 'monthly'))
  const proYearly = plansPrices.find((p) => p.id === 'pro_yearly' || (p.plan === 'pro' && p.periode === 'yearly'))

  const selectedStd = period === 'yearly' ? stdYearly : stdMonthly
  const selectedPro = period === 'yearly' ? proYearly : proMonthly

  if (!stdMonthly && !proMonthly) {
    return (
      <div className="bg-[var(--color-surface-container-lowest)] p-8 rounded-2xl border border-[var(--color-outline-variant)] text-center shadow-sm">
        <PackageX className="w-10 h-10 text-[var(--color-on-surface-variant)] mb-2 mx-auto" />
        <p className="text-sm font-semibold text-[var(--color-on-surface)]">
          Grille tarifaire indisponible dans la base de données.
        </p>
        <p className="text-xs text-[var(--color-on-surface-variant)] mt-1">
          Assurez-vous que la table <code>plans_prices</code> est bien initialisée dans Supabase (migration 0053).
        </p>
      </div>
    )
  }

  const normalizedCurrentPlan: CanonicalPlanKey =
    currentPlanTier === 'premium' ? 'premium' : currentPlanTier === 'pro' ? 'pro' : 'standard'

  const isActivePaid = currentStatus === 'active'
  const isStandardCurrent = isActivePaid && currentPlanTier === 'standard'
  const isProCurrent = isActivePaid && currentPlanTier === 'pro'
  const isPremiumCurrent = isActivePaid && currentPlanTier === 'premium'

  const stdPricing = selectedStd
    ? resolveEffectivePrice(selectedStd.prix, founderDiscountPercent, founderDiscountExpiresAt)
    : null
  const proPricing = selectedPro
    ? resolveEffectivePrice(selectedPro.prix, founderDiscountPercent, founderDiscountExpiresAt)
    : null

  const stdAnnualReference = stdMonthly ? stdMonthly.prix * 12 : 0
  const stdAnnualSavings = stdMonthly && stdYearly ? Math.max(0, stdAnnualReference - stdYearly.prix) : 0
  const proAnnualReference = proMonthly ? proMonthly.prix * 12 : 0
  const proAnnualSavings = proMonthly && proYearly ? Math.max(0, proAnnualReference - proYearly.prix) : 0

  const stdTransition = selectedStd
    ? evaluatePlanTransition({
        targetPrice: selectedStd,
        currentPlanKey: normalizedCurrentPlan,
        currentStatus,
        currentPeriodEnd,
        currentStudentsCount,
      })
    : null

  const proTransition = selectedPro
    ? evaluatePlanTransition({
        targetPrice: selectedPro,
        currentPlanKey: normalizedCurrentPlan,
        currentStatus,
        currentPeriodEnd,
        currentStudentsCount,
      })
    : null

  const getCtaLabel = (targetPlan: 'standard' | 'pro', isCurrent: boolean) => {
    if (isCurrent) {
      return period === 'yearly' || currentBillingPeriod === 'yearly'
        ? 'Renouveler 12 mois'
        : 'Prolonger'
    }
    if (isActivePaid && targetPlan === 'pro' && normalizedCurrentPlan === 'standard') {
      return 'Passer au Plan Pro'
    }
    if (isActivePaid && targetPlan === 'standard' && normalizedCurrentPlan === 'pro') {
      return "Passer au Standard (à l'échéance)"
    }
    return targetPlan === 'pro' ? "S'abonner au Plan Pro" : "S'abonner au Plan Standard"
  }

  const premiumWhatsAppUrl = buildPremiumWhatsAppUrl(whatsappNumber, schoolName)

  return (
    <>
      {/* ── Sélecteur segmenté Mensuel / Annuel ── */}
      <div className="flex flex-col items-center justify-center mb-8">
        <div
          role="tablist"
          aria-label="Fréquence de facturation"
          className="inline-flex items-center rounded-2xl bg-slate-900 p-1.5 border border-slate-700 shadow-md"
        >
          <button
            type="button"
            role="tab"
            aria-selected={period === 'monthly'}
            onClick={() => setPeriod('monthly')}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all cursor-pointer ${
              period === 'monthly'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Mensuel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={period === 'yearly'}
            onClick={() => setPeriod('yearly')}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all flex items-center gap-2 cursor-pointer ${
              period === 'yearly'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <span>Annuel</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-amber-400 text-amber-950">
              2 mois offerts
            </span>
          </button>
        </div>
      </div>

      {/* ── Cartes Sombres des 3 Plans ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto items-stretch">
        {/* ── Carte 1 : Plan Standard ── */}
        {selectedStd && stdPricing && (
          <div
            className={`bg-slate-900 rounded-3xl shadow-2xl border p-7 flex flex-col relative overflow-hidden ${
              isStandardCurrent ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-slate-700'
            }`}
          >
            {isStandardCurrent && (
              <div className="absolute top-0 right-0 text-xs font-bold px-3.5 py-1 rounded-bl-xl uppercase tracking-wider bg-emerald-500 text-white">
                Plan actuel
              </div>
            )}

            <div className="mb-6 relative z-10">
              <h3 className="text-2xl font-bold text-white mb-1.5">Plan Standard</h3>
              <p className="text-slate-400 text-sm">{PLAN_DEFINITIONS.standard.tagline}</p>
            </div>

            <div className="mb-6 relative z-10 min-h-[84px]">
              {period === 'yearly' && stdAnnualReference > 0 && (
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm text-slate-400 line-through tabular-nums">
                    {stdAnnualReference.toLocaleString('fr-FR')} FCFA
                  </span>
                  {stdAnnualSavings > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      Économisez {stdAnnualSavings.toLocaleString('fr-FR')} FCFA
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-baseline gap-1.5 flex-wrap">
                {stdPricing.hasDiscount && (
                  <span className="text-lg text-slate-400 line-through tabular-nums">
                    {selectedStd.prix.toLocaleString('fr-FR')}
                  </span>
                )}
                <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                  {stdPricing.finalPrice.toLocaleString('fr-FR')} FCFA
                </span>
                <span className="text-slate-400 font-medium text-sm">
                  / {period === 'yearly' ? 'an' : 'mois'}
                </span>
              </div>
            </div>

            <ul className="space-y-3 mb-8 flex-1 relative z-10 text-sm">
              {PLAN_DEFINITIONS.standard.highlights.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-slate-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            {stdTransition && !stdTransition.allowed && (
              <div className="mb-3 rounded-xl bg-rose-500/15 border border-rose-400/30 p-2.5 text-[11px] text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
                <span>{stdTransition.blockedReason}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!stdTransition?.allowed}
              onClick={() => {
                if (selectedStd && stdTransition?.allowed) {
                  setCheckoutTarget({ priceRow: selectedStd, transition: stdTransition })
                }
              }}
              className="w-full py-3.5 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500 transition-colors text-center relative z-10 shadow-md block mt-auto cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {getCtaLabel('standard', isStandardCurrent)}
            </button>
          </div>
        )}

        {/* ── Carte 2 : Plan Pro (Recommandé) ── */}
        {selectedPro && proPricing && (
          <div
            className={`bg-[#004d2e] rounded-3xl shadow-2xl border-2 p-7 flex flex-col relative overflow-hidden ${
              isProCurrent ? 'border-emerald-300 ring-2 ring-emerald-300/60' : 'border-emerald-500'
            }`}
          >
            <div
              className={`absolute top-0 right-0 text-xs font-bold px-3.5 py-1 rounded-bl-xl uppercase tracking-wider z-20 ${
                isProCurrent ? 'bg-emerald-300 text-slate-950' : 'bg-amber-400 text-amber-950'
              }`}
            >
              {isProCurrent ? 'Plan actuel' : 'Recommandé'}
            </div>

            <div className="mb-6 relative z-10">
              <div className="flex items-center gap-1.5 text-emerald-200 text-xs font-bold uppercase tracking-wider mb-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Tout le Standard, plus</span>
              </div>
              <h3 className="text-2xl font-bold text-white mb-1">Plan Pro</h3>
              <p className="text-emerald-100/80 text-sm">Gestion complète, cartes &amp; analytics</p>
            </div>

            <div className="mb-6 relative z-10 min-h-[84px]">
              {period === 'yearly' && proAnnualReference > 0 && (
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm text-emerald-100/70 line-through tabular-nums">
                    {proAnnualReference.toLocaleString('fr-FR')} FCFA
                  </span>
                  {proAnnualSavings > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-amber-200 border border-amber-300/30">
                      Économisez {proAnnualSavings.toLocaleString('fr-FR')} FCFA
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-baseline gap-1.5 flex-wrap">
                {proPricing.hasDiscount && (
                  <span className="text-lg text-emerald-100/70 line-through tabular-nums">
                    {selectedPro.prix.toLocaleString('fr-FR')}
                  </span>
                )}
                <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                  {proPricing.finalPrice.toLocaleString('fr-FR')} FCFA
                </span>
                <span className="text-emerald-100/80 font-medium text-sm">
                  / {period === 'yearly' ? 'an' : 'mois'}
                </span>
              </div>
            </div>

            <ul className="space-y-2.5 mb-8 flex-1 relative z-10 text-xs sm:text-sm">
              {PLAN_DEFINITIONS.pro.highlights.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-emerald-50">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              disabled={!selectedPro || !proTransition?.allowed}
              onClick={() => {
                if (selectedPro && proTransition?.allowed) {
                  setCheckoutTarget({ priceRow: selectedPro, transition: proTransition })
                }
              }}
              className="w-full py-3.5 rounded-xl bg-white font-bold text-[#004d2e] hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-center relative z-10 shadow-lg block mt-auto cursor-pointer"
            >
              {getCtaLabel('pro', isProCurrent)}
            </button>
          </div>
        )}

        {/* ── Carte 3 : Plan Premium (Sur devis) ── */}
        <div
          className={`bg-slate-800 rounded-3xl shadow-2xl border p-7 flex flex-col relative overflow-hidden ${
            isPremiumCurrent ? 'border-blue-400 ring-2 ring-blue-400/50' : 'border-slate-700'
          }`}
        >
          <div
            className={`absolute top-0 right-0 text-xs font-bold px-3.5 py-1 rounded-bl-xl z-20 uppercase tracking-wider ${
              isPremiumCurrent ? 'bg-blue-500 text-white' : 'bg-slate-600 text-white'
            }`}
          >
            {isPremiumCurrent ? 'Plan actuel' : 'Premium'}
          </div>

          <div className="mb-6 relative z-10">
            <h3 className="text-2xl font-bold text-white mb-1.5">Plan Premium</h3>
            <p className="text-slate-400 text-sm">{PLAN_DEFINITIONS.premium.tagline}</p>
          </div>

          <div className="mb-6 relative z-10 min-h-[84px] flex flex-col justify-center">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-300 mb-1">
              Tout le Pro, plus
            </span>
            <span className="text-3xl sm:text-4xl font-extrabold text-white">Sur devis</span>
          </div>

          <ul className="space-y-3 mb-8 flex-1 relative z-10 text-sm">
            {PLAN_DEFINITIONS.premium.highlights.map((feat) => (
              <li key={feat} className="flex items-start gap-2.5 text-slate-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-blue-400" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>

          <a
            href={premiumWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-500 transition-colors text-center relative z-10 shadow-md flex items-center justify-center gap-2 mt-auto cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Demander un devis</span>
          </a>
        </div>
      </div>

      {checkoutTarget && (
        <ChariowCheckout
          priceRow={checkoutTarget.priceRow}
          transition={checkoutTarget.transition}
          founderDiscountPercent={founderDiscountPercent}
          founderDiscountExpiresAt={founderDiscountExpiresAt}
          onClose={() => setCheckoutTarget(null)}
        />
      )}
    </>
  )
}
