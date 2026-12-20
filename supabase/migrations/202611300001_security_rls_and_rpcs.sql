-- ============================================================================
-- Migration: 202611300001_security_rls_and_rpcs.sql
-- Purpose:   Server-side auth backing tables, strict multi-tenant RLS,
--            atomic order/stock/storefront/agent RPCs, and query indexes.
-- Safety:    Idempotent. Review & test on staging before applying to production.
--            Deploy Edge Functions (`auth-session`, `social-proxy`,
--            `facebook-webhook`) BEFORE or TOGETHER with this migration.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Schema Extensions (Safe Idempotent Columns)
-- ----------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.orders
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon',
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS public_token text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

ALTER TABLE IF EXISTS public.stocks
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.wallets
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.transactions
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.notes
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.agents
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon',
  ADD COLUMN IF NOT EXISTS pin_hash text,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';

ALTER TABLE IF EXISTS public.conversations
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.messages
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.storefront_products
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.storefront_categories
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

ALTER TABLE IF EXISTS public.storefront_orders
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon',
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE IF EXISTS public.system
  ADD COLUMN IF NOT EXISTS shop_id text DEFAULT 'namfon';

-- Backfill shop_id on orders from [SHOP:<slug>] marker in notes where missing
UPDATE public.orders
SET shop_id = lower(coalesce((regexp_match(notes, '\[SHOP:([a-zA-Z0-9_-]+)\]'))[1], 'namfon'))
WHERE shop_id IS NULL OR trim(shop_id) = '';

UPDATE public.orders
SET shop_id = 'namfon'
WHERE shop_id IN ('2055796816', '02055796816');

-- Ensure every existing order has a non-empty public_token for scoped /shipping & /order-items links
UPDATE public.orders
SET public_token = encode(gen_random_bytes(16), 'hex')
WHERE public_token IS NULL OR trim(public_token) = '';

