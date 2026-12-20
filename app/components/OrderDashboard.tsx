'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders, fetchAllTransactions, fetchAllWallets, fetchStockRows, invalidateOrderFetchCache } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop, filterWalletsForCurrentShop, filterTransactionsForCurrentShop, filterStocksForCurrentShop } from '@/app/lib/shopFilter';
import {
  computeOrderNumbers,
  computePeriodCompanyFinancials,
  computeStockItemNumbers,
  isCompanyOperatingExpenseTx,
  isLegacyStockPurchaseTx,
  orderBelongsToWallet,
  parseFlexibleDateToMs,
} from '@/app/lib/companyFinance';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { InboxIcon, CubeIcon, PaperAirplaneIcon, ChatBubbleLeftEllipsisIcon, DocumentCheckIcon, ArchiveBoxIcon, TruckIcon, CheckBadgeIcon, XCircleIcon } from '@heroicons/react/24/solid';


// --- Wallet types (shared with OrderWallet) ---
interface WalletDoc {
  id: string;
  name: string;
  type: 'W-COMP' | 'partner';
  sharePercent?: number;
}
interface TransactionDoc {
  id: string;
  walletId: string;
  type: 'income' | 'expense' | 'profit_split' | 'withdraw';
  amount: number;
  note: string;
  date: string;
  [key: string]: any;
}

// --- Stock types ---
interface StockItem {
  id: string;
  itemName: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  imageUrl?: string;
  notes?: string;
}

// Lazy load charts — register BEFORE returning component to avoid race condition
const LineChartComponent = lazy(async () => {
  const [mod, chartjs] = await Promise.all([
    import('react-chartjs-2'),
    import('chart.js'),
  ]);
  chartjs.Chart.register(
    chartjs.CategoryScale,
    chartjs.LinearScale,
    chartjs.PointElement,
    chartjs.LineElement,
    chartjs.BarElement,
    chartjs.Tooltip,
    chartjs.Legend,
    chartjs.Filler
  );
  return { default: mod.Line };
});

const BarChartComponent = lazy(async () => {
  const [mod, chartjs] = await Promise.all([
    import('react-chartjs-2'),
    import('chart.js'),
  ]);
  chartjs.Chart.register(
    chartjs.CategoryScale,
    chartjs.LinearScale,
    chartjs.PointElement,
    chartjs.LineElement,
    chartjs.BarElement,
    chartjs.Tooltip,
    chartjs.Legend,
    chartjs.Filler
  );
  return { default: mod.Bar };
});

const DoughnutChartComponent = lazy(async () => {
  const [mod, chartjs] = await Promise.all([
    import('react-chartjs-2'),
    import('chart.js'),
  ]);
  chartjs.Chart.register(
    chartjs.ArcElement,
    chartjs.Tooltip,
    chartjs.Legend
  );
  return { default: mod.Doughnut };
});

const ChartFallback = () => (
  <div className="w-full h-full flex items-center justify-center bg-slate-50 dark:bg-slate-800/50 rounded-xl">
    <div className="text-center">
      <div className="w-8 h-8 border-2 border-slate-300 dark:border-slate-600 border-t-violet-500 rounded-full animate-spin mx-auto mb-2" />
      <p className="text-sm text-slate-500 dark:text-slate-400">ກຳລັງໂຫຼດກຣາບ...</p>
    </div>
  </div>
);

// =====================================================================
// Design tokens — premium SaaS with dark mode
// =====================================================================
const card = 'premium-card glass';
const pad = 'p-5 sm:p-6 lg:p-8';
const chip = 'w-12 h-12 rounded-[16px] flex items-center justify-center shrink-0';
const sectionTitle =
  'flex items-center gap-2.5 text-[15px] font-bold premium-gradient-text uppercase tracking-wide font-heading';
const pillActive = 'bg-gradient-to-r from-[var(--primary)] to-[var(--secondary)] text-white shadow-md scale-105 transition-all';
const pillIdle =
  'text-slate-500 dark:text-slate-400 hover:text-[var(--primary)] hover:bg-white dark:hover:bg-white/10 transition-all';

// --- Data shape (matches OrderForm.tsx) ---
interface OrderItem {
  id: string;
  name: string;
  qty: number;
  cost: number;
  price: number;
}
interface OrderExpense {
  id: string;
  name: string;
  amount: number;
}
interface OrderDoc {
  id: string;
  customerName?: string;
  phone?: string;
  price?: number;
  paymentMethod?: 'COD' | 'ຈ່າຍແລ້ວ';
  status?: string;
  orderDate?: string;
  deposit?: number;
  shippingFee?: number;
  totalCost?: number;
  totalExpenses?: number;
  totalProfit?: number;
  wallet?: string;
  items?: OrderItem[];
  createdAt?: any;
  [key: string]: any;
}


interface OrderDashboardProps {
  onViewAll?: (statusFilter?: string) => void;
  isActive?: boolean;
  hideTopControls?: boolean;
}

// =====================================================================
// STATUS DEFINITIONS — align with OrderList (9 statuses in pure Lao)
// =====================================================================
const CANCELLED_STATUS = 'ຍົກເລີກອໍເດີ';

// All statuses using pure Lao labels
const STATUS_META: {
  value: string;
  label: string;
  chip: string;
  icon: 'inbox' | 'download' | 'check' | 'alert' | 'box' | 'truck' | 'send' | 'complete' | 'cancel' | 'archive';
}[] = [
  { value: 'ຮັບອໍເດີແລ້ວ', label: 'ຮັບອໍເດີແລ້ວ', chip: 'bg-blue-50 text-blue-600', icon: 'inbox' },
  { value: 'ສັ່ງເຄື່ອງແລ້ວ', label: 'ສັ່ງເຄື່ອງແລ້ວ', chip: 'bg-orange-50 text-orange-600', icon: 'box' },
  { value: 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', label: 'ສົ່ງເຄື່ອງແລ້ວ', chip: 'bg-purple-50 text-purple-600', icon: 'send' },
  { value: 'ສົ່ງບິນແລ້ວ', label: 'ສົ່ງບິນແລ້ວ', chip: 'bg-cyan-50 text-cyan-600', icon: 'download' },
  { value: 'ເຄື່ອງມາຮອດແລ້ວ', label: 'ເຄື່ອງມາຮອດແລ້ວ', chip: 'bg-rose-50 text-rose-600', icon: 'truck' },
  { value: 'ກຽມສົ່ງເຄື່ອງ', label: 'ກຽມສົ່ງເຄື່ອງ', chip: 'bg-indigo-50 text-indigo-600', icon: 'archive' },
  { value: 'ສິນຄ້າສະຕັອກ', label: 'ສິນຄ້າສະຕັອກ', chip: 'bg-yellow-50 text-yellow-600', icon: 'box' },
  { value: 'ແຈ້ງລູກຄ້າແລ້ວ', label: 'ແຈ້ງລູກຄ້າແລ້ວ', chip: 'bg-fuchsia-50 text-fuchsia-600', icon: 'send' },
  { value: 'ໄດ້ຮັບເງິນແລ້ວ', label: 'ໄດ້ຮັບເງິນແລ້ວ', chip: 'bg-lime-50 text-lime-600', icon: 'complete' },
];

// --- Helpers ---
const formatNumber = (num: number | string) => {
  if (!num) return '0';
  return Number(num).toLocaleString('en-US');
};

function parseOrderDate(str?: string): { day: number; month: number; year: number } | null {
  if (!str) return null;
  // Handle ISO format YYYY-MM-DD or YYYY-MM-DDT...
  if (/^\d{4}-\d{2}/.test(str)) {
    const [yearStr, monthStr, dayStr] = str.substring(0, 10).split('-');
    const year = Number(yearStr), month = Number(monthStr), day = Number(dayStr);
    if (!year || !month) return null;
    return { day, month, year };
  }
  // Handle DD/MM/YYYY
  const p = str.split('/');
  if (p.length !== 3) return null;
  const day = Number(p[0]),
    month = Number(p[1]),
    year = Number(p[2]);
  if (!day || !month || !year) return null;
  return { day, month, year };
}

function ymOf(str?: string): string | null {
  const d = parseOrderDate(str);
  if (!d) return null;
  return `${d.year}-${String(d.month).padStart(2, '0')}`;
}

function StatusIcon({ icon, className }: { icon: string; className?: string }) {
  switch (icon) {
    case 'inbox': return <InboxIcon className={className} />;
    case 'box': return <CubeIcon className={className} />;
    case 'send': return <PaperAirplaneIcon className={className} />;
    case 'download': return <DocumentCheckIcon className={className} />;
    case 'truck': return <TruckIcon className={className} />;
    case 'complete': return <CheckBadgeIcon className={className} />;
    case 'cancel': return <XCircleIcon className={className} />;
    case 'alert': return <ChatBubbleLeftEllipsisIcon className={className} />;
    case 'archive': return <ArchiveBoxIcon className={className} />;
    default: return null;
  }
}

const STATUS_CHIP_DARK: Record<string, string> = {
  'ຮັບອໍເດີແລ້ວ': 'dark:bg-blue-500/15 dark:text-blue-300',
  'ສົ່ງບິນແລ້ວ': 'dark:bg-cyan-500/15 dark:text-cyan-300',
  'ກວດສອບແລ້ວ': 'dark:bg-emerald-500/15 dark:text-emerald-300',
  'ສິນຄ້າສະຕັອກ': 'dark:bg-yellow-500/15 dark:text-yellow-300',
  'ສັ່ງເຄື່ອງແລ້ວ': 'dark:bg-orange-500/15 dark:text-orange-300',
  'ເຄື່ອງມາຮອດແລ້ວ': 'dark:bg-rose-500/15 dark:text-rose-300',
  'ກຽມສົ່ງເຄື່ອງ': 'dark:bg-indigo-500/15 dark:text-indigo-300',
  'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ': 'dark:bg-purple-500/15 dark:text-purple-300',
  'ໄດ້ຮັບເງິນແລ້ວ': 'dark:bg-lime-500/15 dark:text-lime-300',
  'ຍົກເລີກອໍເດີ': 'dark:bg-rose-500/15 dark:text-rose-300',
};

function getProductSummary(items?: OrderItem[]) {
  if (!items?.length) return '—';
  if (items.length === 1) return items[0].name;
  return `${items[0].name} +${items.length - 1}`;
}

const LAO_DAYS_SHORT = ['ອາທິດ', 'ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ'];
const LAO_MONTHS = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ'
];

