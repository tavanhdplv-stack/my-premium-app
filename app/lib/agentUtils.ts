// app/lib/agentUtils.ts
// Shared utilities for Agent / Reseller System (Phase 1 + Phase 2)
// Zero-migration design: cleanly extends existing `agents`, `orders`, and `notes` Supabase tables

import { supabase } from '@/app/lib/supabase';
import { cleanPhoneNumber, hashPin } from '@/app/lib/authUtils';
import { getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';
import { getStorefrontBaseUrl } from '@/app/lib/siteUrls';

export type AgentLevel = 'General' | 'VIP' | 'VVIP';
export type AgentStatus = 'pending' | 'active' | 'suspended';
export type CommissionMode = 'percent' | 'custom';
export type CommissionLifecycle = 'pending' | 'available' | 'requested' | 'paid' | 'cancelled';

export interface AgentSystemSettings {
  generalRate: number;
  vipRate: number;
  vvipRate: number;
  minPayoutAmount: number;
  defaultShipAsAgent: boolean;
  allowSelfRegistration: boolean;
  announcement?: string;
}

export const DEFAULT_AGENT_SETTINGS: AgentSystemSettings = {
  generalRate: 10,
  vipRate: 15,
  vvipRate: 20,
  minPayoutAmount: 50000,
  defaultShipAsAgent: true,
  allowSelfRegistration: true,
  announcement: '',
};

export interface AgentMeta {
  code?: string;
  pinHash?: string;
  status?: AgentStatus;
  commissionRate?: number | null; // null/undefined => use tier default
  senderName?: string;
  senderPhone?: string;
  bankName?: string;
  bankAccount?: string;
  socialLink?: string;
}

export interface AgentProfile {
  id: string;
  agentName: string;
  phone: string;
  level: AgentLevel;
  totalSales: number;
  notes: string; // human-readable notes (stripped of tags)
  rawNotes: string;
  createdAt?: string;
  // Extended metadata
  code: string;
  pinHash?: string;
  status: AgentStatus;
  commissionRate: number | null; // custom override if set
  effectiveRate: number; // resolved rate (custom or tier default)
  senderName: string;
  senderPhone: string;
  bankName: string;
  bankAccount: string;
  socialLink: string;
}

export interface OrderAgentMeta {
  agentId: string;
  agentName?: string;
  agentCode?: string;
  senderName?: string;
  senderPhone?: string;
  shipAsAgent?: boolean;
  mode?: CommissionMode;
  ratePercent?: number;
  commission?: number;
  wholesaleTotal?: number;
  payoutId?: string;
  paidAt?: string;
  source?: 'agent_portal' | 'admin';
}

export interface AgentPayoutRequest {
  id: string;
  shopSlug: string;
  agentId: string;
  agentName: string;
  agentCode?: string;
  agentPhone: string;
  amount: number;
  orderIds: string[];
  bankName?: string;
  bankAccount?: string;
  status: 'requested' | 'paid' | 'rejected';
  slipUrl?: string;
  note?: string;
  requestedAt: string;
  processedAt?: string;
}

export type AgentProductStatus = 'in_stock' | 'preorder' | 'out_of_stock';

export interface AgentCatalogProduct {
  id: string;
  name: string;
  category: string;
  description: string;
  shopCost?: number;            // Admin-only real shop cost (NEVER shown to agents)
  wholesalePrice?: number;      // Main wholesale price shown to agents
  retailPrice?: number;         // Optional suggested retail price
  priceGeneral?: number | null; // Optional tier override
  priceVip?: number | null;
  priceVvip?: number | null;
  images: string[];
  status: AgentProductStatus;
  stockNote?: string;
  variants?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PublicAgentCatalogProduct = Omit<AgentCatalogProduct, 'shopCost'>;

export function sanitizeAgentProductForPortal(
  product: AgentCatalogProduct
): PublicAgentCatalogProduct {
  const { shopCost: _hidden, ...safe } = product;
  return safe;
}

export const AGENT_PRODUCT_CATEGORIES = [
  'ເສື້ອຜ້າ',
  'ເກີບ',
  'ກະເປົາ',
  'ຄວາມງາມ',
  'ອຸປະກອນໄອທີ',
  'ຂອງໃຊ້ທົ່ວໄປ',
  'ອື່ນໆ',
];

const AG_META_REGEX = /\[AG_META:(\{[\s\S]*?\})\]/;
const AG_ORD_REGEX = /\[AG_ORD:(\{[\s\S]*?\})\]/;
const SHOP_TAG_REGEX = /\[SHOP:[a-zA-Z0-9_-]+\]/gi;

export const AGENT_SESSION_KEY = 'agent_portal_session_v1';
export const AGENT_SESSION_TTL = 30 * 24 * 60 * 60 * 1000; // 30 days

// ── PIN Helpers ─────────────────────────────────────────────────────────────
export async function hashAgentPin(pin: string, phoneRaw: string): Promise<string> {
  const clean = cleanPhoneNumber(phoneRaw);
  return hashPin(pin.trim(), `agent_salt_${clean}_`);
}

export async function verifyAgentPin(
  pin: string,
  phoneRaw: string,
  storedHash?: string
): Promise<boolean> {
  if (!storedHash || !pin) return false;
  const computed = await hashAgentPin(pin, phoneRaw);
  return computed === storedHash;
}

// ── Shop Keys in `notes` Table ──────────────────────────────────────────────
function getAgentSettingsNoteKey(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  return isNamfonAlias(slug) ? '___AGENT_SETTINGS___' : `___AGENT_SETTINGS_${slug}___`;
}

function getAgentPayoutsNoteKey(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  return isNamfonAlias(slug) ? '___AGENT_PAYOUTS___' : `___AGENT_PAYOUTS_${slug}___`;
}

export function getAgentPortalLink(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const base = `${getStorefrontBaseUrl()}/agent`;
  if (isNamfonAlias(slug)) return base;
  return `${base}?shop=${encodeURIComponent(slug)}`;
}

// ── Standard Default Rate (All Agents Equal) ────────────────────────────────
export function getTierDefaultRate(_level: AgentLevel, settings: AgentSystemSettings): number {
  return Number(settings.generalRate ?? DEFAULT_AGENT_SETTINGS.generalRate);
}

// ── Agent Metadata Encoding / Decoding ──────────────────────────────────────
export function parseAgentMetaFromNotes(notes?: string | null): AgentMeta {
  if (!notes || typeof notes !== 'string') return {};
  const match = notes.match(AG_META_REGEX);
  if (!match || !match[1]) return {};
  try {
    const parsed = JSON.parse(match[1]);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function stripAgentTagsFromNotes(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(AG_META_REGEX, '')
    .replace(SHOP_TAG_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function encodeAgentNotes(
  humanNotes: string,
  meta: AgentMeta,
  shopSlug?: string
): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const cleanHuman = stripAgentTagsFromNotes(humanNotes);
  const cleanMeta: AgentMeta = {};
  if (meta.code) cleanMeta.code = meta.code.trim().toUpperCase();
  if (meta.pinHash) cleanMeta.pinHash = meta.pinHash;
  if (meta.status) cleanMeta.status = meta.status;
  if (meta.commissionRate !== undefined && meta.commissionRate !== null && !Number.isNaN(Number(meta.commissionRate))) {
    cleanMeta.commissionRate = Number(meta.commissionRate);
  }
  if (meta.senderName) cleanMeta.senderName = meta.senderName.trim();
  if (meta.senderPhone) cleanMeta.senderPhone = meta.senderPhone.trim();
  if (meta.bankName) cleanMeta.bankName = meta.bankName.trim();
  if (meta.bankAccount) cleanMeta.bankAccount = meta.bankAccount.trim();
  if (meta.socialLink) cleanMeta.socialLink = meta.socialLink.trim();

  const parts: string[] = [];
  if (cleanHuman) parts.push(cleanHuman);
  parts.push(`[AG_META:${JSON.stringify(cleanMeta)}]`);
  parts.push(`[SHOP:${slug}]`);
  return parts.join(' ');
}

export function generateAgentCode(existingCodes: string[], fallbackId?: string): string {
  const used = new Set(existingCodes.map((c) => c.toUpperCase()));
  for (let i = 1; i <= 9999; i++) {
    const candidate = `AG${String(i).padStart(3, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  return `AG${(fallbackId || String(Date.now())).slice(-4).toUpperCase()}`;
}

export function parseAgentRow(
  row: any,
  settings: AgentSystemSettings = DEFAULT_AGENT_SETTINGS
): AgentProfile {
  const rawNotes = String(row?.notes || '');
  const meta = parseAgentMetaFromNotes(rawNotes);
  const level: AgentLevel =
    row?.level === 'VVIP' || row?.level === 'VIP' ? row.level : 'General';
  const agentName = String(row?.agent_name ?? row?.name ?? '').trim();
  const phone = String(row?.phone ?? '').trim();
  const customRate =
    meta.commissionRate !== undefined && meta.commissionRate !== null && !Number.isNaN(Number(meta.commissionRate))
      ? Number(meta.commissionRate)
      : null;
  const effectiveRate = customRate !== null ? customRate : getTierDefaultRate(level, settings);
  const code =
    meta.code ||
    `AG${String(row?.id || '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(-4)
      .toUpperCase() || '001'}`;

  return {
    id: String(row?.id || ''),
    agentName,
    phone,
    level,
    totalSales: Number(row?.total_sales ?? row?.initial_sales ?? 0) || 0,
    notes: stripAgentTagsFromNotes(rawNotes),
    rawNotes,
    createdAt: row?.created_at,
    code,
    pinHash: meta.pinHash,
    status: meta.status || 'active',
    commissionRate: customRate,
    effectiveRate,
    senderName: meta.senderName || agentName,
    senderPhone: meta.senderPhone || phone,
    bankName: meta.bankName || '',
    bankAccount: meta.bankAccount || '',
    socialLink: meta.socialLink || '',
  };
}

// ── Order Agent Metadata Encoding / Decoding ────────────────────────────────
export function parseOrderAgentMeta(notes?: string | null): OrderAgentMeta | null {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(AG_ORD_REGEX);
  if (!match || !match[1]) return null;
  try {
    const parsed = JSON.parse(match[1]);
    return parsed && typeof parsed === 'object' ? (parsed as OrderAgentMeta) : null;
  } catch {
    return null;
  }
}

export function setOrderAgentMetaInNotes(
  notes: string | null | undefined,
  meta: OrderAgentMeta | null
): string {
  const cleaned = (notes || '').replace(AG_ORD_REGEX, '').replace(/\s{2,}/g, ' ').trim();
  if (!meta) return cleaned;
  const tag = `[AG_ORD:${JSON.stringify(meta)}]`;
  return cleaned ? `${cleaned} ${tag}` : tag;
}

// ── Commission Calculation Per Order ────────────────────────────────────────
export function getOrderSalesTotal(order: any): number {
  const items = Array.isArray(order?.items) ? order.items : [];
  const itemsSum = items.reduce(
    (s: number, it: any) => s + (Number(it?.price || 0) * Math.max(1, Number(it?.qty || 1))),
    0
  );
  return itemsSum > 0 ? itemsSum : Number(order?.total_sales ?? order?.price ?? 0) || 0;
}

export function getOrderCommissionInfo(
  order: any,
  agent?: AgentProfile | null,
  settings: AgentSystemSettings = DEFAULT_AGENT_SETTINGS,
  requestedOrderIds?: Set<string>
): {
  amount: number;
  status: CommissionLifecycle;
  meta: OrderAgentMeta | null;
  salesTotal: number;
  ratePercent: number;
} {
  const meta = parseOrderAgentMeta(order?.notes);
  const salesTotal = getOrderSalesTotal(order);
  const orderStatus = String(order?.status || '').trim();
  const ratePercent =
    meta?.ratePercent !== undefined && meta.ratePercent !== null
      ? Number(meta.ratePercent)
      : agent
      ? agent.effectiveRate
      : settings.generalRate;

  let amount = 0;
  if (meta?.commission !== undefined && meta.commission !== null && !Number.isNaN(Number(meta.commission))) {
    amount = Math.max(0, Math.round(Number(meta.commission)));
  } else if (meta?.wholesaleTotal !== undefined && meta.wholesaleTotal !== null && salesTotal > 0) {
    amount = Math.max(0, Math.round(salesTotal - Number(meta.wholesaleTotal)));
  } else {
    amount = Math.max(0, Math.round((salesTotal * ratePercent) / 100));
  }

  if (orderStatus === 'ຍົກເລີກອໍເດີ') {
    return { amount: 0, status: 'cancelled', meta, salesTotal, ratePercent };
  }

  if (meta?.paidAt) {
    return { amount, status: 'paid', meta, salesTotal, ratePercent };
  }

  if (requestedOrderIds && requestedOrderIds.has(String(order?.id || ''))) {
    return { amount, status: 'requested', meta, salesTotal, ratePercent };
  }

  if (orderStatus === 'ໄດ້ຮັບເງິນແລ້ວ') {
    return { amount, status: 'available', meta, salesTotal, ratePercent };
  }

  return { amount, status: 'pending', meta, salesTotal, ratePercent };
}

export interface AgentFinancialSummary {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  totalSales: number;
  pendingCommission: number;
  availableCommission: number;
  requestedCommission: number;
  paidCommission: number;
  availableOrderIds: string[];
}

export function computeAgentFinancialSummary(
  agent: AgentProfile,
  allOrders: any[],
  payouts: AgentPayoutRequest[],
  settings: AgentSystemSettings = DEFAULT_AGENT_SETTINGS
): AgentFinancialSummary {
  const requestedOrderIds = new Set<string>();
  const paidOrderIdsFromPayouts = new Set<string>();
  for (const p of payouts) {
    if (p.agentId !== agent.id) continue;
    if (p.status === 'requested') {
      (p.orderIds || []).forEach((id) => requestedOrderIds.add(String(id)));
    } else if (p.status === 'paid') {
      (p.orderIds || []).forEach((id) => paidOrderIdsFromPayouts.add(String(id)));
    }
  }

  const agentOrders = allOrders.filter((o) => String(o?.agent_id || o?.agentId || '') === agent.id);
  const summary: AgentFinancialSummary = {
    totalOrders: agentOrders.length,
    activeOrders: 0,
    completedOrders: 0,
    cancelledOrders: 0,
    totalSales: 0,
    pendingCommission: 0,
    availableCommission: 0,
    requestedCommission: 0,
    paidCommission: 0,
    availableOrderIds: [],
  };

  for (const o of agentOrders) {
    const info = getOrderCommissionInfo(o, agent, settings, requestedOrderIds);
    const effectiveStatus: CommissionLifecycle =
      info.status !== 'cancelled' && paidOrderIdsFromPayouts.has(String(o.id))
        ? 'paid'
        : info.status;

    if (effectiveStatus === 'cancelled') {
      summary.cancelledOrders += 1;
      continue;
    }

    summary.totalSales += info.salesTotal;
    if (effectiveStatus === 'paid') {
      summary.completedOrders += 1;
      summary.paidCommission += info.amount;
    } else if (effectiveStatus === 'available') {
      summary.completedOrders += 1;
      summary.availableCommission += info.amount;
      if (info.amount > 0) summary.availableOrderIds.push(String(o.id));
    } else if (effectiveStatus === 'requested') {
      summary.completedOrders += 1;
      summary.requestedCommission += info.amount;
    } else {
      summary.activeOrders += 1;
      summary.pendingCommission += info.amount;
    }
  }

  return summary;
}

// ── Supabase Storage for Settings & Payouts ─────────────────────────────────
export async function fetchAgentSystemSettings(shopSlug?: string): Promise<AgentSystemSettings> {
  try {
    const key = getAgentSettingsNoteKey(shopSlug);
    const { data } = await supabase
      .from('notes')
      .select('content')
      .eq('title', key)
      .maybeSingle();
    if (data?.content) {
      const parsed = JSON.parse(data.content);
      return {
        ...DEFAULT_AGENT_SETTINGS,
        ...parsed,
      };
    }
  } catch {}
  return { ...DEFAULT_AGENT_SETTINGS };
}

export async function saveAgentSystemSettings(
  settings: AgentSystemSettings,
  shopSlug?: string
): Promise<boolean> {
  try {
    const key = getAgentSettingsNoteKey(shopSlug);
    const payload = JSON.stringify(settings);
    const { data: existing } = await supabase
      .from('notes')
      .select('id')
      .eq('title', key)
      .maybeSingle();
    if (existing?.id) {
      const { error } = await supabase.from('notes').update({ content: payload }).eq('id', existing.id);
      return !error;
    }
    const { error } = await supabase.from('notes').insert([{ title: key, content: payload }]);
    return !error;
  } catch {
    return false;
  }
}

export async function fetchAgentPayouts(shopSlug?: string): Promise<AgentPayoutRequest[]> {
  try {
    const key = getAgentPayoutsNoteKey(shopSlug);
    const { data } = await supabase
      .from('notes')
      .select('content')
      .eq('title', key)
      .maybeSingle();
    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export async function createAgentPayoutRequest(req: AgentPayoutRequest): Promise<boolean> {
  try {
    const existing = await fetchAgentPayouts(req.shopSlug);
    return await saveAgentPayouts([req, ...existing], req.shopSlug);
  } catch {
    return false;
  }
}

export async function saveAgentPayouts(
  payouts: AgentPayoutRequest[],
  shopSlug?: string
): Promise<boolean> {
  try {
    const key = getAgentPayoutsNoteKey(shopSlug);
    const payload = JSON.stringify(payouts);
    const { data: existing } = await supabase
      .from('notes')
      .select('id')
      .eq('title', key)
      .maybeSingle();
    if (existing?.id) {
      const { error } = await supabase.from('notes').update({ content: payload }).eq('id', existing.id);
      return !error;
    }
    const { error } = await supabase.from('notes').insert([{ title: key, content: payload }]);
    return !error;
  } catch {
    return false;
  }
}

export function getWholesalePrice(retailPrice: number, ratePercent: number): number {
  const p = Number(retailPrice) || 0;
  const r = Math.max(0, Math.min(90, Number(ratePercent) || 0));
  return Math.max(0, Math.round(p * (1 - r / 100)));
}

export function formatMoneyInput(val: string | number | undefined | null): string {
  if (val === '' || val === undefined || val === null) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('en-US');
}

export function parseMoneyInput(val: string): number {
  const digits = String(val || '').replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

export function parseMoneyInputStr(val: string): string {
  return String(val || '').replace(/\D/g, '');
}

// ── Dedicated Agent Product Catalog (Separate from Customer Storefront) ─────
function getAgentProductsNoteKey(shopSlug?: string): string {
  const slug = (shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  return isNamfonAlias(slug) ? '___AGENT_PRODUCTS___' : `___AGENT_PRODUCTS_${slug}___`;
}

export async function fetchAgentCatalogProducts(
  shopSlug?: string
): Promise<AgentCatalogProduct[]> {
  try {
    const key = getAgentProductsNoteKey(shopSlug);
    const { data } = await supabase
      .from('notes')
      .select('content')
      .eq('title', key)
      .maybeSingle();
    if (data?.content) {
      const parsed = JSON.parse(data.content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export async function saveAgentCatalogProducts(
  products: AgentCatalogProduct[],
  shopSlug?: string
): Promise<boolean> {
  try {
    const key = getAgentProductsNoteKey(shopSlug);
    const payload = JSON.stringify(products);
    const { data: existing } = await supabase
      .from('notes')
      .select('id')
      .eq('title', key)
      .maybeSingle();
    if (existing?.id) {
      const { error } = await supabase
        .from('notes')
        .update({ content: payload })
        .eq('id', existing.id);
      return !error;
    }
    const { error } = await supabase
      .from('notes')
      .insert([{ title: key, content: payload }]);
    return !error;
  } catch {
    return false;
  }
}

export function getAgentProductWholesalePrice(
  product: Pick<
    AgentCatalogProduct,
    'wholesalePrice' | 'retailPrice' | 'priceGeneral' | 'priceVip' | 'priceVvip'
  >,
  _level: AgentLevel,
  effectiveRate: number
): number {
  if (product.wholesalePrice !== undefined && product.wholesalePrice !== null && Number(product.wholesalePrice) > 0) {
    return Math.round(Number(product.wholesalePrice));
  }
  if (product.priceGeneral !== undefined && product.priceGeneral !== null && Number(product.priceGeneral) > 0) {
    return Math.round(Number(product.priceGeneral));
  }
  return getWholesalePrice(Number(product.retailPrice || 0), effectiveRate);
}
