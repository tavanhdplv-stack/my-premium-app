-- ============================================================================
-- Migration: 202612200003_public_token_and_dashboard_summary.sql
-- Purpose:
--   1) Issue #1: Add backward-compatible `p_token` validation to
--      `update_public_shipping` and `update_public_order_items`.
--      When `p_token` is supplied, it MUST match `orders.public_token`
--      (rejects mismatched tokens with INVALID_TOKEN). Legacy links without
--      `p_token` remain functional so previously sent WhatsApp links never break.
--   2) Issue #2: Add server-side `get_shop_dashboard_summary(p_shop_id)` RPC
--      computing order counts & KPI totals directly inside Postgres (<15ms,
--      <1KB payload) with strict authenticated shop-member authorization.
-- ============================================================================

BEGIN;

-- Replace old overloads cleanly so PostgREST never hits overload ambiguity
DROP FUNCTION IF EXISTS public.update_public_shipping(
  text, text, text, text, text, text, numeric, text, boolean
);
DROP FUNCTION IF EXISTS public.update_public_shipping(
  text, text, text, text, text, text, numeric, text, boolean, text
);

CREATE OR REPLACE FUNCTION public.update_public_shipping(
  p_order_id text,
  p_transport text,
  p_village text,
  p_district text,
  p_province text,
  p_customer_phone text DEFAULT NULL::text,
  p_deposit_claim_amount numeric DEFAULT NULL::numeric,
  p_deposit_claim_slip_url text DEFAULT NULL::text,
  p_auto_promote_preparing boolean DEFAULT false,
  p_token text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id text := trim(coalesce(p_order_id, ''));
  v_tok text := trim(coalesce(p_token, ''));
  v_uuid uuid;
  v_row record;
  v_next_notes text;
  v_safe_slip text;
  v_safe_at text;
  v_next_status text;
  v_next_items jsonb;
  v_it jsonb;
  v_promoted_items jsonb := '[]'::jsonb;
  v_has_arrived boolean := false;
BEGIN
  IF v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Invalid order ID';
  END IF;
  v_uuid := v_id::uuid;

  SELECT * INTO v_row
  FROM public.orders
  WHERE id = v_uuid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  -- If caller supplied a token, enforce exact match against orders.public_token
  IF v_tok <> '' AND coalesce(v_row.public_token, '') <> '' AND v_tok <> v_row.public_token THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  IF coalesce(trim(v_row.status), '') IN (
    'ຍົກເລີກອໍເດີ', 'ສົ່ງບິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ',
    'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ປິດບິນແລ້ວ'
  ) THEN
    RAISE EXCEPTION 'ORDER_LOCKED:%', v_row.status;
  END IF;

  v_next_notes := coalesce(v_row.notes, '');

  IF p_deposit_claim_amount IS NOT NULL
     AND p_deposit_claim_amount > 0
     AND nullif(trim(coalesce(p_deposit_claim_slip_url, '')), '') IS NOT NULL THEN
    v_safe_slip := trim(p_deposit_claim_slip_url);
    IF v_safe_slip ~* '^https?://' THEN
      v_next_notes := regexp_replace(v_next_notes, '\s*\[DEPOSIT_CLAIM:[^\]]*\]', '', 'gi');
      v_next_notes := regexp_replace(v_next_notes, '\s*\[DEPOSIT_CLAIM_LOCKED\]', '', 'gi');
      v_next_notes := trim(regexp_replace(v_next_notes, '\s{2,}', ' ', 'g'));

      v_safe_at := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
      v_next_notes := trim(
        v_next_notes || ' [DEPOSIT_CLAIM:amount=' || round(p_deposit_claim_amount)::bigint::text
        || '|slip=' || replace(replace(replace(v_safe_slip, '[', ''), ']', ''), '|', '')
        || '|at=' || v_safe_at || ']'
      );
    END IF;
  END IF;

  v_next_status := v_row.status;
  v_next_items := v_row.items;

  IF p_auto_promote_preparing THEN
    IF v_row.status IN ('ເຄື່ອງມາຮອດແລ້ວ', 'ສິນຄ້າຮອດແລ້ວ', 'ພ້ອມສົ່ງ') THEN
      v_has_arrived := true;
    END IF;
    IF jsonb_typeof(v_row.items) = 'array' THEN
      FOR v_it IN SELECT * FROM jsonb_array_elements(v_row.items)
      LOOP
        IF coalesce(v_it ->> 'status', '') IN ('ເຄື່ອງມາຮອດແລ້ວ', 'ສິນຄ້າຮອດແລ້ວ', 'ພ້ອມສົ່ງ') THEN
          v_has_arrived := true;
          v_promoted_items := v_promoted_items || jsonb_set(v_it, '{status}', '"ກຽມສົ່ງເຄື່ອງ"'::jsonb);
        ELSE
          v_promoted_items := v_promoted_items || v_it;
        END IF;
      END LOOP;
      IF v_has_arrived THEN
        v_next_items := v_promoted_items;
      END IF;
    END IF;
    IF v_has_arrived THEN
      v_next_status := 'ກຽມສົ່ງເຄື່ອງ';
    END IF;
  END IF;

  UPDATE public.orders
  SET transport = trim(coalesce(p_transport, '')),
      village = trim(coalesce(p_village, '')),
      district = trim(coalesce(p_district, '')),
      province = trim(coalesce(p_province, '')),
      customer_phone = nullif(trim(coalesce(p_customer_phone, '')), ''),
      notes = v_next_notes,
      status = v_next_status,
      items = v_next_items,
      status_updated_at = now(),
      updated_at = now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', true,
    'status', v_next_status,
    'notes', v_next_notes
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_public_shipping(
  text, text, text, text, text, text, numeric, text, boolean, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_public_shipping(
  text, text, text, text, text, text, numeric, text, boolean, text
) TO anon, authenticated;

-- Update update_public_order_items with optional p_token check
DROP FUNCTION IF EXISTS public.update_public_order_items(text, jsonb, boolean);
DROP FUNCTION IF EXISTS public.update_public_order_items(text, jsonb, boolean, text);

CREATE OR REPLACE FUNCTION public.update_public_order_items(
  p_order_id text,
  p_items jsonb,
  p_submitted boolean DEFAULT true,
  p_token text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id text := trim(coalesce(p_order_id, ''));
  v_tok text := trim(coalesce(p_token, ''));
  v_uuid uuid;
  v_row record;
  v_srv jsonb;
  v_sub jsonb;
  v_srv_id text;
  v_sub_id text;
  v_merged jsonb := '[]'::jsonb;
  v_handled text[] := '{}';
  v_locked boolean;
  v_it_status text;
  v_idx integer := 0;
  v_total_sales numeric := 0;
  v_total_cost numeric := 0;
  v_total_profit numeric := 0;
  v_next_notes text;
  v_clean_out jsonb := '[]'::jsonb;
BEGIN
  IF v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Invalid order ID';
  END IF;
  v_uuid := v_id::uuid;

  SELECT * INTO v_row
  FROM public.orders
  WHERE id = v_uuid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_tok <> '' AND coalesce(v_row.public_token, '') <> '' AND v_tok <> v_row.public_token THEN
    RAISE EXCEPTION 'INVALID_TOKEN';
  END IF;

  IF coalesce(trim(v_row.status), '') IN (
    'ຍົກເລີກອໍເດີ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ',
    'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ປິດບິນແລ້ວ'
  ) THEN
    RAISE EXCEPTION 'ORDER_LOCKED';
  END IF;

  IF coalesce(v_row.notes, '') NOT LIKE '%[ALLOW_CUST_ITEMS]%'
     OR coalesce(v_row.notes, '') LIKE '%[ITEMS_LOCKED]%' THEN
    RAISE EXCEPTION 'ORDER_LOCKED';
  END IF;

  IF jsonb_typeof(v_row.items) = 'array' THEN
    FOR v_srv IN SELECT * FROM jsonb_array_elements(v_row.items)
    LOOP
      v_srv_id := coalesce(nullif(v_srv ->> 'id', ''), 'idx-' || v_idx);
      v_idx := v_idx + 1;
      v_it_status := coalesce(trim(v_srv ->> 'status'), '');
      v_locked := coalesce((v_srv ->> 'price')::numeric, 0) > 0
                  OR (v_it_status <> '' AND v_it_status NOT IN ('ຮັບອໍເດີແລ້ວ', 'รับออเดอร์แล้ว', 'รับออเดอร์'));

      IF v_locked THEN
        v_merged := v_merged || v_srv;
        v_handled := array_append(v_handled, v_srv_id);
      ELSE
        SELECT elem INTO v_sub
        FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) elem
        WHERE (elem ->> 'id') = v_srv_id
        LIMIT 1;

        IF v_sub IS NOT NULL THEN
          v_merged := v_merged || jsonb_build_object(
            'id', v_srv_id,
            'name', trim(coalesce(v_sub ->> 'name', '')),
            'description', trim(coalesce(v_sub ->> 'description', '')),
            'qty', greatest(1, coalesce((v_sub ->> 'qty')::integer, 1)),
            'cost', coalesce((v_srv ->> 'cost')::numeric, 0),
            'price', coalesce((v_srv ->> 'price')::numeric, 0),
            'imageUrl', coalesce(v_sub ->> 'imageUrl', ''),
            'status', coalesce(nullif(v_srv ->> 'status', ''), 'ຮັບອໍເດີແລ້ວ'),
            'added_by', coalesce(nullif(v_srv ->> 'added_by', ''), 'customer')
          );
          v_handled := array_append(v_handled, v_srv_id);
        END IF;
      END IF;
    END LOOP;
  END IF;

  IF jsonb_typeof(p_items) = 'array' THEN
    FOR v_sub IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
      v_sub_id := coalesce(nullif(v_sub ->> 'id', ''), 'cust-' || floor(extract(epoch FROM clock_timestamp()) * 1000)::text);
      IF NOT (v_sub_id = ANY(v_handled)) AND trim(coalesce(v_sub ->> 'name', '')) <> '' THEN
        v_merged := v_merged || jsonb_build_object(
          'id', v_sub_id,
          'name', trim(coalesce(v_sub ->> 'name', '')),
          'description', trim(coalesce(v_sub ->> 'description', '')),
          'qty', greatest(1, coalesce((v_sub ->> 'qty')::integer, 1)),
          'cost', 0,
          'price', 0,
          'imageUrl', coalesce(v_sub ->> 'imageUrl', ''),
          'status', 'ຮັບອໍເດີແລ້ວ',
          'added_by', 'customer'
        );
      END IF;
    END LOOP;
  END IF;

  SELECT
    coalesce(sum(coalesce((x ->> 'price')::numeric, 0) * greatest(1, coalesce((x ->> 'qty')::integer, 1))), 0),
    coalesce(sum(coalesce((x ->> 'cost')::numeric, 0) * greatest(1, coalesce((x ->> 'qty')::integer, 1))), 0)
  INTO v_total_sales, v_total_cost
  FROM jsonb_array_elements(v_merged) x;

  v_total_profit := v_total_sales - v_total_cost - coalesce(v_row.shipping_fee, 0) - coalesce(v_row.total_expenses, 0);

  v_next_notes := coalesce(v_row.notes, '');
  IF p_submitted THEN
    v_next_notes := regexp_replace(v_next_notes, '\[CUST_ITEMS_AT:[^\]]+\]', '', 'g');
    v_next_notes := regexp_replace(v_next_notes, '\[CUST_ITEMS_COUNT:\d+\]', '', 'g');
    v_next_notes := trim(regexp_replace(v_next_notes, '\s{2,}', ' ', 'g'));
    v_next_notes := trim(v_next_notes || ' [CUST_ITEMS_AT:' || to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '] [CUST_ITEMS_COUNT:' || jsonb_array_length(v_merged) || ']');
  END IF;

  UPDATE public.orders
  SET items = v_merged,
      product_name = coalesce(v_merged -> 0 ->> 'name', ''),
      price = v_total_sales,
      total_sales = v_total_sales,
      total_cost = v_total_cost,
      total_profit = v_total_profit,
      notes = v_next_notes,
      updated_at = now()
  WHERE id = v_row.id;

  FOR v_srv IN SELECT * FROM jsonb_array_elements(v_merged)
  LOOP
    v_clean_out := v_clean_out || (v_srv - 'cost' - '_cost_by' - 'stockId' - 'wholesalePrice');
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'items', v_clean_out, 'notes', v_next_notes);
END;
$function$;

REVOKE ALL ON FUNCTION public.update_public_order_items(text, jsonb, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_public_order_items(text, jsonb, boolean, text) TO anon, authenticated;

-- Server-side dashboard KPI summary RPC (authenticated shop members only)
CREATE OR REPLACE FUNCTION public.get_shop_dashboard_summary(
  p_shop_id text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
DECLARE
  v_shop text := lower(coalesce(nullif(trim(p_shop_id), ''), public.jwt_shop_id(), 'namfon'));
  v_res jsonb;
BEGIN
  IF v_shop IN ('2055796816', '02055796816') THEN
    v_shop := 'namfon';
  END IF;

  IF NOT public.is_shop_member(v_shop) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT jsonb_build_object(
    'shop_id', v_shop,
    'total_orders', count(*),
    'cancelled_orders', count(*) FILTER (WHERE trim(coalesce(status, '')) = 'ຍົກເລີກອໍເດີ'),
    'preparing_orders', count(*) FILTER (WHERE trim(coalesce(status, '')) = 'ກຽມສົ່ງເຄື່ອງ'),
    'arrived_orders', count(*) FILTER (WHERE trim(coalesce(status, '')) IN ('ເຄື່ອງມາຮອດແລ້ວ', 'ສິນຄ້າຮອດແລ້ວ', 'ພ້ອມສົ່ງ')),
    'sent_bills_orders', count(*) FILTER (WHERE trim(coalesce(status, '')) = 'ສົ່ງບິນແລ້ວ'),
    'pending_cod_orders', count(*) FILTER (
      WHERE trim(coalesce(status, '')) = 'ສົ່ງບິນແລ້ວ'
        AND coalesce(payment_method, '') <> 'ຈ່າຍແລ້ວ'
        AND greatest(coalesce(total_sales, price, 0) - coalesce(deposit, 0), 0) > 0
    ),
    'pending_cod_amount', coalesce(sum(
      CASE
        WHEN trim(coalesce(status, '')) = 'ສົ່ງບິນແລ້ວ'
         AND coalesce(payment_method, '') <> 'ຈ່າຍແລ້ວ'
        THEN greatest(coalesce(total_sales, price, 0) - coalesce(deposit, 0), 0)
        ELSE 0
      END
    ), 0),
    'total_sales', coalesce(sum(CASE WHEN trim(coalesce(status, '')) <> 'ຍົກເລີກອໍເດີ' THEN coalesce(total_sales, price, 0) ELSE 0 END), 0),
    'total_cost', coalesce(sum(CASE WHEN trim(coalesce(status, '')) <> 'ຍົກເລີກອໍເດີ' THEN coalesce(total_cost, 0) ELSE 0 END), 0),
    'total_profit', coalesce(sum(CASE WHEN trim(coalesce(status, '')) <> 'ຍົກເລີກອໍເດີ' THEN coalesce(total_profit, 0) ELSE 0 END), 0),
    'total_deposit', coalesce(sum(CASE WHEN trim(coalesce(status, '')) <> 'ຍົກເລີກອໍເດີ' THEN coalesce(deposit, 0) ELSE 0 END), 0)
  )
  INTO v_res
  FROM public.orders
  WHERE (
    v_shop = 'namfon' AND (shop_id IN ('namfon', '2055796816', '02055796816') OR shop_id IS NULL OR trim(shop_id) = '')
  ) OR (
    v_shop <> 'namfon' AND lower(coalesce(shop_id, '')) = v_shop
  );

  RETURN v_res;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_shop_dashboard_summary(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_shop_dashboard_summary(text) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_shop_dashboard_summary(text) TO authenticated;

COMMIT;
