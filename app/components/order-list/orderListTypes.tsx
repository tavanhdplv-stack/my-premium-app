'use client';

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowPathIcon,
  ArrowUturnLeftIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

// ═══════════════════════════════════════════════════════════════════════
// STATUS META (10 statuses)
// ═══════════════════════════════════════════════════════════════════════
export const STATUS_META = [
  { value: 'ຮັບອໍເດີແລ້ວ',            chip: 'bg-blue-50 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',         dot: 'bg-blue-500'    },
  { value: 'ສັ່ງເຄື່ອງແລ້ວ',           chip: 'bg-orange-50 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300',   dot: 'bg-orange-500'  },
  { value: 'ສົ່ງເຄື່ອງແລ້ວ',            chip: 'bg-purple-50 text-purple-700 dark:bg-purple-500/20 dark:text-purple-300',   dot: 'bg-purple-500'  },
  { value: 'ສົ່ງບິນແລ້ວ',              chip: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300',          dot: 'bg-cyan-500'    },
  { value: 'ເຄື່ອງມາຮອດແລ້ວ',         chip: 'bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',         dot: 'bg-rose-500'    },
  { value: 'ໄດ້ຮັບເງິນແລ້ວ',           chip: 'bg-lime-50 text-lime-700 dark:bg-lime-500/20 dark:text-lime-300',           dot: 'bg-lime-500'    },
  { value: 'ແຈ້ງລູກຄ້າແລ້ວ',          chip: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-300', dot: 'bg-fuchsia-500'  },
  { value: 'ສິນຄ້າສະຕັອກ',          chip: 'bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',         dot: 'bg-amber-500'   },
  { value: 'ກຽມສົ່ງເຄື່ອງ',            chip: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',   dot: 'bg-indigo-500'  },
  { value: 'ຍົກເລີກອໍເດີ',             chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',           dot: 'bg-slate-400'    },
];

// ═══════════════════════════════════════════════════════════════════════
// TABLE THEMES (ปรับให้เป็นสีพาสเทลตาม Palette)
// ═══════════════════════════════════════════════════════════════════════
export const THEMES: Record<string, { label: string; row: string; th: string }> = {
  default: { label: 'ຄ່າເລີ່ມຕົ້ນ', row: 'group-hover:[&>td]:bg-teal-50/40 dark:group-hover:[&>td]:bg-teal-500/10', th: 'bg-teal-50/20 dark:bg-teal-500/5' },
  blue:    { label: 'ນ້ຳເງິນ',      row: 'group-hover:[&>td]:bg-blue-50/40 dark:group-hover:[&>td]:bg-blue-500/10', th: 'bg-blue-50/20 dark:bg-blue-500/5' },
  green:   { label: 'ຂຽວ',          row: 'group-hover:[&>td]:bg-emerald-50/40 dark:group-hover:[&>td]:bg-emerald-500/10', th: 'bg-emerald-50/20 dark:bg-emerald-500/5' },
  purple:  { label: 'ມ່ວງ',          row: 'group-hover:[&>td]:bg-purple-50/40 dark:group-hover:[&>td]:bg-purple-500/10', th: 'bg-purple-50/20 dark:bg-purple-500/5' },
  rose:    { label: 'ບົວ',           row: 'group-hover:[&>td]:bg-rose-50/40 dark:group-hover:[&>td]:bg-rose-500/10', th: 'bg-rose-50/20 dark:bg-rose-500/5' },
  red:     { label: 'ແດງ',           row: 'group-hover:[&>td]:bg-red-50/40 dark:group-hover:[&>td]:bg-red-500/10', th: 'bg-red-50/20 dark:bg-red-500/5' },
};

// ═══════════════════════════════════════════════════════════════════════
// DESIGN TOKENS (Premium Minimal)
// ═══════════════════════════════════════════════════════════════════════
export const card =
  'relative overflow-hidden bg-white/80 dark:bg-slate-900/80 backdrop-blur-2xl border border-white/60 dark:border-white/8 rounded-[28px] shadow-[0_10px_35px_rgba(0,0,0,0.06)] hover:shadow-[0_18px_55px_rgba(0,0,0,0.10)] transition-shadow duration-500';

export const pad = 'p-5 sm:p-7';

export const inputCls =
  'h-11 w-full bg-white/70 dark:bg-slate-800/60 backdrop-blur-sm border border-slate-200/70 dark:border-white/10 rounded-[18px] px-4 text-base text-slate-800 dark:text-slate-100 placeholder:text-slate-400/70 outline-none transition-all duration-200 focus:bg-white dark:focus:bg-slate-800/90 focus:border-teal-400 dark:focus:border-teal-500 focus:shadow-[0_0_0_4px_rgba(20,184,166,0.12)]';

export const btnGhost =
  'h-10 px-4 flex items-center gap-2 rounded-[20px] border border-slate-200/70 dark:border-white/10 bg-white/70 dark:bg-white/5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50/80 dark:hover:bg-white/10 transition-all hover:shadow-md active:scale-[0.97]';

// ═══════════════════════════════════════════════════════════════════════
// TYPES (คงเดิม)
// ═══════════════════════════════════════════════════════════════════════
export interface OrderItem { id: string; name: string; description?: string; qty: number; cost: number; price: number; status?: string; image_url?: string; imageUrl?: string; added_by?: string; cost_cny?: number; _cost_batch_id?: string; _cost_updated_at?: string; _cost_by?: string; tracking_code?: string; }
export interface Order {
  notes?: string;
  id: string;
  shop_id?: string;
  customer_name: string;
  phone: string;
  customer_phone?: string;
  transport: string;
  village: string;
  district: string;
  province: string;
  order_date: string;
  status: string;
  status_updated_at?: unknown;
  deposit: number;
  shipping_fee: number;
  items: OrderItem[];
  expenses?: Array<{ id: string; name: string; amount: number }>;
  total_cost: number;
  total_profit: number;
  total_sales?: number;
  price?: number;
  public_token?: string;
  total_expenses?: number;
  payment_method?: string;
  wallet?: string;
  created_at?: unknown;
  image_url?: string;
  ordered_by?: string;
  cost_updated_at?: string;
}
export interface Wallet { id: string; name: string; type: string; }

// ═══════════════════════════════════════════════════════════════════════
// UTILS (คงเดิม)
// ═══════════════════════════════════════════════════════════════════════
export const fmt = (n: number) => n === 0 ? '' : new Intl.NumberFormat('en-US').format(n || 0) + ' ₭';
export const fmtNum = (n: number) => n === 0 ? '' : new Intl.NumberFormat('en-US').format(n || 0);

export function tsToDate(ts: any): Date | null {
  if (!ts) return null;
  if (ts?.toDate) return ts.toDate();
  if (ts instanceof Date) return ts;
  if (typeof ts?.seconds === 'number') return new Date(ts.seconds * 1000);
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function formatDate(ts: any, short = false) {
  const d = tsToDate(ts);
  if (!d) return '—';
  return short
    ? d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatTime(ts: any) {
  const d = tsToDate(ts);
  if (!d) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

export function getYM(ts: any) {
  const d = tsToDate(ts);
  if (!d) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getInitials(name: string) {
  if (!name) return '?';
  const p = name.trim().split(' ');
  return p.length >= 2 ? (p[0][0] + p[1][0]).toUpperCase() : name.substring(0, 2).toUpperCase();
}


export function hoursAgo(ts: any): number {
  const d = tsToDate(ts);
  if (!d) return 0;
  return (Date.now() - d.getTime()) / 3600000;
}

// ═══════════════════════════════════════════════════════════════════════
// COUNTDOWN HOOK
// ═══════════════════════════════════════════════════════════════════════
export function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// ═══════════════════════════════════════════════════════════════════════
// TOAST & 5-SECOND UNDO BANNER
// ═══════════════════════════════════════════════════════════════════════
export function Toast({
  toastKey,
  msg,
  type,
  onClose,
  onUndo,
  durationMs,
}: {
  toastKey?: string | number;
  msg: string;
  type: 'success' | 'error' | 'info';
  onClose: () => void;
  onUndo?: () => void;
  durationMs?: number;
}) {
  const effectiveDuration = durationMs ?? (onUndo ? 5000 : 3200);
  const totalSeconds = Math.max(1, Math.ceil(effectiveDuration / 1000));
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [undoClicked, setUndoClicked] = useState(false);

  const onCloseRef = useRef(onClose);
  const onUndoRef = useRef(onUndo);
  onCloseRef.current = onClose;
  onUndoRef.current = onUndo;

  useEffect(() => {
    const closeTimer = setTimeout(() => onCloseRef.current(), effectiveDuration);
    let intervalTimer: ReturnType<typeof setInterval> | undefined;
    if (onUndoRef.current) {
      const startedAt = Date.now();
      intervalTimer = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((effectiveDuration - (Date.now() - startedAt)) / 1000));
        setSecondsLeft(remaining);
      }, 200);
    }
    return () => {
      clearTimeout(closeTimer);
      if (intervalTimer) clearInterval(intervalTimer);
    };
  }, [toastKey, msg, effectiveDuration]);

  const handleUndoClick = () => {
    if (undoClicked || !onUndoRef.current) return;
    setUndoClicked(true);
    onUndoRef.current();
    onCloseRef.current();
  };

  if (onUndo) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -20, scale: 0.96 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30 }}
        className="fixed top-[max(12px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[200] w-[calc(100%-24px)] max-w-[440px] pointer-events-auto"
      >
        <div className="rounded-[22px] bg-slate-900/95 dark:bg-slate-800/95 text-white border border-white/15 shadow-[0_18px_45px_rgba(15,23,42,0.3)] backdrop-blur-xl overflow-hidden">
          <div className="px-3.5 py-2.5 flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <CheckIcon className="w-4 h-4 stroke-[2.8]" />
            </span>
            <p className="text-[12.5px] sm:text-[13px] font-bold leading-snug text-white/95 flex-1 min-w-0 line-clamp-2">
              {msg}
            </p>
            <button
              type="button"
              onClick={handleUndoClick}
              disabled={undoClicked}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-[12px] font-black shadow-sm shrink-0 cursor-pointer transition-all whitespace-nowrap disabled:opacity-60"
            >
              <ArrowUturnLeftIcon className="w-3.5 h-3.5 stroke-[2.6] shrink-0" />
              <span>ຍ້ອນກັບ</span>
              <span className="text-[10.5px] font-extrabold bg-slate-950/15 px-1.5 py-0.2 rounded-md tabular-nums">
                {secondsLeft}s
              </span>
            </button>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              aria-label="ປິດ"
              className="w-6 h-6 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
          <div className="h-[3px] w-full bg-white/10">
            <motion.div
              key={String(toastKey ?? msg)}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: effectiveDuration / 1000, ease: 'linear' }}
              className="h-full w-full origin-left bg-gradient-to-r from-amber-400 via-emerald-400 to-teal-400"
            />
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -14, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -12, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 480, damping: 32 }}
      className="fixed top-[max(14px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[200] pointer-events-none max-w-[calc(100vw-32px)]"
    >
      <div className={`px-3.5 py-1.5 rounded-full border shadow-[0_8px_24px_-4px_rgba(15,23,42,0.28)] backdrop-blur-xl text-[12px] font-bold tracking-[-0.01em] flex items-center gap-1.5 whitespace-nowrap ${
        type === 'success'
          ? 'bg-slate-900/92 dark:bg-slate-800/95 border-white/15 text-white'
          : type === 'info'
          ? 'bg-slate-900/92 dark:bg-slate-800/95 border-white/15 text-white'
          : 'bg-rose-600/95 dark:bg-rose-700/95 border-rose-300/30 text-white'
      }`}>
        {type === 'success' ? (
          <span className="w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <CheckIcon className="w-2.5 h-2.5 stroke-[3]" />
          </span>
        ) : type === 'info' ? (
          <ArrowPathIcon className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
        ) : (
          <ExclamationTriangleIcon className="w-3.5 h-3.5 text-white shrink-0" />
        )}
        <span className="truncate max-w-[240px] sm:max-w-[360px]">{msg}</span>
      </div>
    </motion.div>
  );
}


