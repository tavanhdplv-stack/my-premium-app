'use client';

import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Phone,
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Lock,
  Store,
  ShieldCheck,
  Mail,
  Send,
  Loader2,
} from 'lucide-react';
import {
  SESSION_KEY,
  SESSION_TTL,
  UserAccount,
  cleanPhoneNumber,
  loginAdminOrStaff,
  verifyExistingAdminSession,
  returnToPrimaryAdminSession,
  sendPasswordResetOtp,
  resetPasswordWithOtp,
} from '@/app/lib/authUtils';
import {
  isEmailIdentifier,
  isValidEmailAddress,
  isValidLoginSecret,
  isValidNewPassword,
  normalizeOtpCode,
} from '@/app/lib/inviteAuthUtils';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { getDefaultPermissionsForRole } from '@/app/lib/staffUtils';
import { setAdminSessionJwt } from '@/app/lib/sessionToken';
import { syncSupabaseRealtimeAuth } from '@/app/lib/supabase';

export type { UserAccount };

interface PhoneAuthProps {
  onUnlocked: (account: UserAccount) => void;
}

const emptySubscribe = () => () => {};
const SERVER_DATE_KEY = 'PreOrder|Admin|Management Suite';
let cachedClientDateKey: string | null = null;
function getClientDateKey() {
  if (cachedClientDateKey) return cachedClientDateKey;
  const now = new Date();
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dd = String(now.getDate()).padStart(2, '0');
  cachedClientDateKey = `${months[now.getMonth()]}|${now.getFullYear()}|${days[now.getDay()]} ${dd} ${months[now.getMonth()]} ${now.getFullYear()}`;
  return cachedClientDateKey;
}
function getServerDateKey() {
  return SERVER_DATE_KEY;
}

export function applySessionToStorage(acc: UserAccount) {
  if (typeof window === 'undefined') return;
  const prevSlug = localStorage.getItem('shopSlug');
  if (prevSlug && prevSlug !== acc.shopSlug) {
    localStorage.removeItem('shopLogo');
  }
  const isStaffAcc = acc.isStaff === true;
  const isAllowedSf = isStaffAcc ? false : acc.shopSlug === 'namfon' ? true : acc.allowStorefront === true;
  const isAllowedChat = isStaffAcc
    ? false
    : acc.shopSlug === 'namfon' || acc.phone === '2055796816'
    ? true
    : acc.allowChatRoom === true;
  const isAllowedStockCatalog = isStaffAcc
    ? false
    : acc.shopSlug === 'namfon' || acc.phone === '2055796816'
    ? true
    : acc.allowStockCatalog === true;

  const isOriginAdmin =
    !isStaffAcc &&
    (acc.shopSlug === 'namfon' ||
      acc.phone === '2055796816' ||
      acc.superAdminOriginPhone === '2055796816');

  const sessionData = {
    phone: acc.phone,
    ...(acc.email ? { email: acc.email } : {}),
    ...(acc.ownerName ? { ownerName: acc.ownerName } : {}),
    shopName: acc.shopName,
    shopSlug: acc.shopSlug,
    allowStorefront: isAllowedSf,
    allowChatRoom: isAllowedChat,
    allowStockCatalog: isAllowedStockCatalog,
    ...(isOriginAdmin ? { superAdminOriginPhone: '2055796816' } : {}),
    ...(isStaffAcc
      ? {
          isStaff: true,
          staffId: acc.staffId,
          staffName: acc.staffName,
          staffRole: acc.staffRole,
          staffPermissions: acc.staffPermissions,
          ownerPhone: acc.ownerPhone,
        }
      : {}),
    ts: Date.now(),
  };

  if (isOriginAdmin) {
    localStorage.setItem('superAdminOriginPhone', '2055796816');
  } else {
    localStorage.removeItem('superAdminOriginPhone');
  }
  if (acc.shopSlug === 'namfon') {
    localStorage.setItem('isSuperAdminSession', 'true');
  } else {
    localStorage.removeItem('isSuperAdminSession');
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));

  if (!isStaffAcc) {
    localStorage.setItem('shopPhone', formatPhoneWithZero(acc.phone));
  } else if (acc.ownerPhone) {
    localStorage.setItem('shopPhone', formatPhoneWithZero(acc.ownerPhone));
  }
  localStorage.setItem('shopName', acc.shopName);
  localStorage.setItem('shopSlug', acc.shopSlug);
  localStorage.setItem('allowStorefront', String(isAllowedSf));
  localStorage.setItem('allowChatRoom', String(isAllowedChat));
  localStorage.setItem('allowStockCatalog', String(isAllowedStockCatalog));
}

