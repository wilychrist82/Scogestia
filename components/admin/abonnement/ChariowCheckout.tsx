'use client'

import { useState } from 'react'
import { parsePhoneNumberFromString } from 'libphonenumber-js'
import { Calendar, Clock, Loader2, Lock, Sparkles, X } from 'lucide-react'
import {
  PLAN_DEFINITIONS,
  type PlanPriceRow,
  type PlanTransitionPreview,
  resolveEffectivePrice,
} from '@/lib/plans'

type Props = {
  priceRow: PlanPriceRow
  transition: PlanTransitionPreview
  founderDiscountPercent?: number | null
  founderDiscountExpiresAt?: string | null
  onClose: () => void
}

export function ChariowCheckout({
  priceRow,
  transition,
  founderDiscountPercent,
  founderDiscountExpiresAt,
  onClose,
}: Props) {
  const [phone, setPhone] = useState('')
  const [country, setCountry] = useState('TG')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const planDef = PLAN_DEFINITIONS[priceRow.plan]
  const periodLabel = priceRow.periode === 'yearly' ? 'Annuel' : 'Mensuel'
  const durationLabel = priceRow.duree_en_mois >= 12 ? `${priceRow.duree_en_mois} mois (1 an)` : `${priceRow.duree_en_mois} mois`

  const pricing = resolveEffectivePrice(
    priceRow.prix,
    founderDiscountPercent,
    founderDiscountExpiresAt,
  )

  const nextExpirationFormatted = transition.nextPeriodEnd.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const startsAtFormatted = transition.effectiveStartsAt.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    const parsed = parsePhoneNumberFromString(phone, country as any)
    if (!parsed || !parsed.isValid()) {
      setError('Numéro de téléphone invalide pour le pays sélectionné.')
      setIsLoading(false)
      return
    }

    try {
      // Envoyer uniquement l'identifiant du produit (`plan_price_id`), jamais un montant :
      // le serveur relit le tarif dans `plans_prices`.
      const res = await fetch('/api/chariow/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan_price_id: priceRow.id,
          phone: parsed.number,
          phoneCountry: country,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || "Erreur lors de l'initialisation du paiement.")
      }

      if (data.checkout_url) {
        window.location.href = data.checkout_url
      } else {
        throw new Error('URL de paiement introuvable dans la réponse.')
      }
    } catch (err: any) {
      console.error(err)
      setError(err.message)
      setIsLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-[var(--color-surface)] w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 border border-[var(--color-outline-variant)]">
        {/* Header */}
        <div className="p-5 bg-[var(--color-surface-container-lowest)] border-b border-[var(--color-outline-variant)] flex justify-between items-start">
          <div>
            <h3 className="font-bold text-lg text-[var(--color-on-surface)]">
              Résumé &amp; Paiement sécurisé
            </h3>
            <p className="text-xs text-[var(--color-on-surface-variant)] mt-0.5">
              {planDef.name} · Période {periodLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-black/5 rounded-full text-[var(--color-on-surface-variant)] transition-colors"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Amount Summary */}
        <div className="bg-[var(--color-primary)] text-white p-5 flex flex-col items-center justify-center">
          <span className="text-[11px] opacity-85 uppercase tracking-wider font-semibold mb-1">
            Montant à payer
          </span>
          <div className="flex items-baseline gap-2">
            {pricing.hasDiscount && (
              <span className="text-base line-through opacity-70 tabular-nums">
                {priceRow.prix.toLocaleString('fr-FR')}
              </span>
            )}
            <span className="text-3xl sm:text-4xl font-black tabular-nums">
              {pricing.finalPrice.toLocaleString('fr-FR')}
            </span>
            <span className="font-semibold">FCFA</span>
          </div>
          {pricing.hasDiscount && (
            <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold">
              <Sparkles className="w-3 h-3" />
              Tarif fondateur (-{pricing.discountPercent}%)
            </span>
          )}
        </div>

        {/* Récapitulatif structuré avant paiement */}
        <div className="px-6 pt-5">
          <div className="rounded-xl border border-[var(--color-outline-variant)] bg-[var(--color-surface-container-lowest)] p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-on-surface-variant)]">Formule</span>
              <span className="font-bold text-[var(--color-on-surface)]">
                {planDef.name} ({priceRow.limite_eleves} élèves max)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[var(--color-on-surface-variant)]">Période</span>
              <span className="font-bold text-[var(--color-on-surface)]">{periodLabel}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[var(--color-on-surface-variant)]">
                <Clock className="w-3.5 h-3.5" />
                Durée ajoutée
              </span>
              <span className="font-bold text-[var(--color-on-surface)]">+{durationLabel}</span>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-[var(--color-outline-variant)]">
              <span className="flex items-center gap-1 text-[var(--color-on-surface-variant)]">
                <Calendar className="w-3.5 h-3.5" />
                Nouvelle expiration
              </span>
              <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                {nextExpirationFormatted}
              </span>
            </div>
          </div>

          {transition.effectiveMode === 'next_period_end' && (
            <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900 font-medium leading-snug">
              Votre Plan Pro actuel reste actif jusqu&apos;au <strong>{startsAtFormatted}</strong>.
              Le Plan Standard prendra automatiquement effet à cette échéance jusqu&apos;au{' '}
              <strong>{nextExpirationFormatted}</strong>.
            </div>
          )}
        </div>

        {/* Form */}
        <form onSubmit={handleCheckout} className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-[var(--color-status-retard-bg)] text-[var(--color-status-retard-text)] rounded-lg text-xs font-medium border border-rose-200">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-semibold text-[var(--color-on-surface)]">
              Numéro Mobile Money (ou Carte)
            </label>
            <div className="flex gap-2">
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-32 h-11 px-2 border border-[var(--color-outline-variant)] rounded-lg bg-[var(--color-surface)] text-[var(--color-on-surface)] focus:border-[var(--color-primary)] outline-none font-medium text-sm"
              >
                <option value="TG">🇹🇬 +228</option>
                <option value="CI">🇨🇮 +225</option>
                <option value="SN">🇸🇳 +221</option>
                <option value="BJ">🇧🇯 +229</option>
                <option value="ML">🇲🇱 +223</option>
                <option value="BF">🇧🇫 +226</option>
                <option value="CM">🇨🇲 +237</option>
                <option value="FR">🇫🇷 +33</option>
              </select>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Numéro sans indicatif"
                className="flex-1 h-11 px-3.5 border border-[var(--color-outline-variant)] rounded-lg bg-[var(--color-surface)] text-[var(--color-on-surface)] focus:border-[var(--color-primary)] outline-none text-sm"
                required
              />
            </div>
            <p className="text-[11px] text-[var(--color-on-surface-variant)]">
              La licence est activée automatiquement après confirmation du paiement par Chariow.
            </p>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 flex items-center justify-center gap-2 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-500 transition-colors disabled:opacity-50 cursor-pointer shadow-md"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Génération du lien...
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                Payer {pricing.finalPrice.toLocaleString('fr-FR')} FCFA
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
