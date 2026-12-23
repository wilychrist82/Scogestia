import { describe, it, expect, vi } from 'vitest';
import {
  getSchoolSubscriptionStatus,
  assertActiveSubscription,
  inferPlanDetails,
  formatSubscriptionPlanLabel,
  getPlanTierKey,
  getSubscriptionBannerState,
  TRIAL_WARNING_DAYS_THRESHOLD,
  addMonthsSafe,
} from '../lib/subscription';
import { isOwnerEmail } from '../lib/owner';
import { isTestChariowProduct, partitionChariowProducts } from '../lib/chariow/api';

function createTableMock(tables: Record<string, any>) {
  return {
    from: vi.fn((table: string) => ({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: tables[table] ?? null }),
        }),
      }),
    })),
  };
}

describe('SaaS Subscription & Multi-Tenant Entitlements', () => {
  it('identifies active school with Standard plan defaults (150 students)', async () => {
    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'school-1',
                name: 'École Test',
                subscription_status: 'active',
                subscription_plan: 'starter',
                max_students: 200, // legacy value normalisé à 150 sans dérogation
                created_at: new Date().toISOString(),
              },
            }),
          }),
        }),
      }),
    };

    const status = await getSchoolSubscriptionStatus(mockSupabase, 'school-1');
    expect(status.isExpired).toBe(false);
    expect(status.status).toBe('active');
    expect(status.planKey).toBe('standard');
    expect(status.maxStudents).toBe(150);
    expect(status.isPro).toBe(false);
  });

  it('identifies Pro school subscription and student limit override', async () => {
    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'school-2',
                name: 'Collège Excellence',
                subscription_status: 'active',
                subscription_plan: 'pro',
                max_students: 400,
                student_limit_override: 650,
                created_at: new Date().toISOString(),
              },
            }),
          }),
        }),
      }),
    };

    const status = await getSchoolSubscriptionStatus(mockSupabase, 'school-2');
    expect(status.isExpired).toBe(false);
    expect(status.isPro).toBe(true);
    expect(status.planKey).toBe('pro');
    expect(status.maxStudents).toBe(650);
  });

  it('correctly handles suspended school and throws on assertActiveSubscription', async () => {
    const mockSupabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: {
                id: 'school-suspended',
                name: 'École Suspendue',
                subscription_status: 'suspended',
                subscription_plan: 'starter',
                max_students: 150,
                created_at: new Date().toISOString(),
              },
            }),
          }),
        }),
      }),
    };

    const status = await getSchoolSubscriptionStatus(mockSupabase, 'school-suspended');
    expect(status.isExpired).toBe(true);
    expect(status.isHardBlocked).toBe(true);
    expect(status.isReadOnly).toBe(true);
    expect(status.status).toBe('expired');
    expect(status.daysRemaining).toBe(0);
    expect(getSubscriptionBannerState(status).variant).toBe('expired');

    await expect(assertActiveSubscription(mockSupabase, 'school-suspended')).rejects.toThrow(
      /Abonnement requis/,
    );
  });

  it('detects expired trial from saas_subscriptions current_period_end', async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const mockSupabase = createTableMock({
      schools: {
        id: 'school-exp',
        name: 'École Expirée',
        subscription_status: 'active',
        subscription_plan: 'starter',
        max_students: 150,
      },
      saas_subscriptions: {
        status: 'trial',
        plan_name: 'Essai Gratuit',
        current_period_end: yesterday,
      },
    });

    const status = await getSchoolSubscriptionStatus(mockSupabase, 'school-exp');
    expect(status.isExpired).toBe(true);
    expect(status.isTrialExpired).toBe(true);
    expect(status.isHardBlocked).toBe(true);
    expect(status.status).toBe('expired');
    expect(status.daysRemaining).toBe(0);
    expect(getSubscriptionBannerState(status).variant).toBe('expired');
    await expect(assertActiveSubscription(mockSupabase, 'school-exp')).rejects.toThrow(/Abonnement requis/);
  });

  it('computes real remaining days for active trial in saas_subscriptions', async () => {
    const inSevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const mockSupabase = createTableMock({
      schools: {
        id: 'school-trial',
        name: 'École Essai',
        subscription_status: 'active',
        subscription_plan: 'starter',
        max_students: 150,
      },
      saas_subscriptions: {
        status: 'trial',
        plan_name: 'Essai Gratuit',
        current_period_end: inSevenDays,
      },
    });

    const status = await getSchoolSubscriptionStatus(mockSupabase, 'school-trial');
    expect(status.isExpired).toBe(false);
    expect(status.status).toBe('trial');
    expect(status.daysRemaining).toBeGreaterThanOrEqual(7);
    expect(status.daysRemaining).toBeLessThanOrEqual(8);
  });

  it('infers plan metadata including Standard (150), Pro (400), Premium (unlimited) and yearly durations', () => {
    expect(inferPlanDetails('standard_monthly')).toMatchObject({
      subscriptionPlan: 'starter',
      planKey: 'standard',
      periode: 'monthly',
      maxStudents: 150,
      monthsToAdd: 1,
      isPro: false,
    });
    expect(inferPlanDetails('pro_yearly')).toMatchObject({
      subscriptionPlan: 'pro',
      planKey: 'pro',
      periode: 'yearly',
      maxStudents: 400,
      monthsToAdd: 12,
      isPro: true,
    });
    expect(inferPlanDetails('Plan Premium')).toMatchObject({
      subscriptionPlan: 'premium',
      planKey: 'premium',
      maxStudents: 999999,
      isPro: true,
    });
  });

  it('keeps low-price or test Chariow products hidden from normal schools', () => {
    const products = [
      { id: 'std', name: 'SCOGESTIA - Plan Standard Mensuel', price: 10000, currency: 'FCFA', status: 'active' },
      { id: 'pro', name: 'SCOGESTIA - Plan Pro Mensuel', price: 25000, currency: 'FCFA', status: 'active' },
      { id: 'low-test', name: 'SCOGESTIA - Plan Test', price: 599, currency: 'FCFA', status: 'active' },
    ];

    expect(isTestChariowProduct(products[2])).toBe(true);
    expect(isTestChariowProduct(products[0])).toBe(false);

    const forNormalSchool = partitionChariowProducts(products, { canUseTestPlan: false });
    expect(forNormalSchool.publicPlans.map((p) => p.id)).toEqual(['std', 'pro']);
    expect(forNormalSchool.testPlan).toBeNull();
  });

  it('normalizes plan labels and tier keys for UI and billing automation', () => {
    expect(formatSubscriptionPlanLabel('standard_monthly', 'active')).toBe('Plan Standard');
    expect(formatSubscriptionPlanLabel('standard_yearly', 'active')).toBe('Plan Standard (Annuel)');
    expect(formatSubscriptionPlanLabel('pro_monthly', 'active')).toBe('Plan Pro');
    expect(formatSubscriptionPlanLabel('pro_yearly', 'active')).toBe('Plan Pro (Annuel)');
    expect(formatSubscriptionPlanLabel('Plan Premium', 'active')).toBe('Plan Premium');
    expect(formatSubscriptionPlanLabel('Essai Gratuit', 'trial')).toBe('Essai Gratuit');

    expect(getPlanTierKey('Essai Gratuit', 'trial')).toBe('trial');
    expect(getPlanTierKey('standard_yearly', 'active')).toBe('standard');
    expect(getPlanTierKey('pro_yearly', 'active')).toBe('pro');
    expect(getPlanTierKey('Plan Premium', 'active')).toBe('premium');
    expect(isOwnerEmail('autre-ecole@exemple.com')).toBe(false);
  });

  it('adds months safely without end-of-month rollover overflow', () => {
    const jan31 = new Date(2026, 0, 31);
    const feb = addMonthsSafe(jan31, 1);
    expect(feb.getFullYear()).toBe(2026);
    expect(feb.getMonth()).toBe(1);
    expect(feb.getDate()).toBe(28);

    const nov30 = new Date(2026, 10, 30);
    const nextYear = addMonthsSafe(nov30, 12);
    expect(nextYear.getFullYear()).toBe(2027);
    expect(nextYear.getMonth()).toBe(10);
    expect(nextYear.getDate()).toBe(30);
  });

  it('shows no banner during days 1-11, red warning banner from day 12, and grace/read-only on expired paid license', async () => {
    expect(TRIAL_WARNING_DAYS_THRESHOLD).toBe(3);

    expect(
      getSubscriptionBannerState({
        isExpired: false,
        daysRemaining: 4,
        status: 'trial',
        isInGracePeriod: false,
        graceDaysRemaining: 0,
        isReadOnly: false,
      }),
    ).toEqual({
      showBanner: false,
      variant: null,
      message: '',
      ctaLabel: '',
    });

    const day12 = getSubscriptionBannerState({
      isExpired: false,
      daysRemaining: 3,
      status: 'trial',
      isInGracePeriod: false,
      graceDaysRemaining: 0,
      isReadOnly: false,
    });
    expect(day12.showBanner).toBe(true);
    expect(day12.variant).toBe('warning');
    expect(day12.ctaLabel).toBe("S'abonner");

    // Licence payante expirée depuis 3 jours => période de grâce de 7 jours (écriture encore permise)
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const mockGrace = createTableMock({
      schools: {
        id: 'school-grace',
        name: 'École Grâce',
        subscription_status: 'active',
        subscription_plan: 'pro',
        max_students: 400,
      },
      saas_subscriptions: {
        status: 'active',
        plan_name: 'Plan Pro',
        current_period_end: threeDaysAgo,
      },
    });
    const graceStatus = await getSchoolSubscriptionStatus(mockGrace, 'school-grace');
    expect(graceStatus.status).toBe('grace');
    expect(graceStatus.isInGracePeriod).toBe(true);
    expect(graceStatus.isHardBlocked).toBe(false);
    expect(graceStatus.isReadOnly).toBe(false);
    expect(graceStatus.graceDaysRemaining).toBe(4);
    expect(getSubscriptionBannerState(graceStatus).variant).toBe('grace');

    // Licence payante expirée depuis 8 jours => passage strict en lecture seule
    const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const mockReadOnly = createTableMock({
      schools: {
        id: 'school-ro',
        name: 'École Lecture Seule',
        subscription_status: 'active',
        subscription_plan: 'pro',
        max_students: 400,
      },
      saas_subscriptions: {
        status: 'active',
        plan_name: 'Plan Pro',
        current_period_end: eightDaysAgo,
      },
    });
    const roStatus = await getSchoolSubscriptionStatus(mockReadOnly, 'school-ro');
    expect(roStatus.status).toBe('expired');
    expect(roStatus.isInGracePeriod).toBe(false);
    expect(roStatus.isReadOnly).toBe(true);
    expect(getSubscriptionBannerState(roStatus).variant).toBe('readonly');
  });

  it('does not falsely expire or block a school when Supabase returns a transient query error', async () => {
    const mockTransientError = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({
              data: null,
              error: { message: 'upstream connect error or disconnect/reset before headers' },
            }),
          }),
        }),
      }),
    };

    const status = await getSchoolSubscriptionStatus(mockTransientError, 'school-network-blip');
    expect(status.transientError).toBe(true);
    expect(status.isExpired).toBe(false);
    expect(status.isHardBlocked).toBe(false);
    expect(status.isReadOnly).toBe(false);
    expect(getSubscriptionBannerState(status).showBanner).toBe(false);

    await expect(assertActiveSubscription(mockTransientError, 'school-network-blip')).rejects.toThrow(
      /temporairement indisponible/,
    );
  });
});