export function restoreSavedSessionFromStorage(): UserAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const sessionStr = localStorage.getItem(SESSION_KEY);
    if (!sessionStr) return null;

    const session = JSON.parse(sessionStr);
    const ts = Number(session?.ts || 0);
    if (!session || !session.phone || !Number.isFinite(ts) || Date.now() - ts >= SESSION_TTL) {
      logoutAdmin(false);
      return null;
    }

    const slug = session.shopSlug || 'namfon';
    const isStaffSession = session.isStaff === true;
    const isPrimaryOrigin =
      !isStaffSession &&
      (slug === 'namfon' || session.superAdminOriginPhone === '2055796816');
    if (!isPrimaryOrigin) {
      localStorage.removeItem('superAdminOriginPhone');
    }

    return {
      phone: session.phone,
      ...(session.email ? { email: session.email } : {}),
      ...(session.ownerName ? { ownerName: session.ownerName } : {}),
      shopName: session.shopName || (slug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : 'PreOrder'),
      shopSlug: slug,
      pinHash: '',
      createdAt: session.createdAt || new Date().toISOString(),
      allowStorefront: isStaffSession ? false : slug === 'namfon' ? true : session.allowStorefront === true,
      allowChatRoom: isStaffSession ? false : slug === 'namfon' ? true : session.allowChatRoom === true,
      allowStockCatalog: isStaffSession ? false : slug === 'namfon' ? true : session.allowStockCatalog === true,
      superAdminOriginPhone: isPrimaryOrigin ? '2055796816' : undefined,
      ...(isStaffSession
        ? {
            isStaff: true,
            staffId: session.staffId,
            staffName: session.staffName || 'ພະນັກງານ',
            staffRole: session.staffRole || 'sales',
            staffPermissions:
              session.staffPermissions || getDefaultPermissionsForRole(session.staffRole || 'sales'),
            ownerPhone: session.ownerPhone,
          }
        : {}),
    };
  } catch {
    logoutAdmin(false);
    return null;
  }
}

