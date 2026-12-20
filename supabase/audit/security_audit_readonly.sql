-- =====================================================================
-- READ-ONLY SECURITY AUDIT (ກວດຢ່າງດຽວ — ບໍ່ແກ້ໄຂ / ບໍ່ລຶບ ຂໍ້ມູນໃດໆ)
-- ວິທີໃຊ້: Supabase Dashboard -> SQL Editor -> New query
--   ວາງທັງໝົດ -> ເລືອກ (highlight) ທີລະ BLOCK -> ກົດ Run (Ctrl+Enter)
--   ແລ້ວ Export/Copy ຜົນລັບຂອງ BLOCK 1 ແລະ BLOCK 2 ສົ່ງກັບມາ
-- ທຸກຄຳສັ່ງເປັນ SELECT ເທົ່ານັ້ນ ແລະ ບໍ່ສະແດງຄ່າ PIN/ລະຫັດ/ຂໍ້ມູນລູກຄ້າ
-- =====================================================================


-- =====================================================================
-- BLOCK 1: ຕາຕະລາງໃດ ທີ່ຄົນນອກ (anon key ທີ່ຢູ່ໃນໜ້າເວັບ) ອ່ານ/ແກ້/ລຶບ ໄດ້
-- =====================================================================
WITH t AS (
  SELECT c.oid, c.relname AS table_name, c.relrowsecurity AS rls_on
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
),
p AS (
  SELECT
    tablename,
    count(*) AS policy_count,
    count(*) FILTER (
      WHERE ('anon' = ANY (roles) OR 'public' = ANY (roles))
        AND (qual = 'true' OR with_check = 'true' OR (cmd = 'INSERT' AND with_check IS NULL))
    ) AS open_anon_policies,
    string_agg(policyname || ' [' || cmd || ' -> ' || array_to_string(roles, ',') || ']', '; ') AS policies
  FROM pg_policies
  WHERE schemaname = 'public'
  GROUP BY tablename
),
r AS (
  SELECT
    t.table_name,
    t.rls_on,
    has_table_privilege('anon', t.oid, 'SELECT') AS anon_select,
    has_table_privilege('anon', t.oid, 'INSERT') AS anon_insert,
    has_table_privilege('anon', t.oid, 'UPDATE') AS anon_update,
    has_table_privilege('anon', t.oid, 'DELETE') AS anon_delete,
    coalesce(p.policy_count, 0) AS policy_count,
    coalesce(p.open_anon_policies, 0) AS open_anon_policies,
    p.policies
  FROM t
  LEFT JOIN p ON p.tablename = t.table_name
)
SELECT
  CASE
    WHEN NOT rls_on AND (anon_select OR anon_update OR anon_delete) THEN 1
    WHEN rls_on AND open_anon_policies > 0 THEN 2
    WHEN rls_on AND policy_count > 0 THEN 3
    ELSE 4
  END AS severity,
  CASE
    WHEN NOT rls_on AND (anon_select OR anon_update OR anon_delete) THEN 'CRITICAL: RLS ປິດ — ໃຜມີ anon key ອ່ານ/ແກ້/ລຶບ ໄດ້ທັງໝົດ'
    WHEN rls_on AND open_anon_policies > 0 THEN 'HIGH: RLS ເປີດ ແຕ່ມີ policy ເປີດໃຫ້ anon ແບບ true (ເທົ່າກັບເປີດ)'
    WHEN rls_on AND policy_count > 0 THEN 'REVIEW: ມີ policy ເງື່ອນໄຂ — ຕ້ອງກວດລາຍລະອຽດ'
    WHEN rls_on THEN 'LOCKED: RLS ເປີດ ບໍ່ມີ policy (anon ເຂົ້າບໍ່ໄດ້)'
    ELSE 'OK: anon ບໍ່ມີສິດ'
  END AS risk,
  table_name,
  rls_on,
  anon_select,
  anon_insert,
  anon_update,
  anon_delete,
  policy_count,
  open_anon_policies,
  policies
FROM r
ORDER BY severity, table_name;


-- =====================================================================
-- BLOCK 2: Storage bucket ສາທາລະນະ, ຟັງຊັນ SECURITY DEFINER,
--          ແລະ ຈຳນວນແຖວຂໍ້ມູນສຳຄັນໃນ notes (ນັບຢ່າງດຽວ ບໍ່ສະແດງເນື້ອຫາ)
-- =====================================================================
SELECT 'storage_bucket' AS check_type,
       b.id::text AS name,
       CASE WHEN b.public THEN 'PUBLIC: ໃຜມີ URL ກໍເປີດໄດ້' ELSE 'private' END AS result
FROM storage.buckets b

UNION ALL

SELECT 'security_definer_function',
       n.nspname || '.' || p.proname,
       CASE WHEN has_function_privilege('anon', p.oid, 'EXECUTE')
            THEN 'anon ເອີ້ນໃຊ້ໄດ້ (ຕ້ອງກວດວ່າປອດໄພ)'
            ELSE 'anon ເອີ້ນບໍ່ໄດ້' END
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef

UNION ALL

SELECT 'notes_sensitive_rows',
       'shop user accounts (___SHOP_USER_*)',
       count(*)::text || ' rows'
FROM public.notes
WHERE starts_with(title, '___SHOP_USER_')

UNION ALL

SELECT 'notes_sensitive_rows',
       'system settings (___SYSTEM_SETTINGS*)',
       count(*)::text || ' rows'
FROM public.notes
WHERE starts_with(title, '___SYSTEM_SETTINGS')

ORDER BY 1, 2;
