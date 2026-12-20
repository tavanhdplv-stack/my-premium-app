'use client';

import { useState } from 'react';
import { BaseModal } from '../BaseModal';
import { CheckIcon } from '@heroicons/react/24/outline';
import { btnGhost, Wallet } from './orderListTypes';

export function ResetModal({ wallets, onConfirm, onClose }: {
  wallets: Wallet[];
  onConfirm: (partnerName: string) => void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState('');
  const [customName, setCustomName] = useState('');
  const partners = wallets.filter(w => w.type === 'partner');
  const effectiveName = (selected || customName).trim();

  return (
    <BaseModal
      isOpen={true}
      onClose={onClose}
      title={
        <div>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">ຕັ້ງຜູ້ສັ່ງ & ລ້າງ 0</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-normal mt-0.5">ເລືອກ Partner ຫຼື ປ້ອນຊື່ຜູ້ສັ່ງ ແລ້ວ Reset ຕົ້ນທຶນ/ກຳໄລເປັນ 0</p>
        </div>
      }
      maxWidth="max-w-[24rem]"
      width="w-full"
      bodyClassName="p-5 space-y-4 bg-white dark:bg-slate-900"
    >
      {partners.length > 0 && (
        <div className="space-y-2">
          {partners.map(p => (
            <button
              key={p.id}
              onClick={() => { setSelected(p.name); setCustomName(''); }}
              className={`w-full flex items-center gap-3 p-3.5 rounded-[20px] border-2 transition-all ${
                selected === p.name
                  ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-500/10'
                  : 'border-slate-100/80 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white text-sm font-bold flex items-center justify-center shrink-0">
                {p.name.charAt(0)}
              </div>
              <span className="font-semibold text-sm text-slate-800 dark:text-slate-100">{p.name}</span>
              {selected === p.name && <CheckIcon className="ml-auto w-5 h-5 text-teal-500" />}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1.5 pt-1">
        <label className="text-xs font-bold text-slate-600 dark:text-slate-400">
          {partners.length > 0 ? 'ຫຼື ປ້ອນຊື່ຜູ້ສັ່ງເອງ:' : 'ປ້ອນຊື່ຜູ້ສັ່ງ / ຜູ້ຮັບຜິດຊອບ:'}
        </label>
        <input
          type="text"
          value={customName}
          onChange={e => { setCustomName(e.target.value); setSelected(''); }}
          placeholder="ຕົວຢ່າງ: ສົມພອນ, ອານຸລັກ..."
          className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-sm font-bold text-slate-800 dark:text-white outline-none focus:border-teal-500 transition-all"
        />
      </div>

      <div className="flex gap-3 pt-2">
        <button onClick={onClose} className={`${btnGhost} flex-1 justify-center`}>ຍົກເລີກ</button>
        <button
          onClick={() => effectiveName && onConfirm(effectiveName)}
          disabled={!effectiveName}
          className="flex-1 h-11 rounded-[20px] bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-sm font-bold shadow-[0_8px_25px_rgba(15,118,110,0.30)] hover:shadow-[0_12px_35px_rgba(15,118,110,0.40)] hover:-translate-y-0.5 active:scale-[0.98] transition-all disabled:opacity-40 disabled:pointer-events-none"
        >
          ລ້າງ & ເລີ່ມໃໝ່
        </button>
      </div>
    </BaseModal>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// HISTORY MODAL (Modern Redesign with Guaranteed Close Button)
// ═══════════════════════════════════════════════════════════════════════
