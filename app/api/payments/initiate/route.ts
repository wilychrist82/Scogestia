import { NextResponse } from 'next/server'

const GONE_RESPONSE = {
  error:
    "Le paiement en ligne des frais de scolarité n'est pas activé. Les règlements s'effectuent directement à la caisse de l'établissement et le reçu apparaît automatiquement dans l'espace parent.",
}

export async function POST() {
  return NextResponse.json(GONE_RESPONSE, { status: 410 })
}

export async function GET() {
  return NextResponse.json(GONE_RESPONSE, { status: 410 })
}

