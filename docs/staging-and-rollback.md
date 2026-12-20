# Staging Environment, Secrets Readiness & Backup/Rollback Runbook

> เอกสารนี้บันทึกสถานะสภาพแวดล้อม CLI, รายการความพร้อมของชื่อ secrets (ระบุเฉพาะ “ตั้งแล้ว/ยังไม่ได้ตั้ง” ไม่ใส่ค่าจริง), แผน staging และขั้นตอน backup/rollback ก่อนแก้ production

---

## 1. สถานะเครื่องมือ CLI บนเครื่องพัฒนาปัจจุบัน

| CLI Tool | สถานะบนเครื่อง | หมายเหตุ |
| :--- | :--- | :--- |
| `node` / `npm` | **พร้อมใช้งาน** | บน PowerShell ที่บล็อก `.ps1` ให้เรียกผ่าน `cmd /c "npm ..."` |
| `firebase` | **ติดตั้งแล้วและล็อกอินแล้ว** | พร้อมใช้สำหรับ preview channel / deploy / rollback (ผ่าน `cmd /c "firebase ..."`) |
| `vercel` | **ติดตั้งแล้ว** | ไม่ใช่ target หลักของโปรเจกต์ |
| `supabase` | **ยังไม่ได้ติดตั้ง** | ต้องติดตั้ง + ล็อกอิน หรือรัน SQL ผ่าน Supabase Dashboard -> SQL Editor |
| `wrangler` (Cloudflare) | **ยังไม่ได้ติดตั้ง** | ต้องติดตั้ง + ล็อกอิน หรือจัดการ secrets/rollback ผ่าน Cloudflare Dashboard |
| `netlify` | **ยังไม่ได้ติดตั้ง** | `netlify.toml` เป็นไฟล์เดิมที่ขัดแย้งกับ `output: "export"` |

---

## 2. สถานะชื่อตัวแปร Environment และ Secrets (ไม่แสดงค่า)

### A. ไฟล์ `D:\my-first-webapp\my-premium-app\.env.local` (ตรวจเฉพาะการมีอยู่ของชื่อคีย์)

| ชื่อตัวแปร | สถานะใน `D:\...\.env.local` | หมายเหตุ |
| :--- | :---: | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | ตั้งแล้ว | ควรยืนยันว่าเป็น staging หรือ production ก่อนรันทดสอบ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ตั้งแล้ว | - |
| `NEXT_PUBLIC_STOREFRONT_SUPABASE_URL` | ยังไม่ได้ตั้ง | fallback ใช้ `NEXT_PUBLIC_SUPABASE_URL` |
| `NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY` | ยังไม่ได้ตั้ง | fallback ใช้ `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `NEXT_PUBLIC_R2_UPLOAD_URL` | ยังไม่ได้ตั้ง | จำเป็นหากต้องการอัปโหลดรูปผ่าน Cloudflare R2 Worker (ในโฟลเดอร์ `C:` ตั้งไว้แล้ว) |
| `NEXT_PUBLIC_R2_UPLOAD_KEY` | ยังไม่ได้ตั้ง | แนะนำเปลี่ยนเป็น session-based auth แทน static client key ในระยะถัดไป |
| `NEXT_PUBLIC_FB_PAGE_ACCESS_TOKEN` | ยังไม่ได้ตั้ง | ไม่ควรใส่ใน `NEXT_PUBLIC_*` บน production |
| `NEXT_PUBLIC_TIKTOK_CLIENT_KEY` | ยังไม่ได้ตั้ง | ตัวเลือก |
| `OPENAI_API_KEY` | ยังไม่ได้ตั้ง | ควรตั้งบน Cloudflare Worker secret เท่านั้น |
| *(คีย์เก่าที่พบเพิ่ม)* `NEXT_PUBLIC_GEMINI_API_KEY` | ตั้งค้างไว้ | **ไม่ถูกอ้างอิงในโค้ดปัจจุบัน** แนะนำลบออกจาก `D:\...\.env.local` เพื่อไม่ให้คีย์หลุดเข้า client bundle |

### B. Cloudflare Worker (`cloudflare/r2-upload-worker`) & Supabase Edge Function (`facebook-webhook`)

| บริการ | ชื่อตัวแปร / Secret | สถานะ |
| :--- | :--- | :--- |
| Cloudflare Worker (`wrangler.toml`) | `IMAGES_BUCKET` (`preorder-images`), `PUBLIC_URL`, `ALLOWED_ORIGINS` | **ตั้งแล้วใน `wrangler.toml`** |
| Cloudflare Worker (Dashboard Secrets) | `UPLOAD_KEY`, `OPENAI_API_KEY` | **ยังไม่สามารถตรวจจากเครื่องนี้ได้** (`wrangler` ยังไม่ติดตั้ง — เจ้าของโปรเจกต์ต้องตรวจใน Cloudflare Dashboard) |
| Supabase Edge Function (`facebook-webhook`) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FB_VERIFY_TOKEN`, `FB_APP_SECRET` | **ยังไม่สามารถตรวจจากเครื่องนี้ได้** (`supabase` CLI ยังไม่ติดตั้ง — เจ้าของโปรเจกต์ต้องตรวจใน Supabase Dashboard) |

