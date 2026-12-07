import React from 'react'
import { getRequestAdminContext, getRequestSubscriptionStatus } from '@/lib/auth/request-context'
import { planHasFeature, type PlanFeatureKey } from '@/lib/plans'
import { formatSubscriptionPlanLabel, getSchoolSubscriptionStatus } from '@/lib/subscription'
import { PlanFeatureLockedScreen } from '@/components/shared/PlanFeatureLockedScreen'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Garde SSR pour les pages de l'espace Admin.
 * Refuse l'accès direct par URL si le plan de l'école n'autorise pas la fonctionnalité.
 */
export async function checkAdminFeatureGate(
  feature: PlanFeatureKey,
): Promise<React.ReactElement | null> {
  const ctx = await getRequestAdminContext()
  if (!ctx?.user || ctx.isPrivileged || !ctx.roleData?.school_id) {
    return null
  }

  const subStatus = await getRequestSubscriptionStatus(ctx.roleData.school_id)
  if (subStatus.isTestSchool || planHasFeature(subStatus.planKey, feature)) {
    return null
  }

  return React.createElement(PlanFeatureLockedScreen, {
    feature,
    currentPlanLabel: formatSubscriptionPlanLabel(subStatus.planName, subStatus.status),
    showUpgradeCta: true,
  })
}

/**
 * Garde SSR pour les pages de l'espace Enseignant.
 */
export async function checkSchoolFeatureGate(
  supabase: SupabaseClient | any,
  schoolId: string,
  feature: PlanFeatureKey,
  options: { showUpgradeCta?: boolean } = {},
): Promise<React.ReactElement | null> {
  const subStatus = await getSchoolSubscriptionStatus(supabase, schoolId)
  if (subStatus.isTestSchool || planHasFeature(subStatus.planKey, feature)) {
    return null
  }

  return React.createElement(PlanFeatureLockedScreen, {
    feature,
    currentPlanLabel: formatSubscriptionPlanLabel(subStatus.planName, subStatus.status),
    showUpgradeCta: options.showUpgradeCta ?? false,
  })
}
