import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import { handleCoreFetchWithCloudflareD1, clearCoreD1ReadCache } from '../app/lib/notesD1Fetch.ts';
import { CLOUDFLARE_MIGRATION_PHASES } from '../app/lib/cloudflareBackendFlags.ts';

function signTestJwt(payload: Record<string, unknown>, secret: string): string {
  const b64u = (obj: unknown) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = b64u({ alg: 'HS256', typ: 'JWT' });
  const body = b64u(payload);
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${sig}`;
}

describe('Phase 7: 100% Cloudflare Cutover (Customer Order RPCs, Public Checkout Mirror & Full Phase Completion)', () => {
  it('marks all 7 migration phases completed', () => {
    assert.equal(CLOUDFLARE_MIGRATION_PHASES.length, 7);
    assert.ok(CLOUDFLARE_MIGRATION_PHASES.every((p) => p.status === 'completed'));
  });

  it('serves get_public_order & get_public_order_by_code from D1, strips cost fields, and enforces token on public mirror', async () => {
    const ORIGIN = 'https://lao-preoder-shop.pages.dev';
    const orderId = '11111111-2222-3333-4444-555555555555';
    const pubToken = 'abcdef0123456789abcdef0123456789';
    const broadcasts: Array<{ shop: string; payload: Record<string, unknown> }> = [];
    const updatedPatches: unknown[][] = [];
    const insertedSfOrders: unknown[][] = [];

    const sampleOrder = {
      id: orderId,
      shop_id: 'shop_a',
      public_token: pubToken,
      customer_name: 'Nang',
      status: 'ຮັບອໍເດີແລ້ວ',
      items: JSON.stringify([
        { id: 'i1', name: 'Dress', price: 120000, cost: 50000, _cost_by: 'Admin', stockId: 's1', wholesalePrice: 40000 },
      ]),
      total_sales: 120000,
    };

    const mockCoreDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              async first() {
                if (q.includes('FROM orders WHERE id = ?') && params[0] === orderId) return sampleOrder;
                if (q.includes('FROM shop_accounts WHERE shop_slug = ?') && params[0] === 'shop_a') {
                  return { shop_slug: 'shop_a' };
                }
                if (q.includes('FROM storefront_orders WHERE id = ?')) return null;
                return null;
              },
              async all() {
                if (q.includes('SUBSTR(public_token, 1, 14)') && params[0] === pubToken.slice(0, 14)) {
                  return { results: [sampleOrder] };
                }
                return { results: [] };
              },
              async run() {
                if (q.startsWith('UPDATE orders SET')) updatedPatches.push(params);
                if (q.startsWith('INSERT INTO storefront_orders')) insertedSfOrders.push(params);
                return { success: true, meta: { changes: 1 } };
              },
            };
          },
        };
      },
    };

    const mockRealtime = {
      idFromName(shop: string) {
        return shop;
      },
      get(shop: string) {
        return {
          async fetch(_url: string, init?: RequestInit) {
            broadcasts.push({ shop, payload: JSON.parse(String(init?.body || '{}')) });
            return new Response(JSON.stringify({ ok: true, delivered: 1 }), { status: 200 });
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: 'phase7-cutover-secret-32chars-long',
      ALLOWED_ORIGINS: 'https://*.lao-preoder-shop.pages.dev',
      CORE_DB: mockCoreDb,
      SHOP_REALTIME: mockRealtime,
    };

    // 1. get_public_order_by_code resolves short-link hex prefix & strips cost fields
    const codeRes = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_order_by_code', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_hex_prefix: pubToken.slice(0, 14) }),
      }),
      env
    );
    assert.equal(codeRes.status, 200);
    const ordData = (await codeRes.json()) as { id: string; items: Array<Record<string, unknown>> };
    assert.equal(ordData.id, orderId);
    assert.equal(ordData.items[0].name, 'Dress');
    assert.equal('cost' in ordData.items[0], false, 'Public order RPC must strip cost');
    assert.equal('_cost_by' in ordData.items[0], false);
    assert.equal('wholesalePrice' in ordData.items[0], false);

    // 2. Public mirror-order with WRONG token rejected (403)
    const badTokRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, token: 'wrong-token', patch: { village: 'X' } }),
      }),
      env
    );
    assert.equal(badTokRes.status, 403);

    // 3. Public mirror-order with VALID token updates D1 & broadcasts to ShopRealtimeRoom
    const okMirRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          token: pubToken,
          patch: { transport: 'Anousith', village: 'Phonxay', status: 'ກຽມສົ່ງເຄື່ອງ' },
        }),
      }),
      env
    );
    assert.equal(okMirRes.status, 200);
    assert.equal(updatedPatches.length, 1);
    assert.equal(broadcasts.length, 1);
    assert.equal(broadcasts[0].shop, 'shop_a');
    assert.equal(broadcasts[0].payload.table, 'orders');

    // 4. Public storefront checkout mirror inserts into D1 & broadcasts to ShopRealtimeRoom
    const sfRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-storefront-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          row: {
            id: 'SF-1001',
            shop_id: 'shop_a',
            customer_name: 'Keo',
            customer_phone: '205551234',
            items: [{ name: 'Bag', qty: 1 }],
            total_amount: 150000,
          },
        }),
      }),
      env
    );
    assert.equal(sfRes.status, 200);
    assert.equal(insertedSfOrders.length, 1);
    assert.equal(broadcasts.length, 2);
    assert.equal(broadcasts[1].payload.table, 'storefront_orders');
    assert.equal(broadcasts[1].payload.eventType, 'INSERT');
  });

  it('frontend adapter routes get_public_order to CF D1 and mirrors update_public_shipping & public storefront checkout', async () => {
    const calls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calls.push(url);
      if (url.includes('/rest/v1/storefront_orders')) {
        return new Response(JSON.stringify([{ id: 'SF-99', shop_id: 'namfon' }]), { status: 201 });
      }
      return new Response(JSON.stringify({ id: 'ord-1', status: 'ກຽມສົ່ງເຄື່ອງ' }), { status: 200 });
    };

    const opts = {
      ordersDualWriteOverride: true,
      ordersPrimaryOverride: true,
      cfCoreBaseOverride: 'https://cf.example/core',
      baseFetch: mockFetch,
    };

    // 1. Public get_public_order -> straight to Cloudflare D1
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/rpc/get_public_order',
      { method: 'POST', body: JSON.stringify({ p_order_id: '11111111-2222-3333-4444-555555555555' }) },
      null,
      undefined,
      opts
    );
    assert.equal(calls[0], 'https://cf.example/core/rpc/get_public_order');

    // 2. Public update_public_shipping -> Supabase + immediate mirror to CF D1
    calls.length = 0;
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/rpc/update_public_shipping',
      { method: 'POST', body: JSON.stringify({ p_order_id: 'ord-1', p_token: 'tok-1', p_village: 'Ban' }) },
      null,
      undefined,
      opts
    );
    assert.deepEqual(calls, [
      'https://proj.supabase.co/rest/v1/rpc/update_public_shipping',
      'https://cf.example/core/public/mirror-order',
    ]);

    // 3. Public storefront_orders checkout -> Supabase + immediate mirror to CF D1
    calls.length = 0;
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/storefront_orders',
      { method: 'POST', body: JSON.stringify({ id: 'SF-99' }) },
      null,
      undefined,
      opts
    );
    assert.deepEqual(calls, [
      'https://proj.supabase.co/rest/v1/storefront_orders',
      'https://cf.example/core/public/mirror-storefront-order',
    ]);
  });

  it('Layer 7 anti-duplicate-read shield deduplicates concurrent GETs, serves 5s micro-cache, and invalidates immediately on write', async () => {
    clearCoreD1ReadCache();
    let fetchCount = 0;
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (method === 'GET') {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(JSON.stringify([{ id: `v${fetchCount}` }]), { status: 200 });
      }
      if (url.includes('/mirror')) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify([{ id: 'n-updated' }]), { status: 200 });
    };

    const opts = {
      notesEnabledOverride: true,
      cfCoreBaseOverride: 'https://cf.example/core',
      baseFetch: mockFetch,
    };

    // 1. 3 concurrent identical GETs collapse into 1 single network call to Cloudflare D1
    const [r1, r2, r3] = await Promise.all([
      handleCoreFetchWithCloudflareD1('https://proj.supabase.co/rest/v1/notes?select=*', { method: 'GET' }, 'jwt-abc', new Headers(), opts),
      handleCoreFetchWithCloudflareD1('https://proj.supabase.co/rest/v1/notes?select=*', { method: 'GET' }, 'jwt-abc', new Headers(), opts),
      handleCoreFetchWithCloudflareD1('https://proj.supabase.co/rest/v1/notes?select=*', { method: 'GET' }, 'jwt-abc', new Headers(), opts),
    ]);
    assert.equal(fetchCount, 1, '3 concurrent GETs MUST collapse into 1 D1 read');
    assert.equal(((await r1.json()) as Array<{ id: string }>)[0].id, 'v1');
    assert.equal(((await r2.json()) as Array<{ id: string }>)[0].id, 'v1');
    assert.equal(((await r3.json()) as Array<{ id: string }>)[0].id, 'v1');

    // 2. Subsequent GET within 5s hits micro-cache (0 additional D1 reads!)
    const r4 = await handleCoreFetchWithCloudflareD1('https://proj.supabase.co/rest/v1/notes?select=*', { method: 'GET' }, 'jwt-abc', new Headers(), opts);
    assert.equal(fetchCount, 1, 'Repeat GET within 5s TTL must hit micro-cache');
    assert.equal(((await r4.json()) as Array<{ id: string }>)[0].id, 'v1');

    // 3. PATCH write invalidates `notes` cache immediately -> next GET fetches fresh data
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/notes?id=eq.n1',
      { method: 'PATCH', body: JSON.stringify({ content: 'fresh' }) },
      'jwt-abc',
      new Headers(),
      opts
    );
    const r5 = await handleCoreFetchWithCloudflareD1('https://proj.supabase.co/rest/v1/notes?select=*', { method: 'GET' }, 'jwt-abc', new Headers(), opts);
    assert.equal(fetchCount, 2, 'Write MUST invalidate micro-cache so next GET is fresh');
    assert.equal(((await r5.json()) as Array<{ id: string }>)[0].id, 'v2');

    clearCoreD1ReadCache();
  });

  it('Security Hardening: blocks public_token leaks, status tampering, fake storefront orders, and supports Sec-WebSocket-Protocol JWT + security headers', async () => {
    const ORIGIN = 'https://lao-preoder-shop.pages.dev';
    const SECRET = 'security-hardening-test-secret-32chars';
    const orderId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const noTokenOrderId = 'ffffffff-bbbb-cccc-dddd-eeeeeeeeeeee';
    const pubToken = '0123456789abcdef0123456789abcdef';
    const insertedSfRows: Array<{ sql: string; params: unknown[] }> = [];

    const validOrder = {
      id: orderId,
      shop_id: 'shop_a',
      public_token: pubToken,
      customer_name: 'Nang',
      status: 'ຮັບອໍເດີແລ້ວ',
      items: JSON.stringify([{ id: 'i1', name: 'Hat', price: 50000, cost: 20000 }]),
      total_sales: 50000,
    };
    const noTokenOrder = {
      ...validOrder,
      id: noTokenOrderId,
      public_token: null,
    };

    const mockCoreDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              async first() {
                if (q.includes('FROM orders WHERE id = ?')) {
                  if (params[0] === orderId) return validOrder;
                  if (params[0] === noTokenOrderId) return noTokenOrder;
                }
                if (q.includes('FROM shop_accounts WHERE shop_slug = ?')) {
                  return params[0] === 'shop_a' ? { shop_slug: 'shop_a' } : null;
                }
                if (q.includes('FROM storefront_orders WHERE id = ?')) return null;
                return null;
              },
              async all() {
                return { results: [] };
              },
              async run() {
                if (q.startsWith('INSERT INTO storefront_orders')) {
                  insertedSfRows.push({ sql: q, params });
                }
                return { success: true, meta: { changes: 1 } };
              },
            };
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder-shop.pages.dev',
      CORE_DB: mockCoreDb,
      SHOP_REALTIME: {
        idFromName: (s: string) => s,
        get: () => ({
          async fetch() {
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
          },
        }),
      },
    };

    // 1. get_public_order WITHOUT p_token MUST NOT leak public_token
    const noTokRpc = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
        body: JSON.stringify({ p_order_id: orderId }),
      }),
      env
    );
    assert.equal(noTokRpc.status, 200);
    assert.equal(noTokRpc.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(noTokRpc.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(noTokRpc.headers.get('Referrer-Policy'), 'no-referrer');
    const noTokData = (await noTokRpc.json()) as Record<string, unknown>;
    assert.equal('public_token' in noTokData, false, 'UUID-only get_public_order must NOT expose public_token');

    // 2. get_public_order WITH matching p_token includes public_token
    const withTokRpc = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.11' },
        body: JSON.stringify({ p_order_id: orderId, p_token: pubToken }),
      }),
      env
    );
    assert.equal(withTokRpc.status, 200);
    const withTokData = (await withTokRpc.json()) as Record<string, unknown>;
    assert.equal(withTokData.public_token, pubToken);

    // 3. mirror-order rejects missing token (400), order with null token (403), and forbidden status tamper (403)
    const missingTokRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.12' },
        body: JSON.stringify({ orderId, patch: { village: 'X' } }),
      }),
      env
    );
    assert.equal(missingTokRes.status, 400);

    const nullDbTokRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.13' },
        body: JSON.stringify({ orderId: noTokenOrderId, token: 'anything', patch: { village: 'X' } }),
      }),
      env
    );
    assert.equal(nullDbTokRes.status, 403);

    const tamperStatusRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.14' },
        body: JSON.stringify({
          orderId,
          token: pubToken,
          patch: { status: 'ໄດ້ຮັບເງິນແລ້ວ' },
        }),
      }),
      env
    );
    assert.equal(tamperStatusRes.status, 403, 'Public shipping mirror MUST reject non-shipping status changes');

    // 4. mirror-storefront-order rejects unknown shop_id (404), empty items (400), and forces status='pending'
    const badShopRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-storefront-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.15' },
        body: JSON.stringify({
          row: {
            id: 'SF-9001',
            shop_id: 'ghost_shop',
            customer_name: 'Hacker',
            customer_phone: '205550000',
            items: [{ name: 'Item', qty: 1 }],
            total_amount: 1000,
          },
        }),
      }),
      env
    );
    assert.equal(badShopRes.status, 404);

    const emptyItemsRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-storefront-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.16' },
        body: JSON.stringify({
          row: {
            id: 'SF-9002',
            shop_id: 'shop_a',
            customer_name: 'Buyer',
            customer_phone: '205550001',
            items: [],
            total_amount: 0,
          },
        }),
      }),
      env
    );
    assert.equal(emptyItemsRes.status, 400);

    const forgedStatusRes = await worker.fetch(
      new Request('https://worker.example/core/public/mirror-storefront-order', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.17' },
        body: JSON.stringify({
          row: {
            id: 'SF-9003',
            shop_id: 'shop_a',
            customer_name: 'Buyer',
            customer_phone: '205550002',
            items: [{ name: 'Shoes', qty: 1 }],
            total_amount: 120000,
            status: 'paid',
          },
        }),
      }),
      env
    );
    assert.equal(forgedStatusRes.status, 200);
    assert.equal(insertedSfRows.length, 1);
    assert.equal(
      insertedSfRows[0].params.includes('paid'),
      false,
      'mirror-storefront-order MUST ignore forged status="paid"'
    );
    assert.equal(
      insertedSfRows[0].params.includes('pending'),
      true,
      'mirror-storefront-order MUST force status="pending"'
    );

    // 5. /realtime/ws authenticates via Sec-WebSocket-Protocol (no JWT in URL!) and returns 426 when valid JWT but non-WS request
    const validJwt = signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 3600 },
      SECRET
    );
    const wsSubprotoRes = await worker.fetch(
      new Request('https://worker.example/realtime/ws', {
        method: 'GET',
        headers: {
          Origin: ORIGIN,
          'Sec-WebSocket-Protocol': `preorder-rt, bearer.${validJwt}`,
          'CF-Connecting-IP': '198.51.100.18',
        },
      }),
      env
    );
    assert.equal(wsSubprotoRes.status, 426, 'Valid JWT in Sec-WebSocket-Protocol should pass auth and require WS upgrade');
    assert.equal(wsSubprotoRes.headers.get('X-Frame-Options'), 'DENY');
    assert.equal(wsSubprotoRes.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(wsSubprotoRes.headers.get('Referrer-Policy'), 'no-referrer');
  });

  it('Write Barrier prevents Realtime-triggered GET from reading stale pre-mirror status from Cloudflare D1', async () => {
    clearCoreD1ReadCache();
    let d1Status = 'ຮັບອໍເດີແລ້ວ';

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();

      // 1. Supabase PATCH commits quickly (10ms) with 204 No Content
      if (url.includes('proj.supabase.co/rest/v1/orders') && method === 'PATCH') {
        await new Promise((r) => setTimeout(r, 10));
        return new Response(null, { status: 204 });
      }
      // 2. D1 mirror takes 50ms longer to land
      if (url.includes('/rest/orders/mirror') && method === 'POST') {
        await new Promise((r) => setTimeout(r, 50));
        const body = JSON.parse(String(init?.body || '{}')) as { patch?: { status?: string } };
        if (body.patch?.status) d1Status = body.patch.status;
        return new Response(JSON.stringify({ ok: true, changes: 1 }), { status: 200 });
      }
      // 3. D1 GET returns current D1 status
      if (url.includes('/rest/orders') && method === 'GET') {
        return new Response(JSON.stringify([{ id: 'ord-1', status: d1Status }]), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    };

    const opts = {
      ordersDualWriteOverride: true,
      ordersPrimaryOverride: true,
      cfCoreBaseOverride: 'https://cf.example/core',
      baseFetch: mockFetch,
    };

    // Start PATCH (commits Supabase at 10ms, D1 mirror finishes at ~60ms)
    const patchPromise = handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?id=eq.ord-1',
      { method: 'PATCH', body: JSON.stringify({ status: 'ສົ່ງບິນແລ້ວ' }) },
      'jwt-shop-a',
      new Headers(),
      opts
    );

    // Simulate Supabase Realtime firing fetchOrders() at t=20ms (BEFORE D1 mirror finishes!)
    await new Promise((r) => setTimeout(r, 20));
    const getRes = await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?select=*',
      { method: 'GET' },
      'jwt-shop-a',
      new Headers(),
      opts
    );
    await patchPromise;

    const rows = (await getRes.json()) as Array<{ id: string; status: string }>;
    assert.equal(rows[0].status, 'ສົ່ງບິນແລ້ວ', 'GET MUST wait for D1 mirror write barrier and NEVER return stale status');

    // Also verify a pre-write in-flight GET is NEVER reused by a post-write GET
    clearCoreD1ReadCache();
    let d1State2 = 'old_status';
    const mockFetch2: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      if (url.includes('/rest/orders') && method === 'GET') {
        const captured = d1State2;
        await new Promise((r) => setTimeout(r, captured === 'old_status' ? 60 : 5));
        return new Response(JSON.stringify([{ id: 'ord-2', status: captured }]), { status: 200 });
      }
      if (url.includes('proj.supabase.co/rest/v1/orders') && method === 'PATCH') {
        return new Response(null, { status: 204 });
      }
      if (url.includes('/rest/orders/mirror') && method === 'POST') {
        d1State2 = 'new_status';
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    };
    const opts2 = { ...opts, baseFetch: mockFetch2 };

    // Start slow pre-write GET (captures 'old_status', resolves after 60ms)
    const staleGetPromise = handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?select=*',
      { method: 'GET' },
      'jwt-shop-a',
      new Headers(),
      opts2
    );
    await new Promise((r) => setTimeout(r, 10));
    // Commit PATCH while stale GET is still in flight
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?id=eq.ord-2',
      { method: 'PATCH', body: JSON.stringify({ status: 'new_status' }) },
      'jwt-shop-a',
      new Headers(),
      opts2
    );
    // Post-write GET MUST NOT join staleGetPromise — must fetch 'new_status'
    const freshGetRes = await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?select=*',
      { method: 'GET' },
      'jwt-shop-a',
      new Headers(),
      opts2
    );
    await staleGetPromise;
    const freshRows = (await freshGetRes.json()) as Array<{ id: string; status: string }>;
    assert.equal(freshRows[0].status, 'new_status', 'Post-write GET must never join a pre-write in-flight GET');

    clearCoreD1ReadCache();
  });
});
