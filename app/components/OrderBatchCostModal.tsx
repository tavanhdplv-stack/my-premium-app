'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftIcon,
  ArrowPathIcon,
  CalculatorIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  Cog6ToothIcon,
  FunnelIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  UserIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { BaseModal } from './BaseModal';
import { useBackButton } from '@/app/lib/backStack';
import { ResilientImage } from './ResilientImage';
import {
  BatchAllocationMode,
  BatchCnyAllocationResult,
  BatchItemEntry,
  OrderCostBatch,
  calculateBatchCnyAllocation,
  belongsToCostBatch,
  batchItemTotals,
  getSavedLastCnyRate,
  makeBatchItemKey,
  normalizeOrdererNames,
  saveLastCnyRate,
} from '@/app/lib/orderBatchCost';
import { computeDiscountAmount, parseOrderDiscount } from '@/app/lib/discountUtils';

export interface BatchOrderLike {
  id: string;
  customer_name?: string;
  status?: string;
  notes?: string | null;
  shipping_fee?: number;
  total_expenses?: number;
  items?: Array<{
    id?: string;
    name?: string;
    qty?: number;
    price?: number;
    cost?: number;
    cost_cny?: number;
    _cost_batch_id?: string;
    status?: string;
    image_url?: string;
    imageUrl?: string;
  }>;
}

interface OrderBatchCostModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: BatchOrderLike[];
  batches: OrderCostBatch[];
  initialBatchId: string | null;
  ordererPresets?: string[];
  suggestedOrderers?: string[];
  onSaveOrdererPresets?: (names: string[]) => Promise<void>;
  onSaveDraft: (batch: OrderCostBatch) => Promise<void>;
  onStartNextBatch: (ids: string[]) => Promise<void>;
  onApplyBatchCosts: (
    batch: OrderCostBatch,
    allocation: BatchCnyAllocationResult
  ) => Promise<void>;
  onDeleteBatch: (batchId: string) => Promise<void>;
  onFilterByBatch: (batch: OrderCostBatch) => void;
  onBatchChangeStatus: (batch: OrderCostBatch) => void;
}

