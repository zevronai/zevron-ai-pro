'use strict';
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const OpenAI = require('openai');
const webpush = require('web-push');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const mailer = require('./lib/mailer');
const catalog = require('./lib/catalog');
const telegram = require('./lib/telegram');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = (process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_KEY = process.env.ADMIN_KEY;
const APP_SCHEME = 'zevronrandevu'; // kullanıcı APK'sının özel URL şeması (Google girişi dönüşü)
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET en az 32 karakterlik rastgele bir değer olmalı.');
  process.exit(1);
}
if (!ADMIN_KEY || ADMIN_KEY.length < 24) {
  console.error('ADMIN_KEY en az 24 karakterlik gizli bir değer olmalı.');
  process.exit(1);
}

// ---------- Çok dilli (TR/EN) API mesajları ----------
const MSG = {
  badUsername: ['Kullanıcı adı 3-32 karakter olmalı (harf, rakam, _ veya -).', 'Username must be 3-32 characters (letters, digits, _ or -).'],
  badEmail: ['Geçerli bir e-posta adresi gir.', 'Enter a valid email address.'],
  pwLen: ['Şifre en az 10, en fazla 128 karakter olmalı.', 'Password must be 10-128 characters.'],
  pwWeak: ['Şifre çok zayıf. En az 3 farklı tür kullan (küçük harf, büyük harf, rakam, özel karakter).', 'Password is too weak. Use at least 3 character types (lowercase, uppercase, digit, symbol).'],
  emailTaken: ['Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.', 'An account with this email already exists. Try signing in.'],
  usernameTaken: ['Bu kullanıcı adı alınmış. Başka bir ad seç.', 'This username is taken. Pick another one.'],
  pendingVerify: ['Bu e-posta için doğrulama bekleyen bir kayıt var. "Giriş Yap" ile devam edip kodu gir.', 'This email has a registration waiting for verification. Use "Sign in" to continue and enter the code.'],
  mailOff: ['E-posta doğrulama servisi henüz yapılandırılmadı; şu an kayıt yapılamıyor.', 'Email verification is not configured yet; registration is unavailable right now.'],
  mailLimit: ['Günlük e-posta gönderim limitine ulaşıldı. Lütfen daha sonra tekrar dene.', 'The daily email sending limit has been reached. Please try again later.'],
  mailConfig: ['E-posta servisi yapılandırma hatası var. Yönetici ayarları kontrol etmeli.', 'The email service is misconfigured. The administrator must check the settings.'],
  mailNetwork: ['E-posta sunucusuna ulaşılamadı. Birkaç dakika sonra tekrar dene.', 'Could not reach the email server. Try again in a few minutes.'],
  mailFail: ['Doğrulama e-postası gönderilemedi. Lütfen tekrar dene.', 'The verification email could not be sent. Please try again.'],
  codeFormat: ['Kod 6 haneli olmalı.', 'The code must be 6 digits.'],
  codeInvalid: ['Kod geçersiz veya bilgiler eşleşmiyor.', 'Invalid code or the details do not match.'],
  codeExpired: ['Kodun süresi dolmuş. Lütfen yeni kod iste.', 'The code has expired. Please request a new one.'],
  codeWrong: ['Kod hatalı.', 'Wrong code.'],
  codeTooMany: ['Çok fazla yanlış deneme. Kod iptal edildi, lütfen yeni kod iste.', 'Too many wrong attempts. The code was cancelled; please request a new one.'],
  noPending: ['Bu bilgilerle doğrulama bekleyen hesap yok.', 'No account is waiting for verification with these details.'],
  wait60: ['Yeni kod için 60 saniye bekle.', 'Wait 60 seconds before requesting a new code.'],
  resetSent: ['Eğer bu e-posta kayıtlıysa şifre sıfırlama kodu gönderildi. Gelen kutunu ve spam klasörünü kontrol et.', 'If this email is registered, a password reset code was sent. Check your inbox and spam folder.'],
  resetDone: ['Şifren güncellendi. Yeni şifrenle giriş yapabilirsin.', 'Your password was updated. You can sign in with your new password.'],
  loginBad: ['E-posta veya şifre hatalı.', 'Wrong email or password.'],
  notVerified: ['E-posta doğrulanmadı. Lütfen e-postana gelen kodu gir.', 'Email not verified. Please enter the code sent to your email.'],
  sessionBad: ['Oturum geçersiz veya süresi dolmuş.', 'Session is invalid or expired.'],
  adminBad: ['Yönetici anahtarı geçersiz.', 'Invalid admin key.'],
  googleOff: ['Google OAuth anahtarı henüz tanımlanmadı, lütfen formdan giriş yapın.', 'Google OAuth is not configured yet; please use the form.'],
  googleNoEmail: ['Google hesabında e-posta paylaşımı yok.', 'The Google account does not share an email address.'],
  appleGone: ['Apple ile giriş desteklenmiyor.', 'Sign in with Apple is not supported.'],
  gameBad: ['Geçersiz oyun seçimi.', 'Invalid game selection.'],
  needId: ['Bu oyun için oyuncu ID / kullanıcı adı zorunlu.', 'A player ID / username is required for this game.'],
  needPlayer: ['Oyuncu adı zorunlu.', 'Player name is required.'],
  badDate: ['Geçersiz tarih/saat.', 'Invalid date/time.'],
  needDate: ['Tarih ve saat zorunlu.', 'Date and time are required.'],
  pastDate: ['Geçmiş bir zaman seçemezsin.', 'You cannot pick a time in the past.'],
  tooManyPending: ['En fazla 10 bekleyen davetin olabilir. Zevron yanıtladıktan sonra yenisini gönder.', 'You can have at most 10 pending invites. Send a new one after Zevron replies.'],
  msgShort: ['Mesaj çok kısa.', 'Message is too short.'],
  replyEmpty: ['Yanıt boş olamaz.', 'Reply cannot be empty.'],
  apptNotFound: ['Randevu bulunamadı.', 'Appointment not found.'],
  pushBad: ['Geçersiz push aboneliği.', 'Invalid push subscription.'],
  usernameInUse: ['Bu kullanıcı adı kullanımda.', 'This username is already in use.'],
  badAvatar: ['Avatar URL http:// veya https:// ile başlamalı.', 'Avatar URL must start with http:// or https://.'],
  rateLimit: ['Çok fazla istek. Lütfen biraz bekleyip tekrar dene.', 'Too many requests. Please wait a bit and try again.'],
  notFound: ['Bulunamadı.', 'Not found.'],
  badJson: ['Geçersiz istek gövdesi.', 'Invalid request body.'],
  serverError: ['Sunucu hatası. Lütfen tekrar dene.', 'Server error. Please try again.'],
  gameNotFound: ['Oyun kataloğunda bulunamadı. Aramadan bir oyun seç.', 'Game not found in the catalog. Pick one from the search.'],
  badDuration: ['Süre 1, 2 veya 3 saat olmalı.', 'Duration must be 1, 2 or 3 hours.'],
  notCancellable: ['Yalnızca bekleyen randevular iptal edilebilir.', 'Only pending appointments can be cancelled.'],
  apptClosed: ['Bu randevu iptal edilmiş veya süresi geçmiş; yanıtlanamaz.', 'This appointment is cancelled or expired; it cannot be answered.'],
  needConfirm: ['İşlemi onaylamak için confirm:true gönder.', 'Send confirm:true to confirm this action.'],
  gameInvalid: ['Oyun bilgisi geçersiz (ad zorunlu).', 'Invalid game data (name is required).'],
  gameDup: ['Bu slug ile bir oyun zaten var.', 'A game with this slug already exists.'],
  importEmpty: ['İçe aktarılacak geçerli oyun bulunamadı. JSON dizisi, {games:[...]} veya {csv:"..."} gönder.', 'No valid games to import. Send a JSON array, {games:[...]} or {csv:"..."}.'],
  noSeed: ['Seed dosyası (data/games.seed.json) bulunamadı.', 'Seed file (data/games.seed.json) not found.'],
  bookWelcome: ['Davetin alındı. Zevron yanıt verdiğinde burada göreceksin.', 'Your invite was received. You will see Zevron\'s reply here.'],
  chatAskGame: ['Mesajını aldım. Bir oyun adı ve mümkünse gün/saat aralığı yazarsan randevu isteğini oluşturabilirim.', 'Got your message. Tell me a game name and, if possible, a day/time and I will create the appointment request.'],
  chatConflict: ['İstek kaydedildi. Bu zaman aralığında başka bir randevu bulunduğu için yönetici çakışmayı inceleyecek.', 'Request saved. Another appointment overlaps this time, so the admin will review the conflict.'],
  chatPending: ['Randevu isteğin beklemeye alındı. Zevron yanıt verdiğinde burada canlı göreceksin.', 'Your appointment request is pending. You will see Zevron\'s reply here live.'],
  proOnly: ['Bu özellik Zevron AI Pro içindir. Pro için yöneticiden hesabını açtırabilirsin.', 'This feature is for Zevron AI Pro. Ask the admin to enable Pro for your account.'],
  favLimit: ['En fazla 50 favori oyun ekleyebilirsin.', 'You can add at most 50 favorite games.'],
  userNotFound: ['Kullanıcı bulunamadı.', 'User not found.'],
  telegramOff: ['Sunucuda TELEGRAM_BOT_TOKEN tanımlı değil.', 'TELEGRAM_BOT_TOKEN is not set on the server.'],
  telegramApi: ['Telegram sunucusuna ulaşılamadı. Sonra tekrar dene.', 'Could not reach the Telegram server. Try again later.'],
  telegramLinked: ['Telegram zaten bağlı. Önce bağlantıyı kaldır.', 'Telegram is already linked. Unlink it first.'],
  telegramEnv: ['Telegram sohbeti TELEGRAM_CHAT_ID ortam değişkeniyle sabitlendi.', 'The Telegram chat is fixed by the TELEGRAM_CHAT_ID environment variable.'],
  restoreBad: ['Yedek dosyası geçersiz veya bozuk.', 'Backup file is invalid or corrupted.'],
  proAlready: ['Hesabın zaten Pro.', 'Your account is already Pro.'],
  proReqPending: ['Zaten bekleyen bir Pro talebin var.', 'You already have a pending Pro request.'],
  proReqNotFound: ['Pro talebi bulunamadı.', 'Pro request not found.'],
  proReqClosed: ['Bu talep zaten yanıtlanmış.', 'This request is already answered.']
};
const langOf = req => (String(req.get('x-lang') || '').toLowerCase().startsWith('en') ? 1 : 0);
const msgOf = (req, key) => (MSG[key] || MSG.serverError)[langOf(req)];
function fail(req, res, status, key, extra = {}) { return res.status(status).json({ error: msgOf(req, key), code: key, ...extra }); }

