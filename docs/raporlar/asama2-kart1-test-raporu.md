# Aşama 2 · Kart 1 — Altın taban testleri: rapor

Tarih: 2026-12-21 · Hazırlayan: TK (Test ve Kalite) · Dal: `kart1-testler` · Kaynak: `docs/TEST-LISTESI.md`

## Özet

Mevcut `index.html`'e (değiştirilmedi) karşı Playwright altyapısı ve P0 duman seti kuruldu.

| | Adet |
|---|---|
| Toplam test | **52** |
| Geçen (normal) | **47** |
| `test.fail` (bilinen hata, beklendiği gibi düşüyor → yeşil) | **5** |
| Elle işaretlenen | **0** |
| Atlanan (`skip`) | **0** |

- TEST-LISTESI §3'teki **40 vakalık P0 duman setinin tamamı** otomatik.
- Taklit bulutla P0'lardan 6'sı da eklendi: TR-152, 153, 161, 181, 185, 190. Ayrıca taklidin "SDK yok" kipini doğrulamak için TR-180 (P1).
- `npx playwright test` yerelde tamamen yeşil: **52 passed**. 3 koşunun sonuçları aşağıda.

### Bilinen hatalar (`test.fail`)

Beşi de acil düzeltme bekleyen hatalar. Testler **doğru beklenen değerle** yazıldı ve `// acil düzeltme bekleniyor` yorumuyla işaretlendi. Düzeltme gelince `test.fail` → `test` yapılmalı; yapılmazsa Playwright "Expected to fail, but passed" diye kırmızı verir (işaretin unutulmasını yakalar).

| Test | Hata | Doğru beklenen | Bugün (hata) |
|---|---|---|---|
| TR-037 | G-05 yön değişimi | `short`, `loss`, `pnl −50` | `win`, `+50` |
| TR-056 | G-03 kısmi çıkış + kademe | `posSize 2000` | `2500` |
| TR-076 | G-01 kısmi + tam kapatma | `pnl +100` | `+50` |
| TR-088 | G-04 kısmi kapanmışı düzenleme | `pnl 150`, `win` | `0`, `be` |
| TR-188 | G-19 hesap değiştirme sızıntısı | B hesabının bulutu boş | A'nın işlemleri B'ye yazılıyor |

Her birinin doğru sebeple düştüğünü ayrıca doğruladım: `test.fail` geçici olarak `test` yapılıp koşturuldu ve beş testin de yukarıdaki "bugün" değerleriyle, beklenen assertion'da düştüğü görüldü. Zaman aşımı ya da yan etkiyle düşen yok.

> **Acil düzeltme ekibine not (TR-056 / G-03):** TEST-LISTESI'ndeki adımlar ("1000 poz → 500 kısmi → +500 kademe") hatayı **göstermiyor**. İlk kademede `entries` kalan pozisyondan (500) kurulduğu için sonuç tesadüfen doğru çıkıyor (1000). Hata, kısmi çıkıştan **önce** kademe varsa görünür. Test bu sırayla yazıldı: 1000 → +1000 kademe → 500 kısmi → +500 kademe. Beklenen 2000, bugün 2500. Düzeltme bu senaryoyla doğrulanmalı.

## Vaka → test eşlemesi

| Dosya | Vakalar |
|---|---|
| `tests/smoke/acilis.spec.mjs` | TR-001, 002, 003, 004, 007 |
| `tests/smoke/ekleme-hesap.spec.mjs` | TR-010, 011, 012, 015, 016, 030, 034, 035, **037 [G-05]** |
| `tests/smoke/pozisyon.spec.mjs` | TR-050, 051, 052, 055, **056 [G-03]**, 060, 061, 063, 070, 071, 072, 073, **076 [G-01]** |
| `tests/smoke/journal.spec.mjs` | TR-080, 086, **088 [G-04]**, 089, 100, 172 |
| `tests/smoke/taslak-analiz.spec.mjs` | TR-120, 121, 130, 140 |
| `tests/smoke/veri.spec.mjs` | TR-151, 156, 160, 210, 212 |
| `tests/smoke/bulut.spec.mjs` | TR-152, 153, 161, 180, 181, 185, 190, **188 [G-19]** |
| `tests/smoke/pwa.spec.mjs` | TR-220, 221 (service worker açık) |

## Determinizm: 3 koşu

Ortam: Linux, 4 çekirdek, Chromium (Playwright 1.63.0, `/opt/pw-browsers`), varsayılan 2 worker.

