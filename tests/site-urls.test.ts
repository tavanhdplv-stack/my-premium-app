import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBaseUrl,
  getStorefrontBaseUrl,
  getStorefrontDisplayHost,
  getAdminBaseUrl,
  getStorefrontShopUrl,
} from '../app/lib/siteUrls';
import {
  getCustomerShippingLink,
  getCustomerOrderItemsLink,
} from '../app/lib/orderLinkUtils';

test('normalizeBaseUrl strips trailing slashes and adds https when missing', () => {
  assert.equal(
    normalizeBaseUrl('myshop-store.pages.dev/', 'https://fallback.example'),
    'https://myshop-store.pages.dev'
  );
  assert.equal(
    normalizeBaseUrl('https://myshop-store.pages.dev///', 'https://fallback.example'),
    'https://myshop-store.pages.dev'
  );
  assert.equal(
    normalizeBaseUrl('javascript:alert(1)', 'https://fallback.example'),
    'https://fallback.example'
  );
  assert.equal(
    normalizeBaseUrl('', 'https://fallback.example'),
    'https://fallback.example'
  );
});

test('siteUrls and customer links respect NEXT_PUBLIC_STOREFRONT_URL and NEXT_PUBLIC_ADMIN_URL', () => {
  const prevSf = process.env.NEXT_PUBLIC_STOREFRONT_URL;
  const prevAdmin = process.env.NEXT_PUBLIC_ADMIN_URL;
  try {
    delete process.env.NEXT_PUBLIC_STOREFRONT_URL;
    delete process.env.NEXT_PUBLIC_ADMIN_URL;

    assert.equal(getStorefrontBaseUrl(), 'https://namfon-shop.firebaseapp.com');
    assert.equal(getStorefrontDisplayHost(), 'namfon-shop.firebaseapp.com');
    assert.equal(getAdminBaseUrl(), 'https://myshop-preorder.firebaseapp.com');
    assert.equal(
      getCustomerShippingLink('ord-123'),
      'namfon-shop.firebaseapp.com/shipping?id=ord-123'
    );

    process.env.NEXT_PUBLIC_STOREFRONT_URL = 'https://myshop-store.pages.dev/';
    process.env.NEXT_PUBLIC_ADMIN_URL = 'https://myshop-preorder.pages.dev/';

    assert.equal(getStorefrontBaseUrl(), 'https://myshop-store.pages.dev');
    assert.equal(getStorefrontDisplayHost(), 'myshop-store.pages.dev');
    assert.equal(getAdminBaseUrl(), 'https://myshop-preorder.pages.dev');
    assert.equal(
      getStorefrontShopUrl('shop_abc'),
      'https://myshop-store.pages.dev?shop=shop_abc'
    );
    assert.equal(
      getCustomerShippingLink('ord-123', 'tok-999'),
      'myshop-store.pages.dev/shipping?id=ord-123&token=tok-999'
    );
    assert.equal(
      getCustomerOrderItemsLink('ord-123'),
      'myshop-store.pages.dev/order-items?id=ord-123'
    );
  } finally {
    if (prevSf === undefined) delete process.env.NEXT_PUBLIC_STOREFRONT_URL;
    else process.env.NEXT_PUBLIC_STOREFRONT_URL = prevSf;
    if (prevAdmin === undefined) delete process.env.NEXT_PUBLIC_ADMIN_URL;
    else process.env.NEXT_PUBLIC_ADMIN_URL = prevAdmin;
  }
});