export function getOrderCardFilmClass(status?: string | null): string {
  const s = (status || '').trim();
  if (s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ' || s === 'ของมาถึงแล้ว') {
    return 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300/90 dark:border-rose-500/45 border-l-rose-500 shadow-xs shadow-rose-500/10';
  }
  if (s === 'ກຽມສົ່ງເຄື່ອງ') {
    return 'bg-indigo-50/90 dark:bg-indigo-950/35 border-indigo-300/90 dark:border-indigo-500/45 border-l-indigo-500 shadow-xs shadow-indigo-500/10';
  }
  if (s === 'ສັ່ງເຄື່ອງແລ້ວ' || s === 'ສັ່ງແລ້ວ' || s === 'ສັ່ງຂອງແລ້ວ') {
    return 'bg-orange-50/90 dark:bg-orange-950/30 border-orange-300/90 dark:border-orange-500/45 border-l-orange-500 shadow-xs shadow-orange-500/10';
  }
  if (s === 'ສົ່ງເຄື່ອງແລ້ວ' || s === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') {
    return 'bg-purple-50/90 dark:bg-purple-950/30 border-purple-300/90 dark:border-purple-500/45 border-l-purple-500 shadow-xs shadow-purple-500/10';
  }
  if (s === 'ສົ່ງບິນແລ້ວ') {
    return 'bg-cyan-50/90 dark:bg-cyan-950/30 border-cyan-300/90 dark:border-cyan-500/45 border-l-cyan-500 shadow-xs shadow-cyan-500/10';
  }
  if (s === 'ແຈ້ງລູກຄ້າແລ້ວ') {
    return 'bg-fuchsia-50/90 dark:bg-fuchsia-950/30 border-fuchsia-300/90 dark:border-fuchsia-500/45 border-l-fuchsia-500 shadow-xs shadow-fuchsia-500/10';
  }
  if (s === 'ໄດ້ຮັບເງິນແລ້ວ' || s === 'ປິດບິນແລ້ວ') {
    return 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-300/90 dark:border-emerald-500/45 border-l-emerald-500 shadow-xs shadow-emerald-500/10';
  }
  if (s === 'ສິນຄ້າສະຕັອກ') {
    return 'bg-amber-50/90 dark:bg-amber-950/30 border-amber-300/90 dark:border-amber-500/45 border-l-amber-500 shadow-xs shadow-amber-500/10';
  }
  if (s === 'ຍົກເລີກອໍເດີ') {
    return 'bg-slate-100/95 dark:bg-slate-800/70 border-slate-300/80 dark:border-slate-700 border-l-slate-400 opacity-85';
  }
  // Default: ຮັບອໍເດີແລ້ວ / initial order
  return 'bg-sky-50/85 dark:bg-sky-950/30 border-sky-200/95 dark:border-sky-500/40 border-l-blue-500 shadow-xs shadow-sky-500/10';
}

