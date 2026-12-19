'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { isOwnerEmail } from '@/lib/owner'
import {
  DEFAULT_WHATSAPP_QUOTE_NUMBER,
  fetchActivePlansPrices,
  fetchPlatformWhatsAppNumber,
  resolveEffectivePrice,
} from '@/lib/plans'
import { formatSubscriptionPlanLabel, inferPlanDetails } from '@/lib/subscription'
import { fetchAllRows } from '@/lib/supabase/pagination'

export type ActionState = {
  error?: string
  success?: boolean
} | null

async function verifySuperAdmin(supabase: any) {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Non authentifié')

  const { data: isSuperAdmin } = await supabase.rpc('is_super_admin')
  const isOwner = isOwnerEmail(user.email)

  if (!isSuperAdmin && !isOwner) {
    throw new Error("Accès refusé. Vous n'êtes pas un Super Administrateur du SaaS.")
  }

  return user.id
}

export async function getSaaSDashboardMetrics() {
  const MONTH_LABELS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
  const buildEmptyMonthlySeries = () => {
    const now = new Date()
    const series: Array<{ key: string; name: string; total: number }> = []
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      series.push({ key, name: MONTH_LABELS[d.getMonth()], total: 0 })
    }
    return series
  }

  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)
    const adminClient = createAdminClient()

    const twelveMonthsAgo = new Date()
    twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11, 1)
    twelveMonthsAgo.setHours(0, 0, 0, 0)

    const [{ data: schools, error }, plansPrices, { data: payments }] = await Promise.all([
      adminClient
        .from('schools')
        .select(
          'id, subscription_status, subscription_plan, billing_cycle, is_test_school, founder_discount_percent, founder_discount_expires_at',
        ),
      fetchActivePlansPrices(adminClient),
      adminClient
        .from('saas_payments')
        .select('amount, paid_at, created_at')
        .eq('status', 'succeeded')
        .gte('created_at', twelveMonthsAgo.toISOString()),
    ])

    const series = buildEmptyMonthlySeries()
    const seriesMap = new Map(series.map((s) => [s.key, s]))
    for (const p of payments || []) {
      const ts = p.paid_at || p.created_at
      if (!ts) continue
      const d = new Date(ts)
      if (Number.isNaN(d.getTime())) continue
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      const bucket = seriesMap.get(key)
      if (bucket) {
        bucket.total += Math.round(Number(p.amount) || 0)
      }
    }
    const monthlyRevenue = series.map(({ name, total }) => ({ name, total }))

    if (error) {
      console.error('Erreur métriques:', error)
      return { totalSchools: 0, activeSchools: 0, suspendedSchools: 0, mrr: 0, monthlyRevenue }
    }

    const totalSchools = schools?.length || 0
    const activeSchools = schools?.filter((s) => s.subscription_status === 'active').length || 0
    const suspendedSchools = schools?.filter((s) => s.subscription_status === 'suspended').length || 0

    const priceMap = new Map(plansPrices.map((p) => [p.id, p]))

    let mrr = 0
    schools?.forEach((s) => {
      if (s.subscription_status === 'active' && !s.is_test_school) {
        const planKey = s.subscription_plan === 'pro' ? 'pro' : s.subscription_plan === 'starter' ? 'standard' : null
        if (!planKey) return

        const cycle = s.billing_cycle === 'yearly' ? 'yearly' : 'monthly'
        const priceRow = priceMap.get(`${planKey}_${cycle}`) || priceMap.get(`${planKey}_monthly`)
        if (!priceRow) return

        const effective = resolveEffectivePrice(
          priceRow.prix,
          s.founder_discount_percent,
          s.founder_discount_expires_at,
        )
        mrr += cycle === 'yearly' ? Math.round(effective.finalPrice / 12) : effective.finalPrice
      }
    })

    return { totalSchools, activeSchools, suspendedSchools, mrr, monthlyRevenue }
  } catch (err: any) {
    console.error('Erreur getSaaSDashboardMetrics:', err)
    return {
      totalSchools: 0,
      activeSchools: 0,
      suspendedSchools: 0,
      mrr: 0,
      monthlyRevenue: buildEmptyMonthlySeries().map(({ name, total }) => ({ name, total })),
    }
  }
}

