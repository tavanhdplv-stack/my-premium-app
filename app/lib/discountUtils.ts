export type DiscountType = 'amount' | 'percent';

export interface OrderDiscount {
  type: DiscountType;
  value: number;
}

const DISCOUNT_TAG_REGEX = /\[DISCOUNT:(amount|percent):(\d+(?:\.\d+)?)\]/i;

export function parseOrderDiscount(notes?: string | null): OrderDiscount | null {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(DISCOUNT_TAG_REGEX);
  if (!match) return null;
  const type = match[1].toLowerCase() === 'percent' ? 'percent' : 'amount';
  const value = Number(match[2]);
  if (!Number.isFinite(value) || value <= 0) return null;
  return {
    type,
    value: type === 'percent' ? Math.min(100, value) : Math.round(value),
  };
}

export function stripDiscountTag(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(/\[DISCOUNT:(amount|percent):\d+(?:\.\d+)?\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function setOrderDiscountInNotes(
  notes: string | null | undefined,
  discount: OrderDiscount | null
): string {
  const cleaned = stripDiscountTag(notes);
  if (!discount || !Number.isFinite(discount.value) || discount.value <= 0) {
    return cleaned;
  }
  const safeVal =
    discount.type === 'percent'
      ? Math.min(100, Math.max(0, Number(discount.value)))
      : Math.max(0, Math.round(Number(discount.value)));
  if (safeVal <= 0) return cleaned;
  const tag = `[DISCOUNT:${discount.type}:${safeVal}]`;
  return cleaned ? `${cleaned} ${tag}` : tag;
}

export function computeDiscountAmount(
  subtotal: number,
  discount?: OrderDiscount | null
): number {
  const base = Math.max(0, Number(subtotal) || 0);
  if (!discount || base <= 0 || !Number.isFinite(discount.value) || discount.value <= 0) {
    return 0;
  }
  if (discount.type === 'percent') {
    const pct = Math.min(100, Math.max(0, Number(discount.value)));
    return Math.min(base, Math.max(0, Math.round((base * pct) / 100)));
  }
  return Math.min(base, Math.max(0, Math.round(Number(discount.value))));
}

export function getDiscountLabel(
  discount?: OrderDiscount | null,
  discountAmount?: number
): string {
  if (!discount || (discountAmount !== undefined && discountAmount <= 0)) return '';
  if (discount.type === 'percent') {
    return `ສ່ວນຫຼຸດ ${discount.value}%`;
  }
  return 'ສ່ວນຫຼຸດ';
}
