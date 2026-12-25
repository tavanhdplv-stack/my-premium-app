'use client';

import React, { useState, useEffect, useMemo, useRef, useCallback, useDeferredValue } from 'react';
import dynamic from 'next/dynamic';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/app/lib/supabase';
import { orderCostLines, summarizeCostLines } from '@/app/lib/orderCostLines';
import { fetchAllOrders, fetchOrdersPage, fetchAllTransactions, fetchAllWallets, fetchStockRows, invalidateOrderFetchCache } from '@/app/lib/orderFetch';
import { buildPrefixOffsets, computeVirtualWindow, estimateOrderRowHeight } from '@/app/lib/virtualWindow';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { deleteImagesByUrls, getItemImageUrl } from '@/app/lib/uploadImage';
import { ResilientImage } from './ResilientImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import {
  filterOrdersForCurrentShop,
  isOrderForCurrentShop,
  getCurrentShopSlug,
  filterWalletsForCurrentShop,
  filterStocksForCurrentShop,
  filterTransactionsForCurrentShop,
  safeInsertWithShop,
} from '@/app/lib/shopFilter';
import {
  CANCELLED_ORDER_STATUS,
  applyCancelAccountingTags,
  computeOrderNumbers,
  computePeriodCompanyFinancials,
  hasCancelKeepCostTag,
  hasCancelKeepDepositTag,
  stripCancelAccountingTags,
} from '@/app/lib/companyFinance';
import { normalizeLaoPhone, getWhatsAppUrl, isValidWhatsAppPhone, formatPhoneWithZero, getCopyablePhoneNumber, resolvePrimaryAndBackupPhones } from '@/app/lib/phoneUtils';
import { type UserAccount } from './PhoneAuth';
import { canUserEditOrder, fetchStaffRoster, getEffectivePermissions } from '@/app/lib/staffUtils';
import Swal from 'sweetalert2';
import { BaseModal } from './BaseModal';
import {
  DEFAULT_NOTIFY_TEMPLATES,
  DEFAULT_ARRIVED_NOTIFY_TEMPLATES,
  getOrderNotifyCount,
  setOrderNotifyCountInNotes,
  resetNotifyTagForStatus,
  formatNotifyMessage,
  getArrivedNotifyCount,
  setArrivedNotifyCountInNotes,
  formatArrivedNotifyMessage,
  getStoredArrivedNotifyTemplates,
  saveStoredArrivedNotifyTemplates,
  normalizeArrivedNotifyTemplates,
} from '@/app/lib/notifyUtils';
import {
  CLOSED_ORDER_STATUSES,
  getCustomerOrderItemsLink,
  getCustomerShippingLink,
  getStoredShippingLinkLabel,
  getStoredWaShippingFooter,
  saveStoredShippingLinkLabel,
  saveStoredWaShippingFooter,
  isOrderCustomerItemsAllowed,
  setOrderCustomerItemsAllowedInNotes,
} from '@/app/lib/orderLinkUtils';
import { parseOrderAgentMeta } from '@/app/lib/agentUtils';
import { parseOrderDiscount, computeDiscountAmount, getDiscountLabel } from '@/app/lib/discountUtils';
import {
  CustomerDepositClaim,
  parseDepositClaim,
  stripDepositClaimTag,
  computeApprovedDepositPatch,
} from '@/app/lib/depositClaimUtils';
import {
  computeOrderAmountMatch,
  getAmountMatchBadgeLabel,
  getOrderAmountBreakdown,
  parseAmountSearchQuery,
  type OrderAmountMatch,
} from '@/app/lib/orderAmountSearch';
import { TransportPhones, getLocalTransportPhones, saveLocalTransportPhones, sanitizeTransportPhones, resolveSenderPhoneForTransport } from '@/app/lib/transportPhones';
const OrderBatchCostModal = dynamic(
  () => import('./OrderBatchCostModal').then((m) => m.OrderBatchCostModal),
  { ssr: false }
);
import { useBackButton } from '@/app/lib/backStack';
import {
  BatchCnyAllocationResult,
  OrderCostBatch,
  buildDefaultBatchName,
  belongsToCostBatch,
  batchItemTotals,
  needsItemCost,
  pendingCostSelection,
  loadBatchOrderers,
  loadOrderCostBatches,
  makeBatchItemKey,
  readCachedBatchOrderers,
  readCachedOrderCostBatches,
  saveBatchOrderers,
  saveOrderCostBatches,
} from '@/app/lib/orderBatchCost';
import {
  ArchiveBoxIcon,
  MagnifyingGlassIcon,
  ChevronDownIcon,
  TrashIcon,
  EyeIcon,
  EyeSlashIcon,
  DocumentTextIcon,
  TruckIcon,
  UserIcon,
  CurrencyDollarIcon,
  ArrowPathIcon,
  XMarkIcon,
  CheckIcon,
  ClockIcon,
  EllipsisHorizontalIcon,
  ShoppingBagIcon,
  ExclamationTriangleIcon,
  StarIcon as StarOutlineIcon,
  LinkIcon,
  ScissorsIcon,
} from '@heroicons/react/24/outline';
import { ArrowTrendingUpIcon, StarIcon as StarSolidIcon } from '@heroicons/react/20/solid';
import { type GalleryImage } from './ImageGalleryModal';
const ImageGalleryModal = dynamic(
  () => import('./ImageGalleryModal').then((m) => m.ImageGalleryModal),
  { ssr: false }
);
import { computePeriodRange, getLocalDateString, PeriodType } from '@/app/lib/periodRange';
import {
  STATUS_META,
  THEMES,
  Order,
  Wallet,
  fmtNum,
  tsToDate,
  formatDate,
  useNow,
  Toast,
  computeOrderMatchScore,
  isOrderAllArrived,
  getOrderCardFilmClass,
} from './order-list/orderListTypes';
import { StatusBadge, StatusModal } from './order-list/StatusModal';
const BillModal = dynamic(() => import('./order-list/BillModal').then((m) => m.BillModal), { ssr: false });
const ShippingModal = dynamic(() => import('./order-list/ShippingModal').then((m) => m.ShippingModal), { ssr: false });
const ResetModal = dynamic(() => import('./order-list/ResetModal').then((m) => m.ResetModal), { ssr: false });
const HistoryModal = dynamic(() => import('./order-list/HistoryModal').then((m) => m.HistoryModal), { ssr: false });
import { AlertBadge } from './order-list/AlertBadge';
import { OverdueBanner } from './order-list/OverdueBanner';
import {
  getOverdueThresholds,
  saveOverdueThresholds,
  summarizeOverdueOrders,
  matchesOverdueFilter,
  type OverdueFilterMode,
  type OverdueThresholds,
} from '@/app/lib/overdueUtils';
import {
  STOCK_STATUS_LABEL,
  planMoveOrdersToStock,
  buildStockInsertPayload,
  computeRemainingOrderAfterMove,
  buildForfeitedDepositTxPayload,
  type MoveOrderToStockPlan,
} from '@/app/lib/orderToStock';
import { InlineCostInput, InlineTotalSalesCell, QuickPriceModal } from './order-list/PriceControls';
const OrderActionModal = dynamic(() => import('./order-list/OrderActionModal').then((m) => m.OrderActionModal), { ssr: false });
const ArrivedNotifyModal = dynamic(() => import('./order-list/ArrivedNotifyModal').then((m) => m.ArrivedNotifyModal), { ssr: false });
const SplitOrderModal = dynamic(() => import('./order-list/SplitOrderModal').then((m) => m.SplitOrderModal), { ssr: false });
import { canSplitOrder, type SplitOrderPlan } from '@/app/lib/splitOrder';
import { buildMergeOrderPlan } from '@/app/lib/mergeOrder';

// Re-export public helpers/components for backwards compatibility
export { STATUS_META, fmtNum, isOrderAllArrived } from './order-list/orderListTypes';
export { StatusBadge, StatusModal } from './order-list/StatusModal';
export { InlineCostInput } from './order-list/PriceControls';

