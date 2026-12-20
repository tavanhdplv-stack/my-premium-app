import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_USAGE_CACHE_TTL_MS,
  MAX_R2_USAGE_PAGES,
  readStorageUsageCache,
  writeStorageUsageCache,
  clearStorageUsageCache,
  shouldRefreshStorageOnKey,
} from '../app/lib/storageUsageCache.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
  };
}

describe('StorageUsage 15-minute cache & event filtering (Priority #3)', () => {
  it('returns cached snapshot within TTL and expires cleanly after TTL', () => {
    const mem = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    writeStorageUsageCache(
      'namfon',
      {
        orderCount: 120,
        dbUsedMb: 0.24,
        imgUsedMb: 42.5,
        imgFileCount: 350,
        dbLimitMb: 500,
        imgLimitMb: 10000,
        excessFeeLak: 0,
        isPrimary: true,
        adminPhone: '2055796816',
      },
      t0,
      mem
    );

    const hit = readStorageUsageCache('namfon', t0 + 5 * 60_000, mem);
    assert.ok(hit);
    assert.equal(hit.orderCount, 120);
    assert.equal(hit.imgFileCount, 350);

    // Isolated per shop
    assert.equal(readStorageUsageCache('other_shop', t0 + 1000, mem), null);

    // Expired past TTL
    assert.equal(readStorageUsageCache('namfon', t0 + STORAGE_USAGE_CACHE_TTL_MS + 1, mem), null);

    // Explicit clear works
    clearStorageUsageCache('namfon', mem);
    assert.equal(readStorageUsageCache('namfon', t0 + 1000, mem), null);
  });

  it('filters unrelated cross-tab localStorage keys so R2 scans are never triggered unnecessarily', () => {
    assert.equal(shouldRefreshStorageOnKey('admin_phone_session'), true);
    assert.equal(shouldRefreshStorageOnKey('shopSlug'), true);
    assert.equal(shouldRefreshStorageOnKey('shop_quota_namfon'), true);
    assert.equal(shouldRefreshStorageOnKey(null), true);

    assert.equal(shouldRefreshStorageOnKey('preorder_cached_stats_namfon'), false);
    assert.equal(shouldRefreshStorageOnKey('orderTableTheme'), false);
    assert.equal(shouldRefreshStorageOnKey('app_version'), false);
    assert.ok(MAX_R2_USAGE_PAGES >= 10 && MAX_R2_USAGE_PAGES <= 100);
  });
});
