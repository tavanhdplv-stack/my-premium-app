// Phases 3-4: Transparent PostgREST-to-Cloudflare-D1 Fetch Interceptor
// - Phase 3 (`NEXT_PUBLIC_CF_USE_NOTES=1`): `/rest/v1/notes` (authenticated reads -> D1, writes -> Supabase + D1 mirror)
// - Phase 4 (`NEXT_PUBLIC_CF_USE_STOREFRONT=1`):
//     * Public & authenticated reads -> Cloudflare D1: `storefront_products`, `storefront_settings`,
//       `public_shop_profiles`, `/rpc/get_public_stock_catalog`, `/rpc/get_public_shop_profile`
//     * Authenticated admin reads/writes -> Cloudflare D1 + Dual-Write mirror: `stocks`,
//       `storefront_products`, `storefront_settings`, `public_shop_profiles`
// - Automatic fallback to Supabase on 501 / 5xx / network error so live traffic never breaks.

import { getCloudflareMigrationFlags, getCloudflareCoreBaseUrl } from '@/app/lib/cloudflareBackendFlags';

const FLAGS = getCloudflareMigrationFlags();
const CF_CORE_BASE = getCloudflareCoreBaseUrl();

const PUBLIC_READ_TABLES = new Set(['storefront_products', 'storefront_settings', 'public_shop_profiles']);
const STOREFRONT_TABLES = new Set(['stocks', 'storefront_products', 'storefront_settings', 'public_shop_profiles']);
const FINANCE_BRANCH_TABLES = new Set(['wallets', 'transactions', 'lao_transport_branches']);
const ORDER_TABLES = new Set(['orders', 'storefront_orders']);
const PUBLIC_STOREFRONT_RPCS = new Set(['get_public_stock_catalog', 'get_public_shop_profile']);
const PUBLIC_ORDER_READ_RPCS = new Set(['get_public_order', 'get_public_order_by_code']);
const PUBLIC_ORDER_WRITE_RPCS = new Set(['update_public_shipping', 'update_public_order_items']);

let cfCoreUnavailableUntil = 0;

// Layer 7: Short 5-second read micro-cache + in-flight deduplication across all `/core/rest/*` & read RPCs
// Automatically invalidated immediately on any local write OR incoming `cf_realtime_event`!
const CORE_READ_CACHE_TTL_MS = 5_000;
const MAX_CORE_CACHE_ENTRIES = 60;

interface CachedHttpResponse {
  status: number;
  statusText: string;
  headers: Array<[string, string]>;
  bodyText: string;
  table: string;
  expiresAt: number;
}

const coreReadCache = new Map<string, CachedHttpResponse>();
const coreReadInFlight = new Map<string, Promise<CachedHttpResponse | null>>();
const tableWriteGeneration = new Map<string, number>();
const pendingTableWrites = new Map<string, Set<Promise<void>>>();
let realtimeInvalidationBound = false;

function getTableWriteGen(table: string): number {
  return tableWriteGeneration.get(table) || 0;
}

function bumpTableWriteGen(table?: string): void {
  if (!table) {
    for (const key of Array.from(tableWriteGeneration.keys())) {
      tableWriteGeneration.set(key, (tableWriteGeneration.get(key) || 0) + 1);
    }
    return;
  }
  tableWriteGeneration.set(table, (tableWriteGeneration.get(table) || 0) + 1);
}

function beginTableWrite(table: string): () => void {
  invalidateCoreD1Cache(table);
  let resolveBarrier!: () => void;
  const barrier = new Promise<void>((resolve) => {
    resolveBarrier = resolve;
  });
  let set = pendingTableWrites.get(table);
  if (!set) {
    set = new Set();
    pendingTableWrites.set(table, set);
  }
  set.add(barrier);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    invalidateCoreD1Cache(table);
    const activeSet = pendingTableWrites.get(table);
    if (activeSet) {
      activeSet.delete(barrier);
      if (activeSet.size === 0) pendingTableWrites.delete(table);
    }
    resolveBarrier();
  };
}

async function waitForPendingTableWrites(table: string): Promise<void> {
  const deadline = Date.now() + 4_500;
  while (Date.now() < deadline) {
    const active = pendingTableWrites.get(table);
    if (!active || active.size === 0) return;
    const snapshot = Array.from(active);
    const remainingMs = Math.max(50, deadline - Date.now());
    await Promise.race([
      Promise.all(snapshot),
      new Promise<void>((resolve) => setTimeout(resolve, remainingMs)),
    ]);
  }
}

