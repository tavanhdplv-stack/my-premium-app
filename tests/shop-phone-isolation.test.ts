import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatPhoneWithZero,
  getWhatsAppNumber,
  getWhatsAppUrl,
} from '../app/lib/phoneUtils.ts';
import {
  getCustomerShippingLink,
  getCustomerOrderItemsLink,
  getShopStorefrontUrl,
  buildOrderShippingWhatsAppMessage,
} from '../app/lib/orderLinkUtils.ts';

const ROOT = path.resolve(process.cwd());

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Shop WhatsApp & Phone Isolation', () => {
  it('phoneUtils never falls back to primary admin number when phone is empty', () => {
    assert.equal(getWhatsAppNumber(''), '');
    assert.equal(getWhatsAppNumber(null), '');
    assert.equal(getWhatsAppUrl('', 'hello'), '#');
    assert.equal(formatPhoneWithZero(''), '');
    assert.equal(getWhatsAppNumber('020 5781 5998'), '8562057815998');
    assert.equal(
      getWhatsAppUrl('2057815998', 'hi'),
      'https://wa.me/8562057815998?text=hi'
    );
  });

  it('storeData phone helpers never default empty phone to primary admin number', () => {
    const src = readWorkspaceFile('app/storefront/storeData.ts');
    assert.doesNotMatch(src, /if\s*\(!phone\)\s*return\s*'020 5579 6816'/);
    assert.doesNotMatch(src, /if\s*\(!phone\)\s*return\s*'02055796816'/);
    assert.doesNotMatch(src, /if\s*\(!phone\)\s*return\s*'8562055796816'/);
    assert.match(src, /export\s+const\s+EMPTY_SHOP_SETTINGS/);
    assert.match(src, /get_public_shop_profile/);
  });

  it('shipping and order-items pages never unconditionally fall back to admin phone for other shops', () => {
    const shippingSrc = readWorkspaceFile('app/shipping/page.tsx');
    const orderItemsSrc = readWorkspaceFile('app/order-items/page.tsx');

    assert.doesNotMatch(shippingSrc, /shopPhone\s*\|\|\s*'020 5579 6816'/);
    assert.doesNotMatch(shippingSrc, /sPhone\s*\|\|\s*'020 5579 6816'/);
    assert.doesNotMatch(orderItemsSrc, /shopPhone\s*\|\|\s*'020 5579 6816'/);
  });

  it('storefront modals never hardcode admin phone fallback for other shops', () => {
    const productDetailSrc = readWorkspaceFile('app/storefront/components/ProductDetailModal.tsx');
    const trackerSrc = readWorkspaceFile('app/storefront/components/OrderTrackerModal.tsx');

    assert.doesNotMatch(productDetailSrc, /settings\?\.shopPhone\s*\|\|\s*'020 5579 6816'/);
    assert.doesNotMatch(trackerSrc, /currentSettings\.shopPhone\s*\|\|\s*'020 5579 6816'/);
  });

  it('public shop profile migration falls back to shop_accounts and strips admin phone for sub-shops', () => {
    const sql = readWorkspaceFile(
      'supabase/migrations/202612230001_fix_public_shop_profile_phone_fallback.sql'
    );
    assert.match(sql, /FROM\s+public\.shop_accounts/i);
    assert.match(sql, /NOT\s+IN\s*\(\s*'2055796816'/i);
    assert.match(sql, /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+public\.get_public_shop_profile/i);
  });

  it('authoritative phone sync migration prioritizes shop_accounts.phone over stale notes and backfills', () => {
    const sql = readWorkspaceFile(
      'supabase/migrations/202612230002_sync_shop_phone_authoritative.sql'
    );
    assert.match(sql, /IF\s+v_acct_phone\s*=\s*''/i);
    assert.match(sql, /UPDATE\s+public\.notes/i);
    assert.match(sql, /UPDATE\s+public\.storefront_settings/i);
    assert.match(sql, /UPDATE\s+public\.public_shop_profiles/i);
  });

  it('auth-session change_phone syncs shop_accounts, public_shop_profiles, notes, and storefront_settings', () => {
    const fnSrc = readWorkspaceFile('supabase/functions/auth-session/index.ts');
    const changePhoneIdx = fnSrc.indexOf('action === "change_phone"');
    assert.ok(changePhoneIdx > 0);
    const nextActionIdx = fnSrc.indexOf('action === "get_shop_quota"', changePhoneIdx);
    const slice = fnSrc.slice(changePhoneIdx, nextActionIdx > changePhoneIdx ? nextActionIdx : changePhoneIdx + 5500);
    assert.match(slice, /from\("shop_accounts"\)/);
    assert.match(slice, /from\("public_shop_profiles"\)/);
    assert.match(slice, /from\("notes"\)/);
    assert.match(slice, /from\("storefront_settings"\)/);
  });

  it('OrderHome, OrderList, OrderBills, and OrderSettings listen to shop_profile_updated and isolate admin phone', () => {
    const homeSrc = readWorkspaceFile('app/components/OrderHome.tsx');
    const listSrc = readWorkspaceFile('app/components/OrderList.tsx');
    const billsSrc = readWorkspaceFile('app/components/OrderBills.tsx');
    const settingsSrc = readWorkspaceFile('app/components/order-settings/useOrderSettingsState.tsx');

    assert.match(homeSrc, /shop_profile_updated/);
    assert.match(homeSrc, /isPrimaryAdminPhoneDigits/);
    assert.match(listSrc, /shop_profile_updated/);
    assert.match(billsSrc, /shop_profile_updated/);
    assert.match(settingsSrc, /shop_profile_updated/);
    assert.match(settingsSrc, /authoritativeOwnerPhone/);
  });

  it('sub-shop customer links never include namfon-shop or .web.app domain and use compact Cloudflare Pages URLs', () => {
    const hexTok = 'c34edd88956c32c80bc472db4b67a895';
    const shippingLink = getCustomerShippingLink('ORD-9', hexTok, 'thip_shop');
    const orderItemsLink = getCustomerOrderItemsLink('ORD-9', hexTok, 'shop_234594');
    const subStorefrontUrl = getShopStorefrontUrl('thip_shop');

    assert.match(shippingLink, /^lao-preoder-shop\.pages\.dev\/s\/[0-9a-zA-Z]{10}$/);
    assert.match(orderItemsLink, /^lao-preoder-shop\.pages\.dev\/i\/[0-9a-zA-Z]{10}$/);
    assert.equal(subStorefrontUrl, 'https://lao-preoder-shop.pages.dev?shop=thip_shop');
    assert.ok(!shippingLink.includes('.web.app'));
    assert.ok(!shippingLink.includes('namfon-shop'));
    assert.ok(!orderItemsLink.includes('.web.app'));
    assert.ok(!subStorefrontUrl.includes('.web.app'));
    assert.equal(
      getShopStorefrontUrl('namfon'),
      'https://lao-preoder-shop.pages.dev?shop=namfon'
    );
    const subShopMsg = buildOrderShippingWhatsAppMessage({
      id: 'ORD-9',
      public_token: hexTok,
      shop_id: 'shop_234594',
      items: [{ name: 'Item A', qty: 1, price: 50000 }],
    });
    assert.ok(subShopMsg.includes(shippingLink));
    assert.ok(!subShopMsg.includes('namfon-shop'));
    assert.ok(!subShopMsg.includes('.web.app'));
  });
});
