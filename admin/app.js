'use strict';
// Zevron Admin — yalnızca Zevron'a özel. ADMIN_KEY koda gömülü değildir; kullanıcı bu cihazda girer ve X-Admin-Key başlığında gider.
const $ = id => document.getElementById(id);
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
  || location.protocol === 'file:' || location.protocol === 'capacitor:' || (location.hostname === 'localhost' && !location.port);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: k => { try { localStorage.removeItem(k); } catch {} }
};
let base = store.get('zv_server') || '', key = store.get('zv_key') || '';
let newIds = new Set(); // bu çizimde yeni gelen bekleyen kartlar (nabız animasyonu)
let pollTimer = null, polling = false, seen = new Set(), firstLoad = true, lastSig = '', lastItems = [], deferred = false;
const drafts = new Map();
let audioCtx = null;

const url = p => base.replace(/\/+$/, '') + p;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { pending: 'Bekliyor', approved: 'Onaylandı', rejected: 'Reddedildi', cancelled: 'İptal edildi', expired: 'Süresi geçti' };
const validBase = v => /^https:\/\/[^\s/]+/i.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(v);

// Sunucu uyanıyor göstergesi (Render Free)
let slow = 0;
function trackSlow() {
  let flagged = false;
  const tm = setTimeout(() => { flagged = true; slow++; $('wake').hidden = false; }, 3500);
  return () => { clearTimeout(tm); if (flagged && --slow <= 0) { slow = 0; $('wake').hidden = true; } };
}
async function call(path, opts = {}) {
  const done = trackSlow(), ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 80000);
  try {
    const r = await fetch(url(path), { ...opts, signal: ctrl.signal, headers: { 'Content-Type': 'application/json', 'X-Admin-Key': key, 'X-Lang': 'tr', ...(opts.headers || {}) } });
    let j = {}; try { j = await r.json(); } catch {}
    if (!r.ok) throw new Error(j.error || (r.status >= 502 ? 'Sunucu henüz hazır değil, birkaç saniye sonra tekrar dene.' : 'Sunucu isteği başarısız.'));
    return j;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Sunucu zamanında yanıt vermedi.');
    if (e instanceof TypeError) throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını ve adresi kontrol et; sunucu uyanıyor olabilir.');
    throw e;
  } finally { clearTimeout(to); done(); }
}

// Sesli uyarı (880 Hz). Tarayıcı izni için ilk dokunuşta AudioContext açılır.
function unlockAudio() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx && C) audioCtx = new C();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  } catch {}
}
function beep() {
  try {
    unlockAudio(); if (!audioCtx) return;
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
    g.gain.setValueAtTime(0.2, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.6);
    o.start(); o.stop(audioCtx.currentTime + 0.6);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  } catch {}
}
document.addEventListener('pointerdown', unlockAudio, { passive: true });

