import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOtpEmailContent,
  resolveOtpProviderOrder,
  sendOtpEmailWithProviders,
  isSandboxResendFrom,
  isFreemailAddress,
} from '../supabase/functions/auth-session/otpEmail.ts';

describe('OTP Email Anti-Spam Builder & Provider Routing', () => {
  it('builds pure Lao transactional email without spam triggers or mixed Thai text', () => {
    const built = buildOtpEmailContent({
      code: '482915',
      purpose: 'register_invite',
      appName: 'PreOrder',
      expireMinutes: 10,
      refId: 'PO-TEST01',
      replyTo: 'support@example.com',
    });

    // Subject must be natural Lao without [Brackets], ALL-CAPS OTP, or exposed code
    assert.ok(!built.subject.includes('[PreOrder]'));
    assert.ok(!built.subject.includes('OTP'));
    assert.ok(!built.subject.includes('482915'));

    // Pure Lao — zero Thai script characters (U+0E00..U+0E7F)
    const thaiRegex = /[\u0E00-\u0E7F]/;
    assert.equal(thaiRegex.test(built.subject), false);
    assert.equal(thaiRegex.test(built.text), false);
    assert.equal(thaiRegex.test(built.html), false);

    // No phishing-style visual triggers
    assert.ok(!built.html.includes('OTP CODE'));
    assert.ok(!built.html.includes('#be123c'));
    assert.ok(!built.html.includes('#fff7f8'));
    assert.ok(!built.html.includes('🔒'));

    // Valid HTML5 document and text/HTML parity
    assert.ok(built.html.startsWith('<!DOCTYPE html>'));
    assert.ok(built.html.includes('<html lang="lo">'));
    assert.ok(built.html.includes('482915'));
    assert.ok(built.text.includes('482915'));
    assert.ok(built.html.includes('PO-TEST01'));
    assert.ok(built.text.includes('PO-TEST01'));
    assert.equal(built.replyTo, 'support@example.com');
  });

  it('builds pure Lao account_upgrade email without Support spam trigger in default senderName', () => {
    const built = buildOtpEmailContent({
      code: '731904',
      purpose: 'account_upgrade',
      appName: 'PreOrder',
      expireMinutes: 10,
      refId: 'PO-UPG01',
    });
    assert.equal(built.senderName, 'PreOrder');
    assert.ok(built.subject.includes('ບັນຊີ'));
    assert.ok(built.text.includes('731904'));
    assert.ok(built.html.includes('731904'));
    assert.equal(/[\u0E00-\u0E7F]/.test(built.subject + built.text + built.html), false);
  });

  it('escapes HTML entities in appName cleanly', () => {
    const built = buildOtpEmailContent({
      code: '123456',
      purpose: 'forgot_password',
      appName: 'Pre<Order>&"Test"',
      refId: 'PO-ESC123',
    });
    assert.ok(!built.html.includes('<Order>'));
    assert.ok(built.html.includes('Pre&lt;Order&gt;&amp;&quot;Test&quot;'));
  });

  it('identifies sandbox Resend and freemail sender addresses accurately', () => {
    assert.equal(isSandboxResendFrom('PreOrder <onboarding@resend.dev>'), true);
    assert.equal(isSandboxResendFrom('PreOrder <noreply@preorderlaos.com>'), false);
    assert.equal(isFreemailAddress('PreOrder <myshop@gmail.com>'), true);
    assert.equal(isFreemailAddress('PreOrder <noreply@preorderlaos.com>'), false);
  });

  it('prioritizes verified custom-domain Resend/Brevo over Gmail webhook in auto mode', () => {
    // Verified custom-domain Resend wins over Gmail webhook
    const res1 = resolveOtpProviderOrder({
      resendApiKey: 're_test',
      resendFromEmail: 'PreOrder Support <noreply@preorderlaos.com>',
      gmailWebhookUrl: 'https://script.google.com/macros/s/abc/exec',
      gmailWebhookSecret: 'sec',
    });
    assert.deepEqual(res1.providers, ['resend', 'gmail_webhook']);

    // Sandbox onboarding@resend.dev must NOT override working Gmail webhook
    const res2 = resolveOtpProviderOrder({
      resendApiKey: 're_test',
      resendFromEmail: 'PreOrder <onboarding@resend.dev>',
      gmailWebhookUrl: 'https://script.google.com/macros/s/abc/exec',
      gmailWebhookSecret: 'sec',
    });
    assert.equal(res2.providers[0], 'gmail_webhook');

    // Verified custom-domain Brevo wins over Gmail webhook
    const res3 = resolveOtpProviderOrder({
      brevoApiKey: 'xkeysib_test',
      brevoFromEmail: 'PreOrder Support <noreply@preorderlaos.com>',
      gmailWebhookUrl: 'https://script.google.com/macros/s/abc/exec',
      gmailWebhookSecret: 'sec',
    });
    assert.deepEqual(res3.providers, ['brevo', 'gmail_webhook']);

    // Gmail webhook only (current setup) works cleanly
    const res4 = resolveOtpProviderOrder({
      gmailWebhookUrl: 'https://script.google.com/macros/s/abc/exec',
      gmailWebhookSecret: 'sec',
    });
    assert.deepEqual(res4.providers, ['gmail_webhook']);
  });

  it('dispatches Resend with text + html + X-Entity-Ref-ID + reply_to and falls back to Gmail webhook on failure', async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockFetch: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body || '{}'));
      calls.push({ url, body });
      if (url.includes('api.resend.com')) {
        return new Response('rate limited', { status: 429 });
      }
      return new Response(JSON.stringify({ ok: true, channel: 'gmail_app' }), { status: 200 });
    }) as typeof fetch;

    const result = await sendOtpEmailWithProviders({
      to: 'customer@gmail.com',
      code: '908172',
      purpose: 'register_invite',
      expireMinutes: 10,
      env: {
        resendApiKey: 're_test',
        resendFromEmail: 'PreOrder Support <noreply@preorderlaos.com>',
        replyToEmail: 'support@preorderlaos.com',
        gmailWebhookUrl: 'https://script.google.com/macros/s/mock/exec',
        gmailWebhookSecret: 'mock-secret',
      },
      fetchImpl: mockFetch,
    });

    assert.equal(result.ok, true);
    assert.equal(result.provider, 'gmail_webhook');
    assert.equal(result.channel, 'gmail_app');
    assert.equal(calls.length, 2);

    // Verify Resend call included multipart text+html, reply_to, and X-Entity-Ref-ID
    assert.ok(typeof calls[0].body.text === 'string' && calls[0].body.text.includes('908172'));
    assert.ok(typeof calls[0].body.html === 'string' && calls[0].body.html.includes('908172'));
    assert.equal(calls[0].body.reply_to, 'support@preorderlaos.com');
    assert.ok((calls[0].body.headers as Record<string, string>)['X-Entity-Ref-ID']?.startsWith('PO-'));

    // Verify Gmail webhook call preserves legacy fields AND sends enhanced anti-spam fields
    assert.equal(calls[1].body.secret, 'mock-secret');
    assert.equal(calls[1].body.to, 'customer@gmail.com');
    assert.equal(calls[1].body.code, '908172');
    assert.equal(calls[1].body.purpose, 'register_invite');
    assert.ok(typeof calls[1].body.subject === 'string' && !calls[1].body.subject.includes('[PreOrder]'));
    assert.ok(typeof calls[1].body.text === 'string' && calls[1].body.text.includes('908172'));
    assert.ok(typeof calls[1].body.html === 'string' && calls[1].body.html.includes('908172'));
  });
});