// ---------- Veritabanı (boş başlar; örnek veri yok) ----------
const dbPath = path.resolve(process.env.DATABASE_PATH || './data/zevron.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL UNIQUE, password_hash TEXT, discord_id TEXT DEFAULT '',
 avatar TEXT DEFAULT '', provider TEXT DEFAULT 'local', provider_id TEXT,
 email_verified INTEGER NOT NULL DEFAULT 0,
 token_version INTEGER NOT NULL DEFAULT 0,
 is_pro INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS appointments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 game TEXT NOT NULL, requested_text TEXT NOT NULL, start_at TEXT, end_at TEXT,
 status TEXT NOT NULL DEFAULT 'pending', admin_reply TEXT DEFAULT '',
 reminder_sent INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 appointment_id INTEGER REFERENCES appointments(id), sender TEXT NOT NULL,
 body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS favorites (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 game_slug TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (user_id, game_slug)
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, subscription_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS user_push_subscriptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 endpoint TEXT NOT NULL UNIQUE, subscription_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS email_codes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 email TEXT NOT NULL, username TEXT NOT NULL, code_hash TEXT NOT NULL,
 expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_at);
CREATE INDEX IF NOT EXISTS idx_appt_user ON appointments(user_id, status);
CREATE INDEX IF NOT EXISTS idx_msg_user ON messages(user_id, id);
CREATE INDEX IF NOT EXISTS idx_code_user ON email_codes(user_id, used);
CREATE INDEX IF NOT EXISTS idx_code_email ON email_codes(email, used);
CREATE TABLE IF NOT EXISTS password_resets (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_reset_user ON password_resets(user_id, used);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users(lower(username));
CREATE TABLE IF NOT EXISTS settings (
 key TEXT PRIMARY KEY, value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pro_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pro_req_user ON pro_requests(user_id, status);
`);
try { db.prepare('ALTER TABLE appointments ADD COLUMN game_slug TEXT').run(); } catch {}
try { db.prepare('ALTER TABLE appointments ADD COLUMN duration_min INTEGER NOT NULL DEFAULT 120').run(); } catch {}
try { db.prepare('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0').run(); } catch {}
try { db.prepare('ALTER TABLE users ADD COLUMN is_pro INTEGER NOT NULL DEFAULT 0').run(); } catch {}
try { db.prepare('ALTER TABLE appointments ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0').run(); } catch {}
db.pragma('busy_timeout = 5000');
catalog.initCatalog(db);
const catalogLoad = catalog.autoLoad(db); // tablo boşsa seed + data/games.extra* yüklenir (sistem verisi)
if (catalogLoad) console.log('[katalog] yüklendi:', JSON.stringify(catalogLoad));

// ---------- Ayarlar (anahtar-değer: Telegram sohbeti, son yedek zamanı) ----------
const getSetting = key => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key); return r ? r.value : null; };
const setSetting = (key, value) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
const telegramChatId = () => (process.env.TELEGRAM_CHAT_ID || '').trim() || getSetting('telegram_chat_id') || '';

// Zaman damgalarını her zaman ISO (UTC, "Z") olarak döndür
const TS = c => `strftime('%Y-%m-%dT%H:%M:%SZ', ${c})`;
const APPT_SELECT = `a.id, a.user_id, a.game, a.game_slug, a.duration_min, a.requested_text, a.start_at, a.end_at, a.status, a.admin_reply,
  ${TS('a.created_at')} AS created_at, ${TS('a.updated_at')} AS updated_at`;
const apptById = id => db.prepare(`SELECT ${APPT_SELECT}, u.username FROM appointments a JOIN users u ON u.id=a.user_id WHERE a.id=?`).get(id);
const nowIso = () => new Date().toISOString();

const openai = process.env.AI_API_KEY
  ? new OpenAI({ apiKey: process.env.AI_API_KEY, baseURL: process.env.AI_BASE_URL || undefined })
  : null;
const pushEnabled = !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
if (pushEnabled) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
}
const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const persistentStorage = process.env.DATA_PERSISTENT === 'true';

// ---------- Ara katmanlar ----------
app.set('trust proxy', 1); // Render/proxy arkasında doğru IP (rate limit için şart)
app.use(helmet({ contentSecurityPolicy: false }));
const APP_ORIGINS = ['https://localhost', 'http://localhost', 'capacitor://localhost']; // Capacitor WebView kökenleri
const corsList = process.env.CORS_ORIGIN && process.env.CORS_ORIGIN !== '*'
  ? [...process.env.CORS_ORIGIN.split(',').map(s => s.trim()).filter(Boolean), BASE_URL, ...APP_ORIGINS]
  : null;
app.use(cors({ origin: corsList ? (o, cb) => cb(null, !o || corsList.includes(o)) : true, allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Key', 'X-Lang'] }));
const jsonSmall = express.json({ limit: '64kb' });
app.use((req, res, next) => (req.path === '/api/admin/games/import' || req.path === '/api/admin/restore' ? next() : jsonSmall(req, res, next)));
app.use(passport.initialize());

const limitHandler = (req, res) => fail(req, res, 429, 'rateLimit');
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false, handler: limitHandler }));
// Yalnızca başarısız denemeler sayılır: doğrulama + giriş gibi normal akış 429'a takılmasın
const authLimiter = rateLimit({ windowMs: 60_000, limit: 5, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, handler: limitHandler });
// Yönetici anahtarı kaba kuvvetine karşı: yalnızca BAŞARISIZ istekler sayılır
const adminFailLimiter = rateLimit({ windowMs: 60_000, limit: 10, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, handler: limitHandler });

// Statik uygulamalar: / = Zevron AI (klasik), /pro = Zevron AI Pro, /admin = Zevron Admin (yalnızca Zevron)
app.use(express.static(path.join(__dirname, 'user', 'free')));
app.use('/pro', express.static(path.join(__dirname, 'user', 'pro')));
app.use('/admin', express.static(path.join(__dirname, 'admin'))); // kısa adres: /admin -> /admin/ (sitede link yok; yalnızca elle yazılır)

// ---------- Canlı bildirim (SSE) ----------
const clients = new Set();
function emit(event, data) {
  const packet = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const target = data && (data.user_id || data.userId);
  for (const client of clients) {
    if (target && Number(target) !== Number(client.userId)) continue;
    try { client.res.write(packet); } catch { clients.delete(client); }
  }
}

// ---------- Yardımcılar ----------
const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const publicUser = u => ({ id: u.id, username: u.username, email: u.email, discord_id: u.discord_id || '', avatar: u.avatar || '', pro: !!u.is_pro });
// tv: kullanıcının token_version değeri; şifre sıfırlanınca artar ve eski token'lar geçersiz olur
const tokenFor = user => jwt.sign({ id: user.id, role: 'user', tv: Number(user.token_version) || 0 }, JWT_SECRET, { expiresIn: '30d' });
const makeUserToken = user => ({ token: tokenFor(user), user: publicUser(user) });
const hashCode = code => crypto.createHash('sha256').update(String(code) + JWT_SECRET).digest('hex');
const sha = s => crypto.createHash('sha256').update(String(s)).digest();
const isHttpUrl = s => /^https?:\/\/[^\s]+$/i.test(s);
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(8).toString('hex'), 12); // kullanıcı yoksa da bcrypt süresi harcansın

function auth(req, res, next) {
  try {
    const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const decoded = jwt.verify(raw, JWT_SECRET);
    if (decoded.role !== 'user') throw new Error('role');
    req.user = db.prepare('SELECT id, username, email, discord_id, avatar, email_verified, token_version, is_pro FROM users WHERE id=?').get(decoded.id);
    if (!req.user || req.user.email_verified !== 1) throw new Error('user');
    if ((Number(decoded.tv) || 0) !== (Number(req.user.token_version) || 0)) throw new Error('token'); // şifre sıfırlanmış
    next();
  } catch { fail(req, res, 401, 'sessionBad'); }
}
function admin(req, res, next) {
  const supplied = req.headers['x-admin-key'];
  if (typeof supplied !== 'string' || !crypto.timingSafeEqual(sha(supplied), sha(ADMIN_KEY))) return fail(req, res, 401, 'adminBad');
  next();
}

function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 128) return 'pwLen';
  // En az 3 farklı karakter türü: küçük, büyük, rakam, özel
  const types = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(re => re.test(pw)).length;
  return types < 3 ? 'pwWeak' : null;
}

// ---------- E-posta doğrulama kodu ----------
const mailErrKey = e => ({ limit: 'mailLimit', config: 'mailConfig', network: 'mailNetwork' }[e && e.kind] || 'mailFail');
async function issueCode(userId, email, username, lang) {
  db.prepare('UPDATE email_codes SET used=1 WHERE user_id=? AND used=0').run(userId);
  const code = crypto.randomInt(100000, 1000000).toString();
  const expires = new Date(Date.now() + 10 * 60_000).toISOString();
  const info = db.prepare('INSERT INTO email_codes(user_id,email,username,code_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)')
    .run(userId, email, username, hashCode(code), expires, nowIso());
  try {
    await mailer.sendCode(email, code, lang);
  } catch (e) {
    db.prepare('UPDATE email_codes SET used=1 WHERE id=?').run(info.lastInsertRowid);
    throw e;
  }
}
const recentCode = userId => {
  const row = db.prepare('SELECT created_at FROM email_codes WHERE user_id=? ORDER BY id DESC LIMIT 1').get(userId);
  if (!row) return 0;
  const wait = 60 - Math.floor((Date.now() - new Date(row.created_at).getTime()) / 1000);
  return wait > 0 ? wait : 0;
};
// Şifre sıfırlama kodu: doğrulama koduyla aynı kurallar (10 dk, tek kullanım, 5 deneme, 60 sn bekleme)
async function issueResetCode(user, lang) {
  db.prepare('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0').run(user.id);
  const code = crypto.randomInt(100000, 1000000).toString();
  const expires = new Date(Date.now() + 10 * 60_000).toISOString();
  const info = db.prepare('INSERT INTO password_resets(user_id,code_hash,expires_at,created_at) VALUES(?,?,?,?)')
    .run(user.id, hashCode(code), expires, nowIso());
  try {
    await mailer.sendCode(user.email, code, lang, 'reset');
  } catch (e) {
    db.prepare('UPDATE password_resets SET used=1 WHERE id=?').run(info.lastInsertRowid);
    throw e;
  }
}
const recentReset = userId => {
  const row = db.prepare('SELECT created_at FROM password_resets WHERE user_id=? ORDER BY id DESC LIMIT 1').get(userId);
  if (!row) return 0;
  const wait = 60 - Math.floor((Date.now() - new Date(row.created_at).getTime()) / 1000);
  return wait > 0 ? wait : 0;
};

// ---------- Kimlik doğrulama ----------
app.get('/api/health', (req, res) => res.json({
  ok: true, sqlite: true, ai: !!openai, googleOAuth: googleEnabled, push: pushEnabled, telegram: telegram.enabled,
  smtp: mailer.enabled, mailProvider: mailer.provider, persistentStorage,
  games: db.prepare('SELECT COUNT(*) c FROM games').get().c
}));

app.post('/api/auth/register', authLimiter, async (req, res) => {
  if (!mailer.enabled) return fail(req, res, 503, 'mailOff');
  const username = clean(req.body.username, 32), email = clean(req.body.email, 254).toLowerCase(), password = String(req.body.password || '');
  const discord = clean(req.body.discordId, 80), avatar = clean(req.body.avatar, 500);
  if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) return fail(req, res, 400, 'badUsername');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(req, res, 400, 'badEmail');
  const pwErr = validatePassword(password);
  if (pwErr) return fail(req, res, 400, pwErr);
  if (avatar && !isHttpUrl(avatar)) return fail(req, res, 400, 'badAvatar');
  // 30 dakikadan eski doğrulanmamış kayıtlar yeni kayda yer açar
  const staleIso = new Date(Date.now() - 30 * 60_000).toISOString().slice(0, 19).replace('T', ' ');
  db.prepare("DELETE FROM users WHERE email_verified=0 AND provider='local' AND created_at < ? AND (email=? OR lower(username)=lower(?))").run(staleIso, email, username);
  let userId;
  try {
    const hash = await bcrypt.hash(password, 12);
    userId = db.prepare('INSERT INTO users(username,email,password_hash,discord_id,avatar,email_verified) VALUES(?,?,?,?,?,0)')
      .run(username, email, hash, discord, avatar).lastInsertRowid;
  } catch (e) {
    if (!String(e.code || '').startsWith('SQLITE_CONSTRAINT')) throw e;
    const byEmail = db.prepare('SELECT email_verified, provider FROM users WHERE email=?').get(email);
    if (byEmail) return fail(req, res, 409, byEmail.email_verified === 0 && byEmail.provider === 'local' ? 'pendingVerify' : 'emailTaken');
    return fail(req, res, 409, 'usernameTaken');
  }
  try {
    await issueCode(userId, email, username, langOf(req) ? 'en' : 'tr');
  } catch (e) {
    db.prepare('DELETE FROM users WHERE id=?').run(userId); // kod gidemediyse hesap yarım kalmasın
    return fail(req, res, e.kind === 'limit' || e.kind === 'network' ? 503 : 502, mailErrKey(e));
  }
  res.status(201).json({ requiresVerification: true, email, username });
});

app.post('/api/auth/verify-email', authLimiter, (req, res) => {
  const email = clean(req.body.email, 254).toLowerCase(), code = clean(req.body.code, 6), username = clean(req.body.username, 32);
  if (!/^\d{6}$/.test(code)) return fail(req, res, 400, 'codeFormat');
  const user = db.prepare('SELECT * FROM users WHERE email=? AND username=? AND email_verified=0').get(email, username);
  if (!user) return fail(req, res, 400, 'codeInvalid');
  const row = db.prepare('SELECT * FROM email_codes WHERE user_id=? AND email=? AND username=? AND used=0 ORDER BY id DESC LIMIT 1').get(user.id, email, username);
  if (!row) return fail(req, res, 400, 'codeInvalid');
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('UPDATE email_codes SET used=1 WHERE id=?').run(row.id);
    return fail(req, res, 400, 'codeExpired');
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(row.code_hash));
  if (!ok) {
    const attempts = row.attempts + 1;
    db.prepare('UPDATE email_codes SET attempts=?, used=? WHERE id=?').run(attempts, attempts >= 5 ? 1 : 0, row.id);
    return attempts >= 5 ? fail(req, res, 429, 'codeTooMany') : fail(req, res, 400, 'codeWrong');
  }
  db.prepare('UPDATE email_codes SET used=1 WHERE user_id=? AND used=0').run(user.id);
  db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(user.id);
  res.json(makeUserToken(db.prepare('SELECT * FROM users WHERE id=?').get(user.id)));
});

app.post('/api/auth/resend-code', authLimiter, async (req, res) => {
  if (!mailer.enabled) return fail(req, res, 503, 'mailOff');
  const email = clean(req.body.email, 254).toLowerCase(), username = clean(req.body.username, 32);
  const user = db.prepare('SELECT * FROM users WHERE email=? AND username=? AND email_verified=0').get(email, username);
  if (!user) return fail(req, res, 400, 'noPending');
  const wait = recentCode(user.id);
  if (wait) return fail(req, res, 429, 'wait60', { retryAfter: wait });
  try { await issueCode(user.id, email, username, langOf(req) ? 'en' : 'tr'); }
  catch (e) { return fail(req, res, e.kind === 'limit' || e.kind === 'network' ? 503 : 502, mailErrKey(e)); }
  res.json({ sent: true });
});

app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
  if (!mailer.enabled) return fail(req, res, 503, 'mailOff');
  const email = clean(req.body.email, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(req, res, 400, 'badEmail');
  const user = db.prepare("SELECT * FROM users WHERE email=? AND provider='local' AND email_verified=1").get(email);
  if (!user) return res.json({ sent: true }); // hesabın var olup olmadığını belli etme
  const wait = recentReset(user.id);
  if (wait) return fail(req, res, 429, 'wait60', { retryAfter: wait });
  try { await issueResetCode(user, langOf(req) ? 'en' : 'tr'); }
  catch (e) { return fail(req, res, e.kind === 'limit' || e.kind === 'network' ? 503 : 502, mailErrKey(e)); }
  res.json({ sent: true });
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  const email = clean(req.body.email, 254).toLowerCase(), code = clean(req.body.code, 6), password = String(req.body.password || '');
  if (!/^\d{6}$/.test(code)) return fail(req, res, 400, 'codeFormat');
  const user = db.prepare("SELECT * FROM users WHERE email=? AND provider='local' AND email_verified=1").get(email);
  if (!user) return fail(req, res, 400, 'codeInvalid');
  const row = db.prepare('SELECT * FROM password_resets WHERE user_id=? AND used=0 ORDER BY id DESC LIMIT 1').get(user.id);
  if (!row) return fail(req, res, 400, 'codeInvalid');
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('UPDATE password_resets SET used=1 WHERE id=?').run(row.id);
    return fail(req, res, 400, 'codeExpired');
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(row.code_hash));
  if (!ok) {
    const attempts = row.attempts + 1;
    db.prepare('UPDATE password_resets SET attempts=?, used=? WHERE id=?').run(attempts, attempts >= 5 ? 1 : 0, row.id);
    return attempts >= 5 ? fail(req, res, 429, 'codeTooMany') : fail(req, res, 400, 'codeWrong');
  }
  const pwErr = validatePassword(password);
  if (pwErr) return fail(req, res, 400, pwErr);
  const hash = await bcrypt.hash(password, 12);
  db.transaction(() => {
    // token_version artır: eski giriş token'ları ve açık canlı bağlantılar geçersiz olur
    db.prepare('UPDATE users SET password_hash=?, token_version=token_version+1 WHERE id=?').run(hash, user.id);
    db.prepare('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0').run(user.id);
    db.prepare('UPDATE email_codes SET used=1 WHERE user_id=? AND used=0').run(user.id);
  })();
  for (const client of [...clients]) {
    if (Number(client.userId) !== Number(user.id)) continue;
    clients.delete(client);
    try { client.res.end(); } catch {}
  }
  res.json({ reset: true });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const email = clean(req.body.email, 254).toLowerCase(), password = String(req.body.password || '');
  const row = db.prepare("SELECT * FROM users WHERE email=? AND provider='local'").get(email);
  const ok = await bcrypt.compare(password, row && row.password_hash ? row.password_hash : DUMMY_HASH);
  if (!row || !row.password_hash || !ok) return fail(req, res, 401, 'loginBad');
  if (row.email_verified !== 1) {
    // Doğrulanmamış hesap: son 60 sn içinde kod gitmediyse yeni kod yolla (hata olursa sessizce geç)
    let codeSent = false;
    if (mailer.enabled && !recentCode(row.id)) {
      try { await issueCode(row.id, row.email, row.username, langOf(req) ? 'en' : 'tr'); codeSent = true; } catch {}
    }
    return fail(req, res, 403, 'notVerified', { requiresVerification: true, email: row.email, username: row.username, codeSent });
  }
  res.json(makeUserToken(row));
});

app.get('/api/me', auth, (req, res) => res.json(publicUser(req.user)));
app.patch('/api/me', auth, (req, res) => {
  const username = clean(req.body.username, 32), discord = clean(req.body.discordId, 80), avatar = clean(req.body.avatar, 500);
  if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) return fail(req, res, 400, 'badUsername');
  if (avatar && !isHttpUrl(avatar)) return fail(req, res, 400, 'badAvatar');
  try {
    db.prepare('UPDATE users SET username=?,discord_id=?,avatar=? WHERE id=?').run(username, discord, avatar, req.user.id);
    res.json(publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)));
  } catch { fail(req, res, 409, 'usernameInUse'); }
});

// ---------- Google OAuth (yalnızca gerçek anahtar varsa) ----------
const appRedirectPage = target => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Zevron</title>
<body style="font-family:sans-serif;background:#090d18;color:#eef3ff;text-align:center;padding:40px"><p>Zevron AI Randevu uygulamasına dönülüyor…</p>
<p><a style="color:#8b7cff" href="${target}">Uygulamayı aç / Open the app</a></p><script>location.replace(${JSON.stringify(target)})</script>`;

if (googleEnabled) {
  passport.use('google', new GoogleStrategy({ clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, callbackURL: `${BASE_URL}/api/auth/google/callback` },
    (access, refresh, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value?.toLowerCase();
        if (!email) return done(new Error('no-email'));
        let u = db.prepare('SELECT * FROM users WHERE provider=? AND provider_id=?').get('google', profile.id);
        if (!u) {
          const existing = db.prepare('SELECT * FROM users WHERE email=?').get(email);
          if (existing) {
            // Doğrulanmamış yerel hesap: parolayı sıfırla ki e-postayı sahiplenemeyen biri hesabı ele geçirmesin
            if (existing.email_verified !== 1) {
              db.prepare("UPDATE users SET password_hash=NULL, provider='google', provider_id=?, email_verified=1 WHERE id=?").run(profile.id, existing.id);
            }
            return done(null, db.prepare('SELECT * FROM users WHERE id=?').get(existing.id));
          }
          const base = (profile.displayName || 'google_user').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 20) || 'google_user';
          const username = `${base}_${crypto.randomBytes(3).toString('hex')}`;
          const info = db.prepare('INSERT INTO users(username,email,provider,provider_id,email_verified) VALUES(?,?,?,?,1)').run(username, email, 'google', profile.id);
          u = db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
        }
        done(null, u);
      } catch (e) { done(e); }
    }));
  app.get('/api/auth/google', (req, res, next) => {
    const state = jwt.sign({ app: req.query.app === '1' }, JWT_SECRET, { expiresIn: '10m' });
    passport.authenticate('google', { scope: ['profile', 'email'], session: false, state })(req, res, next);
  });
  app.get('/api/auth/google/callback', (req, res, next) => {
    let isApp = false;
    try { isApp = !!jwt.verify(String(req.query.state || ''), JWT_SECRET).app; } catch {}
    passport.authenticate('google', { session: false }, (err, user) => {
      if (err || !user) {
        if (err) console.error('[google] giriş hatası:', err.message);
        return isApp ? res.type('html').send(appRedirectPage(`${APP_SCHEME}://oauth?error=1`)) : res.redirect('/?oauth=failed');
      }
      const t = encodeURIComponent(tokenFor(user));
      // Web: token URL parçasında (#) gider, sunucu loglarına düşmez
      return isApp ? res.type('html').send(appRedirectPage(`${APP_SCHEME}://oauth?token=${t}`)) : res.redirect(`/#oauth_token=${t}`);
    })(req, res, next);
  });
} else {
  app.get('/api/auth/google', (req, res) => fail(req, res, 503, 'googleOff'));
}
app.get('/api/auth/apple', (req, res) => fail(req, res, 410, 'appleGone'));

// ---------- Oyun kataloğu (herkese açık okuma) ----------
app.get('/api/games/categories', (req, res) => res.json(catalog.listCategories(db)));
app.get('/api/games', (req, res) => res.json(catalog.searchGames(db, {
  q: clean(req.query.q, 80), category: clean(req.query.category, 40), platform: clean(req.query.platform, 12),
  page: req.query.page, limit: req.query.limit, sort: clean(req.query.sort, 12) || 'name'
})));
app.get('/api/games/:slug', (req, res) => {
  const g = catalog.getGame(db, clean(req.params.slug, 80));
  return g ? res.json(g) : fail(req, res, 404, 'gameNotFound');
});

// ---------- Randevu ----------
const validIso = v => { if (!v) return null; const d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString(); };
const lowerTr = catalog.fold;
const GAME_COLS = 'SELECT slug, name FROM games';
// Sohbetteki kısaltmalar (katalogda slug olarak vardır)
const CHAT_ALIASES = { cs: 'counter-strike-2', cs2: 'counter-strike-2', csgo: 'counter-strike-global-offensive', valo: 'valorant', gta: 'grand-theft-auto-v', fifa: 'ea-sports-fc-26', pubg: 'pubg-battlegrounds', wow: 'world-of-warcraft', apex: 'apex-legends', league: 'league-of-legends', warzone: 'call-of-duty-warzone' };
// Metindeki oyunu katalogdan bul: en uzun kelime grubu önce (slug veya takma ad eşleşmesi)
function findGameInText(text) {
  const words = lowerTr(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 40);
  const slugs = words.map(w => catalog.slugify(w));
  for (let n = Math.min(4, words.length); n >= 1; n--) {
    for (let i = 0; i + n <= words.length; i++) {
      const gram = slugs.slice(i, i + n).join('-'), plain = words.slice(i, i + n).join(' ');
      if (n === 1 && CHAT_ALIASES[gram]) { const r = db.prepare(`${GAME_COLS} WHERE slug=?`).get(CHAT_ALIASES[gram]); if (r) return r; }
      if (n === 1 && gram.length < 4 && !gram.includes('2')) continue;
      const bySlug = db.prepare(`${GAME_COLS} WHERE slug=?`).get(gram);
      if (bySlug) return bySlug;
      if (plain.length >= 3) {
        const byAlias = db.prepare(`${GAME_COLS} WHERE ('|' || aliases || '|') LIKE ? ESCAPE '\\' ORDER BY id LIMIT 1`).get(`%|${plain.replace(/[\\%_]/g, m => '\\' + m)}|%`);
        if (byAlias) return byAlias;
      }
    }
  }
  return null;
}
const gameBySlugOrName = v => db.prepare(`${GAME_COLS} WHERE slug=? OR name=? COLLATE NOCASE LIMIT 1`).get(catalog.slugify(v), v) || findGameInText(v);

// tz: istemcinin getTimezoneOffset() değeri (dk). Sunucu UTC'de çalışsa da "21.30" kullanıcının saatidir.
function parseLocal(text, tz) {
  const lower = lowerTr(text);
  const found = findGameInText(text);
  const time = lower.match(/(\d{1,2})[.:](\d{2})/);
  const word = lower.match(/(?:akşam|aksam|sabah|öğlen|oglen|saat)\s*(\d{1,2})(?![.:]\d)/);
  let start = null, end = null;
  if (time || word) {
    let h = time ? Number(time[1]) : Number(word[1]);
    const m = time ? Number(time[2]) : 0;
    if (!time && /akşam|aksam/.test(lower) && h < 12) h += 12;
    if (!time && /öğlen|oglen/.test(lower) && h < 12) h += 12;
    if (h <= 23 && m <= 59) {
      const nowMs = Date.now();
      const d = new Date(nowMs - tz * 60_000); // kullanıcı yerel "duvar saati" (UTC getter'larıyla okunur)
      d.setUTCHours(h, m, 0, 0);
      let ms = d.getTime() + tz * 60_000;
      if (/yarın|yarin/.test(lower)) ms += 86_400_000;
      else if (ms < nowMs && !/bugün|bugun/.test(lower)) ms += 86_400_000;
      start = new Date(ms).toISOString();
      end = new Date(ms + 7_200_000).toISOString();
    }
  }
  return { game: found, start_at: start, end_at: end };
}
async function parseIntent(text, tz) {
  if (openai) {
    try {
      const localNow = new Date(Date.now() - tz * 60_000).toISOString().slice(0, 16);
      const out = await openai.chat.completions.create({
        model: process.env.AI_MODEL || 'gpt-4o-mini', temperature: 0, response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Extract a gaming appointment. Return JSON only: {"game":"game name or empty","start_at":"ISO 8601 with UTC offset or null","end_at":"ISO 8601 with UTC offset or null"}. The user local time and UTC offset are given. Never invent a date if not stated; infer only clear relative words such as tomorrow. If time is vague, return null.' },
          { role: 'user', content: `User local time now: ${localNow} (UTC offset minutes: ${-tz})\nMessage: ${text}` }
        ]
      });
      const j = JSON.parse(out.choices[0].message.content);
      const start = validIso(j.start_at);
      const name = clean(j.game, 80);
      const game = name ? (gameBySlugOrName(name) || { slug: null, name }) : findGameInText(text);
      return { game, start_at: start, end_at: start ? (validIso(j.end_at) || new Date(new Date(start).getTime() + 7_200_000).toISOString()) : null };
    } catch (e) { console.error('[ai] ayrıştırma yedek moda geçti:', e.message); }
  }
  return parseLocal(text, tz);
}
function overlap(start, end) {
  if (!start) return null;
  const endIso = end || new Date(new Date(start).getTime() + 7_200_000).toISOString();
  return db.prepare(`SELECT id FROM appointments WHERE status IN ('pending','approved') AND start_at IS NOT NULL
    AND datetime(start_at)<datetime(?) AND datetime(COALESCE(end_at,start_at))>datetime(?) LIMIT 1`).get(endIso, start);
}
// Yöneticiye e-posta bildirimi (admin uygulaması kapalıyken de haber versin)
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'zevronapp@gmail.com').trim().slice(0, 254);
const mailDate = iso => {
  if (!iso) return 'Belirtilmedi';
  try { return new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' }).format(new Date(iso)) + ' (Türkiye saati)'; }
  catch { return String(iso); }
};
function notifyAdmin(subject, lines) {
  // E-posta veya Telegram tanımlı değilse randevu akışını bozma; ikisi de bağımsız çalışır.
  const text = [...lines, '', `Yönetici uygulaması: ${BASE_URL}/admin/`].join('\n');
  if (mailer.enabled && ADMIN_EMAIL) mailer.sendText(ADMIN_EMAIL, `[Zevron] ${subject}`, text).catch(e => console.error('[admin-mail] gönderilemedi:', e.kind || e.message));
  const chat = telegramChatId();
  if (telegram.enabled && chat) telegram.sendMessage(chat, `[Zevron] ${subject}\n\n${text}`);
}
// Kullanıcıya e-posta bildirimi (randevu yanıtı vb.); hata olsa da akış bozulmaz
function notifyUser(userId, subject, lines) {
  if (!mailer.enabled) return;
  const u = db.prepare('SELECT email, username FROM users WHERE id=?').get(userId);
  if (!u || !u.email) return;
  const text = [...lines, '', `Zevron AI: ${BASE_URL}/`].join('\n');
  mailer.sendText(u.email, `[Zevron] ${subject}`, text).catch(e => console.error('[user-mail] gönderilemedi:', e.kind || e.message));
}
async function pushAdmins(payload) {
  if (!pushEnabled) return;
  for (const s of db.prepare('SELECT * FROM push_subscriptions').all()) {
    try { await webpush.sendNotification(JSON.parse(s.subscription_json), JSON.stringify(payload)); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(s.id); }
  }
}
// Kullanıcının kendi cihazlarına Web Push bildirimi (randevu onay/ret/hatırlatma)
const userAppUrl = userId => db.prepare('SELECT is_pro FROM users WHERE id=?').get(userId)?.is_pro ? '/pro/' : '/';
async function pushUser(userId, payload) {
  if (!pushEnabled) return;
  for (const s of db.prepare('SELECT * FROM user_push_subscriptions WHERE user_id=?').all(userId)) {
    try { await webpush.sendNotification(JSON.parse(s.subscription_json), JSON.stringify(payload)); }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM user_push_subscriptions WHERE id=?').run(s.id);
      else console.error('[user-push] gönderilemedi:', e.statusCode || e.message);
    }
  }
}
const pendingCount = userId => db.prepare("SELECT COUNT(*) c FROM appointments WHERE user_id=? AND status='pending'").get(userId).c;
const addMessage = (userId, apptId, sender, body) => db.prepare('INSERT INTO messages(user_id,appointment_id,sender,body) VALUES(?,?,?,?)').run(userId, apptId, sender, body);