// Kartları çiz (yazılmakta olan taslaklar korunur)
function saveDrafts() { document.querySelectorAll('textarea[data-draft]').forEach(t => { if (t.value) drafts.set(t.dataset.draft, t.value); else drafts.delete(t.dataset.draft); }); }
function render(items) {
  saveDrafts();
  const pending = items.filter(a => a.status === 'pending').length;
  const badge = $('count'); badge.hidden = !pending; badge.textContent = pending;
  document.title = (pending ? `(${pending}) ` : '') + 'Zevron Admin';
  $('cards').innerHTML = items.length ? items.map(a => `
    <article class="card ${esc(a.status)}${newIds.has(a.id) ? ' fresh' : ''}" data-id="${a.id}">
      <h3>${esc(a.game)} <span class="status ${esc(a.status)}">${STATUS[a.status] || esc(a.status)}</span></h3>
      <div class="meta">${esc(a.username)} · ${esc(a.email)}${a.discord_id ? ' · Discord: ' + esc(a.discord_id) : ''}<br>
        ${a.start_at ? new Date(a.start_at).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Saat belirtilmedi'}${a.duration_min ? ' · ' + a.duration_min / 60 + ' saat' : ''}</div>
      <p>${esc(a.requested_text)}</p>
      ${a.admin_reply ? `<p><b>Son yanıt:</b> ${esc(a.admin_reply)}</p>` : ''}
      ${['cancelled', 'expired'].includes(a.status) ? '' : `<div class="actions">
        <button class="ok" data-act="approve">Onayla · Geliyorum</button>
        <button class="reject" data-act="reject">Reddet</button>
        <button class="quick" data-act="quick" data-text="5 dk gecikeceğim">5 dk gecikeceğim</button>
        <button class="quick" data-act="quick" data-text="22:00 yapalım mı?">22:00 yapalım mı?</button>
        <button class="quick" data-act="quick" data-text="Discord ses kanalındayım">Discord ses kanalındayım</button>
      </div>
      <div class="reply">
        <textarea data-draft="${a.id}" maxlength="1000" placeholder="Özel mesaj / saat öner..." aria-label="Özel mesaj">${esc(drafts.get(String(a.id)) || '')}</textarea>
        <button data-act="custom">Özel yanıt gönder</button>
      </div>`}
      <div class="del"><button class="danger" data-act="delete">Sil</button></div>
    </article>`).join('') : '<div class="empty">Henüz kullanıcı randevusu yok.</div>';
}
function maybeRender(items) {
  const typing = document.activeElement && document.activeElement.matches && document.activeElement.matches('textarea[data-draft]');
  if (typing) { deferred = true; return; } // yazarken ekranı yenileme
  deferred = false; render(items);
}
document.addEventListener('focusout', () => { setTimeout(() => { if (deferred) maybeRender(lastItems); }, 50); });

async function refresh() {
  if (polling) return; polling = true;
  try {
    const items = await call('/api/admin/appointments');
    let fresh = false;
    const prevIds = new Set(seen), firstLoadNow = firstLoad;
    for (const a of items) if (!seen.has(a.id)) { seen.add(a.id); if (a.status === 'pending' && !firstLoad) fresh = true; }
    if (firstLoad && items.some(a => a.status === 'pending')) fresh = true; // ilk açılışta bekleyen varsa hatırlat
    firstLoad = false;
    if (fresh) beep();
    const sig = JSON.stringify(items);
    newIds = new Set(fresh && !firstLoadNow ? items.filter(a => a.status === 'pending' && !prevIds.has(a.id)).map(a => a.id) : []);
    lastItems = items;
    if (sig !== lastSig) { lastSig = sig; maybeRender(items); }
    $('dash-msg').textContent = '';
  } catch (e) {
    $('dash-msg').textContent = e.message;
    if (/anahtar/i.test(e.message)) disconnect(e.message);
  } finally { polling = false; }
}

async function reply(id, status, text, btn) {
  if (btn) btn.disabled = true;
  try {
    await call(`/api/admin/appointments/${id}/reply`, { method: 'POST', body: JSON.stringify({ status, reply: text }) });
    drafts.delete(String(id)); lastSig = ''; await refresh();
  } catch (e) { alert(e.message); }
  finally { if (btn) btn.disabled = false; }
}
$('cards').addEventListener('click', e => {
  const btn = e.target.closest('button[data-act]'); if (!btn) return;
  const card = btn.closest('.card'), id = Number(card.dataset.id);
  switch (btn.dataset.act) {
    case 'approve': return reply(id, 'approved', 'Geliyorum', btn);
    case 'reject': return reply(id, 'rejected', 'Randevuyu reddettim', btn);
    case 'quick': return reply(id, 'pending', btn.dataset.text, btn);
    case 'delete': {
      if (!confirm('Bu randevu kalıcı olarak silinsin mi?')) return;
      btn.disabled = true;
      return call(`/api/admin/appointments/${id}`, { method: 'DELETE' }).then(() => {
        card.classList.add('leaving'); // 250 ms solma, sonra yenile
        setTimeout(() => { lastSig = ''; refresh(); }, 250);
      }).catch(e => { btn.disabled = false; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); alert(e.message); });
    }
    case 'custom': {
      const ta = card.querySelector('textarea'), text = ta.value.trim();
      if (text) reply(id, 'pending', text, btn);
    }
  }
});

