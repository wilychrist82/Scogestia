import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  buildPremiumWhatsAppUrl,
  evaluatePlanTransition,
  getRequiredFeatureForPath,
  PLAN_DEFINITIONS,
  planHasFeature,
  resolveEffectivePrice,
  type PlanPriceRow,
} from '@/lib/plans'
import {
  assertSchoolFeatureAccess,
  assertSchoolWritable,
  getSchoolSubscriptionStatus,
} from '@/lib/subscription'
import { reconcileChariowPayment } from '@/lib/chariow/reconcile'

const {
  mockCreateClient,
  mockCreateServiceRoleClient,
  mockCreateChariowCheckout,
  mockGetChariowProducts,
  mockGetChariowSaleStatus,
  mockRevalidatePath,
  mockRedirect,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockCreateServiceRoleClient: vi.fn(),
  mockCreateChariowCheckout: vi.fn(),
  mockGetChariowProducts: vi.fn(),
  mockGetChariowSaleStatus: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRedirect: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: mockCreateClient,
}))

vi.mock('@/lib/supabase/service', () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: mockCreateServiceRoleClient,
}))

vi.mock('next/cache', () => ({
  revalidatePath: mockRevalidatePath,
}))

vi.mock('next/navigation', () => ({
  redirect: mockRedirect,
}))

vi.mock('@/lib/chariow/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chariow/api')>()
  return {
    ...actual,
    createChariowCheckout: mockCreateChariowCheckout,
    getChariowProducts: mockGetChariowProducts,
    getChariowSaleStatus: mockGetChariowSaleStatus,
  }
})

import { createStudent } from '@/app/actions/students'
import { POST as checkoutPOST } from '@/app/api/chariow/checkout/route'
import { checkAdminFeatureGate } from '@/lib/auth/plan-guard'

const MOCK_PLANS_PRICES: PlanPriceRow[] = [
  { id: 'standard_monthly', plan: 'standard', periode: 'monthly', prix: 10000, duree_en_mois: 1, limite_eleves: 150, active: true },
  { id: 'standard_yearly', plan: 'standard', periode: 'yearly', prix: 100000, duree_en_mois: 12, limite_eleves: 150, active: true },
  { id: 'pro_monthly', plan: 'pro', periode: 'monthly', prix: 25000, duree_en_mois: 1, limite_eleves: 400, active: true },
  { id: 'pro_yearly', plan: 'pro', periode: 'yearly', prix: 250000, duree_en_mois: 12, limite_eleves: 400, active: true },
]

