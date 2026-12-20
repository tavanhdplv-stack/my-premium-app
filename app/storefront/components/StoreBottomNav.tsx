'use client';

import React from 'react';
import { Home, LayoutGrid, PackageCheck, ShoppingCart, ArrowRight } from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';

interface StoreBottomNavProps {
  cartCount: number;
  activeTab?: 'home' | 'categories' | 'orders' | 'cart' | 'contact';
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenContact?: () => void;
  onGoHome: () => void;
  onSelectCategorySection: () => void;
  hasActiveOrder?: boolean;
}

export default function StoreBottomNav({
  cartCount,
  activeTab = 'home',
  onOpenCart,
  onOpenTracker,
  onOpenContact,
  onGoHome,
  onSelectCategorySection,
  hasActiveOrder,
}: StoreBottomNavProps) {
  return (
    <div className="fixed bottom-0 inset-x-0 z-40 sm:hidden font-lao">
      {/* Floating Quick Checkout Bar (if cart has items) */}
      {cartCount > 0 && (
        <div className="px-3 pb-1.5 animate-in slide-in-from-bottom-2 duration-300">
          <button
            type="button"
            onClick={onOpenCart}
            className="w-full h-11 px-3 rounded-xl bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 text-white font-black text-xs shadow-lg shadow-teal-500/30 flex items-center justify-between active:scale-[0.98] transition-all cursor-pointer ring-1 ring-white/30"
          >
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
                <ShoppingCart className="w-3.5 h-3.5 text-white stroke-[2.4]" />
              </div>
              <div className="text-left">
                <p className="text-[10px] font-bold leading-none text-teal-100">ກະຕ່າຂອງທ່ານ</p>
                <p className="text-xs font-black leading-tight mt-0.5">{cartCount} ລາຍການພ້ອມສົ່ງ</p>
              </div>
            </div>

            <div className="flex items-center gap-1 bg-white/20 hover:bg-white/30 px-2.5 py-1 rounded-lg font-black text-[11px] backdrop-blur-sm transition-colors">
              <span>ກວດສອບ & ສັ່ງຊື້</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
          </button>
        </div>
      )}

      {/* Modern Thumb-Friendly Mobile Navigation Dock */}
      <nav className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border-t border-slate-200/90 dark:border-slate-800 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] px-2 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] transition-colors">
        <div className="grid grid-cols-5 items-center justify-between w-full max-w-lg mx-auto">
          {/* 1. Home Button */}
          <button
            type="button"
            onClick={onGoHome}
            className={`flex flex-col items-center justify-center py-0.5 min-h-[46px] rounded-xl active:scale-90 transition-all cursor-pointer group ${
              activeTab === 'home'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <div
              className={`w-9 h-6.5 rounded-lg flex items-center justify-center transition-all ${
                activeTab === 'home'
                  ? 'bg-teal-500/15 dark:bg-teal-400/20 text-teal-600 dark:text-teal-400 shadow-2xs'
                  : 'group-hover:bg-slate-100 dark:group-hover:bg-slate-800'
              }`}
            >
              <Home className={`w-4.5 h-4.5 ${activeTab === 'home' ? 'stroke-[2.4]' : 'stroke-[2]'}`} />
            </div>
            <span
              className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight leading-none ${
                activeTab === 'home' ? 'font-black text-teal-600 dark:text-teal-400' : 'font-bold'
              }`}
            >
              ໜ້າຫຼັກ
            </span>
          </button>

          {/* 2. Categories Button */}
          <button
            type="button"
            onClick={onSelectCategorySection}
            className={`flex flex-col items-center justify-center py-0.5 min-h-[46px] rounded-xl active:scale-90 transition-all cursor-pointer group ${
              activeTab === 'categories'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <div
              className={`w-9 h-6.5 rounded-lg flex items-center justify-center transition-all ${
                activeTab === 'categories'
                  ? 'bg-teal-500/15 dark:bg-teal-400/20 text-teal-600 dark:text-teal-400 shadow-2xs'
                  : 'group-hover:bg-slate-100 dark:group-hover:bg-slate-800'
              }`}
            >
              <LayoutGrid className={`w-4.5 h-4.5 ${activeTab === 'categories' ? 'stroke-[2.4]' : 'stroke-[2]'}`} />
            </div>
            <span
              className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight leading-none ${
                activeTab === 'categories' ? 'font-black text-teal-600 dark:text-teal-400' : 'font-bold'
              }`}
            >
              ໝວດໝູ່
            </span>
          </button>

          {/* 3. Orders Tracker Button */}
          <button
            type="button"
            onClick={onOpenTracker}
            className={`flex flex-col items-center justify-center py-0.5 min-h-[46px] rounded-xl active:scale-90 transition-all cursor-pointer group relative ${
              activeTab === 'orders'
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <div
              className={`relative w-9 h-6.5 rounded-lg flex items-center justify-center transition-all ${
                activeTab === 'orders'
                  ? 'bg-teal-500/15 dark:bg-teal-400/20 text-teal-600 dark:text-teal-400 shadow-2xs'
                  : 'group-hover:bg-slate-100 dark:group-hover:bg-slate-800'
              }`}
            >
              <PackageCheck className={`w-4.5 h-4.5 ${activeTab === 'orders' ? 'stroke-[2.4]' : 'stroke-[2]'}`} />
              {hasActiveOrder && (
                <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-80" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-500 border border-white dark:border-slate-900" />
                </span>
              )}
            </div>
            <span
              className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight leading-none ${
                activeTab === 'orders' ? 'font-black text-teal-600 dark:text-teal-400' : 'font-bold'
              }`}
            >
              ອໍເດີ
            </span>
          </button>

          {/* 4. Cart Button (Elevated Floating Center Pill) */}
          <button
            type="button"
            onClick={onOpenCart}
            className="relative flex flex-col items-center justify-center py-0.5 min-h-[46px] rounded-xl active:scale-90 transition-all cursor-pointer group"
          >
            <div className="w-11 h-11 -mt-3.5 rounded-full bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md shadow-teal-500/35 ring-3 ring-white dark:ring-slate-900 transition-transform group-hover:scale-105">
              <ShoppingCart className="w-5 h-5 stroke-[2.3]" />
            </div>
            {cartCount > 0 && (
              <span className="absolute top-0 right-1.5 sm:right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-500 text-white font-black text-[10px] flex items-center justify-center shadow-sm border border-white dark:border-slate-900 animate-pulse">
                {cartCount}
              </span>
            )}
            <span className="text-[10px] sm:text-[11px] font-black text-teal-600 dark:text-teal-400 mt-0.5 tracking-tight leading-none">
              ກະຕ່າ
            </span>
          </button>

          {/* 5. Contact / WhatsApp Button */}
          <button
            type="button"
            onClick={onOpenContact}
            className={`flex flex-col items-center justify-center py-0.5 min-h-[46px] rounded-xl active:scale-90 transition-all cursor-pointer group ${
              activeTab === 'contact'
                ? 'text-[#25D366]'
                : 'text-slate-500 dark:text-slate-400 hover:text-[#25D366]'
            }`}
          >
            <div
              className={`relative w-9 h-6.5 rounded-lg flex items-center justify-center transition-all ${
                activeTab === 'contact'
                  ? 'bg-[#25D366]/15 text-[#25D366] shadow-2xs'
                  : 'group-hover:bg-[#25D366]/10'
              }`}
            >
              <WhatsAppIcon
                className={`w-4 h-4 transition-colors ${
                  activeTab === 'contact'
                    ? 'fill-[#25D366]'
                    : 'fill-slate-500 dark:fill-slate-400 group-hover:fill-[#25D366]'
                }`}
              />
              <span className="absolute top-0 right-0.5 w-1.5 h-1.5 rounded-full bg-[#25D366] ring-1 ring-white dark:ring-slate-900" />
            </div>
            <span
              className={`text-[10px] sm:text-[11px] mt-0.5 tracking-tight leading-none ${
                activeTab === 'contact'
                  ? 'font-black text-[#25D366]'
                  : 'font-bold group-hover:text-[#25D366]'
              }`}
            >
              ຕິດຕໍ່
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