// Süresi geçen bekleyen randevuları "expired" yap (bitiş saati geçmiş; saatsiz olanlar 7 gün sonra)
function expireOld() {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
  const rows = db.prepare(`SELECT id FROM appointments WHERE status='pending'
    AND ((end_at IS NOT NULL AND end_at < ?) OR (start_at IS NULL AND created_at < ?))`).all(nowIso(), weekAgo);
  for (const r of rows) {
    db.prepare("UPDATE appointments SET status='expired', updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").run(r.id);
    emit('appointment_update', apptById(r.id));
  }
  return rows.length;
}

// Yaklaşan onaylı randevu için kullanıcıya bir kez hatırlatma e-postası ve telefon bildirimi gönder
async function sendReminders() {
  if (!mailer.enabled && !pushEnabled) return 0; // e-posta/push servisi açılınca kalanlar yakalanır
  const now = new Date(), until = new Date(now.getTime() + 60 * 60_000);
  const rows = db.prepare(`SELECT a.id, a.user_id, a.game, a.start_at, a.duration_min, u.email, u.username, u.is_pro
    FROM appointments a JOIN users u ON u.id=a.user_id
    WHERE a.status='approved' AND a.reminder_sent=0 AND a.start_at IS NOT NULL
      AND datetime(a.start_at) >= datetime(?) AND datetime(a.start_at) <= datetime(?)`).all(now.toISOString(), until.toISOString());
  for (const r of rows) {
    db.prepare('UPDATE appointments SET reminder_sent=1 WHERE id=?').run(r.id); // tekrar göndermeyi engelle
    if (mailer.enabled && r.email) {
      try {
        await mailer.sendText(r.email, `[Zevron] Randevu hatırlatması: ${r.game}`, [
          `Merhaba ${r.username},`, '',
          `${r.game} randevun yaklaşıyor.`,
          `Tarih: ${mailDate(r.start_at)}`,
          `Randevu No: #${r.id}`, '',
          `Zevron AI: ${BASE_URL}/`
        ].join('\n'));
      } catch (e) { console.error('[reminder-mail] gönderilemedi:', e.kind || e.message); }
    }
    await pushUser(r.user_id, { title: `Randevu hatırlatması: ${r.game}`, body: `Randevun yaklaşıyor. ${mailDate(r.start_at)}`, appointmentId: r.id, url: r.is_pro ? '/pro/' : '/' });
  }
  return rows.length;
}

