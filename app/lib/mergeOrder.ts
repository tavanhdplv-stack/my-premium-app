// app/lib/mergeOrder.ts
// Pure, deterministic Merge Order (ລວມອໍເດີ / ລວມບິນ) engine.
// Guarantees mathematical conservation when merging 1+ source bills into a target bill:
//   - Zero lost or duplicated items/quantities
//   - Exact conservation of sales, discounts, product cost, shipping fee, order expenses, and profit
//   - Exact conservation of deposits & paid-in-full credit (handles paid-full with deposit=0 + COD merges)
//   - Fills missing shipping fields on target from sources without overwriting existing target info

import { CANCELLED_ORDER_STATUS } from './companyFinance';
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
import {
  type OrderLikeForSplit,
  type SplitOrderItemLike,
} from './splitOrder';

export interface MergeOrderInput {
  target: OrderLikeForSplit;
  sources: OrderLikeForSplit[];
  nowIso?: string;
}

export interface MergeOrderSummary {
  items: SplitOrderItemLike[];
  activeItemsCount: number;
  totalQty: number;
  subtotal: number;
  discountAmount: number;
  totalSales: number;
  productCost: number;
  shippingFee: number;
  totalExpenses: number;
  totalCost: number;
  profit: number;
  deposit: number;
  remainingBalance: number;
  paymentMethod: string;
  status: string;
  notes: string;
}

export interface MergeOrderPlan {
  valid: boolean;
  error?: string;
  sourceIds: string[];
  merged: MergeOrderSummary;
  targetUpdatePayload: Record<string, unknown>;
}

const PAID_FULL_STATUSES = new Set(['ໄດ້ຮັບເງິນແລ້ວ', 'ປິດບິນແລ້ວ', 'ສຳເລັດ']);

function isCancelledStatus(status?: string | null): boolean {
  return String(status || '').trim() === CANCELLED_ORDER_STATUS;
}

export function canMergeTargetOrder(order?: OrderLikeForSplit | null): boolean {
  if (!order || !order.id) return false;
  return !isCancelledStatus(order.status);
}

export function canMergeSourceOrder(
  source?: OrderLikeForSplit | null,
  targetId?: string | null
): boolean {
  if (!source || !source.id) return false;
  if (targetId && source.id === targetId) return false;
  return !isCancelledStatus(source.status);
}

function getNormalizedItemsForBill(
  order: OrderLikeForSplit,
  fallbackIdPrefix: string
): SplitOrderItemLike[] {
  const raw = Array.isArray(order.items) ? order.items : [];
  if (raw.length > 0) {
    return raw
      .filter((it): it is SplitOrderItemLike => Boolean(it))
      .map((it) => ({
        ...it,
        qty: Math.max(1, Math.floor(Number(it.qty) || 1)),
        price: Math.max(0, Number(it.price) || 0),
        cost: Math.max(0, Number(it.cost) || 0),
      }));
  }

  // Legacy single-product row without items[] array
  const legacySales = Math.max(
    0,
    Number(order.total_sales) || Number(order.price) || 0
  );
  const legacyCost = Math.max(0, Number(order.total_cost) || 0);
  if (legacySales > 0 || legacyCost > 0 || String(order.product_name || '').trim()) {
    return [
      {
        id: `${fallbackIdPrefix}-legacy`,
        name: String(order.product_name || 'ສິນຄ້າ').trim() || 'ສິນຄ້າ',
        qty: 1,
        price: legacySales,
        cost: legacyCost,
        status: String(order.status || 'ຮັບອໍເດີແລ້ວ').trim() || 'ຮັບອໍເດີແລ້ວ',
        ...(order.image_url ? { image_url: order.image_url, imageUrl: order.image_url } : {}),
      },
    ];
  }
  return [];
}

