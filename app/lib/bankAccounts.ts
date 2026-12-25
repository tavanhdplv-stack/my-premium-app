export interface ShopBankAccount {
  id: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  qrImage: string;
}

export const LAO_BANK_PRESETS = [
  'BCEL One',
  'JDB',
  'LDB',
  'APB',
  'Phongsavanh',
  'Maruhan',
] as const;

export function isPlaceholderQrUrl(url?: string | null): boolean {
  const s = String(url || '').trim();
  return !s || s.includes('images.unsplash.com/photo-1595079672139');
}

export function sanitizeBankAccounts(raw: unknown): ShopBankAccount[] {
  if (!Array.isArray(raw)) return [];
  const out: ShopBankAccount[] = [];
  for (let i = 0; i < raw.length && out.length < 5; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const bankName = String(obj.bankName || '').trim().slice(0, 50);
    const accountName = String(obj.accountName || '').trim().slice(0, 100);
    const accountNumber = String(obj.accountNumber || '').trim().slice(0, 60);
    const rawQr = String(obj.qrImage || '').trim().slice(0, 500);
    const qrImage = isPlaceholderQrUrl(rawQr) ? '' : rawQr;
    if (!qrImage && !accountNumber && !accountName) continue;
    out.push({
      id: String(obj.id || `bank-${i + 1}`).trim().slice(0, 40) || `bank-${i + 1}`,
      bankName: bankName || (i === 0 ? 'BCEL One' : `ທະນາຄານ ${i + 1}`),
      accountName,
      accountNumber,
      qrImage,
    });
  }
  return out;
}

/**
 * Resolves the active list of shop bank accounts with full backwards compatibility
 * for shops that only configured the single legacy `bcelQrImage` / `bcelAccountName` / `bcelAccountNumber` fields.
 */
export function resolveShopBankAccounts(input: {
  bankAccounts?: unknown;
  bcelQrImage?: string | null;
  bcelAccountName?: string | null;
  bcelAccountNumber?: string | null;
}): ShopBankAccount[] {
  const parsed = sanitizeBankAccounts(input.bankAccounts);
  if (parsed.length > 0) return parsed;

  const qr = isPlaceholderQrUrl(input.bcelQrImage) ? '' : String(input.bcelQrImage || '').trim();
  const acctName = String(input.bcelAccountName || '').trim();
  const acctNum = String(input.bcelAccountNumber || '').trim();
  if (!qr && !acctNum && !acctName) return [];

  return [
    {
      id: 'bank-1',
      bankName: 'BCEL One',
      accountName: acctName,
      accountNumber: acctNum,
      qrImage: qr,
    },
  ];
}
