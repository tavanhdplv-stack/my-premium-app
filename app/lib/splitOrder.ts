// app/lib/splitOrder.ts
// Pure, deterministic Split Order (ແຍກອໍເດີ) engine.
// Guarantees mathematical conservation across Original Bill + New Split Bill:
//   - Zero duplicated items or quantities
//   - Zero double-counted fixed discounts, shipping fees, order expenses, or deposits
//   - Accurate recalculation of sales, product cost, profit, remaining balance, payment_method, and status
//   - Same-month created_at preservation (+1s) to prevent cross-month accounting drift

import {
  CANCELLED_ORDER_STATUS,
  stripCancelAccountingTags,
} from './companyFinance';
import {
  computeDiscountAmount,
  OrderDiscount,
  parseOrderDiscount,
  setOrderDiscountInNotes,
} from './discountUtils';
import {
  parseOrderAgentMeta,
  setOrderAgentMetaInNotes,
} from './agentUtils';
import { stripDepositClaimTag } from './depositClaimUtils';
import { attachShopMarker } from './shopFilter';

export interface SplitOrderItemLike {
  id: string;
  name: string;
  description?: string;
  qty: number;
  cost: number;
  price: number;
  status?: string;
  image_url?: string;
  imageUrl?: string;
  added_by?: string;
  _cost_updated_at?: string;
  _cost_by?: string;
  tracking_code?: string;
  stockId?: string;
}

export interface OrderLikeForSplit {
  id: string;
  customer_name?: string;
  product_name?: string;
  size?: string;
  phone?: string;
  customer_phone?: string;
  transport?: string;
  village?: string;
  district?: string;
  province?: string;
  order_date?: string;
  status?: string;
  status_updated_at?: unknown;
  deposit?: number;
  shipping_fee?: number;
  items?: SplitOrderItemLike[];
  expenses?: Array<{ id: string; name: string; amount: number }>;
  total_cost?: number;
  total_profit?: number;
  total_sales?: number;
  price?: number;
  total_expenses?: number;
  payment_method?: string;
  wallet?: string;
  created_at?: unknown;
  updated_at?: string | null;
  image_url?: string;
  ordered_by?: string;
  agent_id?: string | null;
  is_pre_order?: boolean;
  notes?: string;
  shop_id?: string;
}

export type SplitDepositMode =
  | 'keep_original'
  | 'move_to_split'
  | 'proportional'
  | 'custom';

export interface SplitOrderInput {
  order: OrderLikeForSplit;
  /** Map of item index in `order.items` -> quantity to move into the new split bill */
  selections: Record<number, number>;
  depositMode?: SplitDepositMode;
  customSplitDeposit?: number;
  /** Optional status override for the newly created split bill (defaults to auto-derived from selected items) */
  newOrderStatusOverride?: string;
  /** Pre-generated unique UUID for the new order (also prevents duplicate inserts on retry) */
  newOrderId: string;
  shopSlug?: string;
  nowIso?: string;
}

export interface SplitBillSummary {
  items: SplitOrderItemLike[];
  activeItemsCount: number;
  totalQty: number;
  subtotal: number;
  discountAmount: number;
  totalSales: number;
  productCost: number;
  totalCost: number;
  profit: number;
  deposit: number;
  remainingBalance: number;
  paymentMethod: string;
  status: string;
  notes: string;
}

export interface SplitOrderPlan {
  valid: boolean;
  error?: string;
  originalSales: number;
  originalDeposit: number;
  isOriginalPaidFull: boolean;
  minSplitDeposit: number;
  maxSplitDeposit: number;
  remaining: SplitBillSummary;
  split: SplitBillSummary;
  remainingUpdatePayload: Record<string, unknown>;
  newOrderInsertPayload: Record<string, unknown>;
}

/**
 * Deterministic financial + item snapshot signature used before committing a split
 * so changes made on another device (items, costs, statuses, deposit, discounts, fees)
 * are detected before writing.
 */
