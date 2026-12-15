# Zevron AI Pro

Gerçek kullanıcı kayıtları, oyun randevuları, ortak lobi, Zevron Admin PWA/Android kabuğu, e-posta doğrulama (OTP), isteğe bağlı Google OAuth/AI/Web Push ve GitHub Actions APK derlemesi.

## Önemli çalışma ilkeleri
- Veritabanına başlangıç/örnek kullanıcı veya randevu eklenmez. SQLite tabloları boş oluşturulur; kayıtlar gerçek form/sohbet etkileşimleriyle oluşur.
- Her kullanıcı kendi özel hesabına sahiptir. Aynı kullanıcı adı veya aynı e-posta ile ikinci bir hesap açılamaz (UNIQUE kısıtı).
- Kayıt sırasında e-posta doğrulama kodu (6 haneli, rastgele, tek kullanımlık, 10 dakika geçerli) gönderilir. Kod yalnızca o kullanıcıya ve o e-postaya bağlıdır; başkası kullanamaz, ikinci kez kullanılamaz.
- Şifreler bcrypt (12 round) ile hash'lenir. Zayıf şifreler reddedilir; güçlü şifre için en az 3 farklı karakter türü veya 14+ karakter önerilir.
- Google, AI ve Web Push yalnızca gerçek sağlayıcı anahtarları girilirse etkinleşir. Anahtar yoksa ilgili uç noktalar açık hata döndürür.
- Zamanı belirsiz mesajlarda sistem kesin saat uydurmamaya çalışır; randevu saati `null` kalır. Dahili ayrıştırıcı bilinen oyun adlarını ve açık saat biçimlerini yakalar. Gerçek AI anahtarıyla daha geniş ayrıştırma kullanılabilir.
- `ADMIN_KEY` gizli tutulmalıdır. Admin uygulamasındaki bağlantı ekranına yalnızca Zevron'un özel cihazında girilmelidir. Anahtar tarayıcı/uygulama yerel depolamasında tutulur; kayıp/çalınma riskine karşı cihaz kilidi kullanın ve gerektiğinde anahtarı değiştirin.

