# Aşama 2 — Kart 8: Service worker güncelleme akışı, manifest, temizlik, test portu

Dal: `kart8-sw-manifest` (`app-store` 0c245b5'ten). Push yapılmadı. `main`, `app-store`, `docs/BACKLOG.md` ve `src/sync/` değişmedi.

| Commit | İş |
|---|---|
| `06029f1` | A2-07: SW güncelleme akışı (`sw.js`, `vite.config.mjs` BUILD_ID, `check:dist`, `src/pwa/sw-update.js`, `tests/regression/sw-guncelleme.spec.mjs`) |
| `e2d4d67` | A2-19: manifest `start_url`/`scope` → `"./"`, `screenshots/screen1.png` üretildi, `tests/regression/manifest.spec.mjs` |
| `98cb829` | A2-25: `activeCloseId` tek kaynak, ölü değişkenler, `saveData` yorumu |
| `e952907` | A2-26: Playwright'ta boş port ve `reuseExistingServer: false`, README |
| (bu rapor) | `docs/raporlar/asama2-kart8-sw-manifest.md` |

**Sonuç:** `PORT=4241 CI=1 npm test` üst üste 3 kez yeşil: **112/112** (109 eski + 3 yeni). Derleme uyarısız, `check:dist` iki klasörde de geçiyor. Dal, bu arada `app-store`'a alınan Kart 7a ile çakışmasız birleşiyor. Geçici bir worktree'de birleştirilmiş ağaçta koşum: **119/119** (geçici worktree silindi).

---

## 1. A2-07 — Service worker güncelleme akışı

### Analiz: eski `sw.js` (skipWaiting + clients.claim + network-first) neden takılıyordu

| # | Senaryo | Eski davranış | Sonuç |
|---|---|---|---|
| S1 | v-N sekmesi açık, v-N+1 yayınlanıyor. Yeni SW sekmenin denetimini hemen alıyor. Sekme daha önce hiç açılmamış Excel ya da kırpma parçasını istiyor | `activate`, yeni listede olmayan `assets/*` dosyalarını siliyordu. Ağdan gelen yanıt 404 (Pages eski dosyayı artık sunmuyor). `res.ok` yanlış olsa da 404 aynen döndürülüyordu | Dinamik import hata veriyor. **Excel/kırpma, sekme yenilenene kadar çalışmıyor** |
| S2 | Yeni SW'nin kurulumu yarıda kalıyor (yarım dağıtım, CDN gecikmesi, bağlantı kopması) | `addAll(...).catch(() => {})` hatayı yutuyordu. SW yine de etkinleşiyor ve eski dosyaları siliyordu | Önbellek eksik. **Çevrimdışı açılış bozuk** |
| S3 | Yeni HTML, eski parçalarla aynı önbellekte (tersi durum) | Gezinme yanıtı (yeni index.html) çalışma anında, yeni SW kurulmadan önce önbelleğe yazılıyordu. Yeni SW kurulamazsa önbellekte "yeni HTML + eski parçalar" kalıyordu | Çevrimdışında HTML'in istediği parçalar yok, boş ekran |
| S4 | `addAll` HTTP önbelleğinden bayat index.html alıyor (Pages `max-age=600`) | Önbellek yeni sürümün parçalarını ve eski HTML'i birlikte tutabiliyordu | S3'teki gibi |
| S5 | Yalnızca index.html değişiyor (bu uygulamada tüm işaretleme HTML'de), JS hash'leri aynı kalıyor | `dist/sw.js` bayt olarak değişmiyordu, yeni SW kurulmuyordu | Önbellekteki kabuk bayat kalırdı (S3'teki çalışma anı yazımı bunu gizliyordu) |
| S6 | Açık sekme yeni sürümden habersiz | Bildirim yoktu | Kullanıcı eski JS'te kalıyordu |

### Çözüm (`sw.js`, önbellek adı yine `tradelog-v4`)

1. **Kurulum sırası ve bütünlük:** Önce `BUILD_ASSETS`, sonra kabuk (`./`, `index.html`, `manifest.json`) önbelleğe alınıyor. İkisi de `cache: 'reload'` ile HTTP önbelleğini atlıyor. Hata artık yutulmuyor: kurulum başarısız olursa eski SW hizmete devam ediyor, tarayıcı sonraki ziyarette yeniden deniyor (S2, S4). Önbellekte parçaları eksik bir yeni index.html hiç bulunmuyor (S3).
2. **Eski parçalar bir sürüm boyunca tutuluyor:** `activate`, `assets/` altında yalnızca "geçerli ∪ önceki derleme" listesini tutuyor. Önceki liste önbellekte `__tradelog-precache.json` anahtarında saklanıyor. Kayıt yoksa (ilk kurulum ya da Kart 8 öncesi SW) o tur hiçbir şey silinmiyor. Bir sonraki sürümde, iki sürüm önceki dosyalar düşüyor (S1).
3. **fetch:** İçerik hash'li olduğu için `assets/*` cache-first. Diğer aynı-origin istekler network-first, çevrimdışıyken önbellekten. index.html ve gezinmeler çalışma anında önbelleğe **yazılmıyor**: çevrimdışı kabuk her zaman kendi parçalarıyla birlikte kurulan kabuk (S3).
4. **BUILD_ID:** Derlemenin tamamının (index.html, manifest, assets) 12 haneli SHA-256 özeti `dist/sw.js`'e yazılıyor. Yalnızca HTML değişse de yeni SW kuruluyor (S5). Özet belirlenimci: aynı kaynak aynı özeti veriyor (iki derlemede denetlendi). `check:dist` artık "kök `sw.js` + liste + BUILD_ID, başka fark yok" kuralını denetliyor.
5. **"Yeni sürüm hazır" bildirimi** (`src/pwa/sw-update.js`, `main.js`'ten çağrılıyor): Zaten denetlenen bir sekmenin denetimini yeni SW alınca, `.content`'in başında akış içi bir şerit çıkıyor: "⟳ Yeni sürüm hazır — YENİLE / SONRA". İlk kurulumda (ilk `clients.claim`) şerit çıkmıyor. **Otomatik yenileme yok**, yarım form kaybolmuyor. Sabit konumlu ilk tasarım, kontrol listesi onay düğmesini örttüğü için akış içine alındı. Uzun süre açık kalan sekme ya da TWA öne gelince en çok 30 dakikada bir `reg.update()` çağrılıyor (S6).
6. Kullanıcı verisine (IndexedDB, localStorage) dokunulmuyor.

### Testler (`tests/regression/sw-guncelleme.spec.mjs`, 2 test)

Her test kendi `tests/server.mjs` örneğini boş bir portta açıyor. Sunulan klasör bir sembolik bağ. "Yayınlamak", bağı yeni sürüm klasörüne çevirmek demek; eski dosyalar Pages'teki gibi 404 dönüyor. Sürümler derleme yapılmadan `dist-test`'ten üretiliyor: hash'li her dosyanın adı değişiyor, bütün başvurular güncelleniyor, `index.html`'e sürüm işareti, `sw.js`'e yeni BUILD_ID yazılıyor.

- **v-N → v-N+1 → v-N+2:** v1 açılıyor, işlem ekleniyor, v2 yayınlanıyor (v1'in xlsx parçası sunucuda 404). Şerit görünüyor, sayfa v1'de kalıyor. Hiç istenmemiş **v1 Excel parçası önbellekten çalışıyor**, yeni işlem eklenebiliyor. YENİLE → v2 yükleniyor, veri aynen duruyor. Çevrimdışı yeniden yükleme: v2 açılıyor, stiller uygulanmış, Excel çalışıyor. v3 yayınlanıyor → v1 dosyaları önbellekten düşüyor, v2 ve v3 dosyaları duruyor, önbellek adı yalnızca `tradelog-v4`.
- **Yarım dağıtım:** v2'nin xlsx parçası sunucuda yok. Yeni SW kurulamıyor, şerit çıkmıyor, önbellekteki index.html v1'inki kalıyor. Çevrimdışında v1 eksiksiz açılıyor ve Excel çalışıyor.
- İki test **eski `sw.js` ile kırmızı** (Excel indirme zaman aşımı; yarım dağıtımda yeni SW etkinleşiyor), yenisiyle yeşil.
- Mevcut TR-220/221/222 değişmeden yeşil.

---

## 2. A2-19 — manifest.json

- `start_url: "/"` → `"./"`, `scope: "/"` → `"./"`. Manifest adresine göre çözülüyorlar: Pages'te `https://calojemax.github.io/tradejournal/`. **`id: "trade-journal"` değişmedi.**
- `screenshots/screen1.png` **üretildi:** `scripts/make-screenshot.mjs` (`npm run screenshot`). `dist-test` boş bir portta sunuluyor; Chromium 430×932, DPR 1, sabit saat (2026-12-21), SW kapalı, dış istekler kesik. IndexedDB'ye 6 **uydurma** örnek işlem yazılıyor, Journal ekranı çekiliyor. Kişisel veri yok. Dosya 430×932 PNG, ~303 KB. Kendim açıp gözle kontrol ettim.
- `screenshots/` `dist/` köküne aynı yolla kopyalanıyor (`ROOT_COPIES`). `check:dist`, manifest'in başvurduğu her ikon ve ekran görüntüsünün çıktıda olduğunu denetliyor.
- Yeni test TR-230 [G-23] (`tests/regression/manifest.spec.mjs`): start_url ve scope yayın yoluna çözülüyor, id aynı, 5 ikon ve ekran görüntüsü 200 dönüyor ve PNG boyutları bildirilenle aynı.
- Kapsam dışında kalanlar: G-23'teki `"purpose": "any maskable"` birleşimi değişmedi (ikonların güvenli alanı denetlenmeden ayrılmamalı). Önerim ayrı bir kart.

### TWA'ya ve kurulu PWA'ya olası etki (main'e alınırsa; şu an hiçbir etkisi yok)

- **Mevcut TWA:** Açılış adresi web manifest'inden değil, APK içindeki `DEFAULT_URL`'den (`https://calojemax.github.io/tradejournal/`, main'deki `build-apk.yml`) geliyor. Doğrulama Digital Asset Links ile origin düzeyinde yapılıyor. TWA, manifest'in `start_url`/`scope` alanlarını okumuyor. Bu yüzden değişiklik **TWA'nın açılışını değiştirmez** [Tahmin: android-browser-helper LauncherActivity'nin bilinen davranışı; cihazda denenmedi]. Yeni SW akışı TWA'da da geçerli: yeni sürüm yayınlandıktan sonra açık uygulama öne geldiğinde şerit çıkabilir.
- **Kurulu PWA (Chrome, Android WebAPK ya da masaüstü):** `id` göreli bir değer ve start_url'nin **origin'ine** göre çözülüyor (`https://calojemax.github.io/trade-journal`). Origin değişmediği için kimlik aynı kalıyor: tarayıcı bunu yeni bir uygulama değil, aynı uygulamanın güncellemesi sayar. Bugün `start_url: "/"` kurulu PWA'yı `calojemax.github.io/` köküne açıyor. Orada bu uygulama yok, bu yüzden 404 ya da başka bir sayfa açılması beklenir [Doğrulanamadı: kökte ne yayınlandığı]. Değişiklikten sonra `/tradejournal/` açılır. Bu, TR-231'in beklediği davranış. Chrome manifest güncellemesini kendi takviminde uyguluyor; Android'de WebAPK'nın yeniden üretilmesi günler sürebilir [Tahmin].
- **Kapsam daralıyor** (`/` → `/tradejournal/`): Uygulama penceresinde `/tradejournal/` dışındaki aynı-origin bağlantılar tarayıcı arayüzünde açılır. Uygulamada böyle bir bağlantı yok. Firebase girişi zaten başka bir origin'de.
- **iOS "Ana Ekrana Ekle":** Simge ekleme anındaki bilgiyle oluşturuluyor. Var olan simge, yeniden eklenene kadar eski davranışı korur [Tahmin].
- **Ekran görüntüsü** yalnızca kurulum penceresini zenginleştirir. Çalışmaya etkisi yok.

---

## 3. A2-25 — Temizlik

- **Kapanış kimliği tek kaynakta:** `window.CLOSE_ID` kaldırıldı. Tek kaynak `store.js` `activeCloseId`; `recalcClose` ve `closeTrade` buradan okuyor. Yazma noktaları aynı yerlerde ve aynı sırada.
  - Okuma yalnızca kapanış modalı açıkken oluyor, modal da her açılışta kimliği yazıyor. Eskiden overlay tıklaması ve `closeTrade` yalnızca `activeCloseId`'yi sıfırlıyordu; bu fark gözlenebilir bir davranış değişikliği doğurmuyor.
  - `window.CLOSE_ID`'yi index.html, satır içi işleyiciler, testler ve `src/sync` okumuyordu (grep ile doğrulandı).
- **Silinen değişkenler** (her biri tüm `src/`, `tests/`, `index.html`, `scripts/` içinde grep ile referanssız olduğu doğrulanarak):
  - `selectedOutcome` ve `setSelectedOutcome` (yalnızca `resetForm`'da sıfırlanıyordu)
  - `selectedEmotion`
  - `dbReady`
  - `entry-form.js`'teki `dirMovePct` (`close.js`'teki kullanılıyor, yerinde duruyor)
  - `eMap` ×2 (`detail.js`, `excel.js`)
- `persist.js` yorumu "first 50" → "first 100" (kod `slice(0, 100)`).
- ESLint 9 `no-unused-vars` (geçici yapılandırma, repoya eklenmedi): kalan tek uyarı `persist.js`'teki bilinçli rest ayıklaması (`screenshot`, `closeScreenshot`).

## 4. A2-26 — Test portu

- `playwright.config.mjs`: `PORT` verilmezse işletim sisteminden boş bir port alınıyor ve `process.env.PORT`'a yazılıyor; işçiler ortamı devraldığı için aynı baseURL'yi görüyor. `reuseExistingServer` yerelde de `false`.
- Doğrulandı:
  - Aynı anda iki PORT'suz koşu: ikisi de yeşil.
  - 4241'de açık bir sunucu varken `PORT=4241` koşusu hemen `already used` hatası veriyor; başka bir worktree'nin derlemesine karşı sessizce koşmuyor.
- README'ye derleme, test ve port bölümü eklendi.

---

## Ofis kuralları — kural 1 notu: CEO'nun kişisel kullanımına etkisi

- **Şu an etki yok.** `main`, canlı site (calojemax.github.io/tradejournal) ve mevcut TWA değişmedi. Dal yalnızca yerelde; push yapılmadı. Kökteki `manifest.json` main'deki canlıyı besliyor, ama bu dal main'e ancak CEO onayıyla gider.
- **Main'e alınırsa:**
  - (a) İlk ziyarette yeni SW kurulur, eski `tradelog-v3` önbelleği silinir (Kart 5'ten beri böyle). IndexedDB ve localStorage verisine dokunulmaz.
  - (b) Zaten açık olan sekmede ya da TWA'da "Yeni sürüm hazır" şeridi çıkabilir. Yenileme kullanıcıya bırakılır.
  - (c) TWA'nın açılış adresi değişmez [Tahmin].
  - (d) Kurulu bir Chrome PWA'sı varsa, açılış adresi kökten `/tradejournal/`'a döner. Bu bir düzeltme; id aynı olduğu için yeniden kurulum gerekmez.
- **Veri:** Gerçek Firestore kullanılmadı; testler sahte bulutla ve dış istekler kesilerek koştu. Anahtarlar (`tradelog_v3`, `tradelog_v3_backup`, `tradelog_sync_*`, `tradelog_db`) ve veri şeması aynı. Firebase ayarlarında değişiklik yok.

## Notlar

- Bir `npm test` koşusunda ajan vekil sunucusu, `firebase-public.firebaseio.com` adresine bir bağlantıyı reddettiğini bildirdi. Testlerin dış istek denetimi boştu (tüm testler yeşil). Kaynağın paralel çalışan başka bir süreç olması muhtemel [Doğrulanamadı].
- Ön önbelleğin boyutu Kart 5'teki gibi (~1,27 MB). Eski parçaları bir sürüm tutmak, güncelleme sonrasında önbelleği en çok bir derleme kadar büyütür (Firebase parçası değişmediyse aynı dosya olduğu için iki kez sayılmaz).
