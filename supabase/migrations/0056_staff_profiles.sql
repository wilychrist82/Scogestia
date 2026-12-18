-- Fiche administrative et professionnelle complète du personnel (enseignant & administration)
CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  user_school_role_id UUID REFERENCES public.user_school_roles(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'enseignant',
  is_active BOOLEAN NOT NULL DEFAULT true,

  -- Identité & Affectation
  last_name TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  gender TEXT,
  matricule TEXT,
  assigned_class TEXT,
  date_of_birth TEXT,
  job_function TEXT,
  corps TEXT,
  category TEXT,

  -- Diplômes & Qualifications
  academic_diploma TEXT,
  academic_diploma_year TEXT,
  professional_diploma TEXT,
  professional_diploma_year TEXT,

  -- Carrière & Prise de service
  first_service_date TEXT,
  first_post TEXT,
  first_post_year TEXT,
  current_post TEXT,

  -- Contacts & Coordonnées bancaires
  phone TEXT,
  emergency_contact TEXT,
  bank_name TEXT,
  bank_account_number TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_profiles_role_id
  ON public.staff_profiles(user_school_role_id)
  WHERE user_school_role_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_staff_profiles_school
  ON public.staff_profiles(school_id, last_name, first_name);

CREATE OR REPLACE FUNCTION public.set_staff_profiles_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_staff_profiles_updated_at ON public.staff_profiles;
CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON public.staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_staff_profiles_updated_at();

ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "School staff direction can view staff profiles" ON public.staff_profiles;
CREATE POLICY "School staff direction can view staff profiles"
  ON public.staff_profiles FOR SELECT
  USING (
    school_id IN (
      SELECT school_id FROM public.user_school_roles
      WHERE user_id = auth.uid()
        AND role IN ('admin', 'super_admin', 'directeur', 'censeur', 'secretaire', 'surveillant', 'conseiller', 'enseignant')
    )
  );

DROP POLICY IF EXISTS "School direction can manage staff profiles" ON public.staff_profiles;
CREATE POLICY "School direction can manage staff profiles"
  ON public.staff_profiles FOR ALL
  USING (
    school_id IN (
      SELECT school_id FROM public.user_school_roles
      WHERE user_id = auth.uid()
        AND role IN ('admin', 'super_admin', 'directeur', 'censeur', 'secretaire')
    )
  )
  WITH CHECK (
    school_id IN (
      SELECT school_id FROM public.user_school_roles
      WHERE user_id = auth.uid()
        AND role IN ('admin', 'super_admin', 'directeur', 'censeur', 'secretaire')
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_profiles TO authenticated;
GRANT ALL ON public.staff_profiles TO service_role;