function computeBillStats(order: OrderLikeForSplit, items: SplitOrderItemLike[]) {
  const activeItems = items.filter((it) => !isCancelledStatus(it.status));
  const subtotal = activeItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const discount = parseOrderDiscount(order.notes);
  const discountAmt = computeDiscountAmount(subtotal, discount);
  const sales = Math.max(0, subtotal - discountAmt);

  const productCost = activeItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const shippingFee = Math.max(0, Number(order.shipping_fee) || 0);
  const expenses = Array.isArray(order.expenses) ? order.expenses : [];
  const expensesSum = expenses.reduce(
    (s, e) => s + Math.max(0, Number(e?.amount) || 0),
    0
  );
  const totalExpenses = Math.max(0, Number(order.total_expenses) || expensesSum);
  const rawDeposit = Math.max(0, Math.round(Number(order.deposit) || 0));
  const paymentMethod = String(order.payment_method || 'COD').trim() || 'COD';
  const status = String(order.status || 'ຮັບອໍເດີແລ້ວ').trim() || 'ຮັບອໍເດີແລ້ວ';

  const isPaidFull =
    (paymentMethod === 'ຈ່າຍແລ້ວ' || PAID_FULL_STATUSES.has(status)) &&
    !(rawDeposit > 0 && sales > 0 && rawDeposit < sales);

  // Effective cash already paid for this bill (if paid full with stored deposit=0, full sales was paid)
  const effectivePaid = isPaidFull ? Math.max(rawDeposit, sales) : rawDeposit;

  return {
    activeItems,
    subtotal,
    discount,
    discountAmt,
    sales,
    productCost,
    shippingFee,
    expenses,
    totalExpenses,
    rawDeposit,
    paymentMethod,
    status,
    isPaidFull,
    effectivePaid,
  };
}

function resolveFirstItemImage(
  items: readonly SplitOrderItemLike[],
  fallback?: string
): string {
  for (const it of items) {
    if (!it || isCancelledStatus(it.status)) continue;
    const url = String(it.imageUrl || it.image_url || '').trim();
    if (url) return url;
  }
  return String(fallback || '').trim();
}

function deriveMergedStatus(
  activeItems: readonly SplitOrderItemLike[],
  fallbackStatus: string
): string {
  const uniqueStatuses = Array.from(
    new Set(
      activeItems
        .map((it) => String(it?.status || '').trim())
        .filter((s) => Boolean(s) && !isCancelledStatus(s))
    )
  );
  if (uniqueStatuses.length === 1) {
    return uniqueStatuses[0];
  }
  const cleanFallback = String(fallbackStatus || '').trim();
  if (cleanFallback && !isCancelledStatus(cleanFallback)) {
    return cleanFallback;
  }
  return uniqueStatuses[0] || 'ຮັບອໍເດີແລ້ວ';
}

function firstNonEmpty(...vals: Array<string | null | undefined>): string {
  for (const v of vals) {
    const trimmed = String(v || '').trim();
    if (trimmed) return trimmed;
  }
  return '';
}

