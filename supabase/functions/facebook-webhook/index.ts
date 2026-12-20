// Supabase Edge Function: facebook-webhook
// Follows Deno runtime standard for Supabase Edge Functions

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const VERIFY_TOKEN = Deno.env.get("FB_VERIFY_TOKEN") || "";
const FB_APP_SECRET = Deno.env.get("FB_APP_SECRET") || "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const MAX_WEBHOOK_BYTES = 262_144;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifySignature(rawBody: string, signatureHeader: string | null): Promise<boolean> {
  if (!FB_APP_SECRET) return false;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expectedHex = signatureHeader.slice(7).toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(FB_APP_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const actualHex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return timingSafeEqualStr(actualHex, expectedHex);
}

function formatIncomingMessage(message: Record<string, any>): { bodyText: string; previewText: string } | null {
  const rawText = typeof message.text === "string" ? message.text.trim() : "";
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];

  const mediaParts: string[] = [];
  let previewMedia = "";

  for (const att of attachments) {
    const type = att?.type;
    const payloadUrl = att?.payload?.url;
    if ((type === "image" || type === "sticker") && payloadUrl) {
      mediaParts.push(`[ຮູບພາບ] ${payloadUrl}`);
      if (!previewMedia) previewMedia = "📷 [ຮູບພາບ]";
    } else if (type === "video" && payloadUrl) {
      mediaParts.push(`[ວິດີໂອ] ${payloadUrl}`);
      if (!previewMedia) previewMedia = "🎥 [ວິດີໂອ]";
    } else if (type === "audio" && payloadUrl) {
      mediaParts.push(`[ໄຟລ໌] ${payloadUrl}`);
      if (!previewMedia) previewMedia = "🎤 [ຂໍ້ຄວາມສຽງ]";
    } else if (payloadUrl) {
      mediaParts.push(`[ໄຟລ໌] ${payloadUrl}`);
      if (!previewMedia) previewMedia = "📎 [ໄຟລ໌]";
    }
  }

  if (!rawText && mediaParts.length === 0) return null;

  const bodyText = [rawText, ...mediaParts].filter(Boolean).join("\n");
  const previewText = rawText || previewMedia || "ຂໍ້ຄວາມໃໝ່";
  return { bodyText, previewText };
}

serve(async (req: Request) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");

    if (VERIFY_TOKEN && mode === "subscribe" && token && timingSafeEqualStr(token, VERIFY_TOKEN)) {
      console.log(JSON.stringify({ event: "webhook_verified" }));
      return new Response(challenge, { status: 200 });
    }
    return new Response("Forbidden", { status: 403 });
  }

  if (req.method === "POST") {
    try {
      const contentLen = Number(req.headers.get("content-length") || "0");
      if (contentLen > MAX_WEBHOOK_BYTES) {
        return new Response("Payload Too Large", { status: 413 });
      }
      const rawBody = await req.text();
      if (rawBody.length > MAX_WEBHOOK_BYTES) {
        return new Response("Payload Too Large", { status: 413 });
      }

      const isValidSig = await verifySignature(rawBody, req.headers.get("x-hub-signature-256"));
      if (!isValidSig) {
        return new Response("Invalid Signature", { status: 401 });
      }
      const body = JSON.parse(rawBody);

      if (body.object === "page") {
        for (const entry of body.entry || []) {
          const pageId = entry.id ? String(entry.id) : "";

          // Resolve shop_id owning this Facebook Page ID
          let resolvedShopId = "namfon";
          if (pageId) {
            const { data: secretMatch } = await supabase
              .from("shop_secrets")
              .select("shop_id")
              .eq("fb_page_id", pageId)
              .maybeSingle();
            if (secretMatch?.shop_id) {
              resolvedShopId = String(secretMatch.shop_id).toLowerCase();
            }
          }

          for (const messagingEvent of entry.messaging || []) {
            const senderId = messagingEvent.sender?.id ? String(messagingEvent.sender.id) : "";
            const message = messagingEvent.message;

            if (!senderId || !message || message.is_echo || (pageId && senderId === pageId)) {
              continue;
            }

            const formatted = formatIncomingMessage(message);
            if (!formatted) continue;

            const mid = message.mid ? String(message.mid) : null;
            const eventIso = messagingEvent.timestamp
              ? new Date(Number(messagingEvent.timestamp)).toISOString()
              : new Date().toISOString();

            const { error: rpcErr } = await supabase.rpc("upsert_fb_webhook_message", {
              p_shop_id: resolvedShopId,
              p_sender_id: senderId,
              p_mid: mid,
              p_body_text: formatted.bodyText,
              p_preview_text: formatted.previewText,
              p_event_iso: eventIso,
            });

            if (rpcErr) {
              console.error(JSON.stringify({ event: "webhook_upsert_failed", shopId: resolvedShopId, err: rpcErr.message }));
            } else {
              console.log(JSON.stringify({ event: "webhook_msg_saved", shopId: resolvedShopId, senderSuffix: senderId.slice(-4) }));
            }
          }
        }

        return new Response("EVENT_RECEIVED", { status: 200 });
      }

      return new Response("Not a page event", { status: 404 });
    } catch (err) {
      console.error(JSON.stringify({ event: "webhook_error", err: String(err) }));
      return new Response("Internal Server Error", { status: 500 });
    }
  }

  return new Response("Method Not Allowed", { status: 405 });
});