| Koşu | Sonuç | Süre |
|---|---|---|
| 1 | 52 passed | 19,2 sn |
| 2 | 52 passed | 19,1 sn |
| 3 | 52 passed | 19,8 sn |
| `CI=1` (CI ayarları: 2 worker, `forbidOnly`) | 52 passed | 19,5 sn |
| Ek dayanıklılık: `--repeat-each=5 --workers=4` | **260/260 passed** | 1,1 dk |

`retries: 0`: dalgalanan bir test tekrar denemeyle gizlenmez.

Determinizm için alınan önlemler:
- **Saat sabit:** her test `page.clock.install({ time: 2026-12-21T10:00+03:00 })` ile başlar. Saat ilerler, ama başlangıç sabittir. G-09 (UTC tarihi) bu saatte görünmez. `Date.now()` kimlikleri benzersiz kalır.
- **Ağdan bağımsız:** dış istek kalmaz. Google Fonts boş CSS döner. cdnjs yerine yerel vendor kopyası kullanılır. gstatic Firebase yerine taklit yüklenir. Bunların dışındaki her dış istek kesilir.
- **Bölge:** `locale: tr-TR`, `timezoneId: Europe/Istanbul` (TEST-LISTESI §1.3).
- **Depolama:** her test kendi tarayıcı bağlamında başlar. `openApp()` önce depoyu temizler, sonra tohumlar ve sayfayı yeniden yükler.

## Nasıl çalıştırılır

```bash
npm ci                      # yalnızca @playwright/test 1.63.0
npx playwright test         # tüm takım (yerel statik sunucuyu kendisi başlatır)
npx playwright test tests/smoke/pozisyon.spec.mjs
npx playwright test --grep "G-"     # yalnızca bilinen hata testleri
```

- Tarayıcı: yerelde hazır olanı kullanır (`PLAYWRIGHT_BROWSERS_PATH`). Yeni makinede bir kez `npx playwright install chromium` gerekir. CI bunu kendisi yapar.
- **Sunucu:** `tests/server.mjs` bağımlılık gerektirmez. Repo kökünü `http://127.0.0.1:4173/tradejournal/` altında sunar. Alt yol GitHub Pages'teki gibidir; göreli yollar ve SW kapsamı bu sayede gerçekçi test edilir.
- **Başka bir hedefe karşı koşma (Vite geçişi):**
  - `STATIC_DIR=dist npx playwright test`: yerel sunucu `dist/`'i sunar.
  - `BASE_URL=http://127.0.0.1:5173/tradejournal/ npx playwright test`: dışarıda çalışan bir sunucuya karşı koşar, yerel sunucu başlatılmaz.
  - `PORT` ve `BASE_PATH` da değiştirilebilir.
  - İkisi de doğrulandı: `STATIC_DIR=.` ile ve elle başlatılan bir sunucuya `BASE_URL` ile `acilis.spec` 5/5 geçti.
- **CI:** `.github/workflows/test.yml`. Yalnızca `app-store` dalına push'ta ve `app-store`'a açılan PR'larda çalışır, main'e etkisi yok. Başarısız koşuda HTML raporu artefakt olarak yüklenir.
- Ayarlar: `playwright.config.mjs`. `trace: 'off'`, `serviceWorkers: 'block'`; yalnızca `pwa.spec` `'allow'` kullanır.

## Altyapı

| Yol | İçerik |
|---|---|
| `tests/helpers/fixtures.mjs` | Genişletilmiş `test`: ağ yönlendirme, sabit saat, `errors` (pageerror + console.error). Seçenekler: `cloud: 'fake' \| 'none'`, `cloudInit`, `fixedClock` |
| `tests/helpers/cloud-fake.js` | Firebase compat 10.12.2 taklidi (TEST-LISTESI §6.4-A). Kontrol yüzeyi `window.__fakeCloud`: `setPopupUser`, `failSignIn`, `signInAs`, `remoteSet`, `remoteDelete`, `emitError`, `setLatency`, `dump`, `log`. Başlangıç durumu `window.__FAKE_CLOUD_INIT__` ile verilir |
| `tests/helpers/app.mjs` | `openApp({idb, ls})`, `readIDB`, `pollIDB`, `getTrades`, `expectToast`, `answerDialogs`, form adımları, `cropAndApply`, `calcRows` |
| `tests/helpers/cloud.mjs` | `signInViaUi`, `openSyncMenu`, `dumpCloud` |
| `tests/fixtures/f1-basic.json` | F1 (5 işlem: BTC açık, ALTIN kademeli + kısmi açık, ETH win +50, SOL loss −20, XRP be) |
| `tests/fixtures/f2-legacy.json` | F2 eski şema (`strategy` string, `exitTime`, sayısal `emotion`) |
| `tests/fixtures/img-2000x1500.png` | Kırpma testleri için görsel |
| `tests/fixtures/vendor/` | Cropper.js 1.6.1 ve SheetJS 0.18.5 (npm paketlerinden, lisanslarıyla) |

