'use client';

import React from 'react';
import {
  Clock,
  Percent,
  Ruler,
  Eye,
  Loader2,
  XCircle,
  Image as ImageIcon,
  UploadCloud,
} from 'lucide-react';
import { deleteImageByUrl } from '@/app/lib/uploadImage';
import { inputCls, lbl, SettingSection, Toggle } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsGeneralTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    appZoom,
    setAppZoom,
    activeTab,
    shopSlug,
    shippingTime,
    setShippingTime,
    defaultDeposit,
    setDefaultDeposit,
    availableSizes,
    setAvailableSizes,
    showProfit,
    setShowProfit,
    darkDefault,
    setDarkDefault,
    showOtherServices,
    setShowOtherServices,
    showHomeFinance,
    setShowHomeFinance,
    banners,
    setBanners,
    showBanners,
    setShowBanners,
    uploadingBanner,
    savingSection,
    fileInputRef,
    handleSaveConditions,
    handleSaveBanners,
    handleSaveDisplay,
    handleBannerUpload,
  } = ctx;

  return (
    <>
      {activeTab === 'general' && (
        <div className="space-y-5">
          {/* Card 1: Order Conditions */}
          <SettingSection
            label="ເງື່ອນໄຂການສັ່ງຊື້ເລີ່ມຕົ້ນ"
            subtitle="ໄລຍະເວລາຈັດສົ່ງ, ເປີເຊັນມັດຈຳ ແລະ ໄຊ້ສິນຄ້າທີ່ໃຊ້ເລື້ອຍໆ"
            color="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            icon={<Clock className="w-5 h-5" />}
            onSave={handleSaveConditions}
            saving={savingSection === 'conditions'}
            saveLabel="ບັນທຶກເງື່ອນໄຂສັ່ງຊື້"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={lbl}>ໄລຍະເວລາລໍຄອຍສິນຄ້າ</label>
                <input
                  type="text"
                  value={shippingTime}
                  onChange={(e) => setShippingTime(e.target.value)}
                  placeholder="1-2 ອາທິດ"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={lbl}>ມັດຈຳເລີ່ມຕົ້ນ (%)</label>
                <div className="relative">
                  <Percent className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={defaultDeposit}
                    onChange={(e) => setDefaultDeposit(e.target.value)}
                    placeholder="0"
                    className={`${inputCls} pl-10`}
                  />
                </div>
              </div>
            </div>

            <div>
              <label className={lbl}>ໄຊ້ສິນຄ້າທີ່ມີ (ໃຊ້ເຄື່ອງໝາຍຈຸດ , ຄັ່ນ)</label>
              <div className="relative">
                <Ruler className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={availableSizes}
                  onChange={(e) => setAvailableSizes(e.target.value)}
                  placeholder="S, M, L, XL, XXL"
                  className={`${inputCls} pl-10`}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {availableSizes
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((s) => (
                    <span
                      key={s}
                      className="text-xs font-bold px-3 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-500/20"
                    >
                      {s}
                    </span>
                  ))}
              </div>
            </div>
          </SettingSection>

          {/* Card 2: Display & UI Zoom */}
          <SettingSection
            label="ການສະແດງຜົນ & ໜ້າຈໍແອັບ"
            subtitle="ປັບການສະແດງກຳໄລ, ໂໝດມືດ ແລະ ຂະໜາດຕົວໜັງສື/ໜ້າຈໍ"
            color="bg-purple-500/10 text-purple-600 dark:text-purple-400"
            icon={<Eye className="w-5 h-5" />}
            onSave={handleSaveDisplay}
            saving={savingSection === 'display'}
            saveLabel="ບັນທຶກການສະແດງຜົນ"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Toggle
                checked={showProfit}
                onChange={() => setShowProfit(!showProfit)}
                label="ສະແດງກຳໄລ / ຕົ້ນທຶນ"
                desc="ເປີດ/ປິດສ່ວນຄຳນວນກຳໄລໃນໜ້າອໍເດີ"
              />
              <Toggle
                checked={darkDefault}
                onChange={() => setDarkDefault(!darkDefault)}
                label="Dark Mode ເປັນຄ່າຕັ້ງຕົ້ນ"
                desc="ເປີດໃຊ້ໂໝດມືດອັດຕະໂນມັດ"
              />
              <div className="sm:col-span-2">
                <Toggle
                  checked={showOtherServices}
                  onChange={() => setShowOtherServices(!showOtherServices)}
                  label='ສະແດງແຖບ "ບໍລິການອື່ນໆ" ໜ້າຫຼັກ'
                  desc={`ເປີດ/ປິດສະເພາະບັນຊີ @${shopSlug} (ບັນຊີຮ້ານອື່ນບໍ່ຖືກປ່ຽນແປງ)`}
                />
              </div>
              <div className="sm:col-span-2">
                <Toggle
                  checked={showHomeFinance}
                  onChange={() => setShowHomeFinance(!showHomeFinance)}
                  label="ສະແດງສະຫຼຸບການເງິນໜ້າຫຼັກ"
                  desc={`ເປີດ/ປິດ ຍອດຂາຍ-ກຳໄລໜ້າຫຼັກ ສະເພາະບັນຊີ @${shopSlug} (ຍັງເບິ່ງໄດ້ໃນໜ້າລາຍງານ)`}
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-100">ຂະໜາດໜ້າຈໍ (App Zoom)</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">ປັບຂະໜາດການສະແດງຜົນຂອງແອັບ</p>
                </div>
                <div className="flex items-center gap-2">
                  {appZoom !== 100 && (
                    <button
                      type="button"
                      onClick={() => setAppZoom(100)}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 cursor-pointer"
                    >
                      ຄືນຄ່າ 100%
                    </button>
                  )}
                  <span className="text-sm font-black text-violet-600 dark:text-violet-400 bg-violet-100 dark:bg-violet-500/20 px-3 py-1 rounded-xl">
                    {appZoom}%
                  </span>
                </div>
              </div>
              <input
                type="range"
                min="30"
                max="150"
                step="5"
                value={appZoom}
                onChange={(e) => setAppZoom(Number(e.target.value))}
                className="w-full mt-2 accent-violet-600 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-semibold px-1 mt-1">
                <span>30%</span>
                <span>100% (ປົກກະຕິ)</span>
                <span>150%</span>
              </div>
            </div>
          </SettingSection>

          {/* Card 3: Banner Ads (Primary System Admin Only) */}
          {shopSlug === 'namfon' && (
          <SettingSection
            label="ປ້າຍໂຄສະນາໜ້າຫຼັກ (Banner Ads)"
            subtitle="ເປີດ/ປິດ ຫຼື ອັບໂຫຼດຮູບປ້າຍໂປສເຕີໃນໜ້າຫຼັກ (ສູງສຸດ 5 ປ້າຍ)"
            color="bg-sky-500/10 text-sky-600 dark:text-sky-400"
            icon={<ImageIcon className="w-5 h-5" />}
            onSave={handleSaveBanners}
            saving={savingSection === 'banners'}
            saveLabel="ບັນທຶກປ້າຍໂຄສະນາ"
          >
            <Toggle
              label="ສະແດງປ້າຍໂຄສະນາໃນໜ້າຫຼັກ (Show Banners)"
              desc={
                showBanners
                  ? 'ກຳລັງເປີດສະແດງປ້າຍໂຄສະນາໃນໜ້າຫຼັກ'
                  : 'ປິດຢູ່ — ຈະບໍ່ມີປ້າຍໂຄສະນາສະແດງໃນໜ້າຫຼັກ'
              }
              checked={showBanners}
              onChange={() => setShowBanners(!showBanners)}
            />

            <div className="space-y-3">
              <label className={lbl}>ເພີ່ມຮູບພາບປ້າຍໂຄສະນາ (800 x 400 px)</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <ImageIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    id="newBannerUrl"
                    placeholder="https://... (ໃສ່ລິ້ງຮູບ ຫຼື ກົດປຸ່ມອັບໂຫຼດ)"
                    className={`${inputCls} pl-10`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = (e.target as HTMLInputElement).value;
                        if (val && banners.length < 5) {
                          setBanners((prev) => [...prev, val]);
                          (e.target as HTMLInputElement).value = '';
                        }
                      }
                    }}
                  />
                </div>
                <input
                  type="file"
                  accept="image/*"
                  ref={fileInputRef}
                  onChange={handleBannerUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => {
                    const input = document.getElementById('newBannerUrl') as HTMLInputElement;
                    if (input && input.value && banners.length < 5) {
                      setBanners((prev) => [...prev, input.value]);
                      input.value = '';
                    } else if (banners.length < 5) {
                      fileInputRef.current?.click();
                    }
                  }}
                  disabled={uploadingBanner || banners.length >= 5}
                  className="flex items-center justify-center gap-2 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl font-bold text-xs sm:text-sm transition-colors border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {uploadingBanner ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <UploadCloud className="w-4 h-4" />
                      <span>ເພີ່ມຮູບ</span>
                    </>
                  )}
                </button>
              </div>

              {banners.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {banners.map((url, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 relative group aspect-[2/1]"
                    >
                      <img src={url} alt={`Banner ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => { void deleteImageByUrl(url); setBanners((prev) => prev.filter((_, i) => i !== idx)); }}
                        className="absolute top-2 right-2 w-8 h-8 rounded-full bg-rose-500/90 text-white flex items-center justify-center shadow-md hover:bg-rose-600 transition-colors cursor-pointer"
                      >
                        <XCircle className="w-5 h-5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SettingSection>
          )}
        </div>
      )}
    </>
  );
}
