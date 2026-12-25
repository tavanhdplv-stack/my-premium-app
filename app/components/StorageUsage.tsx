'use client';

import React, { useEffect, useState, useCallback, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/app/lib/supabase';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';
import { getShopQuotaConfig, getAdminContactPhone } from '@/app/lib/authUtils';
import { Database, Image as ImageIcon, X, HardDrive, AlertTriangle, CheckCircle2, Sparkles, RefreshCw, Activity, ChevronRight, Archive } from 'lucide-react';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { getWhatsAppUrl } from '@/app/lib/phoneUtils';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { fetchAllOrders, fetchStockRows } from '@/app/lib/orderFetch';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';
import {
  clearRumMetrics,
  formatRumValue,
  readApiTimings,
  readRumSamples,
  summarizeRumSamples,
  type RumMetricName,
  type RumSummary,
} from '@/app/lib/rumMetrics';
import {
  MAX_R2_USAGE_PAGES,
  readStorageUsageCache,
  writeStorageUsageCache,
  clearStorageUsageCache,
  shouldRefreshStorageOnKey,
} from '@/app/lib/storageUsageCache';
import {
  D1_FREE_TIER_LIMIT_BYTES,
  fetchArchiveStats,
  formatArchiveBytes,
  type ArchiveStatsResponse,
} from '@/app/lib/archiveUtils';
import { getCloudflareMigrationFlags } from '@/app/lib/cloudflareBackendFlags';

async function getR2ImageStorageUsage(): Promise<{ bytes: number; files: number }> {
  const uploadUrl = (process.env.NEXT_PUBLIC_R2_UPLOAD_URL || '').trim();
  if (!uploadUrl) return { bytes: 0, files: 0 };

  const jwt = getActiveSessionJwt();
  if (!jwt) throw new Error('R2 usage requires an authenticated admin session.');

  const usageUrl = new URL(uploadUrl);
  usageUrl.pathname = usageUrl.pathname.replace(/\/upload\/?$/, '/usage');
  let bytes = 0;
  let files = 0;
  let cursor: string | null = null;
  let pages = 0;
  const seenCursors = new Set<string>();

  do {
    pages += 1;
    const pageUrl = new URL(usageUrl.toString());
    if (cursor) pageUrl.searchParams.set('cursor', cursor);
    const response = await fetchWithTimeout(
      pageUrl,
      { headers: { Authorization: `Bearer ${jwt}` } },
      15_000
    );
    const result = await response.json();
    if (!response.ok || !result?.ok) {
      throw new Error(result?.error || `Cloudflare R2 usage request failed (${response.status}).`);
    }

    bytes += Number(result.bytes) || 0;
    files += Number(result.files) || 0;
    const next = typeof result.nextCursor === 'string' && result.nextCursor ? result.nextCursor : null;
    if (!next || seenCursors.has(next) || pages >= MAX_R2_USAGE_PAGES) {
      cursor = null;
    } else {
      seenCursors.add(next);
      cursor = next;
    }
  } while (cursor);

  return { bytes, files };
}

async function getShopScopedImageUsage(shopSlug: string): Promise<{ bytes: number; files: number }> {
  const uniqueImages = new Set<string>();
  let totalBytes = 0;

  const collectImageRef = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const val = raw.trim();
    if (!val || uniqueImages.has(val)) return;
    uniqueImages.add(val);
    if (val.startsWith('data:image/')) {
      const commaIdx = val.indexOf(',');
      const b64Len = commaIdx >= 0 ? val.length - commaIdx - 1 : val.length;
      totalBytes += Math.max(0, Math.round((b64Len * 3) / 4));
    } else if (/^https?:\/\//i.test(val)) {
      // Compressed WebP/JPEG uploads average ~120 KB per image
      totalBytes += 120_000;
    }
  };

  try {
    // Reuse shared shop-scoped orderFetch cache when available to avoid extra DB egress
    const [{ data: orderRows }, { data: stockRows }] = await Promise.all([
      fetchAllOrders({ select: 'image_url, items', cacheTtlMs: 30_000, shopScope: shopSlug }),
      fetchStockRows(undefined, { select: 'image_url', cacheTtlMs: 30_000, shopScope: shopSlug }),
    ]);

    if (Array.isArray(orderRows)) {
      for (const row of orderRows as Array<{ image_url?: string; items?: unknown }>) {
        collectImageRef(row.image_url);
        const items = Array.isArray(row.items)
          ? (row.items as Array<{ image_url?: string; imageUrl?: string; image?: string }>)
          : [];
        for (const it of items) {
          collectImageRef(it?.image_url);
          collectImageRef(it?.imageUrl);
          collectImageRef(it?.image);
        }
      }
    }

    if (Array.isArray(stockRows)) {
      for (const s of stockRows as Array<{ image_url?: string }>) {
        collectImageRef(s.image_url);
      }
    }
  } catch {}

  return { bytes: totalBytes, files: uniqueImages.size };
}

