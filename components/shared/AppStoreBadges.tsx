'use client'

import React, { useEffect, useState } from 'react'
import { X, Share, PlusSquare, Smartphone, CheckCircle2 } from 'lucide-react'
import { isCapacitorNative } from '@/lib/mobile-file-share'

export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.scogestia.app'

type AppStoreBadgesProps = {
  variant?: 'large' | 'default' | 'compact' | 'sidebar'
  theme?: 'dark' | 'light'
  className?: string
}

function GooglePlayIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      fill="none"
    >
      <path
        d="M3.609 1.814L13.792 12 3.61 22.186a1.97 1.97 0 0 1-.609-1.43V3.244c0-.558.231-1.064.608-1.43z"
        fill="#4285F4"
      />
      <path
        d="M17.207 8.585L13.792 12l3.415 3.415 3.854-2.183c.72-.408.72-1.448 0-1.856l-3.854-2.791z"
        fill="#FBBC05"
      />
      <path
        d="M3.609 22.186L13.792 12l3.415 3.415-11.838 6.706a1.96 1.96 0 0 1-1.76.065z"
        fill="#EA4335"
      />
      <path
        d="M17.207 8.585L5.369 1.879a1.96 1.96 0 0 0-1.76-.065L13.792 12l3.415-3.415z"
        fill="#34A853"
      />
    </svg>
  )
}

function AppleIcon({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      fill="currentColor"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.09-.52 2.72-1.3z" />
    </svg>
  )
}

function IosInstallModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 text-slate-900 shadow-2xl relative text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <AppleIcon className="w-6 h-6" />
          </div>
          <div>
            <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 mb-0.5">
              Compatible iPhone &amp; iPad
            </span>
            <h3 className="text-lg font-extrabold text-slate-900 leading-tight">
              Installer Scogestia sur iPhone
            </h3>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed mb-4">
          La version officielle App Store est en cours de préparation. En attendant, vous pouvez installer <strong>Scogestia</strong> directement sur votre iPhone en <strong>10 secondes</strong> :
        </p>

        <ol className="space-y-3 mb-5">
          <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <div className="text-xs sm:text-sm text-slate-700">
              <strong className="text-slate-900 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-emerald-600" />
                Ouvrez scogestia.com dans Safari
              </strong>
              <span className="text-xs text-slate-500">
                Utilisez le navigateur Safari sur votre iPhone ou iPad.
              </span>
            </div>
          </li>

          <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div className="text-xs sm:text-sm text-slate-700">
              <strong className="text-slate-900 flex items-center gap-1.5">
                <Share className="w-4 h-4 text-blue-600" />
                Appuyez sur le bouton Partager
              </strong>
              <span className="text-xs text-slate-500">
                L&apos;icône carrée avec une flèche vers le haut en bas de l&apos;écran.
              </span>
            </div>
          </li>

          <li className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div className="text-xs sm:text-sm text-slate-700">
              <strong className="text-slate-900 flex items-center gap-1.5">
                <PlusSquare className="w-4 h-4 text-emerald-600" />
                Appuyez sur « Sur l&apos;écran d&apos;accueil »
              </strong>
              <span className="text-xs text-slate-500">
                Puis sur <strong>Ajouter</strong> : l&apos;icône Scogestia apparaît comme une vraie application !
              </span>
            </div>
          </li>
        </ol>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Gratuit &amp; immédiat
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            J&apos;ai compris
          </button>
        </div>
      </div>
    </div>
  )
}

