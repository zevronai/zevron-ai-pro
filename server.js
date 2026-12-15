require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const AppleStrategy = require('passport-apple');
const OpenAI = require('openai');
const webpush = require('web-push');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_KEY = process.env.ADMIN_KEY;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET must be set to a random value of at least 32 characters.');
  process.exit(1);
}
if (!ADMIN_KEY || ADMIN_KEY.length < 24) {
  console.error('ADMIN_KEY must be set to a private value of at least 24 characters.');
  process.exit(1);
}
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
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS appointments (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 game TEXT NOT NULL, requested_text TEXT NOT NULL, start_at TEXT, end_at TEXT,
 status TEXT NOT NULL DEFAULT 'pending', admin_reply TEXT DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 appointment_id INTEGER REFERENCES appointments(id), sender TEXT NOT NULL,
 body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, endpoint TEXT NOT NULL UNIQUE, subscription_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS email_codes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 email TEXT NOT NULL,
 username TEXT NOT NULL,
 code_hash TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 used INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start_at);
CREATE INDEX IF NOT EXISTS idx_msg_user ON messages(user_id, id);
CREATE INDEX IF NOT EXISTS idx_code_user ON email_codes(user_id, used);
CREATE INDEX IF NOT EXISTS idx_code_email ON email_codes(email, used);
`);
try { db.prepare('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0').run(); } catch {}
try { db.prepare('ALTER TABLE email_codes ADD COLUMN username TEXT NOT NULL DEFAULT \'\'').run(); } catch {}

const nodemailerTransporter = (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    })
  : null;

const openai = process.env.AI_API_KEY ? new OpenAI({ apiKey: process.env.AI_API_KEY }) : null;
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
    process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
}
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CORS_ORIGIN === '*' ? true : (process.env.CORS_ORIGIN || BASE_URL).split(','), credentials: true }));
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
app.use(passport.initialize());
app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));
const authLimiter = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
app.use(express.static(path.join(__dirname, 'public')));
app.use('/admin-app', express.static(path.join(__dirname, 'admin-app')));

const clients = new Set();
function emit(event, data) {
  const packet = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    const target = data && (data.user_id || data.userId);
    if (target && Number(target) !== Number(client.userId)) continue;
    client.res.write(packet);
  }
}
function tokenFor(user) { return jwt.sign({ id: user.id, role: 'user' }, JWT_SECRET, { expiresIn: '30d' }); }
function auth(req, res, next) {
  try {
    const raw = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const decoded = jwt.verify(raw, JWT_SECRET);
    if (decoded.role !== 'user') throw new Error('role');
    req.user = db.prepare('SELECT id, username, email, discord_id, avatar, email_verified FROM users WHERE id=?').get(decoded.id);
    if (!req.user) throw new Error('user');
    if (req.user.email_verified === 0) throw new Error('unverified');
    next();
  } catch { res.status(401).json({ error: 'Oturum geçersiz veya süresi dolmuş.' }); }
}
function admin(req, res, next) {
  const supplied = req.headers['x-admin-key'];
  if (typeof supplied !== 'string' || !crypto.timingSafeEqual(
    Buffer.from(crypto.createHash('sha256').update(supplied).digest()),
    Buffer.from(crypto.createHash('sha256').update(ADMIN_KEY).digest())
  )) return res.status(401).json({ error: 'Yönetici anahtarı geçersiz.' });
  next();
}
function clean(v, max=500) { return String(v ?? '').trim().slice(0,max); }
function makeUserToken(user) { return { token: tokenFor(user), user: { id:user.id, username:user.username, email:user.email, discord_id:user.discord_id, avatar:user.avatar } }; }
function hashCode(code) { return crypto.createHash('sha256').update(String(code) + JWT_SECRET).digest('hex'); }
function passwordStrength(pw) {
  let score = 0;
  if (pw.length >= 10) score++;
  if (pw.length >= 14) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return score;
}
function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10 || pw.length > 128)
    return 'Şifre en az 10, en fazla 128 karakter olmalı.';
  if (passwordStrength(pw) < 3)
    return 'Şifre çok zayıf. En az 3 farklı tür kullan (küçük/büyük harf, rakam, özel karakter) veya daha uzun yap.';
  return null;
}
async function sendVerificationEmail(to, code) {
  await nodemailerTransporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: 'Zevron AI — E-posta doğrulama kodun',
    text: `Zevron AI doğrulama kodun: ${code}\n\nKod 10 dakika geçerlidir ve TEK KULLANIMLIKTIR.\nBu kodu başkasıyla paylaşma.`,
    html: `<div style="font-family:sans-serif"><p>Zevron AI doğrulama kodun:</p><h2 style="letter-spacing:6px">${code}</h2><p>Kod 10 dakika geçerlidir ve <b>tek kullanımlıktır</b>.</p></div>`
  });
}
async function issueCode(userId, email, username) {
  db.prepare('UPDATE email_codes SET used=1 WHERE user_id=? AND used=0').run(userId);
  const code = crypto.randomInt(100000, 1000000).toString();
  db.prepare('INSERT INTO email_codes(user_id,email,username,code_hash,expires_at) VALUES(?,?,?,?,datetime("now","+10 minutes"))')
    .run(userId, email, username, hashCode(code));
  await sendVerificationEmail(email, code);
}

const GAME_RULES = {
  'Valorant': { needsId: true },
  'CS2': { needsId: true },
  'League of Legends': { needsId: true },
  'Minecraft': { needsId: false },
  'Roblox': { needsId: false },
  'Fortnite': { needsId: false },
  'Apex Legends': { needsId: false },
  'GTA V': { needsId: false }
};

app.get('/api/health', (req,res) => res.json({ ok:true, database:'sqlite', ai:!!openai, googleOAuth:!!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET), appleOAuth:false, push:!!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), smtp:!!nodemailerTransporter }));

app.post('/api/auth/register', authLimiter, async (req,res) => {
  const username=clean(req.body.username,32), email=clean(req.body.email,254).toLowerCase(), password=String(req.body.password||'');
  if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username))
    return res.status(400).json({error:'Kullanıcı adı 3-32 karakter olmalı (harf, rakam, _ veya -).'});
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return res.status(400).json({error:'Geçerli bir e-posta adresi gir.'});
  const pwErr = validatePassword(password);
  if (pwErr) return res.status(400).json({error: pwErr});
  try {
    const hash=await bcrypt.hash(password,12);
    if (!nodemailerTransporter) {
      const info=db.prepare('INSERT INTO users(username,email,password_hash,discord_id,avatar,email_verified) VALUES(?,?,?,?,?,1)')
        .run(username,email,hash,clean(req.body.discordId,80),clean(req.body.avatar,500));
      const user=db.prepare('SELECT id,username,email,discord_id,avatar FROM users WHERE id=?').get(info.lastInsertRowid);
      return res.status(201).json(makeUserToken(user));
    }
    const info=db.prepare('INSERT INTO users(username,email,password_hash,discord_id,avatar,email_verified) VALUES(?,?,?,?,?,0)')
      .run(username,email,hash,clean(req.body.discordId,80),clean(req.body.avatar,500));
    await issueCode(info.lastInsertRowid, email, username);
    res.status(201).json({ requiresVerification: true, email, username });
  } catch(e) {
    const msg = String(e.message || '');
    if (msg.includes('users.email')) return res.status(409).json({error:'Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.'});
    if (msg.includes('users.username')) return res.status(409).json({error:'Bu kullanıcı adı alınmış. Başka bir ad seç.'});
    res.status(409).json({error:'Bu kullanıcı adı veya e-posta zaten kayıtlı.'});
  }
});

app.post('/api/auth/verify-email', authLimiter, async (req,res) => {
  const email=clean(req.body.email,254).toLowerCase(), code=clean(req.body.code,6), username=clean(req.body.username,32);
  if (!/^\d{6}$/.test(code)) return res.status(400).json({error:'Kod 6 haneli olmalı.'});
  const user=db.prepare('SELECT * FROM users WHERE email=? AND username=? AND email_verified=0').get(email, username);
  if(!user) return res.status(400).json({error:'Kod geçersiz veya bilgiler eşleşmiyor.'});
  const row=db.prepare('SELECT * FROM email_codes WHERE user_id=? AND email=? AND username=? AND used=0 ORDER BY id DESC LIMIT 1').get(user.id, email, username);
  if(!row) return res.status(400).json({error:'Kod geçersiz veya süresi dolmuş.'});
  if(row.attempts>=5) {
    db.prepare('UPDATE email_codes SET used=1 WHERE id=?').run(row.id);
    return res.status(429).json({error:'Çok fazla yanlış deneme. Lütfen yeni kod isteyin.'});
  }
  if(new Date(row.expires_at).getTime()<Date.now()){
    db.prepare('UPDATE email_codes SET used=1 WHERE id=?').run(row.id);
    return res.status(400).json({error:'Kodun süresi dolmuş. Lütfen yeni kod isteyin.'});
  }
  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(row.code_hash));
  if(!ok){
    db.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE id=?').run(row.id);
    return res.status(400).json({error:'Kod hatalı.'});
  }
  db.prepare('UPDATE email_codes SET used=1 WHERE user_id=? AND used=0').run(user.id);
  db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(user.id);
  const verifiedUser = db.prepare('SELECT id,username,email,discord_id,avatar FROM users WHERE id=?').get(user.id);
  res.json(makeUserToken(verifiedUser));
});

app.post('/api/auth/resend-code', authLimiter, async (req,res) => {
  if (!nodemailerTransporter) return res.status(503).json({ error: 'E-posta gönderimi yapılandırılmadı.' });
  const email=clean(req.body.email,254).toLowerCase(), username=clean(req.body.username,32);
  const user=db.prepare('SELECT * FROM users WHERE email=? AND username=? AND email_verified=0').get(email, username);
  if(!user) return res.status(400).json({error:'Bu bilgilerle doğrulama bekleyen hesap yok.'});
  const recent=db.prepare('SELECT id FROM email_codes WHERE user_id=? AND created_at > datetime("now","-60 seconds") LIMIT 1').get(user.id);
  if(recent) return res.status(429).json({error:'Yeni kod için 60 saniye bekleyin.'});
  await issueCode(user.id, email, username);
  res.json({ sent: true });
});

app.post('/api/auth/login', async (req,res) => {
  const email=clean(req.body.email,254).toLowerCase(), password=String(req.body.password||'');
  const row=db.prepare('SELECT * FROM users WHERE email=? AND provider=?').get(email,'local');
  if (!row || !row.password_hash || !(await bcrypt.compare(password,row.password_hash))) return res.status(401).json({error:'E-posta veya şifre hatalı.'});
  if (row.email_verified === 0) {
    return res.status(403).json({ error: 'E-posta doğrulanmadı. Lütfen e-postana gelen kodu gir.', requiresVerification: true, email, username: row.username });
  }
  res.json(makeUserToken({id:row.id,username:row.username,email:row.email,discord_id:row.discord_id,avatar:row.avatar}));
});
app.get('/api/me',auth,(req,res)=>res.json(req.user));
app.patch('/api/me',auth,(req,res)=>{
  const username=clean(req.body.username,32), discord=clean(req.body.discordId,80), avatar=clean(req.body.avatar,500);
  if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) return res.status(400).json({error:'Kullanıcı adı 3-32 karakter olmalı.'});
  try { db.prepare('UPDATE users SET username=?,discord_id=?,avatar=? WHERE id=?').run(username,discord,avatar,req.user.id); res.json(db.prepare('SELECT id,username,email,discord_id,avatar FROM users WHERE id=?').get(req.user.id)); }
  catch { res.status(409).json({error:'Bu kullanıcı adı kullanımda.'}); }
});

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use('google', new GoogleStrategy({ clientID:process.env.GOOGLE_CLIENT_ID, clientSecret:process.env.GOOGLE_CLIENT_SECRET, callbackURL:`${BASE_URL}/api/auth/google/callback` },
    async (access,refresh,profile,done)=>{
      try {
        const email=profile.emails?.[0]?.value?.toLowerCase(); if(!email) return done(new Error('Google hesabında e-posta paylaşımı yok.'));
        let u=db.prepare('SELECT * FROM users WHERE provider=? AND provider_id=?').get('google',profile.id);
        if(!u) {
          const existing=db.prepare('SELECT * FROM users WHERE email=?').get(email);
          if(existing) return done(null,existing);
          const username=`${(profile.displayName||'google_user').replace(/[^\p{L}\p{N}_-]/gu,'').slice(0,20)||'google_user'}_${crypto.randomBytes(3).toString('hex')}`;
          const info=db.prepare('INSERT INTO users(username,email,provider,provider_id,email_verified) VALUES(?,?,?,?,1)').run(username,email,'google',profile.id);
          u=db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
        }
        done(null,u);
      } catch(e){done(e);}
    }));
  app.get('/api/auth/google',passport.authenticate('google',{scope:['profile','email'],session:false}));
  app.get('/api/auth/google/callback',passport.authenticate('google',{session:false,failureRedirect:'/?oauth=failed'}),(req,res)=>{
    const t=tokenFor(req.user); res.redirect(`/?oauth_token=${encodeURIComponent(t)}`);
  });
} else {
  app.get('/api/auth/google',(req,res)=>res.status(503).json({error:'Google OAuth anahtarı henüz tanımlanmadı, lütfen aşağıdaki formdan giriş yapın.'}));
}
app.get('/api/auth/apple',(req,res)=>res.status(410).json({error:'Apple ile giriş desteklenmiyor.'}));

async function parseIntent(text) {
  if (openai) {
    try {
      const out=await openai.chat.completions.create({model:process.env.AI_MODEL||'gpt-4o-mini',temperature:0,response_format:{type:'json_object'},messages:[
        {role:'system',content:'Extract a gaming appointment. Return JSON only: {"game":"game name or empty","start_at":"ISO 8601 or null","end_at":"ISO 8601 or null"}. Use current date/time context. Never invent a date if not stated; infer only clear relative words such as tomorrow. If time is vague, return null.'},
        {role:'user',content:`Current time: ${new Date().toISOString()}\nMessage: ${text}`}
      ]});
      const j=JSON.parse(out.choices[0].message.content);
      return {game:clean(j.game,80),start_at:j.start_at||null,end_at:j.end_at||null};
    } catch(e) { console.error('AI parse fallback:',e.message); }
  }
  const games=['Valorant','CS2','Counter-Strike 2','Minecraft','Fortnite','League of Legends','LoL','GTA V','Rocket League','Apex Legends','PUBG','Roblox'];
  const lower=text.toLocaleLowerCase('tr');
  const game=games.find(g=>lower.includes(g.toLocaleLowerCase('tr'))) || '';
  const time=lower.match(/(?:saat\s*)?(\d{1,2})[.:](\d{2})/);
  const hourWord=lower.match(/(?:akşam|sabah|öğlen)\s*(\d{1,2})(?:\s*(?:-|ile|ve)\s*(\d{1,2}))?/);
  let start=null,end=null;
  if(time || hourWord) {
    const now=new Date(); let h=time?Number(time[1]):Number(hourWord[1]), m=time?Number(time[2]):0;
    if(!time && lower.includes('akşam') && h<12) h+=12;
    if(!time && lower.includes('öğlen') && h<12) h+=12;
    if(h<=23 && m<=59) {
      const d=new Date(now); d.setHours(h,m,0,0);
      if(lower.includes('yarın')) d.setDate(d.getDate()+1);
      else if(d<now && !lower.includes('bugün')) d.setDate(d.getDate()+1);
      start=d.toISOString();
      const endDate=new Date(d); endDate.setHours(endDate.getHours()+2); end=endDate.toISOString();
    }
  }
  return {game,start_at:start,end_at:end};
}
function overlap(start,end) {
  if(!start) return null;
  return db.prepare(`SELECT id FROM appointments WHERE status IN ('pending','approved') AND start_at IS NOT NULL AND datetime(start_at)<datetime(?) AND datetime(COALESCE(end_at,start_at,'9999-12-31'))>datetime(?) LIMIT 1`).get(end||new Date(new Date(start).getTime()+7200000).toISOString(),start);
}
async function pushAdmins(payload) {
  if(!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
  const subs=db.prepare('SELECT * FROM push_subscriptions').all();
  for(const s of subs) try { await webpush.sendNotification(JSON.parse(s.subscription_json),JSON.stringify(payload)); }
  catch(e){if(e.statusCode===404||e.statusCode===410) db.prepare('DELETE FROM push_subscriptions WHERE id=?').run(s.id);}
}

app.post('/api/appointments/book', auth, async (req,res) => {
  const game = clean(req.body.game, 60);
  const playerId = clean(req.body.player_id, 80);
  const note = clean(req.body.note, 300);
  const startAtRaw = clean(req.body.start_at, 40);
  if (!GAME_RULES[game]) return res.status(400).json({error:'Geçersiz oyun seçimi.'});
  if (GAME_RULES[game].needsId && !playerId) return res.status(400).json({error:'Bu oyun için oyuncu ID / kullanıcı adı zorunlu.'});
  if (!playerId) return res.status(400).json({error:'Oyuncu adı zorunlu.'});
  let start_at = null;
  if (startAtRaw) {
    const d = new Date(startAtRaw);
    if (isNaN(d.getTime())) return res.status(400).json({error:'Geçersiz tarih/saat.'});
    start_at = d.toISOString();
  }
  if (!start_at) return res.status(400).json({error:'Tarih ve saat zorunlu.'});
  const end_at = new Date(new Date(start_at).getTime() + 2*60*60*1000).toISOString();
  const requested_text = `${game} · ${playerId}${note ? ' · ' + note : ''}`;
  const conflict = overlap(start_at, end_at);
  const info = db.prepare('INSERT INTO appointments(user_id,game,requested_text,start_at,end_at,status) VALUES(?,?,?,?,?,?)')
    .run(req.user.id, game, requested_text, start_at, end_at, 'pending');
  const appointment = db.prepare(`SELECT a.*,u.username FROM appointments a JOIN users u ON u.id=a.user_id WHERE a.id=?`).get(info.lastInsertRowid);
  db.prepare('INSERT INTO messages(user_id,appointment_id,sender,body) VALUES(?,?,?,?)')
    .run(req.user.id, appointment.id, 'zevron', 'Davetin alındı. Zevron yanıt verdiğinde burada göreceksin.');
  emit('appointment', appointment);
  await pushAdmins({title:'Yeni oyun daveti', body:`${req.user.username}: ${game} (${playerId})`, appointmentId:appointment.id, url:'/admin-app/'});
  res.status(201).json({appointment, conflict:!!conflict});
});

app.post('/api/chat',auth,async(req,res)=>{
  const message=clean(req.body.message,1000); if(message.length<2) return res.status(400).json({error:'Mesaj çok kısa.'});
  db.prepare('INSERT INTO messages(user_id,sender,body) VALUES(?,?,?)').run(req.user.id,'user',message);
  const intent=await parseIntent(message);
  if(!intent.game) {
    const answer='Mesajını aldım. Bir oyun adı ve mümkünse gün/saat aralığı yazarsan randevu isteğini oluşturabilirim.';
    db.prepare('INSERT INTO messages(user_id,sender,body) VALUES(?,?,?)').run(req.user.id,'zevron',answer);
    return res.json({appointment:null,reply:answer});
  }
  const conflict=overlap(intent.start_at,intent.end_at);
  const info=db.prepare('INSERT INTO appointments(user_id,game,requested_text,start_at,end_at,status) VALUES(?,?,?,?,?,?)')
    .run(req.user.id,intent.game,message,intent.start_at,intent.end_at,'pending');
  const appointment=db.prepare(`SELECT a.*,u.username FROM appointments a JOIN users u ON u.id=a.user_id WHERE a.id=?`).get(info.lastInsertRowid);
  const reply=conflict?'İstek kaydedildi. Bu zaman aralığında başka bir randevu bulunduğu için yönetici çakışmayı inceleyecek.':'Randevu isteğin beklemeye alındı. Zevron yanıt verdiğinde burada canlı göreceksin.';
  db.prepare('INSERT INTO messages(user_id,appointment_id,sender,body) VALUES(?,?,?,?)').run(req.user.id,appointment.id,'zevron',reply);
  emit('appointment',appointment);
  await pushAdmins({title:'Yeni oyun randevusu',body:`${req.user.username}: ${intent.game}`,appointmentId:appointment.id,url:'/admin-app/'});
  res.status(201).json({appointment,reply,conflict:!!conflict});
});
app.get('/api/appointments',auth,(req,res)=>res.json(db.prepare(`SELECT id,game,requested_text,start_at,end_at,status,admin_reply,created_at,updated_at FROM appointments WHERE user_id=? ORDER BY id DESC LIMIT 100`).all(req.user.id)));
app.get('/api/messages',auth,(req,res)=>res.json(db.prepare('SELECT id,appointment_id,sender,body,created_at FROM messages WHERE user_id=? ORDER BY id DESC LIMIT 100').all(req.user.id).reverse()));
app.post('/api/events-token',(req,res)=>{
  try { const raw=(req.headers.authorization||'').replace(/^Bearer\s+/i,''); const p=jwt.verify(raw,JWT_SECRET); if(p.role!=='user') throw 0; return res.json({eventToken:jwt.sign({id:p.id,role:'events'},JWT_SECRET,{expiresIn:'2m'})}); } catch { return res.status(401).json({error:'Oturum geçersiz.'}); }
});
app.get('/api/events',(req,res)=>{
  const raw=req.query.token || (req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  let eventUser;
  try {eventUser=jwt.verify(raw,JWT_SECRET); if(!['user','events'].includes(eventUser.role)) throw 0;}catch{return res.status(401).end();}
  res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});
  res.flushHeaders();res.write('event: ready\ndata: {}\n\n');const client={res,userId:eventUser.id};clients.add(client);
  const keep=setInterval(()=>res.write(': keepalive\n\n'),25000);
  req.on('close',()=>{clearInterval(keep);clients.delete(client);});
});
app.get('/api/admin/appointments',admin,(req,res)=>res.json(db.prepare(`SELECT a.*,u.username,u.email,u.discord_id,u.avatar FROM appointments a JOIN users u ON u.id=a.user_id ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END,a.id DESC LIMIT 200`).all()));
app.post('/api/admin/appointments/:id/reply',admin,(req,res)=>{
  const id=Number(req.params.id), status=['approved','rejected','pending'].includes(req.body.status)?req.body.status:'pending';
  const reply=clean(req.body.reply,1000); if(!reply) return res.status(400).json({error:'Yanıt boş olamaz.'});
  const ap=db.prepare('SELECT * FROM appointments WHERE id=?').get(id); if(!ap) return res.status(404).json({error:'Randevu bulunamadı.'});
  db.prepare('UPDATE appointments SET status=?,admin_reply=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(status,reply,id);
  db.prepare('INSERT INTO messages(user_id,appointment_id,sender,body) VALUES(?,?,?,?)').run(ap.user_id,id,'zevron',reply);
  const updated=db.prepare(`SELECT a.*,u.username FROM appointments a JOIN users u ON u.id=a.user_id WHERE a.id=?`).get(id);
  emit('appointment_update',updated);
  emit('message',{user_id:ap.user_id,appointment_id:id,sender:'zevron',body:reply});
  res.json(updated);
});
app.post('/api/admin/push-subscription',admin,(req,res)=>{
  const sub=req.body.subscription;
  if(!sub?.endpoint||!sub?.keys?.p256dh||!sub?.keys?.auth) return res.status(400).json({error:'Geçersiz push aboneliği.'});
  db.prepare('INSERT INTO push_subscriptions(endpoint,subscription_json) VALUES(?,?) ON CONFLICT(endpoint) DO UPDATE SET subscription_json=excluded.subscription_json').run(sub.endpoint,JSON.stringify(sub));
  res.json({ok:true});
});
app.get('/api/push/public-key',(req,res)=>res.json({key:process.env.VAPID_PUBLIC_KEY||null}));
app.get('/admin-app/',(req,res)=>res.sendFile(path.join(__dirname,'admin-app','index.html')));
app.get('/admin-app/*path',(req,res)=>res.sendFile(path.join(__dirname,'admin-app','index.html')));
app.get('*path',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Zevron AI listening on ${PORT}`));
