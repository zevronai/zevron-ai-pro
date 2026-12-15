# Zevron AI Pro

Gerçek kullanıcı kayıtları, oyun randevuları, ortak lobi, Zevron Admin PWA/Android kabuğu, isteğe bağlı OAuth/AI/Web Push ve GitHub Actions APK derlemesi.

## Önemli çalışma ilkeleri
- Veritabanına başlangıç/örnek kullanıcı veya randevu eklenmez. SQLite tabloları boş oluşturulur; kayıtlar gerçek form/sohbet etkileşimleriyle oluşur.
- Google, Apple, AI ve Web Push yalnızca gerçek sağlayıcı anahtarları girilirse etkinleşir. Anahtar yoksa OAuth uç noktaları açık hata döndürür.
- Zamanı belirsiz mesajlarda sistem kesin saat uydurmamaya çalışır; randevu saati `null` kalır. Dahili ayrıştırıcı bilinen oyun adlarını ve açık saat biçimlerini yakalar. Gerçek AI anahtarıyla daha geniş ayrıştırma kullanılabilir.
- `ADMIN_KEY` gizli tutulmalıdır. Admin uygulamasındaki bağlantı ekranına yalnızca Zevron'un özel cihazında girilmelidir. Anahtar tarayıcı/uygulama yerel depolamasında tutulur; kayıp/çalınma riskine karşı cihaz kilidi kullanın ve gerektiğinde anahtarı değiştirin.
- Bu depo, yayına hazır bir başlangıç uygulamasıdır; üretim öncesi HTTPS, yedekleme, gizlilik/çerez metinleri, e-posta doğrulama, hesap kurtarma, moderasyon ve güvenlik testi eklenmelidir.

## 1. Yerel kurulum
1. Node.js 20+ kurun.
2. Depoyu indirin ve proje kökünde `npm install` çalıştırın.
3. `.env.example` dosyasını `.env` olarak kopyalayın.
4. `JWT_SECRET` için en az 32, `ADMIN_KEY` için en az 24 karakterlik rastgele ve tahmin edilemez değerler girin.
5. `npm start` çalıştırın; site `http://localhost:3000` adresinde açılır.
6. Kalıcı SQLite dosyası varsayılan olarak `data/zevron.sqlite` konumunda oluşur. Barındırma ortamında kalıcı disk bağlayıp `DATABASE_PATH` değerini o diske yönlendirin.

## 2. Render / Railway
- GitHub deposu olarak yükleyin.
- Web Service oluşturun; Build Command: `npm install`; Start Command: `npm start`.
- Node 20+ seçin.
- Environment Variables bölümüne `.env.example` içindeki gerekli değişkenleri ekleyin. `BASE_URL` gerçek HTTPS adresiniz olmalı.
- SQLite için Render Persistent Disk veya Railway Volume bağlayın ve `DATABASE_PATH` değerini volume içindeki dosyaya ayarlayın. Kalıcı disk olmadan yeniden dağıtımda veriler kaybolabilir.
- `CORS_ORIGIN` değerini gerçek site origin'i olarak sınırlandırın (ör. `https://alanadiniz.com`). Varsayılan `*` kolay yerel deneme içindir; üretimde önerilmez.

## 3. Google / Apple OAuth
- Google Cloud Console'da OAuth Web Client oluşturup Authorized redirect URI olarak `https://SITENIZ/api/auth/google/callback` ekleyin. `GOOGLE_CLIENT_ID` ve `GOOGLE_CLIENT_SECRET` girin.
- Apple Developer hesabında Sign in with Apple Service ID, domain ve return URL tanımlayın. `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` değerlerini girin. Apple private key satır sonlarını barındırma sağlayıcısının secret alanına uygun biçimde girin.
- Anahtarlar tanımlı değilse OAuth butonu gerçek hesap üretmez; kullanıcıya formu kullanmasını söyleyen 503 yanıtı verir.

