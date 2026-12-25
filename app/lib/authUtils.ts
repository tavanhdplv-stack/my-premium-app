// app/lib/authUtils.ts
// Authentication and account management backed directly by Supabase `notes` table (`___SHOP_USER_*`, `___STAFF_LOGIN_*`).

import { supabase, syncSupabaseRealtimeAuth } from '@/app/lib/supabase';
import { getDefaultPermissionsForRole } from '@/app/lib/staffUtils';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { getAdminSessionJwt, setAdminSessionJwt } from '@/app/lib/sessionToken';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { getCloudflareMigrationFlags, getCloudflareAuthSessionUrl } from '@/app/lib/cloudflareBackendFlags';
import {
  type ShopInviteSummary,
  type PublicInviteDetails,
  isEmailIdentifier,
  isValidEmailAddress,
  isValidLoginSecret,
  isValidNewPassword,
  normalizeAuthSecret,
  normalizeEmailInput,
  normalizeOtpCode,
} from '@/app/lib/inviteAuthUtils';

export type { ShopInviteSummary, PublicInviteDetails };

export const SESSION_KEY = 'admin_phone_session';
export const SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days session
const USER_NOTE_PREFIX = '___SHOP_USER_';
const STAFF_LOGIN_PREFIX = '___STAFF_LOGIN_';
const PRIMARY_ADMIN_PHONE = '2055796816';
const AUTH_SESSION_URL = (() => {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}/functions/v1/auth-session` : '';
})();
const CF_AUTH_SESSION_URL = getCloudflareAuthSessionUrl();
const USE_CF_AUTH = getCloudflareMigrationFlags().auth && Boolean(CF_AUTH_SESSION_URL);
const SUPABASE_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

let authSessionUnavailableUntil = 0;
let cfAuthUnavailableUntil = 0;

type EdgeAuthResult<T = any> =
  | { kind: 'ok'; data: T }
  | { kind: 'rejected'; status: number; error: string }
  | { kind: 'unavailable' };

async function postAuthEndpoint<T = any>(
  endpointUrl: string,
  action: string,
  payload: Record<string, unknown>,
  bearer: string
): Promise<EdgeAuthResult<T>> {
  try {
    const res = await fetchWithTimeout(
      endpointUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${bearer}`,
        },
        body: JSON.stringify({ action, ...payload }),
      },
      8_000
    );

    if (res.status === 404 || res.status >= 500) {
      return { kind: 'unavailable' };
    }

    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      return { kind: 'ok', data: data as T };
    }

    return {
      kind: 'rejected',
      status: res.status,
      error: typeof data?.error === 'string' && data.error ? data.error : 'Authentication rejected',
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

/**
 * Calls the Auth Session endpoint (Phase 2: Cloudflare Worker + D1 when `NEXT_PUBLIC_CF_USE_AUTH=1`,
 * with automatic zero-downtime fallback to Supabase Edge Function `auth-session`).
 * - Returns `ok` when the server accepts the request (and issues/verifies a signed HS256 JWT).
 * - Returns `rejected` on explicit 4xx auth/rate-limit rejections (never bypassed by legacy fallback).
 * - Returns `unavailable` ONLY when both endpoints are unreachable (404/5xx/network error).
 */
async function callAuthSessionEdge<T = any>(
  action: string,
  payload: Record<string, unknown> = {},
  opts?: { token?: string | null; bypassUnavailableCache?: boolean }
): Promise<EdgeAuthResult<T>> {
  const bearer = opts?.token || getAdminSessionJwt() || SUPABASE_ANON_KEY;

  // Phase 2: Prefer Cloudflare Edge Worker + D1 when feature flag is enabled
  if (USE_CF_AUTH && CF_AUTH_SESSION_URL && (opts?.bypassUnavailableCache || Date.now() >= cfAuthUnavailableUntil)) {
    const cfRes = await postAuthEndpoint<T>(CF_AUTH_SESSION_URL, action, payload, bearer);
    if (cfRes.kind !== 'unavailable') {
      cfAuthUnavailableUntil = 0;
      return cfRes;
    }
    // Brief circuit-breaker (60s) on Cloudflare auth before falling back cleanly to Supabase
    cfAuthUnavailableUntil = Date.now() + 60_000;
  }

  if (!AUTH_SESSION_URL || !SUPABASE_ANON_KEY) {
    return { kind: 'unavailable' };
  }
  if (!opts?.bypassUnavailableCache && Date.now() < authSessionUnavailableUntil) {
    return { kind: 'unavailable' };
  }

  const supaRes = await postAuthEndpoint<T>(AUTH_SESSION_URL, action, payload, bearer);
  if (supaRes.kind === 'ok') {
    authSessionUnavailableUntil = 0;
  } else if (supaRes.kind === 'unavailable') {
    authSessionUnavailableUntil = Date.now() + 5 * 60_000;
  }
  return supaRes;
}

export type StaffRole = 'sales' | 'warehouse' | 'manager';

export interface StaffPermissions {
  canViewCostProfit: boolean;
  canViewWallet: boolean;
  canViewDashboard: boolean;
  canDeleteOrder: boolean;
  canManageStock: boolean;
  canManageExpenses: boolean;
  canManageAgents: boolean;
  canEditOtherOrders?: boolean;
}

export interface UserAccount {
  phone: string;
  email?: string;
  ownerName?: string;
  shopName: string;
  shopSlug: string;
  pinHash: string;
  createdAt: string;
  allowStorefront?: boolean;
  allowChatRoom?: boolean;
  allowStockCatalog?: boolean;
  dbLimitMb?: number;
  imgLimitMb?: number;
  excessFeeLak?: number;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
  planExpiresAt?: string | null;
  superAdminOriginPhone?: string;
  isStaff?: boolean;
  staffId?: string;
  staffName?: string;
  staffRole?: StaffRole;
  staffPermissions?: StaffPermissions;
  ownerPhone?: string;
}

export function cleanPhoneNumber(raw: string): string {
  let cleaned = (raw || '').replace(/\D/g, '');
  if (cleaned.startsWith('856')) cleaned = cleaned.substring(3);
  if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
  if (cleaned.length === 8) cleaned = '20' + cleaned;
  return cleaned;
}

export async function hashPin(pin: string, salt: string = 'preorder_salt_'): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + pin));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyPinWithSalts(pin: string, storedHash: string, salts: string[]): Promise<boolean> {
  if (!storedHash) return false;
  for (const s of salts) {
    const h = await hashPin(pin, s);
    if (h === storedHash) return true;
  }
  return false;
}

function normalizeOwnerAccount(acc: any, noteTitle?: string): UserAccount {
  const rawPhone = acc?.phone || (noteTitle ? noteTitle.replace(USER_NOTE_PREFIX, '') : '');
  const phone = cleanPhoneNumber(String(rawPhone));
  const rawSlug = String(acc?.shopSlug || '').trim().toLowerCase();
  const shopSlug =
    rawSlug === 'namfon' || phone === PRIMARY_ADMIN_PHONE || rawSlug === PRIMARY_ADMIN_PHONE
      ? 'namfon'
      : rawSlug || `shop_${phone.slice(-6)}`;
  return {
    phone,
    email: acc?.email ? String(acc.email).trim().toLowerCase() : '',
    ownerName: acc?.ownerName ? String(acc.ownerName).trim() : '',
    shopName: String(acc?.shopName || (shopSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : 'PreOrder')),
    shopSlug,
    pinHash: String(acc?.pinHash || ''),
    createdAt: String(acc?.createdAt || new Date().toISOString()),
    allowStorefront: shopSlug === 'namfon' ? true : Boolean(acc?.allowStorefront),
    allowChatRoom: shopSlug === 'namfon' || phone === PRIMARY_ADMIN_PHONE ? true : Boolean(acc?.allowChatRoom),
    allowStockCatalog: shopSlug === 'namfon' || phone === PRIMARY_ADMIN_PHONE ? true : Boolean(acc?.allowStockCatalog),
    dbLimitMb: Number(acc?.dbLimitMb) || (shopSlug === 'namfon' ? 500 : 50),
    imgLimitMb: Number(acc?.imgLimitMb) || (shopSlug === 'namfon' ? 1000 : 100),
    excessFeeLak: acc?.excessFeeLak !== undefined ? Number(acc.excessFeeLak) : (shopSlug === 'namfon' ? 0 : 50000),
    monthlyOrderLimit: shopSlug === 'namfon' ? 0 : Math.max(0, Number(acc?.monthlyOrderLimit || 0)),
    monthlyPriceLak: shopSlug === 'namfon' ? 0 : Math.max(0, Number(acc?.monthlyPriceLak || 0)),
    planExpiresAt: shopSlug === 'namfon' ? null : (typeof acc?.planExpiresAt === 'string' && acc.planExpiresAt.trim() ? acc.planExpiresAt.trim() : null),
  };
}

