'use client';

import React from 'react';
import {
  Phone,
  Loader2,
  Save,
  Check,
  Key,
  ShieldCheck,
  Smartphone,
  LogOut,
  Lock,
  Crown,
} from 'lucide-react';
import SecurityBackupCard from '@/app/components/SecurityBackupCard';
import ArchiveStorageCard from './ArchiveStorageCard';
import { logoutAdmin, returnToPrimaryAdmin } from '@/app/components/PhoneAuth';
import { card, inputCls, lbl, primaryBtn, SettingSection } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsSecurityTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopSlug,
    currentPhone,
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
    isSuperAdminOrigin,
    isPrimaryAdmin,
    handleChangePin,
    handleChangePhone,
  } = ctx;

  return (
    <>
      {(activeTab === 'security' || activeTab === 'pin' || activeTab === 'phone' || activeTab === 'backup') && (
        <div className="space-y-5">
          {securityMessage.text && (
            <div
              className={`p-3.5 rounded-xl text-xs font-bold text-center ${
                securityMessage.type === 'success'
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                  : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
              }`}
            >
              {securityMessage.text}
            </div>
          )}

          {/* Card 1: Current Account Status */}
          {(activeTab === 'security' || activeTab === 'backup') && (
          <div className={card}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    ຂໍ້ມູນບັນຊີເຂົ້າສູ່ລະບົບ (Login Account)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ຈັດການຄວາມປອດໄພ, ລະຫັດ PIN ແລະ ເບີໂທລະສັບເຈົ້າຂອງຮ້ານ
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap self-start sm:self-center">
                {isSuperAdminOrigin && shopSlug !== 'namfon' && (
                  <button
                    type="button"
                    onClick={returnToPrimaryAdmin}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <Crown className="w-4 h-4 text-amber-200" />
                    <span>👑 ກັບຄືນບັນຊີແອັດມິນ</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('ທ່ານຕ້ອງການອອກຈາກລະບົບ ຫຼື ປ່ຽນບັນຊີເຂົ້າສູ່ລະບົບບໍ່?')) {
                      logoutAdmin();
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-extrabold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>ອອກຈາກລະບົບ</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
              <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  ເບີໂທເຂົ້າສູ່ລະບົບປັດຈຸບັນ
                </span>
                <span className="text-lg font-black text-slate-900 dark:text-white font-mono mt-1 block">
                  📱 {currentPhone || '020...'}
                </span>
              </div>
              <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  ລະຫັດຮ້ານຄ້າທີ່ຜູກກັບບັນຊີ
                </span>
                <span className="text-lg font-black text-teal-600 dark:text-teal-400 font-mono mt-1 block">
                  @{shopSlug || 'namfon'}
                </span>
              </div>
            </div>

            {securityMessage.text && (
              <div
                className={`mt-4 p-3.5 rounded-xl text-xs font-bold text-center ${
                  securityMessage.type === 'success'
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                }`}
              >
                {securityMessage.text}
              </div>
            )}
          </div>

          )}

          {/* Card 2: Change PIN */}
          {(activeTab === 'security' || activeTab === 'pin') && (
          <SettingSection
            label="ປ່ຽນລະຫັດ PIN ຄວາມປອດໄພ"
            subtitle="ຕັ້ງລະຫັດ PIN 4–6 ຕົວເລກສຳລັບຢືນຢັນຕົວຕົນຕອນເຂົ້າແອັບ"
            color="bg-violet-500/10 text-violet-600 dark:text-violet-400"
            icon={<Key className="w-5 h-5" />}
          >
            <form onSubmit={handleChangePin} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className={lbl}>ລະຫັດ PIN ປັດຈຸບັນ</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={oldPin}
                      onChange={(e) => setOldPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="● ● ● ●"
                      className={`${inputCls} pl-10 text-center tracking-widest font-mono font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <label className={lbl}>ລະຫັດ PIN ໃໝ່ (4-6 ຕົວ)</label>
                  <div className="relative">
                    <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="● ● ● ●"
                      className={`${inputCls} pl-10 text-center tracking-widest font-mono font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <label className={lbl}>ຢືນຢັນ PIN ໃໝ່</label>
                  <div className="relative">
                    <Check className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={confirmNewPin}
                      onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="● ● ● ●"
                      className={`${inputCls} pl-10 text-center tracking-widest font-mono font-bold`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={securityLoading || !oldPin || newPin.length < 4 || newPin !== confirmNewPin}
                  className={`${primaryBtn} w-full sm:w-auto`}
                >
                  {securityLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>ບັນທຶກລະຫັດ PIN ໃໝ່</span>
                </button>
              </div>
            </form>
          </SettingSection>

          )}

          {/* Card 3: Change Login Phone */}
          {(activeTab === 'security' || activeTab === 'phone') && (
          <SettingSection
            label="ປ່ຽນເບີໂທລະສັບເຂົ້າສູ່ລະບົບ"
            subtitle="ຍ້າຍຂໍ້ມູນຮ້ານຄ້າ ແລະ ອໍເດີທັງໝົດໄປຜູກກັບເບີໂທລະສັບໃໝ່"
            color="bg-sky-500/10 text-sky-600 dark:text-sky-400"
            icon={<Smartphone className="w-5 h-5" />}
          >
            <form onSubmit={handleChangePhone} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>ເບີໂທລະສັບໃໝ່</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs">🇱🇦</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={newPhoneInput}
                      onChange={(e) => setNewPhoneInput(e.target.value)}
                      placeholder="020 xxxx xxxx"
                      className={`${inputCls} pl-9 font-mono font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <label className={lbl}>ຢືນຢັນດ້ວຍ PIN ປັດຈຸບັນ</label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={phonePinVerify}
                      onChange={(e) => setPhonePinVerify(e.target.value.replace(/\D/g, ''))}
                      placeholder="ໃສ່ PIN ປັດຈຸບັນ..."
                      className={`${inputCls} pl-10 text-center tracking-widest font-mono font-bold`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={securityLoading || newPhoneInput.trim().length < 8 || !phonePinVerify}
                  className="inline-flex items-center justify-center gap-2 h-11 px-5 w-full sm:w-auto rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 text-white text-sm font-bold shadow-md shadow-sky-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {securityLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Smartphone className="w-4 h-4" />
                  )}
                  <span>ອັບເດດເບີໂທລະສັບໃໝ່</span>
                </button>
              </div>
            </form>
          </SettingSection>

          )}

          {/* Card 4: Security Shield & 1-Click Cloud Backup */}
          {(activeTab === 'security' || activeTab === 'backup') && (
            <>
              <ArchiveStorageCard shopSlug={shopSlug || 'namfon'} />
              <SecurityBackupCard shopSlug={shopSlug || 'namfon'} isPrimaryAdmin={shopSlug === 'namfon'} />
            </>
          )}
        </div>
      )}
    </>
  );
}
