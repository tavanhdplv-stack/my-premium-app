import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import {
  isOrderEligibleForArchive,
  selectArchivableOrders,
  runTwoPhaseArchive,
  getArchiveWorkerBaseUrl,
  formatArchiveBytes,
  clearArchiveClientCache,
  type ArchivableOrderRecord,
} from '../app/lib/archiveUtils.ts';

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

/** Minimal in-memory D1 mock supporting archived_orders + O(1) archive_shop_stats + batch() */
function createMockD1() {
  type Row = {
    id: string;
    shop_id: string;
    customer_name: string | null;
    phone: string | null;
    customer_phone: string | null;
    status: string | null;
    order_date: string | null;
    total_sales: number;
    total_cost: number;
    total_profit: number;
    deposit: number;
    payload_json: string;
    archived_at: string;
  };
  type StatsRow = {
    shop_id: string;
    total_orders: number;
    payload_bytes: number;
    oldest_order_date: string | null;
    newest_order_date: string | null;
    last_archived_at: string | null;
  };
  const store = new Map<string, Row>();
  const statsStore = new Map<string, StatsRow>();
  const executedQueries: string[] = [];

  function runQuery(sql: string, params: unknown[]) {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    executedQueries.push(normalized);

    if (normalized.startsWith('INSERT OR REPLACE INTO archived_orders')) {
      const [
        id,
        shop_id,
        customer_name,
        phone,
        customer_phone,
        status,
        order_date,
        total_sales,
        total_cost,
        total_profit,
        deposit,
        payload_json,
        archived_at,
      ] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
        number,
        number,
        number,
        string,
        string,
      ];
      store.set(`${shop_id}::${id}`, {
        id,
        shop_id,
        customer_name,
        phone,
        customer_phone,
        status,
        order_date,
        total_sales,
        total_cost,
        total_profit,
        deposit,
        payload_json,
        archived_at,
      });
      return { success: true };
    }

    if (normalized.startsWith('SELECT id, LENGTH(payload_json) AS payload_len FROM archived_orders')) {
      const shopId = String(params[0] || '');
      const idSet = new Set(params.slice(1).map((v) => String(v)));
      const results: Array<{ id: string; payload_len: number }> = [];
      for (const row of store.values()) {
        if (row.shop_id === shopId && idSet.has(row.id)) {
          results.push({ id: row.id, payload_len: row.payload_json.length });
        }
      }
      return { results };
    }

    if (normalized.startsWith('INSERT INTO archive_shop_stats')) {
      const [shop_id, deltaOrders, deltaBytes, oldestDate, newestDate, lastArchivedAt] = params as [
        string,
        number,
        number,
        string | null,
        string | null,
        string | null,
      ];
      const existing = statsStore.get(shop_id);
      if (!existing) {
        statsStore.set(shop_id, {
          shop_id,
          total_orders: Math.max(0, Number(deltaOrders || 0)),
          payload_bytes: Math.max(0, Number(deltaBytes || 0)),
          oldest_order_date: oldestDate || null,
          newest_order_date: newestDate || null,
          last_archived_at: lastArchivedAt || null,
        });
      } else {
        const nextOldest =
          !existing.oldest_order_date
            ? oldestDate
            : !oldestDate
              ? existing.oldest_order_date
              : oldestDate < existing.oldest_order_date
                ? oldestDate
                : existing.oldest_order_date;
        const nextNewest =
          !existing.newest_order_date
            ? newestDate
            : !newestDate
              ? existing.newest_order_date
              : newestDate > existing.newest_order_date
                ? newestDate
                : existing.newest_order_date;
        statsStore.set(shop_id, {
          shop_id,
          total_orders: Math.max(0, existing.total_orders + Number(deltaOrders || 0)),
          payload_bytes: Math.max(0, existing.payload_bytes + Number(deltaBytes || 0)),
          oldest_order_date: nextOldest,
          newest_order_date: nextNewest,
          last_archived_at: lastArchivedAt || existing.last_archived_at,
        });
      }
      return { success: true };
    }

    if (normalized.startsWith('SELECT total_orders, payload_bytes,') && normalized.includes('FROM archive_shop_stats')) {
      const shopId = String(params[0] || '');
      const row = statsStore.get(shopId) || null;
      return { first: row };
    }

    if (normalized.startsWith('SELECT total_orders AS total FROM archive_shop_stats')) {
      const shopId = String(params[0] || '');
      const row = statsStore.get(shopId);
      return { first: row ? { total: row.total_orders } : null };
    }

    if (normalized.startsWith('SELECT COUNT(*) AS total FROM archived_orders')) {
      const shopId = String(params[0] || '');
      const hasLike = normalized.includes('LIKE ?');
      const needle = hasLike ? String(params[1] || '').replace(/^%|%$/g, '').toLowerCase() : '';
      const matching = Array.from(store.values()).filter((r) => {
        if (r.shop_id !== shopId) return false;
        if (!hasLike) return true;
        return (
          (r.customer_name || '').toLowerCase().includes(needle) ||
          (r.phone || '').toLowerCase().includes(needle) ||
          (r.customer_phone || '').toLowerCase().includes(needle) ||
          r.id.toLowerCase().includes(needle)
        );
      });
      return { first: { total: matching.length } };
    }

    if (normalized.startsWith('SELECT id, shop_id,')) {
      const shopId = String(params[0] || '');
      const hasLike = normalized.includes('LIKE ?');
      const needle = hasLike ? String(params[1] || '').replace(/^%|%$/g, '').toLowerCase() : '';
      const limit = Number(params[hasLike ? 5 : 1] || 30);
      const offset = Number(params[hasLike ? 6 : 2] || 0);
      const matching = Array.from(store.values())
        .filter((r) => {
          if (r.shop_id !== shopId) return false;
          if (!hasLike) return true;
          return (
            (r.customer_name || '').toLowerCase().includes(needle) ||
            (r.phone || '').toLowerCase().includes(needle) ||
            (r.customer_phone || '').toLowerCase().includes(needle) ||
            r.id.toLowerCase().includes(needle)
          );
        })
        .sort((a, b) => String(b.order_date || b.archived_at).localeCompare(String(a.order_date || a.archived_at)));
      return { results: matching.slice(offset, offset + limit) };
    }

    throw new Error(`Unsupported mock SQL: ${normalized}`);
  }

  return {
    store,
    statsStore,
    executedQueries,
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          return {
            _sql: sql,
            _params: params,
            async first() {
              return runQuery(sql, params).first ?? null;
            },
            async all() {
              return { results: runQuery(sql, params).results ?? [] };
            },
          };
        },
      };
    },
    async batch(stmts: Array<{ _sql: string; _params: unknown[] }>) {
      return stmts.map((s) => runQuery(s._sql, s._params));
    },
  };
}

