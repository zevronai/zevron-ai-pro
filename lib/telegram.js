'use strict';
// Telegram bot bildirimleri (ücretsiz): yöneticiye randevu mesajı ve otomatik yedek dosyası gönderir.
// TELEGRAM_BOT_TOKEN tanımlı değilse sessizce atlanır; randevu akışını bozmaz.
const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
const API_BASE = (process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
const API = `${API_BASE}/bot${token}`;
const enabled = !!token;

// Tek istek yolu: JSON gövde veya hazır FormData (rawBody) ile Telegram API çağrısı
async function callApi(method, payload, timeoutMs = 15000, rawBody = null) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}/${method}`, {
      method: 'POST',
      headers: rawBody ? undefined : { 'Content-Type': 'application/json' },
      body: rawBody || JSON.stringify(payload || {}),
      signal: ctrl.signal
    });
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok || j.ok === false) throw new Error(j.description || `telegram ${r.status}`);
    return j.result;
  } finally { clearTimeout(to); }
}

async function sendMessage(chatId, text) {
  if (!enabled || !chatId) return false;
  try {
    await callApi('sendMessage', { chat_id: chatId, text: String(text).slice(0, 4096), disable_web_page_preview: true });
    return true;
  } catch (e) {
    console.error('[telegram] mesaj gönderilemedi:', e.message);
    return false;
  }
}

async function sendDocument(chatId, filename, content, caption) {
  if (!enabled || !chatId) return false;
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) form.append('caption', String(caption).slice(0, 1024));
  form.append('document', new Blob([content], { type: 'application/json' }), filename);
  try {
    await callApi('sendDocument', null, 30000, form);
    return true;
  } catch (e) {
    console.error('[telegram] dosya gönderilemedi:', e.message);
    return false;
  }
}

// Mesaj metnini kodla karşılaştırmak için sadeleştir: "/start ABCD-EFGH" ve "abcd efgh" → "ABCDEFGH"
const normalizeCode = raw => String(raw || '').trim().replace(/^\/start(@\w+)?/i, '').replace(/[\s-]+/g, '').toUpperCase();

// Bekleyen en son güncelleme kimliği (yeni kod verilmeden önce eski mesajları atlamak için)
async function latestUpdateId() {
  const last = await callApi('getUpdates', { offset: -1, timeout: 0 }, 10000);
  return Array.isArray(last) && last.length ? last[last.length - 1].update_id : 0;
}

// Bota yazılan mesajlarda tek kullanımlık kodu arar; kodu yazan sohbetin kimliğini döndürür.
// nextOffset: işlenmiş sayılacak ilk güncelleme (eski mesajlar bir daha kontrol edilmesin).
async function pollForCode(code, offset) {
  const want = normalizeCode(code);
  const updates = await callApi('getUpdates', { offset, timeout: 0, allowed_updates: ['message'] }, 10000);
  const list = Array.isArray(updates) ? updates : [];
  const nextOffset = list.length ? Math.max(offset, list[list.length - 1].update_id + 1) : offset;
  for (const u of list) {
    const m = u.message || u.edited_message;
    if (m && m.chat && m.chat.id && normalizeCode(m.text) === want) return { chatId: String(m.chat.id), nextOffset };
  }
  return { chatId: null, nextOffset };
}

module.exports = { enabled, sendMessage, sendDocument, latestUpdateId, pollForCode };