-- ----------------------------------------------------------------------------
-- 2. Private Auth, Secrets, Public Profiles & Payout Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shop_accounts (
  phone text PRIMARY KEY,
  shop_slug text UNIQUE NOT NULL,
  shop_name text NOT NULL,
  pin_hash text NOT NULL,
  app_role text NOT NULL DEFAULT 'shop_owner' CHECK (app_role IN ('primary_admin', 'shop_owner')),
  allow_storefront boolean NOT NULL DEFAULT false,
  allow_chat_room boolean NOT NULL DEFAULT false,
  db_limit_mb integer NOT NULL DEFAULT 50,
  img_limit_mb integer NOT NULL DEFAULT 100,
  excess_fee_lak numeric NOT NULL DEFAULT 50000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.staff_accounts (
  id text PRIMARY KEY,
  shop_slug text NOT NULL,
  shop_name text NOT NULL DEFAULT 'PreOrder',
  name text NOT NULL,
  phone text UNIQUE NOT NULL,
  pin_hash text NOT NULL,
  role text NOT NULL DEFAULT 'sales' CHECK (role IN ('sales', 'warehouse', 'manager')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  base_salary numeric NOT NULL DEFAULT 0,
  commission_per_order numeric NOT NULL DEFAULT 0,
  commission_percent numeric NOT NULL DEFAULT 0,
  bank_info text DEFAULT '',
  start_date text DEFAULT '',
  notes text DEFAULT '',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.shop_secrets (
  shop_id text PRIMARY KEY,
  fb_page_id text DEFAULT '',
  fb_page_name text DEFAULT '',
  fb_page_access_token text DEFAULT '',
  tiktok_access_token text DEFAULT '',
  tiktok_open_id text DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  rate_key text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.public_shop_profiles (
  shop_id text PRIMARY KEY,
  shop_name text NOT NULL DEFAULT '',
  shop_phone text DEFAULT '',
  shop_logo text DEFAULT '',
  allow_storefront boolean NOT NULL DEFAULT false,
  transport_phones jsonb DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agent_payouts (
  id text PRIMARY KEY,
  shop_id text NOT NULL DEFAULT 'namfon',
  agent_id text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
  bank_info text DEFAULT '',
  notes text DEFAULT '',
  order_ids jsonb DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.storefront_visitors (
  shop_id text NOT NULL,
  visitor_id text NOT NULL,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, visitor_id)
);

-- Migrate legacy ___SHOP_USER_* rows from notes into shop_accounts (non-destructive)
INSERT INTO public.shop_accounts (
  phone, shop_slug, shop_name, pin_hash, app_role,
  allow_storefront, allow_chat_room, db_limit_mb, img_limit_mb, excess_fee_lak, created_at
)
SELECT
  CASE
    WHEN regexp_replace(coalesce((content::jsonb ->> 'phone'), ''), '\D', '', 'g') IN ('2055796816', '02055796816', '55796816')
      OR lower(coalesce(content::jsonb ->> 'shopSlug', '')) = 'namfon'
    THEN '2055796816'
    ELSE regexp_replace(coalesce((content::jsonb ->> 'phone'), replace(title, '___SHOP_USER_', '')), '^0', '')
  END AS phone,
  CASE
    WHEN lower(coalesce(content::jsonb ->> 'shopSlug', '')) IN ('namfon', '2055796816', '02055796816')
    THEN 'namfon'
    ELSE lower(regexp_replace(coalesce(content::jsonb ->> 'shopSlug', 'shop_' || right(title, 6)), '[^a-zA-Z0-9_-]', '', 'g'))
  END AS shop_slug,
  coalesce(nullif(content::jsonb ->> 'shopName', ''), 'PreOrder') AS shop_name,
  coalesce(content::jsonb ->> 'pinHash', '') AS pin_hash,
  CASE
    WHEN lower(coalesce(content::jsonb ->> 'shopSlug', '')) = 'namfon'
      OR regexp_replace(coalesce((content::jsonb ->> 'phone'), ''), '\D', '', 'g') IN ('2055796816', '02055796816', '55796816')
    THEN 'primary_admin'
    ELSE 'shop_owner'
  END AS app_role,
  coalesce((content::jsonb ->> 'allowStorefront')::boolean, false),
  coalesce((content::jsonb ->> 'allowChatRoom')::boolean, false),
  greatest(1, coalesce((content::jsonb ->> 'dbLimitMb')::integer, 50)),
  greatest(1, coalesce((content::jsonb ->> 'imgLimitMb')::integer, 100)),
  greatest(0, coalesce((content::jsonb ->> 'excessFeeLak')::numeric, 50000)),
  coalesce((content::jsonb ->> 'createdAt')::timestamptz, created_at, now())
FROM public.notes
WHERE title LIKE '___SHOP_USER_%'
  AND content IS NOT NULL
  AND content ~ '^\s*\{'
ON CONFLICT (phone) DO NOTHING;

-- Populate public_shop_profiles from migrated accounts + ___SYSTEM_SETTINGS*
INSERT INTO public.public_shop_profiles (shop_id, shop_name, shop_phone, allow_storefront)
SELECT shop_slug, shop_name, phone, allow_storefront
FROM public.shop_accounts
ON CONFLICT (shop_id) DO UPDATE
SET shop_name = EXCLUDED.shop_name,
    allow_storefront = EXCLUDED.allow_storefront,
    updated_at = now();

-- ----------------------------------------------------------------------------
-- 3. JWT Helper Functions for RLS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.jwt_shop_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(lower(trim(coalesce(auth.jwt() ->> 'shop_id', ''))), '');
$$;

CREATE OR REPLACE FUNCTION public.jwt_app_role()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(lower(trim(coalesce(auth.jwt() ->> 'app_role', ''))), '');
$$;

CREATE OR REPLACE FUNCTION public.jwt_agent_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(trim(coalesce(auth.jwt() ->> 'agent_id', '')), '');
$$;

CREATE OR REPLACE FUNCTION public.is_primary_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT public.jwt_app_role() = 'primary_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_shop_member(row_shop_id text)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT
    public.is_primary_admin()
    OR (
      public.jwt_app_role() IN ('shop_owner', 'staff')
      AND public.jwt_shop_id() IS NOT NULL
      AND lower(coalesce(nullif(trim(row_shop_id), ''), 'namfon')) = public.jwt_shop_id()
    );
$$;

-- ----------------------------------------------------------------------------
-- 4. Upgrade Trigger to Protect Critical System Notes on UPDATE & DELETE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_critical_system_notes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.title IN (
    '___SHOP_USER_2055796816',
    '___SHOP_USER_02055796816',
    '___SYSTEM_SETTINGS___'
  ) AND current_user <> 'service_role' AND NOT public.is_primary_admin() THEN
    RAISE EXCEPTION 'Protected system record (%) cannot be modified or deleted.', OLD.title;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_critical_system_notes ON public.notes;
CREATE TRIGGER trg_protect_critical_system_notes
BEFORE UPDATE OR DELETE ON public.notes
FOR EACH ROW
EXECUTE FUNCTION public.protect_critical_system_notes();

-- ----------------------------------------------------------------------------
-- 5. Enable Row-Level Security & Strict Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.shop_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_rate_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_shop_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_visitors ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.system ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.storefront_settings ENABLE ROW LEVEL SECURITY;

-- Drop any overly-permissive legacy policies if present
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

-- Public read-only catalog & profile tables (anon + authenticated)
CREATE POLICY psp_public_read ON public.public_shop_profiles
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY psp_owner_write ON public.public_shop_profiles
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY sf_prod_public_read ON public.storefront_products
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY sf_prod_owner_write ON public.storefront_products
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY sf_cat_public_read ON public.storefront_categories
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY sf_cat_owner_write ON public.storefront_categories
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY sf_settings_public_read ON public.storefront_settings
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY sf_settings_owner_write ON public.storefront_settings
  FOR ALL TO authenticated
  USING (public.is_shop_member(id))
  WITH CHECK (public.is_shop_member(id));

-- Storefront orders: NEVER readable/writable by anon directly (checkout & tracking use RPCs)
CREATE POLICY sf_orders_owner_all ON public.storefront_orders
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

-- Admin orders: authenticated shop members only, or agent reading own agent_id orders
CREATE POLICY orders_shop_all ON public.orders
  FOR ALL TO authenticated
  USING (
    public.is_shop_member(shop_id)
    OR (public.jwt_app_role() = 'agent' AND agent_id = public.jwt_agent_id() AND lower(coalesce(shop_id, 'namfon')) = public.jwt_shop_id())
  )
  WITH CHECK (public.is_shop_member(shop_id));

-- Wallets, Transactions, Stocks, Stock Movements: authenticated shop members only
CREATE POLICY wallets_shop_all ON public.wallets
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY tx_shop_all ON public.transactions
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY stocks_shop_all ON public.stocks
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY stock_mv_shop_all ON public.stock_movements
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.stocks s
      WHERE s.id = stock_movements.stock_id
        AND public.is_shop_member(s.shop_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stocks s
      WHERE s.id = stock_movements.stock_id
        AND public.is_shop_member(s.shop_id)
    )
  );

-- Agents & Payouts
CREATE POLICY agents_shop_all ON public.agents
  FOR ALL TO authenticated
  USING (
    public.is_shop_member(shop_id)
    OR (public.jwt_app_role() = 'agent' AND id = public.jwt_agent_id() AND lower(coalesce(shop_id, 'namfon')) = public.jwt_shop_id())
  )
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY payouts_shop_all ON public.agent_payouts
  FOR ALL TO authenticated
  USING (
    public.is_shop_member(shop_id)
    OR (public.jwt_app_role() = 'agent' AND agent_id = public.jwt_agent_id() AND lower(coalesce(shop_id, 'namfon')) = public.jwt_shop_id())
  )
  WITH CHECK (
    public.is_shop_member(shop_id)
    OR (public.jwt_app_role() = 'agent' AND agent_id = public.jwt_agent_id() AND lower(coalesce(shop_id, 'namfon')) = public.jwt_shop_id())
  );

-- Conversations & Messages: authenticated shop members only
CREATE POLICY convos_shop_all ON public.conversations
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

CREATE POLICY msgs_shop_all ON public.messages
  FOR ALL TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

-- System table: scoped per shop_id (primary_admin can manage legacy id='settings')
CREATE POLICY system_shop_all ON public.system
  FOR ALL TO authenticated
  USING (public.is_shop_member(coalesce(shop_id, 'namfon')))
  WITH CHECK (public.is_shop_member(coalesce(shop_id, 'namfon')));

-- Notes: block ___SHOP_USER_*, ___STAFF_ROSTER_*, ___STAFF_LOGIN_*, ___FB_CHAT_CONFIG___ from client queries
CREATE POLICY notes_shop_scoped ON public.notes
  FOR ALL TO authenticated
  USING (
    title NOT LIKE '___SHOP_USER_%'
    AND title NOT LIKE '___STAFF_ROSTER_%'
    AND title NOT LIKE '___STAFF_LOGIN_%'
    AND title <> '___FB_CHAT_CONFIG___'
    AND public.is_shop_member(shop_id)
  )
  WITH CHECK (
    title NOT LIKE '___SHOP_USER_%'
    AND title NOT LIKE '___STAFF_ROSTER_%'
    AND title NOT LIKE '___STAFF_LOGIN_%'
    AND title <> '___FB_CHAT_CONFIG___'
    AND public.is_shop_member(shop_id)
  );

-- ----------------------------------------------------------------------------
-- 6. Atomic & Scoped SECURITY DEFINER RPCs
-- ----------------------------------------------------------------------------

-- A. Atomic Admin Order Creation (Idempotent + Atomic Stock Deduction)
CREATE OR REPLACE FUNCTION public.create_admin_order_atomic(
  p_order jsonb,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id text;
  v_existing jsonb;
  v_order_id text;
  v_item jsonb;
  v_stock_id text;
  v_qty integer;
  v_cur_qty integer;
  v_new_qty integer;
  v_agent_id text;
  v_total_sales numeric;
BEGIN
  IF public.jwt_app_role() NOT IN ('primary_admin', 'shop_owner', 'staff') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  v_shop_id := public.jwt_shop_id();
  IF v_shop_id IS NULL THEN
    RAISE EXCEPTION 'Missing shop_id in session';
  END IF;

  -- Idempotency check
  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    SELECT to_jsonb(o) INTO v_existing
    FROM public.orders o
    WHERE o.shop_id = v_shop_id AND o.idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'order', v_existing);
    END IF;
  END IF;

  v_order_id := coalesce(nullif(trim(p_order ->> 'id'), ''), gen_random_uuid()::text);
  v_total_sales := greatest(0, coalesce((p_order ->> 'total_sales')::numeric, 0));
  v_agent_id := nullif(trim(p_order ->> 'agent_id'), '');

  INSERT INTO public.orders (
    id, shop_id, idempotency_key, public_token,
    customer_name, customer_phone, phone, product_name,
    price, total_sales, total_cost, total_profit,
    deposit, transfer_amount, payment_method, status,
    transport, shipping_company, village, district, province, branch,
    items, notes, ordered_by, agent_id,
    shipping_fee, total_expenses, created_at, status_updated_at, updated_at
  ) VALUES (
    v_order_id,
    v_shop_id,
    nullif(trim(p_idempotency_key), ''),
    encode(gen_random_bytes(16), 'hex'),
    coalesce(p_order ->> 'customer_name', ''),
    p_order ->> 'customer_phone',
    p_order ->> 'phone',
    coalesce(p_order ->> 'product_name', ''),
    greatest(0, coalesce((p_order ->> 'price')::numeric, v_total_sales)),
    v_total_sales,
    greatest(0, coalesce((p_order ->> 'total_cost')::numeric, 0)),
    coalesce((p_order ->> 'total_profit')::numeric, 0),
    greatest(0, coalesce((p_order ->> 'deposit')::numeric, 0)),
    greatest(0, coalesce((p_order ->> 'transfer_amount')::numeric, 0)),
    coalesce(p_order ->> 'payment_method', 'COD'),
    coalesce(p_order ->> 'status', 'ຮັບອໍເດີແລ້ວ'),
    coalesce(p_order ->> 'transport', ''),
    coalesce(p_order ->> 'shipping_company', ''),
    coalesce(p_order ->> 'village', ''),
    coalesce(p_order ->> 'district', ''),
    coalesce(p_order ->> 'province', ''),
    coalesce(p_order ->> 'branch', ''),
    coalesce(p_order -> 'items', '[]'::jsonb),
    coalesce(p_order ->> 'notes', ''),
    coalesce(p_order ->> 'ordered_by', ''),
    v_agent_id,
    greatest(0, coalesce((p_order ->> 'shipping_fee')::numeric, 0)),
    greatest(0, coalesce((p_order ->> 'total_expenses')::numeric, 0)),
    coalesce((p_order ->> 'created_at')::timestamptz, now()),
    coalesce((p_order ->> 'status_updated_at')::timestamptz, now()),
    now()
  );

  -- Atomic row-locked stock deduction
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_order -> 'items', '[]'::jsonb))
  LOOP
    v_stock_id := nullif(trim(v_item ->> 'stockId'), '');
    v_qty := greatest(0, coalesce((v_item ->> 'qty')::integer, 0));
    IF v_stock_id IS NOT NULL AND v_qty > 0 THEN
      SELECT quantity INTO v_cur_qty
      FROM public.stocks
      WHERE id = v_stock_id AND lower(coalesce(shop_id, 'namfon')) = v_shop_id
      FOR UPDATE;

      IF FOUND THEN
        IF v_cur_qty < v_qty THEN
          RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)', v_stock_id, v_cur_qty, v_qty;
        END IF;
        v_new_qty := v_cur_qty - v_qty;
        UPDATE public.stocks SET quantity = v_new_qty WHERE id = v_stock_id;
        INSERT INTO public.stock_movements (
          stock_id, movement_type, quantity_change, previous_quantity, new_quantity, reference_order_id, notes
        ) VALUES (
          v_stock_id, 'OUT', v_qty, v_cur_qty, v_new_qty, v_order_id, 'ຂາຍອອກຜ່ານໜ້າສ້າງອໍເດີ'
        );
      END IF;
    END IF;
  END LOOP;

  IF v_agent_id IS NOT NULL AND v_total_sales > 0 THEN
    UPDATE public.agents
    SET total_sales = coalesce(total_sales, 0) + v_total_sales
    WHERE id = v_agent_id AND lower(coalesce(shop_id, 'namfon')) = v_shop_id;
  END IF;

  SELECT to_jsonb(o) INTO v_existing FROM public.orders o WHERE o.id = v_order_id;
  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'order', v_existing);
