'use client';

import React from 'react';
import {
  ShoppingCart,
  Search,
  PackageCheck,
  Store,
  BadgeCheck,
  PhoneCall,
  Sparkles,
  SlidersHorizontal,
  Heart,
} from 'lucide-react';
import { StorefrontSettings } from '../types';

interface StoreHeaderProps {
  settings: StorefrontSettings;
  cartCount: number;
  favoritesCount?: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onOpenCart: () => void;
  onOpenTracker: () => void;
  onOpenFavorites?: () => void;
}

export default function StoreHeader({
  settings,
  cartCount,
  favoritesCount = 0,
  searchQuery,
  onSearchChange,
  onOpenCart,
  onOpenTracker,
  onOpenFavorites,
}: StoreHeaderProps) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-sm transition-colors">
      {/* Top Announcement Bar */}
      {settings.shopNotice && (
        <div className="bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 text-white text-[11px] sm:text-xs py-1.5 px-3 text-center font-bold tracking-wide flex items-center justify-center gap-1.5 shadow-xs">
          <Sparkles className="w-3 h-3 text-amber-300 shrink-0" />
          <span className="truncate">{settings.shopNotice}</span>
          <span className="hidden md:inline-block opacity-80">|</span>
          <a
            href={`tel:${settings.shopPhone}`}
            className="hidden md:inline-flex items-center gap-1 opacity-90 hover:opacity-100 underline decoration-dotted font-bold"
          >
            <PhoneCall className="w-3 h-3" />
            <span>{settings.shopPhone}</span>
          </a>
        </div>
      )}

      {/* Main Navbar */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-2 sm:gap-4">
          {/* Logo & Store Info */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 mr-1">
            <div className="relative w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-tr from-teal-500 via-emerald-500 to-teal-600 flex items-center justify-center text-white font-bold shadow-md shadow-teal-500/25 shrink-0 ring-2 ring-teal-400/20 overflow-hidden">
              {settings.shopLogo ? (
                <img
                  src={settings.shopLogo}
                  alt={settings.shopName || 'Shop Logo'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Store className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 stroke-[2.2]" />
              )}
              <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 z-10">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 border border-white dark:border-slate-900"></span>
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm sm:text-lg font-black text-slate-900 dark:text-white leading-tight truncate">
                  {settings.shopName}
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/50">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>ເປີດໃຫ້ບໍລິການ</span>
                </span>
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-1.5 py-0.5 rounded-md border border-teal-200/80 dark:border-teal-800/60">
                  <BadgeCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                  <span className="truncate">ໜ້າຮ້ານອອນລາຍ</span>
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Search Bar */}
          <div className="hidden md:flex flex-1 max-w-md mx-6">
            <div className="relative w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600 dark:text-teal-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="ຄົ້ນຫາຊື່ສິນຄ້າ, ໝວດໝູ່, ລາຄາ..."
                className="w-full h-10 pl-10 pr-9 text-xs sm:text-sm rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/80 focus:border-teal-500 dark:focus:border-teal-400 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 outline-none transition-all shadow-inner font-semibold"
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-[10px] text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Action Buttons: Sleek, Modern, Touch-Friendly */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">

            {/* Track Orders Button (Desktop Only - Mobile uses bottom nav) */}
            <button
              type="button"
              onClick={onOpenTracker}
              className="hidden md:flex h-10 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-slate-800 dark:text-slate-100 border border-slate-200/90 dark:border-slate-700 text-xs sm:text-sm font-black items-center gap-1.5 shadow-xs active:scale-95 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all cursor-pointer"
            >
              <PackageCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 stroke-[2.2]" />
              <span className="font-black text-xs sm:text-sm">ອໍເດີ</span>
            </button>

            {/* Favorites Button (Sleek, Rose Accent, Mobile & Desktop Friendly) */}
            {onOpenFavorites && (
              <button
                type="button"
                onClick={onOpenFavorites}
                className="relative h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200/90 dark:border-rose-800/80 text-xs sm:text-sm font-black flex items-center gap-1.5 shadow-2xs active:scale-95 hover:bg-rose-100/90 dark:hover:bg-rose-900/60 transition-all cursor-pointer ring-1 ring-rose-400/20"
                title="ສິນຄ້າທີ່ຖືກໃຈ"
              >
                <Heart className={`w-4 h-4 stroke-[2.4] ${favoritesCount > 0 ? 'text-rose-500 fill-rose-500' : 'text-rose-500'}`} />
                <span className="font-black text-xs sm:text-sm">ຖືກໃຈ</span>
                {favoritesCount > 0 ? (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black leading-none text-white bg-gradient-to-r from-rose-500 to-pink-500 flex items-center justify-center shadow-xs">
                    {favoritesCount > 99 ? '99+' : favoritesCount}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold opacity-75 bg-rose-200/60 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 px-1.5 py-0.5 rounded-full">
                    0
                  </span>
                )}
              </button>
            )}

            {/* Shopping Cart Button */}
            <button
              type="button"
              onClick={onOpenCart}
              className="relative h-9 sm:h-10 px-3 sm:px-4 rounded-xl bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 hover:from-teal-600 hover:to-emerald-700 active:scale-95 text-white font-black text-xs sm:text-sm shadow-md shadow-teal-500/25 flex items-center gap-1.5 transition-all cursor-pointer ring-2 ring-teal-400/20"
            >
              <ShoppingCart className="w-4 h-4 stroke-[2.4] shrink-0" />
              <span className="font-black text-xs sm:text-sm">ກະຕ່າ</span>
              {cartCount > 0 ? (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black leading-none text-slate-950 bg-amber-300 flex items-center justify-center shadow-xs">
                  {cartCount}
                </span>
              ) : (
                <span className="text-[10px] font-bold opacity-80 bg-white/20 px-1.5 py-0.5 rounded-full">
                  0
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Search Bar Row (Clean, Well-Proportioned) */}
        <div className="pb-2.5 md:hidden">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-600 dark:text-teal-400 stroke-[2.4] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="ຄົ້ນຫາຊື່ສິນຄ້າ, ໝວດໝູ່, ລາຄາ..."
              className="w-full h-10 pl-9 pr-9 text-xs rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-teal-500 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-teal-500/15 font-bold shadow-xs transition-all"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center text-[10px] font-bold transition-all cursor-pointer"
              >
                ✕
              </button>
            ) : (
              <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 dark:text-slate-600 pointer-events-none">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
