# PreOrder & Multi-Shop Storefront Web App (`my-premium-app`)

แอปพลิเคชันเว็บสำหรับจัดการร้านพรีออเดอร์ สต็อกสินค้า การเงิน/กระเป๋าเงิน ตัวแทนจำหน่าย และหน้าร้านค้าออนไลน์แบบหลายร้าน (Multi-Shop) พัฒนาด้วย **Next.js 16 (App Router, Static Export)** + **Supabase** + **Cloudflare R2 Upload Worker** และดีพลอยเป็น Static Hosting บน **Firebase Hosting** แยก 2 เป้าหมาย (`admin` และ `storefront`)

---

## บทบาทผู้ใช้ (User Roles)

1. **Super Admin / เจ้าของร้านหลัก (Primary Shop Owner)** — จัดการออเดอร์ สต็อก กระเป๋าเงิน รายรับ-รายจ่าย ใบเสร็จ ห้องแชท หน้าร้านออนไลน์ และสร้าง/จัดการบัญชีร้านค้าย่อยและโควต้า
2. **เจ้าของร้านค้าย่อย (Shop Owner)** — เข้าสู่ระบบด้วยเบอร์โทร + PIN เพื่อจัดการข้อมูลและหน้าร้านของร้านตนเอง (ตามสิทธิ์ `allowStorefront` / `allowChatRoom`)
3. **พนักงานร้าน (Staff: `sales`, `warehouse`, `manager`)** — เข้าใช้งานระบบหลังบ้านตามสิทธิ์ย่อย (`canViewCostProfit`, `canViewWallet`, `canViewDashboard`, `canDeleteOrder`, `canManageStock`, `canManageExpenses`, `canManageAgents`)
4. **ตัวแทนจำหน่าย (Agent / Reseller)** — เข้าสู่ระบบที่ `/agent` เพื่อดูราคาส่ง ส่งออเดอร์ และติดตามค่าคอมมิชชัน/การถอนเงิน
5. **ลูกค้าหน้าร้าน (Customer)** — เลือกซื้อสินค้าผ่าน `/storefront` (หรือ `/` บนโดเมน storefront), ชำระเงินผ่าน BCEL QR / COD, ติดตามสถานะออเดอร์ และกรอกข้อมูลผ่านลิงก์ `/shipping` หรือ `/order-items`

---

## หน้าหลักและ Flow สำคัญ

| Route | ไฟล์ | บทบาทและ Flow การใช้งาน | Target ที่เผยแพร่ |
| :--- | :--- | :--- | :--- |
| `/` | `app/page.tsx` | ระบบหลังบ้านหลัก: ล็อกอินด้วยเบอร์โทร + PIN, แดชบอร์ด, ออเดอร์, สต็อก, กระเป๋าเงิน, ค่าใช้จ่าย, ตัวแทน, แชท, ตั้งค่าร้าน | `admin` |
| `/storefront` | `app/storefront/page.tsx` | หน้าร้านออนไลน์: เลือกสินค้า, ตะกร้า, สั่งซื้อ + แนบสลิป (BCEL QR / COD), ติดตามออเดอร์แบบ Realtime (ถูกคัดลอกเป็น `index.html` ใน `out-storefront/`) | `storefront` (root `/`) และ `admin` |
| `/shop-manager` | `app/shop-manager/page.tsx` | หน้าจัดการหน้าร้านแบบ Standalone สำหรับเจ้าของร้าน | `admin` เท่านั้น (ถูกลบออกจาก `out-storefront/`) |
| `/orders` | `app/orders/page.tsx` | หน้าจัดการออเดอร์แบบแยก | `admin` เท่านั้น (ถูกลบออกจาก `out-storefront/`) |
| `/shipping` | `app/shipping/page.tsx` | ลิงก์ให้ลูกค้ากรอก/ตรวจสอบข้อมูลจัดส่ง (จังหวัด เมือง ขนส่ง) | `admin` และ `storefront` |
| `/order-items` | `app/order-items/page.tsx` | ลิงก์ให้ลูกค้าเพิ่ม/ยืนยันรายการสินค้าในออเดอร์ | `admin` และ `storefront` |
| `/agent` | `app/agent/page.tsx` | พอร์ทัลตัวแทนจำหน่าย: ล็อกอิน, ดูแค็ตตาล็อกราคาส่ง, ส่งออเดอร์, ดูยอดคอมมิชชัน | `admin` และ `storefront` |

---

## คำสั่งติดตั้ง พัฒนา Build และเตรียม Deploy

> บน Windows PowerShell หากระบบบล็อกสคริปต์ `.ps1` ให้รันผ่าน `cmd /c "..."` หรือใช้ Command Prompt / Git Bash

### 1. ติดตั้ง Dependencies และตั้งค่า Environment

```bash
npm install
cp .env.example .env.local
```

กรอกค่าจริงใน `.env.local` (ห้าม commit `.env.local` หรือส่งค่าลับเข้า Git)

### 2. รันโหมดพัฒนา (Local Development)

```bash
npm run dev
```

เปิดใช้งานที่ `http://localhost:3000` (หน้าร้านอยู่ที่ `http://localhost:3000/storefront`)

### 3. Build และเตรียมไฟล์สำหรับ Deploy (ยังไม่ขึ้น Production)

```bash
npm run build
node prepare_storefront.js
```

- `npm run build` สร้าง static export ไว้ใน `out/` และคัดลอก `public/version.txt` ไปยัง `out/version.txt`
- `node prepare_storefront.js` สร้าง `out-admin/` และ `out-storefront/` (ตั้ง `storefront.html` เป็น `index.html`, ลบ route หลังบ้านออกจาก `out-storefront/`, และซิงก์ SHA-256 CSP hashes ลงใน `firebase.json`)

