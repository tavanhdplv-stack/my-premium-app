-- ============================================================================
-- Rollback Script: 202611300001_rollback.sql
-- Purpose: Safely revert RLS policies/RPCs added in 202611300001 without
--          dropping customer data or order records.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.create_admin_order_atomic(jsonb, text);
DROP FUNCTION IF EXISTS public.create_storefront_order_atomic(text, jsonb, jsonb, jsonb, text);
DROP FUNCTION IF EXISTS public.track_storefront_order(text, text, text);
DROP FUNCTION IF EXISTS public.get_public_order_by_token(text, text);
DROP FUNCTION IF EXISTS public.update_public_shipping_by_token(text, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.batch_update_orders_status(text[], text, jsonb);
DROP FUNCTION IF EXISTS public.record_storefront_visitor(text, text);
DROP FUNCTION IF EXISTS public.upsert_fb_webhook_message(text, text, text, text, text, timestamptz);

DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- Note: Keep RLS enabled on private credential tables even on rollback
ALTER TABLE IF EXISTS public.orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notes DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.wallets DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.stocks DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.stock_movements DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.agents DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.conversations DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_products DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_categories DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_orders DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_settings DISABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS public.is_shop_member(text);
DROP FUNCTION IF EXISTS public.is_primary_admin();
DROP FUNCTION IF EXISTS public.jwt_agent_id();
DROP FUNCTION IF EXISTS public.jwt_app_role();
DROP FUNCTION IF EXISTS public.jwt_shop_id();

COMMIT;
