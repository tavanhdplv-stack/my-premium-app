'use client';

import React from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import {
  ExternalLink,
  Copy,
  Check,
  Trash2,
  Upload,
  RefreshCw,
  QrCode,
  X,
  CheckCircle2,
  Store,
  Download,
  Image as ImageIcon,
} from 'lucide-react';
import { formatKip } from '@/app/storefront/storeData';
import { STATUS_CONFIG } from './storefrontManagerConstants';

import type { StorefrontManagerCtx } from './useStorefrontManagerState';

export function StorefrontUtilityModals({ ctx }: { ctx: StorefrontManagerCtx }) {
  const {
    deferredPrompt,
    showInstallGuideModal,
    setShowInstallGuideModal,
    installGuideTab,
    setInstallGuideTab,
    copiedInstallLink,
    showQrModal,
    setShowQrModal,
    settings,
    prodImage,
    prodColorImages,
    activePickingColor,
    setActivePickingColor,
    colorUploadLoading,
    prodGalleryList,
    slipModalOrder,
    setSlipModalOrder,
    mounted,
    storeUrl,
    handleCopyLink,
    shopManagerAppUrl,
    handleInstallApp,
    handleCopyInstallLink,
    handleUploadColorImage,
    handleSelectColorImageFromGallery,
    handleRemoveColorImage,
    handleUpdateOrderStatus,
  } = ctx;

  return (
    <>
      {showQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm rounded-[28px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 p-6 shadow-2xl space-y-4 text-center">
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <QrCode className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                QR Code ໜ້າຮ້ານຄ້າອອນລາຍ
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {settings.shopName || 'ຮ້ານ ນໍ້າຝົນ'} · ສະແກນເລືອກຊື້ສິນຄ້າທັນທີ
              </p>
            </div>

            <div className="w-56 h-56 mx-auto rounded-2xl bg-white p-3 shadow-lg border border-slate-200 flex items-center justify-center">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(storeUrl)}&bgcolor=ffffff&color=0f172a&margin=6`}
                alt="Store QR Code"
                className="w-full h-full object-contain rounded-lg"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-white/5 text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate select-all">
              {storeUrl}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>ຄັດລອກລິ້ງ</span>
              </button>
              <a
                href={`https://api.qrserver.com/v1/create-qr-code/?size=800x800&data=${encodeURIComponent(storeUrl)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-md shadow-teal-600/20 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>ດາວໂຫຼດຮູບ QR</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {mounted && slipModalOrder && slipModalOrder.paymentSlipUrl && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md transition-opacity"
          onClick={() => setSlipModalOrder(null)}
        >
          <div
            className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 shadow-2xl border border-slate-200 dark:border-white/10 flex flex-col max-h-[92vh] overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 border border-teal-200/50 dark:border-teal-800/50 shadow-2xs">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h4 className="text-sm font-black text-slate-900 dark:text-white leading-tight">
                      ໃບບິນໂອນເງິນ
                    </h4>
                    <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border border-teal-200/60 dark:border-teal-800/60">
                      #{slipModalOrder.id.slice(-8)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                    {slipModalOrder.customerName} • ຍອດໂອນ: <span className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">{formatKip(slipModalOrder.totalAmount)}</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSlipModalOrder(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Slip Image Container */}
            <div className="relative flex-1 min-h-0 my-3 flex items-center justify-center bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 p-2">
              <img
                src={slipModalOrder.paymentSlipUrl}
                alt="Payment Slip"
                className="max-h-[46vh] sm:max-h-[52vh] w-auto max-w-full object-contain rounded-xl"
              />
              <a
                href={slipModalOrder.paymentSlipUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-2.5 right-2.5 px-2.5 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-white text-[11px] font-bold backdrop-blur-md border border-white/20 flex items-center gap-1.5 transition-all shadow-md"
                title="ເບິ່ງຮູບຂະໜາດເຕັມ"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>ຂະຫຍາຍເຕັມຈໍ</span>
              </a>
            </div>

            {/* Status Ribbon */}
            <div className="mb-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-white/5 flex items-center justify-between text-xs shrink-0">
              <span className="text-slate-500 dark:text-slate-400 font-medium">ສະຖານະອໍເດີ:</span>
              <span className={`font-bold flex items-center gap-1.5 ${STATUS_CONFIG[slipModalOrder.status]?.color || 'text-slate-700'}`}>
                {STATUS_CONFIG[slipModalOrder.status]?.label || slipModalOrder.status}
              </span>
            </div>

            {/* Action Buttons Footer */}
            <div className="pt-1 flex flex-col sm:flex-row items-center gap-2 shrink-0 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={async () => {
                  const targetId = slipModalOrder.id;
                  setSlipModalOrder(null);
                  await handleUpdateOrderStatus(targetId, 'preparing');
                }}
                className="w-full sm:flex-1 h-12 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-95 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
                <span>ຢືນຢັນກວດສອບບິນແລ້ວ</span>
              </button>

              <button
                type="button"
                onClick={() => setSlipModalOrder(null)}
                className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all active:scale-95 cursor-pointer"
              >
                ປິດ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── MODAL: STANDALONE APP INSTALLATION GUIDE ── */}
      {mounted && showInstallGuideModal && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
          onClick={() => setShowInstallGuideModal(false)}
        >
          <div
            className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-[28px] sm:rounded-[32px] p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 flex flex-col max-h-[92vh] overflow-hidden my-auto text-slate-800 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 dark:border-white/10 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/shop-icon.png"
                  alt="Shop Icon"
                  className="w-11 h-11 rounded-2xl shadow-md ring-2 ring-teal-500/20 object-cover shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-base font-black text-slate-900 dark:text-white leading-tight">
                      ວິທີຕິດຕັ້ງແອັບຮ້ານຄ້າ
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/20">
                      Standalone App
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5">
                    ຕິດຕັ້ງແຍກຕ່າງຫາກລົງໜ້າຈໍມືຖື (Home Screen)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowInstallGuideModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body: Scrollable */}
            <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-0.5 scrollbar-thin scrollbar-thumb-teal-500/20">
              
              {/* Standalone Link & QR Code Card */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50 dark:from-teal-950/40 dark:to-emerald-950/30 border border-teal-100 dark:border-teal-800/40 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-28 h-28 rounded-2xl bg-white p-2 shadow-sm border border-teal-200/60 dark:border-white/10 shrink-0 flex items-center justify-center">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(shopManagerAppUrl)}&bgcolor=ffffff&color=0d9488&margin=4`}
                    alt="Scan to Install App"
                    className="w-full h-full object-contain rounded-xl"
                  />
                </div>
                <div className="flex-1 min-w-0 text-center sm:text-left space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 flex items-center justify-center sm:justify-start gap-1">
                    <QrCode className="w-3.5 h-3.5" />
                    <span>ສະແກນດ້ວຍກ້ອງມືຖືເພື່ອຕິດຕັ້ງ</span>
                  </div>
                  <div className="p-2 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-teal-200/50 dark:border-white/10 font-mono text-[11px] text-teal-900 dark:text-teal-200 truncate select-all">
                    {shopManagerAppUrl}
                  </div>
                  <div className="flex items-center gap-2 pt-0.5 justify-center sm:justify-start">
                    <button
                      type="button"
                      onClick={handleCopyInstallLink}
                      className="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                    >
                      {copiedInstallLink ? <Check className="w-3.5 h-3.5 text-white" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedInstallLink ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກລິ້ງແອັບ'}</span>
                    </button>
                    <a
                      href={shopManagerAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-8 px-3 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 font-bold text-xs flex items-center gap-1 border border-slate-200 dark:border-white/10 active:scale-95 transition-all cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>ເປີດລິ້ງ</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* OS Tabs: iOS vs Android */}
              <div className="flex rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-black">
                <button
                  type="button"
                  onClick={() => setInstallGuideTab('ios')}
                  className={`flex-1 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    installGuideTab === 'ios'
                      ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>🍎 iPhone / iPad (Safari)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInstallGuideTab('android')}
                  className={`flex-1 py-2 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    installGuideTab === 'android'
                      ? 'bg-white dark:bg-slate-900 text-teal-600 dark:text-teal-400 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>🤖 Android (Google Chrome)</span>
                </button>
              </div>

              {/* Tab 1: iOS Instructions */}
              {installGuideTab === 'ios' && (
                <div className="space-y-2.5 animate-in fade-in duration-150">
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ເປີດລິ້ງນີ້ໃນ browser Safari</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        ສຳເນົາລິ້ງແລ້ວເປີດໃນ <span className="font-semibold text-teal-600">Safari</span> (ບໍ່ແມ່ນ Chrome ຫຼື Line browser)
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ກົດປຸ່ມ Share (ແບ່ງປັນ ⎋)</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        ກົດໄອຄອນຮູບສີ່ຫຼ່ຽມມີລູກສອນຊີ້ຂຶ້ນ ຢູ່ແຖບເມນູລຸ່ມສຸດຂອງໜ້າຈໍ iPhone
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ເລືອກ "ເພີ່ມໄປທີ່ໜ້າຈໍໂຮມ" (Add to Home Screen ➕)</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        ເລື່ອນເມນູລົງມາແລ້ວກົດປຸ່ມທີ່ມີເຄື່ອງໝາຍບວກ
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      4
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ກົດ "ເພີ່ມ" (Add) ຢູ່ມຸມຂວາເທິງ</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        🎉 ສຳເລັດ! ໄອຄອນແອັບ <span className="font-bold text-emerald-600">"ຮ້ານຄ້າອອນລາຍ"</span> ຈະປະກົດຢູ່ໜ້າຈໍໂຮມທັນທີ ເປີດເຂົ້າເຕັມຈໍແບບບໍ່ມີແຖບ Safari!
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Android Instructions */}
              {installGuideTab === 'android' && (
                <div className="space-y-2.5 animate-in fade-in duration-150">
                  {deferredPrompt && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700 text-center">
                      <p className="text-xs font-black text-emerald-800 dark:text-emerald-200 mb-2">
                        ມືຖືຂອງທ່ານພ້ອມຕິດຕັ້ງແບບ 1-Click ແລ້ວ!
                      </p>
                      <button
                        type="button"
                        onClick={handleInstallApp}
                        className="w-full h-11 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 text-white font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>ກົດປຸ່ມນີ້ເພື່ອຕິດຕັ້ງແອັບທັນທີ</span>
                      </button>
                    </div>
                  )}

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ເປີດລິ້ງໃນ Google Chrome</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        ເປີດລິ້ງແອັບຜ່ານແອັບ Chrome ໃນມືຖື Android ຂອງທ່ານ
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ກົດປຸ່ມເມນູ 3 ຈຸດ (⋮) ມຸມຂວາເທິງ</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        ຫຼື ສັງເກດປຸ່ມແນະນຳ "ຕິດຕັ້ງແອັບ" ທີ່ຂຶ້ນມາດ້ານລຸ່ມຈໍ
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ເລືອກ "ຕິດຕັ້ງແອັບ" ຫຼື "ເພີ່ມໃສ່ໜ້າຈໍຫຼັກ"</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        (Install app / Add to Home screen)
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-white/5 flex items-start gap-3">
                    <span className="w-6 h-6 rounded-full bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                      4
                    </span>
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">ກົດ "ຕິດຕັ້ງ" ເພື່ອຢືນຢັນ</p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        🎉 ແອັບຈະຖືກຕິດຕັ້ງລົງເຄື່ອງມືຖື ເປີດໃຊ້ງານໄດ້ໂດຍກົງ ບໍ່ມີແຖບ URL!
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowInstallGuideModal(false)}
                className="h-11 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all active:scale-95 cursor-pointer"
              >
                ປິດ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL: IMAGE PICKER FOR COLOR (1-Click select from gallery OR upload new photo) */}
      {typeof document !== 'undefined' && activePickingColor && createPortal(
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 font-lao animate-in fade-in duration-200"
          onClick={() => setActivePickingColor(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-teal-500/15 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5 stroke-[2.3]" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                    ເລືອກຮູບສຳລັບສີ: <span className="text-teal-600 dark:text-teal-400">"{activePickingColor}"</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ກົດເລືອກ 1 ຄັ້ງຈາກຮູບທີ່ມີຢູ່ ຫຼື ອັບໂຫລດຮູບໃໝ່
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivePickingColor(null)}
                className="w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-all flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto space-y-4 py-1 pr-1">
              {/* Option 1: Pick from existing product gallery */}
              {(() => {
                const currentImages = [prodImage.trim(), ...prodGalleryList].filter(Boolean);
                const selectedImg = prodColorImages[activePickingColor];

                return (
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                      1. ເລືອກຈາກຮູບສິນຄ້າທີ່ມີຢູ່ ({currentImages.length} ຮູບ):
                    </label>

                    {currentImages.length > 0 ? (
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                        {currentImages.map((imgUrl, idx) => {
                          const isCurrent = selectedImg === imgUrl;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleSelectColorImageFromGallery(activePickingColor, imgUrl)}
                              className={`group relative aspect-square rounded-2xl overflow-hidden border-2 transition-all cursor-pointer ${
                                isCurrent
                                  ? 'border-teal-500 ring-4 ring-teal-500/20 scale-102 shadow-md'
                                  : 'border-slate-200 dark:border-slate-700 hover:border-teal-400 hover:scale-102'
                              }`}
                            >
                              <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                              {isCurrent && (
                                <div className="absolute inset-0 bg-teal-600/30 flex items-center justify-center">
                                  <div className="w-7 h-7 rounded-full bg-teal-500 text-white flex items-center justify-center shadow-md">
                                    <Check className="w-4 h-4 stroke-[3]" />
                                  </div>
                                </div>
                              )}
                              <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold">
                                {idx === 0 ? 'ຮູບຫຼັກ' : `#${idx + 1}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 text-center text-xs text-slate-400">
                        ຍັງບໍ່ມີຮູບສິນຄ້າໃນແກເລີຣີ, ກະລຸນາອັບໂຫລດຮູບໃໝ່ດ້ານລຸ່ມ
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Option 2: Upload new photo specifically for this color */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="text-xs font-black text-slate-700 dark:text-slate-300 block">
                  2. ຫຼື ອັບໂຫລດຮູບໃໝ່ສະເພາະສີນີ້:
                </label>
                <div className="relative">
                  <input
                    type="file"
                    accept="image/*"
                    id="color-image-direct-upload"
                    disabled={Boolean(colorUploadLoading)}
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleUploadColorImage(activePickingColor, e.target.files[0]);
                        e.target.value = '';
                      }
                    }}
                    className="hidden"
                  />
                  <label
                    htmlFor="color-image-direct-upload"
                    className="flex items-center justify-center gap-2 p-3.5 rounded-2xl border-2 border-dashed border-teal-400 dark:border-teal-600 bg-teal-50/50 hover:bg-teal-100/60 dark:bg-teal-950/30 dark:hover:bg-teal-900/40 text-teal-700 dark:text-teal-300 font-black text-xs cursor-pointer transition-all active:scale-[0.99] shadow-2xs"
                  >
                    {colorUploadLoading === activePickingColor ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
                        <span>ກຳລັງອັບໂຫລດຮູບ...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 stroke-[2.3]" />
                        <span>ກົດເພື່ອເລືອກຮູບຈາກມືຖື / ຄອມພິວເຕີ</span>
                      </>
                    )}
                  </label>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              {prodColorImages[activePickingColor] ? (
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveColorImage(activePickingColor);
                    setActivePickingColor(null);
                  }}
                  className="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ເອົາຮູບສີນີ້ອອກ</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setActivePickingColor(null)}
                className="h-10 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold transition-all cursor-pointer"
              >
                ປິດ
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