END;
$$;

-- B. Atomic Public Storefront Checkout (Server-Calculated Prices + Idempotent + Atomic Stock)
CREATE OR REPLACE FUNCTION public.create_storefront_order_atomic(
  p_shop_id text,
  p_customer jsonb,
  p_items jsonb,
  p_payment jsonb,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop text;
  v_existing jsonb;
  v_order_id text;
  v_item jsonb;
  v_prod record;
  v_qty integer;
  v_subtotal numeric := 0;
  v_shipping_fee numeric := 0;
  v_total numeric := 0;
  v_norm_items jsonb := '[]'::jsonb;
  v_unit_price numeric;
  v_new_stock integer;
  v_var_stock jsonb;
  v_col text;
  v_sz text;
BEGIN
  v_shop := coalesce(nullif(lower(trim(p_shop_id)), ''), 'namfon');
  IF v_shop IN ('2055796816', '02055796816') THEN v_shop := 'namfon'; END IF;

  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    SELECT to_jsonb(o) INTO v_existing
    FROM public.storefront_orders o
    WHERE lower(coalesce(o.shop_id, 'namfon')) = v_shop
      AND o.idempotency_key = trim(p_idempotency_key)
    LIMIT 1;
    IF v_existing IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'duplicate', true, 'order', v_existing);
    END IF;
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must include at least one item';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := greatest(1, coalesce((v_item ->> 'quantity')::integer, 1));
    SELECT * INTO v_prod
    FROM public.storefront_products
    WHERE id = (v_item ->> 'productId')
      AND lower(coalesce(shop_id, 'namfon')) = v_shop
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product not found in shop';
    END IF;

    v_unit_price := coalesce(v_prod.price, 0);
    v_subtotal := v_subtotal + (v_unit_price * v_qty);

    v_new_stock := greatest(0, coalesce(v_prod.stock_qty, 0) - v_qty);
    v_var_stock := v_prod.variant_stock;
    v_col := nullif(trim(v_item ->> 'selectedColor'), '');
    v_sz := nullif(trim(v_item ->> 'selectedSize'), '');
    IF v_var_stock IS NOT NULL AND jsonb_typeof(v_var_stock) = 'object' THEN
      IF v_col IS NOT NULL AND v_sz IS NOT NULL AND v_var_stock ? (v_col || '-' || v_sz) THEN
        v_var_stock := jsonb_set(v_var_stock, ARRAY[v_col || '-' || v_sz], to_jsonb(greatest(0, (v_var_stock ->> (v_col || '-' || v_sz))::integer - v_qty)));
      END IF;
      IF v_col IS NOT NULL AND v_var_stock ? v_col THEN
        v_var_stock := jsonb_set(v_var_stock, ARRAY[v_col], to_jsonb(greatest(0, (v_var_stock ->> v_col)::integer - v_qty)));
      END IF;
      IF v_sz IS NOT NULL AND v_var_stock ? v_sz THEN
        v_var_stock := jsonb_set(v_var_stock, ARRAY[v_sz], to_jsonb(greatest(0, (v_var_stock ->> v_sz)::integer - v_qty)));
      END IF;
    END IF;

    UPDATE public.storefront_products
    SET stock_qty = v_new_stock,
        in_stock = (v_new_stock > 0),
        variant_stock = v_var_stock,
        sold_count = coalesce(sold_count, 0) + v_qty,
        updated_at = now()
    WHERE id = v_prod.id;

    v_norm_items := v_norm_items || jsonb_build_object(
      'productId', v_prod.id,
      'name', v_prod.name,
      'price', v_unit_price,
      'quantity', v_qty,
      'image', coalesce(v_item ->> 'image', ''),
      'selectedSize', v_sz,
      'selectedColor', v_col
    );
  END LOOP;

  v_total := v_subtotal + v_shipping_fee;
  v_order_id := coalesce(nullif(trim(p_payment ->> 'orderId'), ''), 'SF-' || to_char(now(), 'YYMMDDHH24MISS') || '-' || upper(substr(encode(gen_random_bytes(3), 'hex'), 1, 4)));

  INSERT INTO public.storefront_orders (
    id, shop_id, idempotency_key,
    customer_name, customer_phone, province, district, village_and_details, shipping_carrier,
    payment_method, payment_slip_url, items, subtotal, shipping_fee, total_amount,
    status, status_note, created_at, updated_at
  ) VALUES (
    v_order_id,
    v_shop,
    nullif(trim(p_idempotency_key), ''),
    coalesce(p_customer ->> 'customerName', ''),
    coalesce(p_customer ->> 'customerPhone', ''),
    coalesce(p_customer ->> 'province', ''),
    coalesce(p_customer ->> 'district', ''),
    coalesce(p_customer ->> 'villageAndDetails', ''),
    coalesce(p_customer ->> 'shippingCarrier', ''),
    coalesce(p_payment ->> 'paymentMethod', 'bcel_qr'),
    nullif(trim(p_payment ->> 'paymentSlipUrl'), ''),
    v_norm_items,
    v_subtotal,
    v_shipping_fee,
    v_total,
    coalesce(p_payment ->> 'status', 'pending_verification'),
    coalesce(p_payment ->> 'statusNote', '') || ' [SHOP: ' || v_shop || ']',
    now(),
    now()
  );

  SELECT to_jsonb(o) INTO v_existing FROM public.storefront_orders o WHERE o.id = v_order_id;
  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'order', v_existing);
