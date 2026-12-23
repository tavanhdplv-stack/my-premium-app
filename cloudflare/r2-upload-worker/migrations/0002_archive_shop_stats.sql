-- O(1) per-shop archive stats summary table so GET /archive/stats always reads 1 row
-- instead of scanning all archived_orders rows with SUM(LENGTH(payload_json)).

CREATE TABLE IF NOT EXISTS archive_shop_stats (
  shop_id TEXT PRIMARY KEY,
  total_orders INTEGER NOT NULL DEFAULT 0,
  payload_bytes INTEGER NOT NULL DEFAULT 0,
  oldest_order_date TEXT,
  newest_order_date TEXT,
  last_archived_at TEXT
);

-- Backfill summary table from any existing archived_orders rows.
INSERT OR REPLACE INTO archive_shop_stats (
  shop_id,
  total_orders,
  payload_bytes,
  oldest_order_date,
  newest_order_date,
  last_archived_at
)
SELECT
  shop_id,
  COUNT(*) AS total_orders,
  COALESCE(SUM(LENGTH(payload_json)), 0) AS payload_bytes,
  MIN(order_date) AS oldest_order_date,
  MAX(order_date) AS newest_order_date,
  MAX(archived_at) AS last_archived_at
FROM archived_orders
GROUP BY shop_id;
