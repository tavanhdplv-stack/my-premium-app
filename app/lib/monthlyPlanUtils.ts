// app/lib/monthlyPlanUtils.ts
// Pure helpers for per-shop monthly order limits, pricing, day-of-month cycle progress,
// and daily order usage breakdowns (UTC+7 Laos/Thailand timezone).

export interface MonthlyCycleProgress {
  year: number;
  month: number; // 1..12
  todayDay: number; // 1..daysInMonth
  daysInMonth: number;
  daysRemaining: number;
  monthElapsedPct: number; // 0..100 (1 decimal)
  todayIso: string; // YYYY-MM-DD
  monthStartIso: string; // YYYY-MM-01
  monthLabel: string; // e.g. 12/2026
}

export interface DailyOrderPoint {
  day: number;
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  count: number;
  pctOfLimit: number; // share of monthly limit (or of max daily when unlimited)
  pctOfPeak: number; // 0..100 for bar height
  isToday: boolean;
  isFuture: boolean;
}

export interface ShopMonthlyOrderStats {
  shopSlug: string;
  cycle: MonthlyCycleProgress;
  todayOrders: number;
  monthOrders: number;
  avgPerDay: number;
  dailyCounts: Record<number, number>;
}

export interface OrderQuotaProgress {
  used: number;
  limit: number;
  remaining: number;
  usedPct: number;
  isUnlimited: boolean;
  isNearLimit: boolean;
  isOverLimit: boolean;
}

export const ORDER_PLAN_PRESETS = [
  { id: 'starter', emoji: '📦', title: 'ເລີ່ມຕົ້ນ', orders: '100', price: '80000' },
  { id: 'standard', emoji: '🚀', title: 'ມາດຕະຖານ', orders: '200', price: '120000' },
  { id: 'plus', emoji: '⭐', title: 'ຂາຍດີ', orders: '300', price: '180000' },
  { id: 'pro', emoji: '💎', title: 'ຮ້ານໃຫຍ່', orders: '500', price: '250000' },
];

/**
 * Estimates generous DB & R2 Image storage quotas (in MB) from a monthly order limit
 * based on measured production averages (~2.5 KB/order DB, ~140 KB/order with product+slip WebP).
 */
export function estimateStorageFromOrderLimit(monthlyOrderLimit: number): {
  dbLimitMb: number;
  imgLimitMb: number;
} {
  const limit = Math.max(0, Math.round(Number(monthlyOrderLimit) || 0));
  if (limit === 0) {
    return { dbLimitMb: 200, imgLimitMb: 500 };
  }
  const dbLimitMb = Math.max(20, Math.ceil((limit * 0.004 * 12) / 10) * 10);
  const imgLimitMb = Math.max(50, Math.ceil((limit * 0.14 * 3) / 10) * 10);
  return { dbLimitMb, imgLimitMb };
}

/**
 * Computes current calendar-month cycle progress in Asia/Vientiane (UTC+7).
 */
export function computeMonthCycleProgress(now: Date = new Date()): MonthlyCycleProgress {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const laos = new Date(utcMs + 7 * 60 * 60_000);
  const year = laos.getFullYear();
  const month = laos.getMonth() + 1;
  const todayDay = laos.getDate();
  const daysInMonth = new Date(year, month, 0).getDate();
  const daysRemaining = Math.max(0, daysInMonth - todayDay);
  const monthElapsedPct = Number(Math.min(100, Math.max(0, (todayDay / daysInMonth) * 100)).toFixed(1));
  const mm = String(month).padStart(2, '0');
  const dd = String(todayDay).padStart(2, '0');
  return {
    year,
    month,
    todayDay,
    daysInMonth,
    daysRemaining,
    monthElapsedPct,
    todayIso: `${year}-${mm}-${dd}`,
    monthStartIso: `${year}-${mm}-01`,
    monthLabel: `${mm}/${year}`,
  };
}

export function computeOrderQuotaProgress(
  monthOrders: number,
  monthlyOrderLimit: number
): OrderQuotaProgress {
  const used = Math.max(0, Math.round(Number(monthOrders) || 0));
  const limit = Math.max(0, Math.round(Number(monthlyOrderLimit) || 0));
  if (limit <= 0) {
    return {
      used,
      limit: 0,
      remaining: 0,
      usedPct: 0,
      isUnlimited: true,
      isNearLimit: false,
      isOverLimit: false,
    };
  }
  const remaining = Math.max(0, limit - used);
  const usedPct = Number(Math.min(100, Math.max(0, (used / limit) * 100)).toFixed(1));
  return {
    used,
    limit,
    remaining,
    usedPct,
    isUnlimited: false,
    isNearLimit: used < limit && usedPct >= 80,
    isOverLimit: used >= limit,
  };
}

export function buildDailySeries(
  cycle: MonthlyCycleProgress,
  dailyCounts: Record<number, number>,
  monthlyOrderLimit: number
): DailyOrderPoint[] {
  const mm = String(cycle.month).padStart(2, '0');
  let peak = 0;
  for (let d = 1; d <= cycle.daysInMonth; d++) {
    const c = Math.max(0, Number(dailyCounts[d] || 0));
    if (c > peak) peak = c;
  }
  const denom = monthlyOrderLimit > 0 ? monthlyOrderLimit : Math.max(1, peak);

  const out: DailyOrderPoint[] = [];
  for (let d = 1; d <= cycle.daysInMonth; d++) {
    const dd = String(d).padStart(2, '0');
    const count = Math.max(0, Number(dailyCounts[d] || 0));
    out.push({
      day: d,
      date: `${cycle.year}-${mm}-${dd}`,
      label: `${dd}/${mm}`,
      count,
      pctOfLimit: Number(Math.min(100, (count / denom) * 100).toFixed(1)),
      pctOfPeak: peak > 0 ? Number(Math.min(100, (count / peak) * 100).toFixed(1)) : 0,
      isToday: d === cycle.todayDay,
      isFuture: d > cycle.todayDay,
    });
  }
  return out;
}