export function isOrderAllArrived(order: Order): boolean {
  const excludedStatuses = [
    'ກຽມສົ່ງເຄື່ອງ',
    'ສົ່ງເຄື່ອງແລ້ວ',
    'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
    'ໄດ້ຮັບເງິນແລ້ວ',
    'ຍົກເລີກອໍເດີ',
    'ແຈ້ງລູກຄ້າແລ້ວ',
  ];
  if (excludedStatuses.includes(order.status)) return false;

  const isArrival = (s?: string) => s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ' || s === 'ของมาถึงแล้ว';

  const activeItems = (order.items || []).filter((it: any) => it && it.status !== 'ຍົກເລີກອໍເດີ');
  if (activeItems.length === 0) {
    return isArrival(order.status);
  }

  // All active items have arrived
  const allItemsArrived = activeItems.every((it: any) => isArrival(it.status));
  if (allItemsArrived) return true;

  // Order status itself is arrived and active items have no conflicting status
  if (isArrival(order.status) && activeItems.every((it: any) => !it.status || isArrival(it.status))) {
    return true;
  }

  return false;
}

// ═══════════════════════════════════════════════════════════════════════
// ALERT BADGE (ແຈ້ງເຕືອນສີແດງ ຂອງມາຮອດແລ້ວ & ແຈ້ງເຕືອນລູກຄ້າ)
// ═══════════════════════════════════════════════════════════════════════

