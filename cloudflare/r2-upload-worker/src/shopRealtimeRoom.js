// Cloudflare Durable Object: ShopRealtimeRoom (Phase 5)
// - 1 isolated room per shop_id (`env.SHOP_REALTIME.idFromName(shopId)`)
// - Uses WebSocket Hibernation API (`ctx.acceptWebSocket` + `setWebSocketAutoResponse`)
//   so idle connected devices consume ZERO billable CPU duration!
// - Compatible with SQLite-backed Durable Objects (`new_sqlite_classes` on Free & Paid plans).

export class ShopRealtimeRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    // Answer client "ping" frames with "pong" at the edge WITHOUT waking the DO from hibernation!
    if (
      typeof this.ctx?.setWebSocketAutoResponse === 'function' &&
      typeof WebSocketRequestResponsePair !== 'undefined'
    ) {
      try {
        this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
      } catch {
        // Ignore in non-CF test environments
      }
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    // 1. WebSocket Upgrade (already JWT-verified & shop-scoped by main Worker)
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const shopId = (request.headers.get('X-Room-Shop-Id') || 'namfon').trim().toLowerCase();
      const role = (request.headers.get('X-Room-Role') || 'shop_owner').trim();

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server, [shopId, role]);
      if (typeof server.serializeAttachment === 'function') {
        server.serializeAttachment({
          shopId,
          role,
          connectedAt: Date.now(),
        });
      }

      // Send immediate connected handshake frame
      try {
        server.send(
          JSON.stringify({
            type: 'connected',
            shop_id: shopId,
            connectedClients: this.ctx.getWebSockets().length,
            ts: Date.now(),
          })
        );
      } catch {}

      const resHeaders = {};
      const selectedProto = (request.headers.get('X-Room-Selected-Protocol') || '').trim();
      if (selectedProto) {
        resHeaders['Sec-WebSocket-Protocol'] = selectedProto;
      }

      return new Response(null, { status: 101, webSocket: client, headers: resHeaders });
    }

    // 2. Internal Publish Broadcast (called by Worker after D1 write or POST /realtime/publish)
    if (request.method === 'POST' && url.pathname === '/broadcast') {
      let eventPayload;
      try {
        eventPayload = await request.json();
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const sockets = this.ctx.getWebSockets();
      const message = JSON.stringify({
        type: 'db_change',
        ...eventPayload,
        ts: eventPayload?.ts || Date.now(),
      });

      let delivered = 0;
      let pruned = 0;
      for (const ws of sockets) {
        try {
          ws.send(message);
          delivered += 1;
        } catch {
          pruned += 1;
          try {
            ws.close(1011, 'Stale socket pruned');
          } catch {}
        }
      }

      return new Response(
        JSON.stringify({
          ok: true,
          delivered,
          pruned,
          connectedClients: Math.max(0, sockets.length - pruned),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 3. Lightweight Room Status
    if (request.method === 'GET' && url.pathname === '/status') {
      const sockets = this.ctx.getWebSockets();
      return new Response(
        JSON.stringify({
          ok: true,
          connectedClients: sockets.length,
          hibernatable: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ ok: false, error: 'Room route not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  async webSocketMessage(ws, message) {
    // Handle JSON ping or client heartbeat cleanly (plain "ping" is handled without waking via auto-response)
    if (typeof message === 'string') {
      if (message === 'ping') {
        try {
          ws.send('pong');
        } catch {}
        return;
      }
      try {
        const parsed = JSON.parse(message);
        if (parsed?.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore unknown client messages (clients cannot broadcast arbitrary events directly over WS)
      }
    }
  }

  async webSocketClose(ws, code, reason) {
    try {
      ws.close(code || 1000, reason || 'Closed');
    } catch {}
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'Socket error');
    } catch {}
  }
}

/**
 * Helper to publish a scoped realtime event to a shop's Durable Object room.
 * Safe no-op if `env.SHOP_REALTIME` is not bound (e.g. unit tests without DO mock).
 */
export async function publishShopRealtimeEvent(env, shopId, event) {
  if (!env?.SHOP_REALTIME || !shopId) return { ok: false, delivered: 0 };
  const cleanShop = String(shopId).trim().toLowerCase() || 'namfon';
  try {
    const id = env.SHOP_REALTIME.idFromName(cleanShop);
    const stub = env.SHOP_REALTIME.get(id);
    const res = await stub.fetch('https://shop-room.internal/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shop_id: cleanShop,
        ...event,
        ts: Date.now(),
      }),
    });
    const data = await res.json().catch(() => null);
    return data || { ok: res.ok, delivered: 0 };
  } catch (err) {
    console.error(
      JSON.stringify({ event: 'shop_realtime_publish_warn', shop: cleanShop, msg: String(err?.message || err) })
    );
    return { ok: false, delivered: 0 };
  }
}
