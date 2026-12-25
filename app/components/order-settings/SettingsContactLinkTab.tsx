'use client';

import React from 'react';
import {
  Link2,
  Copy,
  Check,
  ExternalLink,
  Phone,
  MapPin,
  FileText,
  Sparkles,
  Clock,
  Palette,
} from 'lucide-react';
import { copyToClipboard } from '@/app/lib/clipboard';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import {
  CHANNEL_RESPONSE_PRESETS,
  CONTACT_LINK_THEMES,
  WHATSAPP_GREETING_PRESETS,
  buildCallHref,
  buildWhatsAppHref,
  buildFacebookHref,
  isFacebookShareUrl,
  buildInstagramHref,
  buildTikTokHref,
  formatContactPhoneDisplay,
} from '@/app/lib/contactLinks';
import { SettingSection, Toggle, inputCls, lbl } from './orderSettingsUi';
import type { OrderSettingsCtx } from './useOrderSettingsState';

export function SettingsContactLinkTab({ ctx }: { ctx: OrderSettingsCtx }) {
  const {
    activeTab,
    isStaffSession,
    shopName,
    shopPhone,
    shopSlug,
    allowStorefront,
    contactLinks,
    setContactLinks,
    contactLinkUrl,
    copiedContactLink,
    setCopiedContactLink,
    savingSection,
    handleSaveContactLinks,
    showToast,
  } = ctx;

  if (activeTab !== 'contact_link' || isStaffSession) return null;

  const updateField = <K extends keyof typeof contactLinks>(
    key: K,
    value: (typeof contactLinks)[K]
  ) => {
    setContactLinks((prev) => ({ ...prev, [key]: value }));
  };

  const handleCopyContactLink = async () => {
    const ok = await copyToClipboard(contactLinkUrl);
    if (ok) {
      setCopiedContactLink(true);
      showToast('success', 'ຄັດລອກ Contact Link ແລ້ວ! ເອົາໄປວາງໜ້າ Facebook / TikTok ໄດ້ເລີຍ');
      setTimeout(() => setCopiedContactLink(false), 2200);
    }
  };

  const handleSaveAndPreview = async () => {
    const saved = await handleSaveContactLinks();
    if (saved && typeof window !== 'undefined') {
      window.open(contactLinkUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const previewChannels = [
    buildWhatsAppHref(contactLinks.whatsapp) ? { label: 'WhatsApp', color: 'bg-emerald-500 text-white' } : null,
    buildCallHref(contactLinks.phone) ? { label: 'ໂທຫາຮ້ານ', color: 'bg-teal-600 text-white' } : null,
    buildFacebookHref(contactLinks.facebook) ? { label: 'Facebook', color: 'bg-[#1877F2] text-white' } : null,
    buildInstagramHref(contactLinks.instagram)
      ? { label: 'Instagram', color: 'bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white' }
      : null,
    buildTikTokHref(contactLinks.tiktok) ? { label: 'TikTok', color: 'bg-slate-900 text-white' } : null,
  ].filter(Boolean) as Array<{ label: string; color: string }>;

  const facebookPreviewHref = buildFacebookHref(contactLinks.facebook);
  const instagramPreviewHref = buildInstagramHref(contactLinks.instagram);
  const tiktokPreviewHref = buildTikTokHref(contactLinks.tiktok);
  const whatsappPreviewHref = buildWhatsAppHref(contactLinks.whatsapp);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* ── Shareable Contact Link Card ── */}
      <div className="rounded-[24px] p-5 sm:p-6 bg-gradient-to-br from-teal-600 via-emerald-600 to-cyan-700 text-white shadow-lg shadow-teal-600/20">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-extrabold tracking-wide mb-2">
              <Sparkles className="w-3 h-3" />
              <span>Contact Link · @{shopSlug || 'namfon'}</span>
            </div>
            <h2 className="text-base sm:text-lg font-black leading-snug">
              ລິ້ງລວມຊ່ອງທາງຕິດຕໍ່ຂອງ {shopName || 'ຮ້ານຄ້າ'}
            </h2>
            <p className="text-xs text-white/85 mt-1 leading-relaxed">
              ເອົາລິ້ງນີ້ໄປວາງໃນໜ້າ Bio Facebook ຫຼື TikTok — ລູກຄ້າແຕະເຂົ້າມາແລ້ວກົດຕິດຕໍ່ຫາຮ້ານໄດ້ທັນທີ
            </p>
          </div>
        </div>

        <div className="mt-4 p-3 rounded-2xl bg-black/20 border border-white/15 flex items-center justify-between gap-2">
          <span className="text-xs sm:text-[13px] font-mono font-bold text-white truncate select-all">
            {contactLinkUrl}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopyContactLink}
            className="h-10 px-4 rounded-xl bg-white text-teal-800 hover:bg-teal-50 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition-all cursor-pointer"
          >
            {copiedContactLink ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span>ຄັດລອກແລ້ວ!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>ຄັດລອກລິ້ງ</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleSaveAndPreview}
            disabled={savingSection === 'contact_link'}
            className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{savingSection === 'contact_link' ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກ & ເບິ່ງຕົວຢ່າງ'}</span>
          </button>
        </div>

        {previewChannels.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-white/15 flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-bold text-white/75 mr-1">ປຸ່ມທີ່ຈະສະແດງ:</span>
            {previewChannels.map((ch) => (
              <span
                key={ch.label}
                className="px-2 py-0.5 rounded-full bg-white/15 text-[10.5px] font-bold text-white"
              >
                {ch.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── Contact Channels Editor ── */}
      <SettingSection
        icon={<Link2 className="w-5 h-5" />}
        label="ຕັ້ງຄ່າຊ່ອງທາງຕິດຕໍ່ (Contact Link)"
        subtitle="ໃສ່ຊ່ອງທາງທີ່ຕ້ອງການສະແດງໃນໜ້າລິ້ງຕິດຕໍ່ (ປ່ອຍວ່າງໄດ້ຖ້າບໍ່ຕ້ອງການສະແດງ)"
        color="bg-teal-500/12 text-teal-600 dark:text-teal-400"
        onSave={handleSaveContactLinks}
        saving={savingSection === 'contact_link'}
        saveLabel="ບັນທຶກ Contact Link"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* WhatsApp */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className={`${lbl} !mb-0`}>
                <span className="inline-flex items-center gap-1.5">
                  <WhatsAppIcon className="w-3.5 h-3.5 text-emerald-500" />
                  WhatsApp (ແຊັດສັ່ງຊື້)
                </span>
              </label>
              {shopPhone && !contactLinks.whatsapp && (
                <button
                  type="button"
                  onClick={() => updateField('whatsapp', formatContactPhoneDisplay(shopPhone))}
                  className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  + ໃຊ້ເບີຮ້ານ
                </button>
              )}
            </div>
            <input
              type="text"
              value={contactLinks.whatsapp}
              onChange={(e) => updateField('whatsapp', e.target.value)}
              placeholder="ປ່ອຍວ່າງຖ້າບໍ່ຕ້ອງການສະແດງ · ເຊັ່ນ 020 5579 6816"
              className={inputCls}
            />
            {contactLinks.whatsapp && !whatsappPreviewHref ? (
              <p className="text-[11px] text-rose-500 font-semibold mt-1">
                ຮູບແບບ WhatsApp ບໍ່ຖືກຕ້ອງ — ໃສ່ເບີໂທ ຫຼື ລິ້ງ wa.me/...
              </p>
            ) : whatsappPreviewHref ? (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 truncate font-mono">
                ✓ Direct Link: {whatsappPreviewHref}
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                ຖ້າບໍ່ໄດ້ໃສ່ຈະບໍ່ສະແດງປຸ່ມ WhatsApp ໃນໜ້າລິ້ງ
              </p>
            )}

            {/* Pre-filled WhatsApp Greeting Message */}
            <div className="mt-3 p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/8 border border-emerald-200/70 dark:border-emerald-500/20">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-[11.5px] font-extrabold text-emerald-800 dark:text-emerald-300">
                  ຂໍ້ຄວາມທັກທາຍອັດຕະໂນມັດ (ລູກຄ້າກົດປຸ່ມແລ້ວສົ່ງໄດ້ເລີຍ)
                </label>
                {contactLinks.whatsappMessage && (
                  <button
                    type="button"
                    onClick={() => updateField('whatsappMessage', '')}
                    className="text-[10.5px] font-bold text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    ລ້າງ
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                maxLength={300}
                value={contactLinks.whatsappMessage}
                onChange={(e) => updateField('whatsappMessage', e.target.value)}
                placeholder="ປ່ອຍວ່າງຖ້າບໍ່ຕ້ອງການຂໍ້ຄວາມທັກທາຍລ່ວງໜ້າ..."
                className="w-full bg-white dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-500/25 rounded-xl px-3 py-2 text-[13px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 resize-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {WHATSAPP_GREETING_PRESETS.map((preset) => {
                  const isSelected = contactLinks.whatsappMessage.trim() === preset.text;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => updateField('whatsappMessage', preset.text)}
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-500/15'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {/* Per-channel WhatsApp Response Speed */}
              <div className="mt-3 pt-2.5 border-t border-emerald-200/60 dark:border-emerald-500/20">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>ປ້າຍຄວາມໄວຕອບ WhatsApp</span>
                  </label>
                  {contactLinks.whatsappResponseTime && (
                    <button
                      type="button"
                      onClick={() => updateField('whatsappResponseTime', '')}
                      className="text-[10.5px] font-bold text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      ເຊື່ອງ
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  maxLength={60}
                  value={contactLinks.whatsappResponseTime}
                  onChange={(e) => updateField('whatsappResponseTime', e.target.value)}
                  placeholder="ເຊັ່ນ ຕອບໄວ 5 ນາທີ (ປ່ອຍວ່າງເພື່ອເຊື່ອງ)"
                  className="w-full h-9 bg-white dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-500/25 rounded-lg px-2.5 text-[12.5px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-emerald-500"
                />
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {CHANNEL_RESPONSE_PRESETS.map((p) => (
                    <button
                      key={`wa-${p.label}`}
                      type="button"
                      onClick={() => updateField('whatsappResponseTime', p.text)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                        contactLinks.whatsappResponseTime.trim() === p.text
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-500/30'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Direct Phone Call */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className={`${lbl} !mb-0`}>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  ເບີໂທຕິດຕໍ່ (ບໍ່ບັງຄັບ)
                </span>
              </label>
              {shopPhone && !contactLinks.phone && (
                <button
                  type="button"
                  onClick={() => updateField('phone', formatContactPhoneDisplay(shopPhone))}
                  className="text-[11px] font-bold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  + ໃຊ້ເບີຮ້ານ
                </button>
              )}
            </div>
            <input
              type="tel"
              value={contactLinks.phone}
              onChange={(e) => updateField('phone', e.target.value)}
              placeholder="ປ່ອຍວ່າງຖ້າບໍ່ຕ້ອງການສະແດງເບີໂທ"
              className={inputCls}
            />
            <p className="text-[11px] text-slate-400 mt-1">
              ຖ້າບໍ່ໄດ້ບັນທຶກເບີໂທ ລະບົບຈະບໍ່ສະແດງປຸ່ມໂທໃນໜ້າລິ້ງ
            </p>
          </div>

          {/* Facebook Page */}
          <div>
            <label className={lbl}>Facebook Page</label>
            <input
              type="text"
              value={contactLinks.facebook}
              onChange={(e) => updateField('facebook', e.target.value)}
              placeholder="ວາງລິ້ງເພຈ https://facebook.com/... ຫຼື ຊື່ username"
              className={inputCls}
            />
            {contactLinks.facebook ? (
              facebookPreviewHref ? (
                isFacebookShareUrl(contactLinks.facebook) ? (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-1 leading-relaxed">
                    ⚠️ ລິ້ງນີ້ເປັນລິ້ງແຊຣ໌ Facebook (/share/) ອາດເປີດບໍ່ໄດ້ໃນ TikTok — ແນະນຳໃຫ້ໃຊ້ລິ້ງໜ້າເພຈໂດຍກົງ ເຊັ່ນ https://www.facebook.com/profile.php?id=... ຫຼື ຊື່ username ຂອງເພຈ
                  </p>
                ) : (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 truncate">
                    ✓ ປຸ່ມພ້ອມໃຊ້ງານ: {facebookPreviewHref}
                  </p>
                )
              ) : (
                <p className="text-[11px] text-rose-500 font-semibold mt-1">
                  ລິ້ງບໍ່ຖືກຕ້ອງ — ກະລຸນາວາງລິ້ງ https://www.facebook.com/... ຫຼື username ບໍ່ມີຍະຫວ່າງ
                </p>
              )
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                ແນະນຳໃຊ້ລິ້ງໜ້າເພຈໂດຍກົງ https://www.facebook.com/... ຫຼື username (ຫຼີກເວັ້ນລິ້ງ /share/)
              </p>
            )}

            {/* Per-channel Facebook Response Speed */}
            <div className="mt-2.5 p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-500/8 border border-blue-200/70 dark:border-blue-500/20">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-extrabold text-blue-800 dark:text-blue-300 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>ປ້າຍຄວາມໄວຕອບ Facebook</span>
                </label>
                {contactLinks.facebookResponseTime && (
                  <button
                    type="button"
                    onClick={() => updateField('facebookResponseTime', '')}
                    className="text-[10.5px] font-bold text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    ເຊື່ອງ
                  </button>
                )}
              </div>
              <input
                type="text"
                maxLength={60}
                value={contactLinks.facebookResponseTime}
                onChange={(e) => updateField('facebookResponseTime', e.target.value)}
                placeholder="ເຊັ່ນ ຕອບໃນ 15-30 ນາທີ (ປ່ອຍວ່າງເພື່ອເຊື່ອງ)"
                className="w-full h-9 bg-white dark:bg-slate-900/80 border border-blue-200/80 dark:border-blue-500/25 rounded-lg px-2.5 text-[12.5px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-blue-500"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {CHANNEL_RESPONSE_PRESETS.map((p) => (
                  <button
                    key={`fb-${p.label}`}
                    type="button"
                    onClick={() => updateField('facebookResponseTime', p.text)}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                      contactLinks.facebookResponseTime.trim() === p.text
                        ? 'bg-[#1877F2] text-white'
                        : 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Instagram */}
          <div>
            <label className={lbl}>Instagram (IG)</label>
            <input
              type="text"
              value={contactLinks.instagram}
              onChange={(e) => updateField('instagram', e.target.value)}
              placeholder="@yourshop ຫຼື ລິ້ງ instagram.com/..."
              className={inputCls}
            />
            {contactLinks.instagram && !instagramPreviewHref ? (
              <p className="text-[11px] text-rose-500 font-semibold mt-1">
                ຮູບແບບ IG ບໍ່ຖືກຕ້ອງ — ໃສ່ @username ຫຼື ລິ້ງ https://instagram.com/...
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                ໃສ່ @username ຫຼື ລິ້ງໂປຣໄຟລ໌ IG ໄດ້ເລີຍ
              </p>
            )}
            {contactLinks.instagram && (
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={60}
                  value={contactLinks.instagramResponseTime}
                  onChange={(e) => updateField('instagramResponseTime', e.target.value)}
                  placeholder="ປ້າຍເວລາຕອບ IG (ເຊັ່ນ ຕອບໃນ 30 ນາທີ)"
                  className="flex-1 h-8 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 text-[12px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-pink-500"
                />
              </div>
            )}
          </div>

          {/* TikTok */}
          <div>
            <label className={lbl}>TikTok</label>
            <input
              type="text"
              value={contactLinks.tiktok}
              onChange={(e) => updateField('tiktok', e.target.value)}
              placeholder="@yourshop ຫຼື ລິ້ງ tiktok.com/@..."
              className={inputCls}
            />
            {contactLinks.tiktok && !tiktokPreviewHref ? (
              <p className="text-[11px] text-rose-500 font-semibold mt-1">
                ຮູບແບບ TikTok ບໍ່ຖືກຕ້ອງ — ໃສ່ @username ຫຼື ລິ້ງ https://tiktok.com/@...
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">
                ໃສ່ @username ຫຼື ລິ້ງຊ່ອງ TikTok ຂອງຮ້ານ
              </p>
            )}
            {contactLinks.tiktok && (
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="text"
                  maxLength={60}
                  value={contactLinks.tiktokResponseTime}
                  onChange={(e) => updateField('tiktokResponseTime', e.target.value)}
                  placeholder="ປ້າຍເວລາຕອບ TikTok (ເຊັ່ນ ຕອບໃນ 1 ຊົ່ວໂມງ)"
                  className="flex-1 h-8 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 text-[12px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-slate-500"
                />
              </div>
            )}
          </div>

          {/* Location / Hours */}
          <div>
            <label className={lbl}>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-rose-500" />
                ທີ່ຕັ້ງ / ເວລາເປີດຮ້ານ (ບໍ່ບັງຄັບ)
              </span>
            </label>
            <input
              type="text"
              value={contactLinks.location}
              onChange={(e) => updateField('location', e.target.value)}
              maxLength={140}
              placeholder="ເຊັ່ນ: ນະຄອນຫຼວງວຽງຈັນ · ເປີດ 08:00 - 21:00"
              className={inputCls}
            />
          </div>
        </div>

        {/* Theme Customization */}
        <div className="pt-1">
          <label className={lbl}>
            <span className="inline-flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-violet-500" />
              ໂທນສີໜ້າ Contact Link
            </span>
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CONTACT_LINK_THEMES.map((t) => {
              const selected = contactLinks.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateField('theme', t.id)}
                  className={`px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                    selected
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-500/15 ring-2 ring-teal-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 hover:border-slate-300'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full border shrink-0 ${t.swatch} ${t.ring}`} />
                  <span className="text-[12px] font-bold text-slate-800 dark:text-slate-100 truncate">
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bio / Tagline */}
        <div>
          <label className={lbl}>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-indigo-500" />
              ຄຳແນະນຳຮ້ານສັ້ນໆ (Bio)
            </span>
          </label>
          <textarea
            rows={2}
            maxLength={180}
            value={contactLinks.bio}
            onChange={(e) => updateField('bio', e.target.value)}
            placeholder="ເຊັ່ນ: ຮັບພຣີອໍເດີສິນຄ້າແທ້ ລາຄາຖືກ ຈັດສົ່ງໄວທົ່ວປະເທດ ✨"
            className="w-full bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700/80 rounded-xl px-3.5 py-2.5 text-[14px] font-medium text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 outline-none transition-all focus:bg-white dark:focus:bg-slate-800 focus:border-violet-500 focus:ring-4 focus:ring-violet-500/10 resize-none"
          />
        </div>

        {/* Extra Shop Shortcuts */}
        <div className="space-y-2.5 pt-1">
          {allowStorefront && (
            <Toggle
              checked={contactLinks.showStorefront}
              onChange={() => updateField('showStorefront', !contactLinks.showStorefront)}
              label="ສະແດງປຸ່ມເຂົ້າໜ້າຮ້ານອອນລາຍ"
              desc="ເພີ່ມປຸ່ມລັດໃຫ້ລູກຄ້າກົດເຂົ້າເບິ່ງສິນຄ້າໃນໜ້າຮ້ານໄດ້ທັນທີ"
            />
          )}
          <Toggle
            checked={contactLinks.showStockCatalog}
            onChange={() => updateField('showStockCatalog', !contactLinks.showStockCatalog)}
            label="ສະແດງປຸ່ມສິນຄ້າພ້ອມສົ່ງ (Stock)"
            desc="ສະແດງປຸ່ມເບິ່ງແຄັດຕາລັອກສິນຄ້າພ້ອມສົ່ງ (ເມື່ອຮ້ານເປີດໃຊ້ງານ Stock Catalog)"
          />
        </div>
      </SettingSection>
    </div>
  );
}
