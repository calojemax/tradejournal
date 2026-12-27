# Canlı küçük yama raporu — dal `canli-kucuk` (taban: origin/main f3769f5)

Durum: commit'ler yerelde, **push yok**. main'e alınması CEO onayına bağlı.

## 1) Mobil: Piyasa seçilince Sembol satır altına düşüyor

**Kök neden (tradelog-app'e port için):** Ekle formundaki Piyasa/Sembol satırı
iki sütunlu bir grid (`grid-template-columns: 1fr 1.4fr`). Sembol sütununda yalnızca
`<select id="f-symbol-select">` vardı. Metin girişi `#symbol-custom-wrap > #f-symbol`
bu grid'in **dışında**, hemen sonrasında, tam genişlikte bir `.form-group` idi.
`onMarketChange()` hazır listesi olmayan piyasalarda (`SYMBOL_PRESETS`'te yalnızca
Kripto ve Emtia var; **Forex, Hisse ve Endeks** yok) select'i gizleyip bu dış
alanı gösteriyordu. Sonuç: "SEMBOL" etiketi boş sütunda kalıyor, giriş satırın
altına tam genişlikte düşüyordu. Kripto/Emtia'da "Diğer..." seçilince de aynısı oluyordu.
Sorun mobile özgü değil, CSS media query'si de yok: masaüstünde de vardı (1280 px'te ölçüldü),
ama dar ekranda daha çok göze batıyordu. Uzun seçenek metni ya da flex kuralı neden değil.

**Düzeltme:** `#symbol-custom-wrap` Sembol grid hücresinin içine, select'in altına
taşındı. Giriş 38 px yüksekliğe ve select ile aynı iç boşluğa getirildi. Listesi olmayan
piyasada giriş select'in yerinde durur (`marginTop 0`). "Diğer..." seçilince listenin altında,
yine aynı sütunda açılır (`marginTop 6px`). Kimlikler (`f-symbol`, `f-symbol-select`)
ve kayıt alanı (`symbol`) değişmedi.
**Port notu:** tradelog-app'te özel sembol girişi Piyasa/Sembol satır konteynerinin
dışındaysa, Sembol hücresinin içine alınmalı. Gizle/göster mantığı aynen kalabilir.

**CEO'nun göreceği:** Forex/Hisse/Endeks seçince sembol yazma kutusu "SEMBOL"
etiketinin hemen altında, Piyasa'nın yanında durur.

**Test:** `tests-canli/piyasa-sembol.test.js`, 7 senaryo. 320/360/390/412/1280 px'te 5 piyasa
ve "Diğer..." için sınır kutuları ölçülür: aynı üst kenar, aynı yükseklik, çakışma yok,
sağdan taşma ve yatay kaydırma yok, Sembol etiketiyle hizalı. Ayrıca yazma ve Endeks işlemini
düzenleme senaryosu var. Düzeltmeden önce 6 senaryo kaldı (üst farkı 49 px, giriş Piyasa'nın altında),
düzeltmeden sonra 7/7 geçti.

## 2) A3-19: Görsel açılamayınca kırpma penceresi kapanıyor
`_openCropper` içindeki `img.onerror` artık "Bu görsel açılamadı" mesajını gösterdikten sonra
`cancelCrop()` çağırıyor. Böylece pencere kapanır ve dosya seçimi sıfırlanır. Giriş ve kapanış
görseli yollarında da böyle. **CEO'nun göreceği:** bozuk dosyada mesaj çıkar, boş siyah pencere açık kalmaz.
Test: `gorsel-test.cjs` C/C2/C3 genişletildi. Önce 3 kontrol kaldı, sonra 17/17 geçti.

## 3) A3-24: TP/SL etiketine dokununca değer yazılıyordu
**Kök neden:** "Çıkış/Kapanış Fiyatı" `<label>`'ları `for=` olmadan TP/SL düğmelerini sarıyordu.
HTML kuralına göre böyle bir etiketin hedefi içindeki ilk düğme (TP) olur. Bu yüzden etiket metnine
dokunmak TP'ye tıklamak sayılıyordu. **Düzeltme:** üç etikete `for="f-exit" / "cf-exit" / "pc-price"`
eklendi. **CEO'nun göreceği:** etikete dokunmak yalnızca fiyat kutusunu odaklar; TP/SL düğmeleri aynen çalışır.
Test: `tp-sl.test.js` P7. Önce 3 yerde de değer "120" yazılıyordu, sonra boş kalıyor ve odak alanda. Sonuç 7/7.

## 4) sw.js: `tradelog-v6` → `tradelog-v7`

## Tüm canlı testler (düzeltmelerden sonra)
pnl 24, kismi-cikis 14, kart-ozet 5, tekli-secim 6, degerlendirme 7, taslak 9, tp-sl 7,
plan-uyumu 7, hesap-degistirme 17, piyasa-sembol 7, gorsel-test 17. Hepsi geçti, D senaryosundaki önbellek adı tradelog-v7.

## main'e önerilen commit'ler (yalnızca index.html / sw.js; sırayla cherry-pick)
1. `a6c9b23` Ekle formu: Piyasa ve Sembol mobilde aynı satırda kalıyor
2. `61cb31f` Görsel açılamayınca kırpma penceresi de kapanıyor (A3-19)
3. `bc43bd7` TP/SL etiketine dokunmak artık değeri yazmıyor, yalnızca alanı odaklıyor (A3-24)
4. `e6166dd` sw.js: önbellek sürümü tradelog-v7

main'e **gitmez:** test commit'i (`tests-canli/`) ve bu rapor (`docs-canli/`).
