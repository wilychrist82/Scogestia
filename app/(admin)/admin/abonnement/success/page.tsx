'use client'

import { Suspense, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2, CheckCircle2, Clock, AlertTriangle } from 'lucide-react'
import { resolveChariowReturnSaleId } from '@/lib/chariow/api'

function AbonnementSuccessContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const saleId = resolveChariowReturnSaleId(searchParams)

  const [status, setStatus] = useState<'verifying' | 'success' | 'failed' | 'pending' | 'external_return'>('verifying')
  const [attempts, setAttempts] = useState(0)

  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let redirectTimer: ReturnType<typeof setTimeout> | undefined

    const verifyPayment = async () => {
      try {
        const res = await fetch('/api/chariow/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sale_id: saleId || '' })
        })
        
        const data = await res.json()
        if (!active) return

        if (res.status === 401) {
          setStatus('external_return')
          return
        }

        if (data.status === 'succeeded') {
          setStatus('success')
          router.refresh()
          redirectTimer = setTimeout(() => {
            router.push('/admin/abonnement')
            router.refresh()
          }, 2200)
        } else if (!saleId && res.status >= 400) {
          setStatus('failed')
        } else {
          // Si c'est toujours en pending, on retry max 10 fois (toutes les 3s)
          if (attempts < 10) {
            timer = setTimeout(() => {
              setAttempts(prev => prev + 1)
            }, 3000)
          } else {
            setStatus('pending') // Lent
          }
        }
      } catch (error) {
        console.error(error)
        if (active) setStatus('failed')
      }
    }

    verifyPayment()
    return () => {
      active = false
      if (timer) clearTimeout(timer)
      if (redirectTimer) clearTimeout(redirectTimer)
    }
  }, [saleId, attempts, router])

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8 bg-[var(--color-surface)] flex items-center justify-center min-h-[calc(100vh-80px)]">
      <div className="w-full max-w-md bg-[var(--color-surface-container-lowest)] p-8 rounded-2xl shadow-xl text-center border border-[var(--color-outline-variant)]">
        
        {status === 'verifying' && (
          <div className="flex flex-col items-center">
            <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mb-6 text-[var(--color-primary)]">
              <Loader2 className="w-8 h-8 animate-spin" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--color-on-surface)] mb-2">Vérification du paiement...</h2>
            <p className="text-[var(--color-on-surface-variant)] text-sm">
              Veuillez patienter pendant que nous confirmons la transaction avec Chariow. ({attempts}/10)
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center animate-in zoom-in duration-300">
            <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6 text-emerald-600">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--color-on-surface)] mb-2">Paiement Confirmé !</h2>
            <p className="text-[var(--color-on-surface-variant)] text-sm mb-8">
              Votre abonnement Scogestia est maintenant actif. Redirection automatique vers votre espace abonnement…
            </p>
            <button
              type="button"
              onClick={() => {
                router.push('/admin/abonnement')
                router.refresh()
              }}
              className="bg-[var(--color-primary)] text-white px-8 py-3 rounded-lg font-bold hover:opacity-90 transition-opacity w-full block cursor-pointer"
            >
              Voir mon abonnement
            </button>
          </div>
        )}

        {status === 'pending' && (
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-amber-50 rounded-full flex items-center justify-center mb-6 text-amber-600">
              <Clock className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--color-on-surface)] mb-2">Paiement en attente</h2>
            <p className="text-[var(--color-on-surface-variant)] text-sm mb-8">
              Votre paiement est en cours de traitement par votre opérateur. S'il est validé, votre abonnement sera activé automatiquement.
            </p>
            <Link 
              href="/admin/abonnement"
              className="bg-[var(--color-primary)] text-white px-8 py-3 rounded-lg font-bold hover:opacity-90 transition-opacity w-full block"
            >
              Vérifier le statut
            </Link>
          </div>
        )}

        {status === 'external_return' && (
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mb-6 text-emerald-600">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--color-on-surface)] mb-2">Transaction enregistrée</h2>
            <p className="text-[var(--color-on-surface-variant)] text-sm mb-8 leading-relaxed">
              Votre règlement a bien été transmis à Chariow. Notre serveur active automatiquement la licence de votre établissement dès validation par votre opérateur. Vous pouvez rouvrir votre espace Scogestia.
            </p>
            <Link
              href="/admin/abonnement"
              className="bg-[var(--color-primary)] text-white px-8 py-3 rounded-lg font-bold hover:opacity-90 transition-opacity w-full block"
            >
              Ouvrir mon espace Scogestia
            </Link>
          </div>
        )}

        {status === 'failed' && (
          <div className="flex flex-col items-center">
            <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mb-6 text-rose-600">
              <AlertTriangle className="w-10 h-10" />
            </div>
            <h2 className="text-2xl font-bold text-[var(--color-on-surface)] mb-2">Échec de la vérification</h2>
            <p className="text-[var(--color-on-surface-variant)] text-sm mb-8">
              Nous n'avons pas pu confirmer ce paiement. Si vous avez été débité, veuillez contacter le support.
            </p>
            <Link 
              href="/admin/abonnement"
              className="border border-[var(--color-outline)] text-[var(--color-on-surface)] px-8 py-3 rounded-lg font-bold hover:bg-black/5 transition-colors w-full block"
            >
              Réessayer
            </Link>
          </div>
        )}

      </div>
    </div>
  )
}

export default function AbonnementSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center min-h-[calc(100vh-80px)]">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--color-primary)]" />
        </div>
      }
    >
      <AbonnementSuccessContent />
    </Suspense>
  )
}
