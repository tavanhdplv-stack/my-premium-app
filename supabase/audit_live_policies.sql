-- ============================================================================
-- READ-ONLY LIVE SUPABASE SECURITY AUDIT SCRIPT
-- Run in Supabase Dashboard -> SQL Editor (makes ZERO changes, returns ZERO customer rows)
-- Redact any personal emails/phones/secrets if any appear in policy expressions before saving.
-- ============================================================================

-- 1. RLS enabled/forced status on all public tables
SELECT
  c.relnamespace::regnamespace::text AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
ORDER BY c.relname;

-- 2. All active RLS policies on public tables
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 3. Table-level privileges (grants) for anon, authenticated, and PUBLIC
SELECT
  table_schema,
  table_name,
  grantee,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('anon', 'authenticated', 'PUBLIC')
GROUP BY table_schema, table_name, grantee
ORDER BY table_name, grantee;

-- 4. Storage buckets configuration (public flag, file size limit, allowed mime types)
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
FROM storage.buckets
ORDER BY name;

-- 5. Active RLS policies on storage.objects and storage.buckets
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'storage'
ORDER BY tablename, policyname;
