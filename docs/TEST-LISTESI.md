# TradeLog — Regresyon Test Listesi

Son güncelleme: 2026-12-23 (A2-12: kapsam haritası §7, mobil projeler, üretim yoklaması, G-37 kaydı, G-38…G-41; Aşama 2 kapanış: G-38…G-41 kapandı) · Hazırlayan: TK (Test ve Kalite) · BACKLOG: A1-04

**Taban sürüm:** `index.html` (3843 satır, ~188 KB), `sw.js` (27 satır, önbellek adı `tradelog-v2`), `manifest.json`. Bütün satır numaraları bu sürüme göredir. Vite'a geçişte (Aşama 2) satırlar kayacak, fonksiyon adları kalacak; referans verirken önce fonksiyon adına bakın.

**Amaç:** Aşama 2 (Vite) ve Aşama 3 (Capacitor) sonrasında "hiçbir şey bozulmadı" demeyi kanıta dayandırmak. Bu listedeki vakalar Playwright testlerine dönüşecek (A2-02). Vakalar aynı test takımıyla önce **mevcut sürüme** karşı koşturulacak; bu koşu "altın taban" olacak.

---

## 1. Kapsam

### 1.1 Kapsam içi
- **Ekranlar (4 sekme):** `+ Ekle`, `Journal`, `Analiz`, `📊 Review` (`switchPage` 1805).
- **Modallar:** İşlem detayı + tam kapatma formu (`#modal-overlay`, 867), kayıt öncesi kontrol listesi (`#checklist-modal`, 1010), kademe ekleme (`#add-position-modal`, 1044), kısmi çıkış (`#partial-close-modal`, 1070), kırpma (`#crop-modal`, 1100), bulut menüsü (`#sync-menu`, 1115), taslak bandı (`loadDraft` 1695).
- **Yerel depolama:** IndexedDB `tradelog_db`, localStorage anahtarları (Bölüm 4).
- **Bulut:** Firebase Auth (Google) + Firestore `users/{uid}/trades/{id}` (1125-1438).
- **Dışa aktarma ve yedek:** Excel (SheetJS), JSON indirme ve geri yükleme.
- **Görsel:** dosya, Cropper ile kırpma, ekrandan alma (`getDisplayMedia`), pano, sürükle-bırak.
- **PWA:** service worker, çevrimdışı açılış, manifest, kurulum; Android TWA APK (`.github/workflows/build-apk.yml`).

### 1.2 Kapsam dışı
- Firebase konsol ayarları ve Firestore güvenlik kuralları. Kurallar repoda yok, KV denetiminin konusu. Yine de TR-205'te kural testi önerildi.
- Mağaza listeleme ve uyum (MU).

### 1.3 Test ortamları

| Kod | Ortam | Nasıl | Not |
|---|---|---|---|
| W1 | Masaüstü Chrome/Edge (web, GitHub Pages `https://<kullanıcı>.github.io/tradejournal/`) | Playwright `chromium`, `pointer: fine` | Ekrandan Al ve Yapıştır araç çubuğu yalnızca burada çıkar (`enhanceImageDrops` 2140) |
| W2 | Masaüstü Firefox / Safari | Playwright `firefox`, `webkit` | `getDisplayMedia` ve `clipboard.read` desteği farklı |
| W3 | Mobil web emülasyonu | Playwright `Pixel 7` ve `iPhone 14` profilleri (`hasTouch`, `isMobile`) | Düzen max-width 430px |
| A1 | Android Chrome (gerçek cihaz), kurulu PWA | Elle | Donanım geri tuşu, kurulum |
| A2 | Android TWA APK (bugün) → Capacitor APK (Aşama 3) | Elle; Playwright `_android` WebView bağlantısı deneysel | Origin değişimi riski (TR-245) |
| I1 | iOS Safari + "Ana Ekrana Ekle" PWA | Elle; Playwright `webkit` kısmi | Tarih ayrıştırma, ITP, popup |
| I2 | iOS Capacitor (Aşama 3+) | Elle | |
| OFF | Çevrimdışı (her ortamda) | Playwright `context.setOffline(true)`; cihazda uçak modu | CDN bağımlılıkları önbellekte değil (G-22) |

**Saat dilimi ve yerel ayar:** Testler `timezoneId: 'Europe/Istanbul'`, `locale: 'tr-TR'` ile koşar. Kod eskiden tarihleri UTC'ye göre üretiyordu (G-09, Kart A3-16'da kapandı); bu hata ancak UTC+3'te görünürdü, `regression/tarih-yerel.spec` saati 00:30'a sabitleyerek denetler.

### 1.4 Sütunlar
- **Öncelik:** P0 = veri kaybı/bozulması ya da ana akışın kırılması; sürüm engelleyici. P1 = önemli işlev, geçici çözümü var. P2 = görsel/küçük.
- **Otomasyon:** `PW` = Playwright'a uygun · `PW-mock` = Playwright + Firebase taklidi · `elle` = masaüstünde elle · `mobil-elle` = gerçek cihazda elle.
- **Bilinen hata:** Beklenen sonucu "doğru davranış" olarak yazdım. Bugün yanlış çalışan vakalar **[G-xx]** ile işaretli (Bölüm 5). Bu vakalar Playwright'ta `test.fail()` olarak işaretlenmeli; hata düzeltilince test kendiliğinden yeşile döner. Böylece taban koşusu kırmızı görünmez.

### 1.5 Test verileri (fixture)
- **F0 — boş:** Temiz tarayıcı profili.
- **F1 — temel set (5 işlem):** (a) BTC long açık; giriş 100, SL 95, TP 110, poz 1000. (b) ETH long kapalı win, pnl +50. (c) SOL short kapalı loss, pnl −20. (d) XRP long kapalı be, pnl 0. (e) Altın long, kademeli ve kısmi çıkışlı, açık.
- **F2 — eski şema (legacy):** `strategy` (string) var, `strategies` yok; `exitTime` var, `exitDate` yok; `emotion` sayısal (1–5); `review`, `mistakes`, `entries`, `partialExits` yok. localStorage `tradelog_v3` içine yazılır, IndexedDB boş bırakılır.
- **F3 — üretim kopyası:** Gerçek kullanıcının JSON yedeğinden anonimleştirilmiş kopya. Büyük görsel (>950 KB) içeren en az bir işlem barındırmalı.
- **F4 — bulut seti:** Taklit Firestore'da hazır bekleyen 3 doküman (`{data, u}`).

---

## 2. Test vakaları

### 2.1 Açılış, gezinme, genel

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-001 | Açılış | Boş veriyle ilk açılış | F0 ile aç | `+ Ekle` aktif. `f-date` bugün. Başlıkta `0`, `—`, `$0`. Journal'da "İşlem yok" boş durumu | P0 | PW | `init` 1773, `updateStats` 3149, `renderTradeList` 2800 |
| TR-002 | Gezinme | Dört sekme arasında geçiş | Sırayla her sekmeye tıkla | Yalnızca ilgili `.page` görünür, sekme `active` olur. Analiz'de `updateAnalytics`, Review'da `renderReview` çalışır | P0 | PW | `switchPage` 1805 |
| TR-003 | Açılış | Konsolda hata yok | F1 ile aç, tüm sekmeleri gez | `pageerror` yok. `console.error` yok (Firebase uyarıları hariç) | P0 | PW | — |
| TR-004 | Başlık | İstatistik bandı | F1: 2 kapalı (win +50, loss −20) ve 1 açık | `stat-total` = "3 (1⏳)". `stat-wr` = "50%" (`pos`). `stat-pnl` = "+$30". Açık işlem P&L'e katılmaz | P0 | PW | `updateStats` 3149 |
| TR-005 | Form | Piyasa ön ayarları | Piyasa: Kripto → Forex → Emtia | Kripto: BTC, ETH, SOL, LTC, XRP, AVAX ve "Diğer...". Forex/Hisse/Endeks: açılır liste gizli, metin kutusu görünür. Emtia: Altın, Gümüş, UKOIL | P1 | PW | `onMarketChange` 1534, `SYMBOL_PRESETS` 1529 |
| TR-006 | Form | Sembol ön ayarı ve "Diğer..." | BTC seç → "Diğer..." seç | BTC seçilince `f-symbol` = "BTC". "Diğer..." seçilince özel kutu açılır, boşalır, odak alır | P1 | PW | `onSymbolPresetChange` 1554 |
| TR-007 | Genel (Vite) | Satır içi olay bağlayıcıları | Sayfadaki her `onclick`/`onchange`/`oninput` özniteliğinin çağırdığı fonksiyon adını topla | Her ad `window` üzerinde fonksiyon olarak tanımlı. Vite modüllere bölünce en kolay kırılacak nokta burası (BACKLOG A2-04 "window köprüsü") | P0 | PW | 126 satır içi `onclick` |
| TR-008 | Genel | Toast davranışı | Hata ve başarı mesajı tetikle | Başarı mesajı camgöbeği, `err` kırmızı. 2,5 sn sonra kaybolur | P2 | PW | `showToast` 3326 |

### 2.2 İşlem ekleme

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-010 | Ekleme | Sembol boşken kayıt | Sembolsüz KAYDET | "⚠️ Sembol girin!" görünür. Kayıt oluşmaz, kontrol listesi açılmaz | P0 | PW | `saveTrade` 2265 |
| TR-011 | Ekleme | Açık işlem (kontrol listesi ile) | BTC long; 100/95/110, poz 1000 → KAYDET → 3 maddeyi işaretle → DEVAM ET | "⏳ Açık pozisyon kaydedildi!" görünür. Kart turuncu, "AÇIK". IndexedDB'de 1 kayıt: `isOpen:true`, `outcome:'open'`, `pnl:null`, `rr:"2.00"`, `id` sayısal | P0 | PW | `doSaveTrade` 2279 |
| TR-012 | Kontrol listesi | Eksik onayla devam | 1 madde işaretli → DEVAM ET → confirm'de İptal, sonra Tamam | İptal: kayıt yok, modal açık kalır. Tamam: kayıt oluşur | P0 | PW | `confirmChecklist` 3408 |
| TR-013 | Kontrol listesi | Eksik madde uyarısı | Yalnızca "Plan var mı?" işaretli | "⚠️ Eksik: SL belirli mi? • Setup A+/A mı?…" görünür. Üçü de işaretlenince uyarı kaybolur | P2 | PW | `toggleCheck` 3393 |
| TR-014 | Kontrol listesi | İptal | İPTAL ya da arka plana tıkla | Modal kapanır, kayıt oluşmaz. Her açılışta işaretler sıfırlanır | P1 | PW | `closeChecklist` 3388, `showChecklist` 3381 |
| TR-015 | Ekleme | Doğrudan kapalı işlem | KAPALI → çıkış 105 → KAYDET | Çıkış alanları ve satır içi değerlendirme görünür, `f-exit-date` bugün. Kontrol listesi açılmaz. `outcome:'win'`, `pnl:50` olur, "✓ Kaydedildi!" görünür | P0 | PW | `setTradeStatus` 1886, `doSaveTrade` 2301 |
| TR-016 | Ekleme | Kapalı, çıkış fiyatı yok | KAPALI, çıkış boş → KAYDET | "⚠️ Çıkış fiyatı girin!" görünür, kayıt oluşmaz | P0 | PW | `doSaveTrade` 2304 |
| TR-017 | Strateji | Çoklu seçim + Diğer + Fibonacci | Breakout + Fibonacci (0.618) + Diğer ("Reversal") | `strategies` = `["Breakout","Fibonacci (0.618)","Diğer (Reversal)"]`. Diğer ve Fib alanları yalnızca işaretliyken görünür | P1 | PW | `getSelectedStrategies` 1849, `checkOtherStrategy` 1815 |
| TR-018 | Strateji | Fib düğmesi ve elle giriş | 0.618'e bas → kutuya 0.705 yaz → Fib işaretini kaldır | Basılan düğme `active` olur. Elle yazınca düğmeler temizlenir. İşaret kalkınca seviye kaydedilmez | P2 | PW | `selectFibLevel` 1824, `clearFibButtons` 1830, `getFibLevel` 1834 |
| TR-019 | Psikoloji | Duygu, kalite, plan | Duygu "Sakin", kalite "A", "PLAN DAHİLİ" | `emotion:'Sakin'`, `setupQuality:'A'`, `planFollowed:'yes'` kaydedilir; detayda görünür | P1 | PW | `setSetupQuality` 1959, `setPlan` 2205 |
| TR-020 | Satır içi değerlendirme | Kapalı kayıtta değerlendirme | KAPALI; again=yes, exit=early, plan=partial; FOMO + Erken Çıkış; not; kapanış görseli | `review` = `{again:'yes',exit:'early',plan:'partial'}`; `mistakes`, `closeNote`, `closeScreenshot` dolu. "Hatasız" seçilince diğer hatalar temizlenir, başka bir hata seçilince "Hatasız" kalkar | P1 | PW | `setInlineReview` 1578, `toggleInlineMistake` 1588, `doSaveTrade` 2348 |
| TR-021 | Ekleme | Kayıttan sonra form sıfırlanır | TR-011'den sonra formu incele | Tüm alanlar boş. Long ve AÇIK seçili, piyasa Kripto, kalite boş. Görsel ve satır içi değerlendirme temiz. `tradelog_draft` silinmiş | P1 | PW | `resetForm` 2409 |
| TR-022 | Ekleme | Sembol büyük harfe çevrilir | Diğer… → "pepe" | `symbol:'PEPE'` | P2 | PW | `doSaveTrade` 2280 |
| TR-023 | Ekleme | Günün sırası | Sıra = 2 | `tradeNumber:2`. Kartta ve detayda "#2" | P2 | PW | 2314, 2833 |
| TR-024 | Ekleme | Sıralama ve kimlik | Art arda 2 işlem ekle | Yeni işlem listenin başına girer (`unshift`). `id` = `Date.now()` (sayısal, benzersiz) | P1 | PW | 2382, 2397 |

### 2.3 Kâr/zarar, R:R ve risk hesapları

> Not: Uygulamada gerçekleşen **R-katı (R-multiple)** hesabı yok. "R" olarak üç şey var: planlanan R:R (`recalc`, `doSaveTrade`), analizdeki "Ort. R:R" (= ortalama kazanç / ortalama kayıp) ve canlı risk uyarısı.

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-030 | Hesap | Canlı hesap kutusu (long) | Giriş 100, SL 95, TP 110, poz 1000 | SL Uzaklığı %5.00 · Risk ($) −$50.00 · TP Uzaklığı %10.00 · Hedef Kâr +$100.00 · R:R 1 : 2.00 (`pos`) | P0 | PW | `recalc` 2212 |
| TR-031 | Hesap | R:R uç durumları | TP 102 (R:R 0.40); sonra SL = giriş | R:R < 1 ise `neg` sınıfı. Risk 0 ise R:R satırı hiç çıkmaz | P1 | PW | `recalc` 2244 |
| TR-032 | Hesap | Giriş boş | Giriş alanını temizle | "Giriş · SL · Pozisyon gir → otomatik hesap" görünür | P2 | PW | `recalc` 2220 |
| TR-033 | Uyarı | Canlı risk uyarıları | (a) 100/95/105; (b) poz 5000, SL %5 | (a) "⚠️ R:R 1.00 — 1:1.5 altında". (b) "🚨 Risk: $250" (eşik $200) | P1 | PW | `checkLiveRiskWarnings` 3468 |
| TR-034 | P&L | Kapalı formda long kârı | Long 100, poz 1000, KAPALI, çıkış 105 | Fiyat Hareketi +5.00% · ✓ WIN · +$50.00 | P0 | PW | `recalcEntry` 1900 |
| TR-035 | P&L | Short kâr ve zarar | Short 100, poz 1000; çıkış 105, sonra 95 | 105 → ✗ LOSS −$50.00. 95 → ✓ WIN +$50.00 | P0 | PW | `recalcEntry` 1914 |
| TR-036 | P&L | Başabaş | Çıkış = giriş | "= BE", `pnl:0`, `outcome:'be'` (eşik: \|usd\| ≤ 0.01) | P1 | PW | 1918 |
| TR-037 | P&L | Çıkış girildikten sonra yön değişimi **[G-05]** | Long 100/1000, KAPALI, çıkış 105 → SHORT'a bas → KAYDET | Sonuç kutusu LOSS −$50.00'a dönmeli, kayıt `loss`/−50 olmalı. Bugün eski WIN/+50 kalıyor | P0 | PW (`test.fail`) | `setDir` 1947 |
| TR-038 | Veri | R:R saklama biçimi | TR-011 kaydı | `rr` **string** "2.00" olarak saklanır. Kartta "R:R 1:2.00". Vite sonrası sayıya çevrilmemeli; çevrilirse eski veriyle uyum bozulur | P1 | PW | 2292, 2819 |
| TR-039 | Başlık | Net P&L kapsamı | F1(e): açık işlemde realize kısmi P&L var | Başlık Net P&L'i yalnızca kapalı işlemlerden hesaplanır; açık işlemin kısmi realize P&L'i dahil değildir (bugünkü davranış) | P1 | PW | `updateStats` 3153 |
| TR-040 | Başlık | Kazanma oranının paydası | 1 win, 1 loss, 1 be | WR = %33 (be paydada sayılır) | P1 | PW | `updateStats` 3154 |

