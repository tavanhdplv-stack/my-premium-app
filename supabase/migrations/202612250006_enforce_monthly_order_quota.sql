-- Migration: 202612250006_enforce_monthly_order_quota.sql
-- Purpose:
--   Enforce per-shop monthly_order_limit at the PostgreSQL database level (BEFORE INSERT on public.orders)
--   so sub-shops with a capped package (e.g. 50 / 100 / 200 orders/month) cannot bypass quota from modified clients.
--   Primary admin ('namfon') and shops with monthly_order_limit = 0 remain unlimited.

CREATE OR REPLACE FUNCTION public.enforce_shop_monthly_order_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_limit integer;
  v_month_start text;
  v_used integer;
BEGIN
  v_slug := lower(trim(coalesce(NEW.shop_id, 'namfon')));
  IF v_slug = '' OR v_slug IN ('namfon', '2055796816', '02055796816') THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(monthly_order_limit, 0)
  INTO v_limit
  FROM public.shop_accounts
  WHERE shop_slug = v_slug
  LIMIT 1;

  IF NOT FOUND OR v_limit IS NULL OR v_limit <= 0 THEN
    RETURN NEW;
  END IF;

  v_month_start := to_char((now() AT TIME ZONE 'Asia/Vientiane'), 'YYYY-MM') || '-01';

  SELECT COUNT(*)::int
  INTO v_used
  FROM public.orders
  WHERE shop_id = v_slug
    AND coalesce(status, '') <> 'ຍົກເລີກອໍເດີ'
    AND coalesce(
      nullif(trim(order_date), ''),
      to_char(created_at AT TIME ZONE 'Asia/Vientiane', 'YYYY-MM-DD')
    ) >= v_month_start;

  IF v_used >= v_limit THEN
    RAISE EXCEPTION 'ORDER_QUOTA_EXCEEDED: ໂຄຕ້າອໍເດີປະຈຳເດືອນເຕັມແລ້ວ (%/% ອໍເດີ) ກະລຸນາອັບເກຣດແພັກເກດ', v_used, v_limit
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_monthly_order_quota ON public.orders;
CREATE TRIGGER trg_enforce_monthly_order_quota
BEFORE INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.enforce_shop_monthly_order_quota();
