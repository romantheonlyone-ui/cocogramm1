'use strict';

/**
 * Отправка писем через Brevo HTTP API.
 *
 * Переменные окружения:
 *   BREVO_API_KEY   — ключ Brevo (обязателен на хостинге)
 *   MAIL_FROM       — подтверждённый в Brevo адрес отправителя
 *   MAIL_FROM_NAME  — имя отправителя (по умолчанию Cocogramm)
 *
 * Локально без ключа код печатается в консоль и возвращается клиенту
 * только если NODE_ENV !== 'production' (или включён COCOGRAMM_ALLOW_DEV_CODES=1).
 */

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

function apiKey() {
  return String(process.env.BREVO_API_KEY || process.env.SMTP_API_KEY || '').trim();
}

function fromAddress() {
  return String(process.env.MAIL_FROM || process.env.COCOGRAMM_MAIL_FROM || '').trim();
}

function fromName() {
  return String(process.env.MAIL_FROM_NAME || process.env.COCOGRAMM_MAIL_FROM_NAME || 'Cocogramm').trim();
}

function enabled() {
  return !!(apiKey() && fromAddress());
}

function devAllowed() {
  return process.env.NODE_ENV !== 'production' || process.env.COCOGRAMM_ALLOW_DEV_CODES === '1';
}

function maskEmail(email) {
  const value = String(email || '').trim().toLowerCase();
  const at = value.indexOf('@');
  if (at < 1) return value;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const visible = local.slice(0, 1);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - 1)))}@${domain}`;
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function validEmail(email) {
  const value = normalizeEmail(email);
  return value.length >= 5 && value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

function purposeText(purpose) {
  if (purpose === 'register') return 'Подтверждение почты';
  if (purpose === 'email') return 'Новая почта';
  return 'Вход в аккаунт';
}

function emailHtml(code, purpose) {
  const title = purposeText(purpose);
  return `<!doctype html>
<html lang="ru">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fff1f8;font-family:'Segoe UI',Arial,sans-serif;color:#3c1b2c">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff1f8;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 18px 50px rgba(199,53,111,.14)">
        <tr>
          <td style="background:linear-gradient(135deg,#ff4f9a,#ff8fbc);padding:28px 32px;color:#fff">
            <div style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;opacity:.85">Cocogramm</div>
            <div style="font-size:26px;font-weight:800;margin-top:6px">${title}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:32px">
            <p style="margin:0 0 10px;font-size:16px;line-height:1.5">Привет! Это ваш код для входа в Cocogramm:</p>
            <div style="margin:22px 0;padding:20px;border-radius:18px;background:#fff1f8;border:1px solid #ffd0e2;text-align:center">
              <div style="font-size:40px;letter-spacing:10px;font-weight:800;color:#e24387;font-family:Consolas,monospace">${code}</div>
            </div>
            <p style="margin:0 0 8px;font-size:14px;line-height:1.55;color:#7a5264">Код действует <b>10 минут</b>. Если вы не запрашивали вход, просто проигнорируйте письмо — пароль и аккаунт останутся в безопасности.</p>
            <p style="margin:24px 0 0;font-size:13px;color:#a2738a">Cocogramm · тёплый мессенджер с подарками</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function brevoSend({ to, subject, html, text }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(BREVO_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey(),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName(), email: fromAddress() },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`Brevo ответил ${response.status}${detail ? `: ${detail.slice(0, 180)}` : ''}`);
    }
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('Почтовый сервис не ответил. Попробуйте ещё раз.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function sendLoginCode(email, code, options = {}) {
  const to = normalizeEmail(email);
  const purpose = options.purpose || 'login';
  const subject = `${purposeText(purpose)} · Cocogramm`;
  const text =
    `Код для входа в Cocogramm: ${code}\n\n` +
    'Код действует 10 минут. Если вы не запрашивали вход, проигнорируйте письмо.';

  if (!enabled()) {
    if (!devAllowed()) {
      throw new Error('Почта на сервере не настроена. Добавьте BREVO_API_KEY и MAIL_FROM.');
    }
    console.log(`[mail] Код для ${to}: ${code} (Brevo не настроен, режим разработки)`);
    return { devCode: code };
  }

  await brevoSend({ to, subject, html: emailHtml(code, purpose), text });
  return {};
}

module.exports = {
  enabled,
  sendLoginCode,
  maskEmail,
  normalizeEmail,
  validEmail,
};
