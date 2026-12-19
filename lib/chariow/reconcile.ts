import { createClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getChariowSaleStatus, mapChariowStatus } from './api'
import {
  addMonthsSafe,
  evaluatePlanTransition,
  fetchPlanPriceById,
  normalizePlanKey,
  resolveDbSubscriptionPlan,
} from '@/lib/plans'
import {
  formatSubscriptionPlanLabel,
  getSchoolSubscriptionStatus,
  inferPlanDetails,
} from '@/lib/subscription'

const processedFallbackSaleIds = new Set<string>()

async function applySchoolAndSubscriptionActivation(
  supabase: SupabaseClient,
  params: {
    schoolId: string
    planName: string
    planPriceId?: string | null
    durationMonths?: number | null
    maxStudents?: number | null
    now: Date
  },
): Promise<boolean> {
  const { schoolId, planName, planPriceId, durationMonths, maxStudents, now } = params
  const nowIso = now.toISOString()

  // Lire la configuration autoritaire depuis `plans_prices` si planPriceId est fourni
  const dbPriceRow = planPriceId ? await fetchPlanPriceById(supabase, planPriceId) : null
  const inferred = inferPlanDetails(planPriceId || planName)

  const targetPlanKey = dbPriceRow ? dbPriceRow.plan : normalizePlanKey(inferred.planKey)
  const targetDbPlan = resolveDbSubscriptionPlan(targetPlanKey)
  const targetMaxStudents = dbPriceRow?.limite_eleves ?? (maxStudents && maxStudents > 0 ? maxStudents : inferred.maxStudents)
  const targetMonths = dbPriceRow?.duree_en_mois ?? (durationMonths && durationMonths > 0 ? durationMonths : inferred.monthsToAdd)
  const canonicalPlanName = formatSubscriptionPlanLabel(
    dbPriceRow ? `${dbPriceRow.plan}_${dbPriceRow.periode}` : planName,
    'active',
  )

  // Lire l'abonnement existant, le statut courant et le décompte d'élèves (tolérant si une table est restreinte 42501)
  const [subRes, currentStatus, studentsRes] = await Promise.all([
    Promise.resolve()
      .then(() =>
        supabase
          .from('saas_subscriptions')
          .select('*')
          .eq('school_id', schoolId)
          .limit(1)
          .maybeSingle(),
      )
      .catch(() => ({ data: null, error: { message: 'unavailable' } })),
    getSchoolSubscriptionStatus(supabase, schoolId, now.getTime()).catch(() => null),
    Promise.resolve()
      .then(() =>
        supabase
          .from('students')
          .select('id', { count: 'exact', head: true })
          .eq('school_id', schoolId),
      )
      .catch(() => ({ count: 0 })),
  ])

  const sub = subRes?.data ?? null
  const subSelectErr = subRes?.error ?? null
  const studentsCount = studentsRes?.count ?? 0

  const transition = evaluatePlanTransition({
    targetPrice: {
      id: planPriceId || `${targetPlanKey}_${targetMonths >= 12 ? 'yearly' : 'monthly'}`,
      plan: targetPlanKey === 'pro' ? 'pro' : 'standard',
      periode: targetMonths >= 12 ? 'yearly' : 'monthly',
      duree_en_mois: targetMonths,
      limite_eleves: targetMaxStudents,
    },
    currentPlanKey: currentStatus?.planKey ?? 'standard',
    currentStatus: currentStatus?.status ?? 'active',
    currentPeriodEnd: sub?.current_period_end || currentStatus?.currentPeriodEnd || null,
    currentStudentsCount: studentsCount,
    now,
  })

  if (!subSelectErr) {
    if (transition.effectiveMode === 'next_period_end' && sub) {
      // Rétrogradation Pro -> Standard : planifiée à la prochaine échéance
      const { error: subUpdateErr } = await supabase
        .from('saas_subscriptions')
        .update({
          scheduled_plan: 'standard',
          scheduled_plan_price_id: planPriceId || 'standard_monthly',
          scheduled_starts_at: transition.effectiveStartsAt.toISOString(),
          scheduled_period_end: transition.nextPeriodEnd.toISOString(),
          updated_at: nowIso,
        })
        .eq('id', sub.id)
      if (subUpdateErr) console.error('Erreur planification rétrogradation saas_subscriptions:', subUpdateErr)

      // Conserve le plan actuel jusqu'à l'échéance Pro
      return true
    }

    const baseDate =
      sub?.current_period_end &&
      new Date(sub.current_period_end) > now &&
      transition.transitionType !== 'upgrade'
        ? new Date(sub.current_period_end)
        : now
    const nextDate = addMonthsSafe(baseDate, targetMonths)

    if (sub) {
      const { error: subUpdateErr } = await supabase
        .from('saas_subscriptions')
        .update({
          status: 'active',
          current_period_end: nextDate.toISOString(),
          plan_name: canonicalPlanName,
          plan_price_id: planPriceId || sub.plan_price_id || null,
          scheduled_plan: null,
          scheduled_plan_price_id: null,
          scheduled_starts_at: null,
          scheduled_period_end: null,
          updated_at: nowIso,
        })
        .eq('id', sub.id)
      if (subUpdateErr) console.error('Erreur mise à jour saas_subscriptions:', subUpdateErr)
    } else {
      const { error: subInsertErr } = await supabase
        .from('saas_subscriptions')
        .insert({
          school_id: schoolId,
          status: 'active',
          current_period_end: nextDate.toISOString(),
          plan_name: canonicalPlanName,
          plan_price_id: planPriceId || null,
        })
      if (subInsertErr) console.error('Erreur insertion saas_subscriptions:', subInsertErr)
    }
  } else {
    console.warn('Lecture saas_subscriptions ignorée:', subSelectErr.message)
  }

  // Respecter une éventuelle dérogation Super Admin sur limite élèves
  let limitOverride: number | null = null
  try {
    const { data: schoolRow } = await supabase
      .from('schools')
      .select('student_limit_override')
      .eq('id', schoolId)
      .maybeSingle()
    if (typeof schoolRow?.student_limit_override === 'number' && schoolRow.student_limit_override > 0) {
      limitOverride = schoolRow.student_limit_override
    }
  } catch {
    // Tolérant si l'appelant restreint .select() (ex: fallback 42501)
  }

  const finalMaxStudents = limitOverride ?? targetMaxStudents

  // Synchroniser immédiatement la table schools
  const { error: schoolUpdateErr } = await supabase
    .from('schools')
    .update({
      subscription_status: 'active',
      subscription_plan: targetDbPlan,
      max_students: finalMaxStudents,
      billing_cycle: targetMonths >= 12 ? 'yearly' : 'monthly',
      updated_at: nowIso,
    })
    .eq('id', schoolId)

  if (schoolUpdateErr) {
    console.error('Erreur synchronisation table schools après paiement:', schoolUpdateErr)
    return false
  }

  return true
}

