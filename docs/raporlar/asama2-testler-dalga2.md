# Aşama 2 · A2-22 — Acil düzeltme testlerinin taşınması + Dalga 2: rapor

Tarih: 2026-12-23 · Hazırlayan: TK (Test ve Kalite) · Dal: `testler-dalga2` (`app-store`'dan açıldı, push yok) · Kaynak: `docs/TEST-LISTESI.md`

## Özet

| | Önce (197ee4c) | Sonra |
|---|---|---|
| `npm test` test sayısı | 52 | **83** (+31) |
| Geçen | 52 | **83** |
| `test.fail` / `skip` / `only` | 0 / 0 / 0 | **0 / 0 / 0** |
| Playwright süresi (2 işçi, 4 çekirdek) | 24,4 sn | 54,6–66 sn (ort. ~58 sn) |
| `npm test` duvar saati (derleme dahil) | 25,5 sn | 55,9–67,4 sn |

- `tests/hotfix/` (Kart 3'ten beri çalışmıyordu: kaynak `index.html` derlenmeden açılmıyor) **silindi**; 24 P&L vakası ve 17 hesap değiştirme kontrolünün hepsi `@playwright/test` takımında, `dist/`'e karşı koşuyor. Hiçbir kontrol düşmedi (eşleme aşağıda).
- Dalga 2: TR-191, 192, 193, 194, 195, 196, 198 (P0) ve TR-197 (P1, `cacheFirst` ile) yazıldı.
- Gerçek Firebase/Firestore'a hiçbir bağlantı yok: bütün bulut vakaları tarayıcı içi taklitle (`tests/helpers/cloud-fake.js`) koşuyor; gstatic isteği taklitle karşılanıyor, diğer dış istekler kesiliyor.
- `src/`, `index.html`, `sw.js`, `manifest.json`, `package.json`, `playwright.config.mjs` **değişmedi**.

## Yeni / değişen dosyalar

| Dosya | Ne |
|---|---|
| `tests/regression/pnl.spec.mjs` | 17 vaka (G-01b/c/d, G-03a/b/c, G-04b/c, G-05b/c, R-2/3/4/5/6/9/11) |
| `tests/regression/hesap-degistirme.spec.mjs` | 3 test, S1+S2+S4 / S5 / S6 (16 kontrol; S3 smoke'ta) |
| `tests/regression/senkron.spec.mjs` | 11 test: TR-191, 192, 193, 194a, 194b, 195a, 195b, 196, 197 (iki dal), 198 |
| `tests/helpers/cloud-fake.js` | `persist`, `cacheFirst` (`true`/`'hold'`) + `cacheDocs` + `releaseServer()`, çevrimdışı yazma kuyruğu, `pendingEchoes` / `pendingOffline` / `heldServerCount` |
| `tests/helpers/cloud.mjs` | `settleCloud`, `signOutViaUi`, `cyrb53`/`tradeHash` (test kopyası), `cloudDoc`, `cloudSymbols`, `syncedMap`, `writeLog` |
| `tests/smoke/*.spec.mjs` | Birleştirilen vakaların eksik kontrolleri eklendi (TR-037, TR-088, TR-190) |
| `docs/TEST-LISTESI.md` | §6.3 Dalga 2 durumu, §6.4 uygulanan taklit yüzeyi, TR-197 satırı |

## Eşleme tablosu — `pnl.test.js` (24 vaka)

Yerel ayar artık `tr-TR`: önizlemelerde binlik ayırıcı nokta (`$1.000`; eski betik `$1,000` arıyordu). Eski betik fonksiyonları `window`'dan çağırıyordu; yeni testler kart düğmelerini kullanıyor.

| Eski | Yeni yer | Not |
|---|---|---|
| G-01a / TR-076 | smoke `pozisyon` **TR-076** | birebir aynı (kısmi 500@110 → kapat 110 → +100 WIN) |
| G-01b | regression `pnl` G-01b | |
| G-01c | regression `pnl` G-01c | kutuda WIN kontrolü dahil |
| G-01d | regression `pnl` G-01d | |
| G-04a / TR-088 | smoke **TR-063** (2 kısmi → 150 WIN) + **TR-088** (düzenle → 150 WIN) | TR-088'e `partialExits` = 2 kontrolü **eklendi** |
| G-04b | regression `pnl` G-04b | |
| G-04c | regression `pnl` G-04c | `partialExits` = 2 kontrolü eklendi |
| G-05a / TR-037 | smoke `ekleme-hesap` **TR-037** | hesap kutusu "✗ LOSS" kontrolü **eklendi** |
| G-05b | regression `pnl` G-05b | kutuda WIN kontrolü eklendi |
| G-05c | regression `pnl` G-05c | |
| G-03a / TR-056 | regression `pnl` G-03a | smoke TR-056 başka sıra (önce kademe), yinelenmiyor |
| G-03b | regression `pnl` G-03b | |
| G-03c | regression `pnl` G-03c | |
| R-1 / TR-072 | smoke **TR-072** | kapat 105 → +50 WIN |
| R-2 / TR-071 | regression `pnl` R-2 | smoke TR-071 yalnızca önizleme; kayıt burada |
| R-3, R-4 / TR-035 | regression `pnl` R-3, R-4 | smoke TR-035 form önizlemesi; kapatma modalı burada |
| R-5 / TR-036 | regression `pnl` R-5 | |
| R-6 / TR-077 | regression `pnl` R-6 | |
| R-7 / TR-052, 055 | smoke **TR-051** (önizleme $2.000) + **TR-052** (entries, ort. 95, poz 2000) + **TR-055** (kapat 100 → +105.26 WIN) | |
| R-8 / TR-034 | smoke **TR-015** | aynı akış (kapalı form 100/1000 çıkış 105 → +50 WIN, kayıt) |
| R-9 / TR-036 | regression `pnl` R-9 | |
| R-10 / TR-061, 063 | smoke **TR-061** (ara: poz 500, pnl 50, originalPosSize 1000, açık) + **TR-063** (son: poz 0, 150 WIN) | |
| R-11 / TR-087 | regression `pnl` R-11 | |

Sonuç: 7 vaka smoke'a birleşti, 17 vaka yeni test oldu. Toplam 24/24 kontrol korunuyor.

## Eşleme tablosu — `hesap-degistirme.test.js` + `mock-firebase.js` (17 kontrol)

Eski `mock-firebase.js`'in yerine ortak taklit kullanılıyor: yenileme için `persist: true`, çevrimdışı için `context.setOffline(true)` (taklit yazmaları sunucuya ulaştırmıyor; eskiden `__mockOffline` bayrağı vardı). Eski betik `saveData`/`cloudSignIn`'i `window`'dan çağırıyordu; artık işlem UI'dan eklenip giriş/çıkış menüden yapılıyor.

| # | Eski kontrol | Yeni yer |
|---|---|---|
| 1 | Ön koşul: A bulutunda AAA1 | `hesap-degistirme` S1+S2+S4 |
| 2 | S1: B bulutunda A işlemi yok | S1+S2+S4 (smoke TR-188 de aynı şeyi denetliyor) |
| 3 | S1: B ekranında/yerelinde A işlemi yok | S1+S2+S4 |
| 4 | S1: B kendi işlemini kendi bulutuna yazar | S1+S2+S4 (B bulutu tam olarak `['BBB1']`) |
| 5 | S2: A dönünce AAA1 geri gelir | S1+S2+S4 |
| 6 | S2: A bulutu bozulmadı (AAA1 var, BBB1 yok) | S1+S2+S4 |
| 7 | S2: A ekranında B işlemi yok | S1+S2+S4 (yerel + ekran metni) |
| 8 | S4: yenileme sonrası A oturumu sürer | S1+S2+S4 |
| 9 | S4: yerel veri çoğalmadı | S1+S2+S4 (aynı liste + yinelenen yok) |
| 10 | S4: bulut çoğalmadı | S1+S2+S4 |
| 11 | S3: girişsiz işlem ilk girişte A bulutuna gider | smoke **TR-190** (3 yerel işlem → 3 doküman) |
| 12 | S3: yerelde de durur | smoke **TR-190**'a **eklendi** |
| 13 | S5: eski durumda B bulutuna ESKI1 gitmez | `hesap-degistirme` S5 |
| 14 | S5: hesapsız işlem B bulutuna taşınır | S5 |
| 15 | S5: A bulutundaki ESKI1 silinmedi, A dönünce geri gelir | S5 |
| 16 | **S6: uyarı gösterildi; İptal → oturum ve veri durur** | `hesap-degistirme` **S6** (çevrimdışı; 2. diyalog metni "1 işlem buluta henüz gönderilemedi") |
| 17 | **S6: Tamam → önce JSON yedek iner, sonra çıkılır** | **S6**: indirilen yedeğin içinde gönderilemeyen işlem var (temizlemeden önce alındığının kanıtı), sonra "Çıkış yapıldı", oturum kapalı, görünüm boş |

## Dalga 2 — yeni vakalar

| Vaka | Test | Denetlenen |
|---|---|---|
| TR-191 | yerel A,B + bulut B′,C | sıra A,C,B′; B′ buluttaki sürüm; yalnızca A yazılır; senkron haritası 3; IndexedDB; başlık |
| TR-192 | yeni işlem + tek düzenleme | debounce dolmadan yazma yok; yazma ≥ 1,2 sn sonra; yalnızca değişen doküman; hash = harita |
| TR-193 | uzak kapatma + uzak ekleme | yerel kayıt, başlık `5 (1⏳)`, kart düğmeleri, sıra, IndexedDB, yankı yazması yok |
| TR-194 (a) / (b) [G-18] | yerel kirli, `_u` > / < `u` | (a) yerel kalır ve gönderilir; (b) uzak kazanır, bulut yeniden yazılmaz (son yazan kazanır — belgelendi) |
| TR-195 (a) / (b) | uzak silme | (a) yerelden, IndexedDB'den, haritadan silinir; (b) gönderim yoldayken silinirse yerel kalır, sonra yeniden yüklenir |
| TR-196 | yerel silme | yalnızca `delete` yazması, bulutta 4, harita 4 |
| TR-197 | `cacheFirst:'hold'`; iki dal (boş önbellek → ilk sunucu görüntüsü dalı; eski kopyalı önbellek → `removed` dalı) | önbellek görüntüsünde silme ve gönderim yok; sunucu görüntüsünden sonra X silinir, Y kalır ve yalnızca Y gönderilir, X için bulutta silme yok |
| TR-198 | `context.setOffline` | kırmızı nokta, menü "⚠ Çevrimdışı — bağlanınca gönderilecek", işlem IndexedDB'de, yazma kuyrukta; bağlanınca bulutta 6, durum ok, yeşil nokta |

Yeni vaka sayısı: **31 test** (17 P&L + 3 hesap değiştirme + 11 senkron). Smoke'a 3 ek kontrol.

**Testlerin gerçekten yakaladığı doğrulandı** (geçici `dist/` mutasyonu, sonra geri alındı): `fromCache` denetimi kaldırılınca TR-197'nin iki testi, çakışma karşılaştırması ters çevrilince TR-194'ün iki testi, gönderilmemiş değişiklik uyarısı kapatılınca S6 kalıyor.

## Koşu sonuçları (`npm test`, derleme + check:dist + playwright)

| Koşu | Sonuç | Playwright | Duvar |
|---|---|---|---|
| 1 | 83 passed | 56,9 sn | 57,7 sn |
| 2 | 83 passed | 54,6 sn | 55,9 sn |
| 3 | 83 passed | 1,1 dk | 67,4 sn |

Ek dalgalanma koşusu: `tests/regression` + `smoke/bulut` × 5 tekrar, 4 işçi → 195/195 geçti.

**Süre artışı:** +31 test, Playwright süresi ~24 sn → ~58 sn (+~34 sn). En uzunlar bilinçli bekleme içeriyor: TR-192 (~6,7 sn; debounce ve "başka tur yok" bekleyişi), TR-195b (~5,8 sn; 3 sn taklit gecikmesi), S1+S2+S4 (~5,6 sn; 3 giriş/çıkış + yenileme). İşçi sayısı yerelde 2 (çekirdeklerin yarısı); CI'da da 2.

## Bulgular

1. **TR-198 dalgalanması (giderildi, test tarafı):** İlk yazımda 3 tam koşunun 2'sinde TR-198 kaldı. Nedeni: girişteki yazmaların yankı anlık görüntüleri de `cloudPush` çağırıyor. İş yoksa `cloudPush` durumu çevrimdışıyken bile `'ok'` yapıyor. Çevrimdışına geçiş yankılardan önce gelince menü "✓ Senkronize" gösteriyordu. Çözüm: `signInViaUi` sonunda `settleCloud` (yankılar teslim edildi, gönderim yok, durum ok). Önce 30 koşuda 2 kalma, sonra 0/30.
2. **Uygulama tarafı gözlem [Doğrulanamadı: gerçek cihazda etkisi]:** `cloudPush` iş yokken `navigator.onLine`'a bakmadan `setSyncStatus('ok')` çağırıyor. Çevrimdışıyken bir anlık görüntü gelirse gösterge yanlışlıkla "✓ Senkronize" olabilir. Gerçek Firestore'da çevrimdışı yerel yazma yankısı genelde gönderim sürerken geldiği için (`pushAgain`) etkisi dar olmalı [Tahmin]. Test zayıflatılmadı; aday hata olarak MW/KV'ye not. Yeni G numarası verilmedi.
3. **Bugün kalan vaka yok:** `test.fail` gerekmedi. G-01/03/04/05 ve G-19 düzeltmeleri `dist/`'te de geçerli.

## Sınırlar / kalan

- Dalga 2'den kalan: TR-252 (eski → yeni sürüm yerinde güncelleme).
- `docs/BACKLOG.md`'de A2-22 satırı güncellenmedi; görev kartı yalnızca TEST-LISTESI ve bu raporu değiştirmeye izin veriyor. Patron birleştirirken durumu işaretleyebilir.
- Taklit, Vite sonrası modüler Firebase'e geçişte (A2-06) `cloudAdapter` taklidine taşınmalı (TEST-LISTESI §6.4).