## 1. Yerel kurulum
1. Node.js 20+ kurun.
2. Depoyu indirin ve proje kökünde `npm install` çalıştırın.
3. `.env.example` dosyasını `.env` olarak kopyalayın.
4. `JWT_SECRET` için en az 32, `ADMIN_KEY` için en az 24 karakterlik rastgele ve tahmin edilemez değerler girin.
5. E-posta doğrulama için SMTP ayarlarını girin (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`). SMTP yoksa kayıt 503 döner.
6. `npm start` çalıştırın; site `http://localhost:3000` adresinde açılır.
7. Kalıcı SQLite dosyası varsayılan olarak `data/zevron.sqlite` konumunda oluşur. Barındırma ortamında kalıcı disk bağlayıp `DATABASE_PATH` değerini o diske yönlendirin.

## 2. Render / Railway
- GitHub deposu olarak yükleyin.
- Web Service oluşturun; Build Command: `npm install`; Start Command: `npm start`.
- Node 20+ seçin.
- Environment Variables bölümüne `.env.example` içindeki gerekli değişkenleri ekleyin. `BASE_URL` gerçek HTTPS adresiniz olmalı.
- E-posta OTP için SMTP değişkenlerini ekleyin. Gmail kullanıyorsanız normal şifre değil, **uygulama şifresi** (16 haneli) girmelisiniz.
- SQLite için Render Persistent Disk veya Railway Volume bağlayın ve `DATABASE_PATH` değerini volume içindeki dosyaya ayarlayın. Kalıcı disk olmadan yeniden dağıtımda veriler kaybolabilir.
- `CORS_ORIGIN` değerini gerçek site origin'i olarak sınırlandırın (ör. `https://alanadiniz.com`). Varsayılan `*` kolay yerel deneme içindir; üretimde önerilmez.

## 3. Google OAuth (isteğe bağlı)
- Google Cloud Console'da OAuth Web Client oluşturup Authorized redirect URI olarak `https://SITENIZ/api/auth/google/callback` ekleyin. `GOOGLE_CLIENT_ID` ve `GOOGLE_CLIENT_SECRET` girin.
- Anahtarlar tanımlı değilse Google butonu gerçek hesap üretmez; kullanıcıya formu kullanmasını söyleyen 503 yanıtı verir.
- Apple ile giriş bu sürümde desteklenmemektedir.

## 4. Zevron Admin (yalnızca Zevron'a özel)
- Yönetim arayüzü `/admin-app/` yolundadır ve **yalnızca Zevron'un özel kullanımı içindir**; başka hiçbir kullanıcıya açık değildir.
- Ortak kullanıcı sitesinde admin paneline dair hiçbir link, buton veya ipucu bulunmaz.
- Admin uygulamasındaki tüm istekler `X-Admin-Key` başlığıyla doğrulanır. Anahtar yoksa veya yanlışsa 401 döner; hiçbir veri sızmaz.
- Zevron kendi özel cihazında bu yolu açıp sunucu adresini ve `ADMIN_KEY` değerini kaydeder. Anahtar başkasıyla paylaşılmaz, ekran görüntüsüne alınmaz.
- Admin APK'sı yalnızca Zevron'un cihazına kurulur; başkasına dağıtılmaz.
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

Workflow, **JDK 21**, Android SDK ve Capacitor Android projesini kurup `./gradlew assembleDebug` çalıştırır. Bu bir **debug APK**'dır; Play Store veya genel dağıtım için imzalı release APK/AAB değildir. Release imzalama için özel keystore ve GitHub Secrets ile ayrı workflow ekleyin.

## 6. PWA / PWABuilder
- Kullanıcı PWA: `/` ve `public/manifest.webmanifest`
- Admin PWA: `/admin-app/` ve `admin-app/manifest.webmanifest`
- HTTPS üzerinde manifest ve service worker yayınlanır. PWABuilder değerlendirmesi için gerçek alan adınızı girin.
- Uygulama ikonları henüz sağlanmadığı için manifestlerde ikon listesi boştur; mağaza kalitesi için 192x192 ve 512x512 PNG ikonları ekleyip manifestlere tanımlayın.

## 7. API özeti
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/verify-email`, `POST /api/auth/resend-code`
- `GET /api/me`, `PATCH /api/me`
- `POST /api/chat`, `GET /api/appointments`, `GET /api/messages`
- `GET /api/events` (SSE, Bearer token)
- `GET /api/admin/appointments`, `POST /api/admin/appointments/:id/reply`
- `POST /api/admin/push-subscription`, `GET /api/push/public-key`
- `GET /api/health` (smtp durumunu da döner)

## Güvenlik ve kapsam notları
- Kayıt sırasında e-posta doğrulama zorunludur. Doğrulanmamış kullanıcı giriş yapamaz (`email_verified=0` → 403).
- Doğrulama kodları veritabanında düz metin değil, `sha256(code + JWT_SECRET)` olarak saklanır. 10 dakika geçerlidir, tek kullanımlıktır, 5 yanlış denemede kilitlenir. Yeni kod istenince eski kodlar anında geçersiz olur.
- `/api/auth/register`, `/api/auth/verify-email` ve `/api/auth/resend-code` için IP başına dakikada 5 istek sınırı vardır.
- Admin key, uygulama ile sunucu arasında HTTPS üzerinden `X-Admin-Key` başlığıyla gönderilir. Bir mobil APK'ya gömülmüş ortak admin sırrı güvenli kabul edilmez; bu tasarımda sır kullanıcı tarafından özel cihazda girilir. Daha güçlü dağıtım için admin kullanıcı hesabı, cihaz bazlı token, MFA ve anahtar rotasyonu önerilir.
- Admin paneli şu an randevuları 5 saniyede bir yeniler; SSE/WebSocket yerine bu sürümde admin ekranı polling kullanır. Kullanıcı tarafında SSE uç noktası ve olay yayını altyapısı vardır. Sunucu örneği tek Node süreci varsayar; çoklu instance için Redis pub/sub gerekir.
- Kullanıcı SSE kimlik doğrulaması Authorization başlığıyla tasarlanmıştır; tarayıcı EventSource bu başlığı gönderemediğinden istemci entegrasyonunda kısa ömürlü event token köprüsü gerekir.
- Bu paket derlenebilir APK otomasyonunu ve çalışan temel akışları içerir; "her altyapıda eksiksiz yayına hazır" garantisi verilemez. Gerçek alan adı, sağlayıcı anahtarları, kalıcı disk ve cihaz testleri gereklidir.
