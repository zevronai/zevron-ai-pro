// user/free (klasik) veya user/pro (Pro) içeriğini user-app/www/ içine kopyalar.
// Varsayılan: free. Pro APK için: APP=pro npm run prepare:www
const fs = require('fs');
const path = require('path');
const app = process.env.APP === 'pro' ? 'pro' : 'free';
const src = path.join(__dirname, '..', '..', 'user', app);
const dst = path.join(__dirname, '..', 'www');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error('index.html bulunamadı: ' + src);
  process.exit(1);
}
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log(`user/${app}/ -> user-app/www/ kopyalandı.`);
