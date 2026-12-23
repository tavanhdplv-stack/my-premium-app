// Supabase Edge Function: auth-session
// Server-side authentication, PBKDF2 PIN hashing, rate-limiting, and JWT issuance.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  resolveOtpProviderOrder,
  sendOtpEmailWithProviders,
  type OtpEmailEnv,
  type OtpPurpose,
} from "./otpEmail.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const JWT_SECRET = Deno.env.get("AUTH_JWT_SECRET") || Deno.env.get("SUPABASE_JWT_SECRET") || "";
const OTP_PROVIDER = (Deno.env.get("OTP_PROVIDER") || "auto").trim();
const GMAIL_OTP_WEBHOOK_URL = (Deno.env.get("GMAIL_OTP_WEBHOOK_URL") || "").trim();
const GMAIL_OTP_WEBHOOK_SECRET = (Deno.env.get("GMAIL_OTP_WEBHOOK_SECRET") || "").trim();
const RESEND_API_KEY = (Deno.env.get("RESEND_API_KEY") || "").trim();
const RESEND_FROM_EMAIL = (Deno.env.get("RESEND_FROM_EMAIL") || "").trim();
const BREVO_API_KEY = (Deno.env.get("BREVO_API_KEY") || "").trim();
const BREVO_FROM_EMAIL = (Deno.env.get("BREVO_FROM_EMAIL") || "").trim();
const OTP_REPLY_TO_EMAIL = (Deno.env.get("OTP_REPLY_TO_EMAIL") || "").trim();
const OTP_SENDER_NAME = (Deno.env.get("OTP_SENDER_NAME") || "PreOrder Support").trim();

const OTP_EMAIL_ENV: OtpEmailEnv = {
  otpProvider: OTP_PROVIDER,
  resendApiKey: RESEND_API_KEY,
  resendFromEmail: RESEND_FROM_EMAIL,
  brevoApiKey: BREVO_API_KEY,
  brevoFromEmail: BREVO_FROM_EMAIL,
  gmailWebhookUrl: GMAIL_OTP_WEBHOOK_URL,
  gmailWebhookSecret: GMAIL_OTP_WEBHOOK_SECRET,
  replyToEmail: OTP_REPLY_TO_EMAIL,
  senderName: OTP_SENDER_NAME,
};
const ALLOWED_ORIGINS = (
  Deno.env.get("ALLOWED_ORIGINS") ||
  "https://myshop-preorder.web.app,https://myshop-preorder.firebaseapp.com,https://namfon-shop.web.app,https://namfon-shop.firebaseapp.com,https://*.lao-preoder.pages.dev,https://*.lao-preoder-shop.pages.dev,http://localhost:3000,http://127.0.0.1:3000"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const SESSION_TTL_SEC = 30 * 24 * 60 * 60;
const DEMO_SHOP_SLUG = "demo_shop";
const DEMO_SHOP_PHONE = "2099990000";
const DEMO_SHOP_PIN = "123456";
const DEMO_SHOP_NAME = "ຮ້ານທົດລອງ (Demo)";
const DEMO_OWNER_NAME = "Demo Shop";
const DEMO_SHOP_EMAIL = "demo@preorder.app";
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;
const PRIMARY_ADMIN_PHONE = "2055796816";
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_MAX_SENDS_PER_HOUR = 5;
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const RESERVED_SHOP_SLUGS = new Set([
  "namfon",
  "admin",
  "api",
  "register",
  "login",
  "storefront",
  "shop-manager",
  "orders",
  "shipping",
  "order-items",
  "agent",
  "stock",
  "public",
  "system",
  "root",
]);

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  for (const pattern of ALLOWED_ORIGINS) {
    if (pattern === origin) return true;
    if (pattern.startsWith("https://*.")) {
      const suffixHost = pattern.slice("https://*.".length).toLowerCase();
      const parts = suffixHost.split(".").filter(Boolean);
      if (parts.length >= 3 && parsedOrigin.protocol === "https:") {
        const host = parsedOrigin.hostname.toLowerCase();
        if (host === suffixHost || host.endsWith(`.${suffixHost}`)) {
          return true;
        }
      }
    }
  }
  return false;
}

function corsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  const allowed = isOriginAllowed(origin) ? origin : ALLOWED_ORIGINS[0] || "*";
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

