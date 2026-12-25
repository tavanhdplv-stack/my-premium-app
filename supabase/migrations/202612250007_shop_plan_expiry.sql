-- Migration: 202612250007_shop_plan_expiry.sql
-- Purpose:
--   1. Add optional per-shop billing cycle expiry column `plan_expires_at` (NULL = no expiry / unlimited).
--   2. Update `enforce_shop_monthly_order_quota()` trigger on `public.orders` to also block new orders
--      when a sub-shop's subscription has expired (`now() > plan_expires_at`).

ALTER TABLE public.shop_accounts
  ADD COLUMN IF NOT EXISTS plan_expires_at timestamptz;

CREATE OR REPLACE FUNCTION public.enforce_shop_monthly_order_quota()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_limit integer;
  v_expires_at timestamptz;
  v_month_start text;
  v_used integer;
BEGIN
  v_slug := lower(trim(coalesce(NEW.shop_id, 'namfon')));
  IF v_slug = '' OR v_slug IN ('namfon', '2055796816', '02055796816') THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(monthly_order_limit, 0), plan_expires_at
  INTO v_limit, v_expires_at
  FROM public.shop_accounts
  WHERE shop_slug = v_slug
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF v_expires_at IS NOT NULL AND now() > v_expires_at THEN
    RAISE EXCEPTION 'PLAN_EXPIRED: ແພັກເກດຂອງຮ້ານໝົດອາຍຸແລ້ວ ກະລຸນາຕິດຕໍ່ແອັດມິນເພື່ອຕໍ່ອາຍຸ'
      USING ERRCODE = 'P0001';
  END IF;

  IF v_limit IS NULL OR v_limit <= 0 THEN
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
