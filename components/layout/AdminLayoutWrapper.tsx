'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { Sidebar } from './Sidebar'
import { TopHeader } from './TopHeader'
import { PaywallOverlay } from '@/components/admin/abonnement/PaywallOverlay'
import { AVATAR_UPDATED_EVENT } from '@/lib/avatar-sync'
import { CLOSE_TOP_LAYER_EVENT } from '@/components/providers/CapacitorMobileBridge'

import { EnseignantBottomNav } from '@/components/enseignant/EnseignantBottomNav'

export function AdminLayoutWrapper({
  children,
  userFullName,
  userRoleLabel,
  userAvatar,
  navVariant = 'admin',
  banner,
  schoolName,
  schoolCity,
  isExpired = false,
  isHardBlocked = false,
  isInGracePeriod = false,
  isReadOnly = false,
  isPro = true,
  isTrial = false,
  daysRemaining = 0,
  isSuperAdmin = false
}: {
  children: React.ReactNode,
  userFullName: string,
  userRoleLabel: string,
  userAvatar?: string | null,
  navVariant?: 'admin' | 'comptable' | 'enseignant' | 'super_admin',
  banner?: React.ReactNode,
  schoolName?: string,
  schoolCity?: string,
  isExpired?: boolean,
  isHardBlocked?: boolean,
  isInGracePeriod?: boolean,
  isReadOnly?: boolean,
  isPro?: boolean,
  isTrial?: boolean,
  daysRemaining?: number,
  isSuperAdmin?: boolean
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [avatarOverride, setAvatarOverride] = useState<{ base: string | null; value: string | null } | null>(null)
  const pathname = usePathname()
  const isAbonnementPage =
    pathname === '/admin/abonnement' || pathname.startsWith('/admin/abonnement/')

  useEffect(() => {
    setIsSidebarOpen(false)
  }, [pathname])

  useEffect(() => {
    const handleCloseTopLayer = (event: Event) => {
      if (isSidebarOpen) {
        event.preventDefault()
        setIsSidebarOpen(false)
      }
    }
    window.addEventListener(CLOSE_TOP_LAYER_EVENT, handleCloseTopLayer)
    return () => window.removeEventListener(CLOSE_TOP_LAYER_EVENT, handleCloseTopLayer)
  }, [isSidebarOpen])

  useEffect(() => {
    const handleAvatarUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ avatarUrl: string | null }>
      setAvatarOverride({
        base: userAvatar || null,
        value: custom.detail?.avatarUrl ?? null,
      })
    }
    window.addEventListener(AVATAR_UPDATED_EVENT, handleAvatarUpdated)
    return () => window.removeEventListener(AVATAR_UPDATED_EVENT, handleAvatarUpdated)
  }, [userAvatar])

  const liveAvatar =
    avatarOverride && avatarOverride.base === (userAvatar || null)
      ? avatarOverride.value
      : (userAvatar || null)

  // Si la licence payante est en période de grâce (<= 7j) ou en mode lecture seule (> 7j), la consultation reste ouverte (avec bandeau).
  // Si l'essai gratuit (14j) est terminé ou le compte suspendu (`isHardBlocked`), on affiche PaywallOverlay partout sauf /admin/abonnement.
  const isSchoolSpace = navVariant === 'admin' || navVariant === 'comptable'
  const shouldBlockAccess =
    (isHardBlocked || (isExpired && !isInGracePeriod && !isReadOnly)) &&
    isSchoolSpace &&
    !isAbonnementPage

  return (
    <>
      <div className="print:hidden">
        <Sidebar
          userFullName={userFullName}
          userRoleLabel={userRoleLabel}
          userAvatar={liveAvatar}
          navVariant={navVariant}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          isExpired={isExpired}
          isHardBlocked={isHardBlocked}
          isReadOnly={isReadOnly}
          isInGracePeriod={isInGracePeriod}
          isPro={isPro}
          isSuperAdmin={isSuperAdmin}
        />
      </div>
      <div className="flex h-[100dvh] bg-[var(--color-dashboard-bg)] overflow-hidden w-full relative print:block print:h-auto print:overflow-visible print:bg-white">
        <div className="flex-1 ml-0 md:ml-64 flex flex-col h-[100dvh] overflow-hidden relative print:ml-0 print:block print:h-auto print:overflow-visible">
          <div className="print:hidden">
            {banner}
            <TopHeader
              userFullName={userFullName}
              userRoleLabel={userRoleLabel}
              userAvatar={liveAvatar}
              onMenuClick={() => setIsSidebarOpen(prev => !prev)}
              schoolName={schoolName}
              schoolCity={schoolCity}
              navVariant={navVariant}
              isTrial={isTrial}
              daysRemaining={daysRemaining}
            />
          </div>
          <main className={`flex-1 ${navVariant === 'enseignant' ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-8 lg:p-8' : 'p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:p-6 lg:p-8'} overflow-y-auto scrollbar-light relative print:p-0 print:overflow-visible`}>
            {shouldBlockAccess ? (
              <PaywallOverlay schoolName={schoolName} daysRemaining={daysRemaining} />
            ) : (
              children
            )}
          </main>
          {navVariant === 'enseignant' && (
            <div className="print:hidden">
              <EnseignantBottomNav />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
