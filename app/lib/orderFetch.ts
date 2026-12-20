import { supabase } from './supabase';
import { getCurrentShopSlug, isNamfonAlias } from './shopFilter';
import { recordApiTiming } from './rumMetrics';

export interface FetchOrdersPageOptions {
  page?: number;
  pageSize?: number;
  select?: string;
  shopScope?: string | 'all';
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface FetchOrdersPageResult<T = any> {
  data: T[];
  hasMore: boolean;
  page: number;
  pageSize: number;
  durationMs: number;
  error: any;
}

export interface FetchOrdersOptions {
  select?: string;
  orderColumn?: string;
  ascending?: boolean;
  filter?: (query: any) => any;
  pageSize?: number;
  maxRows?: number;
  /** Opt-in short-TTL response cache (ms). Default 0 = always fresh network fetch (still coalesced). */
  cacheTtlMs?: number;
  /**
   * Optional server-side shop scope slug (e.g. 'namfon', 'shop_123456', or 'all' to bypass).
   * Defaults to the active shop in browser sessions so each shop downloads only its own rows.
   */
  shopScope?: string | 'all';
}

type FetchResult<T = any> = { data: T[]; error: any };

const REQUEST_TIMEOUT_MS = 20_000;
const PAGE_CONCURRENCY = 4;
const COALESCE_WINDOW_MS = 40;
const SHOP_SCOPED_TABLES = new Set(['orders', 'stocks', 'wallets', 'transactions']);
const tableSupportsShopScope = new Map<string, boolean>();

function isAbortLikeError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  return err?.name === 'AbortError' || msg.includes('abort') || msg.includes('failed to fetch') || msg.includes('network');
}

function isShopScopeFallbackError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST100' ||
    msg.includes('does not exist') ||
    msg.includes('shop_id') ||
    msg.includes('failed to parse logic tree')
  );
}

/**
 * Resets cached per-table schema fallback flags (useful in tests or after schema migrations).
 */
export function resetOrderFetchShopScopeSupport() {
  tableSupportsShopScope.clear();
}

/**
 * Builds a safe PostgREST `.or(...)` filter for server-side multi-shop scoping while preserving
 * legacy untagged rows (for `namfon`) and `[SHOP:<slug>]` marker fallbacks (for secondary shops).
 */
export function buildShopScopeOrFilter(table: string, rawShop?: string | null): string | null {
  if (!SHOP_SCOPED_TABLES.has(table)) return null;
  const trimmed = String(rawShop || '').trim().toLowerCase();
  if (!trimmed || trimmed === 'all') return null;

  if (isNamfonAlias(trimmed)) {
    return 'shop_id.eq.namfon,shop_id.eq.2055796816,shop_id.eq.02055796816,shop_id.is.null,shop_id.eq.""';
  }

  // Strict slug validation prevents PostgREST filter syntax injection
  if (!/^[a-z0-9_-]{1,40}$/.test(trimmed)) return null;

  if (table === 'orders') {
    return `shop_id.eq.${trimmed},notes.ilike."%[SHOP:${trimmed}]%",ordered_by.eq.shop:${trimmed}`;
  }
  if (table === 'stocks') {
    return `shop_id.eq.${trimmed},notes.ilike."%[SHOP:${trimmed}]%"`;
  }
  if (table === 'wallets') {
    return `shop_id.eq.${trimmed},id.ilike.w-comp-${trimmed},id.ilike.w-${trimmed}-%,id.ilike.%-${trimmed}`;
  }
  if (table === 'transactions') {
    return `shop_id.eq.${trimmed},wallet_id.ilike.w-comp-${trimmed},wallet_id.ilike.w-${trimmed}-%,wallet_id.ilike.%-${trimmed},notes.ilike."%[SHOP:${trimmed}]%"`;
  }
  return null;
}

function resolveEffectiveShopScope(table: string, explicitScope?: string | 'all'): string | null {
  if (!SHOP_SCOPED_TABLES.has(table)) return null;
  if (explicitScope === 'all') return null;
  if (typeof explicitScope === 'string') {
    const clean = explicitScope.trim().toLowerCase();
    return clean ? (isNamfonAlias(clean) ? 'namfon' : clean) : null;
  }
  if (typeof window === 'undefined') return null;
  const active = getCurrentShopSlug();
  return active ? (isNamfonAlias(active) ? 'namfon' : active.trim().toLowerCase()) : null;
}

