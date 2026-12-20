'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { ResilientImage } from '../ResilientImage';
import { BaseModal } from '../BaseModal';
import { Order, fmtNum, formatDate } from './orderListTypes';

export function formatMoneyInput(val: string | number): string {
  if (val === '' || val === null || val === undefined) return '';
  const str = String(val);
  if (str === '-') return '-';
  const parts = str.split('.');
  const intPart = parts[0];
  const decPart = parts.length > 1 ? '.' + parts[1] : '';
  let formattedInt = intPart;
  if (/^-?\d+$/.test(intPart)) {
    formattedInt = BigInt(intPart).toLocaleString('en-US');
  }
  return formattedInt + decPart;
}

export const InlineMoneyInput = React.memo(function InlineMoneyInput({
  orderId,
  value,
  onSave,
  emptyIcon,
  emptyLabel,
  filledPrefix,
  emptyClass,
  filledClass,
  title,
  compact = false,
}: {
  orderId: string;
  value: number;
  onSave: (id: string, val: number) => void;
  emptyIcon: string;
  emptyLabel: string;
  filledPrefix: string;
  emptyClass: string;
  filledClass: string;
  title: string;
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [local, setLocal] = React.useState(() => (value === 0 ? '' : formatMoneyInput(value)));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);
  useEffect(() => { if (!editing) setLocal(value === 0 ? '' : formatMoneyInput(value)); }, [value, editing]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/,/g, '');
    if (raw === '' || /^-?\d*\.?\d*$/.test(raw)) {
      setLocal(formatMoneyInput(raw));
    }
  };

  const handleBlur = () => {
    setEditing(false);
    const num = Number(local.replace(/,/g, ''));
    if (!isNaN(num) && num !== value) onSave(orderId, num);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={local}
        onClick={(e) => e.stopPropagation()}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleBlur();
          if (e.key === 'Escape') {
            setEditing(false);
            setLocal(formatMoneyInput(value));
          }
        }}
        className="w-full max-w-[7.5rem] lg:max-w-[8.5rem] h-7 lg:h-9 text-xs lg:text-sm text-right px-2 lg:px-3 bg-white dark:bg-slate-800 border-2 border-teal-400 rounded-[10px] lg:rounded-xl outline-none tabular-nums font-bold text-slate-800 dark:text-white shadow-[0_0_0_3px_rgba(20,184,166,0.12)]"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      title={title}
      className={`group inline-flex items-center gap-1 transition-all shadow-2xs hover:scale-102 active:scale-95 cursor-pointer border max-w-full min-w-0 ${
        compact
          ? 'px-2 py-0.5 rounded-lg text-[10.5px] font-bold leading-tight'
          : 'lg:gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 lg:px-3.5 lg:py-1.5 rounded-full text-[10px] sm:text-xs lg:text-[13.5px] font-bold'
      } ${value === 0 ? emptyClass : filledClass}`}
    >
      <span className={`${compact ? 'text-[10px]' : 'text-[9px] sm:text-[10px] lg:text-xs'} opacity-80 shrink-0`}>
        {value === 0 ? emptyIcon : filledPrefix}
      </span>
      <span className="font-extrabold truncate min-w-0">
        {value === 0 ? emptyLabel : `${fmtNum(value)} ₭`}
      </span>
    </button>
  );
});

export const InlineCostInput = React.memo(function InlineCostInput({
  orderId,
  itemIndex,
  recordedBy,
  recordedAt,
  value,
  onSave,
  onSaveItem,
  compact = false,
}: {
  orderId: string;
  itemIndex?: number;
  recordedBy?: string;
  recordedAt?: string;
  value: number;
  onSave?: (id: string, val: number) => void;
  onSaveItem?: (id: string, itemIdx: number, val: number) => void;
  compact?: boolean;
}) {
  const handleSave = useCallback(
    (id: string, val: number) => {
      if (onSaveItem) {
        onSaveItem(id, itemIndex ?? 0, val);
      } else {
        onSave?.(id, val);
      }
    },
    [onSaveItem, onSave, itemIndex]
  );

  return (
    <div className="flex flex-col items-end gap-0.5">
      <InlineMoneyInput
        orderId={orderId}
        value={value}
        onSave={handleSave}
        emptyIcon="💰"
        emptyLabel="ໃສ່ຕົ້ນທຶນ"
        filledPrefix="ທຶນ:"
        emptyClass="bg-amber-50/90 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border-amber-300/80 dark:border-amber-500/30 text-amber-700 dark:text-amber-300"
        filledClass="bg-rose-50/90 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 border-rose-200/80 dark:border-rose-500/30 text-rose-700 dark:text-rose-400 tabular-nums"
        title="ກົດເພື່ອແກ້ໄຂຕົ້ນທຶນ"
        compact={compact}
      />
      {value > 0 && (recordedBy || recordedAt) && (
        <span className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">
          {[recordedBy, recordedAt && formatDate(recordedAt, true)].filter(Boolean).join(' · ')}
        </span>
      )}
    </div>
  );
});

