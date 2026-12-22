'use client';

import React, { useState, useEffect, useRef, useSyncExternalStore } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, KeyRound, Eye, EyeOff, ArrowRight, Lock, Store, ShieldCheck } from 'lucide-react';
import {
  SESSION_KEY,
  SESSION_TTL,
  UserAccount,
  cleanPhoneNumber,
  loginAdminOrStaff,
  verifyExistingAdminSession,
  returnToPrimaryAdminSession,
} from '@/app/lib/authUtils';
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

  const isOriginAdmin =
    !isStaffAcc &&
    (acc.shopSlug === 'namfon' ||
      acc.phone === '2055796816' ||
      acc.superAdminOriginPhone === '2055796816' ||
      localStorage.getItem('superAdminOriginPhone') === '2055796816');

  const sessionData = {
    phone: acc.phone,
    shopName: acc.shopName,
    shopSlug: acc.shopSlug,
    allowStorefront: isAllowedSf,
    allowChatRoom: isAllowedChat,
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
      (slug === 'namfon' ||
        session.superAdminOriginPhone === '2055796816' ||
        localStorage.getItem('superAdminOriginPhone') === '2055796816');

    return {
      phone: session.phone,
      shopName: session.shopName || (slug === 'namfon' ? 'ຮ້ານ ນໍ້າຝົນ' : 'PreOrder'),
      shopSlug: slug,
      pinHash: '',
      createdAt: session.createdAt || new Date().toISOString(),
      allowStorefront: isStaffSession ? false : slug === 'namfon' ? true : session.allowStorefront === true,
      allowChatRoom: isStaffSession ? false : slug === 'namfon' ? true : session.allowChatRoom === true,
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
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);

  const dateKey = useSyncExternalStore(emptySubscribe, getClientDateKey, getServerDateKey);
  const [dateMonth, dateYear, dateFull] = dateKey.split('|');
  const dateInfo = { month: dateMonth, year: dateYear, fullDate: dateFull };

  const loginPhoneRef = useRef<HTMLInputElement>(null);

  // Restore saved session on mount & verify in background (fallback if parent did not pre-restore)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let cancelled = false;
    const optimisticAcc = restoreSavedSessionFromStorage();
    if (optimisticAcc) {
      onUnlocked(optimisticAcc);
      verifyExistingAdminSession()
        .then((res) => {
          if (cancelled) return;
          if (!res.valid) {
            logoutAdmin();
            return;
          }
          if (res.account) {
            applySessionToStorage(res.account);
            onUnlocked(res.account);
          }
        })
        .catch(() => {});
      return () => {
        cancelled = true;
      };
    }

    const focusTimer = setTimeout(() => loginPhoneRef.current?.focus(), 150);
    return () => {
      cancelled = true;
      clearTimeout(focusTimer);
    };
  }, [onUnlocked]);

  const triggerShake = () => {
    setShake(true);
    setTimeout(() => setShake(false), 500);
  };

  // ─────────────────── HANDLE LOGIN ───────────────────
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const clean = cleanPhoneNumber(loginPhone);
    if (!clean || clean.length < 8) {
      setError('ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)');
      triggerShake();
      return;
    }

    if (!loginPin || loginPin.length < 4) {
      setError('ກະລຸນາໃສ່ລະຫັດ PIN ຢ່າງໜ້ອຍ 4 ຕົວເລກ');
      triggerShake();
      return;
    }

    setLoading(true);
    try {
      const res = await loginAdminOrStaff(clean, loginPin);
      if (!res.success || !res.account) {
        setError(res.error || 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ!');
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

  const canSubmit = !loading && loginPhone.trim().length >= 8 && loginPin.length >= 4;

  return (
    <div
      className="fixed inset-0 z-[9999] overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6 select-none"
      style={{
        background:
          'linear-gradient(172deg, #d79c99 0%, #eab5ae 34%, #f4cdc4 56%, #d99f98 78%, #b97573 100%)',
      }}
    >
      {/* ─── ARTISTIC DESERT-ROSE HORIZON & GLOSSY 3D ORBS BACKDROP ─── */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        {/* Soft horizon glow */}
        <div
          className="absolute inset-x-0 top-[44%] h-40 opacity-65 blur-2xl"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(255,237,232,0.85) 0%, transparent 72%)',
          }}
        />

        {/* Stylized distant mountain ridge silhouette */}
        <svg
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
          className="absolute inset-x-0 top-[30%] w-full h-[220px] sm:h-[260px] opacity-45"
        >
          <path
            d="M0,210 L110,165 L185,180 L270,120 L355,155 L455,112 L530,145 L625,74 L705,135 L805,108 L890,155 L1010,122 L1130,168 L1270,130 L1370,158 L1440,140 L1440,320 L0,320 Z"
            fill="#9b5c5b"
          />
          <path
            d="M0,235 L160,198 L310,215 L470,176 L640,205 L790,165 L970,210 L1180,185 L1440,220 L1440,320 L0,320 Z"
            fill="#ba7976"
            opacity="0.7"
          />
        </svg>

        {/* Reflective rose desert floor */}
        <div
          className="absolute inset-x-0 top-[53%] bottom-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(229,170,163,0.92) 0%, rgba(208,136,131,0.96) 52%, rgba(169,96,96,0.98) 100%)',
          }}
        />

        {/* Foreground glossy mirror pool reflection */}
        <div
          className="absolute left-1/2 -translate-x-1/2 bottom-[4%] w-[320px] sm:w-[460px] h-[150px] sm:h-[190px] rounded-[50%] opacity-85"
          style={{
            background:
              'radial-gradient(ellipse at 50% 42%, rgba(255,214,222,0.55) 0%, rgba(201,95,120,0.75) 55%, rgba(130,45,66,0.88) 100%)',
            boxShadow: 'inset 0 8px 26px rgba(96,26,46,0.45), 0 0 40px rgba(255,212,216,0.28)',
          }}
        />

        {/* Central luminous 3D coral-rose sphere behind the frosted glass card */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[58%] w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 34% 26%, #fff1f2 0%, #f9a8b8 24%, #df6e87 60%, #9b3851 100%)',
            boxShadow:
              '0 28px 80px rgba(135,44,68,0.38), inset -18px -22px 45px rgba(110,28,50,0.45)',
          }}
        />
      </div>

      {/* ─── BENTO FROSTED GLASS COMPOSITION ─── */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 28 }}
        className="relative z-10 w-full max-w-[390px] md:max-w-[740px] flex flex-col md:flex-row items-stretch justify-center gap-4 my-auto"
      >
        {/* LEFT COLUMN: Frosted Film Login Card + Matte Obsidian Card */}
        <div className="w-full md:w-[375px] flex flex-col gap-3.5 shrink-0">
          {/* ── FROSTED GLASS FILM LOGIN CARD ── */}
          <motion.div
            animate={shake ? { x: [-8, 8, -6, 6, -4, 4, 0] } : {}}
            transition={{ duration: 0.4 }}
            className="relative overflow-hidden rounded-[28px] p-6 sm:p-7 text-neutral-900"
            style={{
              background:
                'linear-gradient(145deg, rgba(255,255,255,0.46) 0%, rgba(255,244,245,0.32) 55%, rgba(247,218,222,0.28) 100%)',
              backdropFilter: 'blur(26px) saturate(150%)',
              WebkitBackdropFilter: 'blur(26px) saturate(150%)',
              border: '1px solid rgba(255,255,255,0.58)',
              boxShadow:
                '0 24px 60px rgba(74, 24, 36, 0.22), inset 0 1px 1px rgba(255,255,255,0.75)',
            }}
          >
            {/* Subtle top specular glass sheen */}
            <div
              className="pointer-events-none absolute -top-24 -left-16 w-64 h-64 rounded-full opacity-45"
              style={{
                background: 'radial-gradient(circle, rgba(255,255,255,0.75) 0%, transparent 70%)',
              }}
            />

            {/* Top bar */}
            <div className="relative flex items-center justify-between mb-5">
              <span className="text-[11px] font-semibold tracking-wide text-neutral-700/75">
                PreOrder.app
              </span>
              <span className="text-xs font-semibold text-neutral-800/85 flex items-center gap-1">
                <Lock className="w-3 h-3" />
                <span>Store Portal</span>
              </span>
            </div>

            {/* Title row + Pill Badge */}
            <div className="relative flex items-center justify-between gap-3 mb-5">
              <div>
                <h1 className="text-2xl sm:text-[26px] font-black tracking-tight text-neutral-900 leading-tight">
                  ເຂົ້າສູ່ລະບົບ
                </h1>
                <p className="text-[11px] font-medium text-neutral-700/80 mt-0.5">
                  ລະບົບຈັດການອໍເດີ &amp; ຮ້ານຄ້າ
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-neutral-900/20 bg-white/30 backdrop-blur-sm text-[11px] font-bold text-neutral-900 shrink-0">
                <Store className="w-3.5 h-3.5" />
                <span>PreOrder</span>
              </div>
            </div>

            {/* Error Alert */}
            <AnimatePresence mode="wait">
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="relative text-xs font-bold text-rose-900 bg-rose-200/80 backdrop-blur-md border border-rose-400/50 rounded-2xl py-2.5 px-3.5 mb-3.5 text-center leading-relaxed shadow-sm"
                >
                  {error}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Form */}
            <form onSubmit={handleLogin} className="relative space-y-3">
              {/* Phone Pill Input */}
              <div className="relative flex items-center rounded-full bg-white/75 backdrop-blur-md border border-white/85 px-2.5 py-1.5 shadow-[inset_0_1px_2px_rgba(255,255,255,0.9),0_4px_14px_rgba(15,23,42,0.06)] focus-within:bg-white/92 focus-within:border-neutral-900/35 transition-all">
                <div className="w-8 h-8 rounded-full bg-neutral-900/[0.06] flex items-center justify-center text-neutral-700 shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <input
                  ref={loginPhoneRef}
                  type="tel"
                  inputMode="tel"
                  value={loginPhone}
                  onChange={(e) => {
                    setLoginPhone(e.target.value);
                    setError('');
                  }}
                  placeholder="ເບີໂທ 020 xxxx xxxx"
                  aria-label="ເບີໂທລະສັບຮ້ານຄ້າ ຫຼື ພະນັກງານ"
                  className="w-full bg-transparent px-3 py-1.5 text-neutral-900 font-semibold placeholder-neutral-400 outline-none"
                />
              </div>

              {/* PIN Pill Input */}
              <div className="relative flex items-center rounded-full bg-white/75 backdrop-blur-md border border-white/85 px-2.5 py-1.5 shadow-[inset_0_1px_2px_rgba(255,255,255,0.9),0_4px_14px_rgba(15,23,42,0.06)] focus-within:bg-white/92 focus-within:border-neutral-900/35 transition-all">
                <div className="w-8 h-8 rounded-full bg-neutral-900/[0.06] flex items-center justify-center text-neutral-700 shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={loginPin}
                  onChange={(e) => {
                    setLoginPin(e.target.value.replace(/\D/g, ''));
                    setError('');
                  }}
                  placeholder="ລະຫັດ PIN (4-6 ຕົວ)"
                  aria-label="ລະຫັດ PIN"
                  autoComplete="current-password"
                  className="w-full bg-transparent px-3 py-1.5 text-neutral-900 font-bold tracking-[0.22em] placeholder:tracking-normal placeholder:font-medium placeholder-neutral-400 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'ເຊື່ອງລະຫັດ PIN' : 'ສະແດງລະຫັດ PIN'}
                  className="px-3 py-1 rounded-full bg-white/95 border border-neutral-200/80 text-[10.5px] font-bold text-neutral-700 hover:bg-neutral-900 hover:text-white transition-colors shrink-0 cursor-pointer flex items-center gap-1 shadow-2xs"
                >
                  {showPin ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showPin ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                </button>
              </div>

              {/* Bottom description + Signature Black Capsule Arrow Button */}
              <div className="pt-2.5 flex items-center justify-between gap-3">
                <p className="text-[10.5px] leading-relaxed text-neutral-800/75 font-medium">
                  ສະຫງວນສິດສະເພາະເຈົ້າຂອງຮ້ານ ແລະ ພະນັກງານທີ່ລົງທະບຽນໄວ້ເທົ່ານັ້ນ
                </p>

                <motion.button
                  whileTap={canSubmit ? { scale: 0.95 } : undefined}
                  type="submit"
                  disabled={!canSubmit}
                  aria-label="ເຂົ້າສູ່ລະບົບ"
                  className="group relative inline-flex items-center shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span className="h-10 px-4 rounded-full bg-neutral-900 group-hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center shadow-lg shadow-neutral-900/25 transition-colors whitespace-nowrap">
                    {loading ? 'ກຳລັງເຂົ້າ...' : 'ເຂົ້າລະບົບ'}
                  </span>
                  <span className="-ml-2 w-10 h-10 rounded-full bg-neutral-900 group-hover:bg-neutral-800 text-white flex items-center justify-center border-2 border-white/55 shadow-lg shadow-neutral-900/25 transition-transform group-hover:translate-x-0.5">
                    {loading ? (
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4" />
                    )}
                  </span>
                </motion.button>
              </div>
            </form>

            {/* Footer micro-caption */}
            <div className="relative mt-5 pt-3 border-t border-neutral-900/10 text-center">
              <span className="text-[10.5px] font-semibold text-neutral-800/70">
                🔒 Protected by PreOrder Session Auth
              </span>
            </div>
          </motion.div>

          {/* ── MATTE OBSIDIAN BOTTOM CARD ── */}
          <div
            className="rounded-[24px] px-6 py-5 bg-neutral-950/92 text-white border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.32)] flex items-end justify-between gap-4"
            style={{ backdropFilter: 'blur(18px)' }}
          >
            <div>
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                PreOrder Suite
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                ອໍເດີ · ສະຕັອກ · ປຣິ້ນບິນ · COD
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-300 shrink-0">
              <ShieldCheck className="w-3.5 h-3.5 text-rose-300" />
              <span>Multi-Shop</span>
            </span>
          </div>
        </div>

        {/* RIGHT COLUMN (Desktop md+): Editorial Split Glass & White Card */}
        <div
          className="hidden md:flex relative w-[340px] rounded-[30px] overflow-hidden bg-white/92 text-neutral-900 shadow-[0_28px_65px_rgba(74,24,36,0.22)] border border-white/80"
        >
          {/* Floating rose orb on the right half behind the frosted split */}
          <div
            className="pointer-events-none absolute right-[-28px] top-1/2 -translate-y-1/2 w-[176px] h-[176px] rounded-full"
            style={{
              background:
                'radial-gradient(circle at 35% 30%, #ffe4e8 0%, #f79fb4 42%, #e06d88 85%, #bc4a67 100%)',
              boxShadow: '0 16px 36px rgba(224,109,136,0.32)',
            }}
          />

          {/* Left translucent frosted glass column */}
          <div
            className="relative z-10 w-[58%] h-full p-6 flex flex-col justify-between border-r border-white/70"
            style={{
              background:
                'linear-gradient(160deg, rgba(255,255,255,0.72) 0%, rgba(255,240,243,0.45) 100%)',
              backdropFilter: 'blur(22px)',
              WebkitBackdropFilter: 'blur(22px)',
            }}
          >
            <div>
              <div className="text-[38px] font-extrabold leading-none tracking-tight text-neutral-900">
                {dateInfo.month}
              </div>
              <div className="text-[34px] font-light leading-tight tracking-tight text-neutral-400">
                {dateInfo.year}
              </div>
            </div>

            <div className="space-y-1 text-[11px] font-medium text-neutral-700">
              <p className="font-bold text-neutral-900">ລະບົບຫຼັງບ້ານ</p>
              <p>{dateInfo.fullDate}</p>
              <p className="text-neutral-500">PreOrder Management</p>
            </div>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-neutral-900 text-white flex items-center justify-center text-[10px] font-black">
                PO
              </div>
              <span className="text-[11px] font-bold text-neutral-800">Namfon.shop</span>
            </div>
          </div>

          {/* Right clean column */}
          <div className="relative z-10 flex-1 p-6 flex flex-col justify-between items-end text-right">
            <div className="text-[11px] font-medium text-neutral-600 leading-relaxed">
              Glassmorphic
              <br />
              Workspace
            </div>

            <div className="inline-flex items-center">
              <span className="h-8 px-3 rounded-full bg-neutral-900 text-white text-[10px] font-bold flex items-center shadow-md">
                Ready
              </span>
              <span className="-ml-1.5 w-8 h-8 rounded-full bg-neutral-900 text-white flex items-center justify-center border-2 border-white shadow-md">
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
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
