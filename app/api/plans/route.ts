import { NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import { createClient } from '@/lib/supabase/server'
import {
  DEFAULT_WHATSAPP_QUOTE_NUMBER,
  fetchActivePlansPrices,
  fetchPlatformWhatsAppNumber,
} from '@/lib/plans'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    let client: any
    try {
      client = createServiceRoleClient()
    } catch {
      client = await createClient()
    }

    const [plansPrices, whatsappNumber] = await Promise.all([
      fetchActivePlansPrices(client),
      fetchPlatformWhatsAppNumber(client),
    ])

    return NextResponse.json(
      {
        plansPrices,
        whatsappNumber,
      },
      {
        headers: {
          'Cache-Control': 'no-store, max-age=0',
        },
      },
    )
  } catch (error) {
    console.error('Erreur chargement catalogue plans:', error)
    return NextResponse.json(
      { plansPrices: [], whatsappNumber: DEFAULT_WHATSAPP_QUOTE_NUMBER },
      { status: 500 },
    )
  }
}