app.post('/api/appointments/book', auth, async (req, res) => {
  const rawGame = clean(req.body.game_slug || req.body.game, 80), playerId = clean(req.body.player_id, 80), note = clean(req.body.note, 300);
  const found = rawGame ? gameBySlugOrName(rawGame) : null;
  const g = found ? catalog.getGame(db, found.slug) : null;
  if (!g) return fail(req, res, 400, 'gameNotFound');
  if (!playerId) return fail(req, res, 400, g.needsId ? 'needId' : 'needPlayer');
  const requestedHours = Number(req.body.duration_hours ?? req.body.duration ?? 2);
  if (![1, 2, 3].includes(requestedHours)) return fail(req, res, 400, 'badDuration');
  // Süre (1/2/3 saat) ve not Pro özelliğidir: klasik hesapta 2 saat sabit kalır, not yok sayılır
  const hours = req.user.is_pro ? requestedHours : 2;
  const noteText = req.user.is_pro ? note : '';
  const startRaw = clean(req.body.start_at, 40);
  if (!startRaw) return fail(req, res, 400, 'needDate');
  const start_at = validIso(startRaw);
  if (!start_at) return fail(req, res, 400, 'badDate');
  if (new Date(start_at).getTime() < Date.now() - 60_000) return fail(req, res, 400, 'pastDate');
  if (pendingCount(req.user.id) >= 10) return fail(req, res, 429, 'tooManyPending');
  const end_at = new Date(new Date(start_at).getTime() + hours * 3_600_000).toISOString();
  const conflict = overlap(start_at, end_at);
  const info = db.prepare('INSERT INTO appointments(user_id,game,game_slug,duration_min,requested_text,start_at,end_at,status) VALUES(?,?,?,?,?,?,?,?)')
    .run(req.user.id, g.name, g.slug, hours * 60, `${g.name} · ${playerId}${noteText ? ' · ' + noteText : ''}`, start_at, end_at, 'pending');
  const appointment = apptById(info.lastInsertRowid);
  addMessage(req.user.id, appointment.id, 'zevron', msgOf(req, 'bookWelcome'));
  notifyAdmin(`Yeni oyun daveti: ${g.name}`, [
    `Kullanıcı: ${req.user.username} (${req.user.email})`,
    `Oyun: ${g.name}`,
    `Oyuncu bilgisi: ${appointment.requested_text}`,
    `Tarih: ${mailDate(start_at)}`,
    `Randevu No: #${appointment.id}`,
    ...(conflict ? ['Not: Bu saatte başka bir randevu var (çakışma).'] : [])
  ]);
  emit('appointment', appointment);
  await pushAdmins({ title: 'Yeni oyun daveti', body: `${req.user.username}: ${g.name} (${playerId})`, appointmentId: appointment.id, url: '/admin/' });
  res.status(201).json({ appointment, conflict: !!conflict });
});

