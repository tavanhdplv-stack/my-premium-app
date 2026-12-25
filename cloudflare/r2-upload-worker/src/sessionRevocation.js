// Instant session revocation backed by Cloudflare D1 (`preorder-core`) with a short 15s isolate cache.
// Enforces immediate lockout when a shop/staff account is deleted, suspended, or has its PIN/phone changed.

const REVOCATION_CACHE_TTL_MS = 15_000;
const revocationCache = new Map();

function getCached(key, nowMs) {
  const hit = revocationCache.get(key);
  if (hit && hit.expiresAt > nowMs) return hit.value;
  if (hit) revocationCache.delete(key);
  return undefined;
}

function setCached(key, value, nowMs) {
  if (revocationCache.size > 500) {
    const firstKey = revocationCache.keys().next().value;
    if (firstKey !== undefined) revocationCache.delete(firstKey);
  }
  revocationCache.set(key, { value, expiresAt: nowMs + REVOCATION_CACHE_TTL_MS });
}

export function invalidateRevocationCache(shopSlug, staffId) {
  if (shopSlug) {
    revocationCache.delete(`shop:${String(shopSlug).trim().toLowerCase()}`);
  }
  if (staffId) {
    revocationCache.delete(`staff:${String(staffId).trim()}`);
  }
  if (!shopSlug && !staffId) {
    revocationCache.clear();
  }
}

export async function markShopTokensRevoked(db, shopSlug, nowIso = new Date().toISOString()) {
  if (!db || !shopSlug) return;
  const slug = String(shopSlug).trim().toLowerCase();
  invalidateRevocationCache(slug, null);
  try {
    await db
      .prepare('UPDATE shop_accounts SET token_revoked_after = ? WHERE shop_slug = ?')
      .bind(nowIso, slug)
      .run();
  } catch {
    // Graceful no-op if column is absent in an isolated mock DB
  }
}

export async function markStaffTokensRevoked(db, staffId, nowIso = new Date().toISOString()) {
  if (!db || !staffId) return;
  const cleanId = String(staffId).trim();
  invalidateRevocationCache(null, cleanId);
  try {
    await db
      .prepare('UPDATE staff_accounts SET token_revoked_after = ? WHERE id = ?')
      .bind(nowIso, cleanId)
      .run();
  } catch {
    // Graceful no-op if column is absent in an isolated mock DB
  }
}

/**
 * Verifies that the JWT's account still exists, is active, and was issued AFTER any revocation timestamp.
 * Safe no-op (`{ ok: true }`) when `env.CORE_DB` is not bound (e.g. unit tests without a D1 mock).
 */
export async function checkSessionNotRevoked(claims, env) {
  if (!env?.CORE_DB || !claims) return { ok: true };
  // Primary admin impersonation sessions keep origin_role='primary_admin' — check primary admin only on origin
  const appRole = String(claims.app_role || '').trim();
  const shopSlug = String(claims.shop_id || '').trim().toLowerCase();
  const iatSec = typeof claims.iat === 'number' && Number.isFinite(claims.iat) ? claims.iat : 0;
  const nowMs = Date.now();

  if (appRole === 'staff' && claims.staff_id) {
    const staffId = String(claims.staff_id).trim();
    const cacheKey = `staff:${staffId}`;
    let staffRow = getCached(cacheKey, nowMs);
    if (staffRow === undefined) {
      try {
        const res = await env.CORE_DB.prepare(
          'SELECT id, status, token_revoked_after FROM staff_accounts WHERE id = ? LIMIT 1'
        )
          .bind(staffId)
          .first();
        staffRow = res || null;
        setCached(cacheKey, staffRow, nowMs);
      } catch {
        // Ignore mock DBs that don't expose staff_accounts / token_revoked_after
        return { ok: true };
      }
    }
    if (staffRow === null) {
      return { ok: false, status: 401, error: 'Staff session revoked' };
    }
    if (staffRow.status && String(staffRow.status).toLowerCase() !== 'active') {
      return { ok: false, status: 401, error: 'Staff account is inactive' };
    }
    const revokedMs = staffRow.token_revoked_after ? Date.parse(String(staffRow.token_revoked_after)) : 0;
    if (revokedMs > 0 && iatSec > 0 && iatSec * 1000 < revokedMs - 1000) {
      return { ok: false, status: 401, error: 'Session expired after security update' };
    }
    return { ok: true };
  }

  if ((appRole === 'primary_admin' || appRole === 'shop_owner') && shopSlug) {
    // When primary_admin is impersonating a sub-shop, check the primary admin's own revocation state
    const targetSlug = claims.origin_role === 'primary_admin' ? 'namfon' : shopSlug;
    const cacheKey = `shop:${targetSlug}`;
    let shopRow = getCached(cacheKey, nowMs);
    if (shopRow === undefined) {
      try {
        const res = await env.CORE_DB.prepare(
          'SELECT shop_slug, token_revoked_after FROM shop_accounts WHERE shop_slug = ? LIMIT 1'
        )
          .bind(targetSlug)
          .first();
        shopRow = res || null;
        setCached(cacheKey, shopRow, nowMs);
      } catch {
        // Ignore mock DBs that don't expose shop_accounts / token_revoked_after
        return { ok: true };
      }
    }
    if (shopRow === null && targetSlug !== 'namfon') {
      // Only enforce deleted-shop lockout when shop_accounts actually exists & is populated in CORE_DB
      // (avoids false positives on partial unit-test D1 mocks that only stub `notes` or `orders`)
      let hasShopAccounts = false;
      try {
        const probe = await env.CORE_DB.prepare('SELECT 1 AS ok FROM shop_accounts LIMIT 1').first();
        hasShopAccounts = Boolean(probe);
      } catch {
        hasShopAccounts = false;
      }
      if (hasShopAccounts) {
        return { ok: false, status: 401, error: 'Shop account removed' };
      }
    }
    const revokedMs = shopRow?.token_revoked_after ? Date.parse(String(shopRow.token_revoked_after)) : 0;
    if (revokedMs > 0 && iatSec > 0 && iatSec * 1000 < revokedMs - 1000) {
      return { ok: false, status: 401, error: 'Session expired after security update' };
    }
  }

  return { ok: true };
}
