-- ============================================================================
-- Migration: 202612220004_shop_monthly_order_plan.sql
-- Purpose:
--   Add per-shop monthly order limit (`monthly_order_limit`) and monthly
--   package price (`monthly_price_lak`) to `shop_accounts` and `shop_invites`
--   so Admin can set order quota & monthly price directly when creating or
--   editing a customer shop, and track daily & monthly usage cleanly.
-- ============================================================================

BEGIN;

ALTER TABLE IF EXISTS public.shop_accounts
  ADD COLUMN IF NOT EXISTS monthly_order_limit integer NOT NULL DEFAULT 0 CHECK (monthly_order_limit >= 0),
  ADD COLUMN IF NOT EXISTS monthly_price_lak numeric NOT NULL DEFAULT 0 CHECK (monthly_price_lak >= 0);

UPDATE public.shop_accounts
  SET monthly_order_limit = 0, monthly_price_lak = 0
  WHERE shop_slug = 'namfon' OR phone = '2055796816';

ALTER TABLE IF EXISTS public.shop_invites
  ADD COLUMN IF NOT EXISTS monthly_order_limit integer NOT NULL DEFAULT 0 CHECK (monthly_order_limit >= 0),
  ADD COLUMN IF NOT EXISTS monthly_price_lak numeric NOT NULL DEFAULT 0 CHECK (monthly_price_lak >= 0);

COMMIT;
