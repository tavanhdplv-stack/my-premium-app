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
  { id: 'mini', emoji: '🌱', title: 'ປະຢັດ', orders: '50', price: '50000' },
  { id: 'starter', emoji: '📦', title: 'ເລີ່ມຕົ້ນ', orders: '100', price: '80000' },
  { id: 'standard', emoji: '🚀', title: 'ມາດຕະຖານ', orders: '200', price: '120000' },
  { id: 'plus', emoji: '⭐', title: 'ຂາຍດີ', orders: '300', price: '180000' },
  { id: 'pro', emoji: '💎', title: 'ຮ້ານໃຫຍ່', orders: '500', price: '250000' },
];

export const SYSTEM_PACKAGES_NOTE_TITLE = '___SYSTEM_PACKAGES___';

export interface ShopPackagePlan {
  id: string;
  emoji: string;
  title: string;
  subtitle: string;
  /** Monthly order quota counted per order/bill (Transaction ID); 0 = unlimited */
  orders: number;
  /** Monthly subscription fee in LAK */
  priceLak: number;
  badge?: string;
  popular?: boolean;
  /** Allow admin to temporarily hide a plan without deleting it */
  hidden?: boolean;
  features: string[];
}

export const DEFAULT_SHOP_PACKAGES: ShopPackagePlan[] = [
  {
    id: 'mini',
    emoji: '🌱',
    title: 'Mini (ປະຢັດ)',
    subtitle: 'ເລີ່ມຕົ້ນພຽງ 50 ອໍເດີ/ເດືອນ ສຳລັບຮ້ານເປີດໃໝ່',
    orders: 50,
    priceLak: 50000,
    badge: 'ເລີ່ມຕົ້ນ',
    features: [
      'ໂຄຕ້າ 50 ອໍເດີ/ເດືອນ (ນັບຕາມເລກບິນ ບໍ່ຈຳກັດຈຳນວນສິນຄ້າໃນບິນ)',
      'ລິ້ງຕື່ມທີ່ຢູ່ & ຕິດຕາມສິນຄ້າ (/shipping) ອັດຕະໂນມັດ',
      'Contact Link ລວມຊ່ອງທາງຕິດຕໍ່ຮ້ານ (WhatsApp / FB)',
      'ປຣິ້ນບິນຂົນສົ່ງ + ແຈ້ງເຕືອນ WhatsApp',
    ],
  },
  {
    id: 'starter',
    emoji: '📦',
    title: 'Starter (ເລີ່ມຕົ້ນ)',
    subtitle: 'ເໝາະສຳລັບຮ້ານຂາຍປະຈຳ ທີ່ມີອໍເດີທຸກອາທິດ',
    orders: 100,
    priceLak: 80000,
    features: [
      'ໂຄຕ້າ 100 ອໍເດີ/ເດືອນ (ນັບຕາມເລກບິນ ບໍ່ຈຳກັດຈຳນວນສິນຄ້າໃນບິນ)',
      'ລິ້ງຕື່ມທີ່ຢູ່ & ຕິດຕາມສິນຄ້າ (/shipping) ອັດຕະໂນມັດ',
      'Contact Link ລວມຊ່ອງທາງຕິດຕໍ່ຮ້ານ (WhatsApp / FB)',
      'ປຣິ້ນບິນຂົນສົ່ງ + ແຈ້ງເຕືອນ WhatsApp',
    ],
  },
  {
    id: 'standard',
    emoji: '🚀',
    title: 'Standard (ມາດຕະຖານ)',
    subtitle: 'ຄຸ້ມຄ່າທີ່ສຸດ ສຳລັບຮ້ານພຣີອໍເດີທີ່ມີອໍເດີຕໍ່ເນື່ອງ',
    orders: 200,
    priceLak: 120000,
    badge: 'ຍອດນິຍົມ',
    popular: true,
    features: [
      'ໂຄຕ້າ 200 ອໍເດີ/ເດືອນ (ນັບຕາມເລກບິນ ບໍ່ຈຳກັດສິນຄ້າໃນບິນ)',
      'ລະບົບຕື່ມທີ່ຢູ່ + ຫຼາຍທະນາຄານ QR + ຫຼາຍຂົນສົ່ງ',
      'ສະຫຼຸບຍອດຂາຍ, ຕົ້ນທຶນ & ກຳໄລແບບ Real-time',
      'ເພີ່ມບັນຊີພະນັກງານ & ກຳນົດສິດເຊື່ອງຕົ້ນທຶນ',
    ],
  },
  {
    id: 'plus',
    emoji: '⭐',
    title: 'Plus (ຂາຍດີ)',
    subtitle: 'ສຳລັບຮ້ານຂາຍດີ ທີ່ມີທີມງານຊ່ວຍຮັບອໍເດີ',
    orders: 300,
    priceLak: 180000,
    badge: 'ຄຸ້ມຄ່າ',
    features: [
      'ໂຄຕ້າ 300 ອໍເດີ/ເດືອນ (ນັບຕາມເລກບິນ ບໍ່ຈຳກັດສິນຄ້າໃນບິນ)',
      'ຄົບທຸກຟີເຈີຈັດການອໍເດີ, ແຍກບິນ, ລວມບິນ & ປຣິ້ນບິນ',
      'ເກັບຮູບສິນຄ້າ & ສະລິບຄວາມໄວສູງ ພ້ອມລະບົບຄົ້ນຫາໄວ',
      'ສະໜັບສະໜູນ ແລະ ຊ່ວຍເຫຼືອດ່ວນຈາກແອັດມິນ',
    ],
  },
  {
    id: 'pro',
    emoji: '💎',
    title: 'Pro (ຮ້ານໃຫຍ່)',
    subtitle: 'ສຳລັບຮ້ານຂະໜາດໃຫຍ່ ອໍເດີຫຼາຍທຸກມື້ ສະເລ່ຍຕໍ່ອໍເດີຖືກສຸດ',
    orders: 500,
    priceLak: 250000,
    badge: 'ຮ້ານໃຫຍ່',
    features: [
      'ໂຄຕ້າ 500 ອໍເດີ/ເດືອນ (ນັບຕາມເລກບິນ ບໍ່ຈຳກັດສິນຄ້າໃນບິນ)',
      'ຈັດການທີມພະນັກງານ, ສະຕັອກສິນຄ້າ & ໜ້າຮ້ານອອນລາຍ',
      'ລະບົບສຳຮອງຂໍ້ມູນ & Archive ຍ້ອນຫຼັງຄົບຊຸດ',
      'ດູແລໃກ້ຊິດໂດຍແອັດມິນ & ປັບແຕ່ງແພັກເກດເພີ່ມໄດ້',
    ],
  },
];

