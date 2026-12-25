// app/lib/depositClaimUtils.ts
// Safe customer deposit claim parser/serializer stored inside orders.notes.
// Customers on /shipping can report a deposit amount + optional slip URL,
// which stays pending until an Admin/Staff clicks "Confirm" in Bills or OrderList.

export interface CustomerDepositClaim {
  amount: number;
  slipUrl?: string;
  claimedAt?: string;
}

const DEPOSIT_CLAIM_TAG_REGEX = /\[DEPOSIT_CLAIM:([^\]]+)\]/i;
const DEPOSIT_CLAIM_TAG_GLOBAL_REGEX = /\s*\[DEPOSIT_CLAIM:[^\]]*\]/gi;
const DEPOSIT_CLAIM_LOCKED_TAG = '[DEPOSIT_CLAIM_LOCKED]';
const DEPOSIT_CLAIM_LOCKED_REGEX = /\[DEPOSIT_CLAIM_LOCKED\]/i;

export const PREPARING_TO_SHIP_STATUS = 'ກຽມສົ່ງເຄື່ອງ';

const TERMINAL_OR_SHIPPED_STATUSES = new Set([
  'ຍົກເລີກອໍເດີ',
  'ສົ່ງບິນແລ້ວ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

export function hasDepositClaimLockedTag(notes?: string | null): boolean {
  return typeof notes === 'string' && DEPOSIT_CLAIM_LOCKED_REGEX.test(notes);
}

export function markDepositClaimLockedInNotes(notes?: string | null): string {
  const base = String(notes || '').trim();
  if (DEPOSIT_CLAIM_LOCKED_REGEX.test(base)) return base;
  return base ? `${base} ${DEPOSIT_CLAIM_LOCKED_TAG}` : DEPOSIT_CLAIM_LOCKED_TAG;
}

/**
 * When a customer completes and saves their shipping address on /shipping:
 * Automatically transition any open/editable order (including ຮັບອໍເດີແລ້ວ, ເຄື່ອງມາຮອດແລ້ວ, etc.)
 * and its active items directly to "ກຽມສົ່ງເຄື່ອງ" so it appears immediately in Print Bills (ປຣິ້ນບິນ).
 * Cancelled or already shipped/billed/closed orders and items remain untouched.
 */
export function computeAutoPreparingStatusUpdate<
  TItem extends { status?: string | null }
>(order: {
  status?: string | null;
  items?: TItem[] | null;
}): {
  shouldUpdate: boolean;
  nextStatus?: string;
  nextItems?: TItem[];
} {
  const orderStatus = String(order.status || '').trim();
  if (TERMINAL_OR_SHIPPED_STATUSES.has(orderStatus)) {
    return { shouldUpdate: false };
  }

  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length === 0) {
    if (orderStatus === PREPARING_TO_SHIP_STATUS) {
      return { shouldUpdate: false };
    }
    return { shouldUpdate: true, nextStatus: PREPARING_TO_SHIP_STATUS };
  }

  let anyItemChanged = false;
  const nextItems = items.map((item) => {
    const itemStatus = String(item?.status || '').trim();
    if (
      TERMINAL_OR_SHIPPED_STATUSES.has(itemStatus) ||
      itemStatus === PREPARING_TO_SHIP_STATUS
    ) {
      return item;
    }
    anyItemChanged = true;
    return { ...item, status: PREPARING_TO_SHIP_STATUS };
  });

  if (!anyItemChanged && orderStatus === PREPARING_TO_SHIP_STATUS) {
    return { shouldUpdate: false };
  }

  return {
    shouldUpdate: true,
    nextStatus: PREPARING_TO_SHIP_STATUS,
    nextItems,
  };
}

function sanitizeHttpUrl(raw?: string | null): string | undefined {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return undefined;
}

export function parseDepositClaim(notes?: string | null): CustomerDepositClaim | null {
  if (!notes || typeof notes !== 'string') return null;
  const match = notes.match(DEPOSIT_CLAIM_TAG_REGEX);
  if (!match || !match[1]) return null;

  const rawBody = match[1].trim();
  let amount = 0;
  let slipUrl: string | undefined;
  let claimedAt: string | undefined;

  // Support both legacy JSON payload [DEPOSIT_CLAIM:{"amount":20000,"slipUrl":"..."}]
  // and canonical pipe-delimited format [DEPOSIT_CLAIM:amount=20000|slip=...|at=...]
  if (rawBody.startsWith('{') && rawBody.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawBody) as Record<string, unknown>;
      const n = Number(parsed.amount);
      if (Number.isFinite(n) && n > 0) amount = Math.round(n);
      const rawSlip =
        typeof parsed.slipUrl === 'string'
          ? parsed.slipUrl
          : typeof parsed.slip === 'string'
          ? parsed.slip
          : '';
      if (rawSlip) slipUrl = sanitizeHttpUrl(rawSlip);
      const rawAt =
        typeof parsed.claimedAt === 'string'
          ? parsed.claimedAt
          : typeof parsed.at === 'string'
          ? parsed.at
          : '';
      if (rawAt) claimedAt = rawAt;
    } catch {
      // fall through to pipe parser
    }
  }

  if (amount <= 0) {
    const parts = rawBody.split('|');
    for (const part of parts) {
      const eqIdx = part.indexOf('=');
      if (eqIdx === -1) continue;
      const key = part.slice(0, eqIdx).trim().toLowerCase();
      const val = part.slice(eqIdx + 1).trim();
      if (key === 'amount') {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) {
          amount = Math.round(n);
        }
      } else if (key === 'slip' && val) {
        try {
          slipUrl = sanitizeHttpUrl(decodeURIComponent(val));
        } catch {
          slipUrl = sanitizeHttpUrl(val);
        }
      } else if (key === 'at' && val) {
        try {
          claimedAt = decodeURIComponent(val);
        } catch {
          claimedAt = val;
        }
      }
    }
  }

  if (amount <= 0) return null;
  return {
    amount,
    ...(slipUrl ? { slipUrl } : {}),
    ...(claimedAt ? { claimedAt } : {}),
  };
}

