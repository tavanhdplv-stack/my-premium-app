'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, TrendingUp, Loader2, Crown, Sparkles, ExternalLink, ChevronRight } from 'lucide-react';
import { fetchShopMonthlyOrderStats, getShopQuotaConfig } from '@/app/lib/authUtils';
import {
  buildDailySeries,
  computeMonthCycleProgress,
  computeOrderQuotaProgress,
  computePlanExpiryStatus,
} from '@/app/lib/monthlyPlanUtils';
import { getWhatsAppUrl } from '@/app/lib/phoneUtils';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';

const ADMIN_WHATSAPP_PHONE = '2055796816';

const UPGRADE_TIERS = [
  { id: '100', label: '100 ອໍເດີ', sub: 'ເລີ່ມຕົ້ນ' },
  { id: '200', label: '200 ອໍເດີ', sub: 'ຍອດນິຍົມ' },
  { id: '300+', label: '300+ ອໍເດີ', sub: 'ຮ້ານໃຫຍ່' },
] as const;

interface ShopMonthlyUsageCardProps {
  shopSlug: string;
  shopName?: string;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
  planExpiresAt?: string | null;
  isPrimary?: boolean;
  compact?: boolean;
  showUpgradeCard?: boolean;
  onOpenPackagesPage?: () => void;
}

