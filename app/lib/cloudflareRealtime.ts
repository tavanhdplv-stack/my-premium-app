'use client';

// Phase 5: Cloudflare Durable Objects Hibernatable WebSocket Realtime Client
// - Connects per authenticated shop (`ShopRealtimeRoom`) when `NEXT_PUBLIC_CF_USE_REALTIME=1`.
// - Runs cleanly alongside Supabase Realtime during Phases 5-6 (zero disruption).
// - Uses plain "ping" heartbeat answered at the Cloudflare Edge without waking the Durable Object!

import { getCloudflareMigrationFlags, getCloudflareRealtimeWsUrl } from '@/app/lib/cloudflareBackendFlags';
import { getActiveSessionJwt } from '@/app/lib/sessionToken';

export interface CloudflareRealtimeEvent {
  type: 'db_change' | 'connected' | 'pong';
  shop_id?: string;
  table?: string;
  eventType?: 'INSERT' | 'UPDATE' | 'DELETE' | 'UPSERT';
  recordId?: string;
  count?: number;
  changes?: number;
  connectedClients?: number;
  ts?: number;
}

type RealtimeListener = (event: CloudflareRealtimeEvent) => void;

const USE_CF_REALTIME = getCloudflareMigrationFlags().realtime;
const CF_WS_URL = getCloudflareRealtimeWsUrl();
const HEARTBEAT_MS = 25_000;
const MAX_RECONNECT_MS = 15_000;

let activeSocket: WebSocket | null = null;
let activeToken: string | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempt = 0;
let manualClosed = false;

const listeners = new Map<symbol, { tables: Set<string> | null; fn: RealtimeListener }>();

function clearTimers() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

export function disconnectCloudflareRealtime(): void {
  manualClosed = true;
  clearTimers();
  activeToken = null;
  if (activeSocket) {
    try {
      activeSocket.close(1000, 'Session closed');
    } catch {}
    activeSocket = null;
  }
}

function scheduleReconnect() {
  if (manualClosed || !activeToken || typeof window === 'undefined') return;
  if (reconnectTimer) return;
  const delay = Math.min(MAX_RECONNECT_MS, 1000 * Math.pow(2, Math.min(4, reconnectAttempt)));
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (activeToken && !manualClosed) {
      openSocket(activeToken);
    }
  }, delay);
}

function openSocket(token: string) {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;
  if (!CF_WS_URL || !token) return;

  clearTimers();
  if (activeSocket) {
    try {
      activeSocket.close(1000, 'Reconnecting');
    } catch {}
    activeSocket = null;
  }

  try {
    // Pass JWT via RFC 6455 Sec-WebSocket-Protocol subprotocol so token never appears in URL/proxy logs
    const ws = new WebSocket(CF_WS_URL, ['preorder-rt', `bearer.${token}`]);
    activeSocket = ws;

    ws.onopen = () => {
      reconnectAttempt = 0;
      clearTimers();
      heartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send('ping');
          } catch {}
        }
      }, HEARTBEAT_MS);
    };

    ws.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      if (typeof ev.data !== 'string') return;
      try {
        const parsed = JSON.parse(ev.data) as CloudflareRealtimeEvent;
        if (!parsed || typeof parsed !== 'object') return;
        for (const sub of listeners.values()) {
          if (!sub.tables || (parsed.table && sub.tables.has(parsed.table))) {
            try {
              sub.fn(parsed);
            } catch {}
          }
        }
        if (parsed.type === 'db_change' && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cf_realtime_event', { detail: parsed }));
        }
      } catch {}
    };

    ws.onclose = () => {
      if (activeSocket === ws) {
        activeSocket = null;
        clearTimers();
        scheduleReconnect();
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  } catch {
    scheduleReconnect();
  }
}

/**
 * Synchronizes the Cloudflare Durable Object WebSocket connection with the active signed JWT.
 * Safe no-op when `NEXT_PUBLIC_CF_USE_REALTIME` is off or on public unauthenticated pages.
 */
export function syncCloudflareRealtimeAuth(tokenOverride?: string | null): void {
  if (!USE_CF_REALTIME || !CF_WS_URL || typeof window === 'undefined') return;
  const token = tokenOverride !== undefined ? tokenOverride : getActiveSessionJwt();
  if (!token) {
    disconnectCloudflareRealtime();
    return;
  }
  if (token === activeToken && activeSocket && activeSocket.readyState <= WebSocket.OPEN) {
    return;
  }
  manualClosed = false;
  activeToken = token;
  reconnectAttempt = 0;
  openSocket(token);
}

/**
 * Subscribe to Cloudflare Durable Object realtime db_change events for specific tables (or all tables).
 * Returns an unsubscribe function.
 */
export function subscribeCloudflareRealtime(
  tables: string[] | null,
  handler: RealtimeListener
): () => void {
  const id = Symbol('cf_rt_sub');
  listeners.set(id, {
    tables: tables && tables.length > 0 ? new Set(tables) : null,
    fn: handler,
  });
  if (USE_CF_REALTIME && !activeSocket) {
    syncCloudflareRealtimeAuth();
  }
  return () => {
    listeners.delete(id);
  };
}
