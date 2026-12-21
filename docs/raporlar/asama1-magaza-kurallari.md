# Aşama 1 — Mağaza ve Uyum Kuralları (Google Play + Apple App Store)

- **Hazırlayan:** Mağaza ve Uyum mühendisliği (TradeLog Ofisi)
- **Tarih / tüm kaynaklar için erişim tarihi:** 2026-12-21
- **Kapsam:** TradeLog — Türkçe kişisel işlem günlüğü (trading journal). Firebase Google girişi + Firestore senkronu. Yatırım hizmeti, emir iletimi, aracı kurum bağlantısı **yok**. Vite + Capacitor ile yerel kabuk planlanıyor.

## Yöntem ve durum etiketleri

- **[Doğrulandı]** — Resmi sayfa bu oturumda doğrudan açıldı ve ilgili metin okundu.
- **[Doğrulanamadı]** — Resmi sayfa bu oturumdan açılamadı. Bilgi, arama motorunun resmi sayfadan gösterdiği özet ya da ikincil kaynaklarla eşleşiyor, ama birincil metin okunmadı.
- **[Tahmin]** — Kaynak yok; deneyime/çıkarıma dayalı. Karar vermeden önce doğrulanmalı.

> **Önemli erişim kısıtı:** Bu bulut oturumunun ağ ayarları `support.google.com` (Play Console Yardım Merkezi), `play.google` (Politika Merkezi) ve `android-developers.googleblog.com` alan adlarına erişime izin vermiyor. Bu yüzden Play Console Yardım makaleleri (hedef API politikası 11926878, test şartı 14151465, hesap silme, Veri güvenliği, Finansal Hizmetler) **doğrudan okunamadı**. Hedef API kuralı `developer.android.com` üzerinden birebir doğrulandı. Diğer Play kuralları [Doğrulanamadı] olarak işaretli. Bunları kapatmak için ağ izin listesine `support.google.com` eklenip bu rapor güncellenmeli.

---

## Özet tablo

| # | Kural | Sonuç | Durum |
|---|---|---|---|
| 1 | Play hedef API düzeyi | 31 Ağu 2026'dan beri yeni uygulama ve güncellemeler **API 36** (Android 16) hedeflemeli. Uzatma 1 Kas 2026'da sona erdi. **Ağustos 2027:** API 37 (Android 17). | Doğrulandı |
| 2 | Yeni kişisel hesap kapalı test | 13 Kas 2023 sonrasında açılan kişisel hesaplar: en az **12 tester**, **14 gün kesintisiz** opt-in, ardından Dashboard'dan üretime erişim başvurusu. (Başta 20 tester olarak duyurulmuş, sonra 12'ye indirilmişti.) | Doğrulanamadı (birincil sayfa erişilemedi) |
| 3a | Apple 4.2 / 4.2.2 | Uygulama "paketlenmiş web sitesinin" ötesinde olmalı. Web kırpıntısı ya da bağlantı derlemesi gibi duran uygulamalar reddedilir. | Doğrulandı |
| 3b | Apple 4.8 | Google ile Giriş birincil hesap için kullanılıyorsa, gizlilik özellikleri olan **eşdeğer ikinci bir giriş seçeneği** zorunlu. Pratikte bu Apple ile Giriş demek. | Doğrulandı |
| 3c | Apple 5.1.1(v) | Hesap oluşturma varsa **uygulama içinden hesap silme** zorunlu. Apple ile Giriş varsa token'lar REST API ile iptal edilmeli. | Doğrulandı |
| 4 | Play hesap silme / Veri güvenliği / finans | Uygulama içi silme + web silme bağlantısı (Veri güvenliği formunda). Finansal özellikler beyanı her uygulama için zorunlu. | Doğrulanamadı |
| + | Ek bulgular | 16 KB sayfa boyutu (1 Şub 2027), uyarlanabilir kalite Tier 3 + katlanabilir ekran görüntüleri (Nisan 2027), Android geliştirici doğrulaması, Apple 3.2.1(viii) ve 5.1.1(ix) (finans). | Doğrulandı |

---

## 1. Google Play — Hedef API düzeyi (targetSdk)

