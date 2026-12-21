'use strict';
// =====================================================================
//  Zevron AI Pro — kullanıcı arayüzü (site + mobil uygulama)
//  Pro özellikler: Zevron AI sohbeti, 1/2/3 saat süre, not, kategori/platform filtreleri.
//  Klasik (prosuz) sürüm: ../free/app.js
// =====================================================================

// ---------- API_BASE: tek yerde tanımlı ----------
// Mobil uygulamada (Capacitor/file:/localhost portsuz) sunucu adresi sabittir; tarayıcıda göreli /api kullanılır.
// Servis adın değişirse yalnızca PROD_URL'i güncelle.
const PROD_URL = 'https://zevron-ai-pro.onrender.com';
const APP_SCHEME = 'zevronrandevu';
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
  || location.protocol === 'file:' || location.protocol === 'capacitor:'
  || (location.hostname === 'localhost' && !location.port); // Capacitor: https://localhost (portsuz). Yerel geliştirme :3000 tarayıcı sayılır.
const API_BASE = IS_NATIVE ? PROD_URL : '';

// ---------- Dil sözlüğü (TR/EN) ----------
const I18N = {
  tr: {
    wake: 'Sunucu uyanıyor, lütfen bekleyin… (ücretsiz barındırmada ilk açılış ~50 sn sürebilir)',
    themeAria: 'Temayı değiştir', langAria: 'Dili değiştir (TR/EN)',
    heroEyebrow: 'BİRLİKTE OYNAYALIM', heroTitle1: 'Oyun planını seç.', heroTitle2: "Zevron'u davet et.",
    heroText: 'Bir oyun ve platform seç, kullanıcı adını yaz, uygun saatini belirt. Zevron onayladığında canlı haberin olur.',
    google: 'Google ile Giriş Yap',
    googleOff: 'Google OAuth anahtarı henüz tanımlanmadı, lütfen aşağıdaki formdan giriş yapın.',
    googleOn: 'Google ile giriş hazır.',
    tabRegister: 'Kayıt Ol', tabLogin: 'Giriş Yap',
    username: 'Kullanıcı adı', email: 'E-posta', password: 'Şifre',
    pwHint: 'En az 10 karakter; küçük harf, büyük harf, rakam ve özel karakterden en az 3 türü kullan.',
    discord: 'Discord ID (isteğe bağlı)', avatar: 'Avatar URL (isteğe bağlı)',
    createAccount: 'Hesap oluştur', loginBtn: 'Giriş yap',
    forgot: 'Şifremi unuttum', forgotTitle: 'Şifre sıfırlama',
    forgotText: 'E-postana 6 haneli sıfırlama kodu gönderelim. Kod 10 dakika geçerlidir ve tek kullanımlıktır. Önce "Kod gönder"e bas.',
    resetCode: 'Sıfırlama kodu', newPassword: 'Yeni şifre', resetBtn: 'Şifreyi güncelle', sendResetCode: 'Kod gönder',
    resetSent: 'Eğer bu e-posta kayıtlıysa sıfırlama kodu gönderildi. Gelen kutunu ve spam klasörünü kontrol et.',
    resetDone: 'Şifren güncellendi. Yeni şifrenle giriş yapabilirsin.',
    noRecovery: 'Şifreni unuttuysan "Şifremi unuttum" ile e-posta kodunla yeni şifre belirleyebilirsin.',
    verifyTitle: 'E-posta doğrulama',
    verifyText: 'E-postana 6 haneli bir kod gönderdik. Kod 10 dakika geçerlidir ve tek kullanımlıktır. Spam klasörüne de bak.',
    verifyCode: 'Doğrulama kodu', verifyBtn: 'Doğrula',
    resend: 'Kodu yeniden gönder', resendIn: 'Yeniden gönder ({n} sn)', back: 'Geri',
    codeSent: 'Kod e-postana gönderildi.', codeResent: 'Yeni kod gönderildi. Eski kodlar geçersiz.',
    verifyNeedCode: 'E-posta doğrulanmadı. Kodun yoksa "Kodu yeniden gönder"e bas.',
    profileTitle: 'Profilin', editProfile: 'Profili düzenle', logout: 'Çıkış', save: 'Kaydet', saved: 'Profil güncellendi.',
    pushOn: 'Telefon bildirimlerini aç', pushOff: 'Telefon bildirimlerini kapat', pushOnDone: 'Telefon bildirimleri açıldı.', pushOffDone: 'Telefon bildirimleri kapatıldı.', pushDenied: 'Bildirim izni verilmedi. Tarayıcı ayarlarından izin verebilirsin.', pushUnsupported: 'Bu cihaz veya tarayıcı telefon bildirimini desteklemiyor.',
    bookTitle: "Zevron'u oyuna davet et", bookText: 'Oyunu ve platformu seç, hesap bilgini gir, saatini belirt.',
    gamesAria: 'Oyun seçimi', playerName: 'Oyuncu adı / ID', phId: 'Örn. Oyuncu#TR1', phName: 'Kullanıcı adını yaz',
    startAt: 'Tarih ve saat', note: 'Not (isteğe bağlı)', notePh: 'Eklemek istediğin bir şey...',
    sendInvite: 'Davet gönder', pickGame: 'Lütfen bir oyun seç.', badTime: 'Geçerli bir tarih/saat seç.',
    inviteSent: 'Davet gönderildi. Zevron yanıt verdiğinde burada göreceksin.',
    conflictWarn: ' Not: bu saatte başka bir randevu var; Zevron çakışmayı inceleyecek.',
    busySlots: 'Dolu saatler', freeSlots: 'Boş saat önerileri', noBusy: 'Yakın zamanda dolu saat yok.', noFree: 'Uygun boş saat bulunamadı.',
    lobby: 'Ortak oyun lobisi', noAppts: 'Henüz randevu yok. İlk oyun davetini gönder.',
    st_pending: 'Bekliyor', st_approved: 'Onaylandı', st_rejected: 'Reddedildi', st_cancelled: 'İptal edildi', st_expired: 'Süresi geçti',
    searchPh: 'Oyun ara… (ör. valorant, cs2, gta)', searchAria: 'Oyun ara', categoryAria: 'Kategori', platformAria: 'Platform',
    allCats: 'Tüm kategoriler', allPlat: 'Tüm platformlar', pl_pc: 'PC', pl_mobile: 'Mobil', pl_console: 'Konsol', pl_crossplay: 'Çapraz platform',
    loadMore: 'Daha fazla', loadingGames: 'Oyunlar yükleniyor…', noGames: 'Bu aramayla oyun bulunamadı.', gamesCount: '{n} oyun',
    catalogErr: 'Oyun listesi yüklenemedi.', change: 'Değiştir',
    favoritesTitle: 'Favori oyunların', favoritesAria: 'Favori oyunlar', favAdd: 'Favorilere ekle', favRemove: 'Favorilerden çıkar',
    duration: 'Süre', dur1: '1 saat', dur2: '2 saat', dur3: '3 saat',
    cancelBtn: 'İptal et', cancelling: 'İptal ediliyor…', cancelled: 'Randevu iptal edildi.', cancelAsk: 'Bu randevuyu iptal etmek istiyor musun?',
    timeUnset: 'Saat netleştirilmedi', zevronReply: 'Zevron:',
    chatTitle: 'Zevron AI sohbeti',
    chatHint: 'Örn. “21.30 discorddayım, Valorant gireriz” veya “Yarın akşam CS2 oynayalım”.',
    proNeed: 'Sohbet Pro hesabı ister. Klasik hesabınla üstteki formu kullanabilirsin; Pro için yöneticiye başvur.',
    chatPh: 'Oyun planını buraya yaz...', chatSend: 'Mesajı gönder', you: 'Sen', zevronAi: 'Zevron AI',
    toastReply: 'Zevron yanıtladı: {t}',
    netErr: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol et; sunucu uyanıyorsa birkaç saniye sonra tekrar dene.',
    timeoutErr: 'Sunucu zamanında yanıt vermedi. Lütfen tekrar dene.',
    serverErr: 'Sunucu şu an hazır değil. Birkaç saniye sonra tekrar dene.',
    genericErr: 'İşlem başarısız.',
    oauthFail: 'Google ile giriş tamamlanamadı. Lütfen tekrar dene.',
    sessionEnd: 'Oturum süresi doldu, lütfen yeniden giriş yap.',
    storageNote: 'Bilgi: Sunucu ücretsiz barındırmada çalışıyor; kayıtlar sunucu yeniden başlatıldığında veya güncellendiğinde sıfırlanabilir.'
  },
  en: {
    wake: 'Server is waking up, please wait… (the first load on free hosting can take ~50 s)',
    themeAria: 'Toggle theme', langAria: 'Switch language (TR/EN)',
    heroEyebrow: 'PLAY TOGETHER', heroTitle1: 'Pick your game plan.', heroTitle2: 'Invite Zevron.',
    heroText: 'Pick a game and platform, enter your username and your time. You get notified live when Zevron confirms.',
    google: 'Sign in with Google',
    googleOff: 'Google OAuth is not configured yet; please use the form below.',
    googleOn: 'Google sign-in is ready.',
    tabRegister: 'Sign up', tabLogin: 'Sign in',
    username: 'Username', email: 'Email', password: 'Password',
    pwHint: 'At least 10 characters; use at least 3 of: lowercase, uppercase, digit, symbol.',
    discord: 'Discord ID (optional)', avatar: 'Avatar URL (optional)',
    createAccount: 'Create account', loginBtn: 'Sign in',
    forgot: 'Forgot password', forgotTitle: 'Password reset',
    forgotText: 'We can send a 6-digit reset code to your email. The code is valid for 10 minutes and single-use. Press "Send code" first.',
    resetCode: 'Reset code', newPassword: 'New password', resetBtn: 'Update password', sendResetCode: 'Send code',
    resetSent: 'If this email is registered, a reset code was sent. Check your inbox and spam folder.',
    resetDone: 'Your password was updated. You can sign in with your new password.',
    noRecovery: 'Forgot your password? Use "Forgot password" to set a new one with an email code.',
    verifyTitle: 'Email verification',
    verifyText: 'We sent a 6-digit code to your email. It is valid for 10 minutes and single-use. Check your spam folder too.',
    verifyCode: 'Verification code', verifyBtn: 'Verify',
    resend: 'Resend code', resendIn: 'Resend ({n} s)', back: 'Back',
    codeSent: 'The code was sent to your email.', codeResent: 'A new code was sent. Older codes are void.',
    verifyNeedCode: 'Email not verified. If you have no code, press "Resend code".',
    profileTitle: 'Your profile', editProfile: 'Edit profile', logout: 'Sign out', save: 'Save', saved: 'Profile updated.',
    pushOn: 'Turn on phone notifications', pushOff: 'Turn off phone notifications', pushOnDone: 'Phone notifications are on.', pushOffDone: 'Phone notifications are off.', pushDenied: 'Notification permission was not given. You can allow it in browser settings.', pushUnsupported: 'This device or browser does not support phone notifications.',
    bookTitle: 'Invite Zevron to play', bookText: 'Pick the game and platform, enter your account name and choose a time.',
    gamesAria: 'Game selection', playerName: 'Player name / ID', phId: 'e.g. Player#EUW1', phName: 'Enter your username',
    startAt: 'Date and time', note: 'Note (optional)', notePh: 'Anything you want to add...',
    sendInvite: 'Send invite', pickGame: 'Please pick a game.', badTime: 'Pick a valid date/time.',
    inviteSent: "Invite sent. You will see Zevron's reply here.",
    conflictWarn: ' Note: another appointment overlaps this time; Zevron will review the conflict.',
    busySlots: 'Busy times', freeSlots: 'Suggested free times', noBusy: 'No busy times soon.', noFree: 'No free time found.',
    lobby: 'Shared game lobby', noAppts: 'No appointments yet. Send your first invite.',
    st_pending: 'Pending', st_approved: 'Approved', st_rejected: 'Rejected', st_cancelled: 'Cancelled', st_expired: 'Expired',
    searchPh: 'Search games… (e.g. valorant, cs2, gta)', searchAria: 'Search games', categoryAria: 'Category', platformAria: 'Platform',
    allCats: 'All categories', allPlat: 'All platforms', pl_pc: 'PC', pl_mobile: 'Mobile', pl_console: 'Console', pl_crossplay: 'Crossplay',
    loadMore: 'Load more', loadingGames: 'Loading games…', noGames: 'No games match this search.', gamesCount: '{n} games',
    catalogErr: 'Could not load the game list.', change: 'Change',
    favoritesTitle: 'Your favorite games', favoritesAria: 'Favorite games', favAdd: 'Add to favorites', favRemove: 'Remove from favorites',
    duration: 'Duration', dur1: '1 hour', dur2: '2 hours', dur3: '3 hours',
    cancelBtn: 'Cancel', cancelling: 'Cancelling…', cancelled: 'Appointment cancelled.', cancelAsk: 'Cancel this appointment?',
    timeUnset: 'Time not set', zevronReply: 'Zevron:',
    chatTitle: 'Zevron AI chat',
    chatHint: 'The built-in parser understands Turkish phrases best, e.g. “21.30 discorddayım, Valorant gireriz”. For exact bookings use the form above.',
    proNeed: 'Chat needs a Pro account. You can use the form above with your classic account; ask the admin for Pro.',
    chatPh: 'Write your game plan here...', chatSend: 'Send message', you: 'You', zevronAi: 'Zevron AI',
    toastReply: 'Zevron replied: {t}',
    netErr: 'Could not reach the server. Check your connection; if the server is waking up, try again in a few seconds.',
    timeoutErr: 'The server did not respond in time. Please try again.',
    serverErr: 'The server is not ready yet. Try again in a few seconds.',
    genericErr: 'Operation failed.',
    oauthFail: 'Google sign-in could not be completed. Please try again.',
    sessionEnd: 'Your session expired, please sign in again.',
    storageNote: 'Note: the server runs on free hosting; data may be reset when it restarts or is redeployed.'
  }
};
// Katalogdan gelen Türkçe kimlik etiketlerinin İngilizcesi (bilinmeyen etiket olduğu gibi gösterilir)
const ID_EN = {
  'Steam ID / Steam profili': 'Steam ID / Steam profile', 'Oyun içi kullanıcı adı': 'In-game username',
  'Rockstar Social Club kullanıcı adı': 'Rockstar Social Club username', 'Oyun içi UID': 'In-game UID',
  'Roblox kullanıcı adı': 'Roblox username', 'PSN / Xbox kullanıcı adı': 'PSN / Xbox username',
  'Minecraft kullanıcı adı': 'Minecraft username', 'Epic Games kullanıcı adı': 'Epic Games username',
  'Oyuncu etiketi (#TAG)': 'Player tag (#TAG)'
};
const idLabel = g => (lang === 'en' && ID_EN[g.idLabel]) || g.idLabel || t('playerName');

