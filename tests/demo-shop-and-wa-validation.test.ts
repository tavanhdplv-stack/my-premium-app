import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatPhoneWithZero, isValidWhatsAppPhone } from '../app/lib/phoneUtils';
import { DEMO_SHOP_CONFIG, needsAccountSecurityUpgrade } from '../app/lib/authUtils';
import type { UserAccount } from '../app/components/PhoneAuth';

const readWorkspaceFile = (relPath: string) =>
  fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

describe('Strict WhatsApp Phone Validation', () => {
  it('accepts valid Lao mobile and landline numbers in common formats', () => {
    assert.equal(isValidWhatsAppPhone('2055123456'), true);
    assert.equal(isValidWhatsAppPhone('020 5512 3456'), true);
    assert.equal(isValidWhatsAppPhone('55123456'), true);
    assert.equal(isValidWhatsAppPhone('+856 20 9999 0000'), true);
    assert.equal(isValidWhatsAppPhone('8562077123456'), true);
    assert.equal(isValidWhatsAppPhone('305123456'), true);
    assert.equal(isValidWhatsAppPhone(DEMO_SHOP_CONFIG.phone), true);
  });

  it('rejects empty, short, malformed, or invalid-prefix phone numbers', () => {
    assert.equal(isValidWhatsAppPhone(''), false);
    assert.equal(isValidWhatsAppPhone('   '), false);
    assert.equal(isValidWhatsAppPhone(null), false);
    assert.equal(isValidWhatsAppPhone(undefined), false);
    assert.equal(isValidWhatsAppPhone('12345'), false);
    assert.equal(isValidWhatsAppPhone('00000000'), false);
    assert.equal(isValidWhatsAppPhone('2011111111'), false);
    assert.equal(isValidWhatsAppPhone('2031234567'), false);
    assert.equal(isValidWhatsAppPhone('abc-def'), false);
  });

  it('blocks WhatsApp sending on missing/invalid phone in BillModal, OrderActionModal, and OrderList', () => {
    const billSrc = readWorkspaceFile('app/components/order-list/BillModal.tsx');
    const actionSrc = readWorkspaceFile('app/components/order-list/OrderActionModal.tsx');
    const listSrc = readWorkspaceFile('app/components/OrderList.tsx');
    assert.match(billSrc, /isValidWhatsAppPhone\(targetPhone\)/);
    assert.match(actionSrc, /isValidWhatsAppPhone\(effectiveWaPhone\)/);
    assert.doesNotMatch(actionSrc, /https:\/\/wa\.me\/\?text=/);
    assert.match(listSrc, /isValidWhatsAppPhone\(targetPhone\)/);
  });
});

describe('Demo Shop Configuration & Protection', () => {
  it('exposes a valid Demo Shop config with formatted Lao phone and 6-digit PIN', () => {
    assert.equal(DEMO_SHOP_CONFIG.shopSlug, 'demo_shop');
    assert.equal(isValidWhatsAppPhone(DEMO_SHOP_CONFIG.phone), true);
    assert.equal(formatPhoneWithZero(DEMO_SHOP_CONFIG.phone), DEMO_SHOP_CONFIG.displayPhone);
    assert.match(DEMO_SHOP_CONFIG.pin, /^\d{6}$/);
  });

  it('never triggers legacy security upgrade modal for the Demo Shop account', () => {
    const demoAccount: UserAccount = {
      phone: DEMO_SHOP_CONFIG.phone,
      shopName: DEMO_SHOP_CONFIG.shopName,
      shopSlug: DEMO_SHOP_CONFIG.shopSlug,
      pinHash: '',
      createdAt: new Date().toISOString(),
    };
    assert.equal(needsAccountSecurityUpgrade(demoAccount), false);

    const legacyShop: UserAccount = {
      phone: '2055001122',
      shopName: 'Legacy Shop',
      shopSlug: 'legacy_shop',
      pinHash: '',
      createdAt: new Date().toISOString(),
    };
    assert.equal(needsAccountSecurityUpgrade(legacyShop), true);
  });

  it('handles demo_shop setup/reset, flag toggles, stats, and protection natively on Cloudflare Worker + D1', () => {
    const workerSrc = readWorkspaceFile('cloudflare/r2-upload-worker/src/authSession.js');
    const detailSrc = readWorkspaceFile('app/components/order-settings/ShopDetailView.tsx');
    assert.match(workerSrc, /action === 'setup_or_reset_demo_shop'/);
    assert.match(workerSrc, /action === 'shop_monthly_order_stats'/);
    assert.match(workerSrc, /action === 'admin_toggle_flag'/);
    assert.match(workerSrc, /body\?\.allowChatRoom === 'boolean'/);
    assert.match(workerSrc, /claims\?\.shop_id === DEMO_SHOP_SLUG/);
    assert.match(workerSrc, /targetPhone === DEMO_SHOP_PHONE/);
    assert.match(workerSrc, /publishShopRealtimeEvent\(env, DEMO_SHOP_SLUG/);
    assert.match(workerSrc, /'cloudflare-d1'/);
    assert.match(detailSrc, /ລະບົບຫຼັງບ້ານ \(ຈັດການອໍເດີ\)/);
    assert.match(detailSrc, /adminAppUrl/);
  });
});
