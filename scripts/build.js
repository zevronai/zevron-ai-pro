const fs = require('fs');
const path = require('path');
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
for (const dir of ['public', 'admin-app']) {
  fs.cpSync(path.join(__dirname, '..', dir), path.join(__dirname, '..', 'dist', dir), { recursive: true });
}
console.log('Static assets copied to dist/.');