-- Keep published student records available through short-lived signed URLs only.
UPDATE storage.buckets
SET public = false
WHERE id = 'bulletins';

-- Bulletin uploads and downloads are mediated by server-side code using service_role.
DROP POLICY IF EXISTS "Les parents peuvent lire les bulletins de leurs enfants" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload bulletins" ON storage.objects;