**Kaynaklar**
- https://developer.android.com/google/play/requirements/target-sdk — erişim 2026-12-21 — **[Doğrulandı]**
- https://developer.android.com/blog/posts/prepare-your-app-for-the-resizability-and-orientation-changes-in-android-17 (13 Şub 2026) — erişim 2026-12-21 — **[Doğrulandı]**
- https://developer.android.com/blog/posts/google-play-adaptive-quality-standards (18 Kas 2026) — erişim 2026-12-21 — **[Doğrulandı]**
- Play Console Yardım "Target API level requirements" (support.google.com/googleplay/android-developer/answer/11926878) — **[Doğrulanamadı: erişim engelli]**

**Kural özeti**
- Kısa alıntı: *"Starting August 31 2026: New apps and app updates must target Android 16 (API level 36) or higher to be submitted to Google Play"*. Wear OS ve Automotive için alt sınır API 35, TV ve XR için API 34.
- Mevcut uygulamalar, daha yeni Android sürümlerinde yeni kullanıcılara görünmeye devam etmek için en az API 35 hedeflemeli.
- Ek süre isteyenler için uzatma tarihi **1 Kasım 2026** idi. Bu tarih geçti, yani bugün (2026-12-21) API 36 **kesin** zorunluluk.
- **2027 takvimi:** Android Developers Blog (13 Şub 2026) şöyle diyor: *"For Google Play, new apps and updates will be required to target API level 37 … in August 2027."* 18 Kas 2026 tarihli yazı da "August 2027 — New and updated apps are required to target API level 37 (Android 17)" kilometre taşını tekrarlıyor. **Kesin gün henüz yayınlanmadı.** 2023'ten beri her yıl 31 Ağustos kullanıldığı için tarihin 31 Ağustos 2027 olması beklenir **[Tahmin]**.
- API 37 hedeflenince büyük ekranlarda (sw ≥ 600 dp) yön ve yeniden boyutlandırma kısıtlamaları (`screenOrientation`, `resizeableActivity`, en-boy oranı) **yok sayılır** ve bu davranıştan çıkış seçeneği kalmaz.

**TradeLog için anlamı**
- Plan API 36 → **bugün için uygun.** İlk yükleme API 36 ile yapılabilir.
- Ağustos 2027'den sonraki her güncelleme API 37 hedeflemeli. Capacitor arayüzü portre kilidine dayanmamalı: tablet ve katlanabilir cihazlarda yatay ve yeniden boyutlandırılabilir düzen çalışmalı.

**Yapılacaklar**
1. `android/variables.gradle` (Capacitor): `compileSdkVersion = 36`, `targetSdkVersion = 36`. Kullanılan Capacitor sürümünün API 36'yı desteklediğini kontrol et **[Tahmin: Capacitor 7+ gerekir; Capacitor sürüm notlarından doğrulanmalı]**.
2. Android 16 davranış değişikliklerine göre test et (edge-to-edge, kenar boşlukları/insets).
3. 2027 2. çeyrekte API 37'ye geçiş görevini yol haritasına ekle.

---

## 2. Google Play — Yeni kişisel hesaplar için kapalı test şartı

**Kaynaklar**
- Play Console Yardım "App testing requirements for new personal developer accounts": https://support.google.com/googleplay/android-developer/answer/14151465 — erişim denendi 2026-12-21 — **[Doğrulanamadı: alan adı bu oturumda engelli]**
- Android Developers Blog, "Ensuring high-quality apps on Google Play" (Kasım 2023): https://android-developers.googleblog.com/2023/11/ensuring-high-quality-apps-on-google-play.html — **[Doğrulanamadı: erişim engelli; yalnızca arama sonucu özeti görüldü]**

