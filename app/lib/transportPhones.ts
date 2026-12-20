import { getCurrentShopSlug, isNamfonAlias } from '@/app/lib/shopFilter';

export interface TransportPhones {
  anousith: string;
  hal: string;
}

export const EMPTY_TRANSPORT_PHONES: TransportPhones = {
  anousith: '',
  hal: '',
};

function getStorageKey(shopSlugRaw?: string): string {
  const raw = (shopSlugRaw || getCurrentShopSlug() || 'namfon').trim().toLowerCase();
  const slug = isNamfonAlias(raw) ? 'namfon' : raw;
  return `transport_phones_${slug}`;
}

export function getLocalTransportPhones(shopSlugRaw?: string): TransportPhones {
  if (typeof window === 'undefined') return { ...EMPTY_TRANSPORT_PHONES };
  try {
    const raw = localStorage.getItem(getStorageKey(shopSlugRaw));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        anousith: typeof parsed?.anousith === 'string' ? parsed.anousith.trim() : '',
        hal: typeof parsed?.hal === 'string' ? parsed.hal.trim() : '',
      };
    }
  } catch {}
  return { ...EMPTY_TRANSPORT_PHONES };
}

export function saveLocalTransportPhones(phones: TransportPhones, shopSlugRaw?: string): void {
  if (typeof window === 'undefined') return;
  const clean: TransportPhones = {
    anousith: (phones?.anousith || '').trim(),
    hal: (phones?.hal || '').trim(),
  };
  try {
    localStorage.setItem(getStorageKey(shopSlugRaw), JSON.stringify(clean));
    window.dispatchEvent(new CustomEvent('transportPhonesUpdated', { detail: clean }));
  } catch {}
}

/**
 * Resolves the registered sender phone number for the chosen shipping company.
 * - Anousith (ອານຸສິດ / ANOUSITH) -> transportPhones.anousith (fallback: fallbackShopPhone)
 * - Houng Aloun (ຮຸ່ງອາລຸນ / HAL) -> transportPhones.hal (fallback: fallbackShopPhone)
 * - Any other / unset -> fallbackShopPhone
 */
export function resolveSenderPhoneForTransport(
  transportRaw: string | null | undefined,
  transportPhones: TransportPhones | null | undefined,
  fallbackShopPhone: string
): string {
  const t = (transportRaw || '').trim();
  if (t && transportPhones) {
    const upper = t.toUpperCase();
    if ((upper.includes('ANOUSITH') || t.includes('ອານຸສິດ')) && transportPhones.anousith?.trim()) {
      return transportPhones.anousith.trim();
    }
    if ((upper.includes('HAL') || t.includes('ຮຸ່ງອາລຸນ')) && transportPhones.hal?.trim()) {
      return transportPhones.hal.trim();
    }
  }
  return fallbackShopPhone;
}
