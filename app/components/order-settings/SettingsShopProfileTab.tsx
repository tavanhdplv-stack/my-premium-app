'use client';

import React from 'react';
import {
  Phone,
  XCircle,
  UploadCloud,
  ExternalLink,
  Copy,
  Check,
  QrCode as QrCodeIcon,
  Lock,
  Globe,
  CreditCard,
  Megaphone,
  Truck,
  Plus,
  Trash2,
} from 'lucide-react';
import { uploadImageDirect } from '@/app/lib/uploadImage';
import { formatPhoneWithZero } from '@/app/lib/phoneUtils';
import {
  TRANSPORT_CARRIERS,
  CARRIER_DEPOSIT_PRESETS,
  isCarrierEnabled,
  toggleCarrierEnabled,
  getEnabledTransportCarriers,
  getCarrierPaymentRule,
  setCarrierPaymentRule,
  type CarrierPaymentMode,
} from '@/app/lib/transportPhones';
import { LAO_BANK_PRESETS, type ShopBankAccount } from '@/app/lib/bankAccounts';
import { card, inputCls, lbl, SettingSection } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsShopProfileTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopPhone,
    transportPhones,
    setTransportPhones,
    shopSlug,
    setShopSlug,
    bcelAccountName,
    setBcelAccountName,
    bcelAccountNumber,
    setBcelAccountNumber,
    bcelQrImage,
    setBcelQrImage,
    bankAccounts,
    setBankAccounts,
    shopNotice,
    setShopNotice,
    copiedSlugLink,
    setCopiedSlugLink,
    savingSection,
    setSavingSection,
    allowStorefront,
    isPrimaryAdmin,
    showToast,
    handleSaveTransportPhones,
    handleSaveShopInfo,
    navigateSettingsTab,
    storefrontUrl,
  } = ctx;

  return (
    <>
      {activeTab === 'transport_phones' && (
        <div className="space-y-5">
          <SettingSection
            label="ຕັ້ງຄ່າບໍລິສັດຂົນສົ່ງ & ເງື່ອນໄຂການໂອນ"
            subtitle="ເປີດ/ປິດຂົນສົ່ງ, ຕັ້ງເບີຜູ້ຝາກ ແລະ ກຳນົດເງື່ອນໄຂມັດຈຳ ຫຼື ໂອນເຕັມແຍກຕາມແຕ່ລະຂົນສົ່ງ"
            color="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
            icon={<Truck className="w-5 h-5" />}
            onSave={handleSaveTransportPhones}
            saving={savingSection === 'transport_phones'}
            saveLabel="ບັນທຶກການຕັ້ງຄ່າຂົນສົ່ງ"
          >
            <div className="rounded-2xl p-3.5 bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-500/20 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-extrabold">💡 ເລືອກເປີດບໍລິສັດຂົນສົ່ງທີ່ຮ້ານໃຫ້ບໍລິການ:</p>
                <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10.5px] font-extrabold shrink-0">
                  ເປີດຢູ່ {getEnabledTransportCarriers(transportPhones).length}/{TRANSPORT_CARRIERS.length}
                </span>
              </div>
              <p>
                • ຂົນສົ່ງທີ່ <b>ເປີດໃຊ້ງານ</b> ຈະສະແດງໃຫ້ລູກຄ້າເລືອກໃນໜ້າຕື່ມທີ່ຢູ່ (/shipping) ແລະ ໜ້າສ້າງ/ປຣິ້ນບິນອັດຕະໂນມັດ
              </p>
              <p className="text-indigo-700/80 dark:text-indigo-300/80">
                • ຖ້າປະເບີຜູ້ຝາກວ່າງໄວ້ ລະບົບຈະໃຊ້ເບີໂທຫຼັກຂອງຮ້ານ (<b>{shopPhone || (isPrimaryAdmin ? '020 5579 6816' : 'ຍັງບໍ່ໄດ້ຕັ້ງເບີໂທ')}</b>) ແທນ
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {TRANSPORT_CARRIERS.map((carrier) => {
                const enabled = isCarrierEnabled(transportPhones, carrier.key);
                const phoneVal = transportPhones[carrier.key] || '';
                const paymentRule = getCarrierPaymentRule(transportPhones, carrier.key);
                const previewSender = formatPhoneWithZero(
                  phoneVal.trim() || shopPhone || (isPrimaryAdmin ? '020 5579 6816' : '')
                ) || '-';

                return (
                  <div
                    key={carrier.key}
                    className={`p-4 rounded-2xl border transition-all space-y-3 ${
                      enabled
                        ? carrier.accent.card
                        : 'bg-slate-50/70 dark:bg-slate-900/40 border-slate-200/80 dark:border-slate-800 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl overflow-hidden bg-white border ${carrier.accent.logoBorder} shadow-xs shrink-0 flex items-center justify-center p-0.5`}
                        >
                          <img
                            src={carrier.logo}
                            alt={carrier.subtitle}
                            className={`w-full h-full ${
                              carrier.logoFit === 'cover' ? 'object-cover rounded-lg' : 'object-contain'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className={`text-sm font-extrabold truncate ${enabled ? carrier.accent.title : 'text-slate-600 dark:text-slate-300'}`}>
                            {carrier.title}
                          </p>
                          <p className={`text-[11px] font-semibold truncate ${enabled ? carrier.accent.sub : 'text-slate-400'}`}>
                            {carrier.subtitle}
                          </p>
                        </div>
                      </div>

                      {/* Enable / Disable Toggle Switch */}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={`ເປີດ/ປິດ ${carrier.title}`}
                        onClick={() => {
                          const { next, blockedLast } = toggleCarrierEnabled(transportPhones, carrier.key);
                          if (blockedLast) {
                            showToast('error', 'ຕ້ອງເປີດໄວ້ຢ່າງໜ້ອຍ 1 ບໍລິສັດຂົນສົ່ງ');
                            return;
                          }
                          setTransportPhones(next);
                        }}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-sm transition-transform ${
                            enabled ? 'translate-x-5.5' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {enabled ? (
                      <>
                        <div>
                          <label className={lbl}>ເບີໂທທີ່ລົງທະບຽນກັບ{carrier.name}</label>
                          <div className="relative">
                            <Phone className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${carrier.accent.icon}`} />
                            <input
                              type="tel"
                              value={phoneVal}
                              onChange={(e) =>
                                setTransportPhones((prev) => ({ ...prev, [carrier.key]: e.target.value }))
                              }
                              placeholder={shopPhone ? `ວ່າງໄວ້ = ໃຊ້ ${shopPhone}` : '020 xxxx xxxx'}
                              className={`${inputCls} pl-10 bg-white dark:bg-slate-900`}
                            />
                          </div>
                        </div>

                        {/* Per-Carrier Payment Rule (COD / Deposit / Full Transfer Only) */}
                        <div className="space-y-2 pt-1 border-t border-slate-200/60 dark:border-white/10">
                          <label className={lbl}>ເງື່ອນໄຂການຊຳລະເງິນ</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { mode: 'cod' as CarrierPaymentMode, label: 'ປາຍທາງໄດ້', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                                { mode: 'deposit' as CarrierPaymentMode, label: 'ບັງຄັບມັດຈຳ', activeCls: 'bg-amber-500 text-white border-amber-500' },
                                { mode: 'full' as CarrierPaymentMode, label: 'ໂອນເຕັມເທົ່ານັ້ນ', activeCls: 'bg-rose-600 text-white border-rose-600' },
                              ] as const
                            ).map((opt) => {
                              const active = paymentRule.mode === opt.mode;
                              return (
                                <button
                                  key={opt.mode}
                                  type="button"
                                  onClick={() =>
                                    setTransportPhones((prev) =>
                                      setCarrierPaymentRule(prev, carrier.key, {
                                        mode: opt.mode,
                                        depositAmount:
                                          opt.mode === 'deposit'
                                            ? paymentRule.depositAmount || 20000
                                            : undefined,
                                      })
                                    )
                                  }
                                  className={`py-1.5 px-1.5 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer active:scale-95 text-center leading-tight ${
                                    active
                                      ? `${opt.activeCls} shadow-2xs`
                                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>

                          {paymentRule.mode === 'deposit' && (
                            <div className="space-y-1.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-500/25 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                                  ຍອດມັດຈຳ (₭)
                                </span>
                                <div className="flex items-center gap-1">
                                  {CARRIER_DEPOSIT_PRESETS.map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        setTransportPhones((prev) =>
                                          setCarrierPaymentRule(prev, carrier.key, {
                                            mode: 'deposit',
                                            depositAmount: preset,
                                          })
                                        )
                                      }
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border transition-all cursor-pointer ${
                                        (paymentRule.depositAmount || 0) === preset
                                          ? 'bg-amber-500 text-white border-amber-500'
                                          : 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700'
                                      }`}
                                    >
                                      {(preset / 1000).toLocaleString()}k
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <div className="relative">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  value={
                                    paymentRule.depositAmount
                                      ? paymentRule.depositAmount.toLocaleString()
                                      : ''
                                  }
                                  onChange={(e) => {
                                    const raw = Number(e.target.value.replace(/[^\d]/g, '').slice(0, 8)) || 0;
                                    setTransportPhones((prev) =>
                                      setCarrierPaymentRule(prev, carrier.key, {
                                        mode: 'deposit',
                                        depositAmount: raw,
                                      })
                                    );
                                  }}
                                  placeholder="ເຊັ່ນ 20,000"
                                  className="w-full pl-3 pr-8 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-600/40 text-xs font-mono font-extrabold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-amber-400/30"
                                />
                                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-extrabold text-amber-600 pointer-events-none">
                                  ₭
                                </span>
                              </div>
                            </div>
                          )}

                          {paymentRule.mode === 'full' && (
                            <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50/85 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-500/25 rounded-xl px-2.5 py-1.5">
                              ບໍ່ມີປາຍທາງ (COD) — ລູກຄ້າຕ້ອງໂອນເຕັມຍອດກ່ອນສົ່ງ
                            </p>
                          )}
                        </div>

                        <div className="px-3 py-2 rounded-xl bg-white/90 dark:bg-slate-900/70 border border-slate-200/60 dark:border-white/10 text-[11px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2">
                          <span className="text-slate-400 font-sans font-semibold">ຕົວຢ່າງໃນບິນ:</span>
                          <span className={`font-bold truncate ${carrier.accent.preview}`}>
                            ຜູ້ຝາກ: {previewSender}
                          </span>
                        </div>
                      </>
                    ) : (
                      <p className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        ປິດການສະແດງຜົນຢູ່ — ກົດເປີດສະວິດດ້ານເທິງເພື່ອໃຫ້ລູກຄ້າເລືອກຂົນສົ່ງນີ້ໄດ້
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </SettingSection>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════════
          CATEGORY 1: ບັນຊີຮັບເງິນ QR & ໜ້າຮ້ານ (Payment QR & Online Storefront)
         ══════════════════════════════════════════════════════════════════════ */}
      {activeTab === 'shop' && (
        <div className="space-y-5">
          {/* Card 1: Shop Payment QR Codes & Multiple Bank Accounts */}
          <SettingSection
            label="QR Code ຮັບເງິນ & ບັນຊີທະນາຄານ"
            subtitle="ເພີ່ມໄດ້ຫຼາຍທະນາຄານ (ເຊັ່ນ BCEL One, JDB, LDB) — ລູກຄ້າສາມາດກົດເລືອກທະນາຄານທີ່ສະດວກໂອນໄດ້ໃນໜ້າຕື່ມທີ່ຢູ່"
            color="bg-sky-500/10 text-sky-600 dark:text-sky-400"
            icon={<CreditCard className="w-5 h-5" />}
            onSave={handleSaveShopInfo}
            saving={savingSection === 'shop'}
            saveLabel="ບັນທຶກ QR Code & ບັນຊີຮ້ານ"
          >
            {(() => {
              const editableBanks: ShopBankAccount[] =
                bankAccounts.length > 0
                  ? bankAccounts
                  : [
                      {
                        id: 'bank-1',
                        bankName: 'BCEL One',
                        accountName: bcelAccountName,
                        accountNumber: bcelAccountNumber,
                        qrImage: bcelQrImage,
                      },
                    ];

              const updateBankAt = (idx: number, patch: Partial<ShopBankAccount>) => {
                const next = editableBanks.map((b, i) => (i === idx ? { ...b, ...patch } : b));
                setBankAccounts(next);
                if (idx === 0) {
                  if (patch.accountName !== undefined) setBcelAccountName(patch.accountName);
                  if (patch.accountNumber !== undefined) setBcelAccountNumber(patch.accountNumber);
                  if (patch.qrImage !== undefined) setBcelQrImage(patch.qrImage);
                }
              };

              const removeBankAt = (idx: number) => {
                const next = editableBanks.filter((_, i) => i !== idx);
                setBankAccounts(next);
                const first = next[0];
                setBcelAccountName(first?.accountName || '');
                setBcelAccountNumber(first?.accountNumber || '');
                setBcelQrImage(first?.qrImage || '');
              };

              const addBank = () => {
                if (editableBanks.length >= 4) {
                  showToast('error', 'ເພີ່ມໄດ້ສູງສຸດ 4 ບັນຊີທະນາຄານ');
                  return;
                }
                const usedNames = new Set(editableBanks.map((b) => b.bankName.toLowerCase()));
                const nextPreset =
                  LAO_BANK_PRESETS.find((name) => !usedNames.has(name.toLowerCase())) ||
                  `ທະນາຄານ ${editableBanks.length + 1}`;
                setBankAccounts([
                  ...editableBanks,
                  {
                    id: `bank-${Date.now()}`,
                    bankName: nextPreset,
                    accountName: editableBanks[0]?.accountName || '',
                    accountNumber: '',
                    qrImage: '',
                  },
                ]);
              };

              return (
                <div className="space-y-4">
                  {editableBanks.map((bank, idx) => (
                    <div
                      key={bank.id}
                      className="p-4 rounded-2xl bg-gradient-to-br from-sky-50/65 via-white to-emerald-50/40 dark:from-sky-950/20 dark:via-slate-900 dark:to-emerald-950/15 border border-sky-200/75 dark:border-sky-500/25 space-y-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-sky-800 dark:text-sky-300">
                          <span className="w-5 h-5 rounded-full bg-sky-600 text-white text-[10px] font-black flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span>{bank.bankName || `ທະນາຄານ ${idx + 1}`}</span>
                        </span>
                        {editableBanks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeBankAt(idx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>ລຶບ</span>
                          </button>
                        )}
                      </div>

                      {/* Bank Name + Quick Lao Bank Chips */}
                      <div className="space-y-1.5">
                        <label className={lbl}>ຊື່ທະນາຄານ</label>
                        <input
                          type="text"
                          value={bank.bankName}
                          onChange={(e) => updateBankAt(idx, { bankName: e.target.value })}
                          placeholder="ເຊັ່ນ BCEL One, JDB, LDB..."
                          className={`${inputCls} bg-white dark:bg-slate-900`}
                        />
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {LAO_BANK_PRESETS.map((preset) => (
                            <button
                              key={`${bank.id}-${preset}`}
                              type="button"
                              onClick={() => updateBankAt(idx, { bankName: preset })}
                              className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer ${
                                bank.bankName.trim().toLowerCase() === preset.toLowerCase()
                                  ? 'bg-sky-600 text-white shadow-2xs'
                                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-sky-400'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* QR Upload & Preview */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                        <div className="relative w-28 h-28 sm:w-32 sm:h-32 mx-auto sm:mx-0 rounded-2xl overflow-hidden border-2 border-white dark:border-slate-700 bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                          {bank.qrImage ? (
                            <>
                              <img src={bank.qrImage} alt={`${bank.bankName} QR`} className="w-full h-full object-contain" />
                              <button
                                type="button"
                                onClick={() => updateBankAt(idx, { qrImage: '' })}
                                className="absolute top-1 right-1 bg-black/65 hover:bg-black text-white rounded-full p-1 transition-colors cursor-pointer"
                                title="ລຶບຮູບ QR Code"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <div className="flex flex-col items-center justify-center gap-1 text-slate-300 dark:text-slate-600">
                              <QrCodeIcon className="w-10 h-10" />
                              <span className="text-[10px] font-bold text-slate-400">ຍັງບໍ່ມີ QR</span>
                            </div>
                          )}
                        </div>

                        <div className="flex-1 space-y-2.5">
                          <div>
                            <input
                              type="file"
                              accept="image/*"
                              id={`bankQrUpload-${bank.id}`}
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (!file) return;
                                setSavingSection('shop');
                                try {
                                  const url = await uploadImageDirect(file);
                                  updateBankAt(idx, { qrImage: url });
                                  showToast('success', `ອັບໂຫຼດ QR ${bank.bankName} ສຳເລັດ! ຢ່າລືມກົດບັນທຶກ`);
                                } catch {
                                  showToast('error', 'ອັບໂຫຼດຮູບ QR Code ບໍ່ສຳເລັດ');
                                } finally {
                                  setSavingSection(null);
                                }
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => document.getElementById(`bankQrUpload-${bank.id}`)?.click()}
                              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:brightness-105 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm shadow-sky-600/20 transition-all cursor-pointer active:scale-95"
                            >
                              <UploadCloud className="w-4 h-4" />
                              <span>{bank.qrImage ? 'ປ່ຽນຮູບ QR' : 'ອັບໂຫຼດຮູບ QR'}</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className={lbl}>ຊື່ບັນຊີ</label>
                              <input
                                type="text"
                                value={bank.accountName}
                                onChange={(e) => updateBankAt(idx, { accountName: e.target.value })}
                                placeholder="ຊື່ເຈົ້າຂອງບັນຊີ..."
                                className={`${inputCls} bg-white dark:bg-slate-900`}
                              />
                            </div>
                            <div>
                              <label className={lbl}>ເລກບັນຊີ</label>
                              <input
                                type="text"
                                value={bank.accountNumber}
                                onChange={(e) => updateBankAt(idx, { accountNumber: e.target.value })}
                                placeholder="010-xx-xx-xxxxxxxx"
                                className={`${inputCls} font-mono bg-white dark:bg-slate-900`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}

                  {editableBanks.length < 4 && (
                    <button
                      type="button"
                      onClick={addBank}
                      className="w-full py-2.5 px-4 rounded-2xl border-2 border-dashed border-sky-300/90 dark:border-sky-500/40 bg-sky-50/40 hover:bg-sky-50 dark:bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.99]"
                    >
                      <Plus className="w-4 h-4" />
                      <span>ເພີ່ມບັນຊີທະນາຄານ (ເຊັ່ນ JDB, LDB)</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </SettingSection>

          {/* Card 3: Online Storefront (Only shown if allowStorefront is enabled) */}
          {allowStorefront ? (
            <>
              <SettingSection
                label="ໜ້າຮ້ານອອນລາຍ & ປະກາດຮ້ານ"
                subtitle="ລິ້ງໜ້າຮ້ານສຳລັບລູກຄ້າສັ່ງຊື້ເອງ ແລະ ຂໍ້ຄວາມຕ້ອນຮັບ"
                color="bg-teal-500/10 text-teal-600 dark:text-teal-400"
                icon={<Globe className="w-5 h-5" />}
                onSave={handleSaveShopInfo}
                saving={savingSection === 'shop'}
                saveLabel="ບັນທຶກໜ້າຮ້ານອອນລາຍ"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div>
                    <label className={lbl}>ລະຫັດຮ້ານຄ້າ (Shop Slug)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-600 dark:text-teal-400 font-mono font-bold text-sm">
                        @
                      </span>
                      <input
                        type="text"
                        value={shopSlug}
                        onChange={(e) => setShopSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))}
                        placeholder="namfon"
                        className={`${inputCls} pl-8 font-mono font-bold text-teal-600 dark:text-teal-400`}
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      ໃຊ້ພາສາອັງກິດ ຫຼື ຕົວເລກ ເພື່ອແຍກລິ້ງໜ້າຮ້ານຂອງທ່ານໂດຍສະເພາະ
                    </p>
                  </div>

                  {/* Customer URL Box */}
                  <div className="bg-teal-50/70 dark:bg-teal-500/10 rounded-2xl p-3.5 border border-teal-200/70 dark:border-teal-500/20">
                    <span className="text-[11px] font-bold text-teal-800 dark:text-teal-300 block">
                      🔗 ລິ້ງໜ້າຮ້ານສຳລັບສົ່ງໃຫ້ລູກຄ້າ:
                    </span>
                    <code className="text-xs font-mono font-bold text-teal-700 dark:text-teal-200 truncate block mt-1">
                      {storefrontUrl}
                    </code>
                    <div className="flex items-center gap-2 mt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(storefrontUrl);
                          setCopiedSlugLink(true);
                          setTimeout(() => setCopiedSlugLink(false), 2000);
                        }}
                        className="flex-1 py-1.5 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copiedSlugLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedSlugLink ? 'ຄັດລອກແລ້ວ' : 'ຄັດລອກລິ້ງ'}</span>
                      </button>
                      <a
                        href={storefrontUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-xl bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 border border-teal-200 dark:border-teal-500/30 hover:bg-teal-50 text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <span>ເປີດເບິ່ງ</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={lbl}>
                    <Megaphone className="w-3.5 h-3.5 inline mr-1.5 text-teal-500" />
                    ຂໍ້ຄວາມແຈ້ງເຕືອນເທິງສຸດຂອງໜ້າຮ້ານ (Storefront Announcement)
                  </label>
                  <input
                    type="text"
                    value={shopNotice}
                    onChange={(e) => setShopNotice(e.target.value)}
                    placeholder="🎉 ຍິນດີຕ້ອນຮັບ! ສິນຄ້າພ້ອມສົ່ງ ແລະ ພຣີອໍເດີ ຈັດສົ່ງໄວທົ່ວປະເທດ"
                    className={inputCls}
                  />
                </div>
              </SettingSection>
            </>
          ) : (
            <div className={`${card} border-dashed flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    🚫 ບັນຊີຮ້ານຄ້ານີ້ບໍ່ໄດ້ເປີດໃຊ້ງານ &quot;ໜ້າຮ້ານອອນລາຍ&quot;
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    ຮ້ານຄ້ານີ້ຖືກຕັ້ງຄ່າໃຫ້ໃຊ້ງານສະເພາະລະບົບບັນທຶກ ແລະ ຈັດການອໍເດີ (PreOrder App) ເທົ່ານັ້ນ ຫາກຕ້ອງການເປີດໃຊ້ງານໜ້າຮ້ານອອນລາຍ ກະລຸນາຕິດຕໍ່ຜູ້ດູແລລະບົບຫຼັກ (Admin)
                  </p>
                </div>
              </div>
              {isPrimaryAdmin && (
                <button
                  type="button"
                  onClick={() => navigateSettingsTab('shops')}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                >
                  ໄປທີ່ຈັດການສິດຮ້ານຄ້າ →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
