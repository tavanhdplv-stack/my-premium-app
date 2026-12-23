'use client';

import React from 'react';
import {
  Clock,
  Bell,
  MessageSquare,
  Sparkles,
  Send,
  CheckCheck,
  Plus,
  Trash2,
  PackageCheck,
} from 'lucide-react';
import {
  DEFAULT_NOTIFY_TEMPLATES,
  DEFAULT_ARRIVED_NOTIFY_TEMPLATES,
  formatArrivedNotifyMessage,
} from '@/app/lib/notifyUtils';
import { getCustomerShippingLink } from '@/app/lib/orderLinkUtils';
import { inputCls, lbl, SettingSection } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsNotificationsTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopName,
    shopSlug,
    notifyDelay,
    setNotifyDelay,
    maxNotifyRounds,
    setMaxNotifyRounds,
    notifyTemplates,
    setNotifyTemplates,
    activeRoundTab,
    setActiveRoundTab,
    arrivedNotifyTemplates,
    setArrivedNotifyTemplates,
    activeArrivedRoundTab,
    setActiveArrivedRoundTab,
    savingSection,
    handleSaveNotifications,
  } = ctx;

  return (
    <>
      {activeTab === 'notifications' &&
        (() => {
          const activeRoundIdx = Math.max(0, Math.min(activeRoundTab - 1, maxNotifyRounds - 1));
          const currentTemplate =
            typeof notifyTemplates[activeRoundIdx] === 'string'
              ? notifyTemplates[activeRoundIdx]
              : DEFAULT_NOTIFY_TEMPLATES[activeRoundIdx] || '';

          const setTemplateForActiveRound = (text: string) => {
            setNotifyTemplates((prev) => {
              const next = [...prev];
              while (next.length < 5) next.push(DEFAULT_NOTIFY_TEMPLATES[next.length] || '');
              next[activeRoundIdx] = text;
              return next;
            });
          };

          const insertTagForActiveRound = (tag: string) => {
            setNotifyTemplates((prev) => {
              const next = [...prev];
              while (next.length < 5) next.push(DEFAULT_NOTIFY_TEMPLATES[next.length] || '');
              const cur = next[activeRoundIdx] || '';
              next[activeRoundIdx] = cur ? `${cur} ${tag}` : tag;
              return next;
            });
          };

          const previewMsg = currentTemplate.trim()
            ? currentTemplate
                .replace(/{customer_name}/g, 'ນາງ ວັນ (ລູກຄ້າ)')
                .replace(/{shop_name}/g, shopName || 'ຮ້ານ ນໍ້າຝົນ')
                .replace(/{remaining_balance}/g, '159,000 ₭')
                .replace(/{order_items}/g, 'ເສື້ອແຂນຍາວ (x1)')
                .replace(/{order_id}/g, '#0012')
            : '💭 (ຍັງບໍ່ທັນມີເນື້ອຫາຂໍ້ຄວາມ - ກະລຸນາພິມຂໍ້ຄວາມແຈ້ງເຕືອນ)';

          const roundPresets =
            activeRoundTab === 1
              ? [
                  {
                    title: '📦 ມາດຕະຖານ',
                    badge: 'ແນະນຳ',
                    text: 'ສະບາຍດີ {customer_name}, ສິນຄ້າທີ່ສັ່ງມາມາຮອດແລ້ວເດີ້! ກະລຸນາເຂົ້າມາຮັບສິນຄ້າດ້ວຍເດີ້ 📦',
                    desc: 'ສັ້ນກະຊັບ ສຸພາບ ເຂົ້າໃຈງ່າຍ',
                  },
                  {
                    title: '💰 ແຈ້ງພ້ອມຍອດຄ້າງ',
                    badge: 'ຍອດເງິນ',
                    text: 'ສະບາຍດີ {customer_name}, ສິນຄ້າຂອງທ່ານມາຮອດຮ້ານແລ້ວເດີ້! ຍອດເງິນທີ່ຕ້ອງຊຳລະຕອນຮັບເຄື່ອງ: {remaining_balance}. ຂອບໃຈຫຼາຍໆເດີ້ 📦✨',
                    desc: 'ລະບຸຍອດເງິນທີ່ຕ້ອງຈ່າຍຕອນຮັບ',
                  },
                  {
                    title: '🛍️ ແຈ້ງລະອຽດຄົບ',
                    badge: 'ຄົບຖ້ວນ',
                    text: 'ສະບາຍດີ {customer_name}, ສິນຄ້າຈາກ {shop_name} ມາຮອດແລ້ວເດີ້! ລາຍການ: {order_items} | ຍອດຄ້າງຈ່າຍ: {remaining_balance}. ກະລຸນາເຂົ້າມາຮັບເຄື່ອງໄດ້ເລີຍເດີ້ 🙏',
                    desc: 'ມີຊື່ຮ້ານ, ລາຍການສິນຄ້າ ແລະ ຍອດຄ້າງ',
                  },
                ]
              : activeRoundTab === 2
              ? [
                  {
                    title: '🔔 ຕິດຕາມຮັບເຄື່ອງ',
                    badge: 'ແນະນຳ',
                    text: 'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 2) ສິນຄ້າຂອງທ່ານຍັງລໍຖ້າການມາຮັບຢູ່ນະເດີ້ ຍອດຄ້າງຊຳລະ: {remaining_balance}. ຢ່າລືມເຂົ້າມາຮັບເຄື່ອງເດີ້ ຂອບໃຈຫຼາຍໆ 🙏',
                    desc: 'ເຕືອນຊ້ຳສຸພາບ ພ້ອມຍອດຄ້າງ',
                  },
                  {
                    title: '📦 ສິນຄ້າພ້ອມຮັບ',
                    badge: 'ຊື່ຮ້ານ',
                    text: 'ສະບາຍດີ {customer_name}, ແຈ້ງເຕືອນຮອບ 2 ເດີ້! ສິນຄ້າຈາກ {shop_name} ພ້ອມໃຫ້ມາຮັບແລ້ວ ຍອດຄ້າງ: {remaining_balance} ວ່າງຕອນໃດແວ່ມາຮັບໄດ້ເລີຍເດີ້ ✨',
                    desc: 'ແຈ້ງເຕືອນພ້ອມຊື່ຮ້ານ',
                  },
                  {
                    title: '🛍️ ລະບຸລາຍການ',
                    badge: 'ສິນຄ້າ',
                    text: 'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ 2) ລາຍການ: {order_items} ມາຮອດຮ້ານແລ້ວເດີ້ ກະລຸນາເຂົ້າມາຮັບເຄື່ອງດ້ວຍເດີ້ 🙏',
                    desc: 'ບອກລາຍການສິນຄ້າທີ່ຄ້າງ',
                  },
                ]
              : [
                  {
                    title: '⚠️ ແຈ້ງຄັ້ງສຸດທ້າຍ',
                    badge: 'ດ່ວນ',
                    text: 'ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງສຸດທ້າຍ ⚠️) ສິນຄ້າຂອງທ່ານມາຮອດຮ້ານຫຼາຍມື້ແລ້ວເດີ້ ລາຍການ: {order_items} | ຍອດຄ້າງ: {remaining_balance}. ກະລຸນາຕິດຕໍ່ຮັບເຄື່ອງດ່ວນເດີ້ ຂອບໃຈຫຼາຍໆ 📦',
                    desc: 'ແຈ້ງເຕືອນດ່ວນຮອບສຸດທ້າຍ',
                  },
                  {
                    title: '🚨 ສິນຄ້າຄ້າງດົນ',
                    badge: 'ສຳຄັນ',
                    text: `ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ ${activeRoundTab}) ສິນຄ້າຄ້າງຢູ່ຮ້ານ {shop_name} ດົນແລ້ວເດີ້ ຍອດຄ້າງ: {remaining_balance} ກະລຸນາເຂົ້າມາຮັບພາຍໃນ 1-2 ວັນນີ້ເດີ້ ຂອບໃຈເດີ້ 🙏`,
                    desc: 'ເຕືອນສິນຄ້າຄ້າງດົນກຳນົດ',
                  },
                  {
                    title: '📦 ຕິດຕໍ່ຮັບເຄື່ອງດ່ວນ',
                    badge: 'ເລກອໍເດີ',
                    text: 'ສະບາຍດີ {customer_name}, ເຄື່ອງຂອງທ່ານເລກອໍເດີ {order_id} ຍັງບໍ່ທັນມີໃຜມາຮັບ ກະລຸນາຕິດຕໍ່ຫາຮ້ານດ່ວນເດີ້ ຂອບໃຈຫຼາຍໆ ⚠️',
                    desc: 'ແຈ້ງເຕືອນພ້ອມລະຫັດອໍເດີ',
                  },
                ];

          const arrivedList =
            Array.isArray(arrivedNotifyTemplates) && arrivedNotifyTemplates.length > 0
              ? arrivedNotifyTemplates
              : [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
          const safeArrivedIdx = Math.max(
            0,
            Math.min(activeArrivedRoundTab - 1, arrivedList.length - 1)
          );
          const currentArrivedTemplate = arrivedList[safeArrivedIdx] ?? '';

          const setArrivedTemplateAt = (text: string) => {
            setArrivedNotifyTemplates((prev) => {
              const next = prev.length > 0 ? [...prev] : [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
              next[safeArrivedIdx] = text;
              return next;
            });
          };

          const insertArrivedTag = (tag: string) => {
            setArrivedNotifyTemplates((prev) => {
              const next = prev.length > 0 ? [...prev] : [...DEFAULT_ARRIVED_NOTIFY_TEMPLATES];
              const cur = next[safeArrivedIdx] || '';
              next[safeArrivedIdx] = cur ? `${cur} ${tag}` : tag;
              return next;
            });
          };

          const handleAddArrivedStep = () => {
            if (arrivedList.length >= 10) return;
            const nextStepNum = arrivedList.length + 1;
            const defaultNewText =
              DEFAULT_ARRIVED_NOTIFY_TEMPLATES[nextStepNum - 1] ||
              `ສະບາຍດີ {customer_name}, (ແຈ້ງເຕືອນຄັ້ງທີ ${nextStepNum}) 📦\nສິນຄ້າຂອງທ່ານມາຮອດແລ້ວ ຍອດຄ້າງຈ່າຍ: {remaining_balance}\nກະລຸນາກົດຕື່ມທີ່ຢູ່ຈັດສົ່ງ: {shipping_link}`;
            setArrivedNotifyTemplates([...arrivedList, defaultNewText]);
            setActiveArrivedRoundTab(nextStepNum);
          };

          const handleRemoveArrivedStep = (idxToRemove: number) => {
            if (arrivedList.length <= 1) return;
            const next = arrivedList.filter((_, idx) => idx !== idxToRemove);
            setArrivedNotifyTemplates(next);
            setActiveArrivedRoundTab(Math.max(1, Math.min(activeArrivedRoundTab, next.length)));
          };

          const arrivedPreviewMsg = currentArrivedTemplate.trim()
            ? formatArrivedNotifyMessage(
                currentArrivedTemplate,
                {
                  id: 'DEMO8899',
                  customer_name: 'ນາງ ວັນ',
                  deposit: 20000,
                  items: [{ name: 'ຜ້າຫົ່ມ', qty: 1, price: 99000, status: 'ເຄື່ອງມາຮອດແລ້ວ' }],
                },
                {
                  shopName: shopName || 'ຮ້ານຄ້າ',
                  remaining: 79000,
                  shippingLink: getCustomerShippingLink('DEMO8899', 'a1b2c3d4e5f60718293a4b5c6d7e8f90', shopSlug),
                }
              )
            : '💭 (ຍັງບໍ່ມີເນື້ອຫາຂໍ້ຄວາມ — ກະລຸນາພິມຂໍ້ຄວາມແຈ້ງເຕືອນ)';

          return (
            <div className="space-y-5">
              {/* Card 0: Arrived Quick-Notify Multi-Step Editable Templates */}
              <SettingSection
                label="ແຈ້ງເຕືອນດ່ວນ: ເຄື່ອງມາຮອດແລ້ວ (ແຕ່ລະຄັ້ງ)"
                subtitle="ກຳນົດຂໍ້ຄວາມສຳລັບປຸ່ມ 🔔 ແຈ້ງລູກຄ້າ ໃນສະຖານະ 'ເຄື່ອງມາຮອດແລ້ວ' — ຄັ້ງທີ 1, 2, 3... ເພີ່ມ ຫຼື ແກ້ໄຂໄດ້ເອງ"
                color="bg-rose-500/10 text-rose-600 dark:text-rose-400"
                icon={<PackageCheck className="w-5 h-5" />}
                onSave={handleSaveNotifications}
                saving={savingSection === 'notifications'}
                saveLabel="ບັນທຶກຂໍ້ຄວາມແຈ້ງເຄື່ອງມາຮອດ"
              >
                {/* Dynamic Step Pills + Add Button */}
                <div className="flex flex-wrap items-center gap-2">
                  {arrivedList.map((_, idx) => {
                    const stepNum = idx + 1;
                    const isCurrent = safeArrivedIdx === idx;
                    return (
                      <div key={stepNum} className="inline-flex items-center">
                        <button
                          type="button"
                          onClick={() => setActiveArrivedRoundTab(stepNum)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border ${
                            isCurrent
                              ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white border-rose-500 shadow-sm shadow-rose-500/25'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-rose-300'
                          }`}
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span>ແຈ້ງເຕືອນທີ {stepNum}</span>
                        </button>
                      </div>
                    );
                  })}

                  {arrivedList.length < 10 && (
                    <button
                      type="button"
                      onClick={handleAddArrivedStep}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-extrabold border border-dashed border-rose-300 dark:border-rose-500/40 bg-rose-50/60 dark:bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-100/80 dark:hover:bg-rose-500/20 transition-all cursor-pointer active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                      <span>ເພີ່ມແຈ້ງເຕືອນທີ {arrivedList.length + 1}</span>
                    </button>
                  )}
                </div>

                {/* Editor Header & Actions */}
                <div>
                  <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                    <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      ຂໍ້ຄວາມແຈ້ງເຕືອນທີ {safeArrivedIdx + 1}{' '}
                      {safeArrivedIdx === 0 && (
                        <span className="ml-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300">
                          ຄັ້ງທຳອິດ (ສົ່ງລາຍລະອຽດ + ລິ້ງທີ່ຢູ່)
                        </span>
                      )}
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setArrivedTemplateAt(
                            DEFAULT_ARRIVED_NOTIFY_TEMPLATES[safeArrivedIdx] ||
                              DEFAULT_ARRIVED_NOTIFY_TEMPLATES[0]
                          )
                        }
                        className="text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:underline cursor-pointer"
                      >
                        ຄືນຄ່າເລີ່ມຕົ້ນ
                      </button>
                      {arrivedList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveArrivedStep(safeArrivedIdx)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ລຶບຄັ້ງນີ້</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Variable Insert Chips */}
                  <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                    {[
                      { tag: '{items_list}', label: 'ລາຍການສິນຄ້າລະອຽດ' },
                      { tag: '{payment_summary}', label: 'ສະຫຼຸບຍອດ/ມັດຈຳ/ຄ້າງ' },
                      { tag: '{shipping_link}', label: 'ລິ້ງຕື່ມທີ່ຢູ່' },
                      { tag: '{remaining_balance}', label: 'ຍອດຄ້າງຊຳລະ' },
                      { tag: '{customer_name}', label: 'ຊື່ລູກຄ້າ' },
                      { tag: '{order_items}', label: 'ຊື່ສິນຄ້າຫຍໍ້' },
                      { tag: '{shop_name}', label: 'ຊື່ຮ້ານຄ້າ' },
                      { tag: '{order_id}', label: 'ເລກອໍເດີ' },
                    ].map((t) => (
                      <button
                        key={t.tag}
                        type="button"
                        onClick={() => insertArrivedTag(t.tag)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/20 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95"
                      >
                        <span className="text-rose-500 font-black">+</span>
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={currentArrivedTemplate}
                    onChange={(e) => setArrivedTemplateAt(e.target.value)}
                    placeholder={`ພິມຂໍ້ຄວາມແຈ້ງເຕືອນທີ ${safeArrivedIdx + 1} ທີ່ນີ້...`}
                    className={`${inputCls} min-h-[130px] resize-y py-3 leading-relaxed font-sans`}
                  />
                </div>

                {/* Live WhatsApp Preview for Arrived Step */}
                <div>
                  <label className={lbl}>
                    <Send className="w-3.5 h-3.5 inline mr-1 text-emerald-500" />
                    ຕົວຢ່າງຂໍ້ຄວາມ (ແຈ້ງເຕືອນທີ {safeArrivedIdx + 1}/{arrivedList.length})
                  </label>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-[#efeae2] dark:bg-[#0b141a]">
                    <div className="bg-[#075e54] dark:bg-[#202c33] text-white px-4 py-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm">📦</span>
                        <div>
                          <p className="text-xs font-bold leading-tight">{shopName || 'ຮ້ານ ນໍ້າຝົນ'}</p>
                          <p className="text-[10px] text-emerald-200/80">
                            WhatsApp — ແຈ້ງເຄື່ອງມາຮອດ ຄັ້ງທີ {safeArrivedIdx + 1}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15">
                        ຄັ້ງທີ {safeArrivedIdx + 1}/{arrivedList.length}
                      </span>
                    </div>
                    <div className="p-3.5 flex justify-end">
                      <div className="max-w-[92%] sm:max-w-[82%] rounded-2xl rounded-tr-xs bg-[#d9fdd3] dark:bg-[#005c4b] text-slate-900 dark:text-white p-3 shadow-xs text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        <p>{arrivedPreviewMsg}</p>
                        <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-emerald-200 mt-1">
                          <span>21:40</span>
                          <CheckCheck className="w-3.5 h-3.5 text-sky-500 dark:text-sky-300" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </SettingSection>

              {/* Card 1: Notification Rules & Timing */}
              <SettingSection
                label="ກຳນົດຮອບ & ເວລາແຈ້ງເຕືອນຮັບເຄື່ອງ"
                subtitle="ຕັ້ງຄ່າຈຳນວນຄັ້ງສູງສຸດ ແລະ ເວລາໜ່ວງຫຼັງຈາກປ່ຽນສະຖານະເປັນ 'ສົ່ງບິນແລ້ວ'"
                color="bg-amber-500/10 text-amber-600 dark:text-amber-400"
                icon={<Clock className="w-5 h-5" />}
                onSave={handleSaveNotifications}
                saving={savingSection === 'notifications'}
                saveLabel="ບັນທຶກການຕັ້ງຄ່າແຈ້ງເຕືອນ"
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Max Rounds */}
                  <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-500/20">
                    <div className="flex items-center justify-between mb-2.5">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        ຈຳນວນຮອບແຈ້ງເຕືອນສູງສຸດ
                      </label>
                      <span className="text-xs font-black px-2 py-0.5 rounded-full bg-amber-500 text-white">
                        {maxNotifyRounds} ຄັ້ງ
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((num) => {
                        const isSel = maxNotifyRounds === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            onClick={() => {
                              setMaxNotifyRounds(num);
                              if (activeRoundTab > num) setActiveRoundTab(num);
                            }}
                            className={`py-2 px-1 rounded-xl font-bold text-xs flex flex-col items-center justify-center gap-0.5 border transition-all cursor-pointer ${
                              isSel
                                ? 'bg-gradient-to-br from-amber-500 to-orange-500 text-white border-amber-500 shadow-sm'
                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <span>{num} ຄັ້ງ</span>
                            {num === 3 && (
                              <span
                                className={`text-[9px] font-bold px-1 rounded-xs ${
                                  isSel
                                    ? 'bg-white/20 text-white'
                                    : 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                ແນະນຳ
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Delay Setting */}
                  <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60">
                    <label className={lbl}>ເວລາໜ່ວງກ່ອນສະແດງປ້າຍເຕືອນສີແດງ</label>
                    <div className="relative">
                      <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <select
                        value={
                          ['0', '5', '15', '30', '60', '120', '1440', '2880', '4320', '5760'].includes(notifyDelay)
                            ? notifyDelay
                            : 'custom'
                        }
                        onChange={(e) => {
                          if (e.target.value !== 'custom') {
                            setNotifyDelay(e.target.value);
                          } else {
                            setNotifyDelay('');
                          }
                        }}
                        className={`${inputCls} pl-10 appearance-none`}
                      >
                        <option value="0">ສະແດງທັນທີ (Real-time)</option>
                        <option value="5">ຫຼັງຈາກ 5 ນາທີ</option>
                        <option value="15">ຫຼັງຈາກ 15 ນາທີ</option>
                        <option value="30">ຫຼັງຈາກ 30 ນາທີ</option>
                        <option value="60">ຫຼັງຈາກ 1 ຊົ່ວໂມງ</option>
                        <option value="120">ຫຼັງຈາກ 2 ຊົ່ວໂມງ</option>
                        <option value="1440">ຫຼັງຈາກ 1 ມື້ (24 ຊົ່ວໂມງ)</option>
                        <option value="2880">ຫຼັງຈາກ 2 ມື້ (48 ຊົ່ວໂມງ)</option>
                        <option value="4320">ຫຼັງຈາກ 3 ມື້ (72 ຊົ່ວໂມງ)</option>
                        <option value="5760">ຫຼັງຈາກ 4 ມື້ (96 ຊົ່ວໂມງ)</option>
                        <option value="custom">ກຳນົດເວລາເອງ... (Custom)</option>
                      </select>
                    </div>
                    {!['0', '5', '15', '30', '60', '120', '1440', '2880', '4320', '5760'].includes(notifyDelay) && (
                      <div className="flex items-center gap-2 mt-2">
                        <input
                          type="number"
                          min="0"
                          value={notifyDelay}
                          onChange={(e) => setNotifyDelay(e.target.value)}
                          placeholder="ລະບຸຈຳນວນນາທີ..."
                          className={inputCls}
                        />
                        <span className="text-xs text-slate-500 font-bold whitespace-nowrap">ນາທີ</span>
                      </div>
                    )}
                    <p className="text-[11px] text-slate-400 mt-2">
                      ນັບເວລາຫຼັງຈາກປ່ຽນສະຖານະອໍເດີເປັນ &quot;ສົ່ງບິນແລ້ວ&quot;
                    </p>
                  </div>
                </div>
              </SettingSection>

              {/* Card 2: WhatsApp Message Templates & Live Preview */}
              <SettingSection
                label="ແມ່ແບບຂໍ້ຄວາມ WhatsApp ແຕ່ລະຮອບ"
                subtitle="ປັບແຕ່ງຄຳເວົ້າອັດຕະໂນມັດສຳລັບປຸ່ມ 🔔 ແຈ້ງລູກຄ້າມາຮັບເຄື່ອງ"
                color="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                icon={<MessageSquare className="w-5 h-5" />}
                onSave={handleSaveNotifications}
                saving={savingSection === 'notifications'}
                saveLabel="ບັນທຶກຂໍ້ຄວາມແຈ້ງເຕືອນ"
              >
                {/* Round Selector Pills */}
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                  {Array.from({ length: maxNotifyRounds }).map((_, idx) => {
                    const roundNum = idx + 1;
                    const isCurrent = activeRoundTab === roundNum;
                    return (
                      <button
                        key={roundNum}
                        type="button"
                        onClick={() => setActiveRoundTab(roundNum)}
                        className={`flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer border ${
                          isCurrent
                            ? 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-500/25'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-amber-300'
                        }`}
                      >
                        <Bell className="w-3.5 h-3.5" />
                        <span>ແຈ້ງຄັ້ງທີ {roundNum}</span>
                        {roundNum === maxNotifyRounds && maxNotifyRounds > 1 && (
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded-md ${
                              isCurrent
                                ? 'bg-black/20 text-white'
                                : 'bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            ສຸດທ້າຍ
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Presets */}
                <div>
                  <label className={lbl}>
                    <Sparkles className="w-3.5 h-3.5 inline mr-1 text-amber-500" />
                    ເລືອກຂໍ້ຄວາມຕົວຢ່າງສຳລັບ ຄັ້ງທີ {activeRoundTab}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {roundPresets.map((item, idx) => {
                      const isSelected = currentTemplate === item.text;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setTemplateForActiveRound(item.text)}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-amber-50/90 dark:bg-amber-500/15 border-amber-400 dark:border-amber-500/50 ring-2 ring-amber-500/20'
                              : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/70 hover:border-amber-300'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-slate-800 dark:text-white">{item.title}</span>
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300">
                              {item.badge}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{item.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Textarea & Variable Chips */}
                <div>
                  <div className="flex items-center justify-between mb-2 flex-wrap gap-1">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      ເນື້ອຫາຂໍ້ຄວາມ (ຄັ້ງທີ {activeRoundTab})
                    </label>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-slate-400">{currentTemplate.length} ຕົວອັກສອນ</span>
                      {currentTemplate.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTemplateForActiveRound('')}
                          className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                        >
                          ລ້າງຂໍ້ຄວາມ
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setTemplateForActiveRound(DEFAULT_NOTIFY_TEMPLATES[activeRoundIdx] || '')}
                        className="text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:underline cursor-pointer"
                      >
                        ຄືນຄ່າເລີ່ມຕົ້ນ
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                    {[
                      { tag: '{customer_name}', label: 'ຊື່ລູກຄ້າ' },
                      { tag: '{shop_name}', label: 'ຊື່ຮ້ານຄ້າ' },
                      { tag: '{remaining_balance}', label: 'ຍອດຄ້າງຊຳລະ' },
                      { tag: '{order_items}', label: 'ລາຍການສິນຄ້າ' },
                      { tag: '{order_id}', label: 'ເລກອໍເດີ' },
                    ].map((t) => (
                      <button
                        key={t.tag}
                        type="button"
                        onClick={() => insertTagForActiveRound(t.tag)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-50 dark:hover:bg-amber-500/20 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95"
                      >
                        <span className="text-amber-500 font-black">+</span>
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>

                  <textarea
                    value={currentTemplate}
                    onChange={(e) => setTemplateForActiveRound(e.target.value)}
                    placeholder={`ສະບາຍດີ {customer_name}, ພິມຂໍ້ຄວາມແຈ້ງເຕືອນຄັ້ງທີ ${activeRoundTab} ທີ່ນີ້...`}
                    className={`${inputCls} min-h-[100px] resize-y py-3 leading-relaxed font-sans`}
                  />
                </div>

                {/* Live WhatsApp Preview */}
                <div>
                  <label className={lbl}>
                    <Send className="w-3.5 h-3.5 inline mr-1 text-emerald-500" />
                    ຕົວຢ່າງຂໍ້ຄວາມທີ່ລູກຄ້າຈະໄດ້ຮັບທາງ WhatsApp
                  </label>
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-[#efeae2] dark:bg-[#0b141a]">
                    <div className="bg-[#075e54] dark:bg-[#202c33] text-white px-4 py-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-emerald-700 flex items-center justify-center text-xs">
                          📱
                        </div>
                        <div>
                          <p className="text-xs font-bold leading-tight">{shopName || 'ຮ້ານ ນໍ້າຝົນ'}</p>
                          <p className="text-[10px] text-emerald-200/80">WhatsApp — ແຈ້ງເຕືອນຄັ້ງທີ {activeRoundTab}</p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15">
                        ຮອບທີ {activeRoundTab}/{maxNotifyRounds}
                      </span>
                    </div>
                    <div className="p-4 flex justify-end">
                      <div className="max-w-[90%] sm:max-w-[80%] rounded-2xl rounded-tr-xs bg-[#d9fdd3] dark:bg-[#005c4b] text-slate-900 dark:text-white p-3.5 shadow-xs text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                        <p>{previewMsg}</p>
                        <div className="flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-emerald-200 mt-1">
                          <span>16:40</span>
                          <CheckCheck className="w-3.5 h-3.5 text-sky-500 dark:text-sky-300" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </SettingSection>
            </div>
          );
        })()}
    </>
  );
}
