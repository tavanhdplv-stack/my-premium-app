'use client';

import React, { useEffect, useState } from 'react';
import {
  Phone,
  Loader2,
  Save,
  Copy,
  Check,
  MessageSquare,
  Globe,
  Trash2,
  ArrowRightLeft,
  HardDrive,
  Crown,
  ExternalLink,
  ShieldCheck,
  Store,
  User,
  Mail,
  Calendar,
  Package,
  LayoutDashboard,
} from 'lucide-react';
import { returnToPrimaryAdmin } from '@/app/components/PhoneAuth';
import { adminUpdateShopQuota } from '@/app/lib/authUtils';
import { getWhatsAppUrl, formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { catalogUrl } from '@/app/lib/stockShare';
import { getShopStorefrontUrl } from '@/app/lib/orderLinkUtils';
import {
  ORDER_PLAN_PRESETS,
  estimateStorageFromOrderLimit,
  computePlanExpiryStatus,
  computeRenewedExpiryIso,
  dateInputToVientianeExpiryIso,
} from '@/app/lib/monthlyPlanUtils';
import { ShopMonthlyUsageCard } from './ShopMonthlyUsageCard';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { inputCls } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';
import type { UserAccount } from '@/app/lib/authUtils';

function copyTextSafe(text: string, onDone: () => void) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(onDone).catch(() => {
      fallbackCopy(text, onDone);
    });
  } else {
    fallbackCopy(text, onDone);
  }
}

function fallbackCopy(text: string, onDone: () => void) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    onDone();
  } catch {}
}

