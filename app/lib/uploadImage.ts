import { supabase } from '@/app/lib/supabase';
import { fetchWithTimeout } from '@/app/lib/fetchWithTimeout';
import { getCurrentShopSlug } from '@/app/lib/shopFilter';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';
import { extractShortCodeFromPathname } from '@/app/lib/shortLinkUtils';

/**
 * Fast, 100% reliable client-side canvas compression for mobile & desktop.
 * - Uses high-quality bicubic downscaling so transfer slips & product text stay razor sharp
 * - Targets ~55-90 KB WebP (~55-70% smaller than 1200px@0.80, ~3x more photos in R2 10GB free tier)
 * - Skips re-encoding if original image is already small (<= 55 KB) and within maxDimension
 * - Automatic JPEG fallback for older browsers without WebP canvas encoding
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.72,
  targetMaxBytes = 90 * 1024
): Promise<string> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.FileReader) {
      resolve('');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (!result) {
        resolve('');
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let width = img.width;
          let height = img.height;

          // If original is already compact and within dimensions, keep as-is without re-compressing
          const isAlreadySmall =
            file.size > 0 &&
            file.size <= 55 * 1024 &&
            width <= maxDimension &&
            height <= maxDimension &&
            ['image/webp', 'image/jpeg', 'image/jpg'].includes((file.type || '').toLowerCase());
          if (isAlreadySmall) {
            resolve(result);
            return;
          }

          if (width > maxDimension || height > maxDimension) {
            if (width > height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, width, height);

            const encode = (q: number) => {
              const webp = canvas.toDataURL('image/webp', q);
              return webp.startsWith('data:image/webp')
                ? webp
                : canvas.toDataURL('image/jpeg', q);
            };

            const estimateBytes = (dataUrl: string) => {
              const comma = dataUrl.indexOf(',');
              return comma >= 0 ? Math.floor(((dataUrl.length - comma - 1) * 3) / 4) : dataUrl.length;
            };

            // Adaptive crisp WebP: start at quality (0.72), gently step down only if busy photo > targetMaxBytes
            // Never drop below 0.58 so slip numbers & product details remain crisp and legible.
            let best = encode(quality);
            if (targetMaxBytes > 0 && estimateBytes(best) > targetMaxBytes) {
              for (const stepQ of [0.64, 0.58]) {
                if (stepQ >= quality) continue;
                const candidate = encode(stepQ);
                best = candidate;
                if (estimateBytes(candidate) <= targetMaxBytes) break;
              }
            }
            resolve(best);
          } else {
            resolve(result);
          }
        } catch (err) {
          console.warn('Canvas compression failed, fallback to raw data URL', err);
          resolve(result);
        }
      };

      img.onerror = () => {
        resolve(result);
      };

      img.src = result;
    };

    reader.onerror = () => {
      resolve('');
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Converts DataURL to Blob for Supabase upload
 */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(';base64,');
    if (parts.length < 2) return null;
    const contentType = parts[0].split(':')[1] || 'image/jpeg';
    const raw = window.atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
  } catch {
    return null;
  }
}

const R2_UPLOAD_URL = (process.env.NEXT_PUBLIC_R2_UPLOAD_URL || '').trim();
const R2_UPLOAD_PUBLIC_URL = R2_UPLOAD_URL ? R2_UPLOAD_URL.replace(/\/upload\/?$/, '/upload-public') : '';
const R2_DELETE_URL = R2_UPLOAD_URL ? R2_UPLOAD_URL.replace(/\/upload\/?$/, '/delete') : '';
const SUPABASE_URL_PUBLIC = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY_PUBLIC = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

const publicTicketCache = new Map<string, { ticket: string; expiresAt: number }>();

