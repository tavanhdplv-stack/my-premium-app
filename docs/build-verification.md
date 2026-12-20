# Build, Static Export & CSP Verification Report (`docs/build-verification.md`)

- **โฟลเดอร์ที่รัน:** `D:\my-first-webapp\my-premium-app`
- **วันเวลาที่รัน:** `2026-11-29 15:43 (+07:00)`
- **Production Deploy:** **ไม่ได้รัน** (เตรียมเฉพาะ build output และตรวจสอบความถูกต้อง)
- **Staging Preview URLs:** ยังไม่ได้ deploy preview channel (รอเจ้าของโปรเจกต์สร้าง staging Supabase project หรือยืนยันให้ deploy preview channel)

---

## 1. สรุปผลการรันคำสั่งตรวจสอบทั้งหมด

| ขั้นตอน | คำสั่ง | ผลลัพธ์ | รายละเอียด |
| :--- | :--- | :---: | :--- |
| Dependencies | `npm ci` | **PASS (exit 0)** | ติดตั้ง 375 packages จาก `package-lock.json` (`npm audit` รายงาน 7 moderate vulnerabilities; แจ้งเตือน `unrs-resolver@1.12.2` postinstall script) |
| Typecheck | `npx tsc --noEmit` | **PASS (exit 0)** | ผ่าน 0 errors |
| Lint | `npm run lint` (`eslint`) | **FAIL (exit 1)** | 932 problems: **617 errors** (541 ใน `app/`, 76 ใน root/legacy debug scripts & config) และ **315 warnings** — ส่วนใหญ่เป็น `@typescript-eslint/no-explicit-any`, `react-hooks/purity`, unused vars, และ `require()` ในสคริปต์เก่า |
| Unit/E2E Tests | *(ยังไม่มีสคริปต์ test ใน `package.json`)* | **N/A** | ยังไม่ได้ตั้งค่า test runner |
| Production Build | `npm run build` | **PASS (exit 0)** | Next.js 16.4.6 (Turbopack) compile 9.8s, TypeScript 17.2s, generate 12 static pages (7 app routes + `/_not-found`, `/icon.png`, `/apple-icon.png`) |
| Prepare Deploy Dirs | `node prepare_storefront.js` | **PASS (exit 0)** | สร้าง `out-admin/` และ `out-storefront/` พร้อมซิงก์ SHA-256 CSP hashes ลง `firebase.json` |

---

## 2. ผลการตรวจความสะอาดของ `out-admin/` และ `out-storefront/`

### `out-admin/`
- **HTML routes:** `index.html`, `storefront.html`, `orders.html`, `shop-manager.html`, `shop-manager/index.html`, `shipping.html`, `shipping/index.html`, `order-items.html`, `order-items/index.html`, `agent.html`, `agent/index.html`, `404.html`, `_not-found.html`
- **ไฟล์ต้องห้าม:** `.map` = **0**, `.env*` = **0**, `.sql` = **0**, debug scripts = **0**

### `out-storefront/`
- **HTML routes:** `index.html` (คัดลอกจาก `storefront.html`), `storefront.html`, `shipping.html`, `shipping/index.html`, `order-items.html`, `order-items/index.html`, `agent.html`, `agent/index.html`, `404.html`, `_not-found.html`
- **การตัดหน้าหลังบ้าน:** ยืนยันว่า `orders.html`, `orders.txt`, `shop-manager.html`, `shop-manager.txt`, และโฟลเดอร์ `shop-manager/` **ถูกลบออกทั้งหมด (False)**
- **ไฟล์ต้องห้าม:** `.map` = **0**, `.env*` = **0**, `.sql` = **0**, debug scripts = **0**

---

## 3. รายการ CSP SHA-256 Hashes ที่สร้างใหม่ใน `firebase.json`

### Target: `admin` (11 script hashes, ไม่มี `unsafe-inline` / `unsafe-eval` ใน `script-src`)
- `'sha256-B3sKVsFTghgGZ8jR8Xh7VFJG6kr9cX/5XFzjWrWuEtY='`
- `'sha256-C9DAo1IBrYtcr2yYUOMD7proOKNyRb15lwf1nFpNa0E='`
- `'sha256-FqkvhTE5Zs8aDYk8HUVR/U2if9/LxgoMOodl9XX34k0='`
- `'sha256-OBTN3RiyCV4Bq7dFqZ5a2pAXjnCcCYeTJMO2I/LYKeo='`
- `'sha256-TPZRH2QSvVnU7+QoXCW9tpc5B59+XeC7WiqQK1Cmq2o='`
- `'sha256-W0XXicp7cPB6sgKoEOSGb/FGMKpuAqTyzBs6CnEUn5E='`
- `'sha256-fdymJ/BhzpxwGfROraOHaho4mySDEhY4Sv+8fGfYpaE='`
- `'sha256-hSUw47CGS4dX1kBRtmiqA7pdX15siCoi1Alw1LXWHgg='`
- `'sha256-r1a3ZBZ1y7zoEnR/gR4CePnPRK8u6ExEI5Bp1fAtY8k='`
- `'sha256-xy75gZHM/gIrhziA6/AvLwqvStqKJWLvMTnLHiU9Jqs='`
- `'sha256-zww6ZHhf42CO6KIrYdKggDrVXBCxYG1cm7LTXzyy2FI='`

`connect-src`: `'self' https://*.supabase.co wss://*.supabase.co https://*.workers.dev https://*.r2.dev https://graph.facebook.com https://*.facebook.com https://open.tiktokapis.com`

### Target: `storefront` (8 script hashes, ไม่มี `unsafe-inline` / `unsafe-eval` ใน `script-src`)
- `'sha256-B3sKVsFTghgGZ8jR8Xh7VFJG6kr9cX/5XFzjWrWuEtY='`
- `'sha256-C9DAo1IBrYtcr2yYUOMD7proOKNyRb15lwf1nFpNa0E='`
- `'sha256-FqkvhTE5Zs8aDYk8HUVR/U2if9/LxgoMOodl9XX34k0='`
- `'sha256-OBTN3RiyCV4Bq7dFqZ5a2pAXjnCcCYeTJMO2I/LYKeo='`
- `'sha256-fdymJ/BhzpxwGfROraOHaho4mySDEhY4Sv+8fGfYpaE='`
- `'sha256-hSUw47CGS4dX1kBRtmiqA7pdX15siCoi1Alw1LXWHgg='`
- `'sha256-xy75gZHM/gIrhziA6/AvLwqvStqKJWLvMTnLHiU9Jqs='`

`connect-src`: `'self' https://*.supabase.co wss://*.supabase.co https://*.workers.dev https://*.r2.dev`

> **หมายเหตุการตรวจสอบ CSP runtime:** ตรวจโครงสร้าง directive แล้วครอบคลุม Supabase (HTTP + WebSocket), Cloudflare Workers/R2, Google Fonts, และ Facebook/TikTok (เฉพาะ `admin`) แต่ยัง **ไม่ได้ทดสอบโหลดจริงบน Staging URL ด้วย Browser** เพื่อยืนยันว่าไม่มี CSP violation runtime error