type PeriodType = 'today' | 'week' | 'month' | 'all' | 'custom';

function getLocalDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computePeriodRange(
  periodType: PeriodType,
  offset: number,
  customStart?: string,
  customEnd?: string
) {
  const now = new Date();

  if (periodType === 'today') {
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const start = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 0, 0, 0, 0);
    const end = new Date(target.getFullYear(), target.getMonth(), target.getDate(), 23, 59, 59, 999);

    const d = String(target.getDate()).padStart(2, '0');
    const m = String(target.getMonth() + 1).padStart(2, '0');
    const y = target.getFullYear();
    const dateFormatted = `${d}/${m}/${y}`;

    let label = '';
    let dayLabel = '';
    if (offset === 0) {
      label = `ມື້ນີ້ (${dateFormatted})`;
      dayLabel = 'ມື້ນີ້';
    } else if (offset === -1) {
      label = `ມື້ວານ (${dateFormatted})`;
      dayLabel = 'ມື້ວານ';
    } else if (offset === 1) {
      label = `ມື້ອື່ນ (${dateFormatted})`;
      dayLabel = 'ມື້ອື່ນ';
    } else {
      const dayName = LAO_DAYS_SHORT[target.getDay()] || '';
      label = `${dayName} (${dateFormatted})`;
      dayLabel = `ວັນທີ ${d}/${m}`;
    }

    return { start, end, label, dayLabel, isAll: false };
  }

  if (periodType === 'week') {
    const dayOfWeek = now.getDay();
    const distanceToMonday = (dayOfWeek + 6) % 7; // Monday = 0
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distanceToMonday + (offset * 7));
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);

    const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate(), 0, 0, 0, 0);
    const end = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), 23, 59, 59, 999);

    const d1 = String(monday.getDate()).padStart(2, '0');
    const m1 = String(monday.getMonth() + 1).padStart(2, '0');
    const d2 = String(sunday.getDate()).padStart(2, '0');
    const m2 = String(sunday.getMonth() + 1).padStart(2, '0');
    const y = sunday.getFullYear();

    let label = '';
    let dayLabel = '';
    if (offset === 0) {
      label = `ອາທິດນີ້ (${d1}/${m1} - ${d2}/${m2}/${y})`;
      dayLabel = 'ອາທິດນີ້';
    } else if (offset === -1) {
      label = `ອາທິດແລ້ວ (${d1}/${m1} - ${d2}/${m2}/${y})`;
      dayLabel = 'ອາທິດແລ້ວ';
    } else {
      label = `ອາທິດ (${d1}/${m1} - ${d2}/${m2}/${y})`;
      dayLabel = `ອາທິດ ${d1}/${m1}-${d2}/${m2}`;
    }

    return { start, end, label, dayLabel, isAll: false };
  }

  if (periodType === 'month') {
    const targetMonth = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const start = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0, 23, 59, 59, 999);

    const m = String(targetMonth.getMonth() + 1).padStart(2, '0');
    const y = targetMonth.getFullYear();
    const monthName = LAO_MONTHS[targetMonth.getMonth()] || '';

    let label = '';
    let dayLabel = '';
    if (offset === 0) {
      label = `ເດືອນນີ້ (${m}/${y})`;
      dayLabel = 'ເດືອນນີ້';
    } else if (offset === -1) {
      label = `ເດືອນແລ້ວ (${m}/${y})`;
      dayLabel = 'ເດືອນແລ້ວ';
    } else {
      label = `${monthName} (${m}/${y})`;
      dayLabel = `ເດືອນ ${m}/${y}`;
    }

    return { start, end, label, dayLabel, isAll: false };
  }

  if (periodType === 'all') {
    const start = new Date(2020, 0, 1, 0, 0, 0, 0);
    const end = new Date(2099, 11, 31, 23, 59, 59, 999);
    return {
      start,
      end,
      label: 'ທັງໝົດ (ທຸກຊ່ວງເວລາ)',
      dayLabel: 'ທັງໝົດ',
      isAll: true,
    };
  }

  // Custom:
  const sParts = (customStart || getLocalDateString()).split('-').map(Number);
  const eParts = (customEnd || getLocalDateString()).split('-').map(Number);
  const start = new Date(sParts[0], sParts[1] - 1, sParts[2], 0, 0, 0, 0);
  const end = new Date(eParts[0], eParts[1] - 1, eParts[2], 23, 59, 59, 999);

  const d1 = String(sParts[2]).padStart(2, '0');
  const m1 = String(sParts[1]).padStart(2, '0');
  const d2 = String(eParts[2]).padStart(2, '0');
  const m2 = String(eParts[1]).padStart(2, '0');
  const y = eParts[0];

  return {
    start,
    end,
    label: `ກຳນົດເອງ (${d1}/${m1} - ${d2}/${m2}/${y})`,
    dayLabel: 'ຕາມຊ່ວງວັນທີ',
    isAll: false,
  };
}

