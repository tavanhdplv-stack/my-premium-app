-- ============================================================================
-- Migration: 202612220003_shop_allow_stock_catalog.sql
-- Purpose:
--   1) Add per-shop `allow_stock_catalog` permission flag (default false for
--      customer shops, true for primary shop 'namfon') so Primary Admin can
--      toggle public stock/product share links (/stock?shop=...) ON or OFF
--      directly from each shop's settings page.
--   2) Enforce `allow_stock_catalog` inside `public.get_public_stock_catalog`
--      so locked shops never leak inventory rows via direct RPC calls.
-- ============================================================================

BEGIN;

ALTER TABLE IF EXISTS public.shop_accounts
  ADD COLUMN IF NOT EXISTS allow_stock_catalog boolean NOT NULL DEFAULT false;

UPDATE public.shop_accounts
  SET allow_stock_catalog = true
  WHERE shop_slug = 'namfon' OR phone = '2055796816';

ALTER TABLE IF EXISTS public.public_shop_profiles
  ADD COLUMN IF NOT EXISTS allow_stock_catalog boolean NOT NULL DEFAULT false;

UPDATE public.public_shop_profiles
  SET allow_stock_catalog = true
  WHERE shop_id = 'namfon';

ALTER TABLE IF EXISTS public.shop_invites
  ADD COLUMN IF NOT EXISTS allow_stock_catalog boolean NOT NULL DEFAULT false;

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
  permission AS (
    SELECT
      t.target_shop,
      (
        t.target_shop = 'namfon'
        OR EXISTS (
          SELECT 1
          FROM public.shop_accounts sa
          WHERE sa.shop_slug = t.target_shop
            AND sa.allow_stock_catalog = true
        )
      ) AS is_allowed
    FROM target t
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
  CROSS JOIN permission p
  WHERE p.is_allowed = true
    AND i.resolved_shop = p.target_shop
  ORDER BY i.id ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_stock_catalog(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_stock_catalog(text) TO anon, authenticated;

COMMIT;
