# Aşama 3 — Kart A3-16: G-31 tarih ayrıştırma (iOS/eski Safari) ve G-09 yerel "bugün"

Dal: `kart316-tarih` (`app-store`'dan). Push yapılmadı.

**Sonuç:** `CI=1 npm test` **332/332 geçti, 2 atlandı** (atlananlar eski Safari benzetiminin mobil projeleri; bilerek tek projede koşuyor). Üst üste 2 kez koşuldu, ikisi de yeşil, ~4,1 dk. `CI=1 npm run test:prod` **6/6** yeşil, o da 2 kez koşuldu. `check:dist` iki klasörde de geçiyor. G-31 ve G-09 `docs/TEST-LISTESI.md`'de kapandı (TR-049 ve TR-242 satırları da güncellendi).

## Kural 1–3 notu (CEO'nun kişisel kullanımı)

- **CEO'nun mevcut kayıtlarına etkisi yok.** Değişen iki şey var: kayıtların **okunması** (Review, Equity, disiplin uyarısı) ve **yeni kayıtların varsayılan tarihi**. Kayıtlardaki `date`, `time`, `exitDate` dizgeleri olduğu gibi kalıyor. Göç yok, alan silinmedi ya da yeniden adlandırılmadı, localStorage/IndexedDB anahtarları aynı.
- Saklanan biçim aynı: `YYYY-MM-DD` (saat `HH:MM`). Test, yeni kaydın bu biçimde yazıldığını ve fikstürdeki mevcut kayıtların tarih alanlarının yükleyip kaydettikten sonra da birebir aynı kaldığını denetliyor.
- Gerçek Firestore kullanılmadı. `src/sync/`, hesap silme ve ayarlar menüsüne dokunulmadı. `main`, canlı site ve TWA değişmedi.

## 1. G-31: tek bir saf yardımcı (`src/lib/date.js`)

| Fonksiyon | Ne yapar |
|---|---|
| `parseLocalDate('YYYY-MM-DD')` | Yerel gece yarısını döndürür. Biçim dışı bir değerde Invalid Date verir. |
| `parseLocalDateTime(date, time)` ya da `parseLocalDateTime('YYYY-MM-DD HH:mm')` | Bileşenleri elle ayırıp `new Date(y, m-1, d, h, mi, s)` ile **yerel saat diliminde** kurar. Boşluk ya da `T` ayracı kabul edilir, saniye isteğe bağlı, boş saat 00:00 sayılır. |
| `localTimestamp(date, time)` | Yukarıdakinin `getTime()` sonucu. Geçersiz değerde NaN döner. |
| `todayLocal()` | Yerel takvime göre `YYYY-MM-DD` döndürür (G-09). |

Eski davranışla uyum: Chromium `new Date('YYYY-MM-DD HH:MM')` ifadesini zaten yerel saat olarak okuyordu. Yardımcı aynı sonucu her motorda veriyor. Boş ya da geçersiz tarih (ör. `''`, `2026-02-31`) eskiden olduğu gibi Invalid Date veriyor. Tanınmayan bir biçim gelirse (ör. eski bir yedekten) motorun kendi ayrıştırmasına düşülüyor, böylece Chromium'daki eski sonuç korunuyor.

`src/` içinde dizgeden Date kuran **bütün** yerler (taramada `src/sync/` dışarıda bırakıldı):

| Dosya | Önce | Sonra |
|---|---|---|
| `features/review/review.js` | `new Date(date + ' ' + time)`: dönem süzgeci | `localTimestamp(...)` |
| `features/analytics/charts.js` | Equity sıralaması aynı biçimle yapılıyordu | `localTimestamp(...)` |
| `features/discipline/warnings.js` | İntikam uyarısı (son kayıp < 2 saat) aynı biçimle hesaplanıyordu | `localTimestamp(...)` |

`Date.parse` kullanan bir yer yok. Kalan `new Date()` çağrılarının hepsi argümansız. `createdAt: new Date().toISOString()` bir zaman damgası, tarih dizgesi değil; değiştirilmedi.

## 2. G-09: yerel "bugün"

`toISOString().slice(0,10)` yerine `todayLocal()` kullanılıyor:

- Form varsayılanları: `f-date` (init), `f-exit-date` (KAPALI seçilince), `cf-date` (tam kapatma), `ap-date` (kademe), `pc-date` (kısmi çıkış).
- Disiplin uyarılarındaki "bugün" (overtrading ve günlük kayıp sayımı).
- Dosya adları: JSON yedek ve Excel. Excel'in içeriği ve sütunları değişmedi.

## 3. Testler

- `tests/regression/tarih-ayristirma.spec.mjs` (TR-242): eski Safari benzetimindeki `test.fail` kaldırıldı. Review son 7 gün "3" ve "+$30.00", Equity "Max DD: -$80" geçiyor. Gerçek motor testindeki koşullu `test.fail(gecersiz)` da kaldırıldı. Uygulama artık motorun ayrıştırmasına dayanmıyor, bu yüzden WebKit (CI) bu biçimi ayrıştıramasa bile test yeşil olmalı. Motorun ne döndürdüğü yine not (annotation) olarak yazılıyor.
- Yeni `tests/regression/tarih-yerel.spec.mjs`, `desktop-chromium` projesinde 6 test:
  - TR-049: `timezoneId: 'Europe/Istanbul'`, saat `2026-12-22T00:30+03:00` (`page.clock`). Testin ön koşulu UTC'nin hâlâ 21'inde olması. `f-date`, `f-exit-date`, `ap-date`, `pc-date` ve `cf-date` alanlarının hepsi `2026-12-22` gösteriyor.
  - Yeni kayıt IndexedDB'ye `date: '2026-12-22'` olarak yazılıyor. Mevcut 5 kaydın `date`, `time` ve `exitDate` alanları değişmiyor.
  - Disiplin uyarısı 00:30'da "Bugün 3 trade açtın" diyor. Eski kod burada 0 sayıyordu.
  - Saf yardımcı testleri (Node içinde): boşluklu, `T`'li ve ayrı alanlı girdiler, saniye, tek haneli saat, geçersiz ve boş değerler, `todayLocal`.
- Analiz, Review, Equity, Excel ve filtre testlerinin hepsi değişmeden yeşil. Görünen tarih metinlerinin üretimine dokunulmadı.

## 4. Açık kalanlar / notlar

- **Derleme uyarısı (önceden vardı, bu kartla ilgisi yok):** `vite build` "Some chunks are larger than 500 kB" uyarısı veriyor. Sebebi `firebase` parçası (633 KB). Uyarı bu karttan önce de vardı: `git stash` ile değişiklikler kaldırılınca da çıkıyor ve Kart 3.2a raporunda kayıtlı. Bu kart yeni uyarı eklemedi. Gidermek için Firebase parçasının bölünmesi ya da `chunkSizeWarningLimit` ayarı gerekiyor. Bu Kimlik/senkron alanına ve derleme ayarına giriyor, bu yüzden bu kartta yapılmadı. **Karar sizin.**
- Yerelde WebKit kurulu değil, bu yüzden `mobil-iphone14` projesi Chromium'la koştu. Gerçek WebKit doğrulaması CI'da (`REQUIRE_WEBKIT=1`) yapılacak [Doğrulanamadı: yerelde]. Playwright'ın WebKit'i güncel JavaScriptCore kullanıyor. Eski iOS cihazında TR-242'nin elle denenmesi hâlâ öneriliyor (bkz. Kart 3.8 raporu §6).
