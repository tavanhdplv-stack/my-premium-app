'use client';

import React from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Share2,
  Plus,
  Trash2,
  Upload,
  Truck,
  RefreshCw,
  QrCode,
  CreditCard,
  Settings,
  Sparkles,
  Phone,
  Filter,
  Tag,
  Store,
  Download,
  Smartphone,
  Megaphone,
  Camera,
} from 'lucide-react';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { FacebookIcon, TikTokIcon, InstagramIcon } from '@/app/storefront/components/SocialIcons';
import { formatPriceInput, DEFAULT_CATEGORIES, formatLaoPhone, getWhatsAppNumber } from '@/app/storefront/storeData';
import { CATEGORIES } from './storefrontManagerConstants';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontSettingsTab({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    activeTab,
    deferredPrompt,
    isStandaloneApp,
    setShowInstallGuideModal,
    copiedInstallLink,
    products,
    settings,
    tempSettings,
    setTempSettings,
    uploadingQR,
    savingSettings,
    newCategoryInput,
    setNewCategoryInput,
    handleInstallApp,
    handleCopyInstallLink,
    handleQRFileChange,
    handleSaveSettings,
    allStoreCategories,
    handleToggleCategory,
    handleEnableAllCategories,
    handleDisableAllCategories,
    handleAddCustomCategory,
    handleDeleteCustomCategory,
  } = ctx;

  return (
    <>
      {activeTab === 'settings' && (
        <div className="space-y-6 max-w-3xl pb-36">
          {/* Header Banner & Mobile Quick Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-[28px] bg-gradient-to-r from-teal-600 via-teal-700 to-emerald-700 text-white shadow-xl shadow-teal-900/15">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 shadow-inner">
                <Settings className="w-6 h-6 stroke-[2.3]" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-xl font-black truncate">
                  ຕັ້ງຄ່າຂໍ້ມູນຮ້ານຄ້າ & ຊ່ອງທາງຕິດຕໍ່
                </h2>
                <p className="text-xs text-teal-100/90 mt-0.5 line-clamp-1">
                  ຈັດການຊື່ຮ້ານ, ເບີໂທ, ເພຈ Facebook, TikTok, ບັນຊີ BCEL QR ແລະ ຄ່າຈັດສົ່ງ
                </p>
              </div>
            </div>

            <button
              type="submit"
              form="store-settings-form"
              disabled={savingSettings}
              className="h-11 px-5 rounded-2xl bg-white text-teal-800 hover:bg-teal-50 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer shrink-0"
            >
              {savingSettings ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
                  <span>ກຳລັງບັນທຶກ...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[3] text-teal-600" />
                  <span>ບັນທຶກການຕັ້ງຄ່າ</span>
                </>
              )}
            </button>
          </div>

          <form id="store-settings-form" onSubmit={handleSaveSettings} className="space-y-6">
            {/* ── CARD 1: SHOP BASIC INFO & NOTICE BANNER ── */}
            <div className="p-5 sm:p-7 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-5 transition-all">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shadow-xs shrink-0">
                  <Store className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    ຂໍ້ມູນພື້ນຖານຮ້ານຄ້າ & ປ້າຍແຈ້ງເຕືອນ
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    ກຳນົດຊື່ຮ້ານ, ເບີໂທລະສັບ ແລະ ຂໍ້ຄວາມແຈ້ງເຕືອນສຳລັບສະແດງໜ້າຮ້ານ
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {/* Shop Name */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <span>ຊື່ຮ້ານຄ້າ (Shop Name)</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={tempSettings.shopName}
                      onChange={(e) => setTempSettings({ ...tempSettings, shopName: e.target.value })}
                      placeholder="ເຊັ່ນ: ຮ້ານ ນໍ້າຝົນ (Namfon Shop)"
                      className="w-full h-12 pl-11 pr-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-all"
                    />
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <Store className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    </div>
                  </div>
                </div>

                {/* Shop Phone */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <span>ເບີໂທລະສັບຮ້ານ (Phone / WhatsApp)</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={tempSettings.shopPhone}
                      onChange={(e) => setTempSettings({ ...tempSettings, shopPhone: e.target.value })}
                      placeholder="020 5579 6816"
                      className="w-full h-12 pl-11 pr-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-all font-mono"
                    />
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <Phone className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1.5">
                    <span>💡 ເບີນີ້ຈະເຊື່ອມຕໍ່ກັບປຸ່ມໂທ ແລະ ປຸ່ມ WhatsApp ຂອງຮ້ານອັດຕະໂນມັດ</span>
                  </p>
                </div>

                {/* Shop Notice Banner */}
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                    <span>ຂໍ້ຄວາມແຈ້ງເຕືອນແຖບເທິງ (Notice Banner)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={tempSettings.shopNotice}
                      onChange={(e) => setTempSettings({ ...tempSettings, shopNotice: e.target.value })}
                      placeholder="🎉 ສັ່ງຄົບ 300,000 ₭ ສົ່ງຟຣີທົ່ວປະເທດ! ສິນຄ້າພ້ອມສົ່ງ..."
                      className="w-full h-12 pl-11 pr-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 transition-all"
                    />
                    <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <Megaphone className="w-4 h-4 text-amber-500" />
                    </div>
                  </div>

                  {/* Live Banner Preview */}
                  {tempSettings.shopNotice && (
                    <div className="mt-2.5 p-3 rounded-2xl bg-gradient-to-r from-teal-50 to-emerald-50 dark:from-teal-950/30 dark:to-emerald-950/30 border border-teal-200/60 dark:border-teal-800/50 flex items-center gap-2 text-xs text-teal-800 dark:text-teal-200 font-semibold">
                      <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[10px] text-teal-600 dark:text-teal-400 font-bold uppercase block tracking-wider">
                          ຕົວຢ່າງປ້າຍແຈ້ງເຕືອນໜ້າຮ້ານ:
                        </span>
                        <span className="truncate block mt-0.5">{tempSettings.shopNotice}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

            {/* ── CARD: 🏷️ ຈັດການໝວດໝູ່ສິນຄ້າ (MANAGE PRODUCT CATEGORIES) ── */}
            <div className="p-5 sm:p-7 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-5 transition-all">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shadow-xs shrink-0">
                    <Tag className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <span>ຈັດການໝວດໝູ່ສິນຄ້າ (Product Categories)</span>
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      ເລືອກຕັ້ງຄ່າວ່າຈະໃຫ້ສະແດງໝວດໝູ່ໃດແດ່ຢູ່ໜ້າຮ້ານ ແລະ ເພີ່ມໝວດໝູ່ໃໝ່ໄດ້ຕາມໃຈ
                    </p>
                  </div>
                </div>

                {/* Master Switch: Show/Hide Category Bar */}
                <div className="flex items-center gap-2.5 self-start sm:self-auto bg-slate-50 dark:bg-slate-800/80 p-1.5 px-3 rounded-2xl border border-slate-200/70 dark:border-slate-700">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {tempSettings.showCategories !== false ? 'ເປີດແຖບໝວດໝູ່' : 'ເຊື່ອງແຖບໝວດໝູ່'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setTempSettings((prev) => ({
                        ...prev,
                        showCategories: prev.showCategories === false ? true : false,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      tempSettings.showCategories !== false ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                    role="switch"
                    aria-checked={tempSettings.showCategories !== false}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        tempSettings.showCategories !== false ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {tempSettings.showCategories !== false && (() => {
                const currentEnabled = Array.isArray(tempSettings.enabledCategories)
                  ? tempSettings.enabledCategories
                  : DEFAULT_CATEGORIES;
                const enabledCount = allStoreCategories.filter((c) => currentEnabled.includes(c)).length;

                return (
                  <div className="space-y-4 pt-1">
                    {/* Category Filter Selection Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-2xl bg-teal-50/60 dark:bg-teal-950/20 border border-teal-200/70 dark:border-teal-800/50">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Sparkles className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        <span className="text-xs font-black text-teal-900 dark:text-teal-200">
                          ເລືອກໝວດໝູ່ທີ່ຕ້ອງການໃຫ້ສະແດງຢູ່ໜ້າຮ້ານ:
                        </span>
                        <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-teal-200/60 dark:bg-teal-800 text-teal-900 dark:text-teal-100">
                          {enabledCount} / {allStoreCategories.length} ເປີດຢູ່
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={handleEnableAllCategories}
                          className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-slate-700 text-teal-700 dark:text-teal-300 font-bold text-xs border border-teal-200 dark:border-teal-700 transition-all active:scale-95 cursor-pointer shadow-2xs"
                        >
                          ✓ ເປີດທັງໝົດ
                        </button>
                        <button
                          type="button"
                          onClick={handleDisableAllCategories}
                          className="px-2.5 py-1 rounded-xl bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-slate-700 text-rose-600 dark:text-rose-400 font-bold text-xs border border-rose-200 dark:border-rose-900/50 transition-all active:scale-95 cursor-pointer shadow-2xs"
                        >
                          ✕ ປິດທັງໝົດ
                        </button>
                      </div>
                    </div>

                    {/* Grid of category items */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {allStoreCategories.map((cat) => {
                        const isEnabled = currentEnabled.includes(cat);
                        const prodCount = products.filter((p) => p.category === cat).length;
                        const isCustom = (tempSettings.customCategories || []).includes(cat);

                        return (
                          <div
                            key={cat}
                            onClick={() => handleToggleCategory(cat)}
                            className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                              isEnabled
                                ? 'bg-white dark:bg-slate-800/90 border-teal-500/60 dark:border-teal-500/50 shadow-sm ring-1 ring-teal-500/20'
                                : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-60 hover:opacity-90'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 font-bold text-sm ${
                                  isEnabled
                                    ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                                    : 'bg-slate-200 dark:bg-slate-700 text-slate-400'
                                }`}
                              >
                                <Tag className="w-4 h-4 stroke-[2.2]" />
                              </div>
                              <div className="min-w-0">
                                <span className="text-xs font-black text-slate-900 dark:text-white block truncate">
                                  {cat}
                                </span>
                                <span className="text-[10px] text-slate-400 block mt-0.5">
                                  {prodCount} ສິນຄ້າ {isCustom ? '• ໝວດເພີ່ມເອງ' : ''}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                              {isCustom && prodCount === 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCustomCategory(cat)}
                                  className="w-6 h-6 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer"
                                  title="ລຶບໝວດໝູ່ນີ້"
                                >
                                  <Trash2 className="w-3.5 h-3.5 stroke-[2.2]" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleToggleCategory(cat)}
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                  isEnabled ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-700'
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                    isEnabled ? 'translate-x-4' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Add Custom Category Form */}
                    <div className="pt-2 border-t border-slate-100 dark:border-white/5 space-y-1.5">
                      <label className="text-xs font-black text-slate-800 dark:text-slate-200 block">
                        + ເພີ່ມໝວດໝູ່ສິນຄ້າໃໝ່ (Custom Category):
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newCategoryInput}
                          onChange={(e) => setNewCategoryInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomCategory();
                            }
                          }}
                          placeholder="ເຊັ່ນ: ອາຫານ/ເຄື່ອງດື່ມ, ເຄື່ອງປະດັບ, ໂປຣໂມຊັ່ນ..."
                          className="flex-1 h-11 px-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none focus:border-teal-500"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomCategory}
                          className="h-11 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shrink-0 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shadow-sm"
                        >
                          <Plus className="w-4 h-4 stroke-[3]" />
                          <span>ເພີ່ມໝວດ</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
              </div>

            {/* ── CARD 2: SOCIAL MEDIA & CHANNELS (Facebook, TikTok, WhatsApp) ── */}
            <div className="p-5 sm:p-7 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-5 transition-all">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-blue-500/25 shrink-0">
                    <Share2 className="w-5 h-5 stroke-[2.3]" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <span>ຊ່ອງທາງໂຊຊຽວມີເດຍ & ລິ້ງຕິດຕໍ່</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                        ໃໝ່ ✨
                      </span>
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                      ໃສ່ລິ້ງເພຈ Facebook ແລະ ຊ່ອງ TikTok ເພື່ອໃຫ້ລູກຄ້າກົດຕິດຕາມ ແລະ ເບິ່ງສິນຄ້າໄດ້ງ່າຍ
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                {/* 1. Facebook Page */}
                <div className="p-4 sm:p-4.5 rounded-2xl bg-gradient-to-br from-blue-50/70 to-slate-50 dark:from-blue-950/25 dark:to-slate-800/60 border border-blue-200/70 dark:border-blue-800/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-[#1877F2] text-white flex items-center justify-center shrink-0 shadow-2xs">
                        <FacebookIcon className="w-3.5 h-3.5" />
                      </div>
                      <span>ລິ້ງເພຈ Facebook (Facebook Page URL)</span>
                    </label>
                    {tempSettings.facebookUrl && (
                      <a
                        href={tempSettings.facebookUrl.startsWith('http') ? tempSettings.facebookUrl : `https://${tempSettings.facebookUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 active:scale-95 transition-all"
                      >
                        <span>ເປີດທົດສອບ</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="url"
                      value={tempSettings.facebookUrl || ''}
                      onChange={(e) => setTempSettings({ ...tempSettings, facebookUrl: e.target.value })}
                      placeholder="https://www.facebook.com/namfonshop"
                      className="w-full h-11 pl-4 pr-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none focus:border-blue-500 transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <FacebookIcon className="w-4 h-4 text-blue-500" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ຕົວຢ່າງ: <span className="font-mono text-slate-600 dark:text-slate-300">https://www.facebook.com/profile.php?id=...</span> ຫຼື <span className="font-mono text-slate-600 dark:text-slate-300">https://www.facebook.com/yourpagename</span>
                  </p>
                  {tempSettings.facebookUrl && /facebook\.com\/share\//i.test(tempSettings.facebookUrl) && (
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 leading-relaxed">
                      ⚠️ ລິ້ງແຊຣ໌ (/share/) ອາດເປີດບໍ່ໄດ້ໃນ TikTok — ແນະນຳໃຫ້ປ່ຽນເປັນລິ້ງໜ້າເພຈໂດຍກົງ
                    </p>
                  )}
                </div>

                {/* 2. TikTok Channel */}
                <div className="p-4 sm:p-4.5 rounded-2xl bg-gradient-to-br from-slate-100/70 to-slate-50 dark:from-slate-800/50 dark:to-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <div className="w-6 h-6 rounded-lg bg-black text-white flex items-center justify-center shrink-0 shadow-2xs">
                        <TikTokIcon className="w-3.5 h-3.5" />
                      </div>
                      <span>ລິ້ງຊ່ອງ TikTok ຫຼື TikTok Shop</span>
                    </label>
                    {(tempSettings.tiktokShopUrl || tempSettings.tiktokMainUrl) && (
                      <a
                        href={(tempSettings.tiktokShopUrl || tempSettings.tiktokMainUrl || '').startsWith('http')
                          ? (tempSettings.tiktokShopUrl || tempSettings.tiktokMainUrl)
                          : `https://${tempSettings.tiktokShopUrl || tempSettings.tiktokMainUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-slate-800 dark:text-slate-200 hover:underline flex items-center gap-1 active:scale-95 transition-all"
                      >
                        <span>ເປີດທົດສອບ</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="url"
                      value={tempSettings.tiktokShopUrl || tempSettings.tiktokMainUrl || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTempSettings({ ...tempSettings, tiktokShopUrl: val, tiktokMainUrl: val });
                      }}
                      placeholder="https://www.tiktok.com/@namfonshop"
                      className="w-full h-11 pl-4 pr-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white outline-none focus:border-slate-800 dark:focus:border-slate-400 transition-colors"
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                      <TikTokIcon className="w-4 h-4 text-black dark:text-white" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    ຕົວຢ່າງ: <span className="font-mono text-slate-600 dark:text-slate-300">https://www.tiktok.com/@youraccount</span>
                  </p>
                </div>

                {/* 3. WhatsApp Direct Sync Note */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#25D366]/10 dark:bg-[#25D366]/15 border border-[#25D366]/30 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-2xs">
                      <WhatsAppIcon className="w-5 h-5 fill-white" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                        ວັອດແອັບ (WhatsApp) ຂອງຮ້ານ
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 block truncate">
                        ເຊື່ອມຕໍ່ກັບເບີ: <strong>{formatLaoPhone(tempSettings.shopPhone) || 'ຍັງບໍ່ໄດ້ຕັ້ງເບີໂທ'}</strong> ອັດຕະໂນມັດ
                      </span>
                    </div>
                  </div>
                  {getWhatsAppNumber(tempSettings.shopPhone) && (
                    <a
                      href={`https://wa.me/${getWhatsAppNumber(tempSettings.shopPhone)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-bold text-[11px] flex items-center gap-1 shadow-2xs shrink-0 active:scale-95 transition-all"
                    >
                      <span>ທົດສອບແຊັດ</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {/* 4. Instagram (Optional) */}
                <div className="p-3.5 rounded-2xl bg-pink-50/40 dark:bg-pink-950/20 border border-pink-100 dark:border-pink-900/30 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                      <div className="w-5 h-5 rounded-md bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white flex items-center justify-center shrink-0">
                        <InstagramIcon className="w-3 h-3" />
                      </div>
                      <span>Instagram (ຖ້າມີ)</span>
                    </label>
                    {tempSettings.instagramUrl && (
                      <a
                        href={tempSettings.instagramUrl.startsWith('http') ? tempSettings.instagramUrl : `https://${tempSettings.instagramUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-rose-500 hover:underline flex items-center gap-1"
                      >
                        <span>ເປີດທົດສອບ</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    value={tempSettings.instagramUrl || ''}
                    onChange={(e) => setTempSettings({ ...tempSettings, instagramUrl: e.target.value })}
                    placeholder="https://www.instagram.com/namfonshop"
                    className="w-full h-10 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-900 dark:text-white outline-none focus:border-rose-400"
                  />
                </div>
              </div>
            </div>

            {/* ── CARD 3: BCEL ONE BANK & QR PAYMENT ── */}
            <div className="p-5 sm:p-7 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-5 transition-all">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-xs shrink-0">
                  <CreditCard className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    ບັນຊີທະນາຄານຮັບເງິນ BCEL One
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    ອັບໂຫຼດຮູບ QR Code ແລະ ຂໍ້ມູນບັນຊີສຳລັບໃຫ້ລູກຄ້າສະແກນຈ່າຍເງິນ
                  </p>
                </div>
              </div>

              {/* QR Code Upload section */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80">
                <label className="text-xs font-black text-slate-900 dark:text-white mb-2.5 block">
                  ຮູບ QR Code ຮັບເງິນ BCEL One
                </label>
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative group shrink-0">
                    {tempSettings.bcelQrImage ? (
                      <div className="w-28 h-28 rounded-2xl overflow-hidden border-2 border-emerald-500/50 shadow-md bg-white p-1">
                        <img
                          src={tempSettings.bcelQrImage}
                          alt="BCEL QR"
                          className="w-full h-full object-contain rounded-xl"
                        />
                      </div>
                    ) : (
                      <div className="w-28 h-28 rounded-2xl bg-slate-200 dark:bg-slate-700 flex flex-col items-center justify-center text-slate-400 text-xs text-center p-2 border-2 border-dashed border-slate-300 dark:border-slate-600">
                        <QrCode className="w-7 h-7 mb-1 stroke-1" />
                        <span>ຍັງບໍ່ມີຮູບ QR</span>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 space-y-2 text-center sm:text-left">
                    <input
                      type="file"
                      accept="image/*"
                      id="bcel-qr-upload"
                      onChange={handleQRFileChange}
                      className="hidden"
                    />
                    <label
                      htmlFor="bcel-qr-upload"
                      className="h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer inline-flex items-center gap-2 active:scale-95 transition-all shadow-md shadow-emerald-600/25"
                    >
                      {uploadingQR ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>ກຳລັງອັບໂຫລດຮູບ...</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-4 h-4" />
                          <span>{tempSettings.bcelQrImage ? 'ປ່ຽນຮູບ BCEL QR' : 'ອັບໂຫລດຮູບ BCEL QR'}</span>
                        </>
                      )}
                    </label>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      ຮູບ QR Code ນີ້ຈະສະແດງໃນຂັ້ນຕອນເຊັກເອົາອັດຕະໂນມັດ ເພື່ອໃຫ້ລູກຄ້າສະແກນຈ່າຍເງິນຜ່ານແອັບ BCEL One
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                    ຊື່ບັນຊີທະນາຄານ (Account Name)
                  </label>
                  <input
                    type="text"
                    value={tempSettings.bcelAccountName}
                    onChange={(e) => setTempSettings({ ...tempSettings, bcelAccountName: e.target.value })}
                    placeholder="ເຊັ່ນ: Namfon xaiypha ms"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-bold uppercase text-slate-900 dark:text-white outline-none focus:border-teal-500 transition-colors"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                    ເລກບັນຊີ BCEL One (Account Number)
                  </label>
                  <input
                    type="text"
                    value={tempSettings.bcelAccountNumber}
                    onChange={(e) => setTempSettings({ ...tempSettings, bcelAccountNumber: e.target.value })}
                    placeholder="010-12-00-xxxx-001"
                    className="w-full h-12 px-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 transition-colors"
                  />
                </div>
              </div>
            </div>

            {/* ── CARD 4: SHIPPING & PROMOTIONS ── */}
            <div className="p-5 sm:p-7 rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-white/10 shadow-sm space-y-5 transition-all">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs shrink-0">
                  <Truck className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                    ຄ່າຈັດສົ່ງ & ໂປຣໂມຊັ່ນສົ່ງຟຣີ
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    ກຳນົດຄ່າຈັດສົ່ງເລີ່ມຕົ້ນ ແລະ ຍອດສັ່ງຊື້ຂັ້ນຕ່ຳເພື່ອຮັບສິດສົ່ງຟຣີ
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                    ຄ່າຈັດສົ່ງເລີ່ມຕົ້ນ (₭)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatPriceInput(tempSettings.flatShippingFee)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        setTempSettings({ ...tempSettings, flatShippingFee: Number(digits) || 0 });
                      }}
                      placeholder="0"
                      className="w-full h-12 pl-4 pr-10 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 font-mono transition-colors"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                      ₭
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">ໃສ່ 0 ຖ້າຈັດສົ່ງຟຣີທຸກອໍເດີ</p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 block">
                    ຍອດສັ່ງຊື້ຂັ້ນຕ່ຳເພື່ອສົ່ງຟຣີ (₭)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatPriceInput(tempSettings.freeShippingThreshold)}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        setTempSettings({ ...tempSettings, freeShippingThreshold: Number(digits) || 0 });
                      }}
                      placeholder="300,000"
                      className="w-full h-12 pl-4 pr-10 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-teal-500 font-mono transition-colors"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 pointer-events-none">
                      ₭
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    ຖ້າສັ່ງຊື້ຄົບຍອດນີ້ ຄ່າສົ່ງຈະເປັນ 0 ₭ ອັດຕະໂນມັດ
                  </p>
                </div>
              </div>
            </div>

            {/* Bottom Save Action Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full h-14 rounded-2xl bg-gradient-to-r from-teal-500 via-teal-600 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-black text-sm sm:text-base shadow-xl shadow-teal-500/25 active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2.5"
              >
                {savingSettings ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    <span>ກຳລັງບັນທຶກການຕັ້ງຄ່າ...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-5 h-5 stroke-[3]" />
                    <span>ບັນທຶກການຕັ້ງຄ່າທັງໝົດ (Save Settings)</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* ── APP INSTALLATION CARD (Cleanly placed in Settings) ── */}
          <div className="p-5 sm:p-6 rounded-[28px] bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 text-white shadow-lg border border-teal-500/30 space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="relative shrink-0">
                <img
                  src="/shop-icon.png"
                  alt="Shop App Icon"
                  className="w-12 h-12 rounded-2xl shadow-lg ring-2 ring-white/20 object-cover"
                />
                <span className="absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded-md bg-amber-400 text-slate-950 text-[9px] font-black uppercase tracking-wider shadow-xs">
                  PWA
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    ແອັບຈັດການຮ້ານຄ້າ (ຕິດຕັ້ງລົງໜ້າຈໍມືຖື)
                  </h3>
                  {isStandaloneApp && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 text-[10px] font-bold border border-emerald-400/30 shrink-0">
                      ✓ Standalone
                    </span>
                  )}
                </div>
                <p className="text-xs text-teal-100/90 font-medium mt-0.5 leading-relaxed">
                  ຕິດຕັ້ງແອັບລົງໜ້າຈໍໂຮມມືຖື iPhone / Android ເພື່ອກົດເຂົ້າຈັດການສິນຄ້າ ແລະ ອໍເດີໄດ້ທັນທີ
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleInstallApp}
                className="h-10 px-4 rounded-xl bg-white text-teal-900 hover:bg-teal-50 font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer"
              >
                <Download className="w-4 h-4 text-teal-700 stroke-[2.5]" />
                <span>{deferredPrompt ? '📲 ຕິດຕັ້ງແອັບດຽວນີ້' : '📲 ຕິດຕັ້ງລົງມືຖື'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowInstallGuideModal(true)}
                className="h-10 px-3.5 rounded-xl bg-teal-800/80 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 border border-teal-600/50 active:scale-95 transition-all cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-teal-300" />
                <span>ວິທີຕິດຕັ້ງ</span>
              </button>

              <button
                type="button"
                onClick={handleCopyInstallLink}
                className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                {copiedInstallLink ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                <span>ຄັດລອກລິ້ງ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
