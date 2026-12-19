import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reconcileChariowPayment } from '@/lib/chariow/reconcile';
import { resolveChariowReturnSaleId } from '@/lib/chariow/api';

const { mockGetChariowSaleStatus } = vi.hoisted(() => ({
  mockGetChariowSaleStatus: vi.fn(),
}));

vi.mock('@/lib/chariow/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chariow/api')>();
  return {
    ...actual,
    getChariowSaleStatus: mockGetChariowSaleStatus,
  };
});

function buildFakeSupabase(options: {
  payment: Record<string, any> | null;
  subscription?: Record<string, any> | null;
  school?: Record<string, any> | null;
  plansPrice?: Record<string, any> | null;
  studentsCount?: number;
}) {
  const updates: Array<{ table: string; payload: any; match: any }> = [];
  const inserts: Array<{ table: string; payload: any }> = [];

  const from = vi.fn((table: string) => ({
    select: vi.fn((_cols?: string, selectOpts?: any) => ({
      eq: vi.fn((_col: string, _val: any) => {
        if (table === 'students' && selectOpts?.head) {
          return Promise.resolve({ count: options.studentsCount ?? 0, error: null });
        }
        const resultData =
          table === 'saas_payments'
            ? options.payment
            : table === 'saas_subscriptions'
              ? options.subscription ?? null
              : table === 'schools'
                ? options.school ?? {
                  id: options.payment?.school_id ?? 'school-1',
                  subscription_status: 'active',
                  subscription_plan: 'starter',
                  max_students: 150,
                }
                : null;
        return {
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: table === 'plans_prices' ? options.plansPrice ?? null : resultData, error: null }),
          })),
          limit: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: resultData, error: null }),
          })),
          maybeSingle: vi.fn().mockResolvedValue({ data: resultData, error: null }),
        };
      }),
    })),
    update: vi.fn((payload: any) => ({
      eq: vi.fn((col: string, val: any) => {
        const applySimpleUpdate = () => {
          updates.push({ table, payload, match: { col, val } });
          if (table === 'saas_payments' && options.payment && payload.status) {
            options.payment.status = payload.status;
          }
          return Promise.resolve({ error: null });
        };

        const chain: any = {
          neq: vi.fn((neqCol: string, neqVal: any) => ({
            select: vi.fn(() => {
              if (table === 'saas_payments' && options.payment) {
                if (options.payment[neqCol] === neqVal) {
                  return Promise.resolve({ data: [], error: null });
                }
                updates.push({ table, payload, match: { col, val, neqCol, neqVal } });
                if (payload.status) {
                  options.payment.status = payload.status;
                }
                return Promise.resolve({ data: [{ id: options.payment.id }], error: null });
              }
              updates.push({ table, payload, match: { col, val, neqCol, neqVal } });
              return Promise.resolve({ data: [{ id: val }], error: null });
            }),
          })),
          then: (resolve: any, reject: any) => applySimpleUpdate().then(resolve, reject),
        };
        return chain;
      }),
    })),
    insert: vi.fn((payload: any) => {
      inserts.push({ table, payload });
      return Promise.resolve({ error: null });
    }),
  }));

  return { client: { from } as any, updates, inserts };
}

