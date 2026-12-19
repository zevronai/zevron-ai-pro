// public/ içeriğini user-app/www/ içine kopyalar (tek kaynak, iki çıktı: site + APK).
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', '..', 'public');
const dst = path.join(__dirname, '..', 'www');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('public/index.html bulunamadı: ' + src);
  process.exit(1);
}
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('public/ -> user-app/www/ kopyalandı.');
