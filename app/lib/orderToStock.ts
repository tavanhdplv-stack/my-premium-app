// app/lib/orderToStock.ts
// Pure helpers for converting order items directly into warehouse stock (`stocks`)
// and updating/removing the source order without double-counting cost or losing R2 images.

import { CANCELLED_ORDER_STATUS } from './companyFinance';
import { computeDiscountAmount, parseOrderDiscount } from './discountUtils';
import { attachShopMarker, stripShopMarker } from './shopFilter';
import { normalizeLaoPhone } from './phoneUtils';

export const STOCK_STATUS_LABEL = 'ສິນຄ້າສະຕັອກ';

export interface StockTransferItem {
  itemIndex: number | null;
  name: string;
  description: string;
  qty: number;
  cost: number;
  price: number;
  imageUrl: string;
  stockId?: string;
}

export interface MoveOrderToStockPlan {
  orderId: string;
  customerName: string;
  orderStatus: string;
  orderImageUrl: string;
  itemIndices: number[];
  items: StockTransferItem[];
  willDeleteOrder: boolean;
  deposit: number;
  walletHint: string;
}

export interface OrderLikeForStock {
  id: string;
  customer_name?: string;
  status?: string;
  deposit?: number;
  transfer_amount?: number;
  shipping_fee?: number;
  total_expenses?: number;
  total_sales?: number;
  total_cost?: number;
  price?: number;
  image_url?: string;
  notes?: string;
  wallet?: string;
  wallet_id?: string;
  items?: Array<{
    id?: string;
    name?: string;
    description?: string;
    qty?: number;
    cost?: number;
    price?: number;
    status?: string;
    imageUrl?: string;
    image_url?: string;
    stockId?: string;
  }>;
}

function resolveItemImageUrl(item: any, orderImageUrl?: string): string {
  const candidates = [item?.imageUrl, item?.image_url, orderImageUrl];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }
  return '';
}

/**
 * Builds a structured transfer plan for one or more order/item selections.
 * - If `itemIndex` is omitted: targets all non-cancelled items of the order (or a fallback single item for legacy orders without `items`).
 * - If `itemIndex` is provided: targets only that specific item.
 * - `willDeleteOrder` is true when zero active (non-cancelled) items remain after removing the targeted item(s).
 */
export function planMoveOrdersToStock(
  orders: readonly OrderLikeForStock[],
  selections: ReadonlyArray<{ orderId: string; itemIndex?: number }>
): MoveOrderToStockPlan[] {
  const orderMap = new Map<string, OrderLikeForStock>();
  for (const o of orders) {
    if (o?.id) orderMap.set(String(o.id), o);
  }

  // Group selections by orderId to avoid duplicate indices on the same order
  const grouped = new Map<string, { fullOrder: boolean; indices: Set<number> }>();
  for (const sel of selections) {
    const oid = String(sel.orderId || '');
    if (!oid || !orderMap.has(oid)) continue;
    const entry = grouped.get(oid) || { fullOrder: false, indices: new Set<number>() };
    if (sel.itemIndex === undefined) {
      entry.fullOrder = true;
    } else {
      entry.indices.add(sel.itemIndex);
    }
    grouped.set(oid, entry);
  }

  const plans: MoveOrderToStockPlan[] = [];

  for (const [orderId, spec] of grouped.entries()) {
    const order = orderMap.get(orderId)!;
    const rawItems = Array.isArray(order.items) ? order.items : [];
    const orderImg = typeof order.image_url === 'string' ? order.image_url.trim() : '';

    const targetedIndices: number[] = [];
    const transferItems: StockTransferItem[] = [];

    if (rawItems.length === 0) {
      // Legacy order without items array
      if (order.status !== CANCELLED_ORDER_STATUS) {
        transferItems.push({
          itemIndex: null,
          name: (order.customer_name || '').trim() || `ສິນຄ້າ #${order.id}`,
          description: '',
          qty: 1,
          cost: Math.max(0, Number(order.total_cost) || 0),
          price: Math.max(0, Number(order.total_sales ?? order.price) || 0),
          imageUrl: orderImg,
        });
      }
    } else {
      rawItems.forEach((it, idx) => {
        if (!it) return;
        const isCancelled = String(it.status || '').trim() === CANCELLED_ORDER_STATUS;
        if (isCancelled) return;
        if (spec.fullOrder || spec.indices.has(idx)) {
          targetedIndices.push(idx);
          transferItems.push({
            itemIndex: idx,
            name: String(it.name || '').trim() || `ສິນຄ້າ #${idx + 1}`,
            description: String(it.description || '').trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            cost: Math.max(0, Number(it.cost) || 0),
            price: Math.max(0, Number(it.price) || 0),
            imageUrl: resolveItemImageUrl(it, rawItems.length === 1 ? orderImg : ''),
            stockId: typeof it.stockId === 'string' && it.stockId.trim() ? it.stockId.trim() : undefined,
          });
        }
      });
    }

    if (transferItems.length === 0) continue;

    const targetedSet = new Set(targetedIndices);
    const remainingActiveCount = rawItems.filter(
      (it, idx) =>
        it &&
        !targetedSet.has(idx) &&
        String(it.status || '').trim() !== CANCELLED_ORDER_STATUS
    ).length;

    const willDeleteOrder = rawItems.length === 0 || remainingActiveCount === 0;
    const rawDeposit = Math.max(
      0,
      Number(order.deposit ?? order.transfer_amount ?? 0) || 0
    );

    plans.push({
      orderId,
      customerName: String(order.customer_name || '').trim(),
      orderStatus: String(order.status || '').trim(),
      orderImageUrl: orderImg,
      itemIndices: targetedIndices,
      items: transferItems,
      willDeleteOrder,
      deposit: willDeleteOrder ? rawDeposit : 0,
      walletHint: String(order.wallet || order.wallet_id || '').trim(),
    });
  }

  return plans;
}

