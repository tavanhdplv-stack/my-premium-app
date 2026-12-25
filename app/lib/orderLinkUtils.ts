import { supabase } from './supabase';
import { formatPhoneWithZero } from './phoneUtils';
import { sanitizeTransportPhones, type TransportPhones } from './transportPhones';
import { resolveShopBankAccounts, type ShopBankAccount } from './bankAccounts';
import { parseOrderDiscount, computeDiscountAmount } from './discountUtils';
import { getStorefrontDisplayHost, getStorefrontShopUrl } from './siteUrls';
import { encodeHexPrefixToShortCode } from './shortLinkUtils';

export const getShopStorefrontUrl = getStorefrontShopUrl;

export const ITEMS_LOCKED_TAG = '[ITEMS_LOCKED]';
export const ITEMS_ALLOWED_TAG = '[ALLOW_CUST_ITEMS]';
const CUST_ITEMS_AT_REGEX = /\[CUST_ITEMS_AT:([^\]]+)\]/;
const CUST_ITEMS_COUNT_REGEX = /\[CUST_ITEMS_COUNT:(\d+)\]/;

export const OPEN_ORDER_STATUSES = new Set([
  '',
  'ຮັບອໍເດີແລ້ວ',
  'รับออเดอร์แล้ว',
  'รับออเดอร์',
]);

export const CLOSED_ORDER_STATUSES = new Set([
  'ຍົກເລີກອໍເດີ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
]);