export const InlineTotalSalesCell = React.memo(function InlineTotalSalesCell({
  order,
  totalSales,
  onSaveSinglePrice,
  onOpenMultiPriceModal,
  canEditPrice = true,
}: {
  order: Order;
  totalSales: number;
  onSaveSinglePrice: (orderId: string, newUnitPrice: number) => void;
  onOpenMultiPriceModal: (order: Order) => void;
  canEditPrice?: boolean;
}) {
  const items = order.items || [];
  const isSingleItem = items.length === 1;
  const singleUnitPrice = isSingleItem ? Number(items[0]?.price || 0) : 0;
  const unpricedCount = items.filter((it) => !(Number(it.price) > 0)).length;

  const [editing, setEditing] = useState(false);
  const [local, setLocal] = useState(() => (singleUnitPrice === 0 ? '' : formatMoneyInput(singleUnitPrice)));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  useEffect(() => {
    if (!editing) setLocal(singleUnitPrice === 0 ? '' : formatMoneyInput(singleUnitPrice));
  }, [singleUnitPrice, editing]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/,/g, '');
    if (raw === '' || /^-?\d*\.?\d*$/.test(raw)) {
      setLocal(formatMoneyInput(raw));
    }
  };

  const handleBlur = () => {
    setEditing(false);
    const num = Number(local.replace(/,/g, ''));
    if (!isNaN(num) && num !== singleUnitPrice) {
      onSaveSinglePrice(order.id, num);
    }
  };

  if (items.length === 0) {
    return (
      <p className="text-[13px] sm:text-base lg:text-xl xl:text-[22px] font-black text-slate-400 tabular-nums tracking-tight">
        0 <span className="text-[9px] sm:text-xs lg:text-sm font-bold">₭</span>
      </p>
    );
  }

  if (isSingleItem && editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        value={local}
        onClick={(e) => e.stopPropagation()}
        onChange={handleChange}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleBlur();
          if (e.key === 'Escape') {
            setEditing(false);
            setLocal(singleUnitPrice === 0 ? '' : formatMoneyInput(singleUnitPrice));
          }
        }}
        placeholder="ລາຄາຂາຍ..."
        className="w-full max-w-[8rem] h-8 lg:h-10 text-xs sm:text-sm lg:text-base text-right px-2 bg-white dark:bg-slate-800 border-2 border-indigo-500 rounded-xl outline-none tabular-nums font-black text-slate-900 dark:text-white shadow-[0_0_0_3px_rgba(99,102,241,0.15)]"
      />
    );
  }

  if (!canEditPrice) {
    return (
      <div className="flex flex-col items-end sm:items-center gap-0.5 w-full min-w-0">
        {totalSales > 0 ? (
          <p className="text-[12.5px] sm:text-base lg:text-xl xl:text-[22px] font-black text-slate-900 dark:text-white tabular-nums tracking-tight leading-tight break-words text-right sm:text-center max-w-full min-w-0">
            {fmtNum(totalSales)} <span className="text-[9px] sm:text-xs lg:text-sm font-bold text-slate-400">₭</span>
          </p>
        ) : (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] sm:text-xs font-bold">
            ລໍຖ້າລາຄາ
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end sm:items-center gap-0.5 w-full min-w-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (isSingleItem) {
            setEditing(true);
          } else {
            onOpenMultiPriceModal(order);
          }
        }}
        title={isSingleItem ? 'ກົດເພື່ອໃສ່/ແກ້ໄຂລາຄາຂາຍ' : 'ກົດເພື່ອໃສ່/ແກ້ໄຂລາຄາຂາຍແຕ່ລະລາຍການ'}
        className="cursor-pointer group/price hover:opacity-80 active:scale-95 transition-all text-right sm:text-center max-w-full min-w-0"
      >
        {totalSales > 0 ? (
          <p className="text-[12.5px] sm:text-base lg:text-xl xl:text-[22px] font-black text-slate-900 dark:text-white group-hover/price:text-indigo-600 dark:group-hover/price:text-indigo-400 tabular-nums tracking-tight leading-tight break-words transition-colors">
            {fmtNum(totalSales)} <span className="text-[9px] sm:text-xs lg:text-sm font-bold text-slate-400">₭</span>
          </p>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-300/80 dark:border-indigo-500/30 text-[10px] sm:text-xs font-black max-w-full min-w-0">
            <span className="shrink-0">🏷️</span>
            <span className="truncate">ໃສ່ລາຄາ</span>
          </span>
        )}
      </button>
      {items.length > 1 && totalSales > 0 && unpricedCount > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMultiPriceModal(order);
          }}
          className="text-[9px] sm:text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 border border-amber-200/80 dark:border-amber-500/30 px-1.5 py-0.5 rounded-full cursor-pointer max-w-full truncate"
        >
          ລໍຖ້າລາຄາ {unpricedCount}
        </button>
      )}
    </div>
  );
});