**CDN kararı:** Bu ortamdan cdnjs ve www.gstatic.com'a erişilemiyor (proxy 403). Kartta "elle" işaretleme seçeneği vardı, ama gerek kalmadı. Aynı sürümler npm kayıt defterinden (`cropperjs@1.6.1`, `xlsx@0.18.5`) alındı ve `tests/fixtures/vendor/` altına kondu; testler cdnjs isteklerini bu kopyalarla karşılıyor. TEST-LISTESI §6.5 de zaten yerel kopya öneriyordu. Excel içeriği (TR-151) sayfadaki aynı SheetJS ile ayrıştırılıyor; ek npm bağımlılığı gerekmedi.

## Taban davranışla listedeki metin arasındaki farklar (yeni gözlemler)

Testler **bugünkü davranışı** sabitliyor, çünkü amaç Vite geçişinde değişikliği yakalamak. Aşağıdaki farklar hata olarak işaretlenmedi. Ürün kararı gerekiyorsa ayrı iş açılmalı.

1. **TR-001:** Boş veride başlıkta Net P&L `"+$0"` görünüyor (listede `"$0"`), çünkü `netPnl >= 0` için `+` ekleniyor.
2. **TR-035, TR-071:** Negatif P&L `"$-50.00"` / `"$-30.00"` biçiminde basılıyor (listede `"−$50.00"`). `recalcEntry` ve `recalcClose` işareti `$`'dan sonra koyuyor. Kart ve detay görünümü ise `-$` kullanıyor; biçim tutarsız.
3. **TR-050, 051, 060:** `toLocaleString()` yerel ayara bağlı. tr-TR'de `"$1.000"`, listede `"$1,000"`. Kullanıcının tarayıcı diline göre çıktı değişiyor. Vite'ta bu çağrı korunmalı ya da bilinçli olarak sabit bir yerel ayara bağlanmalı.
4. **TR-056 / G-03:** Listedeki adımlar hatayı tetiklemiyor (yukarıdaki nota bakın). TEST-LISTESI'nde düzeltilmeli.
5. **TR-160:** Listede "`tradelog_v3_backup` silinir" yazıyor. Gerçekte `resetAllData` önce `saveData()`'yı çağırıyor; asenkron IndexedDB yazımı bitince anahtar `"[]"` olarak yeniden yazılıyor. Zararsız, ama listedeki beklentiyle çelişiyor.

## Açık konular

1. **Taklit bulutlu P0'ların kalanı:** TR-191, 192, 193, 194, 195, 196, 198 (Dalga 2) henüz yok. Taklit bunlar için hazır (`remoteSet`, `remoteDelete`, `emitError`, `setLatency`). Bir sonraki kartta yazılabilir.
2. **Vendor kopyaları bayt düzeyinde doğrulanmadı:** cdnjs'e erişim olmadığından npm kopyası cdnjs dosyasıyla karşılaştırılamadı. Sürümler aynı; SHA-256 değerleri `tests/fixtures/vendor/README.md`'de. cdnjs'e erişimi olan biri bir kez karşılaştırmalı.
3. **CI iş akışı GitHub'da hiç koşmadı:** push yapılmadı. İlk `app-store` push'unda kontrol edilmeli. `npm ci` ve `playwright install --with-deps chromium` standart adımlar.
4. **Yalnızca masaüstü Chromium projesi var:** TEST-LISTESI §6.2'deki `mobile-chrome` (Pixel 7) ve `mobile-webkit` (iPhone 14) projeleri eklenmedi. Duman seti için şart değildi; TR-111, 171 ve 242 için gerekecek.
5. **TR-156 F3 yerine sentetik veriyle koşuyor:** Gerçek üretim kopyası (F3) yok. Test F1 ve iki küçük JPEG görselle koşuyor. TR-251 (altın değer dosyası) F3 gelince yazılmalı.
6. **Taklidin ilk anlık görüntüsü yalnızca `fromCache:false`:** TR-197'deki "önce önbellekten, sonra sunucudan" dalı için taklide bir `cacheFirst` seçeneği eklenmeli.
7. **G-02, G-06, G-07 ve diğer bilinen hatalar** (Dalga 3) henüz test edilmedi. Bu kartın kapsamı P0 ve acil düzeltilen beş hatayla sınırlıydı.

