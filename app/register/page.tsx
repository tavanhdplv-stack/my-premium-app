'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Store,
  User,
  Phone,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Send,
  Loader2,
  Sparkles,
  AtSign,
} from 'lucide-react';
import {
  type PublicInviteDetails,
  checkShopInvite,
  sendRegisterOtp,
  completeShopRegistration,
  loginAdminOrStaff,
  cleanPhoneNumber,
} from '@/app/lib/authUtils';
import {
  isValidEmailAddress,
  isValidNewPassword,
  normalizeOtpCode,
  sanitizeShopSlugInput,
  suggestShopSlug,
} from '@/app/lib/inviteAuthUtils';
import { applySessionToStorage } from '@/app/components/PhoneAuth';

export default function InviteRegisterPage() {
  const router = useRouter();
  const [inviteToken, setInviteToken] = useState('');
  const [checkingInvite, setCheckingInvite] = useState(true);
  const [inviteDetails, setInviteDetails] = useState<PublicInviteDetails | null>(null);
  const [usedActiveShop, setUsedActiveShop] = useState<{ shopSlug: string; shopName: string } | null>(null);
  const [inviteError, setInviteError] = useState('');

  // Scoped shop login state (when opening an already-registered shop's invite link)
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginSecret, setLoginSecret] = useState('');
  const [showLoginSecret, setShowLoginSecret] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  // Registration form fields
  const [shopName, setShopName] = useState('');
  const [shopSlug, setShopSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // OTP & submission state
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [registeredShopName, setRegisteredShopName] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const token = (params.get('invite') || '').trim();

    Promise.resolve()
      .then(async () => {
        if (!active) return;
        setInviteToken(token);
        if (!token) {
          setInviteError('ບໍ່ພົບລະຫັດລິ້ງເຊີນ ກະລຸນາເປີດຈາກລິ້ງທີ່ແອັດມິນສົ່ງໃຫ້');
          setCheckingInvite(false);
          return;
        }
        const res = await checkShopInvite(token);
        if (!active) return;
        if (res.valid && res.invite) {
          setInviteDetails(res.invite);
        } else if (res.usedActiveShop) {
          // Invite already registered & shop still exists -> show scoped Shop Login right here (never jump to Admin!)
          setUsedActiveShop(res.usedActiveShop);
        } else {
          setInviteError(res.error || 'ລິ້ງເຊີນນີ້ບໍ່ສາມາດໃຊ້ງານໄດ້ແລ້ວ');
        }
        setCheckingInvite(false);
      })
      .catch(() => {
        if (!active) return;
        setInviteError('ເກີດຂໍ້ຜິດພາດໃນການກວດສອບລິ້ງເຊີນ');
        setCheckingInvite(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown]);

  const effectiveSlug = slugTouched
    ? sanitizeShopSlugInput(shopSlug)
    : suggestShopSlug(shopName, cleanPhoneNumber(phone));

  const handleSendOtp = async () => {
    setError('');
    if (!isValidEmailAddress(email)) {
      setError('ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງກ່ອນກົດສົ່ງ OTP');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await sendRegisterOtp(inviteToken, email);
      if (!res.success) {
        setError(res.error || 'ສົ່ງລະຫັດ OTP ບໍ່ສຳເລັດ');
        return;
      }
      setOtpSentTo(email.trim().toLowerCase());
      setOtpCooldown(res.cooldownSec || 60);
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການສົ່ງ OTP ກະລຸນາລອງໃໝ່');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleScopedShopLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usedActiveShop) return;
    setError('');
    if (!loginIdentifier.trim()) {
      setError('ກະລຸນາໃສ່ເບີໂທ ຫຼື Gmail ຂອງຮ້ານ');
      return;
    }
    if (!loginSecret.trim() || loginSecret.trim().length < 4) {
      setError('ກະລຸນາໃສ່ລະຫັດຜ່ານ ຫຼື PIN ໃຫ້ຖືກຕ້ອງ');
      return;
    }
    setLoggingIn(true);
    try {
      const res = await loginAdminOrStaff(loginIdentifier, loginSecret, {
        expectedShopSlug: usedActiveShop.shopSlug,
      });
      if (!res.success || !res.account) {
        setError(res.error || 'ເບີໂທ/Gmail ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ');
        return;
      }
      applySessionToStorage(res.account);
      router.replace('/');
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການເຂົ້າສູ່ລະບົບ ກະລຸນາລອງໃໝ່');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (shopName.trim().length < 2) {
      setError('ກະລຸນາໃສ່ຊື່ຮ້ານຄ້າຂອງທ່ານ');
      return;
    }
    if (ownerName.trim().length < 2) {
      setError('ກະລຸນາໃສ່ຊື່-ນາມສະກຸນເຈົ້າຂອງຮ້ານ');
      return;
    }
    if (cleanPhoneNumber(phone).length < 8) {
      setError('ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)');
      return;
    }
    if (!isValidEmailAddress(email)) {
      setError('ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ');
      return;
    }
    if (normalizeOtpCode(otp).length !== 6) {
      setError('ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກທີ່ໄດ້ຮັບທາງ Gmail');
      return;
    }
    if (!isValidNewPassword(password)) {
      setError('ລະຫັດຜ່ານຕ້ອງມີ 6-64 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ');
      return;
    }
    if (password !== confirmPassword) {
      setError('ລະຫັດຜ່ານ ແລະ ຢືນຢັນລະຫັດຜ່ານບໍ່ກົງກັນ');
      return;
    }

    setSubmitting(true);
    try {
      const res = await completeShopRegistration({
        inviteToken,
        shopName: shopName.trim(),
        shopSlug: slugTouched ? effectiveSlug : '',
        ownerName: ownerName.trim(),
        phone,
        email,
        otp,
        password,
      });
      if (!res.success || !res.account) {
        setError(res.error || 'ສະໝັກບໍ່ສຳເລັດ ກະລຸນາກວດສອບຂໍ້ມູນແລ້ວລອງໃໝ່');
        return;
      }

      applySessionToStorage(res.account);
      setRegisteredShopName(res.account.shopName);
      setTimeout(() => {
        router.replace('/');
      }, 1200);
    } catch {
      setError('ເກີດຂໍ້ຜິດພາດໃນການສະໝັກ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="min-h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex items-center justify-center p-4 sm:p-6"
      style={{
        background:
          'linear-gradient(168deg, #f7fbf9 0%, #eaf5f0 32%, #d7eee4 64%, #c2e3d6 100%)',
      }}
    >
      {/* Kyoto Morning Mist Backdrop */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.28]"
          style={{
            backgroundImage: 'radial-gradient(rgba(15, 118, 110, 0.14) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] sm:w-[540px] sm:h-[540px] rounded-full blur-3xl opacity-65"
          style={{
            background:
              'radial-gradient(circle, rgba(94, 234, 212, 0.28) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 72%)',
          }}
        />
        <svg
          viewBox="0 0 1440 360"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 w-full h-[230px] sm:h-[300px]"
        >
          <path
            d="M0,210 Q180,120 380,175 T780,140 T1180,170 T1440,130 L1440,360 L0,360 Z"
            fill="#86c5b3"
            fillOpacity="0.32"
          />
          <path
            d="M0,265 Q260,190 540,235 T1040,205 T1440,230 L1440,360 L0,360 Z"
            fill="#5da895"
            fillOpacity="0.24"
          />
        </svg>
      </div>

      {/* Main Frosted Washi Glass Card */}
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 280, damping: 28 }}
        className="relative z-10 w-full max-w-[440px] my-auto"
      >
        <div
          className="relative overflow-hidden rounded-[28px] p-5 sm:p-7 text-slate-900"
          style={{
            background:
              'linear-gradient(155deg, rgba(255,255,255,0.92) 0%, rgba(248,252,250,0.86) 55%, rgba(240,249,245,0.82) 100%)',
            backdropFilter: 'blur(24px) saturate(160%)',
            WebkitBackdropFilter: 'blur(24px) saturate(160%)',
            border: '1px solid rgba(255,255,255,0.95)',
            boxShadow:
              '0 22px 54px -14px rgba(15, 76, 65, 0.14), 0 4px 16px -4px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255,255,255,0.95)',
          }}
        >
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-400 via-emerald-500 to-teal-300 opacity-85" />

          {/* Top Navigation Bar */}
          <div className="flex items-center justify-between mb-5 pt-0.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-800/85 hover:text-teal-950 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>ເຂົ້າສູ່ລະບົບ</span>
            </Link>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-teal-50/90 border border-teal-200/70 text-[10.5px] font-bold text-teal-700">
              <Sparkles className="w-3 h-3" />
              <span>PreOrder</span>
            </span>
          </div>

          {checkingInvite ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <p className="text-sm font-bold text-slate-700">ກຳລັງກວດສອບລິ້ງ...</p>
            </div>
          ) : registeredShopName ? (
            <div className="py-10 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-teal-600/25">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <h1 className="text-2xl font-black text-slate-900">ສະໝັກສຳເລັດແລ້ວ!</h1>
              <p className="text-xs font-semibold text-slate-600 leading-relaxed">
                ຍິນດີຕ້ອນຮັບຮ້ານ <strong className="text-slate-900">{registeredShopName}</strong>
                <br />
                ກຳລັງພາທ່ານເຂົ້າສູ່ລະບົບ...
              </p>
            </div>
          ) : usedActiveShop ? (
            <>
              <div className="flex items-center gap-3.5 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-teal-600/20 ring-4 ring-teal-50 shrink-0">
                  <Store className="w-5 h-5 stroke-[2.1]" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[22px] sm:text-2xl font-black tracking-tight text-slate-900 leading-tight truncate">
                    ເຂົ້າສູ່ລະບົບ
                  </h1>
                  <p className="text-xs font-semibold text-teal-700 mt-0.5 truncate">
                    {usedActiveShop.shopName}
                  </p>
                </div>
              </div>

              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key="scoped-login-err"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-xs font-bold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-2xl py-2.5 px-3.5 mb-4 text-center leading-relaxed shadow-2xs"
                  >
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleScopedShopLogin} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-500 pl-1">
                    ເບີໂທ ຫຼື Gmail ຂອງຮ້ານ
                  </label>
                  <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={loginIdentifier}
                      onChange={(e) => {
                        setLoginIdentifier(e.target.value);
                        setError('');
                      }}
                      placeholder="020 xxxx xxxx ຫຼື example@gmail.com"
                      className="w-full bg-transparent px-3 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-500 pl-1">
                    ລະຫັດຜ່ານ / PIN
                  </label>
                  <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                    <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      <KeyRound className="w-4 h-4" />
                    </div>
                    <input
                      type={showLoginSecret ? 'text' : 'password'}
                      value={loginSecret}
                      onChange={(e) => {
                        setLoginSecret(e.target.value);
                        setError('');
                      }}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="w-full bg-transparent px-3 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginSecret((v) => !v)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100/90 hover:bg-teal-50 text-[11px] font-bold text-slate-600 hover:text-teal-700 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                    >
                      {showLoginSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{showLoginSecret ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={loggingIn}
                    className="group w-full h-12 px-5 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-500 hover:from-teal-700 hover:via-emerald-700 hover:to-teal-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:shadow-none"
                  >
                    {loggingIn ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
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
            </>
          ) : inviteError || !inviteDetails ? (
            <div className="py-8 flex flex-col items-center text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-black text-slate-900">ບໍ່ສາມາດໃຊ້ລິ້ງນີ້ໄດ້</h1>
                <p className="text-xs font-medium text-slate-500 leading-relaxed max-w-xs mx-auto">
                  {inviteError || 'ລິ້ງເຊີນນີ້ອາດໝົດອາຍຸ ຫຼື ຖືກໃຊ້ສະໝັກໄປແລ້ວ'}
                </p>
              </div>
              <Link
                href="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-bold shadow-md shadow-teal-600/20 hover:from-teal-700 hover:to-emerald-700 transition-all"
              >
                <span>ໄປໜ້າເຂົ້າສູ່ລະບົບ</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <>
              {/* Clean Brand Heading */}
              <div className="flex items-center gap-3.5 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-lg shadow-teal-600/20 ring-4 ring-teal-50 shrink-0">
                  <Store className="w-5 h-5 stroke-[2.1]" />
                </div>
                <div className="min-w-0">
                  <h1 className="text-[22px] sm:text-2xl font-black tracking-tight text-slate-900 leading-tight">
                    ລົງທະບຽນເປີດຮ້ານຄ້າ
                  </h1>
                  <p className="text-xs font-medium text-slate-500 mt-0.5">
                    ກອກຂໍ້ມູນເພື່ອເລີ່ມຕົ້ນໃຊ້ງານ
                  </p>
                </div>
              </div>

              {/* Error Banner */}
              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key="reg-err"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="text-xs font-bold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-2xl py-2.5 px-3.5 mb-4 text-center leading-relaxed shadow-2xs"
                  >
                    {error}
                  </motion.div>
                )}
              </AnimatePresence>

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* ── Section 1: ຂໍ້ມູນຮ້ານຄ້າ ── */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-[10.5px] font-black flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span className="text-xs font-extrabold text-slate-800 tracking-tight">
                      ຂໍ້ມູນຮ້ານຄ້າ
                    </span>
                    <div className="h-px flex-1 bg-slate-200/70" />
                  </div>

                  {/* Shop Name */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500 pl-1">
                      ຊື່ຮ້ານຄ້າ
                    </label>
                    <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <Store className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        value={shopName}
                        onChange={(e) => {
                          setShopName(e.target.value);
                          setError('');
                        }}
                        placeholder="ເຊັ່ນ: ຮ້ານ ສົມໃຈ"
                        className="w-full bg-transparent px-3 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none"
                        required
                      />
                    </div>
                  </div>

                  {/* Owner Name & Phone */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-500 pl-1">
                        ຊື່ເຈົ້າຂອງຮ້ານ
                      </label>
                      <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                        <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <input
                          type="text"
                          value={ownerName}
                          onChange={(e) => {
                            setOwnerName(e.target.value);
                            setError('');
                          }}
                          placeholder="ຊື່-ນາມສະກຸນ"
                          className="w-full bg-transparent px-2.5 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none min-w-0"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold text-slate-500 pl-1">
                        ເບີໂທລະສັບ
                      </label>
                      <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                        <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                          <Phone className="w-4 h-4" />
                        </div>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            setError('');
                          }}
                          placeholder="020 xxxx xxxx"
                          className="w-full bg-transparent px-2.5 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none min-w-0"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  {/* Shop ID (Slug) */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[11px] font-bold text-slate-500">
                        ລະຫັດຮ້ານ (ພາສາອັງກິດ)
                      </label>
                      <span className="text-[10px] font-semibold text-slate-400">
                        ສ້າງອັດຕະໂນມັດ
                      </span>
                    </div>
                    <div className="flex items-center rounded-2xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-1.5 focus-within:bg-white focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                      <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
                        <AtSign className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        value={slugTouched ? shopSlug : effectiveSlug}
                        onChange={(e) => {
                          setSlugTouched(true);
                          setShopSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                          setError('');
                        }}
                        placeholder="somjai-shop"
                        className="w-full bg-transparent px-3 py-1 text-sm text-slate-700 font-mono font-semibold placeholder-slate-400 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* ── Section 2: ຢືນຢັນອີເມວ Gmail ── */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-[10.5px] font-black flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span className="text-xs font-extrabold text-slate-800 tracking-tight">
                      ຢືນຢັນອີເມວ (Gmail OTP)
                    </span>
                    <div className="h-px flex-1 bg-slate-200/70" />
                  </div>

                  {/* Gmail + Send OTP */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500 pl-1">
                      ອີເມວ Gmail
                    </label>
                    <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all gap-1.5">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <input
                        type="email"
                        inputMode="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setError('');
                        }}
                        placeholder="example@gmail.com"
                        className="w-full bg-transparent px-2 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none min-w-0"
                        required
                      />
                      <button
                        type="button"
                        onClick={handleSendOtp}
                        disabled={sendingOtp || otpCooldown > 0 || !isValidEmailAddress(email)}
                        className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-[11px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors shadow-2xs"
                      >
                        {sendingOtp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3 h-3" />
                        )}
                        <span className="tabular-nums">
                          {otpCooldown > 0
                            ? `${otpCooldown}s`
                            : otpSentTo
                            ? 'ສົ່ງໃໝ່'
                            : 'ສົ່ງ OTP'}
                        </span>
                      </button>
                    </div>

                    {/* Refined Inline OTP Confirmation (compact, right under Gmail) */}
                    {otpSentTo && (
                      <div className="flex items-center gap-1.5 px-2.5 pt-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">
                          ສົ່ງ OTP ໄປທີ່ <strong className="font-bold">{otpSentTo}</strong> ແລ້ວ · ກວດ Inbox/Spam
                        </span>
                      </div>
                    )}
                  </div>

                  {/* OTP 6-digit Input */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500 pl-1">
                      ລະຫັດ OTP (6 ຕົວເລກ)
                    </label>
                    <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otp}
                        onChange={(e) => {
                          setOtp(normalizeOtpCode(e.target.value));
                          setError('');
                        }}
                        placeholder="000000"
                        className="w-full bg-transparent px-3 py-1 text-base text-slate-900 font-mono font-extrabold tracking-[0.35em] placeholder:tracking-[0.2em] placeholder:font-medium placeholder-slate-300 outline-none"
                        required
                      />
                    </div>
                  </div>
                </div>

                {/* ── Section 3: ຕັ້ງລະຫັດຜ່ານ ── */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-teal-600 text-white text-[10.5px] font-black flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span className="text-xs font-extrabold text-slate-800 tracking-tight">
                      ຕັ້ງລະຫັດຜ່ານ
                    </span>
                    <div className="h-px flex-1 bg-slate-200/70" />
                  </div>

                  {/* Password */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500 pl-1">
                      ລະຫັດຜ່ານ (ຢ່າງໜ້ອຍ 6 ຕົວ)
                    </label>
                    <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        maxLength={64}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError('');
                        }}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        className="w-full bg-transparent px-3 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100/90 hover:bg-teal-50 text-[11px] font-bold text-slate-600 hover:text-teal-700 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{showPassword ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-1">
                      <label className="text-[11px] font-bold text-slate-500">
                        ຢືນຢັນລະຫັດຜ່ານ
                      </label>
                      {confirmPassword.length > 0 && password === confirmPassword && password.length >= 6 && (
                        <span className="text-[10.5px] font-bold text-emerald-600">
                          ✓ ກົງກັນແລ້ວ
                        </span>
                      )}
                    </div>
                    <div className="flex items-center rounded-2xl bg-white/95 border border-slate-200/90 px-2.5 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)] focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-500/12 transition-all">
                      <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                        <KeyRound className="w-4 h-4" />
                      </div>
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        maxLength={64}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          setError('');
                        }}
                        placeholder="••••••••"
                        autoComplete="new-password"
                        className="w-full bg-transparent px-3 py-1 text-sm text-slate-900 font-semibold placeholder-slate-400 outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100/90 hover:bg-teal-50 text-[11px] font-bold text-slate-600 hover:text-teal-700 transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{showConfirmPassword ? 'ເຊື່ອງ' : 'ເບິ່ງ'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Clean Full-Width Unified Submit Button */}
                <div className="pt-2">
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="submit"
                    disabled={submitting}
                    className="group w-full h-12 px-5 rounded-2xl bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-500 hover:from-teal-700 hover:via-emerald-700 hover:to-teal-600 text-white text-sm font-extrabold shadow-lg shadow-teal-600/25 flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 disabled:shadow-none"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>ກຳລັງສະໝັກ...</span>
                      </>
                    ) : (
                      <>
                        <span>ຢືນຢັນສະໝັກ</span>
                        <ArrowRight className="w-4 h-4 stroke-[2.5] transition-transform duration-200 group-hover:translate-x-1" />
                      </>
                    )}
                  </motion.button>
                </div>
              </form>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
