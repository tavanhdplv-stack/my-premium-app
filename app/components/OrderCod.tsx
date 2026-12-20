'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef, useDeferredValue } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Check,
  CheckCircle2,
  ArrowUpRight,
  RefreshCw,
  X,
  Phone,
  MapPin,
  Loader2,
  Banknote,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { fetchCodOrders } from '@/app/lib/orderFetch';
import { filterOrdersForCurrentShop } from '@/app/lib/shopFilter';
import { copyToClipboard } from '@/app/lib/clipboard';
import { formatPhoneWithZero, getCopyablePhoneNumber } from '@/app/lib/phoneUtils';
import { parseOrderDiscount, computeDiscountAmount } from '@/app/lib/discountUtils';
import { useOrderHighlights, getOrderCardHighlightClasses } from '@/app/lib/useOrderHighlights';
import { resetNotifyTagForStatus } from '@/app/lib/notifyUtils';
import { cleanField, normalizeTransport, fmtKip } from '@/app/lib/orderFormatters';

interface CodOrder {
  id: string;
  customer_name?: string;
  customer_phone?: string;
  phone?: string;
  total_sales?: number;
  price?: number;
  deposit?: number;
  transfer_amount?: number;
  payment_method?: string;
  status?: string;
  shipping_company?: string;
  transport?: string;
  village?: string;
  district?: string;
  province?: string;
  items?: Array<{ name?: string; price?: number; qty?: number; status?: string }>;
  notes?: string;
  created_at?: string;
  status_updated_at?: string;
}

function getOrderTotal(o: CodOrder): number {
  const fromItems = Array.isArray(o.items)
    ? o.items
        .filter((it) => it?.status !== 'ຍົກເລີກອໍເດີ')
        .reduce(
          (sum, it) => sum + (Number(it?.price) || 0) * Math.max(1, Number(it?.qty) || 1),
          0
        )
    : 0;
  const discAmt = computeDiscountAmount(fromItems, parseOrderDiscount(o.notes));
  const netFromItems = Math.max(0, fromItems - discAmt);
  if (Number(o.total_sales) > 0) return Number(o.total_sales);
  if (fromItems > 0) return netFromItems;
  return Number(o.price) || 0;
}

function getOrderRemaining(o: CodOrder): number {
  if (
    o.payment_method === 'ຈ່າຍແລ້ວ' ||
    o.status === 'ໄດ້ຮັບເງິນແລ້ວ' ||
    o.status === 'ປິດບິນແລ້ວ'
  ) {
    return 0;
  }
  const deposit = Number(o.deposit) || Number(o.transfer_amount) || 0;
  return Math.max(0, getOrderTotal(o) - deposit);
}

/**
 * Strictly orders that:
 * 1. Have status 'ສົ່ງບິນແລ້ວ' (bill sent)
 * 2. Have NOT been marked paid/received yet (payment_method !== 'ຈ່າຍແລ້ວ' & remaining > 0)
 */
function isPendingSentBillCod(o: CodOrder): boolean {
  if (!o) return false;
  const st = (o.status || '').trim();
  if (st !== 'ສົ່ງບິນແລ້ວ') return false;
  if (o.payment_method === 'ຈ່າຍແລ້ວ') return false;
  return getOrderRemaining(o) > 0;
}

function fmtShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