/**
 * Runs one page request with a hard timeout (so a stalled mobile connection can never
 * freeze the app) and a single automatic retry on network/timeout failures.
 */
async function runPage(buildQuery: () => any): Promise<{ data: any[] | null; error: any; count: number | null }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await buildQuery().abortSignal(controller.signal);
      if (res.error && attempt === 0 && isAbortLikeError(res.error)) continue;
      return { data: res.data ?? null, error: res.error ?? null, count: res.count ?? null };
    } catch (err: any) {
      if (attempt === 0 && isAbortLikeError(err)) continue;
      return { data: null, error: err, count: null };
    } finally {
      clearTimeout(timer);
    }
  }
  return { data: null, error: new Error('Request timed out'), count: null };
}

/**
 * Network fetch for any paginated table:
 * - Applies server-side shop scope when supported (with automatic fallback if column is absent).
 * - Skips PostgreSQL `COUNT(*)` on page 0 so single-page tables (< pageSize) finish in 1 fast query.
 * - Requests exact count on page 1 only when > pageSize rows exist, then parallelizes remaining pages.
 */
async function runFetch(
  table: string,
  selectCols: string,
  orderCol: string,
  ascending: boolean,
  pageSize: number,
  maxRows: number,
  filter?: (query: any) => any,
  shopScope?: string | null
): Promise<FetchResult> {
  const shopOrFilter =
    !filter && shopScope && tableSupportsShopScope.get(table) !== false
      ? buildShopScopeOrFilter(table, shopScope)
      : null;

  const build = (from: number, withCount: boolean) => () => {
    let query = supabase
      .from(table)
      .select(selectCols, withCount ? { count: 'exact' } : undefined)
      .order(orderCol, { ascending });
    // Stable tie-breaker so parallel pages never skip/duplicate rows sharing the same timestamp
    if (orderCol !== 'id') query = query.order('id', { ascending });
    if (shopOrFilter && typeof query.or === 'function') {
      query = query.or(shopOrFilter);
    }
    query = query.range(from, from + pageSize - 1);
    if (filter) query = filter(query);
    return query;
  };

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  try {
    // Skip `count: 'exact'` on page 0 so tables with < pageSize rows avoid full-table COUNT(*) scans
    const first = await runPage(build(0, false));
    if (first.error) {
      if (shopOrFilter && isShopScopeFallbackError(first.error)) {
        tableSupportsShopScope.set(table, false);
        return runFetch(table, selectCols, orderCol, ascending, pageSize, maxRows, filter, null);
      }
      console.error(`Error fetching ${table} chunk:`, first.error);
      return { data: [], error: first.error };
    }

    let allRows: any[] = first.data || [];
    let lastPageLength = allRows.length;
    let nextFrom = pageSize;

    // Only request total count if page 0 was full (meaning more pages likely exist)
    if (lastPageLength >= pageSize && nextFrom < maxRows) {
      const second = await runPage(build(nextFrom, true));
      if (second.error) {
        console.error(`Error fetching ${table} chunk:`, second.error);
        return { data: [], error: second.error };
      }
      const secondRows = second.data || [];
      allRows = allRows.concat(secondRows);
      lastPageLength = secondRows.length;
      nextFrom += pageSize;

      if (lastPageLength >= pageSize && second.count != null && nextFrom < maxRows) {
        const total = Math.min(second.count, maxRows);
        const starts: number[] = [];
        for (let from = nextFrom; from < total; from += pageSize) starts.push(from);

        if (starts.length > 0) {
          const pages: any[][] = new Array(starts.length);
          let cursor = 0;
          let pageError: any = null;
          const worker = async () => {
            while (cursor < starts.length && !pageError) {
              const idx = cursor++;
              const res = await runPage(build(starts[idx], false));
              if (res.error) {
                pageError = res.error;
                return;
              }
              pages[idx] = res.data || [];
            }
          };
          await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, starts.length) }, worker));

          if (pageError) {
            console.error(`Error fetching ${table} chunk:`, pageError);
            return { data: [], error: pageError };
          }

          for (const page of pages) allRows = allRows.concat(page);
          lastPageLength = pages[pages.length - 1].length;
          nextFrom += pageSize * starts.length;
        }
      }
    }

    // Serial tail: covers missing count or rows inserted while pages were loading
    while (lastPageLength >= pageSize && nextFrom < maxRows) {
      const res = await runPage(build(nextFrom, false));
      if (res.error) {
        console.error(`Error fetching ${table} chunk:`, res.error);
        return { data: [], error: res.error };
      }
      const page = res.data || [];
      allRows = allRows.concat(page);
      lastPageLength = page.length;
      nextFrom += pageSize;
    }

    // Remove duplicates caused by inserts shifting page boundaries mid-fetch
    if (allRows.length > 0 && allRows[0] && typeof allRows[0] === 'object' && 'id' in allRows[0]) {
      const seen = new Set<string>();
      allRows = allRows.filter((row) => {
        const key = String(row?.id);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    if (table === 'orders') {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
      recordApiTiming('orders_all', elapsed, allRows.length);
    }

    return { data: allRows, error: null };
  } catch (err: any) {
    console.error(`Exception in paginated ${table} fetch:`, err);
    return { data: [], error: err };
  }
}

// ── Request coalescing & short-TTL cache ──────────────────────────────────
// Many screens (list, home, dashboard, bills, COD, wallet, header badges) refetch
// tables at the same moment (mount + every realtime event). Calls made close together
// share ONE network fetch. A fetch that already started is never reused by later calls,
// so every caller always receives data requested after its own call (no stale results).
interface PendingBatch {
  selects: Set<string>;
  waiters: Array<(result: FetchResult) => void>;
}
interface Lane {
  key: string;
  table: string;
  shopScope: string | null;
  orderCol: string;
  ascending: boolean;
  pageSize: number;
  maxRows: number;
  inflight: boolean;
  pending: PendingBatch | null;
}
interface CacheEntry {
  data: any[];
  selectCols: string;
  fetchedAt: number;
}
const lanes = new Map<string, Lane>();
const responseCache = new Map<string, CacheEntry>();

let localListenerBound = false;
function ensureLocalCacheInvalidation() {
  if (localListenerBound || typeof window === 'undefined') return;
  localListenerBound = true;
  window.addEventListener('local_order_updated', () => {
    invalidateOrderFetchCache();
  });
}

/**
 * Clears cached table responses (e.g. after mutations or realtime updates).
 * Omit `table` to clear all tables.
 */
export function invalidateOrderFetchCache(table?: string) {
  if (!table) {
    responseCache.clear();
    return;
  }
  const prefix = `${table}|`;
  for (const key of Array.from(responseCache.keys())) {
    if (key.startsWith(prefix)) responseCache.delete(key);
  }
}

function scheduleLane(lane: Lane) {
  setTimeout(() => {
    void startLane(lane);
  }, COALESCE_WINDOW_MS);
}

async function startLane(lane: Lane) {
  const batch = lane.pending;
  if (!batch || lane.inflight) return;
  lane.pending = null;
  lane.inflight = true;

  const selectCols = batch.selects.size === 1 ? Array.from(batch.selects)[0] : '*';
  let result: FetchResult;
  try {
    result = await runFetch(
      lane.table,
      selectCols,
      lane.orderCol,
      lane.ascending,
      lane.pageSize,
      lane.maxRows,
      undefined,
      lane.shopScope
    );
  } catch (err) {
    result = { data: [], error: err };
  }

  if (!result.error) {
    responseCache.set(lane.key, {
      data: result.data,
      selectCols,
      fetchedAt: Date.now(),
    });
  }

  lane.inflight = false;
  for (const resolve of batch.waiters) resolve(result);
  if (lane.pending) scheduleLane(lane);
}

async function fetchAllFromTable<T = any>(
  table: string,
  defaultOrderCol: string,
  options: FetchOrdersOptions = {}
): Promise<{ data: T[]; error: any }> {
  ensureLocalCacheInvalidation();
  const selectCols = options.select || '*';
  const orderCol = options.orderColumn || defaultOrderCol;
  const ascending = options.ascending ?? false;
  const pageSize = options.pageSize || 1000;
  const maxRows = options.maxRows || 100000;
  const shopScope = resolveEffectiveShopScope(table, options.shopScope);

  // Custom filters cannot be shared safely between callers
  if (options.filter) {
    return runFetch(
      table,
      selectCols,
      orderCol,
      ascending,
      pageSize,
      maxRows,
      options.filter,
      null
    ) as Promise<FetchResult<T>>;
  }

  const scopeKey = shopScope || '*';
  const key = `${table}|${scopeKey}|${orderCol}|${ascending}|${pageSize}|${maxRows}`;

  if (options.cacheTtlMs && options.cacheTtlMs > 0) {
    const cached = responseCache.get(key);
    if (
      cached &&
      Date.now() - cached.fetchedAt <= options.cacheTtlMs &&
      (cached.selectCols === '*' || cached.selectCols === selectCols)
    ) {
      return {
        data: cached.data.map((row) => (row && typeof row === 'object' ? { ...row } : row)) as T[],
        error: null,
      };
    }
  }

  let lane = lanes.get(key);
  if (!lane) {
    lane = { key, table, shopScope, orderCol, ascending, pageSize, maxRows, inflight: false, pending: null };
    lanes.set(key, lane);
  }

  const shared = await new Promise<FetchResult>((resolve) => {
    const l = lane!;
    if (!l.pending) {
      l.pending = { selects: new Set(), waiters: [] };
      if (!l.inflight) scheduleLane(l);
    }
    l.pending.selects.add(selectCols);
    l.pending.waiters.push(resolve);
  });

  // Each caller gets its own array + row objects so local edits never leak between screens
  return {
    data: shared.data.map((row) => (row && typeof row === 'object' ? { ...row } : row)) as T[],
    error: shared.error,
  };
}

/**
 * True server-side paginated order query leveraging the composite index
 * `(shop_id, created_at DESC, id DESC)`.
 * Requests `pageSize + 1` rows to detect `hasMore` without an expensive full-table `COUNT(*)`.
 */
export async function fetchOrdersPage<T = any>(
  options: FetchOrdersPageOptions = {}
): Promise<FetchOrdersPageResult<T>> {
  const page = Math.max(0, Math.floor(options.page ?? 0));
  const pageSize = Math.max(10, Math.min(1000, Math.floor(options.pageSize ?? 150)));
  const selectCols = options.select || '*';
  const shopScope = resolveEffectiveShopScope('orders', options.shopScope);
  const from = page * pageSize;
  const to = from + pageSize; // fetch +1 row to detect hasMore without COUNT(*)
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const buildQuery = (withShopOr: boolean) => () => {
    let query = supabase
      .from('orders')
      .select(selectCols)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });

    const rawSearch = (options.search || '').trim();
    const safeSearch = rawSearch ? rawSearch.replace(/[,()*%"\\]/g, '').slice(0, 64).trim() : '';

    // PostgREST allows one top-level `.or(...)` per query; when searching, rely on Strict RLS + client shop filter
    const shopOrFilter =
      withShopOr && !safeSearch && shopScope && tableSupportsShopScope.get('orders') !== false
        ? buildShopScopeOrFilter('orders', shopScope)
        : null;
    if (shopOrFilter && typeof query.or === 'function') {
      query = query.or(shopOrFilter);
    }

    if (options.status && options.status !== 'all') {
      query = query.eq('status', options.status);
    }
    if (options.dateFrom) {
      query = query.gte('created_at', options.dateFrom);
    }
    if (options.dateTo) {
      query = query.lte('created_at', options.dateTo);
    }

    if (safeSearch) {
      query = query.or(
        `customer_name.ilike.%${safeSearch}%,phone.ilike.%${safeSearch}%,customer_phone.ilike.%${safeSearch}%,product_name.ilike.%${safeSearch}%,notes.ilike.%${safeSearch}%`
      );
    }

    return query.range(from, to);
  };

  let res = await runPage(buildQuery(true));
  if (res.error && shopScope && isShopScopeFallbackError(res.error)) {
    tableSupportsShopScope.set('orders', false);
    res = await runPage(buildQuery(false));
  }

  const durationMs = Math.round(
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
  );

  if (res.error || !Array.isArray(res.data)) {
    return { data: [], hasMore: false, page, pageSize, durationMs, error: res.error };
  }

  const hasMore = res.data.length > pageSize;
  const rows = (hasMore ? res.data.slice(0, pageSize) : res.data) as T[];
  recordApiTiming(options.search ? 'orders_search' : 'orders_page', durationMs, rows.length);

  return { data: rows, hasMore, page, pageSize, durationMs, error: null };
}

/**
 * Fetches all orders for the active shop using server-side shop scoping & pagination.
 * Always orders by created_at DESC by default so newest orders appear first.
 */
export async function fetchAllOrders<T = any>(
  options: FetchOrdersOptions = {}
): Promise<{ data: T[]; error: any }> {
  return fetchAllFromTable<T>('orders', 'created_at', options);
}

export interface FetchOrdersByStatusesOptions {
  select?: string;
  orderColumn?: 'created_at' | 'status_updated_at';
  maxRows?: number;
  cacheTtlMs?: number;
  shopScope?: string | 'all';
}

/**
 * Targeted indexed query fetching ONLY orders matching specific statuses for the active shop.
 * Uses composite index `idx_orders_shop_status_created` to avoid full-table downloads on
 * status-scoped views like Print Bills (`OrderBills`) and Pending COD (`OrderCod`).
 */
export async function fetchOrdersByStatuses<T = any>(
  statuses: readonly string[],
  options: FetchOrdersByStatusesOptions = {}
): Promise<{ data: T[]; error: any }> {
  ensureLocalCacheInvalidation();
  const cleanStatuses = Array.from(
    new Set(statuses.map((s) => String(s || '').trim()).filter(Boolean))
  );
  if (cleanStatuses.length === 0) return { data: [], error: null };

  const selectCols = options.select || '*';
  const orderCol = options.orderColumn || 'created_at';
  const maxRows = Math.max(1, Math.min(5000, options.maxRows ?? 500));
  const cacheTtlMs = options.cacheTtlMs ?? 0;
  const shopScope = resolveEffectiveShopScope('orders', options.shopScope);

  const cacheKey = `orders|statuses:${cleanStatuses.slice().sort().join(',')}|${shopScope || 'all'}|${orderCol}|${maxRows}|${selectCols}`;
  if (cacheTtlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt <= cacheTtlMs) {
      return { data: cached.data as T[], error: null };
    }
  }

  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const buildQuery = (withShopOr: boolean) => () => {
    let query: any = supabase
      .from('orders')
      .select(selectCols)
      .in('status', cleanStatuses)
      .order(orderCol, { ascending: false })
      .order('id', { ascending: false })
      .range(0, maxRows - 1);

    const shopOrFilter =
      withShopOr && shopScope && tableSupportsShopScope.get('orders') !== false
        ? buildShopScopeOrFilter('orders', shopScope)
        : null;
    if (shopOrFilter && typeof query.or === 'function') {
      query = query.or(shopOrFilter);
    }
    return query;
  };

  let res = await runPage(buildQuery(true));
  if (res.error && shopScope && isShopScopeFallbackError(res.error)) {
    tableSupportsShopScope.set('orders', false);
    res = await runPage(buildQuery(false));
  }

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
  if (res.error || !Array.isArray(res.data)) {
    return { data: [], error: res.error };
  }

  recordApiTiming('orders_by_status', elapsed, res.data.length);
  responseCache.set(cacheKey, {
    data: res.data,
    selectCols,
    fetchedAt: Date.now(),
  });
  return { data: res.data as T[], error: null };
}

