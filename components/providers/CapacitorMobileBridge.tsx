'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

const ROOT_EXIT_PATHS = new Set([
  '/',
  '/admin',
  '/enseignant',
  '/parent',
  '/super_admin',
])

const AUTH_RETURN_TO_LANDING_PATHS = [
  '/connexion',
  '/inscription-ecole',
  '/activer-parent',
  '/activer-personnel',
  '/mot-de-passe-oublie',
]

export const CLOSE_TOP_LAYER_EVENT = 'scogestia:close-top-layer'

async function handleOAuthDeepLink(rawUrl: string): Promise<boolean> {
  if (!rawUrl || !rawUrl.startsWith('com.scogestia.app://auth-callback')) {
    return false
  }

  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.close().catch(() => {})
  } catch {
    // Ignorer si le plugin Browser n'est pas ouvert
  }

  const hashIndex = rawUrl.indexOf('#')
  if (hashIndex === -1) return false

  const params = new URLSearchParams(rawUrl.slice(hashIndex + 1))
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  const rawNext = params.get('next') || '/'
  const nextPath = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/'

  if (!accessToken || !refreshToken) return false

  const supabase = createClient()
  const { error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  })

  if (!error) {
    window.location.replace(nextPath)
    return true
  }
  return false
}

/**
 * Pont natif Capacitor :
 * - Intercepte le bouton Retour matériel Android pour fermer d'abord menus/modales,
 *   revenir sur la landing page `/` depuis `/connexion` / `/inscription-ecole`,
 *   ou minimiser proprement sur l'écran d'accueil.
 * - Réceptionne le retour Google OAuth (`com.scogestia.app://auth-callback`) depuis Chrome Custom Tabs.
 */
export function CapacitorMobileBridge() {
  useEffect(() => {
    let cleanup: (() => void) | undefined
    let disposed = false

    const setupBridge = async () => {
      try {
        const [{ Capacitor }, { App }] = await Promise.all([
          import('@capacitor/core'),
          import('@capacitor/app'),
        ])

        if (disposed || !Capacitor.isNativePlatform()) {
          return
        }

        // Ne pas enregistrer si le plugin natif n'est pas compilé dans cet APK
        if (!Capacitor.isPluginAvailable('App')) {
          return
        }

        // Vérifier si l'app a été ouverte via un deep link Google OAuth
        const launchUrl = await App.getLaunchUrl().catch(() => null)
        if (launchUrl?.url) {
          await handleOAuthDeepLink(launchUrl.url)
        }

        const urlOpenListener = await App.addListener('appUrlOpen', ({ url }) => {
          void handleOAuthDeepLink(url)
        })

        const backListener = await App.addListener('backButton', ({ canGoBack }) => {
          // 1. Laisser d'abord les tiroirs/modales écouter cet évènement
          const closeEvent = new CustomEvent(CLOSE_TOP_LAYER_EVENT, {
            cancelable: true,
          })
          window.dispatchEvent(closeEvent)
          if (closeEvent.defaultPrevented) {
            return
          }

          // 2. Fermer un éventuel dialogue/modale ouvert via Escape
          const openDialog = document.querySelector<HTMLElement>(
            '[role="dialog"], [role="alertdialog"], [aria-modal="true"]',
          )
          if (openDialog) {
            const escEvent = new KeyboardEvent('keydown', {
              key: 'Escape',
              code: 'Escape',
              bubbles: true,
              cancelable: true,
            })
            document.dispatchEvent(escEvent)
            const closeBtn = openDialog.querySelector<HTMLButtonElement>(
              'button[aria-label*="Fermer" i], button[aria-label*="Close" i]',
            )
            closeBtn?.click()
            return
          }

          // 3. Sur les pages d'authentification (/connexion, /inscription-ecole...), revenir vers la landing page `/`
          const currentPath = window.location.pathname
          const isAuthScreen = AUTH_RETURN_TO_LANDING_PATHS.some((p) => currentPath.startsWith(p))
          if (isAuthScreen) {
            if (canGoBack && window.history.length > 1) {
              window.history.back()
            } else {
              window.location.href = '/'
            }
            return
          }

          // 4. Revenir en arrière si on n'est pas sur un écran racine
          const isRootScreen = ROOT_EXIT_PATHS.has(currentPath)
          if (!isRootScreen && (canGoBack || window.history.length > 1)) {
            window.history.back()
            return
          }

          // 5. Sur la landing page `/` ou l'accueil du rôle, minimiser proprement l'application Android
          void App.minimizeApp()
        })

        cleanup = () => {
          void urlOpenListener.remove()
          void backListener.remove()
        }
      } catch {
        // Ignorer silencieusement sur navigateur Web ou APK sans plugin App
      }
    }

    void setupBridge()

    return () => {
      disposed = true
      cleanup?.()
    }
  }, [])

  return null
}