END;
$$;

-- C. Scoped Guest Order Tracker (Requires Matching Order ID + Phone)
CREATE OR REPLACE FUNCTION public.track_storefront_order(
  p_shop_id text,
  p_order_id text,
  p_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop text;
  v_id text;
  v_phone text;
  v_row record;
BEGIN
  v_shop := coalesce(nullif(lower(trim(p_shop_id)), ''), 'namfon');
  IF v_shop IN ('2055796816', '02055796816') THEN v_shop := 'namfon'; END IF;
  v_id := upper(trim(coalesce(p_order_id, '')));
  v_phone := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 8);

  IF length(v_id) < 4 OR length(v_phone) < 7 THEN
    RETURN NULL;
  END IF;

  SELECT id, status, status_note, items, subtotal, shipping_fee, total_amount, shipping_carrier, created_at, updated_at
  INTO v_row
  FROM public.storefront_orders
  WHERE lower(coalesce(shop_id, 'namfon')) = v_shop
    AND (upper(id) = v_id OR upper(right(id, length(v_id))) = v_id)
    AND right(regexp_replace(coalesce(customer_phone, ''), '\D', '', 'g'), 8) = v_phone
  ORDER BY created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'statusNote', v_row.status_note,
    'items', v_row.items,
    'subtotal', v_row.subtotal,
    'shippingFee', v_row.shipping_fee,
    'totalAmount', v_row.total_amount,
    'shippingCarrier', v_row.shipping_carrier,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at
  );
