export const STORAGE_USAGE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_R2_USAGE_PAGES = 30;

export interface StorageUsageSnapshot {
  orderCount: number;
  dbUsedMb: number;
  imgUsedMb: number;
  imgFileCount: number;
  dbLimitMb: number;
  imgLimitMb: number;
  excessFeeLak: number;
  isPrimary: boolean;
  adminPhone: string;
  fetchedAt: number;
}

function cacheKeyForShop(shopSlug: string): string {
  const clean = (shopSlug || 'namfon').trim().toLowerCase() || 'namfon';
  return `storage_usage_cache_v1_${clean}`;
}

export function readStorageUsageCache(
  shopSlug: string,
  nowMs: number = Date.now(),
  storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.sessionStorage : null
): StorageUsageSnapshot | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(cacheKeyForShop(shopSlug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StorageUsageSnapshot;
    if (!parsed || typeof parsed.fetchedAt !== 'number') return null;
    if (nowMs - parsed.fetchedAt > STORAGE_USAGE_CACHE_TTL_MS) return null;
    if (nowMs < parsed.fetchedAt - 60_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeStorageUsageCache(
  shopSlug: string,
  snapshot: Omit<StorageUsageSnapshot, 'fetchedAt'>,
  nowMs: number = Date.now(),
  storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.sessionStorage : null
): void {
  if (!storage) return;
  try {
    const payload: StorageUsageSnapshot = {
      ...snapshot,
      fetchedAt: nowMs,
    };
    storage.setItem(cacheKeyForShop(shopSlug), JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearStorageUsageCache(
  shopSlug?: string,
  storage: Pick<Storage, 'removeItem'> | null = typeof window !== 'undefined' ? window.sessionStorage : null
): void {
  if (!storage || !shopSlug) return;
  try {
    storage.removeItem(cacheKeyForShop(shopSlug));
  } catch {
    // Ignore
  }
}

/**
 * Only refresh StorageUsage on cross-tab `storage` events that actually change the active shop or quota,
 * preventing unrelated localStorage updates from triggering R2 bucket scans.
 */
export function shouldRefreshStorageOnKey(key: string | null): boolean {
  if (key === null) return true;
  return (
    key === 'admin_phone_session' ||
    key === 'shopSlug' ||
    key.startsWith('shop_quota_')
  );
}