---

## 3. สภาพแวดล้อม Staging & แผนทดสอบ (ยังต้องตั้งค่าโดยเจ้าของโปรเจกต์)

- **Staging Supabase Project:** ปัจจุบันยัง **ไม่มี** staging Supabase project แยกต่างหาก (`.env.local` ชี้ไปที่ project เดียวกันทั้ง Admin และ Storefront) — **แนะนำสร้าง Supabase project ใหม่สำหรับ Staging** ก่อนรัน migration เปลี่ยน Auth/RLS
- **Firebase Hosting Preview Channel (ไม่กระทบ Production):**
  สามารถสร้าง preview URL ชั่วคราวโดยไม่ทับ production ได้ด้วย:
  ```bash
  cmd /c "firebase hosting:channel:deploy staging --only admin --expires 7d"
  cmd /c "firebase hosting:channel:deploy staging --only storefront --expires 7d"
  ```
- **บัญชีทดสอบจำลองใน Staging (ใช้ข้อมูลปลอมทั้งหมด ห้ามใช้ข้อมูลลูกค้าจริง):**
  - แนะนำสร้างสคริปต์ seed/reset เฉพาะ Staging ที่สร้าง:
    - `shop_a` (Owner + Staff: `manager`, `warehouse`, `sales` + 1 Agent + 3 สินค้า + 2 ออเดอร์ปลอม)
    - `shop_b` (Owner + 2 สินค้า + 2 ออเดอร์ปลอม สำหรับทดสอบ Multi-Shop Isolation)
  - ไม่เก็บ PIN/รหัสผ่านจริงใน repo ให้รับผ่าน environment variable ตอนรันสคริปต์ seed ใน staging เท่านั้น
- **Browser / Device แนะนำสำหรับทดสอบ UX:**
  - Mobile Safari (iOS) และ Chrome Mobile (Android) สำหรับ `/storefront`, `/shipping`, `/order-items`, `/agent`
  - Desktop Chrome / Edge สำหรับ `/` (Admin Dashboard) และ `/shop-manager`

---

## 4. ขั้นตอน Backup และ Rollback ก่อนแก้ Production

### 4.1 Supabase Database (Schema, Data & Policies)
- **Backup ก่อนเปลี่ยน policy/schema ทุกครั้ง:**
  1. สร้าง Manual Backup ใน Supabase Dashboard -> Database -> Backups (หรือใช้ `pg_dump --schema-only` + export ผลจาก `supabase/audit_live_policies.sql` เก็บไว้นอก repo)
  2. บันทึกคำสั่ง `DROP POLICY` / `CREATE POLICY` เดิมไว้เป็นไฟล์ rollback SQL ก่อนรัน migration
- **Rollback:**
  - กรณี RLS พลาด: รัน rollback SQL เพื่อคืน policy เดิม หรือกู้ Point-in-Time / Snapshot Backup ใน Supabase Dashboard

### 4.2 Firebase Hosting (`admin` และ `storefront`)
- **Backup:** Firebase Hosting เก็บ release history อัตโนมัติทุกครั้งที่ deploy
- **Rollback (คืนเวอร์ชันก่อนหน้าทันทีภายในไม่กี่วินาที):**
  - ไปที่ Firebase Console -> Hosting -> เลือก site (`myshop-preorder` หรือ `namfon-shop`) -> กด **Rollback** ที่ release ก่อนหน้า
  - หรือผ่าน CLI: `cmd /c "firebase hosting:rollback"`

### 4.3 Cloudflare Worker (`preorder-r2-upload`)
- **Backup:** เก็บโค้ดและ `wrangler.toml` ใน Git tag ก่อน deploy ทุกครั้ง
- **Rollback:**
  - ใน Cloudflare Dashboard -> Workers & Pages -> `preorder-r2-upload` -> Deployments -> กด **Rollback** ไปยัง deployment ก่อนหน้า
  - หรือผ่าน CLI เมื่อติดตั้งแล้ว: `wrangler rollback`