### 2.4 Disiplin uyarıları

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-045 | Disiplin | Overtrading | Bugünün tarihiyle 3 işlem (saat sabit) | "🚨 Bugün 3 trade açtın. Overtrading riski." | P1 | PW (`page.clock`) | `updateDisciplineWarnings` 3419 |
| TR-046 | Disiplin | Günlük 2 kayıp | Bugün 2 loss | "⛔ Bugün 2 kayıp aldın…" | P1 | PW | 3448 |
| TR-047 | Disiplin | Seri ve intikam uyarısı **[G-08]** | Son eklenen 3 işlem win; son eklenen loss < 2 saat | ⚡ ve 🛑 en **yeni** işlemlere göre çıkmalı. Bugün dizinin sonuna, yani en eski işlemlere bakıyor | P2 | PW (`test.fail`) | 3431, 3437 |
| TR-048 | Disiplin | Uyarı yok | F0 | `#discipline-warnings` gizli | P2 | PW | 3453 |
| TR-049 | Tarih | Gece yarısından sonra bugünün tarihi **[G-09]** | Saati 01:30 (İstanbul) yap, uygulamayı aç | `f-date` yerel bugünü göstermeli (`cf-date`, `ap-date`, `pc-date`, `f-exit-date` ve "bugün" uyarıları da). Kart A3-16'da düzeltildi | P1 | PW (`regression/tarih-yerel.spec`, 00:30) | `src/lib/date.js` `todayLocal` |

### 2.5 Kademe (pozisyona ekleme)

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-050 | Kademe | Modalın açılması | Açık kartta ➕ KADEME | Özet: "Ort. Giriş: 100 · Toplam Poz: $1,000 · Kademeler: 1×". `ap-date` bugün, alanlar boş | P0 | PW | `openAddPositionModal` 2456 |
| TR-051 | Kademe | Ön hesap | Fiyat 90, miktar 1000 | Yeni Ort. Giriş 95.0000 · Toplam $2,000 · 2× | P0 | PW | `recalcAddPosition` 2476 |
| TR-052 | Kademe | Onay | KADEME EKLE ✓ | `entries` = `[{price:100,size:1000,date},{price:90,size:1000,date}]`, `entry:95`, `posSize:2000`. Kartta "Ort. Giriş: 95 · 2× kademe". Detayda "Kademe 1/2". "✓ Kademe eklendi!" görünür | P0 | PW | `confirmAddPosition` 2503 |
| TR-053 | Kademe | Eksik alan | Yalnızca fiyat gir | "⚠️ Fiyat ve miktar girin!" görünür, değişiklik olmaz | P1 | PW | 2509 |
| TR-054 | Kademe | Arka plana tıklayıp kapatma | Overlay'e tıkla | Modal kapanır, `activeAddPositionId` null olur, kayıt değişmez | P2 | PW | `closeAddPositionModal` 2528 |
| TR-055 | Kademe | Kademeden sonra tam kapatma | TR-052'den sonra TAM KAPAT, çıkış 100 | P&L = 2000 × 5/95 = **+$105.26**, WIN | P0 | PW | `recalcClose` 2699 |
| TR-056 | Kademe | Kısmi çıkıştan sonra kademe **[G-03]** (acil düzeltmeyle giderildi, db4d7cc) | 1000 poz → +1000 kademe (2 kademe, $2,000) → 500 kısmi çıkış (kalan $1,500) → +500 kademe | Toplam açık poz $2,000 olmalı. Düzeltme öncesi `posSize` = kademelerin toplamı ($2,500) oluyordu. Not: eski adımlar (1000 → 500 kısmi → +500 kademe) hatayı göstermiyordu; ilk kademede `entries` kalan pozisyondan kurulduğu için sonuç tesadüfen doğru çıkıyordu. Hata yalnızca kısmi çıkıştan **önce** kademe varsa görünür | P1 | PW | 2515-2518 |

### 2.6 Kısmi çıkış

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-060 | Kısmi | Modalın açılması | Açık kartta 📤 KISMİ ÇIKIŞ | "Ort. Giriş: 100 · Kalan Poz: $1,000". `pc-date` bugün | P0 | PW | `openPartialCloseModal` 2538 |
| TR-061 | Kısmi | İlk kısmi çıkış (long) | 110 / 500, not "TP1" → KAYDET | Ön hesap +$50.00, kalan $500. Toast "✓ Kısmi çıkış · Kalan: $500 · Realize: +$50.00". `partialExits[0]` = `{price:110,size:500,date,pnl:50,note:'TP1'}`, `originalPosSize:1000`, `posSize:500`, `pnl:50`, `isOpen:true` | P0 | PW | `confirmPartialClose` 2591 |
| TR-062 | Kısmi | Kart ve detayda gösterim | TR-061'den sonra | Kartta "📤 1 kısmi çıkış · Realize: +$50.00". Detayda "Kısmi 1 … · TP1" ve "Toplam Realize +$50.00" | P1 | PW | 2826, 2951 |
| TR-063 | Kısmi | Kısmi çıkışlarla tamamen kapanma | İkinci çıkış 120 / 500 | "✓ Pozisyon tamamen kapandı!" görünür. `isOpen:false`, `posSize:0`, `pnl:150`, `outcome:'win'`, `exitPrice:120` | P0 | PW | 2615-2622 |
| TR-064 | Kısmi | Short tarafta kısmi zarar | Short 100; 105 / 500 | Kısmi P&L **−$25.00** | P1 | PW | 2601 |
| TR-065 | Kısmi | İkinci kısmi çıkışın ön hesabı **[G-02]** | TR-061'den sonra 110 / 200 gir | "Kalan Pozisyon $300" görünmeli, uyarı çıkmamalı. Bugün kapanan miktar iki kez düşülüyor: $0 ve "⚠️ Pozisyon tamamen kapanır" | P1 | PW (`test.fail`) | `recalcPartialClose` 2581 |
| TR-066 | Kısmi | Kalandan büyük miktar | Kalan 500 iken 800 gir → KAYDET; sonra 300'e düzelt | **CEO kararı (2026-12-23, Kart 6):** kayıt yapılmaz, işlem verisi değişmez; `#pc-size` alanının hemen altında satır içi uyarı: "Kalan pozisyon $500; en fazla $500 çıkış girebilirsin." Soru/onay sorulmaz. Miktar kalana eşit ya da küçük olunca uyarı kalkar; eşit miktar işlemi eskisi gibi tamamen kapatır. Birim: uygulamanın `$` gösterimi (CEO metninde "lot"; koordinatör soruyor) | P2 | PW (`veri-hatalari.spec` TR-066 a–d) | `confirmPartialClose`, `recalcPartialClose` |
| TR-067 | Kısmi | Eksik alan | Yalnızca fiyat gir | "⚠️ Fiyat ve miktar girin!" | P1 | PW | 2599 |
| TR-068 | Kısmi | Kısmi çıkışlı işlemin giriş fiyatını düzenleme **(A2-30, Kart 11)** | ✏️ → giriş fiyatını değiştir → KAYDET (a kapalı long, b kapalı short poz 0, c açık long, d açık short; e/f giriş aynı; g kısmi çıkış yok; h saf fonksiyonlar) | **CEO kararı:** `partialExits[].pnl` yeni girişle kısmi çıkış formülüyle (`src/lib/pnl.js` `partialExitPnl`, `confirmPartialClose` ile aynı) yeniden hesaplanır; yalnızca `pnl` değişir, yeni alan yok. Kapalı işlemde `pnl`/`outcome` yeni kısmi değerlerle (`computeClosePnl`). Toast "✓ Güncellendi! Kısmi çıkışların kâr/zararı yeniden hesaplandı". Giriş aynıysa hiçbir şey yeniden hesaplanmaz, toast yalnızca "✓ Güncellendi!". Kısmi çıkış yoksa davranış eskisi gibi | P1 | PW (`kismi-giris-duzenle.spec` TR-068a–h) | `doSaveTrade`, `recalcPartialExits` |
| TR-069 | Kısmi | Giriş düzenlemesi sonrası P&L aracı | TR-068 düzenlemelerinden sonra veri menüsü → 🧮 P&L'i yeniden hesapla | Düzenlenen kayıtlar aday değil: "Düzeltilecek kayıt bulunamadı"; saf taramada `fixes` ve `manual` boş | P1 | PW | `scanPnlRepairs` |

### 2.7 Tam kapatma

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-070 | Kapatma | Formun açılması | 🔒 TAM KAPAT | Detay modalı ve "🔒 Pozisyonu Kapat" formu açılır. `cf-date` bugün. Değerlendirme, hata, not ve görsel temiz | P0 | PW | `openCloseModal` 2643, `showDetail` 2866 |
| TR-071 | Kapatma | Ön hesap | Long 100/95, poz 1000; çıkış 97 | Fiyat Hareketi −3.00% · Yön Bazlı −3.00% (Long) · ✗ LOSS · −$30.00 · SL'e Mesafe "40% kaldı" | P0 | PW | `recalcClose` 2684 |
| TR-072 | Kapatma | Kaydet ve kapat | Çıkış 105; again=yes, exit=right, plan=yes; "Hatasız"; not; görsel → KAYDET & KAPAT | `isOpen:false`, `outcome:'win'`, `pnl:50`, `exitPrice:105`, `exitDate`, `closeNote`, `mistakes:['Hatasız']`, `closeScreenshot`, `review` kaydedilir. Modal kapanır, "✓ Pozisyon kapatıldı!" görünür | P0 | PW | `closeTrade` 2742 |
| TR-073 | Kapatma | Fiyat boş | Fiyatsız kaydet | "⚠️ Kapanış fiyatı girin!" görünür, değişiklik olmaz | P0 | PW | 2748 |
| TR-074 | Kapatma | Hata listesinde dışlama **[G-12]** | Modalda "Hatasız" → "FOMO" | Modaldaki "Hatasız" seçimi kalkmalı. Bugün seçici sayfadaki ilk "Hatasız"ı (satır içi listedekini) buluyor; modaldaki seçili görünmeye devam ediyor | P1 | PW (`test.fail`) | `toggleMistake` 1965-1976 |
| TR-075 | Kapatma | Karta tıklayınca açık işlem detayı | Açık kartın gövdesine tıkla | Detay ve kapanış formu birlikte görünür (`t.isOpen`) | P1 | PW | `showDetail` 3005 |
| TR-076 | Kapatma | Kısmi çıkıştan sonra tam kapatma **[G-01]** | 1000 poz; 110/500 kısmi (+50) → TAM KAPAT, çıkış 110 | Toplam `pnl` = 50 + 50 = **+100** olmalı. Bugün +50 (yalnızca kalan kısım); realize kısmi P&L siliniyor | P0 | PW (`test.fail`) | `closeTrade` 2757-2760 |
| TR-077 | Kapatma | Pozisyon büyüklüğü olmayan işlem | `posSize:null` açık işlemi kapat | `pnl:0`, `outcome:'be'` | P2 | PW | 2699 |

