'use client';

import React from 'react';
import { X, ShoppingBag, MapPin, QrCode, ArrowRight, CheckCircle2 } from 'lucide-react';

interface StoreHowToOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function StoreHowToOrderModal({
  isOpen,
  onClose,
}: StoreHowToOrderModalProps) {
  if (!isOpen) return null;

  const STEPS = [
    {
      num: '1',
      title: 'ເລືອກສິນຄ້າທີ່ມັກ',
      desc: 'ເລືອກໄຊສ໌, ສີ ແລະ ຈຳນວນທີ່ຕ້ອງການ ແລ້ວກົດປຸ່ມ "ເພີ່ມໃສ່ກະຕ່າ" ຫຼື "ຊື້ເລີຍ"',
      icon: ShoppingBag,
      color: 'bg-teal-500 text-white',
    },
    {
      num: '2',
      title: 'ກວດສອບໃນກະຕ່າ',
      desc: 'ກວດສອບລາຍການ ແລະ ຈຳນວນສິນຄ້າ ແລ້ວກົດປຸ່ມ "ກວດສອບ & ສັ່ງຊື້"',
      icon: ArrowRight,
      color: 'bg-emerald-500 text-white',
    },
    {
      num: '3',
      title: 'ປ້ອນທີ່ຢູ່ & ເລືອກຂົນສົ່ງ',
      desc: 'ໃສ່ຊື່, ເບີໂທ, ເລືອກແຂວງ/ເມືອງ ແລະ ເລືອກຂົນສົ່ງທີ່ສະດວກ (ອານຸສິດ, ຮຸ່ງອາລຸນ, ມີໄຊ)',
      icon: MapPin,
      color: 'bg-blue-500 text-white',
    },
    {
      num: '4',
      title: 'ຊຳລະເງິນ & ສຳເລັດ',
      desc: 'ສະແກນ QR ໂອນຜ່ານ BCEL One ຫຼື ເລືອກເກັບເງິນປາຍທາງ (COD) ໄດ້ທັນທີ',
      icon: QrCode,
      color: 'bg-amber-500 text-white',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto font-lao"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-auto animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative bg-gradient-to-tr from-teal-600 via-emerald-600 to-teal-700 text-white p-5 pb-5">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-xs flex items-center justify-center text-white transition-all cursor-pointer shadow-xs"
          >
            <X className="w-5 h-5 stroke-[2.5]" />
          </button>
          <div className="flex items-center gap-2.5">
            <span className="text-xl">▶</span>
            <h3 className="text-lg font-black leading-tight text-white">
              ວິທີສັ່ງຊື້ສິນຄ້າຍອດນິຍົມ
            </h3>
          </div>
          <p className="text-xs text-teal-100 font-medium mt-1">
            ສັ່ງຊື້ງ່າຍໆ ພຽງ 4 ຂັ້ນຕອນ ສະດວກ ແລະ ໄວຮອດໜ້າບ້ານ
          </p>
        </div>

        {/* Steps List */}
        <div className="p-4 sm:p-5 space-y-3">
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.num}
                className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80"
              >
                <div
                  className={`w-9 h-9 rounded-xl ${s.color} flex items-center justify-center shrink-0 font-black text-sm shadow-xs mt-0.5`}
                >
                  <Icon className="w-4.5 h-4.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-black uppercase px-1.5 py-0.2 rounded-md bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300">
                      ຂັ້ນຕອນ {s.num}
                    </span>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                      {s.title}
                    </h4>
                  </div>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 mt-2 rounded-xl bg-gradient-to-r from-teal-500 via-emerald-500 to-teal-600 hover:from-teal-600 hover:to-emerald-700 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md shadow-teal-500/30 active:scale-95 transition-all cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>ເຂົ້າໃຈແລ້ວ · ເລີ່ມຊັອບປິ້ງເລີຍ</span>
          </button>
        </div>
      </div>
    </div>
  );
}