function getPublicUploadContext(shopSlugFallback: string): {
  purpose: 'shipping_slip' | 'order_items' | 'storefront_checkout';
  orderId?: string;
  token?: string;
  shortCode?: string;
  shopId: string;
} {
  if (typeof window === 'undefined') {
    return { purpose: 'storefront_checkout', shopId: shopSlugFallback || 'namfon' };
  }
  const pathname = window.location?.pathname || '/';
  const params = new URLSearchParams(window.location?.search || '');
  const orderId = (params.get('id') || params.get('orderId') || '').trim() || undefined;
  const token = (params.get('token') || '').trim() || undefined;
  const queryShortCode = (params.get('c') || '').trim() || undefined;
  const urlShop = (params.get('shop') || '').trim().toLowerCase();
  const shopId = (urlShop || shopSlugFallback || 'namfon').replace(/[^a-z0-9_-]/g, '') || 'namfon';

  const shortShippingCode = extractShortCodeFromPathname(pathname, 's') || undefined;
  if (pathname.startsWith('/shipping') || shortShippingCode) {
    return { purpose: 'shipping_slip', orderId, token, shortCode: queryShortCode || shortShippingCode, shopId };
  }
  const shortItemsCode = extractShortCodeFromPathname(pathname, 'i') || undefined;
  if (pathname.startsWith('/order-items') || shortItemsCode) {
    return { purpose: 'order_items', orderId, token, shortCode: queryShortCode || shortItemsCode, shopId };
  }
  return { purpose: 'storefront_checkout', shopId };
}

async function fetchPublicUploadTicket(
  shopSlugFallback: string,
  forceRefresh = false
): Promise<string | null> {
  if (!SUPABASE_URL_PUBLIC) return null;
  const ctx = getPublicUploadContext(shopSlugFallback);
  const cacheKey = `${ctx.purpose}|${ctx.orderId || ctx.shortCode || ''}|${ctx.shopId}`;
  const now = Date.now();
  if (!forceRefresh) {
    const cached = publicTicketCache.get(cacheKey);
    if (cached && cached.expiresAt - now > 60_000) {
      return cached.ticket;
    }
  }

  try {
    const res = await fetchWithTimeout(
      `${SUPABASE_URL_PUBLIC}/functions/v1/auth-session`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(SUPABASE_ANON_KEY_PUBLIC ? { apikey: SUPABASE_ANON_KEY_PUBLIC } : {}),
        },
        body: JSON.stringify({
          action: 'public_upload_ticket',
          purpose: ctx.purpose,
          ...(ctx.orderId ? { orderId: ctx.orderId } : {}),
          ...(ctx.token ? { token: ctx.token } : {}),
          ...(ctx.shortCode ? { shortCode: ctx.shortCode } : {}),
          shopId: ctx.shopId,
        }),
      },
      12_000
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.ok && typeof data.ticket === 'string' && data.ticket) {
      const ttlMs = Math.max(60, Number(data.expiresIn) || 900) * 1000;
      publicTicketCache.set(cacheKey, { ticket: data.ticket, expiresAt: now + ttlMs });
      return data.ticket;
    }
    return null;
  } catch {
    return null;
  }
}

function isPublicCustomerRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location?.pathname || '/';
  return (
    pathname.startsWith('/storefront') ||
    pathname.startsWith('/shipping') ||
    pathname.startsWith('/order-items') ||
    pathname.startsWith('/s/') ||
    pathname.startsWith('/i/')
  );
}
const R2_PUBLIC_HOST = 'pub-1888cf4e11cb486781c3f90e3a3f38a3.r2.dev';
const ACTIVE_SUPABASE_HOST = (() => {
  try {
    const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    return raw ? new URL(raw).host : '';
  } catch {
    return '';
  }
})();
const SUPABASE_PUBLIC_IMAGES_MARKER = '/storage/v1/object/public/images/';

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

