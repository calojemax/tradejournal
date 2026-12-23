# Aşama 3 — Kart 11: SheetJS güvenli sürüm (A2-29) ve kısmi çıkışlı işlemde giriş düzenleme (A2-30)

Dal: `kart11-sheetjs-kismi` (`app-store`'dan). Push yapılmadı. `main` ve `docs/BACKLOG.md` değişmedi.
Görsel yükleme (`src/features/images`) ve Capacitor alanlarına dokunulmadı.

## Özet

| Commit | İçerik |
|---|---|
| A2-29 | SheetJS 0.18.5 → **0.20.3**. Resmi tarball `vendor/xlsx-0.20.3.tgz` altında, bağımlılık `file:` ile. `check:dist` sürümü denetliyor. TR-158 eklendi |
| A2-30 | Giriş fiyatı değişince `partialExits[].pnl` yeniden hesaplanıyor; kapalı işlemde `pnl`/`outcome` da güncelleniyor; bilgi mesajı gösteriliyor. TR-068a–h ve TR-069 eklendi |
| Belgeler | TEST-LISTESI (TR-068, TR-069, TR-158; §7 sayıları) ve bu rapor |

**Doğrulama:** `CI=1 npm test` iki kez koşuldu, ikisinde de **293/293 yeşil** (4,1 dk ve 4,5 dk). `CI=1 npm run test:prod` iki kez koşuldu, ikisinde de **5/5 yeşil**. `vite build` uyarı vermedi. `npm audit` çıktısında `xlsx` yok. Kalan bulgular Firebase'in Node bağımlılıklarına ait (undici, @grpc/grpc-js, @fastify/busboy); bunlar Kart 5'ten beri biliniyor.

## 1. A2-29 — SheetJS 0.20.3

### Sürüm ve doğrulama
- **Güncel kararlı sürüm 0.20.3.** Kaynaklar: `https://cdn.sheetjs.com/xlsx.lst` listesinin son satırı ve `xlsx-latest/package/package.json`. Kontrol tarihi 2026-12-23.
- **Güvenlik:** cdn.sheetjs.com/advisories sayfasına göre CVE-2023-30533 0.19.2'ye kadar olan sürümleri, CVE-2024-22363 0.20.1'e kadar olan sürümleri etkiliyor. 0.20.3'te ikisi de kapalı.
- **Tarball:** `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`, 2 409 319 bayt.
  - SHA-256: `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8` (`vendor/SHA256SUMS` dosyasında).
  - `package-lock.json` bütünlüğü: `sha512-oLDq3jw7…+3AJA==`. Değer dosyadan `openssl dgst -sha512` ile ayrıca hesaplandı, aynı çıktı.
- CDN, SHA-256 değerini ayrı bir dosya olarak yayınlamıyor (`.sha256` adresi 404 döndü). docs.sheetjs.com bu ortamdan erişilemedi. Bu yüzden SHA-256 resmi bir değerle karşılaştırılamadı [Doğrulanamadı]; değer indirilen dosyadan hesaplandı.
- Temiz kurulum denendi: `rm -rf node_modules && npm ci` sorunsuz çalıştı ve `node_modules/xlsx` 0.20.3 olarak kuruldu.

### Neden `vendor/` + `file:`, neden CDN URL'si değil
SheetJS'in npm belgesi iki yolu da gösteriyor: `npm i --save https://cdn.sheetjs.com/xlsx-<v>/xlsx-<v>.tgz` ya da tarball'ı depoya koyup kullanmak (vendoring). CI için **vendor** seçildi:
1. **Dış hosta bağımlılık yok.** `npm ci` yalnızca npm kayıt defterine ve depoya ihtiyaç duyuyor. cdn.sheetjs.com Cloudflare arkasında; sayfada bot denetimi betiği görülüyor. Bu ortamda da Kart 5'te host kapalıydı. CDN'deki bir kesinti ya da bot denetimi CI'ı kırmaz.
2. **Bayt düzeyinde sabit.** Dosya git'te duruyor ve lockfile'daki sha512 ile doğrulanıyor. URL'li yolda da bütünlük denetleniyor, ama dosya her kurulumda yeniden indiriliyor.
3. **Bedeli:** depoya 2,4 MB ikili dosya eklendi. Yükseltme adımları `vendor/README.md`'de yazılı.

### Lisans
- SheetJS'in lisansı Apache-2.0. Tarball içindeki `package/LICENSE` değiştirilmedi ve `node_modules/xlsx/LICENSE` olarak kuruluyor. Aynı metin `vendor/xlsx-0.20.3.LICENSE` olarak da depoda.
- Eski sürüm fikstürünün lisansı da yanında: `tests/fixtures/legacy/xlsx-0.18.5.LICENSE`.
- Derlenmiş parçada `/*! xlsx.js (C) … SheetJS */` başlık yorumu yok. Küçültücü bu yorumu 0.18.5 ile de siliyordu [Tahmin: aynı derleme ayarı ve aynı başlık biçimi; eski `dist` saklanmadığı için karşılaştırılmadı].

### Eski sürüm nerede duruyor
- Eski canlı main (`tests/fixtures/legacy/main-8e2fdd9.index.html`) SheetJS 0.18.5'i cdnjs'ten yüklüyordu. Testlerde bu istek eskiden `node_modules`'taki aynı sürümle karşılanıyordu.
- Artık `node_modules`'ta 0.20.3 var. Bu yüzden 0.18.5'in `dist/xlsx.full.min.js` dosyası `tests/fixtures/legacy/xlsx-0.18.5.full.min.js` olarak fikstüre alındı (SHA-256 `c9506197…3c99`, npm paketinin `dist/` kopyası).
- Bu dosya npm bağımlılığı değil. Bu yüzden `npm audit` onu raporlamıyor ve uygulama paketine girmiyor.

### Çıktının aynı kaldığının kanıtı: TR-158 (`tests/regression/excel-surum.spec.mjs`)
- **TR-158a (node):** Uygulamanın kullandığı biçimde (iki sayfa, `!cols`, Türkçe karakterler, ondalıklı ve negatif sayılar, boş hücre, `&<>"`) aynı veri 0.18.5 ve 0.20.3 ile yazılıyor. Dört çapraz okumanın hepsinde sayfa adları, `!ref`, `!cols` ve her hücrenin `{t, v, w}` değeri aynı çıkıyor. Ayrıca sürümün en az 0.20.2 olduğu denetleniyor.
- **TR-158b (tarayıcı):** Eski main (0.18.5) ve yeni uygulama (0.20.3) aynı F1 verisi ve aynı sabit saatle ↓ EXCEL ile dosya indiriyor. İki dosya hücre hücre aynı: 2 sayfa, 29 sütun × 5 satırdan fazla hücre. Karşılaştırma iki okuyucuyla da yapılıyor.
- TR-151, TR-222 (çevrimdışı Excel) ve A2-07 sürüm güncelleme testleri değişmeden yeşil.
- `check:dist` artık parçada kurulu sürümün yazılı olduğunu ve sürümün en az 0.20.2 olduğunu denetliyor. Eski denetim 0.18.5'e sabitti.

### Boyut
SheetJS parçası 418,6 KB'tan 486,6 KB'a çıktı (gzip 137,9 KB'tan 159,5 KB'a). Parça tembel yükleniyor, yani ilk yükü etkilemiyor. Ön önbelleğe alınan toplam boyut yaklaşık 68 KB arttı.

**Not:** 486,6 KB, Vite'ın 500 kB parça uyarısı sınırına yakın. Sonraki bir SheetJS sürümü bu sınırı aşarsa build uyarı verir.

## 2. A2-30 — Kısmi çıkışlı işlemde giriş fiyatını düzenleme

### Davranış
Düzenleme formunda KAYDET'e basıldığında (`doSaveTrade`) yeni davranış yalnızca şu koşulların üçü birden sağlanınca devreye giriyor:
- düzenlenen kayıtta kısmi çıkış var,
- yeni giriş fiyatı geçerli bir sayı,
- yeni giriş fiyatı kayıtlı girişten farklı.

O zaman:
- **Kısmi çıkışlar:** her `partialExits[i].pnl`, `partialExitPnl` ile yeniden hesaplanıp 2 basamağa yuvarlanıyor. Kullanılan yön formdaki (kaydedilen) yön. Formül, `confirmPartialClose`'un kayıtta kullandığı satırın aynısı. `price`, `size`, `date`, `note` alanları, anahtar kümesi ve sıra değişmiyor; yeni alan eklenmiyor. Fiyatı ya da miktarı sayı olmayan kısmi çıkışa dokunulmuyor.
- **Kapalı işlem:** `pnl` ve `outcome`, yeni kısmi değerlerle `computeClosePnl` üzerinden hesaplanıyor. Girdiler formun önizlemesindekilerle aynı. Böylece kayıt, P&L aracının formülüyle tutarlı kalıyor.
- **Açık işlem:** yalnızca `partialExits[].pnl` değişiyor.
- **Mesaj:** mevcut toast'ta "✓ Güncellendi! Kısmi çıkışların kâr/zararı yeniden hesaplandı" gösteriliyor. Toast tek satırlık olduğu ve ikinci çağrı ilkini sildiği için iki metin tek mesajda birleştirildi.
- **Giriş aynıysa** (aynı değer yeniden yazılsa da, ör. `100.0`) hiçbir şey yeniden hesaplanmıyor ve toast yalnızca "✓ Güncellendi!". **Kısmi çıkış yoksa** kod yolu eskisiyle aynı.

### Kod
- `src/lib/pnl.js` dosyasına iki fonksiyon eklendi:
  - `partialExitPnl`: kısmi çıkış formülü. `positions.js`'teki iki kopya (`recalcPartialClose`, `confirmPartialClose`) artık bunu çağırıyor; davranış aynı (TR-068h, 280 girdide eski satırla `toBe`).
  - `recalcPartialExits`: saf; girdiyi değiştirmiyor.
- `src/features/trades/save.js`: yukarıdaki koşul ve toast.

### Testler (`tests/regression/kismi-giris-duzenle.spec.mjs`)

| Vaka | Senaryo | Sonuç |
|---|---|---|
| TR-068a | Kapalı long, giriş 100 → 105 | Kısmi +50 → +23,81. Toplam +150 → +95,24, sonuç WIN. IndexedDB'de kalıcı; kartta yeni realize görünüyor |
| TR-068b | Kapalı short, kısmi çıkışlarla tamamen kapanmış, giriş 100 → 92 | Kısmi değerler −16,30 ve +10,87. Toplam −5,43, sonuç LOSS'a döndü |
| TR-068c | Açık long, giriş değişti | Kısmi P&L yeniden hesaplandı, işlem açık kaldı |
| TR-068d | Açık short, giriş değişti | Kısmi P&L yeniden hesaplandı |
| TR-068e | Kapalı, yalnızca not değişti | Hiçbir alan yeniden hesaplanmadı, ek mesaj yok |
| TR-068f | Açık, giriş aynı değer olarak yeniden yazıldı | Formülle uyuşmayan saklı kısmi pnl'e bile dokunulmadı, ek mesaj yok |
| TR-068g | Kısmi çıkış yok | Eski davranış; `partialExits` alanı eklenmedi |
| TR-068h | Saf fonksiyonlar | Formül eşdeğerliği ve girdinin değişmediği |
| TR-069 | Üç kayıt düzenlendikten sonra | `scanPnlRepairs` → `{fixes: [], manual: []}`; araç arayüzünde "Düzeltilecek kayıt bulunamadı" |

Her vakada anahtar kümesinin aynı kaldığı ve beklenen alanlar dışında hiçbir alanın değişmediği de denetleniyor.

**Değişikliğin gerçekten test edildiğinin kanıtı:** `save.js` değişikliği geri alınınca TR-068a–d ve TR-069 kırmızıya döndü.

### Kural 1–3 notu: CEO'nun verisine etkisi
- **Otomatik göç yok.** Uygulama açılırken, senkron sırasında ya da P&L aracında hiçbir kayıt değişmiyor.
- **A2-30 yalnızca kullanıcı kendisi** kısmi çıkışlı bir işlemin giriş fiyatını düzenleme formunda değiştirip KAYDET'e bastığında çalışıyor. O zaman da yalnızca o kaydın `partialExits[].pnl` alanları değişiyor; işlem kapalıysa `pnl` ve `outcome` da değişiyor.
- **Değişiklik buluta nasıl gidiyor:** mevcut `saveData` yoluyla (IndexedDB, girişliyse bulut push). Diğer düzenlemelerden farkı yok.
- **Veri yapısı:** yeni alan yok, silinen ya da yeniden adlandırılan alan yok, localStorage anahtarları aynı. Eski main bu kayıtları aynen okuyabiliyor (`uyumluluk.spec` yeşil).
- **Gerçek Firestore'a dokunulmadı.** Testler yalnızca taklit bulut ve sahte veriyle koştu.
- **A2-29 veriye dokunmuyor.** Yalnızca Excel dosyası üretiyor ve içerik birebir aynı (TR-158).

## 3. Gözlemler ve açık noktalar
1. **Açık işlemde `pnl` siliniyor (mevcut davranış, A2-30 öncesinden):** kısmi çıkışlı açık bir işlem formdan düzenlenip kaydedilince `pnl` alanı `null` oluyor (`statusFields`). Bu, giriş değişmese de oluyor ve A2-30 bunu değiştirmedi.
   - Kart ve detay ekranı realize tutarını `partialExits`'ten hesapladığı için orada etkisi görünmüyor.
   - Excel'de ise o işlemin "P&L ($)" hücresi boş kalıyor.
   - İstenirse ayrı bir kartta ele alınabilir.
2. **Kapalı ve poz 0 olan işlem düzenlenince `posSize` 0'dan `null`'a dönüyor** (`parseFloat(...) || null`; mevcut davranış, TR-088'de de var). TR-068b bunu bilerek kabul ediyor.
3. Yön değiştirilip giriş aynı bırakılırsa kısmi P&L yeniden hesaplanmıyor. Kart yalnızca giriş fiyatı değişikliğini tanımlıyor.
4. Excel yalnızca yazılıyor, dosya okuma yok. Bu yüzden iki CVE uygulamada pratikte kullanılamıyordu [Tahmin: CVE metinleri dosya okuma ve regex işleme yollarını anlatıyor]. Yükseltme audit bulgusunu ve gelecekteki riski kapatıyor.