export async function reconcileChariowPayment(providerSaleId: string, client?: SupabaseClient) {
  const supabase = client ?? (await createClient())

  // 1. Lire le paiement dans la base de données
  const { data: payment, error: paymentError } = await supabase
    .from('saas_payments')
    .select('*')
    .eq('provider_sale_id', providerSaleId)
    .limit(1)
    .maybeSingle()

  if (paymentError || !payment) {
    console.error(`Paiement ${providerSaleId} introuvable dans la base.`, paymentError?.message)
    return false
  }

  // 2. Idempotence stricte : un paiement déjà validé ne prolonge jamais la licence deux fois
  if (payment.status === 'succeeded') {
    return true
  }

  // 3. Lire la vente chez Chariow (Source de Vérité)
  let sale: {
    status?: string
    amount?: { value?: number | string; currency?: string } | number
    payment?: { status?: string; amount?: { value?: number | string; currency?: string } }
  }
  try {
    sale = await getChariowSaleStatus(providerSaleId)
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    console.error(`Impossible de lire le statut de la vente ${providerSaleId}`, errorMsg)
    return false
  }

  const normalizedStatus = mapChariowStatus(sale.status || sale.payment?.status || '')

  // 4. Si le paiement est réussi, vérifier le montant attendu (issu de `plans_prices`) puis activer
  if (normalizedStatus === 'succeeded') {
    const rawSaleAmount = typeof sale.amount === 'object' ? sale.amount?.value : sale.amount
    const paidAmount = Number(rawSaleAmount ?? sale.payment?.amount?.value ?? 0)
    const expectedAmount = Number(payment.amount)

    if (paidAmount < expectedAmount) {
      console.error(`[Anti-fraude] Montant insuffisant. Attendu: ${expectedAmount}, Reçu: ${paidAmount}`)
      await supabase.from('saas_payments').update({ status: 'failed' }).eq('id', payment.id)
      return false
    }

    const now = new Date()

    // Verrou atomique anti-double-activation : seule la première requête qui fait passer le statut à 'succeeded' prolonge la licence
    const updateQuery = supabase
      .from('saas_payments')
      .update({ status: 'succeeded', updated_at: now.toISOString() })
      .eq('id', payment.id)

    let claimedRows: Array<{ id?: string }> | null = null
    let payUpdateError: { message?: string } | null = null

    if (typeof (updateQuery as any).neq === 'function') {
      const atomicRes = await (updateQuery as any).neq('status', 'succeeded').select('id')
      claimedRows = atomicRes?.data ?? null
      payUpdateError = atomicRes?.error ?? null
    } else {
      const simpleRes = await updateQuery
      payUpdateError = simpleRes?.error ?? null
      claimedRows = payUpdateError ? null : [{ id: payment.id }]
    }

    if (payUpdateError) {
      console.error('Erreur mise à jour saas_payments:', payUpdateError)
      return false
    }

    // Une requête concurrente (webhook + page retour simultanés) a déjà traité ce paiement : idempotence garantie
    if (Array.isArray(claimedRows) && claimedRows.length === 0) {
      return true
    }

    await applySchoolAndSubscriptionActivation(supabase, {
      schoolId: payment.school_id,
      planName: payment.plan_name || 'Standard',
      planPriceId: payment.plan_price_id || null,
      durationMonths: payment.duration_months || null,
      maxStudents: payment.max_students || null,
      now,
    })

    return true
  } else if (normalizedStatus === 'failed' || normalizedStatus === 'abandoned') {
    await supabase
      .from('saas_payments')
      .update({ status: normalizedStatus, updated_at: new Date().toISOString() })
      .eq('id', payment.id)
    return false
  } else if (normalizedStatus === 'pending' && payment.created_at) {
    const ageMs = Date.now() - new Date(payment.created_at).getTime()
    if (Number.isFinite(ageMs) && ageMs > 2 * 60 * 60 * 1000) {
      await supabase
        .from('saas_payments')
        .update({ status: 'abandoned', updated_at: new Date().toISOString() })
        .eq('id', payment.id)
    }
  }

  return false
}

