import { AdminLayoutWrapper } from '@/components/layout/AdminLayoutWrapper'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { UnauthorizedAccess } from '@/components/shared/UnauthorizedAccess'
import { SchoolSuspendedScreen } from '@/components/shared/SchoolSuspendedScreen'
import { getSchoolSubscriptionStatus, getSubscriptionBannerState } from '@/lib/subscription'
import { AlertTriangle } from 'lucide-react'

export default async function EnseignantLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect('/connexion')
  }

  const { data: roleData } = await supabase
    .from('user_school_roles')
    .select(`
      full_name, 
      role,
      school_id,
      schools (
        name,
        city
      )
    `)
    .eq('user_id', user.id)
    .eq('role', 'enseignant')
    .limit(1).maybeSingle()

  if (!roleData) {
    return <UnauthorizedAccess role="enseignant" />
  }

  const schoolJoin = roleData.schools as unknown as { name: string; city: string | null } | { name: string; city: string | null }[] | null
  const school = Array.isArray(schoolJoin) ? schoolJoin[0] ?? null : schoolJoin
  const schoolName = school?.name || 'École inconnue'
  const schoolCity = school?.city || ''

  // Vérifier si l'établissement est actif (ou en période de grâce / lecture seule)
  let isPro = true
  let isReadOnly = false
  let isInGracePeriod = false
  let isExpired = false
  let teacherBanner: React.ReactNode = null

  if (roleData.school_id) {
    const subStatus = await getSchoolSubscriptionStatus(supabase, roleData.school_id)
    isPro = subStatus.isPro
    isReadOnly = subStatus.isReadOnly
    isInGracePeriod = subStatus.isInGracePeriod
    isExpired = subStatus.isExpired

    if (subStatus.isHardBlocked) {
      return <SchoolSuspendedScreen schoolName={schoolName} userRole="enseignant" />
    }

    const bannerState = getSubscriptionBannerState(subStatus)
    if (bannerState.showBanner && (subStatus.isInGracePeriod || subStatus.isReadOnly)) {
      teacherBanner = (
        <div
          className={`px-4 py-2.5 flex items-center gap-2 text-white text-xs sm:text-sm font-medium shadow-sm ${
            bannerState.variant === 'grace' ? 'bg-amber-600' : 'bg-[#d93025]'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {subStatus.isReadOnly
              ? "L'abonnement de l'établissement est en mode lecture seule. Contactez la direction pour réactiver les saisies."
              : `Licence de l'établissement en période de grâce (${subStatus.graceDaysRemaining} jour(s) restant(s)). Pensez à en informer la direction.`}
          </span>
        </div>
      )
    }
  }

  const userAvatar = user?.user_metadata?.avatar_url || null

  return (
    <AdminLayoutWrapper 
      userFullName={roleData?.full_name || 'Enseignant'} 
      userRoleLabel="Enseignant"
      userAvatar={userAvatar}
      navVariant="enseignant"
      schoolName={schoolName}
      isExpired={isExpired}
      isInGracePeriod={isInGracePeriod}
      isPro={isPro}
      isReadOnly={isReadOnly}
      schoolCity={schoolCity}
      banner={teacherBanner}
    >
      {children}
    </AdminLayoutWrapper>
  )
}