/** Uploads an image Blob to Cloudflare R2 via the configured Worker endpoint (JWT-only or scoped public slip route, with 1 retry). */
async function uploadBlobToR2(blob: Blob, shopSlugOverride?: string): Promise<string | null> {
  if (!R2_UPLOAD_URL) return null;

  const shopSlug = String(shopSlugOverride || getCurrentShopSlug() || 'namfon')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');

  const jwt = getActiveSessionJwt();
  const usePublicEndpoint = !jwt && isPublicCustomerRoute() && Boolean(R2_UPLOAD_PUBLIC_URL);
  const targetUrl = usePublicEndpoint ? R2_UPLOAD_PUBLIC_URL : R2_UPLOAD_URL;

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const headers: Record<string, string> = {
        'Content-Type': blob.type || 'image/jpeg',
      };
      if (shopSlug) {
        headers['X-Shop-Id'] = shopSlug;
      }
      if (usePublicEndpoint) {
        const ticket = await fetchPublicUploadTicket(shopSlug, attempt > 1);
        if (ticket) {
          headers['X-Public-Upload-Token'] = ticket;
        }
      } else if (jwt) {
        headers['Authorization'] = `Bearer ${jwt}`;
      }

      const res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: blob,
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 400 || res.status === 413 || res.status === 415) {
          throw new Error(`ໄຟລ໌ຮູບບໍ່ຖືກຕ້ອງ ຫຼື ໃຫຍ່ເກີນໄປ (HTTP ${res.status})`);
        }
        console.warn(`Cloudflare R2 upload HTTP error (attempt ${attempt}/${maxAttempts}):`, res.status);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        return null;
      }

      const payload = await res.json();
      if (payload?.ok && typeof payload.url === 'string' && payload.url) {
        return payload.url;
      }
      return null;
    } catch (err) {
      if (err instanceof Error && err.message.includes('HTTP 4')) {
        throw err;
      }
      console.warn(`Cloudflare R2 upload failed (attempt ${attempt}/${maxAttempts}):`, err);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }
  return null;
}

/**
 * Uploads an image:
 * 1. Immediately compresses via native HTML5 Canvas (WebP with JPEG fallback)
 * 2. Uploads exclusively to Cloudflare R2 (10GB free, zero egress) when configured
 * 3. Supabase Storage fallback is intentionally disabled to prevent Supabase Cached Egress overages
 * Rejects non-image payloads (e.g. HTML/SVG) so magic-byte checks cannot be bypassed.
 */
export async function uploadImageDirect(file: File, _shopSlugOverride?: string): Promise<string> {
  if (file.type && !ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase())) {
    throw new Error('ອະນຸຍາດສະເພາະໄຟລ໌ຮູບພາບ (JPG, PNG, WebP, GIF) ເທົ່ານັ້ນ');
  }

  // Step 1: Compress via adaptive crisp WebP (960px high-quality downscale, ~55-90KB target)
  const compressedDataUrl = await compressImageToDataUrl(file, 960, 0.72, 90 * 1024);

  // If compression produced an empty string, fallback to reading raw file
  const fallbackUrl =
    compressedDataUrl ||
    (await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res((r.result as string) || '');
      r.onerror = () => res('');
      r.readAsDataURL(file);
    }));

  const blob = dataUrlToBlob(fallbackUrl);
  if (!blob) return fallbackUrl;

  if (!ALLOWED_IMAGE_MIMES.has((blob.type || '').toLowerCase())) {
    throw new Error('ໄຟລ໌ບໍ່ແມ່ນຮູບພາບທີ່ຮອງຮັບ (JPG, PNG, WebP, GIF)');
  }

  // Step 2: Upload exclusively to Cloudflare R2 (no Supabase Storage fallback)
  if (R2_UPLOAD_URL) {
    const r2Url = await uploadBlobToR2(blob, _shopSlugOverride);
    if (r2Url) return r2Url;
    throw new Error('ບໍ່ສາມາດອັບໂຫຼດຮູບໄປ Cloudflare R2 ໄດ້ ກະລຸນາກວດສອບອິນເຕີເນັດແລ້ວລອງໃໝ່');
  }

  // Local dev fallback when R2 is not configured (never writes to Supabase Storage)
  return fallbackUrl;
}

/**
 * Deletes uploaded images from Cloudflare R2 (and active Supabase Storage only if matched) by their public URLs.
 * Silently ignores non-managed URLs (data:, blob:, legacy hosts, external links) and errors so UI actions never break.
 */