app.post('/api/chat', auth, async (req, res) => {
  if (!req.user.is_pro) return fail(req, res, 403, 'proOnly'); // sohbet Pro özelliği
  const message = clean(req.body.message, 1000);
  if (message.length < 2) return fail(req, res, 400, 'msgShort');
  const tz = Math.max(-840, Math.min(840, Number.isFinite(Number(req.body.tz_offset)) ? Math.round(Number(req.body.tz_offset)) : 0));
  addMessage(req.user.id, null, 'user', message);
  const intent = await parseIntent(message, tz);
  if (!intent.game) {
    const answer = msgOf(req, 'chatAskGame');
    addMessage(req.user.id, null, 'zevron', answer);
    return res.json({ appointment: null, reply: answer });
  }
  if (pendingCount(req.user.id) >= 10) return fail(req, res, 429, 'tooManyPending');
  const conflict = overlap(intent.start_at, intent.end_at);
  const info = db.prepare('INSERT INTO appointments(user_id,game,game_slug,duration_min,requested_text,start_at,end_at,status) VALUES(?,?,?,?,?,?,?,?)')
    .run(req.user.id, intent.game.name, intent.game.slug, 120, message, intent.start_at, intent.end_at, 'pending');
  const appointment = apptById(info.lastInsertRowid);
  const reply = msgOf(req, conflict ? 'chatConflict' : 'chatPending');
  addMessage(req.user.id, appointment.id, 'zevron', reply);
  notifyAdmin(`Yeni oyun daveti (sohbet): ${intent.game.name}`, [
    `Kullanıcı: ${req.user.username} (${req.user.email})`,
    `Oyun: ${intent.game.name}`,
    `Mesaj: ${message}`,
    `Tarih: ${mailDate(intent.start_at)}`,
    `Randevu No: #${appointment.id}`,
    ...(conflict ? ['Not: Bu zaman aralığında başka bir randevu var (çakışma).'] : [])
  ]);
  emit('appointment', appointment);
  await pushAdmins({ title: 'Yeni oyun randevusu', body: `${req.user.username}: ${intent.game.name}`, appointmentId: appointment.id, url: '/admin/' });
  res.status(201).json({ appointment, reply, conflict: !!conflict });
});

