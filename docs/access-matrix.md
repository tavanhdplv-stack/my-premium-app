# Access Control Matrix (`docs/access-matrix.md`)

> **สถานะเอกสาร:** Draft อ้างอิงจากโค้ดจริง (`app/lib/authUtils.ts`, `app/lib/staffUtils.ts`, `app/lib/shopFilter.ts`, `app/storefront/storeData.ts`, `app/lib/agentUtils.ts`) — **รอเจ้าของโปรเจกต์ตรวจทานและยืนยันก่อนนำไปเขียน RLS Policies จริง**

---

## 1. บทบาทผู้ใช้ (Roles)

| Role | คำอธิบาย | ขอบเขตข้อมูล (`shop_id`) |
| :--- | :--- | :--- |
| **Super Admin** | เจ้าของร้านหลัก (`namfon`) ที่ดูแลระบบ Multi-Shop | ร้านหลัก + จัดการบัญชี/โควต้า/สิทธิ์เปิดฟีเจอร์ของร้านย่อย (ไม่ควรดูข้อมูลส่วนตัวลูกค้าของร้านย่อยโดยไม่จำเป็น เว้นแต่มี audit log) |
| **Shop Owner** | เจ้าของร้านแต่ละร้าน | เฉพาะ `shop_id` ของตนเอง 100% |
| **Staff — Manager** | ผู้จัดการร้าน (default: ดูต้นทุน/กำไร, แดชบอร์ด, ลบออเดอร์, จัดการสต็อก, ค่าใช้จ่าย, ตัวแทน; **ซ่อนกระเป๋าเงิน**) | เฉพาะ `shop_id` ของร้านตน และตาม `StaffPermissions` ที่เจ้าของร้านกำหนด |
| **Staff — Warehouse** | พนักงานคลังสินค้า (default: จัดการสต็อกเท่านั้น; ซ่อนต้นทุน/กำไร, กระเป๋าเงิน, แดชบอร์ด, ลบออเดอร์, ค่าใช้จ่าย, ตัวแทน) | เฉพาะ `shop_id` ของร้านตน และตาม `StaffPermissions` |
| **Staff — Sales** | แอดมินขาย/ตอบลูกค้า (default: สร้าง/แก้ไขออเดอร์, บิล, COD, แชท; ซ่อนต้นทุน/กำไร, กระเป๋าเงิน, แดชบอร์ด, ลบออเดอร์, สต็อก, ค่าใช้จ่าย, ตัวแทน) | เฉพาะ `shop_id` ของร้านตน และตาม `StaffPermissions` |
| **Agent (Reseller)** | ตัวแทนจำหน่ายเข้าสู่ระบบที่ `/agent` | เฉพาะแค็ตตาล็อกราคาส่งที่ร้านเปิดให้ และออเดอร์/ค่าคอมมิชชัน/คำขอถอนเงินของตัวแทนคนนั้นในร้านนั้น |
| **Customer (Guest / Unauthenticated)** | ลูกค้าทั่วไปที่เข้า `/storefront`, `/shipping`, `/order-items` | เฉพาะข้อมูลสาธารณะของร้าน (สินค้า/การตั้งค่าหน้าร้าน) และเฉพาะออเดอร์ของตนเองที่ยืนยันสิทธิ์แล้ว |

---

## 2. ตารางสิทธิ์เข้าถึงรายทรัพยากร (Target Policy — C: Create, R: Read, U: Update, D: Delete)