export async function getAllSchools() {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)
    const adminClient = createAdminClient()

    const { data: schools, error: schoolsError } = await adminClient
      .from('schools')
      .select('*')
      .order('created_at', { ascending: false })

    if (schoolsError) {
      console.error('Erreur récupération écoles:', schoolsError)
      return []
    }

    if (!schools || schools.length === 0) {
      return []
    }

    try {
      const schoolIds = schools.map((s) => s.id)
      const [{ data: subscriptions }, studentRows] = await Promise.all([
        adminClient
          .from('saas_subscriptions')
          .select('school_id, status, current_period_end, plan_name, plan_price_id, updated_at')
          .in('school_id', schoolIds)
          .order('updated_at', { ascending: false }),
        fetchAllRows<{ school_id: string }>((from, to) =>
          adminClient
            .from('students')
            .select('school_id')
            .in('school_id', schoolIds)
            .order('id')
            .range(from, to),
        ),
      ])

      const subMap = new Map<string, any>()
      subscriptions?.forEach((sub) => {
        if (!subMap.has(sub.school_id)) {
          subMap.set(sub.school_id, sub)
        }
      })

      const countMap = new Map<string, number>()
      studentRows.forEach((row) => {
        if (row.school_id) {
          countMap.set(row.school_id, (countMap.get(row.school_id) || 0) + 1)
        }
      })

      return schools.map((school) => ({
        ...school,
        saas_subscriptions: subMap.get(school.id) || null,
        students_count: countMap.get(school.id) || 0,
      }))
    } catch (subErr) {
      console.warn('Impossible de charger saas_subscriptions:', subErr)
      return schools
    }
  } catch (err: any) {
    console.error('Erreur getAllSchools:', err)
    return []
  }
}

export async function getPlatformSettingsForSuperAdmin() {
  const supabase = await createClient()
  await verifySuperAdmin(supabase)
  const whatsappNumber = await fetchPlatformWhatsAppNumber(supabase)
  return { whatsappNumber }
}

