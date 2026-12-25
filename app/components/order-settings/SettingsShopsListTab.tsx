'use client';

import React, { useMemo, useState } from 'react';
import {
  Phone,
  Loader2,
  PlusCircle,
  Users,
  RefreshCw,
  Crown,
  Search,
  X,
  ChevronRight,
  HardDrive,
} from 'lucide-react';
import { returnToPrimaryAdmin } from '@/app/components/PhoneAuth';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { computePlanExpiryStatus } from '@/app/lib/monthlyPlanUtils';
import { ShopDetailView } from './ShopDetailView';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsShopsListTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopName,
    shopSlug,
    allShops,
    loadingShops,
    isSuperAdminOrigin,
    isPrimaryAdmin,
    fetchAllShops,
    navigateSettingsTab,
    selectedShop,
    openShopDetail,
  } = ctx;

  const [searchQuery, setSearchQuery] = useState('');
  const [filterExpiringOnly, setFilterExpiringOnly] = useState(false);

  const saasStats = useMemo(() => {
    const subShops = allShops.filter((acc) => !(acc.shopSlug === 'namfon' || acc.phone === '2055796816'));
    let monthlyRevenueLak = 0;
    let expiringOrExpiredCount = 0;
    for (const acc of subShops) {
      monthlyRevenueLak += Math.max(0, Number(acc.monthlyPriceLak || 0));
      const exp = computePlanExpiryStatus(acc.planExpiresAt);
      if (exp.isExpired || exp.isExpiringSoon) {
        expiringOrExpiredCount += 1;
      }
    }
    return {
      subShopCount: subShops.length,
      monthlyRevenueLak,
      expiringOrExpiredCount,
    };
  }, [allShops]);

  const filteredShops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allShops.filter((acc) => {
      if (filterExpiringOnly) {
        const isPrimaryAcc = acc.shopSlug === 'namfon' || acc.phone === '2055796816';
        if (isPrimaryAcc) return false;
        const exp = computePlanExpiryStatus(acc.planExpiresAt);
        if (!exp.isExpired && !exp.isExpiringSoon) return false;
      }
      if (!q) return true;
      const name = (acc.shopName || '').toLowerCase();
      const slug = (acc.shopSlug || '').toLowerCase();
      const phone = formatPhoneWithZero(acc.phone || '').toLowerCase();
      return name.includes(q) || slug.includes(q) || phone.includes(q) || (acc.phone || '').includes(q);
    });
  }, [allShops, searchQuery, filterExpiringOnly]);

  if (!isPrimaryAdmin || activeTab !== 'shops') {
    return null;
  }

  // Single-page dedicated shop management view
  if (selectedShop) {
    return <ShopDetailView acc={selectedShop} ctx={ctx} />;
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Super Admin Impersonation Banner */}
      {isSuperAdminOrigin && shopSlug !== 'namfon' && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20 flex flex-col sm:flex-row items-center justify-between gap-3 border border-amber-300/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 text-xl shadow-inner">
              👑
            </div>
            <div>
              <h4 className="font-black text-sm leading-tight">
                ກຳລັງດູແລຮ້ານ: {shopName || shopSlug} (@{shopSlug})
              </h4>
              <p className="text-[11.5px] text-amber-100 mt-0.5">
                ກົດປຸ່ມເພື່ອກັບຄືນບັນຊີແອັດມິນຫຼັກ (ຮ້ານ ນໍ້າຝົນ) ໄດ້ທັນທີ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={returnToPrimaryAdmin}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white text-orange-950 font-black text-xs hover:bg-amber-50 active:scale-95 transition-all shadow-md cursor-pointer shrink-0 flex items-center justify-center gap-1.5"
          >
            <Crown className="w-4 h-4 text-amber-500" />
            <span>ກັບຄືນບັນຊີແອັດມິນ</span>
          </button>
        </div>
      )}

      {/* Header Toolbar */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Users className="w-4.5 h-4.5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-[15px] font-extrabold text-slate-900 dark:text-white truncate">
              ຮ້ານຄ້າທັງໝົດ ({allShops.length} ຮ້ານ)
            </h3>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 truncate">
              ແຕະເລືອກຮ້ານເພື່ອເຂົ້າດູແລ ຫຼື ຕັ້ງຄ່າຄົບຈົບໃນໜ້າດຽວ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => navigateSettingsTab('new_shop')}
            className="h-9 px-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>ເພີ່ມຮ້ານ</span>
          </button>
          <button
            type="button"
            onClick={fetchAllShops}
            disabled={loadingShops}
            className="w-9 h-9 rounded-xl bg-white dark:bg-[#152038] hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
            title="ໂຫຼດລາຍຊື່ຮ້ານຄ້າໃໝ່"
          >
            <RefreshCw className={`w-4 h-4 ${loadingShops ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Admin SaaS Rental Revenue & Expiry Overview */}
      {saasStats.subShopCount > 0 && (
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 dark:from-emerald-950/35 dark:to-teal-950/20 border border-emerald-200/70 dark:border-emerald-500/25">
            <div className="text-[10px] font-bold text-emerald-700/80 dark:text-emerald-300/80">ຄ່າເຊົ່າລວມ/ເດືອນ</div>
            <div className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5 truncate">
              {saasStats.monthlyRevenueLak.toLocaleString()} ₭
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-[#152038] border border-slate-200/80 dark:border-white/10">
            <div className="text-[10px] font-bold text-slate-400">ຮ້ານເຊົ່າທັງໝົດ</div>
            <div className="text-sm sm:text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
              {saasStats.subShopCount} ຮ້ານ
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilterExpiringOnly((v) => !v)}
            className={`p-3 rounded-2xl border text-left transition-all cursor-pointer active:scale-[0.98] ${
              filterExpiringOnly
                ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                : saasStats.expiringOrExpiredCount > 0
                  ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300/80 dark:border-amber-500/35'
                  : 'bg-white dark:bg-[#152038] border-slate-200/80 dark:border-white/10'
            }`}
          >
            <div
              className={`text-[10px] font-bold ${
                filterExpiringOnly
                  ? 'text-rose-100'
                  : saasStats.expiringOrExpiredCount > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              ໃກ້ໝົດ / ໝົດອາຍຸ
            </div>
            <div
              className={`text-sm sm:text-base font-black tabular-nums mt-0.5 ${
                filterExpiringOnly
                  ? 'text-white'
                  : saasStats.expiringOrExpiredCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {saasStats.expiringOrExpiredCount} ຮ້ານ
            </div>
          </button>
        </div>
      )}

      {/* Quick Search Bar */}
      {allShops.length > 1 && (
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ຄົ້ນຫາຊື່ຮ້ານ, @slug ຫຼື ເບີໂທ..."
            className="w-full h-10 pl-10 pr-9 rounded-xl bg-white dark:bg-[#152038] border border-slate-200/80 dark:border-white/10 text-sm font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="w-6 h-6 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-400 flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
              title="ລ້າງຄຳຄົ້ນຫາ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Compact Tappable Shop List */}
      {loadingShops ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/75 dark:border-white/10">
          <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
          <span className="text-xs font-medium">ກຳລັງໂຫຼດລາຍຊື່ຮ້ານຄ້າ...</span>
        </div>
      ) : filteredShops.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/75 dark:border-white/10">
          {searchQuery ? `ບໍ່ພົບຮ້ານຄ້າທີ່ກົງກັບ "${searchQuery}"` : 'ຍັງບໍ່ມີຂໍ້ມູນຮ້ານຄ້າໃນລະບົບ'}
        </div>
      ) : (
        <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/75 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden">
          {filteredShops.map((acc) => {
            const isPrimary = acc.shopSlug === 'namfon' || acc.phone === '2055796816';
            const isCurrentActive = acc.shopSlug === shopSlug;
            const hasStorefront = isPrimary || acc.allowStorefront === true;
            const hasStockCatalog = isPrimary || acc.allowStockCatalog === true;
            const hasChat = isPrimary || acc.allowChatRoom === true;
            const displayPhone = formatPhoneWithZero(acc.phone);

            return (
              <button
                key={acc.phone}
                type="button"
                onClick={() => openShopDetail(acc)}
                className={`w-full px-4 py-3.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer active:bg-slate-100/80 dark:active:bg-white/[0.06] ${
                  isCurrentActive
                    ? 'bg-teal-50/45 hover:bg-teal-50/80 dark:bg-teal-500/[0.08] dark:hover:bg-teal-500/[0.12]'
                    : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.04]'
                }`}
              >
                {/* Avatar */}
                <div className="relative shrink-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-base shadow-xs ${
                      isPrimary
                        ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white'
                        : 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white'
                    }`}
                  >
                    {acc.shopName.charAt(0).toUpperCase()}
                  </div>
                  {isCurrentActive && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#152038]"
                      title="ກຳລັງໃຊ້ງານ"
                    />
                  )}
                </div>

                {/* Main Info */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[14.5px] font-extrabold text-slate-900 dark:text-white truncate max-w-[160px] sm:max-w-[240px]">
                      {acc.shopName}
                    </span>
                    <span className="text-[10.5px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400">
                      @{acc.shopSlug}
                    </span>
                    {isPrimary && (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300">
                        👑 Admin
                      </span>
                    )}
                    {isCurrentActive && (
                      <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                        ກຳລັງໃຊ້
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 text-[11.5px] text-slate-500 dark:text-slate-400 flex-wrap">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="w-3 h-3 text-slate-400" />
                      {displayPhone}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">•</span>
                    {isPrimary ? (
                      <span className="inline-flex items-center gap-1 text-violet-600 dark:text-violet-400 font-semibold">
                        <HardDrive className="w-3 h-3" />
                        ບໍ່ຈຳກັດ
                      </span>
                    ) : (
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {Number(acc.monthlyOrderLimit || 0) > 0
                          ? `${Number(acc.monthlyOrderLimit).toLocaleString()} ອໍເດີ/ເດືອນ`
                          : `DB ${acc.dbLimitMb || 50}MB · ຮູບ ${acc.imgLimitMb || 100}MB`}
                        {Number(acc.monthlyPriceLak || 0) > 0 && (
                          <span className="text-teal-600 dark:text-teal-400 font-bold">
                            {' '}· {Number(acc.monthlyPriceLak).toLocaleString()} ₭
                          </span>
                        )}
                      </span>
                    )}
                  </div>

                  {!isPrimary && (() => {
                    const exp = computePlanExpiryStatus(acc.planExpiresAt);
                    return (
                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                      {exp.hasExpiry && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            exp.isExpired
                              ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                              : exp.isExpiringSoon
                                ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          }`}
                        >
                          {exp.isExpired
                            ? '🔴 ໝົດອາຍຸ'
                            : exp.isExpiringSoon
                              ? `⚠️ ເຫຼືອ ${exp.daysRemaining} ມື້`
                              : `📅 ໝົດ ${exp.expiresLabel}`}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          hasStorefront
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {hasStorefront ? '🛍️ ໜ້າຮ້ານເປີດ' : 'ໜ້າຮ້ານປິດ'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          hasStockCatalog
                            ? 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {hasStockCatalog ? '📦 ລິ້ງສິນຄ້າເປີດ' : 'ລິ້ງສິນຄ້າປິດ'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          hasChat
                            ? 'bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300'
                            : 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {hasChat ? '💬 ແຊັດເປີດ' : '🔒 ແຊັດລັອກ'}
                      </span>
                    </div>
                    );
                  })()}
                </div>

                {/* Right Chevron */}
                <ChevronRight className="w-4.5 h-4.5 text-slate-400 dark:text-slate-500 shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
