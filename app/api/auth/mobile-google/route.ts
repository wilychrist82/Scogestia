import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export const dynamic = 'force-dynamic'

/**
 * Démarre le flux Google OAuth à l'intérieur d'un Chrome Custom Tab (@capacitor/browser)
 * afin que le cookie PKCE `code_verifier` soit stocké dans le même navigateur que le callback,
 * puis redirige vers `com.scogestia.app://auth-callback` une fois la session créée.
 */
export async function GET(request: Request) {
  const { origin } = new URL(request.url)
  const cookieStore = await cookies()

  let redirectResponse: NextResponse | null = null
  const pendingCookies: Array<{ name: string; value: string; options?: Record<string, unknown> }> = []

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            pendingCookies.push({ name, value, options: options as Record<string, unknown> })
            try {
              cookieStore.set(name, value, options)
            } catch {
              // Appliqué sur redirectResponse ci-dessous
            }
          })
        },
      },
    },
  )

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${origin}/api/auth/callback?mobile=1`,
      skipBrowserRedirect: true,
    },
  })

  if (error || !data?.url) {
    return NextResponse.redirect(`${origin}/connexion?error=oauth-init-failed`)
  }

  redirectResponse = NextResponse.redirect(data.url)
  for (const c of pendingCookies) {
    redirectResponse.cookies.set(c.name, c.value, c.options as any)
  }
  return redirectResponse
}
