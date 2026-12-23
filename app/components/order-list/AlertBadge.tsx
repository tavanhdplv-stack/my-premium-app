'use client';

import React from 'react';
import { getOrderNotifyCount, getArrivedNotifyCount } from '@/app/lib/notifyUtils';
import { type OverdueEvaluation } from '@/app/lib/overdueUtils';
import { CheckIcon, ExclamationTriangleIcon, BellIcon } from '@heroicons/react/24/outline';
import { Order, tsToDate, isOrderAllArrived } from './orderListTypes';

export const AlertBadge = React.memo(function AlertBadge({
  order,
  now,
  onQuickCheck,
  overdueEval,
  arrivedNotifyTotalSteps = 3,
  align = 'left',
  part = 'all',
}: {
  order: Order;
  now: number;
  onQuickCheck: () => void;
  overdueEval?: OverdueEvaluation;
  arrivedNotifyTotalSteps?: number;
  align?: 'left' | 'right';
  /** 'all' = notify + time pills (default); 'time' = inline overdue/time pill only; 'notify' = notify action pill only */
  part?: 'all' | 'time' | 'notify';
}) {
  const alignCls = align === 'right' ? 'justify-end' : '';
  const updatedAt = tsToDate(order.status_updated_at) || tsToDate(order.created_at) || (order.order_date ? tsToDate(order.order_date) : null) || new Date();
  const isPickupOverdue = Boolean(overdueEval?.isOverdue && overdueEval.kind === 'pickup');
  const isOrderedOverdue = Boolean(overdueEval?.isOverdue && overdueEval.kind === 'ordered');
  const isCompactTime = part === 'time';

  const pickupOverduePill =
    isPickupOverdue && overdueEval ? (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onQuickCheck();
        }}
        className={`inline-flex ${isCompactTime ? 'h-5 px-1.5 text-[10px]' : 'h-5.5 px-2 text-[10px]'} items-center gap-1 font-bold rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 active:scale-95 tabular-nums ${
          overdueEval.severity === 'critical'
            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs'
            : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-200/90 dark:border-amber-500/35'
        }`}
        title={`ຄ້າງຮັບ ${overdueEval.daysElapsed} ມື້ (ເກີນກຳນົດ ${overdueEval.thresholdDays} ມື້) - ກົດເພື່ອແຈ້ງລູກຄ້າທາງ WhatsApp`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            overdueEval.severity === 'critical' ? 'bg-white' : 'bg-amber-500'
          }`}
        />
        <span>ຄ້າງ {overdueEval.daysElapsed} ມື້</span>
      </button>
    ) : null;

  const deliveredOverduePill = (() => {
    if ((order.status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || order.status === 'ສົ່ງເຄື່ອງແລ້ວ') && updatedAt) {
      const hrs = (now - updatedAt.getTime()) / 3600000;
      if (hrs > 48) {
        const days = Math.floor(hrs / 24);
        return (
          <span
            className={`inline-flex ${isCompactTime ? 'h-5 px-1.5 text-[10px]' : 'h-5.5 px-2 text-[10px]'} items-center gap-1 font-bold rounded-full bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-500/35 whitespace-nowrap shrink-0 tabular-nums`}
          >
            <ExclamationTriangleIcon className="w-3 h-3 shrink-0" />
            <span>ຄ້າງ {days} ມື້</span>
          </span>
        );
      }
    }
    return null;
  })();

  const orderedOverduePill =
    isOrderedOverdue && overdueEval ? (
      <span
        className={`inline-flex ${isCompactTime ? 'h-5 px-1.5 text-[10px]' : 'h-5.5 px-2 text-[10px]'} items-center gap-1 font-bold rounded-full whitespace-nowrap shrink-0 tabular-nums ${
          overdueEval.severity === 'critical'
            ? 'bg-rose-600 text-white shadow-2xs'
            : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-200/90 dark:border-amber-500/35'
        }`}
        title={`ສັ່ງເຄື່ອງຄ້າງ ${overdueEval.daysElapsed} ມື້ (ເກີນກຳນົດ ${overdueEval.thresholdDays} ມື້)`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
            overdueEval.severity === 'critical' ? 'bg-white' : 'bg-amber-500'
          }`}
        />
        <span>ຄ້າງສັ່ງ {overdueEval.daysElapsed} ມື້</span>
      </span>
    ) : null;

  if (part === 'time') {
    return pickupOverduePill || deliveredOverduePill || orderedOverduePill || null;
  }

  const inlinePickupPill = part === 'all' ? pickupOverduePill : null;

  // Case 0: Goods arrived (all items arrived OR partial item arrived) -> compact Quick Notify pill
  const allArrived = isOrderAllArrived(order);
  const isExcludedFromArrivedNotify = [
    'ກຽມສົ່ງເຄື່ອງ',
    'ສົ່ງເຄື່ອງແລ້ວ',
    'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ',
    'ສົ່ງບິນແລ້ວ',
    'ໄດ້ຮັບເງິນແລ້ວ',
    'ຍົກເລີກອໍເດີ',
    'ແຈ້ງລູກຄ້າແລ້ວ',
  ].includes((order.status || '').trim());
  const hasAnyArrivedItem =
    !isExcludedFromArrivedNotify &&
    Array.isArray(order.items) &&
    order.items.some(
      (it) =>
        it &&
        it.status !== 'ຍົກເລີກອໍເດີ' &&
        (it.status === 'ເຄື່ອງມາຮອດແລ້ວ' || it.status === 'ຂອງມາຮອດແລ້ວ' || it.status === 'ของมาถึงแล้ว')
    );

  if (allArrived || hasAnyArrivedItem) {
    const arrCount = getArrivedNotifyCount(order.notes);
    const totalSteps = Math.max(1, arrivedNotifyTotalSteps || 3);
    const nextStep = Math.min(arrCount + 1, totalSteps);
    const allSent = arrCount >= totalSteps;

    return (
      <div className={`flex flex-wrap items-center gap-1 ${alignCls}`}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickCheck();
          }}
          title={`ແຈ້ງເຄື່ອງມາຮອດທາງ WhatsApp (ຄັ້ງທີ ${nextStep}/${totalSteps})`}
          className={`inline-flex h-6 items-center gap-1 text-[10.5px] sm:text-[11px] font-bold px-2.5 rounded-full active:scale-95 transition-all cursor-pointer whitespace-nowrap ${
            arrCount === 0
              ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border border-emerald-200/90 dark:border-emerald-500/40'
              : allSent
              ? 'bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/90 dark:border-slate-700'
              : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-200/90 dark:border-amber-500/40'
          }`}
        >
          {allSent ? (
            <CheckIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 stroke-[2.6] shrink-0" />
          ) : (
            <BellIcon className="w-3 h-3 stroke-[2.3] shrink-0" />
          )}
          <span>
            {arrCount === 0
              ? 'ແຈ້ງຮອດ · 1'
              : allSent
              ? `ແຈ້ງແລ້ວ ${arrCount}`
              : `ແຈ້ງອີກ · ${nextStep}`}
          </span>
        </button>
        {inlinePickupPill}
      </div>
    );
  }

  if ((order.status === 'ສົ່ງບິນແລ້ວ' || order.status === 'ແຈ້ງລູກຄ້າແລ້ວ') && updatedAt) {
    const delayStr = typeof window !== 'undefined' ? localStorage.getItem('notifyDelay') : '0';
    const delayMins = parseInt(delayStr || '0', 10);
    const mins = (now - updatedAt.getTime()) / 60000;
    const isOverdue = mins >= delayMins;

    const maxRoundsStr = typeof window !== 'undefined' ? localStorage.getItem('maxNotifyRounds') : '3';
    const maxRounds = Math.max(1, Math.min(5, parseInt(maxRoundsStr || '3', 10) || 3));
    const notifyCount = getOrderNotifyCount(order.notes, order.status);
    const nextRound = notifyCount + 1;

    // Case 1: Already notified all configured rounds (e.g. 3/3)
    if (notifyCount >= maxRounds) {
      return (
        <div className={`flex flex-wrap items-center gap-1 ${alignCls}`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCheck();
            }}
            className="inline-flex h-6 items-center gap-1 text-[10.5px] sm:text-[11px] font-bold px-2.5 rounded-full bg-slate-100/90 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200/90 dark:border-slate-700 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-all cursor-pointer whitespace-nowrap"
            title={`ແຈ້ງຄົບ ${maxRounds} ຄັ້ງແລ້ວ (ກົດເພື່ອສົ່ງຂໍ້ຄວາມຊ້ຳ)`}
          >
            <CheckIcon className="w-3 h-3 text-emerald-500 stroke-[2.6] shrink-0" />
            <span>ຄົບ {maxRounds} ຄັ້ງ</span>
          </button>
          {inlinePickupPill}
        </div>
      );
    }

    // Case 2: Notified at least once (e.g. 1st time sent, now waiting for round 2 or 3)
    if (notifyCount > 0) {
      const isUrgent = nextRound >= 3;
      return (
        <div className={`flex flex-wrap items-center gap-1 ${alignCls}`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCheck();
            }}
            className={`inline-flex h-6 items-center gap-1 text-[10.5px] sm:text-[11px] font-bold px-2.5 rounded-full transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
              isUrgent
                ? 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border border-rose-200/90 dark:border-rose-500/40'
                : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-200/90 dark:border-amber-500/40'
            }`}
            title={`ແຈ້ງເຕືອນລູກຄ້າ ຄັ້ງທີ ${nextRound} (ແຈ້ງແລ້ວ ${notifyCount}/${maxRounds})`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isUrgent ? 'bg-rose-500' : 'bg-amber-500'
              }`}
            />
            <span>ແຈ້ງອີກ · {nextRound}</span>
          </button>
          {inlinePickupPill}
        </div>
      );
    }

    // Case 3: Round 1 (Never notified yet)
    if (isOverdue) {
      return (
        <div className={`flex flex-wrap items-center gap-1 ${alignCls}`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCheck();
            }}
            className="inline-flex h-6 items-center gap-1.5 text-[10.5px] sm:text-[11px] font-bold px-2.5 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border border-rose-200/90 dark:border-rose-500/40 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            title="ຮອດກຳນົດແຈ້ງລູກຄ້າມາຮັບເຄື່ອງ (ຄັ້ງທີ 1)"
          >
            <span className="relative flex h-1.5 w-1.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-rose-500" />
            </span>
            <span>ແຈ້ງຮັບ · 1</span>
          </button>
          {inlinePickupPill}
        </div>
      );
    } else {
      return (
        <div className={`flex flex-wrap items-center gap-1 ${alignCls}`}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCheck();
            }}
            className="inline-flex h-6 items-center gap-1 text-[10.5px] sm:text-[11px] font-bold px-2.5 rounded-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-200 border border-amber-200/90 dark:border-amber-500/40 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            title="ແຈ້ງລູກຄ້າມາຮັບເຄື່ອງ (ຄັ້ງທີ 1)"
          >
            <BellIcon className="w-3 h-3 stroke-[2.3] shrink-0" />
            <span>ແຈ້ງຮັບ · 1</span>
          </button>
          {inlinePickupPill}
        </div>
      );
    }
  }

  if (part === 'notify') {
    return null;
  }

  if (deliveredOverduePill) {
    return deliveredOverduePill;
  }

  // Ordered overdue (delayed China shipment — e.g. ສັ່ງເຄື່ອງແລ້ວ past threshold)
  if (orderedOverduePill) {
    return <div className="flex flex-wrap items-center gap-1">{orderedOverduePill}</div>;
  }

  // Fallback for pickup overdue orders not covered by Case 0 / Case 1-3 (e.g. mixed item statuses)
  if (pickupOverduePill) {
    return <div className="flex flex-wrap items-center gap-1">{pickupOverduePill}</div>;
  }

  return null;
});

// ═══════════════════════════════════════════════════════════════════════
// INLINE MONEY INPUTS (Shared helper for Cost & Far-Right Selling Price)
// ═══════════════════════════════════════════════════════════════════════
