-- Short-link support for customer /s/<code> (shipping) and /i/<code> (order-items) URLs.
-- Uses a 14-hex-char (56-bit) prefix of public.orders.public_token encoded as a 10-char Base62 code.

-- 1. Ensure all existing and future orders have a 32-hex-char cryptographic public_token.
UPDATE public.orders
SET public_token = encode(extensions.gen_random_bytes(16), 'hex')
WHERE public_token IS NULL OR trim(public_token) = '';

ALTER TABLE public.orders
  ALTER COLUMN public_token SET DEFAULT encode(extensions.gen_random_bytes(16), 'hex');

-- 2. Partial B-tree expression index for O(log N) lookup by 14-char lowercase hex prefix.
CREATE INDEX IF NOT EXISTS idx_orders_public_token_prefix14
  ON public.orders (left(lower(public_token), 14))
  WHERE public_token IS NOT NULL AND length(public_token) >= 14;

-- 3. Public RPC to resolve a 14-hex-char prefix (decoded from 10-char Base62 short code).
-- Rejects malformed prefixes and ambiguous matches (>1 row), strips internal cost fields,
-- and returns the resolved order id + public_token to callers who already possess the secret code.
CREATE OR REPLACE FUNCTION public.get_public_order_by_code(p_hex_prefix text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_prefix text := lower(trim(coalesce(p_hex_prefix, '')));
  v_row record;
  v_match_count integer := 0;
  v_clean_items jsonb := '[]'::jsonb;
  v_it jsonb;
BEGIN
  IF v_prefix !~ '^[0-9a-f]{14}$' THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO v_match_count
  FROM (
    SELECT 1
    FROM public.orders
    WHERE public_token IS NOT NULL
      AND length(public_token) >= 14
      AND left(lower(public_token), 14) = v_prefix
    LIMIT 2
  ) AS probe;

  IF v_match_count <> 1 THEN
    RETURN NULL;
  END IF;

  SELECT id, shop_id, public_token, customer_name, customer_phone, phone, transport, village, district, province,
         image_url, items, total_sales, price, deposit, transfer_amount, payment_method,
         shipping_fee, status, notes, order_date, ordered_by, created_at
  INTO v_row
  FROM public.orders
  WHERE public_token IS NOT NULL
    AND length(public_token) >= 14
    AND left(lower(public_token), 14) = v_prefix
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(v_row.items) = 'array' THEN
    FOR v_it IN SELECT * FROM jsonb_array_elements(v_row.items)
    LOOP
      v_clean_items := v_clean_items || (v_it - 'cost' - '_cost_by' - 'stockId' - 'wholesalePrice');
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id::text,
    'shop_id', v_row.shop_id,
    'public_token', v_row.public_token,
    'customer_name', v_row.customer_name,
    'customer_phone', v_row.customer_phone,
    'phone', v_row.phone,
    'transport', v_row.transport,
    'village', v_row.village,
    'district', v_row.district,
    'province', v_row.province,
    'image_url', v_row.image_url,
    'items', v_clean_items,
    'total_sales', v_row.total_sales,
    'price', v_row.price,
    'deposit', v_row.deposit,
    'transfer_amount', v_row.transfer_amount,
    'payment_method', v_row.payment_method,
    'shipping_fee', v_row.shipping_fee,
    'status', v_row.status,
    'notes', v_row.notes,
    'order_date', v_row.order_date,
    'ordered_by', v_row.ordered_by,
    'created_at', v_row.created_at
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_public_order_by_code(text) TO anon, authenticated;
