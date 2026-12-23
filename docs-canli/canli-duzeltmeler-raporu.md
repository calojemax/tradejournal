# Canlı düzeltmeler raporu (`canli-duzeltmeler` dalı)

Tarih: 2026-12-23 · Taban: origin/main `cf94587` · Rol: Mimari ve Web · Push: **yapılmadı** (hiçbir dala)

Bu dosya ve `docs-canli/`, `tests-canli/` klasörleri main'e gitmeyecek. Main'e önerilen commit'ler yalnızca `index.html` ve `sw.js` değiştirir (en altta liste).

## Özet

| # | Madde | Kod commit'i | Test commit'i | Yeni test (önce main → sonra) |
|---|---|---|---|---|
| 1 | Kısmi çıkış: kalan = posSize, kalandan büyük çıkış engeli, kısmi çıkışları düzenle/geri al | `e6f1d87` | `7235972` | `kismi-cikis.test.js` 1/14 → **14/14** |
| 2 | Kapanmış işlem kartında çıkış özeti | `71bb33c` | `7caaf2f` | `kart-ozet.test.js` 1/5 → **5/5** |
| 3 | Tekli seçim düğmelerinde ikinci dokunuşla seçim kalkar | `4025c4e` | `83b1445` (+`d1b644c` seçici uyarlaması) | `tekli-secim.test.js` 0/6 → **6/6** |
| 4 | Kapanış değerlendirmesi 1–5 ölçek | `8413a17` | `d1b644c` | `degerlendirme.test.js` 2/7 → **7/7** |
| 5 | Form taslağı (yeni + düzenleme) | `b6c2473` | `759c83d` | `taslak.test.js` 3/9 → **9/9** |
| 6 | Kapanış fiyatına TP/SL düğmeleri | `472108b` | `c65b822` | `tp-sl.test.js` 0/6 → **6/6** |
| — | `sw.js` önbellek `tradelog-v5` | `189dc96` | — | `gorsel-test.cjs` önbellek adı v5 ile geçti |

Mevcut takımlar (son hal): `pnl.test.js` **24/24**, `hesap-degistirme.test.js` **17/17**, `gorsel-test.cjs` **13/13**. Yeni testlerin hepsi konsol/sayfa hatası olmadığını da kontrol ediyor. Çıktılar: `docs-canli/kanit/*-once-main-cf94587.txt` (kalan kanıtı, `APP_DIR` = main cf94587) ve `*-sonra.txt` (geçen kanıtı). Önce koşusunda geçen birkaç vaka zaten var olan davranışı doğrular (ör. S2 sekme değişimi, D5 eski sürüm, O5 açık kart).

Ortak: veri yapısı ve mevcut localStorage/IndexedDB/Firestore anahtarları değişmedi; alan silinmedi ya da yeniden adlandırılmadı; otomatik/toplu veri değişikliği yok. Tek yeni depolama anahtarı: `tradelog_edit_draft_{id}` (madde 5). Testler sahte veriyle, Firebase CDN'i engellenerek koşuldu; gerçek Firestore'a bağlanılmadı. Gerçek cihazda (TWA) deneme **yapılmadı**.

Testleri çalıştırma: `node tests-canli/<ad>.test.js` (her biri kendi sunucusunu açar; `APP_DIR=<dizin>` ile başka sürüme karşı koşar). `hesap-degistirme` için depo kökünde `python3 -m http.server 8765`, `gorsel-test.cjs` için `8766`.

---

## 1. Kısmi çıkış hatası (öncelik)