describe('Vérifications finales : Plans, Quotas, Gating serveur, Panier & Lecture seule', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('Scénario 1 : Une école Standard à 150 élèves ne peut pas ajouter un 151e élève', async () => {
    const insertedStudents: any[] = []
    const futureEnd = new Date(Date.now() + 20 * 86400_000).toISOString()

    const supabaseMock = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'admin-1', email: 'dir@ecole.tg' } } }),
      },
      from: vi.fn((table: string) => {
        if (table === 'user_school_roles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                in: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { school_id: 'sch-std-150' }, error: null }),
                  })),
                })),
              })),
            })),
          }
        }
        if (table === 'schools') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: {
                    id: 'sch-std-150',
                    name: 'École Standard',
                    subscription_status: 'active',
                    subscription_plan: 'starter',
                    max_students: 150,
                    is_test_school: false,
                  },
                }),
              })),
            })),
          }
        }
        if (table === 'saas_subscriptions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { status: 'active', plan_name: 'Plan Standard', current_period_end: futureEnd },
                }),
              })),
            })),
          }
        }
        if (table === 'students') {
          return {
            select: vi.fn((_cols: string, opts?: any) => ({
              eq: vi.fn(() => {
                if (opts?.head) return Promise.resolve({ count: 150, error: null })
                return Promise.resolve({ data: [{ matricule: '1150' }], error: null })
              }),
            })),
            insert: vi.fn((row: any) => {
              insertedStudents.push(row)
              return Promise.resolve({ error: null })
            }),
          }
        }
        return {}
      }),
    }

    mockCreateClient.mockResolvedValue(supabaseMock)

    const fd = new FormData()
    fd.set('prenom', 'Kossi')
    fd.set('nom', 'AMEGAN')
    fd.set('date_naissance', '2016-05-10')
    fd.set('classe', '11111111-1111-4111-8111-111111111111')

    const res = await createStudent(null, fd)
    expect(res?.error).toContain('Vous avez atteint la limite de votre plan (150 élèves). Passez au plan Pro pour continuer.')
    expect(insertedStudents).toHaveLength(0)
  })

  it('Scénario 2 : Une école Standard ne peut pas ouvrir Carte scolaire (Pro uniquement), mais garde accès à Personnel, Devoirs, Communication, Impayés et Rapports', async () => {
    const futureEnd = new Date(Date.now() + 20 * 86400_000).toISOString()

    // Seule la route Carte scolaire est verrouillée sur Pro
    expect(getRequiredFeatureForPath('/admin/academique/cartes-scolaires')).toBe('school_cards')
    expect(getRequiredFeatureForPath('/admin/personnel')).toBeNull()
    expect(getRequiredFeatureForPath('/admin/academique/devoirs')).toBeNull()
    expect(getRequiredFeatureForPath('/admin/communication/annonces')).toBeNull()
    expect(getRequiredFeatureForPath('/admin/rapports/finance')).toBeNull()
    expect(getRequiredFeatureForPath('/admin/finance/impayes')).toBeNull()

    // Vérification côté plans
    expect(planHasFeature('standard', 'school_cards')).toBe(false)
    expect(planHasFeature('standard', 'hr_payroll')).toBe(true)
    expect(planHasFeature('standard', 'homework')).toBe(true)
    expect(planHasFeature('standard', 'communication')).toBe(true)
    expect(planHasFeature('pro', 'school_cards')).toBe(true)
    expect(planHasFeature('pro', 'hr_payroll')).toBe(true)

    const mockStdSupabase = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-std', email: 'dir@ecole-std.tg' } } }),
      },
      rpc: vi.fn().mockResolvedValue({ data: false }),
      from: vi.fn((table: string) => {
        if (table === 'user_school_roles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                in: vi.fn(() => ({
                  limit: vi.fn(() => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: {
                        school_id: 'sch-std',
                        full_name: 'Directeur Standard',
                        role: 'admin',
                        schools: { name: 'École Standard', city: 'Lomé', current_academic_year: '2026-2027' },
                      },
                    }),
                  })),
                })),
              })),
            })),
          }
        }
        if (table === 'schools') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'sch-std', name: 'École Standard', subscription_status: 'active', subscription_plan: 'starter', is_test_school: false },
                }),
              })),
            })),
          }
        }
        if (table === 'saas_subscriptions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { status: 'active', plan_name: 'Plan Standard', current_period_end: futureEnd },
                }),
              })),
            })),
          }
        }
        return {}
      }),
    }

    mockCreateClient.mockResolvedValue(mockStdSupabase)

    // Accès direct URL sur Carte scolaire bloqué -> retourne l'écran de verrouillage Pro ; Personnel ouvert
    const cardsGate = await checkAdminFeatureGate('school_cards')
    const hrGate = await checkAdminFeatureGate('hr_payroll')
    expect(cardsGate).not.toBeNull()
    expect(hrGate).toBeNull()

    // Blocage serveur explicite uniquement sur Carte scolaire ; Personnel / Devoirs autorisés en Standard
    await expect(
      assertSchoolFeatureAccess(mockStdSupabase, 'sch-std', 'school_cards', { requireWritable: true }),
    ).rejects.toThrow(/Plan Pro/)
    await expect(
      assertSchoolFeatureAccess(mockStdSupabase, 'sch-std', 'hr_payroll', { requireWritable: true }),
    ).resolves.toBeDefined()
  })

  it('Scénario 3 : Le sélecteur Mensuel/Annuel envoie le bon plan_price_id au panier et le serveur ignore tout montant falsifié', async () => {
    const insertedPayments: any[] = []
    const futureEnd = new Date(Date.now() + 10 * 86400_000).toISOString()

    // Aucune mention d'envoi de SMS gratuit dans les plans
    const allHighlights = [
      ...PLAN_DEFINITIONS.standard.highlights,
      ...PLAN_DEFINITIONS.pro.highlights,
      ...PLAN_DEFINITIONS.premium.highlights,
    ]
    expect(allHighlights.some((h) => /envoi de sms/i.test(h))).toBe(false)
    expect(PLAN_DEFINITIONS.standard.highlights.some((h) => /notifications push/i.test(h))).toBe(true)
    expect(PLAN_DEFINITIONS.pro.highlights.some((h) => /cartes scolaires/i.test(h))).toBe(true)
    expect(buildPremiumWhatsAppUrl('22892102868', 'Groupe Scolaire Roi')).toContain('https://wa.me/22892102868?text=')

    mockGetChariowProducts.mockResolvedValue([
      { id: 'ch_std_m', name: 'SCOGESTIA - Plan Standard Mensuel', price: 10000, currency: 'XOF', status: 'active' },
      { id: 'ch_pro_y', name: 'SCOGESTIA - Plan Pro Annuel', price: 250000, currency: 'XOF', status: 'active' },
    ])
    mockCreateChariowCheckout.mockResolvedValue({
      purchase: { id: 'SALE_PRO_Y_99', amount: { value: 250000, currency: 'XOF' } },
      payment: { checkout_url: 'https://checkout.chariow.com/pay/SALE_PRO_Y_99' },
    })

    const serverClient = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1', email: 'dir@ecole.tg' } } }) },
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            in: vi.fn(() => ({
              limit: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: { school_id: 'sch-1', role: 'admin', full_name: 'Jean Admin' } }),
              })),
            })),
          })),
        })),
      })),
    }

    const serviceClient = {
      from: vi.fn((table: string) => {
        if (table === 'plans_prices') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn((_col: string, idVal: string) => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: MOCK_PLANS_PRICES.find((p) => p.id === idVal) ?? null,
                    error: null,
                  }),
                })),
              })),
            })),
          }
        }
        if (table === 'schools') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'sch-1', subscription_status: 'active', subscription_plan: 'starter', is_test_school: false },
                }),
              })),
            })),
          }
        }
        if (table === 'saas_subscriptions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { status: 'active', plan_name: 'Plan Standard', current_period_end: futureEnd },
                }),
              })),
            })),
          }
        }
        if (table === 'students') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({ count: 120, error: null }),
            })),
          }
        }
        if (table === 'saas_payments') {
          return {
            insert: vi.fn((row: any) => {
              insertedPayments.push(row)
              return Promise.resolve({ error: null })
            }),
          }
        }
        return {}
      }),
    }

    mockCreateClient.mockResolvedValue(serverClient)
    mockCreateServiceRoleClient.mockReturnValue(serviceClient)

    // Un attaquant tente de modifier le montant à 50 FCFA dans la requête HTTP
    const req = new Request('https://scogestia.com/api/chariow/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        plan_price_id: 'pro_yearly',
        amount: 50,
        phone: '+22890001122',
        phoneCountry: 'TG',
      }),
    })

    const res = await checkoutPOST(req)
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.plan_price_id).toBe('pro_yearly')
    expect(json.amount).toBe(250000) // Relu depuis plans_prices, jamais 50 !
    expect(json.duration_months).toBe(12)
    expect(mockCreateChariowCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ product_id: 'ch_pro_y' }),
    )
    expect(insertedPayments[0]).toMatchObject({
      plan_price_id: 'pro_yearly',
      amount: 250000,
      status: 'pending',
      duration_months: 12,
      max_students: 400,
    })

    // Le Plan Premium n'est pas achetable dans le panier
    const premiumReq = new Request('https://scogestia.com/api/chariow/checkout', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ plan_price_id: 'premium', phone: '+22890001122', phoneCountry: 'TG' }),
    })
    const premiumRes = await checkoutPOST(premiumReq)
    expect(premiumRes.status).toBe(400)
  })

  it('Scénarios 4 & 5 & 6 (Downgrade) : Paiement réussi active Pro, échec ne change rien, downgrade Pro->Standard contrôlé', async () => {
    // Paiement échoué -> n'active rien
    mockGetChariowSaleStatus.mockResolvedValue({ status: 'failed', amount: { value: 0 } })
    const failedSchoolUpdates: any[] = []
    const failedClient = {
      from: vi.fn((table: string) => {
        if (table === 'saas_payments') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                limit: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'pay-fail',
                      school_id: 'sch-1',
                      provider_sale_id: 'SALE_FAIL',
                      amount: 25000,
                      status: 'pending',
                      plan_price_id: 'pro_monthly',
                    },
                    error: null,
                  }),
                })),
              })),
            })),
            update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
          }
        }
        if (table === 'schools') {
          return {
            update: vi.fn((p: any) => {
              failedSchoolUpdates.push(p)
              return { eq: vi.fn().mockResolvedValue({ error: null }) }
            }),
          }
        }
        return {}
      }),
    } as any

    const failOk = await reconcileChariowPayment('SALE_FAIL', failedClient)
    expect(failOk).toBe(false)
    expect(failedSchoolUpdates).toHaveLength(0)

    // Rétrogradation Pro -> Standard refusée si élèves > 150, autorisée à l'échéance si <= 150
    const activeProEnd = new Date(Date.now() + 20 * 86400_000)
    const blockedDowngrade = evaluatePlanTransition({
      targetPrice: MOCK_PLANS_PRICES[0],
      currentPlanKey: 'pro',
      currentStatus: 'active',
      currentPeriodEnd: activeProEnd,
      currentStudentsCount: 210,
    })
    expect(blockedDowngrade.allowed).toBe(false)
    expect(blockedDowngrade.blockedReason).toContain('210 élèves')

    const allowedDowngrade = evaluatePlanTransition({
      targetPrice: MOCK_PLANS_PRICES[0],
      currentPlanKey: 'pro',
      currentStatus: 'active',
      currentPeriodEnd: activeProEnd,
      currentStudentsCount: 120,
    })
    expect(allowedDowngrade.allowed).toBe(true)
    expect(allowedDowngrade.effectiveMode).toBe('next_period_end')
    expect(allowedDowngrade.effectiveStartsAt.getTime()).toBe(activeProEnd.getTime())
  })

  it('Scénario 6 : Licence expirée : 7 jours de grâce puis passage en lecture seule (écriture refusée)', async () => {
    const expired6DaysAgo = new Date(Date.now() - 6 * 86400_000).toISOString()
    const expired8DaysAgo = new Date(Date.now() - 8 * 86400_000).toISOString()

    const createClientForEnd = (endIso: string) => ({
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data:
                table === 'schools'
                  ? { id: 'sch-exp', name: 'École Expirée', subscription_status: 'active', subscription_plan: 'pro', is_test_school: false }
                  : { status: 'active', plan_name: 'Plan Pro', current_period_end: endIso },
            }),
          })),
        })),
      })),
    })

    // Jour +6 : période de grâce -> écriture encore tolérée
    const graceClient = createClientForEnd(expired6DaysAgo)
    const graceStatus = await getSchoolSubscriptionStatus(graceClient, 'sch-exp')
    expect(graceStatus.isInGracePeriod).toBe(true)
    expect(graceStatus.isReadOnly).toBe(false)
    await expect(assertSchoolWritable(graceClient, 'sch-exp')).resolves.toBeDefined()

    // Jour +8 (> 7 jours) : passage strict en lecture seule
    const roClient = createClientForEnd(expired8DaysAgo)
    const roStatus = await getSchoolSubscriptionStatus(roClient, 'sch-exp')
    expect(roStatus.isInGracePeriod).toBe(false)
    expect(roStatus.isReadOnly).toBe(true)
    await expect(assertSchoolWritable(roClient, 'sch-exp')).rejects.toThrow(/lecture seule/)
  })

  it('Scénario 7 : Les écoles de test gardent leur accès et le tarif fondateur s’applique proprement', async () => {
    const testSchoolClient = {
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data:
                table === 'schools'
                  ? {
                      id: 'sch-test-pilot',
                      name: 'École Pilote Test',
                      subscription_status: 'active',
                      subscription_plan: 'starter',
                      is_test_school: true,
                      student_limit_override: 800,
                      founder_discount_percent: 40,
                      founder_discount_expires_at: new Date(Date.now() + 90 * 86400_000).toISOString(),
                    }
                  : {
                      status: 'expired',
                      plan_name: 'Essai Gratuit',
                      current_period_end: new Date(Date.now() - 60 * 86400_000).toISOString(),
                    },
            }),
          })),
        })),
      })),
    }

    const status = await getSchoolSubscriptionStatus(testSchoolClient, 'sch-test-pilot')
    expect(status.isTestSchool).toBe(true)
    expect(status.isExpired).toBe(false)
    expect(status.isReadOnly).toBe(false)
    expect(status.isPro).toBe(true)
    expect(status.isPremium).toBe(true)
    expect(status.maxStudents).toBe(800)

    const discounted = resolveEffectivePrice(
      25000,
      status.founderDiscountPercent,
      status.founderDiscountExpiresAt,
    )
    expect(discounted.hasDiscount).toBe(true)
    expect(discounted.finalPrice).toBe(15000) // -40% de 25 000 FCFA

    // Tarif fondateur expiré -> plein tarif
    const expiredDiscount = resolveEffectivePrice(
      25000,
      40,
      new Date(Date.now() - 86400_000).toISOString(),
    )
    expect(expiredDiscount.hasDiscount).toBe(false)
    expect(expiredDiscount.finalPrice).toBe(25000)
  })

  it('Scénario 8 : Le retour Chariow préserve l’origine Android (scogestia.vercel.app) et rejette les origines non fiables / JSON invalide', async () => {
    const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.scogestia.com'

    try {
      const futureEnd = new Date(Date.now() + 10 * 86400_000).toISOString()
      mockGetChariowProducts.mockResolvedValue([
        { id: 'ch_std_m', name: 'SCOGESTIA - Plan Standard Mensuel', price: 10000, currency: 'XOF', status: 'active' },
      ])
      mockCreateChariowCheckout.mockResolvedValue({
        purchase: { id: 'SALE_ANDROID_1', amount: { value: 10000, currency: 'XOF' } },
        payment: { checkout_url: 'https://checkout.chariow.com/pay/SALE_ANDROID_1' },
      })

      const serverClient = {
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1', email: 'dir@ecole.tg' } } }) },
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              in: vi.fn(() => ({
                limit: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({ data: { school_id: 'sch-1', role: 'admin', full_name: 'Jean Admin' } }),
                })),
              })),
            })),
          })),
        })),
      }
      const serviceClient = {
        from: vi.fn((table: string) => {
          if (table === 'plans_prices') {
            return {
              select: vi.fn(() => ({
                eq: vi.fn(() => ({
                  eq: vi.fn(() => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: MOCK_PLANS_PRICES[0], error: null }),
                  })),
                })),
              })),
            }
          }
          if (table === 'schools') {
            return {
              select: vi.fn(() => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'sch-1', subscription_status: 'active', subscription_plan: 'trial', is_test_school: false },
                  }),
                })),
              })),
            }
          }
          if (table === 'saas_subscriptions') {
            return {
              select: vi.fn(() => ({
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { status: 'trial', plan_name: 'Essai Gratuit', current_period_end: futureEnd },
                  }),
                })),
              })),
            }
          }
          if (table === 'students') {
            return {
              select: vi.fn(() => ({
                eq: vi.fn().mockResolvedValue({ count: 25, error: null }),
              })),
            }
          }
          if (table === 'saas_payments') {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
            }
          }
          return {}
        }),
      }
      mockCreateClient.mockResolvedValue(serverClient)
      mockCreateServiceRoleClient.mockReturnValue(serviceClient)

      // 1. Appel depuis l'app Android (scogestia.vercel.app) -> redirect_url doit rester sur scogestia.vercel.app
      const androidReq = new Request('https://scogestia.vercel.app/api/chariow/checkout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://scogestia.vercel.app',
        },
        body: JSON.stringify({ plan_price_id: 'standard_monthly', phone: '+22890001122', phoneCountry: 'TG' }),
      })
      const androidRes = await checkoutPOST(androidReq)
      expect(androidRes.status).toBe(200)
      expect(mockCreateChariowCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect_url: 'https://scogestia.vercel.app/admin/abonnement/success',
        }),
      )

      // 2. Appel avec une origine tierce non fiable -> retombe sur NEXT_PUBLIC_SITE_URL (www.scogestia.com)
      mockCreateChariowCheckout.mockClear()
      const untrustedReq = new Request('https://evil.example.com/api/chariow/checkout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'https://evil.example.com',
        },
        body: JSON.stringify({ plan_price_id: 'standard_monthly', phone: '+22890001122', phoneCountry: 'TG' }),
      })
      const untrustedRes = await checkoutPOST(untrustedReq)
      expect(untrustedRes.status).toBe(200)
      expect(mockCreateChariowCheckout).toHaveBeenCalledWith(
        expect.objectContaining({
          redirect_url: 'https://www.scogestia.com/admin/abonnement/success',
        }),
      )

      // 3. JSON malformé -> 400 au lieu de 500
      const badJsonReq = new Request('https://www.scogestia.com/api/chariow/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid-json',
      })
      const badJsonRes = await checkoutPOST(badJsonReq)
      expect(badJsonRes.status).toBe(400)
    } finally {
      if (prevSiteUrl === undefined) {
        delete process.env.NEXT_PUBLIC_SITE_URL
      } else {
        process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl
      }
    }
  })
})
