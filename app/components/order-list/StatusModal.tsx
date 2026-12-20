'use client';

import React from 'react';
import { BaseModal } from '../BaseModal';
import { ChevronDownIcon, ArrowPathIcon, CheckIcon } from '@heroicons/react/24/outline';
import { STATUS_META } from './orderListTypes';

// ═══════════════════════════════════════════════════════════════════════
// STATUS BADGE (แบบ Premium)
// ═══════════════════════════════════════════════════════════════════════
const PROMINENT_STATUS_SURFACE: Record<string, string> = {
  'ຮັບອໍເດີແລ້ວ': 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 border-blue-400/90 dark:border-blue-500/60 shadow-blue-500/15',
  'ສັ່ງເຄື່ອງແລ້ວ': 'bg-white dark:bg-slate-900 text-orange-700 dark:text-orange-300 border-orange-400/90 dark:border-orange-500/60 shadow-orange-500/15',
  'ສົ່ງເຄື່ອງແລ້ວ': 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 border-purple-400/90 dark:border-purple-500/60 shadow-purple-500/15',
  'ສົ່ງບິນແລ້ວ': 'bg-white dark:bg-slate-900 text-cyan-700 dark:text-cyan-300 border-cyan-400/90 dark:border-cyan-500/60 shadow-cyan-500/15',
  'ເຄື່ອງມາຮອດແລ້ວ': 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-300 border-rose-400/90 dark:border-rose-500/60 shadow-rose-500/15',
  'ຂອງມາຮອດແລ້ວ': 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-300 border-rose-400/90 dark:border-rose-500/60 shadow-rose-500/15',
  'ໄດ້ຮັບເງິນແລ້ວ': 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-400/90 dark:border-emerald-500/60 shadow-emerald-500/15',
  'ປິດບິນແລ້ວ': 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border-emerald-400/90 dark:border-emerald-500/60 shadow-emerald-500/15',
  'ແຈ້ງລູກຄ້າແລ້ວ': 'bg-white dark:bg-slate-900 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-400/90 dark:border-fuchsia-500/60 shadow-fuchsia-500/15',
  'ສິນຄ້າສະຕັອກ': 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 border-amber-400/90 dark:border-amber-500/60 shadow-amber-500/15',
  'ກຽມສົ່ງເຄື່ອງ': 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border-indigo-400/90 dark:border-indigo-500/60 shadow-indigo-500/15',
  'ຍົກເລີກອໍເດີ': 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-600',
};

export const StatusBadge = React.memo(function StatusBadge({
  status,
  onClick,
  loading,
  prominent = false,
}: {
  status: string;
  onClick?: () => void;
  loading?: boolean;
  prominent?: boolean;
}) {
  const normStatus = (status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || status === 'ສົ່ງເຄື່ອງແລ້ວ') ? 'ສົ່ງເຄື່ອງແລ້ວ' : status;
  const found = STATUS_META.find(s => s.value === normStatus || s.value === status);
  const m = found || (!status ? STATUS_META[0] : {
    value: status,
    chip: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    dot: 'bg-slate-400',
  });
  const displayLabel = (status === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ' || status === 'ສົ່ງເຄື່ອງແລ້ວ') ? 'ສົ່ງເຄື່ອງແລ້ວ' : m.value;
  const prominentCls =
    PROMINENT_STATUS_SURFACE[normStatus] ||
    PROMINENT_STATUS_SURFACE[displayLabel] ||
    'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading || !onClick}
      title={displayLabel}
      className={`inline-flex items-center transition-all max-w-full min-w-0 rounded-full ${
        prominent
          ? `gap-1.5 px-3.5 py-1.5 text-[12.5px] font-extrabold border-[1.5px] shadow-sm ${prominentCls}`
          : `gap-1 sm:gap-1.5 lg:gap-2 px-2 py-1 sm:px-3 sm:py-1.5 lg:px-3.5 lg:py-1.5 text-[11px] sm:text-xs font-bold border-0 ring-1 ring-inset ring-black/[0.07] dark:ring-white/10 shadow-2xs ${m.chip}`
      } ${onClick ? 'cursor-pointer hover:shadow-md hover:scale-[1.03] active:scale-[0.96]' : 'cursor-default'} ${loading ? 'opacity-50' : ''}`}
    >
      <span className={`${prominent ? 'w-2 h-2' : 'w-1.5 h-1.5 lg:w-2 lg:h-2'} rounded-full shrink-0 ${m.dot}`} />
      <span className="truncate min-w-0">{displayLabel}</span>
      {onClick && !loading && (
        <ChevronDownIcon className={`${prominent ? 'w-3.5 h-3.5 stroke-[2.5] opacity-75' : 'w-2.5 h-2.5 lg:w-3 lg:h-3 opacity-60'} shrink-0`} />
      )}
      {loading && <ArrowPathIcon className="w-3 h-3 animate-spin shrink-0" />}
    </button>
  );
});

