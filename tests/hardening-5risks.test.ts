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
import { runWeeklyD1BackupToR2 } from '../cloudflare/r2-upload-worker/src/index.js';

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

  it('ships database-level PostgreSQL BEFORE INSERT monthly quota & plan expiry trigger migrations', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/202612250006_enforce_monthly_order_quota.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    assert.ok(sql.includes('enforce_shop_monthly_order_quota'));
    assert.ok(sql.includes('BEFORE INSERT ON public.orders'));
    assert.ok(sql.includes('ORDER_QUOTA_EXCEEDED'));

    const expSqlPath = path.resolve(process.cwd(), 'supabase/migrations/202612250007_shop_plan_expiry.sql');
    const expSql = fs.readFileSync(expSqlPath, 'utf8');
    assert.ok(expSql.includes('plan_expires_at'));
    assert.ok(expSql.includes('PLAN_EXPIRED'));
  });

  it('encrypts weekly D1 backups with AES-256-GCM before writing to R2 and prunes snapshots beyond 4', async () => {
    const stored = new Map<string, { body: string; uploaded: Date }>();
    // Pre-populate 4 old backups to verify pruning keeps newest 4
    for (let i = 1; i <= 4; i++) {
      stored.set(`_backups/d1-core/backup-2026-11-0${i}-old${i}.enc.json`, {
        body: '{}',
        uploaded: new Date(`2026-11-0${i}T20:00:00Z`),
      });
    }

    const mockEnv = {
      AUTH_JWT_SECRET: 'test-backup-secret-key-32bytes-minimum',
      CORE_DB: {
        prepare(sql: string) {
          return {
            async all() {
              if (sql.includes('FROM shop_accounts')) {
                return { results: [{ shop_slug: 'namfon', shop_name: 'Namfon' }] };
              }
              return { results: [] };
            },
          };
        },
      },
      IMAGES_BUCKET: {
        async put(key: string, value: string) {
          stored.set(key, { body: value, uploaded: new Date() });
        },
        async list() {
          return {
            objects: Array.from(stored.entries()).map(([key, v]) => ({
              key,
              size: v.body.length,
              uploaded: v.uploaded,
            })),
          };
        },
        async delete(keys: string[]) {
          for (const k of keys) stored.delete(k);
        },
      },
    };

    // Refuses plaintext backup when secret is missing
    const noSecretRes = await runWeeklyD1BackupToR2({ ...mockEnv, AUTH_JWT_SECRET: '' });
    assert.equal(noSecretRes.ok, false);

    // Succeeds with encryption and prunes oldest snapshot (5 -> 4)
    const res = await runWeeklyD1BackupToR2(mockEnv, { trigger: 'test' });
    assert.equal(res.ok, true);
    assert.equal(res.totalRows, 1);
    assert.equal(res.pruned, 1);
    assert.equal(stored.size, 4);

    const written = stored.get(res.key);
    assert.ok(written);
    const envelope = JSON.parse(written.body);
    assert.equal(envelope.alg, 'AES-256-GCM');
    assert.ok(typeof envelope.iv === 'string' && envelope.iv.length > 0);
    assert.ok(typeof envelope.ciphertext === 'string' && envelope.ciphertext.length > 0);
    // Ensure raw row content is NOT exposed in plaintext
    assert.equal(written.body.includes('Namfon'), false);
  });
});
