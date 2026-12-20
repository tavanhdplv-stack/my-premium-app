# Live Supabase Policy & Exposure Audit Report

> **สถานะ:** มีผลตรวจพฤติกรรมจริงฝั่ง `anon` (Read-Only HTTP `HEAD` count probe — ไม่มีการดึงข้อมูลแถวหรือแก้ไขข้อมูล) และ **รอผลรัน SQL จากเจ้าของโปรเจกต์** สำหรับ `pg_policies`, `role_table_grants` และ `storage` policies เนื่องจาก `anon` key ไม่สามารถอ่าน `pg_catalog` ได้ และยังไม่มี `supabase` CLI ที่ล็อกอินบนเครื่องนี้

---

## 1. ผลตรวจสอบพฤติกรรมจริงด้วย `anon` Key (Read-Only `HEAD` Probe)

- **Supabase Project ที่ใช้งานจริง:** Primary และ Storefront ใช้ project เดียวกัน (`NEXT_PUBLIC_STOREFRONT_SUPABASE_URL` fallback ไปยัง Primary)
- **ผลการตรวจสิทธิ์อ่านของ `anon` (`HEAD /rest/v1/<table>?select=*&limit=0`):**

| Table (`public`) | ผลตอบกลับจาก `anon` | สถานะความเสี่ยง |
| :--- | :--- | :--- |
| `storefront_products` | HTTP 206 (อ่านได้สาธารณะ) | ปกติสำหรับ `SELECT` แต่ต้องตรวจว่าปิด `INSERT/UPDATE/DELETE` แล้วหรือยัง |
| `storefront_orders` | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤต** — ทุกคนดึงออเดอร์และลิงก์สลิปลูกค้าได้ทั้งหมด |
| `storefront_settings` | HTTP 206 (อ่านได้สาธารณะ) | **วิกฤตหากเปิดเขียน** — ต้องปิด `INSERT/UPDATE/DELETE` สำหรับ `anon` |
| `orders` | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤต** — ออเดอร์หลังบ้านทุกร้านเปิดให้ `anon` อ่านได้ |
| `notes` (รวม `___SHOP_USER_*`) | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤตสูงสุด** — เรคคอร์ดบัญชีผู้ใช้/PIN hash เปิดให้ `anon` อ่านได้ |
| `wallets` | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤต** — ข้อมูลกระเป๋าเงินทุกร้านเปิดสาธารณะ |
| `transactions` | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤต** — ธุรกรรมการเงินทุกร้านเปิดสาธารณะ |
| `stocks` | **HTTP 206 (อ่านได้สาธารณะ)** | **สูง** — ข้อมูลสต็อกเปิดสาธารณะ |
| `agents` | **HTTP 206 (อ่านได้สาธารณะ)** | **วิกฤต** — ข้อมูลตัวแทน/PIN hash เปิดสาธารณะ |
| `categories` | HTTP 404 (ไม่พบตารางนี้ใน schema `public`) | ไม่พบตาราง |

---

## 2. ผลตรวจ `pg_tables`, `pg_policies`, `role_table_grants` และ `storage` (รอเจ้าของโปรเจกต์รัน)

กรุณารันไฟล์ `supabase/audit_live_policies.sql` ใน **Supabase Dashboard -> SQL Editor** แล้วนำผล (เฉพาะ metadata ที่ตัดข้อมูลส่วนตัว/คีย์ลับออกแล้ว) มาวางในหัวข้อด้านล่าง:

### 2.1 `pg_class` (RLS Enabled / Forced)
*(ยังไม่ได้แนบ — รอผลจาก SQL Query #1)*

### 2.2 `pg_policies` (`public`)
*(ยังไม่ได้แนบ — รอผลจาก SQL Query #2)*

### 2.3 `information_schema.role_table_grants` (`anon`, `authenticated`, `PUBLIC`)
*(ยังไม่ได้แนบ — รอผลจาก SQL Query #3)*

### 2.4 `storage.buckets` & `pg_policies` (`storage`)
*(ยังไม่ได้แนบ — รอผลจาก SQL Query #4 และ #5)*
