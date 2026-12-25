// Per-shop Contact Link (Bio Link / Digital Contact Card) model & deep-link helpers.
// Each shop stores its own `contactLinks` object inside `___SYSTEM_SETTINGS*` notes
// and exposes it safely via `get_public_shop_profile(p_shop_id)`.

import { formatPhoneWithZero, getWhatsAppUrl, normalizeLaoPhone } from './phoneUtils';

export const DEFAULT_WHATSAPP_GREETING =
  'ສະບາຍດີ ຕ້ອງການສອບຖາມ / ສັ່ງຊື້ສິນຄ້າ 🛍️';

export const DEFAULT_RESPONSE_TIME = '';
export const DEFAULT_WHATSAPP_RESPONSE_TIME = 'ຕອບໄວ 5 ນາທີ';
export const DEFAULT_FACEBOOK_RESPONSE_TIME = 'ຕອບໃນ 15-30 ນາທີ';

export type ContactLinkTheme = 'cream' | 'rose' | 'minimal' | 'dark';

export const CONTACT_LINK_THEMES: ReadonlyArray<{
  id: ContactLinkTheme;
  label: string;
  swatch: string;
  ring: string;
}> = [
  { id: 'cream', label: 'ຫຍົກຂຽວໃສ', swatch: 'bg-[#D7F0E7]', ring: 'border-[#7AC4AE]' },
  { id: 'rose', label: 'ຊົມພູລະມຸນ', swatch: 'bg-[#FBF0F0]', ring: 'border-[#EBCACA]' },
  { id: 'minimal', label: 'ຂາວມິນິມອນ', swatch: 'bg-[#F4F4F5]', ring: 'border-[#D4D4D8]' },
  { id: 'dark', label: 'ດຳຫຼູຫຼາ', swatch: 'bg-[#18181B]', ring: 'border-[#3F3F46]' },
];

export const CHANNEL_RESPONSE_PRESETS = [
  { label: '1-5 ນາທີ', text: 'ຕອບໄວ 1-5 ນາທີ' },
  { label: '5 ນາທີ', text: 'ຕອບໄວ 5 ນາທີ' },
  { label: '15 ນາທີ', text: 'ຕອບໃນ 15 ນາທີ' },
  { label: '30 ນາທີ', text: 'ຕອບໃນ 30 ນາທີ' },
  { label: '1 ຊົ່ວໂມງ', text: 'ຕອບໃນ 1 ຊົ່ວໂມງ' },
] as const;

export const RESPONSE_TIME_PRESETS = [
  { label: 'ເປີດທຸກມື້', text: 'ເປີດບໍລິການທຸກມື້ · 08:00 - 21:00' },
  { label: 'ອອນລາຍຕະຫຼອດ', text: 'ພ້ອມໃຫ້ບໍລິການ · ຕອບແຊັດທຸກມື້' },
  { label: '5 ນາທີ', text: 'ຕອບໄວພາຍໃນ 5 ນາທີ' },
  { label: '15 ນາທີ', text: 'ຕອບໄວພາຍໃນ 15 ນາທີ' },
] as const;

export const WHATSAPP_GREETING_PRESETS = [
  {
    label: 'ສັ່ງຊື້ທົ່ວໄປ',
    text: 'ສະບາຍດີ ຕ້ອງການສອບຖາມ / ສັ່ງຊື້ສິນຄ້າ 🛍️',
  },
  {
    label: 'ສັ່ງພຣີອໍເດີ',
    text: 'ສະບາຍດີ ສົນໃຈສັ່ງພຣີອໍເດີສິນຄ້າ ຂໍລາຍລະອຽດແນ່ເດີ້ ✨',
  },
  {
    label: 'ສິນຄ້າພ້ອມສົ່ງ',
    text: 'ສະບາຍດີ ສົນໃຈສິນຄ້າພ້ອມສົ່ງ ຂໍເບິ່ງຮູບ ແລະ ລາຄາແນ່ເດີ້ 📦',
  },
] as const;

export interface ShopContactLinks {
  bio: string;
  phone: string;
  whatsapp: string;
  whatsappMessage: string;
  whatsappResponseTime: string;
  facebook: string;
  facebookResponseTime: string;
  instagram: string;
  instagramResponseTime: string;
  tiktok: string;
  tiktokResponseTime: string;
  location: string;
  responseTime: string;
  theme: ContactLinkTheme;
  showStorefront: boolean;
  showStockCatalog: boolean;
}

