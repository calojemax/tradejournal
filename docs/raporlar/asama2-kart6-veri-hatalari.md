# Aşama 2 — Kart 6: Kalan veri hataları

Dal: `kart6-veri-hatalari` (taban `app-store` @ `6078411`) · Tarih: 2026-12-23 · Push yok

## Özet

- 9 düzeltme, her biri ayrı commit. Kartta 7 madde vardı. Çalışma sırasında iki CEO ürün kararı geldi: TR-066 ve G-20/TR-157. Bunlar kapsama alındı.
- Yeni testler `tests/regression/veri-hatalari.spec.mjs` dosyasında: **23 test**. Her düzeltmenin testi önce eski kodda koşturuldu ve kaldı, düzeltmeden sonra geçti (kanıtlar aşağıda).
- `PORT=4221 CI=1 npm test` **3 kez üst üste 106/106** (83 eski + 23 yeni; 1,0 / 1,1 / 1,0 dk). `check:dist` geçiyor.
- Eski veriyle açılış testleri yeşil: TR-212 F2 göçü, TR-210, F1 testleri.
- Kart 5 bu arada `app-store`'a alındı. `git merge-tree` ile denedim: `app-store` (6f070a4) + bu dal **çakışmasız** birleşiyor. Birleşik ağaçta (geçici worktree, ref güncellenmedi) `PORT=4221 CI=1 npm test` **107/107** geçti.
- **Anahtarlar ve şema:** Mevcut hiçbir alan ya da anahtar silinmedi, adı değişmedi, anlamı değişmedi. `tradelog_sync_{uid}` hâlâ bulut dokümanının `cyrb53(data)` hash'ini tutuyor (TR-204). Firestore biçimi `{data, u}` aynı. Otomatik göç yok.
- **Yeni ve ek anahtarlar:**
  - `tradelog_fit_{uid}` (G-17)
  - `tradelog_v3_bozuk` (G-15; yalnızca bozuk değer varsa yazılır)
- **Dokunulmayanlar:** BACKLOG, sw.js, package.json, CDN etiketleri. `index.html`'de yalnızca başlığa bir düğme eklendi ve menü öğelerine sınıf verildi (G-20).

## Commit'ler

| Commit | Madde |
|---|---|
| `2402067` | G-14 IndexedDB boşalınca eski `tradelog_v3` geri yüklenmiyor |
| `4f5fc77` | G-15 Bozuk `tradelog_v3` uygulamayı durdurmuyor |
| `e1b3c19` | G-02 Kısmi çıkış ön hesabında kalan |
| `d5fee2e` | f-entry / f-possize değişince çıkış P&L'i yeniden hesaplanıyor (G-05 benzeri) |
| `6f11a7f` | A2-24 / G-37 Çevrimdışı durum göstergesi |
| `ca587da` | G-13 XSS: `escapeHtml` / `jsArg` |
| `156ba7b` | G-17 Bulut küçültmesi yerel orijinali ezmiyor |
| `dbbf95e` | TR-066 Kalandan büyük kısmi çıkış engeli (CEO kararı) |
| `451317e` | G-20 / TR-157 Girişsiz JSON yedek (CEO kararı) |

---

## G-14 — Silinen işlemler eski `tradelog_v3`'ten geri dönüyordu

- **Kök neden:** `initStorage` yalnızca IndexedDB'deki **dolu** diziyi kabul ediyordu (`dbTrades.length > 0`). Göçten sonra işlemler tek tek silinince dizi `[]` kalıyor, `tradelog_v3` yeniden yükleniyordu. Kullanıcı girişliyse bu işlemler buluta da gidiyordu.
- **Düzeltme:** `src/storage/idb.js`. `'all'` anahtarı varsa (`Array.isArray`, boş dizi dahil) kaynak IndexedDB'dir. Göç yalnızca anahtar hiç yokken (`null`) yapılır. `tradelog_v3` silinmez.
- **Test:** F2 göçü → 3 işlemi tek tek sil → yenile. Sonuç: liste boş, `tradelog_v3` aynen duruyor. Ayrıca anahtar yokken göç eskisi gibi çalışıyor.
  - Önce: ✘ (silinen 3 işlem geri geldi, "Received +70 satır").
  - Sonra: ✓.
