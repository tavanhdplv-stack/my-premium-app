'use client';

import React, { useState, useEffect } from 'react';
import StorefrontManager from '@/app/components/StorefrontManager';
import PhoneAuth, { UserAccount, logoutAdmin } from '@/app/components/PhoneAuth';
import { SESSION_KEY, SESSION_TTL, isStorefrontAllowedForShop } from '@/app/lib/authUtils';
import { setAdminSessionJwt } from '@/app/lib/sessionToken';
import { Lock, ArrowLeft, LogOut } from 'lucide-react';

export default function ShopManagerStandalonePage() {
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [storefrontAllowed, setStorefrontAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const sessionStr = localStorage.getItem(SESSION_KEY);
      if (sessionStr) {
        const session = JSON.parse(sessionStr);
        if (session && session.phone && Date.now() - (session.ts || 0) < SESSION_TTL) {
          setCurrentUser(session);
        } else {
          localStorage.removeItem(SESSION_KEY);
          setAdminSessionJwt(null);
        }
      }
    } catch (e) {
      localStorage.removeItem(SESSION_KEY);
      setAdminSessionJwt(null);
      console.error('Error reading session:', e);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setStorefrontAllowed(null);
      return;
    }
    if (currentUser.isStaff) {
      setStorefrontAllowed(false);
      return;
    }
    let active = true;
    isStorefrontAllowedForShop(currentUser.shopSlug || 'namfon').then((allowed) => {
      if (active) setStorefrontAllowed(allowed);
    });
    return () => {
      active = false;
    };
  }, [currentUser]);

  if (!authChecked || (currentUser && storefrontAllowed === null)) {
    return (
      <div className="h-[100dvh] w-full flex items-center justify-center bg-slate-900 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-teal-200 font-sans">ກຳລັງເປີດແອັບຈັດການຮ້ານຄ້າ...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <PhoneAuth
        onUnlocked={(account) => {
          setCurrentUser(account);
        }}
      />
    );
  }

  if (storefrontAllowed === false) {
    return (
      <div className="h-[100dvh] w-full flex items-center justify-center bg-slate-950 text-white p-4">
        <div className="max-w-md w-full rounded-[28px] bg-slate-900/95 border border-white/10 p-7 text-center space-y-5 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-black text-white">
              ບັນຊີຮ້ານນີ້ບໍ່ໄດ້ເປີດສິດ &quot;ໜ້າຮ້ານອອນລາຍ&quot;
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              ຮ້ານ <strong>{currentUser.shopName} (@{currentUser.shopSlug})</strong> ໄດ້ຮັບອະນຸຍາດໃຫ້ໃຊ້ງານສະເພາະແອັບບັນທຶກພຣີອໍເດີເທົ່ານັ້ນ ຫາກຕ້ອງການເປີດໜ້າຮ້ານອອນລາຍ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບ
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                window.location.href = '/';
              }}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-black text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>ກັບໄປໜ້າແອັບຈັດການອໍເດີ PreOrder</span>
            </button>
            <button
              type="button"
              onClick={() => logoutAdmin()}
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>ອອກຈາກລະບົບ / ປ່ຽນບັນຊີຮ້ານຄ້າ</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-[#0b1120] overflow-hidden">
      <StorefrontManager
        isStandaloneRoute={true}
        onBackToMain={() => {
          window.location.href = '/';
        }}
      />
    </div>
  );
}
