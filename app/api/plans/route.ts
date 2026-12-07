import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { fetchActivePlansPrices, fetchPlatformWhatsAppNumber } from '@/lib/plans'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const supabase = await createClient()
    const [plansPrices, whatsappNumber] = await Promise.all([
      fetchActivePlansPrices(supabase),
      fetchPlatformWhatsAppNumber(supabase),
    ])

    return NextResponse.json({
      plansPrices,
      whatsappNumber,
    })
  } catch (error) {
    console.error('Erreur chargement catalogue plans:', error)
    return NextResponse.json(
      { plansPrices: [], whatsappNumber: '22892102868' },
      { status: 500 },
    )
  }
}
