'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock, Sparkles, CheckCircle2, ShieldAlert, LogOut, ArrowRight, RefreshCw } from 'lucide-react'
import { logout } from '@/app/actions/auth'
import { PRO_MAX_STUDENTS, STANDARD_MAX_STUDENTS } from '@/lib/plans'
import { isCapacitorNative } from '@/lib/mobile-file-share'

type Props = {
  schoolName?: string
  daysRemaining?: number
}

export function PaywallOverlay({ schoolName, daysRemaining = 0 }: Props) {
  const router = useRouter()
  const [isNativeApp, setIsNativeApp] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const isTrialFinished = daysRemaining <= 0

  useEffect(() => {
    setIsNativeApp(isCapacitorNative())
  }, [])

  if (isNativeApp) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-300">
        <div className="w-full max-w-xl bg-[var(--color-surface-container-lowest)] rounded-3xl border border-slate-200 shadow-xl p-6 sm:p-9 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
            <ShieldAlert size={32} strokeWidth={2.2} />
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold uppercase tracking-wider">
            <Lock size={12} />
            <span>Compte établissement inactif</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--color-on-surface)] tracking-tight">
            Accès mobile temporairement indisponible
          </h2>
          <p className="text-sm text-[var(--color-on-surface-variant)] leading-relaxed">
            L&apos;accès mobile pour {schoolName ? <strong>{schoolName}</strong> : 'votre établissement'} nécessite un compte établissement actif. Toutes vos données scolaires (élèves, notes, présences et comptabilité) sont intégralement conservées.
          </p>
          <p className="text-xs text-[var(--color-on-surface-variant)] leading-relaxed">
            Rapprochez-vous de l&apos;administration de votre établissement ou actualisez cette page une fois le compte activé.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setIsRefreshing(true)
                router.refresh()
                window.setTimeout(() => setIsRefreshing(false), 1200)
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors cursor-pointer"
            >
              <RefreshCw size={16} className={isRefreshing ? 'animate-spin' : ''} />
              <span>Actualiser mon accès</span>
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-outline-variant)] text-[var(--color-on-surface-variant)] font-semibold text-sm transition-colors cursor-pointer"
            >
              <LogOut size={16} />
              <span>Se déconnecter</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-300">
      <div className="w-full max-w-3xl bg-[var(--color-surface-container-lowest)] rounded-3xl border border-red-200/80 shadow-2xl p-6 sm:p-10 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-red-500/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl -ml-20 -mb-20 pointer-events-none" />

        <div className="relative z-10 text-center max-w-xl mx-auto mb-8">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-red-50 border border-red-200 flex items-center justify-center text-red-600 shadow-inner mb-6">
            <ShieldAlert size={38} strokeWidth={2.2} />
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold uppercase tracking-wider mb-3">
            <Lock size={13} />
            <span>Accès suspendu • Abonnement requis</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--color-on-surface)] tracking-tight mb-3">
            {isTrialFinished
              ? "Votre période d'essai gratuit est terminée"
              : 'Abonnement expiré'}
          </h2>

          <p className="text-sm sm:text-base text-[var(--color-on-surface-variant)] leading-relaxed">
            {schoolName ? <strong className="text-[var(--color-on-surface)]">{schoolName}</strong> : 'Votre établissement'} doit
            souscrire à un abonnement afin de poursuivre correctement l&apos;utilisation de la plateforme (élèves, notes, bulletins, caisse et rapports).
          </p>

          <div className="mt-4 p-3 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-900 font-medium">
            <strong>Vos données sont protégées :</strong> Tous vos élèves, inscriptions et notes déjà saisis restent sauvegardés et seront immédiatement réactivés dès votre paiement.
          </div>
        </div>

        {/* Aperçu des formules */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-4 mb-8">
          <div className="p-5 rounded-2xl border border-[var(--color-outline-variant)] bg-[var(--color-surface)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-sm text-[var(--color-on-surface)]">Plan Standard</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 font-semibold text-slate-700">
                  Petites écoles
                </span>
              </div>
              <p className="text-xs font-semibold text-[var(--color-on-surface-variant)] mb-3">
                Mensuel ou Annuel (2 mois offerts)
              </p>
              <ul className="space-y-2 text-xs text-[var(--color-on-surface-variant)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                  <span>Jusqu&apos;à <strong>{STANDARD_MAX_STUDENTS} élèves</strong></span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                  <span>Notes, bulletins, devoirs, présences &amp; reçus auto</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                  <span>Portail Parents, Push, RH/Paie &amp; analytics</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="p-5 rounded-2xl border-2 border-emerald-500/70 bg-emerald-50/40 flex flex-col justify-between relative overflow-hidden">
            <div className="absolute top-2 right-2 text-[10px] font-bold uppercase tracking-wider bg-emerald-600 text-white px-2 py-0.5 rounded-full">
              Recommandé
            </div>
            <div>
              <div className="flex items-center gap-1.5 mb-2">
                <Sparkles size={14} className="text-amber-500" />
                <span className="font-bold text-sm text-[var(--color-on-surface)]">Plan Pro</span>
              </div>
              <p className="text-xs font-semibold text-emerald-700 mb-3">
                Mensuel ou Annuel (2 mois offerts)
              </p>
              <ul className="space-y-2 text-xs text-[var(--color-on-surface-variant)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>Jusqu&apos;à <strong>{PRO_MAX_STUDENTS} élèves</strong></span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>Génération automatique des <strong>cartes scolaires</strong></span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                  <span>Multi-campus, formation équipe &amp; support WhatsApp</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/admin/abonnement"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg hover:shadow-emerald-600/20 hover:-translate-y-0.5 transition-all"
          >
            <span>Voir les tarifs &amp; Réactiver mon accès</span>
            <ArrowRight size={18} />
          </Link>

          <button
            onClick={() => logout()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-[var(--color-surface)] border border-[var(--color-outline-variant)] hover:bg-[var(--color-surface-container-highest)] text-[var(--color-on-surface-variant)] font-semibold text-sm transition-colors"
          >
            <LogOut size={16} />
            <span>Se déconnecter</span>
          </button>
        </div>
      </div>
    </div>
  )
}
