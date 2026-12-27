# A3-29 — Canlı: listede olmayan değerleri koruma

Dal: `canli-a3-29` (taban `origin/main` 9e81497). Push yapılmadı.

## Sorun
Düzenleme formu kayıtlı değeri statik `<select>` / onay kutusu listesine yazıyordu. Değer listede yoksa
(`f-market`, `f-tf`, `f-emotion`, `f-quality`, strateji kutuları) seçim boş kalıyor, kaydedince değer
`''` / `null` olarak yazılıyor ya da (stratejide) diziden düşüyordu. Kapalı işlemde listede olmayan hata
veride kalıyordu ama ekranda görünmüyordu. Ek olarak Emtia "Altın" kayıtta `ALTIN`a çevrildiği için
düzenlemede hazır listede bulunmuyor, "Diğer..." açılıyordu.

## Ne değişti (yalnız `index.html` + `sw.js`)
- `ensureOption(select, değer)`: değer listede yoksa geçici seçenek ekler (`değer = X`, etiket `X (listede yok)`,
  `data-temp="1"`). Piyasa, zaman, duygu, setup kalitesi için `editTrade` ve düzenleme taslağı geri yüklemesinde
  (`applyDraftData`) kullanılır.
- `setSelectedStrategies`: listede karşılığı olmayan her strateji geçici, işaretli bir kutu olarak eklenir
  (değer aynen). Eski tekil metin `strategy` de dizi gibi okunur. İkinci "Diğer (…)" / "Fibonacci (…)" ve parantez
  içeren metin (`Diğer (A) B)`) artık kırpılmıyor (çapalı düzenli ifade). Kayıtta stratejilerin sırası korunur.
- Kapalı işlem düzenlemesinde listede olmayan hatalar `#inline-mistake-list`e geçici, seçili satır olarak eklenir.
- `presetMatch`: hazır sembol listesinde harf farkı gözetmeden eşleşme (`ALTIN` → listede "Altın" seçili; kaydedilen
  sembol yine `ALTIN`, değişmedi).
- `clearTempOptions()`: `resetForm` ve her `editTrade` başında geçici öğeleri kaldırır; seçili olan geçici
  seçenek kalkarsa liste kendi varsayılanına döner (ör. zaman H1).
- `sw.js`: `tradelog-v7` → `tradelog-v8`.
- Veri yapısı, localStorage anahtarları, Firestore belge yapısı değişmedi; alan silme/yeniden adlandırma yok.
  Tek davranış farkı: yalnız `strategy` (eski tekil) alanı olan bir işlem düzenlenip kaydedilince `strategies`
  dizisine de aynı değer yazılır (`strategy` alanı yerinde kalır). Önceden bu durumda `strategies: []` yazılıyordu.

## Testler
Yeni: `tests-canli/listede-olmayan.test.js` (6 senaryo; dış istekler `ortak.js` ile taklit, Firebase/Firestore
alan adlarına istek sayılıyor ve 0 olması şart):
L1 açık işlem — listede olmayan piyasa/zaman/strateji/duygu/kalite formda seçili, Poz değişince diğer tüm alanlar
aynen, sayfa yenilemesinden (IndexedDB) sonra da aynı · L2 kapalı işlem — listede olmayan hata/duygu/eski strateji
korunur, ALTIN "Altın" olarak seçili · L3 bilinen değerlerle normal akış, geçici öğe yok · L4 ardından yeni işlem
ekleme (seçenek sayıları ve varsayılan zaman H1) · L5 kullanıcı geçici strateji/hatanın işaretini kaldırırsa yalnız
onlar çıkar · L6 iptal → başka işlem düzenleme, eski geçici öğeler görünmez.
Eski sürüme (9e81497) karşı: 1 PASS, 5 FAIL (test gerçekten hatayı yakalıyor).

Tüm `tests-canli` iki kez üst üste: degerlendirme 7, hesap-degistirme 17, kart-ozet 5, kismi-cikis 14,
listede-olmayan 6, pnl 24, taslak 9, tekli-secim 6, tp-sl 6, gorsel-test 13 → **107/107 PASS, her iki koşuda**.
Çalıştırma: `node tests-canli/<ad>.test.js` (hesap-degistirme için kökte `python3 -m http.server 8765`, gorsel-test için `8766`).

## Notlar / riskler
- Analiz "Strateji Başarısı" kartı hâlâ yalnız eski `strategy` alanını okuyor; `strategies` dizisi sayılmıyor.
  Görev gereği değiştirilmedi.
- Geçici seçenek listede kalır: kullanıcı başka bir değer seçip sonra geçici değere geri dönebilir; kaydedilene kadar
  kalıcı listeye eklenmez.
- Kapanış penceresindeki (`#mistake-list`) hata listesine geçici satır eklenmedi; bu pencere açık işlemi kapatırken
  açılır ve mevcut hatalar zaten `existing.mistakes` ile korunur.
- Önceden var, değiştirilmedi: `editTrade` formu önce sıfırlamıyor (bir düzenlemeden doğrudan diğerine geçilirse
  boş alanlar önceki işlemden kalabilir); zaman alanı boş olan eski bir işlem düzenlenince formdaki zaman (H1 vb.) yazılır.
- Hata listesi: "Hatasız" seçilirse diğer tüm hatalar (geçici olanlar da) temizlenir — mevcut kural.
