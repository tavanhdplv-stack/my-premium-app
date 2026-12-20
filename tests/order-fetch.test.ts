import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { supabase } from '../app/lib/supabase.ts';
import {
  fetchAllOrders,
  fetchAllTransactions,
  fetchAllWallets,
  invalidateOrderFetchCache,
  buildShopScopeOrFilter,
  resetOrderFetchShopScopeSupport,
} from '../app/lib/orderFetch.ts';

type LogEntry = { cols: string; count: boolean; from: number; to: number; orFilter?: string };

function installMock(
  total: number,
  log: LogEntry[],
  delayMs = 5,
  opts: { failOrOnceWith42703?: boolean; tagPrefix?: string } = {}
) {
  let failedOr = false;
  (supabase as any).from = () => {
    const state: any = {};
    const builder: any = {
      select(cols: string, selectOpts?: { count?: string }) {
        state.cols = cols;
        state.count = Boolean(selectOpts?.count);
        return builder;
      },
      order() {
        return builder;
      },
      or(expr: string) {
        state.orFilter = expr;
        return builder;
      },
      range(from: number, to: number) {
        state.from = from;
        state.to = to;
        return builder;
      },
      abortSignal() {
        log.push({ ...state });
        if (opts.failOrOnceWith42703 && state.orFilter && !failedOr) {
          failedOr = true;
          return Promise.resolve({
            data: null,
            error: { code: '42703', message: 'column orders.shop_id does not exist' },
            count: null,
          });
        }
        const prefix = opts.tagPrefix || 'o';
        const rows: any[] = [];
        for (let i = state.from; i <= Math.min(state.to, total - 1); i++) rows.push({ id: `${prefix}${i}`, n: i });
        return new Promise((resolve) =>
          setTimeout(() => resolve({ data: rows, error: null, count: state.count ? total : null }), delayMs)
        );
      },
    };
    return builder;
  };
}

