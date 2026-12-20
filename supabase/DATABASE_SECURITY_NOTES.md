# Database Schema, Data Classification & RLS Handoff Notes

> This document summarizes the Supabase tables referenced by `my-premium-app`, their sensitivity (PII / Financial / Auth), how multi-shop isolation is currently implemented, and what must be audited/fixed in Supabase before production hardening.
>
> **Important:** The repository contains `storefront_schema.sql`, `setup_multishop_database.sql`, `update_multishop.sql` (at project root), plus `supabase/security_hardening.sql` (a delete-protection trigger on `notes` + 3 indexes) and `supabase/functions/facebook-webhook/index.ts`. Note that `storefront_schema.sql` defines wide-open public RLS policies (`USING (true)` / `WITH CHECK (true)`), and the **live** `pg_policies` / `pg_tables` export from Supabase Dashboard has not yet been captured into this repository.

## 1. Live Database Audit SQL (Run in Supabase SQL Editor)

Run these read-only queries in Supabase Dashboard -> SQL Editor to capture the actual live schema and policies:

```sql
-- 1. Check RLS enabled status on all public tables
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Inspect all active RLS policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;
```

## 2. Table Inventory, Sensitivity & Target Access Matrix

| Table | Contains PII / Financial / Auth | Current Client Usage (`app/`) | Target Access Policy (After Auth Hardening) |
| :--- | :--- | :--- | :--- |
| `notes` | **CRITICAL (Auth + Config):** stores `___SHOP_USER_*` (phone, PIN SHA-256 hash, quotas), `___SYSTEM_SETTINGS*`, `___STORE_VISITORS___:*`, and shop notes | Read/write directly from browser via `anon` key (`app/lib/authUtils.ts`, `app/storefront/storeData.ts`) | **Split auth & config out of `notes`.** Never allow `anon` to read/write user credentials or system settings. Restrict user notes by verified `shop_id` claim. |
| `orders` | **HIGH (PII + Financial):** customer name, phone, address, deposit, items, order totals | Read/write via `anon` key; filtered client-side by `shopFilter.ts`; also accessed by `/shipping` and `/order-items` customer links | Authenticated owner/staff of matching `shop_id` only; public `/shipping` and `/order-items` links must use scoped, signed token + RPC (never raw table read). |
| `storefront_orders` | **HIGH (PII + Payment Slip URLs):** customer name, phone, address, items, `payment_slip_url`, totals | Read/write/update via `anon` key (`app/storefront/storeData.ts`); `OrderTrackerModal.tsx` calls `fetchOrders(shopId)` | `anon`: `INSERT` only (or via validated RPC) + order tracking via `SECURITY DEFINER` RPC requiring `(order_id, phone)`. Owner/staff of matching `shop_id`: full `SELECT`/`UPDATE`. |
| `storefront_products` | Public catalog (non-PII), stock counts | Read/upsert/delete via `anon` key (`app/storefront/storeData.ts`) | `anon`: `SELECT` only (scoped by `shop_id`). Owner/staff of matching `shop_id`: `INSERT`/`UPDATE`/`DELETE`. |
| `storefront_settings` | **HIGH (Payment Integrity):** `bcel_account_number`, `bcel_qr_image`, `shop_phone`, shipping fees | Read/upsert via `anon` key (`app/storefront/storeData.ts`, `app/lib/authUtils.ts`) | `anon`: `SELECT` only (public shop display fields). Owner of matching `shop_id`: `INSERT`/`UPDATE`. |
| `wallets` | **HIGH (Financial):** company/partner wallet balances & share percentages | Read/write via `anon` key; filtered client-side (`shopFilter.ts`) | Authenticated owner/authorized staff (`canViewWallet`) of matching `shop_id` only. |
| `transactions` | **HIGH (Financial):** cashflow ledger entries tied to wallets | Read/write via `anon` key; filtered client-side (`shopFilter.ts`) | Authenticated owner/authorized staff of matching `shop_id` only. |
| `stocks` & `stock_movements` | Business inventory & cost data | Read/write via `anon` key; filtered client-side (`shopFilter.ts`) | Authenticated owner/authorized staff of matching `shop_id` only. |
| `agents` | **HIGH (PII + Auth + Financial):** reseller profiles, PIN hashes, commission/payouts | Read/write via `anon` key (`app/agent/page.tsx`, `app/lib/agentUtils.ts`) | Owner/authorized staff of matching `shop_id`; agent self-access via server-verified session/JWT only. |
| `conversations` & `messages` | **HIGH (PII):** customer chat inbox threads synced from Facebook | Read/write via `anon` key (`app/components/ChatInbox.tsx`) and `service_role` in `supabase/functions/facebook-webhook/index.ts` | Authenticated owner/staff of matching `shop_id` with `allowChatRoom`; webhook writes via `service_role`. |
| `images` (Storage bucket) | Customer payment slips, product images, logos | Public bucket URLs + Cloudflare R2 (`cloudflare/r2-upload-worker`) | Separate public product/branding images from private payment slips (signed URLs for slips). |

## 3. Multi-Shop Isolation Implementation & Known Gaps

- **Current mechanism (client-side only):**
  - `app/lib/shopFilter.ts` filters fetched rows in JavaScript using `shop_id`, `[SHOP:<slug>]` markers embedded in `notes`, or `ordered_by` prefixes.
  - Untargeted legacy rows default to the primary shop (`namfon`).
  - `app/storefront/storeData.ts` queries `storefront_products`, `storefront_orders`, and `storefront_settings` with `.eq('shop_id', ...)` / `.or(...)` from the browser using the `anon` key.
- **Why this is NOT sufficient for security:**
  - `shop_id` filtering in client code does **not** prevent any user with the public `anon` key from querying other shops' rows or mutating `shop_id` directly against Supabase REST endpoints.
  - **Do not enable deny-all RLS before migrating auth:** Because authentication currently stores a client-side session in `localStorage` (`admin_phone_session`) without a Supabase Auth JWT, locking `anon` access in Postgres before introducing Supabase Auth / Edge Function JWTs will break both Admin and Storefront apps.

## 4. Firebase Rules Status

- This project (`my-premium-app`) uses Firebase **Hosting only** (see `firebase.json` and `.firebaserc`).
- `firebase` client SDK is **not** installed in `package.json`, and no `firestore.rules`, `database.rules.json`, or `storage.rules` exist in this repository.
- Action before go-live: Verify in Firebase Console for project `myshop-preorder` that Firestore, Realtime Database, and Firebase Storage are either unused/disabled or locked down with deny-all rules.
