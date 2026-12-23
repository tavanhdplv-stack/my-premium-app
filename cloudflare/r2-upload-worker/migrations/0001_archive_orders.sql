-- Cloudflare D1 Archive table for closed historical PreOrder orders (5 GB free tier).
-- Strict tenant isolation: composite PRIMARY KEY (shop_id, id) ensures every query is scoped by shop_id.

CREATE TABLE IF NOT EXISTS archived_orders (
  id TEXT NOT NULL,
  shop_id TEXT NOT NULL,
  customer_name TEXT,
  phone TEXT,
  customer_phone TEXT,
  status TEXT,
  order_date TEXT,
  total_sales REAL,
  total_cost REAL,
  total_profit REAL,
  deposit REAL,
  payload_json TEXT NOT NULL,
  archived_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, id)
);

CREATE INDEX IF NOT EXISTS idx_archived_orders_shop_date
  ON archived_orders (shop_id, order_date DESC);

CREATE INDEX IF NOT EXISTS idx_archived_orders_shop_phone
  ON archived_orders (shop_id, phone);

CREATE INDEX IF NOT EXISTS idx_archived_orders_shop_archived_at
  ON archived_orders (shop_id, archived_at DESC);
