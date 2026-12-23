'use client';

import React from 'react';
import {
  Phone,
  Loader2,
  Save,
  Copy,
  Key,
  MessageSquare,
  Sparkles,
  Globe,
  PlusCircle,
  Users,
  Trash2,
  RefreshCw,
  ArrowRightLeft,
  HardDrive,
  Crown,
} from 'lucide-react';
import { returnToPrimaryAdmin } from '@/app/components/PhoneAuth';
import { getStorefrontShopUrl } from '@/app/lib/siteUrls';
import { card, inputCls, lbl } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsShopsListTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopName,
    shopSlug,
    allowStorefront,
    allShops,
    loadingShops,
    resetPinTarget,
    setResetPinTarget,
    resetPinValue,
    setResetPinValue,
    resettingPin,
    togglingStorefrontPhone,
    togglingChatPhone,
    quotaEditTarget,
    setQuotaEditTarget,
    editDbLimitMb,
    setEditDbLimitMb,
    editImgLimitMb,
    setEditImgLimitMb,
    editExcessFeeLak,
    setEditExcessFeeLak,
    savingQuota,
    serverRemaining,
    isSuperAdminOrigin,
    calcStorageImpact,
    isPrimaryAdmin,
    showToast,
    fetchAllShops,
    handleSaveShopQuotaSubmit,
    handleResetShopPinSubmit,
    handleDeleteShop,
    handleToggleShopChat,
    handleToggleShopStorefront,
    handleSwitchIntoShop,
    navigateSettingsTab,
    adminAppUrl,
  } = ctx;

  return (
    <>
      {isPrimaryAdmin && activeTab === 'shops' && (
        <div className="space-y-5 animate-in fade-in duration-150">
          {isSuperAdminOrigin && shopSlug !== 'namfon' && (
            <div className="p-4 sm:p-5 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white shadow-lg shadow-orange-500/20 flex flex-col sm:flex-row items-center justify-between gap-3 border border-amber-300/40">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 text-2xl shadow-inner">
                  👑
                </div>
                <div>
                  <h4 className="font-black text-sm sm:text-base leading-tight">
                    ທ່ານກຳລັງສະຫຼັບເຂົ້າດູແລຮ້ານ: {shopName || shopSlug} (@{shopSlug})
                  </h4>
                  <p className="text-xs text-amber-100 mt-0.5">
                    ທ່ານຢູ່ໃນໂໝດຜູ້ດູແລລະບົບຫຼັກ ສາມາດກົດປຸ່ມດ້ານຂວາເພື່ອສະຫຼັບກັບຄືນບັນຊີແອັດມິນ (ຮ້ານ ນໍ້າຝົນ) ໄດ້ທັນທີ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={returnToPrimaryAdmin}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-white text-orange-950 font-black text-xs sm:text-sm hover:bg-amber-50 active:scale-95 transition-all shadow-md cursor-pointer shrink-0 flex items-center justify-center gap-2 ring-2 ring-white/60"
              >
                <Crown className="w-4 h-4 text-amber-500" />
                <span>👑 ກັບຄືນບັນຊີແອັດມິນ (ຮ້ານ ນໍ້າຝົນ)</span>
              </button>
            </div>
          )}
          <div className={card}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white">
                    ລາຍຊື່ຮ້ານຄ້າທັງໝົດໃນລະບົບ ({allShops.length} ຮ້ານ)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ຈັດການສິດ, ປ່ຽນລະຫັດ PIN, ໂຄຕ້າພື້ນທີ່ ຫຼື ກົດສະຫຼັບເຂົ້າໄປກວດສອບແຕ່ລະຮ້ານຄ້າໄດ້ທັນທີ
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <button
                  type="button"
                  onClick={() => navigateSettingsTab('new_shop')}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer active:scale-95 transition-all"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>ເພີ່ມຮ້ານໃໝ່</span>
                </button>
                <button
                  type="button"
                  onClick={fetchAllShops}
                  disabled={loadingShops}
                  className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                  title="ໂຫຼດລາຍຊື່ຮ້ານຄ້າໃໝ່"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingShops ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Reset PIN Modal / Inline Box */}
            {resetPinTarget && (
              <form
                onSubmit={handleResetShopPinSubmit}
                className="mb-5 p-4 rounded-2xl bg-violet-50/90 dark:bg-violet-950/30 border border-violet-300 dark:border-violet-500/40 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-violet-900 dark:text-violet-200">
                    🔑 ຕັ້ງລະຫັດ PIN ໃໝ່ໃຫ້ຮ້ານ: {resetPinTarget.shopName} (0{resetPinTarget.phone})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResetPinTarget(null);
                      setResetPinValue('');
                    }}
                    className="text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ຍົກເລີກ
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={resetPinValue}
                    onChange={(e) => setResetPinValue(e.target.value.replace(/\D/g, ''))}
                    placeholder="ໃສ່ລະຫັດ PIN ໃໝ່ 4-6 ຕົວເລກ..."
                    className={`${inputCls} font-mono font-bold text-center`}
                  />
                  <button
                    type="submit"
                    disabled={resettingPin || resetPinValue.length < 4}
                    className="px-5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {resettingPin ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ PIN ໃໝ່'}
                  </button>
                </div>
              </form>
            )}

            {/* Edit Shop Quota Inline Box */}
            {quotaEditTarget && (
              <form
                onSubmit={handleSaveShopQuotaSubmit}
                className="mb-5 p-4 sm:p-5 rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/30 border border-indigo-300 dark:border-indigo-500/40 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-xs sm:text-sm font-extrabold text-indigo-900 dark:text-indigo-200">
                      💾 ກຳນົດໂຄຕ້າພື້ນທີ່ & ຄ່າບໍລິການສ່ວນເກີນ: {quotaEditTarget.shopName} (@{quotaEditTarget.shopSlug})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuotaEditTarget(null)}
                    className="text-xs font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    ຍົກເລີກ
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { title: '📦 ແພັກເກັດເລີ່ມຕົ້ນ', db: '20', img: '50', fee: '30000', dropDb: '-4%', dropImg: '-5%', desc: 'DB 20MB (-4%) • ຮູບ 50MB (-5%) • ເກີນຈ່າຍ 30,000 ₭' },
                    { title: '🚀 ແພັກເກັດມາດຕະຖານ', db: '50', img: '100', fee: '50000', dropDb: '-10%', dropImg: '-10%', desc: 'DB 50MB (-10%) • ຮູບ 100MB (-10%) • ເກີນຈ່າຍ 50,000 ₭' },
                    { title: '💎 ແພັກເກັດຮ້ານໃຫຍ່', db: '200', img: '500', fee: '100000', dropDb: '-40%', dropImg: '-50%', desc: 'DB 200MB (-40%) • ຮູບ 500MB (-50%) • ເກີນຈ່າຍ 100,000 ₭' },
                  ].map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => {
                        setEditDbLimitMb(preset.db);
                        setEditImgLimitMb(preset.img);
                        setEditExcessFeeLak(preset.fee);
                      }}
                      className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-500/30 hover:border-indigo-500 text-left transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white">{preset.title}</span>
                        <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400">
                          {preset.dropDb} DB • {preset.dropImg} ຮູບ
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{preset.desc}</div>
                    </button>
                  ))}
                </div>

                {(() => {
                  const impact = calcStorageImpact(editDbLimitMb, editImgLimitMb);
                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <div className="flex items-center justify-between">
                            <label className={lbl}>💾 ຖານຂໍ້ມູນ (MB)</label>
                            <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 tabular-nums">
                              -{impact.dbDropPct}%
                            </span>
                          </div>
                          <input
                            type="number"
                            min="1"
                            required
                            value={editDbLimitMb}
                            onChange={(e) => setEditDbLimitMb(e.target.value)}
                            className={`${inputCls} font-mono font-bold`}
                          />
                          <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                            <span className="text-rose-600 dark:text-rose-400">🔻 ຫຼຸດລົງ: -{impact.dbDropPct}%</span>
                            <span className="text-slate-400">(ຈາກ {serverRemaining.dbPct}% → ເຫຼືອ {impact.projectedDbPct}%)</span>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between">
                            <label className={lbl}>🖼️ ຮູບພາບ (MB)</label>
                            <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 tabular-nums">
                              -{impact.imgDropPct}%
                            </span>
                          </div>
                          <input
                            type="number"
                            min="1"
                            required
                            value={editImgLimitMb}
                            onChange={(e) => setEditImgLimitMb(e.target.value)}
                            className={`${inputCls} font-mono font-bold`}
                          />
                          <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                            <span className="text-rose-600 dark:text-rose-400">🔻 ຫຼຸດລົງ: -{impact.imgDropPct}%</span>
                            <span className="text-slate-400">(ຈາກ {serverRemaining.imgPct}% → ເຫຼືອ {impact.projectedImgPct}%)</span>
                          </div>
                        </div>

                        <div>
                          <label className={lbl}>💰 ເກີນກຳນົດຈ່າຍ (₭)</label>
                          <input
                            type="number"
                            min="0"
                            step="1000"
                            required
                            value={editExcessFeeLak}
                            onChange={(e) => setEditExcessFeeLak(e.target.value)}
                            className={`${inputCls} font-mono font-bold text-rose-600 dark:text-rose-400`}
                          />
                          <p className="mt-1 text-[10px] text-slate-400 font-bold">
                            ຄ່າບໍລິການລາຍເດືອນເມື່ອຮ້ານໃຊ້ເກີນໂຄຕ້າ
                          </p>
                        </div>
                      </div>

                      {/* ── Real-Time Storage Impact Simulation Card ── */}
                      <div className="p-3 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-indigo-200/80 dark:border-indigo-500/30 shadow-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-indigo-500 animate-pulse" />
                            <span className="text-[11.5px] font-black text-slate-800 dark:text-slate-100">
                              ຜົນກະທົບຕໍ່ເປີເຊັນພື້ນທີ່ທີ່ເຫຼືອຈິງ
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-slate-400">
                            ເຊີບເວີ: DB 500MB • ຮູບ 1,000MB
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-700 dark:text-slate-200">ຖານຂໍ້ມູນ: {impact.dbInput} MB</span>
                              <span className="font-black text-rose-600 dark:text-rose-400 text-[11px]">-{impact.dbDropPct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                              <div className="h-full bg-emerald-500" style={{ width: `${Math.max(0, impact.projectedDbPct)}%` }} />
                              <div className="h-full bg-rose-500" style={{ width: `${Math.min(100, impact.dbDropPct)}%` }} />
                            </div>
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-slate-400">ເຫຼືອປັດຈຸບັນ: {serverRemaining.dbPct}%</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">ຈະເຫຼືອ: <strong>{impact.projectedDbPct}%</strong></span>
                            </div>
                          </div>

                          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-700 dark:text-slate-200">ຮູບພາບ: {impact.imgInput} MB</span>
                              <span className="font-black text-rose-600 dark:text-rose-400 text-[11px]">-{impact.imgDropPct}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                              <div className="h-full bg-emerald-500" style={{ width: `${Math.max(0, impact.projectedImgPct)}%` }} />
                              <div className="h-full bg-rose-500" style={{ width: `${Math.min(100, impact.imgDropPct)}%` }} />
                            </div>
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-slate-400">ເຫຼືອປັດຈຸບັນ: {serverRemaining.imgPct}%</span>
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">ຈະເຫຼືອ: <strong>{impact.projectedImgPct}%</strong></span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingQuota}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {savingQuota ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{savingQuota ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກໂຄຕ້າພື້ນທີ່'}</span>
                  </button>
                </div>
              </form>
            )}

            {loadingShops ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-teal-500" />
                <span className="text-xs font-medium">ກຳລັງໂຫຼດລາຍຊື່ຮ້ານຄ້າ...</span>
              </div>
            ) : allShops.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">ຍັງບໍ່ມີຂໍ້ມູນຮ້ານຄ້າໃນລະບົບ</div>
            ) : (
              <div className="space-y-3">
                {allShops.map((acc) => {
                  const isPrimary = acc.shopSlug === 'namfon' || acc.phone === '2055796816';
                  const isCurrentActive = acc.shopSlug === shopSlug;
                  const hasStorefront = isPrimary || acc.allowStorefront === true;
                  const isTogglingThis = togglingStorefrontPhone === acc.phone;
                  return (
                    <div
                      key={acc.phone}
                      className={`p-4 sm:p-5 rounded-2xl sm:rounded-3xl border transition-all duration-200 shadow-xs ${
                        isCurrentActive
                          ? 'bg-gradient-to-b from-teal-500/[0.08] via-white to-white dark:from-teal-950/30 dark:via-slate-900/90 dark:to-slate-900/90 border-teal-400/80 dark:border-teal-500/50 ring-2 ring-teal-500/20'
                          : 'bg-white dark:bg-slate-900/80 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {/* Top Header: Avatar + Identity + Status Badges */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base shrink-0 shadow-xs ${
                              isPrimary
                                ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-violet-500/20'
                                : 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-teal-500/20'
                            }`}
                          >
                            {acc.shopName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                                {acc.shopName}
                              </span>
                              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400 border border-slate-200/60 dark:border-slate-700/60">
                                @{acc.shopSlug}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono">
                              <Phone className="w-3.5 h-3.5 text-slate-400" />
                              <span>0{acc.phone}</span>
                            </div>
                          </div>
                        </div>

                        {/* Status Badges */}
                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {isCurrentActive && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-black">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>ກຳລັງໃຊ້ງານ</span>
                            </span>
                          )}
                          {isPrimary ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[10px] font-bold">
                              👑 ຮ້ານຫຼັກ (Admin)
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                hasStorefront
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-500/30'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {hasStorefront ? '🛍️ ໜ້າຮ້ານເປີດ' : '🚫 ໜ້າຮ້ານປິດ'}
                            </span>
                          )}
                          {!isPrimary && (
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                acc.allowChatRoom
                                  ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200/70 dark:border-emerald-500/30'
                                  : 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-700'
                              }`}
                            >
                              {acc.allowChatRoom ? '💬 ແຊັດເປີດ' : '🔒 ແຊັດລັອກ'}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Middle Section: Storage Quota & Specs Micro-Dashboard */}
                      {isPrimary ? (
                        <div className="mt-3.5 px-3 py-2 rounded-xl bg-violet-50/70 dark:bg-violet-950/20 border border-violet-200/60 dark:border-violet-500/20 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2 text-violet-800 dark:text-violet-200 font-bold">
                            <HardDrive className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                            <span>ໂຄຕ້າພື້ນທີ່: <strong>ບໍ່ຈຳກັດ (Unlimited Storage)</strong></span>
                          </div>
                          <span className="text-[11px] text-violet-600/80 dark:text-violet-400/80 font-medium hidden sm:inline">
                            ບັນຊີຜູ້ດູແລລະບົບຫຼັກ
                          </span>
                        </div>
                      ) : (
                        <div className="mt-3.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 grid grid-cols-3 gap-2">
                          <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800 text-center">
                            <div className="text-[10px] text-slate-400 font-medium">💾 ຖານຂໍ້ມູນ</div>
                            <div className="text-xs font-black text-slate-800 dark:text-slate-100 mt-0.5">
                              {acc.dbLimitMb || 50} MB
                            </div>
                            <div className="text-[9.5px] font-bold text-indigo-600 dark:text-indigo-400">
                              {((acc.dbLimitMb || 50) / 500 * 100).toFixed(0)}% ເຊີບເວີ
                            </div>
                          </div>

                          <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800 text-center">
                            <div className="text-[10px] text-slate-400 font-medium">🖼️ ຮູບພາບ</div>
                            <div className="text-xs font-black text-slate-800 dark:text-slate-100 mt-0.5">
                              {acc.imgLimitMb || 100} MB
                            </div>
                            <div className="text-[9.5px] font-bold text-teal-600 dark:text-teal-400">
                              {((acc.imgLimitMb || 100) / 1000 * 100).toFixed(0)}% ເຊີບເວີ
                            </div>
                          </div>

                          <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900/80 border border-slate-200/60 dark:border-slate-800 text-center">
                            <div className="text-[10px] text-slate-400 font-medium">💰 ເກີນໂຄຕ້າ</div>
                            <div className="text-xs font-black text-rose-600 dark:text-rose-400 mt-0.5">
                              {(acc.excessFeeLak ?? 50000).toLocaleString()} ₭
                            </div>
                            <div className="text-[9.5px] text-slate-400">
                              ຕໍ່ເດືອນ
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Bottom Section: Primary Action + Toolbar */}
                      <div className="mt-3.5 space-y-2">
                        {!isCurrentActive && (
                          isPrimary ? (
                            <button
                              type="button"
                              onClick={returnToPrimaryAdmin}
                              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-md shadow-violet-500/25 transition-all active:scale-[0.99] cursor-pointer ring-2 ring-violet-400/50"
                            >
                              <Crown className="w-4 h-4 text-amber-300" />
                              <span>👑 ກັບຄືນບັນຊີແອັດມິນຫຼັກ (ຮ້ານ ນໍ້າຝົນ)</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSwitchIntoShop(acc)}
                              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-xs transition-all active:scale-[0.99] cursor-pointer"
                            >
                              <ArrowRightLeft className="w-4 h-4" />
                              <span>ເຂົ້າດູແລຮ້ານນີ້ (ສະຫຼັບບັນຊີ)</span>
                            </button>
                          )
                        )}

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1.5 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                            {!isPrimary && (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuotaEditTarget(acc);
                                  setEditDbLimitMb(String(acc.dbLimitMb || 50));
                                  setEditImgLimitMb(String(acc.imgLimitMb || 100));
                                  setEditExcessFeeLak(String(acc.excessFeeLak ?? 50000));
                                }}
                                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 text-indigo-700 dark:text-indigo-300 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                                title="ກຳນົດໂຄຕ້າພື້ນທີ່ & ລາຄາສ່ວນເກີນ"
                              >
                                <HardDrive className="w-3.5 h-3.5" />
                                <span>ກຳນົດພື້ນທີ່</span>
                              </button>
                            )}

                            {!isPrimary && (
                              <button
                                type="button"
                                disabled={isTogglingThis}
                                onClick={() => handleToggleShopStorefront(acc)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                                  hasStorefront
                                    ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                                    : 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/20 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30'
                                }`}
                                title={hasStorefront ? 'ກົດເພື່ອປິດສິດໜ້າຮ້ານອອນລາຍ' : 'ກົດເພື່ອເປີດສິດໜ້າຮ້ານອອນລາຍ'}
                              >
                                {isTogglingThis ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Globe className="w-3.5 h-3.5" />
                                )}
                                <span>{hasStorefront ? 'ປິດໜ້າຮ້ານ' : 'ເປີດໜ້າຮ້ານ'}</span>
                              </button>
                            )}

                            {!isPrimary && (
                              <button
                                type="button"
                                disabled={togglingChatPhone === acc.phone}
                                onClick={() => handleToggleShopChat(acc)}
                                className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all border ${
                                  acc.allowChatRoom
                                    ? 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-500/30'
                                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                                title={acc.allowChatRoom ? 'ກົດເພື່ອປິດສິດຫ້ອງແຊັດ' : 'ກົດເພື່ອເປີດສິດຫ້ອງແຊັດ'}
                              >
                                {togglingChatPhone === acc.phone ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <MessageSquare className="w-3.5 h-3.5" />
                                )}
                                <span>{acc.allowChatRoom ? 'ປິດແຊັດ 🔒' : 'ເປີດແຊັດ 💬'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setResetPinTarget(acc);
                                setResetPinValue('');
                              }}
                              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 text-violet-700 dark:text-violet-300 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                              title="ຕັ້ງລະຫັດ PIN ໃໝ່"
                            >
                              <Key className="w-3.5 h-3.5" />
                              <span>ຕັ້ງ PIN</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                const sfLine = hasStorefront
                                  ? `\n🛍️ ລິ້ງໜ້າຮ້ານ: ${getStorefrontShopUrl(acc.shopSlug)}`
                                  : '';
                                const info = `🏪 ຊື່ຮ້ານຄ້າ: ${acc.shopName}\n🔗 ລິ້ງເຂົ້າແອັບ: ${adminAppUrl}\n📱 ເບີໂທເຂົ້າລະບົບ: 0${acc.phone}${sfLine}`;
                                navigator.clipboard.writeText(info);
                                showToast('success', `ຄັດລອກລິ້ງ ແລະ ເບີໂທຂອງ "${acc.shopName}" ແລ້ວ!`);
                              }}
                              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                              title="ຄັດລອກລິ້ງ & ເບີໂທ"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              <span>ຄັດລອກ</span>
                            </button>
                          </div>

                          {!isPrimary && (
                            <button
                              type="button"
                              onClick={() => handleDeleteShop(acc)}
                              className="p-1.5 sm:p-2 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/20 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-500/30 transition-all cursor-pointer shrink-0"
                              title="ລຶບບັນຊີຮ້ານຄ້າ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
