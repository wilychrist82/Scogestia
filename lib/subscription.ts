import type { SupabaseClient } from '@supabase/supabase-js'
import {
  addMonthsSafe,
  type BillingPeriod,
  type CanonicalPlanKey,
  LICENSE_GRACE_PERIOD_DAYS,
  normalizePlanKey,
  PLAN_DEFINITIONS,
  type PlanFeatureKey,
  planHasFeature,
  PRO_MAX_STUDENTS,
  resolveDbSubscriptionPlan,
  STANDARD_MAX_STUDENTS,
  UNLIMITED_MAX_STUDENTS,
} from '@/lib/plans'

export { addMonthsSafe }

/**
 * Utilitaire centralisé de gestion des abonnements SaaS, grâce 7j, lecture seule et quotas Scogestia
 */

export type SubscriptionStatus = {
  isExpired: boolean
  isTrialExpired: boolean
  isHardBlocked: boolean
  isInGracePeriod: boolean
  graceDaysRemaining: number
  isReadOnly: boolean
  isTestSchool: boolean
  daysRemaining: number
  planName: string
  planKey: CanonicalPlanKey
  billingPeriod: BillingPeriod
  status: 'active' | 'trial' | 'grace' | 'expired'
  maxStudents: number
  isPro: boolean
  isPremium: boolean
  features: PlanFeatureKey[]
  currentPeriodEnd: string | null
  scheduledPlan: CanonicalPlanKey | null
  scheduledStartsAt: string | null
  founderDiscountPercent: number | null
  founderDiscountExpiresAt: string | null
  transientError?: boolean
}

export type PlanDetails = {
  subscriptionPlan: 'starter' | 'pro' | 'premium'
  planKey: CanonicalPlanKey
  periode: BillingPeriod
  maxStudents: number
  monthsToAdd: number
  isPro: boolean
}

/**
 * Déduit la formule, la période, le quota d'élèves et la durée depuis un nom de plan ou identifiant produit.
 */
export function inferPlanDetails(planName?: string | null): PlanDetails {
  const normalized = (planName || '').trim().toLowerCase()
  const isYearly =
    normalized.includes('yearly') ||
    normalized.includes('annuel') ||
    normalized.includes('annual') ||
    normalized.includes('12 mois') ||
    normalized.includes('1 an')
  const periode: BillingPeriod = isYearly ? 'yearly' : 'monthly'
  const monthsToAdd = isYearly ? 12 : 1

  const planKey = normalizePlanKey(normalized)
  const planDef = PLAN_DEFINITIONS[planKey]

  return {
    subscriptionPlan: resolveDbSubscriptionPlan(planKey),
    planKey,
    periode,
    maxStudents: planDef.maxStudents,
    monthsToAdd,
    isPro: planKey === 'pro' || planKey === 'premium',
  }
}

export type PlanTierKey = 'trial' | 'standard' | 'pro' | 'premium'

/**
 * Identifie la formule canonique d'un abonnement pour l'interface et la facturation.
 */
export function getPlanTierKey(planName?: string | null, status?: string | null): PlanTierKey {
  const normalized = (planName || '').toLowerCase()
  if (status === 'trial' || (status !== 'active' && status !== 'grace' && /\b(essai|trial)\b/.test(normalized))) {
    return 'trial'
  }
  return normalizePlanKey(planName)
}

/**
 * Libellé officiel propre affiché dans les tableaux de bord et l'historique de facturation.
 */
export function formatSubscriptionPlanLabel(planName?: string | null, status?: string | null): string {
  const normalized = (planName || '').toLowerCase()
  const tier = getPlanTierKey(planName, status)
  const isYearly =
    normalized.includes('yearly') ||
    normalized.includes('annuel') ||
    normalized.includes('annual')

  switch (tier) {
    case 'trial':
      return 'Essai Gratuit'
    case 'premium':
      return 'Plan Premium'
    case 'pro':
      return isYearly ? 'Plan Pro (Annuel)' : 'Plan Pro'
    case 'standard':
    default:
      return isYearly ? 'Plan Standard (Annuel)' : 'Plan Standard'
  }
}

/**
 * Récupère le statut complet d'abonnement d'un établissement en réconciliant
 * `schools` (dérogations, école test, tarif fondateur) et `saas_subscriptions` (échéance, grâce 7j, rétrogradation planifiée).
 */