### 2.8 Journal: liste, filtre, kompakt mod, detay, düzenleme, silme

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-080 | Filtre | 7 filtre | F1; Tümü/Açık/Kapalı/Win/Loss/Long/Short | Kart sayıları sırasıyla 5/2/3/1/1/4/1 (F1'e göre). Yalnızca tıklanan çip `active` | P0 | PW | `setFilter` 2780, `renderTradeList` 2787 |
| TR-081 | Filtre | Sonuçsuz filtre | F0 + "Win" | Boş durum görünür | P2 | PW | 2800 |
| TR-082 | Filtre | Çipler birbirini etkiliyor **[G-27]** | Kompakt açık → "Açık" filtresi | Kompakt çipi `active` kalmalı. Bugün tüm `.filter-chip`'lerden (Review dönem çipleri dahil) `active` siliniyor | P2 | PW (`test.fail`) | 2782 |
| TR-083 | Kompakt | Aç/kapat | 📐 Kompakt | `body.compact` eklenir, notlar gizlenir. `tradelog_compact` = "1"; tekrar basınca "0" | P1 | PW | `toggleCompact` 3609 |
| TR-084 | Kompakt | Tercih korunur | Kompakt açıkken sayfayı yenile | Kompakt açık ve çip `active` | P1 | PW | `loadCompactPref` 3616 |
| TR-085 | Detay | Detay içeriği | Kapalı ve görselli işleme tıkla | Başlık "SYM · Piyasa — tarih". Çipler (yön, sonuç, #, TF), Poz/R:R, Risk/Hedef, P&L, Giriş/SL/TP, Çıkış, Setup/Plan/Duygu, Strateji, Not, Değerlendirme, Hatalar ve "── Görseller" (Giriş/Kapanış) görünür | P1 | PW | `showDetail` 2866-3003 |
| TR-086 | Düzenleme | Açık işlemi düzenle | ✏️ → SL'yi 96 yap → KAYDET (kontrol listesi) | `+ Ekle` sekmesine geçer, form dolu gelir, "✏️ Düzenleme modunda" görünür. Kayıttan sonra "✓ Güncellendi!" çıkar, `id` aynı kalır, kayıt sayısı artmaz. `entries` ve `partialExits` korunur | P0 | PW | `editTrade` 3046, `doSaveTrade` 2357-2378 |
| TR-087 | Düzenleme | Kapalı işlemi düzenle | Kapalı işlemde ✏️ → yalnızca notu değiştir | KAPALI seçili gelir. Çıkış fiyatı, tarih, satır içi değerlendirme, hatalar ve kapanış görseli geri yüklenir. Kayıttan sonra `review`, `mistakes`, `closeScreenshot` korunur | P1 | PW | 3100-3131, 2362-2375 |
| TR-088 | Düzenleme | Kısmi çıkışlarla kapanmış işlemi düzenle **[G-04]** | TR-063 işleminde ✏️ → KAYDET | `pnl` 150, `outcome` win kalmalı. Bugün `posSize:0` olduğu için `pnl:0`, `outcome:'be'` oluyor | P1 | PW (`test.fail`) | 3061, 1906, 2309 |
| TR-089 | Silme | Tek işlemi sil | 🗑 → confirm İptal, sonra Tamam | İptal: değişiklik yok. Tamam: "Silindi" görünür, IndexedDB'den de silinir | P0 | PW | `deleteTrade` 3139 |
| TR-090 | Liste | Uzun not | 120 karakterlik not | Kartta ilk 90 karakter ve "..." görünür | P2 | PW | 2855 |
| TR-091 | Uyum | Eski `strategy` alanı | F2 | Kart ve detayda strateji rozeti görünür; `editTrade` stratejiyi işaretler | P1 | PW | 2838, 2884, 3080 |
| TR-092 | Düzenleme | Kaydedilmeden bırakılan düzenleme **[G-29]** | ✏️ → başka sekmeye geç → geri dön → formu elle temizle → yeni işlem gir → KAYDET | Yeni bir kayıt oluşmalı. Bugün `editingTradeId` kaldığı için düzenlenen işlemin üzerine yazılıyor | P1 | PW (`test.fail`) | 2318, 2393, 3055 |

### 2.9 Görsel: ekleme, kırpma (Cropper), ekrandan alma, pano

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-100 | Görsel | Dosya → kırpma → uygula | Giriş görseli alanına 2000×1500 PNG yükle → ✓ UYGULA | Kırpma modalı açılır (Cropper örneği oluşur). Uygulayınca önizleme ve "✕ Görseli Kaldır" görünür. `screenshot` = `data:image/jpeg` ve en uzun kenar ≤ 1280. Kayıtta saklanır | P0 | PW | `handleScreenshot` 1987, `_openCropper` 2011, `confirmCrop` 2027 |
| TR-101 | Kırpma | İptal | Yükle → İPTAL | Modal kapanır, görsel eklenmez, `f-screenshot.value` boşalır | P1 | PW | `cancelCrop` 2167 |
| TR-102 | Kırpma | Yeniden kırpma | Önizleme görseline tıkla | Kırpma modalı mevcut görselle açılır | P2 | PW | 610 |
| TR-103 | Görsel | Kaldırma | ✕ Görseli Kaldır | Önizleme gizlenir; kayıtta `screenshot:null` (yeni işlemde) | P1 | PW | `removeScreenshot` 2195 |
| TR-104 | Görsel | Kapanış modalında görsel | TAM KAPAT formunda görsel → kırp → uygula | `cropTarget:'close'` olur, kapanış önizlemesi dolar, kayıtta `closeScreenshot` saklanır | P1 | PW | `handleCloseScreenshot` 2177, `openCropModalForClose` 2006 |
| TR-105 | Görsel | Satır içi kapanış görseli | KAPALI formunda kapanış görseli yükle | Kırpma modalı **açılmaz**. Canvas ile en uzun kenar 1280'e indirilir, JPEG 0.75 | P1 | PW | `handleInlineCloseScreenshot` 1607 |
| TR-106 | Ekrandan Al | Başarılı yakalama | Masaüstünde "🖥 Ekrandan Al" | `getDisplayMedia` çağrılır, PNG kare yakalanır, kırpma modalı açılır, akış kapatılır (track'ler durur) | P1 | PW (`getDisplayMedia` taklidi) + elle | `captureScreenTo` 2074 |
| TR-107 | Ekrandan Al | İptal ve hata | Taklit `NotAllowedError`, sonra `NotFoundError` atar | İptalde toast yok. Hatada "⚠️ Ekran yakalanamadı: …" | P2 | PW | 2083-2085 |
| TR-108 | Pano | 📋 Yapıştır düğmesi | Panoda görsel varken / yokken | Varsa kırpma modalı açılır. Yoksa "Panoda görsel yok…". İzin yoksa "Panoya erişilemedi…" | P1 | PW (`clipboard-read` izni) | `pasteImageTo` 2103 |
| TR-109 | Pano | Ctrl+V hedef seçimi | (a) Ekle sayfası, (b) kapanış modalı açık, (c) Analiz sayfası; görsel yapıştır | (a) `f-screenshot`, (b) `cf-screenshot`, (c) "Görseli eklemek için önce…" toast'u. Metin yapıştırma etkilenmez | P1 | PW | `pickPasteTarget` 2120, paste dinleyicisi 2130 |
| TR-110 | Görsel | Sürükle-bırak | Görsel dosyayı alana bırak | `feedImageToInput` → kırpma modalı açılır (satır içi kapanışta doğrudan sıkıştırma) | P2 | PW | `enhanceImageDrops` 2149 |
| TR-111 | Görsel | Masaüstü/mobil araç çubuğu | `pointer: fine` ve mobil profil | Masaüstünde `.shot-toolbar` 3 alanda görünür; mobilde hiç yok. `getDisplayMedia` yoksa "Ekrandan Al" düğmesi çıkmaz | P1 | PW (iki proje) | 2141-2163 |
| TR-112 | Görsel | Mobil dosya seçici | Android/iOS'ta görsel alanına dokun | Kamera/galeri seçici açılır. iOS HEIC görsel JPEG'e dönüşür ve kırpılır | P1 | mobil-elle | `accept="image/*"` 619 |
| TR-113 | Kırpma | Çevrimdışıyken kırpma **[G-22]** | Önbellekte Cropper yokken offline görsel yükle | Görsel en azından kırpılmadan eklenebilmeli. Bugün `Cropper` tanımsız: modal boş kalıyor, UYGULA hiçbir şey yapmıyor | P0 | PW (`test.fail`) | 2018 |

### 2.10 Taslak (otomatik kayıt)

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-120 | Taslak | Yazınca kaydedilir | Diğer… → sembol "ABC", giriş 100, not yaz | localStorage `tradelog_draft` JSON'unda `symbol`, `entry`, `note` alanları dolu | P0 | PW | `saveDraft` 1666, `attachDraftListeners` 1762 |
| TR-121 | Taslak | Yenileyince geri yükleme | TR-120 + strateji, SHORT, KAPALI, çıkış → yenile → DEVAM ET | "📝 Kaydedilmemiş taslak var" bandı çıkar. DEVAM ET piyasa, özel sembol, stratejiler, yön, plan, kalite, durum, çıkış fiyatı ve tarihini geri getirir. "✓ Taslak yüklendi" görünür, band kalkar | P0 | PW | `loadDraft` 1695, `applyDraft` 1712 |
| TR-122 | Taslak | Silme | Bantta SİL | `tradelog_draft` silinir, band kalkar | P1 | PW | `discardDraft` 1756 |
| TR-123 | Taslak | Boş taslak | Yalnızca zaman dilimini değiştir → yenile | Band çıkmaz (sembol, giriş ve not boş) | P2 | PW | 1700 |
| TR-124 | Taslak | Kayıttan sonra silinir | Taslak varken işlemi kaydet | `tradelog_draft` yok | P1 | PW | 2401, 2410 |
| TR-125 | Taslak | Düzenleme modunda yazılmaz | ✏️ → alanı değiştir | `tradelog_draft` değişmez | P1 | PW | 1667 |
| TR-126 | Taslak | Ön ayar sembol ve düğmeler **[G-26]** | Kripto → BTC seç, giriş 100 → yenile → DEVAM ET | BTC geri gelmeli. Bugün ön ayar seçimi `f-symbol`'e olay tetiklemeden yazıldığı için taslakta boş kalıyor. Yön/plan/kalite/durum düğmeleri de tek başına kaydı tetiklemiyor | P2 | PW (`test.fail`) | 1554-1566, 1763-1770 |

### 2.11 Analiz ekranı

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-130 | Analiz | Özet kartları | F1 → Analiz | Toplam 5, "2 açık pozisyon". WR %33.3, "1W / 1L", bar genişliği %33.3. Net P&L +$30.00. Ort. R:R 1:2.50 (50/20). En iyi +$50.00 ETH, en kötü −$20.00 SOL | P0 | PW | `updateAnalytics` 3164 |
| TR-131 | Analiz | Equity eğrisi | F1 | SVG yolu kapalı işlemleri tarih sırasıyla kümülatif çizer. "Toplam", "Max DD", "N trade" yazar. Kapalı işlem yoksa "Kapanmış trade yok" | P1 | PW | `renderEquityCurve` 3501 |
| TR-132 | Analiz | Kurulum kalitesi × sonuç | Kalitesi A+, A ve boş işlemler | Kovalar A+, A, B, C, ?; boş kovalar gizli. WR ve toplam P&L doğru | P1 | PW | `renderQualityBreakdown` 3541 |
| TR-133 | Analiz | Duygu × sonuç | Duygusu dolu kapalı işlemler | Sayıya göre azalan sırada duygu, WR ve P&L | P1 | PW | `renderEmotionBreakdown` 3576 |
| TR-134 | Analiz | Strateji başarısı **[G-06]** | `strategies` dizili kapalı işlemler | Strateji başına WR listelenmeli. Bugün yalnızca eski `strategy` alanı okunuyor; yeni kayıtlarda "Strateji verisi yok" | P1 | PW (`test.fail`) | 3205-3217 |
| TR-135 | Analiz | Sembol dağılımı | F1 | Sembol başına işlem sayısı ve P&L, sayıya göre azalan | P1 | PW | 3220-3228 |
| TR-136 | Analiz | Son kapalı işlem silinince **[G-10]** | Kapalı işlemleri sil → Analiz | WR, P&L, en iyi/en kötü sıfırlanmalı. Bugün erken `return` nedeniyle eski değerler kalıyor | P2 | PW (`test.fail`) | 3176 |
| TR-137 | Analiz | Tüm sonuçlar negatif **[G-11]** | Yalnızca loss işlemleri | "En İyi" "−$x" ya da "—" göstermeli. Bugün "+$-5.00" gösteriyor | P2 | PW (`test.fail`) | 3199-3202 |

### 2.12 Review (dönem raporu)

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-140 | Review | Varsayılan 7 gün | Saati sabitle; 3 işlem son 7 günde, 2 işlem 20 gün önce | "Haftalık Rapor / Son 7 Gün", trade sayısı 3. Kapalı/açık, WR, P&L yalnızca bu döneme ait | P0 | PW (`page.clock`) | `renderReview` 3634 |
| TR-141 | Review | 30 gün ve tüm zamanlar | Çiplere bas | "Aylık Rapor / Son 30 Gün" → 5; "Genel Rapor / Tüm Zamanlar" → tümü | P1 | PW | `setReviewPeriod` 3627 |
| TR-142 | Review | İçgörü kartları | Hata, strateji ve duygu verisi olan set | En sık hata ("Hatasız" hariç), en kârlı setup, (negatifse) en zararlı setup ve riskli duygu kartları görünür | P1 | PW | 3661-3678, 3717-3743 |
| TR-143 | Review | Günlük aktivite | Bir günde 3 işlem | O gün "3 trade ⚠️", kırmızı | P2 | PW | 3748 |
| TR-144 | Review | Plan uyumu yüzdesi **[G-07]** | `planFollowed:'yes'` / `review.plan:'yes'` olan kapalı işlemler | Plan uyumu > %0 olmalı. Bugün hiç yazılmayan `planCompliance` alanı okunduğu için her zaman %0 ve "✗ Plan uyumu düşük" | P1 | PW (`test.fail`) | 3681 |
| TR-145 | Review | Boş dönem | Son 7 günde işlem yok | "Son 7 Gün için veri yok" boş durumu | P2 | PW | 3651 |
| TR-146 | Review | Bulut güncellemesiyle yeniden çizim | Review açıkken taklit buluttan değişiklik gönder | Review yeniden çizilir | P2 | PW-mock | 1310 |

### 2.13 Excel/JSON dışa aktarma, geri yükleme, sıfırlama

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-150 | Excel | Veri yokken | F0 → ↓ EXCEL | "⚠️ İşlem yok!" görünür, indirme olmaz | P1 | PW | `exportToExcel` 3233 |
| TR-151 | Excel | İndirme ve içerik | F1 → ↓ EXCEL | İndirilen dosya adı `TradeJournal_YYYY-MM-DD.xlsx`. "İşlemler" sayfasında 5 satır ve 29 başlık ("Giriş Tarihi" … "Screenshot") var. Sonuç Açık/Kazanç/Kayıp/Başabaş, P&L sayısal. "Özet" sayfası: Toplam 5, Açık 2, Win Rate %33.3, Net P&L 30.00 | P0 | PW (SheetJS ile ayrıştır) | 3239-3287 |
| TR-152 | JSON | Yedek indirme | Giriş yap (taklit) → menü → ⬇ JSON yedek indir | `tradelog-yedek-YYYY-MM-DD.json` iner. İçerik `trades` dizisiyle aynı (görseller dahil). "✓ Yedek indirildi (5 işlem)" görünür | P0 | PW-mock | `downloadJsonBackup` 1408 |
| TR-153 | JSON | Birleştirerek geri yükleme | Yerelde A,B; yedekte B′,C → ⬆ Yedekten geri yükle → Tamam | Sonuç A, B′, C. Hiçbir işlem silinmez. `id`'ye göre azalan sıra. "✓ 1 eklendi, 1 güncellendi" görünür. IndexedDB yazılır, bulut gönderimi planlanır | P0 | PW-mock | `restoreJsonBackup` 1417 |
| TR-154 | JSON | Geçersiz dosya | Bozuk JSON; `{}` nesnesi | Her ikisinde "⚠️ Geçersiz yedek dosyası", değişiklik yok | P1 | PW-mock | 1423-1424 |
| TR-155 | JSON | Onay iptali | Geçerli dosya → confirm İptal | Değişiklik yok | P1 | PW-mock | 1425 |
| TR-156 | JSON | Gidiş-dönüş bütünlüğü | F3 → indir → SIFIRLA → geri yükle | Geri yüklenen dizi ilk diziyle derin eşit (`_u` dahil) | P0 | PW-mock | 1408, 1417, 3291 |
| TR-157 | JSON | Girişsiz erişim **[G-20]** | Giriş yapmadan başlıktaki **⇅ YEDEK** → JSON yedek indir → 🗑 SIFIRLA → ⇅ YEDEK → Yedekten geri yükle | **CEO kararı (2026-12-23, Kart 6):** yedek girişsiz kullanıcıya da açık. ⇅ YEDEK yalnızca oturum kapalıyken görünür ve aynı menüyü yalnızca iki JSON düğmesiyle açar. Dosya girişli yedekle bayt bayt aynı (`downloadJsonBackup`), geri yükleme aynı akış (`restoreJsonBackup`); işlemler görseller dahil birebir döner. Girişli kullanıcının menüsü değişmedi | P2 | PW (`veri-hatalari.spec` G-20) | `backupButtonClick`, `downloadJsonBackup`, `restoreJsonBackup` |
| TR-158 | Excel | SheetJS yükseltmesi çıktıyı değiştirmez **(A2-29, Kart 11)** | a) aynı veri 0.18.5 ve 0.20.3 ile yazılır, çapraz okunur; b) eski main (0.18.5) ve yeni uygulama (0.20.3) F1 → ↓ EXCEL | Uygulamadaki sürüm 0.20.3 (≥ 0.20.2; CVE-2023-30533 / CVE-2024-22363 kapalı). Sayfa adları, `!ref`, `!cols` ve her hücrenin türü/değeri/metni iki dosyada aynı | P1 | PW (`excel-surum.spec`) | `exportToExcel`, `vendor/xlsx-0.20.3.tgz` |
| TR-160 | Sıfırla | Tüm veriyi silme | 🗑 SIFIRLA → İptal, sonra Tamam | İptal: değişiklik yok. Tamam: `trades=[]`, IndexedDB `[]`, `tradelog_v3` ve `tradelog_v3_backup` silinir, "✓ Tüm veriler silindi" görünür | P0 | PW | `resetAllData` 3291 |
| TR-161 | Sıfırla | Girişliyken bulut da silinir | Taklit girişle SIFIRLA | confirm metninde "⚠️ Bulut hesabındaki veriler de silinir…" yazar. Onaydan sonra taklit Firestore'daki tüm dokümanlar silinir | P0 | PW-mock | 3292, `cloudPush` 1384 |

### 2.14 Modallar, geri tuşu, kaydırarak kapatma

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-170 | Modal | Tutamaca dokunma | Herhangi bir modalda `.modal-handle`'a tıkla | Tüm modallar kapanır, aktif kimlikler null olur | P1 | PW | `attachHandleListeners` 3350, `closeAnyModal` 3336 |
| TR-171 | Modal | Aşağı kaydırarak kapatma | Tutamacı 100px aşağı sürükle; sonra 30px | 60px üzeri: kapanır. Altı: modal yerine döner | P1 | PW (touch) + mobil-elle | 3362-3376 |
| TR-172 | Modal | Geri tuşu modalı kapatır | Detay modalı açıkken `page.goBack()`; Android'de donanım geri tuşu | Modal kapanır, uygulama/sayfa terk edilmez. Kırpma modalı açıksa o kapanır ve Cropper yok edilir | P0 | PW + mobil-elle | popstate IIFE 3766-3838 |
| TR-173 | Modal | Dokunarak kapatma, kaydırmada kapanmama | Detay overlay'ine dokun; modal içinde kaydır | Overlay'e dokununca kapanır. İçeride kaydırınca kapanmaz | P1 | mobil-elle | 3026-3044 |

### 2.15 Google giriş/çıkış (Firebase Auth)

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-180 | Auth | SDK yüklenemedi | gstatic isteklerini kes → ☁ GİRİŞ | "⚠️ Bulut servisi yüklenemedi (internet?)" görünür. Uygulamanın geri kalanı çalışır | P1 | PW (route abort) | `cloudInit` 1208, `syncButtonClick` 1194 |
| TR-181 | Auth | Popup ile başarılı giriş | ☁ GİRİŞ → taklit kullanıcı | "✓ Giriş yapıldı — senkronize ediliyor" görünür. Düğme "BULUT" olur ve renkli nokta (turuncu → yeşil) gösterir. Menüde e-posta var | P0 | PW-mock + elle (gerçek Google) | `cloudSignIn` 1234, `onAuthStateChanged` 1216, `setSyncStatus` 1176 |
| TR-182 | Auth | Popup engellendi → yönlendirme | Taklit `auth/popup-blocked` döner | `signInWithRedirect` çağrılır; dönüşte `getRedirectResult` oturumu açar | P1 | PW-mock + mobil-elle | 1240-1241, 1215 |
| TR-183 | Auth | Popup kapatıldı / başka hata | `auth/popup-closed-by-user`; `auth/network-request-failed` | İlkinde toast yok. İkincisinde "⚠️ Giriş hatası: auth/network-request-failed" | P2 | PW-mock | 1242-1245 |
| TR-184 | Auth | Bulut menüsü | Girişliyken BULUT'a bas, sonra dışarı tıkla | Menü açılır/kapanır, dışarı tıklayınca kapanır | P1 | PW-mock | 1196-1204 |
| TR-185 | Auth | Çıkış | Menü → Çıkış yap → confirm | "Çıkış yapıldı" görünür. Düğme "☁ GİRİŞ" olur, menü gizlenir, dinleyici (`unsub`) kapanır. **Acil düzeltmeden (83a7cd3, G-19) beri:** işlemler cihaz görünümünden ve IndexedDB'den temizlenir, `tradelog_sync_{uid}` silinir, veri hesabın bulutunda kalır. Aynı hesapla tekrar girince işlemler aynı içerikle geri gelir. Gönderilemeyen değişiklik varsa ikinci bir uyarı çıkar: İptal → çıkış iptal; Tamam → önce JSON yedeği iner, sonra çıkış yapılır. (Eski davranış: yerel işlemler yerinde kalıyordu; sızıntının kaynağı buydu) | P0 | PW-mock | `cloudSignOut`, `cloudClearLocalView` |
| TR-186 | Auth | Android uygulama içinde giriş | TWA APK'da (bugün), Capacitor'da (Aşama 3) giriş | Google hesabı seçilir, oturum açılır, kalıcı olur (yeniden açınca girişli). Capacitor WebView'da popup çalışmaz; native/yönlendirme akışı regresyon kanıtı ister | P0 | mobil-elle | 1234-1247 |
| TR-187 | Auth | iOS PWA ve Safari'de giriş | Safari ve ana ekran PWA'sında giriş | Popup ya da yönlendirme tamamlanır; uygulama yeniden açılınca oturum sürer (ITP/depolama) | P0 | mobil-elle | 1234-1247 |
| TR-188 | Auth | Farklı hesapla giriş **[G-19]** | A hesabıyla gir, veri ekle, çık → B hesabıyla gir | B hesabına A'nın işlemleri sessizce yüklenmemeli (en azından kullanıcıya sorulmalı). Bugün yerel işlemlerin hepsi B'ye gönderiliyor | P1 | PW-mock (`test.fail`) | 1222-1223, 1371-1374 |

### 2.16 Firestore senkronu

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-190 | Senkron | İlk giriş göçü (bulut boş) | Yerelde 3 işlem → giriş | İlk sunucu anlık görüntüsünden sonra 3 doküman yazılır: `users/{uid}/trades/{id}` = `{data: JSON string, u: number}`. `tradelog_sync_{uid}` içinde 3 hash olur. Durum "✓ Senkronize" | P0 | PW-mock | `cloudSubscribe` 1255, `cloudPush` 1361 |
| TR-191 | Senkron | İlk giriş birleştirme | Yerelde A,B; bulutta B (farklı içerik, `u` daha yeni), C | C yerele, sıraya göre doğru konuma eklenir. B'de buluttaki sürüm kalır (yerel `_u` yok sayılır). A buluta yazılır | P0 | PW-mock | 1274-1288 |
| TR-192 | Senkron | Yerel değişiklik → gönderim | Girişliyken işlem ekle | 1,2 sn sonra (debounce) yalnızca değişen doküman yazılır; hash'i aynı olanlar atlanır | P0 | PW-mock (`page.clock`) | `cloudSchedulePush` 1321, 1374 |
| TR-193 | Senkron | Uzak değişiklik → yerel | Taklit buluttan başka cihaz güncellemesi gönder | Yerel işlem güncellenir, liste ve başlık yeniden çizilir, IndexedDB yazılır | P0 | PW-mock | 1279-1280, 1306-1310 |
| TR-194 | Senkron | Çakışma | (a) Yerel kirli, yerel `_u` > uzak `u`; (b) yerel kirli, uzak daha yeni | (a) Yerel korunur ve gönderilir. (b) Uzak kazanır, yerel değişiklik düşer (son yazan kazanır; davranış belgelenmeli) **[G-18]** | P0 | PW-mock | 1277-1278 |
| TR-195 | Senkron | Uzak silme | (a) Yerel temizken uzakta sil; (b) yerel kirliyken sil | (a) Yerelden silinir. (b) Yerel korunur, sonra yeniden yüklenir | P0 | PW-mock | 1263-1266 |
| TR-196 | Senkron | Yerel silme | Girişliyken işlemi sil | Buluttaki doküman silinir, `synced`'den çıkar | P0 | PW-mock | 1384-1390 |
| TR-197 | Senkron | Uzaktayken başka cihazda silinen işlem | `synced`'de olup bulutta olmayan işlem; ilk `fromCache:false` anlık görüntüsü | Yerel değişmemişse silinir; değişmişse kalır ve yeniden gönderilir. `fromCache:true` görüntüsünde hiçbir şey silinmez, gönderim başlamaz | P1 | PW-mock (`cacheFirst:'hold'`) | 1292-1303 |
| TR-198 | Senkron | Çevrimdışı → çevrimiçi | Girişliyken `setOffline(true)` → işlem ekle → `setOffline(false)` | Offline: nokta kırmızı, menüde "⚠ Çevrimdışı — bağlanınca gönderilecek". İşlem yerelde kalır. Online: gönderim yapılır, durum ok | P0 | PW-mock + mobil-elle (uçak modu) | 1230-1231, 1393 |
| TR-199 | Senkron | Büyük görsel (>950 KB) | F3'teki büyük görselli işlem | `fitTradeForCloud` görseli kademeli küçültür (1280→640px) ve doküman ≤ 950 KB olur. Yine sığmazsa atlanır, durum "⚠ Senkronizasyon hatası". **[G-17]** Yereldeki görsel de küçülüyor; bu ayrıca doğrulanmalı | P1 | PW-mock | `fitTradeForCloud` 1350, `CLOUD_MAX_BYTES` 1147 |
| TR-200 | Senkron | Şimdi eşitle | Menü → ⟳ Şimdi eşitle | Durum "syncing" → "ok" | P1 | PW-mock | `cloudSyncNow` 1327 |
| TR-201 | Senkron | Okuma hatası | Taklit anlık görüntü `permission-denied` hatası verir | Durum "error". "⚠️ Bulut okunamadı: permission-denied" görünür | P1 | PW-mock | 1313-1317 |
| TR-202 | Senkron | Gönderim sürerken yeni değişiklik | Yavaş `set` taklidi sırasında ikinci değişiklik | `pushAgain` ile ikinci tur çalışır, iki değişiklik de buluta ulaşır | P2 | PW-mock | 1363, 1403 |
| TR-203 | Senkron | İki gerçek cihaz uçtan uca | Web + Android aynı hesap: ekle, düzenle, sil, offline düzenle | Her işlem ≤ 10 sn içinde diğer cihazda görünür; offline değişiklik bağlanınca ulaşır | P0 | mobil-elle (sürüm öncesi) | — |
| TR-204 | Senkron | Hash ve veri biçimi | Gönderilen dokümanı oku | `data` = `JSON.stringify(trade)`, hash `cyrb53(data)` ile `tradelog_sync_{uid}` değeri aynı | P1 | PW-mock | `cyrb53` 1150, `tradeHash` 1161 |
| TR-205 | Güvenlik | Firestore kuralları | Emülatörde kullanıcı A, B'nin `users/B/trades` yolunu okur/yazar | Reddedilir (kurallar repoda yok; KV ile birlikte) | P0 | Firebase Emulator (gece koşusu) | — |

### 2.17 Yerel depolama (IndexedDB / localStorage)

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-210 | Depolama | IndexedDB'ye yazma ve kalıcılık | İşlem ekle → sayfayı yenile | `tradelog_db` (v1) → store `trades` → anahtar `'all'` = işlem dizisi. Yenileyince aynı liste gelir | P0 | PW | `dbSaveTrades` 1484, `dbLoadTrades` 1469, `initStorage` 1495 |
| TR-211 | Depolama | Hafif localStorage yedeği | 3 görselli işlem kaydet | `tradelog_v3_backup` = ilk 100 işlem, `screenshot`/`closeScreenshot` alanları yok | P1 | PW | `saveData` 3307-3317 |
| TR-212 | Göç | localStorage → IndexedDB | IndexedDB boş, `tradelog_v3` = F2 → aç | İşlemler görünür ve IndexedDB'ye taşınır. `tradelog_v3` **silinmez** | P0 | PW | `initStorage` 1502-1513 |
| TR-213 | Göç | IndexedDB önceliği | IndexedDB'de 2, `tradelog_v3`'te 5 farklı işlem | IndexedDB'deki 2 işlem görünür | P1 | PW | 1497-1500 |
| TR-214 | Depolama | IndexedDB yazma hatası | `IDBObjectStore.put` taklidi hata atar | "⚠️ Kaydedilemedi: …" görünür | P2 | PW | 3318-3320 |
| TR-215 | Depolama | IndexedDB yok | `window.indexedDB` = undefined (init script) | 1,5 sn sonra "⚠️ IndexedDB kullanılamıyor…". Veri localStorage'dan okunur | P2 | PW | `checkStorageHealth` 1791 |
| TR-216 | Depolama | Bozuk `tradelog_v3` **[G-15]** | `tradelog_v3` = "{bozuk" → aç | Uygulama açılmalı. Bugün 1444'teki `JSON.parse` betiği durduruyor, uygulama tamamen ölü | P1 | PW (`test.fail`) | 1444, 1503 |
| TR-217 | Depolama | Silinen eski işlemler geri dönüyor **[G-14]** | F2 göçü (TR-212) → işlemleri tek tek sil → yenile | Liste boş kalmalı. Bugün IndexedDB `[]` olunca `tradelog_v3` yeniden yükleniyor; silinen işlemler geri geliyor (buluta da gönderilir) | P1 | PW (`test.fail`) | 1497-1505 |

### 2.18 Service worker ve çevrimdışı açılış

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-220 | SW | Kayıt ve önbellek | Aç, SW'nin denetime geçmesini bekle | `navigator.serviceWorker.controller` dolu. `caches` içinde `tradelog-v3` var (acil düzeltmede v2 → v3, 8e2fdd9) ve `./`, `./index.html`, `./manifest.json` barındırıyor | P0 | PW | index.html 14-16, sw.js 3-8 |
| TR-221 | SW | Çevrimdışı açılış | Online aç → işlem ekle → `setOffline(true)` → yenile | Uygulama açılır, IndexedDB'deki işlemler görünür, işlem eklenebilir | P0 | PW | sw.js 19-27 |
| TR-222 | SW | Çevrimdışı CDN bağımlılıkları **[G-22]** | TR-221 koşulunda görsel kırp, Excel al, GİRİŞ'e bas | Uygulama çökmez. GİRİŞ "Bulut servisi yüklenemedi" uyarısı verir. Kırpma (TR-113) ve Excel kullanıcıya anlaşılır hata vermeli; bugün `ReferenceError` | P0 | PW (kısmen `test.fail`) | sw.js 20, 2018, 3281 |
| TR-223 | SW | Önce ağ stratejisi | Sunucudaki index.html'i değiştir → online yenile | Yeni içerik gelir ve önbellek güncellenir | P1 | PW | sw.js 22-24 |
| TR-224 | SW | Eski önbelleği temizleme | `tradelog-v1` adlı önbellek oluştur → SW etkinleşsin | `tradelog-v1` silinir. Vite sonrası önbellek adı değişince `tradelog-v2` silinmeli (A2-07) | P2 | PW | sw.js 11-16 |
| TR-225 | SW | Gezinme yedeği | Offline'ken `./bilinmeyen` adresine git | `index.html` sunulur | P2 | PW | sw.js 26 |

### 2.19 PWA kurulumu ve platform

| ID | Alan | Senaryo | Adımlar (kısa) | Beklenen sonuç | Öncelik | Otomasyon | Referans |
|---|---|---|---|---|---|---|---|
| TR-230 | PWA | Manifest geçerliliği | `manifest.json`'u ve ikonları getir | name, short_name, display=standalone, theme_color var. 7 ikonun hepsi 200 döner; Kart 10 (A2-32): 5 "any" + 2 "maskable" (192, 512) ayrı girdi, birleşik "any maskable" yok; maskable ikonda simge ortadaki %80'de, dışı düz siyah; eski 5 ikon dosyası bayt bayt aynı (SHA-256). **[G-23]** `start_url`/`scope` = "/" proje yoluyla (`/tradejournal/`) uyumsuz; `screenshots/screen1.png` 404 | P1 | PW (kısmen `test.fail`) | manifest.json |
| TR-231 | PWA | Android Chrome'dan kurulum | "Uygulamayı yükle" → ana ekrandan aç | Standalone açılır, doğru ikon ve splash görünür, `/tradejournal/` yüklenir (404 olmamalı) | P1 | mobil-elle | manifest.json |
| TR-232 | PWA | iOS "Ana Ekrana Ekle" | Safari → Paylaş → Ana Ekrana Ekle | apple-touch-icon görünür, standalone ve siyah-yarı saydam durum çubuğu | P1 | mobil-elle | index.html 6-7, 12 |
| TR-233 | PWA | Kurulu uygulamada veri | Tarayıcıda işlem ekle → kurulu PWA'yı aç (Android) | Aynı origin, aynı IndexedDB: işlemler görünür | P2 | mobil-elle | — |
| TR-234 | Android | TWA APK | `build-apk.yml` APK'sını kur ve aç | Canlı siteyi adres çubuğu olmadan açar (Digital Asset Links). Veri ve giriş çalışır | P1 | mobil-elle | build-apk.yml 127-147 |
| TR-240 | Düzen | Mobil genişlik | 360px ve 430px görünüm | Yatay kaydırma yok. Sticky başlık ve sekmeler çalışır. Modal 92dvh içinde kayar | P2 | PW (ekran görüntüsü; A2-12: `mobil/yerlesim.spec`, 320/360/390 px; girişsiz başlık [G-38] düzeltildi) | CSS 42-50, 319-330 |
| TR-241 | Mobil | Sayısal klavye ve ondalık ayırıcı | iOS/Android Türkçe klavyede "1,5" gir | Değer 1.5 olarak hesaplanır (input `type=number`) | P1 | mobil-elle | `recalc` 2213 |
| TR-242 | iOS | Tarih ayrıştırma **[G-31]** | Eski iOS Safari'de Review ve Equity | "YYYY-MM-DD HH:MM" biçimi Invalid Date vermemeli; Review dönemi işlemleri göstermeli. Kart A3-16'da düzeltildi (`test.fail` kaldırıldı) | P1 | mobil-elle + PW `webkit` + eski Safari benzetimi (`regression/tarih-ayristirma.spec`) | `src/lib/date.js` `parseLocalDateTime` |
| TR-243 | Capacitor | Android geri tuşu | Capacitor APK'da modal açıkken geri | Modal kapanır, uygulama kapanmaz (popstate köprüsü ya da `App.backButton`) | P0 | mobil-elle | 3766-3838 |
| TR-244 | Capacitor | Dosya indirme | Excel ve JSON yedek | Dosya kullanıcıya ulaşır (Filesystem/Share). WebView'da `a.download` çalışmaz | P0 | mobil-elle | 1408-1415, 3287 |
| TR-245 | Capacitor | Origin değişimi ve veri göçü | TWA'da veri varken Capacitor sürümünü kur | Mevcut veri yeni sürümde görünür (bulut ya da JSON yedekle göç akışı). Origin değişince IndexedDB/localStorage boş başlar | P0 | mobil-elle | Bölüm 4 |
| TR-246 | Mobil | Arka plan ve ön plan | Uygulamayı arka plana al, başka cihazda değiştir, geri dön | Senkron devam eder, değişiklik görünür | P2 | mobil-elle | 1256 |

---

## 3. Vaka sayıları

| | Toplam | P0 | P1 | P2 |
|---|---|---|---|---|
| Vaka (Bölüm 2 + Bölüm 4.4) | **181** | **67** | **79** | **35** |

Otomasyon dağılımı: Playwright'a uygun (PW / PW-mock, bir kısmı ek olarak elle de doğrulanır) 167 vaka; bunların 21'i bilinen hata nedeniyle `test.fail`. Yalnızca elle, mobil-elle ya da emülatörle doğrulanan 14 vaka.

**P0 duman seti (her derlemede, her ortamda, ~10 dk):** TR-001, 002, 003, 004, 007, 010, 011, 012, 015, 016, 030, 034, 035, 050, 051, 052, 055, 060, 061, 063, 070, 071, 072, 073, 080, 086, 089, 100, 120, 121, 130, 140, 151, 156, 160, 172, 210, 212, 220, 221. Taklit bulutla: 152, 153, 161, 181, 185, 190-196, 198.

---

## 4. Veri uyumluluğu

Vite ve Capacitor geçişinde **aşağıdaki adlar, biçimler ve anlamlar değişmemeli**. Değişmesi gerekiyorsa sürümlü bir göç kodu ve o göçün testi şart.

### 4.1 Korunacak depolama anahtarları

| Depo | Ad / anahtar | İçerik | Kim yazar / okur | Not |
|---|---|---|---|---|
| IndexedDB | DB `tradelog_db`, sürüm **1**, store `trades` (out-of-line key), anahtar **`'all'`** | İşlem nesnelerinin tamamı tek dizi olarak | `dbSaveTrades` 1484 / `dbLoadTrades` 1469 | **Ana veri.** Sürüm yükseltilirse `onupgradeneeded` mevcut store'u korumalı |
| localStorage | `tradelog_v3` | Eski ana veri (JSON dizi) | Yalnızca okunur (1444, 1503); `resetAllData` siler (3297) | Göç kaynağı. Silinmesi G-14 ile birlikte ele alınmalı |
| localStorage | `tradelog_v3_backup` | İlk 100 işlem, görselsiz | `saveData` yazar (3316); hiçbir yer okumuyor | Kurtarma yolu yok (G-16) ama anahtar korunmalı |
| localStorage | `tradelog_draft` (`DRAFT_KEY` 1664) | Form taslağı (Bölüm 4.3) | `saveDraft` / `loadDraft` / `applyDraft` / `discardDraft` | |
| localStorage | `tradelog_compact` | `'1'` / `'0'` | `toggleCompact` / `loadCompactPref` | |
| localStorage | `tradelog_sync_{uid}` (`cloudSyncedKey` 1163) | `{tradeId: cyrb53 hash}` | `cloudLoadSynced` / `cloudSaveSynced` | Silinirse ya da hash algoritması değişirse her şey yeniden gönderilir; uzak silmeler yanlış yorumlanabilir |
| IndexedDB (SDK) | `firebaseLocalStorageDb` | Firebase Auth oturumu | Firebase SDK | Origin değişince oturum düşer |
| Cache Storage | `tradelog-v2` | Uygulama kabuğu | sw.js | Yeni adla değiştirilip eskisi temizlenmeli |
| Firestore | `users/{uid}/trades/{tradeId}` | `{ data: string (JSON.stringify(trade)), u: number (ms) }` | `cloudPush` / `cloudSubscribe` | Doküman kimliği = `String(trade.id)`. Biçim değişirse eski istemcilerle uyum kırılır |

**Origin uyarısı:** Bütün yerel depolar origin'e bağlı. Bugün origin `https://<kullanıcı>.github.io` (yol `/tradejournal/`; TWA da aynı origin). Capacitor'da origin `https://localhost` (Android) ve `capacitor://localhost` (iOS) olacak, yani **yerel veri taşınmaz**. Göç yolu: (1) bulut senkronu, (2) JSON yedek → geri yükleme. TR-245 bu yolu doğrulamalı.

### 4.2 İşlem nesnesi şeması (koddan çıkarıldı)

| Alan | Tür | Kaynak / not |
|---|---|---|
| `id` | number (`Date.now()`) | 2382. Kartta `onclick="showDetail(${t.id})"` içinde ham sayı olarak geçer; karşılaştırmalar çoğunlukla `===` (G-33) |
| `symbol` | string (büyük harf) | 2280 |
| `date` | string `YYYY-MM-DD` (giriş) | |
| `time` | string, her zaman `''` | Saat alanı kaldırılmış ama alan yazılmaya devam ediyor; eski kayıtlarda dolu olabilir |
| `tradeNumber` | number \| null | |
| `direction` | `'long'` \| `'short'` | |
| `timeframe` | `M15`…`MN` | |
| `market` | `Kripto` \| `Forex` \| `Hisse` \| `Emtia` \| `Endeks` | |
| `entry` | number \| null | Kademeden sonra ağırlıklı ortalama, 6 ondalık (2517) |
| `sl`, `tp` | number \| null | |
| `posSize` | number \| null | **Kalan** pozisyon. Kısmi çıkışla azalır; tamamen kapanınca `0` olur |
| `rr` | **string** `"x.xx"` \| null | 2292 |
| `strategies` | string[] | Özel değerler `"Diğer (…)"`, `"Fibonacci (0.618)"`. Kayıtlı değer etiketle aynı değil: `"News Trade"` = "CVD Uyumsuzluğu" etiketi (G-24) |
| `emotion` | string \| null | Türkçe duygu adı. Eski kayıtlarda sayı 1-5 olabilir (`eMap` kalıntıları 2870, 3234) |
| `setupQuality` | `'A+'`\|`'A'`\|`'B'`\|`'C'`\|null | |
| `planFollowed` | `'yes'`\|`'no'`\|null | |
| `note` | string | |
| `screenshot`, `closeScreenshot` | JPEG data URL \| null | ≤1280px, kalite 0.75 (buluta giderken daha da küçülebilir) |
| `isOpen` | boolean | |
| `outcome` | `'open'`\|`'win'`\|`'loss'`\|`'be'` | |
| `pnl` | number \| null | 2 ondalık. Açık işlemde kısmi çıkışlardan gelen realize P&L |
| `exitPrice` | number \| null | |
| `exitDate` | string \| null | |
| `mistakes` | string[] | "Hatasız", "FOMO", … (12 değer) |
| `closeNote` | string \| null | |
| `review` | `{again, exit, plan}` \| null | again/plan: `yes`/`partial`/`no`; exit: `early`/`right`/`late` |
| `createdAt` | ISO string | Yalnızca yeni kayıtta |
| `entries` | `[{price, size, date}]` (opsiyonel) | İlk kademe eklenince oluşur |
| `partialExits` | `[{price, size, date, pnl, note}]` (opsiyonel) | |
| `originalPosSize` | number (opsiyonel) | İlk kısmi çıkışta yazılır |
| `_u` | number (opsiyonel) | Son bulut gönderim zamanı (1376) |
| **Eski / okunan alanlar** | `strategy` (string), `exitTime`, `planCompliance` (yalnızca okunuyor, hiç yazılmıyor) | 2838, 2930, 3681 |

### 4.3 Taslak şeması (`tradelog_draft`)
`symbol, date, time, tradeNumber, entry, sl, tp, posSize, note, exit, exitDate, tf, market, emotion, otherText, fibLevel, dir, tradeStatus, plan, setupQuality, strategies[], emotion_val` (1668-1691). Sayısal alanlar input değeri olarak **string** saklanır. Görseller taslağa girmez.

### 4.4 Eski veriyle açılış testleri

| ID | Senaryo | Adımlar | Beklenen | Öncelik | Otomasyon |
|---|---|---|---|---|---|
| TR-250 | Eski şema (F2) localStorage'dan açılış | IndexedDB boş, `tradelog_v3` = F2 → aç → 4 sekmeyi gez → bir işlemi düzenle ve kaydet | `pageerror` yok. Kartlar, detay, analiz ve Excel çalışır. Düzenlemeden sonra `strategy` → `strategies` dönüşür, diğer alanlar korunur | P0 | PW |
| TR-251 | Üretim kopyası (F3) IndexedDB'den açılış | F3'ü IndexedDB'ye yaz → aç | İşlem sayısı, başlık istatistikleri ve Analiz kartları **taban koşudaki değerlerle birebir** aynı (altın değer dosyası) | P0 | PW |
| TR-252 | Eski sürümden yeni sürüme yerinde güncelleme | Eski sürümü (taban) yükle, veri ekle, girişli ol → aynı origin'de yeni derlemeyi sun → yenile | Veri, taslak, kompakt tercihi, oturum ve senkron durumu korunur. Yeniden gönderim fırtınası olmaz (hash'ler değişmez) | P0 | PW-mock |
| TR-253 | `tradelog_sync_{uid}` hash kararlılığı | Aynı işlem nesnesi için eski ve yeni derlemede `cyrb53(JSON.stringify(t))` | Aynı değer. Alan sırası değişirse hash de değişir; derleme alan sırasını korumalı | P1 | PW |
| TR-254 | Nesne alan sırası | Yeni derlemede kaydedilen işlemin anahtar sırası | Taban sürümle aynı (hash ve gidiş-dönüş için) | P2 | PW |

