// app/lib/inviteAuthUtils.ts
// Pure validation & formatting helpers for single-use shop invites, Gmail OTP,
// password/PIN authentication, and shop slug generation.

export interface ShopInviteSummary {
  token: string;
  note: string;
  allowStorefront: boolean;
  allowChatRoom: boolean;
  allowStockCatalog?: boolean;
  dbLimitMb: number;
  imgLimitMb: number;
  excessFeeLak: number;
  monthlyOrderLimit?: number;
  monthlyPriceLak?: number;
  status: 'pending' | 'used' | 'revoked' | 'expired';
  expiresAt: string;
  usedByEmail: string;
  usedByPhone: string;
  usedShopSlug: string;
  usedAt: string | null;
  createdAt: string;
}

export interface PublicInviteDetails {
  note: string;
  allowStorefront: boolean;
  dbLimitMb: number;
  imgLimitMb: number;
  expiresAt: string;
}

export const RESERVED_SHOP_SLUGS = new Set([
  'namfon',
  'admin',
  'api',
  'register',
  'login',
  'storefront',
  'shop-manager',
  'orders',
  'shipping',
  'order-items',
  'agent',
  'stock',
  'public',
  'system',
  'root',
]);

export function normalizeEmailInput(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

export function isValidEmailAddress(raw: string): boolean {
  const email = normalizeEmailInput(raw);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

export function isEmailIdentifier(raw: string): boolean {
  return String(raw || '').trim().includes('@');
}

export function normalizeAuthSecret(raw: string): string {
  return String(raw || '').trim();
}

/**
 * Accepts new passwords (6..64 chars, no whitespace) for registration and password reset.
 */
export function isValidNewPassword(raw: string): boolean {
  const secret = normalizeAuthSecret(raw);
  return secret.length >= 6 && secret.length <= 64 && !/\s/.test(secret);
}

/**
 * Accepts either legacy numeric PINs (4..6 digits) or passwords (6..64 non-whitespace chars).
 */
export function isValidLoginSecret(raw: string): boolean {
  const secret = normalizeAuthSecret(raw);
  if (/^\d{4,6}$/.test(secret)) return true;
  return isValidNewPassword(secret);
}

export function normalizeOtpCode(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

export function isValidOtpCode(raw: string): boolean {
  return /^\d{6}$/.test(normalizeOtpCode(raw));
}

export function sanitizeShopSlugInput(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

export function suggestShopSlug(shopName: string, phoneDigits: string): string {
  const cleanedName = sanitizeShopSlugInput(shopName);
  if (cleanedName.length >= 3 && !RESERVED_SHOP_SLUGS.has(cleanedName)) {
    return cleanedName;
  }
  const suffix = String(phoneDigits || '').replace(/\D/g, '').slice(-6) || 'new';
  return `shop_${suffix}`;
}

export function buildInviteRegistrationUrl(baseUrl: string, token: string): string {
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  const cleanToken = String(token || '').trim();
  if (!cleanBase || !cleanToken) return '';
  return `${cleanBase}/r/${encodeURIComponent(cleanToken)}`;
}

export function buildInviteShareMessage(params: {
  inviteUrl: string;
  note?: string;
  allowStorefront?: boolean;
  expiresAt?: string;
}): string {
  const lines = [
    '✨ ລິ້ງສະໝັກເປີດຮ້ານຄ້າໃໝ່ໃນແອັບ PreOrder',
    ...(params.note ? [`📝 ໝາຍເຫດ: ${params.note}`] : []),
    `🔗 ກົດສະໝັກທີ່ນີ້: ${params.inviteUrl}`,
    `🛍️ ສິດໜ້າຮ້ານອອນລາຍ: ${params.allowStorefront ? 'ເປີດໃຊ້ງານ' : 'ສະເພາະແອັບຫຼັງບ້ານ'}`,
    '📧 ໃຊ້ Gmail ຮັບລະຫັດ OTP 6 ຕົວເລກ ແລະ ຕັ້ງລະຫັດຜ່ານເອງໄດ້ເລີຍ',
    '🔒 ໝາຍເຫດ: ລິ້ງນີ້ໃຊ້ສະໝັກໄດ້ພຽງ 1 ຄັ້ງເທົ່ານັ້ນ',
  ];
  return lines.join('\n');
}