/**
 * Fallback sécurisé lorsque `saas_payments` n'était pas accessible au moment du checkout (ex: 42501).
 * Vérifie directement la vente côté Chariow avec contrôle anti-fraude sur le montant issu du jeton HMAC serveur.
 */
export async function reconcilePendingCheckoutToken(
  supabase: SupabaseClient,
  params: {
    saleId: string
    schoolId: string
    planName: string
    expectedAmount: number
    planPriceId?: string | null
  },
): Promise<boolean> {
  const { saleId, schoolId, planName, expectedAmount, planPriceId } = params

  if (processedFallbackSaleIds.has(saleId)) {
    return true
  }

  let sale: {
    status?: string
    amount?: { value?: number | string; currency?: string } | number
    payment?: { status?: string; amount?: { value?: number | string; currency?: string } }
  }
  try {
    sale = await getChariowSaleStatus(saleId)
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    console.error(`Impossible de lire le statut de la vente fallback ${saleId}`, errorMsg)
    return false
  }

  if (mapChariowStatus(sale.status || sale.payment?.status || '') !== 'succeeded') {
    return false
  }

  const rawSaleAmount = typeof sale.amount === 'object' ? sale.amount?.value : sale.amount
  const paidAmount = Number(rawSaleAmount ?? sale.payment?.amount?.value ?? 0)
  if (paidAmount < expectedAmount) {
    console.error(`[Anti-fraude fallback] Montant insuffisant. Attendu: ${expectedAmount}, Reçu: ${paidAmount}`)
    return false
  }

  const now = new Date()
  const saleCurrency =
    (typeof sale.amount === 'object' ? sale.amount?.currency : undefined) ||
    sale.payment?.amount?.currency ||
    'XOF'

  const { error: upsertErr } = await supabase.from('saas_payments').upsert(
    {
      school_id: schoolId,
      provider_sale_id: saleId,
      amount: paidAmount || expectedAmount,
      currency: saleCurrency,
      status: 'succeeded',
      plan_name: planName,
      plan_price_id: planPriceId || null,
      updated_at: now.toISOString(),
    },
    { onConflict: 'provider_sale_id' },
  )
  if (upsertErr) {
    console.warn('Upsert saas_payments fallback ignoré:', upsertErr.message)
  }

  const activated = await applySchoolAndSubscriptionActivation(supabase, {
    schoolId,
    planName,
    planPriceId: planPriceId || null,
    now,
  })
  if (activated) {
    if (processedFallbackSaleIds.size > 500) {
      processedFallbackSaleIds.clear()
    }
    processedFallbackSaleIds.add(saleId)
  }
  return activated
}
