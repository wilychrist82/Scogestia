'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, MessageCircle, Sparkles } from 'lucide-react'
import {
  type BillingPeriod,
  buildPremiumWhatsAppUrl,
  DEFAULT_WHATSAPP_QUOTE_NUMBER,
  PLAN_DEFINITIONS,
  type PlanPriceRow,
} from '@/lib/plans'

export function PricingSection() {
  const [period, setPeriod] = useState<BillingPeriod>('monthly')
  const [plansPrices, setPlansPrices] = useState<PlanPriceRow[]>([])
  const [whatsappNumber, setWhatsappNumber] = useState<string>(DEFAULT_WHATSAPP_QUOTE_NUMBER)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/api/plans', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return
        if (Array.isArray(data.plansPrices)) setPlansPrices(data.plansPrices)
        if (typeof data.whatsappNumber === 'string' && data.whatsappNumber) {
          setWhatsappNumber(data.whatsappNumber)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  const stdMonthly = plansPrices.find(
    (p) => p.id === 'standard_monthly' || (p.plan === 'standard' && p.periode === 'monthly'),
  )
  const stdYearly = plansPrices.find(
    (p) => p.id === 'standard_yearly' || (p.plan === 'standard' && p.periode === 'yearly'),
  )
  const proMonthly = plansPrices.find(
    (p) => p.id === 'pro_monthly' || (p.plan === 'pro' && p.periode === 'monthly'),
  )
  const proYearly = plansPrices.find(
    (p) => p.id === 'pro_yearly' || (p.plan === 'pro' && p.periode === 'yearly'),
  )

  const selectedStd = period === 'yearly' ? stdYearly : stdMonthly
  const selectedPro = period === 'yearly' ? proYearly : proMonthly

  const stdAnnualReference = stdMonthly ? stdMonthly.prix * 12 : 0
  const stdAnnualSavings =
    stdMonthly && stdYearly ? Math.max(0, stdAnnualReference - stdYearly.prix) : 0
  const proAnnualReference = proMonthly ? proMonthly.prix * 12 : 0
  const proAnnualSavings =
    proMonthly && proYearly ? Math.max(0, proAnnualReference - proYearly.prix) : 0

  return (
    <section id="tarifs" className="py-24 bg-slate-50 relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-emerald-100/40 rounded-full blur-[120px] -z-10 pointer-events-none" />

      <div className="container mx-auto px-4 max-w-6xl relative z-10">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center px-4 py-1.5 mb-5 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 font-semibold text-sm tracking-wide uppercase shadow-sm">
            Tarification
          </div>
          <h2 className="text-4xl md:text-5xl font-bold text-slate-900 mb-4 tracking-tight">
            Des tarifs simples,{' '}
            <span className="font-serif italic font-normal text-[1.12em] text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-emerald-400">
              sans surprise
            </span>
          </h2>
          <p className="text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Commencez gratuitement pendant 14 jours, puis choisissez la formule adaptée à votre établissement.
          </p>
        </div>

        {/* ── Sélecteur segmenté Mensuel / Annuel (identique au dashboard /admin/abonnement) ── */}
        <div className="flex flex-col items-center justify-center mb-10">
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

        {/* ── Cartes Sombres des 3 Plans (identiques au dashboard /admin/abonnement) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto items-stretch">
          {/* ── Carte 1 : Plan Standard ── */}
          <div className="bg-slate-900 rounded-3xl shadow-2xl border border-slate-700 p-7 flex flex-col relative overflow-hidden">
            <div className="mb-6 relative z-10">
              <h3 className="text-2xl font-bold text-white mb-1.5">Plan Standard</h3>
              <p className="text-slate-400 text-sm">{PLAN_DEFINITIONS.standard.tagline}</p>
            </div>

            <div className="mb-6 relative z-10 min-h-[84px]">
              {period === 'yearly' && stdAnnualReference > 0 && (
                <div className="flex items-center gap-2 mb-1 flex-wrap">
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
                <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                  {selectedStd
                    ? `${selectedStd.prix.toLocaleString('fr-FR')} FCFA`
                    : loaded
                      ? '— FCFA'
                      : '...'}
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

            <Link
              href="/inscription-ecole"
              className="w-full py-3.5 rounded-xl bg-emerald-600 font-bold text-white hover:bg-emerald-500 transition-colors text-center relative z-10 shadow-md block mt-auto cursor-pointer"
            >
              S&apos;abonner au Plan Standard
            </Link>
          </div>

          {/* ── Carte 2 : Plan Pro (Recommandé) ── */}
          <div className="bg-[#004d2e] rounded-3xl shadow-2xl border-2 border-emerald-500 p-7 flex flex-col relative overflow-hidden">
            <div className="absolute top-0 right-0 text-xs font-bold px-3.5 py-1 rounded-bl-xl uppercase tracking-wider z-20 bg-amber-400 text-amber-950">
              Recommandé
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
                <div className="flex items-center gap-2 mb-1 flex-wrap">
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
                <span className="text-3xl sm:text-4xl font-extrabold text-white tabular-nums">
                  {selectedPro
                    ? `${selectedPro.prix.toLocaleString('fr-FR')} FCFA`
                    : loaded
                      ? '— FCFA'
                      : '...'}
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

            <Link
              href="/inscription-ecole"
              className="w-full py-3.5 rounded-xl bg-white font-bold text-[#004d2e] hover:bg-emerald-50 transition-colors text-center relative z-10 shadow-lg block mt-auto cursor-pointer"
            >
              S&apos;abonner au Plan Pro
            </Link>
          </div>

          {/* ── Carte 3 : Plan Premium (Sur devis) ── */}
          <div className="bg-slate-800 rounded-3xl shadow-2xl border border-slate-700 p-7 flex flex-col relative overflow-hidden">
            <div className="absolute top-0 right-0 text-xs font-bold px-3.5 py-1 rounded-bl-xl z-20 uppercase tracking-wider bg-slate-600 text-white">
              Premium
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
              href={buildPremiumWhatsAppUrl(whatsappNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 rounded-xl bg-blue-600 font-bold text-white hover:bg-blue-500 transition-colors text-center relative z-10 shadow-md flex items-center justify-center gap-2 mt-auto cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Demander un devis</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