export async function getSchoolSubscriptionStatus(
  supabase: SupabaseClient | any,
  schoolId: string,
  nowMs: number = Date.now(),
): Promise<SubscriptionStatus> {
  const buildResult = (partial: Partial<SubscriptionStatus> & Pick<SubscriptionStatus, 'planKey' | 'status'>): SubscriptionStatus => {
    const planDef = PLAN_DEFINITIONS[partial.planKey]
    return {
      isExpired: false,
      isTrialExpired: false,
      isHardBlocked: false,
      isInGracePeriod: false,
      graceDaysRemaining: 0,
      isReadOnly: false,
      isTestSchool: false,
      daysRemaining: 0,
      planName: planDef.name,
      billingPeriod: 'monthly',
      maxStudents: planDef.maxStudents,
      isPro: partial.planKey === 'pro' || partial.planKey === 'premium',
      isPremium: partial.planKey === 'premium',
      features: [...planDef.features],
      currentPeriodEnd: null,
      scheduledPlan: null,
      scheduledStartsAt: null,
      founderDiscountPercent: null,
      founderDiscountExpiresAt: null,
      transientError: false,
      ...partial,
    }
  }

  // 1. Vérifier le statut directement depuis la table schools
  const { data: school, error: schoolError } = await supabase
    .from('schools')
    .select(
      'id, name, subscription_status, subscription_plan, max_students, is_test_school, student_limit_override, founder_discount_percent, founder_discount_expires_at, created_at',
    )
    .eq('id', schoolId)
    .maybeSingle()

  if (schoolError && !school) {
    console.error('[Subscription] Erreur passagère lors de la lecture de schools:', schoolError.message || schoolError)
    return buildResult({
      planKey: 'standard',
      status: 'active',
      isExpired: false,
      isTrialExpired: false,
      isHardBlocked: false,
      isReadOnly: false,
      daysRemaining: 30,
      planName: 'Plan Standard',
      transientError: true,
    })
  }

  if (!school) {
    return buildResult({
      planKey: 'standard',
      status: 'expired',
      isExpired: true,
      isTrialExpired: false,
      isHardBlocked: true,
      isReadOnly: true,
      daysRemaining: 0,
      planName: 'Plan Standard',
    })
  }

  const isTestSchool = Boolean(school.is_test_school)
  const limitOverride =
    typeof school.student_limit_override === 'number' && school.student_limit_override > 0
      ? school.student_limit_override
      : null
  const founderDiscountPercent =
    typeof school.founder_discount_percent === 'number' && school.founder_discount_percent > 0
      ? school.founder_discount_percent
      : null
  const founderDiscountExpiresAt = school.founder_discount_expires_at || null

  // Écoles de test existantes : conservent leur accès complet sans être facturées ni bloquées
  if (isTestSchool) {
    return buildResult({
      planKey: 'premium',
      status: 'active',
      isExpired: false,
      isInGracePeriod: false,
      graceDaysRemaining: 0,
      isReadOnly: false,
      isTestSchool: true,
      daysRemaining: 365,
      planName: 'École Test (Accès Préservé)',
      maxStudents: limitOverride ?? UNLIMITED_MAX_STUDENTS,
      isPro: true,
      isPremium: true,
      founderDiscountPercent,
      founderDiscountExpiresAt,
    })
  }

  const schoolPlan = school.subscription_plan || 'starter'
  const schoolPlanDefaults = inferPlanDetails(schoolPlan)
  const baseMaxFromSchool = limitOverride ?? schoolPlanDefaults.maxStudents

  if (school.subscription_status === 'suspended') {
    return buildResult({
      planKey: schoolPlanDefaults.planKey,
      status: 'expired',
      isExpired: true,
      isTrialExpired: false,
      isHardBlocked: true,
      isReadOnly: true,
      daysRemaining: 0,
      planName: schoolPlan,
      maxStudents: baseMaxFromSchool,
      founderDiscountPercent,
      founderDiscountExpiresAt,
    })
  }

  // 2. Consulter saas_subscriptions pour contrôler l'échéance réelle, la grâce 7j et les changements planifiés
  try {
    const { data: sub } = await supabase
      .from('saas_subscriptions')
      .select(
        'status, current_period_end, plan_name, plan_price_id, scheduled_plan, scheduled_plan_price_id, scheduled_starts_at, scheduled_period_end',
      )
      .eq('school_id', schoolId)
      .maybeSingle()

    const isSubscriptionRecord =
      Boolean(sub) &&
      (Object.prototype.hasOwnProperty.call(sub, 'current_period_end') ||
        Object.prototype.hasOwnProperty.call(sub, 'plan_name') ||
        sub.status === 'trial' ||
        sub.status === 'expired')

    if (isSubscriptionRecord && sub) {
      let resolvedPlanName = sub.plan_name || schoolPlan
      let effectiveEndIso: string | null = sub.current_period_end || null
      let subStatusRaw: string = sub.status || 'active'
      let scheduledPlan: CanonicalPlanKey | null = sub.scheduled_plan
        ? normalizePlanKey(sub.scheduled_plan)
        : null
      let scheduledStartsAt: string | null = sub.scheduled_starts_at || null

      // Si un passage Pro -> Standard était planifié pour l'échéance et que celle-ci est atteinte
      if (
        sub.scheduled_plan &&
        sub.scheduled_starts_at &&
        nowMs >= new Date(sub.scheduled_starts_at).getTime()
      ) {
        resolvedPlanName = sub.scheduled_plan_price_id || sub.scheduled_plan
        effectiveEndIso = sub.scheduled_period_end || effectiveEndIso
        subStatusRaw = 'active'
        scheduledPlan = null
        scheduledStartsAt = null
      }

      const meta = inferPlanDetails(resolvedPlanName)
      const resolvedMaxStudents = limitOverride ?? meta.maxStudents
      const isTrial = subStatusRaw === 'trial'
      const looksLikeTrialPlan = /\b(essai|trial)\b/i.test(resolvedPlanName || '')

      if (subStatusRaw === 'expired') {
        const endMs = effectiveEndIso ? new Date(effectiveEndIso).getTime() : NaN
        const msPast = Number.isFinite(endMs) ? Math.max(0, nowMs - endMs) : LICENSE_GRACE_PERIOD_DAYS * 86400_000 + 1
        const graceWindowMs = LICENSE_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000
        if (!isTrial && !looksLikeTrialPlan && Number.isFinite(endMs) && msPast > 0 && msPast <= graceWindowMs) {
          const graceDaysRemaining = Math.max(1, Math.ceil((graceWindowMs - msPast) / 86400_000))
          return buildResult({
            planKey: meta.planKey,
            billingPeriod: meta.periode,
            status: 'grace',
            isExpired: true,
            isTrialExpired: false,
            isHardBlocked: false,
            isInGracePeriod: true,
            graceDaysRemaining,
            isReadOnly: false,
            daysRemaining: 0,
            planName: resolvedPlanName,
            maxStudents: resolvedMaxStudents,
            currentPeriodEnd: effectiveEndIso,
            scheduledPlan,
            scheduledStartsAt,
            founderDiscountPercent,
            founderDiscountExpiresAt,
          })
        }

        return buildResult({
          planKey: meta.planKey,
          billingPeriod: meta.periode,
          status: 'expired',
          isExpired: true,
          isTrialExpired: looksLikeTrialPlan,
          isHardBlocked: looksLikeTrialPlan,
          isInGracePeriod: false,
          graceDaysRemaining: 0,
          isReadOnly: true,
          daysRemaining: 0,
          planName: resolvedPlanName,
          maxStudents: resolvedMaxStudents,
          currentPeriodEnd: effectiveEndIso,
          scheduledPlan,
          scheduledStartsAt,
          founderDiscountPercent,
          founderDiscountExpiresAt,
        })
      }

      if (effectiveEndIso) {
        const msRemaining = new Date(effectiveEndIso).getTime() - nowMs
        if (Number.isFinite(msRemaining)) {
          if (msRemaining <= 0) {
            const msPast = Math.abs(msRemaining)
            const graceWindowMs = LICENSE_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000

            // Fin d'essai gratuit de 14 jours => expiré (paywall bloquant hors /admin/abonnement)
            if (isTrial) {
              return buildResult({
                planKey: meta.planKey,
                billingPeriod: meta.periode,
                status: 'expired',
                isExpired: true,
                isTrialExpired: true,
                isHardBlocked: true,
                isInGracePeriod: false,
                graceDaysRemaining: 0,
                isReadOnly: true,
                daysRemaining: 0,
                planName: resolvedPlanName,
                maxStudents: resolvedMaxStudents,
                currentPeriodEnd: effectiveEndIso,
                founderDiscountPercent,
                founderDiscountExpiresAt,
              })
            }

            // Licence payante expirée : 7 jours de grâce avec bandeau d'avertissement, puis lecture seule
            if (msPast <= graceWindowMs) {
              const graceDaysRemaining = Math.max(1, Math.ceil((graceWindowMs - msPast) / 86400_000))
              return buildResult({
                planKey: meta.planKey,
                billingPeriod: meta.periode,
                status: 'grace',
                isExpired: true,
                isInGracePeriod: true,
                graceDaysRemaining,
                isReadOnly: false,
                daysRemaining: 0,
                planName: resolvedPlanName,
                maxStudents: resolvedMaxStudents,
                currentPeriodEnd: effectiveEndIso,
                scheduledPlan,
                scheduledStartsAt,
                founderDiscountPercent,
                founderDiscountExpiresAt,
              })
            }

            return buildResult({
              planKey: meta.planKey,
              billingPeriod: meta.periode,
              status: 'expired',
              isExpired: true,
              isInGracePeriod: false,
              graceDaysRemaining: 0,
              isReadOnly: true,
              daysRemaining: 0,
              planName: resolvedPlanName,
              maxStudents: resolvedMaxStudents,
              currentPeriodEnd: effectiveEndIso,
              scheduledPlan,
              scheduledStartsAt,
              founderDiscountPercent,
              founderDiscountExpiresAt,
            })
          }

          const daysRemaining = Math.max(1, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)))
          return buildResult({
            planKey: meta.planKey,
            billingPeriod: meta.periode,
            status: isTrial ? 'trial' : 'active',
            isExpired: false,
            isInGracePeriod: false,
            graceDaysRemaining: 0,
            isReadOnly: false,
            daysRemaining,
            planName: resolvedPlanName,
            maxStudents: resolvedMaxStudents,
            currentPeriodEnd: effectiveEndIso,
            scheduledPlan,
            scheduledStartsAt,
            founderDiscountPercent,
            founderDiscountExpiresAt,
          })
        }
      }

      return buildResult({
        planKey: meta.planKey,
        billingPeriod: meta.periode,
        status: isTrial ? 'trial' : 'active',
        isExpired: false,
        daysRemaining: 30,
        planName: resolvedPlanName,
        maxStudents: resolvedMaxStudents,
        currentPeriodEnd: effectiveEndIso,
        scheduledPlan,
        scheduledStartsAt,
        founderDiscountPercent,
        founderDiscountExpiresAt,
      })
    }
  } catch {
    // Fallback tolérant si la table ou le mock de test ne fournit pas saas_subscriptions
  }

  // Fallback si aucune entrée saas_subscriptions n'existe
  const legacyMax =
    limitOverride ??
    (typeof school.max_students === 'number' && school.max_students > 0
      ? school.max_students === 200 && schoolPlanDefaults.planKey === 'standard'
        ? STANDARD_MAX_STUDENTS
        : school.max_students === 500 && schoolPlanDefaults.planKey === 'pro'
          ? PRO_MAX_STUDENTS
          : school.max_students
      : schoolPlanDefaults.maxStudents)

  return buildResult({
    planKey: schoolPlanDefaults.planKey,
    billingPeriod: schoolPlanDefaults.periode,
    status: 'active',
    isExpired: false,
    daysRemaining: 30,
    planName: schoolPlan,
    maxStudents: legacyMax,
    founderDiscountPercent,
    founderDiscountExpiresAt,
  })
}