describe('Hybrid Storage (Supabase + Cloudflare D1 Archive)', () => {
  const NOW = new Date('2026-12-23T00:00:00.000Z');

  it('selects strictly closed orders older than minAgeDays for the active shop only', () => {
    const orders: ArchivableOrderRecord[] = [
      // Eligible: closed & > 90 days old & belongs to shop_a
      { id: 'ord-1', shop_id: 'shop_a', status: 'ສົ່ງເຄື່ອງແລ້ວ', order_date: '2026-08-01' },
      { id: 'ord-2', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-07-10' },
      { id: 'ord-3', shop_id: 'shop_a', status: 'ຍົກເລີກອໍເດີ', order_date: '2026-09-01' },
      // Ineligible: still active/open even though very old
      { id: 'ord-open', shop_id: 'shop_a', status: 'ເຄື່ອງມາຮອດແລ້ວ', order_date: '2026-01-01' },
      { id: 'ord-new-status', shop_id: 'shop_a', status: 'ຮັບອໍເດີແລ້ວ', order_date: '2026-01-01' },
      // Ineligible: closed but newer than 90 days (only 23 days old)
      { id: 'ord-recent', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-11-30' },
      // Ineligible: belongs to shop_b
      { id: 'ord-shop-b', shop_id: 'shop_b', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-01' },
      // Ineligible: unparseable date
      { id: 'ord-bad-date', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: 'not-a-date' },
    ];

    const selected90 = selectArchivableOrders(orders, {
      shopSlug: 'shop_a',
      minAgeDays: 90,
      now: NOW,
    });
    assert.deepEqual(
      selected90.map((o) => o.id),
      ['ord-2', 'ord-1', 'ord-3']
    );

    // Increasing threshold to 180 days excludes all 3 (only ~113-166 days old)
    const selected180 = selectArchivableOrders(orders, {
      shopSlug: 'shop_a',
      minAgeDays: 180,
      now: NOW,
    });
    assert.equal(selected180.length, 0);

    // Individual check rejects cross-shop order
    assert.equal(
      isOrderEligibleForArchive(orders[6], { shopSlug: 'shop_a', minAgeDays: 60, now: NOW }),
      false
    );
  });

  it('derives worker base URL and formats archive byte sizes cleanly', () => {
    assert.equal(
      getArchiveWorkerBaseUrl('https://preorder-r2-upload.tavanhdplv.workers.dev/upload'),
      'https://preorder-r2-upload.tavanhdplv.workers.dev'
    );
    assert.equal(formatArchiveBytes(512), '512 B');
    assert.equal(formatArchiveBytes(2048), '2.0 KB');
    assert.equal(formatArchiveBytes(3 * 1024 * 1024), '3.00 MB');
  });

  it('Two-Phase Safe Archive NEVER deletes from Supabase if D1 write fails or confirms incomplete IDs', async () => {
    const batch: ArchivableOrderRecord[] = [
      { id: 'o-1', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-01' },
      { id: 'o-2', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-02' },
    ];

    let deleteCalls = 0;
    const failRes = await runTwoPhaseArchive(batch, {
      shopSlug: 'shop_a',
      uploadBatchToD1: async () => ({ ok: false, archived: 0, archivedIds: [], error: 'D1 timeout' }),
      deleteVerifiedFromSupabase: async () => {
        deleteCalls++;
        return { ok: true, deleted: 2 };
      },
    });
    assert.equal(failRes.ok, false);
    assert.equal(deleteCalls, 0, 'Supabase delete MUST NOT run when D1 write fails');

    // Partial confirmation mismatch must also abort before Supabase delete
    const partialRes = await runTwoPhaseArchive(batch, {
      shopSlug: 'shop_a',
      uploadBatchToD1: async () => ({ ok: true, archived: 1, archivedIds: ['o-1'] }),
      deleteVerifiedFromSupabase: async () => {
        deleteCalls++;
        return { ok: true, deleted: 1 };
      },
    });
    assert.equal(partialRes.ok, false);
    assert.equal(deleteCalls, 0, 'Supabase delete MUST NOT run when D1 omits an ID');
    assert.match(partialRes.error || '', /confirmation mismatch/i);
  });

  it('Two-Phase Safe Archive writes to D1 first, then deletes only confirmed shop-scoped IDs from Supabase', async () => {
    const events: string[] = [];
    const orders: ArchivableOrderRecord[] = [
      { id: 'o-1', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-01' },
      { id: 'o-2', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-02' },
      { id: 'o-3', shop_id: 'shop_a', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-03' },
      // Rogue cross-shop order must be silently excluded
      { id: 'o-rogue', shop_id: 'shop_b', status: 'ປິດບິນແລ້ວ', order_date: '2026-01-01' },
    ];

    const res = await runTwoPhaseArchive(orders, {
      shopSlug: 'shop_a',
      batchSize: 2,
      uploadBatchToD1: async (b) => {
        const ids = b.map((x) => x.id);
        events.push(`d1:${ids.join(',')}`);
        return { ok: true, archived: ids.length, archivedIds: ids };
      },
      deleteVerifiedFromSupabase: async (ids, shop) => {
        events.push(`supa:${shop}:${ids.join(',')}`);
        return { ok: true, deleted: ids.length };
      },
    });

    assert.equal(res.ok, true);
    assert.equal(res.archivedCount, 3);
    assert.equal(res.deletedCount, 3);
    assert.deepEqual(events, [
      'd1:o-1,o-2',
      'supa:shop_a:o-1,o-2',
      'd1:o-3',
      'supa:shop_a:o-3',
    ]);
  });

  it('Cloudflare Worker enforces JWT auth, Origin allowlist, and strict shop_id isolation across D1 archive endpoints', async () => {
    const SECRET = 'unit-test-archive-jwt-secret-32chars';
    const ALLOWED_ORIGIN = 'https://lao-preoder.pages.dev';
    const mockDb = createMockD1();
    const env = {
      AUTH_JWT_SECRET: SECRET,
      UPLOAD_KEY: 'legacy-key-must-not-unlock-archive',
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      ARCHIVE_DB: mockDb,
    };

    const shopAJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );
    const shopBJwt = await signTestJwt(
      { shop_id: 'shop_b', app_role: 'shop_owner', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );
    const staffJwt = await signTestJwt(
      { shop_id: 'shop_a', app_role: 'staff', exp: Math.floor(Date.now() / 1000) + 300 },
      SECRET
    );

    // 1. Disallowed origin rejected with 403
    const badOriginRes = await worker.fetch(
      new Request('https://worker.example/archive/stats', {
        method: 'GET',
        headers: { Origin: 'https://evil.example', Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    assert.equal(badOriginRes.status, 403);

    // 2. Legacy X-Upload-Key without JWT MUST be rejected (strict JWT required!)
    const legacyKeyRes = await worker.fetch(
      new Request('https://worker.example/archive/stats', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, 'X-Upload-Key': 'legacy-key-must-not-unlock-archive' },
      }),
      env
    );
    assert.equal(legacyKeyRes.status, 401);

    // 3. Staff cannot write archives (403)
    const staffWriteRes = await worker.fetch(
      new Request('https://worker.example/archive/orders', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          Authorization: `Bearer ${staffJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ orders: [{ id: 'ord-1' }] }),
      }),
      env
    );
    assert.equal(staffWriteRes.status, 403);

    // 4. Shop A archives orders — even if payload tries to spoof shop_id: 'shop_b', Worker forces shop_id = 'shop_a'
    const writeARes = await worker.fetch(
      new Request('https://worker.example/archive/orders', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          Authorization: `Bearer ${shopAJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          orders: [
            {
              id: 'ord-a1',
              shop_id: 'shop_b', // spoof attempt!
              customer_name: 'Nang Somchai',
              phone: '205551111',
              status: 'ປິດບິນແລ້ວ',
              order_date: '2026-06-01',
              total_sales: 150000,
              total_profit: 45000,
            },
          ],
        }),
      }),
      env
    );
    assert.equal(writeARes.status, 200);
    const writeAJson = (await writeARes.json()) as { ok: boolean; shop_id: string; archivedIds: string[] };
    assert.equal(writeAJson.ok, true);
    assert.equal(writeAJson.shop_id, 'shop_a');
    assert.deepEqual(writeAJson.archivedIds, ['ord-a1']);
    assert.ok(mockDb.store.has('shop_a::ord-a1'));
    assert.ok(!mockDb.store.has('shop_b::ord-a1'), 'Shop A must never be able to write into shop_b');

    // 5. Shop B queries /archive/orders and /archive/stats -> sees 0 orders (strict isolation)
    const shopBStatsRes = await worker.fetch(
      new Request('https://worker.example/archive/stats', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopBJwt}` },
      }),
      env
    );
    assert.equal(shopBStatsRes.status, 200);
    const shopBStats = (await shopBStatsRes.json()) as { totalOrders: number };
    assert.equal(shopBStats.totalOrders, 0);

    const shopBListRes = await worker.fetch(
      new Request('https://worker.example/archive/orders?q=Somchai', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopBJwt}` },
      }),
      env
    );
    const shopBList = (await shopBListRes.json()) as { total: number; orders: unknown[] };
    assert.equal(shopBList.total, 0);
    assert.equal(shopBList.orders.length, 0);

    // 6. Shop A searches /archive/orders?q=Somchai -> finds its own archived order cleanly
    const shopAListRes = await worker.fetch(
      new Request('https://worker.example/archive/orders?q=Somchai&limit=10&offset=0', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    assert.equal(shopAListRes.status, 200);
    const shopAList = (await shopAListRes.json()) as {
      ok: boolean;
      total: number;
      orders: Array<{ id: string; shop_id: string; customer_name: string }>;
    };
    assert.equal(shopAList.ok, true);
    assert.equal(shopAList.total, 1);
    assert.equal(shopAList.orders[0].id, 'ord-a1');
    assert.equal(shopAList.orders[0].shop_id, 'shop_a');

    // 7. O(1) archive_shop_stats check + idempotent re-archive (must NOT double-count totalOrders!)
    const beforeReArchiveStatsRes = await worker.fetch(
      new Request('https://worker.example/archive/stats', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    assert.equal(beforeReArchiveStatsRes.status, 200);
    const stats1 = (await beforeReArchiveStatsRes.json()) as {
      totalOrders: number;
      payloadBytes: number;
      oldestOrderDate: string | null;
    };
    assert.equal(stats1.totalOrders, 1);
    assert.ok(stats1.payloadBytes > 0);
    assert.equal(stats1.oldestOrderDate, '2026-06-01');

    // Re-archive the exact same order ID with updated customer_name (longer payload)
    const reWriteRes = await worker.fetch(
      new Request('https://worker.example/archive/orders', {
        method: 'POST',
        headers: {
          Origin: ALLOWED_ORIGIN,
          Authorization: `Bearer ${shopAJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          orders: [
            {
              id: 'ord-a1',
              shop_id: 'shop_a',
              customer_name: 'Nang Somchai Updated Name',
              phone: '205551111',
              status: 'ປິດບິນແລ້ວ',
              order_date: '2026-06-01',
              total_sales: 150000,
              total_profit: 45000,
            },
          ],
        }),
      }),
      env
    );
    assert.equal(reWriteRes.status, 200);

    const afterReArchiveStatsRes = await worker.fetch(
      new Request('https://worker.example/archive/stats', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    const stats2 = (await afterReArchiveStatsRes.json()) as {
      totalOrders: number;
      payloadBytes: number;
    };
    assert.equal(stats2.totalOrders, 1, 'Idempotent re-archive must NEVER double-count totalOrders');
    assert.equal(
      stats2.payloadBytes,
      mockDb.store.get('shop_a::ord-a1')?.payload_json.length,
      'payloadBytes must match exact updated payload length'
    );

    // 8. Unfiltered GET /archive/orders uses O(1) archive_shop_stats (no COUNT(*) scan!)
    const queryCountBefore = mockDb.executedQueries.length;
    const unfilteredListRes = await worker.fetch(
      new Request('https://worker.example/archive/orders?limit=20&offset=0', {
        method: 'GET',
        headers: { Origin: ALLOWED_ORIGIN, Authorization: `Bearer ${shopAJwt}` },
      }),
      env
    );
    assert.equal(unfilteredListRes.status, 200);
    const unfilteredList = (await unfilteredListRes.json()) as { total: number; orders: Array<{ id: string }> };
    assert.equal(unfilteredList.total, 1);
    assert.equal(unfilteredList.orders.length, 1);
    const unfilteredQueries = mockDb.executedQueries.slice(queryCountBefore);
    assert.ok(
      unfilteredQueries.some((q) => q.includes('FROM archive_shop_stats')),
      'Unfiltered /archive/orders must read total from O(1) archive_shop_stats'
    );
    assert.ok(
      !unfilteredQueries.some((q) => q.includes('COUNT(*)')),
      'Unfiltered /archive/orders must NEVER run COUNT(*) table scan'
    );
    assert.ok(
      !mockDb.executedQueries.some((q) => q.includes('SUM(LENGTH(')),
      'Worker must NEVER run full-table SUM(LENGTH(payload_json)) scan'
    );

    // 9. Client cache clear helper executes cleanly without throwing
    clearArchiveClientCache('shop_a');
    clearArchiveClientCache();
  });
});
