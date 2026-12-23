'use client';

import React from 'react';
import {
  Store,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle,
  Image as ImageIcon,
  Copy,
  Check,
  Key,
  Lock,
  Sparkles,
  Globe,
  PlusCircle,
  Users,
  Database,
  HardDrive,
} from 'lucide-react';
import { inputCls, lbl, SettingSection, Toggle } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';
import { ShopInviteManagerCard } from './ShopInviteManagerCard';
import { getStorefrontShopUrl } from '@/app/lib/siteUrls';

export function SettingsNewShopTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopName,
    shopSlug,
    copiedAppLink,
    setCopiedAppLink,
    allowStorefront,
    allShops,
    newShopName,
    setNewShopName,
    newShopSlug,
    setNewShopSlug,
    newShopPhone,
    setNewShopPhone,
    newShopPin,
    setNewShopPin,
    newShopAllowStorefront,
    setNewShopAllowStorefront,
    newShopDbLimitMb,
    setNewShopDbLimitMb,
    newShopImgLimitMb,
    setNewShopImgLimitMb,
    newShopExcessFeeLak,
    setNewShopExcessFeeLak,
    showNewShopPin,
    setShowNewShopPin,
    creatingShop,
    createdShopResult,
    copiedNewCredentials,
    setCopiedNewCredentials,
    serverRemaining,
    calcStorageImpact,
    isPrimaryAdmin,
    showToast,
    handleCreateNewShop,
    navigateSettingsTab,
    adminAppUrl,
  } = ctx;

  return (
    <>
      {isPrimaryAdmin && activeTab === 'new_shop' && (
        <div className="space-y-5">
          {/* Card 1: Share PreOrder App Link */}
          <div className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-teal-900 via-emerald-900 to-slate-900 text-white p-5 sm:p-6 shadow-md border border-teal-500/30">
            <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-teal-400/15 blur-2xl pointer-events-none" />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-500/25 border border-teal-400/30 text-teal-200 text-[11px] font-bold">
                  <Lock className="w-3 h-3" />
                  <span>ລະບົບປ້ອງກັນການເຂົ້າໃຊ້ໂດຍບໍ່ໄດ້ຮັບອະນຸຍາດ</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  🔗 ລິ້ງແອັບ PreOrder ສຳລັບສົ່ງໃຫ້ຮ້ານຄ້າອື່ນ
                </h3>
                <p className="text-xs text-teal-100/80 leading-relaxed max-w-xl">
                  ທ່ານສາມາດສົ່ງລິ້ງນີ້ໃຫ້ຄົນອື່ນໄດ້ເລີຍ ແຕ່ເຂົາເຈົ້າຈະ<strong>ບໍ່ສາມາດສະໝັກ ຫຼື ເຂົ້າລະບົບເອງໄດ້</strong> ຈົນກວ່າທ່ານຈະສ້າງລິ້ງເຊີນ ຫຼື ກອກເບີໂທສ້າງຮ້ານຄ້າໃຫ້ດ້ານລຸ່ມນີ້.
                </p>
              </div>

              <div className="flex flex-col sm:items-end gap-2 shrink-0">
                <code className="text-xs font-mono font-bold bg-black/30 border border-white/10 px-3 py-1.5 rounded-xl text-teal-300">
                  {adminAppUrl}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(adminAppUrl);
                    setCopiedAppLink(true);
                    showToast('success', 'ຄັດລອກລິ້ງແອັບ PreOrder ສຳເລັດແລ້ວ!');
                    setTimeout(() => setCopiedAppLink(false), 2500);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 hover:from-teal-300 hover:to-emerald-300 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95"
                >
                  {copiedAppLink ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedAppLink ? 'ຄັດລອກລິ້ງແອັບແລ້ວ!' : 'ຄັດລອກລິ້ງແອັບ PreOrder'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Card 1B: Single-Use Invite Link Generator (Customer Self-Register via Gmail OTP) */}
          <ShopInviteManagerCard adminAppUrl={adminAppUrl} showToast={showToast} />

          {/* Card 2: Create New Shop Form */}
          <SettingSection
            label="ສ້າງຮ້ານຄ້າໃໝ່ດ້ວຍຕົນເອງ (ອະນຸມັດເບີໂທ & ລະຫັດ PIN)"
            subtitle="ຮ້ານຄ້າທີ່ສ້າງໃໝ່ຈະເລີ່ມຕົ້ນໃໝ່ທັງໝົດ ບໍ່ມີຂໍ້ມູນອໍເດີ ຫຼື ຍອດເງິນຈາກຮ້ານເກົ່າປົນ 100%"
            color="bg-teal-500/10 text-teal-600 dark:text-teal-400"
            icon={<PlusCircle className="w-5 h-5" />}
          >
            <form onSubmit={handleCreateNewShop} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>ຊື່ຮ້ານຄ້າໃໝ່ (Shop Name) *</label>
                  <div className="relative">
                    <Store className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={newShopName}
                      onChange={(e) => {
                        setNewShopName(e.target.value);
                        const autoSlug = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                        if (autoSlug && !newShopSlug) {
                          setNewShopSlug(autoSlug);
                        }
                      }}
                      placeholder="ຕົວຢ່າງ: ຮ້ານ ມິນິມໍ ແຟຊັ່ນ"
                      className={`${inputCls} pl-10`}
                    />
                  </div>
                </div>

                <div>
                  <label className={lbl}>ລະຫັດຮ້ານ / Shop Slug (ພາສາອັງກິດ/ຕົວເລກ)</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-600 dark:text-teal-400 font-mono font-bold text-sm">
                      @
                    </span>
                    <input
                      type="text"
                      value={newShopSlug}
                      onChange={(e) => setNewShopSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                      placeholder="ປ່ອຍວ່າງເພື່ອສ້າງອັດຕະໂນມັດໄດ້"
                      className={`${inputCls} pl-8 font-mono font-bold text-teal-600 dark:text-teal-400`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>ເບີໂທລະສັບສຳລັບໃຊ້ Login ເຂົ້າລະບົບ *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs">🇱🇦</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      value={newShopPhone}
                      onChange={(e) => setNewShopPhone(e.target.value)}
                      placeholder="020 xxxx xxxx"
                      className={`${inputCls} pl-10 font-mono font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      ຕັ້ງລະຫັດ PIN ໃຫ້ຮ້ານໃໝ່ (4–6 ຕົວເລກ) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const randomPin = String(Math.floor(1000 + Math.random() * 9000));
                        setNewShopPin(randomPin);
                        setShowNewShopPin(true);
                      }}
                      className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      🎲 ສຸ່ມລະຫັດ 4 ຕົວ
                    </button>
                  </div>
                  <div className="relative">
                    <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type={showNewShopPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={newShopPin}
                      onChange={(e) => setNewShopPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="ຕົວຢ່າງ: 1234"
                      className={`${inputCls} pl-10 pr-10 font-mono font-black tracking-widest text-center text-base`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewShopPin(!showNewShopPin)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showNewShopPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Online Storefront Permission Toggle for New Shop */}
              <div
                onClick={() => setNewShopAllowStorefront(!newShopAllowStorefront)}
                className={`p-4 rounded-2xl border-2 transition-all cursor-pointer select-none flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  newShopAllowStorefront
                    ? 'bg-teal-50/80 dark:bg-teal-950/30 border-teal-400 dark:border-teal-500/50'
                    : 'bg-slate-50/90 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-start sm:items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                      newShopAllowStorefront
                        ? 'bg-teal-600 text-white shadow-sm shadow-teal-500/30'
                        : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        ກຳນົດສິດການເປີດໃຊ້ &quot;ໜ້າຮ້ານອອນລາຍ&quot; (Online Storefront)
                      </p>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          newShopAllowStorefront
                            ? 'bg-emerald-500 text-white'
                            : 'bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {newShopAllowStorefront ? '🛍️ ອະນຸຍາດໃຫ້ເປີດໜ້າຮ້ານອອນລາຍ' : '🚫 ບໍ່ອະນຸຍາດ (ໃຊ້ສະເພາະແອັບ PreOrder)'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {newShopAllowStorefront
                        ? 'ຮ້ານໃໝ່ນີ້ຈະສາມາດເປີດໜ້າຮ້ານອອນລາຍ ແລະ ສົ່ງລິ້ງໃຫ້ລູກຄ້າກົດສັ່ງຊື້ສິນຄ້າເອງໄດ້'
                        : 'ຮ້ານໃໝ່ນີ້ຈະໃຊ້ໄດ້ສະເພາະແອັບບັນທຶກອໍເດີ PreOrder ເທົ່ານັ້ນ (ບໍ່ສາມາດເປີດໜ້າຮ້ານອອນລາຍໄດ້)'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    {newShopAllowStorefront ? 'ເປີດອະນຸຍາດ' : 'ປິດໄວ້'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNewShopAllowStorefront(!newShopAllowStorefront);
                    }}
                    className={`relative w-13 h-7 rounded-full transition-colors duration-200 shrink-0 focus:outline-none ${
                      newShopAllowStorefront ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-5 h-5 bg-white rounded-full shadow-xs transition-transform duration-200 ${
                        newShopAllowStorefront ? 'translate-x-6' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Storage & Image Quota + Excess Fee Configuration */}
              <div className="p-4 sm:p-5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/80 dark:border-indigo-500/30 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                      <HardDrive className="w-4.5 h-4.5" />
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        ກຳນົດໂຄຕ້າພື້ນທີ່ & ຄ່າບໍລິການກໍລະນີໃຊ້ເກີນ (Storage Quota)
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        ກຳນົດຂະໜາດພື້ນທີ່ຖານຂໍ້ມູນ, ຮູບພາບ ແລະ ລາຄາທີ່ຕ້ອງຈ່າຍເພີ່ມເມື່ອຮ້ານນີ້ໃຊ້ເກີນ 100%
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick Package Presets with Impact Drop */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { title: '📦 ແພັກເກັດເລີ່ມຕົ້ນ', db: '20', img: '50', fee: '30000', dropDb: '-4%', dropImg: '-5%', desc: 'DB 20MB (-4%) • ຮູບ 50MB (-5%) • ເກີນຈ່າຍ 30,000 ₭' },
                    { title: '🚀 ແພັກເກັດມາດຕະຖານ', db: '50', img: '100', fee: '50000', dropDb: '-10%', dropImg: '-10%', desc: 'DB 50MB (-10%) • ຮູບ 100MB (-10%) • ເກີນຈ່າຍ 50,000 ₭' },
                    { title: '💎 ແພັກເກັດຮ້ານໃຫຍ່', db: '200', img: '500', fee: '100000', dropDb: '-40%', dropImg: '-50%', desc: 'DB 200MB (-40%) • ຮູບ 500MB (-50%) • ເກີນຈ່າຍ 100,000 ₭' },
                  ].map((preset) => {
                    const isSel =
                      newShopDbLimitMb === preset.db &&
                      newShopImgLimitMb === preset.img &&
                      newShopExcessFeeLak === preset.fee;
                    return (
                      <button
                        key={preset.title}
                        type="button"
                        onClick={() => {
                          setNewShopDbLimitMb(preset.db);
                          setNewShopImgLimitMb(preset.img);
                          setNewShopExcessFeeLak(preset.fee);
                        }}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          isSel
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-400/40'
                            : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold">{preset.title}</span>
                          <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-md ${
                            isSel ? 'bg-white/20 text-white' : 'bg-rose-50 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                          }`}>
                            {preset.dropDb} DB • {preset.dropImg} ຮູບ
                          </span>
                        </div>
                        <div className={`text-[10.5px] mt-1 font-medium ${isSel ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'}`}>
                          {preset.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Direct Custom Inputs with Live Drop Calculation */}
                {(() => {
                  const impact = calcStorageImpact(newShopDbLimitMb, newShopImgLimitMb);
                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <div className="flex items-center justify-between">
                            <label className={lbl}>💾 ພື້ນທີ່ຖານຂໍ້ມູນສູງສຸດ (MB)</label>
                            <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 tabular-nums">
                              -{impact.dbDropPct}%
                            </span>
                          </div>
                          <input
                            type="number"
                            min="1"
                            value={newShopDbLimitMb}
                            onChange={(e) => setNewShopDbLimitMb(e.target.value)}
                            placeholder="50"
                            className={`${inputCls} font-mono font-bold`}
                          />
                          <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                            <span className="text-rose-600 dark:text-rose-400">🔻 ຫຼຸດລົງ: -{impact.dbDropPct}%</span>
                            <span className="text-slate-400">(ຈາກ {serverRemaining.dbPct}% → ເຫຼືອ {impact.projectedDbPct}%)</span>
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between">
                            <label className={lbl}>🖼️ ພື້ນທີ່ຮູບພາບສູງສຸດ (MB)</label>
                            <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 tabular-nums">
                              -{impact.imgDropPct}%
                            </span>
                          </div>
                          <input
                            type="number"
                            min="1"
                            value={newShopImgLimitMb}
                            onChange={(e) => setNewShopImgLimitMb(e.target.value)}
                            placeholder="100"
                            className={`${inputCls} font-mono font-bold`}
                          />
                          <div className="mt-1 flex items-center justify-between text-[10px] font-bold">
                            <span className="text-rose-600 dark:text-rose-400">🔻 ຫຼຸດລົງ: -{impact.imgDropPct}%</span>
                            <span className="text-slate-400">(ຈາກ {serverRemaining.imgPct}% → ເຫຼືອ {impact.projectedImgPct}%)</span>
                          </div>
                        </div>

                        <div>
                          <label className={lbl}>💰 ຖ້າໃຊ້ເກີນ 100% ຈ່າຍເພີ່ມ (₭)</label>
                          <input
                            type="number"
                            min="0"
                            step="1000"
                            value={newShopExcessFeeLak}
                            onChange={(e) => setNewShopExcessFeeLak(e.target.value)}
                            placeholder="50000"
                            className={`${inputCls} font-mono font-bold text-rose-600 dark:text-rose-400`}
                          />
                          <p className="mt-1 text-[10px] text-slate-400 font-bold">
                            ຄ່າບໍລິການລາຍເດືອນເມື່ອຮ້ານໃຊ້ເກີນໂຄຕ້າ
                          </p>
                        </div>
                      </div>

                      {/* ── Real-Time Storage Impact Simulation Card ── */}
                      <div className="p-3 sm:p-3.5 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-indigo-200/80 dark:border-indigo-500/30 shadow-xs space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Sparkles className="w-4 h-4 text-indigo-500 animate-pulse" />
                            <span className="text-xs font-black text-slate-800 dark:text-slate-100">
                              ຜົນກະທົບຕໍ່ເປີເຊັນພື້ນທີ່ທີ່ເຫຼືອຈິງ (Real-time Storage Impact)
                            </span>
                          </div>
                          <span className="text-[10px] font-bold text-slate-400">
                            ເຊີບເວີ: DB 500MB • ຮູບ 1,000MB
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {/* DB Impact Card */}
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <Database className="w-3.5 h-3.5 text-indigo-500" />
                                <span>ຖານຂໍ້ມູນ: {impact.dbInput} MB</span>
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-black">
                                -{impact.dbDropPct}%
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${Math.max(0, impact.projectedDbPct)}%` }}
                              />
                              <div
                                className="h-full bg-rose-500 transition-all duration-300"
                                style={{ width: `${Math.min(100, impact.dbDropPct)}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="text-slate-400">ເຫຼືອປັດຈຸບັນ: <strong className="text-slate-700 dark:text-slate-200">{serverRemaining.dbPct}%</strong></span>
                              <span className={`${impact.projectedDbPct <= 10 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'} font-bold`}>
                                ຈະເຫຼືອ: <strong className="font-black">{impact.projectedDbPct}%</strong> ({impact.projectedDbMb} MB)
                              </span>
                            </div>
                          </div>

                          {/* Image Impact Card */}
                          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                                <ImageIcon className="w-3.5 h-3.5 text-emerald-500" />
                                <span>ຮູບພາບ: {impact.imgInput} MB</span>
                              </span>
                              <span className="px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-black">
                                -{impact.imgDropPct}%
                              </span>
                            </div>

                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${Math.max(0, impact.projectedImgPct)}%` }}
                              />
                              <div
                                className="h-full bg-rose-500 transition-all duration-300"
                                style={{ width: `${Math.min(100, impact.imgDropPct)}%` }}
                              />
                            </div>

                            <div className="flex items-center justify-between text-[10.5px]">
                              <span className="text-slate-400">ເຫຼືອປັດຈຸບັນ: <strong className="text-slate-700 dark:text-slate-200">{serverRemaining.imgPct}%</strong></span>
                              <span className={`${impact.projectedImgPct <= 10 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'} font-bold`}>
                                ຈະເຫຼືອ: <strong className="font-black">{impact.projectedImgPct}%</strong> ({impact.projectedImgMb} MB)
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/20 flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-200">
                <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  <strong>ຮັບປະກັນແຍກຂໍ້ມູນ 100%:</strong> ຮ້ານຄ້າໃໝ່ຈະບໍ່ເຫັນອໍເດີເກົ່າ, ບໍ່ເຫັນພື້ນທີ່ຂອງຮ້ານຫຼັກ, ບໍ່ເຫັນກະເປົາເງິນ ແລະ ເລີ່ມຕົ້ນທີ່ 0% ທັງໝົດ.
                </span>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={creatingShop || !newShopName.trim() || newShopPhone.trim().length < 8 || newShopPin.length < 4}
                  className="inline-flex items-center justify-center gap-2 h-11 px-6 w-full sm:w-auto rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white text-sm font-black shadow-md shadow-teal-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer active:scale-95"
                >
                  {creatingShop ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>ກຳລັງສ້າງຮ້ານຄ້າໃໝ່...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-4 h-4" />
                      <span>ສ້າງຮ້ານຄ້າໃໝ່ & ອະນຸມັດສິດເຂົ້າລະບົບ</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Created Shop Credentials Box (Ready to copy & send via WhatsApp/Messenger) */}
            {createdShopResult && (
              <div className="mt-5 p-5 rounded-2xl bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-50 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-slate-900 border-2 border-emerald-400/70 dark:border-emerald-500/40 space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-bold shadow-xs">
                      🎉
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        ສ້າງຮ້ານ &quot;{createdShopResult.shopName}&quot; ສຳເລັດຮຽບຮ້ອຍ!
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        ກົດຄັດລອກຂໍ້ມູນດ້ານລຸ່ມເພື່ອສົ່ງໃຫ້ເຈົ້າຂອງຮ້ານໃໝ່ເຂົ້າສູ່ລະບົບໄດ້ທັນທີ
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs space-y-1.5 text-slate-800 dark:text-slate-200">
                  <p>🏪 <strong>ຊື່ຮ້ານຄ້າ:</strong> {createdShopResult.shopName} (@{createdShopResult.shopSlug})</p>
                  <p>🔗 <strong>ລິ້ງເຂົ້າແອັບຈັດການອໍເດີ:</strong> {adminAppUrl}</p>
                  <p>📱 <strong>ເບີໂທເຂົ້າລະບົບ:</strong> 0{createdShopResult.phone}</p>
                  <p>🔑 <strong>ລະຫັດ PIN ເຂົ້າລະບົບ:</strong> {createdShopResult.pin}</p>
                  <p>💾 <strong>ໂຄຕ້າພື້ນທີ່:</strong> ຖານຂໍ້ມູນ {createdShopResult.dbLimitMb} MB | ຮູບພາບ {createdShopResult.imgLimitMb} MB (ເກີນກຳນົດຈ່າຍ {createdShopResult.excessFeeLak.toLocaleString()} ₭)</p>
                  {createdShopResult.allowStorefront ? (
                    <p className="text-teal-600 dark:text-teal-400">
                      🛍️ <strong>ລິ້ງໜ້າຮ້ານອອນລາຍ:</strong> {getStorefrontShopUrl(createdShopResult.shopSlug)}
                    </p>
                  ) : (
                    <p className="text-slate-500 dark:text-slate-400">
                      🚫 <strong>ສິດໜ້າຮ້ານອອນລາຍ:</strong> ປິດໃຊ້ງານ (ໃຊ້ສະເພາະແອັບຈັດການອໍເດີ)
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const sfLine = createdShopResult.allowStorefront
                      ? `\n🛍️ ລິ້ງໜ້າຮ້ານອອນລາຍ: ${getStorefrontShopUrl(createdShopResult.shopSlug)}`
                      : '';
                    const quotaLine = `\n💾 ໂຄຕ້າພື້ນທີ່: ຖານຂໍ້ມູນ ${createdShopResult.dbLimitMb}MB / ຮູບພາບ ${createdShopResult.imgLimitMb}MB (ຖ້າເກີນຈ່າຍເພີ່ມ ${createdShopResult.excessFeeLak.toLocaleString()} ₭)`;
                    const msg = `🎉 ບັນຊີລະບົບຈັດການຮ້ານຄ້າ PreOrder ຂອງທ່ານພ້ອມໃຊ້ງານແລ້ວ!\n\n🏪 ຊື່ຮ້ານຄ້າ: ${createdShopResult.shopName}\n🔗 ລິ້ງເຂົ້າແອັບ: ${adminAppUrl}\n📱 ເບີໂທເຂົ້າລະບົບ: 0${createdShopResult.phone}\n🔑 ລະຫັດ PIN: ${createdShopResult.pin}${quotaLine}${sfLine}`;
                    navigator.clipboard.writeText(msg);
                    setCopiedNewCredentials(true);
                    showToast('success', 'ຄັດລອກຂໍ້ມູນສຳລັບສົ່ງໃຫ້ເຈົ້າຂອງຮ້ານໃໝ່ແລ້ວ!');
                    setTimeout(() => setCopiedNewCredentials(false), 3000);
                  }}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-95"
                >
                  {copiedNewCredentials ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>
                    {copiedNewCredentials
                      ? 'ຄັດລອກຂໍ້ມູນທັງໝົດແລ້ວ! (ນຳໄປວາງສົ່ງໃນ WhatsApp / ແຊັດໄດ້ເລີຍ)'
                      : '📋 ຄັດລອກລິ້ງແອັບ + ເບີໂທ + ລະຫັດ PIN ສົ່ງໃຫ້ເຈົ້າຂອງຮ້ານໃໝ່'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateSettingsTab('shops')}
                  className="w-full py-2.5 rounded-xl bg-slate-900/5 hover:bg-slate-900/10 dark:bg-white/10 dark:hover:bg-white/20 text-slate-800 dark:text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                >
                  <Users className="w-4 h-4 text-teal-600" />
                  <span>👉 ໄປທີ່ລາຍຊື່ບັນຊີຮ້ານຄ້າທັງໝົດ ({allShops.length} ຮ້ານ)</span>
                </button>
              </div>
            )}
          </SettingSection>
        </div>
      )}
    </>
  );
}
