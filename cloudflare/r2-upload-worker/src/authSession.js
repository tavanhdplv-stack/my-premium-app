// Cloudflare Worker Phase 2: Native Edge Auth & Invite Router backed by D1 `CORE_DB`
// - High-frequency read/auth/verify/invite-check actions execute directly on Cloudflare D1 (~5-25ms, zero Cold Start).
// - Mutation actions forward authoritatively to Supabase auth-session and immediately mirror changes into D1 `CORE_DB`
//   so both databases stay 100% synchronized throughout incremental Phases 2-6.
// - Self-healing fallback: if a newly created account/invite from a legacy tab is not yet in D1, transparently
//   checks Supabase once and backfills D1 so no user is ever locked out.

import { publishShopRealtimeEvent } from './shopRealtimeRoom.js';

const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;
const PRIMARY_ADMIN_PHONE = '2055796816';
const DEFAULT_SUPABASE_AUTH_URL = 'https://njfswwlqawjugdzrbwcv.supabase.co/functions/v1/auth-session';
const DEMO_SHOP_SLUG = 'demo_shop';
const DEMO_SHOP_PHONE = '2099990000';
const DEMO_SHOP_PIN = '123456';
const DEMO_SHOP_NAME = 'ຮ້ານທົດລອງ (Demo)';
const DEMO_OWNER_NAME = 'Demo Shop';
const DEMO_SHOP_EMAIL = 'demo@preorder.app';

function generateRandomHex(byteLen = 16) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function cleanPhone(raw) {
  let cleaned = String(raw || '').replace(/\D/g, '');
  if (cleaned.startsWith('856')) cleaned = cleaned.slice(3);
  if (cleaned.startsWith('0')) cleaned = cleaned.slice(1);
  if (cleaned.length === 8) cleaned = '20' + cleaned;
  return cleaned;
}

function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function normalizeSecret(raw) {
  return String(raw || '').trim();
}

function isValidInviteTokenFormat(token) {
  const clean = String(token || '').trim();
  return /^[0-9a-zA-Z]{8,24}$/.test(clean) || /^inv_[0-9a-fA-F]{16,64}$/.test(clean);
}