// Yaklaşan (bekleyen/onaylı) randevular önce, saatsiz bekleyenler sonra, geri kalanı yeniden eskiye
app.get('/api/appointments', auth, (req, res) => {
  expireOld();
  const now = nowIso();
  const upcoming = "a.status IN ('pending','approved') AND a.start_at IS NOT NULL AND a.start_at >= ?";
  res.json(db.prepare(`SELECT ${APPT_SELECT} FROM appointments a WHERE a.user_id=?
    ORDER BY CASE WHEN ${upcoming} THEN 0 WHEN a.status='pending' AND a.start_at IS NULL THEN 1 ELSE 2 END,
             CASE WHEN ${upcoming} THEN a.start_at END ASC, a.id DESC LIMIT 100`).all(req.user.id, now, now));
});
// Dolu saatler: formda göstermek ve boş saat önermek için (kullanıcı bilgisi dönmez)
app.get('/api/appointments/slots', auth, (req, res) => {
  expireOld();
  const rows = db.prepare(`SELECT start_at, COALESCE(end_at, start_at) AS end_at FROM appointments
    WHERE status IN ('pending','approved') AND start_at IS NOT NULL AND datetime(COALESCE(end_at,start_at)) > datetime(?)
    ORDER BY start_at LIMIT 500`).all(nowIso());
  res.json({ busy: rows });
});
app.delete('/api/appointments/:id', auth, async (req, res) => {
  const ap = db.prepare('SELECT * FROM appointments WHERE id=? AND user_id=?').get(Number(req.params.id), req.user.id);
  if (!ap) return fail(req, res, 404, 'apptNotFound');
  if (ap.status !== 'pending') return fail(req, res, 409, 'notCancellable');
  db.prepare("UPDATE appointments SET status='cancelled', updated_at=CURRENT_TIMESTAMP WHERE id=?").run(ap.id);
  const updated = apptById(ap.id);
  notifyAdmin(`Randevu iptal edildi: ${ap.game}`, [
    `Kullanıcı: ${req.user.username} (${req.user.email})`,
    `Oyun: ${ap.game}`,
    `Tarih: ${mailDate(ap.start_at)}`,
    `Randevu No: #${ap.id}`
  ]);
  emit('appointment_update', updated);
  await pushAdmins({ title: 'Randevu iptal edildi', body: `${req.user.username}: ${ap.game}`, appointmentId: ap.id, url: '/admin/' });
  res.json(updated);
});
app.get('/api/messages', auth, (req, res) => res.json(db.prepare(
  `SELECT id, appointment_id, sender, body, ${TS('created_at')} AS created_at FROM messages WHERE user_id=? ORDER BY id DESC LIMIT 100`).all(req.user.id).reverse()));

// ---------- Favori oyunlar (Pro) ----------
const favItemsOf = userId => db.prepare('SELECT game_slug FROM favorites WHERE user_id=? ORDER BY created_at DESC, game_slug').all(userId)
  .map(r => catalog.getGame(db, r.game_slug)).filter(Boolean)
  .map(g => ({ slug: g.slug, name: g.name, icon: g.icon || null, categoryName: g.categoryName || '' }));
app.get('/api/favorites', auth, (req, res) => {
  if (!req.user.is_pro) return fail(req, res, 403, 'proOnly');
  res.json({ items: favItemsOf(req.user.id) });
});
app.post('/api/favorites', auth, (req, res) => {
  if (!req.user.is_pro) return fail(req, res, 403, 'proOnly');
  const slug = clean(req.body.slug, 80);
  const g = slug ? catalog.getGame(db, slug) : null;
  if (!g) return fail(req, res, 400, 'gameNotFound');
  const has = db.prepare('SELECT 1 FROM favorites WHERE user_id=? AND game_slug=?').get(req.user.id, g.slug);
  const count = db.prepare('SELECT COUNT(*) c FROM favorites WHERE user_id=?').get(req.user.id).c;
  if (!has && count >= 50) return fail(req, res, 400, 'favLimit');
  if (!has) db.prepare('INSERT INTO favorites(user_id, game_slug) VALUES(?,?)').run(req.user.id, g.slug);
  res.json({ items: favItemsOf(req.user.id) });
});
app.delete('/api/favorites/:slug', auth, (req, res) => {
  if (!req.user.is_pro) return fail(req, res, 403, 'proOnly');
  db.prepare('DELETE FROM favorites WHERE user_id=? AND game_slug=?').run(req.user.id, clean(req.params.slug, 80));
  res.json({ items: favItemsOf(req.user.id) });
});

// ---------- SSE köprüsü: 2 dk'lık event token ----------
const tokenVersionOk = p => {
  const u = db.prepare('SELECT token_version FROM users WHERE id=? AND email_verified=1').get(p.id);
  return !!u && (Number(p.tv) || 0) === (Number(u.token_version) || 0);
};
function userFromBearer(req) {
  const p = jwt.verify((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), JWT_SECRET);
  if (p.role !== 'user') throw new Error('role');
  if (!tokenVersionOk(p)) throw new Error('token');
  return p;
}
app.post('/api/events-token', (req, res) => {
  try {
    const p = userFromBearer(req);
    res.json({ eventToken: jwt.sign({ id: p.id, role: 'events', tv: Number(p.tv) || 0 }, JWT_SECRET, { expiresIn: '2m' }) });
  } catch { fail(req, res, 401, 'sessionBad'); }
});
app.get('/api/events', (req, res) => {
  let eventUser;
  try {
    // URL'de yalnızca kısa ömürlü "events" token kabul edilir; uzun ömürlü oturum token'ı yalnızca başlıkta
    eventUser = req.query.token ? jwt.verify(String(req.query.token), JWT_SECRET) : userFromBearer(req);
    if (!['user', 'events'].includes(eventUser.role) || (req.query.token && eventUser.role !== 'events')) throw new Error('role');
    if (!tokenVersionOk(eventUser)) throw new Error('token'); // şifre sıfırlanınca eski canlı bağlantı token'ları da geçersiz
  } catch { return res.status(401).end(); }
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('event: ready\ndata: {}\n\n');
  const client = { res, userId: eventUser.id };
  clients.add(client);
  const keep = setInterval(() => { try { res.write(': keepalive\n\n'); } catch {} }, 25_000);
  req.on('close', () => { clearInterval(keep); clients.delete(client); });
});