**Kural özeti (arama motorunun resmi sayfadan verdiği özete göre)**
- Kapsam: **13 Kasım 2023'ten sonra açılan KİŞİSEL** geliştirici hesapları.
- Yardım sayfası metninin arama özeti: *"must run a closed test for their app with a minimum of 12 testers who have been opted in continuously for at least 14 days."*
- Üretime erişim başvurusu yapıldığı anda en az 12 tester opt-in durumunda olmalı ve önceki 14 gün boyunca **kesintisiz** opt-in kalmış olmalı. Çıkıp tekrar katılan tester'ın 14 günü baştan sayılır.
- Şartlar sağlanınca Play Console Dashboard'dan **"Apply for production"** başvurusu yapılır. Başvuruda test süreci, tester etkileşimi ve uygulamanın hazır olup olmadığı hakkında sorular yanıtlanır. Google başvuruyu inceler; reddederse daha fazla test isteyebilir **[Doğrulanamadı: soru seti ve inceleme süresi okunamadı]**.
- **2024–2026 arasındaki değişiklik:** Şart ilk duyurulduğunda **20 tester / 14 gün** idi. Blog yazısına sonradan eklenen güncellemeyle (Aralık 2024) **12 tester**a indirildi; 14 gün değişmedi **[Doğrulanamadı: Google kaynağının tarihi okunamadı; ikincil kaynaklar Aralık 2024 diyor]**. 2025–2026'da başka bir değişiklik bulunamadı. 16 Aralık 2026 tarihli "Notes from Google Play 2026" yazısında bu kuralla ilgili bir değişiklik yok **[Doğrulandı: yazı okundu, konu geçmiyor]**.
- **Kurum (organization) hesapları** bu test şartının dışında **[Doğrulanamadı: ikincil kaynaklara göre]**.

**TradeLog için anlamı**
- Kişisel hesap açılırsa üretime çıkmak için **en erken ~15–21 gün** test süresi ve 12+ gerçek tester gerekir. Tester'lar mümkünse günlük aktif olmalı; geri bildirim, güncelleme olarak yansıtılmalı **[Tahmin: Google reddederken etkileşimsiz tester'ları gerekçe gösterebiliyor]**.
- Kurum hesabı açılırsa bu şart kalkar, ama D-U-N-S süreci (28 güne kadar) ve kurum doğrulaması gerekir.

**Yapılacaklar**
1. Hesap türü kararı (CEO). Bkz. "CEO'dan istenenler".
2. Kişisel hesap seçilirse: **15–20 kişilik** tester listesi hazırla (Google hesabı e-postaları; Google Group kullanılabilir). Düşmelere karşı 12'nin üstünde tampon tut **[Tahmin]**.
3. Kapalı test sürümünü erken yükle (AAB, API 36, Play App Signing). 14 günlük sayaç tester'lar opt-in olduktan sonra başlar.
4. Test sırasında en az 1–2 güncelleme yayınla ve tester geri bildirimlerini kaydet. Başvuru sorularına somut yanıt vermek için bu kayıt işe yarar.
5. Ağ izni açıldığında 14151465 makalesini okuyup bu bölümü "Doğrulandı" durumuna getir.

---

## 3. Apple App Review Guidelines

**Ana kaynak:** https://developer.apple.com/app-store/review/guidelines/ — erişim 2026-12-21 — **[Doğrulandı]**. Sayfada *"Last Updated: October 16, 2026"* yazıyor. 16 Ekim 2026 değişiklik notunda (https://developer.apple.com/news/?id=92th7e5i, [Doğrulandı]) 4.2, 4.8 ve 5.1.1 maddelerinde değişiklik yok.

### 3a. 4.2 Minimum Functionality (ve 4.2.2)

**Kural özeti**
- 4.2 kısa alıntı: *"Your app should include features, content, and UI that elevate it beyond a repackaged website."* Özellikle kullanışlı, benzersiz ya da "uygulama gibi" olmayan uygulamalar App Store'a uygun görülmüyor.
- 4.2.2 kısa alıntı: *"Other than catalogs, apps shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links."*
- 4.2.3: Uygulama başka bir uygulamaya ihtiyaç duymadan tek başına çalışmalı. İlk açılışta ek indirme gerekiyorsa boyutu belirtilmeli ve kullanıcıya sorulmalı.
- 2.5.6: Web gösteren uygulamalar WebKit kullanmalı. Capacitor'ın WKWebView kullanımı bu maddeye uygun.

**TradeLog için anlamı — ORTA/YÜKSEK risk**
- Vite + Capacitor kabuğu, web uygulamasını WKWebView'da gösterir. Uzak bir URL'yi açan ince bir kabuk, ya da web sürümüyle birebir aynı ve hiçbir yerel değeri olmayan bir uygulama, 4.2 / 4.2.2 reddi almaya açık.