END;
$$;

-- D. Token-Scoped Public /shipping & /order-items RPCs
CREATE OR REPLACE FUNCTION public.get_public_order_by_token(
  p_order_id text,
  p_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
  v_clean_items jsonb := '[]'::jsonb;
  v_it jsonb;
BEGIN
  IF coalesce(trim(p_order_id), '') = '' OR coalesce(trim(p_token), '') = '' THEN
    RETURN NULL;
  END IF;

  SELECT id, shop_id, customer_name, customer_phone, phone, transport, village, district, province, branch,
         items, total_sales, price, deposit, transfer_amount, shipping_fee, total_expenses, status, notes, order_date, created_at
  INTO v_row
  FROM public.orders
  WHERE id = trim(p_order_id) AND public_token = trim(p_token)
  LIMIT 1;

  IF NOT FOUND THEN RETURN NULL; END IF;

  IF jsonb_typeof(v_row.items) = 'array' THEN
    FOR v_it IN SELECT * FROM jsonb_array_elements(v_row.items)
    LOOP
      v_clean_items := v_clean_items || (v_it - 'cost' - '_cost_by' - 'stockId' - 'wholesalePrice');
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'shop_id', v_row.shop_id,
    'customer_name', v_row.customer_name,
    'customer_phone', v_row.customer_phone,
    'phone', v_row.phone,
    'transport', v_row.transport,
    'village', v_row.village,
    'district', v_row.district,
    'province', v_row.province,
    'branch', v_row.branch,
    'items', v_clean_items,
    'total_sales', v_row.total_sales,
    'price', v_row.price,
    'deposit', v_row.deposit,
    'transfer_amount', v_row.transfer_amount,
    'shipping_fee', v_row.shipping_fee,
    'status', v_row.status,
    'notes', v_row.notes,
    'order_date', v_row.order_date,
    'created_at', v_row.created_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.update_public_order_items_by_token(
  p_order_id text,
  p_token text,
  p_items jsonb,
  p_submitted boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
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
  SELECT * INTO v_row
  FROM public.orders
  WHERE id = trim(p_order_id) AND public_token = trim(p_token)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid order link or token';
  END IF;

  IF coalesce(trim(v_row.status), '') IN ('ຍົກເລີກອໍເດີ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ', 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ປິດບິນແລ້ວ') THEN
    RAISE EXCEPTION 'Order is closed and cannot be modified';
  END IF;
  IF coalesce(v_row.notes, '') NOT LIKE '%[ALLOW_CUST_ITEMS]%' OR coalesce(v_row.notes, '') LIKE '%[ITEMS_LOCKED]%' THEN
    RAISE EXCEPTION 'Customer item editing is locked for this order';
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
    v_next_notes := trim(v_next_notes || ' [CUST_ITEMS_AT:' || to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || '] [CUST_ITEMS_COUNT:' || jsonb_array_length(v_merged) || ']');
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
$$;

CREATE OR REPLACE FUNCTION public.update_public_shipping_by_token(
  p_order_id text,
  p_token text,
  p_transport text,
  p_village text,
  p_district text,
  p_province text,
  p_customer_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row record;
BEGIN
  SELECT * INTO v_row
  FROM public.orders
  WHERE id = trim(p_order_id) AND public_token = trim(p_token)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid order link or token';
  END IF;

  IF coalesce(v_row.status, '') IN ('ຍົກເລີກອໍເດີ', 'ສົ່ງບິນແລ້ວ', 'ສົ່ງເຄື່ອງແລ້ວ', 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ', 'ປິດບິນແລ້ວ') THEN
    RAISE EXCEPTION 'Order status (%) cannot be edited via public shipping link', v_row.status;
  END IF;

  UPDATE public.orders
  SET transport = trim(p_transport),
      village = trim(p_village),
      district = trim(p_district),
      province = trim(p_province),
      customer_phone = nullif(trim(p_customer_phone), ''),
      status_updated_at = now(),
      updated_at = now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- E. Batch Order Status Update RPC (Shop-Scoped)
CREATE OR REPLACE FUNCTION public.batch_update_orders_status(
  p_order_ids text[],
  p_new_status text,
  p_items_by_id jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id text;
  v_id text;
  v_updated text[] := '{}';
  v_failed text[] := '{}';
  v_row record;
  v_next_items jsonb;
BEGIN
  IF public.jwt_app_role() NOT IN ('primary_admin', 'shop_owner', 'staff') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  v_shop_id := public.jwt_shop_id();

  FOREACH v_id IN ARRAY coalesce(p_order_ids, '{}')
  LOOP
    SELECT * INTO v_row
    FROM public.orders
    WHERE id = v_id AND (public.is_primary_admin() OR lower(coalesce(shop_id, 'namfon')) = v_shop_id)
    FOR UPDATE;

    IF NOT FOUND THEN
      v_failed := array_append(v_failed, v_id);
      CONTINUE;
    END IF;

    v_next_items := coalesce(p_items_by_id -> v_id, v_row.items);
    UPDATE public.orders
    SET status = p_new_status,
        status_updated_at = now(),
        items = v_next_items,
        updated_at = now()
    WHERE id = v_id;

    v_updated := array_append(v_updated, v_id);
  END LOOP;

  RETURN jsonb_build_object('updated', v_updated, 'failed', v_failed);
END;
$$;

-- F. Storefront Visitor Counter RPC
CREATE OR REPLACE FUNCTION public.record_storefront_visitor(
  p_shop_id text,
  p_visitor_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop text := coalesce(nullif(lower(trim(p_shop_id)), ''), 'namfon');
  v_cnt integer;
BEGIN
  IF coalesce(trim(p_visitor_id), '') <> '' THEN
    INSERT INTO public.storefront_visitors (shop_id, visitor_id, last_seen_at)
    VALUES (v_shop, trim(p_visitor_id), now())
    ON CONFLICT (shop_id, visitor_id) DO UPDATE SET last_seen_at = now();
  END IF;
  SELECT count(*)::integer INTO v_cnt FROM public.storefront_visitors WHERE shop_id = v_shop;
  RETURN coalesce(v_cnt, 0);
END;
$$;

-- G. Atomic Facebook Webhook Conversation Upsert & Message Insert
CREATE OR REPLACE FUNCTION public.upsert_fb_webhook_message(
  p_shop_id text,
  p_sender_id text,
  p_mid text,
  p_body_text text,
  p_preview_text text,
  p_event_iso timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_convo_id text;
  v_shop text := coalesce(nullif(lower(trim(p_shop_id)), ''), 'namfon');
BEGIN
  IF current_user <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_mid IS NOT NULL AND EXISTS (SELECT 1 FROM public.messages WHERE mid = p_mid) THEN
    RETURN jsonb_build_object('ok', true, 'duplicate', true);
  END IF;

  SELECT id INTO v_convo_id
  FROM public.conversations
  WHERE shop_id = v_shop AND platform = 'facebook' AND customer_id = p_sender_id
  ORDER BY updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_convo_id IS NULL THEN
    INSERT INTO public.conversations (shop_id, platform, customer_id, customer_name, last_message, unread_count, updated_at)
    VALUES (v_shop, 'facebook', p_sender_id, 'Facebook User (' || right(p_sender_id, 4) || ')', p_preview_text, 1, p_event_iso)
    RETURNING id INTO v_convo_id;
  ELSE
    UPDATE public.conversations
    SET last_message = p_preview_text,
        unread_count = coalesce(unread_count, 0) + 1,
        updated_at = p_event_iso
    WHERE id = v_convo_id;
  END IF;

  INSERT INTO public.messages (shop_id, conversation_id, sender_type, text, mid, created_at)
  VALUES (v_shop, v_convo_id, 'customer', p_body_text, p_mid, p_event_iso);

  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'conversation_id', v_convo_id);
END;
$$;

-- Grant RPC execution explicitly
REVOKE ALL ON FUNCTION public.create_admin_order_atomic(jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_admin_order_atomic(jsonb, text) TO authenticated;

REVOKE ALL ON FUNCTION public.create_storefront_order_atomic(text, jsonb, jsonb, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_storefront_order_atomic(text, jsonb, jsonb, jsonb, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.track_storefront_order(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_storefront_order(text, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_order_by_token(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_order_by_token(text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_public_order_items_by_token(text, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_public_order_items_by_token(text, text, jsonb, boolean) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.update_public_shipping_by_token(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_public_shipping_by_token(text, text, text, text, text, text, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.batch_update_orders_status(text[], text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.batch_update_orders_status(text[], text, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.record_storefront_visitor(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_storefront_visitor(text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 7. Performance & Uniqueness Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_shop_created_at ON public.orders (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_shop_status ON public.orders (shop_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_status_updated ON public.orders (status_updated_at);
CREATE INDEX IF NOT EXISTS idx_orders_agent_id ON public.orders (agent_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_shop_idempotency ON public.orders (shop_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tx_shop_wallet_date ON public.transactions (shop_id, wallet_id, date);
CREATE INDEX IF NOT EXISTS idx_stock_movements_stock_id ON public.stock_movements (stock_id);
CREATE INDEX IF NOT EXISTS idx_agents_shop_id ON public.agents (shop_id);
CREATE INDEX IF NOT EXISTS idx_sf_orders_shop_created ON public.storefront_orders (shop_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sf_orders_shop_idempotency ON public.storefront_orders (shop_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_convos_shop_platform_cust ON public.conversations (shop_id, platform, customer_id);

COMMIT;
