const fs = require('fs');
const path = require('path');
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
// dist/: admin/ (yönetici), user/pro/ (Zevron AI Pro), user/free/ (Zevron AI klasik)
for (const dir of ['admin', 'user']) {
  fs.cpSync(path.join(__dirname, '..', dir), path.join(__dirname, '..', 'dist', dir), { recursive: true });
}
console.log('Static assets copied to dist/.');