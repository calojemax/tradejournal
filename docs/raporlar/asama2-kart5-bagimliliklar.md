# Aşama 2, Kart 5 — CDN bağımlılıklarını pakete alma

Dal: `kart5-bagimliliklar` (`app-store`'dan, `6078411`). Push yapılmadı. `main`, `app-store` ve `docs/BACKLOG.md`'ye dokunulmadı.

## Özet

- `index.html`'deki 6 CDN etiketi ve Google Fonts bağlantısı kaldırıldı. Uygulamanın artık hiçbir dış betik, stil ya da font isteği yok.
- Firebase **10.12.2 compat** npm'den statik import ediliyor. Sürüm ve API aynı, modüler API'ye geçilmedi.
- **Cropper.js 1.6.1** (CSS'iyle birlikte) ve **SheetJS 0.18.5** dinamik import ediliyor. İkisi de ilk yükte gelmiyor, kırpma ya da Excel ilk kez açıldığında yükleniyor.
- Fontlar `@fontsource/space-mono` ve `@fontsource/syne` 5.3.1 paketlerinden geliyor (Space Mono 400/700, Syne 400–800).
- **G-22 kapandı:** ilk çevrimiçi açılıştan sonra çevrimdışında uygulama, stiller, fontlar, kırpma ve Excel çalışıyor (TR-221 genişletildi, TR-222 eklendi).
- `PORT=4211 CI=1 npm test` üç kez koşuldu, üçünde de **84/84 yeşil**: 83 eski test + TR-222. Sürüler 1,1 dk, 50 sn ve 52 sn. Build uyarı vermiyor.

## Commit'ler

| Commit | İçerik |
|---|---|
| `933321a` | Paketler, tam sabit sürüm: `firebase@10.12.2`, `cropperjs@1.6.1`, `xlsx@0.18.5`, `@fontsource/space-mono@5.3.1`, `@fontsource/syne@5.3.1` |
| `0dce012` | Derleme ve SW: satır içi gömme kaldırıldı; `sw.js` önbellek listesi eklendi; `tradelog-v4`; test derlemesi; `check:dist` |
| `b8a15cf` | Kaynak: CDN'ler kaldırıldı; `firebase-sdk.js`, `lazy-deps.js`, `fonts.css` |
| `baff7f6` | Testler: taklit `addInitScript` ile yükleniyor; dış istek denetimi; TR-222; vendor kopyaları silindi |
| `2de9f21` | CI (`test.yml`): üretim ve test derlemesi; testler `dist-test`'e karşı |

`0dce012` ve `b8a15cf` tek başlarına yeşil değil (`check:dist` tembel parçaları bekliyor). Yalnızca dal ucu doğrulandı.

## 1. SheetJS

- `cdn.sheetjs.com` bu ortamdan erişilemedi: proxy `CONNECT 403` döndü (host izinli değil). Bu yüzden kart gereği **0.18.5 sürüm değiştirilmeden npm'den** alındı.
- `npm audit` iki yüksek önem dereceli bulgu raporluyor, ikisi için de npm'de düzeltme yok:
  - **GHSA-4r6h-8v6p-xvw6 / CVE-2023-30533:** dosya okurken prototype pollution. 0.19.3'te düzeltildi.
  - **GHSA-5pgg-2g8v-p4x9 / CVE-2024-22363:** ReDoS. 0.20.2'de düzeltildi.
- TradeLog yalnızca **yazıyor** (`json_to_sheet`, `book_append_sheet`, `writeFile`) ve güvenilmeyen dosya okumuyor. Bu yüzden pratik risk düşük. Canlıdaki cdnjs 0.18.5 de aynı açıkları taşıyor.
- **Yükseltme yolu (ayrı karar):**
  1. `https://cdn.sheetjs.com/xlsx-<sürüm>/xlsx-<sürüm>.tgz` indirilir. Ağ izni gerekiyor; güncel sürüm numarası [Doğrulanamadı].
  2. Tarball'ın SHA-256'sı yayınlanan değerle karşılaştırılır.
  3. Tarball `vendor/` altına konur ve bağımlılık `"xlsx": "file:vendor/xlsx-<sürüm>.tgz"` olarak yazılır.
  4. TR-151 ve TR-222 koşulur.
- **Paket farkı:** CDN `xlsx.full.min.js` idi (kod sayfası tabloları dahil). npm ESM girişi `xlsx.mjs` bu tabloları içermiyor. `.xlsx` yazmak UTF-8 XML olduğu için tablolara gerek yok. TR-151 başlıkları (29 sütun), sayfa adlarını, satırları, P&L'i ve özeti aynı değerlerle doğruluyor.

## 2. Firebase ve test taklidi (gerekçe)

### Kodda yapılanlar

- `src/sync/firebase-sdk.js` şunları içe aktarıyor: `firebase/compat/app`, `firebase/compat/auth`, `firebase/compat/firestore`. `sync/firebase.js` yalnızca bir import satırı kazandı.
- `typeof firebase === 'undefined'` kontrolü olduğu gibi kaldı; artık import edilen bağa bakıyor. `window.firebase` globali yok.
- Üretim derlemesi tarayıcıda dış ağ kapalıyken yoklandı. Açılışta **hiç dış istek yapılmadı**, konsolda hata yok ve `cloud.auth` kuruldu.

### Neden test derlemesi gerekti

- Eski taklit, gstatic isteğine `cloud-fake.js` döndürülerek veriliyordu. SDK pakete girince bu yol ortadan kalktı.
- Üretim paketini test sırasında takas etmek kırılgan olurdu: hash'li parça adlarını ve küçültülmüş export adlarını tutturmak gerekirdi.
- Üretim koduna test kancası koymak da istenmeyen bir şeydi.
- Seçilen yol, kartın önerdiği build-time takas:
  - `vite build --mode test` → `dist-test/`. Tek fark, `src/sync/firebase-sdk.js` yerine `tests/helpers/firebase-sdk.fake.js` konmasıdır (`firebaseTestDouble` eklentisi). Bu modül `window.firebase`'i dışa aktarıyor.
  - `cloud-fake.js` **değişmedi** (yalnızca başlık yorumu güncellendi). Fikstür onu `addInitScript` ile sayfa betiklerinden önce çalıştırıyor.
  - `cloud: 'none'` durumunda taklit enjekte edilmiyor. Böylece TR-180'in "SDK yüklenemedi" yolu aynen korunuyor.
- `check:dist`, iki derlemenin yalnızca Firebase modülünde ayrıştığını denetliyor:
  - `dist`'te taklit işareti **yok** ve `10.12.2` ilk yük parçalarında var.
  - `dist-test`'te taklit var, gerçek SDK (`identitytoolkit`) yok.
- Hiçbir test kontrolü gevşetilmedi. TR-151, SheetJS globali kalmadığı için dosyayı Node'da aynı npm paketiyle ayrıştırıyor; beklentiler aynı.
- `npm audit`'teki Firebase bulguları (undici, @grpc/grpc-js) Node tarafına ait bağımlılıklar. Tarayıcı paketinde `undici` ve `grpc` geçmiyor (çıktıda sayıldı: 0).

## 3. Service worker — kökteki sw.js DEĞİŞTİ

`main`'e gitmedi; `app-store`'a birleşirse canlıya da `main` üzerinden gider.

### Kökteki sw.js'teki değişiklikler

- `CACHE_NAME` `'tradelog-v4'` oldu. `activate` eski `tradelog-v3`'ü siliyor.
- `const BUILD_ASSETS = [];` eklendi. Kaynakta liste boş; boşken davranış eskisiyle aynı (yalnızca kabuk önbelleğe alınır).
- `install` adımı kabuğu ve `BUILD_ASSETS`'i ayrı ayrı `addAll` ediyor.
- `activate` adımı, listede olmayan eski `assets/*` girdilerini siliyor.
- Fetch stratejisi değişmedi: aynı origin için network-first, ağ yoksa önbellek.

### Derleme ve check:dist

- Derleme (`swPrecache`), boş listeyi `dist/sw.js`'te tüm `assets/` dosyalarıyla dolduruyor (`.woff` hariç). Sonuç 28 dosya, ~1,27 MB ham.
- Kart 3'ün geçici `inlineEntryAssets` eklentisi kaldırıldı: tembel parçalar giriş parçasından yardımcı import ettiği için gömme çalışmıyordu.
- Yeni `check:dist` sözleşmesi:
  - `dist/sw.js` ile kök `sw.js` arasında **yalnızca** liste satırı farklı olabilir.
  - Liste tam olmalı: eksik ya da fazla dosya yok.
  - HTML ve CSS'te dış bağlantı yok.
  - 7 font ağırlığı woff2 olarak mevcut.
  - Cropper ve SheetJS ilk yükte değil.

### Ölçüm: network-first tek başına yetmiyor

Aynı testler boş listeli `sw.js` ile de koşuldu:
- **TR-221 kırmızı:** ilk ziyarette giriş JS'i SW denetiminden önce yüklendiği için önbelleğe girmiyor ve çevrimdışında uygulama açılmıyor.
- **TR-222 kırmızı:** bir çevrimiçi yenilemeden sonra uygulama açılıyor, ama Excel ve kırpma parçaları hiç istenmediği için çevrimdışında yüklenmiyor.

Önceden önbelleğe alma bu yüzden gerekli.

## 4. Testler

- **Dış istek denetimi** her testte çalışıyor. `page` fikstürü dış istekleri kesiyor ve kaydediyor; ayrıca context `request` olayını dinleyerek SW kaynaklı istekleri de sayıyor. Test sonunda liste boş olmalı (gstatic, cdnjs, fonts.googleapis ve fonts.gstatic dahil).
- Denetimin çalıştığı geçici bir testle doğrulandı: Google Fonts `<link>`'i eklenince test kırmızı oldu. Geçici test silindi.
- **TR-220:** önbellek adı yalnızca `tradelog-v4`. `BUILD_ASSETS`'teki her dosya (xlsx, cropper JS ve CSS, ≥7 woff2) önbellekte.
- **TR-221:** çevrimdışında 7 font yüzü de `loaded` durumunda (Türkçe karakterlerle). Mevcut kontroller aynen duruyor.
- **TR-222 [G-22]:** ilk çevrimiçi açılışta kırpma ve Excel kullanılmadan çevrimdışına geçiliyor. Ardından:
  - Excel indiriliyor (dosya adı, sayfalar, 5 satır).
  - Kırpma modalı açılıp uygulanıyor; Cropper CSS'i uygulanmış durumda.
  - Tembel parçaların bu oturumda istendiği doğrulanıyor.
  - Sayfa hatası yok.
- `tests/fixtures/vendor/` silindi; artık gerekmiyor.

## 5. Boyutlar (`vite build`, gzip -9)

| Parça | ham | gzip | Yük |
|---|---|---|---|
| `index-*.js` (uygulama) | 87 790 | 24 413 | ilk |
| `firebase-*.js` (compat 10.12.2) | 492 214 | 141 438 | ilk (modulepreload) |
| `rolldown-runtime-*.js` | 779 | 479 | ilk |
| **İlk yük JS toplamı** | **580 783** | **166 330 (~162 KiB)** | |
| `index-*.css` (main + @font-face) | 28 672 | 5 575 | ilk |
| `index.html` | 49 998 | 11 612 | ilk |
| `xlsx-*.js` | 418 621 | 137 922 | tembel |
| `cropper-bundle-*.js` / `.css` | 37 589 / 4 947 | 12 076 / 1 390 | tembel |
| woff2 (21 dosya) | 203 468 toplam | — | `unicode-range`'e göre |

- **Karşılaştırma:** eskiden ilk yükte CDN'den Firebase 3 dosya (~150 KB gzip), SheetJS full (~315 KB) ve Cropper (~12 KB) geliyordu; bunlara satır içi uygulamanın ~39 KB'ı ekleniyordu. Toplam ~516 KB gzip idi. Şimdi ilk yük ~166 KB JS ve ~17 KB HTML+CSS. Plandaki ≤170 KB hedefi tutuyor.
- Firebase, Rolldown `codeSplitting.groups` ile ayrı parçaya alındı. Bu hem 500 kB parça uyarısını kaldırdı hem de uygulama kodu değişince kullanıcının Firebase'i yeniden indirmesini önlüyor.

## 6. Değişmeyenler

- Anahtarlar aynı: `tradelog_v3`, `tradelog_v3_backup`, `tradelog_draft`, `tradelog_compact`, `tradelog_sync_{uid}`, IndexedDB `tradelog_db`/`trades`/`'all'`.
- Firestore yolu (`users/{uid}/trades/{id}` → `{data, u}`) aynı.
- Diffte bu dizelere dokunan satır yok (grep ile denetlendi).
- `manifest.json`, `icons/`, SW kayıt satırı ve `sw.js` URL'si aynı.
- Gerçek Firebase'e bağlanılmadı. Firebase ayarlarında değişiklik yok.

## 7. kart6-veri-hatalari ile çakışma

`src/features` altında iki dosyada küçük değişiklik var; `src/storage` altında değişiklik yok:
- `src/features/images/cropper.js`: import satırları eklendi. `img.onload` artık `loadCropper()` sözünü bekliyor. Bekleme sırasında iptal ya da başka görsel varsa Cropper kurulmuyor; yükleme hatasında toast çıkıyor.
- `src/features/export/excel.js`: import satırı eklendi. Fonksiyon `async` oldu. `XLSX.utils` kullanımından hemen önce `await loadXlsx()` çağrılıyor; hata olursa toast gösterilip çıkılıyor.

Veri hazırlayan gövde değişmedi.

## 8. Açık konular ve öneriler

1. SheetJS yükseltmesi (§1) ayrı karar. `cdn.sheetjs.com` için ağ izni gerekiyor.
2. Hata durumu için iki yeni toast metni var: "⚠️ Kırpma aracı yüklenemedi (internet?)" ve "⚠️ Excel modülü yüklenemedi (internet?)". Eskiden bu durumda sayfa hatası oluşuyordu.
3. Cropper CSS'i npm'deki küçültülmemiş `cropper.css`'ten geliyor (`cssMinify: false`). Kurallar CDN'deki `.min.css` ile aynı [Tahmin: aynı kaynaktan üretiliyor]; aradaki fark ~120 B gzip.
4. Ön önbellek her sürümde ~1,27 MB ham indiriyor (xlsx ve Firebase dahil). Mobil veri açısından kabul edilebilir [Tahmin]; istenirse K8'de SheetJS önbelleğe alma ertelenebilir.
5. Testler artık `dist-test`'e karşı koşuyor; `dist` üretim paketi yalnızca `check:dist` ile denetleniyor. Gerçek Firebase API yüzeyi (ör. `firebase.auth.GoogleAuthProvider`) tarayıcıda tıklama düzeyinde denenmiyor; eskiden de denenmiyordu. Firebase Emulator testi önerilir.