function ensureRealtimeCacheInvalidation() {
  if (realtimeInvalidationBound || typeof window === 'undefined') return;
  realtimeInvalidationBound = true;
  window.addEventListener('cf_realtime_event', (ev: Event) => {
    const detail = (ev as CustomEvent<{ table?: string }>).detail;
    if (detail?.table) {
      invalidateCoreD1Cache(detail.table);
    }
  });
}

export function invalidateCoreD1Cache(table?: string): void {
  bumpTableWriteGen(table);
  if (!table) {
    coreReadCache.clear();
    coreReadInFlight.clear();
    return;
  }
  for (const [k, entry] of coreReadCache.entries()) {
    if (entry.table === table) {
      coreReadCache.delete(k);
    }
  }
  // Never let post-write GETs attach to an in-flight GET that started BEFORE the write!
  const getPrefix = `get|${table}|`;
  for (const k of Array.from(coreReadInFlight.keys())) {
    if (k.startsWith(getPrefix) || (table === 'orders' && k.startsWith('rpc|get_public_order'))) {
      coreReadInFlight.delete(k);
    }
  }
}

export function clearCoreD1ReadCache(): void {
  coreReadCache.clear();
  coreReadInFlight.clear();
  tableWriteGeneration.clear();
  pendingTableWrites.clear();
  cfCoreUnavailableUntil = 0;
}

function toResponse(snap: CachedHttpResponse): Response {
  return new Response(snap.bodyText, {
    status: snap.status,
    statusText: snap.statusText,
    headers: snap.headers,
  });
}

function storeInCoreCache(key: string, snap: CachedHttpResponse): void {
  if (coreReadCache.size >= MAX_CORE_CACHE_ENTRIES) {
    const firstKey = coreReadCache.keys().next().value;
    if (firstKey !== undefined) coreReadCache.delete(firstKey);
  }
  coreReadCache.set(key, snap);
}

function jwtScopeTag(jwt: string | null): string {
  if (!jwt) return 'anon';
  // Use last 16 chars of signature as per-session cache scope (never stores raw secret)
  return jwt.slice(-16);
}

function extractRequestUrl(input: RequestInfo | URL): URL | null {
  try {
    if (input instanceof URL) return input;
    if (typeof input === 'string') return new URL(input);
    if (typeof Request !== 'undefined' && input instanceof Request) return new URL(input.url);
    return null;
  } catch {
    return null;
  }
}

export function isNotesRestRequest(input: RequestInfo | URL): URL | null {
  const url = extractRequestUrl(input);
  if (!url) return null;
  const cleanPath = url.pathname.replace(/\/+$/, '');
  return cleanPath === '/rest/v1/notes' ? url : null;
}

export function matchCoreRestTarget(
  input: RequestInfo | URL
): { kind: 'table'; table: string; url: URL } | { kind: 'rpc'; fn: string; url: URL } | null {
  const url = extractRequestUrl(input);
  if (!url) return null;
  const cleanPath = url.pathname.replace(/\/+$/, '');
  if (cleanPath.startsWith('/rest/v1/rpc/')) {
    const fn = cleanPath.slice('/rest/v1/rpc/'.length);
    if (
      PUBLIC_STOREFRONT_RPCS.has(fn) ||
      PUBLIC_ORDER_READ_RPCS.has(fn) ||
      PUBLIC_ORDER_WRITE_RPCS.has(fn)
    ) {
      return { kind: 'rpc', fn, url };
    }
    return null;
  }
  if (cleanPath.startsWith('/rest/v1/')) {
    const table = cleanPath.slice('/rest/v1/'.length);
    if (
      table === 'notes' ||
      STOREFRONT_TABLES.has(table) ||
      FINANCE_BRANCH_TABLES.has(table) ||
      ORDER_TABLES.has(table)
    ) {
      return { kind: 'table', table, url };
    }
  }
  return null;
}

const PENDING_MIRROR_STORAGE_KEY = 'cf_d1_pending_mirrors_v1';
const MAX_PENDING_MIRRORS = 30;
const PENDING_MIRROR_TTL_MS = 24 * 60 * 60_000;

interface PendingD1MirrorItem {
  mirrorUrl: string;
  payload: Record<string, unknown>;
  ts: number;
}

