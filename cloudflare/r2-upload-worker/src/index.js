/**
 * Cloudflare Worker: Hardened R2 image upload/delete + OpenAI proxy (preorder-images).
 * Security controls:
 * - Strict Origin allowlist (CORS + request validation)
 * - HMAC-SHA256 JWT session verification (AUTH_JWT_SECRET / SUPABASE_JWT_SECRET)
 * - Shop-scoped R2 key namespaces (<shop_id>/... & public-slips/<shop_id>/...)
 * - Auth checked before per-IP rate limiting
 * - Pre-buffer Content-Length enforcement + binary magic-byte verification
 */

import { handleAuthSessionRequest } from './authSession.js';
import {
  CORE_REST_TABLES,
  handleCoreTableGet,
  handleCoreTableMirror,
  handlePublicStockCatalogRpc,
  handlePublicShopProfileRpc,
  handlePublicOrderRpc,
  handlePublicOrderMirror,
  handlePublicStorefrontOrderMirror,
} from './coreRest.js';
import { ShopRealtimeRoom, publishShopRealtimeEvent } from './shopRealtimeRoom.js';
import { checkSessionNotRevoked } from './sessionRevocation.js';

export { ShopRealtimeRoom };

const ALLOWED_TYPES = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/png': 'png',
  'image/gif': 'gif',
};

const DEFAULT_PUBLIC_URL = 'https://pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev';
const DEFAULT_ALLOWED_ORIGINS =
  'https://myshop-preorder.web.app,https://myshop-preorder.firebaseapp.com,https://namfon-shop.web.app,https://namfon-shop.firebaseapp.com,https://*.lao-preoder.pages.dev,https://*.lao-preoder-shop.pages.dev';
