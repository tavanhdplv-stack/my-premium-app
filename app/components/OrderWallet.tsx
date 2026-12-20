'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/app/lib/supabase';
import { fetchAllOrders, fetchAllTransactions, fetchAllWallets, fetchStockRows, invalidateOrderFetchCache } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop, getCurrentShopSlug, filterWalletsForCurrentShop, filterTransactionsForCurrentShop, filterStocksForCurrentShop, safeInsertWithShop } from '@/app/lib/shopFilter';
import {
  computeOrderNumbers,
  computeStockItemNumbers,
  isCompanyOperatingExpenseTx,
  isLegacyStockPurchaseTx,
  isWithdrawalOrDividendTx,
} from '@/app/lib/companyFinance';
import { BaseModal } from './BaseModal';
import Swal from 'sweetalert2';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ShoppingBag,
  ArrowDownLeft,
  ArrowUpRight,
  Pencil,
  Trash2,
  Receipt,
  Wallet as WalletIcon,
  Coins,
  Clock,
  Inbox,
  Plus,
  Minus,
  Building2,
  Users,
  History,
  Search,
  Package,
  Truck,
  TrendingUp,
  PieChart,
  X,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Wallet {
  id: string;
  name: string;
  type: 'W-COMP' | 'partner';
  share_percent?: number;
  createdAt?: string;
}

interface Transaction {
  id: string;
  wallet_id: string;
  type: 'income' | 'expense' | 'profit_split' | 'withdraw';
  amount: number;
  notes: string;
  date: string;
  partner_split_id?: string;
}

