import type { SupabaseClient } from '@supabase/supabase-js'

export type CanonicalPlanKey = 'standard' | 'pro' | 'premium'
export type BillingPeriod = 'monthly' | 'yearly'

export type PlanFeatureKey =
  // Standard
  | 'students_management'
  | 'classes_management'
  | 'fees_payments'
  | 'auto_receipts'
  | 'grades_bulletins'
  | 'timetables_attendance'
  | 'parent_portal'
  | 'chat_email_support'
  // Pro
  | 'school_cards'
  | 'homework'
  | 'communication'
  | 'push_notifications'
  | 'teacher_portal_full'
  | 'hr_payroll'
  | 'multi_campus'
  | 'advanced_analytics'
  | 'unpaid_alerts'
  | 'team_onboarding'
  | 'whatsapp_priority_support'
  // Premium
  | 'unlimited_students'
  | 'dedicated_server'
  | 'custom_branding'
  | 'priority_support_24_7'
  | 'custom_onboarding'

export type PlanPriceRow = {
  id: string
  plan: 'standard' | 'pro'
  periode: BillingPeriod
  prix: number
  duree_en_mois: number
  limite_eleves: number
  chariow_product_id?: string | null
  active: boolean
}

export type PlanDefinition = {
  id: CanonicalPlanKey
  name: string
  tagline: string
  maxStudents: number
  features: PlanFeatureKey[]
  highlights: string[]
}

export const STANDARD_MAX_STUDENTS = 150
export const PRO_MAX_STUDENTS = 400
export const UNLIMITED_MAX_STUDENTS = 999999
export const LICENSE_GRACE_PERIOD_DAYS = 7
export const DEFAULT_WHATSAPP_QUOTE_NUMBER = '22892102868'

const STANDARD_FEATURES: PlanFeatureKey[] = [
  'students_management',
  'classes_management',
  'fees_payments',
  'auto_receipts',
  'grades_bulletins',
  'timetables_attendance',
  'parent_portal',
  'chat_email_support',
]

const PRO_ONLY_FEATURES: PlanFeatureKey[] = [
  'school_cards',
  'homework',
  'communication',
  'push_notifications',
  'teacher_portal_full',
  'hr_payroll',
  'multi_campus',
  'advanced_analytics',
  'unpaid_alerts',
  'team_onboarding',
  'whatsapp_priority_support',
]

const PREMIUM_ONLY_FEATURES: PlanFeatureKey[] = [
  'unlimited_students',
  'dedicated_server',
  'custom_branding',
  'priority_support_24_7',
  'custom_onboarding',
]

