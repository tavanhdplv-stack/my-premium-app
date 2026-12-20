<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Project Rules
- Stack: Next.js 16 static export (`out-admin/`, `out-storefront/`), Supabase PostgreSQL, Cloudflare R2, Firebase Hosting (`admin` + `storefront`).
- Windows PowerShell: wrap `npm`, `npx`, and `firebase` commands with `cmd /c "..."`.
- Verification: run `cmd /c "npm run verify"` before deploying or finishing code changes.
- Media: upload images only via Cloudflare R2 (`app/lib/uploadImage.ts`); never fall back to Supabase Storage.
- Security: never print/commit secrets or `.env*`; never enable deny-all RLS before full Auth JWT migration.

## Context & Skill Policy
- Handle routine coding, debugging, and reviews directly with base capabilities — do not load skills unnecessarily.
- Load skills on-demand only when the task explicitly matches a trigger:
  - `gitleaks-secret-scan`: secret/credential scans, leaked key checks, or pre-push security audits.
- Avoid reading the same file repeatedly or invoking multiple skills for one task.
