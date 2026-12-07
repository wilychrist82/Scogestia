import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/service'
import {
  createChariowCheckout,
  getChariowProducts,
  matchChariowProductForPriceRow,
  resolveChariowPhone,
} from '@/lib/chariow/api'
import {
  PENDING_CHECKOUT_COOKIE,
  signPendingCheckoutToken,
} from '@/lib/chariow/pending-token'
import {
  evaluatePlanTransition,
  fetchPlanPriceById,
  resolveEffectivePrice,
} from '@/lib/plans'
import { formatSubscriptionPlanLabel, getSchoolSubscriptionStatus } from '@/lib/subscription'

export async function POST(req: Request) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
    }

    const { data: roleData } = await supabase
      .from('user_school_roles')
      .select('school_id, role, full_name')
      .eq('user_id', user.id)
      .in('role', ['admin', 'comptable', 'directeur', 'super_admin'])
      .limit(1)
      .maybeSingle()

    if (!roleData?.school_id) {
      return NextResponse.json({ error: 'Permissions insuffisantes' }, { status: 403 })
    }

    const body = await req.json()
    const planPriceId = typeof body?.plan_price_id === 'string' ? body.plan_price_id.trim() : ''
    const phone = body?.phone
    const phoneCountry = body?.phoneCountry

    if (!planPriceId || !phone) {
      return NextResponse.json({ error: 'Identifiant du plan et téléphone requis' }, { status: 400 })
    }

    if (planPriceId.toLowerCase().includes('premium')) {
      return NextResponse.json(
        { error: 'Le Plan Premium est disponible uniquement sur devis.' },
        { status: 400 },
      )
    }

    const serviceClient = createServiceRoleClient()

    // 1. Source unique des prix côté serveur : relire la table `plans_prices` (ignorer tout montant envoyé par le navigateur)
    const priceRow = await fetchPlanPriceById(serviceClient, planPriceId)
    if (!priceRow || !priceRow.active) {
      return NextResponse.json(
        { error: `Formule tarifaire introuvable ou inactive (${planPriceId}).` },
        { status: 404 },
      )
    }

    // 2. Vérifier les règles de changement de plan (ex: Pro -> Standard <= 150 élèves)
    const [subStatus, { count: studentsCount }] = await Promise.all([
      getSchoolSubscriptionStatus(serviceClient, roleData.school_id),
      serviceClient
        .from('students')
        .select('id', { count: 'exact', head: true })
        .eq('school_id', roleData.school_id),
    ])

    const transition = evaluatePlanTransition({
      targetPrice: priceRow,
      currentPlanKey: subStatus.planKey,
      currentStatus: subStatus.status,
      currentPeriodEnd: subStatus.currentPeriodEnd,
      currentStudentsCount: studentsCount ?? 0,
    })

    if (!transition.allowed) {
      return NextResponse.json(
        { error: transition.blockedReason || 'Changement de plan non autorisé.' },
        { status: 400 },
      )
    }

    // 3. Calculer le montant autoritaire (table `plans_prices` + éventuelle remise tarif fondateur)
    const pricing = resolveEffectivePrice(
      priceRow.prix,
      subStatus.founderDiscountPercent,
      subStatus.founderDiscountExpiresAt,
    )
    const expectedAmount = pricing.finalPrice

    // 4. Résoudre le produit Chariow réel correspondant à `plan_price_id`
    const chariowProducts = await getChariowProducts()
    const matchedProduct = matchChariowProductForPriceRow(chariowProducts, priceRow)
    const resolvedChariowProductId = matchedProduct?.id || priceRow.chariow_product_id

    if (!resolvedChariowProductId) {
      return NextResponse.json(
        {
          error: `Le produit Chariow correspondant à ${priceRow.id} (${priceRow.prix.toLocaleString('fr-FR')} FCFA) n'est pas encore configuré dans Chariow.`,
        },
        { status: 400 },
      )
    }

    const rawName = (roleData.full_name || (user.user_metadata?.full_name as string) || '').trim()
    const nameParts = rawName.split(/\s+/).filter(Boolean)
    const firstName = nameParts[0] || (user.user_metadata?.first_name as string) || 'Admin'
    const lastName = nameParts.slice(1).join(' ') || (user.user_metadata?.last_name as string) || 'Ecole'

    const baseUrl = (
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      req.headers.get('origin') ||
      new URL(req.url).origin
    ).replace(/\/$/, '')

    const resolvedPhone = resolveChariowPhone(phone, phoneCountry)

    const chariowRes = await createChariowCheckout({
      product_id: resolvedChariowProductId,
      email: user.email || 'contact@ecole.com',
      first_name: firstName,
      last_name: lastName,
      phone: resolvedPhone,
      redirect_url: `${baseUrl}/admin/abonnement/success`,
      custom_metadata: {
        school_id: roleData.school_id,
        plan_price_id: priceRow.id,
      },
    })

    const saleObj = chariowRes.purchase || chariowRes.sale
    const saleId = saleObj?.id
    const checkoutUrl = chariowRes.payment?.checkout_url || chariowRes.checkout_url

    if (!saleId || !checkoutUrl) {
      console.error('Réponse Chariow incomplète:', chariowRes)
      return NextResponse.json(
        { error: 'Réponse Chariow invalide lors de la création du paiement.' },
        { status: 502 },
      )
    }

    const rawAmount = saleObj?.amount
    const currencyValue =
      typeof rawAmount === 'object' && rawAmount?.currency
        ? String(rawAmount.currency)
        : 'XOF'
    const canonicalPlanName = formatSubscriptionPlanLabel(priceRow.id, 'active')

    const pendingToken = signPendingCheckoutToken({
      saleId,
      schoolId: roleData.school_id,
      planName: priceRow.id,
      expectedAmount,
      exp: Date.now() + 2 * 60 * 60 * 1000,
    })

    const { error: insertError } = await serviceClient.from('saas_payments').insert({
      school_id: roleData.school_id,
      provider_sale_id: saleId,
      amount: expectedAmount,
      currency: currencyValue,
      status: 'pending',
      plan_name: canonicalPlanName,
      plan_price_id: priceRow.id,
      duration_months: priceRow.duree_en_mois,
      max_students: priceRow.limite_eleves,
    })

    if (insertError) {
      console.error('Erreur insertion saas_payments:', insertError)
      const isPermissionDenied = insertError.code === '42501'
      if (!isPermissionDenied || !pendingToken) {
        return NextResponse.json(
          { error: "Impossible d'enregistrer l'initialisation du paiement." },
          { status: 500 },
        )
      }
      console.warn(
        '[Chariow Checkout] Privilèges SQL 42501 manquants sur saas_payments — poursuite via jeton HMAC serveur.',
      )
    }

    const response = NextResponse.json({
      checkout_url: checkoutUrl,
      plan_price_id: priceRow.id,
      amount: expectedAmount,
      duration_months: priceRow.duree_en_mois,
      effective_mode: transition.effectiveMode,
      next_period_end: transition.nextPeriodEnd.toISOString(),
    })
    if (pendingToken) {
      response.cookies.set(PENDING_CHECKOUT_COOKIE, pendingToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 2 * 60 * 60,
      })
    }

    return response
  } catch (error) {
    console.error('Checkout Error:', error)
    return NextResponse.json({ error: 'Erreur lors de la création du paiement.' }, { status: 500 })
  }
}