/**
 * Computes average monthly cost per order (LAK/order) for clear value display.
 * Returns null for unlimited (orders === 0) or custom-priced (priceLak === 0) plans.
 */
export function computeAvgPricePerOrderLak(priceLak: number, orders: number): number | null {
  const safePrice = Math.max(0, Number(priceLak) || 0);
  const safeOrders = Math.max(0, Math.round(Number(orders) || 0));
  if (safePrice <= 0 || safeOrders <= 0) return null;
  return Math.round(safePrice / safeOrders);
}

export const SYSTEM_RENTAL_RULES = [
  {
    num: 1,
    key: 'quota',
    title: 'ການນັບໂຄຕ້າອໍເດີ (Transaction ID)',
    body: 'ນັບຕາມຈຳນວນອໍເດີ ຫຼື ເລກທີບິນເທົ່ານັ້ນ — ບໍ່ນັບຕາມຈຳນວນລາຍການສິນຄ້າພາຍໃນບິນ (ເຊັ່ນ: 1 ບິນມີ 10 ລາຍການສິນຄ້າ ກໍນັບພຽງ 1 ອໍເດີ).',
  },
  {
    num: 2,
    key: 'cycle',
    title: 'ຮອບບິນປະຈຳເດືອນ & ການຕັດຮອບ',
    body: 'ນັບຮອບຕາມວັນທີເລີ່ມສະໝັກ ແລະ ຕັດຮອບທຸກໆເດືອນ ໂດຍບໍ່ມີການສະສົມໂຄຕ້າທີ່ເຫຼືອໄປເດືອນຖັດໄປ (ໂຄຕ້າຈະຖືກ Reset ໃໝ່ທຸກຮອບບິນ).',
  },
  {
    num: 3,
    key: 'renewal',
    title: 'ການຕໍ່ອາຍຸ & ອັບເກຣດແພັກເກດ',
    body: 'ຕ້ອງຊຳລະຄ່າບໍລິການຕາມແພັກເກດເພື່ອຕໍ່ຮອບບິນໃໝ່ໃຫ້ໃຊ້ງານໄດ້ຕໍ່ເນື່ອງ; ຫາກໂຄຕ້າໃກ້ເຕັມ ສາມາດຕິດຕໍ່ແອັດມິນເພື່ອອັບເກຣດແພັກເກດໄດ້ທຸກເວລາ.',
  },
] as const;