// ---------- Durum ve yardımcılar ----------
const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  del: k => { try { localStorage.removeItem(k); } catch {} }
};
let lang = store.get('zevron_lang') || ((navigator.language || '').toLowerCase().startsWith('en') ? 'en' : 'tr');
let token = store.get('zevron_token');
let mode = 'register', user = null, verifying = false, resetting = false, selectedGame = null;
const cat = { q: '', category: '', platform: '', page: 0, pages: 1, total: 0, items: [], loading: false, seq: 0, cats: [] };
let pendingEmail = '', es = null, esTimer = null, esFails = 0, cooldownTimer = null, resetCooldownTimer = null, healthPromise = null, healthInfo = null;
let favItems = [], favSet = new Set(); // Pro: favori oyunlar

const t = (key, vars = {}) => String(((I18N[lang] || I18N.tr)[key] ?? I18N.tr[key] ?? key)).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const locale = () => (lang === 'tr' ? 'tr-TR' : 'en-GB');
const fmtDate = iso => new Date(iso).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
function msg(id, text, kind) { const el = $(id); if (!el) return; el.textContent = text || ''; el.className = 'notice' + (kind ? ' ' + kind : ''); if (text && kind) { void el.offsetWidth; el.classList.add(kind === 'err' ? 'shake' : 'pulse'); } } // aynı mesaj tekrarında da animasyon yeniden başlar
function setBusy(btn, on) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + btn.textContent; }
  else { btn.disabled = false; if (btn.dataset.label !== undefined) { btn.innerHTML = btn.dataset.label; delete btn.dataset.label; } }
}
let toastTimer = null;
function toast(text) {
  const el = $('toast'); el.textContent = text; el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
}