/**
 * Seuil d'alerte avant expiration (en jours restants) :
 * Pour un essai gratuit de 14 jours, `daysRemaining <= 3` correspond exactement aux jours 12, 13 et 14.
 */
export const TRIAL_WARNING_DAYS_THRESHOLD = 3

export type SubscriptionBannerState = {
  showBanner: boolean
  variant: 'expired' | 'grace' | 'readonly' | 'warning' | null
  message: string
  ctaLabel: string
}

/**
 * Calcule l'état du bandeau d'expiration / pré-expiration / période de grâce / lecture seule.
 */
export function getSubscriptionBannerState(
  subStatus: Pick<
    SubscriptionStatus,
    'isExpired' | 'daysRemaining' | 'status' | 'isInGracePeriod' | 'graceDaysRemaining' | 'isReadOnly'
  > & { isTrialExpired?: boolean; isHardBlocked?: boolean },
): SubscriptionBannerState {
  if (subStatus.isInGracePeriod) {
    const gDays = Math.max(1, subStatus.graceDaysRemaining)
    const dayWord = `jour${gDays > 1 ? 's' : ''}`
    return {
      showBanner: true,
      variant: 'grace',
      message: `Votre licence est expirée. Période de grâce active : ${gDays} ${dayWord} restant(s) avant le passage en lecture seule.`,
      ctaLabel: 'Renouveler',
    }
  }

  if (subStatus.isTrialExpired || subStatus.isHardBlocked) {
    return {
      showBanner: true,
      variant: 'expired',
      message:
        "Votre période d'essai ou abonnement a expiré. Veuillez souscrire à un abonnement afin de poursuivre correctement l'utilisation.",
      ctaLabel: "S'abonner",
    }
  }

  if (subStatus.isReadOnly && subStatus.status !== 'trial') {
    if (subStatus.graceDaysRemaining === 0 && subStatus.isExpired) {
      return {
        showBanner: true,
        variant: 'readonly',
        message:
          'Licence expirée (délai de grâce de 7 jours dépassé) : compte en mode lecture seule. Consultation autorisée, aucune création ou modification possible. Vos données sont conservées.',
        ctaLabel: 'Réactiver',
      }
    }
  }

  if (subStatus.isExpired) {
    return {
      showBanner: true,
      variant: 'expired',
      message:
        "Votre période d'essai ou abonnement a expiré. Veuillez souscrire à un abonnement afin de poursuivre correctement l'utilisation.",
      ctaLabel: "S'abonner",
    }
  }

  if (subStatus.daysRemaining <= TRIAL_WARNING_DAYS_THRESHOLD) {
    const dayWord = `jour${subStatus.daysRemaining > 1 ? 's' : ''}`
    const message =
      subStatus.status === 'trial'
        ? `Votre essai gratuit expire dans ${subStatus.daysRemaining} ${dayWord}. Veuillez souscrire à un abonnement afin de poursuivre correctement l'utilisation.`
        : `Votre abonnement expire dans ${subStatus.daysRemaining} ${dayWord}. Pensez à le renouveler pour poursuivre sans interruption.`
    return {
      showBanner: true,
      variant: 'warning',
      message,
      ctaLabel: subStatus.status === 'trial' ? "S'abonner" : 'Renouveler',
    }
  }

  return {
    showBanner: false,
    variant: null,
    message: '',
    ctaLabel: '',
  }
}