export function sanitizeShopPackages(raw: unknown): ShopPackagePlan[] {
  if (!Array.isArray(raw)) return DEFAULT_SHOP_PACKAGES.map((p) => ({ ...p, features: [...p.features] }));
  const cleaned: ShopPackagePlan[] = [];
  for (let i = 0; i < raw.length && cleaned.length < 12; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title || '').trim().slice(0, 80);
    if (!title) continue;
    const orders = Math.max(0, Math.min(100_000, Math.round(Number(obj.orders) || 0)));
    const priceLak = Math.max(0, Math.min(100_000_000, Math.round(Number(obj.priceLak) || 0)));
    const features = Array.isArray(obj.features)
      ? obj.features
          .map((f) => String(f || '').trim().slice(0, 180))
          .filter(Boolean)
          .slice(0, 8)
      : [];
    cleaned.push({
      id: String(obj.id || `plan-${i + 1}`).trim().slice(0, 40) || `plan-${i + 1}`,
      emoji: String(obj.emoji || '📦').trim().slice(0, 8) || '📦',
      title,
      subtitle: String(obj.subtitle || '').trim().slice(0, 140),
      orders,
      priceLak,
      badge: String(obj.badge || '').trim().slice(0, 30) || undefined,
      popular: Boolean(obj.popular),
      ...(obj.hidden ? { hidden: true } : {}),
      features,
    });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_SHOP_PACKAGES.map((p) => ({ ...p, features: [...p.features] }));
}

const SYSTEM_PACKAGES_CACHE_KEY = 'systemPackagesCache_v2';

export function getCachedShopPackages(): ShopPackagePlan[] {
  if (typeof window === 'undefined') return DEFAULT_SHOP_PACKAGES;
  try {
    const raw = localStorage.getItem(SYSTEM_PACKAGES_CACHE_KEY);
    if (!raw) return DEFAULT_SHOP_PACKAGES;
    return sanitizeShopPackages(JSON.parse(raw));
  } catch {
    return DEFAULT_SHOP_PACKAGES;
  }
}

export function saveCachedShopPackages(plans: ShopPackagePlan[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SYSTEM_PACKAGES_CACHE_KEY, JSON.stringify(sanitizeShopPackages(plans)));
  } catch {
    // ignore storage errors
  }
}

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

export interface PlanExpiryStatus {
  hasExpiry: boolean;
  expiresAtIso: string | null;
  expiresDateInput: string; // YYYY-MM-DD (Vientiane)
  expiresLabel: string; // DD/MM/YYYY
  daysRemaining: number;
  isExpiringSoon: boolean; // 0..3 days left
  isExpired: boolean;
}

/**
 * Evaluates a shop's subscription expiry timestamp (`planExpiresAt`) in Asia/Vientiane (UTC+7).
 */