- **Mevcut kullanıcıya etkisi:** Verisi IndexedDB'de olan kullanıcıda (CEO dahil) açılış değişmez.
  - Tek fark şu durumda: IndexedDB'de `[]` VARKEN `tradelog_v3`'te eski veri duran cihaz. Artık eski veri **otomatik yüklenmez**. Bu, silmenin kalıcı olması demek.
  - [Tahmin] Göç hiç tamamlanmadan IndexedDB'ye `[]` yazılmış bir cihaz pratikte beklenmez: göç ilk açılışta yapılıyor.
  - Eski veri `tradelog_v3`'te durmaya devam eder, yani kurtarılabilir.

## G-15 — Bozuk `tradelog_v3` uygulamayı açılmaz yapıyordu

- **Kök neden:** `store.js` modül yüklenirken ve `initStorage` göçünde `JSON.parse(localStorage.getItem('tradelog_v3'))` korumasızdı. Ayrıştırılamayan değer betiği durduruyordu. Geçerli ama dizi olmayan `null` değeri de `legacy.length` satırında çöküyordu.
- **Düzeltme:** Yeni `src/storage/legacy.js` → `readLegacyTrades()`.
  - Değer ayrıştırılamazsa ya da dizi değilse **yok sayılır, silinmez**.
  - Ham değer bir kez `tradelog_v3_bozuk` anahtarına kopyalanır. Böylece sonradan `tradelog_v3`'ü silen akışlar (çıkış, sıfırlama, başka hesap temizliği) çalışsa bile ham değer kurtarılabilir.
  - Konsola tek bir `warn` yazılır.
- **Test:** `{bozuk`, `{"a":1}` ve `null` değerleri × IndexedDB dolu; ayrıca bozuk değer × IndexedDB yok. Beklenen: uygulama açılır, veri görünür, yeni işlem eklenebilir, değer yerinde durur ve kopyası alınır.
  - Önce: ✘ ×4 (ayrıştırılamaz değerde 15 sn zaman aşımı, uygulama ölü).
  - Sonra: ✓.
- **Mevcut kullanıcıya etkisi:** Geçerli `tradelog_v3` aynen okunur, davranış aynı. Yalnızca bozuk değeri olan cihaz artık açılır.

## G-02 — Kısmi çıkış ön hesabında kalan yanlıştı

- **Kök neden:** `recalcPartialClose` kalanı `t.posSize − kapanan − yeni` diye hesaplıyordu. `posSize` her kısmi çıkışta zaten kalana indiriliyor. Kapanan miktar iki kez düşülüyor, ikinci çıkışta "$0 · ⚠️ Pozisyon tamamen kapanır" görünüyordu.
- **Düzeltme:** `src/features/trades/positions.js`. Modal özetiyle aynı formül kullanılıyor: `(originalPosSize || posSize + kapanan) − kapanan − yeni`. Kayıt kodu zaten doğruydu, değişmedi.
- **Test:** 1000 → 500@110 → 200@110. Beklenen: "Kalan Pozisyon $300", uyarı yok, kayıt `posSize 300 / pnl 70`. Kalanın tamamı girilince uyarı yine çıkıyor.
  - Önce: ✘ (`$0`).
  - Sonra: ✓.
- **Etki:** Yalnızca ön hesap kutusu değişti. Saklanan veri aynı.

## Giriş fiyatı / pozisyon değişince P&L yeniden hesaplanmıyordu (G-05 benzeri)

