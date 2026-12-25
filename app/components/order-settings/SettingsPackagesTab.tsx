'use client';

import React, { useEffect, useState } from 'react';
import {
  Crown,
  Sparkles,
  Check,
  ShieldCheck,
  CalendarClock,
  RefreshCw,
  FileText,
  ExternalLink,
  Pencil,
  Plus,
  Trash2,
  Save,
  Loader2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Copy,
  Eye,
  EyeOff,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { fetchShopMonthlyOrderStats, getShopQuotaConfig } from '@/app/lib/authUtils';
import {
  type ShopPackagePlan,
  DEFAULT_SHOP_PACKAGES,
  SYSTEM_PACKAGES_NOTE_TITLE,
  SYSTEM_RENTAL_RULES,
  sanitizeShopPackages,
  getCachedShopPackages,
  saveCachedShopPackages,
  computeAvgPricePerOrderLak,
  computeOrderQuotaProgress,
} from '@/app/lib/monthlyPlanUtils';
import { getWhatsAppUrl } from '@/app/lib/phoneUtils';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import { inputCls, lbl } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

const ADMIN_WHATSAPP_PHONE = '2055796816';
const QUICK_EMOJIS = ['🌱', '📦', '🚀', '⭐', '💎', '👑', '🔥'] as const;
const QUICK_QUOTAS = [50, 100, 200, 300, 500, 1000, 0] as const;

export function SettingsPackagesTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    shopSlug,
    shopName,
    isPrimaryAdmin,
    showToast,
  } = ctx;

  const [plans, setPlans] = useState<ShopPackagePlan[]>(() => getCachedShopPackages());
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [monthOrders, setMonthOrders] = useState(0);
  const [currentLimit, setCurrentLimit] = useState(0);
  const [currentPrice, setCurrentPrice] = useState(0);

  // Primary Admin live editor state
  const [editMode, setEditMode] = useState(false);
  const [draftPlans, setDraftPlans] = useState<ShopPackagePlan[]>([]);
  const [savingPlans, setSavingPlans] = useState(false);

  useEffect(() => {
    if (activeTab !== 'packages') return;
    let active = true;
    const effectiveSlug = shopSlug || 'namfon';

    Promise.all([
      supabase
        .from('notes')
        .select('content')
        .eq('title', SYSTEM_PACKAGES_NOTE_TITLE)
        .maybeSingle(),
      !isPrimaryAdmin ? fetchShopMonthlyOrderStats(effectiveSlug) : Promise.resolve(null),
      !isPrimaryAdmin ? getShopQuotaConfig(effectiveSlug) : Promise.resolve(null),
    ])
      .then(([noteRes, statsRes, quotaRes]) => {
        if (!active) return;
        if (noteRes?.data?.content) {
          try {
            const parsed = JSON.parse(noteRes.data.content);
            const loaded = sanitizeShopPackages(Array.isArray(parsed) ? parsed : parsed?.plans);
            setPlans(loaded);
            saveCachedShopPackages(loaded);
          } catch {}
        }
        if (statsRes && statsRes.ok) {
          setMonthOrders(statsRes.monthOrders || 0);
        }
        if (quotaRes) {
          setCurrentLimit(Math.max(0, Number(quotaRes.monthlyOrderLimit || 0)));
          setCurrentPrice(Math.max(0, Number(quotaRes.monthlyPriceLak || 0)));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingPlans(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, shopSlug, isPrimaryAdmin]);

  if (activeTab !== 'packages') return null;

  const quota = computeOrderQuotaProgress(monthOrders, currentLimit);
  const shopLabel = (shopName || '').trim() || `@${shopSlug || 'shop'}`;
  const visiblePlans = isPrimaryAdmin ? plans : plans.filter((p) => !p.hidden);

  const buildPlanWhatsAppUrl = (plan: ShopPackagePlan) => {
    const quotaText = plan.orders > 0 ? `${plan.orders.toLocaleString()} ອໍເດີ/ເດືອນ` : 'ບໍ່ຈຳກັດອໍເດີ/ເດືອນ';
    const avgPerOrder = computeAvgPricePerOrderLak(plan.priceLak, plan.orders);
    const priceText =
      plan.priceLak > 0
        ? `${plan.priceLak.toLocaleString()} ₭/ເດືອນ${avgPerOrder ? ` (ສະເລ່ຍ ${avgPerOrder.toLocaleString()} ₭/ອໍເດີ)` : ''}`
        : 'ຕິດຕໍ່ສອບຖາມລາຄາ';
    const currentText = !quota.isUnlimited
      ? `${quota.limit.toLocaleString()} ອໍເດີ/ເດືອນ (ໃຊ້ແລ້ວ ${monthOrders})`
      : `ໃຊ້ແລ້ວ ${monthOrders} ອໍເດີ/ເດືອນ`;
    const msg = [
      `ສະບາຍດີ Admin 👑`,
      `ຮ້ານ: ${shopLabel} (@${shopSlug || 'namfon'})`,
      `ຕ້ອງການສະໝັກ / ອັບເກຣດແພັກເກດ: ${plan.title}`,
      `ໂຄຕ້າ: ${quotaText} (${priceText})`,
      `ສະຖານະປັດຈຸບັນ: ${currentText}`,
    ].join('\n');
    return getWhatsAppUrl(ADMIN_WHATSAPP_PHONE, msg);
  };

  const customInquiryUrl = getWhatsAppUrl(
    ADMIN_WHATSAPP_PHONE,
    [
      `ສະບາຍດີ Admin 👑`,
      `ຮ້ານ: ${shopLabel} (@${shopSlug || 'namfon'})`,
      `ຕ້ອງການສອບຖາມແພັກເກດພິເສດ ຫຼື ຕໍ່ອາຍຸຮອບບິນໃໝ່`,
    ].join('\n')
  );

  const openAdminEditor = () => {
    setDraftPlans(plans.map((p) => ({ ...p, features: [...p.features] })));
    setEditMode(true);
  };

  const updateDraftAt = (idx: number, patch: Partial<ShopPackagePlan>) => {
    setDraftPlans((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  };

  const moveDraft = (idx: number, dir: -1 | 1) => {
    setDraftPlans((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const duplicateDraftAt = (idx: number) => {
    if (draftPlans.length >= 12) {
      showToast('error', 'ເພີ່ມໄດ້ສູງສຸດ 12 ແພັກເກດ');
      return;
    }
    setDraftPlans((prev) => {
      const src = prev[idx];
      if (!src) return prev;
      const clone: ShopPackagePlan = {
        ...src,
        id: `plan-${Date.now()}`,
        title: `${src.title} (ສຳເນົາ)`,
        popular: false,
        features: [...src.features],
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
  };

  const removeDraftAt = (idx: number) => {
    setDraftPlans((prev) => {
      if (prev.length <= 1) {
        showToast('error', 'ຕ້ອງມີຢ່າງໜ້ອຍ 1 ແພັກເກດ');
        return prev;
      }
      return prev.filter((_, i) => i !== idx);
    });
  };

  const addDraftPlan = () => {
    if (draftPlans.length >= 12) {
      showToast('error', 'ເພີ່ມໄດ້ສູງສຸດ 12 ແພັກເກດ');
      return;
    }
    setDraftPlans((prev) => [
      ...prev,
      {
        id: `plan-${Date.now()}`,
        emoji: '👑',
        title: `ແພັກເກດໃໝ່ ${prev.length + 1}`,
        subtitle: 'ເໝາະສຳລັບຮ້ານພຣີອໍເດີ',
        orders: 50,
        priceLak: 50000,
        badge: '',
        popular: false,
        features: [
          'ນັບໂຄຕ້າຕາມເລກບິນ (ບໍ່ຈຳກັດຈຳນວນສິນຄ້າໃນບິນ)',
          'ຄົບທຸກຟີເຈີຈັດການອໍເດີ + Contact Link + /shipping',
        ],
      },
    ]);
  };

  const handleSaveAdminPlans = async () => {
    setSavingPlans(true);
    try {
      const sanitized = sanitizeShopPackages(draftPlans);
      const payload = JSON.stringify({
        plans: sanitized,
        updatedAt: new Date().toISOString(),
      });
      const { data: existing } = await supabase
        .from('notes')
        .select('id')
        .eq('title', SYSTEM_PACKAGES_NOTE_TITLE)
        .maybeSingle();

      if (existing?.id) {
        const { error } = await supabase
          .from('notes')
          .update({ content: payload })
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('notes').insert([
          {
            title: SYSTEM_PACKAGES_NOTE_TITLE,
            content: payload,
            shop_id: 'namfon',
          },
        ]);
        if (error) throw error;
      }

      setPlans(sanitized);
      saveCachedShopPackages(sanitized);
      setEditMode(false);
      showToast('success', 'ບັນທຶກລາຍການແພັກເກດສຳເລັດແລ້ວ! ✅');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ກະລຸນາລອງໃໝ່';
      showToast('error', `ບັນທຶກແພັກເກດບໍ່ສຳເລັດ: ${msg}`);
    } finally {
      setSavingPlans(false);
    }
  };

  const ruleIcons = [FileText, CalendarClock, RefreshCw] as const;

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-6">
      {/* ── Top Hero Card ── */}
      <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-emerald-600 via-teal-600 to-cyan-700 text-white p-5 sm:p-6 shadow-lg shadow-emerald-600/15">
        <div className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -left-10 w-40 h-40 rounded-full bg-teal-300/20 blur-2xl" />

        <div className="relative flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-white/18 backdrop-blur-md border border-white/25 flex items-center justify-center shadow-sm shrink-0">
              <Crown className="w-6 h-6 text-amber-200" />
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5">
                <h2 className="text-lg sm:text-xl font-black tracking-tight truncate">
                  ແພັກເກດລະບົບພຣີອໍເດີ
                </h2>
                <Sparkles className="w-4 h-4 text-amber-200 shrink-0" />
              </div>
              <p className="text-xs text-emerald-50/90 font-medium mt-0.5 leading-snug">
                ເລີ່ມຕົ້ນພຽງ 50 ອໍເດີ/ເດືອນ · ນັບໂຄຕ້າຕາມເລກບິນ (ບໍ່ນັບຈຳນວນສິນຄ້າໃນບິນ)
              </p>
            </div>
          </div>

          {isPrimaryAdmin && (
            <button
              type="button"
              onClick={() => (editMode ? setEditMode(false) : openAdminEditor())}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer active:scale-95 ${
                editMode
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'bg-white/18 hover:bg-white/28 text-white border border-white/25'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{editMode ? 'ເບິ່ງໜ້າຕົວຈິງ' : 'ຕັ້ງຄ່າແພັກເກດ'}</span>
            </button>
          )}
        </div>

        {/* Current Plan Strip for Tenant Shops */}
        {!isPrimaryAdmin && (
          <div className="relative mt-4 pt-3.5 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-white/18 border border-white/20 font-extrabold">
                {shopLabel}
              </span>
              <span className="text-emerald-50/90 font-semibold">
                {!quota.isUnlimited
                  ? `ໂຄຕ້າປັດຈຸບັນ: ${monthOrders}/${quota.limit.toLocaleString()} ອໍເດີ`
                  : `ໃຊ້ແລ້ວເດືອນນີ້: ${monthOrders} ອໍເດີ`}
              </span>
            </div>
            {currentPrice > 0 && (
              <span className="font-mono font-black text-amber-200">
                {currentPrice.toLocaleString()} ₭/ເດືອນ
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Primary Admin Flexible Package Editor Mode ── */}
      {isPrimaryAdmin && editMode ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-600/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>
              <strong>ໂໝດແກ້ໄຂແພັກເກດ (Admin):</strong> ປັບລາຄາ, ໂຄຕ້າ, ເພີ່ມ/ສຳເນົາ/ເຊື່ອງ ໄດ້ອິດສະຫຼະ — ບັນທຶກແລ້ວທຸກຮ້ານເຫັນທັນທີ
            </span>
            <button
              type="button"
              onClick={() => setDraftPlans(DEFAULT_SHOP_PACKAGES.map((p) => ({ ...p, features: [...p.features] })))}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[11px] font-bold text-amber-800 dark:text-amber-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>ຄ່າເລີ່ມຕົ້ນ</span>
            </button>
          </div>

          {draftPlans.map((plan, idx) => {
            const draftAvg = computeAvgPricePerOrderLak(plan.priceLak, plan.orders);
            return (
              <div
                key={plan.id}
                className={`rounded-2xl bg-white dark:bg-slate-900 border p-4 space-y-3 shadow-xs transition-opacity ${
                  plan.hidden
                    ? 'border-slate-200 dark:border-slate-800 opacity-65'
                    : 'border-slate-200/85 dark:border-slate-700/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-teal-600 text-white text-xs font-black flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {plan.emoji} {plan.title || `ແພັກເກດ ${idx + 1}`}
                    </span>
                    {plan.hidden && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-bold shrink-0">
                        ເຊື່ອງໄວ້
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateDraftAt(idx, { hidden: !plan.hidden })}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                        plan.hidden
                          ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                      title={plan.hidden ? 'ສະແດງແພັກເກດນີ້' : 'ເຊື່ອງແພັກເກດນີ້ຊົ່ວຄາວ'}
                    >
                      {plan.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => duplicateDraftAt(idx)}
                      className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center cursor-pointer"
                      title="ສຳເນົາແພັກເກດ"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveDraft(idx, -1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      title="ຍ້າຍຂຶ້ນ"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draftPlans.length - 1}
                      onClick={() => moveDraft(idx, 1)}
                      className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      title="ຍ້າຍລົງ"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDraftAt(idx)}
                      className="w-7 h-7 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer"
                      title="ລຶບແພັກເກດ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Icon Picker + Plan Title */}
                <div className="grid grid-cols-4 gap-2.5">
                  <div className="col-span-1">
                    <label className={lbl}>ໄອຄອນ</label>
                    <input
                      type="text"
                      value={plan.emoji}
                      onChange={(e) => updateDraftAt(idx, { emoji: e.target.value })}
                      className={`${inputCls} text-center`}
                    />
                  </div>
                  <div className="col-span-3">
                    <label className={lbl}>ຊື່ແພັກເກດ</label>
                    <input
                      type="text"
                      value={plan.title}
                      onChange={(e) => updateDraftAt(idx, { title: e.target.value })}
                      placeholder="ເຊັ່ນ Mini (ປະຢັດ), Standard..."
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* Quick Emoji Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => updateDraftAt(idx, { emoji: em })}
                      className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center border transition-all cursor-pointer ${
                        plan.emoji === em
                          ? 'bg-teal-50 dark:bg-teal-500/20 border-teal-500 scale-105'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>

                <div>
                  <label className={lbl}>ຄຳອະທິບາຍສັ້ນ</label>
                  <input
                    type="text"
                    value={plan.subtitle}
                    onChange={(e) => updateDraftAt(idx, { subtitle: e.target.value })}
                    placeholder="ເໝາະສຳລັບຮ້ານ..."
                    className={inputCls}
                  />
                </div>

                {/* Quota & Price + Live Average Preview */}
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className={lbl}>ໂຄຕ້າອໍເດີ/ເດືອນ (0 = ບໍ່ຈຳກັດ)</label>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={plan.orders}
                        onChange={(e) =>
                          updateDraftAt(idx, { orders: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className={`${inputCls} font-mono font-bold`}
                      />
                    </div>
                    <div>
                      <label className={lbl}>ລາຄາ/ເດືອນ (₭)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={plan.priceLak}
                        onChange={(e) =>
                          updateDraftAt(idx, { priceLak: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className={`${inputCls} font-mono font-bold text-teal-700 dark:text-teal-400`}
                      />
                    </div>
                  </div>

                  {/* Quick Quota Presets + Live Per-Order Average Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {QUICK_QUOTAS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => updateDraftAt(idx, { orders: q })}
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border transition-all cursor-pointer ${
                            plan.orders === q
                              ? 'bg-teal-600 text-white border-teal-600'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-teal-400'
                          }`}
                        >
                          {q === 0 ? 'ບໍ່ຈຳກັດ' : q}
                        </button>
                      ))}
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200/80 dark:border-emerald-500/30 text-[11px] font-mono font-extrabold text-emerald-700 dark:text-emerald-300">
                      {draftAvg
                        ? `ສະເລ່ຍ ${draftAvg.toLocaleString()} ₭/ອໍເດີ`
                        : plan.orders === 0
                          ? 'ບໍ່ຈຳກັດອໍເດີ'
                          : 'ສອບຖາມລາຄາ'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 items-end">
                  <div>
                    <label className={lbl}>ປ້າຍກຳກັບ (ເຊັ່ນ ຍອດນິຍົມ)</label>
                    <input
                      type="text"
                      value={plan.badge || ''}
                      onChange={(e) => updateDraftAt(idx, { badge: e.target.value })}
                      placeholder="ວ່າງໄວ້ໄດ້"
                      className={inputCls}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => updateDraftAt(idx, { popular: !plan.popular })}
                    className={`h-11 px-3 rounded-xl border text-xs font-extrabold transition-all cursor-pointer ${
                      plan.popular
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {plan.popular ? '⭐ ເນັ້ນແພັກເກດແນະນຳ' : '☆ ຕັ້ງເປັນແນະນຳ'}
                  </button>
                </div>

                <div>
                  <label className={lbl}>ສິດທິປະໂຫຍດ (ຂຶ້ນແຖວໃໝ່ຕໍ່ 1 ລາຍການ)</label>
                  <textarea
                    rows={3}
                    value={plan.features.join('\n')}
                    onChange={(e) =>
                      updateDraftAt(idx, {
                        features: e.target.value.split('\n'),
                      })
                    }
                    className="w-full rounded-xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700/80 px-3.5 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 leading-relaxed"
                  />
                </div>
              </div>
            );
          })}

          <button
            type="button"
            onClick={addDraftPlan}
            className="w-full py-3 rounded-2xl border-2 border-dashed border-teal-300 dark:border-teal-600/50 bg-teal-50/50 dark:bg-teal-950/20 hover:bg-teal-50 text-teal-700 dark:text-teal-300 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>ເພີ່ມແພັກເກດໃໝ່</span>
          </button>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className="flex-1 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm cursor-pointer"
            >
              ຍົກເລີກ
            </button>
            <button
              type="button"
              disabled={savingPlans}
              onClick={() => void handleSaveAdminPlans()}
              className="flex-[2] h-11 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingPlans ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{savingPlans ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຍການແພັກເກດ'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* ── Vertical Stacked Package Cards (Live Tenant View) ── */
        <div className="space-y-3.5">
          {loadingPlans && visiblePlans.length === 0 ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-teal-500" />
              <span>ກຳລັງໂຫຼດແພັກເກດ...</span>
            </div>
          ) : (
            visiblePlans.map((plan) => {
              const isCurrentPlan =
                !isPrimaryAdmin &&
                currentLimit > 0 &&
                plan.orders === currentLimit;
              const avgPerOrder = computeAvgPricePerOrderLak(plan.priceLak, plan.orders);
              const badgeLabel = plan.hidden
                ? 'ເຊື່ອງໄວ້ (Admin)'
                : isCurrentPlan
                  ? 'ແພັກເກດປັດຈຸບັນ'
                  : plan.badge;

              return (
                <div
                  key={plan.id}
                  className={`relative rounded-[24px] p-4 sm:p-5 transition-all border ${
                    plan.hidden
                      ? 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-70'
                      : plan.popular
                        ? 'bg-gradient-to-b from-white via-white to-emerald-50/40 dark:from-[#152038] dark:via-[#152038] dark:to-emerald-950/20 border-emerald-400/90 dark:border-emerald-500/50 shadow-[0_8px_28px_-10px_rgba(16,185,129,0.22)] ring-1 ring-emerald-500/15'
                        : isCurrentPlan
                          ? 'bg-white dark:bg-[#152038] border-teal-400/80 dark:border-teal-500/45 shadow-sm'
                          : 'bg-white dark:bg-[#152038] border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)]'
                  }`}
                >
                  {badgeLabel && (
                    <span
                      className={`absolute -top-2.5 right-4 px-3 py-0.5 rounded-full text-[10.5px] font-black tracking-tight shadow-xs border ${
                        plan.hidden
                          ? 'bg-slate-600 text-white border-slate-600'
                          : isCurrentPlan
                            ? 'bg-teal-600 text-white border-teal-600'
                            : plan.popular
                              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-500'
                              : 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/35'
                      }`}
                    >
                      {badgeLabel}
                    </span>
                  )}

                  {/* Top Row: Plan Identity + Price */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl shrink-0 border ${
                          plan.popular
                            ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200/80 dark:border-emerald-500/30'
                            : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200/70 dark:border-slate-700'
                        }`}
                      >
                        {plan.emoji}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[15.5px] font-black text-slate-900 dark:text-white leading-tight truncate">
                          {plan.title}
                        </h3>
                        {plan.subtitle && (
                          <p className="text-[11.5px] text-slate-500 dark:text-slate-400 font-medium mt-0.5 leading-snug">
                            {plan.subtitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {plan.priceLak > 0 ? (
                        <>
                          <div className="text-[18px] sm:text-xl font-black font-mono text-emerald-700 dark:text-emerald-400 leading-none tabular-nums">
                            {plan.priceLak.toLocaleString()} ₭
                          </div>
                          <div className="text-[10.5px] font-bold text-slate-400 mt-1">
                            ຕໍ່ເດືອນ
                          </div>
                        </>
                      ) : (
                        <span className="text-xs font-extrabold text-teal-700 dark:text-teal-300">
                          ສອບຖາມລາຄາ
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quota + Average Price Per Order Highlight Bar */}
                  <div className="mt-3.5 px-3.5 py-2.5 rounded-2xl bg-slate-50/95 dark:bg-slate-800/65 border border-slate-200/70 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 dark:text-white tabular-nums">
                        {plan.orders > 0
                          ? `${plan.orders.toLocaleString()} ອໍເດີ / ເດືອນ`
                          : 'ບໍ່ຈຳກັດອໍເດີ / ເດືອນ'}
                      </span>
                      <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-500/25">
                        ນັບຕາມເລກບິນ
                      </span>
                    </div>
                    {avgPerOrder ? (
                      <span className="text-[11px] font-mono font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2.5 py-0.5 rounded-full border border-emerald-200/70 dark:border-emerald-500/25 tabular-nums">
                        ສະເລ່ຍ {avgPerOrder.toLocaleString()} ₭/ອໍເດີ
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-teal-600 dark:text-teal-300">
                        ບໍ່ຈຳກັດອໍເດີ
                      </span>
                    )}
                  </div>

                  {/* Feature Checklist */}
                  {plan.features.length > 0 && (
                    <ul className="mt-3.5 space-y-2">
                      {plan.features.map((feat, fIdx) => (
                        <li
                          key={fIdx}
                          className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 font-medium leading-relaxed"
                        >
                          <span className="w-4.5 h-4.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Select & Contact Admin WhatsApp CTA */}
                  <a
                    href={buildPlanWhatsAppUrl(plan)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`mt-4 w-full h-11 px-4 rounded-xl font-extrabold text-[13px] flex items-center justify-center gap-2 transition-all active:scale-[0.99] ${
                      plan.popular
                        ? 'bg-gradient-to-r from-[#25D366] to-emerald-600 hover:from-[#20bd5a] hover:to-emerald-700 text-white shadow-md shadow-emerald-600/25'
                        : 'bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 border border-emerald-200/90 dark:border-emerald-500/35'
                    }`}
                  >
                    <WhatsAppIcon
                      className={`w-4 h-4 shrink-0 ${
                        plan.popular ? 'fill-white' : 'fill-emerald-600 dark:fill-emerald-400'
                      }`}
                    />
                    <span>
                      {isCurrentPlan
                        ? 'ຕໍ່ອາຍຸແພັກເກດນີ້ທາງ WhatsApp'
                        : 'ເລືອກແພັກເກດນີ້ · ຕິດຕໍ່ແອັດມິນ'}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-75 shrink-0" />
                  </a>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ── Clear System Rental Rules & Terms Card ── */}
      <div className="rounded-[24px] bg-white dark:bg-[#152038] border border-slate-200/80 dark:border-white/10 shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-white/[0.07]">
          <span className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-200/70 dark:border-teal-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </span>
          <div>
            <h3 className="text-[14.5px] font-black text-slate-900 dark:text-white leading-tight">
              ກົດລະບຽບ &amp; ເງື່ອນໄຂການໃຊ້ງານລະບົບ
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              ເງື່ອນໄຂມາດຕະຖານສຳລັບທຸກຮ້ານຄ້າທີ່ເຊົ່າໃຊ້ລະບົບພຣີອໍເດີ
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {SYSTEM_RENTAL_RULES.map((rule, idx) => {
            const RuleIcon = ruleIcons[idx] || FileText;
            return (
              <div
                key={rule.key}
                className="rounded-2xl bg-slate-50/90 dark:bg-slate-800/55 border border-slate-200/70 dark:border-slate-700/60 p-3.5 flex items-start gap-3"
              >
                <div className="w-8 h-8 rounded-xl bg-white dark:bg-slate-900 border border-teal-200/80 dark:border-teal-500/30 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0 shadow-2xs">
                  <RuleIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-[12.5px] font-extrabold text-slate-900 dark:text-white leading-snug">
                    {rule.num}. {rule.title}
                  </h4>
                  <p className="text-[11.5px] text-slate-600 dark:text-slate-300 font-medium mt-1 leading-relaxed">
                    {rule.body}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Custom Inquiry Footer */}
        <div className="pt-2 border-t border-slate-100 dark:border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            ຕ້ອງການແພັກເກດພິເສດ ຫຼື ສອບຖາມລາຍລະອຽດເພີ່ມເຕີມ?
          </p>
          <a
            href={customInquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs transition-colors shrink-0"
          >
            <WhatsAppIcon className="w-3.5 h-3.5 fill-white" />
            <span>ແຊັດຫາແອັດມິນ</span>
          </a>
        </div>
      </div>
    </div>
  );
}
