'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { motion, type Variants } from 'framer-motion'
import { CheckCircle2, MessageCircle } from 'lucide-react'
import {
  type BillingPeriod,
  buildPremiumWhatsAppUrl,
  DEFAULT_WHATSAPP_QUOTE_NUMBER,
  PLAN_DEFINITIONS,
  type PlanPriceRow,
} from '@/lib/plans'

const fadeIn: Variants = {
  hidden: { opacity: 0, y: 30 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.25, 0.46, 0.45, 0.94] } },
}

const staggerContainer: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
}

export function PricingSection() {
  const [period, setPeriod] = useState<BillingPeriod>('monthly')
  const [plansPrices, setPlansPrices] = useState<PlanPriceRow[]>([])
  const [whatsappNumber, setWhatsappNumber] = useState<string>(DEFAULT_WHATSAPP_QUOTE_NUMBER)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    fetch('/api/plans')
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

  const stdMonthly = plansPrices.find((p) => p.plan === 'standard' && p.periode === 'monthly')
  const stdYearly = plansPrices.find((p) => p.plan === 'standard' && p.periode === 'yearly')
  const proMonthly = plansPrices.find((p) => p.plan === 'pro' && p.periode === 'monthly')
  const proYearly = plansPrices.find((p) => p.plan === 'pro' && p.periode === 'yearly')

  const selectedStd = period === 'yearly' ? stdYearly : stdMonthly
  const selectedPro = period === 'yearly' ? proYearly : proMonthly

  const stdAnnualRef = stdMonthly ? stdMonthly.prix * 12 : 0
  const stdSavings = stdMonthly && stdYearly ? Math.max(0, stdAnnualRef - stdYearly.prix) : 0
  const proAnnualRef = proMonthly ? proMonthly.prix * 12 : 0
  const proSavings = proMonthly && proYearly ? Math.max(0, proAnnualRef - proYearly.prix) : 0

  return (
    <section id="tarifs" className="py-24 bg-[#fafbfc] relative overflow-hidden">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-emerald-100/40 rounded-full blur-[120px] -z-10 pointer-events-none" />

      <div className="container mx-auto px-4 max-w-6xl relative z-10">
        <motion.div
          className="text-center mb-10"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true }}
          variants={fadeIn}
        >
          <div className="inline-flex items-center justify-center px-4 py-1.5 mb-6 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 font-semibold text-sm tracking-wide uppercase shadow-sm">
            Tarification
          </div>
          <h2 className="text-4xl md:text-5xl font-bold text-slate-900 mb-6 tracking-tight">
            Des tarifs simples,{' '}
            <span className="font-serif italic font-normal text-[1.12em] text-transparent bg-clip-text bg-gradient-to-r from-emerald-600 to-emerald-400">
              sans surprise
            </span>
          </h2>
          <p className="text-lg text-slate-600 max-w-2xl mx-auto leading-relaxed">
            Commencez gratuitement pendant 14 jours, puis choisissez la formule adaptée à votre établissement.
          </p>
        </motion.div>

        {/* Sélecteur Mensuel / Annuel */}
        <div className="flex justify-center mb-12">
          <div
            role="tablist"
            aria-label="Période de facturation"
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

        <motion.div
          className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-6xl mx-auto items-stretch"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: '-100px' }}
          variants={staggerContainer}
        >
          {/* Plan Standard */}
          <motion.div
            variants={fadeIn}
            className="bg-slate-900 rounded-3xl shadow-[0_20px_40px_rgba(0,0,0,0.2)] border border-slate-700 p-8 flex flex-col relative overflow-hidden z-10"
          >
            <div className="mb-6 relative z-10 mt-2">
              <h3 className="text-2xl font-bold text-white mb-2">Plan Standard</h3>
              <p className="text-slate-400">{PLAN_DEFINITIONS.standard.tagline}</p>
            </div>
            <div className="mb-6 relative z-10 min-h-[82px]">
              {period === 'yearly' && stdAnnualRef > 0 && (
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm text-slate-400 line-through">
                    {stdAnnualRef.toLocaleString('fr-FR')} FCFA
                  </span>
                  {stdSavings > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                      Économisez {stdSavings.toLocaleString('fr-FR')} FCFA
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-extrabold text-white tracking-tight tabular-nums">
                  {selectedStd ? selectedStd.prix.toLocaleString('fr-FR') : loaded ? '—' : '...'}
                </span>
                <span className="text-lg font-bold text-white">FCFA</span>
                <span className="text-slate-400 font-medium">
                  / {period === 'yearly' ? 'an' : 'mois'}
                </span>
              </div>
            </div>
            <ul className="space-y-3.5 mb-8 flex-1 relative z-10 text-sm">
              {PLAN_DEFINITIONS.standard.highlights.map((feat) => (
                <li key={feat} className="flex items-start gap-3 text-slate-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-400" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/inscription-ecole"
              className="w-full py-4 rounded-2xl bg-emerald-600 font-bold text-white hover:bg-emerald-500 transition-colors text-center relative z-10 shadow-md block mt-auto"
            >
              S&apos;abonner au Plan Standard
            </Link>
          </motion.div>

          {/* Plan Pro */}
          <motion.div
            variants={fadeIn}
            className="bg-[#006039] rounded-3xl shadow-[0_20px_40px_rgba(0,0,0,0.25)] p-8 flex flex-col relative overflow-hidden z-20"
          >
            <div className="absolute top-0 right-0 bg-emerald-100 text-[#006039] text-xs font-bold px-3 py-1 rounded-bl-lg uppercase tracking-wider z-20">
              Recommandé
            </div>
            <div className="mb-6 relative z-10 mt-2">
              <h3 className="text-2xl font-bold text-white mb-2">Plan Pro</h3>
              <p className="text-emerald-100/80">{PLAN_DEFINITIONS.pro.tagline}</p>
            </div>
            <div className="mb-6 relative z-10 min-h-[82px]">
              {period === 'yearly' && proAnnualRef > 0 && (
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm text-emerald-100/70 line-through">
                    {proAnnualRef.toLocaleString('fr-FR')} FCFA
                  </span>
                  {proSavings > 0 && (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-amber-200">
                      Économisez {proSavings.toLocaleString('fr-FR')} FCFA
                    </span>
                  )}
                </div>
              )}
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-extrabold text-white tracking-tight tabular-nums">
                  {selectedPro ? selectedPro.prix.toLocaleString('fr-FR') : loaded ? '—' : '...'}
                </span>
                <span className="text-lg font-bold text-white">FCFA</span>
                <span className="text-emerald-200/80 font-medium">
                  / {period === 'yearly' ? 'an' : 'mois'}
                </span>
              </div>
            </div>
            <ul className="space-y-3 mb-8 flex-1 relative z-10 text-xs sm:text-sm">
              {PLAN_DEFINITIONS.pro.highlights.map((feat) => (
                <li key={feat} className="flex items-start gap-3 text-emerald-50">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/inscription-ecole"
              className="w-full py-4 rounded-2xl bg-white font-bold text-[#006039] hover:bg-slate-50 transition-colors text-center relative z-10 shadow-lg block mt-auto"
            >
              S&apos;abonner au Plan Pro
            </Link>
          </motion.div>

          {/* Plan Premium */}
          <motion.div
            variants={fadeIn}
            className="bg-slate-800 rounded-3xl shadow-[0_8px_30px_rgb(0,0,0,0.15)] border border-slate-700 p-8 flex flex-col relative overflow-hidden transition-all z-10"
          >
            <div className="absolute top-0 right-0 bg-slate-600 text-white text-xs font-bold px-4 py-1.5 rounded-bl-xl z-20 uppercase tracking-wider shadow-sm">
              Premium
            </div>
            <div className="mb-6 mt-2 relative z-10">
              <h3 className="text-2xl font-bold text-white mb-2">Plan Premium</h3>
              <p className="text-slate-400">{PLAN_DEFINITIONS.premium.tagline}</p>
            </div>
            <div className="mb-6 relative z-10 min-h-[82px] flex flex-col justify-center">
              <span className="text-xs font-bold uppercase tracking-wider text-blue-300 mb-1">
                Tout le Pro, plus :
              </span>
              <span className="text-4xl font-extrabold text-white tracking-tight">Sur devis</span>
            </div>
            <ul className="space-y-3.5 mb-8 flex-1 relative z-10 text-sm">
              {PLAN_DEFINITIONS.premium.highlights.map((feat) => (
                <li key={feat} className="flex items-start gap-3 text-slate-300">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-blue-400" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
            <a
              href={buildPremiumWhatsAppUrl(whatsappNumber)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-4 rounded-2xl bg-blue-600 font-bold text-white hover:bg-blue-500 transition-colors text-center relative z-10 shadow-lg flex items-center justify-center gap-2 mt-auto"
            >
              <MessageCircle className="w-5 h-5" />
              <span>Demander un devis</span>
            </a>
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}
