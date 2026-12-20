// app/lib/overdueUtils.ts
// Overdue order detection, shop-scoped threshold storage, and summary helpers

import { getCurrentShopSlug, isNamfonAlias } from './shopFilter';

export interface OverdueThresholds {
  orderedDays: number;
  pickupDays: number;
}

export type OverdueKind = 'ordered' | 'pickup';
export type OverdueFilterMode = 'overdue_all' | 'overdue_ordered' | 'overdue_pickup';
export type OverdueSeverity = 'warning' | 'critical';

export interface OverdueEvaluation {
  isOverdue: boolean;
  kind: OverdueKind | null;
  daysElapsed: number;
  thresholdDays: number;
  severity: OverdueSeverity | null;
}

export interface OverdueSummary {
  total: number;
  orderedCount: number;
  pickupCount: number;
  criticalCount: number;
  byOrderId: Record<string, OverdueEvaluation>;
}

export interface OverdueOrderItemLike {
  status?: string | null;
}

export interface OverdueOrderLike {
  id?: string | number | null;
  status?: string | null;
  status_updated_at?: unknown;
  created_at?: unknown;
  order_date?: unknown;
  items?: readonly (OverdueOrderItemLike | null | undefined)[] | null;
}

export const MIN_OVERDUE_DAYS = 1;
export const MAX_OVERDUE_DAYS = 90;

export const DEFAULT_OVERDUE_THRESHOLDS: OverdueThresholds = {
  orderedDays: 12,
  pickupDays: 3,
};

const MS_PER_DAY = 86_400_000;
const CANCELLED_STATUS = 'ຍົກເລີກອໍເດີ';
const ORDERED_STATUS = 'ສັ່ງເຄື່ອງແລ້ວ';

const EXCLUDED_STATUSES = new Set<string>([
  CANCELLED_STATUS,
  'ສຳເລັດ',
  'ສົ່ງເຄື່ອງແລ້ວ',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
  'ໄດ້ຮັບເງິນແລ້ວ',
  'ປິດບິນແລ້ວ',
]);

const PICKUP_STATUSES = new Set<string>([
  'ເຄື່ອງມາຮອດແລ້ວ',
  'ຂອງມາຮອດແລ້ວ',
  'ของมาถึงแล้ว',
  'ແຈ້ງລູກຄ້າແລ້ວ',
  'ສົ່ງບິນແລ້ວ',
]);

function normalizeStatus(status: unknown): string {
  return typeof status === 'string' ? status.trim() : '';
}

function clampDays(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  const rounded = Math.round(num);
  if (rounded < MIN_OVERDUE_DAYS) return MIN_OVERDUE_DAYS;
  if (rounded > MAX_OVERDUE_DAYS) return MAX_OVERDUE_DAYS;
  return rounded;
}

export function normalizeOverdueThresholds(
  input?: Partial<OverdueThresholds> | null
): OverdueThresholds {
  return {
    orderedDays: clampDays(input?.orderedDays, DEFAULT_OVERDUE_THRESHOLDS.orderedDays),
    pickupDays: clampDays(input?.pickupDays, DEFAULT_OVERDUE_THRESHOLDS.pickupDays),
  };
}

function resolveShopScope(shopSlug?: string | null): string {
  const raw =
    shopSlug != null && String(shopSlug).trim() !== ''
      ? String(shopSlug)
      : getCurrentShopSlug();
  const clean = raw.trim().toLowerCase();
  if (!clean || isNamfonAlias(clean)) return 'namfon';
  return clean;
}

export function getOverdueThresholdsStorageKey(shopSlug?: string | null): string {
  return `overdue_thresholds_${resolveShopScope(shopSlug)}`;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      const candidate = (globalThis as { localStorage?: Storage }).localStorage;
      if (candidate && typeof candidate.getItem === 'function') {
        return candidate;
      }
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return null;
}

export function getOverdueThresholds(shopSlug?: string | null): OverdueThresholds {
  const storage = getStorage();
  if (!storage) return { ...DEFAULT_OVERDUE_THRESHOLDS };
  try {
    const raw = storage.getItem(getOverdueThresholdsStorageKey(shopSlug));
    if (!raw) return { ...DEFAULT_OVERDUE_THRESHOLDS };
    const parsed = JSON.parse(raw) as Partial<OverdueThresholds> | null;
    return normalizeOverdueThresholds(parsed);
  } catch {
    return { ...DEFAULT_OVERDUE_THRESHOLDS };
  }
}