## Değiştirilmeyen dosyalar

`index.html`, `sw.js` ve `manifest.json`'a dokunulmadı. `git diff 6ea3620 -- index.html sw.js manifest.json` boş.

---

## Acil düzeltme sonrası (app-store, 2026-12-21)

Acil düzeltmeler app-store dalına alındıktan sonra takım `/home/user/tradejournal` (app-store) üzerinde yeniden koşturuldu. İlk sonuç **44 geçti / 8 kaldı**. Testler aşağıdaki gibi güncellendi; hiçbir test atlanmadı ya da zayıflatılmadı.

| Test | Önceki durum | Neden | Değişiklik |
|---|---|---|---|
| TR-037 [G-05] | `test.fail` → "Expected to fail, but passed" | 812264f düzeltti | `test.fail` kaldırıldı, beklenen değer aynı (`short`/`loss`/−50) |
| TR-056 [G-03] | aynı | db4d7cc düzeltti | `test.fail` kaldırıldı. Senaryo "kısmi çıkıştan önce kademe" sırasıyla kaldı ve düzeltilmiş kodda gerçekten geçiyor (beklenen `posSize` 2000) |
| TR-076 [G-01] | aynı | bda35a7 düzeltti | `test.fail` kaldırıldı (beklenen +100) |
| TR-088 [G-04] | aynı | 5af7961 düzeltti | `test.fail` kaldırıldı (beklenen 150/`win`) |
| TR-188 [G-19] | aynı | 83a7cd3 düzeltti | `test.fail` kaldırıldı (B hesabının bulutu boş kalıyor) |
| TR-185 | Kaldı: çıkıştan sonra 5 işlem bekleniyordu, 0 geldi | **Bilinçli davranış değişikliği** (83a7cd3): çıkışta görünüm temizleniyor, veri bulutta kalıyor | Yeni davranışa göre yeniden yazıldı (aşağıda) |
| TR-220, TR-221 | Kaldı: `tradelog-v2` bekleniyordu, `["tradelog-v3"]` geldi | 8e2fdd9: `sw.js` önbellek adı v2 → v3 | Beklenen önbellek adı `tradelog-v3` yapıldı. Başka bir neden yok: TR-221'in geri kalanı (çevrimdışı açılış, işlemlerin görünmesi, çevrimdışı ekleme) değişiklik yapılmadan geçti |

**TR-185'in yeni kontrolleri:**
- Çıkışta yalnızca çıkış onayı soruluyor. Bekleyen gönderilmemiş değişiklik olmadığı için ikinci uyarı ve yedek indirme yok.
- Düğme "☁ GİRİŞ" oluyor, menü gizleniyor, `unsub` kapanıyor.
- Görünüm ve IndexedDB boşalıyor. Başlık `0` gösteriyor, Journal'da "İşlem yok" görünüyor. `tradelog_sync_uid-A` siliniyor.
- Çıkıştan sonra buluta yazma olmuyor; hesabın bulutunda 5 doküman duruyor.
- Aynı hesapla tekrar girince 5 işlem aynı sırayla ve **çıkış öncesiyle derin eşit** (`_u` dahil) geri geliyor, IndexedDB'ye de yazılıyor.

**Sonuç:** 52 test, **52'si normal geçiyor**. Artık `test.fail` yok.

| Koşu | Sonuç | Süre |
|---|---|---|
| 1 | 52 passed | 19,2 sn |
| 2 | 52 passed | 19,7 sn |
| 3 | 52 passed | 20,0 sn |

`index.html`, `sw.js` ve `manifest.json` bu adımda değiştirilmedi.

**TEST-LISTESI güncellendi:**
- TR-056: hatayı gösteren adımlar yazıldı.
- TR-185: yeni çıkış davranışı ve gönderilemeyen değişiklik uyarısı eklendi.
- TR-220: önbellek adı `tradelog-v3` oldu.

**Açık:** Çıkışta "gönderilemeyen değişiklik → uyarı + JSON yedek" dalının testi henüz yok. Taklitte çevrimdışı ya da hata kipiyle yazılabilir (önerilen ad: TR-185b). Takımı 52'de tutmak için bu adımda eklenmedi.
