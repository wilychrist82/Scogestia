-- ============================================================================
-- Migration 0060 : Verrouillage des IDs produits Chariow dans `plans_prices`
-- et durcissement de `get_effective_school_plan` pour les écoles suspendues.
-- ============================================================================

-- 1. Associer les identifiants officiels des 4 produits Chariow publiés
--    (protège le checkout même si un libellé est renommé dans Chariow)
UPDATE public.plans_prices
SET chariow_product_id = 'prd_0u88yil6', updated_at = now()
WHERE id = 'standard_monthly';

UPDATE public.plans_prices
SET chariow_product_id = 'prd_vb09xupu', updated_at = now()
WHERE id = 'standard_yearly';

UPDATE public.plans_prices
SET chariow_product_id = 'prd_2f8lhg74', updated_at = now()
WHERE id = 'pro_monthly';

UPDATE public.plans_prices
SET chariow_product_id = 'prd_kqvwb7xf', updated_at = now()
WHERE id = 'pro_yearly';

-- 2. Corriger `get_effective_school_plan` :
--    Une école explicitement `suspended` est TOUJOURS bloquée en écriture (lecture seule RLS),
--    même si son ancienne date `current_period_end` n'est pas encore dépassée.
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
  v_plan_text text := 'standard';
  v_resolved_plan text := 'standard';
  v_max_students integer := 150;
  v_is_pro boolean := false;
  v_is_read_only boolean := false;
BEGIN
  SELECT s.subscription_status, s.subscription_plan, s.max_students,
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

  -- Une suspension manuelle bloque immédiatement toute écriture
  IF v_school.subscription_status = 'suspended' THEN
    v_is_read_only := true;
    v_plan_text := lower(coalesce(nullif(trim(v_sub.plan_name), ''), v_school.subscription_plan, 'starter'));
  ELSIF v_has_sub
     AND v_sub.scheduled_plan IS NOT NULL
     AND v_sub.scheduled_starts_at IS NOT NULL
     AND now() >= v_sub.scheduled_starts_at THEN
    v_plan_text := lower(v_sub.scheduled_plan);
    IF v_sub.scheduled_period_end IS NOT NULL AND now() > (v_sub.scheduled_period_end + interval '7 days') THEN
      v_is_read_only := true;
    END IF;
  ELSIF v_has_sub THEN
    v_plan_text := lower(coalesce(nullif(trim(v_sub.plan_name), ''), v_school.subscription_plan, 'starter'));

    IF v_sub.status = 'expired' THEN
      IF v_sub.current_period_end IS NOT NULL
         AND v_sub.status <> 'trial'
         AND v_plan_text !~ '(essai|trial)'
         AND now() <= (v_sub.current_period_end + interval '7 days') THEN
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

NOTIFY pgrst, 'reload schema';
