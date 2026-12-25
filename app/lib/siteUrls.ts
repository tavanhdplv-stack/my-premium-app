// Centralized public URLs for Admin and Storefront deployments.
// Allows switching seamlessly between Firebase Hosting (.web.app / .firebaseapp.com)
// and Cloudflare Pages (.pages.dev) via NEXT_PUBLIC_STOREFRONT_URL and NEXT_PUBLIC_ADMIN_URL.

const DEFAULT_STOREFRONT_URL = 'https://lao-preoder-shop.pages.dev';
const DEFAULT_ADMIN_URL = 'https://lao-preoder.pages.dev';
const DEFAULT_CONTACT_URL = 'https://contact-la.pages.dev';

export function normalizeBaseUrl(raw: string | undefined | null, fallback: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return fallback;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return fallback;
  }
}

export function getStorefrontBaseUrl(): string {
  return normalizeBaseUrl(process.env.NEXT_PUBLIC_STOREFRONT_URL, DEFAULT_STOREFRONT_URL);
}

/**
 * Returns storefront host + optional base path without protocol (e.g. "myshop-store.pages.dev")
 * so WhatsApp messages stay clean without heavy link preview cards while remaining clickable.
 */
export function getStorefrontDisplayHost(): string {
  return getStorefrontBaseUrl().replace(/^https?:\/\//i, '');
}

export function getAdminBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_ADMIN_URL;
  if (configured && configured.trim()) {
    return normalizeBaseUrl(configured, DEFAULT_ADMIN_URL);
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_ADMIN_URL;
}

export function getStorefrontShopUrl(shopSlug?: string | null): string {
  const clean = String(shopSlug || 'namfon').trim() || 'namfon';
  return `${getStorefrontBaseUrl()}?shop=${encodeURIComponent(clean)}`;
}

export function getContactBaseUrl(): string {
  return normalizeBaseUrl(process.env.NEXT_PUBLIC_CONTACT_URL, DEFAULT_CONTACT_URL);
}

export function getShopContactUrl(shopSlug?: string | null): string {
  const clean = String(shopSlug || 'namfon')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '') || 'namfon';
  return `${getContactBaseUrl()}/${encodeURIComponent(clean)}`;
}
