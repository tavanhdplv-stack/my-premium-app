'use client';

import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders, fetchAllTransactions, fetchAllWallets, fetchStockRows, invalidateOrderFetchCache } from '@/app/lib/orderFetch';
import { copyToClipboard } from '@/app/lib/clipboard';
import { useTheme } from '@/app/components/ThemeProvider';
import { filterOrdersForCurrentShop, filterWalletsForCurrentShop, filterTransactionsForCurrentShop, filterAgentsForCurrentShop, filterStocksForCurrentShop, getCurrentShopSlug } from '@/app/lib/shopFilter';
import { fetchAgentPayouts, parseAgentRow } from '@/app/lib/agentUtils';
import {
  computeAllCompanyWalletsBalance,
  computeOrderNumbers,
  computePeriodCompanyFinancials,
  computeStockItemNumbers,
  isCompanyOperatingExpenseTx,
  isForfeitedDepositIncomeTx,
  parseFlexibleDateToMs,
} from '@/app/lib/companyFinance';
import Swal from 'sweetalert2';
import { BaseModal } from './BaseModal';
import { useBackButton } from '@/app/lib/backStack';
import {
  Copy,
  Check,
  History,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  PieChart,
  ShoppingBag,
  Package,
  Truck,
  Receipt,
  Search,
  Calendar,
  X,
  QrCode,
  Sun, Moon, Settings, Bell, Store, UserRound, BadgeCheck, CreditCard,
} from 'lucide-react';
import { ServiceCard, ServiceGrid } from './ServiceCard';
import { HomeLandscape } from './HomeLandscape';
import { ServiceIcon, type ServiceIconName } from './ServiceIcon';

const OtherServicesSection = dynamic(() => import('@/app/components/OtherServicesSection'), {
  ssr: false,
});
import styles from './Home.module.css';
const OrderQrScannerModal = dynamic(
  () => import('@/app/components/OrderQrScannerModal').then((m) => m.OrderQrScannerModal),
  { ssr: false }
);
import type { StaffPermissions, UserAccount } from '@/app/lib/authUtils';
import { OWNER_FULL_PERMISSIONS } from '@/app/lib/staffUtils';
import { CLOSED_ORDER_STATUSES } from '@/app/lib/orderLinkUtils';
import { parseDepositClaim } from '@/app/lib/depositClaimUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';

interface HomeProps {
  currentUser?: UserAccount | null;
  onNavigate: (tab: string, search?: string, statusFilter?: string) => void;
  orderCount?: number;
  pendingNotify?: number;
  pendingOrder?: number;
  sentCount?: number;
  readyToShipCount?: number;
  canAccessChat?: boolean;
  unreadChatCount?: number;
  fbChatError?: boolean;
  chatComingSoon?: boolean;
  permissions?: StaffPermissions;
  isStaff?: boolean;
  staffName?: string;
  financeOnly?: boolean;
  isActive?: boolean;
}

const BANNERS = [
  {
    id: 1,
    bg: 'from-[#1e394e] to-[#416c7c]',
    badge: 'Premium',
    title: 'ລະບົບຈັດການ\nອໍເດີ Premium',
    sub: 'ຕິດຕາມ · ຈັດການ · ຂາຍດີ',
    icon: 'orders',
  },
  {
    id: 2,
    bg: 'from-[#184239] to-[#45877b]',
    badge: 'ສາງ',
    title: 'ກວດສາງສິນຄ້າ\nລ່າສຸດທຸກວັນ',
    sub: 'ສາງສິນຄ້າ · ຕ້ນທຶນ · ກຳໄລ',
    icon: 'stock',
  },
  {
    id: 3,
    bg: 'from-[#49365b] to-[#886685]',
    badge: 'ກະເປົາ',
    title: 'ເບິ່ງລາຍຮັບ-ລາຍຈ່າຍ\nໄດ້ທຸກເວລາ',
    sub: 'ກະເປົາເງິນ · ຍອດຄົງເຫຼືອ',
    icon: 'wallet',
  },
] satisfies Array<{ id: number; bg: string; badge: string; title: string; sub: string; icon: ServiceIconName }>;

function fmtNum(n: number) {
  return Math.round(n || 0).toLocaleString('en-US');
}

const LAO_DAYS = ['ວັນອາທິດ', 'ວັນຈັນ', 'ວັນອັງຄານ', 'ວັນພຸດ', 'ວັນພະຫັດ', 'ວັນສຸກ', 'ວັນເສົາ'];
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

function isPrimaryAdminPhoneDigits(raw?: string | null): boolean {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits === '2055796816' || digits === '02055796816' || digits === '8562055796816';
}