export const DEFAULT_SHOP_CONTACT_LINKS: ShopContactLinks = {
  bio: '',
  phone: '',
  whatsapp: '',
  whatsappMessage: DEFAULT_WHATSAPP_GREETING,
  whatsappResponseTime: DEFAULT_WHATSAPP_RESPONSE_TIME,
  facebook: '',
  facebookResponseTime: DEFAULT_FACEBOOK_RESPONSE_TIME,
  instagram: '',
  instagramResponseTime: '',
  tiktok: '',
  tiktokResponseTime: '',
  location: '',
  responseTime: DEFAULT_RESPONSE_TIME,
  theme: 'cream',
  showStorefront: true,
  showStockCatalog: true,
};

function cleanText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function normalizeContactTheme(raw: unknown): ContactLinkTheme {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'rose' || s === 'minimal' || s === 'dark' || s === 'cream') return s;
  return 'cream';
}

export function sanitizeShopContactLinks(raw: unknown): ShopContactLinks {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SHOP_CONTACT_LINKS };
  }
  const obj = raw as Record<string, unknown>;
  const hasKey = (k: string) =>
    Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined && obj[k] !== null;
  return {
    bio: cleanText(obj.bio, 180),
    phone: cleanText(obj.phone, 40),
    whatsapp: cleanText(obj.whatsapp, 160),
    whatsappMessage: hasKey('whatsappMessage')
      ? cleanText(obj.whatsappMessage, 300)
      : DEFAULT_WHATSAPP_GREETING,
    whatsappResponseTime: hasKey('whatsappResponseTime')
      ? cleanText(obj.whatsappResponseTime, 60)
      : DEFAULT_WHATSAPP_RESPONSE_TIME,
    facebook: cleanText(obj.facebook, 240),
    facebookResponseTime: hasKey('facebookResponseTime')
      ? cleanText(obj.facebookResponseTime, 60)
      : DEFAULT_FACEBOOK_RESPONSE_TIME,
    instagram: cleanText(obj.instagram, 160),
    instagramResponseTime: cleanText(obj.instagramResponseTime, 60),
    tiktok: cleanText(obj.tiktok, 160),
    tiktokResponseTime: cleanText(obj.tiktokResponseTime, 60),
    location: cleanText(obj.location, 140),
    responseTime: hasKey('responseTime')
      ? cleanText(obj.responseTime, 80)
      : DEFAULT_RESPONSE_TIME,
    theme: normalizeContactTheme(obj.theme),
    showStorefront: obj.showStorefront !== false,
    showStockCatalog: obj.showStockCatalog !== false,
  };
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Extracts the first embedded `http(s)://...` URL from text copied via mobile Share sheets
 * (e.g. "ดูเพจนี้บน Facebook https://www.facebook.com/share/1Abc...").
 */
function extractEmbeddedHttpUrl(raw: string): string {
  const match = raw.match(/https?:\/\/[^\s"'<>]+/i);
  if (!match) return '';
  const cleaned = match[0].replace(/[),.;!?]+$/, '');
  return isSafeHttpUrl(cleaned) ? cleaned : '';
}

/**
 * Builds a safe one-tap `tel:` href from a Lao or international phone number.
 */
export function buildCallHref(phone: string | null | undefined): string {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.startsWith('856')) return `tel:+${digits}`;
  if (digits.startsWith('020') || digits.startsWith('030')) return `tel:+856${digits.slice(1)}`;
  if (digits.startsWith('20') && digits.length === 10) return `tel:+856${digits}`;
  if (digits.startsWith('30') && digits.length >= 9) return `tel:+856${digits}`;
  return `tel:${raw.startsWith('+') ? '+' : ''}${digits}`;
}

export function formatContactPhoneDisplay(phone: string | null | undefined): string {
  const raw = String(phone || '').trim();
  if (!raw) return '';
  const norm = normalizeLaoPhone(raw);
  if (norm && norm.length >= 9) return formatPhoneWithZero(norm);
  return raw;
}

function attachWhatsAppTextParam(urlStr: string, defaultText?: string): string {
  const msg = String(defaultText || '').trim();
  if (!msg) return urlStr;
  try {
    const parsed = new URL(urlStr);
    // Do not modify group invite links (chat.whatsapp.com) or URLs that already have a custom ?text=
    if (parsed.hostname.toLowerCase() === 'chat.whatsapp.com' || parsed.searchParams.has('text')) {
      return urlStr;
    }
    const sep = parsed.search ? '&' : '?';
    return `${urlStr}${sep}text=${encodeURIComponent(msg)}`;
  } catch {
    return urlStr;
  }
}