export const PLAN_DEFINITIONS: Record<CanonicalPlanKey, PlanDefinition> = {
  standard: {
    id: 'standard',
    name: 'Plan Standard',
    tagline: 'Pour les petites écoles',
    maxStudents: STANDARD_MAX_STUDENTS,
    features: [...STANDARD_FEATURES],
    highlights: [
      "Jusqu'à 150 élèves",
      'Gestion des inscriptions et des classes',
      'Suivi de la comptabilité et des paiements des frais de scolarité',
      'Génération automatique des reçus',
      'Saisie des notes et bulletins scolaires',
      'Emplois du temps et registre des présences',
      'Portail Parents (notes et absences)',
      'Support par chat / e-mail',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Plan Pro',
    tagline: 'Tout le Standard, plus :',
    maxStudents: PRO_MAX_STUDENTS,
    features: [...STANDARD_FEATURES, ...PRO_ONLY_FEATURES],
    highlights: [
      "Jusqu'à 400 élèves",
      'Génération automatique des cartes scolaires',
      "Devoirs à la maison publiés par les enseignants dans l'espace parents",
      "Communication parents / enseignants / administration dans l'application",
      'Notifications push illimitées avec alerte sonore (aucun frais de SMS)',
      'Espace enseignant complet',
      'Gestion des ressources humaines et de la paie',
      'Gestion multi-campus / multi-sites',
      'Tableaux de bord et analytics avancés (recouvrement, effectifs, présences)',
      'Suivi des impayés et alertes',
      "Accompagnement et formation de l'équipe",
      'Support prioritaire WhatsApp',
    ],
  },
  premium: {
    id: 'premium',
    name: 'Plan Premium',
    tagline: 'Pour les grands établissements et groupes scolaires',
    maxStudents: UNLIMITED_MAX_STUDENTS,
    features: [...STANDARD_FEATURES, ...PRO_ONLY_FEATURES, ...PREMIUM_ONLY_FEATURES],
    highlights: [
      "Nombre d'élèves illimité",
      'Déploiement sécurisé sur serveur dédié',
      "Personnalisation avancée de l'interface (logo, couleurs, nom de domaine)",
      'Support technique prioritaire 24/7 (WhatsApp / appel)',
      'Accompagnement sur mesure',
    ],
  },
}

export const PRO_FEATURE_LABELS: Partial<Record<PlanFeatureKey, { title: string; description: string }>> = {
  school_cards: {
    title: 'Cartes scolaires automatiques',
    description:
      'Générez et imprimez en masse des cartes scolaires officielles avec photo et QR code pour tous vos élèves.',
  },
  homework: {
    title: 'Cahier de devoirs numérique',
    description:
      "Publiez les devoirs à la maison par classe avec pièces jointes et notifications vers l'espace parents.",
  },
  communication: {
    title: 'Communication intégrée & Annonces',
    description:
      'Échangez en direct entre administration, enseignants et parents avec annonces officielles dans l’application.',
  },
  push_notifications: {
    title: "Notifications push dans l'application",
    description:
      'Envoyez des notifications push illimitées avec alerte sonore aux parents et enseignants sans frais de SMS.',
  },
  hr_payroll: {
    title: 'Ressources humaines & Paie',
    description:
      'Gérez votre personnel, leurs rôles, invitations sécurisées, affectations de classes et suivi RH/paie.',
  },
  multi_campus: {
    title: 'Gestion multi-campus / multi-sites',
    description: 'Supervisez plusieurs sites ou campus depuis un environnement unifié.',
  },
  advanced_analytics: {
    title: 'Tableaux de bord & Analytics avancés',
    description:
      'Accédez aux rapports détaillés de recouvrement financier, effectifs par niveau et assiduité.',
  },
  unpaid_alerts: {
    title: 'Suivi des impayés & Alertes',
    description:
      'Identifiez automatiquement les retards de paiement et lancez les relances ciblées.',
  },
  teacher_portal_full: {
    title: 'Espace enseignant complet',
    description:
      'Outils dédiés aux enseignants pour la publication des devoirs et les échanges avec les familles.',
  },
}

export function normalizePlanKey(raw?: string | null): CanonicalPlanKey {
  const value = (raw || '').trim().toLowerCase()
  if (value.includes('premium') || value.includes('illimit')) {
    return 'premium'
  }
  if (
    value === 'pro' ||
    value.startsWith('pro_') ||
    /\bpro\b/.test(value) ||
    value.includes('plan pro')
  ) {
    return 'pro'
  }
  return 'standard'
}

export function getPlanRankOrder(planKey: CanonicalPlanKey): number {
  switch (planKey) {
    case 'standard':
      return 1
    case 'pro':
      return 2
    case 'premium':
      return 3
  }
}

export function isPlanAtLeast(
  currentPlan: CanonicalPlanKey,
  requiredPlan: CanonicalPlanKey,
): boolean {
  return getPlanRankOrder(currentPlan) >= getPlanRankOrder(requiredPlan)
}

export function planHasFeature(
  planKey: CanonicalPlanKey,
  feature: PlanFeatureKey,
): boolean {
  return PLAN_DEFINITIONS[planKey].features.includes(feature)
}

export function resolveDbSubscriptionPlan(planKey: CanonicalPlanKey): 'starter' | 'pro' | 'premium' {
  if (planKey === 'standard') return 'starter'
  return planKey
}

/**
 * Ajoute un nombre de mois en évitant les débordements de fin de mois (ex: 31 janv -> 28/29 févr).
 */
export function addMonthsSafe(baseDate: Date, months: number): Date {
  const target = new Date(baseDate.getTime())
  const day = target.getDate()
  target.setDate(1)
  target.setMonth(target.getMonth() + months)
  const maxDayInMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, maxDayInMonth))
  return target
}

