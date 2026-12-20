-- ============================================================================
-- Migration: 202612200001_stock_catalog_rpc_and_revoke_anon_payout.sql
-- Purpose:
--   1) Create safe public RPC `get_public_stock_catalog(p_shop_id)` to replace
--      the SECURITY DEFINER view `public.stock_catalog` (clears Supabase
--      Security Advisor ERROR without exposing `stocks.cost_price`).
--   2) Revoke unnecessary `anon` EXECUTE privilege on `get_agent_own_payouts()`.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_public_stock_catalog(
  p_shop_id text DEFAULT 'namfon'
)
RETURNS TABLE (
  id uuid,
  item_name text,
  selling_price numeric,
  image_url text,
  quantity numeric,
  shop text,
  ordering boolean,
  category text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  WITH target AS (
    SELECT CASE
      WHEN lower(coalesce(nullif(trim(p_shop_id), ''), 'namfon')) IN ('2055796816', '02055796816')
        THEN 'namfon'
      ELSE lower(coalesce(nullif(trim(p_shop_id), ''), 'namfon'))
    END AS target_shop
  ),
  inventory AS (
    SELECT
      s.id,
      s.item_name,
      s.selling_price,
      s.image_url,
      s.quantity,
      s.notes,
      CASE
        WHEN lower(coalesce(nullif(trim(s.shop_id), ''), substring(s.notes, '(?i)\[SHOP:([a-z0-9_-]+)\]'), 'namfon'))
             IN ('2055796816', '02055796816')
          THEN 'namfon'
        ELSE lower(coalesce(nullif(trim(s.shop_id), ''), substring(s.notes, '(?i)\[SHOP:([a-z0-9_-]+)\]'), 'namfon'))
      END AS resolved_shop
    FROM public.stocks s
  )
  SELECT
    i.id,
    i.item_name,
    i.selling_price,
    i.image_url,
    i.quantity,
    i.resolved_shop AS shop,
    coalesce(i.notes LIKE '#ORDERING#%', false) AS ordering,
    coalesce(substring(i.notes, '^#(?:ORDERING|INSTOCK)# \[CAT:([^]]{1,48})\]'), '') AS category
  FROM inventory i
  CROSS JOIN target t
  WHERE i.resolved_shop = t.target_shop
  ORDER BY i.id ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_stock_catalog(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_stock_catalog(text) TO anon, authenticated;

-- Tighten agent payout RPC: authenticated sessions only (never anon)
REVOKE ALL ON FUNCTION public.get_agent_own_payouts() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_agent_own_payouts() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_agent_own_payouts() TO authenticated;

COMMIT;