// ---------- "Sunucu uyanıyor" göstergesi ----------
let slowCount = 0;
function trackSlow() {
  let flagged = false;
  const tm = setTimeout(() => { flagged = true; slowCount++; $('wake').hidden = false; }, 3500);
  return () => { clearTimeout(tm); if (flagged && --slowCount <= 0) { slowCount = 0; $('wake').hidden = true; } };
}

// ---------- API ----------
class ApiError extends Error { constructor(message, status, data) { super(message); this.status = status; this.data = data || {}; } }
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  const attempts = method === 'GET' ? 4 : 1; // GET: sunucu uyanırken otomatik yeniden dene
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    const done = trackSlow();
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 80000);
    try {
      const r = await fetch(API_BASE + '/api' + path, {
        ...opts, signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'X-Lang': lang, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) }
      });
      let j = {};
      try { j = await r.json(); } catch {}
      if (r.ok) return j;
      if ([502, 503, 504].includes(r.status) && !j.error) { lastErr = new ApiError(t('serverErr'), r.status); }
      else {
        if (r.status === 401 && token && !path.startsWith('/auth/') && !path.startsWith('/events')) { logout(t('sessionEnd')); }
        throw new ApiError(j.error || t('genericErr'), r.status, j);
      }
    } catch (e) {
      if (e instanceof ApiError) throw e;
      lastErr = new ApiError(e.name === 'AbortError' ? t('timeoutErr') : t('netErr'), 0);
    } finally { clearTimeout(to); done(); }
    if (i < attempts - 1) await sleep(3000);
  }
  throw lastErr;
}
function getHealth() {
  if (!healthPromise) healthPromise = api('/health').then(h => (healthInfo = h)).catch(e => { healthPromise = null; throw e; });
  return healthPromise;
}