interface NormalizedOrder {
  id: string;
  customer_name: string;
  status: string;
  wallet_id: string;
  payment_method: string;
  deposit: number;
  total_sales: number;
  total_cost: number;
  shipping_cost: number;
  total_expenses: number;
  total_profit: number;
  order_date: string;
  created_at: string;
  items: any[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function ymOf(dateStr?: string): string | null {
  if (!dateStr) return null;
  const s = String(dateStr).trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.substring(0, 7);
  const p = s.split('/');
  if (p.length === 3) {
    const [, m, y] = p;
    if (y && m) return `${y}-${String(m).padStart(2, '0')}`;
  }
  return null;
}

const LAO_MONTHS = [
  'ມັງກອນ', 'ກຸມພາ', 'ມີນາ', 'ເມສາ', 'ພຶດສະພາ', 'ມິຖຸນາ',
  'ກໍລະກົດ', 'ສິງຫາ', 'ກັນຍາ', 'ຕຸລາ', 'ພະຈິກ', 'ທັນວາ',
];

const LAO_WEEKDAYS = ['ວັນອາທິດ', 'ວັນຈັນ', 'ວັນອັງຄານ', 'ວັນພຸດ', 'ວັນພະຫັດ', 'ວັນສຸກ', 'ວັນເສົາ'];

// Remove internal tags like "[SHOP:namfon]" from user-visible notes
function cleanNote(s?: string | null): string {
  return String(s || '').replace(/\s*\[SHOP:[^\]]*\]/g, '').trim();
}

function fmt(n: number) {
  if (!n && n !== 0) return '0';
  return new Intl.NumberFormat('en-US').format(Math.round(n));
}

function fmtDateLao(d: Date): string {
  if (!d || isNaN(d.getTime())) return '';
  const day = d.getDate();
  const m = LAO_MONTHS[d.getMonth()] || '';
  const y = d.getFullYear();
  return `${day} ${m} ${y}`;
}

function fmtMonthLao(ym: string): string {
  if (!ym || ym === 'all') return 'ທຸກເດືອນ (ທັງໝົດ)';
  const parts = ym.split('-');
  if (parts.length === 2) {
    const y = parts[0];
    const mIdx = parseInt(parts[1], 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${LAO_MONTHS[mIdx]} ${y}`;
    }
  }
  return ym;
}

function fmtDate(d: Date) {
  return fmtDateLao(d);
}

function fmtTime(d: Date) {
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// ─── Does an order belong to this wallet? ────────────────────────────────────
function orderBelongsTo(wallet: Wallet, oWalletId: string): boolean {
  if (wallet.type === 'W-COMP') {
    return !oWalletId || oWalletId === '' || oWalletId === 'W-COMP' ||
      oWalletId === wallet.name ||
      oWalletId.includes('ບໍລິສັດ') ||
      oWalletId.includes('BCEL') ||
      oWalletId.includes('W-COMP');
  }
  const clean = (wallet.name || '').split(/[(\s]/)[0];
  return oWalletId === wallet.name || (!!clean && oWalletId.includes(clean));
}

// ─── Income already received from an order ───────────────────────────────────
function orderIncome(o: NormalizedOrder): number {
  if (o.status === 'ຍົກເລີກອໍເດີ') return o.deposit;
  if (o.payment_method === 'ຈ່າຍແລ້ວ') return o.total_sales;
  if (o.status === 'ໄດ້ຮັບເງິນແລ້ວ' || o.status === 'ປິດບິນແລ້ວ') return o.total_sales;
  // For all other statuses: only deposit received
  return o.deposit;
}

// ─── Main component ───────────────────────────────────────────────────────────
interface OrderWalletProps {
  onEditOrder?: (orderId: string) => void;
  isActive?: boolean;
}

export default function OrderWallet({ onEditOrder, isActive = true }: OrderWalletProps) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [orders, setOrders] = useState<NormalizedOrder[]>([]);
  const [stocks, setStocks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [monthFilter, setMonthFilter] = useState<string>('all');

  const allAvailableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(new Date().toISOString().slice(0, 7));
    orders.forEach(o => {
      const ym = ymOf(o.created_at || o.order_date);
      if (ym) set.add(ym);
    });
    transactions.forEach(t => {
      const ym = ymOf(t.date);
      if (ym) set.add(ym);
    });
    stocks.forEach(s => {
      const ym = ymOf(s.created_at);
      if (ym) set.add(ym);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [orders, transactions, stocks]);

  // Modals
  const [showAddWallet, setShowAddWallet] = useState(false);
  const [showTransModal, setShowTransModal] = useState<{ type: 'income' | 'expense'; wallet_id: string } | null>(null);
  const [showStatement, setShowStatement] = useState<Wallet | 'ALL' | null>(null);
  const [statementMonth, setStatementMonth] = useState<string>('all');
  const [statementFilter, setStatementFilter] = useState<'all' | 'income' | 'cost' | 'order_cost' | 'stock' | 'shipping' | 'other_expense' | 'withdraw'>('all');
  const [statementSearch, setStatementSearch] = useState('');
  const [showProfitSplit, setShowProfitSplit] = useState(false);
  const [editTx, setEditTx] = useState<{ id: string, amount: number } | null>(null);
  const [deleteTx, setDeleteTx] = useState<{ id: string } | null>(null);

  // Form
  const [newWalletName, setNewWalletName] = useState('');
  const [transAmount, setTransAmount] = useState('');
  const [transNote, setTransNote] = useState('');
  const [isProfitSplit, setIsProfitSplit] = useState(false);
  const [splitPartnerId, setSplitPartnerId] = useState('');

  // ── Fetch ─────────────────────────────────────────────────────────────────
  const fetchWallets = useCallback(async (cacheTtlMs = 0) => {
    const { data } = await fetchAllWallets(cacheTtlMs > 0 ? { cacheTtlMs } : {});
    if (!data) return;
    const currentShop = getCurrentShopSlug();
    const filtered = filterWalletsForCurrentShop(data);
    const list: Wallet[] = filtered.map((d: any) => ({
      id: d.id, name: d.name, type: d.type,
      share_percent: d.share_percent ?? 50,
      createdAt: d.created_at,
    }));
    if (list.length === 0) {
      const defId = currentShop === 'namfon' ? 'W-COMP' : `W-COMP-${currentShop}`;
      await safeInsertWithShop(supabase, 'wallets', {
        id: defId, name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP',
        share_percent: 100, created_at: new Date().toISOString(),
        shop_id: currentShop,
      });
      setWallets([{
        id: defId, name: 'ກະເປົາບໍລິສັດ', type: 'W-COMP',
        share_percent: 100, createdAt: new Date().toISOString()
      }]);
    } else {
      list.sort((a, b) => {
        if (a.type === 'W-COMP') return -1;
        if (b.type === 'W-COMP') return 1;
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      });
      setWallets(list);
    }
  }, []);

  const fetchTransactions = useCallback(async (cacheTtlMs = 0) => {
    const opts = cacheTtlMs > 0 ? { cacheTtlMs } : {};
    const [{ data, error }, { data: wData }] = await Promise.all([
      fetchAllTransactions(opts),
      fetchAllWallets(opts),
    ]);
    if (error || !data) return;
    const shopWallets = filterWalletsForCurrentShop(wData || []);
    const validWalletIds = new Set(shopWallets.map(w => w.id));
    const filteredTx = filterTransactionsForCurrentShop(data, validWalletIds);
    setTransactions(filteredTx.map((d: any) => ({
      id: d.id,
      wallet_id: d.wallet_id,
      type: d.type,
      amount: Number(d.amount) || 0,
      notes: d.notes || d.note || '',
      date: d.date || d.created_at || new Date().toISOString(),
      partner_split_id: d.partner_split_id || d.category,
    })));
  }, []);

  const fetchOrders = useCallback(async (cacheTtlMs = 0) => {
    const { data } = await fetchAllOrders(cacheTtlMs > 0 ? { cacheTtlMs } : {});
    const filtered = filterOrdersForCurrentShop(data || []);
    setOrders(filtered.map((d: any) => {
      const nums = computeOrderNumbers(d);
      return {
        id: d.id,
        customer_name: d.customer_name || 'ລູກຄ້າ',
        status: d.status || '',
        wallet_id: d.wallet || d.wallet_id || '',   // DB field is 'wallet'
        payment_method: d.payment_method || 'COD',
        deposit: nums.deposit,
        total_sales: nums.sales,
        total_cost: nums.productCost,
        shipping_cost: nums.shippingCost,
        total_expenses: nums.orderExpenses,
        total_profit: nums.profit,
        order_date: d.order_date || d.created_at || '',
        created_at: d.created_at || d.order_date || '',
        items: Array.isArray(d.items) ? d.items : [],
      };
    }));
    setLoading(false);
  }, []);

  const fetchStocks = useCallback(async (cacheTtlMs = 0) => {
    const { data } = await fetchStockRows(undefined, cacheTtlMs > 0 ? { cacheTtlMs } : {});
    setStocks(filterStocksForCurrentShop(data || []));
  }, []);

  // Realtime listeners active ONLY while Wallet tab is visible
  useEffect(() => {
    if (!isActive) return;
    fetchWallets(12_000); fetchTransactions(12_000); fetchOrders(12_000); fetchStocks(12_000);
    let localTimer: ReturnType<typeof setTimeout> | null = null;
    const onLocalOrderUpdated = () => {
      if (localTimer) clearTimeout(localTimer);
      localTimer = setTimeout(() => {
        localTimer = null;
        fetchWallets(0); fetchTransactions(0); fetchOrders(0); fetchStocks(0);
      }, 250);
    };
    window.addEventListener('local_order_updated', onLocalOrderUpdated);
    const ch = supabase.channel('wallet_v2')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => { invalidateOrderFetchCache('wallets'); fetchWallets(0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => { invalidateOrderFetchCache('transactions'); fetchTransactions(0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { invalidateOrderFetchCache('orders'); fetchOrders(0); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, () => { invalidateOrderFetchCache('stocks'); fetchStocks(0); })
      .subscribe();
    return () => {
      if (localTimer) clearTimeout(localTimer);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
      supabase.removeChannel(ch);
    };
  }, [isActive, fetchWallets, fetchTransactions, fetchOrders, fetchStocks]);

  // ── Wallet stats (all-time balance + monthly in/out, 0% double-counting) ──
  function getWalletStats(wallet: Wallet, month: string) {
    let bal = 0, inAmt = 0, outAmt = 0, cap = 0, withdrawAmt = 0;

    // 1. From manual transactions (excluding legacy #STOCK# duplicates)
    transactions.forEach(t => {
      if (isLegacyStockPurchaseTx(t)) return;
      let amountToAdd = 0;
      let amountToSub = 0;
      let isIncome = false;
      let isWithdraw = false;

      if (t.wallet_id === wallet.id) {
        if (t.type === 'income') {
          amountToAdd = t.amount;
          isIncome = true;
        } else {
          amountToSub = t.amount;
          isWithdraw = isWithdrawalOrDividendTx(t);
        }
      } else if (t.type === 'profit_split' && t.partner_split_id === wallet.id) {
        amountToAdd = t.amount;
        isIncome = true;
      } else {
        return;
      }

      const tYm = ymOf(t.date);
      const pastOrCurrent = month === 'all' || (tYm && tYm <= month);
      const isCurrent = month === 'all' || tYm === month;

      if (isIncome) {
        if (pastOrCurrent) bal += amountToAdd;
        if (isCurrent) { inAmt += amountToAdd; if (!t.notes?.includes('ຄືນທຶນ')) cap += amountToAdd; }
      } else {
        if (pastOrCurrent) bal -= amountToSub;
        if (isCurrent) {
          if (isWithdraw) withdrawAmt += amountToSub;
          else outAmt += amountToSub;
        }
      }
    });

    // 2. From active orders (and cancelled orders with retained cost/deposit)
    orders.forEach(o => {
      if (wallet.type === 'partner') return;
      if (!orderBelongsTo(wallet, o.wallet_id)) return;
      const income = orderIncome(o);
      const cost = o.total_cost + o.shipping_cost + o.total_expenses;
      if (o.status === 'ຍົກເລີກອໍເດີ' && income === 0 && cost === 0) return;
      const oYm = ymOf(o.created_at || o.order_date);
      const pastOrCurrent = month === 'all' || (oYm && oYm <= month);
      const isCurrent = month === 'all' || oYm === month;
      if (pastOrCurrent) { bal += income; bal -= cost; }
      if (isCurrent) { inAmt += income; outAmt += cost; }
    });

    // 3. From unsold warehouse stock (invested via main company wallet W-COMP)
    if (wallet.type === 'W-COMP') {
      stocks.forEach(s => {
        const sNums = computeStockItemNumbers(s);
        if (sNums.totalCost <= 0) return;
        const sYm = ymOf(s.created_at) || new Date().toISOString().slice(0, 7);
        const pastOrCurrent = month === 'all' || (sYm && sYm <= month);
        const isCurrent = month === 'all' || sYm === month;
        if (pastOrCurrent) bal -= sNums.totalCost;
        if (isCurrent) outAmt += sNums.totalCost;
      });
    }

    return { bal, in: inAmt, out: outAmt, capital: cap, withdraw: withdrawAmt };
  }

  const totalBalance = useMemo(() =>
    wallets.filter(w => w.type !== 'partner').reduce((sum, w) => sum + getWalletStats(w, 'all').bal, 0),
    [wallets, transactions, orders, stocks]  // eslint-disable-line
  );

  const periodActiveOrders = useMemo(() =>
    orders.filter(o => {
      if (
        o.status === 'ຍົກເລີກອໍເດີ' &&
        o.total_cost === 0 &&
        o.shipping_cost === 0 &&
        o.total_expenses === 0 &&
        o.deposit === 0
      ) {
        return false;
      }
      if (monthFilter === 'all') return true;
      return ymOf(o.created_at || o.order_date) === monthFilter;
    }),
    [orders, monthFilter]
  );

  const totalRevenue = useMemo(() =>
    periodActiveOrders.reduce((s, o) => s + (o.total_sales || 0), 0),
    [periodActiveOrders]
  );

  // Unified Total Company Cost + exact category breakdown (Order Product + Unsold Stock + Shipping + Other Expenses)
  const costBreakdown = useMemo(() => {
    let orderProductCost = 0;
    let orderShippingCost = 0;
    let orderExtraExpenses = 0;
    periodActiveOrders.forEach(o => {
      orderProductCost += o.total_cost || 0;
      orderShippingCost += o.shipping_cost || 0;
      orderExtraExpenses += o.total_expenses || 0;
    });

    const unsoldStockCost = stocks.reduce((s, st) => {
      const sNums = computeStockItemNumbers(st);
      if (sNums.totalCost <= 0) return s;
      if (monthFilter !== 'all') {
        const sYm = ymOf(st.created_at) || new Date().toISOString().slice(0, 7);
        if (sYm !== monthFilter) return s;
      }
      return s + sNums.totalCost;
    }, 0);

    const generalExpenses = transactions
      .filter(t => {
        if (!isCompanyOperatingExpenseTx(t)) return false;
        if (monthFilter !== 'all' && ymOf(t.date) !== monthFilter) return false;
        return true;
      })
      .reduce((s, t) => s + t.amount, 0);

    const otherExpenses = orderExtraExpenses + generalExpenses;
    const total = orderProductCost + unsoldStockCost + orderShippingCost + otherExpenses;

    return {
      orderProductCost,
      unsoldStockCost,
      orderShippingCost,
      otherExpenses,
      total,
    };
  }, [periodActiveOrders, stocks, transactions, monthFilter]);

  const totalCompanyCost = costBreakdown.total;

  const totalDividends = useMemo(() =>
    transactions.filter(t => {
      if (!isWithdrawalOrDividendTx(t)) return false;
      if (monthFilter !== 'all' && ymOf(t.date) !== monthFilter) return false;
      return true;
    }).reduce((s, t) => s + t.amount, 0),
    [transactions, monthFilter]);

  const netProfit = totalRevenue - totalCompanyCost;

  const pctMetrics = useMemo(() => {
    const revBase = totalRevenue > 0 ? totalRevenue : 0;
    const costBase = totalCompanyCost > 0 ? totalCompanyCost : 0;
    const costPct = revBase > 0 ? (totalCompanyCost / revBase) * 100 : (totalCompanyCost > 0 ? 100 : 0);
    const profitPct = revBase > 0 ? (netProfit / revBase) * 100 : 0;
    const dividendPct = revBase > 0 ? (totalDividends / revBase) * 100 : 0;

    return {
      costPct,
      profitPct,
      dividendPct,
      orderProductPct: costBase > 0 ? (costBreakdown.orderProductCost / costBase) * 100 : 0,
      unsoldStockPct: costBase > 0 ? (costBreakdown.unsoldStockCost / costBase) * 100 : 0,
      shippingPct: costBase > 0 ? (costBreakdown.orderShippingCost / costBase) * 100 : 0,
      otherExpPct: costBase > 0 ? (costBreakdown.otherExpenses / costBase) * 100 : 0,
    };
  }, [totalRevenue, totalCompanyCost, netProfit, totalDividends, costBreakdown]);

  // Helper to open Statement modal cleanly (for single wallet or ALL wallets)
  const openHistoryModal = (
    target: Wallet | 'ALL',
    presetFilter: 'all' | 'income' | 'cost' | 'order_cost' | 'stock' | 'shipping' | 'other_expense' | 'withdraw' = 'all'
  ) => {
    setShowStatement(target);
    setStatementMonth(monthFilter);
    setStatementFilter(presetFilter);
    setStatementSearch('');
  };

  // All-company combined stats for a month (used by the 'ALL' full-history modal)
  function getAllCompanyStats(month: string) {
    const companyWallets = wallets.filter(w => w.type !== 'partner');
    return companyWallets.reduce(
      (acc, w) => {
        const s = getWalletStats(w, month);
        return {
          bal: acc.bal + s.bal,
          in: acc.in + s.in,
          out: acc.out + s.out,
          capital: acc.capital + s.capital,
          withdraw: acc.withdraw + s.withdraw,
        };
      },
      { bal: 0, in: 0, out: 0, capital: 0, withdraw: 0 }
    );
  }

  // Unified statement rows across ALL wallets (deduplicated by row id)
  function buildAllStatement() {
    const seen = new Set<string>();
    const rows: any[] = [];
    const companyWallets = wallets.filter(w => w.type !== 'partner');
    const sourceWallets = companyWallets.length > 0 ? companyWallets : wallets;
    sourceWallets.forEach(w => {
      buildStatement(w).forEach(r => {
        if (!seen.has(r.id)) {
          seen.add(r.id);
          rows.push({ ...r, walletName: w.name });
        }
      });
    });
    rows.sort((a, b) => b.date.getTime() - a.date.getTime());
    return rows;
  }

  // ── Statement rows for a wallet ───────────────────────────────────────────
  function buildStatement(wallet: Wallet) {
    const rows: any[] = [];

    // 1. Manual transactions (excluding legacy #STOCK# duplicates)
    transactions
      .filter(t => !isLegacyStockPurchaseTx(t) && (t.wallet_id === wallet.id || (t.type === 'profit_split' && t.partner_split_id === wallet.id)))
      .forEach(t => {
        // If this is a legacy profit_split from another wallet (e.g. W-COMP) to THIS wallet
        if (t.wallet_id !== wallet.id && t.type === 'profit_split' && t.partner_split_id === wallet.id) {
          rows.push({
            id: `legacy-${t.id}`,
            date: new Date(t.date),
            kind: 'income',
            label: 'ຮັບເຂົ້າ / ປັນຜົນ (ເກົ່າ)',
            labelColor: 'text-emerald-600 dark:text-emerald-400 font-bold',
            detail: `ຮັບເງິນປັນຜົນ: ${cleanNote(t.notes)}`,
            subDetail: null,
            badges: [],
            inAmt: t.amount,
            outAmt: 0,
            depositAmt: 0,
            rawId: t.id,
            isOrder: false,
          });
          return;
        }

        let detailText = cleanNote(t.notes) || (t.type === 'income' ? 'ເຕີມທຶນ' : 'ຖອນ');
        if (t.type === 'profit_split' && t.partner_split_id && t.wallet_id === wallet.id) {
          const partner = wallets.find(w => w.id === t.partner_split_id);
          if (partner) {
            detailText = `ເບີກໃຫ້: ${partner.name}${cleanNote(t.notes) ? ` (${cleanNote(t.notes)})` : ''}`;
          }
        }

        rows.push({
          id: `t-${t.id}`,
          date: new Date(t.date),
          kind: t.type,
          label: t.type === 'income' ? 'ຮັບເຂົ້າ / ເຕີມທຶນ'
            : t.type === 'profit_split' ? 'ປັນຜົນຮຸ້ນສ່ວນ'
            : t.type === 'withdraw' ? 'ຖອນເງິນ'
            : 'ຕົ້ນທຶນ / ລາຍຈ່າຍ',
          labelColor: t.type === 'income' ? 'text-emerald-600 dark:text-emerald-400 font-bold'
            : t.type === 'profit_split' ? 'text-amber-600 dark:text-amber-400 font-bold'
            : t.type === 'withdraw' ? 'text-amber-600 dark:text-amber-400 font-bold'
            : 'text-slate-600 dark:text-slate-400',
          detail: detailText,
          subDetail: null,
          badges: [],
          inAmt: t.type === 'income' ? t.amount : 0,
          outAmt: t.type !== 'income' ? t.amount : 0,
          depositAmt: 0,
          rawId: t.id,
          isOrder: false,
        });
      });

    // 2. Active Orders (and cancelled orders with retained cost/deposit)
    orders.forEach(o => {
      if (!orderBelongsTo(wallet, o.wallet_id)) return;

      const income = orderIncome(o);
      const cost = o.total_cost + o.shipping_cost + o.total_expenses;
      if (o.status === 'ຍົກເລີກອໍເດີ' && income === 0 && cost === 0) return;
      if (income === 0 && cost === 0) return;

      const dateStr = o.created_at || o.order_date;
      const d = dateStr ? new Date(dateStr) : new Date();
      const itemsStr = o.items.map((i: any) => `${i.name} (x${i.qty})`).join(', ');

      // Determine income display breakdown
      const isFullPayment = o.status === 'ໄດ້ຮັບເງິນແລ້ວ'
        || o.status === 'ປິດບິນແລ້ວ'
        || o.payment_method === 'ຈ່າຍແລ້ວ';

      const badges: any[] = [];
      if (o.status) {
        const isGreen = o.status === 'ໄດ້ຮັບເງິນແລ້ວ' || o.status === 'ປິດບິນແລ້ວ';
        badges.push({
          text: o.status,
          cls: isGreen ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
            : 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30',
        });
      }
      if (cost > 0) {
        badges.push({ text: 'ຕົ້ນທຶນບໍລິສັດ', cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/30' });
      }

      rows.push({
        id: `o-${o.id}`,
        date: d,
        kind: 'order',
        label: 'ບິນອໍເດີ',
        labelColor: 'text-blue-600 dark:text-blue-400 font-bold',
        detail: o.customer_name || 'ລູກຄ້າທົ່ວໄປ',
        orderCode: `#${o.id.slice(-8)}`,
        subDetail: itemsStr,
        badges,
        inAmt: income,
        outAmt: cost,
        productCost: o.total_cost,
        shippingCost: o.shipping_cost,
        orderExtraExpense: o.total_expenses,
        depositAmt: o.deposit,
        isFullPayment,
        rawId: o.id,
        isOrder: true,
        totalSales: o.total_sales,
      });
    });

    // 3. Unsold Warehouse Stock (for W-COMP)
    if (wallet.type === 'W-COMP') {
      stocks.forEach(s => {
        const sNums = computeStockItemNumbers(s);
        if (sNums.totalCost <= 0) return;
        const d = s.created_at ? new Date(s.created_at) : new Date();
        rows.push({
          id: `st-${s.id}`,
          date: isNaN(d.getTime()) ? new Date() : d,
          kind: 'stock',
          label: 'ຕົ້ນທຶນສິນຄ້າສະຕັອກ',
          labelColor: 'text-rose-600 dark:text-rose-400 font-bold',
          detail: `📦 ສະຕັອກ: ${sNums.itemName || 'ສິນຄ້າໃນສາງ'}`,
          subDetail: `ຄົງເຫຼືອໃນສາງ ${sNums.quantity} ຊິ້ນ × ${fmt(sNums.costPrice)} ₭`,
          badges: [
            {
              text: 'ຕົ້ນທຶນສະຕັອກ',
              cls: 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-500/30',
            },
          ],
          inAmt: 0,
          outAmt: sNums.totalCost,
          depositAmt: 0,
          rawId: s.id,
          isOrder: false,
          isStock: true,
        });
      });
    }

    rows.sort((a, b) => b.date.getTime() - a.date.getTime());
    return rows;
  }

  // ── Handlers ──────────────────────────────────────────────────────────────
  const [submittingWalletAction, setSubmittingWalletAction] = useState(false);

  const escapeHtml = (str: string) =>
    String(str || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

  const handleAddWallet = async () => {
    if (!newWalletName.trim() || submittingWalletAction) return;
    setSubmittingWalletAction(true);
    try {
      const currentShop = getCurrentShopSlug();
      const newWallet = {
        id: `W-${Date.now()}`, name: newWalletName.trim(),
        type: 'partner' as const, share_percent: 50, created_at: new Date().toISOString(),
        shop_id: currentShop,
      };
      
      // Optimistic update
      setWallets(prev => [...prev, {
        id: newWallet.id, name: newWallet.name, type: newWallet.type,
        share_percent: newWallet.share_percent, createdAt: newWallet.created_at
      }]);

      await safeInsertWithShop(supabase, 'wallets', newWallet);
      setNewWalletName('');
      setShowAddWallet(false);
    } finally {
      setSubmittingWalletAction(false);
    }
  };

  const handleSaveTransaction = async () => {
    if (!transAmount || !showTransModal || submittingWalletAction) return;
    const numAmt = Number(transAmount);
    if (isNaN(numAmt) || numAmt <= 0) {
      Swal.fire({
        icon: 'warning',
        title: 'ກະລຸນາປ້ອນຈຳນວນເງິນ',
        confirmButtonText: 'ຕົກລົງ',
        confirmButtonColor: '#f59e0b',
        customClass: { popup: 'rounded-[24px]', confirmButton: 'rounded-xl px-6 py-2 font-bold' }
      });
      return;
    }

    setSubmittingWalletAction(true);
    const currentShop = getCurrentShopSlug();
    const txType = showTransModal.type === 'income' ? 'income'
      : isProfitSplit ? 'profit_split' : 'withdraw';
    const note = transNote || (showTransModal.type === 'income' ? 'ເຕີມທຶນ' : 'ຖອນເງິນ');
    const isIncome = showTransModal.type === 'income';
    const partner = isProfitSplit ? wallets.find(w => w.id === splitPartnerId) : null;
    const nowStr = new Date().toISOString();
    
    // Optimistic Update
    const tempTx: Transaction = {
      id: `temp-${Date.now()}`,
      wallet_id: showTransModal.wallet_id, 
      type: txType as any,
      amount: numAmt, 
      notes: `${note} [SHOP:${currentShop}]`, 
      date: nowStr,
      partner_split_id: isProfitSplit ? splitPartnerId : undefined
    };
    
    const newTxs: Transaction[] = [tempTx];
    setTransactions(prev => [...newTxs, ...prev]);
    
    const insertData: any[] = [{
      wallet_id: showTransModal.wallet_id, 
      type: txType,
      amount: numAmt, 
      notes: `${note} [SHOP:${currentShop}]`, 
      date: nowStr,
      category: isProfitSplit ? splitPartnerId : null,
      shop_id: currentShop,
    }];
    
    // Close modal & reset inputs
    setShowTransModal(null);
    setTransAmount('');
    setTransNote('');
    setIsProfitSplit(false);
    setSplitPartnerId('');

    try {
      // Save to Database
      await safeInsertWithShop(supabase, 'transactions', insertData);
    } finally {
      setSubmittingWalletAction(false);
    }

    // Show beautiful success notification
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    Swal.fire({
      icon: 'success',
      title: isIncome ? 'ຢືນຢັນເຕີມເງິນສຳເລັດ! 🎉' : isProfitSplit ? 'ຢືນຢັນເບີກປັນຜົນສຳເລັດ! 🎉' : 'ຢືນຢັນຖອນເງິນສຳເລັດ! 🎉',
      html: `
        <div style="font-size: 15px; margin-top: 10px; color: ${isDark ? '#cbd5e1' : '#475569'}; line-height: 1.6;">
          <div style="margin-bottom: 6px;">
            ຈຳນວນເງິນ: <b style="font-size: 22px; color: ${isIncome ? '#10b981' : '#f43f5e'}; font-family: monospace;">
              ${isIncome ? '+' : '-'}${fmt(numAmt)} ₭
            </b>
          </div>
          ${partner ? `<div style="font-size: 13px; color: ${isDark ? '#5eead4' : '#0f766e'}; font-weight: bold; margin-bottom: 4px;">👤 ຮຸ້ນສ່ວນ: ${escapeHtml(partner.name)}</div>` : ''}
          ${note ? `<div style="font-size: 13px; color: ${isDark ? '#94a3b8' : '#64748b'};">📝 ໝາຍເຫດ: ${escapeHtml(note)}</div>` : ''}
        </div>
      `,
      confirmButtonText: 'ຕົກລົງ',
      confirmButtonColor: '#0d9488',
      timer: 3000,
      timerProgressBar: true,
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      customClass: {
        popup: 'rounded-[28px] shadow-2xl p-6 border border-slate-200 dark:border-white/10',
        title: 'text-xl font-black text-slate-800 dark:text-white',
        confirmButton: 'rounded-xl px-7 py-2.5 font-bold shadow-md cursor-pointer'
      }
    });
  };

  const handleEditWallet = async (wallet: Wallet) => {
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const { value: newName } = await Swal.fire({
      title: 'ປ່ຽນຊື່ຮຸ້ນສ່ວນ',
      input: 'text',
      inputValue: wallet.name,
      showCancelButton: true,
      confirmButtonText: 'ບັນທຶກ',
      cancelButtonText: 'ຍົກເລີກ',
      confirmButtonColor: '#0d9488',
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      customClass: { popup: 'rounded-2xl' },
    });
    if (newName && newName.trim() && newName.trim() !== wallet.name) {
      await supabase.from('wallets').update({ name: newName.trim() }).eq('id', wallet.id);
      setWallets(prev => prev.map(w => w.id === wallet.id ? { ...w, name: newName.trim() } : w));
    }
  };

  const handleDeleteWallet = async (wallet: Wallet) => {
    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
    const res = await Swal.fire({
      icon: 'warning',
      titleText: `ລຶບກະເປົາຮຸ້ນສ່ວນ "${wallet.name}"?`,
      text: 'ລາຍການຕ່າງໆຂອງກະເປົານີ້ຈະຖືກລຶບນຳ',
      showCancelButton: true,
      confirmButtonText: 'ລຶບເລີຍ',
      cancelButtonText: 'ຍົກເລີກ',
      confirmButtonColor: '#e11d48',
      background: isDark ? '#0f172a' : '#ffffff',
      color: isDark ? '#f8fafc' : '#0f172a',
      customClass: { popup: 'rounded-2xl' },
    });
    if (res.isConfirmed) {
      await supabase.from('wallets').delete().eq('id', wallet.id);
      await supabase.from('transactions').delete().eq('wallet_id', wallet.id);
      await supabase.from('transactions').delete().eq('category', wallet.id).eq('type', 'profit_split');
      setWallets(prev => prev.filter(w => w.id !== wallet.id));
      setTransactions(prev => prev.filter(t => t.wallet_id !== wallet.id && t.partner_split_id !== wallet.id));
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="animate-fadeIn font-sans px-2.5 sm:px-0 space-y-3.5 sm:space-y-5">
      {/* ══ Top Balance & Summary Card (Luxury FinTech Overview with % Breakdown & Full History) ══ */}
      <section className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-[0_6px_24px_-8px_rgba(15,23,42,0.08)] overflow-hidden">
        {/* ── Dark FinTech Hero Header ── */}
        <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-[#102438] to-slate-900 dark:from-[#0f2538] dark:via-[#14203d] dark:to-[#1a1638] p-4 sm:p-5 text-white">
          <div className="pointer-events-none absolute -top-12 -right-12 w-48 h-48 rounded-full bg-teal-400/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-14 -left-10 w-40 h-40 rounded-full bg-indigo-500/20 blur-3xl" />

          {/* Top Row: Label + Action Pills */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <div className="w-6 h-6 rounded-lg bg-teal-400/20 border border-teal-300/30 flex items-center justify-center text-teal-300 shrink-0">
                <WalletIcon className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold text-slate-200 truncate">
                ຍອດເງິນລວມທັງໝົດ
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/12 text-teal-200 border border-white/15">
                {fmtMonthLao(monthFilter)}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowProfitSplit(true)}
                className="h-8 px-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 text-white text-[11.5px] font-bold transition-all active:scale-95 cursor-pointer inline-flex items-center gap-1 backdrop-blur-sm"
              >
                <Users className="w-3.5 h-3.5 text-teal-300 shrink-0" />
                <span>ແບ່ງຮຸ້ນ</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAddWallet(true)}
                className="h-8 px-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-white text-[11.5px] font-bold transition-all active:scale-95 cursor-pointer inline-flex items-center gap-1 shadow-sm shadow-teal-500/30"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                <span>ກະເປົາ</span>
              </button>
            </div>
          </div>

          {/* Hero Balance + Quick All-History CTA */}
          <div className="relative z-10 mt-3.5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-teal-400 font-black text-lg sm:text-xl">₭</span>
                <span
                  className={`text-[30px] sm:text-[38px] font-black tabular-nums tracking-tight leading-none ${
                    totalBalance < 0 ? 'text-rose-300' : 'text-white'
                  }`}
                >
                  {fmt(totalBalance)}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-2 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-400/25 px-2 py-0.5 rounded-full">
                  <TrendingUp className="w-3 h-3" />
                  ກຳໄລ {pctMetrics.profitPct >= 0 ? '+' : ''}{pctMetrics.profitPct.toFixed(1)}%
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-200 bg-rose-500/15 border border-rose-400/25 px-2 py-0.5 rounded-full">
                  ຕົ້ນທຶນ {pctMetrics.costPct.toFixed(1)}%
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 bg-white/10 px-2 py-0.5 rounded-full">
                  {periodActiveOrders.length} ອໍເດີ
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-40">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-teal-300" />
                <select
                  value={monthFilter === 'all' ? 'all' : monthFilter}
                  onChange={e => setMonthFilter(e.target.value)}
                  className="w-full h-9 appearance-none bg-white/12 hover:bg-white/18 border border-white/20 rounded-xl pl-8 pr-7 text-xs font-bold text-white outline-none cursor-pointer transition-colors"
                >
                  <option value="all" className="text-slate-900">ທຸກເດືອນ</option>
                  {allAvailableMonths.map(ym => (
                    <option key={ym} value={ym} className="text-slate-900">
                      {fmtMonthLao(ym)}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-300" />
              </div>

              <button
                type="button"
                onClick={() => openHistoryModal('ALL', 'all')}
                className="h-9 px-3.5 rounded-xl bg-white text-slate-900 hover:bg-teal-50 text-xs font-extrabold transition-all active:scale-95 cursor-pointer inline-flex items-center gap-1.5 shadow-sm shrink-0"
              >
                <History className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <span>ປະຫວັດທັງໝົດ</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Financial Proportion Body (Percentage Cards + Cost Breakdown) ── */}
        <div className="p-3.5 sm:p-5 space-y-3.5">
          {/* 4 Metric Cards with Exact % Badges & Mini Bars */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {/* 1. Sales */}
            <button
              type="button"
              onClick={() => openHistoryModal('ALL', 'income')}
              className="text-left rounded-2xl p-3 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-blue-50/60 dark:hover:bg-blue-500/10 border border-slate-200/75 dark:border-slate-700/70 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">ຍອດຂາຍລວມ</span>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-blue-100/90 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 tabular-nums shrink-0">
                  {totalRevenue > 0 ? '100%' : '0%'}
                </span>
              </div>
              <div className="text-[14px] sm:text-[15px] font-black text-blue-600 dark:text-blue-400 tabular-nums mt-1.5 truncate">
                {fmt(totalRevenue)} ₭
              </div>
              <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden mt-2">
                <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full transition-all duration-500" style={{ width: totalRevenue > 0 ? '100%' : '0%' }} />
              </div>
            </button>

            {/* 2. Unified Company Cost */}
            <button
              type="button"
              onClick={() => openHistoryModal('ALL', 'cost')}
              className="text-left rounded-2xl p-3 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-rose-50/60 dark:hover:bg-rose-500/10 border border-slate-200/75 dark:border-slate-700/70 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">ຕົ້ນທຶນລວມ</span>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 tabular-nums shrink-0">
                  {pctMetrics.costPct.toFixed(1)}%
                </span>
              </div>
              <div className="text-[14px] sm:text-[15px] font-black text-rose-600 dark:text-rose-400 tabular-nums mt-1.5 truncate">
                -{fmt(totalCompanyCost)} ₭
              </div>
              <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-gradient-to-r from-rose-500 to-pink-500 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, pctMetrics.costPct))}%` }}
                />
              </div>
            </button>

            {/* 3. Net Profit */}
            <button
              type="button"
              onClick={() => openHistoryModal('ALL', 'all')}
              className="text-left rounded-2xl p-3 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-emerald-50/60 dark:hover:bg-emerald-500/10 border border-slate-200/75 dark:border-slate-700/70 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">ກຳໄລສຸດທິ</span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                  netProfit >= 0
                    ? 'bg-emerald-100/90 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                }`}>
                  {netProfit >= 0 ? '+' : ''}{pctMetrics.profitPct.toFixed(1)}%
                </span>
              </div>
              <div className={`text-[14px] sm:text-[15px] font-black tabular-nums mt-1.5 truncate ${
                netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
              }`}>
                {netProfit >= 0 ? '+' : ''}{fmt(netProfit)} ₭
              </div>
              <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden mt-2">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    netProfit >= 0
                      ? 'bg-gradient-to-r from-emerald-400 to-teal-500'
                      : 'bg-gradient-to-r from-rose-500 to-red-600'
                  }`}
                  style={{ width: `${Math.min(100, Math.abs(pctMetrics.profitPct))}%` }}
                />
              </div>
            </button>

            {/* 4. Dividends / Withdrawals */}
            <button
              type="button"
              onClick={() => openHistoryModal('ALL', 'withdraw')}
              className="text-left rounded-2xl p-3 bg-slate-50/90 dark:bg-slate-800/60 hover:bg-amber-50/60 dark:hover:bg-amber-500/10 border border-slate-200/75 dark:border-slate-700/70 transition-all active:scale-[0.98] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">ເບີກປັນຜົນ</span>
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-amber-100/90 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                  {pctMetrics.dividendPct.toFixed(1)}%
                </span>
              </div>
              <div className="text-[14px] sm:text-[15px] font-black text-amber-600 dark:text-amber-400 tabular-nums mt-1.5 truncate">
                -{fmt(totalDividends)} ₭
              </div>
              <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-orange-500 rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, pctMetrics.dividendPct))}%` }}
                />
              </div>
            </button>
          </div>

          {/* ── Cost Structure Breakdown Bar + % Pills ── */}
          <div className="rounded-2xl bg-slate-50/85 dark:bg-slate-800/45 border border-slate-200/70 dark:border-slate-700/70 p-3 sm:p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                <PieChart className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                <span>ສັດສ່ວນຕົ້ນທຶນບໍລິສັດ</span>
              </div>
              <button
                type="button"
                onClick={() => openHistoryModal('ALL', 'cost')}
                className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>ເບິ່ງປະຫວັດ</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Multi-segment proportion bar */}
            <div className="w-full h-2.5 bg-slate-200/80 dark:bg-slate-700/80 rounded-full overflow-hidden flex gap-0.5">
              {costBreakdown.total > 0 ? (
                <>
                  {pctMetrics.orderProductPct > 0 && (
                    <div
                      className="h-full bg-rose-500 transition-all duration-500"
                      style={{ width: `${pctMetrics.orderProductPct}%` }}
                      title={`ສິນຄ້າອໍເດີ ${pctMetrics.orderProductPct.toFixed(1)}%`}
                    />
                  )}
                  {pctMetrics.unsoldStockPct > 0 && (
                    <div
                      className="h-full bg-teal-500 transition-all duration-500"
                      style={{ width: `${pctMetrics.unsoldStockPct}%` }}
                      title={`ສິນຄ້າສະຕັອກ ${pctMetrics.unsoldStockPct.toFixed(1)}%`}
                    />
                  )}
                  {pctMetrics.shippingPct > 0 && (
                    <div
                      className="h-full bg-sky-500 transition-all duration-500"
                      style={{ width: `${pctMetrics.shippingPct}%` }}
                      title={`ຄ່າສົ່ງ ${pctMetrics.shippingPct.toFixed(1)}%`}
                    />
                  )}
                  {pctMetrics.otherExpPct > 0 && (
                    <div
                      className="h-full bg-amber-500 transition-all duration-500"
                      style={{ width: `${pctMetrics.otherExpPct}%` }}
                      title={`ລາຍຈ່າຍອື່ນໆ ${pctMetrics.otherExpPct.toFixed(1)}%`}
                    />
                  )}
                </>
              ) : (
                <div className="h-full w-full bg-slate-200 dark:bg-slate-700" />
              )}
            </div>

            {/* 4 Interactive Breakdown Chips */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                {
                  label: 'ສິນຄ້າອໍເດີ',
                  amount: costBreakdown.orderProductCost,
                  pct: pctMetrics.orderProductPct,
                  dot: 'bg-rose-500',
                  badgeCls: 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/15',
                  filter: 'order_cost' as const,
                },
                {
                  label: 'ສິນຄ້າສະຕັອກ',
                  amount: costBreakdown.unsoldStockCost,
                  pct: pctMetrics.unsoldStockPct,
                  dot: 'bg-teal-500',
                  badgeCls: 'text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15',
                  filter: 'stock' as const,
                },
                {
                  label: 'ຄ່າສົ່ງ',
                  amount: costBreakdown.orderShippingCost,
                  pct: pctMetrics.shippingPct,
                  dot: 'bg-sky-500',
                  badgeCls: 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/15',
                  filter: 'shipping' as const,
                },
                {
                  label: 'ລາຍຈ່າຍອື່ນໆ',
                  amount: costBreakdown.otherExpenses,
                  pct: pctMetrics.otherExpPct,
                  dot: 'bg-amber-500',
                  badgeCls: 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15',
                  filter: 'other_expense' as const,
                },
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => openHistoryModal('ALL', item.filter)}
                  className="text-left rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/70 dark:border-slate-700/70 px-2.5 py-2 hover:border-slate-300 dark:hover:border-slate-600 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold text-slate-600 dark:text-slate-300 truncate">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${item.dot}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${item.badgeCls}`}>
                      {item.pct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white tabular-nums mt-1 truncate">
                    {fmt(item.amount)} ₭
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ══ Wallet Cards Grid ══ */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-400 text-sm gap-3">
          <div className="w-7 h-7 border-2 border-slate-200 border-t-teal-600 rounded-full animate-spin" />
          <p className="font-medium text-slate-500">ກຳລັງໂຫຼດຂໍ້ມູນກະເປົາ...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
          {wallets.map(wallet => {
            const stats = getWalletStats(wallet, monthFilter);
            const isMain = wallet.type === 'W-COMP';
            const isPartner = wallet.type === 'partner';
            return (
              <motion.div
                key={wallet.id}
                layout
                className="rounded-2xl p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300/90 dark:hover:border-slate-700 transition-colors duration-200 flex flex-col justify-between shadow-[0_1px_3px_rgba(15,23,42,0.04)]"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex justify-between items-center gap-2 mb-3.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isMain ? (
                        <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                          <WalletIcon className="w-[18px] h-[18px] stroke-[2]" />
                        </div>
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 font-bold text-sm shrink-0">
                          {wallet.name.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-[15px] sm:text-base font-bold leading-tight text-slate-900 dark:text-white truncate">
                          {wallet.name}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 truncate">
                          {isMain ? 'ກະເປົາຫຼັກຂອງບໍລິສັດ' : `ຮຸ້ນສ່ວນ (${wallet.share_percent ?? 50}%)`}
                        </p>
                      </div>
                    </div>

                    {isMain ? (
                      <span className="inline-flex items-center gap-1 text-[10.5px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2.5 py-1 rounded-full font-semibold shrink-0">
                        <Building2 className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                        <span>ບໍລິສັດ</span>
                      </span>
                    ) : (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditWallet(wallet)}
                          className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          title="ແກ້ໄຂຊື່"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteWallet(wallet)}
                          className="w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                          title="ລຶບ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Balance Display (Hero inside card) */}
                  <div className="mb-3.5">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {isPartner ? 'ຍອດເບິກໄປແລ້ວ' : 'ຍອດເງິນຄົງເຫຼືອ'}
                    </span>
                    <div className="flex items-baseline gap-1 mt-1">
                      <span
                        className={`text-[26px] sm:text-[28px] font-extrabold tabular-nums tracking-tight leading-none ${
                          stats.bal >= 0
                            ? 'text-slate-900 dark:text-white'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {fmt(stats.bal)}
                      </span>
                      <span className="text-sm font-bold text-slate-400 dark:text-slate-500">₭</span>
                    </div>
                  </div>

                  {/* Clean Financial Breakdown */}
                  {!isPartner ? (
                    <div className="grid grid-cols-3 divide-x divide-slate-200/75 dark:divide-slate-700/70 rounded-xl bg-slate-50/85 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 py-2.5 mb-3.5">
                      {/* In */}
                      <div className="px-2.5 min-w-0">
                        <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-0.5 truncate">
                          <ArrowDownLeft className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="truncate">ຮັບເຂົ້າ</span>
                        </span>
                        <span
                          className="block text-xs sm:text-[13px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 truncate"
                          title={`+${fmt(stats.in)} ₭`}
                        >
                          +{fmt(stats.in)}
                        </span>
                      </div>

                      {/* Out */}
                      <div className="px-2.5 min-w-0">
                        <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-0.5 truncate">
                          <ArrowUpRight className="w-3 h-3 text-rose-500 dark:text-rose-400 shrink-0" />
                          <span className="truncate">ຈ່າຍ/ທຶນ</span>
                        </span>
                        <span
                          className="block text-xs sm:text-[13px] font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5 truncate"
                          title={`-${fmt(stats.out)} ₭`}
                        >
                          -{fmt(stats.out)}
                        </span>
                      </div>

                      {/* Withdraw */}
                      <div className="px-2.5 min-w-0">
                        <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-0.5 truncate">
                          <Coins className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">ຖອນ/ປັນ</span>
                        </span>
                        <span
                          className="block text-xs sm:text-[13px] font-bold text-slate-700 dark:text-slate-200 tabular-nums mt-0.5 truncate"
                          title={`-${fmt(stats.withdraw)} ₭`}
                        >
                          -{fmt(stats.withdraw)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50/85 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 px-3 py-2.5 mb-3.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>ເບິກ/ປັນຜົນ:</span>
                      </span>
                      <span className="text-xs sm:text-[13px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{fmt(stats.in)} ₭
                      </span>
                    </div>
                  )}
                </div>

                {/* Unified Cohesive Action Buttons */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                  {isMain ? (
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => setShowTransModal({ type: 'income', wallet_id: wallet.id })}
                        className="h-9 sm:h-10 flex items-center justify-center gap-1 px-2 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white transition-all active:scale-[0.98] cursor-pointer"
                        title="ເຕີມທຶນ / ຍົກມາ"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.2] shrink-0" />
                        <span className="truncate">ເຕີມທຶນ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowTransModal({ type: 'expense', wallet_id: wallet.id })}
                        className="h-9 sm:h-10 flex items-center justify-center gap-1 px-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200/75 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all active:scale-[0.98] cursor-pointer"
                        title="ຖອນເງິນ / ປັນຜົນ"
                      >
                        <Minus className="w-3.5 h-3.5 stroke-[2.2] shrink-0 text-rose-500" />
                        <span className="truncate">ຖອນ/ປັນ</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => openHistoryModal(wallet, 'all')}
                        className="h-9 sm:h-10 flex items-center justify-center gap-1.5 px-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200/75 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all active:scale-[0.98] cursor-pointer"
                        title="ເບິ່ງປະຫວັດບັນຊີ"
                      >
                        <History className="w-3.5 h-3.5 stroke-[2] shrink-0 text-teal-600 dark:text-teal-400" />
                        <span className="truncate">ປະຫວັດ</span>
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const mainWalletId = wallets.find(w => w.type === 'W-COMP')?.id || 'W-COMP';
                          setShowTransModal({ type: 'expense', wallet_id: mainWalletId });
                          setIsProfitSplit(true);
                          setSplitPartnerId(wallet.id);
                        }}
                        className="h-9 sm:h-10 flex items-center justify-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-700 dark:bg-teal-500 dark:hover:bg-teal-400 text-white transition-all active:scale-[0.98] cursor-pointer"
                      >
                        <Coins className="w-3.5 h-3.5 stroke-[2] shrink-0" />
                        <span>ເບີກປັນຜົນ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openHistoryModal(wallet, 'all')}
                        className="h-9 sm:h-10 flex items-center justify-center gap-1.5 px-2.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200/75 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all active:scale-[0.98] cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 stroke-[2] shrink-0 text-teal-600 dark:text-teal-400" />
                        <span>ປະຫວັດ</span>
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* ════════ MODALS ════════ */}

      {/* Add Wallet */}
      {showAddWallet && (
        <BaseModal isOpen onClose={() => setShowAddWallet(false)}
          title={<h3 className="text-lg font-bold text-slate-900 dark:text-white">ສ້າງກະເປົາ / ເພີ່ມຫຸ້ນສ່ວນ</h3>}
          maxWidth="max-w-sm" width="w-full" bodyClassName="p-6 bg-white dark:bg-slate-900"
        >
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">ຊື່ກະເປົາ</label>
          <input autoFocus type="text" value={newWalletName}
            onChange={e => setNewWalletName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAddWallet()}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white mb-4 outline-none focus:border-teal-500 text-base"
            placeholder="ເຊັ່ນ: ສົມຊາຍ"
          />
          <div className="flex gap-2">
            <button onClick={() => setShowAddWallet(false)} className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-semibold text-sm border border-slate-200 dark:border-white/10">ຍົກເລີກ</button>
            <button onClick={handleAddWallet} className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm">ສ້າງ</button>
          </div>
        </BaseModal>
      )}

      {/* Income / Expense */}
      {showTransModal && (
        <BaseModal isOpen onClose={() => setShowTransModal(null)}
          title={
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {showTransModal.type === 'income' ? '💰 ເຕີມ / ຮັບເງິນ' : '💸 ຖອນເງິນ'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-normal">
                ກະເປົາ: <span className="font-semibold text-slate-800 dark:text-slate-200">{wallets.find(w => w.id === showTransModal.wallet_id)?.name}</span>
              </p>
            </div>
          }
          maxWidth="max-w-sm" width="w-full" bodyClassName="p-6 bg-white dark:bg-slate-900 space-y-4"
        >
          <input autoFocus type="text" inputMode="decimal"
            value={transAmount ? String(transAmount).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''}
            onChange={e => { const r = e.target.value.replace(/,/g, ''); if (/^\d*\.?\d*$/.test(r)) setTransAmount(r); }}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-4 text-3xl text-center text-slate-900 dark:text-white outline-none focus:border-teal-500 font-mono"
            placeholder="0"
          />
          <input type="text" value={transNote} onChange={e => setTransNote(e.target.value)}
            className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white outline-none focus:border-teal-500 text-base"
            placeholder="ໝາຍເຫດ..."
          />
          {showTransModal.type === 'expense' && wallets.find(w => w.id === showTransModal.wallet_id)?.type === 'W-COMP' && (
            <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 p-3 rounded-xl">
              <label className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400 cursor-pointer font-semibold">
                <input type="checkbox" checked={isProfitSplit} onChange={e => setIsProfitSplit(e.target.checked)} className="rounded" />
                ການເບີກປັນຜົນໃຫ້ຮຸ້ນສ່ວນ
              </label>
              {isProfitSplit && (
                <select value={splitPartnerId} onChange={e => setSplitPartnerId(e.target.value)}
                  className="w-full mt-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-slate-900 dark:text-white text-base outline-none"
                >
                  <option value="">ເລືອກຮຸ້ນສ່ວນ</option>
                  {wallets.filter(w => w.type === 'partner').map(w => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <button onClick={() => setShowTransModal(null)} className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-bold text-sm border border-slate-200 dark:border-white/10">ຍົກເລີກ</button>
            <button onClick={handleSaveTransaction}
              className={`flex-1 py-3 rounded-xl font-bold text-white text-sm ${showTransModal.type === 'income' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
            >ຢືນຢັນ</button>
          </div>
        </BaseModal>
      )}

      {/* ══ Statement Modal (Single Wallet OR Unified ALL Wallets History) ══ */}
      {showStatement && (() => {
        const isAllMode = showStatement === 'ALL';
        const allRows = isAllMode ? buildAllStatement() : buildStatement(showStatement);

        // Unique months available (newest first)
        const monthSet = new Set<string>();
        monthSet.add(new Date().toISOString().slice(0, 7));
        allRows.forEach(r => {
          const ym = ymOf(r.date.toISOString());
          if (ym) monthSet.add(ym);
        });
        const availableMonths = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
        const monthIdx = availableMonths.indexOf(statementMonth);
        const olderMonth = monthIdx >= 0 && monthIdx < availableMonths.length - 1 ? availableMonths[monthIdx + 1] : null;
        const newerMonth = monthIdx > 0 ? availableMonths[monthIdx - 1] : null;

        const monthRows = statementMonth === 'all'
          ? allRows
          : allRows.filter(r => ymOf(r.date.toISOString()) === statementMonth);

        const q = statementSearch.trim().toLowerCase();
        const rows = monthRows.filter(r => {
          if (statementFilter === 'income' && !(r.inAmt > 0)) return false;
          if (statementFilter === 'cost' && !(r.outAmt > 0 && r.kind !== 'profit_split' && r.kind !== 'withdraw')) return false;
          if (statementFilter === 'order_cost' && !(r.isOrder && (r.productCost || 0) > 0)) return false;
          if (statementFilter === 'stock' && !r.isStock) return false;
          if (statementFilter === 'shipping' && !(r.isOrder && (r.shippingCost || 0) > 0)) return false;
          if (statementFilter === 'other_expense') {
            const isGeneralExp = !r.isOrder && !r.isStock && r.outAmt > 0 && r.kind !== 'profit_split' && r.kind !== 'withdraw';
            const hasOrderExtra = r.isOrder && (r.orderExtraExpense || 0) > 0;
            if (!isGeneralExp && !hasOrderExtra) return false;
          }
          if (statementFilter === 'withdraw' && !(r.kind === 'profit_split' || r.kind === 'withdraw')) return false;
          if (q) {
            const hay = `${r.detail || ''} ${r.subDetail || ''} ${r.label || ''} ${r.orderCode || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const stmtStats = isAllMode
          ? getAllCompanyStats(statementMonth)
          : getWalletStats(showStatement, statementMonth);
        const allTimeStats = isAllMode
          ? getAllCompanyStats('all')
          : getWalletStats(showStatement, 'all');
        const totalFlow = Math.max(1, stmtStats.in + stmtStats.out + stmtStats.withdraw);
        const inFlowPct = ((stmtStats.in / totalFlow) * 100);
        const outFlowPct = (((stmtStats.out + stmtStats.withdraw) / totalFlow) * 100);

        // Group rows by day (rows are already sorted newest first)
        const todayKey = new Date().toDateString();
        const yd = new Date(); yd.setDate(yd.getDate() - 1);
        const yesterdayKey = yd.toDateString();
        const dayGroups: { key: string; label: string; date: Date; items: any[]; net: number }[] = [];
        rows.forEach(r => {
          const key = r.date.toDateString();
          let g = dayGroups[dayGroups.length - 1];
          if (!g || g.key !== key) {
            g = {
              key,
              label: key === todayKey ? 'ມື້ນີ້' : key === yesterdayKey ? 'ມື້ວານ' : LAO_WEEKDAYS[r.date.getDay()],
              date: r.date,
              items: [],
              net: 0,
            };
            dayGroups.push(g);
          }
          g.items.push(r);
          g.net += (Number(r.inAmt) || 0) - (Number(r.outAmt) || 0);
        });

        // Icon + colour per transaction kind
        const kindStyle = (row: any) => {
          if (row.isStock) return { Icon: Package, cls: 'bg-teal-50 text-teal-600 dark:bg-teal-500/15 dark:text-teal-400' };
          if (row.isOrder) return { Icon: ShoppingBag, cls: 'bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400' };
          if (row.inAmt > 0) return { Icon: ArrowDownLeft, cls: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400' };
          if (row.kind === 'profit_split' || row.kind === 'withdraw') return { Icon: Coins, cls: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400' };
          return { Icon: Receipt, cls: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400' };
        };

        const actBtn = 'w-8 h-8 rounded-xl flex items-center justify-center text-slate-500 dark:text-slate-400 bg-slate-100 hover:bg-slate-200/75 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors active:scale-95 cursor-pointer';

        return (
          <BaseModal
            isOpen
            onClose={() => setShowStatement(null)}
            maxWidth="max-w-4xl"
            maxHeight="max-h-[100dvh] sm:max-h-[90vh]"
            width="w-full"
            overlayClassName="p-0 sm:p-4"
            className="!h-[100dvh] sm:!h-auto !rounded-none sm:!rounded-[24px] flex flex-col"
            bodyClassName="flex flex-col flex-1 overflow-hidden bg-slate-50 dark:bg-slate-950"
            title={
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white leading-tight truncate flex items-center gap-2">
                    <span className="truncate">{isAllMode ? 'ປະຫວັດການເງິນທັງໝົດ' : showStatement.name}</span>
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
                      {rows.length} ລາຍການ
                    </span>
                  </h3>
                </div>
              </div>
            }
            headerBottom={
              <div className="flex flex-col gap-2">
                {/* ── Balance + In/Out % Ratio Bar ── */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 border border-slate-200/75 dark:border-slate-700/70 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <WalletIcon className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span className="truncate">{statementMonth === 'all' ? 'ຍອດຄົງເຫຼືອທັງໝົດ' : `ຍອດສະສົມ (${fmtMonthLao(statementMonth)})`}</span>
                      </span>
                      <div className="flex items-baseline gap-1 mt-1">
                        <span className={`text-[22px] sm:text-[26px] font-extrabold tabular-nums tracking-tight leading-none ${stmtStats.bal < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                          {fmt(stmtStats.bal)}
                        </span>
                        <span className="text-xs font-bold text-slate-400">₭</span>
                      </div>
                      {statementMonth !== 'all' && (
                        <p className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium mt-1 truncate">
                          ຍອດຄົງເຫຼືອທັງໝົດ: <span className="font-bold text-slate-800 dark:text-white">{fmt(allTimeStats.bal)} ₭</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold tabular-nums">
                        <ArrowDownLeft className="w-3 h-3 stroke-[2.2]" />
                        <span>+{fmt(stmtStats.in)}</span>
                        <span className="text-[10px] opacity-80">({inFlowPct.toFixed(0)}%)</span>
                      </div>
                      <div className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300 text-[11px] font-bold tabular-nums">
                        <ArrowUpRight className="w-3 h-3 stroke-[2.2]" />
                        <span>-{fmt(stmtStats.out + stmtStats.withdraw)}</span>
                        <span className="text-[10px] opacity-80">({outFlowPct.toFixed(0)}%)</span>
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden flex">
                    <div className="h-full bg-emerald-500 transition-all duration-300" style={{ width: `${inFlowPct}%` }} />
                    <div className="h-full bg-rose-500 transition-all duration-300" style={{ width: `${outFlowPct}%` }} />
                  </div>
                </div>

                {/* ── Category Filter Chips ── */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {[
                    { id: 'all' as const, label: 'ທັງໝົດ' },
                    { id: 'income' as const, label: 'ຮັບເຂົ້າ' },
                    { id: 'cost' as const, label: 'ຕົ້ນທຶນລວມ' },
                    { id: 'order_cost' as const, label: 'ສິນຄ້າອໍເດີ' },
                    { id: 'stock' as const, label: 'ສະຕັອກ' },
                    { id: 'shipping' as const, label: 'ຄ່າສົ່ງ' },
                    { id: 'other_expense' as const, label: 'ລາຍຈ່າຍອື່ນໆ' },
                    { id: 'withdraw' as const, label: 'ຖອນ/ປັນຜົນ' },
                  ].map(chip => {
                    const active = statementFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => setStatementFilter(chip.id)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer active:scale-95 shrink-0 ${
                          active
                            ? 'bg-slate-900 dark:bg-teal-500 text-white shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                {/* ── Search + Month Picker Controls ── */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={statementSearch}
                      onChange={e => setStatementSearch(e.target.value)}
                      placeholder="ຄົ້ນຫາລາຍການ, ຊື່ລູກຄ້າ, ລະຫັດບິນ..."
                      className="w-full h-9 rounded-xl pl-8 pr-8 text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-teal-500"
                    />
                    {statementSearch && (
                      <button
                        type="button"
                        onClick={() => setStatementSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setStatementMonth('all')}
                      className={`h-9 px-2.5 rounded-xl text-xs font-semibold transition-all flex items-center cursor-pointer active:scale-95 shrink-0 ${
                        statementMonth === 'all'
                          ? 'bg-teal-600 dark:bg-teal-500 text-white'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span>ທຸກເດືອນ</span>
                    </button>

                    <button
                      type="button"
                      title="ເດືອນກ່ອນ"
                      disabled={!olderMonth || statementMonth === 'all'}
                      onClick={() => olderMonth && setStatementMonth(olderMonth)}
                      className="w-8 h-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-all active:scale-90 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4 stroke-[2.2]" />
                    </button>

                    <div className="relative flex-1 sm:w-36 min-w-0">
                      <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <select
                        value={statementMonth === 'all' ? '' : statementMonth}
                        onChange={e => setStatementMonth(e.target.value || 'all')}
                        className={`w-full h-9 appearance-none rounded-xl pl-8 pr-6 text-xs font-semibold outline-none cursor-pointer border transition-all truncate ${
                          statementMonth !== 'all'
                            ? 'bg-teal-50/80 dark:bg-teal-950/40 border-teal-300 dark:border-teal-600/50 text-teal-800 dark:text-teal-200 font-bold'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <option value="" disabled hidden>ເລືອກເດືອນ...</option>
                        {availableMonths.map(ym => (
                          <option key={ym} value={ym}>{fmtMonthLao(ym)}</option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                    </div>

                    <button
                      type="button"
                      title="ເດືອນຖັດໄປ"
                      disabled={!newerMonth || statementMonth === 'all'}
                      onClick={() => newerMonth && setStatementMonth(newerMonth)}
                      className="w-8 h-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-all active:scale-90 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                    </button>
                  </div>
                </div>
              </div>
            }
          >
            {rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center flex-1 py-16 text-slate-400 gap-3">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <Inbox className="w-6 h-6 text-slate-300 dark:text-slate-600" />
                </div>
                <p className="text-sm font-semibold text-slate-500">ຍັງບໍ່ມີລາຍການໃນເດືອນນີ້</p>
              </div>
            ) : (
              <div className="overflow-auto flex-1 p-0 sm:p-3">
                {/* ── Desktop Table ── */}
                <table className="hidden sm:table w-full text-sm border-collapse rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800">
                  <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-white/10">
                    <tr className="text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-3 text-left font-semibold text-xs">ວັນທີ</th>
                      <th className="px-4 py-3 text-left font-semibold text-xs">ລາຍການ</th>
                      <th className="px-4 py-3 text-right font-semibold text-xs text-emerald-600 dark:text-emerald-400">ຮັບເຂົ້າ (₭)</th>
                      <th className="px-4 py-3 text-right font-semibold text-xs text-rose-600 dark:text-rose-400">ຫັກ/ຈ່າຍ (₭)</th>
                      <th className="px-4 py-3 text-center font-semibold text-xs">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5 bg-white dark:bg-slate-900">
                    {rows.map((row) => {
                      const { Icon, cls } = kindStyle(row);
                      return (
                        <tr key={row.id} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors">
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">{fmtDateLao(row.date)}</div>
                            <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">{fmtTime(row.date)}</div>
                          </td>
                          <td className="px-4 py-3 align-top min-w-[160px] lg:min-w-[220px]">
                            <div className="flex items-start gap-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${cls}`}>
                                <Icon className="w-4 h-4 stroke-[2]" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 text-[13px] break-words">{row.detail}</span>
                                  {row.orderCode && (
                                    <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md">
                                      {row.orderCode}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11.5px] text-slate-400 mt-0.5 line-clamp-1">{row.subDetail || row.label}</div>
                                {row.badges?.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1.5">
                                    {row.badges.map((b: any, idx: number) => (
                                      <span key={idx} className={`inline-flex items-center text-[10px] px-2 py-0.5 rounded-full border font-semibold ${b.cls}`}>
                                        {b.text}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            {row.inAmt > 0 ? (
                              <div>
                                <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">+{fmt(row.inAmt)}</span>
                                {row.isOrder && !row.isFullPayment && row.depositAmt > 0 && (
                                  <div className="text-[10px] font-medium text-slate-400 mt-0.5">
                                    ມັດຈຳ{row.totalSales > row.depositAmt ? ` · ຄ້າງ ${fmt(row.totalSales - row.depositAmt)}` : ''}
                                  </div>
                                )}
                                {row.isOrder && row.isFullPayment && (
                                  <div className="text-[10px] font-medium text-emerald-600/80 mt-0.5">ຈ່າຍຄົບແລ້ວ</div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right align-top">
                            {row.outAmt > 0 ? (
                              <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums">-{fmt(row.outAmt)}</span>
                            ) : (
                              <span className="text-slate-300 dark:text-slate-600">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {!row.isStock && (
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  title={row.isOrder ? 'ແກ້ໄຂອໍເດີ' : 'ແກ້ໄຂ'}
                                  onClick={() => {
                                    if (row.isOrder) { setShowStatement(null); if (onEditOrder) onEditOrder(row.rawId); }
                                    else setEditTx({ id: row.rawId, amount: Number(row.inAmt || row.outAmt || 0) });
                                  }}
                                  className={`${actBtn} hover:text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-500/20`}
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {!row.isOrder && (
                                  <button
                                    type="button"
                                    title="ລຶບ"
                                    onClick={() => setDeleteTx({ id: row.rawId })}
                                    className={`${actBtn} hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/20`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* ── Mobile: clean grouped timeline ── */}
                <div className="sm:hidden pb-8">
                  {dayGroups.map(group => (
                    <div key={group.key}>
                      <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-2 bg-slate-100/90 dark:bg-slate-900/95 backdrop-blur-md border-y border-slate-200/60 dark:border-slate-800">
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{group.label}</span>
                          <span className="text-[11px] font-medium text-slate-400 truncate">{fmtDateLao(group.date)}</span>
                        </div>
                        <span className={`text-[11.5px] font-bold tabular-nums shrink-0 ${group.net >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {group.net >= 0 ? '+' : ''}{fmt(group.net)} ₭
                        </span>
                      </div>

                      <div className="mx-3 my-2.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.03)] divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                        {group.items.map((row: any) => {
                          const { Icon, cls } = kindStyle(row);
                          const statusBadge = row.isOrder ? row.badges?.[0] : null;
                          return (
                            <div key={row.id} className="flex gap-3 px-3.5 py-3">
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${cls}`}>
                                <Icon className="w-4 h-4 stroke-[2]" />
                              </div>

                              <div className="flex-1 min-w-0">
                                {/* Row 1: Title + Amount */}
                                <div className="flex items-start justify-between gap-2">
                                  <p className="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate leading-snug">
                                    {row.detail}
                                  </p>
                                  {row.inAmt > 0 ? (
                                    <span className="text-[14px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap leading-snug">
                                      +{fmt(row.inAmt)} ₭
                                    </span>
                                  ) : row.outAmt > 0 ? (
                                    <span className="text-[14px] font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap leading-snug">
                                      -{fmt(row.outAmt)} ₭
                                    </span>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </div>

                                {/* Row 2: Subtitle + payment status */}
                                <div className="flex items-center justify-between gap-2 mt-0.5">
                                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
                                    {row.subDetail || row.label}
                                  </p>
                                  {row.isOrder && row.inAmt > 0 && (
                                    <span className="text-[10.5px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                                      {row.isFullPayment
                                        ? 'ຈ່າຍຄົບ'
                                        : row.totalSales > row.depositAmt
                                        ? `ຄ້າງ ${fmt(row.totalSales - row.depositAmt)}`
                                        : 'ມັດຈຳ'}
                                    </span>
                                  )}
                                </div>

                                {/* Row 3: Meta + touch-friendly edit/delete */}
                                <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-slate-100/80 dark:border-slate-800/80">
                                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-slate-400 tabular-nums">
                                      <Clock className="w-3 h-3" />
                                      {fmtTime(row.date)}
                                    </span>
                                    {row.orderCode && (
                                      <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md">
                                        {row.orderCode}
                                      </span>
                                    )}
                                    {statusBadge && (
                                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${statusBadge.cls}`}>
                                        {statusBadge.text}
                                      </span>
                                    )}
                                  </div>

                                  {!row.isStock && (
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        title={row.isOrder ? 'ແກ້ໄຂອໍເດີ' : 'ແກ້ໄຂ'}
                                        onClick={() => {
                                          if (row.isOrder) { setShowStatement(null); if (onEditOrder) onEditOrder(row.rawId); }
                                          else setEditTx({ id: row.rawId, amount: Number(row.inAmt || row.outAmt || 0) });
                                        }}
                                        className={`${actBtn} hover:text-teal-600`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      {!row.isOrder && (
                                        <button
                                          type="button"
                                          title="ລຶບ"
                                          onClick={() => setDeleteTx({ id: row.rawId })}
                                          className={`${actBtn} hover:text-rose-600`}
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </BaseModal>
        );
      })()}

      {/* ══ Profit Split Modal ══ */}
      {showProfitSplit && (() => {
        const partnerWallets = wallets.filter(w => w.type === 'partner');
        return (
        <BaseModal isOpen onClose={() => setShowProfitSplit(false)}
          title={
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4 stroke-[2]" />
              </div>
              <h3 className="text-[15px] sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                ລະບົບແບ່ງຜົນຮຸ້ນສ່ວນ
              </h3>
            </div>
          }
          maxWidth="max-w-3xl"
          width="w-full"
          maxHeight="max-h-[100dvh] sm:max-h-[90vh]"
          overlayClassName="p-0 sm:p-4"
          className="!h-[100dvh] sm:!h-auto !rounded-none sm:!rounded-[24px] flex flex-col"
          bodyClassName="p-3.5 sm:p-6 bg-slate-50 dark:bg-slate-950 overflow-y-auto space-y-3.5 sm:space-y-5"
        >
          {/* Header Liquidity Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.04)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">ເງິນສົດໃນບັນຊີ (ສະພາບຄ່ອງ)</p>
              <div className="flex items-baseline gap-1.5 mt-1">
                <span className={`text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight ${totalBalance < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                  {fmt(totalBalance)}
                </span>
                <span className="text-sm font-bold text-slate-400">₭</span>
              </div>
            </div>
            <div className="w-11 h-11 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <WalletIcon className="w-5 h-5 stroke-[2]" />
            </div>
          </div>

          {partnerWallets.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 py-10 px-4 text-center">
              <p className="text-slate-400 text-sm font-medium">ຍັງບໍ່ມີຮຸ້ນສ່ວນ · ກົດ "+ ກະເປົາ" ເພື່ອເພີ່ມ</p>
            </div>
          ) : (
            <>
              {/* ── Mobile Card Layout (Fits 100% on Android without horizontal scroll) ── */}
              <div className="md:hidden space-y-3">
                {partnerWallets.map(w => {
                  const percent = w.share_percent ?? 50;

                  const withdrawn = transactions
                    .filter(t => t.type === 'profit_split' && t.partner_split_id === w.id)
                    .reduce((s, t) => s + t.amount, 0);

                  const monthlyWithdrawals = transactions
                    .filter(t => t.type === 'profit_split' && t.partner_split_id === w.id)
                    .reduce((acc, t) => {
                      const ym = ymOf(t.date);
                      if (ym) acc[ym] = (acc[ym] || 0) + t.amount;
                      return acc;
                    }, {} as Record<string, number>);

                  const totalHistoricalWithdrawn = transactions
                    .filter(t => t.type === 'profit_split')
                    .reduce((s, t) => s + t.amount, 0);

                  const historicalPool = totalBalance + totalHistoricalWithdrawn;
                  const fairShare = (historicalPool * percent) / 100;
                  const remain = Math.max(0, Math.min(fairShare - withdrawn, totalBalance));
                  const monthEntries = Object.entries(monthlyWithdrawals).sort(([a], [b]) => b.localeCompare(a));

                  return (
                    <div key={w.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)] space-y-3">
                      {/* Partner Name + Share Percent Input */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 font-bold text-sm shrink-0">
                            {w.name.charAt(0)}
                          </div>
                          <span className="font-bold text-[15px] text-slate-900 dark:text-white truncate">{w.name}</span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">ສ່ວນແບ່ງ</span>
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              value={percent}
                              min={0}
                              max={100}
                              onChange={async e => {
                                const newPercent = Number(e.target.value);
                                setWallets(prev => prev.map(wallet => wallet.id === w.id ? { ...wallet, share_percent: newPercent } : wallet));
                                await supabase.from('wallets').update({ share_percent: newPercent }).eq('id', w.id);
                              }}
                              className="w-16 h-8 text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg pr-5 pl-1.5 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 tabular-nums"
                            />
                            <span className="pointer-events-none absolute right-2 text-[11px] font-semibold text-slate-400">%</span>
                          </div>
                        </div>
                      </div>

                      {/* Withdrawn vs Available (MAX) */}
                      <div className="grid grid-cols-2 gap-px bg-slate-200/70 dark:bg-slate-800 rounded-xl overflow-hidden border border-slate-200/70 dark:border-slate-800">
                        <div className="bg-slate-50/80 dark:bg-slate-900/90 px-3 py-2.5">
                          <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">ເບີກໄປແລ້ວ</span>
                          <span className="block text-sm font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5 truncate">
                            {fmt(withdrawn)} ₭
                          </span>
                        </div>
                        <div className="bg-slate-50/80 dark:bg-slate-900/90 px-3 py-2.5">
                          <span className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400">ຖອນໄດ້ຈິງ (MAX)</span>
                          <span className="block text-sm font-extrabold text-teal-600 dark:text-teal-400 tabular-nums mt-0.5 truncate">
                            {fmt(remain)} ₭
                          </span>
                        </div>
                      </div>

                      {/* Monthly Withdrawal History */}
                      <div className="pt-1">
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          ປະຫວັດຖອນ (ແຕ່ລະເດືອນ)
                        </span>
                        {monthEntries.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {monthEntries.map(([ym, amount]) => (
                              <div key={ym} className="inline-flex items-center gap-1.5 text-[11px] bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700 tabular-nums">
                                <span className="font-semibold text-slate-500 dark:text-slate-400">{ym}:</span>
                                <span className="font-bold">{fmt(amount)} ₭</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* ── Desktop Table ── */}
              <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-xs border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="px-4 py-3.5 text-left font-semibold">ຮຸ້ນສ່ວນ</th>
                      <th className="px-4 py-3.5 text-left font-semibold">ສ່ວນແບ່ງ (%)</th>
                      <th className="px-4 py-3.5 text-left font-semibold text-rose-600 dark:text-rose-400">ເບີກໄປແລ້ວ</th>
                      <th className="px-4 py-3.5 text-left font-semibold">ປະຫວັດຖອນ (ແຕ່ລະເດືອນ)</th>
                      <th className="px-4 py-3.5 text-left font-bold text-teal-600 dark:text-teal-400">ຖອນໄດ້ຈິງ (MAX)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {partnerWallets.map(w => {
                      const percent = w.share_percent ?? 50;

                      const withdrawn = transactions
                        .filter(t => t.type === 'profit_split' && t.partner_split_id === w.id)
                        .reduce((s, t) => s + t.amount, 0);

                      const monthlyWithdrawals = transactions
                        .filter(t => t.type === 'profit_split' && t.partner_split_id === w.id)
                        .reduce((acc, t) => {
                          const ym = ymOf(t.date);
                          if (ym) acc[ym] = (acc[ym] || 0) + t.amount;
                          return acc;
                        }, {} as Record<string, number>);

                      const totalHistoricalWithdrawn = transactions
                        .filter(t => t.type === 'profit_split')
                        .reduce((s, t) => s + t.amount, 0);

                      const historicalPool = totalBalance + totalHistoricalWithdrawn;
                      const fairShare = (historicalPool * percent) / 100;
                      const remain = Math.max(0, Math.min(fairShare - withdrawn, totalBalance));

                      return (
                        <tr key={w.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="px-4 py-4 font-bold text-slate-900 dark:text-white">{w.name}</td>
                          <td className="px-4 py-4">
                            <input type="number" value={percent} min={0} max={100}
                              onChange={async e => {
                                const newPercent = Number(e.target.value);
                                setWallets(prev => prev.map(wallet => wallet.id === w.id ? { ...wallet, share_percent: newPercent } : wallet));
                                await supabase.from('wallets').update({ share_percent: newPercent }).eq('id', w.id);
                              }}
                              className="w-16 text-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-slate-900 dark:text-white font-semibold outline-none focus:border-teal-500 tabular-nums"
                            />
                          </td>
                          <td className="px-4 py-4 font-bold text-rose-600 dark:text-rose-400 tabular-nums">{fmt(withdrawn)} ₭</td>
                          <td className="px-4 py-4">
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(monthlyWithdrawals).length > 0 ? (
                                Object.entries(monthlyWithdrawals)
                                  .sort(([a], [b]) => b.localeCompare(a))
                                  .map(([ym, amount]) => (
                                    <div key={ym} className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700 tabular-nums">
                                      <span className="font-semibold text-slate-500 dark:text-slate-400">{ym}:</span> {fmt(amount)}
                                    </div>
                                  ))
                              ) : (
                                <span className="text-xs text-slate-400">-</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-4 font-extrabold text-teal-600 dark:text-teal-400 tabular-nums">{fmt(remain)} ₭</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center pb-4 sm:pb-0">ເພື່ອເບີກຈ່າຍ: ໃຫ້ກົດ "ຖອນ/ຈ່າຍ" ທີ່ກະເປົາຫຼັກ ແລ້ວຕິ໊ກ "ການເບີກປັນຜົນ"</p>
        </BaseModal>
        );
      })()}
      {/* ══ Edit Transaction Modal ══ */}
      {editTx && (
        <BaseModal isOpen onClose={() => setEditTx(null)}
          title={<h3 className="text-lg font-bold text-slate-900 dark:text-white">ແກ້ໄຂຍອດເງິນ</h3>}
          maxWidth="max-w-sm" width="w-full"
          bodyClassName="p-6 bg-white dark:bg-slate-900"
        >
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">ຍອດເງິນໃໝ່ (₭)</label>
              <input 
                type="text" 
                inputMode="decimal"
                autoFocus
                className="w-full h-12 px-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800/50 text-lg font-bold text-slate-900 dark:text-white focus:border-teal-500 transition-all outline-none tabular-nums"
                value={editTx.amount.toLocaleString('en-US')}
                onChange={e => {
                  const clean = e.target.value.replace(/[^0-9.]/g, '');
                  const num = clean === '' ? 0 : Number(clean);
                  if (!isNaN(num) && Number.isFinite(num) && num >= 0) setEditTx({ ...editTx, amount: num });
                }}
                onKeyDown={async e => {
                  if (e.key === 'Enter') {
                    const safeAmt = Math.max(0, Number(editTx.amount) || 0);
                    if (safeAmt <= 0) return;
                    setTransactions(prev => prev.map(t => t.id === editTx.id ? { ...t, amount: safeAmt } : t));
                    setEditTx(null);
                    await supabase.from('transactions').update({ amount: safeAmt }).eq('id', editTx.id);
                  }
                }}
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button 
                onClick={() => setEditTx(null)}
                className="flex-1 py-3 px-4 rounded-xl font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button 
                disabled={!(Number(editTx.amount) > 0)}
                onClick={async () => {
                  const safeAmt = Math.max(0, Number(editTx.amount) || 0);
                  if (safeAmt <= 0) return;
                  setTransactions(prev => prev.map(t => t.id === editTx.id ? { ...t, amount: safeAmt } : t));
                  setEditTx(null);
                  await supabase.from('transactions').update({ amount: safeAmt }).eq('id', editTx.id);
                }}
                className="flex-1 py-3 px-4 rounded-xl font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-40 transition-all active:scale-95 cursor-pointer"
              >
                ບັນທຶກ
              </button>
            </div>
          </div>
        </BaseModal>
      )}

      {/* ══ Delete Transaction Modal ══ */}
      {deleteTx && (
        <BaseModal isOpen onClose={() => setDeleteTx(null)}
          title={<h3 className="text-lg font-bold text-slate-900 dark:text-white">ຢືນຢັນການລຶບ</h3>}
          maxWidth="max-w-sm" width="w-full"
          bodyClassName="p-6 bg-white dark:bg-slate-900"
        >
          <div className="space-y-4">
            <div className="flex flex-col items-center justify-center py-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-500/10 flex items-center justify-center mb-4">
                <Trash2 className="w-7 h-7 text-rose-500" />
              </div>
              <p className="text-center text-slate-600 dark:text-slate-400 text-sm">
                ທ່ານແນ່ໃຈຫຼືບໍ່ທີ່ຈະລຶບລາຍການນີ້?<br/>
                <span className="text-xs text-slate-400">ການກະທຳນີ້ບໍ່ສາມາດແກ້ໄຂໄດ້</span>
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button 
                onClick={() => setDeleteTx(null)}
                className="flex-1 py-3 px-4 rounded-xl font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button 
                onClick={async () => {
                  setTransactions(prev => prev.filter(t => t.id !== deleteTx.id));
                  setDeleteTx(null);
                  await supabase.from('transactions').delete().eq('id', deleteTx.id);
                }}
                className="flex-1 py-3 px-4 rounded-xl font-semibold text-white bg-rose-600 hover:bg-rose-700 transition-all active:scale-95 cursor-pointer"
              >
                ລຶບເລີຍ
              </button>
            </div>
          </div>
        </BaseModal>
      )}

    </div>
  );
}
