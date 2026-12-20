# Security & Functional Acceptance Criteria (`docs/acceptance-criteria.md`)

> **สถานะเอกสาร:** Draft สำหรับตรวจรับก่อนเปิดใช้งานจริง (รอเจ้าของโปรเจกต์และ Codex ยืนยันรายการทดสอบ)

---

## 1. การแยกข้อมูลหลายร้าน (Multi-Shop / Tenant Isolation)

- [ ] **AC-TENANT-01 (Direct REST Read Isolation):** ใช้ JWT ของบัญชีร้าน A ยิงคำขอตรงไปที่ Supabase REST (`/rest/v1/orders`, `/rest/v1/storefront_orders`, `/rest/v1/wallets`, `/rest/v1/transactions`, `/rest/v1/stocks`, `/rest/v1/agents`, `/rest/v1/notes`) โดยระบุ filter `shop_id=eq.<shop_b>` → ต้องได้ `0 rows` (หรือ `403`) เสมอ
- [ ] **AC-TENANT-02 (Direct REST Write Tampering):** ใช้ JWT ของบัญชีร้าน A พยายาม `INSERT`, `UPDATE` หรือ `DELETE` แถวโดยปลอม `shop_id = '<shop_b>'` ใน payload หรือเปลี่ยน `id` เป็นของร้าน B → ฐานข้อมูลต้องปฏิเสธด้วย RLS error ทุกตาราง
- [ ] **AC-TENANT-03 (Storefront Settings Integrity):** ร้าน A ไม่สามารถแก้ไข `storefront_settings` (เช่น `bcel_qr_image`, `bcel_account_number`, `shop_phone`) ของร้าน B ได้ไม่ว่าผ่าน UI หรือ REST API
- [ ] **AC-TENANT-04 (Sub-Shop Feature Flags):** หาก Super Admin ปิด `allowStorefront` หรือ `allowChatRoom` ของร้าน B การเข้าถึงหน้าร้านหรือห้องแชทของร้าน B ต้องถูกปฏิเสธทั้งฝั่ง UI และฝั่ง Server/RLS

---

## 2. การเข้าถึงของลูกค้าทั่วไป (Customer / Guest / `anon`)

