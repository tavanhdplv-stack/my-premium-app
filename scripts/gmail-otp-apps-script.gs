/**
 * PreOrder Free Gmail OTP Sender (Google Apps Script Web App)
 *
 * วิธีตั้งค่า (ใช้ฟรี 100% ส่งได้ ~100 ฉบับ/วันจากบัญชี Gmail ของคุณ):
 * 1. เปิด https://script.google.com → กด "New project" (โปรเจกต์ใหม่)
 * 2. วางโค้ดไฟล์นี้ทั้งหมดลงใน Code.gs แล้วกด Save
 * 3. ไปที่ Project Settings (ไอคอนฟันเฟือง) → Script Properties → Add script property:
 *    - Property: OTP_WEBHOOK_SECRET
 *    - Value:    ตั้งรหัสลับยาวๆ แบบสุ่ม (เช่น preorder_otp_9f3k8a2c7e1b4d60)
 * 4. กด Deploy → New deployment → Type: Web app
 *    - Execute as: Me (บัญชี Gmail ของคุณ)
 *    - Who has access: Anyone
 * 5. กด Authorize access แล้วคัดลอก Web App URL (https://script.google.com/macros/s/.../exec)
 * 6. นำ URL และ Secret ไปตั้งใน Supabase Edge Function Secrets:
 *    - GMAIL_OTP_WEBHOOK_URL = <Web App URL>
 *    - GMAIL_OTP_WEBHOOK_SECRET = <ค่าเดียวกับ OTP_WEBHOOK_SECRET>
 */

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);

    var expectedSecret = PropertiesService.getScriptProperties().getProperty('OTP_WEBHOOK_SECRET') || '';
    if (!expectedSecret || String(payload.secret || '') !== expectedSecret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    var to = String(payload.to || '').trim().toLowerCase();
    var code = String(payload.code || '').replace(/\D/g, '');
    var purpose = String(payload.purpose || 'register_invite');
    var appName = String(payload.appName || 'PreOrder');
    var expireMinutes = Number(payload.expireMinutes) || 10;

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || code.length !== 6) {
      return jsonResponse({ ok: false, error: 'Invalid email or OTP code' });
    }

    var isReset = purpose === 'forgot_password';
    var subject = isReset
      ? '[' + appName + '] ລະຫັດ OTP ຣີເຊັດລະຫັດຜ່ານ: ' + code
      : '[' + appName + '] ລະຫັດ OTP ຢືນຢັນສະໝັກຮ້ານຄ້າ: ' + code;

    var heading = isReset
      ? 'ຢືນຢັນການຕັ້ງລະຫັດຜ່ານໃໝ່'
      : 'ຢືນຢັນອີເມວສຳລັບສະໝັກຮ້ານຄ້າໃໝ່';

    var subtitle = isReset
      ? 'ໃຊ້ລະຫັດ OTP 6 ຕົວເລກດ້ານລຸ່ມນີ້ເພື່ອຕັ້ງລະຫັດຜ່ານໃໝ່ໃນແອັບ ' + appName
      : 'ໃຊ້ລະຫັດ OTP 6 ຕົວເລກດ້ານລຸ່ມນີ້ເພື່ອຢືນຢັນການສະໝັກເປີດຮ້ານຄ້າໃນແອັບ ' + appName;

    var plainBody =
      heading + '\n\n' +
      'ລະຫັດ OTP ຂອງທ່ານແມ່ນ: ' + code + '\n' +
      'ລະຫັດນີ້ຈະໝົດອາຍຸພາຍໃນ ' + expireMinutes + ' ນາທີ.\n\n' +
      'ຫາກທ່ານບໍ່ໄດ້ເປັນຜູ້ຂໍລະຫັດນີ້ ກະລຸນາລະເວັ້ນອີເມວສະບັບນີ້.';

    var htmlBody =
      '<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#fff7f8;border-radius:20px;border:1px solid #f4d2d7;">' +
        '<div style="text-align:center;margin-bottom:20px;">' +
          '<div style="display:inline-block;padding:6px 14px;border-radius:999px;background:#171717;color:#ffffff;font-size:12px;font-weight:700;letter-spacing:0.5px;">' +
            escapeHtml(appName) + ' · Verification' +
          '</div>' +
          '<h2 style="margin:14px 0 6px;color:#171717;font-size:20px;">' + escapeHtml(heading) + '</h2>' +
          '<p style="margin:0;color:#525252;font-size:13px;line-height:1.5;">' + escapeHtml(subtitle) + '</p>' +
        '</div>' +
        '<div style="background:#ffffff;border:1px solid #e5e5e5;border-radius:16px;padding:20px;text-align:center;margin:18px 0;">' +
          '<div style="font-size:11px;font-weight:700;color:#737373;text-transform:uppercase;letter-spacing:1.5px;margin-bottom:8px;">OTP CODE</div>' +
          '<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:900;letter-spacing:8px;color:#171717;">' +
            escapeHtml(code) +
          '</div>' +
          '<div style="margin-top:10px;font-size:12px;color:#be123c;font-weight:600;">ໝົດອາຍຸພາຍໃນ ' + expireMinutes + ' ນາທີ (ใช้ได้ครั้งเดียว)</div>' +
        '</div>' +
        '<p style="margin:0;text-align:center;font-size:11px;color:#737373;line-height:1.6;">' +
          '🔒 ຫ້າມແຈ້ງລະຫັດ OTP ນີ້ໃຫ້ຜູ້ອື່ນຮູ້ ຫາກທ່ານບໍ່ໄດ້ເຮັດລາຍການ ກະລຸນາລະເວັ້ນອີເມວນີ້.' +
        '</p>' +
      '</div>';

    MailApp.sendEmail({
      to: to,
      subject: subject,
      body: plainBody,
      htmlBody: htmlBody,
      name: appName,
    });

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
