-- ==============================================================================
-- PERFORMANCE INDEXES FOR SUPABASE POSTGRESQL (Item 17)
-- Safe, idempotent, zero-downtime index definitions matching real app queries.
--
-- HOW TO RUN IN SUPABASE SQL EDITOR:
--   1) Run Section A first (read-only) to inspect existing indexes & current query plan.
--   2) Run each CREATE INDEX CONCURRENTLY statement in Section B (do NOT wrap in
--      BEGIN/COMMIT because PostgreSQL forbids CONCURRENTLY inside a transaction).
--   3) Run Section C (ANALYZE + EXPLAIN) to compare before vs after execution time.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- SECTION A: READ-ONLY AUDIT (measure BEFORE creating indexes)
-- ------------------------------------------------------------------------------
-- 1. List existing indexes on core app tables:
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN (
    'orders',
    'transactions',
    'notes',
    'stocks',
    'wallets',
    'agents',
    'storefront_products',
    'storefront_orders'
  )
ORDER BY tablename, indexname;

-- 2. Baseline query plans (run one at a time and record Execution Time):
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT id, status, created_at FROM public.orders ORDER BY created_at DESC, id DESC LIMIT 1000;
--
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT content FROM public.notes WHERE title = '___BANNERS___' LIMIT 1;
--
-- EXPLAIN (ANALYZE, BUFFERS)
-- SELECT id, date, amount FROM public.transactions ORDER BY date DESC, id DESC LIMIT 1000;


-- ------------------------------------------------------------------------------
-- SECTION B: CREATE INDEXES CONCURRENTLY (no table read/write locks)
-- ------------------------------------------------------------------------------

-- 1. orders: paginated fetchAllOrders() uses ORDER BY created_at DESC, id DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_created_at_id_desc
  ON public.orders (created_at DESC, id DESC);

-- 1b. orders: shop-scoped & status-filtered queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_shop_created_desc
  ON public.orders (shop_id, created_at DESC, id DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_shop_status
  ON public.orders (shop_id, status);

-- 2. transactions: paginated fetchAllTransactions() uses ORDER BY date DESC, id DESC
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_date_id_desc
  ON public.transactions (date DESC, id DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_transactions_wallet_date_desc
  ON public.transactions (wallet_id, date DESC);

-- 3. notes: frequent key-value lookups by exact title (___BANNERS___, ___SYSTEM_SETTINGS___, staff logins, cost batches)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notes_title
  ON public.notes (title);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_notes_created_at_desc
  ON public.notes (created_at DESC);

-- 4. stocks: backs both admin OrderStock and public.stock_catalog view
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_stocks_shop_id_desc
  ON public.stocks (shop_id, id DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_stocks_created_at_desc
  ON public.stocks (created_at DESC);

-- 5. agents: admin portal lists agents ordered by created_at DESC per shop
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_agents_shop_created_desc
  ON public.agents (shop_id, created_at DESC);

-- 6. storefront_products & storefront_orders: public storefront & order tracker
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_storefront_products_shop_created_desc
  ON public.storefront_products (shop_id, created_at DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_storefront_orders_shop_created_desc
  ON public.storefront_orders (shop_id, created_at DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_storefront_orders_customer_phone
  ON public.storefront_orders (customer_phone);


-- ------------------------------------------------------------------------------
-- SECTION C: REFRESH PLANNER STATS & VERIFY IMPROVEMENT
-- ------------------------------------------------------------------------------
ANALYZE public.orders;
ANALYZE public.transactions;
ANALYZE public.notes;
ANALYZE public.stocks;
ANALYZE public.agents;
ANALYZE public.storefront_products;
ANALYZE public.storefront_orders;