- [ ] **AC-GUEST-01 (No Bulk Order Enumeration):** ใช้ `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ไม่ล็อกอิน) เรียก `GET /rest/v1/storefront_orders` หรือ `GET /rest/v1/orders` → ต้องได้ `0 rows` หรือ `401/403` (ต้องไม่เห็นออเดอร์ใด ๆ ของลูกค้าคนอื่น)
- [ ] **AC-GUEST-02 (Scoped Order Tracking):** ลูกค้าเปิดหน้าติดตามออเดอร์ใน `/storefront` ต้องดูได้เฉพาะออเดอร์ที่ระบุ `(order_id + customer_phone)` ถูกต้องตรงกัน (หรือ signed token ของออเดอร์นั้น) และหากกรอกผิดต้องไม่คืนข้อมูลออเดอร์คนอื่น
- [ ] **AC-GUEST-03 (No Public Mutations on Catalog/Settings/Status):** ผู้ใช้ `anon` ไม่สามารถ `INSERT`/`UPDATE`/`DELETE` บน `storefront_products`, `storefront_settings`, `wallets`, `transactions`, `stocks`, `agents`, `notes` หรือเปลี่ยน `status` ของ `storefront_orders` ได้
- [ ] **AC-GUEST-04 (Credential & Config Non-Exposure):** ผู้ใช้ `anon` ไม่สามารถอ่าน `___SHOP_USER_*`, `pinHash`, staff login records, หรือ `___SYSTEM_SETTINGS*` จาก Supabase REST API ได้
- [ ] **AC-GUEST-05 (Customer Self-Service Links):** ลิงก์ `/shipping` และ `/order-items` ที่ไม่มี signed token ที่ถูกต้องหรือหมดอายุแล้ว ต้องไม่สามารถอ่านหรือแก้ไขข้อมูลออเดอร์ได้

---

## 3. สิทธิ์พนักงานและตัวแทน (Staff RBAC & Agent Portal)

- [ ] **AC-RBAC-01 (Sales Role Restriction):** พนักงาน role `sales` (default permissions) ไม่สามารถอ่านข้อมูลต้นทุน/กำไร, `wallets`, `transactions` หรือลบออเดอร์ได้ ทั้งจากหน้า UI และจากการยิง API โดยตรง
- [ ] **AC-RBAC-02 (Warehouse Role Restriction):** พนักงาน role `warehouse` จัดการสต็อกและสถานะจัดส่งได้ แต่ไม่สามารถดูต้นทุน/กำไร, กระเป๋าเงิน, ค่าใช้จ่าย หรือลบออเดอร์ได้
- [ ] **AC-RBAC-03 (Paused Staff Immediate Lockout):** เมื่อเจ้าของร้านเปลี่ยนสถานะพนักงานเป็น `paused` หรือเปลี่ยน permission ของพนักงาน การเรียก API ครั้งถัดไปต้องถูกปฏิเสธทันทีโดยไม่รอครบ 30 วัน
- [ ] **AC-RBAC-04 (Agent Isolation):** ตัวแทน A ที่ `/agent` เห็นเฉพาะราคาส่งที่อนุญาตและออเดอร์/คอมมิชชันของตนเอง ไม่สามารถดูออเดอร์ของตัวแทน B หรือแก้เปอร์เซ็นต์ค่าคอมมิชชันเองได้

---

## 4. Session, Authentication & Logout

- [ ] **AC-AUTH-01 (Server-Side Credential Verification):** การล็อกอินด้วยเบอร์โทร + PIN ต้องตรวจสอบฝั่ง Server (Supabase Auth หรือ Edge Function) และไม่ส่ง `pinHash` กลับไปที่ Browser
- [ ] **AC-AUTH-02 (Brute-Force Protection):** การกรอก PIN ผิดซ้ำเกินเกณฑ์ (เช่น 5 ครั้งต่อเบอร์/IP) ต้องถูก rate-limit หรือหน่วงเวลาฝั่ง Server
- [ ] **AC-AUTH-03 (Logout & Expiry Invalidation):** หลังกดออกจากระบบ (Logout) หรือ session หมดอายุ การนำ token เดิมกลับมาเรียก API/RLS ต้องล้มเหลว (`401`) และหน้า Admin/Manager ต้องบังคับกลับไปหน้าล็อกอิน

---

## 5. การอัปโหลด ลบไฟล์ และความเป็นส่วนตัวของสลิป

- [ ] **AC-MEDIA-01 (Private Payment Slips):** สลิปโอนเงิน (`payment_slip_url`) ต้องไม่เป็น public URL ที่เปิดดูได้โดยไม่มีสิทธิ์ ต้องเข้าถึงผ่าน Signed URL อายุสั้นเฉพาะผู้มีสิทธิ์เท่านั้น
- [ ] **AC-MEDIA-02 (Upload Validation):** การอัปโหลดไฟล์ที่ไม่ใช่รูปภาพจริง (magic bytes ไม่ตรง JPEG/PNG/WebP/GIF) หรือขนาดเกิน 10MB ต้องถูกปฏิเสธด้วย `415` / `413`
- [ ] **AC-MEDIA-03 (Authorized Delete Only):** endpoint `/delete` บน Cloudflare Worker ต้องปฏิเสธคำขอที่ไม่มี Server-verified session ของ Owner/Staff และห้ามลบรูปของร้านอื่น

---

## 6. ความสมบูรณ์ของ Build, Static Export & UX Flow หลัก

- [ ] **AC-BUILD-01 (Clean Export Separation):** `out-storefront/` ต้องไม่มี `orders.html`, `shop-manager.html`, `shop-manager/`, source maps (`.map`), `.env*`, หรือสคริปต์ดีบัก
- [ ] **AC-BUILD-02 (Strict CSP Compatibility):** หน้าทั้ง 2 target (`admin` และ `storefront`) โหลดผ่าน Firebase Hosting โดยไม่มี CSP violation error ใน Browser Console และเชื่อมต่อ Supabase/R2 ได้ปกติ
- [ ] **AC-UX-01 (Core Flows on Mobile & Desktop):**
  - ล็อกอินร้านหลัก / ร้านย่อย / พนักงาน / ตัวแทน → ใช้งานได้ตามสิทธิ์
  - ลูกค้าเลือกสินค้าใน `/storefront` → เพิ่มลงตะกร้า → ชำระเงิน (BCEL QR + อัปโหลดสลิป / COD) → ได้รหัสออเดอร์ → ติดตามสถานะได้ทันที
  - แอดมินอัปเดตสถานะออเดอร์ → ลูกค้าเห็นสถานะอัปเดตและไม่เห็นออเดอร์คนอื่น
