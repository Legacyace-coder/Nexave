-- Backfill profiles for Auth users who existed before the profile trigger was installed.
-- Only inserts missing profile rows; it does not overwrite existing profile data.
INSERT INTO public.profiles (id, name)
SELECT
  u.id,
  NULLIF(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), '')
FROM auth.users AS u
LEFT JOIN public.profiles AS p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;
