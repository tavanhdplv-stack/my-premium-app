import Swal from 'sweetalert2';
import { isNamfonAlias } from './shopFilter';
import { copyToClipboard } from './clipboard';
import { getStorefrontBaseUrl } from './siteUrls';

export function catalogUrl(shop: string) {
  const url = new URL('/stock', getStorefrontBaseUrl());
  url.searchParams.set('shop', isNamfonAlias(shop) ? 'namfon' : shop);
  return url.href;
}

export async function shareCatalog(shop: string) {
  const href = catalogUrl(shop);
  if (navigator.share) {
    try {
      await navigator.share({ title: 'ສິນຄ້າໃນສາງ', url: href });
      return;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  const copied = await copyToClipboard(href);
  await Swal.fire({ title: copied ? 'ຄັດລອກລິ້ງແລ້ວ' : 'ລິ້ງສິນຄ້າ', text: href });
}

