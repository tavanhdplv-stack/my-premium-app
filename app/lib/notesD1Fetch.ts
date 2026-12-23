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

async function mirrorTableToD1(
  mirrorUrl: string,
  jwt: string,
  payload: Record<string, unknown>,
  baseFetch: typeof fetch
): Promise<void> {
  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      await baseFetch(mirrorUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${jwt}`,
        },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    // Non-fatal: Supabase already committed the authoritative write
  }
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

            await baseFetch(`${cfCoreBase}/public/mirror-order`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId, token, patch }),
            }).catch(() => {});
          }
        } catch {}
      }
      return supaRes;
    }

    // A2. Public read RPCs -> Cloudflare Edge Worker + D1 (with fallback to Supabase)
    const isOrderReadRpc = PUBLIC_ORDER_READ_RPCS.has(target.fn);
    const rpcEnabled = isOrderReadRpc ? ordersPrimary : storefrontEnabled;
    if (!rpcEnabled || Date.now() < cfCoreUnavailableUntil) {
      return passThrough();
    }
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

      if (cfRes.status >= 500 || cfRes.status === 404) {
        cfCoreUnavailableUntil = Date.now() + 60_000;
        return passThrough();
      }
      // If a brand-new order isn't in D1 yet (null), fall back once to Supabase cleanly
      if (isOrderReadRpc && cfRes.ok) {
        const preview = await cfRes.clone().text().catch(() => '');
        if (preview.trim() === 'null') {
          return passThrough();
        }
      }
      cfCoreUnavailableUntil = 0;
      return cfRes;
    } catch {
      cfCoreUnavailableUntil = Date.now() + 60_000;
      return passThrough();
    }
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

  // 1. READ PATH (GET / HEAD) -> Cloudflare Edge Worker + D1 (when read enabled for this table)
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

      if (cfRes.status === 501) {
        return passThrough();
      }
      if (cfRes.status >= 500 || cfRes.status === 404) {
        cfCoreUnavailableUntil = Date.now() + 60_000;
        return passThrough();
      }
      cfCoreUnavailableUntil = 0;
      return cfRes;
    } catch {
      cfCoreUnavailableUntil = Date.now() + 60_000;
      return passThrough();
    }
  }

  // 2. WRITE PATH (POST / PATCH / DELETE) -> Supabase first + Real-Time D1 Mirror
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
    return passThrough();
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
      let mirrored = false;
      try {
        const cloned = supaRes.clone();
        const bodyJson = await cloned.json().catch(() => null);
        const rows = Array.isArray(bodyJson) ? bodyJson : bodyJson && typeof bodyJson === 'object' ? [bodyJson] : [];
        if (rows.length > 0) {
          await mirrorTableToD1(mirrorUrl, jwt, { op: 'upsert', rows }, baseFetch);
          mirrored = true;
        }
      } catch {}
      if (!mirrored && parsedPatch) {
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

  return passThrough();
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