export function QuickPriceModal({
  order,
  onClose,
  onSave,
}: {
  order: Order;
  onClose: () => void;
  onSave: (orderId: string, prices: number[]) => Promise<void>;
}) {
  const items = order.items || [];
  const [priceInputs, setPriceInputs] = useState<string[]>(() =>
    items.map((it) => (Number(it.price) > 0 ? formatMoneyInput(Number(it.price)) : ''))
  );
  const [saving, setSaving] = useState(false);

  const liveTotal = items.reduce((sum, it, idx) => {
    const unit = Number((priceInputs[idx] || '').replace(/,/g, '')) || 0;
    return sum + unit * Math.max(1, Number(it.qty) || 1);
  }, 0);

  const handleSave = async () => {
    setSaving(true);
    try {
      const numericPrices = priceInputs.map((s) => Number((s || '').replace(/,/g, '')) || 0);
      await onSave(order.id, numericPrices);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BaseModal
      isOpen={true}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            🏷️ ໃສ່ລາຄາຂາຍ ({items.length} ລາຍການ)
          </span>
        </div>
      }
      maxWidth="max-w-[28rem]"
      maxHeight="max-h-[88vh]"
      width="w-[95vw] sm:w-full"
      bodyClassName="p-3.5 sm:p-5 flex flex-col gap-3 bg-slate-50 dark:bg-slate-900"
      footer={
        <div className="flex items-center justify-between gap-3 w-full">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase block">ຍອດຂາຍລວມ</span>
            <span className="text-base sm:text-lg font-black text-indigo-600 dark:text-indigo-400 font-mono tabular-nums">
              {liveTotal.toLocaleString()} ₭
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 shadow-md shadow-indigo-500/25 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'ກຳລັງບັນທຶກ...' : '💾 ບັນທຶກລາຄາ'}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-2.5 max-h-[58vh] overflow-y-auto pr-0.5">
        {items.map((it, idx) => {
          const img = getItemImageUrl(it, order.image_url, items.length === 1);
          const qty = Math.max(1, Number(it.qty) || 1);
          return (
            <div
              key={it.id || idx}
              className="flex items-center gap-3 p-2.5 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
            >
              {img ? (
                <ResilientImage
                  src={img}
                  alt={it.name}
                  iconClassName="w-5 h-5"
                  className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-400 shrink-0">
                  #{idx + 1}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {it.name || `ສິນຄ້າ #${idx + 1}`}
                </p>
                {qty > 1 && (
                  <p className="text-[11px] font-bold text-teal-600 dark:text-teal-400">
                    x{qty} (ລາຄາຕໍ່ຊິ້ນ)
                  </p>
                )}
              </div>
              <div className="relative w-28 sm:w-32 shrink-0">
                <input
                  type="text"
                  inputMode="decimal"
                  value={priceInputs[idx] || ''}
                  placeholder="0"
                  onChange={(e) => {
                    const raw = e.target.value.replace(/,/g, '');
                    if (raw === '' || /^-?\d*\.?\d*$/.test(raw)) {
                      setPriceInputs((prev) => {
                        const next = [...prev];
                        next[idx] = formatMoneyInput(raw);
                        return next;
                      });
                    }
                  }}
                  className="w-full h-9 pr-6 pl-2.5 text-right text-xs sm:text-sm font-black tabular-nums rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:border-indigo-500 outline-none text-slate-900 dark:text-white"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                  ₭
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </BaseModal>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// ORDER ACTION MODAL (3-Dots Menu with Quick Phone Input)
// ═══════════════════════════════════════════════════════════════════════
