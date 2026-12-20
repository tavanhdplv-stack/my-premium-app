// app/lib/companyFinance.ts
// Single source of truth for Company Cost, Revenue, Profit, Stock Cost, Expenses, and Wallet Balance.
// Guarantees 100% mathematical consistency across OrderHome, OrderList, OrderDashboard, and OrderWallet
// with zero double-counting between warehouse stock (`stocks`), sold orders (`orders`), and expenses (`transactions`).

import { computeDiscountAmount, parseOrderDiscount } from './discountUtils';

export const CANCELLED_ORDER_STATUS = 'ຍົກເລີກອໍເດີ';
export const CANCEL_KEEP_COST_TAG = '[CANCEL_KEEP_COST]';
export const CANCEL_KEEP_DEPOSIT_TAG = '[CANCEL_KEEP_DEPOSIT]';

const CANCEL_KEEP_COST_REGEX = /\[CANCEL_KEEP_COST\]/i;
const CANCEL_KEEP_DEPOSIT_REGEX = /\[CANCEL_KEEP_DEPOSIT\]/i;
const CANCEL_ACCOUNTING_TAGS_GLOBAL_REGEX = /\s*\[CANCEL_KEEP_(?:COST|DEPOSIT)\]/gi;

export function hasCancelKeepCostTag(notes?: string | null): boolean {
  return typeof notes === 'string' && CANCEL_KEEP_COST_REGEX.test(notes);
}

export function hasCancelKeepDepositTag(notes?: string | null): boolean {
  return typeof notes === 'string' && CANCEL_KEEP_DEPOSIT_REGEX.test(notes);
}

export function stripCancelAccountingTags(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(CANCEL_ACCOUNTING_TAGS_GLOBAL_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function applyCancelAccountingTags(
  notes: string | null | undefined,
  opts: { keepCost: boolean; keepDeposit: boolean }
): string {
  const cleaned = stripCancelAccountingTags(notes);
  const tags: string[] = [];
  if (opts.keepCost) tags.push(CANCEL_KEEP_COST_TAG);
  if (opts.keepDeposit) tags.push(CANCEL_KEEP_DEPOSIT_TAG);
  if (tags.length === 0) return cleaned;
  return cleaned ? `${cleaned} ${tags.join(' ')}` : tags.join(' ');
}

export function parseFlexibleDateToMs(raw?: any): number | null {
  if (!raw) return null;
  if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isNaN(t) ? null : t;
  }
  if (typeof raw === 'object' && typeof raw.seconds === 'number') {
    return raw.seconds * 1000;
  }
  const str = String(raw).trim();
  if (!str) return null;

  // DD/MM/YYYY
  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(str)) {
    const parts = str.split('/');
    const day = Number(parts[0]);
    const month = Number(parts[1]);
    const year = Number(parts[2]);
    if (day && month && year) {
      return new Date(year, month - 1, day, 12, 0, 0).getTime();
    }
  }

  const t = new Date(str).getTime();
  return Number.isNaN(t) ? null : t;
}

export function ymFromAnyDate(raw?: any): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.substring(0, 7);
  const p = s.split('/');
  if (p.length === 3) {
    const [, m, y] = p;
    if (y && m) return `${y}-${String(m).padStart(2, '0')}`;
  }
  const ms = parseFlexibleDateToMs(raw);
  if (!ms) return null;
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Checks if a transaction is a partner profit split / dividend / owner withdrawal.
 * These are equity distributions, NOT operating company costs.
 */
export function isWithdrawalOrDividendTx(tx: any): boolean {
  const type = String(tx?.type ?? tx?.Type ?? '').toLowerCase();
  if (type === 'profit_split' || type === 'withdraw') return true;
  const note = String(tx?.notes ?? tx?.note ?? tx?.Note ?? '').toLowerCase();
  return (
    note.includes('[ປັນຜົນຮຸ້ນສ່ວນ') ||
    note.includes('ປັນຜົນ') ||
    note.includes('ปันผล') ||
    note.includes('ຖອນ') ||
    note.includes('ถอน') ||
    note.includes('เบิก') ||
    note.includes('หุ้นส่วน') ||
    note.includes('ຮຸ້ນສ່ວນ')
  );
}