export function computePlanExpiryStatus(
  planExpiresAt?: string | null,
  now: Date = new Date()
): PlanExpiryStatus {
  const raw = String(planExpiresAt || '').trim();
  if (!raw) {
    return {
      hasExpiry: false,
      expiresAtIso: null,
      expiresDateInput: '',
      expiresLabel: '',
      daysRemaining: 0,
      isExpiringSoon: false,
      isExpired: false,
    };
  }
  const expMs = Date.parse(raw);
  if (!Number.isFinite(expMs)) {
    return {
      hasExpiry: false,
      expiresAtIso: null,
      expiresDateInput: '',
      expiresLabel: '',
      daysRemaining: 0,
      isExpiringSoon: false,
      isExpired: false,
    };
  }
  const expLaos = new Date(expMs + 7 * 60 * 60_000);
  const yr = expLaos.getUTCFullYear();
  const mo = String(expLaos.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(expLaos.getUTCDate()).padStart(2, '0');
  const diffMs = expMs - now.getTime();
  const isExpired = diffMs <= 0;
  const daysRemaining = isExpired ? 0 : Math.ceil(diffMs / (24 * 60 * 60_000));
  return {
    hasExpiry: true,
    expiresAtIso: new Date(expMs).toISOString(),
    expiresDateInput: `${yr}-${mo}-${dy}`,
    expiresLabel: `${dy}/${mo}/${yr}`,
    daysRemaining,
    isExpiringSoon: !isExpired && daysRemaining <= 3,
    isExpired,
  };
}

/**
 * Computes a renewed expiry ISO timestamp by adding `addDays` (default 30)
 * from `max(now, currentExpiresAt)` and snapping to 23:59:59+07:00 Vientiane time.
 */
export function computeRenewedExpiryIso(
  currentExpiresAt?: string | null,
  addDays = 30,
  now: Date = new Date()
): string {
  const parsedCur = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const baseMs = Number.isFinite(parsedCur) && parsedCur > now.getTime() ? parsedCur : now.getTime();
  const targetLaos = new Date(baseMs + Math.max(1, Math.round(addDays)) * 24 * 60 * 60_000 + 7 * 60 * 60_000);
  const yr = targetLaos.getUTCFullYear();
  const mo = String(targetLaos.getUTCMonth() + 1).padStart(2, '0');
  const dy = String(targetLaos.getUTCDate()).padStart(2, '0');
  return new Date(`${yr}-${mo}-${dy}T23:59:59+07:00`).toISOString();
}

export function dateInputToVientianeExpiryIso(dateStr?: string | null): string | null {
  const clean = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = Date.parse(`${clean}T23:59:59+07:00`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export interface AdminShopSummaryLike {
  shopName?: string | null;
  shopSlug?: string | null;
  phone?: string | null;
  ownerName?: string | null;
  email?: string | null;
  monthlyPriceLak?: number | null;
  planExpiresAt?: string | null;
}

export interface AdminSaasOverview {
  subShopCount: number;
  activeSubShopCount: number;
  monthlyRevenueLak: number;
  activeMonthlyRevenueLak: number;
  expiredCount: number;
  expiringSoonCount: number;
  expiringOrExpiredCount: number;
}

export function isPrimaryShopAccount(acc?: { shopSlug?: string | null; phone?: string | null } | null): boolean {
  if (!acc) return false;
  const slug = String(acc.shopSlug || '').trim().toLowerCase();
  const digits = String(acc.phone || '').replace(/\D/g, '');
  return (
    slug === 'namfon' ||
    digits === '2055796816' ||
    digits === '02055796816' ||
    digits === '8562055796816'
  );
}

export function computeAdminSaasOverview(
  shops: AdminShopSummaryLike[],
  now: Date = new Date()
): AdminSaasOverview {
  let subShopCount = 0;
  let activeSubShopCount = 0;
  let monthlyRevenueLak = 0;
  let activeMonthlyRevenueLak = 0;
  let expiredCount = 0;
  let expiringSoonCount = 0;

  for (const acc of shops || []) {
    if (isPrimaryShopAccount(acc)) continue;
    subShopCount += 1;
    const rawPrice = Number(acc.monthlyPriceLak);
    const price = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : 0;
    monthlyRevenueLak += price;

    const exp = computePlanExpiryStatus(acc.planExpiresAt, now);
    if (exp.isExpired) {
      expiredCount += 1;
    } else {
      activeSubShopCount += 1;
      activeMonthlyRevenueLak += price;
      if (exp.isExpiringSoon) {
        expiringSoonCount += 1;
      }
    }
  }

  return {
    subShopCount,
    activeSubShopCount,
    monthlyRevenueLak,
    activeMonthlyRevenueLak,
    expiredCount,
    expiringSoonCount,
    expiringOrExpiredCount: expiredCount + expiringSoonCount,
  };
}

export function filterAndSortAdminShops<T extends AdminShopSummaryLike>(
  shops: T[],
  options: {
    searchQuery?: string;
    filterExpiringOnly?: boolean;
    now?: Date;
  } = {}
): T[] {
  const { searchQuery = '', filterExpiringOnly = false, now = new Date() } = options;
  const q = searchQuery.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');

  const indexed = (shops || [])
    .map((acc, idx) => {
      const isPrimary = isPrimaryShopAccount(acc);
      const exp = isPrimary ? null : computePlanExpiryStatus(acc.planExpiresAt, now);
      return { acc, idx, isPrimary, exp };
    })
    .filter(({ acc, isPrimary, exp }) => {
      if (filterExpiringOnly) {
        if (isPrimary || !exp) return false;
        if (!exp.isExpired && !exp.isExpiringSoon) return false;
      }
      if (!q) return true;

      const name = String(acc.shopName || '').toLowerCase();
      const slug = String(acc.shopSlug || '').toLowerCase();
      const owner = String(acc.ownerName || '').toLowerCase();
      const email = String(acc.email || '').toLowerCase();
      const rawPhone = String(acc.phone || '').toLowerCase();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      const phoneWithZero = phoneDigits.startsWith('20') ? `0${phoneDigits}` : phoneDigits;

      if (
        name.includes(q) ||
        slug.includes(q) ||
        owner.includes(q) ||
        email.includes(q) ||
        rawPhone.includes(q)
      ) {
        return true;
      }
      if (qDigits.length >= 3 && (phoneDigits.includes(qDigits) || phoneWithZero.includes(qDigits))) {
        return true;
      }
      return false;
    });

  // Sort: Primary Admin first -> Expired -> Expiring Soon (fewest days left) -> Original order
  const rankOf = (item: { isPrimary: boolean; exp: PlanExpiryStatus | null }): number => {
    if (item.isPrimary) return 0;
    if (item.exp?.isExpired) return 1;
    if (item.exp?.isExpiringSoon) return 2;
    return 3;
  };

  indexed.sort((a, b) => {
    const ra = rankOf(a);
    const rb = rankOf(b);
    if (ra !== rb) return ra - rb;
    if (ra === 2 && a.exp && b.exp && a.exp.daysRemaining !== b.exp.daysRemaining) {
      return a.exp.daysRemaining - b.exp.daysRemaining;
    }
    return a.idx - b.idx;
  });

  return indexed.map((item) => item.acc);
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