export const BILLS_PENDING_STATUSES = ['ກຽມສົ່ງເຄື່ອງ'] as const;
export const BILLS_PRINTED_STATUSES = [
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
] as const;

/**
 * Fetches ONLY Print Bills queue (all pending `ກຽມສົ່ງເຄື່ອງ` + recent printed bills),
 * avoiding full-table order scans on shops with thousands of orders.
 */
export async function fetchBillsOrders<T = any>(options?: {
  includeAllPrintedHistory?: boolean;
  cacheTtlMs?: number;
  shopScope?: string | 'all';
}): Promise<{ data: T[]; hasMorePrinted: boolean; error: any }> {
  const printedLimit = options?.includeAllPrintedHistory ? 3000 : 300;
  const cacheTtlMs = options?.cacheTtlMs ?? 0;

  const [pendingRes, printedRes] = await Promise.all([
    fetchOrdersByStatuses<T>(BILLS_PENDING_STATUSES, {
      orderColumn: 'created_at',
      maxRows: 500,
      cacheTtlMs,
      shopScope: options?.shopScope,
    }),
    fetchOrdersByStatuses<T>(BILLS_PRINTED_STATUSES, {
      orderColumn: 'created_at',
      maxRows: printedLimit,
      cacheTtlMs,
      shopScope: options?.shopScope,
    }),
  ]);

  if (pendingRes.error && printedRes.error) {
    return { data: [], hasMorePrinted: false, error: pendingRes.error };
  }

  const merged = new Map<string, T>();
  for (const row of [...(pendingRes.data || []), ...(printedRes.data || [])]) {
    const id = String((row as any)?.id || '');
    if (id && !merged.has(id)) merged.set(id, row);
  }
  return {
    data: Array.from(merged.values()),
    hasMorePrinted: !options?.includeAllPrintedHistory && (printedRes.data || []).length >= printedLimit,
    error: null,
  };
}

