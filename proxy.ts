import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_SPACE_ROLES } from '@/lib/roles'
import { isOwnerEmail } from '@/lib/owner'

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Court-circuit immédiat pour les endpoints machine-à-machine et publics
  // (évite une latence Auth inutile et ne dépend pas de Supabase Auth pour les webhooks Chariow)
  if (
    pathname.startsWith('/api/webhooks') ||
    pathname.startsWith('/api/cron') ||
    pathname.startsWith('/api/health') ||
    pathname.startsWith('/api/plans')
  ) {
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Allow auth routes and public landing page to be accessed by non-authenticated users
  const isAuthRoute =
    pathname === '/' ||
    pathname === '/sitemap.xml' ||
    pathname === '/robots.txt' ||
    pathname.startsWith('/connexion') ||
    pathname.startsWith('/inscription-ecole') ||
    pathname.startsWith('/activer-parent') ||
    pathname.startsWith('/activer-personnel') ||
    pathname.startsWith('/mot-de-passe-oublie') ||
    pathname.startsWith('/nouveau-mot-de-passe') ||
    pathname.startsWith('/confidentialite') ||
    pathname.startsWith('/conditions-utilisation') ||
    pathname.startsWith('/mentions-legales') ||
    pathname.startsWith('/api/auth')

  if (!user && isAuthRoute) {
    return supabaseResponse
  }

  // Pour les routes API protégées, laisser le Route Handler renvoyer un vrai 401 JSON au lieu d'une redirection HTML
  if (!user && pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  // Redirect to login if unauthenticated and not on auth pages
  if (!user) {
    const url = request.nextUrl.clone()
    url.pathname = '/connexion'
    return NextResponse.redirect(url)
  }

  // Vérifier en parallèle le statut Super Admin et le rôle établissement
  const [{ data: isSuperAdminRpc }, { data: roles }] = await Promise.all([
    supabase.rpc('is_super_admin'),
    supabase
      .from('user_school_roles')
      .select('role, school_id')
      .eq('user_id', user.id)
      .limit(1),
  ])

  const isSuperAdmin = Boolean(isSuperAdminRpc) || isOwnerEmail(user.email)

  let userRole = roles && roles.length > 0 ? roles[0].role : null
  const schoolId = roles && roles.length > 0 ? roles[0].school_id : null

  if (isSuperAdmin && !userRole) {
    userRole = 'super_admin'
  }

  if (!userRole) {
    // Authenticated but no role assigned
    // This happens when a user signs up with Google (OAuth) but hasn't created their school yet.
    if (pathname === '/onboarding' || pathname.startsWith('/api/')) {
      return supabaseResponse
    }

    // Redirect to onboarding so they can finish setting up their school
    const url = request.nextUrl.clone()
    url.pathname = '/onboarding'
    return NextResponse.redirect(url)
  }

  // Define route mapping
  const routePrefix = (ADMIN_SPACE_ROLES as readonly string[]).includes(userRole) ? '/admin' : `/${userRole}` // e.g. /admin, /enseignant, /parent

  // If user is going to the root or an auth page, redirect them to their dashboard
  const isAuthRouteForRedirect =
    pathname === '/' ||
    pathname.startsWith('/connexion') ||
    pathname.startsWith('/inscription-ecole') ||
    pathname.startsWith('/activer-parent') ||
    pathname.startsWith('/mot-de-passe-oublie')
  // Note: /nouveau-mot-de-passe est volontairement exclu car l'utilisateur y est redirigé APRÈS connexion automatique par Supabase

  if (isAuthRouteForRedirect) {
    const url = request.nextUrl.clone()
    url.pathname = routePrefix
    return NextResponse.redirect(url)
  }

  // Enforce role-based access control for protected routes
  const protectedGroups = ['/admin', '/enseignant', '/parent', '/super_admin']
  const attemptingToAccess = protectedGroups.find(group => pathname.startsWith(group))

  if (attemptingToAccess) {
    if (!isSuperAdmin) {
      const canAccessAdmin =
        (ADMIN_SPACE_ROLES as readonly string[]).includes(userRole) && attemptingToAccess === '/admin'
      const canAccessEnseignant =
        userRole === 'enseignant' && attemptingToAccess === '/enseignant'
      const canAccessParent =
        userRole === 'parent' && attemptingToAccess === '/parent'

      if (!canAccessAdmin && !canAccessEnseignant && !canAccessParent) {
        const url = request.nextUrl.clone()
        url.pathname = routePrefix
        return NextResponse.redirect(url)
      }
    }

    // Check school suspension status for non-super admins
    // Autoriser les rôles direction/comptable sur /admin/abonnement afin qu'ils puissent régulariser et réactiver leur abonnement
    const canRegularizeBilling =
      pathname.startsWith('/admin/abonnement') &&
      ['admin', 'directeur', 'comptable'].includes(userRole)

    if (!isSuperAdmin && schoolId && pathname !== '/suspended' && !canRegularizeBilling) {
      const { data: school } = await supabase
        .from('schools')
        .select('subscription_status')
        .eq('id', schoolId)
        .single()

      if (school && school.subscription_status === 'suspended') {
        const url = request.nextUrl.clone()
        url.pathname = '/suspended'
        return NextResponse.redirect(url)
      }
    }
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp3|wav|ico|xml|txt)$).*)',
  ],
}
