'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Link2,
  Copy,
  Check,
  Loader2,
  Plus,
  Ban,
  RefreshCw,
  Share2,
  Clock,
  CheckCircle2,
  XCircle,
  Mail,
} from 'lucide-react';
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
import {
  ORDER_PLAN_PRESETS,
  estimateStorageFromOrderLimit,
} from '@/app/lib/monthlyPlanUtils';
import { inputCls, lbl, SettingSection, Toggle } from './orderSettingsUi';

interface ShopInviteManagerCardProps {
  adminAppUrl: string;
  showToast: (type: 'success' | 'error', text: string) => void;
}

export function ShopInviteManagerCard({ adminAppUrl, showToast }: ShopInviteManagerCardProps) {
  const [invites, setInvites] = useState<ShopInviteSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revokingToken, setRevokingToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [copiedShareToken, setCopiedShareToken] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');

  // Form state for new single-use invite
  const [note, setNote] = useState('');
  const [expiresInHours, setExpiresInHours] = useState('72');
  const [allowStorefront, setAllowStorefront] = useState(false);
  const [allowStockCatalog, setAllowStockCatalog] = useState(false);
  const [monthlyOrderLimit, setMonthlyOrderLimit] = useState('200');
  const [monthlyPriceLak, setMonthlyPriceLak] = useState('120000');
  const [latestInvite, setLatestInvite] = useState<ShopInviteSummary | null>(null);

  const loadInvites = useCallback(async () => {
    setLoadingList(true);
    setLoadError('');
    try {
      const res = await listShopInvites();
      if (res.success) {
        setInvites(res.invites);
      } else if (res.error) {
        setLoadError(res.error);
      }
    } catch {
      setLoadError('ບໍ່ສາມາດໂຫຼດລາຍການລິ້ງເຊີນໄດ້');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listShopInvites()
      .then((res) => {
        if (!active) return;
        if (res.success) {
          setInvites(res.invites);
        } else if (res.error) {
          setLoadError(res.error);
        }
      })
      .catch(() => {
        if (active) setLoadError('ບໍ່ສາມາດໂຫຼດລາຍການລິ້ງເຊີນໄດ້');
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const orderLimit = Math.max(0, Math.round(Number(monthlyOrderLimit) || 0));
      const priceLak = Math.max(0, Number(monthlyPriceLak) || 0);
      const autoStorage = estimateStorageFromOrderLimit(orderLimit);
      const res = await createShopInvite({
        note: note.trim(),
        allowStorefront,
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
      setNote('');
      showToast('success', 'ສ້າງລິ້ງເຊີນ (ໃຊ້ໄດ້ 1 ຄັ້ງ) ສຳເລັດແລ້ວ!');
    } catch {
      showToast('error', 'ເກີດຂໍ້ຜິດພາດໃນການສ້າງລິ້ງເຊີນ');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (token: string) => {
    if (!confirm('ຕ້ອງການຍົກເລີກລິ້ງເຊີນນີ້ແທ້ບໍ່? ລູກຄ້າຈະບໍ່ສາມາດໃຊ້ລິ້ງນີ້ສະໝັກໄດ້ອີກ')) return;
    setRevokingToken(token);
    try {
      const res = await revokeShopInvite(token);
      if (!res.success) {
        showToast('error', res.error || 'ຍົກເລີກລິ້ງບໍ່ສຳເລັດ');
        return;
      }
      setInvites((prev) =>
        prev.map((inv) => (inv.token === token ? { ...inv, status: 'revoked' } : inv))
      );
      if (latestInvite?.token === token) {
        setLatestInvite(null);
      }
      showToast('success', 'ຍົກເລີກລິ້ງເຊີນຮຽບຮ້ອຍແລ້ວ');
    } finally {
      setRevokingToken(null);
    }
  };

  const copyLinkOnly = (inv: ShopInviteSummary) => {
    const url = buildInviteRegistrationUrl(adminAppUrl, inv.token);
    navigator.clipboard.writeText(url);
    setCopiedToken(inv.token);
    showToast('success', 'ຄັດລອກລິ້ງສະໝັກແລ້ວ!');
    setTimeout(() => setCopiedToken((cur) => (cur === inv.token ? null : cur)), 2500);
  };

  const copyShareMsg = (inv: ShopInviteSummary) => {
    const url = buildInviteRegistrationUrl(adminAppUrl, inv.token);
    const msg = buildInviteShareMessage({
      inviteUrl: url,
      note: inv.note,
      allowStorefront: inv.allowStorefront,
      expiresAt: inv.expiresAt,
    });
    navigator.clipboard.writeText(msg);
    setCopiedShareToken(inv.token);
    showToast('success', 'ຄັດລອກຂໍ້ຄວາມພ້ອມລິ້ງເຊີນແລ້ວ!');
    setTimeout(() => setCopiedShareToken((cur) => (cur === inv.token ? null : cur)), 2500);
  };

  const formatExpiry = (iso: string) => {
    try {
      return new Date(iso).toLocaleString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  return (
    <SettingSection
      label="ສ້າງລິ້ງເຊີນໃຫ້ລູກຄ້າສະໝັກເອງ (1 ລິ້ງ = 1 ຮ້ານ + OTP ທາງ Gmail)"
      subtitle="ສົ່ງລິ້ງໃຫ້ລູກຄ້າກອກຊື່ຮ້ານ, ເບີໂທ, Gmail ຮັບ OTP ແລະ ຕັ້ງລະຫັດຜ່ານເອງ — ສະໝັກສຳເລັດແລ້ວລິ້ງຈະປິດອັດຕະໂນມັດທັນທີ"
      color="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
      icon={<Link2 className="w-5 h-5" />}
    >
      <form onSubmit={handleCreateInvite} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className={lbl}>ໝາຍເຫດ / ຊື່ລູກຄ້າ (ບໍ່ບັງຄັບ)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ເຊັ່ນ: ຮ້ານນາງສົມໃຈ ແພັກເກັດ VIP"
              className={inputCls}
            />
          </div>

          <div>
            <label className={lbl}>ອາຍຸການໃຊ້ງານຂອງລິ້ງ</label>
            <select
              value={expiresInHours}
              onChange={(e) => setExpiresInHours(e.target.value)}
              className={inputCls}
            >
              <option value="24">24 ຊົ່ວໂມງ (1 ວັນ)</option>
              <option value="72">72 ຊົ່ວໂມງ (3 ວັນ — ແນະນຳ)</option>
              <option value="168">7 ວັນ</option>
              <option value="720">30 ວັນ</option>
            </select>
          </div>
        </div>

        <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/70">
          <div className="grid grid-cols-4 gap-1.5">
            {ORDER_PLAN_PRESETS.map((p) => {
              const active = monthlyOrderLimit === p.orders && monthlyPriceLak === p.price;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setMonthlyOrderLimit(p.orders);
                    setMonthlyPriceLak(p.price);
                  }}
                  className={`py-2 px-1.5 rounded-xl border text-center transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <div className="text-[11px] font-black">{p.orders} ອໍເດີ</div>
                  <div className={`text-[9.5px] font-bold mt-0.5 ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                    {Number(p.price).toLocaleString()} ₭
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lbl}>📦 ຈຳນວນອໍເດີ / ເດືອນ (0 = ບໍ່ຈຳກັດ)</label>
              <input
                type="number"
                min={0}
                step={10}
                value={monthlyOrderLimit}
                onChange={(e) => setMonthlyOrderLimit(e.target.value)}
                placeholder="ເຊັ່ນ: 200"
                className={`${inputCls} font-mono font-bold`}
              />
            </div>
            <div>
              <label className={lbl}>💰 ລາຄາແພັກເກັດ / ເດືອນ (ກີບ)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={monthlyPriceLak}
                onChange={(e) => setMonthlyPriceLak(e.target.value)}
                placeholder="ເຊັ່ນ: 120000"
                className={`${inputCls} font-mono font-bold text-teal-700 dark:text-teal-400`}
              />
            </div>
          </div>
        </div>

        <Toggle
          checked={allowStorefront}
          onChange={() => setAllowStorefront((v) => !v)}
          label='🛍️ ເປີດສິດ "ໜ້າຮ້ານອອນລາຍ"'
          desc="ອະນຸຍາດໃຫ້ເປີດເວັບໜ້າຮ້ານສຳລັບລູກຄ້າກົດສັ່ງເອງ"
        />

        <Toggle
          checked={allowStockCatalog}
          onChange={() => setAllowStockCatalog((v) => !v)}
          label='📦 ເປີດສິດ "ລິ້ງສິນຄ້າໃນສາງ"'
          desc="ອະນຸຍາດໃຫ້ແຊຣ໌ລິ້ງລາຍການສິນຄ້າສະຕັອກໃຫ້ລູກຄ້າ"
        />

        <button
          type="submit"
          disabled={creating}
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black text-xs shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
        >
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          <span>{creating ? 'ກຳລັງສ້າງລິ້ງເຊີນ...' : 'ສ້າງລິ້ງເຊີນຮ້ານໃໝ່ (ໃຊ້ໄດ້ 1 ຄັ້ງ)'}</span>
        </button>
      </form>

      {/* Newly created invite highlight box */}
      {latestInvite && (
        <div className="mt-4 p-4 rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/40 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>ລິ້ງເຊີນພ້ອມສົ່ງໃຫ້ລູກຄ້າແລ້ວ (ໃຊ້ໄດ້ 1 ຄັ້ງ)</span>
            </span>
          </div>
          <code className="block w-full text-[11px] font-mono font-bold break-all bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 px-3 py-2 rounded-xl text-slate-800 dark:text-emerald-200">
            {buildInviteRegistrationUrl(adminAppUrl, latestInvite.token)}
          </code>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyLinkOnly(latestInvite)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedToken === latestInvite.token ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedToken === latestInvite.token ? 'ຄັດລອກແລ້ວ!' : 'ຄັດລອກລິ້ງ'}</span>
            </button>
            <button
              type="button"
              onClick={() => copyShareMsg(latestInvite)}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-900 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedShareToken === latestInvite.token ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copiedShareToken === latestInvite.token ? 'ຄັດລອກຂໍ້ຄວາມແລ້ວ!' : 'ຄັດລອກຂໍ້ຄວາມສົ່ງລູກຄ້າ'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Invite History List */}
      <div className="mt-5 pt-4 border-t border-slate-200/70 dark:border-slate-700/60">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-xs font-black text-slate-700 dark:text-slate-200 uppercase tracking-wider">
            ປະຫວັດລິ້ງເຊີນ ({invites.length})
          </h4>
          <button
            type="button"
            onClick={() => void loadInvites()}
            disabled={loadingList}
            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            <span>ໂຫຼດໃໝ່</span>
          </button>
        </div>

        {loadError && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 text-xs font-semibold text-amber-800 dark:text-amber-300 mb-3">
            ⚠️ {loadError}
          </div>
        )}

        {invites.length === 0 && !loadingList ? (
          <p className="text-xs text-slate-400 text-center py-4">
            ຍັງບໍ່ມີລິ້ງເຊີນທີ່ສ້າງໄວ້
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {invites.map((inv) => {
              const isPending = inv.status === 'pending';
              const isUsed = inv.status === 'used';
              return (
                <div
                  key={inv.token}
                  className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      {isPending && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10.5px] font-bold">
                          <Clock className="w-3 h-3" /> ລໍຖ້າສະໝັກ
                        </span>
                      )}
                      {isUsed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> ໃຊ້ງານແລ້ວ
                        </span>
                      )}
                      {inv.status === 'revoked' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 text-[10.5px] font-bold">
                          <XCircle className="w-3 h-3" /> ຍົກເລີກແລ້ວ
                        </span>
                      )}
                      {inv.status === 'expired' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-500/15 text-slate-600 dark:text-slate-300 text-[10.5px] font-bold">
                          <Clock className="w-3 h-3" /> ໝົດອາຍຸ
                        </span>
                      )}
                      {inv.note && (
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                          {inv.note}
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>{inv.allowStorefront ? '🛍️ ມີໜ້າຮ້ານ' : '📦 ຫຼັງບ້ານ'}</span>
                      <span>💾 {inv.dbLimitMb}MB / 🖼️ {inv.imgLimitMb}MB</span>
                      <span>ໝົດອາຍຸ: {formatExpiry(inv.expiresAt)}</span>
                    </div>

                    {isUsed && (inv.usedByEmail || inv.usedShopSlug) && (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center flex-wrap gap-2">
                        {inv.usedShopSlug && <span>@{inv.usedShopSlug}</span>}
                        {inv.usedByEmail && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="w-3 h-3" /> {inv.usedByEmail}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {isPending && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyLinkOnly(inv)}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        {copiedToken === inv.token ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>ລິ້ງ</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => copyShareMsg(inv)}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        {copiedShareToken === inv.token ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                        <span>ແຊຣ໌</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevoke(inv.token)}
                        disabled={revokingToken === inv.token}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        title="ຍົກເລີກລິ້ງນີ້"
                      >
                        {revokingToken === inv.token ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Ban className="w-3.5 h-3.5" />
                        )}
                        <span>ຍົກເລີກ</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </SettingSection>
  );
}