export function stripDepositClaimTag(notes?: string | null): string {
  if (!notes || typeof notes !== 'string') return '';
  return notes
    .replace(DEPOSIT_CLAIM_TAG_GLOBAL_REGEX, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function setDepositClaimInNotes(
  notes: string | null | undefined,
  claim: CustomerDepositClaim | null
): string {
  const cleaned = stripDepositClaimTag(notes);
  if (!claim || !Number.isFinite(claim.amount) || Math.round(claim.amount) <= 0) {
    return cleaned;
  }

  const safeAmount = Math.round(claim.amount);
  const safeSlip = sanitizeHttpUrl(claim.slipUrl);
  const safeAt = (claim.claimedAt || new Date().toISOString()).replace(/[\[\]|]/g, '');

  const fields = [`amount=${safeAmount}`];
  if (safeSlip) {
    fields.push(`slip=${encodeURIComponent(safeSlip)}`);
  }
  if (safeAt) {
    fields.push(`at=${encodeURIComponent(safeAt)}`);
  }

  const tag = `[DEPOSIT_CLAIM:${fields.join('|')}]`;
  return cleaned ? `${cleaned} ${tag}` : tag;
}

export function computeApprovedDepositPatch(params: {
  notes?: string | null;
  claimedAmount: number;
  orderTotal: number;
  currentPaymentMethod?: string | null;
}): {
  deposit: number;
  payment_method: string;
  notes: string;
} {
  const safeDeposit = Math.max(0, Math.round(Number(params.claimedAmount) || 0));
  const safeTotal = Math.max(0, Math.round(Number(params.orderTotal) || 0));
  // Only mark as paid in full when deposit covers the entire order total; partial deposits stay COD
  const nextPaymentMethod =
    safeTotal > 0 && safeDeposit >= safeTotal
      ? 'ຈ່າຍແລ້ວ'
      : params.currentPaymentMethod === 'ຈ່າຍແລ້ວ' || !params.currentPaymentMethod
      ? 'COD'
      : params.currentPaymentMethod;

  return {
    deposit: safeDeposit,
    payment_method: nextPaymentMethod,
    notes: stripDepositClaimTag(params.notes),
  };
}

export type DepositValidationResult = {
  valid: boolean;
  reason: 'ok' | 'missing_both' | 'missing_slip' | 'missing_amount' | 'below_minimum';
  errorMessage?: string;
};

/**
 * Enforce strict pairing, optional minimum deposit floor, and mandatory carrier transfer rules:
 * - When mandatory (carrier requires deposit or full transfer): customer MUST enter amount >= minAmount AND attach a slip.
 * - When optional: if either amount or slip is provided, BOTH must be provided.
 */
export function validateCustomerDepositInput(params: {
  mandatory: boolean;
  amount: number;
  slipUrl?: string | null;
  minAmount?: number;
  paymentMode?: 'cod' | 'deposit' | 'full';
}): DepositValidationResult {
  const roundedAmount = Number.isFinite(params.amount) ? Math.round(params.amount) : 0;
  const hasAmount = roundedAmount > 0;
  const hasSlip = Boolean(String(params.slipUrl || '').trim());
  const minAmount = Math.max(0, Math.round(Number(params.minAmount) || 0));

  if (hasAmount && hasSlip) {
    if (params.mandatory && minAmount > 0 && roundedAmount < minAmount) {
      return {
        valid: false,
        reason: 'below_minimum',
        errorMessage:
          params.paymentMode === 'full'
            ? `ຂົນສົ່ງນີ້ບໍ່ມີປາຍທາງ ກະລຸນາໂອນເຕັມຍອດ ${minAmount.toLocaleString()} ₭`
            : `ຂົນສົ່ງນີ້ຕ້ອງມັດຈຳຢ່າງໜ້ອຍ ${minAmount.toLocaleString()} ₭`,
      };
    }
    return { valid: true, reason: 'ok' };
  }
  if (!hasAmount && !hasSlip) {
    if (!params.mandatory) return { valid: true, reason: 'ok' };
    if (params.paymentMode === 'full' && minAmount > 0) {
      return {
        valid: false,
        reason: 'missing_both',
        errorMessage: `ຂົນສົ່ງນີ້ບໍ່ມີປາຍທາງ ກະລຸນາໂອນເຕັມ ${minAmount.toLocaleString()} ₭ ແລະ ແນບສະລິບ`,
      };
    }
    if (params.paymentMode === 'deposit' && minAmount > 0) {
      return {
        valid: false,
        reason: 'missing_both',
        errorMessage: `ຂົນສົ່ງນີ້ຕ້ອງມັດຈຳ ${minAmount.toLocaleString()} ₭ ແລະ ແນບສະລິບ`,
      };
    }
    return {
      valid: false,
      reason: 'missing_both',
      errorMessage: 'ກະລຸນາໂອນມັດຈຳ, ໃສ່ຈຳນວນເງິນ ແລະ ແນບສະລິບໂອນເງິນກ່ອນສົ່ງຂໍ້ມູນ',
    };
  }
  if (hasAmount && !hasSlip) {
    return {
      valid: false,
      reason: 'missing_slip',
      errorMessage: 'ໃສ່ຈຳນວນເງິນແລ້ວ ກະລຸນາແນບສະລິບໂອນເງິນກ່ອນບັນທຶກ',
    };
  }
  return {
    valid: false,
    reason: 'missing_amount',
    errorMessage: 'ແນບສະລິບແລ້ວ ກະລຸນາໃສ່ຈຳນວນເງິນທີ່ໂອນກ່ອນບັນທຶກ',
  };
}

/**
 * Compute remaining COD balance after deducting a locked/pending deposit claim
 * (never double-subtracts because [DEPOSIT_CLAIM] is stripped once approved into orders.deposit).
 */
export function computeEffectiveRemainingCod(params: {
  remainingBeforeClaim: number;
  claimedAmount?: number | null;
}): number {
  const base = Math.max(0, Math.round(Number(params.remainingBeforeClaim) || 0));
  const claim = Math.max(0, Math.round(Number(params.claimedAmount) || 0));
  return Math.max(base - claim, 0);
}
