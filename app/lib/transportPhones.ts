import { getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';

export type TransportCarrierKey = 'anousith' | 'hal' | 'mixay' | 'jt' | 'unitel';

export interface TransportCarrierMeta {
  key: TransportCarrierKey;
  id: string;
  name: string;
  title: string;
  subtitle: string;
  logo: string;
  logoFit: 'contain' | 'cover';
  aliases: readonly string[];
  defaultEnabled: boolean;
  accent: {
    card: string;
    logoBorder: string;
    title: string;
    sub: string;
    icon: string;
    preview: string;
    chipActive: string;
  };
}

export const TRANSPORT_CARRIERS: readonly TransportCarrierMeta[] = [
  {
    key: 'anousith',
    id: 'ອານຸສິດ',
    name: 'ອານຸສິດ',
    title: 'ຂົນສົ່ງ ອານຸສິດ',
    subtitle: 'Anousith Express',
    logo: '/anousith_logo.png',
    logoFit: 'contain',
    aliases: ['ANOUSITH', 'ອານຸສິດ', 'อนุสิต'],
    defaultEnabled: true,
    accent: {
      card: 'bg-rose-50/55 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-500/25',
      logoBorder: 'border-rose-200',
      title: 'text-rose-800 dark:text-rose-200',
      sub: 'text-rose-500 dark:text-rose-400',
      icon: 'text-rose-400',
      preview: 'text-rose-700 dark:text-rose-300',
      chipActive: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    },
  },
  {
    key: 'hal',
    id: 'ຮຸ່ງອາລຸນ',
    name: 'ຮຸ່ງອາລຸນ',
    title: 'ຂົນສົ່ງ ຮຸ່ງອາລຸນ',
    subtitle: 'HAL Express',
    logo: '/hal_logo_official.jpg',
    logoFit: 'cover',
    aliases: ['HAL', 'HOUNGALOUN', 'ຮຸ່ງອາລຸນ', 'รุ่งอรุณ'],
    defaultEnabled: true,
    accent: {
      card: 'bg-sky-50/55 dark:bg-sky-950/20 border-sky-200/80 dark:border-sky-500/25',
      logoBorder: 'border-sky-200',
      title: 'text-sky-800 dark:text-sky-200',
      sub: 'text-sky-500 dark:text-sky-400',
      icon: 'text-sky-400',
      preview: 'text-sky-700 dark:text-sky-300',
      chipActive: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    },
  },
  {
    key: 'mixay',
    id: 'ມີໄຊ',
    name: 'ມີໄຊ',
    title: 'ຂົນສົ່ງ ມີໄຊ',
    subtitle: 'Mixay Express',
    logo: '/mixay_logo.png',
    logoFit: 'contain',
    aliases: ['MIXAY', 'MX', 'ມີໄຊ', 'มีไซ'],
    defaultEnabled: false,
    accent: {
      card: 'bg-red-50/55 dark:bg-red-950/20 border-red-200/80 dark:border-red-500/25',
      logoBorder: 'border-red-200',
      title: 'text-red-800 dark:text-red-200',
      sub: 'text-red-500 dark:text-red-400',
      icon: 'text-red-400',
      preview: 'text-red-700 dark:text-red-300',
      chipActive: 'bg-red-600 text-white border-red-600 shadow-xs',
    },
  },
  {
    key: 'jt',
    id: 'J&T',
    name: 'J&T',
    title: 'ຂົນສົ່ງ J&T',
    subtitle: 'J&T Express',
    logo: '/jt_logo.png',
    logoFit: 'cover',
    aliases: ['J&T', 'JNT', 'J AND T', 'ເຈແອນທີ'],
    defaultEnabled: false,
    accent: {
      card: 'bg-red-50/50 dark:bg-red-950/20 border-red-200/80 dark:border-red-500/25',
      logoBorder: 'border-red-200',
      title: 'text-red-900 dark:text-red-200',
      sub: 'text-red-600 dark:text-red-400',
      icon: 'text-red-500',
      preview: 'text-red-700 dark:text-red-300',
      chipActive: 'bg-[#E60012] text-white border-[#E60012] shadow-xs',
    },
  },
  {
    key: 'unitel',
    id: 'Unitel',
    name: 'Unitel',
    title: 'ຂົນສົ່ງ Unitel',
    subtitle: 'Unitel Logistics',
    logo: '/unitel_logo.png',
    logoFit: 'cover',
    aliases: ['UNITEL', 'ຢູນີເທວ', 'ยูนิเทล'],
    defaultEnabled: false,
    accent: {
      card: 'bg-orange-50/55 dark:bg-orange-950/20 border-orange-200/80 dark:border-orange-500/25',
      logoBorder: 'border-orange-200',
      title: 'text-orange-900 dark:text-orange-200',
      sub: 'text-orange-600 dark:text-orange-400',
      icon: 'text-orange-500',
      preview: 'text-orange-700 dark:text-orange-300',
      chipActive: 'bg-orange-600 text-white border-orange-600 shadow-xs',
    },
  },
] as const;

export const DEFAULT_ENABLED_TRANSPORT_KEYS: readonly TransportCarrierKey[] = ['anousith', 'hal'];

const VALID_CARRIER_KEYS = new Set<string>(TRANSPORT_CARRIERS.map((c) => c.key));

export type CarrierPaymentMode = 'cod' | 'deposit' | 'full';

export interface CarrierPaymentRule {
  /** 'cod' = ຈ່າຍປາຍທາງໄດ້ (default), 'deposit' = ບັງຄັບມັດຈຳ, 'full' = ບໍ່ມີປາຍທາງ (ໂອນເຕັມເທົ່ານັ້ນ) */
  mode: CarrierPaymentMode;
  /** Minimum deposit in LAK when mode === 'deposit' (e.g. 20000, 30000, 50000) */
  depositAmount?: number;
}

export const CARRIER_DEPOSIT_PRESETS = [20000, 30000, 50000] as const;

export interface TransportPhones {
  anousith: string;
  hal: string;
  mixay?: string;
  jt?: string;
  unitel?: string;
  /** Per-shop enabled carriers; defaults to ['anousith', 'hal'] when unset */
  enabled?: TransportCarrierKey[];
  /** Per-carrier payment rule: COD allowed (omitted/'cod'), mandatory deposit, or full-transfer only */
  paymentRules?: Partial<Record<TransportCarrierKey, CarrierPaymentRule>>;
}

export const EMPTY_TRANSPORT_PHONES: TransportPhones = {
  anousith: '',
  hal: '',
  mixay: '',
  jt: '',
  unitel: '',
  enabled: [...DEFAULT_ENABLED_TRANSPORT_KEYS],
};

function sanitizePaymentRules(
  raw: unknown
): Partial<Record<TransportCarrierKey, CarrierPaymentRule>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: Partial<Record<TransportCarrierKey, CarrierPaymentRule>> = {};
  for (const key of TRANSPORT_CARRIERS.map((c) => c.key)) {
    const entry = obj[key];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const rawMode = String(rec.mode || '').trim().toLowerCase();
    if (rawMode === 'full') {
      out[key] = { mode: 'full' };
    } else if (rawMode === 'deposit') {
      const amt = Math.round(Number(rec.depositAmount) || 0);
      out[key] = {
        mode: 'deposit',
        depositAmount: amt > 0 ? Math.min(amt, 50_000_000) : 0,
      };
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeTransportPhones(raw: unknown): TransportPhones {
  if (!raw || typeof raw !== 'object') {
    return {
      ...EMPTY_TRANSPORT_PHONES,
      enabled: [...DEFAULT_ENABLED_TRANSPORT_KEYS],
    };
  }
  const obj = raw as Record<string, unknown>;
  const str = (k: string) => (typeof obj[k] === 'string' ? (obj[k] as string).trim().slice(0, 40) : '');

  let enabled: TransportCarrierKey[] = [...DEFAULT_ENABLED_TRANSPORT_KEYS];
  if (Array.isArray(obj.enabled)) {
    const cleaned = Array.from(
      new Set(
        obj.enabled
          .map((item) => String(item || '').trim().toLowerCase())
          .filter((item): item is TransportCarrierKey => VALID_CARRIER_KEYS.has(item))
      )
    );
    if (cleaned.length > 0) {
      enabled = cleaned;
    }
  }

  const paymentRules = sanitizePaymentRules(obj.paymentRules);

  return {
    anousith: str('anousith'),
    hal: str('hal'),
    mixay: str('mixay'),
    jt: str('jt'),
    unitel: str('unitel'),
    enabled,
    ...(paymentRules ? { paymentRules } : {}),
  };
}

export function getCarrierPaymentRule(
  phones: TransportPhones | null | undefined,
  keyOrTransport: TransportCarrierKey | string | null | undefined
): CarrierPaymentRule {
  if (!keyOrTransport) return { mode: 'cod' };
  const lower = String(keyOrTransport).trim().toLowerCase();
  const carrierKey: TransportCarrierKey | null = VALID_CARRIER_KEYS.has(lower)
    ? (lower as TransportCarrierKey)
    : findTransportCarrier(String(keyOrTransport))?.key || null;
  if (!carrierKey) return { mode: 'cod' };
  const clean = sanitizeTransportPhones(phones);
  return clean.paymentRules?.[carrierKey] || { mode: 'cod' };
}

export function setCarrierPaymentRule(
  phones: TransportPhones,
  key: TransportCarrierKey,
  rule: CarrierPaymentRule
): TransportPhones {
  const clean = sanitizeTransportPhones(phones);
  const nextRules: Partial<Record<TransportCarrierKey, CarrierPaymentRule>> = {
    ...(clean.paymentRules || {}),
  };
  if (rule.mode === 'cod') {
    delete nextRules[key];
  } else if (rule.mode === 'full') {
    nextRules[key] = { mode: 'full' };
  } else {
    const amt = Math.max(0, Math.min(Math.round(Number(rule.depositAmount) || 0), 50_000_000));
    nextRules[key] = { mode: 'deposit', depositAmount: amt };
  }
  const { paymentRules: _prev, ...rest } = clean;
  void _prev;
  return Object.keys(nextRules).length > 0 ? { ...rest, paymentRules: nextRules } : rest;
}

export function formatCarrierRuleBadge(rule: CarrierPaymentRule): {
  shortLabel: string;
  tone: 'amber' | 'rose';
} | null {
  if (rule.mode === 'full') {
    return { shortLabel: 'ໂອນເຕັມເທົ່ານັ້ນ', tone: 'rose' };
  }
  if (rule.mode === 'deposit') {
    const amt = Math.round(Number(rule.depositAmount) || 0);
    return {
      shortLabel: amt > 0 ? `ມັດຈຳ ${amt.toLocaleString()} ₭` : 'ບັງຄັບມັດຈຳ',
      tone: 'amber',
    };
  }
  return null;
}

export function computeCarrierRequiredTransfer(params: {
  rule: CarrierPaymentRule;
  totalSales: number;
  confirmedDeposit: number;
  remaining: number;
}): {
  mandatory: boolean;
  requiredAmount: number;
  mode: CarrierPaymentMode;
} {
  const remaining = Math.max(0, Math.round(Number(params.remaining) || 0));
  const totalSales = Math.max(0, Math.round(Number(params.totalSales) || 0));
  const confirmedDeposit = Math.max(0, Math.round(Number(params.confirmedDeposit) || 0));
  const { rule } = params;

  if (remaining <= 0) {
    return { mandatory: false, requiredAmount: 0, mode: rule.mode };
  }

  if (rule.mode === 'full') {
    return { mandatory: true, requiredAmount: remaining, mode: 'full' };
  }

  if (rule.mode === 'deposit') {
    const rawTarget = Math.max(0, Math.round(Number(rule.depositAmount) || 0));
    if (rawTarget > 0) {
      const cappedTarget = totalSales > 0 ? Math.min(rawTarget, totalSales) : rawTarget;
      if (confirmedDeposit >= cappedTarget) {
        return { mandatory: false, requiredAmount: 0, mode: 'deposit' };
      }
      const neededNow = Math.min(remaining, Math.max(cappedTarget - confirmedDeposit, 0));
      return { mandatory: neededNow > 0, requiredAmount: neededNow, mode: 'deposit' };
    }
    // Deposit mode enabled with no fixed floor: require any deposit > 0 unless customer already deposited
    if (confirmedDeposit > 0) {
      return { mandatory: false, requiredAmount: 0, mode: 'deposit' };
    }
    return { mandatory: true, requiredAmount: 0, mode: 'deposit' };
  }

  return { mandatory: false, requiredAmount: 0, mode: 'cod' };
}

export function getEnabledTransportCarriers(
  phones?: TransportPhones | null
): TransportCarrierMeta[] {
  const clean = sanitizeTransportPhones(phones);
  const enabledSet = new Set<TransportCarrierKey>(
    clean.enabled && clean.enabled.length > 0 ? clean.enabled : DEFAULT_ENABLED_TRANSPORT_KEYS
  );
  const matched = TRANSPORT_CARRIERS.filter((c) => enabledSet.has(c.key));
  return matched.length > 0 ? matched : TRANSPORT_CARRIERS.filter((c) => c.defaultEnabled);
}

export function isCarrierEnabled(
  phones: TransportPhones | null | undefined,
  key: TransportCarrierKey
): boolean {
  const enabled = getEnabledTransportCarriers(phones);
  return enabled.some((c) => c.key === key);
}

export function toggleCarrierEnabled(
  phones: TransportPhones,
  key: TransportCarrierKey
): { next: TransportPhones; blockedLast: boolean } {
  const clean = sanitizeTransportPhones(phones);
  const current = new Set<TransportCarrierKey>(clean.enabled || DEFAULT_ENABLED_TRANSPORT_KEYS);
  if (current.has(key)) {
    if (current.size <= 1) {
      return { next: clean, blockedLast: true };
    }
    current.delete(key);
  } else {
    current.add(key);
  }
  const ordered = TRANSPORT_CARRIERS.map((c) => c.key).filter((k) => current.has(k));
  return {
    next: { ...clean, enabled: ordered },
    blockedLast: false,
  };
}

export function findTransportCarrier(
  transportRaw: string | null | undefined
): TransportCarrierMeta | null {
  const t = String(transportRaw || '').trim();
  if (!t) return null;
  const upper = t.toUpperCase();
  const lower = t.toLowerCase();
  for (const carrier of TRANSPORT_CARRIERS) {
    if (lower === carrier.key || t === carrier.id || t === carrier.name) {
      return carrier;
    }
    for (const alias of carrier.aliases) {
      const aliasUpper = alias.toUpperCase();
      if (aliasUpper === 'MX') {
        if (upper === 'MX' || upper.startsWith('MX ') || upper.endsWith(' MX')) return carrier;
      } else if (upper.includes(aliasUpper) || t.includes(alias)) {
        return carrier;
      }
    }
  }
  return null;
}

export function normalizeTransportName(transportRaw?: string | null): string {
  const trimmed = String(transportRaw || '').trim();
  if (!trimmed) return '';
  const carrier = findTransportCarrier(trimmed);
  return carrier ? carrier.id : trimmed;
}

function getStorageKey(shopSlugRaw?: string): string {
  const raw = (shopSlugRaw || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const slug = isNamfonAlias(raw) ? 'namfon' : raw;
  return `transport_phones_${slug}`;
}

export function getLocalTransportPhones(shopSlugRaw?: string): TransportPhones {
  if (typeof window === 'undefined') return sanitizeTransportPhones(EMPTY_TRANSPORT_PHONES);
  try {
    const raw = localStorage.getItem(getStorageKey(shopSlugRaw));
    if (raw) {
      return sanitizeTransportPhones(JSON.parse(raw));
    }
  } catch {}
  return sanitizeTransportPhones(EMPTY_TRANSPORT_PHONES);
}

export function saveLocalTransportPhones(phones: TransportPhones, shopSlugRaw?: string): void {
  if (typeof window === 'undefined') return;
  const clean = sanitizeTransportPhones(phones);
  try {
    localStorage.setItem(getStorageKey(shopSlugRaw), JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent('transportPhonesUpdated', { detail: clean }));
  } catch {}
}

/**
 * Resolves the registered sender phone number for the chosen shipping company.
 * Supports all configured carriers (Anousith, HAL, Mixay, J&T, Unitel) with fallback to shop phone.
 */
export function resolveSenderPhoneForTransport(
  transportRaw: string | null | undefined,
  transportPhones: TransportPhones | null | undefined,
  fallbackShopPhone: string
): string {
  const carrier = findTransportCarrier(transportRaw);
  if (carrier && transportPhones) {
    const registered = transportPhones[carrier.key];
    if (typeof registered === 'string' && registered.trim()) {
      return registered.trim();
    }
  }
  return fallbackShopPhone;
}
