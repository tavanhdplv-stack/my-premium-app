'use client';

import React from 'react';
import {
  Store,
  Phone,
  XCircle,
  Image as ImageIcon,
  UploadCloud,
  ExternalLink,
  Copy,
  Check,
  QrCode as QrCodeIcon,
  Lock,
  Globe,
  CreditCard,
  Megaphone,
  Truck,
} from 'lucide-react';
import { uploadImageDirect } from '@/app/lib/uploadImage';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import { card, inputCls, lbl, SettingSection } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsShopProfileTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopName,
    setShopName,
    shopLogo,
    setShopLogo,
    shopPhone,
    setShopPhone,
    transportPhones,
    setTransportPhones,
    shopSlug,
    setShopSlug,
    bcelAccountName,
    setBcelAccountName,
    bcelAccountNumber,
    setBcelAccountNumber,
    bcelQrImage,
    setBcelQrImage,
    shopNotice,
    setShopNotice,
    copiedSlugLink,
    setCopiedSlugLink,
    savingSection,
    setSavingSection,
    allowStorefront,
    isPrimaryAdmin,
    showToast,
    handleSaveTransportPhones,
    handleSaveShopInfo,
    navigateSettingsTab,
    storefrontUrl,
  } = ctx;

  return (
    <>
      {activeTab === 'transport_phones' && (
        <div className="space-y-5">
          <SettingSection
            label="ເບີໂທລົງທະບຽນບໍລິສັດຂົນສົ່ງ"
            subtitle="ກຳນົດເບີຜູ້ຝາກແຍກຕາມຂົນສົ່ງ ລະບົບຈະສະຫຼັບເບີໃຫ້ອັດຕະໂນມັດຕອນປຣິ້ນ ຫຼື ຄັດລອກບິນ"
            color="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
            icon={<Truck className="w-5 h-5" />}
            onSave={handleSaveTransportPhones}
            saving={savingSection === 'transport_phones'}
            saveLabel="ບັນທຶກເບີໂທຂົນສົ່ງ"
          >
            <div className="rounded-2xl p-3.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-500/20 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed space-y-1">
              <p className="font-extrabold">💡 ວິທີເຮັດວຽກອັດຕະໂນມັດ:</p>
              <p>
                • ຖ້າລູກຄ້າເລືອກ <b>ອານຸສິດ</b> → ບິນຈະໃຊ້ເບີອານຸສິດເປັນເບີຜູ້ຝາກອັດຕະໂນມັດ
              </p>
              <p>
                • ຖ້າລູກຄ້າເລືອກ <b>ຮຸ່ງອາລຸນ</b> → ບິນຈະໃຊ້ເບີຮຸ່ງອາລຸນເປັນເບີຜູ້ຝາກອັດຕະໂນມັດ
              </p>
              <p className="text-indigo-700/80 dark:text-indigo-300/80">
                • ຖ້າປະວ່າງໄວ້ ລະບົບຈະໃຊ້ເບີໂທຫຼັກຂອງຮ້ານ (<b>{shopPhone || '020 5579 6816'}</b>) ແທນ
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Anousith */}
              <div className="p-4 rounded-2xl bg-rose-50/55 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-500/25 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/anousith_logo.png"
                    alt="Anousith Express"
                    className="w-10 h-10 rounded-xl object-cover bg-white border border-rose-200 shadow-xs shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-rose-800 dark:text-rose-200 truncate">
                      ຂົນສົ່ງ ອານຸສິດ
                    </p>
                    <p className="text-[11px] font-semibold text-rose-500 dark:text-rose-400">
                      Anousith Express
                    </p>
                  </div>
                </div>
                <div>
                  <label className={lbl}>ເບີໂທທີ່ລົງທະບຽນກັບອານຸສິດ</label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-rose-400" />
                    <input
                      type="tel"
                      value={transportPhones.anousith}
                      onChange={(e) => setTransportPhones((prev) => ({ ...prev, anousith: e.target.value }))}
                      placeholder={shopPhone ? `ວ່າງໄວ້ = ໃຊ້ ${shopPhone}` : '020 xxxx xxxx'}
                      className={`${inputCls} pl-10 bg-white dark:bg-slate-900`}
                    />
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-rose-100 dark:border-rose-500/20 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-sans font-semibold">ຕົວຢ່າງໃນບິນ:</span>
                  <span className="font-bold text-rose-700 dark:text-rose-300 truncate">
                    ຜູ້ຝາກ: {formatPhoneWithZero(transportPhones.anousith.trim() || shopPhone || '020 5579 6816')}
                  </span>
                </div>
              </div>

              {/* Houng Aloun (HAL) */}
              <div className="p-4 rounded-2xl bg-sky-50/55 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-500/25 space-y-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/hal_logo_official.jpg"
                    alt="HAL Express"
                    className="w-10 h-10 rounded-xl object-cover bg-white border border-sky-200 shadow-xs shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-sky-800 dark:text-sky-200 truncate">
                      ຂົນສົ່ງ ຮຸ່ງອາລຸນ
                    </p>
                    <p className="text-[11px] font-semibold text-sky-500 dark:text-sky-400">
                      HAL Express
                    </p>
                  </div>
                </div>
                <div>
                  <label className={lbl}>ເບີໂທທີ່ລົງທະບຽນກັບຮຸ່ງອາລຸນ</label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-sky-400" />
                    <input
                      type="tel"
                      value={transportPhones.hal}
                      onChange={(e) => setTransportPhones((prev) => ({ ...prev, hal: e.target.value }))}
                      placeholder={shopPhone ? `ວ່າງໄວ້ = ໃຊ້ ${shopPhone}` : '020 xxxx xxxx'}
                      className={`${inputCls} pl-10 bg-white dark:bg-slate-900`}
                    />
                  </div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-sky-100 dark:border-sky-500/20 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                  <span className="text-slate-400 font-sans font-semibold">ຕົວຢ່າງໃນບິນ:</span>
                  <span className="font-bold text-sky-700 dark:text-sky-300 truncate">
                    ຜູ້ຝາກ: {formatPhoneWithZero(transportPhones.hal.trim() || shopPhone || '020 5579 6816')}
                  </span>
                </div>
              </div>
            </div>
          </SettingSection>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          CATEGORY 1: ຮ້ານຄ້າ & ການຊຳລະ (Shop Profile, Storefront & BCEL QR)
         ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'shop' && (
        <div className="space-y-5">
          {/* Card 1: Basic Shop Profile */}
          <SettingSection
            label="ຂໍ້ມູນພື້ນຖານຮ້ານຄ້າ"
            subtitle="ຊື່ຮ້ານ, ເບີໂທຕິດຕໍ່ ແລະ ຮູບໂລໂກ້ປະຈຳຮ້ານ"
            color="bg-violet-500/10 text-violet-600 dark:text-violet-400"
            icon={<Store className="w-5 h-5" />}
            onSave={handleSaveShopInfo}
            saving={savingSection === 'shop'}
            saveLabel="ບັນທຶກຂໍ້ມູນຮ້ານຄ້າ"
          >
            {/* Logo Upload Row */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-700/50">
              <div className="relative w-20 h-20 rounded-2xl overflow-hidden border-2 border-white dark:border-slate-700 shadow-md bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0">
                {shopLogo ? (
                  <>
                    <img src={shopLogo} alt="Shop Logo" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setShopLogo('')}
                      className="absolute top-1 right-1 bg-black/60 hover:bg-black text-white rounded-full p-1 transition-colors cursor-pointer"
                      title="ລຶບຮູບໂລໂກ້"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <Store className="w-8 h-8 text-white" />
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    id="shopLogoUpload"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setSavingSection('shop');
                      try {
                        const { uploadImageDirect } = await import('@/app/lib/uploadImage');
                        const url = await uploadImageDirect(file);
                        setShopLogo(url);
                        showToast('success', 'ອັບໂຫຼດຮູບໂລໂກ້ສຳເລັດແລ້ວ! ຢ່າລືມກົດບັນທຶກ');
                      } catch {
                        showToast('error', 'ອັບໂຫຼດຮູບໂລໂກ້ລົ້ມເຫຼວ');
                      } finally {
                        setSavingSection(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => document.getElementById('shopLogoUpload')?.click()}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-2 shadow-xs transition-all cursor-pointer active:scale-95"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>ອັບໂຫຼດຮູບໂລໂກ້ຮ້ານ</span>
                  </button>
                  <span className="text-[11px] text-slate-400">ຫຼື ວາງລິ້ງຮູບພາບດ້ານລຸ່ມ</span>
                </div>
                <div className="relative">
                  <ImageIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={shopLogo}
                    onChange={(e) => setShopLogo(e.target.value)}
                    placeholder="https://... (URL ຮູບໂລໂກ້ຮ້ານ)"
                    className={`${inputCls} pl-10 h-10 text-xs`}
                  />
                </div>
              </div>
            </div>

            {/* Shop Name & Phone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={lbl}>ຊື່ຮ້ານຄ້າ (Shop Name)</label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="ຕົວຢ່າງ: ຮ້ານ ນໍ້າຝົນ"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={lbl}>ເບີໂທຕິດຕໍ່ຮ້ານ (Shop Phone)</label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    placeholder="020 xxxx xxxx"
                    className={`${inputCls} pl-10`}
                  />
                </div>
              </div>
            </div>

            {/* Per-Transport Registered Sender Phones */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-indigo-500" />
                    <span>ເບີໂທລົງທະບຽນບໍລິສັດຂົນສົ່ງ (ປ່ຽນອັດຕະໂນມັດຕອນປຣິ້ນ/ຄັດລອກບິນ)</span>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    ຖ້າປ່ອຍວ່າງໄວ້ ລະບົບຈະໃຊ້ເບີໂທຫຼັກຂອງຮ້ານ ({shopPhone || '020 xxxx xxxx'}) ແທນອັດຕະໂນມັດ
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-500/20 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                    <img src="/anousith_logo.png" alt="Anousith" className="w-6 h-6 rounded-lg object-cover bg-white border border-rose-200/80 shadow-2xs" />
                    <span>ອານຸສິດ (Anousith Express)</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-rose-400" />
                    <input
                      type="tel"
                      value={transportPhones.anousith}
                      onChange={(e) => setTransportPhones((prev) => ({ ...prev, anousith: e.target.value }))}
                      placeholder={shopPhone ? `ຄ່າເລີ່ມຕົ້ນ: ${shopPhone}` : '020 xxxx xxxx'}
                      className={`${inputCls} pl-10 bg-white dark:bg-slate-900`}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-sky-50/50 dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-500/20 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-extrabold text-sky-700 dark:text-sky-300">
                    <img src="/hal_logo_official.jpg" alt="HAL" className="w-6 h-6 rounded-lg object-cover bg-white border border-sky-200/80 shadow-2xs" />
                    <span>ຮຸ່ງອາລຸນ (HAL Express)</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-sky-400" />
                    <input
                      type="tel"
                      value={transportPhones.hal}
                      onChange={(e) => setTransportPhones((prev) => ({ ...prev, hal: e.target.value }))}
                      placeholder={shopPhone ? `ຄ່າເລີ່ມຕົ້ນ: ${shopPhone}` : '020 xxxx xxxx'}
                      className={`${inputCls} pl-10 bg-white dark:bg-slate-900`}
                    />
                  </div>
                </div>
              </div>
            </div>
          </SettingSection>

          {/* Card 2: Shop Payment QR Code (BCEL One / Bank Transfer — Always available for all shops) */}
          <SettingSection
            label="QR Code ຮັບເງິນ & ບັນຊີຮ້ານ (BCEL One)"
            subtitle="ສະແດງຮູບ QR Code ແລະ ເລກບັນຊີໃນໜ້າຕື່ມທີ່ຢູ່ລູກຄ້າ (/shipping) ແລະ ໜ້າຮ້ານອອນລາຍ ເພື່ອໃຫ້ລູກຄ້າສະແກນໂອນມັດຈຳໄດ້ທັນທີ"
            color="bg-sky-500/10 text-sky-600 dark:text-sky-400"
            icon={<CreditCard className="w-5 h-5" />}
            onSave={handleSaveShopInfo}
            saving={savingSection === 'shop'}
            saveLabel="ບັນທຶກ QR Code & ບັນຊີຮ້ານ"
          >
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 rounded-2xl bg-gradient-to-br from-sky-50/70 via-white to-emerald-50/50 dark:from-sky-950/25 dark:via-slate-900 dark:to-emerald-950/20 border border-sky-200/70 dark:border-sky-500/25">
              <div className="relative w-32 h-32 sm:w-36 sm:h-36 mx-auto sm:mx-0 rounded-2xl overflow-hidden border-2 border-white dark:border-slate-700 bg-white p-2 flex items-center justify-center shrink-0 shadow-md">
                {bcelQrImage ? (
                  <>
                    <img src={bcelQrImage} alt="Shop QR Code" className="w-full h-full object-contain" />
                    <button
                      type="button"
                      onClick={() => setBcelQrImage('')}
                      className="absolute top-1.5 right-1.5 bg-black/65 hover:bg-black text-white rounded-full p-1 transition-colors cursor-pointer"
                      title="ລຶບຮູບ QR Code"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-1 text-slate-300 dark:text-slate-600">
                    <QrCodeIcon className="w-12 h-12" />
                    <span className="text-[10px] font-bold text-slate-400">ຍັງບໍ່ມີ QR</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="file"
                    accept="image/*"
                    id="bcelQrUpload"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setSavingSection('shop');
                      try {
                        const url = await uploadImageDirect(file);
                        setBcelQrImage(url);
                        showToast('success', 'ອັບໂຫຼດຮູບ QR Code ສຳເລັດ! ຢ່າລືມກົດປຸ່ມ "ບັນທຶກ QR Code & ບັນຊີຮ້ານ"');
                      } catch {
                        showToast('error', 'ອັບໂຫຼດຮູບ QR Code ບໍ່ສຳເລັດ');
                      } finally {
                        setSavingSection(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => document.getElementById('bcelQrUpload')?.click()}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:brightness-105 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm shadow-sky-600/25 transition-all cursor-pointer active:scale-95"
                  >
                    <UploadCloud className="w-4 h-4" />
                    <span>{bcelQrImage ? 'ປ່ຽນຮູບ QR Code ຮ້ານ' : 'ອັບໂຫຼດຮູບ QR Code ຮ້ານ'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  ຮອງຮັບຮູບ BCEL One QR ຫຼື ຄິວອາໂຄ້ດທະນາຄານ — ລູກຄ້າຈະເຫັນຮູບນີ້ຕອນກົດແຈ້ງໂອນມັດຈຳ 20,000 ₭ ໃນໜ້າຕື່ມທີ່ຢູ່
                </p>
                <div className="relative">
                  <QrCodeIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={bcelQrImage}
                    onChange={(e) => setBcelQrImage(e.target.value)}
                    placeholder="https://... (ຫຼື ວາງລິ້ງຮູບ QR Code)"
                    className={`${inputCls} pl-10 h-10 text-xs bg-white dark:bg-slate-900`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={lbl}>ຊື່ບັນຊີຮັບເງິນ (BCEL / ທະນາຄານ)</label>
                <input
                  type="text"
                  value={bcelAccountName}
                  onChange={(e) => setBcelAccountName(e.target.value)}
                  placeholder="ຊື່ເຈົ້າຂອງບັນຊີ..."
                  className={inputCls}
                />
              </div>
              <div>
                <label className={lbl}>ເລກບັນຊີ (ທາງເລືອກ)</label>
                <input
                  type="text"
                  value={bcelAccountNumber}
                  onChange={(e) => setBcelAccountNumber(e.target.value)}
                  placeholder="010-xx-xx-xxxxxxxx-xxx"
                  className={`${inputCls} font-mono`}
                />
              </div>
            </div>
          </SettingSection>

          {/* Card 3: Online Storefront (Only shown if allowStorefront is enabled) */}
          {allowStorefront ? (
            <>
              <SettingSection
                label="ໜ້າຮ້ານອອນລາຍ & ປະກາດຮ້ານ"
                subtitle="ລິ້ງໜ້າຮ້ານສຳລັບລູກຄ້າສັ່ງຊື້ເອງ ແລະ ຂໍ້ຄວາມຕ້ອນຮັບ"
                color="bg-teal-500/10 text-teal-600 dark:text-teal-400"
                icon={<Globe className="w-5 h-5" />}
                onSave={handleSaveShopInfo}
                saving={savingSection === 'shop'}
                saveLabel="ບັນທຶກໜ້າຮ້ານອອນລາຍ"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label className={lbl}>ລະຫັດຮ້ານຄ້າ (Shop Slug)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-600 dark:text-teal-400 font-mono font-bold text-sm">
                        @
                      </span>
                      <input
                        type="text"
                        value={shopSlug}
                        onChange={(e) => setShopSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                        placeholder="namfon"
                        className={`${inputCls} pl-8 font-mono font-bold text-teal-600 dark:text-teal-400`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      ໃຊ້ພາສາອັງກິດ ຫຼື ຕົວເລກ ເພື່ອແຍກລິ້ງໜ້າຮ້ານຂອງທ່ານໂດຍສະເພາະ
                    </p>
                  </div>

                  {/* Customer URL Box */}
                  <div className="bg-teal-50/70 dark:bg-teal-500/10 rounded-2xl p-3.5 border border-teal-200/70 dark:border-teal-500/20">
                    <span className="text-[11px] font-bold text-teal-800 dark:text-teal-300 block">
                      🔗 ລິ້ງໜ້າຮ້ານສຳລັບສົ່ງໃຫ້ລູກຄ້າ:
                    </span>
                    <code className="text-xs font-mono font-bold text-teal-700 dark:text-teal-200 truncate block mt-1">
                      {storefrontUrl}
                    </code>
                    <div className="flex items-center gap-2 mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(storefrontUrl);
                          setCopiedSlugLink(true);
                          setTimeout(() => setCopiedSlugLink(false), 2000);
                        }}
                        className="flex-1 py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copiedSlugLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedSlugLink ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກລິ້ງ'}</span>
                      </button>
                      <a
                        href={storefrontUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-xl bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 border border-teal-200 dark:border-teal-500/30 hover:bg-teal-50 text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <span>ເປີດເບິ່ງ</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={lbl}>
                    <Megaphone className="w-3.5 h-3.5 inline mr-1.5 text-teal-500" />
                    ຂໍ້ຄວາມແຈ້ງເຕືອນເທິງສຸດຂອງໜ້າຮ້ານ (Storefront Announcement)
                  </label>
                  <input
                    type="text"
                    value={shopNotice}
                    onChange={(e) => setShopNotice(e.target.value)}
                    placeholder="🎉 ຍິນດີຕ້ອນຮັບ! ສິນຄ້າພ້ອມສົ່ງ ແລະ ພຣີອໍເດີ ຈັດສົ່ງໄວທົ່ວປະເທດ"
                    className={inputCls}
                  />
                </div>
              </SettingSection>
            </>
          ) : (
            <div className={`${card} border-dashed flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    🚫 ບັນຊີຮ້ານຄ້ານີ້ບໍ່ໄດ້ເປີດໃຊ້ງານ &quot;ໜ້າຮ້ານອອນລາຍ&quot;
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    ຮ້ານຄ້ານີ້ຖືກຕັ້ງຄ່າໃຫ້ໃຊ້ງານສະເພາະລະບົບບັນທຶກ ແລະ ຈັດການອໍເດີ (PreOrder App) ເທົ່ານັ້ນ ຫາກຕ້ອງການເປີດໃຊ້ງານໜ້າຮ້ານອອນລາຍ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບຫຼັກ (Admin)
                  </p>
                </div>
              </div>
              {isPrimaryAdmin && (
                <button
                  type="button"
                  onClick={() => navigateSettingsTab('shops')}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                >
                  ໄປທີ່ຈັດການສິດຮ້ານຄ້າ →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