async function connect() {
  try {
    await call('/api/admin/appointments');
    $('connect').hidden = true; $('dashboard').hidden = false;
    firstLoad = true; seen = new Set(); lastSig = '';
    await refresh();
    clearInterval(pollTimer); pollTimer = setInterval(refresh, 5000);
    registerPush();
  } catch (e) { $('connect-msg').textContent = e.message; }
}
function disconnect(message) {
  clearInterval(pollTimer); pollTimer = null;
  store.del('zv_server'); store.del('zv_key'); base = ''; key = '';
  $('dashboard').hidden = true; $('connect').hidden = false;
  $('server').value = IS_NATIVE ? '' : location.origin; $('key').value = '';
  $('connect-msg').textContent = typeof message === 'string' ? message : '';
}
$('save').onclick = () => {
  unlockAudio();
  const b = $('server').value.trim(), k = $('key').value.trim();
  if (!validBase(b) || k.length < 24) { $('connect-msg').textContent = 'Geçerli bir https:// sunucu adresi ve en az 24 karakterlik ADMIN_KEY gir.'; return; }
  base = b; key = k; store.set('zv_server', b); store.set('zv_key', k);
  $('connect-msg').textContent = 'Bağlanılıyor…';
  connect();
};
$('clear-all').onclick = async () => {
  if (!lastItems.length) return;
  if (!confirm(`Tüm randevular (${lastItems.length}) kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
  const b = $('clear-all'); b.disabled = true;
  try { const r = await call('/api/admin/appointments/clear', { method: 'POST', body: JSON.stringify({ confirm: true }) }); $('dash-msg').textContent = ''; lastSig = ''; await refresh(); $('cards').classList.remove('cleared'); void $('cards').offsetWidth; $('cards').classList.add('cleared'); alert(r.deleted + ' randevu silindi.'); }
  catch (e) { alert(e.message); } finally { b.disabled = false; }
};
$('refresh').onclick = () => { lastSig = ''; refresh(); };
$('disconnect').onclick = () => disconnect();

// Web Push (VAPID varsa; Android WebView desteklemez — PWA olarak Chrome'da çalışır)
async function registerPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !location.protocol.startsWith('http')) return;
  try {
    const r = await fetch(url('/api/push/public-key')); const { key: pub } = await r.json();
    if (!pub) return;
    if ((await Notification.requestPermission()) !== 'granted') return;
    const reg = await navigator.serviceWorker.register('sw.js');
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const raw = atob(pub.replace(/-/g, '+').replace(/_/g, '/'));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
    }
    await call('/api/admin/push-subscription', { method: 'POST', body: JSON.stringify({ subscription: sub }) });
  } catch (e) { console.info('Push bildirimi kullanılamıyor:', e.message); }
}

// Başlangıç
$('server').value = base || (IS_NATIVE ? '' : location.origin);
$('key').value = key;
if (base && key) connect();
if (!IS_NATIVE && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});


// =====================================================================
//  Sekmeler ve katalog yönetimi
// =====================================================================
function showTab(name) {
  const views = { appts: 'view-appts', games: 'view-games', users: 'view-users', settings: 'view-settings' };
  for (const k in views) $(views[k]).hidden = k !== name;
  for (const k in views) { const tab = $('tab-' + k); const on = k === name; tab.classList.toggle('active', on); tab.setAttribute('aria-selected', on); }
  if (name === 'games') initGames();
  if (name === 'users') { loadUsers(); loadProRequests(); }
  if (name === 'settings') { hideCode(); loadSettings(); } else stopTgPoll();
}
$('tab-appts').onclick = () => showTab('appts');
$('tab-games').onclick = () => showTab('games');
$('tab-users').onclick = () => showTab('users');
$('tab-settings').onclick = () => showTab('settings');

const G = { q: '', category: '', page: 0, pages: 1, items: [], cats: [], editing: null, seq: 0, ready: false };
async function initGames() {
  if (G.ready) return; G.ready = true;
  try { G.cats = await call('/api/games/categories'); } catch { G.cats = []; }
  const opts = G.cats.map(c => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join('');
  $('g-cat').innerHTML = '<option value="">Tüm kategoriler</option>' + opts;
  $('f-cat').innerHTML = opts;
  loadGames(true);
}
async function loadGames(reset) {
  const seq = ++G.seq;
  if (reset) { G.page = 0; G.items = []; }
  try {
    const qs = new URLSearchParams({ page: G.page + 1, limit: 30, sort: G.q ? 'relevance' : 'name' });
    if (G.q) qs.set('q', G.q); if (G.category) qs.set('category', G.category);
    const r = await call('/api/admin/games?' + qs);
    if (seq !== G.seq) return;
    G.page = r.page; G.pages = r.pages; G.items = G.items.concat(r.items);
    $('games-total').textContent = `(${r.total})`;
    $('game-list').innerHTML = G.items.length ? G.items.map(g => `
      <div class="grow" data-id="${g.id}">
        <div><b>${esc(g.name)}</b><small>${esc(g.categoryName)} · ${esc(g.platform)}${g.needsId ? ' · ' + esc(g.idLabel) : ''}</small></div>
        <div class="gbtn"><button class="secondary" data-gact="edit">Düzenle</button><button class="danger" data-gact="del">Sil</button></div>
      </div>`).join('') : '<div class="empty">Oyun bulunamadı.</div>';
    $('g-more').hidden = G.page >= G.pages;
    $('game-msg').textContent = '';
  } catch (e) { $('dash-msg').textContent = e.message; }
}
let gTimer = null;
$('g-q').addEventListener('input', e => { clearTimeout(gTimer); gTimer = setTimeout(() => { G.q = e.target.value.trim(); loadGames(true); }, 250); });
$('g-cat').onchange = e => { G.category = e.target.value; loadGames(true); };
$('g-more').onclick = () => loadGames(false);

function openForm(g) {
  G.editing = g ? g.id : null;
  $('game-form-title').textContent = g ? 'Oyunu düzenle' : 'Yeni oyun';
  $('f-name').value = g ? g.name : ''; $('f-cat').value = g ? g.category : (G.cats[0] ? G.cats[0].slug : '');
  $('f-plat').value = g ? g.platform : 'pc'; $('f-label').value = g ? (g.idLabel || '') : '';
  $('f-needs').checked = g ? g.needsId : true; $('f-icon').value = g ? (g.icon || '') : '';
  $('f-alias').value = g ? (g.aliases || []).join('|') : ''; $('game-msg').textContent = '';
  $('game-form').hidden = false; $('f-name').focus();
}
$('game-new').onclick = () => openForm(null);
$('f-cancel').onclick = () => { $('game-form').hidden = true; };
$('game-form').onsubmit = async e => {
  e.preventDefault();
  const icon = $('f-icon').value.trim();
  if (icon && !/^https:\/\//i.test(icon)) { $('game-msg').textContent = 'İkon adresi https:// ile başlamalı.'; return; }
  const body = { name: $('f-name').value, category: $('f-cat').value, platform: $('f-plat').value, idLabel: $('f-label').value, needsId: $('f-needs').checked, icon: icon || null, aliases: $('f-alias').value };
  const btn = $('f-save'); btn.disabled = true;
  try {
    await call(G.editing ? `/api/admin/games/${G.editing}` : '/api/admin/games', { method: G.editing ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    $('game-form').hidden = true; loadGames(true);
  } catch (err) { $('game-msg').textContent = err.message; $('game-form').classList.remove('shake'); void $('game-form').offsetWidth; $('game-form').classList.add('shake'); }
  finally { btn.disabled = false; }
};
$('game-list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-gact]'); if (!b) return;
  const row = b.closest('.grow'), g = G.items.find(x => x.id === Number(row.dataset.id)); if (!g) return;
  if (b.dataset.gact === 'edit') return openForm(g);
  if (!confirm(`"${g.name}" katalogdan silinsin mi? (Geçmiş randevular etkilenmez.)`)) return;
  try { await call(`/api/admin/games/${g.id}`, { method: 'DELETE' }); row.classList.add('leaving'); setTimeout(() => loadGames(true), 250); }
  catch (err) { alert(err.message); }
});

function impMsg(text, bad) { const el = $('imp-msg'); el.textContent = text; el.className = bad ? 'err' : 'okmsg'; }
$('imp-file').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 10 * 1024 * 1024) { impMsg('Dosya 10 MB sınırını aşıyor. Daha küçük parçalara böl.', true); return; }
  $('imp-text').value = await f.text(); impMsg(`${f.name} okundu. "İçe aktar"a bas.`, false);
});
$('imp-go').onclick = async () => {
  const text = $('imp-text').value.trim(); if (!text) return impMsg('Önce dosya seç veya metin yapıştır.', true);
  let body;
  if (/^[\[{]/.test(text)) { try { body = JSON.parse(text); } catch { return impMsg('JSON biçimi hatalı.', true); } } else body = { csv: text };
  const b = $('imp-go'); b.disabled = true; impMsg('İçe aktarılıyor…', false);
  try {
    const r = await call('/api/admin/games/import', { method: 'POST', body: JSON.stringify(Array.isArray(body) ? { games: body } : body) });
    impMsg(`Eklendi: ${r.inserted} · güncellendi: ${r.updated} · atlandı: ${r.skipped} · geçersiz: ${r.invalid}`, false);
    G.ready = false; await initGames();
  } catch (e) { impMsg(e.message, true); } finally { b.disabled = false; }
};
$('seed-go').onclick = async () => {
  const b = $('seed-go'); b.disabled = true; impMsg('Katalog yükleniyor…', false);
  try { const r = await call('/api/admin/games/seed', { method: 'POST', body: '{}' }); impMsg(`Eklendi: ${r.inserted} · güncellendi: ${r.updated}`, false); G.ready = false; await initGames(); }
  catch (e) { impMsg(e.message, true); } finally { b.disabled = false; }
};

// =====================================================================
//  Kullanıcılar (Pro aç/kapat) ve yedek indirme
// =====================================================================
const U = { q: '', timer: null };
async function loadUsers() {
  try {
    const qs = U.q ? '?q=' + encodeURIComponent(U.q) : '';
    const items = await call('/api/admin/users' + qs);
    $('users-msg').textContent = '';
    $('user-list').innerHTML = items.length ? items.map(u => `
      <div class="grow" data-id="${u.id}">
        <div><b>${esc(u.username)}</b> ${u.is_pro ? '<span class="status approved">PRO</span>' : '<span class="status">Klasik</span>'}<small>${esc(u.email)} · ${u.provider === 'google' ? 'Google' : 'E-posta'} · ${new Date(u.created_at).toLocaleDateString('tr-TR')}</small></div>
        <div class="gbtn"><button class="${u.is_pro ? 'secondary' : ''}" data-uact="pro" data-pro="${u.is_pro ? '0' : '1'}">${u.is_pro ? "Pro'yu kapat" : 'Pro aç'}</button></div>
      </div>`).join('') : '<div class="empty">Doğrulanmış kullanıcı yok.</div>';
  } catch (e) { $('users-msg').textContent = e.message; }
}
$('u-q').addEventListener('input', e => { clearTimeout(U.timer); U.timer = setTimeout(() => { U.q = e.target.value.trim(); loadUsers(); }, 250); });
$('user-list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-uact]'); if (!b) return;
  const row = b.closest('.grow'), id = Number(row.dataset.id), pro = b.dataset.pro === '1';
  b.disabled = true;
  try { await call(`/api/admin/users/${id}/pro`, { method: 'PATCH', body: JSON.stringify({ pro }) }); await loadUsers(); }
  catch (err) { alert(err.message); b.disabled = false; }
});
// Pro talepleri: ödeme notuyla gelen talepleri listele, "Pro'yu aç" ile onayla veya reddet.
async function loadProRequests() {
  try {
    const items = await call('/api/admin/pro-requests');
    $('pro-req-msg').textContent = '';
    const ST = { pending: ['Bekliyor', 'status'], approved: ['Onaylandı', 'status approved'], rejected: ['Reddedildi', 'status rejected'] };
    $('pro-req-list').innerHTML = items.length ? items.map(r => `
      <div class="grow" data-id="${r.id}">
        <div><b>${esc(r.username)}</b> <span class="${ST[r.status]?.[1] || 'status'}">${ST[r.status]?.[0] || esc(r.status)}</span>
          <small>${esc(r.email)} · ${new Date(r.created_at).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</small>
          ${r.note ? `<small style="white-space:pre-wrap">Ödeme notu: ${esc(r.note)}</small>` : ''}
        </div>
        ${r.status === 'pending' ? `<div class="gbtn"><button type="button" data-pact="approve">Pro'yu aç</button><button type="button" class="danger" data-pact="reject">Reddet</button></div>` : ''}
      </div>`).join('') : '<div class="empty">Pro talebi yok.</div>';
  } catch (e) { $('pro-req-msg').textContent = e.message; }
}
$('pro-req-list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-pact]'); if (!b) return;
  const row = b.closest('.grow'), id = Number(row.dataset.id), act = b.dataset.pact;
  if (act === 'reject' && !confirm('Bu Pro talebi reddedilsin mi?')) return;
  b.disabled = true;
  try { await call(`/api/admin/pro-requests/${id}/${act}`, { method: 'POST', body: '{}' }); await loadProRequests(); await loadUsers(); }
  catch (err) { alert(err.message); b.disabled = false; }
});
$('backup-btn').onclick = async () => {
  const b = $('backup-btn'); b.disabled = true;
  try {
    const r = await fetch(url('/api/admin/backup'), { headers: { 'X-Admin-Key': key } });
    if (!r.ok) { let j = {}; try { j = await r.json(); } catch {} throw new Error(j.error || 'Yedek indirilemedi.'); }
    const blob = await r.blob(), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `zevron-yedek-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { alert(e.message); } finally { b.disabled = false; }
};

// Yedeği geri yükle: JSON dosyasını sunucuya gönder; mevcut veriler yedekteki verilerle değişir.
$('restore-btn').onclick = () => $('restore-file').click();
$('restore-file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > 12 * 1024 * 1024) { alert('Yedek dosyası 12 MB sınırını aşıyor.'); return; }
  let data; try { data = JSON.parse(await f.text()); } catch { alert('Dosya geçerli bir JSON değil.'); return; }
  if (!data || !Array.isArray(data.users) || !Array.isArray(data.appointments)) { alert('Bu dosya bir Zevron yedeği gibi görünmüyor.'); return; }
  if (!confirm(`Mevcut tüm veriler silinip yedekteki veriler yüklenecek (${data.users.length} kullanıcı, ${data.appointments.length} randevu). Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
  const b = $('restore-btn'); b.disabled = true;
  try {
    const r = await call('/api/admin/restore', { method: 'POST', body: JSON.stringify(data) });
    lastSig = ''; seen = new Set(); firstLoad = true; await refresh();
    alert(`Geri yüklendi: ${r.users} kullanıcı, ${r.appointments} randevu, ${r.messages} mesaj, ${r.favorites} favori.`);
  } catch (err) { alert(err.message); } finally { b.disabled = false; }
});

// =====================================================================
//  Ayarlar: Telegram bağlantısı ve otomatik yedek durumu
// =====================================================================
let tgPoll = null;
function stopTgPoll() { if (tgPoll) { clearInterval(tgPoll); tgPoll = null; } }
function hideCode() { $('tg-help').hidden = true; $('tg-code').hidden = true; $('tg-code-val').textContent = ''; }
async function loadSettings(known) {
  let s = known;
  if (!s) { try { s = await call('/api/admin/settings/status'); } catch (e) { $('tg-msg').textContent = e.message; return; } }
  $('tg-status').textContent = !s.telegram
    ? 'Sunucuda TELEGRAM_BOT_TOKEN tanımlı değil. Tanımlamak için kurulum adımlarına bak.'
    : s.telegramLinked
      ? (s.telegramEnv ? 'Telegram bağlı (TELEGRAM_CHAT_ID ortam değişkeniyle sabitlendi).' : 'Telegram bağlı. Bildirimler ve günlük yedek bu sohbete gidiyor.')
      : 'Telegram bağlı değil.';
  $('tg-link').hidden = !s.telegram || s.telegramLinked || s.telegramEnv;
  $('tg-unlink').hidden = !s.telegramLinked || s.telegramEnv;
  $('bk-status').textContent = s.lastBackupAt
    ? `Son yedek: ${new Date(s.lastBackupAt).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}`
    : 'Henüz otomatik yedek alınmadı.';
  if (document.activeElement !== $('pro-pay-info')) $('pro-pay-info').value = s.proPaymentInfo || '';
}
$('pro-pay-save').onclick = async () => {
  const b = $('pro-pay-save'); b.disabled = true; $('pro-pay-msg').textContent = '';
  try {
    await call('/api/admin/settings/pro-payment', { method: 'POST', body: JSON.stringify({ info: $('pro-pay-info').value }) });
    $('pro-pay-msg').textContent = 'Ödeme bilgisi kaydedildi.';
  } catch (e) { $('pro-pay-msg').textContent = e.message; } finally { b.disabled = false; }
};
$('tg-link').onclick = async () => {
  stopTgPoll(); hideCode();
  const b = $('tg-link'); b.disabled = true;
  $('tg-msg').textContent = 'Kod oluşturuluyor…';
  try {
    const r = await call('/api/admin/telegram/link', { method: 'POST', body: '{}' });
    $('tg-code-val').textContent = r.code; $('tg-code').hidden = false; $('tg-help').hidden = false;
    $('tg-msg').textContent = 'Kod bekleniyor… Botu açıp kodu yaz.';
    tgPoll = setInterval(async () => {
      let s; try { s = await call('/api/admin/settings/status'); } catch { return; }
      if (s.telegramLinked) {
        stopTgPoll(); hideCode(); $('tg-msg').textContent = 'Telegram bağlandı.';
        await loadSettings(s);
      } else if (!s.linkPending) {
        stopTgPoll(); hideCode();
        $('tg-msg').textContent = 'Kodun süresi doldu. Yeniden "Telegram\'ı bağla"ya bas.';
      }
    }, 2000);
  } catch (e) { $('tg-msg').textContent = e.message; }
  finally { b.disabled = false; }
};
$('tg-unlink').onclick = async () => {
  if (!confirm('Telegram bağlantısı kaldırılsın mı? Bildirimler ve günlük yedek artık Telegram\'a gitmez.')) return;
  const b = $('tg-unlink'); b.disabled = true;
  try {
    await call('/api/admin/telegram/unlink', { method: 'POST', body: '{}' });
    stopTgPoll(); hideCode();
    $('tg-msg').textContent = 'Telegram bağlantısı kaldırıldı.';
    await loadSettings();
  } catch (e) { $('tg-msg').textContent = e.message; } finally { b.disabled = false; }
};
$('bk-run').onclick = async () => {
  const b = $('bk-run'); b.disabled = true;
  try {
    const r = await call('/api/admin/backup/run', { method: 'POST', body: '{}' });
    await loadSettings();
    $('bk-status').textContent = `Son yedek: ${new Date().toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}${r.sent ? ' · Telegram\'a gönderildi' : ''}`;
  } catch (e) { alert(e.message); } finally { b.disabled = false; }
};