const emptySubscribe = () => () => {};

export default function StorageUsage({ variant = 'header' }: { variant?: 'header' | 'settings' }) {
  const [orderCount, setOrderCount] = useState<number>(0);
  const [dbUsedMb, setDbUsedMb] = useState<number>(0);
  const [imgUsedMb, setImgUsedMb] = useState<number>(0);
  const [imgFileCount, setImgFileCount] = useState(0);
  const [imgStorageStatus, setImgStorageStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [dbLimitMb, setDbLimitMb] = useState<number>(500);
  const [imgLimitMb, setImgLimitMb] = useState<number>(1000);
  const [excessFeeLak, setExcessFeeLak] = useState<number>(50000);
  const [isPrimary, setIsPrimary] = useState<boolean>(true);
  const [shopName, setShopName] = useState<string>('PreOrder');
  const [shopSlug, setShopSlug] = useState<string>('namfon');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [adminPhone, setAdminPhone] = useState<string>('2055796816');
  const [rumSummary, setRumSummary] = useState<RumSummary | null>(null);
  const [d1Stats, setD1Stats] = useState<ArchiveStatsResponse | null>(null);
  const [d1Status, setD1Status] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const inFlightRef = useRef(false);

  const refreshRumSummary = useCallback(() => {
    setRumSummary(summarizeRumSamples(readRumSamples(), readApiTimings()));
  }, []);

  const fetchD1Stats = useCallback(async (forceRefresh = false) => {
    const currentSlug = getCurrentShopSlug() || 'namfon';
    setD1Status('loading');
    try {
      const res = await fetchArchiveStats({ forceRefresh, shopSlug: currentSlug });
      if (res.ok) {
        setD1Stats(res);
        setD1Status('ready');
      } else {
        setD1Status('error');
      }
    } catch {
      setD1Status('error');
    }
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    refreshRumSummary();
    const onUpdate = () => refreshRumSummary();
    window.addEventListener('rum_vitals_updated', onUpdate);
    return () => window.removeEventListener('rum_vitals_updated', onUpdate);
  }, [modalOpen, refreshRumSummary]);

  const fetchUsage = useCallback(async (forceRefresh = false) => {
    const currentSlug = getCurrentShopSlug() || 'namfon';
    setShopSlug(currentSlug);
    if (typeof window !== 'undefined') {
      setShopName(localStorage.getItem('shopName') || (currentSlug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : `ຮ້ານ @${currentSlug}`));
    }

    if (!forceRefresh) {
      const cached = readStorageUsageCache(currentSlug);
      if (cached) {
        setOrderCount(cached.orderCount);
        setDbUsedMb(cached.dbUsedMb);
        setImgUsedMb(cached.imgUsedMb);
        setImgFileCount(cached.imgFileCount);
        setDbLimitMb(cached.dbLimitMb);
        setImgLimitMb(cached.imgLimitMb);
        setExcessFeeLak(cached.excessFeeLak);
        setIsPrimary(cached.isPrimary);
        if (cached.adminPhone) setAdminPhone(cached.adminPhone);
        setImgStorageStatus('ready');
        setLoading(false);
        return;
      }
    } else {
      clearStorageUsageCache(currentSlug);
    }

    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setImgStorageStatus('loading');
    try {
      // Count shop-scoped orders using lightweight HEAD count instead of downloading all rows
      const fetchShopOrderCount = async (): Promise<number> => {
        const isNamfon = currentSlug === 'namfon' || currentSlug === '2055796816' || currentSlug === '02055796816';
        let query = supabase.from('orders').select('id', { count: 'exact', head: true });
        if (isNamfon) {
          query = query.or('shop_id.eq.namfon,shop_id.eq.2055796816,shop_id.eq.02055796816,shop_id.is.null');
        } else {
          query = query.eq('shop_id', currentSlug);
        }
        const { count, error } = await query;
        if (!error && typeof count === 'number') {
          return count;
        }
        return 0;
      };

      const [quotaCfg, count, primaryAdminPhone] = await Promise.all([
        getShopQuotaConfig(currentSlug),
        fetchShopOrderCount(),
        getAdminContactPhone(),
      ]);

      const resolvedAdminPhone = primaryAdminPhone || '2055796816';
      if (primaryAdminPhone) {
        setAdminPhone(primaryAdminPhone);
      }

      setDbLimitMb(quotaCfg.dbLimitMb);
      setImgLimitMb(quotaCfg.imgLimitMb);
      setExcessFeeLak(quotaCfg.excessFeeLak);
      setIsPrimary(quotaCfg.isPrimary);

      setOrderCount(count);
      const calcDbMb = count === 0 ? 0 : Number(((count * 2) / 1000).toFixed(2));
      setDbUsedMb(calcDbMb);

      const r2Usage = quotaCfg.isPrimary
        ? await getR2ImageStorageUsage()
        : await getShopScopedImageUsage(currentSlug);
      const nextImgUsedMb = Number((r2Usage.bytes / 1_000_000).toFixed(2));
      setImgUsedMb(nextImgUsedMb);
      setImgFileCount(r2Usage.files);
      setImgStorageStatus('ready');

      writeStorageUsageCache(currentSlug, {
        orderCount: count,
        dbUsedMb: calcDbMb,
        imgUsedMb: nextImgUsedMb,
        imgFileCount: r2Usage.files,
        dbLimitMb: quotaCfg.dbLimitMb,
        imgLimitMb: quotaCfg.imgLimitMb,
        excessFeeLak: quotaCfg.excessFeeLak,
        isPrimary: quotaCfg.isPrimary,
        adminPhone: resolvedAdminPhone,
      });
    } catch (err) {
      console.error('Error fetching storage usage:', err);
      setImgStorageStatus('error');
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsage(false);

    const handleQuotaRefresh = () => {
      fetchUsage(true);
    };
    const handleStorageEvent = (e: StorageEvent) => {
      if (shouldRefreshStorageOnKey(e.key)) {
        fetchUsage(false);
      }
    };
    window.addEventListener('storageQuotaUpdated', handleQuotaRefresh);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener('storageQuotaUpdated', handleQuotaRefresh);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, [fetchUsage]);

  // Admin: percentage is measured against the real system capacity (DB 500MB / Storage 1GB) — no quota fee
  const formattedAdminPhone = adminPhone.startsWith('0') ? adminPhone : `0${adminPhone}`;
  const waText = `ສະບາຍດີ Admin ຂ້ອຍຕິດຕໍ່ມາຈາກຮ້ານ "${shopName}" (@${shopSlug}) ຕ້ອງການສອບຖາມເລື່ອງພື້ນທີ່ / ໂຄຕ້າຮ້ານຄ້າ PreOrder`;
  const waUrl = getWhatsAppUrl(adminPhone, waText);

  const effDbLimit = isPrimary ? 500 : dbLimitMb;
  const effImgLimit = isPrimary ? (process.env.NEXT_PUBLIC_R2_UPLOAD_URL ? 10000 : 1000) : imgLimitMb;
  const dbUsagePct = orderCount === 0 ? 0 : Number(Math.max(0.01, (dbUsedMb / Math.max(1, effDbLimit)) * 100).toFixed(2));
  const imgUsagePct =
    imgStorageStatus !== 'ready' || imgUsedMb <= 0
      ? 0
      : Number(Math.max(0.01, (imgUsedMb / Math.max(1, effImgLimit)) * 100).toFixed(2));

  // Actual Remaining Space & Remaining Percentages (พื้นที่ที่เหลือจริง)
  const dbRemainingMb = Math.max(0, Number((effDbLimit - dbUsedMb).toFixed(2)));
  const imgRemainingMb = Math.max(0, Number((effImgLimit - imgUsedMb).toFixed(2)));
  const dbRemainingPct = Number(Math.max(0, Math.min(100, 100 - dbUsagePct)).toFixed(1));
  const imgRemainingPct = Number(Math.max(0, Math.min(100, 100 - imgUsagePct)).toFixed(1));

  const isOverQuota = !isPrimary && (dbRemainingMb <= 0 || (imgStorageStatus === 'ready' && imgRemainingMb <= 0));
  const isNearQuota = !isPrimary && !isOverQuota && (dbRemainingPct <= 20 || (imgStorageStatus === 'ready' && imgRemainingPct <= 20));

  const fmtMb = (mb: number) => {
    if (mb >= 1000) return `${(mb / 1000).toFixed(2)} GB`;
    if (mb >= 100) return `${Math.round(mb)} MB`;
    return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  };
  const imgLabel = imgStorageStatus === 'ready' ? `${imgRemainingPct}%` : imgStorageStatus === 'loading' ? '...' : '—';

  const cfFlags = getCloudflareMigrationFlags();
  const isCfD1Active = cfFlags.ordersPrimary || cfFlags.notes || cfFlags.storefront;
  const d1LimitBytes = d1Stats?.freeTierLimitBytes || D1_FREE_TIER_LIMIT_BYTES;
  const d1CoreBytes = d1Stats?.coreDbBytes || 0;
  const d1ArchiveBytes = d1Stats?.estimatedBytes || 0;
  const d1CoreOrders = d1Stats?.coreOrderCount ?? orderCount;
  const d1ArchiveOrders = d1Stats?.totalOrders || 0;
  const d1UsedBytes = d1CoreBytes + d1ArchiveBytes;
  const d1RemainingBytes = Math.max(0, d1LimitBytes - d1UsedBytes);
  const d1UsedPct =
    d1Status === 'ready' && d1UsedBytes > 0
      ? Number(Math.max(0.01, (d1UsedBytes / Math.max(1, d1LimitBytes)) * 100).toFixed(2))
      : 0;
  const d1RemainingPct = Number(Math.max(0, Math.min(100, 100 - d1UsedPct)).toFixed(1));
  const d1Label = d1Status === 'ready' ? `${d1RemainingPct}%` : d1Status === 'loading' ? '...' : '—';

  if (loading) {
    if (variant === 'settings') {
      return (
        <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] px-4 py-3.5 flex items-center justify-between gap-3 animate-pulse">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-slate-200 dark:bg-slate-700 shrink-0" />
            <div className="space-y-1.5">
              <div className="w-36 h-3.5 bg-slate-200 dark:bg-slate-700 rounded-md" />
              <div className="w-24 h-2.5 bg-slate-100 dark:bg-slate-800 rounded-md" />
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="w-12 h-5 bg-slate-200 dark:bg-slate-700 rounded-full" />
            <div className="w-12 h-5 bg-slate-200 dark:bg-slate-700 rounded-full" />
          </div>
        </div>
      );
    }
    return (
      <div className="h-9 sm:h-10 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 bg-white/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 rounded-xl shadow-xs animate-pulse shrink-0">
        <div className="w-4 h-4 bg-slate-200 dark:bg-slate-700 rounded-md"></div>
        <div className="w-6 h-3 bg-slate-200 dark:bg-slate-700 rounded-md"></div>
        <div className="w-[1px] h-3.5 bg-slate-200 dark:bg-slate-700"></div>
        <div className="w-4 h-4 bg-slate-200 dark:bg-slate-700 rounded-md"></div>
        <div className="w-6 h-3 bg-slate-200 dark:bg-slate-700 rounded-md"></div>
      </div>
    );
  }

  return (
    <>
      {variant === 'settings' ? (
        <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              fetchUsage(false);
              fetchD1Stats(false);
              setModalOpen(true);
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer active:scale-[0.995]"
          >
            <div className="flex items-center gap-3.5 min-w-0 text-left">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-xs ${
                  isOverQuota
                    ? 'bg-gradient-to-br from-rose-500 to-red-600 text-white'
                    : isNearQuota
                    ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white'
                    : 'bg-gradient-to-br from-indigo-500 to-teal-500 text-white'
                }`}
              >
                <HardDrive className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[14px] sm:text-[15px] font-bold text-slate-900 dark:text-white truncate block">
                  ພື້ນທີ່ຖານຂໍ້ມູນ &amp; ຮູບພາບ
                </span>
                <span className="text-[11px] text-slate-400 dark:text-slate-400 truncate block mt-0.5">
                  ເຫຼືອ DB {fmtMb(dbRemainingMb)} • ຮູບ {imgStorageStatus === 'ready' ? fmtMb(imgRemainingMb) : '...'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  dbRemainingPct <= 10
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : dbRemainingPct <= 25
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                }`}
              >
                <Database className="w-3 h-3" />
                {dbRemainingPct}%
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold tabular-nums ${
                  imgStorageStatus !== 'ready'
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                    : imgRemainingPct <= 10
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : imgRemainingPct <= 25
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <ImageIcon className="w-3 h-3" />
                {imgLabel}
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            </div>
          </button>
        </div>
      ) : (
      <button
        type="button"
        onClick={() => {
          fetchUsage(false);
          fetchD1Stats(false);
          setModalOpen(true);
        }}
        className={`h-9 sm:h-10 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 backdrop-blur-md border rounded-xl shadow-xs transition-all duration-200 cursor-pointer active:scale-95 group shrink-0 ${
          isOverQuota
            ? 'bg-rose-50/90 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/40 hover:bg-rose-100/80'
            : isNearQuota
            ? 'bg-amber-50/90 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/40 hover:bg-amber-100/80'
            : 'bg-white/80 dark:bg-slate-800/80 border-slate-200/80 dark:border-slate-700/80 hover:bg-white dark:hover:bg-slate-800'
        }`}
        title={`ພື້ນທີ່ທີ່ເຫຼືອຈິງ: ຖານຂໍ້ມູນ ${fmtMb(dbRemainingMb)} (${dbRemainingPct}%) • ຮູບພາບ ${fmtMb(imgRemainingMb)} (${imgRemainingPct}%)`}
      >
        <div className="flex items-center gap-1 sm:gap-1.5">
          <div className="w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-md bg-indigo-500/10 dark:bg-indigo-500/20 flex items-center justify-center shrink-0">
            <Database className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-indigo-600 dark:text-indigo-400 group-hover:scale-110 transition-transform" />
          </div>
          <span className={`text-[10px] sm:text-xs font-black tabular-nums tracking-tight whitespace-nowrap ${
            dbRemainingPct <= 10 ? 'text-rose-600 dark:text-rose-400' : dbRemainingPct <= 25 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
          }`}>
            {dbRemainingPct}%
          </span>
        </div>

        <div className="w-[1px] h-3.5 bg-slate-200 dark:bg-slate-700 rounded-full shrink-0"></div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          <div className="w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-md bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
            <ImageIcon className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform" />
          </div>
          <span className={`text-[10px] sm:text-xs font-black tabular-nums tracking-tight whitespace-nowrap ${
            imgStorageStatus !== 'ready' ? 'text-slate-400' : imgRemainingPct <= 10 ? 'text-rose-600 dark:text-rose-400' : imgRemainingPct <= 25 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'
          }`}>
            {imgLabel}
          </span>
        </div>

        {isOverQuota && (
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
        )}
      </button>
      )}

            {mounted &&
        modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="w-full max-w-sm sm:max-w-md max-h-[85vh] rounded-[24px] sm:rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Header (Compact & Clean) */}
              <div className="relative bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white px-4 py-3.5 sm:px-5 sm:py-4 shrink-0">
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-400/30 text-teal-400 flex items-center justify-center shrink-0">
                      <HardDrive className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-white truncate">
                          ພື້ນທີ່ຈັດເກັບຂໍ້ມູນ
                        </h3>
                        <span className="text-[10px] font-mono font-bold px-2 py-0.2 rounded-md bg-teal-500/20 text-teal-300 border border-teal-400/30">
                          @{shopSlug}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 truncate mt-0.5">
                        {shopName} • {orderCount.toLocaleString()} ອໍເດີ
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        fetchUsage(true);
                        fetchD1Stats(true);
                      }}
                      disabled={imgStorageStatus === 'loading' || d1Status === 'loading'}
                      title="ອັບເດດຂໍ້ມູນພື້ນທີ່ລ່າສຸດ"
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${imgStorageStatus === 'loading' || d1Status === 'loading' ? 'animate-spin' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
                      title="ປິດ"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Modal Body */}
              <div className="p-4 sm:p-5 space-y-3 overflow-y-auto">
                {/* 1. Side-by-Side 2-Column Storage Metrics */}
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Database Card */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Database className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                          ຖານຂໍ້ມູນ
                        </span>
                      </div>
                      <span className={`text-[11px] font-black tabular-nums ${
                        dbRemainingPct <= 10 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {dbRemainingPct}%
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                      <div
                        className="h-full bg-indigo-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(dbUsagePct > 0 ? 3 : 0, dbUsagePct))}%` }}
                      />
                      <div
                        className="h-full bg-emerald-500 transition-all duration-500"
                        style={{ width: `${Math.max(0, 100 - dbUsagePct)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">ໃຊ້ {fmtMb(dbUsedMb)}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        ເຫຼືອ {fmtMb(dbRemainingMb)}
                      </span>
                    </div>
                    <p className="text-[9px] text-slate-400">
                      {isPrimary
                        ? isCfD1Active
                          ? 'Cloudflare D1 ຫຼັກ + ສຳຮອງ Supabase · ຟຣີ 500 MB'
                          : 'Supabase (ງານສົດ & Realtime) · ຟຣີ 500 MB'
                        : isCfD1Active
                        ? `Cloudflare D1 · ໂຄຕ້າ ${fmtMb(effDbLimit)}`
                        : `Supabase (ງານສົດ) · ໂຄຕ້າ ${fmtMb(effDbLimit)}`}
                    </p>
                  </div>

                  {/* Images Card */}
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ImageIcon className="w-3.5 h-3.5 text-teal-500 shrink-0" />
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                          ຮູບພາບ
                        </span>
                      </div>
                      <span className={`text-[11px] font-black tabular-nums ${
                        imgStorageStatus !== 'ready' ? 'text-slate-400' : imgRemainingPct <= 10 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'
                      }`}>
                        {imgLabel}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                      {imgStorageStatus === 'ready' ? (
                        <>
                          <div
                            className="h-full bg-teal-600 transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(imgUsagePct > 0 ? 1 : 0, imgUsagePct))}%` }}
                          />
                          <div
                            className="h-full bg-emerald-500 transition-all duration-500"
                            style={{ width: `${Math.max(0, 100 - imgUsagePct)}%` }}
                          />
                        </>
                      ) : (
                        <div className="h-full w-full bg-slate-300 dark:bg-slate-600 animate-pulse" />
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-slate-400">{imgStorageStatus === 'ready' ? `ໃຊ້ ${fmtMb(imgUsedMb)} · ${imgFileCount.toLocaleString()} ຮູບ` : imgStorageStatus === 'loading' ? 'ກຳລັງອ່ານຂະໜາດຈິງ...' : 'ອ່ານຂະໜາດຈິງບໍ່ສຳເລັດ'}</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {imgStorageStatus === 'ready' ? `ເຫຼືອ ${fmtMb(imgRemainingMb)}` : '—'}
                      </span>
                    </div>
                    {imgStorageStatus === 'ready' && (
                      <p className="text-[9px] text-slate-400">
                        {isPrimary
                          ? `Cloudflare R2 (${imgFileCount.toLocaleString()} ໄຟລ໌) · ຟຣີ 10 GB ບໍ່ຄິດຄ່າ Egress`
                          : `Cloudflare R2 (${imgFileCount.toLocaleString()} ຮູບໃນຮ້ານນີ້) · ໂຄຕ້າ ${fmtMb(effImgLimit)}`}
                      </p>
                    )}
                    {imgStorageStatus === 'error' && (
                      <p className="text-[9px] text-rose-500">ກວດສິດອ່ານລາຍການໄຟລ໌ໃນ bucket ຮູບພາບ</p>
                    )}
                  </div>
                </div>

                {/* 1b. Cloudflare D1 Storage Card (Live preorder-core + Archive, Free 5 GB) */}
                <div className="p-3 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-500/30 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Archive className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                        {isCfD1Active ? 'ຖານຂໍ້ມູນ Cloudflare D1 (ຫຼັກ + ຄັງເກົ່າ)' : 'ຄັງປະຫວັດອໍເດີເກົ່າ (Cloudflare D1)'}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-black tabular-nums shrink-0 ${
                        d1Status !== 'ready'
                          ? 'text-slate-400'
                          : d1RemainingPct <= 10
                          ? 'text-rose-600'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {d1Label}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                    {d1Status === 'ready' ? (
                      <>
                        <div
                          className="h-full bg-amber-500 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(d1UsedPct > 0 ? 1 : 0, d1UsedPct))}%` }}
                        />
                        <div
                          className="h-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${Math.max(0, 100 - d1UsedPct)}%` }}
                        />
                      </>
                    ) : d1Status === 'loading' ? (
                      <div className="h-full w-full bg-amber-200/80 dark:bg-amber-900/50 animate-pulse" />
                    ) : (
                      <div className="h-full w-full bg-emerald-500" />
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-slate-500 dark:text-slate-400">
                      {d1Status === 'ready' && d1Stats
                        ? d1CoreBytes > 0 || d1CoreOrders > 0
                          ? `ໃຊ້ ${formatArchiveBytes(d1UsedBytes)} · ຫຼັກ ${d1CoreOrders.toLocaleString()} · ຄັງເກົ່າ ${d1ArchiveOrders.toLocaleString()} ອໍເດີ`
                          : `ໃຊ້ ${formatArchiveBytes(d1ArchiveBytes)} · ${d1ArchiveOrders.toLocaleString()} ອໍເດີ`
                        : d1Status === 'loading'
                        ? 'ກຳລັງອ່ານຂໍ້ມູນ D1...'
                        : 'ຍັງບໍ່ມີຂໍ້ມູນ D1'}
                    </span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {d1Status === 'ready' ? `ເຫຼືອ ${formatArchiveBytes(d1RemainingBytes)}` : 'ຟຣີ 5 GB'}
                    </span>
                  </div>
                  <p className="text-[9px] text-slate-400">
                    {isCfD1Active
                      ? 'Cloudflare D1 (preorder-core + archive) · ຟຣີ 5 GB · ອ່ານ 100% ຈາກ D1 ຫຼຸດພາລະ Supabase ~90%'
                      : 'Cloudflare D1 Archive · ຟຣີ 5 GB · ຍ້າຍອໍເດີເກົ່າໄດ້ທີ່ ຕັ້ງຄ່າ → ສຳຮອງຂໍ້ມູນ & ຄູ່ມື'}
                  </p>
                </div>

                {/* 2. Quota Excess Terms Strip */}
                {!isPrimary ? (
                  <div className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                    isOverQuota
                      ? 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
                  }`}>
                    <div className="flex items-center gap-1.5 font-bold">
                      {isOverQuota ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                      <span>{isOverQuota ? 'ພື້ນທີ່ເກີນ 100% ແລ້ວ' : 'ຖ້າໃຊ້ເກີນໂຄຕ້າ 100%:'}</span>
                    </div>
                    <span className="font-extrabold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                      {excessFeeLak > 0 ? `+${excessFeeLak.toLocaleString()} ₭/ເດືອນ` : 'ຟຣີ'}
                    </span>
                  </div>
                ) : (
                  <div className="px-3 py-2 rounded-xl bg-violet-50/70 dark:bg-violet-950/20 border border-violet-200/70 dark:border-violet-500/30 flex items-center justify-between text-xs text-violet-800 dark:text-violet-300">
                    <span className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-violet-600" />
                      <span>ຮ້ານຫຼັກ (Admin): ໂຄຕ້າບໍ່ຈຳກັດ</span>
                    </span>
                    <span className="text-[10px] text-violet-500">ໃຊ້ຟຣີຕະຫຼອດຊີວິດ</span>
                  </div>
                )}

                {/* 2b. Real User Monitoring (RUM — Core Web Vitals & API Speed) */}
                {rumSummary && (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Activity className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                          ຄວາມໄວແອັບຈິງ (RUM P75)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {rumSummary.lastConnection !== 'unknown' && (
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-[9px] font-bold uppercase text-slate-600 dark:text-slate-300">
                            {rumSummary.lastConnection}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            clearRumMetrics();
                            refreshRumSummary();
                          }}
                          className="text-[10px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          ລ້າງຄ່າ
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      {(['LCP', 'INP', 'CLS', 'TTFB'] as RumMetricName[]).map((metricName) => {
                        const m = rumSummary.metrics[metricName];
                        const tone =
                          m.rating === 'good'
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/70 dark:border-emerald-500/30'
                            : m.rating === 'needs-improvement'
                            ? 'text-amber-600 dark:text-amber-400 bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/70 dark:border-amber-500/30'
                            : m.rating === 'poor'
                            ? 'text-rose-600 dark:text-rose-400 bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/70 dark:border-rose-500/30'
                            : 'text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900/40 border-slate-200/70 dark:border-slate-700/60';
                        return (
                          <div
                            key={metricName}
                            className={`px-2 py-1.5 rounded-xl border text-center ${tone}`}
                          >
                            <div className="text-[9px] font-bold opacity-80">{metricName}</div>
                            <div className="text-[11px] font-black tabular-nums">
                              {formatRumValue(metricName, m.p75)}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>
                        API ອໍເດີສະເລ່ຍ:{' '}
                        <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                          {rumSummary.avgApiMs !== null ? `${rumSummary.avgApiMs}ms` : '—'}
                        </strong>
                      </span>
                      <span className="tabular-nums">
                        {rumSummary.totalSamples} ຕົວຢ່າງ
                      </span>
                    </div>
                  </div>
                )}

                {/* 3. WhatsApp Admin Direct Contact Button */}
                {!isPrimary ? (
                  <div className="space-y-1.5">
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-xs shadow-emerald-500/20 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <WhatsAppIcon className="w-4 h-4 fill-white text-white shrink-0" />
                      <span>ແຊັດ WhatsApp ຫາ Admin: {formattedAdminPhone}</span>
                    </a>
                    <p className="text-center text-[10px] text-slate-400">
                      ຕ້ອງການຂະຫຍາຍພື້ນທີ່ ຫຼື ແຈ້ງບັນຫາ ແຊັດຫາ Admin ໄດ້ທັນທີ
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/60 text-xs text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                      <span>WhatsApp Admin ຂອງທ່ານ:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{formattedAdminPhone}</span>
                  </div>
                )}

                {/* 4. Close Button */}
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
                >
                  ປິດໜ້າຕ່າງ
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
