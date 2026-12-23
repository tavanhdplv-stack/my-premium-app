// Shared OTP email template builder, provider priority resolver, and multi-provider dispatcher.
// Designed for high Gmail inbox placement: pure Lao copy, clean minimal transactional HTML,
// exact plain-text/HTML parity, unique reference IDs, and verified-domain priority (Resend/Brevo)
// with seamless fallback to the Google Apps Script Gmail webhook.

export type OtpPurpose = "register_invite" | "forgot_password" | "account_upgrade";
export type OtpProviderName = "resend" | "brevo" | "gmail_webhook";

export interface OtpEmailEnv {
  otpProvider?: string;
  resendApiKey?: string;
  resendFromEmail?: string;
  brevoApiKey?: string;
  brevoFromEmail?: string;
  gmailWebhookUrl?: string;
  gmailWebhookSecret?: string;
  replyToEmail?: string;
  senderName?: string;
}

export interface BuiltOtpEmail {
  subject: string;
  text: string;
  html: string;
  refId: string;
  senderName: string;
  replyTo?: string;
}

export interface OtpSendResult {
  ok: boolean;
  provider?: OtpProviderName;
  channel?: string;
  refId?: string;
  error?: string;
}

export function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function extractEmailAddress(raw: string): string {
  const s = String(raw || "").trim();
  const angle = s.match(/<([^<>@\s]+@[^<>@\s]+)>/);
  if (angle) return angle[1].trim().toLowerCase();
  return s.toLowerCase();
}

export function isSandboxResendFrom(raw: string): boolean {
  const addr = extractEmailAddress(raw);
  return !addr || addr.endsWith("@resend.dev");
}

export function isFreemailAddress(raw: string): boolean {
  const addr = extractEmailAddress(raw);
  const domain = addr.split("@")[1] || "";
  return [
    "gmail.com",
    "googlemail.com",
    "yahoo.com",
    "hotmail.com",
    "outlook.com",
    "live.com",
    "icloud.com",
  ].includes(domain);
}

export function generateOtpRefId(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let suffix = "";
  for (let i = 0; i < bytes.length; i++) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  return `PO-${suffix}`;
}

