'use client';

import React, { useState } from 'react';
import {
  CheckIcon,
  Cog6ToothIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  DEFAULT_OVERDUE_THRESHOLDS,
  MAX_OVERDUE_DAYS,
  MIN_OVERDUE_DAYS,
  normalizeOverdueThresholds,
  type OverdueFilterMode,
  type OverdueSummary,
  type OverdueThresholds,
} from '@/app/lib/overdueUtils';

export interface OverdueBannerProps {
  summary: OverdueSummary;
  thresholds: OverdueThresholds;
  activeFilter: OverdueFilterMode | null;
  onSelectFilter: (mode: OverdueFilterMode | null) => void;
  onUpdateThresholds: (next: OverdueThresholds) => void;
  filteredCount?: number;
}

export const OverdueBanner = React.memo(function OverdueBanner({
  summary,
  thresholds,
  activeFilter,
  onSelectFilter,
  onUpdateThresholds,
  filteredCount,
}: OverdueBannerProps) {
  const [showSettings, setShowSettings] = useState(false);
  const [orderedDraft, setOrderedDraft] = useState<string>(String(thresholds.orderedDays));
  const [pickupDraft, setPickupDraft] = useState<string>(String(thresholds.pickupDays));

  if (!activeFilter && summary.total <= 0) {
    return null;
  }

  const hasCritical = summary.criticalCount > 0;

  const toggleFilter = (mode: OverdueFilterMode) => {
    onSelectFilter(activeFilter === mode ? null : mode);
  };

  const handleToggleSettings = () => {
    if (!showSettings) {
      setOrderedDraft(String(thresholds.orderedDays));
      setPickupDraft(String(thresholds.pickupDays));
      setShowSettings(true);
    } else {
      setShowSettings(false);
    }
  };

  const stepDraft = (
    currentStr: string,
    fallback: number,
    delta: number,
    setter: (v: string) => void
  ) => {
    const parsed = Number(currentStr);
    const base = Number.isFinite(parsed) && currentStr.trim() !== '' ? Math.round(parsed) : fallback;
    const clamped = Math.max(MIN_OVERDUE_DAYS, Math.min(MAX_OVERDUE_DAYS, base + delta));
    setter(String(clamped));
  };

  const handleResetDefaults = () => {
    setOrderedDraft(String(DEFAULT_OVERDUE_THRESHOLDS.orderedDays));
    setPickupDraft(String(DEFAULT_OVERDUE_THRESHOLDS.pickupDays));
  };

  const handleSaveSettings = () => {
    const parsedOrdered = orderedDraft.trim() === '' ? thresholds.orderedDays : Number(orderedDraft);
    const parsedPickup = pickupDraft.trim() === '' ? thresholds.pickupDays : Number(pickupDraft);
    const next = normalizeOverdueThresholds({
      orderedDays: parsedOrdered,
      pickupDays: parsedPickup,
    });
    setOrderedDraft(String(next.orderedDays));
    setPickupDraft(String(next.pickupDays));
    onUpdateThresholds(next);
    setShowSettings(false);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveSettings();
    } else if (e.key === 'Escape') {
      setShowSettings(false);
    }
  };

  const isAllActive = activeFilter === 'overdue_all';
  const isOrderedActive = activeFilter === 'overdue_ordered';
  const isPickupActive = activeFilter === 'overdue_pickup';

  return (
    <div
      className={`rounded-2xl border p-3 sm:p-3.5 transition-all shadow-xs ${
        hasCritical
          ? 'bg-gradient-to-br from-rose-50/75 via-white to-white dark:from-rose-950/30 dark:via-slate-900 dark:to-slate-900 border-rose-200/80 dark:border-rose-500/30'
          : 'bg-gradient-to-br from-amber-50/75 via-white to-white dark:from-amber-950/25 dark:via-slate-900 dark:to-slate-900 border-amber-200/80 dark:border-amber-500/30'
      }`}
    >
      {/* Row 1: Clean Single-Row Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-xl shrink-0 ${
              hasCritical
                ? 'bg-rose-500/12 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
                : 'bg-amber-500/12 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
            }`}
          >
            <ExclamationTriangleIcon className="w-4 h-4 stroke-[2.2]" />
          </span>
          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
            <span className="text-[13px] sm:text-sm font-black text-slate-800 dark:text-slate-100 whitespace-nowrap tracking-tight">
              ອໍເດີຄ້າງ
            </span>
            {hasCritical && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold bg-rose-500 text-white shadow-2xs whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>ດ່ວນ {summary.criticalCount.toLocaleString()}</span>
              </span>
            )}
          </div>
        </div>

        {/* Right Controls: Clear Filter + Settings Toggle */}
        <div className="flex items-center gap-1.5 shrink-0">
          {activeFilter && (
            <button
              type="button"
              onClick={() => onSelectFilter(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-200/80 dark:border-rose-500/30 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              title="ລ້າງຕົວກອງອໍເດີຄ້າງ"
            >
              <XMarkIcon className="w-3.5 h-3.5 stroke-[2.4]" />
              <span>
                ລ້າງ{typeof filteredCount === 'number' ? ` (${filteredCount.toLocaleString()})` : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleSettings}
            aria-expanded={showSettings}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border transition-all cursor-pointer active:scale-95 whitespace-nowrap shadow-2xs ${
              showSettings
                ? 'bg-slate-800 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-100'
                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-200 border-slate-200/90 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Cog6ToothIcon className="w-3.5 h-3.5" />
            <span>ຕັ້ງຄ່າ</span>
          </button>
        </div>
      </div>

      {/* Row 2: Clean 3-Column Metric Filter Cards */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 mt-2.5">
        {/* Card 1: All Overdue */}
        <button
          type="button"
          onClick={() => toggleFilter('overdue_all')}
          className={`group rounded-xl sm:rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-left transition-all cursor-pointer active:scale-[0.98] border flex flex-col justify-between gap-0.5 min-w-0 ${
            isAllActive
              ? 'bg-gradient-to-br from-rose-500 to-rose-600 text-white border-rose-500 shadow-md shadow-rose-500/25'
              : 'bg-slate-50/90 hover:bg-rose-50/70 dark:bg-slate-800/75 dark:hover:bg-rose-500/10 text-slate-800 dark:text-slate-100 border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isAllActive ? 'bg-white' : 'bg-rose-500'
              }`}
            />
            <span
              className={`text-[10.5px] sm:text-xs font-bold truncate ${
                isAllActive ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ຄ້າງທັງໝົດ
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-0.5">
            <span
              className={`text-base sm:text-xl font-black tabular-nums leading-none ${
                isAllActive ? 'text-white' : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {summary.total.toLocaleString()}
            </span>
            <span
              className={`text-[9.5px] sm:text-[11px] font-semibold truncate ${
                isAllActive ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'
              }`}
            >
              ທັງໝົດ
            </span>
          </div>
        </button>

        {/* Card 2: Ordered Overdue */}
        <button
          type="button"
          onClick={() => toggleFilter('overdue_ordered')}
          className={`group rounded-xl sm:rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-left transition-all cursor-pointer active:scale-[0.98] border flex flex-col justify-between gap-0.5 min-w-0 ${
            isOrderedActive
              ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/25'
              : 'bg-slate-50/90 hover:bg-orange-50/70 dark:bg-slate-800/75 dark:hover:bg-orange-500/10 text-slate-800 dark:text-slate-100 border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isOrderedActive ? 'bg-white' : 'bg-orange-500'
              }`}
            />
            <span
              className={`text-[10.5px] sm:text-xs font-bold truncate ${
                isOrderedActive ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ສັ່ງຄ້າງ
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-0.5">
            <span
              className={`text-base sm:text-xl font-black tabular-nums leading-none ${
                isOrderedActive ? 'text-white' : 'text-orange-600 dark:text-orange-400'
              }`}
            >
              {summary.orderedCount.toLocaleString()}
            </span>
            <span
              className={`text-[9.5px] sm:text-[11px] font-semibold truncate ${
                isOrderedActive ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'
              }`}
            >
              &gt;{thresholds.orderedDays} ມື້
            </span>
          </div>
        </button>

        {/* Card 3: Pickup Overdue */}
        <button
          type="button"
          onClick={() => toggleFilter('overdue_pickup')}
          className={`group rounded-xl sm:rounded-2xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-left transition-all cursor-pointer active:scale-[0.98] border flex flex-col justify-between gap-0.5 min-w-0 ${
            isPickupActive
              ? 'bg-gradient-to-br from-fuchsia-500 to-purple-600 text-white border-fuchsia-500 shadow-md shadow-fuchsia-500/25'
              : 'bg-slate-50/90 hover:bg-fuchsia-50/70 dark:bg-slate-800/75 dark:hover:bg-fuchsia-500/10 text-slate-800 dark:text-slate-100 border-slate-200/80 dark:border-slate-700/70'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isPickupActive ? 'bg-white' : 'bg-fuchsia-500'
              }`}
            />
            <span
              className={`text-[10.5px] sm:text-xs font-bold truncate ${
                isPickupActive ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              ຄ້າງຮັບ
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-1 mt-0.5">
            <span
              className={`text-base sm:text-xl font-black tabular-nums leading-none ${
                isPickupActive ? 'text-white' : 'text-fuchsia-600 dark:text-fuchsia-400'
              }`}
            >
              {summary.pickupCount.toLocaleString()}
            </span>
            <span
              className={`text-[9.5px] sm:text-[11px] font-semibold truncate ${
                isPickupActive ? 'text-white/85' : 'text-slate-400 dark:text-slate-400'
              }`}
            >
              &gt;{thresholds.pickupDays} ມື້
            </span>
          </div>
        </button>
      </div>

      {/* Row 3: Collapsible Modern Settings Card with Explicit Save Button */}
      {showSettings && (
        <div className="mt-2.5 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-slate-200/85 dark:border-slate-700/80 p-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Setting 1: Ordered Threshold */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/75 border border-slate-200/70 dark:border-slate-700/70">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    ສັ່ງເຄື່ອງແລ້ວເກີນ
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 dark:text-slate-400 pl-3.5 truncate">
                  ແຈ້ງເຕືອນເຄື່ອງຈີນຊ້າ
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    aria-label="ຫຼຸດຈຳນວນມື້ສັ່ງຄ້າງ"
                    onClick={() =>
                      stepDraft(orderedDraft, thresholds.orderedDays, -1, setOrderedDraft)
                    }
                    className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={MIN_OVERDUE_DAYS}
                    max={MAX_OVERDUE_DAYS}
                    value={orderedDraft}
                    onChange={(e) => setOrderedDraft(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    className="w-11 py-1 text-center text-xs sm:text-sm font-black tabular-nums text-slate-900 dark:text-slate-100 bg-transparent outline-none"
                  />
                  <button
                    type="button"
                    aria-label="ເພີ່ມຈຳນວນມື້ສັ່ງຄ້າງ"
                    onClick={() =>
                      stepDraft(orderedDraft, thresholds.orderedDays, 1, setOrderedDraft)
                    }
                    className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 w-6">
                  ມື້
                </span>
              </div>
            </div>

            {/* Setting 2: Pickup Threshold */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/90 dark:bg-slate-800/75 border border-slate-200/70 dark:border-slate-700/70">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-fuchsia-500 shrink-0" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                    ມາຮອດ / ແຈ້ງເກີນ
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 dark:text-slate-400 pl-3.5 truncate">
                  ແຈ້ງເຕືອນລູກຄ້າຄ້າງຮັບ
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs">
                  <button
                    type="button"
                    aria-label="ຫຼຸດຈຳນວນມື້ຄ້າງຮັບ"
                    onClick={() =>
                      stepDraft(pickupDraft, thresholds.pickupDays, -1, setPickupDraft)
                    }
                    className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 cursor-pointer"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={MIN_OVERDUE_DAYS}
                    max={MAX_OVERDUE_DAYS}
                    value={pickupDraft}
                    onChange={(e) => setPickupDraft(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    className="w-11 py-1 text-center text-xs sm:text-sm font-black tabular-nums text-slate-900 dark:text-slate-100 bg-transparent outline-none"
                  />
                  <button
                    type="button"
                    aria-label="ເພີ່ມຈຳນວນມື້ຄ້າງຮັບ"
                    onClick={() =>
                      stepDraft(pickupDraft, thresholds.pickupDays, 1, setPickupDraft)
                    }
                    className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200 cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 w-6">
                  ມື້
                </span>
              </div>
            </div>
          </div>

          {/* Settings Footer Actions: Reset Default + Cancel + Save */}
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="text-[11px] font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2 cursor-pointer"
            >
              ຄ່າເລີ່ມຕົ້ນ ({DEFAULT_OVERDUE_THRESHOLDS.orderedDays}/{DEFAULT_OVERDUE_THRESHOLDS.pickupDays})
            </button>

            <div className="flex items-center gap-1.5 ml-auto">
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 active:scale-95 transition-all cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="button"
                onClick={handleSaveSettings}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-600 hover:to-emerald-600 text-white shadow-sm shadow-teal-500/25 active:scale-95 transition-all cursor-pointer"
              >
                <CheckIcon className="w-3.5 h-3.5 stroke-[2.8]" />
                <span>ບັນທຶກ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export default OverdueBanner;
