import { createClient } from '@supabase/supabase-js';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';
import { handleCoreFetchWithCloudflareD1 } from '@/app/lib/notesD1Fetch';
import { syncCloudflareRealtimeAuth } from '@/app/lib/cloudflareRealtime';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Dual-mode fetch wrapper:
 * - When a signed server-issued session JWT exists, attaches `Authorization: Bearer <jwt>`
 *   so RLS policies enforce shop_id.
 * - Phases 3-4: Routes enabled tables (`notes`, `stocks`, `storefront_products`, `storefront_settings`,
 *   `public_shop_profiles`) and public catalog/profile RPCs to Cloudflare Worker + D1 (`preorder-core`)
 *   with Real-Time Dual-Write mirroring and automatic fallback to Supabase.
 */
const jwtAwareFetch: typeof fetch = (input, init) => {
  const jwt = getActiveSessionJwt();
  if (!jwt) {
    return handleCoreFetchWithCloudflareD1(input, init, null, undefined);
  }
  const headers = new Headers(
    init?.headers || (input instanceof Request ? input.headers : undefined)
  );
  headers.set('Authorization', `Bearer ${jwt}`);
  return handleCoreFetchWithCloudflareD1(input, init, jwt, headers);
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  global: {
    fetch: jwtAwareFetch,
  },
});

/** Synchronizes Supabase Realtime + Cloudflare Durable Objects WebSocket auth with the active signed JWT. */
export function syncSupabaseRealtimeAuth(tokenOverride?: string | null): void {
  try {
    const token = tokenOverride !== undefined ? tokenOverride : getActiveSessionJwt();
    if (token) {
      supabase.realtime.setAuth(token);
    } else if (supabaseKey) {
      supabase.realtime.setAuth(supabaseKey);
    }
    syncCloudflareRealtimeAuth(token);
  } catch {}
}
