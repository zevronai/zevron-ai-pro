# Zevron AI Pro

Oyun randevu ekosistemi: **herkese açık kullanıcı sitesi (Zevron AI klasik + Zevron AI Pro) ve mobil kullanıcı uygulaması (Zevron AI Randevu)**, **yalnızca Zevron'a özel yönetici uygulaması (Zevron Admin)** ve ortak **Node.js/SQLite sunucusu**. Tamamı ücretsiz katmanlarda çalışır (Render Free, GitHub Free, Brevo/Gmail). Proje sahibinin yeni e-posta hesabı: **zevronapp@gmail.com** (Brevo gönderen adresi, Google OAuth ve Gmail uygulama şifresi bu hesaba göre ayarlanır).

## İlkeler
- **Uydurma veri yok.** Kullanıcı, randevu ve mesaj tabloları boş başlar; her kayıt gerçek bir kullanıcı etkileşimidir.
- **Tek istisna: oyun kataloğu.** `data/games.seed.json` ~1600 *gerçek* oyunun adını/kategorisini içerir (arama listesi içindir, kullanıcı verisi değildir). İstemezsen Admin → Katalog'dan silebilir veya dosyayı kaldırabilirsin.
- **Admin yalnızca Zevron'a aittir.** Herkese açık sitede yönetici bağlantısı/butonu yoktur. `ADMIN_KEY` koda gömülü değildir; Zevron kendi cihazında girer, `X-Admin-Key` başlığıyla gider.
- **Şifre sıfırlama vardır.** Giriş ekranındaki "Şifremi unuttum" ile e-postaya gelen 6 haneli kodla yeni şifre belirlenir (10 dk, tek kullanım, 5 yanlışta iptal, 60 sn bekleme).
- OTP kodları hiçbir API yanıtında, günlükte veya konsolda görünmez.

## Klasörler
| Yol | İş |
|---|---|
| `server.js`, `lib/` | Express 5 API, SSE, SQLite, katalog (FTS5), e-posta (Brevo/SMTP) — tüm uygulamaların ortak sunucusu |
| `admin/` | Yönetici uygulaması (yalnızca Zevron) — adres: `/admin` |
| `user/pro/` | Kullanıcı uygulaması — **Zevron AI Pro** (Zevron AI sohbeti, 1/2/3 saat süre, not, kategori/platform filtreleri, favori oyunlar) — adres: `/pro` |
| `user/free/` | Kullanıcı uygulaması — **Zevron AI (prosuz / klasik)** (arama, randevu formu, lobi) — adres: `/` |
| `user-app/` | Capacitor kabuğu: **Zevron AI Randevu** (`com.zevron.randevu`) — varsayılan `user/free`, `APP=pro` ile `user/pro` |
| `capacitor.config.json` | Admin APK (`com.zevron.admin`, webDir `admin`) |
| `.github/workflows/` | `build-apk.yml` (Admin), `build-user-apk.yml` (Randevu) |
| `data/games.seed.json` | Başlangıç oyun kataloğu |
| `scripts/import-games.js` | Katalog içe aktarma CLI |

## Kurulum (Render Free)
1. Projeyi GitHub'a (özel depo) yükle.
2. Render → New → Web Service → depoyu seç. Build: `npm install`, Start: `npm start`, Plan: Free.
3. Environment bölümüne şunları ekle:
   - `JWT_SECRET` (≥32 karakter rastgele), `ADMIN_KEY` (≥24 karakter rastgele) — **sohbete/depoya yazma**.
   - E-posta (aşağıya bak): `BREVO_API_KEY` + `MAIL_FROM`.
   - İsteğe bağlı: `ADMIN_EMAIL` (varsayılan `zevronapp@gmail.com`), `AI_API_KEY`, `GOOGLE_CLIENT_ID/SECRET`, `VAPID_*`, `TELEGRAM_BOT_TOKEN`.
