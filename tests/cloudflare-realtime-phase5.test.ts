import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import { ShopRealtimeRoom } from '../cloudflare/r2-upload-worker/src/shopRealtimeRoom.js';
import { getCloudflareRealtimeWsUrl } from '../app/lib/cloudflareBackendFlags.ts';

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

describe('Phase 5: Cloudflare Durable Objects WebSocket Realtime (ShopRealtimeRoom)', () => {
  it('derives wss:// realtime URL cleanly from NEXT_PUBLIC_R2_UPLOAD_URL', () => {
    assert.equal(
      getCloudflareRealtimeWsUrl({
        NEXT_PUBLIC_R2_UPLOAD_URL: 'https://preorder-r2-upload.tavanhdplv.workers.dev/upload',
      }),
      'wss://preorder-r2-upload.tavanhdplv.workers.dev/realtime/ws'
    );
  });

  it('broadcasts events to active sockets, answers ping with pong, and prunes dead sockets', async () => {
    const receivedA: string[] = [];
    const receivedB: string[] = [];
    let deadClosed = false;

    const sockA = { send: (m: string) => receivedA.push(m), close: () => {} };
    const sockB = { send: (m: string) => receivedB.push(m), close: () => {} };
    const sockDead = {
      send: () => {
        throw new Error('broken pipe');
      },
      close: () => {
        deadClosed = true;
      },
    };

    const sockets = [sockA, sockB, sockDead];
    const mockCtx = {
      acceptWebSocket: () => {},
      getWebSockets: () => sockets,
    };

    const room = new ShopRealtimeRoom(mockCtx, {});

    // 1. Broadcast db_change event + prune expired session socket
    let expiredCloseCode = 0;
    const sockExpired = {
      send: () => {
        throw new Error('expired socket must never receive broadcast');
      },
      deserializeAttachment: () => ({ shopId: 'namfon', exp: Math.floor(Date.now() / 1000) - 60 }),
      close: (code: number) => {
        expiredCloseCode = code;
      },
    };
    sockets.push(sockExpired);

    const res = await room.fetch(
      new Request('https://shop-room.internal/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shop_id: 'namfon', table: 'orders', eventType: 'INSERT', recordId: 'ord-99' }),
      })
    );
    assert.equal(res.status, 200);
    const data = (await res.json()) as { ok: boolean; delivered: number; pruned: number };
    assert.equal(data.ok, true);
    assert.equal(data.delivered, 2);
    assert.equal(data.pruned, 2);
    assert.equal(deadClosed, true);
    assert.equal(expiredCloseCode, 4001);

    assert.equal(receivedA.length, 1);
    assert.equal(receivedB.length, 1);
    const parsedA = JSON.parse(receivedA[0]) as { type: string; table: string; recordId: string };
    assert.equal(parsedA.type, 'db_change');
    assert.equal(parsedA.table, 'orders');
    assert.equal(parsedA.recordId, 'ord-99');

    // 2. Ping/pong heartbeat & RFC 6455 close code sanitization (1005 -> 1000)
    await room.webSocketMessage(sockA, 'ping');
    assert.equal(receivedA[1], 'pong');
    let sanitizedCode = 0;
    await room.webSocketClose({ close: (c: number) => { sanitizedCode = c; } }, 1005, 'No status');
    assert.equal(sanitizedCode, 1000);

    // 3. Status endpoint
    const statusRes = await room.fetch(new Request('https://shop-room.internal/status'));
    const statusData = (await statusRes.json()) as { ok: boolean; connectedClients: number; hibernatable: boolean };
    assert.equal(statusData.ok, true);
    assert.equal(statusData.connectedClients, 4);
    assert.equal(statusData.hibernatable, true);
  });

  it('enforces JWT auth, table allowlist, and strict per-shop Durable Object routing on /realtime/*', async () => {
    const SECRET = 'phase5-realtime-test-secret-32chars';
    const ORIGIN = 'https://lao-preoder.pages.dev';
    const routedShops: string[] = [];
    const publishedBodies: unknown[] = [];

    const mockNamespace = {
      idFromName(name: string) {
        routedShops.push(name);
        return `do-id:${name}`;
      },
      get() {
        return {
          async fetch(req: Request | string, init?: RequestInit) {
            const url = typeof req === 'string' ? req : req.url;
            if (url.endsWith('/broadcast')) {
              const raw = typeof req === 'string' ? String(init?.body || '{}') : await req.text();
              publishedBodies.push(JSON.parse(raw));
              return new Response(JSON.stringify({ ok: true, delivered: 2, connectedClients: 2 }), { status: 200 });
            }
            if (url.endsWith('/status')) {
              return new Response(JSON.stringify({ ok: true, connectedClients: 2, hibernatable: true }), { status: 200 });
            }
            return new Response(null, { status: 200 });
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      SHOP_REALTIME: mockNamespace,
    };

    const shopAJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );

    // 1. Missing Origin rejected (403) and unauthenticated /realtime/ws rejected (401)
    const noOriginWs = await worker.fetch(
      new Request('https://worker.example/realtime/ws', { method: 'GET' }),
      env
    );
    assert.equal(noOriginWs.status, 403);

    const unauthWs = await worker.fetch(
      new Request('https://worker.example/realtime/ws', { method: 'GET', headers: { Origin: ORIGIN } }),
      env
    );
    assert.equal(unauthWs.status, 401);

    // 1b. Query-string ?token= is rejected (must use Sec-WebSocket-Protocol or Authorization header)
    const queryTokenWs = await worker.fetch(
      new Request(`https://worker.example/realtime/ws?token=${shopAJwt}`, {
        method: 'GET',
        headers: { Origin: ORIGIN },
      }),
      env
    );
    assert.equal(queryTokenWs.status, 401);

    // 2. Non-upgrade GET /realtime/ws with valid Sec-WebSocket-Protocol JWT returns 426 Upgrade Required
    const nonUpgrade = await worker.fetch(
      new Request('https://worker.example/realtime/ws', {
        method: 'GET',
        headers: { Origin: ORIGIN, 'Sec-WebSocket-Protocol': `preorder-rt, bearer.${shopAJwt}` },
      }),
      env
    );
    assert.equal(nonUpgrade.status, 426);

    // 3. Invalid table rejected (400)
    const badTable = await worker.fetch(
      new Request('https://worker.example/realtime/publish', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ table: 'shop_secrets', eventType: 'UPDATE' }),
      }),
      env
    );
    assert.equal(badTable.status, 400);

    // 4. Valid publish routes STRICTLY to claims.shop_id ('shop_a') even if body tries to spoof shop_id
    const pubRes = await worker.fetch(
      new Request('https://worker.example/realtime/publish', {
        method: 'POST',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ table: 'orders', eventType: 'UPDATE', shop_id: 'shop_b', recordId: 'ord-1' }),
      }),
      env
    );
    assert.equal(pubRes.status, 200);
    assert.deepEqual(routedShops, ['shop_a']);
    assert.equal((publishedBodies[0] as { shop_id: string }).shop_id, 'shop_a');

    // 5. Status check returns shop_a room status
    const statusRes = await worker.fetch(
      new Request('https://worker.example/realtime/status', {
        method: 'GET',
        headers: { Origin: ORIGIN, Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as { ok: boolean; shop_id: string; connectedClients: number };
    assert.equal(statusJson.shop_id, 'shop_a');
    assert.equal(statusJson.connectedClients, 2);
  });
});