**Yapılacaklar**
1. Web varlıklarını uygulama paketine göm (`server.url` ile uzak siteyi yükleme). Uygulama çevrimdışı açılmalı ve günlük girişi çevrimdışı çalışmalı (Firestore offline persistence).
2. "Uygulama gibi" yerel değer ekle. Öneriler: Face ID/Touch ID ile uygulama kilidi, yerel bildirim (günlük yazma hatırlatıcısı), paylaşım sayfası / CSV-PDF dışa aktarma (Files), haptik geri bildirim, yerel durum çubuğu ve güvenli alan uyumu, Ayarlar'da tema ve dil. İsteğe bağlı: widget **[Tahmin: Apple neyin "yeterli" olduğunu açıklamaz; inceleme takdirine bağlı]**.
3. Dış web bağlantılarını (blog, pazarlama sayfası) uygulamanın ana akışından çıkar.
4. App Review notlarında yerel özellikleri ve demo hesabını açıkça listele.

### 3b. 4.8 Login Services (Apple ile Giriş ne zaman gerekli)

**Kural özeti (güncel metin)**
- Kısa alıntı: *"Apps that use a third-party or social login service (such as … Google Sign-In …) to set up or authenticate the user's primary account with the app must also offer as an equivalent option another login service with the following features:"*
  - yalnızca ad ve e-posta toplar,
  - kullanıcının e-postasını gizli tutmasına izin verir,
  - onay olmadan uygulama etkileşimlerini reklam amaçlı toplamaz.
