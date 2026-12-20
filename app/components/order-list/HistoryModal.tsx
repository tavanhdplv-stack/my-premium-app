'use client';

import { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/app/lib/supabase';
import { orderCostLines } from '@/app/lib/orderCostLines';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';
import { XMarkIcon, ClockIcon } from '@heroicons/react/24/outline';
import { Order, fmtNum } from './orderListTypes';

export function HistoryModal({ orders, lastReset, onClose }: { orders: Order[]; lastReset: Date | null; onClose: () => void }) {
  const [monthFilter, setMonthFilter] = useState(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const filtered = useMemo(() => orders.flatMap(orderCostLines).filter(line => {
    const d = new Date(line.time);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === monthFilter;
  }), [orders, monthFilter]);

  const byDayAndPerson = useMemo(() => {
    const groups = new Map<string, { dateObj: Date; date: string; person: string; cost: number; profit: number; ids: Set<string> }>();
    for (const line of filtered) {
      const dateObj = new Date(line.time);
      const date = dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
      const key = date + '_' + line.person;
      const group = groups.get(key) ?? { dateObj, date, person: line.person, cost: 0, profit: 0, ids: new Set<string>() };
      group.cost += line.cost;
      group.profit += line.profit;
      group.ids.add(line.orderId);
      groups.set(key, group);
    }
    return Array.from(groups.values(), group => ({ ...group, count: group.ids.size }))
      .sort((a, b) => b.dateObj.getTime() - a.dateObj.getTime());
  }, [filtered]);

  const totals = {
    count: new Set(filtered.map(line => line.orderId)).size,
    cost: byDayAndPerson.reduce((sum, row) => sum + row.cost, 0),
    profit: byDayAndPerson.reduce((sum, row) => sum + row.profit, 0),
  };

  const todayData = useMemo(() => {
    const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
    return byDayAndPerson.filter(d => d.date === today).reduce((acc, d) => ({ cost: acc.cost + d.cost, profit: acc.profit + d.profit }), { cost: 0, profit: 0 });
  }, [byDayAndPerson]);

  const yesterdayData = useMemo(() => {
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yesterday = y.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
    return byDayAndPerson.filter(d => d.date === yesterday).reduce((acc, d) => ({ cost: acc.cost + d.cost, profit: acc.profit + d.profit }), { cost: 0, profit: 0 });
  }, [byDayAndPerson]);

  const [activeTab, setActiveTab] = useState<'daily' | 'resets'>('daily');
  const [resetLogs, setResetLogs] = useState<any[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    if (activeTab === 'resets') {
      const fetchLogs = async () => {
        setLoadingLogs(true);
        const curShop = getCurrentShopSlug();
        const isNamfon = curShop === 'namfon';
        const searchPattern = isNamfon ? 'history_log_%' : `history_log_${curShop}_%`;

        const { data } = await supabase.from('settings').select('*').like('id', searchPattern);
        if (data) {
          const logs = data.map(d => {
            try {
              return { ...JSON.parse(d.value), id: d.id };
            } catch {
              return null;
            }
          }).filter(Boolean).filter(log => {
            if (isNamfon) {
              return !log.shop_id || log.shop_id === 'namfon';
            } else {
              return log.shop_id === curShop || (log.id && log.id.startsWith(`history_log_${curShop}_`));
            }
          });
          logs.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          setResetLogs(logs);
        }
        setLoadingLogs(false);
      };
      fetchLogs();
    }
  }, [activeTab]);

  return createPortal(
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center p-2.5 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-[24px] sm:rounded-[28px] shadow-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col gap-3 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <ClockIcon className="w-5 h-5 stroke-2" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                  ປະຫວັດລາຍຮັບ-ຕົ້ນທຶນ
                </h3>
                {lastReset ? (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                    Reset ລ່າສຸດ: {lastReset.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">
                    ລາຍງານຍອດຂາຍ ແລະ ຕົ້ນທຶນແຕ່ລະວັນ
                  </p>
                )}
              </div>
            </div>

            {/* Guaranteed Close Button (X) */}
            <button
              type="button"
              onClick={onClose}
              aria-label="ປິດໜ້າຕ່າງ"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 shrink-0"
              title="ປິດໜ້າຕ່າງ (Close)"
            >
              <XMarkIcon className="w-5 h-5 stroke-2" />
            </button>
          </div>

          {/* Controls Row: Tabs & Month Picker */}
          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap sm:flex-nowrap">
            {/* Segmented Tabs */}
            <div className="flex bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('daily')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'daily'
                    ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                ລາຍວັນ
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('resets')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'resets'
                    ? 'bg-white dark:bg-slate-700 text-teal-600 dark:text-teal-300 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                ການລ້າງຍອດ
              </button>
            </div>

            {/* Month Picker */}
            {activeTab === 'daily' && (
              <div className="relative flex items-center">
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="h-9 px-3 bg-slate-50 dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 rounded-xl text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 outline-none focus:border-teal-500 transition-colors cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 flex-1 overflow-y-auto space-y-4">
          {activeTab === 'daily' ? (
            <>
              {/* Summary 3 Cards Grid */}
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                {/* Card 1: Today */}
                <div className="rounded-2xl p-2.5 sm:p-3.5 bg-teal-50/70 dark:bg-teal-950/20 border border-teal-200/70 dark:border-teal-500/25 flex flex-col justify-between">
                  <span className="text-[10px] sm:text-[11px] font-bold text-teal-700 dark:text-teal-300">
                    ມື້ນີ້
                  </span>
                  <div className="mt-1">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight whitespace-nowrap">
                      {todayData.cost > 0 ? `${todayData.cost.toLocaleString()} ₭` : '0 ₭'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 whitespace-nowrap">
                      +{todayData.profit.toLocaleString()} ₭ ກຳໄລ
                    </p>
                  </div>
                </div>

                {/* Card 2: Yesterday */}
                <div className="rounded-2xl p-2.5 sm:p-3.5 bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 flex flex-col justify-between">
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    ມື້ວານ
                  </span>
                  <div className="mt-1">
                    <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tabular-nums tracking-tight whitespace-nowrap">
                      {yesterdayData.cost > 0 ? `${yesterdayData.cost.toLocaleString()} ₭` : '0 ₭'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 whitespace-nowrap">
                      +{yesterdayData.profit.toLocaleString()} ₭ ກຳໄລ
                    </p>
                  </div>
                </div>

                {/* Card 3: Month Total */}
                <div className="rounded-2xl p-2.5 sm:p-3.5 bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-500/25 flex flex-col justify-between">
                  <span className="text-[10px] sm:text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    ລວມເດືອນ
                  </span>
                  <div className="mt-1">
                    <p className="text-xs sm:text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums tracking-tight whitespace-nowrap">
                      {totals.cost > 0 ? `${totals.cost.toLocaleString()} ₭` : '0 ₭'}
                    </p>
                    <p className="text-[10px] sm:text-[11px] font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 whitespace-nowrap">
                      +{totals.profit.toLocaleString()} ₭ ກຳໄລ
                    </p>
                  </div>
                </div>
              </div>

              {/* Daily breakdown table */}
              {byDayAndPerson.length === 0 ? (
                <div className="py-12 text-center text-xs sm:text-sm text-slate-400 dark:text-slate-500">
                  ບໍ່ມີຂໍ້ມູນອໍເດີໃນເດືອນທີ່ເລືອກ
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900/60 shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-50/90 dark:bg-slate-800/60 text-[11px] font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-800">
                          <th className="text-left py-2.5 px-3">ວັນທີ</th>
                          <th className="text-left py-2.5 px-2">ຜູ້ສັ່ງ</th>
                          <th className="text-center py-2.5 px-2">ອໍເດີ</th>
                          <th className="text-right py-2.5 px-3">ຕົ້ນທຶນ</th>
                          <th className="text-right py-2.5 px-3">ກຳໄລ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {byDayAndPerson.map((d) => (
                          <tr
                            key={`${d.date}_${d.person}`}
                            className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              {d.date}
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold border border-amber-200/60 dark:border-amber-500/20">
                                {d.person}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              {d.count}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                              {d.cost > 0 ? `${d.cost.toLocaleString()} ₭` : '0 ₭'}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-extrabold tabular-nums whitespace-nowrap ${
                                d.profit >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {d.profit >= 0 ? `+${d.profit.toLocaleString()} ₭` : `${d.profit.toLocaleString()} ₭`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700 font-extrabold text-xs sm:text-sm">
                          <td colSpan={2} className="py-3 px-3 text-slate-900 dark:text-white">
                            ລວມທັງໝົດ ({totals.count} ອໍເດີ)
                          </td>
                          <td className="py-3 px-2 text-center text-slate-600 dark:text-slate-300">
                            {totals.count}
                          </td>
                          <td className="py-3 px-3 text-right text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                            {totals.cost > 0 ? `${totals.cost.toLocaleString()} ₭` : '0 ₭'}
                          </td>
                          <td
                            className={`py-3 px-3 text-right tabular-nums whitespace-nowrap ${
                              totals.profit >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {totals.profit >= 0 ? `+${totals.profit.toLocaleString()} ₭` : `${totals.profit.toLocaleString()} ₭`}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {loadingLogs ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                  <div className="w-5 h-5 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs">ກຳລັງໂຫຼດປະຫວັດການລ້າງຍອດ...</span>
                </div>
              ) : resetLogs.length === 0 ? (
                <div className="py-12 text-center text-xs sm:text-sm text-slate-400 dark:text-slate-500">
                  ຍັງບໍ່ມີປະຫວັດການລ້າງຍອດ
                </div>
              ) : (
                resetLogs.map((log: any, idx: number) => (
                  <div
                    key={log.id || idx}
                    className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-800/60 flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200 font-mono">
                          {new Date(log.date).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10.5px] font-bold">
                          👤 {log.by || 'ບໍ່ລະບຸ'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                        ລ້າງຍອດເພື່ອເລີ່ມນັບຮອບໃໝ່
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                        +{fmtNum(log.profit || 0)} ₭
                      </span>
                      <span className="text-[10px] text-slate-400 block">ກຳໄລສະສົມຕອນນັ້ນ</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Modal Bottom Footer */}
        <div className="p-3.5 sm:p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer active:scale-95"
          >
            ປິດໜ້າຕ່າງ
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ═══════════════════════════════════════════════════════════════════════
// Helper: Check if all active items in order have arrived
// ═══════════════════════════════════════════════════════════════════════