- **Kök neden:** `f-entry`, `f-sl`, `f-tp` ve `f-possize` alanları `oninput="recalc()"` çağırıyor. `recalc` yalnızca risk kutusunu yeniliyordu, `recalcEntry` çağrılmıyordu. Çıkış girildikten sonra giriş ya da poz değişirse eski WIN/LOSS ve P&L kaydediliyordu.
- **Düzeltme:** `entry-form.js`. `recalc()` artık risk kutusunu (`recalcRiskBox`) yeniledikten sonra `recalcEntry()`'yi de çağırıyor.
  - `index.html`'e dokunulmadı.
  - Çağıran öbür yerlerde (`editTrade`, `resetForm`, taslak) `recalcEntry` zaten ayrıca çağrılıyordu. Sonuç aynı; yalnızca bir kez fazla hesap yapılıyor.
- **Test:** Üç senaryo.
  - Formda giriş 100→110: −45,45 LOSS.
  - Formda poz 1000→2000: +100.
  - Kapalı işlemi düzenleyip giriş 100→102: +29,41.
  - Önce: ✘ ×3 (WIN / +50 kaldı).
  - Sonra: ✓.
- **Etki:** Yalnızca yeni kayıt ve düzenleme anı etkilenir. Eski kayıtlar yeniden hesaplanmaz (göç yok).
- **Not:** Önizleme negatif P&L'i "$-45.45" diye gösteriyor. Bu eski biçim, değiştirilmedi.

## A2-24 / G-37 — Çevrimdışıyken "✓ Senkronize"

- **Kök neden:** `cloudPush` sonunda koşulsuz `setSyncStatus(failed ? 'error' : 'ok')` çağırıyordu. Çevrimdışıyken uzak anlık görüntü ya da "Şimdi eşitle" (gönderilecek iş yok) durumu yeşile çeviriyordu. TR-198 dalgalanmasının kökü buydu.
- **Düzeltme:** `sync/firebase.js`. Çevrimdışıyken sonuç `offline` oluyor. `cloudSyncNow` da çevrimdışıyken `syncing` yerine `offline` gösteriyor. Bağlanınca `online` olayı eskisi gibi gönderiyor ve `ok`'a dönüyor.
- **Test:**
  - Çevrimdışı → Şimdi eşitle: durum `offline`, menü uyarısı ve kırmızı nokta.
  - Çevrimdışı → uzak değişiklik → durum `offline` kalıyor; bağlanınca `ok`.
  - Önce: ✘ ×2 (`ok`).
  - Sonra: ✓.
- **Etki:** Yalnızca durum göstergesi. Veri akışı aynı.

## G-13 — XSS (kaçışsız innerHTML)

- **Kök neden:** Sembol, not, kapanış notu, kısmi çıkış notu, strateji ("Diğer" dahil), duygu, hatalar, tarih ve fiyat alanları şablonlara olduğu gibi basılıyordu. JSON geri yükleme ve bulut dışarıdan veri getirdiği için kötü niyetli bir yedek kod çalıştırabiliyordu. Kart `onclick`'ine giden kimlik de kod olarak yorumlanıyordu (G-21'in kod çalıştırma yönü).
- **Düzeltme:** Tek yardımcı dosyası: `src/lib/escape.js`.
  - `escapeHtml(v)`: `${v}` ile birebir aynı metni üretir (`null` → "null", sayı → String). Yalnızca `& < > " '` varlığa çevrilir. Özel karaktersiz veride HTML bayt bayt aynıdır.
  - `jsArg(id)`: satır içi işleyiciye konan kimlik. Sayısal kimlikte çıktı aynı. Dize kimlik tırnaklı dize sabiti olur, kod olarak çalışmaz.
  - **Kullanım yerleri:**
    - `list.js` (kart: tüm alanlar, sonuç sınıfı, 5 `onclick`)
    - `detail.js` (tüm alanlar, kademe ve kısmi satırları, değerlendirme, hatalar, görsel `src`)
    - `positions.js` (kademe ve kısmi özetleri)
    - `analytics.js` (strateji, sembol)
    - `charts.js` (duygu)
    - `review.js` (hata, setup, duygu, gün)