- İstisnalar: yalnızca şirketin kendi hesap/giriş sistemini kullanan uygulamalar; alternatif pazar yerleri; mevcut eğitim/kurum hesabı zorunlu olan eğitim/kurum uygulamaları; devlet veya e-kimlik kullanan uygulamalar; belirli bir üçüncü taraf hizmetin istemcileri.
- Tarihçe: 25 Ocak 2024'te madde, "Apple ile Giriş zorunlu" yerine "belirli gizlilik özelliklerine sahip ek bir giriş hizmeti zorunlu" şeklinde değiştirildi (https://developer.apple.com/news/?id=7j1f99yf, **[Doğrulandı]**). Metin bugün Apple ile Giriş'in adını anmıyor. Sayılan üç özelliği karşılayan bilinen seçenek Apple ile Giriş **[Tahmin: Apple ile Giriş'in bu özellikleri karşıladığı Apple dokümantasyonunda ayrıca okunmadı; forumlarda inceleme ekibinin bunu kabul ettiği bildiriliyor]**.

**TradeLog için anlamı — ZORUNLU İŞ**
- TradeLog'un birincil hesabı Firebase **Google girişi** ile kuruluyor ve hiçbir istisnaya girmiyor. Bu yüzden iOS sürümünde **eşdeğer ikinci bir giriş seçeneği zorunlu.**
- Önerilen çözüm: **Apple ile Giriş** (Firebase Auth "Apple" sağlayıcısı). Yalnızca e-posta/şifre eklemek 4.8'deki "login service" özelliklerini karşılar mı belirsiz. Apple ile Giriş en düşük riskli yol **[Tahmin]**.

**Yapılacaklar**
1. Apple Developer hesabında App ID için "Sign in with Apple" yeteneğini aç. Services ID ve key (.p8) oluştur. Firebase Auth'ta Apple sağlayıcısını etkinleştir.
2. Capacitor tarafında yerel Apple ile Giriş eklentisi ile Firebase `OAuthProvider('apple.com')` credential akışı kur.
3. Giriş ekranında Apple düğmesini Google düğmesiyle eşdeğer konum ve boyutta göster ([Apple HIG], eşdeğerlik şartı).
4. "E-postamı gizle" (privaterelay.appleid.com) adresleriyle hesap eşleştirmesini test et.
5. Aynı kişinin Google ve Apple hesaplarını bağlama stratejisini belirle (Firebase account linking).

### 3c. 5.1.1(v) Hesap silme + Apple ile Giriş token iptali

**Kaynaklar**
- Kılavuz 5.1.1(v) — **[Doğrulandı]**
- "Offering account deletion in your app": https://developer.apple.com/support/offering-account-deletion-in-your-app/ — erişim 2026-12-21 — **[Doğrulandı]**
- Revoke tokens API: https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens — erişim 2026-12-21 — **[Doğrulanamadı: sayfa içeriği yüklenmedi, yalnızca başlık geldi]**

**Kural özeti**
- 5.1.1(v) kısa alıntı: *"If your app supports account creation, you must also offer account deletion within the app."* Önemli hesap tabanlı özelliği olmayan uygulamalar giriş zorunluluğu koymamalı.
- Destek sayfası:
  - Silme seçeneği kolay bulunmalı (genellikle hesap ayarlarında).
  - Hesap kaydının tamamı ve ilişkili kişisel veriler silinmeli. *"…only offering to temporarily deactivate or disable an account is insufficient."*
  - Silme bir web sitesinde tamamlanıyorsa, uygulama doğrudan o sayfaya bağlantı vermeli.
  - Yüksek düzenlemeye tabi sektörler dışındaki uygulamalar telefon, e-posta ya da destek akışı zorunlu tutamaz.
  - Yasal nedenle saklanan veriler kullanıcıya açıklanmalı. Silme gecikiyorsa süre bildirilmeli ve tamamlanınca onay gönderilmeli.
  - Apple ile Giriş: *"Apps that support Sign in with Apple should use the Sign in with Apple REST API to revoke user tokens."* Ayrıca sunucudan sunucuya bildirim uç noktası önerilir (Kore Cumhuriyeti'ndeki geliştiriciler için yeni Services ID kaydında zorunlu).
- İptal uç noktası `POST https://appleid.apple.com/auth/revoke`; parametreler `client_id`, `client_secret` (JWT), `token`, `token_type_hint` **[Doğrulanamadı: doküman sayfası metni okunamadı; uygulama öncesinde doğrulanmalı]**.

**TradeLog için anlamı — ZORUNLU İŞ**
- Firebase hesabı oluşturulduğu için uygulama içinden **kalıcı hesap silme** gerekli: Firestore'daki kullanıcı verisi + Firebase Auth kullanıcısı silinmeli.
- Apple ile Giriş eklenince silme sırasında **Apple refresh/access token'ı iptal edilmeli**. `client_secret` JWT'si gizli .p8 anahtarıyla imzalandığı için bu işlem **sunucu tarafında** (ör. Cloud Functions) yapılmalı; anahtar istemciye konmamalı **[Tahmin: mimari öneri]**.

**Yapılacaklar**
1. Ayarlar > Hesap > "Hesabımı sil" akışı: onay diyaloğu → yeniden kimlik doğrulama (Firebase `requires-recent-login`) → Firestore kullanıcı belgelerinin ve alt koleksiyonların silinmesi → Auth kullanıcısının silinmesi.
2. Apple kullanıcıları için girişte authorization code'u alıp sunucuda refresh token'a çevir ve sakla; silmede `/auth/revoke` çağır (Cloud Function).
3. Saklanan (varsa) verileri gizlilik politikasında açıkla.
4. Aynı akışı Android'de de sun (Play şartı, bölüm 4).

### 3d. Ek Apple bulguları (finans)

- **3.2.1(viii)** [Doğrulandı] kısa alıntı: *"Apps used for financial trading, investing, or money management should be submitted by the financial institution performing such services…"*
- **5.1.1(ix)** [Doğrulandı]: Bankacılık ve finansal hizmetler gibi yüksek düzenlemeye tabi alanlarda hizmet veren uygulamalar bireysel geliştirici tarafından değil, hizmeti veren tüzel kişi tarafından gönderilmeli.
- **TradeLog için anlamı:** TradeLog işlem yapmaz, emir iletmez, para yönetmez. Bir günlük ve analiz aracıdır. Yine de inceleme ekibi "trading" kelimesini görüp 3.2.1(viii) veya 5.1.1(ix) uygulayabilir **[Tahmin: risk]**. Önlemler:
  - Mağaza açıklamasında, uygulama içi "Hakkında" bölümünde ve App Review notlarında "aracı kurum değildir, işlem/emir/yatırım tavsiyesi yoktur; kullanıcının kendi girdiği kayıtları tutan bir günlüktür" ifadesi.
  - Mümkünse kategori olarak "Finans" yerine "Verimlilik" (Productivity) düşünülebilir **[Tahmin]**.
  - Reddedilme ihtimaline karşı kurum hesabıyla gönderim, 5.1.1(ix) riskini azaltır.

---

## 4. Bonus — Play hesap silme, Veri güvenliği, finans

**Kaynaklar** (hepsi **[Doğrulanamadı]**: Play Yardım / Politika Merkezi ve googleblog erişilemedi, yalnızca arama özetleri görüldü)
- Android Developers Blog, "Giving Users More Transparency and Control Over Account Data" (Nis 2023): https://android-developers.googleblog.com/2023/04/giving-people-more-control-over-their-data.html
- Android Developers Blog, "Designing your account deletion experience with users in mind" (Mar 2024): https://android-developers.googleblog.com/2024/03/designing-your-account-deletion-experience-google-play.html
- Play Console Yardım, Finansal özellikler beyanı: https://support.google.com/googleplay/android-developer/answer/13849271 ve Finansal Hizmetler politikası: https://support.google.com/googleplay/android-developer/answer/9876821

**Hesap silme (Play):** Hesap oluşturmaya izin veren uygulamalar, hesap ve veri silmeyi **hem uygulama içinden hem de web üzerinden** başlatma seçeneği sunmalı. Web bağlantısı **Veri güvenliği formuna** girilir ve uygulamayı kaldırmış kullanıcılar da yeniden yüklemeden silebilmeli. Hesap silinince ilişkili veriler de silinmeli. Güvenlik, sahtecilik önleme veya yasal nedenle saklanan veriler açıklanmalı. (Uyum son tarihi 31 Mayıs 2024'e uzatılmıştı; kural yürürlükte.)

**Veri güvenliği formu:** Play'deki her uygulama, Play Console > App content bölümünde veri toplama ve paylaşma beyanını doldurmalı. TradeLog için beklenen beyanlar **[Tahmin]**: e-posta, ad ve kullanıcı kimliği (Firebase Auth); kullanıcının girdiği içerik ve finansal bilgi (işlem kayıtları); aktarımda şifreleme; silme talebi mekanizması ve web URL'si. Firebase SDK'larının (Analytics, Crashlytics varsa) topladığı veriler de beyan edilmeli.

**Finans / "yatırım tavsiyesi":** Play, finansal ürün ve hizmetleri "paranın ve kriptoparaların yönetimi veya yatırımı, **kişiselleştirilmiş tavsiye dahil**" olarak tanımlıyor. **Yayındaki tüm uygulamalar** (test kanalları dahil) Finansal özellikler beyanını doldurmalı; finansal özelliği olmayan uygulama "yok" diye beyan eder. İkili opsiyon yasak. Ülkeye göre lisans istenen hizmetler var. TradeLog'un beyanı **"finansal hizmet sunmuyor"** olmalı. Uygulamada **kişiselleştirilmiş al/sat sinyali, "yatırım tavsiyesi" gibi görünecek metin veya özellik bulunmamalı**. İstatistikler (kazanma oranı, ortalama R vb.) geçmiş kayıtların analizi olarak sunulmalı, yönlendirici öneri olarak değil **[Tahmin: politika metni okunamadı, risk azaltma önerisi]**. SPK mevzuatı (yatırım danışmanlığı) için ayrıca hukuk görüşü önerilir **[Tahmin]**.

**Yapılacaklar**
1. Statik bir "Hesap ve veri silme" web sayfası (ör. `tradelog.../hesap-sil`): giriş yapıp silme ya da form ile talep. Bu URL Veri güvenliği formuna girilecek.
2. Veri güvenliği formunu, kullanılan Firebase SDK listesine göre doldur.
3. Finansal özellikler beyanı: "finansal özellik yok". Mağaza metninde sorumluluk reddi ("yatırım tavsiyesi değildir").
4. Gizlilik politikası URL'si (her iki mağaza için zorunlu) **[Tahmin: bu oturumda kaynak okunmadı, ama bilinen zorunluluk]**.

---

## 5. Ek bulgular (takvim) — hepsi [Doğrulandı]

| Tarih | Gereklilik | Kaynak | TradeLog etkisi |
|---|---|---|---|
| 30 Eyl 2026 (yürürlükte) | Android geliştirici doğrulaması. Play uygulamalarının paket adları kayıtlı olmalı; yeni uygulamalarda Play Console otomatik kaydediyor. Kurum kaydı için **D-U-N-S** zorunlu (temini 28 güne kadar sürebilir). Play kayıt ücreti **25 USD**. Küresel uygulama 2027'de. | https://developer.android.com/developer-verification , https://developer.android.com/developer-verification/guides/faq | Hesap açarken kimlik doğrulaması gerekir. Play App Signing kullan. |
| 27 Oca 2027 | Konum, kişiler gibi izin politikası güncellemeleri | https://developer.android.com/distribute/play-policies | Bu izinler kullanılmıyorsa etkisi yok. Manifest'i temiz tut. |
| **1 Şub 2027** | Android 15+ hedefleyen uygulamaların güncellemeleri **16 KB sayfa boyutunu** desteklemeli, yoksa yayınlanamaz | https://developer.android.com/guide/practices/page-sizes | Capacitor çekirdeği ağırlıkla Java/Kotlin. Native `.so` getiren eklenti varsa APK Analyzer ve `zipalign -P 16` ile kontrol et. AGP 8.5.1+ kullan. |
| 15 Şub 2027 | Bellek kullanımı ve DEX optimizasyonu eşikleri | play-policies | R8/minify açık olmalı. WebView bellek kullanımını izle. |
| **Nisan 2027** | Uyarlanabilir kalite **Tier 3** (katlanabilir cihazda letterbox olmadan tam ekran, döndürme ve katlamada durum korunması) + yeni uygulama/güncellemelerde **3 katlanabilir ekran görüntüsü** (2 telefon görüntüsüne ek olarak) | https://developer.android.com/blog/posts/google-play-adaptive-quality-standards | Duyarlı web düzeni avantaj sağlar. Portre kilidi kullanma. Katlanabilir emülatörden ekran görüntüsü al. |
| **Ağustos 2027** | Yeni uygulama ve güncellemeler **API 37** hedeflemeli | Bölüm 1 | Geçiş planı. |

---

## Riskler

1. **Apple 4.2 / 4.2.2 reddi (yüksek):** Capacitor kabuğu "paketlenmiş web sitesi" olarak görülebilir. Önlem: gömülü varlıklar, çevrimdışı çalışma, yerel özellikler (biyometrik kilit, bildirim, paylaşım/dışa aktarma), net inceleme notları.
2. **Apple 4.8 reddi (kesin, önlem alınmazsa):** Yalnızca Google girişiyle gönderilen iOS sürümü reddedilir. Apple ile Giriş zorunlu.
3. **Hesap silme eksikliği (kesin red, iki mağazada):** Uygulama içi silme + Apple token iptali + Play için web silme sayfası.
4. **Finans algısı (orta):** "Trading" kelimesi Apple 3.2.1(viii) / 5.1.1(ix) ve Play Finansal Hizmetler incelemesini tetikleyebilir. Bireysel hesapla gönderimde risk daha yüksek **[Tahmin]**. Önlem: açık sorumluluk reddi, tavsiye niteliğinde içerik olmaması, gerekirse kurum hesabı.
5. **Play kapalı test takvimi (orta):** Kişisel hesapta 12 tester / 14 gün, ayrıca Google'ın "daha fazla test" talebi riski. Üretime çıkış **en az 3–5 hafta** kayabilir **[Tahmin]**.
6. **Doğrulanamayan Play metinleri (süreç riski):** support.google.com erişimi olmadığı için test şartı, hesap silme, Veri güvenliği ve finans maddeleri birincil kaynaktan okunamadı. Ağ izni sağlanıp yeniden doğrulanmalı.
7. **2027 takvimi yoğun:** 16 KB (Şub), Tier 3 + katlanabilir ekran görüntüleri (Nis), API 37 (Ağu). Her biri karşılanmazsa güncelleme yayınlanamaz.
8. **Sunucu tarafı ihtiyacı:** Apple token iptali için gizli anahtar sunucuda tutulmalı. Firebase Blaze (ücretli) plan ve Cloud Functions gerekebilir **[Tahmin]**.

## CEO'dan istenenler

1. **Play Console hesap türü kararı:**
   - *Kişisel hesap:* 25 USD tek seferlik ücret, devlet kimliğiyle kimlik doğrulaması. **12 tester × 14 gün kapalı test şartı geçerli.** Mağazada geliştirici adı olarak kişinin adı görünür ve iletişim bilgileri gösterilebilir **[Doğrulanamadı]**.
   - *Kurum hesabı:* 25 USD, **D-U-N-S numarası** (Dun & Bradstreet'ten ücretsiz, 28 güne kadar sürebilir), tüzel kişilik belgeleri. Kapalı test şartı yok **[Doğrulanamadı]**. Finans algısı riskine karşı daha güçlü konum.
   - **Öneri:** Şirket kurulu ya da yakında kurulacaksa kurum hesabı. D-U-N-S başvurusunu hemen başlatın; aynı numara Apple için de kullanılır.
2. **Apple Developer Program üyeliği:** Yıllık **99 USD** (yerel para birimiyle değişebilir). Apple hesabında iki faktörlü doğrulama zorunlu.
   - *Bireysel:* Yasal ad, adres (posta kutusu kabul edilmez).
   - *Kurum:* D-U-N-S, sözleşme yapabilen tüzel kişilik (DBA veya ticari unvan kabul edilmez), kurumu bağlama yetkisi olan bir Account Holder, kurum alan adına bağlı **çalışan bir web sitesi** ve kurum alan adlı **iş e-postası**.
3. **Alan adı + web sitesi:** Gizlilik politikası, hesap silme sayfası ve destek URL'si için (her iki mağaza; Apple kurum kaydı için de şart).
4. **Tester listesi (kişisel Play hesabı seçilirse):** 15–20 gönüllü, Google hesabı e-postalarıyla, 14+ gün aktif kullanım taahhüdü.
5. **Hukuk görüşü (önerilir):** "Yatırım tavsiyesi değildir" metni ve SPK/KVKK uyumu (Firestore veri konumu, aydınlatma metni).
6. **Firebase Blaze planı onayı:** Apple token iptali ve hesap silme için Cloud Functions **[Tahmin: ücretsiz kotada kalınabilir]**.
7. **Ağ izni:** Bu raporun [Doğrulanamadı] maddelerini kapatmak için ajan ortamına `support.google.com` (ve isteğe bağlı `play.google`, `android-developers.googleblog.com`) erişim izni.

---

## Kaynak listesi (hepsine erişim tarihi 2026-12-21)

Doğrudan okunan (Doğrulandı):
- https://developer.android.com/google/play/requirements/target-sdk
- https://developer.android.com/blog/posts/prepare-your-app-for-the-resizability-and-orientation-changes-in-android-17
- https://developer.android.com/blog/posts/google-play-adaptive-quality-standards
- https://developer.android.com/blog/posts/notes-from-google-play-2026
- https://developer.android.com/distribute/play-policies
- https://developer.android.com/guide/practices/page-sizes
- https://developer.android.com/developer-verification
- https://developer.android.com/developer-verification/guides/faq
- https://developer.android.com/developer-verification/guides/google-play-console
- https://developer.apple.com/app-store/review/guidelines/
- https://developer.apple.com/news/?id=92th7e5i
- https://developer.apple.com/news/?id=7j1f99yf
- https://developer.apple.com/support/offering-account-deletion-in-your-app/
- https://developer.apple.com/programs/enroll/

Erişilemeyen (Doğrulanamadı; URL'ler arama sonuçlarında görüldü):
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://support.google.com/googleplay/android-developer/answer/14151465
- https://support.google.com/googleplay/android-developer/answer/13849271
- https://support.google.com/googleplay/android-developer/answer/9876821
- https://android-developers.googleblog.com/2023/11/ensuring-high-quality-apps-on-google-play.html
- https://android-developers.googleblog.com/2023/04/giving-people-more-control-over-their-data.html
- https://android-developers.googleblog.com/2024/03/designing-your-account-deletion-experience-google-play.html
- https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens (açıldı, içerik yüklenmedi)