function formatPhoneWithZero(raw: string): string {
  const digits = cleanPhone(raw);
  if (/^20\d{8}$/.test(digits)) {
    return `0${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6)}`;
  }
  if (/^30\d{7,8}$/.test(digits)) {
    return `0${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
  }
  return digits ? `0${digits}` : "";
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

function normalizeEmail(raw: string): string {
  return String(raw || "").trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function normalizeSecret(raw: string): string {
  return String(raw || "").trim();
}

function isValidNewPassword(raw: string): boolean {
  const s = normalizeSecret(raw);
  return s.length >= 6 && s.length <= 64 && !/\s/.test(s);
}

function isValidPinOrPasswordUpdate(raw: string): boolean {
  const s = normalizeSecret(raw);
  if (/^\d{4,6}$/.test(s)) return true;
  return isValidNewPassword(s);
}

function generateRandomHex(bytesLen: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(bytesLen));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const BASE62_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function generateRandomBase62(length: number): string {
  let out = "";
  const buf = new Uint8Array(length * 2);
  while (out.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < length; i++) {
      if (buf[i] < 248) {
        out += BASE62_ALPHABET[buf[i] % 62];
      }
    }
  }
  return out;
}

function decodeShortCodeToHexPrefix(shortCode: string): string | null {
  const clean = String(shortCode || "").trim();
  if (!/^[0-9a-zA-Z]{10}$/.test(clean)) return null;
  let val = 0n;
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE62_ALPHABET.indexOf(clean[i]);
    if (idx < 0) return null;
    val = val * 62n + BigInt(idx);
  }
  if (val < 0n || val >= (1n << 56n)) return null;
  return val.toString(16).padStart(14, "0");
}

function isValidInviteTokenFormat(token: string): boolean {
  const clean = String(token || "").trim();
  return /^[0-9a-zA-Z]{8,24}$/.test(clean) || /^inv_[0-9a-fA-F]{16,64}$/.test(clean);
}

function generateOtpCode(): string {
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return String(buf[0] % 1_000_000).padStart(6, "0");
}

async function hashOtpCode(
  email: string,
  purpose: "register_invite" | "forgot_password",
  inviteToken: string,
  code: string
): Promise<string> {
  return sha256Hex(`${JWT_SECRET}:otp:${purpose}:${email}:${inviteToken}:${code}`);
}

function sanitizeInviteSlug(rawSlug: string, shopName: string, phone: string): string {
  const baseInput = rawSlug.trim() || shopName.trim();
  let slug = baseInput
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  if (slug.length < 3 || RESERVED_SHOP_SLUGS.has(slug)) {
    slug = `shop_${phone.slice(-6)}`;
  }
  return slug;
}

function formatInviteRow(row: any) {
  const isExpired =
    row.status === "pending" && row.expires_at && new Date(row.expires_at).getTime() <= Date.now();
  return {
    token: row.token,
    note: row.note || "",
    allowStorefront: Boolean(row.allow_storefront),
    allowChatRoom: Boolean(row.allow_chat_room),
    allowStockCatalog: Boolean(row.allow_stock_catalog),
    dbLimitMb: Number(row.db_limit_mb || 50),
    imgLimitMb: Number(row.img_limit_mb || 100),
    excessFeeLak: Number(row.excess_fee_lak || 0),
    monthlyOrderLimit: Math.max(0, Number(row.monthly_order_limit || 0)),
    monthlyPriceLak: Math.max(0, Number(row.monthly_price_lak || 0)),
    status: isExpired ? "expired" : row.status,
    expiresAt: row.expires_at,
    usedByEmail: row.used_by_email || "",
    usedByPhone: row.used_by_phone || "",
    usedShopSlug: row.used_shop_slug || "",
    usedAt: row.used_at || null,
    createdAt: row.created_at,
  };
}

async function sendOtpEmail(params: {
  to: string;
  code: string;
  purpose: OtpPurpose;
}) {
  return sendOtpEmailWithProviders({
    to: params.to,
    code: params.code,
    purpose: params.purpose,
    appName: "PreOrder",
    expireMinutes: Math.round(OTP_TTL_MS / 60_000),
    env: OTP_EMAIL_ENV,
  });
}

function sanitizeOwnerResponse(row: any) {
  return {
    phone: row.phone,
    email: row.email || "",
    ownerName: row.owner_name || "",
    shopName: row.shop_name,
    shopSlug: row.shop_slug,
    pinHash: "",
    createdAt: row.created_at,
    allowStorefront: row.shop_slug === "namfon" ? true : Boolean(row.allow_storefront),
    allowChatRoom: row.shop_slug === "namfon" ? true : Boolean(row.allow_chat_room),
    allowStockCatalog: row.shop_slug === "namfon" ? true : Boolean(row.allow_stock_catalog),
    dbLimitMb: row.db_limit_mb,
    imgLimitMb: row.img_limit_mb,
    excessFeeLak: Number(row.excess_fee_lak || 0),
    monthlyOrderLimit: row.shop_slug === "namfon" ? 0 : Math.max(0, Number(row.monthly_order_limit || 0)),
    monthlyPriceLak: row.shop_slug === "namfon" ? 0 : Math.max(0, Number(row.monthly_price_lak || 0)),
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

    // ── 1. Admin / Staff Login (supports Phone or Gmail + Password or legacy PIN) ──
    if (action === "login_admin") {
      const rawIdentifier = String(body?.identifier ?? body?.phone ?? "").trim();
      const isEmailLogin = rawIdentifier.includes("@");
      const emailLookup = isEmailLogin ? normalizeEmail(rawIdentifier) : "";
      const phone = isEmailLogin ? "" : cleanPhone(rawIdentifier);
      const secret = normalizeSecret(String(body?.password ?? body?.pin ?? ""));

      if ((isEmailLogin && !isValidEmail(emailLookup)) || (!isEmailLogin && phone.length < 8) || secret.length < 4 || secret.length > 64) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ເບີໂທ ຫຼື ອີເມວ ແລະ ລະຫັດຜ່ານໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }

      const expectedShopSlug = String(body?.expectedShopSlug || "").trim().toLowerCase();
      const rateKey = isEmailLogin ? `admin_email:${emailLookup}` : `admin:${phone}`;
      const rl = await checkAndBumpRateLimit(rateKey);
      if (rl.locked) {
        return json({ ok: false, error: `ໃສ່ລະຫັດຜິດເກີນກຳນົດ ກະລຸນາລໍຖ້າ ${rl.retrySec} ວິນາທີ` }, 429, req);
      }

      // Check shop_accounts first (by email or phone)
      const ownerQuery = isEmailLogin
        ? supabase.from("shop_accounts").select("*").ilike("email", emailLookup).maybeSingle()
        : supabase.from("shop_accounts").select("*").eq("phone", phone).maybeSingle();
      const { data: owner } = await ownerQuery;

      if (owner) {
        if (expectedShopSlug && String(owner.shop_slug || "").toLowerCase() !== expectedShopSlug) {
          return json({ ok: false, error: "ເບີໂທ ຫຼື ອີເມວນີ້ບໍ່ກົງກັບຮ້ານຄ້າຂອງລິ້ງນີ້" }, 403, req);
        }
        const res = await verifyStoredPin(secret, owner.pin_hash, [`preorder_salt_${owner.phone}_`, "preorder_salt_"]);
        if (!res.valid) {
          const fail = await recordFailedAttempt(rateKey);
          return json({
            ok: false,
            error: fail.locked
              ? `ໃສ່ລະຫັດຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
              : `ລະຫັດຜ່ານ ຫຼື PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
          }, fail.locked ? 429 : 401, req);
        }
        await checkAndBumpRateLimit(rateKey, true);
        if (res.needsUpgrade) {
          const upgraded = await hashPinPbkdf2(secret);
          await supabase.from("shop_accounts").update({ pin_hash: upgraded, updated_at: new Date().toISOString() }).eq("phone", owner.phone);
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

      // Check staff_accounts (phone login only)
      if (!isEmailLogin) {
        const { data: staff } = await supabase.from("staff_accounts").select("*").eq("phone", phone).maybeSingle();
        if (staff) {
          if (expectedShopSlug && String(staff.shop_slug || "").toLowerCase() !== expectedShopSlug) {
            return json({ ok: false, error: "ເບີໂທນີ້ບໍ່ກົງກັບຮ້ານຄ້າຂອງລິ້ງນີ້" }, 403, req);
          }
          if (staff.status === "paused") {
            return json({ ok: false, error: "ບັນຊີພະນັກງານນີ້ຖືກລະງັບຊົ່ວຄາວ ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ" }, 403, req);
          }
          const res = await verifyStoredPin(secret, staff.pin_hash, [`staff_salt_${phone}_`, `preorder_salt_${phone}_`, "preorder_salt_"]);
          if (!res.valid) {
            const fail = await recordFailedAttempt(rateKey);
            return json({
              ok: false,
              error: fail.locked
                ? `ໃສ່ລະຫັດຜິດ ${MAX_ATTEMPTS} ຄັ້ງ ກະລຸນາລໍຖ້າ ${fail.retrySec} ວິນາທີ`
                : `ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${fail.attemptsLeft} ຄັ້ງ)`,
            }, fail.locked ? 429 : 401, req);
          }
          await checkAndBumpRateLimit(rateKey, true);
          if (res.needsUpgrade) {
            const upgraded = await hashPinPbkdf2(secret);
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
      }

      await recordFailedAttempt(rateKey);
      return json({
        ok: false,
        error: isEmailLogin
          ? "ບໍ່ພົບອີເມວນີ້ໃນລະບົບ ກະລຸນາກວດສອບອີກຄັ້ງ"
          : "ບໍ່ພົບເບີໂທລະສັບນີ້ໃນລະບົບ ກະລຸນາຕິດຕໍ່ແອັດມິນ",
      }, 401, req);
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

    // ── 3. Change PIN or Password (Authenticated Owner) ─────────────────────
    if (action === "change_pin") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role)) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const oldPin = normalizeSecret(String(body?.oldPin || ""));
      const newPin = normalizeSecret(String(body?.newPin || ""));
      if (!isValidPinOrPasswordUpdate(newPin)) {
        return json({ ok: false, error: "ລະຫັດໃໝ່ຕ້ອງເປັນ PIN 4-6 ຕົວເລກ ຫຼື ລະຫັດຜ່ານຢ່າງໜ້ອຍ 6 ຕົວອັກສອນ" }, 400, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("phone", claims.phone).maybeSingle();
      if (!owner) return json({ ok: false, error: "Account not found" }, 404, req);
      if (owner.shop_slug === DEMO_SHOP_SLUG) {
        return json({ ok: false, error: "ບັນຊີທົດລອງ (Demo) ບໍ່ອະນຸຍາດໃຫ້ປ່ຽນລະຫັດຜ່ານ" }, 403, req);
      }
      const check = await verifyStoredPin(oldPin, owner.pin_hash, [`preorder_salt_${owner.phone}_`, "preorder_salt_"]);
      if (!check.valid) return json({ ok: false, error: "ລະຫັດຜ່ານ/PIN ປັດຈຸບັນບໍ່ຖືກຕ້ອງ" }, 401, req);
      const nextHash = await hashPinPbkdf2(newPin);
      await supabase.from("shop_accounts").update({ pin_hash: nextHash, updated_at: new Date().toISOString() }).eq("phone", owner.phone);
      return json({ ok: true, message: "ປ່ຽນລະຫັດສຳເລັດຮຽບຮ້ອຍແລ້ວ!" }, 200, req);
    }

    // ── 3b. Change Phone (Authenticated Owner) ──────────────────────────────
    if (action === "change_phone") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role)) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const newPhone = cleanPhone(String(body?.newPhone || ""));
      const currentPin = normalizeSecret(String(body?.currentPin || ""));
      if (newPhone.length < 8) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ເບີໂທລະສັບໃໝ່ໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)" }, 400, req);
      }
      if (newPhone === cleanPhone(String(claims.phone || ""))) {
        return json({ ok: false, error: "ເບີໂທໃໝ່ຄືກັບເບີໂທເດີມ" }, 400, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("*").eq("phone", claims.phone).maybeSingle();
      if (!owner) return json({ ok: false, error: "Account not found" }, 404, req);
      if (owner.shop_slug === DEMO_SHOP_SLUG) {
        return json({ ok: false, error: "ບັນຊີທົດລອງ (Demo) ບໍ່ອະນຸຍາດໃຫ້ປ່ຽນເບີໂທ" }, 403, req);
      }
      const check = await verifyStoredPin(currentPin, owner.pin_hash, [`preorder_salt_${owner.phone}_`, "preorder_salt_"]);
      if (!check.valid) return json({ ok: false, error: "ລະຫັດຜ່ານ/PIN ປັດຈຸບັນບໍ່ຖືກຕ້ອງ" }, 401, req);
      const { data: conflict } = await supabase.from("shop_accounts").select("phone").eq("phone", newPhone).maybeSingle();
      const { data: staffConflict } = await supabase.from("staff_accounts").select("id").eq("phone", newPhone).maybeSingle();
      if (conflict || staffConflict) {
        return json({ ok: false, error: "ເບີໂທໃໝ່ນີ້ມີໃນລະບົບແລ້ວ ກະລຸນາໃຊ້ເບີອື່ນ" }, 409, req);
      }
      const nowIso = new Date().toISOString();
      const formattedNewPhone = formatPhoneWithZero(newPhone) || newPhone;
      const isNamfonShop = owner.shop_slug === "namfon";

      const { error: updErr } = await supabase
        .from("shop_accounts")
        .update({ phone: newPhone, updated_at: nowIso })
        .eq("phone", owner.phone);
      if (updErr) return json({ ok: false, error: "ບໍ່ສາມາດປ່ຽນເບີໂທໄດ້" }, 500, req);

      // Keep public_shop_profiles synced (upsert so missing rows are also created)
      const { data: existingProf } = await supabase
        .from("public_shop_profiles")
        .select("shop_id")
        .eq("shop_id", owner.shop_slug)
        .maybeSingle();
      if (existingProf) {
        await supabase
          .from("public_shop_profiles")
          .update({ shop_phone: newPhone, updated_at: nowIso })
          .eq("shop_id", owner.shop_slug);
      } else {
        await supabase.from("public_shop_profiles").insert({
          shop_id: owner.shop_slug,
          shop_name: owner.shop_name || "PreOrder",
          shop_phone: newPhone,
          allow_storefront: isNamfonShop ? true : Boolean(owner.allow_storefront),
          allow_stock_catalog: isNamfonShop ? true : Boolean(owner.allow_stock_catalog),
          updated_at: nowIso,
        });
      }

      // Keep ___SYSTEM_SETTINGS* notes synced so Home, Bills, and Public Links never show old phone
      const settingTitles = isNamfonShop
        ? ["___SYSTEM_SETTINGS___", "___SYSTEM_SETTINGS_namfon___", "___SYSTEM_SETTINGS_2055796816___"]
        : [`___SYSTEM_SETTINGS_${owner.shop_slug}___`];
      for (const settingTitle of settingTitles) {
        const { data: noteRow } = await supabase
          .from("notes")
          .select("id, content")
          .eq("title", settingTitle)
          .maybeSingle();
        if (noteRow) {
          let obj: Record<string, unknown> = {};
          if (noteRow.content) {
            try {
              obj = JSON.parse(noteRow.content) || {};
            } catch {}
          }
          obj.shopPhone = formattedNewPhone;
          if ("phone" in obj) delete obj.phone;
          obj.updatedAt = nowIso;
          await supabase
            .from("notes")
            .update({ content: JSON.stringify(obj) })
            .eq("id", noteRow.id);
        }
      }

      // Keep storefront_settings synced if a row exists for this shop
      const sfIds = isNamfonShop ? ["namfon", "2055796816", "main_settings"] : [owner.shop_slug];
      await supabase
        .from("storefront_settings")
        .update({ shop_phone: formattedNewPhone, updated_at: nowIso })
        .in("id", sfIds);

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
          monthlyOrderLimit: isPrimary ? 0 : Math.max(0, Number(owner?.monthly_order_limit || 0)),
          monthlyPriceLak: isPrimary ? 0 : Math.max(0, Number(owner?.monthly_price_lak || 0)),
          isPrimary,
        },
      }, 200, req);
    }

    if (action === "shop_monthly_order_stats") {
      const claims = await verifyJwt(req);
      if (!claims || !claims.shop_id) return json({ ok: false, error: "Unauthorized" }, 401, req);
      const isPrimary = claims.app_role === "primary_admin" || claims.origin_role === "primary_admin";
      const requestedSlug = String(body?.shopSlug || claims.shop_id || "namfon")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "");
      const targetSlug = isPrimary && requestedSlug ? requestedSlug : String(claims.shop_id).toLowerCase();

      // Current date in Asia/Vientiane (UTC+7)
      const nowLaos = new Date(Date.now() + 7 * 60 * 60_000);
      const year = nowLaos.getUTCFullYear();
      const month = nowLaos.getUTCMonth() + 1;
      const todayDay = nowLaos.getUTCDate();
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const mm = String(month).padStart(2, "0");
      const monthPrefix = `${year}-${mm}-`;
      const monthStartIso = `${year}-${mm}-01`;
      const nextYear = month === 12 ? year + 1 : year;
      const nextMonth = month === 12 ? 1 : month + 1;
      const nextMonthStartIso = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`;

      let query = supabase
        .from("orders")
        .select("order_date, created_at, status")
        .gte("created_at", `${monthStartIso}T00:00:00+07:00`)
        .lt("created_at", `${nextMonthStartIso}T00:00:00+07:00`);
      if (targetSlug === "namfon") {
        query = query.or("shop_id.eq.namfon,shop_id.eq.2055796816,shop_id.eq.02055796816,shop_id.is.null");
      } else {
        query = query.eq("shop_id", targetSlug);
      }
      const { data: rows, error } = await query.limit(5000);
      if (error) return json({ ok: false, error: "Failed to load monthly stats" }, 500, req);

      const dailyCounts: Record<number, number> = {};
      let monthOrders = 0;
      for (const r of rows || []) {
        if (String(r?.status || "").trim() === "ຍົກເລີກອໍເດີ") continue;
        let dayNum = 0;
        const od = String(r?.order_date || "").trim();
        if (od.startsWith(monthPrefix)) {
          dayNum = Number(od.slice(8, 10)) || 0;
        }
        if (dayNum < 1 || dayNum > daysInMonth) {
          const ct = r?.created_at ? new Date(new Date(r.created_at).getTime() + 7 * 60 * 60_000) : null;
          if (ct && !Number.isNaN(ct.getTime()) && ct.getUTCFullYear() === year && ct.getUTCMonth() + 1 === month) {
            dayNum = ct.getUTCDate();
          }
        }
        if (dayNum >= 1 && dayNum <= daysInMonth) {
          dailyCounts[dayNum] = (dailyCounts[dayNum] || 0) + 1;
          monthOrders += 1;
        }
      }
      const todayOrders = dailyCounts[todayDay] || 0;
      return json(
        {
          ok: true,
          shopSlug: targetSlug,
          year,
          month,
          todayDay,
          daysInMonth,
          todayOrders,
          monthOrders,
          dailyCounts,
        },
        200,
        req
      );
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

    if (action === "check_stock_catalog_allowed") {
      const slug = String(body?.shopSlug || "namfon").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
      if (!slug || slug === "namfon" || slug === "main_settings" || slug === "2055796816" || slug === "02055796816") {
        return json({ ok: true, allowed: true }, 200, req);
      }
      const { data: owner } = await supabase.from("shop_accounts").select("allow_stock_catalog").eq("shop_slug", slug).maybeSingle();
      if (owner && typeof owner.allow_stock_catalog === "boolean") {
        return json({ ok: true, allowed: owner.allow_stock_catalog }, 200, req);
      }
      const { data: prof } = await supabase.from("public_shop_profiles").select("allow_stock_catalog").eq("shop_id", slug).maybeSingle();
      return json({ ok: true, allowed: prof?.allow_stock_catalog === true }, 200, req);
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
    if (
      [
        "list_shops",
        "create_shop",
        "admin_reset_pin",
        "admin_toggle_flag",
        "admin_update_quota",
        "delete_shop",
        "impersonate_shop",
        "return_primary",
        "create_shop_invite",
        "list_shop_invites",
        "revoke_shop_invite",
        "admin_otp_email_status",
        "admin_test_otp_email",
        "setup_or_reset_demo_shop",
      ].includes(action)
    ) {
      const claims = await verifyJwt(req);
      const isPrimary = claims && (claims.app_role === "primary_admin" || claims.origin_role === "primary_admin");
      if (!isPrimary) return json({ ok: false, error: "Forbidden" }, 403, req);

      if (action === "list_shops") {
        const { data } = await supabase.from("shop_accounts").select("*").order("created_at", { ascending: false });
        return json({ ok: true, accounts: (data || []).map(sanitizeOwnerResponse) }, 200, req);
      }
      if (action === "list_shop_invites") {
        const { data, error } = await supabase
          .from("shop_invites")
          .select("*")
          .neq("status", "revoked")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) {
          return json({ ok: false, error: "ຍັງບໍ່ພົບຕາຕະລາງ shop_invites ກະລຸນາຣັນ SQL Migration ກ່ອນ" }, 500, req);
        }
        return json({ ok: true, invites: (data || []).map(formatInviteRow) }, 200, req);
      }
      if (action === "create_shop_invite") {
        const note = String(body?.note || "").trim().slice(0, 120);
        const expiresInHours = Math.min(720, Math.max(1, Number(body?.expiresInHours) || 72));
        const token = generateRandomBase62(10);
        const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000).toISOString();
        const { data: inserted, error } = await supabase
          .from("shop_invites")
          .insert({
            token,
            note,
            allow_storefront: Boolean(body?.allowStorefront),
            allow_chat_room: Boolean(body?.allowChatRoom),
            allow_stock_catalog: Boolean(body?.allowStockCatalog),
            db_limit_mb: Math.max(1, Number(body?.dbLimitMb) || 50),
            img_limit_mb: Math.max(1, Number(body?.imgLimitMb) || 100),
            excess_fee_lak: Math.max(0, Number(body?.excessFeeLak ?? 50000)),
            monthly_order_limit: Math.max(0, Math.round(Number(body?.monthlyOrderLimit) || 0)),
            monthly_price_lak: Math.max(0, Number(body?.monthlyPriceLak) || 0),
            status: "pending",
            expires_at: expiresAt,
            created_by: String(claims.phone || PRIMARY_ADMIN_PHONE),
          })
          .select("*")
          .single();
        if (error || !inserted) {
          return json({ ok: false, error: "ສ້າງລິ້ງເຊີນບໍ່ສຳເລັດ ກະລຸນາກວດສອບວ່າໄດ້ຣັນ SQL Migration ແລ້ວ" }, 500, req);
        }
        return json({ ok: true, invite: formatInviteRow(inserted) }, 200, req);
      }
      if (action === "revoke_shop_invite") {
        const token = String(body?.token || "").trim();
        if (!token) return json({ ok: false, error: "Missing invite token" }, 400, req);
        const { data: deleted, error } = await supabase
          .from("shop_invites")
          .delete()
          .eq("token", token)
          .neq("status", "used")
          .select("*")
          .maybeSingle();
        if (error) return json({ ok: false, error: "ຍົກເລີກລິ້ງບໍ່ສຳເລັດ" }, 500, req);
        if (!deleted) return json({ ok: false, error: "ລິ້ງນີ້ຖືກໃຊ້ງານແລ້ວ ຫຼື ຖືກລຶບໄປແລ້ວ" }, 409, req);
        return json({ ok: true, deletedToken: token }, 200, req);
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
        const pin = normalizeSecret(String(body?.pin || ""));
        const shopName = String(body?.shopName || "").trim();
        const slug = String(body?.shopSlug || "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") || `shop_${phone.slice(-6)}`;
        if (phone.length < 8 || !isValidPinOrPasswordUpdate(pin) || !shopName) {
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
          allow_stock_catalog: Boolean(body?.allowStockCatalog),
          db_limit_mb: Math.max(1, Number(body?.dbLimitMb) || 50),
          img_limit_mb: Math.max(1, Number(body?.imgLimitMb) || 100),
          excess_fee_lak: Math.max(0, Number(body?.excessFeeLak ?? 50000)),
          monthly_order_limit: Math.max(0, Math.round(Number(body?.monthlyOrderLimit) || 0)),
          monthly_price_lak: Math.max(0, Number(body?.monthlyPriceLak) || 0),
        }).select("*").single();
        if (error) return json({ ok: false, error: "ເບີໂທ ຫຼື ລະຫັດຮ້ານນີ້ມີໃນລະບົບແລ້ວ" }, 409, req);
        await supabase.from("public_shop_profiles").upsert({
          shop_id: slug,
          shop_name: shopName,
          shop_phone: phone,
          allow_storefront: Boolean(body?.allowStorefront),
          allow_stock_catalog: Boolean(body?.allowStockCatalog),
        });
        return json({ ok: true, account: sanitizeOwnerResponse(inserted) }, 200, req);
      }
      if (action === "admin_reset_pin") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        const newPin = normalizeSecret(String(body?.newPin || ""));
        if (!isValidPinOrPasswordUpdate(newPin)) return json({ ok: false, error: "ລະຫັດຕ້ອງເປັນ PIN 4-6 ຕົວ ຫຼື ລະຫັດຜ່ານ ≥ 6 ຕົວ" }, 400, req);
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
        if (typeof body?.allowStockCatalog === "boolean") patch.allow_stock_catalog = body.allowStockCatalog;
        const { data: updated, error } = await supabase.from("shop_accounts").update(patch).eq("phone", targetPhone).select("*").single();
        if (error) return json({ ok: false, error: "Update failed" }, 400, req);
        const profilePatch: Record<string, unknown> = {};
        if (typeof body?.allowStorefront === "boolean") profilePatch.allow_storefront = body.allowStorefront;
        if (typeof body?.allowStockCatalog === "boolean") profilePatch.allow_stock_catalog = body.allowStockCatalog;
        if (Object.keys(profilePatch).length > 0) {
          await supabase.from("public_shop_profiles").upsert({
            shop_id: updated.shop_slug,
            shop_name: updated.shop_name,
            shop_phone: updated.phone,
            ...profilePatch,
          });
        }
        return json({ ok: true, account: sanitizeOwnerResponse(updated) }, 200, req);
      }
      if (action === "admin_update_quota") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        const patch: Record<string, unknown> = {
          db_limit_mb: Math.max(1, Number(body?.dbLimitMb) || 50),
          img_limit_mb: Math.max(1, Number(body?.imgLimitMb) || 100),
          excess_fee_lak: Math.max(0, Number(body?.excessFeeLak) || 0),
          updated_at: new Date().toISOString(),
        };
        if (body?.monthlyOrderLimit !== undefined) {
          patch.monthly_order_limit = Math.max(0, Math.round(Number(body.monthlyOrderLimit) || 0));
        }
        if (body?.monthlyPriceLak !== undefined) {
          patch.monthly_price_lak = Math.max(0, Number(body.monthlyPriceLak) || 0);
        }
        const { error } = await supabase.from("shop_accounts").update(patch).eq("phone", targetPhone);
        if (error) return json({ ok: false, error: "Update quota failed" }, 400, req);
        return json({ ok: true }, 200, req);
      }
      if (action === "delete_shop") {
        const targetPhone = cleanPhone(String(body?.targetPhone || ""));
        if (targetPhone === PRIMARY_ADMIN_PHONE) return json({ ok: false, error: "Cannot delete primary admin" }, 400, req);
        if (targetPhone === DEMO_SHOP_PHONE) {
          return json({ ok: false, error: "ບໍ່ສາມາດລຶບບັນຊີທົດລອງ (Demo) ໄດ້ — ໃຊ້ປຸ່ມຣີເຊັດຂໍ້ມູນແທນ" }, 400, req);
        }
        await supabase.from("shop_accounts").delete().eq("phone", targetPhone);
        return json({ ok: true }, 200, req);
      }
      if (action === "setup_or_reset_demo_shop") {
        const nowIso = new Date().toISOString();
        const vientianeDate = new Date(Date.now() + 7 * 60 * 60_000).toISOString().slice(0, 10);
        const yesterdayDate = new Date(Date.now() + 7 * 60 * 60_000 - 24 * 60 * 60_000).toISOString().slice(0, 10);
        const demoPinHash = await hashPinPbkdf2(DEMO_SHOP_PIN);

        // 1. Upsert protected Demo Shop account (never touches any other shop)
        const { data: existingDemo } = await supabase
          .from("shop_accounts")
          .select("*")
          .or(`shop_slug.eq.${DEMO_SHOP_SLUG},phone.eq.${DEMO_SHOP_PHONE}`)
          .limit(1)
          .maybeSingle();

        let demoAccountRow: any = null;
        if (existingDemo) {
          const { data: updatedDemo, error: updDemoErr } = await supabase
            .from("shop_accounts")
            .update({
              phone: DEMO_SHOP_PHONE,
              shop_slug: DEMO_SHOP_SLUG,
              shop_name: DEMO_SHOP_NAME,
              owner_name: DEMO_OWNER_NAME,
              email: DEMO_SHOP_EMAIL,
              pin_hash: demoPinHash,
              app_role: "shop_owner",
              allow_storefront: true,
              allow_stock_catalog: true,
              allow_chat_room: false,
              db_limit_mb: 50,
              img_limit_mb: 100,
              excess_fee_lak: 0,
              monthly_order_limit: 0,
              monthly_price_lak: 0,
              updated_at: nowIso,
            })
            .eq("shop_slug", existingDemo.shop_slug)
            .select("*")
            .single();
          if (updDemoErr || !updatedDemo) {
            return json({ ok: false, error: "ອັບເດດບັນຊີ Demo ບໍ່ສຳເລັດ" }, 500, req);
          }
          demoAccountRow = updatedDemo;
        } else {
          const { data: insertedDemo, error: insDemoErr } = await supabase
            .from("shop_accounts")
            .insert({
              phone: DEMO_SHOP_PHONE,
              shop_slug: DEMO_SHOP_SLUG,
              shop_name: DEMO_SHOP_NAME,
              owner_name: DEMO_OWNER_NAME,
              email: DEMO_SHOP_EMAIL,
              pin_hash: demoPinHash,
              app_role: "shop_owner",
              allow_storefront: true,
              allow_stock_catalog: true,
              allow_chat_room: false,
              db_limit_mb: 50,
              img_limit_mb: 100,
              excess_fee_lak: 0,
              monthly_order_limit: 0,
              monthly_price_lak: 0,
              created_at: nowIso,
              updated_at: nowIso,
            })
            .select("*")
            .single();
          if (insDemoErr || !insertedDemo) {
            return json({ ok: false, error: "ສ້າງບັນຊີ Demo ບໍ່ສຳເລັດ" }, 500, req);
          }
          demoAccountRow = insertedDemo;
        }

        // 2. Sync public_shop_profiles & storefront_settings for demo_shop
        await supabase.from("public_shop_profiles").upsert(
          {
            shop_id: DEMO_SHOP_SLUG,
            shop_name: DEMO_SHOP_NAME,
            shop_phone: DEMO_SHOP_PHONE,
            allow_storefront: true,
            allow_stock_catalog: true,
            updated_at: nowIso,
          },
          { onConflict: "shop_id" }
        );
        await supabase.from("storefront_settings").upsert(
          {
            id: DEMO_SHOP_SLUG,
            shop_name: DEMO_SHOP_NAME,
            shop_phone: "020 9999 0000",
            shop_notice: "ຍິນດີຕ້ອນຮັບສູ່ຮ້ານທົດລອງ (Demo) — ສາມາດທົດລອງສັ່ງຊື້ໄດ້ເລີຍ!",
            updated_at: nowIso,
          },
          { onConflict: "id" }
        );

        // 3. Wipe ONLY demo_shop operational tables
        for (const tbl of ["orders", "storefront_orders", "stocks", "wallets", "transactions", "notes"]) {
          await supabase.from(tbl).delete().eq("shop_id", DEMO_SHOP_SLUG);
        }
        await supabase.from("notes").delete().eq("title", `___SYSTEM_SETTINGS_${DEMO_SHOP_SLUG}___`);

        // 4. Seed clean, realistic sample data for demo_shop
        const walletId = crypto.randomUUID();
        const seededWallets = [
          {
            id: walletId,
            shop_id: DEMO_SHOP_SLUG,
            name: "ກະເປົາຫຼັກ (Demo)",
            type: "company",
            share_percent: 100,
            created_at: nowIso,
          },
        ];
        await supabase.from("wallets").insert(seededWallets);

        const seededStocks = [
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: "ເສື້ອຢືດ Oversize (ສີຂາວ)",
            quantity: 15,
            cost_price: 45000,
            selling_price: 89000,
            image_url: "",
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK# ພ້ອມສົ່ງ`,
            created_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: "ກະເປົາສະພາຍຂ້າງ Minimal",
            quantity: 8,
            cost_price: 85000,
            selling_price: 159000,
            image_url: "",
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK# ສິນຄ້າຂາຍດີ`,
            created_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            item_name: "ຄຣີມກັນແດດ SPF50+",
            quantity: 20,
            cost_price: 55000,
            selling_price: 99000,
            image_url: "",
            notes: `[SHOP:${DEMO_SHOP_SLUG}] #INSTOCK#`,
            created_at: nowIso,
          },
        ];
        await supabase.from("stocks").insert(seededStocks);

        const seededOrders = [
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: "ນາງ ມະລິ (ຕົວຢ່າງ)",
            phone: "2055112233",
            customer_phone: "2055112233",
            product_name: "ເສື້ອຢືດ Oversize (ສີຂາວ)",
            size: "M",
            price: 89000,
            total_sales: 89000,
            total_cost: 45000,
            total_profit: 44000,
            deposit: 20000,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: "ປາຍທາງ (COD)",
            status: "ເຄື່ອງມາຮອດແລ້ວ",
            order_date: yesterdayDate,
            wallet: "ກະເປົາຫຼັກ (Demo)",
            transport: "ອານຸສິດ",
            village: "ໂພນສະຫວັນ",
            district: "ໄຊເສດຖາ",
            province: "ນະຄອນຫຼວງວຽງຈັນ",
            image_url: "",
            is_pre_order: false,
            ordered_by: "Demo Shop",
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: "ເສື້ອຢືດ Oversize (ສີຂາວ)",
                price: 89000,
                cost: 45000,
                qty: 1,
                description: "ໄຊ້ M",
                imageUrl: "",
                status: "ເຄື່ອງມາຮອດແລ້ວ",
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: "ທ້າວ ສົມຊາຍ (ຕົວຢ່າງ)",
            phone: "2099223344",
            customer_phone: "2099223344",
            product_name: "ກະເປົາສະພາຍຂ້າງ Minimal",
            size: "",
            price: 159000,
            total_sales: 159000,
            total_cost: 85000,
            total_profit: 74000,
            deposit: 0,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: "ປາຍທາງ (COD)",
            status: "ຮັບອໍເດີແລ້ວ",
            order_date: vientianeDate,
            wallet: "ກະເປົາຫຼັກ (Demo)",
            transport: "ຮຸ່ງອາລຸນ",
            village: "ດົງໂດກ",
            district: "ໄຊທານີ",
            province: "ນະຄອນຫຼວງວຽງຈັນ",
            image_url: "",
            is_pre_order: false,
            ordered_by: "Demo Shop",
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: "ກະເປົາສະພາຍຂ້າງ Minimal",
                price: 159000,
                cost: 85000,
                qty: 1,
                description: "ສີດຳ",
                imageUrl: "",
                status: "ຮັບອໍເດີແລ້ວ",
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
          {
            id: crypto.randomUUID(),
            shop_id: DEMO_SHOP_SLUG,
            customer_name: "ນາງ ພອນທິບ (ຕົວຢ່າງ)",
            phone: "2077334455",
            customer_phone: "2077334455",
            product_name: "ຄຣີມກັນແດດ SPF50+",
            size: "",
            price: 198000,
            total_sales: 198000,
            total_cost: 110000,
            total_profit: 88000,
            deposit: 198000,
            shipping_fee: 0,
            total_expenses: 0,
            expenses: [],
            payment_method: "ຈ່າຍແລ້ວ",
            status: "ກຽມສົ່ງເຄື່ອງ",
            order_date: vientianeDate,
            wallet: "ກະເປົາຫຼັກ (Demo)",
            transport: "ອານຸສິດ",
            village: "ທ່າຫຼວງ",
            district: "ຈັນທະບູລີ",
            province: "ນະຄອນຫຼວງວຽງຈັນ",
            image_url: "",
            is_pre_order: false,
            ordered_by: "Demo Shop",
            notes: `[SHOP:${DEMO_SHOP_SLUG}]`,
            public_token: generateRandomHex(16),
            items: [
              {
                name: "ຄຣີມກັນແດດ SPF50+",
                price: 99000,
                cost: 55000,
                qty: 2,
                description: "ແພັກຄູ່",
                imageUrl: "",
                status: "ກຽມສົ່ງເຄື່ອງ",
              },
            ],
            created_at: nowIso,
            updated_at: nowIso,
            status_updated_at: nowIso,
          },
        ];
        await supabase.from("orders").insert(seededOrders);

        return json(
          {
            ok: true,
            account: sanitizeOwnerResponse({ ...demoAccountRow, app_role: "shop_owner" }),
            seeded: {
              wallets: seededWallets,
              stocks: seededStocks,
              orders: seededOrders,
            },
            credentials: {
              shopSlug: DEMO_SHOP_SLUG,
              shopName: DEMO_SHOP_NAME,
              phone: DEMO_SHOP_PHONE,
              displayPhone: "020 9999 0000",
              pin: DEMO_SHOP_PIN,
            },
          },
          200,
          req
        );
      }
      if (action === "admin_otp_email_status") {
        const { providers, warnings } = resolveOtpProviderOrder(OTP_EMAIL_ENV);
        return json(
          {
            ok: true,
            activeProvider: providers[0] || null,
            fallbackProviders: providers.slice(1),
            configured: {
              resend: Boolean(RESEND_API_KEY),
              brevo: Boolean(BREVO_API_KEY && BREVO_FROM_EMAIL),
              gmailWebhook: Boolean(GMAIL_OTP_WEBHOOK_URL && GMAIL_OTP_WEBHOOK_SECRET),
              replyToConfigured: Boolean(OTP_REPLY_TO_EMAIL),
            },
            warnings,
          },
          200,
          req
        );
      }
      if (action === "admin_test_otp_email") {
        const to = normalizeEmail(String(body?.email || ""));
        if (!isValidEmail(to)) {
          return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວປາຍທາງໃຫ້ຖືກຕ້ອງ" }, 400, req);
        }
        const purpose: OtpPurpose = body?.purpose === "forgot_password" ? "forgot_password" : "register_invite";
        const testCode = generateOtpCode();
        const sendRes = await sendOtpEmail({ to, code: testCode, purpose });
        if (!sendRes.ok) {
          return json({ ok: false, error: sendRes.error || "ສົ່ງອີເມວທົດສອບບໍ່ສຳເລັດ" }, 502, req);
        }
        return json(
          {
            ok: true,
            provider: sendRes.provider,
            channel: sendRes.channel,
            refId: sendRes.refId,
          },
          200,
          req
        );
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
      if (origin && !isOriginAllowed(origin)) {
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
        const shortCode = String(body?.shortCode || "").trim();

        let orderRow: {
          id: string;
          shop_id?: string | null;
          status?: string | null;
          public_token?: string | null;
          notes?: string | null;
        } | null = null;

        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
          const { data: foundRow, error: ordErr } = await supabase
            .from("orders")
            .select("id, shop_id, status, public_token, notes")
            .eq("id", orderId)
            .maybeSingle();
          if (ordErr || !foundRow) {
            return json({ ok: false, error: "Order not found" }, 404, req);
          }
          if (
            providedToken &&
            foundRow.public_token &&
            !timingSafeEqualStr(providedToken, String(foundRow.public_token))
          ) {
            return json({ ok: false, error: "Invalid order token" }, 403, req);
          }
          orderRow = foundRow;
        } else if (shortCode) {
          const hexPrefix = decodeShortCodeToHexPrefix(shortCode);
          if (!hexPrefix) {
            return json({ ok: false, error: "Invalid order code" }, 400, req);
          }
          const { data: matches, error: ordErr } = await supabase
            .from("orders")
            .select("id, shop_id, status, public_token, notes")
            .ilike("public_token", `${hexPrefix}%`)
            .limit(2);
          if (ordErr || !matches || matches.length !== 1) {
            return json({ ok: false, error: "Order not found" }, 404, req);
          }
          orderRow = matches[0];
        } else {
          return json({ ok: false, error: "Invalid order ID" }, 400, req);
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

    // ── 7. Single-Use Shop Invite Registration & Forgot Password via Gmail OTP ──
    if (action === "check_shop_invite") {
      const inviteToken = String(body?.inviteToken || "").trim();
      if (!isValidInviteTokenFormat(inviteToken)) {
        return json({ ok: false, error: "ລິ້ງສະໝັກບໍ່ຖືກຕ້ອງ" }, 404, req);
      }
      const { data: invite } = await supabase
        .from("shop_invites")
        .select("*")
        .eq("token", inviteToken)
        .maybeSingle();
      if (!invite) {
        return json({ ok: false, error: "ບໍ່ພົບລິ້ງເຊີນນີ້ໃນລະບົບ ກະລຸນາຂໍລິ້ງໃໝ່ຈາກແອັດມິນ" }, 404, req);
      }
      if (invite.status === "used") {
        const usedSlug = String(invite.used_shop_slug || "").trim().toLowerCase();
        if (usedSlug) {
          const { data: linkedShop } = await supabase
            .from("shop_accounts")
            .select("shop_slug, shop_name")
            .eq("shop_slug", usedSlug)
            .maybeSingle();
          if (linkedShop) {
            return json(
              {
                ok: true,
                state: "used_active",
                shopSlug: linkedShop.shop_slug,
                shopName: linkedShop.shop_name,
              },
              200,
              req
            );
          }
        }
        return json(
          {
            ok: false,
            code: "INVITE_SHOP_DELETED",
            error: "ບັນຊີຮ້ານຄ້າຂອງລິ້ງນີ້ຖືກລຶບອອກຈາກລະບົບແລ້ວ ບໍ່ສາມາດໃຊ້ງານໄດ້",
          },
          410,
          req
        );
      }
      if (invite.status === "revoked") {
        return json({ ok: false, error: "ລິ້ງສະໝັກນີ້ຖືກຍົກເລີກໂດຍແອັດມິນແລ້ວ" }, 410, req);
      }
      if (new Date(invite.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລິ້ງສະໝັກນີ້ໝົດອາຍຸແລ້ວ ກະລຸນາຂໍລິ້ງໃໝ່ຈາກແອັດມິນ" }, 410, req);
      }
      return json({
        ok: true,
        invite: {
          note: invite.note || "",
          allowStorefront: Boolean(invite.allow_storefront),
          dbLimitMb: Number(invite.db_limit_mb || 50),
          imgLimitMb: Number(invite.img_limit_mb || 100),
          expiresAt: invite.expires_at,
        },
      }, 200, req);
    }

    if (action === "send_register_otp") {
      const inviteToken = String(body?.inviteToken || "").trim();
      const email = normalizeEmail(String(body?.email || ""));
      if (!isValidInviteTokenFormat(inviteToken)) {
        return json({ ok: false, error: "ລິ້ງເຊີນບໍ່ຖືກຕ້ອງ" }, 400, req);
      }
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }

      const { data: invite } = await supabase
        .from("shop_invites")
        .select("*")
        .eq("token", inviteToken)
        .maybeSingle();
      if (!invite || invite.status !== "pending" || new Date(invite.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລິ້ງເຊີນນີ້ບໍ່ສາມາດໃຊ້ງານໄດ້ແລ້ວ (ຖືກໃຊ້ແລ້ວ ຫຼື ໝົດອາຍຸ)" }, 410, req);
      }

      // Check if email already registered
      const { data: existingEmail } = await supabase
        .from("shop_accounts")
        .select("phone")
        .ilike("email", email)
        .maybeSingle();
      if (existingEmail) {
        return json({ ok: false, error: "ອີເມວນີ້ຖືກໃຊ້ສະໝັກຮ້ານຄ້າໄປແລ້ວ ກະລຸນາໃຊ້ອີເມວອື່ນ ຫຼື ກົດເຂົ້າສູ່ລະບົບ" }, 409, req);
      }

      // Rate-limit per invite token (60s cooldown + max 5 sends/hour)
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: recentOtps } = await supabase
        .from("email_otps")
        .select("created_at")
        .eq("purpose", "register_invite")
        .eq("invite_token", inviteToken)
        .gte("created_at", oneHourAgo)
        .order("created_at", { ascending: false });

      if (recentOtps && recentOtps.length > 0) {
        const lastMs = new Date(recentOtps[0].created_at).getTime();
        const elapsed = Date.now() - lastMs;
        if (elapsed < OTP_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
          return json({ ok: false, error: `ກະລຸນາລໍຖ້າ ${waitSec} ວິນາທີ ກ່ອນຂໍລະຫັດ OTP ໃໝ່` }, 429, req);
        }
        if (recentOtps.length >= OTP_MAX_SENDS_PER_HOUR) {
          return json({ ok: false, error: "ຂໍລະຫັດ OTP ເກີນກຳນົດສຳລັບລິ້ງນີ້ ກະລຸນາລໍຖ້າ 1 ຊົ່ວໂມງ" }, 429, req);
        }
      }

      const code = generateOtpCode();
      const codeHash = await hashOtpCode(email, "register_invite", inviteToken, code);
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

      // Invalidate any previous unconsumed OTPs for this invite
      await supabase
        .from("email_otps")
        .update({ consumed_at: new Date().toISOString() })
        .eq("purpose", "register_invite")
        .eq("invite_token", inviteToken)
        .is("consumed_at", null);

      const { data: otpRow, error: otpErr } = await supabase
        .from("email_otps")
        .insert({
          purpose: "register_invite",
          email,
          invite_token: inviteToken,
          code_hash: codeHash,
          attempts: 0,
          expires_at: expiresAt,
        })
        .select("id")
        .single();
      if (otpErr || !otpRow) {
        return json({ ok: false, error: "ບໍ່ສາມາດສ້າງລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່" }, 500, req);
      }

      const sendRes = await sendOtpEmail({ to: email, code, purpose: "register_invite" });
      if (!sendRes.ok) {
        await supabase.from("email_otps").delete().eq("id", otpRow.id);
        return json({ ok: false, error: sendRes.error || "ສົ່ງອີເມວ OTP ບໍ່ສຳເລັດ" }, 502, req);
      }

      return json({ ok: true, cooldownSec: 60, expireMinutes: Math.round(OTP_TTL_MS / 60_000) }, 200, req);
    }

    if (action === "verify_register_otp") {
      const inviteToken = String(body?.inviteToken || "").trim();
      const email = normalizeEmail(String(body?.email || ""));
      const otp = String(body?.otp || "").replace(/\D/g, "");

      if (!isValidInviteTokenFormat(inviteToken)) {
        return json({ ok: false, error: "ລິ້ງເຊີນບໍ່ຖືກຕ້ອງ" }, 400, req);
      }
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }
      if (otp.length !== 6) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ" }, 400, req);
      }

      const { data: otpRow } = await supabase
        .from("email_otps")
        .select("*")
        .eq("purpose", "register_invite")
        .eq("invite_token", inviteToken)
        .eq("email", email)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return json({ ok: false, error: "ບໍ່ພົບລະຫັດ OTP ສຳລັບອີເມວນີ້ ກະລຸນາກົດສົ່ງ OTP ກ່ອນ" }, 400, req);
      }
      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລະຫັດ OTP ໝົດອາຍຸແລ້ວ ກະລຸນາກົດຂໍລະຫັດໃໝ່" }, 400, req);
      }
      if ((otpRow.attempts || 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        return json({ ok: false, error: "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາກົດຂໍລະຫັດ OTP ໃໝ່" }, 429, req);
      }

      const expectedHash = await hashOtpCode(email, "register_invite", inviteToken, otp);
      if (!timingSafeEqualStr(expectedHash, String(otpRow.code_hash || ""))) {
        const nextAttempts = (otpRow.attempts || 0) + 1;
        await supabase
          .from("email_otps")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq("id", otpRow.id);
        const left = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - nextAttempts);
        return json(
          {
            ok: false,
            error:
              left > 0
                ? `ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${left} ຄັ້ງ)`
                : "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່",
          },
          401,
          req
        );
      }

      return json({ ok: true }, 200, req);
    }

    if (action === "complete_shop_registration") {
      const inviteToken = String(body?.inviteToken || "").trim();
      const shopName = String(body?.shopName || "").trim().slice(0, 80);
      const ownerName = String(body?.ownerName || "").trim().slice(0, 80);
      const phone = cleanPhone(String(body?.phone || ""));
      const email = normalizeEmail(String(body?.email || ""));
      const otp = String(body?.otp || "").replace(/\D/g, "");
      const password = normalizeSecret(String(body?.password || ""));
      const rawSlug = String(body?.shopSlug || "").trim();

      if (!isValidInviteTokenFormat(inviteToken)) {
        return json({ ok: false, error: "ລິ້ງເຊີນບໍ່ຖືກຕ້ອງ" }, 400, req);
      }
      if (!shopName || shopName.length < 2) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ຊື່ຮ້ານຄ້າ" }, 400, req);
      }
      if (!ownerName || ownerName.length < 2) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ຊື່ເຈົ້າຂອງຮ້ານ" }, 400, req);
      }
      if (phone.length < 8) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ເບີໂທລະສັບໃຫ້ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)" }, 400, req);
      }
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }
      if (otp.length !== 6) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກຈາກອີເມວ" }, 400, req);
      }
      if (!isValidNewPassword(password)) {
        return json({ ok: false, error: "ລະຫັດຜ່ານຕ້ອງມີ 6-64 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ" }, 400, req);
      }

      // 1. Verify OTP record
      const { data: otpRow } = await supabase
        .from("email_otps")
        .select("*")
        .eq("purpose", "register_invite")
        .eq("invite_token", inviteToken)
        .eq("email", email)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return json({ ok: false, error: "ບໍ່ພົບລະຫັດ OTP ສຳລັບອີເມວນີ້ ກະລຸນາກົດສົ່ງ OTP ກ່ອນ" }, 400, req);
      }
      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລະຫັດ OTP ໝົດອາຍຸແລ້ວ ກະລຸນາກົດຂໍລະຫັດໃໝ່" }, 400, req);
      }
      if ((otpRow.attempts || 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        return json({ ok: false, error: "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາກົດຂໍລະຫັດ OTP ໃໝ່" }, 429, req);
      }

      const expectedHash = await hashOtpCode(email, "register_invite", inviteToken, otp);
      if (!timingSafeEqualStr(expectedHash, String(otpRow.code_hash || ""))) {
        const nextAttempts = (otpRow.attempts || 0) + 1;
        await supabase
          .from("email_otps")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq("id", otpRow.id);
        const left = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - nextAttempts);
        return json({
          ok: false,
          error: left > 0 ? `ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${left} ຄັ້ງ)` : "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່",
        }, 401, req);
      }

      // 2. Check phone & email & slug uniqueness before claiming invite
      const { data: phoneTaken } = await supabase.from("shop_accounts").select("phone").eq("phone", phone).maybeSingle();
      const { data: staffPhoneTaken } = await supabase.from("staff_accounts").select("id").eq("phone", phone).maybeSingle();
      if (phoneTaken || staffPhoneTaken) {
        return json({ ok: false, error: "ເບີໂທລະສັບນີ້ມີໃນລະບົບແລ້ວ ກະລຸນາໃຊ້ເບີອື່ນ ຫຼື ກົດເຂົ້າສູ່ລະບົບ" }, 409, req);
      }
      const { data: emailTaken } = await supabase.from("shop_accounts").select("phone").ilike("email", email).maybeSingle();
      if (emailTaken) {
        return json({ ok: false, error: "ອີເມວນີ້ຖືກໃຊ້ສະໝັກແລ້ວ ກະລຸນາໃຊ້ອີເມວອື່ນ" }, 409, req);
      }

      let shopSlug = sanitizeInviteSlug(rawSlug, shopName, phone);
      const { data: slugTaken } = await supabase.from("shop_accounts").select("shop_slug").eq("shop_slug", shopSlug).maybeSingle();
      if (slugTaken) {
        if (rawSlug) {
          return json({ ok: false, error: `ລະຫັດຮ້ານ "@${shopSlug}" ມີຄົນໃຊ້ແລ້ວ ກະລຸນາປ່ຽນຊື່ຫຍໍ້ຮ້ານໃໝ່` }, 409, req);
        }
        shopSlug = `${shopSlug.slice(0, 22)}_${generateRandomHex(2)}`;
      }

      // 3. Atomically claim single-use invite (prevents race condition / reuse)
      const nowIso = new Date().toISOString();
      const { data: claimedInvite } = await supabase
        .from("shop_invites")
        .update({
          status: "used",
          used_by_email: email,
          used_by_phone: phone,
          used_shop_slug: shopSlug,
          used_at: nowIso,
        })
        .eq("token", inviteToken)
        .eq("status", "pending")
        .gt("expires_at", nowIso)
        .select("*")
        .maybeSingle();

      if (!claimedInvite) {
        return json({ ok: false, error: "ລິ້ງເຊີນນີ້ຖືກໃຊ້ງານ ຫຼື ໝົດອາຍຸໄປແລ້ວ" }, 410, req);
      }

      // 4. Create shop_accounts + public_shop_profiles
      const pinHash = await hashPinPbkdf2(password);
      const { data: inserted, error: insertErr } = await supabase
        .from("shop_accounts")
        .insert({
          phone,
          email,
          owner_name: ownerName,
          shop_slug: shopSlug,
          shop_name: shopName,
          pin_hash: pinHash,
          app_role: "shop_owner",
          allow_storefront: Boolean(claimedInvite.allow_storefront),
          allow_chat_room: Boolean(claimedInvite.allow_chat_room),
          allow_stock_catalog: Boolean(claimedInvite.allow_stock_catalog),
          db_limit_mb: Number(claimedInvite.db_limit_mb || 50),
          img_limit_mb: Number(claimedInvite.img_limit_mb || 100),
          excess_fee_lak: Number(claimedInvite.excess_fee_lak ?? 50000),
          monthly_order_limit: Math.max(0, Number(claimedInvite.monthly_order_limit || 0)),
          monthly_price_lak: Math.max(0, Number(claimedInvite.monthly_price_lak || 0)),
        })
        .select("*")
        .single();

      if (insertErr || !inserted) {
        // Rollback invite claim if insert failed unexpectedly
        await supabase
          .from("shop_invites")
          .update({ status: "pending", used_by_email: "", used_by_phone: "", used_shop_slug: "", used_at: null })
          .eq("token", inviteToken);
        return json({ ok: false, error: "ສ້າງບັນຊີຮ້ານບໍ່ສຳເລັດ ກະລຸນາກວດສອບຂໍ້ມູນແລ້ວລອງໃໝ່" }, 409, req);
      }

      await supabase.from("public_shop_profiles").upsert({
        shop_id: shopSlug,
        shop_name: shopName,
        shop_phone: phone,
        allow_storefront: Boolean(claimedInvite.allow_storefront),
        allow_stock_catalog: Boolean(claimedInvite.allow_stock_catalog),
      });

      await supabase.from("email_otps").update({ consumed_at: nowIso }).eq("id", otpRow.id);

      const token = await signJwt({
        sub: inserted.phone,
        app_role: "shop_owner",
        shop_id: inserted.shop_slug,
        phone: inserted.phone,
      });

      return json({
        ok: true,
        token,
        account: sanitizeOwnerResponse({ ...inserted, app_role: "shop_owner" }),
      }, 200, req);
    }

    if (action === "send_reset_otp") {
      const email = normalizeEmail(String(body?.email || ""));
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }

      const rateKey = `reset_otp:${email}`;
      const rl = await checkAndBumpRateLimit(rateKey);
      if (rl.locked) {
        return json({ ok: false, error: `ເຮັດລາຍການຫຼາຍເກີນໄປ ກະລຸນາລໍຖ້າ ${rl.retrySec} ວິນາທີ` }, 429, req);
      }

      const { data: owner } = await supabase
        .from("shop_accounts")
        .select("phone, email, shop_name")
        .ilike("email", email)
        .maybeSingle();

      if (!owner) {
        await recordFailedAttempt(rateKey);
        return json({ ok: false, error: "ບໍ່ພົບອີເມວນີ້ໃນລະບົບ ກະລຸນາກວດສອບອີເມວ ຫຼື ຕິດຕໍ່ແອັດມິນ" }, 404, req);
      }

      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: recentOtps } = await supabase
        .from("email_otps")
        .select("created_at")
        .eq("purpose", "forgot_password")
        .eq("email", email)
        .gte("created_at", oneHourAgo)
        .order("created_at", { ascending: false });

      if (recentOtps && recentOtps.length > 0) {
        const lastMs = new Date(recentOtps[0].created_at).getTime();
        const elapsed = Date.now() - lastMs;
        if (elapsed < OTP_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
          return json({ ok: false, error: `ກະລຸນາລໍຖ້າ ${waitSec} ວິນາທີ ກ່ອນຂໍລະຫັດ OTP ໃໝ່` }, 429, req);
        }
        if (recentOtps.length >= OTP_MAX_SENDS_PER_HOUR) {
          return json({ ok: false, error: "ຂໍລະຫັດ OTP ເກີນກຳນົດ ກະລຸນາລໍຖ້າ 1 ຊົ່ວໂມງ" }, 429, req);
        }
      }

      const code = generateOtpCode();
      const codeHash = await hashOtpCode(email, "forgot_password", "", code);
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

      await supabase
        .from("email_otps")
        .update({ consumed_at: new Date().toISOString() })
        .eq("purpose", "forgot_password")
        .eq("email", email)
        .is("consumed_at", null);

      const { data: otpRow, error: otpErr } = await supabase
        .from("email_otps")
        .insert({
          purpose: "forgot_password",
          email,
          invite_token: "",
          code_hash: codeHash,
          attempts: 0,
          expires_at: expiresAt,
        })
        .select("id")
        .single();
      if (otpErr || !otpRow) {
        return json({ ok: false, error: "ບໍ່ສາມາດສ້າງລະຫັດ OTP ໄດ້" }, 500, req);
      }

      const sendRes = await sendOtpEmail({ to: email, code, purpose: "forgot_password" });
      if (!sendRes.ok) {
        await supabase.from("email_otps").delete().eq("id", otpRow.id);
        return json({ ok: false, error: sendRes.error || "ສົ່ງອີເມວ OTP ບໍ່ສຳເລັດ" }, 502, req);
      }

      await checkAndBumpRateLimit(rateKey, true);
      return json({ ok: true, cooldownSec: 60, expireMinutes: Math.round(OTP_TTL_MS / 60_000) }, 200, req);
    }

    if (action === "reset_password_with_otp") {
      const email = normalizeEmail(String(body?.email || ""));
      const otp = String(body?.otp || "").replace(/\D/g, "");
      const newPassword = normalizeSecret(String(body?.newPassword || ""));

      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }
      if (otp.length !== 6) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກ" }, 400, req);
      }
      if (!isValidNewPassword(newPassword)) {
        return json({ ok: false, error: "ລະຫັດຜ່ານໃໝ່ຕ້ອງມີ 6-64 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ" }, 400, req);
      }

      const { data: owner } = await supabase
        .from("shop_accounts")
        .select("phone, email")
        .ilike("email", email)
        .maybeSingle();
      if (!owner) {
        return json({ ok: false, error: "ບໍ່ພົບບັນຊີທີ່ຜູກກັບອີເມວນີ້" }, 404, req);
      }

      const { data: otpRow } = await supabase
        .from("email_otps")
        .select("*")
        .eq("purpose", "forgot_password")
        .eq("email", email)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return json({ ok: false, error: "ບໍ່ພົບລະຫັດ OTP ກະລຸນາກົດສົ່ງ OTP ກ່ອນ" }, 400, req);
      }
      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລະຫັດ OTP ໝົດອາຍຸແລ້ວ ກະລຸນາຂໍລະຫັດໃໝ່" }, 400, req);
      }
      if ((otpRow.attempts || 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        return json({ ok: false, error: "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່" }, 429, req);
      }

      const expectedHash = await hashOtpCode(email, "forgot_password", "", otp);
      if (!timingSafeEqualStr(expectedHash, String(otpRow.code_hash || ""))) {
        const nextAttempts = (otpRow.attempts || 0) + 1;
        await supabase
          .from("email_otps")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq("id", otpRow.id);
        const left = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - nextAttempts);
        return json({
          ok: false,
          error: left > 0 ? `ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${left} ຄັ້ງ)` : "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່",
        }, 401, req);
      }

      const nextHash = await hashPinPbkdf2(newPassword);
      const nowIso = new Date().toISOString();
      const { error: updErr } = await supabase
        .from("shop_accounts")
        .update({ pin_hash: nextHash, updated_at: nowIso })
        .eq("phone", owner.phone);
      if (updErr) {
        return json({ ok: false, error: "ຕັ້ງລະຫັດຜ່ານໃໝ່ບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່" }, 500, req);
      }

      await supabase.from("email_otps").update({ consumed_at: nowIso }).eq("id", otpRow.id);
      await checkAndBumpRateLimit(`admin:${owner.phone}`, true);
      await checkAndBumpRateLimit(`admin_email:${email}`, true);

      return json({ ok: true, phone: owner.phone, message: "ຕັ້ງລະຫັດຜ່ານໃໝ່ສຳເລັດແລ້ວ! ທ່ານສາມາດເຂົ້າສູ່ລະບົບໄດ້ເລີຍ" }, 200, req);
    }

    // ── Legacy Account Security Upgrade (updates EXISTING shop in-place — NEVER creates a new shop) ──
    if (action === "send_upgrade_email_otp") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role) || !claims.shop_id) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const shopSlug = String(claims.shop_id).trim().toLowerCase();
      if (shopSlug === DEMO_SHOP_SLUG) {
        return json({ ok: false, error: "ບັນຊີທົດລອງ (Demo) ບໍ່ຕ້ອງອັບເດດຂໍ້ມູນຄວາມປອດໄພ" }, 403, req);
      }
      const email = normalizeEmail(String(body?.email || ""));
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }

      const { data: conflictShop } = await supabase
        .from("shop_accounts")
        .select("shop_slug")
        .ilike("email", email)
        .neq("shop_slug", shopSlug)
        .maybeSingle();
      if (conflictShop) {
        return json({ ok: false, error: "ອີເມວນີ້ຖືກໃຊ້ກັບຮ້ານຄ້າອື່ນແລ້ວ ກະລຸນາໃຊ້ອີເມວອື່ນ" }, 409, req);
      }

      const upgradeScope = `upgrade:${shopSlug}`;
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { data: recentOtps } = await supabase
        .from("email_otps")
        .select("created_at")
        .eq("purpose", "register_invite")
        .eq("invite_token", upgradeScope)
        .gte("created_at", oneHourAgo)
        .order("created_at", { ascending: false });

      if (recentOtps && recentOtps.length > 0) {
        const lastMs = new Date(recentOtps[0].created_at).getTime();
        const elapsed = Date.now() - lastMs;
        if (elapsed < OTP_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000);
          return json({ ok: false, error: `ກະລຸນາລໍຖ້າ ${waitSec} ວິນາທີ ກ່ອນຂໍລະຫັດ OTP ໃໝ່` }, 429, req);
        }
        if (recentOtps.length >= OTP_MAX_SENDS_PER_HOUR) {
          return json({ ok: false, error: "ຂໍລະຫັດ OTP ເກີນກຳນົດ ກະລຸນາລໍຖ້າ 1 ຊົ່ວໂມງ" }, 429, req);
        }
      }

      const code = generateOtpCode();
      const codeHash = await hashOtpCode(email, "register_invite", upgradeScope, code);
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

      await supabase
        .from("email_otps")
        .update({ consumed_at: new Date().toISOString() })
        .eq("purpose", "register_invite")
        .eq("invite_token", upgradeScope)
        .is("consumed_at", null);

      const { data: otpRow, error: otpErr } = await supabase
        .from("email_otps")
        .insert({
          purpose: "register_invite",
          email,
          invite_token: upgradeScope,
          code_hash: codeHash,
          attempts: 0,
          expires_at: expiresAt,
        })
        .select("id")
        .single();
      if (otpErr || !otpRow) {
        return json({ ok: false, error: "ບໍ່ສາມາດສ້າງລະຫັດ OTP ໄດ້ ກະລຸນາລອງໃໝ່" }, 500, req);
      }

      const sendRes = await sendOtpEmail({ to: email, code, purpose: "account_upgrade" });
      if (!sendRes.ok) {
        await supabase.from("email_otps").delete().eq("id", otpRow.id);
        return json({ ok: false, error: sendRes.error || "ສົ່ງອີເມວ OTP ບໍ່ສຳເລັດ" }, 502, req);
      }

      return json({ ok: true, cooldownSec: 60, expireMinutes: Math.round(OTP_TTL_MS / 60_000) }, 200, req);
    }

    if (action === "verify_upgrade_email_otp") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role) || !claims.shop_id) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const shopSlug = String(claims.shop_id).trim().toLowerCase();
      if (shopSlug === DEMO_SHOP_SLUG) {
        return json({ ok: false, error: "ບັນຊີທົດລອງ (Demo) ບໍ່ຕ້ອງອັບເດດຂໍ້ມູນຄວາມປອດໄພ" }, 403, req);
      }
      const email = normalizeEmail(String(body?.email || ""));
      const otp = String(body?.otp || "").replace(/\D/g, "");
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }
      if (otp.length !== 6) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ" }, 400, req);
      }

      const upgradeScope = `upgrade:${shopSlug}`;
      const { data: otpRow } = await supabase
        .from("email_otps")
        .select("*")
        .eq("purpose", "register_invite")
        .eq("invite_token", upgradeScope)
        .eq("email", email)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow) {
        return json({ ok: false, error: "ບໍ່ພົບລະຫັດ OTP ສຳລັບອີເມວນີ້ ກະລຸນາກົດສົ່ງ OTP ກ່ອນ" }, 400, req);
      }
      if (new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລະຫັດ OTP ໝົດອາຍຸແລ້ວ ກະລຸນາກົດຂໍລະຫັດໃໝ່" }, 400, req);
      }
      if ((otpRow.attempts || 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        return json({ ok: false, error: "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາກົດຂໍລະຫັດ OTP ໃໝ່" }, 429, req);
      }

      const expectedHash = await hashOtpCode(email, "register_invite", upgradeScope, otp);
      if (!timingSafeEqualStr(expectedHash, String(otpRow.code_hash || ""))) {
        const nextAttempts = (otpRow.attempts || 0) + 1;
        await supabase
          .from("email_otps")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq("id", otpRow.id);
        const left = Math.max(0, OTP_MAX_VERIFY_ATTEMPTS - nextAttempts);
        return json(
          {
            ok: false,
            error:
              left > 0
                ? `ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ (ເຫຼືອອີກ ${left} ຄັ້ງ)`
                : "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່",
          },
          401,
          req
        );
      }

      return json({ ok: true }, 200, req);
    }

    if (action === "complete_account_security_upgrade") {
      const claims = await verifyJwt(req);
      if (!claims || !["primary_admin", "shop_owner"].includes(claims.app_role) || !claims.shop_id) {
        return json({ ok: false, error: "Unauthorized" }, 401, req);
      }
      const shopSlug = String(claims.shop_id).trim().toLowerCase();
      if (shopSlug === DEMO_SHOP_SLUG) {
        return json({ ok: false, error: "ບັນຊີທົດລອງ (Demo) ບໍ່ຕ້ອງອັບເດດຂໍ້ມູນຄວາມປອດໄພ" }, 403, req);
      }
      const ownerName = String(body?.ownerName || "").trim().slice(0, 80);
      const requestedShopName = String(body?.shopName || "").trim().slice(0, 80);
      const email = normalizeEmail(String(body?.email || ""));
      const otp = String(body?.otp || "").replace(/\D/g, "");
      const rawNewPassword = String(body?.newPassword || "").trim();
      const newPassword = rawNewPassword ? normalizeSecret(rawNewPassword) : "";

      if (!ownerName || ownerName.length < 2) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ຊື່ເຈົ້າຂອງຮ້ານ" }, 400, req);
      }
      if (!isValidEmail(email)) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ອີເມວ Gmail ໃຫ້ຖືກຕ້ອງ" }, 400, req);
      }
      if (otp.length !== 6) {
        return json({ ok: false, error: "ກະລຸນາໃສ່ລະຫັດ OTP 6 ຕົວເລກໃຫ້ຄົບຖ້ວນ" }, 400, req);
      }
      if (newPassword && !isValidNewPassword(newPassword)) {
        return json({ ok: false, error: "ລະຫັດຜ່ານໃໝ່ຕ້ອງມີ 6-64 ຕົວອັກສອນ ແລະ ບໍ່ມີຊ່ອງວ່າງ" }, 400, req);
      }

      const { data: existingShop } = await supabase
        .from("shop_accounts")
        .select("*")
        .eq("shop_slug", shopSlug)
        .maybeSingle();
      if (!existingShop) {
        return json({ ok: false, error: "ບໍ່ພົບບັນຊີຮ້ານຄ້າເດີມໃນລະບົບ" }, 404, req);
      }

      const { data: conflictShop } = await supabase
        .from("shop_accounts")
        .select("shop_slug")
        .ilike("email", email)
        .neq("shop_slug", shopSlug)
        .maybeSingle();
      if (conflictShop) {
        return json({ ok: false, error: "ອີເມວນີ້ຖືກໃຊ້ກັບຮ້ານຄ້າອື່ນແລ້ວ ກະລຸນາໃຊ້ອີເມວອື່ນ" }, 409, req);
      }

      const upgradeScope = `upgrade:${shopSlug}`;
      const { data: otpRow } = await supabase
        .from("email_otps")
        .select("*")
        .eq("purpose", "register_invite")
        .eq("invite_token", upgradeScope)
        .eq("email", email)
        .is("consumed_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!otpRow || new Date(otpRow.expires_at).getTime() <= Date.now()) {
        return json({ ok: false, error: "ລະຫັດ OTP ໝົດອາຍຸ ຫຼື ບໍ່ຖືກຕ້ອງ ກະລຸນາຂໍລະຫັດໃໝ່" }, 400, req);
      }
      if ((otpRow.attempts || 0) >= OTP_MAX_VERIFY_ATTEMPTS) {
        return json({ ok: false, error: "ໃສ່ລະຫັດ OTP ຜິດເກີນກຳນົດ ກະລຸນາຂໍລະຫັດໃໝ່" }, 429, req);
      }

      const expectedHash = await hashOtpCode(email, "register_invite", upgradeScope, otp);
      if (!timingSafeEqualStr(expectedHash, String(otpRow.code_hash || ""))) {
        const nextAttempts = (otpRow.attempts || 0) + 1;
        await supabase
          .from("email_otps")
          .update({
            attempts: nextAttempts,
            ...(nextAttempts >= OTP_MAX_VERIFY_ATTEMPTS ? { consumed_at: new Date().toISOString() } : {}),
          })
          .eq("id", otpRow.id);
        return json({ ok: false, error: "ລະຫັດ OTP ບໍ່ຖືກຕ້ອງ" }, 401, req);
      }

      const nowIso = new Date().toISOString();
      const nextShopName = requestedShopName.length >= 2 ? requestedShopName : existingShop.shop_name;
      const updatePatch: Record<string, unknown> = {
        owner_name: ownerName,
        email,
        shop_name: nextShopName,
        updated_at: nowIso,
      };
      if (newPassword) {
        updatePatch.pin_hash = await hashPinPbkdf2(newPassword);
      }

      const { data: updatedShop, error: updErr } = await supabase
        .from("shop_accounts")
        .update(updatePatch)
        .eq("shop_slug", shopSlug)
        .select("*")
        .single();

      if (updErr || !updatedShop) {
        return json({ ok: false, error: "ອັບເດດຂໍ້ມູນບັນຊີບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່" }, 500, req);
      }

      await supabase.from("email_otps").update({ consumed_at: nowIso }).eq("id", otpRow.id);

      if (nextShopName && nextShopName !== existingShop.shop_name) {
        await supabase
          .from("public_shop_profiles")
          .update({ shop_name: nextShopName, updated_at: nowIso })
          .eq("shop_id", shopSlug);
        await supabase
          .from("storefront_settings")
          .update({ shop_name: nextShopName })
          .eq("shop_id", shopSlug);
      }

      // Keep legacy owner note row in sync without changing shop_slug or any existing orders
      try {
        const noteTitle = `___SHOP_USER_${existingShop.phone}___`;
        const { data: existingNote } = await supabase
          .from("notes")
          .select("id, content")
          .eq("title", noteTitle)
          .maybeSingle();
        if (existingNote?.id) {
          let parsed: Record<string, unknown> = {};
          try {
            parsed = JSON.parse(String(existingNote.content || "{}"));
          } catch {}
          const merged = {
            ...parsed,
            phone: updatedShop.phone,
            shopSlug: updatedShop.shop_slug,
            shopName: updatedShop.shop_name,
            ownerName,
            email,
          };
          await supabase
            .from("notes")
            .update({ content: JSON.stringify(merged), updated_at: nowIso })
            .eq("id", existingNote.id);
        }
      } catch {
        // Non-blocking legacy note sync
      }

      const resolvedRole = updatedShop.shop_slug === "namfon" ? "primary_admin" : "shop_owner";
      const freshToken = await signJwt({
        sub: updatedShop.phone,
        app_role: resolvedRole,
        ...(claims.origin_role ? { origin_role: claims.origin_role } : {}),
        shop_id: updatedShop.shop_slug,
        phone: updatedShop.phone,
      });

      return json(
        {
          ok: true,
          token: freshToken,
          account: sanitizeOwnerResponse({ ...updatedShop, app_role: resolvedRole }),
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