export const LOCKED_SHIPPING_STATUSES = new Set([
  'ຍົກເລີກອໍເດີ',
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

export const SHIPPING_LINK_COPY_LABEL =
  '🔗 ລິ້ງຕື່ມ/ແກ້ໄຂທີ່ຢູ່ຈັດສົ່ງ & ຕິດຕາມສິນຄ້າ:';

export function formatShippingLinkCopyMessage(
  shippingLink?: string | null,
  customLabel?: string | null,
  extraNote?: string | null
): string {
  const clean = String(shippingLink || '').trim();
  if (!clean) return '';
  const label = String(customLabel || '').trim() || SHIPPING_LINK_COPY_LABEL;
  const note = String(extraNote || '').trim();
  return note ? `${label}\n${clean}\n${note}` : `${label}\n${clean}`;
}

export const SHIPPING_TRACKING_STEPS = [
  { step: 1, key: 'preparing', label: 'ກຽມສົ່ງເຄື່ອງ' },
  { step: 2, key: 'shipped', label: 'ສົ່ງເຄື່ອງແລ້ວ' },
  { step: 3, key: 'billed', label: 'ສົ່ງບິນແລ້ວ' },
] as const;

/**
 * Maps an order status to the 3-step customer tracking stage:
 * -1 = cancelled (ຍົກເລີກອໍເດີ)
 *  0 = pre-shipping (ຮັບອໍເດີແລ້ວ / ສັ່ງເຄື່ອງແລ້ວ / ເຄື່ອງມາຮອດແລ້ວ)
 *  1 = preparing (ກຽມສົ່ງເຄື່ອງ)
 *  2 = shipped (ສົ່ງເຄື່ອງແລ້ວ / ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ)
 *  3 = bill sent / completed (ສົ່ງບິນແລ້ວ / ໄດ້ຮັບເງິນແລ້ວ / ປິດບິນແລ້ວ)
 */
export function getShippingTrackingStage(status?: string | null): -1 | 0 | 1 | 2 | 3 {
  const s = String(status || '').trim();
  if (s === 'ຍົກເລີກອໍເດີ') return -1;
  if (s === 'ສົ່ງບິນແລ້ວ' || s === 'ໄດ້ຮັບເງິນແລ້ວ' || s === 'ປິດບິນແລ້ວ') return 3;
  if (s === 'ສົ່ງເຄື່ອງແລ້ວ' || s === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') return 2;
  if (s === 'ກຽມສົ່ງເຄື່ອງ') return 1;
  return 0;
}

export function isShippingEditableByCustomer(status?: string | null): boolean {
  return !LOCKED_SHIPPING_STATUSES.has((status || '').trim());
}

export const ARRIVED_ITEM_STATUSES = new Set([
  'ເຄື່ອງມາຮອດແລ້ວ',
  'ຂອງມາຮອດແລ້ວ',
  'ของมาถึงแล้ว',
  'ของมาถึง',
]);

export function isItemArrivedStatus(
  itemStatus?: string | null,
  fallbackOrderStatus?: string | null
): boolean {
  const s =
    (itemStatus && String(itemStatus).trim()) ||
    (fallbackOrderStatus && String(fallbackOrderStatus).trim()) ||
    '';
  return ARRIVED_ITEM_STATUSES.has(s);
}

export function getCustomerShippingLink(
  orderId?: string | null,
  publicToken?: string | null,
  _shopSlug?: string | null
): string {
  void _shopSlug;
  if (!orderId) return '';
  // Prefer compact 10-char Base62 short link (/s/<code>) whenever order has a hex public_token
  const shortCode = encodeHexPrefixToShortCode(publicToken);
  if (shortCode) {
    return `${getStorefrontDisplayHost()}/s/${shortCode}`;
  }
  // Fallback format without https:// so WhatsApp keeps message clean without preview card while staying clickable
  const base = `${getStorefrontDisplayHost()}/shipping?id=${encodeURIComponent(orderId)}`;
  return publicToken ? `${base}&token=${encodeURIComponent(publicToken)}` : base;
}

export function getCustomerOrderItemsLink(
  orderId?: string | null,
  publicToken?: string | null,
  _shopSlug?: string | null
): string {
  void _shopSlug;
  if (!orderId) return '';
  const shortCode = encodeHexPrefixToShortCode(publicToken);
  if (shortCode) {
    return `${getStorefrontDisplayHost()}/i/${shortCode}`;
  }
  const base = `${getStorefrontDisplayHost()}/order-items?id=${encodeURIComponent(orderId)}`;
  return publicToken ? `${base}&token=${encodeURIComponent(publicToken)}` : base;
}

export interface ShippingWhatsAppOrderInput {
  id?: string | null;
  public_token?: string | null;
  shop_id?: string | null;
  items?: Array<{
    name?: string | null;
    description?: string | null;
    qty?: number | string | null;
    price?: number | string | null;
    status?: string | null;
  }> | null;
  deposit?: number | string | null;
  total_sales?: number | string | null;
  payment_method?: string | null;
  notes?: string | null;
  /** Optional shop-customized link header label */
  linkLabel?: string | null;
  /** Optional shop-customized closing note appended at the bottom of the WhatsApp message */
  footerText?: string | null;
}

const WA_SHIPPING_FOOTER_STORAGE_PREFIX = 'waShippingFooter_v1_';
const SHIPPING_LINK_LABEL_STORAGE_PREFIX = 'shippingLinkLabel_v1_';

function resolveWaFooterStorageKey(shopSlug?: string | null): string {
  const raw = String(shopSlug || '').trim().toLowerCase();
  const normalized =
    !raw || raw === 'namfon' || raw === '2055796816' || raw === '02055796816' || raw === 'main_settings'
      ? 'namfon'
      : raw.replace(/[^a-z0-9_-]/g, '');
  return `${WA_SHIPPING_FOOTER_STORAGE_PREFIX}${normalized || 'namfon'}`;
}

function resolveShippingLinkLabelStorageKey(shopSlug?: string | null): string {
  const raw = String(shopSlug || '').trim().toLowerCase();
  const normalized =
    !raw || raw === 'namfon' || raw === '2055796816' || raw === '02055796816' || raw === 'main_settings'
      ? 'namfon'
      : raw.replace(/[^a-z0-9_-]/g, '');
  return `${SHIPPING_LINK_LABEL_STORAGE_PREFIX}${normalized || 'namfon'}`;
}

export function getStoredShippingLinkLabel(shopSlug?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(resolveShippingLinkLabelStorageKey(shopSlug)) || '').trim();
  } catch {
    return '';
  }
}

export function saveStoredShippingLinkLabel(label: string, shopSlug?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = String(label || '').trim().slice(0, 200);
    const key = resolveShippingLinkLabelStorageKey(shopSlug);
    if (clean) {
      localStorage.setItem(key, clean);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function getStoredWaShippingFooter(shopSlug?: string | null): string {
  if (typeof window === 'undefined') return '';
  try {
    return (localStorage.getItem(resolveWaFooterStorageKey(shopSlug)) || '').trim();
  } catch {
    return '';
  }
}

export function saveStoredWaShippingFooter(footer: string, shopSlug?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = String(footer || '').trim().slice(0, 500);
    const key = resolveWaFooterStorageKey(shopSlug);
    if (clean) {
      localStorage.setItem(key, clean);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Builds a clean, minimal Lao WhatsApp message containing active order items (name, qty, price),
 * remaining balance / payment status, and the customer shipping-address form link.
 */
export function buildOrderShippingWhatsAppMessage(order: ShippingWhatsAppOrderInput): string {
  const activeItems = (Array.isArray(order?.items) ? order.items : []).filter(
    (it) => it && String(it.status || '').trim() !== 'ຍົກເລີກອໍເດີ'
  );

  const itemLines =
    activeItems.length > 0
      ? activeItems.map((it, idx) => {
          const name = String(it.name || 'ສິນຄ້າ').trim() || 'ສິນຄ້າ';
          const desc = String(it.description || '').trim();
          const qty = Math.max(1, Number(it.qty) || 1);
          const unitPrice = Math.max(0, Number(it.price) || 0);
          const lineTotal = unitPrice * qty;
          const descText = desc ? ` (${desc})` : '';
          const qtyText = qty > 1 ? ` (x${qty})` : '';
          const priceText = unitPrice > 0 ? lineTotal.toLocaleString('en-US') : 'ລໍຖ້າລາຄາ';
          return `${idx + 1}.${name}${descText}${qtyText}:${priceText}`;
        })
      : ['1.ສິນຄ້າ'];

  const itemsSubtotal = activeItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const discount = parseOrderDiscount(order?.notes);
  const discountAmt = computeDiscountAmount(itemsSubtotal, discount);
  const totalSales =
    itemsSubtotal > 0
      ? Math.max(0, itemsSubtotal - discountAmt)
      : Math.max(0, Number(order?.total_sales) || 0);
  const deposit = Math.max(0, Number(order?.deposit) || 0);
  const hasPartialDeposit = deposit > 0 && totalSales > 0 && deposit < totalSales;
  const remaining =
    order?.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit
      ? 0
      : Math.max(0, totalSales - deposit);

  const summaryLines: string[] = [];
  if (discountAmt > 0) {
    summaryLines.push(`🎁ສ່ວນຫຼຸດ:-${discountAmt.toLocaleString('en-US')}`);
  }
  if (deposit > 0) {
    summaryLines.push(`💌ໂອນມັດຈຳແລ້ວ:${deposit.toLocaleString('en-US')}`);
  }
  summaryLines.push(
    remaining > 0
      ? `⛔️ຄ້າງຈ່າຍ:${remaining.toLocaleString('en-US')}`
      : '✅ຊຳລະຄົບແລ້ວ'
  );

  const shippingLink = getCustomerShippingLink(order?.id, order?.public_token);

  const sections = [
    '✨️ເຄື່ອງທີລູກຄ້າສັ່ງມາຮອດເເລ້ວນ້າາ💗',
    '-----------------------------',
    '📦:ລາຍການສິນຄ້າ',
    itemLines.join('\n'),
    '-----------------------------',
    summaryLines.join('\n'),
  ];

  if (shippingLink) {
    sections.push(
      '-----------------------------',
      formatShippingLinkCopyMessage(shippingLink, order?.linkLabel)
    );
  }

  const cleanFooter = typeof order?.footerText === 'string' ? order.footerText.trim() : '';
  if (cleanFooter) {
    sections.push('-----------------------------', cleanFooter);
  }

  return sections.join('\n');
}

export function isOrderManuallyLocked(notes?: string | null): boolean {
  return typeof notes === 'string' && notes.includes(ITEMS_LOCKED_TAG);
}

export function isOrderCustomerItemsAllowed(notes?: string | null): boolean {
  return (
    typeof notes === 'string' &&
    notes.includes(ITEMS_ALLOWED_TAG) &&
    !notes.includes(ITEMS_LOCKED_TAG)
  );
}

export function setOrderCustomerItemsAllowedInNotes(
  notes: string | null | undefined,
  allowed: boolean
): string {
  const cleaned = (notes || '')
    .replace(/\[ITEMS_LOCKED\]/g, '')
    .replace(/\[ALLOW_CUST_ITEMS\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!allowed) return cleaned;
  return cleaned ? `${cleaned} ${ITEMS_ALLOWED_TAG}` : ITEMS_ALLOWED_TAG;
}

export function setOrderItemsLockInNotes(notes: string | null | undefined, locked: boolean): string {
  return setOrderCustomerItemsAllowedInNotes(notes, !locked);
}

export function getCustomerItemsTag(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  const m = notes.match(CUST_ITEMS_AT_REGEX);
  return m ? m[1] : '';
}

export function getCustomerItemsCountFromNotes(notes?: string | null): number {
  if (!notes || typeof notes !== 'string') return 0;
  const m = notes.match(CUST_ITEMS_COUNT_REGEX);
  return m ? parseInt(m[1], 10) || 0 : 0;
}

export function setCustomerItemsSubmittedInNotes(notes: string | null | undefined, itemCount: number): string {
  const cleaned = (notes || '')
    .replace(/\[CUST_ITEMS_AT:[^\]]+\]/g, '')
    .replace(/\[CUST_ITEMS_COUNT:\d+\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const stamp = `[CUST_ITEMS_AT:${new Date().toISOString()}] [CUST_ITEMS_COUNT:${itemCount}]`;
  return cleaned ? `${cleaned} ${stamp}` : stamp;
}

export function isOrderEditableByCustomer(order?: { status?: string | null; notes?: string | null } | null): boolean {
  if (!order) return false;
  const status = (order.status || '').trim();
  if (CLOSED_ORDER_STATUSES.has(status)) return false;
  return isOrderCustomerItemsAllowed(order.notes);
}

export function isItemLockedForCustomer(item: any, orderEditable: boolean): boolean {
  if (!orderEditable) return true;
  if (Number(item?.price || 0) > 0) return true;
  const itemStatus = (item?.status || '').trim();
  if (itemStatus && !OPEN_ORDER_STATUSES.has(itemStatus)) return true;
  return false;
}

export interface SanitizedCustomerOrderItem {
  id: string;
  name: string;
  description: string;
  qty: number;
  price: number;
  status?: string;
  imageUrl?: string;
  added_by?: string;
}

export function sanitizeOrderItemForCustomer(
  item: any,
  index?: number,
  fallbackOrderStatus?: string | null
): SanitizedCustomerOrderItem {
  const rawId = item?.id !== undefined && item?.id !== null && String(item.id) !== ''
    ? String(item.id)
    : index !== undefined
    ? `idx-${index}`
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: rawId,
    name: String(item?.name || ''),
    description: String(item?.description || ''),
    qty: Math.max(1, Number(item?.qty) || 1),
    price: Number(item?.price) || 0,
    status: (item?.status && String(item.status).trim()) || (fallbackOrderStatus && String(fallbackOrderStatus).trim()) || 'ຮັບອໍເດີແລ້ວ',
    imageUrl: item?.imageUrl || item?.image_url || '',
    added_by: item?.added_by,
  };
}

/**
 * Merges customer-submitted items with the latest authoritative server items.
 * - Locked items (already priced or beyond pending status) are preserved verbatim from server.
 * - Unlocked existing items preserve server-side internal fields (cost, _cost_by, stockId, tracking_code).
 * - New items added by customer start with price: 0, cost: 0, status: 'ຮັບອໍເດີແລ້ວ', added_by: 'customer'.
 */
export function mergeCustomerSubmittedItems(
  latestServerItems: any[],
  customerSubmittedItems: SanitizedCustomerOrderItem[],
  orderEditable: boolean,
  orderFinancials?: { shipping_fee?: number; total_expenses?: number; notes?: string }
) {
  const serverList = Array.isArray(latestServerItems) ? latestServerItems : [];
  const serverById = new Map<string, any>();
  serverList.forEach((it, idx) => {
    const id = it?.id !== undefined && it?.id !== null && String(it.id) !== '' ? String(it.id) : `idx-${idx}`;
    serverById.set(id, it);
  });

  const submittedById = new Map<string, SanitizedCustomerOrderItem>();
  customerSubmittedItems.forEach((it) => {
    if (it?.id) submittedById.set(String(it.id), it);
  });

  const mergedItems: any[] = [];
  const handledIds = new Set<string>();

  // 1. Preserve order of existing server items: keep locked ones verbatim, update unlocked ones if still present
  for (let idx = 0; idx < serverList.length; idx++) {
    const srv = serverList[idx];
    const srvId = srv?.id !== undefined && srv?.id !== null && String(srv.id) !== '' ? String(srv.id) : `idx-${idx}`;
    if (isItemLockedForCustomer(srv, orderEditable)) {
      mergedItems.push(srv);
      handledIds.add(srvId);
      continue;
    }

    const sub = submittedById.get(srvId);
    if (sub) {
      const { image_url: _dropLegacyUrl, image: _dropLegacyImg, ...srvRest } = srv || {};
      mergedItems.push({
        ...srvRest,
        id: srv.id || srvId,
        name: sub.name.trim(),
        description: sub.description.trim(),
        qty: Math.max(1, Number(sub.qty) || 1),
        imageUrl: sub.imageUrl || '',
        added_by: srv.added_by || sub.added_by || 'customer',
      });
      handledIds.add(srvId);
    }
    // If an unlocked server item was deleted by the customer, omit it.
  }

  // 2. Append brand-new customer items (or any submitted item whose ID wasn't in serverList)
  if (orderEditable) {
    for (const sub of customerSubmittedItems) {
      const subId = String(sub.id || '');
      if (subId && handledIds.has(subId)) continue;
      if (serverById.has(subId)) continue; // already handled above

      mergedItems.push({
        id: subId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: sub.name.trim(),
        description: sub.description.trim(),
        qty: Math.max(1, Number(sub.qty) || 1),
        cost: 0,
        price: 0,
        imageUrl: sub.imageUrl || '',
        status: 'ຮັບອໍເດີແລ້ວ',
        added_by: 'customer',
      });
    }
  }

  const activeItems = mergedItems.filter((it) => it.status !== 'ຍົກເລີກອໍເດີ');
  const itemsSubtotal = activeItems.reduce(
    (sum, it) => sum + (Number(it.price || 0) * Math.max(1, Number(it.qty) || 1)),
    0
  );
  const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(orderFinancials?.notes));
  const totalSales = Math.max(0, itemsSubtotal - discountAmt);
  const totalCost = activeItems.reduce(
    (sum, it) => sum + (Number(it.cost || 0) * Math.max(1, Number(it.qty) || 1)),
    0
  );
  const shippingFee = Number(orderFinancials?.shipping_fee || 0);
  const totalExpenses = Number(orderFinancials?.total_expenses || 0);
  const totalProfit = totalSales - totalCost - shippingFee - totalExpenses;

  return {
    mergedItems,
    totalSales,
    totalCost,
    totalProfit,
  };
}

export interface ShopBrandingInfo {
  shopName: string;
  shopPhone: string;
  shopLogo: string;
  shopSlug: string;
  transportPhones?: TransportPhones;
  bcelQrImage?: string;
  bcelAccountName?: string;
  bcelAccountNumber?: string;
  bankAccounts?: ShopBankAccount[];
}

/**
 * Resolves isolated shop branding (name, phone, logo) for an order row.
 * Shared across public customer links (/shipping, /order-items).
 */
export async function fetchShopBrandingForOrder(data: any): Promise<ShopBrandingInfo> {
  let detectedSlug = 'namfon';
  if (data?.shop_id) {
    detectedSlug = String(data.shop_id).toLowerCase();
  } else if (data?.notes && typeof data.notes === 'string') {
    const match = data.notes.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (match && match[1]) detectedSlug = match[1].toLowerCase();
  } else if (data?.ordered_by && typeof data.ordered_by === 'string' && data.ordered_by.startsWith('shop:')) {
    detectedSlug = data.ordered_by.replace('shop:', '').toLowerCase();
  }
  if (detectedSlug === '2055796816' || detectedSlug === '02055796816') {
    detectedSlug = 'namfon';
  }

  const isNamfon = detectedSlug === 'namfon';
  let shopName = '';
  let shopPhone = '';
  let shopLogo = '';
  let transportPhones: TransportPhones = sanitizeTransportPhones(null);
  let bcelQrImage = '';
  let bcelAccountName = '';
  let bcelAccountNumber = '';
  let rawBankAccounts: unknown = undefined;

  const isPlaceholderQr = (url?: string | null) =>
    !url || url.includes('images.unsplash.com/photo-1595079672139');

  try {
    const { data: pubProf, error: rpcErr } = await supabase.rpc('get_public_shop_profile', {
      p_shop_id: detectedSlug,
    });
    if (!rpcErr && pubProf && typeof pubProf === 'object') {
      const p = pubProf as Record<string, any>;
      if (typeof p.shopName === 'string' && p.shopName.trim()) shopName = p.shopName.trim();
      if (typeof p.shopPhone === 'string' && p.shopPhone.trim()) {
        const digits = p.shopPhone.replace(/\D/g, '');
        if (isNamfon || (digits !== '2055796816' && digits !== '02055796816')) {
          shopPhone = formatPhoneWithZero(p.shopPhone);
        }
      }
      if (typeof p.shopLogo === 'string' && p.shopLogo.trim()) shopLogo = p.shopLogo.trim();
      if (typeof p.bcelQrImage === 'string' && !isPlaceholderQr(p.bcelQrImage)) {
        bcelQrImage = p.bcelQrImage.trim();
      }
      if (typeof p.bcelAccountName === 'string' && p.bcelAccountName.trim()) {
        bcelAccountName = p.bcelAccountName.trim();
      }
      if (typeof p.bcelAccountNumber === 'string' && p.bcelAccountNumber.trim()) {
        bcelAccountNumber = p.bcelAccountNumber.trim();
      }
      if (Array.isArray(p.bankAccounts) && p.bankAccounts.length > 0) {
        rawBankAccounts = p.bankAccounts;
      }
      if (p.transportPhones && typeof p.transportPhones === 'object') {
        transportPhones = sanitizeTransportPhones(p.transportPhones);
      }
    }
    if (isNamfon && !shopPhone) {
      shopPhone = '020 5579 6816';
    }
  } catch {}

  try {
    const safeSlug = detectedSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const targetIds = isNamfon ? ['namfon', 'main_settings'] : (safeSlug ? [safeSlug] : []);
    if (targetIds.length > 0) {
      const { data: sfData } = await supabase
        .from('storefront_settings')
        .select('shop_name, shop_phone, bcel_qr_image, bcel_account_name, bcel_account_number')
        .in('id', targetIds)
        .limit(1)
        .maybeSingle();

      if (sfData) {
        if (sfData.shop_name && !shopName) shopName = sfData.shop_name;
        if (sfData.shop_phone && !shopPhone) shopPhone = formatPhoneWithZero(sfData.shop_phone);
        if (!bcelQrImage && typeof sfData.bcel_qr_image === 'string' && !isPlaceholderQr(sfData.bcel_qr_image)) {
          bcelQrImage = sfData.bcel_qr_image.trim();
        }
        if (!bcelAccountName && typeof sfData.bcel_account_name === 'string' && sfData.bcel_account_name.trim()) {
          bcelAccountName = sfData.bcel_account_name.trim();
        }
        if (!bcelAccountNumber && typeof sfData.bcel_account_number === 'string' && sfData.bcel_account_number.trim()) {
          bcelAccountNumber = sfData.bcel_account_number.trim();
        }
      }
    }
  } catch {}

  const bankAccounts = resolveShopBankAccounts({
    bankAccounts: rawBankAccounts,
    bcelQrImage,
    bcelAccountName,
    bcelAccountNumber,
  });

  return {
    shopName: shopName || (isNamfon ? 'ຮ້ານ ນໍ້າຝົນ' : 'ຮ້ານຄ້າ'),
    shopPhone: shopPhone || (isNamfon ? '020 5579 6816' : ''),
    shopLogo,
    shopSlug: detectedSlug,
    transportPhones,
    bcelQrImage: bcelQrImage || bankAccounts[0]?.qrImage || undefined,
    bcelAccountName: bcelAccountName || bankAccounts[0]?.accountName || undefined,
    bcelAccountNumber: bcelAccountNumber || bankAccounts[0]?.accountNumber || undefined,
    bankAccounts,
  };
}
