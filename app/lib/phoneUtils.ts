/**
 * Universal Lao Phone Number Utilities
 *
 * Normalizes any Lao mobile or landline number format:
 * - 8 digits (e.g. 55123456) -> automatically prepends 20 -> 2055123456
 * - 11 digits starting with 020 (e.g. 02055123456) -> 2055123456
 * - 13 digits starting with 85620 (e.g. 8562055123456) -> 2055123456
 * - 11 digits starting with 856 (e.g. 85655123456) -> 2055123456
 * - Landlines with 030 / 30 / 85630 -> 30XXXXXXXX
 *
 * International WhatsApp URL generation:
 * - Always targets https://wa.me/85620XXXXXXXX
 */

export function normalizeLaoPhone(raw: string | undefined | null): string {
  if (!raw) return '';
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return '';

  // 1. Starts with 85620 (13 digits or more) -> 20XXXXXXXX
  if (digits.startsWith('85620')) {
    return '20' + digits.slice(5);
  }

  // 2. Starts with 85630 -> 30XXXXXXXX
  if (digits.startsWith('85630')) {
    return '30' + digits.slice(5);
  }

  // 3. Starts with 856 followed by 8 digits (missing 20) -> 20XXXXXXXX
  if (digits.startsWith('856') && digits.length === 11) {
    return '20' + digits.slice(3);
  }

  // 4. Starts with 020 (11 digits) -> strip leading 0 -> 20XXXXXXXX
  if (digits.startsWith('020')) {
    return '20' + digits.slice(3);
  }

  // 5. Starts with 030 (10-11 digits) -> strip leading 0 -> 30XXXXXXXX
  if (digits.startsWith('030')) {
    return '30' + digits.slice(3);
  }

  // 6. Exactly 8 digits (local mobile without 20) -> auto-prepend 20!
  if (digits.length === 8) {
    return '20' + digits;
  }

  // 7. 9 digits starting with 0 (e.g. 055123456 with missing 2) -> 2055123456
  if (digits.length === 9 && digits.startsWith('0')) {
    return '20' + digits.slice(1);
  }

  // 8. 9-10 digits starting with 30 (landline/Winphone) or 10 digits starting with 20 -> standard format
  if (digits.length === 10 && (digits.startsWith('20') || digits.startsWith('30'))) {
    return digits;
  }
  if (digits.length === 9 && digits.startsWith('30')) {
    return digits;
  }

  // 9. If digits length > 8 and ends with 8 digits of mobile
  if (digits.length > 8 && !digits.startsWith('20') && !digits.startsWith('30')) {
    return '20' + digits.slice(-8);
  }

  // Fallbacks
  if (digits.startsWith('20')) return digits;
  if (digits.length >= 8) return '20' + digits.slice(-8);

  return digits;
}

/**
 * Resolves primary (WhatsApp) and backup (shipping) phone numbers.
 * - Normalizes both numbers using Lao phone rules (auto-prepending 20 for 8-digit numbers).
 * - If primary is empty and backup is provided, promotes backup into primary and clears backup.
 * - If both normalize to the exact same number, clears backup to avoid duplication.
 */
export function resolvePrimaryAndBackupPhones(
  primaryRaw?: string | null,
  backupRaw?: string | null
): { phone: string; customerPhone: string } {
  const normPrimary = normalizeLaoPhone(primaryRaw);
  const normBackup = normalizeLaoPhone(backupRaw);

  if (!normPrimary && normBackup) {
    return { phone: normBackup, customerPhone: '' };
  }
  if (normPrimary && normBackup && normPrimary === normBackup) {
    return { phone: normPrimary, customerPhone: '' };
  }
  return { phone: normPrimary, customerPhone: normBackup };
}

/**
 * Formats a phone number for human-friendly display with leading zero:
 * - 20XXXXXXXX -> "020 XXXX XXXX" (e.g. "020 5923 4594")
 * - 30XXXXXXX  -> "030 XXX XXXX"
 */
export function formatPhoneWithZero(raw?: string | null): string {
  if (!raw) return '';
  const norm = normalizeLaoPhone(raw);
  const digits = norm.replace(/\D/g, '');
  if (/^20\d{8}$/.test(digits)) {
    return `0${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
  }
  if (/^30\d{7,8}$/.test(digits)) {
    return `0${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }
  return String(raw).trim();
}

/**
 * Returns the subscriber phone number for clipboard copy without the "20" prefix
 * (e.g. "2056879897" / "020 5687 9897" -> "56879897").
 * Non-20 numbers such as 30XXXXXXXX landlines are preserved as normalized digits.
 */
export function getCopyablePhoneNumber(raw?: string | null): string {
  const norm = normalizeLaoPhone(raw);
  if (!norm) return '';
  if (norm.startsWith('20') && norm.length > 2) {
    return norm.slice(2);
  }
  return norm;
}

/**
 * Returns international phone number for WhatsApp links (Laos country code 856).
 * e.g. "8562055123456"
 */
export function getWhatsAppNumber(raw: string | undefined | null): string {
  if (!raw) return '';
  const norm = normalizeLaoPhone(raw);
  if (!norm) return '';
  if (norm.startsWith('20') || norm.startsWith('30')) {
    return '856' + norm;
  }
  const digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('856')) return digits;
  return '856' + norm;
}

/**
 * Generates direct WhatsApp chat URL with international prefix.
 */
