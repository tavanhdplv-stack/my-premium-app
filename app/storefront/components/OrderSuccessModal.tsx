'use client';

import React, { useState } from 'react';
import { CheckCircle2, Copy, Check, PackageCheck, ShoppingBag, ArrowRight } from 'lucide-react';
import { StorefrontOrder } from '../types';
import { formatKip } from '../storeData';
import { copyToClipboard } from '@/app/lib/clipboard';

interface OrderSuccessModalProps {
  order: StorefrontOrder | null;
  onClose: () => void;
  onTrackOrder: (orderId: string) => void;
}

export default function OrderSuccessModal({
  order,
  onClose,
  onTrackOrder,
}: OrderSuccessModalProps) {
  const [copied, setCopied] = useState(false);

  if (!order) return null;

  const handleCopyId = () => {
    void copyToClipboard(order.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div
        className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-6 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Success Icon */}
        <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <CheckCircle2 className="w-10 h-10" />
        </div>

        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            ສັ່ງຊື້ສິນຄ້າສຳເລັດແລ້ວ!
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            ຂອບໃຈທີ່ເລືອກຊື້ສິນຄ້າກັບທາງຮ້ານເຮົາ ອໍເດີຂອງທ່ານກຳລັງຖືກຈັດສົ່ງ
          </p>
        </div>

        {/* Order ID Box */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <div className="text-left">
            <span className="text-[11px] text-slate-400 block font-medium">ລະຫັດອໍເດີ (Order ID)</span>
            <span className="text-sm sm:text-base font-mono font-bold text-teal-700 dark:text-teal-400">
              {order.id}
            </span>
          </div>

          <button
            onClick={handleCopyId}
            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 transition-colors shadow-xs"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>ກັອບປີ້ແລ້ວ</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>ຄັດລອກ</span>
              </>
            )}
          </button>
        </div>

        {/* Receipt Summary */}
        <div className="p-4 rounded-2xl bg-slate-50/60 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/80 text-left space-y-2 text-xs sm:text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">ຜູ້ຮັບ:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {order.customerName} ({order.customerPhone})
            </span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-500">ຂົນສົ່ງ:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              {(order.shippingCarrier?.includes('HAL') || order.shippingCarrier?.includes('ຮຸ່ງອາລຸນ')) && (
                <img src="/hal_logo_official.jpg?v=6" alt="HAL" className="w-4 h-4 object-contain bg-[#E51A22] rounded-xs shrink-0" />
              )}
              {(order.shippingCarrier?.toLowerCase().includes('anousith') || order.shippingCarrier?.includes('ອານຸສິດ')) && (
                <img src="/anousith_logo.png?v=1" alt="Anousith" className="w-4 h-4 object-contain bg-white rounded-xs shrink-0" />
              )}
              {order.shippingCarrier}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">ທີ່ຢູ່:</span>
            <span className="font-medium text-slate-800 dark:text-slate-200 text-right max-w-[60%] truncate">
              {order.villageAndDetails}, {order.district}, {order.province}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">ວິທີຊຳລະ:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {order.paymentMethod === 'bcel_qr' ? 'ໂອນຜ່ານ BCEL One (ມີສະລິບ)' : 'ເກັບເງິນປາຍທາງ (COD)'}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-700 font-bold text-sm">
            <span>ຍອດຊຳລະທັງໝົດ:</span>
            <span className="text-teal-700 dark:text-teal-300 font-extrabold">
              {formatKip(order.totalAmount)}
            </span>
          </div>
        </div>

        {/* Next step notice */}
        <div className="text-xs text-slate-500 dark:text-slate-400 bg-teal-50/50 dark:bg-teal-950/30 p-3 rounded-xl border border-teal-100 dark:border-teal-900/40 text-left">
          💡 <strong>ຂັ້ນຕອນຕໍ່ໄປ:</strong> ທ່ານສາມາດນຳລະຫັດອໍເດີ ຫຼື ເບີໂທລະສັບໄປກວດສອບສະຖານະການຈັດສົ່ງໄດ້ຕະຫຼອດ 24 ຊົ່ວໂມງທີ່ເມນູ "ຕິດຕາມອໍເດີ"
        </div>

        {/* Action Buttons */}
        <div className="space-y-3 pt-2">
          <button
            onClick={() => onTrackOrder(order.id)}
            className="w-full h-14 rounded-2xl bg-teal-600 hover:bg-teal-700 text-white font-black text-base shadow-xl shadow-teal-600/30 flex items-center justify-center gap-2.5 active:scale-98 transition-all cursor-pointer"
          >
            <PackageCheck className="w-5 h-5 stroke-[2.5]" />
            <span>ຕິດຕາມສະຖານະອໍເດີນີ້</span>
          </button>

          <button
            onClick={onClose}
            className="w-full h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-sm transition-colors cursor-pointer"
          >
            <span>ກັບໄປເລືອກຊື້ສິນຄ້າຕໍ່</span>
          </button>
        </div>
      </div>
    </div>
  );
}
