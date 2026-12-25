'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle, XCircle, PlusCircle, Users, Loader2 } from 'lucide-react';
import { useOrderSettingsState, type OrderSettingsProps } from './order-settings/useOrderSettingsState';

const OrderStaff = dynamic(() => import('@/app/components/OrderStaff'), { ssr: false });
import { SettingsHubView } from './order-settings/SettingsHubView';
import { SettingsAccountProfileTab } from './order-settings/SettingsAccountProfileTab';
import { SettingsNewShopTab } from './order-settings/SettingsNewShopTab';
import { SettingsShopsListTab } from './order-settings/SettingsShopsListTab';
import { SettingsShopProfileTab } from './order-settings/SettingsShopProfileTab';
import { SettingsPackagesTab } from './order-settings/SettingsPackagesTab';
import { SettingsContactLinkTab } from './order-settings/SettingsContactLinkTab';
import { SettingsNotificationsTab } from './order-settings/SettingsNotificationsTab';
import { SettingsGeneralTab } from './order-settings/SettingsGeneralTab';
import { SettingsSecurityTab } from './order-settings/SettingsSecurityTab';

export default function OrderSettings(props: OrderSettingsProps = {}) {
  const ctx = useOrderSettingsState(props);
  const {
    fetching,
    activeTab,
    allShops,
    currentUser,
    isPrimaryAdmin,
    isStaffSession,
    message,
    navigateSettingsTab,
    onBackHome,
    onEditOrder,
    selectedShop,
    closeShopDetail,
    subPageTitles,
  } = ctx;

  if (fetching) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-slate-400">
        <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
        <p className="text-sm font-semibold">ກຳລັງໂຫຼດການຕັ້ງຄ່າລະບົບ...</p>
      </div>
    );
  }

  return (
    <div className="min-h-full pb-12">
      {/* ── Floating Toast Notification ── */}
      {message.text && (
        <div className="fixed bottom-24 sm:bottom-8 right-4 left-4 sm:left-auto sm:w-96 z-50 animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div
            className={`p-4 rounded-2xl text-sm font-bold border shadow-xl backdrop-blur-xl flex items-center gap-3 ${
              message.type === 'success'
                ? 'bg-emerald-600/95 text-white border-emerald-400/30 shadow-emerald-500/20'
                : 'bg-rose-600/95 text-white border-rose-400/30 shadow-rose-500/20'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 shrink-0" />
            )}
            <span className="flex-1 leading-snug">{message.text}</span>
          </div>
        </div>
      )}

      {/* ── Soft Light Green Top App Bar (ຂໍ້ມູນຜູ້ນຳໃຊ້) ── */}
      <div className="sticky top-0 z-30 bg-gradient-to-r from-[#C8F4E6] via-[#D6F8EE] to-[#C8F4E6] dark:from-[#0f2d2a] dark:via-[#133834] dark:to-[#0f2d2a] text-teal-950 dark:text-teal-50 border-b border-teal-300/60 dark:border-teal-500/25 shadow-xs">
        <div className="max-w-2xl mx-auto h-14 px-3.5 sm:px-5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'shops' && selectedShop) {
                closeShopDetail();
              } else if (activeTab === 'hub') {
                if (onBackHome) onBackHome();
              } else {
                navigateSettingsTab('hub');
              }
            }}
            className="w-9 h-9 -ml-1 rounded-full hover:bg-teal-900/10 dark:hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
            title={
              activeTab === 'shops' && selectedShop
                ? 'ກັບໄປລາຍຊື່ຮ້ານຄ້າ'
                : activeTab === 'hub'
                  ? 'ກັບໜ້າຫຼັກ'
                  : 'ກັບຄືນ'
            }
          >
            <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5 text-teal-900 dark:text-teal-100">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </button>

          <h1 className="text-[16px] sm:text-[17px] font-bold tracking-tight text-teal-950 dark:text-teal-50 truncate px-2">
            {activeTab === 'shops' && selectedShop
              ? selectedShop.shopName
              : subPageTitles[activeTab] || 'ຂໍ້ມູນຜູ້ນຳໃຊ້'}
          </h1>

          {activeTab === 'hub' && !isStaffSession ? (
            <button
              type="button"
              onClick={() => navigateSettingsTab('profile')}
              className="w-9 h-9 -mr-1 rounded-full hover:bg-teal-900/10 dark:hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
              title="ແກ້ໄຂຂໍ້ມູນບັນຊີ & ໂປຣໄຟລ໌"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 text-teal-900 dark:text-teal-100">
                <path d="M21.731 2.269a2.625 2.625 0 00-3.712 0l-1.157 1.157 3.712 3.712 1.157-1.157a2.625 2.625 0 000-3.712zM19.513 8.199l-3.712-3.712-12.15 12.15a5.25 5.25 0 00-1.32 2.214l-.8 2.685a.75.75 0 00.933.933l2.685-.8a5.25 5.25 0 002.214-1.32L19.513 8.2z" />
              </svg>
            </button>
          ) : (
            <div className="w-9 h-9" />
          )}
        </div>
      </div>

      <SettingsHubView ctx={ctx} />
      {/* ── Staff Management Dedicated Sub-Page (Full-Featured Embedded Mode) ── */}
      {activeTab === 'staff' && !isStaffSession && (
        <OrderStaff currentUser={currentUser} embedded onEditOrder={onEditOrder} />
      )}

      {/* ── Sub-Pages Container (Shown when navigating into any specific setting row) ── */}
      {activeTab !== 'hub' && activeTab !== 'staff' && (
        <div className="max-w-3xl mx-auto px-3.5 sm:px-6 pt-5 pb-10 space-y-5">
      {/* ── Sub-Navigation Pill Switcher for Admin Shops (hidden when inside a shop's single-page settings) ── */}
      {isPrimaryAdmin && (activeTab === 'shops' || activeTab === 'new_shop') && !(activeTab === 'shops' && selectedShop) && (
        <div className="p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 shadow-xs">
          <button
            type="button"
            onClick={() => navigateSettingsTab('shops')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'shops'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>ລາຍຊື່ບັນຊີຮ້ານຄ້າ</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === 'shops'
                  ? 'bg-teal-500 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {allShops.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateSettingsTab('new_shop')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeTab === 'new_shop'
                ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-400 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            <span>ສ້າງຮ້ານຄ້າໃໝ່</span>
            <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-teal-500/15 text-teal-600 dark:text-teal-400 border border-teal-500/30">
              ADMIN
            </span>
          </button>
        </div>
      )}
      <SettingsAccountProfileTab ctx={ctx} />
      <SettingsNewShopTab ctx={ctx} />
      <SettingsShopsListTab ctx={ctx} />
      <SettingsShopProfileTab ctx={ctx} />
      <SettingsPackagesTab ctx={ctx} />
      <SettingsContactLinkTab ctx={ctx} />
      <SettingsNotificationsTab ctx={ctx} />
      <SettingsGeneralTab ctx={ctx} />
      <SettingsSecurityTab ctx={ctx} />
        </div>
      )}
    </div>
  );
}