/**
 * Extracts pure international WhatsApp digits (country code + number, NO `+`, spaces, or hyphens)
 * from either a phone number (`020 5579 6816`, `+856 20-5579-6816`) OR a `wa.me` / `api.whatsapp.com` URL.
 */
export function extractWhatsAppDigits(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  const candidate = embedded || raw;

  if (/^(https?:\/\/)?chat\.whatsapp\.com\//i.test(candidate)) {
    return '';
  }

  let phonePart = '';
  if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com)\//i.test(candidate)) {
    try {
      const full = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
      const parsed = new URL(full);
      const host = parsed.hostname.toLowerCase();
      if (host === 'wa.me') {
        phonePart = decodeURIComponent(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '');
      } else if (host === 'api.whatsapp.com') {
        phonePart = parsed.searchParams.get('phone') || '';
      }
    } catch {
      return '';
    }
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
    return '';
  } else {
    phonePart = candidate;
  }

  const clean = phonePart.replace(/\D/g, '');
  if (clean.length < 7 || clean.length > 15) return '';

  // Normalize Lao numbers strictly to 856 + local number (no leading 0, no +, no spaces/hyphens)
  if (clean.startsWith('85620') && clean.length === 13) return clean;
  if (clean.startsWith('85630') && (clean.length === 12 || clean.length === 13)) return clean;
  if (clean.startsWith('856') && clean.length === 11) return `85620${clean.slice(3)}`;
  if (clean.startsWith('020') && clean.length === 11) return `856${clean.slice(1)}`;
  if (clean.startsWith('030') && (clean.length === 10 || clean.length === 11)) return `856${clean.slice(1)}`;
  if (clean.startsWith('20') && clean.length === 10) return `856${clean}`;
  if (clean.startsWith('30') && (clean.length === 9 || clean.length === 10)) return `856${clean}`;
  if (clean.length === 8) return `85620${clean}`;

  // Preserve valid international numbers as pure digits only
  return clean;
}

/**
 * Accepts either a phone number (`020 5579 6816`, `2055796816`) OR a full WhatsApp URL (`https://wa.me/...`).
 * Always outputs canonical `https://wa.me/<countryCode><digits>` (zero `+`, spaces, or hyphens) with optional
 * pre-filled greeting text, supporting both WhatsApp and WhatsApp Business.
 */
export function buildWhatsAppHref(input: string | null | undefined, defaultText?: string): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  const candidate = embedded || raw;

  // Preserve WhatsApp group invite URLs cleanly
  if (/^(https?:\/\/)?chat\.whatsapp\.com\//i.test(candidate)) {
    const full = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    return isSafeHttpUrl(full) ? full : '';
  }

  // If caller pasted a wa.me / api.whatsapp.com URL that already carries ?text=, preserve that text when defaultText is absent
  let existingText = '';
  if (/^(https?:\/\/)?(wa\.me|api\.whatsapp\.com)\//i.test(candidate)) {
    try {
      const full = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
      const parsed = new URL(full);
      existingText = (parsed.searchParams.get('text') || '').trim();
    } catch {
      return '';
    }
  }

  const digits = extractWhatsAppDigits(candidate);
  if (!digits) {
    // Fallback for any unusual Lao format handled by phoneUtils
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) return '';
    const fallbackDigits = raw.replace(/\D/g, '');
    if (fallbackDigits.length < 7) return '';
    const msg = String(defaultText || '').trim();
    const url = getWhatsAppUrl(raw, msg || undefined);
    return url === '#' ? '' : url;
  }

  const msg = (existingText || String(defaultText || '').trim());
  return attachWhatsAppTextParam(`https://wa.me/${digits}`, msg);
}

/**
 * Builds a direct `https://api.whatsapp.com/send?phone=...` web fallback URL.
 * Works in external browsers (Chrome/Safari) and on devices without WhatsApp installed
 * (opens WhatsApp Web or store prompt without intermediate `wa.me` hops).
 */
export function buildWhatsAppWebFallbackHref(
  input: string | null | undefined,
  defaultText?: string
): string {
  const digits = extractWhatsAppDigits(input);
  if (!digits) return '';
  const msg = String(defaultText || '').trim();
  return msg
    ? `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(msg)}`
    : `https://api.whatsapp.com/send?phone=${digits}`;
}