- **Test:**
  - Her alana ayrı `<img onerror>` yükü, görsellere öznitelikten kaçış yükü. Journal, detay, kademe/kısmi özetleri, Analiz ve Review gezildi; hiçbir yük çalışmamalı ve metin aynen görünmeli.
  - Dize kimlikli yük: çalışmamalı ve kart yine açılmalı.
  - Görünüm aynı: F1 Journal ve detay HTML'i, düzeltmeden **önce** üretilen anlık görüntüyle karşılaştırılıyor (`veri-hatalari.spec.mjs-snapshots/`).
  - Önce: ✘ ×2 (yük çalıştı: "EVL #"; onclick yükü çalıştı, modal açılmadı).
  - Sonra: ✓ ×3.
- **Etki:** Normal veride görünüm aynı (anlık görüntü testiyle kanıtlı). Notunda `<b>` gibi HTML yazmış bir kullanıcı artık bunu biçimlenmiş değil, düz metin olarak görür. [Tahmin] CEO verisinde bu yoktur.
- **Kalan:** G-21'in şema doğrulama yönü (geri yüklemede yalnızca `id != null` kontrolü) bu kartta yok.

## G-17 — Bulut küçültmesi yerel orijinali eziyordu

- **Kök neden:** `cloudPush` `fitTradeForCloud(t)`'yi yerel nesnenin **kendisine** uyguluyordu. Görsel yerinde küçülüyor, ardından `dbSaveTrades` ile IndexedDB'ye kalıcı olarak yazılıyordu.
- **Düzeltme (`sync/firebase.js`):**
  - Küçültme, işlemin JSON kopyasına uygulanıyor. Yerel nesne (bellek + IndexedDB) orijinal kalıyor. `_u` yerelde eskisi gibi atanıyor.
  - **Hash'i neye göre tutuyorum:**
    - `tradelog_sync_{uid}[id]` **eskisi gibi gönderilen bulut dokümanının hash'i**: `cyrb53(data)`. Biçim ve anlam aynı (TR-204 testi aynen geçiyor).
    - Küçültülen işlemde yerel nesnenin hash'i bu değerden farklı olur. Bunun için ek bir harita var: `tradelog_fit_{uid} = { id: { l: yerel nesnenin gönderildiği andaki hash'i, c: gönderilen dokümanın hash'i } }`.
    - Bir işlem şu iki durumdan birinde "bulutla eşit" sayılır: `tradeHash(t) === synced[id]` ya da `fit[id].c === synced[id] && fit[id].l === tradeHash(t)`.
    - Bu karşılaştırma (`isSynced` / `matchesCloud`) eskiden `tradeHash(t) === synced[id]` olan **her yerde** kullanılıyor:
      - gönderim atlama
      - çıkıştaki "gönderilmemiş" sayımı
      - `cloudDropForeign` (öbür hesabın fit haritası da okunuyor)
      - anlık görüntüde uzak silme
      - ilk sunucu anlık görüntüsünde silme tespiti
    - Anlık görüntüde ek kural: bulutta bizim küçük kopyamız duruyorsa (`rh === synced[id]`) ve yerel o gönderimden beri değişmediyse yerel ezilmiyor. Yenilemede ilk anlık görüntü orijinali korur.
  - Bayat fit kayıtları (`c ≠ synced[id]`) her kayıtta ayıklanıyor. Harita boşsa anahtar silinir. Çıkışta da silinir.
  - Anahtar `tradelog_sync_` önekiyle başlamıyor. `cloudDropForeign` onu başka hesabın senkron haritası sanmaz.
  - Küçültme gerekmeyen işlemlerde fit kaydı yok, davranış bayt bayt aynı.