/**
 * Builds the `stocks` table insert payload preserving product name, description,
 * quantity, cost price, selling price, and existing Cloudflare R2 image URL.
 */
export function buildStockInsertPayload(
  item: StockTransferItem,
  plan: Pick<MoveOrderToStockPlan, 'orderId' | 'customerName'>,
  shopSlug: string,
  nowIso: string = new Date().toISOString()
) {
  const cleanShop = (shopSlug || 'namfon').trim().toLowerCase();
  const noteParts: string[] = [];
  if (item.description) {
    noteParts.push(stripShopMarker(item.description).trim());
  }
  const custClean = (plan.customerName || '').trim();
  const isGenericCust = !custClean || custClean === 'ລູກຄ້າທົ່ວໄປ';
  noteParts.push(
    isGenericCust
      ? `ຍ້າຍຈາກອໍເດີ #${plan.orderId}`
      : `ຍ້າຍຈາກອໍເດີ #${plan.orderId} (${custClean})`
  );

  return {
    shop_id: cleanShop,
    item_name: item.name.trim() || 'ສິນຄ້າ',
    quantity: Math.max(1, Number(item.qty) || 1),
    cost_price: Math.max(0, Number(item.cost) || 0),
    selling_price: Math.max(0, Number(item.price) || 0),
    image_url: item.imageUrl || '',
    notes: `#INSTOCK# ${noteParts.filter(Boolean).join(' • ')} [SHOP:${cleanShop}]`,
    created_at: nowIso,
  };
}

export type RemainingOrderResult =
  | { shouldDelete: true }
  | {
      shouldDelete: false;
      items: any[];
      total_sales: number;
      price: number;
      total_cost: number;
      total_profit: number;
      status: string;
      status_updated_at: string;
    };

/**
 * Computes whether the source order should be deleted (no active items remain)
 * or updated with remaining items and recalculated totals.
 */