export default function OrderHome({ currentUser, onNavigate, orderCount = 0, pendingNotify = 0, pendingOrder = 0, sentCount = 0, readyToShipCount = 0, canAccessChat = true, unreadChatCount = 0, fbChatError = false, chatComingSoon = false, permissions, isStaff = false, staffName, financeOnly = false, isActive = true }: HomeProps) {
  const perms = permissions || OWNER_FULL_PERMISSIONS;
  const showChatCard = canAccessChat && !isStaff;
  const totalBellCount = pendingNotify + pendingOrder + sentCount + readyToShipCount + (showChatCard ? unreadChatCount : 0);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [shopName, setShopName] = useState('PreOrder');
  // Instant 0ms load from localStorage cache
  const [cachedStats] = useState<any>(() => {
    if (typeof window !== 'undefined') {
      try {
        const curShop = (getCurrentShopSlug() || 'namfon').toLowerCase();
        const raw = localStorage.getItem(`preorder_cached_stats_${curShop}`);
        if (raw) return JSON.parse(raw);
      } catch (_) {}
    }
    return null;
  });

  const [todayOrders, setTodayOrders] = useState<number>(() => cachedStats?.todayOrders ?? 0);
  const [todayRevenue, setTodayRevenue] = useState<number>(() => cachedStats?.todayRevenue ?? 0);
  const [todayProfit, setTodayProfit] = useState<number>(() => cachedStats?.todayProfit ?? 0);
  const [todayActualCashIn, setTodayActualCashIn] = useState<number>(() => cachedStats?.todayActualCashIn ?? 0);
  const [todayNetProfit, setTodayNetProfit] = useState<number>(() => cachedStats?.todayNetProfit ?? 0);
  const [todayDeposit, setTodayDeposit] = useState<number>(() => cachedStats?.todayDeposit ?? 0);
  const [todayCost, setTodayCost] = useState<number>(() => cachedStats?.todayCost ?? 0);
  const [costBreakdown, setCostBreakdown] = useState<{
    orderProductCost: number;
    unsoldStockCost: number;
    orderShippingCost: number;
    otherExpenses: number;
  }>(() => cachedStats?.costBreakdown ?? {
    orderProductCost: 0,
    unsoldStockCost: 0,
    orderShippingCost: 0,
    otherExpenses: 0,
  });
  const [metricHistory, setMetricHistory] = useState<{
    id: string;
    kind: 'order' | 'stock' | 'expense';
    title: string;
    subtitle: string;
    dateLabel: string;
    ym: string;
    ts: number;
    sales: number;
    actualCashIn: number;
    unpaidCod: number;
    productCost: number;
    shippingCost: number;
    orderExtraExpense: number;
    stockCost: number;
    generalExpense: number;
    cost: number;
    profit: number;
    deposit: number;
    status?: string;
    isPendingOrder?: boolean;
  }[]>([]);
  const [activeMetricModal, setActiveMetricModal] = useState<'sales' | 'profit' | 'deposit' | 'cost' | 'pendingDeposit' | null>(null);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState('');
  const deferredCategorySearch = useDeferredValue(categorySearch);
  const [categoryMonth, setCategoryMonth] = useState('all');
  const [categoryVisibleCount, setCategoryVisibleCount] = useState(60);
  const [copiedMetric, setCopiedMetric] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number>(() => cachedStats?.walletBalance ?? 0);
  const [pendingDeposit, setPendingDeposit] = useState<number>(() => cachedStats?.pendingDeposit ?? 0);
  const [readyToShipTotal, setReadyToShipTotal] = useState<number>(() =>
    typeof cachedStats?.readyToShipTotal === 'number'
      ? cachedStats.readyToShipTotal
      : 0
  );
  const [pendingSlipCount, setPendingSlipCount] = useState<number>(0);
  const [pendingSlipTotal, setPendingSlipTotal] = useState<number>(0);
  const [hasLoadedOrders, setHasLoadedOrders] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [globalBanners, setGlobalBanners] = useState<string[]>([]);
  const [showBanners, setShowBanners] = useState(false);
  const [showOtherServices, setShowOtherServices] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const curShop = (getCurrentShopSlug() || 'namfon').toLowerCase();
      return localStorage.getItem(`showOtherServices_${curShop}`) !== 'false';
    }
    return true;
  });
  const [loading, setLoading] = useState(!cachedStats);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const autoPlayRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const { theme, toggleTheme } = useTheme();

  // Period filter states (Day / Week / Month / All / Custom)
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
  const [refreshKey, setRefreshKey] = useState<number>(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('orderList_periodType', periodType);
    }
  }, [periodType]);

  const periodRange = useMemo(() => {
    return computePeriodRange(periodType, dateOffset, customStartDate, customEndDate);
  }, [periodType, dateOffset, customStartDate, customEndDate]);

  const [shopLogo, setShopLogo] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [copiedShopPhone, setCopiedShopPhone] = useState(false);
  const [stockCount, setStockCount] = useState<number>(0);
  const [agentQuickStats, setAgentQuickStats] = useState<{ total: number; pendingTasks: number }>({
    total: 0,
    pendingTasks: 0,
  });

  // Load agent quick stats (active count + pending approvals & payout requests)
  useEffect(() => {
    if (financeOnly) return;
    let active = true;
    const loadAgentQuick = async () => {
      try {
        const [{ data: agRows }, payouts] = await Promise.all([
          supabase.from('agents').select('id, notes, shop_id, level, agent_name, phone'),
          fetchAgentPayouts(),
        ]);
        if (!active) return;
        const filtered = filterAgentsForCurrentShop(agRows || []).map((r) => parseAgentRow(r));
        const pendingApprovals = filtered.filter((a) => a.status === 'pending').length;
        const pendingPayouts = payouts.filter((p) => p.status === 'requested').length;
        setAgentQuickStats({
          total: filtered.filter((a) => a.status === 'active').length,
          pendingTasks: pendingApprovals + pendingPayouts,
        });
      } catch {}
    };
    loadAgentQuick();
    return () => { active = false; };
  }, [refreshKey, financeOnly]);

  // Load shop settings & keep synced with authoritative currentUser + live profile updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const curShop = (currentUser?.shopSlug || getCurrentShopSlug() || 'namfon').toLowerCase();
    const isNamfon = curShop === 'namfon' || curShop === '2055796816' || curShop === '02055796816';

    const resolvedName = localStorage.getItem('shopName') || currentUser?.shopName || 'PreOrder';
    setShopName(resolvedName);
    setShopLogo(localStorage.getItem('shopLogo') || '');

    let resolvedPhone = '';
    if (currentUser) {
      const authPhoneRaw = currentUser.isStaff ? (currentUser.ownerPhone || '') : (currentUser.phone || '');
      if (isNamfon) {
        resolvedPhone = '020 5579 6816';
      } else if (authPhoneRaw && !isPrimaryAdminPhoneDigits(authPhoneRaw)) {
        resolvedPhone = formatPhoneWithZero(authPhoneRaw);
      }
    }
    if (!resolvedPhone) {
      try {
        const sess = JSON.parse(localStorage.getItem('admin_phone_session') || 'null');
        const sessPhoneRaw = sess?.isStaff ? (sess?.ownerPhone || '') : (sess?.phone || '');
        if (sessPhoneRaw && (isNamfon || !isPrimaryAdminPhoneDigits(sessPhoneRaw))) {
          resolvedPhone = formatPhoneWithZero(String(sessPhoneRaw));
        }
      } catch {}
    }
    if (!resolvedPhone) {
      const storedPhone = localStorage.getItem('shopPhone') || '';
      if (storedPhone && (isNamfon || !isPrimaryAdminPhoneDigits(storedPhone))) {
        resolvedPhone = formatPhoneWithZero(storedPhone);
      }
    }
    if (resolvedPhone) {
      setShopPhone(resolvedPhone);
      localStorage.setItem('shopPhone', resolvedPhone);
    } else if (!isNamfon) {
      setShopPhone('');
    }
    if (localStorage.getItem('showBanners') === 'true') setShowBanners(true);
    try { const cb = JSON.parse(localStorage.getItem('globalBanners') || '[]'); if (Array.isArray(cb)) setGlobalBanners(cb); } catch {}
  }, [currentUser]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleShopProfileUpdated = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          shopSlug?: string;
          phone?: string;
          shopPhone?: string;
          shopName?: string;
          shopLogo?: string;
        }>
      ).detail;
      if (!detail) return;
      const curShop = (currentUser?.shopSlug || getCurrentShopSlug() || 'namfon').toLowerCase();
      if (detail.shopSlug && detail.shopSlug.toLowerCase() !== curShop) return;
      const isNamfon = curShop === 'namfon' || curShop === '2055796816' || curShop === '02055796816';
      const nextPhoneRaw = detail.shopPhone || detail.phone || '';
      if (nextPhoneRaw) {
        const formatted = formatPhoneWithZero(nextPhoneRaw);
        if (formatted && (isNamfon || !isPrimaryAdminPhoneDigits(formatted))) {
          setShopPhone(formatted);
          localStorage.setItem('shopPhone', formatted);
        }
      }
      if (typeof detail.shopName === 'string' && detail.shopName.trim()) {
        setShopName(detail.shopName.trim());
      }
      if (typeof detail.shopLogo === 'string') {
        setShopLogo(detail.shopLogo);
      }
    };
    window.addEventListener('shop_profile_updated', handleShopProfileUpdated);
    return () => {
      window.removeEventListener('shop_profile_updated', handleShopProfileUpdated);
    };
  }, [currentUser]);

  // Realtime listeners so Home/Dashboard KPIs update live whenever orders, stocks, transactions, or wallets change
  useEffect(() => {
    let localTimer: ReturnType<typeof setTimeout> | null = null;
    const handleLocalOrderUpdate = () => {
      if (localTimer) clearTimeout(localTimer);
      localTimer = setTimeout(() => setRefreshKey((k) => k + 1), 350);
    };
    window.addEventListener('local_order_updated', handleLocalOrderUpdate);
    const channelName = `${financeOnly ? 'dashboard_finance_rt' : 'home_finance_rt'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    try {
      const baseCh = supabase
        .channel(channelName)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => setRefreshKey((k) => k + 1))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, () => setRefreshKey((k) => k + 1));
      ch = financeOnly
        ? baseCh
            .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => setRefreshKey((k) => k + 1))
            .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => setRefreshKey((k) => k + 1))
            .subscribe()
        : baseCh.subscribe();
    } catch {
      ch = null;
    }
    return () => {
      if (localTimer) clearTimeout(localTimer);
      window.removeEventListener('local_order_updated', handleLocalOrderUpdate);
      if (ch) {
        try {
          supabase.removeChannel(ch);
        } catch {}
      }
    };
  }, [financeOnly]);

  useEffect(() => {
    const handleDisplaySettingsUpdate = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          shopSlug?: string;
          showOtherServices?: boolean;
        }>
      ).detail;
      const curShop = (getCurrentShopSlug() || 'namfon').toLowerCase();
      if (detail?.shopSlug && detail.shopSlug.toLowerCase() !== curShop) return;
      if (typeof detail?.showOtherServices === 'boolean') {
        setShowOtherServices(detail.showOtherServices);
      }
    };
    window.addEventListener('shop_display_settings_updated', handleDisplaySettingsUpdate);
    return () => {
      window.removeEventListener('shop_display_settings_updated', handleDisplaySettingsUpdate);
    };
  }, []);

  // Silently refresh when the Dashboard finance panel becomes active
  useEffect(() => {
    if (financeOnly && isActive) {
      setRefreshKey((k) => k + 1);
    }
  }, [financeOnly, isActive]);

  // Sync the unified top period selector with OrderDashboard charts & status analytics below
  useEffect(() => {
    if (!financeOnly || typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('dashboard_period_sync', {
        detail: {
          periodType,
          dateOffset,
          customStartDate,
          customEndDate,
          refreshKey,
        },
      })
    );
  }, [financeOnly, periodType, dateOffset, customStartDate, customEndDate, refreshKey]);

  const lastRefreshKeyRef = useRef(refreshKey);

  // Load stats based on selected period with Instant Caching
  useEffect(() => {
    const isExplicitRefresh = refreshKey !== lastRefreshKeyRef.current;
    lastRefreshKeyRef.current = refreshKey;
    if (isExplicitRefresh) {
      invalidateOrderFetchCache();
    }
    const cacheOpts = isExplicitRefresh ? {} : { cacheTtlMs: 12_000 };

    const loadStats = async () => {
      try {
        // If no cached data, show initial loader. If cached data exists, keep showing it without blanking!
        if (!cachedStats) setLoading(true);

        const curShop = (typeof window !== 'undefined' ? (getCurrentShopSlug() || 'namfon') : 'namfon').toLowerCase();
        const shopSettingKey = curShop === 'namfon' ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${curShop}___`;
        
        // Parallel queries with shared coalescing + short-TTL cache (skip wallets/txns on Home tab)
        const [bannerRes, allOrdersRes, walletsRes, txnsRes, stocksRes, shopNoteRes] = await Promise.all([
          financeOnly
            ? Promise.resolve({ data: null })
            : supabase.from('notes').select('content').eq('title', '___BANNERS___').maybeSingle(),
          fetchAllOrders(cacheOpts),
          financeOnly ? fetchAllWallets(cacheOpts) : Promise.resolve({ data: [] }),
          financeOnly ? fetchAllTransactions(cacheOpts) : Promise.resolve({ data: [] }),
          fetchStockRows(undefined, cacheOpts),
          financeOnly
            ? Promise.resolve({ data: null })
            : supabase.from('notes').select('content').eq('title', shopSettingKey).maybeSingle(),
        ]);

        if (!financeOnly && shopNoteRes.data?.content) {
          try {
            const sObj = JSON.parse(shopNoteRes.data.content);
            if (sObj.shopName) {
              setShopName(sObj.shopName);
              if (typeof window !== 'undefined') localStorage.setItem('shopName', sObj.shopName);
            }
            if (sObj.shopLogo !== undefined) {
              setShopLogo(sObj.shopLogo || '');
              if (typeof window !== 'undefined') localStorage.setItem('shopLogo', sObj.shopLogo || '');
            }
            // Authoritative account phone (from currentUser/session) always takes precedence over stale notes
            const isNamfonCur = curShop === 'namfon' || curShop === '2055796816' || curShop === '02055796816';
            const authOwnerPhoneRaw = currentUser
              ? (currentUser.isStaff ? currentUser.ownerPhone || '' : currentUser.phone || '')
              : '';
            const hasAuthPhone = Boolean(authOwnerPhoneRaw) && (isNamfonCur || !isPrimaryAdminPhoneDigits(authOwnerPhoneRaw));
            if (hasAuthPhone) {
              const formattedAuth = isNamfonCur ? '020 5579 6816' : formatPhoneWithZero(authOwnerPhoneRaw);
              setShopPhone(formattedAuth);
              if (typeof window !== 'undefined') localStorage.setItem('shopPhone', formattedAuth);
            } else {
              const loadedPhoneRaw = String(sObj.shopPhone || sObj.phone || '').trim();
              if (loadedPhoneRaw && (isNamfonCur || !isPrimaryAdminPhoneDigits(loadedPhoneRaw))) {
                const formattedLoaded = formatPhoneWithZero(loadedPhoneRaw);
                setShopPhone(formattedLoaded);
                if (typeof window !== 'undefined') localStorage.setItem('shopPhone', formattedLoaded);
              }
            }
            const nextShowOther = sObj.showOtherServices !== false;
            setShowOtherServices(nextShowOther);
            if (typeof window !== 'undefined') {
              localStorage.setItem(`showOtherServices_${curShop}`, String(nextShowOther));
            }
          } catch {}
        } else if (!financeOnly) {
          setShowOtherServices(true);
        }

        const bannerData = bannerRes.data;
        if (bannerData && bannerData.content) {
          try {
            const loadedBanners = JSON.parse(bannerData.content);
            if (Array.isArray(loadedBanners)) {
              setGlobalBanners(loadedBanners);
              setShowBanners(true);
              if (typeof window !== 'undefined') {
                localStorage.setItem('showBanners', 'true');
                localStorage.setItem('globalBanners', JSON.stringify(loadedBanners));
              }
            } else if (loadedBanners && loadedBanners.urls) {
              setGlobalBanners(loadedBanners.urls);
              const shouldShow = loadedBanners.show !== false;
              setShowBanners(shouldShow);
              if (typeof window !== 'undefined') {
                localStorage.setItem('showBanners', String(shouldShow));
                localStorage.setItem('globalBanners', JSON.stringify(loadedBanners.urls));
              }
            }
          } catch (err) {}
        }

        const allOrders = filterOrdersForCurrentShop(allOrdersRes.data || []);
        const shopStocks = filterStocksForCurrentShop(stocksRes.data || []);
        const shopWallets = filterWalletsForCurrentShop(walletsRes.data || []);
        const validWalletIds = new Set(shopWallets.map((w: any) => w.id));
        const txns = filterTransactionsForCurrentShop(txnsRes.data || [], validWalletIds);

        setStockCount(
          shopStocks.filter((s: any) => (Number(s?.quantity) || 0) > 0 || s?.status === 'Ordering').length
        );

        const nextReadyToShipCount = allOrders.filter((o: any) => {
          if (!o || o.status === 'ຍົກເລີກອໍເດີ') return false;
          return (
            o.status === 'ກຽມສົ່ງເຄື່ອງ' ||
            (Array.isArray(o.items) && o.items.some((it: any) => it?.status === 'ກຽມສົ່ງເຄື່ອງ'))
          );
        }).length;
        setReadyToShipTotal(nextReadyToShipCount);

        let slipOrders = 0;
        let slipAmountSum = 0;
        for (const o of allOrders) {
          if (!o || o.status === 'ຍົກເລີກອໍເດີ') continue;
          const claim = parseDepositClaim(o.notes);
          if (claim) {
            slipOrders += 1;
            slipAmountSum += Number(claim.amount) || 0;
          }
        }
        setPendingSlipCount(slipOrders);
        setPendingSlipTotal(slipAmountSum);
        setHasLoadedOrders(true);

        // Finance summary lives exclusively in Dashboard (financeOnly) — skip heavy KPI math on Home tab
        if (!financeOnly) {
          setLastUpdated(new Date());
          setLoading(false);
          setIsRefreshing(false);
          return;
        }

        // Unified Company Financials for the selected period (Order Cost + Stock Cost + Shipping + All Expenses)
        const periodFin = computePeriodCompanyFinancials({
          orders: allOrders,
          stocks: shopStocks,
          transactions: txns,
          periodRange,
        });

        const nextBreakdown = {
          orderProductCost: periodFin.orderProductCost,
          unsoldStockCost: periodFin.unsoldStockCost,
          orderShippingCost: 0,
          otherExpenses:
            periodFin.orderShippingCost +
            periodFin.orderExtraExpenses +
            periodFin.generalExpenses,
        };

        setTodayOrders(periodFin.orderCount);
        setTodayRevenue(periodFin.revenue);
        setTodayProfit(periodFin.expectedProfit);
        setTodayActualCashIn(periodFin.actualCashIn);
        setTodayNetProfit(periodFin.netProfit);
        setTodayDeposit(periodFin.deposit);
        setTodayCost(periodFin.totalCompanyCost);
        setCostBreakdown(nextBreakdown);

        // Build lightweight history preview list for the selected period (for the detail modal)
        const startMs = periodRange.start.getTime();
        const endMs = periodRange.end.getTime();
        const isAllPeriod = periodRange.isAll;
        const fmtShortDate = (ms: number) => {
          const d = new Date(ms);
          if (Number.isNaN(d.getTime())) return '';
          return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
        };

        const fmtYm = (ms: number) => {
          const d = new Date(ms);
          if (Number.isNaN(d.getTime())) return '';
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        };

        const histRows: {
          id: string;
          kind: 'order' | 'stock' | 'expense';
          title: string;
          subtitle: string;
          dateLabel: string;
          ym: string;
          ts: number;
          sales: number;
          actualCashIn: number;
          unpaidCod: number;
          productCost: number;
          shippingCost: number;
          orderExtraExpense: number;
          stockCost: number;
          generalExpense: number;
          cost: number;
          profit: number;
          deposit: number;
          status?: string;
          isPendingOrder?: boolean;
        }[] = [];

        allOrders.forEach((o: any) => {
          const nums = computeOrderNumbers(o);
          if (nums.isCancelled && nums.totalOrderCost === 0 && nums.cashReceived === 0) return;
          if (!isAllPeriod && (!nums.timestampMs || nums.timestampMs < startMs || nums.timestampMs > endMs)) return;
          const ts = nums.timestampMs || Date.now();
          const itemNames = Array.isArray(o.items)
            ? o.items.map((it: any) => `${it.name || 'ສິນຄ້າ'} x${it.qty || 1}`).join(', ')
            : '';
          histRows.push({
            id: `o-${o.id}`,
            kind: 'order',
            title: o.customer_name || 'ລູກຄ້າທົ່ວໄປ',
            subtitle: itemNames || (o.status || 'ອໍເດີ'),
            dateLabel: fmtShortDate(ts),
            ym: fmtYm(ts),
            ts,
            sales: nums.sales,
            actualCashIn: nums.cashReceived,
            unpaidCod: Math.max(0, nums.sales - nums.cashReceived),
            productCost: nums.productCost,
            shippingCost: nums.shippingCost,
            orderExtraExpense: nums.orderExpenses,
            stockCost: 0,
            generalExpense: 0,
            cost: nums.totalOrderCost,
            profit: nums.profit,
            deposit: nums.deposit,
            status: o.status || '',
            isPendingOrder: !CLOSED_ORDER_STATUSES.has((o.status || '').trim()) && o.status !== 'ສຳເລັດ',
          });
        });

        shopStocks.forEach((s: any) => {
          const sNums = computeStockItemNumbers(s);
          if (sNums.totalCost <= 0) return;
          const ts = sNums.timestampMs || Date.now();
          if (!isAllPeriod && sNums.timestampMs && (ts < startMs || ts > endMs)) return;
          histRows.push({
            id: `st-${s.id}`,
            kind: 'stock',
            title: sNums.itemName || 'ສິນຄ້າສະຕັອກ',
            subtitle: `ຄົງເຫຼືອ ${sNums.quantity} ຊິ້ນ × ${fmtNum(sNums.costPrice)} ₭`,
            dateLabel: fmtShortDate(ts),
            ym: fmtYm(ts),
            ts,
            sales: 0,
            actualCashIn: 0,
            unpaidCod: 0,
            productCost: 0,
            shippingCost: 0,
            orderExtraExpense: 0,
            stockCost: sNums.totalCost,
            generalExpense: 0,
            cost: sNums.totalCost,
            profit: -sNums.totalCost,
            deposit: 0,
          });
        });

        txns.forEach((t: any) => {
          if (isForfeitedDepositIncomeTx(t)) {
            const ts = parseFlexibleDateToMs(t.date || t.created_at) || Date.now();
            if (!isAllPeriod && (ts < startMs || ts > endMs)) return;
            const amt = Math.max(0, Number(t.amount) || 0);
            if (amt <= 0) return;
            const cleanNote = String(t.notes || t.note || 'ມັດຈຳອໍເດີ').replace(/\s*\[SHOP:[^\]]*\]/g, '').trim();
            histRows.push({
              id: `tx-dep-${t.id}`,
              kind: 'order',
              title: cleanNote,
              subtitle: 'ມັດຈຳທີ່ເກັບໄວ້ໃນບັນຊີຈິງ',
              dateLabel: fmtShortDate(ts),
              ym: fmtYm(ts),
              ts,
              sales: amt,
              actualCashIn: amt,
              unpaidCod: 0,
              productCost: 0,
              shippingCost: 0,
              orderExtraExpense: 0,
              stockCost: 0,
              generalExpense: 0,
              cost: 0,
              profit: amt,
              deposit: amt,
              status: 'ລິບມັດຈຳ',
              isPendingOrder: false,
            });
            return;
          }
          if (!isCompanyOperatingExpenseTx(t)) return;
          const ts = parseFlexibleDateToMs(t.date || t.created_at) || Date.now();
          if (!isAllPeriod && (ts < startMs || ts > endMs)) return;
          const amt = Math.max(0, Number(t.amount) || 0);
          const cleanNote = String(t.notes || t.note || 'ລາຍຈ່າຍອື່ນໆ').replace(/\s*\[SHOP:[^\]]*\]/g, '').trim();
          histRows.push({
            id: `tx-${t.id}`,
            kind: 'expense',
            title: cleanNote || 'ລາຍຈ່າຍອື່ນໆ',
            subtitle: 'ລາຍຈ່າຍບໍລິສັດ',
            dateLabel: fmtShortDate(ts),
            ym: fmtYm(ts),
            ts,
            sales: 0,
            actualCashIn: 0,
            unpaidCod: 0,
            productCost: 0,
            shippingCost: 0,
            orderExtraExpense: 0,
            stockCost: 0,
            generalExpense: amt,
            cost: amt,
            profit: -amt,
            deposit: 0,
          });
        });

        histRows.sort((a, b) => b.ts - a.ts);
        setMetricHistory(histRows);

        // Unified all-time Wallet Balance across all company wallets (zero double-counting!)
        const calcWallet = computeAllCompanyWalletsBalance({
          wallets: shopWallets,
          orders: allOrders,
          stocks: shopStocks,
          transactions: txns,
        });
        setWalletBalance(calcWallet);

        // Pending deposits derived directly from allOrders (excluding closed & cancelled orders)
        const pendingOrders = allOrders.filter(
          (o) => !CLOSED_ORDER_STATUSES.has((o.status || '').trim()) && o.status !== 'ສຳເລັດ'
        );
        const calcPending = pendingOrders.reduce((s, o) => s + computeOrderNumbers(o).deposit, 0);
        setPendingDeposit(calcPending);

        // Cache stats to localStorage for Instant 0ms display on next reopen!
        if (typeof window !== 'undefined') {
          const toCache = {
            todayOrders: periodFin.orderCount,
            todayRevenue: periodFin.revenue,
            todayProfit: periodFin.expectedProfit,
            todayActualCashIn: periodFin.actualCashIn,
            todayNetProfit: periodFin.netProfit,
            todayDeposit: periodFin.deposit,
            todayCost: periodFin.totalCompanyCost,
            costBreakdown: nextBreakdown,
            walletBalance: calcWallet,
            pendingDeposit: calcPending,
            readyToShipTotal: nextReadyToShipCount,
            periodType,
            updatedAt: Date.now()
          };
          localStorage.setItem(`preorder_cached_stats_${curShop}`, JSON.stringify(toCache));
        }
      } catch (e) {
        // silent fail
      } finally {
        setLoading(false);
        setIsRefreshing(false);
        setLastUpdated(new Date());
      }
    };
    loadStats();
  }, [financeOnly, periodRange.start.toISOString(), periodRange.end.toISOString(), periodRange.isAll, refreshKey]);

  const activeBanners = globalBanners.length > 0 
    ? globalBanners.map((url, i) => ({ id: `custom_${i}`, isCustom: true, url, bg: '' }))
    : BANNERS;

  // Auto-play banner only when slider is visible and has multiple slides
  useEffect(() => {
    if (financeOnly || !showBanners || activeBanners.length <= 1) return;
    autoPlayRef.current = setInterval(() => {
      setBannerIdx(i => (i + 1) % activeBanners.length);
    }, 4000);
    return () => { if (autoPlayRef.current) clearInterval(autoPlayRef.current); };
  }, [financeOnly, showBanners, activeBanners.length]);

  const safeBannerIdx = activeBanners.length > 0 ? bannerIdx % activeBanners.length : 0;
  const currentBanner = activeBanners[safeBannerIdx] || BANNERS[0];

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'ສະບາຍດີຕອນເຊົ້າ 🌅' : hour < 17 ? 'ສະບາຍດີຕອນທ່ຽງ ☀️' : 'ສະບາຍດີຕອນແລງ 🌆';
  const dayLabel = periodRange.dayLabel;

  const openMetricModal = (type: 'sales' | 'profit' | 'deposit' | 'cost' | 'pendingDeposit') => {
    if (!perms.canViewCostProfit && (type === 'profit' || type === 'cost')) return;
    setCopiedMetric(false);
    setSelectedCategoryKey(null);
    setCategorySearch('');
    setCategoryMonth('all');
    setCategoryVisibleCount(60);
    setActiveMetricModal(type);
  };

  const openCategoryHistory = (catKey: string) => {
    setSelectedCategoryKey(catKey);
    setCategorySearch('');
    setCategoryMonth('all');
    setCategoryVisibleCount(60);
  };

  // Support mobile hardware Back button to step back from % category history to overview first
  useBackButton(Boolean(activeMetricModal && selectedCategoryKey), () => {
    setSelectedCategoryKey(null);
  });

  const handleCopyMetricValue = (value: number) => {
    const formatted = Math.round(value || 0).toLocaleString('en-US');
    void copyToClipboard(formatted);
    setCopiedMetric(true);
    setTimeout(() => setCopiedMetric(false), 1600);
  };

  const handleCopyShopPhone = () => {
    const phoneToCopy = (shopPhone || '').trim();
    if (!phoneToCopy) return;
    void copyToClipboard(phoneToCopy);
    setCopiedShopPhone(true);
    setTimeout(() => setCopiedShopPhone(false), 1600);
  };

  const getNumberFontSize = (val: number) => {
    const str = Math.round(val || 0).toLocaleString('en-US');
    if (str.length >= 13) return 'text-[17px] sm:text-[21px]';
    if (str.length >= 10) return 'text-[20px] sm:text-[24px]';
    return 'text-[22px] sm:text-[26px]';
  };

  const displayReadyToShipCount = hasLoadedOrders
    ? readyToShipTotal
    : Math.max(readyToShipTotal, readyToShipCount);

  return (
    <div
      className={
        financeOnly
          ? 'px-3 sm:px-0 pt-1 pb-2 space-y-3'
          : 'pb-10 space-y-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] lg:px-10 lg:pt-8 lg:space-y-7 max-w-[1680px] mx-auto'
      }
    >
      {!financeOnly && (
        <>
      {/* ── Header ── */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className={styles.header}
      >
        <HomeLandscape />
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative shrink-0">
            <div className="flex size-12 items-center justify-center overflow-hidden rounded-2xl border-2 border-white/85 bg-[#235565] shadow-sm dark:border-white/20">
              {shopLogo ? (
                <img src={shopLogo} alt="Shop Logo" className="w-full h-full object-cover" />
              ) : (
                <Store className="size-6 text-orange-50" aria-hidden="true" />
              )}
            </div>
            <div className="absolute -bottom-1 -right-1 bg-green-500 rounded-full w-4 h-4 border-2 border-white dark:border-[#060a14]" />
          </div>
          <div className="min-w-0">
            <h1 className="flex items-center gap-1.5 text-base sm:text-lg font-bold leading-snug">
              <span className="line-clamp-2 wrap-anywhere" title={shopName}>{shopName}</span>
              <BadgeCheck aria-hidden="true" className="size-4 shrink-0 fill-[#30766f] text-white" />
            </h1>
            {isStaff && staffName && (
              <span className="flex items-center gap-1 max-w-full text-teal-800 dark:text-teal-200 text-[11px] font-semibold">
                <UserRound className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{staffName}</span>
              </span>
            )}
            {shopPhone && (
              <button
                type="button"
                onClick={handleCopyShopPhone}
                title="ແຕະເພື່ອຄັດລອກເບີໂທຮ້ານ"
                className={`mt-0.5 flex items-center max-w-full gap-1 text-xs font-semibold tabular-nums rounded-lg py-0.5 transition-all active:scale-95 cursor-pointer ${
                  copiedShopPhone
                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                    : 'text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-teal-600 dark:hover:text-teal-300'
                }`}
              >
                {copiedShopPhone ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>ຄັດລອກແລ້ວ!</span>
                  </>
                ) : (
                  <>
                    <span className="truncate">{shopPhone}</span>
                    <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={toggleTheme}
            className={styles.tool}
            aria-label={theme === 'dark' ? 'ໃຊ້ໂໝດສະຫວ່າງ' : 'ໃຊ້ໂໝດມືດ'}
          >
            {theme === 'dark' ? <Moon aria-hidden="true" /> : <Sun aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className={styles.tool}
            aria-label="ຕັ້ງຄ່າ"
          >
            <Settings aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`ແຈ້ງເຕືອນ ${totalBellCount}`}
            onClick={() => {
              if (displayReadyToShipCount > 0) {
                onNavigate('list', undefined, 'ກຽມສົ່ງເຄື່ອງ');
              } else {
                onNavigate(canAccessChat && unreadChatCount > 0 && pendingNotify + pendingOrder + sentCount === 0 ? 'chat' : 'list');
              }
            }}
            className={styles.tool}
          >
            <Bell aria-hidden="true" />
            {totalBellCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] bg-[#be4232] text-white text-[11px] font-bold rounded-full flex items-center justify-center px-1 border-2 border-white dark:border-[#060a14] dark:shadow-[0_2px_8px_rgba(244,63,94,0.5)]">
                {totalBellCount > 9 ? '9+' : totalBellCount}
              </span>
            )}
          </button>
        </div>
      </motion.div>

      {/* ── Search Bar ── */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="relative mx-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (searchQuery.trim()) onNavigate('list', searchQuery.trim());
          }}
          className={styles.search}
        >
          {/* Subtle leading search icon (tap to search if query exists) */}
          <button
            type="button"
            onClick={() => { if (searchQuery.trim()) onNavigate('list', searchQuery.trim()); }}
            className={`px-1.5 sm:px-3 transition-colors ${searchQuery.trim() ? 'text-[var(--home-accent)] cursor-pointer' : 'text-slate-400 dark:text-slate-300/75 cursor-default'}`}
            title="ຄົ້ນຫາ"
          >
            <Search className="size-5" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-0 flex items-center gap-1">
            <input 
              ref={searchInputRef}
              type="text" 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && searchQuery.trim()) onNavigate('list', searchQuery.trim()); }}
              aria-label="ຄົ້ນຫາເລກບິນ, ເບີໂທ ຫຼື ສິນຄ້າ"
              placeholder="ເລກບິນ, ເບີໂທ, ສິນຄ້າ..." 
              enterKeyHint="search"
              style={{ fontSize: '16px' }}
              className="w-full min-w-0 bg-transparent border-none outline-none focus:outline-none focus:ring-0 placeholder:text-slate-400 dark:placeholder:text-slate-400 text-slate-800 dark:text-white font-medium"
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="shrink-0 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors cursor-pointer"
                title="ລຶບຄຳຄົ້ນຫາ"
                aria-label="ລຶບຄຳຄົ້ນຫາ"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* QR Scan Button (Instant Product Photo Lookup from Printed Label) */}
          <button
            type="button"
            onClick={() => setShowQrScanner(true)}
            className={styles.scan}
            title="ສະແກນ QR ຄົ້ນຫາຮູບສິນຄ້າ"
            aria-label="ສະແກນ QR ຄົ້ນຫາຮູບສິນຄ້າ"
          >
            <QrCode className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>

          {/* Primary Search Submit Button (always stays Search icon, even while typing) */}
          <button 
            type="submit"
            onClick={() => {
              if (!searchQuery.trim()) searchInputRef.current?.focus();
            }}
            className={styles.submit}
            title="ຄົ້ນຫາ"
            aria-label="ຄົ້ນຫາ"
          >
            <Search className="size-5" aria-hidden="true" />
          </button>
        </form>
      </motion.div>

      {/* Orders ready to ship */}
      <AnimatePresence>
        {displayReadyToShipCount > 0 && (
          <motion.div
            key="ready-to-ship-alert"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.25 }}
            className="mx-auto max-w-[98%]"
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('list', undefined, 'ກຽມສົ່ງເຄື່ອງ')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate('list', undefined, 'ກຽມສົ່ງເຄື່ອງ');
                }
              }}
              className="group relative overflow-hidden rounded-[20px] bg-[#b74030] p-3 sm:p-4 text-white cursor-pointer shadow-sm active:scale-[.99]"
            >
              <div className="relative flex items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/15">
                    <Truck className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-xs border border-white/25 text-[10px] sm:text-[11px] font-black tracking-wide">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-200" />
                        ແຈ້ງເຕືອນກຽມສົ່ງເຄື່ອງ
                      </span>
                      <span className="inline-flex items-center justify-center min-w-[24px] h-5 px-2 rounded-full bg-white text-red-600 text-[11px] sm:text-xs font-black tabular-nums shadow-xs">
                        {displayReadyToShipCount} ອໍເດີ
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] sm:text-[15px] font-bold text-white leading-snug">
                      ມີອໍເດີລໍຖ້າຈັດສົ່ງ ກົດເພື່ອກວດສອບ!
                    </p>
                  </div>
                </div>

                {/* Action Pill CTA */}
                <div className="shrink-0 inline-flex items-center gap-0.5 sm:gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white text-[#a43524] font-bold text-[11px] sm:text-xs shadow-sm group-hover:bg-rose-50 transition-colors">
                  <span>ເບິ່ງເລີຍ</span>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Pending Transfer Slip Verification Alert Banner ── */}
      <AnimatePresence>
        {!financeOnly && pendingSlipCount > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.22 }}
            className="mx-auto max-w-[98%]"
          >
            <div
              role="button"
              tabIndex={0}
              onClick={() => onNavigate('list', undefined, 'pending_slip')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate('list', undefined, 'pending_slip');
                }
              }}
              className="group relative overflow-hidden rounded-[20px] bg-gradient-to-r from-amber-500 to-orange-500 p-3 sm:p-4 text-white cursor-pointer shadow-sm active:scale-[.99]"
            >
              <div className="relative flex items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/20">
                    <CreditCard className="size-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-xs border border-white/25 text-[10px] sm:text-[11px] font-black tracking-wide">
                        <span className="w-1.5 h-1.5 rounded-full bg-yellow-100 animate-pulse" />
                        ສະລິບໂອນເງິນລໍຖ້າກວດ
                      </span>
                      <span className="inline-flex items-center justify-center min-w-[24px] h-5 px-2 rounded-full bg-white text-amber-700 text-[11px] sm:text-xs font-black tabular-nums shadow-xs">
                        {pendingSlipCount} ລາຍການ
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] sm:text-[15px] font-bold text-white leading-snug">
                      {pendingSlipTotal > 0
                        ? `ລູກຄ້າແຈ້ງໂອນລວມ ${pendingSlipTotal.toLocaleString()} ₭ — ກົດເພື່ອຢືນຢັນ`
                        : 'ລູກຄ້າແນບສະລິບໂອນເງິນແລ້ວ — ກົດເພື່ອກວດສອບ'}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 inline-flex items-center gap-0.5 sm:gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-white text-amber-700 font-bold text-[11px] sm:text-xs shadow-sm group-hover:bg-amber-50 transition-colors">
                  <span>ກວດສະລິບ</span>
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Banner Slider ── */}
      {showBanners && (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }} className="relative aspect-[16/9] sm:aspect-[2/1] md:aspect-[21/9] lg:aspect-[3/1] max-h-[250px] md:max-h-[320px] w-full rounded-[24px] overflow-hidden shadow-lg border border-slate-800">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentBanner.id}
            initial={{ opacity: 0, x: 60 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -60 }}
            transition={{ duration: 0.45, ease: 'easeInOut' }}
            className={`absolute inset-0 flex items-center px-6 gap-4 ${(currentBanner as any).isCustom ? 'bg-slate-900' : `bg-gradient-to-r ${(currentBanner as any).bg}`}`}
          >
            {(currentBanner as any).isCustom ? (
              <div className="absolute inset-0 w-full h-full overflow-hidden flex items-center justify-center bg-black">
                {/* Blurred background to fill empty space */}
                <img src={(currentBanner as any).url} alt="" className="absolute inset-0 w-full h-full object-cover blur-xl opacity-40 scale-110" />
                {/* Main image (contained so text is never cropped) */}
                <img src={(currentBanner as any).url} alt="Banner" className="relative z-10 w-full h-full object-contain" />
              </div>
            ) : (
              <>
                <div className="flex-1 min-w-0 z-10">
                  <span className="inline-block text-[13px] font-extrabold px-3 py-1 rounded-full bg-white/15 text-white mb-2 backdrop-blur-sm">
                    {(currentBanner as any).badge}
                  </span>
                  <h2 className="text-white font-bold text-xl sm:text-3xl leading-tight whitespace-pre-line">
                    {(currentBanner as any).title}
                  </h2>
                  <p className="text-white/80 text-sm font-semibold mt-1.5">{(currentBanner as any).sub}</p>
                </div>
                <div className="z-10 grid size-16 sm:size-24 shrink-0 place-items-center rounded-full bg-[#fff7e6]">
                  {'icon' in currentBanner && <ServiceIcon name={currentBanner.icon} className="w-4/5" />}
                </div>
                
                <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/5 blur-xl" />
                <div className="absolute -bottom-10 -right-4 w-32 h-32 rounded-full bg-white/5 blur-xl" />
              </>
            )}
          </motion.div>
        </AnimatePresence>
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
          {activeBanners.map((_, i) => (
            <button
              key={i}
              onClick={() => setBannerIdx(i)}
                aria-label={`ແບນເນີ ${i + 1}`}
              className={`rounded-full transition-all duration-300 ${i === bannerIdx ? 'w-6 h-1.5 bg-white' : 'w-1.5 h-1.5 bg-white/40'}`}
            />
          ))}
        </div>
      </motion.div>
      )}

      {/* Primary services */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.14 }}>
        <ServiceGrid title="ບໍລິການຂອງພວກເຮົາ">
          {perms.canManageStock && (
            <ServiceCard label="ສິນຄ້າສະຕັອກ" icon="stock" tone="amber" badge={stockCount} onClick={() => onNavigate('stock')} />
          )}
          <ServiceCard label="ລາຍການອໍເດີ" icon="orders" tone="emerald" badge={orderCount} onClick={() => onNavigate('list')} />
          {perms.canManageExpenses && (
            <ServiceCard label="ລາຍຈ່າຍ" icon="expenses" tone="red" onClick={() => onNavigate('expenses')} />
          )}
          <ServiceCard label="ປຣິ້ນບິນ" icon="bills" tone="indigo" badge={displayReadyToShipCount} onClick={() => onNavigate('bills')} />
          <ServiceCard label="ຕອບລູກຄ້າ" icon="notes" tone="violet" onClick={() => onNavigate('notes')} />
          {perms.canViewDashboard && (
            <ServiceCard label="ລາຍງານຍອດຂາຍ" icon="reports" tone="cyan" onClick={() => onNavigate('dashboard')} />
          )}
        </ServiceGrid>
      </motion.div>

      {/* ── Other Services Grid (Per-Shop Toggleable in Settings) ── */}
      {showOtherServices && (
        <OtherServicesSection
          onNavigate={onNavigate}
          refreshKey={refreshKey}
          agentPendingTasks={agentQuickStats.pendingTasks}
          permissions={perms}
          showChatCard={showChatCard}
          chatComingSoon={chatComingSoon}
          unreadChatCount={unreadChatCount}
          fbChatError={fbChatError}
          onDataUpdated={() => setRefreshKey((k) => k + 1)}
        />
      )}
        </>
      )}

      {/* ── Financial Dashboard (Shown exclusively in Dashboard tab, not on Home) ── */}
      {financeOnly && (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12 }} className="space-y-3">
        
        {/* Date Selector & Section Header */}
        {/* ── Period Selector & Date Controls (Matching User Reference) ── */}
        <div className="space-y-2.5">
          {/* Top Row: Refresh Button & Status */}
          <div className="flex items-center justify-between px-0.5">
            <motion.button
              whileTap={{ scale: 0.94 }}
              onClick={() => {
                if (isRefreshing || loading) return;
                setIsRefreshing(true);
                setRefreshKey(k => k + 1);
              }}
              onDoubleClick={() => window.location.reload()}
              disabled={isRefreshing || loading}
              title="ກົດເພື່ອຣີເຟຣຊ (ກົດ 2 ຄັ້ງເພື່ອໂຫຼດແອັບໃໝ່ທັງໝົດ)"
              className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white dark:bg-[#17233b] border border-slate-200/90 dark:border-white/15 shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_6px_16px_rgba(0,0,0,0.42)] hover:bg-slate-50 dark:hover:bg-[#1f2f4e] transition active:scale-95 text-slate-800 dark:text-slate-100 font-bold text-[13px] cursor-pointer"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className={`w-4 h-4 text-emerald-500 ${isRefreshing ? 'animate-spin' : ''}`}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
              <span>ຣີເຟຣຊ</span>
            </motion.button>

            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="text-[11.5px] font-medium text-slate-400 dark:text-slate-400">
                ອັບເດດ: {String(lastUpdated.getHours()).padStart(2, '0')}:{String(lastUpdated.getMinutes()).padStart(2, '0')}
              </span>
            </div>
          </div>

          {/* Segmented Period Tabs (ມື້ນີ້, ອາທິດນີ້, ເດືອນນີ້, ທັງໝົດ, ກຳນົດເອງ) */}
          <div className="bg-slate-100/90 dark:bg-[#0f182c] border border-slate-200/70 dark:border-white/12 p-1 rounded-2xl grid grid-cols-5 gap-0.5 sm:gap-1 shadow-inner dark:shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)]">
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
                      ? 'bg-white dark:bg-gradient-to-r dark:from-teal-500 dark:to-emerald-500 text-emerald-600 dark:text-white shadow-sm dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_14px_rgba(20,184,166,0.4)]'
                      : 'text-slate-600 dark:text-slate-300/80 hover:text-slate-900 dark:hover:text-white dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <span className={`shrink-0 ${isActive ? 'text-emerald-500 dark:text-white' : 'text-slate-400 dark:text-slate-400'}`}>
                    {tab.icon}
                  </span>
                  <span className="whitespace-nowrap leading-tight text-center truncate max-w-full">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Navigation Bar: [<] [Label with Range] [>] */}
          <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/90 dark:border-white/15 p-1.5 flex items-center justify-between gap-2 shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_8px_20px_-6px_rgba(0,0,0,0.52)]">
            {/* Prev Button */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setDateOffset(o => o - 1)}
              disabled={periodType === 'all' || periodType === 'custom'}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-white/[0.08] dark:border dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/[0.15] text-slate-700 dark:text-white transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0 cursor-pointer"
              title="ຍ້ອນກັບ"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </motion.button>

            {/* Center Display with Icon */}
            <div className="flex-1 flex items-center justify-center gap-2 py-1 px-2 text-center min-w-0">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-emerald-500 dark:text-teal-400 shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
              </svg>
              <span className="text-[13.5px] sm:text-[15px] font-black text-slate-900 dark:text-white truncate">
                {periodRange.label}
              </span>
            </div>

            {/* Next Button */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setDateOffset(o => o + 1)}
              disabled={periodType === 'all' || periodType === 'custom'}
              className="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-white/[0.08] dark:border dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/[0.15] text-slate-700 dark:text-white transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0 cursor-pointer"
              title="ຖັດໄປ"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </motion.button>
          </div>

          {/* Custom Date Pickers (Shown only when 'ກຳນົດເອງ' is active) */}
          {periodType === 'custom' && (
            <div className="flex items-center gap-2 pt-1 px-0.5">
              <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-[#152038] border border-slate-200 dark:border-white/15 rounded-xl px-2.5 py-1.5 shadow-xs">
                <span className="text-[11px] font-bold text-slate-400 shrink-0">ເລີ່ມ:</span>
                <input 
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-transparent text-[12.5px] sm:text-[13px] font-bold text-slate-800 dark:text-white outline-none w-full cursor-pointer"
                />
              </div>
              <span className="text-slate-400 text-xs font-bold shrink-0">ຫາ</span>
              <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-[#152038] border border-slate-200 dark:border-white/15 rounded-xl px-2.5 py-1.5 shadow-xs">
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

        {/* ── Compact Modern FinTech Wallet Banner ── */}
        {perms.canViewWallet && (
        <motion.button
          whileTap={{ scale: 0.985 }}
          onClick={() => onNavigate('wallet')}
          className="group w-full relative overflow-hidden rounded-[20px] sm:rounded-[24px] p-4 sm:p-5 text-left transition-all duration-300 bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 dark:from-[#122c42] dark:via-[#162344] dark:to-[#1f1942] border border-slate-700/70 dark:border-teal-400/30 shadow-[0_10px_25px_-5px_rgba(0,0,0,0.18)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_16px_36px_-8px_rgba(0,0,0,0.72)] hover:border-teal-400/55 hover:shadow-lg cursor-pointer"
        >
          {/* Subtle Ambient Radial Glow */}
          <div className="absolute top-0 right-0 w-56 h-full bg-gradient-to-l from-teal-400/25 via-indigo-500/15 to-transparent pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-32 h-32 bg-teal-400/18 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex items-center justify-between gap-3">
            {/* Left: Icon, Label, and Balance */}
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1.5">
                <div className="w-6 h-6 rounded-lg bg-teal-400/20 border border-teal-400/30 flex items-center justify-center text-teal-400 shrink-0 shadow-inner">
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H4.5A2.25 2.25 0 002.25 12v6.75A2.25 2.25 0 004.5 21h15a2.25 2.25 0 002.25-2.25V12z" />
                  </svg>
                </div>
                <span className="text-[12.5px] sm:text-[13px] font-bold text-slate-300 tracking-tight flex items-center gap-1.5 truncate">
                  <span>ຍອດລວມທຸກກະເປົາ</span>
                  <span className="text-slate-400 text-[11px] font-normal hidden sm:inline">• ລວມທຸກສາຂາ</span>
                </span>
              </div>

              {/* Balance Amount */}
              <div className="flex items-baseline gap-1.5">
                <span className="text-teal-400 font-black text-[17px] sm:text-[20px]">₭</span>
                <span className="text-[24px] sm:text-[30px] font-black text-white tabular-nums tracking-tight leading-none drop-shadow-xs">
                  {loading ? '...' : walletBalance.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Right: Modern Compact Action Pill */}
            <div className="shrink-0">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/12 dark:bg-teal-400/18 group-hover:bg-teal-500/25 border border-white/20 dark:border-teal-300/35 group-hover:border-teal-400/55 backdrop-blur-md transition-all text-white group-hover:text-teal-200 shadow-xs">
                <span className="text-[11.5px] sm:text-xs font-bold whitespace-nowrap">ຈັດການ</span>
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform text-teal-300">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                </svg>
              </div>
            </div>
          </div>
        </motion.button>
        )}

        {/* ── 4 Detail Metric Cards Grid (Clean Modern FinTech) ── */}
        <div className={`grid grid-cols-2 ${perms.canViewCostProfit ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-3 sm:gap-4 lg:gap-5`}>
          
          {/* Card 1: ຍອດຂາຍ */}
          <div 
            onClick={() => openMetricModal('sales')}
            className="bg-white dark:bg-gradient-to-b dark:from-[#1a2640] dark:to-[#111a2e] rounded-[22px] p-3.5 sm:p-4.5 border border-slate-200/90 dark:border-emerald-400/25 dark:hover:border-emerald-400/45 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-8px_rgba(0,0,0,0.62)] hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between cursor-pointer active:scale-[0.98] group"
            title="ກົດເພື່ອເບິ່ງລາຍລະອຽດ"
          >
            {/* Top row: Icon on left, Order Count Badge on right */}
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-emerald-600 dark:text-emerald-400">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" />
                </svg>
              </div>
              <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200/80 dark:border-emerald-500/30 px-2 py-0.5 rounded-full shrink-0">
                {loading ? '...' : `${todayOrders} ອໍເດີ`}
              </span>
            </div>

            {/* Title */}
            <span className="text-[13px] sm:text-[14px] font-bold text-slate-700 dark:text-slate-200 block truncate">
              ຍອດຂາຍ
            </span>

            <div className="mt-1 sm:mt-1.5">
              <div className="flex items-baseline gap-1">
                <span className="text-emerald-600 dark:text-emerald-400 font-extrabold text-[14px] sm:text-[17px]">₭</span>
                <span className={`${getNumberFontSize(todayRevenue)} font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-none group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors`}>
                  {loading ? '...' : fmtNum(todayRevenue)}
                </span>
              </div>
              <span className="text-[11px] sm:text-[12px] font-medium text-slate-400 dark:text-slate-400 mt-1 block truncate">
                ອໍເດີສຳເລັດແລ້ວ
              </span>
            </div>
          </div>

          {/* Card 2: ກຳໄລ */}
          {perms.canViewCostProfit && (
          <div 
            onClick={() => openMetricModal('profit')}
            className="bg-white dark:bg-gradient-to-b dark:from-[#1a2640] dark:to-[#111a2e] rounded-[22px] p-3.5 sm:p-4.5 border border-slate-200/90 dark:border-violet-400/25 dark:hover:border-violet-400/45 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-8px_rgba(0,0,0,0.62)] hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between cursor-pointer active:scale-[0.98] group"
            title="ກົດເພື່ອເບິ່ງລາຍລະອຽດ"
          >
            {/* Top row: Icon on left, Profit % Badge on right */}
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-500/20 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-violet-600 dark:text-violet-400">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <span className="text-[11px] font-black text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/20 border border-violet-200/80 dark:border-violet-500/30 px-2 py-0.5 rounded-full shrink-0">
                {todayRevenue > 0 && todayProfit > 0 ? `+${Math.round((todayProfit / todayRevenue) * 100)}%` : 'ສຸດທິ'}
              </span>
            </div>

            {/* Title */}
            <span className="text-[13px] sm:text-[14px] font-bold text-slate-700 dark:text-slate-200 block truncate">
              ກຳໄລ
            </span>

            <div className="mt-1 sm:mt-1.5">
              <div className="flex items-baseline gap-1">
                <span className="text-violet-600 dark:text-violet-400 font-extrabold text-[14px] sm:text-[17px]">₭</span>
                <span className={`${getNumberFontSize(todayProfit)} font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-none group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors`}>
                  {loading ? '...' : fmtNum(todayProfit)}
                </span>
              </div>
              <span className="text-[11px] sm:text-[12px] font-medium text-slate-400 dark:text-slate-400 mt-1 block truncate">
                ລາຍຮັບຫັກຕົ້ນທຶນ
              </span>
            </div>
          </div>
          )}

          {/* Card 3: ຍອດມັດຈຳ */}
          <div 
            onClick={() => openMetricModal('deposit')}
            className="bg-white dark:bg-gradient-to-b dark:from-[#1a2640] dark:to-[#111a2e] rounded-[22px] p-3.5 sm:p-4.5 border border-slate-200/90 dark:border-sky-400/25 dark:hover:border-sky-400/45 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-8px_rgba(0,0,0,0.62)] hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between cursor-pointer active:scale-[0.98] group"
            title="ກົດເພື່ອເບິ່ງລາຍລະອຽດ"
          >
            {/* Top row: Icon on left, Badge on right */}
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-500/20 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-sky-600 dark:text-sky-400">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 002.25-2.25V6.75A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25v10.5A2.25 2.25 0 004.5 19.5z" />
                </svg>
              </div>
              <span className="text-[11px] font-bold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/20 border border-sky-200/80 dark:border-sky-500/30 px-2 py-0.5 rounded-full shrink-0">
                ມັດຈຳ
              </span>
            </div>

            {/* Title */}
            <span className="text-[13px] sm:text-[14px] font-bold text-slate-700 dark:text-slate-200 block truncate">
              ຍອດມັດຈຳ
            </span>

            <div className="mt-1 sm:mt-1.5">
              <div className="flex items-baseline gap-1">
                <span className="text-sky-600 dark:text-sky-400 font-extrabold text-[14px] sm:text-[17px]">₭</span>
                <span className={`${getNumberFontSize(todayDeposit)} font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-none group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors`}>
                  {loading ? '...' : fmtNum(todayDeposit)}
                </span>
              </div>
              <span className="text-[11px] sm:text-[12px] font-medium text-slate-400 dark:text-slate-400 mt-1 block truncate">
                ເງິນມັດຈຳທີ່ຮັບເຂົ້າ
              </span>
            </div>
          </div>

          {/* Card 4: ຕົ້ນທຶນບໍລິສັດລວມ */}
          {perms.canViewCostProfit && (
          <div 
            onClick={() => openMetricModal('cost')}
            className="bg-white dark:bg-gradient-to-b dark:from-[#1a2640] dark:to-[#111a2e] rounded-[22px] p-3.5 sm:p-4.5 border border-slate-200/90 dark:border-rose-400/25 dark:hover:border-rose-400/45 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-8px_rgba(0,0,0,0.62)] hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between cursor-pointer active:scale-[0.98] group"
            title="ກົດເພື່ອເບິ່ງລາຍລະອຽດຕົ້ນທຶນ"
          >
            {/* Top row: Icon on left, Badge on right */}
            <div className="flex items-center justify-between gap-1.5 mb-2">
              <div className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-500/20 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-rose-600 dark:text-rose-400">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
                </svg>
              </div>
              <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/20 border border-rose-200/80 dark:border-rose-500/30 px-2 py-0.5 rounded-full shrink-0">
                ຕົ້ນທຶນບໍລິສັດ
              </span>
            </div>

            {/* Title */}
            <span className="text-[13px] sm:text-[14px] font-bold text-slate-700 dark:text-slate-200 block truncate">
              ຕົ້ນທຶນລວມ
            </span>

            <div className="mt-1 sm:mt-1.5">
              <div className="flex items-baseline gap-1">
                <span className="text-rose-600 dark:text-rose-400 font-extrabold text-[14px] sm:text-[17px]">₭</span>
                <span className={`${getNumberFontSize(todayCost)} font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-none group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors`}>
                  {loading ? '...' : fmtNum(todayCost)}
                </span>
              </div>
              <span className="text-[11px] sm:text-[12px] font-medium text-slate-400 dark:text-slate-400 mt-1 block truncate">
                ສິນຄ້າ + ສະຕັອກ + ລາຍຈ່າຍອື່ນໆ
              </span>
            </div>
          </div>
          )}
        </div>

        {/* ── Pending Deposit Card (Ultra-Clean Luxury Golden-Amber FinTech Style) ── */}
        <AnimatePresence>
          {pendingDeposit > 0 && (
            <motion.div 
              initial={{ opacity: 0, y: 8 }} 
              animate={{ opacity: 1, y: 0 }} 
              exit={{ opacity: 0, y: 8 }}
              onClick={() => openMetricModal('pendingDeposit')} title="ກົດເພື່ອເບິ່ງລາຍລະອຽດ" className="relative overflow-hidden rounded-[24px] bg-gradient-to-r from-amber-500/[0.12] via-amber-500/[0.06] to-orange-500/[0.12] dark:from-amber-500/20 dark:via-amber-500/10 dark:to-orange-500/15 p-4 sm:p-5 border border-amber-300/80 dark:border-amber-500/40 flex items-center justify-between gap-4 shadow-sm backdrop-blur-xs cursor-pointer active:scale-[0.98] transition-all group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 flex items-center justify-center shadow-md shadow-amber-500/30 shrink-0 text-white ring-2 ring-amber-400/30">
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.4} stroke="currentColor" className="w-5 h-5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <span className="text-[15px] sm:text-[17px] font-black text-amber-950 dark:text-amber-100 block tracking-tight truncate">
                    ຍອດມັດຈຳ
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="flex items-baseline justify-end gap-1.5">
                  <span className="text-amber-600 dark:text-amber-400 font-extrabold text-[16px] sm:text-[19px]">₭</span>
                  <span className="text-[22px] sm:text-[27px] font-black text-amber-600 dark:text-amber-400 tabular-nums leading-none tracking-tight drop-shadow-2xs">
                    {fmtNum(pendingDeposit)}
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      )}

      {!financeOnly && <div className="h-4" />}

      {/* ── Luxury Financial Detail Modal (Percentages + Interactive Category Full-History Drill-Down) ── */}
      {activeMetricModal && (() => {
        const revBase = todayRevenue > 0 ? todayRevenue : 0;
        const costBase = todayCost > 0 ? todayCost : 0;
        const costPctOfSales = revBase > 0 ? (todayCost / revBase) * 100 : (todayCost > 0 ? 100 : 0);
        const profitPctOfSales = revBase > 0 ? (todayProfit / revBase) * 100 : 0;
        const netProfitPctOfSales = revBase > 0 ? (todayNetProfit / revBase) * 100 : 0;
        const cashInPctOfSales = revBase > 0 ? (todayActualCashIn / revBase) * 100 : 0;
        const depositPctOfSales = revBase > 0 ? (todayDeposit / revBase) * 100 : 0;
        const unpaidCodAmt = Math.max(0, todayRevenue - todayActualCashIn);
        const unpaidCodPct = revBase > 0 ? (unpaidCodAmt / revBase) * 100 : 0;

        const combinedOtherExpenses = costBreakdown.otherExpenses + (costBreakdown.orderShippingCost || 0);
        const orderProdPct = costBase > 0 ? (costBreakdown.orderProductCost / costBase) * 100 : 0;
        const stockPct = costBase > 0 ? (costBreakdown.unsoldStockCost / costBase) * 100 : 0;
        const otherExpPct = costBase > 0 ? (combinedOtherExpenses / costBase) * 100 : 0;

        type HistItem = typeof metricHistory[number];
        type BreakdownRow = {
          key: string;
          label: string;
          amount: number;
          pct: number;
          barColor: string;
          dotColor: string;
          badgeCls: string;
          prefix?: string;
          filterFn: (item: HistItem) => boolean;
          valueFn: (item: HistItem) => number;
          isNegativeDisplay?: boolean;
        };

        let title = '';
        let heroAmount = 0;
        let heroGradient = 'from-slate-900 via-[#102438] to-slate-900';
        let heroBadge = '';
        let breakdownTitle = 'ສັດສ່ວນລາຍລະອຽດ (%)';
        let breakdownRows: BreakdownRow[] = [];
        let previewRows: HistItem[] = metricHistory;
        let secondaryNav: { label: string; tab: string } | null = null;

        if (activeMetricModal === 'cost') {
          title = 'ຕົ້ນທຶນບໍລິສັດລວມ';
          heroAmount = todayCost;
          heroGradient = 'from-rose-950 via-[#4c1124] to-slate-900';
          heroBadge = `${costPctOfSales.toFixed(1)}% ຂອງຍອດຂາຍ`;
          breakdownTitle = 'ສັດສ່ວນຕົ້ນທຶນແຕ່ລະໝວດ';
          breakdownRows = [
            {
              key: 'order_product',
              label: 'ຕົ້ນທຶນສິນຄ້າອໍເດີ',
              amount: costBreakdown.orderProductCost,
              pct: orderProdPct,
              barColor: 'bg-rose-500',
              dotColor: 'bg-rose-500',
              badgeCls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
              filterFn: (it) => it.productCost > 0,
              valueFn: (it) => -it.productCost,
              isNegativeDisplay: true,
            },
            {
              key: 'stock_cost',
              label: 'ຕົ້ນທຶນສິນຄ້າສະຕັອກ',
              amount: costBreakdown.unsoldStockCost,
              pct: stockPct,
              barColor: 'bg-teal-500',
              dotColor: 'bg-teal-500',
              badgeCls: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300',
              filterFn: (it) => it.stockCost > 0,
              valueFn: (it) => -it.stockCost,
              isNegativeDisplay: true,
            },
            {
              key: 'other_expense',
              label: 'ລາຍຈ່າຍອື່ນໆ',
              amount: combinedOtherExpenses,
              pct: otherExpPct,
              barColor: 'bg-amber-500',
              dotColor: 'bg-amber-500',
              badgeCls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
              filterFn: (it) => it.generalExpense > 0 || it.orderExtraExpense > 0 || it.shippingCost > 0,
              valueFn: (it) => -(it.generalExpense + it.orderExtraExpense + it.shippingCost),
              isNegativeDisplay: true,
            },
          ];
          previewRows = metricHistory.filter(h => h.cost > 0);
          secondaryNav = { label: 'ເບິ່ງລາຍຈ່າຍ', tab: 'expenses' };
        } else if (activeMetricModal === 'sales') {
          title = 'ຍອດຂາຍລວມ';
          heroAmount = todayRevenue;
          heroGradient = 'from-emerald-950 via-[#0d3b32] to-slate-900';
          heroBadge = `${todayOrders} ອໍເດີ · 100%`;
          breakdownTitle = 'ສັດສ່ວນການຮັບເງິນຈາກຍອດຂາຍ';
          breakdownRows = [
            {
              key: 'cash_in',
              label: 'ເງິນສົດເຂົ້າແລ້ວ',
              amount: todayActualCashIn,
              pct: cashInPctOfSales,
              barColor: 'bg-emerald-500',
              dotColor: 'bg-emerald-500',
              badgeCls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
              filterFn: (it) => it.kind === 'order' && it.actualCashIn > 0,
              valueFn: (it) => it.actualCashIn,
            },
            {
              key: 'deposit_in',
              label: 'ຍອດເງິນມັດຈຳ',
              amount: todayDeposit,
              pct: depositPctOfSales,
              barColor: 'bg-sky-500',
              dotColor: 'bg-sky-500',
              badgeCls: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300',
              filterFn: (it) => it.kind === 'order' && it.deposit > 0,
              valueFn: (it) => it.deposit,
            },
            {
              key: 'unpaid_cod',
              label: 'ຄ້າງຊຳລະ (COD)',
              amount: unpaidCodAmt,
              pct: unpaidCodPct,
              barColor: 'bg-amber-500',
              dotColor: 'bg-amber-500',
              badgeCls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
              filterFn: (it) => it.kind === 'order' && it.unpaidCod > 0,
              valueFn: (it) => it.unpaidCod,
            },
          ];
          previewRows = metricHistory.filter(h => h.kind === 'order' && h.sales > 0);
          secondaryNav = { label: 'ລາຍການອໍເດີ', tab: 'list' };
        } else if (activeMetricModal === 'profit') {
          title = 'ກຳໄລສຸດທິ';
          heroAmount = todayProfit;
          heroGradient = todayProfit >= 0 ? 'from-violet-950 via-[#2a1b54] to-slate-900' : 'from-rose-950 via-[#4c1124] to-slate-900';
          heroBadge = `${profitPctOfSales >= 0 ? '+' : ''}${profitPctOfSales.toFixed(1)}% ຂອງຍອດຂາຍ`;
          breakdownTitle = 'ໂຄງສ້າງກຳໄລ ແລະ ຕົ້ນທຶນ';
          breakdownRows = [
            {
              key: 'all_sales',
              label: 'ຍອດຂາຍລວມ',
              amount: todayRevenue,
              pct: revBase > 0 ? 100 : 0,
              barColor: 'bg-blue-500',
              dotColor: 'bg-blue-500',
              badgeCls: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300',
              filterFn: (it) => it.kind === 'order' && it.sales > 0,
              valueFn: (it) => it.sales,
            },
            {
              key: 'all_cost',
              label: 'ຕົ້ນທຶນບໍລິສັດລວມ',
              amount: todayCost,
              pct: costPctOfSales,
              barColor: 'bg-rose-500',
              dotColor: 'bg-rose-500',
              badgeCls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
              prefix: '-',
              filterFn: (it) => it.cost > 0,
              valueFn: (it) => -it.cost,
              isNegativeDisplay: true,
            },
            {
              key: 'expected_profit',
              label: 'ກຳໄລຄາດໝາຍ',
              amount: todayProfit,
              pct: Math.abs(profitPctOfSales),
              barColor: todayProfit >= 0 ? 'bg-violet-500' : 'bg-rose-600',
              dotColor: todayProfit >= 0 ? 'bg-violet-500' : 'bg-rose-600',
              badgeCls: todayProfit >= 0
                ? 'bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300'
                : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
              prefix: todayProfit >= 0 ? '+' : '',
              filterFn: () => true,
              valueFn: (it) => it.profit,
            },
            {
              key: 'net_cash_profit',
              label: 'ກຳໄລເງິນສົດແທ້',
              amount: todayNetProfit,
              pct: Math.abs(netProfitPctOfSales),
              barColor: todayNetProfit >= 0 ? 'bg-emerald-500' : 'bg-amber-500',
              dotColor: todayNetProfit >= 0 ? 'bg-emerald-500' : 'bg-amber-500',
              badgeCls: todayNetProfit >= 0
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
              prefix: todayNetProfit >= 0 ? '+' : '',
              filterFn: () => true,
              valueFn: (it) => it.actualCashIn - it.cost,
            },
          ];
          previewRows = metricHistory;
          secondaryNav = { label: 'ເບິ່ງລາຍງານ', tab: 'dashboard' };
        } else {
          const isPending = activeMetricModal === 'pendingDeposit';
          title = isPending ? 'ຍອດມັດຈຳທີ່ຄ້າງ' : 'ຍອດເງິນມັດຈຳ';
          heroAmount = isPending ? pendingDeposit : todayDeposit;
          heroGradient = isPending ? 'from-amber-950 via-[#4a2b0d] to-slate-900' : 'from-sky-950 via-[#0d334c] to-slate-900';
          heroBadge = `${depositPctOfSales.toFixed(1)}% ຂອງຍອດຂາຍ`;
          breakdownTitle = 'ສັດສ່ວນມັດຈຳທຽບກັບຍອດຂາຍ';
          breakdownRows = [
            {
              key: 'deposit_in',
              label: 'ຍອດມັດຈຳຮັບແລ້ວ',
              amount: heroAmount,
              pct: revBase > 0 ? Math.min(100, (heroAmount / revBase) * 100) : 0,
              barColor: isPending ? 'bg-amber-500' : 'bg-sky-500',
              dotColor: isPending ? 'bg-amber-500' : 'bg-sky-500',
              badgeCls: isPending
                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300',
              filterFn: (it) => it.kind === 'order' && it.deposit > 0 && (!isPending || Boolean(it.isPendingOrder)),
              valueFn: (it) => it.deposit,
            },
            {
              key: 'unpaid_cod',
              label: 'ຍອດຄ້າງຊຳລະ (COD)',
              amount: Math.max(0, todayRevenue - heroAmount),
              pct: revBase > 0 ? Math.max(0, ((todayRevenue - heroAmount) / revBase) * 100) : 0,
              barColor: 'bg-slate-400',
              dotColor: 'bg-slate-400',
              badgeCls: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
              filterFn: (it) => it.kind === 'order' && it.unpaidCod > 0,
              valueFn: (it) => it.unpaidCod,
            },
          ];
          previewRows = metricHistory.filter(h => h.kind === 'order' && h.deposit > 0);
          secondaryNav = { label: 'ລາຍການອໍເດີ', tab: 'list' };
        }

        const fmtYmLaoLabel = (ym: string) => {
          if (!ym || ym === 'all') return 'ທຸກເດືອນ';
          const parts = ym.split('-');
          if (parts.length === 2) {
            const mIdx = parseInt(parts[1], 10) - 1;
            if (mIdx >= 0 && mIdx < 12) return `${LAO_MONTHS[mIdx]} ${parts[0]}`;
          }
          return ym;
        };

        const activeCategory = selectedCategoryKey
          ? breakdownRows.find(r => r.key === selectedCategoryKey) || (selectedCategoryKey === '__ALL__'
            ? {
                key: '__ALL__',
                label: `ປະຫວັດ${title}ທັງໝົດ`,
                amount: heroAmount,
                pct: 100,
                barColor: 'bg-teal-500',
                dotColor: 'bg-teal-500',
                badgeCls: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300',
                filterFn: (it: HistItem) => previewRows.some(p => p.id === it.id),
                valueFn: (it: HistItem) =>
                  activeMetricModal === 'cost'
                    ? -it.cost
                    : activeMetricModal === 'sales'
                    ? it.sales
                    : activeMetricModal === 'deposit' || activeMetricModal === 'pendingDeposit'
                    ? it.deposit
                    : it.profit,
              }
            : null)
          : null;

        const topPreview = previewRows.slice(0, 6);

        // Compute drill-down records if a category is tapped
        const drillAllItems = activeCategory
          ? (activeCategory.key === '__ALL__' ? previewRows : metricHistory.filter(activeCategory.filterFn))
          : [];
        const drillMonths = activeCategory
          ? Array.from(new Set(drillAllItems.map(it => it.ym).filter(Boolean))).sort((a, b) => b.localeCompare(a))
          : [];
        const qCat = deferredCategorySearch.trim().toLowerCase();
        const drillFilteredItems = activeCategory
          ? drillAllItems.filter(it => {
              if (categoryMonth !== 'all' && it.ym !== categoryMonth) return false;
              if (qCat) {
                const hay = `${it.title} ${it.subtitle} ${it.dateLabel} ${it.status || ''}`.toLowerCase();
                if (!hay.includes(qCat)) return false;
              }
              return true;
            })
          : [];
        const drillFilteredSum = activeCategory
          ? drillFilteredItems.reduce((sum, it) => sum + activeCategory.valueFn(it), 0)
          : 0;
        const drillVisibleItems = drillFilteredItems.slice(0, categoryVisibleCount);

        // Group visible drill-down items by month (YYYY-MM) with monthly subtotals
        const drillMonthGroups: { ym: string; label: string; items: HistItem[]; subtotal: number }[] = [];
        if (activeCategory) {
          drillVisibleItems.forEach(it => {
            const ymKey = it.ym || 'other';
            let grp = drillMonthGroups[drillMonthGroups.length - 1];
            if (!grp || grp.ym !== ymKey) {
              grp = { ym: ymKey, label: fmtYmLaoLabel(ymKey), items: [], subtotal: 0 };
              drillMonthGroups.push(grp);
            }
            grp.items.push(it);
            grp.subtotal += activeCategory.valueFn(it);
          });
        }

        return (
          <BaseModal
            isOpen
            onClose={() => { setActiveMetricModal(null); setSelectedCategoryKey(null); }}
            maxWidth="max-w-lg"
            maxHeight="max-h-[92dvh]"
            width="w-full"
            overlayClassName="p-2.5 sm:p-4"
            bodyClassName="p-0 bg-slate-50 dark:bg-slate-950"
            title={
              activeCategory ? (
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryKey(null)}
                    className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-all active:scale-90 cursor-pointer"
                    title="ກັບຄືນ"
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.4]" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${activeCategory.dotColor}`} />
                      <h3 className="text-[14.5px] sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                        {activeCategory.label}
                      </h3>
                    </div>
                    <p className="text-[11px] font-semibold text-slate-400 truncate">
                      {drillFilteredItems.length} ລາຍການ · {periodRange.label}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                    <PieChart className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {title}
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-400 truncate">
                      {periodRange.label}
                    </p>
                  </div>
                </div>
              )
            }
          >
            {activeCategory ? (
              /* ══ DRILL-DOWN VIEW: Full Historical Records for Tapped % Category ══ */
              <div className="p-3.5 sm:p-4 space-y-3">
                {/* Category Summary Card */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold text-slate-400 block">
                        ຍອດລວມ{categoryMonth !== 'all' ? ` (${fmtYmLaoLabel(categoryMonth)})` : 'ທັງໝົດ'}
                      </span>
                      <div className="flex items-baseline gap-1 mt-0.5">
                        <span className={`text-[24px] sm:text-[28px] font-black tabular-nums tracking-tight leading-none ${
                          drillFilteredSum < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}>
                          {drillFilteredSum > 0 && !activeCategory.isNegativeDisplay ? '+' : ''}{fmtNum(drillFilteredSum)}
                        </span>
                        <span className="text-xs font-extrabold text-slate-400">₭</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className={`text-xs font-black px-2.5 py-1 rounded-lg tabular-nums ${activeCategory.badgeCls}`}>
                        {activeCategory.pct.toFixed(1)}%
                      </span>
                      <span className="text-[10.5px] font-bold text-slate-400 tabular-nums">
                        {drillFilteredItems.length} ລາຍການ
                      </span>
                    </div>
                  </div>

                  {/* Search + Month Filter */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <div className="relative flex-1 min-w-0">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <input
                        type="text"
                        value={categorySearch}
                        onChange={(e) => { setCategorySearch(e.target.value); setCategoryVisibleCount(60); }}
                        placeholder="ຄົ້ນຫາຊື່, ສິນຄ້າ, ໝາຍເຫດ..."
                        className="w-full h-9 rounded-xl pl-8 pr-7 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-teal-500"
                      />
                      {categorySearch && (
                        <button
                          type="button"
                          onClick={() => setCategorySearch('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="relative w-32 sm:w-36 shrink-0">
                      <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <select
                        value={categoryMonth}
                        onChange={(e) => { setCategoryMonth(e.target.value); setCategoryVisibleCount(60); }}
                        className="w-full h-9 appearance-none rounded-xl pl-8 pr-6 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 outline-none cursor-pointer truncate"
                      >
                        <option value="all">ທຸກເດືອນ</option>
                        {drillMonths.map((ym) => (
                          <option key={ym} value={ym}>{fmtYmLaoLabel(ym)}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Full Grouped History List */}
                {drillFilteredItems.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-12 text-center space-y-1.5">
                    <p className="text-sm font-bold text-slate-500 dark:text-slate-400">ບໍ່ພົບລາຍການໃນໝວດນີ້</p>
                    <p className="text-[11px] text-slate-400">ລອງປ່ຽນເດືອນ ຫຼື ຄຳຄົ້ນຫາໃໝ່</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {drillMonthGroups.map((group) => (
                      <div key={group.ym} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
                        {/* Sticky Month Header + Monthly Subtotal */}
                        <div className="flex items-center justify-between px-3.5 py-2 bg-slate-50/95 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800">
                          <span className="text-[11.5px] font-extrabold text-slate-700 dark:text-slate-200">
                            {group.label} <span className="text-slate-400 font-semibold">({group.items.length})</span>
                          </span>
                          <span className={`text-[11.5px] font-black tabular-nums ${
                            group.subtotal < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}>
                            {group.subtotal > 0 ? '+' : ''}{fmtNum(group.subtotal)} ₭
                          </span>
                        </div>

                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {group.items.map((item) => {
                            const val = activeCategory.valueFn(item);
                            return (
                              <div key={`${activeCategory.key}-${item.id}`} className="flex items-center gap-2.5 px-3.5 py-2.5">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                  item.kind === 'stock'
                                    ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                    : item.kind === 'expense'
                                    ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    : 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                                }`}>
                                  {item.kind === 'stock' ? (
                                    <Package className="w-4 h-4" />
                                  ) : item.kind === 'expense' ? (
                                    <Receipt className="w-4 h-4" />
                                  ) : (
                                    <ShoppingBag className="w-4 h-4" />
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-[10.5px] text-slate-400 truncate">
                                    {item.dateLabel} · {item.subtitle}
                                  </p>
                                </div>
                                <span className={`text-xs font-black tabular-nums whitespace-nowrap shrink-0 ${
                                  val < 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}>
                                  {val > 0 ? '+' : ''}{fmtNum(val)} ₭
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}

                    {drillFilteredItems.length > categoryVisibleCount && (
                      <button
                        type="button"
                        onClick={() => setCategoryVisibleCount(c => c + 60)}
                        className="w-full h-10 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-teal-600 dark:text-teal-400 transition-all active:scale-95 cursor-pointer"
                      >
                        ໂຫຼດເພີ່ມເຕີມ (ເຫຼືອອີກ {drillFilteredItems.length - categoryVisibleCount} ລາຍການ)
                      </button>
                    )}
                  </div>
                )}

                {/* Footer Navigation */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSelectedCategoryKey(null)}
                    className="flex-1 h-10 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>ກັບໄປສະຫຼຸບ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMetricModal(null);
                      setSelectedCategoryKey(null);
                      onNavigate('wallet');
                    }}
                    className="flex-1 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 text-white text-xs font-extrabold transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-sm shadow-teal-500/20"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>ໜ້າກະເປົາເງິນ</span>
                  </button>
                </div>
              </div>
            ) : (
              /* ══ OVERVIEW MODE: Hero + Interactive % Breakdown Rows + Preview ══ */
              <div className="p-3.5 sm:p-5 space-y-4">
                {/* 1. Hero Balance Banner */}
                <div className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${heroGradient} p-4 text-white shadow-md`}>
                  <div className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/10 blur-2xl" />
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-white/15 border border-white/15 text-white/90">
                        {heroBadge}
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-2">
                        <span className="text-teal-300 font-black text-lg">₭</span>
                        <span className="text-[28px] sm:text-[32px] font-black tabular-nums tracking-tight leading-none">
                          {fmtNum(heroAmount)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyMetricValue(heroAmount)}
                      className="h-8 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0"
                    >
                      {copiedMetric ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedMetric ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}</span>
                    </button>
                  </div>
                </div>

                {/* 2. Interactive Percentage Breakdown Section (Tap any row or % to view full history!) */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      {breakdownTitle}
                    </span>
                    <span className="text-[10.5px] font-bold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-500/15 px-2 py-0.5 rounded-full">
                      ແຕະ % ເພື່ອເບິ່ງປະຫວັດ
                    </span>
                  </div>

                  {/* Stacked Bar (for Cost) */}
                  {activeMetricModal === 'cost' && (
                    <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex gap-0.5">
                      {breakdownRows.map((row) =>
                        row.pct > 0 ? (
                          <div
                            key={row.key}
                            className={`h-full ${row.barColor} transition-all duration-500`}
                            style={{ width: `${row.pct}%` }}
                          />
                        ) : null
                      )}
                    </div>
                  )}

                  <div className="space-y-1">
                    {breakdownRows.map((row) => (
                      <button
                        key={row.key}
                        type="button"
                        onClick={() => openCategoryHistory(row.key)}
                        className="w-full text-left space-y-1.5 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/70 active:scale-[0.99] transition-all cursor-pointer group"
                        style={{ width: 'calc(100% + 16px)' }}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200 min-w-0 truncate">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${row.dotColor}`} />
                            <span className="truncate group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                              {row.label}
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                              {row.prefix || ''}{fmtNum(row.amount)} ₭
                            </span>
                            <span className={`inline-flex items-center gap-0.5 text-[10.5px] font-black pl-2 pr-1.5 py-0.5 rounded-lg tabular-nums ring-1 ring-inset ring-black/5 dark:ring-white/10 group-hover:scale-105 transition-transform ${row.badgeCls}`}>
                              <span>{row.pct.toFixed(1)}%</span>
                              <ChevronRight className="w-3 h-3 opacity-75" />
                            </span>
                          </div>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${row.barColor} rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(100, Math.max(0, row.pct))}%` }}
                          />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Recent History Preview */}
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => openCategoryHistory('__ALL__')}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      <History className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span>ປະຫວັດລາຍການຫຼ້າສຸດ</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-teal-600 dark:text-teal-400">
                      <span>{previewRows.length} ລາຍການ</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>

                  {topPreview.length === 0 ? (
                    <div className="py-6 text-center text-xs font-semibold text-slate-400">
                      ຍັງບໍ່ມີລາຍການໃນຊ່ວງເວລານີ້
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[220px] overflow-y-auto">
                      {topPreview.map((item) => {
                        const displayAmt =
                          activeMetricModal === 'cost'
                            ? -item.cost
                            : activeMetricModal === 'sales'
                            ? item.sales
                            : activeMetricModal === 'deposit' || activeMetricModal === 'pendingDeposit'
                            ? item.deposit
                            : item.profit;

                        return (
                          <div key={item.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              item.kind === 'stock'
                                ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                : item.kind === 'expense'
                                ? 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                : 'bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            }`}>
                              {item.kind === 'stock' ? (
                                <Package className="w-4 h-4" />
                              ) : item.kind === 'expense' ? (
                                <Receipt className="w-4 h-4" />
                              ) : (
                                <ShoppingBag className="w-4 h-4" />
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                                {item.title}
                              </p>
                              <p className="text-[10.5px] text-slate-400 truncate">
                                {item.dateLabel} · {item.subtitle}
                              </p>
                            </div>
                            <span className={`text-xs font-black tabular-nums whitespace-nowrap shrink-0 ${
                              displayAmt < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}>
                              {displayAmt > 0 ? '+' : ''}{fmtNum(displayAmt)} ₭
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* 4. Action Buttons: View All History */}
                <div className="flex items-center gap-2">
                  {secondaryNav && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = secondaryNav!.tab;
                        setActiveMetricModal(null);
                        onNavigate(target);
                      }}
                      className="flex-1 h-11 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center gap-1.5"
                    >
                      <span>{secondaryNav.label}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openCategoryHistory('__ALL__')}
                    className="flex-[1.3] h-11 rounded-xl bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white text-xs font-extrabold transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-sm shadow-teal-500/25"
                  >
                    <History className="w-4 h-4 shrink-0" />
                    <span>ເບິ່ງປະຫວັດທັງໝົດ ({previewRows.length})</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            )}
          </BaseModal>
        );
      })()}

      {!financeOnly && (
        <OrderQrScannerModal
          isOpen={showQrScanner}
          onClose={() => setShowQrScanner(false)}
          onOpenInList={(q) => onNavigate('list', q)}
        />
      )}
    </div>
  );
}
