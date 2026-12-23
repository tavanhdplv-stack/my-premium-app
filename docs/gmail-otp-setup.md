# คู่มือตั้งค่าและแก้ปัญหาอีเมล OTP เข้า Spam (PreOrder)

ระบบสมัครร้านค้าใหม่ (`/register?invite=...`) และลืมรหัสผ่านส่งอีเมล OTP ผ่าน Supabase Edge Function [`auth-session`](../supabase/functions/auth-session/index.ts) โดยรองรับทั้ง **Google Apps Script (ฟรี)** และ **โดเมนส่วนตัวผ่าน Resend / Brevo (เข้า Inbox แน่นอนที่สุด)**

---

## แนวทางที่ 1: ปรับปรุง Google Apps Script v2 (ฟรี ไม่ต้องซื้อโดเมน)

สาเหตุหลักที่ Apps Script เวอร์ชันแรกถูก Gmail จัดเข้า Spam:
- ใช้ `MailApp.sendEmail()` (ส่งผ่านเกตเวย์สคริปต์อัตโนมัติ) แทน `GmailApp.sendEmail()`
- หัวข้อมี `[PreOrder]` + `OTP` + รหัส 6 หลัก ส่งจากบัญชี `@gmail.com` ส่วนตัว (เข้าข่าย pattern Phishing/Brand Impersonation)
- เนื้อหามีภาษาลาวปนไทย (`ใช้ได้ครั้งเดียว`), การ์ดสีชมพู, ป้ายสีดำ, ตัวหนังสือแดง และไม่มี `replyTo`

### วิธีอัปเดต Apps Script เป็น v2 (~2 นาที — URL เดิมไม่เปลี่ยน)
1. เปิด https://script.google.com → เปิดโปรเจกต์ `PreOrder Gmail OTP` เดิม
2. คัดลอกโค้ดทั้งหมดจาก [`scripts/gmail-otp-apps-script.gs`](../scripts/gmail-otp-apps-script.gs) ไปวางแทนโค้ดเดิมใน `Code.gs` แล้วกด **Save**
3. เลือกฟังก์ชัน **`testSendSelf`** ที่แถบด้านบนแล้วกด **Run** 1 ครั้ง → กดอนุญาตสิทธิ์ (**Review permissions → Allow**) เพื่อให้ใช้ `GmailApp.sendEmail()` ได้ (จะมีอีเมลทดสอบส่งเข้ากล่องของคุณทันที)
4. กด **Deploy → Manage deployments** → กดไอคอนดินสอ (**Edit**) → ช่อง Version เลือก **New version** → กด **Deploy**
   *(Web App URL เดิมไม่เปลี่ยน ไม่ต้องแก้ Secrets ใน Supabase)*

---

## แนวทางที่ 2: ย้ายไปโดเมนส่วนตัวด้วย Resend หรือ Brevo (แนะนำสูงสุด — เข้า Inbox 99%+)

หากมีโดเมนส่วนตัว (เช่น `preorderlaos.com` ผ่าน Cloudflare DNS) การส่งผ่าน **Resend** (ฟรี 100 ฉบับ/วัน) หรือ **Brevo** (ฟรี 300 ฉบับ/วัน) พร้อมยืนยัน **SPF + DKIM + DMARC** จะแก้ปัญหาเข้า Spam ได้อย่างถาวร

`auth-session` ตั้งลำดับความสำคัญให้อัตโนมัติแล้ว (**Auto Priority**):
1. `RESEND_API_KEY` + `RESEND_FROM_EMAIL` (ที่เป็นโดเมนส่วนตัว ไม่ใช่ `onboarding@resend.dev`)
2. `BREVO_API_KEY` + `BREVO_FROM_EMAIL` (โดเมนส่วนตัว)
3. `GMAIL_OTP_WEBHOOK_URL` + `GMAIL_OTP_WEBHOOK_SECRET` (Fallback อัตโนมัติ)

### ตัวอย่างตั้งค่า Resend (โดเมนส่วนตัว)
```bash
npx supabase secrets set \
  RESEND_API_KEY="re_xxxxxxxx" \
  RESEND_FROM_EMAIL="PreOrder Support <noreply@yourdomain.com>" \
  OTP_REPLY_TO_EMAIL="support@yourdomain.com" \
  --project-ref njfswwlqawjugdzrbwcv
```

### ตัวอย่างตั้งค่า Brevo (ฟรี 300 ฉบับ/วัน)
```bash
npx supabase secrets set \
  BREVO_API_KEY="xkeysib-xxxxxxxx" \
  BREVO_FROM_EMAIL="PreOrder Support <noreply@yourdomain.com>" \
  OTP_REPLY_TO_EMAIL="support@yourdomain.com" \
  --project-ref njfswwlqawjugdzrbwcv
```

### ระเบียน DNS ที่ต้องมีบนโดเมน (SPF + DKIM + DMARC)
- **SPF (`TXT @`)**: เพิ่ม `include:` ตามที่ Resend หรือ Brevo กำหนด
- **DKIM (`TXT` / `CNAME`)**: คัดลอก 2–3 ระเบียนจากหน้า Domain Verification ของ Resend/Brevo
- **DMARC (`TXT _dmarc`)**: `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.com; adkim=s; aspf=s`

*(เมื่อตั้ง Secrets เสร็จแล้ว ระบบจะสลับไปใช้โดเมนส่วนตัวทันทีโดยไม่ต้องแก้โค้ดหรือรื้อหน้าสมัครสมาชิก)*
