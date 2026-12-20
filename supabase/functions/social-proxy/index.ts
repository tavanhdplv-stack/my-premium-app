// Supabase Edge Function: social-proxy
// Secures Meta Facebook Page Access Tokens & TikTok OAuth code exchange server-side.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const JWT_SECRET = Deno.env.get("AUTH_JWT_SECRET") || Deno.env.get("SUPABASE_JWT_SECRET") || "";
const TIKTOK_CLIENT_KEY = Deno.env.get("TIKTOK_CLIENT_KEY") || "";
const TIKTOK_CLIENT_SECRET = Deno.env.get("TIKTOK_CLIENT_SECRET") || "";
const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ||
  "https://myshop-preorder.web.app,https://myshop-preorder.firebaseapp.com,https://namfon-shop.web.app,https://namfon-shop.firebaseapp.com,http://localhost:3000,http://127.0.0.1:3000"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function corsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  const allowed = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] || "*";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, req: Request) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...corsHeaders(req) },
  });
}

function b64UrlDecode(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyJwt(req: Request): Promise<Record<string, any> | null> {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(JWT_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, b64UrlDecode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!valid) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64UrlDecode(parts[1])));
    if (!claims || typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) return null;
    if (!["primary_admin", "shop_owner", "staff"].includes(claims.app_role)) return null;
    return claims;
  } catch {
    return null;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405, req);

  const claims = await verifyJwt(req);
  if (!claims || !claims.shop_id) return json({ ok: false, error: "Unauthorized" }, 401, req);
  const shopId = String(claims.shop_id).toLowerCase();

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    // Return masked connection metadata only (NEVER return raw access tokens to browser!)
    if (action === "get_status") {
      const { data } = await supabase.from("shop_secrets").select("fb_page_id, fb_page_name, fb_page_access_token, tiktok_open_id, updated_at").eq("shop_id", shopId).maybeSingle();
      return json({
        ok: true,
        fbConnected: Boolean(data?.fb_page_access_token),
        fbPageId: data?.fb_page_id || "",
        fbPageName: data?.fb_page_name || "",
        tiktokConnected: Boolean(data?.tiktok_open_id),
      }, 200, req);
    }

    // Verify & save Facebook Page Access Token server-side in shop_secrets
    if (action === "save_fb_token") {
      if (!["primary_admin", "shop_owner"].includes(claims.app_role)) {
        return json({ ok: false, error: "Only shop owner can configure Meta tokens" }, 403, req);
      }
      const rawToken = String(body?.token || "").trim();
      const manualPageId = String(body?.pageId || "").trim();
      if (!rawToken) return json({ ok: false, error: "Missing token" }, 400, req);

      const meRes = await fetch("https://graph.facebook.com/v21.0/me?fields=id,name", {
        headers: { Authorization: `Bearer ${rawToken}` },
      });
      const meData = await meRes.json();
      if (!meRes.ok || meData?.error) {
        return json({ ok: false, error: meData?.error?.message || "Invalid Facebook token" }, 400, req);
      }

      let resolvedToken = rawToken;
      let resolvedPageId = manualPageId || String(meData.id || "");
      let resolvedPageName = String(meData.name || "");

      const accountsRes = await fetch("https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token", {
        headers: { Authorization: `Bearer ${rawToken}` },
      });
      if (accountsRes.ok) {
        const accJson = await accountsRes.json();
        const pages = Array.isArray(accJson?.data) ? accJson.data : [];
        if (pages.length > 1 && !manualPageId) {
          return json({
            ok: true,
            needsPageSelection: true,
            pages: pages.map((p: any) => ({ id: String(p.id), name: String(p.name || "") })),
          }, 200, req);
        }
        if (pages.length > 0) {
          const picked = (manualPageId && pages.find((p: any) => p.id === manualPageId)) || pages[0];
          if (picked?.access_token) {
            resolvedToken = picked.access_token;
            resolvedPageId = String(picked.id || resolvedPageId);
            resolvedPageName = String(picked.name || resolvedPageName);
          }
        }
      }

      const permRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(resolvedPageId)}/conversations?fields=id,updated_time&limit=1`,
        { headers: { Authorization: `Bearer ${resolvedToken}` } }
      );
      const permJson = await permRes.json();
      if (!permRes.ok || permJson?.error) {
        return json({
          ok: false,
          error: permJson?.error?.message || "ກວດສອບສິດດຶງແຊັດບໍ່ຜ່ານ",
        }, 400, req);
      }

      await supabase.from("shop_secrets").upsert({
        shop_id: shopId,
        fb_page_id: resolvedPageId,
        fb_page_name: resolvedPageName,
        fb_page_access_token: resolvedToken,
        updated_at: new Date().toISOString(),
      });
      return json({ ok: true, fbPageId: resolvedPageId, fbPageName: resolvedPageName }, 200, req);
    }

    // Sync Facebook Page Conversations server-side (never exposes Page Access Token to browser)
    if (action === "sync_fb_conversations") {
      const { data: secretRow } = await supabase
        .from("shop_secrets")
        .select("fb_page_id, fb_page_name, fb_page_access_token")
        .eq("shop_id", shopId)
        .maybeSingle();

      const pageToken = secretRow?.fb_page_access_token || "";
      const pageId = String(secretRow?.fb_page_id || "").trim();
      if (!pageToken || !/^\d{5,30}$/.test(pageId)) {
        return json({ ok: false, missing: true, error: "ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ Facebook Page Access Token" }, 400, req);
      }

      const fields = "id,snippet,updated_time,unread_count,participants,messages.limit(40){id,message,created_time,from,attachments{id,mime_type,name,size,file_url,video_data,image_data},shares{link},tags}";
      const fbRes = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/conversations?fields=${encodeURIComponent(fields)}&limit=25`,
        { headers: { Authorization: `Bearer ${pageToken}` } }
      );
      const fbJson = await fbRes.json();
      if (!fbRes.ok || fbJson?.error) {
        return json({
          ok: false,
          errorCode: fbJson?.error?.code,
          error: fbJson?.error?.message || `Facebook API Error (${fbRes.status})`,
        }, 400, req);
      }
      return json({
        ok: true,
        pageId,
        pageName: secretRow?.fb_page_name || "",
        conversations: Array.isArray(fbJson?.data) ? fbJson.data : [],
      }, 200, req);
    }

    // Send outbound Messenger text or image via Bearer auth
    if (action === "send_fb_message") {
      const recipientId = String(body?.recipientId || "").trim();
      const text = typeof body?.text === "string" ? body.text.trim() : "";
      const imageUrl = typeof body?.imageUrl === "string" ? body.imageUrl.trim() : "";
      if (!recipientId || (!text && !imageUrl)) {
        return json({ ok: false, error: "Missing recipient or message payload" }, 400, req);
      }

      const { data: secretRow } = await supabase.from("shop_secrets").select("fb_page_access_token").eq("shop_id", shopId).maybeSingle();
      const pageToken = secretRow?.fb_page_access_token || "";
      if (!pageToken) return json({ ok: false, error: "Facebook token not configured for this shop" }, 400, req);

      const fbBody = imageUrl
        ? { recipient: { id: recipientId }, message: { attachment: { type: "image", payload: { url: imageUrl, is_reusable: true } } } }
        : { recipient: { id: recipientId }, message: { text } };

      const fbRes = await fetch("https://graph.facebook.com/v21.0/me/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${pageToken}`,
        },
        body: JSON.stringify(fbBody),
      });
      const fbJson = await fbRes.json();
      if (!fbRes.ok || fbJson?.error) {
        return json({
          ok: false,
          errorCode: fbJson?.error?.code,
          error: fbJson?.error?.message || "Facebook API error",
        }, 400, req);
      }
      return json({ ok: true, messageId: fbJson?.message_id || null }, 200, req);
    }

    // Server-side TikTok OAuth code exchange
    if (action === "tiktok_exchange") {
      if (!TIKTOK_CLIENT_KEY || !TIKTOK_CLIENT_SECRET) {
        return json({ ok: false, error: "TikTok integration is not configured on server" }, 503, req);
      }
      const code = String(body?.code || "").trim();
      const redirectUri = String(body?.redirectUri || "").trim();
      if (!code || !redirectUri) return json({ ok: false, error: "Missing OAuth code or redirectUri" }, 400, req);

      const tokRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_key: TIKTOK_CLIENT_KEY,
          client_secret: TIKTOK_CLIENT_SECRET,
          code,
          grant_type: "authorization_code",
          redirect_uri: redirectUri,
        }),
      });
      const tokJson = await tokRes.json();
      if (!tokRes.ok || tokJson?.error || !tokJson?.access_token) {
        return json({ ok: false, error: tokJson?.error_description || "TikTok token exchange failed" }, 400, req);
      }

      await supabase.from("shop_secrets").upsert({
        shop_id: shopId,
        tiktok_access_token: tokJson.access_token,
        tiktok_open_id: String(tokJson.open_id || ""),
        updated_at: new Date().toISOString(),
      });
      return json({ ok: true, tiktokConnected: true }, 200, req);
    }

    return json({ ok: false, error: "Unknown action" }, 400, req);
  } catch (err) {
    console.error(JSON.stringify({ event: "social_proxy_error", shop: shopId, msg: String(err) }));
    return json({ ok: false, error: "Internal server error" }, 500, req);
  }
});