export async function deleteImagesByUrls(urls: (string | null | undefined)[]): Promise<void> {
  if (!Array.isArray(urls) || urls.length === 0) return;

  const uniqueUrls = Array.from(
    new Set(
      urls
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => u && /^https?:\/\//i.test(u))
    )
  );
  if (uniqueUrls.length === 0) return;

  const r2Urls: string[] = [];
  const supabasePaths: string[] = [];

  for (const u of uniqueUrls) {
    if (u.includes(R2_PUBLIC_HOST)) {
      r2Urls.push(u);
    } else if (
      ACTIVE_SUPABASE_HOST &&
      u.includes(ACTIVE_SUPABASE_HOST) &&
      u.includes(SUPABASE_PUBLIC_IMAGES_MARKER)
    ) {
      const idx = u.indexOf(SUPABASE_PUBLIC_IMAGES_MARKER);
      const rawPath = u.slice(idx + SUPABASE_PUBLIC_IMAGES_MARKER.length).split('?')[0];
      if (rawPath) {
        try {
          supabasePaths.push(decodeURIComponent(rawPath));
        } catch {
          supabasePaths.push(rawPath);
        }
      }
    }
  }

  const tasks: Promise<unknown>[] = [];

  if (r2Urls.length > 0 && R2_DELETE_URL) {
    // Worker accepts up to 50 keys per request; chunk large orders cleanly
    for (let i = 0; i < r2Urls.length; i += 50) {
      const batch = r2Urls.slice(i, i + 50);
      tasks.push(
        (async () => {
          try {
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            const curShop = String(getCurrentShopSlug() || 'namfon')
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9_-]/g, '');
            if (curShop) headers['X-Shop-Id'] = curShop;
            const jwt = getActiveSessionJwt();
            if (!jwt) return;
            headers['Authorization'] = `Bearer ${jwt}`;
            await fetchWithTimeout(R2_DELETE_URL, {
              method: 'POST',
              headers,
              body: JSON.stringify({ urls: batch }),
            }, 12_000);
          } catch (err) {
            console.warn('Cloudflare R2 delete failed:', err);
          }
        })()
      );
    }
  }

  if (supabasePaths.length > 0 && supabase) {
    tasks.push(
      (async () => {
        try {
          await supabase.storage.from('images').remove(supabasePaths);
        } catch (err) {
          console.warn('Supabase storage delete failed:', err);
        }
      })()
    );
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

/** Deletes a single uploaded image from Cloudflare R2 or Supabase Storage by its public URL. */
export async function deleteImageByUrl(url?: string | null): Promise<void> {
  if (!url) return;
  await deleteImagesByUrls([url]);
}

export const LEGACY_QUOTA_LOCKED_SUPABASE_HOST = 'frxgqrhaqjywdlowhdac.supabase.co';

const CORS_ENABLED_IMAGE_HOSTS = new Set([
  R2_PUBLIC_HOST,
  LEGACY_QUOTA_LOCKED_SUPABASE_HOST,
  ...(ACTIVE_SUPABASE_HOST ? [ACTIVE_SUPABASE_HOST] : []),
  'images.unsplash.com',
  'res.cloudinary.com',
]);

/** Returns true when a URL points to the legacy quota-restricted Supabase Storage project. */
export function isLegacyQuotaLockedImageUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed.startsWith('http')) return false;
  return (
    trimmed.includes(`${LEGACY_QUOTA_LOCKED_SUPABASE_HOST}/storage/`) ||
    trimmed.includes(`${LEGACY_QUOTA_LOCKED_SUPABASE_HOST}/storage`)
  );
}

/**
 * Returns true when an image URL host reliably returns Access-Control-Allow-Origin: *,
 * allowing consistent CORS mode across list thumbnails, BillModal, and canvas exports.
 */
export function isCorsImageHost(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed.startsWith('http')) return false;
  try {
    const host = new URL(trimmed).host.toLowerCase();
    return CORS_ENABLED_IMAGE_HOSTS.has(host) || host.endsWith('.r2.dev');
  } catch {
    return false;
  }
}

/** Resolves an order item's display image URL across schema variants with optional single-item order fallback. */
export function getItemImageUrl(
  item: { image_url?: unknown; imageUrl?: unknown; image?: unknown } | null | undefined,
  orderFallbackUrl?: unknown,
  allowOrderFallback: boolean = false
): string {
  const candidates = [
    item?.imageUrl,
    item?.image_url,
    item?.image,
    ...(allowOrderFallback ? [orderFallbackUrl] : []),
  ];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower === 'null' || lower === 'undefined' || lower === 'n/a') continue;
    return trimmed;
  }
  return '';
}

/** Appends a retry query param only on http(s) URLs so data:/blob: URLs are never corrupted. */
export function withImageRetryParam(url: string, retryKey: number): string {
  if (!url || retryKey <= 0) return url;
  if (!/^https?:\/\//i.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}retry=${retryKey}`;
}