export function saveOverdueThresholds(
  shopSlug: string | null | undefined,
  next: OverdueThresholds
): OverdueThresholds {
  const normalized = normalizeOverdueThresholds(next);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(getOverdueThresholdsStorageKey(shopSlug), JSON.stringify(normalized));
    } catch {
      // Ignore quota / privacy mode write errors
    }
  }
  return normalized;
}

/**
 * Safely parses order timestamps across ISO strings, DD/MM/YYYY, Date instances,
 * Firestore Timestamp objects (`{ toDate }` or `{ seconds }`), and ms epoch numbers.
 * Never returns an Invalid Date.
 */
export function parseOverdueTimestamp(ts: unknown): Date | null {
  if (ts == null || ts === '') return null;

  if (ts instanceof Date) {
    return Number.isFinite(ts.getTime()) ? ts : null;
  }

  if (typeof ts === 'number') {
    if (!Number.isFinite(ts) || ts <= 0) return null;
    const d = new Date(ts);
    return Number.isFinite(d.getTime()) ? d : null;
  }

  if (typeof ts === 'object') {
    const obj = ts as { toDate?: () => unknown; seconds?: unknown; _seconds?: unknown };
    if (typeof obj.toDate === 'function') {
      try {
        const d = obj.toDate();
        if (d instanceof Date && Number.isFinite(d.getTime())) return d;
      } catch {
        return null;
      }
    }
    const sec =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : null;
    if (sec !== null && Number.isFinite(sec)) {
      const d = new Date(sec * 1000);
      return Number.isFinite(d.getTime()) ? d : null;
    }
    return null;
  }

  if (typeof ts === 'string') {
    const trimmed = ts.trim();
    if (!trimmed) return null;

    // Handle DD/MM/YYYY or DD-MM-YYYY (with optional HH:mm[:ss]) explicitly before Date.parse
    const dmyMatch = trimmed.match(
      /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );
    if (dmyMatch) {
      const day = Number(dmyMatch[1]);
      const month = Number(dmyMatch[2]);
      let year = Number(dmyMatch[3]);
      const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 0;
      const minute = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
      const second = dmyMatch[6] ? Number(dmyMatch[6]) : 0;

      if (year < 100) year += 2000;
      if (year >= 2400) year -= 543; // Buddhist Era safeguard

      if (
        month >= 1 &&
        month <= 12 &&
        day >= 1 &&
        day <= 31 &&
        hour >= 0 &&
        hour <= 23 &&
        minute >= 0 &&
        minute <= 59 &&
        second >= 0 &&
        second <= 59
      ) {
        const d = new Date(year, month - 1, day, hour, minute, second);
        if (
          Number.isFinite(d.getTime()) &&
          d.getFullYear() === year &&
          d.getMonth() === month - 1 &&
          d.getDate() === day
        ) {
          return d;
        }
      }
      return null;
    }

    // Numeric epoch string
    if (/^\d{10,15}$/.test(trimmed)) {
      const num = Number(trimmed);
      if (Number.isFinite(num) && num > 0) {
        const ms = trimmed.length <= 10 ? num * 1000 : num;
        const d = new Date(ms);
        return Number.isFinite(d.getTime()) ? d : null;
      }
    }

    const parsed = new Date(trimmed);
    return Number.isFinite(parsed.getTime()) ? parsed : null;
  }

  return null;
}

function getReferenceDate(order: OverdueOrderLike): Date | null {
  return (
    parseOverdueTimestamp(order.status_updated_at) ||
    parseOverdueTimestamp(order.created_at) ||
    parseOverdueTimestamp(order.order_date)
  );
}

function computeSeverity(daysElapsed: number, thresholdDays: number): OverdueSeverity {
  const criticalThreshold = Math.max(thresholdDays + 3, Math.ceil(thresholdDays * 1.5));
  return daysElapsed >= criticalThreshold ? 'critical' : 'warning';
}

const NOT_OVERDUE: OverdueEvaluation = {
  isOverdue: false,
  kind: null,
  daysElapsed: 0,
  thresholdDays: 0,
  severity: null,
};