function formatAuthDbError(err: any): string {
  const msg = String(err?.message || err || '').toLowerCase();
  if (
    msg.includes('exceed_') ||
    msg.includes('egress') ||
    msg.includes('restricted') ||
    msg.includes('quota') ||
    msg.includes('402')
  ) {
    return 'ຖານຂໍ້ມູນ Supabase ຖືກຈຳກັດຊົ່ວຄາວ (ໂຄຕ້າ Cached Egress / ການໃຊ້ງານເຕັມ) ກະລຸນາກວດສອບໃນ Supabase Dashboard';
  }
  return 'ບໍ່ສາມາດເຊື່ອມຕໍ່ຖານຂໍ້ມູນໄດ້ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ';
}

async function fetchOwnerNoteRow(
  phoneRaw: string,
  throwOnError = false
): Promise<{ id: any; title: string; account: UserAccount } | null> {
  const clean = cleanPhoneNumber(phoneRaw);
  if (!clean) return null;

  const { data: exact, error: exactErr } = await supabase
    .from('notes')
    .select('id, title, content')
    .eq('title', `${USER_NOTE_PREFIX}${clean}`)
    .maybeSingle();

  if (exactErr && throwOnError) throw exactErr;

  if (exact?.content) {
    try {
      return { id: exact.id, title: exact.title, account: normalizeOwnerAccount(JSON.parse(exact.content), exact.title) };
    } catch {}
  }

  const { data: allRows, error: allErr } = await supabase
    .from('notes')
    .select('id, title, content')
    .like('title', `${USER_NOTE_PREFIX}%`);

  if (allErr && throwOnError) throw allErr;

  for (const row of allRows || []) {
    if (!row?.content) continue;
    try {
      const parsed = normalizeOwnerAccount(JSON.parse(row.content), row.title);
      if (parsed.phone === clean) {
        return { id: row.id, title: row.title, account: parsed };
      }
    } catch {}
  }
  return null;
}

export function getStaffLoginNoteTitles(phoneRaw: string): string[] {
  const clean = cleanPhoneNumber(phoneRaw);
  if (!clean) return [];
  return [`${STAFF_LOGIN_PREFIX}${clean}___`, `${STAFF_LOGIN_PREFIX}${clean}`];
}

async function fetchStaffLoginRow(
  phoneRaw: string,
  throwOnError = false
): Promise<any | null> {
  const clean = cleanPhoneNumber(phoneRaw);
  if (!clean) return null;

  const titles = getStaffLoginNoteTitles(clean);
  const { data: exactRows, error: exactErr } = await supabase
    .from('notes')
    .select('title, content')
    .in('title', titles);

  if (exactErr && throwOnError) throw exactErr;

  if (Array.isArray(exactRows) && exactRows.length > 0) {
    // Prefer canonical ___STAFF_LOGIN_<phone>___ format when both exist
    const preferred =
      exactRows.find((r) => r.title === titles[0] && r.content) ||
      exactRows.find((r) => r.content);
    if (preferred?.content) {
      try {
        return JSON.parse(preferred.content);
      } catch {}
    }
  }

  // Fallback 1: scan ___STAFF_LOGIN_% notes for normalized phone match
  const { data: loginRows, error: loginErr } = await supabase
    .from('notes')
    .select('title, content')
    .like('title', `${STAFF_LOGIN_PREFIX}%`);

  if (loginErr && throwOnError) throw loginErr;

  for (const row of loginRows || []) {
    if (!row?.content) continue;
    try {
      const parsed = JSON.parse(row.content);
      if (parsed && cleanPhoneNumber(String(parsed.phone || '')) === clean) {
        return parsed;
      }
    } catch {}
  }

  // Fallback 2: scan ___STAFF_ROSTER_% notes in case login note was missing/out-of-sync
  const { data: rosterRows, error: rosterErr } = await supabase
    .from('notes')
    .select('title, content')
    .like('title', '___STAFF_ROSTER_%');

  if (rosterErr && throwOnError) throw rosterErr;

  for (const row of rosterRows || []) {
    if (!row?.content) continue;
    try {
      const list = JSON.parse(row.content);
      if (!Array.isArray(list)) continue;
      const found = list.find(
        (m: any) => m && cleanPhoneNumber(String(m.phone || '')) === clean
      );
      if (found) return found;
    } catch {}
  }

  return null;
}

