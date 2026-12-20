-- ============================================================================
-- Migration: 202612190002_editable_deposit_claim_rpc.sql
-- Purpose:   Allow customers to update/edit their pending deposit claim
--            (amount + slip URL) on /shipping while the order is still open
--            (not shipped/closed/cancelled). Never mutates orders.deposit;
--            shop admin still verifies & approves every claim.
--            Also writes canonical pipe-delimited [DEPOSIT_CLAIM:amount=...|slip=...|at=...]
--            format matching app/lib/depositClaimUtils.ts.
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
  p_auto_promote_preparing boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id text := trim(coalesce(p_order_id, ''));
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

  IF coalesce(trim(v_row.status), '') IN (
    'ຍົກເລີກອໍເດີ', 'ສົ່ງບິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ',
    'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ປິດບິນແລ້ວ'
  ) THEN
    RAISE EXCEPTION 'ORDER_LOCKED:%', v_row.status;
  END IF;

  v_next_notes := coalesce(v_row.notes, '');

  -- Allow adding or updating a pending deposit claim while order is editable
  -- (never touches orders.deposit directly; admin still verifies & approves)
  IF p_deposit_claim_amount IS NOT NULL
     AND p_deposit_claim_amount > 0
     AND nullif(trim(coalesce(p_deposit_claim_slip_url, '')), '') IS NOT NULL THEN
    v_safe_slip := trim(p_deposit_claim_slip_url);
    IF v_safe_slip ~* '^https?://' THEN
      -- Strip any previous [DEPOSIT_CLAIM:...] and legacy [DEPOSIT_CLAIM_LOCKED] tags cleanly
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
