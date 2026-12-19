import { NextResponse } from 'next/server'

/**
 * Endpoint CinetPay désactivé.
 * Scogestia utilise exclusivement Chariow (/api/webhooks/chariow) pour les abonnements.
 */
export async function POST() {
  return NextResponse.json(
    {
      error: 'Passerelle CinetPay désactivée. Utilisez /api/webhooks/chariow.',
    },
    { status: 410 },
  )
}

export async function GET() {
  return NextResponse.json(
    {
      error: 'Passerelle CinetPay désactivée. Utilisez /api/webhooks/chariow.',
    },
    { status: 410 },
  )
}
