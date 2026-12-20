'use client';

import React from 'react';
import Link from 'next/link';
import {
  ShoppingCart,
  ExternalLink,
  Share2,
  Package,
  Plus,
  RefreshCw,
  QrCode,
  Settings,
  ArrowLeft,
  Store,
  Download,
} from 'lucide-react';
import {
  useStorefrontManagerState,
  type StorefrontManagerProps,
} from './storefront-manager/useStorefrontManagerState';
import { StorefrontHomeTab } from './storefront-manager/StorefrontHomeTab';
import { StorefrontProductsTab } from './storefront-manager/StorefrontProductsTab';
import { StorefrontOrdersTab } from './storefront-manager/StorefrontOrdersTab';
import { StorefrontSettingsTab } from './storefront-manager/StorefrontSettingsTab';
import { StorefrontProductModal } from './storefront-manager/StorefrontProductModal';
import { StorefrontUtilityModals } from './storefront-manager/StorefrontUtilityModals';

export default function StorefrontManager(props: StorefrontManagerProps) {
  const viewCtx = useStorefrontManagerState(props);
  const {
    activeTab,
    handleInstallApp,
    handleShare,
    isStandaloneRoute,
    loadAllData,
    loading,
    onBackToMain,
    openAddProductModal,
    orders,
    pendingOrdersCount,
    products,
    setActiveTab,
    setShowQrModal,
    settings,
    shopSlug,
    storeUrl,
  } = viewCtx;

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 dark:bg-[#0b1120] text-slate-800 dark:text-slate-100 overflow-hidden relative">
      {/* ── STORE APP DEDICATED HEADER ── */}
      {/* ── STORE APP DEDICATED HEADER ── */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-white/10 px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 shrink-0 shadow-xs">
        {/* Left: Back to Main PreOrder App + Shop Title */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {isStandaloneRoute ? (
            <Link
              href="/"
              className="h-8.5 sm:h-9 px-2 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center gap-1 sm:gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 border border-slate-200/80 dark:border-white/10"
              title="ກັບໄປແອັບຫຼັກ PreOrder"
            >
              <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
              <span className="hidden sm:inline">ແອັບ PreOrder</span>
            </Link>
          ) : (
            onBackToMain && (
              <button
                type="button"
                onClick={onBackToMain}
                className="h-8.5 sm:h-9 px-2 sm:px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 text-xs font-black flex items-center gap-1 sm:gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 border border-slate-200/80 dark:border-white/10"
                title="ກັບໄປແອັບຫຼັກ PreOrder"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                <span className="hidden sm:inline">ກັບຫຼັງ</span>
              </button>
            )
          )}

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8.5 h-8.5 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm shadow-teal-500/30">
              <Store className="w-4.5 h-4.5 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-xs sm:text-base font-black text-slate-900 dark:text-white truncate">
                  {settings.shopName || 'ຮ້ານ ນໍ້າຝົນ'}
                </h1>
                <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] sm:text-[10px] font-bold border border-emerald-500/20 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="hidden xs:inline">ເປີດຮ້ານ</span>
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium leading-none truncate mt-0.5 hidden xs:block">
                ແອັບຈັດການຮ້ານຄ້າ
              </p>
            </div>
          </div>
        </div>

        {/* Center: Desktop/Tablet Tab Bar */}
        <div className="hidden lg:flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-white/10 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'home'
                ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <span>🏠 ໜ້າຫຼັກ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'products'
                ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>ສິນຄ້າ ({products.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'orders'
                ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>ອໍເດີ ({orders.length})</span>
            {pendingOrdersCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-400 text-slate-950 font-black">
                {pendingOrdersCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'settings'
                ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>ຕັ້ງຄ່າ</span>
          </button>
        </div>

        {/* Right: Quick actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleInstallApp}
            className="hidden sm:flex h-9 px-3 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white text-xs font-black items-center gap-1.5 shadow-sm shadow-emerald-600/30 transition-all active:scale-95 cursor-pointer shrink-0"
            title="ຕິດຕັ້ງແອັບແຍກຕ່າງຫາກລົງໜ້າຈໍມືຖື"
          >
            <Download className="w-4 h-4 stroke-[2.5]" />
            <span>ຕິດຕັ້ງແອັບ</span>
          </button>

          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            className="hidden sm:flex h-9 px-3 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 text-teal-700 dark:text-teal-300 text-xs font-bold items-center gap-1.5 border border-teal-200/80 dark:border-teal-800/80 transition-all active:scale-95 cursor-pointer"
            title="QR Code ໜ້າຮ້ານ"
          >
            <QrCode className="w-4 h-4" />
            <span>QR ຮ້ານ</span>
          </button>

          <a
            href={storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8.5 sm:h-9 px-2.5 sm:px-3 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-black flex items-center gap-1.5 shadow-xs shadow-teal-600/30 transition-all active:scale-95 cursor-pointer"
            title="ເປີດເບິ່ງໜ້າຮ້ານຈິງ"
          >
            <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span className="hidden sm:inline">ເປີດໜ້າຮ້ານ</span>
            <span className="sm:hidden">ໜ້າຮ້ານ</span>
          </a>

          <button
            type="button"
            onClick={handleShare}
            className="hidden sm:flex w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            title="ແບ່ງປັນລິ້ງຮ້ານ"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => loadAllData(shopSlug)}
            className="w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0"
            title="ໂຫຼດຂໍ້ມູນຄືນໃໝ່"
          >
            <RefreshCw className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* ── SCROLLABLE MAIN CONTENT BODY ── */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-6 scrollbar-thin scrollbar-thumb-teal-500/20 hover:scrollbar-thumb-teal-500/40 pb-28 lg:pb-12 max-w-7xl mx-auto w-full space-y-6">

        <StorefrontHomeTab ctx={viewCtx} />
        <StorefrontProductsTab ctx={viewCtx} />
        <StorefrontOrdersTab ctx={viewCtx} />
        <StorefrontSettingsTab ctx={viewCtx} />
      </div>

      {/* ── STORE DEDICATED MOBILE BOTTOM NAVIGATION ── */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 pb-[env(safe-area-inset-bottom)]">
        <div className="absolute inset-x-0 bottom-0 h-[65px] bg-white/95 dark:bg-[#1a222c]/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/5 shadow-[0_-10px_40px_rgba(0,0,0,0.08)] rounded-t-[20px]" />
        
        <div className="relative h-[65px] flex items-center justify-between px-2">
          {/* Left 2: Home & Products */}
          <div className="flex-1 flex justify-around">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="relative flex flex-col items-center justify-center h-full w-[50px] cursor-pointer"
            >
              <div className={`relative transition-all duration-300 ${activeTab === 'home' ? 'scale-110 text-teal-600 dark:text-teal-400 -translate-y-0.5' : 'text-slate-400 dark:text-slate-500'}`}>
                <Store className="w-5 h-5" />
                {activeTab === 'home' && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-teal-500 shadow-sm" />
                )}
              </div>
              <span className={`text-[9px] mt-1 font-bold ${activeTab === 'home' ? 'text-teal-600 dark:text-teal-400 font-black' : 'text-slate-400'}`}>
                ໜ້າຫຼັກ
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className="relative flex flex-col items-center justify-center h-full w-[50px] cursor-pointer"
            >
              <div className={`relative transition-all duration-300 ${activeTab === 'products' ? 'scale-110 text-teal-600 dark:text-teal-400 -translate-y-0.5' : 'text-slate-400 dark:text-slate-500'}`}>
                <Package className="w-5 h-5" />
                {activeTab === 'products' && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-teal-500 shadow-sm" />
                )}
              </div>
              <span className={`text-[9px] mt-1 font-bold ${activeTab === 'products' ? 'text-teal-600 dark:text-teal-400 font-black' : 'text-slate-400'}`}>
                ສິນຄ້າ
              </span>
            </button>
          </div>

          {/* Center Floating Action Button: Add Product */}
          <div className="relative z-10 flex flex-col items-center shrink-0 w-[56px] -mt-[18px]">
            <button
              type="button"
              onClick={openAddProductModal}
              className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-500 text-white flex items-center justify-center shadow-lg shadow-teal-500/40 active:scale-95 transition-all cursor-pointer ring-4 ring-white dark:ring-[#1a222c]"
              title="ເພີ່ມສິນຄ້າໃໝ່"
            >
              <Plus className="w-6 h-6 stroke-[3]" />
            </button>
            <span className="text-[9px] font-black text-teal-600 dark:text-teal-400 mt-0.5">
              ເພີ່ມສິນຄ້າ
            </span>
          </div>

          {/* Right 2: Orders & Settings */}
          <div className="flex-1 flex justify-around">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className="relative flex flex-col items-center justify-center h-full w-[50px] cursor-pointer"
            >
              <div className={`relative transition-all duration-300 ${activeTab === 'orders' ? 'scale-110 text-teal-600 dark:text-teal-400 -translate-y-0.5' : 'text-slate-400 dark:text-slate-500'}`}>
                <ShoppingCart className="w-5 h-5" />
                {pendingOrdersCount > 0 && (
                  <span className="absolute -top-1 -right-2 px-1 min-w-[15px] h-[15px] rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow-xs">
                    {pendingOrdersCount}
                  </span>
                )}
                {activeTab === 'orders' && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-teal-500 shadow-sm" />
                )}
              </div>
              <span className={`text-[9px] mt-1 font-bold ${activeTab === 'orders' ? 'text-teal-600 dark:text-teal-400 font-black' : 'text-slate-400'}`}>
                ອໍເດີ
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="relative flex flex-col items-center justify-center h-full w-[50px] cursor-pointer"
            >
              <div className={`relative transition-all duration-300 ${activeTab === 'settings' ? 'scale-110 text-teal-600 dark:text-teal-400 -translate-y-0.5' : 'text-slate-400 dark:text-slate-500'}`}>
                <Settings className="w-5 h-5" />
                {activeTab === 'settings' && (
                  <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-teal-500 shadow-sm" />
                )}
              </div>
              <span className={`text-[9px] mt-1 font-bold ${activeTab === 'settings' ? 'text-teal-600 dark:text-teal-400 font-black' : 'text-slate-400'}`}>
                ຕັ້ງຄ່າ
              </span>
            </button>
          </div>
        </div>
      </nav>


      <StorefrontProductModal ctx={viewCtx} />
      <StorefrontUtilityModals ctx={viewCtx} />
    </div>
  );
}


