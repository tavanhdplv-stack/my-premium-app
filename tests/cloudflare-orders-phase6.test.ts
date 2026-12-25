import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import { handleCoreFetchWithCloudflareD1, matchCoreRestTarget } from '../app/lib/notesD1Fetch.ts';

function toBase64Url(input: string | Uint8Array): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : Buffer.from(input);
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function signTestJwt(payload: Record<string, unknown>, secret: string): Promise<string> {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = toBase64Url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${body}`));
  return `${header}.${body}.${toBase64Url(new Uint8Array(sig))}`;
}

describe('Phase 6: Live Orders Dual-Write, Range Pagination, Finance/Branch D1 Reads & Realtime Broadcast', () => {
  it('hydrates orders JSON/boolean columns, honors Range header pagination, and triggers ShopRealtimeRoom on mirror write', async () => {
    const SECRET = 'phase6-orders-dual-write-secret-32c';
    const ORIGIN = 'https://lao-preoder.pages.dev';
    const broadcasted: Array<{ shop: string; payload: Record<string, unknown> }> = [];
    const storedOrders: Array<Record<string, unknown>> = [
      {
        id: 'ord-1',
        shop_id: 'shop_a',
        customer_name: 'Kham',
        items: '[{"name":"Shoes","qty":1,"price":150000}]',
        expenses: '[]',
        is_pre_order: 1,
        total_sales: 150000,
      },
      {
        id: 'ord-2',
        shop_id: 'shop_a',
        customer_name: 'Noy',
        items: '[{"name":"Hat","qty":2,"price":50000}]',
        expenses: '[]',
        is_pre_order: 0,
        total_sales: 100000,
      },
    ];

    const mockCoreDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              _sql: q,
              _params: params,
              async all() {
                const limit = Number(params[params.length - 2] ?? 500);
                const offset = Number(params[params.length - 1] ?? 0);
                return { results: storedOrders.slice(offset, offset + limit) };
              },
              async first() {
                return { cnt: storedOrders.length };
              },
              async run() {
                return { success: true, meta: { changes: 1 } };
              },
            };
          },
        };
      },
      async batch(stmts: Array<{ _sql: string; _params: unknown[] }>) {
        return stmts.map(() => ({ success: true }));
      },
    };

    const mockRealtime = {
      idFromName(name: string) {
        return name;
      },
      get(shop: string) {
        return {
          async fetch(_url: string, init?: RequestInit) {
            broadcasted.push({ shop, payload: JSON.parse(String(init?.body || '{}')) });
            return new Response(JSON.stringify({ ok: true, delivered: 1 }), { status: 200 });
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      CORE_DB: mockCoreDb,
      SHOP_REALTIME: mockRealtime,
    };

    const shopAJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );

    // 1. Unauthenticated GET /core/rest/orders strictly rejected (401)
    const unauth = await worker.fetch(
      new Request('https://worker.example/core/rest/orders?select=*', {
        method: 'GET',
        headers: { Origin: ORIGIN },
      }),
      env
    );
    assert.equal(unauth.status, 401);

    // 2. Authenticated GET /core/rest/orders with Range: 0-0 returns 1 hydrated order
    const pageRes = await worker.fetch(
      new Request('https://worker.example/core/rest/orders?select=*', {
        method: 'GET',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, Range: '0-0' },
      }),
      env
    );
    assert.equal(pageRes.status, 200);
    const pageRows = (await pageRes.json()) as Array<{
      id: string;
      is_pre_order: boolean;
      items: Array<{ name: string }>;
    }>;
    assert.equal(pageRows.length, 1);
    assert.equal(pageRows[0].id, 'ord-1');
    assert.equal(pageRows[0].is_pre_order, true);
    assert.equal(pageRows[0].items[0].name, 'Shoes');

    // 3. Mirror upsert on orders writes to D1 AND publishes ShopRealtimeRoom broadcast
    const mirrorRes = await worker.fetch(
      new Request('https://worker.example/core/rest/orders/mirror', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: 'upsert',
          rows: [{ id: 'ord-3', shop_id: 'shop_a', customer_name: 'Somsak', items: [], is_pre_order: true }],
        }),
      }),
      env
    );
    assert.equal(mirrorRes.status, 200);
    assert.equal(broadcasted.length, 1);
    assert.equal(broadcasted[0].shop, 'shop_a');
    assert.equal(broadcasted[0].payload.table, 'orders');
    assert.equal(broadcasted[0].payload.eventType, 'UPSERT');
  });

  it('in Phase 6 Dual-Write mode: reads wallets/transactions from D1, keeps orders reads on Supabase, and dual-writes orders mutations', async () => {
    assert.equal(matchCoreRestTarget('https://proj.supabase.co/rest/v1/orders')?.kind, 'table');
    assert.equal(matchCoreRestTarget('https://proj.supabase.co/rest/v1/wallets')?.kind, 'table');
    assert.equal(matchCoreRestTarget('https://proj.supabase.co/rest/v1/transactions')?.kind, 'table');

    const calls: Array<{ url: string; method: string }> = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = String(init?.method || 'GET').toUpperCase();
      calls.push({ url, method });
      if (method === 'POST' && url.includes('/rest/v1/orders')) {
        return new Response(JSON.stringify([{ id: 'ord-new-1', shop_id: 'namfon' }]), { status: 201 });
      }
      return new Response(JSON.stringify([{ id: 'ok' }]), { status: 200 });
    };

    const opts = {
      ordersDualWriteOverride: true,
      ordersPrimaryOverride: false,
      cfCoreBaseOverride: 'https://cf.example/core',
      baseFetch: mockFetch,
    };

    // 1. GET wallets -> straight to Cloudflare D1
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/wallets?select=*',
      { method: 'GET' },
      'jwt-1',
      new Headers(),
      opts
    );
    assert.equal(calls[0].url, 'https://cf.example/core/rest/wallets?select=*');

    // 2. GET orders -> stays on Supabase during Dual-Write verification
    calls.length = 0;
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?select=*',
      { method: 'GET' },
      'jwt-1',
      new Headers(),
      opts
    );
    assert.equal(calls[0].url, 'https://proj.supabase.co/rest/v1/orders?select=*');

    // 3. POST orders -> writes to Supabase AND mirrors immediately to Cloudflare D1
    calls.length = 0;
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders',
      { method: 'POST', body: JSON.stringify({ customer_name: 'Test' }) },
      'jwt-1',
      new Headers(),
      opts
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://proj.supabase.co/rest/v1/orders');
    assert.equal(calls[1].url, 'https://cf.example/core/rest/orders/mirror');

    // 4. When ordersPrimary=true (Phase 7): GET orders routes straight to Cloudflare D1
    calls.length = 0;
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?select=*',
      { method: 'GET' },
      'jwt-1',
      new Headers(),
      { ...opts, ordersPrimaryOverride: true }
    );
    assert.equal(calls[0].url, 'https://cf.example/core/rest/orders?select=*');
  });

  it('prevents D1 updated_at drift, partial-select column wipe, and 0-row mirror corruption on orders PATCH', async () => {
    const SECRET = 'phase6-orders-patch-safety-secret32';
    const ORIGIN = 'https://lao-preoder.pages.dev';
    const executedSql: Array<{ sql: string; params: unknown[] }> = [];

    const mockCoreDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              _sql: q,
              _params: params,
              async run() {
                executedSql.push({ sql: q, params });
                return { success: true, meta: { changes: 1 } };
              },
            };
          },
        };
      },
      async batch(stmts: Array<{ _sql: string; _params: unknown[] }>) {
        for (const s of stmts) executedSql.push({ sql: s._sql, params: s._params });
        return stmts.map(() => ({ success: true }));
      },
    };

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      CORE_DB: mockCoreDb,
    };

    const shopAJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );

    // 1. Worker op='update' without updated_at in patch MUST NOT fabricate updated_at in D1
    executedSql.length = 0;
    const updRes = await worker.fetch(
      new Request('https://worker.example/core/rest/orders/mirror', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'update', query: '?id=eq.ord-1', patch: { status: 'ສັ່ງເຄື່ອງແລ້ວ' } }),
      }),
      env
    );
    assert.equal(updRes.status, 200);
    assert.equal(executedSql.length, 1);
    assert.equal(executedSql[0].sql.includes('updated_at'), false, 'op=update must not fabricate updated_at');

    // 2. Worker op='upsert' with legacy partial `{ id, updated_at }` payload MUST NOT run INSERT OR REPLACE
    executedSql.length = 0;
    const partialRes = await worker.fetch(
      new Request('https://worker.example/core/rest/orders/mirror', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: 'upsert',
          rows: [{ id: 'ord-1', updated_at: '2026-12-25T05:00:00.000Z' }],
        }),
      }),
      env
    );
    assert.equal(partialRes.status, 200);
    assert.equal(executedSql.length, 1);
    assert.ok(
      executedSql[0].sql.startsWith('UPDATE orders SET updated_at = ?'),
      `Expected safe UPDATE for partial row, got: ${executedSql[0].sql}`
    );

    // 3. Frontend adapter: PATCH with partial `?select=id,updated_at` mirrors via op='update' (NOT op='upsert')
    const mirrorBodies: Array<Record<string, unknown>> = [];
    const mockFetchPartial: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/mirror')) {
        mirrorBodies.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(
        JSON.stringify([{ id: 'ord-1', updated_at: '2026-12-25T05:01:00.123456+00:00' }]),
        { status: 200 }
      );
    };

    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?id=eq.ord-1&updated_at=eq.old&select=id,updated_at',
      { method: 'PATCH', body: JSON.stringify({ customer_name: 'Updated Name', updated_at: '2026-12-25T05:01:00.000Z' }) },
      'jwt-1',
      new Headers(),
      {
        ordersDualWriteOverride: true,
        ordersPrimaryOverride: true,
        cfCoreBaseOverride: 'https://cf.example/core',
        baseFetch: mockFetchPartial,
      }
    );
    assert.equal(mirrorBodies.length, 1);
    assert.equal(mirrorBodies[0].op, 'update');
    assert.equal(mirrorBodies[0].query, '?id=eq.ord-1');
    assert.equal(
      (mirrorBodies[0].patch as Record<string, unknown>).updated_at,
      '2026-12-25T05:01:00.123456+00:00'
    );

    // 4. Frontend adapter: PATCH returning 200 `[]` (0 rows matched / optimistic lock miss) MUST NOT mirror to D1
    mirrorBodies.length = 0;
    const mockFetchZeroRows: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/mirror')) {
        mirrorBodies.push(JSON.parse(String(init?.body || '{}')));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    };

    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/orders?id=eq.ord-1&updated_at=eq.stale&select=*',
      { method: 'PATCH', body: JSON.stringify({ customer_name: 'Should Not Mirror' }) },
      'jwt-1',
      new Headers(),
      {
        ordersDualWriteOverride: true,
        ordersPrimaryOverride: true,
        cfCoreBaseOverride: 'https://cf.example/core',
        baseFetch: mockFetchZeroRows,
      }
    );
    assert.equal(mirrorBodies.length, 0, '0-row PATCH response must never mirror to D1');
  });
});
