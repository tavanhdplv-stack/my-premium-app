'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Mail,
  User,
  Store,
  KeyRound,
  Eye,
  EyeOff,
  Send,
  Loader2,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Lock,
  Sparkles,
  Check,
  Database,
} from 'lucide-react';
import { BaseModal } from './BaseModal';
import {
  type UserAccount,
  sendAccountUpgradeOtp,
  verifyAccountUpgradeOtp,
  completeAccountSecurityUpgrade,
} from '@/app/lib/authUtils';
import {
  isValidEmailAddress,
  isValidNewPassword,
  normalizeOtpCode,
} from '@/app/lib/inviteAuthUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';

interface AccountSecurityUpgradeModalProps {
  isOpen: boolean;
  account: UserAccount;
  onClose: () => void;
  onUpgraded: (updatedAccount: UserAccount) => void;
}

type ModalStage = 'intro' | 'step1' | 'step2' | 'step3' | 'done';

export function AccountSecurityUpgradeModal({
  isOpen,
  account,
  onClose,
  onUpgraded,
}: AccountSecurityUpgradeModalProps) {
  const [stage, setStage] = useState<ModalStage>('intro');
  const [ownerName, setOwnerName] = useState(account.ownerName || '');
  const [shopName, setShopName] = useState(account.shopName || '');
  const [email, setEmail] = useState(account.email || '');
  const [otp, setOtp] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  const [changePassword, setChangePassword] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [upgradedAccount, setUpgradedAccount] = useState<UserAccount | null>(null);
  const otpRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOwnerName(account.ownerName || '');
    setShopName(account.shopName || '');
    setEmail(account.email || '');
    setError('');
  }, [isOpen, account.ownerName, account.shopName, account.email]);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const id = setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [otpCooldown]);

  const cleanEmail = email.trim().toLowerCase();
  const displayPhone = formatPhoneWithZero(account.phone) || account.phone;

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (ownerName.trim().length < 2) {
      setError('ກະລຸນາໃສ່ຊື່ເຈົ້າຂອງຮ້ານ (ຢ່າງໜ້ອຍ 2 ຕົວອັກສອນ)');
      return;
    }
    if (shopName.trim().length < 2) {
      setError('ກະລຸນາໃສ່ຊື່ຮ້ານຄ້າ');
      return;
    }
    setStage('step2');
  };

  const handleSendOtp = async () => {
    setError('');
    if (!isValidEmailAddress(cleanEmail)) {
      setError('ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ (ເຊັ່ນ: name@gmail.com)');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await sendAccountUpgradeOtp(cleanEmail);
      if (!res.success) {
        setError(res.error || 'ສົ່ງລະຫັດ OTP ບໍ່ສຳເລັດ');
        return;
      }
      setOtpSentTo(cleanEmail);
      setOtp('');
      setOtpCooldown(res.cooldownSec || 60);
      setTimeout(() => otpRef.current?.focus(), 120);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const code = normalizeOtpCode(otp);
    if (!otpSentTo || otpSentTo !== cleanEmail) {
      setError('ກະລຸນາກົດ "ສົ່ງ OTP" ໄປຫາອີເມວນີ້ກ່ອນ');
      return;
    }
    if (code.length !== 6) {
      setError('ກະລຸນາປ້ອນລະຫັດ OTP 6 ຕົວເລກ');
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await verifyAccountUpgradeOtp(cleanEmail, code);
      if (!res.success) {
        setError(res.error || 'ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ');
        return;
      }
      setStage('step3');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleCompleteUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedPwd = newPassword.trim();
    if (changePassword) {
      if (!isValidNewPassword(trimmedPwd)) {
        setError('ລະຫັດຜ່ານໃໝ່ຕ້ອງມີຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ');
        return;
      }
      if (trimmedPwd !== confirmPassword.trim()) {
        setError('ຢືນຢັນລະຫັດຜ່ານບໍ່ຕົງກັນ');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await completeAccountSecurityUpgrade({
        ownerName: ownerName.trim(),
        shopName: shopName.trim(),
        email: cleanEmail,
        otp: normalizeOtpCode(otp),
        ...(changePassword && trimmedPwd ? { newPassword: trimmedPwd } : {}),
      });
      if (!res.success || !res.account) {
        setError(res.error || 'ອັບເດດຂໍ້ມູນບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່');
        return;
      }
      setUpgradedAccount(res.account);
      onUpgraded(res.account);
      setStage('done');
    } finally {
      setSubmitting(false);
    }
  };

  const stepNum = stage === 'step1' ? 1 : stage === 'step2' ? 2 : stage === 'step3' ? 3 : 0;

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={stage === 'done' ? onClose : onClose}
      maxWidth="max-w-md"
      width="w-[93vw] sm:w-full"
      bodyClassName="p-0 overflow-hidden bg-white dark:bg-[#10192b]"
    >
      <div className="relative overflow-hidden">
        {/* ── Premium Executive Header ── */}
        <div className="relative bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 px-5 pt-6 pb-5 text-white">
          <div className="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="absolute -bottom-10 -left-10 w-32 h-32 rounded-full bg-emerald-300/20 blur-2xl pointer-events-none" />

          <div className="relative flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-white/18 backdrop-blur-md ring-1 ring-white/30 shadow-lg flex items-center justify-center shrink-0">
              {stage === 'done' ? (
                <CheckCircle2 className="w-6 h-6 text-white stroke-[2.4]" />
              ) : (
                <ShieldCheck className="w-6 h-6 text-white stroke-[2.2]" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/18 text-[10px] font-black tracking-wide uppercase ring-1 ring-white/25 mb-1.5">
                <Sparkles className="w-3 h-3" />
                <span>
                  {stage === 'done' ? 'SECURITY UPGRADED' : 'ຍົກລະດັບຄວາມປອດໄພສູງສຸດ'}
                </span>
              </div>
              <h3 className="text-[17px] sm:text-lg font-black leading-snug tracking-tight">
                {stage === 'done'
                  ? 'ຢືນຢັນບັນຊີສຳເລັດແລ້ວ!'
                  : 'ອັບເດດຂໍ້ມູນລົງທະບຽນໃໝ່'}
              </h3>
              <p className="text-[11.5px] text-emerald-50/90 mt-0.5 leading-snug">
                {stage === 'done'
                  ? 'ບັນຊີຂອງທ່ານໄດ້ຮັບການປົກປ້ອງລະດັບສູງສຸດແລ້ວ'
                  : 'ຜູກ Gmail OTP & ຂໍ້ມູນເຈົ້າຂອງຮ້ານໃສ່ບັນຊີເດີມຂອງທ່ານ'}
              </p>
            </div>
          </div>

          {/* Step progress bar during wizard */}
          {stepNum > 0 && (
            <div className="relative mt-4 flex items-center gap-1.5">
              {[
                { n: 1, label: 'ເຈົ້າຂອງ' },
                { n: 2, label: 'Gmail OTP' },
                { n: 3, label: 'ລະຫັດຜ່ານ' },
              ].map((s) => (
                <div key={s.n} className="flex-1 flex flex-col gap-1">
                  <div
                    className={`h-1.5 rounded-full transition-all ${
                      s.n <= stepNum ? 'bg-white shadow-xs' : 'bg-white/25'
                    }`}
                  />
                  <span
                    className={`text-[10px] font-bold text-center ${
                      s.n <= stepNum ? 'text-white' : 'text-white/60'
                    }`}
                  >
                    {s.n}. {s.label}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Modal Body ── */}
        <div className="p-5 space-y-4">
          {/* Existing Data Intact Reassurance Strip (always visible on intro & wizard) */}
          {stage !== 'done' && (
            <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-500/25 px-3.5 py-2.5 flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                <Database className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 text-[11.5px] leading-snug">
                <div className="font-extrabold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5 flex-wrap">
                  <span>{account.shopName}</span>
                  <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-md bg-white/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/30">
                    @{account.shopSlug}
                  </span>
                </div>
                <p className="text-emerald-800/85 dark:text-emerald-300/85 mt-0.5 font-medium">
                  ຂໍ້ມູນເດີມຢູ່ຄົບ 100% — ອໍເດີ, ລູກຄ້າ, ສະຕ໋ອກ ແລະ ຍອດເງິນຍັງຢູ່ຄືເກົ່າ (ບໍ່ໄດ້ສ້າງຮ້ານໃໝ່)
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold text-center">
              {error}
            </div>
          )}

          {/* ── STAGE 0: EXECUTIVE INTRO ── */}
          {stage === 'intro' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-white/10 p-3.5 space-y-2.5 text-xs text-slate-700 dark:text-slate-200 font-semibold">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                  </span>
                  <span>ຢືນຢັນເຈົ້າຂອງບັນຊີດ້ວຍ Gmail (OTP 6 ຫຼັກ)</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-teal-100 dark:bg-teal-500/20 text-teal-600 dark:text-teal-300 flex items-center justify-center shrink-0">
                    <KeyRound className="w-3.5 h-3.5" />
                  </span>
                  <span>ກູ້ຄືນລະຫັດຜ່ານເອງໄດ້ທັນທີເມື່ອລືມລະຫັດ</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-500/20 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <Lock className="w-3.5 h-3.5" />
                  </span>
                  <span>ເຂົ້າສູ່ລະບົບໄດ້ທັງເບີໂທ ແລະ Gmail ຢ່າງປອດໄພ</span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStage('step1');
                  }}
                  className="w-full h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 active:scale-[0.99] text-white text-sm font-black shadow-md shadow-emerald-600/25 inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <span>ອັບເດດຂໍ້ມູນຄວາມປອດໄພດຽວນີ້</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full h-9 rounded-xl text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  ໄວ້ທີຫຼັງ
                </button>
              </div>
            </div>
          )}

          {/* ── STAGE 1: OWNER & SHOP INFO ── */}
          {stage === 'step1' && (
            <form onSubmit={handleStep1Next} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                  ຊື່ເຈົ້າຂອງຮ້ານ <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="ປ້ອນຊື່ເຈົ້າຂອງຮ້ານ..."
                    autoFocus
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                  ຊື່ຮ້ານຄ້າ (ຂໍ້ມູນເດີມ)
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="ຊື່ຮ້ານຄ້າ..."
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-400 font-mono">
                  ເບີໂທບັນຊີເດີມ: {displayPhone}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStage('intro');
                  }}
                  className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ກັບ</span>
                </button>
                <button
                  type="submit"
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 text-white text-sm font-black shadow-md shadow-emerald-600/20 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>ຖັດໄປ · ຢືນຢັນ Gmail</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {/* ── STAGE 2: GMAIL OTP VERIFICATION ── */}
          {stage === 'step2' && (
            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                  Gmail ຂອງທ່ານ <span className="text-rose-500">*</span>
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="example@gmail.com"
                      className="w-full h-11 pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={sendingOtp || otpCooldown > 0 || !isValidEmailAddress(cleanEmail)}
                    onClick={handleSendOtp}
                    className="h-11 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                  >
                    {sendingOtp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>{otpCooldown > 0 ? `${otpCooldown}s` : 'ສົ່ງ OTP'}</span>
                  </button>
                </div>
                {otpSentTo === cleanEmail && (
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>ສົ່ງລະຫັດ 6 ຫຼັກໄປທີ່ {otpSentTo} ແລ້ວ (ກວດເບິ່ງໃນ Inbox ຫຼື Spam)</span>
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300 block">
                  ລະຫັດ OTP 6 ຫຼັກ <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={otpRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(normalizeOtpCode(e.target.value))}
                  placeholder="• • • • • •"
                  className="w-full h-12 px-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-center font-mono text-xl font-black tracking-[0.45em] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStage('step1');
                  }}
                  className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ກັບ</span>
                </button>
                <button
                  type="submit"
                  disabled={verifyingOtp || normalizeOtpCode(otp).length !== 6 || !otpSentTo}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 disabled:opacity-50 text-white text-sm font-black shadow-md shadow-emerald-600/20 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {verifyingOtp ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <span>ຢືນຢັນ OTP</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ── STAGE 3: OPTIONAL STRONG PASSWORD UPGRADE ── */}
          {stage === 'step3' && (
            <form onSubmit={handleCompleteUpgrade} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChangePassword(true);
                    setError('');
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    changePassword
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-black">ຕັ້ງລະຫັດໃໝ່</div>
                  <div className="text-[10.5px] opacity-75">ແນະນຳ (6+ ຕົວ)</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChangePassword(false);
                    setError('');
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    !changePassword
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-black">ໃຊ້ລະຫັດເດີມ</div>
                  <div className="text-[10.5px] opacity-75">ຄົງລະຫັດປັດຈຸບັນ</div>
                </button>
              </div>

              {changePassword && (
                <div className="space-y-2.5">
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPwd ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="ລະຫັດຜ່ານໃໝ່ (ຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ)"
                      className="w-full h-11 pl-10 pr-10 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPwd ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="ຢືນຢັນລະຫັດຜ່ານໃໝ່ອີກຄັ້ງ"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-white/10 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStage('step2');
                  }}
                  className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ກັບ</span>
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 disabled:opacity-50 text-white text-sm font-black shadow-md shadow-emerald-600/25 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>ບັນທຶກ ແລະ ຢືນຢັນບັນຊີ</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* ── STAGE 4: DONE CELEBRATION ── */}
          {stage === 'done' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-white/10 p-3.5 divide-y divide-slate-200/70 dark:divide-white/10 text-xs">
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-slate-500">ຮ້ານຄ້າ (ເດີມ)</span>
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    {upgradedAccount?.shopName || shopName} (@{upgradedAccount?.shopSlug || account.shopSlug})
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-slate-500">ເຈົ້າຂອງຮ້ານ</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {upgradedAccount?.ownerName || ownerName}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <span className="text-slate-500">Gmail ທີ່ຢືນຢັນແລ້ວ</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {upgradedAccount?.email || cleanEmail}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full h-11 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 text-white text-sm font-black shadow-md shadow-emerald-600/25 cursor-pointer"
              >
                ເຂົ້າໃຊ້ງານຕໍ່
              </button>
            </div>
          )}
        </div>
      </div>
    </BaseModal>
  );
}