export function evaluateOrderOverdue(
  order: OverdueOrderLike | null | undefined,
  thresholds: Partial<OverdueThresholds> | null | undefined = DEFAULT_OVERDUE_THRESHOLDS,
  nowMs: number = Date.now()
): OverdueEvaluation {
  if (!order) return { ...NOT_OVERDUE };

  const orderStatus = normalizeStatus(order.status);
  if (EXCLUDED_STATUSES.has(orderStatus)) {
    return { ...NOT_OVERDUE };
  }

  const rawItems = Array.isArray(order.items) ? order.items.filter(Boolean) : [];
  const activeItems = rawItems.filter(
    (item) => normalizeStatus(item?.status) !== CANCELLED_STATUS
  );

  // If the order has items and every item is cancelled, treat as cancelled
  if (rawItems.length > 0 && activeItems.length === 0) {
    return { ...NOT_OVERDUE };
  }

  const refDate = getReferenceDate(order);
  if (!refDate) {
    return { ...NOT_OVERDUE };
  }

  const safeNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const diffMs = Math.max(0, safeNowMs - refDate.getTime());
  const daysElapsed = Math.floor(diffMs / MS_PER_DAY);
  const safeThresholds = normalizeOverdueThresholds(thresholds);

  // 1. Pickup overdue: order status or all active items are arrived / notified / billed
  const isOrderPickup = PICKUP_STATUSES.has(orderStatus);
  const allActiveItemsPickup =
    activeItems.length > 0 &&
    activeItems.every((item) => PICKUP_STATUSES.has(normalizeStatus(item?.status)));

  if (isOrderPickup || allActiveItemsPickup) {
    const thresholdDays = safeThresholds.pickupDays;
    if (daysElapsed >= thresholdDays) {
      return {
        isOverdue: true,
        kind: 'pickup',
        daysElapsed,
        thresholdDays,
        severity: computeSeverity(daysElapsed, thresholdDays),
      };
    }
    return {
      isOverdue: false,
      kind: null,
      daysElapsed,
      thresholdDays,
      severity: null,
    };
  }

  // 2. Ordered overdue: order status or any active item is ສັ່ງເຄື່ອງແລ້ວ
  const isOrderOrdered = orderStatus === ORDERED_STATUS;
  const anyActiveItemOrdered = activeItems.some(
    (item) => normalizeStatus(item?.status) === ORDERED_STATUS
  );

  if (isOrderOrdered || anyActiveItemOrdered) {
    const thresholdDays = safeThresholds.orderedDays;
    if (daysElapsed >= thresholdDays) {
      return {
        isOverdue: true,
        kind: 'ordered',
        daysElapsed,
        thresholdDays,
        severity: computeSeverity(daysElapsed, thresholdDays),
      };
    }
    return {
      isOverdue: false,
      kind: null,
      daysElapsed,
      thresholdDays,
      severity: null,
    };
  }

  return {
    isOverdue: false,
    kind: null,
    daysElapsed,
    thresholdDays: 0,
    severity: null,
  };
}

export function summarizeOverdueOrders(
  orders: readonly (OverdueOrderLike | null | undefined)[] | null | undefined,
  thresholds: Partial<OverdueThresholds> | null | undefined = DEFAULT_OVERDUE_THRESHOLDS,
  nowMs: number = Date.now()
): OverdueSummary {
  const safeThresholds = normalizeOverdueThresholds(thresholds);
  const byOrderId: Record<string, OverdueEvaluation> = {};
  let total = 0;
  let orderedCount = 0;
  let pickupCount = 0;
  let criticalCount = 0;

  if (!Array.isArray(orders)) {
    return { total, orderedCount, pickupCount, criticalCount, byOrderId };
  }

  for (const order of orders) {
    if (!order) continue;
    const evaluation = evaluateOrderOverdue(order, safeThresholds, nowMs);
    if (order.id != null && String(order.id) !== '') {
      byOrderId[String(order.id)] = evaluation;
    }
    if (evaluation.isOverdue) {
      total += 1;
      if (evaluation.kind === 'ordered') orderedCount += 1;
      if (evaluation.kind === 'pickup') pickupCount += 1;
      if (evaluation.severity === 'critical') criticalCount += 1;
    }
  }

  return {
    total,
    orderedCount,
    pickupCount,
    criticalCount,
    byOrderId,
  };
}

export function matchesOverdueFilter(
  evalResult: OverdueEvaluation | null | undefined,
  filterMode: OverdueFilterMode | null | undefined
): boolean {
  if (!filterMode) return true;
  if (!evalResult || !evalResult.isOverdue) return false;
  if (filterMode === 'overdue_all') return true;
  if (filterMode === 'overdue_ordered') return evalResult.kind === 'ordered';
  if (filterMode === 'overdue_pickup') return evalResult.kind === 'pickup';
  return false;
}

export function formatOverdueLabel(evalResult: OverdueEvaluation | null | undefined): string {
  if (!evalResult || !evalResult.isOverdue || !evalResult.kind) return '';
  if (evalResult.kind === 'ordered') {
    return `ສັ່ງຄ້າງ ${evalResult.daysElapsed} ມື້`;
  }
  return `ຄ້າງຮັບ ${evalResult.daysElapsed} ມື້`;
}
