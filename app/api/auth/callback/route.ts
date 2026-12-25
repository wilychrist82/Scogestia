import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const isMobileApp = searchParams.get('mobile') === '1'
  // si "next" est dans les paramètres, on l'utilise, sinon on va vers l'accueil 
  // (le middleware se chargera de rediriger vers le bon tableau de bord ou onboarding)
  const rawNext = searchParams.get('next') ?? '/'
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/'

  if (code) {
    const cookieStore = await cookies()
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return cookieStore.getAll()
          },
          setAll(cookiesToSet) {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              )
            } catch (error) {
              // Géré par le middleware
            }
          },
        },
      }
    )
    
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    
    if (!error) {
      if (isMobileApp && data?.session) {
        const deepLink = `com.scogestia.app://auth-callback#access_token=${encodeURIComponent(
          data.session.access_token,
        )}&refresh_token=${encodeURIComponent(data.session.refresh_token)}&next=${encodeURIComponent(next)}`

        const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Connexion réussie — Scogestia</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 32px 24px; max-width: 380px; width: 100%; box-shadow: 0 12px 32px -12px rgba(15,23,42,0.12); }
    .btn { display: inline-block; margin-top: 16px; background: #059669; color: #fff; font-weight: 700; font-size: 14px; text-decoration: none; padding: 13px 22px; border-radius: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 8px;font-size:20px;">Connexion Google confirmée</h2>
    <p style="margin:0;font-size:14px;color:#475569;line-height:1.5;">Retour automatique vers l'application Scogestia…</p>
    <a id="open-app" class="btn" href="${deepLink}">Ouvrir Scogestia</a>
  </div>
  <script>
    window.location.replace(${JSON.stringify(deepLink)});
  </script>
</body>
</html>`

        return new NextResponse(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
          },
        })
      }

      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // En cas d'erreur ou si le code est manquant, retour à la page de connexion
  return NextResponse.redirect(`${origin}/connexion?error=auth-callback-failed`)
}
