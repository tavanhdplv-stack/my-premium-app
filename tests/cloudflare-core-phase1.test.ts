import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import {
  getCloudflareMigrationFlags,
  CLOUDFLARE_MIGRATION_PHASES,
} from '../app/lib/cloudflareBackendFlags.ts';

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

describe('Phase 1: Cloudflare D1 Core Mirror & Migration Feature Flags', () => {
  it('defaults every migration flag to false so Phase 1 has zero impact on live Supabase traffic', () => {
    const defaults = getCloudflareMigrationFlags({});
    assert.deepEqual(defaults, {
      auth: false,
      notes: false,
      storefront: false,
      realtime: false,
      ordersDualWrite: false,
      ordersPrimary: false,
    });

    const partial = getCloudflareMigrationFlags({
      NEXT_PUBLIC_CF_USE_AUTH: '1',
      NEXT_PUBLIC_CF_USE_STOREFRONT: 'true',
      NEXT_PUBLIC_CF_USE_ORDERS: '0',
    });
    assert.equal(partial.auth, true);
    assert.equal(partial.storefront, true);
    assert.equal(partial.notes, false);
    assert.equal(partial.ordersPrimary, false);

    assert.equal(CLOUDFLARE_MIGRATION_PHASES.length, 7);
    assert.equal(CLOUDFLARE_MIGRATION_PHASES[0].status, 'completed');
  });

  it('enforces primary_admin JWT on GET /core/status and reports O(1) mirror parity', async () => {
    const SECRET = 'phase1-core-status-test-secret-32c';
    const ALLOWED_ORIGIN = 'https://lao-preoder.pages.dev';
    const mockCoreDb = {
      prepare(sql: string) {
        assert.match(sql, /FROM d1_sync_metadata/i);
        return {
          async all() {
            return {
              results: [
                {
                  table_name: 'orders',
                  row_count: 1508,
                  source_count: 1508,
                  parity_ok: 1,
                  last_synced_at: '2026-12-23T09:36:00.000Z',
                  sync_ms: 1200,
                },
                {
                  table_name: 'stocks',
                  row_count: 43,
                  source_count: 43,
                  parity_ok: 1,
                  last_synced_at: '2026-12-23T09:36:00.000Z',
                  sync_ms: 400,
                },
              ],
            };
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      CORE_DB: mockCoreDb,
    };

    const adminJwt = await signTestJwt(
      { shop_id: 'namfon', app_role: 'primary_admin', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );
    const shopOwnerJwt = await signTestJwt(
      { shop_id: 'shop_b', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );

    // Unauthenticated rejected (401)
    const unauthRes = await worker.fetch(
      new Request('https://worker.example/core/status', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN },
      }),
      env
    );
    assert.equal(unauthRes.status, 401);

    // Non-primary shop owner rejected (403)
    const ownerRes = await worker.fetch(
      new Request('https://worker.example/core/status', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopOwnerJwt}` },
      }),
      env
    );
    assert.equal(ownerRes.status, 403);

    // Primary admin succeeds with exact O(1) parity summary
    const okRes = await worker.fetch(
      new Request('https://worker.example/core/status', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${adminJwt}` },
      }),
      env
    );
    assert.equal(okRes.status, 200);
    const data = (await okRes.json()) as {
      ok: boolean;
      phase: number;
      totalPhases: number;
      tablesCount: number;
      parityTables: number;
      allParityOk: boolean;
      totalRows: number;
    };
    assert.equal(data.ok, true);
    assert.equal(data.phase, 1);
    assert.equal(data.totalPhases, 7);
    assert.equal(data.tablesCount, 2);
    assert.equal(data.parityTables, 2);
    assert.equal(data.allParityOk, true);
    assert.equal(data.totalRows, 1551);
  });
});