export default function OrderList({ onEdit, onAdd, initialFilter, initialSearch, isActive, showOverview = true, initialBillOrder, onClearInitialBillOrder, currentUser }: { onEdit?: (id: string) => void; onAdd?: () => void; initialFilter?: { filter: string; ts: number }; initialSearch?: { query: string; ts: number }; isActive?: boolean; showOverview?: boolean; initialBillOrder?: any; onClearInitialBillOrder?: () => void; currentUser?: UserAccount | null }) {
  const now = useNow();
  const perms = useMemo(() => getEffectivePermissions(currentUser), [currentUser]);
  const canViewCostProfit = perms.canViewCostProfit;
  const canDeleteOrder = perms.canDeleteOrder;

  // ── Data ─────────────────────────────────────────────────────────────
  const [orders,  setOrders]  = useState<Order[]>([]);
  const ordersRef = useRef<Order[]>([]);
  const itemSaves = useRef(new Map<string, Promise<void>>());
  const fetchEpochRef = useRef(0);
  const recentLocalPatchesRef = useRef<Map<string, { patch: Partial<Order>; appliedAt: number }>>(new Map());
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const recordLocalOrderPatch = useCallback((orderId: string, patch: Partial<Order>) => {
    fetchEpochRef.current += 1;
    recentLocalPatchesRef.current.set(orderId, { patch, appliedAt: Date.now() });
  }, []);

  const mergeRecentLocalPatches = useCallback((rows: any[]) => {
    const now = Date.now();
    const map = recentLocalPatchesRef.current;
    if (map.size === 0) return rows;
    for (const [id, entry] of Array.from(map.entries())) {
      if (now - entry.appliedAt > 8_000) {
        map.delete(id);
      }
    }
    if (map.size === 0) return rows;
    return rows.map((row) => {
      const entry = map.get(String(row?.id || ''));
      if (!entry) return row;
      const serverTs = row?.status_updated_at ? new Date(row.status_updated_at).getTime() : 0;
      const localTs = entry.patch.status_updated_at
        ? new Date(String(entry.patch.status_updated_at)).getTime()
        : entry.appliedAt;
      if (Number.isFinite(serverTs) && serverTs >= localTs && (!entry.patch.status || row?.status === entry.patch.status)) {
        map.delete(String(row.id));
        return row;
      }
      return { ...row, ...entry.patch };
    });
  }, []);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [stocks, setStocks] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastReset,   setLastReset]   = useState<Date | null>(null);
  const [lastResetBy, setLastResetBy] = useState('');

  // ── Filters ───────────────────────────────────────────────────────────
  const [search,       setSearch]       = useState(initialSearch?.query || '');
  const [searchMode,   setSearchMode]   = useState<'text' | 'amount'>('text');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const deferredSearch = useDeferredValue(search);
  const isSearchExpandedMobile = isSearchFocused || Boolean(search) || searchMode === 'amount';

  // Auto-exit COD amount search mode when tapping outside the search bar while input is empty
  useEffect(() => {
    if (searchMode !== 'amount' || search.trim()) return;
    const handleOutsideTap = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && searchContainerRef.current?.contains(target)) return;
      setSearchMode('text');
      setIsSearchFocused(false);
    };
    document.addEventListener('pointerdown', handleOutsideTap, true);
    return () => document.removeEventListener('pointerdown', handleOutsideTap, true);
  }, [searchMode, search]);
  const [statusFilter, setStatusFilter] = useState(
    initialSearch?.query?.trim() ? 'all' : (initialFilter?.filter || 'all')
  );
  const userShopSlug = currentUser?.shopSlug;
  const [overdueThresholds, setOverdueThresholds] = useState<OverdueThresholds>(() =>
    getOverdueThresholds(userShopSlug || getCurrentShopSlug())
  );
  const [overdueFilter, setOverdueFilter] = useState<OverdueFilterMode | null>(null);
  useBackButton(isActive !== false && Boolean(overdueFilter), () => setOverdueFilter(null));
  const [dateFilter,   setDateFilter]   = useState<'all' | 'this' | 'prev' | 'custom'>('all');
  const [customMonth,  setCustomMonth]  = useState('');
  const [theme,        setTheme]        = useState<string>('default');

  // ── Period Range Filter (Today / Week / Month / All / Custom) ───────────
  const [periodType, setPeriodType] = useState<PeriodType>(() => {
    if (initialFilter?.filter && initialFilter.filter !== 'all') {
      return 'all';
    }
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
  const [lastUpdatedTime, setLastUpdatedTime] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('orderList_periodType', periodType);
    }
  }, [periodType]);

  const periodRange = useMemo(() => {
    return computePeriodRange(periodType, dateOffset, customStartDate, customEndDate);
  }, [periodType, dateOffset, customStartDate, customEndDate]);

  const lastFilterTs = useRef(initialFilter?.ts || 0);
  useEffect(() => {
    if (initialFilter && initialFilter.ts !== lastFilterTs.current) {
      setStatusFilter(initialFilter.filter);
      setOverdueFilter(null);
      setSearch('');
      setPeriodType('all');
      setDateOffset(0);
      lastFilterTs.current = initialFilter.ts;
    }
  }, [initialFilter]);

  const lastSearchTs = useRef(initialSearch?.ts || 0);
  useEffect(() => {
    if (initialSearch && initialSearch.ts !== lastSearchTs.current) {
      setSearchMode('text');
      if (initialSearch.query.trim()) {
        setStatusFilter('all');
        setActiveBatchFilterId(null);
        setOverdueFilter(null);
      }
      setSearch(initialSearch.query);
      lastSearchTs.current = initialSearch.ts;
    }
  }, [initialSearch]);

  // ── UI state ──────────────────────────────────────────────────────────
  type ToastState = {
    id?: number;
    msg: string;
    type: 'success' | 'error' | 'info';
    onUndo?: () => void;
    durationMs?: number;
  };
  type OrderUndoSnapshot = {
    orderId: string;
    status: string;
    items: Order['items'];
    notes: string | null;
    status_updated_at: Order['status_updated_at'] | null;
    deposit?: number;
    payment_method?: string | null;
    total_sales?: number;
    price?: number;
    total_cost?: number;
    total_profit?: number;
  };

  const [toast, setToast] = useState<ToastState | null>(null);
  const [actionMenuOpenId, setActionMenuOpenId] = useState<string | null>(null);
  const isInitialLoad = useRef(true);
  const [moveToStockPlans, setMoveToStockPlans] = useState<MoveOrderToStockPlan[] | null>(null);
  const [keepForfeitedDeposit, setKeepForfeitedDeposit] = useState(true);
  const [movingToStock, setMovingToStock] = useState(false);
  const [cancelModalOrderId, setCancelModalOrderId] = useState<string | null>(null);
  const [cancelMode, setCancelMode] = useState<'clear_all' | 'keep_accounting'>('keep_accounting');
  const [cancelKeepCost, setCancelKeepCost] = useState(true);
  const [cancelKeepDeposit, setCancelKeepDeposit] = useState(true);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [splitModalOrderId, setSplitModalOrderId] = useState<string | null>(null);
  const [arrivedNotifyOrderId, setArrivedNotifyOrderId] = useState<string | null>(null);
  const splitInFlightRef = useRef<Set<string>>(new Set());
  const recentSplitIdsRef = useRef<Set<string>>(new Set());

  const openCancelOrderModal = useCallback((orderId: string) => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    if (!order) return;
    const rawItems = Array.isArray(order.items) ? order.items : [];
    const itemsCostSum = rawItems.reduce(
      (s, it) => s + Math.max(0, Number(it?.cost) || 0) * Math.max(1, Number(it?.qty) || 1),
      0
    );
    const orderCost = itemsCostSum > 0 ? itemsCostSum : Math.max(0, Number(order.total_cost) || 0);
    const orderDeposit = Math.max(0, Number(order.deposit) || 0);
    const hasAccounting = orderCost > 0 || orderDeposit > 0;

    setCancelMode(hasAccounting ? 'keep_accounting' : 'clear_all');
    setCancelKeepCost(orderCost > 0);
    setCancelKeepDeposit(orderDeposit > 0);
    setCancelModalOrderId(orderId);
  }, []);

  const captureOrderSnapshot = useCallback((order: Order): OrderUndoSnapshot => {
    return {
      orderId: order.id,
      status: order.status,
      items: (order.items || []).map((it) => ({ ...it })),
      notes: order.notes ?? null,
      status_updated_at: order.status_updated_at ?? null,
      deposit: order.deposit,
      payment_method: order.payment_method ?? null,
      total_sales: order.total_sales,
      price: order.price,
      total_cost: order.total_cost,
      total_profit: order.total_profit,
    };
  }, []);

  const showUndoToast = useCallback(
    (msg: string, _snapshots?: OrderUndoSnapshot[]) => {
      void _snapshots;
      setToast({
        id: Date.now() + Math.random(),
        msg,
        type: 'success',
        durationMs: 1600,
      });
    },
    []
  );

  const openMoveToStockModal = useCallback(
    (selections: Array<{ orderId: string; itemIndex?: number }>) => {
      const plans = planMoveOrdersToStock(ordersRef.current, selections);
      if (plans.length === 0) {
        setToast({ msg: 'ບໍ່ມີລາຍການສິນຄ້າທີ່ສາມາດຍ້າຍເຂົ້າສະຕັອກໄດ້', type: 'error' });
        return;
      }
      setKeepForfeitedDeposit(true);
      setMoveToStockPlans(plans);
    },
    []
  );

  const updateItemStatus = async (orderId: string, itemIdx: number, newStatus: string) => {
    try {
      const order = orders.find(o => o.id === orderId);
      if (!order) return;

      if (newStatus === STOCK_STATUS_LABEL) {
        openMoveToStockModal([{ orderId, itemIndex: itemIdx }]);
        return;
      }

      if (newStatus === CANCELLED_ORDER_STATUS) {
        const remainingActiveOther = (order.items || []).filter(
          (it, idx) => idx !== itemIdx && it && it.status !== CANCELLED_ORDER_STATUS
        ).length;
        if (remainingActiveOther === 0) {
          openCancelOrderModal(orderId);
          return;
        }
      }

      const undoSnapshot = captureOrderSnapshot(order);
      let movedCancelledItemToStock = false;
      const newItems = [...(order.items || [])];
      const oldStatus = newItems[itemIdx].status;
      newItems[itemIdx] = { ...newItems[itemIdx], status: newStatus };
      
      const escapeHtml = (str: string) =>
        String(str || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));

      const terminalStatuses = ['ກຽມສົ່ງເຄື່ອງ', 'ສົ່ງເຄື່ອງແລ້ວ', 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ', 'ສົ່ງບິນແລ້ວ', 'ແຈ້ງລູກຄ້າແລ້ວ', 'ໄດ້ຮັບເງິນແລ້ວ'];
      if (newItems.length > 1 && terminalStatuses.includes(newStatus)) {
        const result = await Swal.fire({
          showCancelButton: true,
          reverseButtons: true,
          confirmButtonText: '✅ ປ່ຽນທັງໝົດ',
          cancelButtonText: 'ແຄ່ອັນດຽວ',
          confirmButtonColor: '#8b5cf6', // violet-500
          cancelButtonColor: '#334155', // slate-700
          background: '#0f172a', // slate-900
          html: `
            <div style="display: flex; flex-direction: column; align-items: center; padding: 10px 0;">
              <div style="background: rgba(139, 92, 246, 0.1); padding: 18px; border-radius: 50%; margin-bottom: 24px; box-shadow: 0 0 30px rgba(139, 92, 246, 0.2); border: 1px solid rgba(139, 92, 246, 0.2);">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="#a78bfa" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <h2 style="font-size: 24px; font-weight: 800; margin: 0 0 12px 0; color: #f8fafc; letter-spacing: -0.5px;">ອັບເດດພ້ອມກັນ?</h2>
              <p style="color: #94a3b8; font-size: 15px; margin: 0; line-height: 1.5;">
                ຕ້ອງການປ່ຽນສະຖານະຂອງ <b>ທຸກລາຍການ</b><br/>ໃນອໍເດີນີ້ໃຫ້ກາຍເປັນ
              </p>
              <div style="background: linear-gradient(135deg, #8b5cf6, #6d28d9); color: white; padding: 10px 24px; border-radius: 100px; margin-top: 20px; font-weight: 700; font-size: 16px; box-shadow: 0 4px 15px rgba(139, 92, 246, 0.4); letter-spacing: 0.5px;">
                ${escapeHtml(newStatus)}
              </div>
            </div>
          `,
          customClass: { 
            popup: 'rounded-[32px] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.5)] border border-slate-700/50 p-6',
            htmlContainer: '!m-0 !p-0',
            confirmButton: 'rounded-2xl font-bold px-8 py-3.5 ml-2 text-[15px] shadow-lg shadow-violet-500/25 transition-all hover:scale-105',
            cancelButton: 'rounded-2xl font-semibold px-8 py-3.5 mr-2 text-[15px] text-slate-300 transition-all hover:bg-slate-600'
          },
        });
        
        if (result.isConfirmed) {
          newItems.forEach(it => {
            if (it.status !== 'ຍົກເລີກອໍເດີ') {
              it.status = newStatus;
            }
          });
        } else if (result.dismiss === Swal.DismissReason.cancel) {
          // User chose "ແຄ່ອັນດຽວ" (Only this one) -> continue saving with only newItems[itemIdx] updated
        } else {
          // User dismissed via backdrop or escape key -> abort without saving
          return;
        }
      }
      
      const nowIso = new Date().toISOString();
      const updateData: any = { items: newItems, status_updated_at: nowIso };
      
      let newMainStatus = order.status;
      
      const allItemsOrdered = newItems.every((item: any) => 
        item.status && item.status !== 'ຮັບອໍເດີແລ້ວ' && item.status !== 'ຍົກເລີກອໍເດີ'
      );
      const noItemsOrdered = newItems.every((item: any) => 
        !item.status || item.status === 'ຮັບອໍເດີແລ້ວ'
      );

      // If all items (or all active non-cancelled items) share the exact same status, use that.
      const activeItems = newItems.filter((item: any) => item.status !== 'ຍົກເລີກອໍເດີ');
      if (
        newItems.length > 0 &&
        (newItems.every((item: any) => item.status === newStatus) ||
          (activeItems.length > 0 && activeItems.every((item: any) => item.status === newStatus)))
      ) {
        newMainStatus = newStatus;
      } 
      // Otherwise, if they are a mix but all are ordered/beyond, and the main is still pending, move it forward
      else if (allItemsOrdered && order.status === 'ຮັບອໍເດີແລ້ວ') {
        newMainStatus = 'ສັ່ງເຄື່ອງແລ້ວ';
      }
      // If none are ordered (all reverted), and main is not pending, revert it
      else if (noItemsOrdered && order.status !== 'ຮັບອໍເດີແລ້ວ' && order.status !== 'ຍົກເລີກອໍເດີ') {
        newMainStatus = 'ຮັບອໍເດີແລ້ວ';
      }

      if (newMainStatus !== order.status) {
        updateData.status = newMainStatus;
      }

      const baseCleanedNotes = resetNotifyTagForStatus(order.notes, newMainStatus);
      const cleanedNotes =
        newMainStatus !== CANCELLED_ORDER_STATUS
          ? stripCancelAccountingTags(baseCleanedNotes) || null
          : baseCleanedNotes;
      if (cleanedNotes !== order.notes) {
        updateData.notes = cleanedNotes;
      }

      // Optimistic Update
      recordLocalOrderPatch(orderId, {
        items: newItems,
        status: newMainStatus,
        notes: cleanedNotes ?? undefined,
        status_updated_at: nowIso,
      });
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, items: newItems, status: newMainStatus, notes: cleanedNotes ?? undefined, status_updated_at: nowIso } : o));

      if (newStatus === 'ຍົກເລີກອໍເດີ' && oldStatus !== 'ຍົກເລີກອໍເດີ') {
        const result = await Swal.fire({
          title: '📦 ນຳສິນຄ້າເຂົ້າສາງ?',
          html: `ລູກຄ້າຍົກເລີກ <b>"${escapeHtml(newItems[itemIdx].name)}"</b><br/>ຕ້ອງການນຳສິນຄ້ານີ້ເຂົ້າສະຕັອກ (Stock) ຫຼືບໍ່?`,
          icon: 'question',
          showCancelButton: true,
          confirmButtonText: '✅ ນຳເຂົ້າສາງ',
          cancelButtonText: '❌ ບໍ່',
          confirmButtonColor: '#10b981',
          cancelButtonColor: '#ef4444',
          background: '#1e293b',
          color: '#f1f5f9',
          customClass: { popup: 'rounded-2xl' },
        });
        if (result.isConfirmed) {
          const stockShop = getCurrentShopSlug();
          const cancelledItem = newItems[itemIdx] as any;
          if (cancelledItem.stockId) {
            const { data: existingStock } = await supabase
              .from('stocks')
              .select('quantity')
              .eq('id', cancelledItem.stockId)
              .maybeSingle();
            if (existingStock) {
              await supabase
                .from('stocks')
                .update({ quantity: (Number(existingStock.quantity) || 0) + (Number(cancelledItem.qty) || 1) })
                .eq('id', cancelledItem.stockId);
            } else {
              await safeInsertWithShop(supabase, 'stocks', [{
                shop_id: stockShop,
                item_name: cancelledItem.name,
                quantity: Number(cancelledItem.qty) || 1,
                cost_price: Number(cancelledItem.cost) || 0,
                selling_price: Number(cancelledItem.price) || 0,
                image_url: cancelledItem.image_url || cancelledItem.imageUrl || '',
                notes: `#INSTOCK# ຈາກການຍົກເລີກອໍເດີ (Order: ${orderId}) [SHOP:${stockShop}]`
              }]);
            }
          } else {
            await safeInsertWithShop(supabase, 'stocks', [{
              shop_id: stockShop,
              item_name: cancelledItem.name,
              quantity: Number(cancelledItem.qty) || 1,
              cost_price: Number(cancelledItem.cost) || 0,
              selling_price: Number(cancelledItem.price) || 0,
              image_url: cancelledItem.image_url || cancelledItem.imageUrl || '',
              notes: `#INSTOCK# ຈາກການຍົກເລີກອໍເດີ (Order: ${orderId}) [SHOP:${stockShop}]`
            }]);
          }
          setToast({ msg: '📦 ນຳສິນຄ້າເຂົ້າສະຕັອກ ແລະ ລຶບອອກຈາກອໍເດີສຳເລັດ', type: 'success' });
          movedCancelledItemToStock = true;
          newItems.splice(itemIdx, 1);
          updateData.items = newItems;
        }
      }

      // Recalculate order financial totals excluding cancelled items so bills & COD never overcharge
      const nonCancelled = newItems.filter((it: any) => it && it.status !== 'ຍົກເລີກອໍເດີ');
      const itemsSubtotal = nonCancelled.reduce(
        (sum: number, it: any) => sum + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1),
        0
      );
      const discAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(cleanedNotes ?? order.notes));
      const recalcSales = Math.max(0, itemsSubtotal - discAmt);
      const recalcCost = nonCancelled.reduce(
        (sum: number, it: any) => sum + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1),
        0
      );
      const recalcProfit =
        recalcSales - recalcCost - (Number(order.shipping_fee) || 0) - (Number(order.total_expenses) || 0);
      updateData.total_sales = recalcSales;
      updateData.price = recalcSales;
      updateData.total_cost = recalcCost;
      updateData.total_profit = recalcProfit;

      recordLocalOrderPatch(orderId, {
        items: [...newItems],
        status: newMainStatus,
        notes: cleanedNotes ?? undefined,
        status_updated_at: nowIso,
        total_sales: recalcSales,
        price: recalcSales,
        total_cost: recalcCost,
        total_profit: recalcProfit,
      });
      // Sync final items & recalculated totals in local state
      setOrders(prev =>
        prev.map(o =>
          o.id === orderId
            ? {
                ...o,
                items: [...newItems],
                status: newMainStatus,
                notes: cleanedNotes ?? undefined,
                status_updated_at: nowIso,
                total_sales: recalcSales,
                price: recalcSales,
                total_cost: recalcCost,
                total_profit: recalcProfit,
              }
            : o
        )
      );

      const { error: updateErr } = await supabase.from('orders').update(updateData).eq('id', orderId);
      if (updateErr) throw updateErr;
      window.dispatchEvent(new CustomEvent('local_order_updated', {
        detail: { type: 'status_update', oldStatus: order.status, newStatus: newMainStatus, source: 'order_list' }
      }));
      if (movedCancelledItemToStock) {
        setToast({ msg: 'ຍ້າຍເຂົ້າສະຕັອກແລ້ວ', type: 'success' });
      } else {
        showUndoToast(newStatus, [undoSnapshot]);
      }
      if (newStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || newStatus === 'ຂອງມາຮອດແລ້ວ') {
        setArrivedNotifyOrderId(orderId);
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      recentLocalPatchesRef.current.delete(orderId);
      setToast({ msg: '❌ ບໍ່ສາມາດອັບເດດສະຖານະສິນຄ້າໄດ້', type: 'error' });
      fetchOrders();
    }
  };

  const [statusModal, setStatusModal] = useState<string | null>(null);
  const [itemStatusModal, setItemStatusModal] = useState<{ orderId: string, itemIndex: number } | null>(null);
  const [filterStatusModal, setFilterStatusModal] = useState(false);
  const [billModal,   setBillModal]   = useState<Order | null>(null);
  const [priceModalOrder, setPriceModalOrder] = useState<Order | null>(null);
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [batchStatusModalOpen, setBatchStatusModalOpen] = useState(false);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [costBatches, setCostBatches] = useState<OrderCostBatch[]>(() =>
    readCachedOrderCostBatches(getCurrentShopSlug())
  );
  const [batchOrdererPresets, setBatchOrdererPresets] = useState<string[]>(() =>
    readCachedBatchOrderers(getCurrentShopSlug())
  );
  const [staffOrdererNames, setStaffOrdererNames] = useState<string[]>([]);
  const costBatchesRef = useRef<OrderCostBatch[]>(costBatches);
  useEffect(() => {
    costBatchesRef.current = costBatches;
  }, [costBatches]);
  const [batchCostModalOpen, setBatchCostModalOpen] = useState(false);
  const [batchCostModalInitialId, setBatchCostModalInitialId] = useState<string | null>(null);
  const [activeBatchFilterId, setActiveBatchFilterId] = useState<string | null>(null);
  useBackButton(isActive !== false && Boolean(activeBatchFilterId), () => setActiveBatchFilterId(null));
  useEffect(() => {
    if (!showOverview) {
      setOverdueFilter(null);
    }
  }, [showOverview]);

  const handleUpdateOverdueThresholds = useCallback(
    (next: OverdueThresholds) => {
      const saved = saveOverdueThresholds(userShopSlug || getCurrentShopSlug(), next);
      setOverdueThresholds(saved);
      setToast({
        msg: `ບັນທຶກກຳນົດອໍເດີຄ້າງແລ້ວ (ສັ່ງ ${saved.orderedDays} ມື້ / ຮັບ ${saved.pickupDays} ມື້)`,
        type: 'success',
      });
    },
    [userShopSlug]
  );
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [shippingModal, setShippingModal] = useState<Order | null>(null);
  const [showReset,   setShowReset]   = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [updatingId,  setUpdatingId]  = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [keepDeletedOrderDeposit, setKeepDeletedOrderDeposit] = useState(true);
  const [deletingOrder, setDeletingOrder] = useState(false);
  const [shopName,    setShopName]    = useState(() => {
    if (currentUser?.shopName) return currentUser.shopName;
    if (typeof window !== 'undefined') {
      return localStorage.getItem('shopName') || 'ຮ້ານ ນໍ້າຝົນ';
    }
    return 'ຮ້ານ ນໍ້າຝົນ';
  });
  const [shopPhone,   setShopPhone]   = useState(() => {
    if (currentUser) {
      const isNamfon = currentUser.shopSlug === 'namfon' || (!currentUser.isStaff && currentUser.phone === '2055796816');
      const ownerPhone = currentUser.isStaff ? (currentUser.ownerPhone || '') : (currentUser.phone || '');
      return isNamfon ? '020 5579 6816' : formatPhoneWithZero(ownerPhone);
    }
    if (typeof window !== 'undefined') {
      const localSlug = (localStorage.getItem('shopSlug') || 'namfon').toLowerCase();
      const isNamfon = localSlug === 'namfon' || localSlug === '2055796816';
      const p = localStorage.getItem('shopPhone');
      if (isNamfon) return (p && !p.includes('59234594')) ? p : '020 5579 6816';
      return (p && !p.includes('5579 6816') && !p.includes('55796816')) ? formatPhoneWithZero(p) : '';
    }
    return '';
  });
  const [transportPhones, setTransportPhones] = useState<TransportPhones>(() =>
    getLocalTransportPhones(currentUser?.shopSlug)
  );

  useEffect(() => {
    if (initialBillOrder) {
      setBillModal(initialBillOrder);
      if (initialBillOrder.id) {
        setOrders(prev => {
          const exists = prev.some(o => o.id === initialBillOrder.id);
          if (exists) {
            return prev.map(o => o.id === initialBillOrder.id ? { ...o, ...initialBillOrder } : o);
          }
          const created_atVal = initialBillOrder.created_at ? new Date(initialBillOrder.created_at).getTime() : Date.now();
          const newOrder = { ...initialBillOrder, __created_atVal: created_atVal };
          return [newOrder, ...prev];
        });
      }
      if (onClearInitialBillOrder) {
        onClearInitialBillOrder();
      }
    }
  }, [initialBillOrder, onClearInitialBillOrder]);
  const SERVER_PAGE_SIZE = 150;
  const [visibleCount, setVisibleCount] = useState(150);
  const [loadIncrement, setLoadIncrement] = useState(150);
  const [serverPage, setServerPage] = useState(0);
  const [hasMoreServerOrders, setHasMoreServerOrders] = useState(false);
  const [loadingMoreServer, setLoadingMoreServer] = useState(false);
  const [serverSearchLoading, setServerSearchLoading] = useState(false);
  const loadedAllFromServerRef = useRef(false);
  const mobileListRef = useRef<HTMLDivElement | null>(null);
  const desktopTableRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState({
    mobileOffset: 0,
    desktopOffset: 0,
    viewportHeight: 900,
  });
  const [hideCostsPref, setHideCostsPref] = useState(false);
  const hideCosts = !canViewCostProfit || hideCostsPref;
  const [highlightedOrders, setHighlightedOrders] = useState<Record<string, boolean>>({});
  const [copiedNameId, setCopiedNameId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null);
  const [expandedCustomerIds, setExpandedCustomerIds] = useState<Record<string, boolean>>({});
  const [arrivedNotifyTemplates, setArrivedNotifyTemplates] = useState<string[]>(() =>
    getStoredArrivedNotifyTemplates()
  );
  const [waShippingFooter, setWaShippingFooter] = useState<string>(() =>
    getStoredWaShippingFooter()
  );
  const [shippingLinkLabel, setShippingLinkLabel] = useState<string>(() =>
    getStoredShippingLinkLabel()
  );

  const handleCopyCustomerName = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    setExpandedCustomerIds(prev => ({ ...prev, [id]: !prev[id] }));
    if (name) {
      void copyToClipboard(name);
      setCopiedNameId(id);
      setTimeout(() => setCopiedNameId(null), 2000);
      try { Swal.close(); } catch {}
      Swal.fire({
        toast: true,
        position: 'top',
        icon: 'success',
        title: 'ຄັດລອກຊື່ແລ້ວ! ✅',
        showConfirmButton: false,
        timer: 1400,
        timerProgressBar: false,
        didOpen: (toast) => {
          toast.onclick = () => { try { Swal.close(); } catch {} };
          setTimeout(() => { try { Swal.close(); } catch {} }, 1400);
        },
      });
    }
  };

  const handleCopyPhone = (e: React.MouseEvent, phone: string, label: string) => {
    e.stopPropagation();
    if (!phone) return;
    const textToCopy = getCopyablePhoneNumber(phone) || phone;
    void copyToClipboard(textToCopy);
    setCopiedPhone(phone);
    setTimeout(() => setCopiedPhone(null), 2000);
    try { Swal.close(); } catch {}
    Swal.fire({
      toast: true,
      position: 'top',
      icon: 'success',
      title: `ຄັດລອກ${label}ແລ້ວ! ✅`,
      showConfirmButton: false,
      timer: 1400,
      timerProgressBar: false,
      didOpen: (toast) => {
        toast.onclick = () => { try { Swal.close(); } catch {} };
        setTimeout(() => { try { Swal.close(); } catch {} }, 1400);
      },
    });
  };

  const handleCopyName = (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    void copyToClipboard(name);
    setCopiedNameId(id);
    setTimeout(() => setCopiedNameId(null), 2000);
  };

  useEffect(() => {
    setVisibleCount(150);
    setLoadIncrement(150);
  }, [deferredSearch, statusFilter, overdueFilter, dateFilter, customMonth, periodType]);


  // ── Load localStorage ─────────────────────────────────────────────────
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedTheme = localStorage.getItem('orderTableTheme') || 'default';
      setTheme(savedTheme);
      const localSlug = (currentUser?.shopSlug || localStorage.getItem('shopSlug') || 'namfon').toLowerCase();
      const isNamfon = localSlug === 'namfon' || localSlug === '2055796816';
      const name = currentUser?.shopName || localStorage.getItem('shopName') || (isNamfon ? 'ຮ້ານ ນໍ້າຝົນ' : 'PreOrder');
      setShopName(name);

      let phone = '';
      if (currentUser) {
        const ownerPhone = currentUser.isStaff ? (currentUser.ownerPhone || '') : (currentUser.phone || '');
        phone = isNamfon ? '020 5579 6816' : formatPhoneWithZero(ownerPhone);
      }
      if (!phone) {
        const localPhone = localStorage.getItem('shopPhone');
        if (isNamfon) {
          phone = (localPhone && !localPhone.includes('59234594')) ? localPhone : '020 5579 6816';
        } else {
          phone = (localPhone && !localPhone.includes('5579 6816') && !localPhone.includes('55796816')) ? formatPhoneWithZero(localPhone) : '';
        }
      }
      setShopPhone(phone);
      setTransportPhones(getLocalTransportPhones(localSlug));
      setArrivedNotifyTemplates(getStoredArrivedNotifyTemplates(localSlug));
      setWaShippingFooter(getStoredWaShippingFooter(localSlug));
      setShippingLinkLabel(getStoredShippingLinkLabel(localSlug));
      setOverdueThresholds(getOverdueThresholds(currentUser?.shopSlug || getCurrentShopSlug()));

      const settingKey = isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${localSlug}___`;
      supabase
        .from('notes')
        .select('content')
        .eq('title', settingKey)
        .maybeSingle()
        .then(({ data }) => {
          if (data?.content) {
            try {
              const obj = JSON.parse(data.content);
              if (obj?.transportPhones && typeof obj.transportPhones === 'object') {
                const loaded: TransportPhones = sanitizeTransportPhones(obj.transportPhones);
                setTransportPhones(loaded);
                saveLocalTransportPhones(loaded, localSlug);
              }
              if (Array.isArray(obj?.arrivedNotifyTemplates) && obj.arrivedNotifyTemplates.length > 0) {
                const loadedArrived = normalizeArrivedNotifyTemplates(obj.arrivedNotifyTemplates);
                setArrivedNotifyTemplates(loadedArrived);
                saveStoredArrivedNotifyTemplates(loadedArrived, localSlug);
              }
              if (typeof obj?.waShippingFooter === 'string') {
                const loadedFooter = obj.waShippingFooter.trim().slice(0, 500);
                setWaShippingFooter(loadedFooter);
                saveStoredWaShippingFooter(loadedFooter, localSlug);
              }
              if (typeof obj?.shippingLinkLabel === 'string') {
                const loadedLabel = obj.shippingLinkLabel.trim().slice(0, 200);
                setShippingLinkLabel(loadedLabel);
                saveStoredShippingLinkLabel(loadedLabel, localSlug);
              }
            } catch {}
          }
        });

      const handleTransportPhonesUpdated = (ev: Event) => {
        const detail = (ev as CustomEvent<TransportPhones>).detail;
        if (detail) {
          setTransportPhones({
            anousith: (detail.anousith || '').trim(),
            hal: (detail.hal || '').trim(),
          });
        } else {
          setTransportPhones(getLocalTransportPhones(localSlug));
        }
      };
      const handleArrivedTemplatesUpdated = (ev: Event) => {
        const detail = (ev as CustomEvent<{ templates?: string[] }>).detail;
        if (detail?.templates && Array.isArray(detail.templates)) {
          setArrivedNotifyTemplates(normalizeArrivedNotifyTemplates(detail.templates));
        } else {
          setArrivedNotifyTemplates(getStoredArrivedNotifyTemplates(localSlug));
        }
      };
      const handleShopProfileUpdated = (ev: Event) => {
        const detail = (
          ev as CustomEvent<{ shopSlug?: string; phone?: string; shopPhone?: string; shopName?: string }>
        ).detail;
        if (!detail) return;
        if (detail.shopSlug && detail.shopSlug.toLowerCase() !== localSlug) return;
        const nextPhoneRaw = detail.shopPhone || detail.phone || '';
        if (nextPhoneRaw) {
          const digits = nextPhoneRaw.replace(/\D/g, '');
          if (isNamfon || (digits !== '2055796816' && digits !== '02055796816' && digits !== '8562055796816')) {
            setShopPhone(formatPhoneWithZero(nextPhoneRaw));
          }
        }
        if (typeof detail.shopName === 'string' && detail.shopName.trim()) {
          setShopName(detail.shopName.trim());
        }
      };
      window.addEventListener('transportPhonesUpdated', handleTransportPhonesUpdated);
      window.addEventListener('arrived_notify_templates_updated', handleArrivedTemplatesUpdated);
      window.addEventListener('shop_profile_updated', handleShopProfileUpdated);

      try {
        const storedHighlights = localStorage.getItem('highlightedOrders');
        if (storedHighlights) {
          setHighlightedOrders(JSON.parse(storedHighlights));
        }
      } catch (e) {
        console.error('Failed to load highlighted orders', e);
      }
      return () => {
        window.removeEventListener('transportPhonesUpdated', handleTransportPhonesUpdated);
        window.removeEventListener('arrived_notify_templates_updated', handleArrivedTemplatesUpdated);
        window.removeEventListener('shop_profile_updated', handleShopProfileUpdated);
      };
    }
  }, [currentUser]);

  const toggleHighlight = (orderId: string, e?: React.MouseEvent) => {
    if (e) {
      const target = e.target as HTMLElement;
      if (target.closest('button') || target.closest('input') || target.closest('a') || target.closest('select')) {
        return;
      }
    }
    setHighlightedOrders(prev => {
      const next = { ...prev };
      if (next[orderId]) {
        delete next[orderId];
      } else {
        next[orderId] = true;
      }
      localStorage.setItem('highlightedOrders', JSON.stringify(next));
      return next;
    });
  };

  const saveTheme = (t: string) => {
    setTheme(t);
    if (typeof window !== 'undefined') localStorage.setItem('orderTableTheme', t);
  };

    const normalizeOrderList = useCallback((rows: any[]) => {
      const filtered = filterOrdersForCurrentShop(rows);
      const seen = new Set<string>();
      const arr: any[] = [];
      for (const d of filtered) {
        const key = String(d?.id || '');
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const created_atVal = d.created_at ? new Date(d.created_at).getTime() : (d.created_at_client || Date.now());
        arr.push({ ...d, __created_atVal: created_atVal });
      }
      arr.sort((a: any, b: any) => (b.__created_atVal || 0) - (a.__created_atVal || 0) || String(b.id).localeCompare(String(a.id)));
      return arr;
    }, []);

    const AUTO_HYDRATE_MAX_ROWS = 5000;

    // Supabase listeners and Realtime:
    // 1) Instant First Paint: fetch 150 newest orders via composite index (~150ms)
    // 2) Seamless Background Hydrate: silently loads remaining orders (up to 5,000) so all historical orders,
    //    monthly filters, and status badges stay 100% accurate while Virtual List keeps DOM tiny & 60 FPS.
    const fetchOrders = useCallback(async (cacheTtlMs = 0) => {
      const startEpoch = fetchEpochRef.current;
      if (loadedAllFromServerRef.current) {
        const { data, error } = await fetchAllOrders(
          cacheTtlMs > 0 ? { cacheTtlMs, maxRows: AUTO_HYDRATE_MAX_ROWS } : { maxRows: AUTO_HYDRATE_MAX_ROWS }
        );
        if (!error && data && fetchEpochRef.current === startEpoch) {
          const allNormalized = mergeRecentLocalPatches(normalizeOrderList(data));
          ordersRef.current = allNormalized as any;
          setOrders(allNormalized as any);
          setHasMoreServerOrders(data.length >= AUTO_HYDRATE_MAX_ROWS);
          const d = new Date();
          setLastUpdatedTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
          if (isInitialLoad.current) isInitialLoad.current = false;
        }
        setLoading(false);
        return;
      }

      const pageRes = await fetchOrdersPage({ page: 0, pageSize: SERVER_PAGE_SIZE });
      if (!pageRes.error && pageRes.data && fetchEpochRef.current === startEpoch) {
        const nextArr = mergeRecentLocalPatches(normalizeOrderList(pageRes.data));
        setOrders((prev) => {
          const merged =
            prev.length > SERVER_PAGE_SIZE && !isInitialLoad.current
              ? mergeRecentLocalPatches(normalizeOrderList([...nextArr, ...prev]))
              : nextArr;
          ordersRef.current = merged as any;
          return merged as any;
        });
        setServerPage(0);
        setHasMoreServerOrders(pageRes.hasMore);
        const d = new Date();
        setLastUpdatedTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
        if (isInitialLoad.current) isInitialLoad.current = false;
        setLoading(false);

        // Background hydrate remaining orders so all 1,400+ historical bills appear automatically right after first paint
        if (pageRes.hasMore) {
          const hydrateEpoch = fetchEpochRef.current;
          void (async () => {
            const { data: fullData, error: fullErr } = await fetchAllOrders({
              cacheTtlMs: Math.max(cacheTtlMs, 10_000),
              maxRows: AUTO_HYDRATE_MAX_ROWS,
            });
            if (!fullErr && fullData && fullData.length > 0 && fetchEpochRef.current === hydrateEpoch) {
              const allNormalized = mergeRecentLocalPatches(normalizeOrderList(fullData));
              loadedAllFromServerRef.current = fullData.length < AUTO_HYDRATE_MAX_ROWS;
              ordersRef.current = allNormalized as any;
              setOrders(allNormalized as any);
              setHasMoreServerOrders(fullData.length >= AUTO_HYDRATE_MAX_ROWS);
              setVisibleCount((prev) => Math.max(prev, allNormalized.length));
            }
          })();
        }
        return;
      }
      setLoading(false);
    }, [mergeRecentLocalPatches, normalizeOrderList]);

    const loadMoreFromServer = useCallback(async () => {
      if (loadingMoreServer || !hasMoreServerOrders) return;
      setLoadingMoreServer(true);
      try {
        const nextPage = serverPage + 1;
        const pageRes = await fetchOrdersPage({ page: nextPage, pageSize: SERVER_PAGE_SIZE });
        if (!pageRes.error && pageRes.data.length > 0) {
          setOrders((prev) => normalizeOrderList([...prev, ...pageRes.data]) as any);
          setServerPage(nextPage);
          setHasMoreServerOrders(pageRes.hasMore);
          setVisibleCount((prev) => prev + SERVER_PAGE_SIZE);
        } else {
          setHasMoreServerOrders(false);
        }
      } finally {
        setLoadingMoreServer(false);
      }
    }, [hasMoreServerOrders, loadingMoreServer, normalizeOrderList, serverPage]);

    const loadAllFromServer = useCallback(async () => {
      if (loadingMoreServer) return;
      setLoadingMoreServer(true);
      try {
        const { data, error } = await fetchAllOrders({ cacheTtlMs: 15_000 });
        if (!error && data) {
          const allNormalized = normalizeOrderList(data);
          loadedAllFromServerRef.current = true;
          setOrders(allNormalized as any);
          setHasMoreServerOrders(false);
          setVisibleCount(allNormalized.length);
        }
      } finally {
        setLoadingMoreServer(false);
      }
    }, [loadingMoreServer, normalizeOrderList]);

    // Server-side search assist: when older pages exist on server, query Postgres directly so searching old orders never misses
    useEffect(() => {
      const q = deferredSearch.trim();
      if (!hasMoreServerOrders || q.length < 2) return;
      let cancelled = false;
      const timer = setTimeout(async () => {
        setServerSearchLoading(true);
        try {
          const res = await fetchOrdersPage({ page: 0, pageSize: 200, search: q });
          if (!cancelled && !res.error && res.data.length > 0) {
            setOrders((prev) => normalizeOrderList([...prev, ...res.data]) as any);
          }
        } finally {
          if (!cancelled) setServerSearchLoading(false);
        }
      }, 220);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }, [deferredSearch, hasMoreServerOrders, normalizeOrderList]);

    const handleSmartRefresh = async () => {
      setLoading(true);
      try {
        // 1. Check if server deployed a new app version
        try {
          const res = await fetchWithTimeout(`/version.txt?t=${Date.now()}`, {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' }
          }, 8_000);
          if (res.ok) {
            const serverVer = (await res.text()).trim();
            const currentBuildId = process.env.NEXT_PUBLIC_APP_BUILD_ID || '';
            const savedVer = typeof window !== 'undefined' ? localStorage.getItem('app_build_version') : '';

            if (serverVer && ((currentBuildId && serverVer !== currentBuildId) || (savedVer && serverVer !== savedVer))) {
              if (typeof window !== 'undefined') {
                localStorage.setItem('app_build_version', serverVer);
              }
              setToast({ msg: 'ພົບການອັບເດດໃໝ່! ກຳລັງຣີເຟຣຊແອັບ...', type: 'info' });
              if (typeof window !== 'undefined' && 'caches' in window) {
                try {
                  const cacheKeys = await caches.keys();
                  await Promise.all(cacheKeys.map(k => caches.delete(k)));
                } catch (e) {}
              }
              setTimeout(() => {
                window.location.reload();
              }, 400);
              return;
            } else if (serverVer && !savedVer) {
              if (typeof window !== 'undefined') {
                localStorage.setItem('app_build_version', serverVer);
              }
            }
          }
        } catch (err) {
          console.warn('Version check error:', err);
        }

        // 2. Fetch fresh orders data
        invalidateOrderFetchCache('orders');
        await fetchOrders(0);
        setToast({ msg: 'ອັບເດດຂໍ້ມູນລ່າສຸດແລ້ວ', type: 'success' });
      } catch (err) {
        console.error('Refresh error:', err);
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      if (isActive) {
        fetchOrders(12_000);
        if (canViewCostProfit) {
          const slug = getCurrentShopSlug();
          loadOrderCostBatches(slug).then((list) => {
            setCostBatches(list);
          });
          loadBatchOrderers(slug).then((names) => {
            setBatchOrdererPresets(names);
          });
          fetchStaffRoster(slug)
            .then((roster) => {
              setStaffOrdererNames(
                roster
                  .filter((m) => m.status === 'active' && m.name)
                  .map((m) => m.name.trim())
                  .filter(Boolean)
              );
            })
            .catch(() => {});
        }
      }
    }, [isActive, fetchOrders, canViewCostProfit]);

    useEffect(() => {
      if (!isActive) return;
      fetchOrders(12_000);

      const ordersChannel = supabase
        .channel('orders_changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, (payload: any) => {
          invalidateOrderFetchCache('orders');
          fetchOrders(0);
          const data = payload.new;
          if (data && !isInitialLoad.current && isOrderForCurrentShop(data)) {
            if (recentSplitIdsRef.current.has(String(data.id))) {
              return;
            }
            const customer = data.customer_name || 'ลูกค้าทั่วไป';
            if (payload.eventType === 'UPDATE') {
              setToast({ msg: `อัปเดตข้อมูลของ ${customer} แล้ว!`, type: 'success' });
            } else if (payload.eventType === 'INSERT') {
              setToast({ msg: `มีออเดอร์ใหม่จาก ${customer}!`, type: 'success' });
            }
          }
        })
        .subscribe();

      // Re-sync after the phone/tab wakes up or the network returns (realtime events may be missed while offline)
      let hiddenAt = 0;
      const handleVisibilityResync = () => {
        if (document.visibilityState === 'hidden') {
          hiddenAt = Date.now();
        } else if (hiddenAt && Date.now() - hiddenAt >= 15_000) {
          hiddenAt = 0;
          invalidateOrderFetchCache('orders');
          fetchOrders(0);
        }
      };
      const handleOnlineResync = () => {
        invalidateOrderFetchCache('orders');
        fetchOrders(0);
      };
      let localSyncTimer: ReturnType<typeof setTimeout> | null = null;
      const handleLocalOrderSync = (ev: Event) => {
        // OrderList already updates its own optimistic state directly; skip redundant 1,400-row self-refetch
        const detail = (ev as CustomEvent<{ source?: string }>)?.detail;
        if (detail?.source === 'order_list') return;
        if (localSyncTimer) clearTimeout(localSyncTimer);
        localSyncTimer = setTimeout(() => {
          localSyncTimer = null;
          fetchOrders(0);
        }, 160);
      };
      document.addEventListener('visibilitychange', handleVisibilityResync);
      window.addEventListener('online', handleOnlineResync);
      window.addEventListener('local_order_updated', handleLocalOrderSync);

      const fetchWalletsAndCompanyData = async (cacheTtlMs = 0) => {
        const opts = cacheTtlMs > 0 ? { cacheTtlMs } : {};
        const [{ data: wData }, { data: stData }, { data: txData }] = await Promise.all([
          fetchAllWallets(opts),
          fetchStockRows(undefined, opts),
          fetchAllTransactions(opts),
        ]);
        const curShop = getCurrentShopSlug();
        const filteredWallets = filterWalletsForCurrentShop(wData || [], curShop);
        setWallets(filteredWallets as Wallet[]);
        setStocks(filterStocksForCurrentShop(stData || [], curShop));
        const validWIds = new Set(filteredWallets.map((w: any) => w.id));
        setTransactions(filterTransactionsForCurrentShop(txData || [], validWIds, curShop));
      };
      fetchWalletsAndCompanyData(12_000);

      const walletsChannel = supabase
        .channel('wallets_changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'wallets' }, () => {
          invalidateOrderFetchCache('wallets');
          fetchWalletsAndCompanyData(0);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stocks' }, () => {
          invalidateOrderFetchCache('stocks');
          fetchWalletsAndCompanyData(0);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'transactions' }, () => {
          invalidateOrderFetchCache('transactions');
          fetchWalletsAndCompanyData(0);
        })
        .subscribe();

      const curShop = getCurrentShopSlug();
      const isNamfon = curShop === 'namfon';
      const counterKey = isNamfon ? 'costCounter' : `costCounter_${curShop}`;

      const fetchCounter = async () => {
        const curShopNow = getCurrentShopSlug();
        const isNamfonNow = curShopNow === 'namfon';
        const key = isNamfonNow ? 'costCounter' : `costCounter_${curShopNow}`;
        const { data } = await supabase.from('settings').select('last_reset, last_reset_by').eq('id', key).maybeSingle();
        if (data) {
          setLastReset(data.last_reset ? new Date(data.last_reset) : null);
          setLastResetBy(data.last_reset_by || '');
        } else {
          setLastReset(null);
          setLastResetBy('');
        }
      };
      fetchCounter();

      const settingsChannel = supabase
        .channel(`settings_changes_${counterKey}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: `id=eq.${counterKey}` }, () => {
          fetchCounter();
        })
        .subscribe();

    return () => {
      if (localSyncTimer) clearTimeout(localSyncTimer);
      document.removeEventListener('visibilitychange', handleVisibilityResync);
      window.removeEventListener('online', handleOnlineResync);
      window.removeEventListener('local_order_updated', handleLocalOrderSync);
      supabase.removeChannel(ordersChannel);
      supabase.removeChannel(walletsChannel);
      supabase.removeChannel(settingsChannel);
    };
  }, [isActive, fetchOrders]);

  // ── Date helpers ──────────────────────────────────────────────────────
  const thisYM = useMemo(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const prevYM = useMemo(() => {
    const d = new Date(); d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);

  const activeBatchFilter = useMemo(
    () => (activeBatchFilterId ? costBatches.find((b) => b.id === activeBatchFilterId) || null : null),
    [activeBatchFilterId, costBatches]
  );
  const showPendingItemsOnly = Boolean(activeBatchFilter && !activeBatchFilter.appliedAt);
  const pendingItemCount = useMemo(() => canViewCostProfit && selectedOrders.length
    ? pendingCostSelection(selectedOrders, orders).count : 0, [canViewCostProfit, selectedOrders, orders]);

  const pendingBatchCount = useMemo(
    () => costBatches.filter((b) => !(b.appliedAt && b.totalKip > 0)).length,
    [costBatches]
  );

  const overdueSummary = useMemo(
    () => summarizeOverdueOrders(orders, overdueThresholds, now),
    [orders, overdueThresholds, now]
  );

  // ── Filtered orders (Ultra-Fast 0.1ms Engine) ─────────────────────────
  const { filteredOrders, amountMatchMap, parsedAmountQuery } = useMemo(() => {
    const rawQ = deferredSearch.trim();
    const qLower = rawQ.toLowerCase();
    const matchMap = new Map<string, OrderAmountMatch>();

    // Stage 1: Filter by active batch category OR overdue filter OR status & date
    const activeBatchOrderSet = activeBatchFilter ? new Set(activeBatchFilter.appliedAt
      ? activeBatchFilter.orderIds
      : pendingCostSelection(activeBatchFilter.orderIds, orders).orderIds) : null;
    const stage1 = activeBatchOrderSet
      ? orders.filter((o) => activeBatchOrderSet.has(o.id))
      : overdueFilter
        ? orders.filter((o) => matchesOverdueFilter(overdueSummary.byOrderId[o.id], overdueFilter))
        : orders.filter(o => {
      let matchStatus = false;
      if (statusFilter === 'all') {
        matchStatus = o.status !== CANCELLED_ORDER_STATUS;
      } else if (statusFilter === CANCELLED_ORDER_STATUS) {
        matchStatus =
          o.status === CANCELLED_ORDER_STATUS ||
          (o.items || []).some((i) => i.status === CANCELLED_ORDER_STATUS);
      } else if (o.status === CANCELLED_ORDER_STATUS) {
        matchStatus = false;
      } else if (statusFilter === 'pending_notify') {
        const maxRoundsStr = typeof window !== 'undefined' ? localStorage.getItem('maxNotifyRounds') : '3';
        const maxRounds = Math.max(1, Math.min(5, parseInt(maxRoundsStr || '3', 10) || 3));
        const notifyCount = getOrderNotifyCount(o.notes, o.status);

        if ((o.status === 'ສົ່ງບິນແລ້ວ' || o.status === 'ແຈ້ງລູກຄ້າແລ້ວ') && notifyCount < maxRounds) {
          const delayStr = typeof window !== 'undefined' ? localStorage.getItem('notifyDelay') : '0';
          const delayMins = parseInt(delayStr || '0', 10);
          const updatedAt = tsToDate(o.status_updated_at) || tsToDate(o.created_at);
          if (updatedAt) {
            const mins = (Date.now() - updatedAt.getTime()) / 60000;
            matchStatus = mins >= delayMins;
          } else {
            matchStatus = true;
          }
        }
      } else if (statusFilter === 'pending_slip') {
        matchStatus = Boolean(parseDepositClaim(o.notes));
      } else if (statusFilter === 'starred') {
        matchStatus = (o.notes || '').includes('#STARRED#');
      } else if (statusFilter === 'ສົ່ງເຄື່ອງແລ້ວ' || statusFilter === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') {
        const isSent = (s?: string) => s === 'ສົ່ງເຄື່ອງແລ້ວ' || s === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ';
        matchStatus = isSent(o.status) || (o.items || []).some(i => isSent(i.status));
      } else if (statusFilter === 'ເຄື່ອງມາຮອດແລ້ວ' || statusFilter === 'ຂອງມາຮອດແລ້ວ' || statusFilter === 'ของมาถึงแล้ว') {
        const isArr = (s?: string) => s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ' || s === 'ของมาถึงแล้ว';
        matchStatus = isArr(o.status) || (o.items || []).some(i => isArr(i.status));
      } else {
        matchStatus = o.status === statusFilter || (o.items || []).some(i => i.status === statusFilter || (statusFilter === 'ຮັບອໍເດີແລ້ວ' && (!i.status || i.status === '')));
      }

      let matchPeriod = true;
      // When searching by name/phone/item/id/amount, search across ALL orders regardless of period
      if (!periodRange.isAll && !rawQ) {
        const orderDate = tsToDate(o.created_at);
        if (orderDate) {
          matchPeriod = orderDate >= periodRange.start && orderDate <= periodRange.end;
        }
      }

      return matchStatus && matchPeriod;
    });

    if (overdueFilter && !activeBatchOrderSet) {
      stage1.sort((a, b) => {
        const evalA = overdueSummary.byOrderId[a.id];
        const evalB = overdueSummary.byOrderId[b.id];
        const daysDiff = (evalB?.daysElapsed ?? 0) - (evalA?.daysElapsed ?? 0);
        if (daysDiff !== 0) return daysDiff;
        const critDiff = (evalB?.severity === 'critical' ? 1 : 0) - (evalA?.severity === 'critical' ? 1 : 0);
        if (critDiff !== 0) return critDiff;
        return String(b.id).localeCompare(String(a.id));
      });
    }

    if (!rawQ) {
      return { filteredOrders: stage1, amountMatchMap: matchMap, parsedAmountQuery: null };
    }

    // Stage 2A: Amount / COD Search Mode
    if (searchMode === 'amount') {
      const parsedAmount = parseAmountSearchQuery(rawQ);
      if (!parsedAmount) {
        return { filteredOrders: [] as Order[], amountMatchMap: matchMap, parsedAmountQuery: null };
      }

      const matched: { order: Order; match: OrderAmountMatch }[] = [];
      for (let i = 0; i < stage1.length; i++) {
        const o = stage1[i];
        const m = computeOrderAmountMatch(getOrderAmountBreakdown(o), parsedAmount);
        if (m) {
          matched.push({ order: o, match: m });
          matchMap.set(o.id, m);
        }
      }

      matched.sort((a, b) => b.match.score - a.match.score);
      return {
        filteredOrders: matched.map((x) => x.order),
        amountMatchMap: matchMap,
        parsedAmountQuery: parsedAmount,
      };
    }

    // Stage 2B: Fast Pre-processed Text Match & Ranking (Sub-millisecond)
    const cleanQ = qLower.replace(/\D/g, '');
    const normQ = cleanQ.length >= 3 ? cleanQ.replace(/^(85620|020|20)/, '') : '';
    const qWords = qLower.split(/\s+/).filter(Boolean);

    const scored: { order: Order; score: number }[] = [];
    for (let i = 0; i < stage1.length; i++) {
      const o = stage1[i];
      const s = computeOrderMatchScore(o, qLower, cleanQ, normQ, qWords);
      if (s > 0) {
        scored.push({ order: o, score: s });
      }
    }

    // Sort by match quality (exact matches first, then prefix/contains)
    scored.sort((a, b) => b.score - a.score);
    return {
      filteredOrders: scored.map(s => s.order),
      amountMatchMap: matchMap,
      parsedAmountQuery: null,
    };
  }, [orders, deferredSearch, searchMode, statusFilter, overdueFilter, overdueSummary, dateFilter, customMonth, thisYM, prevYM, periodRange, activeBatchFilter]);

  // ── Windowed Virtual List + Auto-Scroll Server Pagination ────────────
  const displayedOrders = useMemo(
    () => filteredOrders.slice(0, visibleCount),
    [filteredOrders, visibleCount]
  );

  const mobileOffsets = useMemo(
    () => buildPrefixOffsets(displayedOrders.map((o) => estimateOrderRowHeight(o, 'mobile'))),
    [displayedOrders]
  );

  const desktopOffsets = useMemo(
    () => buildPrefixOffsets(displayedOrders.map((o) => estimateOrderRowHeight(o, 'desktop'))),
    [displayedOrders]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !isActive) return;
    if (displayedOrders.length <= 40) return;

    const findScrollParent = (node: HTMLElement | null): HTMLElement | null => {
      let cur = node?.parentElement || null;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const style = window.getComputedStyle(cur);
        if (/(auto|scroll|overlay)/.test(style.overflowY)) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    };

    const anchorEl =
      (mobileListRef.current && mobileListRef.current.offsetParent !== null
        ? mobileListRef.current
        : desktopTableRef.current) ||
      mobileListRef.current ||
      desktopTableRef.current;
    const scrollParent = findScrollParent(anchorEl);

    let rafId = 0;
    const measure = () => {
      rafId = 0;
      const containerTop = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
      const vh = scrollParent ? scrollParent.clientHeight || window.innerHeight || 900 : window.innerHeight || 900;
      const mobileTop = mobileListRef.current ? mobileListRef.current.getBoundingClientRect().top : containerTop;
      const desktopTop = desktopTableRef.current ? desktopTableRef.current.getBoundingClientRect().top : containerTop;
      const nextMobile = Math.max(0, containerTop - mobileTop);
      const nextDesktop = Math.max(0, containerTop - desktopTop);
      setScrollMetrics((prev) =>
        Math.abs(prev.mobileOffset - nextMobile) < 24 &&
        Math.abs(prev.desktopOffset - nextDesktop) < 24 &&
        prev.viewportHeight === vh
          ? prev
          : { mobileOffset: nextMobile, desktopOffset: nextDesktop, viewportHeight: vh }
      );
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(measure);
    };

    measure();
    // Listen on scrollParent, window, AND capture-phase document so nested overflow-y-auto containers never miss scroll events
    scrollParent?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      scrollParent?.removeEventListener('scroll', schedule);
      window.removeEventListener('scroll', schedule);
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, [isActive, displayedOrders.length]);

  const mobileWindow = useMemo(
    () =>
      computeVirtualWindow({
        offsets: mobileOffsets,
        scrollOffset: scrollMetrics.mobileOffset,
        viewportHeight: scrollMetrics.viewportHeight,
        overscan: 10,
        minItemsToVirtualize: 40,
      }),
    [mobileOffsets, scrollMetrics.mobileOffset, scrollMetrics.viewportHeight]
  );

  const desktopWindow = useMemo(
    () =>
      computeVirtualWindow({
        offsets: desktopOffsets,
        scrollOffset: scrollMetrics.desktopOffset,
        viewportHeight: scrollMetrics.viewportHeight,
        overscan: 12,
        minItemsToVirtualize: 40,
      }),
    [desktopOffsets, scrollMetrics.desktopOffset, scrollMetrics.viewportHeight]
  );

  // Automatic infinite-scroll loader for remaining local rows + next server pages
  useEffect(() => {
    if (typeof window === 'undefined' || !isActive) return;
    const el = loadMoreSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (visibleCount >= filteredOrders.length && !hasMoreServerOrders) return;

    let scrollParent: HTMLElement | null = el.parentElement;
    while (scrollParent && scrollParent !== document.body && scrollParent !== document.documentElement) {
      if (/(auto|scroll|overlay)/.test(window.getComputedStyle(scrollParent).overflowY)) break;
      scrollParent = scrollParent.parentElement;
    }
    const rootEl =
      scrollParent && scrollParent !== document.body && scrollParent !== document.documentElement
        ? scrollParent
        : null;

    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        if (visibleCount < filteredOrders.length) {
          setVisibleCount((prev) => prev + loadIncrement);
        } else if (hasMoreServerOrders && !loadingMoreServer) {
          void loadMoreFromServer();
        }
      },
      { root: rootEl, rootMargin: '600px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [
    isActive,
    visibleCount,
    filteredOrders.length,
    loadIncrement,
    hasMoreServerOrders,
    loadingMoreServer,
    loadMoreFromServer,
  ]);

  // ── Total matching status count across all dates ─────────────────────
  const totalMatchingStatusCount = useMemo(() => {
    if (statusFilter === 'all') {
      return orders.filter((o) => o.status !== CANCELLED_ORDER_STATUS).length;
    }
    return orders.filter(o => {
      if (statusFilter === CANCELLED_ORDER_STATUS) {
        return (
          o.status === CANCELLED_ORDER_STATUS ||
          (o.items || []).some((i) => i.status === CANCELLED_ORDER_STATUS)
        );
      }
      if (o.status === CANCELLED_ORDER_STATUS) return false;
      if (statusFilter === 'pending_notify') {
        const maxRoundsStr = typeof window !== 'undefined' ? localStorage.getItem('maxNotifyRounds') : '3';
        const maxRounds = Math.max(1, Math.min(5, parseInt(maxRoundsStr || '3', 10) || 3));
        const notifyCount = getOrderNotifyCount(o.notes, o.status);
        return (o.status === 'ສົ່ງບິນແລ້ວ' || o.status === 'ແຈ້ງລູກຄ້າແລ້ວ') && notifyCount < maxRounds;
      }
      if (statusFilter === 'pending_slip') {
        return Boolean(parseDepositClaim(o.notes));
      }
      if (statusFilter === 'starred') {
        return (o.notes || '').includes('#STARRED#');
      }
      if (statusFilter === 'ສົ່ງເຄື່ອງແລ້ວ' || statusFilter === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') {
        const isSent = (st?: string) => st === 'ສົ່ງເຄື່ອງແລ້ວ' || st === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ';
        return isSent(o.status) || (o.items || []).some(i => isSent(i.status));
      }
      if (statusFilter === 'ເຄື່ອງມາຮອດແລ້ວ' || statusFilter === 'ຂອງມາຮອດແລ້ວ' || statusFilter === 'ของมาถึงแล้ว') {
        const isArr = (st?: string) => st === 'ເຄື່ອງມາຮອດແລ້ວ' || st === 'ຂອງມາຮອດແລ້ວ' || st === 'ของมาถึงแล้ว';
        return isArr(o.status) || (o.items || []).some(i => isArr(i.status));
      }
      return o.status === statusFilter || (o.items || []).some(i => i.status === statusFilter || (statusFilter === 'ຮັບອໍເດີແລ້ວ' && (!i.status || i.status === '')));
    }).length;
  }, [orders, statusFilter]);

  // ── Summary widget (Unified Company Cost: Order Cost + Stock Cost + Shipping + Expenses) ──
  const summaryStats = useMemo(() => {
    const start = Math.max(lastReset?.getTime() ?? 0, periodRange.isAll ? 0 : periodRange.start.getTime());
    const end = periodRange.isAll ? Infinity : periodRange.end.getTime();
    if (lastReset) return summarizeCostLines(orders.flatMap(orderCostLines), start, end);

    // Preserve company-level stock, cancellation and expense accounting. Only
    // replace the whole-order contribution for orders with separate item costs.
    const separate: Order[] = [];
    const otherOrders = orders.filter(order => {
      if (order.status === CANCELLED_ORDER_STATUS || !order.items?.length) return true;
      if (order.items.length === 1 && !order.items[0]?._cost_updated_at) return true;
      separate.push(order);
      return false;
    });
    const fin = computePeriodCompanyFinancials({ orders: otherOrders, stocks, transactions, periodRange });
    const entries = summarizeCostLines(separate.flatMap(orderCostLines), start, end);
    return {
      cost: fin.totalCompanyCost + entries.cost,
      profit: fin.expectedProfit + entries.profit,
      count: fin.activeOrderCount + entries.count,
    };
  }, [orders, stocks, transactions, periodRange, lastReset]);

  // ── Actions ───────────────────────────────────────────────────────────
  
  const toggleStar = useCallback(async (orderId: string, currentNotes: string) => {
    const isStarred = currentNotes.includes('#STARRED#');
    const newNotes = isStarred ? currentNotes.replace('#STARRED#', '').trim() : (currentNotes + ' #STARRED#').trim();
    
    // Optimistic UI update
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, notes: newNotes } : o));
    window.dispatchEvent(new CustomEvent('local_order_updated', { 
      detail: { type: 'status_update', isStarUpdate: true, newStarred: !isStarred } 
    }));
    
    try {
      const { error } = await supabase
        .from('orders')
        .update({ notes: newNotes })
        .eq('id', orderId);
      if (error) throw error;
    } catch (err) {
      console.error('toggleStar error:', err);
      // Revert on error
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, notes: currentNotes } : o));
      setToast({ msg: 'เกิดข้อผิดพลาดในการปักหมุด', type: 'error' });
    }
  }, []);

  const updateStatus = useCallback(async (orderId: string, newStatus: string, additionalNotes?: string, customSuccessMsg?: string) => {
    setStatusModal(null);

    if (newStatus === STOCK_STATUS_LABEL) {
      openMoveToStockModal([{ orderId }]);
      return;
    }

    if (newStatus === CANCELLED_ORDER_STATUS && additionalNotes === undefined) {
      openCancelOrderModal(orderId);
      return;
    }

    setUpdatingId(orderId);

    const order = ordersRef.current.find(o => o.id === orderId);
    if (!order) {
      setUpdatingId(null);
      return;
    }

    const undoSnapshot = captureOrderSnapshot(order);
    const updatedItems = (order.items || []).map(item =>
      item.status === 'ຍົກເລີກອໍເດີ' && newStatus !== 'ຍົກເລີກອໍເດີ'
        ? item
        : { ...item, status: newStatus }
    );
    const resetNotes = resetNotifyTagForStatus(order.notes, newStatus);
    const finalNotes =
      additionalNotes !== undefined
        ? additionalNotes
        : newStatus !== CANCELLED_ORDER_STATUS
        ? stripCancelAccountingTags(resetNotes) || null
        : resetNotes;
    const nowIso = new Date().toISOString();

    const prevOrders = ordersRef.current;
    const optimisticPatch: Partial<Order> = {
      status: newStatus,
      items: updatedItems,
      notes: finalNotes ?? undefined,
      status_updated_at: nowIso,
    };
    recordLocalOrderPatch(orderId, optimisticPatch);
    const optimisticOrders = prevOrders.map(o =>
      o.id === orderId ? { ...o, ...optimisticPatch } : o
    );
    ordersRef.current = optimisticOrders;
    setOrders(optimisticOrders);

    try {
      const payload: any = {
        status: newStatus,
        status_updated_at: nowIso,
        items: updatedItems,
      };
      if (additionalNotes !== undefined || finalNotes !== order.notes) {
        payload.notes = finalNotes;
      }
      const { error } = await supabase.from('orders').update(payload).eq('id', orderId);
      if (error) throw error;

      window.dispatchEvent(new CustomEvent('local_order_updated', {
        detail: { type: 'status_update', oldStatus: order.status, newStatus, source: 'order_list' }
      }));
      showUndoToast(customSuccessMsg || newStatus, [undoSnapshot]);
      if (newStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || newStatus === 'ຂອງມາຮອດແລ້ວ') {
        setArrivedNotifyOrderId(orderId);
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error('updateStatus error:', err);
      recentLocalPatchesRef.current.delete(orderId);
      ordersRef.current = prevOrders;
      setOrders(prevOrders);
      setToast({ msg: 'ບໍ່ສາມາດປ່ຽນສະຖານະໄດ້ ກະລຸນາລອງໃໝ່', type: 'error' });
    } finally {
      setUpdatingId(null);
    }
  }, [captureOrderSnapshot, openCancelOrderModal, openMoveToStockModal, recordLocalOrderPatch, showUndoToast]);

  const confirmCancelOrder = useCallback(async () => {
    if (!cancelModalOrderId || cancellingOrder) return;
    const order = ordersRef.current.find((o) => o.id === cancelModalOrderId);
    if (!order) {
      setCancelModalOrderId(null);
      return;
    }
    setCancellingOrder(true);
    try {
      const keepCost = cancelMode === 'keep_accounting' && cancelKeepCost;
      const keepDeposit = cancelMode === 'keep_accounting' && cancelKeepDeposit;
      const baseNotes = resetNotifyTagForStatus(order.notes, CANCELLED_ORDER_STATUS);
      const nextNotes = applyCancelAccountingTags(baseNotes, { keepCost, keepDeposit });
      const msg =
        keepCost || keepDeposit
          ? `ຍົກເລີກອໍເດີແລ້ວ (ຍອດຂາຍ = 0 • ເກັບ${keepCost ? 'ຕົ້ນທຶນ' : ''}${keepCost && keepDeposit ? ' & ' : ''}${keepDeposit ? 'ມັດຈຳ' : ''}ໄວ້ໃນບັນຊີ)`
          : 'ຍົກເລີກອໍເດີ ແລະ ລ້າງຍອດທັງໝົດເປັນ 0 ແລ້ວ';
      setCancelModalOrderId(null);
      await updateStatus(order.id, CANCELLED_ORDER_STATUS, nextNotes, msg);
    } finally {
      setCancellingOrder(false);
    }
  }, [cancelKeepCost, cancelKeepDeposit, cancelModalOrderId, cancelMode, cancellingOrder, updateStatus]);

  const handleConfirmSplitOrder = useCallback(
    async (plan: SplitOrderPlan, newOrderId: string): Promise<boolean> => {
      const sourceOrderId = splitModalOrderId;
      if (!sourceOrderId || !plan.valid) return false;

      const lockKey = `${sourceOrderId}:${newOrderId}`;
      if (splitInFlightRef.current.has(lockKey) || splitInFlightRef.current.has(sourceOrderId)) {
        return false;
      }
      splitInFlightRef.current.add(lockKey);
      splitInFlightRef.current.add(sourceOrderId);

      // Suppress redundant realtime toast for our own split write
      recentSplitIdsRef.current.add(sourceOrderId);
      recentSplitIdsRef.current.add(newOrderId);
      setTimeout(() => {
        recentSplitIdsRef.current.delete(sourceOrderId);
        recentSplitIdsRef.current.delete(newOrderId);
      }, 6000);

      try {
        // 1. Fresh DB read to guarantee no stale/duplicate split across devices
        const { data: freshOrder, error: fetchErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', sourceOrderId)
          .single();

        if (fetchErr || !freshOrder) {
          setToast({ msg: 'ບໍ່ພົບອໍເດີຕົ້ນສະບັບ ກະລຸນາໂຫຼດຂໍ້ມູນໃໝ່', type: 'error' });
          return false;
        }

        // Idempotency guard: if this exact newOrderId already exists, skip creating a duplicate
        const { data: existingSplit } = await supabase
          .from('orders')
          .select('id')
          .eq('id', newOrderId)
          .maybeSingle();

        if (existingSplit?.id) {
          setToast({ msg: 'ບິນນີ້ຖືກແຍກໄປແລ້ວ (ບໍ່ມີການບັນທຶກຊ້ຳ)', type: 'info' });
          await fetchOrders();
          return true;
        }

        // Verify source items were not altered since the modal was opened
        const localOrder = ordersRef.current.find((o) => o.id === sourceOrderId);
        const localItemSig = (Array.isArray(localOrder?.items) ? localOrder.items : [])
          .map((it) => `${it?.id || ''}:${Number(it?.qty) || 1}:${Number(it?.price) || 0}`)
          .join('|');
        const freshItemSig = (Array.isArray(freshOrder.items) ? freshOrder.items : [])
          .map((it: any) => `${it?.id || ''}:${Number(it?.qty) || 1}:${Number(it?.price) || 0}`)
          .join('|');
        if (localItemSig !== freshItemSig) {
          setToast({
            msg: 'ອໍເດີນີ້ມີການແກ້ໄຂຈາກເຄື່ອງອື່ນ ກະລຸນາເປີດແຍກໃໝ່ອີກຄັ້ງ',
            type: 'error',
          });
          await fetchOrders();
          return false;
        }

        // 2. Insert the new split order row (with shop_id column fallback)
        const insertPayload: Record<string, any> = { ...plan.newOrderInsertPayload };
        let { data: insertedRow, error: insertErr } = await supabase
          .from('orders')
          .insert(insertPayload)
          .select('*')
          .single();

        if (insertErr && insertErr.message?.includes('shop_id')) {
          delete insertPayload.shop_id;
          const retry = await supabase
            .from('orders')
            .insert(insertPayload)
            .select('*')
            .single();
          insertedRow = retry.data;
          insertErr = retry.error;
        }

        if (insertErr) {
          if (insertErr.code === '23505') {
            setToast({ msg: 'ບິນນີ້ຖືກແຍກໄປແລ້ວ (ບໍ່ມີການບັນທຶກຊ້ຳ)', type: 'info' });
            await fetchOrders();
            return true;
          }
          throw insertErr;
        }

        // 3. Update the original order row with optimistic concurrency guard
        let updateQuery = supabase
          .from('orders')
          .update(plan.remainingUpdatePayload)
          .eq('id', sourceOrderId);
        if (freshOrder.updated_at) {
          updateQuery = updateQuery.eq('updated_at', freshOrder.updated_at);
        }
        const { data: updatedRows, error: updateErr } = await updateQuery.select('*');

        if (updateErr || !updatedRows || updatedRows.length === 0) {
          // ROLLBACK new split order so items are NEVER duplicated across two bills
          await supabase.from('orders').delete().eq('id', newOrderId);
          setToast({
            msg: updateErr
              ? `ແຍກອໍເດີບໍ່ສຳເລັດ: ${updateErr.message}`
              : 'ອໍເດີເດີມຖືກແກ້ໄຂຈາກເຄື່ອງອື່ນ ກະລຸນາລອງໃໝ່',
            type: 'error',
          });
          await fetchOrders();
          return false;
        }

        const updatedOriginal = updatedRows[0] as Order;
        const createdSplit = (insertedRow || insertPayload) as Order;

        // 4. Commit deduplicated local state immediately
        const nextOrders: Order[] = [];
        let placed = false;
        for (const o of ordersRef.current) {
          if (o.id === createdSplit.id) continue;
          if (o.id === sourceOrderId) {
            nextOrders.push(createdSplit);
            nextOrders.push(updatedOriginal);
            placed = true;
          } else {
            nextOrders.push(o);
          }
        }
        if (!placed) {
          nextOrders.unshift(createdSplit);
        }

        ordersRef.current = nextOrders;
        setOrders(nextOrders);
        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'split_order', sourceOrderId, newOrderId: createdSplit.id },
          })
        );

        setToast({
          msg: `✂️ ແຍກອໍເດີສຳເລັດ! ບິນໃໝ່ ${plan.split.activeItemsCount} ລາຍການ • ບິນເດີມເຫຼືອ ${plan.remaining.activeItemsCount} ລາຍການ`,
          type: 'success',
          durationMs: 4000,
        });
        return true;
      } catch (err: any) {
        if (process.env.NODE_ENV !== 'production') console.error('handleConfirmSplitOrder error:', err);
        setToast({
          msg: err?.message ? `ແຍກອໍເດີບໍ່ສຳເລັດ: ${err.message}` : 'ແຍກອໍເດີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່',
          type: 'error',
        });
        return false;
      } finally {
        splitInFlightRef.current.delete(lockKey);
        splitInFlightRef.current.delete(sourceOrderId);
      }
    },
    [fetchOrders, splitModalOrderId]
  );

  const handleMergeOrders = useCallback(
    async (targetOrderId: string, sourceOrderIds: string[]): Promise<boolean> => {
      const uniqueSourceIds = Array.from(
        new Set(sourceOrderIds.filter((id) => id && id !== targetOrderId))
      );
      if (!targetOrderId || uniqueSourceIds.length === 0) return false;

      const allIds = [targetOrderId, ...uniqueSourceIds];
      if (allIds.some((id) => splitInFlightRef.current.has(id))) {
        return false;
      }
      allIds.forEach((id) => splitInFlightRef.current.add(id));

      // Suppress redundant realtime toasts for our own merge writes
      allIds.forEach((id) => recentSplitIdsRef.current.add(id));
      setTimeout(() => {
        allIds.forEach((id) => recentSplitIdsRef.current.delete(id));
      }, 6000);

      try {
        // 1. Fresh DB read of target + all source orders to guarantee zero stale/duplicate merges
        const { data: freshRows, error: fetchErr } = await supabase
          .from('orders')
          .select('*')
          .in('id', allIds);

        if (fetchErr || !Array.isArray(freshRows)) {
          setToast({ msg: 'ບໍ່ສາມາດໂຫຼດຂໍ້ມູນອໍເດີເພື່ອລວມໄດ້ ກະລຸນາລອງໃໝ່', type: 'error' });
          return false;
        }

        type FreshOrderRow = Order & { updated_at?: string | null; product_name?: string };
        const freshMap = new Map<string, FreshOrderRow>();
        freshRows.forEach((row: FreshOrderRow) => {
          if (row?.id) freshMap.set(String(row.id), row);
        });

        const freshTarget = freshMap.get(targetOrderId);
        const freshSources = uniqueSourceIds
          .map((id) => freshMap.get(id))
          .filter((o): o is FreshOrderRow => Boolean(o));

        if (!freshTarget || freshSources.length !== uniqueSourceIds.length) {
          setToast({
            msg: 'ມີບາງບິນຖືກລຶບ ຫຼື ລວມໄປແລ້ວຈາກເຄື່ອງອື່ນ ກະລຸນາລອງໃໝ່',
            type: 'error',
          });
          await fetchOrders();
          return false;
        }

        const plan = buildMergeOrderPlan({
          target: freshTarget,
          sources: freshSources,
        });
        if (!plan.valid) {
          setToast({ msg: plan.error || 'ບໍ່ສາມາດລວມບິນໄດ້', type: 'error' });
          return false;
        }

        // 2. Update target order with optimistic concurrency lock
        let updateQuery = supabase
          .from('orders')
          .update(plan.targetUpdatePayload)
          .eq('id', targetOrderId);
        if (freshTarget.updated_at) {
          updateQuery = updateQuery.eq('updated_at', freshTarget.updated_at);
        }
        const { data: updatedRows, error: updateErr } = await updateQuery.select('*');

        if (updateErr || !updatedRows || updatedRows.length === 0) {
          setToast({
            msg: updateErr
              ? `ລວມອໍເດີບໍ່ສຳເລັດ: ${updateErr.message}`
              : 'ບິນປາຍທາງຖືກແກ້ໄຂຈາກເຄື່ອງອື່ນ ກະລຸນາລອງໃໝ່',
            type: 'error',
          });
          await fetchOrders();
          return false;
        }

        // 3. Delete merged source orders (rollback target if delete fails so items are NEVER duplicated)
        const { error: deleteErr } = await supabase
          .from('orders')
          .delete()
          .in('id', plan.sourceIds);

        if (deleteErr) {
          // Restore target row to exact pre-merge state
          await supabase
            .from('orders')
            .update({
              product_name: freshTarget.product_name,
              items: freshTarget.items,
              total_sales: freshTarget.total_sales,
              price: freshTarget.price,
              total_cost: freshTarget.total_cost,
              total_profit: freshTarget.total_profit,
              shipping_fee: freshTarget.shipping_fee,
              expenses: freshTarget.expenses,
              total_expenses: freshTarget.total_expenses,
              deposit: freshTarget.deposit,
              payment_method: freshTarget.payment_method,
              status: freshTarget.status,
              status_updated_at: freshTarget.status_updated_at,
              image_url: freshTarget.image_url,
              transport: freshTarget.transport,
              village: freshTarget.village,
              district: freshTarget.district,
              province: freshTarget.province,
              customer_phone: freshTarget.customer_phone,
              notes: freshTarget.notes,
              updated_at: freshTarget.updated_at,
            })
            .eq('id', targetOrderId);
          setToast({
            msg: `ລວມອໍເດີບໍ່ສຳເລັດ (ບໍ່ສາມາດລຶບບິນຕົ້ນທາງ): ${deleteErr.message}`,
            type: 'error',
          });
          await fetchOrders();
          return false;
        }

        const updatedTarget = updatedRows[0] as Order;
        const removedSet = new Set(plan.sourceIds);

        // 4. Commit deduplicated local state immediately & refresh open BillModal
        const nextOrders = ordersRef.current
          .filter((o) => !removedSet.has(o.id))
          .map((o) => (o.id === targetOrderId ? updatedTarget : o));
        ordersRef.current = nextOrders;
        setOrders(nextOrders);
        setBillModal((prev) => (prev && prev.id === targetOrderId ? updatedTarget : prev));

        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'merge_orders', targetOrderId, mergedSourceIds: plan.sourceIds },
          })
        );

        setToast({
          msg: `🔀 ລວມ ${plan.sourceIds.length} ບິນສຳເລັດ! ຕອນນີ້ມີທັງໝົດ ${plan.merged.activeItemsCount} ລາຍການ`,
          type: 'success',
          durationMs: 4000,
        });
        return true;
      } catch (err: any) {
        if (process.env.NODE_ENV !== 'production') console.error('handleMergeOrders error:', err);
        setToast({
          msg: err?.message ? `ລວມອໍເດີບໍ່ສຳເລັດ: ${err.message}` : 'ລວມອໍເດີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່',
          type: 'error',
        });
        return false;
      } finally {
        allIds.forEach((id) => splitInFlightRef.current.delete(id));
      }
    },
    [fetchOrders]
  );

  const quickTransitionItemStatus = useCallback(
    async (
      orderId: string,
      itemIdx: number,
      fromStatus: string,
      targetStatus: string,
      successMsg: string
    ) => {
      const order = ordersRef.current.find((o) => o.id === orderId);
      if (!order) return;

      const undoSnapshot = captureOrderSnapshot(order);
      const newItems = [...(order.items || [])];
      if (!newItems[itemIdx]) return;
      newItems[itemIdx] = { ...newItems[itemIdx], status: targetStatus };

      const activeItems = newItems.filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ');
      const isStatusMatch = (s: string | undefined, expected: string) =>
        expected === 'ສົ່ງເຄື່ອງແລ້ວ'
          ? s === 'ສົ່ງເຄື່ອງແລ້ວ' || s === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ'
          : expected === 'ເຄື່ອງມາຮອດແລ້ວ'
          ? s === 'ເຄື່ອງມາຮອດແລ້ວ' || s === 'ຂອງມາຮອດແລ້ວ'
          : expected === 'ສັ່ງເຄື່ອງແລ້ວ'
          ? s === 'ສັ່ງເຄື່ອງແລ້ວ' || s === 'ສັ່ງແລ້ວ' || s === 'ສັ່ງຂອງແລ້ວ'
          : s === expected;
      const allMatched =
        activeItems.length > 0 && activeItems.every((it) => isStatusMatch(it.status, targetStatus));
      const anyStillFrom = activeItems.some((it) => isStatusMatch(it.status, fromStatus));

      let newMainStatus = order.status;
      if (allMatched) {
        newMainStatus = targetStatus;
      } else if (isStatusMatch(order.status, fromStatus) && !anyStillFrom) {
        const nextFallback = activeItems.find(
          (it) => it.status && !isStatusMatch(it.status, targetStatus)
        )?.status;
        newMainStatus = nextFallback || targetStatus;
      }

      const nowIso = new Date().toISOString();
      const cleanedNotes = resetNotifyTagForStatus(order.notes, newMainStatus);
      const payload: Record<string, any> = {
        items: newItems,
        status_updated_at: nowIso,
      };
      if (newMainStatus !== order.status) {
        payload.status = newMainStatus;
      }
      if (cleanedNotes !== order.notes) {
        payload.notes = cleanedNotes;
      }

      // Optimistic update for instant 1-tap responsiveness
      const prevOrders = ordersRef.current;
      const optimisticPatch: Partial<Order> = {
        items: newItems,
        status: newMainStatus,
        notes: cleanedNotes ?? undefined,
        status_updated_at: nowIso,
      };
      recordLocalOrderPatch(orderId, optimisticPatch);
      const nextOrders = prevOrders.map((o) =>
        o.id === orderId ? { ...o, ...optimisticPatch } : o
      );
      ordersRef.current = nextOrders;
      setOrders(nextOrders);

      try {
        const { error } = await supabase.from('orders').update(payload).eq('id', orderId);
        if (error) throw error;
        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'status_update', oldStatus: order.status, newStatus: newMainStatus, source: 'order_list' },
          })
        );
        showUndoToast(successMsg, [undoSnapshot]);
        if (targetStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || targetStatus === 'ຂອງມາຮອດແລ້ວ') {
          setArrivedNotifyOrderId(orderId);
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') console.error('quickTransitionItemStatus error:', err);
        recentLocalPatchesRef.current.delete(orderId);
        ordersRef.current = prevOrders;
        setOrders(prevOrders);
        window.dispatchEvent(
          new CustomEvent('local_order_updated', {
            detail: { type: 'status_update', oldStatus: newMainStatus, newStatus: order.status, source: 'order_list' },
          })
        );
        setToast({ msg: '❌ ບໍ່ສາມາດປ່ຽນສະຖານະໄດ້ ກະລຸນາລອງໃໝ່', type: 'error' });
      }
    },
    [captureOrderSnapshot, recordLocalOrderPatch, showUndoToast]
  );

  const quickMarkItemOrdered = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ຮັບອໍເດີແລ້ວ',
        'ສັ່ງເຄື່ອງແລ້ວ',
        'ສັ່ງເຄື່ອງແລ້ວ'
      ),
    [quickTransitionItemStatus]
  );

  const quickMarkItemArrived = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ສັ່ງເຄື່ອງແລ້ວ',
        'ເຄື່ອງມາຮອດແລ້ວ',
        'ເຄື່ອງມາຮອດແລ້ວ'
      ),
    [quickTransitionItemStatus]
  );

  const quickMarkItemPreparing = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ເຄື່ອງມາຮອດແລ້ວ',
        'ກຽມສົ່ງເຄື່ອງ',
        'ກຽມສົ່ງເຄື່ອງ'
      ),
    [quickTransitionItemStatus]
  );

  const quickMarkItemShipped = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ກຽມສົ່ງເຄື່ອງ',
        'ສົ່ງເຄື່ອງແລ້ວ',
        'ສົ່ງເຄື່ອງແລ້ວ'
      ),
    [quickTransitionItemStatus]
  );

  const quickMarkItemBillSent = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ສົ່ງເຄື່ອງແລ້ວ',
        'ສົ່ງບິນແລ້ວ',
        'ສົ່ງບິນແລ້ວ'
      ),
    [quickTransitionItemStatus]
  );

  const quickMarkItemPaid = useCallback(
    (orderId: string, itemIdx: number) =>
      quickTransitionItemStatus(
        orderId,
        itemIdx,
        'ແຈ້ງລູກຄ້າແລ້ວ',
        'ໄດ້ຮັບເງິນແລ້ວ',
        'ໄດ້ຮັບເງິນແລ້ວ'
      ),
    [quickTransitionItemStatus]
  );

  const handleSaveShippingLinkMessages = useCallback(
    async ({ linkLabel, footerText }: { linkLabel?: string; footerText?: string }) => {
      const localSlug = (currentUser?.shopSlug || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
      const isNamfon = localSlug === 'namfon' || localSlug === '2055796816' || localSlug === '02055796816';
      const nextPatch: Record<string, string> = {};
      if (linkLabel !== undefined) {
        const cleanLabel = String(linkLabel || '').trim().slice(0, 200);
        setShippingLinkLabel(cleanLabel);
        saveStoredShippingLinkLabel(cleanLabel, localSlug);
        nextPatch.shippingLinkLabel = cleanLabel;
      }
      if (footerText !== undefined) {
        const cleanFooter = String(footerText || '').trim().slice(0, 500);
        setWaShippingFooter(cleanFooter);
        saveStoredWaShippingFooter(cleanFooter, localSlug);
        nextPatch.waShippingFooter = cleanFooter;
      }

      try {
        const settingKey = isNamfon ? '___SYSTEM_SETTINGS___' : `___SYSTEM_SETTINGS_${localSlug}___`;
        const { data: existing } = await supabase
          .from('notes')
          .select('id, content')
          .eq('title', settingKey)
          .maybeSingle();
        let existingObj: Record<string, unknown> = {};
        if (existing?.content) {
          try {
            const parsed = JSON.parse(existing.content);
            if (parsed && typeof parsed === 'object') existingObj = parsed as Record<string, unknown>;
          } catch {}
        }
        const merged = {
          ...existingObj,
          ...nextPatch,
          updatedAt: new Date().toISOString(),
        };
        if (existing?.id) {
          await supabase.from('notes').update({ content: JSON.stringify(merged) }).eq('id', existing.id);
        } else {
          await supabase.from('notes').insert([{ title: settingKey, content: JSON.stringify(merged), shop_id: isNamfon ? 'namfon' : localSlug }]);
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') console.error('Failed to sync shipping link messages:', err);
      }
    },
    [currentUser?.shopSlug]
  );

  const handleSaveWaShippingFooter = useCallback(
    async (nextFooterRaw: string) => {
      await handleSaveShippingLinkMessages({ footerText: nextFooterRaw });
    },
    [handleSaveShippingLinkMessages]
  );

  const handleQuickArrivedNotify = useCallback(
    async (order: Order) => {
      const targetPhone = (order.phone || order.customer_phone || '').trim();
      if (!isValidWhatsAppPhone(targetPhone)) {
        Swal.fire({
          icon: 'warning',
          title: targetPhone ? 'ເບີໂທບໍ່ຖືກຕ້ອງ' : 'ບໍ່ມີເບີໂທລູກຄ້າ',
          text: targetPhone
            ? `ເບີ "${targetPhone}" ບໍ່ແມ່ນເບີລາວທີ່ຖືກຕ້ອງ — ກະລຸນາໃສ່ເບີ WhatsApp ທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5xxx xxxx) ກ່ອນກົດສົ່ງ`
            : 'ກະລຸນາເພີ່ມເບີໂທ ຫຼື ເບີ WhatsApp ຂອງລູກຄ້າໃຫ້ຖືກຕ້ອງກ່ອນແຈ້ງເຕືອນ',
          confirmButtonText: 'ຕົກລົງ',
        });
        return;
      }

      const templates =
        arrivedNotifyTemplates.length > 0
          ? arrivedNotifyTemplates
          : DEFAULT_ARRIVED_NOTIFY_TEMPLATES;
      const totalSteps = templates.length;
      const currentCount = getArrivedNotifyCount(order.notes);
      const roundToSend = Math.min(currentCount + 1, totalSteps);
      const nextCount = currentCount + 1;
      const chosenTemplate =
        templates[roundToSend - 1] ||
        DEFAULT_ARRIVED_NOTIFY_TEMPLATES[roundToSend - 1] ||
        DEFAULT_ARRIVED_NOTIFY_TEMPLATES[0];

      const rowSubtotal = (order.items || [])
        .filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ')
        .reduce((s, it) => s + Math.max(0, Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1), 0);
      const rowDisc = parseOrderDiscount(order.notes);
      const rowDiscAmt = computeDiscountAmount(rowSubtotal, rowDisc);
      const totalSalesVal = Math.max(0, rowSubtotal - rowDiscAmt);
      const depVal = Math.max(0, Number(order.deposit || 0));
      const hasPartial = depVal > 0 && totalSalesVal > 0 && depVal < totalSalesVal;
      const remainingVal =
        order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartial
          ? 0
          : Math.max(0, totalSalesVal - depVal);

      const shippingLink = getCustomerShippingLink(order.id, order.public_token, order.shop_id);
      const msg = formatArrivedNotifyMessage(chosenTemplate, order, {
        shopName,
        shopPhone,
        remaining: remainingVal,
        discountLabel: getDiscountLabel(rowDisc, rowDiscAmt),
        discountAmount: rowDiscAmt,
        shippingLink,
      });

      const undoSnapshot = captureOrderSnapshot(order);
      const url = getWhatsAppUrl(targetPhone, msg);
      window.open(url, '_blank');

      const nextNotes = setArrivedNotifyCountInNotes(order.notes, nextCount);
      const nowIso = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, notes: nextNotes, status_updated_at: nowIso } : o))
      );

      try {
        const { error } = await supabase
          .from('orders')
          .update({ notes: nextNotes, status_updated_at: nowIso })
          .eq('id', order.id);
        if (error) throw error;
      } catch (err) {
        if (process.env.NODE_ENV !== 'production') {
          console.error('Failed to persist arrived notify count:', err);
        }
      }

      showUndoToast(
        `🔔 ແຈ້ງເຄື່ອງມາຮອດແລ້ວ (ຄັ້ງທີ ${roundToSend}/${totalSteps})`,
        [undoSnapshot]
      );
    },
    [arrivedNotifyTemplates, captureOrderSnapshot, shopName, shopPhone, showUndoToast]
  );

  const triggerQuickOrderCheck = useCallback(
    (order: Order, remaining: number) => {
      const hasArrivedForNotify =
        isOrderAllArrived(order) ||
        (Array.isArray(order.items) &&
          order.items.some(
            (it) =>
              it &&
              it.status !== 'ຍົກເລີກອໍເດີ' &&
              (it.status === 'ເຄື່ອງມາຮອດແລ້ວ' ||
                it.status === 'ຂອງມາຮອດແລ້ວ' ||
                it.status === 'ของมาถึงแล้ว')
          ));
      if (
        hasArrivedForNotify &&
        order.status !== 'ສົ່ງບິນແລ້ວ' &&
        order.status !== 'ແຈ້ງລູກຄ້າແລ້ວ'
      ) {
        void handleQuickArrivedNotify(order);
        return;
      }
      const targetPhone = (order.phone || order.customer_phone || '').trim();
      if (!isValidWhatsAppPhone(targetPhone)) {
        Swal.fire({
          icon: 'warning',
          title: targetPhone ? 'ເບີໂທບໍ່ຖືກຕ້ອງ' : 'ບໍ່ມີເບີໂທລູກຄ້າ',
          text: targetPhone
            ? `ເບີ "${targetPhone}" ບໍ່ແມ່ນເບີລາວທີ່ຖືກຕ້ອງ — ກະລຸນາໃສ່ເບີ WhatsApp ທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5xxx xxxx) ກ່ອນກົດສົ່ງ`
            : 'ກະລຸນາເພີ່ມເບີໂທ ຫຼື ເບີ WhatsApp ຂອງລູກຄ້າໃຫ້ຖືກຕ້ອງກ່ອນແຈ້ງເຕືອນ',
          confirmButtonText: 'ຕົກລົງ',
        });
        return;
      }

      const activeShopName =
        (typeof window !== 'undefined' ? localStorage.getItem('shopName') : '') || 'ຮ້ານ ນໍ້າຝົນ';
      const maxRoundsStr =
        typeof window !== 'undefined' ? localStorage.getItem('maxNotifyRounds') : '3';
      const maxRounds = Math.max(1, Math.min(5, parseInt(maxRoundsStr || '3', 10) || 3));
      const currentCount = getOrderNotifyCount(order.notes, order.status);

      const roundToSend = Math.max(1, Math.min(currentCount + 1, maxRounds));
      const nextCount = currentCount + 1;

      let templates = [...DEFAULT_NOTIFY_TEMPLATES];
      if (typeof window !== 'undefined') {
        const savedTemplatesStr = localStorage.getItem('notifyTemplates');
        if (savedTemplatesStr) {
          try {
            const parsed = JSON.parse(savedTemplatesStr);
            if (Array.isArray(parsed) && parsed.length > 0) {
              templates = parsed.map((t, idx) =>
                t && typeof t === 'string' && t.trim() ? t : DEFAULT_NOTIFY_TEMPLATES[idx] || ''
              );
            }
          } catch {}
        } else {
          const legacyTpl = localStorage.getItem('notifyMessageTemplate');
          if (legacyTpl && legacyTpl.trim()) {
            templates[0] = legacyTpl;
          }
        }
      }

      const template =
        templates[roundToSend - 1] ||
        DEFAULT_NOTIFY_TEMPLATES[roundToSend - 1] ||
        DEFAULT_NOTIFY_TEMPLATES[0];
      const msg = formatNotifyMessage(template, order, {
        shopName: activeShopName,
        shopPhone,
        remaining,
      });
      const url = getWhatsAppUrl(targetPhone, msg);
      if (!url || url === '#') return;
      window.open(url, '_blank');

      const updatedNotes = setOrderNotifyCountInNotes(order.notes, nextCount);
      try {
        Swal.close();
      } catch {}
      void updateStatus(
        order.id,
        'ແຈ້ງລູກຄ້າແລ້ວ',
        updatedNotes,
        `🔔 ແຈ້ງລູກຄ້າ (ຄັ້ງທີ ${roundToSend}/${maxRounds}) ສຳເລັດ`
      );
    },
    [handleQuickArrivedNotify, shopPhone, updateStatus]
  );

  const quickActionClass = 'inline-flex items-center justify-center gap-1 px-2.5 min-h-[34px] rounded-[10px] text-[11.5px] font-bold text-white cursor-pointer transition-colors';
  const renderQuickItemActionPill = (order: Order, itemStatusRaw: string | undefined, itemIndex: number) => {
    const effStatus = itemStatusRaw || order.status || '';
    if (effStatus === 'ຮັບອໍເດີແລ້ວ') {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemOrdered(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ສັ່ງເຄື່ອງແລ້ວ ທັນທີ"
          className={`${quickActionClass} bg-orange-700 hover:bg-orange-800`}
        >
          <ShoppingBagIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ສັ່ງເຄື່ອງແລ້ວ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    if (
      effStatus === 'ສັ່ງເຄື່ອງແລ້ວ' ||
      effStatus === 'ສັ່ງແລ້ວ' ||
      effStatus === 'ສັ່ງຂອງແລ້ວ'
    ) {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemArrived(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ເຄື່ອງມາຮອດແລ້ວ ທັນທີ"
          className={`${quickActionClass} bg-rose-700 hover:bg-rose-800`}
        >
          <ArchiveBoxIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ເຄື່ອງມາຮອດແລ້ວ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    if (effStatus === 'ເຄື່ອງມາຮອດແລ້ວ' || effStatus === 'ຂອງມາຮອດແລ້ວ') {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemPreparing(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ກຽມສົ່ງເຄື່ອງ ທັນທີ"
          className={`${quickActionClass} bg-indigo-700 hover:bg-indigo-800`}
        >
          <ArchiveBoxIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ກຽມສົ່ງເຄື່ອງ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    if (effStatus === 'ກຽມສົ່ງເຄື່ອງ') {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemShipped(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງເຄື່ອງແລ້ວ ທັນທີ"
          className={`${quickActionClass} bg-emerald-700 hover:bg-emerald-800`}
        >
          <TruckIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ສົ່ງແລ້ວ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    if (effStatus === 'ສົ່ງເຄື່ອງແລ້ວ' || effStatus === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemBillSent(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງບິນແລ້ວ ທັນທີ"
          className={`${quickActionClass} bg-sky-700 hover:bg-sky-800`}
        >
          <DocumentTextIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ສົ່ງບິນແລ້ວ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    if (effStatus === 'ແຈ້ງລູກຄ້າແລ້ວ') {
      return (
        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={(e) => {
            e.stopPropagation();
            quickMarkItemPaid(order.id, itemIndex);
          }}
          title="ກົດເພື່ອປ່ຽນເປັນ ໄດ້ຮັບເງິນແລ້ວ ທັນທີ"
          className={`${quickActionClass} bg-teal-700 hover:bg-teal-800`}
        >
          <CurrencyDollarIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
          <span>ໄດ້ຮັບເງິນແລ້ວ</span>
          <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
        </motion.button>
      );
    }
    return null;
  };

  const createAndOpenOrderBatch = useCallback(async (orderIds: string[], statusLabel?: string) => {
    await Promise.all(orderIds.map(id => itemSaves.current.get(id)));
    const pending = pendingCostSelection(orderIds, ordersRef.current);
    if (!pending.count) {
      if (!statusLabel) setToast({ msg: 'ບໍ່ມີລາຍການທີ່ລໍຖ້າໃສ່ຕົ້ນທຶນ', type: 'error' });
      return;
    }
    const nowIso = new Date().toISOString();
    const defaultOrderer = (currentUser?.staffName || lastResetBy || '').trim();
    const newBatch: OrderCostBatch = {
      id: `lot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: buildDefaultBatchName(costBatchesRef.current),
      createdAt: nowIso,
      updatedAt: nowIso,
      status: statusLabel,
      orderIds: pending.orderIds,
      totalKip: 0,
      cnyRate: 0,
      mode: 'total_kip',
      itemCnyMap: {},
      orderedBy: defaultOrderer || undefined,
    };
    const nextList = [newBatch, ...costBatchesRef.current];
    costBatchesRef.current = nextList;
    setCostBatches(nextList);
    setBatchCostModalInitialId(newBatch.id);
    setBatchCostModalOpen(true);
    try {
      const saved = await saveOrderCostBatches(getCurrentShopSlug(), nextList);
      costBatchesRef.current = saved;
      setCostBatches(saved);
    } catch (err) {
      console.error('Failed to persist new batch:', err);
    }
  }, [currentUser?.staffName, lastResetBy]);

  const handleSaveBatchOrderers = useCallback(async (names: string[]) => {
    try {
      const saved = await saveBatchOrderers(getCurrentShopSlug(), names);
      setBatchOrdererPresets(saved);
      setToast({ msg: '✅ ບັນທຶກລາຍຊື່ຜູ້ສັ່ງຊື້ແລ້ວ', type: 'success' });
    } catch {
      setToast({ msg: 'ບໍ່ສາມາດບັນທຶກລາຍຊື່ຜູ້ສັ່ງຊື້ໄດ້', type: 'error' });
    }
  }, []);

  const suggestedBatchOrderers = useMemo(() => {
    const list: string[] = [...staffOrdererNames];
    if (currentUser?.staffName) list.push(currentUser.staffName);
    if (lastResetBy) list.push(lastResetBy);
    for (const o of orders) {
      for (const it of o.items || []) {
        const by = (it as any)?._cost_by;
        if (by && typeof by === 'string' && by.trim()) list.push(by.trim());
      }
    }
    return list;
  }, [staffOrdererNames, currentUser?.staffName, lastResetBy, orders]);

  const handleSaveBatchDraft = useCallback(async (updated: OrderCostBatch) => {
    const nextList = costBatchesRef.current.some((b) => b.id === updated.id)
      ? costBatchesRef.current.map((b) => (b.id === updated.id ? updated : b))
      : [updated, ...costBatchesRef.current];
    try {
      const saved = await saveOrderCostBatches(getCurrentShopSlug(), nextList);
      costBatchesRef.current = saved;
      setCostBatches(saved);
      setToast({ msg: `💾 ບັນທຶກໝວດໝູ່ "${updated.name}" ໄວ້ໃສ່ທີຫຼັງແລ້ວ`, type: 'success' });
    } catch {
      setToast({ msg: 'ບໍ່ສາມາດບັນທຶກໝວດໝູ່ໄດ້', type: 'error' });
    }
  }, []);

  const handleDeleteBatch = useCallback(async (batchId: string) => {
    const nextList = costBatchesRef.current.filter((b) => b.id !== batchId);
    try {
      const saved = await saveOrderCostBatches(getCurrentShopSlug(), nextList);
      costBatchesRef.current = saved;
      setCostBatches(saved);
      setActiveBatchFilterId((prev) => (prev === batchId ? null : prev));
      setToast({ msg: 'ລຶບໝວດໝູ່ແລ້ວ (ອໍເດີລູກຄ້າຍັງຢູ່ຄົບ)', type: 'info' });
    } catch {
      setToast({ msg: 'ບໍ່ສາມາດລຶບໝວດໝູ່ໄດ້', type: 'error' });
    }
  }, []);

  const handleApplyBatchCosts = useCallback(async (
    updatedBatch: OrderCostBatch,
    allocation: BatchCnyAllocationResult
  ) => {
    const nowIso = new Date().toISOString();
    await Promise.all(updatedBatch.orderIds.map(id => itemSaves.current.get(id)));
    const snapshot = ordersRef.current;
    const originalBatch = costBatchesRef.current.find(batch => batch.id === updatedBatch.id);
    if (!originalBatch) return;

    const targetOrderIds = updatedBatch.orderIds.filter((oid) => {
      const order = snapshot.find((o) => o.id === oid);
      if (!order || order.status === 'ຍົກເລີກອໍເດີ') return false;
      return (order.items || []).some((_, idx) => {
        const alloc = allocation.byKey[makeBatchItemKey(oid, idx)];
        return Boolean(alloc && alloc.kipUnit > 0);
      });
    });

    const results = await Promise.allSettled(
      targetOrderIds.map(async (orderId) => {
        const order = snapshot.find((o) => o.id === orderId);
        if (!order) throw new Error('Order not found');
        const updatedItems = (order.items || []).map((it, idx) => {
          if (!it || it.status === 'ຍົກເລີກອໍເດີ') return it;
          const alloc = allocation.byKey[makeBatchItemKey(orderId, idx)];
          if (!alloc || alloc.kipUnit <= 0) return it;
          if (!belongsToCostBatch(originalBatch, makeBatchItemKey(orderId, idx), it)) {
            throw new Error('Cost changed while editing');
          }
          if (it.cost === alloc.kipUnit && it.cost_cny === alloc.cnyUnit && it._cost_batch_id === updatedBatch.id) return it;
          const batchOrderer = (updatedBatch.orderedBy || '').trim();
          const nextItem: any = {
            ...it,
            cost: alloc.kipUnit,
            cost_cny: alloc.cnyUnit,
            _cost_batch_id: updatedBatch.id,
            _cost_updated_at: it.cost === alloc.kipUnit ? it._cost_updated_at : nowIso,
            _cost_by: batchOrderer || it._cost_by || lastResetBy || '',
          };
          if (!nextItem.status || nextItem.status === 'ຮັບອໍເດີແລ້ວ') {
            nextItem.status = 'ສັ່ງເຄື່ອງແລ້ວ';
          }
          return nextItem;
        });

        const activeItems = updatedItems.filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ');
        const total_cost = activeItems.reduce(
          (sum, it) => sum + (Number(it.cost || 0) * Math.max(1, Number(it.qty || 1))),
          0
        );
        const itemsSubtotal = activeItems.reduce(
          (sum, it) => sum + (Number(it.price || 0) * Math.max(1, Number(it.qty || 1))),
          0
        );
        const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(order.notes));
        const calculated_sales = Math.max(0, itemsSubtotal - discountAmt);
        const total_profit =
          calculated_sales -
          total_cost -
          Number(order.shipping_fee || 0) -
          Number(order.total_expenses || 0);

        const updates: any = {
          total_cost,
          total_profit,
          items: updatedItems,
        };

        const allItemsOrdered = activeItems.length > 0 && activeItems.every(
          (it) => it.status && it.status !== 'ຮັບອໍເດີແລ້ວ'
        );
        if (allItemsOrdered && order.status === 'ຮັບອໍເດີແລ້ວ') {
          updates.status = 'ສັ່ງເຄື່ອງແລ້ວ';
          updates.status_updated_at = nowIso;
        }

        const write = supabase.from('orders').update(updates).eq('id', orderId);
        if (order.total_cost != null) write.eq('total_cost', order.total_cost);
        const { error } = await write.select('id').single();
        if (error) throw error;
        return { orderId, updates };
      })
    );

    const updatedMap = new Map<string, any>();
    let failedCount = 0;
    results.forEach((res) => {
      if (res.status === 'fulfilled') updatedMap.set(res.value.orderId, res.value.updates);
      else failedCount++;
    });

    if (updatedMap.size > 0) {
      const nextOrders = ordersRef.current.map((o) => {
        const u = updatedMap.get(o.id);
        return u ? { ...o, ...u } : o;
      });
      ordersRef.current = nextOrders;
      setOrders(nextOrders);
      window.dispatchEvent(new Event('local_order_updated'));
    }

    if (failedCount > 0) {
      if (!updatedMap.size) {
        setToast({ msg: 'ບັນທຶກບໍ່ສຳເລັດ ກະລຸນາໂຫຼດຂໍ້ມູນໃໝ່', type: 'error' });
        return;
      }
      updatedBatch = {
        ...updatedBatch,
        itemCnyMap: Object.fromEntries(Object.entries(updatedBatch.itemCnyMap)
          .filter(([key]) => updatedMap.has(key.slice(0, key.lastIndexOf('::'))))),
        totalKip: Array.from(updatedMap.keys()).reduce((sum, id) =>
          sum + updatedMap.get(id).items.reduce((subtotal: number, _: unknown, index: number) =>
            subtotal + (allocation.byKey[makeBatchItemKey(id, index)]?.lineKip || 0), 0), 0),
      };
    }
    const nextBatchList = costBatchesRef.current.some((b) => b.id === updatedBatch.id)
      ? costBatchesRef.current.map((b) => (b.id === updatedBatch.id ? updatedBatch : b))
      : [updatedBatch, ...costBatchesRef.current];
    try {
      const saved = await saveOrderCostBatches(getCurrentShopSlug(), nextBatchList);
      costBatchesRef.current = saved;
      setCostBatches(saved);
    } catch (err) {
      console.error('Failed to save applied batch:', err);
      setToast({ msg: 'ບັນທຶກຕົ້ນທຶນແລ້ວ ແຕ່ບັນທຶກຮອບບໍ່ສຳເລັດ', type: 'error' });
      return;
    }

    if (failedCount === 0) {
      setToast({
        msg: `✅ ບັນທຶກຕົ້ນທຶນລວມ ${allocation.allocatedTotalKip.toLocaleString()} ₭ ລົງ ${updatedMap.size} ອໍເດີແລ້ວ!`,
        type: 'success',
      });
    } else {
      setToast({
        msg: `⚠️ ບັນທຶກສຳເລັດ ${updatedMap.size} ອໍເດີ, ລົ້ມເຫຼວ ${failedCount} ອໍເດີ`,
        type: 'error',
      });
    }
  }, [lastResetBy]);

  const handleBatchUpdateStatus = useCallback(async (newStatus: string) => {
    if (selectedOrders.length === 0) return;

    const targetIds = [...selectedOrders];

    if (newStatus === STOCK_STATUS_LABEL) {
      setBatchStatusModalOpen(false);
      openMoveToStockModal(targetIds.map((oid) => ({ orderId: oid })));
      return;
    }

    if (newStatus === 'ຍົກເລີກອໍເດີ') {
      const confirmResult = await Swal.fire({
        title: 'ຍືນຍັນຍົກເລີກອໍເດີ?',
        html: `ຕ້ອງການຍົກເລີກ <b>${targetIds.length} ອໍເດີ</b> ທີ່ເລືອກໄວ້ແທ້ບໍ?`,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'ຍືນຍັນຍົກເລີກ',
        cancelButtonText: 'ຍົກເລີກ',
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#64748b',
        background: '#0f172a',
        color: '#f8fafc',
        customClass: { popup: 'rounded-2xl' },
      });
      if (!confirmResult.isConfirmed) return;
    }

    setBatchStatusModalOpen(false);
    setBatchUpdating(true);

    const nowIso = new Date().toISOString();
    const snapshot = ordersRef.current;
    const undoSnapshots = targetIds
      .map((id) => snapshot.find((o) => o.id === id))
      .filter((o): o is Order => Boolean(o))
      .map((o) => captureOrderSnapshot(o));

    try {
      const results = await Promise.allSettled(
        targetIds.map(async (orderId) => {
          const order = snapshot.find((o) => o.id === orderId);
          if (!order) throw new Error('Order not found');
          const updatedItems = (order.items || []).map((item) =>
            item.status === 'ຍົກເລີກອໍເດີ' && newStatus !== 'ຍົກເລີກອໍເດີ'
              ? item
              : { ...item, status: newStatus }
          );
          const cleanedNotes = resetNotifyTagForStatus(order.notes, newStatus);
          const updatePayload: any = {
            status: newStatus,
            status_updated_at: nowIso,
            items: updatedItems,
          };
          if (cleanedNotes !== order.notes) {
            updatePayload.notes = cleanedNotes;
          }
          const { error } = await supabase.from('orders').update(updatePayload).eq('id', orderId);
          if (error) throw error;
          return {
            orderId,
            oldStatus: order.status,
            updatedItems,
            cleanedNotes,
          };
        })
      );

      const succeededMap = new Map<string, { oldStatus: string; updatedItems: any[]; cleanedNotes: string | null | undefined }>();
      const failedIds: string[] = [];

      results.forEach((res, idx) => {
        const oid = targetIds[idx];
        if (res.status === 'fulfilled') {
          succeededMap.set(oid, res.value);
        } else {
          failedIds.push(oid);
        }
      });

      if (succeededMap.size > 0) {
        const nextOrders = ordersRef.current.map((o) => {
          const hit = succeededMap.get(o.id);
          if (!hit) return o;
          return {
            ...o,
            status: newStatus,
            status_updated_at: nowIso,
            items: hit.updatedItems,
            notes: hit.cleanedNotes ?? undefined,
          };
        });
        ordersRef.current = nextOrders;
        setOrders(nextOrders);

        succeededMap.forEach((hit) => {
          window.dispatchEvent(new CustomEvent('local_order_updated', {
            detail: { type: 'status_update', oldStatus: hit.oldStatus, newStatus }
          }));
        });
      }

      // Keep only failed IDs selected so staff can immediately retry failed items
      setSelectedOrders(failedIds);

      if (failedIds.length === 0) {
        const succeededSnapshots = undoSnapshots.filter((s) => succeededMap.has(s.orderId));
        if (succeededSnapshots.length > 0) {
          showUndoToast(
            `${newStatus} (${succeededMap.size})`,
            succeededSnapshots
          );
        } else {
          setToast({
            msg: `${newStatus} (${succeededMap.size})`,
            type: 'success',
            durationMs: 1600,
          });
        }
      } else {
        setToast({
          msg: `⚠️ ສຳເລັດ ${succeededMap.size} ອໍເດີ, ລົ້ມເຫຼວ ${failedIds.length} ອໍເດີ (ຍັງເລືອກລາຍການທີ່ລົ້ມເຫຼວໄວ້ໃຫ້ກົດລອງໃໝ່)`,
          type: 'error',
        });
      }

      // When batch-marking orders as "ordered", group them into a purchase lot so the user can enter CNY & total Kip
      if (canViewCostProfit && newStatus === 'ສັ່ງເຄື່ອງແລ້ວ' && succeededMap.size > 0) {
        void createAndOpenOrderBatch(Array.from(succeededMap.keys()), newStatus);
      }
    } finally {
      setBatchUpdating(false);
    }
  }, [selectedOrders, canViewCostProfit, captureOrderSnapshot, createAndOpenOrderBatch, openMoveToStockModal, showUndoToast]);

  const confirmMoveToStock = useCallback(async () => {
    if (!moveToStockPlans || moveToStockPlans.length === 0 || movingToStock) return;
    setMovingToStock(true);

    const shopSlug = getCurrentShopSlug();
    const nowIso = new Date().toISOString();
    const companyWallet =
      wallets.find((w) => w.type === 'W-COMP') ||
      wallets.find((w) => w.type !== 'partner');
    const companyWalletId = companyWallet?.id || (shopSlug === 'namfon' ? 'W-COMP' : `W-COMP-${shopSlug}`);

    const deletedOrderIds = new Set<string>();
    const updatedOrderMap = new Map<string, Partial<Order>>();
    const addedStocks: any[] = [];
    const addedTxs: any[] = [];
    const dispatchedEvents: Array<{ type: 'delete_order' | 'status_update'; status?: string; oldStatus?: string; newStatus?: string }> = [];
    let movedItemCount = 0;
    let failedCount = 0;

    try {
      for (const plan of moveToStockPlans) {
        const sourceOrder = ordersRef.current.find((o) => o.id === plan.orderId);
        if (!sourceOrder) continue;

        try {
          // 1. Insert or increment every targeted item into `stocks` FIRST (never delete order unless stock write succeeds)
          const planInsertedStocks: any[] = [];
          for (const item of plan.items) {
            let restoredExisting = false;
            if (item.stockId) {
              const { data: existingStock } = await supabase
                .from('stocks')
                .select('id, quantity')
                .eq('id', item.stockId)
                .maybeSingle();
              if (existingStock) {
                const prevQty = Math.max(0, Number(existingStock.quantity) || 0);
                const nextQty = prevQty + item.qty;
                const { error: updStockErr } = await supabase
                  .from('stocks')
                  .update({ quantity: nextQty })
                  .eq('id', existingStock.id);
                if (updStockErr) throw updStockErr;

                await supabase.from('stock_movements').insert({
                  stock_id: existingStock.id,
                  movement_type: 'IN',
                  quantity_change: item.qty,
                  previous_quantity: prevQty,
                  new_quantity: nextQty,
                  notes: `#STOCK# ຍ້າຍຈາກອໍເດີ #${plan.orderId}`,
                });
                restoredExisting = true;
              }
            }

            if (!restoredExisting) {
              const stockPayload = buildStockInsertPayload(item, plan, shopSlug, nowIso);
              const { error: insErr } = await safeInsertWithShop(supabase, 'stocks', stockPayload);
              if (insErr) throw insErr;
              planInsertedStocks.push({
                ...stockPayload,
                id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              });
            }
          }

          // 2. Remove or update source order (NEVER delete R2 images because `stocks` reuses them)
          const remaining = computeRemainingOrderAfterMove(sourceOrder, plan.itemIndices, nowIso);
          if (remaining.shouldDelete) {
            if (plan.deposit > 0 && keepForfeitedDeposit) {
              const txPayload = buildForfeitedDepositTxPayload(plan, companyWalletId, shopSlug, nowIso);
              const { error: txErr } = await safeInsertWithShop(supabase, 'transactions', txPayload);
              if (txErr) throw txErr;
              addedTxs.push({ ...txPayload, id: `local-tx-${Date.now()}` });
            }

            const { error: delErr } = await supabase.from('orders').delete().eq('id', plan.orderId);
            if (delErr) throw delErr;

            deletedOrderIds.add(plan.orderId);
            dispatchedEvents.push({ type: 'delete_order', status: sourceOrder.status });
          } else {
            const orderUpdatePayload = {
              items: remaining.items,
              total_sales: remaining.total_sales,
              price: remaining.price,
              total_cost: remaining.total_cost,
              total_profit: remaining.total_profit,
              status: remaining.status,
              status_updated_at: remaining.status_updated_at,
            };
            const { error: updErr } = await supabase
              .from('orders')
              .update(orderUpdatePayload)
              .eq('id', plan.orderId);
            if (updErr) throw updErr;

            updatedOrderMap.set(plan.orderId, orderUpdatePayload);
            dispatchedEvents.push({
              type: 'status_update',
              oldStatus: sourceOrder.status,
              newStatus: remaining.status,
            });
          }

          addedStocks.push(...planInsertedStocks);
          movedItemCount += plan.items.length;
        } catch (err) {
          failedCount += 1;
          if (process.env.NODE_ENV !== 'production') console.error('confirmMoveToStock order error:', err);
        }
      }

      if (deletedOrderIds.size > 0 || updatedOrderMap.size > 0) {
        const nextOrders = ordersRef.current
          .filter((o) => !deletedOrderIds.has(o.id))
          .map((o) => {
            const patch = updatedOrderMap.get(o.id);
            return patch ? { ...o, ...patch } : o;
          });
        ordersRef.current = nextOrders;
        setOrders(nextOrders);
        setSelectedOrders((prev) =>
          prev.filter((id) => !deletedOrderIds.has(id) && !updatedOrderMap.has(id))
        );
        if (addedStocks.length > 0) {
          setStocks((prev) => [...addedStocks, ...prev]);
        }
        if (addedTxs.length > 0) {
          setTransactions((prev) => [...addedTxs, ...prev]);
        }
        dispatchedEvents.forEach((detail) => {
          window.dispatchEvent(new CustomEvent('local_order_updated', { detail }));
        });
      }

      setMoveToStockPlans(null);

      if (failedCount === 0 && movedItemCount > 0) {
        setToast({
          msg: `📦 ຍ້າຍ ${movedItemCount} ລາຍການໄປໜ້າ "ສິນຄ້າສະຕັອກ" ສຳເລັດແລ້ວ!`,
          type: 'success',
        });
      } else if (movedItemCount > 0) {
        setToast({
          msg: `⚠️ ຍ້າຍສຳເລັດ ${movedItemCount} ລາຍການ, ລົ້ມເຫຼວ ${failedCount} ອໍເດີ`,
          type: 'error',
        });
      } else {
        setToast({ msg: '❌ ບໍ່ສາມາດຍ້າຍສິນຄ້າເຂົ້າສະຕັອກໄດ້ ກະລຸນາລອງໃໝ່', type: 'error' });
      }
    } finally {
      setMovingToStock(false);
    }
  }, [moveToStockPlans, movingToStock, wallets, keepForfeitedDeposit]);

  const persistItemField = useCallback(async (
    orderId: string,
    itemIndex: number,
    field: 'cost' | 'price',
    newAmountPerUnit: number
  ) => {
    try {
      const order = ordersRef.current.find(o => o.id === orderId);
      if (!order) return;

      const updatedItems = [...(order.items || [])];
      const original = updatedItems[itemIndex];
      if (!original || Number(original[field] || 0) === newAmountPerUnit) return;
      if (!Number.isFinite(newAmountPerUnit) || newAmountPerUnit < 0) throw new Error('Invalid amount');

      if (field === 'cost') {
        updatedItems[itemIndex] = {
          ...updatedItems[itemIndex],
          cost: newAmountPerUnit,
          _cost_updated_at: new Date().toISOString(),
          _cost_by: currentUser?.staffName || lastResetBy || order.ordered_by || '',
          cost_cny: undefined,
        };
      } else {
        updatedItems[itemIndex] = {
          ...updatedItems[itemIndex],
          price: newAmountPerUnit,
        };
      }

      const activeItems = updatedItems.filter(item => item.status !== CANCELLED_ORDER_STATUS);
      const total_cost = activeItems.reduce(
        (sum, item) => sum + (Number(item.cost || 0) * Number(item.qty || 1)),
        0
      );
      const itemsSubtotal = activeItems.reduce(
        (s, i) => s + (Number(i.price || 0) * Number(i.qty || 1)),
        0
      );
      const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(order.notes));
      const calculated_sales = Math.max(0, itemsSubtotal - discountAmt);

      const newProfit =
        calculated_sales -
        total_cost -
        Number(order.shipping_fee || 0) -
        Number(order.total_expenses || 0);

      const updates: any = {
        total_cost,
        total_profit: newProfit,
        items: updatedItems,
      };

      if (field === 'price') {
        updates.price = calculated_sales;
        updates.total_sales = calculated_sales;
      } else {
        // Auto-update specific item status when cost changes
        if (newAmountPerUnit > 0 && (!updatedItems[itemIndex].status || updatedItems[itemIndex].status === 'ຮັບອໍເດີແລ້ວ')) {
          updatedItems[itemIndex].status = 'ສັ່ງເຄື່ອງແລ້ວ';
        } else if (newAmountPerUnit <= 0 && updatedItems[itemIndex].status === 'ສັ່ງເຄື່ອງແລ້ວ') {
          updatedItems[itemIndex].status = 'ຮັບອໍເດີແລ້ວ';
        }

        const allItemsOrdered = activeItems.length > 0 && activeItems.every(
          (it) => it.status && it.status !== 'ຮັບອໍເດີແລ້ວ' && it.status !== 'ຍົກເລີກອໍເດີ'
        );
        const noItemsOrdered = activeItems.length > 0 && activeItems.every(
          (it) => !it.status || it.status === 'ຮັບອໍເດີແລ້ວ'
        );

        if (allItemsOrdered && order.status === 'ຮັບອໍເດີແລ້ວ') {
          updates.status = 'ສັ່ງເຄື່ອງແລ້ວ';
          updates.status_updated_at = new Date().toISOString();
        } else if (noItemsOrdered && order.status === 'ສັ່ງເຄື່ອງແລ້ວ') {
          updates.status = 'ຮັບອໍເດີແລ້ວ';
          updates.status_updated_at = new Date().toISOString();
        }
      }

      const write = supabase.from('orders').update(updates).eq('id', orderId);
      if (order.total_cost != null) write.eq('total_cost', order.total_cost);
      const { error: fieldErr } = await write.select('id').single();
      if (fieldErr) throw fieldErr;

      const nextOrders = ordersRef.current.map((o) =>
        o.id === orderId ? { ...o, ...updates } : o
      );
      ordersRef.current = nextOrders;
      setOrders(nextOrders);
      window.dispatchEvent(new Event('local_order_updated'));
      setToast({
        msg: field === 'cost' ? 'ບັນທຶກຕົ້ນທຶນແລ້ວ' : 'ບັນທຶກລາຄາຂາຍແລ້ວ',
        type: 'success',
      });
    } catch {
      setToast({
        msg: field === 'cost' ? 'ບໍ່ສາມາດບັນທຶກຕົ້ນທຶນໄດ້' : 'ບໍ່ສາມາດບັນທຶກລາຄາຂາຍໄດ້',
        type: 'error',
      });
    }
  }, [currentUser?.staffName, lastResetBy]);

  // Each update writes the whole items array. Read the next snapshot only after
  // the previous edit to this order has been committed.
  const saveItemField = useCallback((
    orderId: string, itemIndex: number, field: 'cost' | 'price', amount: number
  ) => {
    const pending = itemSaves.current;
    const previous = pending.get(orderId) ?? Promise.resolve();
    const itemId = ordersRef.current.find(o => o.id === orderId)?.items?.[itemIndex]?.id;
    const task = previous.then(() => {
      const items = ordersRef.current.find(o => o.id === orderId)?.items;
      const index = itemId && items?.[itemIndex]?.id !== itemId
        ? items?.findIndex(item => item.id === itemId) ?? -1
        : itemIndex;
      return persistItemField(orderId, index, field, amount);
    });
    pending.set(orderId, task);
    return task.finally(() => {
      if (pending.get(orderId) === task) pending.delete(orderId);
    });
  }, [persistItemField]);

  const saveItemCost = useCallback(
    (orderId: string, itemIndex: number, newCostPerUnit: number) =>
      saveItemField(orderId, itemIndex, 'cost', newCostPerUnit),
    [saveItemField]
  );

  const saveItemPrice = useCallback(
    (orderId: string, itemIndex: number, newPricePerUnit: number) =>
      saveItemField(orderId, itemIndex, 'price', newPricePerUnit),
    [saveItemField]
  );

  const saveSingleItemPrice = useCallback(
    (orderId: string, newPricePerUnit: number) => saveItemPrice(orderId, 0, newPricePerUnit),
    [saveItemPrice]
  );

  const saveOrderItemPrices = useCallback(async (orderId: string, prices: number[]) => {
    try {
      await itemSaves.current.get(orderId);
      const order = ordersRef.current.find((o) => o.id === orderId);
      if (!order) return;

      const updatedItems = (order.items || []).map((it, idx) => ({
        ...it,
        price: prices[idx] ?? Number(it.price || 0),
      }));

      const total_cost = updatedItems.reduce(
        (sum, item) => sum + Number(item.cost || 0) * Math.max(1, Number(item.qty) || 1),
        0
      );
      const itemsSubtotal = updatedItems.reduce(
        (s, i) => s + Number(i.price || 0) * Math.max(1, Number(i.qty) || 1),
        0
      );
      const discountAmt = computeDiscountAmount(itemsSubtotal, parseOrderDiscount(order.notes));
      const calculated_sales = Math.max(0, itemsSubtotal - discountAmt);
      const newProfit =
        calculated_sales -
        total_cost -
        Number(order.shipping_fee || 0) -
        Number(order.total_expenses || 0);

      const updates = {
        items: updatedItems,
        price: calculated_sales,
        total_sales: calculated_sales,
        total_cost,
        total_profit: newProfit,
      };

      const write = supabase.from('orders').update(updates).eq('id', orderId);
      if (order.total_cost != null) write.eq('total_cost', order.total_cost);
      const { error: priceErr } = await write.select('id').single();
      if (priceErr) throw priceErr;

      const nextOrders = ordersRef.current.map((o) =>
        o.id === orderId ? { ...o, ...updates } : o
      );
      ordersRef.current = nextOrders;
      setOrders(nextOrders);
      window.dispatchEvent(new Event('local_order_updated'));
      setToast({ msg: 'ບັນທຶກລາຄາຂາຍແລ້ວ ✅', type: 'success' });
    } catch {
      setToast({ msg: 'ບໍ່ສາມາດບັນທຶກລາຄາຂາຍໄດ້', type: 'error' });
    }
  }, []);

  const handleToggleItemsAllowed = useCallback(async (orderId: string, allowed: boolean) => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    if (!order) return;
    const prevNotes = order.notes;
    const updatedNotes = setOrderCustomerItemsAllowedInNotes(prevNotes, allowed);
    const nextOrders = ordersRef.current.map((o) =>
      o.id === orderId ? { ...o, notes: updatedNotes } : o
    );
    ordersRef.current = nextOrders;
    setOrders(nextOrders);
    try {
      const { error } = await supabase
        .from('orders')
        .update({ notes: updatedNotes })
        .eq('id', orderId);
      if (error) throw error;
    } catch (err: any) {
      const rollbackOrders = ordersRef.current.map((o) =>
        o.id === orderId ? { ...o, notes: prevNotes } : o
      );
      ordersRef.current = rollbackOrders;
      setOrders(rollbackOrders);
      setToast({ msg: 'ບໍ່ສາມາດອັບເດດສິດເພີ່ມສິນຄ້າໄດ້: ' + (err?.message || ''), type: 'error' });
      throw err;
    }
  }, []);

  const handleCopyOrderItemsLink = useCallback(async (orderId: string) => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    const link = getCustomerOrderItemsLink(orderId, order?.public_token, order?.shop_id);
    if (!link) return;
    if (order && CLOSED_ORDER_STATUSES.has((order.status || '').trim())) {
      setToast({ msg: `ບິນນີ້ຢູ່ສະຖານະ "${order.status}" ບໍ່ສາມາດເປີດສິດເພີ່ມສິນຄ້າໄດ້`, type: 'error' });
      return;
    }
    let newlyEnabled = false;
    if (order && !isOrderCustomerItemsAllowed(order.notes)) {
      try {
        await handleToggleItemsAllowed(orderId, true);
        newlyEnabled = true;
      } catch {
        return;
      }
    }
    const textToCopy = `🛍️ ລິ້ງເພີ່ມສິນຄ້າດ້ວຍຕົນເອງ (ຮູບ + ຊື່ສິນຄ້າ):\n${link}`;
    copyToClipboard(textToCopy).then((ok) => {
      if (!ok) return;
      setToast({
        msg: newlyEnabled
          ? 'ເປີດສິດບິນນີ້ ແລະ ຄັດລອກລິ້ງໃຫ້ລູກຄ້າແລ້ວ! ✅'
          : 'ຄັດລອກລິ້ງໃຫ້ລູກຄ້າເພີ່ມສິນຄ້າແລ້ວ! ✅',
        type: 'success',
      });
    });
  }, [handleToggleItemsAllowed]);

  const handleQuickUpdatePhones = useCallback(async (orderId: string, phone: string, customerPhone: string) => {
    const resolved = resolvePrimaryAndBackupPhones(phone, customerPhone);
    const finalWaPhone = resolved.phone;
    const finalCustPhone = resolved.customerPhone || null;

    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, phone: finalWaPhone, customer_phone: finalCustPhone || undefined } : o));
    try {
      const { error } = await supabase.from('orders').update({
        phone: finalWaPhone,
        customer_phone: finalCustPhone
      }).eq('id', orderId);
      if (error) throw error;
      setToast({ msg: 'ບັນທຶກເບີໂທສຳເລັດແລ້ວ ✅', type: 'success' });
    } catch (err: any) {
      if (process.env.NODE_ENV !== 'production') console.error('Failed to update phone:', err);
      setToast({ msg: 'ເກີດຂໍ້ຜິດພາດ: ' + (err?.message || ''), type: 'error' });
    }
  }, []);

  const handleQuickUpdateDeposit = useCallback(async (orderId: string, depositAmount: number) => {
    setOrders(prev => prev.map(o => o.id === orderId ? { ...o, deposit: depositAmount } : o));
    try {
      const { error } = await supabase.from('orders').update({
        deposit: depositAmount
      }).eq('id', orderId);
      if (error) throw error;
      window.dispatchEvent(new Event('local_order_updated'));
      setToast({ msg: 'ບັນທຶກເງິນມັດຈຳສຳເລັດແລ້ວ ✨', type: 'success' });
    } catch (err: any) {
      if (process.env.NODE_ENV !== 'production') console.error('Failed to update deposit:', err);
      setToast({ msg: 'ເກີດຂໍ້ຜິດພາດ: ' + (err?.message || ''), type: 'error' });
    }
  }, []);

  const handleApproveDepositClaim = useCallback(async (order: Order, claim: CustomerDepositClaim, orderTotal: number) => {
    const undoSnapshot = captureOrderSnapshot(order);
    const patch = computeApprovedDepositPatch({
      notes: order.notes,
      claimedAmount: claim.amount,
      orderTotal,
      currentPaymentMethod: order.payment_method,
    });
    const nowIso = new Date().toISOString();
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? {
              ...o,
              deposit: patch.deposit,
              payment_method: patch.payment_method,
              notes: patch.notes || undefined,
              status_updated_at: nowIso,
            }
          : o
      )
    );
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          deposit: patch.deposit,
          payment_method: patch.payment_method,
          notes: patch.notes || null,
          status_updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;
      window.dispatchEvent(new CustomEvent('local_order_updated', { detail: { type: 'deposit_verified', orderId: order.id } }));
      showUndoToast(`✓ ຢືນຢັນມັດຈຳ ${fmtNum(patch.deposit)} ₭ ສຳເລັດ`, [undoSnapshot]);
    } catch (err: any) {
      setToast({ msg: 'ຢືນຢັນມັດຈຳບໍ່ສຳເລັດ: ' + (err?.message || ''), type: 'error' });
    }
  }, [captureOrderSnapshot, showUndoToast]);

  const handleRejectDepositClaim = useCallback(async (order: Order) => {
    const undoSnapshot = captureOrderSnapshot(order);
    const nextNotes = stripDepositClaimTag(order.notes);
    const nowIso = new Date().toISOString();
    setOrders((prev) =>
      prev.map((o) =>
        o.id === order.id
          ? { ...o, notes: nextNotes || undefined, status_updated_at: nowIso }
          : o
      )
    );
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          notes: nextNotes || null,
          status_updated_at: nowIso,
        })
        .eq('id', order.id);
      if (error) throw error;
      window.dispatchEvent(new CustomEvent('local_order_updated', { detail: { type: 'deposit_claim_rejected', orderId: order.id } }));
      showUndoToast('ປະຕິເສດຍອດແຈ້ງມັດຈຳແລ້ວ', [undoSnapshot]);
    } catch (err: any) {
      setToast({ msg: 'ລ້າງແຈ້ງມັດຈຳບໍ່ສຳເລັດ: ' + (err?.message || ''), type: 'error' });
    }
  }, [captureOrderSnapshot, showUndoToast]);

  const deleteOrder = useCallback((orderId: string) => {
    if (!canDeleteOrder) return;
    // Use custom in-app confirm modal instead of Swal (avoids z-index/SSR issues)
    setKeepDeletedOrderDeposit(true);
    setDeleteConfirmId(orderId);
  }, [canDeleteOrder]);

  const confirmDelete = useCallback(async () => {
    if (!canDeleteOrder || !deleteConfirmId || deletingOrder) return;
    const id = deleteConfirmId;
    const orderToDelete = ordersRef.current.find(o => o.id === id);
    const delDeposit = Math.max(0, Number(orderToDelete?.deposit || 0));
    const shouldKeepDeposit = Boolean(orderToDelete && delDeposit > 0 && keepDeletedOrderDeposit);

    setDeletingOrder(true);
    try {
      if (shouldKeepDeposit && orderToDelete) {
        const shopSlug = getCurrentShopSlug();
        const nowIso = new Date().toISOString();
        const companyWallet =
          wallets.find((w) => w.type === 'W-COMP') ||
          wallets.find((w) => w.type !== 'partner');
        const companyWalletId =
          companyWallet?.id || (shopSlug === 'namfon' ? 'W-COMP' : `W-COMP-${shopSlug}`);
        const txPayload = buildForfeitedDepositTxPayload(
          {
            orderId: orderToDelete.id,
            customerName: orderToDelete.customer_name || '',
            deposit: delDeposit,
          },
          companyWalletId,
          shopSlug,
          nowIso,
          'ລູກຄ້າຍົກເລີກ/ລິບມັດຈຳ'
        );
        const { error: txErr } = await safeInsertWithShop(supabase, 'transactions', txPayload);
        if (txErr) throw txErr;
        setTransactions((prev) => [{ ...txPayload, id: `local-tx-${Date.now()}` }, ...prev]);
      }

      const { error } = await supabase.from('orders').delete().eq('id', id);
      if (error) throw error;

      setDeleteConfirmId(null);
      setOrders(prev => prev.filter(o => o.id !== id));
      setSelectedOrders(prev => prev.filter(oid => oid !== id));

      if (orderToDelete) {
        window.dispatchEvent(new CustomEvent('local_order_updated', {
          detail: { type: 'delete_order', status: orderToDelete.status }
        }));
        const urlsToDelete: (string | undefined)[] = [orderToDelete.image_url];
        for (const it of orderToDelete.items || []) {
          if (!(it as any).stockId) {
            urlsToDelete.push(it.image_url, (it as any).imageUrl);
          }
        }
        void deleteImagesByUrls(urlsToDelete);
      }

      setToast({
        msg: shouldKeepDeposit
          ? `ລຶບອໍເດີ ແລະ ເກັບມັດຈຳ ${fmtNum(delDeposit)} ₭ ໄວ້ໃນບັນຊີຈິງແລ້ວ ✅`
          : 'ລຶບອໍເດີສຳເລັດ ✅',
        type: 'success',
      });
    } catch (err: any) {
      setToast({ msg: 'ບໍ່ສາມາດລຶບໄດ້: ' + (err?.message || ''), type: 'error' });
    } finally {
      setDeletingOrder(false);
    }
  }, [canDeleteOrder, deleteConfirmId, deletingOrder, keepDeletedOrderDeposit, wallets]);


  const handleReset = useCallback(async (personName: string) => {
    try {
      if (itemSaves.current.size) {
        setToast({ msg: 'ກຳລັງບັນທຶກຕົ້ນທຶນ ກະລຸນາລອງໃໝ່', type: 'error' });
        return;
      }
      const nowStr = new Date().toISOString();
      const profitSinceReset = summaryStats.profit;

      const curShop = getCurrentShopSlug();
      const isNamfon = curShop === 'namfon';
      const counterKey = isNamfon ? 'costCounter' : `costCounter_${curShop}`;
      const logId = isNamfon ? `history_log_${Date.now()}` : `history_log_${curShop}_${Date.now()}`;

      const { error } = await supabase.from('settings').upsert([
        {
          id: counterKey,
          last_reset: nowStr,
          last_reset_by: personName,
        },
        {
          id: logId,
          value: JSON.stringify({
            cost: summaryStats.cost,
            profit: profitSinceReset,
            count: summaryStats.count,
            by: personName,
            date: nowStr,
            shop_id: curShop,
          })
        }
      ]);

      if (error) throw error;
      setLastReset(new Date(nowStr));
      setLastResetBy(personName);

      setShowReset(false);
      setToast({
        msg: `✅ ລ້າງຍອດ 0 ໂດຍ ${personName} — ກຳໄລ ${profitSinceReset.toLocaleString()} ₭`,
        type: 'success'
      });
    } catch {
      setToast({ msg: 'ບໍ່ສາມາດ Reset ໄດ້', type: 'error' });
    }
  }, [summaryStats]);

  const themeConfig = THEMES[theme] || THEMES.default;

  const pendingNotifyCount = orders.filter(o => o.status === 'ສົ່ງບິນແລ້ວ').length;

  // ═══════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
      className="pb-32 w-full mx-auto px-1 sm:px-4 lg:px-6 xl:px-10"
    >
      {/* Toast / 5s Undo Banner */}
      <AnimatePresence mode="wait">
        {toast && (
          <Toast
            key={toast.id ?? toast.msg}
            toastKey={toast.id ?? toast.msg}
            msg={toast.msg}
            type={toast.type}
            onUndo={toast.onUndo}
            durationMs={toast.durationMs}
            onClose={() => setToast(null)}
          />
        )}
      </AnimatePresence>



      {/* Modals & Portals */}
      {typeof document !== 'undefined' && createPortal(
        <>
          <AnimatePresence>
            {statusModal && (
              <StatusModal
                key="status-modal"
                current={orders.find(o => o.id === statusModal)?.status || ''}
                onSelect={s => updateStatus(statusModal, s)}
                onClose={() => setStatusModal(null)}
              />
            )}
            {batchStatusModalOpen && (
              <StatusModal
                key="batch-status-modal"
                title={`ປ່ຽນສະຖານະສິນຄ້າ (${selectedOrders.length} ອໍເດີ)`}
                current=""
                onSelect={s => handleBatchUpdateStatus(s)}
                onClose={() => setBatchStatusModalOpen(false)}
              />
            )}
            {itemStatusModal && (
              <StatusModal
                key="item-status-modal"
                current={orders.find(o => o.id === itemStatusModal.orderId)?.items?.[itemStatusModal.itemIndex]?.status || ''}
                onSelect={async (s) => {
                  const targetOrderId = itemStatusModal.orderId;
                  const targetItemIdx = itemStatusModal.itemIndex;
                  setItemStatusModal(null);

                  if (selectedOrders.length > 1 && selectedOrders.includes(targetOrderId)) {
                    const result = await Swal.fire({
                      title: 'ປ່ຽນສະຖານະສິນຄ້າ?',
                      html: `ທ່ານໄດ້ເລືອກໄວ້ <b>${selectedOrders.length} ອໍເດີ</b><br/>ຕ້ອງການປ່ຽນສະຖານະສິນຄ້າທັງໝົດເປັນ <b>"${s}"</b> ພ້ອມກັນ ຫຼື ປ່ຽນສະເພາະອໍເດີນີ້?`,
                      icon: 'question',
                      showCancelButton: true,
                      showDenyButton: true,
                      confirmButtonText: `✅ ປ່ຽນທັງ ${selectedOrders.length} ອໍເດີ`,
                      denyButtonText: 'ປ່ຽນສະເພາະອັນນີ້',
                      cancelButtonText: 'ຍົກເລີກ',
                      confirmButtonColor: '#0d9488',
                      denyButtonColor: '#64748b',
                      cancelButtonColor: '#94a3b8',
                      background: '#0f172a',
                      color: '#f8fafc',
                      customClass: { popup: 'rounded-2xl' },
                    });

                    if (result.isConfirmed) {
                      handleBatchUpdateStatus(s);
                    } else if (result.isDenied) {
                      updateItemStatus(targetOrderId, targetItemIdx, s);
                    }
                  } else {
                    updateItemStatus(targetOrderId, targetItemIdx, s);
                  }
                }}
                onClose={() => setItemStatusModal(null)}
              />
            )}
            {filterStatusModal && (
            <StatusModal
              key="filter-status-modal"
              current={statusFilter}
              onSelect={s => {
                setStatusFilter(s);
                setOverdueFilter(null);
                setFilterStatusModal(false);
              }}
              onClose={() => setFilterStatusModal(false)}
              includeAll
            />
          )}
          {billModal && (() => {
            const activeBillOrder = orders.find(o => o.id === billModal.id) || billModal;
            const canEditBill = canUserEditOrder(activeBillOrder, currentUser);
            const mergeCandidatesList = canEditBill
              ? orders.filter(
                  (o) =>
                    o.id !== activeBillOrder.id &&
                    o.status !== CANCELLED_ORDER_STATUS &&
                    canUserEditOrder(o, currentUser)
                )
              : [];
            return (
              <BillModal
                key="bill-modal"
                order={activeBillOrder}
                shopName={shopName}
                shopPhone={shopPhone}
                transportPhones={transportPhones}
                hideCosts={hideCosts}
                onClose={() => setBillModal(null)}
                onUpdateStatus={updateStatus}
                onToggleItemsAllowed={handleToggleItemsAllowed}
                mergeCandidates={mergeCandidatesList}
                onMergeOrders={canEditBill ? handleMergeOrders : undefined}
              />
            );
          })()}
          {shippingModal && <ShippingModal key="shipping-modal" order={shippingModal} onClose={() => setShippingModal(null)} onUpdateItems={async (items) => {
            try {
              await supabase.from('orders').update({ items }).eq('id', shippingModal.id);
              setOrders(prev => prev.map(o => o.id === shippingModal.id ? { ...o, items } : o));
              setShippingModal(prev => prev ? { ...prev, items } : null);
            } catch (err) {
              console.error('Failed to update tracking code:', err);
            }
          }} />}
          {priceModalOrder && (
            <QuickPriceModal
              key="quick-price-modal"
              order={orders.find(o => o.id === priceModalOrder.id) || priceModalOrder}
              onClose={() => setPriceModalOrder(null)}
              onSave={saveOrderItemPrices}
            />
          )}
          {canViewCostProfit && batchCostModalOpen && (
            <OrderBatchCostModal
              key="batch-cost-modal"
              isOpen={batchCostModalOpen}
              onClose={() => setBatchCostModalOpen(false)}
              orders={orders}
              batches={costBatches}
              initialBatchId={batchCostModalInitialId}
              ordererPresets={batchOrdererPresets}
              suggestedOrderers={suggestedBatchOrderers}
              onSaveOrdererPresets={handleSaveBatchOrderers}
              onSaveDraft={handleSaveBatchDraft}
              onStartNextBatch={createAndOpenOrderBatch}
              onApplyBatchCosts={handleApplyBatchCosts}
              onDeleteBatch={handleDeleteBatch}
              onFilterByBatch={(b) => {
                setOverdueFilter(null);
                setActiveBatchFilterId(b.id);
              }}
              onBatchChangeStatus={(b) => {
                setSelectedOrders(b.orderIds);
                setBatchStatusModalOpen(true);
              }}
            />
          )}
          <ImageGalleryModal
            key="gallery-modal"
            images={galleryImages}
            initialIndex={galleryIndex}
            isOpen={galleryImages.length > 0}
            onClose={() => setGalleryImages([])}
          />
        {showReset && <ResetModal key="reset-modal" wallets={wallets} onConfirm={handleReset} onClose={() => setShowReset(false)} />}
        {showHistory && <HistoryModal key="history-modal" orders={orders} lastReset={lastReset} onClose={() => setShowHistory(false)} />}

        {/* ══ Floating Batch Action Bar ══ */}
        {selectedOrders.length > 0 && (() => {
          const selectedIdSet = new Set(selectedOrders);
          const selectedTotalSales = filteredOrders.reduce(
            (sum, o) => (selectedIdSet.has(o.id) ? sum + (Number(o.total_sales ?? o.price) || 0) : sum),
            0
          );
          const allSelected = selectedOrders.length >= filteredOrders.length && filteredOrders.length > 0;
          return (
            <motion.div
              key="batch-action-bar"
              initial={{ opacity: 0, y: 40, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.96 }}
              transition={{ type: 'spring', damping: 26, stiffness: 360 }}
              className="fixed bottom-[76px] sm:bottom-[120px] lg:bottom-6 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-20px)] max-w-md sm:max-w-none sm:w-fit pointer-events-auto"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 px-3 py-2.5 sm:px-4 sm:py-2 bg-slate-900/95 dark:bg-slate-950/95 backdrop-blur-2xl border border-white/15 dark:border-teal-500/30 text-white rounded-2xl sm:rounded-full shadow-[0_14px_40px_rgba(0,0,0,0.38)] ring-1 ring-black/10">
                {/* Top row on mobile (inline on desktop): Count + Total + Select All + Close */}
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex items-center gap-1.5 bg-teal-500/20 border border-teal-400/35 text-teal-300 px-2.5 py-1 rounded-full text-xs font-extrabold shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-teal-400 animate-pulse" />
                      <span>{selectedOrders.length} ອໍເດີ</span>
                    </div>
                    {selectedTotalSales > 0 && (
                      <span className="text-[11px] sm:text-xs font-mono font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-400/25 px-2 py-0.5 rounded-full truncate">
                        {selectedTotalSales.toLocaleString()} ₭
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0 sm:order-last">
                    {!allSelected && (
                      <button
                        type="button"
                        onClick={() => setSelectedOrders(filteredOrders.map(o => o.id))}
                        className="text-[11px] sm:text-xs font-bold text-slate-300 hover:text-white px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/15 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        ເລືອກທັງໝົດ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedOrders([])}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white bg-white/5 hover:bg-white/15 transition-all shrink-0 cursor-pointer"
                      title="ຍົກເລີກການເລືອກ"
                    >
                      <XMarkIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Action buttons: Clean 2-column grid on mobile, inline pills on desktop */}
                <div className={`grid gap-2 sm:flex sm:items-center sm:gap-2 ${canViewCostProfit ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    onClick={() => setBatchStatusModalOpen(true)}
                    disabled={batchUpdating}
                    className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm font-extrabold shadow-md shadow-teal-500/25 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <ArrowPathIcon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5] shrink-0 ${batchUpdating ? 'animate-spin' : ''}`} />
                    <span>ປ່ຽນສະຖານະ</span>
                  </button>

                  {canViewCostProfit && (
                    <button
                      type="button"
                      onClick={() => {
                        const ids = [...selectedOrders];
                        setSelectedOrders([]);
                        void createAndOpenOrderBatch(ids);
                      }}
                      disabled={batchUpdating}
                      className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 text-slate-950 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm font-extrabold shadow-md shadow-amber-500/25 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
                      title="ສັ່ງລວມສະເພາະສິນຄ້າທີ່ຍັງບໍ່ໄດ້ໃສ່ຕົ້ນທຶນ (¥ → ₭)"
                    >
                      <ArchiveBoxIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.3] shrink-0" />
                      <span className="text-[11px] sm:text-sm">ໝວດໝູ່ ¥ · ລໍໃສ່ທຶນ {pendingItemCount}</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>
      </>, document.body)}

      {/* ── STATS SECTION (Cost & Profit Overview with Period Controls) ── */}
      <AnimatePresence initial={false}>
      {showOverview && (
      <motion.div
        key="order-list-overview-stats"
        initial={{ opacity: 0, height: 0 }}
        animate={{ opacity: 1, height: 'auto' }}
        exit={{ opacity: 0, height: 0 }}
        transition={{ duration: 0.22 }}
        className="mb-4 sm:mb-6 flex flex-col gap-3 pt-2 sm:pt-6 lg:pt-8 overflow-hidden"
      >
        <div className="flex items-center justify-between gap-1.5 sm:gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h2 className="text-[13.5px] sm:text-base lg:text-lg font-black text-slate-800 dark:text-slate-100 tracking-tight whitespace-nowrap shrink-0">
              ພາບລວມລາຍການ
            </h2>
            {lastResetBy && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-500/30 whitespace-nowrap truncate max-w-[85px] sm:max-w-none">
                <UserIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" /> {lastResetBy}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {canViewCostProfit && (
            <button
              onClick={() => setShowReset(true)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-200/60 dark:border-rose-500/25 hover:bg-rose-100 transition-all cursor-pointer active:scale-95 whitespace-nowrap shadow-2xs shrink-0"
              title="ຕັ້ງຜູ້ສັ່ງ & ລ້າງຍອດ"
            >
              <ArrowPathIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>ຜູ້ສັ່ງ & ລ້າງ 0</span>
            </button>
            )}
            <button
              onClick={() => setShowHistory(true)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 hover:bg-slate-50 transition-all cursor-pointer active:scale-95 whitespace-nowrap shadow-2xs shrink-0"
              title="ເບິ່ງປະຫວັດການຂາຍ"
            >
              <ClockIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>ປະຫວັດ</span>
            </button>
          </div>
        </div>

        {/* ── Period Selector Controls (Today / Week / Month / All / Custom) ── */}
        <div className="space-y-2">
          {/* Top Row: Refresh Button & Status */}
          <div className="flex items-center justify-between px-0.5">
            <motion.button
              whileTap={{ scale: 0.94 }}
              onClick={handleSmartRefresh}
              onDoubleClick={() => window.location.reload()}
              disabled={loading}
              title="ກົດເພື່ອຣີເຟຣຊ (ກົດ 2 ຄັ້ງເພື່ອໂຫຼດແອັບໃໝ່ທັງໝົດ)"
              className="flex items-center gap-2 px-3.5 py-1.5 sm:py-2 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 transition active:scale-95 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-[13px] cursor-pointer"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className={`w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-500 ${loading ? 'animate-spin' : ''}`}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
              </svg>
              <span>ຣີເຟຣຊ</span>
            </motion.button>

            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="text-[11px] sm:text-[11.5px] font-medium text-slate-400 dark:text-slate-400">
                ອັບເດດ: {lastUpdatedTime}
              </span>
            </div>
          </div>

          {/* Segmented Period Tabs (ມື້ນີ້, ອາທິດນີ້, ເດືອນນີ້, ທັງໝົດ, ກຳນົດເອງ) */}
          <div className="bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-2xl grid grid-cols-5 gap-0.5 sm:gap-1 shadow-inner">
            {[
              {
                id: 'today' as PeriodType,
                label: 'ມື້ນີ້',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
                  </svg>
                ),
              },
              {
                id: 'week' as PeriodType,
                label: 'ອາທິດນີ້',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                  </svg>
                ),
              },
              {
                id: 'month' as PeriodType,
                label: 'ເດືອນນີ້',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5M9 12h6m-6 3.75h6" />
                  </svg>
                ),
              },
              {
                id: 'all' as PeriodType,
                label: 'ທັງໝົດ',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
                  </svg>
                ),
              },
              {
                id: 'custom' as PeriodType,
                label: 'ກຳນົດເອງ',
                icon: (
                  <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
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
                      ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-400 shadow-xs'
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
          <div className="bg-white dark:bg-slate-800/90 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 p-1 sm:p-1.5 flex items-center justify-between gap-2 shadow-xs">
            {/* Prev Button */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setDateOffset(o => o - 1)}
              disabled={periodType === 'all' || periodType === 'custom'}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0 cursor-pointer"
              title="ຍ້ອນກັບ"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
              </svg>
            </motion.button>

            {/* Center Display with Icon */}
            <div className="flex-1 flex items-center justify-center gap-1.5 sm:gap-2 py-1 px-2 text-center min-w-0">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4 text-emerald-500 shrink-0">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
              </svg>
              <span className="text-[12.5px] sm:text-[14px] font-black text-slate-900 dark:text-white truncate">
                {periodRange.label}
              </span>
            </div>

            {/* Next Button */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={() => setDateOffset(o => o + 1)}
              disabled={periodType === 'all' || periodType === 'custom'}
              className="w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition active:scale-95 disabled:opacity-20 disabled:pointer-events-none shrink-0 cursor-pointer"
              title="ຖັດໄປ"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
              </svg>
            </motion.button>
          </div>

          {/* Custom Date Pickers (Shown only when 'ກຳນົດເອງ' is active) */}
          {periodType === 'custom' && (
            <div className="flex items-center gap-2 pt-0.5 px-0.5">
              <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-xs">
                <span className="text-[11px] font-bold text-slate-400 shrink-0">ເລີ່ມ:</span>
                <input 
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="bg-transparent text-[12px] sm:text-[13px] font-bold text-slate-800 dark:text-white outline-none w-full cursor-pointer"
                />
              </div>
              <span className="text-slate-400 text-xs font-bold shrink-0">ຫາ</span>
              <div className="flex-1 flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 shadow-xs">
                <span className="text-[11px] font-bold text-slate-400 shrink-0">ສິ້ນສຸດ:</span>
                <input 
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="bg-transparent text-[12px] sm:text-[13px] font-bold text-slate-800 dark:text-white outline-none w-full cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>

        {canViewCostProfit && (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
          {/* Card 1: Cost (ຕົ້ນທຶນ) */}
          <div className="relative overflow-hidden bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 sm:p-5 shadow-xs border border-slate-200/70 dark:border-slate-700/60 flex flex-col justify-between gap-2 transition-all">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                ຕົ້ນທຶນ ({summaryStats.count})
              </span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-rose-50 dark:bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <CurrencyDollarIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </div>
            </div>
            <p className="text-lg sm:text-2xl lg:text-[26px] font-black text-rose-600 dark:text-rose-400 tabular-nums leading-tight truncate">
              {fmtNum(summaryStats.cost)}{' '}
              <span className="text-xs sm:text-sm font-bold text-rose-400">₭</span>
            </p>
          </div>

          {/* Card 2: Profit (ກຳໄລ) */}
          <div className="relative overflow-hidden bg-white dark:bg-slate-800/90 rounded-2xl p-3.5 sm:p-5 shadow-xs border border-slate-200/70 dark:border-slate-700/60 flex flex-col justify-between gap-2 transition-all">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-extrabold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                ກຳໄລ ({summaryStats.count})
              </span>
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                <ArrowTrendingUpIcon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
              </div>
            </div>
            <p className="text-lg sm:text-2xl lg:text-[26px] font-black text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight truncate">
              {fmtNum(summaryStats.profit)}{' '}
              <span className="text-xs sm:text-sm font-bold text-emerald-400">₭</span>
            </p>
          </div>
        </div>
        )}
      </motion.div>
      )}
      </AnimatePresence>

      {/* ── TOOLBAR (Sleek, Compact Single-Row, Edge-to-Edge Flush Without Gaps) ── */}
      <div className="sticky top-0 z-40 bg-[var(--background)] dark:bg-slate-900 mx-0 mb-2 sm:mb-3 shadow-xs">
        <div className="bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl px-1 min-[360px]:px-2 sm:px-4 py-1.5 sm:py-2 border-y border-slate-200/90 dark:border-slate-700/80 flex flex-wrap sm:flex-nowrap items-center gap-1 min-[360px]:gap-1.5 sm:gap-2.5">
          
          {/* Select All Checkbox */}
          {(() => {
            const allSelected = filteredOrders.length > 0 && selectedOrders.length === filteredOrders.length;
            const someSelected = selectedOrders.length > 0 && !allSelected;
            return (
              <button
                type="button"
                role="checkbox"
                aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
                aria-label="ເລືອກທັງໝົດ"
                onClick={() => {
                  if (allSelected) setSelectedOrders([]);
                  else setSelectedOrders(filteredOrders.map(o => o.id));
                }}
                className={`${
                  isSearchExpandedMobile ? 'hidden sm:flex' : 'flex'
                } items-center justify-center shrink-0 w-9 h-9 sm:w-10 sm:h-10 bg-slate-100/90 hover:bg-teal-50/80 dark:bg-slate-900/70 dark:hover:bg-teal-500/10 border border-slate-200/90 dark:border-slate-700/80 rounded-xl shadow-2xs active:scale-95 transition-all cursor-pointer`}
                title="ເລືອກທັງໝົດ"
              >
                <span
                  className={`w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-[6px] flex items-center justify-center border-[1.5px] transition-all ${
                    allSelected || someSelected
                      ? 'bg-gradient-to-br from-teal-500 to-emerald-500 border-teal-500 text-white shadow-xs shadow-teal-500/30'
                      : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent'
                  }`}
                >
                  {allSelected ? (
                    <CheckIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[3]" />
                  ) : someSelected ? (
                    <span className="w-2.5 h-0.5 rounded-full bg-white" />
                  ) : null}
                </span>
              </button>
            );
          })()}

          {/* Quick Batch Button (Shown inline only when items are selected) */}
          {selectedOrders.length > 0 && (
            <button
              onClick={() => setBatchStatusModalOpen(true)}
              className="h-9 sm:h-10 px-2.5 sm:px-3 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1 transition-all active:scale-95 shrink-0 cursor-pointer"
              title="ປ່ຽນສະຖານະສິນຄ້າທີ່ເລືອກ"
            >
              <ArrowPathIcon className="w-3.5 h-3.5 stroke-2" />
              <span className="whitespace-nowrap">ປ່ຽນ ({selectedOrders.length})</span>
            </button>
          )}

          {/* Search Input (Sleek & Compact with Text ⇄ COD Amount Mode Toggle) */}
          <div ref={searchContainerRef} className="relative flex-1 min-w-[90px] sm:min-w-[125px] group">
            {searchMode === 'amount' ? (
              <span className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 pointer-events-none select-none leading-none">
                ₭
              </span>
            ) : (
              <MagnifyingGlassIcon className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-teal-500 dark:group-focus-within:text-teal-400 transition-colors pointer-events-none" />
            )}
            <input
              ref={searchInputRef}
              type="text"
              inputMode={searchMode === 'amount' ? 'decimal' : 'search'}
              value={search}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => {
                setIsSearchFocused(false);
                if (searchMode === 'amount' && !search.trim()) {
                  setSearchMode('text');
                }
              }}
              onChange={e => {
                const nextVal = e.target.value;
                if (!search.trim() && nextVal.trim() && statusFilter !== 'all' && statusFilter !== CANCELLED_ORDER_STATUS) {
                  setStatusFilter('all');
                }
                setSearch(nextVal);
              }}
              placeholder={
                searchMode === 'amount'
                  ? 'ຍອດ COD / ບິນ (79000, 79k)...'
                  : 'ຄົ້ນຫາ ຊື່, ເບີ, ID, ສິນຄ້າ...'
              }
              style={{ fontSize: '15px', touchAction: 'manipulation' }}
              className={`h-9 sm:h-10 w-full pl-7 sm:pl-9 ${
                search
                  ? 'pr-[54px] sm:pr-[88px]'
                  : 'pr-[32px] sm:pr-[62px]'
              } rounded-xl font-medium text-xs sm:text-[13.5px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none border transition-all ${
                searchMode === 'amount'
                  ? 'bg-amber-50/70 hover:bg-amber-50 dark:bg-amber-500/10 dark:hover:bg-amber-500/15 focus:bg-white dark:focus:bg-slate-900 border-amber-400/90 dark:border-amber-500/50 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 font-mono'
                  : 'bg-slate-100/90 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-900/80 focus:bg-white dark:focus:bg-slate-900 border-slate-200/90 dark:border-slate-700/80 focus:border-teal-500 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-500/15'
              }`}
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {search && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  className="w-5 h-5 flex items-center justify-center rounded-full bg-slate-200/80 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-all cursor-pointer shrink-0"
                  title="ລຶບຂໍ້ຄວາມ"
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const nextMode = searchMode === 'text' ? 'amount' : 'text';
                  if (nextMode === 'amount' && search.trim() && !parseAmountSearchQuery(search)) {
                    setSearch('');
                  }
                  setSearchMode(nextMode);
                  setTimeout(() => searchInputRef.current?.focus(), 0);
                }}
                className={`h-6 sm:h-7 px-1.5 sm:px-2 rounded-lg text-[10.5px] sm:text-[11px] font-black flex items-center gap-0.5 border transition-all active:scale-95 cursor-pointer shrink-0 select-none ${
                  searchMode === 'amount'
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 shadow-2xs'
                    : 'bg-white/95 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-500/20 text-slate-500 hover:text-amber-700 dark:text-slate-300 dark:hover:text-amber-300 border-slate-200/90 dark:border-slate-700'
                }`}
                title={
                  searchMode === 'amount'
                    ? 'ກົດເພື່ອກັບໄປຄົ້ນຫາ ຊື່ / ເບີ / ສິນຄ້າ'
                    : 'ສະຫຼັບເປັນໂໝດຄົ້ນຫາຍອດເງິນ COD / ຍອດບິນ / ມັດຈຳ'
                }
              >
                <span>₭</span>
                <span className="hidden sm:inline">COD</span>
              </button>
            </div>
          </div>

          {/* Status Dropdown */}
          <button
            onClick={() => setFilterStatusModal(true)}
            className={`h-9 sm:h-10 px-2 sm:px-3.5 bg-slate-100/90 hover:bg-slate-200/70 dark:bg-slate-900/70 dark:hover:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700/80 rounded-xl text-xs sm:text-[13px] font-bold text-slate-700 dark:text-slate-200 hover:border-teal-400 focus:outline-none transition-colors cursor-pointer shrink-0 flex items-center gap-1 sm:gap-1.5 min-w-0 ${
              isSearchExpandedMobile ? 'max-w-[30vw] sm:max-w-[170px]' : 'max-w-[26vw] sm:max-w-[170px]'
            } active:scale-95 shadow-2xs`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusFilter === 'all' ? 'bg-slate-400' : statusFilter === 'pending_notify' ? 'bg-sky-500' : STATUS_META.find(s => s.value === statusFilter)?.dot || 'bg-teal-500'}`} />
            <span className="truncate">
              {statusFilter === 'all' ? 'ທຸກສະຖານະ' : statusFilter === 'pending_notify' ? 'ລໍຖ້າແຈ້ງ' : statusFilter === 'pending_slip' ? '💳 ສະລິບລໍຖ້າກວດ' : statusFilter === 'starred' ? '⭐ ຕິດດາວ' : statusFilter}
            </span>
            <ChevronDownIcon className="w-3 h-3 text-slate-400 ml-0.5 shrink-0" />
          </button>

          {/* Theme Dropdown (hidden on small screens) */}
          <div className="relative hidden xl:block shrink-0">
            <select
              value={theme}
              onChange={e => saveTheme(e.target.value)}
              className="h-9 sm:h-10 pl-2.5 pr-7 bg-slate-100/90 dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-700/80 rounded-xl text-xs font-semibold appearance-none outline-none focus:border-teal-400 text-slate-700 dark:text-slate-200 cursor-pointer shadow-2xs"
            >
              {Object.entries(THEMES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <ChevronDownIcon className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400 pointer-events-none" />
          </div>

          {/* Purchase Batches (CNY Cost Categories) Button */}
          {canViewCostProfit && (
            <button
              type="button"
              onClick={() => {
                setBatchCostModalInitialId(null);
                setBatchCostModalOpen(true);
              }}
              className={`relative h-9 sm:h-10 w-9 sm:w-10 shrink-0 ${
                isSearchExpandedMobile ? 'hidden sm:flex' : 'flex'
              } items-center justify-center border rounded-xl transition-all cursor-pointer active:scale-95 shadow-2xs ${
                activeBatchFilter
                  ? 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-300'
                  : 'bg-slate-100/90 border-slate-200/90 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-900/70 dark:border-slate-700/80 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title="ໝວດໝູ່ຮອບສັ່ງຊື້ & ໃສ່ຕົ້ນທຶນຢວນ (¥ → ₭)"
            >
              <ArchiveBoxIcon className="w-4 h-4" />
              {pendingBatchCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9.5px] font-black flex items-center justify-center shadow-xs">
                  {pendingBatchCount}
                </span>
              )}
            </button>
          )}

          {/* Toggle Hide Costs Eye Button */}
          {canViewCostProfit && (
            <button 
              onClick={() => setHideCostsPref(prev => !prev)} 
              className={`h-9 sm:h-10 w-9 sm:w-10 shrink-0 ${
                isSearchExpandedMobile ? 'hidden sm:flex' : 'flex'
              } items-center justify-center border rounded-xl transition-all cursor-pointer active:scale-95 shadow-2xs ${
                hideCosts 
                  ? 'bg-teal-50 border-teal-200 text-teal-600 dark:bg-teal-500/20 dark:border-teal-500/30 dark:text-teal-400' 
                  : 'bg-slate-100/90 border-slate-200/90 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-900/70 dark:border-slate-700/80 dark:text-slate-400 dark:hover:bg-slate-800'
              }`} 
              title={hideCosts ? "ສະແດງຕົ້ນທຶນ/ກຳໄລ" : "ເຊື່ອງຕົ້ນທຶນ/ກຳໄລ"}
            >
              {hideCosts ? <EyeSlashIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
            </button>
          )}

        </div>
      </div>

      {/* Overdue Orders Alert Banner (hides together with alerts when header bell is turned off) */}
      {showOverview && (overdueSummary.total > 0 || overdueFilter !== null) && (
        <div className="mb-2.5 sm:mb-3">
          <OverdueBanner
            summary={overdueSummary}
            thresholds={overdueThresholds}
            activeFilter={overdueFilter}
            onSelectFilter={(mode) => {
              setOverdueFilter(mode);
              if (mode) {
                setStatusFilter('all');
                setActiveBatchFilterId(null);
              }
            }}
            onUpdateThresholds={handleUpdateOverdueThresholds}
            filteredCount={overdueFilter ? filteredOrders.length : undefined}
          />
        </div>
      )}

      {/* Active Batch Category Filter Banner */}
      {activeBatchFilter && (() => {
        let batchSales = 0;
        let batchCost = 0;
        let batchProfit = 0;
        const { count, orderIds, cny: batchCnyTotal } = batchItemTotals(activeBatchFilter, filteredOrders);
        if (activeBatchFilter.appliedAt) {
          for (const o of filteredOrders) {
            const lines = orderCostLines(o).filter(line => line.index >= 0 && belongsToCostBatch(
              activeBatchFilter, makeBatchItemKey(o.id, line.index), o.items[line.index]
            ));
            for (const line of lines) {
              batchSales += line.sales;
              batchCost += line.cost;
              batchProfit += line.profit;
            }
          }
        }
        const profitMarginPct =
          batchSales > 0 ? Math.round((batchProfit / batchSales) * 100) : 0;

        return (
          <div className="px-3.5 py-3 bg-gradient-to-br from-teal-50/95 via-white to-emerald-50/70 dark:from-teal-500/15 dark:via-slate-900 dark:to-emerald-500/10 border border-teal-200/90 dark:border-teal-500/30 rounded-2xl text-xs text-teal-950 dark:text-teal-100 mb-3 shadow-xs flex flex-col gap-2.5">
            {/* Top row: Batch Title + OrderedBy + Actions */}
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                <span className="text-base shrink-0">📦</span>
                <span className="text-slate-600 dark:text-slate-300 font-semibold">
                  ໝວດໝູ່:
                </span>
                <strong className="text-sm font-black text-slate-900 dark:text-white truncate">
                  {activeBatchFilter.name}
                </strong>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-100/80 dark:bg-teal-500/20 text-teal-800 dark:text-teal-200">
                  {orderIds.size} ອໍເດີ · {count} ລາຍການ{showPendingItemsOnly && ' ລໍຖ້າໃສ່ຕົ້ນທຶນ'}
                </span>
                {activeBatchFilter.orderedBy && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30">
                    <UserIcon className="w-3 h-3 shrink-0" />
                    <span>{activeBatchFilter.orderedBy}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {canViewCostProfit && (
                  <button
                    type="button"
                    onClick={() => {
                      setBatchCostModalInitialId(activeBatchFilter.id);
                      setBatchCostModalOpen(true);
                    }}
                    className="px-3 py-1.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 active:scale-95 text-white font-extrabold rounded-xl text-[11px] transition-all cursor-pointer shadow-2xs whitespace-nowrap"
                  >
                    💰 ໃສ່/ແກ້ຕົ້ນທຶນ ¥
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveBatchFilterId(null)}
                  className="px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 font-bold rounded-xl text-[11px] transition-all cursor-pointer whitespace-nowrap"
                >
                  ✕ ສະແດງທັງໝົດ
                </button>
              </div>
            </div>

            {/* Bottom row: Sales / Total Cost / Total Profit Summary Cards */}
            {activeBatchFilter.appliedAt && canViewCostProfit && !hideCosts && (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 pt-2 border-t border-teal-200/60 dark:border-teal-500/20">
                {/* Total Sales */}
                <div className="px-2.5 py-2 rounded-xl bg-white/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 shadow-2xs min-w-0">
                  <span className="block text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate">
                    ຍອດຂາຍລວມ
                  </span>
                  <p className="text-[13px] sm:text-base font-black font-mono tabular-nums text-slate-900 dark:text-white leading-tight mt-0.5 truncate">
                    {fmtNum(batchSales)} <span className="text-[10px] font-sans font-bold text-slate-400">₭</span>
                  </p>
                </div>

                {/* Total Cost */}
                <div className="px-2.5 py-2 rounded-xl bg-rose-50/85 dark:bg-rose-500/15 border border-rose-200/80 dark:border-rose-500/30 shadow-2xs min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] sm:text-[11px] font-bold text-rose-700 dark:text-rose-300 truncate">
                      ຕົ້ນທຶນທັງໝົດ
                    </span>
                    {batchCnyTotal > 0 && (
                      <span className="hidden sm:inline text-[9.5px] font-mono font-bold text-rose-500 dark:text-rose-300/80 shrink-0">
                        {Number(batchCnyTotal.toFixed(2)).toLocaleString()} ¥
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] sm:text-base font-black font-mono tabular-nums text-rose-600 dark:text-rose-300 leading-tight mt-0.5 truncate">
                    {fmtNum(batchCost)} <span className="text-[10px] font-sans font-bold">₭</span>
                  </p>
                </div>

                {/* Total Profit */}
                <div
                  className={`px-2.5 py-2 rounded-xl border shadow-2xs min-w-0 ${
                    batchProfit >= 0
                      ? 'bg-emerald-50/90 dark:bg-emerald-500/15 border-emerald-200/85 dark:border-emerald-500/30'
                      : 'bg-rose-50/90 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] sm:text-[11px] font-bold truncate ${
                        batchProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      ກຳໄລລວມ
                    </span>
                    {batchSales > 0 && (
                      <span
                        className={`text-[9.5px] font-black px-1.5 py-0.2 rounded-full shrink-0 ${
                          batchProfit >= 0
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {profitMarginPct >= 0 ? '+' : ''}
                        {profitMarginPct}%
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-[13px] sm:text-base font-black font-mono tabular-nums leading-tight mt-0.5 truncate ${
                      batchProfit >= 0
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : 'text-rose-600 dark:text-rose-300'
                    }`}
                  >
                    {batchProfit > 0 ? '+' : ''}
                    {fmtNum(batchProfit)} <span className="text-[10px] font-sans font-bold">₭</span>
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Amount / COD Search Mode Strip */}
      {searchMode === 'amount' && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 rounded-2xl text-[11px] sm:text-xs text-amber-900 dark:text-amber-200 mb-2.5 shadow-2xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="shrink-0">💰</span>
            <span className="truncate font-semibold">
              {parsedAmountQuery ? (
                <>
                  ຄົ້ນຫາຍອດ{' '}
                  <strong className="font-mono font-black">
                    {parsedAmountQuery.kind === 'range'
                      ? `${fmtNum(parsedAmountQuery.min)}–${fmtNum(parsedAmountQuery.max)} ₭`
                      : `${fmtNum(parsedAmountQuery.value)} ₭`}
                  </strong>{' '}
                  • ພົບ <strong>{filteredOrders.length}</strong> ອໍເດີ
                </>
              ) : (
                <>
                  ໂໝດຄົ້ນຫາຍອດເງິນ (<strong>COD</strong> / ຍອດບິນ / ມັດຈຳ) • ພິມ{' '}
                  <span className="font-mono font-bold">79000</span>,{' '}
                  <span className="font-mono font-bold">79k</span> ຫຼື{' '}
                  <span className="font-mono font-bold">70k-80k</span>
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchMode('text');
              setSearch('');
              setTimeout(() => searchInputRef.current?.focus(), 0);
            }}
            className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-amber-200/80 dark:border-slate-700 text-[10.5px] sm:text-[11px] font-extrabold shrink-0 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
          >
            🔍 ຊື່/ເບີ
          </button>
        </div>
      )}

      {/* Date Filter Active Notice */}
      {!overdueFilter && statusFilter !== 'all' && !periodRange.isAll && !search && totalMatchingStatusCount > filteredOrders.length && (
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 rounded-2xl text-xs text-amber-900 dark:text-amber-200 mb-3 animate-fadeIn shadow-2xs gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-base shrink-0">📅</span>
            <span className="truncate">
              ກຳລັງສະແດງສະເພາະ <strong>{periodRange.label}</strong> ({filteredOrders.length} ອໍເດີ ຈາກທັງໝົດ {totalMatchingStatusCount} ອໍເດີ)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPeriodType('all');
              setDateOffset(0);
            }}
            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-extrabold rounded-xl text-[11px] transition-all cursor-pointer shadow-2xs shrink-0 whitespace-nowrap"
          >
            ເບິ່ງທັງໝົດ ({totalMatchingStatusCount})
          </button>
        </div>
      )}

      {/* ── ORDER TABLE ── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
        className=""
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
            <div className="w-8 h-8 border-2 border-slate-200 dark:border-slate-700 border-t-teal-500 rounded-full animate-spin" />
            <p className="text-sm font-medium">ກຳລັງໂຫຼດ...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-300 dark:text-slate-600">
            <DocumentTextIcon className="w-12 h-12" strokeWidth={1} />
            <p className="text-sm font-semibold text-slate-400">ບໍ່ພົບຂໍ້ມູນ</p>
          </div>
        ) : (
          <>
          {/* ── Mobile order cards (< md) — Windowed Virtual List ── */}
          <div ref={mobileListRef} className="flex flex-col gap-2 md:hidden">
            {mobileWindow.topSpacerPx > 0 && (
              <div style={{ height: mobileWindow.topSpacerPx }} aria-hidden="true" />
            )}
            {displayedOrders.slice(mobileWindow.startIndex, mobileWindow.endIndex).map((order, localIdx) => {
              const idx = mobileWindow.startIndex + localIdx;
              const activeItems = (order.items || []).filter((i) => i.status !== 'ຍົກເລີກອໍເດີ');
              const rowItemsSubtotal = activeItems.reduce((s, i) => s + i.price * i.qty, 0);
              const rowDiscount = parseOrderDiscount(order.notes);
              const rowDiscountAmount = computeDiscountAmount(rowItemsSubtotal, rowDiscount);
              const total_sales = Math.max(rowItemsSubtotal - rowDiscountAmount, 0);
              const rowDepositVal = Number(order.deposit || 0);
              const hasPartialDeposit = rowDepositVal > 0 && total_sales > 0 && rowDepositVal < total_sales;
              const remaining =
                order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit
                  ? 0
                  : Math.max(total_sales - rowDepositVal, 0);
              const rowDepositClaim = parseDepositClaim(order.notes);
              const normPhone = normalizeLaoPhone(order.phone);
              const normCustPhone = normalizeLaoPhone(order.customer_phone);
              const waUrl = getWhatsAppUrl(normPhone);
              const displayCustomerName = (order.customer_name || '').replace(/^[^:]*:\s*/, '');
              const isHighlighted = highlightedOrders[order.id];
              const isOrderSelected = selectedOrders.includes(order.id);
              const canEditThisOrder = canUserEditOrder(order, currentUser);
              const isStarred = (order.notes || '').includes('#STARRED#');
              const lowerName = (order.customer_name || '').toLowerCase();
              const isFb = lowerName.includes('ເຟສ') || lowerName.includes('fb') || lowerName.includes('facebook');
              const isTt = lowerName.includes('ຕຕ') || lowerName.includes('tiktok') || lowerName.includes('tt') || lowerName.includes('tk');
              const liveRowProfit = computeOrderNumbers(order).profit;

              const orderReceiver = order.ordered_by;
              const rowAgentMeta = parseOrderAgentMeta(order.notes);
              const itemOrderers = Array.from(
                new Set((order.items || []).map((i: any) => i._cost_by).filter(Boolean))
              );

              // Top-right primary status pill (single item or unified order status)
              const firstActiveIdx = (order.items || []).findIndex(
                (it) => it && it.status !== 'ຍົກເລີກອໍເດີ'
              );
              const safeStatusItemIdx = firstActiveIdx >= 0 ? firstActiveIdx : 0;
              const headerStatus =
                (order.items || []).length === 1
                  ? order.items[0]?.status || order.status || 'ຮັບອໍເດີແລ້ວ'
                  : order.status || order.items?.[safeStatusItemIdx]?.status || 'ຮັບອໍເດີແລ້ວ';

              const showArrivedTime = isOrderAllArrived(order);
              const arrivedTimeStr = (() => {
                if (!showArrivedTime) return '';
                const arrAt =
                  tsToDate(order.status_updated_at) ||
                  tsToDate(order.created_at) ||
                  (order.order_date ? tsToDate(order.order_date) : null) ||
                  new Date();
                const diffMs = Math.max(0, now - arrAt.getTime());
                const diffMins = Math.floor(diffMs / 60000);
                const diffHours = Math.floor(diffMs / 3600000);
                const diffDays = Math.floor(diffMs / 86400000);
                const remainHours = diffHours % 24;
                if (diffDays >= 1) return `${diffDays} ມື້${remainHours > 0 ? ` ${remainHours} ຊມ` : ''}`;
                if (diffHours >= 1) return `${diffHours} ຊົ່ວໂມງ`;
                return `${Math.max(1, diffMins)} ນາທີ`;
              })();

              // Distinct item statuses check: if multiple items have different statuses, render per-item quick actions inside items;
              // if single item or uniform status, show clean quick action in footer bottom bar.
              const distinctActiveStatuses = Array.from(
                new Set(activeItems.map((it) => it.status || order.status || 'ຮັບອໍເດີແລ້ວ'))
              );
              const hasSingleActionFlow = (order.items || []).length > 0 && distinctActiveStatuses.length <= 1 &&
                (!showPendingItemsOnly || activeItems.every(needsItemCost));
              const footerQuickPill = hasSingleActionFlow
                ? renderQuickItemActionPill(order, activeItems[0]?.status || order.status, safeStatusItemIdx)
                : null;
              const isPaidBadgeVisible =
                !footerQuickPill &&
                ((order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit) ||
                  order.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
                  order.status === 'ປິດບິນແລ້ວ');

              const cardFilmCls = getOrderCardFilmClass(headerStatus);
              const multiItemLayout = (order.items || []).length > 1;

              return (
                <div
                  key={`mob-${order.id}`}
                  onClick={(e) => toggleHighlight(order.id, e)}
                  className={`cv-order-card min-w-0 rounded-2xl px-2.5 py-1.5 border border-l-[3px] transition-colors cursor-pointer [overflow-wrap:anywhere] ${
                    isHighlighted
                      ? 'bg-slate-200/90 dark:bg-slate-700/85 border-slate-400 dark:border-slate-500 border-l-slate-500 shadow-sm'
                      : isOrderSelected
                      ? 'bg-teal-50/90 dark:bg-teal-950/35 border-teal-400 border-l-teal-500 ring-2 ring-teal-500/25 shadow-sm'
                      : `${cardFilmCls} bg-white! dark:bg-slate-900! border-y-slate-200! border-r-slate-200! dark:border-y-slate-800! dark:border-r-slate-800!`
                  }`}
                >
                  {/* Customer, status and contact details */}
                  <div className="pb-0.5">
                    <div className="flex items-center gap-1">
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        {/* Tactile Checkbox */}
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isOrderSelected}
                          aria-label={`ເລືອກອໍເດີ ${displayCustomerName || ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (isOrderSelected) {
                              setSelectedOrders((prev) => prev.filter((id) => id !== order.id));
                            } else {
                              setSelectedOrders((prev) => [...prev, order.id]);
                            }
                          }}
                          className="-ml-1.5 size-8 shrink-0 rounded-lg grid place-items-center cursor-pointer active:scale-90"
                        >
                          <span
                            className={`size-[18px] rounded-[6px] flex items-center justify-center border-[1.5px] transition-all ${
                              isOrderSelected
                                ? 'bg-gradient-to-br from-teal-500 to-emerald-500 border-teal-500 text-white shadow-xs'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isOrderSelected && <CheckIcon className="w-3 h-3 stroke-[3]" />}
                          </span>
                        </button>
                        {/* Tap to expand and copy */}
                        <div
                          onClick={(e) => handleCopyCustomerName(e, order.id, displayCustomerName)}
                          className="min-w-0 flex-1 py-1.5 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p
                              className={`text-[14px] font-bold text-slate-900 dark:text-white leading-[1.45] ${
                                expandedCustomerIds[order.id] ? 'break-words whitespace-normal' : 'truncate min-w-0'
                              }`}
                            >
                              {displayCustomerName || '—'}
                            </p>
                            {copiedNameId === order.id && (
                              <span className="text-[10px] text-teal-600 font-black shrink-0">✓</span>
                            )}
                            {showArrivedTime && !overdueSummary.byOrderId[order.id]?.isOverdue && (
                              <span
                                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-rose-600 dark:text-rose-300 shrink-0 whitespace-nowrap tabular-nums"
                                title={`ສິນຄ້າມາຮອດແລ້ວ ${arrivedTimeStr}`}
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                                <span>{arrivedTimeStr}</span>
                              </span>
                            )}
                            <AlertBadge
                              order={order}
                              now={now}
                              overdueEval={overdueSummary.byOrderId[order.id]}
                              arrivedNotifyTotalSteps={arrivedNotifyTemplates.length}
                              part="time"
                              onQuickCheck={() => triggerQuickOrderCheck(order, remaining)}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Top-Right Status + Star */}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <div onClick={(e) => e.stopPropagation()} className="max-w-[44vw] flex items-center [&>button]:min-h-8 [&>button]:px-2 [&>button]:py-1 [&>button]:gap-1 [&>button]:text-[11.5px] [&>button]:shadow-none [&>button]:border [&>button]:rounded-lg">
                          <StatusBadge
                            prominent
                            status={headerStatus}
                            onClick={() => {
                              if ((order.items || []).length === 1) {
                                setItemStatusModal({ orderId: order.id, itemIndex: 0 });
                              } else {
                                setStatusModal(order.id);
                              }
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          aria-pressed={isStarred}
                          aria-label={isStarred ? 'ເອົາດາວອອກ' : 'ຕິດດາວອໍເດີນີ້'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStar(order.id, order.notes || '');
                          }}
                          className={`size-8 rounded-lg grid place-items-center transition-colors cursor-pointer active:scale-90 shrink-0 ${
                            isStarred
                              ? 'text-amber-500'
                              : 'text-slate-400 hover:text-amber-500 dark:text-slate-500'
                          }`}
                        >
                          {isStarred ? (
                            <StarSolidIcon className="size-[18px]" />
                          ) : (
                            <StarOutlineIcon className="size-[18px]" strokeWidth={2} />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Order index, contact, date and optional staff / delivery information wrap independently. */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10.5px] font-extrabold text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 whitespace-nowrap">
                        {idx + 1}
                      </span>
                      {normPhone && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyPhone(e, normPhone, 'ເບີໂທ')}
                          className="inline-flex min-h-6 items-center gap-1 rounded-md text-[12px] font-bold text-emerald-700 dark:text-emerald-300 active:scale-95 cursor-pointer"
                        >
                          <span>{normPhone}</span>
                          {copiedPhone === normPhone && <span className="text-emerald-600 font-black">✓</span>}
                        </button>
                      )}
                      <span className="whitespace-nowrap">
                        {normPhone && <span className="mr-1.5 opacity-60">·</span>}
                        {formatDate(order.created_at)}
                      </span>
                      {normCustPhone && normCustPhone !== normPhone && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyPhone(e, normCustPhone, 'ເບີຂົນສົ່ງ')}
                          className="inline-flex min-h-7 items-center gap-1 rounded-md text-[12px] font-bold text-sky-700 dark:text-sky-300 active:scale-95 cursor-pointer"
                        >
                          <TruckIcon className="w-3 h-3 shrink-0" />
                          <span>{normCustPhone}</span>
                        </button>
                      )}
                      {rowAgentMeta && (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-violet-50 dark:bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                          🤝 {rowAgentMeta.agentName || rowAgentMeta.agentCode || 'ຕົວແທນ'}
                        </span>
                      )}
                      {orderReceiver && (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-md bg-sky-50 dark:bg-sky-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                          <UserIcon className="w-2.5 h-2.5 shrink-0" /> {orderReceiver}
                        </span>
                      )}
                      {itemOrderers.map((orderer) => (
                        <span
                          key={orderer}
                          className="inline-flex max-w-full items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                        >
                          <UserIcon className="w-2.5 h-2.5 shrink-0" /> {orderer}
                        </span>
                      ))}
                      <AlertBadge
                        order={order}
                        now={now}
                        overdueEval={overdueSummary.byOrderId[order.id]}
                        arrivedNotifyTotalSteps={arrivedNotifyTemplates.length}
                        align="right"
                        part="notify"
                        onQuickCheck={() => triggerQuickOrderCheck(order, remaining)}
                      />
                    </div>
                  </div>

                  {/* Keep product details flexible and align the amounts on the right. */}
                  <div className="grid grid-cols-[minmax(0,1fr)_clamp(100px,32%,155px)] items-start gap-x-2 gap-y-1 border-y border-slate-100 py-1 dark:border-slate-800">
                    {/* Items Column */}
                    <div className={`min-w-0 space-y-2 ${multiItemLayout ? 'col-span-full' : ''}`}>
                      {(order.items || []).length === 0 ? (
                        <div className="flex flex-col gap-1 p-1.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/25 border border-dashed border-indigo-200 dark:border-indigo-800/60">
                          <span className="text-[11px] font-bold text-indigo-800 dark:text-indigo-300">
                            ⏳ ລໍຖ້າລູກຄ້າເພີ່ມລາຍການສິນຄ້າ
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyOrderItemsLink(order.id);
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 text-white text-[11px] font-bold shadow-xs active:scale-95 cursor-pointer"
                          >
                            <LinkIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>ຄັດລອກລິ້ງໃຫ້ລູກຄ້າ</span>
                          </button>
                        </div>
                      ) : (
                        (order.items || []).map((item, i) => {
                          if (showPendingItemsOnly && !needsItemCost(item)) return null;
                          const imgUrl = getItemImageUrl(item, order.image_url, (order.items || []).length === 1);
                          return (
                            <div key={i} className="flex items-start gap-2 min-w-0">
                              {imgUrl ? (
                                <ResilientImage
                                  src={imgUrl}
                                  alt={item.name || ''}
                                  loading={idx < 4 && i === 0 ? 'eager' : 'lazy'}
                                  fetchPriority={idx < 2 && i === 0 ? 'high' : undefined}
                                  decoding="async"
                                  iconClassName="w-5 h-5"
                                  className="size-11 rounded-[10px] object-cover cursor-pointer shrink-0 bg-white dark:bg-slate-800 shadow-2xs border border-slate-100 dark:border-slate-800"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const images: GalleryImage[] = [];
                                    let clickedIndex = 0;
                                    let imgCount = 0;
                                    order.items.forEach((it) => {
                                      if (showPendingItemsOnly && !needsItemCost(it)) return;
                                      const itImg = getItemImageUrl(it, order.image_url, order.items.length === 1);
                                      if (itImg) {
                                        images.push({ url: itImg, title: it.name, subtitle: `ຈຳນວນ: ${it.qty}` });
                                        if (itImg === imgUrl) clickedIndex = imgCount;
                                        imgCount++;
                                      }
                                    });
                                    setGalleryImages(images);
                                    setGalleryIndex(clickedIndex);
                                  }}
                                  title="ຄລິກເພື່ອເບິ່ງຮູບເຕັມ"
                                />
                              ) : (
                                <div className="size-11 shrink-0 flex items-center justify-center bg-slate-100/80 dark:bg-slate-800 rounded-[10px] border border-dashed border-slate-200 dark:border-slate-700">
                                  <ShoppingBagIcon className="size-5 text-slate-400" />
                                </div>
                              )}

                              <div className="flex-1 min-w-0 flex flex-wrap items-center content-center gap-x-1.5 gap-y-0.5 min-h-11">
                                <div className="flex w-full items-start gap-1 min-w-0">
                                  <p
                                    className={`text-[13px] leading-[1.5] font-semibold line-clamp-2 min-w-0 ${
                                      item.name ? 'text-slate-800 dark:text-slate-100' : 'text-amber-600 italic'
                                    }`}
                                  >
                                    <span>{item.name || `ສິນຄ້າ #${i + 1}`}</span>
                                  </p>
                                  <span className="shrink-0 rounded bg-teal-50 px-1 text-[11px] font-bold leading-[19px] text-teal-800 dark:bg-teal-500/15 dark:text-teal-300 tabular-nums">
                                    x{item.qty}
                                  </span>
                                </div>

                                {multiItemLayout && (
                                  <div className="flex flex-wrap items-center gap-1 [&>button]:max-w-full [&>button]:min-h-7 [&>button]:px-1.5 [&>button]:gap-1 [&>button]:text-[11px] [&>button]:whitespace-normal" onClick={(e) => e.stopPropagation()}>
                                    <StatusBadge
                                      status={item.status || 'ຮັບອໍເດີແລ້ວ'}
                                      onClick={() => setItemStatusModal({ orderId: order.id, itemIndex: i })}
                                    />
                                    {!hasSingleActionFlow && renderQuickItemActionPill(order, item.status, i)}
                                  </div>
                                )}

                                {!hideCosts && (
                                  <div className="flex min-w-0 items-center [&>div]:min-w-0 [&>div]:items-start [&_button]:min-h-6 [&_button]:px-1.5 [&_button]:text-[11.5px] [&_button]:rounded-md [&_button]:shadow-none [&_button>span]:whitespace-normal [&_button>span]:overflow-visible">
                                    <InlineCostInput
                                      orderId={order.id}
                                      itemIndex={i}
                                      value={item.cost || 0}
                                      recordedBy={item._cost_by}
                                      recordedAt={item._cost_updated_at}
                                      onSaveItem={saveItemCost}
                                      compact
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                      {((order.shipping_fee || 0) > 0 || (order.total_expenses || 0) > 0) && (
                        <div className="flex flex-wrap gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-0.5">
                          {(order.shipping_fee || 0) > 0 && <span>+{fmtNum(order.shipping_fee || 0)} ₭ ຂົນສົ່ງ</span>}
                          {(order.total_expenses || 0) > 0 && (
                            <span className="text-amber-700 dark:text-amber-300">+{fmtNum(order.total_expenses || 0)} ₭ ລາຍຈ່າຍ</span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Multiple products use the full width for per-item actions, then a totals row. */}
                    <div className={`min-w-0 flex tabular-nums text-right ${multiItemLayout
                      ? 'col-span-full flex-wrap items-center justify-end gap-x-3 gap-y-1 border-t border-slate-100 dark:border-slate-800 pt-1'
                      : 'flex-col items-end gap-0.5'
                    }`}>
                      <div className={`min-w-0 [&>div]:items-end [&_button]:min-h-7 [&_button]:text-right [&_p]:text-[16px] [&_p]:font-bold [&_p]:text-right [&_p>span]:text-[12px] ${multiItemLayout ? 'mr-auto' : 'w-full'}`}>
                        <InlineTotalSalesCell
                          order={order}
                          totalSales={total_sales}
                          onSaveSinglePrice={saveSingleItemPrice}
                          onOpenMultiPriceModal={setPriceModalOrder}
                          canEditPrice={canEditThisOrder}
                        />
                      </div>

                      {searchMode === 'amount' && amountMatchMap.has(order.id) && (() => {
                        const am = amountMatchMap.get(order.id)!;
                        return (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300/70 text-[9.5px] font-extrabold font-mono tabular-nums max-w-full truncate">
                            ✓ {fmtNum(am.matchedAmount)} ₭
                          </span>
                        );
                      })()}

                      {!hideCosts && (
                        <div className="flex flex-wrap items-center justify-end gap-x-1 text-[11.5px] leading-snug font-semibold">
                          <span
                            className={
                              liveRowProfit >= 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }
                          >
                            ກຳໄລ <strong className="inline-block">{fmtNum(liveRowProfit)} ₭</strong>
                          </span>
                        </div>
                      )}

                      {rowDiscountAmount > 0 && (
                        <div className="flex flex-wrap justify-end gap-x-1 text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                          <span className="truncate">{rowDiscount?.type === 'percent' ? `-${rowDiscount.value}%` : 'ຫຼຸດ'}</span>
                          <span className="font-mono tabular-nums">-{fmtNum(rowDiscountAmount)}</span>
                        </div>
                      )}
                    </div>

                    {(order.deposit || 0) > 0 && (
                      <div className="col-span-full grid grid-cols-2 rounded-lg bg-slate-50 py-1 text-[11.5px] leading-[1.45] font-medium tabular-nums dark:bg-slate-800/80">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-1 px-2 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700">
                          <span>ມັດຈຳ</span>
                          <strong className="text-amber-800 dark:text-amber-300">{fmtNum(order.deposit)} ₭</strong>
                        </div>
                        {remaining > 0 ? (
                          <div className="flex flex-wrap items-baseline justify-between gap-x-1 px-2 text-slate-600 dark:text-slate-300">
                            <span>ເຫຼືອ</span>
                            <strong className="text-rose-700 dark:text-rose-300">{fmtNum(remaining)} ₭</strong>
                          </div>
                        ) : (
                          <div className="self-center text-center text-emerald-700 dark:text-emerald-300 font-bold">
                            ຈ່າຍຄົບແລ້ວ
                          </div>
                        )}
                      </div>
                    )}

                    {rowDepositClaim && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="col-span-full w-full p-2 rounded-lg bg-orange-50/95 dark:bg-orange-950/40 border border-orange-300/90 dark:border-orange-500/45 flex flex-col gap-1 text-left"
                      >
                        <div className="flex items-center justify-between gap-1 text-xs font-black text-orange-800 dark:text-orange-200">
                          <span className="font-mono tabular-nums truncate">⏳ {fmtNum(rowDepositClaim.amount)} ₭</span>
                          {rowDepositClaim.slipUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setGalleryImages([
                                  {
                                    url: rowDepositClaim.slipUrl!,
                                    title: `ສະລິບມັດຈຳ • ${displayCustomerName}`,
                                    subtitle: `${fmtNum(rowDepositClaim.amount)} ₭`,
                                  },
                                ]);
                                setGalleryIndex(0);
                              }}
                              className="shrink-0 px-1.5 py-0.5 rounded bg-white border border-orange-300 text-orange-700 min-h-8 text-xs font-extrabold cursor-pointer"
                            >
                              ສະລິບ
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleApproveDepositClaim(order, rowDepositClaim, total_sales)}
                            className="flex-1 py-1 px-1.5 rounded-md bg-emerald-600 text-white min-h-8 text-xs font-extrabold cursor-pointer active:scale-95 text-center"
                          >
                            ✓ ຢືນຢັນ
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRejectDepositClaim(order)}
                            className="py-1 px-1.5 rounded-md bg-white text-rose-600 border border-rose-200 min-h-8 min-w-9 text-xs font-bold cursor-pointer active:scale-95"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Utilities and next action */}
                  <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-1 pt-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {isFb && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyName(e, order.id, displayCustomerName)}
                          className="size-[34px] rounded-[10px] bg-[#1877F2] text-white flex items-center justify-center active:scale-95 cursor-pointer"
                          title="ຄັດລອກຊື່ (Facebook)"
                        >
                          {copiedNameId === order.id ? (
                            <CheckIcon className="w-4 h-4" />
                          ) : (
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" fill="currentColor" className="w-3.5 h-3.5">
                              <path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z" />
                            </svg>
                          )}
                        </button>
                      )}
                      {isTt && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyName(e, order.id, displayCustomerName)}
                          className="size-[34px] rounded-[10px] bg-black text-white flex items-center justify-center active:scale-95 cursor-pointer"
                          title="ຄັດລອກຊື່ (TikTok)"
                        >
                          {copiedNameId === order.id ? (
                            <CheckIcon className="w-4 h-4" />
                          ) : (
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-3.5 h-3.5">
                              <path d="M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z" />
                            </svg>
                          )}
                        </button>
                      )}
                      {order.phone && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="size-[34px] rounded-[10px] bg-emerald-50 dark:bg-emerald-500/15 text-[#128C7E] dark:text-[#25D366] border border-emerald-200/80 dark:border-emerald-500/30 flex items-center justify-center active:scale-95"
                          title="WhatsApp"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-4 h-4">
                            <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6z" />
                          </svg>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShippingModal(order);
                        }}
                        className="size-[34px] rounded-[10px] bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center active:scale-95 cursor-pointer"
                        title="ຂໍ້ມູນຂົນສົ່ງ"
                      >
                        <TruckIcon className="w-4 h-4" />
                      </button>
                      {canEditThisOrder && canSplitOrder(order) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSplitModalOrderId(order.id);
                          }}
                          className="size-[34px] rounded-[10px] bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 text-indigo-600 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-500/30 flex items-center justify-center active:scale-95 cursor-pointer"
                          title="ແຍກອໍເດີ (Split)"
                        >
                          <ScissorsIcon className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActionMenuOpenId(actionMenuOpenId === order.id ? null : order.id);
                        }}
                        className="size-[34px] rounded-[10px] bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-slate-500 hover:text-indigo-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center active:scale-95 cursor-pointer"
                        title="ຈັດການ (ເມນູ)"
                      >
                        <EllipsisHorizontalIcon className="w-4.5 h-4.5" strokeWidth={2.5} />
                      </button>
                    </div>

                    {/* Right Primary Actions (Thumb Zone: Quick Status, Paid) */}
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-1 min-w-0 empty:hidden">
                      {footerQuickPill}

                      {headerStatus === CANCELLED_ORDER_STATUS &&
                        (hasCancelKeepCostTag(order.notes) || hasCancelKeepDepositTag(order.notes)) && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-300/80 dark:border-amber-500/35 text-[10.5px] font-extrabold">
                            <span>📊</span>
                            <span>
                              ເກັບ
                              {hasCancelKeepCostTag(order.notes) ? 'ຕົ້ນທຶນ' : ''}
                              {hasCancelKeepCostTag(order.notes) && hasCancelKeepDepositTag(order.notes) ? ' & ' : ''}
                              {hasCancelKeepDepositTag(order.notes) ? 'ມັດຈຳ' : ''}
                            </span>
                          </span>
                        )}

                      {isPaidBadgeVisible && (
                        <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 text-[11.5px] font-extrabold">
                          <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                            <CheckIcon className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                          <span>ຊຳລະເງິນແລ້ວ</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {mobileWindow.bottomSpacerPx > 0 && (
              <div style={{ height: mobileWindow.bottomSpacerPx }} aria-hidden="true" />
            )}
          </div>

          {/* ── DESKTOP TABLE LAYOUT (>= md) — Windowed Virtual Table ── */}
          <div ref={desktopTableRef} className="hidden md:block w-full overflow-x-auto">
            <table className="w-full table-fixed text-left border-separate border-spacing-y-1.5">
              <thead>
                <tr>
                  <th className="w-[27%] lg:w-[23%] xl:w-[21%] px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                    ລູກຄ້າ / ຂົນສົ່ງ
                  </th>
                  <th className="px-3 py-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                    {hideCosts ? 'ລາຍການສິນຄ້າ' : 'ລາຍການສິນຄ້າ / ຕົ້ນທຶນ'}
                  </th>
                  <th className="w-[25%] lg:w-[22%] xl:w-[20%] px-3 py-1.5 text-xs font-bold text-center text-slate-500 dark:text-slate-400">
                    {hideCosts ? 'ຍອດຂາຍ ₭' : 'ຍອດຂາຍ / ກຳໄລ ₭'}
                  </th>
                </tr>
              </thead>
              <tbody className="[&_tr>td]:bg-white dark:[&_tr>td]:bg-slate-900 [&_tr>td]:border-y [&_tr>td]:border-slate-200/80 dark:[&_tr>td]:border-slate-800/80 [&_tr>td:first-child]:border-l [&_tr>td:first-child]:rounded-l-2xl [&_tr>td:last-child]:border-r [&_tr>td:last-child]:rounded-r-2xl">
                {desktopWindow.topSpacerPx > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={3}
                      style={{ height: desktopWindow.topSpacerPx, padding: 0, border: 'none', background: 'transparent' }}
                    />
                  </tr>
                )}
                {displayedOrders.slice(desktopWindow.startIndex, desktopWindow.endIndex).map((order, localIdx) => {
                  const idx = desktopWindow.startIndex + localIdx;
                  const rowItemsSubtotal = (order.items || [])
                    .filter((i) => i.status !== 'ຍົກເລີກອໍເດີ')
                    .reduce((s, i) => s + i.price * i.qty, 0);
                  const rowDiscount = parseOrderDiscount(order.notes);
                  const rowDiscountAmount = computeDiscountAmount(rowItemsSubtotal, rowDiscount);
                  const total_sales = Math.max(rowItemsSubtotal - rowDiscountAmount, 0);
                  const isUpdating = updatingId === order.id;
                  const rowDepositVal = Number(order.deposit || 0);
                  const hasPartialDeposit = rowDepositVal > 0 && total_sales > 0 && rowDepositVal < total_sales;
                  const remaining = (order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit) ? 0 : Math.max(total_sales - rowDepositVal, 0);
                  const rowDepositClaim = parseDepositClaim(order.notes);
                  const normPhone  = normalizeLaoPhone(order.phone);
                  const normCustPhone = normalizeLaoPhone(order.customer_phone);
                  const waUrl = getWhatsAppUrl(normPhone);

                  const displayCustomerName = (order.customer_name || '').replace(/^[^:]*:\s*/, '');

                  const rowSenderPhone =
                    formatPhoneWithZero(
                      resolveSenderPhoneForTransport(order.transport, transportPhones, shopPhone)
                    ) || shopPhone;
                  const cleanAddrPart = (v?: string | null) => {
                    const s = String(v || '').trim();
                    return !s || s === '-' || s === 'N/A' || s === 'null' || s === 'undefined' ? '' : s;
                  };
                  const addrParts = [
                    cleanAddrPart(order.village) ? `ບ.${cleanAddrPart(order.village)}` : '',
                    cleanAddrPart(order.district) ? `ມ.${cleanAddrPart(order.district)}` : '',
                    cleanAddrPart(order.province) ? `ແຂ.${cleanAddrPart(order.province)}` : '',
                  ].filter(Boolean);
                  const shippingCopyText = [
                    `🏪 ${shopName}`, `📞 ${rowSenderPhone}`,
                    '━━━━━━━━━━━',
                    `👤 ຜູ້ຮັບ: ${displayCustomerName}`,
                    normPhone ? `📱 ເບີ: ${normPhone}` : '',
                    addrParts.length > 0 ? `🏠 ${addrParts.join(' ')}` : '',
                    cleanAddrPart(order.transport) ? `🚚 ${cleanAddrPart(order.transport)}` : '',
                    '━━━━━━━━━━━',
                    `💰 COD: ${fmtNum(remaining)} ₭`,
                  ].filter(Boolean).join('\n');

                  const isHighlighted = highlightedOrders[order.id];
                  const highlightClass = isHighlighted ? '[&>td]:!bg-slate-200/80 dark:[&>td]:!bg-slate-700/80 [&>td]:!border-slate-300 dark:[&>td]:!border-slate-600/80' : themeConfig.row;
                  const canEditThisOrder = canUserEditOrder(order, currentUser);

                  const lowerName = (order.customer_name || '').toLowerCase();
                  const isFb = lowerName.includes('ເຟສ') || lowerName.includes('fb') || lowerName.includes('facebook');
                  const isTt = lowerName.includes('ຕຕ') || lowerName.includes('tiktok') || lowerName.includes('tt') || lowerName.includes('tk');

                  return (
                    <motion.tr
                      key={order.id}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      onClick={(e) => toggleHighlight(order.id, e)}
                      className={`${highlightClass} transition-colors group cursor-pointer hover:drop-shadow-sm`}
                    >
                      {/* Customer & Phone & Shipping & Date */}
                      <td className="px-2.5 py-2 align-top whitespace-normal border-r border-slate-100 dark:border-slate-800 overflow-hidden">
                        <div className="flex flex-col gap-1 min-w-0">
                          {/* 1. Header: Modern Tactile Checkbox + Name (Click to see full name & copy) */}
                          <div className="flex items-center gap-1.5 lg:gap-2 min-w-0">
                            {(() => {
                              const isOrderSelected = selectedOrders.includes(order.id);
                              return (
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={isOrderSelected}
                                  aria-label={`ເລືອກອໍເດີ ${displayCustomerName || ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isOrderSelected) {
                                      setSelectedOrders(prev => prev.filter(id => id !== order.id));
                                    } else {
                                      setSelectedOrders(prev => [...prev, order.id]);
                                    }
                                  }}
                                  className="group/chk -ml-1 -my-1 p-1 sm:p-1.5 rounded-xl flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50"
                                  title={isOrderSelected ? 'ຍົກເລີກການເລືອກ' : 'ເລືອກອໍເດີນີ້'}
                                >
                                  <span
                                    className={`w-[18px] h-[18px] sm:w-5 sm:h-5 rounded-[6px] sm:rounded-[7px] flex items-center justify-center border-[1.5px] transition-all duration-150 ${
                                      isOrderSelected
                                        ? 'bg-gradient-to-br from-teal-500 to-emerald-500 border-teal-500 text-white shadow-xs shadow-teal-500/30 ring-2 ring-teal-500/20'
                                        : 'bg-slate-50/95 dark:bg-slate-800/80 border-slate-300/90 dark:border-slate-600 group-hover/chk:border-teal-400 group-hover/chk:bg-teal-50/60 dark:group-hover/chk:bg-teal-500/10 shadow-2xs'
                                    }`}
                                  >
                                    {isOrderSelected && (
                                      <CheckIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[3]" />
                                    )}
                                  </span>
                                </button>
                              );
                            })()}
                            <div
                              onClick={(e) => handleCopyCustomerName(e, order.id, displayCustomerName)}
                              className="flex items-center gap-1 cursor-pointer flex-1 min-w-0 group/name select-none"
                              title="ກົດເພື່ອເບິ່ງຊື່ເຕັມ ແລະ ຄັດລອກ"
                            >
                              <p className={`text-sm lg:text-[15px] font-bold text-slate-800 dark:text-slate-100 leading-tight group-hover/name:text-teal-600 dark:group-hover/name:text-teal-400 transition-colors ${
                                expandedCustomerIds[order.id] ? 'break-words whitespace-normal' : 'truncate'
                              }`}>
                                {displayCustomerName || '—'}
                              </p>
                              {copiedNameId === order.id && (
                                <span className="text-[8.5px] lg:text-xs text-teal-600 dark:text-teal-400 font-black shrink-0 animate-pulse">✓</span>
                              )}
                            </div>
                          </div>
                          
                          {/* 2. Full Phone Number (Click to copy) */}
                          <div className="flex flex-wrap gap-1 min-w-0 empty:hidden">
                            {normPhone && (
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(e, normPhone, 'ເບີ WhatsApp')}
                                className="inline-flex items-center gap-1 lg:gap-1.5 text-[10px] sm:text-xs lg:text-[13px] text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-50/90 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 px-1.5 py-0.5 lg:px-2 lg:py-1 rounded-md lg:rounded-lg border border-emerald-200/70 dark:border-emerald-500/30 w-fit max-w-full min-w-0 overflow-hidden font-mono tabular-nums tracking-tight shadow-2xs active:scale-95 transition-all text-left group/phone cursor-pointer select-none"
                                title="ກົດເພື່ອຄັດລອກເບີ WhatsApp"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-2.5 h-2.5 sm:w-3 sm:h-3 lg:w-3.5 lg:h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0">
                                  <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
                                </svg>
                                <span className="truncate min-w-0 font-bold tracking-tight">{normPhone}</span>
                                {copiedPhone === normPhone && (
                                  <span className="text-[8.5px] lg:text-xs text-emerald-600 dark:text-emerald-400 font-black shrink-0 animate-pulse">✓</span>
                                )}
                              </button>
                            )}
                            {normCustPhone && normCustPhone !== normPhone && (
                              <button
                                type="button"
                                onClick={(e) => handleCopyPhone(e, normCustPhone, 'ເບີຂົນສົ່ງ')}
                                className="inline-flex items-center gap-1 lg:gap-1.5 text-[9.5px] sm:text-xs lg:text-[13px] text-sky-700 dark:text-sky-300 font-bold bg-sky-50/90 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 px-1.5 py-0.5 lg:px-2 lg:py-1 rounded-md lg:rounded-lg border border-sky-200/70 dark:border-sky-500/30 w-fit max-w-full min-w-0 overflow-hidden font-mono tabular-nums tracking-tight shadow-2xs active:scale-95 transition-all text-left group/custphone cursor-pointer select-none"
                                title="ກົດເພື່ອຄັດລອກເບີຂົນສົ່ງ"
                              >
                                <TruckIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 lg:w-3.5 lg:h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                <span className="truncate min-w-0 font-bold tracking-tight">{normCustPhone}</span>
                                {copiedPhone === normCustPhone && (
                                  <span className="text-[8.5px] lg:text-xs text-sky-600 dark:text-sky-400 font-black shrink-0 animate-pulse">✓</span>
                                )}
                              </button>
                            )}
                          </div>
                          
                          {/* 3. Action Buttons Row (Unified & compact in one row) */}
                          <div className="flex flex-wrap items-center gap-1">
                            {isFb && (
                              <button
                                onClick={(e) => handleCopyName(e, order.id, displayCustomerName)}
                                className="shrink-0 w-[22px] h-[22px] sm:w-7 sm:h-7 lg:w-8 lg:h-8 flex items-center justify-center rounded-[7px] lg:rounded-xl bg-[#1877F2] text-white shadow-2xs hover:opacity-85 active:scale-95 transition-all"
                                title={copiedNameId === order.id ? "ຄັດລອກແລ້ວ" : "ຄັດລອກຊື່ (Facebook)"}
                              >
                                {copiedNameId === order.id ? (
                                  <CheckIcon className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4" />
                                ) : (
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" fill="currentColor" className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4">
                                    <path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z"/>
                                  </svg>
                                )}
                              </button>
                            )}
                            {isTt && (
                              <button
                                onClick={(e) => handleCopyName(e, order.id, displayCustomerName)}
                                className="shrink-0 w-[22px] h-[22px] sm:w-7 sm:h-7 lg:w-8 lg:h-8 flex items-center justify-center rounded-[7px] lg:rounded-xl bg-black text-white shadow-2xs hover:opacity-85 active:scale-95 transition-all"
                                title={copiedNameId === order.id ? "ຄັດລອກແລ້ວ" : "ຄັດລອກຊື່ (TikTok)"}
                              >
                                {copiedNameId === order.id ? (
                                  <CheckIcon className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4" />
                                ) : (
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4">
                                    <path d="M448,209.91a210.06,210.06,0,0,1-122.77-39.25V349.38A162.55,162.55,0,1,1,185,188.31V278.2a74.62,74.62,0,1,0,52.23,71.18V0l88,0a121.18,121.18,0,0,0,1.86,22.17h0A122.18,122.18,0,0,0,381,102.39a121.43,121.43,0,0,0,67,20.14Z"/>
                                  </svg>
                                )}
                              </button>
                            )}
                            {order.phone && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0 w-[22px] h-[22px] sm:w-7 sm:h-7 lg:w-8 lg:h-8 flex items-center justify-center rounded-[7px] lg:rounded-xl bg-[#25D366] text-white hover:bg-[#20bd5a] shadow-2xs active:scale-95 transition-all"
                                title="WhatsApp"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512" fill="currentColor" className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4">
                                  <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
                                </svg>
                              </a>
                            )}
                            
                            
                            <button
                              onClick={(e) => { e.stopPropagation(); setShippingModal(order); }}
                              className="shrink-0 flex items-center justify-center w-[22px] h-[22px] sm:w-7 sm:h-7 lg:w-8 lg:h-8 rounded-[7px] lg:rounded-xl bg-slate-100/90 hover:bg-slate-200/90 dark:bg-white/10 dark:hover:bg-white/15 transition-all text-slate-700 dark:text-slate-200 font-bold border border-slate-200/70 dark:border-white/10 shadow-2xs active:scale-95"
                              title="ຂໍ້ມູນຂົນສົ່ງ"
                            >
                              <TruckIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 lg:w-4 lg:h-4 text-slate-600 dark:text-slate-300" />
                            </button>

                            <div className="relative text-left shrink-0">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActionMenuOpenId(actionMenuOpenId === order.id ? null : order.id);
                                }}
                                className="w-[22px] h-[22px] sm:w-7 sm:h-7 lg:w-8 lg:h-8 flex items-center justify-center rounded-[7px] lg:rounded-xl bg-slate-100/90 dark:bg-white/10 hover:bg-indigo-100/90 dark:hover:bg-indigo-500/20 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-all active:scale-95 border border-slate-200/70 dark:border-white/10 shadow-2xs"
                                title="ຈັດການ (ເມນູ)"
                              >
                                <EllipsisHorizontalIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-4.5 lg:h-4.5" strokeWidth={2.5} />
                              </button>
                            </div>
                          </div>

                          {/* 4. Footer: Order # & Date & Staff Badges & Alerts */}
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium">
                              <span className="font-black text-[9px] sm:text-[10px] lg:text-xs text-slate-600 dark:text-slate-300 px-1.5 py-0.5 lg:px-2 lg:py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 tabular-nums shadow-2xs shrink-0">
                                {idx + 1}
                              </span>
                              <span className="tabular-nums font-semibold text-slate-500 dark:text-slate-400 truncate">
                                {formatDate(order.created_at)}
                              </span>
                            </div>
                            {(() => {
                              const orderReceiver = order.ordered_by;
                              const rowAgentMeta = parseOrderAgentMeta(order.notes);
                              const itemOrderers = Array.from(new Set(
                                (order.items || []).map((i: any) => i._cost_by).filter(Boolean)
                              ));
                              return (
                                <>
                                  {rowAgentMeta && (
                                    <span className="inline-flex items-center gap-0.5 lg:gap-1 text-[8.5px] lg:text-[11px] font-bold px-1.5 py-0.2 lg:px-2 lg:py-0.5 rounded-full bg-violet-50 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 w-fit max-w-full truncate border border-violet-200/70 dark:border-violet-500/30" title="ອໍເດີຈາກຕົວແທນຈຳໜ່າຍ">
                                      <span>🤝</span> <span className="truncate">{rowAgentMeta.agentName || rowAgentMeta.agentCode || 'ຕົວແທນ'}</span>
                                    </span>
                                  )}
                                  {orderReceiver && (
                                    <span className="inline-flex items-center gap-0.5 lg:gap-1 text-[8.5px] lg:text-[11px] font-bold px-1.5 py-0.2 lg:px-2 lg:py-0.5 rounded-full bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 w-fit max-w-full truncate border border-sky-200/60 dark:border-sky-500/30" title="ຜູ້ຮັບອໍເດີ">
                                      <UserIcon className="w-2 h-2 lg:w-3 lg:h-3 shrink-0" /> <span className="truncate">{orderReceiver}</span>
                                    </span>
                                  )}
                                  {itemOrderers.map(orderer => (
                                    <span key={orderer} className="inline-flex items-center gap-0.5 lg:gap-1 text-[8.5px] lg:text-[11px] font-bold px-1.5 py-0.2 lg:px-2 lg:py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 w-fit max-w-full truncate border border-amber-200/60 dark:border-amber-500/30" title="ຜູ້ສັ່ງເຄື່ອງ">
                                      <UserIcon className="w-2 h-2 lg:w-3 lg:h-3 shrink-0" /> <span className="truncate">{orderer}</span>
                                    </span>
                                  ))}
                                </>
                              );
                            })()}
                            <div className="mt-0.5">
                              <AlertBadge
                                order={order}
                                now={now}
                                overdueEval={overdueSummary.byOrderId[order.id]}
                                arrivedNotifyTotalSteps={arrivedNotifyTemplates.length}
                                onQuickCheck={() => triggerQuickOrderCheck(order, remaining)}
                              />
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Items & Cost Merged */}
                      <td className="px-3 py-2 align-top whitespace-normal overflow-hidden">
                        <div className="flex flex-col gap-2.5 min-w-0 max-w-full">
                          {(order.items || []).length === 0 ? (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 sm:p-3 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/25 border border-dashed border-indigo-200 dark:border-indigo-800/60">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-sm shrink-0">⏳</span>
                                <span className="text-[11px] sm:text-xs font-bold text-indigo-800 dark:text-indigo-300 leading-snug">
                                  ລໍຖ້າລູກຄ້າເພີ່ມລາຍການສິນຄ້າ
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyOrderItemsLink(order.id);
                                }}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] sm:text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer shrink-0"
                              >
                                <LinkIcon className="w-3.5 h-3.5 shrink-0" />
                                <span>ຄັດລອກລິ້ງໃຫ້ລູກຄ້າ</span>
                              </button>
                            </div>
                          ) : (
                            (order.items || []).map((item, i) => {
                              if (showPendingItemsOnly && !needsItemCost(item)) return null;
                              const imgUrl = getItemImageUrl(item, order.image_url, (order.items || []).length === 1);
                              return (
                                <div key={i} className="flex flex-wrap items-center gap-2 w-full min-w-0">
                                  {/* Item Details (Left) */}
                                  <div className="flex items-start gap-2.5 flex-[1_1_200px] min-w-0 max-w-full">
                                    {imgUrl ? (
                                      <ResilientImage
                                        src={imgUrl}
                                        alt={item.name || ''}
                                        loading={idx < 4 && i === 0 ? 'eager' : 'lazy'}
                                        decoding="async"
                                        iconClassName="w-5 h-5 sm:w-6 sm:h-6"
                                        className="size-14 lg:size-16 rounded-xl object-cover cursor-pointer hover:ring-2 hover:ring-teal-500 transition-all shrink-0 bg-white dark:bg-slate-800 shadow-xs border border-slate-100 dark:border-slate-800"
                                        onClick={(e) => { e.stopPropagation();
                                          const images: GalleryImage[] = [];
                                          let clickedIndex = 0;
                                          let imgCount = 0;
                                          order.items.forEach((it) => {
                                            if (showPendingItemsOnly && !needsItemCost(it)) return;
                                            const itImg = getItemImageUrl(it, order.image_url, order.items.length === 1);
                                            if (itImg) {
                                              images.push({ url: itImg, title: it.name, subtitle: `ຈຳນວນ: ${it.qty}` });
                                              if (itImg === imgUrl) {
                                                clickedIndex = imgCount;
                                              }
                                              imgCount++;
                                            }
                                          });
                                          setGalleryImages(images);
                                          setGalleryIndex(clickedIndex);
                                        }}
                                        title="ຄລິກເພື່ອເບິ່ງຮູບເຕັມ"
                                      />
                                    ) : (
                                      <div className="size-14 lg:size-16 shrink-0 flex items-center justify-center bg-slate-100/70 dark:bg-slate-800 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                                        <span className="w-2 h-2 lg:w-2.5 lg:h-2.5 rounded-full bg-slate-300 dark:bg-slate-600"></span>
                                      </div>
                                    )}
                                    
                                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                                      <div className="flex items-start gap-1.5 flex-wrap min-w-0">
                                        <span className={`text-sm leading-snug font-bold whitespace-normal break-words line-clamp-2 ${item.name ? 'text-slate-800 dark:text-slate-100' : 'text-amber-600 dark:text-amber-400 italic'}`} title={item.name}>
                                          {item.name || `ສິນຄ້າ #${i + 1} (ຍັງບໍ່ມີຊື່)`}
                                        </span>
                                        {item.added_by === 'customer' && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-500/30 text-[9px] sm:text-[10px] font-bold shrink-0">
                                            👤 ລູກຄ້າເພີ່ມ
                                          </span>
                                        )}
                                      </div>

                                      {item.description && (
                                        <p className="text-[10px] sm:text-xs text-slate-500 dark:text-slate-400 leading-snug whitespace-normal break-words line-clamp-2">
                                          {item.description}
                                        </p>
                                      )}

                                      {/* Qty on mobile (Status & Cost sit cleanly in full-width row below image) */}
                                      <span className="sm:hidden text-[10.5px] font-black text-teal-600 dark:text-teal-400">x{item.qty}</span>
                                      
                                      {/* Qty + Status inline on tablet/desktop */}
                                      <div className="hidden sm:flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
                                        <span className="text-xs lg:text-sm font-black text-teal-600 dark:text-teal-400 lg:bg-teal-50 lg:dark:bg-teal-500/10 lg:px-2 lg:py-0.5 lg:rounded-lg shrink-0">x{item.qty}</span>
                                        <div className="min-w-0 max-w-full">
                                          <StatusBadge 
                                            status={item.status || 'ຮັບອໍເດີແລ້ວ'} 
                                            onClick={() => setItemStatusModal({ orderId: order.id, itemIndex: i })} 
                                          />
                                        </div>
                                        {((item.status || order.status) === 'ສັ່ງເຄື່ອງແລ້ວ' ||
                                          (item.status || order.status) === 'ສັ່ງແລ້ວ' ||
                                          (item.status || order.status) === 'ສັ່ງຂອງແລ້ວ') && (
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.94 }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              quickMarkItemArrived(order.id, i);
                                            }}
                                            title="ກົດເພື່ອປ່ຽນເປັນ ເຄື່ອງມາຮອດແລ້ວ ທັນທີ"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold text-white bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 shadow-sm shadow-rose-500/30 border border-rose-400/40 cursor-pointer transition-all shrink-0"
                                          >
                                            <ArchiveBoxIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
                                            <span>ເຄື່ອງມາຮອດແລ້ວ</span>
                                            <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                                          </motion.button>
                                        )}
                                        {((item.status || order.status) === 'ເຄື່ອງມາຮອດແລ້ວ' ||
                                          (item.status || order.status) === 'ຂອງມາຮອດແລ້ວ') && (
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.94 }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              quickMarkItemPreparing(order.id, i);
                                            }}
                                            title="ກົດເພື່ອປ່ຽນເປັນ ກຽມສົ່ງເຄື່ອງ ທັນທີ"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold text-white bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-sm shadow-indigo-500/30 border border-indigo-400/40 cursor-pointer transition-all shrink-0"
                                          >
                                            <ArchiveBoxIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
                                            <span>ກຽມສົ່ງເຄື່ອງ</span>
                                            <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                                          </motion.button>
                                        )}
                                        {(item.status || order.status) === 'ກຽມສົ່ງເຄື່ອງ' && (
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.94 }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              quickMarkItemShipped(order.id, i);
                                            }}
                                            title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງເຄື່ອງແລ້ວ ທັນທີ"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 shadow-sm shadow-emerald-500/30 border border-emerald-400/40 cursor-pointer transition-all shrink-0"
                                          >
                                            <TruckIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
                                            <span>ສົ່ງແລ້ວ</span>
                                            <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                                          </motion.button>
                                        )}
                                        {((item.status || order.status) === 'ສົ່ງເຄື່ອງແລ້ວ' ||
                                          (item.status || order.status) === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') && (
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.94 }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              quickMarkItemBillSent(order.id, i);
                                            }}
                                            title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງບິນແລ້ວ ທັນທີ"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold text-white bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-600 hover:to-sky-700 shadow-sm shadow-cyan-500/30 border border-cyan-400/40 cursor-pointer transition-all shrink-0"
                                          >
                                            <DocumentTextIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
                                            <span>ສົ່ງບິນແລ້ວ</span>
                                            <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                                          </motion.button>
                                        )}
                                        {(item.status || order.status) === 'ແຈ້ງລູກຄ້າແລ້ວ' && (
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.03 }}
                                            whileTap={{ scale: 0.94 }}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              quickMarkItemPaid(order.id, i);
                                            }}
                                            title="ກົດເພື່ອປ່ຽນເປັນ ໄດ້ຮັບເງິນແລ້ວ ທັນທີ"
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold text-white bg-gradient-to-r from-lime-500 to-emerald-600 hover:from-lime-600 hover:to-emerald-700 shadow-sm shadow-lime-500/30 border border-lime-400/40 cursor-pointer transition-all shrink-0"
                                          >
                                            <CurrencyDollarIcon className="w-3.5 h-3.5 stroke-[2.3] shrink-0" />
                                            <span>ໄດ້ຮັບເງິນແລ້ວ</span>
                                            <CheckIcon className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                                          </motion.button>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Mobile full-width wrapping row for Status + Quick Ship/Bill/Paid + Cost (never collides with adjacent column) */}
                                  <div className="flex sm:hidden flex-wrap items-center gap-1.5 w-full min-w-0 max-w-full">
                                    <div className="min-w-0 max-w-full">
                                      <StatusBadge 
                                        status={item.status || 'ຮັບອໍເດີແລ້ວ'} 
                                        onClick={() => setItemStatusModal({ orderId: order.id, itemIndex: i })} 
                                      />
                                    </div>
                                    {((item.status || order.status) === 'ສັ່ງເຄື່ອງແລ້ວ' ||
                                      (item.status || order.status) === 'ສັ່ງແລ້ວ' ||
                                      (item.status || order.status) === 'ສັ່ງຂອງແລ້ວ') && (
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          quickMarkItemArrived(order.id, i);
                                        }}
                                        title="ກົດເພື່ອປ່ຽນເປັນ ເຄື່ອງມາຮອດແລ້ວ ທັນທີ"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold text-white bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 shadow-sm shadow-rose-500/30 border border-rose-400/40 cursor-pointer transition-all shrink-0"
                                      >
                                        <ArchiveBoxIcon className="w-3 h-3 stroke-[2.4] shrink-0" />
                                        <span>ເຄື່ອງມາຮອດແລ້ວ</span>
                                        <CheckIcon className="w-3 h-3 stroke-[2.8] shrink-0" />
                                      </motion.button>
                                    )}
                                    {((item.status || order.status) === 'ເຄື່ອງມາຮອດແລ້ວ' ||
                                      (item.status || order.status) === 'ຂອງມາຮອດແລ້ວ') && (
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          quickMarkItemPreparing(order.id, i);
                                        }}
                                        title="ກົດເພື່ອປ່ຽນເປັນ ກຽມສົ່ງເຄື່ອງ ທັນທີ"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold text-white bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-600 hover:to-violet-700 shadow-sm shadow-indigo-500/30 border border-indigo-400/40 cursor-pointer transition-all shrink-0"
                                      >
                                        <ArchiveBoxIcon className="w-3 h-3 stroke-[2.4] shrink-0" />
                                        <span>ກຽມສົ່ງເຄື່ອງ</span>
                                        <CheckIcon className="w-3 h-3 stroke-[2.8] shrink-0" />
                                      </motion.button>
                                    )}
                                    {(item.status || order.status) === 'ກຽມສົ່ງເຄື່ອງ' && (
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          quickMarkItemShipped(order.id, i);
                                        }}
                                        title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງເຄື່ອງແລ້ວ ທັນທີ"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold text-white bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 shadow-sm shadow-emerald-500/30 border border-emerald-400/40 cursor-pointer transition-all shrink-0"
                                      >
                                        <TruckIcon className="w-3 h-3 stroke-[2.4] shrink-0" />
                                        <span>ສົ່ງແລ້ວ</span>
                                        <CheckIcon className="w-3 h-3 stroke-[2.8] shrink-0" />
                                      </motion.button>
                                    )}
                                    {((item.status || order.status) === 'ສົ່ງເຄື່ອງແລ້ວ' ||
                                      (item.status || order.status) === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ') && (
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          quickMarkItemBillSent(order.id, i);
                                        }}
                                        title="ກົດເພື່ອປ່ຽນເປັນ ສົ່ງບິນແລ້ວ ທັນທີ"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold text-white bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-600 hover:to-sky-700 shadow-sm shadow-cyan-500/30 border border-cyan-400/40 cursor-pointer transition-all shrink-0"
                                      >
                                        <DocumentTextIcon className="w-3 h-3 stroke-[2.4] shrink-0" />
                                        <span>ສົ່ງບິນແລ້ວ</span>
                                        <CheckIcon className="w-3 h-3 stroke-[2.8] shrink-0" />
                                      </motion.button>
                                    )}
                                    {(item.status || order.status) === 'ແຈ້ງລູກຄ້າແລ້ວ' && (
                                      <motion.button
                                        type="button"
                                        whileTap={{ scale: 0.92 }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          quickMarkItemPaid(order.id, i);
                                        }}
                                        title="ກົດເພື່ອປ່ຽນເປັນ ໄດ້ຮັບເງິນແລ້ວ ທັນທີ"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold text-white bg-gradient-to-r from-lime-500 to-emerald-600 hover:from-lime-600 hover:to-emerald-700 shadow-sm shadow-lime-500/30 border border-lime-400/40 cursor-pointer transition-all shrink-0"
                                      >
                                        <CurrencyDollarIcon className="w-3 h-3 stroke-[2.4] shrink-0" />
                                        <span>ຮັບເງິນແລ້ວ</span>
                                        <CheckIcon className="w-3 h-3 stroke-[2.8] shrink-0" />
                                      </motion.button>
                                    )}
                                    {!hideCosts && (
                                      <div className="min-w-0 max-w-full">
                                        <InlineCostInput 
                                          orderId={order.id}
                                          itemIndex={i}
                                          value={item.cost || 0}
                                          recordedBy={item._cost_by}
                                          recordedAt={item._cost_updated_at}
                                          onSaveItem={saveItemCost}
                                        />
                                      </div>
                                    )}
                                  </div>
                                  
                                  {/* Cost (Desktop side-by-side, wraps automatically when tight) */}
                                  {!hideCosts && (
                                    <div className="hidden sm:flex shrink-0 items-center max-w-full min-w-0">
                                      <InlineCostInput 
                                        orderId={order.id}
                                        itemIndex={i}
                                        value={item.cost || 0}
                                        recordedBy={item._cost_by}
                                        recordedAt={item._cost_updated_at}
                                        onSaveItem={saveItemCost}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                          
                          {/* Shipping Fee & Order Expenses inline at the bottom of the items cell */}
                          {((order.shipping_fee || 0) > 0 || (order.total_expenses || 0) > 0) && (
                            <div className="flex flex-wrap justify-end gap-2 w-full pr-1">
                              {(order.shipping_fee || 0) > 0 && (
                                <p className="text-[9px] sm:text-xs lg:text-sm text-slate-400 font-medium tabular-nums">+{fmtNum(order.shipping_fee || 0)} ₭ ຂົນສົ່ງ</p>
                              )}
                              {(order.total_expenses || 0) > 0 && (
                                <p className="text-[9px] sm:text-xs lg:text-sm text-amber-500 font-medium tabular-nums">+{fmtNum(order.total_expenses || 0)} ₭ ລາຍຈ່າຍ</p>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Sales & Profit Merged */}
                      <td className="relative px-2.5 py-2 align-top whitespace-normal overflow-hidden">
                        {(() => {
                          const isStarred = (order.notes || '').includes('#STARRED#');
                          return (
                            <button
                              type="button"
                              aria-pressed={isStarred}
                              aria-label={isStarred ? 'ເອົາດາວອອກ' : 'ຕິດດາວອໍເດີນີ້'}
                              onClick={(e) => { e.stopPropagation(); toggleStar(order.id, order.notes || ''); }}
                              className={`absolute top-1.5 right-2 z-10 size-8 rounded-full flex items-center justify-center border transition-all duration-150 cursor-pointer active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 ${
                                isStarred
                                  ? 'bg-amber-50 dark:bg-amber-500/20 border-amber-300/80 dark:border-amber-400/40 text-amber-400 shadow-xs shadow-amber-400/20 ring-2 ring-amber-400/15'
                                  : 'bg-slate-100/75 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700/70 text-slate-400 dark:text-slate-500 hover:text-amber-500 hover:bg-amber-50/90 hover:border-amber-200/80 dark:hover:bg-amber-500/15'
                              }`}
                              title={isStarred ? 'ເອົາດາວອອກ' : 'ຕິດດາວອໍເດີນີ້'}
                            >
                              {isStarred ? (
                                <StarSolidIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-[18px] lg:h-[18px] text-amber-400 drop-shadow-2xs" />
                              ) : (
                                <StarOutlineIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-[18px] lg:h-[18px]" strokeWidth={2} />
                              )}
                            </button>
                          );
                        })()}
                        <div className="flex flex-col items-center gap-1.5 min-w-0 max-w-full">
                          {/* Sales */}
                          <div className="flex flex-col items-center gap-1 w-full min-w-0">
                            <span className="flex items-center justify-center min-h-7 px-8 text-[11px] text-slate-500 dark:text-slate-400 font-bold">ຍອດຂາຍ</span>
                            <InlineTotalSalesCell
                              order={order}
                              totalSales={total_sales}
                              onSaveSinglePrice={saveSingleItemPrice}
                              onOpenMultiPriceModal={setPriceModalOrder}
                              canEditPrice={canEditThisOrder}
                            />
                            {searchMode === 'amount' && amountMatchMap.has(order.id) && (() => {
                              const am = amountMatchMap.get(order.id)!;
                              const badgeCls =
                                am.matchType === 'cod'
                                  ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300/80 dark:border-emerald-500/40'
                                  : am.matchType === 'deposit'
                                  ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-300/80 dark:border-amber-500/40'
                                  : 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-300/80 dark:border-sky-500/40';
                              return (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[8.5px] sm:text-[10.5px] font-extrabold tabular-nums max-w-full truncate ${badgeCls}`}
                                >
                                  <span>✓ {getAmountMatchBadgeLabel(am.matchType)}</span>
                                  <span className="font-mono">{fmtNum(am.matchedAmount)} ₭</span>
                                </span>
                              );
                            })()}
                            {rowDiscountAmount > 0 && (
                              <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[8.5px] sm:text-xs bg-rose-50/90 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 px-1.5 py-0.5 lg:px-2.5 lg:py-1 rounded-md lg:rounded-lg border border-rose-200/70 dark:border-rose-500/30 w-full min-w-0 max-w-full overflow-hidden leading-tight">
                                <span className="font-semibold opacity-90 truncate">
                                  {rowDiscount?.type === 'percent' ? `ຫຼຸດ ${rowDiscount.value}%:` : 'ສ່ວນຫຼຸດ:'}
                                </span>
                                <span className="font-bold tabular-nums ml-auto">-{fmtNum(rowDiscountAmount)}</span>
                              </div>
                            )}
                            {(order.deposit || 0) > 0 && (
                              <div className="flex flex-col gap-0.5 w-full min-w-0">
                                <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[8.5px] sm:text-xs bg-amber-50/80 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 lg:px-2.5 lg:py-1 rounded-md lg:rounded-lg border border-amber-200/70 dark:border-amber-500/30 w-full min-w-0 max-w-full overflow-hidden leading-tight">
                                  <span className="font-semibold opacity-90 shrink-0">ມັດຈຳ:</span>
                                  <span className="font-bold tabular-nums ml-auto">{fmtNum(order.deposit)}</span>
                                </div>
                                {remaining > 0 ? (
                                  <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 text-[8.5px] sm:text-xs bg-rose-50/80 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 px-1.5 py-0.5 lg:px-2.5 lg:py-1 rounded-md lg:rounded-lg border border-rose-200/70 dark:border-rose-500/30 w-full min-w-0 max-w-full overflow-hidden leading-tight">
                                    <span className="font-semibold opacity-90 shrink-0">ເຫຼືອ:</span>
                                    <span className="font-bold tabular-nums ml-auto">{fmtNum(remaining)}</span>
                                  </div>
                                ) : (
                                  <div className="flex items-center justify-center text-[8.5px] sm:text-xs bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 lg:px-2.5 lg:py-1 rounded-md lg:rounded-lg border border-emerald-200/70 dark:border-emerald-500/30 font-bold max-w-full overflow-hidden">
                                    <span className="truncate">ຈ່າຍຄົບແລ້ວ</span>
                                  </div>
                                )}
                              </div>
                            )}

                            {rowDepositClaim && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="w-full mt-1 p-1.5 rounded-lg bg-orange-50/95 dark:bg-orange-950/40 border border-orange-300/90 dark:border-orange-500/45 flex flex-col gap-1 text-left"
                              >
                                <div className="flex items-center justify-between gap-1 text-[9.5px] sm:text-[10.5px] font-black text-orange-800 dark:text-orange-200 leading-tight">
                                  <span className="font-mono tabular-nums truncate">⏳ {fmtNum(rowDepositClaim.amount)} ₭</span>
                                  {rowDepositClaim.slipUrl && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setGalleryImages([
                                          {
                                            url: rowDepositClaim.slipUrl!,
                                            title: `ສະລິບມັດຈຳ • ${displayCustomerName}`,
                                            subtitle: `${fmtNum(rowDepositClaim.amount)} ₭`,
                                          },
                                        ]);
                                        setGalleryIndex(0);
                                      }}
                                      className="shrink-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-orange-300 text-orange-700 dark:text-orange-300 text-[8.5px] sm:text-[9.5px] font-extrabold cursor-pointer"
                                    >
                                      ສະລິບ
                                    </button>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleApproveDepositClaim(order, rowDepositClaim, total_sales)}
                                    className="flex-1 py-1 px-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] sm:text-[10px] font-extrabold cursor-pointer active:scale-95 text-center"
                                  >
                                    ✓ ຢືນຢັນ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRejectDepositClaim(order)}
                                    className="py-1 px-1.5 rounded-md bg-white dark:bg-slate-800 text-rose-600 border border-rose-200 dark:border-rose-500/30 text-[9px] sm:text-[10px] font-bold cursor-pointer active:scale-95"
                                    title="ປະຕິເສດ"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          
                          {/* Profit */}
                          {!hideCosts && (() => {
                            const liveRowProfit = computeOrderNumbers(order).profit;
                            return (
                              <div className="flex flex-wrap items-baseline justify-center gap-x-1.5 w-full border-t border-slate-100 dark:border-white/10 pt-1.5 min-w-0">
                                <span className="text-xs text-slate-500 dark:text-slate-400 font-bold">ກຳໄລ</span>
                                <p className={`text-sm lg:text-base font-bold tabular-nums tracking-tight leading-tight max-w-full break-words text-right sm:text-center ${liveRowProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                  {fmtNum(liveRowProfit)} <span className="text-[8.5px] sm:text-xs lg:text-sm font-bold">₭</span>
                                </p>
                              </div>
                            );
                          })()}

                          {/* Arrived Duration Pill at Bottom-Right below Profit */}
                          {isOrderAllArrived(order) && (() => {
                            const arrAt =
                              tsToDate(order.status_updated_at) ||
                              tsToDate(order.created_at) ||
                              (order.order_date ? tsToDate(order.order_date) : null) ||
                              new Date();
                            const diffMs = Math.max(0, now - arrAt.getTime());
                            const diffMins = Math.floor(diffMs / 60000);
                            const diffHours = Math.floor(diffMs / 3600000);
                            const diffDays = Math.floor(diffMs / 86400000);
                            const remainHours = diffHours % 24;
                            const timeStr =
                              diffDays >= 1
                                ? `${diffDays} ມື້${remainHours > 0 ? ` ${remainHours} ຊມ` : ''}`
                                : diffHours >= 1
                                ? `${diffHours} ຊົ່ວໂມງ`
                                : `${Math.max(1, diffMins)} ນາທີ`;
                            return (
                              <div className="w-full flex justify-end sm:justify-center pt-0.5">
                                <span
                                  className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-black px-2 py-0.5 rounded-full bg-rose-500 text-white shadow-xs whitespace-nowrap"
                                  title={`ສິນຄ້າມາຮອດແລ້ວ ${timeStr}`}
                                >
                                  <span className="relative flex h-1.5 w-1.5 shrink-0">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-80" />
                                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-white" />
                                  </span>
                                  <span>{timeStr}</span>
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </td>

                      
                    </motion.tr>
                  );
                })}
                {desktopWindow.bottomSpacerPx > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={3}
                      style={{ height: desktopWindow.bottomSpacerPx, padding: 0, border: 'none', background: 'transparent' }}
                    />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div ref={loadMoreSentinelRef} className="h-1 w-full" aria-hidden="true" />
          {(visibleCount < filteredOrders.length || hasMoreServerOrders || serverSearchLoading) && (
            <div className="flex flex-wrap items-center justify-center gap-2.5 p-5 border-t border-slate-100 dark:border-white/5">
              {serverSearchLoading && (
                <span className="text-xs font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1.5">
                  <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                  ກຳລັງຄົ້ນຫາຈາກຖານຂໍ້ມູນ...
                </span>
              )}
              {(visibleCount < filteredOrders.length || hasMoreServerOrders) && (
                <button
                  onClick={() => {
                    if (visibleCount < filteredOrders.length) {
                      setVisibleCount((prev) => prev + loadIncrement);
                    } else if (hasMoreServerOrders) {
                      void loadMoreFromServer();
                    }
                  }}
                  disabled={loadingMoreServer}
                  className="px-6 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs sm:text-sm font-bold rounded-full transition-all flex items-center gap-2 active:scale-95 shadow-sm disabled:opacity-60"
                >
                  <ArrowPathIcon className={`w-4 h-4 ${loadingMoreServer ? 'animate-spin' : ''}`} />
                  {loadingMoreServer
                    ? 'ກຳລັງໂຫຼດຈາກເຊີບເວີ...'
                    : visibleCount < filteredOrders.length
                    ? `ໂຫຼດເພີ່ມເຕີມ (+${loadIncrement.toLocaleString()}) (${Math.min(visibleCount, filteredOrders.length)} / ${filteredOrders.length})`
                    : `ໂຫຼດອໍເດີເກົ່າເພີ່ມ (+${SERVER_PAGE_SIZE}) (ໂຫຼດແລ້ວ ${orders.length.toLocaleString()})`}
                </button>
              )}
              {hasMoreServerOrders && !loadingMoreServer && (
                <button
                  onClick={() => void loadAllFromServer()}
                  className="px-4 py-2.5 bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/40 dark:hover:bg-teal-900/40 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-500/30 text-xs font-bold rounded-full transition-all active:scale-95"
                >
                  ໂຫຼດທັງໝົດ
                </button>
              )}
            </div>
          )}
          {actionMenuOpenId && (() => {
            const actionOrder = orders.find((o) => o.id === actionMenuOpenId);
            if (!actionOrder) return null;
            const canEditAction = canUserEditOrder(actionOrder, currentUser);
            return (
              <OrderActionModal
                order={actionOrder}
                isOpen={true}
                onClose={() => setActionMenuOpenId(null)}
                onEdit={onEdit && canEditAction ? () => onEdit(actionOrder.id) : undefined}
                onSplitOrder={
                  canEditAction && canSplitOrder(actionOrder)
                    ? () => setSplitModalOrderId(actionOrder.id)
                    : undefined
                }
                onViewBill={() => setBillModal(actionOrder)}
                onDelete={canDeleteOrder && canEditAction ? () => deleteOrder(actionOrder.id) : undefined}
                onSavePhones={handleQuickUpdatePhones}
                onSaveDeposit={handleQuickUpdateDeposit}
                canEditPhones={canEditAction}
                waFooterText={waShippingFooter}
                shippingLinkLabel={shippingLinkLabel}
                onSaveLinkMessages={handleSaveShippingLinkMessages}
              />
            );
          })()}
          </>
        )}
      </motion.div>

      {/* ══ Arrived Order Center Notification Modal (Quick WhatsApp Send) ══ */}
      {arrivedNotifyOrderId && (() => {
        const arrivedOrder = orders.find((o) => o.id === arrivedNotifyOrderId);
        if (!arrivedOrder) return null;
        const canEditArrived = canUserEditOrder(arrivedOrder, currentUser);
        return (
          <ArrivedNotifyModal
            key={`arrived-${arrivedOrder.id}`}
            order={arrivedOrder}
            isOpen={true}
            onClose={() => setArrivedNotifyOrderId(null)}
            onSavePhones={handleQuickUpdatePhones}
            canEditPhones={canEditArrived}
            waFooterText={waShippingFooter}
            shippingLinkLabel={shippingLinkLabel}
            onSaveWaFooter={handleSaveWaShippingFooter}
          />
        );
      })()}

      {/* ══ Split Order Modal (Outside nested portal/AnimatePresence so close always works cleanly) ══ */}
      {splitModalOrderId && (() => {
        const splitTarget = orders.find((o) => o.id === splitModalOrderId);
        if (!splitTarget) return null;
        return (
          <SplitOrderModal
            key={`split-${splitTarget.id}`}
            order={splitTarget}
            isOpen={true}
            onClose={() => setSplitModalOrderId(null)}
            onConfirmSplit={handleConfirmSplitOrder}
            canViewCostProfit={canViewCostProfit}
          />
        );
      })()}

      {/* ══ Clean Cancel Order Modal (Outside nested portal/AnimatePresence so close always works cleanly) ══ */}
      {cancelModalOrderId && (() => {
        const target = orders.find((o) => o.id === cancelModalOrderId);
        if (!target) return null;
        const rawItems = Array.isArray(target.items) ? target.items : [];
        const itemsCost = rawItems.reduce(
          (s, it) => s + Math.max(0, Number(it?.cost) || 0) * Math.max(1, Number(it?.qty) || 1),
          0
        );
        const orderCost = itemsCost > 0 ? itemsCost : Math.max(0, Number(target.total_cost) || 0);
        const orderDeposit = Math.max(0, Number(target.deposit) || 0);
        const orderSales = Math.max(0, Number(target.total_sales ?? target.price) || 0);
        const canMoveStock = rawItems.some((it) => it && it.status !== CANCELLED_ORDER_STATUS);
        const closeCancelModal = () => {
          setCancellingOrder(false);
          setCancelModalOrderId(null);
        };

        return (
          <BaseModal
            isOpen
            onClose={closeCancelModal}
            title="ຍົກເລີກອໍເດີ"
            icon={<ExclamationTriangleIcon className="w-5 h-5 text-rose-500" />}
            maxWidth="max-w-sm"
            bodyClassName="p-4 bg-slate-50/70 dark:bg-slate-900/70 space-y-2.5"
          >
            {/* Clean Customer & Amount Pills */}
            <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
              <p className="text-xs font-black text-slate-900 dark:text-white truncate">
                {target.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold tabular-nums">
                <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-700/70 text-slate-700 dark:text-slate-200">
                  ຂາຍ {fmtNum(orderSales) || '0'} ₭
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  ທຶນ {fmtNum(orderCost) || '0'} ₭
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                  ມັດຈຳ {fmtNum(orderDeposit) || '0'} ₭
                </span>
              </div>
            </div>

            {/* Option 1: Clear all to 0 */}
            <button
              type="button"
              onClick={() => setCancelMode('clear_all')}
              className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                cancelMode === 'clear_all'
                  ? 'bg-white dark:bg-slate-800 border-rose-500 ring-2 ring-rose-500/15 shadow-xs'
                  : 'bg-white/75 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
              }`}
            >
              <span
                className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  cancelMode === 'clear_all' ? 'border-rose-500 bg-rose-500' : 'border-slate-300'
                }`}
              >
                {cancelMode === 'clear_all' && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  ລ້າງຍອດເປັນ 0 ທັງໝົດ
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  ຂາຍ 0 • ຕົ້ນທຶນ 0 • ມັດຈຳ 0
                </p>
              </div>
            </button>

            {/* Option 2: Zero sales only — keep cost and/or deposit */}
            <div
              onClick={() => setCancelMode('keep_accounting')}
              className={`w-full p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                cancelMode === 'keep_accounting'
                  ? 'bg-white dark:bg-slate-800 border-emerald-500 ring-2 ring-emerald-500/15 shadow-xs'
                  : 'bg-white/75 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    cancelMode === 'keep_accounting' ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300'
                  }`}
                >
                  {cancelMode === 'keep_accounting' && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                    ຕັດຍອດຂາຍເປັນ 0 (ເກັບທຶນ &amp; ມັດຈຳ)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ຍັງນັບຕົ້ນທຶນ &amp; ມັດຈຳໃນບັນຊີຈິງ
                  </p>
                </div>
              </div>

              {cancelMode === 'keep_accounting' && (
                <div
                  className="pl-7 flex flex-wrap gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 text-[11px] font-bold text-amber-800 dark:text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cancelKeepCost}
                      onChange={(e) => setCancelKeepCost(e.target.checked)}
                      className="accent-amber-600 rounded"
                    />
                    <span>ຕົ້ນທຶນ {fmtNum(orderCost) || '0'} ₭</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cancelKeepDeposit}
                      onChange={(e) => setCancelKeepDeposit(e.target.checked)}
                      className="accent-emerald-600 rounded"
                    />
                    <span>ມັດຈຳ {fmtNum(orderDeposit) || '0'} ₭</span>
                  </label>
                </div>
              )}
            </div>

            {/* Option 3: Move to Stock */}
            {canMoveStock && (
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => {
                  const oid = cancelModalOrderId;
                  setCancelModalOrderId(null);
                  openMoveToStockModal([{ orderId: oid }]);
                }}
                className="w-full p-3 rounded-2xl border border-amber-300/80 dark:border-amber-500/35 bg-amber-50/75 dark:bg-amber-500/10 hover:bg-amber-100/70 text-left transition-all cursor-pointer flex items-center gap-2.5 active:scale-[0.99]"
              >
                <ArchiveBoxIcon className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                    ຍ້າຍເຂົ້າ &ldquo;ສິນຄ້າສະຕັອກ&rdquo; ແທນ
                  </p>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    ເກັບສິນຄ້າ + ຕົ້ນທຶນໄວ້ຂາຍຕໍ່
                  </p>
                </div>
              </button>
            )}

            {/* Footer Buttons */}
            <div className="flex items-center gap-2 pt-1.5">
              <button
                type="button"
                onClick={closeCancelModal}
                className="flex-1 h-10 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer active:scale-95 transition-all"
              >
                ປິດ
              </button>
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={confirmCancelOrder}
                className="flex-1 h-10 rounded-xl bg-gradient-to-r from-rose-500 to-rose-600 hover:from-rose-600 hover:to-rose-700 text-white text-xs font-extrabold shadow-sm shadow-rose-500/25 cursor-pointer active:scale-95 disabled:opacity-50 transition-all"
              >
                {cancellingOrder ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຍົກເລີກ'}
              </button>
            </div>
          </BaseModal>
        );
      })()}

      {/* ══ Move to Warehouse Stock Modal ══ */}
      {moveToStockPlans && moveToStockPlans.length > 0 && (() => {
        const flatItems = moveToStockPlans.flatMap((p) =>
          p.items.map((it, i) => ({
            key: `${p.orderId}-${it.itemIndex ?? i}`,
            plan: p,
            item: it,
          }))
        );
        const totalPieces = flatItems.reduce((s, x) => s + x.item.qty, 0);
        const deleteCount = moveToStockPlans.filter((p) => p.willDeleteOrder).length;
        const partialCount = moveToStockPlans.length - deleteCount;
        const totalDeposit = moveToStockPlans.reduce((s, p) => s + p.deposit, 0);

        return (
          <BaseModal
            isOpen
            onClose={() => {
              if (!movingToStock) setMoveToStockPlans(null);
            }}
            title="ຍ້າຍໄປໜ້າສິນຄ້າສະຕັອກ"
            icon={<ArchiveBoxIcon className="w-5 h-5 text-amber-600 dark:text-amber-400" />}
            maxWidth="max-w-md"
            bodyClassName="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/70"
          >
            <div className="space-y-3.5">
              {/* Info summary banner */}
              <div className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <p className="font-extrabold">
                  📦 ຈະດຶງ {flatItems.length} ລາຍການ ({totalPieces} ຊິ້ນ) ໄປໜ້າ &ldquo;ສິນຄ້າສະຕັອກ&rdquo; ພ້ອມຮູບ, ລາຄາ ແລະ ຕົ້ນທຶນອັດຕະໂນມັດ
                </p>
                <p className="mt-1 text-[11px] opacity-85">
                  {deleteCount > 0 && partialCount === 0
                    ? `• ອໍເດີນີ້ (${deleteCount} ອໍເດີ) ຈະຫາຍໄປຈາກໜ້າລາຍການອໍເດີ (ຕົ້ນທຶນບໍ່ນັບຊ້ຳ)`
                    : partialCount > 0 && deleteCount === 0
                    ? '• ຈະຕັດສະເພາະສິນຄ້ານີ້ອອກຈາກອໍເດີ (ສິນຄ້າອື່ນໃນອໍເດີຍັງຢູ່ຄົບ)'
                    : `• ລຶບ ${deleteCount} ອໍເດີ ແລະ ຕັດລາຍການຈາກອີກ ${partialCount} ອໍເດີ (ຕົ້ນທຶນບໍ່ນັບຊ້ຳ)`}
                </p>
              </div>

              {/* Preview cards of items moving to stock */}
              <div className="space-y-2 max-h-[38vh] overflow-y-auto pr-0.5">
                {flatItems.map(({ key, plan, item }) => {
                  const unitProfit = item.price - item.cost;
                  return (
                    <div
                      key={key}
                      className="p-2.5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-3 shadow-2xs"
                    >
                      <div className="w-13 h-13 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700 shrink-0 flex items-center justify-center">
                        {item.imageUrl ? (
                          <ResilientImage
                            src={item.imageUrl}
                            alt={item.name}
                            iconClassName="w-5 h-5"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ArchiveBoxIcon className="w-6 h-6 text-slate-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs sm:text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                            {item.name}
                          </p>
                          <span className="px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[11px] font-black font-mono shrink-0">
                            x{item.qty}
                          </span>
                        </div>
                        {item.description && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {item.description}
                          </p>
                        )}
                        <div className="mt-1 flex items-center gap-2 flex-wrap text-[11px] font-mono tabular-nums">
                          <span className="font-extrabold text-blue-600 dark:text-sky-400">
                            ຂາຍ {fmtNum(item.price) || '0'}₭
                          </span>
                          <span className="font-bold text-rose-500 dark:text-rose-400">
                            ທຶນ {fmtNum(item.cost) || '0'}₭
                          </span>
                          <span
                            className={`font-extrabold ${
                              unitProfit >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            ({unitProfit >= 0 ? '+' : ''}
                            {fmtNum(unitProfit) || '0'}₭)
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                          ຈາກອໍເດີ #{plan.orderId}
                          {plan.customerName ? ` • ${plan.customerName}` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Deposit handling choice (only when deleting an order that has deposit > 0) */}
              {totalDeposit > 0 && (
                <div className="p-3 rounded-2xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-200/80 dark:border-rose-500/30 space-y-2">
                  <p className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                    💰 ອໍເດີນີ້ມີຍອດມັດຈຳ {fmtNum(totalDeposit)} ₭
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setKeepForfeitedDeposit(true)}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                        keepForfeitedDeposit
                          ? 'bg-white dark:bg-slate-800 border-teal-500 text-teal-700 dark:text-teal-300 shadow-2xs'
                          : 'bg-white/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          keepForfeitedDeposit ? 'border-teal-500 bg-teal-500' : 'border-slate-300'
                        }`}
                      >
                        {keepForfeitedDeposit && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
                      </span>
                      <span>ເກັບມັດຈຳໄວ້ໃນກະເປົາ (ລິບມັດຈຳ)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeepForfeitedDeposit(false)}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                        !keepForfeitedDeposit
                          ? 'bg-white dark:bg-slate-800 border-rose-500 text-rose-700 dark:text-rose-300 shadow-2xs'
                          : 'bg-white/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          !keepForfeitedDeposit ? 'border-rose-500 bg-rose-500' : 'border-slate-300'
                        }`}
                      >
                        {!keepForfeitedDeposit && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
                      </span>
                      <span>ຄືນມັດຈຳໃຫ້ລູກຄ້າແລ້ວ (ບໍ່ນັບລາຍຮັບ)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Confirm / Cancel Buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                <button
                  type="button"
                  disabled={movingToStock}
                  onClick={() => setMoveToStockPlans(null)}
                  className="h-10 px-4 rounded-xl bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="button"
                  disabled={movingToStock}
                  onClick={confirmMoveToStock}
                  className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-extrabold shadow-sm shadow-amber-500/25 cursor-pointer active:scale-95 disabled:opacity-50 transition-all"
                >
                  {movingToStock ? (
                    <>
                      <ArrowPathIcon className="w-4 h-4 animate-spin" />
                      <span>ກຳລັງຍ້າຍ...</span>
                    </>
                  ) : (
                    <>
                      <ArchiveBoxIcon className="w-4 h-4" />
                      <span>ຢືນຢັນຍ້າຍເຂົ້າສະຕັອກ</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </BaseModal>
        );
      })()}

      {/* ══ Custom Delete Confirm Modal ══ */}
      {deleteConfirmId && (() => {
        const delOrder = orders.find((o) => o.id === deleteConfirmId);
        const delDeposit = Math.max(0, Number(delOrder?.deposit || 0));
        const delCost = delOrder
          ? Math.max(
              0,
              (delOrder.items || [])
                .filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ')
                .reduce((s, it) => s + Math.max(0, Number(it.cost) || 0) * Math.max(1, Number(it.qty) || 1), 0) ||
                Number(delOrder.total_cost || 0)
            )
          : 0;
        const canMoveDelToStock = Boolean(
          delOrder && (delOrder.items || []).some((it) => it && it.status !== 'ຍົກເລີກອໍເດີ')
        );

        return (
          <BaseModal
            isOpen
            onClose={() => {
              if (!deletingOrder) setDeleteConfirmId(null);
            }}
            title={<h3 className="text-lg font-bold text-slate-900 dark:text-white">🗑️ ຍືນຍັນການລຶບ</h3>}
            maxWidth="max-w-md"
            width="w-full"
            bodyClassName="p-5 bg-white dark:bg-slate-900 space-y-4"
          >
            <div className="text-center">
              <div className="w-14 h-14 bg-rose-100 dark:bg-rose-500/20 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-3">
                <TrashIcon className="w-7 h-7" />
              </div>
              <p className="text-slate-600 dark:text-slate-300 text-sm font-semibold">
                ຕ້ອງການລຶບອໍເດີ #{deleteConfirmId} ອອກຈາກລະບົບແທ້ບໍ?
              </p>
            </div>

            {delDeposit > 0 && (
              <div className="p-3 rounded-2xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/30 space-y-2">
                <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                  💰 ອໍເດີນີ້ມີເງິນມັດຈຳ {fmtNum(delDeposit)} ₭
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setKeepDeletedOrderDeposit(true)}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                      keepDeletedOrderDeposit
                        ? 'bg-white dark:bg-slate-800 border-emerald-500 text-emerald-700 dark:text-emerald-300 shadow-2xs'
                        : 'bg-white/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        keepDeletedOrderDeposit ? 'border-emerald-500 bg-emerald-500' : 'border-slate-300'
                      }`}
                    >
                      {keepDeletedOrderDeposit && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
                    </span>
                    <span>ເກັບມັດຈຳໄວ້ໃນບັນຊີຈິງ (ລິບມັດຈຳ)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeepDeletedOrderDeposit(false)}
                    className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                      !keepDeletedOrderDeposit
                        ? 'bg-white dark:bg-slate-800 border-rose-500 text-rose-700 dark:text-rose-300 shadow-2xs'
                        : 'bg-white/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        !keepDeletedOrderDeposit ? 'border-rose-500 bg-rose-500' : 'border-slate-300'
                      }`}
                    >
                      {!keepDeletedOrderDeposit && <CheckIcon className="w-2.5 h-2.5 text-white stroke-[3]" />}
                    </span>
                    <span>ຄືນມັດຈຳໃຫ້ລູກຄ້າແລ້ວ (ບໍ່ນັບເຂົ້າບັນຊີ)</span>
                  </button>
                </div>
              </div>
            )}

            {delCost > 0 && canMoveDelToStock && (
              <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                <p className="font-bold leading-relaxed">
                  📦 ອໍເດີນີ້ມີຕົ້ນທຶນ {fmtNum(delCost)} ₭ — ຖ້າສົ່ງໃຫ້ລູກຄ້າຄົນອື່ນແລ້ວ ໃຫ້ກວດວ່າໃສ່ຕົ້ນທຶນໃນບິນໃໝ່ແລ້ວ ຫຼື ຍ້າຍເຂົ້າສາງ:
                </p>
                <button
                  type="button"
                  disabled={deletingOrder}
                  onClick={() => {
                    const oid = deleteConfirmId;
                    setDeleteConfirmId(null);
                    openMoveToStockModal([{ orderId: oid }]);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                >
                  <ArchiveBoxIcon className="w-4 h-4" />
                  <span>ຍ້າຍເຂົ້າ &ldquo;ສິນຄ້າສະຕັອກ&rdquo; ແທນ (ບໍ່ລຶບຕົ້ນທຶນ)</span>
                </button>
              </div>
            )}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={deletingOrder}
                onClick={() => setDeleteConfirmId(null)}
                className="flex-1 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                ຍົກເລີກ
              </button>
              <button
                type="button"
                disabled={deletingOrder}
                onClick={confirmDelete}
                className="flex-1 py-3 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold shadow-lg shadow-rose-500/30 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {deletingOrder ? 'ກຳລັງລຶບ...' : 'ລຶບເລີຍ'}
              </button>
            </div>
          </BaseModal>
        );
      })()}
    </motion.div>
  );
}
