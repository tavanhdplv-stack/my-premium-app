'use client';

import React, { useState } from 'react';
import {
  Store,
  Phone,
  Mail,
  KeyRound,
  ShieldCheck,
  Pencil,
  Check,
  X,
  Copy,
  Camera,
  Loader2,
  Eye,
  EyeOff,
  Save,
  User,
  Calendar,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { needsAccountSecurityUpgrade } from '@/app/lib/authUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { copyToClipboard } from '@/app/lib/clipboard';
import { inputCls } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

type EditSection = null | 'shopName' | 'phone' | 'password';

export function SettingsAccountProfileTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    currentUser,
    shopName,
    setShopName,
    shopLogo,
    shopPhone,
    shopSlug,
    currentPhone,
    uploadingAvatar,
    avatarInputRef,
    handleQuickAvatarUpload,
    savingSection,
    handleSaveShopInfo,
    oldPin,
    setOldPin,
    newPin,
    setNewPin,
    confirmNewPin,
    setConfirmNewPin,
    newPhoneInput,
    setNewPhoneInput,
    phonePinVerify,
    setPhonePinVerify,
    securityLoading,
    securityMessage,
    handleChangePin,
    handleChangePhone,
    showToast,
  } = ctx;

  const [editing, setEditing] = useState<EditSection>(null);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [showPwd, setShowPwd] = useState(false);

  if (activeTab !== 'profile') return null;

  const displayPhone = formatPhoneWithZero(currentPhone || currentUser?.phone || shopPhone) || '-';
  const displayEmail = (currentUser?.email || '').trim();
  const displayOwner = (currentUser?.ownerName || '').trim();
  const needsUpgrade = needsAccountSecurityUpgrade(currentUser);
  const openSecurityUpgrade = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open_account_security_upgrade'));
    }
  };
  const createdDateStr = (() => {
    if (!currentUser?.createdAt) return '';
    try {
      const d = new Date(currentUser.createdAt);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleDateString('lo-LA', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  })();

  const handleCopy = async (text: string, key: string, label: string) => {
    if (!text || text === '-') return;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      showToast('success', `ຄັດລອກ ${label} ແລ້ວ`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
    }
  };

  const toggleEdit = (section: EditSection) => {
    setEditing((prev) => (prev === section ? null : section));
  };

  const onSaveShopName = async () => {
    await handleSaveShopInfo();
    setEditing(null);
  };

  return (
    <div className="space-y-4 max-w-xl mx-auto">
      {/* ── 1. Compact Verified Identity Hero Card ── */}
      <div className="bg-white dark:bg-[#152038] rounded-3xl border border-slate-200/75 dark:border-white/10 shadow-[0_4px_20px_-6px_rgba(15,23,42,0.08)] p-5 flex items-center gap-4">
        <div className="relative shrink-0">
          <div className="w-18 h-18 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 border-2 border-white dark:border-slate-700 shadow-md overflow-hidden flex items-center justify-center">
            {shopLogo ? (
              <img src={shopLogo} alt={shopName} className="w-full h-full object-cover" />
            ) : (
              <Store className="w-8 h-8 text-white" />
            )}
            {uploadingAvatar && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-white" />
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
            className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-[#152038] cursor-pointer active:scale-90 transition-transform"
            title="ປ່ຽນຮູບໂປຣໄຟລ໌"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {shopName || 'PreOrder'}
            </h2>
            {needsUpgrade ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10.5px] font-extrabold shrink-0">
                <AlertTriangle className="w-3 h-3" />
                <span>ຍັງບໍ່ໄດ້ຢືນຢັນ Gmail</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-extrabold shrink-0">
                <ShieldCheck className="w-3 h-3" />
                <span>ຢືນຢັນຕົວຕົນແລ້ວ</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
              @{shopSlug || 'namfon'}
            </span>
            {createdDateStr && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium">
                <Calendar className="w-3 h-3" />
                <span>ສະໝັກ {createdDateStr}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Legacy Account Security Upgrade Callout (when Gmail or owner name not yet registered) */}
      {needsUpgrade && (
        <div className="rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 p-4 text-white shadow-md shadow-teal-600/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/18 backdrop-blur-sm ring-1 ring-white/25 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-[13.5px] font-black leading-snug">
                ຍົກລະດັບຄວາມປອດໄພບັນຊີ
              </div>
              <div className="text-[11px] text-emerald-50/90 leading-snug">
                ຜູກ Gmail OTP & ຊື່ເຈົ້າຂອງ (ຂໍ້ມູນເດີມຢູ່ຄົບ 100%)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={openSecurityUpgrade}
            className="h-9 px-3.5 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-xs font-black inline-flex items-center gap-1 shrink-0 shadow-xs cursor-pointer transition-colors"
          >
            <span>ອັບເດດ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline feedback banner for security updates */}
      {securityMessage.text && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold text-center border ${
            securityMessage.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
          }`}
        >
          {securityMessage.text}
        </div>
      )}

      {/* ── 2. Unified Account Info & Inline Edit Card ── */}
      <div className="bg-white dark:bg-[#152038] rounded-3xl border border-slate-200/75 dark:border-white/10 shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
        {/* Row 1: Shop Name (Editable inline) */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Store className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-400 block">ຊື່ຮ້ານຄ້າ</span>
                <span className="text-[14.5px] font-extrabold text-slate-900 dark:text-white truncate block">
                  {shopName || '—'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleEdit('shopName')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                editing === 'shopName'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  : 'bg-teal-500/10 hover:bg-teal-500/20 text-teal-700 dark:text-teal-300'
              }`}
            >
              {editing === 'shopName' ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              <span>{editing === 'shopName' ? 'ຍົກເລີກ' : 'ແກ້ໄຂ'}</span>
            </button>
          </div>

          {editing === 'shopName' && (
            <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="ປ້ອນຊື່ຮ້ານຄ້າ..."
                className={`${inputCls} flex-1`}
              />
              <button
                type="button"
                disabled={savingSection === 'shop' || !shopName.trim()}
                onClick={onSaveShopName}
                className="h-11 px-4 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:brightness-105 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
              >
                {savingSection === 'shop' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>ບັນທຶກ</span>
              </button>
            </div>
          )}
        </div>

        {/* Optional Owner Name Row (shown cleanly if registered) */}
        {displayOwner && (
          <div className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <User className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-400 block">ເຈົ້າຂອງຮ້ານ</span>
                <span className="text-[14.5px] font-extrabold text-slate-900 dark:text-white truncate block">
                  {displayOwner}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Row 2: Phone Number (Editable inline) */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Phone className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-400 block">ເບີໂທລະສັບ</span>
                <button
                  type="button"
                  onClick={() => handleCopy(displayPhone, 'phone', displayPhone)}
                  className="inline-flex items-center gap-1.5 text-[14.5px] font-mono font-extrabold text-slate-900 dark:text-white hover:text-emerald-600 transition-colors cursor-pointer"
                >
                  <span>{displayPhone}</span>
                  {copiedKey === 'phone' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-400" />
                  )}
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleEdit('phone')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                editing === 'phone'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {editing === 'phone' ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              <span>{editing === 'phone' ? 'ຍົກເລີກ' : 'ປ່ຽນເບີ'}</span>
            </button>
          </div>

          {editing === 'phone' && (
            <form
              onSubmit={async (e) => {
                await handleChangePhone(e);
              }}
              className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  inputMode="tel"
                  value={newPhoneInput}
                  onChange={(e) => setNewPhoneInput(e.target.value)}
                  placeholder="ເບີໂທໃໝ່ (020 xxxx xxxx)"
                  className={`${inputCls} font-mono`}
                />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={phonePinVerify}
                  onChange={(e) => setPhonePinVerify(e.target.value)}
                  placeholder="ຢືນຢັນດ້ວຍລະຫັດຜ່ານປັດຈຸບັນ"
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={securityLoading || newPhoneInput.trim().length < 8 || !phonePinVerify}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {securityLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>ບັນທຶກເບີໂທໃໝ່</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Row 3: Gmail */}
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Mail className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold text-slate-400 block">Gmail ທີ່ສະໝັກ</span>
              <span className="text-[14px] font-bold text-slate-900 dark:text-white truncate block">
                {displayEmail || <span className="text-slate-400 font-medium">ຍັງບໍ່ໄດ້ຜູກ Gmail</span>}
              </span>
            </div>
          </div>
          {displayEmail ? (
            <button
              type="button"
              onClick={() => handleCopy(displayEmail, 'email', 'Gmail')}
              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
              title="ຄັດລອກ Gmail"
            >
              {copiedKey === 'email' ? (
                <Check className="w-4 h-4 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={openSecurityUpgrade}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold cursor-pointer shrink-0 transition-colors"
            >
              ຜູກ Gmail
            </button>
          )}
        </div>

        {/* Row 4: Password / PIN (Editable inline) */}
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <KeyRound className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold text-slate-400 block">ລະຫັດຜ່ານ / PIN</span>
                <span className="text-[14px] font-mono font-bold text-slate-700 dark:text-slate-200 tracking-widest block">
                  ••••••••
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => toggleEdit('password')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                editing === 'password'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  : 'bg-violet-500/10 hover:bg-violet-500/20 text-violet-700 dark:text-violet-300'
              }`}
            >
              {editing === 'password' ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
              <span>{editing === 'password' ? 'ຍົກເລີກ' : 'ປ່ຽນລະຫັດ'}</span>
            </button>
          </div>

          {editing === 'password' && (
            <form
              onSubmit={async (e) => {
                await handleChangePin(e);
              }}
              className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={oldPin}
                  onChange={(e) => setOldPin(e.target.value)}
                  placeholder="ລະຫັດປັດຈຸບັນ"
                  className={inputCls}
                />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="ລະຫັດໃໝ່ (4-6 ຕົວເລກ ຫຼື 6+ ຕົວ)"
                  className={inputCls}
                />
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={confirmNewPin}
                  onChange={(e) => setConfirmNewPin(e.target.value)}
                  placeholder="ຢືນຢັນລະຫັດໃໝ່"
                  className={inputCls}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 inline-flex items-center gap-1 cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showPwd ? 'ເຊື່ອງລະຫັດ' : 'ສະແດງລະຫັດ'}</span>
                </button>
                <button
                  type="submit"
                  disabled={securityLoading || !oldPin || newPin.length < 4 || newPin !== confirmNewPin}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-105 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {securityLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>ບັນທຶກລະຫັດໃໝ່</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