export default function OrderCod({
  isActive = true,
  onOpenInList,
}: {
  isActive?: boolean;
  onOpenInList?: (search: string) => void;
}) {
  const [orders, setOrders] = useState<CodOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [transportFilter, setTransportFilter] = useState<'all' | 'ອານຸສິດ' | 'ຮຸ່ງອາລຸນ'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(40);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const { highlightedMap, toggleHighlight } = useOrderHighlights('highlightedCodOrders');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const ordersRes = await fetchCodOrders<CodOrder>({
        cacheTtlMs: silent ? 0 : 30_000,
      });
      const shopOrders = filterOrdersForCurrentShop(ordersRes.data || []) as CodOrder[];
      setOrders(shopOrders);
      const validSet = new Set(shopOrders.map((o) => o.id));
      setSelectedIds((prev) => prev.filter((id) => validSet.has(id)));
    } catch {
      // silent
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const hasLoadedRef = useRef(false);
  const dirtyRef = useRef(false);
  const isActiveRef = useRef(isActive);
  useEffect(() => {
    isActiveRef.current = isActive;
  }, [isActive]);

  useEffect(() => {
    if (!hasLoadedRef.current) {
      hasLoadedRef.current = true;
      loadData(false);
      return;
    }
    if (isActive) {
      dirtyRef.current = false;
      loadData(true);
    }
  }, [isActive, loadData]);

  useEffect(() => {
    let rtTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleSilentReload = (delayMs = 200) => {
      if (!isActiveRef.current) {
        dirtyRef.current = true;
        return;
      }
      if (rtTimer) clearTimeout(rtTimer);
      rtTimer = setTimeout(() => {
        rtTimer = null;
        loadData(true);
      }, delayMs);
    };

    const onLocalOrderUpdated = () => scheduleSilentReload(180);
    window.addEventListener('local_order_updated', onLocalOrderUpdated);

    const channel = isActive
      ? supabase
          .channel('order_cod_realtime')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
            scheduleSilentReload(450);
          })
          .subscribe()
      : null;

    return () => {
      if (rtTimer) clearTimeout(rtTimer);
      window.removeEventListener('local_order_updated', onLocalOrderUpdated);
      if (channel) supabase.removeChannel(channel);
    };
  }, [isActive, loadData]);

  useEffect(() => {
    setVisibleCount(40);
    setSelectedIds([]);
  }, [transportFilter, searchTerm]);

  const pendingCodOrders = useMemo(() => {
    return orders
      .filter(isPendingSentBillCod)
      .sort((a, b) => {
        const ta = new Date(a.status_updated_at || a.created_at || 0).getTime();
        const tb = new Date(b.status_updated_at || b.created_at || 0).getTime();
        return tb - ta;
      });
  }, [orders]);

  const transportCounts = useMemo(() => {
    let anousith = 0;
    let hal = 0;
    for (const o of pendingCodOrders) {
      const t = normalizeTransport(o.transport || o.shipping_company);
      if (t === 'ອານຸສິດ') anousith++;
      else if (t === 'ຮຸ່ງອາລຸນ') hal++;
    }
    return { anousith, hal };
  }, [pendingCodOrders]);

  const filteredOrders = useMemo(() => {
    let list = pendingCodOrders;
    if (transportFilter !== 'all') {
      list = list.filter(
        (o) => normalizeTransport(o.transport || o.shipping_company) === transportFilter
      );
    }
    const q = deferredSearchTerm.trim().toLowerCase();
    if (!q) return list;
    return list.filter((o) => {
      const hay = `${o.customer_name || ''} ${o.customer_phone || ''} ${o.phone || ''} ${o.id} ${
        o.village || ''
      } ${o.district || ''} ${o.province || ''} ${o.transport || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [pendingCodOrders, transportFilter, deferredSearchTerm]);

  const filteredCodTotal = useMemo(
    () => filteredOrders.reduce((sum, o) => sum + getOrderRemaining(o), 0),
    [filteredOrders]
  );

  const selectedCodTotal = useMemo(() => {
    if (!selectedIds.length) return 0;
    const set = new Set(selectedIds);
    return filteredOrders
      .filter((o) => set.has(o.id))
      .reduce((sum, o) => sum + getOrderRemaining(o), 0);
  }, [selectedIds, filteredOrders]);

  const handleCopyPhone = (phone: string, id: string) => {
    if (!phone) return;
    const textToCopy = getCopyablePhoneNumber(phone) || phone;
    void copyToClipboard(textToCopy);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleConfirmPaid = async (order: CodOrder) => {
    setUpdatingId(order.id);
    setStatusFeedback(null);
    const nowIso = new Date().toISOString();
    const updatedItems = (order.items || []).map((it: any) =>
      it?.status === 'ຍົກເລີກອໍເດີ' ? it : { ...it, status: 'ໄດ້ຮັບເງິນແລ້ວ' }
    );
    const nextNotes = resetNotifyTagForStatus(order.notes, 'ໄດ້ຮັບເງິນແລ້ວ');
    try {
      const payload: any = {
        status: 'ໄດ້ຮັບເງິນແລ້ວ',
        payment_method: 'ຈ່າຍແລ້ວ',
        status_updated_at: nowIso,
        items: updatedItems,
      };
      if (nextNotes !== order.notes) payload.notes = nextNotes;
      const { error } = await supabase.from('orders').update(payload).eq('id', order.id);
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: 'ໄດ້ຮັບເງິນແລ້ວ',
                payment_method: 'ຈ່າຍແລ້ວ',
                status_updated_at: nowIso,
                items: updatedItems,
                ...(nextNotes !== undefined ? { notes: nextNotes ?? undefined } : {}),
              }
            : o
        )
      );
      setSelectedIds((prev) => prev.filter((id) => id !== order.id));
      window.dispatchEvent(new CustomEvent('local_order_updated', {
        detail: { type: 'status_update', oldStatus: order.status, newStatus: 'ໄດ້ຮັບເງິນແລ້ວ' }
      }));
    } catch (err: any) {
      setStatusFeedback({ msg: `ຢືນຢັນຮັບເງິນບໍ່ສຳເລັດ: ${err?.message || 'ກະລຸນາລອງໃໝ່'}`, type: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleBatchConfirmPaid = async () => {
    if (!selectedIds.length) return;
    setBatchUpdating(true);
    setStatusFeedback(null);
    const nowIso = new Date().toISOString();
    const selectedSet = new Set(selectedIds);
    const targets = orders.filter((o) => selectedSet.has(o.id));
    const succeededIds: string[] = [];
    const failedIds: string[] = [];

    try {
      const results = await Promise.allSettled(
        targets.map(async (order) => {
          const updatedItems = (order.items || []).map((it: any) =>
            it?.status === 'ຍົກເລີກອໍເດີ' ? it : { ...it, status: 'ໄດ້ຮັບເງິນແລ້ວ' }
          );
          const nextNotes = resetNotifyTagForStatus(order.notes, 'ໄດ້ຮັບເງິນແລ້ວ');
          const payload: any = {
            status: 'ໄດ້ຮັບເງິນແລ້ວ',
            payment_method: 'ຈ່າຍແລ້ວ',
            status_updated_at: nowIso,
            items: updatedItems,
          };
          if (nextNotes !== order.notes) payload.notes = nextNotes;
          const { error } = await supabase.from('orders').update(payload).eq('id', order.id);
          if (error) throw error;
          return { order, updatedItems, nextNotes };
        })
      );

      const updatedMap = new Map<string, { order: CodOrder; updatedItems: any[]; nextNotes: string | null | undefined }>();
      results.forEach((res, idx) => {
        const oid = targets[idx].id;
        if (res.status === 'fulfilled') {
          succeededIds.push(oid);
          updatedMap.set(oid, res.value);
        } else {
          failedIds.push(oid);
        }
      });

      if (updatedMap.size > 0) {
        setOrders((prev) =>
          prev.map((o) => {
            const hit = updatedMap.get(o.id);
            if (!hit) return o;
            return {
              ...o,
              status: 'ໄດ້ຮັບເງິນແລ້ວ',
              payment_method: 'ຈ່າຍແລ້ວ',
              status_updated_at: nowIso,
              items: hit.updatedItems,
              ...(hit.nextNotes !== undefined ? { notes: hit.nextNotes ?? undefined } : {}),
            };
          })
        );
        updatedMap.forEach(({ order }) => {
          window.dispatchEvent(new CustomEvent('local_order_updated', {
            detail: { type: 'status_update', oldStatus: order.status, newStatus: 'ໄດ້ຮັບເງິນແລ້ວ' }
          }));
        });
      }

      setSelectedIds(failedIds);
      if (failedIds.length > 0) {
        setStatusFeedback({
          msg: `ສຳເລັດ ${succeededIds.length} ລາຍການ, ລົ້ມເຫຼວ ${failedIds.length} ລາຍການ (ຍັງເລືອກລາຍການທີ່ລົ້ມເຫຼວໄວ້ໃຫ້ລອງໃໝ່)`,
          type: 'error',
        });
      } else {
        setStatusFeedback({ msg: `ຢືນຢັນຮັບເງິນ COD ${succeededIds.length} ລາຍການສຳເລັດ`, type: 'success' });
        setTimeout(() => setStatusFeedback(null), 2500);
      }
    } finally {
      setBatchUpdating(false);
    }
  };

  const allChecked =
    filteredOrders.length > 0 && selectedIds.length === filteredOrders.length;

  return (
    <div className="w-full pb-10">
      {/* ── Sleek Sticky Toolbar (OrderList / OrderBills compact aesthetic) ── */}
      {statusFeedback && (
        <div
          className={`mx-2 mb-2 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between gap-2 ${
            statusFeedback.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30'
              : 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
          }`}
        >
          <span>{statusFeedback.msg}</span>
          <button type="button" onClick={() => setStatusFeedback(null)} className="opacity-70 hover:opacity-100 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="sticky top-0 z-30 bg-[var(--background)]/95 dark:bg-slate-900/95 backdrop-blur-xl mx-0 sm:-mx-6 lg:-mx-8 mb-2.5 sm:mb-3 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="bg-white/95 dark:bg-slate-900/95 px-2.5 sm:px-4 py-2 space-y-2">
          {/* Row 1: Checkbox + Search + Refresh + Batch Confirm Paid */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <label
              className="flex items-center justify-center shrink-0 w-8 h-8 sm:w-9 sm:h-9 bg-slate-100/90 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl cursor-pointer"
              title="ເລືອກທັງໝົດ"
            >
              <input
                type="checkbox"
                checked={allChecked}
                onChange={(e) => {
                  if (e.target.checked) setSelectedIds(filteredOrders.map((o) => o.id));
                  else setSelectedIds([]);
                }}
                className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
            </label>

            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່, ເບີ, ບ້ານ, ຂົນສົ່ງ..."
                className="w-full h-8 sm:h-9 pl-8 pr-7 rounded-xl bg-slate-50 dark:bg-slate-800/90 border border-slate-200/90 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-white placeholder-slate-400 outline-none focus:border-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              title="ຣີເຟຣຊ"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-slate-100/90 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 border border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-emerald-500 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            {selectedIds.length > 0 && (
              <button
                type="button"
                disabled={batchUpdating}
                onClick={handleBatchConfirmPaid}
                className="inline-flex items-center gap-1 h-8 sm:h-9 px-2.5 sm:px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-extrabold shadow-xs shrink-0 cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {batchUpdating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>ຮັບເງິນ ({selectedIds.length})</span>
              </button>
            )}
          </div>

          {/* Row 2: Transport Filter Pills + Compact Live COD Total Pill */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: 'ທຸກຂົນສົ່ງ', count: pendingCodOrders.length, dot: '' },
                  {
                    id: 'ອານຸສິດ',
                    label: 'ອານຸສິດ',
                    count: transportCounts.anousith,
                    dot: 'bg-rose-500',
                  },
                  {
                    id: 'ຮຸ່ງອາລຸນ',
                    label: 'ຮຸ່ງອາລຸນ',
                    count: transportCounts.hal,
                    dot: 'bg-sky-500',
                  },
                ] as const
              ).map((tf) => {
                const active = transportFilter === tf.id;
                return (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTransportFilter(tf.id)}
                    className={`h-7 px-2.5 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 transition-all cursor-pointer ${
                      active
                        ? tf.id === 'ອານຸສິດ'
                          ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                          : tf.id === 'ຮຸ່ງອາລຸນ'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                          : 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white shadow-2xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700'
                    }`}
                  >
                    {tf.dot && !active && (
                      <span className={`w-1.5 h-1.5 rounded-full ${tf.dot}`} />
                    )}
                    <span>{tf.label}</span>
                    <span className="tabular-nums opacity-80">({tf.count})</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Live Total COD Chip */}
            <div className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[11.5px] font-black text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
              <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {selectedIds.length > 0
                  ? `ເລືອກ: ₭ ${fmtKip(selectedCodTotal)}`
                  : `ລວມ: ₭ ${fmtKip(filteredCodTotal)}`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Pending COD List (Strictly status === 'ສົ່ງບິນແລ້ວ' & Unpaid) ── */}
      <div className="px-2 sm:px-0">
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
            <span className="text-xs font-bold">ກຳລັງໂຫຼດລາຍການ COD...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="py-16 text-center bg-white/80 dark:bg-slate-900/70 rounded-2xl border border-slate-200/70 dark:border-slate-800">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              ບໍ່ມີລາຍການ COD ຄ້າງຮັບເງິນ
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
            {filteredOrders.slice(0, visibleCount).map((order, idx) => {
              const remaining = getOrderRemaining(order);
              const transport = normalizeTransport(order.transport || order.shipping_company);
              const isAnousith = transport === 'ອານຸສິດ';
              const isHal = transport === 'ຮຸ່ງອາລຸນ';
              const isChecked = selectedIds.includes(order.id);
              const isHighlighted = Boolean(highlightedMap[order.id]);
              const hlCls = getOrderCardHighlightClasses(isHighlighted, isChecked, 'emerald');
              const displayName =
                (order.customer_name || 'ລູກຄ້າທົ່ວໄປ')
                  .replace(/^[^:]*:\s*/, '')
                  .trim() || 'ລູກຄ້າທົ່ວໄປ';
              const rawPhone = cleanField(order.customer_phone) || cleanField(order.phone);
              const formattedPhone = rawPhone ? formatPhoneWithZero(rawPhone) : '';
              const addrParts = [
                cleanField(order.village) ? `ບ.${cleanField(order.village)}` : '',
                cleanField(order.district) ? `ມ.${cleanField(order.district)}` : '',
                cleanField(order.province) === 'ນະຄອນຫຼວງວຽງຈັນ'
                  ? 'ນະຄອນຫຼວງ'
                  : cleanField(order.province),
              ].filter(Boolean);
              const dateLabel = fmtShortDate(order.status_updated_at || order.created_at);

              return (
                <motion.div
                  key={order.id}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => toggleHighlight(order.id, e)}
                  className={`relative overflow-hidden p-2.5 sm:p-3 rounded-2xl border transition-all flex flex-col gap-2 shadow-2xs cursor-pointer ${hlCls.card}`}
                >
                  {isHighlighted && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20 bg-slate-900/[0.06] dark:bg-slate-200/[0.06]"
                    />
                  )}
                  {/* Line 1: Checkbox + Seq + Code + Name + Transport + COD Amount */}
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked)
                            setSelectedIds((prev) => [...prev, order.id]);
                          else setSelectedIds((prev) => prev.filter((id) => id !== order.id));
                        }}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0"
                      />
                      <span className="text-[10.5px] font-mono font-bold text-slate-400 shrink-0">
                        {idx + 1}.
                      </span>
                      <span className="text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-cyan-50 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 shrink-0">
                        {order.id.slice(-6).toUpperCase()}
                      </span>
                      <span className="text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                        {displayName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {transport && (
                        <span
                          className={`text-[12px] sm:text-xs font-black px-2 py-0.5 rounded-lg border ${
                            isAnousith
                              ? 'bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-300/80 dark:border-rose-500/40'
                              : isHal
                              ? 'bg-sky-100/90 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border-sky-300/80 dark:border-sky-500/40'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {transport}
                        </span>
                      )}
                      <span className="text-[13.5px] sm:text-sm font-black font-mono tabular-nums text-orange-600 dark:text-orange-400">
                        {fmtKip(remaining)}₭
                      </span>
                    </div>
                  </div>

                  {/* Line 2: Tap-to-copy Phone + Clear Readable Full Address */}
                  {(formattedPhone || addrParts.length > 0) && (
                    <div className="flex flex-col gap-1.5">
                      {formattedPhone && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(formattedPhone, `phone_${order.id}`)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 font-mono font-extrabold text-[13px] cursor-pointer active:scale-95 shrink-0"
                            title="ແຕະເພື່ອຄັດລອກເບີໂທ"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>{formattedPhone}</span>
                            {copiedId === `phone_${order.id}` && (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                          </button>
                        </div>
                      )}
                      {addrParts.length > 0 && (
                        <div
                          className={`flex items-start gap-1.5 px-2.5 py-1.5 rounded-xl border transition-colors ${hlCls.addressBox}`}
                        >
                          <MapPin className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                          <span className="text-[13.5px] sm:text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug break-words">
                            {addrParts.join(' • ')}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Line 3: Status/Date + Confirm Paid & Jump Actions */}
                  <div className={`flex items-center justify-between gap-2 pt-1.5 border-t ${hlCls.divider}`}>
                    <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 min-w-0">
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-cyan-50/80 dark:bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 font-bold">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-500" />
                        ສົ່ງບິນແລ້ວ
                      </span>
                      {dateLabel && (
                        <span className="font-mono text-slate-400">{dateLabel}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() => handleConfirmPaid(order)}
                        className="inline-flex items-center gap-1 h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-2xs cursor-pointer active:scale-95 disabled:opacity-50"
                      >
                        {updatingId === order.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>ຢືນຢັນຮັບເງິນແລ້ວ</span>
                      </button>

                      {onOpenInList && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenInList(
                              rawPhone || displayName || order.id.slice(-6)
                            )
                          }
                          className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center cursor-pointer active:scale-95"
                          title="ເປີດໃນລາຍການອໍເດີ"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {visibleCount < filteredOrders.length && (
          <div className="flex justify-center pt-4">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + 50)}
              className="px-6 py-2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-xs hover:bg-slate-50 cursor-pointer active:scale-95"
            >
              ໂຫຼດເພີ່ມເຕີມ ({visibleCount} / {filteredOrders.length})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
