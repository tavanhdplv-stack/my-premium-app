'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CheckIcon,
  MinusIcon,
  PlusIcon,
  ScissorsIcon,
  SparklesIcon,
  ExclamationCircleIcon,
} from '@heroicons/react/24/outline';
import { BaseModal } from '../BaseModal';
import { ResilientImage } from '../ResilientImage';
import { CANCELLED_ORDER_STATUS } from '@/app/lib/companyFinance';
import {
  buildSplitOrderPlan,
  getArrivedSplitSelections,
  SplitDepositMode,
  SplitOrderPlan,
} from '@/app/lib/splitOrder';
import { Order, STATUS_META } from './orderListTypes';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';

const fmtKip = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ₭`;

function generateSplitOrderId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SplitOrderModal({
  order,
  isOpen,
  onClose,
  onConfirmSplit,
  canViewCostProfit = true,
}: {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onConfirmSplit: (plan: SplitOrderPlan, newOrderId: string) => Promise<boolean>;
  canViewCostProfit?: boolean;
}) {
  // Stable unique ID generated once per modal session to guarantee idempotency (no duplicate inserts)
  const [newOrderId] = useState<string>(() => generateSplitOrderId());

  // Pre-select arrived items if the bill has a mix of arrived + pending items
  const arrivedPreset = useMemo(() => getArrivedSplitSelections(order), [order]);
  const hasArrivedPreset = Object.keys(arrivedPreset).length > 0;

  const [selections, setSelections] = useState<Record<number, number>>(() => ({
    ...arrivedPreset,
  }));
  const [depositMode, setDepositMode] = useState<SplitDepositMode>('keep_original');
  const [customDepositInput, setCustomDepositInput] = useState<string>('');
  const [markSplitReady, setMarkSplitReady] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);

  const shopSlug = useMemo(() => getCurrentShopSlug(), []);

  const plan = useMemo(
    () =>
      buildSplitOrderPlan({
        order,
        selections,
        depositMode,
        customSplitDeposit: Number(customDepositInput.replace(/[^0-9]/g, '')) || 0,
        newOrderStatusOverride: markSplitReady ? 'ກຽມສົ່ງເຄື່ອງ' : undefined,
        newOrderId,
        shopSlug,
      }),
    [order, selections, depositMode, customDepositInput, markSplitReady, newOrderId, shopSlug]
  );

  const items = Array.isArray(order.items) ? order.items : [];
  const selectedItemCount = Object.values(selections).filter((q) => q > 0).length;
  const displayCustomerName = (order.customer_name || 'ລູກຄ້າທົ່ວໄປ').replace(/^[^:]*:\s*/, '');

  const toggleItem = (idx: number, maxQty: number) => {
    setSelections((prev) => {
      const next = { ...prev };
      if ((next[idx] || 0) > 0) {
        delete next[idx];
      } else {
        next[idx] = maxQty;
      }
      return next;
    });
  };

  const adjustItemQty = (idx: number, delta: number, maxQty: number) => {
    setSelections((prev) => {
      const cur = prev[idx] || 0;
      const nextVal = Math.max(0, Math.min(maxQty, cur + delta));
      const next = { ...prev };
      if (nextVal <= 0) {
        delete next[idx];
      } else {
        next[idx] = nextVal;
      }
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!plan.valid || submittingRef.current || isSubmitting) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const ok = await onConfirmSplit(plan, newOrderId);
      if (ok) {
        onClose();
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-tight truncate">
            ແຍກອໍເດີ (Split Order)
          </div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {displayCustomerName}
            {order.phone ? ` • ${order.phone}` : ''}
          </div>
        </div>
      }
      icon={<ScissorsIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
      maxWidth="max-w-lg"
      maxHeight="max-h-[92vh]"
      width="w-[95vw] sm:w-full"
      bodyClassName="p-3.5 sm:p-4 space-y-3 bg-slate-50/70 dark:bg-slate-900/70"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            ປິດ
          </button>
          <button
            type="button"
            disabled={!plan.valid || isSubmitting}
            onClick={handleConfirm}
            className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-700 hover:to-teal-700 text-white text-xs font-extrabold shadow-md shadow-indigo-500/20 flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>ກຳລັງແຍກບິນ...</span>
              </>
            ) : (
              <>
                <ScissorsIcon className="w-4 h-4 stroke-[2.2]" />
                <span>ຢືນຢັນແຍກອໍເດີ ({plan.valid ? plan.split.activeItemsCount : 0})</span>
              </>
            )}
          </button>
        </div>
      }
    >
      {/* Quick action header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11.5px] font-extrabold text-slate-700 dark:text-slate-200">
          ເລືອກສິນຄ້າທີ່ຈະແຍກໄປບິນໃໝ່ ({selectedItemCount} ລາຍການ)
        </span>
        <div className="flex items-center gap-1.5">
          {hasArrivedPreset && (
            <button
              type="button"
              onClick={() => setSelections({ ...arrivedPreset })}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border border-rose-200/80 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[10.5px] font-extrabold transition-colors cursor-pointer active:scale-95"
            >
              <SparklesIcon className="w-3 h-3" />
              <span>ເລືອກເຄື່ອງມາຮອດແລ້ວ</span>
            </button>
          )}
          {selectedItemCount > 0 && (
            <button
              type="button"
              onClick={() => setSelections({})}
              className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              ລ້າງ
            </button>
          )}
        </div>
      </div>

      {/* Item selection list */}
      <div className="space-y-2 max-h-[34vh] overflow-y-auto pr-0.5">
        {items.map((item, idx) => {
          const isCancelled =
            String(item?.status || '').trim() === CANCELLED_ORDER_STATUS;
          if (isCancelled) return null;

          const maxQty = Math.max(1, Math.floor(Number(item.qty) || 1));
          const selQty = selections[idx] || 0;
          const isSelected = selQty > 0;
          const imgSrc = String(item.imageUrl || item.image_url || '').trim();
          const itemStatus = String(item.status || order.status || 'ຮັບອໍເດີແລ້ວ').trim();
          const statusMeta = STATUS_META.find((s) => s.value === itemStatus);
          const linePrice = Math.max(0, Number(item.price) || 0) * maxQty;
          const lineCost = Math.max(0, Number(item.cost) || 0) * maxQty;

          return (
            <div
              key={item.id || `split-item-${idx}`}
              onClick={() => toggleItem(idx, maxQty)}
              className={`flex items-center gap-2.5 p-2.5 rounded-2xl border transition-all cursor-pointer select-none ${
                isSelected
                  ? 'bg-indigo-50/80 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-500/60 shadow-2xs'
                  : 'bg-white dark:bg-slate-800/80 border-slate-200/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              {/* Checkbox */}
              <div
                className={`w-5 h-5 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600'
                }`}
              >
                {isSelected && <CheckIcon className="w-3.5 h-3.5 stroke-[3]" />}
              </div>

              {/* Thumbnail */}
              <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-700/80 border border-slate-200/70 dark:border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                {imgSrc ? (
                  <ResilientImage
                    src={imgSrc}
                    alt={item.name || 'product'}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                )}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                    {item.name || `ສິນຄ້າ #${idx + 1}`}
                  </p>
                  <span className="px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10px] font-extrabold shrink-0">
                    x{maxQty}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-bold ${
                      statusMeta?.chip || 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${statusMeta?.dot || 'bg-slate-400'}`} />
                    {itemStatus}
                  </span>
                  <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                    {fmtKip(linePrice)}
                  </span>
                  {canViewCostProfit && lineCost > 0 && (
                    <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                      ທຶນ {fmtKip(lineCost)}
                    </span>
                  )}
                </div>
              </div>

              {/* Partial Quantity Stepper (only when item qty > 1 and selected) */}
              {isSelected && maxQty > 1 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-500/40 rounded-xl p-0.5 shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => adjustItemQty(idx, -1, maxQty)}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="ลดจำนวน"
                  >
                    <MinusIcon className="w-3.5 h-3.5" />
                  </button>
                  <span className="min-w-[26px] text-center text-[11px] font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {selQty}/{maxQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustItemQty(idx, 1, maxQty)}
                    disabled={selQty >= maxQty}
                    className="w-6 h-6 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    aria-label="เพิ่มจำนวน"
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* New split bill status shortcut */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
          ສະຖານະບິນໃໝ່:
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMarkSplitReady(false)}
            className={`px-2.5 py-1 rounded-xl text-[10.5px] font-extrabold transition-all cursor-pointer ${
              !markSplitReady
                ? 'bg-slate-800 dark:bg-white text-white dark:text-slate-900 shadow-2xs'
                : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            ຕາມສິນຄ້າ ({plan.valid ? plan.split.status : 'ອັດຕະໂນມັດ'})
          </button>
          <button
            type="button"
            onClick={() => setMarkSplitReady(true)}
            className={`px-2.5 py-1 rounded-xl text-[10.5px] font-extrabold transition-all cursor-pointer ${
              markSplitReady
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
            }`}
          >
            ກຽມສົ່ງເຄື່ອງ
          </button>
        </div>
      </div>

      {/* Deposit Allocation (only when original order has partial deposit > 0) */}
      {plan.originalDeposit > 0 && !plan.isOriginalPaidFull && plan.valid && (
        <div className="p-3 rounded-2xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-500/30 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300">
              ຈັດສັນເງິນມັດຈຳ ({fmtKip(plan.originalDeposit)})
            </span>
            <span className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-300/80">
              ບໍ່ນັບຊ້ຳ
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'keep_original', label: 'ໄວ້ບິນເດີມ' },
                { id: 'move_to_split', label: 'ຍ້າຍໄປບິນໃໝ່' },
                { id: 'custom', label: 'ກຳນົດເອງ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setDepositMode(opt.id);
                  if (opt.id === 'custom' && !customDepositInput) {
                    setCustomDepositInput(String(plan.split.deposit));
                  }
                }}
                className={`py-1.5 px-2 rounded-xl text-[10.5px] font-extrabold transition-all cursor-pointer ${
                  depositMode === opt.id
                    ? 'bg-amber-500 text-white shadow-2xs'
                    : 'bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-200 border border-amber-200/80 dark:border-amber-500/30'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {depositMode === 'custom' && (
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[10.5px] font-bold text-amber-800 dark:text-amber-200 shrink-0">
                ມັດຈຳບິນໃໝ່:
              </span>
              <div className="relative flex-1">
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    customDepositInput
                      ? Number(customDepositInput.replace(/[^0-9]/g, '') || 0).toLocaleString('en-US')
                      : ''
                  }
                  onChange={(e) =>
                    setCustomDepositInput(e.target.value.replace(/[^0-9]/g, ''))
                  }
                  placeholder={`${plan.minSplitDeposit.toLocaleString()} - ${plan.maxSplitDeposit.toLocaleString()}`}
                  className="w-full px-2.5 py-1.5 pr-6 text-xs font-bold text-right tabular-nums bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-600 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-800 dark:text-slate-100"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-amber-600">
                  ₭
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Validation message OR Side-by-side Live Accounting Preview */}
      {!plan.valid ? (
        <div className="flex items-center gap-2 px-3 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 text-amber-800 dark:text-amber-200 text-[11.5px] font-bold">
          <ExclamationCircleIcon className="w-4 h-4 shrink-0 text-amber-500" />
          <span>{plan.error}</span>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {/* Original Bill Preview */}
          <div className="p-2.5 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/90 dark:border-white/10 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-black text-slate-700 dark:text-slate-200">
                ບິນເດີມ
              </span>
              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                {plan.remaining.activeItemsCount} ລາຍການ
              </span>
            </div>
            <div className="space-y-0.5 text-[10.5px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500">ຍອດຂາຍ</span>
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {fmtKip(plan.remaining.totalSales)}
                </span>
              </div>
              {canViewCostProfit && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ຕົ້ນທຶນ</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {fmtKip(plan.remaining.totalCost)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ກຳໄລ</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {fmtKip(plan.remaining.profit)}
                    </span>
                  </div>
                </>
              )}
              {plan.remaining.deposit > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">ມັດຈຳ</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {fmtKip(plan.remaining.deposit)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-slate-100 dark:border-slate-700/80">
                <span className="text-slate-500 font-bold">ຄ້າງຈ່າຍ</span>
                <span
                  className={`font-black ${
                    plan.remaining.remainingBalance > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {plan.remaining.remainingBalance > 0
                    ? fmtKip(plan.remaining.remainingBalance)
                    : 'ຄົບແລ້ວ'}
                </span>
              </div>
            </div>
          </div>

          {/* New Split Bill Preview */}
          <div className="p-2.5 rounded-2xl bg-gradient-to-b from-indigo-50/90 to-teal-50/50 dark:from-indigo-500/15 dark:to-teal-500/10 border border-indigo-200 dark:border-indigo-500/40 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-black text-indigo-800 dark:text-indigo-200">
                ບິນໃໝ່ (ແຍກ)
              </span>
              <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200">
                {plan.split.activeItemsCount} ລາຍການ
              </span>
            </div>
            <div className="space-y-0.5 text-[10.5px] tabular-nums">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">ຍອດຂາຍ</span>
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {fmtKip(plan.split.totalSales)}
                </span>
              </div>
              {canViewCostProfit && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">ຕົ້ນທຶນ</span>
                    <span className="font-bold text-rose-600 dark:text-rose-400">
                      {fmtKip(plan.split.totalCost)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">ກຳໄລ</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {fmtKip(plan.split.profit)}
                    </span>
                  </div>
                </>
              )}
              {plan.split.deposit > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">ມັດຈຳ</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {fmtKip(plan.split.deposit)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1 border-t border-indigo-200/70 dark:border-indigo-500/25">
                <span className="text-slate-600 dark:text-slate-300 font-bold">ຄ້າງຈ່າຍ</span>
                <span
                  className={`font-black ${
                    plan.split.remainingBalance > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {plan.split.remainingBalance > 0
                    ? fmtKip(plan.split.remainingBalance)
                    : 'ຄົບແລ້ວ'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </BaseModal>
  );
}