/**
 * Calcule le tarif effectif en tenant compte d'une éventuelle remise "tarif fondateur".
 */
export function resolveEffectivePrice(
  basePrix: number,
  founderDiscountPercent?: number | null,
  founderDiscountExpiresAt?: string | null,
  now: Date = new Date(),
): { finalPrice: number; discountPercent: number; hasDiscount: boolean } {
  const pct = Number(founderDiscountPercent || 0)
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
    return { finalPrice: basePrix, discountPercent: 0, hasDiscount: false }
  }
  if (founderDiscountExpiresAt) {
    const exp = new Date(founderDiscountExpiresAt)
    if (!Number.isNaN(exp.getTime()) && exp <= now) {
      return { finalPrice: basePrix, discountPercent: 0, hasDiscount: false }
    }
  }
  const discounted = Math.max(0, Math.round(basePrix * (1 - pct / 100)))
  return { finalPrice: discounted, discountPercent: Math.round(pct), hasDiscount: discounted < basePrix }
}

export type PlanTransitionPreview = {
  allowed: boolean
  blockedReason?: string
  transitionType: 'new' | 'renewal' | 'upgrade' | 'downgrade'
  effectiveMode: 'immediate' | 'next_period_end'
  nextPeriodEnd: Date
  effectiveStartsAt: Date
}

/**
 * Évalue les règles de transition (Standard -> Pro immédiat, Pro -> Standard <= 150 élèves à l'échéance).
 */
export function evaluatePlanTransition(params: {
  targetPrice: Pick<PlanPriceRow, 'id' | 'plan' | 'periode' | 'duree_en_mois' | 'limite_eleves'>
  currentPlanKey: CanonicalPlanKey
  currentStatus: 'active' | 'trial' | 'grace' | 'expired'
  currentPeriodEnd?: string | Date | null
  currentStudentsCount: number
  now?: Date
}): PlanTransitionPreview {
  const {
    targetPrice,
    currentPlanKey,
    currentStatus,
    currentPeriodEnd,
    currentStudentsCount,
    now = new Date(),
  } = params

  const parsedEnd = currentPeriodEnd ? new Date(currentPeriodEnd) : null
  const hasActiveFutureEnd =
    parsedEnd !== null && !Number.isNaN(parsedEnd.getTime()) && parsedEnd > now && currentStatus === 'active'

  const isUpgrade =
    currentStatus === 'active' &&
    getPlanRankOrder(targetPrice.plan) > getPlanRankOrder(currentPlanKey)
  const isDowngrade =
    currentStatus === 'active' &&
    getPlanRankOrder(targetPrice.plan) < getPlanRankOrder(currentPlanKey)

  if (isDowngrade && currentStudentsCount > targetPrice.limite_eleves) {
    return {
      allowed: false,
      blockedReason: `Passage au plan Standard impossible : votre établissement compte actuellement ${currentStudentsCount} élèves (maximum ${targetPrice.limite_eleves} pour Standard).`,
      transitionType: 'downgrade',
      effectiveMode: hasActiveFutureEnd ? 'next_period_end' : 'immediate',
      nextPeriodEnd: now,
      effectiveStartsAt: now,
    }
  }

  if (isDowngrade && hasActiveFutureEnd && parsedEnd) {
    return {
      allowed: true,
      transitionType: 'downgrade',
      effectiveMode: 'next_period_end',
      effectiveStartsAt: parsedEnd,
      nextPeriodEnd: addMonthsSafe(parsedEnd, targetPrice.duree_en_mois),
    }
  }

  const baseDate = hasActiveFutureEnd && parsedEnd && !isUpgrade ? parsedEnd : now
  const nextPeriodEnd = addMonthsSafe(baseDate, targetPrice.duree_en_mois)

  return {
    allowed: true,
    transitionType: isUpgrade ? 'upgrade' : currentStatus === 'active' ? 'renewal' : 'new',
    effectiveMode: 'immediate',
    effectiveStartsAt: now,
    nextPeriodEnd,
  }
}

