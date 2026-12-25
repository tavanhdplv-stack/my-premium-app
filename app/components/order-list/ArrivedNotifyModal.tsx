'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getWhatsAppUrl,
  isValidWhatsAppPhone,
  normalizeLaoPhone,
  resolvePrimaryAndBackupPhones,
} from '@/app/lib/phoneUtils';
import { computeOrderNumbers } from '@/app/lib/companyFinance';
import {
  buildOrderShippingWhatsAppMessage,
  formatShippingLinkCopyMessage,
  getCustomerShippingLink,
  getStoredWaShippingFooter,
  saveStoredWaShippingFooter,
} from '@/app/lib/orderLinkUtils';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { BaseModal } from '../BaseModal';
import {
  CheckIcon,
  ClipboardDocumentIcon,
  Cog6ToothIcon,
  CubeIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { Order } from './orderListTypes';

const QUICK_FOOTER_PRESETS = [
  'ຂອບໃຈທີ່ອຸດໜຸນ 🙏 ກະລຸນາກົດລິ້ງຕື່ມທີ່ຢູ່ເພື່ອຈັດສົ່ງເດີ້',
  'ກະລຸນາຕື່ມທີ່ຢູ່ກ່ອນ 16:00 ໂມງ ເພື່ອຈັດສົ່ງພາຍໃນມື້ນີ້ 🚚',
] as const;

export function ArrivedNotifyModal({
  order,
  isOpen,
  onClose,
  onSavePhones,
  canEditPhones = true,
  waFooterText,
  shippingLinkLabel,
  onSaveWaFooter,
}: {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onSavePhones?: (orderId: string, phone: string, customerPhone: string) => Promise<void>;
  canEditPhones?: boolean;
  waFooterText?: string;
  shippingLinkLabel?: string;
  onSaveWaFooter?: (footerText: string) => Promise<void> | void;
}) {
  const [waPhone, setWaPhone] = useState(() => normalizeLaoPhone(order.phone));
  const [showEditWa, setShowEditWa] = useState(false);
  const [waPhoneError, setWaPhoneError] = useState<string | null>(null);
  const [isSavingPhone, setIsSavingPhone] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const initialFooter =
    waFooterText !== undefined ? waFooterText : getStoredWaShippingFooter(order.shop_id);
  const [showSettings, setShowSettings] = useState(false);
  const [savedFooter, setSavedFooter] = useState(initialFooter);
  const [footerDraft, setFooterDraft] = useState(initialFooter);
  const [isSavingFooter, setIsSavingFooter] = useState(false);
  const [footerSavedBadge, setFooterSavedBadge] = useState(false);
  const footerBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (waFooterText !== undefined) {
      setSavedFooter(waFooterText);
      setFooterDraft(waFooterText);
    }
  }, [waFooterText]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (footerBadgeTimerRef.current) clearTimeout(footerBadgeTimerRef.current);
    };
  }, []);

  const totalSales = computeOrderNumbers(order).sales;
  const deposit = Math.max(0, Number(order.deposit) || 0);
  const hasPartialDeposit = deposit > 0 && totalSales > 0 && deposit < totalSales;
  const remainingBalance =
    order.payment_method === 'ຈ່າຍແລ້ວ' && !hasPartialDeposit
      ? 0
      : Math.max(0, totalSales - deposit);

  const activeItems = useMemo(
    () => (Array.isArray(order.items) ? order.items : []).filter((it) => it && it.status !== 'ຍົກເລີກອໍເດີ'),
    [order.items]
  );
  const firstItem = activeItems[0];
  const firstThumb = firstItem ? getItemImageUrl(firstItem, order.image_url) : '';

  const shippingLink = useMemo(
    () => getCustomerShippingLink(order.id, order.public_token, order.shop_id),
    [order.id, order.public_token, order.shop_id]
  );

  const hasFullShippingAddress = Boolean(
    order.transport?.trim() &&
      order.village?.trim() &&
      order.district?.trim() &&
      order.province?.trim()
  );

  const effectiveWaPhone = (waPhone || order.customer_phone || '').trim();
  const hasValidWaPhone = isValidWhatsAppPhone(effectiveWaPhone);

  const persistFooter = async (nextText: string, closePanel: boolean) => {
    const clean = nextText.trim().slice(0, 500);
    setIsSavingFooter(true);
    try {
      saveStoredWaShippingFooter(clean, order.shop_id);
      setSavedFooter(clean);
      setFooterDraft(clean);
      if (onSaveWaFooter) {
        await onSaveWaFooter(clean);
      }
      setFooterSavedBadge(true);
      if (footerBadgeTimerRef.current) clearTimeout(footerBadgeTimerRef.current);
      footerBadgeTimerRef.current = setTimeout(() => setFooterSavedBadge(false), 1800);
      if (closePanel) setShowSettings(false);
    } finally {
      setIsSavingFooter(false);
    }
  };

  const handleCopyShippingLink = async () => {
    const textToCopy = formatShippingLinkCopyMessage(shippingLink, shippingLinkLabel);
    if (!textToCopy) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = textToCopy;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedLink(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors on restricted browsers
    }
  };

  const handleSendWhatsApp = () => {
    if (!hasValidWaPhone) {
      setWaPhoneError(
        effectiveWaPhone
          ? `ເບີ "${effectiveWaPhone}" ບໍ່ຖືກຕ້ອງ — ກະລຸນາໃສ່ເບີລາວທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5xxx xxxx)`
          : 'ຍັງບໍ່ມີເບີໂທລູກຄ້າ — ກະລຸນາໃສ່ເບີ WhatsApp ກ່ອນກົດສົ່ງ'
      );
      if (canEditPhones && onSavePhones) setShowEditWa(true);
      return;
    }
    setWaPhoneError(null);

    const activeFooter = (showSettings ? footerDraft : savedFooter).trim();
    if (showSettings && activeFooter !== savedFooter.trim()) {
      void persistFooter(activeFooter, false);
    }

    const message = buildOrderShippingWhatsAppMessage({
      id: order.id,
      public_token: order.public_token,
      shop_id: order.shop_id,
      items: order.items,
      deposit: order.deposit,
      total_sales: totalSales,
      payment_method: order.payment_method,
      notes: order.notes,
      linkLabel: shippingLinkLabel,
      footerText: activeFooter,
    });
    const url = getWhatsAppUrl(effectiveWaPhone, message);
    if (url && url !== '#') {
      window.open(url, '_blank', 'noopener,noreferrer');
      onClose();
    }
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSavePhones) return;
    setIsSavingPhone(true);
    try {
      const resolved = resolvePrimaryAndBackupPhones(waPhone, order.customer_phone || '');
      await onSavePhones(order.id, resolved.phone, resolved.customerPhone);
      setWaPhone(resolved.phone);
      if (isValidWhatsAppPhone(resolved.phone || resolved.customerPhone)) {
        setWaPhoneError(null);
        setShowEditWa(false);
      }
    } finally {
      setIsSavingPhone(false);
    }
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="max-w-[22.5rem]"
      width="w-full"
      bodyClassName="p-0 overflow-hidden"
    >
      {/* Top Celebration Strip */}
      <div className="relative bg-gradient-to-br from-emerald-500 via-teal-600 to-emerald-700 px-5 pt-5 pb-6 text-white text-center overflow-hidden">
        <div className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full bg-white/10 blur-xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-8 w-28 h-28 rounded-full bg-teal-300/20 blur-xl" />

        {/* Top-Left Settings Gear Button */}
        <button
          type="button"
          onClick={() => setShowSettings((prev) => !prev)}
          aria-label="ຕັ້ງຄ່າຂໍ້ຄວາມຕໍ່ທ້າຍ"
          title="ຕັ້ງຄ່າຂໍ້ຄວາມຕໍ່ທ້າຍ WhatsApp"
          className={`absolute top-3 left-3 w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
            showSettings
              ? 'bg-white text-emerald-700 shadow-sm'
              : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          <Cog6ToothIcon className="w-4.5 h-4.5 stroke-[2.2]" />
          {!showSettings && savedFooter.trim() && (
            <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-300 ring-2 ring-emerald-600" />
          )}
        </button>

        {/* Top-Right Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="ປິດ"
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <XMarkIcon className="w-4.5 h-4.5 stroke-[2.5]" />
        </button>

        <div className="relative mx-auto w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center shadow-lg mb-3">
          <CubeIcon className="w-7 h-7 text-white stroke-[2.1]" />
          <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white text-emerald-600 flex items-center justify-center shadow-sm">
            <CheckIcon className="w-3.5 h-3.5 stroke-[3.2]" />
          </span>
        </div>

        <h3 className="text-[17px] font-black tracking-tight">ເຄື່ອງມາຮອດແລ້ວ!</h3>
        <p className="text-[12px] text-emerald-50/95 font-medium mt-0.5">
          ພ້ອມແຈ້ງລູກຄ້າ &amp; ສົ່ງລິ້ງຕື່ມທີ່ຢູ່ທາງ WhatsApp
        </p>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3 bg-white dark:bg-slate-900">
        {/* Inline Footer Message Settings Panel */}
        {showSettings && (
          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-700/50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                <Cog6ToothIcon className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>ຂໍ້ຄວາມຕໍ່ທ້າຍ WhatsApp</span>
              </span>
              {footerSavedBadge && (
                <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 rounded-full">
                  ບັນທຶກແລ້ວ ✓
                </span>
              )}
            </div>

            <textarea
              rows={3}
              maxLength={500}
              value={footerDraft}
              onChange={(e) => setFooterDraft(e.target.value)}
              placeholder="ພິມຂໍ້ຄວາມຕໍ່ທ້າຍທີ່ຢາກໃຫ້ສົ່ງພ້ອມລິ້ງ (ວ່າງໄວ້ຖ້າບໍ່ຕ້ອງການ)..."
              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-700/60 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 resize-none leading-relaxed"
            />

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_FOOTER_PRESETS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setFooterDraft(preset)}
                  className="text-left text-[10.5px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-emerald-200/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-400 hover:text-emerald-800 transition-colors cursor-pointer truncate max-w-full"
                >
                  + {preset}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              {footerDraft.trim() && (
                <button
                  type="button"
                  disabled={isSavingFooter}
                  onClick={() => void persistFooter('', false)}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                >
                  ລ້າງຂໍ້ຄວາມ
                </button>
              )}
              <button
                type="button"
                disabled={isSavingFooter}
                onClick={() => void persistFooter(footerDraft, true)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-extrabold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSavingFooter ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຂໍ້ຄວາມ'}
              </button>
            </div>
          </div>
        )}

        {/* Clean Customer & Order Summary Box */}
        <div className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-3 space-y-2.5">
          {/* Customer + Status Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-slate-900 dark:text-white truncate">
                {order.customer_name || 'ລູກຄ້າທົ່ວໄປ'}
              </p>
              <p className="text-[11.5px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                {effectiveWaPhone || 'ຍັງບໍ່ມີເບີໂທ'}
              </p>
            </div>
            {hasFullShippingAddress ? (
              <span className="shrink-0 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30">
                ມີທີ່ຢູ່ແລ້ວ ✓
              </span>
            ) : (
              <span className="shrink-0 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                ລໍຖ້າທີ່ຢູ່
              </span>
            )}
          </div>

          {/* Item Preview Row */}
          {firstItem && (
            <div className="flex items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                {firstThumb ? (
                  <img
                    src={firstThumb}
                    alt={firstItem.name || 'ສິນຄ້າ'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <CubeIcon className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                  {firstItem.name || 'ສິນຄ້າ'}
                  {(Number(firstItem.qty) || 1) > 1 ? ` x${Number(firstItem.qty)}` : ''}
                </p>
                {activeItems.length > 1 && (
                  <p className="text-[10.5px] font-semibold text-slate-400">
                    +{activeItems.length - 1} ລາຍການອື່ນ
                  </p>
                )}
              </div>
              <div className="text-right shrink-0">
                <p className="text-[10px] font-bold text-slate-400">
                  {remainingBalance > 0 ? 'ຍອດຄ້າງຈ່າຍ' : 'ຊຳລະເງິນ'}
                </p>
                <p
                  className={`text-xs font-mono font-black ${
                    remainingBalance > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {remainingBalance > 0 ? `${remainingBalance.toLocaleString()} ₭` : 'ຄົບແລ້ວ ✓'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Compact Active Footer Preview Pill (when settings panel is closed & custom footer exists) */}
        {!showSettings && savedFooter.trim() && (
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="w-full px-3 py-2 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-700/40 flex items-center justify-between gap-2 text-left hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            <span className="text-[11px] font-medium text-emerald-900 dark:text-emerald-200 truncate">
              <strong className="font-extrabold">ຂໍ້ຄວາມຕໍ່ທ້າຍ:</strong> {savedFooter.trim()}
            </span>
            <span className="shrink-0 text-[10.5px] font-extrabold text-emerald-700 dark:text-emerald-400">
              ແກ້ໄຂ
            </span>
          </button>
        )}

        {/* Inline Phone Edit (shown when missing/invalid or toggled) */}
        {showEditWa && canEditPhones && onSavePhones && (
          <form
            onSubmit={handleSavePhone}
            className="flex items-center gap-2 p-2 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50"
          >
            <input
              type="tel"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
              placeholder="020 xxxx xxxx"
              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-mono font-bold text-slate-900 dark:text-white outline-none"
              autoFocus
            />
            <button
              type="submit"
              disabled={isSavingPhone}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
            >
              {isSavingPhone ? '...' : 'ບັນທຶກ'}
            </button>
          </form>
        )}

        {waPhoneError && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-[11px] font-bold text-rose-700 dark:text-rose-300 leading-snug">
            ⚠️ {waPhoneError}
          </div>
        )}

        {/* Primary Green WhatsApp Button — identical action to OrderActionModal */}
        <button
          type="button"
          onClick={handleSendWhatsApp}
          aria-disabled={!hasValidWaPhone}
          className={`w-full py-3 px-4 rounded-xl text-[13px] font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            hasValidWaPhone
              ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white shadow-lg shadow-emerald-600/25'
              : 'bg-slate-200 hover:bg-slate-300/80 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-300/80 dark:border-slate-700'
          }`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 448 512"
            fill="currentColor"
            className="w-4.5 h-4.5 shrink-0"
          >
            <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
          </svg>
          <span>{hasValidWaPhone ? 'ສົ່ງລາຍການ & ລິ້ງທາງ WhatsApp' : 'ໃສ່ເບີໂທໃຫ້ຖືກຕ້ອງກ່ອນສົ່ງ WA'}</span>
        </button>

        {/* Secondary Actions: Copy Link + Close */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleCopyShippingLink}
            disabled={!shippingLink}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold border transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-98 disabled:opacity-50 ${
              copiedLink
                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                : 'bg-sky-50/80 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-700/60 hover:bg-sky-100/80'
            }`}
          >
            {copiedLink ? (
              <CheckIcon className="w-4 h-4 stroke-[2.5]" />
            ) : (
              <ClipboardDocumentIcon className="w-4 h-4 stroke-[2.2]" />
            )}
            <span>{copiedLink ? 'ຄັດລອກແລ້ວ ✓' : 'ຄັດລອກລິ້ງ'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer active:scale-98"
          >
            ປິດໄວ້ກ່ອນ
          </button>
        </div>
      </div>
    </BaseModal>
  );
}
