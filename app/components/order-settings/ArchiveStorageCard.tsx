'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Database,
  Search,
  RefreshCw,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  X,
  Package,
  MapPin,
  Phone,
  Calendar,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { fetchAllOrders } from '@/app/lib/orderFetch';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { ResilientImage } from '@/app/components/ResilientImage';
import {
  ARCHIVE_AGE_OPTIONS,
  DEFAULT_ARCHIVE_AGE_DAYS,
  type ArchiveAgeDays,
  type ArchivableOrderRecord,
  type ArchiveProgressUpdate,
  type ArchiveStatsResponse,
  archiveEligibleOrdersForShop,
  clearArchiveClientCache,
  fetchArchivedOrders,
  fetchArchiveStats,
  formatArchiveBytes,
  selectArchivableOrders,
} from '@/app/lib/archiveUtils';

interface ArchiveStorageCardProps {
  shopSlug: string;
}

const fmtLak = (n?: number | null) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ₭`;

const fmtDate = (raw?: string | null) => {
  if (!raw) return '-';
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return String(raw);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export default function ArchiveStorageCard({ shopSlug }: ArchiveStorageCardProps) {
  const cleanShop = (shopSlug || 'namfon').trim().toLowerCase();

  // Eligibility & Supabase scan state
  const [minAgeDays, setMinAgeDays] = useState<ArchiveAgeDays>(DEFAULT_ARCHIVE_AGE_DAYS);
  const [liveOrders, setLiveOrders] = useState<ArchivableOrderRecord[]>([]);
  const [loadingLive, setLoadingLive] = useState(true);

  // D1 stats & archive history state (lazy-loaded to avoid unnecessary D1 reads)
  const [stats, setStats] = useState<ArchiveStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [archivedOrders, setArchivedOrders] = useState<ArchivableOrderRecord[]>([]);
  const [archivedTotal, setArchivedTotal] = useState(0);
  const [hasMoreArchived, setHasMoreArchived] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  // Archiving execution state
  const [archiving, setArchiving] = useState(false);
  const [progress, setProgress] = useState<ArchiveProgressUpdate | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Read-only detail viewer modal
  const [selectedOrder, setSelectedOrder] = useState<ArchivableOrderRecord | null>(null);

  const loadLiveOrders = useCallback(async () => {
    setLoadingLive(true);
    try {
      const { data } = await fetchAllOrders({
        select: '*',
        orderColumn: 'created_at',
        ascending: false,
        shopScope: cleanShop,
      });
      setLiveOrders(Array.isArray(data) ? (data as ArchivableOrderRecord[]) : []);
    } catch {
      setLiveOrders([]);
    } finally {
      setLoadingLive(false);
    }
  }, [cleanShop]);

  const loadD1Stats = useCallback(
    async (forceRefresh = false) => {
      setLoadingStats(true);
      try {
        const res = await fetchArchiveStats({ forceRefresh, shopSlug: cleanShop });
        setStats(res);
      } finally {
        setLoadingStats(false);
      }
    },
    [cleanShop]
  );

  const loadArchivedList = useCallback(
    async (query: string, offset = 0, append = false, forceRefresh = false) => {
      setLoadingHistory(true);
      setHistoryLoaded(true);
      try {
        const res = await fetchArchivedOrders({
          q: query,
          limit: 20,
          offset,
          forceRefresh,
          shopSlug: cleanShop,
        });
        if (res.ok) {
          setArchivedOrders((prev) => (append ? [...prev, ...res.orders] : res.orders));
          setArchivedTotal(res.total);
          setHasMoreArchived(res.hasMore);
        } else if (!append) {
          setArchivedOrders([]);
          setArchivedTotal(0);
          setHasMoreArchived(false);
        }
      } finally {
        setLoadingHistory(false);
      }
    },
    [cleanShop]
  );

  // On mount: load ONLY O(1) stats (cached 5 min) + live eligible count — never auto-fetch D1 order list!
  useEffect(() => {
    void Promise.all([loadLiveOrders(), loadD1Stats(false)]);
  }, [loadLiveOrders, loadD1Stats]);

  const refreshAll = useCallback(async () => {
    clearArchiveClientCache(cleanShop);
    const tasks: Promise<unknown>[] = [loadLiveOrders(), loadD1Stats(true)];
    if (historyLoaded) {
      tasks.push(loadArchivedList(appliedQuery, 0, false, true));
    }
    await Promise.all(tasks);
  }, [appliedQuery, cleanShop, historyLoaded, loadArchivedList, loadD1Stats, loadLiveOrders]);

  const eligibleOrders = useMemo(
    () =>
      selectArchivableOrders(liveOrders, {
        shopSlug: cleanShop,
        minAgeDays,
      }),
    [liveOrders, cleanShop, minAgeDays]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    setAppliedQuery(q);
    void loadArchivedList(q, 0, false);
  };

  const handleArchiveNow = async () => {
    if (archiving || eligibleOrders.length === 0) return;
    const confirmed = confirm(
      `ຢືນຢັນຍ້າຍອໍເດີທີ່ປິດງານແລ້ວ ແລະ ເກົ່າກວ່າ ${minAgeDays} ວັນ ຈຳນວນ ${eligibleOrders.length} ອໍເດີ ໄປເກັບໄວ້ໃນ Cloudflare D1 Archive?\n\n• ລະບົບຈະບັນທຶກ ແລະ ຢືນຢັນຄົບໃນ D1 ກ່ອນແລ້ວຈຶ່ງລຶບອອກຈາກ Supabase\n• ຮູບພາບສິນຄ້າ ແລະ ສະລິບໃນ R2 ຈະບໍ່ຖືກລຶບ 100%`
    );
    if (!confirmed) return;

    setArchiving(true);
    setFeedback(null);
    setProgress({
      processed: 0,
      total: eligibleOrders.length,
      archivedCount: 0,
      deletedCount: 0,
      batchIndex: 0,
      totalBatches: Math.ceil(eligibleOrders.length / 50),
    });

    try {
      const res = await archiveEligibleOrdersForShop({
        orders: liveOrders,
        shopSlug: cleanShop,
        minAgeDays,
        batchSize: 50,
        onProgress: (p) => setProgress(p),
      });

      if (res.ok) {
        setFeedback({
          type: 'success',
          text: `ຍ້າຍສຳເລັດ ${res.archivedCount.toLocaleString()} ອໍເດີ ໄປເກັບໃນ Cloudflare D1 ແລະ ຄືນພື້ນທີ່ Supabase ແລ້ວ!`,
        });
      } else {
        setFeedback({
          type: 'error',
          text: `ຢຸດການຍ້າຍຢ່າງປອດໄພ (${res.archivedCount} ບັນທຶກແລ້ວ): ${res.error || 'ເກີດຂໍ້ຜິດພາດ'}`,
        });
      }

      await refreshAll();
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'ເກີດຂໍ້ຜິດພາດໃນການ Archive ຂໍ້ມູນ',
      });
    } finally {
      setArchiving(false);
    }
  };

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.processed / progress.total) * 100))
      : 0;

  return (
    <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm p-4 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Archive className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                ຄັງປະຫວັດອໍເດີເກົ່າ (Cloudflare D1 Archive)
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                ຟຣີ 5 GB
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ຍ້າຍອໍເດີປິດງານເກົ່າໄປເກັບໃນ D1 ເພື່ອປະຢັດພື້ນທີ່ Supabase — ຮູບໃນ R2 ຢູ່ຄົບ 100%
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshAll()}
          disabled={loadingLive || loadingStats || archiving}
          className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          title="ໂຫຼດຂໍ້ມູນໃໝ່"
        >
          <RefreshCw
            className={`w-4 h-4 ${loadingLive || loadingStats ? 'animate-spin' : ''}`}
          />
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Stats Grid: Eligible (Supabase) vs Archived (Cloudflare D1) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              ພ້ອມຍ້າຍຈາກ Supabase
            </span>
            <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 p-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700">
              {ARCHIVE_AGE_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  disabled={archiving}
                  onClick={() => setMinAgeDays(days)}
                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-extrabold transition-colors cursor-pointer ${
                    minAgeDays === days
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800'
                  }`}
                >
                  {days} ວັນ
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white font-mono">
              {loadingLive ? '...' : eligibleOrders.length.toLocaleString()}
            </span>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
              ອໍເດີປິດງານ (&gt;{minAgeDays} ວັນ)
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleArchiveNow()}
            disabled={archiving || loadingLive || eligibleOrders.length === 0}
            className="w-full h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-black shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {archiving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>ກຳລັງຍ້າຍ ({progressPct}%)...</span>
              </>
            ) : (
              <>
                <Archive className="w-4 h-4" />
                <span>
                  {eligibleOrders.length > 0
                    ? `ຍ້າຍ ${eligibleOrders.length.toLocaleString()} ອໍເດີໄປເກັບໃນ D1`
                    : 'ຍັງບໍ່ມີອໍເດີເກົ່າພ້ອມຍ້າຍ'}
                </span>
              </>
            )}
          </button>
        </div>

        <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/70 dark:border-indigo-800/40 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" />
              <span>ເກັບໄວ້ໃນ Cloudflare D1</span>
            </span>
            <span className="text-[10.5px] font-mono font-bold text-slate-500 dark:text-slate-400">
              @{cleanShop}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-black text-indigo-700 dark:text-indigo-300 font-mono">
              {loadingStats ? '...' : (stats?.totalOrders ?? 0).toLocaleString()}
            </span>
            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
              ອໍເດີ · {formatArchiveBytes(stats?.estimatedBytes ?? 0)} / 5 GB
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>ຢືນຢັນ 2 ຂັ້ນຕອນ + ຮູບ R2 ຢູ່ຄົບ</span>
            </span>
            {stats?.lastArchivedAt && (
              <span className="font-mono">{fmtDate(stats.lastArchivedAt)}</span>
            )}
          </div>
        </div>
      </div>

      {/* Progress Bar during Archive */}
      {archiving && progress && (
        <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-indigo-800 dark:text-indigo-200">
            <span>
              ຊຸດທີ {progress.batchIndex}/{progress.totalBatches} · ບັນທຶກ D1 ແລ້ວ{' '}
              {progress.archivedCount.toLocaleString()}/{progress.total.toLocaleString()}
            </span>
            <span className="font-mono">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-indigo-200/70 dark:bg-indigo-900 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Read-Only D1 Archive Search & History */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ຄົ້ນຫາປະຫວັດໃນ D1 (ຊື່ລູກຄ້າ, ເບີໂທ, ລະຫັດອໍເດີ)..."
              className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={loadingHistory}
            className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black shrink-0 cursor-pointer active:scale-95 disabled:opacity-50"
          >
            ຄົ້ນຫາ
          </button>
        </form>

        {!historyLoaded ? (
          <div className="flex flex-col items-center justify-center py-3 gap-2">
            {(stats?.totalOrders ?? 0) > 0 ? (
              <button
                type="button"
                onClick={() => void loadArchivedList('', 0, false)}
                className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>ເປີດເບິ່ງປະຫວັດໃນ D1 ({(stats?.totalOrders ?? 0).toLocaleString()} ລາຍການ)</span>
              </button>
            ) : (
              <p className="text-xs text-slate-400">ຍັງບໍ່ມີອໍເດີໃນຄັງ Cloudflare D1 Archive</p>
            )}
          </div>
        ) : loadingHistory && archivedOrders.length === 0 ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>ກຳລັງໂຫຼດປະຫວັດຈາກ Cloudflare D1...</span>
          </div>
        ) : archivedOrders.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-4">
            {appliedQuery
              ? `ບໍ່ພົບອໍເດີທີ່ກົງກັບ "${appliedQuery}" ໃນຄັງ D1`
              : 'ຍັງບໍ່ມີອໍເດີໃນຄັງ Cloudflare D1 Archive'}
          </p>
        ) : (
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-400">
              ພົບ {archivedTotal.toLocaleString()} ລາຍການ (ໂໝດອ່ານຢ່າງດຽວ)
            </div>
            <div className="space-y-1.5 max-h-[320px] overflow-y-auto pr-0.5">
              {archivedOrders.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => setSelectedOrder(ord)}
                  className="w-full text-left p-3 rounded-xl bg-slate-50/90 hover:bg-indigo-50/50 dark:bg-slate-800/40 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {ord.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        {ord.status || '-'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-x-2">
                      <span className="font-mono">{ord.phone || ord.customer_phone || '-'}</span>
                      <span>· {fmtDate(ord.order_date)}</span>
                      <span className="font-mono text-slate-400">
                        #{String(ord.id).slice(-6).toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-black text-teal-700 dark:text-teal-400 font-mono">
                        {fmtLak(ord.total_sales ?? ord.price)}
                      </div>
                      <div className="text-[10px] text-slate-400 inline-flex items-center gap-0.5">
                        <Eye className="w-3 h-3" /> ເບິ່ງ
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  </div>
                </button>
              ))}
            </div>

            {hasMoreArchived && (
              <button
                type="button"
                disabled={loadingHistory}
                onClick={() => void loadArchivedList(appliedQuery, archivedOrders.length, true)}
                className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
              >
                {loadingHistory ? 'ກຳລັງໂຫຼດ...' : 'ໂຫຼດເພີ່ມ'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Read-Only Archived Order Detail Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-lg max-h-[86dvh] overflow-y-auto rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-black mb-1">
                  <Archive className="w-3 h-3" /> ປະຫວັດ D1 (ອ່ານຢ່າງດຽວ)
                </span>
                <h4 className="text-base font-black text-slate-900 dark:text-white">
                  {selectedOrder.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
                </h4>
                <p className="text-[11px] font-mono text-slate-400">
                  ID: {selectedOrder.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> ເບີໂທ
                </span>
                <p className="font-mono font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {selectedOrder.phone || selectedOrder.customer_phone || '-'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                  <Calendar className="w-3 h-3" /> ວັນທີອໍເດີ · ສະຖານະ
                </span>
                <p className="font-bold text-slate-800 dark:text-slate-100 mt-0.5">
                  {fmtDate(selectedOrder.order_date)} · {selectedOrder.status || '-'}
                </p>
              </div>
            </div>

            {(selectedOrder.transport || selectedOrder.village || selectedOrder.province) && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs space-y-0.5">
                <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> ຂົນສົ່ງ & ທີ່ຢູ່
                </span>
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  {[
                    selectedOrder.transport,
                    selectedOrder.village,
                    selectedOrder.district,
                    selectedOrder.province,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            )}

            {/* Items List (with preserved R2 images!) */}
            <div className="space-y-2">
              <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Package className="w-3.5 h-3.5" /> ລາຍການສິນຄ້າ (
                {Array.isArray(selectedOrder.items) ? selectedOrder.items.length : 0})
              </span>
              <div className="space-y-2">
                {(Array.isArray(selectedOrder.items) ? selectedOrder.items : []).map((it, idx) => {
                  const imgSrc = getItemImageUrl(it as Record<string, unknown>);
                  return (
                    <div
                      key={it.id || idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 flex items-center gap-3"
                    >
                      {imgSrc ? (
                        <div className="w-11 h-11 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                          <ResilientImage
                            src={imgSrc}
                            alt={it.name || 'Item'}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-slate-200/70 dark:bg-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {it.name || 'ສິນຄ້າ'}
                        </p>
                        {it.description && (
                          <p className="text-[10.5px] text-slate-500 truncate">{it.description}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-black font-mono text-slate-900 dark:text-white">
                          {fmtLak((Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1))}
                        </p>
                        <p className="text-[10px] text-slate-400">x{Math.max(1, Number(it.qty) || 1)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Financial Summary */}
            <div className="p-3.5 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50 grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] font-bold text-slate-500">ຍອດຂາຍ</p>
                <p className="text-xs font-black font-mono text-slate-900 dark:text-white">
                  {fmtLak(selectedOrder.total_sales ?? selectedOrder.price)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-500">ມັດຈຳ</p>
                <p className="text-xs font-black font-mono text-amber-600 dark:text-amber-400">
                  {fmtLak(selectedOrder.deposit)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-500">ກຳໄລ</p>
                <p className="text-xs font-black font-mono text-emerald-600 dark:text-emerald-400">
                  {fmtLak(selectedOrder.total_profit)}
                </p>
              </div>
            </div>

            {selectedOrder.archived_at && (
              <p className="text-[10.5px] text-slate-400 text-center font-mono">
                Archive ເມື່ອ: {fmtDate(selectedOrder.archived_at)}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