export default function PhoneAuth({ onUnlocked }: PhoneAuthProps) {
  const [mode, setMode] = useState<'login' | 'forgot'>('login');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [shake, setShake] = useState(false);

  // Forgot Password via Gmail OTP state
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [sendingResetOtp, setSendingResetOtp] = useState(false);
  const [resetOtpCooldown, setResetOtpCooldown] = useState(0);
  const [resetOtpSent, setResetOtpSent] = useState(false);

  const dateKey = useSyncExternalStore(emptySubscribe, getClientDateKey, getServerDateKey);
  const [dateMonth, dateYear, dateFull] = dateKey.split('|');
  const dateInfo = { month: dateMonth, year: dateYear, fullDate: dateFull };

  const loginPhoneRef = useRef<HTMLInputElement>(null);
  const onUnlockedRef = useRef(onUnlocked);
  useEffect(() => {
    onUnlockedRef.current = onUnlocked;
  }, [onUnlocked]);

  useEffect(() => {
    if (resetOtpCooldown <= 0) return;
    const timer = setInterval(() => {
      setResetOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resetOtpCooldown]);

  // Restore saved session on mount & verify in background (runs ONCE on mount — never steals focus on re-renders)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const optimisticAcc = restoreSavedSessionFromStorage();
    if (optimisticAcc) {
      onUnlockedRef.current(optimisticAcc);
      verifyExistingAdminSession()
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            logoutAdmin();
            return;
          }
          if (res.account) {
            applySessionToStorage(res.account);
            onUnlockedRef.current(res.account);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    // Only auto-focus phone field on desktop when the user hasn't already focused another element
    const isCoarsePointer =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const focusTimer = isCoarsePointer
      ? null
      : setTimeout(() => {
          const active = document.activeElement;
          if (!active || active === document.body) {
            loginPhoneRef.current?.focus();
          }
        }, 150);
    return () => {
      cancelled = true;
      if (focusTimer) clearTimeout(focusTimer);
    };
  }, []);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  // ─────────────────── HANDLE LOGIN ───────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    const rawId = loginPhone.trim();
    const isEmail = isEmailIdentifier(rawId);
    if (isEmail) {
      if (!isValidEmailAddress(rawId)) {
        setError('ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ');
        triggerShake();
        return;
      }
    } else {
      const clean = cleanPhoneNumber(rawId);
      if (!clean || clean.length < 8) {
        setError('ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)');
        triggerShake();
        return;
      }
    }

    if (!isValidLoginSecret(loginPin)) {
      setError('ກະລຸນາໃສ່ລະຫັດຜ່ານ (ຢ່າງໜ້ອຍ 6 ຕົວ) ຫຼື PIN 4-6 ຕົວເລກ');
      triggerShake();
      return;
    }

    setLoading(true);
    try {
      const res = await loginAdminOrStaff(rawId, loginPin);
      if (!res.success || !res.account) {
        setError(res.error || 'ລະຫັດຜ່ານ ຫຼື PIN ບໍ່ຖືກຕ້ອງ!');
        setLoginPin('');
        triggerShake();
        return;
      }

      applySessionToStorage(res.account);
      onUnlocked(res.account);
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການເຂົ້າສູ່ລະບົບ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────── HANDLE FORGOT PASSWORD OTP ───────────────────
  const handleSendResetOtp = async () => {
    setError('');
    setInfoMsg('');
    if (!isValidEmailAddress(resetEmail)) {
      setError('ກະລຸນາໃສ່ອີເມວ Gmail ທີ່ໃຊ້ສະໝັກໃຫ້ຖືກຕ້ອງ');
      triggerShake();
      return;
    }
    setSendingResetOtp(true);
    try {
      const res = await sendPasswordResetOtp(resetEmail);
      if (!res.success) {
        setError(res.error || 'ສົ່ງລະຫັດ OTP ບໍ່ສຳເລັດ');
        triggerShake();
        return;
      }
      setResetOtpSent(true);
      setResetOtpCooldown(res.cooldownSec || 60);
      setInfoMsg(`ສົ່ງລະຫັດ OTP 6 ຕົວເລກໄປທີ່ ${resetEmail.trim().toLowerCase()} ແລ້ວ`);
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການສົ່ງ OTP');
    } finally {
      setSendingResetOtp(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');

    if (!isValidEmailAddress(resetEmail)) {
      setError('ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ');
      triggerShake();
      return;
    }
    if (normalizeOtpCode(resetOtp).length !== 6) {
      setError('ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກຈາກ Gmail');
      triggerShake();
      return;
    }
    if (!isValidNewPassword(resetNewPass)) {
      setError('ລະຫັດຜ່ານໃໝ່ຕ້ອງມີ 6-64 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ');
      triggerShake();
      return;
    }
    if (resetNewPass !== resetConfirmPass) {
      setError('ລະຫັດຜ່ານໃໝ່ ແລະ ຢືນຢັນລະຫັດຜ່ານບໍ່ກົງກັນ');
      triggerShake();
      return;
    }

    setLoading(true);
    try {
      const res = await resetPasswordWithOtp({
        email: resetEmail,
        otp: resetOtp,
        newPassword: resetNewPass,
      });
      if (!res.success) {
        setError(res.error || 'ຕັ້ງລະຫັດຜ່ານໃໝ່ບໍ່ສຳເລັດ');
        triggerShake();
        return;
      }
      if (res.phone) {
        setLoginPhone(formatPhoneWithZero(res.phone));
      }
      setLoginPin('');
      setResetOtp('');
      setResetNewPass('');
      setResetConfirmPass('');
      setResetOtpSent(false);
      setMode('login');
      setInfoMsg(res.message || 'ຕັ້ງລະຫັດຜ່ານໃໝ່ສຳເລັດແລ້ວ! ກະລຸນາເຂົ້າສູ່ລະບົບ');
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການຕັ້ງລະຫັດຜ່ານໃໝ່');
    } finally {
      setLoading(false);
    }
  };

  const idReady = isEmailIdentifier(loginPhone)
    ? isValidEmailAddress(loginPhone)
    : cleanPhoneNumber(loginPhone).length >= 8;
  const canSubmit = !loading && idReady && isValidLoginSecret(loginPin);

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6"
      style={{
        background:
          'linear-gradient(168deg, #f7fbf9 0%, #eaf5f0 32%, #d7eee4 64%, #c2e3d6 100%)',
      }}
    >
      {/* ─── MODERN JAPANESE "KYOTO MORNING MIST" BACKDROP ─── */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {/* Subtle Washi paper micro-dot grain */}
        <div
          className="absolute inset-0 opacity-[0.28]"
          style={{
            backgroundImage: 'radial-gradient(rgba(15, 118, 110, 0.14) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />

        {/* Luminous soft morning sun disc (upper-right Zen balance) */}
        <div
          className="absolute -top-16 right-[-40px] sm:right-[10%] w-[260px] h-[260px] sm:w-[360px] sm:h-[360px] rounded-full opacity-90"
          style={{
            background:
              'radial-gradient(circle at 42% 42%, rgba(255,255,255,0.95) 0%, rgba(236,253,245,0.72) 45%, rgba(167,243,208,0.22) 72%, transparent 100%)',
          }}
        />

        {/* Soft ambient jade mist behind center card */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] sm:w-[540px] sm:h-[540px] rounded-full blur-3xl opacity-65"
          style={{
            background:
              'radial-gradient(circle, rgba(94, 234, 212, 0.28) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 72%)',
          }}
        />

        {/* Delicate Japanese ink-wash layered mountain ridges */}
        <svg
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 w-full h-[230px] sm:h-[300px]"
        >
          <defs>
            <linearGradient id="jpMountFar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#86c5b3" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#bce3d6" stopOpacity="0.12" />
            </linearGradient>
            <linearGradient id="jpMountMid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5da895" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#a7d7c8" stopOpacity="0.16" />
            </linearGradient>
            <linearGradient id="jpMountNear" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2f8574" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1f6357" stopOpacity="0.10" />
            </linearGradient>
          </defs>
          {/* Far serene ridge */}
          <path
            d="M0,210 Q180,120 380,175 T780,140 T1180,170 T1440,130 L1440,360 L0,360 Z"
            fill="url(#jpMountFar)"
          />
          {/* Mid misty ridge */}
          <path
            d="M0,255 Q240,180 510,225 T1020,195 T1440,220 L1440,360 L0,360 Z"
            fill="url(#jpMountMid)"
          />
          {/* Near calm ridge */}
          <path
            d="M0,305 Q320,255 680,285 T1440,268 L1440,360 L0,360 Z"
            fill="url(#jpMountNear)"
          />
        </svg>

        {/* Minimalist Japanese circular Enso-inspired subtle ring accent */}
        <div className="hidden sm:block absolute left-[8%] bottom-[12%] w-44 h-44 rounded-full border border-teal-700/[0.08]" />
        <div className="hidden sm:block absolute right-[12%] top-[14%] w-28 h-28 rounded-full border border-emerald-700/[0.08]" />
      </div>

      {/* ─── MODERN JAPANESE ZEN GLASS COMPOSITION ─── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        className="relative z-10 w-full max-w-[400px] md:max-w-[760px] flex flex-col md:flex-row items-stretch justify-center gap-4 my-auto"
      >
        {/* LEFT COLUMN: Frosted Washi Login Card + Clean Suite Strip */}
        <div className="w-full md:w-[400px] flex flex-col gap-3 shrink-0">
          {/* ── FROSTED WASHI GLASS LOGIN / FORGOT CARD ── */}
          <motion.div
            animate={shake ? { x: [-8, 8, -6, 6, -4, 4, 0] } : {}}
            transition={{ duration: 0.4 }}
            className="relative overflow-hidden rounded-[28px] p-6 sm:p-7 text-slate-900"
            style={{
              background:
                'linear-gradient(155deg, rgba(255,255,255,0.88) 0%, rgba(248,252,250,0.82) 55%, rgba(240,249,245,0.78) 100%)',
              backdropFilter: 'blur(24px) saturate(160%)',
              WebkitBackdropFilter: 'blur(24px) saturate(160%)',
              border: '1px solid rgba(255,255,255,0.92)',
              boxShadow:
                '0 22px 54px -14px rgba(15, 76, 65, 0.14), 0 4px 16px -4px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255,255,255,0.95)',
            }}
          >
            {/* Delicate Japanese top hairline accent */}
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-400 via-emerald-500 to-teal-300 opacity-85" />

            {/* Top minimalist meta bar */}
            <div className="relative flex items-center justify-between mb-6 pt-0.5">
              {mode === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800 hover:text-teal-950 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>ກັບໄປໜ້າເຂົ້າລະບົບ</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.55)]" />
                  <span className="text-[11.5px] font-bold tracking-wider uppercase text-teal-800/80">
                    PreOrder.app
                  </span>
                </div>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50/90 border border-teal-200/70 text-[10.5px] font-bold text-teal-700">
                <Lock className="w-3 h-3" />
                <span>Store Portal</span>
              </span>
            </div>

            {/* Brand Emblem + Heading */}
            <div className="relative flex items-center gap-3.5 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-teal-600/20 ring-4 ring-teal-50 shrink-0">
                {mode === 'login' ? (
                  <Store className="w-5.5 h-5.5 stroke-[2.1]" />
                ) : (
                  <Mail className="w-5.5 h-5.5 stroke-[2.1]" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-[24px] sm:text-[26px] font-black tracking-tight text-slate-900 leading-normal py-0.5">
                  {mode === 'login' ? 'ເຂົ້າສູ່ລະບົບ' : 'ລືມລະຫັດຜ່ານ'}
                </h1>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {mode === 'login'
                    ? 'ລະບົບຈັດການອໍເດີ & ຮ້ານຄ້າ'
                    : 'ຢືນຢັນ Gmail ຮັບ OTP ເພື່ອຕັ້ງລະຫັດໃໝ່'}
                </p>
              </div>
            </div>

            {/* Error / Info Alerts */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  key="auth-error"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="relative text-xs font-bold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-2xl py-2.5 px-3.5 mb-4 text-center leading-relaxed shadow-2xs"
                >
                  {error}
                </motion.div>
              )}
              {infoMsg && !error && (
                <motion.div
                  key="auth-info"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="relative text-xs font-bold text-emerald-800 bg-emerald-50/95 border border-emerald-200 rounded-2xl py-2.5 px-3.5 mb-4 text-center leading-relaxed shadow-2xs"
                >
                  {infoMsg}
                </motion.div>
              )}
            </AnimatePresence>

            {mode === 'login' ? (
              /* ────────────────── LOGIN FORM ────────────────── */
              <form onSubmit={handleLogin} className="relative space-y-3.5">
                {/* Phone or Gmail Input */}
                <div className="space-y-1.5">
                  <label htmlFor="login-identifier" className="block text-[11px] font-bold text-slate-500 pl-1">
                    ເບີໂທລະສັບ ຫຼື Gmail
                  </label>
                  <div className="relative flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      {isEmailIdentifier(loginPhone) ? <Mail className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
                    </div>
                    <input
                      id="login-identifier"
                      name="username"
                      ref={loginPhoneRef}
                      type="text"
                      value={loginPhone}
                      onChange={(e) => {
                        setLoginPhone(e.target.value);
                        setError('');
                      }}
                      placeholder="020 xxxx xxxx ຫຼື Gmail"
                      aria-label="ເບີໂທລະສັບ ຫຼື Gmail"
                      autoComplete="username"
                      className="w-full select-text bg-transparent px-3 py-1.5 text-[15px] text-slate-900 font-semibold placeholder-slate-400 outline-none"
                    />
                  </div>
                </div>

                {/* Password or PIN Input */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <label htmlFor="login-secret" className="block text-[11px] font-bold text-slate-500">
                      ລະຫັດຜ່ານ ຫຼື PIN
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                        setInfoMsg('');
                        if (isEmailIdentifier(loginPhone)) {
                          setResetEmail(loginPhone.trim());
                        }
                      }}
                      className="text-[11px] font-bold text-teal-700 hover:text-teal-900 hover:underline cursor-pointer"
                    >
                      ລືມລະຫັດຜ່ານ?
                    </button>
                  </div>
                  <div className="relative flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      id="login-secret"
                      name="password"
                      type={showPin ? 'text' : 'password'}
                      maxLength={64}
                      value={loginPin}
                      onChange={(e) => {
                        setLoginPin(e.target.value);
                        setError('');
                      }}
                      placeholder="ລະຫັດຜ່ານ ຫຼື PIN"
                      aria-label="ລະຫັດຜ່ານ ຫຼື PIN"
                      autoComplete="current-password"
                      className="w-full select-text bg-transparent px-3 py-1.5 text-[15px] text-slate-900 font-bold placeholder:font-medium placeholder:text-sm placeholder-slate-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'ເຊື່ອງລະຫັດຜ່ານ' : 'ສະແດງລະຫັດຜ່ານ'}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100/90 hover:bg-teal-50 text-[11px] font-bold text-slate-600 hover:text-teal-700 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showPin ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                    </button>
                  </div>
                </div>

                {/* Clean Full-Width Unified Submit Button */}
                <div className="pt-2">
                  <motion.button
                    whileTap={canSubmit ? { scale: 0.98 } : undefined}
                    type="submit"
                    disabled={!canSubmit}
                    aria-label="ເຂົ້າສູ່ລະບົບ"
                    className="group w-full h-12 px-5 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-500 hover:from-teal-700 hover:via-emerald-700 hover:to-teal-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        <span>ກຳລັງເຂົ້າສູ່ລະບົບ...</span>
                      </>
                    ) : (
                      <>
                        <span>ເຂົ້າສູ່ລະບົບ</span>
                        <ArrowRight className="w-4 h-4 stroke-[2.5] transition-transform duration-200 group-hover:translate-x-1" />
                      </>
                    )}
                  </motion.button>
                </div>
              </form>
            ) : (
              /* ────────────────── FORGOT PASSWORD VIA GMAIL OTP ────────────────── */
              <form onSubmit={handleResetPassword} className="relative space-y-3">
                {/* Gmail + Send OTP */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-500 pl-1">
                    ອີເມວ Gmail ທີ່ໃຊ້ສະໝັກ
                  </label>
                  <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 gap-1.5 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      inputMode="email"
                      value={resetEmail}
                      onChange={(e) => {
                        setResetEmail(e.target.value);
                        setError('');
                      }}
                      placeholder="example@gmail.com"
                      className="w-full bg-transparent px-2 py-1 text-slate-900 font-semibold placeholder-slate-400 outline-none min-w-0"
                      required
                    />
                    <button
                      type="button"
                      onClick={handleSendResetOtp}
                      disabled={sendingResetOtp || resetOtpCooldown > 0 || !isValidEmailAddress(resetEmail)}
                      className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-45 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                    >
                      {sendingResetOtp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      <span>
                        {resetOtpCooldown > 0 ? `${resetOtpCooldown}s` : resetOtpSent ? 'ສົ່ງໃໝ່' : 'ສົ່ງ OTP'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* OTP 6 digits */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-500 pl-1">
                    ລະຫັດ OTP 6 ຕົວເລກຈາກ Gmail
                  </label>
                  <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={resetOtp}
                      onChange={(e) => {
                        setResetOtp(normalizeOtpCode(e.target.value));
                        setError('');
                      }}
                      placeholder="000000"
                      className="w-full bg-transparent px-3 py-1 text-slate-900 font-mono font-bold tracking-[0.28em] placeholder:tracking-normal placeholder:font-sans placeholder:font-medium placeholder-slate-400 outline-none"
                      required
                    />
                  </div>
                </div>

                {/* New Password */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-500 pl-1">
                    ລະຫັດຜ່ານໃໝ່ (ຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ)
                  </label>
                  <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      type={showResetPass ? 'text' : 'password'}
                      maxLength={64}
                      value={resetNewPass}
                      onChange={(e) => {
                        setResetNewPass(e.target.value);
                        setError('');
                      }}
                      placeholder="ຕັ້ງລະຫັດຜ່ານໃໝ່"
                      autoComplete="new-password"
                      className="w-full bg-transparent px-3 py-1 text-slate-900 font-semibold placeholder-slate-400 outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPass((v) => !v)}
                      className="px-2.5 py-1 rounded-xl bg-slate-100/90 hover:bg-teal-50 text-[11px] font-bold text-slate-600 hover:text-teal-700 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      {showResetPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showResetPass ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                  <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <input
                    type={showResetPass ? 'text' : 'password'}
                    maxLength={64}
                    value={resetConfirmPass}
                    onChange={(e) => {
                      setResetConfirmPass(e.target.value);
                      setError('');
                    }}
                    placeholder="ຢືນຢັນລະຫັດຜ່ານໃໝ່ອີກຄັ້ງ"
                    autoComplete="new-password"
                    className="w-full bg-transparent px-3 py-1 text-slate-900 font-semibold placeholder-slate-400 outline-none"
                    required
                  />
                </div>

                <div className="pt-1.5">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={loading}
                    className="group w-full h-12 px-5 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-500 hover:from-teal-700 hover:via-emerald-700 hover:to-teal-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-45"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>ກຳລັງບັນທຶກລະຫັດໃໝ່...</span>
                      </>
                    ) : (
                      <>
                        <span>ຢືນຢັນຕັ້ງລະຫັດຜ່ານໃໝ່</span>
                        <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                      </>
                    )}
                  </motion.button>
                </div>
              </form>
            )}

            {/* Calm Centered Notice & Security Footer */}
            <div className="relative mt-5 pt-4 border-t border-slate-200/70 space-y-1.5 text-center">
              <p className="text-[11px] leading-relaxed text-slate-500 font-medium">
                ສະຫງວນສິດສະເພາະເຈົ້າຂອງຮ້ານ ແລະ ພະນັກງານທີ່ລົງທະບຽນໄວ້ເທົ່ານັ້ນ
              </p>
              <div className="inline-flex items-center justify-center gap-1.5 text-[10.5px] font-semibold text-teal-700/80">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Protected by PreOrder Session Auth</span>
              </div>
            </div>
          </motion.div>

          {/* ── SOFT WASHI SUITE STRIP (Harmonized with Theme) ── */}
          <div
            className="rounded-2xl px-5 py-3.5 text-slate-800 border border-white/85 shadow-[0_10px_28px_-10px_rgba(15,76,65,0.12)] flex items-center justify-between gap-3"
            style={{
              background: 'rgba(255, 255, 255, 0.72)',
              backdropFilter: 'blur(18px)',
              WebkitBackdropFilter: 'blur(18px)',
            }}
          >
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold tracking-tight text-slate-900">
                PreOrder Suite
              </h2>
              <p className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">
                ອໍເດີ · ສະຕັອກ · ປຣິ້ນບິນ · COD
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10.5px] font-bold text-emerald-700 shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Multi-Shop</span>
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN (Desktop md+): Japanese Zen Minimalist Editorial Card */}
        <div
          className="hidden md:flex relative w-[330px] rounded-[28px] overflow-hidden text-slate-900 shadow-[0_22px_54px_-14px_rgba(15,76,65,0.14)] border border-white/90"
          style={{
            background:
              'linear-gradient(155deg, rgba(255,255,255,0.84) 0%, rgba(235,248,243,0.78) 100%)',
            backdropFilter: 'blur(24px)',
            WebkitBackdropFilter: 'blur(24px)',
          }}
        >
          {/* Serene matcha-jade orb accent */}
          <div
            className="pointer-events-none absolute -right-10 top-1/2 -translate-y-1/2 w-[180px] h-[180px] rounded-full opacity-80"
            style={{
              background:
                'radial-gradient(circle at 35% 32%, #ecfdf5 0%, #99f6e4 38%, #2dd4bf 75%, #0d9488 100%)',
              boxShadow: '0 18px 40px rgba(13, 148, 136, 0.22)',
            }}
          />

          {/* Left translucent frosted column */}
          <div
            className="relative z-10 w-[62%] h-full p-6 flex flex-col justify-between border-r border-white/80"
            style={{
              background:
                'linear-gradient(165deg, rgba(255,255,255,0.78) 0%, rgba(240,253,250,0.55) 100%)',
              backdropFilter: 'blur(20px)',
              WebkitBackdropFilter: 'blur(20px)',
            }}
          >
            <div>
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-[0.2em] text-teal-700/70 mb-2">
                Workspace
              </span>
              <div className="text-[38px] font-black leading-none tracking-tight text-slate-900">
                {dateInfo.month}
              </div>
              <div className="text-[32px] font-light leading-tight tracking-tight text-teal-700/45">
                {dateInfo.year}
              </div>
            </div>

            <div className="space-y-1 text-[11px] font-medium text-slate-600">
              <p className="font-extrabold text-slate-900">ລະບົບຫຼັງບ້ານ</p>
              <p>{dateInfo.fullDate}</p>
              <p className="text-slate-400">PreOrder Management</p>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center text-[10px] font-black shadow-sm">
                PO
              </div>
              <span className="text-[11px] font-bold text-slate-800">Namfon.shop</span>
            </div>
          </div>

          {/* Right clean airy column */}
          <div className="relative z-10 flex-1 p-6 flex flex-col justify-between items-end text-right">
            <div className="text-[11px] font-semibold text-teal-900/70 leading-relaxed">
              Modern
              <br />
              Zen UI
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 border border-teal-200/80 text-teal-800 text-[10.5px] font-extrabold shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Ready</span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

// Global logout function
export function logoutAdmin(reload = true) {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
  setAdminSessionJwt(null);
  syncSupabaseRealtimeAuth(null);
  localStorage.removeItem('admin_pin_unlocked');
  localStorage.removeItem('shopName');
  localStorage.removeItem('shopPhone');
  localStorage.removeItem('shopLogo');
  localStorage.removeItem('shopSlug');
  localStorage.removeItem('allowStorefront');
  localStorage.removeItem('allowChatRoom');
  localStorage.removeItem('isSuperAdminSession');
  localStorage.removeItem('superAdminOriginPhone');
  if (reload) {
    window.location.reload();
  }
}

// Global function to return back to Super Admin (Namfon) account via verified server JWT exchange
export async function returnToPrimaryAdmin() {
  if (typeof window === 'undefined') return;
  const res = await returnToPrimaryAdminSession();
  if (!res.success || !res.account) {
    logoutAdmin();
    return;
  }
  applySessionToStorage(res.account);
  window.location.reload();
}
