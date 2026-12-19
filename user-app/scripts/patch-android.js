// `npx cap add android` sonrası AndroidManifest.xml'e zevronrandevu://oauth derin bağlantısını ekler.
// Google girişi sistem tarayıcısında yapılır; sonuç bu bağlantıyla uygulamaya döner.
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
if (!fs.existsSync(file)) {
  console.error('AndroidManifest.xml bulunamadı. Önce "npx cap add android" çalıştır.');
  process.exit(1);
}
let xml = fs.readFileSync(file, 'utf8');
if (xml.includes('android:scheme="zevronrandevu"')) {
  console.log('Derin bağlantı zaten ekli.');
  process.exit(0);
}
const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="zevronrandevu" android:host="oauth" />
            </intent-filter>
`;
const idx = xml.indexOf('</activity>');
if (idx === -1) {
  console.error('MainActivity bulunamadı; manifest biçimi beklenenden farklı.');
  process.exit(1);
}
xml = xml.slice(0, idx) + filter + '        ' + xml.slice(idx);
fs.writeFileSync(file, xml);
console.log('AndroidManifest.xml: zevronrandevu://oauth derin bağlantısı eklendi.');
