'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { isCapacitorNative } from '@/lib/mobile-file-share'

type Props = {
  variant: 'warning' | 'grace' | 'readonly' | 'expired' | null
  message: string
  ctaLabel: string
  daysRemaining?: number
}

export function SubscriptionTopBanner({
  variant,
  message,
  ctaLabel,
  daysRemaining = 0,
}: Props) {
  const [isNativeApp, setIsNativeApp] = useState(false)

  useEffect(() => {
    setIsNativeApp(isCapacitorNative())
  }, [])

  // Sur l'application Android (modèle compagnon conforme Google Play), utiliser une formulation neutre sans incitation d'achat in-app
  const displayMessage = isNativeApp
    ? daysRemaining > 0
      ? `Information compte établissement : échéance dans ${daysRemaining} jour${daysRemaining > 1 ? 's' : ''}.`
      : 'Information compte établissement : accès arrivé à échéance (consultation en lecture seule ou en attente de mise à jour par votre direction).'
    : message

  const displayCta = isNativeApp ? 'Statut du compte' : ctaLabel

  return (
    <div
      className={`px-4 py-3 flex items-center justify-between shadow-sm z-50 text-white ${
        variant === 'grace' ? 'bg-amber-600' : 'bg-[#d93025]'
      }`}
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        <AlertTriangle className="w-5 h-5 flex-shrink-0" />
        <span>{displayMessage}</span>
      </div>
      <Link
        href="/admin/abonnement"
        className={`text-xs font-bold bg-white px-3 py-1.5 rounded transition-colors whitespace-nowrap ml-4 shadow-xs ${
          variant === 'grace'
            ? 'text-amber-700 hover:bg-amber-50'
            : 'text-[#d93025] hover:bg-red-50'
        }`}
      >
        {displayCta}
      </Link>
    </div>
  )
}