/**
 * Builds a native `whatsapp://send?phone=...&text=...` URI scheme link for mobile in-app browsers
 * (like TikTok WebView) that block `https://wa.me/...` links. Handled by both WhatsApp and WhatsApp Business.
 */
export function buildWhatsAppNativeDeepLink(
  input: string | null | undefined,
  defaultText?: string
): string {
  const digits = extractWhatsAppDigits(input);
  if (!digits) return '';
  const msg = String(defaultText || '').trim();
  return msg
    ? `whatsapp://send?phone=${digits}&text=${encodeURIComponent(msg)}`
    : `whatsapp://send?phone=${digits}`;
}

export function isTikTokInAppBrowser(userAgent: string | null | undefined): boolean {
  const ua = String(userAgent || '');
  return /TikTok|BytedanceWebview|Musical_ly|ByteLocale|Aweme|Trill|TTWebView/i.test(ua);
}

/**
 * Returns true when running on the dedicated short bio-link domain (`contact-la.pages.dev`),
 * which acts as the clean Step-1 welcome gateway linking to `lao-preoder-shop.pages.dev/contact/<slug>`
 * so mobile in-app browsers (such as TikTok) can open WhatsApp & Facebook normally on Step 2.
 */
export function isContactGatewayHost(hostname: string | null | undefined, search = ''): boolean {
  try {
    const params = new URLSearchParams(search || '');
    if (params.get('direct') === '1') return false;
  } catch {}
  const host = String(hostname || '').trim().toLowerCase();
  return host === 'contact-la.pages.dev' || host.endsWith('.contact-la.pages.dev');
}

/**
 * Builds an Android Chrome Intent URI so tapping WhatsApp / Facebook inside TikTok's
 * in-app WebView hands the target HTTPS URL straight off to Chrome in one tap.
 */