export function computeRemainingOrderAfterMove(
  order: OrderLikeForStock,
  movedIndices: readonly number[],
  nowIso: string = new Date().toISOString()
): RemainingOrderResult {
  const rawItems = Array.isArray(order.items) ? order.items : [];
  if (rawItems.length === 0) {
    return { shouldDelete: true };
  }

  const movedSet = new Set(movedIndices);
  const remainingItems = rawItems.filter((_, idx) => !movedSet.has(idx));
  const activeRemaining = remainingItems.filter(
    (it) => it && String(it.status || '').trim() !== CANCELLED_ORDER_STATUS
  );

  if (activeRemaining.length === 0) {
    return { shouldDelete: true };
  }

  const itemsSubtotal = activeRemaining.reduce(
    (sum, it) =>
      sum + Math.max(0, Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(order.notes));
  const totalSales = Math.max(0, itemsSubtotal - discountAmt);
  const totalCost = activeRemaining.reduce(
    (sum, it) =>
      sum + Math.max(0, Number(it?.cost) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const totalProfit =
    totalSales -
    totalCost -
    Math.max(0, Number(order.shipping_fee) || 0) -
    Math.max(0, Number(order.total_expenses) || 0);

  // If all remaining active items share one status, keep order status aligned
  const uniqueStatuses = Array.from(
    new Set(activeRemaining.map((it) => String(it?.status || '').trim()).filter(Boolean))
  );
  const nextStatus =
    uniqueStatuses.length === 1
      ? uniqueStatuses[0]
      : String(order.status || 'ຮັບອໍເດີແລ້ວ').trim() || 'ຮັບອໍເດີແລ້ວ';

  return {
    shouldDelete: false,
    items: remainingItems,
    total_sales: totalSales,
    price: totalSales,
    total_cost: totalCost,
    total_profit: totalProfit,
    status: nextStatus,
    status_updated_at: nowIso,
  };
}

/**
 * Builds an income transaction payload when an admin chooses to retain (forfeit)
 * a customer's deposit upon deleting the source order and moving its item(s) to stock.
 */
export function buildForfeitedDepositTxPayload(
  plan: Pick<MoveOrderToStockPlan, 'orderId' | 'customerName' | 'deposit'>,
  walletId: string,
  shopSlug: string,
  nowIso: string = new Date().toISOString(),
  reasonLabel: string = 'ຍ້າຍສິນຄ້າເຂົ້າສະຕັອກ'
) {
  const cleanShop = (shopSlug || 'namfon').trim().toLowerCase();
  const custPart =
    plan.customerName && plan.customerName !== 'ລູກຄ້າທົ່ວໄປ'
      ? ` - ${plan.customerName}`
      : '';

  return {
    shop_id: cleanShop,
    wallet_id: walletId,
    type: 'income' as const,
    amount: Math.max(0, Number(plan.deposit) || 0),
    notes: `ມັດຈຳອໍເດີ #${plan.orderId}${custPart} (${reasonLabel}) [SHOP:${cleanShop}]`,
    date: nowIso.slice(0, 10),
    created_at: nowIso,
  };
}

export interface QuickSellStockParams {
  orderId: string;
  stock: {
    id: string;
    itemName: string;
    costPrice: number;
    sellingPrice: number;
    imageUrl?: string;
    notes?: string;
  };
  quantity: number;
  unitPrice: number;
  customerName?: string;
  phone?: string;
  transport?: string;
  village?: string;
  paymentMethod: 'COD' | 'ຈ່າຍແລ້ວ';
  deposit?: number;
  status?: string;
  walletId?: string;
  orderedBy?: string;
  staffId?: string;
  shopSlug?: string;
  nowIso?: string;
}

/**
 * Builds a complete `orders` insert payload when quick-selling directly from a Stock card.
 * Matches `OrderForm.tsx` schema and preserves `stockId` for seamless stock deduction & zero double-counting.
 */
export function buildQuickSellOrderPayload(params: QuickSellStockParams) {
  const nowIso = params.nowIso || new Date().toISOString();
  const qty = Math.max(1, Math.round(Number(params.quantity) || 1));
  const unitPrice = Math.max(0, Number(params.unitPrice) || 0);
  const unitCost = Math.max(0, Number(params.stock.costPrice) || 0);
  const totalSales = unitPrice * qty;
  const totalCost = unitCost * qty;
  const totalProfit = totalSales - totalCost;
  const orderStatus = (params.status || 'ກຽມສົ່ງເຄື່ອງ').trim() || 'ກຽມສົ່ງເຄື່ອງ';
  const isPaidFull =
    params.paymentMethod === 'ຈ່າຍແລ້ວ' || orderStatus === 'ໄດ້ຮັບເງິນແລ້ວ';
  const finalPaymentMethod: 'COD' | 'ຈ່າຍແລ້ວ' = isPaidFull ? 'ຈ່າຍແລ້ວ' : 'COD';
  const depositAmount = isPaidFull
    ? totalSales
    : Math.max(0, Math.min(totalSales, Number(params.deposit) || 0));

  const cleanPhone = params.phone ? normalizeLaoPhone(params.phone) || params.phone.trim() : '';
  const cleanName = (params.customerName || '').trim() || 'ລູກຄ້າທົ່ວໄປ';
  const cleanShop = (params.shopSlug || 'namfon').trim().toLowerCase();
  const walletId =
    (params.walletId || '').trim() ||
    (cleanShop === 'namfon' ? 'W-COMP' : `W-COMP-${cleanShop}`);

  const d = new Date(nowIso);
  const orderDate = Number.isNaN(d.getTime())
    ? nowIso.slice(0, 10)
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const itemEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: params.stock.itemName.trim() || 'ສິນຄ້າ',
    description: stripShopMarker(params.stock.notes || '')
      .replace(/^#(INSTOCK|ORDERING)#\s*/i, '')
      .trim(),
    qty,
    cost: unitCost,
    price: unitPrice,
    imageUrl: (params.stock.imageUrl || '').trim(),
    stockId: params.stock.id,
    status: orderStatus,
  };

  let notes = '';
  if (params.staffId) {
    notes = `[STAFF:${params.staffId}]`;
  }

  const baseOrder: Record<string, any> = {
    id: params.orderId,
    customer_name: cleanName,
    product_name: itemEntry.name,
    size: 'N/A',
    price: totalSales,
    total_sales: totalSales,
    payment_method: finalPaymentMethod,
    status: orderStatus,
    phone: cleanPhone,
    customer_phone: cleanPhone || null,
    transport: (params.transport || '').trim(),
    village: (params.village || '').trim(),
    district: '',
    province: '',
    order_date: orderDate,
    wallet: walletId,
    deposit: depositAmount,
    shipping_fee: 0,
    items: [itemEntry],
    expenses: [],
    total_cost: totalCost,
    total_profit: totalProfit,
    total_expenses: 0,
    image_url: itemEntry.imageUrl,
    agent_id: null,
    is_pre_order: false,
    ordered_by: (params.orderedBy || '').trim(),
    created_at: nowIso,
    status_updated_at: nowIso,
    ...(notes ? { notes } : {}),
  };

  return attachShopMarker(baseOrder, cleanShop);
}

/**
 * Builds a company expense transaction payload when deleting a stock item while choosing
 * to KEEP its cost in company accounting (e.g. damaged, lost, gifted, or self-used inventory).
 * Intentionally avoids legacy `#STOCK#` prefixes so `isCompanyOperatingExpenseTx` counts it
 * cleanly without double-counting once the `stocks` row is deleted.
 */
export function buildStockWriteoffCostTxPayload(
  stock: {
    itemName: string;
    quantity: number;
    costPrice: number;
  },
  walletId: string,
  shopSlug: string,
  nowIso: string = new Date().toISOString()
) {
  const qty = Math.max(0, Number(stock.quantity) || 0);
  const unitCost = Math.max(0, Number(stock.costPrice) || 0);
  const totalCost = Math.round(qty * unitCost);
  if (totalCost <= 0) return null;

  const cleanShop = (shopSlug || 'namfon').trim().toLowerCase();
  const cleanName = (stock.itemName || 'ສິນຄ້າສະຕັອກ').trim();
  const resolvedWalletId =
    (walletId || '').trim() || (cleanShop === 'namfon' ? 'W-COMP' : `W-COMP-${cleanShop}`);

  return {
    shop_id: cleanShop,
    wallet_id: resolvedWalletId,
    type: 'expense' as const,
    amount: totalCost,
    notes: `ຕົ້ນທຶນສິນຄ້າທີ່ລຶບອອກ: ${cleanName} (${qty} ຊິ້ນ × ${unitCost.toLocaleString('en-US')} ₭) [STOCK_WRITEOFF] [SHOP:${cleanShop}]`,
    date: nowIso.slice(0, 10),
    created_at: nowIso,
  };
}
