# Aşama 3 — Kart 3.1: Capacitor kabuğu + Android projesi (+ A3-05)

Dal: `kart31-capacitor` (`app-store` 432ebd8'den). Push yapılmadı, iş akışı tetiklenmedi. `main`, `app-store`, `.github/workflows/build-apk.yml` (TWA) ve `docs/BACKLOG.md` değişmedi.

| Commit | İş |
|---|---|
| `ddf35df` | Capacitor 9.2.1 bağımlılıkları, `capacitor.config.json`, ham `android/` (`npx cap add android`, Gradle wrapper dahil) |
| `def763c` | Android özelleştirmesi: SDK düzeyleri, dikey yön, koyu tema, ikon/açılış, `scripts/android-kimlik.mjs`, `scripts/android-ikonlar.py` |
| `947d3d7` | `src/platform.js`; yerelde SW kaydı yok; A3-05 "Ekrandan Al" yerelde gizli; `tests/regression/platform.spec.mjs` |
| `df98684` | `.github/workflows/android.yml` (debug APK) |
| (bu rapor) | `docs/raporlar/asama3-kart31-capacitor.md` |

**Sonuç:** `CI=1 npm test` **284/284** yeşil (282 eski + 2 yeni). `CI=1 npm run test:prod` **5/5** yeşil. `vite build` uyarısız, `check:dist` iki klasörde de geçiyor. `npx cap sync android` çalışıyor ve izlenen dosyaları değiştirmiyor. `android.yml`, actionlint 1.7.12 + shellcheck ile temiz. **Gradle derlemesi yerelde denenemedi:** Android SDK yok ve `dl.google.com` bu oturumun ağında kapalı (403). `maven.google.com` da `dl.google.com`'a yönlendiriyor, yani AGP ve androidx bile indirilemiyor. İlk gerçek doğrulama CI'da yapılacak (§6).

---

## 1. Sürüm seçimleri

| Bileşen | Seçim | Gerekçe / kaynak |
|---|---|---|
| Capacitor | **9.2.1** (`@capacitor/core`, `@capacitor/android`; `@capacitor/cli` devDependency), tam sürüm | `npm view @capacitor/core dist-tags`: `latest` = 9.2.1 (2026-12-22). 9.0.0, 2026-11-30'da çıktı. 8.x hattı `latest-8` = 8.7.2 olarak sürüyor |
| Node (CLI için) | **24** | `@capacitor/cli@9.2.1` `engines.node: ">=24.0.0"`. CLI, Node 22'de `[fatal] The Capacitor CLI requires NodeJS >=24.0.0` hatası veriyor (denendi). Yerelde `cap` komutları npm'deki `node-linux-x64@24.24.0` paketiyle koşturuldu. Testler Node 22'de çalışmaya devam ediyor; `npm ci` Node 22'de yalnızca EBADENGINE uyarısı verir, kurulum tamamlanır (yerelde denendi) |
| Java | **21** | Capacitor 9 Android kütüphanesi (`node_modules/@capacitor/android/capacitor/build.gradle`) ve üretilen `app/capacitor.build.gradle`: `sourceCompatibility/targetCompatibility JavaVersion.VERSION_21`. JDK 17 ile derlenemez |
| AGP / Gradle | AGP **9.4.1**, Gradle wrapper **9.8.2** | Capacitor 9 şablonunun değerleri (`android/build.gradle`, `gradle-wrapper.properties`). Wrapper depoda (`gradlew`, `gradle-wrapper.jar`, `.properties`) |
| `targetSdk` | **36** | Play kuralı: 31 Ağu 2026'dan beri API 36 zorunlu (asama1-magaza-kurallari.md §1). Ağustos 2027'de API 37 olacak. 37'ye geçilince büyük ekranlarda dikey kilit yok sayılır. Bugün 36 bu kilidi korur |
| `compileSdk` | **37** (kartta 36 yazıyordu, bilinçli sapma) | Capacitor 9 şablonu ve kütüphanesi varsayılan olarak 37 ile derler. Sabitlediği androidx sürümleri (core 1.19.1, activity 1.13.0, webkit 1.17.1…) AAR meta verisinde 36'dan yüksek bir `minCompileSdk` isteyebilir. Bunu `dl.google.com` kapalı olduğu için **doğrulayamadım [Doğrulanamadı]**. `compileSdk` yalnızca derleme anındaki API tanımlarıdır. Çalışma davranışını ve Play uyumluluğunu `targetSdk` belirler. 36'ya indirmek tek satır (`android/variables.gradle`), ama CI'da "requires compileSdk 37" hatası çıkarsa geri alınmalı |
| `minSdk` | **26** (Android 8.0) | Capacitor 9'un kendi kütüphanesinin alt sınırı (`minSdkVersion … : 26`). Daha düşüğü desteklenmez. Uyarlanabilir ikon (API 26+) her cihazda geçerli olur. Android 8 altı cihazlar Play'de çok küçük bir pay **[Tahmin]** |

16 KB sayfa boyutu (1 Şubat 2027): Capacitor çekirdeği saf Java/WebView, yerel `.so` kütüphanesi yok **[Tahmin: kaynakta `jniLibs`/CMake yok; CI'daki APK denetimi kesinleştirir]**. CI adımı APK'daki `.so` dosyalarını sayar. Eklentilerle `.so` gelirse `zipalign -c -P 16` ile hizalamayı denetler.

`npm audit`: `@capacitor/cli` yeni "high" bulgular getiriyor (`plist`, `xcode`, `native-run` zinciri). Bunlar iOS ve cihaz araçları, yalnızca geliştirme anında çalışıyor, uygulama paketine girmiyor. Firebase ve `xlsx` bulguları önceden vardı.

## 2. Paket adı GEÇİCİ — değiştirme talimatı

`appId` = **`com.calojemax.tradelog`** ve `appName` = **`TradeLog`** **geçicidir** (CEO onayı bekleniyor, A3-00). Paket adı Play Console'a ilk yüklemeden sonra **asla değiştirilemez**. İlk AAB yüklemesinden (Kart 3.6) önce kesinleşmeli.

**Tek kaynak:** kökteki `capacitor.config.json` (`appId`, `appName`). Adımlar:

```bash
# 1) capacitor.config.json içinde "appId" ve/veya "appName" değerini düzenle
# 2) Android projesine uygula (build.gradle namespace+applicationId, strings.xml, MainActivity paketi/klasörü):
node scripts/android-kimlik.mjs
# 3) Denetle (CI de bunu çalıştırır, tutarsızlıkta iş düşer):
node scripts/android-kimlik.mjs --check
# 4) Web derlemesi ve eşitleme (Node 24 gerekir):
npm run build && npx cap sync android
# 5) Commit: capacitor.config.json + android/app/build.gradle + strings.xml + MainActivity.java taşınması
```

Betik, paket adını Android kuralına göre doğrular (en az iki parça, harfle başlama, `[A-Za-z0-9_]`). `appName` XML için kaçışlanır (`&` → `&amp;`). Gidiş-dönüş denendi: `com.ornek.deneme_app` / `Trade & Log` → `--check` geçti → geri alındı, `git status` temiz. `appName` cihazda ikonun altındaki addır. Mağaza listesindeki ad Play Console'da ayrıca girilir.

## 3. Android projesi

- `android/` repoda. Build çıktıları Capacitor'ın `android/.gitignore`'u ile dışarıda: `build/`, `.gradle/`, `local.properties`, `*.apk/*.aab`. `cap sync`'in ürettikleri de dışarıda: `app/src/main/assets/public`, `assets/capacitor.config.json`, `capacitor.plugins.json`, `res/xml/config.xml`, `capacitor-cordova-android-plugins/`. Bunları CI her koşuda yeniden üretir.
- **Yön:** `AndroidManifest.xml` → `android:screenOrientation="portrait"` (manifest.json `"orientation": "portrait"` ile aynı). targetSdk 37'de büyük ekranlarda bu kilit yok sayılacak (Ağu 2027).
- **Tema:** `values/colors.xml` + `styles.xml`: pencere zemini `#0a0a0f`. Uygulama edge-to-edge çalışıyor (`MainActivity` → `EdgeToEdge.enable`). `index.html`'de `viewport-fit=cover` olmadığından WebView sistem çubuklarının içine yerleşiyor (`SystemBars.insetsHandling: "native"`). Çubukların arkası koyu, simgeleri açık renkli (`SystemBars.style: "DARK"`).
- **Açılış ekranı:** Android 12+ sistem açılışı: `windowSplashScreenBackground` = #0a0a0f, simge = uyarlanabilir ikon. Eski sürümlerde `@drawable/splash`: #0a0a0f zemin, ortada logo, dikey ve yatay, 5 yoğunluk.
- **İkonlar:** `scripts/android-ikonlar.py` (Pillow) `icons/icon-512.png` ve `icons/icon-maskable-512.png`'den üretir. Çıktılar commit'li, CI bu betiği çalıştırmaz.
  - Uyarlanabilir ikonda ön plan maskable ikondur. Dış siyah zemin şeffaf yapıldı, ikon 108 dp tuvalin 82,5 dp'lik ortasına ölçeklendi. Böylece W3C'nin %80'lik güvenli dairesi, Android'in 66 dp güvenli dairesine denk geliyor. Arka plan `#0A0A0F`.
  - Eski tip (`ic_launcher.png`) ve yuvarlak (`ic_launcher_round.png`) yedekler de üretildi. Şablonun Capacitor logosu (`drawable-v24/ic_launcher_foreground.xml`, `drawable/ic_launcher_background.xml`) silindi.
  - Tematik (tek renkli, Android 13+) ikon katmanı **yok**. İstenirse ayrı bir iş olarak eklenebilir.
- Şablonun örnek testleri (`ExampleInstrumentedTest` "com.getcapacitor.app" paketini sabit yazıyordu) silindi.

## 4. Web katmanı (web davranışı aynı)

- `src/platform.js`: `getPlatform()` ('web' | 'android' | 'ios'), `isNativePlatform()`, `markPlatform()`. Yerelde `<html data-platform="android">` koyar. Web'de DOM'a dokunmaz. Kaynak `@capacitor/core` `Capacitor`. Yerel kabuk `window.Capacitor`'ı (native bridge) sayfa betiklerinden önce enjekte eder.
- **SW:** `index.html`'deki satır içi kayıt `window.Capacitor.isNativePlatform()` true ise atlanır. Dosyalar zaten APK içinde ve `https://localhost` kökeninden sunuluyor. `main.js` yerelde SW güncelleme bildirimini de kurmaz. Web'de kayıt satırı aynen duruyor (`check:dist` dizgesi korunuyor).
- **A3-05:** `src/features/images/capture.js`'te tek satırlık değişiklik: `canCapture = !isNativePlatform() && …`. Yerelde "🖥 Ekrandan Al" çizilmez. "📋 Yapıştır" ve sürükle-bırak kalır. Düğme web'de zaten yalnızca `pointer: fine` (fare) cihazlarda çıkıyordu. Yerel kontrol, fareli tablet ve Chromebook durumunu kapatıyor. Kart 12 aynı klasörde çalışıyor: çakışma olursa bu iki satır (import + `canCapture`) korunmalı.
- **Boyut:** ana JS parçası 100,06 → 108,05 KB (gzip 28,99 → 32,06 KB). Fark `@capacitor/core`'dan geliyor. Kart 3.2/3.3'teki eklentiler zaten buna ihtiyaç duyacak.
- **Firebase bu kartta değişmedi.** WebView'da `signInWithPopup` çalışmaz (yeni pencere açılamaz). Yerel Google girişi Kart 3.2'de. Girişsiz yerel mod (IndexedDB/localStorage) çalışır. Bu, taklit yerel kabukta test edildi (K31-02). Ek risk **[Doğrulanamadı]**: Firebase API anahtarında HTTP referrer kısıtı varsa `https://localhost` kökeninden Firestore/Auth istekleri reddedilebilir. Kart 3.2'de konsolda kontrol edilmeli (kural 4: değişiklik CEO onayıyla).
- **Testler:** `tests/regression/platform.spec.mjs` (yalnızca masaüstü projesi):
  - **K31-01 (web):** `data-platform` yok, SW kayıtlı, "Ekrandan Al" ve "Yapıştır" görünüyor.
  - **K31-02 (taklit yerel kabuk):** `addInitScript` ile `window.androidBridge` ve `window.Capacitor` enjekte ediliyor. `data-platform=android`, SW kaydı 0, "Ekrandan Al" yok, girişsiz işlem ekleme IndexedDB'ye yazılıyor.
  - `capture.js` değişikliği geri alınınca K31-02 düşüyor (denendi).

## 5. TWA ile yan yana kurulum

- Mevcut TWA: paket `com.tradelog.app`, `build-apk.yml` (değişmedi). Yeni uygulama `com.calojemax.tradelog` (geçici). Paket adları farklı olduğu için **aynı cihaza ikisi birlikte kurulur**, biri diğerini güncellemez ya da silmez.
- Debug APK, Android SDK'nın debug anahtarıyla imzalı. CI'daki her koşu yeni bir debug anahtarı üretebilir **[Tahmin: runner'da `~/.android/debug.keystore` kalıcı değil]**. Bu durumda yeni APK'yı eskisinin üstüne kurmak "imza uyuşmuyor" hatası verir. Çözüm: önce debug uygulamayı kaldırmak. TWA bundan etkilenmez.
- **Veri paylaşılmaz:** TWA, Chrome'un `calojemax.github.io` depolamasını kullanır. Capacitor uygulaması kendi WebView'unda `https://localhost` kökenini kullanır. İkisinin IndexedDB/localStorage'ı ayrıdır. Taşıma yolları: JSON YEDEK (bugün çalışıyor) ya da Kart 3.2 sonrası bulut eşitleme. Ayrıntı Kart 3.9'da.
- İki ikonun da altında "TradeLog" yazabilir (TWA kısa adı da "TradeLog"). Test sırasında karışmasın diye `appName` geçici olarak farklı verilebilir (§2'deki betikle, tek satır).

## 6. CI'da nasıl doğrulanır

`.github/workflows/android.yml`:
- **Tetikleyiciler:** `app-store`'a push ve `workflow_dispatch`.
- **Ortam:** runner `ubuntu-24.04` (sabit). Eylemler SHA'ya sabit: checkout v7.0.1, setup-node v7.2.0, setup-java v6.3.0, setup-android v4.0.4, setup-gradle v6.5.0, upload-artifact v7.0.2. SHA'lar `git ls-remote` ile alındı (etiket nesnesi değil, işaret ettiği commit).
- **Adımlar:**
  1. `npm ci`
  2. `node scripts/android-kimlik.mjs --check`
  3. `npm run build`
  4. `npx cap sync android`
  5. Java 21 kurulumu
  6. setup-android: yalnızca `platform-tools` istenir ve lisanslar kabul edilir. Eksik platform ve build-tools'u AGP kendisi indirir.
  7. setup-gradle: önbellek ve wrapper doğrulaması
  8. `./gradlew assembleDebug`
  9. APK denetimi
  10. `tradelog-android-debug` artefaktı (14 gün)
- Secrets yok, imzalı AAB yok (Kart 3.6).

Patron push ettikten sonra şunlara bakılmalı:
1. Actions → "Android (Capacitor) debug APK" koşusu yeşil olmalı. "Android kimliği … tutarlı" adımı `appId=com.calojemax.tradelog` yazmalı.
2. "Debug APK" logunda `BUILD SUCCESSFUL` görünmeli. Gradle 9.8.2 wrapper'ı kullanılmalı ("Downloading https://services.gradle.org/distributions/gradle-9.8.2-all.zip").
3. Özet sayfasında (Step Summary) aapt2 çıktısı şunları göstermeli: `package: name='com.calojemax.tradelog'`, `sdkVersion:'26'`, `targetSdkVersion:'36'`, `application-label:'TradeLog'`. `.so sayısı` beklenen değer 0.
4. Artefakt `tradelog-android-debug` içinde `app-debug.apk` olmalı.
5. Olası hata: "Dependency … requires compileSdk 37" → zaten 37. `compileSdk` 36'ya indirilirse bu hata beklenir (§1). SDK lisansı ya da platform indirme hatası çıkarsa `setup-android` `packages`'a ilgili platform eklenir. Bunu loga bakmadan yapmayın, paket adları değişiyor.

Yerel doğrulama: actionlint 1.7.12 (`go install`) + shellcheck (pip `shellcheck-py`), bulgu yok.

## 7. Elle test listesi (cihaz/emülatör, debug APK)

1. APK kurulumu: TWA kuruluyken yeni APK kurulur, iki ikon ayrı görünür, TWA açılıp eski verisini gösterir (kural 1).
2. İkon: launcher'da daire ve yuvarlatılmış kare maskelerde logo kesilmez, zemin koyu (#0a0a0f).
3. Açılış: soğuk açılışta beyaz flaş yok. Koyu zemin + ikon, ardından uygulama.
4. Yön: cihaz döndürülünce uygulama dikey kalır.
5. Sistem çubukları: durum ve gezinme çubuğu koyu zeminde, simgeler açık renkli. İçerik çubukların altına girmiyor (başlık ve alt sekmeler tam görünür).
6. Girişsiz yerel mod: işlem ekle, uygulamayı kapat/aç, işlem duruyor (IndexedDB kalıcı).
7. "+ Ekle" → görsel alanında "🖥 Ekrandan Al" yok. Dosya/galeri seçimi ve kırpma çalışıyor.
8. JSON YEDEK indir ve geri yükle. Excel indirme: WebView'da indirme davranışı **[Doğrulanamadı]**, Kart 3.3'te Filesystem + Share ile çözülecek. Sonucu not et.
9. Çevrimdışı: uçak modunda soğuk açılış. Uygulama açılır (dosyalar APK'da, SW yok), yerel kayıt çalışır.
10. ☁ GİRİŞ: popup girişinin çalışmaması beklenir (Kart 3.2). Uygulama çökmemeli, yerel mod sürmeli. Görülen davranışı not et.
11. Geri tuşu: açık modal kapanır, ana ekranda uygulamadan çıkar. Davranışı not et (Kart 3.3).
12. chrome://inspect ile WebView konsolu: SW kaydı yok, `document.documentElement.dataset.platform === 'android'`, kırmızı hata yok.

## 8. Açık noktalar

- CEO: kesin paket adı ve uygulama adı (A3-00). Değiştirme §2'deki betikle yapılır.
- `compileSdk` 37 (kartta 36). CI sonucu ve androidx AAR meta verisi görülünce kesinleşir.
- `test.yml` hâlâ Node 22. Capacitor CLI testlerde çağrılmıyor, ama `npm ci`'daki EBADENGINE uyarısı CI logunda kontrol edilmeli. İstenirse `test.yml` ayrı bir kartta Node 24'e alınır (bu kartta dokunulmadı).
- Ağ: `dl.google.com` (Android SDK ve Google Maven) bu bulut oturumunda kapalı. Yerelde Gradle derlemesi için ağ izin listesine eklenmesi ve SDK kurulumu gerekir.
