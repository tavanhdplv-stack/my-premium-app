// Compact, bijective short-code utilities for customer shipping (/s/<code>),
// customer order-items (/i/<code>), and shop registration invite (/r/<code>) links.
// Encodes the first 14 hex characters (56 bits) of an order's cryptographic public_token
// into a fixed 10-character Base62 code (62^10 > 2^56, ~7.2e16 unique codes).

const BASE62_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE62_RADIX = BigInt(62);
const MAX_56_BIT = BigInt(1) << BigInt(56);
const SHORT_CODE_LENGTH = 10;
const HEX_PREFIX_LENGTH = 14;

/**
 * Encodes a >=14-char hex public_token into a deterministic 10-char Base62 short code.
 * Returns null if the token is empty or not a valid hex string of sufficient length.
 */
export function encodeHexPrefixToShortCode(publicToken?: string | null): string | null {
  const clean = String(publicToken || '').trim().toLowerCase();
  if (clean.length < HEX_PREFIX_LENGTH) return null;
  const hex14 = clean.slice(0, HEX_PREFIX_LENGTH);
  if (!/^[0-9a-f]{14}$/.test(hex14)) return null;

  let value = BigInt(`0x${hex14}`);
  if (value < BigInt(0) || value >= MAX_56_BIT) return null;

  let out = '';
  for (let i = 0; i < SHORT_CODE_LENGTH; i++) {
    const rem = Number(value % BASE62_RADIX);
    out = BASE62_ALPHABET[rem] + out;
    value = value / BASE62_RADIX;
  }
  return out;
}

/**
 * Decodes a 10-char Base62 short code back to the 14-char lowercase hex prefix.
 * Returns null if invalid or outside the 56-bit range.
 */
export function decodeShortCodeToHexPrefix(shortCode?: string | null): string | null {
  const clean = String(shortCode || '').trim();
  if (!/^[0-9a-zA-Z]{10}$/.test(clean)) return null;

  let value = BigInt(0);
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE62_ALPHABET.indexOf(clean[i]);
    if (idx < 0) return null;
    value = value * BASE62_RADIX + BigInt(idx);
  }
  if (value < BigInt(0) || value >= MAX_56_BIT) return null;

  return value.toString(16).padStart(HEX_PREFIX_LENGTH, '0');
}

/**
 * Extracts a short code segment from a pathname like "/s/<code>", "/i/<code>", or "/r/<code>".
 */
export function extractShortCodeFromPathname(
  pathname: string | undefined | null,
  prefix: 's' | 'i' | 'r'
): string {
  const raw = String(pathname || '').trim();
  const re = new RegExp(`^/${prefix}/([0-9a-zA-Z_-]+)/?$`);
  const match = raw.match(re);
  return match?.[1] || '';
}