export function getOrderSplitSnapshotSignature(
  order?: OrderLikeForSplit | null
): string {
  if (!order) return '';
  const itemsSig = (Array.isArray(order.items) ? order.items : [])
    .map(
      (it) =>
        `${String(it?.id || '')}:${Math.max(1, Math.floor(Number(it?.qty) || 1))}:${Math.max(
          0,
          Number(it?.price) || 0
        )}:${Math.max(0, Number(it?.cost) || 0)}:${String(it?.status || '').trim()}`
    )
    .join('|');
  const expenses = Array.isArray(order.expenses) ? order.expenses : [];
  const expensesSum = expenses.reduce(
    (s, e) => s + Math.max(0, Number(e?.amount) || 0),
    0
  );
  const totalExpenses = Math.max(0, Number(order.total_expenses) || expensesSum);
  return [
    itemsSig,
    Math.max(0, Math.round(Number(order.deposit) || 0)),
    Math.max(0, Number(order.shipping_fee) || 0),
    totalExpenses,
    String(order.payment_method || '').trim(),
    String(order.status || '').trim(),
    String(order.notes || '').trim(),
  ].join('##');
}

const ARRIVED_STATUS_SET = new Set([
  'ເຄື່ອງມາຮອດແລ້ວ',
  'ຂອງມາຮອດແລ້ວ',
  'ของมาถึงแล้ว',
]);

export function isArrivedItemStatus(status?: string | null): boolean {
  return ARRIVED_STATUS_SET.has(String(status || '').trim());
}

/**
 * True if an order has enough active items/quantities to be split into two non-empty bills.
 */
export function canSplitOrder(order?: OrderLikeForSplit | null): boolean {
  if (!order) return false;
  if (String(order.status || '').trim() === CANCELLED_ORDER_STATUS) return false;
  const items = Array.isArray(order.items) ? order.items : [];
  const activeItems = items.filter(
    (it) => it && String(it.status || '').trim() !== CANCELLED_ORDER_STATUS
  );
  if (activeItems.length >= 2) return true;
  return activeItems.some((it) => Math.max(1, Math.floor(Number(it.qty) || 1)) >= 2);
}

/**
 * Convenience selector: picks all arrived items (`ເຄື່ອງມາຮອດແລ້ວ`) if and only if
 * at least one active item remains in the original bill.
 */
export function getArrivedSplitSelections(
  order?: OrderLikeForSplit | null
): Record<number, number> {
  if (!order || !Array.isArray(order.items)) return {};
  const selections: Record<number, number> = {};
  let activeCount = 0;
  let arrivedCount = 0;

  order.items.forEach((it, idx) => {
    if (!it || String(it.status || '').trim() === CANCELLED_ORDER_STATUS) return;
    activeCount += 1;
    if (isArrivedItemStatus(it.status)) {
      arrivedCount += 1;
      selections[idx] = Math.max(1, Math.floor(Number(it.qty) || 1));
    }
  });

  // Never pre-select 100% of active items — must leave at least 1 active item in original bill
  if (arrivedCount === 0 || arrivedCount >= activeCount) {
    return {};
  }
  return selections;
}

function resolveFirstItemImage(
  items: readonly SplitOrderItemLike[],
  fallback?: string
): string {
  for (const it of items) {
    if (!it || String(it.status || '').trim() === CANCELLED_ORDER_STATUS) continue;
    const url = String(it.imageUrl || it.image_url || '').trim();
    if (url) return url;
  }
  return String(fallback || '').trim();
}

function deriveOrderStatusFromItems(
  activeItems: readonly SplitOrderItemLike[],
  fallbackStatus: string
): string {
  const uniqueStatuses = Array.from(
    new Set(
      activeItems
        .map((it) => String(it?.status || '').trim())
        .filter(Boolean)
    )
  );
  if (uniqueStatuses.length === 1) {
    return uniqueStatuses[0];
  }
  const cleanFallback = String(fallbackStatus || '').trim();
  if (cleanFallback && cleanFallback !== CANCELLED_ORDER_STATUS) {
    return cleanFallback;
  }
  return uniqueStatuses[0] || 'ຮັບອໍເດີແລ້ວ';
}

