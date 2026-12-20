'use strict';
// Oyun kataloğu: şema, FTS5 arama, içe aktarma (JSON/CSV). Katalog sistem verisidir, kullanıcı verisi değildir.
const fs = require('fs');
const path = require('path');

const CATEGORIES = [
  ['fps', 'FPS'], ['moba', 'MOBA'], ['strateji', 'Strateji'], ['kart', 'Kart'], ['sandbox', 'Sandbox'],
  ['hayatta-kalma', 'Hayatta Kalma'], ['yaris', 'Yarış'], ['mmorpg', 'MMORPG'], ['rpg', 'RPG'], ['aksiyon', 'Aksiyon'],
  ['dovus', 'Dövüş'], ['spor', 'Spor'], ['korku', 'Korku'], ['parti', 'Parti'], ['bulmaca', 'Bulmaca'],
  ['ritim', 'Ritim'], ['simulasyon', 'Simülasyon'], ['mobil', 'Mobil']
];
const PLATFORMS = ['pc', 'mobile', 'console', 'crossplay'];
const SORTS = ['name', 'popular', 'new', 'relevance'];
const SEED_FILE = path.join(__dirname, '..', 'data', 'games.seed.json');

function slugify(s) {
  return String(s || '').replace(/&/g, ' and ').toLocaleLowerCase('tr').replace(/ı/g, 'i')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}
const bool = v => v === true || /^(1|true|yes|evet|y)$/i.test(String(v ?? '').trim());
// Türkçe I/İ/ı karışıklığını gider: hepsi 'i' olur (arama ve kayıt aynı kuralı kullanır)
const lower = s => String(s || '').replace(/[İIı]/g, 'i').toLowerCase();

function initCatalog(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS game_categories (
 slug TEXT PRIMARY KEY, name TEXT NOT NULL, order_index INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS games (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
 category TEXT NOT NULL DEFAULT 'diger', icon TEXT, needs_id INTEGER NOT NULL DEFAULT 0,
 id_label TEXT NOT NULL DEFAULT 'Oyun içi kullanıcı adı', platform TEXT NOT NULL DEFAULT 'pc',
 aliases TEXT NOT NULL DEFAULT '', search_text TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_games_name ON games(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_games_category ON games(category);
CREATE INDEX IF NOT EXISTS idx_games_platform ON games(platform);
CREATE VIRTUAL TABLE IF NOT EXISTS games_fts USING fts5(
 search_text, content='games', content_rowid='id', tokenize='unicode61 remove_diacritics 2', prefix='2 3'
);
CREATE TRIGGER IF NOT EXISTS games_ai AFTER INSERT ON games BEGIN
 INSERT INTO games_fts(rowid, search_text) VALUES (new.id, new.search_text);
END;
CREATE TRIGGER IF NOT EXISTS games_ad AFTER DELETE ON games BEGIN
 INSERT INTO games_fts(games_fts, rowid, search_text) VALUES ('delete', old.id, old.search_text);
END;
CREATE TRIGGER IF NOT EXISTS games_au AFTER UPDATE ON games BEGIN
 INSERT INTO games_fts(games_fts, rowid, search_text) VALUES ('delete', old.id, old.search_text);
 INSERT INTO games_fts(rowid, search_text) VALUES (new.id, new.search_text);
END;
`);
  const ins = db.prepare('INSERT OR IGNORE INTO game_categories(slug,name,order_index) VALUES(?,?,?)');
  CATEGORIES.forEach(([slug, name], i) => ins.run(slug, name, i + 1));
}

const categoryMap = db => new Map(db.prepare('SELECT slug,name FROM game_categories').all().map(r => [r.slug, r.name]));

// Ham satırı doğrula/normalleştir. catMap: slug->ad (yeni kategori eklenirse güncellenir)
function normalizeGame(raw, catMap, newCats) {
  const name = String(raw.name ?? '').trim().slice(0, 120);
  if (!name) return { error: 'name boş' };
  const slug = slugify(raw.slug || name);
  if (!slug) return { error: 'slug üretilemedi' };
  const catName = String(raw.category ?? '').trim().slice(0, 40) || 'Diğer';
  let catSlug = slugify(catName) || 'diger';
  if (!catMap.has(catSlug)) { catMap.set(catSlug, catName); newCats.set(catSlug, catName); }
  let icon = raw.icon == null ? '' : String(raw.icon).trim();
  icon = /^https?:\/\/\S+$/i.test(icon) && icon.length <= 500 ? icon : null;
  const needsId = bool(raw.needsId ?? raw.needs_id);
  const idLabel = String(raw.idLabel ?? raw.id_label ?? '').trim().slice(0, 80) || (needsId ? 'Oyuncu ID' : 'Oyun içi kullanıcı adı');
  const pf = lower(raw.platform).trim();
  const platform = PLATFORMS.includes(pf) ? pf : 'pc';
  const aliases = (Array.isArray(raw.aliases) ? raw.aliases : String(raw.aliases ?? '').split('|')).map(a => String(a).trim()).filter(Boolean).join('|').slice(0, 300);
  const search = lower(`${name} ${aliases.replace(/\|/g, ' ')} ${catMap.get(catSlug)}`).slice(0, 700);
  return { game: { name, slug, category: catSlug, icon, needsId: needsId ? 1 : 0, idLabel, platform, aliases, search } };
}

// rows: ham nesne dizisi. opts.update: aynı slug varsa güncelle (varsayılan true)
function importGames(db, rows, opts = {}) {
  const update = opts.update !== false;
  const catMap = categoryMap(db);
  const getBySlug = db.prepare('SELECT id FROM games WHERE slug=?');
  const insert = db.prepare('INSERT INTO games(name,slug,category,icon,needs_id,id_label,platform,aliases,search_text) VALUES(?,?,?,?,?,?,?,?,?)');
  const upd = db.prepare('UPDATE games SET name=?,category=?,icon=?,needs_id=?,id_label=?,platform=?,aliases=?,search_text=? WHERE id=?');
  const addCat = db.prepare('INSERT OR IGNORE INTO game_categories(slug,name,order_index) VALUES(?,?,(SELECT COALESCE(MAX(order_index),0)+1 FROM game_categories))');
  const res = { inserted: 0, updated: 0, skipped: 0, invalid: 0, errors: [] };
  db.transaction(() => {
    rows.forEach((raw, i) => {
      const newCats = new Map();
      const n = raw && typeof raw === 'object' ? normalizeGame(raw, catMap, newCats) : { error: 'geçersiz satır' };
      if (n.error) { res.invalid++; if (res.errors.length < 20) res.errors.push(`#${i + 1}: ${n.error}`); return; }
      for (const [s, nm] of newCats) addCat.run(s, nm);
      const g = n.game, ex = getBySlug.get(g.slug);
      if (!ex) { insert.run(g.name, g.slug, g.category, g.icon, g.needsId, g.idLabel, g.platform, g.aliases, g.search); res.inserted++; }
      else if (update) { upd.run(g.name, g.category, g.icon, g.needsId, g.idLabel, g.platform, g.aliases, g.search, ex.id); res.updated++; }
      else res.skipped++;
    });
  })();
  return res;
}

