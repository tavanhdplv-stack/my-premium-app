'use client';

import React, { useState } from 'react';
import {
  X,
  PhoneCall,
  Truck,
  ShieldCheck,
  Store,
  Volume2,
  ExternalLink,
} from 'lucide-react';
import { StorefrontSettings } from '../types';
import WhatsAppIcon from './WhatsAppIcon';
import { FacebookIcon, TikTokIcon } from './SocialIcons';
import { formatLaoPhone, getCleanPhoneDial, getWhatsAppNumber, toSafeHttpUrl } from '../storeData';

interface StoreContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StorefrontSettings;
}

export default function StoreContactModal({
  isOpen,
  onClose,
  settings,
}: StoreContactModalProps) {
  if (!isOpen) return null;

  const displayPhone = formatLaoPhone(settings.shopPhone);
  const dialPhone = getCleanPhoneDial(settings.shopPhone);
  const waNumber = getWhatsAppNumber(settings.shopPhone);

  // Strip emojis from notice text if needed
  const cleanNotice = (settings.shopNotice || '')
    .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
    .trim();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md sm:max-w-lg bg-white dark:bg-slate-900 rounded-[28px] sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden font-lao animate-in zoom-in-95 duration-200 my-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-tr from-teal-600 via-emerald-600 to-teal-700 text-white p-5 sm:p-6 pb-6 shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 w-10 h-10 rounded-2xl bg-white/20 hover:bg-white/30 backdrop-blur-xs flex items-center justify-center text-white transition-all cursor-pointer shadow-xs"
          >
            <X className="w-5 h-5 stroke-[2.5]" />
          </button>

          <div className="flex items-center gap-3.5 pr-10">
            <div className="w-13 h-13 rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 flex items-center justify-center text-white shadow-inner shrink-0">
              <Store className="w-7 h-7 stroke-[2.3]" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-black text-teal-200 uppercase tracking-wider block">
                ຂໍ້ມູນຕິດຕໍ່ຮ້ານຄ້າ
              </span>
              <h3 className="text-xl sm:text-2xl font-black leading-tight text-white mt-0.5 truncate">
                {settings.shopName}
              </h3>
            </div>
          </div>

          {settings.shopNotice && (
            <div className="mt-3.5 text-xs font-semibold text-teal-50 bg-black/20 backdrop-blur-sm p-3 rounded-2xl border border-white/15 leading-relaxed flex items-start gap-2.5">
              <Volume2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span>{cleanNotice || settings.shopNotice}</span>
            </div>
          )}
        </div>

        {/* Body Content */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
          {/* Direct Actions: Call & WhatsApp as Large, Thumb-Friendly Action Cards */}
          <div className="space-y-3">
            {/* 1. Phone Call Action Card */}
            {dialPhone && (
            <a
              href={`tel:${dialPhone}`}
              className="flex items-center justify-between p-4 sm:p-4.5 rounded-2xl bg-teal-50/80 dark:bg-teal-950/40 border-2 border-teal-200 dark:border-teal-800/70 hover:border-teal-500 dark:hover:border-teal-400 transition-all cursor-pointer group active:scale-[0.98] shadow-xs"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center shadow-md shadow-teal-600/30 group-hover:scale-105 transition-transform shrink-0">
                  <PhoneCall className="w-6 h-6 stroke-[2.4]" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block leading-tight">
                    ໂທສອບຖາມໂດຍກົງ
                  </span>
                  <span className="text-base sm:text-lg font-black text-teal-900 dark:text-teal-100 truncate block mt-0.5">
                    {displayPhone}
                  </span>
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs flex items-center gap-1.5 shadow-sm shrink-0">
                <span>ໂທເລີຍ</span>
                <PhoneCall className="w-3.5 h-3.5 stroke-[2.5]" />
              </div>
            </a>
            )}

            {/* 2. WhatsApp Action Card */}
            {waNumber && (
            <a
              href={`https://wa.me/${waNumber}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 sm:p-4.5 rounded-2xl bg-[#25D366]/10 dark:bg-[#25D366]/15 border-2 border-[#25D366]/40 hover:border-[#25D366] transition-all cursor-pointer group active:scale-[0.98] shadow-xs"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#25D366] text-white flex items-center justify-center shadow-md shadow-[#25D366]/35 group-hover:scale-105 transition-transform shrink-0">
                  <WhatsAppIcon className="w-7 h-7 fill-white" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block leading-tight">
                    ແຊັດ WhatsApp ຮ້ານ
                  </span>
                  <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate block mt-0.5">
                    ສົນທະນາດ່ວນ 24h
                  </span>
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-[#25D366] hover:bg-[#20ba5a] text-white font-black text-xs flex items-center gap-1.5 shadow-sm shrink-0">
                <span>ແຊັດເລີຍ</span>
                <WhatsAppIcon className="w-3.5 h-3.5 fill-white" />
              </div>
            </a>
            )}

            {/* 3. Facebook Page Action Card (if configured) */}
            {toSafeHttpUrl(settings.facebookUrl) && (
              <a
                href={toSafeHttpUrl(settings.facebookUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-4 sm:p-4.5 rounded-2xl bg-[#1877F2]/10 dark:bg-[#1877F2]/15 border-2 border-[#1877F2]/30 hover:border-[#1877F2] transition-all cursor-pointer group active:scale-[0.98] shadow-xs"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#1877F2] text-white flex items-center justify-center shadow-md shadow-[#1877F2]/35 group-hover:scale-105 transition-transform shrink-0">
                    <FacebookIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block leading-tight">
                      ຕິດຕາມເພຈ Facebook
                    </span>
                    <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate block mt-0.5">
                      ອັບເດດໂປຣໂມຊັ່ນໃໝ່
                    </span>
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-[#1877F2] text-white font-black text-xs flex items-center gap-1.5 shadow-sm shrink-0">
                  <span>ເບິ່ງເພຈ</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </div>
              </a>
            )}

            {/* 4. TikTok Channel Action Card (if configured) */}
            {toSafeHttpUrl(settings.tiktokShopUrl || settings.tiktokMainUrl) && (
              <a
                href={toSafeHttpUrl(settings.tiktokShopUrl || settings.tiktokMainUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-4 sm:p-4.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border-2 border-slate-300 dark:border-slate-700 hover:border-slate-800 dark:hover:border-slate-400 transition-all cursor-pointer group active:scale-[0.98] shadow-xs"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-black text-white flex items-center justify-center shadow-md shadow-black/35 group-hover:scale-105 transition-transform shrink-0">
                    <TikTokIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 block leading-tight">
                      ຕິດຕາມຊ່ອງ TikTok
                    </span>
                    <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate block mt-0.5">
                      ເບິ່ງວິດີໂອ & ຣີວິວ
                    </span>
                  </div>
                </div>

                <div className="px-3.5 py-2 rounded-xl bg-black dark:bg-white text-white dark:text-black font-black text-xs flex items-center gap-1.5 shadow-sm shrink-0">
                  <span>ເບິ່ງ TikTok</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </div>
              </a>
            )}

          </div>

          {/* Service Guarantees */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-2xl p-4 border border-slate-200 dark:border-slate-700 space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-teal-500/10 dark:bg-teal-400/15 flex items-center justify-center shrink-0">
                <Truck className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400 stroke-[2.3]" />
              </div>
              <span className="leading-tight">
                ຈັດສົ່ງທົ່ວປະເທດລາວຜ່ານ <strong>Anousith, HAL, Mixay, Flash, J&T</strong>
              </span>
            </div>
            <div className="flex items-center gap-3 pt-2 border-t border-slate-200/60 dark:border-slate-700/60">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/10 dark:bg-emerald-400/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 stroke-[2.3]" />
              </div>
              <span className="leading-tight">
                ຊຳລະສະດວກຜ່ານ <strong>BCEL One QR</strong> ຫຼື <strong>ເກັບເງິນປາຍທາງ COD</strong>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
