// Hybrid Storage Archive utilities:
// - Keeps live/active orders in Supabase (Realtime + Storefront + /shipping untouched)
// - Safely archives closed historical orders to Cloudflare D1 (5 GB free tier)
// - Never deletes or modifies R2 images so old bills retain all product/slip photos

import { supabase } from './supabase';
import { getActiveSessionJwt } from './sessionToken';
import { fetchWithTimeout } from './fetchWithTimeout';
import { getCurrentShopSlug, isNamfonAlias, isOrderForCurrentShop } from './shopFilter';
import { buildShopScopeOrFilter } from './orderFetch';

export const ARCHIVABLE_ORDER_STATUSES = new Set<string>([
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
  'ຍົກເລີກອໍເດີ',
]);

export const ARCHIVE_AGE_OPTIONS = [60, 90, 180] as const;
export type ArchiveAgeDays = (typeof ARCHIVE_AGE_OPTIONS)[number];
export const DEFAULT_ARCHIVE_AGE_DAYS: ArchiveAgeDays = 90;
export const DEFAULT_ARCHIVE_BATCH_SIZE = 50;
export const MAX_ARCHIVE_BATCH_SIZE = 100;
export const D1_FREE_TIER_LIMIT_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

export interface ArchivableOrderRecord {
  id: string;
  shop_id?: string | null;
  customer_name?: string | null;
  phone?: string | null;
  customer_phone?: string | null;
  transport?: string | null;
  village?: string | null;
  district?: string | null;
  province?: string | null;
  status?: string | null;
  order_date?: string | null;
  created_at?: unknown;
  total_sales?: number | null;
  price?: number | null;
  total_cost?: number | null;
  total_profit?: number | null;
  deposit?: number | null;
  shipping_fee?: number | null;
  payment_method?: string | null;
  notes?: string | null;
  ordered_by?: string | null;
  items?: Array<{
    id?: string;
    name?: string;
    description?: string;
    qty?: number;
    cost?: number;
    price?: number;
    status?: string;
    imageUrl?: string;
    image_url?: string;
  }>;
  archived_at?: string;
  [key: string]: unknown;
}

export interface ArchiveStatsResponse {
  ok: boolean;
  shop_id?: string;
  totalOrders: number;
  payloadBytes: number;
  estimatedBytes: number;
  coreOrderCount?: number;
  coreDbBytes?: number;
  oldestOrderDate: string | null;
  newestOrderDate: string | null;
  lastArchivedAt: string | null;
  freeTierLimitBytes: number;
  error?: string;
}

export interface ArchivedOrdersPageResponse {
  ok: boolean;
  shop_id?: string;
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  orders: ArchivableOrderRecord[];
  error?: string;
}

export interface ArchiveBatchWriteResult {
  ok: boolean;
  archived: number;
  archivedIds: string[];
  error?: string;
}

export interface ArchiveProgressUpdate {
  processed: number;
  total: number;
  archivedCount: number;
  deletedCount: number;
  batchIndex: number;
  totalBatches: number;
}

export interface TwoPhaseArchiveResult {
  ok: boolean;
  totalEligible: number;
  archivedCount: number;
  deletedCount: number;
  failedBatchIndex?: number;
  error?: string;
}

/**
 * Derives the Cloudflare Worker base URL from NEXT_PUBLIC_R2_UPLOAD_URL.
 */
export function getArchiveWorkerBaseUrl(rawUploadUrl?: string): string {
  const raw = String(
    rawUploadUrl !== undefined ? rawUploadUrl : process.env.NEXT_PUBLIC_R2_UPLOAD_URL || ''
  ).trim();
  if (!raw) return '';
  return raw.replace(/\/upload\/?$/i, '').replace(/\/+$/, '');
}

/**
 * Formats byte count cleanly for UI badges (B / KB / MB / GB).
 */