// Basit RFC4180 CSV ayrıştırıcı (tırnaklı alanlar, ; veya , ayracı)
function parseCsv(text) {
  text = String(text).replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = firstLine.includes(',') || !firstLine.includes(';') ? ',' : ';';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
// Girdi: dizi | {games:[...]} | {csv:"..."} | JSON metni | CSV metni
function parseInput(input) {
  if (Array.isArray(input)) return input;
  if (input && typeof input === 'object') {
    if (Array.isArray(input.games)) return input.games;
    if (typeof input.csv === 'string') return parseCsv(input.csv);
    return [];
  }
  const text = String(input || '').trim();
  if (text.startsWith('[') || text.startsWith('{')) return parseInput(JSON.parse(text));
  return parseCsv(text);
}

function seedFromFile(db, file = SEED_FILE) {
  if (!fs.existsSync(file)) return null;
  return importGames(db, JSON.parse(fs.readFileSync(file, 'utf8')), { update: false });
}
// Tablo boşsa seed + data/games.extra*.json|csv dosyalarını yükle (Render Free'de her açılışta katalog hazır olsun)
function autoLoad(db) {
  if (db.prepare('SELECT COUNT(*) c FROM games').get().c > 0) return null;
  const out = { seed: seedFromFile(db), extra: [] };
  const dir = path.dirname(SEED_FILE);
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir).filter(f => /^games\.extra.*\.(json|csv)$/i.test(f)).sort()) {
      try { out.extra.push({ file: f, ...importGames(db, parseInput(fs.readFileSync(path.join(dir, f), 'utf8')), { update: false }) }); }
      catch (e) { out.extra.push({ file: f, error: e.message }); }
    }
  }
  return out;
}

const pub = r => ({ id: r.id, name: r.name, slug: r.slug, category: r.category, categoryName: r.category_name || r.category, icon: r.icon || null, needsId: !!r.needs_id, idLabel: r.id_label, platform: r.platform });
const adminPub = r => ({ ...pub(r), aliases: r.aliases ? r.aliases.split('|') : [] });

