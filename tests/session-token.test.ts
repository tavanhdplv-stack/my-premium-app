import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_JWT_KEY,
  AGENT_JWT_KEY,
  parseJwtClaims,
  isJwtExpired,
  setAdminSessionJwt,
  getAdminSessionJwt,
  setAgentSessionJwt,
  getActiveSessionJwt,
} from '../app/lib/sessionToken.ts';

function makeUnsignedJwt(payload: Record<string, unknown>): string {
  const b64url = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj), 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.sig`;
}

function installMockBrowser(pathname: string) {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  (globalThis as any).localStorage = mockLocalStorage;
  (globalThis as any).window = {
    location: { pathname },
    localStorage: mockLocalStorage,
  };
  return store;
}

describe('sessionToken JWT parsing, expiry, and route scoping', () => {
  it('parses valid JWT claims and rejects malformed tokens', () => {
    const token = makeUnsignedJwt({
      sub: '2055796816',
      app_role: 'primary_admin',
      shop_id: 'namfon',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const claims = parseJwtClaims(token);
    assert.equal(claims?.shop_id, 'namfon');
    assert.equal(claims?.app_role, 'primary_admin');
    assert.equal(isJwtExpired(token), false);

    assert.equal(parseJwtClaims('not-a-jwt'), null);
    assert.equal(isJwtExpired('not-a-jwt'), true);
  });

  it('evicts expired JWT automatically from localStorage', () => {
    const store = installMockBrowser('/');
    const expired = makeUnsignedJwt({
      shop_id: 'namfon',
      exp: Math.floor(Date.now() / 1000) - 10,
    });
    setAdminSessionJwt(expired);
    assert.equal(store.get(ADMIN_JWT_KEY), expired);

    assert.equal(getAdminSessionJwt(), null);
    assert.equal(store.has(ADMIN_JWT_KEY), false);
  });

  it('scopes active JWT strictly by browser route (public customer routes always return null)', () => {
    const adminJwt = makeUnsignedJwt({
      shop_id: 'namfon',
      app_role: 'primary_admin',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const agentJwt = makeUnsignedJwt({
      shop_id: 'namfon',
      app_role: 'agent',
      exp: Math.floor(Date.now() / 1000) + 3600,
    });

    const store = installMockBrowser('/');
    setAdminSessionJwt(adminJwt);
    setAgentSessionJwt(agentJwt);
    assert.equal(store.get(ADMIN_JWT_KEY), adminJwt);
    assert.equal(store.get(AGENT_JWT_KEY), agentJwt);

    // Admin routes use admin JWT
    (globalThis as any).window.location.pathname = '/';
    assert.equal(getActiveSessionJwt(), adminJwt);

    // Agent portal uses agent JWT
    (globalThis as any).window.location.pathname = '/agent';
    assert.equal(getActiveSessionJwt(), agentJwt);

    // Public customer routes MUST NOT attach admin or agent JWT
    for (const pubPath of ['/storefront', '/shipping', '/order-items', '/stock']) {
      (globalThis as any).window.location.pathname = pubPath;
      assert.equal(getActiveSessionJwt(), null);
    }

    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  });
});
