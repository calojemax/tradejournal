# Aşama 2 — A2-08: Eski veri uyumluluk testleri

Dal: `kart9-uyumluluk` (`app-store` f59fdb6'dan). Push yapılmadı. `main`, `app-store`, `src/`, `index.html`, `sw.js`, `manifest.json` ve `docs/BACKLOG.md` değişmedi. Yalnızca `tests/` altına yeni dosyalar ve bu rapor eklendi.

**Sonuç:** `CI=1 npm test` (PORT verilmedi, boş port seçildi) üst üste 3 kez yeşil: **140/140** (119 eski + 21 yeni). Yeni uygulama, canlı sürümün (main 8e2fdd9) ve acil düzeltme öncesi sürümün (f4c0e58) ürettiği gerçekçi yerel veriyi **birebir** açıyor. İleri yönde uyumsuzluk bulunmadı, bu yüzden `test.fail` ile işaretlenen test yok. Geri dönüşte (yeni uygulamanın verisi eski main'de) veri kaybı ya da gönderim fırtınası yok. Tek fark büyük görselli işlemlerde (Bölüm 4.2).

| Dosya | Ne |
|---|---|
| `tests/tools/altin-veri-uret.mjs` | Altın veri üretici: `git show <rev>:index.html` → geçici klasör → Playwright + taklit Firebase → gerçek UI akışları → localStorage + IndexedDB dökümü |
| `tests/helpers/eski-surum.mjs` | Üretici ve testlerin ortak kodu: eski sürümün CDN'lerini yerelden karşılama, depoyu uygulama kodu çalışmadan tohumlama, döküm, UI akışları, **ölçüm** (`measure`), eski main'i ayrı bağlamda açma |
| `tests/fixtures/legacy/main-8e2fdd9.json` | Canlı sürümde üretilen veri (109 KB) |
| `tests/fixtures/legacy/pre-hotfix-f4c0e58.json` | Acil düzeltme öncesi sürümde üretilen veri (107 KB) |
| `tests/fixtures/legacy/main-8e2fdd9.index.html` | Geri dönüş testleri için eski main'in birebir kopyası (`git show 8e2fdd9:index.html` ile bayt bayt aynı, 190 KB). CI'daki sığ klon eski git nesnesine ulaşamayacağı için tutuluyor |
| `tests/regression/uyumluluk.spec.mjs` | 21 test |

---

## 1. Altın veri nasıl üretildi

`node tests/tools/altin-veri-uret.mjs` (depo kökünde, `npm ci` sonrası, git geçmişi gerekir; yaklaşık 20 sn).

- Eski `index.html` geçici klasörden `tests/server.mjs` ile `/tradejournal/<sürüm>/` altında sunuluyor. Testlerle aynı ortam kullanılıyor: Chromium, `tr-TR`, `Europe/Istanbul`, service worker kapalı.
- Dış istekler yerelden karşılanıyor. Cropper 1.6.1 ve SheetJS 0.18.5 `node_modules`'tan geliyor. gstatic Firebase betikleri boş geliyor, `window.firebase`'i `cloud-fake.js` kuruyor. Google Fonts boş CSS. Listede olmayan her dış istek kesiliyor ve üretim hata veriyor. **Gerçek Firebase'e istek yok** (kural 2).
- Saat sabit: işlemler 1–20 Aralık 2026'ya yayılıyor (`clock.setSystemTime`). Ölçüm, testlerle aynı anda (21.12.2026 10:00) sayfa yeniden açılarak yapılıyor. Böylece eski sürümün kendi kalıcılığı da denenmiş oluyor.
- Görseller tarayıcıda canvas ile çizilen küçük JPEG'ler (480×300, 360×240, 400×400; "TEST GRAFİK n" yazılı degrade). Kişisel veri yok. Kırpma modalından geçip uygulamanın kendi JPEG'ine (q 0.75) dönüşüyor.
- Fikstürdeki alanlar:
  - `localStorage`: test anahtarları (`__fake*`) hariç.
  - `indexedDB`: `{version, stores, keys, all}`.
  - `cloud`: taklit buluttaki `users/uid-A/trades` belgeleri ve oturum.
  - `expected`: **o eski sürümde ekranda ölçülen değerler**. Başlık (işlem sayısı, kazanma %, net P&L), Journal kart metinleri, her işlemin detay modalı metni ve görsel boyutları, Analiz kartları, Review (son 7 gün) ve kompakt durum.
- Üretici hata verirse fikstür yazılmıyor: `pageerror`, beklenmeyen dış istek ya da ölçüm sırasında buluta yazma.

### 1.1 Senaryo — `main-8e2fdd9.json` (canlı sürüm, girişli kullanıcı)

uid-A ile baştan girişli kullanıcı, 7 işlem. Hepsi buluta gönderildi, `tradelog_sync_uid-A` 7 kayıt tutuyor, oturum açık kalıyor.

| İşlem | Akış |
|---|---|
| BTC #1 (açık) | Görselli giriş → kademe (+500) → kısmi çıkış (600, TP1) |
| ETH (kapalı, kazanç) | Açık → TAM KAPAT + review (yes/right/yes) + "Hatasız" + kapanış görseli |
| EURUSD (kapalı, zarar) | Formdan doğrudan KAPALI + inline review + 2 hata + kapanış görseli |
| SOL (kapalı) | İki kısmi çıkışla tamamen kapandı |
| THYAO (kapalı, zarar) | Kademe → zararla TAM KAPAT |
| GBPUSD (BE) | Formdan KAPALI, çıkış fiyatı = giriş fiyatı |
| ALTIN (açık) | Görselli, iki strateji ("News Trade" = CVD etiketi) |

Kompakt mod **açık** (`'1'`). Kaydedilmemiş bir taslak var. Anahtarlar: `tradelog_compact`, `tradelog_draft`, `tradelog_sync_uid-A`, `tradelog_v3_backup`.

### 1.2 Senaryo — `pre-hotfix-f4c0e58.json` (acil düzeltme öncesi + daha eski dönem)

- Daha eski, IndexedDB öncesi sürümün bıraktığı `tradelog_v3` (F2, eski şema: `strategy`, sayısal `emotion`, `time`, `exitTime`) f4c0e58 ile açıldı ve IndexedDB'ye göç etti. `tradelog_v3` silinmedi.
- Girişsiz 3 işlem eklendi:
  - AVAX: görselli, açık.
  - XRP: kademe, kısmi çıkış, review'lu tam kapatma, kapanış görseli.
  - NAS100: formdan KAPALI, inline review, görsel.
- Kompakt mod açılıp kapatıldı (`'0'`).
- uid-A ile girildi, 6 işlem gönderildi. Girişliyken GÜMÜŞ eklendi (görselli, kısmi çıkış).
- **Eski çıkış davranışı** uygulandı: yerel veri ve `tradelog_sync_uid-A` cihazda kaldı, oturum kapandı.
- Kaydedilmemiş bir taslak var.
- Anahtarlar: yukarıdakiler + `tradelog_v3`.

---

## 2. Testler (`tests/regression/uyumluluk.spec.mjs`, 21 test)

Fikstür yeni uygulamaya (dist-test) şöyle yükleniyor: önce aynı origin'deki 404 sayfasında localStorage ve IndexedDB **uygulama kodu çalışmadan** tohumlanıyor, sonra uygulama açılıyor. Taklit bulut eski oturumun belgeleriyle başlıyor. Ölçüm, eski sürümde kullanılan kodla (`measure`) yapılıyor.

| # | Test | Fikstür | Kanıtladığı |
|---|---|---|---|
| 1–2 | Fikstür boyutu < 2 MB, gerçekçi içerik | ikisi | Kademe, kısmi çıkışlı açık işlem, review, iki tür görsel, senkron haritası ve taslak gerçekten fikstürde var |
| 3–4 | **TR-251** açılış: alanlar ve ekran birebir | ikisi | Bellekteki işlemler = fikstür (derin eşit). Başlık (`7 (2⏳)` / `40%` / `$-51` ve `7 (3⏳)` / `50%` / `+$97`), kart metinleri, detay metinleri, Analiz ve Review, **eski sürümde ölçülenle aynı** |
| 5–6 | Görseller açılır | ikisi | Detaydaki `<img src>` kayıtlı JPEG data URL'iyle bayt bayt aynı ve `naturalWidth > 0` |
| 7–8 | Taslak geri gelir | ikisi | Bant çıkıyor. DEVAM ET → sembol, giriş, SL, not, tarih, yön ve stratejiler geri geliyor |
| 9–10 | Kompakt mod korunur | ikisi | `'1'` → `body.compact` + düğme etkin; `'0'` → kapalı |
| 11–12 | Anahtarlar silinmez, değişmez | ikisi | Açılış ve gönderim zamanlayıcısı sonrası fikstürdeki her localStorage anahtarı aynı değerde. Yeni anahtarlar yalnızca beklenen liste (`tradelog_fit_*`, `tradelog_v3_bozuk`, `tradelog_fscache_owner`; pratikte yalnızca `tradelog_fscache_owner` eklendi). IndexedDB sürüm 1, store `trades`, tek anahtar `all`, içerik aynı |
| 13 | **TR-252** girişli açılış | main | Buluta **0 yazma**, çoğalma yok, `tradelog_sync_uid-A` bayt bayt aynı. **TR-253:** eski haritadaki her hash = yeni `tradeHash` |
| 14 | Çıkış + aynı hesapla yeniden giriş | main | Çıkışta görünüm temizleniyor. Girişte 7 işlem buluttan aynen geri geliyor; set/delete yok, harita aynı |
| 15 | **TR-252** eski çıkıştan kalan veri | pre-hotfix | Girişsiz 7 kart görünüyor. uid-A ile girişte 0 yazma, çoğalma yok. Bütün anahtarlar ve IndexedDB aynı |
| 16 | **Geri dönüş:** yeni uygulamanın verisi eski main'de | main | Yeni uygulamada şunlar yapıldı: görselli işlem, kademe, kısmi çıkış, review'lu tam kapatma, kompakt kapatma, taslak. Sonra aynı depo ve bulutla eski main açıldı. İşlemler aynı. Ölçümün tamamı yeni uygulamada ölçülenle aynı. Eski main 0 yazma yaptı, taslak geri geldi, `pageerror` yok. **TR-254:** yeni uygulamada aynı akışla kaydedilen nesnenin alan sırası eski main'inkiyle aynı |
| 17 | Geri dönüş: büyük görselli işlem (G-17) | main | Bölüm 4.2 |
| 18 | Eşdeğerlik: eski şemalı işlemi düzenleme (**TR-250**) | pre-hotfix | Aynı adım iki sürümde aynı IndexedDB'yi (alan sırası dahil) ve aynı localStorage'ı üretiyor. `strategy` → `strategies` dönüşümü aynı |
| 19 | Eşdeğerlik: eski çıkıştan kalan A verisiyle **B** hesabına giriş | pre-hotfix | İki sürümde aynı onaylar, aynı ayıklama, aynı depo, aynı bulut. B'ye sızıntı yok, A'nın bulutu değişmedi |
| 20 | Kasıtlı fark G-14 | sentetik (F2) | Bölüm 4.3 |
| 21 | **TR-245** JSON yedek: eski main → yeni uygulama | main | Eski main'de (girişli) indirilen yedek = fikstür. Boş ve girişsiz yeni uygulamada geri yükleniyor (`✓ 7 eklendi, 0 güncellendi`). İşlemler ve ölçüm eski sürümle aynı. Mağaza uygulamasının origin'i farklı olduğu için yerel veriyi taşıyan yol bu (bulut senkronu da 13–15'te denendi) |

Testlerin gerçekten fark yakaladığı da denendi: fikstürde bir kart metni ve kompakt değeri bilerek bozuldu, ilgili testler kırıldı. Sonra geri alındı.

---

## 3. Uyumluluk kararı (kural 3)

**İleri yön (eski veri → yeni uygulama): uyumsuzluk yok.** İki gerçekçi veri setinde şunlar doğrulandı:

- Her alan değeri aynı.
- Ekrandaki her sayı ve metin aynı: işlem sayısı, kazanma %, net P&L, kartlar, detaylar, Analiz, Review.
- Görseller açılıyor, taslak ve kompakt tercih korunuyor.
- Hiçbir anahtar silinmiyor ya da değişmiyor.
- Senkron haritasının hash'leri kararlı. Girişte, yeniden girişte ya da eski çıkıştan sonraki girişte gereksiz gönderim ya da çoğalma yok.

Bu nedenle `test.fail` ile işaretlenecek bir bulgu çıkmadı. Bu kanıt, Aşama 2'nin main'e birleşmesine **veri uyumluluğu açısından engel olmadığını** gösteriyor. Sınırlar Bölüm 5'te.

## 4. Bulgular ve kasıtlı farklar

### 4.1 Geri dönüş (yeni → eski main): sorun yok
Test 16 sonucu: yeni uygulamanın yazdığı veriyi eski main aynen açıyor, aynı gösteriyor ve yeniden gönderim yapmıyor. Yeni anahtarlar (`tradelog_fscache_owner`, olası `tradelog_fit_*`, `tradelog_v3_bozuk`) eski main tarafından yok sayılıyor. `tradelog_fit_` öneki `tradelog_sync_` ile başlamadığı için eski `cloudDropForeign` onu başka hesabın haritası sanmıyor.

### 4.2 Geri dönüşte büyük görselli işlem (G-17) — küçük, bilinen fark
Bulut sınırını (950 KB) aşan görselli işlemde yeni uygulama yerel orijinali koruyor ve buluta küçültülmüş kopya gönderiyor (Kart 6). Eski main bu işlemi açınca şunları yapıyor (test 17, ölçüldü):

- İlk anlık görüntüde yerel hash ≠ bulut hash ve `_u` eşit olduğu için **yerel kopyayı buluttaki küçültülmüş kopyayla değiştiriyor**. Görsel dışındaki bütün alanlar aynı kalıyor.
- Buluta **yazmıyor**. Çoğalma yok. İkinci açılışta da yazma yok.

Sonuç: geri dönülürse o cihazdaki büyük görselin yüksek çözünürlüklü yerel orijinali, eski sürümün zaten yaptığı gibi küçültülmüş haline iniyor. Veri kaybı sayılmaz; kalite düşer.

**Düzeltilmesi önerilen yorum (src'ye dokunmadım):** `src/sync/firebase.js` G-17 bloğundaki "geri dönülürse büyük görselli işlemler bir kez daha (eskisi gibi yerinde küçültülerek) gönderilir" cümlesi ölçümle doğrulanmadı. Gerçekte gönderim olmuyor, yerel kopya bulut kopyasıyla değişiyor.

### 4.3 Kasıtlı davranış farkları (yeni uygulamanın hatası değil)
- **G-14 (Kart 6):** IndexedDB'de `all = []` ve `tradelog_v3` dolu. Eski main silinmiş işlemleri `tradelog_v3`'ten **geri getiriyor** (3 işlem). Yeni uygulama getirmiyor ve `tradelog_v3`'e dokunmuyor (test 20). Bu durum, eski sürümde bütün işlemlerini tek tek silmiş kullanıcıda oluşur. Not: böyle bir kullanıcı eski main'e geri dönerse işlemler tekrar görünür. Bu eski main'in hatasıdır.
- **Başka hesapla giriş (acil düzeltme, 8e2fdd9):** Eski çıkıştan kalan A verisiyle B hesabına girilince, yeni uygulama ve canlı main **aynı şekilde** davranıyor (test 19). A'nın işlemleri görünümden kalkıyor, `tradelog_v3` siliniyor, `tradelog_sync_uid-A`'dan o kimlikler çıkarılıyor. Veri A'nın bulutunda duruyor. Bu, kuralın "anahtar silinmez" maddesine biçimsel bir istisnadır. Ama canlıdaki onaylı acil düzeltme davranışıdır ve yeni uygulama bunu değiştirmiyor.

### 4.4 Test altyapısı notu
`testInfo.outputPath()` Türkçe karakterli test adından klasör üretiyor. Böyle bir yoldaki dosya `setInputFiles` ile seçilince kırpma modalı hiç açılmadı. Aynı dosya ASCII geçici yolda sorunsuz çalıştı. Testlerde geçici dosyalar `os.tmpdir()` altında tutuluyor. Kök neden [Doğrulanamadı].

## 5. Sınırlar
- Bulut ve oturum **taklit** (`cloud-fake.js`). Gerçek Firebase Auth oturumunun (`firebaseLocalStorageDb`) ve gerçek Firestore kalıcı önbelleğinin (A2-18) eski/yeni sürüm arasında taşınması burada denenemedi [Doğrulanamadı]. Eski main `enablePersistence` çağırmadığı için yeni uygulamanın bıraktığı Firestore IndexedDB önbelleğini kullanmaz ve silmez [Tahmin, SDK belgesine dayalı]. Sonraki girişte yeni uygulama sahipliği `tradelog_fscache_owner` ile denetliyor.
- Yalnızca masaüstü Chromium. Service worker ve önbellek adı geçişi (`tradelog-v3` → `tradelog-v4`) bu kartın kapsamında değil (Kart 8).
- Mağaza uygulamasında (Capacitor) origin farklı olacak, yerel depo hiç taşınmayacak. Bu testler aynı origin'de yerinde güncellemeyi ve geri dönüşü kanıtlıyor. Farklı origin'e taşıma yolları (JSON yedek, bulut) testler 13–15 ve 21'de.
- Fikstürlerdeki `_u` zaman damgaları üretim anının gerçek saatinden pay aldığı için üretici her koşuda bayt bayt aynı dosyayı üretmez. Senaryo ve ölçümler aynı kalır.

## 6. Yeniden üretme
```
npm ci
node tests/tools/altin-veri-uret.mjs      # fikstürleri ve main-8e2fdd9.index.html'i yeniden yazar
CI=1 npm test
```
