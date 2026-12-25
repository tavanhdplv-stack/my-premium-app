'use client';

import React, { useEffect, useState } from 'react';
import {
  Phone,
  MapPin,
  Store,
  Package,
  Share2,
  Check,
  Copy,
  ChevronRight,
  Clock,
  Loader2,
  BadgeCheck,
  X,
} from 'lucide-react';
import { supabase } from '@/app/lib/supabase';
import { copyToClipboard } from '@/app/lib/clipboard';
import { getStorefrontBaseUrl, getStorefrontShopUrl } from '@/app/lib/siteUrls';
import WhatsAppIcon from '@/app/storefront/components/WhatsAppIcon';
import {
  type ShopContactLinks,
  type ContactLinkTheme,
  DEFAULT_SHOP_CONTACT_LINKS,
  sanitizeShopContactLinks,
  buildCallHref,
  buildWhatsAppHref,
  buildWhatsAppNativeDeepLink,
  isTikTokInAppBrowser,
  buildFacebookHref,
  buildInstagramHref,
  buildTikTokHref,
  formatContactPhoneDisplay,
  extractDisplayHandle,
  extractShopSlugFromContactLocation,
} from '@/app/lib/contactLinks';

interface PublicContactProfile {
  shopSlug: string;
  shopName: string;
  shopPhone: string;
  shopLogo: string;
  allowStorefront: boolean;
  allowStockCatalog: boolean;
  contactLinks: ShopContactLinks;
}

const THEME_STYLES: Record<
  ContactLinkTheme,
  {
    pageBg: string;
    waveFillPrimary: string;
    waveFillSecondary: string;
    waveStroke: string;
    cardBg: string;
    avatarRing: string;
    titleText: string;
    subText: string;
    mutedText: string;
    divider: string;
    statusPill: string;
    locationPill: string;
    rowCard: string;
    rowTitle: string;
    rowSub: string;
    rowBadge: string;
    chevron: string;
    shareBtn: string;
    storeBtn: string;
    stockBtn: string;
    handlePill: string;
  }
