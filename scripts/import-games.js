#!/usr/bin/env node
// Katalog içe aktarma: node scripts/import-games.js oyunlar.json|oyunlar.csv [--no-update]
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const catalog = require('../lib/catalog');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Kullanım: node scripts/import-games.js dosya.json|dosya.csv [--no-update]');
  process.exit(1);
}
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'zevron.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
catalog.initCatalog(db);
const rows = catalog.parseInput(fs.readFileSync(file, 'utf8'));
if (!rows.length) { console.error('Dosyada geçerli oyun satırı bulunamadı.'); process.exit(1); }
const r = catalog.importGames(db, rows, { update: !process.argv.includes('--no-update') });
console.log(`Eklendi: ${r.inserted}, güncellendi: ${r.updated}, atlandı: ${r.skipped}, geçersiz: ${r.invalid}`);
if (r.errors && r.errors.length) console.log('İlk hatalar:', r.errors.slice(0, 5));
db.close();