4. Deploy et. `https://<servis>.onrender.com/api/health` tüm servis durumlarını ve katalog sayısını gösterir.
5. Servis adresin `zevron-ai-pro.onrender.com` değilse `user/pro/app.js` ve `user/free/app.js` içindeki `PROD_URL` değerini güncelle.

Yerelde: `cp .env.example .env`, değerleri doldur, `npm install`, `npm start` → http://localhost:3000

## E-posta doğrulama (OTP)
Kayıtta 6 haneli kod e-postayla gider (10 dk, tek kullanım, 5 yanlışta iptal, yeniden gönderme 60 sn). **E-posta servisi tanımlı değilse kayıt 503 döner** — sahte doğrulama yoktur.
**Şifre sıfırlama:** Giriş ekranında "Şifremi unuttum" → **Kod gönder** → e-postadaki 6 haneli kod + yeni şifre → **Şifreyi güncelle**. Kod doğrulama koduyla aynı kurallara tabidir. Kayıtlı olmayan e-postaya da aynı "gönderildi" yanıtı döner (hesap varlığı belli edilmez). Şifre değişince kullanıcının `token_version` değeri artar; eski giriş token'ları, canlı bildirim bağlantıları ve eski oturumlar geçersiz olur, kullanıcı yeni şifresiyle tekrar giriş yapar.
- **Render Free giden SMTP portlarını (25/465/587) engeller.** Bu yüzden önerilen yol **Brevo** (HTTPS API, ücretsiz ~300 e-posta/gün): hesap aç → gönderen adresi doğrula (ör. `zevronapp@gmail.com`) → API anahtarı üret → `BREVO_API_KEY` ve `MAIL_FROM`.
- Gmail SMTP (uygulama şifresi, ~500/gün) yalnızca yerelde veya SMTP'ye izin veren barındırmada çalışır: `SMTP_USER`, `SMTP_PASS` (+ gerekirse `SMTP_FROM`).
- Günlük limit dolarsa kullanıcıya anlaşılır Türkçe/İngilizce hata gösterilir.
- **Yönetici bildirimi:** Yeni randevu (form veya sohbet) ve kullanıcı iptallerinde `ADMIN_EMAIL` adresine (varsayılan `zevronapp@gmail.com`) e-posta gider; admin uygulaması kapalıyken de haber alınır. E-posta servisi tanımlı değilse bildirim sessizce atlanır, randevu akışı bozulmaz.
- **Kullanıcı bildirimleri:** Yönetici bir randevuyu yanıtlayınca (onay/ret/özel yanıt) kullanıcıya e-posta gider. Onaylı randevunun başlamasına 1 saat kalınca bir kez hatırlatma e-postası gönderilir. E-posta servisi yoksa bu bildirimler de sessizce atlanır.

## Telefon bildirimleri (Web Push)
- Kullanıcı, profildeki **"Telefon bildirimlerini aç"** düğmesine basıp tarayıcı iznini verir. Abonelik sunucuya kaydedilir (`user_push_subscriptions`).
- Randevu onayı/ret/yanıtı ve onaylı randevu hatırlatması (başlamadan 1 saat önce, bir kez) hem e-postayla hem telefon bildirimiyle gider. Bildirime dokununca kullanıcı uygulaması açılır (Pro hesap `/pro/`, klasik hesap `/`).
- API: `POST /api/push/subscription` (abone ol), `DELETE /api/push/subscription` (çıkışta ayır; gövde: `{endpoint}`), `GET /api/push/public-key`.
- Sunucuda `VAPID_PUBLIC_KEY` ve `VAPID_PRIVATE_KEY` tanımlı değilse düğme gizlenir ve push sessizce atlanır. Anahtar üretme: `node -e "console.log(require('web-push').generateVAPIDKeys())"`. Render'da bu iki değeri ortam değişkeni olarak ekle (isteğe bağlı `VAPID_SUBJECT`, örn. `mailto:zevronapp@gmail.com`).
- Web Push Android WebView/APK içinde çalışmaz; Chrome'da PWA olarak çalışır.

