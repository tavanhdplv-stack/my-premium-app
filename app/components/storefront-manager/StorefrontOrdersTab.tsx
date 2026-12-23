'use client';

import React from 'react';
import {
  ShoppingCart,
  Copy,
  Check,
  Package,
  Truck,
  Eye,
  RefreshCw,
  QrCode,
  X,
  MapPin,
  Phone,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronDown,
  Banknote,
  Filter,
  Search,
} from 'lucide-react';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { copyToClipboard } from '@/app/lib/clipboard';
import { OrderStatus } from '@/app/storefront/types';
import { formatKip, getCleanPhoneDial, getWhatsAppNumber } from '@/app/storefront/storeData';
import Swal from 'sweetalert2';
import { STATUS_CONFIG } from './storefrontManagerConstants';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontOrdersTab({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    shopSlug,
    activeTab,
    orderFilter,
    setOrderFilter,
    loading,
    orderSearch,
    setOrderSearch,
    orders,
    settings,
    setSlipModalOrder,
    loadAllData,
    handleUpdateOrderStatus,
  } = ctx;

  return (
    <>
      {activeTab === 'orders' && (() => {
        const orderCounts: Record<string, number> = {
          all: orders.length,
          pending: orders.filter((o) => o.status === 'pending').length,
          preparing: orders.filter((o) => o.status === 'preparing').length,
          shipping: orders.filter((o) => o.status === 'shipping').length,
          completed: orders.filter((o) => o.status === 'completed').length,
          cancelled: orders.filter((o) => o.status === 'cancelled').length,
        };

        const filteredOrders = orders.filter((o) => {
          if (orderFilter !== 'all' && o.status !== orderFilter) return false;
          if (orderSearch.trim()) {
            const q = orderSearch.toLowerCase();
            return (
              (o.customerName || '').toLowerCase().includes(q) ||
              (o.customerPhone || '').includes(q) ||
              (o.id || '').toLowerCase().includes(q)
            );
          }
          return true;
        });

        const filterTabs: Array<{ id: 'all' | OrderStatus; label: string; icon: React.ComponentType<{ className?: string }> }> = [
          { id: 'all', label: 'ທັງໝົດ', icon: Filter },
          { id: 'pending', label: 'ລໍຖ້າກວດສອບ', icon: Clock },
          { id: 'preparing', label: 'ກຽມເຄື່ອງ', icon: Package },
          { id: 'shipping', label: 'ກຳລັງສົ່ງ', icon: Truck },
          { id: 'completed', label: 'ສຳເລັດແລ້ວ', icon: CheckCircle2 },
          { id: 'cancelled', label: 'ຍົກເລີກ', icon: XCircle },
        ];

        return (
          <div className="space-y-3.5">
            {/* Header with Title, Stats and Refresh */}
            <div className="flex items-center justify-between gap-2 p-3 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8.5 h-8.5 sm:w-10 sm:h-10 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.3]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-xs sm:text-base font-black text-slate-900 dark:text-white truncate">
                      ລາຍການອໍເດີ
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 font-bold text-[10px] sm:text-xs border border-teal-200 dark:border-teal-800">
                      {orders.length} ອໍເດີ
                    </span>
                    {orderCounts.pending > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] animate-pulse">
                        {orderCounts.pending} ລໍຖ້າກວດ
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] sm:text-xs text-slate-400 font-medium truncate mt-0.5 hidden xs:block">
                    ຕິດຕາມ ແລະ ຈັດການອໍເດີທັງໝົດ
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => loadAllData(shopSlug)}
                className="h-8.5 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 shrink-0 shadow-2xs"
                title="ໂຫຼດຂໍ້ມູນຄືນໃໝ່"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-teal-600 dark:text-teal-400 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden xs:inline">ໂຫຼດໃໝ່</span>
              </button>
            </div>

            {/* Search Input for Orders */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່ລູກຄ້າ, ເບີໂທ, ຫຼື ລະຫັດອໍເດີ..."
                className="w-full h-10 pl-10 pr-9 text-xs rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-white/10 text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-teal-500 shadow-2xs transition-colors"
              />
              {orderSearch && (
                <button
                  type="button"
                  onClick={() => setOrderSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-0.5"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Status Filter Tabs (Horizontal scrollable & touch-friendly) */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 scrollbar-none no-scrollbar">
              {filterTabs.map((tab) => {
                const TabIcon = tab.icon;
                const count = orderCounts[tab.id] || 0;
                const isActive = orderFilter === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => setOrderFilter(tab.id)}
                    className={`h-9 sm:h-10 px-3 sm:px-4 rounded-xl font-bold text-xs flex items-center gap-1.5 whitespace-nowrap transition-all shrink-0 cursor-pointer shadow-2xs ${
                      isActive
                        ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:border-slate-300'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    <span
                      className={`text-[10px] sm:text-[11px] px-1.5 py-0.2 rounded-full font-extrabold ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Orders List Content */}
            {orders.length === 0 ? (
              <div className="p-10 text-center rounded-[28px] bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                  <Package className="w-7 h-7" />
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  ຍັງບໍ່ທັນມີອໍເດີຈາກໜ້າຮ້ານເທື່ອ
                </p>
                <p className="text-xs text-slate-400">
                  ເມື່ອລູກຄ້າກົດສັ່ງຊື້ຈາກໜ້າຮ້ານ ອໍເດີຈະປະກົດຂຶ້ນຢູ່ບ່ອນນີ້ທັນທີ
                </p>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-10 text-center rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-slate-400 space-y-3">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  ບໍ່ພົບອໍເດີໃນສະຖານະນີ້
                </p>
                <button
                  onClick={() => setOrderFilter('all')}
                  className="px-4 py-2 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 font-bold text-xs hover:underline cursor-pointer"
                >
                  ສະແດງອໍເດີທັງໝົດ
                </button>
              </div>
            ) : (
              <>
                {/* ── MOBILE ORDER CARDS (Shopee / TikTok Style - sm:hidden) ── */}
                <div className="space-y-3 sm:hidden">
                  {filteredOrders.map((ord, idx) => {
                    const statusInfo = STATUS_CONFIG[ord.status] || STATUS_CONFIG.pending;
                    const StatusIcon = statusInfo.icon;
                    const customerPhoneClean = getCleanPhoneDial(ord.customerPhone);
                    const customerWhatsApp = getWhatsAppNumber(ord.customerPhone);
                    const fullAddress = [ord.villageAndDetails, ord.district, ord.province].filter(Boolean).join(', ');
                    const formattedDate = new Date(ord.createdAt).toLocaleDateString('lo-LA', {
                      day: '2-digit',
                      month: '2-digit',
                      year: '2-digit',
                    });
                    const formattedTime = new Date(ord.createdAt).toLocaleTimeString('lo-LA', {
                      hour: '2-digit',
                      minute: '2-digit',
                    });

                    const handleCopyShipping = (e: React.MouseEvent) => {
                      e.stopPropagation();
                      const text = [
                        `📦 ອໍເດີ #${ord.id.slice(-8)}`,
                        `👤 ຜູ້ຮັບ: ${ord.customerName}`,
                        `📱 ເບີໂທ: ${ord.customerPhone}`,
                        fullAddress ? `🏠 ທີ່ຢູ່: ${fullAddress}` : '',
                        ord.shippingCarrier ? `🚚 ຂົນສົ່ງ: ${ord.shippingCarrier}` : '',
                        `💰 ຍອດເງິນ: ${formatKip(ord.totalAmount)} (${ord.paymentMethod === 'bcel_qr' ? 'ໂອນ BCEL ແລ້ວ' : 'ເກັບເງິນປາຍທາງ COD'})`,
                      ].filter(Boolean).join('\n');
                      void copyToClipboard(text);
                      Swal.fire({
                        icon: 'success',
                        title: 'ຄັດລອກຂໍ້ມູນຈັດສົ່ງແລ້ວ!',
                        timer: 1200,
                        showConfirmButton: false,
                      });
                    };

                    const totalItemsCount = ord.items.reduce((sum, item) => sum + item.quantity, 0);

                    return (
                      <div
                        key={ord.id}
                        className="p-3.5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs flex flex-col gap-3"
                      >
                        {/* 1. Header: Order ID + Date + Status Dropdown */}
                        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-2.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono text-[11px] font-black text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-200/80 dark:border-slate-700">
                              #{ord.id.slice(-8)}
                            </span>
                            <span className="text-[10px] text-slate-400 font-medium truncate">
                              {formattedDate} {formattedTime}
                            </span>
                          </div>

                          {/* Status Dropdown Selector */}
                          <div className="relative inline-flex items-center shrink-0">
                            <div
                              className={`h-7 px-2.5 rounded-xl border flex items-center gap-1.5 shadow-2xs ${statusInfo.badgeBg} ${statusInfo.border}`}
                            >
                              <StatusIcon className={`w-3.5 h-3.5 shrink-0 ${statusInfo.color}`} />
                              <select
                                value={ord.status}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(ord.id, e.target.value as OrderStatus)
                                }
                                className={`bg-transparent text-[11px] font-black pr-3 outline-none cursor-pointer appearance-none ${statusInfo.color}`}
                              >
                                <option value="pending" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                  ລໍຖ້າກວດສອບ
                                </option>
                                <option value="preparing" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                  ກຳລັງກຽມເຄື່ອງ
                                </option>
                                <option value="shipping" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                  ກຳລັງຈັດສົ່ງ
                                </option>
                                <option value="completed" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                  ສຳເລັດແລ້ວ
                                </option>
                                <option value="cancelled" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                  ຍົກເລີກ
                                </option>
                              </select>
                              <ChevronDown className={`w-3 h-3 pointer-events-none absolute right-1.5 ${statusInfo.color}`} />
                            </div>
                          </div>
                        </div>

                        {/* 2. Customer Info & Delivery Details Box */}
                        <div className="flex items-start justify-between gap-2 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black text-slate-900 dark:text-white">
                                {ord.customerName || 'ລູກຄ້າທົ່ວໄປ'}
                              </span>
                              {ord.shippingCarrier && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.2 rounded border border-teal-200 dark:border-teal-800">
                                  <Truck className="w-3 h-3" />
                                  <span>{ord.shippingCarrier}</span>
                                </span>
                              )}
                            </div>

                            {fullAddress && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1 leading-snug">
                                <MapPin className="w-3 h-3 text-rose-500 shrink-0 mt-0.5" />
                                <span>{fullAddress}</span>
                              </p>
                            )}

                            {ord.customerPhone && (
                              <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 font-bold">
                                📞 {ord.customerPhone}
                              </p>
                            )}
                          </div>

                          {/* Quick Action Contact Buttons */}
                          <div className="flex items-center gap-1 shrink-0">
                            {ord.customerPhone && customerWhatsApp && (
                              <>
                                <a
                                  href={`https://wa.me/${customerWhatsApp}?text=${encodeURIComponent(
                                    `ສະບາຍດີ ${ord.customerName}, ຈາກ ${settings.shopName || 'ຮ້ານຄ້າ'} ກ່ຽວກັບອໍເດີ #${ord.id.slice(-8)}`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-7 h-7 rounded-lg bg-[#25D366] text-white flex items-center justify-center hover:opacity-90 shadow-2xs transition-all active:scale-95 cursor-pointer"
                                  title="WhatsApp"
                                >
                                  <WhatsAppIcon className="w-3.5 h-3.5" />
                                </a>

                                {customerPhoneClean && (
                                  <a
                                    href={`tel:${customerPhoneClean}`}
                                    className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shadow-2xs transition-all active:scale-95 cursor-pointer"
                                    title="ໂທຫາ"
                                  >
                                    <Phone className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </>
                            )}

                            <button
                              type="button"
                              onClick={handleCopyShipping}
                              className="w-7 h-7 rounded-lg bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center shadow-2xs transition-all active:scale-95 cursor-pointer"
                              title="ຄັດລອກຂໍ້ມູນຈັດສົ່ງ"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* 3. Products List in Order */}
                        <div className="space-y-2 pt-0.5">
                          {ord.items.map((it, itemIdx) => (
                            <div key={itemIdx} className="flex items-center gap-2.5">
                              {it.image ? (
                                <img
                                  src={it.image}
                                  alt={it.name}
                                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-5 h-5" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1 leading-snug">
                                  {it.name}
                                </p>
                                <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {it.selectedSize && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
                                      {it.selectedSize}
                                    </span>
                                  )}
                                  {it.selectedColor && (
                                    <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium">
                                      {it.selectedColor}
                                    </span>
                                  )}
                                  <span className="font-mono text-teal-600 dark:text-teal-400 font-black">
                                    x{it.quantity}
                                  </span>
                                  <span className="font-mono text-slate-700 dark:text-slate-300 font-bold ml-auto">
                                    {formatKip(it.price * it.quantity)}
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* 4. Footer: Total Amount, Payment Method, and Slip Check */}
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                          <div className="flex items-center gap-1.5">
                            {ord.paymentMethod === 'bcel_qr' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <span>🏦</span>
                                <span>BCEL</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                <span>💵</span>
                                <span>COD</span>
                              </span>
                            )}

                            {ord.paymentSlipUrl && (
                              <button
                                type="button"
                                onClick={() => setSlipModalOrder(ord)}
                                className="h-7 px-2.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-700 dark:text-teal-300 border border-teal-300 dark:border-teal-700 font-bold text-[11px] flex items-center gap-1 transition-all active:scale-95 cursor-pointer shadow-2xs"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>ກວດໃບບິນ</span>
                              </button>
                            )}
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 block leading-none">
                              ລວມ ({totalItemsCount} ລາຍການ)
                            </span>
                            <span className="text-sm font-black text-slate-900 dark:text-white font-mono">
                              {formatKip(ord.totalAmount)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* ── DESKTOP ORDERS TABLE (hidden sm:block) ── */}
                <div className="hidden sm:block overflow-x-auto -mx-1 sm:mx-0">
                  <table className="w-full border-separate border-spacing-y-2.5">
                    <thead>
                      <tr>
                        <th className="px-4 py-2 text-xs font-black text-slate-400 uppercase tracking-wider text-left whitespace-nowrap">
                          ລູກຄ້າ / ຂົນສົ່ງ
                        </th>
                        <th className="px-4 py-2 text-xs font-black text-slate-400 uppercase tracking-wider text-left whitespace-nowrap">
                          ລາຍການສິນຄ້າ / ສະຖານະ
                        </th>
                        <th className="px-4 py-2 text-xs font-black text-slate-400 uppercase tracking-wider text-right whitespace-nowrap">
                          ຍອດຂາຍ ₭
                        </th>
                      </tr>
                    </thead>
                    <tbody className="[&_tr>td]:bg-white dark:[&_tr>td]:bg-slate-900 [&_tr>td]:border-y [&_tr>td]:border-slate-200/80 dark:[&_tr>td]:border-slate-800/80 [&_tr>td:first-child]:border-l [&_tr>td:first-child]:rounded-l-[26px] [&_tr>td:last-child]:border-r [&_tr>td:last-child]:rounded-r-[26px]">
                      {filteredOrders.map((ord, idx) => {
                        const statusInfo = STATUS_CONFIG[ord.status] || STATUS_CONFIG.pending;
                        const StatusIcon = statusInfo.icon;
                        const customerPhoneClean = getCleanPhoneDial(ord.customerPhone);
                        const customerWhatsApp = getWhatsAppNumber(ord.customerPhone);
                        const fullAddress = [ord.villageAndDetails, ord.district, ord.province].filter(Boolean).join(', ');
                        const formattedDate = new Date(ord.createdAt).toLocaleDateString('lo-LA', {
                          day: '2-digit',
                          month: '2-digit',
                          year: '2-digit',
                        });
                        const formattedTime = new Date(ord.createdAt).toLocaleTimeString('lo-LA', {
                          hour: '2-digit',
                          minute: '2-digit',
                        });

                        const handleCopyShipping = (e: React.MouseEvent) => {
                          e.stopPropagation();
                          const text = [
                            `📦 ອໍເດີ #${ord.id.slice(-8)}`,
                            `👤 ຜູ້ຮັບ: ${ord.customerName}`,
                            `📱 ເບີໂທ: ${ord.customerPhone}`,
                            fullAddress ? `🏠 ທີ່ຢູ່: ${fullAddress}` : '',
                            ord.shippingCarrier ? `🚚 ຂົນສົ່ງ: ${ord.shippingCarrier}` : '',
                            `💰 ຍອດເງິນ: ${formatKip(ord.totalAmount)} (${ord.paymentMethod === 'bcel_qr' ? 'ໂອນ BCEL ແລ້ວ' : 'ເກັບເງິນປາຍທາງ COD'})`,
                          ].filter(Boolean).join('\n');
                          void copyToClipboard(text);
                          Swal.fire({
                            icon: 'success',
                            title: 'ຄັດລອກຂໍ້ມູນຈັດສົ່ງແລ້ວ!',
                            timer: 1200,
                            showConfirmButton: false,
                          });
                        };

                        return (
                          <tr
                            key={ord.id}
                            className="shadow-2xs hover:shadow-md transition-all group"
                          >
                            {/* COLUMN 1 */}
                            <td className="pl-4 pr-3 py-3.5 align-top w-[14rem] border-r border-slate-100 dark:border-slate-800/60">
                              <div className="flex flex-col gap-1.5">
                                <div className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                                  {ord.customerName || 'ລູກຄ້າທົ່ວໄປ'}
                                </div>

                                {ord.customerPhone && (
                                  <div className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-md border border-emerald-200/70 dark:border-emerald-500/30 w-fit font-mono">
                                    <WhatsAppIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span>{ord.customerPhone}</span>
                                  </div>
                                )}

                                <div className="flex items-center gap-1.5 mt-0.5">
                                  {ord.customerPhone && customerWhatsApp && (
                                    <>
                                      <a
                                        href={`https://wa.me/${customerWhatsApp}?text=${encodeURIComponent(
                                          `ສະບາຍດີ ${ord.customerName}, ຈາກ ${settings.shopName || 'ຮ້ານຄ້າ'} ກ່ຽວກັບອໍເດີ #${ord.id.slice(-8)}`
                                        )}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="w-7 h-7 rounded-full bg-[#25D366] text-white flex items-center justify-center hover:opacity-90 shadow-2xs transition-all active:scale-95"
                                        title="WhatsApp"
                                      >
                                        <WhatsAppIcon className="w-3.5 h-3.5" />
                                      </a>

                                      {customerPhoneClean && (
                                        <a
                                          href={`tel:${customerPhoneClean}`}
                                          className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-2xs transition-all active:scale-95"
                                          title="ໂທຫາ"
                                        >
                                          <Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                        </a>
                                      )}
                                    </>
                                  )}

                                  <button
                                    type="button"
                                    onClick={handleCopyShipping}
                                    className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-2xs transition-all active:scale-95 cursor-pointer"
                                    title="ຄັດລອກຂໍ້ມູນຈັດສົ່ງ"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                </div>

                                <div className="flex flex-col gap-0.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                                  {ord.shippingCarrier && (
                                    <span className="inline-flex items-center gap-1 font-bold text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 px-1.5 py-0.5 rounded border border-teal-200/60 w-fit">
                                      <Truck className="w-3 h-3 text-teal-500" />
                                      <span>{ord.shippingCarrier}</span>
                                    </span>
                                  )}
                                  {fullAddress && (
                                    <div className="flex items-start gap-1 leading-tight text-slate-600 dark:text-slate-300 line-clamp-2" title={fullAddress}>
                                      <MapPin className="w-3 h-3 text-rose-500 shrink-0 mt-0.5" />
                                      <span>{fullAddress}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1 mt-0.5 font-mono text-[10px] text-slate-400">
                                    <span>#{idx + 1}</span>
                                    <span>•</span>
                                    <span>{formattedDate}</span>
                                    <span>{formattedTime}</span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* COLUMN 2 */}
                            <td className="px-4 py-3.5 align-top">
                              <div className="flex flex-col gap-2">
                                <div className="space-y-2">
                                  {ord.items.map((it, itemIdx) => (
                                    <div key={itemIdx} className="flex items-start gap-3">
                                      {it.image ? (
                                        <img
                                          src={it.image}
                                          alt={it.name}
                                          className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100"
                                        />
                                      ) : (
                                        <div className="w-14 h-14 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-400 shrink-0">
                                          <Package className="w-5 h-5" />
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug line-clamp-2">
                                          {it.name}
                                        </p>
                                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                          {it.selectedSize && (
                                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border border-slate-200/60">
                                              Size: {it.selectedSize}
                                            </span>
                                          )}
                                          {it.selectedColor && (
                                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold border border-slate-200/60">
                                              {it.selectedColor}
                                            </span>
                                          )}
                                          <span className="text-xs font-black text-teal-600 dark:text-teal-400 font-mono">
                                            x{it.quantity}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>

                                <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800/60 flex items-center gap-2 flex-wrap">
                                  <div className="relative inline-flex items-center">
                                    <div
                                      className={`h-8 px-2.5 rounded-xl border flex items-center gap-1.5 shadow-2xs ${statusInfo.badgeBg} ${statusInfo.border}`}
                                    >
                                      <StatusIcon className={`w-3.5 h-3.5 shrink-0 ${statusInfo.color}`} />
                                      <select
                                        value={ord.status}
                                        onChange={(e) =>
                                          handleUpdateOrderStatus(ord.id, e.target.value as OrderStatus)
                                        }
                                        className={`bg-transparent text-xs font-black pr-3.5 outline-none cursor-pointer appearance-none ${statusInfo.color}`}
                                      >
                                        <option value="pending" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                          ລໍຖ້າກວດສອບ
                                        </option>
                                        <option value="preparing" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                          ກຳລັງກຽມເຄື່ອງ
                                        </option>
                                        <option value="shipping" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                          ກຳລັງຈັດສົ່ງ
                                        </option>
                                        <option value="completed" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                          ສຳເລັດແລ້ວ
                                        </option>
                                        <option value="cancelled" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold">
                                          ຍົກເລີກ
                                        </option>
                                      </select>
                                      <ChevronDown className={`w-3 h-3 pointer-events-none absolute right-1.5 ${statusInfo.color}`} />
                                    </div>
                                  </div>

                                  {ord.paymentSlipUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => setSlipModalOrder(ord)}
                                      className="h-8 px-2.5 rounded-xl bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/30 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-2xs"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                                      <span>ກວດໃບບິນ</span>
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200">
                                      COD
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* COLUMN 3 */}
                            <td className="pr-4 pl-3 py-3.5 align-top text-right w-[10rem]">
                              <div className="flex flex-col items-end gap-1">
                                <span className="px-2 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/60 font-mono text-[10px] font-bold">
                                  #{ord.id.slice(-8)}
                                </span>
                                <span className="text-base font-black text-slate-900 dark:text-white font-mono tabular-nums">
                                  {formatKip(ord.totalAmount)}
                                </span>
                                {ord.paymentMethod === 'bcel_qr' ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200">
                                    <QrCode className="w-3 h-3" />
                                    <span>BCEL</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200">
                                    <Banknote className="w-3 h-3" />
                                    <span>COD</span>
                                  </span>
                                )}
                                <span className="text-[10px] font-medium text-slate-400">
                                  {ord.items.length} ລາຍການ
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        );
      })()}
    </>
  );
}