function emptyMergeSummary(): MergeOrderSummary {
  return {
    items: [],
    activeItemsCount: 0,
    totalQty: 0,
    subtotal: 0,
    discountAmount: 0,
    totalSales: 0,
    productCost: 0,
    shippingFee: 0,
    totalExpenses: 0,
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
 * Plans and validates merging one or more source orders into a target order.
 */
export function buildMergeOrderPlan(input: MergeOrderInput): MergeOrderPlan {
  const { target, sources, nowIso = new Date().toISOString() } = input;

  const invalid = (error: string): MergeOrderPlan => ({
    valid: false,
    error,
    sourceIds: [],
    merged: emptyMergeSummary(),
    targetUpdatePayload: {},
  });

  if (!canMergeTargetOrder(target)) {
    return invalid('ບໍ່ສາມາດລວມເຂົ້າບິນທີ່ຖືກຍົກເລີກແລ້ວໄດ້');
  }

  // Deduplicate source orders by ID and reject invalid/cancelled/self sources
  const seenIds = new Set<string>([target.id]);
  const validSources: OrderLikeForSplit[] = [];
  for (const src of Array.isArray(sources) ? sources : []) {
    if (!src || !src.id) continue;
    if (seenIds.has(src.id)) continue;
    if (!canMergeSourceOrder(src, target.id)) {
      return invalid('ບໍ່ສາມາດລວມບິນທີ່ຖືກຍົກເລີກແລ້ວໄດ້');
    }
    seenIds.add(src.id);
    validSources.push(src);
  }

  if (validSources.length === 0) {
    return invalid('ກະລຸນາເລືອກອໍເດີຢ່າງໜ້ອຍ 1 ບິນເພື່ອນຳມາລວມ');
  }

  const targetShort = String(target.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || 'tgt';
  const targetItems = getNormalizedItemsForBill(target, `t-${targetShort}`);
  const targetStats = computeBillStats(target, targetItems);

  const usedItemIds = new Set<string>(
    targetItems.map((it) => String(it.id || '')).filter(Boolean)
  );
  const mergedItems: SplitOrderItemLike[] = [...targetItems];

  const sourceStatsList = validSources.map((src, sIdx) => {
    const srcShort = String(src.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6) || `s${sIdx}`;
    const srcItems = getNormalizedItemsForBill(src, `s-${srcShort}`);
    const stats = computeBillStats(src, srcItems);

    // Append active items from source, guaranteeing unique item IDs
    stats.activeItems.forEach((it, itemIdx) => {
      let nextId = String(it.id || '').trim();
      if (!nextId || usedItemIds.has(nextId)) {
        nextId = `${nextId || 'item'}-mg-${srcShort}-${itemIdx}`;
        let dedup = 1;
        while (usedItemIds.has(nextId)) {
          nextId = `${nextId}-${dedup++}`;
        }
      }
      usedItemIds.add(nextId);
      mergedItems.push({ ...it, id: nextId });
    });

    return { src, stats };
  });

  const mergedActiveItems = mergedItems.filter((it) => !isCancelledStatus(it.status));

  // ── 1. Sales & Discounts (exact conservation) ──────────────────────────────
  const mergedSubtotal = mergedActiveItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );

  const combinedDiscountAmt =
    targetStats.discountAmt +
    sourceStatsList.reduce((sum, s) => sum + s.stats.discountAmt, 0);

  let mergedDiscountObj: OrderDiscount | null = null;
  if (combinedDiscountAmt > 0) {
    // Preserve percent discount tag only if every bill with a subtotal used the exact same percent
    // and the recomputed percent amount equals the exact combined discount.
    const allDiscounts = [targetStats.discount, ...sourceStatsList.map((s) => s.stats.discount)];
    const firstPct =
      targetStats.discount?.type === 'percent' ? targetStats.discount.value : null;
    const allSamePct =
      firstPct !== null &&
      allDiscounts.every((d) => d && d.type === 'percent' && d.value === firstPct) &&
      computeDiscountAmount(mergedSubtotal, { type: 'percent', value: firstPct }) ===
        combinedDiscountAmt;

    mergedDiscountObj = allSamePct
      ? { type: 'percent', value: firstPct! }
      : { type: 'amount', value: Math.min(mergedSubtotal, combinedDiscountAmt) };
  }

  const finalDiscountAmt = computeDiscountAmount(mergedSubtotal, mergedDiscountObj);
  const mergedSales = Math.max(0, mergedSubtotal - finalDiscountAmt);

  // ── 2. Costs, Shipping, Expenses & Profit (exact conservation) ─────────────
  const mergedProductCost = mergedActiveItems.reduce(
    (sum, it) => sum + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1),
    0
  );
  const mergedShippingFee =
    targetStats.shippingFee +
    sourceStatsList.reduce((sum, s) => sum + s.stats.shippingFee, 0);

  const usedExpIds = new Set<string>();
  const mergedExpenses: Array<{ id: string; name: string; amount: number }> = [];
  for (const expList of [targetStats.expenses, ...sourceStatsList.map((s) => s.stats.expenses)]) {
    for (const e of expList) {
      if (!e) continue;
      let expId = String(e.id || '').trim() || `exp-${mergedExpenses.length + 1}`;
      while (usedExpIds.has(expId)) {
        expId = `${expId}-m`;
      }
      usedExpIds.add(expId);
      mergedExpenses.push({
        id: expId,
        name: String(e.name || ''),
        amount: Math.max(0, Number(e.amount) || 0),
      });
    }
  }
  const mergedTotalExpenses =
    targetStats.totalExpenses +
    sourceStatsList.reduce((sum, s) => sum + s.stats.totalExpenses, 0);

  const mergedTotalCost = mergedProductCost + mergedShippingFee + mergedTotalExpenses;
  const mergedProfit = mergedSales - mergedTotalCost;

  // ── 3. Deposit, Paid-Full Credit & Payment Method (exact conservation) ─────
  const allBillsPaidFull =
    targetStats.isPaidFull && sourceStatsList.every((s) => s.stats.isPaidFull);
  const anyStoredDeposit =
    targetStats.rawDeposit > 0 || sourceStatsList.some((s) => s.stats.rawDeposit > 0);
  const totalEffectivePaid =
    targetStats.effectivePaid +
    sourceStatsList.reduce((sum, s) => sum + s.stats.effectivePaid, 0);

  let mergedDeposit = 0;
  let mergedPaymentMethod = 'COD';

  if (allBillsPaidFull) {
    mergedPaymentMethod = 'ຈ່າຍແລ້ວ';
    mergedDeposit = anyStoredDeposit ? Math.min(totalEffectivePaid, mergedSales) : 0;
  } else if (totalEffectivePaid > 0) {
    mergedDeposit = totalEffectivePaid;
    mergedPaymentMethod =
      mergedSales > 0 && mergedDeposit >= mergedSales ? 'ຈ່າຍແລ້ວ' : 'COD';
  } else {
    mergedDeposit = 0;
    mergedPaymentMethod =
      targetStats.paymentMethod === 'ຈ່າຍແລ້ວ' ? 'COD' : targetStats.paymentMethod;
  }

  const remainingBalance =
    mergedPaymentMethod === 'ຈ່າຍແລ້ວ' &&
    !(mergedDeposit > 0 && mergedSales > 0 && mergedDeposit < mergedSales)
      ? 0
      : Math.max(0, mergedSales - mergedDeposit);

  // ── 4. Status & Notes (Discount + Agent Meta) ──────────────────────────────
  const nextStatus = deriveMergedStatus(mergedActiveItems, targetStats.status);
  let nextNotes = setOrderDiscountInNotes(target.notes || '', mergedDiscountObj);

  // Recalculate agent metadata if present on target or sources
  const targetAgent = parseOrderAgentMeta(nextNotes);
  const sourceAgents = sourceStatsList
    .map((s) => parseOrderAgentMeta(s.src.notes))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));
  if (targetAgent) {
    const nextCommission =
      targetAgent.mode === 'custom'
        ? Math.max(0, Number(targetAgent.commission) || 0) +
          sourceAgents.reduce((sum, m) => sum + Math.max(0, Number(m.commission) || 0), 0)
        : Math.round((mergedSales * Math.max(0, Number(targetAgent.ratePercent) || 0)) / 100);
    nextNotes = setOrderAgentMetaInNotes(nextNotes, {
      ...targetAgent,
      commission: nextCommission,
      wholesaleTotal: Math.max(0, Math.round(mergedSales - nextCommission)),
    });
  }

  // ── 5. Preserve Target Shipping Info & Backfill Any Missing Fields ─────────
  const nextTransport = firstNonEmpty(target.transport, ...validSources.map((s) => s.transport));
  const nextVillage = firstNonEmpty(target.village, ...validSources.map((s) => s.village));
  const nextDistrict = firstNonEmpty(target.district, ...validSources.map((s) => s.district));
  const nextProvince = firstNonEmpty(target.province, ...validSources.map((s) => s.province));
  const nextCustomerPhone = firstNonEmpty(
    target.customer_phone,
    ...validSources.map((s) => s.customer_phone)
  );

  const firstProductName =
    mergedActiveItems[0]?.name || target.product_name || 'ສິນຄ້າ';
  const firstImageUrl = resolveFirstItemImage(mergedActiveItems, target.image_url);

  const targetUpdatePayload: Record<string, unknown> = {
    product_name: firstProductName,
    items: mergedItems,
    total_sales: mergedSales,
    price: mergedSales,
    total_cost: mergedProductCost,
    total_profit: mergedProfit,
    shipping_fee: mergedShippingFee,
    expenses: mergedExpenses,
    total_expenses: mergedTotalExpenses,
    deposit: mergedDeposit,
    payment_method: mergedPaymentMethod,
    status: nextStatus,
    status_updated_at: nowIso,
    image_url: firstImageUrl,
    transport: nextTransport,
    village: nextVillage,
    district: nextDistrict,
    province: nextProvince,
    customer_phone: nextCustomerPhone || null,
    notes: nextNotes || null,
    updated_at: nowIso,
  };

  const merged: MergeOrderSummary = {
    items: mergedItems,
    activeItemsCount: mergedActiveItems.length,
    totalQty: mergedActiveItems.reduce(
      (sum, it) => sum + Math.max(1, Number(it.qty) || 1),
      0
    ),
    subtotal: mergedSubtotal,
    discountAmount: finalDiscountAmt,
    totalSales: mergedSales,
    productCost: mergedProductCost,
    shippingFee: mergedShippingFee,
    totalExpenses: mergedTotalExpenses,
    totalCost: mergedTotalCost,
    profit: mergedProfit,
    deposit: mergedDeposit,
    remainingBalance,
    paymentMethod: mergedPaymentMethod,
    status: nextStatus,
    notes: nextNotes,
  };

  return {
    valid: true,
    sourceIds: validSources.map((s) => s.id),
    merged,
    targetUpdatePayload,
  };
}