- **Test:** ~3 MB PNG'li işlem, oturum `persist`. Beklenen sonuçlar:
  - Bulutta ≤ 950 KB JPEG var.
  - Bellekte ve IndexedDB'de orijinal PNG duruyor.
  - Senkron haritası `cyrb53(data)` değerini tutuyor.
  - "Şimdi eşitle" ve 1,6 sn bekleme sonrası yazma sayısı 1 (döngü yok).
  - Yenilemede orijinal korunuyor, yeniden yazma yok.
  - Yerel düzenleme yine 1 kez gönderiliyor.
  - Çıkışta yalnızca ilk onay soruluyor ("gönderilmemiş" yanlış alarmı yok); `tradelog_fit_` silinmiş.
  - Önce: ✘ (yerel görsel JPEG'e ezildi).
  - Sonra: ✓.
  - Hesap değiştirme (S1–S6), TR-185, TR-188, TR-191…198 ve TR-204 yeşil.
- **Mevcut kullanıcıya etkisi:**
  - Daha önce küçültülmüş yerel görseller geri gelmez. O kayıp eski sürümde oluştu; göç yok.
  - Bundan sonra büyük görseller yerelde tam kalite kalır.
  - **Sınır:** Çıkış yapınca yerel görünüm (tasarım gereği) temizleniyor. Aynı hesapla dönüşte buluttan **küçük kopya** gelir. Tam kalite yalnızca o cihazda, çıkış yapılmadığı sürece durur.
  - Eski sürüme dönülürse `tradelog_fit_` okunmaz. Büyük görselli işlemler bir kez daha, eskisi gibi yerinde küçültülerek gönderilir. Veri kaybı olmaz, yalnızca eski davranış geri gelir.

## TR-066 — Kalandan büyük kısmi çıkış (CEO kararı)

- **Önceki davranış:** Kalan 500 iken 800 kabul ediliyor ve işlem kapanıyordu.
- **Düzeltme (`positions.js`):**
  - `confirmPartialClose`, kalandan büyük miktarda **kayıt yapmıyor**.
  - `#pc-size` alanının hemen altında satır içi uyarı çıkıyor: "Kalan pozisyon $500; en fazla $500 çıkış girebilirsin." Onay sorusu yok.
  - Uyarı yazarken (`oninput`) güncelleniyor, miktar düzeltilince kalkıyor, modal açılınca temizleniyor.
  - Fazla miktarda ön hesaptaki "Pozisyon tamamen kapanır" satırı gösterilmiyor (çelişmesin diye).
  - Kalana eşit ya da küçük miktar eskisi gibi; eşit miktar işlemi tamamen kapatıyor.
  - Uyarı öğesi JS ile ekleniyor, `index.html` değişmedi.
- **Birim farkı (CEO'ya sorulacak):** CEO metni "lot" diyor. Uygulamada `posSize` **dolar** cinsinden ve arayüz `$` gösteriyor (etiket "Kapatılan ($)"). Uyarıda uygulamanın mevcut biçimi kullanıldı: `$` + `toLocaleString` (tr-TR: "$1.000").
- **Test:**
  - (a) 800 > 500: kayıt yok, bellek ve IndexedDB aynı, uyarı metni doğru, uyarı `#pc-size`'ın hemen ardındaki öğe, diyalog yok.
  - (a2) "$1.000" biçimi.
  - (b) eşit: tamamen kapanır.
  - (c) küçük: kısmi çıkış.
  - (d) düzeltince uyarı kalkıyor, kayıt yapılıyor, yeniden açınca uyarı yok.
  - Önce: a, a2, d ✘; b, c ✓ (bugünkü davranışın korunduğunu doğrulayan testler).
  - Sonra: hepsi ✓.
- TEST-LISTESI'nde TR-066 güncellendi.
- **Etki:** Saklanan veri biçimi aynı. Yalnızca geçersiz giriş artık engelleniyor.

## G-20 / TR-157 — Girişsiz JSON yedek (CEO kararı)

- **Önceki durum:** Yedek indirme ve geri yükleme yalnızca bulut menüsündeydi. Menü de yalnızca girişliyken açılıyordu.
- **Düzeltme:**
  - Başlıktaki veri düğmelerinin (SIFIRLA / EXCEL) yanına **⇅ YEDEK** eklendi. Yalnızca oturum kapalıyken görünüyor: `setSyncStatus` gizliyor. Firebase yüklenemezse görünür kalıyor.
  - Düğme mevcut `#sync-menu`'yü yalnızca "JSON yedek indir" ve "Yedekten geri yükle" ile açıyor (`.local-only` / `.cloud-only`).
  - İndirme ve geri yükleme mevcut `downloadJsonBackup` / `restoreJsonBackup` fonksiyonları. Dosya adı, biçim ve birleştirme kuralı aynı.
  - Girişli kullanıcının menüsü ve akışı değişmedi.
  - 360 px genişlikte dört başlık düğmesi taşmadan sığıyor (ekran ölçümü: `scrollWidth` 360). [Tahmin] 320 px'te sıkışabilir.
- **Test:**
  - (1) Girişsiz: ⇅ YEDEK ile yalnızca JSON düğmeleri görünüyor → indir (görselli F1) → SIFIRLA → geri yükle. İşlemler, IndexedDB dahil, görsellerle birebir dönüyor.
  - (2) Girişsiz yedek ile girişli yedek **bayt bayt aynı** ve alan sırası da aynı. Girişte ⇅ YEDEK gizleniyor, bulut menüsü eskisi gibi tam.
  - Önce: ✘ ×2 (düğme yok).
  - Sonra: ✓.
- TEST-LISTESI'nde TR-157 güncellendi.
- **Etki:** CEO girişli kullanıyorsa hiçbir şey değişmez. Çıkış yaptığında başlıkta ⇅ YEDEK görünür.

## Yalnızca rapor: kısmi çıkışlı işlemde giriş fiyatı düzenlenmesi (kapsam dışı)

- **Durum:** Kısmi çıkışı olan bir işlem düzenlenip giriş fiyatı değiştirilince `partialExits[].pnl` değerleri eski girişle hesaplanmış halde kalıyor. `recalcEntry` toplamı `realized` (eski kısmi P&L'ler) + kalan üzerinden yapıyor. Sonuç olarak toplam P&L, yeni giriş fiyatıyla tutarsız oluyor.
- **Neden düzeltilmedi:** Kısmi P&L'ler gerçekleşmiş işlemlerdir. Yeniden hesaplanıp hesaplanmayacakları ürün kararı ister, ayrıca saklı veriyi değiştirir.
- **Öneri:** Düzenleme formunda kısmi çıkışı olan işlemde giriş alanını kilitlemek ya da bir uyarı göstermek. Ürün kararı bekliyor.

## Kural 1 — CEO'nun kişisel kullanımı

Bu dal `main`'e, canlı siteye ve TWA'ya dokunmuyor. Push yok, gerçek Firestore'a bağlanılmadı (yalnızca taklit). Değişiklikler mağaza uygulamasıyla ya da onaylı birleştirmeyle CEO'ya ulaştığında beklenen etki:

- **Mevcut veri:** Aynen okunur. Alan ve anahtar değişmedi, göç yok.
- **Bulut belgeleri:** Biçim aynı. Eski sürüm (canlı site) yeni sürümün yazdığı belgeleri okur. Tersi de geçerli.
- **Senkron haritası:** Aynı. Yeni sürüme geçişte gereksiz yeniden gönderme olmaz. Fit haritası boşla başlar; ilk değişiklikte büyük görselli işlemler zaten bulutta küçük haliyle durduğu için hash'ler eşleşir.
- **Görünür değişiklikler:**
  - Doğru kalan ön hesabı
  - Kalandan büyük kısmi çıkış engeli
  - Çevrimdışı göstergesi
  - Girişsizken ⇅ YEDEK düğmesi
  - Notlardaki HTML'in düz metin görünmesi