export function formatArchiveBytes(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Safely resolves an order's effective timestamp from order_date or created_at.
 * Returns null if unparseable so ambiguous orders are never accidentally archived.
 */
export function getOrderEffectiveDate(order: Pick<ArchivableOrderRecord, 'order_date' | 'created_at'>): Date | null {
  const candidates = [order?.order_date, order?.created_at];
  for (const raw of candidates) {
    if (!raw) continue;
    if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const d = new Date(raw);
      if (Number.isFinite(d.getTime())) return d;
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      // Support DD/MM/YYYY or YYYY-MM-DD or ISO timestamps
      const dmy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (dmy) {
        const d = new Date(Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])));
        if (Number.isFinite(d.getTime())) return d;
      }
      const d = new Date(trimmed);
      if (Number.isFinite(d.getTime())) return d;
    }
  }
  return null;
}

/**
 * Checks whether a single order is strictly eligible to be archived to Cloudflare D1:
 * 1. Valid non-empty ID
 * 2. Belongs to the target shopSlug (strict tenant isolation)
 * 3. Status is one of the 5 closed/terminal statuses
 * 4. Effective date is strictly older than `minAgeDays` days
 */
export function isOrderEligibleForArchive(
  order: ArchivableOrderRecord | null | undefined,
  options: { shopSlug: string; minAgeDays: number; now?: Date }
): boolean {
  if (!order || typeof order !== 'object') return false;
  const id = String(order.id || '').trim();
  if (!id) return false;

  const shopSlug = String(options.shopSlug || '').trim().toLowerCase();
  if (!shopSlug) return false;
  if (!isOrderForCurrentShop(order, shopSlug)) return false;

  const status = String(order.status || '').trim();
  if (!ARCHIVABLE_ORDER_STATUSES.has(status)) return false;

  const effectiveDate = getOrderEffectiveDate(order);
  if (!effectiveDate) return false;

  const minDays = Math.max(1, Number(options.minAgeDays) || DEFAULT_ARCHIVE_AGE_DAYS);
  const nowMs = (options.now || new Date()).getTime();
  const cutoffMs = nowMs - minDays * 24 * 60 * 60 * 1000;
  return effectiveDate.getTime() < cutoffMs;
}

/**
 * Selects all eligible closed historical orders for the given shop, ordered oldest-first.
 */
export function selectArchivableOrders<T extends ArchivableOrderRecord>(
  orders: T[],
  options: { shopSlug: string; minAgeDays: number; now?: Date }
): T[] {
  if (!Array.isArray(orders) || orders.length === 0) return [];
  const eligible = orders.filter((o) => isOrderEligibleForArchive(o, options));
  eligible.sort((a, b) => {
    const da = getOrderEffectiveDate(a)?.getTime() ?? 0;
    const db = getOrderEffectiveDate(b)?.getTime() ?? 0;
    return da - db;
  });
  return eligible;
}

/**
 * Pure, dependency-injectable Two-Phase Safe Archive engine:
 * Phase 1: Upload batch to Cloudflare D1 and verify every order ID was confirmed.
 * Phase 2: Delete ONLY D1-confirmed IDs from Supabase `orders` (scoped to shop_id).
 * Never deletes from Supabase if Phase 1 fails or returns incomplete confirmation.
 * Never deletes R2 images.
 */