/**
 * Checks if a transaction is a legacy `#STOCK#` auto-inserted log from OrderStock.
 * Since warehouse inventory cost is computed directly from `stocks` (unsold) + `orders` (sold),
 * legacy `#STOCK#` rows in `transactions` are excluded to prevent double-counting.
 */
export function isLegacyStockPurchaseTx(tx: any): boolean {
  const note = String(tx?.notes ?? tx?.note ?? tx?.Note ?? '').trim();
  return (
    note.includes('#STOCK#') ||
    note.startsWith('ຊື້ສິນຄ້າເຂົ້າສາງ') ||
    note.startsWith('ຕື່ມສິນຄ້າເຂົ້າສາງ')
  );
}

/**
 * True if the transaction is an operating company expense (from `ລາຍຈ່າຍ` / `OtherExpenses`,
 * `#COMMISSION#` agent payouts, shipping/packaging/ads/rent/utilities, etc.).
 */
export function isCompanyOperatingExpenseTx(tx: any): boolean {
  const type = String(tx?.type ?? tx?.Type ?? '').toLowerCase();
  if (type !== 'expense') return false;
  const note = String(tx?.notes ?? tx?.note ?? tx?.Note ?? '').trim();
  if (note.startsWith('Order #')) return false;
  if (isWithdrawalOrDividendTx(tx)) return false;
  if (isLegacyStockPurchaseTx(tx)) return false;
  return true;
}

/**
 * True if the transaction is a forfeited customer deposit recorded when a cancelled/deleted
 * order's deposit was kept in the company wallet.
 */
export function isForfeitedDepositIncomeTx(tx: any): boolean {
  const type = String(tx?.type ?? tx?.Type ?? '').toLowerCase();
  if (type !== 'income') return false;
  const note = String(tx?.notes ?? tx?.note ?? tx?.Note ?? '').trim();
  return note.startsWith('ມັດຈຳອໍເດີ');
}

export interface OrderFinancialNumbers {
  isCancelled: boolean;
  sales: number;
  productCost: number;
  shippingCost: number;
  orderExpenses: number;
  totalOrderCost: number;
  profit: number;
  deposit: number;
  cashReceived: number;
  isPaidFull: boolean;
  timestampMs: number | null;
}

/**
 * Computes 100% consistent financial numbers for a single order row (supports both raw DB snake_case and camelCase).
 */