### 4. คำสั่ง Deploy ไปยัง Firebase Hosting (รันเมื่อเจ้าของโปรเจกต์ตรวจสอบแล้วเท่านั้น)

```bash
npm run deploy:storefront   # hosting:storefront (site: namfon-shop)
npm run deploy:admin        # hosting:admin (site: myshop-preorder)
npm run deploy:all          # ทั้ง 2 target
```

---

## Environment Variables (เฉพาะชื่อตัวแปร)

ดูรูปแบบค่าตัวอย่างปลอมทั้งหมดใน `.env.example`:

- **Frontend (`NEXT_PUBLIC_*`)**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_STOREFRONT_SUPABASE_URL`, `NEXT_PUBLIC_STOREFRONT_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_R2_UPLOAD_URL`, `NEXT_PUBLIC_R2_UPLOAD_KEY`, `NEXT_PUBLIC_FB_PAGE_ACCESS_TOKEN`, `NEXT_PUBLIC_TIKTOK_CLIENT_KEY` *(ส่วน `NEXT_PUBLIC_APP_BUILD_ID` สร้างอัตโนมัติใน `next.config.ts`)*
- **Server / Local Scripts**: `OPENAI_API_KEY`
- **Supabase Edge Function (`supabase/functions/facebook-webhook`)**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FB_VERIFY_TOKEN`, `FB_APP_SECRET`
- **Cloudflare Worker (`cloudflare/r2-upload-worker`)**: `UPLOAD_KEY`, `ALLOWED_ORIGINS`, `PUBLIC_URL`, `OPENAI_API_KEY` (และ binding `IMAGES_BUCKET`)

---

## ฐานข้อมูล SQL และไฟล์ที่เกี่ยวข้อง

- `storefront_schema.sql` — DDL + seed + policy เดิมของตารางหน้าร้าน (**มีความเสี่ยงสูงมาก:** เปิด `FOR ALL USING (true)` และ `SELECT/UPDATE USING (true)` ให้สาธารณะ)
- `setup_multishop_database.sql` และ `update_multishop.sql` — สคริปต์เพิ่มคอลัมน์ `shop_id` และ index (ยังไม่ได้เพิ่ม RLS แยกตามร้าน)
- `supabase/security_hardening.sql` — trigger ป้องกันลบ system notes หลัก 3 แถว + indexes
- `supabase/DATABASE_SECURITY_NOTES.md` — ตารางจำแนกข้อมูลอ่อนไหว (PII / Financial / Auth), SQL ตรวจ `pg_policies` จริง และข้อควรระวังก่อนแก้ RLS

---

## ข้อจำกัด ความขัดแย้งของการตั้งค่า และความเสี่ยงที่ทราบ

1. **ความขัดแย้งของไฟล์ Deploy (`netlify.toml` vs `next.config.ts` / `firebase.json`)**:
   - `next.config.ts` ใช้ `output: "export"` และสคริปต์หลักใน `package.json` ดีพลอยไป **Firebase Hosting** (`out-admin` / `out-storefront`)
   - `netlify.toml` ยังตั้ง `publish = ".next"` ร่วมกับ `@netlify/plugin-nextjs` ซึ่งขัดแย้งกับ `output: "export"` (คงไฟล์เดิมไว้โดยไม่ลบจนกว่าจะยืนยันเป้าหมาย deploy)
2. **ความปลอดภัยฐานข้อมูล Supabase & Multi-Shop Isolation (เร่งด่วน)**:
   - Policy ใน `storefront_schema.sql` เปิดสาธารณะทั้ง `SELECT`, `INSERT`, `UPDATE`, `DELETE` บน `storefront_products`, `storefront_orders`, `storefront_settings`
   - ระบบล็อกอินใน `app/lib/authUtils.ts` ตรวจ PIN ฝั่ง Browser ผ่านตาราง `notes` โดยไม่ใช้ Supabase Auth JWT และ `app/lib/shopFilter.ts` กรองข้อมูลหลายร้านฝั่ง Client เท่านั้น
   - `app/storefront/components/OrderTrackerModal.tsx` ดึง `storefront_orders` ทั้งร้านมาที่ Browser ก่อนกรองใน UI
   - **ห้ามเปิด deny-all RLS ก่อนปรับ Auth** มิฉะนั้นหน้า Admin และ Storefront จะใช้งานไม่ได้
3. **Firebase Rules**:
   - โปรเจกต์นี้ใช้เฉพาะ **Firebase Hosting** (ไม่มี Firebase SDK / Firestore / Storage ในโค้ด) แต่ควรตรวจใน Firebase Console ของ `myshop-preorder` ซ้ำว่าไม่ได้เปิด Firestore/Storage ทิ้งไว้
4. **ความเสี่ยงของคีย์ฝั่ง Client**:
   - ควรย้าย `NEXT_PUBLIC_FB_PAGE_ACCESS_TOKEN` และ `NEXT_PUBLIC_R2_UPLOAD_KEY` ออกจากการฝังตรงใน client bundle
5. **สคริปต์เก่าในรากโปรเจกต์**:
   - ไฟล์สคริปต์ดีบักเก่าหลายไฟล์ที่อยู่ในราก `D:\my-first-webapp\my-premium-app\` ถูกคงไว้ตามเดิมโดยไม่ได้ลบ (ไม่ควรถูก deploy หรือใช้งานบน production และควรตรวจว่าไม่มีคีย์จริงตกค้างก่อน push Git)