/**
 * Vérifie si l'établissement peut accéder (et le cas échéant modifier) sans blocage d'abonnement.
 */
export async function assertActiveSubscription(
  supabase: SupabaseClient | any,
  schoolId: string,
): Promise<SubscriptionStatus> {
  const status = await getSchoolSubscriptionStatus(supabase, schoolId)
  if (status.transientError) {
    throw new Error(
      'Vérification de votre compte temporairement indisponible. Veuillez vérifier votre connexion et réessayer dans quelques secondes.',
    )
  }
  if (status.isReadOnly || (status.isExpired && !status.isInGracePeriod)) {
    throw new Error(
      "Abonnement requis : Votre période d'essai ou votre abonnement a expiré (mode lecture seule). Veuillez renouveler votre accès depuis l'espace Abonnement.",
    )
  }
  return status
}

/**
 * Vérifie que l'établissement n'est ni suspendu ni passé en mode lecture seule (après la grâce de 7 jours).
 */
export async function assertSchoolWritable(
  supabase: SupabaseClient | any,
  schoolId: string,
): Promise<SubscriptionStatus> {
  return assertActiveSubscription(supabase, schoolId)
}

/**
 * Vérifie côté serveur qu'une école dispose de la fonctionnalité demandée ET n'est pas en lecture seule (pour les écritures).
 */
export async function assertSchoolFeatureAccess(
  supabase: SupabaseClient | any,
  schoolId: string,
  feature: PlanFeatureKey,
  options: { requireWritable?: boolean } = {},
): Promise<SubscriptionStatus> {
  const status = await getSchoolSubscriptionStatus(supabase, schoolId)
  if (status.transientError) {
    throw new Error(
      'Vérification de votre compte temporairement indisponible. Veuillez réessayer dans quelques secondes.',
    )
  }
  if (!status.isTestSchool && !planHasFeature(status.planKey, feature)) {
    throw new Error(
      'Fonctionnalité réservée au Plan Pro ou Premium. Passez au Plan Pro depuis /admin/abonnement pour débloquer ce module.',
    )
  }
  if (options.requireWritable && (status.isReadOnly || (status.isExpired && !status.isInGracePeriod))) {
    throw new Error(
      'Mode lecture seule : votre licence est expirée. Renouvelez votre abonnement pour effectuer des modifications.',
    )
  }
  return status
}