// Sıralama puanlaması (relevance): ad/alias/slug eşleşmelerine göre ağırlıklı puan.
// Amaç: "valo" → VALORANT ilk sırada; "cs2" → Counter-Strike 2; "gta" → Grand Theft Auto V.
function relevanceOrder(tokens, useFts) {
  const qn = tokens.join(' '), qs = tokens.join('-');
  const esc = s => s.replace(/[\\%_]/g, m => '\\' + m);
  const nameFold = "lower(replace(replace(replace(g.name,'İ','i'),'I','i'),'ı','i'))";
  const aliasFold = "lower(COALESCE(g.aliases,''))";
  const parts = [], params = [];
  const add = (expr, ...vals) => { parts.push(expr); params.push(...vals); };
  add(`CASE WHEN ${nameFold} = ? THEN 100000 ELSE 0 END`, qn);                                // tam ad
  add(`CASE WHEN ('|' || ${aliasFold} || '|') LIKE ? ESCAPE '\\' THEN 60000 ELSE 0 END`, `%|${esc(qn)}|%`); // tam alias
  add(`CASE WHEN g.slug = ? THEN 50000 ELSE 0 END`, qs);                                      // tam slug
  add(`CASE WHEN ${nameFold} LIKE ? ESCAPE '\\' THEN 30000 ELSE 0 END`, `${esc(qn)}%`);       // ad, sorguyla başlıyor
  add(`CASE WHEN g.slug LIKE ? ESCAPE '\\' THEN 25000 ELSE 0 END`, `${esc(qs)}%`);            // slug, sorguyla başlıyor
  // Ad zaten sorguyla başlıyorsa alias ek puanı verilmez (ör. "Minecraft" ile "Minecraft: Java Edition" eşit kalsın)
  add(`CASE WHEN ('|' || ${aliasFold} || '|') LIKE ? ESCAPE '\\' AND ${nameFold} NOT LIKE ? ESCAPE '\\' THEN 15000 ELSE 0 END`, `%|${esc(qn)}%`, `${esc(qn)}%`); // alias, sorguyla başlıyor
  add(`CASE WHEN ${nameFold} LIKE ? ESCAPE '\\' THEN 5000 ELSE 0 END`, `%${esc(qn)}%`);        // ad içinde geçiyor
  add(`CASE WHEN g.slug LIKE ? ESCAPE '\\' THEN 4000 ELSE 0 END`, `%${esc(qs)}%`);             // slug içinde geçiyor
  add(`CASE WHEN ${aliasFold} LIKE ? ESCAPE '\\' AND ${nameFold} NOT LIKE ? ESCAPE '\\' THEN 2000 ELSE 0 END`, `%${esc(qn)}%`, `${esc(qn)}%`); // alias içinde geçiyor
  // Eşit puanda kısa ad önce gelir ("Minecraft" > "Minecraft: Java Edition"), sonra bm25, sonra id
  return { sql: `(${parts.join(' + ')}) DESC, length(g.name) ASC, ${useFts ? 'bm25(games_fts) ASC, ' : ''}g.id ASC`, params };
}

