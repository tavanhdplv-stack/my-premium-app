import { createClient, REALTIME_SUBSCRIBE_STATES } from '@supabase/supabase-js';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';
import { handleCoreFetchWithCloudflareD1 } from '@/app/lib/notesD1Fetch';
import { syncCloudflareRealtimeAuth, subscribeCloudflareRealtime } from '@/app/lib/cloudflareRealtime';
import { getCloudflareMigrationFlags } from '@/app/lib/cloudflareBackendFlags';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Dual-mode fetch wrapper:
 * - When a signed server-issued session JWT exists, attaches `Authorization: Bearer <jwt>`
 *   so RLS policies enforce shop_id.
 * - Phases 3-7: Routes enabled tables (`notes`, `stocks`, `storefront_*`, `wallets`, `transactions`,
 *   `lao_transport_branches`, `orders`) and public RPCs to Cloudflare Worker + D1 (`preorder-core`)
 *   with Real-Time Dual-Write mirroring and automatic fallback to Supabase.
 */
export const jwtAwareFetch: typeof fetch = (input, init) => {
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

const CF_DO_REALTIME_TABLES = new Set([
  'orders',
  'notes',
  'stocks',
  'storefront_products',
  'storefront_settings',
  'public_shop_profiles',
  'storefront_orders',
  'wallets',
  'transactions',
  'lao_transport_branches',
]);

// Phase 7: Route authenticated D1-mirrored table subscriptions purely through Cloudflare Durable Objects
// WebSocket (`ShopRealtimeRoom`) so admin devices do NOT open duplicate Supabase Realtime WebSockets!
// Non-D1 tables (e.g. chat messages) or public unauthenticated pages still fall back cleanly to Supabase Realtime.
if (typeof window !== 'undefined' && getCloudflareMigrationFlags().realtime) {
  const origChannel = supabase.channel.bind(supabase);
  const origRemoveChannel = supabase.removeChannel.bind(supabase);
  const channelUnsubs = new WeakMap<object, Array<() => void>>();

  (supabase as unknown as { channel: typeof supabase.channel }).channel = ((name: string, opts?: unknown) => {
    const ch = origChannel(name, opts as never);
    const unsubs: Array<() => void> = [];
    channelUnsubs.set(ch, unsubs);

    const origOn = ch.on.bind(ch);
    const origSubscribe = ch.subscribe.bind(ch);
    const lastFiredByTable = new Map<string, number>();
    let registeredPostgresListeners = 0;
    let nonCfListeners = 0;

    (ch as unknown as { on: typeof ch.on }).on = ((type: unknown, filter: unknown, callback: unknown) => {
      if (type === 'postgres_changes' && typeof callback === 'function' && filter && typeof filter === 'object') {
        registeredPostgresListeners += 1;
        const tbl = String((filter as { table?: string }).table || '').trim();
        const isCfCovered = Boolean(tbl && CF_DO_REALTIME_TABLES.has(tbl) && getActiveSessionJwt());
        if (!isCfCovered) {
          nonCfListeners += 1;
        }
        const wrappedCb = (payload: unknown) => {
          if (tbl) lastFiredByTable.set(tbl, Date.now());
          (callback as (p: unknown) => void)(payload);
        };
        if (tbl && CF_DO_REALTIME_TABLES.has(tbl)) {
          const unsub = subscribeCloudflareRealtime([tbl], (cfEv) => {
            if (cfEv.type !== 'db_change' || cfEv.table !== tbl) return;
            const prevTs = lastFiredByTable.get(tbl) || 0;
            if (Date.now() - prevTs < 300) return; // Dedupe dual Realtime event
            lastFiredByTable.set(tbl, Date.now());
            try {
              (callback as (p: unknown) => void)({
                schema: 'public',
                table: tbl,
                eventType: cfEv.eventType || 'UPDATE',
                new: cfEv.recordId ? { id: cfEv.recordId, shop_id: cfEv.shop_id } : {},
                old: cfEv.recordId ? { id: cfEv.recordId } : {},
                commit_timestamp: new Date(cfEv.ts || Date.now()).toISOString(),
                source: 'cloudflare-durable-object',
              });
            } catch {}
          });
          unsubs.push(unsub);
        }
        if (isCfCovered) {
          return ch;
        }
        return origOn(type as never, filter as never, wrappedCb as never);
      }
      nonCfListeners += 1;
      return origOn(type as never, filter as never, callback as never);
    }) as typeof ch.on;

    (ch as unknown as { subscribe: typeof ch.subscribe }).subscribe = ((...args: Parameters<typeof origSubscribe>) => {
      if (registeredPostgresListeners > 0 && nonCfListeners === 0 && getActiveSessionJwt()) {
        const cb = args[0];
        if (typeof cb === 'function') {
          try {
            cb(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
          } catch {}
        }
        return ch;
      }
      return origSubscribe(...args);
    }) as typeof ch.subscribe;

    const origUnsub = ch.unsubscribe.bind(ch);
    ch.unsubscribe = (...args: Parameters<typeof origUnsub>) => {
      for (const u of unsubs.splice(0)) {
        try { u(); } catch {}
      }
      if (registeredPostgresListeners > 0 && nonCfListeners === 0) {
        return Promise.resolve('ok');
      }
      return origUnsub(...args);
    };
    return ch;
  }) as typeof supabase.channel;

  (supabase as unknown as { removeChannel: typeof supabase.removeChannel }).removeChannel = ((ch: Parameters<typeof origRemoveChannel>[0]) => {
    const unsubs = channelUnsubs.get(ch as unknown as object);
    if (unsubs) {
      for (const u of unsubs.splice(0)) {
        try { u(); } catch {}
      }
    }
    return origRemoveChannel(ch);
  }) as typeof supabase.removeChannel;
}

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
