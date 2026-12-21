# Aşama 2 — Kart 3: CSS ayrımı + tek legacy modül + window köprüsü

Dal: `app-store` · Tarih: 2026-12-21 · Plan: `asama1-vite-gecis-plani.md` §1.5, §1.7, adım 2–3

## Özet

- Satır içi `<style>` (356 satır) **birebir** `src/styles/main.css`'e taşındı. Kaynak HTML'de yerine `<link rel="stylesheet" href="./src/styles/main.css">` geldi; baş bölümdeki sıra aynı (Cropper CSS'inden sonra). Plan §1.2'deki 9 dosyaya bölme K8'e kaldı, dosyanın başında bölüm listesi var.
- İki satır içi `<script>` bloğu **birebir** `src/legacy/app.js` ES modülünde birleşti. Eski bloklarla metin olarak karşılaştırıldı ve aynı çıktı. Tek fark, sondaki `init();` satırının `src/main.js`'e taşınması. Fonksiyon gövdelerine dokunulmadı; kullanılmayan 4 fonksiyon (`setEmotion`, `parsePnl`, `closeModal`, `popModalState`) kaynakta duruyor. Acil düzeltme kodları (`cloudSignOut`, `cloudDropForeign`, `cloudClearLocalView`, `recalcClose`, `recalcEntry`, `setDir`, `confirmAddPosition`) aynen korundu.
- `src/legacy/expose-globals.js` 58 fonksiyonu ve 5 durum değişkenini `window`'a açıyor (liste aşağıda).
- `npm run build` uyarısız. `dist/`'e karşı Playwright **52/52, 3 kez üst üste** (20,4 s / 20,0 s / 20,8 s; `CI=1`, retries 0).
- `dist/sw.js`, `dist/manifest.json` ve `dist/icons/*` kökteki dosyalarla aynı yolda ve bayt bayt aynı. Bunu `npm run check:dist` denetliyor; negatif test olarak bozulmuş `sw.js` ve eski HTML ile kırmızı verdiği görüldü.
- Kökteki `sw.js`, `manifest.json` ve `icons/` değişmedi. localStorage ve IndexedDB anahtarları, `sw.js` yolu, `tradelog-v3` önbellek adı ve manifest `id` aynı. `dist/index.html`'deki anahtar dizeleri de doğrulandı: `tradelog_v3_backup`, `tradelog_db`, `tradelog_draft`, `tradelog_compact`, `tradelog_sync_`.

> **Önemli — kaynak `index.html` artık derlenmeden çalışmaz.** Kart 3'ten itibaren `app-store`'daki kök `index.html` bir Vite girişi; uygulama yalnızca `dist/` üzerinden çalışıyor. GitHub Pages şu an `main`'den ham dosya yayınlıyor. Bu yüzden bu dalın `main`'e birleşmesi, Pages kaynağı Actions + `dist/` olarak değiştirildikten **sonra** olmalı (plan 10a → 10b). Bu dalda bu durum kabul edilebilir. `main` ve canlı etkilenmedi.

## Commit'ler (push yok)

| Commit | İçerik |
|---|---|
| `97bab9b` | Testler: TR-003 `console.warn` denetimi, TR-221 çevrimdışında stil denetimi. Eski HEAD'e karşı da geçiyor. |
| `7aca918` | CSS → `src/styles/main.css`; `vite-ignore`; `preserveSourceHtml` kaldırıldı, `inlineEntryAssets` eklendi; `check:dist`; `npm test` = build + denetim + Playwright (dist); CI |
| `91c4e07` | JS → `src/legacy/app.js` + `expose-globals.js` + `src/main.js`; `target: 'es2020'` |
| (bu commit) | `check:dist`'e modül denetimi + bu rapor |

## Mimari kararlar

1. **Manifest ve ikon bağlantıları: `vite-ignore`.** `public/` seçilmedi, çünkü kökteki dosyalar main'deki canlıyı besliyor. Vite 8, `vite-ignore` taşıyan etiketi işlemiyor ve özniteliği çıktıdan siliyor; `href="manifest.json"` ve `href="icons/icon-192.png"` aynen kalıyor (çıktıda yalnızca `" >"` önünde zararsız bir boşluk kalıyor). Kopyalama işini Kart 2'deki `copyRootFiles` sürdürüyor.
2. **Derlenen JS ve CSS `dist/index.html`'e gömülüyor (`inlineEntryAssets`).** Ölçerek karar verdim. `sw.js` değişmediği için yalnızca `./`, `./index.html` ve `./manifest.json`'ı önbelleğe alıyor. CSS ayrı `assets/*.css` olarak bırakıldığında ilk ziyaretten sonraki çevrimdışı açılışta stil dosyası 0 kuralla geliyordu (body arka planı şeffaftı). JS ayrı kalsaydı uygulama hiç açılmazdı. Gömmeyle `index.html` eskisi gibi kendi kendine yetiyor ve çevrimdışı davranış değişmiyor. Eklenti şu durumlarda derlemeyi **hata ile** durduruyor: gömülemeyen bir `assets/` çıktısı kalırsa, ya da kodda `</script` veya `</style` geçerse. Böylece ileride kod bölme yapılınca bu kararın yeniden ele alınması zorunlu oluyor.
3. **`init()` `main.js`'te.** Sıra şöyle: app.js'in üst düzey kodu (bulut nesnesi, belge dinleyicileri, dokunmatik ve geri tuşu IIFE'leri) → köprü → `init()`. Böylece init başladığında bütün globaller eskisi gibi hazır oluyor.
4. **Modül zamanlaması.** `<script type="module">` ertelenmiş çalışıyor (Vite gömülü betiği `<head>`'e koyuyor). Eski betikler `<body>` sonundaydı. İki durumda da DOM tamamen ayrıştırılmış ve head'deki eşzamanlı CDN betikleri (Cropper, XLSX, Firebase compat) yüklenmiş oluyor. Kodda `DOMContentLoaded` veya `onload` kullanan yer yok; SW kaydı head'deki küçük klasik betikte, `load` olayında aynen duruyor.
5. **Katı mod denetimi.** Birleşik kod ESLint 9 ile modül olarak tarandı: `no-undef`, `no-inner-declarations`, `no-invalid-this`, `no-global-assign`, `no-redeclare` → **0 bulgu**. `setTimeout('…')`, `eval` veya `new Function` yok. 112 üst düzey ad, `window`/`document`/`button`/`input` özellikleriyle çakışmıyor (tarayıcıda denetlendi). Bu yüzden klasik betikteki gölgeleme davranışı değişmiyor.
6. **`build.target: 'es2020'`.** Varsayılan hedefte küçültücü `&&=` ve `||=` (ES2021) üretiyordu. Kaynak en fazla ES2020 kullanıyor (`?.`), dolayısıyla tarayıcı tabanı sessizce yükselmesin diye hedef sabitlendi.
7. **`cssMinify: false`.** CSS çıktıda birebir kalıyor. Ekran görüntüsü karşılaştırmasında (F1 verisi; + Ekle, Journal, Analiz, Review, detay) küçültülmüş CSS ile yalnızca + Ekle'de 4 pikselde ±1 RGB fark çıktı. Ancak aynı bölge eski sürümde de koşudan koşuya oynuyor, yani kanıt kesin değil. Küçültme açılırsa kazanç ~0,8 KB gzip. Not: `7aca918` commit mesajındaki "piksel piksel aynı" ifadesi bu ölçümden önce yazıldı; doğru ifade yukarıdaki.
8. **JS küçültme açık (Vite varsayılanı).** Ağaç sallama, kullanılmayan 4 fonksiyonu **çıktıdan** düşürüyor; kaynakta duruyorlar. Modül içi adlar kısaltıldığı için kullanıcı konsolundaki yığın izleri okunaksız. Kaynak haritası (sourcemap) üretilmiyor.

## window köprüsü listesi (`src/legacy/expose-globals.js`)

**Fonksiyonlar (58).** 144 satır içi işleyicinin (134'ü statik HTML'de, 10'u JS şablonlarında) çağırdığı adların tamamı. Eski HTML'den yeniden çıkarıldı ve plan §1.7 ile birebir aynı:

```
applyDraft cancelCrop captureScreenTo checkOtherStrategy clearFibButtons closeAddPositionModal
closeChecklist closePartialCloseModal closeTrade cloudSignOut cloudSyncNow confirmAddPosition
confirmChecklist confirmCrop confirmPartialClose deleteTrade discardDraft downloadJsonBackup
editTrade exportToExcel handleCloseScreenshot handleInlineCloseScreenshot handleScreenshot
onMarketChange onSymbolPresetChange openAddPositionModal openCloseModal openCropModal
openCropModalForClose openPartialCloseModal pasteImageTo recalc recalcAddPosition recalcClose
recalcEntry recalcPartialClose removeCloseScreenshot removeInlineCloseScreenshot removeScreenshot
resetAllData restoreJsonBackup saveTrade selectFibLevel setDir setFilter setInlineReview setPlan
setReview setReviewPeriod setSetupQuality setTradeStatus showDetail switchPage syncButtonClick
toggleCheck toggleCompact toggleInlineMistake toggleMistake
```

**Durum (5, salt okunur getter, `Object.defineProperty`).** Değer ES modülü canlı bağından okunuyor, bu yüzden `trades`'in 4 yeniden ataması anında görünüyor:

| Ad | Neden |
|---|---|
| `screenshotData` | `onclick="if(screenshotData) openCropModal(screenshotData)"` |
| `closeScreenshotData` | `onclick="…if(closeScreenshotData) openCropModalForClose(closeScreenshotData)"` |
| `trades`, `cloud`, `cropperInstance` | Playwright testleri ve konsoldan hata ayıklama okuyor |

- **Setter yok.** Hiçbir satır içi işleyici bu değişkenlere atama yapmıyor (bütün `on*` değerleri tarandı). HTML'de değişiklik gerekmedi; plandaki `recrop*` sarmalayıcılarına da gerek kalmadı.
- **`window.CLOSE_ID` köprü gerektirmiyor.** Kod 8 yerin hepsinde onu açıkça `window.CLOSE_ID` diye okuyup yazıyor.
- `typeof cloud` ve `typeof cloudSchedulePush` korumaları köprü gerektirmiyor, çünkü aynı modülün içindeler.
- **Geliştirme denetçisi.** `vite` dev sunucusunda `load` sonrası `checkInlineHandlers()` çalışıyor: window'da eksik bir işleyici adı varsa `console.error` veriyor. Üretim derlemesinden tamamen çıkıyor (doğrulandı). Üretimde aynı denetimi TR-007 yapıyor.

## Test, CI ve betikler

- `npm test` = `vite build` → `check:dist` → `playwright test`. Playwright varsayılan olarak `STATIC_DIR=dist` ve port **4174** kullanıyor; eski bir kaynak sunucusu açık kalmışsa ona karşı yanlışlıkla koşulmasın diye. `test:dist` kaldırıldı (artık `test`). `test:smoke` de önce build ediyor.
- **CI** (`.github/workflows/test.yml`): kaynağa karşı test adımı ve `cmp index.html dist/index.html` kaldırıldı. Yerine build → `npm run check:dist` → Playwright (dist) geldi. `check:dist` şunları denetliyor:
  - `sw.js`, `manifest.json`, `icons/**` bayt bayt aynı, `icons/`'ta fazladan dosya yok;
  - manifest, ikon ve SW kaydı satırları aynen duruyor;
  - 6 CDN etiketi ve Google Fonts yerinde;
  - tek bir gömülü modül ve bir `<style>` var;
  - `vite-ignore`, `src/` ve `assets/` referansı ya da `dist/` kökünde beklenmeyen dosya yok.

  YAML ayrıştırıldı; CI gerçekte koşulmadı (push yok).
- **Konsol denetimi:** fixture artık `console.warn`'ları da topluyor. TR-003 (F1, bütün sekmeler, detay modalı) `pageerror`, `console.error` ve `console.warn` için boşluk bekliyor; Playwright'ın kendi "Service Worker registration blocked" uyarısı hariç tutuluyor. Taban ölçümünde eski sürümde de yalnızca bu uyarı vardı. Geçiyor.
- **TR-221** (çevrimdışı açılış) artık stillerin de uygulandığını denetliyor (`body` arka planı `rgb(10, 10, 15)`).
- Ek doğrulama: `vite` dev sunucusuna karşı `acilis` ve `journal` takımları 11/11 geçti, denetçi hata vermedi.

## İlk yük boyutu (uygulamanın kendi dosyası; CDN'ler değişmedi)

| | ham | gzip -9 |
|---|---|---|
| Önce: `index.html` (satır içi CSS + JS) | 193 973 B | 46 362 B |
| Sonra: `dist/index.html` (gömülü, JS küçültülmüş, CSS küçültülmemiş) | 153 644 B | **38 514 B** (Vite raporu: 38,56 kB) |

CDN yükü (Firebase compat ×3, Cropper, xlsx, Fonts) bu kartta aynı kaldı; o kalemlerin taşınması Kart 5'in işi.

## Riskler

- **Kaynak index.html ham haliyle çalışmıyor.** `main`'e birleştirme, Pages kaynağının Actions + `dist/`'e geçmesine bağlı. `tests/hotfix/*.test.js` (Playwright takımı dışında, kaynağı ham sunan eski betikler) bu yüzden artık çalışmaz; ya Kart 1 takımına taşınmalı ya da silinmeli.
- **Gömme geçici bir çözüm.** Kod bölme ya da tembel yükleme (Kart 4/5) başladığında `inlineEntryAssets` derlemeyi bilerek kıracak. O noktada `sw.js` önbellek listesi derlemeden üretilmeli (vite-plugin-pwa / injectManifest) ve `sw.js` değişikliği canlıya geçiş planıyla birlikte ele alınmalı.
- **Kullanıcı konsolundaki hatalar okunaksız.** Küçültülmüş adlar yüzünden kullanıcıların ilettiği konsol hatalarını okumak zorlaşıyor. Gerekirse `build.sourcemap: 'hidden'` eklenebilir.
- **Getter'lar salt okunur.** Bir test ya da konsol kodu `window.trades = …` yazarsa sessizce yok sayılır.
- **Firebase güvenliği.** `firebaseConfig` eskisi gibi düz metin olarak çıktıda (herkese açık web yapılandırması). Firestore, Auth ve kurallarla ilgili hiçbir şey değişmedi.

## Ofis kurallarına uyum teyidi (CEO kalıcı kuralları)

1. `main`'e, canlı siteye, Pages ayarına ve mevcut TWA'ya (`build-apk.yml`, canlı `icons/icon-512.png` yolu) dokunulmadı. Push yapılmadı.
2. Gerçek Firestore verisine dokunulmadı. Bütün testler tarayıcı içi sahte Firebase (`tests/helpers/cloud-fake.js`) ile ve dış istekleri keserek koştu.
3. Veri yapısı ile localStorage ve IndexedDB anahtarları aynı (`tradelog_v3`, `tradelog_v3_backup`, `tradelog_draft`, `tradelog_compact`, `tradelog_sync_{uid}`, `tradelog_db`/`trades`/`'all'`). Silinen ya da yeniden adlandırılan alan yok.
4. Firestore kuralları, App Check ve Auth ayarlarında değişiklik yok.
5. Mağaza paketi kapsam dışı; bu kart yalnızca web derlemesini etkiliyor.

## Sonraki kart (Kart 4: modüllere bölme) için notlar

- `app.js`'teki dışa aktarım listesi ve `expose-globals.js`'teki `FUNCTIONS`/`STATE` tek doğruluk kaynağı. Bir fonksiyon başka modüle taşındığında oradan export edilmeli. Denetçi ve TR-007 eksikleri yakalar.
- Bölmede kırılacak yerler (plan §1.5, §6.4):
  - `trades` yeniden atamaları → `setTrades()`;
  - `typeof cloud` / `typeof cloudSchedulePush` (bulut push sessizce durabilir) ve `typeof checkLiveRiskWarnings` / `typeof cropperInstance` → açık import ya da geri çağrı kaydı;
  - `activeCloseId` ile `window.CLOSE_ID` çift kaynağı.
- Kod bölme veya dinamik import eklenirse `inlineEntryAssets` hata verecek (bilerek). Önce SW önbellek stratejisi kararı gerekiyor.
- CSS'i 9 dosyaya bölme (K8): `cssMinify` o kartta görsel karşılaştırmayla açılabilir. Ekran görüntüsü betiğinde + Ekle'nin üst bandı koşudan koşuya ±1 RGB oynuyor; maske veya tolerans gerekir.
- `docs/BACKLOG.md`'deki ilgili satır bu kartta güncellenmedi (koordinatöre bırakıldı).