// ---------- Yönetici (yalnızca Zevron) ----------
app.use('/api/admin', adminFailLimiter, admin);
app.get('/api/admin/appointments', (req, res) => {
  expireOld();
  res.json(db.prepare(`SELECT ${APPT_SELECT}, u.username, u.email, u.discord_id, u.avatar FROM appointments a JOIN users u ON u.id=a.user_id
    ORDER BY CASE WHEN a.status='pending' THEN 0 ELSE 1 END, CASE WHEN a.status='pending' THEN COALESCE(a.start_at,'9999') END ASC, a.id DESC LIMIT 200`).all());
});
app.post('/api/admin/appointments/:id/reply', (req, res) => {
  const id = Number(req.params.id);
  const status = ['approved', 'rejected', 'pending'].includes(req.body.status) ? req.body.status : 'pending';
  const reply = clean(req.body.reply, 1000);
  if (!reply) return fail(req, res, 400, 'replyEmpty');
  const ap = db.prepare('SELECT * FROM appointments WHERE id=?').get(id);
  if (!ap) return fail(req, res, 404, 'apptNotFound');
  if (['cancelled', 'expired'].includes(ap.status)) return fail(req, res, 409, 'apptClosed');
  db.prepare('UPDATE appointments SET status=?, admin_reply=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status, reply, id);
  const info = addMessage(ap.user_id, id, 'zevron', reply);
  const updated = apptById(id);
  emit('appointment_update', updated);
  emit('message', { id: info.lastInsertRowid, user_id: ap.user_id, appointment_id: id, sender: 'zevron', body: reply });
  const statusText = { approved: 'Onaylandı', rejected: 'Reddedildi', pending: 'Yanıtlandı' }[status] || 'Yanıtlandı';
  notifyUser(ap.user_id, `Randevu yanıtı: ${ap.game}`, [
    `Randevu No: #${ap.id}`,
    `Oyun: ${ap.game}`,
    `Durum: ${statusText}`,
    `Yanıt: ${reply}`,
    `Tarih: ${mailDate(ap.start_at)}`
  ]);
  pushUser(ap.user_id, { title: `Randevu yanıtı: ${ap.game}`, body: `${statusText} · ${reply}`, appointmentId: ap.id, url: userAppUrl(ap.user_id) })
    .catch(e => console.error('[user-push]', e.message));
  res.json(updated);
});
// Tüm randevuları sil (onay zorunlu: confirm:true)
app.post('/api/admin/appointments/clear', (req, res) => {
  if (req.body.confirm !== true) return fail(req, res, 400, 'needConfirm');
  const n = db.transaction(() => {
    db.prepare('UPDATE messages SET appointment_id=NULL WHERE appointment_id IS NOT NULL').run();
    return db.prepare('DELETE FROM appointments').run().changes;
  })();
  emit('appointments_cleared', {});
  res.json({ deleted: n });
});
app.delete('/api/admin/appointments/:id', (req, res) => {
  const ap = db.prepare('SELECT id, user_id FROM appointments WHERE id=?').get(Number(req.params.id));
  if (!ap) return fail(req, res, 404, 'apptNotFound');
  db.transaction(() => {
    db.prepare('UPDATE messages SET appointment_id=NULL WHERE appointment_id=?').run(ap.id);
    db.prepare('DELETE FROM appointments WHERE id=?').run(ap.id);
  })();
  emit('appointment_removed', { user_id: ap.user_id, id: ap.id });
  res.json({ ok: true });
});

// Kullanıcılar: Pro aç/kapat
app.get('/api/admin/users', (req, res) => {
  const all = db.prepare(`SELECT id, username, email, provider, is_pro, ${TS('created_at')} AS created_at FROM users WHERE email_verified=1 ORDER BY is_pro DESC, id DESC LIMIT 1000`).all();
  const q = clean(req.query.q, 80).toLocaleLowerCase('tr');
  res.json(q ? all.filter(u => u.username.toLocaleLowerCase('tr').includes(q) || u.email.toLowerCase().includes(q)) : all);
});
app.patch('/api/admin/users/:id/pro', (req, res) => {
  const id = Number(req.params.id);
  if (!db.prepare('SELECT id FROM users WHERE id=?').get(id)) return fail(req, res, 404, 'userNotFound');
  const pro = req.body && req.body.pro === true ? 1 : 0;
  db.prepare('UPDATE users SET is_pro=? WHERE id=?').run(pro, id);
  res.json({ id, pro: !!pro });
  if (pro) db.prepare("UPDATE pro_requests SET status='approved', updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND status='pending'").run(id);
});
// Pro talepleri: liste, onay (Pro'yu tek tıkla aç), ret
app.get('/api/admin/pro-requests', (req, res) => res.json(db.prepare(`SELECT r.id, r.user_id, r.note, r.status, ${TS('r.created_at')} AS created_at, ${TS('r.updated_at')} AS updated_at, u.username, u.email, u.is_pro
  FROM pro_requests r JOIN users u ON u.id=r.user_id
  ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END, r.id DESC LIMIT 100`).all()));
function replyProRequest(req, res, id, status) {
  const r = db.prepare('SELECT * FROM pro_requests WHERE id=?').get(id);
  if (!r) return fail(req, res, 404, 'proReqNotFound');
  if (r.status !== 'pending') return fail(req, res, 409, 'proReqClosed');
  db.transaction(() => {
    db.prepare('UPDATE pro_requests SET status=?, updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status, r.id);
    if (status === 'approved') db.prepare('UPDATE users SET is_pro=1 WHERE id=?').run(r.user_id);
  })();
  const u = db.prepare('SELECT username FROM users WHERE id=?').get(r.user_id);
  if (status === 'approved') {
    notifyUser(r.user_id, 'Pro hesabın açıldı', [
      `Merhaba ${u.username},`, '',
      'Zevron AI Pro hesabın açıldı. Sohbet, 1/2/3 saat süre, not ve favori oyunlar artık kullanılabilir.',
      `Zevron AI Pro: ${BASE_URL}/pro/`
    ]);
    pushUser(r.user_id, { title: 'Zevron AI Pro açıldı', body: 'Pro hesabın açıldı. Sohbeti Pro sayfasından kullanabilirsin.', url: '/pro/' }).catch(e => console.error('[user-push]', e.message));
  } else {
    notifyUser(r.user_id, 'Pro talebin reddedildi', [
      `Merhaba ${u.username},`, '',
      'Pro talebin şu an onaylanmadı. Ödeme bilgini kontrol edip yeniden talep gönderebilirsin.',
      `Zevron AI: ${BASE_URL}/`
    ]);
  }
  res.json({ id: r.id, status });
}
app.post('/api/admin/pro-requests/:id/approve', (req, res) => replyProRequest(req, res, Number(req.params.id), 'approved'));
app.post('/api/admin/pro-requests/:id/reject', (req, res) => replyProRequest(req, res, Number(req.params.id), 'rejected'));
// Yedek: kullanıcılar (şifre özetleri dahil — geri yüklenince eski şifreler çalışsın), randevular, mesajlar, favoriler
const sqlTs = v => { const d = new Date(v); return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace('T', ' '); };
const nowSql = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
function buildBackup() {
  return {
    exported_at: new Date().toISOString(),
    users: db.prepare(`SELECT id, username, email, password_hash, discord_id, avatar, provider, provider_id, email_verified, token_version, is_pro, ${TS('created_at')} AS created_at FROM users ORDER BY id`).all(),
    appointments: db.prepare(`SELECT ${APPT_SELECT} FROM appointments a ORDER BY a.id`).all(),
    messages: db.prepare(`SELECT id, user_id, appointment_id, sender, body, ${TS('created_at')} AS created_at FROM messages ORDER BY id`).all(),
    favorites: db.prepare(`SELECT user_id, game_slug, ${TS('created_at')} AS created_at FROM favorites ORDER BY user_id, game_slug`).all(),
    pro_requests: db.prepare(`SELECT id, user_id, note, status, ${TS('created_at')} AS created_at, ${TS('updated_at')} AS updated_at FROM pro_requests ORDER BY id`).all()
  };
}
app.get('/api/admin/backup', (req, res) => {
  res.set('Content-Disposition', `attachment; filename="zevron-yedek-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(buildBackup());
});
// Yedekten geri yükleme: mevcut kullanıcı/randevu/mesaj/favori verileri silinip yedekteki veriler yazılır.
app.post('/api/admin/restore', express.json({ limit: '12mb' }), (req, res) => {
  const b = req.body;
  const bad = () => fail(req, res, 400, 'restoreBad');
  if (!b || !Array.isArray(b.users) || !Array.isArray(b.appointments) || !Array.isArray(b.messages)) return bad();
  const favorites = Array.isArray(b.favorites) ? b.favorites : [];
  const proReqs = Array.isArray(b.pro_requests) ? b.pro_requests : [];
  if (b.users.length > 50_000 || b.appointments.length > 200_000 || b.messages.length > 500_000 || favorites.length > 500_000 || proReqs.length > 200_000) return bad();
  const STATUSES = ['pending', 'approved', 'rejected', 'cancelled', 'expired'];
  const PRO_STATUSES = ['pending', 'approved', 'rejected'];
  let counts;
  try {
    counts = db.transaction(() => {
      db.prepare('DELETE FROM messages').run();
      db.prepare('DELETE FROM appointments').run();
      db.prepare('DELETE FROM users').run(); // cascade: favoriler, push abonelikleri, doğrulama/sıfırlama kodları
      const iu = db.prepare(`INSERT INTO users(id, username, email, password_hash, discord_id, avatar, provider, provider_id, email_verified, token_version, is_pro, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const u of b.users) {
        if (!Number.isInteger(u.id) || u.id < 1 || typeof u.username !== 'string' || !u.username || typeof u.email !== 'string' || !u.email) throw new Error('bad user');
        iu.run(u.id, u.username.slice(0, 32), u.email.slice(0, 254), u.password_hash ? String(u.password_hash) : null,
          String(u.discord_id || '').slice(0, 80), String(u.avatar || '').slice(0, 500), u.provider === 'google' ? 'google' : 'local',
          u.provider_id ? String(u.provider_id) : null, u.email_verified ? 1 : 0, Number.isInteger(u.token_version) ? u.token_version : 0, u.is_pro ? 1 : 0, sqlTs(u.created_at) || nowSql());
      }
      const ia = db.prepare(`INSERT INTO appointments(id, user_id, game, game_slug, duration_min, requested_text, start_at, end_at, status, admin_reply, reminder_sent, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const a of b.appointments) {
        if (!Number.isInteger(a.id) || !Number.isInteger(a.user_id) || typeof a.game !== 'string' || typeof a.requested_text !== 'string') throw new Error('bad appointment');
        ia.run(a.id, a.user_id, a.game.slice(0, 120), a.game_slug ? String(a.game_slug) : null,
          Number.isFinite(a.duration_min) ? Math.round(a.duration_min) : 120, a.requested_text.slice(0, 500),
          a.start_at || null, a.end_at || null, STATUSES.includes(a.status) ? a.status : 'pending', String(a.admin_reply || '').slice(0, 1000),
          a.reminder_sent ? 1 : 0, sqlTs(a.created_at) || nowSql(), sqlTs(a.updated_at) || nowSql());
      }
      const im = db.prepare(`INSERT INTO messages(id, user_id, appointment_id, sender, body, created_at) VALUES(?,?,?,?,?,?)`);
      for (const m of b.messages) {
        if (!Number.isInteger(m.id) || !Number.isInteger(m.user_id) || typeof m.body !== 'string') throw new Error('bad message');
        im.run(m.id, m.user_id, Number.isInteger(m.appointment_id) ? m.appointment_id : null, m.sender === 'user' ? 'user' : 'zevron', m.body.slice(0, 4000), sqlTs(m.created_at) || nowSql());
      }
      const ifv = db.prepare('INSERT OR IGNORE INTO favorites(user_id, game_slug, created_at) VALUES(?,?,?)');
      for (const f of favorites) {
        if (!Number.isInteger(f.user_id) || typeof f.game_slug !== 'string' || !f.game_slug) throw new Error('bad favorite');
        ifv.run(f.user_id, f.game_slug.slice(0, 120), sqlTs(f.created_at) || nowSql());
      }
      const ipr = db.prepare('INSERT INTO pro_requests(id, user_id, note, status, created_at, updated_at) VALUES(?,?,?,?,?,?)');
      for (const r of proReqs) {
        if (!Number.isInteger(r.id) || !Number.isInteger(r.user_id) || typeof r.note !== 'string') throw new Error('bad pro request');
        ipr.run(r.id, r.user_id, r.note.slice(0, 500), PRO_STATUSES.includes(r.status) ? r.status : 'pending', sqlTs(r.created_at) || nowSql(), sqlTs(r.updated_at) || nowSql());
      }
      return { users: b.users.length, appointments: b.appointments.length, messages: b.messages.length, favorites: favorites.length, proRequests: proReqs.length };
    })();
  } catch { return bad(); }
  emit('appointments_cleared', {});
  res.json({ ok: true, ...counts });
});

// Telegram bağlantısı: yalnızca tek kullanımlık kodu bota yazan sohbet bağlanır (10 dk geçerli).
const LINK_TTL = 10 * 60_000;
const LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeLinkCode = () => Array.from({ length: 8 }, () => LINK_ALPHABET[crypto.randomInt(LINK_ALPHABET.length)]).join('');
const clearLinkCode = () => db.prepare("DELETE FROM settings WHERE key IN ('telegram_link_code','telegram_link_expires','telegram_link_offset')").run();
const telegramEnvLocked = () => !!(process.env.TELEGRAM_CHAT_ID || '').trim();
app.post('/api/admin/telegram/link', async (req, res) => {
  if (!telegram.enabled) return fail(req, res, 400, 'telegramOff');
  if (telegramEnvLocked()) return fail(req, res, 400, 'telegramEnv');
  if (telegramChatId()) return fail(req, res, 409, 'telegramLinked');
  try {
    const code = makeLinkCode();
    const last = await telegram.latestUpdateId();
    setSetting('telegram_link_code', code);
    setSetting('telegram_link_expires', String(Date.now() + LINK_TTL));
    setSetting('telegram_link_offset', String(last + 1));
    res.json({ code, expiresIn: LINK_TTL / 1000 });
  } catch (e) {
    console.error('[telegram] kod üretilemedi:', e.message);
    fail(req, res, 400, 'telegramApi');
  }
});
// Bekleyen kod varsa bota gelen mesajları kontrol et; kodu yazan sohbeti bağla.
async function checkTelegramLink() {
  const code = getSetting('telegram_link_code');
  if (!code) return;
  if (telegramChatId() || Date.now() > Number(getSetting('telegram_link_expires') || 0)) { clearLinkCode(); return; }
  if (!telegram.enabled) return;
  try {
    const offset = Number(getSetting('telegram_link_offset') || 1);
    const r = await telegram.pollForCode(code, offset);
    if (r.nextOffset > offset) setSetting('telegram_link_offset', String(r.nextOffset));
    if (!r.chatId) return;
    clearLinkCode();
    setSetting('telegram_chat_id', r.chatId);
    await telegram.sendMessage(r.chatId, `[Zevron] Bağlantı kuruldu. Yeni randevu ve iptal bildirimleri ile günlük yedek bu sohbete gelecek.\n\nYönetici uygulaması: ${BASE_URL}/admin/`);
  } catch (e) { console.error('[telegram] bağlantı kontrolü:', e.message); }
}
app.get('/api/admin/settings/status', async (req, res) => {
  await checkTelegramLink();
  res.json({
    telegram: telegram.enabled, telegramLinked: !!(telegram.enabled && telegramChatId()), telegramEnv: telegramEnvLocked(),
    linkPending: !!(telegram.enabled && getSetting('telegram_link_code')),
    proPaymentInfo: getSetting('pro_payment_info') || '',
    lastBackupAt: getSetting('last_backup_at') || null
  });
});
// Pro ödeme bilgisi: kullanıcının Pro talep formunda görünen metin (IBAN, tutar vb.)
app.post('/api/admin/settings/pro-payment', (req, res) => {
  setSetting('pro_payment_info', clean(req.body && req.body.info, 1000));
  res.json({ ok: true, info: getSetting('pro_payment_info') || '' });
});
app.post('/api/admin/telegram/unlink', (req, res) => {
  db.prepare("DELETE FROM settings WHERE key='telegram_chat_id'").run();
  clearLinkCode();
  res.json({ ok: true });
});

// Otomatik yedek: günde bir kez. Yerel klasöre dosya yazılır (son 14 gün); Telegram bağlıysa oraya da gönderilir.
const backupDir = path.join(path.dirname(dbPath), 'backups');
const BACKUP_KEEP = 14;
async function runAutoBackup(force = false) {
  const day = new Date().toISOString().slice(0, 10);
  if (!force && getSetting('last_backup_day') === day) return { skipped: true };
  const data = buildBackup(), text = JSON.stringify(data);
  fs.mkdirSync(backupDir, { recursive: true });
  fs.writeFileSync(path.join(backupDir, `zevron-yedek-${day}.json`), text);
  const old = fs.readdirSync(backupDir).filter(f => /^zevron-yedek-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  while (old.length > BACKUP_KEEP) { try { fs.unlinkSync(path.join(backupDir, old.shift())); } catch {} }
  setSetting('last_backup_day', day);
  setSetting('last_backup_at', new Date().toISOString());
  const chat = telegramChatId();
  const sent = telegram.enabled && chat
    ? await telegram.sendDocument(chat, `zevron-yedek-${day}.json`, text, `Zevron otomatik yedek ${day} · ${data.users.length} kullanıcı, ${data.appointments.length} randevu`)
    : false;
  return { ok: true, sent, users: data.users.length, appointments: data.appointments.length };
}
app.post('/api/admin/backup/run', async (req, res) => {
  try { res.json(await runAutoBackup(true)); }
  catch (e) { console.error('[backup]', e.message); fail(req, res, 500, 'serverError'); }
});
const autoBackup = () => runAutoBackup().catch(e => console.error('[auto-backup]', e.message));
setInterval(autoBackup, 60 * 60_000).unref();
setTimeout(autoBackup, 20_000).unref();

// Katalog yönetimi
const gameErr = (req, res, e) => e === 'dup' ? fail(req, res, 409, 'gameDup') : e === 'notfound' ? fail(req, res, 404, 'gameNotFound') : fail(req, res, 400, 'gameInvalid');
app.get('/api/admin/games', (req, res) => res.json(catalog.searchGames(db, {
  q: clean(req.query.q, 80), category: clean(req.query.category, 40), platform: clean(req.query.platform, 12),
  page: req.query.page, limit: req.query.limit, sort: clean(req.query.sort, 12) || 'name'
}, true)));
app.post('/api/admin/games', (req, res) => {
  const r = catalog.createGame(db, req.body);
  return r.error ? gameErr(req, res, r.error) : res.status(201).json(r.game);
});
app.post('/api/admin/games/import', express.json({ limit: '12mb' }), (req, res) => {
  let rows;
  try { rows = catalog.parseInput(req.body); } catch { rows = []; }
  if (!rows.length) return fail(req, res, 400, 'importEmpty');
  if (rows.length > 300_000) return fail(req, res, 413, 'importEmpty');
  res.json(catalog.importGames(db, rows, { update: req.query.update !== '0' }));
});
app.post('/api/admin/games/seed', (req, res) => {
  const r = catalog.seedFromFile(db);
  return r ? res.json(r) : fail(req, res, 404, 'noSeed');
});
app.patch('/api/admin/games/:id', (req, res) => {
  const r = catalog.updateGame(db, Number(req.params.id), req.body);
  return r.error ? gameErr(req, res, r.error) : res.json(r.game);
});
app.delete('/api/admin/games/:id', (req, res) => {
  const n = db.prepare('DELETE FROM games WHERE id=?').run(Number(req.params.id)).changes;
  return n ? res.json({ ok: true }) : fail(req, res, 404, 'gameNotFound');
});
app.post('/api/admin/push-subscription', (req, res) => {
  const sub = req.body.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return fail(req, res, 400, 'pushBad');
  db.prepare('INSERT INTO push_subscriptions(endpoint,subscription_json) VALUES(?,?) ON CONFLICT(endpoint) DO UPDATE SET subscription_json=excluded.subscription_json').run(sub.endpoint, JSON.stringify(sub));
  res.json({ ok: true });
});
// Kullanıcı Web Push abonelikleri (randevu onay/ret/hatırlatma bildirimleri)
app.post('/api/push/subscription', auth, (req, res) => {
  const sub = req.body.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return fail(req, res, 400, 'pushBad');
  db.prepare('INSERT INTO user_push_subscriptions(user_id,endpoint,subscription_json) VALUES(?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, subscription_json=excluded.subscription_json')
    .run(req.user.id, sub.endpoint, JSON.stringify(sub));
  res.json({ ok: true });
});
app.delete('/api/push/subscription', auth, (req, res) => {
  const endpoint = clean(req.body && req.body.endpoint, 500);
  if (endpoint) db.prepare('DELETE FROM user_push_subscriptions WHERE user_id=? AND endpoint=?').run(req.user.id, endpoint);
  res.json({ ok: true });
});
app.get('/api/push/public-key', (req, res) => res.json({ key: process.env.VAPID_PUBLIC_KEY || null }));

// ---------- Zevron AI Pro talebi (klasik kullanıcı Pro için talep gönderir) ----------
const proReqOf = userId => db.prepare(`SELECT id, note, status, ${TS('created_at')} AS created_at, ${TS('updated_at')} AS updated_at
  FROM pro_requests WHERE user_id=? ORDER BY id DESC LIMIT 1`).get(userId) || null;
app.get('/api/pro/request', auth, (req, res) => res.json({
  pro: !!req.user.is_pro, paymentInfo: getSetting('pro_payment_info') || '', request: proReqOf(req.user.id)
}));
app.post('/api/pro/request', auth, async (req, res) => {
  if (req.user.is_pro) return fail(req, res, 400, 'proAlready');
  if (db.prepare("SELECT id FROM pro_requests WHERE user_id=? AND status='pending'").get(req.user.id)) return fail(req, res, 409, 'proReqPending');
  const note = clean(req.body && req.body.note, 500);
  const id = db.prepare("INSERT INTO pro_requests(user_id,note,status) VALUES(?,?,'pending')").run(req.user.id, note).lastInsertRowid;
  notifyAdmin('Yeni Pro talebi', [
    `Kullanıcı: ${req.user.username} (${req.user.email})`,
    `Ödeme notu: ${note || 'Belirtilmedi'}`,
    `Talep No: #${id}`
  ]);
  await pushAdmins({ title: 'Yeni Pro talebi', body: `${req.user.username}: ${note || 'not yok'}`, url: '/admin/' });
  res.status(201).json({ request: proReqOf(req.user.id) });
});

// ---------- Sayfalar ve hata yönetimi ----------
app.use('/api', (req, res) => fail(req, res, 404, 'notFound'));
app.get(['/admin', '/admin/*path'], (req, res) => res.sendFile(path.join(__dirname, 'admin', 'index.html')));
app.get(['/pro', '/pro/*path'], (req, res) => res.sendFile(path.join(__dirname, 'user', 'pro', 'index.html')));
app.get('*path', (req, res) => res.sendFile(path.join(__dirname, 'user', 'free', 'index.html')));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.parse.failed') return fail(req, res, 400, 'badJson');
  console.error('[hata]', err && err.message);
  fail(req, res, 500, 'serverError');
});