export async function runTwoPhaseArchive<T extends ArchivableOrderRecord>(
  eligibleOrders: T[],
  deps: {
    shopSlug: string;
    batchSize?: number;
    uploadBatchToD1: (batch: T[]) => Promise<ArchiveBatchWriteResult>;
    deleteVerifiedFromSupabase: (ids: string[], shopSlug: string) => Promise<{ ok: boolean; deleted: number; error?: string }>;
    onProgress?: (progress: ArchiveProgressUpdate) => void;
  }
): Promise<TwoPhaseArchiveResult> {
  const shopSlug = String(deps.shopSlug || '').trim().toLowerCase();
  if (!shopSlug) {
    return { ok: false, totalEligible: 0, archivedCount: 0, deletedCount: 0, error: 'Missing shopSlug' };
  }

  // Defensive re-check: refuse to process any order outside the current shop
  const scopedOrders = eligibleOrders.filter((o) => o && o.id && isOrderForCurrentShop(o, shopSlug));
  const total = scopedOrders.length;
  if (total === 0) {
    return { ok: true, totalEligible: 0, archivedCount: 0, deletedCount: 0 };
  }

  const batchSize = Math.min(
    MAX_ARCHIVE_BATCH_SIZE,
    Math.max(1, Math.round(deps.batchSize || DEFAULT_ARCHIVE_BATCH_SIZE))
  );
  const totalBatches = Math.ceil(total / batchSize);

  let archivedCount = 0;
  let deletedCount = 0;
  let processed = 0;

  for (let b = 0; b < totalBatches; b++) {
    const batch = scopedOrders.slice(b * batchSize, (b + 1) * batchSize);
    const expectedIds = new Set(batch.map((o) => String(o.id).trim()));

    // ── PHASE 1: Write & Verify on Cloudflare D1 ──
    let writeRes: ArchiveBatchWriteResult;
    try {
      writeRes = await deps.uploadBatchToD1(batch);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload archive batch to D1';
      return {
        ok: false,
        totalEligible: total,
        archivedCount,
        deletedCount,
        failedBatchIndex: b,
        error: msg,
      };
    }

    if (!writeRes?.ok || !Array.isArray(writeRes.archivedIds)) {
      return {
        ok: false,
        totalEligible: total,
        archivedCount,
        deletedCount,
        failedBatchIndex: b,
        error: writeRes?.error || 'Cloudflare D1 archive write rejected',
      };
    }

    // Strict verification: every single ID in this batch must be confirmed by D1
    const confirmedIds = writeRes.archivedIds
      .map((id) => String(id || '').trim())
      .filter((id) => expectedIds.has(id));
    const confirmedUnique = Array.from(new Set(confirmedIds));

    if (confirmedUnique.length !== expectedIds.size) {
      return {
        ok: false,
        totalEligible: total,
        archivedCount,
        deletedCount,
        failedBatchIndex: b,
        error: `D1 confirmation mismatch (${confirmedUnique.length}/${expectedIds.size}) — aborted before Supabase delete`,
      };
    }

    archivedCount += confirmedUnique.length;

    // ── PHASE 2: Delete ONLY D1-verified IDs from Supabase (scoped to shopSlug) ──
    let deleteRes: { ok: boolean; deleted: number; error?: string };
    try {
      deleteRes = await deps.deleteVerifiedFromSupabase(confirmedUnique, shopSlug);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Supabase cleanup failed after D1 write';
      return {
        ok: false,
        totalEligible: total,
        archivedCount,
        deletedCount,
        failedBatchIndex: b,
        error: msg,
      };
    }

    if (!deleteRes?.ok) {
      return {
        ok: false,
        totalEligible: total,
        archivedCount,
        deletedCount,
        failedBatchIndex: b,
        error: deleteRes?.error || 'Supabase delete failed after D1 archive',
      };
    }

    deletedCount += deleteRes.deleted;
    processed += batch.length;

    deps.onProgress?.({
      processed,
      total,
      archivedCount,
      deletedCount,
      batchIndex: b + 1,
      totalBatches,
    });
  }

  return {
    ok: true,
    totalEligible: total,
    archivedCount,
    deletedCount,
  };
}

// ── Client-side TTL Cache & In-Flight Deduplication (Prevents repeat Worker/D1 reads) ──

export const ARCHIVE_STATS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const ARCHIVE_LIST_CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes

interface CachedEntry<T> {
  value: T;
  expiresAt: number;
}

const statsCache = new Map<string, CachedEntry<ArchiveStatsResponse>>();
const statsInFlight = new Map<string, Promise<ArchiveStatsResponse>>();
const listCache = new Map<string, CachedEntry<ArchivedOrdersPageResponse>>();
const listInFlight = new Map<string, Promise<ArchivedOrdersPageResponse>>();

export function clearArchiveClientCache(shopSlug?: string): void {
  if (!shopSlug) {
    statsCache.clear();
    listCache.clear();
    return;
  }
  const clean = shopSlug.trim().toLowerCase();
  statsCache.delete(clean);
  for (const key of listCache.keys()) {
    if (key.startsWith(`${clean}|`)) listCache.delete(key);
  }
}

// ── Live API Clients (Cloudflare Worker + Supabase) ─────────────────────────

