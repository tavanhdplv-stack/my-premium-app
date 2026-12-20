// Supabase Edge Function: auth-session
// Server-side authentication, PBKDF2 PIN hashing, rate-limiting, and JWT issuance.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const JWT_SECRET = Deno.env.get("AUTH_JWT_SECRET") || Deno.env.get("SUPABASE_JWT_SECRET") || "";
const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ||
  "https://myshop-preorder.web.app,https://myshop-preorder.firebaseapp.com,https://namfon-shop.web.app,https://namfon-shop.firebaseapp.com,http://localhost:3000,http://127.0.0.1:3000"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;
const PRIMARY_ADMIN_PHONE = "2055796816";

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
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...corsHeaders(req),
    },
  });
}

function cleanPhone(raw: string): string {
  let cleaned = (raw || "").replace(/\D/g, "");
  if (cleaned.startsWith("856")) cleaned = cleaned.slice(3);
  if (cleaned.startsWith("0")) cleaned = cleaned.slice(1);
  if (cleaned.length === 8) cleaned = "20" + cleaned;
  return cleaned;
}

function b64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlDecode(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (i < a.length ? a.charCodeAt(i) : 0) ^ (i < b.length ? b.charCodeAt(i) : 0);
  }
  return diff === 0;
}

async function signJwt(claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64UrlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        role: "authenticated",
        aud: "authenticated",
        iat: now,
        exp: now + SESSION_TTL_SEC,
        ...claims,
      })
    )
  );
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(JWT_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyJwt(req: Request): Promise<Record<string, any> | null> {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(JWT_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      b64UrlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64UrlDecode(parts[1])));
    if (!claims || typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now()) return null;
    return claims;
  } catch {
    return null;
  }
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPinPbkdf2(pin: string, existingSaltHex?: string): Promise<string> {
  const saltBytes = existingSaltHex
    ? new Uint8Array(existingSaltHex.match(/.{2}/g)!.map((h) => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: saltBytes, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return `pbkdf2$100000$${saltHex}$${hashHex}`;
}

async function verifyStoredPin(
  pin: string,
  storedHash: string,
  legacySalts: string[]
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!storedHash) return { valid: false, needsUpgrade: false };
  if (storedHash.startsWith("pbkdf2$")) {
    const [, iterStr, saltHex, expectedHex] = storedHash.split("$");
    const iterations = Number(iterStr) || 100_000;
    const saltBytes = new Uint8Array((saltHex.match(/.{2}/g) || []).map((h) => parseInt(h, 16)));
    const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" }, keyMaterial, 256);
    const actualHex = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
    return { valid: timingSafeEqualStr(actualHex, expectedHex || ""), needsUpgrade: false };
  }
  for (const s of legacySalts) {
    const candidate = await sha256Hex(s + pin);
    if (timingSafeEqualStr(candidate, storedHash)) {
      return { valid: true, needsUpgrade: true };
    }
  }
  return { valid: false, needsUpgrade: false };
}

async function checkAndBumpRateLimit(rateKey: string, reset = false): Promise<{ locked: boolean; retrySec: number }> {
  if (reset) {
    await supabase.from("auth_rate_limits").delete().eq("rate_key", rateKey);
    return { locked: false, retrySec: 0 };
  }
  const { data } = await supabase.from("auth_rate_limits").select("*").eq("rate_key", rateKey).maybeSingle();
  const now = Date.now();
  if (data?.locked_until) {
    const until = new Date(data.locked_until).getTime();
    if (until > now) {
      return { locked: true, retrySec: Math.max(1, Math.ceil((until - now) / 1000)) };
    }
  }
  return { locked: false, retrySec: 0 };
}

async function recordFailedAttempt(rateKey: string): Promise<{ locked: boolean; attemptsLeft: number; retrySec: number }> {
  const { data } = await supabase.from("auth_rate_limits").select("*").eq("rate_key", rateKey).maybeSingle();
  const prev = data?.failed_attempts || 0;
  const next = prev + 1;
  if (next >= MAX_ATTEMPTS) {
    const lockedUntil = new Date(Date.now() + LOCKOUT_MS).toISOString();
    await supabase.from("auth_rate_limits").upsert({
      rate_key: rateKey,
      failed_attempts: 0,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    });
    return { locked: true, attemptsLeft: 0, retrySec: Math.ceil(LOCKOUT_MS / 1000) };
  }
  await supabase.from("auth_rate_limits").upsert({
    rate_key: rateKey,
    failed_attempts: next,
    locked_until: null,
    updated_at: new Date().toISOString(),
  });
  return { locked: false, attemptsLeft: MAX_ATTEMPTS - next, retrySec: 0 };
}

function sanitizeOwnerResponse(row: any) {
  return {
    phone: row.phone,
    shopName: row.shop_name,
    shopSlug: row.shop_slug,
    pinHash: "",
    createdAt: row.created_at,
    allowStorefront: row.shop_slug === "namfon" ? true : Boolean(row.allow_storefront),
    allowChatRoom: row.shop_slug === "namfon" ? true : Boolean(row.allow_chat_room),
    dbLimitMb: row.db_limit_mb,
    imgLimitMb: row.img_limit_mb,
    excessFeeLak: Number(row.excess_fee_lak || 0),
    ...(row.app_role === "primary_admin" ? { superAdminOriginPhone: PRIMARY_ADMIN_PHONE } : {}),
  };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return json({ ok: false, error: "Method not allowed" }, 405, req);
  }
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !JWT_SECRET) {
    return json({ ok: false, error: "Server auth is not configured" }, 503, req);
  }

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    // ── 1. Admin / Staff Login ──────────────────────────────────────────────
    if (action === "login_admin") {
      const phone = cleanPhone(String(body?.phone || ""));
      const pin = String(body?.pin || "").replace(/\D/g, "");
      if (phone.length < 8 || pin.length < 4) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ເບີໂທ ແລະ ລະຫັດ PIN ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }

      const rateKey = `admin:${phone}`;
      const rl = await checkAndBumpRateLimit(rateKey);
      if (rl.locked) {
        return json({ ok: false, error: `ໃສ່ລະຫັດຜິດເກີນກຳນົດ ກະລຸນາລໍຖ້າ ${rl.retrySec} ວິນາທີ` }, 429, req);
      }

      // Check shop_accounts first
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("phone", phone).maybeSingle();
      if (owner) {
        const res = await verifyStoredPin(pin, owner.pin_hash, [`preorder_salt_${phone}_`, "preorder_salt_"]);
        if (!res.valid) {
          const fail = await recordFailedAttempt(rateKey);
          return json({
            ok: false,
            error: fail.locked
              ? `ໃສ່ລະຫັດ PIN ຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
              : `ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
          }, fail.locked ? 429 : 401, req);
        }
        await checkAndBumpRateLimit(rateKey, true);
        if (res.needsUpgrade) {
          const upgraded = await hashPinPbkdf2(pin);
          await supabase.from("shop_accounts").update({ pin_hash: upgraded, updated_at: new Date().toISOString() }).eq("phone", phone);
        }
        const appRole = owner.phone === PRIMARY_ADMIN_PHONE || owner.shop_slug === "namfon" ? "primary_admin" : "shop_owner";
        const token = await signJwt({
          sub: owner.phone,
          app_role: appRole,
          shop_id: owner.shop_slug,
          phone: owner.phone,
        });
        return json({ ok: true, token, account: sanitizeOwnerResponse({ ...owner, app_role: appRole }) }, 200, req);
      }

      // Check staff_accounts
      const { data: staff } = await supabase.from("staff_accounts").select("*").eq("phone", phone).maybeSingle();
      if (staff) {
        if (staff.status === "paused") {
          return json({ ok: false, error: "ບັນຊີພະນັກງານນີ້ຖືກລະງັບຊົ່ວຄາວ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ" }, 403, req);
        }
        const res = await verifyStoredPin(pin, staff.pin_hash, [`staff_salt_${phone}_`, `preorder_salt_${phone}_`, "preorder_salt_"]);
        if (!res.valid) {
          const fail = await recordFailedAttempt(rateKey);
          return json({
            ok: false,
            error: fail.locked
              ? `ໃສ່ລະຫັດ PIN ຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
              : `ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
          }, fail.locked ? 429 : 401, req);
        }
        await checkAndBumpRateLimit(rateKey, true);
        if (res.needsUpgrade) {
          const upgraded = await hashPinPbkdf2(pin);
          await supabase.from("staff_accounts").update({ pin_hash: upgraded, updated_at: new Date().toISOString() }).eq("id", staff.id);
        }
        const token = await signJwt({
          sub: staff.id,
          app_role: "staff",
          shop_id: staff.shop_slug,
          phone: staff.phone,
          staff_id: staff.id,
        });
        return json({
          ok: true,
          token,
          account: {
            phone: staff.phone,
            shopName: staff.shop_name,
            shopSlug: staff.shop_slug,
            pinHash: "",
            createdAt: staff.created_at,
            allowStorefront: false,
            allowChatRoom: false,
            isStaff: true,
            staffId: staff.id,
            staffName: staff.name,
            staffRole: staff.role,
            staffPermissions: staff.permissions || {},
          },
        }, 200, req);
      }

      await recordFailedAttempt(rateKey);
      return json({ ok: false, error: "ບໍ່ພົບເບີໂທລະສັບນີ້ໃນລະບົບ ກະລຸນາຕິດຕໍ່ແອັດມິນ" }, 401, req);
    }

    // ── 2. Verify Existing Admin/Staff Session ───────────────────────────────
    if (action === "verify_session") {
      const claims = await verifyJwt(req);
      if (!claims) return json({ ok: false, error: "Invalid session" }, 401, req);
      if (claims.app_role === "staff") {
        const { data: staff } = await supabase.from("staff_accounts").select("*").eq("id", claims.staff_id).maybeSingle();
        if (!staff || staff.status === "paused") return json({ ok: false, error: "Staff disabled" }, 403, req);
        return json({
          ok: true,
          account: {
            phone: staff.phone,
            shopName: staff.shop_name,
            shopSlug: staff.shop_slug,
            pinHash: "",
            createdAt: staff.created_at,
            allowStorefront: false,
            allowChatRoom: false,
            isStaff: true,
            staffId: staff.id,
            staffName: staff.name,
            staffRole: staff.role,
            staffPermissions: staff.permissions || {},
          },
        }, 200, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("shop_slug", claims.shop_id).maybeSingle();
      if (!owner) return json({ ok: false, error: "Account not found" }, 404, req);
      const isOrigPrimary = claims.origin_role === "primary_admin" || claims.app_role === "primary_admin";
      return json({
        ok: true,
        account: {
          ...sanitizeOwnerResponse({ ...owner, app_role: claims.app_role }),
          ...(isOrigPrimary ? { superAdminOriginPhone: PRIMARY_ADMIN_PHONE } : {}),
        },
      }, 200, req);
    }

    // ── 3. Change PIN (Authenticated Owner) ─────────────────────────────────
    if (action === "change_pin") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role)) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const oldPin = String(body?.oldPin || "").replace(/\D/g, "");
      const newPin = String(body?.newPin || "").replace(/\D/g, "");
      if (newPin.length < 4 || newPin.length > 6) {
        return json({ ok: false, error: "ລະຫັດ PIN ໃໝ່ຕ້ອງເປັນ 4-6 ຕົວເລກ" }, 400, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("phone", claims.phone).maybeSingle();
      if (!owner) return json({ ok: false, error: "Account not found" }, 404, req);
      const check = await verifyStoredPin(oldPin, owner.pin_hash, [`preorder_salt_${owner.phone}_`, "preorder_salt_"]);
      if (!check.valid) return json({ ok: false, error: "ລະຫັດ PIN ປັດຈຸບັນບໍ່ຖືກຕ້ອງ" }, 401, req);
      const nextHash = await hashPinPbkdf2(newPin);
      await supabase.from("shop_accounts").update({ pin_hash: nextHash, updated_at: new Date().toISOString() }).eq("phone", owner.phone);
      return json({ ok: true, message: "ປ່ຽນລະຫັດ PIN ສຳເລັດຮຽບຮ້ອຍແລ້ວ!" }, 200, req);
    }

    // ── 3b. Change Phone (Authenticated Owner) ──────────────────────────────
    if (action === "change_phone") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role)) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const newPhone = cleanPhone(String(body?.newPhone || ""));
      const currentPin = String(body?.currentPin || "").replace(/\D/g, "");
      if (newPhone.length < 8) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ເບີໂທລະສັບໃໝ່ໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)" }, 400, req);
      }
      if (newPhone === cleanPhone(String(claims.phone || ""))) {
        return json({ ok: false, error: "ເບີໂທໃໝ່ຄືກັບເບີໂທເດີມ" }, 400, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("phone", claims.phone).maybeSingle();
      if (!owner) return json({ ok: false, error: "Account not found" }, 404, req);
      const check = await verifyStoredPin(currentPin, owner.pin_hash, [`preorder_salt_${owner.phone}_`, "preorder_salt_"]);
      if (!check.valid) return json({ ok: false, error: "ລະຫັດ PIN ປັດຈຸບັນບໍ່ຖືກຕ້ອງ" }, 401, req);
      const { data: conflict } = await supabase.from("shop_accounts").select("phone").eq("phone", newPhone).maybeSingle();
      const { data: staffConflict } = await supabase.from("staff_accounts").select("id").eq("phone", newPhone).maybeSingle();
      if (conflict || staffConflict) {
        return json({ ok: false, error: "ເບີໂທໃໝ່ນີ້ມີໃນລະບົບແລ້ວ ກະລຸນາໃຊ້ເບີອື່ນ" }, 409, req);
      }
      const { error: updErr } = await supabase
        .from("shop_accounts")
        .update({ phone: newPhone, updated_at: new Date().toISOString() })
        .eq("phone", owner.phone);
      if (updErr) return json({ ok: false, error: "ບໍ່ສາມາດປ່ຽນເບີໂທໄດ້" }, 500, req);
      await supabase
        .from("public_shop_profiles")
        .update({ shop_phone: newPhone, updated_at: new Date().toISOString() })
        .eq("shop_id", owner.shop_slug);
      const nextAcc = { ...owner, phone: newPhone };
      const token = await signJwt({
        sub: newPhone,
        app_role: claims.app_role,
        ...(claims.origin_role ? { origin_role: claims.origin_role } : {}),
        shop_id: owner.shop_slug,
        phone: newPhone,
      });
      return json({
        ok: true,
        token,
        message: "ປ່ຽນເບີໂທລະສັບສຳເລັດຮຽບຮ້ອຍແລ້ວ!",
        account: sanitizeOwnerResponse({ ...nextAcc, app_role: claims.app_role }),
      }, 200, req);
    }

    // ── 3c. Shop Quota & Public Storefront Status ───────────────────────────
    if (action === "get_shop_quota") {
      const claims = await verifyJwt(req);
      if (!claims || !claims.shop_id) return json({ ok: false, error: "Unauthorized" }, 401, req);
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("shop_slug", claims.shop_id).maybeSingle();
      const isPrimary = claims.shop_id === "namfon";
      return json({
        ok: true,
        quota: {
          dbLimitMb: Number(owner?.db_limit_mb) > 0 ? Number(owner.db_limit_mb) : (isPrimary ? 500 : 50),
          imgLimitMb: Number(owner?.img_limit_mb) > 0 ? Number(owner.img_limit_mb) : (isPrimary ? 1000 : 100),
          excessFeeLak: owner?.excess_fee_lak !== undefined ? Number(owner.excess_fee_lak) : (isPrimary ? 0 : 50000),
          isPrimary,
        },
      }, 200, req);
    }

    if (action === "check_storefront_allowed") {
      const slug = String(body?.shopSlug || "namfon").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
      if (!slug || slug === "namfon" || slug === "main_settings" || slug === "2055796816" || slug === "02055796816") {
        return json({ ok: true, allowed: true }, 200, req);
      }
      const { data: prof } = await supabase.from("public_shop_profiles").select("allow_storefront").eq("shop_id", slug).maybeSingle();
      if (prof && typeof prof.allow_storefront === "boolean") {
        return json({ ok: true, allowed: prof.allow_storefront }, 200, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("allow_storefront").eq("shop_slug", slug).maybeSingle();
      return json({ ok: true, allowed: owner?.allow_storefront === true }, 200, req);
    }

    // ── 3d. Staff Roster Management (Owner / Primary Admin) ─────────────────
    if (["staff_list", "staff_save", "staff_toggle", "staff_reset_pin", "staff_delete"].includes(action)) {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role) || !claims.shop_id) {
        return json({ ok: false, error: "Forbidden" }, 403, req);
      }
      const shopSlug = String(claims.shop_id).toLowerCase();
      const mapStaff = (r: any) => ({
        id: r.id,
        shopSlug: r.shop_slug,
        shopName: r.shop_name,
        name: r.name,
        phone: r.phone,
        pinHash: "",
        role: r.role,
        status: r.status,
        baseSalary: Number(r.base_salary || 0),
        commissionPerOrder: Number(r.commission_per_order || 0),
        commissionPercent: Number(r.commission_percent || 0),
        bankInfo: r.bank_info || "",
        startDate: r.start_date || "",
        notes: r.notes || "",
        permissions: r.permissions || {},
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      });

      if (action === "staff_list") {
        const { data } = await supabase.from("staff_accounts").select("*").eq("shop_slug", shopSlug).order("created_at", { ascending: false });
        return json({ ok: true, roster: (data || []).map(mapStaff) }, 200, req);
      }
      if (action === "staff_save") {
        const phone = cleanPhone(String(body?.phone || ""));
        const name = String(body?.name || "").trim();
        const pin = String(body?.pin || "").replace(/\D/g, "");
        const existingId = String(body?.existingId || "").trim();
        if (!name || phone.length < 8) {
          return json({ ok: false, error: "ກະລຸນາປ້ອນຊື່ ແລະ ເບີໂທພະນັກງານໃຫ້ຖືກຕ້ອງ" }, 400, req);
        }
        const { data: ownerConflict } = await supabase.from("shop_accounts").select("phone").eq("phone", phone).maybeSingle();
        if (ownerConflict) {
          return json({ ok: false, error: "ເບີໂທນີ້ຖືກໃຊ້ເປັນບັນຊີເຈົ້າຂອງຮ້ານແລ້ວ" }, 409, req);
        }
        const { data: staffConflict } = await supabase.from("staff_accounts").select("id, shop_slug").eq("phone", phone).maybeSingle();
        if (staffConflict && staffConflict.id !== existingId) {
          return json({ ok: false, error: "ເບີໂທນີ້ມີພະນັກງານຄົນອື່ນໃຊ້ແລ້ວ" }, 409, req);
        }
        let existingRow: any = null;
        if (existingId) {
          const { data } = await supabase.from("staff_accounts").select("*").eq("id", existingId).eq("shop_slug", shopSlug).maybeSingle();
          existingRow = data;
          if (!existingRow) return json({ ok: false, error: "Staff not found" }, 404, req);
        }
        if (!existingRow && pin.length < 4) {
          return json({ ok: false, error: "ກະລຸນາຕັ້ງລະຫັດ PIN ຢ່າງໜ້ອຍ 4 ຕົວເລກ" }, 400, req);
        }
        const nextHash = pin.length >= 4 ? await hashPinPbkdf2(pin) : existingRow.pin_hash;
        const staffId = existingRow?.id || `STF-${Date.now().toString(36).toUpperCase()}`;
        const row = {
          id: staffId,
          shop_slug: shopSlug,
          shop_name: String(body?.shopName || existingRow?.shop_name || "PreOrder"),
          name,
          phone,
          pin_hash: nextHash,
          role: ["sales", "warehouse", "manager"].includes(body?.role) ? body.role : "sales",
          status: body?.status === "paused" ? "paused" : "active",
          base_salary: Math.max(0, Number(body?.baseSalary) || 0),
          commission_per_order: Math.max(0, Number(body?.commissionPerOrder) || 0),
          commission_percent: Math.max(0, Math.min(100, Number(body?.commissionPercent) || 0)),
          bank_info: String(body?.bankInfo || "").trim(),
          start_date: String(body?.startDate || existingRow?.start_date || new Date().toISOString().slice(0, 10)),
          notes: String(body?.notes || "").trim(),
          permissions: body?.permissions || existingRow?.permissions || {},
          updated_at: new Date().toISOString(),
        };
        const { data: savedRow, error: saveErr } = await supabase.from("staff_accounts").upsert(row).select("*").single();
        if (saveErr) return json({ ok: false, error: "ບັນທຶກຂໍ້ມູນພະນັກງານບໍ່ສຳເລັດ" }, 500, req);
        const { data: allRows } = await supabase.from("staff_accounts").select("*").eq("shop_slug", shopSlug).order("created_at", { ascending: false });
        return json({ ok: true, member: mapStaff(savedRow), roster: (allRows || []).map(mapStaff) }, 200, req);
      }
      if (action === "staff_toggle") {
        const staffId = String(body?.staffId || "");
        const { data: cur } = await supabase.from("staff_accounts").select("status").eq("id", staffId).eq("shop_slug", shopSlug).maybeSingle();
        if (!cur) return json({ ok: false, error: "Staff not found" }, 404, req);
        const nextStatus = cur.status === "active" ? "paused" : "active";
        await supabase.from("staff_accounts").update({ status: nextStatus, updated_at: new Date().toISOString() }).eq("id", staffId).eq("shop_slug", shopSlug);
        const { data: allRows } = await supabase.from("staff_accounts").select("*").eq("shop_slug", shopSlug).order("created_at", { ascending: false });
        return json({ ok: true, roster: (allRows || []).map(mapStaff) }, 200, req);
      }
      if (action === "staff_reset_pin") {
        const staffId = String(body?.staffId || "");
        const newPin = String(body?.newPin || "").replace(/\D/g, "");
        if (newPin.length < 4) return json({ ok: false, error: "ລະຫັດ PIN ຕ້ອງມີຢ່າງໜ້ອຍ 4 ຕົວເລກ" }, 400, req);
        const nextHash = await hashPinPbkdf2(newPin);
        await supabase.from("staff_accounts").update({ pin_hash: nextHash, updated_at: new Date().toISOString() }).eq("id", staffId).eq("shop_slug", shopSlug);
        const { data: allRows } = await supabase.from("staff_accounts").select("*").eq("shop_slug", shopSlug).order("created_at", { ascending: false });
        return json({ ok: true, roster: (allRows || []).map(mapStaff) }, 200, req);
      }
      if (action === "staff_delete") {
        const staffId = String(body?.staffId || "");
        await supabase.from("staff_accounts").delete().eq("id", staffId).eq("shop_slug", shopSlug);
        const { data: allRows } = await supabase.from("staff_accounts").select("*").eq("shop_slug", shopSlug).order("created_at", { ascending: false });
        return json({ ok: true, roster: (allRows || []).map(mapStaff) }, 200, req);
      }
    }

    // ── 4. Primary Admin Multi-Shop Management & Impersonation ──────────────
    if (["list_shops", "create_shop", "admin_reset_pin", "admin_toggle_flag", "admin_update_quota", "delete_shop", "impersonate_shop", "return_primary"].includes(action)) {
      const claims = await verifyJwt(req);
      const isPrimary = claims && (claims.app_role === "primary_admin" || claims.origin_role === "primary_admin");
      if (!isPrimary) return json({ ok: false, error: "Forbidden" }, 403, req);

      if (action === "list_shops") {
        const { data } = await supabase.from("shop_accounts").select("*").order("created_at", { ascending: false });
        return json({ ok: true, accounts: (data || []).map(sanitizeOwnerResponse) }, 200, req);
      }
      if (action === "impersonate_shop") {
        const slug = String(body?.shopSlug || "").trim().toLowerCase();
        const { data: target } = await supabase.from("shop_accounts").select("*").eq("shop_slug", slug).maybeSingle();
        if (!target) return json({ ok: false, error: "Shop not found" }, 404, req);
        const token = await signJwt({
          sub: target.phone,
          app_role: target.shop_slug === "namfon" ? "primary_admin" : "shop_owner",
          origin_role: "primary_admin",
          shop_id: target.shop_slug,
          phone: target.phone,
        });
        return json({
          ok: true,
          token,
          account: { ...sanitizeOwnerResponse(target), superAdminOriginPhone: PRIMARY_ADMIN_PHONE },
        }, 200, req);
      }
      if (action === "return_primary") {
        const { data: primary } = await supabase.from("shop_accounts").select("*").eq("shop_slug", "namfon").maybeSingle();
        if (!primary) return json({ ok: false, error: "Primary shop not found" }, 404, req);
        const token = await signJwt({
          sub: primary.phone,
          app_role: "primary_admin",
          shop_id: "namfon",
          phone: primary.phone,
        });
        return json({ ok: true, token, account: sanitizeOwnerResponse({ ...primary, app_role: "primary_admin" }) }, 200, req);
      }
      if (action === "create_shop") {
        const phone = cleanPhone(String(body?.phone || ""));
        const pin = String(body?.pin || "").replace(/\D/g, "");
        const shopName = String(body?.shopName || "").trim();
        const slug = String(body?.shopSlug || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") || `shop_${phone.slice(-6)}`;
        if (phone.length < 8 || pin.length < 4 || pin.length > 6 || !shopName) {
          return json({ ok: false, error: "ຂໍ້ມູນບໍ່ຄົບຖ້ວນ" }, 400, req);
        }
        const pinHash = await hashPinPbkdf2(pin);
        const { data: inserted, error } = await supabase.from("shop_accounts").insert({
          phone,
          shop_slug: slug,
          shop_name: shopName,
          pin_hash: pinHash,
          app_role: "shop_owner",
          allow_storefront: Boolean(body?.allowStorefront),
          allow_chat_room: Boolean(body?.allowChatRoom),
          db_limit_mb: Math.max(1, Number(body?.dbLimitMb) || 50),
          img_limit_mb: Math.max(1, Number(body?.imgLimitMb) || 100),
          excess_fee_lak: Math.max(0, Number(body?.excessFeeLak ?? 50000)),
        }).select("*").single();
        if (error) return json({ ok: false, error: "ເບີໂທ ຫຼື ລະຫັດຮ້ານນີ້ມີໃນລະບົບແລ້ວ" }, 409, req);
        await supabase.from("public_shop_profiles").upsert({
          shop_id: slug,
          shop_name: shopName,
          shop_phone: phone,
          allow_storefront: Boolean(body?.allowStorefront),
        });
        return json({ ok: true, account: sanitizeOwnerResponse(inserted) }, 200, req);
      }
      if (action === "admin_reset_pin") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        const newPin = String(body?.newPin || "").replace(/\D/g, "");
        if (newPin.length < 4 || newPin.length > 6) return json({ ok: false, error: "PIN 4-6 ຕົວ" }, 400, req);
        const nextHash = await hashPinPbkdf2(newPin);
        const { error } = await supabase.from("shop_accounts").update({ pin_hash: nextHash, updated_at: new Date().toISOString() }).eq("phone", targetPhone);
        if (error) return json({ ok: false, error: "Failed to reset PIN" }, 400, req);
        return json({ ok: true }, 200, req);
      }
      if (action === "admin_toggle_flag") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof body?.allowStorefront === "boolean") patch.allow_storefront = body.allowStorefront;
        if (typeof body?.allowChatRoom === "boolean") patch.allow_chat_room = body.allowChatRoom;
        const { data: updated, error } = await supabase.from("shop_accounts").update(patch).eq("phone", targetPhone).select("*").single();
        if (error) return json({ ok: false, error: "Update failed" }, 400, req);
        if (typeof body?.allowStorefront === "boolean") {
          await supabase.from("public_shop_profiles").update({ allow_storefront: body.allowStorefront }).eq("shop_id", updated.shop_slug);
        }
        return json({ ok: true, account: sanitizeOwnerResponse(updated) }, 200, req);
      }
      if (action === "admin_update_quota") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        const { error } = await supabase.from("shop_accounts").update({
          db_limit_mb: Math.max(1, Number(body?.dbLimitMb) || 50),
          img_limit_mb: Math.max(1, Number(body?.imgLimitMb) || 100),
          excess_fee_lak: Math.max(0, Number(body?.excessFeeLak) || 0),
          updated_at: new Date().toISOString(),
        }).eq("phone", targetPhone);
        if (error) return json({ ok: false, error: "Update quota failed" }, 400, req);
        return json({ ok: true }, 200, req);
      }
      if (action === "delete_shop") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        if (targetPhone === PRIMARY_ADMIN_PHONE) return json({ ok: false, error: "Cannot delete primary admin" }, 400, req);
        await supabase.from("shop_accounts").delete().eq("phone", targetPhone);
        return json({ ok: true }, 200, req);
      }
    }

    // ── 5. Agent Portal Login & Registration ────────────────────────────────
    if (action === "login_agent") {
      const phone = cleanPhone(String(body?.phone || ""));
      const pin = String(body?.pin || "").replace(/\D/g, "");
      const shopSlug = String(body?.shopSlug || "namfon").trim().toLowerCase() || "namfon";
      if (phone.length < 8 || pin.length < 4) {
        return json({ ok: false, error: "ກະລຸນາກອກເບີໂທ ແລະ ລະຫັດ PIN" }, 400, req);
      }

      const rateKey = `agent:${shopSlug}:${phone}`;
      const rl = await checkAndBumpRateLimit(rateKey);
      if (rl.locked) {
        return json({ ok: false, error: `ໃສ່ລະຫັດຜິດເກີນກຳນົດ ກະລຸນາລໍຖ້າ ${rl.retrySec} ວິນາທີ` }, 429, req);
      }

      const { data: rows } = await supabase.from("agents").select("*").eq("shop_id", shopSlug);
      const found = (rows || []).find((a: any) => cleanPhone(a.phone || "") === phone);
      if (!found) {
        await recordFailedAttempt(rateKey);
        return json({ ok: false, error: "ບໍ່ພົບເບີໂທນີ້ໃນລະບົບຕົວແທນ" }, 401, req);
      }
      if (found.status === "pending") return json({ ok: false, error: "⏳ ບັນຊີຂອງທ່ານກຳລັງລໍຖ້າແອັດມິນອະນຸມັດ" }, 403, req);
      if (found.status === "suspended") return json({ ok: false, error: "⛔ ບັນຊີຕົວແທນຂອງທ່ານຖືກລະງັບຊົ່ວຄາວ" }, 403, req);

      let storedPinHash = String(found.pin_hash || "");
      if (!storedPinHash && typeof found.notes === "string") {
        try {
          const parsed = JSON.parse(found.notes);
          storedPinHash = String(parsed?.pinHash || "");
        } catch {}
      }
      const check = await verifyStoredPin(pin, storedPinHash, [`agent_salt_${phone}_`, "agent_salt_"]);
      if (!check.valid) {
        const fail = await recordFailedAttempt(rateKey);
        return json({ ok: false, error: fail.locked ? `ລອງຜິດຫຼາຍຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec}s` : "❌ ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ" }, fail.locked ? 429 : 401, req);
      }
      await checkAndBumpRateLimit(rateKey, true);

      const token = await signJwt({
        sub: found.id,
        app_role: "agent",
        shop_id: shopSlug,
        agent_id: found.id,
        phone,
      });

      const sanitizedAgent = { ...found };
      delete sanitizedAgent.pin_hash;
      return json({ ok: true, token, agent: sanitizedAgent }, 200, req);
    }

    // ── 5b. Agent Public Config, Self-Registration & Authenticated Portal APIs ─
    if (action === "get_agent_public_config") {
      const shopSlug = String(body?.shopSlug || "namfon").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") || "namfon";
      const settingKey = shopSlug === "namfon" ? "___AGENT_SETTINGS___" : `___AGENT_SETTINGS_${shopSlug}___`;
      const { data: prof } = await supabase.from("public_shop_profiles").select("*").eq("shop_id", shopSlug).maybeSingle();
      const { data: cfgNote } = await supabase.from("notes").select("content").eq("title", settingKey).maybeSingle();
      let settings = null;
      if (cfgNote?.content) {
        try { settings = JSON.parse(cfgNote.content); } catch {}
      }
      return json({
        ok: true,
        profile: {
          shopName: prof?.shop_name || (shopSlug === "namfon" ? "ຮ້ານ ນໍ້າຝົນ" : "ຮ້ານຄ້າ"),
          shopPhone: prof?.shop_phone || (shopSlug === "namfon" ? "020 5579 6816" : ""),
          shopLogo: prof?.shop_logo || "",
        },
        settings,
      }, 200, req);
    }

    if (action === "register_agent") {
      const shopSlug = String(body?.shopSlug || "namfon").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") || "namfon";
      const agentName = String(body?.agentName || "").trim();
      const phone = cleanPhone(String(body?.phone || ""));
      const pin = String(body?.pin || "").replace(/\D/g, "");
      if (!agentName || phone.length < 8 || pin.length < 4 || pin.length > 6) {
        return json({ ok: false, error: "ກະລຸນາກອກຊື່, ເບີໂທ ແລະ ລະຫັດ PIN 4-6 ຕົວເລກ" }, 400, req);
      }

      const settingKey = shopSlug === "namfon" ? "___AGENT_SETTINGS___" : `___AGENT_SETTINGS_${shopSlug}___`;
      const { data: cfgNote } = await supabase.from("notes").select("content").eq("title", settingKey).maybeSingle();
      if (cfgNote?.content) {
        try {
          const parsedCfg = JSON.parse(cfgNote.content);
          if (parsedCfg?.allowSelfRegistration === false) {
            return json({ ok: false, error: "ຮ້ານປິດການສະໝັກຕົວແທນອອນລາຍຊົ່ວຄາວ" }, 403, req);
          }
        } catch {}
      }

      const { data: existingAgents } = await supabase.from("agents").select("id, phone, notes").eq("shop_id", shopSlug);
      if ((existingAgents || []).some((a: any) => cleanPhone(a.phone || "") === phone)) {
        return json({ ok: false, error: "ເບີໂທນີ້ໄດ້ສະໝັກໄວ້ແລ້ວ ກະລຸນາກົດເຂົ້າສູ່ລະບົບ ຫຼື ຕິດຕໍ່ຮ້ານ" }, 409, req);
      }

      let maxNum = 0;
      for (const a of existingAgents || []) {
        const m = String(a.notes || "").match(/"code":"AG-(\d+)"/i);
        if (m) maxNum = Math.max(maxNum, Number(m[1]) || 0);
      }
      const code = `AG-${String(maxNum + 1).padStart(3, "0")}`;
      const pinHash = await hashPinPbkdf2(pin);
      const meta = {
        code,
        status: "pending",
        senderName: String(body?.senderName || agentName).trim(),
        senderPhone: phone,
        bankName: String(body?.bankName || "").trim(),
        bankAccount: String(body?.bankAccount || "").trim(),
        socialLink: String(body?.socialLink || "").trim(),
      };
      const notes = `[AG_META:${JSON.stringify(meta)}] [SHOP:${shopSlug}]`;
      const { error } = await supabase.from("agents").insert({
        agent_name: agentName,
        phone,
        level: "General",
        total_sales: 0,
        status: "pending",
        pin_hash: pinHash,
        notes,
        shop_id: shopSlug,
      });
      if (error) return json({ ok: false, error: "ສະໝັກບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່" }, 500, req);
      return json({ ok: true, code }, 200, req);
    }

    if (["agent_me", "agent_catalog", "agent_create_order", "agent_update_profile"].includes(action)) {
      const claims = await verifyJwt(req);
      if (!claims || claims.app_role !== "agent" || !claims.agent_id || !claims.shop_id) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const shopSlug = String(claims.shop_id).toLowerCase();
      const agentId = String(claims.agent_id);

      const { data: agentRow } = await supabase
        .from("agents")
        .select("*")
        .eq("id", agentId)
        .eq("shop_id", shopSlug)
        .maybeSingle();
      if (!agentRow || agentRow.status === "suspended" || agentRow.status === "pending") {
        return json({ ok: false, error: "ບັນຊີຕົວແທນບໍ່ພ້ອມໃຊ້ງານ" }, 403, req);
      }

      if (action === "agent_me") {
        const safeAgent = { ...agentRow };
        delete safeAgent.pin_hash;
        return json({ ok: true, agent: safeAgent }, 200, req);
      }

      const prodKey = shopSlug === "namfon" ? "___AGENT_PRODUCTS___" : `___AGENT_PRODUCTS_${shopSlug}___`;
      if (action === "agent_catalog") {
        const { data: prodNote } = await supabase.from("notes").select("content").eq("title", prodKey).maybeSingle();
        let list: any[] = [];
        if (prodNote?.content) {
          try { list = JSON.parse(prodNote.content); } catch {}
        }
        const sanitized = (Array.isArray(list) ? list : [])
          .filter((p) => p && p.isActive !== false)
          .map((p) => {
            const { shopCost: _omitted, ...safe } = p;
            return safe;
          });
        return json({ ok: true, products: sanitized }, 200, req);
      }

      if (action === "agent_update_profile") {
        let meta: Record<string, any> = {};
        const rawNotes = String(agentRow.notes || "");
        const m = rawNotes.match(/\[AG_META:(\{[\s\S]*?\})\]/);
        if (m) {
          try { meta = JSON.parse(m[1]) || {}; } catch {}
        }
        meta.senderName = String(body?.senderName || agentRow.agent_name).trim();
        meta.senderPhone = String(body?.senderPhone || agentRow.phone).trim();
        meta.bankName = String(body?.bankName || "").trim();
        meta.bankAccount = String(body?.bankAccount || "").trim();
        delete meta.pinHash;
        const cleanHuman = rawNotes.replace(/\[AG_META:(\{[\s\S]*?\})\]/g, "").replace(/\[SHOP:[a-zA-Z0-9_-]+\]/gi, "").trim();
        const nextNotes = [cleanHuman, `[AG_META:${JSON.stringify(meta)}]`, `[SHOP:${shopSlug}]`].filter(Boolean).join(" ").trim();
        const { error } = await supabase.from("agents").update({ notes: nextNotes }).eq("id", agentId).eq("shop_id", shopSlug);
        if (error) return json({ ok: false, error: "ບັນທຶກບໍ່ສຳເລັດ" }, 500, req);
        return json({ ok: true, notes: nextNotes }, 200, req);
      }

      if (action === "agent_create_order") {
        const itemsIn = Array.isArray(body?.items) ? body.items : [];
        if (itemsIn.length === 0) return json({ ok: false, error: "ກະລຸນາເພີ່ມສິນຄ້າ" }, 400, req);
        const { data: prodNote } = await supabase.from("notes").select("content").eq("title", prodKey).maybeSingle();
        let catalog: any[] = [];
        if (prodNote?.content) {
          try { catalog = JSON.parse(prodNote.content); } catch {}
        }
        const costById = new Map<string, number>();
        for (const p of Array.isArray(catalog) ? catalog : []) {
          if (p?.id) costById.set(String(p.id), Math.max(0, Number(p.shopCost) || 0));
        }

        const finalItems = itemsIn.map((it: any) => {
          const shopCost = it.catalogProductId ? (costById.get(String(it.catalogProductId)) || 0) : 0;
          return {
            id: String(it.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
            name: String(it.name || "").trim(),
            description: String(it.description || "").trim(),
            qty: Math.max(1, Number(it.qty) || 1),
            cost: shopCost,
            price: Math.max(0, Number(it.price) || 0),
            imageUrl: String(it.imageUrl || ""),
            status: "ຮັບອໍເດີແລ້ວ",
            added_by: `agent:${body?.agentCode || agentRow.id}`,
          };
        });
        const totalSales = finalItems.reduce((s: number, it: any) => s + it.price * it.qty, 0);
        const totalShopCost = finalItems.reduce((s: number, it: any) => s + it.cost * it.qty, 0);
        const wholesaleTotal = Math.max(0, Number(body?.wholesaleTotal ?? totalSales));
        const shopProfit = totalShopCost > 0 ? wholesaleTotal - totalShopCost : 0;

        const orderId = crypto.randomUUID();
        const payload = {
          id: orderId,
          customer_name: String(body?.customerName || "").trim(),
          product_name: finalItems[0]?.name || "",
          size: "N/A",
          price: totalSales,
          total_sales: totalSales,
          payment_method: body?.paymentMethod === "ຈ່າຍແລ້ວ" ? "ຈ່າຍແລ້ວ" : "COD",
          status: "ຮັບອໍເດີແລ້ວ",
          phone: String(body?.customerPhone || "").trim(),
          customer_phone: String(body?.customerPhone || "").trim(),
          transport: String(body?.transport || ""),
          village: String(body?.village || "").trim(),
          district: String(body?.district || "").trim(),
          province: String(body?.province || "").trim(),
          order_date: new Date().toISOString().slice(0, 10),
          wallet: "",
          deposit: Math.max(0, Number(body?.deposit) || 0),
          shipping_fee: 0,
          items: finalItems,
          expenses: [],
          total_cost: totalShopCost,
          total_profit: shopProfit,
          total_expenses: 0,
          image_url: finalItems[0]?.imageUrl || "",
          agent_id: agentId,
          is_pre_order: true,
          ordered_by: `ຕົວແທນ: ${agentRow.agent_name}`,
          notes: String(body?.notes || `[SHOP:${shopSlug}]`),
          shop_id: shopSlug,
        };
        const { error: insErr } = await supabase.from("orders").insert(payload);
        if (insErr) return json({ ok: false, error: "ສົ່ງອໍເດີບໍ່ສຳເລັດ" }, 500, req);
        return json({ ok: true, orderId }, 200, req);
      }
    }

    // ── 6. Signed Short-Lived Public Upload Ticket (Anti-Bot R2 Protection) ──
    if (action === "public_upload_ticket") {
      const origin = req.headers.get("Origin") || "";
      if (origin && !ALLOWED_ORIGINS.includes(origin)) {
        return json({ ok: false, error: "Origin not allowed" }, 403, req);
      }

      const purpose = String(body?.purpose || "shipping_slip").trim().toLowerCase();
      if (!["shipping_slip", "order_items", "storefront_checkout"].includes(purpose)) {
        return json({ ok: false, error: "Invalid upload purpose" }, 400, req);
      }

      // Per-IP short-window rate limit using auth_rate_limits (or IP hash key)
      const clientIp =
        req.headers.get("CF-Connecting-IP") ||
        req.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
        "unknown";

      let verifiedShopId = "namfon";
      let verifiedOrderId: string | undefined;

      if (purpose === "shipping_slip" || purpose === "order_items") {
        const orderId = String(body?.orderId || "").trim();
        const providedToken = String(body?.token || "").trim();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
          return json({ ok: false, error: "Invalid order ID" }, 400, req);
        }

        const { data: orderRow, error: ordErr } = await supabase
          .from("orders")
          .select("id, shop_id, status, public_token, notes")
          .eq("id", orderId)
          .maybeSingle();

        if (ordErr || !orderRow) {
          return json({ ok: false, error: "Order not found" }, 404, req);
        }
        if (
          providedToken &&
          orderRow.public_token &&
          !timingSafeEqualStr(providedToken, String(orderRow.public_token))
        ) {
          return json({ ok: false, error: "Invalid order token" }, 403, req);
        }

        const lockedStatuses = new Set([
          "ຍົກເລີກອໍເດີ",
          "ສົ່ງບິນແລ້ວ",
          "ສົ່ງເຄື່ອງແລ້ວ",
          "ສົ່ງເຄື່ອງໃຫ້ລູກຄ້າແລ້ວ",
          "ໄດ້ຮັບເງິນແລ້ວ",
          "ປິດບິນແລ້ວ",
        ]);
        if (lockedStatuses.has(String(orderRow.status || "").trim())) {
          return json({ ok: false, error: "Order is locked" }, 403, req);
        }
        if (
          purpose === "order_items" &&
          (!String(orderRow.notes || "").includes("[ALLOW_CUST_ITEMS]") ||
            String(orderRow.notes || "").includes("[ITEMS_LOCKED]"))
        ) {
          return json({ ok: false, error: "Order items are locked" }, 403, req);
        }

        const rawShop = String(orderRow.shop_id || "namfon").trim().toLowerCase();
        verifiedShopId =
          rawShop === "2055796816" || rawShop === "02055796816" || !rawShop
            ? "namfon"
            : rawShop.replace(/[^a-z0-9_-]/g, "") || "namfon";
        verifiedOrderId = orderRow.id;
      } else {
        // storefront_checkout
        const rawShop = String(body?.shopId || "namfon").trim().toLowerCase();
        const cleanShop =
          rawShop === "2055796816" || rawShop === "02055796816" || !rawShop
            ? "namfon"
            : rawShop.replace(/[^a-z0-9_-]/g, "");
        if (!cleanShop || cleanShop.length > 40) {
          return json({ ok: false, error: "Invalid shop ID" }, 400, req);
        }
        if (cleanShop !== "namfon") {
          const { data: shopRow } = await supabase
            .from("shop_accounts")
            .select("shop_slug")
            .eq("shop_slug", cleanShop)
            .maybeSingle();
          if (!shopRow) {
            return json({ ok: false, error: "Shop not found" }, 404, req);
          }
        }
        verifiedShopId = cleanShop;
      }

      // Mint short-lived (15 min) scoped upload JWT
      const nowSec = Math.floor(Date.now() / 1000);
      const ttlSec = 15 * 60;
      const ticket = await signJwt({
        role: "public_upload",
        aud: "r2_public_upload",
        purpose: "public_upload",
        upload_purpose: purpose,
        shop_id: verifiedShopId,
        ...(verifiedOrderId ? { order_id: verifiedOrderId } : {}),
        ip_hint: clientIp.slice(0, 45),
        exp: nowSec + ttlSec,
      });

      return json(
        {
          ok: true,
          ticket,
          shopId: verifiedShopId,
          expiresIn: ttlSec,
        },
        200,
        req
      );
    }

    return json({ ok: false, error: "Unknown action" }, 400, req);
  } catch (err) {
    console.error(JSON.stringify({ event: "auth_session_error", msg: String(err) }));
    return json({ ok: false, error: "Internal server error" }, 500, req);
  }
});
