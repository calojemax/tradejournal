# Aşama 3, Kart 3.8 hazırlığı: CI'da Android emülatörü duman testi ve WebKit

Dal: `kart38-android-test` (`app-store`'dan). **Push yapılmadı, iş akışı tetiklenmedi.** Bu ortamda Android SDK yok, `dl.google.com` ve WebKit indirme sunucuları kapalı. Android ve WebKit kısımları **yalnızca CI'da** koşacak. Yerelde doğrulananlar §5'te.

## 1. Değişen ve eklenen dosyalar

| Dosya | Ne |
|---|---|
| `.github/workflows/android.yml` | Yeni iş: `emulator-smoke`. `assemble-debug`'a bağlı (`needs`). APK artefaktını indirir, emülatörde kurar ve testleri koşar. |
| `scripts/android-e2e.sh` | Emülatör içindeki bütün adımlar. Eylemin `script:` girdisi her satırı ayrı kabukta koştuğu için tek betik. |
| `tests/android/cihaz.mjs` | Cihaz soyutlaması: `adb` (CI) ve `yerel` (SDK'sız deneme) arka uçları, CDP bağlantısı, ağ ve hata kaydı. |
| `tests/android/duman.spec.mjs` | Duman testleri A-01..A-05. |
| `playwright.android.config.mjs` | Ayrı yapılandırma. Tarayıcı başlatmaz, web sunucusu yok, tek işçi, 120 s test zaman aşımı, tekrar deneme yok. |
| `.github/workflows/test.yml` | `npx playwright install --with-deps webkit`, test adımında `REQUIRE_WEBKIT=1`, zaman aşımı 20 → 25 dk. |
| `playwright.config.mjs` | `tests/android` yok sayılır. WebKit yoksa nedeni bir kez yazılır. `REQUIRE_WEBKIT=1` iken WebKit yoksa koşu durur. TR-242 mobil projelere eklendi. |
| `tests/regression/tarih-ayristirma.spec.mjs` | G-31 için hedefli test (TR-242). |

`src/`, `android/`, `app-store`/`main` ve `docs/BACKLOG.md`'ye dokunulmadı.

**WebView hata ayıklaması:** `android/` altında değişiklik gerekmedi. Capacitor 9, `android.webContentsDebuggingEnabled` yapılandırmada yoksa bunu uygulamanın `FLAG_DEBUGGABLE` bayrağına göre açıyor (`node_modules/@capacitor/android/.../CapConfig.java`, satır 271 ve 503-504). Sonuç: debug APK'da açık, release'te kapalı. `capacitor.config.json`'da bu anahtar yok, bu yüzden davranış bozulmadan korunuyor.

## 2. Android emülatörü işi (`emulator-smoke`)

**Akış:**
1. checkout, Node 24, `npm ci`. Yalnızca `@playwright/test` için; tarayıcı **kurulmaz**, çünkü `connectOverCDP` tarayıcı başlatmıyor.
2. `actions/download-artifact` ile `tradelog-android-debug` indirilir.
3. KVM izni (udev kuralı).
4. `reactivecircus/android-emulator-runner`: API 36, `google_apis`, `x86_64`, `pixel_6` profili, 4 çekirdek, pencere yok, anlık görüntü yok, `swiftshader_indirect`, animasyonlar kapalı. Ardından `bash scripts/android-e2e.sh <apk>` koşar.
5. `scripts/android-e2e.sh` sırayla şunları yapar:
   - `sys.boot_completed` beklenir.
   - **Uçak modu** açılır: `cmd connectivity airplane-mode enable`.
   - Cihaz, WebView ve uçak modu bilgisi `cihaz.txt`'ye yazılır.
   - logcat arka planda kaydedilir.
   - APK kurulur: `adb install -r -t`.
   - Testler koşar: `npx playwright test -c playwright.android.config.mjs`.
   - Süreler, dış istekler ve konsol hataları `$GITHUB_STEP_SUMMARY`'ye yazılır.
6. Artefakt `tradelog-android-emulator`, 14 gün saklanır (koşu iptal edilmediyse her durumda yüklenir). İçinde: `test-results/android/` (PNG'ler, `ag-ozeti.json`, `cihaz.txt`, `logcat.txt`, `logcat-uygulama.txt`), `test-results/android-pw/` (hata bağlamı) ve `playwright-report/android/`.

**Eylem sürümleri (SHA'ya sabit; `git ls-remote` ile alındı):**
- `reactivecircus/android-emulator-runner@a421e43855164a8197daf9d8d40fe71c6996bb0d`: v2.38.0, `v2` etiketiyle aynı commit.
- `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333`: v8.0.2.
- Diğerleri android.yml'deki mevcut SHA'larla aynı.

**Bağlantı yöntemi (`tests/android/cihaz.mjs`):**
- Uygulamanın PID'i alınır: `adb shell pidof`.
- `/proc/net/unix` içinde `@webview_devtools_remote_<pid>` soketi beklenir.
- Soket bilgisayara taşınır: `adb forward tcp:<boş port> localabstract:webview_devtools_remote_<pid>`.
- `/json/version` yoklanır.
- Bağlanılır: `chromium.connectOverCDP(url, { noDefaults: true })`. `noDefaults` varsayılan bağlama indirme davranışı ve odak/medya öykünmesi uygulanmasını engeller. WebView'da `Browser.setDownloadBehavior` yok. Playwright'ın kendi `_android` WebView yolu da (`name: 'clank'`) bu çağrıyı atlıyor.
- Sayfa `https://localhost` önekiyle bulunur (Capacitor'ın varsayılanı).
- Kapat-aç sonrasında yeni PID ve yeni soketle yeniden bağlanılır.

**Testler (seri, sırası önemli):**

| No | Ne denetleniyor |
|---|---|
| A-01 | `pm clear` ile temiz açılış (`am start -W`, `TotalTime` ölçülür). Bağlantıdan sonra sayfa bir kez yeniden yüklenir, böylece ilk yüklemedeki konsol hataları da yakalanır. `Capacitor.isNativePlatform()`, `getPlatform()` 'android', `data-platform`. `App`, `Camera`, `Filesystem`, `Share` eklentileri var. "☁ GİRİŞ" görünüyor (girişsiz), işlem sayısı 0, arka plan rengi doğru. **"Ekrandan Al" düğmesi yok** (A3-05). Konsol ve sayfa hatası yok. Ekran görüntüsü alınır. |
| A-02 | Girişsiz işlem ekleme (kontrol listesiyle) → Journal → TAM KAPAT 105. IndexedDB'de `pnl 50`, `outcome win`; `#stat-pnl` "+$50". Sekmeler gezilir. |
| A-03 | `am force-stop` → `am start -W` → yeniden bağlantı. İşlemler, kapatmadan önceki halle **birebir aynı** (`getTrades`). Toplam 1, P&L +$50. |
| A-04 | İşlem detayı modalı açılır → `adb shell input keyevent 4` → modal kapanır ve uygulama ön planda kalır (`dumpsys activity`). Boştayken geri → uygulama arka plana geçer (`minimizeApp`). Yeniden `am start` → sayfadaki `window.__sicakIsaret` hâlâ duruyor, yani soğuk açılış yok, aynı süreç. Klavyenin ilk geri basışını yutmaması için odak önceden bırakılır. |
| A-05 | Bütün koşu boyunca WebView'dan `https://localhost` dışına giden istek sayısı **0** olmalı. Firebase/Google istekleri ayrıca sayılır. |

Her adımda iki ekran görüntüsü alınır: cihazın kendi görüntüsü (`adb exec-out screencap`, sistem çubukları dahil) ve WebView görüntüsü. Ad biçimi: `01-acilis-cihaz.png` / `01-acilis-webview.png`, ardından `02-…`, `03-…`, `04a/b/c-…`.

**Gerçek Firebase'e istek gitmemesi:** Firebase'e istek gitmemesi için iki katman var:
1. Emülatör uçak modunda. İnternet yok, istek atılsa bile Firebase'e ulaşamaz.
2. CDP `request`/`requestfailed` olayları ile **her deneme** kaydedilir ve `ag-ozeti.json`'a yazılır. Uçak modunda başarısız olan bir deneme de kaydedilir. A-05 bu listenin boş olmasını ister.

Girişsiz modda üretim SDK'sının hiç dış istek yapmadığını `tests/prod` zaten masaüstünde doğruluyor (A2-12). Bu iş aynı şeyi gerçek WebView'da gözlemliyor. Testler `pm clear`'dan sonra yalnızca girişsiz akışı kullanıyor, giriş düğmesine basılmıyor.

## 3. CI'da neye bakılacak (Patron için)

1. **Actions → "Android (Capacitor) debug APK" → `emulator-smoke` işi.**
   - **Özet (Summary):** Android/API, WebView paketi, "Uçak modu: 1", kurulum ve test süreleri, `Süreler (ms)`. Burada "Dış istek: 0 (Firebase/Google: 0)" ve "Konsol/sayfa hatası: 0" görünmeli.
   - Log'da `WebView: Mozilla/5.0 (Linux; Android 16; …) … Chrome/… Mobile Safari/537.36` satırı ve 5 testin `✓` sonucu.
   - **Artefakt `tradelog-android-emulator`:** PNG'lere göz at. Bunlar uygulama açılışı, kapatılmış BTC işlemi, kapat-aç sonrası Journal ve modalın geri tuşuyla kapanması. Kırmızı bir sonuç varsa `logcat-uygulama.txt`'de `FATAL` ya da `AndroidRuntime` ara.
2. **Actions → "Testler (Playwright)".**
   - Log'da `[mobil-iphone14]` satırları WebKit'te koşar. `WebKit kurulu değil` satırı görünmemeli. Kurulum düşerse `REQUIRE_WEBKIT` koşuyu zaten durdurur.
   - `TR-242 G-31 gerçek motor` testinin sonucu ve HTML rapordaki **G-31 notu (annotation)**. Not, WebKit'in `new Date('2026-12-19 14:30')` için "geçerli" mi "Invalid Date" mi döndürdüğünü yazar.
3. İlk koşu kırmızıysa, hangi testin düştüğünü ve mesajını bana (Test ve Kalite) getir. Tekrar deneme kapalı (`retries: 0`), dalgalanma bilerek görünür bırakıldı.

## 4. Beklenen süreler ve kararlılık [Tahmin]

Bu süreler koşulup ölçülmedi.

| Adım | Beklenen |
|---|---|
| `assemble-debug` (mevcut) | Değişmedi |
| `emulator-smoke`: checkout + `npm ci` + artefakt | ~0.5–1 dk |
| Sistem görüntüsü indirme ve AVD oluşturma (API 36, önbellek yok) | ~1.5–3 dk |
| Emülatör açılışı (KVM, anlık görüntü yok) | ~1–2.5 dk |
| APK kurulumu | < 15 s |
| Duman testleri (A-01..A-05) | ~40–120 s. Asıl ilk açılış ve CDP bağlantısı uzun sürüyor. |
| **İş toplamı** | **~5–9 dk** (zaman aşımı 30 dk). `assemble-debug`'dan sonra sıralı koşar. |
| test.yml: WebKit kurulumu (`--with-deps`) | +~1–2 dk |
| test.yml: iPhone projesi WebKit'te | Chromium'a göre +~0.5–1.5 dk (zaman aşımı 25 dk) |

Yerel `yerel` mod ölçümü (Chromium, CDP) bilgi için: açılış ~0.5 s, bağlantı ~1.1 s, 4 test ~5 s. Üç ardışık koşuda 3/3 yeşil.

**Kararlılık notları:**
- AVD önbelleği bilerek yok. Her koşu temiz, bu daha yavaş ama daha belirleyici. Süre sorun olursa `actions/cache` ile AVD anlık görüntüsü eklenebilir.
- Bütün beklemeler yoklamalı: PID, soket, `/json/version`, sayfa, `boot_completed`. Sabit `sleep` yok.
- `concurrency: cancel-in-progress` iki işi birlikte iptal eder. Peş peşe push'ta yarım kalan emülatör işi normal.
- Emülatör eylemi bazen ilk açılışta "device offline" ya da ADB zaman aşımı veriyor (bilinen genel durum, [Doğrulanamadı]). Tekrarlıyorsa önce `-no-snapshot` dışındaki seçenekleri sadeleştirin.

## 5. Yerel doğrulama (bu ortam)

- **actionlint** (PyPI `actionlint-py`): bütün iş akışları temiz.
- **shellcheck** (`shellcheck-py`): `scripts/android-e2e.sh` temiz. Bir `SC2016` bilinçli olarak, gerekçesiyle kapatıldı (satır içi JS).
- **`CI=1 npm test`: 325 test geçti (3 dk 22 s).** WebKit indirilemedi: `cdn.playwright.dev` ve `playwright.download.prss.microsoft.com` vekil sunucuda kapalı. Bu yüzden iPhone projesi Chromium'la koştu ve config bunu koşu başında bir kez yazdı. Üretim yoklaması (`playwright.prod.config.mjs`) 6/6 geçti.
- **Android akışı, `ANDROID_E2E_YEREL=1` modu:** dist/ yerel sunucuda, Chromium ayrı süreçte `--remote-debugging-port` ile açıldı, aynı `connectOverCDP` yolu kullanıldı. Kapat-aç, aynı profil klasörüyle süreci öldürüp yeniden açmak demek. A-01, A-02, A-03, A-05 geçti. A-04 (geri tuşu) bu modda nedeniyle atlanıyor. Yerel kabuk denetimleri (`isNativePlatform`, eklentiler, "Ekrandan Al") yalnızca adb modunda.
- **`scripts/android-e2e.sh`:** sahte bir `adb` ile uçtan uca koşuldu. Özet çıktısı biçimi doğrulandı.
- `REQUIRE_WEBKIT=1` iken WebKit yoksa config'in hata verdiği denendi.
- **Doğrulanamayanlar [Doğrulanamadı]:** gerçek emülatörde CDP bağlantısı, `am start -W` çıktısı, `dumpsys` ayrıştırması (örnek satırlarla denendi), API 36 `google_apis` görüntüsünün ve `pixel_6` profilinin eylemde sorunsuz çalışması, WebKit'te P0 duman setinin sonucu.

## 6. WebKit ve G-31 (TR-242)

`tests/regression/tarih-ayristirma.spec.mjs` şunları sınıyor:
- `review.js`'teki Review 7 gün süzgecini: `new Date(date + ' ' + time)`. 4 işlem var, 3'ü dönem içinde; beklenen "3", "2 kapalı / 1 açık", "+$30.00".
- `charts.js`'teki Equity sıralamasını. Dizi sırası A, C, B; zaman sırası A, B, C. Doğru sırada Max DD **-$80**, bozuk sırada **-$50**.

Bu testler kartta yazıldığı gibi koşuyor:
- **Gerçek motor testi:** üç projede koşar (WebKit CI'da). Motorun boşluklu biçimi ayrıştırıp ayrıştırmadığı not olarak yazılır. Ayrıştıramıyorsa `test.fail` ile "beklenen başarısızlık" olur, CI kırmızıya dönmez ama not görünür. Ayrıştırıyorsa sonucun ISO yerel saatle aynı olması ve kullanıcı davranışının tamamı denetlenir.
- **Eski Safari benzetimi:** yalnızca masaüstü Chromium'da, motordan bağımsız. `Date` sarılır ve `'YYYY-MM-DD HH:MM'` için NaN döner. **G-31 hâlâ açık olduğu için `test.fail`.** Sarmalayıcı geçici olarak kaldırılıp denendi: Review "veri yok" gösteriyor ("3" bulunamıyor), Equity Max DD **-$50** çıkıyor. İki belirti de üretiliyor. `src/` düzeltildiğinde bu test geçer ve Playwright "beklenmedik geçiş" diye kırmızı verir. O zaman `test.fail` satırı kaldırılmalı (Kimlik/Veri ekibine not).
- Önerilen düzeltme (`src/`, bu kartta yapılmadı): `date + 'T' + (time || '00:00')`. Bu ISO yerel saat biçimi, bütün motorlarda aynı ayrıştırılıyor.
- **Sınır:** Playwright WebKit güncel JavaScriptCore. Eski iOS Safari değil. WebKit'te yeşil sonuç G-31'i eski iOS için **kapatmaz**. Benzetim testi bu yüzden var. Gerçek eski iOS cihazında TR-242 elle denenmeli.

## 7. Bilinen sınırlar

- **WebKit'in ilk CI koşusu:** iPhone projesindeki P0 duman seti (~50 test) WebKit'te **hiç koşmadı**. WebKit'e özgü farklar (indirme, dosya seçici, saat taklidi, IndexedDB) ilk koşuda kırmızı çıkarabilir. Bu, testin amacı. Düşen testler tek tek incelenip ya düzeltilmeli ya da gerekçeli `test.fixme` ile işaretlenmeli. Acil durumda geri alma adımı: test.yml'deki WebKit kurulum adımını ve `REQUIRE_WEBKIT`'i kaldırmak. O zaman proje eskisi gibi Chromium'a düşer.
- **Dokunma yok:** tıklamalar CDP fare olaylarıyla gidiyor, `adb input tap` dokunmatik olayı değil. Dokunmaya özgü davranışı (tutamakla modal kapatma, G-33) bu test kapsamıyor.
- **Hareketli geri ve "predictive back"** kapsanmıyor, yalnızca `keyevent 4` (KEYCODE_BACK).
- **WebView sürümü:** emülatör görüntüsündeki "Android System WebView" Play Store'daki güncel sürümden eski olabilir. Sürüm özette yazılıyor.
- **Uçak modu:** ağ olmadan Firebase SDK'sının "çevrimiçi" yolları denenmez. Girişsiz modda bu yollar zaten kullanılmıyor. Giriş akışı (G-36, yerel Google girişi) bu kapsamda yok, gerçek hesap gerektirir.
- **Tek cihaz ve tek API:** yalnızca API 36 x86_64. minSdk düzeyinde ya da arm64'te deneme yok.
- `test.yml` eylemleri hâlâ etiketle (`@v4`), SHA'ya sabit değil. Node 22. Bu kartın kapsamı dışı, değiştirilmedi.

## 8. Elle cihaz test listesiyle eşleme (`asama3-kart33-36.md` §5)

| §5 maddesi | Otomatik kapsam (bu kart) | Elle kalan |
|---|---|---|
| 1 Excel paylaşımı | — | Tamamı (paylaşım sayfası, Drive/Dosyalar, iki sayfa) |
| 2 JSON yedek | — (K33-01 taklit kabukta) | Tamamı |
| 3 TWA → Capacitor göçü | — | Tamamı |
| 4 Geri yükleme dosya seçici | — | Tamamı |
| 5 Galeri | — | Tamamı (sistem seçici, izin penceresi yok) |
| 6 Kamera | — | Tamamı |
| 7 Kapanış görselleri | — | Tamamı |
| 8 Geri tuşu (TR-243) | **Kısmen (A-04):** detay modalı geri ile kapanıyor, uygulama açık kalıyor; boşta arka plana alınıyor; dönüşte soğuk açılış yok | Kırpma, görsel kaynağı sayfası ve yedek menüsü üzerinde geri (mantık K33-06'da taklit kabukla otomatik) |
| 9 Hareketli gezinme / predictive back | — | Tamamı |
| 10 Konsolda hata yok; `App`, `Camera`, `Filesystem`, `Share` | **Evet (A-01; konsol A-01..A-04 boyunca)** | Gerçek cihazda chrome://inspect ile bir kez bakmak yeterli |
| (ek) Girişsiz ekle/kapat, kapat-aç kalıcılığı, "Ekrandan Al" gizli, dış istek yok | **Evet (A-01, A-02, A-03, A-05)** | — |

**Öneri:** Patron'un ilk CI koşusundan sonra `docs/TEST-LISTESI.md`'de TR-243'ün "elle" durumu "kısmen otomatik (emülatör A-04)" olarak güncellenebilir. Ayrı bir iş; bu kartta dokunulmadı.

## 9. Yerelde çalıştırma

```bash
npm run build
ANDROID_E2E_YEREL=1 npx playwright test -c playwright.android.config.mjs      # SDK'sız: Chromium'a karşı
# Android SDK'lı makinede, emülatör ya da USB hata ayıklamalı cihaz bağlıyken:
npx cap sync android && (cd android && ./gradlew assembleDebug) && bash scripts/android-e2e.sh
```

## 10. İlk CI koşusu sonrası düzeltmeler (d87fb1a üzerine)

**test.yml (run 51374075817): `[mobil-iphone14]` TR-221 "page.reload: WebKit encountered an internal error".**
- Kök neden: **Playwright WebKit'in çevrimdışı öykünme sınırı**, SW hatası değil. `context.setOffline(true)` iken service worker'lı sayfada `reload` gezinmesi öykünme katmanında kesiliyor ve iç hata veriyor. Hata bir içerik denetiminden değil, `page.reload` çağrısının kendisinden geliyor. SW'ye kadar her şey (kayıt, `controller`, önbellek) WebKit'te de geçmişti.
- Aynı `sw.js` (ağ önce, hata olursa önbellek; gezinmede `index.html` yedeği) Chromium'da geçiyor. Yeni eşdeğer test, bağlantı gerçekten koptuğunda da geçiyor.
- **Yeni test: "TR-221 çevrimdışı açılış: sunucu kapalı (gerçek bağlantı kopması, öykünme yok)".** Uygulama teste özel bir sunucudan açılıyor (`tests/helpers/gecici-sunucu.mjs`). SW önbelleği doluyor. Ardından sunucu süreci **öldürülüyor** (bağlantı reddi) ve şunlar denetleniyor: yeniden yükleme, yeni sekmede soğuk açılış, stiller, fontlar, kayıtlar, çevrimdışı işlem ekleme ve dış istek olmaması.
- Bütün projelerde koşuyor; WebKit dahil, `TR-221` adıyla iPhone projesine giriyor.
- Negatif kontrol yapıldı: SW engellendiğinde (`serviceWorkers: 'block'`) test `net::ERR_CONNECTION_REFUSED` ile düşüyor. Yani geçmesi gerçekten SW'ye bağlı.
- Asıl TR-221 (setOffline, `navigator.onLine === false`) Chromium projelerinde aynen koşuyor. Yalnızca WebKit'te gerekçesiyle atlanıyor.
- [Doğrulanamadı] Yeni test yerelde yalnızca Chromium'da koşuldu (WebKit indirilemiyor). WebKit sonucu bir sonraki CI koşusunda görülecek.

**android.yml (run 51374075827): A-01 "Failed to load resource: … 404".**
- **"adb failed with exit code 1" satırları zararsız.** Bunlar android-emulator-runner'ın açılış yoklaması (`getprop sys.boot_completed`), emülatör daha "device offline"dayken atılıyor. Ardından "Boot completed in 50537 ms" geliyor. Bizim betiğimizle ilgisi yok.
- **404 kaynağı: güçlü olasılık `https://localhost/favicon.ico`.** Artefakt bu ortamdan indirilemedi (blob sunucusu kapalı), konsol iletisi de URL taşımıyordu; bu yüzden [Doğrulanamadı].
  - Gerekçe 1: `index.html`'de `<link rel="icon">` yok.
  - Gerekçe 2: Capacitor 9 `WebViewLocalServer` `/favicon.ico` için bilerek gövdesiz yanıt döndürüyor. WebView bunu 404 sayıp konsola yazıyor.
  - Gerekçe 3: Derlemedeki bütün göreli varlıklar (JS, CSS, font, manifest, ikon) `dist/`'te mevcut.
  - Gerekçe 4: Aynı `dist/` Chromium'da 404 vermiyor; masaüstü Chrome favicon'u sayfa konsoluna yazmıyor.
- **Uygulama davranışını etkilemez.** Kalıcı çözüm uygulama tarafında: `index.html`'e `<link rel="icon" href="icons/icon-192.png">`.
- **Test düzeltmesi (`tests/android/cihaz.mjs`):**
  - Konsol hataları artık URL'leriyle kaydediliyor. 4xx/5xx yanıtlar ayrıca listeleniyor.
  - Yalnızca **tam olarak** `https://localhost/favicon.ico` için "Failed to load resource" iletisi `BILINEN_GURULTU` olarak denetimden düşülüyor ve özete "bilinen" diye yazılıyor.
  - Başka her 404 ya da konsol hatası A-01..A-04'ü düşürmeye devam ediyor, artık URL'siyle.
  - `ag-ozeti.json` ve logcat'teki WebView konsolu iş log'una da basılıyor. Artefakt indirilemese de tanı log'dan okunabiliyor.