export async function updatePlatformWhatsAppNumber(whatsappNumber: string): Promise<ActionState> {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)

    const digits = (whatsappNumber || '').replace(/[^0-9]/g, '')
    if (!digits || digits.length < 8) {
      return { error: 'Numéro WhatsApp invalide (indiquez l’indicatif pays, ex: 22892102868).' }
    }

    const admin = createAdminClient()
    const { error } = await admin.from('saas_settings').upsert(
      {
        key: 'premium_whatsapp_number',
        value: digits || DEFAULT_WHATSAPP_QUOTE_NUMBER,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    )

    if (error) throw new Error(error.message)

    revalidatePath('/super_admin/ecoles')
    revalidatePath('/admin/abonnement')
    revalidatePath('/')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function updateSchoolOverrides(
  schoolId: string,
  payload: {
    isTestSchool: boolean
    studentLimitOverride: number | null
    founderDiscountPercent: number | null
    founderDiscountDays: number | null
    overrideNotes?: string | null
  },
): Promise<ActionState> {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)

    const limitVal =
      payload.studentLimitOverride && payload.studentLimitOverride > 0
        ? Math.round(payload.studentLimitOverride)
        : null

    const discountVal =
      payload.founderDiscountPercent && payload.founderDiscountPercent > 0
        ? Math.min(100, Math.round(payload.founderDiscountPercent))
        : null

    const discountExpiresAt =
      discountVal && payload.founderDiscountDays && payload.founderDiscountDays > 0
        ? new Date(Date.now() + payload.founderDiscountDays * 24 * 60 * 60 * 1000).toISOString()
        : null

    const admin = createAdminClient()
    const { error } = await admin
      .from('schools')
      .update({
        is_test_school: Boolean(payload.isTestSchool),
        student_limit_override: limitVal,
        founder_discount_percent: discountVal,
        founder_discount_expires_at: discountExpiresAt,
        override_notes: payload.overrideNotes?.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', schoolId)

    if (error) throw new Error(`Erreur lors de la mise à jour de la dérogation: ${error.message}`)

    revalidatePath('/super_admin/ecoles')
    revalidatePath('/super_admin')
    revalidatePath('/admin', 'layout')
    revalidatePath('/admin/abonnement')
    revalidatePath('/admin/eleves')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function toggleSchoolStatus(schoolId: string, currentStatus: string): Promise<ActionState> {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)

    const newStatus = currentStatus === 'active' ? 'suspended' : 'active'
    const admin = createAdminClient()

    const { error } = await admin
      .from('schools')
      .update({ subscription_status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', schoolId)

    if (error) throw new Error(`Erreur lors de la mise à jour: ${error.message}`)

    revalidatePath('/super_admin/ecoles')
    revalidatePath('/super_admin')
    revalidatePath('/admin')
    revalidatePath('/enseignant')
    revalidatePath('/parent')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function reactivateOrExtendSchool(schoolId: string, days: number = 30): Promise<ActionState> {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)

    const admin = createAdminClient()
    const now = new Date()

    const { error } = await admin
      .from('schools')
      .update({ subscription_status: 'active', updated_at: now.toISOString() })
      .eq('id', schoolId)

    if (error) throw new Error(`Erreur lors de la mise à jour: ${error.message}`)

    try {
      const { data: existingSub } = await admin
        .from('saas_subscriptions')
        .select('id, current_period_end')
        .eq('school_id', schoolId)
        .maybeSingle()

      const baseDate =
        existingSub?.current_period_end && new Date(existingSub.current_period_end) > now
          ? new Date(existingSub.current_period_end)
          : now
      const newPeriodEnd = new Date(baseDate.getTime() + Math.max(1, days) * 24 * 60 * 60 * 1000)

      if (existingSub?.id) {
        await admin
          .from('saas_subscriptions')
          .update({
            status: 'active',
            current_period_end: newPeriodEnd.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq('id', existingSub.id)
      }
    } catch {
      // Non bloquant
    }

    revalidatePath('/super_admin/ecoles')
    revalidatePath('/super_admin')
    revalidatePath('/admin', 'layout')
    revalidatePath('/admin/abonnement')
    revalidatePath('/admin/eleves')
    revalidatePath('/enseignant')
    revalidatePath('/parent')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}

export async function updateSchoolPlan(schoolId: string, newPlan: string): Promise<ActionState> {
  try {
    const supabase = await createClient()
    await verifySuperAdmin(supabase)

    const admin = createAdminClient()
    const now = new Date()
    const isResetToTrial = newPlan === 'trial'
    const planDetails = inferPlanDetails(isResetToTrial ? 'standard_monthly' : newPlan)
    const nextPlanName = isResetToTrial
      ? 'Essai Gratuit'
      : formatSubscriptionPlanLabel(newPlan, 'active')
    const nextSubStatus = isResetToTrial ? 'trial' : 'active'

    const { data: schoolRow } = await admin
      .from('schools')
      .select('student_limit_override')
      .eq('id', schoolId)
      .maybeSingle()

    const effectiveMaxStudents =
      typeof schoolRow?.student_limit_override === 'number' && schoolRow.student_limit_override > 0
        ? schoolRow.student_limit_override
        : planDetails.maxStudents

    const { error } = await admin
      .from('schools')
      .update({
        subscription_status: 'active',
        subscription_plan: planDetails.subscriptionPlan,
        max_students: effectiveMaxStudents,
        billing_cycle: planDetails.periode,
        updated_at: now.toISOString(),
      })
      .eq('id', schoolId)

    if (error) throw new Error(`Erreur lors de la mise à jour: ${error.message}`)

    try {
      const { data: existingSub } = await admin
        .from('saas_subscriptions')
        .select('id, current_period_end')
        .eq('school_id', schoolId)
        .limit(1)
        .maybeSingle()

      const targetEndDate = isResetToTrial
        ? new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
        : new Date(
            now.getTime() + (planDetails.monthsToAdd >= 12 ? 365 : 30) * 24 * 60 * 60 * 1000,
          )

      if (existingSub?.id) {
        await admin
          .from('saas_subscriptions')
          .update({
            status: nextSubStatus,
            plan_name: nextPlanName,
            plan_price_id: isResetToTrial ? null : newPlan,
            scheduled_plan: null,
            scheduled_plan_price_id: null,
            scheduled_starts_at: null,
            scheduled_period_end: null,
            current_period_end: targetEndDate.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq('id', existingSub.id)
      } else {
        await admin.from('saas_subscriptions').insert({
          school_id: schoolId,
          status: nextSubStatus,
          plan_name: nextPlanName,
          plan_price_id: isResetToTrial ? null : newPlan,
          current_period_end: targetEndDate.toISOString(),
        })
      }
    } catch {
      // Non bloquant
    }

    revalidatePath('/super_admin/ecoles')
    revalidatePath('/super_admin')
    revalidatePath('/admin', 'layout')
    revalidatePath('/admin/abonnement')
    revalidatePath('/admin/eleves')
    return { success: true }
  } catch (err: any) {
    return { error: err.message }
  }
}