// Arama: FTS5 MATCH (önek) + boşsa LIKE yedeği. Sayfalı.
function searchGames(db, { q = '', category = '', platform = '', page = 1, limit = 30, sort = 'name' } = {}, admin = false) {
  limit = Math.max(1, Math.min(50, Number(limit) || 30));
  page = Math.max(1, Number(page) || 1);
  const tokens = (lower(q).match(/[\p{L}\p{N}]+/gu) || []).slice(0, 6);
  const filters = []; const fp = [];
  if (category) { filters.push('g.category=?'); fp.push(slugify(category)); }
  if (PLATFORMS.includes(platform)) { filters.push('g.platform=?'); fp.push(platform); }
  const where = filters.length ? ' AND ' + filters.join(' AND ') : '';
  const orderBase = { name: 'g.name COLLATE NOCASE ASC, g.id ASC', popular: 'g.id ASC', new: 'g.id DESC', relevance: 'g.id ASC' };
  const run = (fromSql, cond, params, order, orderParams = []) => {
    const total = db.prepare(`SELECT COUNT(*) c ${fromSql} WHERE ${cond}${where}`).get(...params, ...fp).c;
    const rows = db.prepare(`SELECT g.*, c.name AS category_name ${fromSql} WHERE ${cond}${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...params, ...fp, ...orderParams, limit, (page - 1) * limit);
    return { total, rows };
  };
  const from = 'FROM games g LEFT JOIN game_categories c ON c.slug=g.category';
  const ord = SORTS.includes(sort) ? sort : 'name';
  let out = null;
  if (tokens.length) {
    const match = tokens.map(t => `"${t}"*`).join(' ');
    const rel = ord === 'relevance' ? relevanceOrder(tokens, true) : null;
    try {
      out = run('FROM games_fts f JOIN games g ON g.id=f.rowid LEFT JOIN game_categories c ON c.slug=g.category', 'games_fts MATCH ?', [match],
        rel ? rel.sql : orderBase[ord], rel ? rel.params : []);
    } catch { out = null; }
    if (!out || out.total === 0) {
      const like = '%' + lower(q).trim().replace(/[\\%_]/g, m => '\\' + m) + '%';
      const relLike = ord === 'relevance' ? relevanceOrder(tokens, false) : null;
      out = run(from, "g.search_text LIKE ? ESCAPE '\\'", [like],
        relLike ? relLike.sql : orderBase[ord], relLike ? relLike.params : []);
    }
  } else out = run(from, '1=1', [], orderBase[ord === 'relevance' ? 'popular' : ord]);
  const map = admin ? adminPub : pub;
  return { items: out.rows.map(map), total: out.total, page, limit, pages: Math.max(1, Math.ceil(out.total / limit)) };
}
function getGame(db, slug, admin = false) {
  const r = db.prepare('SELECT g.*, c.name AS category_name FROM games g LEFT JOIN game_categories c ON c.slug=g.category WHERE g.slug=?').get(String(slug || '').toLowerCase());
  return r ? (admin ? adminPub : pub)(r) : null;
}

function saveNewCats(db, newCats) {
  const addCat = db.prepare('INSERT OR IGNORE INTO game_categories(slug,name,order_index) VALUES(?,?,(SELECT COALESCE(MAX(order_index),0)+1 FROM game_categories))');
  for (const [s, nm] of newCats) addCat.run(s, nm);
}
// Admin: tek oyun ekle. Dönüş: {error} | {game}
function createGame(db, body) {
  const newCats = new Map();
  const n = normalizeGame(body || {}, categoryMap(db), newCats);
  if (n.error) return { error: 'invalid' };
  const g = n.game;
  if (db.prepare('SELECT 1 FROM games WHERE slug=?').get(g.slug)) return { error: 'dup' };
  saveNewCats(db, newCats);
  db.prepare('INSERT INTO games(name,slug,category,icon,needs_id,id_label,platform,aliases,search_text) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(g.name, g.slug, g.category, g.icon, g.needsId, g.idLabel, g.platform, g.aliases, g.search);
  return { game: getGame(db, g.slug, true) };
}
// Admin: oyunu kısmen güncelle (gönderilmeyen alanlar korunur)
function updateGame(db, id, body) {
  const ex = db.prepare('SELECT * FROM games WHERE id=?').get(id);
  if (!ex) return { error: 'notfound' };
  body = body || {};
  const has = k => Object.prototype.hasOwnProperty.call(body, k);
  const merged = {
    name: has('name') ? body.name : ex.name, slug: has('slug') && String(body.slug).trim() ? body.slug : ex.slug,
    category: has('category') ? body.category : ex.category, icon: has('icon') ? body.icon : ex.icon,
    needsId: has('needsId') ? body.needsId : !!ex.needs_id, idLabel: has('idLabel') ? body.idLabel : ex.id_label,
    platform: has('platform') ? body.platform : ex.platform, aliases: has('aliases') ? body.aliases : ex.aliases
  };
  const newCats = new Map();
  const n = normalizeGame(merged, categoryMap(db), newCats);
  if (n.error) return { error: 'invalid' };
  const g = n.game;
  if (g.slug !== ex.slug && db.prepare('SELECT 1 FROM games WHERE slug=? AND id<>?').get(g.slug, id)) return { error: 'dup' };
  saveNewCats(db, newCats);
  db.prepare('UPDATE games SET name=?,slug=?,category=?,icon=?,needs_id=?,id_label=?,platform=?,aliases=?,search_text=? WHERE id=?')
    .run(g.name, g.slug, g.category, g.icon, g.needsId, g.idLabel, g.platform, g.aliases, g.search, id);
  return { game: getGame(db, g.slug, true) };
}
function listCategories(db) {
  const counts = new Map(db.prepare('SELECT category, COUNT(*) c FROM games GROUP BY category').all().map(r => [r.category, r.c]));
  return db.prepare('SELECT slug,name FROM game_categories ORDER BY order_index, name').all().map(r => ({ ...r, count: counts.get(r.slug) || 0 }));
}

module.exports = { fold: lower, createGame, updateGame, listCategories, CATEGORIES, PLATFORMS, slugify, initCatalog, normalizeGame, importGames, parseCsv, parseInput, seedFromFile, autoLoad, searchGames, getGame, categoryMap, SEED_FILE };
