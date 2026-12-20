import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';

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

describe('Cloudflare R2 Upload Worker authorization and shop key scoping', () => {
  const SECRET = 'unit-test-hmac-secret-32-chars-min';
  const ALLOWED_ORIGIN = 'https://namfon-shop.web.app';
  const deletedKeys: string[] = [];

  const mockEnv = {
    AUTH_JWT_SECRET: SECRET,
    ALLOWED_ORIGINS: ALLOWED_ORIGIN,
    IMAGES_BUCKET: {
      async delete(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        deletedKeys.push(...list);
      },
      async put() {},
      async list(opts?: { prefix?: string }) {
        if (opts?.prefix === 'shop_a/') {
          return { objects: [{ key: 'shop_a/a.jpg', size: 1024 }], truncated: false };
        }
        return {
          objects: [
            { key: 'shop_a/a.jpg', size: 1024 },
            { key: 'namfon/b.jpg', size: 2048 },
          ],
          truncated: false,
        };
      },
    },
  };

  it('rejects disallowed origins with 403', async () => {
    const req = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'shop_a/item.jpg' }),
    });
    const res = await worker.fetch(req, mockEnv);
    assert.equal(res.status, 403);
  });

  it('rejects unauthenticated requests to /delete and /ai/chat with 401', async () => {
    const delReq = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'shop_a/item.jpg' }),
    });
    assert.equal((await worker.fetch(delReq, mockEnv)).status, 401);

    const aiReq = new Request('https://worker.example/ai/chat', {
      method: 'POST',
      headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal((await worker.fetch(aiReq, mockEnv)).status, 401);
  });

  it('enforces shop-scoped R2 object deletion and blocks cross-shop deletion', async () => {
    const shopAToken = await signTestJwt(
      {
        shop_id: 'shop_a',
        app_role: 'shop_owner',
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      SECRET
    );

    const crossShopReq = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: `Bearer ${shopAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ key: 'shop_b/secret.jpg' }),
    });
    assert.equal((await worker.fetch(crossShopReq, mockEnv)).status, 403);

    const legacyReqByShopA = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: `Bearer ${shopAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ key: '2026/05/legacy.jpg' }),
    });
    assert.equal((await worker.fetch(legacyReqByShopA, mockEnv)).status, 403);

    const ownReq = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: `Bearer ${shopAToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ key: 'shop_a/own.jpg' }),
    });
    const ownRes = await worker.fetch(ownReq, mockEnv);
    assert.equal(ownRes.status, 200);
    assert.ok(deletedKeys.includes('shop_a/own.jpg'));
  });

  it('allows primary_admin to delete legacy YYYY/MM objects', async () => {
    const primaryToken = await signTestJwt(
      {
        shop_id: 'namfon',
        app_role: 'primary_admin',
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      SECRET
    );

    const req = new Request('https://worker.example/delete', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: `Bearer ${primaryToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ key: '2026/05/legacy.jpg' }),
    });
    const res = await worker.fetch(req, mockEnv);
    assert.equal(res.status, 200);
    assert.ok(deletedKeys.includes('2026/05/legacy.jpg'));
  });

  it('allows CORS preflight with Authorization, X-Shop-Id, and X-Upload-Key headers', async () => {
    const req = new Request('https://worker.example/upload', {
      method: 'OPTIONS',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    const res = await worker.fetch(req, mockEnv);
    assert.equal(res.status, 204);
    const allowHeaders = res.headers.get('Access-Control-Allow-Headers') || '';
    assert.ok(allowHeaders.includes('Authorization'));
    assert.ok(allowHeaders.includes('X-Shop-Id'));
    assert.ok(allowHeaders.includes('X-Upload-Key'));
    assert.ok(allowHeaders.includes('X-Public-Upload-Token'));
  });

  it('requires valid signed X-Public-Upload-Token on /upload-public and ignores spoofed X-Shop-Id', async () => {
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

    // 1. Missing token -> 401
    const noTokReq = new Request('https://worker.example/upload-public', {
      method: 'POST',
      headers: { Origin: ALLOWED_ORIGIN, 'Content-Type': 'image/png', 'X-Shop-Id': 'shop_a' },
      body: validPng,
    });
    assert.equal((await worker.fetch(noTokReq, mockEnv)).status, 401);

    // 2. Normal admin session JWT (wrong purpose) -> 401
    const adminJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );
    const wrongPurposeReq = new Request('https://worker.example/upload-public', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'image/png',
        'X-Public-Upload-Token': adminJwt,
      },
      body: validPng,
    });
    assert.equal((await worker.fetch(wrongPurposeReq, mockEnv)).status, 401);

    // 3. Valid public_upload ticket -> 200 and R2 key strictly uses token's shop_id (ignores spoofed X-Shop-Id)
    const pubTicket = await signTestJwt(
      {
        purpose: 'public_upload',
        shop_id: 'shop_real',
        order_id: '11111111-1111-4111-8111-111111111111',
        exp: Math.floor(Date.now() / 1000) + 300,
      },
      SECRET
    );
    const okReq = new Request('https://worker.example/upload-public', {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Content-Type': 'image/png',
        'X-Shop-Id': 'spoofed_shop',
        'X-Public-Upload-Token': pubTicket,
      },
      body: validPng,
    });
    const okRes = await worker.fetch(okReq, mockEnv);
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.ok(String(okJson.key).startsWith('public-slips/shop_real/'));
  });

  it('supports dual-mode X-Upload-Key only when UPLOAD_KEY is configured and never downgrades invalid Bearer JWT', async () => {
    const dualEnv = { ...mockEnv, UPLOAD_KEY: 'transitional-key-123' }; // gitleaks:allow

    // Valid transitional key without Bearer works on /usage
    const okLegacyReq = new Request('https://worker.example/usage', {
      method: 'GET',
      headers: { Origin: ALLOWED_ORIGIN, 'X-Upload-Key': 'transitional-key-123' }, // gitleaks:allow
    });
    const okRes = await worker.fetch(okLegacyReq, dualEnv);
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.bytes, 3072);
    assert.equal(okJson.files, 2);

    // Invalid Bearer must NOT downgrade to X-Upload-Key
    const downgradeReq = new Request('https://worker.example/usage', {
      method: 'GET',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Authorization: 'Bearer invalid.jwt.token',
        'X-Upload-Key': 'transitional-key-123', // gitleaks:allow
      },
    });
    assert.equal((await worker.fetch(downgradeReq, dualEnv)).status, 401);

    // Non-primary shop JWT on /usage is scoped strictly to its own prefix
    const shopAToken = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );
    const scopedUsageReq = new Request('https://worker.example/usage', {
      method: 'GET',
      headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopAToken}` },
    });
    const scopedRes = await worker.fetch(scopedUsageReq, mockEnv);
    assert.equal(scopedRes.status, 200);
    const scopedJson = await scopedRes.json();
    assert.equal(scopedJson.bytes, 1024);
    assert.equal(scopedJson.files, 1);
  });
});
