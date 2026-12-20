'use client'

import React from 'react'
import toast from 'react-hot-toast'

export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.scogestia.app'

type AppStoreBadgesProps = {
  variant?: 'default' | 'compact' | 'sidebar'
  theme?: 'dark' | 'light'
  className?: string
}

function GooglePlayIcon({ className = 'w-5 h-5' }: { className?: string }) {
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

function AppleIcon({ className = 'w-5 h-5' }: { className?: string }) {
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

export function AppStoreBadges({
  variant = 'default',
  theme = 'dark',
  className = '',
}: AppStoreBadgesProps) {
  const handleAppStoreClick = () => {
    toast(
      "L'application iOS arrive bientôt sur l'App Store ! Sur iPhone, vous pouvez déjà installer Scogestia depuis Safari (Partager → Sur l'écran d'accueil).",
      { duration: 5000, icon: '📱' },
    )
  }

  if (variant === 'sidebar') {
    return (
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
              className="flex items-center gap-1.5 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-white hover:border-emerald-400/60 hover:bg-black transition-all group"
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
              onClick={handleAppStoreClick}
              title="Bientôt disponible sur l'App Store"
              className="flex items-center gap-1.5 rounded-lg bg-black/50 border border-white/10 px-2 py-1.5 text-left text-white/85 hover:border-white/25 hover:bg-black/75 transition-all group cursor-pointer"
            >
              <AppleIcon className="w-4 h-4 shrink-0 text-white/90 group-hover:scale-105 transition-transform" />
              <div className="min-w-0 leading-none">
                <span className="block text-[7.5px] uppercase tracking-wider text-slate-400 truncate">
                  Bientôt
                </span>
                <span className="block text-[10.5px] font-bold text-white/90 truncate mt-0.5">
                  App Store
                </span>
              </div>
            </button>
          </div>
        </div>
      </div>
    )
  }

  const isCompact = variant === 'compact'
  const playCardClasses =
    theme === 'light'
      ? 'bg-slate-950 text-white border-slate-800 hover:bg-slate-900 hover:border-emerald-500/70 shadow-sm'
      : 'bg-black/80 text-white border-white/20 hover:bg-black hover:border-emerald-400/60 shadow-[0_8px_24px_-12px_rgba(16,185,129,0.45)]'

  const appleCardClasses =
    theme === 'light'
      ? 'bg-slate-900/90 text-white border-slate-700 hover:bg-slate-900 hover:border-slate-500 shadow-sm'
      : 'bg-white/[0.06] text-white border-white/15 hover:bg-white/[0.1] hover:border-white/30'

  return (
    <div
      className={`flex flex-wrap items-center gap-2.5 print:hidden ${className}`}
    >
      <a
        href={PLAY_STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Télécharger Scogestia sur Google Play"
        className={`inline-flex items-center gap-2.5 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 ${
          isCompact ? 'px-3 py-2' : 'px-4 py-2.5'
        } ${playCardClasses}`}
      >
        <GooglePlayIcon className={isCompact ? 'w-5 h-5 shrink-0' : 'w-6 h-6 shrink-0'} />
        <div className="text-left leading-tight">
          <span
            className={`block uppercase tracking-wider text-slate-300 font-semibold ${
              isCompact ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            Disponible sur
          </span>
          <span
            className={`block font-bold tracking-tight text-white ${
              isCompact ? 'text-xs' : 'text-sm'
            }`}
          >
            Google Play
          </span>
        </div>
      </a>

      <button
        type="button"
        onClick={handleAppStoreClick}
        aria-label="Scogestia bientôt disponible sur l'App Store"
        className={`inline-flex items-center gap-2.5 rounded-xl border transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 cursor-pointer ${
          isCompact ? 'px-3 py-2' : 'px-4 py-2.5'
        } ${appleCardClasses}`}
      >
        <AppleIcon className={isCompact ? 'w-5 h-5 shrink-0' : 'w-6 h-6 shrink-0'} />
        <div className="text-left leading-tight">
          <span
            className={`block uppercase tracking-wider text-slate-300 font-semibold ${
              isCompact ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            Bientôt sur
          </span>
          <span
            className={`block font-bold tracking-tight text-white ${
              isCompact ? 'text-xs' : 'text-sm'
            }`}
          >
            App Store
          </span>
        </div>
      </button>
    </div>
  )
}
