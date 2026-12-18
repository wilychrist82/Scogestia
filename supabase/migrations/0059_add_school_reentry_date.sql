-- Date officielle de la rentrée scolaire de l'établissement (affichée comme "Date d'entrée" sur les bulletins)
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS reentry_date TEXT;

NOTIFY pgrst, 'reload schema';
