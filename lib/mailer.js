'use strict';
// E-posta gönderimi: Brevo HTTPS API (Render Free'de çalışır) veya SMTP (Gmail uygulama şifresi).
// Doğrulama kodu asla loglanmaz.
const nodemailer = require('nodemailer');

const env = process.env;
const BREVO_URL = env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';
const hasBrevo = !!env.BREVO_API_KEY;
const hasSmtp = !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
const provider = hasBrevo ? 'brevo' : hasSmtp ? 'smtp' : null;
const fromRaw = env.MAIL_FROM || env.SMTP_FROM || env.SMTP_USER || '';

// "Ad <adres>" veya sadece "adres" biçimini ayır
function parseFrom(raw) {
  const m = String(raw).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || 'Zevron AI', email: m[2].trim() } : { name: 'Zevron AI', email: String(raw).trim() };
}

const transporter = provider === 'smtp'
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 587),
      secure: env.SMTP_SECURE === 'true',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000
    })
  : null;

class MailError extends Error {
  constructor(kind, detail) { super(detail || kind); this.kind = kind; }
}

function classifySmtp(e) {
  const rc = e.responseCode, msg = String(e.response || e.message || '');
  if (e.code === 'EAUTH' || rc === 535 || rc === 534) return 'config';
  if (rc === 550 && /limit|quota|exceed/i.test(msg)) return 'limit';
  if (rc === 421 || rc === 450 || rc === 451 || rc === 452) return 'limit';
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'EDNS', 'ENOTFOUND'].includes(e.code)) return 'network';
  return 'unknown';
}

async function sendViaSmtp(to, subject, text, html) {
  try {
    await transporter.sendMail({ from: fromRaw, to, subject, text, ...(html ? { html } : {}) });
  } catch (e) {
    const kind = classifySmtp(e);
    console.error('[mail] smtp hata:', kind, e.code || e.responseCode || '');
    throw new MailError(kind);
  }
}

async function sendViaBrevo(to, subject, text, html) {
  const sender = parseFrom(fromRaw);
  let r;
  try {
    r = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text, ...(html ? { htmlContent: html } : {}) }),
      signal: AbortSignal.timeout(15000)
    });
  } catch (e) {
    console.error('[mail] brevo ağ hatası:', e.name);
    throw new MailError('network');
  }
  if (r.ok) return;
  let body = {};
  try { body = await r.json(); } catch {}
  let kind = 'unknown';
  if (r.status === 401 || r.status === 403) kind = 'config';
  else if (r.status === 429) kind = 'limit';
  else if (r.status === 400 && /sender|from/i.test(String(body.message || ''))) kind = 'config';
  else if (r.status === 400 && /limit|quota/i.test(String(body.message || ''))) kind = 'limit';
  console.error('[mail] brevo hata:', r.status, kind, body.code || '');
  throw new MailError(kind);
}

// kind: 'verify' (e-posta doğrulama) veya 'reset' (şifre sıfırlama)
function template(code, lang, kind = 'verify') {
  const en = lang === 'en', reset = kind === 'reset';
  const subject = reset
    ? (en ? 'Zevron AI — Password reset code' : 'Zevron AI — Şifre sıfırlama kodun')
    : (en ? 'Zevron AI — Your verification code' : 'Zevron AI — E-posta doğrulama kodun');
  const label = reset ? (en ? 'password reset code' : 'şifre sıfırlama kodun') : (en ? 'verification code' : 'doğrulama kodun');
  const text = en
    ? `Your Zevron AI ${label}: ${code}\n\nThe code is valid for 10 minutes and can be used ONCE.\nDo not share it with anyone.`
    : `Zevron AI ${label}: ${code}\n\nKod 10 dakika geçerlidir ve TEK KULLANIMLIKTIR.\nBu kodu başkasıyla paylaşma.`;
  const html = en
    ? `<div style="font-family:sans-serif"><p>Your Zevron AI ${label}:</p><h2 style="letter-spacing:6px">${code}</h2><p>Valid for 10 minutes and <b>single use</b>. Do not share it.</p></div>`
    : `<div style="font-family:sans-serif"><p>Zevron AI ${label}:</p><h2 style="letter-spacing:6px">${code}</h2><p>Kod 10 dakika geçerlidir ve <b>tek kullanımlıktır</b>. Kimseyle paylaşma.</p></div>`;
  return { subject, text, html };
}

async function sendCode(to, code, lang, kind = 'verify') {
  if (!provider) throw new MailError('config');
  const { subject, text, html } = template(code, lang, kind);
  return provider === 'brevo' ? sendViaBrevo(to, subject, text, html) : sendViaSmtp(to, subject, text, html);
}

// Düz metin bildirimi (ör. yöneticiye yeni randevu / iptal haberi)
async function sendText(to, subject, text) {
  if (!provider) throw new MailError('config');
  return provider === 'brevo' ? sendViaBrevo(to, subject, text, '') : sendViaSmtp(to, subject, text, '');
}

module.exports = { enabled: !!provider, provider, sendCode, sendText, MailError };