function formatKipInput(raw: string): string {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return '';
  return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function parseKipInput(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function parseDecimalInput(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmtNum(n: number): string {
  return Math.round(Number(n) || 0).toLocaleString();
}

function fmtCny(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Number(n.toFixed(2)).toLocaleString();
}

function fmtShortDateTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(-2);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yy} ${hh}:${mi}`;
}

export function OrderBatchCostModal({
  isOpen,
  onClose,
  orders,
  batches,
  initialBatchId,
  ordererPresets = [],
  suggestedOrderers = [],
  onSaveOrdererPresets,
  onSaveDraft,
  onStartNextBatch,
  onApplyBatchCosts,
  onDeleteBatch,
  onFilterByBatch,
  onBatchChangeStatus,
}: OrderBatchCostModalProps) {
  const [activeBatchId, setActiveBatchId] = useState<string | null>(initialBatchId);
  const [batchName, setBatchName] = useState('');
  const [orderedBy, setOrderedBy] = useState('');
  const [mode, setMode] = useState<BatchAllocationMode>('total_kip');
  const [totalKipText, setTotalKipText] = useState('');
  const [rateText, setRateText] = useState('');
  const [cnyTexts, setCnyTexts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<'draft' | 'apply' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [showOrdererSettings, setShowOrdererSettings] = useState(false);
  const [newOrdererInput, setNewOrdererInput] = useState('');
  const [savingPresets, setSavingPresets] = useState(false);
  const [ordererFilter, setOrdererFilter] = useState<string>('ALL');
  const cnyInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastSavedRate = useMemo(() => (isOpen ? getSavedLastCnyRate() : 0), [isOpen]);

  const savedOrdererList = useMemo(
    () => normalizeOrdererNames(ordererPresets),
    [ordererPresets]
  );

  const quickPickOrderers = useMemo(() => {
    const batchOrderers = batches.map((b) => b.orderedBy || '').filter(Boolean);
    return normalizeOrdererNames([
      ...savedOrdererList,
      ...suggestedOrderers,
      ...batchOrderers,
    ]);
  }, [savedOrdererList, suggestedOrderers, batches]);

  const savedOrdererKeySet = useMemo(
    () => new Set(savedOrdererList.map((n) => n.toLowerCase())),
    [savedOrdererList]
  );

  const extraSuggestedOrderers = useMemo(
    () => quickPickOrderers.filter((n) => !savedOrdererKeySet.has(n.toLowerCase())),
    [quickPickOrderers, savedOrdererKeySet]
  );

  const batchFilterOrderers = useMemo(
    () => normalizeOrdererNames(batches.map((b) => b.orderedBy || '').filter(Boolean)),
    [batches]
  );

  const hasUnnamedBatch = useMemo(
    () => batches.some((b) => !b.orderedBy || !b.orderedBy.trim()),
    [batches]
  );

  const visibleBatches = useMemo(() => {
    if (ordererFilter === 'ALL') return batches;
    if (ordererFilter === '__NONE__') {
      return batches.filter((b) => !b.orderedBy || !b.orderedBy.trim());
    }
    const target = ordererFilter.toLowerCase();
    return batches.filter((b) => (b.orderedBy || '').trim().toLowerCase() === target);
  }, [batches, ordererFilter]);

  const handleAddOrdererPreset = async (rawName: string, alsoSelectInEditor = false) => {
    const clean = rawName.trim();
    if (!clean) return;
    if (alsoSelectInEditor) setOrderedBy(clean);
    if (!onSaveOrdererPresets) {
      setNewOrdererInput('');
      return;
    }
    const next = normalizeOrdererNames([...savedOrdererList, clean]);
    setSavingPresets(true);
    try {
      await onSaveOrdererPresets(next);
      setNewOrdererInput('');
    } finally {
      setSavingPresets(false);
    }
  };

  const handleRemoveOrdererPreset = async (nameToRemove: string) => {
    if (!onSaveOrdererPresets) return;
    const target = nameToRemove.toLowerCase();
    const next = savedOrdererList.filter((n) => n.toLowerCase() !== target);
    setSavingPresets(true);
    try {
      await onSaveOrdererPresets(next);
    } finally {
      setSavingPresets(false);
    }
  };

  const orderMap = useMemo(() => {
    const m = new Map<string, BatchOrderLike>();
    for (const o of orders) m.set(o.id, o);
    return m;
  }, [orders]);

  useEffect(() => {
    if (isOpen) {
      setActiveBatchId(initialBatchId);
      setConfirmDeleteId(null);
      setSelectedBatchIds([]);
      setShowOrdererSettings(false);
      setNewOrdererInput('');
      setOrdererFilter('ALL');
    }
  }, [isOpen, initialBatchId]);

  // Mobile hardware Back button: step back from View 2 (CNY editor) to View 1 (batch list)
  useBackButton(
    isOpen && Boolean(activeBatchId) && activeBatchId !== initialBatchId,
    () => {
      setActiveBatchId(null);
      setShowOrdererSettings(false);
    }
  );

  const toggleSelectBatch = (batchId: string) => {
    setSelectedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId]
    );
  };

  const selectedBatchIdSet = useMemo(() => new Set(selectedBatchIds), [selectedBatchIds]);

  const selectedSummary = useMemo(() => {
    let count = 0;
    let totalKip = 0;
    let totalCny = 0;
    const orderIds = new Set<string>();
    let totalItems = 0;
    let unpricedCount = 0;

    for (const b of batches) {
      if (!selectedBatchIdSet.has(b.id)) continue;
      count += 1;
      const kip = Number(b.totalKip) || 0;
      totalKip += kip;
      if (!(b.appliedAt && kip > 0)) unpricedCount += 1;

      const liveOrders = b.orderIds
        .map((id) => orderMap.get(id))
        .filter((o): o is BatchOrderLike => Boolean(o && o.status !== 'ຍົກເລີກອໍເດີ'));
      const totals = batchItemTotals(b, liveOrders);
      totals.orderIds.forEach(id => orderIds.add(id));
      totalItems += totals.count;
      totalCny += totals.cny;
    }

    return { count, totalKip, totalCny, totalOrders: orderIds.size, totalItems, unpricedCount };
  }, [batches, selectedBatchIdSet, orderMap]);

  const activeBatch = useMemo(
    () => (activeBatchId ? batches.find((b) => b.id === activeBatchId) || null : null),
    [activeBatchId, batches]
  );

  // Build flat list of active items across all orders in the selected batch
  const allRows = useMemo(() => {
    if (!activeBatch) return [];
    const list: Array<{
      key: string;
      orderId: string;
      customerName: string;
      itemIndex: number;
      name: string;
      qty: number;
      existingCostKip: number;
      included: boolean;
      sale: number;
      imageUrl?: string;
    }> = [];

    for (const oid of activeBatch.orderIds) {
      const order = orderMap.get(oid);
      if (!order || order.status === 'ຍົກເລີກອໍເດີ') continue;
      const cleanCustomer = String(order.customer_name || '')
        .replace(/^[^:]*:\s*/, '')
        .trim();
      const items = Array.isArray(order.items) ? order.items : [];
      const subtotal = items.reduce((sum, it) => !it || it.status === 'ຍົກເລີກອໍເດີ'
        ? sum : sum + (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1), 0);
      const discount = computeDiscountAmount(subtotal, parseOrderDiscount(order.notes));
      let running = 0;
      let previous = 0;
      items.forEach((it, idx) => {
        if (!it || it.status === 'ຍົກເລີກອໍເດີ') return;
        const key = makeBatchItemKey(oid, idx);
        running += (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1);
        const net = subtotal > 0 ? Math.round(running * (subtotal - discount) / subtotal) : 0;
        const sale = net - previous;
        previous = net;
        list.push({
          key,
          sale,
          included: belongsToCostBatch(activeBatch, key, it),
          orderId: oid,
          customerName: cleanCustomer || 'ລູກຄ້າທົ່ວໄປ',
          itemIndex: idx,
          name: it.name || `ສິນຄ້າ #${idx + 1}`,
          qty: Math.max(1, Number(it.qty) || 1),
          existingCostKip: Math.max(0, Number(it.cost) || 0),
          imageUrl: it.image_url || it.imageUrl,
        });
      });
    }
    return list;
  }, [activeBatch, orderMap]);

  const flatItems = useMemo(() => allRows.filter(row => row.included), [allRows]);
  const pendingOrders = Array.from(new Set(allRows.filter(row => !row.existingCostKip).map(row => row.orderId)));

  // Hydrate editor form when switching into a batch
  useEffect(() => {
    if (!activeBatch) return;
    setBatchName(activeBatch.name || 'ຮອບສັ່ງຊື້');
    setOrderedBy(activeBatch.orderedBy || '');
    const nextMode: BatchAllocationMode = activeBatch.mode === 'rate' ? 'rate' : 'total_kip';
    setMode(nextMode);
    setTotalKipText(activeBatch.totalKip > 0 ? formatKipInput(String(Math.round(activeBatch.totalKip))) : '');
    setRateText(activeBatch.cnyRate > 0 ? String(Number(activeBatch.cnyRate.toFixed(2))) : '');

    const initialCny: Record<string, string> = {};
    for (const row of flatItems) {
      const savedFromBatch = activeBatch.itemCnyMap?.[row.key];
      const val = savedFromBatch || 0;
      initialCny[row.key] = val > 0 ? String(val) : '';
    }
    setCnyTexts(initialCny);
  }, [activeBatch?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const entries: BatchItemEntry[] = useMemo(
    () =>
      flatItems.map((row) => ({
        key: row.key,
        orderId: row.orderId,
        itemIndex: row.itemIndex,
        qty: row.qty,
        cnyUnit: parseDecimalInput(cnyTexts[row.key] || ''),
      })),
    [flatItems, cnyTexts]
  );

  const allocation = useMemo(
    () =>
      calculateBatchCnyAllocation({
        entries,
        totalKipInput: parseKipInput(totalKipText),
        rateInput: parseDecimalInput(rateText),
        mode,
      }),
    [entries, totalKipText, rateText, mode]
  );

  const totalBatchSales = flatItems.reduce((sum, row) =>
    sum + (allocation.byKey[row.key]?.cnyUnit > 0 ? row.sale : 0), 0);

  const filledItemCount = useMemo(
    () => entries.filter((e) => e.cnyUnit > 0).length,
    [entries]
  );

  const buildUpdatedBatchObject = (markApplied: boolean): OrderCostBatch | null => {
    if (!activeBatch) return null;
    const itemCnyMap: Record<string, number> = {};
    for (const e of entries) {
      if (e.cnyUnit > 0) itemCnyMap[e.key] = e.cnyUnit;
    }
    const nowIso = new Date().toISOString();
    const rateToSave =
      allocation.effectiveRate > 0
        ? Math.round(allocation.effectiveRate * 100) / 100
        : parseDecimalInput(rateText);
    if (rateToSave > 0) saveLastCnyRate(rateToSave);

    const cleanOrderedBy = orderedBy.trim();
    return {
      ...activeBatch,
      name: batchName.trim() || activeBatch.name || 'ຮອບສັ່ງຊື້',
      orderedBy: cleanOrderedBy || undefined,
      updatedAt: nowIso,
      mode,
      totalKip:
        allocation.effectiveTotalKip > 0
          ? allocation.effectiveTotalKip
          : parseKipInput(totalKipText),
      cnyRate: rateToSave,
      itemCnyMap,
      appliedAt: markApplied ? nowIso : activeBatch.appliedAt,
    };
  };

  const handleSaveDraftClick = async () => {
    const updated = buildUpdatedBatchObject(false);
    if (!updated) return;
    setSaving('draft');
    try {
      await onSaveDraft(updated);
    } finally {
      setSaving(null);
    }
  };

  const handleApplyClick = async () => {
    const updated = buildUpdatedBatchObject(true);
    if (!updated) return;
    setSaving('apply');
    try {
      await onApplyBatchCosts(updated, allocation);
      onClose();
    } finally {
      setSaving(null);
    }
  };

  if (!isOpen) return null;

  const canApply =
    allocation.totalCny > 0 && allocation.effectiveTotalKip > 0 && saving === null;
  const estProfit = totalBatchSales - allocation.allocatedTotalKip;
  const trimmedOrderedBy = orderedBy.trim();
  const canSaveTypedOrderer =
    Boolean(trimmedOrderedBy) &&
    Boolean(onSaveOrdererPresets) &&
    !savedOrdererKeySet.has(trimmedOrderedBy.toLowerCase());

  const renderOrdererSettingsCard = (selectOnAdd: boolean) => (
    <div className="p-3 rounded-2xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/90 dark:border-amber-500/30 flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Cog6ToothIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span className="text-xs font-black text-amber-900 dark:text-amber-200 truncate">
            ຕັ້ງຄ່າລາຍຊື່ຜູ້ສັ່ງຊື້ (ແອັດມິນ)
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowOrdererSettings(false)}
          className="text-[11px] font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 px-2 py-0.5 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          ປິດ
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={newOrdererInput}
          onChange={(e) => setNewOrdererInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleAddOrdererPreset(newOrdererInput, selectOnAdd);
            }
          }}
          placeholder="ເພີ່ມຊື່ແອັດມິນ ເຊັ່ນ: ນໍ້າຝົນ, ຕາວັນ..."
          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-500/30 text-slate-800 dark:text-white outline-none focus:border-amber-500"
        />
        <button
          type="button"
          disabled={!newOrdererInput.trim() || savingPresets}
          onClick={() => void handleAddOrdererPreset(newOrdererInput, selectOnAdd)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] disabled:opacity-45 cursor-pointer shrink-0 shadow-2xs"
        >
          <PlusIcon className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>{savingPresets ? '...' : 'ເພີ່ມ'}</span>
        </button>
      </div>

      {savedOrdererList.length > 0 ? (
        <div className="flex items-center gap-1.5 flex-wrap">
          {savedOrdererList.map((name) => {
            const isActive =
              selectOnAdd && trimmedOrderedBy.toLowerCase() === name.toLowerCase();
            return (
              <span
                key={name}
                className={`inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                  isActive
                    ? 'bg-amber-500 text-white border-amber-500'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-amber-200/80 dark:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (selectOnAdd) setOrderedBy(name);
                  }}
                  className={`inline-flex items-center gap-1 ${selectOnAdd ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <UserIcon className="w-3 h-3 shrink-0" />
                  <span>{name}</span>
                </button>
                {onSaveOrdererPresets && (
                  <button
                    type="button"
                    disabled={savingPresets}
                    onClick={() => void handleRemoveOrdererPreset(name)}
                    className={`w-4 h-4 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                      isActive
                        ? 'hover:bg-amber-600 text-white/90'
                        : 'hover:bg-rose-100 dark:hover:bg-rose-500/20 text-slate-400 hover:text-rose-500'
                    }`}
                    title={`ລຶບ "${name}"`}
                  >
                    <XMarkIcon className="w-3 h-3 stroke-[2.5]" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      ) : (
        <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
          ຍັງບໍ່ມີລາຍຊື່ທີ່ບັນທຶກໄວ້ — ເພີ່ມຊື່ແອັດມິນໄວ້ເພື່ອກົດເລືອກໄດ້ໄວໃນທຸກຮອບສັ່ງ
        </p>
      )}

      {extraSuggestedOrderers.length > 0 && onSaveOrdererPresets && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-amber-200/60 dark:border-amber-500/20">
          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
            ແນະນຳຈາກພະນັກງານ:
          </span>
          {extraSuggestedOrderers.map((name) => (
            <button
              key={name}
              type="button"
              disabled={savingPresets}
              onClick={() => void handleAddOrdererPreset(name, selectOnAdd)}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-white/80 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-dashed border-amber-300 dark:border-amber-500/40 cursor-pointer"
            >
              <PlusIcon className="w-2.5 h-2.5 stroke-[2.5]" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={activeBatch ? 'max-w-2xl' : 'max-w-xl'}
      maxHeight="max-h-[92vh]"
      width="w-[96vw] sm:w-full"
      bodyClassName="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900 flex flex-col gap-3"
      title={
        activeBatch ? (
          <div className="flex items-center justify-between gap-2 min-w-0 w-full pr-1">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setActiveBatchId(null);
                  setShowOrdererSettings(false);
                }}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-200 shrink-0 cursor-pointer"
                title="ກັບໄປລາຍການໝວດໝູ່"
              >
                <ArrowLeftIcon className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <span className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate block">
                  📦 ໃສ່ຕົ້ນທຶນຢວນ (¥ → ₭)
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {new Set(flatItems.map(row => row.orderId)).size} ອໍເດີ • {flatItems.length} ລາຍການສິນຄ້າ
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowOrdererSettings((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition-colors shrink-0 cursor-pointer ${
                showOrdererSettings
                  ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300'
              }`}
              title="ຕັ້ງຄ່າລາຍຊື່ຜູ້ສັ່ງຊື້ (ແອັດມິນ)"
            >
              <Cog6ToothIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">ຕັ້ງຄ່າຜູ້ສັ່ງ</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 w-full pr-1">
            <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              📦 ໝວດໝູ່ຮອບສັ່ງຊື້ ({batches.length})
            </span>
            <button
              type="button"
              onClick={() => setShowOrdererSettings((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition-colors shrink-0 cursor-pointer ${
                showOrdererSettings
                  ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-amber-50 dark:hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300'
              }`}
              title="ຕັ້ງຄ່າລາຍຊື່ຜູ້ສັ່ງຊື້ (ແອັດມິນ)"
            >
              <Cog6ToothIcon className="w-3.5 h-3.5 shrink-0" />
              <span>ຕັ້ງຄ່າຜູ້ສັ່ງ</span>
            </button>
          </div>
        )
      }
      footer={
        activeBatch ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 w-full">
            <button
              type="button"
              disabled={saving !== null}
              onClick={handleSaveDraftClick}
              className="px-3.5 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer disabled:opacity-50"
            >
              {saving === 'draft' ? 'ກຳລັງບັນທຶກ...' : '💾 ບັນທຶກຮ່າງໄວ້ໃສ່ທີຫຼັງ'}
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={handleApplyClick}
              className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 active:scale-[0.99] shadow-md shadow-teal-500/25 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {saving === 'apply'
                ? 'ກຳລັງບັນທຶກຕົ້ນທຶນ...'
                : `✅ ບັນທຶກຕົ້ນທຶນ ${filledItemCount} ລາຍການ (${fmtNum(allocation.allocatedTotalKip)} ₭)`}
            </button>
          </div>
        ) : selectedSummary.count > 0 ? (
          <div className="w-full flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-xs font-black text-teal-700 dark:text-teal-300">
                  <CalculatorIcon className="w-4 h-4 shrink-0" />
                  <span>ລວມ {selectedSummary.count} ຮອບ</span>
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  ({selectedSummary.totalOrders} ອໍເດີ • {selectedSummary.totalItems} ລາຍການ)
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-0.5">
                {selectedSummary.totalCny > 0 && (
                  <span className="text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300">
                    ລວມຢວນ: {fmtCny(selectedSummary.totalCny)} ¥
                  </span>
                )}
                {selectedSummary.unpricedCount > 0 && (
                  <span className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                    • {selectedSummary.unpricedCount} ຮອບຍັງບໍ່ໃສ່ຕົ້ນທຶນ
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider leading-none">
                  ຍອດລວມກີບ
                </span>
                <span className="text-base sm:text-lg font-black font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {fmtNum(selectedSummary.totalKip)} <span className="text-xs font-sans">₭</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBatchIds([])}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                ລ້າງ
              </button>
            </div>
          </div>
        ) : undefined
      }
    >
      {!activeBatch ? (
        /* ── VIEW 1: BATCHES LIST ── */
        <div className="flex flex-col gap-2.5 max-h-[70vh] overflow-y-auto pr-0.5">
          {showOrdererSettings && renderOrdererSettingsCard(false)}

          {batches.length > 0 && batchFilterOrderers.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap px-0.5">
              <button
                type="button"
                onClick={() => setOrdererFilter('ALL')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                  ordererFilter === 'ALL'
                    ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-white'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                ທັງໝົດ ({batches.length})
              </button>
              {batchFilterOrderers.map((name) => {
                const count = batches.filter(
                  (b) => (b.orderedBy || '').trim().toLowerCase() === name.toLowerCase()
                ).length;
                const active = ordererFilter.toLowerCase() === name.toLowerCase();
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setOrdererFilter(active ? 'ALL' : name)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : 'bg-amber-50/70 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100/80'
                    }`}
                  >
                    <UserIcon className="w-3 h-3 shrink-0" />
                    <span>{name}</span>
                    <span className="opacity-75">({count})</span>
                  </button>
                );
              })}
              {hasUnnamedBatch && (
                <button
                  type="button"
                  onClick={() =>
                    setOrdererFilter(ordererFilter === '__NONE__' ? 'ALL' : '__NONE__')
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                    ordererFilter === '__NONE__'
                      ? 'bg-slate-600 text-white border-slate-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  ຍັງບໍ່ລະບຸ
                </button>
              )}
            </div>
          )}

          {visibleBatches.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-teal-50/70 dark:bg-teal-500/10 border border-teal-200/70 dark:border-teal-500/25 text-xs">
              <div className="flex items-center gap-1.5 text-teal-800 dark:text-teal-200 font-bold min-w-0">
                <CalculatorIcon className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <span className="truncate">
                  ກົດເລືອກຮອບສັ່ງຊື້ ເພື່ອບວກລວມຍອດເງິນອັດຕະໂນມັດ
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const visibleIds = visibleBatches.map((b) => b.id);
                  const allVisibleSelected =
                    visibleIds.length > 0 &&
                    visibleIds.every((id) => selectedBatchIdSet.has(id));
                  setSelectedBatchIds(allVisibleSelected ? [] : visibleIds);
                }}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 hover:bg-teal-100/70 dark:hover:bg-slate-700 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 text-[11px] font-extrabold shrink-0 cursor-pointer"
              >
                {visibleBatches.every((b) => selectedBatchIdSet.has(b.id))
                  ? 'ລ້າງທັງໝົດ'
                  : 'ເລືອກທັງໝົດ'}
              </button>
            </div>
          )}

          {batches.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-2xl bg-white dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-700">
              <div className="text-3xl mb-2">📦</div>
              <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                ຍັງບໍ່ມີໝວດໝູ່ຮອບສັ່ງຊື້
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
                ຕິກເລືອກຫຼາຍອໍເດີໃນໜ້າລາຍການ ແລ້ວກົດປຸ່ມ{' '}
                <strong className="text-teal-600 dark:text-teal-400">“ຈັດໝວດໝູ່ / ຕົ້ນທຶນ ¥”</strong>{' '}
                ເພື່ອມັດລວມເປັນຮອບສັ່ງດຽວ ແລ້ວຄ່ອຍມາໃສ່ລາຄາຢວນ ແລະ ຍອດກີບລວມພາຍຫຼັງໄດ້ເລີຍ
              </p>
            </div>
          ) : (
            visibleBatches.map((b) => {
              const liveOrders = b.orderIds
                .map((id) => orderMap.get(id))
                .filter((o): o is BatchOrderLike => Boolean(o && o.status !== 'ຍົກເລີກອໍເດີ'));
              const { count: itemCount, cny: totalCny, orderIds } = batchItemTotals(b, liveOrders);
              const isApplied = Boolean(b.appliedAt && b.totalKip > 0);
              const isSelected = selectedBatchIdSet.has(b.id);

              return (
                <div
                  key={b.id}
                  onClick={() => toggleSelectBatch(b.id)}
                  className={`p-3 sm:p-3.5 rounded-2xl border shadow-2xs flex flex-col gap-2.5 cursor-pointer transition-all select-none ${
                    isSelected
                      ? 'bg-teal-50/55 dark:bg-teal-500/10 border-teal-500 ring-2 ring-teal-500/20'
                      : 'bg-white dark:bg-slate-800/90 border-slate-200/80 dark:border-slate-700/80 hover:border-teal-300 dark:hover:border-teal-500/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center border-2 transition-all shrink-0 ${
                          isSelected
                            ? 'bg-teal-500 border-teal-500 text-white shadow-2xs'
                            : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-transparent'
                        }`}
                        aria-hidden="true"
                      >
                        <CheckIcon className="w-3 h-3 stroke-[3]" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                            {b.name}
                          </h4>
                          {b.orderedBy && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30"
                              title="ແອັດມິນຜູ້ສັ່ງເຄື່ອງລ໊ອດນີ້"
                            >
                              <UserIcon className="w-2.5 h-2.5 shrink-0" />
                              <span>{b.orderedBy}</span>
                            </span>
                          )}
                          {b.status && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                              {b.status}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {orderIds.size} ອໍເດີ • {itemCount} ລາຍການ • {fmtShortDateTime(b.createdAt)}
                        </p>
                      </div>
                    </div>
                    {isApplied ? (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30 shrink-0">
                        <CheckCircleIcon className="w-3.5 h-3.5" />
                        <span>{fmtNum(b.totalKip)} ₭</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-extrabold px-2 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 shrink-0">
                        <ClockIcon className="w-3.5 h-3.5" />
                        <span>ລໍຖ້າໃສ່ຕົ້ນທຶນ ¥</span>
                      </span>
                    )}
                  </div>

                  {b.totalKip > 0 && b.cnyRate > 0 && (
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/50 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2">
                      <span>ລວມຢວນ: {fmtCny(totalCny)} ¥</span>
                      <span>ເລດ: 1 ¥ ≈ {fmtNum(b.cnyRate)} ₭</span>
                    </div>
                  )}

                  <div
                    className="flex items-center gap-1.5 flex-wrap pt-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveBatchId(b.id)}
                      className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold text-white bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 active:scale-[0.98] cursor-pointer shadow-xs"
                    >
                      <PencilSquareIcon className="w-3.5 h-3.5" />
                      <span>{isApplied ? 'ແກ້ໄຂຕົ້ນທຶນ ¥' : 'ໃສ່ຕົ້ນທຶນ ¥ → ₭'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!itemCount}
                      onClick={() => {
                        onFilterByBatch(b);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 cursor-pointer"
                      title="ກອງເບິ່ງສະເພາະອໍເດີໃນໝວດໝູ່ນີ້"
                    >
                      <FunnelIcon className="w-3.5 h-3.5" />
                      <span>ເບິ່ງອໍເດີ</span>
                    </button>
                    <button
                      type="button"
                      disabled={!itemCount}
                      onClick={() => {
                        onClose();
                        onBatchChangeStatus({ ...b, orderIds: [...orderIds] });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-500/30 cursor-pointer"
                      title="ປ່ຽນສະຖານະທຸກອໍເດີໃນໝວດໝູ່ນີ້ພ້ອມກັນ"
                    >
                      <ArrowPathIcon className="w-3.5 h-3.5" />
                      <span>ປ່ຽນສະຖານະ</span>
                    </button>
                    {confirmDeleteId === b.id ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await onDeleteBatch(b.id);
                          setSelectedBatchIds((prev) => prev.filter((id) => id !== b.id));
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-2 rounded-xl text-xs font-extrabold bg-rose-500 text-white hover:bg-rose-600 cursor-pointer"
                      >
                        ຢືນຢັນລຶບ?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(b.id)}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                        title="ລຶບໝວດໝູ່ນີ້ (ບໍ່ລຶບອໍເດີ)"
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ── VIEW 2: SINGLE-PAGE CNY COST SHEET ── */
        <div className="flex flex-col gap-3">
          {showOrdererSettings && renderOrdererSettingsCard(true)}

          {activeBatch.appliedAt && pendingOrders.length > 0 && (
            <button type="button" disabled={saving !== null}
              className="rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white"
              onClick={() => onStartNextBatch(pendingOrders)}>
              + ແຍກລາຍການທີ່ຍັງບໍ່ມີຕົ້ນທຶນໄປຮອບໃໝ່
            </button>
          )}
          {!activeBatch.appliedAt && allRows.length > flatItems.length && (
            <p className="rounded-xl bg-teal-50 dark:bg-teal-950 p-3 text-xs font-bold text-teal-800 dark:text-teal-200">
              ມີຕົ້ນທຶນແລ້ວ {allRows.length - flatItems.length} ລາຍການ · ຄິດສະເພາະ {flatItems.length} ລາຍການທີ່ເຫຼືອ
            </p>
          )}

          {/* Batch Name + Orderer + Conversion Controls */}
          <div className="p-3 sm:p-3.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 shadow-2xs flex flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0 w-[56px]">
                ຊື່ໝວດໝູ່:
              </label>
              <input
                type="text"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder="ເຊັ່ນ ຮອບສັ່ງ 01/12 #1"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-teal-500"
              />
            </div>

            {/* Orderer / Admin Selector */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0 w-[56px]">
                  ຜູ້ສັ່ງຊື້:
                </label>
                <div className="relative flex-1 min-w-0">
                  <UserIcon className="w-3.5 h-3.5 text-amber-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={orderedBy}
                    onChange={(e) => setOrderedBy(e.target.value)}
                    placeholder="ລະບຸຊື່ແອັດມິນຜູ້ສັ່ງລ໊ອດນີ້..."
                    className="w-full pl-7 pr-7 py-1.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-50/40 dark:bg-slate-900 border border-amber-200/80 dark:border-slate-700 text-slate-800 dark:text-white outline-none focus:border-amber-500"
                  />
                  {orderedBy && (
                    <button
                      type="button"
                      onClick={() => setOrderedBy('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                      title="ລ້າງຊື່ຜູ້ສັ່ງ"
                    >
                      <XMarkIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {canSaveTypedOrderer && (
                  <button
                    type="button"
                    disabled={savingPresets}
                    onClick={() => void handleAddOrdererPreset(trimmedOrderedBy, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold text-white bg-amber-500 hover:bg-amber-600 active:scale-[0.98] shrink-0 cursor-pointer shadow-2xs"
                    title="ບັນທຶກຊື່ນີ້ໄວ້ໃນລາຍຊື່ຜູ້ສັ່ງ"
                  >
                    <PlusIcon className="w-3 h-3 stroke-[2.5]" />
                    <span>ບັນທຶກຊື່</span>
                  </button>
                )}
              </div>

              {quickPickOrderers.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pl-[64px]">
                  {quickPickOrderers.map((name) => {
                    const isSelectedOrderer =
                      trimmedOrderedBy.toLowerCase() === name.toLowerCase();
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => setOrderedBy(isSelectedOrderer ? '' : name)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                          isSelectedOrderer
                            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                            : 'bg-amber-50/60 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100/80 dark:hover:bg-amber-500/20'
                        }`}
                      >
                        <UserIcon className="w-2.5 h-2.5 shrink-0" />
                        <span>{name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Primary: Actual Total Kip Paid */}
              <div
                className={`p-2.5 rounded-xl border transition-all ${
                  mode === 'total_kip'
                    ? 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/40'
                    : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300">
                    💵 ຍອດເງິນກີບລວມທີ່ໂອນຈິງ (₭)
                  </span>
                  {mode === 'total_kip' && (
                    <span className="text-[9.5px] font-black px-1.5 py-0.5 rounded bg-emerald-500 text-white">
                      ຫຼັກ
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={
                      mode === 'total_kip'
                        ? totalKipText
                        : allocation.effectiveTotalKip > 0
                        ? formatKipInput(String(allocation.effectiveTotalKip))
                        : ''
                    }
                    onChange={(e) => {
                      setMode('total_kip');
                      setTotalKipText(formatKipInput(e.target.value));
                    }}
                    placeholder="ເຊັ່ນ 950,000"
                    className="w-full px-3 py-2 pr-8 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 text-sm sm:text-base font-black font-mono tabular-nums text-slate-900 dark:text-white outline-none focus:border-emerald-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                    ₭
                  </span>
                </div>
              </div>

              {/* Linked: Effective / Manual CNY Rate */}
              <div
                className={`p-2.5 rounded-xl border transition-all ${
                  mode === 'rate'
                    ? 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300 dark:border-amber-500/40'
                    : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300">
                    🇨🇳 ເລດຢວນ (1 ¥ = ? ₭)
                  </span>
                  {mode === 'total_kip' && allocation.effectiveRate > 0 ? (
                    <span className="text-[10px] font-bold text-teal-600 dark:text-teal-400">
                      ຄຳນວນອັດຕະໂນມັດ
                    </span>
                  ) : lastSavedRate > 0 && !rateText && !totalKipText ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('rate');
                        setRateText(String(lastSavedRate));
                      }}
                      className="text-[10px] font-bold text-amber-600 dark:text-amber-400 underline cursor-pointer"
                    >
                      ໃຊ້ເລດເກົ່າ ({fmtNum(lastSavedRate)})
                    </button>
                  ) : null}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={
                      mode === 'rate'
                        ? rateText
                        : allocation.effectiveRate > 0
                        ? String(Number(allocation.effectiveRate.toFixed(2)))
                        : rateText
                    }
                    onChange={(e) => {
                      const raw = e.target.value.replace(/,/g, '');
                      if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                        setMode('rate');
                        setRateText(raw);
                      }
                    }}
                    placeholder="ເຊັ່ນ 3150"
                    className="w-full px-3 py-2 pr-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm sm:text-base font-black font-mono tabular-nums text-slate-900 dark:text-white outline-none focus:border-amber-500"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
                    ₭/¥
                  </span>
                </div>
              </div>
            </div>

            {/* Live Summary Strip */}
            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <div className="px-2.5 py-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/20">
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 block">
                  ລວມຢວນ ({filledItemCount}/{flatItems.length})
                </span>
                <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-amber-800 dark:text-amber-200">
                  {fmtCny(allocation.totalCny)} ¥
                </span>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700">
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
                  ຍອດຂາຍລວມ
                </span>
                <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-slate-800 dark:text-slate-100">
                  {fmtNum(totalBatchSales)} ₭
                </span>
              </div>
              <div className="px-2.5 py-1.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20">
                <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
                  ກຳໄລຮອບນີ້
                </span>
                <span
                  className={`text-xs sm:text-sm font-black font-mono tabular-nums ${
                    estProfit >= 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {estProfit >= 0 ? '+' : ''}
                  {fmtNum(estProfit)} ₭
                </span>
              </div>
            </div>
          </div>

          {/* Item Rows: Fast Single-Page CNY Input */}
          <div className="flex flex-col gap-2 max-h-[44vh] overflow-y-auto pr-0.5">
            {flatItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
                ບໍ່ພົບລາຍການສິນຄ້າທີ່ເຄື່ອນໄຫວໃນໝວດໝູ່ນີ້
              </div>
            ) : (
              flatItems.map((row, idx) => {
                const alloc = allocation.byKey[row.key];
                const kipUnit = alloc?.kipUnit || 0;
                const lineKip = alloc?.lineKip || 0;
                const lineSales = row.sale;
                const lineProfit = lineSales - lineKip;

                return (
                  <div
                    key={row.key}
                    className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80"
                  >
                    {row.imageUrl ? (
                      <ResilientImage
                        src={row.imageUrl}
                        alt={row.name}
                        iconClassName="w-4 h-4"
                        className="w-11 h-11 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs font-extrabold text-slate-400 shrink-0">
                        #{idx + 1}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 truncate">
                          {row.name}
                        </p>
                        {row.qty > 1 && (
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300 shrink-0">
                            x{row.qty}
                          </span>
                        )}
                      </div>
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {row.customerName} • ຂາຍ {fmtNum(lineSales)} ₭
                      </p>
                      {kipUnit > 0 ? (
                        <p className="text-[10.5px] font-bold mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span className="text-teal-700 dark:text-teal-300 font-mono">
                            → {fmtNum(lineKip)} ₭{row.qty > 1 ? ` (${fmtNum(kipUnit)}/ຊິ້ນ)` : ''}
                          </span>
                          <span
                            className={`font-mono ${
                              lineProfit >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-500 dark:text-rose-400'
                            }`}
                          >
                            ({lineProfit >= 0 ? '+' : ''}
                            {fmtNum(lineProfit)})
                          </span>
                        </p>
                      ) : row.existingCostKip > 0 ? (
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          ຕົ້ນທຶນເກົ່າ: {fmtNum(row.existingCostKip * row.qty)} ₭
                        </p>
                      ) : null}
                    </div>

                    <div className="relative w-24 sm:w-28 shrink-0">
                      <input
                        ref={(el) => {
                          cnyInputRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="decimal"
                        value={cnyTexts[row.key] || ''}
                        placeholder="0 ¥"
                        onChange={(e) => {
                          const raw = e.target.value.replace(/,/g, '');
                          if (raw === '' || /^\d*\.?\d*$/.test(raw)) {
                            setCnyTexts((prev) => ({ ...prev, [row.key]: raw }));
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const nextEl = cnyInputRefs.current[idx + 1];
                            if (nextEl) {
                              nextEl.focus();
                              nextEl.select();
                            }
                          }
                        }}
                        className="w-full pl-2.5 pr-6 py-2 rounded-xl bg-amber-50/60 dark:bg-slate-900 border border-amber-200/90 dark:border-slate-700 text-right font-mono font-black text-sm text-slate-900 dark:text-white outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15"
                      />
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-amber-600 dark:text-amber-400 pointer-events-none">
                        ¥
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </BaseModal>
  );
}