function b64UrlEncode(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64UrlDecode(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualStr(a, b) {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (i < a.length ? a.charCodeAt(i) : 0) ^ (i < b.length ? b.charCodeAt(i) : 0);
  }
  return diff === 0;
}

function getJwtSecret(env) {
  return String(env?.AUTH_JWT_SECRET || env?.SUPABASE_JWT_SECRET || '').trim();
}

async function signJwt(claims, env) {
  const secret = getJwtSecret(env);
  if (!secret) throw new Error('AUTH_JWT_SECRET not configured');
  const now = Math.floor(Date.now() / 1000);
  const header = b64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = b64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        role: 'authenticated',
        aud: 'authenticated',
        iat: now,
        exp: now + SESSION_TTL_SEC,
        ...claims,
      })
    )
  );
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyBearerJwt(request, env) {
  const secret = getJwtSecret(env);
  if (!secret) return null;
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      b64UrlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64UrlDecode(parts[1])));
    if (!claims || typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPinPbkdf2(pin, existingSaltHex) {
  const saltBytes = existingSaltHex
    ? new Uint8Array((existingSaltHex.match(/.{2}/g) || []).map((h) => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

async function verifyStoredPin(pin, storedHash, legacySalts) {
  if (!storedHash) return { valid: false, needsUpgrade: false };
  if (storedHash.startsWith('pbkdf2$')) {
    const [, iterStr, saltHex, expectedHex] = storedHash.split('$');
    const iterations = Number(iterStr) || 100_000;
    const saltBytes = new Uint8Array((saltHex.match(/.{2}/g) || []).map((h) => parseInt(h, 16)));
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(pin),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    const actualHex = Array.from(new Uint8Array(bits))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { valid: timingSafeEqualStr(actualHex, expectedHex || ''), needsUpgrade: false };
  }
  for (const s of legacySalts) {
    const candidate = await sha256Hex(s + pin);
    if (timingSafeEqualStr(candidate, storedHash)) {
      return { valid: true, needsUpgrade: true };
    }
  }
  return { valid: false, needsUpgrade: false };
}

function safeParseJson(val, fallback) {
  if (val && typeof val === 'object') return val;
  if (typeof val !== 'string' || !val.trim()) return fallback;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

function sanitizeOwnerResponse(row) {
  return {
    phone: row.phone,
    email: row.email || '',
    ownerName: row.owner_name || '',
    shopName: row.shop_name,
    shopSlug: row.shop_slug,
    pinHash: '',
    createdAt: row.created_at,
    allowStorefront: row.shop_slug === 'namfon' ? true : Boolean(row.allow_storefront),
    allowChatRoom: row.shop_slug === 'namfon' ? true : Boolean(row.allow_chat_room),
    allowStockCatalog: row.shop_slug === 'namfon' ? true : Boolean(row.allow_stock_catalog),
    dbLimitMb: row.db_limit_mb,
    imgLimitMb: row.img_limit_mb,
    excessFeeLak: Number(row.excess_fee_lak || 0),
    monthlyOrderLimit: row.shop_slug === 'namfon' ? 0 : Math.max(0, Number(row.monthly_order_limit || 0)),
    monthlyPriceLak: row.shop_slug === 'namfon' ? 0 : Math.max(0, Number(row.monthly_price_lak || 0)),
    ...(row.app_role === 'primary_admin' ? { superAdminOriginPhone: PRIMARY_ADMIN_PHONE } : {}),
  };
}

function formatStaffAccountResponse(staff) {
  return {
    phone: staff.phone,
    shopName: staff.shop_name,
    shopSlug: staff.shop_slug,
    pinHash: '',
    createdAt: staff.created_at,
    allowStorefront: false,
    allowChatRoom: false,
    isStaff: true,
    staffId: staff.id,
    staffName: staff.name,
    staffRole: staff.role,
    staffPermissions: safeParseJson(staff.permissions, {}),
  };
}

function formatStaffRosterRow(r) {
  return {
    id: r.id,
    shopSlug: r.shop_slug,
    shopName: r.shop_name,
    name: r.name,
    phone: r.phone,
    pinHash: '',
    role: r.role,
    status: r.status || 'active',
    baseSalary: Number(r.base_salary || 0),
    commissionPerOrder: Number(r.commission_per_order || 0),
    commissionPercent: Number(r.commission_percent || 0),
    bankInfo: r.bank_info || '',
    startDate: r.start_date || '',
    notes: r.notes || '',
    permissions: safeParseJson(r.permissions, {}),
    createdAt: r.created_at,
  };
}

function formatInviteRow(row) {
  const isExpired =
    row.status === 'pending' && row.expires_at && new Date(row.expires_at).getTime() <= Date.now();
  return {
    token: row.token,
    note: row.note || '',
    allowStorefront: Boolean(row.allow_storefront),
    allowChatRoom: Boolean(row.allow_chat_room),
    allowStockCatalog: Boolean(row.allow_stock_catalog),
    dbLimitMb: Number(row.db_limit_mb || 50),
    imgLimitMb: Number(row.img_limit_mb || 100),
    excessFeeLak: Number(row.excess_fee_lak || 0),
    monthlyOrderLimit: Math.max(0, Number(row.monthly_order_limit || 0)),
    monthlyPriceLak: Math.max(0, Number(row.monthly_price_lak || 0)),
    status: isExpired ? 'expired' : row.status,
    expiresAt: row.expires_at,
    usedByEmail: row.used_by_email || '',
    usedByPhone: row.used_by_phone || '',
    usedShopSlug: row.used_shop_slug || '',
    usedAt: row.used_at || null,
    createdAt: row.created_at,
  };
}

function respondJson(data, status, corsHeaders, backendTag = 'cloudflare-d1') {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'X-Auth-Backend': backendTag,
      ...corsHeaders,
    },
  });
}

async function checkD1RateLimit(db, rateKey, reset = false) {
  if (reset) {
    await db.prepare('DELETE FROM auth_rate_limits WHERE rate_key = ?').bind(rateKey).run();
    return { locked: false, retrySec: 0 };
  }
  const row = await db
    .prepare('SELECT failed_attempts, locked_until FROM auth_rate_limits WHERE rate_key = ?')
    .bind(rateKey)
    .first();
  if (row?.locked_until) {
    const until = new Date(row.locked_until).getTime();
    const now = Date.now();
    if (until > now) {
      return { locked: true, retrySec: Math.max(1, Math.ceil((until - now) / 1000)) };
    }
  }
  return { locked: false, retrySec: 0 };
}

async function recordD1FailedAttempt(db, rateKey) {
  const row = await db
    .prepare('SELECT failed_attempts FROM auth_rate_limits WHERE rate_key = ?')
    .bind(rateKey)
    .first();
  const next = Number(row?.failed_attempts || 0) + 1;
  const nowIso = new Date().toISOString();
  if (next >= MAX_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
    await db
      .prepare(
        `INSERT OR REPLACE INTO auth_rate_limits (rate_key, failed_attempts, locked_until, updated_at)
         VALUES (?, 0, ?, ?)`
      )
      .bind(rateKey, lockedUntil, nowIso)
      .run();
    return { locked: true, attemptsLeft: 0, retrySec: Math.ceil(LOCKOUT_MS / 1000) };
  }
  await db
    .prepare(
      `INSERT OR REPLACE INTO auth_rate_limits (rate_key, failed_attempts, locked_until, updated_at)
       VALUES (?, ?, NULL, ?)`
    )
    .bind(rateKey, next, nowIso)
    .run();
  return { locked: false, attemptsLeft: MAX_ATTEMPTS - next, retrySec: 0 };
}

async function forwardToSupabaseAuth(request, env, body) {
  const targetUrl = String(env?.SUPABASE_AUTH_URL || DEFAULT_SUPABASE_AUTH_URL).trim();
  const headers = { 'Content-Type': 'application/json' };
  const authHeader = request.headers.get('Authorization');
  const apiKeyHeader = request.headers.get('apikey');
  const originHeader = request.headers.get('Origin');
  if (authHeader) headers.Authorization = authHeader;
  if (apiKeyHeader) headers.apikey = apiKeyHeader;
  if (originHeader) headers.Origin = originHeader;

  const upstream = await fetch(targetUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  const data = await upstream.json().catch(() => null);
  return { status: upstream.status, ok: upstream.ok, data };
}

async function upsertShopAccountIntoD1(db, acct, pinHash) {
  if (!acct?.phone || !acct?.shopSlug) return;
  const nowIso = new Date().toISOString();
  const existing = await db
    .prepare('SELECT pin_hash, app_role FROM shop_accounts WHERE shop_slug = ? OR phone = ? LIMIT 1')
    .bind(acct.shopSlug, acct.phone)
    .first();
  const resolvedPinHash = pinHash || existing?.pin_hash || '';
  const resolvedRole =
    acct.shopSlug === 'namfon' || acct.phone === PRIMARY_ADMIN_PHONE
      ? 'primary_admin'
      : existing?.app_role || 'shop_owner';

  await db
    .prepare(
      `INSERT OR REPLACE INTO shop_accounts (
         phone, shop_slug, shop_name, pin_hash, app_role,
         allow_storefront, allow_chat_room, db_limit_mb, img_limit_mb, excess_fee_lak,
         created_at, updated_at, email, owner_name, allow_stock_catalog,
         monthly_order_limit, monthly_price_lak
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      acct.phone,
      acct.shopSlug,
      acct.shopName || '',
      resolvedPinHash,
      resolvedRole,
      acct.allowStorefront ? 1 : 0,
      acct.allowChatRoom ? 1 : 0,
      Number(acct.dbLimitMb || 50),
      Number(acct.imgLimitMb || 100),
      Number(acct.excessFeeLak || 0),
      acct.createdAt || nowIso,
      nowIso,
      acct.email || null,
      acct.ownerName || null,
      acct.allowStockCatalog ? 1 : 0,
      Math.max(0, Number(acct.monthlyOrderLimit || 0)),
      Math.max(0, Number(acct.monthlyPriceLak || 0))
    )
    .run();
}

async function upsertInviteIntoD1(db, inv, createdBy) {
  if (!inv?.token) return;
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR REPLACE INTO shop_invites (
         token, note, allow_storefront, allow_chat_room, db_limit_mb, img_limit_mb,
         excess_fee_lak, status, expires_at, created_by, used_by_email, used_by_phone,
         used_shop_slug, used_at, created_at, allow_stock_catalog,
         monthly_order_limit, monthly_price_lak
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      inv.token,
      inv.note || '',
      inv.allowStorefront ? 1 : 0,
      inv.allowChatRoom ? 1 : 0,
      Number(inv.dbLimitMb || 50),
      Number(inv.imgLimitMb || 100),
      Number(inv.excessFeeLak || 0),
      inv.status || 'pending',
      inv.expiresAt || null,
      createdBy || PRIMARY_ADMIN_PHONE,
      inv.usedByEmail || null,
      inv.usedByPhone || null,
      inv.usedShopSlug || null,
      inv.usedAt || null,
      inv.createdAt || nowIso,
      inv.allowStockCatalog ? 1 : 0,
      Math.max(0, Number(inv.monthlyOrderLimit || 0)),
      Math.max(0, Number(inv.monthlyPriceLak || 0))
    )
    .run();
}

/**
 * Mirrors successful Supabase auth-session write results into Cloudflare D1 `CORE_DB`
 * so D1 stays real-time synchronized without requiring any Supabase service key on the Worker.
 */
async function mirrorMutationToD1(db, action, body, resData, claims, env) {
  if (!db || !resData?.ok) return;
  const nowIso = new Date().toISOString();
  try {
    if (action === 'create_shop_invite' && resData.invite) {
      await upsertInviteIntoD1(db, resData.invite, claims?.phone || PRIMARY_ADMIN_PHONE);
      return;
    }
    if (action === 'revoke_shop_invite' && resData.deletedToken) {
      await db.prepare('DELETE FROM shop_invites WHERE token = ?').bind(String(resData.deletedToken)).run();
      return;
    }
    if (action === 'change_pin' && claims?.shop_id && body?.newPin) {
      const hashed = await hashPinPbkdf2(normalizeSecret(body.newPin));
      await db
        .prepare('UPDATE shop_accounts SET pin_hash = ?, updated_at = ? WHERE shop_slug = ?')
        .bind(hashed, nowIso, String(claims.shop_id))
        .run();
      return;
    }
    if (action === 'admin_reset_pin' && body?.phone && body?.newPin) {
      const hashed = await hashPinPbkdf2(normalizeSecret(body.newPin));
      await db
        .prepare('UPDATE shop_accounts SET pin_hash = ?, updated_at = ? WHERE phone = ?')
        .bind(hashed, nowIso, cleanPhone(body.phone))
        .run();
      return;
    }
    if (action === 'change_phone' && claims?.shop_id && resData.account?.phone) {
      const oldPhone = cleanPhone(claims.phone || '');
      const existing = await db
        .prepare('SELECT pin_hash FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(String(claims.shop_id))
        .first();
      if (oldPhone && oldPhone !== resData.account.phone) {
        await db.prepare('DELETE FROM shop_accounts WHERE phone = ?').bind(oldPhone).run();
      }
      await upsertShopAccountIntoD1(db, resData.account, existing?.pin_hash || '');
      return;
    }
    if (action === 'create_shop' && resData.account) {
      const hashed = body?.pin ? await hashPinPbkdf2(normalizeSecret(body.pin)) : '';
      await upsertShopAccountIntoD1(db, resData.account, hashed);
      return;
    }
    if (action === 'complete_shop_registration' && resData.account) {
      const hashed = body?.password ? await hashPinPbkdf2(normalizeSecret(body.password)) : '';
      await upsertShopAccountIntoD1(db, resData.account, hashed);
      if (body?.inviteToken) {
        await db
          .prepare(
            `UPDATE shop_invites
             SET status = 'used', used_by_email = ?, used_by_phone = ?, used_shop_slug = ?, used_at = ?
             WHERE token = ?`
          )
          .bind(
            normalizeEmail(body.email || resData.account.email || ''),
            resData.account.phone || '',
            resData.account.shopSlug || '',
            nowIso,
            String(body.inviteToken).trim()
          )
          .run();
      }
      return;
    }
    if (action === 'reset_password_with_otp' && body?.email && body?.newPassword) {
      const hashed = await hashPinPbkdf2(normalizeSecret(body.newPassword));
      await db
        .prepare('UPDATE shop_accounts SET pin_hash = ?, updated_at = ? WHERE LOWER(email) = ?')
        .bind(hashed, nowIso, normalizeEmail(body.email))
        .run();
      return;
    }
    if (action === 'complete_account_security_upgrade' && resData.account) {
      const existing = await db
        .prepare('SELECT pin_hash FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(String(resData.account.shopSlug || claims?.shop_id || ''))
        .first();
      const hashed = body?.newPassword
        ? await hashPinPbkdf2(normalizeSecret(body.newPassword))
        : existing?.pin_hash || '';
      await upsertShopAccountIntoD1(db, resData.account, hashed);
      if (resData.account.shopName && resData.account.shopSlug) {
        await db
          .prepare('UPDATE public_shop_profiles SET shop_name = ?, updated_at = ? WHERE shop_id = ?')
          .bind(String(resData.account.shopName), nowIso, String(resData.account.shopSlug))
          .run();
      }
      return;
    }
    if (action === 'admin_toggle_flag' && (body?.targetPhone || body?.phone)) {
      const phone = cleanPhone(body.targetPhone || body.phone);
      const updates = [];
      const params = [];
      const profUpdates = [];
      const profParams = [];
      if (typeof body.allowStorefront === 'boolean') {
        updates.push('allow_storefront = ?');
        params.push(body.allowStorefront ? 1 : 0);
        profUpdates.push('allow_storefront = ?');
        profParams.push(body.allowStorefront ? 1 : 0);
      }
      if (typeof body.allowChatRoom === 'boolean') {
        updates.push('allow_chat_room = ?');
        params.push(body.allowChatRoom ? 1 : 0);
      }
      if (typeof body.allowStockCatalog === 'boolean') {
        updates.push('allow_stock_catalog = ?');
        params.push(body.allowStockCatalog ? 1 : 0);
        profUpdates.push('allow_stock_catalog = ?');
        profParams.push(body.allowStockCatalog ? 1 : 0);
      }
      if (updates.length === 0 && body?.flag) {
        const val = body.value ? 1 : 0;
        const col =
          body.flag === 'allow_chat_room'
            ? 'allow_chat_room'
            : body.flag === 'allow_stock_catalog'
              ? 'allow_stock_catalog'
              : 'allow_storefront';
        updates.push(`${col} = ?`);
        params.push(val);
        if (col === 'allow_storefront' || col === 'allow_stock_catalog') {
          profUpdates.push(`${col} = ?`);
          profParams.push(val);
        }
      }
      if (updates.length > 0) {
        await db
          .prepare(`UPDATE shop_accounts SET ${updates.join(', ')}, updated_at = ? WHERE phone = ?`)
          .bind(...params, nowIso, phone)
          .run();
      }
      if (profUpdates.length > 0) {
        const acct = await db.prepare('SELECT shop_slug FROM shop_accounts WHERE phone = ?').bind(phone).first();
        if (acct?.shop_slug) {
          await db
            .prepare(`UPDATE public_shop_profiles SET ${profUpdates.join(', ')}, updated_at = ? WHERE shop_id = ?`)
            .bind(...profParams, nowIso, acct.shop_slug)
            .run();
        }
      }
      return;
    }
    if (action === 'admin_update_quota' && (body?.targetPhone || body?.phone)) {
      const phone = cleanPhone(body.targetPhone || body.phone);
      await db
        .prepare(
          `UPDATE shop_accounts
           SET db_limit_mb = ?, img_limit_mb = ?, excess_fee_lak = ?,
               monthly_order_limit = ?, monthly_price_lak = ?, updated_at = ?
           WHERE phone = ?`
        )
        .bind(
          Math.max(1, Number(body.dbLimitMb) || 50),
          Math.max(1, Number(body.imgLimitMb) || 100),
          Math.max(0, Number(body.excessFeeLak) || 0),
          Math.max(0, Math.round(Number(body.monthlyOrderLimit) || 0)),
          Math.max(0, Number(body.monthlyPriceLak) || 0),
          nowIso,
          phone
        )
        .run();
      return;
    }
    if (action === 'delete_shop' && (body?.targetPhone || body?.phone)) {
      await db.prepare('DELETE FROM shop_accounts WHERE phone = ?').bind(cleanPhone(body.targetPhone || body.phone)).run();
      return;
    }
    if (action === 'setup_or_reset_demo_shop' && resData.account) {
      const demoSlug = 'demo_shop';
      const demoPin = String(resData.credentials?.pin || '123456');
      const hashed = await hashPinPbkdf2(normalizeSecret(demoPin));
      await upsertShopAccountIntoD1(db, resData.account, hashed);

      await db
        .prepare(
          `INSERT OR REPLACE INTO public_shop_profiles (
             shop_id, shop_name, shop_phone, shop_logo, allow_storefront,
             transport_phones, updated_at, allow_stock_catalog
           ) VALUES (?, ?, ?, '', 1, NULL, ?, 1)`
        )
        .bind(demoSlug, resData.account.shopName || 'ຮ້ານທົດລອງ (Demo)', resData.account.phone || '2099990000', nowIso)
        .run();

      await db
        .prepare(
          `INSERT OR REPLACE INTO storefront_settings (
             id, shop_name, shop_phone, shop_notice, bcel_account_name,
             bcel_account_number, bcel_qr_image, flat_shipping_fee, free_shipping_threshold, updated_at
           ) VALUES (?, ?, ?, ?, '', '', '', 0, 0, ?)`
        )
        .bind(
          demoSlug,
          resData.account.shopName || 'ຮ້ານທົດລອງ (Demo)',
          resData.credentials?.displayPhone || '020 9999 0000',
          'ຍິນດີຕ້ອນຮັບສູ່ຮ້ານທົດລອງ (Demo) — ສາມາດທົດລອງສັ່ງຊື້ໄດ້ເລີຍ!',
          nowIso
        )
        .run();

      // Wipe ONLY demo_shop operational rows in D1
      for (const tbl of ['orders', 'storefront_orders', 'stocks', 'wallets', 'transactions', 'notes']) {
        await db.prepare(`DELETE FROM ${tbl} WHERE shop_id = ?`).bind(demoSlug).run();
      }
      await db.prepare('DELETE FROM notes WHERE title = ?').bind(`___SYSTEM_SETTINGS_${demoSlug}___`).run();

      const seededWallets = Array.isArray(resData.seeded?.wallets) ? resData.seeded.wallets : [];
      for (const w of seededWallets) {
        await db
          .prepare(
            `INSERT OR REPLACE INTO wallets (id, shop_id, name, type, share_percent, created_at)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .bind(w.id, demoSlug, w.name || '', w.type || 'company', Number(w.share_percent || 100), w.created_at || nowIso)
          .run();
      }

      const seededStocks = Array.isArray(resData.seeded?.stocks) ? resData.seeded.stocks : [];
      for (const st of seededStocks) {
        await db
          .prepare(
            `INSERT OR REPLACE INTO stocks (id, shop_id, item_name, quantity, cost_price, selling_price, image_url, notes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            st.id,
            demoSlug,
            st.item_name || '',
            Number(st.quantity || 0),
            Number(st.cost_price || 0),
            Number(st.selling_price || 0),
            st.image_url || '',
            st.notes || '',
            st.created_at || nowIso
          )
          .run();
      }

      const seededOrders = Array.isArray(resData.seeded?.orders) ? resData.seeded.orders : [];
      for (const o of seededOrders) {
        await db
          .prepare(
            `INSERT OR REPLACE INTO orders (
               id, shop_id, customer_name, customer_phone, price, payment_method, status,
               order_date, items, total_cost, total_profit, image_url, notes, created_at,
               phone, transport, village, district, province, wallet, deposit, shipping_fee,
               expenses, total_expenses, is_pre_order, ordered_by, updated_at, product_name,
               size, total_sales, status_updated_at, public_token
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            o.id,
            demoSlug,
            o.customer_name || '',
            o.customer_phone || '',
            Number(o.price || 0),
            o.payment_method || 'ປາຍທາງ (COD)',
            o.status || 'ຮັບອໍເດີແລ້ວ',
            o.order_date || '',
            JSON.stringify(Array.isArray(o.items) ? o.items : []),
            Number(o.total_cost || 0),
            Number(o.total_profit || 0),
            o.image_url || '',
            o.notes || '',
            o.created_at || nowIso,
            o.phone || '',
            o.transport || '',
            o.village || '',
            o.district || '',
            o.province || '',
            o.wallet || '',
            Number(o.deposit || 0),
            Number(o.shipping_fee || 0),
            JSON.stringify(Array.isArray(o.expenses) ? o.expenses : []),
            Number(o.total_expenses || 0),
            o.is_pre_order ? 1 : 0,
            o.ordered_by || '',
            o.updated_at || nowIso,
            o.product_name || '',
            o.size || '',
            Number(o.total_sales || 0),
            o.status_updated_at || nowIso,
            o.public_token || ''
          )
          .run();
      }

      if (env) {
        await Promise.allSettled([
          publishShopRealtimeEvent(env, demoSlug, { table: 'orders', eventType: 'UPSERT' }),
          publishShopRealtimeEvent(env, demoSlug, { table: 'stocks', eventType: 'UPSERT' }),
          publishShopRealtimeEvent(env, demoSlug, { table: 'wallets', eventType: 'UPSERT' }),
        ]);
      }
      return;
    }
    if (action === 'staff_save' && resData.staff) {
      const s = resData.staff;
      const existing = await db.prepare('SELECT pin_hash FROM staff_accounts WHERE id = ?').bind(s.id).first();
      const hashed = body?.pin ? await hashPinPbkdf2(normalizeSecret(body.pin)) : existing?.pin_hash || '';
      await db
        .prepare(
          `INSERT OR REPLACE INTO staff_accounts (
             id, shop_slug, shop_name, name, phone, pin_hash, role, status,
             base_salary, commission_per_order, commission_percent, bank_info,
             start_date, notes, permissions, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          s.id,
          s.shopSlug || claims?.shop_id || '',
          s.shopName || '',
          s.name || '',
          s.phone || '',
          hashed,
          s.role || 'staff',
          s.status || 'active',
          Number(s.baseSalary || 0),
          Number(s.commissionPerOrder || 0),
          Number(s.commissionPercent || 0),
          s.bankInfo || '',
          s.startDate || '',
          s.notes || '',
          JSON.stringify(s.permissions || {}),
          s.createdAt || nowIso,
          nowIso
        )
        .run();
      return;
    }
    if (action === 'staff_toggle' && body?.staffId && claims?.shop_id) {
      await db
        .prepare('UPDATE staff_accounts SET status = ?, updated_at = ? WHERE id = ? AND shop_slug = ?')
        .bind(body.status === 'paused' ? 'paused' : 'active', nowIso, String(body.staffId), String(claims.shop_id))
        .run();
      return;
    }
    if (action === 'staff_reset_pin' && body?.staffId && body?.newPin && claims?.shop_id) {
      const hashed = await hashPinPbkdf2(normalizeSecret(body.newPin));
      await db
        .prepare('UPDATE staff_accounts SET pin_hash = ?, updated_at = ? WHERE id = ? AND shop_slug = ?')
        .bind(hashed, nowIso, String(body.staffId), String(claims.shop_id))
        .run();
      return;
    }
    if (action === 'staff_delete' && body?.staffId && claims?.shop_id) {
      await db
        .prepare('DELETE FROM staff_accounts WHERE id = ? AND shop_slug = ?')
        .bind(String(body.staffId), String(claims.shop_id))
        .run();
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'auth_d1_mirror_warn', action, msg: String(err?.message || err) }));
  }
}

export async function handleAuthSessionRequest(request, env, corsHeaders) {
  if (!env.CORE_DB || !getJwtSecret(env)) {
    return respondJson({ ok: false, error: 'Cloudflare auth service not configured' }, 503, corsHeaders);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return respondJson({ ok: false, error: 'Invalid JSON body' }, 400, corsHeaders);
  }

  const action = String(body?.action || '').trim();
  const db = env.CORE_DB;

  try {
    // ── 1. Native D1 Login (Owner Phone/Email + Staff Phone) ─────────────────
    if (action === 'login_admin') {
      const rawIdentifier = String(body?.identifier ?? body?.phone ?? '').trim();
      const isEmailLogin = rawIdentifier.includes('@');
      const emailLookup = isEmailLogin ? normalizeEmail(rawIdentifier) : '';
      const phone = isEmailLogin ? '' : cleanPhone(rawIdentifier);
      const secret = normalizeSecret(String(body?.password ?? body?.pin ?? ''));

      if (
        (isEmailLogin && !isValidEmail(emailLookup)) ||
        (!isEmailLogin && phone.length < 8) ||
        secret.length < 4 ||
        secret.length > 64
      ) {
        return respondJson({ ok: false, error: 'ກະລຸນາໃສ່ເບີໂທ ຫຼື ອີເມວ ແລະ ລະຫັດຜ່ານໃຫ້ຖືກຕ້ອງ' }, 400, corsHeaders);
      }

      const expectedShopSlug = String(body?.expectedShopSlug || '').trim().toLowerCase();
      const rateKey = isEmailLogin ? `admin_email:${emailLookup}` : `admin:${phone}`;
      const rl = await checkD1RateLimit(db, rateKey);
      if (rl.locked) {
        return respondJson(
          { ok: false, error: `ໃສ່ລະຫັດຜິດເກີນກຳນົດ ກະລຸນາລໍຖ້າ ${rl.retrySec} ວິນາທີ` },
          429,
          corsHeaders
        );
      }

      const owner = isEmailLogin
        ? await db.prepare('SELECT * FROM shop_accounts WHERE LOWER(email) = ? LIMIT 1').bind(emailLookup).first()
        : await db.prepare('SELECT * FROM shop_accounts WHERE phone = ? LIMIT 1').bind(phone).first();

      if (owner) {
        if (expectedShopSlug && String(owner.shop_slug || '').toLowerCase() !== expectedShopSlug) {
          return respondJson({ ok: false, error: 'ເບີໂທ ຫຼື ອີເມວນີ້ບໍ່ກົງກັບຮ້ານຄ້າຂອງລິ້ງນີ້' }, 403, corsHeaders);
        }
        const res = await verifyStoredPin(secret, owner.pin_hash || '', [
          `preorder_salt_${owner.phone}_`,
          'preorder_salt_',
        ]);
        if (res.valid) {
          await checkD1RateLimit(db, rateKey, true);
          if (res.needsUpgrade) {
            const upgraded = await hashPinPbkdf2(secret);
            await db
              .prepare('UPDATE shop_accounts SET pin_hash = ?, updated_at = ? WHERE phone = ?')
              .bind(upgraded, new Date().toISOString(), owner.phone)
              .run();
          }
          const appRole =
            owner.phone === PRIMARY_ADMIN_PHONE || owner.shop_slug === 'namfon' ? 'primary_admin' : 'shop_owner';
          const token = await signJwt(
            {
              sub: owner.phone,
              app_role: appRole,
              shop_id: owner.shop_slug,
              phone: owner.phone,
            },
            env
          );
          return respondJson(
            { ok: true, token, account: sanitizeOwnerResponse({ ...owner, app_role: appRole }) },
            200,
            corsHeaders,
            'cloudflare-d1'
          );
        }

        // Self-healing check: if user reset PIN on a legacy Supabase tab, verify once against Supabase and backfill D1
        if (env.SUPABASE_AUTH_URL && request.headers.get('apikey')) {
          const fallback = await forwardToSupabaseAuth(request, env, body).catch(() => null);
          if (fallback?.ok && fallback.data?.ok && fallback.data?.account) {
            await checkD1RateLimit(db, rateKey, true);
            const hashed = await hashPinPbkdf2(secret);
            await upsertShopAccountIntoD1(db, fallback.data.account, hashed);
            return respondJson(fallback.data, 200, corsHeaders, 'cloudflare-self-heal');
          }
        }

        const fail = await recordD1FailedAttempt(db, rateKey);
        return respondJson(
          {
            ok: false,
            error: fail.locked
              ? `ໃສ່ລະຫັດຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
              : `ລະຫັດຜ່ານ ຫຼື PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
          },
          fail.locked ? 429 : 401,
          corsHeaders
        );
      }

      // Staff phone login
      if (!isEmailLogin) {
        const staff = await db.prepare('SELECT * FROM staff_accounts WHERE phone = ? LIMIT 1').bind(phone).first();
        if (staff) {
          if (expectedShopSlug && String(staff.shop_slug || '').toLowerCase() !== expectedShopSlug) {
            return respondJson({ ok: false, error: 'ເບີໂທນີ້ບໍ່ກົງກັບຮ້ານຄ້າຂອງລິ້ງນີ້' }, 403, corsHeaders);
          }
          if (staff.status === 'paused') {
            return respondJson(
              { ok: false, error: 'ບັນຊີພະນັກງານນີ້ຖືກລະງັບຊົ່ວຄາວ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ' },
              403,
              corsHeaders
            );
          }
          const res = await verifyStoredPin(secret, staff.pin_hash || '', [
            `staff_salt_${phone}_`,
            `preorder_salt_${phone}_`,
            'preorder_salt_',
          ]);
          if (res.valid) {
            await checkD1RateLimit(db, rateKey, true);
            if (res.needsUpgrade) {
              const upgraded = await hashPinPbkdf2(secret);
              await db
                .prepare('UPDATE staff_accounts SET pin_hash = ?, updated_at = ? WHERE id = ?')
                .bind(upgraded, new Date().toISOString(), staff.id)
                .run();
            }
            const token = await signJwt(
              {
                sub: staff.id,
                app_role: 'staff',
                shop_id: staff.shop_slug,
                phone: staff.phone,
                staff_id: staff.id,
              },
              env
            );
            return respondJson(
              { ok: true, token, account: formatStaffAccountResponse(staff) },
              200,
              corsHeaders,
              'cloudflare-d1'
            );
          }

          const fail = await recordD1FailedAttempt(db, rateKey);
          return respondJson(
            {
              ok: false,
              error: fail.locked
                ? `ໃສ່ລະຫັດຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
                : `ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
            },
            fail.locked ? 429 : 401,
            corsHeaders
          );
        }
      }

      // Self-healing fallback if brand-new account was registered directly on Supabase
      if (env.SUPABASE_AUTH_URL && request.headers.get('apikey')) {
        const fallback = await forwardToSupabaseAuth(request, env, body).catch(() => null);
        if (fallback?.ok && fallback.data?.ok && fallback.data?.account) {
          await checkD1RateLimit(db, rateKey, true);
          const hashed = await hashPinPbkdf2(secret);
          if (!fallback.data.account.isStaff) {
            await upsertShopAccountIntoD1(db, fallback.data.account, hashed);
          }
          return respondJson(fallback.data, 200, corsHeaders, 'cloudflare-self-heal');
        }
      }

      await recordD1FailedAttempt(db, rateKey);
      return respondJson(
        {
          ok: false,
          error: isEmailLogin
            ? 'ບໍ່ພົບອີເມວນີ້ໃນລະບົບ ກະລຸນາກວດສອບອີກຄັ້ງ'
            : 'ບໍ່ພົບເບີໂທລະສັບນີ້ໃນລະບົບ ກະລຸນາຕິດຕໍ່ແອັດມິນ',
        },
        401,
        corsHeaders
      );
    }

    // ── 2. Native D1 Verify Existing Session (runs on every page load) ───────
    if (action === 'verify_session') {
      const claims = await verifyBearerJwt(request, env);
      if (!claims) return respondJson({ ok: false, error: 'Invalid session' }, 401, corsHeaders);

      if (claims.app_role === 'staff') {
        const staff = await db
          .prepare('SELECT * FROM staff_accounts WHERE id = ? LIMIT 1')
          .bind(String(claims.staff_id || ''))
          .first();
        if (staff) {
          if (staff.status === 'paused') return respondJson({ ok: false, error: 'Staff disabled' }, 403, corsHeaders);
          return respondJson({ ok: true, account: formatStaffAccountResponse(staff) }, 200, corsHeaders);
        }
      } else {
        const owner = await db
          .prepare('SELECT * FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
          .bind(String(claims.shop_id || ''))
          .first();
        if (owner) {
          const isOrigPrimary = claims.origin_role === 'primary_admin' || claims.app_role === 'primary_admin';
          return respondJson(
            {
              ok: true,
              account: {
                ...sanitizeOwnerResponse({ ...owner, app_role: claims.app_role }),
                ...(isOrigPrimary ? { superAdminOriginPhone: PRIMARY_ADMIN_PHONE } : {}),
              },
            },
            200,
            corsHeaders
          );
        }
      }

      // Self-healing fallback if not yet mirrored into D1
      if (env.SUPABASE_AUTH_URL && request.headers.get('apikey')) {
        const fallback = await forwardToSupabaseAuth(request, env, body).catch(() => null);
        if (fallback?.data) {
          if (fallback.ok && fallback.data.ok && fallback.data.account && !fallback.data.account.isStaff) {
            await upsertShopAccountIntoD1(db, fallback.data.account, '');
          }
          return respondJson(fallback.data, fallback.status, corsHeaders, 'cloudflare-self-heal');
        }
      }
      return respondJson({ ok: false, error: 'Account not found' }, 404, corsHeaders);
    }

    // ── 3. Native D1 Shop Invite Validation (/r/<code>) ──────────────────────
    if (action === 'check_shop_invite') {
      const inviteToken = String(body?.inviteToken || '').trim();
      if (!isValidInviteTokenFormat(inviteToken)) {
        return respondJson({ ok: false, error: 'ລິ້ງສະໝັກບໍ່ຖືກຕ້ອງ' }, 404, corsHeaders);
      }

      let invite = await db
        .prepare('SELECT * FROM shop_invites WHERE token = ? LIMIT 1')
        .bind(inviteToken)
        .first();

      if (!invite && env.SUPABASE_AUTH_URL && request.headers.get('apikey')) {
        const fallback = await forwardToSupabaseAuth(request, env, body).catch(() => null);
        if (fallback?.data) {
          return respondJson(fallback.data, fallback.status, corsHeaders, 'cloudflare-self-heal');
        }
      }
      if (!invite) {
        return respondJson(
          { ok: false, error: 'ບໍ່ພົບລິ້ງເຊີນນີ້ໃນລະບົບ ກະລຸນາຂໍລິ້ງໃໝ່ຈາກແອັດມິນ' },
          404,
          corsHeaders
        );
      }

      if (invite.status === 'used') {
        const usedSlug = String(invite.used_shop_slug || '').trim().toLowerCase();
        if (usedSlug) {
          const linkedShop = await db
            .prepare('SELECT shop_slug, shop_name FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
            .bind(usedSlug)
            .first();
          if (linkedShop) {
            return respondJson(
              {
                ok: true,
                state: 'used_active',
                shopSlug: linkedShop.shop_slug,
                shopName: linkedShop.shop_name,
              },
              200,
              corsHeaders
            );
          }
        }
        return respondJson(
          {
            ok: false,
            code: 'INVITE_SHOP_DELETED',
            error: 'ບັນຊີຮ້ານຄ້າຂອງລິ້ງນີ້ຖືກລຶບອອກຈາກລະບົບແລ້ວ ບໍ່ສາມາດໃຊ້ງານໄດ້',
          },
          410,
          corsHeaders
        );
      }
      if (invite.status === 'revoked') {
        return respondJson({ ok: false, error: 'ລິ້ງສະໝັກນີ້ຖືກຍົກເລີກໂດຍແອັດມິນແລ້ວ' }, 410, corsHeaders);
      }
      if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
        return respondJson({ ok: false, error: 'ລິ້ງສະໝັກນີ້ໝົດອາຍຸແລ້ວ ກະລຸນາຂໍລິ້ງໃໝ່ຈາກແອັດມິນ' }, 410, corsHeaders);
      }
      return respondJson(
        {
          ok: true,
          invite: {
            note: invite.note || '',
            allowStorefront: Boolean(invite.allow_storefront),
            dbLimitMb: Number(invite.db_limit_mb || 50),
            imgLimitMb: Number(invite.img_limit_mb || 100),
            expiresAt: invite.expires_at,
          },
        },
        200,
        corsHeaders
      );
    }

    // ── 4. Native D1 Shop Quota & Public Feature Flag Checks ─────────────────
    if (action === 'get_shop_quota') {
      const claims = await verifyBearerJwt(request, env);
      if (!claims || !claims.shop_id) return respondJson({ ok: false, error: 'Unauthorized' }, 401, corsHeaders);
      const owner = await db
        .prepare('SELECT * FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(String(claims.shop_id))
        .first();
      const isPrimary = claims.shop_id === 'namfon';
      return respondJson(
        {
          ok: true,
          quota: {
            dbLimitMb: Number(owner?.db_limit_mb) > 0 ? Number(owner.db_limit_mb) : isPrimary ? 500 : 50,
            imgLimitMb: Number(owner?.img_limit_mb) > 0 ? Number(owner.img_limit_mb) : isPrimary ? 1000 : 100,
            excessFeeLak:
              owner?.excess_fee_lak !== undefined && owner?.excess_fee_lak !== null
                ? Number(owner.excess_fee_lak)
                : isPrimary
                  ? 0
                  : 50000,
            monthlyOrderLimit: isPrimary ? 0 : Math.max(0, Number(owner?.monthly_order_limit || 0)),
            monthlyPriceLak: isPrimary ? 0 : Math.max(0, Number(owner?.monthly_price_lak || 0)),
            isPrimary,
          },
        },
        200,
        corsHeaders
      );
    }

    if (action === 'check_storefront_allowed') {
      const slug = String(body?.shopSlug || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!slug || slug === 'namfon' || slug === 'main_settings' || slug === '2055796816' || slug === '02055796816') {
        return respondJson({ ok: true, allowed: true }, 200, corsHeaders);
      }
      const prof = await db
        .prepare('SELECT allow_storefront FROM public_shop_profiles WHERE shop_id = ? LIMIT 1')
        .bind(slug)
        .first();
      if (prof && prof.allow_storefront !== null && prof.allow_storefront !== undefined) {
        return respondJson({ ok: true, allowed: Boolean(prof.allow_storefront) }, 200, corsHeaders);
      }
      const owner = await db
        .prepare('SELECT allow_storefront FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(slug)
        .first();
      return respondJson({ ok: true, allowed: Boolean(owner?.allow_storefront) }, 200, corsHeaders);
    }

    if (action === 'check_stock_catalog_allowed') {
      const slug = String(body?.shopSlug || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!slug || slug === 'namfon' || slug === 'main_settings' || slug === '2055796816' || slug === '02055796816') {
        return respondJson({ ok: true, allowed: true }, 200, corsHeaders);
      }
      const owner = await db
        .prepare('SELECT allow_stock_catalog FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
        .bind(slug)
        .first();
      if (owner && owner.allow_stock_catalog !== null && owner.allow_stock_catalog !== undefined) {
        return respondJson({ ok: true, allowed: Boolean(owner.allow_stock_catalog) }, 200, corsHeaders);
      }
      const prof = await db
        .prepare('SELECT allow_stock_catalog FROM public_shop_profiles WHERE shop_id = ? LIMIT 1')
        .bind(slug)
        .first();
      return respondJson({ ok: true, allowed: Boolean(prof?.allow_stock_catalog) }, 200, corsHeaders);
    }

    // ── 5. Native D1 Staff Roster List ───────────────────────────────────────
    if (action === 'staff_list') {
      const claims = await verifyBearerJwt(request, env);
      if (!claims || !['primary_admin', 'shop_owner'].includes(claims.app_role) || !claims.shop_id) {
        return respondJson({ ok: false, error: 'Forbidden' }, 403, corsHeaders);
      }
      const res = await db
        .prepare('SELECT * FROM staff_accounts WHERE shop_slug = ? ORDER BY created_at DESC')
        .bind(String(claims.shop_id))
        .all();
      const rows = Array.isArray(res?.results) ? res.results : [];
      return respondJson({ ok: true, staff: rows.map(formatStaffRosterRow) }, 200, corsHeaders);
    }

    // ── 6. Native D1 Primary Admin Read, Switch Shop & Demo Reset Actions ────
    if (
      [
        'list_shops',
        'list_shop_invites',
        'impersonate_shop',
        'return_primary',
        'setup_or_reset_demo_shop',
      ].includes(action)
    ) {
      const claims = await verifyBearerJwt(request, env);
      const isPrimary = claims && (claims.app_role === 'primary_admin' || claims.origin_role === 'primary_admin');
      if (!isPrimary) return respondJson({ ok: false, error: 'Forbidden' }, 403, corsHeaders);

      if (action === 'setup_or_reset_demo_shop') {
        const nowIso = new Date().toISOString();
        const vientianeDate = new Date(Date.now() + 7 * 60 * 60_000).toISOString().slice(0, 10);
        const yesterdayDate = new Date(Date.now() + 7 * 60 * 60_000 - 24 * 60 * 60_000).toISOString().slice(0, 10);
        const hashed = await hashPinPbkdf2(normalizeSecret(DEMO_SHOP_PIN));

        const demoAccountObj = {
          phone: DEMO_SHOP_PHONE,
          shopSlug: DEMO_SHOP_SLUG,
          shopName: DEMO_SHOP_NAME,
          ownerName: DEMO_OWNER_NAME,
          email: DEMO_SHOP_EMAIL,
          allowStorefront: true,
          allowStockCatalog: true,
          allowChatRoom: false,
          dbLimitMb: 50,
          imgLimitMb: 100,
          excessFeeLak: 0,
          monthlyOrderLimit: 0,
          monthlyPriceLak: 0,
          createdAt: nowIso,
        };

        // 1. Upsert protected Demo Shop account + public profiles directly in Cloudflare D1
        await db.prepare('DELETE FROM shop_accounts WHERE shop_slug = ? AND phone != ?').bind(DEMO_SHOP_SLUG, DEMO_SHOP_PHONE).run();
        await upsertShopAccountIntoD1(db, demoAccountObj, hashed);

        await db
          .prepare(
            `INSERT OR REPLACE INTO public_shop_profiles (
               shop_id, shop_name, shop_phone, shop_logo, allow_storefront,
               transport_phones, updated_at, allow_stock_catalog
             ) VALUES (?, ?, ?, '', 1, NULL, ?, 1)`
          )
          .bind(DEMO_SHOP_SLUG, DEMO_SHOP_NAME, DEMO_SHOP_PHONE, nowIso)
          .run();

        await db
          .prepare(
            `INSERT OR REPLACE INTO storefront_settings (
               id, shop_name, shop_phone, shop_notice, bcel_account_name,
               bcel_account_number, bcel_qr_image, flat_shipping_fee, free_shipping_threshold, updated_at
             ) VALUES (?, ?, ?, ?, '', '', '', 0, 0, ?)`
          )
          .bind(
            DEMO_SHOP_SLUG,
            DEMO_SHOP_NAME,
            '020 9999 0000',
            'ຍິນດີຕ້ອນຮັບສູ່ຮ້ານທົດລອງ (Demo) — ສາມາດທົດລອງສັ່ງຊື້ໄດ້ເລີຍ!',
            nowIso
          )
          .run();

        // 2. Wipe ONLY demo_shop operational rows in Cloudflare D1 (never touches other shops)
        for (const tbl of ['orders', 'storefront_orders', 'stocks', 'wallets', 'transactions', 'notes']) {
          await db.prepare(`DELETE FROM ${tbl} WHERE shop_id = ?`).bind(DEMO_SHOP_SLUG).run();
        }
        await db.prepare('DELETE FROM notes WHERE title = ?').bind(`___SYSTEM_SETTINGS_${DEMO_SHOP_SLUG}___`).run();

        // 3. Seed realistic sample wallet, stocks, and orders directly in Cloudflare D1
        const seededWallets = [
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            name: 'ກະເປົາຫຼັກ (Demo)',
            type: 'company',
            share_percent: 100,
            created_at: nowIso,
          },
        ];
        for (const w of seededWallets) {
          await db
            .prepare(
              `INSERT OR REPLACE INTO wallets (id, shop_id, name, type, share_percent, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`
            )
            .bind(w.id, DEMO_SHOP_SLUG, w.name, w.type, w.share_percent, w.created_at)
            .run();
        }

        const seededStocks = [
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: 'ເສື້ອຢືດ Oversize (ສີຂາວ)',
            quantity: 15,
            cost_price: 45000,
            selling_price: 89000,
            image_url: '',
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK# ພ້ອມສົ່ງ`,
            created_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: 'ກະເປົາສະພາຍຂ້າງ Minimal',
            quantity: 8,
            cost_price: 85000,
            selling_price: 159000,
            image_url: '',
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK# ສິນຄ້າຂາຍດີ`,
            created_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: 'ຄຣີມກັນແດດ SPF50+',
            quantity: 20,
            cost_price: 55000,
            selling_price: 99000,
            image_url: '',
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK#`,
            created_at: nowIso,
          },
        ];
        for (const st of seededStocks) {
          await db
            .prepare(
              `INSERT OR REPLACE INTO stocks (id, shop_id, item_name, quantity, cost_price, selling_price, image_url, notes, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              st.id,
              DEMO_SHOP_SLUG,
              st.item_name,
              st.quantity,
              st.cost_price,
              st.selling_price,
              st.image_url,
              st.notes,
              st.created_at
            )
            .run();
        }

        const seededOrders = [
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: 'ນາງ ມະລິ (ຕົວຢ່າງ)',
            phone: '2055112233',
            customer_phone: '2055112233',
            product_name: 'ເສື້ອຢືດ Oversize (ສີຂາວ)',
            size: 'M',
            price: 89000,
            total_sales: 89000,
            total_cost: 45000,
            total_profit: 44000,
            deposit: 20000,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: 'ປາຍທາງ (COD)',
            status: 'ເຄື່ອງມາຮອດແລ້ວ',
            order_date: yesterdayDate,
            wallet: 'ກະເປົາຫຼັກ (Demo)',
            transport: 'ອານຸສິດ',
            village: 'ໂພນສະຫວັນ',
            district: 'ໄຊເສດຖາ',
            province: 'ນະຄອນຫຼວງວຽງຈັນ',
            image_url: '',
            is_pre_order: false,
            ordered_by: DEMO_OWNER_NAME,
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: 'ເສື້ອຢືດ Oversize (ສີຂາວ)',
                price: 89000,
                cost: 45000,
                qty: 1,
                description: 'ໄຊ້ M',
                imageUrl: '',
                status: 'ເຄື່ອງມາຮອດແລ້ວ',
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: 'ທ້າວ ສົມຊາຍ (ຕົວຢ່າງ)',
            phone: '2099223344',
            customer_phone: '2099223344',
            product_name: 'ກະເປົາສະພາຍຂ້າງ Minimal',
            size: '',
            price: 159000,
            total_sales: 159000,
            total_cost: 85000,
            total_profit: 74000,
            deposit: 0,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: 'ປາຍທາງ (COD)',
            status: 'ຮັບອໍເດີແລ້ວ',
            order_date: vientianeDate,
            wallet: 'ກະເປົາຫຼັກ (Demo)',
            transport: 'ຮຸ່ງອາລຸນ',
            village: 'ດົງໂດກ',
            district: 'ໄຊທານີ',
            province: 'ນະຄອນຫຼວງວຽງຈັນ',
            image_url: '',
            is_pre_order: false,
            ordered_by: DEMO_OWNER_NAME,
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: 'ກະເປົາສະພາຍຂ້າງ Minimal',
                price: 159000,
                cost: 85000,
                qty: 1,
                description: 'ສີດຳ',
                imageUrl: '',
                status: 'ຮັບອໍເດີແລ້ວ',
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: 'ນາງ ພອນທິບ (ຕົວຢ່າງ)',
            phone: '2077334455',
            customer_phone: '2077334455',
            product_name: 'ຄຣີມກັນແດດ SPF50+',
            size: '',
            price: 198000,
            total_sales: 198000,
            total_cost: 110000,
            total_profit: 88000,
            deposit: 198000,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: 'ຈ່າຍແລ້ວ',
            status: 'ກຽມສົ່ງເຄື່ອງ',
            order_date: vientianeDate,
            wallet: 'ກະເປົາຫຼັກ (Demo)',
            transport: 'ອານຸສິດ',
            village: 'ທ່າຫຼວງ',
            district: 'ຈັນທະບູລີ',
            province: 'ນະຄອນຫຼວງວຽງຈັນ',
            image_url: '',
            is_pre_order: false,
            ordered_by: DEMO_OWNER_NAME,
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: 'ຄຣີມກັນແດດ SPF50+',
                price: 99000,
                cost: 55000,
                qty: 2,
                description: 'ແພັກຄູ່',
                imageUrl: '',
                status: 'ກຽມສົ່ງເຄື່ອງ',
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
        ];
        for (const o of seededOrders) {
          await db
            .prepare(
              `INSERT OR REPLACE INTO orders (
                 id, shop_id, customer_name, customer_phone, price, payment_method, status,
                 order_date, items, total_cost, total_profit, image_url, notes, created_at,
                 phone, transport, village, district, province, wallet, deposit, shipping_fee,
                 expenses, total_expenses, is_pre_order, ordered_by, updated_at, product_name,
                 size, total_sales, status_updated_at, public_token
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              o.id,
              DEMO_SHOP_SLUG,
              o.customer_name,
              o.customer_phone,
              o.price,
              o.payment_method,
              o.status,
              o.order_date,
              JSON.stringify(o.items),
              o.total_cost,
              o.total_profit,
              o.image_url,
              o.notes,
              o.created_at,
              o.phone,
              o.transport,
              o.village,
              o.district,
              o.province,
              o.wallet,
              o.deposit,
              o.shipping_fee,
              JSON.stringify(o.expenses),
              o.total_expenses,
              0,
              o.ordered_by,
              o.updated_at,
              o.product_name,
              o.size,
              o.total_sales,
              o.status_updated_at,
              o.public_token
            )
            .run();
        }

        const savedDemoRow = await db
          .prepare('SELECT * FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
          .bind(DEMO_SHOP_SLUG)
          .first();

        await Promise.allSettled([
          publishShopRealtimeEvent(env, DEMO_SHOP_SLUG, { table: 'orders', eventType: 'UPSERT' }),
          publishShopRealtimeEvent(env, DEMO_SHOP_SLUG, { table: 'stocks', eventType: 'UPSERT' }),
          publishShopRealtimeEvent(env, DEMO_SHOP_SLUG, { table: 'wallets', eventType: 'UPSERT' }),
        ]);

        return respondJson(
          {
            ok: true,
            account: savedDemoRow ? sanitizeOwnerResponse({ ...savedDemoRow, app_role: 'shop_owner' }) : demoAccountObj,
            seeded: {
              wallets: seededWallets,
              stocks: seededStocks,
              orders: seededOrders,
            },
            credentials: {
              shopSlug: DEMO_SHOP_SLUG,
              shopName: DEMO_SHOP_NAME,
              phone: DEMO_SHOP_PHONE,
              displayPhone: '020 9999 0000',
              pin: DEMO_SHOP_PIN,
            },
          },
          200,
          corsHeaders,
          'cloudflare-d1'
        );
      }

      if (action === 'list_shops') {
        const res = await db.prepare('SELECT * FROM shop_accounts ORDER BY created_at DESC').all();
        const rows = Array.isArray(res?.results) ? res.results : [];
        return respondJson({ ok: true, accounts: rows.map(sanitizeOwnerResponse) }, 200, corsHeaders);
      }
      if (action === 'list_shop_invites') {
        const res = await db
          .prepare("SELECT * FROM shop_invites WHERE status != 'revoked' ORDER BY created_at DESC LIMIT 50")
          .all();
        const rows = Array.isArray(res?.results) ? res.results : [];
        return respondJson({ ok: true, invites: rows.map(formatInviteRow) }, 200, corsHeaders);
      }
      if (action === 'impersonate_shop') {
        const slug = String(body?.shopSlug || '').trim().toLowerCase();
        const target = await db
          .prepare('SELECT * FROM shop_accounts WHERE shop_slug = ? LIMIT 1')
          .bind(slug)
          .first();
        if (!target) return respondJson({ ok: false, error: 'Shop not found' }, 404, corsHeaders);
        const token = await signJwt(
          {
            sub: target.phone,
            app_role: target.shop_slug === 'namfon' ? 'primary_admin' : 'shop_owner',
            origin_role: 'primary_admin',
            shop_id: target.shop_slug,
            phone: target.phone,
          },
          env
        );
        return respondJson(
          {
            ok: true,
            token,
            account: { ...sanitizeOwnerResponse(target), superAdminOriginPhone: PRIMARY_ADMIN_PHONE },
          },
          200,
          corsHeaders
        );
      }
      if (action === 'return_primary') {
        const primary = await db
          .prepare("SELECT * FROM shop_accounts WHERE shop_slug = 'namfon' LIMIT 1")
          .first();
        if (!primary) return respondJson({ ok: false, error: 'Primary shop not found' }, 404, corsHeaders);
        const token = await signJwt(
          {
            sub: primary.phone,
            app_role: 'primary_admin',
            shop_id: 'namfon',
            phone: primary.phone,
          },
          env
        );
        return respondJson(
          { ok: true, token, account: sanitizeOwnerResponse({ ...primary, app_role: 'primary_admin' }) },
          200,
          corsHeaders
        );
      }
    }

    // ── 6b. Native D1 Monthly Order Stats + Demo Shop Toggle/Quota ───────────
    if (action === 'shop_monthly_order_stats') {
      const claims = await verifyBearerJwt(request, env);
      if (!claims || !claims.shop_id) return respondJson({ ok: false, error: 'Unauthorized' }, 401, corsHeaders);
      const isPrimary = claims.app_role === 'primary_admin' || claims.origin_role === 'primary_admin';
      const requestedSlug = String(body?.shopSlug || claims.shop_id || 'namfon')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      const targetSlug = isPrimary && requestedSlug ? requestedSlug : String(claims.shop_id).toLowerCase();

      const nowVt = new Date(Date.now() + 7 * 60 * 60_000);
      const year = Number(body?.year) || nowVt.getUTCFullYear();
      const month = Number(body?.month) || nowVt.getUTCMonth() + 1;
      const todayDay =
        year === nowVt.getUTCFullYear() && month === nowVt.getUTCMonth() + 1 ? nowVt.getUTCDate() : 1;
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const mm = String(month).padStart(2, '0');
      const monthPrefix = `${year}-${mm}-`;

      let res;
      if (targetSlug === 'namfon') {
        res = await db
          .prepare(
            `SELECT order_date, created_at, status FROM orders
             WHERE (shop_id IN ('namfon', '2055796816', '02055796816') OR shop_id IS NULL OR shop_id = '')
             ORDER BY created_at DESC LIMIT 5000`
          )
          .all();
      } else {
        res = await db
          .prepare(
            `SELECT order_date, created_at, status FROM orders
             WHERE shop_id = ?
             ORDER BY created_at DESC LIMIT 5000`
          )
          .bind(targetSlug)
          .all();
      }
      const rows = Array.isArray(res?.results) ? res.results : [];
      const dailyCounts = {};
      let monthOrders = 0;
      for (const r of rows) {
        if (String(r?.status || '').trim() === 'ຍົກເລີກອໍເດີ') continue;
        let dayNum = 0;
        const od = String(r?.order_date || '').trim();
        if (od.startsWith(monthPrefix)) {
          dayNum = Number(od.slice(8, 10)) || 0;
        }
        if (dayNum < 1 || dayNum > daysInMonth) {
          const ct = r?.created_at ? new Date(new Date(r.created_at).getTime() + 7 * 60 * 60_000) : null;
          if (ct && !Number.isNaN(ct.getTime()) && ct.getUTCFullYear() === year && ct.getUTCMonth() + 1 === month) {
            dayNum = ct.getUTCDate();
          }
        }
        if (dayNum >= 1 && dayNum <= daysInMonth) {
          dailyCounts[dayNum] = (dailyCounts[dayNum] || 0) + 1;
          monthOrders += 1;
        }
      }
      const todayOrders = dailyCounts[todayDay] || 0;
      return respondJson(
        {
          ok: true,
          shopSlug: targetSlug,
          year,
          month,
          todayDay,
          daysInMonth,
          todayOrders,
          monthOrders,
          dailyCounts,
        },
        200,
        corsHeaders,
        'cloudflare-d1'
      );
    }

    const claims = await verifyBearerJwt(request, env);
    const isPrimaryAdmin = Boolean(
      claims && (claims.app_role === 'primary_admin' || claims.origin_role === 'primary_admin')
    );

    if (
      isPrimaryAdmin &&
      action === 'admin_toggle_flag' &&
      cleanPhone(String(body?.targetPhone || body?.phone || '')) === DEMO_SHOP_PHONE
    ) {
      const nowIso = new Date().toISOString();
      const updates = [];
      const params = [];
      const profUpdates = [];
      const profParams = [];
      if (typeof body?.allowStorefront === 'boolean') {
        updates.push('allow_storefront = ?');
        params.push(body.allowStorefront ? 1 : 0);
        profUpdates.push('allow_storefront = ?');
        profParams.push(body.allowStorefront ? 1 : 0);
      }
      if (typeof body?.allowChatRoom === 'boolean') {
        updates.push('allow_chat_room = ?');
        params.push(body.allowChatRoom ? 1 : 0);
      }
      if (typeof body?.allowStockCatalog === 'boolean') {
        updates.push('allow_stock_catalog = ?');
        params.push(body.allowStockCatalog ? 1 : 0);
        profUpdates.push('allow_stock_catalog = ?');
        profParams.push(body.allowStockCatalog ? 1 : 0);
      }
      if (updates.length > 0) {
        await db
          .prepare(`UPDATE shop_accounts SET ${updates.join(', ')}, updated_at = ? WHERE phone = ?`)
          .bind(...params, nowIso, DEMO_SHOP_PHONE)
          .run();
      }
      if (profUpdates.length > 0) {
        await db
          .prepare(`UPDATE public_shop_profiles SET ${profUpdates.join(', ')}, updated_at = ? WHERE shop_id = ?`)
          .bind(...profParams, nowIso, DEMO_SHOP_SLUG)
          .run();
      }
      const updated = await db
        .prepare('SELECT * FROM shop_accounts WHERE phone = ? LIMIT 1')
        .bind(DEMO_SHOP_PHONE)
        .first();
      if (!updated) {
        return respondJson({ ok: false, error: 'ບໍ່ພົບບັນຊີ Demo' }, 404, corsHeaders);
      }
      return respondJson(
        { ok: true, account: sanitizeOwnerResponse({ ...updated, app_role: 'shop_owner' }) },
        200,
        corsHeaders,
        'cloudflare-d1'
      );
    }

    if (
      isPrimaryAdmin &&
      action === 'admin_update_quota' &&
      cleanPhone(String(body?.targetPhone || body?.phone || '')) === DEMO_SHOP_PHONE
    ) {
      const nowIso = new Date().toISOString();
      await db
        .prepare(
          `UPDATE shop_accounts
           SET db_limit_mb = ?, img_limit_mb = ?, excess_fee_lak = ?,
               monthly_order_limit = ?, monthly_price_lak = ?, updated_at = ?
           WHERE phone = ?`
        )
        .bind(
          Math.max(1, Number(body?.dbLimitMb) || 50),
          Math.max(1, Number(body?.imgLimitMb) || 100),
          Math.max(0, Number(body?.excessFeeLak) || 0),
          Math.max(0, Math.round(Number(body?.monthlyOrderLimit) || 0)),
          Math.max(0, Number(body?.monthlyPriceLak) || 0),
          nowIso,
          DEMO_SHOP_PHONE
        )
        .run();
      return respondJson({ ok: true }, 200, corsHeaders, 'cloudflare-d1');
    }

    // ── 6c. Native Edge Protection for Protected Demo Shop ───────────────────
    if (claims?.shop_id === DEMO_SHOP_SLUG) {
      if (action === 'change_pin') {
        return respondJson({ ok: false, error: 'ບັນຊີທົດລອງ (Demo) ບໍ່ອະນຸຍາດໃຫ້ປ່ຽນລະຫັດຜ່ານ' }, 403, corsHeaders);
      }
      if (action === 'change_phone') {
        return respondJson({ ok: false, error: 'ບັນຊີທົດລອງ (Demo) ບໍ່ອະນຸຍາດໃຫ້ປ່ຽນເບີໂທ' }, 403, corsHeaders);
      }
      if (['send_upgrade_email_otp', 'verify_upgrade_email_otp', 'complete_account_security_upgrade'].includes(action)) {
        return respondJson({ ok: false, error: 'ບັນຊີທົດລອງ (Demo) ບໍ່ຕ້ອງອັບເດດຂໍ້ມູນຄວາມປອດໄພ' }, 403, corsHeaders);
      }
    }
    if (action === 'delete_shop') {
      const targetPhone = cleanPhone(String(body?.targetPhone || body?.phone || ''));
      if (targetPhone === DEMO_SHOP_PHONE) {
        return respondJson(
          { ok: false, error: 'ບໍ່ສາມາດລຶບບັນຊີທົດລອງ (Demo) ໄດ້ — ໃຊ້ປຸ່ມຣີເຊັດຂໍ້ມູນແທນ' },
          400,
          corsHeaders
        );
      }
    }

    // ── 7. Mutation / OTP / Monthly Stats: Forward to Supabase + Real-Time D1 Mirror ─
    const forwarded = await forwardToSupabaseAuth(request, env, body);
    if (forwarded.ok && forwarded.data?.ok) {
      await mirrorMutationToD1(db, action, body, forwarded.data, claims, env);
    }
    return respondJson(
      forwarded.data || { ok: false, error: 'Upstream auth error' },
      forwarded.status,
      corsHeaders,
      'cloudflare-mirror-sync'
    );
  } catch (err) {
    console.error(JSON.stringify({ event: 'cf_auth_session_error', action, msg: String(err?.message || err) }));
    return respondJson({ ok: false, error: 'Auth service error' }, 500, corsHeaders);
  }
}