export function buildPremiumWhatsAppUrl(
  whatsappNumber: string | null | undefined,
  schoolName?: string | null,
): string {
  const digits = (whatsappNumber || DEFAULT_WHATSAPP_QUOTE_NUMBER).replace(/[^0-9]/g, '') || DEFAULT_WHATSAPP_QUOTE_NUMBER
  const schoolPart = schoolName ? ` pour l'établissement "${schoolName}"` : ''
  const msg = `Bonjour Scogestia, je souhaite demander un devis pour le Plan Premium (élèves illimités)${schoolPart}.`
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
}

/**
 * Lit les tarifs actifs depuis la table Supabase `plans_prices` (source unique des prix).
 */
export async function fetchActivePlansPrices(
  supabase: SupabaseClient | any,
): Promise<PlanPriceRow[]> {
  try {
    const { data, error } = await supabase
      .from('plans_prices')
      .select('id, plan, periode, prix, duree_en_mois, limite_eleves, chariow_product_id, active')
      .eq('active', true)
      .order('prix', { ascending: true })

    if (error || !Array.isArray(data)) {
      return []
    }

    return data.map((row: any) => ({
      id: String(row.id),
      plan: row.plan === 'pro' ? 'pro' : 'standard',
      periode: row.periode === 'yearly' ? 'yearly' : 'monthly',
      prix: Number(row.prix),
      duree_en_mois: Number(row.duree_en_mois),
      limite_eleves: Number(row.limite_eleves),
      chariow_product_id: row.chariow_product_id ? String(row.chariow_product_id) : null,
      active: Boolean(row.active),
    }))
  } catch {
    return []
  }
}

export async function fetchPlanPriceById(
  supabase: SupabaseClient | any,
  planPriceId: string,
): Promise<PlanPriceRow | null> {
  if (!planPriceId) return null
  try {
    const { data, error } = await supabase
      .from('plans_prices')
      .select('id, plan, periode, prix, duree_en_mois, limite_eleves, chariow_product_id, active')
      .eq('id', planPriceId)
      .eq('active', true)
      .maybeSingle()

    if (error || !data) return null
    return {
      id: String(data.id),
      plan: data.plan === 'pro' ? 'pro' : 'standard',
      periode: data.periode === 'yearly' ? 'yearly' : 'monthly',
      prix: Number(data.prix),
      duree_en_mois: Number(data.duree_en_mois),
      limite_eleves: Number(data.limite_eleves),
      chariow_product_id: data.chariow_product_id ? String(data.chariow_product_id) : null,
      active: Boolean(data.active),
    }
  } catch {
    return null
  }
}

export async function fetchPlatformWhatsAppNumber(
  supabase: SupabaseClient | any,
): Promise<string> {
  try {
    const { data } = await supabase
      .from('saas_settings')
      .select('value')
      .eq('key', 'premium_whatsapp_number')
      .maybeSingle()

    const val = typeof data?.value === 'string' ? data.value.trim() : ''
    return val || process.env.NEXT_PUBLIC_PREMIUM_WHATSAPP_NUMBER || DEFAULT_WHATSAPP_QUOTE_NUMBER
  } catch {
    return process.env.NEXT_PUBLIC_PREMIUM_WHATSAPP_NUMBER || DEFAULT_WHATSAPP_QUOTE_NUMBER
  }
}

/**
 * Carte des routes Admin / Enseignant protégées par une fonctionnalité Pro.
 */
export function getRequiredFeatureForPath(pathname: string): PlanFeatureKey | null {
  if (!pathname) return null
  if (pathname.startsWith('/admin/academique/cartes-scolaires')) return 'school_cards'
  if (pathname.startsWith('/admin/academique/devoirs') || pathname.startsWith('/enseignant/devoirs')) {
    return 'homework'
  }
  if (pathname.startsWith('/admin/communication') || pathname.startsWith('/enseignant/messages')) {
    return 'communication'
  }
  if (pathname.startsWith('/admin/personnel')) return 'hr_payroll'
  if (pathname.startsWith('/admin/rapports')) return 'advanced_analytics'
  if (pathname.startsWith('/admin/finance/impayes')) return 'unpaid_alerts'
  return null
}
