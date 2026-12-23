/**
 * Incremental Cloudflare Migration Feature Flags (Strangler Fig Pattern)
 *
 * Every module defaults to `false` (Supabase active) so Phase 1 has ZERO impact
 * on production traffic. As each phase (Phases 2-7) is verified, its flag can
 * be enabled independently via build env (`NEXT_PUBLIC_CF_USE_*=1`) or rolled
 * back immediately without code changes.
 */

export interface CloudflareMigrationFlags {
  /** Phase 2: Auth session, login, PIN verify, invite links via Cloudflare Worker + D1 */
  auth: boolean;
  /** Phase 3: Notes, shop settings, quick replies, staff config via Cloudflare D1 */
  notes: boolean;
  /** Phase 4: Stock & Storefront catalog/orders via Cloudflare D1 */
  storefront: boolean;
  /** Phase 5: Realtime updates via Cloudflare Durable Objects WebSockets */
  realtime: boolean;
  /** Phase 6: Dual-write orders to both Supabase & Cloudflare D1 for verification */
  ordersDualWrite: boolean;
  /** Phase 6-7: Read/write live orders directly from Cloudflare D1 */
  ordersPrimary: boolean;
}

function isEnabled(val: string | undefined): boolean {
  const clean = String(val || '').trim().toLowerCase();
  return clean === '1' || clean === 'true' || clean === 'yes';
}

export function getCloudflareMigrationFlags(
  env?: Record<string, string | undefined>
): CloudflareMigrationFlags {
  if (env) {
    return {
      auth: isEnabled(env.NEXT_PUBLIC_CF_USE_AUTH),
      notes: isEnabled(env.NEXT_PUBLIC_CF_USE_NOTES),
      storefront: isEnabled(env.NEXT_PUBLIC_CF_USE_STOREFRONT),
      realtime: isEnabled(env.NEXT_PUBLIC_CF_USE_REALTIME),
      ordersDualWrite: isEnabled(env.NEXT_PUBLIC_CF_ORDERS_DUAL_WRITE),
      ordersPrimary: isEnabled(env.NEXT_PUBLIC_CF_USE_ORDERS),
    };
  }
  // Literal process.env.NEXT_PUBLIC_* accesses so Next.js webpack statically inlines them into client bundles
  return {
    auth: isEnabled(process.env.NEXT_PUBLIC_CF_USE_AUTH),
    notes: isEnabled(process.env.NEXT_PUBLIC_CF_USE_NOTES),
    storefront: isEnabled(process.env.NEXT_PUBLIC_CF_USE_STOREFRONT),
    realtime: isEnabled(process.env.NEXT_PUBLIC_CF_USE_REALTIME),
    ordersDualWrite: isEnabled(process.env.NEXT_PUBLIC_CF_ORDERS_DUAL_WRITE),
    ordersPrimary: isEnabled(process.env.NEXT_PUBLIC_CF_USE_ORDERS),
  };
}

export function getCloudflareWorkerBaseUrl(
  env?: Record<string, string | undefined>
): string {
  const raw = String(env ? env.NEXT_PUBLIC_R2_UPLOAD_URL || '' : process.env.NEXT_PUBLIC_R2_UPLOAD_URL || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return raw.replace(/\/upload\/?$/i, '').replace(/\/+$/, '');
  }
}

export function getCloudflareAuthSessionUrl(
  env?: Record<string, string | undefined>
): string {
  const base = getCloudflareWorkerBaseUrl(env);
  return base ? `${base}/auth-session` : '';
}

export function getCloudflareCoreNotesUrl(
  env?: Record<string, string | undefined>
): string {
  const base = getCloudflareWorkerBaseUrl(env);
  return base ? `${base}/core/rest/notes` : '';
}

export function getCloudflareCoreBaseUrl(
  env?: Record<string, string | undefined>
): string {
  const base = getCloudflareWorkerBaseUrl(env);
  return base ? `${base}/core` : '';
}

export function getCloudflareRealtimeWsUrl(
  env?: Record<string, string | undefined>
): string {
  const base = getCloudflareWorkerBaseUrl(env);
  if (!base) return '';
  return `${base.replace(/^http/i, 'ws')}/realtime/ws`;
}

export const CLOUDFLARE_MIGRATION_PHASES = [
  { id: 1, key: 'schema_mirror', label: 'D1 Core Schema + Mirror Sync', status: 'completed' },
  { id: 2, key: 'auth', label: 'Auth Session & Invite Links', status: 'completed' },
  { id: 3, key: 'notes', label: 'Notes, Settings & Staff Config', status: 'completed' },
  { id: 4, key: 'storefront', label: 'Stock & Storefront Catalog', status: 'completed' },
  { id: 5, key: 'realtime', label: 'Durable Objects WebSocket Realtime', status: 'completed' },
  { id: 6, key: 'orders_dual_write', label: 'Live Orders Dual-Write & Canary Cutover', status: 'completed' },
  { id: 7, key: 'cutover_complete', label: '100% Cloudflare Cutover & Cleanup', status: 'completed' },
] as const;
