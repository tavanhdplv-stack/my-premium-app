'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);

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

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/95 backdrop-blur-md p-4">
      {/* Background glowing blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-violet-500/10 blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="relative z-10 w-full max-w-sm"
      >
        <motion.div
          animate={shake ? { x: [-8, 8, -6, 6, -4, 4, 0] } : {}}
          transition={{ duration: 0.4 }}
          className="bg-white/10 dark:bg-slate-900/90 backdrop-blur-2xl border border-white/20 dark:border-white/10 rounded-[32px] p-6 sm:p-7 shadow-2xl text-white"
        >
          {/* Header Icon */}
          <div className="flex flex-col items-center mb-6 text-center">
            <div className="w-16 h-16 rounded-[22px] bg-gradient-to-tr from-teal-500 via-emerald-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-teal-500/30 mb-3 border border-white/20">
              <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-8 h-8 text-white">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
              </svg>
            </div>
            <h2 className="text-xl font-black tracking-tight text-white">
              ລະບົບຈັດການຮ້ານຄ້າ PreOrder
            </h2>
            <p className="text-xs text-slate-300 dark:text-slate-400 mt-1">
              ໃສ່ເບີໂທຮ້ານ ຫຼື ພະນັກງານ ແລະ ລະຫັດ PIN ເພື່ອເຂົ້າລະບົບ
            </p>
          </div>

          {/* Error message */}
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-xs font-bold text-rose-300 bg-rose-500/20 border border-rose-500/30 rounded-xl py-2.5 px-3.5 mb-4 text-center leading-relaxed"
              >
                {error}
              </motion.div>
            )}
          </AnimatePresence>

          {/* ────────────────── LOGIN FORM ONLY ────────────────── */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-xs font-bold text-slate-300 mb-1.5 block">
                ເບີໂທລະສັບຮ້ານຄ້າ (Phone Number)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 font-bold">
                  🇱🇦
                </span>
                <input
                  ref={loginPhoneRef}
                  type="tel"
                  inputMode="tel"
                  value={loginPhone}
                  onChange={(e) => {
                    setLoginPhone(e.target.value);
                    setError('');
                  }}
                  placeholder="020 xxxx xxxx"
                  className="w-full pl-11 pr-4 py-3 bg-white/10 dark:bg-slate-800/80 border border-white/20 rounded-2xl text-white font-mono text-base font-bold placeholder-white/30 outline-none focus:border-teal-400 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 mb-1.5 block">
                ລະຫັດ PIN (4-6 ຕົວເລກ)
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={loginPin}
                onChange={(e) => {
                  setLoginPin(e.target.value.replace(/\D/g, ''));
                  setError('');
                }}
                placeholder="● ● ● ●"
                className="w-full text-center py-2.5 bg-white/10 dark:bg-slate-800/80 border border-white/20 rounded-2xl text-white tracking-[0.5em] text-2xl font-black placeholder-white/30 outline-none focus:border-teal-400 transition-all"
                autoComplete="current-password"
              />
            </div>

            <motion.button
              whileTap={{ scale: 0.97 }}
              type="submit"
              disabled={loading || loginPhone.trim().length < 8 || loginPin.length < 4}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-black text-sm shadow-lg shadow-teal-500/30 transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
            >
              {loading ? 'ກຳລັງກວດສອບບັນຊີ...' : 'ເຂົ້າສູ່ລະບົບ (Login) →'}
            </motion.button>

            <div className="pt-2 text-center">
              <p className="text-[11px] text-slate-400 leading-relaxed">
                🔒 ລະບົບສະຫງວນສິດສະເພາະຮ້ານຄ້າທີ່ຜູ້ດູແລລະບົບລົງທະບຽນໃຫ້ເທົ່ານັ້ນ
              </p>
            </div>
          </form>
        </motion.div>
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
