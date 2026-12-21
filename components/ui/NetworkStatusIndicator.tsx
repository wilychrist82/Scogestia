'use client'

import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Wifi, WifiOff } from 'lucide-react'

const CONNECTIVITY_PROBE_URL = '/manifest.webmanifest'
const PROBE_TIMEOUT_MS = 4000
const OFFLINE_RETRY_INTERVAL_MS = 15000

async function probeRealConnectivity(signal?: AbortSignal): Promise<boolean> {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  const onParentAbort = () => controller.abort()
  signal?.addEventListener('abort', onParentAbort)

  try {
    const res = await fetch(`${CONNECTIVITY_PROBE_URL}?_ping=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    })
    return res.ok || res.status < 500
  } catch {
    return false
  } finally {
    window.clearTimeout(timeoutId)
    signal?.removeEventListener('abort', onParentAbort)
  }
}

export function NetworkStatusIndicator() {
  const [mounted, setMounted] = useState<boolean>(false)
  const [isOnline, setIsOnline] = useState<boolean>(true)
  const [showReconnectedBanner, setShowReconnectedBanner] = useState<boolean>(false)

  const wasOfflineRef = useRef<boolean>(false)
  const isCheckingRef = useRef<boolean>(false)
  const reconnectedTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setMounted(true)
    const abortController = new AbortController()
    let retryIntervalId: number | null = null
    let isDisposed = false

    const clearRetryInterval = () => {
      if (retryIntervalId !== null) {
        window.clearInterval(retryIntervalId)
        retryIntervalId = null
      }
    }

    const applyStatus = (online: boolean) => {
      if (isDisposed) return
      setIsOnline(online)

      if (online) {
        clearRetryInterval()
        if (wasOfflineRef.current) {
          wasOfflineRef.current = false
          setShowReconnectedBanner(true)
          if (reconnectedTimerRef.current !== null) {
            window.clearTimeout(reconnectedTimerRef.current)
          }
          reconnectedTimerRef.current = window.setTimeout(() => {
            if (!isDisposed) setShowReconnectedBanner(false)
          }, 3500)
        }
      } else {
        wasOfflineRef.current = true
        setShowReconnectedBanner(false)
        if (retryIntervalId === null) {
          retryIntervalId = window.setInterval(() => {
            void verifyConnectivity()
          }, OFFLINE_RETRY_INTERVAL_MS)
        }
      }
    }

    const verifyConnectivity = async () => {
      if (isDisposed || isCheckingRef.current) return
      isCheckingRef.current = true
      try {
        // Ne jamais faire confiance aveuglément à navigator.onLine (souvent faussement false sur Chrome/Windows)
        const reachable = await probeRealConnectivity(abortController.signal)
        applyStatus(reachable)
      } finally {
        isCheckingRef.current = false
      }
    }

    // Au chargement, ne lancer le probe que si le navigateur doute de la connexion
    if (!navigator.onLine) {
      void verifyConnectivity()
    }

    const handleOnline = () => {
      void verifyConnectivity()
    }

    const handleOffline = () => {
      void verifyConnectivity()
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible' && wasOfflineRef.current) {
        void verifyConnectivity()
      }
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('focus', handleVisibilityOrFocus)
    document.addEventListener('visibilitychange', handleVisibilityOrFocus)

    return () => {
      isDisposed = true
      abortController.abort()
      clearRetryInterval()
      if (reconnectedTimerRef.current !== null) {
        window.clearTimeout(reconnectedTimerRef.current)
      }
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
    }
  }, [])

  const banners =
    mounted && (!isOnline || showReconnectedBanner)
      ? createPortal(
          <>
            {!isOnline && (
              <div
                role="status"
                aria-live="polite"
                className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[120] bg-rose-600 text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2.5 text-xs font-semibold max-w-[calc(100vw-2rem)]"
              >
                <WifiOff size={16} className="shrink-0" />
                <span>Connexion Internet interrompue. Vos saisies locales sont protégées.</span>
              </div>
            )}

            {isOnline && showReconnectedBanner && (
              <div
                role="status"
                aria-live="polite"
                className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[120] bg-emerald-600 text-white px-4 py-2 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold max-w-[calc(100vw-2rem)] animate-in fade-in duration-300"
              >
                <Wifi size={15} className="shrink-0" />
                <span>Connexion rétablie avec succès.</span>
              </div>
            )}
          </>,
          document.body,
        )
      : null

  return (
    <>
      {/* Petit indicateur visuel discret dans le header */}
      <div
        className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-slate-200/80 transition-colors bg-white/70"
        title={isOnline ? 'Connexion Internet active' : 'Connexion Internet interrompue'}
      >
        <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
        <span className={isOnline ? 'text-slate-600' : 'text-rose-600 font-bold'}>
          {isOnline ? 'En ligne' : 'Hors-ligne'}
        </span>
      </div>

      {banners}
    </>
  )
}
