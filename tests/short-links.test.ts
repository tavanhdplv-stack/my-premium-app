import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeHexPrefixToShortCode,
  decodeShortCodeToHexPrefix,
  extractShortCodeFromPathname,
} from '../app/lib/shortLinkUtils.ts';
import {
  getCustomerShippingLink,
  getCustomerOrderItemsLink,
} from '../app/lib/orderLinkUtils.ts';
import { buildInviteRegistrationUrl } from '../app/lib/inviteAuthUtils.ts';

describe('Short link encoding, decoding, and compact URL generation', () => {
  it('bijectively encodes and decodes 56-bit hex prefixes across edge values', () => {
    const samples = [
      '00000000000000000000000000000000',
      '00000000000001abcdef1234567890ab',
      'ffffffffffffffffffffffffffffffff',
      'c34edd88956c32c80bc472db4b67a895',
      '8ad4de92feb9046267d2b7cb93f0de32',
      'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    ];

    for (const token of samples) {
      const code = encodeHexPrefixToShortCode(token);
      assert.ok(code, `Expected short code for ${token}`);
      assert.equal(code.length, 10, `Short code must be exactly 10 chars, got ${code}`);
      assert.match(code, /^[0-9a-zA-Z]{10}$/);

      const decoded = decodeShortCodeToHexPrefix(code);
      assert.equal(decoded, token.slice(0, 14).toLowerCase());
    }
  });

  it('rejects malformed tokens and out-of-range Base62 codes cleanly', () => {
    assert.equal(encodeHexPrefixToShortCode(''), null);
    assert.equal(encodeHexPrefixToShortCode('tok_short'), null);
    assert.equal(encodeHexPrefixToShortCode('1234567890123'), null); // only 13 hex chars
    assert.equal(decodeShortCodeToHexPrefix(''), null);
    assert.equal(decodeShortCodeToHexPrefix('abc'), null);
    assert.equal(decodeShortCodeToHexPrefix('ZZZZZZZZZZ'), null); // > 2^56 - 1
    assert.equal(decodeShortCodeToHexPrefix('000000000!'), null);
  });

  it('generates compact /s/<code>, /i/<code>, and /r/<code> URLs while keeping legacy fallback', () => {
    const hexTok = 'c34edd88956c32c80bc472db4b67a895';
    const expectedCode = encodeHexPrefixToShortCode(hexTok);
    assert.ok(expectedCode);

    const shippingUrl = getCustomerShippingLink('794df6de-9a9e-4aae-bfc3-53a7d43f535f', hexTok);
    const itemsUrl = getCustomerOrderItemsLink('794df6de-9a9e-4aae-bfc3-53a7d43f535f', hexTok);
    const inviteUrl = buildInviteRegistrationUrl('https://lao-preoder.pages.dev', 'a9X4k2M7q1');

    assert.equal(shippingUrl, `lao-preoder-shop.pages.dev/s/${expectedCode}`);
    assert.equal(itemsUrl, `lao-preoder-shop.pages.dev/i/${expectedCode}`);
    assert.equal(inviteUrl, 'https://lao-preoder.pages.dev/r/a9X4k2M7q1');
    assert.ok(shippingUrl.length <= 42);
    assert.ok(itemsUrl.length <= 42);

    // Fallback when token is missing or non-hex
    assert.equal(
      getCustomerShippingLink('ORD-1'),
      'lao-preoder-shop.pages.dev/shipping?id=ORD-1'
    );
  });

  it('extracts short codes accurately from /s/, /i/, and /r/ pathnames', () => {
    assert.equal(extractShortCodeFromPathname('/s/0k8x2m9p4q', 's'), '0k8x2m9p4q');
    assert.equal(extractShortCodeFromPathname('/s/0k8x2m9p4q/', 's'), '0k8x2m9p4q');
    assert.equal(extractShortCodeFromPathname('/i/0k8x2m9p4q', 'i'), '0k8x2m9p4q');
    assert.equal(extractShortCodeFromPathname('/r/a9X4k2M7q1', 'r'), 'a9X4k2M7q1');
    assert.equal(extractShortCodeFromPathname('/shipping', 's'), '');
    assert.equal(extractShortCodeFromPathname('/s/a/b', 's'), '');
  });
});
