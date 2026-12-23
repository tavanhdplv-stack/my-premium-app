import { createClient } from '@supabase/supabase-js';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';
import { handleNotesFetchWithCloudflareD1 } from '@/app/lib/notesD1Fetch';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Dual-mode fetch wrapper:
 * - When a signed server-issued session JWT exists (post auth-session deploy),
 *   attaches `Authorization: Bearer <jwt>` to PostgREST/Storage requests so RLS policies enforce shop_id.
 * - Phase 3: When `NEXT_PUBLIC_CF_USE_NOTES=1` and a JWT exists, transparently routes `/rest/v1/notes`
 *   reads to Cloudflare Worker + D1 (`preorder-core`) and mirrors writes in real time.
 * - When no JWT exists (pre-cutover or public customer routes), preserves the default anon Authorization header.
 */
const jwtAwareFetch: typeof fetch = (input, init) => {
  const jwt = getActiveSessionJwt();
  if (!jwt) {
    return fetch(input, init);
  }
  const headers = new Headers(
    init?.headers || (input instanceof Request ? input.headers : undefined)
  );
  headers.set('Authorization', `Bearer ${jwt}`);
  return handleNotesFetchWithCloudflareD1(input, init, jwt, headers);
};

export const supabase = createClient(supabaseUrl, supabaseKey, {
  global: {
    fetch: jwtAwareFetch,
  },
});

/** Synchronizes Supabase Realtime socket auth with the active signed session JWT (no-op when absent). */
export function syncSupabaseRealtimeAuth(tokenOverride?: string | null): void {
  try {
    const token = tokenOverride !== undefined ? tokenOverride : getActiveSessionJwt();
    if (token) {
      supabase.realtime.setAuth(token);
    } else if (supabaseKey) {
      supabase.realtime.setAuth(supabaseKey);
    }
  } catch {}
}
