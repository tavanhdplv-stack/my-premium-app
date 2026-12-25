import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  checkSessionNotRevoked,
  invalidateRevocationCache,
} from '../cloudflare/r2-upload-worker/src/sessionRevocation.js';
import {
  enqueuePendingD1Mirror,
  flushPendingD1Mirrors,
  getPendingD1MirrorCount,
} from '../app/lib/notesD1Fetch.ts';

describe('5-Risk Hardening: Session Revocation, Pending D1 Mirror Queue, Quota Trigger & Persistent Rate Limit', () => {
  it('immediately rejects deleted shops, inactive staff, and JWTs issued before token_revoked_after', async () => {
    invalidateRevocationCache();
    const revokedAtIso = '2026-12-25T12:00:00.000Z';
    const revokedSec = Math.floor(Date.parse(revokedAtIso) / 1000);

    const mockDb = {
      prepare(sql: string) {
        return {
          async first() {
            if (sql.includes('SELECT 1 AS ok FROM shop_accounts')) return { ok: 1 };
            return null;
          },
          bind(param: string) {
            return {
              async first() {
                if (sql.includes('FROM shop_accounts')) {
                  if (param === 'deleted_shop') return null;
                  if (param === 'revoked_shop') return { shop_slug: 'revoked_shop', token_revoked_after: revokedAtIso };
                  return { shop_slug: param, token_revoked_after: null };
                }
                if (sql.includes('FROM staff_accounts')) {
                  if (param === 'stf-paused') return { id: 'stf-paused', status: 'paused', token_revoked_after: null };
                  if (param === 'stf-active') return { id: 'stf-active', status: 'active', token_revoked_after: revokedAtIso };
                  return null;
                }
                return null;
              },
            };
          },
        };
      },
    };

    const env = { CORE_DB: mockDb };

    // 1. Deleted shop rejected immediately
    const delRes = await checkSessionNotRevoked({ app_role: 'shop_owner', shop_id: 'deleted_shop', iat: revokedSec + 60 }, env);
    assert.equal(delRes.ok, false);

    // 2. Old JWT issued before token_revoked_after rejected
    const oldRes = await checkSessionNotRevoked({ app_role: 'shop_owner', shop_id: 'revoked_shop', iat: revokedSec - 10 }, env);
    assert.equal(oldRes.ok, false);

    // 3. New JWT issued after token_revoked_after allowed
    const freshRes = await checkSessionNotRevoked({ app_role: 'shop_owner', shop_id: 'revoked_shop', iat: revokedSec + 10 }, env);
    assert.equal(freshRes.ok, true);

    // 4. Paused staff rejected immediately
    const pausedStaff = await checkSessionNotRevoked({ app_role: 'staff', shop_id: 'namfon', staff_id: 'stf-paused', iat: revokedSec + 60 }, env);
    assert.equal(pausedStaff.ok, false);

    // 5. Active staff with fresh JWT allowed
    const okStaff = await checkSessionNotRevoked({ app_role: 'staff', shop_id: 'namfon', staff_id: 'stf-active', iat: revokedSec + 60 }, env);
    assert.equal(okStaff.ok, true);
  });

  it('queues failed D1 mirrors in localStorage and replays them cleanly on flushPendingD1Mirrors', async () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;

    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as Record<string, unknown>).window = {};
    (globalThis as Record<string, unknown>).localStorage = mockStorage;

    try {
      assert.equal(getPendingD1MirrorCount(), 0);
      enqueuePendingD1Mirror('https://worker.example/core/rest/orders/mirror', { op: 'upsert', rows: [{ id: 'o1' }] });
      assert.equal(getPendingD1MirrorCount(), 1);

      const sentUrls: string[] = [];
      const mockFetch = (async (input: RequestInfo | URL) => {
        sentUrls.push(String(input));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch;

      const flushed = await flushPendingD1Mirrors('jwt-token-123', mockFetch);
      assert.equal(flushed.flushed, 1);
      assert.equal(flushed.remaining, 0);
      assert.equal(getPendingD1MirrorCount(), 0);
      assert.deepEqual(sentUrls, ['https://worker.example/core/rest/orders/mirror']);
    } finally {
      (globalThis as Record<string, unknown>).window = prevWindow;
      (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
    }
  });

  it('ships database-level PostgreSQL BEFORE INSERT monthly quota trigger migration', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/202612250006_enforce_monthly_order_quota.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(sql.includes('enforce_shop_monthly_order_quota'));
    assert.ok(sql.includes('BEFORE INSERT ON public.orders'));
    assert.ok(sql.includes('ORDER_QUOTA_EXCEEDED'));
  });
});