function stripTransientTagsForNewOrder(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  let cleaned = stripCancelAccountingTags(notes);
  cleaned = stripDepositClaimTag(cleaned);
  cleaned = cleaned
    .replace(/\[DEPOSIT_CLAIM_LOCKED\]/gi, '')
    .replace(/\[NOTIFY:\d+\]/gi, '')
    .replace(/\[ARRIVED_NOTIFY:\d+\]/gi, '')
    .replace(/\[CUSTOMER_ITEMS_ALLOWED\]/gi, '')
    .replace(/#STARRED#/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

function computeNextOrderTimestamp(
  origCreatedAt: unknown,
  nowIso: string
): string {
  if (!origCreatedAt) return nowIso;
  const parsed = new Date(String(origCreatedAt));
  if (Number.isNaN(parsed.getTime())) return nowIso;
  // Place split order +1 second after original order so:
  // 1) It stays in the exact same month/day (zero cross-month accounting drift)
  // 2) It appears right above the original bill in descending created_at lists
  return new Date(parsed.getTime() + 1000).toISOString();
}

function resolveShopSlugFromOrder(
  order: OrderLikeForSplit,
  fallbackSlug?: string
): string {
  if (order.shop_id && String(order.shop_id).trim()) {
    return String(order.shop_id).trim().toLowerCase();
  }
  if (typeof order.notes === 'string') {
    const m = order.notes.match(/\[SHOP:([a-zA-Z0-9_-]+)\]/i);
    if (m && m[1]) return m[1].trim().toLowerCase();
  }
  if (typeof order.ordered_by === 'string' && order.ordered_by.startsWith('shop:')) {
    return order.ordered_by.replace('shop:', '').trim().toLowerCase();
  }
  return (fallbackSlug || 'namfon').trim().toLowerCase() || 'namfon';
}

function recalculateAgentMetaInNotes(
  notes: string,
  billSales: number,
  origSales: number
): string {
  const existingMeta = parseOrderAgentMeta(notes);
  if (!existingMeta) return notes;

  let nextCommission = 0;
  if (existingMeta.mode === 'custom') {
    // Split fixed custom commission proportionally so total commission is not doubled
    const origComm = Math.max(0, Number(existingMeta.commission) || 0);
    nextCommission =
      origSales > 0 ? Math.round((origComm * billSales) / origSales) : 0;
  } else {
    const rate = Math.max(0, Number(existingMeta.ratePercent) || 0);
    nextCommission = Math.round((billSales * rate) / 100);
  }

  return setOrderAgentMetaInNotes(notes, {
    ...existingMeta,
    commission: nextCommission,
    wholesaleTotal: Math.max(0, Math.round(billSales - nextCommission)),
  });
}

function emptySummary(): SplitBillSummary {
  return {
    items: [],
    activeItemsCount: 0,
    totalQty: 0,
    subtotal: 0,
    discountAmount: 0,
    totalSales: 0,
    productCost: 0,
    totalCost: 0,
    profit: 0,
    deposit: 0,
    remainingBalance: 0,
    paymentMethod: 'COD',
    status: 'ຮັບອໍເດີແລ້ວ',
    notes: '',
  };
}

/**
 * Plans and validates a Split Order operation, returning live previews and exact Supabase payloads.
 */
export function buildSplitOrderPlan(input: SplitOrderInput): SplitOrderPlan {
  const {
    order,
    selections,
    depositMode = 'keep_original',
    customSplitDeposit,
    newOrderStatusOverride,
    newOrderId,
    shopSlug,
    nowIso = new Date().toISOString(),
  } = input;

  const rawItems = Array.isArray(order?.items) ? order.items : [];
  const origShippingFee = Math.max(0, Number(order?.shipping_fee) || 0);
  const origExpenses = Array.isArray(order?.expenses) ? order.expenses : [];
  const origExpensesSum = origExpenses.reduce(
    (s, e) => s + Math.max(0, Number(e?.amount) || 0),
    0
  );
  const origTotalExpenses = Math.max(
    0,
    Number(order?.total_expenses) || origExpensesSum
  );
  const origDeposit = Math.max(0, Math.round(Number(order?.deposit) || 0));
  const origPaymentMethod = String(order?.payment_method || 'COD').trim() || 'COD';
  const origStatus = String(order?.status || 'ຮັບອໍເດີແລ້ວ').trim() || 'ຮັບອໍເດີແລ້ວ';

  const origActiveItems = rawItems.filter(
    (it) => it && String(it.status || '').trim() !== CANCELLED_ORDER_STATUS
  );
  const origSubtotal = origActiveItems.reduce(
    (sum, it) =>
      sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Math.floor(Number(it.qty) || 1)),
    0
  );
  const origDiscount = parseOrderDiscount(order?.notes);
  const origDiscountAmt = computeDiscountAmount(origSubtotal, origDiscount);
  const origSales = Math.max(0, origSubtotal - origDiscountAmt);

  const isOriginalPaidFull =
    (origPaymentMethod === 'ຈ່າຍແລ້ວ' ||
      origStatus === 'ໄດ້ຮັບເງິນແລ້ວ' ||
      origStatus === 'ປິດບິນແລ້ວ' ||
      origStatus === 'ສຳເລັດ') &&
    !(origDeposit > 0 && origSales > 0 && origDeposit < origSales);

  const invalidResult = (error: string): SplitOrderPlan => ({
    valid: false,
    error,
    originalSales: origSales,
    originalDeposit: origDeposit,
    isOriginalPaidFull,
    minSplitDeposit: 0,
    maxSplitDeposit: 0,
    remaining: emptySummary(),
    split: emptySummary(),
    remainingUpdatePayload: {},
    newOrderInsertPayload: {},
  });

  if (!canSplitOrder(order)) {
    return invalidResult('ອໍເດີນີ້ມີສິນຄ້າບໍ່ພຽງພໍສຳລັບການແຍກບິນ');
  }

  const remainingItems: SplitOrderItemLike[] = [];
  const splitItems: SplitOrderItemLike[] = [];
  const idSuffix = (newOrderId || 'split').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);

  rawItems.forEach((rawItem, idx) => {
    if (!rawItem) return;
    const isCancelledItem =
      String(rawItem.status || '').trim() === CANCELLED_ORDER_STATUS;
    const origQty = Math.max(1, Math.floor(Number(rawItem.qty) || 1));
    const requestedSplit = isCancelledItem
      ? 0
      : Math.max(0, Math.min(origQty, Math.floor(Number(selections[idx]) || 0)));

    if (requestedSplit === 0) {
      remainingItems.push({ ...rawItem, qty: origQty });
    } else if (requestedSplit === origQty) {
      splitItems.push({ ...rawItem, qty: origQty });
    } else {
      // Partial quantity split: preserve exact conservation of qty
      remainingItems.push({ ...rawItem, qty: origQty - requestedSplit });
      splitItems.push({
        ...rawItem,
        id: `${rawItem.id || `item-${idx}`}-sp-${idSuffix}-${idx}`,
        qty: requestedSplit,
      });
    }
  });

  const remainingActive = remainingItems.filter(
    (it) => it && String(it.status || '').trim() !== CANCELLED_ORDER_STATUS
  );

  if (splitItems.length === 0) {
    return invalidResult('ກະລຸນາເລືອກສິນຄ້າຢ່າງໜ້ອຍ 1 ລາຍການເພື່ອແຍກບິນ');
  }
  if (remainingActive.length === 0) {
    return invalidResult('ຕ້ອງເຫຼືອສິນຄ້າໃນບິນເດີມຢ່າງໜ້ອຍ 1 ລາຍການ (ບໍ່ສາມາດແຍກທັງໝົດໄດ້)');
  }

  // ── 1. Subtotals & Discounts (Zero double-counting) ────────────────────────
  const remainingSubtotal = remainingActive.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const splitSubtotal = splitItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );

  let remainingDiscountObj: OrderDiscount | null = null;
  let splitDiscountObj: OrderDiscount | null = null;
  let remainingDiscountAmt = 0;
  let splitDiscountAmt = 0;

  if (origDiscount) {
    if (origDiscount.type === 'percent') {
      remainingDiscountObj = { ...origDiscount };
      splitDiscountObj = { ...origDiscount };
      remainingDiscountAmt = computeDiscountAmount(remainingSubtotal, remainingDiscountObj);
      splitDiscountAmt = computeDiscountAmount(splitSubtotal, splitDiscountObj);
    } else {
      // Fixed amount discount: allocate proportionally so remaining + split === origDiscountAmt exactly
      const totalSub = remainingSubtotal + splitSubtotal;
      let rawSplitDisc =
        totalSub > 0
          ? Math.round((origDiscountAmt * splitSubtotal) / totalSub)
          : 0;
      rawSplitDisc = Math.min(splitSubtotal, Math.max(0, rawSplitDisc));
      let rawRemDisc = origDiscountAmt - rawSplitDisc;
      if (rawRemDisc > remainingSubtotal) {
        const overflow = rawRemDisc - remainingSubtotal;
        rawRemDisc = remainingSubtotal;
        rawSplitDisc = Math.min(splitSubtotal, rawSplitDisc + overflow);
      }
      remainingDiscountAmt = Math.max(0, rawRemDisc);
      splitDiscountAmt = Math.max(0, rawSplitDisc);
      remainingDiscountObj =
        remainingDiscountAmt > 0
          ? { type: 'amount', value: remainingDiscountAmt }
          : null;
      splitDiscountObj =
        splitDiscountAmt > 0 ? { type: 'amount', value: splitDiscountAmt } : null;
    }
  }

  const remainingSales = Math.max(0, remainingSubtotal - remainingDiscountAmt);
  const splitSales = Math.max(0, splitSubtotal - splitDiscountAmt);

  // ── 2. Product Costs & Profits (Shipping & Order Expenses stay on original) ─
  const remainingProductCost = remainingActive.reduce(
    (sum, it) => sum + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const splitProductCost = splitItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );

  const remainingTotalCost =
    remainingProductCost + origShippingFee + origTotalExpenses;
  const splitTotalCost = splitProductCost;

  const remainingProfit = remainingSales - remainingTotalCost;
  const splitProfit = splitSales - splitTotalCost;

  // ── 3. Deposit, Payment Method & Remaining Balance (Exact Conservation) ────
  let remainingDeposit = 0;
  let splitDeposit = 0;
  let remainingPaymentMethod = origPaymentMethod;
  let splitPaymentMethod = 'COD';
  let minSplitDeposit = 0;
  let maxSplitDeposit = 0;

  if (isOriginalPaidFull) {
    remainingPaymentMethod = 'ຈ່າຍແລ້ວ';
    splitPaymentMethod = 'ຈ່າຍແລ້ວ';
    // Preserve exact deposit semantics: if original stored deposit === origSales, allocate proportionally;
    // if original stored deposit === 0 (paid full via payment_method only), keep 0 on both.
    if (origDeposit > 0) {
      remainingDeposit = remainingSales;
      splitDeposit = splitSales;
    } else {
      remainingDeposit = 0;
      splitDeposit = 0;
    }
  } else if (origDeposit > 0) {
    // Bounds so neither bill gets negative deposit, and avoid over-depositing when possible
    const combinedSales = remainingSales + splitSales;
    if (origDeposit <= combinedSales) {
      minSplitDeposit = Math.max(0, origDeposit - remainingSales);
      maxSplitDeposit = Math.min(origDeposit, splitSales);
    } else {
      minSplitDeposit = 0;
      maxSplitDeposit = origDeposit;
    }

    if (depositMode === 'move_to_split') {
      splitDeposit = maxSplitDeposit;
    } else if (depositMode === 'proportional') {
      const ratioSplit =
        combinedSales > 0
          ? Math.round((origDeposit * splitSales) / combinedSales)
          : 0;
      splitDeposit = Math.max(minSplitDeposit, Math.min(maxSplitDeposit, ratioSplit));
    } else if (depositMode === 'custom') {
      const rawCustom = Math.max(0, Math.round(Number(customSplitDeposit) || 0));
      splitDeposit = Math.max(minSplitDeposit, Math.min(maxSplitDeposit, rawCustom));
    } else {
      // 'keep_original': keep as much as fits on original bill, spill any overflow to split bill
      splitDeposit = minSplitDeposit;
    }

    remainingDeposit = Math.max(0, origDeposit - splitDeposit);

    remainingPaymentMethod =
      remainingSales > 0 && remainingDeposit >= remainingSales
        ? 'ຈ່າຍແລ້ວ'
        : 'COD';
    splitPaymentMethod =
      splitSales > 0 && splitDeposit >= splitSales ? 'ຈ່າຍແລ້ວ' : 'COD';
  } else {
    remainingDeposit = 0;
    splitDeposit = 0;
    remainingPaymentMethod = origPaymentMethod === 'ຈ່າຍແລ້ວ' ? 'COD' : origPaymentMethod;
    splitPaymentMethod = 'COD';
  }

  const remainingBalance =
    remainingPaymentMethod === 'ຈ່າຍແລ້ວ' &&
    !(remainingDeposit > 0 && remainingSales > 0 && remainingDeposit < remainingSales)
      ? 0
      : Math.max(0, remainingSales - remainingDeposit);

  const splitBalance =
    splitPaymentMethod === 'ຈ່າຍແລ້ວ' &&
    !(splitDeposit > 0 && splitSales > 0 && splitDeposit < splitSales)
      ? 0
      : Math.max(0, splitSales - splitDeposit);

  // ── 4. Statuses ─────────────────────────────────────────────────────────────
  const nextRemainingStatus = deriveOrderStatusFromItems(remainingActive, origStatus);
  const autoSplitStatus = deriveOrderStatusFromItems(splitItems, origStatus);
  const nextSplitStatus =
    newOrderStatusOverride && newOrderStatusOverride.trim()
      ? newOrderStatusOverride.trim()
      : autoSplitStatus;

  const finalSplitItems: SplitOrderItemLike[] =
    newOrderStatusOverride && newOrderStatusOverride.trim()
      ? splitItems.map((it) => ({ ...it, status: nextSplitStatus }))
      : splitItems;

  // ── 5. Notes & Shop / Agent / Discount Metadata ────────────────────────────
  let remainingNotes = setOrderDiscountInNotes(order.notes || '', remainingDiscountObj);
  remainingNotes = recalculateAgentMetaInNotes(
    remainingNotes,
    remainingSales,
    origSales
  );

  let splitNotes = stripTransientTagsForNewOrder(order.notes || '');
  splitNotes = setOrderDiscountInNotes(splitNotes, splitDiscountObj);
  splitNotes = recalculateAgentMetaInNotes(splitNotes, splitSales, origSales);

  const resolvedShop = resolveShopSlugFromOrder(order, shopSlug);

  // ── 6. Exact Supabase Payloads ─────────────────────────────────────────────
  const remainingFirstName =
    remainingActive[0]?.name || order.product_name || 'ສິນຄ້າ';
  const splitFirstName = finalSplitItems[0]?.name || 'ສິນຄ້າ';

  const remainingImageUrl = resolveFirstItemImage(remainingActive, order.image_url);
  const splitImageUrl = resolveFirstItemImage(finalSplitItems, '');

  const remainingUpdatePayload: Record<string, unknown> = {
    product_name: remainingFirstName,
    items: remainingItems,
    total_sales: remainingSales,
    price: remainingSales,
    total_cost: remainingProductCost,
    total_profit: remainingProfit,
    deposit: remainingDeposit,
    payment_method: remainingPaymentMethod,
    status: nextRemainingStatus,
    status_updated_at: nowIso,
    image_url: remainingImageUrl,
    notes: remainingNotes || null,
    updated_at: nowIso,
  };

  const todayDateStr = (() => {
    const d = new Date(nowIso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  })();

  const rawNewOrderPayload: Record<string, unknown> = {
    id: newOrderId,
    customer_name: order.customer_name || 'ລູກຄ້າທົ່ວໄປ',
    product_name: splitFirstName,
    size: order.size || 'N/A',
    price: splitSales,
    total_sales: splitSales,
    payment_method: splitPaymentMethod,
    status: nextSplitStatus,
    status_updated_at: nowIso,
    phone: order.phone || '',
    customer_phone: order.customer_phone || null,
    transport: order.transport || '',
    village: order.village || '',
    district: order.district || '',
    province: order.province || '',
    order_date: order.order_date || todayDateStr,
    wallet: order.wallet || '',
    deposit: splitDeposit,
    shipping_fee: 0,
    items: finalSplitItems,
    expenses: [],
    total_cost: splitProductCost,
    total_profit: splitProfit,
    total_expenses: 0,
    image_url: splitImageUrl,
    agent_id: order.agent_id || null,
    is_pre_order: Boolean(order.is_pre_order),
    ordered_by: order.ordered_by || '',
    notes: splitNotes || null,
    created_at: computeNextOrderTimestamp(order.created_at, nowIso),
    updated_at: nowIso,
  };

  const newOrderInsertPayload = attachShopMarker(
    rawNewOrderPayload,
    resolvedShop
  ) as Record<string, unknown>;

  const remainingSummary: SplitBillSummary = {
    items: remainingItems,
    activeItemsCount: remainingActive.length,
    totalQty: remainingActive.reduce(
      (s, it) => s + Math.max(1, Number(it.qty) || 1),
      0
    ),
    subtotal: remainingSubtotal,
    discountAmount: remainingDiscountAmt,
    totalSales: remainingSales,
    productCost: remainingProductCost,
    totalCost: remainingTotalCost,
    profit: remainingProfit,
    deposit: remainingDeposit,
    remainingBalance,
    paymentMethod: remainingPaymentMethod,
    status: nextRemainingStatus,
    notes: remainingNotes,
  };

  const splitSummary: SplitBillSummary = {
    items: finalSplitItems,
    activeItemsCount: finalSplitItems.length,
    totalQty: finalSplitItems.reduce(
      (s, it) => s + Math.max(1, Number(it.qty) || 1),
      0
    ),
    subtotal: splitSubtotal,
    discountAmount: splitDiscountAmt,
    totalSales: splitSales,
    productCost: splitProductCost,
    totalCost: splitTotalCost,
    profit: splitProfit,
    deposit: splitDeposit,
    remainingBalance: splitBalance,
    paymentMethod: splitPaymentMethod,
    status: nextSplitStatus,
    notes: String(newOrderInsertPayload.notes || ''),
  };

  return {
    valid: true,
    originalSales: origSales,
    originalDeposit: origDeposit,
    isOriginalPaidFull,
    minSplitDeposit,
    maxSplitDeposit,
    remaining: remainingSummary,
    split: splitSummary,
    remainingUpdatePayload,
    newOrderInsertPayload,
  };
}
