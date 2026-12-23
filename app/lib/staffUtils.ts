'use client';

// app/lib/staffUtils.ts
// Staff Management (via server-verified auth-session Edge Function), Role-Based Access Control,
// Order Attribution, and Payroll-to-Company-Cost Integration (multi-shop isolated).

import { supabase } from '@/app/lib/supabase';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { getAdminSessionJwt } from '@/app/lib/sessionToken';
import { getCloudflareMigrationFlags, getCloudflareAuthSessionUrl } from '@/app/lib/cloudflareBackendFlags';
import {
  cleanPhoneNumber,
  hashPin,
  UserAccount,
  StaffRole,
  StaffPermissions,
} from '@/app/lib/authUtils';

const STAFF_AUTH_URL = (() => {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}/functions/v1/auth-session` : '';
})();
const CF_STAFF_AUTH_URL = getCloudflareAuthSessionUrl();
const USE_CF_STAFF_AUTH = getCloudflareMigrationFlags().auth && Boolean(CF_STAFF_AUTH_URL);
const STAFF_ANON_KEY = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

async function callStaffEdge<T = any>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ kind: 'ok'; data: T } | { kind: 'rejected'; error: string } | { kind: 'unavailable' }> {
  const jwt = getAdminSessionJwt();
  if (!jwt || (!STAFF_AUTH_URL && !CF_STAFF_AUTH_URL) || !STAFF_ANON_KEY) return { kind: 'unavailable' };
  const endpoints = USE_CF_STAFF_AUTH && CF_STAFF_AUTH_URL
    ? [CF_STAFF_AUTH_URL, ...(STAFF_AUTH_URL ? [STAFF_AUTH_URL] : [])]
    : STAFF_AUTH_URL
      ? [STAFF_AUTH_URL]
      : [];
  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: STAFF_ANON_KEY,
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({ action, ...payload }),
        },
        10_000
      );
      if (res.status === 404 || res.status >= 500) continue;
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) return { kind: 'ok', data: data as T };
      return { kind: 'rejected', error: data?.error || `HTTP ${res.status}` };
    } catch {
      continue;
    }
  }
  return { kind: 'unavailable' };
}
import {
  getCurrentShopSlug,
  filterWalletsForCurrentShop,
  safeInsertWithShop,
} from '@/app/lib/shopFilter';

export type { StaffRole, StaffPermissions };

export interface StaffMember {
  id: string;
  shopSlug: string;
  shopName: string;
  name: string;
  phone: string;
  pinHash: string;
  role: StaffRole;
  status: 'active' | 'paused';
  baseSalary: number;
  commissionPerOrder: number;
  commissionPercent: number;
  bankInfo?: string;
  startDate?: string;
  notes?: string;
  permissions: StaffPermissions;
  createdAt: string;
  updatedAt?: string;
}

export type PayrollRecordType = 'salary' | 'advance' | 'bonus' | 'deduction';

export interface StaffPayrollRecord {
  id: string;
  staffId: string;
  staffName: string;
  shopSlug: string;
  type: PayrollRecordType;
  month: string; // YYYY-MM
  amount: number;
  note: string;
  walletId?: string;
  transactionId?: string;
  recordedToCompanyCost?: boolean;
  paidBy?: string;
  createdAt: string;
}

export const OWNER_FULL_PERMISSIONS: StaffPermissions = {
  canViewCostProfit: true,
  canViewWallet: true,
  canViewDashboard: true,
  canDeleteOrder: true,
  canManageStock: true,
  canManageExpenses: true,
  canManageAgents: true,
  canEditOtherOrders: true,
};

export function getDefaultPermissionsForRole(role: StaffRole): StaffPermissions {
  if (role === 'manager') {
    return {
      canViewCostProfit: true,
      canViewWallet: false,
      canViewDashboard: true,
      canDeleteOrder: true,
      canManageStock: true,
      canManageExpenses: true,
      canManageAgents: true,
      canEditOtherOrders: true,
    };
  }
  if (role === 'warehouse') {
    return {
      canViewCostProfit: false,
      canViewWallet: false,
      canViewDashboard: false,
      canDeleteOrder: false,
      canManageStock: true,
      canManageExpenses: false,
      canManageAgents: false,
      canEditOtherOrders: false,
    };
  }
  return {
    canViewCostProfit: false,
    canViewWallet: false,
    canViewDashboard: false,
    canDeleteOrder: false,
    canManageStock: false,
    canManageExpenses: false,
    canManageAgents: false,
    canEditOtherOrders: false,
  };
}

export const STAFF_ROLE_META: Record<
  StaffRole,
  { label: string; shortLabel: string; badgeCls: string; desc: string }
> = {
  sales: {
    label: 'ແອັດມິນຂາຍ / ຕອບລູກຄ້າ',
    shortLabel: 'ແອັດມິນຂາຍ',
    badgeCls:
      'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-500/30',
    desc: 'ສ້າງອໍເດີ, ສົ່ງບິນ, COD, ຕອບລູກຄ້າ (ເຊື່ອງຕົ້ນທຶນ-ກຳໄລ & ກະເປົາ)',
  },
  warehouse: {
    label: 'ຝ່າຍສາງ / ແພັກເຄື່ອງ',
    shortLabel: 'ຝ່າຍສາງ',
    badgeCls:
      'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30',
    desc: 'ຈັດການສາງສິນຄ້າ, ອັບເດດເຄື່ອງມາຮອດ, ໃບບິນຂົນສົ່ງ (ເຊື່ອງຕົ້ນທຶນ-ກຳໄລ)',
  },
  manager: {
    label: 'ຜູ້ຈັດການຮ້ານ',
    shortLabel: 'ຜູ້ຈັດການ',
    badgeCls:
      'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-500/30',
    desc: 'ເບິ່ງລາຍງານ, ຈັດການອໍເດີ, ສາງ, ລາຍຈ່າຍ & ຕົວແທນໄດ້ເກືອບຄົບ',
  },
};

export function getEffectivePermissions(user?: UserAccount | null): StaffPermissions {
  if (!user || !user.isStaff) {
    return OWNER_FULL_PERMISSIONS;
  }
  return {
    ...getDefaultPermissionsForRole(user.staffRole || 'sales'),
    ...(user.staffPermissions || {}),
  };
}

export function isStaffUser(user?: UserAccount | null): boolean {
  return Boolean(user?.isStaff);
}

function rosterKey(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  return `___STAFF_ROSTER_${slug}___`;
}

function staffLoginKey(phone: string): string {
  return `___STAFF_LOGIN_${cleanPhoneNumber(phone)}___`;
}

function payrollKey(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  return `___STAFF_PAYROLL_${slug}___`;
}

async function upsertNoteByTitle(title: string, payload: any): Promise<boolean> {
  try {
    const content = JSON.stringify(payload);
    const { data: existing } = await supabase
      .from('notes')
      .select('id')
      .eq('title', title)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase
        .from('notes')
        .update({ content })
        .eq('id', existing.id);
      return !error;
    } else {
      const { error } = await supabase.from('notes').insert([{ title, content }]);
      return !error;
    }
  } catch (e) {
    console.error('upsertNoteByTitle error:', title, e);
    return false;
  }
}

async function upsertPayrollNote(title: string, payload: any, _shopSlug: string): Promise<boolean> {
  return upsertNoteByTitle(title, payload);
}

function normalizeStaffRoster(rawList: any[], fallbackSlug: string): StaffMember[] {
  return (Array.isArray(rawList) ? rawList : []).map((m: any) => ({
    id: String(m.id || ''),
    shopSlug: String(m.shopSlug || fallbackSlug),
    shopName: String(m.shopName || 'PreOrder'),
    name: String(m.name || ''),
    phone: cleanPhoneNumber(m.phone || ''),
    pinHash: '',
    role: (['sales', 'warehouse', 'manager'].includes(m.role) ? m.role : 'sales') as StaffRole,
    status: m.status === 'paused' ? 'paused' : 'active',
    baseSalary: Number(m.baseSalary) || 0,
    commissionPerOrder: Number(m.commissionPerOrder) || 0,
    commissionPercent: Number(m.commissionPercent) || 0,
    bankInfo: m.bankInfo || '',
    startDate: m.startDate || '',
    notes: m.notes || '',
    permissions: {
      ...getDefaultPermissionsForRole((m.role || 'sales') as StaffRole),
      ...(m.permissions || {}),
    },
    createdAt: m.createdAt || new Date().toISOString(),
    updatedAt: m.updatedAt,
  }));
}

// ── Roster CRUD (Server-verified auth-session Edge Function with legacy fallback) ──
export async function fetchStaffRoster(shopSlug?: string): Promise<StaffMember[]> {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const edgeRes = await callStaffEdge<{ ok: true; roster: any[] }>('staff_list');
  if (edgeRes.kind === 'ok') {
    return normalizeStaffRoster(edgeRes.data.roster || [], slug);
  }
  try {
    const { data } = await supabase
      .from('notes')
      .select('content')
      .eq('title', rosterKey(slug))
      .maybeSingle();
    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) {
        return normalizeStaffRoster(parsed, slug);
      }
    }
  } catch {}
  return [];
}

export async function saveStaffMember(params: {
  existingId?: string;
  name: string;
  phone: string;
  pin?: string;
  role: StaffRole;
  status: 'active' | 'paused';
  baseSalary: number;
  commissionPerOrder: number;
  commissionPercent: number;
  bankInfo?: string;
  startDate?: string;
  notes?: string;
  permissions: StaffPermissions;
  shopSlug?: string;
  shopName?: string;
  ownerPhone?: string;
}): Promise<{ ok: boolean; error?: string; member?: StaffMember; roster?: StaffMember[] }> {
  const slug = (params.shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const sName =
    params.shopName ||
    (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') ||
    'PreOrder';
  const cleanPhone = cleanPhoneNumber(params.phone);

  if (!params.name.trim()) {
    return { ok: false, error: 'ກະລຸນາປ້ອນຊື່ພະນັກງານ' };
  }
  if (!cleanPhone || cleanPhone.length < 8) {
    return { ok: false, error: 'ກະລຸນາປ້ອນເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)' };
  }
  if (!params.existingId && (!params.pin || params.pin.length < 4)) {
    return { ok: false, error: 'ກະລຸນາຕັ້ງລະຫັດ PIN ຢ່າງໜ້ອຍ 4 ຕົວເລກ' };
  }
  if (params.pin && params.pin.length > 0 && params.pin.length < 4) {
    return { ok: false, error: 'ລະຫັດ PIN ຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວເລກ' };
  }

  const edgeRes = await callStaffEdge<{ ok: true; member?: any; roster?: any[] }>('staff_save', {
    existingId: params.existingId || '',
    name: params.name.trim(),
    phone: cleanPhone,
    pin: params.pin || '',
    role: params.role,
    status: params.status,
    baseSalary: Number(params.baseSalary) || 0,
    commissionPerOrder: Number(params.commissionPerOrder) || 0,
    commissionPercent: Number(params.commissionPercent) || 0,
    bankInfo: params.bankInfo || '',
    startDate: params.startDate || '',
    notes: params.notes || '',
    permissions: params.permissions,
    shopName: sName,
  });
  if (edgeRes.kind === 'ok') {
    const roster = normalizeStaffRoster(edgeRes.data.roster || [], slug);
    const member = edgeRes.data.member
      ? normalizeStaffRoster([edgeRes.data.member], slug)[0]
      : roster.find((m) => m.phone === cleanPhone);
    return { ok: true, member, roster };
  }
  if (edgeRes.kind === 'rejected') {
    return { ok: false, error: edgeRes.error };
  }

  // Read existing raw roster (preserving pinHash on edits)
  let rawList: any[] = [];
  try {
    const { data } = await supabase.from('notes').select('content').eq('title', rosterKey(slug)).maybeSingle();
    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) rawList = parsed;
    }
  } catch {}

  const duplicate = rawList.find(
    (m: any) => cleanPhoneNumber(m.phone || '') === cleanPhone && m.id !== params.existingId
  );
  if (duplicate) {
    return { ok: false, error: 'ເບີໂທລະສັບນີ້ມີໃນລາຍຊື່ພະນັກງານແລ້ວ' };
  }

  const prev = params.existingId ? rawList.find((m: any) => m.id === params.existingId) : null;
  if (prev && cleanPhoneNumber(prev.phone || '') !== cleanPhone) {
    await supabase.from('notes').delete().eq('title', staffLoginKey(prev.phone));
  }

  const pinHash = params.pin
    ? await hashPin(params.pin, `staff_salt_${cleanPhone}_`)
    : prev?.pinHash || '';
  const nowIso = new Date().toISOString();
  const memberObj: StaffMember = {
    id: params.existingId || `STF-${Date.now().toString(36).toUpperCase()}`,
    shopSlug: slug,
    shopName: sName,
    name: params.name.trim(),
    phone: cleanPhone,
    pinHash,
    role: params.role,
    status: params.status,
    baseSalary: Number(params.baseSalary) || 0,
    commissionPerOrder: Number(params.commissionPerOrder) || 0,
    commissionPercent: Number(params.commissionPercent) || 0,
    bankInfo: params.bankInfo || '',
    startDate: params.startDate || '',
    notes: params.notes || '',
    permissions: params.permissions,
    createdAt: prev?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const nextRaw = params.existingId
    ? rawList.map((m: any) => (m.id === params.existingId ? memberObj : m))
    : [...rawList, memberObj];

  const savedRoster = await upsertNoteByTitle(rosterKey(slug), nextRaw);
  if (!savedRoster) {
    return { ok: false, error: 'ບັນທຶກຂໍ້ມູນພະນັກງານບໍ່ສຳເລັດ' };
  }
  await upsertNoteByTitle(staffLoginKey(cleanPhone), {
    ...memberObj,
    ownerPhone: params.ownerPhone || '',
  });

  const roster = normalizeStaffRoster(nextRaw, slug);
  return { ok: true, member: roster.find((m) => m.id === memberObj.id), roster };
}

export async function toggleStaffStatus(
  staffId: string,
  shopSlug?: string
): Promise<{ ok: boolean; roster?: StaffMember[] }> {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const edgeRes = await callStaffEdge<{ ok: true; roster?: any[] }>('staff_toggle', { staffId });
  if (edgeRes.kind === 'ok') {
    return { ok: true, roster: normalizeStaffRoster(edgeRes.data.roster || [], slug) };
  }
  if (edgeRes.kind === 'rejected') return { ok: false };
  try {
    const { data } = await supabase.from('notes').select('content').eq('title', rosterKey(slug)).maybeSingle();
    const rawList: any[] = data?.content ? JSON.parse(data.content) : [];
    let targetPhone = '';
    let updatedMember: any = null;
    const nextRaw = rawList.map((m: any) => {
      if (m.id !== staffId) return m;
      targetPhone = m.phone;
      updatedMember = { ...m, status: m.status === 'paused' ? 'active' : 'paused', updatedAt: new Date().toISOString() };
      return updatedMember;
    });
    const saved = await upsertNoteByTitle(rosterKey(slug), nextRaw);
    if (!saved) return { ok: false };
    if (updatedMember && targetPhone) {
      await upsertNoteByTitle(staffLoginKey(targetPhone), updatedMember);
    }
    return { ok: true, roster: normalizeStaffRoster(nextRaw, slug) };
  } catch {
    return { ok: false };
  }
}

export async function resetStaffPin(
  staffId: string,
  newPin: string,
  shopSlug?: string
): Promise<{ ok: boolean; error?: string; roster?: StaffMember[] }> {
  if (!newPin || newPin.length < 4) {
    return { ok: false, error: 'ລະຫັດ PIN ຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວເລກ' };
  }
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const edgeRes = await callStaffEdge<{ ok: true; roster?: any[] }>('staff_reset_pin', { staffId, newPin });
  if (edgeRes.kind === 'ok') {
    return { ok: true, roster: normalizeStaffRoster(edgeRes.data.roster || [], slug) };
  }
  if (edgeRes.kind === 'rejected') {
    return { ok: false, error: edgeRes.error };
  }
  try {
    const { data } = await supabase.from('notes').select('content').eq('title', rosterKey(slug)).maybeSingle();
    const rawList: any[] = data?.content ? JSON.parse(data.content) : [];
    let updatedMember: any = null;
    const nextRaw = await Promise.all(
      rawList.map(async (m: any) => {
        if (m.id !== staffId) return m;
        const cleanPhone = cleanPhoneNumber(m.phone || '');
        const newHash = await hashPin(newPin, `staff_salt_${cleanPhone}_`);
        updatedMember = { ...m, pinHash: newHash, updatedAt: new Date().toISOString() };
        return updatedMember;
      })
    );
    const saved = await upsertNoteByTitle(rosterKey(slug), nextRaw);
    if (!saved) return { ok: false, error: 'ບັນທຶກລະຫັດໃໝ່ບໍ່ສຳເລັດ' };
    if (updatedMember?.phone) {
      await upsertNoteByTitle(staffLoginKey(updatedMember.phone), updatedMember);
    }
    return { ok: true, roster: normalizeStaffRoster(nextRaw, slug) };
  } catch {
    return { ok: false, error: 'ບັນທຶກລະຫັດໃໝ່ບໍ່ສຳເລັດ' };
  }
}

export async function deleteStaffMember(
  staffId: string,
  shopSlug?: string
): Promise<{ ok: boolean; roster?: StaffMember[] }> {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const edgeRes = await callStaffEdge<{ ok: true; roster?: any[] }>('staff_delete', { staffId });
  if (edgeRes.kind === 'ok') {
    return { ok: true, roster: normalizeStaffRoster(edgeRes.data.roster || [], slug) };
  }
  if (edgeRes.kind === 'rejected') return { ok: false };
  try {
    const { data } = await supabase.from('notes').select('content').eq('title', rosterKey(slug)).maybeSingle();
    const rawList: any[] = data?.content ? JSON.parse(data.content) : [];
    const target = rawList.find((m: any) => m.id === staffId);
    const nextRaw = rawList.filter((m: any) => m.id !== staffId);
    const saved = await upsertNoteByTitle(rosterKey(slug), nextRaw);
    if (!saved) return { ok: false };
    if (target?.phone) {
      await supabase.from('notes').delete().eq('title', staffLoginKey(target.phone));
    }
    return { ok: true, roster: normalizeStaffRoster(nextRaw, slug) };
  } catch {
    return { ok: false };
  }
}

// ── Payroll Ledger CRUD (Auto-Synced to Company Cost W-COMP) ────────────────
export async function fetchStaffPayroll(shopSlug?: string): Promise<StaffPayrollRecord[]> {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const key = payrollKey(slug);
  try {
    const { data } = await supabase
      .from('notes')
      .select('content')
      .eq('title', key)
      .maybeSingle();

    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) {
        return parsed.sort(
          (a: any, b: any) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
        );
      }
    }
  } catch (e) {
    console.error('fetchStaffPayroll error:', e);
  }
  return [];
}

export async function recordStaffPayroll(params: {
  staff: StaffMember;
  type: PayrollRecordType;
  month: string; // YYYY-MM
  amount: number;
  note?: string;
  recordToCompanyCost?: boolean;
  paidBy?: string;
}): Promise<{ ok: boolean; error?: string; record?: StaffPayrollRecord; records?: StaffPayrollRecord[] }> {
  const amt = Math.round(Number(params.amount) || 0);
  if (amt <= 0) {
    return { ok: false, error: 'ກະລຸນາປ້ອນຈຳນວນເງິນໃຫ້ຖືກຕ້ອງ' };
  }

  const slug = (params.staff.shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const typeLabelMap: Record<PayrollRecordType, string> = {
    salary: 'ຈ່າຍເງິນເດືອນ',
    advance: 'ເບີກເງິນລ່ວງໜ້າ',
    bonus: 'ໂບນັດ/ຄ່າຄອມ',
    deduction: 'ຫັກເງິນພະນັກງານ',
  };

  let walletId: string | undefined;
  let transactionId: string | undefined;
  const shouldRecordExpense =
    params.recordToCompanyCost !== false && params.type !== 'deduction';

  if (shouldRecordExpense) {
    try {
      const { data: wData } = await supabase.from('wallets').select('*');
      const shopWallets = filterWalletsForCurrentShop(wData || [], slug);
      const compWallet = shopWallets.find((w: any) => w.type === 'W-COMP') || shopWallets[0];
      walletId = compWallet?.id || (slug === 'namfon' ? 'W-COMP' : `W-COMP-${slug}`);

      const cleanNote = (params.note || '').trim();
      const txNote = `👤 ${typeLabelMap[params.type]}: ${params.staff.name} (${params.month})${
        cleanNote ? ` · ${cleanNote}` : ''
      } [SHOP:${slug}]`;

      const { data: insertedTx } = await safeInsertWithShop(supabase, 'transactions', {
        wallet_id: walletId,
        type: 'expense',
        amount: amt,
        notes: txNote,
        date: nowIso,
        shop_id: slug,
      });

      if (Array.isArray(insertedTx) && insertedTx[0]?.id) {
        transactionId = String(insertedTx[0].id);
      } else if (insertedTx && (insertedTx as any).id) {
        transactionId = String((insertedTx as any).id);
      } else {
        const { data: latestTx } = await supabase
          .from('transactions')
          .select('id')
          .eq('wallet_id', walletId)
          .eq('date', nowIso)
          .eq('amount', amt)
          .maybeSingle();
        if (latestTx?.id) transactionId = String(latestTx.id);
      }
    } catch (e) {
      console.error('Failed to record staff payroll expense transaction:', e);
    }
  }

  const record: StaffPayrollRecord = {
    id: `PAY-${Date.now().toString(36).toUpperCase()}`,
    staffId: params.staff.id,
    staffName: params.staff.name,
    shopSlug: slug,
    type: params.type,
    month: params.month,
    amount: amt,
    note: (params.note || '').trim(),
    walletId,
    transactionId,
    recordedToCompanyCost: shouldRecordExpense,
    paidBy: params.paidBy || 'ເຈົ້າຂອງຮ້ານ',
    createdAt: nowIso,
  };

  const existing = await fetchStaffPayroll(slug);
  const nextList = [record, ...existing];
  const saved = await upsertPayrollNote(payrollKey(slug), nextList, slug);
  if (!saved) {
    return { ok: false, error: 'ບັນທຶກປະຫວັດເງິນເດືອນບໍ່ສຳເລັດ' };
  }

  return { ok: true, record, records: nextList };
}

export async function deleteStaffPayrollRecord(
  recordId: string,
  shopSlug?: string
): Promise<{ ok: boolean; records?: StaffPayrollRecord[] }> {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const existing = await fetchStaffPayroll(slug);
  const target = existing.find((r) => r.id === recordId);
  if (!target) return { ok: false };

  if (target.transactionId) {
    try {
      await supabase.from('transactions').delete().eq('id', target.transactionId);
    } catch {}
  }

  const nextList = existing.filter((r) => r.id !== recordId);
  const saved = await upsertPayrollNote(payrollKey(slug), nextList, slug);
  if (!saved) return { ok: false };
  return { ok: true, records: nextList };
}

export function buildStaffLoginShareMessage(params: {
  shopName: string;
  staffName: string;
  roleLabel: string;
  phone: string;
  loginUrl: string;
  pin?: string;
}): string {
  const cleanPin = (params.pin || '').trim();
  const pinLine = cleanPin
    ? `• ລະຫັດ PIN: ${cleanPin}`
    : '(ໃຊ້ລະຫັດ PIN ທີ່ເຈົ້າຂອງຮ້ານຕັ້ງໃຫ້ເພື່ອເຂົ້າສູ່ລະບົບ)';
  return (
    `👤 ຂໍ້ມູນເຂົ້າລະບົບພະນັກງານ (${params.shopName})\n` +
    `• ຊື່: ${params.staffName}\n` +
    `• ຕຳແໜ່ງ: ${params.roleLabel}\n` +
    `• ລິ້ງເຂົ້າລະບົບ: ${params.loginUrl}\n` +
    `• ເບີໂທເຂົ້າລະບົບ: ${params.phone}\n` +
    pinLine
  );
}

/**
 * Returns true if the current user is allowed to edit full order details (items, prices, phones).
 * - Shop owners and staff with `canEditOtherOrders` can edit any order.
 * - Regular staff can only edit orders they personally created (still allowed to add deposit & update status).
 */
export function canUserEditOrder(order: any, user?: UserAccount | null): boolean {
  if (!user || !user.isStaff) return true;
  if (getEffectivePermissions(user).canEditOtherOrders) return true;
  if (!order) return false;

  const ob = String(order.ordered_by || '').trim().toLowerCase();
  const notes = String(order.notes || '').toLowerCase();
  const staffIdLower = String(user.staffId || '').trim().toLowerCase();
  const staffNameLower = String(user.staffName || '').trim().toLowerCase();
  const staffPhoneClean = cleanPhoneNumber(user.phone || '');

  if (staffIdLower && notes.includes(`[staff:${staffIdLower}]`)) return true;
  if (ob && staffNameLower && ob === staffNameLower) return true;
  if (ob && staffPhoneClean && cleanPhoneNumber(ob) === staffPhoneClean) return true;
  return false;
}

/**
 * Checks whether an order belongs to / was recorded by a specific staff member using exact attribution.
 */
export function orderMatchesStaff(order: any, staff: StaffMember): boolean {
  if (!order || !staff) return false;
  const ob = String(order.ordered_by || '').trim().toLowerCase();
  const notes = String(order.notes || '').toLowerCase();
  const staffIdLower = staff.id.toLowerCase();
  const staffNameLower = staff.name.trim().toLowerCase();
  const staffPhoneClean = cleanPhoneNumber(staff.phone);

  if (notes.includes(`[staff:${staffIdLower}]`)) return true;
  if (ob && staffNameLower && ob === staffNameLower) return true;
  if (ob && staffPhoneClean && cleanPhoneNumber(ob) === staffPhoneClean) return true;
  return false;
}