const ALLOWED_AI_MODELS = new Set(['gpt-4o-mini', 'gpt-4.1-mini']);
const MAX_AI_TOKENS = 2000;
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB (authenticated upload)
const MAX_PUBLIC_BYTES = 5 * 1024 * 1024; // 5 MB (public slip upload)
const MAX_ARCHIVE_BATCH = 100;
const D1_FREE_TIER_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB free tier
const BACKUP_R2_PREFIX = '_backups/d1-core/';
const BACKUP_MAX_SNAPSHOTS = 4;
const BACKUP_CORE_TABLES = [
  'shop_accounts',
  'staff_accounts',
  'public_shop_profiles',
  'storefront_settings',
  'storefront_products',
  'storefront_orders',
  'orders',
  'stocks',
  'notes',
  'wallets',
  'transactions',
  'lao_transport_branches',
];

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function encryptBackupPayload(plaintextJson, secret) {
  const secretBytes = new TextEncoder().encode(`d1-backup-v1:${secret}`);
  const keyHash = await crypto.subtle.digest('SHA-256', secretBytes);
  const cryptoKey = await crypto.subtle.importKey('raw', keyHash, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(plaintextJson);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, plainBytes);
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

/**
 * Exports core D1 tables into an AES-256-GCM encrypted JSON snapshot stored in R2
 * under `_backups/d1-core/backup-YYYY-MM-DD-<rand>.enc.json` and retains the newest 4 snapshots.
 */
export async function runWeeklyD1BackupToR2(env, { trigger = 'cron' } = {}) {
  if (!env?.CORE_DB || !env?.IMAGES_BUCKET) {
    return { ok: false, error: 'Missing CORE_DB or IMAGES_BUCKET binding' };
  }
  const secret = String(env.AUTH_JWT_SECRET || env.SUPABASE_JWT_SECRET || '').trim();
  if (!secret) {
    return { ok: false, error: 'Missing encryption secret for backup' };
  }

  const startedAt = Date.now();
  const createdAt = new Date().toISOString();
  const datePart = createdAt.slice(0, 10);
  const randHex = Array.from(crypto.getRandomValues(new Uint8Array(6)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const tablesData = {};
  const rowCounts = {};
  let totalRows = 0;

  for (const table of BACKUP_CORE_TABLES) {
    try {
      const res = await env.CORE_DB.prepare(`SELECT * FROM ${table}`).all();
      const rows = Array.isArray(res?.results) ? res.results : [];
      tablesData[table] = rows;
      rowCounts[table] = rows.length;
      totalRows += rows.length;
    } catch (err) {
      tablesData[table] = [];
      rowCounts[table] = 0;
      console.warn(JSON.stringify({ event: 'd1_backup_table_skip', table, msg: String(err?.message || err) }));
    }
  }

  const rawPayload = JSON.stringify({
    version: 1,
    database: 'preorder-core',
    createdAt,
    trigger,
    totalRows,
    rowCounts,
    tables: tablesData,
  });

  const encrypted = await encryptBackupPayload(rawPayload, secret);
  const envelope = JSON.stringify({
    v: 1,
    alg: 'AES-256-GCM',
    createdAt,
    trigger,
    tablesCount: BACKUP_CORE_TABLES.length,
    totalRows,
    rowCounts,
    iv: encrypted.iv,
    ciphertext: encrypted.ciphertext,
  });

  const key = `${BACKUP_R2_PREFIX}backup-${datePart}-${randHex}.enc.json`;
  await env.IMAGES_BUCKET.put(key, envelope, {
    httpMetadata: {
      contentType: 'application/octet-stream',
      cacheControl: 'no-store',
    },
    customMetadata: {
      createdAt,
      trigger,
      totalRows: String(totalRows),
      encrypted: 'aes-256-gcm',
    },
  });

  // Retain only the newest BACKUP_MAX_SNAPSHOTS backups
  let pruned = 0;
  try {
    const listed = await env.IMAGES_BUCKET.list({ prefix: BACKUP_R2_PREFIX, limit: 100 });
    const objects = Array.isArray(listed?.objects) ? listed.objects : [];
    const sorted = [...objects].sort((a, b) => {
      const ta = a.uploaded ? new Date(a.uploaded).getTime() : 0;
      const tb = b.uploaded ? new Date(b.uploaded).getTime() : 0;
      return tb - ta || String(b.key || '').localeCompare(String(a.key || ''));
    });
    const staleKeys = sorted.slice(BACKUP_MAX_SNAPSHOTS).map((o) => o.key).filter(Boolean);
    if (staleKeys.length > 0) {
      await env.IMAGES_BUCKET.delete(staleKeys);
      pruned = staleKeys.length;
    }
  } catch (err) {
    console.warn(JSON.stringify({ event: 'd1_backup_prune_warn', msg: String(err?.message || err) }));
  }

  const durationMs = Date.now() - startedAt;
  console.log(
    JSON.stringify({
      event: 'd1_backup_success',
      trigger,
      key,
      totalRows,
      bytes: envelope.length,
      pruned,
      durationMs,
    })
  );

  return {
    ok: true,
    key,
    createdAt,
    trigger,
    tablesCount: BACKUP_CORE_TABLES.length,
    totalRows,
    rowCounts,
    bytes: envelope.length,
    pruned,
    durationMs,
  };
}

const rateLimitStore = new Map();

function checkRateLimit(request, action, maxRequests, windowMs = 60_000) {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const key = `${action}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateLimitStore.size > 2000) {
    for (const [k, timestamps] of rateLimitStore.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) rateLimitStore.delete(k);
      else rateLimitStore.set(k, active);
    }
  }

  const history = (rateLimitStore.get(key) || []).filter((t) => t > cutoff);
  if (history.length >= maxRequests) {
    const oldest = history[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  history.push(now);
  rateLimitStore.set(key, history);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Escalates burst abuse on sensitive endpoints to a persistent D1 lockout (`auth_rate_limits`)
 * so abusive IPs stay blocked across ALL Cloudflare edge isolates (not only the current isolate RAM).
 */
async function checkRateLimitPersistent(request, env, action, maxRequests, windowMs = 60_000, persistLockMs = 300_000) {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  const mem = checkRateLimit(request, action, maxRequests, windowMs);
  if (!env?.CORE_DB || ip === 'unknown') return mem;

  const rateKey = `ip_rl:${action}:${ip}`;
  const now = Date.now();
  if (!mem.allowed) {
    // Persist cross-isolate burst lockout in D1 auth_rate_limits
    try {
      await env.CORE_DB.prepare(
        `INSERT OR REPLACE INTO auth_rate_limits (rate_key, failed_attempts, locked_until, updated_at)
         VALUES (?, ?, ?, ?)`
      )
        .bind(rateKey, maxRequests, now + persistLockMs, new Date(now).toISOString())
        .run();
    } catch {}
    return { allowed: false, retryAfterSec: Math.max(mem.retryAfterSec, Math.ceil(persistLockMs / 1000)) };
  }

  // Only check D1 persistent lockout on the first request of an isolate window or periodically (every 5th req)
  const historyLen = (rateLimitStore.get(`${action}:${ip}`) || []).length;
  if (historyLen === 1 || historyLen % 5 === 0) {
    try {
      const row = await env.CORE_DB.prepare(
        'SELECT locked_until FROM auth_rate_limits WHERE rate_key = ? LIMIT 1'
      )
        .bind(rateKey)
        .first();
      const lockedUntil = Number(row?.locked_until || 0);
      if (lockedUntil > now) {
        return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((lockedUntil - now) / 1000)) };
      }
    } catch {}
  }

  return mem;
}

function base64UrlToUint8Array(b64url) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeJwtPayload(b64url) {
  const bytes = base64UrlToUint8Array(b64url);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function sanitizeShopSlug(raw) {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  return clean && clean.length <= 40 ? clean : null;
}

async function verifySessionJwt(request, env) {
  const secret = env.AUTH_JWT_SECRET || env.SUPABASE_JWT_SECRET || '';
  if (!secret) {
    return { ok: false, status: 503, error: 'Worker session auth not configured' };
  }

  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing session token' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Malformed session token' };
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid session signature' };
    }

    const claims = decodeJwtPayload(parts[1]);
    if (!claims || typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) {
      return { ok: false, status: 401, error: 'Session expired' };
    }
    const shopId = sanitizeShopSlug(claims.shop_id);
    if (!shopId) {
      return { ok: false, status: 403, error: 'Missing shop scope in session' };
    }
    const normalizedClaims = { ...claims, shop_id: shopId };
    const revCheck = await checkSessionNotRevoked(normalizedClaims, env);
    if (!revCheck.ok) {
      return { ok: false, status: revCheck.status || 401, error: revCheck.error || 'Session revoked' };
    }
    return { ok: true, claims: normalizedClaims };
  } catch {
    return { ok: false, status: 401, error: 'Session verification failed' };
  }
}

async function verifyPublicUploadToken(request, env) {
  const secret = env.AUTH_JWT_SECRET || env.SUPABASE_JWT_SECRET || '';
  if (!secret) {
    return { ok: false, status: 503, error: 'Worker public upload auth not configured' };
  }

  const rawToken = (request.headers.get('X-Public-Upload-Token') || '').trim();
  if (!rawToken) {
    return { ok: false, status: 401, error: 'Missing public upload token' };
  }
  const parts = rawToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Malformed public upload token' };
  }

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) {
      return { ok: false, status: 401, error: 'Invalid public upload token signature' };
    }

    const claims = decodeJwtPayload(parts[1]);
    if (
      !claims ||
      claims.purpose !== 'public_upload' ||
      typeof claims.exp !== 'number' ||
      claims.exp * 1000 <= Date.now()
    ) {
      return { ok: false, status: 401, error: 'Public upload token expired or invalid' };
    }
    const shopId = sanitizeShopSlug(claims.shop_id);
    if (!shopId) {
      return { ok: false, status: 403, error: 'Missing shop scope in upload token' };
    }
    const orderId =
      typeof claims.order_id === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(claims.order_id)
        ? claims.order_id.toLowerCase()
        : null;
    return { ok: true, claims: { ...claims, shop_id: shopId, order_id: orderId } };
  } catch {
    return { ok: false, status: 401, error: 'Public upload token verification failed' };
  }
}

function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const ba = enc.encode(String(a || ''));
  const bb = enc.encode(String(b || ''));
  if (ba.length === 0 || ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

/**
 * Dual-mode authentication:
 * 1) Primary: HMAC-SHA256 session JWT via `Authorization: Bearer <token>` (never downgraded if header is present)
 * 2) Transitional fallback: timing-safe `X-Upload-Key` ONLY when `env.UPLOAD_KEY` is still bound on the Worker.
 *    Removing `UPLOAD_KEY` after Supabase Auth JWT cutover enforces 100% strict JWT-only mode automatically.
 */
async function authenticateRequest(request, env) {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const jwtRes = await verifySessionJwt(request, env);
    return jwtRes.ok ? { ...jwtRes, mode: 'jwt' } : jwtRes;
  }

  const configuredUploadKey = typeof env.UPLOAD_KEY === 'string' ? env.UPLOAD_KEY.trim() : '';
  if (configuredUploadKey) {
    const providedKey = (request.headers.get('X-Upload-Key') || '').trim();
    if (providedKey && timingSafeEqualStr(providedKey, configuredUploadKey)) {
      const shopId = sanitizeShopSlug(request.headers.get('X-Shop-Id')) || 'namfon';
      return {
        ok: true,
        mode: 'legacy_key',
        claims: {
          shop_id: shopId,
          app_role: shopId === 'namfon' ? 'primary_admin' : 'shop_owner',
        },
      };
    }
    return { ok: false, status: 401, error: 'Missing or invalid session credentials' };
  }

  return verifySessionJwt(request, env);
}

function detectImageMagicMime(buffer) {
  if (!buffer || buffer.byteLength < 12) return null;
  const b = new Uint8Array(buffer, 0, 12);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61) {
    return 'image/gif';
  }
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return 'image/webp';
  }
  return null;
}

function getAllowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS)
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function isOriginAllowed(origin, allowedList) {
  if (!origin) return false;
  let parsedOrigin;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  for (const pattern of allowedList) {
    if (pattern === origin) return true;
    // Allow project-scoped wildcard like "https://*.myshop-preorder.pages.dev"
    // Require at least 3 hostname labels after "*." (e.g. project.pages.dev) so "*.pages.dev" is never allowed.
    if (pattern.startsWith('https://*.')) {
      const suffixHost = pattern.slice('https://*.'.length).toLowerCase();
      const parts = suffixHost.split('.').filter(Boolean);
      if (parts.length >= 3 && parsedOrigin.protocol === 'https:') {
        const host = parsedOrigin.hostname.toLowerCase();
        if (host === suffixHost || host.endsWith(`.${suffixHost}`)) {
          return true;
        }
      }
    }
  }
  return false;
}

function getCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowedList = getAllowedOrigins(env);
  const isAllowed = isOriginAllowed(origin, allowedList);
  return {
    'Access-Control-Allow-Origin': isAllowed ? origin : (allowedList[0] || ''),
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, Accept, Prefer, Range, X-Client-Info, X-Shop-Id, X-Upload-Key, X-Public-Upload-Token',
    'Access-Control-Expose-Headers': 'Content-Range, X-Core-Backend, X-Auth-Backend',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}

function checkAllowedOrigin(request, env, corsHeaders) {
  const origin = request.headers.get('Origin') || '';
  const allowedList = getAllowedOrigins(env);
  if (allowedList.length > 0 && !isOriginAllowed(origin, allowedList)) {
    return jsonResponse({ ok: false, error: 'Origin not allowed' }, 403, corsHeaders);
  }
  return null;
}

function jsonResponse(body, status, corsHeaders, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
      ...corsHeaders,
      ...extraHeaders,
    },
  });
}

function normalizeR2Key(input, publicBase) {
  if (typeof input !== 'string') return null;
  let k = input.trim();
  if (!k) return null;
  if (publicBase && k.startsWith(publicBase + '/')) {
    k = k.slice(publicBase.length + 1);
  } else if (/^https?:\/\//i.test(k)) {
    try {
      const parsed = new URL(k);
      if (publicBase && parsed.origin !== new URL(publicBase).origin) return null;
      k = parsed.pathname.replace(/^\/+/, '');
    } catch {
      return null;
    }
  }
  try {
    k = decodeURIComponent(k).replace(/^\/+/, '');
  } catch {
    return null;
  }
  if (!k || k.includes('..') || k.length > 300) return null;
  return k;
}

function isKeyOwnedByShop(key, shopId, appRole) {
  if (key.startsWith(`${shopId}/`) || key.startsWith(`public-slips/${shopId}/`)) {
    return true;
  }
  // Legacy unprefixed keys (YYYY/MM/...) are restricted exclusively to primary_admin
  if (appRole === 'primary_admin' && /^\d{4}\/\d{2}\//.test(key)) {
    return true;
  }
  return false;
}

async function readImagePayloadWithLimit(request, maxBytes, corsHeaders) {
  const contentLength = Number(request.headers.get('Content-Length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes + 64 * 1024) {
    return { errorResponse: jsonResponse({ ok: false, error: 'Image too large' }, 413, corsHeaders) };
  }

  const reqContentType = (request.headers.get('Content-Type') || '').toLowerCase();
  let fileBuffer;
  let declaredMime = '';

  if (reqContentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file === 'string') {
      return { errorResponse: jsonResponse({ ok: false, error: 'Missing file field' }, 400, corsHeaders) };
    }
    if (file.size > maxBytes) {
      return { errorResponse: jsonResponse({ ok: false, error: 'Image too large' }, 413, corsHeaders) };
    }
    declaredMime = (file.type || 'image/jpeg').toLowerCase().split(';')[0].trim();
    fileBuffer = await file.arrayBuffer();
  } else {
    declaredMime = reqContentType.split(';')[0].trim() || 'image/jpeg';
    fileBuffer = await request.arrayBuffer();
  }

  if (!fileBuffer || fileBuffer.byteLength === 0) {
    return { errorResponse: jsonResponse({ ok: false, error: 'Empty image payload' }, 400, corsHeaders) };
  }
  if (fileBuffer.byteLength > maxBytes) {
    return { errorResponse: jsonResponse({ ok: false, error: 'Image too large' }, 413, corsHeaders) };
  }

  const magicMime = detectImageMagicMime(fileBuffer);
  if (!magicMime || !ALLOWED_TYPES[magicMime]) {
    return {
      errorResponse: jsonResponse(
        { ok: false, error: `Invalid or unsupported image signature (${declaredMime || 'unknown'})` },
        415,
        corsHeaders
      ),
    };
  }
  return { fileBuffer, magicMime };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = getCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      const authModes = [];
      if (env.AUTH_JWT_SECRET || env.SUPABASE_JWT_SECRET) authModes.push('jwt');
      if (env.UPLOAD_KEY) authModes.push('legacy-key-dual-mode');
      return jsonResponse(
        {
          ok: true,
          service: 'preorder-r2-upload',
          authModes,
          bindings: {
            r2: Boolean(env.IMAGES_BUCKET),
            archiveDb: Boolean(env.ARCHIVE_DB),
            coreDb: Boolean(env.CORE_DB),
            shopRealtime: Boolean(env.SHOP_REALTIME),
          },
          security: ['cors-origin', 'jwt-session-auth', 'shop-key-isolation', 'magic-byte-validation'],
        },
        200,
        corsHeaders
      );
    }

    if (request.method === 'GET' && url.pathname === '/usage') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await authenticateRequest(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }

      const rl = checkRateLimit(request, `usage:${auth.claims.shop_id}`, 30, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const cursorParam = (url.searchParams.get('cursor') || '').trim();
        const listOpts = { limit: 1000 };
        if (cursorParam) listOpts.cursor = cursorParam;
        // Non-primary shops can only inspect their own shop prefix
        if (auth.claims.app_role !== 'primary_admin') {
          listOpts.prefix = `${auth.claims.shop_id}/`;
        }
        const listed = await env.IMAGES_BUCKET.list(listOpts);
        let bytes = 0;
        const objects = Array.isArray(listed?.objects) ? listed.objects : [];
        for (const obj of objects) {
          bytes += Number(obj?.size) || 0;
        }
        const truncated = Boolean(listed?.truncated);
        const nextCursor = truncated && typeof listed?.cursor === 'string' ? listed.cursor : null;
        return jsonResponse(
          { ok: true, bytes, files: objects.length, truncated, nextCursor },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'usage_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Usage lookup failed' }, 500, corsHeaders);
      }
    }

    if (request.method === 'POST' && url.pathname === '/ai/chat') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await authenticateRequest(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }

      const rl = checkRateLimit(request, `ai_chat:${auth.claims.shop_id}`, 20, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      if (!env.OPENAI_API_KEY) {
        return jsonResponse({ ok: false, error: 'AI service not configured' }, 503, corsHeaders);
      }

      try {
        const body = await request.json();
        const rawMessages = Array.isArray(body?.messages) ? body.messages.slice(-30) : [];
        const messages = rawMessages
          .filter(
            (m) =>
              m &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0 &&
              (m.role === 'user' || m.role === 'assistant' || m.role === 'system')
          )
          .map((m, idx) => ({
            role: m.role === 'system' && idx > 0 ? 'user' : m.role,
            content: m.content.slice(0, 8000),
          }));

        if (messages.length === 0) {
          return jsonResponse({ ok: false, error: 'Missing valid messages array' }, 400, corsHeaders);
        }

        const model =
          typeof body?.model === 'string' && ALLOWED_AI_MODELS.has(body.model)
            ? body.model
            : 'gpt-4o-mini';
        const safeMaxTokens =
          typeof body?.max_tokens === 'number' && Number.isFinite(body.max_tokens)
            ? Math.min(MAX_AI_TOKENS, Math.max(1, Math.round(body.max_tokens)))
            : 1000;

        const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${env.OPENAI_API_KEY}`,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: typeof body?.temperature === 'number' ? Math.min(2, Math.max(0, body.temperature)) : 0.7,
            max_tokens: safeMaxTokens,
          }),
          signal: AbortSignal.timeout(25_000),
        });

        const data = await upstream.json();
        if (!upstream.ok) {
          return jsonResponse({ ok: false, error: 'Upstream AI request failed' }, upstream.status >= 500 ? 502 : upstream.status, corsHeaders);
        }

        const reply = data?.choices?.[0]?.message?.content?.trim() || '';
        return jsonResponse({ ok: true, reply }, 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: 'ai_chat_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'AI proxy failed' }, 500, corsHeaders);
      }
    }

    if (request.method === 'POST' && url.pathname === '/delete') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await authenticateRequest(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }

      const rl = checkRateLimit(request, `delete:${auth.claims.shop_id}`, 30, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const body = await request.json();
        const rawList = [];
        if (typeof body?.key === 'string') rawList.push(body.key);
        if (typeof body?.url === 'string') rawList.push(body.url);
        if (Array.isArray(body?.keys)) rawList.push(...body.keys);
        if (Array.isArray(body?.urls)) rawList.push(...body.urls);

        const publicBase = (env.PUBLIC_URL || DEFAULT_PUBLIC_URL).replace(/\/+$/, '');
        const parsedKeys = rawList
          .filter((item) => typeof item === 'string' && item.trim().length > 0)
          .map((item) => normalizeR2Key(item, publicBase));

        if (parsedKeys.some((k) => k === null)) {
          return jsonResponse({ ok: false, error: 'Invalid image key or URL' }, 400, corsHeaders);
        }

        const uniqueKeys = Array.from(new Set(parsedKeys)).slice(0, 50);
        if (uniqueKeys.length === 0) {
          return jsonResponse({ ok: true, deleted: 0 }, 200, corsHeaders);
        }

        const unauthorized = uniqueKeys.filter(
          (k) => !isKeyOwnedByShop(k, auth.claims.shop_id, auth.claims.app_role)
        );
        if (unauthorized.length > 0) {
          return jsonResponse({ ok: false, error: 'Forbidden: key outside shop scope' }, 403, corsHeaders);
        }

        await env.IMAGES_BUCKET.delete(uniqueKeys);
        return jsonResponse({ ok: true, deleted: uniqueKeys.length, keys: uniqueKeys }, 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: 'delete_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Delete failed' }, 500, corsHeaders);
      }
    }

    if (request.method === 'POST' && url.pathname === '/upload') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await authenticateRequest(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }

      const rl = checkRateLimit(request, `upload:${auth.claims.shop_id}`, 60, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const parsed = await readImagePayloadWithLimit(request, MAX_BYTES, corsHeaders);
        if (parsed.errorResponse) return parsed.errorResponse;

        const ext = ALLOWED_TYPES[parsed.magicMime];
        const now = new Date();
        const yyyy = now.getUTCFullYear();
        const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
        const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const key = `${auth.claims.shop_id}/${yyyy}/${mm}/${Date.now()}-${rand}.${ext}`;

        await env.IMAGES_BUCKET.put(key, parsed.fileBuffer, {
          httpMetadata: {
            contentType: parsed.magicMime,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });

        const publicBase = (env.PUBLIC_URL || DEFAULT_PUBLIC_URL).replace(/\/+$/, '');
        return jsonResponse({ ok: true, key, url: `${publicBase}/${key}`, size: parsed.fileBuffer.byteLength }, 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: 'upload_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Upload failed' }, 500, corsHeaders);
      }
    }

    // Scoped public upload for unauthenticated storefront slips & customer order-item photos
    // Protected by signed short-lived X-Public-Upload-Token (minted by auth-session after verifying open order/shop)
    if (request.method === 'POST' && url.pathname === '/upload-public') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const pubAuth = await verifyPublicUploadToken(request, env);
      if (!pubAuth.ok) {
        return jsonResponse({ ok: false, error: pubAuth.error }, pubAuth.status, corsHeaders);
      }

      const ipRl = checkRateLimit(request, 'upload_public_ip', 8, 60_000);
      if (!ipRl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${ipRl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(ipRl.retryAfterSec) }
        );
      }

      const scopeKey = pubAuth.claims.order_id
        ? `upload_public_ord:${pubAuth.claims.order_id}`
        : `upload_public_shop:${pubAuth.claims.shop_id}`;
      const scopeLimit = pubAuth.claims.order_id ? 6 : 20;
      const scopeRl = checkRateLimit(request, scopeKey, scopeLimit, 60_000);
      if (!scopeRl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${scopeRl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(scopeRl.retryAfterSec) }
        );
      }

      const shopId = pubAuth.claims.shop_id;
      try {
        const parsed = await readImagePayloadWithLimit(request, MAX_PUBLIC_BYTES, corsHeaders);
        if (parsed.errorResponse) return parsed.errorResponse;

        const ext = ALLOWED_TYPES[parsed.magicMime];
        const now = new Date();
        const yyyy = now.getUTCFullYear();
        const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
        const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const key = `public-slips/${shopId}/${yyyy}/${mm}/${Date.now()}-${rand}.${ext}`;

        await env.IMAGES_BUCKET.put(key, parsed.fileBuffer, {
          httpMetadata: {
            contentType: parsed.magicMime,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });

        const publicBase = (env.PUBLIC_URL || DEFAULT_PUBLIC_URL).replace(/\/+$/, '');
        return jsonResponse({ ok: true, key, url: `${publicBase}/${key}`, size: parsed.fileBuffer.byteLength }, 200, corsHeaders);
      } catch (err) {
        console.error(JSON.stringify({ event: 'upload_public_error', shop: shopId, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Upload failed' }, 500, corsHeaders);
      }
    }

    // ── Cloudflare D1 Hybrid Archive Endpoints (strict JWT + claims.shop_id isolation) ──
    if (request.method === 'GET' && url.pathname === '/archive/stats') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }
      if (!env.ARCHIVE_DB) {
        return jsonResponse({ ok: false, error: 'Archive database not configured' }, 503, corsHeaders);
      }

      const rl = checkRateLimit(request, `archive_stats:${auth.claims.shop_id}`, 60, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const shopId = auth.claims.shop_id;
        // O(1) 1-row PK lookup from archive_shop_stats (never full-scans archived_orders!)
        const row = await env.ARCHIVE_DB.prepare(
          `SELECT
             total_orders,
             payload_bytes,
             oldest_order_date,
             newest_order_date,
             last_archived_at
           FROM archive_shop_stats
           WHERE shop_id = ?`
        )
          .bind(shopId)
          .first();

        const totalOrders = Number(row?.total_orders || 0);
        const payloadBytes = Number(row?.payload_bytes || 0);
        const estimatedBytes = payloadBytes + totalOrders * 256;

        // Also include live `preorder-core` D1 stats so StorageUsage shows actual Cloudflare D1 usage
        let coreOrderCount = 0;
        let coreDbBytes = 0;
        if (env.CORE_DB) {
          try {
            const isPrimary = auth.claims.app_role === 'primary_admin' && shopId === 'namfon';
            const orderRow =
              shopId === 'namfon'
                ? await env.CORE_DB.prepare(
                    "SELECT COUNT(*) AS cnt FROM orders WHERE shop_id IN ('namfon', '2055796816', '02055796816', '') OR shop_id IS NULL"
                  ).first()
                : await env.CORE_DB.prepare('SELECT COUNT(*) AS cnt FROM orders WHERE shop_id = ?')
                    .bind(shopId)
                    .first();
            coreOrderCount = Number(orderRow?.cnt || 0);
            if (isPrimary) {
              const sizeRow = await env.CORE_DB.prepare(
                'SELECT (SELECT page_count FROM pragma_page_count()) * (SELECT page_size FROM pragma_page_size()) AS db_bytes'
              ).first();
              coreDbBytes = Number(sizeRow?.db_bytes || 0);
            }
            if (!coreDbBytes && coreOrderCount > 0) {
              coreDbBytes = coreOrderCount * 2048;
            }
          } catch {}
        }

        return jsonResponse(
          {
            ok: true,
            shop_id: shopId,
            totalOrders,
            payloadBytes,
            estimatedBytes,
            coreOrderCount,
            coreDbBytes,
            oldestOrderDate: row?.oldest_order_date || null,
            newestOrderDate: row?.newest_order_date || null,
            lastArchivedAt: row?.last_archived_at || null,
            freeTierLimitBytes: D1_FREE_TIER_BYTES,
          },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'archive_stats_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Archive stats lookup failed' }, 500, corsHeaders);
      }
    }

    if (request.method === 'GET' && url.pathname === '/archive/orders') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }
      if (!env.ARCHIVE_DB) {
        return jsonResponse({ ok: false, error: 'Archive database not configured' }, 503, corsHeaders);
      }

      const rl = checkRateLimit(request, `archive_read:${auth.claims.shop_id}`, 60, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const shopId = auth.claims.shop_id;
        const rawQuery = (url.searchParams.get('q') || '').trim().slice(0, 100);
        const parsedLimit = Number(url.searchParams.get('limit'));
        const limit = Number.isFinite(parsedLimit)
          ? Math.min(100, Math.max(1, Math.round(parsedLimit)))
          : 30;
        const parsedOffset = Number(url.searchParams.get('offset'));
        const offset = Number.isFinite(parsedOffset) ? Math.max(0, Math.round(parsedOffset)) : 0;

        let total = 0;
        let rows = [];

        if (rawQuery) {
          const like = `%${rawQuery.toLowerCase()}%`;
          const countRow = await env.ARCHIVE_DB.prepare(
            `SELECT COUNT(*) AS total
             FROM archived_orders
             WHERE shop_id = ?
               AND (
                 LOWER(COALESCE(customer_name, '')) LIKE ?
                 OR LOWER(COALESCE(phone, '')) LIKE ?
                 OR LOWER(COALESCE(customer_phone, '')) LIKE ?
                 OR LOWER(id) LIKE ?
               )`
          )
            .bind(shopId, like, like, like, like)
            .first();
          total = Number(countRow?.total || 0);

          const listRes = await env.ARCHIVE_DB.prepare(
            `SELECT id, shop_id, customer_name, phone, customer_phone, status, order_date,
                    total_sales, total_cost, total_profit, deposit, payload_json, archived_at
             FROM archived_orders
             WHERE shop_id = ?
               AND (
                 LOWER(COALESCE(customer_name, '')) LIKE ?
                 OR LOWER(COALESCE(phone, '')) LIKE ?
                 OR LOWER(COALESCE(customer_phone, '')) LIKE ?
                 OR LOWER(id) LIKE ?
               )
             ORDER BY COALESCE(order_date, archived_at) DESC, archived_at DESC
             LIMIT ? OFFSET ?`
          )
            .bind(shopId, like, like, like, like, limit, offset)
            .all();
          rows = Array.isArray(listRes?.results) ? listRes.results : [];
        } else {
          // O(1) total lookup from archive_shop_stats (avoids COUNT(*) scan on large tables)
          const statsRow = await env.ARCHIVE_DB.prepare(
            `SELECT total_orders AS total FROM archive_shop_stats WHERE shop_id = ?`
          )
            .bind(shopId)
            .first();
          total = Number(statsRow?.total || 0);

          const listRes = await env.ARCHIVE_DB.prepare(
            `SELECT id, shop_id, customer_name, phone, customer_phone, status, order_date,
                    total_sales, total_cost, total_profit, deposit, payload_json, archived_at
             FROM archived_orders
             WHERE shop_id = ?
             ORDER BY order_date DESC, archived_at DESC
             LIMIT ? OFFSET ?`
          )
            .bind(shopId, limit, offset)
            .all();
          rows = Array.isArray(listRes?.results) ? listRes.results : [];
        }

        const orders = rows.map((r) => {
          let payload = null;
          try {
            payload = typeof r.payload_json === 'string' ? JSON.parse(r.payload_json) : null;
          } catch {
            payload = null;
          }
          return {
            ...(payload && typeof payload === 'object' ? payload : {}),
            id: r.id,
            shop_id: r.shop_id,
            customer_name: r.customer_name ?? payload?.customer_name ?? '',
            phone: r.phone ?? payload?.phone ?? '',
            customer_phone: r.customer_phone ?? payload?.customer_phone ?? '',
            status: r.status ?? payload?.status ?? '',
            order_date: r.order_date ?? payload?.order_date ?? '',
            total_sales: Number(r.total_sales ?? payload?.total_sales ?? 0),
            total_cost: Number(r.total_cost ?? payload?.total_cost ?? 0),
            total_profit: Number(r.total_profit ?? payload?.total_profit ?? 0),
            deposit: Number(r.deposit ?? payload?.deposit ?? 0),
            archived_at: r.archived_at,
          };
        });

        return jsonResponse(
          {
            ok: true,
            shop_id: shopId,
            total,
            limit,
            offset,
            hasMore: offset + orders.length < total,
            orders,
          },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'archive_list_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Archive query failed' }, 500, corsHeaders);
      }
    }

    if (request.method === 'POST' && url.pathname === '/archive/orders') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions: shop owner required' }, 403, corsHeaders);
      }
      if (!env.ARCHIVE_DB) {
        return jsonResponse({ ok: false, error: 'Archive database not configured' }, 503, corsHeaders);
      }

      const rl = checkRateLimit(request, `archive_write:${auth.claims.shop_id}`, 40, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const body = await request.json();
        const inputOrders = Array.isArray(body?.orders) ? body.orders : null;
        if (!inputOrders || inputOrders.length === 0) {
          return jsonResponse({ ok: false, error: 'Missing non-empty orders array' }, 400, corsHeaders);
        }
        if (inputOrders.length > MAX_ARCHIVE_BATCH) {
          return jsonResponse(
            { ok: false, error: `Batch exceeds maximum of ${MAX_ARCHIVE_BATCH} orders` },
            400,
            corsHeaders
          );
        }

        const shopId = auth.claims.shop_id;
        const archivedAt = new Date().toISOString();
        const insertSql = `INSERT OR REPLACE INTO archived_orders (
          id, shop_id, customer_name, phone, customer_phone, status, order_date,
          total_sales, total_cost, total_profit, deposit, payload_json, archived_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

        const statements = [];
        const archivedIds = [];
        const preparedRows = [];
        const seenIds = new Set();

        for (const rawOrder of inputOrders) {
          if (!rawOrder || typeof rawOrder !== 'object') {
            return jsonResponse({ ok: false, error: 'Invalid order entry in batch' }, 400, corsHeaders);
          }
          const id = String(rawOrder.id || '').trim();
          if (!id || id.length > 120) {
            return jsonResponse({ ok: false, error: 'Each order must include a valid id' }, 400, corsHeaders);
          }
          if (seenIds.has(id)) continue;
          seenIds.add(id);

          // Force tenant isolation: always overwrite shop_id with JWT claims.shop_id
          const scopedPayload = { ...rawOrder, id, shop_id: shopId };
          const payloadJson = JSON.stringify(scopedPayload);
          if (payloadJson.length > 512 * 1024) {
            return jsonResponse({ ok: false, error: `Order ${id} payload exceeds 512KB limit` }, 413, corsHeaders);
          }

          const toNum = (v) => {
            const n = Number(v);
            return Number.isFinite(n) ? n : 0;
          };

          const orderDate = String(rawOrder.order_date || rawOrder.created_at || '').trim() || null;

          preparedRows.push({ id, payloadLen: payloadJson.length, orderDate });
          statements.push(
            env.ARCHIVE_DB.prepare(insertSql).bind(
              id,
              shopId,
              String(rawOrder.customer_name || '').trim() || null,
              String(rawOrder.phone || '').trim() || null,
              String(rawOrder.customer_phone || '').trim() || null,
              String(rawOrder.status || '').trim() || null,
              orderDate,
              toNum(rawOrder.total_sales ?? rawOrder.price),
              toNum(rawOrder.total_cost),
              toNum(rawOrder.total_profit),
              toNum(rawOrder.deposit),
              payloadJson,
              archivedAt
            )
          );
          archivedIds.push(id);
        }

        // PK-indexed lookup of already-existing IDs in this small batch so archive_shop_stats never double-counts
        const existingLenById = new Map();
        if (archivedIds.length > 0) {
          const placeholders = archivedIds.map(() => '?').join(', ');
          const existingRes = await env.ARCHIVE_DB.prepare(
            `SELECT id, LENGTH(payload_json) AS payload_len
             FROM archived_orders
             WHERE shop_id = ? AND id IN (${placeholders})`
          )
            .bind(shopId, ...archivedIds)
            .all();
          const existingRows = Array.isArray(existingRes?.results) ? existingRes.results : [];
          for (const ex of existingRows) {
            existingLenById.set(String(ex.id), Number(ex.payload_len || 0));
          }
        }

        let deltaOrders = 0;
        let deltaBytes = 0;
        let batchOldestDate = null;
        let batchNewestDate = null;
        for (const row of preparedRows) {
          if (existingLenById.has(row.id)) {
            deltaBytes += row.payloadLen - existingLenById.get(row.id);
          } else {
            deltaOrders += 1;
            deltaBytes += row.payloadLen;
          }
          if (row.orderDate) {
            if (!batchOldestDate || row.orderDate < batchOldestDate) batchOldestDate = row.orderDate;
            if (!batchNewestDate || row.orderDate > batchNewestDate) batchNewestDate = row.orderDate;
          }
        }

        // Atomic O(1) summary update in the same D1 batch
        statements.push(
          env.ARCHIVE_DB.prepare(
            `INSERT INTO archive_shop_stats (
               shop_id, total_orders, payload_bytes, oldest_order_date, newest_order_date, last_archived_at
             ) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(shop_id) DO UPDATE SET
               total_orders = MAX(0, archive_shop_stats.total_orders + excluded.total_orders),
               payload_bytes = MAX(0, archive_shop_stats.payload_bytes + excluded.payload_bytes),
               oldest_order_date = CASE
                 WHEN archive_shop_stats.oldest_order_date IS NULL THEN excluded.oldest_order_date
                 WHEN excluded.oldest_order_date IS NULL THEN archive_shop_stats.oldest_order_date
                 WHEN excluded.oldest_order_date < archive_shop_stats.oldest_order_date THEN excluded.oldest_order_date
                 ELSE archive_shop_stats.oldest_order_date
               END,
               newest_order_date = CASE
                 WHEN archive_shop_stats.newest_order_date IS NULL THEN excluded.newest_order_date
                 WHEN excluded.newest_order_date IS NULL THEN archive_shop_stats.newest_order_date
                 WHEN excluded.newest_order_date > archive_shop_stats.newest_order_date THEN excluded.newest_order_date
                 ELSE archive_shop_stats.newest_order_date
               END,
               last_archived_at = excluded.last_archived_at`
          ).bind(
            shopId,
            Math.max(0, deltaOrders),
            deltaBytes,
            batchOldestDate,
            batchNewestDate,
            archivedAt
          )
        );

        const results = await env.ARCHIVE_DB.batch(statements);
        if (!Array.isArray(results) || results.length !== statements.length) {
          return jsonResponse({ ok: false, error: 'Incomplete D1 batch write' }, 500, corsHeaders);
        }
        for (const r of results) {
          if (r && r.success === false) {
            return jsonResponse({ ok: false, error: 'D1 batch statement failed' }, 500, corsHeaders);
          }
        }

        console.log(
          JSON.stringify({
            event: 'archive_orders_success',
            shop: shopId,
            count: archivedIds.length,
          })
        );

        return jsonResponse(
          {
            ok: true,
            shop_id: shopId,
            archived: archivedIds.length,
            archivedIds,
            archivedAt,
          },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'archive_write_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Archive write failed' }, 500, corsHeaders);
      }
    }

    // ── Phase 5: Cloudflare Durable Objects WebSocket Realtime (per-shop room) ──
    if (request.method === 'GET' && url.pathname === '/realtime/ws') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      if (!env.SHOP_REALTIME) {
        return jsonResponse({ ok: false, error: 'Realtime Durable Object not configured' }, 503, corsHeaders);
      }

      const rl = await checkRateLimitPersistent(request, env, 'realtime_ws_ip', 30, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      // Accept JWT ONLY via:
      // 1) Sec-WebSocket-Protocol: preorder-rt, bearer.<jwt> (never appears in URL/proxy logs)
      // 2) Authorization: Bearer <jwt>
      const rawProtos = (request.headers.get('Sec-WebSocket-Protocol') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const protoBearer = rawProtos.find((p) => p.startsWith('bearer.'));
      const protoToken = protoBearer ? protoBearer.slice('bearer.'.length).trim() : '';
      const selectedProto = rawProtos.includes('preorder-rt') ? 'preorder-rt' : '';

      const authReq = protoToken
        ? new Request(request.url, {
            headers: {
              ...Object.fromEntries(request.headers.entries()),
              Authorization: `Bearer ${protoToken}`,
            },
          })
        : request;
      const auth = await verifySessionJwt(authReq, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return jsonResponse({ ok: false, error: 'Expected WebSocket upgrade' }, 426, corsHeaders);
      }

      const roomId = env.SHOP_REALTIME.idFromName(auth.claims.shop_id);
      const stub = env.SHOP_REALTIME.get(roomId);
      const forwardHeaders = new Headers(request.headers);
      forwardHeaders.set('X-Room-Shop-Id', auth.claims.shop_id);
      forwardHeaders.set('X-Room-Role', auth.claims.app_role || 'shop_owner');
      if (typeof auth.claims.exp === 'number' && Number.isFinite(auth.claims.exp)) {
        forwardHeaders.set('X-Room-Exp', String(auth.claims.exp));
      }
      if (selectedProto) {
        forwardHeaders.set('X-Room-Selected-Protocol', selectedProto);
      }
      return stub.fetch(new Request('https://shop-room.internal/ws', { headers: forwardHeaders }));
    }

    if (request.method === 'POST' && url.pathname === '/realtime/publish') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
        return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
      }
      if (!env.SHOP_REALTIME) {
        return jsonResponse({ ok: false, error: 'Realtime Durable Object not configured' }, 503, corsHeaders);
      }
      const rl = checkRateLimit(request, `rt_pub:${auth.claims.shop_id}`, 120, 60_000);
      if (!rl.allowed) {
        return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400, corsHeaders);
      }
      const allowedTables = new Set([
        'orders', 'notes', 'stocks', 'storefront_orders', 'storefront_products',
        'storefront_settings', 'wallets', 'transactions', 'conversations', 'messages',
      ]);
      const table = String(body?.table || '').trim();
      if (!allowedTables.has(table)) {
        return jsonResponse({ ok: false, error: 'Invalid realtime table' }, 400, corsHeaders);
      }
      const eventType = ['INSERT', 'UPDATE', 'DELETE', 'UPSERT'].includes(String(body?.eventType || '').toUpperCase())
        ? String(body.eventType).toUpperCase()
        : 'UPDATE';
      const result = await publishShopRealtimeEvent(env, auth.claims.shop_id, {
        table,
        eventType,
        recordId: body?.recordId ? String(body.recordId).slice(0, 120) : undefined,
      });
      return jsonResponse({ ok: true, shop_id: auth.claims.shop_id, ...result }, 200, corsHeaders);
    }

    if (request.method === 'GET' && url.pathname === '/realtime/status') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (!env.SHOP_REALTIME) {
        return jsonResponse({ ok: false, error: 'Realtime Durable Object not configured' }, 503, corsHeaders);
      }
      const roomId = env.SHOP_REALTIME.idFromName(auth.claims.shop_id);
      const stub = env.SHOP_REALTIME.get(roomId);
      const roomRes = await stub.fetch('https://shop-room.internal/status');
      const roomData = await roomRes.json().catch(() => ({ ok: false }));
      return jsonResponse({ ok: true, shop_id: auth.claims.shop_id, ...roomData }, 200, corsHeaders);
    }

    // ── Phases 3-4: PostgREST-compatible Core D1 Gateway (/core/rest/:table + /core/rpc/:fn) ──
    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/core/rest/')) {
      const tableName = url.pathname.slice('/core/rest/'.length).replace(/\/+$/, '');
      const schema = CORE_REST_TABLES[tableName];
      if (schema) {
        const originErr = checkAllowedOrigin(request, env, corsHeaders);
        if (originErr) return originErr;

        let claims = null;
        const hasAuth = (request.headers.get('Authorization') || '').startsWith('Bearer ');
        if (!schema.publicRead) {
          const auth = await verifySessionJwt(request, env);
          if (!auth.ok) {
            return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
          }
          if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
            return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
          }
          claims = auth.claims;
        } else if (hasAuth) {
          const auth = await verifySessionJwt(request, env);
          if (auth.ok) claims = auth.claims;
        }
        const rlKey = claims?.shop_id ? `core_read:${claims.shop_id}` : `core_pub_read:${tableName}`;
        const rl = checkRateLimit(request, rlKey, 180, 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
            429,
            corsHeaders,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }
        return handleCoreTableGet(tableName, request, env, corsHeaders, claims);
      }
    }

    if (request.method === 'POST' && url.pathname.startsWith('/core/rest/') && url.pathname.endsWith('/mirror')) {
      const tableName = url.pathname.slice('/core/rest/'.length, -'/mirror'.length).replace(/\/+$/, '');
      if (CORE_REST_TABLES[tableName]) {
        const originErr = checkAllowedOrigin(request, env, corsHeaders);
        if (originErr) return originErr;
        const auth = await verifySessionJwt(request, env);
        if (!auth.ok) {
          return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
        }
        if (!['primary_admin', 'shop_owner', 'staff'].includes(auth.claims.app_role || '')) {
          return jsonResponse({ ok: false, error: 'Insufficient permissions' }, 403, corsHeaders);
        }
        const rl = checkRateLimit(request, `core_mirror:${auth.claims.shop_id}`, 120, 60_000);
        if (!rl.allowed) {
          return jsonResponse(
            { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
            429,
            corsHeaders,
            { 'Retry-After': String(rl.retryAfterSec) }
          );
        }
        return handleCoreTableMirror(tableName, request, env, corsHeaders, auth.claims);
      }
    }

    if (request.method === 'POST' && url.pathname === '/core/rpc/get_public_stock_catalog') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = checkRateLimit(request, 'core_rpc_stock', 120, 60_000);
      if (!rl.allowed) return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders, { 'Retry-After': String(rl.retryAfterSec) });
      return handlePublicStockCatalogRpc(request, env, corsHeaders);
    }

    if (request.method === 'POST' && url.pathname === '/core/rpc/get_public_shop_profile') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = checkRateLimit(request, 'core_rpc_profile', 120, 60_000);
      if (!rl.allowed) return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders, { 'Retry-After': String(rl.retryAfterSec) });
      return handlePublicShopProfileRpc(request, env, corsHeaders);
    }

    if (
      request.method === 'POST' &&
      (url.pathname === '/core/rpc/get_public_order' || url.pathname === '/core/rpc/get_public_order_by_code')
    ) {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = checkRateLimit(request, 'core_rpc_order', 120, 60_000);
      if (!rl.allowed) return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders, { 'Retry-After': String(rl.retryAfterSec) });
      const fnName = url.pathname.slice('/core/rpc/'.length);
      return handlePublicOrderRpc(fnName, request, env, corsHeaders);
    }

    if (request.method === 'POST' && url.pathname === '/core/public/mirror-order') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = await checkRateLimitPersistent(request, env, 'pub_mirror_order', 15, 60_000);
      if (!rl.allowed) return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders, { 'Retry-After': String(rl.retryAfterSec) });
      return handlePublicOrderMirror(request, env, corsHeaders);
    }

    if (request.method === 'POST' && url.pathname === '/core/public/mirror-storefront-order') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = await checkRateLimitPersistent(request, env, 'pub_mirror_sf_order', 5, 60_000);
      if (!rl.allowed) return jsonResponse({ ok: false, error: 'Rate limit exceeded' }, 429, corsHeaders, { 'Retry-After': String(rl.retryAfterSec) });
      return handlePublicStorefrontOrderMirror(request, env, corsHeaders);
    }

    // ── Phase 2: Edge Auth & Shop Invite Session Router (D1 CORE_DB + Dual-Write Mirror) ──
    if (request.method === 'POST' && url.pathname === '/auth-session') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;
      const rl = await checkRateLimitPersistent(request, env, 'auth_session_ip', 60, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }
      const contentLen = Number(request.headers.get('Content-Length') || 0);
      if (Number.isFinite(contentLen) && contentLen > 64 * 1024) {
        return jsonResponse({ ok: false, error: 'Payload too large' }, 413, corsHeaders);
      }
      return handleAuthSessionRequest(request, env, corsHeaders);
    }

    // ── Phase 1: Core D1 Mirror Status (strict primary_admin JWT, O(1) metadata read) ──
    if (request.method === 'GET' && url.pathname === '/core/status') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (auth.claims.app_role !== 'primary_admin') {
        return jsonResponse({ ok: false, error: 'Insufficient permissions: primary admin required' }, 403, corsHeaders);
      }
      if (!env.CORE_DB) {
        return jsonResponse({ ok: false, error: 'Core D1 database not configured' }, 503, corsHeaders);
      }

      const rl = checkRateLimit(request, `core_status:${auth.claims.shop_id}`, 30, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      try {
        const t0 = Date.now();
        const res = await env.CORE_DB.prepare(
          `SELECT table_name, row_count, source_count, parity_ok, last_synced_at, sync_ms
           FROM d1_sync_metadata
           ORDER BY table_name ASC`
        ).all();
        const tables = Array.isArray(res?.results) ? res.results : [];
        const totalRows = tables.reduce((sum, t) => sum + Number(t.row_count || 0), 0);
        const totalSourceRows = tables.reduce((sum, t) => sum + Number(t.source_count || 0), 0);
        const parityTables = tables.filter((t) => Number(t.parity_ok) === 1).length;
        const lastSyncedAt = tables.reduce(
          (latest, t) => (t.last_synced_at && (!latest || t.last_synced_at > latest) ? t.last_synced_at : latest),
          null
        );

        return jsonResponse(
          {
            ok: true,
            phase: 1,
            totalPhases: 7,
            tablesCount: tables.length,
            parityTables,
            allParityOk: tables.length > 0 && parityTables === tables.length,
            totalRows,
            totalSourceRows,
            lastSyncedAt,
            queryMs: Date.now() - t0,
            tables,
          },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'core_status_error', shop: auth.claims.shop_id, msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Core D1 status lookup failed' }, 500, corsHeaders);
      }
    }

    // ── Automated Weekly D1 -> R2 Encrypted Backup Status & Manual Trigger (strict primary_admin) ──
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/core/backup') {
      const originErr = checkAllowedOrigin(request, env, corsHeaders);
      if (originErr) return originErr;

      const auth = await verifySessionJwt(request, env);
      if (!auth.ok) {
        return jsonResponse({ ok: false, error: auth.error }, auth.status, corsHeaders);
      }
      if (auth.claims.app_role !== 'primary_admin') {
        return jsonResponse({ ok: false, error: 'Insufficient permissions: primary admin required' }, 403, corsHeaders);
      }
      if (!env.CORE_DB || !env.IMAGES_BUCKET) {
        return jsonResponse({ ok: false, error: 'Backup bindings not configured' }, 503, corsHeaders);
      }

      const rl = checkRateLimit(request, `core_backup:${auth.claims.shop_id}`, 10, 60_000);
      if (!rl.allowed) {
        return jsonResponse(
          { ok: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s` },
          429,
          corsHeaders,
          { 'Retry-After': String(rl.retryAfterSec) }
        );
      }

      if (request.method === 'POST') {
        const result = await runWeeklyD1BackupToR2(env, { trigger: 'manual_admin' });
        return jsonResponse(result, result.ok ? 200 : 500, corsHeaders);
      }

      try {
        const listed = await env.IMAGES_BUCKET.list({ prefix: BACKUP_R2_PREFIX, limit: 20 });
        const objects = Array.isArray(listed?.objects) ? listed.objects : [];
        const snapshots = [...objects]
          .sort((a, b) => {
            const ta = a.uploaded ? new Date(a.uploaded).getTime() : 0;
            const tb = b.uploaded ? new Date(b.uploaded).getTime() : 0;
            return tb - ta;
          })
          .map((o) => ({
            key: o.key,
            size: Number(o.size || 0),
            uploaded: o.uploaded ? new Date(o.uploaded).toISOString() : null,
            encrypted: o.customMetadata?.encrypted || 'aes-256-gcm',
            totalRows: Number(o.customMetadata?.totalRows || 0) || null,
            trigger: o.customMetadata?.trigger || null,
          }));
        return jsonResponse(
          {
            ok: true,
            schedule: '0 20 * * SUN (Sun 20:00 UTC / Mon 03:00 UTC+7)',
            retentionCount: BACKUP_MAX_SNAPSHOTS,
            snapshots,
          },
          200,
          corsHeaders
        );
      } catch (err) {
        console.error(JSON.stringify({ event: 'core_backup_list_error', msg: String(err?.message || err) }));
        return jsonResponse({ ok: false, error: 'Backup list failed' }, 500, corsHeaders);
      }
    }

    return jsonResponse({ ok: false, error: 'Not found' }, 404, corsHeaders);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      runWeeklyD1BackupToR2(env, { trigger: `cron:${event?.cron || '0 20 * * SUN'}` }).catch((err) => {
        console.error(JSON.stringify({ event: 'd1_backup_cron_error', msg: String(err?.message || err) }));
      })
    );
  },
};