export function computeOrderNumbers(order: any): OrderFinancialNumbers {
  const status = String(order?.status || '').trim();
  const isCancelled = status === CANCELLED_ORDER_STATUS;
  const timestampMs =
    (typeof order?.__createdAtVal === 'number' ? order.__createdAtVal : null) ??
    (typeof order?.__created_atVal === 'number' ? order.__created_atVal : null) ??
    parseFlexibleDateToMs(
      order?.created_at ?? order?.createdAt ?? order?.order_date ?? order?.orderDate ?? order?.Date
    );

  if (isCancelled) {
    const keepCost = hasCancelKeepCostTag(order?.notes);
    const keepDeposit = hasCancelKeepDepositTag(order?.notes);
    if (!keepCost && !keepDeposit) {
      return {
        isCancelled: true,
        sales: 0,
        productCost: 0,
        shippingCost: 0,
        orderExpenses: 0,
        totalOrderCost: 0,
        profit: 0,
        deposit: 0,
        cashReceived: 0,
        isPaidFull: false,
        timestampMs,
      };
    }

    const allItems = Array.isArray(order?.items) ? order.items : [];
    const itemsCostSum = allItems.reduce(
      (sum: number, it: any) =>
        sum + Math.max(0, Number(it?.cost) || 0) * Math.max(1, Number(it?.qty) || 1),
      0
    );
    const storedCost =
      Number(order?.total_cost ?? order?.totalCost ?? order?.CostPrice) || 0;
    const productCost = keepCost ? (itemsCostSum > 0 ? itemsCostSum : Math.max(0, storedCost)) : 0;
    const shippingCost = keepCost
      ? Math.max(
          0,
          Number(
            order?.shipping_fee ??
              order?.shippingFee ??
              order?.shipping_cost ??
              order?.OrderShippingFee
          ) || 0
        )
      : 0;
    const orderExpenses = keepCost
      ? Math.max(
          0,
          Number(
            order?.total_expenses ?? order?.totalExpenses ?? order?.AdditionalCost
          ) || 0
        )
      : 0;
    const totalOrderCost = productCost + shippingCost + orderExpenses;

    const retainedDeposit = keepDeposit
      ? Math.max(
          0,
          Number(
            order?.deposit ??
              order?.transfer_amount ??
              order?.DepositAmount ??
              order?.['ຍອດມັດຈຳ']
          ) || 0
        )
      : 0;

    return {
      isCancelled: true,
      sales: 0,
      productCost,
      shippingCost,
      orderExpenses,
      totalOrderCost,
      profit: retainedDeposit - totalOrderCost,
      deposit: retainedDeposit,
      cashReceived: retainedDeposit,
      isPaidFull: false,
      timestampMs,
    };
  }

  const items = Array.isArray(order?.items) ? order.items : [];
  const activeItems = items.filter((it: any) => String(it?.status || '').trim() !== CANCELLED_ORDER_STATUS);

  const itemsSubtotal = activeItems.reduce(
    (sum: number, it: any) =>
      sum + (Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const discount = parseOrderDiscount(order?.notes);
  const discountAmount = computeDiscountAmount(itemsSubtotal, discount);

  const storedSales =
    Number(order?.total_sales ?? order?.totalSales ?? order?.price ?? order?.SellingPrice) || 0;
  const sales =
    itemsSubtotal > 0 ? Math.max(0, itemsSubtotal - discountAmount) : Math.max(0, storedSales);

  const itemsCostSum = activeItems.reduce(
    (sum: number, it: any) =>
      sum + (Number(it?.cost) || 0) * Math.max(1, Number(it?.qty) || 1),
    0
  );
  const storedCost =
    Number(order?.total_cost ?? order?.totalCost ?? order?.CostPrice) || 0;
  const productCost = itemsCostSum > 0 ? itemsCostSum : Math.max(0, storedCost);

  const shippingCost = Math.max(
    0,
    Number(
      order?.shipping_fee ??
        order?.shippingFee ??
        order?.shipping_cost ??
        order?.OrderShippingFee
    ) || 0
  );

  const orderExpenses = Math.max(
    0,
    Number(
      order?.total_expenses ?? order?.totalExpenses ?? order?.AdditionalCost
    ) || 0
  );

  const totalOrderCost = productCost + shippingCost + orderExpenses;
  const profit = sales - totalOrderCost;

  const deposit = Math.max(
    0,
    Number(
      order?.deposit ??
        order?.transfer_amount ??
        order?.DepositAmount ??
        order?.['ຍອດມັດຈຳ']
    ) || 0
  );

  const paymentMethod = String(
    order?.payment_method ?? order?.paymentMethod ?? order?.PaymentMethod ?? 'COD'
  ).trim();
  const isPaidFull =
    paymentMethod === 'ຈ່າຍແລ້ວ' ||
    status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
    status === 'ປິດບິນແລ້ວ' ||
    status === 'ສຳເລັດ';

  const cashReceived = isPaidFull ? sales : deposit;

  return {
    isCancelled: false,
    sales,
    productCost,
    shippingCost,
    orderExpenses,
    totalOrderCost,
    profit,
    deposit,
    cashReceived,
    isPaidFull,
    timestampMs,
  };
}

export interface StockCostNumbers {
  id: string;
  itemName: string;
  quantity: number;
  costPrice: number;
  totalCost: number;
  timestampMs: number | null;
}

export function computeStockItemNumbers(stock: any): StockCostNumbers {
  const quantity = Math.max(0, Number(stock?.quantity) || 0);
  const costPrice = Math.max(0, Number(stock?.cost_price) || Number(stock?.costPrice) || 0);
  const totalCost = quantity * costPrice;
  const timestampMs =
    (typeof stock?.__createdAtVal === 'number' ? stock.__createdAtVal : null) ??
    parseFlexibleDateToMs(stock?.created_at ?? stock?.createdAt ?? stock?.created_at_client);

  return {
    id: String(stock?.id || ''),
    itemName: String(stock?.item_name || stock?.itemName || '').trim(),
    quantity,
    costPrice,
    totalCost,
    timestampMs,
  };
}

export interface PeriodCompanyFinancials {
  orderCount: number;
  activeOrderCount: number;
  revenue: number;
  actualCashIn: number;
  deposit: number;
  // Cost Breakdown
  orderProductCost: number;
  orderShippingCost: number;
  orderExtraExpenses: number;
  unsoldStockCost: number;
  generalExpenses: number;
  // Unified Total Company Cost (All 5 combined!)
  totalCompanyCost: number;
  // Profits
  expectedProfit: number; // revenue - totalCompanyCost
  netProfit: number;      // actualCashIn - totalCompanyCost
}

/**
 * Computes the unified company financials for any selected period range.
 * Combines:
 * 1. Order product cost (`orderProductCost`)
 * 2. Warehouse unsold stock cost (`unsoldStockCost`)
 * 3. Order shipping fees (`orderShippingCost`)
 * 4. Order extra expenses (`orderExtraExpenses`)
 * 5. General operating expenses from `ລາຍຈ່າຍ` (`generalExpenses`)
 * into ONE unified `totalCompanyCost` with 0% double-counting.
 */
export function computePeriodCompanyFinancials(params: {
  orders: any[];
  stocks: any[];
  transactions: any[];
  periodRange?: { start: Date; end: Date; isAll: boolean };
}): PeriodCompanyFinancials {
  const { orders = [], stocks = [], transactions = [], periodRange } = params;
  const isAll = !periodRange || periodRange.isAll;
  const startMs = periodRange ? periodRange.start.getTime() : 0;
  const endMs = periodRange ? periodRange.end.getTime() : Number.MAX_SAFE_INTEGER;

  let orderCount = 0;
  let activeOrderCount = 0;
  let revenue = 0;
  let actualCashIn = 0;
  let deposit = 0;
  let orderProductCost = 0;
  let orderShippingCost = 0;
  let orderExtraExpenses = 0;

  for (const o of orders) {
    const nums = computeOrderNumbers(o);
    if (!isAll) {
      if (!nums.timestampMs || nums.timestampMs < startMs || nums.timestampMs > endMs) {
        continue;
      }
    }
    orderCount += 1;
    if (nums.isCancelled) {
      if (nums.totalOrderCost > 0 || nums.cashReceived > 0 || nums.deposit > 0) {
        actualCashIn += nums.cashReceived;
        deposit += nums.deposit;
        orderProductCost += nums.productCost;
        orderShippingCost += nums.shippingCost;
        orderExtraExpenses += nums.orderExpenses;
      }
      continue;
    }

    activeOrderCount += 1;
    revenue += nums.sales;
    actualCashIn += nums.cashReceived;
    deposit += nums.deposit;
    orderProductCost += nums.productCost;
    orderShippingCost += nums.shippingCost;
    orderExtraExpenses += nums.orderExpenses;
  }

  // Unsold Stock Cost in Warehouse
  let unsoldStockCost = 0;
  for (const s of stocks) {
    const sNums = computeStockItemNumbers(s);
    if (sNums.totalCost <= 0) continue;
    if (!isAll && sNums.timestampMs) {
      if (sNums.timestampMs < startMs || sNums.timestampMs > endMs) {
        continue;
      }
    }
    unsoldStockCost += sNums.totalCost;
  }

  // General Operating Expenses & Forfeited Deposits from `transactions`
  let generalExpenses = 0;
  for (const t of transactions) {
    if (isForfeitedDepositIncomeTx(t)) {
      if (!isAll) {
        const tMs = parseFlexibleDateToMs(t?.date ?? t?.Date ?? t?.created_at);
        if (!tMs || tMs < startMs || tMs > endMs) continue;
      }
      const amt = Math.max(0, Number(t?.amount ?? t?.Amount) || 0);
      if (amt > 0) {
        revenue += amt;
        actualCashIn += amt;
        deposit += amt;
      }
      continue;
    }
    if (!isCompanyOperatingExpenseTx(t)) continue;
    if (!isAll) {
      const tMs = parseFlexibleDateToMs(t?.date ?? t?.Date ?? t?.created_at);
      if (!tMs || tMs < startMs || tMs > endMs) continue;
    }
    generalExpenses += Math.max(0, Number(t?.amount ?? t?.Amount) || 0);
  }

  const totalCompanyCost =
    orderProductCost +
    orderShippingCost +
    orderExtraExpenses +
    unsoldStockCost +
    generalExpenses;

  const expectedProfit = revenue - totalCompanyCost;
  const netProfit = actualCashIn - totalCompanyCost;

  return {
    orderCount,
    activeOrderCount,
    revenue,
    actualCashIn,
    deposit,
    orderProductCost,
    orderShippingCost,
    orderExtraExpenses,
    unsoldStockCost,
    generalExpenses,
    totalCompanyCost,
    expectedProfit,
    netProfit,
  };
}

export function orderBelongsToWallet(
  wallet: { id: string; name: string; type: string },
  oWalletRaw?: string | null
): boolean {
  const oWalletId = String(oWalletRaw || '').trim();
  if (wallet.type === 'W-COMP') {
    return (
      !oWalletId ||
      oWalletId === 'W-COMP' ||
      oWalletId === wallet.id ||
      oWalletId === wallet.name ||
      oWalletId.includes('ບໍລິສັດ') ||
      oWalletId.includes('BCEL') ||
      oWalletId.includes('W-COMP')
    );
  }
  const clean = (wallet.name || '').split(/[(\s]/)[0].trim();
  return oWalletId === wallet.name || oWalletId === wallet.id || (Boolean(clean) && oWalletId.includes(clean));
}

/**
 * Computes all-time total balance across all company (non-partner) wallets,
 * deducting all order costs, unsold stock costs, operating expenses, and partner withdrawals/dividends
 * with zero double-counting.
 */
export function computeAllCompanyWalletsBalance(params: {
  wallets: any[];
  orders: any[];
  stocks: any[];
  transactions: any[];
}): number {
  const { wallets = [], orders = [], stocks = [], transactions = [] } = params;
  const companyWallets = wallets.filter((w) => w.type !== 'partner');
  const validCompanyWalletIds = new Set(companyWallets.map((w) => String(w.id)));

  let totalIn = 0;
  let totalOut = 0;

  // 1. Manual transactions on company wallets (excluding legacy #STOCK# duplicates)
  for (const t of transactions) {
    const wid = String(t?.wallet_id ?? t?.walletId ?? '');
    if (validCompanyWalletIds.size > 0 && !validCompanyWalletIds.has(wid)) continue;
    if (isLegacyStockPurchaseTx(t)) continue;

    const amt = Math.max(0, Number(t?.amount ?? t?.Amount) || 0);
    const type = String(t?.type ?? t?.Type ?? '').toLowerCase();
    if (type === 'income') {
      totalIn += amt;
    } else {
      totalOut += amt;
    }
  }

  // 2. Active orders (and cancelled orders with retained cost/deposit) belonging to company wallets
  for (const o of orders) {
    const nums = computeOrderNumbers(o);
    if (nums.isCancelled && nums.totalOrderCost === 0 && nums.cashReceived === 0) continue;
    const rawW = o?.wallet ?? o?.wallet_id ?? '';
    const belongsToCompany =
      companyWallets.length === 0 ||
      companyWallets.some((w) => orderBelongsToWallet(w, rawW));
    if (!belongsToCompany) continue;

    totalIn += nums.cashReceived;
    totalOut += nums.totalOrderCost;
  }

  // 3. Unsold stock in warehouse (invested from main company wallet W-COMP)
  for (const s of stocks) {
    const sNums = computeStockItemNumbers(s);
    if (sNums.totalCost > 0) {
      totalOut += sNums.totalCost;
    }
  }

  return totalIn - totalOut;
}
