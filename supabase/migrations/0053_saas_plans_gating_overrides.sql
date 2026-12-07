-- =============================================================================
-- Migration 0053 : Plans SaaS unifiés (Standard / Pro / Premium), grille
-- tarifaire `plans_prices`, dérogations Super Admin, grâce 7j -> lecture seule,
-- et blocage RLS côté base de données.
-- =============================================================================

-- 1. Table de configuration centrale des plans (`plans`)
CREATE TABLE IF NOT EXISTS public.plans (
  id text PRIMARY KEY CHECK (id IN ('standard', 'pro', 'premium')),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  max_students integer NOT NULL CHECK (max_students > 0),
  features jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.plans (id, name, description, max_students, features, sort_order, active)
VALUES
  (
    'standard',
    'Plan Standard',
    'Pour les petites écoles',
    150,
    '["students_management","classes_management","fees_payments","auto_receipts","grades_bulletins","timetables_attendance","parent_portal","chat_email_support"]'::jsonb,
    1,
    true
  ),
  (
    'pro',
    'Plan Pro',
    'Pour les établissements en croissance',
    400,
    '["students_management","classes_management","fees_payments","auto_receipts","grades_bulletins","timetables_attendance","parent_portal","chat_email_support","school_cards","homework","communication","push_notifications","teacher_portal_full","hr_payroll","multi_campus","advanced_analytics","unpaid_alerts","team_onboarding","whatsapp_priority_support"]'::jsonb,
    2,
    true
  ),
  (
    'premium',
    'Plan Premium',
    'Pour les grands établissements et groupes scolaires',
    999999,
    '["students_management","classes_management","fees_payments","auto_receipts","grades_bulletins","timetables_attendance","parent_portal","chat_email_support","school_cards","homework","communication","push_notifications","teacher_portal_full","hr_payroll","multi_campus","advanced_analytics","unpaid_alerts","team_onboarding","whatsapp_priority_support","unlimited_students","dedicated_server","custom_branding","priority_support_24_7","custom_onboarding"]'::jsonb,
    3,
    true
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  max_students = EXCLUDED.max_students,
  features = EXCLUDED.features,
  sort_order = EXCLUDED.sort_order,
  active = EXCLUDED.active,
  updated_at = now();

-- 2. Table source unique des prix (`plans_prices`)
CREATE TABLE IF NOT EXISTS public.plans_prices (
  id text PRIMARY KEY,
  plan text NOT NULL CHECK (plan IN ('standard', 'pro')),
  periode text NOT NULL CHECK (periode IN ('monthly', 'yearly')),
  prix integer NOT NULL CHECK (prix > 0),
  duree_en_mois integer NOT NULL CHECK (duree_en_mois > 0),
  limite_eleves integer NOT NULL CHECK (limite_eleves > 0),
  chariow_product_id text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan, periode)
);

INSERT INTO public.plans_prices (id, plan, periode, prix, duree_en_mois, limite_eleves, active)
VALUES
  ('standard_monthly', 'standard', 'monthly', 10000, 1, 150, true),
  ('standard_yearly',  'standard', 'yearly',  100000, 12, 150, true),
  ('pro_monthly',      'pro',      'monthly', 25000, 1, 400, true),
  ('pro_yearly',       'pro',      'yearly',  250000, 12, 400, true)
ON CONFLICT (id) DO UPDATE SET
  plan = EXCLUDED.plan,
  periode = EXCLUDED.periode,
  prix = EXCLUDED.prix,
  duree_en_mois = EXCLUDED.duree_en_mois,
  limite_eleves = EXCLUDED.limite_eleves,
  active = EXCLUDED.active,
  updated_at = now();

-- 3. Table de paramètres SaaS globaux (ex: numéro WhatsApp pour devis Premium)
CREATE TABLE IF NOT EXISTS public.saas_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  description text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.saas_settings (key, value, description)
VALUES (
  'premium_whatsapp_number',
  '22892102868',
  'Numéro WhatsApp (format international sans +) ouvert lors des demandes de devis Plan Premium'
)
ON CONFLICT (key) DO NOTHING;

-- 4. Extensions sur `schools`, `saas_subscriptions` et `saas_payments`
ALTER TABLE public.schools
  ALTER COLUMN max_students SET DEFAULT 150;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS is_test_school boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS student_limit_override integer CHECK (student_limit_override IS NULL OR student_limit_override > 0),
  ADD COLUMN IF NOT EXISTS founder_discount_percent integer CHECK (founder_discount_percent IS NULL OR (founder_discount_percent >= 0 AND founder_discount_percent <= 100)),
  ADD COLUMN IF NOT EXISTS founder_discount_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS override_notes text;

-- Préserver les éventuelles écoles de test existantes (identifiées par nom/slug) sans les facturer
UPDATE public.schools
SET is_test_school = true,
    updated_at = now()
WHERE is_test_school = false
  AND (
    lower(coalesce(name, '')) ~ '(^|[^a-z])(test|demo|sandbox)([^a-z]|$)'
    OR lower(coalesce(slug, '')) ~ '(^|[^a-z])(test|demo|sandbox)([^a-z]|$)'
  );

ALTER TABLE public.saas_subscriptions
  ADD COLUMN IF NOT EXISTS plan_price_id text,
  ADD COLUMN IF NOT EXISTS scheduled_plan text,
  ADD COLUMN IF NOT EXISTS scheduled_plan_price_id text,
  ADD COLUMN IF NOT EXISTS scheduled_starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_period_end timestamptz;

ALTER TABLE public.saas_payments
  ADD COLUMN IF NOT EXISTS plan_price_id text,
  ADD COLUMN IF NOT EXISTS duration_months integer,
  ADD COLUMN IF NOT EXISTS max_students integer;

-- 5. Droits et RLS sur les nouvelles tables de catalogue
GRANT SELECT ON TABLE public.plans TO anon, authenticated;
GRANT SELECT ON TABLE public.plans_prices TO anon, authenticated;
GRANT SELECT ON TABLE public.saas_settings TO anon, authenticated;
GRANT ALL ON TABLE public.plans TO service_role;
GRANT ALL ON TABLE public.plans_prices TO service_role;
GRANT ALL ON TABLE public.saas_settings TO service_role;

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saas_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read active plans" ON public.plans;
CREATE POLICY "Public can read active plans"
  ON public.plans FOR SELECT
  TO anon, authenticated
  USING (active = true);

DROP POLICY IF EXISTS "Public can read active plans_prices" ON public.plans_prices;
CREATE POLICY "Public can read active plans_prices"
  ON public.plans_prices FOR SELECT
  TO anon, authenticated
  USING (active = true);

DROP POLICY IF EXISTS "Public can read saas_settings" ON public.saas_settings;
CREATE POLICY "Public can read saas_settings"
  ON public.saas_settings FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Super admins manage plans" ON public.plans;
CREATE POLICY "Super admins manage plans"
  ON public.plans FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Super admins manage plans_prices" ON public.plans_prices;
CREATE POLICY "Super admins manage plans_prices"
  ON public.plans_prices FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Super admins manage saas_settings" ON public.saas_settings;
CREATE POLICY "Super admins manage saas_settings"
  ON public.saas_settings FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- 6. Fonctions SQL centrales d'évaluation de licence, quota et lecture seule
CREATE OR REPLACE FUNCTION public.get_effective_school_plan(target_school_id uuid)
RETURNS TABLE (
  plan_key text,
  max_students integer,
  is_pro boolean,
  is_read_only boolean,
  is_test_school boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_school record;
  v_sub record;
  v_has_sub boolean := false;
  v_plan_text text;
  v_resolved_plan text;
  v_max_students integer;
  v_is_pro boolean;
  v_is_read_only boolean := false;
BEGIN
  SELECT s.id, s.subscription_status, s.subscription_plan, s.max_students,
         s.is_test_school, s.student_limit_override
  INTO v_school
  FROM public.schools s
  WHERE s.id = target_school_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'standard'::text, 150, false, true, false;
    RETURN;
  END IF;

  IF coalesce(v_school.is_test_school, false) THEN
    v_max_students := coalesce(v_school.student_limit_override, 999999);
    RETURN QUERY SELECT 'premium'::text, v_max_students, true, false, true;
    RETURN;
  END IF;

  SELECT ss.status, ss.plan_name, ss.current_period_end,
         ss.scheduled_plan, ss.scheduled_starts_at, ss.scheduled_period_end
  INTO v_sub
  FROM public.saas_subscriptions ss
  WHERE ss.school_id = target_school_id
  ORDER BY ss.updated_at DESC NULLS LAST, ss.created_at DESC NULLS LAST
  LIMIT 1;
  v_has_sub := FOUND;

  -- Rétrogradation planifiée arrivée à échéance
  IF v_has_sub
     AND v_sub.scheduled_plan IS NOT NULL
     AND v_sub.scheduled_starts_at IS NOT NULL
     AND now() >= v_sub.scheduled_starts_at THEN
    v_plan_text := lower(v_sub.scheduled_plan);
    IF v_sub.scheduled_period_end IS NOT NULL AND now() > (v_sub.scheduled_period_end + interval '7 days') THEN
      v_is_read_only := true;
    END IF;
  ELSIF v_has_sub THEN
    v_plan_text := lower(coalesce(nullif(trim(v_sub.plan_name), ''), v_school.subscription_plan, 'starter'));

    IF v_school.subscription_status = 'suspended' OR v_sub.status = 'expired' THEN
      IF v_sub.current_period_end IS NOT NULL AND v_sub.status <> 'trial' AND now() <= (v_sub.current_period_end + interval '7 days') THEN
        v_is_read_only := false;
      ELSE
        v_is_read_only := true;
      END IF;
    ELSIF v_sub.current_period_end IS NOT NULL AND now() > v_sub.current_period_end THEN
      IF v_sub.status = 'trial' THEN
        v_is_read_only := true;
      ELSIF now() > (v_sub.current_period_end + interval '7 days') THEN
        v_is_read_only := true;
      END IF;
    END IF;
  ELSE
    v_plan_text := lower(coalesce(v_school.subscription_plan, 'starter'));
    IF v_school.subscription_status = 'suspended' THEN
      v_is_read_only := true;
    END IF;
  END IF;

  IF v_plan_text ~ '(premium|illimit)' THEN
    v_resolved_plan := 'premium';
    v_max_students := 999999;
    v_is_pro := true;
  ELSIF v_plan_text ~ '(^|[^a-z])pro([^a-z]|$)' OR v_plan_text LIKE '%plan pro%' THEN
    v_resolved_plan := 'pro';
    v_max_students := 400;
    v_is_pro := true;
  ELSE
    v_resolved_plan := 'standard';
    v_max_students := 150;
    v_is_pro := false;
  END IF;

  IF v_school.student_limit_override IS NOT NULL AND v_school.student_limit_override > 0 THEN
    v_max_students := v_school.student_limit_override;
  END IF;

  RETURN QUERY SELECT v_resolved_plan, v_max_students, v_is_pro, v_is_read_only, false;
END;
$$;

CREATE OR REPLACE FUNCTION public.school_has_feature(target_school_id uuid, feature_key text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_eff record;
  v_features jsonb;
BEGIN
  IF public.is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT * INTO v_eff FROM public.get_effective_school_plan(target_school_id);
  IF v_eff.is_test_school THEN
    RETURN true;
  END IF;

  SELECT p.features INTO v_features
  FROM public.plans p
  WHERE p.id = v_eff.plan_key;

  IF v_features IS NULL THEN
    RETURN false;
  END IF;

  RETURN v_features ? feature_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.school_is_writable(target_school_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_eff record;
BEGIN
  IF public.is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT * INTO v_eff FROM public.get_effective_school_plan(target_school_id);
  RETURN NOT coalesce(v_eff.is_read_only, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.school_can_add_student(target_school_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_eff record;
  v_count integer;
BEGIN
  IF public.is_super_admin() THEN
    RETURN true;
  END IF;

  SELECT * INTO v_eff FROM public.get_effective_school_plan(target_school_id);
  IF coalesce(v_eff.is_read_only, false) THEN
    RETURN false;
  END IF;

  IF v_eff.is_test_school OR v_eff.max_students >= 999999 THEN
    RETURN true;
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.students s
  WHERE s.school_id = target_school_id;

  RETURN v_count < v_eff.max_students;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_effective_school_plan(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.school_has_feature(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.school_is_writable(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.school_can_add_student(uuid) TO authenticated, service_role;

-- 7. Politiques RLS RESTRICTIVES pour faire appliquer le plan, le quota et la lecture seule côté PostgreSQL
-- 7a. Fonctionnalités réservées Pro & Premium (homework, communications, announcements, notifications, user_devices, staff_invitation_codes)
DROP POLICY IF EXISTS "RLS Pro gate homework read" ON public.homework;
DROP POLICY IF EXISTS "RLS Pro gate homework write" ON public.homework;
CREATE POLICY "RLS Pro gate homework read"
  ON public.homework AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.school_has_feature(school_id, 'homework'));
CREATE POLICY "RLS Pro gate homework write"
  ON public.homework AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_has_feature(school_id, 'homework') AND public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate homework update" ON public.homework;
CREATE POLICY "RLS Pro gate homework update"
  ON public.homework AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_has_feature(school_id, 'homework') AND public.school_is_writable(school_id))
  WITH CHECK (public.school_has_feature(school_id, 'homework') AND public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate homework delete" ON public.homework;
CREATE POLICY "RLS Pro gate homework delete"
  ON public.homework AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_has_feature(school_id, 'homework') AND public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate communications read" ON public.communications;
DROP POLICY IF EXISTS "RLS Pro gate communications write" ON public.communications;
CREATE POLICY "RLS Pro gate communications read"
  ON public.communications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.school_has_feature(school_id, 'communication'));
CREATE POLICY "RLS Pro gate communications write"
  ON public.communications AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_has_feature(school_id, 'communication') AND public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate announcements read" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements write" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements update" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements delete" ON public.announcements;
CREATE POLICY "RLS Pro gate announcements read"
  ON public.announcements AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.school_has_feature(school_id, 'communication'));
CREATE POLICY "RLS Pro gate announcements write"
  ON public.announcements AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_has_feature(school_id, 'communication') AND public.school_is_writable(school_id));
CREATE POLICY "RLS Pro gate announcements update"
  ON public.announcements AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_has_feature(school_id, 'communication') AND public.school_is_writable(school_id))
  WITH CHECK (public.school_has_feature(school_id, 'communication') AND public.school_is_writable(school_id));
CREATE POLICY "RLS Pro gate announcements delete"
  ON public.announcements AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_has_feature(school_id, 'communication') AND public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate staff invitations write" ON public.staff_invitation_codes;
CREATE POLICY "RLS Pro gate staff invitations write"
  ON public.staff_invitation_codes AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_has_feature(school_id, 'hr_payroll') AND public.school_is_writable(school_id));

-- 7b. Blocage strict de l'ajout d'élève au-delà du quota + lecture seule sur les écritures des tables cœur
DROP POLICY IF EXISTS "RLS quota and writable gate students insert" ON public.students;
DROP POLICY IF EXISTS "RLS writable gate students update" ON public.students;
DROP POLICY IF EXISTS "RLS writable gate students delete" ON public.students;
CREATE POLICY "RLS quota and writable gate students insert"
  ON public.students AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_can_add_student(school_id));
CREATE POLICY "RLS writable gate students update"
  ON public.students AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate students delete"
  ON public.students AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS writable gate classes insert" ON public.classes;
DROP POLICY IF EXISTS "RLS writable gate classes update" ON public.classes;
DROP POLICY IF EXISTS "RLS writable gate classes delete" ON public.classes;
CREATE POLICY "RLS writable gate classes insert"
  ON public.classes AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate classes update"
  ON public.classes AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate classes delete"
  ON public.classes AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS writable gate payments insert" ON public.payments;
DROP POLICY IF EXISTS "RLS writable gate payments update" ON public.payments;
DROP POLICY IF EXISTS "RLS writable gate payments delete" ON public.payments;
CREATE POLICY "RLS writable gate payments insert"
  ON public.payments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate payments update"
  ON public.payments AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate payments delete"
  ON public.payments AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS writable gate primary_grades insert" ON public.primary_grades;
DROP POLICY IF EXISTS "RLS writable gate primary_grades update" ON public.primary_grades;
DROP POLICY IF EXISTS "RLS writable gate primary_grades delete" ON public.primary_grades;
CREATE POLICY "RLS writable gate primary_grades insert"
  ON public.primary_grades AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate primary_grades update"
  ON public.primary_grades AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate primary_grades delete"
  ON public.primary_grades AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS writable gate secondary_grades insert" ON public.secondary_grades;
DROP POLICY IF EXISTS "RLS writable gate secondary_grades update" ON public.secondary_grades;
DROP POLICY IF EXISTS "RLS writable gate secondary_grades delete" ON public.secondary_grades;
CREATE POLICY "RLS writable gate secondary_grades insert"
  ON public.secondary_grades AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate secondary_grades update"
  ON public.secondary_grades AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate secondary_grades delete"
  ON public.secondary_grades AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS writable gate attendance insert" ON public.attendance;
DROP POLICY IF EXISTS "RLS writable gate attendance update" ON public.attendance;
CREATE POLICY "RLS writable gate attendance insert"
  ON public.attendance AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate attendance update"
  ON public.attendance AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
