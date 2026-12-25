import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import { handleCoreFetchWithCloudflareD1, matchCoreRestTarget } from '../app/lib/notesD1Fetch.ts';

describe('Phase 4: Cloudflare D1 Stock Catalog, Storefront Products & Public Shop Profile', () => {
  it('hydrates JSON/boolean columns on public GET /core/rest/storefront_products and blocks public GET /core/rest/stocks', async () => {
    const ORIGIN = 'https://lao-preoder-shop.pages.dev';
    const mockDb = {
      prepare(sql: string) {
        const q = sql.replace(/\s+/g, ' ').trim();
        return {
          bind(...params: unknown[]) {
            return {
              async all() {
                if (q.includes('FROM storefront_products')) {
                  return {
                    results: [
                      {
                        id: 'p-1',
                        shop_id: 'namfon',
                        name: 'Dress A',
                        price: 180000,
                        in_stock: 1,
                        is_featured: 1,
                        is_new: 0,
                        images: '["https://img.example/1.webp"]',
                        sizes: '["S","M"]',
                        colors: '["White"]',
                        variant_stock: '{"S":5}',
                      },
                    ],
                  };
                }
                return { results: [] };
              },
              async first() {
                if (q.includes('FROM shop_accounts') && params[0] === 'sub_shop') {
                  return { shop_name: 'Sub Shop', phone: '2098765432', allow_storefront: 1, allow_stock_catalog: 1 };
                }
                if (q.includes('FROM public_shop_profiles') && params[0] === 'sub_shop') {
                  return {
                    shop_name: 'Sub Shop',
                    shop_phone: '2055796816', // stale admin phone must NEVER override shop_accounts.phone!
                    shop_logo: 'https://img.example/logo.webp',
                    allow_storefront: 1,
                    transport_phones: '{"anousith":"20111","hal":"20222"}',
                  };
                }
                if (q.includes('FROM notes')) {
                  return { content: JSON.stringify({ shopPhone: '2055796816', bcelAccountName: 'SUB CO' }) };
                }
                return null;
              },
            };
          },
          async all() {
            if (q.includes('FROM stocks')) {
              return {
                results: [
                  {
                    id: 'st-1',
                    shop_id: 'sub_shop',
                    item_name: 'Bag X',
                    cost_price: 50000, // sensitive: must NEVER be returned by public RPC!
                    selling_price: 120000,
                    image_url: 'https://img.example/bag.webp',
                    quantity: 4,
                    notes: '#ORDERING# [CAT:Bags] [SHOP:sub_shop]',
                  },
                ],
              };
            }
            return { results: [] };
          },
          async first() {
            return null;
          },
        };
      },
    };

    const env = {
      AUTH_JWT_SECRET: 'phase4-test-secret-32chars-long',
      ALLOWED_ORIGINS: 'https://*.lao-preoder-shop.pages.dev',
      CORE_DB: mockDb,
    };

    // 1. Public GET /core/rest/storefront_products succeeds without JWT and hydrates JSON/booleans
    const prodRes = await worker.fetch(
      new Request('https://worker.example/core/rest/storefront_products?select=*&shop_id=eq.namfon', {
        method: 'GET',
        headers: { Origin: ORIGIN },
      }),
      env
    );
    assert.equal(prodRes.status, 200);
    assert.equal(prodRes.headers.get('X-Core-Backend'), 'cloudflare-d1');
    const prods = (await prodRes.json()) as Array<{
      id: string;
      in_stock: boolean;
      is_new: boolean;
      images: string[];
      sizes: string[];
      variant_stock: Record<string, number>;
    }>;
    assert.equal(prods.length, 1);
    assert.equal(prods[0].in_stock, true);
    assert.equal(prods[0].is_new, false);
    assert.deepEqual(prods[0].images, ['https://img.example/1.webp']);
    assert.deepEqual(prods[0].sizes, ['S', 'M']);
    assert.deepEqual(prods[0].variant_stock, { S: 5 });

    // 2. Public GET /core/rest/stocks without JWT MUST be rejected (401) to protect cost_price
    const stockDirectRes = await worker.fetch(
      new Request('https://worker.example/core/rest/stocks?select=*', {
        method: 'GET',
        headers: { Origin: ORIGIN },
      }),
      env
    );
    assert.equal(stockDirectRes.status, 401);

    // 3. Public RPC /core/rpc/get_public_stock_catalog strips cost_price and parses #ORDERING# + [CAT:...]
    const catRes = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_stock_catalog', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_shop_id: 'sub_shop' }),
      }),
      env
    );
    assert.equal(catRes.status, 200);
    const catalog = (await catRes.json()) as Array<Record<string, unknown>>;
    assert.equal(catalog.length, 1);
    assert.equal(catalog[0].item_name, 'Bag X');
    assert.equal(catalog[0].ordering, true);
    assert.equal(catalog[0].category, 'Bags');
    assert.equal('cost_price' in catalog[0], false, 'Public stock catalog MUST NEVER expose cost_price');

    // 4. Public RPC /core/rpc/get_public_shop_profile enforces authoritative shop_accounts.phone
    const profRes = await worker.fetch(
      new Request('https://worker.example/core/rpc/get_public_shop_profile', {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_shop_id: 'sub_shop' }),
      }),
      env
    );
    assert.equal(profRes.status, 200);
    const profile = (await profRes.json()) as {
      shopSlug: string;
      shopPhone: string;
      bcelAccountName: string;
      transportPhones: { anousith: string; hal: string };
    };
    assert.equal(profile.shopSlug, 'sub_shop');
    assert.equal(profile.shopPhone, '2098765432', 'Must use shop_accounts.phone and never leak primary admin phone');
    assert.equal(profile.bcelAccountName, 'SUB CO');
    assert.deepEqual(profile.transportPhones, {
      anousith: '20111',
      hal: '20222',
      mixay: '',
      jt: '',
      unitel: '',
      enabled: ['anousith', 'hal'],
    });
  });

  it('routes public storefront/RPC requests to Cloudflare D1 without JWT and keeps public storefront_orders on Supabase', async () => {
    assert.deepEqual(
      matchCoreRestTarget('https://proj.supabase.co/rest/v1/rpc/get_public_stock_catalog')?.kind,
      'rpc'
    );
    assert.equal(matchCoreRestTarget('https://proj.supabase.co/rest/v1/storefront_orders')?.kind, 'table');
    assert.equal(matchCoreRestTarget('https://proj.supabase.co/rest/v1/orders')?.kind, 'table');

    const calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      calledUrls.push(url);
      return new Response(JSON.stringify([{ ok: true }]), { status: 200 });
    };

    // Public (jwt = null) storefront_products read -> routed to Cloudflare D1
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/storefront_products?select=*',
      { method: 'GET' },
      null,
      undefined,
      { storefrontEnabledOverride: true, cfCoreBaseOverride: 'https://cf.example/core', baseFetch: mockFetch }
    );
    assert.equal(calledUrls[0], 'https://cf.example/core/rest/storefront_products?select=*');

    // Public (jwt = null) RPC get_public_shop_profile -> routed to Cloudflare D1
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/rpc/get_public_shop_profile',
      { method: 'POST', body: JSON.stringify({ p_shop_id: 'namfon' }) },
      null,
      undefined,
      { storefrontEnabledOverride: true, cfCoreBaseOverride: 'https://cf.example/core', baseFetch: mockFetch }
    );
    assert.equal(calledUrls[1], 'https://cf.example/core/rpc/get_public_shop_profile');

    // Public (jwt = null) stocks direct read -> passes through (never hits Cloudflare without JWT)
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/stocks?select=*',
      { method: 'GET' },
      null,
      undefined,
      { storefrontEnabledOverride: true, cfCoreBaseOverride: 'https://cf.example/core', baseFetch: mockFetch }
    );
    assert.equal(calledUrls[2], 'https://proj.supabase.co/rest/v1/stocks?select=*');

    // Public (jwt = null) storefront_orders checkout POST -> passes straight to Supabase
    await handleCoreFetchWithCloudflareD1(
      'https://proj.supabase.co/rest/v1/storefront_orders',
      { method: 'POST', body: JSON.stringify({ id: 'sf-1' }) },
      null,
      undefined,
      { storefrontEnabledOverride: true, ordersDualWriteOverride: true, cfCoreBaseOverride: 'https://cf.example/core', baseFetch: mockFetch }
    );
    assert.equal(calledUrls[3], 'https://proj.supabase.co/rest/v1/storefront_orders');
  });
});