## Telegram bildirimleri ve otomatik yedek
- **Telegram botu (ücretsiz):** Telegram'da BotFather → `/newbot` → bot anahtarını Render → Environment → `TELEGRAM_BOT_TOKEN` olarak ekle (yerelde `.env`). Bot anahtarı yoksa Telegram sessizce kapalı kalır, randevu akışı bozulmaz.
- **Bağlantı (güvenli, tek kullanımlık kod):** Admin → Ayarlar → "Telegram'ı bağla" → ekranda 8 karakterlik bir kod çıkar. Botu Telegram'da açıp bu kodu tek başına mesaj olarak yaz. Kod 10 dakika geçerlidir ve bir kez kullanılır; yalnızca kodu yazan sohbet bağlanır, rastgele biri bota yazsa bağlanmaz. Bağlanınca sohbet kimliği veritabanına (`settings`) kaydedilir. "Bağlantıyı kaldır" ile bağlantı silinir. `TELEGRAM_CHAT_ID` ortam değişkeni tanımlıysa sohbet elle sabitlenir ve düğmeler gizlenir.
- **Bildirimler:** Yeni randevu ve kullanıcı iptali bildirimleri yönetici e-postasıyla birlikte Telegram'a da gider. Web Push APK'da çalışmadığı için bu yol telefonda en güvenilir yoldur.
- **Otomatik yedek:** Sunucu günde bir kez yedek dosyası oluşturur (`data/backups/zevron-yedek-YYYY-MM-DD.json`, son 14 gün). Telegram bağlıysa dosya her gün Telegram sohbetine de gönderilir; Render Free diski sıfırlansa bile yedek Telegram'da kalır. Admin → Ayarlar → "Şimdi yedek al" ile hemen de alınabilir.
- **Yedek içeriği:** kullanıcılar (şifre özetleri dahil — geri yüklenince eski şifreler çalışır, dosyayı gizli tut), randevular, mesajlar, favori oyunlar.
- **Geri yükleme:** Admin → Kullanıcılar → "Yedeği geri yükle" → yedek JSON dosyasını seç. Mevcut kullanıcı/randevu/mesaj/favori verileri yedekteki verilerle değiştirilir (onay istenir). Yedek dosyası Telegram'dan indirilen dosyadır. API: `GET /api/admin/backup`, `POST /api/admin/restore` (gövde: yedek JSON), `POST /api/admin/telegram/link` (tek kullanımlık kod üretir), `POST /api/admin/telegram/unlink`, `GET /api/admin/settings/status` (bekleyen kodu kontrol eder), `POST /api/admin/backup/run`.
- **Kalıcı veri sınırı:** Render Free diski hâlâ geçicidir; yedek geri yüklenene kadar arada oluşan yeni randevular kaybolur. Kalıcı disk (`DATA_PERSISTENT=true`) veya harici veritabanı ücretli/bu planda yoktur; yedek bu kaybı telafi eder.