export function ShopMonthlyUsageCard({
  shopSlug,
  shopName,
  monthlyOrderLimit,
  monthlyPriceLak,
  planExpiresAt,
  isPrimary = false,
  showUpgradeCard = false,
  onOpenPackagesPage,
}: ShopMonthlyUsageCardProps) {
  const [loadedSlug, setLoadedSlug] = useState<string>('');
  const [todayOrders, setTodayOrders] = useState(0);
  const [monthOrders, setMonthOrders] = useState(0);
  const [dailyCounts, setDailyCounts] = useState<Record<number, number>>({});
  const [loadedLimit, setLoadedLimit] = useState<number>(0);
  const [loadedPrice, setLoadedPrice] = useState<number>(0);
  const [loadedExpiresAt, setLoadedExpiresAt] = useState<string | null>(null);
  const [cycle, setCycle] = useState(() => computeMonthCycleProgress());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [selectedTier, setSelectedTier] = useState<string>('200');

  const loading = loadedSlug !== shopSlug;

  useEffect(() => {
    let active = true;
    const needPlanFetch =
      monthlyOrderLimit === undefined || monthlyPriceLak === undefined || planExpiresAt === undefined;
    Promise.all([
      fetchShopMonthlyOrderStats(shopSlug),
      needPlanFetch ? getShopQuotaConfig(shopSlug) : Promise.resolve(null),
    ])
      .then(([res, cfg]) => {
        if (!active) return;
        setSelectedDay(null);
        if (cfg) {
          setLoadedLimit(Math.max(0, Number(cfg.monthlyOrderLimit || 0)));
          setLoadedPrice(Math.max(0, Number(cfg.monthlyPriceLak || 0)));
          setLoadedExpiresAt(cfg.planExpiresAt || null);
        }
        if (res && res.ok) {
          const baseCycle = computeMonthCycleProgress();
          const daysInMonth = res.daysInMonth || baseCycle.daysInMonth;
          const todayDay = res.todayDay || baseCycle.todayDay;
          const mm = String(res.month || baseCycle.month).padStart(2, '0');
          const dd = String(todayDay).padStart(2, '0');
          const yr = res.year || baseCycle.year;
          setCycle({
            year: yr,
            month: res.month || baseCycle.month,
            todayDay,
            daysInMonth,
            daysRemaining: Math.max(0, daysInMonth - todayDay),
            monthElapsedPct: Number(Math.min(100, (todayDay / Math.max(1, daysInMonth)) * 100).toFixed(1)),
            todayIso: `${yr}-${mm}-${dd}`,
            monthStartIso: `${yr}-${mm}-01`,
            monthLabel: `${mm}/${yr}`,
          });
          setTodayOrders(res.todayOrders || 0);
          setMonthOrders(res.monthOrders || 0);
          setDailyCounts(res.dailyCounts || {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadedSlug(shopSlug);
      });

    return () => {
      active = false;
    };
  }, [shopSlug, monthlyOrderLimit, monthlyPriceLak, planExpiresAt]);

  const effectiveLimit = isPrimary ? 0 : Math.max(0, Number(monthlyOrderLimit ?? loadedLimit) || 0);
  const effectivePrice = isPrimary ? 0 : Math.max(0, Number(monthlyPriceLak ?? loadedPrice) || 0);
  const effectiveExpiresAt = isPrimary ? null : (planExpiresAt !== undefined ? planExpiresAt : loadedExpiresAt);
  const planExpiry = useMemo(() => computePlanExpiryStatus(effectiveExpiresAt), [effectiveExpiresAt]);

  const quota = useMemo(
    () => computeOrderQuotaProgress(monthOrders, effectiveLimit),
    [monthOrders, effectiveLimit]
  );

  const dailySeries = useMemo(
    () => buildDailySeries(cycle, dailyCounts, effectiveLimit),
    [cycle, dailyCounts, effectiveLimit]
  );

  const activePoint = selectedDay
    ? dailySeries.find((d) => d.day === selectedDay) || null
    : dailySeries.find((d) => d.isToday) || null;

  const selectedTierObj = UPGRADE_TIERS.find((t) => t.id === selectedTier) || UPGRADE_TIERS[1];
  const upgradeWhatsAppUrl = useMemo(() => {
    const shopLabel = (shopName || '').trim() || `@${shopSlug}`;
    const currentPlanText = !quota.isUnlimited
      ? `${quota.limit} ອໍເດີ/ເດືອນ (ໃຊ້ແລ້ວ ${monthOrders})`
      : `ໃຊ້ແລ້ວ ${monthOrders} ອໍເດີ/ເດືອນ`;
    const msg = [
      `ສະບາຍດີ Admin 👑`,
      `ຮ້ານ: ${shopLabel} (@${shopSlug})`,
      `ຕ້ອງການສອບຖາມ/ອັບເກຣດແພັກເກດ: ${selectedTierObj.label}/ເດືອນ`,
      `ສະຖານະປັດຈຸບັນ: ${currentPlanText}`,
    ].join('\n');
    return getWhatsAppUrl(ADMIN_WHATSAPP_PHONE, msg);
  }, [shopName, shopSlug, quota.isUnlimited, quota.limit, monthOrders, selectedTierObj.label]);

  const cycleBarColor =
    cycle.daysRemaining <= 2
      ? 'from-rose-500 to-red-500'
      : cycle.daysRemaining <= 5
        ? 'from-amber-500 to-orange-500'
        : 'from-teal-500 to-emerald-500';

  const cycleBadgeColor =
    cycle.daysRemaining <= 2
      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
      : cycle.daysRemaining <= 5
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
        : 'bg-teal-500/12 text-teal-700 dark:text-teal-300';

  const quotaBarColor = quota.isOverLimit
    ? 'from-rose-500 to-red-600'
    : quota.isNearLimit
      ? 'from-amber-500 to-orange-500'
      : 'from-indigo-500 to-violet-500';

  return (
    <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/75 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] p-4 space-y-4">
      {/* Header + 3 Mini KPIs */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
              ຍອດອໍເດີ & ຮອບເດືອນ {cycle.monthLabel}
            </h3>
          </div>
        </div>
        {effectivePrice > 0 && (
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold font-mono shrink-0">
            {effectivePrice.toLocaleString()} ₭/ເດືອນ
          </span>
        )}
      </div>

      {/* Subscription Expiry Banner (3-day warning or expired alert) */}
      {!isPrimary && planExpiry.hasExpiry && (
        <div
          className={`px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs ${
            planExpiry.isExpired
              ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
              : planExpiry.isExpiringSoon
                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          }`}
        >
          <div className="min-w-0">
            <p className="font-extrabold truncate">
              {planExpiry.isExpired
                ? `🔴 ແພັກເກດໝົດອາຍຸແລ້ວ (${planExpiry.expiresLabel})`
                : planExpiry.isExpiringSoon
                  ? `⚠️ ແພັກເກດຈະໝົດອາຍຸໃນ ${planExpiry.daysRemaining} ມື້`
                  : `📅 ຮອບບິນໝົດອາຍຸ ${planExpiry.expiresLabel}`}
            </p>
            {(planExpiry.isExpired || planExpiry.isExpiringSoon) && (
              <p className="text-[10.5px] opacity-85 mt-0.5">
                ກະລຸນາຕິດຕໍ່ແອັດມິນເພື່ອຕໍ່ອາຍຸຮອບບິນໃໝ່
              </p>
            )}
          </div>
          {(planExpiry.isExpired || planExpiry.isExpiringSoon) ? (
            <a
              href={upgradeWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shrink-0"
            >
              ຕໍ່ອາຍຸ
            </a>
          ) : (
            <span className="text-[11px] font-extrabold text-teal-600 dark:text-teal-400 shrink-0 tabular-nums">
              ເຫຼືອ {planExpiry.daysRemaining} ມື້
            </span>
          )}
        </div>
      )}

      {/* 3 Clean Counters */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-center">
          <div className="text-[10.5px] font-bold text-slate-400">ມື້ນີ້</div>
          <div className="text-base font-black text-teal-600 dark:text-teal-400 tabular-nums mt-0.5">
            {loading ? '…' : todayOrders}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-center">
          <div className="text-[10.5px] font-bold text-slate-400">ເດືອນນີ້</div>
          <div className="text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
            {loading ? '…' : monthOrders}
            {!quota.isUnlimited && (
              <span className="text-[11px] font-bold text-slate-400">/{quota.limit}</span>
            )}
          </div>
        </div>
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-center">
          <div className="text-[10.5px] font-bold text-slate-400">ເຫຼືອໝົດເດືອນ</div>
          <div
            className={`text-base font-black tabular-nums mt-0.5 ${
              cycle.daysRemaining <= 2
                ? 'text-rose-600 dark:text-rose-400'
                : cycle.daysRemaining <= 5
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-indigo-600 dark:text-indigo-400'
            }`}
          >
            {cycle.daysRemaining} ມື້
          </div>
        </div>
      </div>

      {/* Progress Bar 1: Day of Month / Approaching Month End */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            <span>
              ວັນທີ {cycle.todayDay} / {cycle.daysInMonth}
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${cycleBadgeColor}`}>
              {cycle.daysRemaining === 0 ? 'ມື້ສຸດທ້າຍ' : `ເຫຼືອ ${cycle.daysRemaining} ມື້`}
            </span>
            <span className="font-mono font-black text-slate-800 dark:text-slate-100 tabular-nums">
              {cycle.monthElapsedPct}%
            </span>
          </div>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${cycleBarColor} transition-all duration-500`}
            style={{ width: `${Math.max(3, cycle.monthElapsedPct)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-slate-400">
          <span>ວັນທີ 1</span>
          <span>ວັນທີ {Math.round(cycle.daysInMonth / 2)}</span>
          <span>ວັນທີ {cycle.daysInMonth}</span>
        </div>
      </div>

      {/* Progress Bar 2: Monthly Order Quota (if limit configured) */}
      {!quota.isUnlimited && (
        <div className="space-y-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              ໂຄຕ້າອໍເດີເດືອນນີ້
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                {quota.isOverLimit ? 'ຄົບກຳນົດແລ້ວ' : `ເຫຼືອ ${quota.remaining}`}
              </span>
              <span
                className={`font-mono font-black tabular-nums ${
                  quota.isOverLimit
                    ? 'text-rose-600 dark:text-rose-400'
                    : quota.isNearLimit
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {quota.usedPct}%
              </span>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${quotaBarColor} transition-all duration-500`}
              style={{ width: `${quota.used > 0 ? Math.max(3, quota.usedPct) : 0}%` }}
            />
          </div>
        </div>
      )}

      {/* Daily Timeline Mini-Bars (1..daysInMonth) + Daily Percentage List */}
      <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11.5px] font-extrabold text-slate-600 dark:text-slate-300">
            ຍອດລາຍວັນ
          </span>
          {activePoint && !loading && (
            <span className="text-[11px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-500/15 px-2 py-0.5 rounded-full tabular-nums">
              {activePoint.label}{activePoint.isToday ? ' (ມື້ນີ້)' : ''}: {activePoint.count} ອໍເດີ
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-teal-500" />
            <span>ກຳລັງໂຫຼດຍອດລາຍວັນ...</span>
          </div>
        ) : (
          <>
            {/* Interactive Month-Wide Daily Bar Sparkline */}
            <div className="h-14 flex items-end gap-[2px] px-1 pt-2 pb-1 rounded-xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
              {dailySeries.map((pt) => {
                const isSel = selectedDay === pt.day || (!selectedDay && pt.isToday);
                const heightPct = pt.isFuture
                  ? 10
                  : pt.count === 0
                    ? 12
                    : Math.max(22, pt.pctOfPeak);
                return (
                  <button
                    key={pt.day}
                    type="button"
                    onClick={() => setSelectedDay(pt.day)}
                    title={`${pt.label}: ${pt.count} ອໍເດີ`}
                    className="flex-1 h-full flex items-end justify-center cursor-pointer group"
                  >
                    <span
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-sm transition-all ${
                        pt.isFuture
                          ? 'bg-slate-200/60 dark:bg-slate-700/40'
                          : isSel
                            ? 'bg-teal-500 ring-1 ring-teal-400'
                            : pt.count > 0
                              ? 'bg-indigo-400/80 dark:bg-indigo-500/75 group-hover:bg-teal-400'
                              : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Upgrade Package Section — Dedicated Page CTA when onOpenPackagesPage is provided */}
      {showUpgradeCard && !isPrimary && (
        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.06]">
          {onOpenPackagesPage ? (
            <button
              type="button"
              onClick={onOpenPackagesPage}
              className="w-full text-left rounded-2xl bg-gradient-to-r from-emerald-50/95 via-teal-50/85 to-cyan-50/75 dark:from-emerald-950/35 dark:via-teal-950/25 dark:to-slate-900/70 hover:brightness-[0.99] border border-emerald-200/85 dark:border-emerald-500/30 p-3.5 flex items-center justify-between gap-3 transition-all cursor-pointer active:scale-[0.99] group shadow-2xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shadow-emerald-500/25 shrink-0">
                  <Crown className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-[14px] font-black text-slate-900 dark:text-white leading-tight truncate">
                      ອັບເກຣດແພັກເກດ
                    </h4>
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium leading-snug mt-0.5 truncate">
                    ເບິ່ງແພັກເກດທັງໝົດ, ລາຄາ &amp; ກົດລະບຽບການໃຊ້ງານ
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!quota.isUnlimited && (
                  <span className="px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {quota.limit}
                  </span>
                )}
                <span className="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:translate-x-0.5 transition-transform">
                  <ChevronRight className="w-4 h-4 stroke-[2.6]" />
                </span>
              </div>
            </button>
          ) : (
          <div className="rounded-2xl bg-gradient-to-br from-emerald-50/95 via-teal-50/75 to-cyan-50/60 dark:from-emerald-950/35 dark:via-teal-950/25 dark:to-slate-900/70 border border-emerald-200/80 dark:border-emerald-500/25 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-sm shadow-emerald-500/25 shrink-0">
                  <Crown className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-[13.5px] font-black text-slate-900 dark:text-white leading-tight truncate">
                      ອັບເກຣດແພັກເກດ
                    </h4>
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                    ຂະຫຍາຍໂຄຕ້າອໍເດີ, ພື້ນທີ່ຮູບ & ເປີດຟີເຈີເສີມ
                  </p>
                </div>
              </div>
              {!quota.isUnlimited && (
                <span className="px-2 py-0.5 rounded-full bg-white/90 dark:bg-slate-900/70 border border-emerald-200/80 dark:border-emerald-500/30 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
                  ປັດຈຸບັນ {quota.limit}
                </span>
              )}
            </div>

            {/* Selectable Upgrade Package Chips */}
            <div className="grid grid-cols-3 gap-1.5">
              {UPGRADE_TIERS.map((tier) => {
                const active = selectedTier === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedTier(tier.id)}
                    className={`rounded-xl px-2 py-2 text-center transition-all cursor-pointer border ${
                      active
                        ? 'bg-white dark:bg-slate-900 border-emerald-500 shadow-xs ring-1 ring-emerald-500/30'
                        : 'bg-white/60 dark:bg-slate-900/40 border-emerald-200/60 dark:border-white/10 hover:bg-white/90 dark:hover:bg-slate-900/70'
                    }`}
                  >
                    <div
                      className={`text-[11.5px] font-black leading-tight ${
                        active
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {tier.label}
                    </div>
                    <div className="text-[9.5px] font-bold text-slate-400 dark:text-slate-400 mt-0.5">
                      {tier.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* WhatsApp Contact Admin Button */}
            <a
              href={upgradeWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-10 px-4 rounded-xl bg-gradient-to-r from-[#25D366] to-emerald-600 hover:from-[#20bd5a] hover:to-emerald-700 text-white font-extrabold text-[12.5px] flex items-center justify-center gap-2 shadow-sm shadow-emerald-500/25 active:scale-[0.99] transition-all"
            >
              <WhatsAppIcon className="w-4 h-4 fill-white shrink-0" />
              <span>ຕິດຕໍ່ແອັດມິນທາງ WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
            </a>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
