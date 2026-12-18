-- Ajout de la colonne "category" (Catégories A1, A2, A3, A, B, C, D) au dossier du personnel
ALTER TABLE public.staff_profiles
  ADD COLUMN IF NOT EXISTS corps TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT;

NOTIFY pgrst, 'reload schema';
