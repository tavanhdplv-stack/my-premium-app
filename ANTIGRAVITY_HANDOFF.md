# ANTIGRAVITY HANDOFF — `D:\my-first-webapp\my-premium-app`

> **สถานะการเตรียมงาน:** คัดลอกซอร์สโค้ดล่าสุด (`app/`, `public/`, `supabase/`, `cloudflare/r2-upload-worker/`, config files) จาก `C:\Users\Acer\OneDrive\Desktop\my-first-webapp\my-premium-app` มาไว้ที่ `D:\my-first-webapp\my-premium-app` ครบถ้วนแล้ว โดย **ไม่แตะ `.env.local`**, **ไม่คัดลอกค่าลับ/credentials/build cache**, และ **คงไฟล์ SQL เดิม (`storefront_schema.sql`, `setup_multishop_database.sql`, `update_multishop.sql`) และ `netlify.toml` ไว้ครบ**

---

## 1. ไฟล์และโฟลเดอร์ที่เติม/อัปเดตใน `D:\my-first-webapp\my-premium-app`

- `app/` (82 ไฟล์) — ซอร์สโค้ด Next.js App Router ครบทุก route, components, lib, storefront และ types
- `public/` (30 ไฟล์) — โลโก้, ไอคอน, `manifest.json`, `manifest-shop.json`, `sw.js`, `version.txt`, ไฟล์ verification
- `supabase/` — `security_hardening.sql`, `DATABASE_SECURITY_NOTES.md`, และ `functions/facebook-webhook/index.ts`
- `cloudflare/r2-upload-worker/` — `src/index.js`, `cors.json`, `wrangler.toml` (ไม่คัดลอก `.wrangler/` cache)
- `scripts/` — เฉพาะสคริปต์ปลอดภัย (`make_icons.py`, `patch-tiktok-verify.js`); **จงใจข้าม** 6 สคริปต์ดีบักเก่าที่มี hardcoded key/token
- ไฟล์ตั้งค่าที่อัปเดตให้ตรงกับซอร์สล่าสุด: `package.json` (Next.js 16.4.6 + `openai`), `package-lock.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `firebase.json`, `.firebaserc`, `prepare_storefront.js`, `.gitignore`, `.env.example` (ค่าตัวอย่างปลอมเท่านั้น), `README.md`, `ANTIGRAVITY_HANDOFF.md`
- ไฟล์เดิมที่คงไว้ไม่ลบ: `storefront_schema.sql`, `setup_multishop_database.sql`, `update_multishop.sql`, `netlify.toml`, `.env.local` (ไม่ได้แก้ไขหรือเปิดอ่านค่าลงในเอกสาร)

---

## 2. Routes และ Flow สำหรับตรวจโค้ด / UX / ความปลอดภัย

1. `/` (`app/page.tsx`) — ระบบหลังบ้านหลัก (Phone + PIN login, dashboard, orders, stocks, wallets, expenses, bills, agents, chat inbox, storefront manager, settings)
2. `/storefront` (`app/storefront/page.tsx`) — หน้าร้านออนไลน์ลูกค้า (product grid, detail modal, cart, checkout BCEL QR / COD, live order tracker)
3. `/shop-manager` (`app/shop-manager/page.tsx`) — จัดการหน้าร้านแบบ standalone (เฉพาะ target `admin`)
4. `/orders` (`app/orders/page.tsx`) — หน้าออเดอร์หลังบ้าน (เฉพาะ target `admin`)
5. `/shipping` (`app/shipping/page.tsx`) — ลิงก์ลูกค้ากรอกข้อมูลจัดส่ง
6. `/order-items` (`app/order-items/page.tsx`) — ลิงก์ลูกค้าเพิ่ม/ยืนยันรายการสินค้า
7. `/agent` (`app/agent/page.tsx`) — พอร์ทัลตัวแทนจำหน่าย

ไฟล์สำคัญด้านความปลอดภัยและ Multi-Shop:
- `app/lib/supabase.ts`, `app/lib/supabaseStorefront.ts`
- `app/lib/authUtils.ts` (client-side PIN hash & `notes` storage)
- `app/lib/shopFilter.ts` (client-side `shop_id` / `[SHOP:slug]` filtering)
- `app/storefront/storeData.ts` และ `app/storefront/components/OrderTrackerModal.tsx`
- `storefront_schema.sql`, `setup_multishop_database.sql`, `update_multishop.sql`, `supabase/security_hardening.sql`, `supabase/DATABASE_SECURITY_NOTES.md`
- `cloudflare/r2-upload-worker/src/index.js`

---

## 3. วิธีรันและวิธี Build

> หมายเหตุ: หาก `node_modules/` ในโฟลเดอร์ `D:` ยังไม่อัปเดตตรงกับ `package.json` ใหม่ (Next.js 16.4.6 + `openai`) ให้รัน `npm install` ก่อน build

```bash
npm install
npm run dev                 # http://localhost:3000 (storefront: /storefront)
npm run build               # สร้าง static export -> out/
node prepare_storefront.js  # สร้าง out-admin/ & out-storefront/ + ซิงก์ CSP ใน firebase.json
```

บน PowerShell ที่บล็อก `.ps1` ให้ใช้ `cmd /c "npm run build && node prepare_storefront.js"`

---

## 4. Environment Variables (เฉพาะชื่อตัวแปร)

- Frontend: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_STOREFRONT_SUPABASE_URL`, `NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_R2_UPLOAD_URL`, `NEXT_PUBLIC_R2_UPLOAD_KEY`, `NEXT_PUBLIC_FB_PAGE_ACCESS_TOKEN`, `NEXT_PUBLIC_TIKTOK_CLIENT_KEY`
- Auto-generated in `next.config.ts`: `NEXT_PUBLIC_APP_BUILD_ID`
- Server / Script: `OPENAI_API_KEY`
- Supabase Edge Function: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FB_VERIFY_TOKEN`, `FB_APP_SECRET`
- Cloudflare Worker: `UPLOAD_KEY`, `ALLOWED_ORIGINS`, `PUBLIC_URL`, `OPENAI_API_KEY`

---

## 5. บริการ Deploy และข้อขัดแย้ง

- **บริการหลัก:** Firebase Hosting (โปรเจกต์ `myshop-preorder`)
  - Target `admin` → site `myshop-preorder` → `out-admin/` (`npm run deploy:admin`)
  - Target `storefront` → site `namfon-shop` → `out-storefront/` (`npm run deploy:storefront`)
- **สถานะ CLI:** `firebase` CLI ติดตั้งแล้วและล็อกอินบัญชีไว้แล้ว (ยังไม่ได้สั่ง deploy production)
- **ข้อขัดแย้ง:** `netlify.toml` (`publish = ".next"`, `@netlify/plugin-nextjs`) ขัดแย้งกับ `output: "export"` ใน `next.config.ts`

---

## 6. สิ่งที่ยังขาดหรือยังต้องตรวจต่อ

1. **ผล Export ของ `pg_policies` และ `pg_tables` จริงจาก Supabase Production** (ดู SQL ใน `supabase/DATABASE_SECURITY_NOTES.md`) เพื่อยืนยัน policy ที่รันอยู่จริงเทียบกับ `storefront_schema.sql`
2. **แผนแก้ Auth + RLS + Multi-Shop Isolation** (ย้ายการตรวจ PIN ออกจากฝั่ง Browser, ปิด `anon` บนตารางออเดอร์/ตั้งค่า/บัญชี/การเงิน, ทำ RPC ติดตามออเดอร์แบบไม่ดึงออเดอร์คนอื่น)
3. **ตรวจ Firebase Console** ของ `myshop-preorder` ว่าไม่ได้เปิด Firestore/Realtime DB/Storage ทิ้งไว้
4. **รัน `npm install` + `npm run build` ใน `D:\my-first-webapp\my-premium-app`** (ฝั่งต้นทาง `C:` ผ่าน build 100% แล้ว แต่ฝั่ง `D:` ยังไม่ได้รัน `npm install` / `build` เพื่อรอให้ตรวจ `.env.local` และ dependencies ก่อน)
5. **ตรวจสคริปต์ดีบักเก่าที่ตกค้างในราก `D:\my-first-webapp\my-premium-app\`** (เช่น `check_*.js`, `fix-*.js`, `migrate-*.mjs`) ก่อน push Git ว่าไม่มีข้อมูลหรือคีย์จริงหลงเหลืออยู่

---

## 7. ข้อมูลที่ Codex ยังต้องใช้เพื่อทำงานต่อได้เต็มที่

ซอร์สโค้ดและ config หลักอยู่ในโฟลเดอร์แล้ว ไม่ต้องคัดลอก `node_modules/`, `.env.local` หรือ credentials มาเพิ่ม สิ่งที่ยังต้องเตรียมคือสถานะระบบจริงและข้อกำหนดที่ยืนยันได้ โดย **ห้ามใส่ secret หรือข้อมูลลูกค้าจริงใน repo, prompt, log หรือภาพหน้าจอ**

### A. ผลตรวจฐานข้อมูลจริงแบบอ่านอย่างเดียว

- รัน SQL สำหรับ `pg_policies` และ `pg_tables` ใน `supabase/DATABASE_SECURITY_NOTES.md` แล้วบันทึกผลเฉพาะชื่อ table/policy, command, roles, `qual`, `with_check` และสถานะ RLS
- เพิ่มรายการ grants และ Storage bucket policies ที่มีผลจริง
- ลบ/ปิดบังข้อมูลแถวจริง, email, เบอร์โทร, access token และ project secrets ก่อนนำผลมาใส่ในไฟล์
- ยืนยันว่า Production ใช้ Supabase project และ schema ชุดใด; หากมี staging ให้ใช้ staging สำหรับงานแก้ policy และทดสอบก่อน

### B. ข้อกำหนดสิทธิ์ที่เจ้าของโปรเจกต์ยืนยัน

เพิ่ม `docs/access-matrix.md` โดยระบุสำหรับ Super Admin, Shop Owner, Staff แต่ละ role, Agent และ Customer ว่าอ่าน/สร้าง/แก้ไข/ลบข้อมูลประเภทใดได้ รวมถึงระบุการเข้าถึงออเดอร์แบบ guest, ลิงก์ติดตาม, สลิป, แชท, การคืนเงิน และการจัดการร้านย่อย

เพิ่ม `docs/acceptance-criteria.md` เป็นกรณีทดสอบที่คาดหวัง เช่น:

- บัญชีร้าน A อ่านหรือแก้ข้อมูลร้าน B ไม่ได้ แม้เปลี่ยน `shop_id` หรือเรียก Supabase REST โดยตรง
- ลูกค้าติดตามได้เฉพาะออเดอร์ของตน โดยใช้วิธียืนยันตัวที่ตกลงไว้
- ผู้ใช้ทั่วไปจัดการสินค้า การตั้งค่าร้าน ยอดเงิน พนักงาน และสถานะออเดอร์ไม่ได้
- พนักงานเห็น/ทำได้เฉพาะตาม role และ permission ที่เจ้าของร้านกำหนด
- logout/หมดอายุ session แล้วใช้ข้อมูลหรือเรียกสิทธิ์เดิมต่อไม่ได้
- อัปโหลดและลบไฟล์ได้ตามประเภทผู้ใช้; สลิปต้องไม่เป็น public URL

### C. สภาพแวดล้อมสำหรับตรวจและทดสอบ

- สร้างบัญชีและข้อมูลจำลองใน staging แยกตาม role; ให้คำสั่งสร้าง/reset ข้อมูลแทนการส่งรหัสผ่านจริง
- ระบุ staging URL ของ Admin/Storefront, browser/device ที่ใช้จริง และ flow สำคัญที่ต้องตรวจ
- ใช้ Supabase/Firebase/Cloudflare CLI ที่เจ้าของโปรเจกต์ล็อกอินในเครื่องแล้ว; แจ้งเพียงว่าพร้อมหรือไม่พร้อม ไม่ส่ง token หรือ session file
- ตรวจว่าค่า secrets ชื่อที่โค้ดเรียกใช้ถูกตั้งใน dashboard/Worker แล้วหรือไม่ โดยตอบเพียง “ตั้งแล้ว/ยังไม่ได้ตั้ง” และห้ามส่งค่า
- เตรียม backup/rollback procedure สำหรับ schema, policies, Worker และ static site ก่อนแก้ production

### D. ผล build และการเผยแพร่

- รัน `npm ci`, lint, typecheck, tests ที่มี และ `npm run build` ในโฟลเดอร์ `D:\my-first-webapp\my-premium-app`; ส่งผลสำเร็จ/ข้อผิดพลาดพร้อม log ที่ลบ secrets แล้ว
- ทดสอบ `node prepare_storefront.js` และตรวจว่าไฟล์ `out-admin/` กับ `out-storefront/` มี routes ที่ถูกต้อง โดยไม่มี source map, `.env*`, debug scripts หรือ credentials
- ระบุ preview URLs ที่ได้จาก staging และวันเวลาที่ build; ไม่ deploy production จนกว่าเจ้าของโปรเจกต์จะสั่ง target ชัดเจน
- หากมีการปรับ CSP อัตโนมัติ ให้แนบรายการ hash ที่สร้างใหม่และยืนยันว่า routes ทั้งสอง target ยังโหลด assets/integrations ที่จำเป็น

### E. สรุปที่ขอให้ส่งกลับ

1. ผล policy/grants/bucket policy จริงที่ผ่านการปิดบังข้อมูลแล้ว
2. `docs/access-matrix.md` และ `docs/acceptance-criteria.md` ที่เจ้าของโปรเจกต์ยืนยัน
3. staging URLs และผล build/lint/typecheck/test ล่าสุด
4. สถานะ backup/rollback และ secrets ที่ตั้งแล้วหรือยัง โดยไม่แสดงค่า
5. รายการความเสี่ยงที่ยังต้องตัดสินใจหรือยังตรวจจาก repo ไม่ได้