export function buildAndroidChromeIntentUrl(targetHttpsUrl: string | null | undefined): string {
  const raw = String(targetHttpsUrl || '').trim();
  if (!/^https:\/\//i.test(raw)) return '';
  const withoutScheme = raw.replace(/^https:\/\//i, '');
  return `intent://${withoutScheme}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(raw)};end`;
}

const FB_TRACKING_PARAMS = [
  'mibextid',
  'rdid',
  'share_url',
  'wtsid',
  '_rdr',
  'refsrc',
  'hr',
  'fbclid',
  'ref',
  'paipv',
  'eav',
  'sfnsn',
];

/**
 * Detects temporary/redirect-heavy Facebook Share URLs (e.g. `facebook.com/share/1DonuPih5L/`),
 * which frequently break or get blocked in TikTok's In-App Browser due to `refresh: fb://` headers.
 */
export function isFacebookShareUrl(input: string | null | undefined): boolean {
  const raw = String(input || '').trim();
  if (!raw) return false;
  const embedded = extractEmbeddedHttpUrl(raw);
  const candidate = embedded || raw;
  try {
    const full = /^https?:\/\//i.test(candidate)
      ? candidate
      : /^(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.com|fb\.me)\//i.test(candidate)
        ? `https://${candidate.replace(/^\/+/, '')}`
        : '';
    if (!full) return false;
    const parsed = new URL(full);
    const host = parsed.hostname.toLowerCase();
    if (!/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(host)) return false;
    const first = (parsed.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
    return first === 'share' || first === 'sharer' || first === 'sharer.php';
  } catch {
    return false;
  }
}

/**
 * Extracts a numeric Facebook Page/Profile ID from a canonical Facebook Page URL
 * (`profile.php?id=...`, `/p/<name>-<id>/`, `/people/<name>/<id>/`, or `/<id>/`).
 */
export function extractFacebookPageId(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw || isFacebookShareUrl(raw)) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  const candidate = embedded || raw;
  try {
    const full = /^https?:\/\//i.test(candidate)
      ? candidate
      : /^(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.com|m\.me)\//i.test(candidate)
        ? `https://${candidate.replace(/^\/+/, '')}`
        : '';
    if (!full) return '';
    const parsed = new URL(full);
    const host = parsed.hostname.toLowerCase();
    if (!/(^|\.)(facebook\.com|fb\.com|m\.me)$/.test(host)) return '';

    const idParam = (parsed.searchParams.get('id') || '').trim();
    if (/^\d{8,20}$/.test(idParam)) return idParam;

    const segs = parsed.pathname.split('/').filter(Boolean);
    if (segs.length === 1 && /^\d{8,20}$/.test(segs[0])) return segs[0];
    if (segs[0]?.toLowerCase() === 'people' && segs[2] && /^\d{8,20}$/.test(segs[2])) {
      return segs[2];
    }
    if (segs[0]?.toLowerCase() === 'p' && segs[1]) {
      const m = decodeURIComponent(segs[1]).match(/-(\d{8,20})$/);
      if (m && m[1]) return m[1];
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Normalizes any Facebook URL (`https://facebook.com/...`, `m.facebook.com/...`, `fb.com/...`, `m.me/...`,
 * mobile share text containing a URL) OR a page username into a clean canonical HTTPS URL
 * with unnecessary tracking/redirect query parameters stripped.
 */
export function buildFacebookHref(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  let candidate = embedded;

  if (!candidate) {
    if (/^(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.com|fb\.me|fb\.watch|m\.me)\//i.test(raw)) {
      candidate = `https://${raw.replace(/^\/+/, '')}`;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
      return '';
    } else {
      const handle = raw.replace(/^@+/, '').replace(/^\/+/, '').trim();
      if (!handle || /\s/.test(handle) || /[:\\]/.test(handle)) return '';
      return `https://www.facebook.com/${encodeURIComponent(handle)}`;
    }
  }

  if (!isSafeHttpUrl(candidate)) return '';

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    // Canonicalize mobile/web/short Facebook hosts to www.facebook.com to eliminate extra redirect hops
    if (/^(www\.|m\.|mbasic\.|web\.)?(facebook\.com|fb\.com)$/i.test(host)) {
      parsed.protocol = 'https:';
      parsed.hostname = 'www.facebook.com';
      for (const param of FB_TRACKING_PARAMS) {
        parsed.searchParams.delete(param);
      }
      // Collapse `/people/<name>/<id>/` or `/p/<name>-<id>/` into permanent ASCII-safe `profile.php?id=<id>`
      const pageId = extractFacebookPageId(parsed.toString());
      const firstSeg = (parsed.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
      if (pageId && (firstSeg === 'people' || firstSeg === 'p' || firstSeg === pageId || firstSeg === 'profile.php')) {
        return `https://www.facebook.com/profile.php?id=${pageId}`;
      }
      return parsed.toString();
    }
    return parsed.toString();
  } catch {
    return candidate;
  }
}

/**
 * Derives a direct Messenger chat link (`https://m.me/<pageId-or-username>`) from a canonical Facebook Page URL.
 * Returns `''` for opaque `/share/...` URLs (never guesses).
 */
export function buildFacebookMessengerHref(input: string | null | undefined): string {
  const fbHref = buildFacebookHref(input);
  if (!fbHref || isFacebookShareUrl(fbHref)) return '';
  if (/^https?:\/\/(www\.)?m\.me\//i.test(fbHref)) return fbHref;

  const pageId = extractFacebookPageId(fbHref);
  if (pageId) return `https://m.me/${pageId}`;

  try {
    const parsed = new URL(fbHref);
    if (!/(^|\.)facebook\.com$/i.test(parsed.hostname)) return '';
    const segs = parsed.pathname.split('/').filter(Boolean);
    if (segs.length === 1) {
      const slug = segs[0];
      const lower = slug.toLowerCase();
      if (
        slug &&
        !['share', 'sharer', 'sharer.php', 'profile.php', 'people', 'p', 'groups', 'events', 'watch', 'reel', 'reels', 'stories'].includes(lower)
      ) {
        return `https://m.me/${encodeURIComponent(decodeURIComponent(slug))}`;
      }
    }
  } catch {}
  return '';
}

/**
 * Builds the official native Facebook App deep link (`fb://profile/<numericId>`) when a numeric Page ID is known.
 */
export function buildFacebookNativeDeepLink(input: string | null | undefined): string {
  const pageId = extractFacebookPageId(input);
  return pageId ? `fb://profile/${pageId}` : '';
}

/**
 * Accepts an Instagram URL (including pasted share text) OR `@username` / `username`.
 */
export function buildInstagramHref(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  if (embedded) return embedded;
  if (/^(www\.|m\.)?(instagram\.com|instagr\.am)\//i.test(raw)) {
    const full = `https://${raw.replace(/^\/+/, '')}`;
    return isSafeHttpUrl(full) ? full : '';
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
  const handle = raw.replace(/^@+/, '').replace(/^\/+/, '').trim();
  if (!handle || /\s/.test(handle) || /[:\\]/.test(handle)) return '';
  return `https://www.instagram.com/${encodeURIComponent(handle)}`;
}

/**
 * Accepts a TikTok URL (`https://www.tiktok.com/@user`, `vt.tiktok.com/...`, pasted share text)
 * OR `@username` / `username`.
 */
export function buildTikTokHref(input: string | null | undefined): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  if (embedded) return embedded;
  if (/^(www\.|m\.|vm\.|vt\.)?tiktok\.com\//i.test(raw)) {
    const full = `https://${raw.replace(/^\/+/, '')}`;
    return isSafeHttpUrl(full) ? full : '';
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return '';
  const handle = raw.replace(/^@+/, '').replace(/^\/+/, '').trim();
  if (!handle || /\s/.test(handle) || /[:\\]/.test(handle)) return '';
  return `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
}

/**
 * Extracts a friendly display handle/subtitle for social buttons (e.g. "@botanshop").
 * Returns `''` for opaque Facebook/TikTok mobile share URLs (e.g. `facebook.com/share/1DonuPih5L/`)
 * so the UI displays a clean human label instead of a random share token.
 */
export function extractDisplayHandle(input: string | null | undefined, prefix = '@'): string {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const embedded = extractEmbeddedHttpUrl(raw);
  const target = embedded || raw;
  if (/^https?:\/\//i.test(target) || /\.(com|me|am|watch)\//i.test(target)) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(target) ? target : `https://${target}`);
      const segs = parsed.pathname.split('/').filter(Boolean);
      const first = (segs[0] || '').toLowerCase();
      // Hide opaque share / profile.php / numeric ID links so buttons never show ugly gibberish
      if (
        segs.length === 0 ||
        first === 'share' ||
        first === 'sharer' ||
        first === 'sharer.php' ||
        first === 'profile.php' ||
        first === 'people' ||
        first === 'p' ||
        first === 't' ||
        /^(vm|vt)\.tiktok\.com$/i.test(parsed.hostname)
      ) {
        return '';
      }
      const last = segs[segs.length - 1];
      const clean = decodeURIComponent(last).replace(/^@+/, '');
      if (!clean || /^\d{9,}$/.test(clean)) return '';
      return prefix === '@' && !clean.includes('.') ? `@${clean}` : clean;
    } catch {
      return '';
    }
  }
  const clean = raw.replace(/^@+/, '');
  return prefix ? `${prefix}${clean}` : clean;
}

const RESERVED_CONTACT_PATH_SEGMENTS = new Set([
  'index',
  'contact',
  'c',
  'storefront',
  'shipping',
  'order-items',
  'stock',
  'agent',
  'register',
  'orders',
  'shop-manager',
  '_next',
]);

/**
 * Resolves the target shop slug from `/contact/<slug>`, `/c/<slug>`, root `/<slug>` (on dedicated contact domain),
 * or `?shop=<slug>`.
 */
export function extractShopSlugFromContactLocation(pathname: string, search: string): string {
  const cleanPath = String(pathname || '').trim();
  const prefixedMatch = cleanPath.match(/^\/(?:contact|c)\/([a-zA-Z0-9_-]+)\/?$/i);
  if (prefixedMatch && prefixedMatch[1]) {
    const slug = prefixedMatch[1].toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (slug && slug !== 'index') return slug;
  }
  const rootMatch = cleanPath.match(/^\/([a-zA-Z0-9_-]+)\/?$/i);
  if (rootMatch && rootMatch[1]) {
    const slug = rootMatch[1].toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (slug && !RESERVED_CONTACT_PATH_SEGMENTS.has(slug)) return slug;
  }
  try {
    const params = new URLSearchParams(search || '');
    const fromQuery = String(params.get('shop') || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (fromQuery) return fromQuery;
  } catch {}
  return 'namfon';
}

export function countActiveContactChannels(links: ShopContactLinks): number {
  let count = 0;
  if (buildWhatsAppHref(links.whatsapp)) count++;
  if (buildCallHref(links.phone)) count++;
  if (buildFacebookHref(links.facebook)) count++;
  if (buildInstagramHref(links.instagram)) count++;
  if (buildTikTokHref(links.tiktok)) count++;
  return count;
}
