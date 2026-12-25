// app/lib/sessionToken.ts
// Manages server-issued signed session JWTs for Supabase RLS & Worker auth.

export const ADMIN_JWT_KEY = 'admin_session_jwt_v1';
export const AGENT_JWT_KEY = 'agent_session_jwt_v1';

export interface SessionJwtClaims {
  sub?: string;
  role?: string;
  app_role?: 'primary_admin' | 'shop_owner' | 'staff' | 'agent';
  origin_role?: string;
  shop_id?: string;
  phone?: string;
  staff_id?: string;
  agent_id?: string;
  exp?: number;
  iat?: number;
}

function decodeBase64Url(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  if (typeof atob === 'function') {
    return atob(padded);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

export function parseJwtClaims(token: string | null | undefined): SessionJwtClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const json = decodeBase64Url(parts[1]);
    return JSON.parse(json) as SessionJwtClaims;
  } catch {
    return null;
  }
}

export function isJwtExpired(token: string | null | undefined, skewSec = 30): boolean {
  const claims = parseJwtClaims(token);
  if (!claims || typeof claims.exp !== 'number') return true;
  return claims.exp * 1000 <= Date.now() + skewSec * 1000;
}

export function setAdminSessionJwt(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) localStorage.setItem(ADMIN_JWT_KEY, token);
    else localStorage.removeItem(ADMIN_JWT_KEY);
  } catch {}
}

export function getAdminSessionJwt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const tok = localStorage.getItem(ADMIN_JWT_KEY);
    if (!tok) return null;
    if (isJwtExpired(tok, 0)) {
      localStorage.removeItem(ADMIN_JWT_KEY);
      return null;
    }
    return tok;
  } catch {
    return null;
  }
}

export function setAgentSessionJwt(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) localStorage.setItem(AGENT_JWT_KEY, token);
    else localStorage.removeItem(AGENT_JWT_KEY);
  } catch {}
}

export function getAgentSessionJwt(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const tok = localStorage.getItem(AGENT_JWT_KEY);
    if (!tok) return null;
    if (isJwtExpired(tok, 0)) {
      localStorage.removeItem(AGENT_JWT_KEY);
      return null;
    }
    return tok;
  } catch {
    return null;
  }
}

/**
 * Returns the active signed session JWT for the current browser route.
 * Public customer routes (/storefront, /shipping, /order-items) intentionally
 * do not attach an admin/agent JWT so they stay strictly scoped to anon/token RPCs.
 */
export function getActiveSessionJwt(): string | null {
  if (typeof window === 'undefined') return null;
  const pathname = window.location?.pathname || '/';
  const hostname = (window.location?.hostname || '').toLowerCase();
  if (hostname === 'contact-la.pages.dev' || hostname.endsWith('.contact-la.pages.dev')) {
    return null;
  }
  if (pathname.startsWith('/agent')) {
    return getAgentSessionJwt();
  }
  if (
    pathname.startsWith('/storefront') ||
    pathname.startsWith('/shipping') ||
    pathname.startsWith('/order-items') ||
    pathname.startsWith('/s/') ||
    pathname.startsWith('/i/') ||
    pathname.startsWith('/stock') ||
    pathname.startsWith('/contact') ||
    pathname.startsWith('/c/')
  ) {
    return null;
  }
  return getAdminSessionJwt();
}