setInterval(() => { try { expireOld(); } catch (e) { console.error('[expire]', e.message); } }, 60_000).unref();
try { expireOld(); } catch {}
// Randevu hatırlatmaları: açılıştan kısa süre sonra ve her dakika kontrol et
const reminderTick = () => sendReminders().catch(e => console.error('[reminder]', e.message));
setTimeout(reminderTick, 12_000).unref();
setInterval(reminderTick, 60_000).unref();

// Doğrulanmayan eski hesapları ve süresi geçen kodları temizle (veri tabanı şişmesin)
setInterval(() => {
  try {
    db.prepare("DELETE FROM users WHERE email_verified=0 AND created_at < datetime('now','-1 day')").run();
    db.prepare("DELETE FROM email_codes WHERE used=1 AND created_at < ?").run(new Date(Date.now() - 86_400_000).toISOString());
  } catch (e) { console.error('[temizlik]', e.message); }
}, 30 * 60_000).unref();

app.listen(PORT, () => {
  console.log(`Zevron AI ${PORT} portunda çalışıyor.`);
  if (process.env.RENDER && !persistentStorage) console.warn('[uyarı] Render Free diski geçicidir: SQLite verileri her deploy/yeniden başlatmada sıfırlanır. Kalıcı disk kullanıyorsan DATA_PERSISTENT=true ekle.');
  if (process.env.RENDER && mailer.provider === 'smtp') console.warn('[uyarı] Render Free SMTP portlarını (25/465/587) engeller; e-posta için BREVO_API_KEY kullan veya ücretli plana geç.');
  if (!mailer.enabled) console.warn('[uyarı] E-posta servisi tanımlı değil: kayıt 503 döner.');
});
