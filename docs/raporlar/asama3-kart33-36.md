# Aşama 3 — Kart 3.3 (yerel eklentiler) + Kart 3.6 (imzalı AAB iş akışı)

Dal: `kart33-eklentiler` (`app-store` bc4bf30'dan). Push yapılmadı, iş akışı tetiklenmedi. `main`, `app-store`, `.github/workflows/build-apk.yml` (TWA), `.github/workflows/android.yml`, `docs/BACKLOG.md` ve `src/sync/` değişmedi.

| Commit | İş |
|---|---|
| `1ed809b` | `@capacitor/app` 9.0.3, `camera` 9.0.2, `filesystem` 9.0.0, `share` 9.0.3 (tam sürüm, `latest`). `npx cap sync android` → `capacitor.settings.gradle`, `app/capacitor.build.gradle` |
| `2c14ae3` | Dışa aktarma: yerelde önbelleğe yaz + paylaş (`src/features/export/native-share.js`, `excel.js`, `json-backup.js`) |
| `d4cdee6` | Görsel: kamera/galeri (`src/features/images/native-picker.js`). Geri tuşu: `src/ui/native-back.js`. `modal-history.js` kapatma mantığını dışa açıyor |
| `54b7c3f` | Testler: `tests/regression/yerel-eklentiler.spec.mjs` (K33-01..07), `tests/helpers/yerel-kabuk.mjs` |
| `2d75d19` | Gradle imza ve sürüm ortam değişkenlerinden okunuyor. `package.json` `"version": "1.0.0"`. `.gitignore`'a keystore uzantıları. `proguard-rules.pro` denetimi |
| `e97d26c` | `.github/workflows/android-release.yml` |

**Sonuç:** `CI=1 npm test` **312/312** yeşil, üç kez koşuldu. Yeni testler 7, kalan artış `app-store`'daki önceki kartlardan. `CI=1 npm run test:prod` **5/5** yeşil, üç kez koşuldu. `vite build` uyarısız, `check:dist` iki klasörde de geçiyor. `npx cap sync android` 4 eklentiyi buluyor. `android-kimlik.mjs --check` geçiyor. actionlint 1.7.12 + shellcheck: `android-release.yml` ve `android.yml` temiz. **Gradle derlemesi (bundleRelease, R8) yerelde denenemedi:** bu oturumda Android SDK yok ve `dl.google.com` kapalı. İlk gerçek doğrulama CI'da yapılacak (§7).

Web ana parçası 109,25 → 111,02 KB (gzip 32,46 → 33,24 KB). Yerel modüller (`native-back`, `native-picker`) ve eklentiler dinamik import ile ayrı parçalarda, web'de hiç yüklenmiyorlar. Artışın kaynağı Vite'ın preload yardımcısı ve küçük `native-share` modülü.

---

## 1. Dışa aktarma (TR-244)

- **Web:** değişmedi. `XLSX.writeFile` ve `<a download>` Blob aynen duruyor, dosya adları da aynı. TR-151/156 ve K33-07 bunu denetliyor.
- **Yerel:** `shareFileNative()`:
  1. `Filesystem.writeFile({ path, data, directory: CACHE, encoding? })` ile dosyayı önbelleğe yazar.
  2. Ardından `Share.share({ title, dialogTitle, files: [uri] })` ile sistem paylaşım sayfasını açar.
  - Share'in FileProvider'ı şablondaki `file_paths.xml` → `cache-path` ile kapsanıyor.
- **JSON yedek:**
  - İçerik aynı `JSON.stringify(trades)` dizgesi, UTF-8 (`Encoding.UTF8`).
  - K33-01 aynı IndexedDB ile web indirmesini ayrı bir sayfada üretiyor ve iki çıktıyı **bayt bayt** karşılaştırıyor (Türkçe karakter ve emoji içeren veriyle).
  - Dizge eşzamanlı üretiliyor. Bunun nedeni P&L onarımının yedeği aldıktan hemen sonra `trades`'i değiştirmesi.
- **Excel:** aynı çalışma kitabı `XLSX.write(wb, { type: 'base64' })` ile üretilip ikili olarak yazılıyor. K33-02 dosyayı Node'da açıp TR-151'deki içerik denetimlerini yapıyor.
- **Bildirimler:**
  - Başarı: "✓ Yedek paylaşıldı (N işlem)" ve "✓ Excel paylaşıldı!".
  - Kullanıcı paylaşım sayfasını kapatırsa Android "Share canceled" döner. Bu durumda "… paylaşımı iptal edildi" gösteriliyor.
  - Yazma hatasında "⚠️ … kaydedilemedi: …" gösteriliyor (K33-03).
- Önbellek dosyası tarihli adla her seferinde üzerine yazılıyor. Android önbelleği gerektiğinde kendisi temizliyor.

## 2. Geri yükleme (JSON içe aktarma)

Standart yol kullanılıyor, **kod değişikliği yok**. Capacitor 9 Android kaynağında (`node_modules/@capacitor/android/.../BridgeWebChromeClient.java`) `onShowFileChooser` uygulanmış. `<input type=file>` sistem dosya seçicisini açıyor (`fileChooserParams.createIntent()` → `ACTION_GET_CONTENT`). `accept` içindeki `.json` uzantısı `MimeTypeMap` ile `application/json`'a çevrilip `EXTRA_MIME_TYPES` olarak veriliyor. `FileReader` WebView'da çalışıyor. K33-04, yerel kabukta bu girişin yakalanmadığını ve geri yüklemenin çalıştığını denetliyor. Ek eklentiye gerek yok.

Risk **[Doğrulanamadı]:** bazı dosya yöneticileri `.json` dosyasını `application/octet-stream` olarak bildiriyor. Bu durumda dosya seçicide soluk görünebilir. Cihazda denenmeli (§5, madde 4). Sorun çıkarsa çözüm tek satır: yerelde `accept`'e `*/*` eklemek.

## 3. Görsel ekleme (kamera / galeri)

- Yerelde üç gizli dosya girişine gelen tıklama `preventDefault` ile durduruluyor: `#f-screenshot`, `#icf-screenshot`, `#cf-screenshot`. Yerine alttan bir seçim sayfası açılıyor: "📷 Kamera", "🖼 Galeri", "Vazgeç". Kaynağı kullanıcı seçiyor.
  - Kamera: `Camera.takePhoto({ quality: 90, correctOrientation: true, saveToGallery: false, editable: 'no' })`.
  - Galeri: `Camera.chooseFromGallery({ allowMultipleSelection: false })`. Orijinal dosya korunuyor, kırpma ve küçültmeyi uygulama yapıyor.
  - `getPhoto` / `CameraSource.Prompt` 9.x'te **deprecated**. Eklenti kaynak seçimini uygulamanın kendi arayüzüne bırakıyor, bu yüzden seçim sayfası bizde.
- Sonucun `webPath`'i (Capacitor yerel sunucusu) `fetch` ile Blob olarak okunuyor ve mevcut `feedImageToInput` ile ilgili girişe veriliyor. Bu `change` olayını tetikliyor: `handleScreenshot` / `handleCloseScreenshot` / `handleInlineCloseScreenshot`. Ardından kırpma ve `encode.js` (Kart 12) **aynen** çalışıyor. K33-05 2000×1500 PNG'nin kırpılıp uzun kenarı ≤ 1600 olan WebP/JPEG'e dönüştüğünü denetliyor.
- Vazgeçme ("No picture taken", "…cancel…") sessiz geçiyor. Önizleme görseline dokunmak yalnızca yeniden kırpmayı açıyor, seçim sayfası açılmıyor. Web'de aynı dokunuş hem kırpmayı hem dosya seçiciyi açıyor. Bu web davranışı değiştirilmedi.
- **İzinler: AndroidManifest değişmedi.**
  - `CAMERA` izni bildirilmedi. Eklenti izin bildirilmediğinde izin istemiyor (`CameraPlugin.kt`: `isPermissionDeclared(CAMERA)` false ise GRANTED kabul ediyor). Fotoğrafı sistem kamera uygulaması `ACTION_IMAGE_CAPTURE` ile çekiyor.
  - Galeri Android 11+ sistem **fotoğraf seçicisini** kullanıyor. `READ_MEDIA_IMAGES` ya da `READ_EXTERNAL_STORAGE` istenmiyor. Eklenti README'si yalnızca `saveToGallery: true` için depolama izni istiyor, bu seçenek kullanılmıyor.
  - Eklentinin kendi manifesti yalnızca `<queries>` (IMAGE_CAPTURE, GET_CONTENT, PICK) ekliyor, izin eklemiyor.
  - Eski cihazlar için fotoğraf seçici yedeği (`ModuleDependencies` servisi) **eklenmedi**. O cihazlarda eklenti `ACTION_OPEN_DOCUMENT`'a düşüyor. İstenirse ayrı iş olarak eklenir.
  - Play'deki "Fotoğraf ve video izinleri" beyanı gerekmiyor **[Tahmin: READ_MEDIA_* bildirilmediği için]**.

## 4. Donanım geri tuşu (TR-243)

`App.addListener('backButton')` kuruluyor. Bu, Capacitor'ın varsayılan davranışını kapatıyor. Sıra şöyle:
1. Görsel kaynağı sayfası açıksa kapanır.
2. `modal-history.js`'in kapattığı modallardan biri açıksa `history.back()` çağrılır. Bunlar: işlem detayı/kapanış, pozisyon ekle, kısmi kapanış, kontrol listesi, kırpma. **Web'deki popstate yolu yeniden kullanılıyor** (Kart 4). `canGoBack` false ise modal doğrudan kapatılır. Kapatma gövdesi `closeHistoryModals()` olarak dışa açıldı, web davranışı aynı (TR-172 yeşil).
3. Başka bir açık `.modal-overlay` varsa (ör. P&L onarımı) ya da senkron/yedek menüsü açıksa kapanır.
4. Açık bir şey yoksa `App.minimizeApp()` çağrılır, yani uygulama arka plana alınır. **Önerim ve uygulanan:** Android 12+ kök ekranda zaten böyle davranıyor. Süreç ve durum korunuyor, taslak da kayıtlı. "Çıkmak istiyor musun?" onayı Android tasarım rehberine aykırı, bu yüzden eklenmedi. `exitApp` kullanılmıyor.

K33-06 bu adımların hepsini sırayla denetliyor (detay modalı canGoBack true/false, kırpma, kaynak sayfası, menü, arka plana alma).

## 5. Elle cihaz test listesi (Kart 3.3, debug APK)

1. **Excel (TR-244):** ↓ EXCEL'e dokun. Paylaşım sayfası açılmalı. Drive'a ya da Dosyalar'a kaydet. Dosya Sheets/Excel'de açılmalı ve iki sayfası olmalı (İşlemler, Özet). Paylaşım sayfasını geri ile kapat: "Excel paylaşımı iptal edildi" görünmeli.
2. **JSON yedek (TR-244):** ⇅ YEDEK → JSON yedek indir → Dosyalar'a kaydet. Dosya adı `tradelog-yedek-YYYY-AA-GG.json` olmalı. Aynı veriyle web'den alınan yedekle boyutu aynı olmalı.
3. **TWA → Capacitor göçü (TR-245):** TWA'dan alınmış JSON yedek Capacitor uygulamasında geri yüklenebilmeli.
4. **Geri yükleme:** "Yedekten geri yükle" sistem dosya seçicisini açmalı. Drive ve Dosyalar'daki `.json` dosyası seçilebilir olmalı (soluk görünmemeli) ve onay → "N eklendi, M güncellendi" görünmeli.
5. **Galeri:** + Ekle → görsel alanı → Galeri. Android 13+ cihazda sistem fotoğraf seçicisi açılmalı, **izin penceresi çıkmamalı**. Seçimden sonra kırpma açılmalı. ✓ UYGULA → önizleme görünmeli. Kaydet, kapat/aç: görsel durmalı.
6. **Kamera:** görsel alanı → Kamera → çek → onayla → kırpma. Vazgeç → hata bildirimi çıkmamalı. Uygulama ayarlarında izin listesi "İzin yok" göstermeli. Kamera izni istenmemeli.
7. **Kapanış görselleri:** + Ekle'de KAPALI → kapanış görseli (sıkıştırma, kırpma yok) ve açık işlemin kapanış modalındaki görsel (kırpma). İkisi de kamera ve galeri ile denenmeli.
8. **Geri tuşu (TR-243):** işlem detayı açıkken geri → modal kapanmalı, uygulama açık kalmalı. Kırpma açıkken geri → kırpma kapanmalı. Görsel kaynağı sayfası açıkken geri → yalnızca sayfa kapanmalı. Yedek menüsü açıkken geri → menü kapanmalı. Hiçbir şey açık değilken geri → uygulama arka plana geçmeli. Son uygulamalardan dönülünce aynı ekran görünmeli (soğuk açılış olmamalı).
9. Hareketli gezinme (gesture navigation) ile 8. madde tekrarlanmalı. Android 13+ "predictive back" animasyonu ve davranışı not edilmeli **[Doğrulanamadı]**.
10. chrome://inspect konsolunda kırmızı hata olmamalı. `Capacitor.Plugins` içinde `App`, `Camera`, `Filesystem` ve `Share` görünmeli.

## 6. Kart 3.6: imzalı release AAB

### İş akışı `.github/workflows/android-release.yml`
- Ayrı dosya. `android.yml` debug APK olarak aynen kalıyor, ikisi paralel koşuyor.
- **Tetikleyiciler:** `app-store`'a push ve `workflow_dispatch`.
- **Eylemler:** android.yml ile aynı SHA'lara sabit.
- **Adımlar:**
  1. `npm ci`
  2. Kimlik denetimi
  3. Sürüm
  4. `npm run build`
  5. `cap sync`
  6. Java 21, setup-android, setup-gradle
  7. **İmza anahtarı tanımlı mı**
  8. **Keystore'u çöz** (koşullu)
  9. `bundleRelease`
  10. AAB denetimi
  11. Keystore'u sil (`always()`)
  12. Artefakt
- **Secrets yoksa:** "Keystore'u çöz" adımı **atlanır**. Log `imza anahtarı tanımlı değil, imzasız` der, ayrıca `::notice` düşer. AAB imzasız üretilir. Bu R8/minify'ı her push'ta doğrular. İş yeşil kalır. Artefakt adı `tradelog-android-release-imzasiz-<versionCode>`.
- **Secrets kısmen tanımlıysa:** iş, eksik adları sayan `::error` ile düşer. Değerler loglanmaz.
- **Secrets tamsa:**
  - Keystore `umask 077` ile `$RUNNER_TEMP/tradelog-release.keystore`'a çözülür.
  - `keytool -list -storepass:env` ile şifre ve takma ad derlemeden önce doğrulanır. Şifre komut satırına konmaz.
  - `ANDROID_KEYSTORE_FILE` ortam değişkeni ayarlanır.
  - `bundleRelease` sonrasında `jarsigner -verify` ("jar verified") çalışır. Yükleme sertifikasının SHA-256 parmak izi (gizli değil) Step Summary'ye yazılır.
- **Artefakt:** `app-release.aab` + R8 `mapping.txt`, 14 gün.
- Yerel benzetim: tamamen sahte, 1 günlük bir PKCS12 anahtar bu oturumda üretildi. Adımlar dört senaryoda koşuldu ve beklenen sonuçlar alındı: hiç secret yok → imzasız ve yeşil; eksik → hata; yanlış şifre/takma ad → hata; doğru → dosya bayt bayt aynı ve izin 600. Denetim adımındaki `jarsigner`/`keytool` komutları da sahte imzalı bir jar üzerinde denendi. Anahtar hemen silindi, hiçbir yere commit edilmedi.

### Gradle (`android/app/build.gradle`): değer yok
- `signingConfigs.release` yalnızca `ANDROID_KEYSTORE_FILE` varsa oluşturuluyor. `storePassword`, `keyAlias` ve `keyPassword` ortamdan okunuyor (`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`). Debug derlemesi ve `android.yml` etkilenmiyor.
- `versionName` = `package.json` `"version"`. Bu alan bu kartta eklendi: `1.0.0`. `package.json`'da eklentiler dışındaki tek değişiklik bu, kartın "versionName package.json'dan" maddesi için gerekli. X.Y.Z biçiminde değilse derleme açık hatayla durur.
- `versionCode` = `TRADELOG_VERSION_CODE`, yoksa 1. 1..2 100 000 000 dışı değer ya da sayı olmayan değer derlemeyi durdurur.
- Ön bölüm (JsonSlurper, doğrulamalar) yerel Gradle 8.14.3 ile ayrı bir betikte denendi: package.json'da sürüm yokken hata; 42 → 42; `0x1` ve 2100000001 → hata.

### versionCode önerisi: `GITHUB_RUN_NUMBER` tabanlı (uygulandı)
`versionCode = run_number + VERSION_CODE_OFFSET` (iş akışında `env`, şimdilik 0).
- **Artıları:** Her koşu kendiliğinden artar, elle iş ve unutma riski yok. Play versionCode'un yalnızca artmasını istiyor. Aynı koşunun yeniden denenmesi (`run_attempt`) aynı kodu verir. Bu doğru, çünkü commit de aynı.
- **Eksileri ve önlem:** İş akışı yeniden adlandırılır ya da silinirse sayaç 1'den başlar. O zaman `VERSION_CODE_OFFSET` Play'deki son kodun üstüne çıkarılır. Her push bir kod tüketir, aralıklar sorun değil.
- Etiket tabanlı (`v1.2.3` → 10203xx) alternatifi sürüm disiplini ister ve her yayında etiket gerektirir. Mağaza süreci oturunca istenirse ona geçilebilir **[Tahmin]**.
- versionName elle yükseltilir: `package.json` `"version"`.

### R8 / ProGuard denetimi (release'te `minifyEnabled true`)
- **Capacitor çekirdeği:** `consumerProguardFiles` ile kendi kurallarını getiriyor. Bunlar `@CapacitorPlugin` sınıflarını, `@PluginMethod`, `@PermissionCallback` ve `@ActivityCallback` yöntemlerini ve `Plugin` alt sınıflarının tamamını koruyor. Eklentiler `capacitor.plugins.json`'dan adla, yansımayla yükleniyor.
- **Dört eklenti:** hepsi `consumerProguardFiles` bildiriyor. Sınıfları yukarıdaki kuralla korunuyor.
- **ioncamera-android 1.1.0 / ionfilesystem-android 2.0.0 AAR'ları:** Maven Central'dan indirilip incelendi. Consumer kuralı yok. Yansıma kullanılmıyor. Model sınıflarında yalnızca Gson `@SerializedName` notu var, Gson hiçbir yerde çağrılmıyor.
- **`@JavascriptInterface` köprüsü:** `proguard-android-optimize.txt` ile korunuyor.
- **Firebase:** yerel SDK yok, JS SDK WebView'da çalışıyor. R8 kuralı gerekmiyor. Kart 3.2'de yerel giriş eklentisi gelirse onun kuralları denetlenmeli.
- `proguard-rules.pro`'ya yalnızca satır numaralarını koruyan iki satır eklendi (okunur yığın izleri için). Kesin doğrulama CI'daki ilk `bundleRelease` ve cihaz testi ile yapılacak **[Doğrulanamadı]**.

### `.gitignore`
`*.jks`, `*.keystore`, `*.jks.b64`, `*.keystore.b64`, `*.keystore.base64`, `keystore.properties` eklendi. `android/.gitignore` zaten `*.aab` ve `*.apk`'yı dışlıyor.

## 7. CEO'ya yapılacaklar: yükleme anahtarı ve Secrets

**Kural 1 notu:** Bu anahtar yalnızca yeni mağaza paketi içindir (`com.calojemax.tradelog`, geçici, A3-00). Mevcut TWA'nın (`com.tradelog.app`, `build-apk.yml`) imzasıyla ve anahtarıyla **ilgisi yoktur**. TWA anahtarı yeniden kullanılmaz ve değiştirilmez. Canlı site ve TWA etkilenmez. **Paket adı ilk AAB yüklemesinden önce kesinleşmeli** (Kart 3.1 §2), sonra değiştirilemez.

1. Kendi bilgisayarında anahtarı üret (JDK'daki `keytool`). Şifreleri komut sorduğunda gir, komut satırına yazma:
   ```bash
   keytool -genkeypair -v -keystore tradelog-upload.jks -storetype PKCS12 \
     -alias tradelog-upload -keyalg RSA -keysize 4096 -validity 10000 \
     -dname "CN=TradeLog"
   ```
   PKCS12'de keystore ve anahtar şifresi aynıdır, iki Secret'a aynı değer girilir. Bu bir **yükleme anahtarı** olacak. Play App Signing'de asıl uygulama imzalama anahtarını Google saklar. Yükleme anahtarı kaybolursa Play Console'dan sıfırlama istenebilir **[Tahmin: Play App Signing etkinse]**.
2. Tek satır base64'e çevir: `base64 -w0 tradelog-upload.jks > ks.b64` (macOS: `base64 -i tradelog-upload.jks -o ks.b64`).
3. GitHub → repo → Settings → Secrets and variables → Actions → **New repository secret**. Dört ad:
   - `ANDROID_KEYSTORE_BASE64`: `ks.b64` dosyasının içeriği
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`: yukarıdaki örnekte `tradelog-upload`
   - `ANDROID_KEY_PASSWORD`
4. `ks.b64` dosyasını sil. `.jks` dosyasını ve şifreleri parola yöneticisinde ve ayrı bir yedekte sakla. Repoya ve sohbete **koyma**. `.gitignore` uzantıları yine de dışlıyor.
5. Sonraki `app-store` push'unda ya da Actions → "Android (Capacitor) release AAB" → Run workflow ile koşu başlar. Step Summary'de "İmza: SHA256: …" görünmeli. Bu parmak izi Play Console'da yükleme sertifikası olarak görünür. Kart 3.2'de Firebase/Google girişi için de gerekecek.

## 8. Patron push ettikten sonra CI'da bakılacaklar

1. **"Android (Capacitor) debug APK" (android.yml):** 4 eklentiyle `assembleDebug` yeşil olmalı. APK denetimindeki `.so sayısı`: eklentiler saf Java/Kotlin, 0 bekleniyor **[Tahmin]**.
2. **"Android (Capacitor) release AAB":**
   - Secrets henüz yok. Log "imza anahtarı tanımlı değil, imzasız" demeli. Keystore adımı "skipped" görünmeli, iş yeşil olmalı.
   - "Sürüm" adımı `versionName=1.0.0 versionCode=<run_number>` yazmalı.
   - `bundleRelease` R8 ile `BUILD SUCCESSFUL` olmalı. R8'de "Missing class" hatası çıkarsa logdaki sınıf adıyla `proguard-rules.pro`'ya `-dontwarn` ya da `-keep` eklenir. Bu loga bakmadan yapılmamalı.
   - Artefakt `tradelog-android-release-imzasiz-N` içinde `app-release.aab` ve `mapping.txt` olmalı.
3. Olası hata: AGP 9'da Groovy DSL'de `signingConfig = …` / `storeFile = …` atama sözdizimi. Yerelde AGP indirilemediği için denenemedi **[Doğrulanamadı]**. Hata çıkarsa eski `signingConfig signingConfigs.release` biçimi denenir.

## 9. Açık noktalar

- Kart 3.2 (yerel Google girişi) bu kartla aynı `main.js` / `package.json`'a dokunabilir. Çakışırsa korunması gerekenler: eklenti satırları ve `if (isNativePlatform()) { import(...native-back...) ; import(...native-picker...) }` bloğu.
- `docs/TEST-LISTESI.md`'de TR-243 ve TR-244 hâlâ "elle". Taklit kabuk testleri (K33-01..06) mantığı otomatik doğruluyor. Gerçek WebView davranışı cihaz testi gerektiriyor (§5). Listenin güncellenmesi ayrı bir iş, bu kartta yapılmadı.
- `test.yml` hâlâ Node 22 (Kart 3.1 §8). `npm ci` yeni eklentilerle de yalnızca EBADENGINE uyarısı veriyor.