export function computeOrderMatchScore(
  o: Order,
  qLower: string,
  cleanQ: string,
  normQ: string,
  qWords: string[]
): number {
  // 1. Phone number match (Highest priority for customer lookup)
  if (cleanQ.length >= 3) {
    const rawPhones = [o.phone, o.customer_phone];
    for (let i = 0; i < rawPhones.length; i++) {
      const p = rawPhones[i];
      if (!p) continue;
      const cleanP = p.replace(/\D/g, '');
      if (cleanP) {
        if (cleanP === cleanQ) return 100;
        if (cleanP.startsWith(cleanQ)) return 92;
        if (cleanP.endsWith(cleanQ)) return 88;
        if (cleanP.includes(cleanQ)) return 80;

        if (normQ.length >= 3) {
          const normP = cleanP.replace(/^(85620|020|20)/, '');
          if (normP === normQ) return 86;
          if (normP.startsWith(normQ)) return 78;
          if (normP.endsWith(normQ)) return 75;
          if (normP.includes(normQ)) return 70;
        }
      }
    }
  }

  // 2. Order ID match (#1, 1, or UUID)
  if (o.id) {
    const idLower = String(o.id).toLowerCase();
    const idNum = idLower.replace(/^#/, '');
    const qNum = qLower.replace(/^#/, '');
    if (idLower === qLower || idNum === qNum) return 98;
    if (idLower.startsWith(qLower) || idNum.startsWith(qNum)) return 86;
    if (idLower.includes(qLower)) return 65;
  }

  // 3. Customer name match
  if (o.customer_name) {
    const nameLower = o.customer_name.toLowerCase();
    if (nameLower === qLower) return 96;
    if (nameLower.startsWith(qLower)) return 86;
    if (nameLower.includes(qLower)) return 76;
    if (qWords.length > 1 && qWords.every(w => nameLower.includes(w))) {
      return 72;
    }
  }

  // 4. Products / Items match
  const items = o.items;
  if (items && items.length > 0) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.name) {
        const itLower = it.name.toLowerCase();
        if (itLower === qLower) return 94;
        if (itLower.startsWith(qLower)) return 84;
        if (itLower.includes(qLower)) return 68;
        if (qWords.length > 1 && qWords.every(w => itLower.includes(w))) return 64;
      }
      if (it.description) {
        const descLower = it.description.toLowerCase();
        if (descLower.includes(qLower)) return 62;
        if (qWords.length > 1 && qWords.every(w => descLower.includes(w))) return 58;
      }
      const trk = (it as any).tracking_code;
      if (trk) {
        const trkLower = String(trk).toLowerCase();
        if (trkLower === qLower) return 95;
        if (trkLower.includes(qLower)) return 72;
      }
    }
  }

  // 5. Transport / Delivery provider
  if (o.transport) {
    const trLower = o.transport.toLowerCase();
    if (trLower.startsWith(qLower)) return 65;
    if (trLower.includes(qLower)) return 55;
  }

  // 6. Village / District / Province
  if (o.village || o.district || o.province) {
    const locLower = `${o.village || ''} ${o.district || ''} ${o.province || ''}`.toLowerCase();
    if (locLower.includes(qLower)) return 45;
  }

  return 0;
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════
