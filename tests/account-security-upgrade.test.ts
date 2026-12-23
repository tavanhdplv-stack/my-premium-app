import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { needsAccountSecurityUpgrade, type UserAccount } from '../app/lib/authUtils.ts';

function makeAccount(overrides: Partial<UserAccount> = {}): UserAccount {
  return {
    phone: '2059234594',
    shopName: 'ຕາວັນ',
    shopSlug: 'shop_234594',
    pinHash: '',
    createdAt: '2026-01-01T00:00:00Z',
    email: '',
    ownerName: '',
    ...overrides,
  };
}

describe('Legacy Account Security Upgrade Detection', () => {
  it('prompts both legacy Primary Admin and legacy sub-shop owners missing Gmail or ownerName', () => {
    const legacyAdmin = makeAccount({
      phone: '2055796816',
      shopName: 'ຮ້ານ ນໍ້າຝົນ',
      shopSlug: 'namfon',
      superAdminOriginPhone: '2055796816',
      email: '',
      ownerName: '',
    });
    const legacyCustomerShop = makeAccount({
      phone: '2059234594',
      shopSlug: 'shop_234594',
      email: '',
      ownerName: '',
    });
    const missingEmailOnly = makeAccount({
      ownerName: 'Tavan',
      email: '',
    });
    const missingOwnerOnly = makeAccount({
      ownerName: '',
      email: 'tavan@gmail.com',
    });

    assert.equal(needsAccountSecurityUpgrade(legacyAdmin), true);
    assert.equal(needsAccountSecurityUpgrade(legacyCustomerShop), true);
    assert.equal(needsAccountSecurityUpgrade(missingEmailOnly), true);
    assert.equal(needsAccountSecurityUpgrade(missingOwnerOnly), true);
  });

  it('stops prompting once both verified Gmail and ownerName are saved on the existing account', () => {
    const upgradedAdmin = makeAccount({
      phone: '2055796816',
      shopSlug: 'namfon',
      superAdminOriginPhone: '2055796816',
      email: 'admin@gmail.com',
      ownerName: 'Namfon',
    });
    const upgradedShop = makeAccount({
      email: 'tavan@gmail.com',
      ownerName: 'Tavan',
    });

    assert.equal(needsAccountSecurityUpgrade(upgradedAdmin), false);
    assert.equal(needsAccountSecurityUpgrade(upgradedShop), false);
  });

  it('never prompts staff sessions or Primary Admin impersonating a sub-shop', () => {
    const staffAccount = makeAccount({
      isStaff: true,
      staffId: 'st-1',
      staffName: 'Noi',
      email: '',
      ownerName: '',
    });
    const impersonatedSubShop = makeAccount({
      shopSlug: 'shop_234594',
      superAdminOriginPhone: '2055796816',
      email: '',
      ownerName: '',
    });

    assert.equal(needsAccountSecurityUpgrade(null), false);
    assert.equal(needsAccountSecurityUpgrade(staffAccount), false);
    assert.equal(needsAccountSecurityUpgrade(impersonatedSubShop), false);
  });
});