// ---------- Dil / tema ----------
function applyI18n() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  $('auth-submit').textContent = t(mode === 'login' ? 'loginBtn' : 'createAccount');
  $('lang').textContent = lang === 'tr' ? 'TR / EN' : 'EN / TR';
  updateResendLabel(); updateResetLabel(); updatePushBtn();
  if (catalogBooted) { fillSelects(); renderFavorites(); renderGameGrid(false); }
  syncPlayerField();
  renderOauthNote();
  renderStorageNote();
  $('pro-note').textContent = t('proNeed');
  $('pro-note').hidden = !user || !!user.pro;
  if (user) loadData();
}
function applyTheme() {
  const light = document.body.classList.contains('light');
  $('theme').textContent = light ? '☀' : '☾';
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = light ? '#f2f5fb' : '#111827';
}
$('theme').onclick = () => {
  // Tema geçişi: eski arka plan renginde bir perde 350 ms'de saydamlaşır (yalnızca opacity animasyonu)
  const b = document.body; b.style.setProperty('--veil', getComputedStyle(b).getPropertyValue('--bg'));
  b.classList.remove('veil'); void b.offsetWidth; b.classList.add('veil');
  b.addEventListener('animationend', function h(e) { if (e.animationName === 'veilOut') { b.classList.remove('veil'); b.removeEventListener('animationend', h); } });
  document.body.classList.toggle('light'); store.set('zevron_theme', document.body.classList.contains('light') ? 'light' : 'dark'); applyTheme(); };
$('lang').onclick = () => { lang = lang === 'tr' ? 'en' : 'tr'; store.set('zevron_lang', lang); applyI18n(); paintSlots(); };
(function initTheme() {
  const saved = store.get('zevron_theme');
  if (saved === 'light' || (!saved && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches)) document.body.classList.add('light');
  applyTheme();
})();

function renderOauthNote() {
  if (!healthInfo) return msg('oauth-note', '');
  msg('oauth-note', healthInfo.googleOAuth ? t('googleOn') : t('googleOff'));
}
function renderStorageNote() {
  const el = $('storage-note');
  el.hidden = !(healthInfo && healthInfo.persistentStorage === false);
  el.textContent = t('storageNote');
}

