# คู่มือ Deploy ขึ้น Cloudflare Pages (`*.pages.dev`) ฟรี 100%

ระบบนี้รองรับการ Deploy แยก 2 เว็บขึ้น **Cloudflare Pages** (ฟรีไม่จำกัด Bandwidth + HTTPS อัตโนมัติ + สร้าง `_headers` CSP และ `_redirects` ให้อัตโนมัติผ่าน `prepare_storefront.js`):
1. **หลังบ้าน (Admin):** โฟลเดอร์ `out-admin` → เช่น `https://myshop-preorder.pages.dev`
2. **หน้าร้าน & ลิงก์ลูกค้า (`/shipping`, `/order-items`, `/agent`, `/stock`):** โฟลเดอร์ `out-storefront` → เช่น `https://myshop-store.pages.dev`

---

## วิธีที่ 1: เชื่อม GitHub ใน Cloudflare Dashboard (ง่ายที่สุด — Auto-Deploy ทุกครั้งที่ push)

### ขั้นที่ 1 — สร้างโปรเจกต์ **Admin** (`out-admin`)
1. เข้า [Cloudflare Dashboard](https://dash.cloudflare.com/) → เมนูซ้ายเลือก **Workers & Pages** → กด **Create** → แท็บ **Pages** → **Connect to Git**
2. เลือก Repository: `tavanhdplv-stack/my-premium-app` (branch `main`)
3. ตั้งค่า Build ดังนี้:
   - **Project name:** ตั้งชื่อโดเมนที่ต้องการ เช่น `myshop-preorder` (จะได้ `myshop-preorder.pages.dev`)
   - **Framework preset:** `None`
   - **Build command:** `npm run build:pages`
   - **Build output directory:** `out-admin`
4. กด **Environment variables (Production)** แล้วใส่ค่าจาก `.env.local`:
   - `NODE_VERSION` = `22`
   - `NEXT_PUBLIC_SUPABASE_URL` = *(ค่าจาก `.env.local`)*
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = *(ค่าจาก `.env.local`)*
   - `NEXT_PUBLIC_R2_UPLOAD_URL` = *(ค่าจาก `.env.local`)*
   - `NEXT_PUBLIC_ADMIN_URL` = `https://<ชื่อ-admin>.pages.dev`
   - `NEXT_PUBLIC_STOREFRONT_URL` = `https://<ชื่อ-storefront>.pages.dev`
5. กด **Save and Deploy**

### ขั้นที่ 2 — สร้างโปรเจกต์ **Storefront** (`out-storefront`)
ทำเหมือนขั้นที่ 1 แต่เปลี่ยนแค่ 2 จุด:
- **Project name:** ตั้งชื่อกลางๆ ที่เหมาะกับทุกร้าน เช่น `myshop-store` หรือ `laoshop-order` (จะได้ `myshop-store.pages.dev`)
- **Build output directory:** `out-storefront`
- ใส่ Environment variables ชุดเดียวกัน 6 ตัวข้างบน → กด **Save and Deploy**

---

## ขั้นที่ 3 (สำคัญมาก!): เปิดสิทธิ์ CORS ให้โดเมน `.pages.dev` ใหม่

เพื่อให้ **ล็อกอิน** และ **อัปโหลดรูป R2** ใช้งานได้บนโดเมน `.pages.dev` ใหม่ ต้องเพิ่มโดเมนทั้ง 2 ชื่อใน `ALLOWED_ORIGINS`:

### 1) Supabase Edge Function (`auth-session`)
ใน Supabase Dashboard → **Edge Functions** → **Secrets** (หรือรันผ่าน Supabase CLI) ตั้งค่า:
```text
ALLOWED_ORIGINS=https://myshop-preorder.web.app,https://myshop-preorder.firebaseapp.com,https://namfon-shop.web.app,https://namfon-shop.firebaseapp.com,https://*.<ชื่อ-admin>.pages.dev,https://*.<ชื่อ-storefront>.pages.dev,http://localhost:3000
```
*(แล้ว deploy ฟังก์ชัน `auth-session` ใหม่ 1 ครั้งเพื่อให้รองรับรูปแบบ `https://*.<ชื่อโปรเจกต์>.pages.dev`)*

### 2) Cloudflare R2 Upload Worker (`cloudflare/r2-upload-worker/wrangler.toml`)
เพิ่มโดเมน `.pages.dev` ต่อท้าย `ALLOWED_ORIGINS` ใน `cloudflare/r2-upload-worker/wrangler.toml` แล้วรัน:
```powershell
cmd /c "npx wrangler deploy --config cloudflare/r2-upload-worker/wrangler.toml"
```

---

## วิธีที่ 2: Deploy จากเครื่อง Windows โดยตรง (ด้วย Wrangler CLI)

```powershell
# ล็อกอิน Cloudflare ครั้งแรก
cmd /c "npx wrangler login"

# Build 1 ครั้ง (สร้างทั้ง out-admin และ out-storefront พร้อม _headers / _redirects)
cmd /c "npm run build:pages"

# Deploy หลังบ้าน (เปลี่ยนชื่อ project-name ตามที่ต้องการ)
cmd /c "npx wrangler pages deploy out-admin --project-name=myshop-preorder"

# Deploy หน้าร้าน + /shipping + /order-items
cmd /c "npx wrangler pages deploy out-storefront --project-name=myshop-store"
```