function getOrderTimestamp(o: any): number | null {
  if (o.__createdAtVal) return o.__createdAtVal;
  const dateStr = o.orderDate || o.Date || o['ວັນທີ'] || o.created_at || (o.createdAt?.seconds ? new Date(o.createdAt.seconds * 1000).toISOString() : '') || (typeof o.createdAt === 'string' ? o.createdAt : '');
  if (!dateStr) return null;
  const parsed = parseOrderDate(dateStr);
  if (parsed) {
    return new Date(parsed.year, parsed.month - 1, parsed.day).getTime();
  }
  const t = new Date(dateStr).getTime();
  return isNaN(t) ? null : t;
}

function getTxTimestamp(t: any): number | null {
  const dateStr = t.date || t.Date || t.created_at || '';
  if (!dateStr) return null;
  const parsed = parseOrderDate(dateStr);
  if (parsed) {
    return new Date(parsed.year, parsed.month - 1, parsed.day).getTime();
  }
  const time = new Date(dateStr).getTime();
  return isNaN(time) ? null : time;
}

export default function OrderDashboard({ onViewAll, isActive = true, hideTopControls = false }: OrderDashboardProps) {
  const [orders, setOrders] = useState<OrderDoc[]>([]);
  const [wallets, setWallets] = useState<WalletDoc[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<TransactionDoc[]>([]);
  const [stocks, setStocks] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [shopName, setShopName] = useState('PreOrder');
  useEffect(() => { if (typeof window !== 'undefined') setShopName(localStorage.getItem('shopName') || 'PreOrder'); }, []);

  // Period filter states (Day / Week / Month / All / Custom) — synced with OrderHome & OrderList
  const [periodType, setPeriodType] = useState<PeriodType>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('orderList_periodType') as PeriodType | null;
      if (saved && ['today', 'week', 'month', 'all', 'custom'].includes(saved)) {
        return saved;
      }
    }
    return 'today';
  });
  const [dateOffset, setDateOffset] = useState<number>(0);
  const [customStartDate, setCustomStartDate] = useState<string>(() => getLocalDateString());
  const [customEndDate, setCustomEndDate] = useState<string>(() => getLocalDateString());

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('orderList_periodType', periodType);
    }
  }, [periodType]);

  const periodRange = useMemo(() => {
    return computePeriodRange(periodType, dateOffset, customStartDate, customEndDate);
  }, [periodType, dateOffset, customStartDate, customEndDate]);

  const now = new Date();
  
  // Explicit refresh trigger for OtherExpenses
  const [txRefreshTrigger, setTxRefreshTrigger] = useState(0);

  useEffect(() => {
    if (txRefreshTrigger === 0) return;
    const refetch = async () => {
      const [{ data }, { data: wData }] = await Promise.all([
        fetchAllTransactions(),
        fetchAllWallets({ cacheTtlMs: 12_000 }),
      ]);
      if (data) {
        const shopWallets = filterWalletsForCurrentShop(wData || []);
        const validWalletIds = new Set(shopWallets.map(w => w.id));
        const filteredTx = filterTransactionsForCurrentShop(data, validWalletIds);
        setWalletTransactions(filteredTx.map(d => ({
          id: d.id,
          walletId: d.wallet_id,
          type: d.type,
          amount: Number(d.amount) || 0,
          note: d.note || d.notes || '',
          date: d.date || new Date().toISOString(),
        })));
      }
    };
    refetch();
  }, [txRefreshTrigger]);

  // Real‑time listeners from Supabase
  const fetchOrders = useCallback(async (cacheTtlMs = 0) => {
    const { data, error } = await fetchAllOrders(cacheTtlMs > 0 ? { cacheTtlMs } : {});
    if (error) {
      if (process.env.NODE_ENV !== 'production') console.error('[OrderDashboard] orders error:', error);
      setLoading(false);
      return;
    }
    const filtered = filterOrdersForCurrentShop(data || []);
    const list = filtered.map(d => ({
      id: d.id,
      customerName: d.customer_name,
      phone: d.phone,
      price: d.price,
      paymentMethod: d.payment_method,
      status: d.status,
      orderDate: d.order_date,
      deposit: d.deposit,
      shippingFee: d.shipping_fee,
      shipping_cost: d.shipping_cost,
      transfer_amount: d.transfer_amount,
      total_sales: d.total_sales,
      totalCost: d.total_cost,
      totalExpenses: d.total_expenses,
      totalProfit: d.total_profit,
      wallet: d.wallet,
      notes: d.notes,
      items: d.items,
      createdAt: d.created_at,
      __createdAtVal: new Date(d.created_at).getTime()
    }));
    list.sort((a, b) => b.__createdAtVal - a.__createdAtVal);
    setOrders(list as any);
    setLoading(false);
  }, []);

  const fetchWallets = useCallback(async (cacheTtlMs = 0) => {
    const { data, error } = await fetchAllWallets(cacheTtlMs > 0 ? { cacheTtlMs } : {});
    if (error) {
      if (process.env.NODE_ENV !== 'production') console.error('[OrderDashboard] wallets error:', error);
      return [];
    }
    const filtered = filterWalletsForCurrentShop(data || []);
    const list = filtered.map(d => ({
      id: d.id,
      name: d.name,
      type: d.type,
      sharePercent: d.share_percent ?? 50,
    }));
    list.sort((a, b) => (a.type === 'W-COMP' ? -1 : b.type === 'W-COMP' ? 1 : 0));
    setWallets(list as any);
    return filtered;
  }, []);

  const fetchTransactions = useCallback(async (shopWallets?: any[], cacheTtlMs = 0) => {
    const opts = cacheTtlMs > 0 ? { cacheTtlMs } : {};
    const { data, error } = await fetchAllTransactions(opts);
    if (error) {
      if (process.env.NODE_ENV !== 'production') console.error('[OrderDashboard] transactions error:', error);
      return;
    }
    let validWalletIds: Set<string> | undefined;
    if (shopWallets) {
      validWalletIds = new Set(shopWallets.map(w => w.id));
    } else {
      const { data: wData } = await fetchAllWallets(opts);
      const currentWallets = filterWalletsForCurrentShop(wData || []);
      validWalletIds = new Set(currentWallets.map(w => w.id));
    }
    const filtered = filterTransactionsForCurrentShop(data || [], validWalletIds);
    setWalletTransactions(filtered.map(d => ({
      id: d.id,
      walletId: d.wallet_id,
      type: d.type,
      amount: Number(d.amount) || 0,
      note: d.note || d.notes || '',
      date: d.date || new Date().toISOString(),
    })));
  }, []);

  const fetchStocks = useCallback(async (cacheTtlMs = 0) => {
    const { data, error } = await fetchStockRows(undefined, cacheTtlMs > 0 ? { cacheTtlMs } : {});
    if (error) {
      if (process.env.NODE_ENV !== 'production') console.error('[OrderDashboard] stocks error:', error);
      return;
    }
    const filtered = filterStocksForCurrentShop(data || []);
    setStocks(filtered.map(d => ({
      id: d.id,
      itemName: d.item_name,
      quantity: d.quantity,
      costPrice: d.cost_price,
      sellingPrice: d.selling_price,
      imageUrl: d.image_url,
      notes: d.notes,
      created_at: d.created_at,
    })));
  }, []);

  // Real‑time listeners active ONLY while Dashboard tab is visible (cuts idle Realtime connections & refetch storms)
  useEffect(() => {
    if (!isActive) return;
    fetchOrders(15_000);
    fetchWallets(15_000).then(w => fetchTransactions(w, 15_000));
    fetchStocks(15_000);

    let localTimer: ReturnType<typeof setTimeout> | null = null;
    const onLocalOrderUpdated = () => {
      if (localTimer) clearTimeout(localTimer);
      localTimer = setTimeout(() => {
        localTimer = null;
        fetchOrders(0);
        fetchWallets(0).then(w => fetchTransactions(w, 0));
        fetchStocks(0);
      }, 250);
    };
    window.addEventListener('local_order_updated', onLocalOrderUpdated);

    const channel = supabase.channel('dashboard_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { invalidateOrderFetchCache('orders'); fetchOrders(0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => { invalidateOrderFetchCache('wallets'); fetchWallets(0).then(w => fetchTransactions(w, 0)); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => { invalidateOrderFetchCache('transactions'); fetchTransactions(undefined, 0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, () => { invalidateOrderFetchCache('stocks'); fetchStocks(0); })
      .subscribe();

    return () => {
      if (localTimer) clearTimeout(localTimer);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
      supabase.removeChannel(channel);
    };
  }, [isActive, fetchOrders, fetchWallets, fetchTransactions, fetchStocks]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      invalidateOrderFetchCache();
      await Promise.all([
        fetchOrders(0),
        fetchWallets(0).then(w => fetchTransactions(w, 0)),
        fetchStocks(0),
      ]);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const lastSyncedRefreshRef = useRef<number>(0);

  useEffect(() => {
    if (!hideTopControls || typeof window === 'undefined') return;
    const onPeriodSync = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          periodType?: PeriodType;
          dateOffset?: number;
          customStartDate?: string;
          customEndDate?: string;
          refreshKey?: number;
        }>
      ).detail;
      if (!detail) return;
      if (detail.periodType) setPeriodType(detail.periodType);
      if (typeof detail.dateOffset === 'number') setDateOffset(detail.dateOffset);
      if (typeof detail.customStartDate === 'string') setCustomStartDate(detail.customStartDate);
      if (typeof detail.customEndDate === 'string') setCustomEndDate(detail.customEndDate);
      if (typeof detail.refreshKey === 'number' && detail.refreshKey > lastSyncedRefreshRef.current) {
        lastSyncedRefreshRef.current = detail.refreshKey;
        void Promise.all([
          fetchOrders(),
          fetchWallets().then((w) => fetchTransactions(w)),
          fetchStocks(),
        ]);
      }
    };
    window.addEventListener('dashboard_period_sync', onPeriodSync);
    return () => {
      window.removeEventListener('dashboard_period_sync', onPeriodSync);
    };
  }, [hideTopControls, fetchOrders, fetchWallets, fetchTransactions, fetchStocks]);

  // Orders that fall inside the selected period (or all, if periodRange.isAll)
  const periodOrders = useMemo(() => {
    if (periodRange.isAll) return orders;
    const startMs = periodRange.start.getTime();
    const endMs = periodRange.end.getTime();
    return orders.filter((o) => {
      const ts = getOrderTimestamp(o);
      if (!ts) return false;
      return ts >= startMs && ts <= endMs;
    });
  }, [orders, periodRange]);

  // Active orders exclude Cancelled
  const activeOrders = useMemo(
    () => periodOrders.filter((o) => o.status !== CANCELLED_STATUS),
    [periodOrders]
  );

  // Financial stats — unified Company Cost (Order Product Cost + Warehouse Stock Cost + Shipping + All Expenses)
  const stats = useMemo(() => {
    const fin = computePeriodCompanyFinancials({
      orders,
      stocks,
      transactions: walletTransactions,
      periodRange,
    });

    const revenue = fin.revenue;
    const cost = fin.totalCompanyCost;
    const orderAndShippingCost = fin.orderProductCost + fin.orderShippingCost;
    const stockCost = fin.unsoldStockCost;
    const expenses = fin.orderExtraExpenses + fin.generalExpenses;
    const expectedProfit = fin.expectedProfit;
    const netProfit = fin.netProfit;

    return {
      revenue,
      cost,
      orderAndShippingCost,
      stockCost,
      expenses,
      expectedProfit,
      netProfit,
      costPct: revenue > 0 ? (cost / revenue) * 100 : 0,
      expPct: 0,
      expectedPct: revenue > 0 ? (expectedProfit / revenue) * 100 : 0,
      netPct: revenue > 0 ? (netProfit / revenue) * 100 : 0,
    };
  }, [orders, stocks, walletTransactions, periodRange]);

  // Status counts – now using the English status values
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    STATUS_META.forEach((s) => (counts[s.value] = 0));
    let cancelled = 0;
    periodOrders.forEach((o) => {
      if (o.status === CANCELLED_STATUS) cancelled++;
      else if (o.status && counts[o.status] !== undefined) counts[o.status]++;
    });
    return { counts, cancelled, total: periodOrders.length };
  }, [periodOrders]);

  // Top 5 products
  const topProducts = useMemo(() => {
    const map: Record<string, number> = {};
    activeOrders.forEach((o) => {
      (o.items || []).forEach((it) => {
        if (!it.name || !it.qty) return;
        map[it.name] = (map[it.name] || 0) + it.qty;
      });
    });
    return Object.entries(map)
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
  }, [activeOrders]);

  // Chart data (includes Order Costs + Stock Costs + General Operating Expenses in each time bucket)
  const chartData = useMemo(() => {
    const buckets: Record<string, { sales: number; cost: number; profit: number }> = {};
    let labels: string[] = [];
    const startMs = periodRange.start.getTime();
    const endMs = periodRange.end.getTime();

    const getBucketKey = (ms: number): string | null => {
      const d = new Date(ms);
      if (Number.isNaN(d.getTime())) return null;
      if (periodType === 'today') {
        const h = d.getHours();
        if (h < 6) return '00:00-06:00';
        if (h < 9) return '06:00-09:00';
        if (h < 12) return '09:00-12:00';
        if (h < 15) return '12:00-15:00';
        if (h < 18) return '15:00-18:00';
        if (h < 21) return '18:00-21:00';
        return '21:00-24:00';
      }
      if (periodType === 'week') {
        const weekLabels = ['ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ', 'ອາທິດ'];
        const dayIdx = (d.getDay() + 6) % 7;
        return weekLabels[dayIdx] || null;
      }
      if (periodType === 'month') {
        return String(d.getDate());
      }
      return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
    };

    if (periodType === 'today') {
      labels = ['00:00-06:00', '06:00-09:00', '09:00-12:00', '12:00-15:00', '15:00-18:00', '18:00-21:00', '21:00-24:00'];
      labels.forEach((l) => (buckets[l] = { sales: 0, cost: 0, profit: 0 }));
    } else if (periodType === 'week') {
      labels = ['ຈັນ', 'ອັງຄານ', 'ພຸດ', 'ພະຫັດ', 'ສຸກ', 'ເສົາ', 'ອາທິດ'];
      labels.forEach((l) => (buckets[l] = { sales: 0, cost: 0, profit: 0 }));
    } else if (periodType === 'month') {
      const start = periodRange.start;
      const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
      labels = Array.from({ length: days }, (_, i) => String(i + 1));
      labels.forEach((l) => (buckets[l] = { sales: 0, cost: 0, profit: 0 }));
    }

    // 1. Active orders in period
    activeOrders.forEach((o) => {
      const nums = computeOrderNumbers(o);
      if (nums.isCancelled || !nums.timestampMs) return;
      const key = getBucketKey(nums.timestampMs);
      if (!key) return;
      if (!buckets[key]) {
        if (periodType === 'all' || periodType === 'custom') {
          buckets[key] = { sales: 0, cost: 0, profit: 0 };
        } else {
          return;
        }
      }
      buckets[key].sales += nums.sales;
      buckets[key].cost += nums.totalOrderCost;
      buckets[key].profit += nums.sales - nums.totalOrderCost;
    });

    // 2. Unsold stock cost in period
    stocks.forEach((s) => {
      const sNums = computeStockItemNumbers(s);
      if (sNums.totalCost <= 0) return;
      const ms = sNums.timestampMs || Date.now();
      if (!periodRange.isAll && (ms < startMs || ms > endMs)) return;
      const key = getBucketKey(ms);
      if (!key) return;
      if (!buckets[key]) {
        if (periodType === 'all' || periodType === 'custom') {
          buckets[key] = { sales: 0, cost: 0, profit: 0 };
        } else {
          return;
        }
      }
      buckets[key].cost += sNums.totalCost;
      buckets[key].profit -= sNums.totalCost;
    });

    // 3. General operating expenses in period
    walletTransactions.forEach((t) => {
      if (!isCompanyOperatingExpenseTx(t)) return;
      const ms = parseFlexibleDateToMs(t.date || t.Date);
      if (!ms) return;
      if (!periodRange.isAll && (ms < startMs || ms > endMs)) return;
      const key = getBucketKey(ms);
      if (!key) return;
      if (!buckets[key]) {
        if (periodType === 'all' || periodType === 'custom') {
          buckets[key] = { sales: 0, cost: 0, profit: 0 };
        } else {
          return;
        }
      }
      const amt = Math.max(0, Number(t.amount || t.Amount) || 0);
      buckets[key].cost += amt;
      buckets[key].profit -= amt;
    });

    if (periodType === 'all' || periodType === 'custom') {
      labels = Object.keys(buckets).sort((a, b) => {
        const [ma, ya] = a.split('/');
        const [mb, yb] = b.split('/');
        return (
          new Date(`20${ya}-${ma}-01`).getTime() -
          new Date(`20${yb}-${mb}-01`).getTime()
        );
      });
    }

    return {
      labels,
      sales: labels.map((l) => buckets[l]?.sales || 0),
      cost: labels.map((l) => buckets[l]?.cost || 0),
      profit: labels.map((l) => buckets[l]?.profit || 0),
    };
  }, [activeOrders, stocks, walletTransactions, periodType, periodRange]);

  // --- Wallet balance calculation (mirrors OrderWallet logic with 0% double-counting) ---
  const getWalletBalance = useCallback((walletId: string): number => {
    let bal = 0;
    const walletObj = wallets.find((w) => w.id === walletId);
    // 1. From manual transactions (excluding legacy #STOCK# duplicates)
    walletTransactions.forEach((t) => {
      if (t.walletId !== walletId) return;
      if (isLegacyStockPurchaseTx(t)) return;
      if (t.type === 'income') bal += t.amount;
      else bal -= t.amount;
    });
    // 2. From order operational cash flow
    if (walletObj && walletObj.type !== 'partner') {
      orders.forEach((o) => {
        const nums = computeOrderNumbers(o);
        if (nums.isCancelled) return;
        if (orderBelongsToWallet(walletObj, o.wallet as string)) {
          bal += nums.cashReceived - nums.totalOrderCost;
        }
      });
      // 3. Unsold stock in warehouse belongs to W-COMP
      if (walletObj.type === 'W-COMP') {
        stocks.forEach((s) => {
          bal -= computeStockItemNumbers(s).totalCost;
        });
      }
    }
    return bal;
  }, [wallets, walletTransactions, orders, stocks]);

  const totalWalletBalance = useMemo(() => {
    return wallets
      .filter((w) => w.type !== 'partner')
      .reduce((sum, w) => sum + getWalletBalance(w.id), 0);
  }, [wallets, getWalletBalance]);

  // --- Stock stats ---
  const stockStats = useMemo(() => {
    const outOfStock  = stocks.filter(s => s.quantity === 0);
    const lowStock    = stocks.filter(s => s.quantity > 0 && s.quantity <= 5);
    const healthy     = stocks.filter(s => s.quantity > 5);
    const totalItems  = stocks.reduce((sum, s) => sum + s.quantity, 0);
    const totalValue  = stocks.reduce((sum, s) => sum + s.sellingPrice * s.quantity, 0);
    const totalCostValue = stocks.reduce((sum, s) => sum + (s.costPrice || 0) * s.quantity, 0);
    const maxQty      = Math.max(...stocks.map(s => s.quantity), 1);
    return { outOfStock, lowStock, healthy, totalItems, totalValue, totalCostValue, maxQty, total: stocks.length };
  }, [stocks]);

  const recentOrders = useMemo(() => {
    return [...orders]
      .sort((a, b) => {
        const ta = new Date(a.created_at || a.order_date || 0).getTime() || 0;
        const tb = new Date(b.created_at || b.order_date || 0).getTime() || 0;
        return tb - ta;
      })
      .slice(0, 8);
  }, [orders]);

  return (
    <div className={`animate-[fadeIn_0.35s_ease-out] ${hideTopControls ? 'px-3 sm:px-0 space-y-4 sm:space-y-6 pb-24' : 'space-y-6 pb-32 lg:space-y-8'} transition-opacity duration-500 ${loading ? 'opacity-60 pointer-events-none' : 'opacity-100'}`}>
      
      {!hideTopControls && (
      <>
      {/* ── Period Selector & Date Controls (Matching User Reference) ── */}
      <div className={`${card} p-4 sm:p-5 relative overflow-hidden space-y-3.5`}>
        <div className="absolute -right-16 -top-16 w-56 h-56 bg-emerald-500/5 dark:bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Row: Refresh Button + Title + Status */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-0.5">
          <div className="flex items-center justify-between sm:justify-start gap-3 w-full sm:w-auto">
            <button
              onClick={handleRefresh}
              disabled={loading}
              title="ກົດເພື່ອໂຫຼດຂໍ້ມູນໃໝ່"
              className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition active:scale-95 text-slate-800 dark:text-slate-100 font-bold text-[13px]"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className={`w-4 h-4 text-emerald-500 ${loading ? 'animate-spin' : ''}`}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
              <span>ຣີເຟຣຊ</span>
            </button>

            <div className="flex items-center gap-2 sm:hidden">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="text-[11.5px] font-medium text-slate-400 dark:text-slate-400">
                ອັບເດດ: {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="text-[12px] font-medium text-slate-400 dark:text-slate-400">
                ອັບເດດ: {String(now.getHours()).padStart(2, '0')}:{String(now.getMinutes()).padStart(2, '0')}
              </span>
            </div>
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
                </svg>
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white leading-tight">
                  ແດຊບອດພາບລວມ
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {shopName}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Segmented Period Tabs (ມື້ນີ້, ອາທິດນີ້, ເດືອນນີ້, ທັງໝົດ, ກຳນົດເອງ) */}
        <div className="bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-2xl grid grid-cols-5 gap-0.5 sm:gap-1 shadow-inner">
          {[
            {
              id: 'today' as PeriodType,
              label: 'ມື້ນີ້',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
                </svg>
              ),
            },
            {
              id: 'week' as PeriodType,
              label: 'ອາທິດນີ້',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                </svg>
              ),
            },
            {
              id: 'month' as PeriodType,
              label: 'ເດືອນນີ້',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5M9 12h6m-6 3.75h6" />
                </svg>
              ),
            },
            {
              id: 'all' as PeriodType,
              label: 'ທັງໝົດ',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                </svg>
              ),
            },
            {
              id: 'custom' as PeriodType,
              label: 'ກຳນົດເອງ',
              icon: (
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5M10.5 12l2.25 2.25 4.5-4.5" />
                </svg>
              ),
            },
          ].map(tab => {
            const isActive = periodType === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setPeriodType(tab.id);
                  setDateOffset(0);
                }}
                className={`min-w-0 py-1.5 sm:py-2 px-0.5 sm:px-2 rounded-xl font-bold text-[10.5px] sm:text-[13px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span className={`shrink-0 ${isActive ? 'text-emerald-500' : 'text-slate-400 dark:text-slate-500'}`}>
                  {tab.icon}
                </span>
                <span className="whitespace-nowrap leading-tight text-center truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Navigation Bar: [<] [Label with Range] [>] */}
        <div className="bg-white dark:bg-slate-800/90 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 p-1.5 flex items-center justify-between gap-2 shadow-xs">
          {/* Prev Button */}
          <button
            onClick={() => setDateOffset(o => o - 1)}
            disabled={periodType === 'all' || periodType === 'custom'}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0"
            title="ຍ້ອນກັບ"
          >
            <ChevronLeftIcon className="w-4 h-4 stroke-[2.5]" />
          </button>

          {/* Center Display with Icon */}
          <div className="flex-1 flex items-center justify-center gap-2 py-1 px-2 text-center min-w-0">
            <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-emerald-500 shrink-0">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
            </svg>
            <span className="text-[13.5px] sm:text-[15px] font-black text-slate-900 dark:text-white truncate">
              {periodRange.label}
            </span>
          </div>

          {/* Next Button */}
          <button
            onClick={() => setDateOffset(o => o + 1)}
            disabled={periodType === 'all' || periodType === 'custom'}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0"
            title="ຖັດໄປ"
          >
            <ChevronRightIcon className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>

        {/* Custom Date Pickers (Shown only when 'ກຳນົດເອງ' is active) */}
        {periodType === 'custom' && (
          <div className="flex items-center gap-2 pt-1 px-0.5">
            <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 shrink-0">ເລີ່ມ:</span>
              <input 
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="bg-transparent text-[12.5px] sm:text-[13px] font-bold text-slate-800 dark:text-white outline-none w-full cursor-pointer"
              />
            </div>
            <span className="text-slate-400 text-xs font-bold shrink-0">ຫາ</span>
            <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-xs">
              <span className="text-[11px] font-bold text-slate-400 shrink-0">ສິ້ນສຸດ:</span>
              <input 
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="bg-transparent text-[12.5px] sm:text-[13px] font-bold text-slate-800 dark:text-white outline-none w-full cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Summary Stat Cards (4-Card Unified Grid: Sales, Total Company Cost, Expected Profit, Net Profit) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
        
        {/* 1. Total Sales */}
        <div className="col-span-1 relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-800/90 border border-violet-100/90 dark:border-violet-500/20 shadow-xs hover:shadow-md transition-all duration-300 p-3.5 sm:p-5 flex flex-col justify-between group">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-violet-500 via-purple-500 to-indigo-500" />
          <div className="absolute -right-6 -top-6 w-24 h-24 bg-violet-500/10 dark:bg-violet-500/15 rounded-full blur-2xl pointer-events-none" />

          {/* Top header */}
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="text-[11px] sm:text-[13px] font-bold text-slate-500 dark:text-slate-400">
                  ຍອດຂາຍລວມ
                </span>
              </div>
              <p className="text-[10.5px] text-slate-400 hidden sm:block">ລາຍຮັບທັງໝົດໃນຊ່ວງເວລານີ້</p>
            </div>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-violet-500/25 shrink-0 group-hover:scale-105 transition-transform">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="w-4 h-4 sm:w-5 sm:h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z" />
              </svg>
            </div>
          </div>

          {/* Amount */}
          <div className="my-2">
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md bg-violet-50 dark:bg-violet-500/20 text-violet-600 dark:text-violet-300">₭</span>
              <span className="text-[16px] sm:text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white truncate">
                {formatNumber(stats.revenue)}
              </span>
            </div>
          </div>

          {/* Bottom Breakdown Bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-bold text-violet-600 dark:text-violet-400 text-[10px] sm:text-[11px]">
                ລາຍຮັບຫຼັກ 100%
              </span>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold truncate">
                ທຶນ {stats.costPct.toFixed(0)}% • ກຳໄລ {stats.expectedPct.toFixed(0)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700/60 rounded-full overflow-hidden flex">
              <div 
                title={`ຕົ້ນທຶນລວມ ${stats.costPct.toFixed(1)}%`}
                style={{ width: `${Math.min(stats.costPct, 100)}%` }} 
                className="bg-cyan-500 h-full transition-all duration-500" 
              />
              <div 
                title={`ກຳໄລຄາດໝາຍ ${stats.expectedPct.toFixed(1)}%`}
                style={{ width: `${Math.max(0, 100 - stats.costPct)}%` }} 
                className="bg-blue-500 h-full transition-all duration-500" 
              />
            </div>
          </div>
        </div>

        {/* 2. Unified Total Company Cost (Order Cost + Stock Cost + Shipping + All Expenses) */}
        <div className="col-span-1 relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-800/90 border border-cyan-100/90 dark:border-cyan-500/20 shadow-xs hover:shadow-md transition-all duration-300 p-3.5 sm:p-5 flex flex-col justify-between group">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-cyan-400 to-sky-500" />
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-cyan-400/10 rounded-full blur-2xl pointer-events-none" />

          {/* Top header */}
          <div className="flex items-start justify-between gap-1.5">
            <div>
              <p className="text-[11px] sm:text-[13px] font-bold text-slate-500 dark:text-slate-400">
                ຕົ້ນທຶນລວມ
              </p>
              <p className="text-[10px] text-slate-400 hidden sm:block">ສິນຄ້າ + ສະຕັອກ + ລາຍຈ່າຍອື່ນໆ</p>
            </div>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-sky-600 text-white flex items-center justify-center shadow-sm shadow-cyan-500/25 shrink-0 group-hover:scale-105 transition-transform">
              <TruckIcon className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>

          {/* Amount */}
          <div className="my-2">
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-300">₭</span>
              <span className="text-[16px] sm:text-2xl font-black tabular-nums tracking-tight text-slate-900 dark:text-white truncate">
                {formatNumber(stats.cost)}
              </span>
            </div>
          </div>

          {/* Bottom Breakdown Bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50">
            <div className="flex items-center justify-between text-[10px] mb-1 gap-1">
              <span className="font-semibold text-slate-400 truncate">
                ອໍເດີ {formatNumber(stats.orderAndShippingCost)} · ສາງ {formatNumber(stats.stockCost)} · ຈ່າຍ {formatNumber(stats.expenses)}
              </span>
              <span className="font-black text-cyan-700 dark:text-cyan-300 px-1.5 py-0.5 rounded-md bg-cyan-50 dark:bg-cyan-500/15 text-[10px] shrink-0">
                {stats.costPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700/60 rounded-full overflow-hidden">
              <div 
                style={{ width: `${Math.min(stats.costPct, 100)}%` }} 
                className="bg-gradient-to-r from-cyan-400 to-sky-500 h-full rounded-full transition-all duration-500" 
              />
            </div>
          </div>
        </div>

        {/* 4. Expected Profit */}
        <div className="col-span-1 relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-800/90 border border-blue-100/90 dark:border-blue-500/20 shadow-xs hover:shadow-md transition-all duration-300 p-3.5 sm:p-5 flex flex-col justify-between group">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-blue-500 to-indigo-600" />
          <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />

          {/* Top header */}
          <div className="flex items-start justify-between gap-1.5">
            <div>
              <div className="flex items-center gap-1 mb-0.5">
                <span className="text-[11px] sm:text-[13px] font-bold text-slate-500 dark:text-slate-400">
                  ກຳໄລຄາດໝາຍ
                </span>
                <span className="w-3.5 h-3.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-500 dark:text-blue-400 text-[9px] font-black flex items-center justify-center" title="ຍອດຂາຍ - ຕົ້ນທຶນ - ຄ່າໃຊ້ຈ່າຍ (ທຸກອໍເດີ)">i</span>
              </div>
              <p className="text-[10.5px] text-slate-400 hidden sm:block">ຕາມມູນຄ່າອໍເດີ</p>
            </div>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/25 shrink-0 group-hover:scale-105 transition-transform">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="w-4 h-4 sm:w-5 sm:h-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
              </svg>
            </div>
          </div>

          {/* Amount */}
          <div className="my-2">
            <div className="flex items-baseline gap-1">
              <span className="text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-blue-600 dark:text-blue-300">₭</span>
              <span className="text-[16px] sm:text-2xl font-black tabular-nums tracking-tight text-blue-600 dark:text-blue-400 truncate">
                {formatNumber(stats.expectedProfit)}
              </span>
            </div>
          </div>

          {/* Bottom Breakdown Bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-bold text-slate-400 text-[10px] sm:text-[11px]">ອັດຕາກຳໄລ</span>
              <span className="font-black text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/15 text-[10.5px]">
                {stats.expectedPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700/60 rounded-full overflow-hidden">
              <div 
                style={{ width: `${Math.max(0, Math.min(stats.expectedPct, 100))}%` }} 
                className="bg-gradient-to-r from-blue-500 to-indigo-600 h-full rounded-full transition-all duration-500" 
              />
            </div>
          </div>
        </div>

        {/* 5. Net Profit (Dynamic Theme based on positive/negative) */}
        <div className={`col-span-1 relative overflow-hidden rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-800/90 border ${
          stats.netProfit >= 0 ? 'border-emerald-100/90 dark:border-emerald-500/20' : 'border-rose-100/90 dark:border-rose-500/20'
        } shadow-xs hover:shadow-md transition-all duration-300 p-3.5 sm:p-5 flex flex-col justify-between group`}>
          <div className={`absolute top-0 inset-x-0 h-1 ${
            stats.netProfit >= 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-500' : 'bg-gradient-to-r from-rose-400 to-red-500'
          }`} />
          <div className={`absolute -right-6 -bottom-6 w-20 h-20 rounded-full blur-2xl pointer-events-none ${
            stats.netProfit >= 0 ? 'bg-emerald-400/10' : 'bg-rose-400/10'
          }`} />

          {/* Top header */}
          <div className="flex items-start justify-between gap-1.5">
            <div>
              <div className="flex items-center gap-1 mb-0.5">
                <span className="text-[11px] sm:text-[13px] font-bold text-slate-500 dark:text-slate-400">
                  ກຳໄລຕົວຈິງສຸດທິ
                </span>
                <span className={`w-3.5 h-3.5 rounded-full text-[9px] font-black flex items-center justify-center ${
                  stats.netProfit >= 0 ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500 dark:text-emerald-400' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-500 dark:text-rose-400'
                }`} title="ເງິນເຂົ້າກະເປົາແທ້ (ຈ່າຍແລ້ວ/ມັດຈຳ) - ຄ່າໃຊ້ຈ່າຍ">i</span>
              </div>
              <p className="text-[10.5px] text-slate-400 hidden sm:block">ເງິນສົດເຂົ້າແທ້</p>
            </div>
            <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-white flex items-center justify-center shadow-sm shrink-0 group-hover:scale-105 transition-transform ${
              stats.netProfit >= 0 
                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/25' 
                : 'bg-gradient-to-br from-rose-500 to-red-600 shadow-rose-500/25'
            }`}>
              {stats.netProfit >= 0 ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="w-4 h-4 sm:w-5 sm:h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} className="w-4 h-4 sm:w-5 sm:h-5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                </svg>
              )}
            </div>
          </div>

          {/* Amount */}
          <div className="my-2">
            <div className="flex items-baseline gap-1">
              <span className={`text-[10px] sm:text-xs font-black px-1.5 py-0.5 rounded-md ${
                stats.netProfit >= 0 ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300'
              }`}>₭</span>
              <span className={`text-[16px] sm:text-2xl font-black tabular-nums tracking-tight truncate ${
                stats.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}>
                {formatNumber(stats.netProfit)}
              </span>
            </div>
          </div>

          {/* Bottom Breakdown Bar */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-700/50">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-bold text-slate-400 text-[10px] sm:text-[11px]">ເງິນສົດຈິງ</span>
              <span className={`font-black px-1.5 py-0.5 rounded-md text-[10.5px] ${
                stats.netProfit >= 0 
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15' 
                  : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15'
              }`}>
                {stats.netProfit >= 0 ? '+' : ''}{stats.netPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-700/60 rounded-full overflow-hidden">
              <div 
                style={{ width: `${Math.max(0, Math.min(Math.abs(stats.netPct), 100))}%` }} 
                className={`h-full rounded-full transition-all duration-500 ${
                  stats.netProfit >= 0 ? 'bg-gradient-to-r from-emerald-400 to-teal-500' : 'bg-gradient-to-r from-rose-400 to-red-500'
                }`} 
              />
            </div>
          </div>
        </div>
      </div>
      </>
      )}

      {/* Order status widget */}
      <div className={`${card} ${pad}`}>
        <div className="flex items-center justify-between mb-5">
          <div className={sectionTitle}>
            <span className={`${chip} bg-slate-100 text-slate-500`}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth={2}
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25"
                />
              </svg>
            </span>
            ສະຖານະອໍເດີ
          </div>
          <button
            type="button"
            onClick={() => onViewAll?.('all')}
            className="text-xs font-black bg-slate-100 hover:bg-violet-50 dark:bg-white/10 dark:hover:bg-white/15 text-slate-600 dark:text-slate-300 px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer active:scale-95"
          >
            ອໍເດີທັງໝົດ:{' '}
            <span className="text-violet-600 dark:text-violet-400 ml-1">{statusCounts.total}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
          {STATUS_META.map((s) => {
            const targetFilter = s.value === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' ? 'ສົ່ງເຄື່ອງແລ້ວ' : s.value;
            return (
              <button
                key={s.value}
                type="button"
                onClick={() => onViewAll?.(targetFilter)}
                className="bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/8 rounded-xl p-3.5 flex flex-col items-center text-center hover:border-violet-300 hover:bg-white dark:hover:bg-white/10 dark:hover:border-white/20 hover:shadow-sm active:scale-95 transition-all cursor-pointer group"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center mb-2 transition-transform group-hover:scale-105 ${s.chip}`}
                >
                  <StatusIcon icon={s.icon} className="w-5 h-5" />
                </div>
                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 leading-tight">
                  {s.label}
                </p>
                <p className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                  {statusCounts.counts[s.value] || 0}
                </p>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onViewAll?.(CANCELLED_STATUS)}
            className="bg-rose-50/60 dark:bg-rose-500/10 border border-rose-100 dark:border-rose-500/20 rounded-xl p-3.5 flex flex-col items-center text-center hover:border-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/15 hover:shadow-sm active:scale-95 transition-all cursor-pointer group"
          >
            <div className="w-9 h-9 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center mb-2 transition-transform group-hover:scale-105">
              <XCircleIcon className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold text-rose-500 leading-tight">ຍົກເລີກອໍເດີ</p>
            <p className="text-xl font-extrabold tabular-nums text-rose-600 mt-1">
              {statusCounts.cancelled}
            </p>
          </button>
        </div>
      </div>



      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
        <div className={`${card} ${pad} lg:col-span-2`}>
          <div className={`${sectionTitle} mb-5`}>
            <span className={`${chip} bg-blue-50 text-blue-600`}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth={2}
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
                />
              </svg>
            </span>
            ກຣາບສະຫຼຸບຍອດຂາຍ ແລະ ກຳໄລ
          </div>
          <div className="h-[300px] sm:h-[340px]">
            {chartData.labels.length === 0 ? (
              <EmptyChart text="ຍັງບໍ່ມີຂໍ້ມູນໃນຊ່ວງນີ້" />
            ) : (
              <Suspense fallback={<ChartFallback />}>
                <LineChartComponent
                  data={{
                    labels: chartData.labels,
                    datasets: [
                      {
                        label: 'ຍອດຂາຍ',
                        data: chartData.sales,
                        borderColor: '#2563eb',
                        backgroundColor: (context: any) => {
                          const chart = context.chart;
                          const { ctx, chartArea } = chart;
                          if (!chartArea) return 'rgba(37, 99, 235, 0.12)';
                          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                          gradient.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
                          gradient.addColorStop(1, 'rgba(37, 99, 235, 0.0)');
                          return gradient;
                        },
                        borderWidth: 2.4,
                        tension: 0.38,
                        cubicInterpolationMode: 'monotone' as const,
                        fill: true,
                        pointRadius: 0,
                        pointHitRadius: 16,
                        pointBackgroundColor: '#2563eb',
                        pointHoverRadius: 5,
                        pointHoverBackgroundColor: '#ffffff',
                        pointHoverBorderColor: '#2563eb',
                        pointHoverBorderWidth: 2.5,
                      },
                      {
                        label: 'ກຳໄລ',
                        data: chartData.profit,
                        borderColor: '#10b981',
                        backgroundColor: (context: any) => {
                          const chart = context.chart;
                          const { ctx, chartArea } = chart;
                          if (!chartArea) return 'rgba(16, 185, 129, 0.12)';
                          const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
                          gradient.addColorStop(0, 'rgba(16, 185, 129, 0.20)');
                          gradient.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
                          return gradient;
                        },
                        borderWidth: 2.4,
                        tension: 0.38,
                        cubicInterpolationMode: 'monotone' as const,
                        fill: true,
                        pointRadius: 0,
                        pointHitRadius: 16,
                        pointBackgroundColor: '#10b981',
                        pointHoverRadius: 5,
                        pointHoverBackgroundColor: '#ffffff',
                        pointHoverBorderColor: '#10b981',
                        pointHoverBorderWidth: 2.5,
                      },
                      {
                        label: 'ຕົ້ນທຶນ',
                        data: chartData.cost,
                        borderColor: '#f43f5e',
                        backgroundColor: '#f43f5e',
                        borderWidth: 1.8,
                        borderDash: [4, 4],
                        tension: 0.38,
                        cubicInterpolationMode: 'monotone' as const,
                        fill: false,
                        pointRadius: 0,
                        pointHitRadius: 16,
                        pointHoverRadius: 4.5,
                        pointHoverBackgroundColor: '#ffffff',
                        pointHoverBorderColor: '#f43f5e',
                        pointHoverBorderWidth: 2,
                      },
                    ],
                  }}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                      legend: {
                        position: 'top' as const,
                        labels: {
                          color: '#64748b',
                          usePointStyle: true,
                          pointStyle: 'circle',
                          boxWidth: 7,
                          boxHeight: 7,
                          padding: 16,
                          font: { weight: 'bold' as const, size: 11.5, family: "'Noto Sans Lao', sans-serif" },
                        },
                      },
                      tooltip: {
                        backgroundColor: 'rgba(15, 23, 42, 0.94)',
                        titleColor: '#f8fafc',
                        bodyColor: '#e2e8f0',
                        cornerRadius: 12,
                        padding: 12,
                        displayColors: true,
                        boxPadding: 5,
                        titleFont: { size: 12, weight: 'bold' as const, family: "'Noto Sans Lao', sans-serif" },
                        bodyFont: { size: 12, weight: 'bold' as const, family: "'Noto Sans Lao', sans-serif" },
                        callbacks: {
                          label: (c: any) =>
                            ` ${c.dataset.label}: ${Number(c.parsed.y).toLocaleString()} ₭`,
                        },
                      },
                    },
                    scales: {
                      x: {
                        border: { display: false },
                        ticks: {
                          color: '#94a3b8',
                          font: { size: 10.5 },
                          maxRotation: 0,
                          autoSkip: true,
                          maxTicksLimit: 7,
                        },
                        grid: { display: false },
                      },
                      y: {
                        border: { display: false },
                        ticks: {
                          color: '#94a3b8',
                          font: { size: 10.5 },
                          maxTicksLimit: 6,
                          callback: (v: number | string) => {
                            const n = Number(v);
                            const abs = Math.abs(n);
                            if (abs >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
                            if (abs >= 1000) return `${(n / 1000).toFixed(0)}k`;
                            return String(n);
                          },
                        },
                        grid: { color: 'rgba(148, 163, 184, 0.16)' },
                        beginAtZero: true,
                      },
                    },
                  }}
                />
              </Suspense>
            )}
          </div>
        </div>

        <div className={`${card} ${pad}`}>
          <div className={`${sectionTitle} mb-5`}>
            <span className={`${chip} bg-amber-50 text-amber-600`}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                strokeWidth={2}
                stroke="currentColor"
                className="w-5 h-5"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H11.25m4.007 0a2.25 2.25 0 00-4.007 0M7.5 14.25v-2.625a3.375 3.375 0 013.375-3.375h2.25a3.375 3.375 0 013.375 3.375v2.625"
                />
              </svg>
            </span>
            ສິນຄ້າຂາຍດີ (Top 10)
          </div>
          {topProducts.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center">
              <EmptyChart text="ຍັງບໍ່ມີການຂາຍໃນຊ່ວງນີ້" />
            </div>
          ) : (() => {
            const TOP_COLORS = [
              '#8b5cf6',
              '#3b82f6',
              '#0ea5e9',
              '#14b8a6',
              '#10b981',
              '#84cc16',
              '#eab308',
              '#f97316',
              '#ef4444',
              '#d946ef',
            ];
            const totalTopQty = topProducts.reduce((sum, p) => sum + p.qty, 0);
            const maxTopQty = Math.max(...topProducts.map((p) => p.qty), 1);
            return (
              <div className="flex flex-col items-center gap-4">
                {/* Perfectly Centered Doughnut Chart (No Clipped Canvas Legend) */}
                <div className="relative w-[190px] h-[190px] sm:w-[210px] sm:h-[210px] shrink-0">
                  <Suspense fallback={<ChartFallback />}>
                    <DoughnutChartComponent
                      data={{
                        labels: topProducts.map((p) => p.name),
                        datasets: [
                          {
                            data: topProducts.map((p) => p.qty),
                            backgroundColor: TOP_COLORS.slice(0, topProducts.length),
                            borderWidth: 2,
                            borderColor: 'rgba(255, 255, 255, 0.9)',
                            borderRadius: 4,
                            hoverOffset: 6,
                          },
                        ],
                      }}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        cutout: '72%',
                        layout: { padding: 6 },
                        plugins: {
                          legend: { display: false },
                          tooltip: {
                            backgroundColor: 'rgba(15, 23, 42, 0.94)',
                            cornerRadius: 10,
                            padding: 10,
                            titleFont: { size: 12, family: "'Noto Sans Lao', sans-serif" },
                            bodyFont: { size: 12, family: "'Noto Sans Lao', sans-serif", weight: 'bold' as const },
                            callbacks: {
                              label: function(context) {
                                return ` ${context.label}: ${context.raw} ຊິ້ນ`;
                              }
                            }
                          },
                        }
                      }}
                    />
                  </Suspense>
                  {/* Dead-Center Total inside Doughnut */}
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[11px] font-bold text-slate-400 tracking-wider">ລວມ</span>
                    <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums leading-tight">
                      {totalTopQty.toLocaleString()}
                    </span>
                    <span className="text-[10.5px] font-bold text-slate-400">ຊິ້ນ</span>
                  </div>
                </div>

                {/* Clean Custom Ranked Legend (Zero Overflow, Shows All 10 Items) */}
                <div className="w-full space-y-2 pt-1">
                  {topProducts.map((p, idx) => {
                    const color = TOP_COLORS[idx % TOP_COLORS.length];
                    const pct = totalTopQty > 0 ? Math.round((p.qty / totalTopQty) * 100) : 0;
                    const barWidth = Math.max(6, Math.round((p.qty / maxTopQty) * 100));
                    return (
                      <div key={`${p.name}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: color }}
                            />
                            <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                              {idx + 1}.
                            </span>
                            <span className="font-bold text-slate-700 dark:text-slate-200 truncate">
                              {p.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {p.qty} ຊິ້ນ
                            </span>
                            <span className="text-[10.5px] font-bold text-slate-400 w-8 text-right">
                              {pct}%
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${barWidth}%`, backgroundColor: color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

    </div>
  );
}


function EmptyChart({ text }: { text: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-slate-300 dark:text-slate-600 gap-2">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth={1.5}
        stroke="currentColor"
        className="w-10 h-10"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
        />
      </svg>
      <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">{text}</p>
    </div>
  );
}
