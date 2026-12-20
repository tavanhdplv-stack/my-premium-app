# Production Release, Migration & Rollback Runbook

## 1. Secret Rotation Checklist (Run Before / Immediately After Deployment)
1. **Cloudflare Worker (`preorder-r2-upload`):**
   - Set `AUTH_JWT_SECRET` (same value as Supabase JWT Secret) via `wrangler secret put AUTH_JWT_SECRET`.
   - Rotate `OPENAI_API_KEY` if previously tested with exposed keys (`wrangler secret put OPENAI_API_KEY`).
   - Remove deprecated `UPLOAD_KEY` secret once old clients update (`wrangler secret delete UPLOAD_KEY`).
2. **Meta / Facebook:**
   - Generate a new Facebook Page Access Token in Meta Developers, revoke the old token, and save the new token via the Admin Chat Settings UI (which now stores it server-side in `shop_secrets` via `social-proxy`).
   - Set `FB_VERIFY_TOKEN` and `FB_APP_SECRET` in Supabase Edge Function secrets.
3. **TikTok:**
   - Rotate `TIKTOK_CLIENT_SECRET` in TikTok Developer Portal and set in Supabase Edge Function secrets (`TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`).
4. **Google / Firebase / Gemini Keys (Git History Cleanup):**
   - Revoke historical Google/Gemini keys found in pre-HEAD commits in Google Cloud Console -> Credentials; ensure active Firebase Web API key has HTTP referrer restrictions (`myshop-preorder.web.app`, `namfon-shop.web.app`).

## 2. Deployment Order (Staging First -> Production)
1. **Take a Database Snapshot / Backup** in Supabase Dashboard before altering RLS.
2. **Deploy Supabase Edge Functions** with required secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET` / `AUTH_JWT_SECRET`, `FB_APP_SECRET`, `FB_VERIFY_TOKEN`, `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`):
   - `supabase functions deploy auth-session --no-verify-jwt`
   - `supabase functions deploy social-proxy --no-verify-jwt`
   - `supabase functions deploy facebook-webhook --no-verify-jwt`
   *(JWT signature & HMAC checks are enforced inside each Edge Function.)*
3. **Run Database Migration on Staging/Test DB first**, then Production:
   - Execute `supabase/migrations/202611300001_security_rls_and_rpcs.sql` in Supabase SQL Editor.
4. **Verify Migration & Policies:**
   ```sql
   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
   SELECT tablename, policyname, cmd FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename;
   SELECT count(*) FROM public.shop_accounts;
   ```
   - Confirm `anon` REST queries to `/rest/v1/notes` and `/rest/v1/storefront_orders` return empty/401/403.
5. **Deploy Cloudflare Worker:**
   - `cd cloudflare/r2-upload-worker && wrangler deploy`
6. **Build & Deploy Hosting (`admin` & `storefront`):**
   - `npm run lint && npx tsc --noEmit && npm test && npm run deploy:all`

## 3. Rollback Procedure
- **Frontend Rollback:** Re-release previous version in Firebase Hosting Console (`Hosting -> Release history -> Rollback`).
- **Database Rollback:** Only if emergency compatibility rollback is required, execute `supabase/migrations/202611300001_rollback.sql` (does **not** drop `orders`, `storefront_orders`, `stocks`, or `transactions` data).
