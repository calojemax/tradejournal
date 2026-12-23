# Aşama 3 · Kart 12 (A2-31) — Yükleme anında görsel küçültme/sıkıştırma + Storage planı

Dal: `kart12-gorsel-sikistirma` (app-store'dan). Push yapılmadı. Gerçek Firebase'e hiçbir istek gitmedi
(sahte bulut + yerel Chromium). package.json değişmedi; yeni bağımlılık yok.

## Kural 1 notu — CEO'nun kullanımına etkisi

- **Yalnızca yeni eklenen görseller** etkilenir: kırpma sonrası giriş/kapanış görseli, "🖥 Ekrandan Al",
  "📋 Yapıştır", sürükle-bırak (hepsi kırpma yolundan geçer) ve + Ekle'deki satır içi kapanış görseli.
- **Mevcut kayıtlar değişmez:** açılışta, senkronda ve göçte hiçbir görsel yeniden kodlanmaz (test: bayt bayt aynı).
  Göç yok. Alan adları ve biçimi aynı (`screenshot` / `closeScreenshot` = dataURL dizesi).
- Canlı site, main ve mevcut TWA'ya dokunulmadı. Eski main (8e2fdd9) yeni WebP görselleri **gösterebiliyor**
  ve onları gereksiz yere yeniden göndermiyor (test).
- Kullanıcının göreceği fark: yeni görseller daha net (1280 → 1600 px) ve yaklaşık **yarı boyutta**.

## 1. Bugünkü yol (ölçüm öncesi)

| Yol | Kod | Ayar |
|---|---|---|
| Kırpma (giriş/kapanış; Ekrandan Al/Yapıştır/Sürükle-bırak buraya PNG besler) | `src/features/images/cropper.js` | `getCroppedCanvas` uzun kenar ≤ 1280, `toDataURL('image/jpeg', 0.75)` |
| Satır içi kapanış (KAPALI) | `src/features/trades/inline-review.js` | aynı: 1280, JPEG 0,75 |
| Bulut sığdırma (G-17) | `src/sync/firebase.js` `fitTradeForCloud` | belge > 950 KB ise 1280/0,6 → … → 640/0,45 (yalnızca buluta giden kopyada) |

## 2. Ölçüm

Araç: `node tests/tools/gorsel-olcum.mjs` (Chromium 158, ağ kapalı). Fikstürler `tests/helpers/gorsel-fikstur.mjs`:
canvas'ta çizilen mum grafikleri, ızgara, eksen etiketleri ve 9–13 px yazılar (gerçek ekran görüntüsü depoya konmadı).
Kalite: parlaklık kanalında 8×8 pencereli SSIM.
**SSIM-k** = saklanan görsel ↔ aynı boyuta küçültülmüş kayıpsız orijinal (yalnızca sıkıştırma kaybı).
**SSIM-o** = saklanan görsel orijinal boyuta büyütülüp ↔ orijinal (küçültme + sıkıştırma; tam ekranda küçük yazının netliği).

| Fikstür | Seçenek | Boyut | dataURL KB | SSIM-k | SSIM-o |
|---|---|---|---:|---:|---:|
| **tv-koyu** 2560×1440, koyu tema, 11 px eksen | Bugün 1280 JPEG 0,75 | 1280×720 | 105 | 0,9853 | 0,9172 |
| | 1600 JPEG 0,75 (yedek yol) | 1600×900 | 149 | 0,9846 | 0,9341 |
| | 1280 WebP 0,80 | 1280×720 | 53 | 0,9872 | 0,9195 |
| | **1600 WebP 0,80 (seçilen)** | 1600×900 | **70** | **0,9915** | **0,9411** |
| | 1920 WebP 0,80 | 1920×1080 | 87 | 0,9900 | 0,9514 |
| **tv-acik** 1920×1080, RSI+MACD, 10 px | Bugün | 1280×720 | 95 | 0,9939 | 0,9431 |
| | 1600 JPEG 0,75 | 1600×900 | 136 | 0,9945 | 0,9631 |
| | **1600 WebP 0,80** | 1600×900 | **66** | 0,9935 | **0,9657** |
| **mobil** 1080×2400, emir defteri metni | Bugün | 576×1280 | 113 | 0,9887 | 0,9348 |
| | 1600 JPEG 0,75 | 720×1600 | 153 | 0,9901 | 0,9563 |
| | **1600 WebP 0,80** | 720×1600 | **97** | **0,9949** | **0,9646** |
| **yogun** 2560×1600, her hücrede 9 px sayı (en kötü) | Bugün | 1280×800 | 411 | 0,9750 | 0,6063 |
| | 1600 WebP 0,80 | 1600×1000 | 474 (bütçe üstü) | 0,9942 | 0,7181 |
| | **merdiven: 1600 WebP 0,70** | 1600×1000 | **403** | 0,9899 | **0,7140** |
| | 1600 JPEG 0,75 | 1600×1000 | 613 | 0,9782 | 0,7048 |
| | merdiven: 1280 JPEG 0,60 (yedek yolun son basamağı) | 1280×800 | 314 | 0,9604 | 0,5909 |
| **kucuk** 800×500 | Bugün | 800×500 | 43 | 0,9893 | 0,9893 |
| | **1600 WebP 0,80** (büyütülmez) | 800×500 | **24** | 0,9910 | 0,9910 |

Tam tablo (WebP 0,75; 1600 JPEG 0,80; merdiven basamakları) aracın çıktısındadır.

**Okuma:** Tipik ekran görüntülerinde 1600 WebP 0,8, bugünkünün **%35–65'i boyutunda** ve hem sıkıştırma kaybı
(SSIM-k) hem tam ekran netliği (SSIM-o, 1280'e göre +0,02…+0,03) daha iyi. 1920 px ek netlik veriyor ama %25 daha
büyük; 1600 dengeli nokta. Yoğun ısı haritasında hiçbir makul ayar 150 KB'a inmiyor; orada bütçe merdiveni boyutu
korurken kaliteyi düşürüyor (1600/0,7, yine bugünkünden daha okunaklı ve daha küçük).

## 3. Karar ve uygulama

Yeni modül `src/features/images/encode.js` → `encodeForStorage(canvas|img)`:

- **Uzun kenar ≤ 1600 px**, küçük görsel büyütülmez.
- **WebP 0,8** (tarayıcı canvas'tan WebP kodlayabiliyorsa; bir kez 2×2 canvas ile denenir). Kodlayamıyorsa
  (Safari/iOS WebKit `toDataURL('image/webp')` için PNG döndürür) **JPEG 0,75**.
- **Bütçe:** tek görsel ≤ 450 000 karakter. Aşılırsa merdiven: WebP 1600/0,8 → 1600/0,7 → 1600/0,6 → 1280/0,6;
  JPEG 1600/0,75 → 1600/0,65 → 1280/0,6. İki görsel + meta veri < 950 KB → yeni görsellerde G-17 fit yolu
  pratikte çalışmaz. Hiçbir basamak sığmazsa (ör. saf gürültü) son basamak saklanır ve G-17 eskisi gibi devreye girer.
- **Belge boyutu:** iki tipik görselli işlem ~150–200 KB (< 300 KB hedefi; test 300 KB sınırını doğruluyor).
- Kırpma: `getCroppedCanvas({ maxWidth: 1600, maxHeight: 1600 })` + `encodeForStorage`. Satır içi kapanış da aynı fonksiyon.
- **Değişmeyenler:** G-17 `fitTradeForCloud`/`shrinkImage` (bulut kopyası, JPEG) aynı; açılış, senkron, göç, JSON yedek
  yolları görsellere dokunmuyor; veri biçimi aynı.

## 4. Eski sürüm uyumluluğu (WebP dataURL)

- Eski main 8e2fdd9 görseli yalnızca `<img src="${t.screenshot}">` ile gösteriyor; bulut küçültmesi `startsWith('data:image')`
  diye bakıyor; MIME'ye bağlı kod yok (kaynak okundu).
- **Test** (`tests/fixtures/legacy/main-8e2fdd9.index.html`, aynı origin, sahte bulut): yeni uygulamada WebP giriş + kapanış
  görselli işlem eklenip buluta gönderildi → eski main aynı depo ve bulutla açıldı → işlem bayt bayt aynı, detay
  penceresinde iki `<img>` WebP olarak 1600×900 çözülüyor, eski main **hiç yazma yapmıyor**, sayfa hatası yok.
  Sonuç: **JPEG'de kalmaya gerek yok.**
- Sınır: WebP'yi **çözemeyen** tarayıcılar (iOS/macOS Safari 14 öncesi, 2020) yeni görselleri gösteremez **[Tahmin: CEO'nun
  kullanımında yok — TWA Android Chrome]**. Bu tarayıcılar zaten WebP kodlayamadığı için kendi ekledikleri görseller JPEG olur.

## 5. Testler

Yeni: `tests/regression/gorsel-sikistirma.spec.mjs` (10 test)

| Test | Doğruladığı |
|---|---|
| kırpma → tv-koyu / tv-acik / mobil / yogun | WebP; beklenen boyut (1600×900, 720×1600, 1600×1000); tipik ≤ 150 KB, yoğun ≤ 450 KB |
| büyük küçülür, küçük büyütülmez | 2560 → 1600; 800×500 aynen kalır |
| satır içi kapanış görseli | aynı kodlama (WebP, 1600, ≤ 150 KB) |
| WebP kodlayamayan tarayıcı | JPEG'e düşer, 1600, bütçe içinde |
| mevcut görseller | PNG ve 1280 JPEG içeren fikstür: açılış + yenileme + giriş/senkron sonrası bellek, IndexedDB ve bulut belgesi bayt bayt aynı; `tradelog_fit_` boş |
| iki tipik yeni görsel + senkron | bulut belgesi = yerel nesne, < 300 KB; `tradelog_fit_` boş (fit yolu çalışmadı) |
| eski main WebP | yukarıdaki §4 |

Güncellenen beklentiler (yalnızca biçim/boyut): TR-100 (journal), TR-072 (pozisyon), TR-222 (pwa), A2-33 iki test
(turkce-yol): `data:image/jpeg` → `data:image/webp`, TR-100'de `≤ 1280` → `= 1600`.
Değişmeyen: G-17 testleri (veri-hatalari, uyumluluk) — gürültü görseli hâlâ 950 KB'ı aşıyor ve fit yolu aynen sınanıyor.

Sonuçlar: bkz. §7.

## 6. Storage planı

Ayrı belge: `docs/raporlar/asama3-storage-plani.md` (yol yapısı, `storage.rules` taslağı, geriye uyumlu v2 alanı,
eski istemci uyumluluğu, emülatör göç testi planı, Blaze gereksinimi ve maliyet [Tahmin]).
**Blaze'e geçiş CEO'nun ayrı kararıdır**; bu kart başlatmaz.

## 7. Doğrulama

| Komut | 1. koşu | 2. koşu |
|---|---|---|
| `CI=1 npm test` (build + build:test + check:dist + Playwright, 3 proje) | **292/292 yeşil** | **292/292 yeşil** |
| `CI=1 npm run test:prod` (gerçek SDK'lı dist, ağ kapalı) | **5/5 yeşil** | **5/5 yeşil** |

Derleme uyarısız (`vite build` ve `vite build --mode test` çıktılarında uyarı yok). Bu koşulardan önceki bir
ilk koşuda yalnızca A2-33'ün iki testi eski `jpeg` beklentisi yüzünden kırmızıydı; beklenti güncellendi (§5).

## 8. Açık noktalar

- G-17 bulut kopyası küçültmesi (`shrinkImage`) hâlâ JPEG üretiyor; yeni görsellerde neredeyse hiç çalışmayacağı için
  dokunulmadı (eski main uyumluluk testi bu biçimi bekliyor).
- Gerçek cihaz (Android TWA, iOS Safari) ölçümü yapılmadı; Chromium'un WebP kodlayıcısı Android Chrome ile aynı libwebp'tir **[Tahmin]**.
- Gerçek trading ekran görüntüleriyle (CEO'nun kendi görselleri) ölçüm yapılmadı; fikstürler sentetik.
