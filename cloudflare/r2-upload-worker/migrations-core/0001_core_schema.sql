-- Phase 1: Full Core Application Mirror Schema on Cloudflare D1 (preorder-core)
-- Zero impact on live Supabase production; enables read-only parity sync and
-- incremental per-module cutover across Phases 2-7.

CREATE TABLE IF NOT EXISTS d1_sync_metadata (
  table_name TEXT PRIMARY KEY,
  row_count INTEGER NOT NULL DEFAULT 0,
  source_count INTEGER NOT NULL DEFAULT 0,
  parity_ok INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT NOT NULL,
  sync_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  customer_address TEXT,
  customer_district TEXT,
  customer_province TEXT,
  price REAL,
  payment_method TEXT,
  status TEXT,
  order_date TEXT,
  wallet_id TEXT,
  transfer_amount REAL,
  shipping_cost REAL,
  items TEXT,
  total_cost REAL,
  total_profit REAL,
  image_url TEXT,
  agent_id TEXT,
  notes TEXT,
  created_at TEXT,
  phone TEXT,
  transport TEXT,
  village TEXT,
  district TEXT,
  province TEXT,
  wallet TEXT,
  deposit REAL,
  shipping_fee REAL,
  expenses TEXT,
  total_expenses REAL,
  is_pre_order INTEGER,
  ordered_by TEXT,
  updated_at TEXT,
  product_name TEXT,
  size TEXT,
  total_sales REAL,
  status_updated_at TEXT,
  idempotency_key TEXT,
  public_token TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_orders_shop_date ON orders (shop_id, order_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_core_orders_shop_status ON orders (shop_id, status);
CREATE INDEX IF NOT EXISTS idx_core_orders_shop_phone ON orders (shop_id, phone);
CREATE INDEX IF NOT EXISTS idx_core_orders_public_token ON orders (public_token);
CREATE INDEX IF NOT EXISTS idx_core_orders_idempotency ON orders (shop_id, idempotency_key);

CREATE TABLE IF NOT EXISTS stocks (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  item_name TEXT,
  quantity REAL,
  cost_price REAL,
  selling_price REAL,
  image_url TEXT,
  notes TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_stocks_shop_created ON stocks (shop_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  title TEXT,
  content TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_notes_shop_title ON notes (shop_id, title);

CREATE TABLE IF NOT EXISTS shop_accounts (
  phone TEXT PRIMARY KEY,
  shop_slug TEXT NOT NULL,
  shop_name TEXT,
  pin_hash TEXT,
  app_role TEXT,
  allow_storefront INTEGER,
  allow_chat_room INTEGER,
  db_limit_mb INTEGER,
  img_limit_mb INTEGER,
  excess_fee_lak REAL,
  created_at TEXT,
  updated_at TEXT,
  email TEXT,
  owner_name TEXT,
  allow_stock_catalog INTEGER,
  monthly_order_limit INTEGER,
  monthly_price_lak REAL
);
CREATE INDEX IF NOT EXISTS idx_core_shop_accounts_slug ON shop_accounts (shop_slug);
CREATE INDEX IF NOT EXISTS idx_core_shop_accounts_email ON shop_accounts (email);

CREATE TABLE IF NOT EXISTS shop_invites (
  token TEXT PRIMARY KEY,
  note TEXT,
  allow_storefront INTEGER,
  allow_chat_room INTEGER,
  db_limit_mb INTEGER,
  img_limit_mb INTEGER,
  excess_fee_lak REAL,
  status TEXT,
  expires_at TEXT,
  created_by TEXT,
  used_by_email TEXT,
  used_by_phone TEXT,
  used_shop_slug TEXT,
  used_at TEXT,
  created_at TEXT,
  allow_stock_catalog INTEGER,
  monthly_order_limit INTEGER,
  monthly_price_lak REAL
);
CREATE INDEX IF NOT EXISTS idx_core_shop_invites_status ON shop_invites (status, created_at DESC);

CREATE TABLE IF NOT EXISTS staff_accounts (
  id TEXT PRIMARY KEY,
  shop_slug TEXT,
  shop_name TEXT,
  name TEXT,
  phone TEXT,
  pin_hash TEXT,
  role TEXT,
  status TEXT,
  base_salary REAL,
  commission_per_order REAL,
  commission_percent REAL,
  bank_info TEXT,
  start_date TEXT,
  notes TEXT,
  permissions TEXT,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_staff_shop ON staff_accounts (shop_slug, phone);
CREATE INDEX IF NOT EXISTS idx_core_staff_phone ON staff_accounts (phone);

CREATE TABLE IF NOT EXISTS public_shop_profiles (
  shop_id TEXT PRIMARY KEY,
  shop_name TEXT,
  shop_phone TEXT,
  shop_logo TEXT,
  allow_storefront INTEGER,
  transport_phones TEXT,
  updated_at TEXT,
  allow_stock_catalog INTEGER
);

CREATE TABLE IF NOT EXISTS storefront_settings (
  id TEXT PRIMARY KEY,
  shop_name TEXT,
  shop_phone TEXT,
  shop_notice TEXT,
  bcel_account_name TEXT,
  bcel_account_number TEXT,
  bcel_qr_image TEXT,
  flat_shipping_fee REAL,
  free_shipping_threshold REAL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS storefront_products (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  name TEXT,
  category TEXT,
  price REAL,
  original_price REAL,
  image TEXT,
  images TEXT,
  description TEXT,
  in_stock INTEGER,
  stock_qty INTEGER,
  sizes TEXT,
  colors TEXT,
  is_featured INTEGER,
  is_new INTEGER,
  rating REAL,
  sold_count INTEGER,
  created_at TEXT,
  updated_at TEXT,
  variant_stock TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_sf_products_shop ON storefront_products (shop_id, is_featured DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS storefront_orders (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  province TEXT,
  district TEXT,
  village_and_details TEXT,
  shipping_carrier TEXT,
  payment_method TEXT,
  payment_slip_url TEXT,
  items TEXT,
  subtotal REAL,
  shipping_fee REAL,
  total_amount REAL,
  status TEXT,
  status_note TEXT,
  created_at TEXT,
  updated_at TEXT,
  idempotency_key TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_sf_orders_shop_created ON storefront_orders (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_core_sf_orders_idempotency ON storefront_orders (shop_id, idempotency_key);

CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  agent_name TEXT,
  phone TEXT,
  level TEXT,
  total_sales REAL,
  notes TEXT,
  join_date TEXT,
  created_at TEXT,
  pin_hash TEXT,
  status TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_agents_shop_phone ON agents (shop_id, phone);

CREATE TABLE IF NOT EXISTS agent_payouts (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL,
  bank_info TEXT,
  notes TEXT,
  order_ids TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_agent_payouts_shop ON agent_payouts (shop_id, agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  name TEXT,
  type TEXT,
  share_percent REAL,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_wallets_shop ON wallets (shop_id);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  wallet_id TEXT,
  amount REAL,
  type TEXT,
  category TEXT,
  date TEXT,
  notes TEXT,
  order_id TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_transactions_shop_date ON transactions (shop_id, date DESC);

CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  last_reset TEXT,
  last_reset_by TEXT
);

CREATE TABLE IF NOT EXISTS lao_transport_branches (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  village TEXT,
  district TEXT,
  province TEXT,
  transport TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_transport_shop ON lao_transport_branches (shop_id, province, district);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  platform TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT,
  customer_avatar TEXT,
  last_message TEXT,
  unread_count INTEGER,
  created_at TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_conversations_shop_updated ON conversations (shop_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  shop_id TEXT,
  conversation_id TEXT NOT NULL,
  sender_type TEXT,
  text TEXT,
  mid TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_messages_conv_created ON messages (conversation_id, created_at ASC);

-- Ephemeral Auth / Visitor helper schemas (empty in Phase 1; activated in Phases 2 & 4)
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  rate_key TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY,
  purpose TEXT,
  email TEXT,
  invite_token TEXT,
  code_hash TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  consumed_at TEXT,
  created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_core_email_otps_email ON email_otps (email, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS storefront_visitors (
  shop_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, visitor_id)
);
