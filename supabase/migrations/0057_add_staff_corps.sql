-- Ajout du champ "corps" (ex: I, IS, IA) au dossier administratif du personnel
ALTER TABLE public.staff_profiles
  ADD COLUMN IF NOT EXISTS corps TEXT;
