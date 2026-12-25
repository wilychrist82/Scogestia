-- =============================================================================
-- Migration 0061 : Privilèges table `authenticated` sur les tables académiques
-- Garantit que les politiques RLS s'exécutent sans erreur 42501 ("permission denied")
-- pour `primary_monthly_ranks`, `primary_bulletin_info`, `timetable_slots`, etc.
-- =============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.primary_monthly_ranks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.primary_bulletin_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.primary_grades TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.secondary_grades TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.timetable_slots TO authenticated;
GRANT SELECT ON TABLE public.published_bulletins TO authenticated;