describe('reconcileChariowPayment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('activates Pro Yearly plan (400 students, 12 months) from plans_prices cleanly', async () => {
    mockGetChariowSaleStatus.mockResolvedValue({
      status: 'settled',
      amount: { value: 250000 },
    });

    const { client, updates, inserts } = buildFakeSupabase({
      payment: {
        id: 'pay-1',
        school_id: 'school-1',
        provider_sale_id: 'sale_pro_yearly_1',
        amount: 250000,
        status: 'pending',
        plan_name: 'Plan Pro (Annuel)',
        plan_price_id: 'pro_yearly',
        duration_months: 12,
        max_students: 400,
      },
      plansPrice: {
        id: 'pro_yearly',
        plan: 'pro',
        periode: 'yearly',
        prix: 250000,
        duree_en_mois: 12,
        limite_eleves: 400,
        active: true,
      },
      subscription: null,
    });

    const ok = await reconcileChariowPayment('sale_pro_yearly_1', client);
    expect(ok).toBe(true);

    const paymentUpdate = updates.find((u) => u.table === 'saas_payments');
    expect(paymentUpdate?.payload.status).toBe('succeeded');

    const subInsert = inserts.find((i) => i.table === 'saas_subscriptions');
    expect(subInsert?.payload.status).toBe('active');
    expect(subInsert?.payload.plan_price_id).toBe('pro_yearly');
    const diffMonths =
      (new Date(subInsert!.payload.current_period_end).getFullYear() - new Date().getFullYear()) * 12 +
      (new Date(subInsert!.payload.current_period_end).getMonth() - new Date().getMonth());
    expect(diffMonths).toBeGreaterThanOrEqual(11);

    const schoolUpdate = updates.find((u) => u.table === 'schools');
    expect(schoolUpdate?.payload).toMatchObject({
      subscription_status: 'active',
      subscription_plan: 'pro',
      max_students: 400,
      billing_cycle: 'yearly',
    });

    // Idempotence : un second appel webhook ne doit ni rallonger la licence ni réinsérer
    const secondCall = await reconcileChariowPayment('sale_pro_yearly_1', client);
    expect(secondCall).toBe(true);
    expect(inserts.filter((i) => i.table === 'saas_subscriptions')).toHaveLength(1);
    expect(updates.filter((u) => u.table === 'schools')).toHaveLength(1);
  });

  it('rejects and marks payment failed when paid amount is lower than expected', async () => {
    mockGetChariowSaleStatus.mockResolvedValue({
      status: 'settled',
      amount: { value: 1000 },
    });

    const { client, updates } = buildFakeSupabase({
      payment: {
        id: 'pay-2',
        school_id: 'school-2',
        provider_sale_id: 'sale_fraud_1',
        amount: 25000,
        status: 'pending',
        plan_name: 'Plan Pro',
        plan_price_id: 'pro_monthly',
      },
    });

    const ok = await reconcileChariowPayment('sale_fraud_1', client);
    expect(ok).toBe(false);

    const paymentUpdate = updates.find((u) => u.table === 'saas_payments');
    expect(paymentUpdate?.payload.status).toBe('failed');
    expect(updates.find((u) => u.table === 'schools')).toBeUndefined();
  });

  it('transitions trial school to active Standard (150 students) on live Chariow completed payload', async () => {
    const urlParams = new URLSearchParams('sale_id=%7Bsale_id%7D&purchase=SALETN59SU89E7RKEOF');
    expect(resolveChariowReturnSaleId(urlParams)).toBe('SALETN59SU89E7RKEOF');

    mockGetChariowSaleStatus.mockResolvedValue({
      id: 'SALETN59SU89E7RKEOF',
      status: 'completed',
      amount: { value: 10000, currency: 'XOF' },
      payment: { status: 'success', amount: { value: 10000, currency: 'XOF' } },
    });

    const futureTrialEnd = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
    const { client, updates } = buildFakeSupabase({
      payment: {
        id: 'pay-live-1',
        school_id: 'school-cannan',
        provider_sale_id: 'SALETN59SU89E7RKEOF',
        amount: 10000,
        status: 'pending',
        plan_name: 'Plan Standard',
        plan_price_id: 'standard_monthly',
      },
      subscription: {
        id: 'sub-cannan',
        school_id: 'school-cannan',
        status: 'trial',
        plan_name: 'Essai Gratuit',
        current_period_end: futureTrialEnd,
      },
    });

    const ok = await reconcileChariowPayment('SALETN59SU89E7RKEOF', client);
    expect(ok).toBe(true);

    const schoolUpdate = updates.find((u) => u.table === 'schools');
    expect(schoolUpdate?.payload).toMatchObject({
      subscription_status: 'active',
      subscription_plan: 'starter',
      max_students: 150,
    });
  });

  it('prevents double license extension on concurrent webhook + verify calls', async () => {
    mockGetChariowSaleStatus.mockResolvedValue({
      status: 'settled',
      amount: { value: 25000 },
    });

    const { client, updates, inserts } = buildFakeSupabase({
      payment: {
        id: 'pay-race-1',
        school_id: 'school-race',
        provider_sale_id: 'sale_race_1',
        amount: 25000,
        status: 'pending',
        plan_name: 'Plan Pro',
        plan_price_id: 'pro_monthly',
        duration_months: 1,
        max_students: 400,
      },
      plansPrice: {
        id: 'pro_monthly',
        plan: 'pro',
        periode: 'monthly',
        prix: 25000,
        duree_en_mois: 1,
        limite_eleves: 400,
        active: true,
      },
      subscription: null,
    });

    const [r1, r2] = await Promise.all([
      reconcileChariowPayment('sale_race_1', client),
      reconcileChariowPayment('sale_race_1', client),
    ]);

    expect(r1).toBe(true);
    expect(r2).toBe(true);
    expect(inserts.filter((i) => i.table === 'saas_subscriptions')).toHaveLength(1);
    expect(updates.filter((u) => u.table === 'schools')).toHaveLength(1);
  });
});