export async function loginAdminOrStaff(
  identifierRaw: string,
  secretRaw: string,
  options?: { expectedShopSlug?: string }
): Promise<{ success: boolean; error?: string; account?: UserAccount }> {
  const trimmedId = (identifierRaw || '').trim();
  const emailLogin = isEmailIdentifier(trimmedId);
  const cleanEmail = emailLogin ? normalizeEmailInput(trimmedId) : '';
  const clean = emailLogin ? '' : cleanPhoneNumber(trimmedId);
  const secret = normalizeAuthSecret(secretRaw);
  const expectedShopSlug = (options?.expectedShopSlug || '').trim().toLowerCase();

  if ((emailLogin && !isValidEmailAddress(cleanEmail)) || (!emailLogin && (!clean || clean.length < 8)) || !isValidLoginSecret(secret)) {
    return { success: false, error: 'ກະລຸນາໃສ່ເບີໂທ ຫຼື Gmail ແລະ ລະຫັດຜ່ານໃຫ້ຖືກຕ້ອງ' };
  }

  try {
    // 0. Prefer server-verified Auth Session Edge Function when deployed (issues signed HS256 JWT + server rate limiting)
    const edgeRes = await callAuthSessionEdge<{ ok: true; token: string; account: UserAccount }>(
      'login_admin',
      {
        ...(emailLogin
          ? { identifier: cleanEmail, password: secret }
          : { identifier: clean, phone: clean, password: secret, pin: secret }),
        ...(expectedShopSlug ? { expectedShopSlug } : {}),
      },
      { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.token && edgeRes.data.account) {
      setAdminSessionJwt(edgeRes.data.token);
      syncSupabaseRealtimeAuth(edgeRes.data.token);
      return { success: true, account: edgeRes.data.account };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, error: edgeRes.error };
    }
    if (emailLogin) {
      return { success: false, error: 'ລະບົບເຂົ້າສູ່ລະບົບດ້ວຍອີເມວຕ້ອງການ Auth Session ທີ່ເປີດໃຊ້ງານຢູ່' };
    }
    // Edge Function unavailable (pre-cutover): clear any stale JWT and fall back to legacy notes auth
    setAdminSessionJwt(null);
    syncSupabaseRealtimeAuth(null);

    const cleanPin = secret;

    // 1. Check Shop Owner Account
    const ownerRow = await fetchOwnerNoteRow(clean, true);
    if (ownerRow) {
      const valid = await verifyPinWithSalts(cleanPin, ownerRow.account.pinHash, [
        `preorder_salt_${clean}_`,
        'preorder_salt_',
      ]);
      if (!valid) {
        return { success: false, error: 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ!' };
      }
      const acc = { ...ownerRow.account, pinHash: '' };
      if (acc.shopSlug === 'namfon' || acc.phone === PRIMARY_ADMIN_PHONE) {
        acc.superAdminOriginPhone = PRIMARY_ADMIN_PHONE;
      }
      return { success: true, account: acc };
    }

    // 2. Check Staff Account (supports ___STAFF_LOGIN_<phone>___, legacy key, and roster fallback)
    const staff = await fetchStaffLoginRow(clean, true);

    if (staff) {
      if (staff.status === 'paused') {
        return { success: false, error: 'ບັນຊີພະນັກງານນີ້ຖືກລະງັບຊົ່ວຄາວ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ' };
      }
      const storedPhoneClean = cleanPhoneNumber(String(staff.phone || clean));
      const salts = Array.from(
        new Set([
          `staff_salt_${clean}_`,
          ...(storedPhoneClean ? [`staff_salt_${storedPhoneClean}_`] : []),
          `preorder_salt_${clean}_`,
          'preorder_salt_',
        ])
      );
      const valid = await verifyPinWithSalts(cleanPin, String(staff.pinHash || ''), salts);
      if (!valid) {
        return { success: false, error: 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ!' };
      }
      const role = (['sales', 'warehouse', 'manager'].includes(staff.role) ? staff.role : 'sales') as StaffRole;
      return {
        success: true,
        account: {
          phone: clean,
          shopName: staff.shopName || 'PreOrder',
          shopSlug: staff.shopSlug || 'namfon',
          pinHash: '',
          createdAt: staff.createdAt || new Date().toISOString(),
          allowStorefront: false,
          allowChatRoom: false,
          isStaff: true,
          staffId: staff.id || staff.staffId,
          staffName: staff.name || 'ພະນັກງານ',
          staffRole: role,
          staffPermissions: { ...getDefaultPermissionsForRole(role), ...(staff.permissions || {}) },
          ownerPhone: staff.ownerPhone || '',
        },
      };
    }

    return { success: false, error: 'ບໍ່ພົບເບີໂທລະສັບນີ້ໃນລະບົບ ກະລຸນາຕິດຕໍ່ແອັດມິນ' };
  } catch (err) {
    return { success: false, error: formatAuthDbError(err) };
  }
}

export async function verifyExistingAdminSession(): Promise<{
  valid: boolean;
  networkError?: boolean;
  account?: UserAccount;
}> {
  if (typeof window === 'undefined') return { valid: false };
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return { valid: false };
    const session = JSON.parse(raw);
    if (!session?.phone || Date.now() - Number(session.ts || 0) >= SESSION_TTL) {
      return { valid: false };
    }
    const clean = cleanPhoneNumber(session.phone);

    // If a signed session JWT is stored, verify against auth-session Edge Function first
    const existingJwt = getAdminSessionJwt();
    if (existingJwt) {
      const edgeRes = await callAuthSessionEdge<{ ok: true; account: UserAccount }>(
        'verify_session',
        {},
        { token: existingJwt, bypassUnavailableCache: true }
      );
      if (edgeRes.kind === 'ok' && edgeRes.data.account) {
        syncSupabaseRealtimeAuth(existingJwt);
        return { valid: true, account: edgeRes.data.account };
      }
      if (edgeRes.kind === 'rejected' && (edgeRes.status === 401 || edgeRes.status === 403)) {
        setAdminSessionJwt(null);
        syncSupabaseRealtimeAuth(null);
        return { valid: false };
      }
    } else {
      // If auth-session Edge Function is active, require a signed JWT so RLS-protected tables never render empty
      const probe = await callAuthSessionEdge<{ ok: true; allowed: boolean }>(
        'check_storefront_allowed',
        { shopSlug: 'namfon' },
        { token: SUPABASE_ANON_KEY }
      );
      if (probe.kind === 'ok') {
        return { valid: false };
      }
    }

    if (session.isStaff) {
      const staff = await fetchStaffLoginRow(clean, true);
      if (!staff) return { valid: false };
      if (staff.status === 'paused') return { valid: false };
      const role = (['sales', 'warehouse', 'manager'].includes(staff.role) ? staff.role : 'sales') as StaffRole;
      return {
        valid: true,
        account: {
          phone: clean,
          shopName: staff.shopName || session.shopName || 'PreOrder',
          shopSlug: staff.shopSlug || session.shopSlug || 'namfon',
          pinHash: '',
          createdAt: staff.createdAt || new Date().toISOString(),
          allowStorefront: false,
          allowChatRoom: false,
          isStaff: true,
          staffId: staff.id || staff.staffId,
          staffName: staff.name || 'ພະນັກງານ',
          staffRole: role,
          staffPermissions: { ...getDefaultPermissionsForRole(role), ...(staff.permissions || {}) },
          ownerPhone: staff.ownerPhone || '',
        },
      };
    }

    const ownerRow = await fetchOwnerNoteRow(clean, true);
    if (!ownerRow) return { valid: false };
    const acc = { ...ownerRow.account, pinHash: '' };
    if (session.superAdminOriginPhone === PRIMARY_ADMIN_PHONE || acc.shopSlug === 'namfon') {
      acc.superAdminOriginPhone = PRIMARY_ADMIN_PHONE;
    }
    return { valid: true, account: acc };
  } catch {
    return { valid: true, networkError: true };
  }
}

export async function impersonateShopSession(
  shopSlug: string
): Promise<{ success: boolean; error?: string; account?: UserAccount }> {
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; token: string; account: UserAccount }>(
      'impersonate_shop',
      { shopSlug },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.token && edgeRes.data.account) {
      setAdminSessionJwt(edgeRes.data.token);
      syncSupabaseRealtimeAuth(edgeRes.data.token);
      return { success: true, account: edgeRes.data.account };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, error: edgeRes.error };
    }
  }

  const all = await listAllShopAccounts();
  const target = all.find((a) => a.shopSlug === shopSlug);
  if (!target) {
    return { success: false, error: 'ບໍ່ພົບຮ້ານຄ້າທີ່ຕ້ອງການສະຫຼັບ' };
  }
  return { success: true, account: { ...target, pinHash: '', superAdminOriginPhone: PRIMARY_ADMIN_PHONE } };
}

export async function returnToPrimaryAdminSession(): Promise<{
  success: boolean;
  account?: UserAccount;
}> {
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; token: string; account: UserAccount }>(
      'return_primary',
      {},
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.token && edgeRes.data.account) {
      setAdminSessionJwt(edgeRes.data.token);
      syncSupabaseRealtimeAuth(edgeRes.data.token);
      return { success: true, account: edgeRes.data.account };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false };
    }
  }

  const row = await fetchOwnerNoteRow(PRIMARY_ADMIN_PHONE);
  if (!row) return { success: false };
  return { success: true, account: { ...row.account, pinHash: '', superAdminOriginPhone: PRIMARY_ADMIN_PHONE } };
}

