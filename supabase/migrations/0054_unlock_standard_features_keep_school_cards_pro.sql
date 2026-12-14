-- =============================================================================
-- Migration 0054 : Ouverture de Devoirs, Communication, Annonces, Personnel,
-- Impayés et Rapports au Plan Standard ; seul le module `Carte scolaire`
-- (`school_cards`) reste verrouillé sur Plan Pro / Premium.
-- =============================================================================

-- 1. Mettre à jour la liste des fonctionnalités autorisées du Plan Standard
UPDATE public.plans
SET features = '["students_management","classes_management","fees_payments","auto_receipts","grades_bulletins","timetables_attendance","parent_portal","chat_email_support","homework","communication","push_notifications","teacher_portal_full","hr_payroll","advanced_analytics","unpaid_alerts"]'::jsonb,
    updated_at = now()
WHERE id = 'standard';

-- 2. Assouplir les politiques RLS restrictives sur homework, communications,
-- announcements et staff_invitation_codes (tout en gardant `school_is_writable`
-- pour le mode lecture seule après expiration + 7 jours de grâce).
DROP POLICY IF EXISTS "RLS Pro gate homework read" ON public.homework;
DROP POLICY IF EXISTS "RLS Pro gate homework write" ON public.homework;
DROP POLICY IF EXISTS "RLS Pro gate homework update" ON public.homework;
DROP POLICY IF EXISTS "RLS Pro gate homework delete" ON public.homework;

DROP POLICY IF EXISTS "RLS writable gate homework insert" ON public.homework;
DROP POLICY IF EXISTS "RLS writable gate homework update" ON public.homework;
DROP POLICY IF EXISTS "RLS writable gate homework delete" ON public.homework;
CREATE POLICY "RLS writable gate homework insert"
  ON public.homework AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate homework update"
  ON public.homework AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate homework delete"
  ON public.homework AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate communications read" ON public.communications;
DROP POLICY IF EXISTS "RLS Pro gate communications write" ON public.communications;
DROP POLICY IF EXISTS "RLS writable gate communications insert" ON public.communications;
CREATE POLICY "RLS writable gate communications insert"
  ON public.communications AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate announcements read" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements write" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements update" ON public.announcements;
DROP POLICY IF EXISTS "RLS Pro gate announcements delete" ON public.announcements;
DROP POLICY IF EXISTS "RLS writable gate announcements insert" ON public.announcements;
DROP POLICY IF EXISTS "RLS writable gate announcements update" ON public.announcements;
DROP POLICY IF EXISTS "RLS writable gate announcements delete" ON public.announcements;
CREATE POLICY "RLS writable gate announcements insert"
  ON public.announcements AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate announcements update"
  ON public.announcements AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.school_is_writable(school_id))
  WITH CHECK (public.school_is_writable(school_id));
CREATE POLICY "RLS writable gate announcements delete"
  ON public.announcements AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.school_is_writable(school_id));

DROP POLICY IF EXISTS "RLS Pro gate staff invitations write" ON public.staff_invitation_codes;
DROP POLICY IF EXISTS "RLS writable gate staff invitations insert" ON public.staff_invitation_codes;
CREATE POLICY "RLS writable gate staff invitations insert"
  ON public.staff_invitation_codes AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.school_is_writable(school_id));