| ทรัพยากร / ตาราง | Super Admin | Shop Owner (own `shop_id`) | Staff: Manager | Staff: Warehouse | Staff: Sales | Agent (own `agent_id`) | Customer (Guest) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Storefront Catalog (`storefront_products`)** | CRUD (own) | CRUD (own, ถ้า `allowStorefront`) | R / CRUD (ถ้ามีสิทธิ์สต็อก) | R / U stock (ถ้ามีสิทธิ์) | R | R (wholesale view) | **R เท่านั้น** |
| **Storefront Settings (`storefront_settings`)** (ชื่อร้าน, โลโก้, BCEL QR, ค่าส่ง) | CRUD (own) | R / U (own) | R | R | R | R (branding) | **R เฉพาะฟิลด์สาธารณะ** (ห้าม C/U/D) |
| **Storefront Orders (`storefront_orders`)** | CRUD (own) | R / U / Cancel (own) | R / U / D (ตาม `canDeleteOrder`) | R / U สถานะแพ็ก-ส่ง | R / U | - | **C** (สั่งซื้อใหม่) + **R เฉพาะออเดอร์ตนผ่าน RPC** (ห้าม R ทั้งตาราง, ห้าม U/D) |
| **Admin Orders (`orders`)** | CRUD (own) | CRUD (own) | C / R / U / D (`canDeleteOrder`) | R / U สถานะจัดส่ง | C / R / U (ซ่อนต้นทุน/กำไร) | C / R เฉพาะออเดอร์ที่ตนสร้าง | **ไม่มีสิทธิ์อ่านตารางตรง**; เข้า `/shipping` & `/order-items` ได้เฉพาะออเดอร์ที่ถือ signed token |
| **Order Refund / Cancellation** | U (own) | U (own) | U (ถ้าเจ้าของร้านอนุญาต) | - | - (ขออนุมัติ) | - | ห้ามแก้ไขสถานะเอง (ติดต่อร้าน) |
| **Payment Slips (`payment_slip_url` / R2 / Storage)** | R / D (own) | R / D (own) | R (own) | - | R (own) | R (เฉพาะออเดอร์ตน) | **C** (อัปโหลดตอนสั่งซื้อ) + **R ผ่าน Signed URL หมดอายุได้เฉพาะออเดอร์ตน** (ห้าม public URL ถาวร) |
| **Wallets & Transactions (`wallets`, `transactions`)** | CRUD (own) | CRUD (own) | เฉพาะเมื่อ `canViewWallet=true` | - | - | - | - |
| **Stocks & Movements (`stocks`, `stock_movements`)** | CRUD (own) | CRUD (own) | CRUD (`canManageStock`) | CRUD (`canManageStock`) | R (ซ่อนต้นทุน) | R (เฉพาะจำนวนพร้อมขาย) | - |
| **Expenses & Payroll** | CRUD (own) | CRUD (own) | CRUD (`canManageExpenses`, ไม่รวมเงินเดือนเจ้าของ) | - | - | - | - |
| **Agents & Payouts (`agents`)** | CRUD (own) | CRUD (own) | CRUD (`canManageAgents`) | - | - | R ข้อมูลตน / C คำขอถอนเงิน | - |
| **Chat Inbox (`conversations`, `messages`)** | R / C (own, `allowChatRoom`) | R / C (own, `allowChatRoom`) | R / C (own, `allowChatRoom`) | - | R / C (own, `allowChatRoom`) | - | - (สื่อสารผ่านแพลตฟอร์มภายนอก/webhook) |
| **Staff Accounts & Permissions** | CRUD (own) | CRUD (own) | - | - | - | - | - |
| **Sub-Shop Accounts, Quotas & Feature Flags** (`allowStorefront`, `allowChatRoom`, `dbLimitMb`, `imgLimitMb`) | **CRUD (ทุก sub-shop)** | R (โควต้าของร้านตนเท่านั้น) | - | - | - | - | - |
| **Auth Credentials / PIN Hashes** | Server-only (ห้าม Client อ่าน hash) | Server-only (เปลี่ยน PIN ตนเองผ่าน Server/RPC) | Server-only | Server-only | Server-only | Server-only | - |

---

## 3. รายละเอียดเงื่อนไขพิเศษที่ต้องยืนยันจากเจ้าของโปรเจกต์

1. **Guest Order Tracking (`/storefront` → `OrderTrackerModal`):**
   - *ข้อเสนอที่แนะนำ:* ปิด `SELECT` บน `storefront_orders` สำหรับ `anon` แล้วใช้ `SECURITY DEFINER` RPC `track_storefront_order(p_shop_id, p_order_id, p_phone)` ที่ต้องระบุ **รหัสออเดอร์ + เบอร์โทรตรงกัน** (หรือ signed tracking token ที่ได้ตอนสั่งซื้อ) และจำกัด rate limit
   - *สถานะ:* [ ] รอเจ้าของโปรเจกต์ยืนยัน
2. **Public Customer Links (`/shipping` และ `/order-items`):**
   - *ข้อเสนอที่แนะนำ:* เลิกใช้ `?order=<raw_id>` ที่เปิดอ่านตาราง `orders` ตรงด้วย `anon` เปลี่ยนเป็น signed token ที่มีวันหมดอายุ (`?token=...`) และอัปเดตเฉพาะฟิลด์ที่อนุญาตผ่าน Edge Function / RPC
   - *สถานะ:* [ ] รอเจ้าของโปรเจกต์ยืนยัน
3. **ความเป็นส่วนตัวของสลิปโอนเงิน (`payment_slip_url`):**
   - *ข้อเสนอที่แนะนำ:* แยก bucket/prefix ของสลิปออกจากรูปสินค้าสาธารณะ และให้บริการสลิปผ่าน Signed URL ที่มีอายุสั้น (เช่น 5–15 นาที) เฉพาะเจ้าของร้าน/พนักงานที่ล็อกอิน หรือลูกค้าที่ยืนยันออเดอร์แล้ว
   - *สถานะ:* [ ] รอเจ้าของโปรเจกต์ยืนยัน
4. **สิทธิ์ลบไฟล์บน R2 Worker (`/delete`):**
   - *ข้อเสนอที่แนะนำ:* ต้องตรวจสอบ Server-issued JWT (เฉพาะ Owner/Staff ที่มีสิทธิ์ และลบได้เฉพาะ key ใต้ prefix `shops/<shop_id>/...` ของร้านตนเอง) ห้ามใช้ `NEXT_PUBLIC_R2_UPLOAD_KEY` แบบแชร์สาธารณะ
   - *สถานะ:* [ ] รอเจ้าของโปรเจกต์ยืนยัน
5. **สิทธิ์ของ Super Admin ต่อข้อมูลร้านย่อย:**
   - *ข้อเสนอที่แนะนำ:* Super Admin จัดการเฉพาะ metadata ของร้านย่อย (สร้างร้าน, รีเซ็ต PIN, เปิด/ปิดหน้าร้านและแชท, กำหนดโควต้า) และไม่ควรเข้าถึงข้อมูลลูกค้า/การเงินของร้านย่อยโดยไม่มีเหตุจำเป็น
   - *สถานะ:* [ ] รอเจ้าของโปรเจกต์ยืนยัน
