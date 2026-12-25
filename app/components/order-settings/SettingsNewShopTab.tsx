'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Store,
  Eye,
  EyeOff,
  Loader2,
  Copy,
  Check,
  Key,
  Globe,
  Link2,
  Zap,
  Sparkles,
  Share2,
  Ban,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Mail,
  ChevronDown,
  Package,
  Users,
  MessageCircle,
  Dices,
} from 'lucide-react';
import { inputCls } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';
import {
  type ShopInviteSummary,
  listShopInvites,
  createShopInvite,
  revokeShopInvite,
} from '@/app/lib/authUtils';
import {
  buildInviteRegistrationUrl,
  buildInviteShareMessage,
} from '@/app/lib/inviteAuthUtils';
import { ORDER_PLAN_PRESETS, estimateStorageFromOrderLimit } from '@/app/lib/monthlyPlanUtils';
import { getShopStorefrontUrl } from '@/app/lib/orderLinkUtils';
import { copyToClipboard } from '@/app/lib/clipboard';
import { getWhatsAppNumber } from '@/app/lib/phoneUtils';

type CreateMode = 'invite' | 'manual';
type HistoryFilter = 'all' | 'pending' | 'used';

export function SettingsNewShopTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    copiedAppLink,
    setCopiedAppLink,
    allShops,
    newShopName,
    setNewShopName,
    newShopSlug,
    setNewShopSlug,
    newShopPhone,
    setNewShopPhone,
    newShopPin,
    setNewShopPin,
    newShopAllowStorefront,
    setNewShopAllowStorefront,
    newShopOrderLimit,
    setNewShopOrderLimit,
    newShopMonthlyPrice,
    setNewShopMonthlyPrice,
    showNewShopPin,
    setShowNewShopPin,
    creatingShop,
    createdShopResult,
    copiedNewCredentials,
    setCopiedNewCredentials,
    isPrimaryAdmin,
    showToast,
    handleCreateNewShop,
    navigateSettingsTab,
    adminAppUrl,
  } = ctx;

  // Unified mode switcher: Invite Link (default) vs Instant Manual Create
  const [mode, setMode] = useState<CreateMode>('invite');
  const [showCustomSlug, setShowCustomSlug] = useState(false);

  // Invite-specific fields (package & allowStorefront are shared cleanly with ctx!)
  const [inviteNote, setInviteNote] = useState('');
  const [expiresInHours, setExpiresInHours] = useState('72');
  const [allowStockCatalog, setAllowStockCatalog] = useState(false);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [latestInvite, setLatestInvite] = useState<ShopInviteSummary | null>(null);

  // Collapsible invite history state
  const [invites, setInvites] = useState<ShopInviteSummary[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [invitesLoaded, setInvitesLoaded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [copiedShareToken, setCopiedShareToken] = useState<string | null>(null);

  const loadInvites = useCallback(async () => {
    setLoadingInvites(true);
    try {
      const res = await listShopInvites();
      if (res.success) {
        setInvites(res.invites);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingInvites(false);
      setInvitesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (isPrimaryAdmin && activeTab === 'new_shop' && !invitesLoaded) {
      void loadInvites();
    }
  }, [isPrimaryAdmin, activeTab, invitesLoaded, loadInvites]);

  const pendingCount = useMemo(
    () => invites.filter((i) => i.status === 'pending').length,
    [invites]
  );

  const filteredInvites = useMemo(() => {
    if (historyFilter === 'pending') return invites.filter((i) => i.status === 'pending');
    if (historyFilter === 'used') return invites.filter((i) => i.status === 'used');
    return invites;
  }, [invites, historyFilter]);

  if (!isPrimaryAdmin || activeTab !== 'new_shop') return null;

  const handleCreateInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const orderLimit = Math.max(0, Math.round(Number(newShopOrderLimit) || 0));
      const priceLak = Math.max(0, Number(newShopMonthlyPrice) || 0);
      const autoStorage = estimateStorageFromOrderLimit(orderLimit);
      const res = await createShopInvite({
        note: inviteNote.trim(),
        allowStorefront: newShopAllowStorefront,
        allowStockCatalog,
        dbLimitMb: autoStorage.dbLimitMb,
        imgLimitMb: autoStorage.imgLimitMb,
        excessFeeLak: priceLak,
        monthlyOrderLimit: orderLimit,
        monthlyPriceLak: priceLak,
        expiresInHours: Math.max(1, Number(expiresInHours) || 72),
      });
      if (!res.success || !res.invite) {
        showToast('error', res.error || 'ສ້າງລິ້ງເຊີນບໍ່ສຳເລັດ');
        return;
      }
      setLatestInvite(res.invite);
      setInvites((prev) => [res.invite!, ...prev]);
      setInviteNote('');
      showToast('success', 'ສ້າງລິ້ງເຊີນສຳເລັດ!');
    } catch {
      showToast('error', 'ເກີດຂໍ້ຜິດພາດໃນການສ້າງລິ້ງເຊີນ');
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevoke = async (token: string) => {
    if (!confirm('ຕ້ອງການຍົກເລີກ ແລະ ລຶບລິ້ງເຊີນນີ້ອອກຈາກປະຫວັດບໍ່?')) return;
    setRevokingToken(token);
    try {
      const res = await revokeShopInvite(token);
      if (!res.success) {
        showToast('error', res.error || 'ຍົກເລີກບໍ່ສຳເລັດ');
        return;
      }
      setInvites((prev) => prev.filter((inv) => inv.token !== token));
      if (latestInvite?.token === token) setLatestInvite(null);
      showToast('success', 'ຍົກເລີກ ແລະ ລຶບລິ້ງອອກແລ້ວ');
    } finally {
      setRevokingToken(null);
    }
  };

  const copyInviteLinkOnly = async (inv: ShopInviteSummary) => {
    const url = buildInviteRegistrationUrl(adminAppUrl, inv.token);
    if (await copyToClipboard(url)) {
      setCopiedToken(inv.token);
      showToast('success', 'ຄັດລອກລິ້ງແລ້ວ!');
      setTimeout(() => setCopiedToken((cur) => (cur === inv.token ? null : cur)), 2200);
    }
  };

  const getInviteShareText = (inv: ShopInviteSummary) => {
    const url = buildInviteRegistrationUrl(adminAppUrl, inv.token);
    return buildInviteShareMessage({
      inviteUrl: url,
      note: inv.note,
      allowStorefront: inv.allowStorefront,
      expiresAt: inv.expiresAt,
    });
  };

  const copyInviteShareMsg = async (inv: ShopInviteSummary) => {
    if (await copyToClipboard(getInviteShareText(inv))) {
      setCopiedShareToken(inv.token);
      showToast('success', 'ຄັດລອກຂໍ້ຄວາມພ້ອມລິ້ງແລ້ວ!');
      setTimeout(() => setCopiedShareToken((cur) => (cur === inv.token ? null : cur)), 2200);
    }
  };

  const openWhatsAppInvite = (inv: ShopInviteSummary) => {
    const text = getInviteShareText(inv);
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const buildManualShareText = () => {
    if (!createdShopResult) return '';
    const sfLine = createdShopResult.allowStorefront
      ? `\n🛍️ ໜ້າຮ້ານ: ${getShopStorefrontUrl(createdShopResult.shopSlug)}`
      : '';
    const planLine = `\n📦 ແພັກເກັດ: ${
      createdShopResult.monthlyOrderLimit > 0
        ? `${createdShopResult.monthlyOrderLimit.toLocaleString()} ອໍເດີ/ເດືອນ`
        : 'ບໍ່ຈຳກັດ'
    }${
      createdShopResult.monthlyPriceLak > 0
        ? ` (${createdShopResult.monthlyPriceLak.toLocaleString()} ₭/ເດືອນ)`
        : ''
    }`;
    const loginUrl = `${adminAppUrl}/?login=1&shop=${encodeURIComponent(createdShopResult.shopSlug)}`;
    return `🎉 ບັນຊີຮ້ານຄ້າ PreOrder ພ້ອມໃຊ້ງານແລ້ວ!\n\n🏪 ຮ້ານ: ${createdShopResult.shopName}\n🔗 ເຂົ້າແອັບ: ${loginUrl}\n📱 ເບີໂທ: 0${createdShopResult.phone}\n🔑 PIN: ${createdShopResult.pin}${planLine}${sfLine}`;
  };

  const copyManualCredentials = async () => {
    const msg = buildManualShareText();
    if (!msg) return;
    if (await copyToClipboard(msg)) {
      setCopiedNewCredentials(true);
      showToast('success', 'ຄັດລອກຂໍ້ມູນສຳເລັດ!');
      setTimeout(() => setCopiedNewCredentials(false), 2500);
    }
  };

  const openWhatsAppManual = () => {
    if (!createdShopResult) return;
    const msg = buildManualShareText();
    const waNum = getWhatsAppNumber(createdShopResult.phone);
    const url = waNum
      ? `https://api.whatsapp.com/send?phone=${waNum}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const formatExpiry = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const formatInvitePlan = (inv: ShopInviteSummary) => {
    const lim = Number(inv.monthlyOrderLimit || 0);
    const price = Number(inv.monthlyPriceLak || 0);
    if (lim > 0 && price > 0) return `${lim.toLocaleString()} ອໍເດີ · ${price.toLocaleString()} ₭`;
    if (lim > 0) return `${lim.toLocaleString()} ອໍເດີ/ເດືອນ`;
    if (price > 0) return `${price.toLocaleString()} ₭/ເດືອນ`;
    return 'ບໍ່ຈຳກັດ';
  };

  const displayAdminHost = adminAppUrl.replace(/^https?:\/\//i, '');

  return (
    <div className="space-y-3.5 pb-6">
      {/* ═══ UNIFIED SINGLE CARD ═══ */}
      <div className="rounded-[24px] bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Top Segmented Mode Switcher */}
        <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/60">
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800 gap-1">
            <button
              type="button"
              onClick={() => setMode('invite')}
              className={`h-10 rounded-xl text-xs sm:text-[13px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'invite'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>ສົ່ງລິ້ງເຊີນ</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`h-10 rounded-xl text-xs sm:text-[13px] font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                mode === 'manual'
                  ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <Zap className="w-4 h-4" />
              <span>ສ້າງໃຫ້ທັນທີ</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center mt-2">
            {mode === 'invite'
              ? 'ສ້າງລິ້ງສັ້ນ (ໃຊ້ໄດ້ 1 ຄັ້ງ) ໃຫ້ເຈົ້າຂອງຮ້ານສະໝັກເອງຜ່ານ Gmail OTP'
              : 'ສ້າງບັນຊີດ້ວຍເບີໂທ & ລະຫັດ PIN ພ້ອມສົ່ງໃຫ້ເຂົ້າລະບົບທັນທີ'}
          </p>
        </div>

        {/* Unified Form Body */}
        <form
          onSubmit={mode === 'invite' ? handleCreateInviteSubmit : handleCreateNewShop}
          className="p-4 sm:p-5 space-y-4"
        >
          {/* ── SECTION 1: Mode-specific essential inputs ── */}
          {mode === 'invite' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ຊື່ຮ້ານ / ໝາຍເຫດ (ບໍ່ບັງຄັບ)
                </label>
                <input
                  type="text"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  placeholder="ເຊັ່ນ: ຮ້ານນາງສົມໃຈ"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[11.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ອາຍຸລິ້ງ
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className={inputCls}
                >
                  <option value="24">1 ວັນ</option>
                  <option value="72">3 ວັນ</option>
                  <option value="168">7 ວັນ</option>
                  <option value="720">30 ວັນ</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11.5px] font-bold text-slate-500 dark:text-slate-400">
                    ຊື່ຮ້ານຄ້າ *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCustomSlug((v) => !v)}
                    className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    {showCustomSlug ? 'ເຊື່ອງ @slug' : '+ ຕັ້ງ @slug ເອງ'}
                  </button>
                </div>
                <div className="relative">
                  <Store className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={newShopName}
                    onChange={(e) => {
                      setNewShopName(e.target.value);
                      const autoSlug = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                      if (autoSlug && !newShopSlug) {
                        setNewShopSlug(autoSlug);
                      }
                    }}
                    placeholder="ເຊັ່ນ: ຮ້ານ ມິນິມໍ ແຟຊັ່ນ"
                    className={`${inputCls} pl-10`}
                  />
                </div>
              </div>

              {showCustomSlug && (
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-teal-600 dark:text-teal-400 font-mono font-bold text-sm">
                    @
                  </span>
                  <input
                    type="text"
                    value={newShopSlug}
                    onChange={(e) =>
                      setNewShopSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                    }
                    placeholder="ລະຫັດຮ້ານ (ພາສາອັງກິດ/ຕົວເລກ)"
                    className={`${inputCls} pl-8 font-mono font-bold text-teal-600 dark:text-teal-400`}
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                    ເບີໂທ Login *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs">🇱🇦</span>
                    <input
                      type="tel"
                      inputMode="tel"
                      required
                      value={newShopPhone}
                      onChange={(e) => setNewShopPhone(e.target.value)}
                      placeholder="020 xxxx xxxx"
                      className={`${inputCls} pl-10 font-mono font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11.5px] font-bold text-slate-500 dark:text-slate-400">
                      ລະຫັດ PIN (4–6 ຕົວ) *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setNewShopPin(String(Math.floor(1000 + Math.random() * 9000)));
                        setShowNewShopPin(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>ສຸ່ມ</span>
                    </button>
                  </div>
                  <div className="relative">
                    <Key className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type={showNewShopPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={newShopPin}
                      onChange={(e) => setNewShopPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="1234"
                      className={`${inputCls} pl-10 pr-10 font-mono font-black tracking-widest text-center`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewShopPin(!showNewShopPin)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showNewShopPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── SECTION 2: Shared Package & Permissions (Clean & Compact) ── */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                ແພັກເກັດລາຍເດືອນ
              </span>
              <span className="text-[11px] text-slate-400">ໃສ່ 0 = ບໍ່ຈຳກັດ</span>
            </div>

            {/* Clean Preset Pills (50..500 orders) */}
            <div className="grid grid-cols-5 gap-1.5">
              {ORDER_PLAN_PRESETS.map((p) => {
                const active =
                  newShopOrderLimit === p.orders && newShopMonthlyPrice === p.price;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setNewShopOrderLimit(p.orders);
                      setNewShopMonthlyPrice(p.price);
                    }}
                    className={`py-2 px-1 rounded-xl border text-center transition-all cursor-pointer active:scale-[0.98] ${
                      active
                        ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-teal-400'
                    }`}
                  >
                    <div className="text-[11.5px] font-black leading-tight">{p.orders}</div>
                    <div
                      className={`text-[9.5px] font-bold mt-0.5 ${
                        active ? 'text-teal-100' : 'text-slate-400 dark:text-slate-400'
                      }`}
                    >
                      {(Number(p.price) / 1000).toLocaleString()}k
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Order Limit & Monthly Price Side-by-Side */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ອໍເດີ / ເດືອນ
                </label>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={newShopOrderLimit}
                  onChange={(e) => setNewShopOrderLimit(e.target.value)}
                  placeholder="200"
                  className={`${inputCls} font-mono font-bold`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                  ລາຄາ / ເດືອນ (₭)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={newShopMonthlyPrice}
                  onChange={(e) => setNewShopMonthlyPrice(e.target.value)}
                  placeholder="120000"
                  className={`${inputCls} font-mono font-bold text-teal-700 dark:text-teal-400`}
                />
              </div>
            </div>

            {/* Clean Inline Permission Chips */}
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setNewShopAllowStorefront(!newShopAllowStorefront)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
                  newShopAllowStorefront
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-600 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>ໜ້າຮ້ານອອນລາຍ</span>
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${
                    newShopAllowStorefront
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 dark:bg-slate-700 text-transparent'
                  }`}
                >
                  ✓
                </span>
              </button>

              {mode === 'invite' && (
                <button
                  type="button"
                  onClick={() => setAllowStockCatalog((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer active:scale-[0.98] ${
                    allowStockCatalog
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 dark:border-emerald-600 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>ລິ້ງສິນຄ້າໃນສາງ</span>
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${
                      allowStockCatalog
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-200 dark:bg-slate-700 text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* ── PRIMARY CTA BUTTON ── */}
          {mode === 'invite' ? (
            <button
              type="submit"
              disabled={creatingInvite}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-black text-sm shadow-md shadow-teal-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50"
            >
              {creatingInvite ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{creatingInvite ? 'ກຳລັງສ້າງ...' : 'ສ້າງລິ້ງເຊີນ (ໃຊ້ໄດ້ 1 ຄັ້ງ)'}</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={
                creatingShop ||
                !newShopName.trim() ||
                newShopPhone.trim().length < 8 ||
                newShopPin.length < 4
              }
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-black text-sm shadow-md shadow-teal-600/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creatingShop ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Zap className="w-4 h-4" />
              )}
              <span>{creatingShop ? 'ກຳລັງສ້າງ...' : 'ສ້າງຮ້ານຄ້າທັນທີ'}</span>
            </button>
          )}
        </form>

        {/* ── RESULT: Newly Created Invite Link ── */}
        {mode === 'invite' && latestInvite && (
          <div className="mx-4 sm:mx-5 mb-5 p-3.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>ລິ້ງພ້ອມສົ່ງແລ້ວ!</span>
              </span>
              <span className="text-[10.5px] font-bold text-emerald-600/80 dark:text-emerald-400">
                {formatInvitePlan(latestInvite)}
              </span>
            </div>
            <code className="block w-full text-xs font-mono font-bold break-all bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 rounded-xl text-slate-800 dark:text-emerald-200">
              {buildInviteRegistrationUrl(adminAppUrl, latestInvite.token)}
            </code>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => void copyInviteLinkOnly(latestInvite)}
                className="h-9 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                {copiedToken === latestInvite.token ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedToken === latestInvite.token ? 'ແລ້ວ!' : 'ລິ້ງ'}</span>
              </button>
              <button
                type="button"
                onClick={() => openWhatsAppInvite(latestInvite)}
                className="h-9 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => void copyInviteShareMsg(latestInvite)}
                className="h-9 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
              >
                {copiedShareToken === latestInvite.token ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Share2 className="w-3.5 h-3.5" />
                )}
                <span>{copiedShareToken === latestInvite.token ? 'ແລ້ວ!' : 'ຂໍ້ຄວາມ'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ── RESULT: Newly Created Manual Shop ── */}
        {mode === 'manual' && createdShopResult && (
          <div className="mx-4 sm:mx-5 mb-5 p-3.5 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>ສ້າງ &quot;{createdShopResult.shopName}&quot; ສຳເລັດ!</span>
              </span>
              <button
                type="button"
                onClick={() => navigateSettingsTab('shops')}
                className="text-[11px] font-bold text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>{allShops.length} ຮ້ານ</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/70 dark:border-slate-700 font-mono text-[11.5px] space-y-1 text-slate-700 dark:text-slate-200">
              <p className="break-all">🔗 {`${displayAdminHost}/?login=1&shop=${encodeURIComponent(createdShopResult.shopSlug)}`}</p>
              <p>
                📱 <strong>0{createdShopResult.phone}</strong> · 🔑{' '}
                <strong>{createdShopResult.pin}</strong>
              </p>
              {createdShopResult.allowStorefront && (
                <p className="text-teal-600 dark:text-teal-400 break-all">
                  🛍️ {getShopStorefrontUrl(createdShopResult.shopSlug)}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void copyManualCredentials()}
                className="h-10 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                {copiedNewCredentials ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedNewCredentials ? 'ຄັດລອກແລ້ວ!' : 'ຄັດລອກຂໍ້ມູນ'}</span>
              </button>
              <button
                type="button"
                onClick={openWhatsAppManual}
                className="h-10 rounded-xl bg-[#25D366] hover:bg-[#20bd5a] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>ສົ່ງ WhatsApp</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ═══ SLIM 1-ROW APP LINK BAR ═══ */}
      <div className="px-4 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 shadow-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <Link2 className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-slate-400 leading-none">ລິ້ງເຂົ້າແອັບ</p>
            <p className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 truncate mt-0.5">
              {displayAdminHost}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            void copyToClipboard(adminAppUrl).then((ok) => {
              if (!ok) return;
              setCopiedAppLink(true);
              showToast('success', 'ຄັດລອກລິ້ງແອັບແລ້ວ!');
              setTimeout(() => setCopiedAppLink(false), 2200);
            });
          }}
          className="px-3 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
        >
          {copiedAppLink ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
          <span>{copiedAppLink ? 'ແລ້ວ' : 'ຄັດລອກ'}</span>
        </button>
      </div>

      {/* ═══ COLLAPSIBLE INVITE HISTORY DRAWER ═══ */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setHistoryOpen((v) => !v)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              ປະຫວັດລິ້ງເຊີນ ({invites.length})
            </span>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10.5px] font-black">
                ລໍຖ້າ {pendingCount}
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
              historyOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {historyOpen && (
          <div className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800 space-y-3">
            {/* Compact Filter Pills + Refresh */}
            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'ທັງໝົດ' },
                    { id: 'pending', label: `ລໍຖ້າ (${pendingCount})` },
                    { id: 'used', label: 'ໃຊ້ແລ້ວ' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      historyFilter === f.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void loadInvites()}
                disabled={loadingInvites}
                className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="ໂຫຼດໃໝ່"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingInvites ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {filteredInvites.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-4">ບໍ່ມີລາຍການ</p>
            ) : (
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-0.5">
                {filteredInvites.map((inv) => {
                  const isPending = inv.status === 'pending';
                  const isUsed = inv.status === 'used';
                  return (
                    <div
                      key={inv.token}
                      className="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isPending && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-teal-500/15 text-teal-700 dark:text-teal-300 text-[10px] font-black">
                              ລໍຖ້າ
                            </span>
                          )}
                          {isUsed && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                              <CheckCircle2 className="w-2.5 h-2.5" /> ໃຊ້ແລ້ວ
                            </span>
                          )}
                          {inv.status === 'revoked' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-black">
                              <XCircle className="w-2.5 h-2.5" /> ຍົກເລີກ
                            </span>
                          )}
                          {inv.status === 'expired' && (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-500 text-[10px] font-bold">
                              ໝົດອາຍຸ
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                            {inv.note || (isUsed && inv.usedShopSlug ? `@${inv.usedShopSlug}` : 'ລິ້ງເຊີນ')}
                          </span>
                        </div>

                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 flex items-center flex-wrap gap-x-2">
                          <span>{formatInvitePlan(inv)}</span>
                          {inv.allowStorefront && <span>· 🛍️ ໜ້າຮ້ານ</span>}
                          <span>· ໝົດ {formatExpiry(inv.expiresAt)}</span>
                        </div>

                        {isUsed && inv.usedByEmail && (
                          <div className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 truncate">
                            <Mail className="w-3 h-3 shrink-0" />
                            <span className="truncate">{inv.usedByEmail}</span>
                          </div>
                        )}
                      </div>

                      {!isUsed && (
                        <div className="flex items-center gap-1 shrink-0">
                          {isPending && (
                            <>
                              <button
                                type="button"
                                onClick={() => void copyInviteLinkOnly(inv)}
                                className="h-8 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                                title="ຄັດລອກລິ້ງ"
                              >
                                {copiedToken === inv.token ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>ລິ້ງ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openWhatsAppInvite(inv)}
                                className="w-8 h-8 rounded-lg bg-[#25D366] hover:bg-[#20bd5a] text-white flex items-center justify-center cursor-pointer"
                                title="ສົ່ງ WhatsApp"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRevoke(inv.token)}
                            disabled={revokingToken === inv.token}
                            className="w-8 h-8 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center cursor-pointer disabled:opacity-50"
                            title="ຍົກເລີກ & ລຶບ"
                          >
                            {revokingToken === inv.token ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Ban className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