export function getWhatsAppUrl(phone: string | undefined | null, text?: string): string {
  if (!phone) return '#';
  const waNum = getWhatsAppNumber(phone);
  if (!waNum) return '#';
  const baseUrl = `https://wa.me/${waNum}`;
  if (text) {
    return `${baseUrl}?text=${encodeURIComponent(text)}`;
  }
  return baseUrl;
}

/**
 * Validates if normalized string matches a valid Lao mobile or landline number format:
 * - Mobile: 10 digits starting with 20 followed by 2, 5, 7, 8, 9 (e.g. 2098347513)
 * - Landline / Winphone: 9-10 digits starting with 30 (e.g. 301234567)
 */
export function isValidLaoPhone(norm: string | undefined | null): boolean {
  if (!norm) return false;
  if (/^20[25789]\d{7}$/.test(norm)) return true;
  if (/^30\d{7,8}$/.test(norm)) return true;
  return false;
}

/**
 * Validates whether a raw phone string normalizes to a valid Lao WhatsApp-reachable number
 * (10-digit mobile starting with 20[25789] or 9-10 digit 30x landline).
 */
export function isValidWhatsAppPhone(raw: string | undefined | null): boolean {
  if (!raw || !raw.trim()) return false;
  return isValidLaoPhone(normalizeLaoPhone(raw));
}

/**
 * Smart phone extractor from free-form customer text (chat messages, pasted notes).
 * Automatically extracts primary phone (with 20 prepended) and optional shipping/backup phone.
 * Automatically ignores shop phone numbers (e.g. 020 5579 6816) so they are never treated as customer phones.
 */
export function extractPhonesFromText(
  text: string,
  options?: { shopPhone?: string; ignorePhones?: string[] }
): { primary: string; secondary: string } {
  if (!text) return { primary: '', secondary: '' };

  // Set of phone numbers that belong to the shop and must NEVER be treated as customer phones
  const ignoredSet = new Set<string>(['2055796816']);

  // Pull shopPhone from localStorage if running in browser
  if (typeof window !== 'undefined') {
    const localShopPhone = localStorage.getItem('shopPhone');
    if (localShopPhone) {
      const norm = normalizeLaoPhone(localShopPhone);
      if (norm) ignoredSet.add(norm);
    }
  }

  if (options?.shopPhone) {
    const norm = normalizeLaoPhone(options.shopPhone);
    if (norm) ignoredSet.add(norm);
  }

  if (options?.ignorePhones) {
    options.ignorePhones.forEach((p) => {
      const norm = normalizeLaoPhone(p);
      if (norm) ignoredSet.add(norm);
    });
  }

  // Check if text has an explicit shop phone label (e.g. ເບີຮ້ານ:, ໂທຮ້ານ:, ຕິດຕໍ່ຮ້ານ:)
  const shopLabelMatch = text.match(/(?:ເບີຮ້ານ|ເບີໂທຮ້ານ|ໂທຮ້ານ|ຕິດຕໍ່ຮ້ານ|ຮ້ານ|shop|shop\s*tel)[\s:.-]*?([0-9][\d \t.-]{6,16})/i);
  if (shopLabelMatch) {
    const shopNum = normalizeLaoPhone(shopLabelMatch[1]);
    if (shopNum) ignoredSet.add(shopNum);
  }

  let primary = '';
  let secondary = '';

  // 1. Check for labeled transport / backup phone first
  const shippingLabelMatch = text.match(/(?:ເບີຂົນສົ່ງ|ເບີສຳຮອງ|ເບີຮອງ|ເບີສຳຮອງຂົນສົ່ງ|เบอร์สำรอง|เบอร์ขนส่ง)[\s:.-]*?([0-9][\d \t.-]{6,16})/i);
  if (shippingLabelMatch) {
    const candidate = normalizeLaoPhone(shippingLabelMatch[1]);
    if (isValidLaoPhone(candidate) && !ignoredSet.has(candidate)) {
      secondary = candidate;
    }
  }

  // 2. Check for labeled primary / WhatsApp phone
  const primaryLabelMatch = text.match(/(?:ເບີໂທ|ເບີວອດແອັບ|ວອດແອັບ|ເບີຫຼັກ|ເບີ|เบอร์โทร|เบอร์หลัก|เบอร์|tel|phone|โทร|whatsapp)[\s:.-]*?([0-9][\d \t.-]{6,16})/i);
  if (primaryLabelMatch) {
    const candidate = normalizeLaoPhone(primaryLabelMatch[1]);
    if (isValidLaoPhone(candidate) && !ignoredSet.has(candidate)) {
      primary = candidate;
    }
  }

  // 3. Fallback: Search all complete number groups in the text
  // Using lookarounds (?<!\d) and (?!\d) to ensure we match whole numbers, never partial substrings
  // Using [ \t-] instead of \s to prevent bleeding across newlines
  const phonePattern = /(?<!\d)(?:\+?856[ \t-]?)?(?:020|20|030|30)?[ \t-]?[2-9][\d \t-]{6,12}(?!\d)/g;
  const matches = text.match(phonePattern) || [];

  for (const m of matches) {
    const norm = normalizeLaoPhone(m);
    if (!norm || !isValidLaoPhone(norm) || ignoredSet.has(norm)) continue;

    if (!primary) {
      primary = norm;
    } else if (!secondary && norm !== primary) {
      secondary = norm;
    }
  }

  return { primary, secondary };
}