## Google ile giriş (isteğe bağlı)
Google Cloud Console → OAuth istemcisi (Web). Yetkili yönlendirme adresi: `https://<servis>.onrender.com/api/auth/google/callback`. `GOOGLE_CLIENT_ID/SECRET` tanımla. Uygulamada giriş sistem tarayıcısında açılır (Google gömülü WebView'i engeller) ve `zevronrandevu://oauth` derin bağlantısıyla geri döner.

## Oyun kataloğu
- Tablolar: `games`, `game_categories`; arama FTS5 (Türkçe I/İ uyumlu, önek eşleşmeli), olmazsa LIKE yedeği. `sort=relevance` sonuçları puanlar: tam ad/alias/slug eşleşmeleri, ad başlangıcı ve kısa adlar önce gelir (ör. "valo" → VALORANT).
- Herkese açık: `GET /api/games?q=&category=&platform=&page=&limit<=50&sort=`, `GET /api/games/categories`, `GET /api/games/:slug`.
- **100.000+ oyuna ölçekleme:** Dahili liste ~1600 oyundur; 100 bin+ gerçek veriyi sen sağlarsın. Üç yol:
  1. Admin → Katalog → JSON/CSV içe aktar (dosya ≤10 MB; büyük listeleri parçala).
  2. `node scripts/import-games.js oyunlar.csv` (CSV başlıkları: `name,category,platform,id_label,needs_id,icon,aliases`).
  3. `data/games.extra*.json|csv` dosyalarını depoya koy; **katalog boşsa** açılışta otomatik yüklenir.
- Yalnızca ~32 oyunun marka simgesi vardır (Simple Icons); diğerleri harf kutusu gösterir. Simge adresini Admin'den ekleyebilirsin.

## Pro ve klasik hesaplar
- Hesaplar varsayılan olarak **klasik**tir: oyun arama, 2 saatlik randevu formu, lobi, canlı bildirim, şifre sıfırlama.
- **Pro** hesap ek özellikler açar: Zevron AI sohbeti, 1/2/3 saat süre, not, kategori/platform filtreleri, favori oyunlar (`/pro` uygulaması). Klasik uygulamada "Zevron AI Pro sürümüne geç" bağlantısı vardır.
- **Favori oyunlar (Pro):** Oyun kartındaki yıldıza basarak favori ekle/çıkar (en fazla 50). Favoriler randevu formunun üstünde önde listelenir. API: `GET /api/favorites`, `POST /api/favorites` (`{slug}`), `DELETE /api/favorites/:slug`; klasik hesap 403 alır.
- Pro açmak: Admin → Kullanıcılar → "Pro aç". Yetki sunucuda kontrol edilir: sohbet (`/api/chat`) Pro olmayan hesaba 403 döner; klasik hesapta süre 2 saat sabitlenir ve not yok sayılır.
- **Pro talep akışı:** Admin → Ayarlar → "Pro ödeme bilgisi" metnini yazar (IBAN, tutar vb.). Klasik kullanıcı uygulamada "Zevron AI Pro sürümüne geç" düğmesine basar → ödeme bilgisi ve talep formu açılır. Kullanıcı ödeme notunu yazıp talebi gönderir (bekleyen bir talep varken ikinci talep açılamaz). Admin'e e-posta, Telegram ve push ile haber gider. Admin → Kullanıcılar → "Pro talepleri" listesinde ödeme notunu görür; **"Pro'yu aç"** tek tıkla Pro'yu açar ve talebi onaylar, kullanıcıya e-posta + telefon bildirimi gider. **"Reddet"** talebi reddeder; kullanıcı yeniden talep gönderebilir. Admin elle "Pro aç" derse bekleyen talep de onaylanmış sayılır. API: `GET/POST /api/pro/request`, `GET /api/admin/pro-requests`, `POST /api/admin/pro-requests/:id/approve`, `POST /api/admin/pro-requests/:id/reject`, `POST /api/admin/settings/pro-payment`. Yedekleme ve geri yükleme Pro taleplerini de kapsar.
- Admin → Kullanıcılar → "Yedeği indir (JSON)": kullanıcılar (şifre özeti hariç), randevular, mesajlar ve favoriler. "Yedeği geri yükle" ile yedekteki veriler geri yüklenir.

## Randevu kuralları
Geçmiş zaman engellenir; süre 1/2/3 saat; çakışma uyarısı; kullanıcı yalnızca **bekleyen** randevuyu iptal eder; bitiş saati geçen bekleyenler otomatik **Süresi geçti**; yaklaşanlar önce listelenir. Admin tek randevuyu veya tümünü silebilir (onaylı).

## Android APK'ları (GitHub Actions)
Depoya push edince yalnızca ilgili klasör değişmişse ilgili iş akışı çalışır (`paths` filtresi). İndirmek için: GitHub → **Actions** → son başarılı çalışma → **Artifacts**:
- **Zevron-Admin** → Zevron'un yönetici uygulaması (`com.zevron.admin`)
- **Zevron-Randevu** → kullanıcı uygulaması (`com.zevron.randevu`)
Bunlar *debug* APK'dır; telefonda "bilinmeyen kaynaklardan yükleme"ye izin ver. Alternatif: `admin/` PWA'sını PWABuilder.com'a verip APK üretebilirsin (manifest ve `sw.js` hazırdır).

## Ücretsiz katman sınırları (dürüst notlar)
- **Render Free uyur** (~50 sn ilk açılış): arayüz "Sunucu uyanıyor…" bandı gösterir. Ücretsiz bir ping servisiyle (ör. UptimeRobot, `/api/health`) uyanık tutabilirsin.
- **Disk geçicidir:** SQLite dosyası her yeniden dağıtımda/uykudan sonra **sıfırlanabilir** (kullanıcılar ve randevular silinir). Kalıcılık için ücretli kalıcı disk (`DATA_PERSISTENT=true`) veya harici veritabanı gerekir; bu ücretsiz planda çözülemez.
- GitHub Actions: ayda 2000 dk (özel depo). Brevo ~300/gün, Gmail ~500/gün.
- **Web Push** Android WebView'de çalışmaz; APK içinde anlık uyarı **ses + titreşim + 5 sn'lik yoklama** ile gelir. Yönetici ve kullanıcı push bildirimleri PWA olarak Chrome'da çalışır (VAPID gerekir).
- CORS: `CORS_ORIGIN=*` varsayılan; istersen alan adınla sınırla (APK kökenleri otomatik izinlidir).

## Animasyonlar
Tüm animasyonlar saf CSS (`user/pro/style.css`, `user/free/style.css`, `admin/style.css`) ile yapılır; harici kütüphane yoktur. Yalnızca `transform` ve `opacity` canlandırılır. `prefers-reduced-motion: reduce` altında tüm animasyonlar kapanır. Kısa yorumlar CSS içindedir.

## Manuel test
1. `/api/health` → `ok:true`, `games:1638`.
2. Siteden kayıt ol → e-postadaki kodu gir → giriş yapılır.
2b. Çıkış yap → "Giriş Yap" → "Şifremi unuttum" → e-postadaki kodu ve yeni şifreyi gir → yeni şifreyle giriş yap.
3. Katalogda "valo" ara → VALORANT'ı seç, Riot ID gir, tarih/süre seç → "Davet gönder".
4. `/admin` → sunucu adresi + `ADMIN_KEY` → kart ses/titreşimle düşer → "Onayla" → kullanıcı sayfasında yenilemeden durum + mesaj görünür.
5. Sohbete "Yarın akşam CS2 atalım mı? 21.30" yaz → randevu oluşur.
6. Kullanıcıda "İptal et", admin'de "Sil" / "Tüm randevuları sil" dene.
7. `/admin` → Kullanıcılar → bir kullanıcıda "Pro aç" → `/pro` sohbeti artık çalışır; oyun kartındaki yıldızla favori ekle, favoriler formun üstünde görünür; klasik hesapta sohbet 403 döner.
8. `/admin` → Kullanıcılar → "Yedeği indir (JSON)" dosyasını indir.
9. `/admin` → Ayarlar → "Telegram'ı bağla" → çıkan kodu bota yaz → bağlanır; yeni randevuda Telegram mesajı gelir; "Şimdi yedek al" → dosya Telegram'a düşer; "Bağlantıyı kaldır" → bağlantı silinir.
10. `/admin` → Ayarlar → "Pro ödeme bilgisi"ni kaydet. Klasik kullanıcıda "Zevron AI Pro sürümüne geç" → ödeme bilgisi ve form açılır → not yazıp gönder → `/admin` → Kullanıcılar → Pro talepleri listesinde görünür → "Pro'yu aç" → kullanıcı Pro olur. Kullanıcılar → "Yedeği geri yükle" ile indirilen yedeği geri yükle.
