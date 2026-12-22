# คู่มือตั้งค่าระบบส่ง OTP ทาง Gmail ฟรี (Google Apps Script)

ระบบสมัครร้านค้าใหม่ด้วยลิงก์เชิญใช้ครั้งเดียว (`/register?invite=...`) และระบบลืมรหัสผ่านใช้ **Google Apps Script + Gmail** ซึ่ง **ฟรี 100%** และส่งได้ประมาณ **100 อีเมล/วัน** (เพียงพอสำหรับร้านใหม่วันละ 2–30 คน โดยไม่ต้องซื้อโดเมนเพิ่ม)

---

## ขั้นตอนที่ 1: รัน SQL Migration บน Supabase
รันไฟล์ [`supabase/migrations/202612220002_shop_invites_and_email_otp.sql`](../supabase/migrations/202612220002_shop_invites_and_email_otp.sql) ใน Supabase SQL Editor (หรือ `supabase db push`) เพื่อสร้าง:
- คอลัมน์ `email` และ `owner_name` บน `public.shop_accounts`
- ตาราง `public.shop_invites` (เก็บลิงก์เชิญแบบใช้ครั้งเดียว + วันหมดอายุ + โควต้าร้าน)
- ตาราง `public.email_otps` (เก็บรหัส OTP แบบแฮช + หมดอายุ 10 นาที + จำกัดจำนวนครั้งเดาผิด)

---

## ขั้นตอนที่ 2: สร้างเว็บแอปส่ง OTP ฟรีใน Google Apps Script (~3 นาที)
1. ล็อกอินบัญชี Gmail ที่ต้องการใช้เป็นผู้ส่ง แล้วเปิด https://script.google.com
2. กด **New project** ตั้งชื่อ เช่น `PreOrder Gmail OTP`
3. คัดลอกโค้ดทั้งหมดจาก [`scripts/gmail-otp-apps-script.gs`](../scripts/gmail-otp-apps-script.gs) ไปวางแทนโค้ดเดิมใน `Code.gs` แล้วกดบันทึก (**Save**)
4. ไปที่ **Project Settings** (ไอคอนฟันเฟืองซ้ายมือ) → เลื่อนลงไปที่ **Script Properties** → กด **Add script property**:
   - **Property:** `OTP_WEBHOOK_SECRET`
   - **Value:** ตั้งรหัสลับยาวๆ แบบสุ่ม (เช่น `preorder_otp_a8f4c9e2b1d70531`)
5. กดปุ่ม **Deploy** (มุมขวาบน) → **New deployment** → เลือกประเภท **Web app**:
   - **Execute as:** `Me` (บัญชี Gmail ของคุณ)
   - **Who has access:** `Anyone`
6. กด **Deploy** → กดอนุญาตสิทธิ์ (**Authorize access**) → คัดลอก **Web app URL** ที่ได้ (`https://script.google.com/macros/s/.../exec`)

---

## ขั้นตอนที่ 3: ตั้งค่า Secrets และ Deploy Supabase Edge Function (`auth-session`)
ตั้งค่า Secrets ใน Supabase Dashboard (**Edge Functions → Secrets**) หรือผ่าน CLI:

```bash
supabase secrets set GMAIL_OTP_WEBHOOK_URL="https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec"
supabase secrets set GMAIL_OTP_WEBHOOK_SECRET="ค่าเดียวกับ OTP_WEBHOOK_SECRET ในข้อ 2"
supabase functions deploy auth-session
```

*(หมายเหตุ: ในอนาคตหากต้องการย้ายไปใช้ **Resend** พร้อมโดเมนส่วนตัว เพียงตั้ง `RESEND_API_KEY` และ `RESEND_FROM_EMAIL` ใน Supabase Secrets ระบบจะสลับใช้งานให้ทันทีโดยไม่ต้องแก้โค้ด)*