export function buildOtpEmailContent(params: {
  code: string;
  purpose: OtpPurpose;
  appName?: string;
  expireMinutes?: number;
  refId?: string;
  replyTo?: string;
  senderName?: string;
}): BuiltOtpEmail {
  const appName = (params.appName || "PreOrder").trim() || "PreOrder";
  // Avoid "Support" / "Admin" / "Security" in display name — consumer Gmail flags those as impersonation/phishing
  const senderName = (params.senderName || appName).trim() || appName;
  const code = String(params.code || "").replace(/\D/g, "");
  const expireMinutes = Math.max(1, Math.round(Number(params.expireMinutes) || 10));
  const refId = (params.refId || generateOtpRefId()).trim();
  const replyTo = (params.replyTo || "").trim() || undefined;
  const isReset = params.purpose === "forgot_password";
  const isUpgrade = params.purpose === "account_upgrade";

  // Natural Lao subject without [Bracket] prefixes, ALL-CAPS "OTP", or exposed 6-digit code
  // (all common Gmail phishing/brand-impersonation triggers when sent via consumer Gmail).
  const subject = isReset
    ? `ລະຫັດຢືນຢັນການຕັ້ງລະຫັດຜ່ານໃໝ່ ${appName}`
    : isUpgrade
      ? `ລະຫັດຢືນຢັນອີເມວບັນຊີ ${appName}`
      : `ລະຫັດຢືນຢັນການສະໝັກຮ້ານຄ້າ ${appName}`;

  const heading = isReset
    ? `ຢືນຢັນການຕັ້ງລະຫັດຜ່ານໃໝ່ ${appName}`
    : isUpgrade
      ? `ຢືນຢັນອີເມວສຳລັບບັນຊີ ${appName}`
      : `ຢືນຢັນອີເມວສຳລັບສະໝັກຮ້ານຄ້າ ${appName}`;

  const intro = isReset
    ? `ກະລຸນານຳລະຫັດ 6 ຕົວເລກດ້ານລຸ່ມນີ້ໄປປ້ອນເພື່ອຕັ້ງລະຫັດຜ່ານໃໝ່ໃນລະບົບ ${appName}:`
    : isUpgrade
      ? `ກະລຸນານຳລະຫັດ 6 ຕົວເລກດ້ານລຸ່ມນີ້ໄປປ້ອນເພື່ອຢືນຢັນອີເມວ ແລະ ຍົກລະດັບຄວາມປອດໄພໃຫ້ບັນຊີເດີມຂອງທ່ານໃນລະບົບ ${appName}:`
      : `ກະລຸນານຳລະຫັດ 6 ຕົວເລກດ້ານລຸ່ມນີ້ໄປປ້ອນເພື່ອຢືນຢັນການສະໝັກເປີດຮ້ານຄ້າໃນລະບົບ ${appName}:`;

  const expiryLine = `ລະຫັດນີ້ໃຊ້ໄດ້ຄັ້ງດຽວ ແລະ ໝົດອາຍຸພາຍໃນ ${expireMinutes} ນາທີ.`;
  const refLine = `ເລກອ້າງອີງ: ${refId}`;
  const safetyLine =
    "ຫາກທ່ານບໍ່ໄດ້ເປັນຜູ້ຂໍລະຫັດນີ້ ທ່ານສາມາດລະເວັ້ນອີເມວສະບັບນີ້ໄດ້ເລີຍ ແລະ ບໍ່ຄວນແຈ້ງລະຫັດນີ້ໃຫ້ຜູ້ອື່ນຮູ້.";
  const signOff = `ຂອບໃຈ,\nທີມງານ ${appName}`;

  const text = [
    "ສະບາຍດີ,",
    "",
    intro,
    "",
    code,
    "",
    expiryLine,
    refLine,
    "",
    safetyLine,
    "",
    signOff,
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="lo">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px 16px;background-color:#ffffff;color:#1f2937;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Lao',Arial,sans-serif;font-size:15px;line-height:1.65;">
  <div style="max-width:480px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;background-color:#ffffff;">
    <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:#111827;">${escapeHtml(heading)}</p>
    <p style="margin:0 0 12px;color:#374151;">ສະບາຍດີ,</p>
    <p style="margin:0 0 18px;color:#374151;">${escapeHtml(intro)}</p>
    <div style="margin:18px 0;padding:16px 20px;border:1px solid #d1d5db;border-radius:10px;background-color:#f9fafb;text-align:center;">
      <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#111827;">${escapeHtml(code)}</span>
    </div>
    <p style="margin:0 0 6px;font-size:13.5px;color:#374151;">${escapeHtml(expiryLine)}</p>
    <p style="margin:0 0 16px;font-size:12.5px;color:#6b7280;">${escapeHtml(refLine)}</p>
    <p style="margin:0 0 16px;font-size:13px;color:#4b5563;">${escapeHtml(safetyLine)}</p>
    <p style="margin:0;font-size:13.5px;color:#374151;">ຂອບໃຈ,<br />ທີມງານ ${escapeHtml(appName)}</p>
  </div>
</body>
</html>`;

  return {
    subject,
    text,
    html,
    refId,
    senderName,
    replyTo,
  };
}

export function resolveOtpProviderOrder(env: OtpEmailEnv): {
  providers: OtpProviderName[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const requested = (env.otpProvider || "auto").trim().toLowerCase();

  const hasResendKey = Boolean((env.resendApiKey || "").trim());
  const resendFrom = (env.resendFromEmail || "").trim();
  const resendVerifiedDomain = hasResendKey && !isSandboxResendFrom(resendFrom) && !isFreemailAddress(resendFrom);

  const hasBrevoKey = Boolean((env.brevoApiKey || "").trim());
  const brevoFrom = (env.brevoFromEmail || "").trim();
  const brevoReady = hasBrevoKey && Boolean(extractEmailAddress(brevoFrom));

  const hasGmailWebhook = Boolean((env.gmailWebhookUrl || "").trim() && (env.gmailWebhookSecret || "").trim());

  if (hasResendKey && !resendVerifiedDomain) {
    warnings.push("RESEND_API_KEY is set without a verified custom-domain RESEND_FROM_EMAIL");
  }
  if (brevoReady && isFreemailAddress(brevoFrom)) {
    warnings.push("BREVO_FROM_EMAIL uses a freemail address; a custom domain with SPF/DKIM/DMARC is recommended");
  }

  if (requested === "resend") {
    return { providers: hasResendKey ? ["resend"] : [], warnings };
  }
  if (requested === "brevo") {
    return { providers: brevoReady ? ["brevo"] : [], warnings };
  }
  if (requested === "gmail_webhook") {
    return { providers: hasGmailWebhook ? ["gmail_webhook"] : [], warnings };
  }

  // Auto priority: verified custom-domain APIs first (best Gmail inbox placement),
  // then Brevo if configured, then Google Apps Script Gmail webhook fallback.
  const providers: OtpProviderName[] = [];
  if (resendVerifiedDomain) providers.push("resend");
  if (brevoReady && !isFreemailAddress(brevoFrom)) providers.push("brevo");
  if (hasGmailWebhook) providers.push("gmail_webhook");
  if (brevoReady && isFreemailAddress(brevoFrom)) providers.push("brevo");
  if (hasResendKey && !resendVerifiedDomain && !providers.includes("resend")) {
    providers.push("resend");
  }

  if (providers[0] === "gmail_webhook") {
    warnings.push(
      "Currently using Gmail Apps Script webhook (consumer @gmail.com); configure a verified custom domain on Resend or Brevo for highest inbox deliverability"
    );
  }

  return { providers, warnings };
}

function parseFromNameAndEmail(raw: string, fallbackName: string): { name: string; email: string } {
  const trimmed = String(raw || "").trim();
  const match = trimmed.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+)>$/);
  if (match) {
    const cleanName = match[1].trim().replace(/^["']|["']$/g, "");
    return { name: cleanName || fallbackName, email: match[2].trim().toLowerCase() };
  }
  return { name: fallbackName, email: trimmed.toLowerCase() };
}

export async function sendOtpEmailWithProviders(params: {
  to: string;
  code: string;
  purpose: OtpPurpose;
  expireMinutes: number;
  appName?: string;
  env: OtpEmailEnv;
  fetchImpl?: typeof fetch;
}): Promise<OtpSendResult> {
  const { to, code, purpose, expireMinutes, env } = params;
  const fetchFn = params.fetchImpl || fetch;
  const appName = (params.appName || "PreOrder").trim() || "PreOrder";

  const { providers } = resolveOtpProviderOrder(env);
  if (providers.length === 0) {
    return {
      ok: false,
      error:
        "ຍັງບໍ່ໄດ້ຕັ້ງຄ່າລະບົບສົ່ງ OTP ທາງອີເມວ (ກະລຸນາຕັ້ງຄ່າ RESEND/BREVO ຫຼື GMAIL_OTP_WEBHOOK_URL ໃນ Supabase)",
    };
  }

  const built = buildOtpEmailContent({
    code,
    purpose,
    appName,
    expireMinutes,
    replyTo: env.replyToEmail,
    senderName: env.senderName,
  });

  for (const provider of providers) {
    if (provider === "resend") {
      const apiKey = (env.resendApiKey || "").trim();
      const from = (env.resendFromEmail || "PreOrder <onboarding@resend.dev>").trim();
      try {
        const payload: Record<string, unknown> = {
          from,
          to: [to],
          subject: built.subject,
          text: built.text,
          html: built.html,
          headers: {
            "X-Entity-Ref-ID": built.refId,
          },
        };
        if (built.replyTo) {
          payload.reply_to = built.replyTo;
        }
        const res = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          return { ok: true, provider: "resend", channel: "resend_api", refId: built.refId };
        }
        const errText = await res.text().catch(() => "");
        console.error(
          JSON.stringify({
            event: "resend_otp_failed",
            status: res.status,
            refId: built.refId,
            detail: errText.slice(0, 200),
          })
        );
      } catch (err) {
        console.error(JSON.stringify({ event: "resend_otp_error", refId: built.refId, msg: String(err) }));
      }
      continue;
    }

    if (provider === "brevo") {
      const apiKey = (env.brevoApiKey || "").trim();
      const sender = parseFromNameAndEmail(env.brevoFromEmail || "", built.senderName);
      try {
        const payload: Record<string, unknown> = {
          sender,
          to: [{ email: to }],
          subject: built.subject,
          textContent: built.text,
          htmlContent: built.html,
          headers: {
            "X-Entity-Ref-ID": built.refId,
          },
        };
        if (built.replyTo) {
          payload.replyTo = { email: built.replyTo, name: built.senderName };
        }
        const res = await fetchFn("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-key": apiKey,
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15_000),
        });
        if (res.ok) {
          return { ok: true, provider: "brevo", channel: "brevo_api", refId: built.refId };
        }
        const errText = await res.text().catch(() => "");
        console.error(
          JSON.stringify({
            event: "brevo_otp_failed",
            status: res.status,
            refId: built.refId,
            detail: errText.slice(0, 200),
          })
        );
      } catch (err) {
        console.error(JSON.stringify({ event: "brevo_otp_error", refId: built.refId, msg: String(err) }));
      }
      continue;
    }

    if (provider === "gmail_webhook") {
      const url = (env.gmailWebhookUrl || "").trim();
      const secret = (env.gmailWebhookSecret || "").trim();
      try {
        const res = await fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // Original fields preserved 100% for backward compatibility with existing Apps Script
            secret,
            to,
            code,
            purpose,
            appName,
            expireMinutes,
            // Enhanced anti-spam fields consumed by updated Apps Script (v2)
            subject: built.subject,
            text: built.text,
            html: built.html,
            refId: built.refId,
            senderName: built.senderName,
            replyTo: built.replyTo || "",
          }),
          redirect: "follow",
          signal: AbortSignal.timeout(15_000),
        });
        const text = await res.text().catch(() => "");
        let parsed: any = null;
        try {
          parsed = JSON.parse(text);
        } catch {}
        if (res.ok && parsed?.ok) {
          return {
            ok: true,
            provider: "gmail_webhook",
            channel: typeof parsed?.channel === "string" ? parsed.channel : "apps_script",
            refId: built.refId,
          };
        }
        console.error(
          JSON.stringify({
            event: "gmail_otp_webhook_failed",
            status: res.status,
            refId: built.refId,
            detail: text.slice(0, 200),
          })
        );
      } catch (err) {
        console.error(JSON.stringify({ event: "gmail_otp_webhook_error", refId: built.refId, msg: String(err) }));
      }
    }
  }

  return {
    ok: false,
    error: "ສົ່ງອີເມວ OTP ບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່ອີກຄັ້ງ",
  };
}