### Kök neden
- `openPartialCloseModal`: kalan = `(originalPosSize || posSize + Σçıkış) − Σçıkış`. `confirmPartialClose`: kapanış kararı `Σçıkış ≥ originalPosSize`, açık kalırsa `posSize = originalPosSize − Σçıkış` (posSize'ı da bu formülle **ezer**). `recalcPartialClose`: `posSize − Σçıkış − yeni` (G-02, çift düşme).
- `originalPosSize` yalnızca ilk kısmi çıkışta bir kez yazılıyor; sonradan posSize'ı değiştiren yollar (eski kademe, düzenleme formu, yeniden açma) onu güncellemiyor. Ayrışınca kalan yanlış görünüyor ve işlem erken kapanıyor.

### Yolların gerçek akışla yeniden üretimi
Veri eski `f4c0e58` index.html'inin arayüzüyle (kısmi çıkış/kademe pencereleri, düzenleme formu) üretildi, sonra aynı veri main `cf94587` ve yeni kodda açıldı. Betik: `tests-canli/kismi-yol-analizi.js`, çıktı: `docs-canli/kanit/1-kismi-yol-analizi.txt`. 1000$ çıkış denendi.

| Yol | Eski akış (f4c0e58) | Ortaya çıkan veri | main cf94587 | Yeni |
|---|---|---|---|---|
| a1 | 1000 → kısmi 500 → +1000 → +500 kademe | açık, posSize 2000, orig 1000, Σ 500 | Kalan $500, 1000$ **kapatır** | Kalan $2,000, açık kalır (1000) |
| a2 | a1 + 2. kısmi 500 | **yanlış kapanmış**, posSize 0 | (kapalı) | Geri al ile yeniden açılır, sonra "Açık pozisyonu düzelt" |
| a3 | a1 + 2. kısmi 300 | açık, **posSize 200** (gerçek 1700), orig 1000 | Kalan $200, **kapatır** | Kalan $200, 1000$ kaydedilmez + uyarı; "Kalan yanlış mı?" → düzelt |
| b1 | kısmi 400 → formdan Poz 2000 | açık, posSize 2000, orig 1000 | Kalan $600, **kapatır** | Kalan $2,000, açık kalır |
| b2 | 500 + 500 (doğru kapandı) → formdan AÇIK + Poz 2000 | açık, posSize 2000, orig 1000 = Σ, 2× | **Kalan $0, "tamamen kapanır", kapatır** | Kalan $2,000, açık kalır |
| b3 | b2 ama Poz boş | açık, posSize null, orig 1000 = Σ | **Kalan $0, kapatır** | "bilinmiyor", çıkış engellenir, düzelt yolu gösterilir |
| c0 | Poz boş → kısmi 300 | ilk çıkışta **yanlış kapanmış** (`Σ ≥ null`) | (kapalı) | Geri al ile yeniden açılır (posSize 300) |
| c1 | c0 → formdan AÇIK, Poz boş | açık, posSize null, orig null | **Kalan $0, kapatır** | "bilinmiyor", engel + düzelt yolu |
| d1 | 300 → 100.1 + 199.9 (küsurat) | doğru kapandı | — | — (küsurat sorunu çıkmadı; yeni kodda tolerans 0,005 $) |

**CEO'nun ekranı** ("Ort. Giriş 43746.666667 · Kalan Poz $0 · 2× · Realize +$87.30", 1000$ → "tamamen kapanır") birebir **b2** (Poz 2000 girilmişse) ya da **b3** (Poz boş bırakılmışsa) verisini veriyor: daha önce kapanmış bir işlemin düzenleme formundan yeniden açılması. Bu durumda `originalPosSize = Σçıkış` kalır, kalan $0 görünür ve her çıkış işlemi kapatır. İşlemin önce yanlış kapanmasının olası kaynakları **a2** (23 Aralık öncesi kodla kısmi çıkıştan sonra kademe) ve **c0** (Poz boşken kısmi çıkış). CEO hatırlamadığı için üçü de ayrı testlerle kapsandı. Ortalama girişteki 6 hane `confirmAddPosition`'ın `toFixed(6)`'sından geliyor; kademe kullanıldığını doğruluyor.

**Ek bulgu (a3, kendi analizim):** Kademe eklendikten sonra yapılan bir sonraki kısmi çıkış, `posSize`'ı `originalPosSize − Σçıkış` ile **ezer**. Bu yalnız f4c0e58'de değil, bugünkü main'de de olur (aynı formül). Bu durumda posSize da yanlıştır ve otomatik olarak bilinemez. Yeni kod en azından işlemi kapatmaz; kullanıcı gerçek açık pozisyonu "Açık pozisyonu düzelt" ile girer.

### Değişiklik (`e6f1d87`)
- `getOpenRemaining(t)`: posSize sonlu sayıysa kalan = posSize. Değilse yedek olarak eski formül (`originalPosSize − Σçıkış`) kullanılır; o da > 0 değilse kalan "bilinmiyor" olur.
- Hangi fonksiyon ne yapıyor:
  - `openPartialCloseModal`: kalanı gösterir.
  - `recalcPartialClose`: G-02 düzeldi.
  - `confirmPartialClose`: tamamen kapanma kararı `posSize − yeni ≤ 0,005`. Kalan bilinmiyorsa kayıt yapılmaz.
- Onaylanan her kısmi çıkışta `originalPosSize = Σönceki çıkış + önceki açık pozisyon` yazılır. Yalnızca kullanıcı o işlemde çıkış yaptığında olur.
- **TR-066 (CEO kararı):** Kalandan büyük çıkış kaydedilmez ve soru sorulmaz. `#pc-size` altında şu uyarı çıkar: "Kalan pozisyon $X; en fazla $X çıkış girebilirsin." Kalana eşit çıkış işlemi kapatır.
- **Kısmi çıkışları düzenle** (yeni pencere; işlem detayındaki düğmeden, kısmi çıkış penceresindeki "Kalan yanlış mı?" bağlantısından ve "bilinmiyor" uyarısından açılır):
  - Her çıkışın fiyatı/tutarı/tarihi/kâr-zararı ve **Geri al** düğmesi listelenir.
  - Geri al sırası: `downloadJsonBackup()` → onay → çıkış `partialExits`'ten çıkarılır, tutarı posSize'a eklenir, `originalPosSize = Σkalan çıkış + posSize`.
  - O çıkış işlemi kapatmışsa (kapalı, kalan 0, son çıkış, çıkış fiyatı/tarihi aynı) işlem yeniden açılır: `isOpen=true`, `exitPrice/exitDate=null`, `outcome='open'`, `pnl = Σkalan kısmi`. Diğer alanlar korunur.
  - Kapalı işlemde yalnızca işlemi kapatan son çıkış geri alınabilir. TAM KAPAT ile kapanmış işlemin aradaki çıkışı pasiftir, çünkü kâr/zararı yeniden yazmak gerekir.
  - Açık ve kısmi çıkışlı işlemde **Açık pozisyonu düzelt ($)**: yedek → onay → `posSize = değer`, `originalPosSize = Σçıkış + değer`.
- Görevdeki "outcome null" yerine `'open'` yazıldı. Gerekçe: uygulamanın açık işlemler için her yerde yazdığı değer bu (form, yeni işlem). `null` üçüncü bir durum yaratırdı. Patron farklısını isterse tek satırlık değişiklik.

### Testler (`tests-canli/kismi-cikis.test.js`)
- **K1:** CEO verisinin birebir benzeri: 3 kademe, ort. 43746.666667, 2 kısmi, +87.30, posSize 2000, `originalPosSize = Σ`. Kalan $2,000 görünür, 1000$ çıkış kapatmaz. Main'de ekran birebir "Kalan Poz: $0 … ⚠️ tamamen kapanır" çıktı ve işlem kapandı.
- **K2:** G-02 ön hesap.
- **K3:** TR-066. Uyarı metni birebir, veri değişmiyor, soru yok, düzeltince uyarı kalkıyor, eşit çıkış kapatıyor.
- **K4-a1, K4-a1-geri, K4-a2, K4-a3:** (a) yolu ve geri al/düzelt.
- **K5-b1, K5-b2:** (b) yolu ve geri al.
- **K6-c1, K6-c0:** (c) yolu: "bilinmiyor" uyarısındaki bağlantıdan düzelt penceresi açılıyor; geri al ile yeniden açılıyor.
- **K7:** İptalde yedek iner, veri değişmez.
- **K8:** Yeni kodla 3 kademe + 3 kısmi çıkışta `originalPosSize = Σçıkış + açık` tutarlılığı.
- **K9:** TAM KAPAT'lı işlemde aradaki çıkış geri alınamaz.
- pnl.test.js (G-04a `originalPosSize === 1000` dahil) 24/24.

### CEO'nun mevcut verisine etkisi (kural 1 notu)
- Kayıtlar otomatik değişmez. Uygulama açıldığında hiçbir işlem yeniden yazılmaz.
- Değişen görünüm: kısmi çıkış penceresindeki "Kalan Poz" artık posSize'ı gösterir. CEO'nun sorunlu işleminde $0 yerine **$2,000** görünür (b2). Poz alanı boşsa (b3) "bilinmiyor" görünür.
- Değişen davranış:
  - Kalandan büyük kısmi çıkış artık kaydedilmez.
  - Kısmi çıkış yapıldığında o işlemin `originalPosSize` alanı yeni formülle yeniden yazılır. Bu yalnızca kullanıcı işlem yapınca olur, alan adı aynı.
- "Geri al" ve "Açık pozisyonu düzelt" yalnızca CEO bastığında, önce yedek indirip onay alarak çalışır. Firestore'a normal kayıt yoluyla (saveData) gider.
- Eski sürüm (main) bu verileri aynen okur, yeni alan yok.

### CEO için adım adım: yanlış kapanan / yanlış kalan gösteren işlemi düzeltme
1. Güncellemeden sonra uygulamayı bir kez kapatıp açın; yeni sürüm (önbellek v5) yüklenir.
2. **Journal**'da sorunlu işleme dokunun. Detayda "Kısmi Çıkışlar" bölümünün altındaki **✎ KISMİ ÇIKIŞLARI DÜZENLE** düğmesine basın.
3. **İşlem yanlışlıkla kapandıysa:** Listede "işlemi kapatan çıkış" yazan son satırda **↩ Geri al**'a basın.
   - Önce telefonunuza bir JSON yedeği iner (`tradelog-yedek-…json`), sonra onay sorulur; **Tamam** deyin.
   - İşlem yeniden AÇIK olur; o çıkışın tutarı açık pozisyona geri eklenir.
   - Çıkışı gerçekten borsada yaptıysanız geri almayın; 4. adıma geçin.
4. **Kalan pozisyon yanlışsa** (ya da Geri al'dan sonra): Aynı pencerede **Açık pozisyonu düzelt ($)** alanına borsadaki gerçek açık pozisyonu yazın (örneğin 2000) ve **KAYDET**'e basın. Yine önce yedek iner, sonra onay sorulur. Kısmi çıkışlar ve kâr/zararları değişmez.
5. Kontrol edin: Karttan **📤 KISMİ ÇIKIŞ**'ı açın. "Kalan Poz" artık gerçek değeri göstermeli. 1000$ girdiğinizde "tamamen kapanır" uyarısı çıkmamalı (kalan 1000'den büyükse).
6. Bir şey ters giderse: Veri menüsündeki JSON geri yükleme ile 3. ya da 4. adımda inen yedeği yükleyebilirsiniz. Yedekteki haliyle güncellenir, hiçbir şey silinmez.

---

## 2. Kapanmış işlem kartında özet

- **Kök neden:** Kart yalnızca `N kısmi çıkış · Realize` satırını basıyordu.
- **Değişiklik (`71bb33c`):** `exitSummary(t)` eklendi. Kısmi çıkışlı **kapalı** işlem kartında bir özet kutusu çıkar:
  - giriş (kademeliyse "Ort. giriş");
  - toplam pozisyon: Σçıkış + TAM KAPAT ile kapanan kalan; yeni kodda `originalPosSize` ile aynı. Eski (a) verisinde Σkademe güvenilmez olduğu için bu tanım seçildi;
  - her kısmi çıkışın fiyatı · tutarı · kâr/zararı; kalan TAM KAPAT ile kapandıysa "Kapanış" satırı (kâr/zarar = toplam − Σkısmi);
  - tutar ağırlıklı ortalama çıkış;
  - toplam P&L.
- Detayda "Toplam Poz" ve "Ort. Çıkış" satırları da var.
- Esnek satırlar ve `overflow-wrap:anywhere` ile 320px'de yatay taşma yok.
- Tüm değerler `esc()` ile basılıyor. Detaydaki kısmi çıkış satırı ve giriş değeri de kaçışlı hale geldi; daha önce düz basılıyordu.
- Açık işlem kartı değişmedi.
- **Test:** `kart-ozet.test.js` O1–O5 (değerler, TAM KAPAT'lı karışık, XSS, 320px, açık kart).
- **CEO verisine etkisi:** Yalnızca görünüm. Veri değişmez.

## 3. Tekli seçim düğmeleri

- **Kök neden:**
  - `toggleMistake`/`toggleInlineMistake` "Hatasız" için önce tüm seçimleri temizleyip sonra `toggle` ediyordu, bu yüzden hep seçili kalıyordu.
  - `toggleMistake` belgedeki **ilk** "Hatasız"ı (formdaki listeyi) arıyordu. Kapanış penceresinde FOMO seçilince penceredeki Hatasız görsel olarak seçili kalıyordu.
  - `setPlan`, `setReview` ve Fibonacci düğmeleri tekrar dokunuşu yok sayıyordu.
- **Değişiklik (`4025c4e`):** İkinci dokunuş seçimi kaldırır. Değerlendirme ve plan için yalnızca kullanıcı dokunuşunda uygulanır (`fromUser`); düzenleme ve taslak doldurması etkilenmez. Yön ve AÇIK/KAPALI düğmeleri her zaman bir değer taşıdığı için değişmedi; Setup ve Duygu zaten açılır listede "— seç —" ile boşaltılabiliyor.
- **Test:** `tekli-secim.test.js` T1–T6.
- **CEO verisine etkisi:** Yok. Yalnızca dokunma davranışı değişti.

## 4. Kapanış değerlendirmesi 1–5

### Değişiklik (`8413a17`)
Üç soru (kapanış penceresi `rq-*` ve formdaki satır içi kapanış `irq-*`) artık 1–5 düğmeyle soruluyor. Altında her numaranın anlamı ve seçilenin adı görünüyor (ör. "4/5 · Muhtemelen alırdım").

| Soru | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Tekrar alır mıydın? | Kesinlikle almazdım | Muhtemelen almazdım | Kararsızım | Muhtemelen alırdım | Kesinlikle alırdım |
| Çıkış zamanlaması (iki uçlu) | Çok erken | Biraz erken | **Tam zamanında** | Biraz geç | Çok geç |
| Plan uyumu (çıkış) | Hiç uymadım | Az uydum | Kısmen uydum | Büyük ölçüde uydum | Tam uydum |

### Eşleme önerisi (eski → 1–5)
- again / plan: yes→5, partial→3, no→1.
- exit: early→2, right→3, late→4.

Gerekçe (exit):
- Bu soru kalite değil **yön** bilgisi taşıyor (erken mi geç mi). Tek yönlü "1 kötü … 5 mükemmel" ölçeğine eşlenirse erken ile geç aynı puana düşer ve bilgi kaybolur.
- Bu yüzden iki uçlu ölçek önerildi: 3 ideal, uzaklık hatanın büyüklüğü, taraf yönü gösterir. Renkler de buna göre: 3 yeşil, 2/4 turuncu, 1/5 kırmızı.
- Eski "Erken çıktım" ne kadar erken olduğunu söylemediği için ortadaki "biraz erken" (2) seçildi; "Geç kaldım" için de 4.
- Analizde "zamanlama kalitesi" istenirse `5 − 2·|x − 3|` (3→5, 2/4→3, 1/5→1) ile tek yönlü puana çevrilebilir.
- Eşleme yalnızca görünüm için kullanılıyor (düzenlemede seçili düğme). Kayıtlar dönüştürülmüyor.

### Kayıt biçimi: aynı alanlar, sayı (1–5)
`review.again/exit/plan` alanlarına artık `Number` yazılıyor. Eski metinler aynen okunuyor ve eski etiketiyle gösteriliyor (düzenlemede "(eski kayıt)" notu var). Kullanıcı o soruya dokunmadıkça eski değer korunuyor.

Neden yeni alan değil:
- Eski sürüm (main) düzenleme formunda `inlineReview`'u yalnızca `review.again/exit/plan`'dan doldurur. Kapanış notu varsa `review = {again, exit, plan}` ile **üzerine yazar**.
- Yeni alan (ör. `againScore`) olsaydı, CEO eski sürümün açık kaldığı bir cihazda (TWA önbelleği, ikinci cihaz) işlemi düzenlediğinde puanlar **silinirdi**.
- Aynı alanda sayı ise eski sürüm değeri `inlineReview`'a alır ve kaydederken korur. Detayda `rAgain[4] || 4` → "4" gösterir, çökmez.

Bu, `degerlendirme.test.js` D5'te eski main ile yeni veri açılarak doğrulandı: detay, analiz/review sekmeleri ve düzenle-kaydet hatasız, değerler korundu.

Bilinen küçük fark: eski sürümün Excel dışa aktarımı sayısal değer için hücreyi boş bırakır. Yeni sürüm `reviewLabel` kullanıyor. Excel aktarımı XLSX CDN'i testte engellendiği için otomatik test edilmedi [Doğrulanamadı].

### Hesaplar
Kodda `review.*` alanlarını kullanan bir hesap **yok**. Review'daki "plan uyumu" hiç yazılmayan `planCompliance` alanını okuyor (G-07, değer hep %0). Bu davranış CEO onayı gerektiren ayrı bir karar olduğu için değiştirilmedi. İstenirse `reviewScore('plan', t.review.plan) >= 4` ile hem eski hem yeni değerlerle çalışacak şekilde bağlanabilir. Analiz ve Review sekmeleri karışık eski/yeni değerlerle hatasız açılıyor (D6).

**CEO verisine etkisi:** Eski kayıtlar değişmez. Yalnızca CEO'nun bundan sonra seçtiği sorular sayı olarak yazılır.

## 5. Form taslağı

- **Kök neden:**
  - Yeni işlem taslağı yalnızca bazı metin alanlarının `input` olayında yazılıyordu. Yön/plan/durum/değerlendirme düğmeleri kaydedilmiyordu.
  - Düzenleme modunda taslak hiç yoktu (`if (editingTradeId) return`).
  - Düzenleme kaydı `resetForm` içinde yeni işlem taslağını da siliyordu.
  - Düzenlemeyi iptal etmenin bir yolu yoktu.
- **Değişiklik (`b6c2473`):**
  - `#page-add` üzerinde olay dinleyicisi var: kullanıcı kaynaklı her `input`/`change`/düğme tıklaması taslağı "kirli" işaretler, 300 ms sonra yazılır. Sekme değişiminde, `visibilitychange(hidden)` ve `pagehide`'da (geri tuşu, uygulamadan çıkma) hemen yazılır. Programatik doldurma olay üretmediği için boş/yanlış taslak yazılmaz.
  - Yeni işlem: anahtar yine `tradelog_draft`. Açılışta mevcut "Kaydedilmemiş taslak · DEVAM ET / SİL" bandı korundu; geri yükleme artık yön/plan/durum/değerlendirme/hatalar/kapanış notunu da kapsıyor.
  - Düzenleme: yeni anahtar `tradelog_edit_draft_{id}`.
    - Aynı işlem ✏️ ile yeniden açılınca kaldığı yerden devam eder ("ORİJİNALİ GETİR" ile vazgeçilir).
    - Sayfa yeniden açılınca "Yarım kalan düzenleme: SEMBOL · DEVAM ET / SİL" bandı çıkar.
    - Güvenlik: taslaktan sonra işlem kısmi çıkış, kademe ya da kapanışla değiştiyse taslak **sessizce uygulanmaz**. Uyarı çıkar ("YİNE DE UYGULA / TASLAĞI SİL"). Böylece eski posSize yeni değerin üzerine yazılmaz.
  - Temizleme: kayıtta ilgili anahtar silinir. Düzenleme modunda yeni **DÜZENLEMEYİ İPTAL ET** düğmesi var. Düzenleme kaydı artık yeni işlem taslağını silmez.
  - **Görsel taslağa konmaz.** Sıkıştırılmış bir görsel 200–600 KB; iki görsel her değişiklikte yazılırsa uygulamanın diğer anahtarlarıyla paylaşılan ~5 MB localStorage kotası dolar. O zaman `setItem` hata verir ve **taslağın kendisi** kaydedilemez. Bant "(görsel taslağa kaydedilmez)" diye belirtiyor; `setItem` ayrıca try/catch içinde.
- **Test:** `taslak.test.js` S1–S9 (geri tuşu = yeniden yükleme, sekme, düzenleme devam + kayıtta temizleme, iptal, yeni taslağın korunması, bayat taslak, görsel hariç, kayıtta temizleme, arka plana geçiş).
- **CEO verisine etkisi:** İşlem verisi değişmez. localStorage'a düzenleme başına küçük (<5 KB) bir anahtar eklenebilir; kayıt, iptal ya da SİL ile kalkar. Mevcut `tradelog_draft` aynı anahtarda, eski alanlar korunarak genişletildi; eski sürüm yeni taslağı okuyabilir (fazla alanları yok sayar).

## 6. TP / SL düğmeleri

- **Değişiklik (`472108b`):** Etiketlerin sağında küçük TP ve SL düğmeleri var. Yerleri:
  - formdaki "Çıkış Fiyatı" (`f-exit`; yeni/düzenleme ve satır içi kapanış; değerleri formdaki TP/SL alanlarından alır);
  - kapanış penceresi `cf-exit`;
  - kısmi çıkış `pc-price` (işlemin TP/SL'i).
- Basınca değer alana yazılır ve `input` olayı ilgili yeniden hesabı tetikler. Değer yoksa düğme pasif; formda TP/SL yazılınca etkinleşir.
- **Test:** `tp-sl.test.js` P1–P6.
- **CEO verisine etkisi:** Yok.

## sw.js
`189dc96`: `CACHE_NAME` `tradelog-v4` → `tradelog-v5`. İlk açılışta yeni sürüm yüklenir, çevrimdışı önbellek bir kez yenilenir. TWA canlı siteyi açtığı için APK gerekmez.

---

## Main'e önerilen commit'ler (sırayla cherry-pick; hepsi yalnızca index.html / sw.js)

1. `e6f1d87` — Madde 1: kısmi çıkış, kalandan büyük çıkış engeli, kısmi çıkışları düzenle/geri al
2. `71bb33c` — Madde 2: kapanmış işlem kartı özeti
3. `4025c4e` — Madde 3: tekli seçim düğmeleri
4. `8413a17` — Madde 4: 1–5 değerlendirme
5. `b6c2473` — Madde 5: form taslağı
6. `472108b` — Madde 6: TP/SL düğmeleri
7. `189dc96` — sw.js tradelog-v5 (en son)

Commit'ler aynı dosyada ardışık olduğu için bu sırayla alınmalı. Madde 2, madde 1'in `esc`/`fmtUsd` yardımcılarını kullanıyor.

Main'e **gitmeyecek** olanlar: `e24ede5`, `7235972`, `7caaf2f`, `83b1445`, `d1b644c`, `759c83d`, `c65b822` (tests-canli/) ve bu raporun commit'i (docs-canli/).

## Kalan riskler / doğrulanamayanlar
- Gerçek cihaz (TWA, Android geri tuşu) ve gerçek Firestore ile deneme yapılmadı. Geri tuşu testte sayfanın yeniden yüklenmesi ve `visibilitychange` ile taklit edildi [Doğrulanamadı: TWA'da `pagehide` zamanlaması].
- a3 türü (posSize'ı zaten ezilmiş) kayıtların doğru kalanı veriden bilinemez. CEO'nun "Açık pozisyonu düzelt" ile girmesi gerekir.
- Excel dışa aktarımı otomatik test edilmedi (CDN engelli).
- G-07 (plan uyumu %0) bilerek değiştirilmedi; yukarıdaki öneriye bakın.