/**
 * Fetches ONLY active sent-bill COD orders (`status = 'ສົ່ງບິນແລ້ວ'`),
 * eliminating 90–98% of unnecessary DB reads on the COD tracking page.
 */
export async function fetchCodOrders<T = any>(options?: {
  cacheTtlMs?: number;
  shopScope?: string | 'all';
}): Promise<{ data: T[]; error: any }> {
  return fetchOrdersByStatuses<T>(['ສົ່ງບິນແລ້ວ'], {
    orderColumn: 'created_at',
    maxRows: 1000,
    cacheTtlMs: options?.cacheTtlMs ?? 0,
    shopScope: options?.shopScope,
  });
}

export interface ShopDashboardSummary {
  shop_id: string;
  total_orders: number;
  cancelled_orders: number;
  preparing_orders: number;
  arrived_orders: number;
  sent_bills_orders: number;
  pending_cod_orders: number;
  pending_cod_amount: number;
  total_sales: number;
  total_cost: number;
  total_profit: number;
  total_deposit: number;
}

/**
 * Instant server-side KPI summary computed directly in Postgres (< 1 KB payload).
 */
export async function fetchShopDashboardSummary(
  shopScope?: string
): Promise<{ data: ShopDashboardSummary | null; error: any }> {
  const effectiveShop = resolveEffectiveShopScope('orders', shopScope) || 'namfon';
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { data, error } = await supabase.rpc('get_shop_dashboard_summary', {
    p_shop_id: effectiveShop,
  });
  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
  if (error || !data || typeof data !== 'object') {
    return { data: null, error: error || new Error('Empty summary') };
  }
  recordApiTiming('dashboard_summary_rpc', elapsed, 1);
  return { data: data as ShopDashboardSummary, error: null };
}

/**
 * Fetches all wallet/expense transactions for the active shop using server-side scoping & pagination.
 * Orders by date DESC by default.
 */
export async function fetchAllTransactions<T = any>(
  options: FetchOrdersOptions = {}
): Promise<{ data: T[]; error: any }> {
  return fetchAllFromTable<T>('transactions', 'date', options);
}

/**
 * Fetches wallets for the active shop using server-side scoping & shared coalescing/cache.
 */
export async function fetchAllWallets<T = any>(
  options: FetchOrdersOptions = {}
): Promise<{ data: T[]; error: any }> {
  return fetchAllFromTable<T>('wallets', 'id', options);
}

/**
 * Fetches stocks (admin) or public stock catalog via safe SECURITY DEFINER RPC (storefront /stock).
 */
export async function fetchStockRows<T>(
  shop?: string,
  options: FetchOrdersOptions = {}
): Promise<{ data: T[]; error: any }> {
  if (!shop) return fetchAllFromTable<T>('stocks', 'id', options);
  const { data, error } = await supabase.rpc('get_public_stock_catalog', {
    p_shop_id: shop,
  });
  if (error) {
    return { data: [], error };
  }
  return { data: (Array.isArray(data) ? data : []) as T[], error: null };
}