> = {
  cream: {
    pageBg: 'bg-[#F4FAF7] text-[#0D2B27]',
    waveFillPrimary: '#0F766E',
    waveFillSecondary: '#14B8A6',
    waveStroke: '#0F766E',
    cardBg:
      'bg-white/78 backdrop-blur-2xl border-white shadow-[0_24px_56px_-20px_rgba(15,118,110,0.18),0_2px_10px_-2px_rgba(15,118,110,0.05),inset_0_1px_0_rgba(255,255,255,1)]',
    avatarRing:
      'ring-white bg-white shadow-[0_12px_28px_-8px_rgba(15,118,110,0.22)]',
    titleText: 'text-[#0B2925]',
    subText: 'text-[#3F635D]',
    mutedText: 'text-[#5C7D77]',
    divider: 'border-[#0F766E]/10',
    statusPill: 'bg-white/85 backdrop-blur-md border-emerald-100 text-[#0F766E]',
    locationPill: 'bg-[#EEF7F4] border border-[#0F766E]/10 text-[#1F5049]',
    rowCard:
      'bg-white/85 hover:bg-white backdrop-blur-xl border-[#E3EFEA] shadow-[0_6px_20px_-10px_rgba(15,118,110,0.12)]',
    rowTitle: 'text-[#0B2925]',
    rowSub: 'text-[#55746E]',
    rowBadge:
      'bg-white text-[#0F5E56] border-[#DCECE6] shadow-[0_4px_12px_-4px_rgba(15,118,110,0.14)]',
    chevron: 'text-[#6A8E88] group-hover:text-[#0F766E]',
    shareBtn:
      'bg-white/85 hover:bg-white backdrop-blur-md text-[#0F514C] border-[#DCECE6] shadow-2xs',
    storeBtn:
      'bg-[#0F766E] hover:bg-[#0D665F] text-white shadow-[0_12px_26px_-10px_rgba(15,118,110,0.45)]',
    stockBtn:
      'bg-white/85 hover:bg-white border-[#DCECE6] text-[#0F514C]',
    handlePill: 'bg-white/80 backdrop-blur-md border border-[#DCECE6] text-[#3F635D]',
  },
  rose: {
    pageBg: 'bg-[#FCF7F8] text-[#261A1D]',
    waveFillPrimary: '#BE5A73',
    waveFillSecondary: '#E59AA9',
    waveStroke: '#BE5A73',
    cardBg:
      'bg-white/80 backdrop-blur-2xl border-white shadow-[0_24px_56px_-20px_rgba(136,62,78,0.16),inset_0_1px_0_rgba(255,255,255,1)]',
    avatarRing: 'ring-white bg-white shadow-[0_12px_28px_-8px_rgba(136,62,78,0.18)]',
    titleText: 'text-[#261A1D]',
    subText: 'text-[#6B4F55]',
    mutedText: 'text-[#8C6A72]',
    divider: 'border-[#8C6A72]/12',
    statusPill: 'bg-white/85 backdrop-blur-md border-rose-100 text-[#0F766E]',
    locationPill: 'bg-[#FAF0F2] border border-rose-200/50 text-[#6B4F55]',
    rowCard:
      'bg-white/88 hover:bg-white backdrop-blur-xl border-[#F0DFE3] shadow-[0_6px_20px_-10px_rgba(120,53,68,0.1)]',
    rowTitle: 'text-[#261A1D]',
    rowSub: 'text-[#7D5E65]',
    rowBadge: 'bg-white text-[#6B4F55] border-[#EED9DE] shadow-xs',
    chevron: 'text-[#B28F96] group-hover:text-[#5B3E44]',
    shareBtn: 'bg-white/85 hover:bg-white backdrop-blur-md text-[#5B3E44] border-[#EED9DE]',
    storeBtn: 'bg-[#2B1D21] hover:bg-[#3B282E] text-white',
    stockBtn: 'bg-white/85 hover:bg-white border-[#EED9DE] text-[#7F2D3C]',
    handlePill: 'bg-white/80 backdrop-blur-md border border-[#EED9DE] text-[#7D5E65]',
  },
  minimal: {
    pageBg: 'bg-[#F6F8FA] text-[#111E1C]',
    waveFillPrimary: '#334155',
    waveFillSecondary: '#64748B',
    waveStroke: '#475569',
    cardBg:
      'bg-white/82 backdrop-blur-2xl border-white shadow-[0_22px_54px_-18px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,1)]',
    avatarRing: 'ring-white bg-white shadow-[0_12px_26px_-8px_rgba(15,23,42,0.14)]',
    titleText: 'text-[#111E1C]',
    subText: 'text-[#475569]',
    mutedText: 'text-[#64748B]',
    divider: 'border-slate-900/10',
    statusPill: 'bg-white/85 backdrop-blur-md border-slate-200 text-[#0F766E]',
    locationPill: 'bg-slate-100/80 border border-slate-200/70 text-[#475569]',
    rowCard:
      'bg-white/90 hover:bg-white backdrop-blur-xl border-slate-200/80 shadow-[0_6px_18px_-10px_rgba(15,23,42,0.08)]',
    rowTitle: 'text-[#111E1C]',
    rowSub: 'text-[#52606D]',
    rowBadge: 'bg-white text-[#334155] border-slate-200 shadow-xs',
    chevron: 'text-[#94A3B8] group-hover:text-[#0F766E]',
    shareBtn: 'bg-white/85 hover:bg-white backdrop-blur-md text-[#334155] border-slate-200',
    storeBtn: 'bg-[#0F172A] hover:bg-[#1E293B] text-white',
    stockBtn: 'bg-white/85 hover:bg-white border-slate-200 text-[#1E293B]',
    handlePill: 'bg-white/82 backdrop-blur-md border border-slate-200 text-[#475569]',
  },
  dark: {
    pageBg: 'bg-[#071614] text-[#F2FBF8]',
    waveFillPrimary: '#14B8A6',
    waveFillSecondary: '#10B981',
    waveStroke: '#5EEAD4',
    cardBg:
      'bg-[#0E2522]/76 backdrop-blur-2xl border-white/14 shadow-[0_28px_70px_-20px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.16)]',
    avatarRing: 'ring-[#173A34] bg-[#102B27] shadow-[0_14px_32px_-8px_rgba(0,0,0,0.65)]',
    titleText: 'text-white',
    subText: 'text-[#A7CBC4]',
    mutedText: 'text-[#7AA8A0]',
    divider: 'border-white/12',
    statusPill: 'bg-emerald-500/15 backdrop-blur-md border-emerald-400/30 text-emerald-200',
    locationPill: 'bg-white/8 backdrop-blur-md border border-white/12 text-[#C8E6E0]',
    rowCard:
      'bg-white/[0.07] hover:bg-white/[0.12] backdrop-blur-xl border-white/14 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]',
    rowTitle: 'text-white',
    rowSub: 'text-[#A7CBC4]',
    rowBadge: 'bg-[#12352F]/90 backdrop-blur-md text-[#CCFBF1] border-white/20 shadow-xs',
    chevron: 'text-[#7AA8A0] group-hover:text-white',
    shareBtn: 'bg-white/10 hover:bg-white/16 backdrop-blur-md text-white/90 border-white/16',
    storeBtn: 'bg-white/92 hover:bg-white text-[#07211E]',
    stockBtn: 'bg-white/[0.08] hover:bg-white/[0.14] backdrop-blur-lg border-white/15 text-white',
    handlePill: 'bg-white/[0.07] backdrop-blur-md border border-white/12 text-[#8AB8B0]',
  },
};

