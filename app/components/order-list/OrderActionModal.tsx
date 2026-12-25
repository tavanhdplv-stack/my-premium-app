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
  getStoredShippingLinkLabel,
  getStoredWaShippingFooter,
  isShippingEditableByCustomer,
  saveStoredShippingLinkLabel,
  SHIPPING_LINK_COPY_LABEL,
} from '@/app/lib/orderLinkUtils';
import { BaseModal } from '../BaseModal';
import {
  PencilIcon,
  TrashIcon,
  EyeIcon,
  BanknotesIcon,
  CheckIcon,
  ScissorsIcon,
  LinkIcon,
  ClipboardDocumentIcon,
  Cog6ToothIcon,
} from '@heroicons/react/24/outline';
import { Order } from './orderListTypes';

export function OrderActionModal({
  order,
  isOpen,
  onClose,
  onEdit,
  onSplitOrder,
  onViewBill,
  onDelete,
  onSavePhones,
  onSaveDeposit,
  canEditPhones = true,
  waFooterText,
  shippingLinkLabel,
  onSaveLinkMessages,
}: {
  order: Order;
  isOpen: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onSplitOrder?: () => void;
  onViewBill: () => void;
  onDelete?: () => void;
  onSavePhones: (orderId: string, phone: string, customerPhone: string) => Promise<void>;
  onSaveDeposit: (orderId: string, depositAmount: number) => Promise<void>;
  canEditPhones?: boolean;
  waFooterText?: string;
  shippingLinkLabel?: string;
  onSaveLinkMessages?: (payload: { linkLabel?: string; footerText?: string }) => Promise<void> | void;
}) {
  const [waPhone, setWaPhone] = useState(() => normalizeLaoPhone(order.phone));
  const [waPhoneError, setWaPhoneError] = useState<string | null>(null);
  const [showEditWa, setShowEditWa] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const initialLabel =
    shippingLinkLabel !== undefined ? shippingLinkLabel : getStoredShippingLinkLabel(order.shop_id);
  const [showMsgSettings, setShowMsgSettings] = useState(false);
  const [savedLabel, setSavedLabel] = useState(initialLabel);
  const [labelDraft, setLabelDraft] = useState(initialLabel);
  const [isSavingMsgSettings, setIsSavingMsgSettings] = useState(false);
  const [msgSavedBadge, setMsgSavedBadge] = useState(false);
  const msgBadgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (shippingLinkLabel !== undefined) {
      setSavedLabel(shippingLinkLabel);
      setLabelDraft(shippingLinkLabel);
    }
  }, [shippingLinkLabel]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (msgBadgeTimerRef.current) clearTimeout(msgBadgeTimerRef.current);
    };
  }, []);

  const [depositInput, setDepositInput] = useState<string>(() => {
    return order.deposit ? String(order.deposit) : '';
  });
  const [isSavingDeposit, setIsSavingDeposit] = useState(false);

  const totalSales = computeOrderNumbers(order).sales;
  const existingDeposit = Math.max(0, Number(order.deposit) || 0);
  const rawDepositDigits = depositInput.replace(/[^0-9]/g, '');
  const isFullTransferQuickMode = existingDeposit === 0 && rawDepositDigits === '' && totalSales > 0;
  const currentDepositNum = Number(rawDepositDigits) || 0;
  const remainingBalance = Math.max(0, totalSales - currentDepositNum);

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
  const shippingEditable = isShippingEditableByCustomer(order.status);

  const persistLinkLabel = async (nextLabel: string, closePanel: boolean) => {
    const cleanLabel = nextLabel.trim().slice(0, 200);
    setIsSavingMsgSettings(true);
    try {
      saveStoredShippingLinkLabel(cleanLabel, order.shop_id);
      setSavedLabel(cleanLabel);
      setLabelDraft(cleanLabel);
      if (onSaveLinkMessages) {
        await onSaveLinkMessages({ linkLabel: cleanLabel });
      }
      setMsgSavedBadge(true);
      if (msgBadgeTimerRef.current) clearTimeout(msgBadgeTimerRef.current);
      msgBadgeTimerRef.current = setTimeout(() => setMsgSavedBadge(false), 1800);
      if (closePanel) setShowMsgSettings(false);
    } finally {
      setIsSavingMsgSettings(false);
    }
  };

  const activeLabel = (showMsgSettings ? labelDraft : savedLabel).trim();
  const hasCustomMessage = Boolean(savedLabel.trim());

  const handleCopyShippingLink = async () => {
    if (showMsgSettings && activeLabel !== savedLabel.trim()) {
      void persistLinkLabel(activeLabel, false);
    }
    const textToCopy = formatShippingLinkCopyMessage(shippingLink, activeLabel);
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

  const effectiveWaPhone = (waPhone || order.customer_phone || '').trim();
  const hasValidWaPhone = isValidWhatsAppPhone(effectiveWaPhone);

  const handleSendWhatsApp = () => {
    if (!hasValidWaPhone) {
      setWaPhoneError(
        effectiveWaPhone
          ? `ເບີ "${effectiveWaPhone}" ບໍ່ຖືກຕ້ອງ — ກະລຸນາໃສ່ເບີລາວທີ່ຖືກຕ້ອງ (ເຊັ່ນ 020 5xxx xxxx) ກ່ອນກົດສົ່ງ`
          : 'ຍັງບໍ່ມີເບີໂທລູກຄ້າ — ກະລຸນາໃສ່ເບີ WhatsApp ທີ່ຖືກຕ້ອງກ່ອນກົດສົ່ງ'
      );
      if (canEditPhones) setShowEditWa(true);
      return;
    }
    setWaPhoneError(null);
    if (showMsgSettings && activeLabel !== savedLabel.trim()) {
      void persistLinkLabel(activeLabel, false);
    }
    const effectiveFooter =
      waFooterText !== undefined ? waFooterText : getStoredWaShippingFooter(order.shop_id);
    const message = buildOrderShippingWhatsAppMessage({
      id: order.id,
      public_token: order.public_token,
      shop_id: order.shop_id,
      items: order.items,
      deposit: order.deposit,
      total_sales: totalSales,
      payment_method: order.payment_method,
      notes: order.notes,
      linkLabel: activeLabel,
      footerText: effectiveFooter,
    });
    const url = getWhatsAppUrl(effectiveWaPhone, message);
    if (url && url !== '#') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSaving(true);
    const resolved = resolvePrimaryAndBackupPhones(waPhone, order.customer_phone || '');
    await onSavePhones(order.id, resolved.phone, resolved.customerPhone);
    setWaPhone(resolved.phone);
    if (isValidWhatsAppPhone(resolved.phone || resolved.customerPhone)) {
      setWaPhoneError(null);
    }
    setIsSaving(false);
    setShowEditWa(false);
  };

  const handleSaveDeposit = async (overrideAmount?: number) => {
    setIsSavingDeposit(true);
    const amount =
      typeof overrideAmount === 'number'
        ? Math.max(0, overrideAmount)
        : isFullTransferQuickMode
        ? totalSales
        : Number(rawDepositDigits) || 0;
    await onSaveDeposit(order.id, amount);
    setIsSavingDeposit(false);
    onClose();
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      title="ຈັດການອໍເດີ"
      maxWidth="max-w-[21rem]"
      width="w-full"
      bodyClassName="p-4 flex flex-col gap-3"
    >
      {/* Customer Shipping Link Copy + WhatsApp Quick Send Card */}
      <div className="bg-gradient-to-b from-sky-50/85 to-emerald-50/45 dark:from-sky-950/35 dark:to-emerald-950/20 p-3.5 rounded-2xl border border-sky-200/80 dark:border-sky-800/50 flex flex-col gap-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300 min-w-0">
            <LinkIcon className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="truncate">ລິ້ງທີ່ຢູ່ &amp; ຕິດຕາມສິນຄ້າ</span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowMsgSettings((v) => !v)}
              title="ຕັ້ງຄ່າຂໍ້ຄວາມລິ້ງສົ່ງລູກຄ້າ"
              aria-label="ຕັ້ງຄ່າຂໍ້ຄວາມລິ້ງສົ່ງລູກຄ້າ"
              className={`relative p-1.5 rounded-lg border transition-all cursor-pointer active:scale-95 ${
                showMsgSettings
                  ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                  : 'bg-white/90 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 border-sky-200/90 dark:border-sky-800/70 hover:text-sky-700 hover:border-sky-400'
              }`}
            >
              <Cog6ToothIcon className="w-3.5 h-3.5 stroke-[2.2]" />
              {hasCustomMessage && !showMsgSettings && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
              )}
            </button>
            {hasFullShippingAddress ? (
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-300/60 dark:border-emerald-500/30 whitespace-nowrap">
                ມີທີ່ຢູ່ແລ້ວ ✓
              </span>
            ) : !shippingEditable ? (
              <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                ປິດແກ້ໄຂແລ້ວ
              </span>
            ) : (
              <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-200/70 dark:border-amber-500/30 whitespace-nowrap">
                ລໍຖ້າທີ່ຢູ່
              </span>
            )}
          </div>
        </div>

        {/* Inline Custom Shipping Header Label Settings */}
        {showMsgSettings && (
          <div className="p-3 rounded-xl bg-white/95 dark:bg-slate-900/90 border border-sky-200 dark:border-sky-800/70 space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-sky-900 dark:text-sky-200 flex items-center gap-1">
                <Cog6ToothIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>ຕັ້ງຄ່າຂໍ້ຄວາມຫົວຂໍ້ &quot;ຕື່ມທີ່ຢູ່&quot;</span>
              </span>
              {msgSavedBadge && (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  ບັນທຶກແລ້ວ ✓
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="block text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                  ຂໍ້ຄວາມຫົວຂໍ້ຕື່ມທີ່ຢູ່
                </label>
                <span className="text-[9.5px] text-slate-400 tabular-nums">
                  {labelDraft.length}/200
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={200}
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                placeholder={SHIPPING_LINK_COPY_LABEL}
                className="w-full px-2.5 py-1.5 text-[11.5px] bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500 text-slate-800 dark:text-slate-100 resize-none leading-relaxed"
              />
            </div>

            {/* Live Compact Preview */}
            <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-[10.5px] text-slate-600 dark:text-slate-300 whitespace-pre-line break-all leading-relaxed">
              <span className="block text-[9.5px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                ຕົວຢ່າງຕອນຄັດລອກ
              </span>
              {formatShippingLinkCopyMessage(shippingLink || 'lao-preoder-shop.pages.dev/s/...', labelDraft)}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={isSavingMsgSettings || (!labelDraft && !savedLabel)}
                onClick={() => void persistLinkLabel('', false)}
                className="px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 disabled:opacity-40 cursor-pointer"
              >
                ຄ່າເລີ່ມຕົ້ນ
              </button>
              <button
                type="button"
                disabled={isSavingMsgSettings}
                onClick={() => void persistLinkLabel(labelDraft, true)}
                className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 active:scale-95 text-white text-[11px] font-extrabold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isSavingMsgSettings ? 'ກຳລັງບັນທຶກ...' : '✓ ບັນທຶກ'}
              </button>
            </div>
          </div>
        )}

        {/* Copyable Shipping Link Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShippingLink}
            title="ກົດເພື່ອຄັດລອກລິ້ງ"
            className="flex-1 min-w-0 px-3 py-2 text-left text-[11.5px] font-mono font-medium bg-white dark:bg-slate-900 border border-sky-200 dark:border-sky-800 rounded-xl text-slate-600 dark:text-slate-300 truncate hover:border-sky-400 dark:hover:border-sky-600 transition-colors shadow-sm cursor-pointer"
          >
            {shippingLink || '—'}
          </button>
          <button
            type="button"
            onClick={handleCopyShippingLink}
            disabled={!shippingLink}
            className={`px-3 py-2 active:scale-95 text-white text-xs font-bold rounded-xl shadow-md transition-all disabled:opacity-50 whitespace-nowrap flex items-center gap-1 cursor-pointer ${
              copiedLink
                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
                : 'bg-sky-600 hover:bg-sky-700 shadow-sky-500/20'
            }`}
          >
            {copiedLink ? (
              <CheckIcon className="w-4 h-4 stroke-[2.5]" />
            ) : (
              <ClipboardDocumentIcon className="w-4 h-4 stroke-[2.2]" />
            )}
            <span>{copiedLink ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}</span>
          </button>
        </div>

        {/* WhatsApp Send Order Summary + Shipping Link Button */}
        <button
          type="button"
          onClick={handleSendWhatsApp}
          aria-disabled={!hasValidWaPhone}
          className={`w-full py-2.5 px-3.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer ${
            hasValidWaPhone
              ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white shadow-md shadow-emerald-600/20'
              : 'bg-slate-200 hover:bg-slate-300/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 border border-slate-300/80 dark:border-slate-700'
          }`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 448 512"
            fill="currentColor"
            className="w-4 h-4 shrink-0"
          >
            <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
          </svg>
          <span>{hasValidWaPhone ? 'ສົ່ງລາຍການ & ລິ້ງທາງ WhatsApp' : 'ໃສ່ເບີໂທໃຫ້ຖືກຕ້ອງກ່ອນສົ່ງ WA'}</span>
        </button>

        {waPhoneError && (
          <div className="px-2.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-[11px] font-bold text-rose-700 dark:text-rose-300 leading-snug">
            ⚠️ {waPhoneError}
          </div>
        )}

        {/* Compact Primary WhatsApp Phone Row */}
        <div className="pt-1.5 border-t border-sky-100 dark:border-sky-900/40 flex flex-col gap-1 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 truncate">
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">WA ຫຼັກ:</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 font-semibold">
                {waPhone || '—'}
              </span>
            </div>
            {canEditPhones && (
              <button
                type="button"
                onClick={() => setShowEditWa(!showEditWa)}
                className="text-emerald-600 dark:text-emerald-400 hover:underline text-[10px] font-semibold shrink-0 cursor-pointer"
              >
                {showEditWa ? 'ເຊື່ອງ' : 'ແກ້ໄຂເບີ WA'}
              </button>
            )}
          </div>

          {canEditPhones && showEditWa && (
            <div className="mt-1 flex items-center gap-2">
              <input
                type="tel"
                inputMode="numeric"
                value={waPhone}
                onChange={(e) => {
                  setWaPhone(e.target.value);
                  if (waPhoneError) setWaPhoneError(null);
                }}
                onBlur={() => setWaPhone((prev) => normalizeLaoPhone(prev))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
                placeholder="ເບີ WhatsApp (20XXXXXXXX)"
                className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 text-slate-800 dark:text-slate-100 font-medium"
              />
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="px-2.5 py-1.5 bg-emerald-600 text-white text-[11px] font-bold rounded-lg hover:bg-emerald-700 active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? '...' : 'ບັນທຶກ'}
              </button>
            </div>
          )}
        </div>
      </div>

      {!canEditPhones && (
        <div className="bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          <span className="shrink-0">🔒</span>
          <span>
            ອໍເດີເກົ່າ / ອໍເດີຂອງຜູ້ອື່ນ — ສາມາດ <strong>ເພີ່ມມັດຈຳ</strong>, ເບິ່ງບິນ ແລະ ປ່ຽນສະຖານະໄດ້ (ແກ້ໄຂລາຍການ/ລາຄາ/ເບີໂທບໍ່ໄດ້)
          </span>
        </div>
      )}

      {/* Quick Deposit Input Box */}
      <div className="bg-gradient-to-b from-amber-50/80 to-orange-50/50 dark:from-amber-950/30 dark:to-orange-950/20 p-3.5 rounded-2xl border border-amber-200/80 dark:border-amber-800/50 flex flex-col gap-2.5 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
            <BanknotesIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <span>ໂອນເງິນມັດຈຳ</span>
          </span>
          {Number(order.deposit) > 0 ? (
            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-300/60 dark:border-amber-500/30 tabular-nums">
              ມັດຈຳ: {Number(order.deposit).toLocaleString()} ₭
            </span>
          ) : (
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full border border-slate-200 dark:border-slate-700">
              ຍັງບໍ່ມີມັດຈຳ
            </span>
          )}
        </div>

        {/* Input + Save / Full-Transfer Button */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              inputMode="numeric"
              value={rawDepositDigits ? Number(rawDepositDigits).toLocaleString('en-US') : ''}
              onChange={(e) => {
                const raw = e.target.value.replace(/[^0-9]/g, '');
                setDepositInput(raw);
              }}
              placeholder={isFullTransferQuickMode ? 'ໃສ່ມັດຈຳ ຫຼື ກົດໂອນເຕັມ...' : 'ໃສ່ຈຳນວນເງິນມັດຈຳ...'}
              className="w-full px-3 py-2 pr-7 text-sm font-bold bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-800 dark:text-slate-100 placeholder-slate-400 shadow-sm text-right tabular-nums"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleSaveDeposit();
                }
              }}
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-600 dark:text-amber-400 pointer-events-none">
              ₭
            </span>
          </div>
          <button
            type="button"
            disabled={isSavingDeposit}
            onClick={() => handleSaveDeposit()}
            className={`px-3.5 py-2 active:scale-95 text-white text-xs font-bold rounded-xl shadow-md transition-all disabled:opacity-50 whitespace-nowrap flex items-center gap-1 cursor-pointer ${
              isFullTransferQuickMode
                ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/25'
                : 'bg-amber-500 hover:bg-amber-600 shadow-amber-500/20'
            }`}
          >
            {isSavingDeposit ? (
              <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <CheckIcon className="w-4 h-4 stroke-[2.5]" />
            )}
            <span>{isFullTransferQuickMode ? 'ໂອນເຕັມ' : 'ບັນທຶກ'}</span>
          </button>
        </div>

        {/* One-tap Full Transfer shortcut when order already has a partial deposit */}
        {existingDeposit > 0 && existingDeposit < totalSales && (
          <button
            type="button"
            disabled={isSavingDeposit}
            onClick={() => handleSaveDeposit(totalSales)}
            className="w-full py-1.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
          >
            <CheckIcon className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>ໂອນເຕັມຈຳນວນ ({totalSales.toLocaleString()} ₭)</span>
          </button>
        )}

        {/* Info */}
        <div className="pt-1.5 border-t border-amber-100 dark:border-amber-900/40 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            ຍອດລວມ: <strong className="font-mono text-slate-700 dark:text-slate-200">{totalSales.toLocaleString()} ₭</strong>
          </span>
          <span>
            ຍັງເຫຼືອ: <strong className={`font-mono ${remainingBalance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{remainingBalance > 0 ? `${remainingBalance.toLocaleString()} ₭` : 'ຄົບແລ້ວ'}</strong>
          </span>
        </div>
      </div>

      <div className="border-t border-slate-100 dark:border-slate-800 my-0.5" />

      {/* Action buttons */}
      <div className="flex flex-col gap-2">
        {onSplitOrder && (
          <button
            type="button"
            onClick={() => { onClose(); onSplitOrder(); }}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition-colors border border-indigo-200/70 dark:border-indigo-500/30 shadow-sm cursor-pointer"
          >
            <ScissorsIcon className="w-4 h-4" /> ແຍກອໍເດີ (Split Order)
          </button>
        )}
        {onEdit && (
          <button
            onClick={() => { onClose(); onEdit(); }}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 hover:text-amber-700 dark:hover:text-amber-400 transition-colors border border-amber-100/50 dark:border-amber-500/20 shadow-sm"
          >
            <PencilIcon className="w-4 h-4" /> ແກ້ໄຂລາຍການທັງໝົດ
          </button>
        )}
        <button
          onClick={() => { onClose(); onViewBill(); }}
          className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-slate-700 dark:text-slate-200 bg-teal-50 dark:bg-teal-500/10 hover:bg-teal-100 dark:hover:bg-teal-500/20 hover:text-teal-700 dark:hover:text-teal-400 transition-colors border border-teal-100/50 dark:border-teal-500/20 shadow-sm"
        >
          <EyeIcon className="w-4 h-4" /> ເບິ່ງບິນ
        </button>
        {onDelete && (
          <button
            onClick={() => { onClose(); onDelete(); }}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors border border-rose-100/50 dark:border-rose-500/20 shadow-sm"
          >
            <TrashIcon className="w-4 h-4" /> ລຶບອໍເດີ
          </button>
        )}
      </div>
    </BaseModal>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// ULTRA-FAST ZERO-ALLOCATION ORDER SEARCH MATCHER (Sub-Millisecond Speed)
// ═══════════════════════════════════════════════════════════════════════