export async function changeUserPin(
  phoneRaw: string,
  oldPin: string,
  newPin: string
): Promise<{ success: boolean; message: string }> {
  const cleanOld = normalizeAuthSecret(oldPin);
  const cleanNew = normalizeAuthSecret(newPin);
  if (!isValidLoginSecret(cleanNew)) {
    return { success: false, message: 'ລະຫັດໃໝ່ຕ້ອງເປັນ PIN 4-6 ຕົວເລກ ຫຼື ລະຫັດຜ່ານຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; message?: string }>(
      'change_pin',
      { oldPin: cleanOld, newPin: cleanNew },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok') {
      return { success: true, message: edgeRes.data.message || 'ປ່ຽນລະຫັດ PIN ສຳເລັດຮຽບຮ້ຍແລ້ວ!' };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }

  const clean = cleanPhoneNumber(phoneRaw);
  const row = await fetchOwnerNoteRow(clean);
  if (!row) {
    return { success: false, message: 'ບໍ່ພົບບັນຊີຜູ້ໃຊ້' };
  }
  const valid = await verifyPinWithSalts(oldPin, row.account.pinHash, [
    `preorder_salt_${clean}_`,
    'preorder_salt_',
  ]);
  if (!valid) {
    return { success: false, message: 'ລະຫັດ PIN ປັດຈຸບັນບໍ່ຖືກຕ້ອງ' };
  }
  const newHash = await hashPin(newPin, `preorder_salt_${clean}_`);
  const updated = { ...row.account, pinHash: newHash };
  const { error } = await supabase
    .from('notes')
    .update({ content: JSON.stringify(updated) })
    .eq('id', row.id);
  if (error) {
    return { success: false, message: 'ບໍ່ສາມາດປ່ຽນລະຫັດ PIN ໄດ້' };
  }
  return { success: true, message: 'ປ່ຽນລະຫັດ PIN ສຳເລັດຮຽບຮ້ຍແລ້ວ!' };
}

export async function changeUserPhone(
  currentPhoneRaw: string,
  newPhoneRaw: string,
  currentPin: string
): Promise<{ success: boolean; message: string; updatedAccount?: UserAccount }> {
  const cleanOld = cleanPhoneNumber(currentPhoneRaw);
  const cleanNew = cleanPhoneNumber(newPhoneRaw);
  if (!cleanNew || cleanNew.length < 8) {
    return { success: false, message: 'ກະລຸນາໃສ່ເບີໂທລະສັບໃໝ່ໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)' };
  }

  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{
      ok: true;
      token?: string;
      message?: string;
      account?: UserAccount;
    }>('change_phone', { newPhone: cleanNew, currentPin }, { token: existingJwt });
    if (edgeRes.kind === 'ok' && edgeRes.data.account) {
      if (edgeRes.data.token) {
        setAdminSessionJwt(edgeRes.data.token);
        syncSupabaseRealtimeAuth(edgeRes.data.token);
      }
      if (typeof window !== 'undefined') {
        const formattedNew = formatPhoneWithZero(cleanNew) || cleanNew;
        let resolvedSlug = edgeRes.data.account?.shopSlug || localStorage.getItem('shopSlug') || '';
        const sessionStr = localStorage.getItem(SESSION_KEY);
        if (sessionStr) {
          try {
            const sess = JSON.parse(sessionStr);
            sess.phone = cleanNew;
            if (!resolvedSlug && sess.shopSlug) resolvedSlug = String(sess.shopSlug);
            localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
          } catch {}
        }
        localStorage.setItem('shopPhone', formattedNew);
        window.dispatchEvent(
          new CustomEvent('shop_profile_updated', {
            detail: {
              shopSlug: resolvedSlug,
              phone: cleanNew,
              shopPhone: formattedNew,
            },
          })
        );
      }
      return {
        success: true,
        message: edgeRes.data.message || 'ປ່ຽນເບີໂທລະສັບສຳເລັດຮຽບຮ້ຍແລ້ວ!',
        updatedAccount: edgeRes.data.account,
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }

  const row = await fetchOwnerNoteRow(cleanOld);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີປັດຈຸບັນ' };

  const valid = await verifyPinWithSalts(currentPin, row.account.pinHash, [
    `preorder_salt_${cleanOld}_`,
    'preorder_salt_',
  ]);
  if (!valid) return { success: false, message: 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ' };

  const existingNew = await fetchOwnerNoteRow(cleanNew);
  if (existingNew && existingNew.id !== row.id) {
    return { success: false, message: 'ເບີໂທໃໝ່ນີ້ມີບັນຊີແລ້ວ' };
  }

  const newPinHash = await hashPin(currentPin, `preorder_salt_${cleanNew}_`);
  const updatedAcc: UserAccount = { ...row.account, phone: cleanNew, pinHash: newPinHash };
  const { error } = await supabase
    .from('notes')
    .update({
      title: `${USER_NOTE_PREFIX}${cleanNew}`,
      content: JSON.stringify(updatedAcc),
    })
    .eq('id', row.id);

  if (error) return { success: false, message: 'ບໍ່ສາມາດປ່ຽນເບີໂທໄດ້' };

  if (typeof window !== 'undefined') {
    const formattedNew = formatPhoneWithZero(cleanNew) || cleanNew;
    const sessionStr = localStorage.getItem(SESSION_KEY);
    if (sessionStr) {
      try {
        const sess = JSON.parse(sessionStr);
        sess.phone = cleanNew;
        localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      } catch {}
    }
    localStorage.setItem('shopPhone', formattedNew);
    window.dispatchEvent(
      new CustomEvent('shop_profile_updated', {
        detail: {
          shopSlug: updatedAcc.shopSlug,
          phone: cleanNew,
          shopPhone: formattedNew,
        },
      })
    );
  }

  return {
    success: true,
    message: 'ປ່ຽນເບີໂທລະສັບສຳເລັດຮຽບຮ້ຍແລ້ວ!',
    updatedAccount: { ...updatedAcc, pinHash: '' },
  };
}

export async function listAllShopAccounts(): Promise<UserAccount[]> {
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; accounts: UserAccount[] }>(
      'list_shops',
      {},
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && Array.isArray(edgeRes.data.accounts)) {
      return edgeRes.data.accounts;
    }
  }

  try {
    const { data, error } = await supabase
      .from('notes')
      .select('title, content')
      .like('title', `${USER_NOTE_PREFIX}%`);
    if (error || !data) return [];
    const list: UserAccount[] = [];
    for (const row of data) {
      if (!row?.content) continue;
      try {
        const acc = normalizeOwnerAccount(JSON.parse(row.content), row.title);
        list.push({ ...acc, pinHash: '' });
      } catch {}
    }
    return list;
  } catch {
    return [];
  }
}

export async function createNewShopAccount(params: {
  phone: string;
  pin: string;
  shopName: string;
  shopSlug?: string;
  allowStorefront?: boolean;
  allowChatRoom?: boolean;
  allowStockCatalog?: boolean;
  dbLimitMb?: number;
  imgLimitMb?: number;
  excessFeeLak?: number;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
}): Promise<{ success: boolean; message: string; account?: UserAccount }> {
  const cleanPhone = cleanPhoneNumber(params.phone);
  if (!cleanPhone || cleanPhone.length < 8) {
    return { success: false, message: 'ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)' };
  }
  const trimmedName = (params.shopName || '').trim();
  if (!trimmedName) {
    return { success: false, message: 'ກະລຸນາໃສ່ຊື່ຮ້ານຄ້າໃໝ່' };
  }
  const cleanPin = (params.pin || '').replace(/\D/g, '');
  if (cleanPin.length < 4 || cleanPin.length > 6) {
    return { success: false, message: 'ລະຫັດ PIN ຕ້ອງເປັນຕົວເລກ 4 ຫາ 6 ຕົວ' };
  }

  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; account: UserAccount }>(
      'create_shop',
      {
        phone: cleanPhone,
        pin: cleanPin,
        shopName: trimmedName,
        shopSlug: params.shopSlug,
        allowStorefront: Boolean(params.allowStorefront),
        allowChatRoom: Boolean(params.allowChatRoom),
        allowStockCatalog: Boolean(params.allowStockCatalog),
        dbLimitMb: params.dbLimitMb ?? 50,
        imgLimitMb: params.imgLimitMb ?? 100,
        excessFeeLak: params.excessFeeLak ?? 50000,
        monthlyOrderLimit: Math.max(0, Math.round(Number(params.monthlyOrderLimit) || 0)),
        monthlyPriceLak: Math.max(0, Number(params.monthlyPriceLak) || 0),
      },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.account) {
      return {
        success: true,
        message: `ສ້າງຮ້ານຄ້າ "${edgeRes.data.account.shopName}" (@${edgeRes.data.account.shopSlug}) ສຳເລັດແລ້ວ!`,
        account: edgeRes.data.account,
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }

  const existing = await fetchOwnerNoteRow(cleanPhone);
  if (existing) {
    return { success: false, message: 'ເບີໂທລະສັບນີ້ມີໃນລະບົບແລ້ວ' };
  }

  const cleanSlug =
    (params.shopSlug || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '') ||
    `shop_${cleanPhone.slice(-6)}`;
  if (await isShopSlugTaken(cleanSlug)) {
    return { success: false, message: 'ລະຫັດຮ້ານ (Shop Slug) ນີ້ມີຜູ້ໃຊ້ແລ້ວ' };
  }

  const pinHash = await hashPin(cleanPin, `preorder_salt_${cleanPhone}_`);
  const newAcc: UserAccount = {
    phone: cleanPhone,
    shopName: trimmedName,
    shopSlug: cleanSlug,
    pinHash,
    createdAt: new Date().toISOString(),
    allowStorefront: Boolean(params.allowStorefront),
    allowChatRoom: Boolean(params.allowChatRoom),
    dbLimitMb: params.dbLimitMb ?? 50,
    imgLimitMb: params.imgLimitMb ?? 100,
    excessFeeLak: params.excessFeeLak ?? 50000,
  };

  const { error } = await supabase
    .from('notes')
    .insert([{ title: `${USER_NOTE_PREFIX}${cleanPhone}`, content: JSON.stringify(newAcc) }]);

  if (error) {
    return { success: false, message: 'ເກີດຂໍ້ຜິດພາດໃນການສ້າງຮ້ານຄ້າໃໝ່' };
  }

  return {
    success: true,
    message: `ສ້າງຮ້ານຄ້າ "${trimmedName}" (@${cleanSlug}) ສຳເລັດແລ້ວ!`,
    account: { ...newAcc, pinHash: '' },
  };
}

export async function adminToggleShopStorefront(
  targetPhoneRaw: string,
  allow: boolean
): Promise<{ success: boolean; message: string; account?: UserAccount }> {
  const cleanPhone = cleanPhoneNumber(targetPhoneRaw);
  if (cleanPhone === PRIMARY_ADMIN_PHONE) {
    return { success: false, message: 'ຮ້ານຄ້າຫຼັກເປີດໃຊ້ໜ້າຮ້ານອອນລາຍຢູ່ສະເໝີ' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; account: UserAccount }>(
      'admin_toggle_flag',
      { targetPhone: cleanPhone, allowStorefront: allow },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.account) {
      return {
        success: true,
        message: allow
          ? `ເປີດສິດໜ້າຮ້ານອອນລາຍໃຫ້ຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`
          : `ປິດສິດໜ້າຮ້ານອອນລາຍຂອງຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`,
        account: edgeRes.data.account,
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };
  const updated = { ...row.account, allowStorefront: allow };
  const { error } = await supabase.from('notes').update({ content: JSON.stringify(updated) }).eq('id', row.id);
  if (error) return { success: false, message: 'ບໍ່ສາມາດບັນທຶກສິດການເປີດໜ້າຮ້ານອອນລາຍໄດ້' };
  return {
    success: true,
    message: allow
      ? `ເປີດສິດໜ້າຮ້ານອອນລາຍໃຫ້ຮ້ານ "${updated.shopName}" ແລ້ວ!`
      : `ປິດສິດໜ້າຮ້ານອອນລາຍຂອງຮ້ານ "${updated.shopName}" ແລ້ວ!`,
    account: { ...updated, pinHash: '' },
  };
}

export async function adminToggleShopChat(
  targetPhoneRaw: string,
  allow: boolean
): Promise<{ success: boolean; message: string; account?: UserAccount }> {
  const cleanPhone = cleanPhoneNumber(targetPhoneRaw);
  if (cleanPhone === PRIMARY_ADMIN_PHONE) {
    return { success: false, message: 'ຮ້ານຄ້າຫຼັກມີສິດເຂົ້າເຖິງຫ້ອງແຊັດຢູ່ສະເໝີ' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; account: UserAccount }>(
      'admin_toggle_flag',
      { targetPhone: cleanPhone, allowChatRoom: allow },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.account) {
      return {
        success: true,
        message: allow
          ? `ເປີດສິດຫ້ອງແຊັດໃຫ້ຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`
          : `ປິດສິດຫ້ອງແຊັດຂອງຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`,
        account: edgeRes.data.account,
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };
  const updated = { ...row.account, allowChatRoom: allow };
  const { error } = await supabase.from('notes').update({ content: JSON.stringify(updated) }).eq('id', row.id);
  if (error) return { success: false, message: 'ບໍ່ສາມາດບັນທຶກສິດຫ້ອງແຊັດໄດ້' };
  return {
    success: true,
    message: allow
      ? `ເປີດສິດຫ້ອງແຊັດໃຫ້ຮ້ານ "${updated.shopName}" ແລ້ວ!`
      : `ປິດສິດຫ້ອງແຊັດຂອງຮ້ານ "${updated.shopName}" ແລ້ວ!`,
    account: { ...updated, pinHash: '' },
  };
}

export async function adminToggleShopStockCatalog(
  targetPhoneRaw: string,
  allow: boolean
): Promise<{ success: boolean; message: string; account?: UserAccount }> {
  const cleanPhone = cleanPhoneNumber(targetPhoneRaw);
  if (cleanPhone === PRIMARY_ADMIN_PHONE) {
    return { success: false, message: 'ຮ້ານຄ້າຫຼັກເປີດໃຊ້ລິ້ງສິນຄ້າໃນສາງຢູ່ສະເໝີ' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; account: UserAccount }>(
      'admin_toggle_flag',
      { targetPhone: cleanPhone, allowStockCatalog: allow },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok' && edgeRes.data.account) {
      return {
        success: true,
        message: allow
          ? `ເປີດສິດລິ້ງສິນຄ້າໃນສາງໃຫ້ຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`
          : `ປິດສິດລິ້ງສິນຄ້າໃນສາງຂອງຮ້ານ "${edgeRes.data.account.shopName}" ແລ້ວ!`,
        account: edgeRes.data.account,
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };
  const updated = { ...row.account, allowStockCatalog: allow };
  const { error } = await supabase.from('notes').update({ content: JSON.stringify(updated) }).eq('id', row.id);
  if (error) return { success: false, message: 'ບໍ່ສາມາດບັນທຶກສິດລິ້ງສິນຄ້າໃນສາງໄດ້' };
  return {
    success: true,
    message: allow
      ? `ເປີດສິດລິ້ງສິນຄ້າໃນສາງໃຫ້ຮ້ານ "${updated.shopName}" ແລ້ວ!`
      : `ປິດສິດລິ້ງສິນຄ້າໃນສາງຂອງຮ້ານ "${updated.shopName}" ແລ້ວ!`,
    account: { ...updated, pinHash: '' },
  };
}

export async function isStockCatalogAllowedForShop(shopSlugRaw: string): Promise<boolean> {
  const cleanSlug = (shopSlugRaw || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (
    !cleanSlug ||
    cleanSlug === 'namfon' ||
    cleanSlug === 'main_settings' ||
    cleanSlug === '2055796816' ||
    cleanSlug === '02055796816'
  ) {
    return true;
  }

  try {
    const edgeRes = await callAuthSessionEdge<{ ok: true; allowed: boolean }>(
      'check_stock_catalog_allowed',
      { shopSlug: cleanSlug },
      { token: SUPABASE_ANON_KEY }
    );
    if (edgeRes.kind === 'ok' && typeof edgeRes.data.allowed === 'boolean') {
      return edgeRes.data.allowed;
    }
    const accounts = await listAllShopAccounts();
    const matched = accounts.find((a) => a.shopSlug === cleanSlug);
    return matched?.allowStockCatalog === true;
  } catch {
    return false;
  }
}

export async function isStorefrontAllowedForShop(shopSlugRaw: string): Promise<boolean> {
  const cleanSlug = (shopSlugRaw || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (
    !cleanSlug ||
    cleanSlug === 'namfon' ||
    cleanSlug === 'main_settings' ||
    cleanSlug === '2055796816' ||
    cleanSlug === '02055796816'
  ) {
    return true;
  }

  try {
    const edgeRes = await callAuthSessionEdge<{ ok: true; allowed: boolean }>(
      'check_storefront_allowed',
      { shopSlug: cleanSlug },
      { token: SUPABASE_ANON_KEY }
    );
    if (edgeRes.kind === 'ok' && typeof edgeRes.data.allowed === 'boolean') {
      return edgeRes.data.allowed;
    }
    const accounts = await listAllShopAccounts();
    const matched = accounts.find((a) => a.shopSlug === cleanSlug);
    return matched?.allowStorefront === true;
  } catch {
    return false;
  }
}

export async function adminUpdateShopQuota(params: {
  targetPhoneRaw: string;
  dbLimitMb: number;
  imgLimitMb: number;
  excessFeeLak: number;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
  planExpiresAt?: string | null;
}): Promise<{ success: boolean; message: string; account?: UserAccount }> {
  const cleanPhone = cleanPhoneNumber(params.targetPhoneRaw);
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true; account?: UserAccount }>(
      'admin_update_quota',
      {
        targetPhone: cleanPhone,
        dbLimitMb: params.dbLimitMb,
        imgLimitMb: params.imgLimitMb,
        excessFeeLak: params.excessFeeLak,
        ...(params.monthlyOrderLimit !== undefined
          ? { monthlyOrderLimit: Math.max(0, Math.round(params.monthlyOrderLimit)) }
          : {}),
        ...(params.monthlyPriceLak !== undefined
          ? { monthlyPriceLak: Math.max(0, params.monthlyPriceLak) }
          : {}),
        ...(params.planExpiresAt !== undefined ? { planExpiresAt: params.planExpiresAt } : {}),
      },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('storageQuotaUpdated'));
      }
      return {
        success: true,
        message: 'ອັບເດດແພັກເກັດອໍເດີ & ລາຄາຂອງຮ້ານຄ້າຮຽບຮ້ອຍແລ້ວ!',
      };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };

  const updated = {
    ...row.account,
    dbLimitMb: params.dbLimitMb,
    imgLimitMb: params.imgLimitMb,
    excessFeeLak: params.excessFeeLak,
    ...(params.monthlyOrderLimit !== undefined ? { monthlyOrderLimit: params.monthlyOrderLimit } : {}),
    ...(params.monthlyPriceLak !== undefined ? { monthlyPriceLak: params.monthlyPriceLak } : {}),
  };
  const { error } = await supabase.from('notes').update({ content: JSON.stringify(updated) }).eq('id', row.id);
  if (error) {
    return { success: false, message: 'ບໍ່ສາມາດບັນທຶກແພັກເກັດຮ້ານຄ້າໄດ້' };
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('storageQuotaUpdated'));
  }
  return {
    success: true,
    message: 'ອັບເດດແພັກເກັດອໍເດີ & ລາຄາຂອງຮ້ານຄ້າຮຽບຮ້ອຍແລ້ວ!',
    account: { ...updated, pinHash: '' },
  };
}

export async function getShopQuotaConfig(shopSlugRaw: string): Promise<{
  dbLimitMb: number;
  imgLimitMb: number;
  excessFeeLak: number;
  monthlyOrderLimit: number;
  monthlyPriceLak: number;
  planExpiresAt: string | null;
  isPrimary: boolean;
}> {
  const cleanSlug = (shopSlugRaw || 'namfon').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const isPrimary =
    !cleanSlug ||
    cleanSlug === 'namfon' ||
    cleanSlug === 'main_settings' ||
    cleanSlug === '2055796816' ||
    cleanSlug === '02055796816';

  const defaultCfg = {
    dbLimitMb: isPrimary ? 500 : 50,
    imgLimitMb: isPrimary ? 1000 : 100,
    excessFeeLak: isPrimary ? 0 : 50000,
    monthlyOrderLimit: 0,
    monthlyPriceLak: 0,
    planExpiresAt: null as string | null,
    isPrimary,
  };

  try {
    const existingJwt = getAdminSessionJwt();
    if (existingJwt) {
      const edgeRes = await callAuthSessionEdge<{
        ok: true;
        quota: {
          dbLimitMb: number;
          imgLimitMb: number;
          excessFeeLak: number;
          monthlyOrderLimit?: number;
          monthlyPriceLak?: number;
          planExpiresAt?: string | null;
          isPrimary: boolean;
        };
      }>('get_shop_quota', {}, { token: existingJwt });
      if (edgeRes.kind === 'ok' && edgeRes.data.quota) {
        return {
          ...defaultCfg,
          ...edgeRes.data.quota,
          monthlyOrderLimit: Math.max(0, Number(edgeRes.data.quota.monthlyOrderLimit || 0)),
          monthlyPriceLak: Math.max(0, Number(edgeRes.data.quota.monthlyPriceLak || 0)),
          planExpiresAt: isPrimary ? null : (edgeRes.data.quota.planExpiresAt || null),
        };
      }
    }
    const accounts = await listAllShopAccounts();
    const matched = accounts.find((a) =>
      isPrimary ? a.shopSlug === 'namfon' || a.phone === PRIMARY_ADMIN_PHONE : a.shopSlug === cleanSlug
    );
    if (matched) {
      return {
        dbLimitMb: Number(matched.dbLimitMb) || defaultCfg.dbLimitMb,
        imgLimitMb: Number(matched.imgLimitMb) || defaultCfg.imgLimitMb,
        excessFeeLak: matched.excessFeeLak !== undefined ? Number(matched.excessFeeLak) : defaultCfg.excessFeeLak,
        monthlyOrderLimit: isPrimary ? 0 : Math.max(0, Number(matched.monthlyOrderLimit || 0)),
        monthlyPriceLak: isPrimary ? 0 : Math.max(0, Number(matched.monthlyPriceLak || 0)),
        planExpiresAt: isPrimary ? null : (matched.planExpiresAt || null),
        isPrimary,
      };
    }
  } catch {}

  return defaultCfg;
}

export async function fetchShopMonthlyOrderStats(shopSlugRaw?: string): Promise<{
  ok: boolean;
  shopSlug: string;
  year: number;
  month: number;
  todayDay: number;
  daysInMonth: number;
  todayOrders: number;
  monthOrders: number;
  dailyCounts: Record<number, number>;
} | null> {
  const existingJwt = getAdminSessionJwt();
  if (!existingJwt) return null;
  const edgeRes = await callAuthSessionEdge<{
    ok: true;
    shopSlug: string;
    year: number;
    month: number;
    todayDay: number;
    daysInMonth: number;
    todayOrders: number;
    monthOrders: number;
    dailyCounts: Record<number, number>;
  }>(
    'shop_monthly_order_stats',
    shopSlugRaw ? { shopSlug: shopSlugRaw } : {},
    { token: existingJwt }
  );
  if (edgeRes.kind === 'ok' && edgeRes.data?.ok) {
    return edgeRes.data;
  }
  return null;
}

export async function adminResetShopPin(
  targetPhoneRaw: string,
  newPinRaw: string
): Promise<{ success: boolean; message: string }> {
  const cleanPhone = cleanPhoneNumber(targetPhoneRaw);
  const cleanPin = (newPinRaw || '').replace(/\D/g, '');
  if (cleanPin.length < 4 || cleanPin.length > 6) {
    return { success: false, message: 'ລະຫັດ PIN ໃໝ່ຕ້ອງເປັນຕົວເລກ 4 ຫາ 6 ຕົວ' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true }>(
      'admin_reset_pin',
      { targetPhone: cleanPhone, newPin: cleanPin },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok') {
      return { success: true, message: 'ປ່ຽນລະຫັດ PIN ຂອງຮ້ານຄ້າຮຽບຮ້ຍແລ້ວ!' };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };
  const newHash = await hashPin(cleanPin, `preorder_salt_${cleanPhone}_`);
  const updated = { ...row.account, pinHash: newHash };
  const { error } = await supabase.from('notes').update({ content: JSON.stringify(updated) }).eq('id', row.id);
  if (error) return { success: false, message: 'ບໍ່ສາມາດບັນທຶກລະຫັດ PIN ໃໝ່ໄດ້' };
  return { success: true, message: 'ປ່ຽນລະຫັດ PIN ຂອງຮ້ານຄ້າຮຽບຮ້ຍແລ້ວ!' };
}

export async function deleteShopAccount(
  targetPhoneRaw: string
): Promise<{ success: boolean; message: string }> {
  const cleanPhone = cleanPhoneNumber(targetPhoneRaw);
  if (cleanPhone === PRIMARY_ADMIN_PHONE) {
    return { success: false, message: 'ບໍ່ສາມາດລຶບບັນຊີຮ້ານຄ້າຫຼັກຂອງຜູ້ດູແລລະບົບໄດ້' };
  }
  const existingJwt = getAdminSessionJwt();
  if (existingJwt) {
    const edgeRes = await callAuthSessionEdge<{ ok: true }>(
      'delete_shop',
      { targetPhone: cleanPhone },
      { token: existingJwt }
    );
    if (edgeRes.kind === 'ok') {
      return { success: true, message: 'ລຶບບັນຊີຮ້ານຄ້າອອກຈາກລະບົບຮຽບຮ້ຍແລ້ວ' };
    }
    if (edgeRes.kind === 'rejected') {
      return { success: false, message: edgeRes.error };
    }
  }
  const row = await fetchOwnerNoteRow(cleanPhone);
  if (!row) return { success: false, message: 'ບໍ່ພົບບັນຊີຮ້ານຄ້າ' };
  const { error } = await supabase.from('notes').delete().eq('id', row.id);
  if (error) return { success: false, message: 'ເກີດຂໍ້ຜິດພາດໃນການລຶບບັນຊີຮ້ານຄ້າ' };
  return { success: true, message: 'ລຶບບັນຊີຮ້ານຄ້າອອກຈາກລະບົບຮຽບຮ້ຍແລ້ວ' };
}

export async function getAdminContactPhone(): Promise<string> {
  return PRIMARY_ADMIN_PHONE;
}

export async function isShopSlugTaken(slugRaw: string, excludePhoneRaw?: string): Promise<boolean> {
  const cleanSlug = (slugRaw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!cleanSlug) return false;
  try {
    const excl = cleanPhoneNumber(excludePhoneRaw || '');
    const accounts = await listAllShopAccounts();
    return accounts.some((a) => a.shopSlug === cleanSlug && (!excl || a.phone !== excl));
  } catch {
    return false;
  }
}

// ── Single-Use Shop Invite Links & Gmail OTP Registration / Password Reset ──

export async function listShopInvites(): Promise<{
  success: boolean;
  invites: ShopInviteSummary[];
  error?: string;
}> {
  const existingJwt = getAdminSessionJwt();
  if (!existingJwt) {
    return { success: false, invites: [], error: 'ກະລຸນາອອກຈາກລະບົບແລ້ວເຂົ້າສູ່ລະບົບໃໝ່ເພື່ອໃຊ້ຟີເຈີນີ້' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; invites: ShopInviteSummary[] }>(
    'list_shop_invites',
    {},
    { token: existingJwt, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return { success: true, invites: Array.isArray(edgeRes.data.invites) ? edgeRes.data.invites : [] };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, invites: [], error: edgeRes.error };
  }
  return { success: false, invites: [], error: 'ບໍ່ສາມາດເຊື່ອມຕໍ່ເຊີບເວີ Auth Session ໄດ້' };
}

export async function createShopInvite(params: {
  note?: string;
  allowStorefront?: boolean;
  allowChatRoom?: boolean;
  allowStockCatalog?: boolean;
  dbLimitMb?: number;
  imgLimitMb?: number;
  excessFeeLak?: number;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
  expiresInHours?: number;
}): Promise<{ success: boolean; invite?: ShopInviteSummary; error?: string }> {
  const existingJwt = getAdminSessionJwt();
  if (!existingJwt) {
    return { success: false, error: 'ກະລຸນາອອກຈາກລະບົບແລ້ວເຂົ້າສູ່ລະບົບໃໝ່ກ່ອນສ້າງລິ້ງເຊີນ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; invite: ShopInviteSummary }>(
    'create_shop_invite',
    {
      note: params.note || '',
      allowStorefront: Boolean(params.allowStorefront),
      allowChatRoom: Boolean(params.allowChatRoom),
      allowStockCatalog: Boolean(params.allowStockCatalog),
      dbLimitMb: Math.max(1, Number(params.dbLimitMb) || 50),
      imgLimitMb: Math.max(1, Number(params.imgLimitMb) || 100),
      excessFeeLak: Math.max(0, Number(params.excessFeeLak ?? 50000)),
      monthlyOrderLimit: Math.max(0, Math.round(Number(params.monthlyOrderLimit) || 0)),
      monthlyPriceLak: Math.max(0, Number(params.monthlyPriceLak) || 0),
      expiresInHours: Math.min(720, Math.max(1, Number(params.expiresInHours) || 72)),
    },
    { token: existingJwt, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok' && edgeRes.data.invite) {
    return { success: true, invite: edgeRes.data.invite };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດສ້າງລິ້ງເຊີນໄດ້ ກະລຸນາກວດສອບການຕັ້ງຄ່າ Supabase Edge Function' };
}

export async function revokeShopInvite(
  token: string
): Promise<{ success: boolean; invite?: ShopInviteSummary; error?: string }> {
  const existingJwt = getAdminSessionJwt();
  if (!existingJwt) {
    return { success: false, error: 'Unauthorized' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; invite: ShopInviteSummary }>(
    'revoke_shop_invite',
    { token },
    { token: existingJwt, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return { success: true, invite: edgeRes.data.invite };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດຍົກເລີກລິ້ງເຊີນໄດ້' };
}

export async function checkShopInvite(
  inviteToken: string
): Promise<{
  valid: boolean;
  invite?: PublicInviteDetails;
  usedActiveShop?: { shopSlug: string; shopName: string };
  error?: string;
}> {
  const token = String(inviteToken || '').trim();
  if (!token) {
    return { valid: false, error: 'ບໍ່ພົບລະຫັດລິ້ງເຊີນ (Invite Token)' };
  }
  const edgeRes = await callAuthSessionEdge<{
    ok: true;
    state?: string;
    invite?: PublicInviteDetails;
    shopSlug?: string;
    shopName?: string;
  }>(
    'check_shop_invite',
    { inviteToken: token },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    if (edgeRes.data.state === 'used_active' && edgeRes.data.shopSlug) {
      return {
        valid: false,
        usedActiveShop: {
          shopSlug: edgeRes.data.shopSlug,
          shopName: edgeRes.data.shopName || edgeRes.data.shopSlug,
        },
      };
    }
    if (edgeRes.data.invite) {
      return { valid: true, invite: edgeRes.data.invite };
    }
  }
  if (edgeRes.kind === 'rejected') {
    return { valid: false, error: edgeRes.error };
  }
  return { valid: false, error: 'ບໍ່ສາມາດກວດສອບລິ້ງເຊີນໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function sendRegisterOtp(
  inviteToken: string,
  emailRaw: string
): Promise<{ success: boolean; cooldownSec?: number; expireMinutes?: number; error?: string }> {
  const email = normalizeEmailInput(emailRaw);
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; cooldownSec?: number; expireMinutes?: number }>(
    'send_register_otp',
    { inviteToken: String(inviteToken || '').trim(), email },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return {
      success: true,
      cooldownSec: edgeRes.data.cooldownSec || 60,
      expireMinutes: edgeRes.data.expireMinutes || 10,
    };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດສົ່ງລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function verifyRegisterOtp(
  inviteToken: string,
  emailRaw: string,
  otpRaw: string
): Promise<{ success: boolean; error?: string }> {
  const email = normalizeEmailInput(emailRaw);
  const otp = normalizeOtpCode(otpRaw);
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  if (otp.length !== 6) {
    return { success: false, error: 'ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true }>(
    'verify_register_otp',
    { inviteToken: String(inviteToken || '').trim(), email, otp },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return { success: true };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດກວດສອບລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function completeShopRegistration(params: {
  inviteToken: string;
  shopName: string;
  shopSlug?: string;
  ownerName: string;
  phone: string;
  email: string;
  otp: string;
  password: string;
}): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
  const phone = cleanPhoneNumber(params.phone);
  const email = normalizeEmailInput(params.email);
  const otp = normalizeOtpCode(params.otp);
  const password = normalizeAuthSecret(params.password);

  if (params.shopName.trim().length < 2) {
    return { success: false, error: 'ກະລຸນາໃສ່ຊື່ຮ້ານຄ້າ' };
  }
  if (params.ownerName.trim().length < 2) {
    return { success: false, error: 'ກະລຸນາໃສ່ຊື່ເຈົ້າຂອງຮ້ານ' };
  }
  if (phone.length < 8) {
    return { success: false, error: 'ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)' };
  }
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  if (otp.length !== 6) {
    return { success: false, error: 'ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກ' };
  }
  if (!isValidNewPassword(password)) {
    return { success: false, error: 'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ' };
  }

  const edgeRes = await callAuthSessionEdge<{ ok: true; token: string; account: UserAccount }>(
    'complete_shop_registration',
    {
      inviteToken: String(params.inviteToken || '').trim(),
      shopName: params.shopName.trim(),
      shopSlug: (params.shopSlug || '').trim(),
      ownerName: params.ownerName.trim(),
      phone,
      email,
      otp,
      password,
    },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );

  if (edgeRes.kind === 'ok' && edgeRes.data.token && edgeRes.data.account) {
    setAdminSessionJwt(edgeRes.data.token);
    syncSupabaseRealtimeAuth(edgeRes.data.token);
    return { success: true, account: edgeRes.data.account };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ສະໝັກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ' };
}

export async function sendPasswordResetOtp(
  emailRaw: string
): Promise<{ success: boolean; cooldownSec?: number; expireMinutes?: number; error?: string }> {
  const email = normalizeEmailInput(emailRaw);
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; cooldownSec?: number; expireMinutes?: number }>(
    'send_reset_otp',
    { email },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return {
      success: true,
      cooldownSec: edgeRes.data.cooldownSec || 60,
      expireMinutes: edgeRes.data.expireMinutes || 10,
    };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດສົ່ງລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function resetPasswordWithOtp(params: {
  email: string;
  otp: string;
  newPassword: string;
}): Promise<{ success: boolean; phone?: string; message?: string; error?: string }> {
  const email = normalizeEmailInput(params.email);
  const otp = normalizeOtpCode(params.otp);
  const newPassword = normalizeAuthSecret(params.newPassword);

  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  if (otp.length !== 6) {
    return { success: false, error: 'ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກ' };
  }
  if (!isValidNewPassword(newPassword)) {
    return { success: false, error: 'ລະຫັດຜ່ານໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ' };
  }

  const edgeRes = await callAuthSessionEdge<{ ok: true; phone?: string; message?: string }>(
    'reset_password_with_otp',
    { email, otp, newPassword },
    { token: SUPABASE_ANON_KEY, bypassUnavailableCache: true }
  );

  if (edgeRes.kind === 'ok') {
    return {
      success: true,
      phone: edgeRes.data.phone,
      message: edgeRes.data.message || 'ຕັ້ງລະຫັດຜ່ານໃໝ່ສຳເລັດແລ້ວ!',
    };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ຣີເຊັດລະຫັດຜ່ານບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' };
}

export const DEMO_SHOP_CONFIG = {
  shopSlug: 'demo_shop',
  shopName: 'ຮ້ານທົດລອງ (Demo)',
  phone: '2099990000',
  displayPhone: '020 9999 0000',
  pin: '123456',
  email: 'demo@preorder.app',
} as const;

export async function setupOrResetDemoShop(): Promise<{
  success: boolean;
  account?: UserAccount;
  seededCounts?: { orders: number; stocks: number; wallets: number };
  error?: string;
}> {
  const edgeRes = await callAuthSessionEdge<{
    ok: true;
    account: UserAccount;
    seeded?: { orders?: unknown[]; stocks?: unknown[]; wallets?: unknown[] };
  }>('setup_or_reset_demo_shop', {}, { bypassUnavailableCache: true });

  if (edgeRes.kind === 'ok' && edgeRes.data.account) {
    return {
      success: true,
      account: edgeRes.data.account,
      seededCounts: {
        orders: Array.isArray(edgeRes.data.seeded?.orders) ? edgeRes.data.seeded!.orders!.length : 0,
        stocks: Array.isArray(edgeRes.data.seeded?.stocks) ? edgeRes.data.seeded!.stocks!.length : 0,
        wallets: Array.isArray(edgeRes.data.seeded?.wallets) ? edgeRes.data.seeded!.wallets!.length : 0,
      },
    };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດສ້າງ ຫຼື ຣີເຊັດບັນຊີ Demo ໄດ້ ກະລຸນາລອງໃໝ່' };
}

/**
 * Returns true when an authenticated shop owner (primary admin OR sub-shop) is on a legacy account
 * that has not yet registered a verified Gmail address or owner name.
 * Never prompts staff accounts, the protected Demo Shop, or when the primary admin is impersonating another shop.
 */
export function needsAccountSecurityUpgrade(account?: UserAccount | null): boolean {
  if (!account) return false;
  if (account.isStaff) return false;
  if (account.shopSlug === DEMO_SHOP_CONFIG.shopSlug) return false;
  const isImpersonatingSubShop =
    account.superAdminOriginPhone === PRIMARY_ADMIN_PHONE && account.shopSlug !== 'namfon';
  if (isImpersonatingSubShop) return false;
  const hasEmail = Boolean((account.email || '').trim());
  const hasOwner = Boolean((account.ownerName || '').trim());
  return !hasEmail || !hasOwner;
}

export async function sendAccountUpgradeOtp(
  emailRaw: string
): Promise<{ success: boolean; cooldownSec?: number; expireMinutes?: number; error?: string }> {
  const email = normalizeEmailInput(emailRaw);
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true; cooldownSec?: number; expireMinutes?: number }>(
    'send_upgrade_email_otp',
    { email },
    { bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return {
      success: true,
      cooldownSec: edgeRes.data.cooldownSec || 60,
      expireMinutes: edgeRes.data.expireMinutes || 10,
    };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດສົ່ງລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function verifyAccountUpgradeOtp(
  emailRaw: string,
  otpRaw: string
): Promise<{ success: boolean; error?: string }> {
  const email = normalizeEmailInput(emailRaw);
  const otp = normalizeOtpCode(otpRaw);
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  if (otp.length !== 6) {
    return { success: false, error: 'ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ' };
  }
  const edgeRes = await callAuthSessionEdge<{ ok: true }>(
    'verify_upgrade_email_otp',
    { email, otp },
    { bypassUnavailableCache: true }
  );
  if (edgeRes.kind === 'ok') {
    return { success: true };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ບໍ່ສາມາດກວດສອບ OTP ໄດ້ ກະລຸນາລອງໃໝ່' };
}

export async function completeAccountSecurityUpgrade(params: {
  ownerName: string;
  shopName?: string;
  email: string;
  otp: string;
  newPassword?: string;
}): Promise<{ success: boolean; account?: UserAccount; error?: string }> {
  const ownerName = (params.ownerName || '').trim();
  const shopName = (params.shopName || '').trim();
  const email = normalizeEmailInput(params.email);
  const otp = normalizeOtpCode(params.otp);
  const newPassword = (params.newPassword || '').trim() ? normalizeAuthSecret(params.newPassword || '') : '';

  if (ownerName.length < 2) {
    return { success: false, error: 'ກະລຸນາໃສ່ຊື່ເຈົ້າຂອງຮ້ານ' };
  }
  if (!isValidEmailAddress(email)) {
    return { success: false, error: 'ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ' };
  }
  if (otp.length !== 6) {
    return { success: false, error: 'ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ' };
  }
  if (newPassword && !isValidNewPassword(newPassword)) {
    return { success: false, error: 'ລະຫັດຜ່ານໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ' };
  }

  const edgeRes = await callAuthSessionEdge<{ ok: true; token: string; account: UserAccount }>(
    'complete_account_security_upgrade',
    {
      ownerName,
      ...(shopName ? { shopName } : {}),
      email,
      otp,
      ...(newPassword ? { newPassword } : {}),
    },
    { bypassUnavailableCache: true }
  );

  if (edgeRes.kind === 'ok' && edgeRes.data.token && edgeRes.data.account) {
    setAdminSessionJwt(edgeRes.data.token);
    syncSupabaseRealtimeAuth(edgeRes.data.token);
    return { success: true, account: edgeRes.data.account };
  }
  if (edgeRes.kind === 'rejected') {
    return { success: false, error: edgeRes.error };
  }
  return { success: false, error: 'ອັບເດດຂໍ້ມູນຄວາມປອດໄພບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່' };
}