*(Bu 5 vaka Bölüm 3'teki toplam sayıya dahildir.)*

### 4.5 Eski kayıtların P&L'ini yeniden hesaplama (Kart 10 — A2-21)

Araç: veri menüsü → "🧮 P&L'i yeniden hesapla". Dosya: `tests/regression/pnl-yeniden-hesap.spec.mjs`. Bu vakalar Bölüm 3'teki sayıma sonradan eklendi.

| ID | Senaryo | Beklenen | Öncelik | Otomasyon |
|---|---|---|---|---|
| TR-270 | Önizleme (G-01 ×2, G-04, G-05 bozuk kayıt + doğru kayıtlar + G-03) | Her bozuk kayıt "Kayıtlı → Doğru" ile listelenir; doğru kayıtlar listelenmez; G-03 yalnızca "Elle kontrol edin" listesinde | P0 | PW |
| TR-271 | Tümünü düzelt | Yalnızca bozuk kayıtların `pnl`/`outcome` alanı değişir; anahtar kümesi ve diğer alanlar aynı; ikinci taramada aday yok | P0 | PW |
| TR-272 | Tek tek onay | Yalnızca seçilen kayıt değişir; hiçbiri seçili değilse yazma yok | P0 | PW |
| TR-273 | İptal / arka plana tıklama | Bellek ve IndexedDB tohumla aynı | P0 | PW |
| TR-274 | Aday yok | "Düzeltilecek kayıt bulunamadı", düzeltme düğmesi yok | P1 | PW |
| TR-275 | Yalnızca G-03 adayı | Düzeltilecek kayıt yok, G-03 listelenir, değişmez | P1 | PW |
| TR-276 | Girişli kullanıcı (taklit bulut) | Düzeltme normal saveData/push yoluyla buluta gider; bulut belgesinde yalnızca `pnl`/`outcome` (ve senkron damgası `_u`) farklı | P1 | PW-mock |
| TR-277 | Saf tarama/uygulama | Tarama hiçbir şeyi değiştirmez; uygulama yalnızca onaylanan kimliğe ve yalnızca `pnl`/`outcome`'a yazar; idempotent | P0 | PW (node) |
| TR-278 | Ortak formül (`src/lib/pnl.js`) | Eski `recalcClose`/`recalcEntry` satırlarının kopyasıyla 2.000+ girdilik ızgarada birebir aynı (eşik değerleri dahil) | P0 | PW (node) |
| TR-279 | "Önce yedek indir" işaretli (varsayılan) | Uygula → önce `downloadJsonBackup` yedeği iner; yedek düzeltme öncesi hal (ESKİ pnl/outcome); sonra kayıtlar güncellenir | P0 | PW |
| TR-280 | "Önce yedek indir" kaldırıldı / iptal | Kutu kaldırılıp uygulanınca yedek inmez, düzeltme yapılır; iptalde ne yedek iner ne kayıt değişir (TR-280b) | P1 | PW |

---

## 5. Gözlemler (mevcut hatalar ve şüpheli noktalar)

Satır numaraları taban `index.html` içindir. "Etki" sütunu regresyon açısından önemi gösterir. Bunlar bu aşamada **düzeltilmeyecek**; Vite geçişinde davranış aynen korunmalı, düzeltmeler ayrı iş olarak açılmalı.

| ID | Satır | Gözlem | Etki |
|---|---|---|---|
| G-01 | 2757-2760, 2699 | **Kısmi çıkıştan sonra tam kapatmada realize P&L kayboluyor.** `closeTrade` `pnl`'i yalnızca kalan pozisyonun P&L'iyle (`cfPnl`) eziyor; `partialExits` toplamı eklenmiyor | Yüksek: yanlış P&L, istatistik bozulur |
| G-02 | 2581 | `recalcPartialClose` kalan pozisyonu `t.posSize - closedSize - closeSize` ile hesaplıyor. `posSize` zaten azaltıldığı için kapanan miktar iki kez düşülüyor; ikinci kısmi çıkışta yanlış "tamamen kapanır" uyarısı çıkıyor | Orta (yalnızca ön hesap) |
| G-03 | 2511-2518 | Kısmi çıkıştan sonra kademe eklenince `posSize` = tüm kademelerin toplamı oluyor; kısmi çıkışlar ve `originalPosSize` yok sayılıyor | Orta-yüksek |
| G-04 | 2617, 3061, 1906, 2309 | Kısmi çıkışlarla kapanmış işlem (`posSize:0`) düzenlenip kaydedilince `entryPnl` null kalıyor ve `pnl:0`, `outcome:'be'` yazılıyor | Yüksek: düzenleme veri bozuyor |
| G-05 | 1947-1952 | `setDir` yalnızca `recalc()` çağırıyor, `recalcEntry()` çağırmıyor. Çıkış fiyatı girildikten sonra yön değişirse eski WIN/LOSS ve P&L kaydediliyor | Yüksek |
| G-06 | 3205-3211 | Analiz'deki "Strateji Başarısı" yalnızca eski `t.strategy` alanını okuyor; yeni `strategies` dizisi yok sayılıyor. Yeni kayıtlarda her zaman "Strateji verisi yok" | Orta |
| G-07 | 3681 | Review'daki plan uyumu hiç yazılmayan `planCompliance` alanını okuyor; değer her zaman %0 ve "✗ Plan uyumu düşük" | Orta |
| G-08 | 3431, 3437 | Disiplin uyarıları `slice(-3)` ve `slice(-1)` kullanıyor, ama dizi en yeni başta (`unshift` 2397). Seri ve intikam uyarısı en **eski** işlemlere bakıyor. İntikam süresi çıkış zamanına değil giriş tarihine göre hesaplanıyor | Orta |
| G-09 | 1775, 1896, 2470, 2555, 2658, 3424 | Varsayılan tarihler `toISOString().slice(0,10)` ile, yani **UTC** üretiliyordu. Türkiye'de 00:00-03:00 arası önceki günün tarihi yazılıyordu; "bugün" uyarıları da kayıyordu. **Düzeltildi** (Kart A3-16): `src/lib/date.js` `todayLocal` (yerel takvim, biçim yine YYYY-MM-DD; mevcut kayıtlar değişmez); `regression/tarih-yerel.spec` | Kapandı |
| G-10 | 3176 | `updateAnalytics` kapalı işlem yoksa erken dönüyor; WR, P&L, en iyi/en kötü ve sembol listesinde eski değerler kalıyor | Düşük |
| G-11 | 3199-3202 | En iyi/en kötü işaretleri sabit: hepsi zarardaysa "En İyi" "+$-5.00" gösteriyor | Düşük |
| G-12 | 1969, 1975, 2421, 3087 | `toggleMistake` ve `editTrade` global `.mistake-item` seçicisini kullanıyor. Modaldaki "Hatasız" yerine satır içi listedeki "Hatasız" kaldırılıyor; satır içi liste ve kontrol listesi seçimleri de etkileniyor. `selectedMistakes` modal ve düzenleme arasında paylaşılıyor | Düşük-orta |
| G-13 | 2833, 2855, 2944, 2954, 2965, 3216, 3227, 3596, 3720, 3727 | **XSS:** sembol, not, kapanış notu, kısmi çıkış notu, "Diğer" strateji metni, duygu ve hatalar `innerHTML` ile kaçışsız basılıyor. JSON geri yükleme (1430) ve bulut (1279, 1286) dışarıdan veri getirdiği için kötü niyetli bir yedek dosyası kod çalıştırabilir | Orta (güvenlik) |
| G-14 | 1497-1505 | IndexedDB'deki dizi **boşsa** (`length > 0` koşulu) `tradelog_v3` yeniden yükleniyor. Göçten sonra tüm işlemler tek tek silinirse eski veri geri geliyor ve girişliyse buluta da gönderiliyor | Orta |
| G-15 | 1444, 1503 | `JSON.parse(localStorage.getItem('tradelog_v3'))` try/catch içinde değil. Bozuk değer betiği durduruyor, uygulama tamamen açılmıyor | Orta |
| G-16 | 3316 | `tradelog_v3_backup` yazılıyor ama hiçbir yerde okunmuyor; kurtarma akışı yok | Düşük |
| G-17 | 1354-1356, 1399 | `fitTradeForCloud` işlem nesnesini **yerinde** değiştiriyor; küçültülmüş görsel yerel IndexedDB'ye de yazılıyor. Büyük görseller buluta gönderilince yerelde de kalıcı olarak kalite kaybediyor | Orta |
| G-18 | 1376, 1277-1279 | `_u` düzenleme anında değil gönderim anında atanıyor (`Date.now()`). Çakışma çözümü "en son gönderen kazanır". Uzak sürüm daha yeniyse yerel kirli değişiklik sessizce eziliyor; kullanıcıya bildirim yok | Orta (veri kaybı olasılığı) |
| G-19 | 1216-1224, 1371-1374 | Çıkış yapınca yerel veri kalıyor; başka hesapla girilince bu işlemlerin hepsi yeni hesaba gönderiliyor (hesaplar arası veri karışması) | Orta |
| G-20 | 1119-1120, 1193-1197 | JSON yedek indirme ve geri yükleme yalnızca bulut menüsünde; menü de yalnızca girişliyken açılıyor. Girişsiz kullanıcının yedek alma yolu yok (Excel geri yüklenemez) | Orta (Capacitor göçü için önemli) |
| G-21 | 1427-1432 | Geri yüklemede şema doğrulaması yok; yalnızca `id != null` kontrol ediliyor. String ya da sayısal olmayan `id` kart `onclick`'ini (2830) bozuyor | Düşük-orta |
| G-22 | sw.js 20; 19-24, 2018, 3281 | SW yalnızca aynı origin'i önbelleğe alıyor. Cropper, SheetJS, Firebase ve Google Fonts CDN'den geliyor; çevrimdışıyken `Cropper`/`XLSX` tanımsız → `ReferenceError`. Kırpma modalı açık ve işlevsiz kalıyor. İkonlar da kabuk listesinde yok | Yüksek (çevrimdışı vaadi) |
| G-23 | manifest.json | `start_url: "/"` ve `scope: "/"`, ama site `/tradejournal/` altında yayında. Kurulu PWA kök alana gidebilir ya da kapsam dışı kalabilir. `screenshots/screen1.png` dosyası repoda yok. `"purpose": "any maskable"` birleşimi önerilmiyor | Orta |
| G-24 | 526 | Strateji kutusunun değeri `"News Trade"`, etiketi "CVD Uyumsuzluğu". Kayıtlı veri etiketle uyuşmuyor; değer değiştirilirse eski kayıtlar eşleşmez | Düşük (uyum tuzağı) |
| G-25 | 3239-3287 | Excel: `!cols` 24 sütun tanımlıyor, veri 29 sütun. `t.pnl` undefined ise hücreye undefined gidiyor (3254). Kademe ve kısmi çıkış bilgisi dışa aktarılmıyor. `eMap` kullanılmıyor | Düşük |
| G-26 | 1554-1566, 1762-1771 | Taslak: ön ayar sembol seçimi `f-symbol`'e olaysız yazılıyor ve `f-symbol-select` dinlenmiyor, bu yüzden taslakta sembol boş kalıyor. Yön/plan/kalite/durum düğmeleri, strateji kutuları dışında, kaydı tetiklemiyor. Görsel taslağa girmiyor | Düşük |
| G-27 | 2782 | `setFilter` tüm `.filter-chip`'lerden `active` siliyor: kompakt düğmesi ve Review dönem çipleri yanlış durumda görünüyor | Düşük |
| G-28 | 2509, 2599 | Kademe ve kısmi çıkışta negatif ya da kalandan büyük miktar için doğrulama yok | Düşük |
| G-29 | 2318, 2393, 3055 | Düzenlemeden vazgeçme düğmesi yok. `editingTradeId` ancak `resetForm` ile sıfırlanıyor; kaydedilmeden bırakılan düzenlemeden sonra girilen "yeni" işlem eski kaydın üzerine yazılabiliyor | Orta |
| G-30 | 3018, 1520, 1954, 2870, 3234 | Ölü kod: `closeModal` hiçbir yere bağlı değil; `selectedOutcome`, `setEmotion`/`.star`, `eMap` kullanılmıyor. Vite'ta "kullanılmıyor" diye silinmeleri sorun değil, ama satır içi `onclick` taraması yapılmadan silinmemeli | Bilgi |
| G-31 | 3440, 3505, 3643 | `new Date('YYYY-MM-DD HH:MM')` ISO dışı biçim; eski Safari'de Invalid Date veriyordu. Review filtresi bütün işlemleri dışarıda bırakabiliyordu. **Düzeltildi** (Kart A3-16): Review, Equity sıralaması ve intikam uyarısı `src/lib/date.js` `parseLocalDateTime`/`localTimestamp` ile yerel saatte okuyor; saklanan biçim aynı; `regression/tarih-ayristirma.spec` (`test.fail` kaldırıldı) | Kapandı |
| G-32 | 2458, 2868, 3048, 3142 | `x.id === id` katı karşılaştırması: string `id`'li (yedekten gelen) işlemler açılamıyor, düzenlenemiyor, silinemiyor. `recalcClose`/`closeTrade` ise `String()` ile karşılaştırıyor (tutarsız) | Düşük |
| G-33 | 3770-3782, 3336 | Modal tutamak ya da düğmeyle kapanınca `history` girdisi geri alınmıyor. Sonraki ilk geri tuşu görünür bir şey yapmıyor; çıkmak için iki kez basmak gerekiyor | Düşük |
| G-34 | 2543-2547, 3153 | Açık işlemdeki kısmi realize P&L (`t.pnl`) başlıkta, Analiz'de ve Review'da hiç görünmüyor (yalnızca kapalılar sayılıyor). Tasarım kararı olabilir, belgelenmeli | Bilgi |
| G-35 | 1131-1138 | Firebase web yapılandırması (apiKey dahil) kaynakta. Firebase için olağan, ama güvenlik tamamen Firestore kurallarına dayanıyor ve kurallar repoda yok (TR-205) | Bilgi / güvenlik |
| G-36 | 1234-1247 | Capacitor WebView'da `signInWithPopup` ve `signInWithRedirect` desteklenmiyor ya da güvenilir değil; Aşama 3'te native Google girişi gerekecek (TR-186) | Aşama 3 riski |
| G-37 | `src/sync/firebase.js` `cloudPush` | Çevrimdışıyken yapılacak iş yoksa durum "✓ Senkronize"e dönüyordu (TR-198 dalgalanmasının kökü). **Düzeltildi** (Kart 6, A2-24, `6f11a7f`); `regression/veri-hatalari.spec` | Kapandı |
| G-38 | `index.html` başlık, `#backup-btn` (Kart 6, G-20) | **A2-12 bulgusu.** Girişsizken başlıkta 4 düğme (☁ GİRİŞ, ⇅ YEDEK, 🗑 SIFIRLA, ↓ EXCEL) 320 px genişliğe sığmıyordu: ↓ EXCEL 31 px taşıyor, sayfa yatay kayıyordu. **Düzeltildi** (Aşama 2 kapanış, `5cd78fc`): `main.css` ≤400 px ve ≤360 px için düğme iç boşluğu, harf aralığı ve düğme arası daralır; yazı boyu ve başlık yüksekliği aynı; masaüstü değişmedi. Android büyük yazı tipinde dar cihazda yine taşabilir [Tahmin], Aşama 3'te cihazda bakılacak | Kapandı — `mobil/yerlesim.spec` (320/360/390, girişli/girişsiz; `test.fail` kaldırıldı) |
| G-39 | `index.html` `#crop-modal` (görselin ebeveyninde `padding:10px`), Cropper 1.6.1 | **A2-12 bulgusu.** Dikey/dar ekranda kırpma tuvali ve kutusu kabın 20 px sağına taşıyordu (Cropper kap genişliğini padding dahil alıyor). **Düzeltildi** (Aşama 2 kapanış, `22ebcc3`): padding dış sarmalayıcıya taşındı, görselin ebeveyni boşluksuz | Kapandı — `mobil/yerlesim.spec` (kap, tuval, kutu, 8 tutamaç; `test.fail` kaldırıldı) |
| G-40 | `src/sync/firebase.js` `cloudSignIn` | **A2-12 bulgusu (üretim derlemesi).** İnternet yokken ☁ GİRİŞ "⚠️ Giriş hatası: auth/internal-error" gösteriyordu. **Düzeltildi** (Aşama 2 kapanış, `db1f443`): `signInErrorMessage` — çevrimdışı ya da `auth/network-request-failed` → "İnternet bağlantısı yok. Bağlanınca tekrar dene."; `auth/internal-error` → "Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene."; `auth/too-many-requests` ayrı metin; bilinmeyen hatada kod parantez içinde | Kapandı — `regression/baglanti-durumu.spec`, `prod/uretim.spec` (gerçek SDK) |
| G-41 | `src/sync/status.js` | **A2-12 bulgusu (üretim derlemesi).** Ağ "bağlı" görünüp sunuculara ulaşılamazken durum süresiz "⟳ Senkronize ediliyor…" kalıyordu. **Düzeltildi** (Aşama 2 kapanış, `690644e`): 'syncing' 15 sn başka duruma geçmezse gösterge "⚠ Bağlantı bekleniyor — sunucuya ulaşılamıyor, bağlanınca gönderilecek" (kırmızı nokta); sunucu yanıt verince normal akış. Yalnızca gösterim: `cloud.status` ve senkron mantığı değişmedi | Kapandı — `regression/baglanti-durumu.spec`, `prod/uretim.spec` (gerçek SDK) |

---

## 6. Playwright otomasyon planı

### 6.1 Yapı
```
tests/
  e2e/
    smoke.spec.ts          # P0 duman seti (Bölüm 3)
    add-trade.spec.ts      # 2.2, 2.3
    position.spec.ts       # 2.5, 2.6, 2.7
    journal.spec.ts        # 2.8
    images.spec.ts         # 2.9
    draft.spec.ts          # 2.10
    analytics-review.spec.ts
    export-backup.spec.ts  # 2.13
    cloud.spec.ts          # 2.15, 2.16 (Firebase taklidi)
    storage-compat.spec.ts # 2.17, 4.4
    pwa-offline.spec.ts    # 2.18, 2.19
  fixtures/
    f1-basic.json  f2-legacy.json  f3-prod-anon.json  f4-cloud.json
    golden-stats.json      # taban koşudan çıkan beklenen sayılar
    img-2000x1500.png
  helpers/
    storage.ts   # seedIDB(trades), readIDB(), seedLS(), clearAll()
    cloud-fake.js# window.firebase compat taklidi
    media.ts     # getDisplayMedia / clipboard taklitleri
```

### 6.2 Projeler (playwright.config)
**Gerçekleşen (A2-12):** `desktop-chromium` (tam takım), `mobil-pixel7` ve `mobil-iphone14` (P0 duman seti, §3; iPhone 14 WebKit kuruluysa WebKit'te, değilse Chromium + iPhone 14 viewport/UA — bu ortamda ve CI'de Chromium). Üretim derlemesi yoklaması ayrı yapılandırmada: `playwright.prod.config.mjs` (`npm run test:prod`, `tests/prod/`). Aşağıdaki maddeler ilk plandır.
- `desktop-chromium`: varsayılan cihaz, `pointer: fine`. Tüm PW vakaları burada koşar.
- `mobile-chrome` (Pixel 7) ve `mobile-webkit` (iPhone 14): duman seti, görsel araç çubuğu yokluğu (TR-111), dokunma ve kaydırma (TR-171) ve tarih ayrıştırma (TR-242).
- Ortak: `timezoneId: 'Europe/Istanbul'`, `locale: 'tr-TR'`, `serviceWorkers: 'block'`. Yalnızca `pwa-offline.spec.ts` `'allow'` kullanır.
- `webServer`: taban için repo kökünü statik sunan bir sunucu; Vite için `vite preview --base /tradejournal/`. Yol GitHub Pages'teki gibi `/tradejournal/` olmalı ki G-23 ve SW kapsamı gerçekçi test edilsin.
- **Aynı test takımı iki hedefe** karşı koşar: `BASE=legacy` ve `BASE=vite`. A2-02 kabul ölçütü: P0 setin iki hedefte de aynı sonucu vermesi, ayrıca TR-251'in altın değerlerle birebir eşleşmesi.

### 6.3 Sıralama (hangi vakalar önce)
1. **Dalga 1, buluttan bağımsız P0 (A2-02 içinde):** Bölüm 3'teki duman seti + TR-250, 251. Firebase script'leri bu dalgada boş bir taklitle karşılanır (`firebase` tanımsız → bulut kapalı), böylece testler ağdan bağımsız olur.
2. **Dalga 2, taklit bulutlu P0:** TR-152, 153, 156, 161, 181, 185, 188, 190-198, 252.
   - **Durum (A2-22, 2026-12-23):** TR-152, 153, 156, 161, 181, 185, 188, 190 smoke'ta (`tests/smoke/bulut.spec.mjs`, `veri.spec.mjs`); TR-191…198 `tests/regression/senkron.spec.mjs` içinde (TR-197 P1 olsa da `cacheFirst` ile birlikte yazıldı). Acil düzeltme testleri (G-01/03/04/05, G-19 S1–S6) `tests/regression/pnl.spec.mjs` ve `hesap-degistirme.spec.mjs`'e taşındı; `tests/hotfix/` kaldırıldı. Kalan: TR-252.
3. **Dalga 3:** Kalan P1'ler, ardından `test.fail()` ile işaretli bilinen hata vakaları (G-xx). Bu dalga hataların "sessizce değişmediğini" de kanıtlar.
4. **Dalga 4:** P2'ler ve ekran görüntüsü karşılaştırmaları (Analiz, kompakt mod, modallar). Eşik toleranslı tutulmalı; font ve noise katmanı nedeniyle küçük farklar olacak.
5. **Elle / mobil-elle vakalar** sürüm kontrol listesine girer (TR-112, 173, 186, 187, 203, 231-234, 241-246).

### 6.4 Firebase'i taklit etme (öneri)

**Önerilen: A (CI'da her koşu) + B (gece) + C (sürüm öncesi elle).**

**A — Tarayıcı içi compat taklidi (hızlı, deterministik).** Bugünkü kod global `firebase` (compat 10.12.2) kullanıyor; bu yüzden en ucuz yol:
- `page.route('**/firebasejs/**/firebase-*-compat.js', r => r.fulfill({ body: '' }))` ile gerçek SDK'yı engelle, `page.addInitScript({ path: 'helpers/cloud-fake.js' })` ile `window.firebase` tanımla.
- Taklidin sağlaması gerekenler: `initializeApp`; `auth()` → `onAuthStateChanged`, `signInWithPopup`, `signInWithRedirect`, `getRedirectResult`, `signOut`, `GoogleAuthProvider` (`setCustomParameters`); `firestore()` → `collection('users').doc(uid).collection('trades')` → `onSnapshot(opts, next, err)`, `doc(id).set()`, `doc(id).delete()`. Anlık görüntü nesnesi: `docChanges()` (`type`, `doc.id`, `doc.data()`, `doc.metadata.hasPendingWrites`), `docs`, `metadata.fromCache`.
- Testin kontrol yüzeyi `window.__fakeCloud` olur: `signIn({uid,email})`, `failSignIn(code)`, `remoteSet(id, data, u)`, `remoteDelete(id)`, `emitError(code)`, `setLatency(ms)`, `dump()`. İlk anlık görüntü önce `fromCache:true`, sonra `fromCache:false` gönderilmeli; böylece TR-197'deki dal da test edilir.
- Çevrimdışı vakalar için `context.setOffline(true)` ile birlikte taklit `set()` çağrılarını kuyrukta bekletmeli ve `online` olayıyla boşaltmalı.
- **Uygulanan taklit (`tests/helpers/cloud-fake.js`, A2-22):** kontrol yüzeyi uid alır: `setPopupUser(u)`, `failSignIn(code)`, `signInAs(u)`, `signOutNow()`, `remoteSet(uid, id, data, u)`, `remoteDelete(uid, id)`, `emitError(uid, code)`, `setLatency(ms)`, `dump(uid)`, `log()`, `releaseServer()`, `heldServerCount`, `pendingOffline`. Başlangıç `window.__FAKE_CLOUD_INIT__` (fikstür seçeneği `cloudInit`): `{ user, docs, persist, cacheFirst, cacheDocs }`. `cacheFirst: true` önce `fromCache:true` (içerik `cacheDocs`, varsayılan depo), sonra önbellekle farkı (added/modified/removed) taşıyan `fromCache:false` görüntüsü verir; `'hold'` sunucu görüntüsünü `releaseServer()`'a kadar bekletir. `persist: true` depoyu ve oturumu `localStorage['__fakecloud_state']` içinde tutar (yenileme vakaları). `navigator.onLine === false` iken `set()`/`delete()` kuyrukta bekler, `online` olayıyla boşalır.
- **Vite sonrası:** Firebase npm'e ve modüler API'ye geçince (A2-06) global taklit çalışmaz. Öneri: Aşama 2'de bulut kodunu ince bir `cloudAdapter` arayüzü arkasına almak (`signIn`, `signOut`, `subscribe`, `put`, `remove`, `onAuth`) ve testte `window.__TEST_CLOUD__` varsa taklit adaptörü kullanmak. Böylece aynı `cloud.spec.ts` iki derlemede de koşar. Taban (legacy) için compat taklidi, Vite için adaptör taklidi kullanılır; senaryolar ortak kalır.

**B — Firebase Local Emulator Suite (gerçekçi entegrasyon, gece koşusu).** Auth ve Firestore emülatörü. Kodda emülatöre bağlanacak bir kanca gerekir (`VITE_USE_EMULATOR` → `connectAuthEmulator` / `connectFirestoreEmulator`). Bu kancayı Aşama 2'de MW/KV ekler; taban sürümde yok. Google sağlayıcısı emülatörde sahte hesapla girilir. Firestore güvenlik kuralları (TR-205) yalnızca burada test edilebilir.

**C — Gerçek test projesi / gerçek hesap:** Yalnızca elle vakalar (TR-181 elle, 186, 187, 203). Üretim projesinde test hesabı kullanılacaksa veriyi sonradan temizleyin.

### 6.5 Diğer taklit ve teknikler
- **IndexedDB tohumlama:** `page.addInitScript` ya da `page.evaluate` ile `indexedDB.open('tradelog_db',1)` → `put(arr,'all')`, sonra `page.reload()`. Okuma için aynı yardımcı.
- **Saat:** `page.clock.install({ time: new Date('2026-12-21T10:00:00+03:00') })` (disiplin, review, debounce 1,2 sn). G-09 için 01:30 senaryosu.
- **confirm diyalogları:** `page.on('dialog', d => d.accept())` ya da `dismiss`, vaka başına ayrı ayarlanır.
- **İndirmeler:** `page.waitForEvent('download')`. Excel dosyası test içinde `xlsx` paketiyle ayrıştırılır; JSON doğrudan karşılaştırılır.
- **Dosya yükleme:** gizli input'a `setInputFiles('#f-screenshot', 'fixtures/img-2000x1500.png')`. Cropper hazır olunca `.cropper-container` beklenir, ardından "✓ UYGULA".
- **getDisplayMedia:** `addInitScript` ile `navigator.mediaDevices.getDisplayMedia = async () => canvas.captureStream()` (renkli bir kare çizilmiş canvas). Alternatif: Chromium bayrakları `--use-fake-ui-for-media-stream --auto-select-desktop-capture-source="Entire screen"`.
- **Pano:** `context.grantPermissions(['clipboard-read','clipboard-write'])`; Ctrl+V için `page.dispatchEvent('body','paste', …)` ya da `ClipboardEvent` ile `DataTransfer`.
- **CDN bağımlılığı:** Taban koşuda Cropper ve SheetJS `page.route` ile yerel kopyalardan sunulur (ağ dalgalanması testleri düşürmesin). Çevrimdışı vakalarda (TR-113, 222) bu yönlendirme bilerek kapatılır.
- **Service worker:** `serviceWorkers:'allow'`. `page.evaluate(() => navigator.serviceWorker.ready)`, `caches.keys()`, ardından `context.setOffline(true)` + `reload()`.
- **Android:** Capacitor APK için Playwright `_android` (deneysel) ile WebView'a bağlanıp duman setinin bir alt kümesi koşturulabilir. Aksi halde Aşama 3'te mobil-elle kontrol listesi kullanılır.

### 6.6 Kabul ölçütleri
- A2-02 bitti sayılır: Dalga 1 + Dalga 2 iki hedefte (legacy, vite) yeşil. `test.fail` vakaları her iki hedefte de "beklenen hata" olarak kalıyor.
- Aşama 2 kapısı: tüm PW vakaları iki hedefte aynı sonuçta; TR-251 ve TR-252 geçiyor.
- Aşama 3 kapısı: mobil-elle P0'lar (TR-172, 186, 187, 203, 243, 244, 245) geçti olarak imzalı.

---

## 7. Kapsam haritası (A2-12, 2026-12-23)

Kaynak: bu listedeki her `TR-` satırı (Bölüm 2, 4.4, 4.5 = **195 vaka**; Kart 11 TR-068, TR-069, TR-158'i ekledi) ile `tests/**/*.spec.mjs` içindeki test/describe başlıkları karşılaştırıldı. Bir vaka şu durumlarda "otomatik" sayıldı: test başlığında TR numarası geçiyor, ya da vakanın bilinen hatası (`[G-xx]`) başlığında geçen bir test var, ya da dosyada vakaya ayrılmış bir blok (`// ── G-xx / TR-xxx ──`) var. Elle düzeltmeler: TR-245 kısmen (JSON yedek göç yolu otomatik, gerçek origin değişimi cihazda), TR-240 `mobil/yerlesim.spec`, TR-205 kapsam dışı (Firestore kuralları repoda yok, emülatör kancası yok). Haritayı yeniden üretmek için aynı karşılaştırma yapılır; sayılar `--list` çıktısıyla da doğrulanabilir.

| Öncelik | Vaka | Otomatik | Kısmen | Elle / mobil-elle | Kapsam dışı | Otomatik değil (PW uygun) |
|---|---|---|---|---|---|---|
| P0 | 74 | 67 | 1 | 5 | 1 | 0 |
| P1 | 86 | 21 | 0 | 6 | 0 | 59 |
| P2 | 35 | 5 | 0 | 2 | 0 | 28 |
| **Toplam** | 195 | 93 | 1 | 13 | 1 | 87 |

Not: §3'teki "181 vaka, 67 P0" sayımı Bölüm 2 + 4.4 içindir; Kart 10 (A2-21) Bölüm 4.5'e 11 vaka, Kart 11 (A2-29/30) Bölüm 2'ye 3 vaka ekledi ve bazı satırların önceliği sonradan güncellendi. Bu tablo satırların bugünkü "Öncelik" sütunundan sayıldı.

**Otomatik olmayan P0'lar (7):**
- TR-186 Android uygulama içinde giriş, TR-187 iOS PWA/Safari'de giriş — gerçek Google hesabı ve cihaz gerekir; Capacitor'da native giriş Aşama 3 işi (G-36). Taklit bulutla giriş akışı TR-181/185'te otomatik.
- TR-203 iki gerçek cihaz uçtan uca — gerçek Firestore gerekir; kural 2 gereği yalnızca sürüm öncesi, CEO onayıyla ve test hesabıyla elle.
- TR-205 Firestore kuralları — kurallar repoda yok; uygulamada emülatör kancası (`connectFirestoreEmulator`) yok. Kapsam dışı; KV ile birlikte ele alınmalı.
- TR-243 Android donanım geri tuşu — tarayıcıdaki geri (history) davranışı TR-172'de otomatik; donanım tuşu ve Capacitor `backButton` olayı yalnızca cihazda.
- TR-244 dosya indirme (Android/iOS) — masaüstü indirmeler (Excel, JSON) otomatik (TR-151/152, G-20); WebView'da indirme davranışı yalnızca cihazda.
- TR-245 origin değişimi ve veri göçü — kısmen: eski main JSON yedeği → yeni uygulama göç yolu `regression/uyumluluk.spec`'te otomatik; TWA → Capacitor kurulumunda origin değişimi cihazda.

**A2-12 ile eklenen test dosyaları:** `tests/prod/uretim.spec.mjs` (üretim derlemesi, gerçek SDK, ağ kapalı; `npm run test:prod`), `tests/mobil/yerlesim.spec.mjs` (320/360/390 px taşma ölçümü, G-38/G-39 — Aşama 2 kapanışında düzeltildi, A2-32 maskable ikon), `tests/regression/baglanti-durumu.spec.mjs` (Aşama 2 kapanış: G-40 giriş hata metinleri, G-41 bağlantı bekleniyor göstergesi), `tests/regression/turkce-yol.spec.mjs` (A2-33: Türkçe klasör/dosya adıyla görsel ve JSON seçimi). Mobil projeler P0 duman setini `smoke/` ve `regression/senkron.spec`'ten seçer (55 test × 2 cihaz).

| ID | Bölüm | Öncelik | Senaryo | Durum | Spec dosyası (tests/) |
|---|---|---|---|---|---|
| TR-001 | 2.1 | P0 | Boş veriyle ilk açılış | ✅ otomatik | `smoke/acilis.spec.mjs` |
| TR-002 | 2.1 | P0 | Dört sekme arasında geçiş | ✅ otomatik | `smoke/acilis.spec.mjs` |
| TR-003 | 2.1 | P0 | Konsolda hata yok | ✅ otomatik | `smoke/acilis.spec.mjs` |
| TR-004 | 2.1 | P0 | İstatistik bandı | ✅ otomatik | `smoke/acilis.spec.mjs` |
| TR-005 | 2.1 | P1 | Piyasa ön ayarları | ⬜ otomatik değil (PW uygun) | — |
| TR-006 | 2.1 | P1 | Sembol ön ayarı ve "Diğer..." | ⬜ otomatik değil (PW uygun) | — |
| TR-007 | 2.1 | P0 | Satır içi olay bağlayıcıları | ✅ otomatik | `smoke/acilis.spec.mjs` |
| TR-008 | 2.1 | P2 | Toast davranışı | ⬜ otomatik değil (PW uygun) | — |
| TR-010 | 2.2 | P0 | Sembol boşken kayıt | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-011 | 2.2 | P0 | Açık işlem (kontrol listesi ile) | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-012 | 2.2 | P0 | Eksik onayla devam | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-013 | 2.2 | P2 | Eksik madde uyarısı | ⬜ otomatik değil (PW uygun) | — |
| TR-014 | 2.2 | P1 | İptal | ⬜ otomatik değil (PW uygun) | — |
| TR-015 | 2.2 | P0 | Doğrudan kapalı işlem | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-016 | 2.2 | P0 | Kapalı, çıkış fiyatı yok | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-017 | 2.2 | P1 | Çoklu seçim + Diğer + Fibonacci | ⬜ otomatik değil (PW uygun) | — |
| TR-018 | 2.2 | P2 | Fib düğmesi ve elle giriş | ⬜ otomatik değil (PW uygun) | — |
| TR-019 | 2.2 | P1 | Duygu, kalite, plan | ⬜ otomatik değil (PW uygun) | — |
| TR-020 | 2.2 | P1 | Kapalı kayıtta değerlendirme | ⬜ otomatik değil (PW uygun) | — |
| TR-021 | 2.2 | P1 | Kayıttan sonra form sıfırlanır | ⬜ otomatik değil (PW uygun) | — |
| TR-022 | 2.2 | P2 | Sembol büyük harfe çevrilir | ⬜ otomatik değil (PW uygun) | — |
| TR-023 | 2.2 | P2 | Günün sırası | ⬜ otomatik değil (PW uygun) | — |
| TR-024 | 2.2 | P1 | Sıralama ve kimlik | ⬜ otomatik değil (PW uygun) | — |
| TR-030 | 2.3 | P0 | Canlı hesap kutusu (long) | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-031 | 2.3 | P1 | R:R uç durumları | ⬜ otomatik değil (PW uygun) | — |
| TR-032 | 2.3 | P2 | Giriş boş | ⬜ otomatik değil (PW uygun) | — |
| TR-033 | 2.3 | P1 | Canlı risk uyarıları | ⬜ otomatik değil (PW uygun) | — |
| TR-034 | 2.3 | P0 | Kapalı formda long kârı | ✅ otomatik | `smoke/ekleme-hesap.spec.mjs` |
| TR-035 | 2.3 | P0 | Short kâr ve zarar | ✅ otomatik | `regression/pnl.spec.mjs`, `smoke/ekleme-hesap.spec.mjs` |
| TR-036 | 2.3 | P1 | Başabaş | ✅ otomatik | `regression/pnl.spec.mjs` |
| TR-037 | 2.3 | P0 | Çıkış girildikten sonra yön değişimi | ✅ otomatik | `regression/pnl.spec.mjs`, `smoke/ekleme-hesap.spec.mjs` |
| TR-038 | 2.3 | P1 | R:R saklama biçimi | ⬜ otomatik değil (PW uygun) | — |
| TR-039 | 2.3 | P1 | Net P&L kapsamı | ⬜ otomatik değil (PW uygun) | — |
| TR-040 | 2.3 | P1 | Kazanma oranının paydası | ⬜ otomatik değil (PW uygun) | — |
| TR-045 | 2.4 | P1 | Overtrading | ⬜ otomatik değil (PW uygun) | — |
| TR-046 | 2.4 | P1 | Günlük 2 kayıp | ⬜ otomatik değil (PW uygun) | — |
| TR-047 | 2.4 | P2 | Seri ve intikam uyarısı | ⬜ otomatik değil (PW uygun) | — |
| TR-048 | 2.4 | P2 | Uyarı yok | ⬜ otomatik değil (PW uygun) | — |
| TR-049 | 2.4 | P1 | Gece yarısından sonra bugünün tarihi | ⬜ otomatik değil (PW uygun) | — |
| TR-050 | 2.5 | P0 | Modalın açılması | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-051 | 2.5 | P0 | Ön hesap | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-052 | 2.5 | P0 | Onay | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-053 | 2.5 | P1 | Eksik alan | ⬜ otomatik değil (PW uygun) | — |
| TR-054 | 2.5 | P2 | Arka plana tıklayıp kapatma | ⬜ otomatik değil (PW uygun) | — |
| TR-055 | 2.5 | P0 | Kademeden sonra tam kapatma | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-056 | 2.5 | P1 | Kısmi çıkıştan sonra kademe  (acil düzeltmeyle giderildi, db | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs`, `regression/pnl.spec.mjs`, `smoke/pozisyon.spec.mjs` |
| TR-060 | 2.6 | P0 | Modalın açılması | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-061 | 2.6 | P0 | İlk kısmi çıkış (long) | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-062 | 2.6 | P1 | Kart ve detayda gösterim | ⬜ otomatik değil (PW uygun) | — |
| TR-063 | 2.6 | P0 | Kısmi çıkışlarla tamamen kapanma | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-064 | 2.6 | P1 | Short tarafta kısmi zarar | ⬜ otomatik değil (PW uygun) | — |
| TR-065 | 2.6 | P1 | İkinci kısmi çıkışın ön hesabı | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-066 | 2.6 | P2 | Kalandan büyük miktar | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-067 | 2.6 | P1 | Eksik alan | ⬜ otomatik değil (PW uygun) | — |
| TR-068 | 2.6 | P1 | Kısmi çıkışlı işlemin giriş fiyatını düzenleme (A2-30) | ✅ otomatik | `regression/kismi-giris-duzenle.spec.mjs` |
| TR-069 | 2.6 | P1 | Giriş düzenlemesi sonrası P&L aracı | ✅ otomatik | `regression/kismi-giris-duzenle.spec.mjs` |
| TR-070 | 2.7 | P0 | Formun açılması | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-071 | 2.7 | P0 | Ön hesap | ✅ otomatik | `regression/pnl.spec.mjs`, `smoke/pozisyon.spec.mjs` |
| TR-072 | 2.7 | P0 | Kaydet ve kapat | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-073 | 2.7 | P0 | Fiyat boş | ✅ otomatik | `smoke/pozisyon.spec.mjs` |
| TR-074 | 2.7 | P1 | Hata listesinde dışlama | ⬜ otomatik değil (PW uygun) | — |
| TR-075 | 2.7 | P1 | Karta tıklayınca açık işlem detayı | ⬜ otomatik değil (PW uygun) | — |
| TR-076 | 2.7 | P0 | Kısmi çıkıştan sonra tam kapatma | ✅ otomatik | `regression/pnl.spec.mjs`, `smoke/pozisyon.spec.mjs` |
| TR-077 | 2.7 | P2 | Pozisyon büyüklüğü olmayan işlem | ✅ otomatik | `regression/pnl.spec.mjs` |
| TR-080 | 2.8 | P0 | 7 filtre | ✅ otomatik | `smoke/journal.spec.mjs` |
| TR-081 | 2.8 | P2 | Sonuçsuz filtre | ⬜ otomatik değil (PW uygun) | — |
| TR-082 | 2.8 | P2 | Çipler birbirini etkiliyor | ⬜ otomatik değil (PW uygun) | — |
| TR-083 | 2.8 | P1 | Aç/kapat | ⬜ otomatik değil (PW uygun) | — |
| TR-084 | 2.8 | P1 | Tercih korunur | ⬜ otomatik değil (PW uygun) | — |
| TR-085 | 2.8 | P1 | Detay içeriği | ⬜ otomatik değil (PW uygun) | — |
| TR-086 | 2.8 | P0 | Açık işlemi düzenle | ✅ otomatik | `smoke/journal.spec.mjs` |
| TR-087 | 2.8 | P1 | Kapalı işlemi düzenle | ✅ otomatik | `regression/pnl.spec.mjs` |
| TR-088 | 2.8 | P1 | Kısmi çıkışlarla kapanmış işlemi düzenle | ✅ otomatik | `regression/pnl.spec.mjs`, `smoke/journal.spec.mjs` |
| TR-089 | 2.8 | P0 | Tek işlemi sil | ✅ otomatik | `smoke/journal.spec.mjs` |
| TR-090 | 2.8 | P2 | Uzun not | ⬜ otomatik değil (PW uygun) | — |
| TR-091 | 2.8 | P1 | Eski `strategy` alanı | ⬜ otomatik değil (PW uygun) | — |
| TR-092 | 2.8 | P1 | Kaydedilmeden bırakılan düzenleme | ⬜ otomatik değil (PW uygun) | — |
| TR-100 | 2.9 | P0 | Dosya → kırpma → uygula | ✅ otomatik | `smoke/journal.spec.mjs` |
| TR-101 | 2.9 | P1 | İptal | ⬜ otomatik değil (PW uygun) | — |
| TR-102 | 2.9 | P2 | Yeniden kırpma | ⬜ otomatik değil (PW uygun) | — |
| TR-103 | 2.9 | P1 | Kaldırma | ⬜ otomatik değil (PW uygun) | — |
| TR-104 | 2.9 | P1 | Kapanış modalında görsel | ⬜ otomatik değil (PW uygun) | — |
| TR-105 | 2.9 | P1 | Satır içi kapanış görseli | ⬜ otomatik değil (PW uygun) | — |
| TR-106 | 2.9 | P1 | Başarılı yakalama | ⬜ otomatik değil (PW uygun) | — |
| TR-107 | 2.9 | P2 | İptal ve hata | ⬜ otomatik değil (PW uygun) | — |
| TR-108 | 2.9 | P1 | 📋 Yapıştır düğmesi | ⬜ otomatik değil (PW uygun) | — |
| TR-109 | 2.9 | P1 | Ctrl+V hedef seçimi | ⬜ otomatik değil (PW uygun) | — |
| TR-110 | 2.9 | P2 | Sürükle-bırak | ⬜ otomatik değil (PW uygun) | — |
| TR-111 | 2.9 | P1 | Masaüstü/mobil araç çubuğu | ⬜ otomatik değil (PW uygun) | — |
| TR-112 | 2.9 | P1 | Mobil dosya seçici | ✋ elle / mobil-elle | — |
| TR-113 | 2.9 | P0 | Çevrimdışıyken kırpma | ✅ otomatik | `smoke/pwa.spec.mjs` |
| TR-120 | 2.10 | P0 | Yazınca kaydedilir | ✅ otomatik | `smoke/taslak-analiz.spec.mjs` |
| TR-121 | 2.10 | P0 | Yenileyince geri yükleme | ✅ otomatik | `smoke/taslak-analiz.spec.mjs` |
| TR-122 | 2.10 | P1 | Silme | ⬜ otomatik değil (PW uygun) | — |
| TR-123 | 2.10 | P2 | Boş taslak | ⬜ otomatik değil (PW uygun) | — |
| TR-124 | 2.10 | P1 | Kayıttan sonra silinir | ⬜ otomatik değil (PW uygun) | — |
| TR-125 | 2.10 | P1 | Düzenleme modunda yazılmaz | ⬜ otomatik değil (PW uygun) | — |
| TR-126 | 2.10 | P2 | Ön ayar sembol ve düğmeler | ⬜ otomatik değil (PW uygun) | — |
| TR-130 | 2.11 | P0 | Özet kartları | ✅ otomatik | `smoke/taslak-analiz.spec.mjs` |
| TR-131 | 2.11 | P1 | Equity eğrisi | ⬜ otomatik değil (PW uygun) | — |
| TR-132 | 2.11 | P1 | Kurulum kalitesi × sonuç | ⬜ otomatik değil (PW uygun) | — |
| TR-133 | 2.11 | P1 | Duygu × sonuç | ⬜ otomatik değil (PW uygun) | — |
| TR-134 | 2.11 | P1 | Strateji başarısı | ⬜ otomatik değil (PW uygun) | — |
| TR-135 | 2.11 | P1 | Sembol dağılımı | ⬜ otomatik değil (PW uygun) | — |
| TR-136 | 2.11 | P2 | Son kapalı işlem silinince | ⬜ otomatik değil (PW uygun) | — |
| TR-137 | 2.11 | P2 | Tüm sonuçlar negatif | ⬜ otomatik değil (PW uygun) | — |
| TR-140 | 2.12 | P0 | Varsayılan 7 gün | ✅ otomatik | `smoke/taslak-analiz.spec.mjs` |
| TR-141 | 2.12 | P1 | 30 gün ve tüm zamanlar | ⬜ otomatik değil (PW uygun) | — |
| TR-142 | 2.12 | P1 | İçgörü kartları | ⬜ otomatik değil (PW uygun) | — |
| TR-143 | 2.12 | P2 | Günlük aktivite | ⬜ otomatik değil (PW uygun) | — |
| TR-144 | 2.12 | P1 | Plan uyumu yüzdesi | ⬜ otomatik değil (PW uygun) | — |
| TR-145 | 2.12 | P2 | Boş dönem | ⬜ otomatik değil (PW uygun) | — |
| TR-146 | 2.12 | P2 | Bulut güncellemesiyle yeniden çizim | ⬜ otomatik değil (PW uygun) | — |
| TR-150 | 2.13 | P1 | Veri yokken | ⬜ otomatik değil (PW uygun) | — |
| TR-151 | 2.13 | P0 | İndirme ve içerik | ✅ otomatik | `smoke/veri.spec.mjs` |
| TR-152 | 2.13 | P0 | Yedek indirme | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-153 | 2.13 | P0 | Birleştirerek geri yükleme | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-154 | 2.13 | P1 | Geçersiz dosya | ⬜ otomatik değil (PW uygun) | — |
| TR-155 | 2.13 | P1 | Onay iptali | ⬜ otomatik değil (PW uygun) | — |
| TR-156 | 2.13 | P0 | Gidiş-dönüş bütünlüğü | ✅ otomatik | `smoke/veri.spec.mjs` |
| TR-157 | 2.13 | P2 | Girişsiz erişim | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-158 | 2.13 | P1 | SheetJS yükseltmesi çıktıyı değiştirmez (A2-29) | ✅ otomatik | `regression/excel-surum.spec.mjs` |
| TR-160 | 2.13 | P0 | Tüm veriyi silme | ✅ otomatik | `smoke/veri.spec.mjs` |
| TR-161 | 2.13 | P0 | Girişliyken bulut da silinir | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-170 | 2.14 | P1 | Tutamaca dokunma | ⬜ otomatik değil (PW uygun) | — |
| TR-171 | 2.14 | P1 | Aşağı kaydırarak kapatma | ⬜ otomatik değil (PW uygun) | — |
| TR-172 | 2.14 | P0 | Geri tuşu modalı kapatır | ✅ otomatik | `smoke/journal.spec.mjs` |
| TR-173 | 2.14 | P1 | Dokunarak kapatma, kaydırmada kapanmama | ✋ elle / mobil-elle | — |
| TR-180 | 2.15 | P1 | SDK yüklenemedi | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-181 | 2.15 | P0 | Popup ile başarılı giriş | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-182 | 2.15 | P1 | Popup engellendi → yönlendirme | ⬜ otomatik değil (PW uygun) | — |
| TR-183 | 2.15 | P2 | Popup kapatıldı / başka hata | ⬜ otomatik değil (PW uygun) | — |
| TR-184 | 2.15 | P1 | Bulut menüsü | ⬜ otomatik değil (PW uygun) | — |
| TR-185 | 2.15 | P0 | Çıkış | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-186 | 2.15 | P0 | Android uygulama içinde giriş | ✋ elle / mobil-elle | — |
| TR-187 | 2.15 | P0 | iOS PWA ve Safari'de giriş | ✋ elle / mobil-elle | — |
| TR-188 | 2.15 | P1 | Farklı hesapla giriş | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-190 | 2.16 | P0 | İlk giriş göçü (bulut boş) | ✅ otomatik | `smoke/bulut.spec.mjs` |
| TR-191 | 2.16 | P0 | İlk giriş birleştirme | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-192 | 2.16 | P0 | Yerel değişiklik → gönderim | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-193 | 2.16 | P0 | Uzak değişiklik → yerel | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-194 | 2.16 | P0 | Çakışma | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-195 | 2.16 | P0 | Uzak silme | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-196 | 2.16 | P0 | Yerel silme | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-197 | 2.16 | P1 | Uzaktayken başka cihazda silinen işlem | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-198 | 2.16 | P0 | Çevrimdışı → çevrimiçi | ✅ otomatik | `regression/senkron.spec.mjs` |
| TR-199 | 2.16 | P1 | Büyük görsel (>950 KB) | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-200 | 2.16 | P1 | Şimdi eşitle | ⬜ otomatik değil (PW uygun) | — |
| TR-201 | 2.16 | P1 | Okuma hatası | ⬜ otomatik değil (PW uygun) | — |
| TR-202 | 2.16 | P2 | Gönderim sürerken yeni değişiklik | ⬜ otomatik değil (PW uygun) | — |
| TR-203 | 2.16 | P0 | İki gerçek cihaz uçtan uca | ✋ elle / mobil-elle | — |
| TR-204 | 2.16 | P1 | Hash ve veri biçimi | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-205 | 2.16 | P0 | Firestore kuralları | — kapsam dışı | — |
| TR-210 | 2.17 | P0 | IndexedDB'ye yazma ve kalıcılık | ✅ otomatik | `smoke/veri.spec.mjs` |
| TR-211 | 2.17 | P1 | Hafif localStorage yedeği | ⬜ otomatik değil (PW uygun) | — |
| TR-212 | 2.17 | P0 | localStorage → IndexedDB | ✅ otomatik | `regression/veri-hatalari.spec.mjs`, `smoke/veri.spec.mjs` |
| TR-213 | 2.17 | P1 | IndexedDB önceliği | ⬜ otomatik değil (PW uygun) | — |
| TR-214 | 2.17 | P2 | IndexedDB yazma hatası | ⬜ otomatik değil (PW uygun) | — |
| TR-215 | 2.17 | P2 | IndexedDB yok | ⬜ otomatik değil (PW uygun) | — |
| TR-216 | 2.17 | P1 | Bozuk `tradelog_v3` | ✅ otomatik | `regression/veri-hatalari.spec.mjs` |
| TR-217 | 2.17 | P1 | Silinen eski işlemler geri dönüyor | ✅ otomatik | `regression/uyumluluk.spec.mjs`, `regression/veri-hatalari.spec.mjs` |
| TR-220 | 2.18 | P0 | Kayıt ve önbellek | ✅ otomatik | `smoke/pwa.spec.mjs` |
| TR-221 | 2.18 | P0 | Çevrimdışı açılış | ✅ otomatik | `smoke/pwa.spec.mjs` |
| TR-222 | 2.18 | P0 | Çevrimdışı CDN bağımlılıkları | ✅ otomatik | `smoke/pwa.spec.mjs` |
| TR-223 | 2.18 | P1 | Önce ağ stratejisi | ⬜ otomatik değil (PW uygun) | — |
| TR-224 | 2.18 | P2 | Eski önbelleği temizleme | ⬜ otomatik değil (PW uygun) | — |
| TR-225 | 2.18 | P2 | Gezinme yedeği | ⬜ otomatik değil (PW uygun) | — |
| TR-230 | 2.19 | P1 | Manifest geçerliliği | ✅ otomatik | `regression/manifest.spec.mjs` |
| TR-231 | 2.19 | P1 | Android Chrome'dan kurulum | ✋ elle / mobil-elle | — |
| TR-232 | 2.19 | P1 | iOS "Ana Ekrana Ekle" | ✋ elle / mobil-elle | — |
| TR-233 | 2.19 | P2 | Kurulu uygulamada veri | ✋ elle / mobil-elle | — |
| TR-234 | 2.19 | P1 | TWA APK | ✋ elle / mobil-elle | — |
| TR-240 | 2.19 | P2 | Mobil genişlik | ✅ otomatik | `mobil/yerlesim.spec.mjs` |
| TR-241 | 2.19 | P1 | Sayısal klavye ve ondalık ayırıcı | ✋ elle / mobil-elle | — |
| TR-242 | 2.19 | P1 | Tarih ayrıştırma | ⬜ otomatik değil (PW uygun) | — |
| TR-243 | 2.19 | P0 | Android geri tuşu | ✋ elle / mobil-elle | — |
| TR-244 | 2.19 | P0 | Dosya indirme | ✋ elle / mobil-elle | — |
| TR-245 | 2.19 | P0 | Origin değişimi ve veri göçü | ◐ kısmen otomatik | `regression/uyumluluk.spec.mjs` |
| TR-246 | 2.19 | P2 | Arka plan ve ön plan | ✋ elle / mobil-elle | — |
| TR-250 | 4.4 | P0 | Eski şema (F2) localStorage'dan açılış | ✅ otomatik | `regression/uyumluluk.spec.mjs` |
| TR-251 | 4.4 | P0 | Üretim kopyası (F3) IndexedDB'den açılış | ✅ otomatik | `regression/uyumluluk.spec.mjs` |
| TR-252 | 4.4 | P0 | Eski sürümden yeni sürüme yerinde güncelleme | ✅ otomatik | `regression/uyumluluk.spec.mjs` |
| TR-253 | 4.4 | P1 | `tradelog_sync_{uid}` hash kararlılığı | ✅ otomatik | `regression/uyumluluk.spec.mjs` |
| TR-254 | 4.4 | P2 | Nesne alan sırası | ✅ otomatik | `regression/uyumluluk.spec.mjs` |
| TR-270 | 4.5 | P0 | Önizleme (G-01 ×2, G-04, G-05 bozuk kayıt + doğru kayıtlar + | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-271 | 4.5 | P0 | Tümünü düzelt | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-272 | 4.5 | P0 | Tek tek onay | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-273 | 4.5 | P0 | İptal / arka plana tıklama | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-274 | 4.5 | P1 | Aday yok | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-275 | 4.5 | P1 | Yalnızca G-03 adayı | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-276 | 4.5 | P1 | Girişli kullanıcı (taklit bulut) | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-277 | 4.5 | P0 | Saf tarama/uygulama | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-278 | 4.5 | P0 | Ortak formül (`src/lib/pnl.js`) | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-279 | 4.5 | P0 | "Önce yedek indir" işaretli (varsayılan) | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
| TR-280 | 4.5 | P1 | "Önce yedek indir" kaldırıldı / iptal | ✅ otomatik | `regression/pnl-yeniden-hesap.spec.mjs` |
