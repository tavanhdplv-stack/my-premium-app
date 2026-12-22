-- ============================================================================
-- Migration: 202612220001_fix_auto_promote_preparing_rpc.sql
-- Purpose:   Fix `public.update_public_shipping` so that whenever a customer
--            submits a complete shipping address (transport, village, district,
--            province) with `p_auto_promote_preparing = true`, ANY open/editable
--            order (including 'ຮັບອໍເດີແລ້ວ') and its non-terminal items are
--            automatically promoted to 'ກຽມສົ່ງເຄື່ອງ', matching
--            `computeAutoPreparingStatusUpdate()` in app/lib/depositClaimUtils.ts.
--            Cancelled / already-shipped / closed orders & items remain untouched.
-- ============================================================================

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
  v_transport text := trim(coalesce(p_transport, ''));
  v_village text := trim(coalesce(p_village, ''));
  v_district text := trim(coalesce(p_district, ''));
  v_province text := trim(coalesce(p_province, ''));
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

  -- Promote any open/editable order (including 'ຮັບອໍເດີແລ້ວ') and its active items
  -- straight to 'ກຽມສົ່ງເຄື່ອງ' once all 4 shipping address fields are provided.
  IF p_auto_promote_preparing
     AND v_transport <> ''
     AND v_village <> ''
     AND v_district <> ''
     AND v_province <> '' THEN
    v_next_status := 'ກຽມສົ່ງເຄື່ອງ';
    IF jsonb_typeof(v_row.items) = 'array' THEN
      v_promoted_items := '[]'::jsonb;
      FOR v_it IN SELECT * FROM jsonb_array_elements(v_row.items)
      LOOP
        IF coalesce(trim(v_it ->> 'status'), '') IN (
          'ຍົກເລີກອໍເດີ', 'ສົ່ງບິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ',
          'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ປິດບິນແລ້ວ',
          'ກຽມສົ່ງເຄື່ອງ'
        ) THEN
          v_promoted_items := v_promoted_items || v_it;
        ELSE
          v_promoted_items := v_promoted_items || jsonb_set(v_it, '{status}', '"ກຽມສົ່ງເຄື່ອງ"'::jsonb, true);
        END IF;
      END LOOP;
      v_next_items := v_promoted_items;
    END IF;
  END IF;

  UPDATE public.orders
  SET transport = v_transport,
      village = v_village,
      district = v_district,
      province = v_province,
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
    'items', v_next_items,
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
