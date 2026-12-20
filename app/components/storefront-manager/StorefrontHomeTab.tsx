'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  ExternalLink,
  Copy,
  Check,
  Share2,
  Package,
  Plus,
  Truck,
  Eye,
  RefreshCw,
  QrCode,
  TrendingUp,
  CreditCard,
  Settings,
  X,
  Sparkles,
  Clock,
  Calendar,
  Store,
  Megaphone,
  ChevronRight,
} from 'lucide-react';
import { copyToClipboard } from '@/app/lib/clipboard';
import { formatKip, StoreStorage } from '@/app/storefront/storeData';
import { STATUS_CONFIG } from './storefrontManagerConstants';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontHomeTab({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    shopSlug,
    activeTab,
    setActiveTab,
    setOrderFilter,
    setShowQrModal,
    products,
    orders,
    settings,
    visitors,
    setVisitors,
    copiedLink,
    vipCustomerName,
    setVipCustomerName,
    vipCustomerPhone,
    setVipCustomerPhone,
    showVipSection,
    setShowVipSection,
    copiedVip,
    setCopiedVip,
    setSlipModalOrder,
    storeUrl,
    handleCopyLink,
    handleShare,
    openAddProductModal,
    handleToggleStock,
    totalRevenue,
    pendingOrdersCount,
    todayOrders,
    todayRevenue,
    inStockCount,
  } = ctx;

  return (
    <>
        {activeTab === 'home' && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* HERO STORE SHARE CARD - Mobile Optimized & Clean */}
            <div className="relative overflow-hidden rounded-[24px] sm:rounded-[28px] bg-gradient-to-br from-teal-900 via-emerald-800 to-slate-900 text-white p-4 sm:p-6 shadow-xl border border-white/10">
              <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 rounded-full bg-teal-400/20 blur-3xl pointer-events-none" />
              <div className="absolute bottom-0 left-1/3 -mb-16 w-64 h-64 rounded-full bg-emerald-400/15 blur-3xl pointer-events-none" />

              <div className="relative z-10 space-y-3.5">
                {/* Header row of card */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-gradient-to-tr from-teal-400 to-emerald-400 text-slate-950 flex items-center justify-center font-black shadow-md shadow-teal-500/30 shrink-0">
                      <Store className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-base sm:text-lg font-black tracking-tight text-white truncate">
                          {settings.shopName || 'ຮ້ານ ນໍ້າຝົນ'}
                        </h2>
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 shrink-0">
                          Active
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs text-teal-200/90 font-medium truncate mt-0.5">
                        ເວັບຮ້ານຄ້າອອນລາຍສຳລັບລູກຄ້າສັ່ງຊື້
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    className="h-8.5 px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shrink-0 border border-white/15"
                    title="QR Code ໜ້າຮ້ານ"
                  >
                    <QrCode className="w-3.5 h-3.5 text-teal-300" />
                    <span className="hidden xs:inline">QR Code</span>
                  </button>
                </div>

                {/* Store URL Pill Container */}
                <div className="p-2.5 sm:p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 overflow-hidden text-teal-100 font-mono truncate">
                    <span className="text-emerald-400 font-bold shrink-0">🔗</span>
                    <span className="truncate text-white select-all">{storeUrl}</span>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-md shrink-0 flex items-center gap-1">
                    <span>🔒</span>
                    <span className="hidden xs:inline">ປອດໄພ</span>
                  </span>
                </div>

                {/* Mobile-Optimized Action Buttons */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="h-9.5 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-4 h-4 text-emerald-600 stroke-[3]" /> : <Copy className="w-4 h-4 text-teal-600" />}
                    <span>{copiedLink ? '✓ ຄັດລອກແລ້ວ' : 'ຄັດລອກລິ້ງ'}</span>
                  </button>

                  <a
                    href={storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9.5 px-3 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md shadow-teal-500/30 active:scale-95 transition-all cursor-pointer"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>ເປີດໜ້າຮ້ານ</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="col-span-2 sm:col-span-1 h-9.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 border border-white/15 active:scale-95 transition-all cursor-pointer"
                  >
                    <Share2 className="w-4 h-4 text-teal-300" />
                    <span>ແບ່ງປັນລິ້ງຮ້ານ</span>
                  </button>
                </div>

                {/* VIP Link Accordion (Discreet & Collapsible) */}
                <div className="pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setShowVipSection(!showVipSection)}
                    className="text-xs font-bold text-amber-300 hover:text-amber-200 flex items-center justify-between w-full cursor-pointer py-1 transition-colors"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span>✨ ສ້າງລິ້ງສົ່ງສະເພາະຄົນ (VIP Link)</span>
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-md bg-amber-400/20 text-amber-300 font-bold shrink-0 ml-2">
                      {showVipSection ? 'ປິດ ▲' : 'ເປີດສ້າງລິ້ງ ▼'}
                    </span>
                  </button>

                  {showVipSection && (
                    <div className="mt-2.5 p-3 sm:p-4 rounded-2xl bg-black/30 backdrop-blur-md border border-white/15 space-y-3 animate-in fade-in">
                      <p className="text-[11px] text-teal-100 leading-relaxed">
                        💡 <b>ວິທີໃຊ້:</b> ໃສ່ຊື່ ຫຼື ເບີໂທຂອງລູກຄ້າ ແລ້ວກົດຄັດລອກລິ້ງສົ່ງໃຫ້ເຂົາ. ເມື່ອລູກຄ້າເປີດ ລະບົບຈະຂຶ້ນຊື່ເຂົາ ແລະ ກອກຊື່+ເບີໂທໃຫ້ຕອນສັ່ງຊື້ອັດຕະໂນມັດ!
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-bold text-teal-200">ຊື່ລູກຄ້າ:</label>
                          <input
                            type="text"
                            value={vipCustomerName}
                            onChange={(e) => setVipCustomerName(e.target.value)}
                            placeholder="ເຊັ່ນ: ພີ່ດາວ, ນ້ອງນ້ຳ..."
                            className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-slate-900/80 border border-white/20 text-white placeholder-slate-400 outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-teal-200">ເບີໂທລະສັບ (ຖ້າມີ):</label>
                          <input
                            type="text"
                            value={vipCustomerPhone}
                            onChange={(e) => setVipCustomerPhone(e.target.value)}
                            placeholder="ເຊັ່ນ: 020 5xxxxxxx"
                            className="w-full mt-1 px-3 py-2 text-xs rounded-xl bg-slate-900/80 border border-white/20 text-white placeholder-slate-400 outline-none focus:border-amber-400 font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          readOnly
                          value={`${storeUrl}${vipCustomerName.trim() ? `&c_name=${encodeURIComponent(vipCustomerName.trim())}` : ''}${vipCustomerPhone.trim() ? `&c_phone=${encodeURIComponent(vipCustomerPhone.trim())}` : ''}`}
                          className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-950/80 border border-white/10 text-amber-200 font-mono select-all truncate"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const finalUrl = `${storeUrl}${vipCustomerName.trim() ? `&c_name=${encodeURIComponent(vipCustomerName.trim())}` : ''}${vipCustomerPhone.trim() ? `&c_phone=${encodeURIComponent(vipCustomerPhone.trim())}` : ''}`;
                            if (await copyToClipboard(finalUrl)) {
                              setCopiedVip(true);
                              setTimeout(() => setCopiedVip(false), 2000);
                            }
                          }}
                          className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0 active:scale-95 transition-all cursor-pointer"
                        >
                          {copiedVip ? '✓ ຄັດລອກແລ້ວ!' : 'ຄັດລອກລິ້ງ VIP'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ── 6 STORE KPI STATS CARDS ── */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
              {/* Revenue */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold">ຍອດຂາຍລວມ</span>
                  <TrendingUp className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 mt-1 font-mono truncate">
                  {formatKip(totalRevenue)}
                </p>
                <span className="text-[10px] text-slate-400 mt-0.5">ທັງໝົດໃນຮ້ານ</span>
              </div>

              {/* Today Sales */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold">ຍອດມື້ນີ້</span>
                  <Calendar className="w-4 h-4 text-cyan-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-cyan-600 dark:text-cyan-400 mt-1 font-mono truncate">
                  {formatKip(todayRevenue)}
                </p>
                <span className="text-[10px] text-slate-400 mt-0.5">{todayOrders.length} ອໍເດີມື້ນີ້</span>
              </div>

              {/* Total Orders */}
              <div
                onClick={() => { setActiveTab('orders'); setOrderFilter('all'); }}
                className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-col justify-between cursor-pointer hover:border-teal-400 transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold">ອໍເດີທັງໝົດ</span>
                  <ShoppingCart className="w-4 h-4 text-teal-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                  {orders.length} <span className="text-xs font-normal text-slate-400">ອໍເດີ</span>
                </p>
                <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold mt-0.5">ກົດເບິ່ງທັງໝົດ →</span>
              </div>

              {/* Pending Slips Verification */}
              <div
                onClick={() => { setActiveTab('orders'); setOrderFilter('pending'); }}
                className={`p-3.5 sm:p-4 rounded-2xl border shadow-xs flex flex-col justify-between cursor-pointer transition-all ${
                  pendingOrdersCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60 ring-2 ring-amber-400/20'
                    : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-white/10'
                }`}
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">ລໍຖ້າກວດບິນ</span>
                  <Clock className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-amber-600 dark:text-amber-400 mt-1">
                  {pendingOrdersCount} <span className="text-xs font-normal">ອໍເດີ</span>
                </p>
                <span className="text-[10px] text-amber-700 dark:text-amber-300 font-black mt-0.5">
                  {pendingOrdersCount > 0 ? '⚠️ ກົດກວດບິນຕອນນີ້' : 'ກວດຄົບໝົດແລ້ວ'}
                </span>
              </div>

              {/* Active Products */}
              <div
                onClick={() => setActiveTab('products')}
                className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-col justify-between cursor-pointer hover:border-teal-400 transition-colors"
              >
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold">ສິນຄ້າໃນຮ້ານ</span>
                  <Package className="w-4 h-4 text-indigo-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1">
                  {products.length} <span className="text-xs font-normal text-slate-400">ລາຍການ</span>
                </p>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                  {inStockCount} ພ້ອມສົ່ງ
                </span>
              </div>

              {/* Visitors */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-[11px] font-bold">ຜູ້ເຂົ້າຊົມ</span>
                  <Eye className="w-4 h-4 text-purple-500" />
                </div>
                <p className="text-base sm:text-lg font-black text-purple-600 dark:text-purple-400 mt-1">
                  {visitors.length} <span className="text-xs font-normal text-slate-400">ຄັ້ງ</span>
                </p>
                <span className="text-[10px] text-slate-400 mt-0.5">ລູກຄ້າເປີດເບິ່ງຮ້ານ</span>
              </div>
            </div>

            {/* ── QUICK ACTION OPERATIONS GRID (8 Core Systems) ── */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <span>⚡ ລະບົບ & ເມນູຈັດການຮ້ານຄ້າ</span>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                    8 ລະບົບຫຼັກ
                  </span>
                </h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                {/* 1. Add Product */}
                <button
                  type="button"
                  onClick={openAddProductModal}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <Plus className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    ເພີ່ມສິນຄ້າໃໝ່
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ອັບຮູບ, ລາຄາ, ໄຊສ໌, ສີ
                  </p>
                </button>

                {/* 2. Customer Orders */}
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group relative"
                >
                  {pendingOrdersCount > 0 && (
                    <span className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                      {pendingOrdersCount} ລໍຖ້າ
                    </span>
                  )}
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <ShoppingCart className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    ອໍເດີລູກຄ້າ
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ກວດບິນ, ຈັດສົ່ງ, ພິມບິນ
                  </p>
                </button>

                {/* 3. Storefront QR Code */}
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <QrCode className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    QR Code ຮ້ານຄ້າ
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ສະແກນສັ່ງຊື້, ດາວໂຫຼດ QR
                  </p>
                </button>

                {/* 4. BCEL One QR */}
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <CreditCard className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    QR ຮັບເງິນ BCEL
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ຕັ້ງຄ່າ QR ໂອນເງິນໜ້າຮ້ານ
                  </p>
                </button>

                {/* 5. Shipping & Courier Settings */}
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <Truck className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    ຂົນສົ່ງ & ຄ່າສົ່ງ
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ANS, HAL, ສົ່ງຟຣີ
                  </p>
                </button>

                {/* 6. Announcement Banner */}
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <Megaphone className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    ປ້າຍປະກາດໜ້າຮ້ານ
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ປະກາດໂປຣໂມຊັ່ນ, ຂ່າວສານ
                  </p>
                </button>

                {/* 7. VIP Greetings Link */}
                <button
                  type="button"
                  onClick={() => setShowVipSection(!showVipSection)}
                  className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <Sparkles className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white leading-tight">
                    ລິ້ງພິເສດ VIP
                  </h4>
                  <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    ທັກທາຍຊື່ລູກຄ້າອັດຕະໂນມັດ
                  </p>
                </button>

                {/* 8. Open Live Web Store */}
                <a
                  href={storeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-tr from-teal-500/10 to-emerald-500/10 border border-teal-300 dark:border-teal-800 hover:border-teal-400 shadow-xs flex flex-col items-start text-left transition-all active:scale-95 cursor-pointer group"
                >
                  <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center mb-2.5 group-hover:scale-105 transition-transform">
                    <ExternalLink className="w-5 h-5 stroke-[2.5]" />
                  </div>
                  <h4 className="text-xs sm:text-sm font-black text-teal-800 dark:text-teal-300 leading-tight">
                    ເປີດເບິ່ງໜ້າຮ້ານຈິງ
                  </h4>
                  <p className="text-[10px] text-teal-600 dark:text-teal-400 mt-0.5 leading-tight">
                    ເບິ່ງມຸມມອງລູກຄ້າຊື້ເຄື່ອງ
                  </p>
                </a>
              </div>
            </div>

            {/* ── RECENT ORDERS PREVIEW (Latest 3) ── */}
            <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>🛒 ອໍເດີລູກຄ້າລ່າສຸດ</span>
                    <span className="text-xs text-slate-400 font-normal">({orders.length} ອໍເດີທັງໝົດ)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">ອໍເດີທີ່ລູກຄ້າກົດສັ່ງຜ່ານເວັບຮ້ານຄ້າອອນລາຍ</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="text-xs font-black text-teal-600 dark:text-teal-400 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>ເບິ່ງທັງໝົດ</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {orders.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  ຍັງບໍ່ມີອໍເດີເຂົ້າມາ. ສົ່ງລິ້ງຮ້ານຄ້າໃຫ້ລູກຄ້າເພື່ອເລີ່ມຕົ້ນຂາຍ!
                </div>
              ) : (
                <div className="space-y-2">
                  {orders.slice(0, 3).map((o) => (
                    <div
                      key={o.id}
                      className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-white/5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-black text-slate-900 dark:text-white truncate">
                            {o.customerName}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {o.customerPhone}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {o.items?.length || 0} ລາຍການ • ຈັດສົ່ງ: {o.shippingCarrier || 'ANS'}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-black text-emerald-600 dark:text-emerald-400 font-mono text-xs sm:text-sm">
                          {formatKip(o.totalAmount)}
                        </p>
                        <span className={`inline-block mt-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_CONFIG[o.status]?.badgeBg} ${STATUS_CONFIG[o.status]?.color}`}>
                          {STATUS_CONFIG[o.status]?.label || o.status}
                        </span>
                      </div>

                      {o.paymentSlipUrl && (
                        <button
                          type="button"
                          onClick={() => setSlipModalOrder(o)}
                          className="h-8 px-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-700 dark:text-teal-300 font-black text-[11px] border border-teal-200 dark:border-teal-800 shrink-0 cursor-pointer flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>ເບິ່ງບິນ</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ── QUICK STOCK MANAGER (Top 4 Products) ── */}
            <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <span>📦 ຈັດການສະຕັອກດ່ວນ</span>
                    <span className="text-xs text-slate-400 font-normal">({products.length} ລາຍການ)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">ເປີດ-ປິດ ສະຖານະມີເຄື່ອງ/ເຄື່ອງໝົດ ໄດ້ທັນທີ</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('products')}
                  className="text-xs font-black text-teal-600 dark:text-teal-400 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>ຈັດການສິນຄ້າທັງໝົດ</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {products.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">
                  ຍັງບໍ່ມີສິນຄ້າ. ກົດປຸ່ມ "ເພີ່ມສິນຄ້າໃໝ່" ເພື່ອເລີ່ມຕົ້ນ!
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {products.slice(0, 4).map((p) => (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-white/5 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={p.image}
                          alt={p.name}
                          className="w-12 h-12 rounded-xl object-cover shrink-0 bg-slate-200"
                        />
                        <div className="min-w-0">
                          <h4 className="text-xs font-black text-slate-900 dark:text-white truncate">
                            {p.name}
                          </h4>
                          <p className="text-xs font-mono font-black text-emerald-600 dark:text-emerald-400">
                            {formatKip(p.price)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleStock(p)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1 ${
                          p.inStock
                            ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 border border-emerald-200 dark:border-emerald-800'
                            : 'bg-rose-50 dark:bg-rose-900/30 text-rose-600 border border-rose-200 dark:border-rose-800'
                        }`}
                      >
                        {p.inStock ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>ພ້ອມສົ່ງ</span>
                          </>
                        ) : (
                          <>
                            <X className="w-3.5 h-3.5" />
                            <span>ໝົດ</span>
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* ── RECENT VISITORS FEED ── */}
            <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>ປະຫວັດຜູ້ເປີດເບິ່ງໜ້າຮ້ານລ່າສຸດ ({visitors.length} ຄັ້ງ):</span>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const v = await StoreStorage.fetchVisitors(shopSlug);
                    setVisitors(v);
                  }}
                  className="text-[11px] text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 cursor-pointer font-bold"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>ໂຫຼດໃໝ່</span>
                </button>
              </div>

              {visitors.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic py-2">ຍັງບໍ່ມີປະຫວັດການເປີດຊົມໜ້າຮ້ານ</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1 no-scrollbar">
                  {visitors.slice(0, 8).map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between text-xs py-1.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-white/5"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-emerald-500 text-xs">●</span>
                        <span className="font-bold text-slate-900 dark:text-white truncate">
                          {v.name} {v.phone ? `(${v.phone})` : ''}
                        </span>
                        {v.isVip && (
                          <span className="px-1.5 py-0.2 rounded-full bg-amber-400/20 text-amber-600 dark:text-amber-300 text-[9px] font-black border border-amber-400/40 shrink-0">
                            VIP LINK
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0 pl-2">
                        {new Date(v.timestamp).toLocaleTimeString('lo-LA', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
    </>
  );
}