describe('Shared order fetching (coalescing + parallel pages + server shop scope)', () => {
  const originalFrom = (supabase as any).from;
  let log: LogEntry[] = [];

  beforeEach(() => {
    log = [];
    invalidateOrderFetchCache();
    resetOrderFetchShopScopeSupport();
  });
  afterEach(() => {
    (supabase as any).from = originalFrom;
  });

  it('loads every page exactly once without duplicates and triggers count only past page 0', async () => {
    installMock(2500, log);
    const { data, error } = await fetchAllOrders();
    assert.equal(error, null);
    assert.equal(data.length, 2500);
    assert.equal(new Set(data.map((r: any) => r.id)).size, 2500);
    assert.deepEqual(log.map((l) => l.from).sort((a, b) => a - b), [0, 1000, 2000]);
    // Page 0 skips exact count; page 1 requests exact count so remaining pages run in parallel
    assert.equal(log.find((l) => l.from === 0)?.count, false);
    assert.equal(log.find((l) => l.from === 1000)?.count, true);
    assert.equal(log.filter((l) => l.count).length, 1);
  });

  it('skips PostgreSQL exact count completely when rows fit in a single page (< pageSize)', async () => {
    installMock(320, log);
    const { data, error } = await fetchAllOrders();
    assert.equal(error, null);
    assert.equal(data.length, 320);
    assert.equal(log.length, 1);
    assert.equal(log[0].count, false);
  });

  it('shares one network fetch between screens calling at the same time', async () => {
    installMock(1500, log);
    const results = await Promise.all([fetchAllOrders(), fetchAllOrders(), fetchAllOrders()]);
    for (const r of results) assert.equal(r.data.length, 1500);
    assert.equal(log.filter((l) => l.from === 0).length, 1);
    // Each caller gets independent row objects
    (results[0].data[0] as any).n = -1;
    assert.notEqual((results[1].data[0] as any).n, -1);
  });

  it('upgrades to select * when callers request different columns', async () => {
    installMock(10, log);
    await Promise.all([fetchAllOrders({ select: 'id, status' }), fetchAllOrders()]);
    assert.equal(log.length, 1);
    assert.equal(log[0].cols, '*');
  });

  it('never reuses a fetch that started before the call (fresh data after realtime events)', async () => {
    installMock(10, log, 30);
    const first = fetchAllOrders();
    await new Promise((r) => setTimeout(r, 55)); // first request is now in flight
    const second = fetchAllOrders();
    await Promise.all([first, second]);
    assert.equal(log.length, 2);
  });

  it('paginates fetchAllTransactions past the 1,000-row cap and coalesces concurrent callers', async () => {
    installMock(2300, log);
    const [a, b] = await Promise.all([fetchAllTransactions(), fetchAllTransactions()]);
    assert.equal(a.error, null);
    assert.equal(b.error, null);
    assert.equal(a.data.length, 2300);
    assert.equal(b.data.length, 2300);
    assert.equal(new Set(a.data.map((r: any) => r.id)).size, 2300);
    assert.equal(log.filter((l) => l.from === 0).length, 1);
  });

  it('serves short-TTL cached rows without hitting network and isolates cache per shopScope', async () => {
    installMock(15, log, 5, { tagPrefix: 'namfon-' });
    const first = await fetchAllOrders({ cacheTtlMs: 10_000, shopScope: 'namfon' });
    assert.equal(first.data.length, 15);
    assert.equal(log.length, 1);
    assert.ok(log[0].orFilter?.includes('shop_id.eq.namfon'));
    assert.ok(log[0].orFilter?.includes('shop_id.is.null'));

    // Second call for same shop within TTL hits cache with 0 extra network requests and returns cloned rows
    (first.data[0] as any).n = -999;
    const second = await fetchAllOrders({ cacheTtlMs: 10_000, shopScope: 'namfon' });
    assert.equal(second.data.length, 15);
    assert.notEqual((second.data[0] as any).n, -999);
    assert.equal(log.length, 1);

    // Different shopScope NEVER reads namfon's cache and applies its own server-side filter
    installMock(4, log, 5, { tagPrefix: 'shopb-' });
    const shopB = await fetchAllOrders({ cacheTtlMs: 10_000, shopScope: 'shop_beta' });
    assert.equal(shopB.data.length, 4);
    assert.equal(shopB.data[0].id, 'shopb-0');
    assert.equal(log.length, 2);
    assert.ok(log[1].orFilter?.includes('shop_id.eq.shop_beta'));
    assert.ok(log[1].orFilter?.includes('[SHOP:shop_beta]'));

    // Invalidating the orders table forces the next call to hit the network
    invalidateOrderFetchCache('orders');
    const third = await fetchAllOrders({ cacheTtlMs: 10_000, shopScope: 'namfon' });
    assert.equal(third.data.length, 4);
    assert.equal(log.length, 3);
  });

  it('falls back cleanly to unfiltered fetch if a legacy database lacks shop_id column (42703)', async () => {
    installMock(8, log, 5, { failOrOnceWith42703: true });
    const res = await fetchAllOrders({ shopScope: 'shop_legacy' });
    assert.equal(res.error, null);
    assert.equal(res.data.length, 8);
    assert.equal(log.length, 2);
    assert.ok(log[0].orFilter);
    assert.equal(log[1].orFilter, undefined);
  });

  it('rejects unsafe PostgREST filter injection characters in buildShopScopeOrFilter', () => {
    assert.equal(buildShopScopeOrFilter('orders', 'all'), null);
    assert.equal(buildShopScopeOrFilter('orders', 'bad,shop_id.neq.x'), null);
    assert.equal(buildShopScopeOrFilter('unknown_table', 'namfon'), null);
    assert.ok(buildShopScopeOrFilter('stocks', 'shop_99')?.includes('shop_id.eq.shop_99'));
    assert.ok(buildShopScopeOrFilter('wallets', 'shop_99')?.includes('w-comp-shop_99'));
  });

  it('coalesces concurrent fetchAllWallets calls into one request with zero exact count', async () => {
    installMock(5, log);
    const [w1, w2] = await Promise.all([fetchAllWallets(), fetchAllWallets()]);
    assert.equal(w1.data.length, 5);
    assert.equal(w2.data.length, 5);
    assert.equal(log.length, 1);
    assert.equal(log[0].count, false);
  });
});