/**
 * Modern, ultra-clean minimalist silk wave backdrop (top & bottom flowing Bezier curves + fine contour lines).
 * Designed to look crisp, calm, editorial, and trustworthy behind the frosted Glassmorphism card.
 */
function ModernWaveBackdrop({
  fillPrimary,
  fillSecondary,
  strokeColor,
}: {
  fillPrimary: string;
  fillSecondary: string;
  strokeColor: string;
}) {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      {/* Top Sweeping Silk Wave */}
      <svg
        className="absolute top-0 inset-x-0 w-full h-[38vh] min-h-[220px]"
        viewBox="0 0 1440 420"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M0,0 L1440,0 L1440,180 C1180,275 880,105 540,195 C290,260 120,230 0,165 Z"
          fill={fillPrimary}
          fillOpacity="0.085"
        />
        <path
          d="M0,0 L1440,0 L1440,120 C1120,210 820,45 460,155 C240,222 100,190 0,130 Z"
          fill={fillSecondary}
          fillOpacity="0.065"
        />
        <path
          d="M0,185 C220,260 440,255 680,175 C940,88 1210,145 1440,225"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeOpacity="0.18"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0,225 C280,295 510,270 760,195 C1010,120 1240,165 1440,255"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1"
          strokeOpacity="0.11"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Bottom Sweeping Silk Wave */}
      <svg
        className="absolute bottom-0 inset-x-0 w-full h-[42vh] min-h-[250px]"
        viewBox="0 0 1440 440"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M0,260 C240,175 510,305 820,215 C1080,140 1280,180 1440,235 L1440,440 L0,440 Z"
          fill={fillPrimary}
          fillOpacity="0.095"
        />
        <path
          d="M0,315 C290,235 580,350 900,255 C1140,185 1310,225 1440,280 L1440,440 L0,440 Z"
          fill={fillSecondary}
          fillOpacity="0.07"
        />
        <path
          d="M0,225 C260,145 530,270 840,185 C1095,115 1285,155 1440,210"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.6"
          strokeOpacity="0.2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0,265 C290,190 560,305 870,220 C1120,150 1300,190 1440,245"
          fill="none"
          stroke={strokeColor}
          strokeWidth="1.1"
          strokeOpacity="0.13"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M0,305 C320,235 590,340 900,260 C1145,195 1315,230 1440,282"
          fill="none"
          stroke={strokeColor}
          strokeWidth="0.9"
          strokeOpacity="0.08"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

function FacebookGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.84c0-2.52 1.49-3.91 3.78-3.91 1.09 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.91h-2.34V22c4.78-.76 8.43-4.92 8.43-9.94Z" />
    </svg>
  );
}

function MessengerGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.93 1.13.7l1.98-.87c.17-.08.36-.09.54-.04.9.25 1.87.38 2.89.38 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2Zm5.99 7.45-2.93 4.65a1.5 1.5 0 0 1-2.17.4l-2.33-1.75a.6.6 0 0 0-.72 0l-3.15 2.39c-.42.32-.97-.18-.69-.63l2.93-4.65a1.5 1.5 0 0 1 2.17-.4l2.33 1.75a.6.6 0 0 0 .72 0l3.15-2.39c.42-.32.97.18.69.63Z" />
    </svg>
  );
}

function InstagramGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.65 1.55a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
    </svg>
  );
}

function TikTokGlyph({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z" />
    </svg>
  );
}

export default function ShopContactLinkPage() {
  const [profile, setProfile] = useState<PublicContactProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [copiedWaNumber, setCopiedWaNumber] = useState(false);
  const [isTikTokWebView, setIsTikTokWebView] = useState(false);
  const [showTikTokWaHelp, setShowTikTokWaHelp] = useState(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      setIsTikTokWebView(isTikTokInAppBrowser(navigator.userAgent || ''));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const slug =
      typeof window !== 'undefined'
        ? extractShopSlugFromContactLocation(window.location.pathname, window.location.search)
        : 'namfon';

    const loadProfile = async () => {
      try {
        const { data, error: rpcErr } = await supabase.rpc('get_public_shop_profile', {
          p_shop_id: slug,
        });
        if (cancelled) return;
        if (rpcErr || !data || typeof data !== 'object') {
          setError(true);
          return;
        }
        const raw = data as Record<string, unknown>;
        const nextProfile: PublicContactProfile = {
          shopSlug: String(raw.shopSlug || slug).trim() || slug,
          shopName: String(raw.shopName || 'PreOrder').trim() || 'PreOrder',
          shopPhone: String(raw.shopPhone || '').trim(),
          shopLogo: String(raw.shopLogo || '').trim(),
          allowStorefront: raw.allowStorefront === true,
          allowStockCatalog: raw.allowStockCatalog === true,
          contactLinks: sanitizeShopContactLinks(raw.contactLinks || DEFAULT_SHOP_CONTACT_LINKS),
        };
        setProfile(nextProfile);
        if (typeof document !== 'undefined') {
          document.title = nextProfile.shopName;
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleShare = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (!shareUrl) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: profile ? profile.shopName : 'Contact',
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  if (loading) {
    return (
      <div className="relative min-h-screen flex flex-col items-center justify-center bg-[#F4FAF7] px-6">
        <ModernWaveBackdrop
          fillPrimary={THEME_STYLES.cream.waveFillPrimary}
          fillSecondary={THEME_STYLES.cream.waveFillSecondary}
          strokeColor={THEME_STYLES.cream.waveStroke}
        />
        <div className="relative z-10 w-12 h-12 rounded-2xl bg-white/80 backdrop-blur-xl border border-white shadow-lg flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="relative min-h-screen flex flex-col items-center justify-center bg-[#F4FAF7] px-6 text-center">
        <ModernWaveBackdrop
          fillPrimary={THEME_STYLES.cream.waveFillPrimary}
          fillSecondary={THEME_STYLES.cream.waveFillSecondary}
          strokeColor={THEME_STYLES.cream.waveStroke}
        />
        <div className="relative z-10 max-w-sm w-full bg-white/85 backdrop-blur-2xl rounded-3xl border border-white p-7 shadow-[0_24px_60px_-18px_rgba(15,118,110,0.18)]">
          <p className="text-base font-bold text-[#0B2925]">ບໍ່ພົບຂໍ້ມູນຮ້ານຄ້ານີ້</p>
          <p className="mt-1.5 text-xs text-[#466C66]">
            ກະລຸນາກວດສອບລິ້ງຕິດຕໍ່ອີກຄັ້ງ ຫຼື ຕິດຕໍ່ເຈົ້າຂອງຮ້ານ
          </p>
        </div>
      </div>
    );
  }

  const links = profile.contactLinks;
  const theme = THEME_STYLES[links.theme || 'cream'] || THEME_STYLES.cream;

  const whatsappHref = buildWhatsAppHref(links.whatsapp, links.whatsappMessage);
  const whatsappNativeHref = buildWhatsAppNativeDeepLink(links.whatsapp, links.whatsappMessage);
  const callHref = buildCallHref(links.phone);
  const facebookHref = buildFacebookHref(links.facebook);
  const instagramHref = buildInstagramHref(links.instagram);
  const tiktokHref = buildTikTokHref(links.tiktok);

  const handleWhatsAppClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isTikTokWebView) return;
    e.preventDefault();
    if (typeof window === 'undefined') return;
    const openedAt = Date.now();
    if (whatsappNativeHref) {
      window.location.href = whatsappNativeHref;
      window.setTimeout(() => {
        if (!document.hidden && Date.now() - openedAt < 2500) {
          setShowTikTokWaHelp(true);
        }
      }, 700);
    } else {
      setShowTikTokWaHelp(true);
    }
  };

  const isMessengerLink = /^https?:\/\/(www\.)?m\.me\//i.test(facebookHref);
  const fbDisplay = extractDisplayHandle(links.facebook, '');
  const igDisplay = extractDisplayHandle(links.instagram, '@');
  const ttDisplay = extractDisplayHandle(links.tiktok, '@');

  const phoneDisplay = formatContactPhoneDisplay(links.phone);
  const whatsappDisplay = /^(https?:\/\/)?(wa\.me|api\.whatsapp|chat\.whatsapp)/i.test(links.whatsapp)
    ? 'ແຊັດສອບຖາມ & ສັ່ງຊື້ທັນທີ'
    : formatContactPhoneDisplay(links.whatsapp);

  const storefrontHref =
    profile.allowStorefront && links.showStorefront
      ? getStorefrontShopUrl(profile.shopSlug)
      : '';
  const stockCatalogHref =
    profile.allowStockCatalog && links.showStockCatalog
      ? `${getStorefrontBaseUrl()}/stock?shop=${encodeURIComponent(profile.shopSlug)}`
      : '';

  const hasAnyChannel = Boolean(
    whatsappHref || callHref || facebookHref || instagramHref || tiktokHref || storefrontHref || stockCatalogHref
  );

  return (
    <div className={`relative min-h-screen overflow-hidden ${theme.pageBg} px-4 py-7 sm:py-12 flex flex-col items-center justify-center transition-colors`}>
      <ModernWaveBackdrop
        fillPrimary={theme.waveFillPrimary}
        fillSecondary={theme.waveFillSecondary}
        strokeColor={theme.waveStroke}
      />

      <main className="relative z-10 w-full max-w-[404px]">
        {/* Seamless Unified Frosted Glassmorphism Card (no split header line) */}
        <div className={`relative rounded-[32px] border overflow-hidden ${theme.cardBg}`}>
          {/* Subtle top glass specular shine */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/95 to-transparent pointer-events-none" />

          {/* Floating Share Pill */}
          <button
            type="button"
            onClick={handleShare}
            aria-label="ແຊຣ໌ລິ້ງ"
            className={`absolute top-4 right-4 z-10 h-8 px-3 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer ${theme.shareBtn}`}
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>ຄັດລອກແລ້ວ</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span>ແຊຣ໌</span>
              </>
            )}
          </button>

          {/* Unified Card Body */}
          <div className="px-5 sm:px-6 pt-9 pb-6 text-center">
            {/* Centered Shop Logo with Soft Frosted Halo */}
            <div className="relative inline-flex items-center justify-center">
              <div className="absolute -inset-2 rounded-full bg-gradient-to-tr from-[#0F766E]/20 via-white/70 to-[#14B8A6]/25 blur-md pointer-events-none" />
              <div className={`relative w-[96px] h-[96px] rounded-full ring-[5px] overflow-hidden flex items-center justify-center ${theme.avatarRing}`}>
                {profile.shopLogo ? (
                  <img
                    src={profile.shopLogo}
                    alt={profile.shopName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Store className="w-9 h-9 opacity-45" />
                )}
              </div>
              <span
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-white/95 backdrop-blur-md flex items-center justify-center shadow-sm ring-2 ring-white/80"
                title="Verified Shop"
              >
                <BadgeCheck className="w-5 h-5 text-[#1D9BF0] fill-[#1D9BF0]/15" />
              </span>
            </div>

            {/* Shop Name */}
            <h1 className={`mt-3 text-[21px] font-extrabold tracking-tight leading-snug ${theme.titleText}`}>
              {profile.shopName}
            </h1>

            {/* Bio */}
            {links.bio && (
              <p className={`mt-3 text-[13px] font-medium leading-relaxed whitespace-pre-line ${theme.subText}`}>
                {links.bio}
              </p>
            )}

            {/* Location / Hours */}
            {links.location && (
              <div className="mt-2.5 flex justify-center">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold ${theme.locationPill}`}>
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{links.location}</span>
                </span>
              </div>
            )}

            {/* Divider Label */}
            <div className={`mt-5 mb-3.5 pt-4 border-t ${theme.divider} flex items-center justify-between`}>
              <span className={`text-[11px] font-bold uppercase tracking-[0.08em] ${theme.mutedText}`}>
                ຊ່ອງທາງຕິດຕໍ່
              </span>
              <span className={`text-[11px] font-medium ${theme.mutedText}`}>
                ແຕະເພື່ອຕິດຕໍ່ທັນທີ
              </span>
            </div>

            {/* Contact Buttons */}
            <div className="space-y-4 pt-1 text-left">
              {/* 1. WhatsApp (Primary Emerald-Jade Glass CTA) */}
              {whatsappHref && (
                <a
                  href={isTikTokWebView && whatsappNativeHref ? whatsappNativeHref : whatsappHref}
                  onClick={handleWhatsAppClick}
                  className="relative group w-full px-4 py-3.5 rounded-2xl bg-gradient-to-r from-[#0F8A56]/92 via-[#15A362]/90 to-[#0F766E]/92 hover:from-[#0D7B4C] hover:to-[#0C6861] backdrop-blur-md border border-white/40 text-white shadow-[0_14px_30px_-10px_rgba(15,118,110,0.52),inset_0_1px_0_rgba(255,255,255,0.42)] flex items-center justify-between gap-3 active:scale-[0.985] transition-all"
                >
                  {links.whatsappResponseTime && (
                    <span className="absolute -top-2.5 right-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/92 backdrop-blur-md text-[#0F766E] border border-white shadow-[0_4px_12px_-3px_rgba(15,118,110,0.28)] text-[10px] font-extrabold whitespace-nowrap">
                      <span className="relative flex h-1.5 w-1.5 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                      </span>
                      <span>{links.whatsappResponseTime}</span>
                    </span>
                  )}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-white/20 border border-white/25 backdrop-blur-xs flex items-center justify-center shrink-0 shadow-inner">
                      <WhatsAppIcon className="w-5 h-5 text-white" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[14.5px] font-extrabold block leading-tight whitespace-nowrap">
                        ແຊັດ WhatsApp
                      </span>
                      {whatsappDisplay && (
                        <span className="text-[12.5px] font-semibold text-white/90 block truncate mt-0.5 font-mono">
                          {whatsappDisplay}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight className="w-4.5 h-4.5 text-white/85 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </a>
              )}

              {/* 2. Facebook Page / Messenger (same-tab navigation — avoids in-app WebView popup blocking) */}
              {facebookHref && (
                <a
                  href={facebookHref}
                  className={`relative group w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.985] transition-all ${theme.rowCard}`}
                >
                  {links.facebookResponseTime && (
                    <span className={`absolute -top-2.5 right-3 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${theme.rowBadge}`}>
                      <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      <span>{links.facebookResponseTime}</span>
                    </span>
                  )}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${
                        isMessengerLink
                          ? 'bg-gradient-to-tr from-[#0084FF] via-[#6C5CE7] to-[#A033FF]'
                          : 'bg-[#1877F2]'
                      }`}
                    >
                      {isMessengerLink ? (
                        <MessengerGlyph className="w-5 h-5" />
                      ) : (
                        <FacebookGlyph className="w-5 h-5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <span className={`text-[14.5px] font-extrabold block leading-tight whitespace-nowrap ${theme.rowTitle}`}>
                        {isMessengerLink ? 'Facebook Messenger' : 'Facebook Page'}
                      </span>
                      <span className={`text-[12px] font-medium block truncate mt-0.5 ${theme.rowSub}`}>
                        {fbDisplay || (isMessengerLink ? 'ແຊັດຖາມທັນທີ' : 'ເບິ່ງເພຈຮ້ານ')}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className={`w-4.5 h-4.5 shrink-0 group-hover:translate-x-0.5 transition-all ${theme.chevron}`} />
                </a>
              )}

              {/* 3. Direct Phone Call (only shown if explicitly entered) */}
              {callHref && (
                <div className="flex items-stretch gap-2">
                  <a
                    href={callHref}
                    className={`group flex-1 px-3.5 py-3 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.985] transition-all min-w-0 ${theme.rowCard}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-xl bg-teal-600/12 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                        <Phone className="w-4.5 h-4.5" />
                      </span>
                      <div className="min-w-0">
                        <span className={`text-[14px] font-extrabold block leading-tight ${theme.rowTitle}`}>
                          ໂທຫາຮ້ານ
                        </span>
                        <span className={`text-[12px] font-semibold block truncate mt-0.5 font-mono ${theme.rowSub}`}>
                          {phoneDisplay}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-all ${theme.chevron}`} />
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(phoneDisplay || links.phone);
                      if (ok) {
                        setCopiedPhone(true);
                        setTimeout(() => setCopiedPhone(false), 1800);
                      }
                    }}
                    title="ຄັດລອກເບີໂທ"
                    className={`px-3.5 rounded-2xl border flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${theme.rowCard} ${theme.rowSub}`}
                  >
                    {copiedPhone ? (
                      <Check className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
              )}

              {/* 4. Instagram */}
              {instagramHref && (
                <a
                  href={instagramHref}
                  className={`relative group w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.985] transition-all ${theme.rowCard}`}
                >
                  {links.instagramResponseTime && (
                    <span className={`absolute -top-2.5 right-3 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${theme.rowBadge}`}>
                      <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      <span>{links.instagramResponseTime}</span>
                    </span>
                  )}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shrink-0">
                      <InstagramGlyph className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <span className={`text-[14.5px] font-extrabold block leading-tight whitespace-nowrap ${theme.rowTitle}`}>
                        Instagram
                      </span>
                      <span className={`text-[12px] font-medium block truncate mt-0.5 ${theme.rowSub}`}>
                        {igDisplay || 'ເບິ່ງ Instagram ຮ້ານ'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className={`w-4.5 h-4.5 shrink-0 group-hover:translate-x-0.5 transition-all ${theme.chevron}`} />
                </a>
              )}

              {/* 5. TikTok */}
              {tiktokHref && (
                <a
                  href={tiktokHref}
                  className={`relative group w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.985] transition-all ${theme.rowCard}`}
                >
                  {links.tiktokResponseTime && (
                    <span className={`absolute -top-2.5 right-3 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${theme.rowBadge}`}>
                      <Clock className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      <span>{links.tiktokResponseTime}</span>
                    </span>
                  )}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#111114] text-white flex items-center justify-center shrink-0 ring-1 ring-white/10">
                      <TikTokGlyph className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <span className={`text-[14.5px] font-extrabold block leading-tight whitespace-nowrap ${theme.rowTitle}`}>
                        TikTok
                      </span>
                      <span className={`text-[12px] font-medium block truncate mt-0.5 ${theme.rowSub}`}>
                        {ttDisplay || 'ເບິ່ງຊ່ອງ TikTok ຮ້ານ'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className={`w-4.5 h-4.5 shrink-0 group-hover:translate-x-0.5 transition-all ${theme.chevron}`} />
                </a>
              )}

              {/* 6. Shop Storefront / Stock Catalog */}
              {(storefrontHref || stockCatalogHref) && (
                <div className={`pt-3 mt-3 border-t ${theme.divider} space-y-2`}>
                  {storefrontHref && (
                    <a
                      href={storefrontHref}
                      className={`group w-full px-4 py-3 rounded-2xl flex items-center justify-between gap-3 active:scale-[0.985] transition-all ${theme.storeBtn}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Store className="w-4.5 h-4.5 shrink-0 opacity-90" />
                        <span className="text-[13.5px] font-bold truncate">
                          ເຂົ້າຊົມໜ້າຮ້ານອອນລາຍ
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </a>
                  )}

                  {stockCatalogHref && (
                    <a
                      href={stockCatalogHref}
                      className={`group w-full px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 active:scale-[0.985] transition-all ${theme.stockBtn}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Package className="w-4.5 h-4.5 shrink-0" />
                        <span className="text-[13.5px] font-bold truncate">
                          ເບິ່ງສິນຄ້າພ້ອມສົ່ງ (Stock)
                        </span>
                      </div>
                      <ChevronRight className="w-4 h-4 opacity-70 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </a>
                  )}
                </div>
              )}

              {!hasAnyChannel && (
                <div className={`py-8 text-center text-xs font-medium ${theme.mutedText}`}>
                  ຮ້ານຄ້າຍັງບໍ່ທັນໄດ້ເພີ່ມຊ່ອງທາງຕິດຕໍ່
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Minimal Frosted Handle Pill */}
        <div className="mt-4 flex justify-center">
          <span className={`px-3.5 py-1 rounded-full text-[11px] font-semibold tracking-wide ${theme.handlePill}`}>
            @{profile.shopSlug}
          </span>
        </div>
      </main>

      {/* Ultra-Minimal Compact Frosted Sheet (when TikTok restricts direct WhatsApp open) */}
      {showTikTokWaHelp && (
        <div
          className="fixed inset-0 z-50 bg-[#041815]/50 backdrop-blur-sm flex items-center justify-center p-5"
          onClick={() => setShowTikTokWaHelp(false)}
        >
          <div
            className="w-full max-w-[340px] rounded-[26px] bg-white/92 backdrop-blur-2xl text-[#0B2925] p-5 shadow-[0_24px_60px_-14px_rgba(4,24,21,0.38)] border border-white/90"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0F8A56] to-[#0F766E] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <WhatsAppIcon className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-[14.5px] font-extrabold leading-tight truncate">
                    {profile.shopName}
                  </h3>
                  <p className="text-[11px] text-[#5B7B75] mt-0.5">
                    ເບີ WhatsApp ຂອງຮ້ານ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTikTokWaHelp(false)}
                aria-label="ປິດ"
                className="w-7 h-7 rounded-full bg-black/[0.05] hover:bg-black/[0.09] text-[#4B6B65] flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {links.whatsapp && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(formatContactPhoneDisplay(links.whatsapp) || links.whatsapp);
                  if (ok) {
                    setCopiedWaNumber(true);
                    setTimeout(() => setCopiedWaNumber(false), 2000);
                  }
                }}
                aria-label="ຄັດລອກເບີ WhatsApp"
                className="mt-4 w-full px-4 py-3 rounded-2xl bg-[#EEF7F4] hover:bg-[#E4F3EE] border border-[#0F766E]/15 flex items-center justify-between gap-3 active:scale-[0.985] transition-all cursor-pointer group"
              >
                <span className="text-[19px] font-black font-mono tracking-tight text-[#0B2925] truncate">
                  {formatContactPhoneDisplay(links.whatsapp) || links.whatsapp}
                </span>
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all shadow-2xs ${
                    copiedWaNumber
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white text-[#0F766E] border border-[#0F766E]/15 group-hover:bg-[#0F766E] group-hover:text-white'
                  }`}
                >
                  {copiedWaNumber ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </span>
              </button>
            )}

            <p className="mt-3.5 text-[11px] text-center text-[#5B7B75] leading-relaxed">
              {copiedWaNumber ? (
                <span className="font-bold text-emerald-700">✓ ຄັດລອກເບີແລ້ວ! ວາງຄົ້ນຫາໃນ WhatsApp ໄດ້ເລີຍ</span>
              ) : (
                <>
                  ຫຼື ແຕະ <strong className="text-[#0B2925]">⋯</strong> ມຸມຂວາເທິງ → <strong className="text-[#0B2925]">&ldquo;ເປີດໃນເບຣົາເຊີ&rdquo;</strong>
                </>
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
