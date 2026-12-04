import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { getSchoolSubscriptionStatus, type SubscriptionStatus } from '@/lib/subscription'
import { isOwnerEmail } from '@/lib/owner'
import { ADMIN_SPACE_ROLES } from '@/lib/roles'

export type RequestAdminSchool = {
  name: string
  city: string | null
  current_academic_year: string | null
}

export type RequestAdminRoleData = {
  school_id: string
  full_name: string | null
  role: string
  school: RequestAdminSchool | null
}

/**
 * Mise en cache par requête SSR (React.cache) de l'utilisateur authentifié,
 * du contexte école/rôle admin et du statut d'abonnement afin d'éviter
 * les requêtes redondantes entre `layout.tsx` et les pages enfants.
 */
export const getRequestUser = cache(async () => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user
})

export const getRequestAdminContext = cache(async (): Promise<{
  user: NonNullable<Awaited<ReturnType<typeof getRequestUser>>>
  roleData: RequestAdminRoleData | null
  isPrivileged: boolean
} | null> => {
  const user = await getRequestUser()
  if (!user) return null

  const supabase = await createClient()
  const [{ data: rawRole }, { data: isSuperAdmin }] = await Promise.all([
    supabase
      .from('user_school_roles')
      .select(`
        school_id,
        full_name,
        role,
        schools (
          name,
          city,
          current_academic_year
        )
      `)
      .eq('user_id', user.id)
      .in('role', [...ADMIN_SPACE_ROLES])
      .limit(1)
      .maybeSingle(),
    supabase.rpc('is_super_admin'),
  ])

  const isPrivileged = Boolean(isSuperAdmin || isOwnerEmail(user.email))

  if (!rawRole) {
    return { user, roleData: null, isPrivileged }
  }

  const schoolJoin = rawRole.schools as unknown as RequestAdminSchool | RequestAdminSchool[] | null
  const school = Array.isArray(schoolJoin) ? schoolJoin[0] ?? null : schoolJoin

  return {
    user,
    roleData: {
      school_id: rawRole.school_id,
      full_name: rawRole.full_name,
      role: rawRole.role,
      school,
    },
    isPrivileged,
  }
})

export const getRequestSubscriptionStatus = cache(
  async (schoolId: string): Promise<SubscriptionStatus> => {
    const supabase = await createClient()
    return getSchoolSubscriptionStatus(supabase, schoolId)
  }
)