// ---------- Oyun kataloğu (arama + kategori + sayfalama) ----------
function syncPlayerField() {
  $('player-label').textContent = selectedGame ? idLabel(selectedGame) : t('playerName');
  $('player-id').placeholder = selectedGame ? (selectedGame.needsId ? idLabel(selectedGame) : t('phName')) : '';
}
const letterTile = name => `<div class="fallback" aria-hidden="true">${safe(name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase())}</div>`;
const gameIcon = g => g.icon ? `<img src="${safe(g.icon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : letterTile(g.name);
function bindIconFallback(root) {
  root.querySelectorAll('img').forEach(img => img.addEventListener('error', () => {
    img.outerHTML = letterTile(img.getAttribute('data-name') || img.closest('[data-name]')?.dataset.name || '?');
  }, { once: true }));
}
function renderChip() {
  const chip = $('game-chip');
  chip.hidden = !selectedGame;
  if (!selectedGame) return;
  chip.dataset.name = selectedGame.name;
  chip.innerHTML = `${gameIcon(selectedGame)}<div><b>${safe(selectedGame.name)}</b><small>${safe(selectedGame.categoryName || '')}</small></div>`;
  bindIconFallback(chip);
}
// Kartları ekler; yalnızca ilk 12 yeni kart kademeli (stagger) animasyon alır (CSS: --i)
const favStar = g => {
  if (!user || !user.pro) return '';
  const on = favSet.has(g.slug);
  return `<button type="button" class="fav-btn${on ? ' on' : ''}" data-fav="${safe(g.slug)}" aria-label="${safe(t(on ? 'favRemove' : 'favAdd'))}" aria-pressed="${on}">${on ? '★' : '☆'}</button>`;
};
// Favori oyunlar (Pro): randevu formunun üstünde önde gösterilir
function renderFavorites() {
  const wrap = $('fav-panel'), grid = $('fav-grid');
  const show = !!(user && user.pro && favItems.length);
  wrap.hidden = !show;
  if (!show) { grid.innerHTML = ''; return; }
  grid.innerHTML = favItems.map(g => `
    <div role="button" tabindex="0" class="game-card" data-slug="${safe(g.slug)}" data-name="${safe(g.name)}" aria-pressed="${!!selectedGame && selectedGame.slug === g.slug}">
      ${gameIcon(g)}<span class="name">${safe(g.name)}</span>${favStar(g)}
    </div>`).join('');
  bindIconFallback(grid);
}
function renderGameGrid(append = false) {
  const grid = $('game-grid');
  const start = append ? grid.children.length : 0;
  const frag = cat.items.slice(start);
  const html = frag.map((g, i) => `
    <div role="button" tabindex="0" class="game-card${append ? ' fresh' : ''}${i < 12 ? ' stag' : ''}" style="--i:${i}" data-slug="${safe(g.slug)}" data-name="${safe(g.name)}" aria-pressed="${!!selectedGame && selectedGame.slug === g.slug}">
      ${gameIcon(g)}<span class="name">${safe(g.name)}</span>${favStar(g)}
    </div>`).join('');
  if (append) grid.insertAdjacentHTML('beforeend', html); else grid.innerHTML = html;
  bindIconFallback(grid);
  const st = $('game-status');
  if (cat.loading) st.textContent = t('loadingGames');
  else if (!cat.items.length) st.textContent = cat.error ? t('catalogErr') : t('noGames');
  else st.textContent = t('gamesCount', { n: cat.total });
  $('game-more').hidden = cat.page >= cat.pages || !cat.items.length;
  renderChip();
}
async function loadFavorites() {
  if (!user || !user.pro) { favItems = []; favSet = new Set(); if (catalogBooted) renderFavorites(); return; }
  try { const r = await api('/favorites'); favItems = r.items || []; favSet = new Set(favItems.map(g => g.slug)); }
  catch { favItems = []; favSet = new Set(); }
  renderFavorites();
  if (catalogBooted) renderGameGrid(false);
}
async function toggleFav(slug) {
  if (!user || !user.pro) return;
  const on = favSet.has(slug);
  try {
    const r = on
      ? await api('/favorites/' + encodeURIComponent(slug), { method: 'DELETE' })
      : await api('/favorites', { method: 'POST', body: JSON.stringify({ slug }) });
    favItems = r.items || []; favSet = new Set(favItems.map(g => g.slug));
    renderFavorites(); renderGameGrid(false);
  } catch (err) { toast(err.message); }
}
function chooseGame(slug) {
  const g = cat.items.find(x => x.slug === slug) || favItems.find(x => x.slug === slug) || selectedGame;
  if (!g) return;
  selectedGame = g;
  document.querySelectorAll('.game-card').forEach(c => c.setAttribute('aria-pressed', c.dataset.slug === g.slug));
  const card = [...document.querySelectorAll('.game-card')].find(c => c.dataset.slug === g.slug);
  // Seçilen kartın ikonu kısa bir nabız atar (CSS: [aria-pressed=true])
  const icon = card && card.querySelector('img,.fallback'); if (icon) { icon.style.animation = 'none'; void icon.offsetWidth; icon.style.animation = ''; }
  renderChip(); syncPlayerField(); $('player-id').focus();
}
function fillSelects() {
  const c = $('game-category'), p = $('game-platform');
  c.innerHTML = `<option value="">${safe(t('allCats'))}</option>` + cat.cats.map(x => `<option value="${safe(x.slug)}">${safe(x.name)} (${x.count})</option>`).join('');
  c.value = cat.category;
  p.innerHTML = `<option value="">${safe(t('allPlat'))}</option>` + ['pc', 'mobile', 'console', 'crossplay'].map(x => `<option value="${x}">${safe(t('pl_' + x))}</option>`).join('');
  p.value = cat.platform;
}
async function loadCatalog(reset) {
  const seq = ++cat.seq; // eski yanıt yenisini ezmesin
  if (reset) { cat.page = 0; cat.items = []; }
  cat.loading = true; cat.error = false;
  if (reset) $('game-grid').innerHTML = '';
  $('game-status').textContent = t('loadingGames'); $('game-more').disabled = true;
  try {
    const qs = new URLSearchParams({ page: cat.page + 1, limit: 24, sort: cat.q ? 'relevance' : 'popular' });
    if (cat.q) qs.set('q', cat.q); if (cat.category) qs.set('category', cat.category); if (cat.platform) qs.set('platform', cat.platform);
    const r = await api('/games?' + qs);
    if (seq !== cat.seq) return;
    cat.page = r.page; cat.pages = r.pages; cat.total = r.total;
    const had = cat.items.length; cat.items = cat.items.concat(r.items);
    cat.loading = false; renderGameGrid(had > 0);
  } catch (e) {
    if (seq !== cat.seq) return;
    cat.loading = false; cat.error = true; renderGameGrid(cat.items.length > 0);
    $('game-status').textContent = e.message;
  } finally { if (seq === cat.seq) $('game-more').disabled = false; }
}
let catTimer = null;
$('game-search').addEventListener('input', e => { clearTimeout(catTimer); catTimer = setTimeout(() => { cat.q = e.target.value.trim(); loadCatalog(true); }, 250); });
$('game-category').onchange = e => { cat.category = e.target.value; loadCatalog(true); };
$('game-platform').onchange = e => { cat.platform = e.target.value; loadCatalog(true); };
$('game-more').onclick = () => loadCatalog(false);
$('game-grid').addEventListener('click', e => {
  const fav = e.target.closest('[data-fav]');
  if (fav) { e.stopPropagation(); return toggleFav(fav.dataset.fav); }
  const card = e.target.closest('.game-card'); if (card) chooseGame(card.dataset.slug);
});
$('fav-grid').addEventListener('click', e => {
  const fav = e.target.closest('[data-fav]');
  if (fav) { e.stopPropagation(); return toggleFav(fav.dataset.fav); }
  const card = e.target.closest('.game-card'); if (card) chooseGame(card.dataset.slug);
});
function cardKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  if (e.target.closest('[data-fav]')) return; // yıldız düğmesi kendi tıklamasını üretir
  const card = e.target.closest('.game-card'); if (!card) return;
  e.preventDefault(); chooseGame(card.dataset.slug);
}
$('game-grid').addEventListener('keydown', cardKey);
$('fav-grid').addEventListener('keydown', cardKey);
let catalogBooted = false;
async function bootCatalog() {
  if (catalogBooted) return; catalogBooted = true;
  try { cat.cats = await api('/games/categories'); } catch { cat.cats = []; }
  fillSelects(); loadCatalog(true);
}

// ---------- Ekran yönetimi ----------
function render() {
  $('auth').hidden = !!user || verifying || resetting;
  $('verify-wrap').hidden = !verifying || !!user;
  $('reset-wrap').hidden = !resetting || !!user;
  $('app').hidden = !user;
  if (!user) { favItems = []; favSet = new Set(); }
  renderFavorites();
  if (user) {
    $('who').textContent = user.username + ' · ' + user.email + (user.pro ? ' · PRO' : '');
    $('pro-note').hidden = !!user.pro;
    const av = $('avatar-img');
    if (/^https?:\/\//i.test(user.avatar || '')) { av.src = user.avatar; av.hidden = false; av.onerror = () => { av.hidden = true; }; } else av.hidden = true;
    bootCatalog();
    loadFavorites();
    initPushButton();
    $('start-at').min = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
}
function setMode(m) {
  mode = m;
  document.querySelectorAll('.tab').forEach(x => { const on = x.dataset.mode === m; x.classList.toggle('active', on); x.setAttribute('aria-selected', on); });
  ['username-wrap', 'discord-wrap', 'avatar-wrap', 'pw-hint'].forEach(id => { $(id).hidden = m === 'login'; });
  $('login-note').hidden = m !== 'login';
  $('forgot-wrap').hidden = m !== 'login';
  $('username').required = m === 'register';
  $('password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('auth-submit').textContent = t(m === 'login' ? 'loginBtn' : 'createAccount');
  msg('auth-msg', '');
}
document.querySelectorAll('.tab').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });

function openVerify(email, username, note, kind) {
  verifying = true; pendingEmail = email;
  $('verify-username').value = username; $('verify-code').value = '';
  msg('verify-msg', note, kind);
  render(); $('verify-code').focus();
}
function startCooldown(sec) {
  clearInterval(cooldownTimer);
  let left = sec; const btn = $('resend-code');
  const tick = () => { if (left <= 0) { clearInterval(cooldownTimer); cooldownTimer = null; btn.disabled = false; btn.textContent = t('resend'); return; } btn.disabled = true; btn.textContent = t('resendIn', { n: left }); left--; };
  tick(); cooldownTimer = setInterval(tick, 1000);
}
function updateResendLabel() { if (!cooldownTimer) $('resend-code').textContent = t('resend'); }
function updateResetLabel() { if (!resetCooldownTimer) $('reset-resend').textContent = t('sendResetCode'); }
function startResetCooldown(sec) {
  clearInterval(resetCooldownTimer);
  let left = sec; const btn = $('reset-resend');
  const tick = () => { if (left <= 0) { clearInterval(resetCooldownTimer); resetCooldownTimer = null; btn.disabled = false; btn.textContent = t('sendResetCode'); return; } btn.disabled = true; btn.textContent = t('resendIn', { n: left }); left--; };
  tick(); resetCooldownTimer = setInterval(tick, 1000);
}

async function finishLogin(r) {
  token = r.token; user = r.user; store.set('zevron_token', token);
  verifying = false; render(); loadData(); connectEvents();
}
function logout(message) {
  pushDetach();
  store.del('zevron_token'); token = null; user = null; verifying = false; closeEvents();
  render();
  if (message) msg('auth-msg', message, 'err');
}

// ---------- Kimlik doğrulama formları ----------
$('auth-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('auth-submit'); setBusy(btn, true); msg('auth-msg', '');
  try {
    const body = { email: $('email').value, password: $('password').value };
    if (mode === 'register') Object.assign(body, { username: $('username').value, discordId: $('discord').value, avatar: $('avatar').value });
    const r = await api(mode === 'register' ? '/auth/register' : '/auth/login', { method: 'POST', body: JSON.stringify(body) });
    if (r.requiresVerification) { openVerify(r.email, r.username, t('codeSent'), 'ok'); startCooldown(60); }
    else await finishLogin(r);
  } catch (err) {
    if (err.data && err.data.requiresVerification) {
      openVerify(err.data.email, err.data.username, t(err.data.codeSent ? 'codeSent' : 'verifyNeedCode'), err.data.codeSent ? 'ok' : '');
      if (err.data.codeSent) startCooldown(60);
    } else msg('auth-msg', err.message, 'err');
  } finally { setBusy(btn, false); }
};
$('verify-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('verify-submit'); setBusy(btn, true); msg('verify-msg', '');
  try {
    const r = await api('/auth/verify-email', { method: 'POST', body: JSON.stringify({ email: pendingEmail, username: $('verify-username').value.trim(), code: $('verify-code').value.trim() }) });
    await finishLogin(r);
  } catch (err) { msg('verify-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};
$('resend-code').onclick = async () => {
  const btn = $('resend-code'); btn.disabled = true; msg('verify-msg', '');
  try {
    await api('/auth/resend-code', { method: 'POST', body: JSON.stringify({ email: pendingEmail, username: $('verify-username').value.trim() }) });
    msg('verify-msg', t('codeResent'), 'ok'); startCooldown(60);
  } catch (err) {
    msg('verify-msg', err.message, 'err');
    if (err.data && err.data.retryAfter) startCooldown(err.data.retryAfter); else btn.disabled = false;
  }
};
$('verify-back').onclick = () => { verifying = false; render(); };
$('logout').onclick = () => logout();

// ---------- Şifre sıfırlama ----------
$('forgot-btn').onclick = () => {
  resetting = true; pendingEmail = $('email').value.trim();
  $('reset-email').value = pendingEmail; $('reset-code').value = ''; $('reset-password').value = '';
  msg('reset-msg', ''); render(); $('reset-email').focus();
};
$('reset-back').onclick = () => { resetting = false; render(); };
$('reset-resend').onclick = async () => {
  const emailEl = $('reset-email');
  if (!emailEl.checkValidity()) return emailEl.reportValidity();
  const btn = $('reset-resend'); btn.disabled = true; msg('reset-msg', '');
  try {
    await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: emailEl.value.trim() }) });
    msg('reset-msg', t('resetSent'), 'ok'); startResetCooldown(60);
  } catch (err) {
    msg('reset-msg', err.message, 'err');
    if (err.data && err.data.retryAfter) startResetCooldown(err.data.retryAfter); else btn.disabled = false;
  }
};
$('reset-form').onsubmit = async e => {
  e.preventDefault();
  const btn = $('reset-submit'); setBusy(btn, true); msg('reset-msg', '');
  const email = $('reset-email').value.trim();
  try {
    await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code: $('reset-code').value.trim(), password: $('reset-password').value }) });
    resetting = false; verifying = false; setMode('login'); render();
    $('email').value = email; $('password').value = ''; msg('auth-msg', t('resetDone'), 'ok'); $('password').focus();
  } catch (err) { msg('reset-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};

// ---------- Google girişi ----------
const plugin = name => (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins[name]) || null;
$('google').onclick = async () => {
  const btn = $('google'); setBusy(btn, true); msg('auth-msg', '');
  try {
    const h = await getHealth();
    if (!h.googleOAuth) { renderOauthNote(); return msg('auth-msg', t('googleOff'), 'err'); }
    if (IS_NATIVE) {
      // Google, gömülü WebView'de girişi engeller: sistem tarayıcısı (Custom Tab) açılır, dönüş derin bağlantıyla olur.
      const url = API_BASE + '/api/auth/google?app=1';
      const B = plugin('Browser');
      if (B) await B.open({ url }); else window.open(url, '_blank');
    } else location.href = '/api/auth/google';
  } catch (err) { msg('auth-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};
async function loginWithToken(tok) {
  token = tok; store.set('zevron_token', tok);
  try { user = await api('/me'); verifying = false; render(); loadData(); connectEvents(); }
  catch (err) { logout(); msg('auth-msg', t('oauthFail'), 'err'); }
}
function handleDeepLink(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== APP_SCHEME + ':') return;
    const B = plugin('Browser'); if (B && B.close) B.close().catch(() => {});
    const tok = u.searchParams.get('token');
    if (tok) loginWithToken(tok); else msg('auth-msg', t('oauthFail'), 'err');
  } catch {}
}
if (IS_NATIVE) {
  const A = plugin('App');
  if (A) {
    A.addListener('appUrlOpen', e => handleDeepLink(e.url));
    if (A.getLaunchUrl) A.getLaunchUrl().then(r => { if (r && r.url) handleDeepLink(r.url); }).catch(() => {});
  }
}

// ---------- Profil ----------
$('edit-profile').onclick = () => {
  const p = $('profile-panel'); p.hidden = !p.hidden;
  if (!p.hidden) { $('p-username').value = user.username; $('p-discord').value = user.discord_id || ''; $('p-avatar').value = user.avatar || ''; msg('profile-msg', ''); }
};
$('profile-form').onsubmit = async e => {
  e.preventDefault();
  const btn = e.submitter || $('profile-form').querySelector('button'); setBusy(btn, true);
  try {
    user = { ...user, ...(await api('/me', { method: 'PATCH', body: JSON.stringify({ username: $('p-username').value, discordId: $('p-discord').value, avatar: $('p-avatar').value }) })) };
    render(); msg('profile-msg', t('saved'), 'ok');
  } catch (err) { msg('profile-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};

// ---------- Randevu ve sohbet ----------
async function loadData() {
  if (!user) return;
  try {
    const [a, m] = await Promise.all([api('/appointments'), api('/messages')]);
    paintLobby(a); loadSlots();
    const msgBox = $('messages'), oldCount = msgBox.children.length;
    msgBox.innerHTML = m.map(x => `
      <div class="bubble ${x.sender === 'zevron' ? 'admin' : ''}">
        <b>${x.sender === 'zevron' ? t('zevronAi') : t('you')}</b>
        <p>${safe(x.body)}</p><small>${fmtDate(x.created_at)}</small>
      </div>`).join('');
    if (m.length > oldCount && oldCount > 0) { const last = msgBox.lastElementChild; last.classList.add('fresh'); last.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  } catch (err) { msg('chat-msg', err.message, 'err'); }
}
// Lobi: imza değişmediyse yeniden çizmez (sessiz yenileme, zıplama yok). Değişen durum rozeti nabız atar.
let lobbySig = '', lastStatus = new Map();
function paintLobby(a) {
  const sig = JSON.stringify(a.map(x => [x.id, x.status, x.admin_reply, x.start_at, x.duration_min])) + lang;
  if (sig === lobbySig) return; lobbySig = sig;
  const box = $('appointments');
  box.innerHTML = a.length ? a.map(x => {
    const dur = x.duration_min ? ` · ${x.duration_min / 60} ${lang === 'tr' ? 'saat' : 'h'}` : '';
    return `
      <article class="appointment" data-id="${x.id}">
        <b>${safe(x.game)}</b><span class="status ${safe(x.status)}${lastStatus.has(x.id) && lastStatus.get(x.id) !== x.status ? ' changed' : ''}">${t('st_' + x.status)}</span>
        <p>${safe(x.requested_text)}</p>
        <small>${x.start_at ? fmtDate(x.start_at) : t('timeUnset')}${dur}</small>
        ${x.admin_reply ? `<p><b>${t('zevronReply')}</b> ${safe(x.admin_reply)}</p>` : ''}
        ${x.status === 'pending' ? `<div class="row"><button type="button" class="ghost cancel" data-cancel="${x.id}">${t('cancelBtn')}</button></div>` : ''}
      </article>`;
  }).join('') : `<p class="muted">${t('noAppts')}</p>`;
  lastStatus = new Map(a.map(x => [x.id, x.status]));
}
$('appointments').addEventListener('click', async e => {
  const b = e.target.closest('[data-cancel]'); if (!b) return;
  if (!confirm(t('cancelAsk'))) return;
  const card = b.closest('.appointment'); b.disabled = true; b.textContent = t('cancelling');
  try {
    await api('/appointments/' + b.dataset.cancel, { method: 'DELETE' });
    card.classList.add('leaving'); // 250 ms fadeOut, sonra liste yenilenir
    setTimeout(() => { lobbySig = ''; loadData(); }, 250);
    toast(t('cancelled'));
  } catch (err) {
    b.disabled = false; b.textContent = t('cancelBtn'); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    msg('booking-msg', err.message, 'err'); lobbySig = ''; loadData();
  }
});
let reloadTimer = null;
const reloadSoon = () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(loadData, 150); };

// ---------- Dolu ve boş saatler ----------
let busySlots = [];
const localInput = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const slotHours = () => { const el = $('duration'); return el ? (Number(el.value) || 2) : 2; };
function paintSlots() {
  const box = $('slots'); if (!box) return;
  const now = Date.now(), span = slotHours() * 3_600_000;
  const busy = busySlots.filter(b => new Date(b.end_at).getTime() > now).sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  box.hidden = false;
  const timeOnly = iso => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  $('busy-slots').innerHTML = busy.length
    ? busy.slice(0, 8).map(b => `<span class="slot busy">${safe(fmtDate(b.start_at))} – ${safe(timeOnly(b.end_at))}</span>`).join('')
    : `<span class="muted">${t('noBusy')}</span>`;
  const free = [], day0 = new Date(); day0.setHours(0, 0, 0, 0);
  for (let d = 0; d < 7 && free.length < 6; d++) {
    let perDay = 0;
    for (let h = 10; h <= 21 && free.length < 6 && perDay < 2; h++) {
      const s = new Date(day0); s.setDate(day0.getDate() + d); s.setHours(h, 0, 0, 0);
      const st = s.getTime(), en = st + span;
      if (st < now + 30 * 60_000) continue;
      if (busy.some(b => new Date(b.start_at).getTime() < en && new Date(b.end_at).getTime() > st)) continue;
      free.push(s); perDay++;
    }
  }
  $('free-slots').innerHTML = free.length
    ? free.map(s => `<button type="button" class="slot free" data-slot="${localInput(s)}">${safe(fmtDate(s.toISOString()))}</button>`).join('')
    : `<span class="muted">${t('noFree')}</span>`;
}
async function loadSlots() {
  try { busySlots = (await api('/appointments/slots')).busy || []; paintSlots(); } catch { /* liste yüklenmezse form yine çalışır */ }
}
$('free-slots').addEventListener('click', e => {
  const b = e.target.closest('[data-slot]'); if (!b) return;
  $('start-at').value = b.dataset.slot;
  msg('booking-msg', '', '');
});
if ($('duration')) $('duration').addEventListener('change', paintSlots);

$('booking-form').onsubmit = async e => {
  e.preventDefault();
  if (!selectedGame) return msg('booking-msg', t('pickGame'), 'err');
  const when = new Date($('start-at').value);
  if (isNaN(when.getTime())) return msg('booking-msg', t('badTime'), 'err');
  const btn = $('book-submit'); setBusy(btn, true); msg('booking-msg', '');
  try {
    const r = await api('/appointments/book', { method: 'POST', body: JSON.stringify({ game_slug: selectedGame.slug, player_id: $('player-id').value, duration_hours: Number($('duration').value), start_at: when.toISOString(), note: $('note').value }) });
    msg('booking-msg', t('inviteSent') + (r.conflict ? t('conflictWarn') : ''), 'ok');
    $('booking-form').reset(); $('duration').value = '2'; loadData();
  } catch (err) { msg('booking-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};
$('chat-form').onsubmit = async e => {
  e.preventDefault();
  const box = $('chat-text'), btn = $('chat-submit'); setBusy(btn, true); msg('chat-msg', '');
  try {
    const r = await api('/chat', { method: 'POST', body: JSON.stringify({ message: box.value, tz_offset: new Date().getTimezoneOffset() }) });
    msg('chat-msg', r.reply, 'ok'); box.value = ''; loadData();
  } catch (err) { msg('chat-msg', err.message, 'err'); }
  finally { setBusy(btn, false); }
};

// ---------- Canlı bildirim (SSE) ----------
function closeEvents() { if (es) { es.close(); es = null; } clearTimeout(esTimer); }
function scheduleReconnect() {
  clearTimeout(esTimer);
  if (!user) return;
  esTimer = setTimeout(connectEvents, Math.min(30000, 1000 * 2 ** Math.min(esFails++, 5)));
}
async function connectEvents() {
  closeEvents();
  if (!token || !user) return;
  try {
    const { eventToken } = await api('/events-token', { method: 'POST' });
    es = new EventSource(API_BASE + '/api/events?token=' + encodeURIComponent(eventToken));
    es.addEventListener('ready', () => { esFails = 0; });
    ['appointment_update', 'appointment_removed', 'appointments_cleared'].forEach(n => es.addEventListener(n, reloadSoon));
    es.addEventListener('message', ev => {
      reloadSoon();
      try { const d = JSON.parse(ev.data); if (d.sender === 'zevron' && d.body) toast(t('toastReply', { t: d.body })); } catch {}
    });
    es.onerror = () => { closeEvents(); scheduleReconnect(); }; // event token 2 dk ömürlü: her yeniden bağlanmada yenisi alınır
  } catch (err) {
    // Şifre sıfırlandıysa / oturum düştüyse yeniden bağlanmayı deneme, kullanıcıyı çıkışa al
    if (err && err.status === 401) logout(t('sessionEnd')); else scheduleReconnect();
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && user) { loadData(); if (!es) connectEvents(); } });

// ---------- Telefon bildirimleri (Web Push: randevu onay/ret/hatırlatma) ----------
let pushSub = null, pushInit = false;
function pushSupported() {
  return !IS_NATIVE && location.protocol.startsWith('http') && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}
function updatePushBtn() {
  const btn = $('push-btn'); if (!btn || btn.hidden) return;
  btn.textContent = t(pushSub ? 'pushOff' : 'pushOn');
}
async function initPushButton() {
  const btn = $('push-btn'); if (!btn) return;
  if (!pushSupported()) { btn.hidden = true; return; }
  try {
    if (!pushInit) {
      const r = await fetch(API_BASE + '/api/push/public-key'); const { key } = await r.json();
      if (!key) { btn.hidden = true; return; } // Sunucuda VAPID anahtarı yoksa düğme görünmez
      pushInit = true; btn.onclick = togglePush;
    }
    const reg = await navigator.serviceWorker.ready;
    pushSub = await reg.pushManager.getSubscription();
    btn.hidden = false;
  } catch { btn.hidden = true; return; }
  // Abonelik varsa giriş yapan kullanıcıya bağla (tarayıcıda hesap değişmiş olabilir)
  if (pushSub) api('/push/subscription', { method: 'POST', body: JSON.stringify({ subscription: pushSub }) }).catch(() => {});
  updatePushBtn();
}
async function togglePush() {
  const btn = $('push-btn'); btn.disabled = true;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (pushSub) {
      const endpoint = pushSub.endpoint;
      try { await pushSub.unsubscribe(); } catch {}
      pushSub = null;
      await api('/push/subscription', { method: 'DELETE', body: JSON.stringify({ endpoint }) }).catch(() => {});
      toast(t('pushOffDone'));
    } else {
      if ((await Notification.requestPermission()) !== 'granted') { toast(t('pushDenied')); return; }
      const r = await fetch(API_BASE + '/api/push/public-key'); const { key } = await r.json();
      if (!key) { toast(t('pushUnsupported')); return; }
      const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
      await api('/push/subscription', { method: 'POST', body: JSON.stringify({ subscription: sub }) });
      pushSub = sub; toast(t('pushOnDone'));
    }
  } catch (e) { toast(e.message || t('pushUnsupported')); }
  finally { btn.disabled = false; updatePushBtn(); }
}
function pushDetach() {
  // Çıkışta bu tarayıcının aboneliğini kullanıcıdan ayır (bildirim başka hesaba gitmesin)
  if (!pushSub) return;
  const endpoint = pushSub.endpoint;
  pushSub = null;
  if (token) fetch(API_BASE + '/api/push/subscription', { method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ endpoint }) }).catch(() => {});
  updatePushBtn();
}

// ---------- Başlangıç ----------
(async function boot() {
  setMode('register');
  applyI18n();
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const q = new URLSearchParams(location.search);
  if (hash.has('oauth_token')) { const tok = hash.get('oauth_token'); history.replaceState(null, '', location.pathname); await loginWithToken(tok); }
  else if (q.get('oauth') === 'failed') { history.replaceState(null, '', location.pathname); msg('auth-msg', t('oauthFail'), 'err'); }
  else if (token) {
    try { user = await api('/me'); render(); loadData(); connectEvents(); }
    catch (err) { if (err.status === 401) logout(); else { render(); msg('auth-msg', err.message, 'err'); } }
  }
  render();
  getHealth().then(() => { renderOauthNote(); renderStorageNote(); }).catch(() => {});
  if (!IS_NATIVE && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
