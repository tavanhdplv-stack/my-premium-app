'use client';

import { useState, useEffect } from 'react';
import { getItemImageUrl } from '@/app/lib/uploadImage';
import { ResilientImage } from '../ResilientImage';
import { copyToClipboard } from '@/app/lib/clipboard';
import { normalizeLaoPhone } from '@/app/lib/phoneUtils';
import { BaseModal } from '../BaseModal';
import { parseOrderDiscount, computeDiscountAmount } from '@/app/lib/discountUtils';
import { DocumentTextIcon, TruckIcon, CheckIcon } from '@heroicons/react/24/outline';
import { Order, fmtNum } from './orderListTypes';

export function ShippingModal({ order, onClose, onUpdateItems }: { order: Order; onClose: () => void; onUpdateItems?: (items: any[]) => Promise<void> }) {
  const [copied, setCopied] = useState(false);
  const [items, setItems] = useState(order.items || []);
  const [savingIdx, setSavingIdx] = useState<number | null>(null);
  const [savedIdx, setSavedIdx] = useState<number | null>(null);
  const activeSubtotal = items
    .filter((i) => i.status !== 'ຍົກເລີກອໍເດີ')
    .reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
  const discAmt = computeDiscountAmount(activeSubtotal, parseOrderDiscount(order.notes));
  const total_sales = Math.max(activeSubtotal - discAmt, 0);
  const remaining = order.payment_method === 'ຈ່າຍແລ້ວ' ? 0 : Math.max(total_sales - (order.deposit || 0), 0);

  useEffect(() => {
    const originalStyle = window.getComputedStyle(document.body).overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, []);

  const normPhone = normalizeLaoPhone(order.phone);
  const normCustPhone = normalizeLaoPhone(order.customer_phone);
  const transportDisplay = (() => {
    if (!order.transport) return '-';
    const upper = order.transport.toUpperCase();
    if (upper.includes('ANOUSITH') || order.transport.includes('ອານຸສິດ')) return 'ອານຸສິດ';
    if (upper.includes('HAL') || order.transport.includes('ຮຸ່ງອາລຸນ')) return 'ຮຸ່ງອາລຸນ';
    return order.transport;
  })();

  const textLines = [
    `ຜູ້ສັ່ງ: ${order.customer_name} (${normPhone})`,
    `-----------------------------`,
    `ຜູ້ຮັບ: ${order.customer_name}`,
    `ໂທ (ຂົນສົ່ງ): ${normCustPhone || normPhone}`,
    normCustPhone && normCustPhone !== normPhone ? `ໂທ (WhatsApp): ${normPhone}` : '',
    `ທີ່ຢູ່: ບ.${order.village || '-'} ມ.${order.district || '-'} ແຂ.${order.province || '-'}`,
    `ຂົນສົ່ງ: ${transportDisplay}`,
    `-----------------------------`,
    `*** COD: ${fmtNum(remaining)} ₭ ***`,
  ];

  const itemTextLines = items.map((it, idx) => `${idx + 1}. ${(it as any).tracking_code || '-'} (x${it.qty})`);

  const handleSaveItem = async (idx: number) => {
    if (!onUpdateItems) return;
    setSavingIdx(idx);
    try {
      await onUpdateItems(items);
      setSavedIdx(idx);
      setTimeout(() => setSavedIdx(null), 2000);
    } catch (e) {
      console.error(e);
    } finally {
      setSavingIdx(null);
    }
  };

  return (
    <BaseModal
      isOpen={true}
      onClose={onClose}
      title={
        <span className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
          <TruckIcon className="w-5 h-5 text-teal-500" />
          ລາຍລະອຽດການຈັດສົ່ງ
        </span>
      }
      maxWidth="max-w-[43.75rem]"
      width="w-full"
      bodyClassName="p-5 bg-slate-50/50 dark:bg-slate-900/50"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Address Info */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 shadow-sm border border-slate-200/60 dark:border-slate-700/60">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
              ຂໍ້ມູນຜູ້ຮັບ & ທີ່ຢູ່
            </h4>
            <button
              onClick={() => {
                void copyToClipboard(textLines.join('\n'));
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="text-xs flex items-center gap-1 font-bold text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 transition-colors"
            >
              {copied ? <CheckIcon className="w-4 h-4" /> : <DocumentTextIcon className="w-4 h-4" />}
              {copied ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກ'}
            </button>
          </div>
          {/* Order ID Badge */}
          <div className="mb-2 flex items-center gap-1.5">
            <span className="text-[0.625rem] text-slate-400 font-medium">Order ID:</span>
            <span className="font-mono text-[0.6875rem] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-600 select-all">{order.id}</span>
          </div>
          <div className="font-mono text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap select-all bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border border-slate-100 dark:border-slate-700/50">
            {textLines.join('\n')}
          </div>
        </div>

        {/* Right: Items */}
        <div className="bg-white dark:bg-slate-800 rounded-2xl p-4 shadow-sm border border-slate-200/60 dark:border-slate-700/60">
          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
            ລາຍການສິນຄ້າ
          </h4>
          <div className="space-y-2">
            {items.map((item, i) => {
              const imgUrl = getItemImageUrl(item, order.image_url, items.length === 1);
              return (
                <div key={i} className="flex items-center gap-3 bg-slate-50 dark:bg-slate-900/50 p-2.5 rounded-xl border border-slate-100 dark:border-slate-700/50">
                  {imgUrl ? (
                    <ResilientImage src={imgUrl} alt="" iconClassName="w-4 h-4" className="w-10 h-10 rounded-lg object-cover bg-white shrink-0 border border-slate-200 dark:border-slate-700" />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center">
                      <span className="text-slate-400 text-[0.625rem]">No img</span>
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <input
                        type="text"
                        placeholder="ປ້ອນລະຫັດສິນຄ້າ..."
                        value={(item as any).tracking_code || ''}
                        onChange={(e) => {
                          const newItems = [...items];
                          newItems[i] = { ...newItems[i], tracking_code: e.target.value };
                          setItems(newItems);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveItem(i);
                        }}
                        className="w-full text-sm font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all shadow-sm"
                      />
                      <button
                        onClick={() => handleSaveItem(i)}
                        disabled={savingIdx === i}
                        title="ບັນທຶກລະຫັດສິນຄ້າ"
                        className={`shrink-0 flex items-center justify-center w-8 h-8 rounded-lg transition-all shadow-sm ${
                          savedIdx === i
                            ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400'
                            : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-500/20'
                        }`}
                      >
                        {savingIdx === i ? (
                          <div className="w-4 h-4 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
                        ) : savedIdx === i ? (
                          <CheckIcon className="w-4 h-4" />
                        ) : (
                          <CheckIcon className="w-4 h-4 stroke-2" />
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">ຈຳນວນ: <span className="font-bold text-indigo-500">x{item.qty}</span></p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </BaseModal>
  );
}

// ═══════════════════════════════════════════════════════════════════════
// RESET MODAL (ปรับดีไซน์)
// ═══════════════════════════════════════════════════════════════════════
