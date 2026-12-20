import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { BottomNav } from '@/components/parent/BottomNav'
import { ParentHeader } from '@/components/parent/ParentHeader'
import { UnauthorizedAccess } from '@/components/shared/UnauthorizedAccess'
import { SchoolSuspendedScreen } from '@/components/shared/SchoolSuspendedScreen'
import { getSchoolSubscriptionStatus } from '@/lib/subscription'
import { AppStoreBadges } from '@/components/shared/AppStoreBadges'

export default async function ParentLayout({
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
        name
      )
    `)
    .eq('user_id', user.id)
    .eq('role', 'parent')
    .limit(1).maybeSingle()

  if (!roleData) {
    return <UnauthorizedAccess role="parent" />
  }

  // Vérifier si l'établissement est actif (ne pas bloquer les parents pendant la période de grâce 7j ni en consultation lecture seule)
  if (roleData.school_id) {
    const subStatus = await getSchoolSubscriptionStatus(supabase, roleData.school_id)
    if (subStatus.isHardBlocked) {
      const schoolJoin = roleData.schools as unknown as { name: string } | { name: string }[] | null
      const school = Array.isArray(schoolJoin) ? schoolJoin[0] ?? null : schoolJoin
      const schoolName = school?.name || 'Votre établissement'
      return <SchoolSuspendedScreen schoolName={schoolName} userRole="parent" />
    }
  }

  const userAvatar = user?.user_metadata?.avatar_url || null

  return (
    <div className="min-h-[100dvh] bg-[#f0f4f3] flex justify-center">
      {/*
        Mobile (< md) : centré, max-w-md, effet "app dans un téléphone"
        Tablet (md-lg) : max-w-2xl, plus d'espace
        Desktop (> lg) : max-w-3xl, layout plus large
      */}
      <div className="w-full max-w-md md:max-w-2xl lg:max-w-3xl bg-white min-h-[100dvh] relative md:shadow-2xl flex flex-col">
        <ParentHeader fullName={roleData.full_name} userAvatar={userAvatar} />

        {/* Contenu principal avec padding bottom pour la nav fixe */}
        <main
          className="flex-1 bg-[#f4f7f6] overflow-y-auto scrollbar-light flex flex-col"
          style={{ paddingBottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
        >
          <div className="flex-1">{children}</div>

          <footer className="mt-6 border-t border-slate-200/80 bg-white/80 px-4 py-5 text-center print:hidden">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Application mobile Scogestia
            </p>
            <AppStoreBadges variant="compact" theme="light" className="justify-center" />
          </footer>
        </main>

        <BottomNav />
      </div>
    </div>
  )
}
