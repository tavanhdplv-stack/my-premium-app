import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInviteRegistrationUrl,
  buildInviteShareMessage,
  isEmailIdentifier,
  isValidEmailAddress,
  isValidLoginSecret,
  isValidNewPassword,
  isValidOtpCode,
  normalizeEmailInput,
  normalizeOtpCode,
  sanitizeShopSlugInput,
  suggestShopSlug,
} from '../app/lib/inviteAuthUtils.ts';

describe('Single-use shop invite, Gmail OTP & password/PIN helpers', () => {
  it('validates and normalizes Gmail / email identifiers cleanly', () => {
    assert.equal(normalizeEmailInput('  ShopOwner@Gmail.COM '), 'shopowner@gmail.com');
    assert.equal(isValidEmailAddress('shopowner@gmail.com'), true);
    assert.equal(isValidEmailAddress('not-an-email'), false);
    assert.equal(isValidEmailAddress('a@b'), false);
    assert.equal(isEmailIdentifier('user@gmail.com'), true);
    assert.equal(isEmailIdentifier('020 5579 6816'), false);
  });

  it('supports both new passwords (>= 6 chars, no whitespace) and legacy 4-6 digit PINs on login', () => {
    // Legacy numeric PINs remain valid for login
    assert.equal(isValidLoginSecret('1234'), true);
    assert.equal(isValidLoginSecret('123456'), true);
    assert.equal(isValidLoginSecret('123'), false);

    // New passwords require >= 6 chars and no whitespace
    assert.equal(isValidNewPassword('1234'), false);
    assert.equal(isValidNewPassword('ab 1234'), false);
    assert.equal(isValidNewPassword('MyShop2026!'), true);
    assert.equal(isValidLoginSecret('MyShop2026!'), true);
    assert.equal(isValidLoginSecret('abc12'), false);
  });

  it('normalizes and validates 6-digit OTP codes strictly', () => {
    assert.equal(normalizeOtpCode('12 34-5678'), '123456');
    assert.equal(isValidOtpCode('019283'), true);
    assert.equal(isValidOtpCode('12345'), false);
  });

  it('sanitizes custom shop slugs and avoids reserved system slugs', () => {
    assert.equal(sanitizeShopSlugInput('  My Shop!! 2026  '), 'my-shop-2026');
    assert.equal(suggestShopSlug('Admin', '02055551234'), 'shop_551234');
    assert.equal(suggestShopSlug('Namfon', '02055551234'), 'shop_551234');
    assert.equal(suggestShopSlug('register', '02055551234'), 'shop_551234');
    assert.equal(suggestShopSlug('Somsay Fashion', '02055551234'), 'somsay-fashion');
    assert.equal(suggestShopSlug('ຮ້ານ ຄຳແພງ', '02055559988'), 'shop_559988');
  });

  it('builds single-use registration URL and share message properly', () => {
    const url = buildInviteRegistrationUrl('https://myshop-preorder.web.app/', 'inv_abc123');
    assert.equal(url, 'https://myshop-preorder.web.app/register?invite=inv_abc123');

    const msg = buildInviteShareMessage({
      inviteUrl: url,
      note: 'ຮ້ານສົມໃຈ',
      allowStorefront: true,
    });
    assert.ok(msg.includes(url));
    assert.ok(msg.includes('ຮ້ານສົມໃຈ'));
    assert.ok(msg.includes('1 ຄັ້ງ'));
  });
});
