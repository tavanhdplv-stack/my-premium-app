import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import {
  DEFAULT_WHATSAPP_GREETING,
  DEFAULT_RESPONSE_TIME,
  DEFAULT_WHATSAPP_RESPONSE_TIME,
  DEFAULT_FACEBOOK_RESPONSE_TIME,
  buildCallHref,
  extractWhatsAppDigits,
  buildWhatsAppHref,
  buildWhatsAppWebFallbackHref,
  buildWhatsAppNativeDeepLink,
  buildAndroidChromeIntentUrl,
  isTikTokInAppBrowser,
  isContactGatewayHost,
  isFacebookShareUrl,
  extractFacebookPageId,
  buildFacebookHref,
  buildFacebookMessengerHref,
  buildFacebookNativeDeepLink,
  buildInstagramHref,
  buildTikTokHref,
  extractDisplayHandle,
  extractShopSlugFromContactLocation,
  sanitizeShopContactLinks,
  countActiveContactChannels,
} from '../app/lib/contactLinks.ts';
import { getShopContactUrl } from '../app/lib/siteUrls.ts';

describe('Per-Shop Contact Link (Bio Link) helpers, URL routing, and multi-shop RPC isolation', () => {
  it('builds safe deep links for Phone, WhatsApp, Facebook, Instagram, and TikTok while blocking unsafe protocols', () => {
    assert.equal(buildCallHref('020 5579 6816'), 'tel:+8562055796816');
    assert.equal(buildCallHref('2055796816'), 'tel:+8562055796816');
    assert.equal(buildCallHref('123'), '');

    assert.equal(extractWhatsAppDigits('020 5579 6816'), '8562055796816');
    assert.equal(extractWhatsAppDigits('+856 20-5579-6816'), '8562055796816');
    assert.equal(extractWhatsAppDigits('https://wa.me/+856-20-5579-6816'), '8562055796816');
    assert.equal(extractWhatsAppDigits('https://api.whatsapp.com/send?phone=+8562055796816'), '8562055796816');

    assert.equal(buildWhatsAppHref('020 5579 6816'), 'https://wa.me/8562055796816');
    assert.equal(buildWhatsAppHref('+856 20-5579-6816'), 'https://wa.me/8562055796816');
    assert.equal(
      buildWhatsAppHref('020 5579 6816', 'ສະບາຍດີ ຂໍສັ່ງຊື້'),
      `https://wa.me/8562055796816?text=${encodeURIComponent('ສະບາຍດີ ຂໍສັ່ງຊື້')}`
    );
    assert.equal(
      buildWhatsAppHref('wa.me/8562099998888', 'Hi Shop'),
      'https://wa.me/8562099998888?text=Hi%20Shop'
    );
    assert.equal(buildWhatsAppHref('wa.me/8562099998888'), 'https://wa.me/8562099998888');
    assert.equal(
      buildWhatsAppWebFallbackHref('020 5579 6816', 'Hi BOTAN'),
      'https://api.whatsapp.com/send?phone=8562055796816&text=Hi%20BOTAN'
    );
    assert.equal(buildWhatsAppHref('javascript:alert(1)'), '');
    assert.equal(
      buildWhatsAppNativeDeepLink('020 5579 6816', 'Hi'),
      'whatsapp://send?phone=8562055796816&text=Hi'
    );
    assert.equal(
      buildAndroidChromeIntentUrl('https://wa.me/8562055796816'),
      'intent://wa.me/8562055796816#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fwa.me%2F8562055796816;end'
    );
    assert.equal(
      isTikTokInAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 BytedanceWebview/d8a21c6 TikTok/35.0'),
      true
    );
    assert.equal(
      isTikTokInAppBrowser('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Trill/36.1.0 TTWebView/120'),
      true
    );
    assert.equal(
      isTikTokInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/125.0.0.0 Mobile Safari/537.36'),
      false
    );
    assert.equal(isContactGatewayHost('contact-la.pages.dev'), true);
    assert.equal(isContactGatewayHost('abc123.contact-la.pages.dev'), true);
    assert.equal(isContactGatewayHost('contact-la.pages.dev', '?direct=1'), false);
    assert.equal(isContactGatewayHost('lao-preoder-shop.pages.dev'), false);
    assert.equal(isContactGatewayHost('localhost'), false);

    assert.equal(isFacebookShareUrl('https://www.facebook.com/share/1DonuPih5L/'), true);
    assert.equal(isFacebookShareUrl('https://www.facebook.com/profile.php?id=61573294772516'), false);
    assert.equal(extractFacebookPageId('https://www.facebook.com/profile.php?id=61573294772516'), '61573294772516');
    assert.equal(extractFacebookPageId('https://www.facebook.com/p/Botan-Shop-61573294772516/'), '61573294772516');
    assert.equal(extractFacebookPageId('https://www.facebook.com/people/Botan-Shop/61573294772516/'), '61573294772516');
    assert.equal(extractFacebookPageId('https://www.facebook.com/share/1DonuPih5L/'), '');

    assert.equal(buildFacebookHref('botanshop'), 'https://www.facebook.com/botanshop');
    assert.equal(buildFacebookHref('fb.com/botanshop'), 'https://www.facebook.com/botanshop');
    assert.equal(buildFacebookHref('m.facebook.com/botanshop?mibextid=wwXIfr'), 'https://www.facebook.com/botanshop');
    assert.equal(
      buildFacebookHref('https://www.facebook.com/p/Botan-Shop-61573294772516/?wtsid=rdr_123&_rdr'),
      'https://www.facebook.com/profile.php?id=61573294772516'
    );
    assert.equal(buildFacebookHref('https://m.me/botanshop'), 'https://m.me/botanshop');
    assert.equal(
      buildFacebookHref('My Shop Page https://www.facebook.com/share/1AbCdEfG/?mibextid=wwXIfr'),
      'https://www.facebook.com/share/1AbCdEfG/'
    );
    assert.equal(buildFacebookHref('javascript:alert(1)'), '');
    assert.equal(
      buildFacebookMessengerHref('https://www.facebook.com/profile.php?id=61573294772516'),
      'https://m.me/61573294772516'
    );
    assert.equal(buildFacebookMessengerHref('https://www.facebook.com/share/1DonuPih5L/'), '');
    assert.equal(
      buildFacebookNativeDeepLink('https://www.facebook.com/profile.php?id=61573294772516'),
      'fb://profile/61573294772516'
    );

    assert.equal(buildInstagramHref('@botan_shop'), 'https://www.instagram.com/botan_shop');
    assert.equal(buildInstagramHref('instagram.com/botan_shop'), 'https://instagram.com/botan_shop');
    assert.equal(buildInstagramHref('javascript:alert(1)'), '');

    assert.equal(buildTikTokHref('@botan.lao'), 'https://www.tiktok.com/@botan.lao');
    assert.equal(buildTikTokHref('botan.lao'), 'https://www.tiktok.com/@botan.lao');
    assert.equal(buildTikTokHref('https://www.tiktok.com/@botan.lao'), 'https://www.tiktok.com/@botan.lao');
    assert.equal(buildTikTokHref('javascript:alert(1)'), '');

    assert.equal(extractDisplayHandle('https://www.instagram.com/botan_shop/', '@'), '@botan_shop');
    assert.equal(extractDisplayHandle('https://www.facebook.com/botanshop', ''), 'botanshop');
    assert.equal(extractDisplayHandle('https://www.facebook.com/share/1DonuPih5L/', ''), '');
    assert.equal(extractDisplayHandle('https://www.facebook.com/profile.php?id=100012345678901', ''), '');
  });

  it('resolves shop slugs cleanly from /<slug>, /contact/<slug>, /c/<slug>, and ?shop=<slug> and builds short Contact Link URLs', () => {
    assert.equal(extractShopSlugFromContactLocation('/namfon', ''), 'namfon');
    assert.equal(extractShopSlugFromContactLocation('/Botan_Shop/', ''), 'botan_shop');
    assert.equal(extractShopSlugFromContactLocation('/contact/namfon', ''), 'namfon');
    assert.equal(extractShopSlugFromContactLocation('/contact/Botan_Shop/', ''), 'botan_shop');
    assert.equal(extractShopSlugFromContactLocation('/c/kham_store', ''), 'kham_store');
    assert.equal(extractShopSlugFromContactLocation('/contact', '?shop=my_shop'), 'my_shop');
    assert.equal(extractShopSlugFromContactLocation('/contact', ''), 'namfon');
    assert.equal(extractShopSlugFromContactLocation('/', ''), 'namfon');

    const prevEnv = process.env.NEXT_PUBLIC_CONTACT_URL;
    try {
      delete process.env.NEXT_PUBLIC_CONTACT_URL;
      assert.equal(getShopContactUrl('namfon'), 'https://contact-la.pages.dev/namfon');
      assert.equal(getShopContactUrl('Shop_Alpha!'), 'https://contact-la.pages.dev/shop_alpha');

      process.env.NEXT_PUBLIC_CONTACT_URL = 'https://contact.mybrand.la';
      assert.equal(getShopContactUrl('namfon'), 'https://contact.mybrand.la/namfon');
    } finally {
      if (prevEnv === undefined) delete process.env.NEXT_PUBLIC_CONTACT_URL;
      else process.env.NEXT_PUBLIC_CONTACT_URL = prevEnv;
    }
  });

  it('sanitizes contactLinks payloads and counts active channels accurately', () => {
    const clean = sanitizeShopContactLinks({
      bio: '  PreOrder authentic goods  ',
      phone: '020 5555 1111',
      whatsapp: '020 5555 1111',
      facebook: 'botanshop',
      instagram: '@botanshop',
      tiktok: '@botan_tt',
      location: 'Vientiane',
      showStorefront: false,
      showStockCatalog: true,
    });
    assert.equal(clean.bio, 'PreOrder authentic goods');
    assert.equal(clean.whatsappMessage, DEFAULT_WHATSAPP_GREETING);
    assert.equal(clean.whatsappResponseTime, DEFAULT_WHATSAPP_RESPONSE_TIME);
    assert.equal(clean.facebookResponseTime, DEFAULT_FACEBOOK_RESPONSE_TIME);
    assert.equal(clean.responseTime, DEFAULT_RESPONSE_TIME);
    assert.equal(clean.theme, 'cream');
    assert.equal(clean.showStorefront, false);
    assert.equal(clean.showStockCatalog, true);
    assert.equal(countActiveContactChannels(clean), 5);

    const clearedMsg = sanitizeShopContactLinks({
      whatsapp: '020 5555 1111',
      whatsappMessage: '',
      whatsappResponseTime: 'ຕອບໄວ 1-5 ນາທີ',
      facebookResponseTime: 'ຕອບໃນ 1 ຊົ່ວໂມງ',
      responseTime: '',
      theme: 'rose',
    });
    assert.equal(clearedMsg.whatsappMessage, '');
    assert.equal(clearedMsg.whatsappResponseTime, 'ຕອບໄວ 1-5 ນາທີ');
    assert.equal(clearedMsg.facebookResponseTime, 'ຕອບໃນ 1 ຊົ່ວໂມງ');
    assert.equal(clearedMsg.responseTime, '');
    assert.equal(clearedMsg.theme, 'rose');
  });

  it('returns strictly shop-isolated contactLinks from Cloudflare Worker get_public_shop_profile RPC', async () => {
    const ORIGIN = 'https://lao-preoder-shop.pages.dev';
    const notesByTitle: Record<string, { content: string }> = {
      ___SYSTEM_SETTINGS___: {
        content: JSON.stringify({
          shopName: 'ຮ້ານ ນໍ້າຝົນ',
          contactLinks: {
            bio: 'Main Shop Bio',
            facebook: 'namfon.page',
            instagram: '@namfon_ig',
            tiktok: '@namfon_tt',
          },
        }),
      },
      ___SYSTEM_SETTINGS_shop_b___: {
        content: JSON.stringify({
          shopName: 'Shop B Boutique',
          contactLinks: {
            bio: 'Shop B Bio',
            phone: '020 9988 7766',
            whatsapp: '020 9988 7766',
            facebook: 'shopb.official',
            instagram: '',
            tiktok: '@shopb_tt',
            location: 'Luang Prabang',
            showStorefront: true,
            showStockCatalog: false,
          },
        }),
      },
    };

    const mockCoreDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              async first() {
                if (q.includes('FROM shop_accounts')) {
                  const slug = String(params[0] || '');
                  if (slug === 'shop_b') {
                    return { shop_name: 'Shop B Boutique', phone: '2099887766', allow_storefront: 1, allow_stock_catalog: 1 };
                  }
                  return { shop_name: 'ຮ້ານ ນໍ້າຝົນ', phone: '2055796816', allow_storefront: 1, allow_stock_catalog: 1 };
                }
                if (q.includes('FROM public_shop_profiles')) return null;
                if (q.includes('FROM notes WHERE title = ?')) {
                  return notesByTitle[String(params[0] || '')] || null;
                }
                return null;
              },
            };
          },
          async first() {
            return null;
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: 'contact-link-test-secret-32chars!!',
      ALLOWED_ORIGINS: 'https://*.lao-preoder-shop.pages.dev',
      CORE_DB: mockCoreDb,
    };

    const resB = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_shop_profile', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_shop_id: 'shop_b' }),
      }),
      env
    );
    assert.equal(resB.status, 200);
    const profB = (await resB.json()) as {
      shopSlug: string;
      shopName: string;
      shopPhone: string;
      allowStockCatalog: boolean;
      contactLinks: Record<string, unknown>;
    };
    assert.equal(profB.shopSlug, 'shop_b');
    assert.equal(profB.shopName, 'Shop B Boutique');
    assert.equal(profB.shopPhone, '2099887766');
    assert.equal(profB.allowStockCatalog, true);
    assert.equal(profB.contactLinks.bio, 'Shop B Bio');
    assert.equal(profB.contactLinks.facebook, 'shopb.official');
    assert.equal(profB.contactLinks.tiktok, '@shopb_tt');
    assert.equal(profB.contactLinks.showStockCatalog, false);
    assert.notEqual(profB.contactLinks.facebook, 'namfon.page');
  });
});
