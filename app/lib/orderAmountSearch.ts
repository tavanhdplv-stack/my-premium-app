import { computeDiscountAmount, parseOrderDiscount } from './discountUtils';

export type AmountSearchQuery =
  | { kind: 'single'; value: number; digits: string }
  | { kind: 'range'; min: number; max: number };

export type AmountMatchType = 'cod' | 'total' | 'deposit';

export interface OrderAmountBreakdown {
  cod: number;
  totalSales: number;
  deposit: number;
}

export interface OrderAmountMatch {
  score: number;
  matchType: AmountMatchType;
  matchedAmount: number;
  exact: boolean;
}

function parseSingleToken(token: string): number | null {
  const cleaned = token
    .trim()
    .toLowerCase()
    .replace(/[₭,\s]/g, '');
  if (!cleaned) return null;

  const kMatch = cleaned.match(/^(\d+(?:\.\d+)?)k$/);
  if (kMatch) {
    const n = Math.round(Number(kMatch[1]) * 1000);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const n = Math.round(Number(cleaned));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  const digitsOnly = cleaned.replace(/\D/g, '');
  if (!digitsOnly) return null;
  const n = Number(digitsOnly);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Parses an amount search query supporting:
 * - Plain or comma-formatted numbers: "79000", "79,000", "79,000 ₭"
 * - Shorthand k notation: "79k", "129.5k"
 * - Ranges with "-" or "~": "70000-80000", "70k-80k"
 */
export function parseAmountSearchQuery(raw: string): AmountSearchQuery | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const rangeMatch = trimmed.match(/^(.+?)\s*[-~–]\s*(.+)$/);
  if (rangeMatch) {
    const a = parseSingleToken(rangeMatch[1]);
    const b = parseSingleToken(rangeMatch[2]);
    if (a !== null && b !== null) {
      return { kind: 'range', min: Math.min(a, b), max: Math.max(a, b) };
    }
  }

  const val = parseSingleToken(trimmed);
  if (val === null) return null;
  const digits = String(val);
  return { kind: 'single', value: val, digits };
}

/**
 * Computes an order's net total sales, deposit, and remaining COD amount
 * consistently with OrderList display math.
 */
export function getOrderAmountBreakdown(order: {
  items?: Array<{ price?: number; qty?: number; status?: string }> | null;
  notes?: string | null;
  total_sales?: number | null;
  price?: number | null;
  deposit?: number | null;
  payment_method?: string | null;
}): OrderAmountBreakdown {
  const items = Array.isArray(order.items) ? order.items : [];
  const activeSubtotal = items
    .filter((i) => i && i.status !== 'ຍົກເລີກອໍເດີ')
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);

  const discount = parseOrderDiscount(order.notes);
  const discountAmount = computeDiscountAmount(activeSubtotal, discount);
  const totalSales =
    activeSubtotal > 0
      ? Math.max(0, Math.round(activeSubtotal - discountAmount))
      : Math.max(0, Math.round(Number(order.total_sales ?? order.price ?? 0) || 0));

  const deposit = Math.max(0, Math.round(Number(order.deposit) || 0));
  const cod =
    order.payment_method === 'ຈ່າຍແລ້ວ'
      ? 0
      : Math.max(0, totalSales - deposit);

  return { cod, totalSales, deposit };
}

/**
 * Scores an order against a parsed amount query across:
 * 1. Remaining COD amount (highest priority)
 * 2. Net order total (second priority)
 * 3. Deposit amount (third priority)
 */
export function computeOrderAmountMatch(
  amounts: OrderAmountBreakdown,
  query: AmountSearchQuery
): OrderAmountMatch | null {
  const { cod, totalSales, deposit } = amounts;

  if (query.kind === 'range') {
    const { min, max } = query;
    if ((cod > 0 || min === 0) && cod >= min && cod <= max) {
      return { score: 90, matchType: 'cod', matchedAmount: cod, exact: cod === min && min === max };
    }
    if ((totalSales > 0 || min === 0) && totalSales >= min && totalSales <= max) {
      return { score: 80, matchType: 'total', matchedAmount: totalSales, exact: totalSales === min && min === max };
    }
    if (deposit > 0 && deposit >= min && deposit <= max) {
      return { score: 70, matchType: 'deposit', matchedAmount: deposit, exact: deposit === min && min === max };
    }
    return null;
  }

  const { value, digits } = query;

  // 1. Exact matches (highest priority)
  if (cod === value && (cod > 0 || value === 0)) {
    return { score: 100, matchType: 'cod', matchedAmount: cod, exact: true };
  }
  if (totalSales === value && (totalSales > 0 || value === 0)) {
    return { score: 92, matchType: 'total', matchedAmount: totalSales, exact: true };
  }
  if (deposit > 0 && deposit === value) {
    return { score: 86, matchType: 'deposit', matchedAmount: deposit, exact: true };
  }

  // 2. Prefix matches while typing (e.g. "79" matches 79,000; requires >= 2 digits)
  if (digits.length >= 2 && value > 0) {
    if (cod > 0 && String(cod).startsWith(digits)) {
      return { score: 75, matchType: 'cod', matchedAmount: cod, exact: false };
    }
    if (totalSales > 0 && String(totalSales).startsWith(digits)) {
      return { score: 68, matchType: 'total', matchedAmount: totalSales, exact: false };
    }
    if (deposit > 0 && String(deposit).startsWith(digits)) {
      return { score: 62, matchType: 'deposit', matchedAmount: deposit, exact: false };
    }
  }

  return null;
}

export function getAmountMatchBadgeLabel(matchType: AmountMatchType): string {
  if (matchType === 'cod') return 'ຕົງ COD';
  if (matchType === 'deposit') return 'ຕົງມັດຈຳ';
  return 'ຕົງຍອດບິນ';
}
