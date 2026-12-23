import { AdminLayoutWrapper } from '@/components/layout/AdminLayoutWrapper'
import { SubscriptionTopBanner } from '@/components/layout/SubscriptionTopBanner'
import { SupportWidget } from '@/components/layout/SupportWidget'
import { redirect } from 'next/navigation'
import { UnauthorizedAccess } from '@/components/shared/UnauthorizedAccess'
import { getRequestAdminContext, getRequestSubscriptionStatus } from '@/lib/auth/request-context'
import { getSubscriptionBannerState } from '@/lib/subscription'

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrateur',
  comptable: 'Comptable',
  secretaire: 'Secrétariat',
  directeur: 'Directeur',
  censeur: 'Censeur',
  surveillant: 'Surveillant Général',
  conseiller: "Conseiller d'Éducation",
}

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const adminCtx = await getRequestAdminContext()

  if (!adminCtx?.user) {
    redirect('/connexion')
  }

  const { user, roleData, isPrivileged } = adminCtx

  if (!roleData) {
    return <UnauthorizedAccess role="admin" />
  }

  const schoolName = roleData.school?.name || 'École inconnue'
  const schoolCity = roleData.school?.city || ''

  const userFullName = roleData?.full_name || 'Admin User'
  const userRoleLabel = isPrivileged
    ? 'Super Admin (Propriétaire)'
    : ROLE_LABELS[roleData?.role] || 'Administrateur'
  const userAvatar = user?.user_metadata?.avatar_url || null

  // Vérification de l'abonnement : bande rouge à partir du 12e jour (<= 3 jours restants) et blocage à la fin du 14e jour
  let showBanner = false
  let bannerMessage = ''
  let ctaLabel = "S'abonner"
  let bannerVariant: 'warning' | 'grace' | 'readonly' | 'expired' | null = null
  let isExpired = false
  let isHardBlocked = false
  let isInGracePeriod = false
  let isReadOnly = false
  let isPro = true
  let isTrial = false
  let daysRemaining = 0

  if (isPrivileged) {
    // Le Super Admin / Propriétaire du SaaS a accès illimité et n'est jamais bloqué
    isExpired = false
    isHardBlocked = false
    showBanner = false
    isPro = true
  } else if (roleData?.school_id) {
    const subStatus = await getRequestSubscriptionStatus(roleData.school_id)
    isExpired = subStatus.isExpired
    isHardBlocked = subStatus.isHardBlocked
    isInGracePeriod = subStatus.isInGracePeriod
    isReadOnly = subStatus.isReadOnly
    isPro = subStatus.isPro
    isTrial = subStatus.status === 'trial' && !subStatus.isTestSchool
    daysRemaining = subStatus.daysRemaining

    const bannerState = getSubscriptionBannerState(subStatus)
    showBanner = bannerState.showBanner
    bannerVariant = bannerState.variant
    bannerMessage = bannerState.message
    ctaLabel = bannerState.ctaLabel || (isExpired ? "S'abonner" : 'Renouveler')
  }

  return (
    <div className="h-screen w-full">
      <AdminLayoutWrapper
        userFullName={userFullName}
        userRoleLabel={userRoleLabel}
        userAvatar={userAvatar}
        navVariant={roleData?.role === 'comptable' && !isPrivileged ? 'comptable' : 'admin'}
        schoolName={schoolName}
        schoolCity={schoolCity}
        isExpired={isExpired}
        isHardBlocked={isHardBlocked}
        isInGracePeriod={isInGracePeriod}
        isReadOnly={isReadOnly}
        isPro={isPro}
        isTrial={isTrial}
        daysRemaining={daysRemaining}
        isSuperAdmin={isPrivileged}
        banner={
          showBanner ? (
            <SubscriptionTopBanner
              variant={bannerVariant}
              message={bannerMessage}
              ctaLabel={ctaLabel}
              daysRemaining={daysRemaining}
            />
          ) : null
        }
      >
        {children}
      </AdminLayoutWrapper>
      <SupportWidget
        userFullName={userFullName}
        userEmail={user.email}
        tawkPropertyId={process.env.NEXT_PUBLIC_TAWK_PROPERTY_ID}
        tawkWidgetId={process.env.NEXT_PUBLIC_TAWK_WIDGET_ID}
      />
    </div>
  )
}