function getAuthHeadersOrThrow(): Record<string, string> {
  const jwt = getActiveSessionJwt();
  if (!jwt) {
    throw new Error('ກະລຸນາເຂົ້າສູ່ລະບົບໃໝ່ກ່ອນໃຊ້ງານຄັງປະຫວັດ D1 (Session Token ໝົດອາຍຸ)');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${jwt}`,
  };
}

export async function fetchArchiveStats(options?: {
  forceRefresh?: boolean;
  shopSlug?: string;
}): Promise<ArchiveStatsResponse> {
  const base = getArchiveWorkerBaseUrl();
  if (!base) {
    return {
      ok: false,
      totalOrders: 0,
      payloadBytes: 0,
      estimatedBytes: 0,
      oldestOrderDate: null,
      newestOrderDate: null,
      lastArchivedAt: null,
      freeTierLimitBytes: D1_FREE_TIER_LIMIT_BYTES,
      error: 'Worker URL not configured',
    };
  }

  const cacheKey = (options?.shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = statsCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const inflight = statsInFlight.get(cacheKey);
    if (inflight) return inflight;
  }

  const promise = (async (): Promise<ArchiveStatsResponse> => {
    try {
      const headers = getAuthHeadersOrThrow();
      const res = await fetchWithTimeout(`${base}/archive/stats`, { method: 'GET', headers }, 15_000);
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          totalOrders: 0,
          payloadBytes: 0,
          estimatedBytes: 0,
          oldestOrderDate: null,
          newestOrderDate: null,
          lastArchivedAt: null,
          freeTierLimitBytes: D1_FREE_TIER_LIMIT_BYTES,
          error: data?.error || `HTTP ${res.status}`,
        };
      }
      const result: ArchiveStatsResponse = {
        ok: true,
        shop_id: data.shop_id,
        totalOrders: Number(data.totalOrders || 0),
        payloadBytes: Number(data.payloadBytes || 0),
        estimatedBytes: Number(data.estimatedBytes || 0),
        ...(data.coreOrderCount !== undefined ? { coreOrderCount: Number(data.coreOrderCount || 0) } : {}),
        ...(data.coreDbBytes !== undefined ? { coreDbBytes: Number(data.coreDbBytes || 0) } : {}),
        oldestOrderDate: data.oldestOrderDate || null,
        newestOrderDate: data.newestOrderDate || null,
        lastArchivedAt: data.lastArchivedAt || null,
        freeTierLimitBytes: Number(data.freeTierLimitBytes || D1_FREE_TIER_LIMIT_BYTES),
      };
      statsCache.set(cacheKey, { value: result, expiresAt: Date.now() + ARCHIVE_STATS_CACHE_TTL_MS });
      return result;
    } catch (err: unknown) {
      return {
        ok: false,
        totalOrders: 0,
        payloadBytes: 0,
        estimatedBytes: 0,
        oldestOrderDate: null,
        newestOrderDate: null,
        lastArchivedAt: null,
        freeTierLimitBytes: D1_FREE_TIER_LIMIT_BYTES,
        error: err instanceof Error ? err.message : 'Network error',
      };
    } finally {
      statsInFlight.delete(cacheKey);
    }
  })();

  statsInFlight.set(cacheKey, promise);
  return promise;
}

export async function fetchArchivedOrders(params?: {
  q?: string;
  limit?: number;
  offset?: number;
  forceRefresh?: boolean;
  shopSlug?: string;
}): Promise<ArchivedOrdersPageResponse> {
  const base = getArchiveWorkerBaseUrl();
  const limit = Math.min(100, Math.max(1, Math.round(params?.limit || 30)));
  const offset = Math.max(0, Math.round(params?.offset || 0));
  const q = String(params?.q || '').trim();

  if (!base) {
    return { ok: false, total: 0, limit, offset, hasMore: false, orders: [], error: 'Worker URL not configured' };
  }

  const shopKey = (params?.shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const cacheKey = `${shopKey}|${q.toLowerCase()}|${limit}|${offset}`;
  const now = Date.now();
  if (!params?.forceRefresh) {
    const cached = listCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const inflight = listInFlight.get(cacheKey);
    if (inflight) return inflight;
  }

  const promise = (async (): Promise<ArchivedOrdersPageResponse> => {
    try {
      const headers = getAuthHeadersOrThrow();
      const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (q) qs.set('q', q);
      const res = await fetchWithTimeout(`${base}/archive/orders?${qs.toString()}`, { method: 'GET', headers }, 20_000);
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          total: 0,
          limit,
          offset,
          hasMore: false,
          orders: [],
          error: data?.error || `HTTP ${res.status}`,
        };
      }
      const result: ArchivedOrdersPageResponse = {
        ok: true,
        shop_id: data.shop_id,
        total: Number(data.total || 0),
        limit: Number(data.limit || limit),
        offset: Number(data.offset || offset),
        hasMore: Boolean(data.hasMore),
        orders: Array.isArray(data.orders) ? data.orders : [],
      };
      if (listCache.size > 40) listCache.clear();
      listCache.set(cacheKey, { value: result, expiresAt: Date.now() + ARCHIVE_LIST_CACHE_TTL_MS });
      return result;
    } catch (err: unknown) {
      return {
        ok: false,
        total: 0,
        limit,
        offset,
        hasMore: false,
        orders: [],
        error: err instanceof Error ? err.message : 'Network error',
      };
    } finally {
      listInFlight.delete(cacheKey);
    }
  })();

  listInFlight.set(cacheKey, promise);
  return promise;
}

export async function postArchiveOrdersBatch(
  orders: ArchivableOrderRecord[]
): Promise<ArchiveBatchWriteResult> {
  const base = getArchiveWorkerBaseUrl();
  if (!base) {
    return { ok: false, archived: 0, archivedIds: [], error: 'Worker URL not configured' };
  }
  const headers = getAuthHeadersOrThrow();
  const res = await fetchWithTimeout(
    `${base}/archive/orders`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ orders }),
    },
    30_000
  );
  const data = await res.json();
  if (!res.ok || !data?.ok) {
    return {
      ok: false,
      archived: 0,
      archivedIds: [],
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    archived: Number(data.archived || 0),
    archivedIds: Array.isArray(data.archivedIds) ? data.archivedIds : [],
  };
}

/**
 * Phase 2 Supabase deletion: strictly scoped to `id IN (ids)` AND current shop's tenant scope.
 * Never touches R2 images.
 */
export async function deleteArchivedOrdersFromSupabase(
  ids: string[],
  shopSlug: string
): Promise<{ ok: boolean; deleted: number; error?: string }> {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (cleanIds.length === 0) return { ok: true, deleted: 0 };

  const cleanShop = String(shopSlug || getCurrentShopSlug() || '').trim().toLowerCase();
  if (!cleanShop) return { ok: false, deleted: 0, error: 'Missing shop scope' };

  let query = supabase.from('orders').delete({ count: 'exact' }).in('id', cleanIds);
  if (isNamfonAlias(cleanShop)) {
    const orFilter = buildShopScopeOrFilter('orders', 'namfon');
    if (orFilter) query = query.or(orFilter);
  } else {
    const orFilter = buildShopScopeOrFilter('orders', cleanShop);
    if (orFilter) query = query.or(orFilter);
    else query = query.eq('shop_id', cleanShop);
  }

  const { error, count } = await query;
  if (error) {
    return { ok: false, deleted: 0, error: error.message || 'Supabase delete failed' };
  }
  return { ok: true, deleted: typeof count === 'number' ? count : cleanIds.length };
}

/**
 * Convenience entry point for UI: archives all eligible closed historical orders
 * using safe two-phase commit (Cloudflare D1 first -> verify -> Supabase delete).
 */
export async function archiveEligibleOrdersForShop(params: {
  orders: ArchivableOrderRecord[];
  shopSlug: string;
  minAgeDays: number;
  batchSize?: number;
  onProgress?: (progress: ArchiveProgressUpdate) => void;
}): Promise<TwoPhaseArchiveResult> {
  const eligible = selectArchivableOrders(params.orders, {
    shopSlug: params.shopSlug,
    minAgeDays: params.minAgeDays,
  });
  const result = await runTwoPhaseArchive(eligible, {
    shopSlug: params.shopSlug,
    batchSize: params.batchSize || DEFAULT_ARCHIVE_BATCH_SIZE,
    uploadBatchToD1: postArchiveOrdersBatch,
    deleteVerifiedFromSupabase: deleteArchivedOrdersFromSupabase,
    onProgress: params.onProgress,
  });
  if (result.archivedCount > 0) {
    clearArchiveClientCache(params.shopSlug);
  }
  return result;
}
