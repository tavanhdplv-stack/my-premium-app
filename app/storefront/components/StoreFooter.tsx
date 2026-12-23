'use client';

import React from 'react';
import { StorefrontSettings } from '../types';
import WhatsAppIcon from './WhatsAppIcon';
import { getWhatsAppNumber, toSafeHttpUrl } from '../storeData';
import { Truck, CreditCard, Package, BookOpen, MessageCircle } from 'lucide-react';

interface StoreFooterProps {
  settings: StorefrontSettings;
  onOpenTracker: () => void;
  onOpenContact: () => void;
  onOpenHowToOrder: () => void;
}

// Social Media SVG Icons
function TikTokIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3.1 15.68a6.34 6.34 0 0 0 10.82 4.48c1.7-1.7 2.62-3.98 2.58-6.39V8.58c1.37.98 3.01 1.56 4.74 1.63V6.76c-.54-.01-1.1-.03-1.65-.07z" />
    </svg>
  );
}

function FacebookIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

export default function StoreFooter({
  settings,
  onOpenTracker,
  onOpenContact,
  onOpenHowToOrder,
}: StoreFooterProps) {
  const waNumber = getWhatsAppNumber(settings.shopPhone);

  const fbUrl = toSafeHttpUrl(settings.facebookUrl);
  const tiktokUrl = toSafeHttpUrl(settings.tiktokShopUrl || settings.tiktokMainUrl);

  return (
    <footer className="mt-4 sm:mt-6 bg-slate-50 dark:bg-[#0e172a] border-t border-slate-200/80 dark:border-white/10 transition-colors pb-24 sm:pb-12 font-lao">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
        {/* 1. ຕິດຕາມພວກເຮົາ (Follow Us) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <span>ຕິດຕາມພວກເຮົາ</span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* WhatsApp */}
            {waNumber && (
            <a
              href={`https://wa.me/${waNumber}`}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8.5 px-3 rounded-xl bg-[#25D366]/10 dark:bg-[#25D366]/15 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#25D366] text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-2xs"
            >
              <div className="w-5 h-5 rounded-full bg-[#25D366] text-white flex items-center justify-center">
                <WhatsAppIcon className="w-3 h-3 fill-white" />
              </div>
              <span>WhatsApp</span>
            </a>
            )}

            {/* Facebook */}
            {fbUrl && (
              <a
                href={fbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8.5 px-3 rounded-xl bg-[#1877F2]/10 dark:bg-[#1877F2]/15 hover:bg-[#1877F2]/20 border border-[#1877F2]/30 text-[#1877F2] text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-2xs"
              >
                <div className="w-5 h-5 rounded-full bg-[#1877F2] text-white flex items-center justify-center">
                  <FacebookIcon className="w-3 h-3" />
                </div>
                <span>Facebook</span>
              </a>
            )}

            {/* TikTok */}
            {tiktokUrl && (
              <a
                href={tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8.5 px-3 rounded-xl bg-slate-200/70 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700/80 border border-slate-300/70 dark:border-white/10 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-2xs"
              >
                <div className="w-5 h-5 rounded-full bg-black text-white flex items-center justify-center">
                  <TikTokIcon className="w-3 h-3" />
                </div>
                <span>TikTok</span>
              </a>
            )}
          </div>
        </section>

        {/* 2. ຈັດສົ່ງໂດຍ (Shipped By) & ການຊຳລະເງິນ (Payment) */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-4 pt-0.5">
          {/* Left Column: ຈັດສົ່ງໂດຍ */}
          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-white/5 flex flex-col justify-between">
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-200/60 dark:border-emerald-800/50 shrink-0">
                <Truck className="w-3.5 h-3.5 stroke-[2.3]" />
              </span>
              <span>ຈັດສົ່ງໂດຍ</span>
            </h4>
            <div className="flex items-center gap-2.5 sm:gap-3">
              {/* Anousith Express */}
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white border border-slate-200/90 dark:border-slate-700 shadow-2xs flex items-center justify-center overflow-hidden p-1 hover:shadow-xs transition-shadow">
                  <img
                    src="/anousith_logo.png?v=1"
                    alt="ອານຸສິດ Anousith Express"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                  ອານຸສິດ
                </span>
              </div>

              {/* HAL Express (Houngaloun) */}
              <div className="flex flex-col items-center">
                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-[#E51A22] border border-red-600/50 shadow-2xs flex items-center justify-center overflow-hidden hover:shadow-xs transition-all select-none">
                  <img
                    src="/hal_logo_official.jpg?v=6"
                    alt="ຮຸ່ງອາລຸນ HAL Express"
                    className="w-full h-full object-cover scale-110"
                  />
                </div>
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 mt-1">
                  ຮຸ່ງອາລຸນ
                </span>
              </div>
            </div>
          </div>

          {/* Right Column: ການຊຳລະເງິນ */}
          <div className="p-3 rounded-2xl bg-white dark:bg-slate-800/60 border border-slate-200/80 dark:border-white/5 flex flex-col justify-between">
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white mb-2 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 flex items-center justify-center border border-teal-200/60 dark:border-teal-800/50 shrink-0">
                <CreditCard className="w-3.5 h-3.5 stroke-[2.3]" />
              </span>
              <span>ການຊຳລະເງິນ</span>
            </h4>
            <div className="flex flex-col justify-center">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-1.5 py-0.5 rounded-md bg-[#004B9B]/10 dark:bg-blue-500/20 text-[#004B9B] dark:text-blue-400 font-black text-[10px] border border-[#004B9B]/20">
                  LAO QR
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black text-[10px] border border-emerald-500/20">
                  BCEL One
                </span>
              </div>
              <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-1.5 leading-tight">
                ຈ່າຍຜ່ານທຸກທະນາຄານ & COD ປາຍທາງ
              </p>
            </div>
          </div>
        </section>

        {/* 3. ຊ່ວຍເຫຼືອ (Help & Actions) */}
        <section className="space-y-1.5 pt-0.5">
          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white uppercase tracking-wider">
            ຊ່ວຍເຫຼືອ & ບໍລິການ
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {/* 1. Track Order Button */}
            <button
              type="button"
              onClick={onOpenTracker}
              className="h-10 px-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-white/10 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer group"
            >
              <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400 stroke-[2.2] shrink-0 group-hover:scale-110 transition-transform" />
              <span className="truncate">ຕິດຕາມອໍເດີ</span>
            </button>

            {/* 2. How to order Button */}
            <button
              type="button"
              onClick={onOpenHowToOrder}
              className="h-10 px-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-white/10 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer group"
            >
              <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 stroke-[2.2] shrink-0 group-hover:scale-110 transition-transform" />
              <span className="truncate">ວິທີສັ່ງຊື້</span>
            </button>

            {/* 3. Contact Store Button */}
            <button
              type="button"
              onClick={onOpenContact}
              className="h-10 px-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200/90 dark:border-slate-700 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 shadow-2xs hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer group"
            >
              <MessageCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 stroke-[2.2] shrink-0 group-hover:scale-110 transition-transform" />
              <span className="truncate">ຕິດຕໍ່ຮ້ານ</span>
            </button>
          </div>
        </section>

        {/* 4. Bottom Copyright */}
        <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/10 flex items-center justify-center text-[11px] text-slate-500 dark:text-slate-400">
          <span>© 2026 {settings.shopName || 'ຮ້ານຄ້າອອນລາຍ'}</span>
        </div>
      </div>
    </footer>
  );
}
