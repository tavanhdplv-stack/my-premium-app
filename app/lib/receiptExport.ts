// app/lib/receiptExport.ts
// Resilient receipt DOM-to-PNG exporter that avoids cache-busting HTTP 402/CORS crashes
// and preserves browser-cached thumbnails via offscreen canvas extraction.

import { toBlob, toPng } from 'html-to-image';
import { dataUrlToBlob } from '@/app/lib/uploadImage';

// Valid 1x1 light-slate (#F1F5F9) PNG fallback if canvas is unavailable
const BASE_FALLBACK_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4+uUbAAX4Asb+n1N3AAAAAElFTkSuQmCC';

let cachedPlaceholderDataUrl: string | null = null;

export function getFallbackReceiptThumbDataUrl(): string {
  if (cachedPlaceholderDataUrl) return cachedPlaceholderDataUrl;
  if (typeof document === 'undefined') return BASE_FALLBACK_PNG;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 22, 28, 24);
      ctx.beginPath();
      ctx.arc(32, 22, 8, Math.PI, 0);
      ctx.stroke();
      const url = canvas.toDataURL('image/png');
      if (url.startsWith('data:image/png')) {
        cachedPlaceholderDataUrl = url;
        return url;
      }
    }
  } catch {
    // Ignore canvas errors in restricted environments
  }
  return BASE_FALLBACK_PNG;
}

export function isValidFetchedImageResponse(
  ok: boolean,
  status: number,
  contentType: string | null | undefined
): boolean {
  if (!ok || status < 200 || status >= 300) return false;
  const ct = String(contentType || '').trim().toLowerCase();
  // Reject non-image payloads (e.g. Supabase HTTP 402 application/json or HTML error pages)
  if (ct && !ct.startsWith('image/')) return false;
  return true;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Invalid image data URL'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

function extractRenderedImageDataUrl(img: HTMLImageElement): string | null {
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return null;
  }
  try {
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png') && dataUrl.length > 32 ? dataUrl : null;
  } catch {
    // Tainted canvas (e.g. cached without CORS) -> fall back to fetch
    return null;
  }
}

async function resolveImageElementDataUrl(img: HTMLImageElement, fallbackUrl: string): Promise<string> {
  const src = (img.currentSrc || img.getAttribute('src') || '').trim();
  if (!src) return fallbackUrl;
  if (src.startsWith('data:image/')) return src;

  // 1. Read already-rendered pixels directly from browser memory (zero network; works on cached 402 images)
  const fromCanvas = extractRenderedImageDataUrl(img);
  if (fromCanvas) return fromCanvas;

  // 2. Fallback network fetch without cacheBust, validating status & Content-Type
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(src, {
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!isValidFetchedImageResponse(res.ok, res.status, res.headers.get('content-type'))) {
      return fallbackUrl;
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0 || (blob.type && !blob.type.toLowerCase().startsWith('image/'))) {
      return fallbackUrl;
    }
    return await blobToDataUrl(blob);
  } catch {
    return fallbackUrl;
  } finally {
    clearTimeout(timer);
  }
}

export async function exportReceiptElementToBlob(sourceEl: HTMLElement): Promise<Blob> {
  const fallbackUrl = getFallbackReceiptThumbDataUrl();
  const visibleImgs = Array.from(sourceEl.querySelectorAll('img')).filter(
    (img) => !img.closest('[data-export-hide="true"]')
  );

  // Pre-resolve all images in parallel without modifying the live modal DOM
  const resolvedSrcs = await Promise.all(
    visibleImgs.map((img) => resolveImageElementDataUrl(img, fallbackUrl))
  );

  const rect = sourceEl.getBoundingClientRect();
  const renderWidth = Math.max(280, Math.ceil(rect.width || sourceEl.clientWidth || 420));

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${renderWidth}px`;
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';

  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.style.width = `${renderWidth}px`;
  clone.style.margin = '0';

  // Strip admin-only hidden sections cleanly before layout measurement
  clone.querySelectorAll('[data-export-hide="true"]').forEach((el) => el.remove());

  const cloneImgs = Array.from(clone.querySelectorAll('img'));
  cloneImgs.forEach((img, idx) => {
    img.removeAttribute('srcset');
    img.removeAttribute('crossorigin');
    img.loading = 'eager';
    img.src = resolvedSrcs[idx] || fallbackUrl;
  });

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    const baseOptions = {
      cacheBust: false,
      skipFonts: true,
      backgroundColor: '#ffffff',
      imagePlaceholder: fallbackUrl,
      onImageErrorHandler: () => {},
      filter: (node: HTMLElement) =>
        !(node instanceof HTMLElement && node.dataset?.exportHide === 'true'),
    };

    let lastErr: unknown = null;
    for (const pixelRatio of [2, 1.5, 1]) {
      try {
        const blob = await toBlob(clone, { ...baseOptions, pixelRatio });
        if (blob && blob.size > 0) {
          return blob;
        }
      } catch (err) {
        lastErr = err;
      }

      try {
        const dataUrl = await toPng(clone, { ...baseOptions, pixelRatio });
        const blob = dataUrlToBlob(dataUrl);
        if (blob && blob.size > 0) {
          return blob;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error('Receipt export failed');
  } finally {
    host.remove();
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 10000);
}