// ═══════════════════════════════════════════════════════════════════════
// STATUS MODAL (Compact 2-Column Grid — All Statuses Visible Without Scroll)
// ═══════════════════════════════════════════════════════════════════════
export function StatusModal({ current, onSelect, onClose, includeAll, title }: { current: string; onSelect: (s: string) => void; onClose: () => void; includeAll?: boolean; title?: string }) {
  return (
    <BaseModal
      isOpen={true}
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            {title || "ປ່ຽນສະຖານະ"}
          </span>
        </div>
      }
      maxWidth="max-w-lg sm:max-w-xl"
      maxHeight="max-h-[92vh]"
      width="w-[95vw] sm:w-full"
      bodyClassName="p-3 sm:p-4 bg-slate-50/80 dark:bg-slate-900/80"
    >
      <div className="flex flex-col gap-2.5">
        {includeAll && (
          <>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onSelect('all')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 sm:py-3 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
                  current === 'all'
                    ? 'bg-teal-50 dark:bg-teal-500/15 border-2 border-teal-500 dark:border-teal-400 text-teal-800 dark:text-teal-200 shadow-xs'
                    : 'bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-white/20 shadow-2xs'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
                <span className="text-xs sm:text-[13.5px] font-extrabold truncate">ທຸກສະຖານະ</span>
              </button>

              <button
                type="button"
                onClick={() => onSelect('pending_notify')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 sm:py-3 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
                  current === 'pending_notify'
                    ? 'bg-rose-50 dark:bg-rose-500/15 border-2 border-rose-500 dark:border-rose-400 text-rose-700 dark:text-rose-200 shadow-xs'
                    : 'bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 text-rose-700 dark:text-rose-300 hover:border-rose-300 dark:hover:border-rose-500/30 shadow-2xs'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <span className="text-xs sm:text-[13.5px] font-extrabold truncate">ລໍຖ້າແຈ້ງ</span>
              </button>

              <button
                type="button"
                onClick={() => onSelect('starred')}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 sm:py-3 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
                  current === 'starred'
                    ? 'bg-amber-50 dark:bg-amber-500/15 border-2 border-amber-500 dark:border-amber-400 text-amber-800 dark:text-amber-200 shadow-xs'
                    : 'bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 text-amber-700 dark:text-amber-300 hover:border-amber-300 dark:hover:border-amber-500/30 shadow-2xs'
                }`}
              >
                <span className="text-xs sm:text-sm leading-none shrink-0">⭐</span>
                <span className="text-xs sm:text-[13.5px] font-extrabold truncate">ຕິດດາວ</span>
              </button>
            </div>

            <div className="h-px bg-slate-200/80 dark:bg-slate-800" />
          </>
        )}

        <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
          {STATUS_META.map(s => {
            const isSelected = current === s.value || (s.value === 'ສົ່ງເຄື່ອງແລ້ວ' && current === 'ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ');

            return (
              <button
                key={s.value}
                type="button"
                onClick={() => onSelect(s.value)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 sm:px-3.5 sm:py-3 rounded-2xl transition-all cursor-pointer active:scale-[0.97] ${
                  isSelected
                    ? 'bg-teal-50/90 dark:bg-teal-500/15 border-2 border-teal-500 dark:border-teal-400 shadow-sm shadow-teal-500/10'
                    : 'bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-white/10 hover:border-teal-300 dark:hover:border-teal-500/40 hover:bg-slate-50/80 dark:hover:bg-slate-800 shadow-2xs'
                }`}
              >
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${s.chip}`}>
                    <span className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full ${s.dot} ring-4 ring-black/5 dark:ring-white/10`} />
                  </div>
                  <span className="text-[12.5px] sm:text-[14.5px] font-extrabold text-slate-800 dark:text-slate-100 leading-tight truncate text-left">
                    {s.value}
                  </span>
                </div>
                {isSelected && (
                  <div className="w-5 h-5 rounded-full bg-teal-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                    <CheckIcon className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </BaseModal>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// BILL MODAL (ປັບປຸງດີໄຊນ໌ໃໝ່ - ສະແດງສິນຄ້າຄົບ, ດາວໂຫຼດຮູບໃບບິນ, ປຸ່ມຕາສະເພາະຮ້ານ)
// ═══════════════════════════════════════════════════════════════════════
