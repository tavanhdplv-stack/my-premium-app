import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/r2-upload-worker/src/index.js';
import { getCloudflareAuthSessionUrl } from '../app/lib/cloudflareBackendFlags.ts';

async function hashPbkdf2ForTest(pin: string): Promise<string> {
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

function createMockCoreAuthD1(seed: {
  shops: Array<Record<string, unknown>>;
  staff?: Array<Record<string, unknown>>;
  invites?: Array<Record<string, unknown>>;
  profiles?: Array<Record<string, unknown>>;
}) {
  const shops = [...seed.shops];
  const staff = [...(seed.staff || [])];
  const invites = [...(seed.invites || [])];
  const profiles = [...(seed.profiles || [])];
  const rateLimits = new Map<string, { rate_key: string; failed_attempts: number; locked_until: string | null }>();

  function exec(sql: string, params: unknown[]) {
    const q = sql.replace(/\s+/g, ' ').trim();
    if (q.startsWith('DELETE FROM auth_rate_limits')) {
      rateLimits.delete(String(params[0]));
      return { success: true };
    }
    if (q.startsWith('SELECT failed_attempts, locked_until FROM auth_rate_limits') || q.startsWith('SELECT failed_attempts FROM auth_rate_limits')) {
      return { first: rateLimits.get(String(params[0])) || null };
    }
    if (q.startsWith('INSERT OR REPLACE INTO auth_rate_limits')) {
      const rate_key = String(params[0]);
      if (q.includes('VALUES (?, 0, ?, ?)')) {
        rateLimits.set(rate_key, { rate_key, failed_attempts: 0, locked_until: String(params[1]) });
      } else {
        rateLimits.set(rate_key, { rate_key, failed_attempts: Number(params[1]), locked_until: null });
      }
      return { success: true };
    }
    if (q.startsWith('SELECT * FROM shop_accounts WHERE phone = ?')) {
      return { first: shops.find((s) => s.phone === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM shop_accounts WHERE LOWER(email) = ?')) {
      return { first: shops.find((s) => String(s.email || '').toLowerCase() === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM shop_accounts WHERE shop_slug = ?')) {
      return { first: shops.find((s) => s.shop_slug === params[0]) || null };
    }
    if (q.startsWith("SELECT * FROM shop_accounts WHERE shop_slug = 'namfon'")) {
      return { first: shops.find((s) => s.shop_slug === 'namfon') || null };
    }
    if (q.startsWith('SELECT shop_slug, shop_name FROM shop_accounts WHERE shop_slug = ?')) {
      return { first: shops.find((s) => s.shop_slug === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM shop_accounts ORDER BY created_at DESC')) {
      return { results: shops };
    }
    if (q.startsWith('SELECT allow_storefront FROM shop_accounts WHERE shop_slug = ?')) {
      return { first: shops.find((s) => s.shop_slug === params[0]) || null };
    }
    if (q.startsWith('SELECT allow_stock_catalog FROM shop_accounts WHERE shop_slug = ?')) {
      return { first: shops.find((s) => s.shop_slug === params[0]) || null };
    }
    if (q.startsWith('SELECT allow_storefront FROM public_shop_profiles WHERE shop_id = ?')) {
      return { first: profiles.find((p) => p.shop_id === params[0]) || null };
    }
    if (q.startsWith('SELECT allow_stock_catalog FROM public_shop_profiles WHERE shop_id = ?')) {
      return { first: profiles.find((p) => p.shop_id === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM staff_accounts WHERE phone = ?')) {
      return { first: staff.find((s) => s.phone === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM staff_accounts WHERE id = ?')) {
      return { first: staff.find((s) => s.id === params[0]) || null };
    }
    if (q.startsWith('SELECT * FROM staff_accounts WHERE shop_slug = ?')) {
      return { results: staff.filter((s) => s.shop_slug === params[0]) };
    }
    if (q.startsWith('SELECT * FROM shop_invites WHERE token = ?')) {
      return { first: invites.find((i) => i.token === params[0]) || null };
    }
    if (q.startsWith("SELECT * FROM shop_invites WHERE status != 'revoked'")) {
      return { results: invites.filter((i) => i.status !== 'revoked') };
    }
    throw new Error(`Unsupported mock SQL in Phase 2 auth test: ${q}`);
  }

  return {
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          return {
            async first() {
              return exec(sql, params).first ?? null;
            },
            async all() {
              return { results: exec(sql, params).results ?? [] };
            },
            async run() {
              return exec(sql, params);
            },
          };
        },
        async all() {
          return { results: exec(sql, []).results ?? [] };
        },
        async first() {
          return exec(sql, []).first ?? null;
        },
      };
    },
  };
}

describe('Phase 2: Cloudflare Worker /auth-session (D1 CORE_DB)', () => {
  it('derives Cloudflare /auth-session URL cleanly from NEXT_PUBLIC_R2_UPLOAD_URL', () => {
    assert.equal(
      getCloudflareAuthSessionUrl({
        NEXT_PUBLIC_R2_UPLOAD_URL: 'https://preorder-r2-upload.tavanhdplv.workers.dev/upload',
      }),
      'https://preorder-r2-upload.tavanhdplv.workers.dev/auth-session'
    );
  });

  it('authenticates owner + staff via D1 PBKDF2, verifies session JWT, checks short invites, and switches shops natively on Edge', async () => {
    const SECRET = 'phase2-edge-auth-test-secret-32chars';
    const ORIGIN = 'https://lao-preoder.pages.dev';
    const adminHash = await hashPbkdf2ForTest('246810');
    const staffHash = await hashPbkdf2ForTest('1357');

    const mockCoreDb = createMockCoreAuthD1({
      shops: [
        {
          phone: '2055796816',
          shop_slug: 'namfon',
          shop_name: 'ຮ້ານ ນໍ້າຝົນ',
          pin_hash: adminHash,
          app_role: 'primary_admin',
          allow_storefront: 1,
          allow_chat_room: 1,
          allow_stock_catalog: 1,
          db_limit_mb: 500,
          img_limit_mb: 1000,
          excess_fee_lak: 0,
          monthly_order_limit: 0,
          monthly_price_lak: 0,
          created_at: '2026-01-01T00:00:00Z',
        },
        {
          phone: '2099112233',
          shop_slug: 'mimi_shop',
          shop_name: 'Mimi Fashion',
          pin_hash: adminHash,
          app_role: 'shop_owner',
          allow_storefront: 1,
          allow_chat_room: 0,
          allow_stock_catalog: 0,
          db_limit_mb: 50,
          img_limit_mb: 100,
          excess_fee_lak: 50000,
          monthly_order_limit: 200,
          monthly_price_lak: 150000,
          created_at: '2026-06-01T00:00:00Z',
        },
      ],
      staff: [
        {
          id: 'staff-1',
          shop_slug: 'namfon',
          shop_name: 'ຮ້ານ ນໍ້າຝົນ',
          name: 'Noy',
          phone: '2077889900',
          pin_hash: staffHash,
          role: 'staff',
          status: 'active',
          permissions: JSON.stringify({ canAddOrder: true }),
          created_at: '2026-06-10T00:00:00Z',
        },
      ],
      invites: [
        {
          token: 'Ab3Cd9Ef12',
          note: 'VIP Shop Invite',
          allow_storefront: 1,
          allow_chat_room: 0,
          allow_stock_catalog: 1,
          db_limit_mb: 50,
          img_limit_mb: 100,
          excess_fee_lak: 50000,
          status: 'pending',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          created_at: '2026-12-23T00:00:00Z',
        },
        {
          token: 'UsedTok123',
          note: 'Already registered',
          status: 'used',
          used_shop_slug: 'mimi_shop',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          created_at: '2026-12-20T00:00:00Z',
        },
      ],
      profiles: [{ shop_id: 'mimi_shop', allow_storefront: 1, allow_stock_catalog: 0 }],
    });

    const env = {
      AUTH_JWT_SECRET: SECRET,
      ALLOWED_ORIGINS: 'https://*.lao-preoder.pages.dev',
      CORE_DB: mockCoreDb,
    };

    const call = (body: Record<string, unknown>, token?: string) =>
      worker.fetch(
        new Request('https://worker.example/auth-session', {
          method: 'POST',
          headers: {
            Origin: ORIGIN,
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(body),
        }),
        env
      );

    // 1. Primary admin login natively on Cloudflare D1
    const loginRes = await call({ action: 'login_admin', phone: '020 5579 6816', pin: '246810' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.headers.get('X-Auth-Backend'), 'cloudflare-d1');
    const loginData = (await loginRes.json()) as { ok: boolean; token: string; account: { shopSlug: string } };
    assert.equal(loginData.ok, true);
    assert.equal(loginData.account.shopSlug, 'namfon');
    assert.ok(loginData.token.split('.').length === 3);

    // 2. Verify session with minted JWT
    const verifyRes = await call({ action: 'verify_session' }, loginData.token);
    assert.equal(verifyRes.status, 200);
    const verifyData = (await verifyRes.json()) as { ok: boolean; account: { shopSlug: string; superAdminOriginPhone: string } };
    assert.equal(verifyData.ok, true);
    assert.equal(verifyData.account.shopSlug, 'namfon');
    assert.equal(verifyData.account.superAdminOriginPhone, '2055796816');

    // 3. Wrong PIN rejected (401)
    const badPinRes = await call({ action: 'login_admin', phone: '2055796816', pin: '999999' });
    assert.equal(badPinRes.status, 401);

    // 4. Staff login + verify_session
    const staffLoginRes = await call({ action: 'login_admin', phone: '2077889900', pin: '1357' });
    assert.equal(staffLoginRes.status, 200);
    const staffLoginData = (await staffLoginRes.json()) as { ok: boolean; token: string; account: { isStaff: boolean; staffName: string } };
    assert.equal(staffLoginData.account.isStaff, true);
    assert.equal(staffLoginData.account.staffName, 'Noy');

    // 5. Check 10-char Base62 pending invite & used invite
    const pendingInvRes = await call({ action: 'check_shop_invite', inviteToken: 'Ab3Cd9Ef12' });
    assert.equal(pendingInvRes.status, 200);
    const pendingInv = (await pendingInvRes.json()) as { ok: boolean; invite: { note: string; allowStorefront: boolean } };
    assert.equal(pendingInv.ok, true);
    assert.equal(pendingInv.invite.note, 'VIP Shop Invite');
    assert.equal(pendingInv.invite.allowStorefront, true);

    const usedInvRes = await call({ action: 'check_shop_invite', inviteToken: 'UsedTok123' });
    assert.equal(usedInvRes.status, 200);
    const usedInv = (await usedInvRes.json()) as { ok: boolean; state: string; shopSlug: string };
    assert.equal(usedInv.state, 'used_active');
    assert.equal(usedInv.shopSlug, 'mimi_shop');

    // 6. Storefront & Stock catalog allow checks
    const sfAllowRes = await call({ action: 'check_storefront_allowed', shopSlug: 'mimi_shop' });
    const sfAllow = (await sfAllowRes.json()) as { ok: boolean; allowed: boolean };
    assert.equal(sfAllow.allowed, true);

    const stockAllowRes = await call({ action: 'check_stock_catalog_allowed', shopSlug: 'mimi_shop' });
    const stockAllow = (await stockAllowRes.json()) as { ok: boolean; allowed: boolean };
    assert.equal(stockAllow.allowed, false);

    // 7. Primary admin impersonate_shop + get_shop_quota + return_primary
    const impRes = await call({ action: 'impersonate_shop', shopSlug: 'mimi_shop' }, loginData.token);
    assert.equal(impRes.status, 200);
    const impData = (await impRes.json()) as { ok: boolean; token: string; account: { shopSlug: string } };
    assert.equal(impData.account.shopSlug, 'mimi_shop');

    const quotaRes = await call({ action: 'get_shop_quota' }, impData.token);
    const quotaData = (await quotaRes.json()) as { ok: boolean; quota: { monthlyOrderLimit: number; isPrimary: boolean } };
    assert.equal(quotaData.quota.monthlyOrderLimit, 200);
    assert.equal(quotaData.quota.isPrimary, false);

    const retRes = await call({ action: 'return_primary' }, impData.token);
    assert.equal(retRes.status, 200);
    const retData = (await retRes.json()) as { ok: boolean; account: { shopSlug: string } };
    assert.equal(retData.account.shopSlug, 'namfon');

    // 8. List shops, list invites, and staff_list
    const shopsRes = await call({ action: 'list_shops' }, loginData.token);
    const shopsData = (await shopsRes.json()) as { ok: boolean; accounts: unknown[] };
    assert.equal(shopsData.accounts.length, 2);

    const invitesRes = await call({ action: 'list_shop_invites' }, loginData.token);
    const invitesData = (await invitesRes.json()) as { ok: boolean; invites: unknown[] };
    assert.equal(invitesData.invites.length, 2);

    const staffListRes = await call({ action: 'staff_list' }, loginData.token);
    const staffListData = (await staffListRes.json()) as { ok: boolean; staff: Array<{ name: string }> };
    assert.equal(staffListData.staff.length, 1);
    assert.equal(staffListData.staff[0].name, 'Noy');
  });
});