let pendingMirrorFlushInFlight = false;
let pendingMirrorListenersBound = false;

function readPendingMirrors(): PendingD1MirrorItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PENDING_MIRROR_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - PENDING_MIRROR_TTL_MS;
    return parsed.filter(
      (it): it is PendingD1MirrorItem =>
        Boolean(it && typeof it.mirrorUrl === 'string' && it.payload && typeof it.payload === 'object' && Number(it.ts) > cutoff)
    );
  } catch {
    return [];
  }
}

function writePendingMirrors(items: PendingD1MirrorItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(PENDING_MIRROR_STORAGE_KEY);
    } else {
      localStorage.setItem(PENDING_MIRROR_STORAGE_KEY, JSON.stringify(items.slice(-MAX_PENDING_MIRRORS)));
    }
  } catch {}
}

export function getPendingD1MirrorCount(): number {
  return readPendingMirrors().length;
}

export function enqueuePendingD1Mirror(mirrorUrl: string, payload: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  const list = readPendingMirrors();
  list.push({ mirrorUrl, payload, ts: Date.now() });
  writePendingMirrors(list);
}

export async function flushPendingD1Mirrors(
  jwt: string | null,
  baseFetch: typeof fetch = fetch
): Promise<{ flushed: number; remaining: number }> {
  if (!jwt || pendingMirrorFlushInFlight) {
    return { flushed: 0, remaining: readPendingMirrors().length };
  }
  const queue = readPendingMirrors();
  if (queue.length === 0) return { flushed: 0, remaining: 0 };

  pendingMirrorFlushInFlight = true;
  let flushed = 0;
  const remaining: PendingD1MirrorItem[] = [];
  try {
    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      let ok = false;
      try {
        const res = await baseFetch(item.mirrorUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify(item.payload),
        });
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 401)) {
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (ok) {
        flushed += 1;
      } else {
        remaining.push(...queue.slice(i));
        break;
      }
    }
    writePendingMirrors(remaining);
    if (flushed > 0) {
      invalidateCoreD1Cache();
    }
    return { flushed, remaining: remaining.length };
  } finally {
    pendingMirrorFlushInFlight = false;
  }
}

function ensurePendingMirrorRecoveryListeners(jwt: string | null) {
  if (pendingMirrorListenersBound || typeof window === 'undefined' || !jwt) return;
  pendingMirrorListenersBound = true;
  const triggerFlush = () => {
    try {
      const latestJwt = localStorage.getItem('admin_session_jwt_v1');
      if (latestJwt && readPendingMirrors().length > 0) {
        void flushPendingD1Mirrors(latestJwt);
      }
    } catch {}
  };
  window.addEventListener('online', triggerFlush);
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') triggerFlush();
    });
  }
}