export function AppStoreBadges({
  variant = 'default',
  theme = 'dark',
  className = '',
}: AppStoreBadgesProps) {
  const [showIosModal, setShowIosModal] = useState(false)
  const [isNativeApp, setIsNativeApp] = useState(false)

  useEffect(() => {
    setIsNativeApp(isCapacitorNative())
  }, [])

  if (isNativeApp) {
    return null
  }

  if (variant === 'sidebar') {
    return (
      <>
        <div className={`px-3 mb-2 print:hidden ${className}`}>
          <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-0.5">
              Application mobile
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <a
                href={PLAY_STORE_URL}
                target="_blank"
                rel="noopener noreferrer"
                title="Télécharger Scogestia sur Google Play"
                className="flex items-center gap-1.5 rounded-lg bg-black/75 border border-white/15 px-2 py-2 text-white hover:border-emerald-400/60 hover:bg-black transition-all group"
              >
                <GooglePlayIcon className="w-4 h-4 shrink-0 group-hover:scale-105 transition-transform" />
                <div className="min-w-0 leading-none">
                  <span className="block text-[7.5px] uppercase tracking-wider text-slate-400 truncate">
                    Google
                  </span>
                  <span className="block text-[10.5px] font-bold text-white truncate mt-0.5">
                    Play
                  </span>
                </div>
              </a>
              <button
                type="button"
                onClick={() => setShowIosModal(true)}
                title="Installer Scogestia sur iPhone / iPad"
                className="flex items-center gap-1.5 rounded-lg bg-black/55 border border-white/12 px-2 py-2 text-left text-white/90 hover:border-white/30 hover:bg-black/80 transition-all group cursor-pointer"
              >
                <AppleIcon className="w-4 h-4 shrink-0 text-white group-hover:scale-105 transition-transform" />
                <div className="min-w-0 leading-none">
                  <span className="block text-[7.5px] uppercase tracking-wider text-slate-400 truncate">
                    iPhone / iOS
                  </span>
                  <span className="block text-[10.5px] font-bold text-white truncate mt-0.5">
                    App Store
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
        {showIosModal && <IosInstallModal onClose={() => setShowIosModal(false)} />}
      </>
    )
  }

  const isLarge = variant === 'large'
  const isCompact = variant === 'compact'

  const playCardClasses =
    theme === 'light'
      ? 'bg-slate-950 text-white border-slate-800 hover:bg-slate-900 hover:border-emerald-500/70 shadow-md'
      : 'bg-black/90 text-white border-white/25 hover:bg-black hover:border-emerald-400/70 shadow-[0_12px_30px_-12px_rgba(16,185,129,0.5)]'

  const appleCardClasses =
    theme === 'light'
      ? 'bg-slate-900 text-white border-slate-700 hover:bg-slate-800 hover:border-slate-500 shadow-md'
      : 'bg-white/[0.08] text-white border-white/20 hover:bg-white/[0.14] hover:border-white/40 shadow-md'

  const buttonPadding = isLarge
    ? 'px-5 py-3.5 min-w-[205px] rounded-2xl gap-3.5'
    : isCompact
      ? 'px-3.5 py-2.5 rounded-xl gap-2.5'
      : 'px-4 py-3 min-w-[175px] rounded-xl gap-3'

  const iconSize = isLarge
    ? 'w-8 h-8 shrink-0'
    : isCompact
      ? 'w-5 h-5 shrink-0'
      : 'w-7 h-7 shrink-0'

  const eyebrowSize = isLarge
    ? 'text-[10.5px]'
    : isCompact
      ? 'text-[8.5px]'
      : 'text-[9.5px]'

  const titleSize = isLarge
    ? 'text-[17px]'
    : isCompact
      ? 'text-xs'
      : 'text-[15px]'

  return (
    <>
      <div
        className={`flex flex-wrap items-center gap-3 print:hidden ${className}`}
      >
        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Télécharger Scogestia sur Google Play"
          className={`inline-flex items-center border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 ${buttonPadding} ${playCardClasses}`}
        >
          <GooglePlayIcon className={iconSize} />
          <div className="text-left leading-tight">
            <span
              className={`block uppercase tracking-wider text-slate-300 font-semibold ${eyebrowSize}`}
            >
              Disponible sur
            </span>
            <span
              className={`block font-extrabold tracking-tight text-white mt-0.5 ${titleSize}`}
            >
              Google Play
            </span>
          </div>
        </a>

        <button
          type="button"
          onClick={() => setShowIosModal(true)}
          aria-label="Installer Scogestia sur iPhone / App Store"
          className={`inline-flex items-center border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${buttonPadding} ${appleCardClasses}`}
        >
          <AppleIcon className={iconSize} />
          <div className="text-left leading-tight">
            <span
              className={`block uppercase tracking-wider text-slate-300 font-semibold ${eyebrowSize}`}
            >
              iPhone &amp; iPad (iOS)
            </span>
            <span
              className={`block font-extrabold tracking-tight text-white mt-0.5 ${titleSize}`}
            >
              App Store
            </span>
          </div>
        </button>
      </div>
      {showIosModal && <IosInstallModal onClose={() => setShowIosModal(false)} />}
    </>
  )
}
