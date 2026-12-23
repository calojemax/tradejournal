# Aşama 3 — CEO kararları ve etki notları

Tarih: 2026-12-23 · Hazırlayan: Patron · Kural 4 gereği her ayar değişikliği uygulanmadan önce "mevcut kullanımı nasıl etkiler" notuyla sunulur.

Hiçbiri henüz uygulanmadı. Bugün geçici değerlerle çalışıyoruz; bu kararlar Aşama 3'ün kalan işlerini açar.

---

## K1. Kalıcı paket adı (Android applicationId / iOS Bundle ID)

- **Öneri:** `com.calojemax.tradelog`, bugün geçici olarak bu değer kullanılıyor. Kurum alan adı varsa `com.<alanadi>.tradelog` daha kalıcı olur.
- **Kısıt:** Mevcut TWA `com.tradelog.app` adını kullanıyor; kural 5 gereği yeni uygulama ayrı paket olmalı.
- **Neden önemli:** Play'e ilk yüklemeden sonra paket adı **asla değiştirilemez**. Kod tarafında değiştirmek tek komut (`scripts/android-kimlik.mjs`).
- **Mevcut kullanıma etkisi:** Yok. Canlı site, TWA ve verileriniz etkilenmez.
- **Karar:** Kabul / farklı ad.

## K2. Uygulama adı (ana ekran ve mağaza)

- **Öneri:** Mağazada "TradeLog — İşlem Günlüğü"; ana ekranda kısa ad "TradeLog".
- **Geçiş dönemi:** Telefonunuzda mevcut TWA da "TradeLog" adıyla duruyor. Karışmaması için geçiş döneminde ikisinden birinin adı ayırt edilebilir (ör. yeni uygulama "TradeLog+" ya da TWA kaldırılana kadar fark).
- **Not:** Mağazada aynı adla başka uygulama olup olmadığı Aşama 4'te Mağaza ve Uyum mühendisince kontrol edilecek [Doğrulanamadı].
- **Mevcut kullanıma etkisi:** Yok.
- **Karar:** Ad önerisi kabul / farklı ad.

## K3. Firebase konsoluna Android uygulaması eklemek (yerel Google girişi için)

- **Ne yapılır:** Firebase projesine yeni bir Android uygulaması eklenir:
  - paket adı: K1'de karar verilen ad;
  - SHA-1/SHA-256 parmak izleri: debug anahtarı + K5'teki yükleme anahtarı, Play'e çıkınca Play App Signing anahtarı;
  - indirilen `google-services.json` repoya girer (gizli bilgi sayılmaz, ama API anahtarı içerir; Firebase bu dosyanın uygulamayla dağıtılmasını öngörür).
- **Neden:** Uygulamanın içinde (WebView) Google'ın açılır pencereli girişi çalışmaz. Telefonda giriş için bu kayıt zorunlu.
- **Mevcut kullanıma etkisi:**
  - Web sitesindeki ve TWA'daki girişiniz **etkilenmez**; yeni bir istemci eklenir, var olanlar değişmez.
  - Firestore verisi ve kurallar değişmez.
  - Aynı Google hesabıyla yeni uygulamada giriş yaptığınızda aynı veriyi görürsünüz (aynı `users/{uid}`).
- **Kim yapar:** CEO, Firebase konsolunda; adımları Kimlik ve Veri mühendisi yazacak. Parmak izlerini biz CI'dan çıkarırız; değerler gizli değildir.
- **Karar:** Onay / bekle.

## K4. App Check (izleme modu)

- **Ne yapılır:** Firebase App Check'te Android için Play Integrity, web için reCAPTCHA Enterprise sağlayıcısı kaydedilir. Yalnızca **izleme modu** açılır, zorlama yok.
- **Mevcut kullanıma etkisi:**
  - İzleme modunda **hiçbir istek reddedilmez**. Canlı site ve TWA aynen çalışır.
  - Konsolda hangi isteklerin doğrulandığı görülür.
  - Zorlama ileride ayrı karar olur. Zorlama açılırsa eski istemciler (bugünkü canlı site ve TWA, App Check'siz) **reddedilir**; bu yüzden zorlama yalnızca tüm istemciler güncellendikten sonra.
- **Maliyet:** reCAPTCHA Enterprise'ın ücretsiz kotası var [Doğrulanamadı]. Play Integrity'nin günlük ücretsiz sınırı var [Doğrulanamadı].
- **Karar:** İzleme modunu aç / Aşama 4'e bırak.

## K5. Android yükleme (upload) anahtarı → GitHub Secrets

- **Ne yapılır:** Bir yükleme anahtarı (keystore) üretilir ve şu GitHub Secrets'a eklenir: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
- **Kim yapar:** CEO, kendi bilgisayarında `keytool` ile üretir. Komut Kart 3.6 raporunda olacak; değerler asla sohbete ya da repoya konmaz. Anahtar dosyası ve şifreler CEO'nun güvenli bir yerinde yedeklenmelidir.
- **Play App Signing ile:** Bu anahtar kaybolursa Google'a başvurup sıfırlatılabilir; uygulama imzası Google'dadır.
- **Mevcut kullanıma etkisi:** Yok. Anahtar yokken iş akışı imzasız derler ve yeşil kalır.
- **Karar:** Onay; anahtarı CEO üretir.

## K6. Firebase Blaze (kullandıkça öde) planı

- **Neden gerekebilir:**
  - görselleri Firebase Storage'a taşıma (`asama3-storage-plani.md`; yeni projelerde Storage kovası Blaze ister [Doğrulanamadı]);
  - hesap silmede yarım kalanları temizleyen Cloud Function (isteğe bağlı).
- **Gerekmeyenler:** Hesap silmenin kendisi ve Apple token iptali Spark planında istemciden yapılabilir.
- **Mevcut kullanıma etkisi:**
  - Plan değişikliği veriyi ve uygulamayı etkilemez.
  - Ücret riski doğar; bütçe uyarısı (ör. aylık 5 $) kurulmalı.
  - Tek kişilik kullanımda tahmini maliyet 0 $/ay [Tahmin].
- **Kim yapar:** CEO (ödeme bilgisi). Biz hesap/ödeme işlemi yapmayız.
- **Karar:** Şimdi geçme / bütçe sınırıyla geç. Önerimiz: Aşama 3'te geçmeden devam; Storage göçü yalnızca emülatörde test edilir.

## K7. Firestore kuralları metni (bekleniyor)

- CEO ofis oturumuna yapıştıracak. Gelince repoya `firestore.rules` olarak alınır, mevcut kurallarla karşılaştırılır ve emülatörde test edilir.
- Konsola yükleme ayrı onay ister (kural 4).