function formatCreatedDate(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

export function ShopDetailView({
  acc,
  ctx,
}: {
  acc: UserAccount;
  ctx: OrderSettingsCtx;
}) {
  const {
    shopSlug,
    togglingStorefrontPhone,
    togglingChatPhone,
    togglingStockCatalogPhone,
    editMonthlyOrderLimit,
    setEditMonthlyOrderLimit,
    editMonthlyPriceLak,
    setEditMonthlyPriceLak,
    savingQuota,
    showToast,
    handleSaveShopQuotaSubmit,
    handleDeleteShop,
    handleToggleShopChat,
    handleToggleShopStockCatalog,
    handleToggleShopStorefront,
    handleSwitchIntoShop,
    fetchAllShops,
    adminAppUrl,
  } = ctx;

  const [copiedKey, setCopiedKey] = useState<'phone' | 'email' | 'credentials' | 'admin' | 'storefront' | 'stock' | null>(null);
  const [renewingPlan, setRenewingPlan] = useState(false);
  const expiryInfo = computePlanExpiryStatus(acc.planExpiresAt);
  const [customExpiryDate, setCustomExpiryDate] = useState<string>(expiryInfo.expiresDateInput);

  useEffect(() => {
    setCustomExpiryDate(computePlanExpiryStatus(acc.planExpiresAt).expiresDateInput);
  }, [acc.planExpiresAt, acc.phone]);

  const handleUpdatePlanExpiry = async (nextIso: string | null, successMsg: string) => {
    setRenewingPlan(true);
    try {
      const orderLimit = Math.max(0, Math.round(Number(acc.monthlyOrderLimit) || 0));
      const monthlyPrice = Math.max(0, Number(acc.monthlyPriceLak) || 0);
      const storage = estimateStorageFromOrderLimit(orderLimit);
      const res = await adminUpdateShopQuota({
        targetPhoneRaw: acc.phone,
        dbLimitMb: storage.dbLimitMb,
        imgLimitMb: storage.imgLimitMb,
        excessFeeLak: monthlyPrice,
        monthlyOrderLimit: orderLimit,
        monthlyPriceLak: monthlyPrice,
        planExpiresAt: nextIso,
      });
      if (res.success) {
        const nextInfo = computePlanExpiryStatus(nextIso);
        setCustomExpiryDate(nextInfo.expiresDateInput);
        showToast('success', successMsg);
        await fetchAllShops();
      } else {
        showToast('error', res.message || 'ອັບເດດວັນໝົດອາຍຸບໍ່ສຳເລັດ');
      }
    } finally {
      setRenewingPlan(false);
    }
  };

  const isPrimary = acc.shopSlug === 'namfon' || acc.phone === '2055796816';
  const isCurrentActive = acc.shopSlug === shopSlug;
  const hasStorefront = isPrimary || acc.allowStorefront === true;
  const hasChat = isPrimary || acc.allowChatRoom === true;
  const hasStockCatalog = isPrimary || acc.allowStockCatalog === true;
  const isTogglingSf = togglingStorefrontPhone === acc.phone;
  const isTogglingChat = togglingChatPhone === acc.phone;
  const isTogglingStock = togglingStockCatalogPhone === acc.phone;

  const displayPhone = formatPhoneWithZero(acc.phone);
  const displayEmail = (acc.email || '').trim();
  const displayOwner = (acc.ownerName || '').trim();
  const shopLoginUrl = isPrimary
    ? adminAppUrl
    : `${adminAppUrl}/?login=1&shop=${encodeURIComponent(acc.shopSlug)}`;
  const shopStorefrontUrl = getShopStorefrontUrl(acc.shopSlug);
  const shopStockUrl = catalogUrl(acc.shopSlug);

  const currentOrderLimit = Math.max(0, Number(acc.monthlyOrderLimit ?? 0));
  const currentMonthlyPrice = Math.max(0, Number(acc.monthlyPriceLak ?? 0));

  const hasPlanChanges =
    Math.max(0, Math.round(Number(editMonthlyOrderLimit) || 0)) !== currentOrderLimit ||
    Math.max(0, Number(editMonthlyPriceLak) || 0) !== currentMonthlyPrice;

  const autoStorage = estimateStorageFromOrderLimit(Number(editMonthlyOrderLimit) || 0);

  const flashCopied = (key: 'phone' | 'email' | 'credentials' | 'admin' | 'storefront' | 'stock') => {
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleCopyCredentials = () => {
    const emailLine = displayEmail ? `\n📧 Gmail: ${displayEmail}` : '';
    const sfLine = hasStorefront ? `\n🛍️ ໜ້າຮ້ານ: ${shopStorefrontUrl}` : '';
    const info = `🏪 ${acc.shopName}\n🔗 ລະບົບຫຼັງບ້ານ: ${shopLoginUrl}\n📱 ເບີໂທ: ${displayPhone}${emailLine}${sfLine}`;
    copyTextSafe(info, () => {
      flashCopied('credentials');
      showToast('success', `ຄັດລອກຂໍ້ມູນ "${acc.shopName}" ແລ້ວ`);
    });
  };

  const sectionTitleCls =
    'text-[11px] font-extrabold uppercase tracking-wide text-slate-400 dark:text-slate-400 px-1.5 mb-2';
  const groupCardCls =
    'bg-white dark:bg-[#152038] rounded-2xl border border-slate-200/75 dark:border-white/10 shadow-[0_2px_10px_-3px_rgba(15,23,42,0.06)] overflow-hidden';

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-right-2 duration-150">
      {/* ── 1. Shop Hero & Primary Action ── */}
      <div className={`${groupCardCls} p-4 sm:p-5 space-y-3.5`}>
        <div className="flex items-center gap-3.5">
          <div
            className={`w-13 h-13 rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-sm ${
              isPrimary
                ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white'
                : 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white'
            }`}
          >
            {((acc.shopName || acc.shopSlug || '?').trim().charAt(0) || '?').toUpperCase()}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-[17px] font-black text-slate-900 dark:text-white leading-tight truncate">
                {acc.shopName}
              </h2>
              {isPrimary && (
                <span className="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[10px] font-extrabold">
                  👑 ຮ້ານຫຼັກ
                </span>
              )}
              {isCurrentActive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-extrabold">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  ກຳລັງໃຊ້
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400">
                @{acc.shopSlug}
              </span>
              {displayOwner && (
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {displayOwner}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Enter Shop CTA */}
        {!isCurrentActive ? (
          isPrimary ? (
            <button
              type="button"
              onClick={returnToPrimaryAdmin}
              className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm shadow-violet-500/20 active:scale-[0.99] transition-all cursor-pointer"
            >
              <Crown className="w-4 h-4 text-amber-300" />
              <span>ກັບຄືນບັນຊີແອັດມິນຫຼັກ</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleSwitchIntoShop(acc)}
              className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm shadow-teal-500/20 active:scale-[0.99] transition-all cursor-pointer"
            >
              <ArrowRightLeft className="w-4 h-4" />
              <span>ເຂົ້າດູແລຮ້ານນີ້</span>
            </button>
          )
        ) : (
          <div className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>ກຳລັງໃຊ້ງານຮ້ານນີ້ຢູ່</span>
          </div>
        )}

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCopyCredentials}
            className="h-9.5 px-3 rounded-xl bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
          >
            {copiedKey === 'credentials' ? (
              <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            )}
            <span>{copiedKey === 'credentials' ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກຂໍ້ມູນ'}</span>
          </button>

          <a
            href={getWhatsAppUrl(acc.phone, `ສະບາຍດີ ຮ້ານ ${acc.shopName}`)}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/25 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98]"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 fill-emerald-600 dark:fill-emerald-400 shrink-0" />
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      {/* ── 2. Customer Registration Info (Minimal Key-Value List) ── */}
      <div>
        <p className={sectionTitleCls}>ຂໍ້ມູນການສະໝັກ</p>
        <div className={`${groupCardCls} divide-y divide-slate-100 dark:divide-white/[0.06]`}>
          {/* Shop Name */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 shrink-0">
              <Store className="w-4 h-4 text-teal-600 dark:text-teal-400" />
              <span className="text-xs font-semibold">ຊື່ຮ້ານ</span>
            </div>
            <span className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate text-right">
              {acc.shopName}
            </span>
          </div>

          {/* Owner Name */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 shrink-0">
              <User className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-semibold">ເຈົ້າຂອງຮ້ານ</span>
            </div>
            <span className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate text-right">
              {displayOwner || <span className="text-slate-400 font-medium">—</span>}
            </span>
          </div>

          {/* Phone */}
          <button
            type="button"
            onClick={() =>
              copyTextSafe(displayPhone, () => {
                flashCopied('phone');
                showToast('success', `ຄັດລອກເບີໂທ ${displayPhone} ແລ້ວ`);
              })
            }
            className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 shrink-0">
              <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-semibold">ເບີໂທ</span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[13.5px] font-mono font-bold text-slate-900 dark:text-white truncate">
                {displayPhone}
              </span>
              {copiedKey === 'phone' ? (
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
          </button>

          {/* Email */}
          <button
            type="button"
            disabled={!displayEmail}
            onClick={() => {
              if (!displayEmail) return;
              copyTextSafe(displayEmail, () => {
                flashCopied('email');
                showToast('success', `ຄັດລອກ ${displayEmail} ແລ້ວ`);
              });
            }}
            className={`w-full px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
              displayEmail
                ? 'hover:bg-slate-50/80 dark:hover:bg-white/[0.03] cursor-pointer'
                : 'cursor-default'
            }`}
          >
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 shrink-0">
              <Mail className="w-4 h-4 text-violet-600 dark:text-violet-400" />
              <span className="text-xs font-semibold">Gmail</span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-[13px] truncate ${
                  displayEmail
                    ? 'font-mono font-bold text-slate-900 dark:text-white'
                    : 'font-medium text-slate-400'
                }`}
              >
                {displayEmail || '—'}
              </span>
              {displayEmail &&
                (copiedKey === 'email' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                ))}
            </div>
          </button>

          {/* Registered Date */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 shrink-0">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span className="text-xs font-semibold">ວັນທີສະໝັກ</span>
            </div>
            <span className="text-[12.5px] font-mono font-semibold text-slate-700 dark:text-slate-300">
              {formatCreatedDate(acc.createdAt)}
            </span>
          </div>
        </div>
      </div>

      {/* ── 3. Feature Permissions & Links (Clean Switches + Backend Link) ── */}
      <div>
        <p className={sectionTitleCls}>ສິດການໃຊ້ງານ & ລິ້ງລະບົບ</p>
        <div className={`${groupCardCls} divide-y divide-slate-100 dark:divide-white/[0.06]`}>
          {/* Admin Backend System Link (Always visible for every shop) */}
          <div>
            <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8.5 h-8.5 rounded-xl flex items-center justify-center shrink-0 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <LayoutDashboard className="w-4 h-4" />
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    ລະບົບຫຼັງບ້ານ (ຈັດການອໍເດີ)
                  </span>
                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                    ເປີດ
                  </span>
                </div>
              </div>
            </div>
            <div className="px-4 pb-3">
              <div className="px-2.5 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/60 dark:border-indigo-500/25 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono font-semibold text-indigo-800 dark:text-indigo-300 truncate">
                  {shopLoginUrl}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      copyTextSafe(shopLoginUrl, () => {
                        flashCopied('admin');
                        showToast('success', 'ຄັດລອກລິ້ງລະບົບຫຼັງບ້ານແລ້ວ');
                      })
                    }
                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'admin' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'admin' ? 'ແລ້ວ' : 'ຄັດລອກ'}</span>
                  </button>
                  <a
                    href={shopLoginUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
                    title="ເປີດລະບົບຫຼັງບ້ານ"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>

          {isPrimary ? (
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Crown className="w-4.5 h-4.5 text-violet-600 dark:text-violet-400" />
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  ສິດຜູ້ດູແລຫຼັກ
                </span>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px] font-extrabold">
                ເປີດທັງໝົດ
              </span>
            </div>
          ) : (
            <>
              {/* Online Storefront Toggle */}
              <div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hasStorefront}
                  disabled={isTogglingSf}
                  onClick={() => handleToggleShopStorefront(acc)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer disabled:opacity-70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8.5 h-8.5 rounded-xl flex items-center justify-center shrink-0 ${
                        hasStorefront
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Globe className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        ໜ້າຮ້ານອອນລາຍ
                      </span>
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                          hasStorefront
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {hasStorefront ? 'ເປີດ' : 'ປິດ'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isTogglingSf && <Loader2 className="w-4 h-4 animate-spin text-teal-500" />}
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                        hasStorefront ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          hasStorefront ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </div>
                </button>

                {hasStorefront && (
                  <div className="px-4 pb-3">
                    <div className="px-2.5 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/60 dark:border-emerald-500/25 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                        {shopStorefrontUrl}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            copyTextSafe(shopStorefrontUrl, () => {
                              flashCopied('storefront');
                              showToast('success', 'ຄັດລອກລິ້ງໜ້າຮ້ານແລ້ວ');
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'storefront' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === 'storefront' ? 'ແລ້ວ' : 'ຄັດລອກ'}</span>
                        </button>
                        <a
                          href={shopStorefrontUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                          title="ເປີດໜ້າຮ້ານ"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Stock Catalog Share Link Toggle */}
              <div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hasStockCatalog}
                  disabled={isTogglingStock}
                  onClick={() => handleToggleShopStockCatalog(acc)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer disabled:opacity-70"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8.5 h-8.5 rounded-xl flex items-center justify-center shrink-0 ${
                        hasStockCatalog
                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Package className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        ລິ້ງສິນຄ້າໃນສາງ
                      </span>
                      <span
                        className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                          hasStockCatalog
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-200/80 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {hasStockCatalog ? 'ເປີດ' : 'ປິດ'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isTogglingStock && <Loader2 className="w-4 h-4 animate-spin text-teal-500" />}
                    <span
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                        hasStockCatalog ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          hasStockCatalog ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </div>
                </button>

                {hasStockCatalog && (
                  <div className="px-4 pb-3">
                    <div className="px-2.5 py-2 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/60 dark:border-sky-500/25 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold text-sky-800 dark:text-sky-300 truncate">
                        {shopStockUrl}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            copyTextSafe(shopStockUrl, () => {
                              flashCopied('stock');
                              showToast('success', 'ຄັດລອກລິ້ງສິນຄ້າໃນສາງແລ້ວ');
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-500/30 text-sky-700 dark:text-sky-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'stock' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedKey === 'stock' ? 'ແລ້ວ' : 'ຄັດລອກ'}</span>
                        </button>
                        <a
                          href={shopStockUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white"
                          title="ເປີດລິ້ງສິນຄ້າ"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat Room Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={hasChat}
                disabled={isTogglingChat}
                onClick={() => handleToggleShopChat(acc)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] transition-colors cursor-pointer disabled:opacity-70"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-8.5 h-8.5 rounded-xl flex items-center justify-center shrink-0 ${
                      hasChat
                        ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      ຫ້ອງແຊັດລູກຄ້າ
                    </span>
                    <span
                      className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0 ${
                        hasChat
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {hasChat ? 'ເປີດ' : 'ປິດ'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isTogglingChat && <Loader2 className="w-4 h-4 animate-spin text-teal-500" />}
                  <span
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 ${
                      hasChat ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        hasChat ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </div>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── 4. Monthly & Daily Order Progress (Live Chart & Percentage Bars) ── */}
      <div>
        <p className={sectionTitleCls}>ສະຖິຕິລາຍວັນ & ຮອບເດືອນ</p>
        <ShopMonthlyUsageCard
          shopSlug={acc.shopSlug}
          monthlyOrderLimit={currentOrderLimit}
          monthlyPriceLak={currentMonthlyPrice}
          planExpiresAt={acc.planExpiresAt}
          isPrimary={isPrimary}
        />
      </div>

      {/* ── 5. Monthly Order Plan, Expiry & 1-Click Renewal ── */}
      <div>
        <p className={sectionTitleCls}>ແພັກເກັດອໍເດີ & ວັນໝົດອາຍຸ</p>
        {isPrimary ? (
          <div className={`${groupCardCls} px-4 py-3.5 flex items-center justify-between gap-3`}>
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-4.5 h-4.5 text-violet-600 dark:text-violet-400" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">ໂຄຕ້າອໍເດີ</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px] font-extrabold">
              Unlimited
            </span>
          </div>
        ) : (
          <form onSubmit={handleSaveShopQuotaSubmit} className={`${groupCardCls} p-4 space-y-3.5`}>
            {/* Quick Order Plan Presets */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {ORDER_PLAN_PRESETS.map((preset) => {
                const isSelected =
                  editMonthlyOrderLimit === preset.orders &&
                  editMonthlyPriceLak === preset.price;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setEditMonthlyOrderLimit(preset.orders);
                      setEditMonthlyPriceLak(preset.price);
                    }}
                    className={`py-2 px-1 rounded-xl border text-center transition-all cursor-pointer active:scale-[0.98] ${
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50/80 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-indigo-400'
                    }`}
                  >
                    <div className="text-[11px] font-black">{preset.orders}</div>
                    <div
                      className={`text-[9.5px] font-bold mt-0.5 ${
                        isSelected ? 'text-indigo-100' : 'text-teal-600 dark:text-teal-400'
                      }`}
                    >
                      {Number(preset.price).toLocaleString()} ₭
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Direct Order Limit & Monthly Price Inputs */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ຈຳນວນອໍເດີ / ເດືອນ
                </label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  required
                  value={editMonthlyOrderLimit}
                  onChange={(e) => setEditMonthlyOrderLimit(e.target.value)}
                  placeholder="0 = ບໍ່ຈຳກັດ"
                  className={`${inputCls} h-10 font-mono font-bold text-center px-2 text-sm`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ລາຄາ / ເດືອນ (₭)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  required
                  value={editMonthlyPriceLak}
                  onChange={(e) => setEditMonthlyPriceLak(e.target.value)}
                  placeholder="120000"
                  className={`${inputCls} h-10 font-mono font-bold text-center px-2 text-sm text-teal-700 dark:text-teal-400`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>ພື້ນທີ່ອັດຕະໂນມັດ</span>
              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                DB {autoStorage.dbLimitMb} MB · ຮູບ {autoStorage.imgLimitMb} MB
              </span>
            </div>

            <button
              type="submit"
              disabled={savingQuota || !hasPlanChanges}
              className={`w-full h-10 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all active:scale-[0.99] ${
                hasPlanChanges
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white shadow-sm shadow-indigo-500/20 cursor-pointer'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }`}
            >
              {savingQuota ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savingQuota ? 'ກຳລັງບັນທຶກ...' : hasPlanChanges ? 'ບັນທຶກແພັກເກັດ' : 'ບັນທຶກແລ້ວ'}</span>
            </button>

            {/* Billing Cycle Expiry & 1-Click +30 Days Renewal */}
            <div className="pt-3 border-t border-slate-100 dark:border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-bold text-slate-700 dark:text-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>ຮອບບິນ & ວັນໝົດອາຍຸ</span>
                </span>
                {expiryInfo.hasExpiry ? (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold ${
                      expiryInfo.isExpired
                        ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                        : expiryInfo.isExpiringSoon
                          ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300'
                          : 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {expiryInfo.isExpired
                      ? `ໝົດອາຍຸ (${expiryInfo.expiresLabel})`
                      : `ໝົດ ${expiryInfo.expiresLabel} · ເຫຼືອ ${expiryInfo.daysRemaining} ມື້`}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10.5px] font-bold">
                    ບໍ່ກຳນົດວັນໝົດອາຍຸ
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={renewingPlan}
                onClick={() => {
                  const nextIso = computeRenewedExpiryIso(acc.planExpiresAt, 30);
                  const nextInfo = computePlanExpiryStatus(nextIso);
                  void handleUpdatePlanExpiry(nextIso, `ຕໍ່ອາຍຸ +30 ມື້ ສຳເລັດ! (ໝົດອາຍຸ ${nextInfo.expiresLabel})`);
                }}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-600/20 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
              >
                {renewingPlan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calendar className="w-3.5 h-3.5" />}
                <span>{renewingPlan ? 'ກຳລັງຕໍ່ອາຍຸ...' : '+ ຕໍ່ອາຍຸ 30 ມື້ (1 ຄລິກ)'}</span>
              </button>

              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customExpiryDate}
                  onChange={(e) => setCustomExpiryDate(e.target.value)}
                  className={`${inputCls} flex-1 h-9 px-2.5 text-xs font-mono`}
                />
                <button
                  type="button"
                  disabled={renewingPlan || !customExpiryDate}
                  onClick={() => {
                    const iso = dateInputToVientianeExpiryIso(customExpiryDate);
                    if (!iso) return;
                    const info = computePlanExpiryStatus(iso);
                    void handleUpdatePlanExpiry(iso, `ຕັ້ງວັນໝົດອາຍຸເປັນ ${info.expiresLabel} ແລ້ວ`);
                  }}
                  className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-extrabold disabled:opacity-40 cursor-pointer shrink-0"
                >
                  ຕັ້ງວັນທີ
                </button>
                {expiryInfo.hasExpiry && (
                  <button
                    type="button"
                    disabled={renewingPlan}
                    onClick={() => void handleUpdatePlanExpiry(null, 'ລ້າງວັນໝົດອາຍຸແລ້ວ (ໃຊ້ໄດ້ບໍ່ກຳນົດວັນ)')}
                    className="h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-rose-600 text-[11px] font-bold disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>

      {/* ── 5. Delete Shop (Compact Footer Button) ── */}
      {!isPrimary && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => handleDeleteShop(acc)}
            className="w-full h-11 rounded-2xl bg-rose-50/90 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-200/80 dark:border-rose-500/25 text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>ລຶບບັນຊີຮ້ານນີ້</span>
          </button>
        </div>
      )}
    </div>
  );
}
