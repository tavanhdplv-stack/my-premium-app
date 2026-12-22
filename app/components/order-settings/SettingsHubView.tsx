'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Phone,
  Loader2,
  Copy,
  Check,
  Lock,
  PlusCircle,
  Users,
  Crown,
  UserCog,
  CloudUpload,
  LayoutGrid,
  BarChart3,
  Database,
} from 'lucide-react';
import { STAFF_ROLE_META } from '@/app/lib/staffUtils';
import { logoutAdmin, returnToPrimaryAdmin } from '@/app/components/PhoneAuth';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { getWhatsAppUrl } from '@/app/lib/phoneUtils';
import type { OrderSettingsCtx } from './useOrderSettingsState';

const LegacyImageRescueModal = dynamic(
  () => import('./LegacyImageRescueModal').then((m) => m.LegacyImageRescueModal),
  { ssr: false }
);
const LaoBranchesManagerModal = dynamic(
  () => import('./LaoBranchesManagerModal').then((m) => m.LaoBranchesManagerModal),
  { ssr: false }
);
const StorageUsage = dynamic(() => import('../StorageUsage'), { ssr: false });

export function SettingsHubView({ ctx }: { ctx: OrderSettingsCtx }) {
  const [showLegacyRescueModal, setShowLegacyRescueModal] = useState(false);
  const [showBranchesManagerModal, setShowBranchesManagerModal] = useState(false);
  const {
    currentUser,
    activeTab,
    staffCount,
    uploadingAvatar,
    copiedIdPhone,
    shopName,
    shopLogo,
    transportPhones,
    shopSlug,
    allShops,
    isSuperAdminOrigin,
    isStaffSession,
    avatarInputRef,
    isPrimaryAdmin,
    showOtherServices,
    togglingOtherServices,
    handleToggleOtherServices,
    showHomeFinance,
    togglingHomeFinance,
    handleToggleHomeFinance,
    navigateSettingsTab,
    handleCopyDisplayId,
    handleQuickAvatarUpload,
    displayId,
    ChevronRightIcon,
  } = ctx;

  return (
    <>
      {activeTab === 'hub' && (
        <div className="max-w-xl mx-auto px-3.5 sm:px-5 pt-6 pb-8 space-y-3.5">
          {/* Avatar + Camera Upload Badge + ID + Shop Name */}
          <div className="flex flex-col items-center text-center pb-2">
            <div className="relative">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-200/80 dark:bg-slate-800 border-[4px] border-white dark:border-slate-800 shadow-[0_4px_18px_rgba(15,23,42,0.1)] overflow-hidden flex items-center justify-center">
                {shopLogo ? (
                  <img src={shopLogo} alt={shopName} className="w-full h-full object-cover" />
                ) : (
                  <svg viewBox="0 0 80 80" fill="none" className="w-20 h-20 mt-3 text-slate-400/80 dark:text-slate-500">
                    <circle cx="40" cy="27" r="14" fill="currentColor" />
                    <path d="M14 74c0-14.36 11.64-26 26-26s26 11.64 26 26" fill="currentColor" />
                  </svg>
                )}
                {uploadingAvatar && (
                  <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin text-white" />
                  </div>
                )}
              </div>

              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleQuickAvatarUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => avatarInputRef.current?.click()}
                className="absolute bottom-0.5 right-0.5 w-7 h-7 rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 hover:brightness-105 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-900 cursor-pointer active:scale-90 transition-transform"
                title="ປ່ຽນຮູບໂປຣໄຟລ໌"
              >
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                  <path d="M12 9a3.75 3.75 0 100 7.5A3.75 3.75 0 0012 9z" />
                  <path fillRule="evenodd" d="M9.344 3.071a49.52 49.52 0 015.312 0c.967.052 1.83.585 2.332 1.39l.821 1.317c.24.383.645.643 1.11.71.386.054.77.113 1.152.177 1.432.239 2.429 1.493 2.429 2.909V18a3 3 0 01-3 3h-15a3 3 0 01-3-3V9.574c0-1.416.997-2.67 2.429-2.909.382-.064.766-.123 1.151-.178a1.56 1.56 0 001.11-.71l.822-1.315a2.942 2.942 0 012.332-1.39zM6.75 12.75a5.25 5.25 0 1110.5 0 5.25 5.25 0 01-10.5 0zm12-1.5a.75.75 0 100-1.5.75.75 0 000 1.5z" clipRule="evenodd" />
                </svg>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCopyDisplayId}
              className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full hover:bg-slate-200/75 dark:hover:bg-white/10 active:scale-95 transition-all cursor-pointer group"
              title="ແຕະເພື່ອຄັດລອກເບີໂທ"
            >
              <span className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight font-mono">
                ID: {displayId}
              </span>
              {copiedIdPhone ? (
                <Check className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200 shrink-0" />
              )}
            </button>
            <p className="mt-0.5 text-[14px] sm:text-[15px] font-medium text-slate-700 dark:text-slate-300">
              {shopName || 'PreOrder'}
            </p>
            {isStaffSession && (
              <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 dark:bg-teal-500/20 border border-teal-200 dark:border-teal-500/30 text-teal-700 dark:text-teal-300 text-xs font-extrabold">
                <UserCog className="w-3.5 h-3.5" />
                <span>
                  ພະນັກງານ: {currentUser?.staffName} ·{' '}
                  {STAFF_ROLE_META[currentUser?.staffRole || 'sales'].shortLabel}
                </span>
              </div>
            )}
          </div>

          {/* Card 1: Verified Status Row (Owner Only) */}
          {!isStaffSession && (
          <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] overflow-hidden">
            <button
              type="button"
              onClick={() => navigateSettingsTab('shop')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-emerald-500 shrink-0">
                  <path d="M14 3L5 6.8v6.7c0 5.95 3.84 11.48 9 12.9 5.16-1.42 9-6.95 9-12.9V6.8L14 3Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
                  <path d="M10.2 14.2l2.6 2.6 5.2-5.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                  ຢືນຢັນຕົວຕົນສຳເລັດ
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono font-bold text-slate-400">@{shopSlug || 'namfon'}</span>
                <ChevronRightIcon />
              </div>
            </button>
          </div>
          )}

          {/* Storage & Database Quota Card (moved from top header into Settings) */}
          <StorageUsage variant="settings" />

          {/* Card 2: Staff Management + Payment & QR / Storefront Rows (Owner Only) */}
          {!isStaffSession && (
          <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden">
            {/* Staff Management Featured Row */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('staff')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-teal-50/50 dark:hover:bg-teal-500/10 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
                  <UserCog className="w-4 h-4" />
                </div>
                <div className="min-w-0 text-left">
                  <span className="text-[14px] sm:text-[15px] font-bold text-slate-900 dark:text-white truncate block">
                    ຈັດການພະນັກງານ & ສິດ
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-400 truncate block">
                    ບັນຊີລ໋ອກອິນ • ເຊື່ອງຕົ້ນທຶນ • ຜົນງານ • ເງິນເດືອນ
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[11px] font-extrabold tabular-nums">
                  {staffCount} ຄົນ
                </span>
                <ChevronRightIcon />
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigateSettingsTab('shop')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 shrink-0">
                  <path d="M10.5 6.5h7l-1.3 3.2h-4.4L10.5 6.5Z" fill="#F59E0B" />
                  <path d="M7 18.5c0-5 3.1-8.8 7-8.8s7 3.8 7 8.8c0 3.2-2.2 5.2-7 5.2s-7-2-7-5.2Z" fill="#FBBF24" />
                  <text x="14" y="19.5" textAnchor="middle" fill="white" fontSize="9.5" fontWeight="900" fontFamily="sans-serif">₭</text>
                </svg>
                <span className="text-[14px] sm:text-[15px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                  ບັນຊີຮັບເງິນ QR & ໜ້າຮ້ານ
                </span>
              </div>
              <ChevronRightIcon />
            </button>
          </div>
          )}

          {/* Card 3: Main Grouped Settings List */}
          <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden">
            {!isStaffSession && (
            <>
            {/* Row 1: Notification Templates */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('notifications')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-[#65A30D] dark:text-lime-400 shrink-0">
                  <rect x="4" y="7.5" width="20" height="13" rx="2.5" stroke="currentColor" strokeWidth="2.1" />
                  <path d="M14 11.5v5M9.5 7.5v13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="2 2.5" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ຕັ້ງຄ່າຂໍ້ຄວາມແຈ້ງເຕືອນ
                </span>
              </div>
              <ChevronRightIcon />
            </button>

            {/* Row 2: View / Edit Profile */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('shop')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-[#EC4899] dark:text-pink-400 shrink-0">
                  <circle cx="12" cy="9.5" r="4" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M5 21.5c0-3.6 3.1-6.5 7-6.5 1.5 0 2.9.4 4 1.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <path d="M19.8 14.5l2.7 2.7-5.2 5.2-3 .4.4-3 5.1-5.3Z" fill="currentColor" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ເບິ່ງຂໍ້ມູນໂປຣໄຟລ໌
                </span>
              </div>
              <ChevronRightIcon />
            </button>

            {/* Row 3: Change PIN */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('pin')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-[#1D6FA5] dark:text-sky-400 shrink-0">
                  <path d="M6.2 14a7.8 7.8 0 1 1 2.1 5.3" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
                  <path d="M5.5 19.5v-3.8h3.8" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                  <rect x="11" y="13" width="6" height="5" rx="1.2" fill="currentColor" />
                  <path d="M12.2 13v-1.5a1.8 1.8 0 0 1 3.6 0V13" stroke="currentColor" strokeWidth="1.7" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ປ່ຽນລະຫັດຜ່ານ
                </span>
              </div>
              <ChevronRightIcon />
            </button>

            {/* Row 4: Change Phone */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('phone')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-slate-800 dark:text-slate-200 shrink-0">
                  <path d="M7.5 6.5h3.2l1.3 3.6-2 1.5a11.5 11.5 0 0 0 5.4 5.4l1.5-2 3.6 1.3v3.2c0 1-.8 1.8-1.8 1.8C11.4 21.3 6.2 16.1 6.2 9.3c0-1 .6-2.8 1.3-2.8Z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                  <path d="M15 8.5h5.5M18.2 6l2.5 2.5-2.5 2.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ປ່ຽນເບີໂທ
                </span>
              </div>
              <ChevronRightIcon />
            </button>

            {/* Row 4.5: Transport Company Registered Phones */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('transport_phones')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-indigo-600 dark:text-indigo-400 shrink-0">
                  <rect x="3.5" y="7" width="13.5" height="11" rx="2" stroke="currentColor" strokeWidth="2" />
                  <path d="M17 10.5h4.2l2.8 3.2V18h-7v-7.5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                  <circle cx="8.5" cy="19.5" r="2.2" fill="currentColor" />
                  <circle cx="20" cy="19.5" r="2.2" fill="currentColor" />
                </svg>
                <div className="min-w-0 text-left">
                  <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate block">
                    ເບີໂທບໍລິສັດຂົນສົ່ງ
                  </span>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate block">
                    ອານຸສິດ • ຮຸ່ງອາລຸນ (ໃຊ້ຕອນປຣິ້ນ/ຄັດລອກບິນ)
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(transportPhones.anousith || transportPhones.hal) && (
                  <span className="px-2 py-0.5 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 text-[11px] font-bold">
                    {[transportPhones.anousith, transportPhones.hal].filter(Boolean).length}/2
                  </span>
                )}
                <ChevronRightIcon />
              </div>
            </button>
            </>
            )}

            {/* Row 5: Shipping Terms & Display */}
            <button
              type="button"
              onClick={() => navigateSettingsTab('general')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-[#C4121A] dark:text-rose-400 shrink-0">
                  <circle cx="14" cy="14" r="9.5" stroke="currentColor" strokeWidth="2.1" />
                  <path d="M14 9.5v5.5" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
                  <circle cx="14" cy="18.3" r="1.25" fill="currentColor" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  {isStaffSession ? 'ຂະໜາດການສະແດງຜົນ' : 'ເງື່ອນໄຂຂົນສົ່ງ & ການສະແດງຜົນ'}
                </span>
              </div>
              <ChevronRightIcon />
            </button>

            {!isStaffSession && (
            <>
            {/* Row 5.5: Per-Shop Toggle for "ບໍລິການອື່ນໆ" on Home Screen */}
            <button
              type="button"
              role="switch"
              aria-checked={showOtherServices}
              disabled={togglingOtherServices}
              onClick={() => void handleToggleOtherServices()}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer disabled:opacity-70"
            >
              <div className="flex items-center gap-3.5 min-w-0 text-left">
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  showOtherServices
                    ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
                    : 'bg-slate-200/80 dark:bg-slate-700/70 text-slate-400 dark:text-slate-500'
                }`}>
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                      ສະແດງແຖບ &ldquo;ບໍລິການອື່ນໆ&rdquo;
                    </span>
                    <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                      showOtherServices
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                    }`}>
                      {showOtherServices ? 'ເປີດ' : 'ປິດ'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate block mt-0.5">
                    ສະເພາະບັນຊີ @{shopSlug} • ປິດເພື່ອໃຫ້ໜ້າຫຼັກໂລ່ງຂຶ້ນ
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {togglingOtherServices && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-500" />
                )}
                <span
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                    showOtherServices
                      ? 'bg-emerald-500 shadow-inner shadow-emerald-600/30'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      showOtherServices ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </div>
            </button>

            {/* Row 5.6: Per-Shop Toggle for Home Financial Dashboard (always visible in Dashboard tab) */}
            <button
              type="button"
              role="switch"
              aria-checked={showHomeFinance}
              disabled={togglingHomeFinance}
              onClick={() => void handleToggleHomeFinance()}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer disabled:opacity-70"
            >
              <div className="flex items-center gap-3.5 min-w-0 text-left">
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  showHomeFinance
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-slate-200/80 dark:bg-slate-700/70 text-slate-400 dark:text-slate-500'
                }`}>
                  <BarChart3 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                      ສະແດງສະຫຼຸບການເງິນໜ້າຫຼັກ
                    </span>
                    <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                      showHomeFinance
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                    }`}>
                      {showHomeFinance ? 'ເປີດ' : 'ປິດ'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate block mt-0.5">
                    ສະເພາະບັນຊີ @{shopSlug} • ປິດແລ້ວເບິ່ງໄດ້ໃນໜ້າລາຍງານ
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {togglingHomeFinance && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-500" />
                )}
                <span
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                    showHomeFinance
                      ? 'bg-emerald-500 shadow-inner shadow-emerald-600/30'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                      showHomeFinance ? 'translate-x-5.5' : 'translate-x-0.5'
                    }`}
                  />
                </span>
              </div>
            </button>
            </>
            )}

            {!isStaffSession && (
            /* Row 6: Backup & Guide */
            <button
              type="button"
              onClick={() => navigateSettingsTab('backup')}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-slate-900 dark:text-slate-100 shrink-0">
                  <circle cx="14" cy="7.2" r="3" fill="currentColor" />
                  <path d="M5.5 12.5L13 15v9.5l-7.5-2.5v-9.5ZM22.5 12.5L15 15v9.5l7.5-2.5v-9.5Z" fill="currentColor" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ສຳຮອງຂໍ້ມູນ & ຄູ່ມື
                </span>
              </div>
              <ChevronRightIcon />
            </button>
            )}
          </div>

          {/* Card 4: Primary Admin Multi-Shop Management & Legacy Image Rescue (Strictly Admin Only) */}
          {(isPrimaryAdmin || isSuperAdminOrigin) && !isStaffSession && (
            <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden">
              {isPrimaryAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => navigateSettingsTab('shops')}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <Users className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0 ml-0.5" />
                      <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                        ຈັດການບັນຊີຮ້ານຄ້າທັງໝົດ
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[11px] font-extrabold">
                        {allShops.length} ຮ້ານ
                      </span>
                      <ChevronRightIcon />
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateSettingsTab('new_shop')}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <PlusCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 ml-0.5" />
                      <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                        ເພີ່ມຮ້ານຄ້າໃໝ່
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                        ADMIN
                      </span>
                      <ChevronRightIcon />
                    </div>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowBranchesManagerModal(true)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-violet-50/60 dark:hover:bg-violet-500/10 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0 text-left">
                  <Database className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 ml-0.5" />
                  <div className="min-w-0">
                    <div className="text-[14px] sm:text-[15px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      ຈັດການຖານຂໍ້ມູນສາຂາຂົນສົ່ງລາວ
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      ເບິ່ງ, ເພີ່ມ, ແກ້ໄຂ ຫຼື ລຶບສາຂາທີ່ລະບົບຮຽນຮູ້ໄວ້
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 text-[10px] font-black">
                    ADMIN
                  </span>
                  <ChevronRightIcon />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setShowLegacyRescueModal(true)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-amber-50/60 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0 text-left">
                  <CloudUpload className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 ml-0.5" />
                  <div className="min-w-0">
                    <div className="text-[14px] sm:text-[15px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                      ກູ້ຄືນຮູບເກົ່າຂຶ້ນ Cloudflare R2
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      ຍ້າຍຮູບຈາກແຄຊເກົ່າໃຫ້ພະນັກງານເບິ່ງເຫັນ
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black">
                    ADMIN
                  </span>
                  <ChevronRightIcon />
                </div>
              </button>
            </div>
          )}

          {/* Card 5: Lock Account / Switch Back to Admin */}
          <div className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] divide-y divide-slate-100 dark:divide-white/[0.07] overflow-hidden">
            {isSuperAdminOrigin && shopSlug !== 'namfon' && (
              <button
                type="button"
                onClick={returnToPrimaryAdmin}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-amber-50/60 dark:hover:bg-amber-500/10 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Crown className="w-5 h-5 text-amber-500 shrink-0 ml-0.5" />
                  <span className="text-[14px] sm:text-[15px] font-bold text-amber-600 dark:text-amber-400 truncate">
                    ກັບຄືນບັນຊີແອັດມິນຫຼັກ
                  </span>
                </div>
                <ChevronRightIcon />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (confirm('ຕ້ອງການລ໋ອກໜ້າຈໍບັນຊີນີ້ ແລະ ກັບໄປໜ້າໃສ່ລະຫັດ PIN ບໍ່?')) {
                  logoutAdmin();
                }
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <svg viewBox="0 0 28 28" fill="none" className="w-6 h-6 text-slate-600 dark:text-slate-300 shrink-0">
                  <circle cx="11.5" cy="9.5" r="3.8" fill="currentColor" />
                  <path d="M5 20.5c0-3.3 2.9-6 6.5-6 1.2 0 2.3.3 3.3.8" fill="currentColor" />
                  <rect x="16" y="15.5" width="7" height="5.8" rx="1.4" fill="#94A3B8" />
                  <path d="M17.5 15.5V14a2 2 0 0 1 4 0v1.5" stroke="#94A3B8" strokeWidth="1.7" />
                </svg>
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ລ໋ອກບັນຊີນີ້
                </span>
              </div>
              <ChevronRightIcon />
            </button>
          </div>

          {/* Sub-Shop WhatsApp Help Strip */}
          {!isPrimaryAdmin && (
            <a
              href={getWhatsAppUrl('2055796816', `ສະບາຍດີ Admin ຂ້ອຍຕິດຕໍ່ມາຈາກຮ້ານ "${shopName}" (@${shopSlug}) ຕ້ອງການສອບຖາມກ່ຽວກັບລະບົບ PreOrder`)}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white dark:bg-[#152038] rounded-2xl border border-slate-100 dark:border-white/10 px-4 py-3.5 flex items-center justify-between gap-3 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.05)] hover:bg-emerald-50/40 dark:hover:bg-emerald-500/10 transition-colors"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <WhatsAppIcon className="w-5 h-5 fill-emerald-500 text-emerald-500 shrink-0 ml-0.5" />
                <span className="text-[14px] sm:text-[15px] font-medium text-slate-800 dark:text-slate-100 truncate">
                  ຕິດຕໍ່ Admin ຜູ້ດູແລລະບົບ
                </span>
              </div>
              <ChevronRightIcon />
            </a>
          )}

          {/* Full-Width Grey Pill Logout Button (Exact Reference Style) */}
          <div className="pt-3">
            <button
              type="button"
              onClick={() => {
                if (confirm('ທ່ານຕ້ອງການອອກຈາກລະບົບບໍ່?')) {
                  logoutAdmin();
                }
              }}
              className="w-full h-12 rounded-xl bg-slate-300/75 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-[#D91B24] dark:text-rose-400 font-bold text-[14.5px] flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
            >
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={2.2} stroke="currentColor" className="w-4 h-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
              <span>ອອກຈາກລະບົບ</span>
            </button>
          </div>

          {/* Version Footer */}
          <p className="text-center text-xs font-medium text-slate-400 dark:text-slate-500 pt-2">
            Version 2.5.0
          </p>
        </div>
      )}

      {(isPrimaryAdmin || isSuperAdminOrigin) && !isStaffSession && showLegacyRescueModal && (
        <LegacyImageRescueModal
          isOpen={showLegacyRescueModal}
          onClose={() => setShowLegacyRescueModal(false)}
        />
      )}

      {(isPrimaryAdmin || isSuperAdminOrigin) && !isStaffSession && showBranchesManagerModal && (
        <LaoBranchesManagerModal
          isOpen={showBranchesManagerModal}
          onClose={() => setShowBranchesManagerModal(false)}
        />
      )}
    </>
  );
}