## 4. Zevron Admin
- Yönetim arayüzü `/admin-app/` yolundadır. Ortak kullanıcı sitesinde admin bağlantısı gösterilmez.
- Zevron kendi cihazında bu yolu açıp sunucu adresini ve `ADMIN_KEY` değerini kaydeder.
- Randevular arayüzde yenilenir; uygulama açıkken yeni bekleyen randevu için sesli uyarı verir. VAPID anahtarları kurulduğunda Web Push bildirimi de alınabilir.
- Tarayıcı bildirimi/arka plan push için HTTPS ve kullanıcı izni gerekir. Mobil işletim sistemi pil/izin politikaları teslimatı etkileyebilir.

### VAPID Web Push anahtarı
Bir kez `npx web-push generate-vapid-keys` komutunu çalıştırın (web-push bağımlılığı kurulu olmalı). Çıktıyı `VAPID_PUBLIC_KEY` ve `VAPID_PRIVATE_KEY` olarak ekleyin. `VAPID_SUBJECT` gerçek iletişim adresiniz olmalı.

## 5. GitHub'dan gerçek debug APK
1. Tüm proje dosyalarını GitHub deposunun köküne yükleyin; `package-lock.json` dosyasını da üretip commit edin (`npm install` sonrası).
2. `.github/workflows/build-apk.yml` her push'ta ve Actions içinden manuel başlatıldığında çalışır.
3. GitHub deposunda **Actions** sekmesine girip en son **Build Zevron Admin APK** çalışmasını açın.
4. **Artifacts** bölümündeki **Zevron-Admin** paketini indirin. İçinde `app-debug.apk` bulunur.
5. İsterseniz dosya adını indirdikten sonra `Zevron-Admin.apk` olarak değiştirebilirsiniz.

Workflow, JDK 17, Android SDK ve Capacitor Android projesini kurup `./gradlew assembleDebug` çalıştırır. Bu bir **debug APK**'dır; Play Store veya genel dağıtım için imzalı release APK/AAB değildir. Release imzalama için özel keystore ve GitHub Secrets ile ayrı workflow ekleyin.

## 6. PWA / PWABuilder
- Kullanıcı PWA: `/` ve `public/manifest.webmanifest`
- Admin PWA: `/admin-app/` ve `admin-app/manifest.webmanifest`
- HTTPS üzerinde manifest ve service worker yayınlanır. PWABuilder değerlendirmesi için gerçek alan adınızı girin.
- Uygulama ikonları henüz sağlanmadığı için manifestlerde ikon listesi boştur; mağaza kalitesi için 192x192 ve 512x512 PNG ikonları ekleyip manifestlere tanımlayın.

## 7. API özeti
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`, `PATCH /api/me`
- `POST /api/chat`, `GET /api/appointments`, `GET /api/messages`
- `GET /api/events` (SSE, Bearer token)
- `GET /api/admin/appointments`, `POST /api/admin/appointments/:id/reply`
- `POST /api/admin/push-subscription`, `GET /api/push/public-key`
- `GET /api/health`

## Güvenlik ve kapsam notları
- Admin key, uygulama ile sunucu arasında HTTPS üzerinden `X-Admin-Key` başlığıyla gönderilir. Bir mobil APK'ya gömülmüş ortak admin sırrı güvenli kabul edilmez; bu tasarımda sır kullanıcı tarafından özel cihazda girilir. Daha güçlü dağıtım için admin kullanıcı hesabı, cihaz bazlı token, MFA ve anahtar rotasyonu önerilir.
- Admin paneli şu an randevuları 5 saniyede bir yeniler; SSE/WebSocket yerine bu sürümde admin ekranı polling kullanır. Kullanıcı tarafında SSE uç noktası ve olay yayını altyapısı vardır. Sunucu örneği tek Node süreci varsayar; çoklu instance için Redis pub/sub gerekir.
- Kullanıcı SSE kimlik doğrulaması Authorization başlığıyla tasarlanmıştır; tarayıcı EventSource bu başlığı gönderemediğinden istemci entegrasyonunda kısa ömürlü event token köprüsü gerekir. Üretim öncesi bu köprüyü ekleyin veya WebSocket istemcisi kullanın.
- Bu paket derlenebilir APK otomasyonunu ve çalışan temel akışları içerir; "her altyapıda eksiksiz yayına hazır" garantisi verilemez. Gerçek alan adı, sağlayıcı anahtarları, kalıcı disk ve cihaz testleri gereklidir.