async function mirrorTableToD1(
  mirrorUrl: string,
  jwt: string,
  payload: Record<string, unknown>,
  baseFetch: typeof fetch
): Promise<boolean> {
  ensurePendingMirrorRecoveryListeners(jwt);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
      try {
        const res = await baseFetch(mirrorUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify(payload),
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (res.ok) return true;
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          return false;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Retry once on transient mobile network/timeout error
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  // Persist failed mirror locally so it replays automatically when connectivity recovers (prevents D1 drift!)
  enqueuePendingD1Mirror(mirrorUrl, payload);
  // Briefly fall back reads to Supabase (which has the authoritative write) until flushed
  cfCoreUnavailableUntil = Date.now() + 15_000;
  return false;
}

export async function handleCoreFetchWithCloudflareD1(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  jwt: string | null,
  headers: Headers | undefined,
  options?: {
    notesEnabledOverride?: boolean;
    storefrontEnabledOverride?: boolean;
    ordersDualWriteOverride?: boolean;
    ordersPrimaryOverride?: boolean;
    cfCoreBaseOverride?: string;
    baseFetch?: typeof fetch;
  }
): Promise<Response> {
  const baseFetch = options?.baseFetch || fetch;
  const passThrough = () => (headers ? baseFetch(input, { ...init, headers }) : baseFetch(input, init));

  const cfCoreBase = options?.cfCoreBaseOverride || CF_CORE_BASE;
  if (!cfCoreBase) return passThrough();

  if (jwt && getPendingD1MirrorCount() > 0) {
    void flushPendingD1Mirrors(jwt, baseFetch);
  }

  const target = matchCoreRestTarget(input);
  if (!target) return passThrough();

  const notesEnabled = options?.notesEnabledOverride !== undefined ? options.notesEnabledOverride : FLAGS.notes;
  const storefrontEnabled =
    options?.storefrontEnabledOverride !== undefined ? options.storefrontEnabledOverride : FLAGS.storefront;
  const ordersDualWrite =
    options?.ordersDualWriteOverride !== undefined ? options.ordersDualWriteOverride : FLAGS.ordersDualWrite;
  const ordersPrimary =
    options?.ordersPrimaryOverride !== undefined ? options.ordersPrimaryOverride : FLAGS.ordersPrimary;

  // ── A. Public RPCs (Storefront / Stock Catalog / Customer Order Read & Write Mirror) ─
  if (target.kind === 'rpc') {
    // A1. Public customer order write RPCs -> Supabase first + token-verified D1 mirror + Realtime broadcast
    if (PUBLIC_ORDER_WRITE_RPCS.has(target.fn)) {
      if (!ordersDualWrite && !ordersPrimary) return passThrough();
      const supaRes = await passThrough();
      if (supaRes.ok && typeof init?.body === 'string') {
        try {
          const reqBody = JSON.parse(init.body) as Record<string, unknown>;
          const resJson = (await supaRes.clone().json().catch(() => null)) as Record<string, unknown> | null;
          const orderId = String(reqBody.p_order_id || '').trim();
          const token = String(reqBody.p_token || '').trim();
          if (orderId) {
            const patch: Record<string, unknown> = {};
            if (target.fn === 'update_public_shipping') {
              if (reqBody.p_transport !== undefined) patch.transport = reqBody.p_transport;
              if (reqBody.p_village !== undefined) patch.village = reqBody.p_village;
              if (reqBody.p_district !== undefined) patch.district = reqBody.p_district;
              if (reqBody.p_province !== undefined) patch.province = reqBody.p_province;
              if (reqBody.p_customer_phone !== undefined) patch.customer_phone = reqBody.p_customer_phone;
            } else if (target.fn === 'update_public_order_items') {
              if (reqBody.p_items !== undefined) patch.items = reqBody.p_items;
            }
            if (resJson && typeof resJson.notes === 'string') patch.notes = resJson.notes;
            if (resJson && typeof resJson.status === 'string' && resJson.status) patch.status = resJson.status;
            if (resJson && Array.isArray(resJson.items)) patch.items = resJson.items;
            if (resJson && typeof resJson.updated_at === 'string' && resJson.updated_at) {
              patch.updated_at = resJson.updated_at;
            }

            await baseFetch(`${cfCoreBase}/public/mirror-order`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId, token, patch }),
            }).catch(() => {});
            invalidateCoreD1Cache('orders');
          }
        } catch {}
      }
      return supaRes;
    }

    // A2. Public read RPCs -> Cloudflare Edge Worker + D1 (with in-flight dedupe, 5s cache & fallback)
    const isOrderReadRpc = PUBLIC_ORDER_READ_RPCS.has(target.fn);
    const rpcEnabled = isOrderReadRpc ? ordersPrimary : storefrontEnabled;
    if (!rpcEnabled || Date.now() < cfCoreUnavailableUntil) {
      return passThrough();
    }
    ensureRealtimeCacheInvalidation();
    const rpcTableTag = isOrderReadRpc
      ? 'orders'
      : target.fn === 'get_public_stock_catalog'
        ? 'stocks'
        : 'public_shop_profiles';
    const bodyKey = typeof init?.body === 'string' ? init.body : '';
    const rpcCacheKey = `rpc|${target.fn}|${bodyKey}|${jwtScopeTag(jwt)}`;

    const cachedRpc = coreReadCache.get(rpcCacheKey);
    if (cachedRpc && cachedRpc.expiresAt > Date.now()) {
      return toResponse(cachedRpc);
    }

    const inflightRpc = coreReadInFlight.get(rpcCacheKey);
    if (inflightRpc) {
      const snap = await inflightRpc;
      if (snap) return toResponse(snap);
      return passThrough();
    }

    const rpcPromise = (async (): Promise<CachedHttpResponse | null> => {
      try {
        const rpcHeaders = new Headers();
        rpcHeaders.set('Content-Type', 'application/json');
        if (jwt) rpcHeaders.set('Authorization', `Bearer ${jwt}`);

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
        let cfRes: Response;
        try {
          cfRes = await baseFetch(`${cfCoreBase}/rpc/${target.fn}`, {
            method: 'POST',
            headers: rpcHeaders,
            body: init?.body,
            ...(controller ? { signal: controller.signal } : {}),
          });
        } finally {
          if (timer) clearTimeout(timer);
        }

        if (cfRes.status >= 500 || cfRes.status === 404 || cfRes.status === 429) {
          if (cfRes.status >= 500 || cfRes.status === 404) {
            cfCoreUnavailableUntil = Date.now() + 60_000;
          }
          return null;
        }
        const bodyText = await cfRes.text();
        // If a brand-new order isn't in D1 yet (null), fall back once to Supabase cleanly
        if (isOrderReadRpc && cfRes.ok && bodyText.trim() === 'null') {
          return null;
        }
        cfCoreUnavailableUntil = 0;
        const snap: CachedHttpResponse = {
          status: cfRes.status,
          statusText: cfRes.statusText,
          headers: Array.from(cfRes.headers.entries()),
          bodyText,
          table: rpcTableTag,
          expiresAt: Date.now() + CORE_READ_CACHE_TTL_MS,
        };
        if (cfRes.status === 200) {
          storeInCoreCache(rpcCacheKey, snap);
        }
        return snap;
      } catch {
        cfCoreUnavailableUntil = Date.now() + 60_000;
        return null;
      } finally {
        coreReadInFlight.delete(rpcCacheKey);
      }
    })();

    coreReadInFlight.set(rpcCacheKey, rpcPromise);
    const rpcSnap = await rpcPromise;
    return rpcSnap ? toResponse(rpcSnap) : passThrough();
  }

  // ── B. Core REST Tables (Phases 3, 4 & 6) ─
  const { table, url: restUrl } = target;
  const isFinanceOrBranch = FINANCE_BRANCH_TABLES.has(table);
  const isOrderTable = ORDER_TABLES.has(table);

  const readFromD1Enabled =
    table === 'notes'
      ? notesEnabled
      : STOREFRONT_TABLES.has(table)
        ? storefrontEnabled
        : isFinanceOrBranch
          ? ordersDualWrite || ordersPrimary
          : isOrderTable
            ? ordersPrimary
            : false;

  const mirrorWritesEnabled =
    table === 'notes'
      ? notesEnabled
      : STOREFRONT_TABLES.has(table)
        ? storefrontEnabled
        : isFinanceOrBranch || isOrderTable
          ? ordersDualWrite || ordersPrimary
          : false;

  if (!readFromD1Enabled && !mirrorWritesEnabled) return passThrough();

  const method = String(
    init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
  ).toUpperCase();

  const reqHeaders =
    headers || new Headers(init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));

  // 1. READ PATH (GET / HEAD) -> Cloudflare Edge Worker + D1 (with in-flight dedupe + 5s micro-cache)
  if (method === 'GET' || method === 'HEAD') {
    if (!readFromD1Enabled) {
      return passThrough();
    }
    const canReadWithoutJwt = PUBLIC_READ_TABLES.has(table);
    if (!jwt && !canReadWithoutJwt) {
      return passThrough();
    }
    if (Date.now() < cfCoreUnavailableUntil) {
      return passThrough();
    }

    ensureRealtimeCacheInvalidation();
    // Wait for any in-flight Supabase -> D1 mirror writes on this table so Realtime-triggered GETs
    // never read stale pre-mirror rows from Cloudflare D1 and bounce the UI back!
    await waitForPendingTableWrites(table);

    const cacheableGet = method === 'GET';
    const getCacheKey = cacheableGet
      ? `get|${table}|${restUrl.search}|${reqHeaders.get('Accept') || ''}|${reqHeaders.get('Prefer') || ''}|${reqHeaders.get('Range') || ''}|${jwtScopeTag(jwt)}`
      : '';

    if (cacheableGet) {
      const cached = coreReadCache.get(getCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return toResponse(cached);
      }
      const inflight = coreReadInFlight.get(getCacheKey);
      if (inflight) {
        const snap = await inflight;
        return snap ? toResponse(snap) : passThrough();
      }
    }

    const readGen = getTableWriteGen(table);
    const fetchRead = async (): Promise<CachedHttpResponse | null> => {
      try {
        const cfHeaders = new Headers();
        if (jwt) cfHeaders.set('Authorization', `Bearer ${jwt}`);
        for (const hName of ['Accept', 'Prefer', 'Range']) {
          const val = reqHeaders.get(hName);
          if (val) cfHeaders.set(hName, val);
        }

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
        let cfRes: Response;
        try {
          cfRes = await baseFetch(`${cfCoreBase}/rest/${table}${restUrl.search}`, {
            method,
            headers: cfHeaders,
            ...(controller ? { signal: controller.signal } : {}),
          });
        } finally {
          if (timer) clearTimeout(timer);
        }

        if (cfRes.status === 501 || cfRes.status === 429) {
          return null;
        }
        if (cfRes.status >= 500 || cfRes.status === 404) {
          cfCoreUnavailableUntil = Date.now() + 60_000;
          return null;
        }
        cfCoreUnavailableUntil = 0;
        const bodyText = method === 'HEAD' ? '' : await cfRes.text();
        const snap: CachedHttpResponse = {
          status: cfRes.status,
          statusText: cfRes.statusText,
          headers: Array.from(cfRes.headers.entries()),
          bodyText,
          table,
          expiresAt: Date.now() + CORE_READ_CACHE_TTL_MS,
        };
        // Only cache if no newer write/invalidation happened while this GET was in flight
        if (cacheableGet && cfRes.status === 200 && getTableWriteGen(table) === readGen) {
          storeInCoreCache(getCacheKey, snap);
        }
        return snap;
      } catch {
        cfCoreUnavailableUntil = Date.now() + 60_000;
        return null;
      } finally {
        if (cacheableGet) coreReadInFlight.delete(getCacheKey);
      }
    };

    if (cacheableGet) {
      const p = fetchRead();
      coreReadInFlight.set(getCacheKey, p);
      const snap = await p;
      return snap ? toResponse(snap) : passThrough();
    }

    const headSnap = await fetchRead();
    return headSnap
      ? new Response(null, { status: headSnap.status, statusText: headSnap.statusText, headers: headSnap.headers })
      : passThrough();
  }

  // 2. WRITE PATH (POST / PATCH / DELETE) -> Write Barrier + Supabase + Real-Time D1 Mirror + Post-Mirror Cache Invalidation
  const endWrite = beginTableWrite(table);
  try {
    // Special case: Public customer storefront checkout (`POST /rest/v1/storefront_orders` without admin JWT)
    if (!jwt) {
      if (table === 'storefront_orders' && method === 'POST' && (ordersDualWrite || ordersPrimary)) {
        const origPrefer = reqHeaders.get('Prefer') || '';
        const callerWantedRep = origPrefer.toLowerCase().includes('return=representation');
        const supaHeaders = new Headers(reqHeaders);
        if (!callerWantedRep) {
          supaHeaders.set('Prefer', origPrefer ? `${origPrefer}, return=representation` : 'return=representation');
        }
        const supaRes = await baseFetch(input, { ...init, headers: supaHeaders });
        if (supaRes.ok) {
          try {
            const bodyJson = await supaRes.clone().json().catch(() => null);
            const row = Array.isArray(bodyJson) ? bodyJson[0] : bodyJson;
            if (row && typeof row === 'object' && row.id) {
              await baseFetch(`${cfCoreBase}/public/mirror-storefront-order`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ row }),
              }).catch(() => {});
            }
          } catch {}
          if (!callerWantedRep) {
            return new Response(null, { status: supaRes.status, statusText: supaRes.statusText, headers: supaRes.headers });
          }
        }
        return supaRes;
      }
      return await passThrough();
    }
    const mirrorUrl = `${cfCoreBase}/rest/${table}/mirror`;

    if (method === 'POST') {
      const origPrefer = reqHeaders.get('Prefer') || '';
      const callerWantedRepresentation = origPrefer.toLowerCase().includes('return=representation');
      const supaHeaders = new Headers(reqHeaders);
      if (!callerWantedRepresentation) {
        supaHeaders.set(
          'Prefer',
          origPrefer ? `${origPrefer}, return=representation` : 'return=representation'
        );
      }

      const supaRes = await baseFetch(input, { ...init, headers: supaHeaders });
      if (supaRes.ok) {
        try {
          const cloned = supaRes.clone();
          const bodyJson = await cloned.json().catch(() => null);
          const rows = Array.isArray(bodyJson) ? bodyJson : bodyJson && typeof bodyJson === 'object' ? [bodyJson] : [];
          if (rows.length > 0) {
            await mirrorTableToD1(mirrorUrl, jwt, { op: 'upsert', rows }, baseFetch);
          }
        } catch {}
        if (!callerWantedRepresentation) {
          return new Response(null, { status: supaRes.status, statusText: supaRes.statusText, headers: supaRes.headers });
        }
      }
      return supaRes;
    }

    if (method === 'PATCH') {
      let parsedPatch: Record<string, unknown> | null = null;
      if (typeof init?.body === 'string') {
        try {
          const parsed = JSON.parse(init.body);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            parsedPatch = parsed as Record<string, unknown>;
          }
        } catch {}
      }

      const supaRes = await passThrough();
      if (supaRes.ok) {
        const selectParam = (restUrl.searchParams.get('select') || '').trim();
        const hasPartialSelect = Boolean(selectParam && selectParam !== '*');
        let mirrored = false;
        let zeroRowsReturned = false;

        if (supaRes.status !== 204) {
          try {
            const cloned = supaRes.clone();
            const bodyJson = await cloned.json().catch(() => null);
            const rows = Array.isArray(bodyJson)
              ? bodyJson
              : bodyJson && typeof bodyJson === 'object'
                ? [bodyJson]
                : [];
            if (rows.length === 0) {
              // Supabase matched 0 rows (e.g. optimistic lock miss) — never mirror a rejected/no-op update to D1!
              zeroRowsReturned = true;
            } else if (!hasPartialSelect) {
              await mirrorTableToD1(mirrorUrl, jwt, { op: 'upsert', rows }, baseFetch);
              mirrored = true;
            } else if (parsedPatch) {
              // Partial select (e.g. `select=id,updated_at`) returns incomplete rows — NEVER `op: 'upsert'`
              // (which runs `INSERT OR REPLACE` and would NULL out unselected columns in D1).
              const firstRow = rows[0] as Record<string, unknown>;
              const mergedPatch: Record<string, unknown> = { ...parsedPatch };
              if (firstRow && typeof firstRow.updated_at === 'string' && firstRow.updated_at) {
                mergedPatch.updated_at = firstRow.updated_at;
              }
              const ids = rows
                .map((r) => (r && typeof r === 'object' ? String((r as Record<string, unknown>).id || '').trim() : ''))
                .filter(Boolean);
              const mirrorQuery =
                ids.length === 1
                  ? `?id=eq.${encodeURIComponent(ids[0])}`
                  : ids.length > 1
                    ? `?id=in.(${ids.map((id) => encodeURIComponent(id)).join(',')})`
                    : restUrl.search;
              await mirrorTableToD1(
                mirrorUrl,
                jwt,
                { op: 'update', query: mirrorQuery, patch: mergedPatch },
                baseFetch
              );
              mirrored = true;
            }
          } catch {}
        }
        if (!mirrored && !zeroRowsReturned && parsedPatch) {
          await mirrorTableToD1(
            mirrorUrl,
            jwt,
            { op: 'update', query: restUrl.search, patch: parsedPatch },
            baseFetch
          );
        }
      }
      return supaRes;
    }

    if (method === 'DELETE') {
      const supaRes = await passThrough();
      if (supaRes.ok) {
        await mirrorTableToD1(mirrorUrl, jwt, { op: 'delete', query: restUrl.search }, baseFetch);
      }
      return supaRes;
    }

    return await passThrough();
  } finally {
    endWrite();
  }
}

/** Backwards-compatible wrapper used by Phase 3 tests */
export function handleNotesFetchWithCloudflareD1(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  jwt: string,
  headers: Headers,
  options?: {
    enabledOverride?: boolean;
    cfNotesUrlOverride?: string;
    baseFetch?: typeof fetch;
  }
): Promise<Response> {
  const cfCoreBaseOverride = options?.cfNotesUrlOverride
    ? options.cfNotesUrlOverride.replace(/\/rest\/notes\/?$/, '')
    : undefined;
  return handleCoreFetchWithCloudflareD1(input, init, jwt, headers, {
    notesEnabledOverride: options?.enabledOverride,
    storefrontEnabledOverride: false,
    cfCoreBaseOverride,
    baseFetch: options?.baseFetch,
  });
}
