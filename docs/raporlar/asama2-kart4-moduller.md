# Aşama 2 — Kart 4: Durum deposu ve modüllere bölme

Dal: `app-store` · Tarih: 2026-12-23 · Plan: `asama1-vite-gecis-plani.md` §2, §2.1 · Önceki: `asama2-kart3-css-legacy-modul.md`

## Özet

- `src/legacy/app.js` (2 829 satır) **43 dosyaya** bölündü. `app.js` artık kod içermiyor: 42 satırlık ince bir geçiş dosyası; yalnızca 58 köprü fonksiyonunu modüllerinden yeniden dışa aktarıyor (`expose-globals.js` aynen çalışıyor).
- **Davranış değişmedi.** Otomatik denetimle, adım 2'den sonraki `app.js`'teki 137 üst düzey ifadenin her birinin metni yeni dosyalarda **birebir ve tam bir kez** var (yalnızca `export ` öneki eklendi). Gövdelerdeki tek fark adım 1'deki `x = v` → `setX(v)` (68 yer) ve adım 2'deki 4 `typeof` koruması.
- **Döngüsel import yok** (43 dosyada Tarjan SCC denetimi). ESLint 9 (`no-undef`, `no-import-assign`, `no-redeclare`): **0 hata**; 9 uyarı, hepsi önceden var olan ölü kod ya da gölgeleme (aşağıda).
- Her commit'te `npm test` **52/52**. Son durumda **3 kez üst üste 52/52** (24,0 s / 25,5 s / 24,8 s; `CI=1`, retries 0). `npm run build` uyarısız. `check:dist` geçiyor: çıktı yine **tek gömülü modül** (`dist/index.html`), ayrı chunk yok. TR-003 (konsol: `pageerror`/`error`/`warn`) temiz. Ek olarak `vite` dev sunucusuna karşı `acilis` + `journal` 11/11 geçti; satır içi işleyici denetçisi eksik ad bildirmedi.
- localStorage/IndexedDB anahtarları, Firestore yolu `users/{uid}/trades/{id}` ve `{data, u}` biçimi değişmedi. Firebase ayarına, `main`'e, Pages'e dokunulmadı; push yok.

## Commit'ler (push yok)

| Commit | İçerik |
|---|---|
| `765c072` | **Adım 1 — durum deposu.** `src/state/store.js`: `trades`, `cloud` ve modüller arası paylaşılan 18 değişken canlı bağ olarak; yeniden atamalar `setX()`; köprü getter'ları store'dan okuyor |
| `2aeb6a8` | **Adım 2 — `typeof` korumaları.** `saveData` → `requestCloudPush()` (`src/sync/push-hook.js` kaydı); `typeof cloud`, `typeof checkLiveRiskWarnings`, `typeof cropperInstance` kaldırıldı |
| `341c7be` | A: `lib/hash`, `config/firebase-config`, `storage/keys`, `ui/toast`, `features/images/compress` |
| `cb62339` | B: `storage/idb`, `storage/persist`, `storage/health` |
| `c5df7c6` | C: `features/analytics/*`, `features/review/review`, `features/discipline/*` |
| `aa88a5d` | D: `features/trades/list`, `features/export/*`, `storage/reset` |
| `c6d0c76` | E: `sync/firebase`, `sync/status`, `ui/sync-menu` |
| `a560c64` | F: `features/images/cropper`, `screenshots`, `capture` |
| `814b732` | G1: `ui/pages`, `features/trades/symbols`, `strategy`, `entry-form`, `inline-review`, `positions` |
| `abb8dba` | G2: `features/trades/detail`, `close`, `draft`, `save` |
| `ea6198c` | H: `ui/modals`, `ui/modal-history`, `ui/compact`, `init.js`; `app.js` ince geçiş dosyası |
| `2f81305` | **Adım 4:** `setEmotion`, `parsePnl`, `closeModal`, `popModalState` silindi |

(`3fbfb3b` arada koordinatörün BACKLOG commit'i; `docs/BACKLOG.md`'ye dokunulmadı.)

**Sıra hakkında:** Modüller yapraktan köke (topolojik sıra) ayrıldı. Böylece her ara commit'te taşınan modüller yalnızca önceden taşınmış modülleri import ediyor ve `legacy/app.js`'e geri bağımlılık oluşmuyor. Bu yüzden `sync/firebase` (E), bağımlı olduğu liste/istatistik/analiz/review/JSON yedek modüllerinden (C–D) sonra geldi. Kartta önerilen sıra "storage → sync → features" idi. Bölmeyi elle değil, kapsam farkında bir AST betiğiyle yaptım (acorn; betik repoda değil). Betik her fazda adım 2 sonrasındaki `app.js`'ten yeniden üretiyor ve metin eşitliğini denetliyor.

## Durum deposu (`src/state/store.js`)

- **Yöntem: canlı bağ + setter.** Değişkenler `export let` ile dışa aktarılıyor. Okuyan modüller `trades`, `selectedDir` … adlarını eskisi gibi kullanıyor; okuma kodu değişmedi. İçe aktarılan bağ yeniden atanamadığı için her atama `setX(v)` oldu (setter değeri döndürüyor, ifade anlamı aynı). Yerinde değişiklikler (`trades.push`, `trades.splice`, `cloud.user = …`) değişmedi.
- **Store'a giren değişkenler:** birden fazla modülün okuduğu ya da yazdığı her şey. Yalnızca tek modülün kullandığı durum o modülde kaldı: `cfOutcome`/`cfPnl`/`cfReview` (close), `currentFilter` (list), `reviewPeriod` (review), `cropTarget` (cropper), `lastImageTarget` (capture), `dbInstance`/`dbReady` (idb), `_pendingSaves` (persist), `selectedEmotion` (entry-form).
- **`trades`'in yeniden atamaları:** Kart 3 raporunda "4" yazıyordu. Gerçekte 5 fonksiyonda **6 yer** var: `cloudClearLocalView`, `cloudDropForeign`, `initStorage` ×2, `deleteTrade`, `resetAllData`. Hepsi `setTrades()` oldu.
- **Köprü:** `trades`, `cloud`, `screenshotData`, `closeScreenshotData` ve `cropperInstance` getter'ları doğrudan `store.js`'ten okuyor (salt okunur, Kart 3'teki gibi).

## `typeof` korumaları (adım 2)

| Yer | Önce | Sonra | Neden eşdeğer |
|---|---|---|---|
| `saveData` | `if (typeof cloudSchedulePush === 'function') cloudSchedulePush();` | `requestCloudPush();` | `sync/firebase.js` modül değerlendirilirken `registerCloudPush(cloudSchedulePush)` yapıyor. Bu, `init()`'ten ve ilk `saveData()`'dan önce gerçekleşiyor. Doğrudan import kullanılsaydı `persist ↔ firebase` döngüsü oluşurdu |
| `resetAllData` | `typeof cloud !== 'undefined' && cloud.user` | `cloud.user` | `cloud` store'dan import ediliyor ve her zaman tanımlı |
| `recalc` | `if (typeof checkLiveRiskWarnings === 'function') …` | koşulsuz çağrı (import) | Fonksiyon her zaman vardı |
| geri tuşu IIFE'si | `typeof cropperInstance !== 'undefined' && cropperInstance` | `cropperInstance` | Store'dan import ediliyor |

`typeof firebase === 'undefined'` (CDN globali, `cloudInit`) olduğu gibi kaldı.

## Döngülerden kaçınmak için yapılan yerleşimler (plandan sapmalar)

- `resetAllData` → **`storage/reset.js`**. `persist.js`'te kalsaydı `list → persist → list` döngüsü oluşurdu.
- `setSyncStatus` → **`sync/status.js`**. `sync-menu → firebase → sync-menu` döngüsü olmasın diye ayrıldı.
- `confirmChecklist` → **`features/trades/save.js`**. Bu fonksiyon `doSaveTrade`'i çağırıyor; checklist'te kalsaydı `save ↔ checklist` döngüsü oluşurdu.
- `sync/firebase.js` liste, istatistik, analiz, review ve JSON yedek modüllerini **doğrudan import ediyor**. Plandaki `cloudInit({ onRemoteChange })` geri çağrısı uygulanmadı. Gerekçe: döngü oluşmuyor ve geri çağrı, acil düzeltme fonksiyonlarının (`cloudClearLocalView`, `cloudDropForeign`) gövdesini değiştirmeyi gerektirirdi.
- `init` → `src/init.js` (planda `main.js`). `main.js` yalnızca sırayı kuruyor: import → `exposeGlobals()` → `init()`. `ui/modal-history.js` `main.js`'te yan etkisi için import ediliyor; hiçbir modül ondan ad almıyor.

## Acil düzeltme fonksiyonları — birebir kontrol

Kart 3'teki `app.js` ile metin karşılaştırması:

- **Tamamen aynı:** `cloudSignOut`, `recalcClose`, `recalcAddPosition`.
- **Tek fark durum yazımı:** `cloudDropForeign` ve `cloudClearLocalView` (`trades = …` → `setTrades(…)`), `recalcEntry` (`setEntryOutcome`/`setEntryPnl`), `setDir` (`setSelectedDir`), `confirmAddPosition` ve `openAddPositionModal` (`setActiveAddPositionId`).

Ayrıca `origin/main`'deki `index.html` betiklerinin 112 fonksiyonu, bu kartın başlangıç tabanıyla birebir aynı. Yani acil düzeltme (`812264f`, `db4d7cc`, `8e2fdd9`) ile `app-store` arasında kod sapması yok.

## Modül haritası (dosya → fonksiyonlar)

ᵈ = değişken/sabit · _italik_ = modül yüklenirken çalışan yan etki. Satır sayısı başlık yorumu ve import'lar dahil.

| Dosya | Satır | İçerik |
|---|---|---|
| `config/firebase-config.js` | 17 | `firebaseConfig`ᵈ |
| `features/analytics/analytics.js` | 74 | `updateAnalytics` |
| `features/analytics/charts.js` | 113 | `renderEquityCurve`, `renderQualityBreakdown`, `renderEmotionBreakdown` |
| `features/analytics/stats.js` | 20 | `updateStats` |
| `features/discipline/checklist.js` | 31 | `showChecklist`, `closeChecklist`, `toggleCheck` |
| `features/discipline/warnings.js` | 87 | `updateDisciplineWarnings`, `checkLiveRiskWarnings` |
| `features/export/excel.js` | 66 | `exportToExcel` |
| `features/export/json-backup.js` | 42 | `downloadJsonBackup`, `restoreJsonBackup` |
| `features/images/capture.js` | 120 | `feedImageToInput`, `captureScreenTo`, `pasteImageTo`, `isVisible`, `pickPasteTarget`, `enhanceImageDrops`, `IMG_TARGETS`ᵈ, `lastImageTarget`ᵈ, _paste dinleyicisi_ |
| `features/images/compress.js` | 21 | `shrinkImage` |
| `features/images/cropper.js` | 70 | `openCropModal`, `openCropModalForClose`, `_openCropper`, `confirmCrop`, `cancelCrop`, `cropTarget`ᵈ |
| `features/images/screenshots.js` | 44 | `handleScreenshot`, `handleCloseScreenshot`, `removeCloseScreenshot`, `removeScreenshot` |
| `features/review/review.js` | 145 | `setReviewPeriod`, `renderReview`, `reviewPeriod`ᵈ |
| `features/trades/close.js` | 152 | `openCloseModal`, `setReview`, `recalcClose`, `closeTrade`, `cfOutcome`ᵈ, `cfPnl`ᵈ, `cfReview`ᵈ |
| `features/trades/detail.js` | 281 | `showDetail`, `editTrade`, _IIFE_ |
| `features/trades/draft.js` | 119 | `saveDraft`, `loadDraft`, `applyDraft`, `discardDraft`, `attachDraftListeners` |
| `features/trades/entry-form.js` | 172 | `setTradeStatus`, `recalcEntry`, `setDir`, `setSetupQuality`, `toggleMistake`, `setPlan`, `recalc`, `selectedEmotion`ᵈ |
| `features/trades/inline-review.js` | 95 | `setInlineReview`, `toggleInlineMistake`, `handleInlineCloseScreenshot`, `removeInlineCloseScreenshot`, `resetInlineReview` |
| `features/trades/list.js` | 106 | `setFilter`, `renderTradeList`, `deleteTrade`, `currentFilter`ᵈ |
| `features/trades/positions.js` | 214 | `openAddPositionModal`, `recalcAddPosition`, `confirmAddPosition`, `closeAddPositionModal`, `openPartialCloseModal`, `recalcPartialClose`, `confirmPartialClose`, `closePartialCloseModal` |
| `features/trades/save.js` | 221 | `saveTrade`, `doSaveTrade`, `resetForm`, `confirmChecklist` |
| `features/trades/strategy.js` | 74 | `checkOtherStrategy`, `selectFibLevel`, `clearFibButtons`, `getFibLevel`, `setFibLevel`, `getSelectedStrategies`, `setSelectedStrategies` |
| `features/trades/symbols.js` | 43 | `onMarketChange`, `onSymbolPresetChange`, `SYMBOL_PRESETS`ᵈ |
| `init.js` | 33 | `init` |
| `legacy/app.js` | 43 | _58 köprü adını yeniden dışa aktarır_ |
| `legacy/expose-globals.js` | 67 | `exposeGlobals`, `checkInlineHandlers`, `FUNCTIONS`ᵈ, `STATE`ᵈ |
| `lib/hash.js` | 17 | `cyrb53`, `tradeHash`ᵈ |
| `main.js` | 21 | _exposeGlobals()_, _init()_ |
| `state/store.js` | 70 | Durum (canlı bağ)ᵈ: `trades`, `cloud`, `selectedDir`, `selectedTradeStatus`, `entryOutcome`, `entryPnl`, `selectedOutcome`, `selectedPlan`, `selectedSetupQuality`, `selectedMistakes`, `screenshotData`, `editingTradeId`, `activeCloseId`, `inlineReview`, `inlineMistakes`, `inlineCloseScreenshotData`, `cropperInstance`, `closeScreenshotData`, `activeAddPositionId`, `activePartialCloseId`; her biri için `setX(v)` (19 setter; `cloud` const, `inlineReview` → `setInlineReviewState`) |
| `storage/health.js` | 20 | `checkStorageHealth` |
| `storage/idb.js` | 73 | `openDB`, `dbLoadTrades`, `dbSaveTrades`, `initStorage`, `dbInstance`ᵈ, `dbReady`ᵈ |
| `storage/keys.js` | 16 | `DB_NAME`ᵈ, `DB_VERSION`ᵈ, `STORE_NAME`ᵈ, `DRAFT_KEY`ᵈ |
| `storage/persist.js` | 30 | `saveData`, `_pendingSaves`ᵈ |
| `storage/reset.js` | 23 | `resetAllData` |
| `sync/firebase.js` | 276 | `cloudSyncedKey`, `cloudLoadSynced`, `cloudSaveSynced`, `tradesCol`, `cloudInit`, `cloudSignIn`, `cloudClearLocalView`, `cloudSignOut`, `cloudDropForeign`, `cloudSubscribe`, `cloudSchedulePush`, `cloudSyncNow`, `fitTradeForCloud`, `cloudPush`, `CLOUD_MAX_BYTES`ᵈ, _registerCloudPush(cloudSchedulePush)_ |
| `sync/push-hook.js` | 15 | `registerCloudPush`, `requestCloudPush`, `pushHook`ᵈ |
| `sync/status.js` | 23 | `setSyncStatus` |
| `ui/compact.js` | 19 | `toggleCompact`, `loadCompactPref` |
| `ui/modal-history.js` | 76 | _IIFE_ |
| `ui/modals.js` | 50 | `closeAnyModal`, `attachHandleListeners` |
| `ui/pages.js` | 17 | `switchPage` |
| `ui/sync-menu.js` | 20 | `syncButtonClick`, _click dinleyicisi_ |
| `ui/toast.js` | 12 | `showToast` |

Bağımlılık yönü (özet): `state/store`, `lib`, `config`, `storage/keys`, `ui/toast` → `storage/*` → analiz/review/disiplin → liste/dışa aktarma/sıfırlama → `sync/*` → görseller → işlem özellikleri → `ui/modals`, `init` → `main`. Hiçbir modül `legacy/app.js`'i import etmiyor; onu yalnızca köprü kullanıyor.

## Boyut (`dist/index.html`, uygulamanın kendi dosyası)

| | ham | gzip -9 |
|---|---|---|
| Kart 3 sonu (`d601fec`) | 153 644 B | 38 514 B |
| Kart 4 sonu | 155 147 B | 39 208 B (+694 B) |

Artışın kaynağı modül sınırları: setter fonksiyonları ve Rolldown'ın modül başına ürettiği kapsam. Kullanılmayan 4 fonksiyon zaten Kart 3'te çıktıdan düşüyordu.

## Gördüğüm sorunlar (düzeltilmedi; kart kapsamı dışı)

1. **Testlerde port çakışması — önemli.** Test mühendisinin worktree'si (`/home/user/wt-dalga2`) aynı anda Playwright'ı aynı varsayılan port 4174'te çalıştırıyordu. Bir koşum `ERR_CONNECTION_REFUSED` ile 2 test kaybetti. `CI` tanımlı değilken `reuseExistingServer: true` olduğundan, testler **başka worktree'nin `dist/`'ine karşı** da koşabilir. Bu yüzden bütün doğrulamalarımı `PORT=4191 CI=1` ile yaptım. Adım 1 ve 2 commit'lerini temiz worktree'lerde `PORT=4192` ile yeniden koştum (52/52). Öneri: paralel çalışan her worktree'ye ayrı `PORT` verilsin ya da yerelde de `reuseExistingServer: false` kullanılsın.
2. **`activeCloseId` hiç okunmuyor.** 7 yerde yazılıyor, kapanış kimliğinin asıl kaynağı `window.CLOSE_ID`. Çift kaynak sürüyor; birleştirme ayrı bir kart olmalı.
3. **Ölü durum ve değişkenler (ESLint uyarıları):**
   - `selectedOutcome` yalnızca sıfırlanıyor, hiç okunmuyor.
   - `selectedEmotion` `setEmotion` silindikten sonra tamamen kullanılmıyor. Kart yalnızca 4 fonksiyonu sildirdiği için bırakıldı.
   - Kullanılmayan: `dbReady` (idb), `dirMovePct` (`recalcEntry`), `eMap` (`exportToExcel` ve `showDetail`).
   - Gölgeleme: `wr` (`updateAnalytics`), `f` (`enhanceImageDrops`); zararsız.
4. **Yorum ile kod uyuşmuyor:** `saveData` yorumu "first 50 trades" diyor, kod `slice(0, 100)` (localStorage yedeği 100 işlem).
5. `tests/hotfix/*.test.js` Kart 3'ten beri ham kaynağı sunduğu için çalışmıyor (değişmedi).

## Ofis kurallarına uyum

`main`, canlı site, Pages ve TWA'ya dokunulmadı; push yapılmadı. Gerçek Firestore kullanılmadı: testler sahte bulutla (`tests/helpers/cloud-fake.js`) ve dış istekler kesilerek koştu. Anahtarlar (`tradelog_v3`, `tradelog_v3_backup`, `tradelog_draft`, `tradelog_compact`, `tradelog_sync_{uid}`, `tradelog_db`/`trades`/`'all'`) ve veri şeması aynı; alan silinmedi ya da yeniden adlandırılmadı. Firebase ayarlarında değişiklik yok. CDN'ler HTML'de duruyor (npm'e geçiş Kart 5'te). `tests/smoke/*` ve `docs/BACKLOG.md` değiştirilmedi.

## Sonraki kartlar için notlar

- **K5 (CDN → npm):** `firebase`, `Cropper` ve `XLSX` globallerini yalnızca şu modüller kullanıyor: `sync/firebase.js`, `features/images/cropper.js`, `features/export/excel.js`. Import'lar bu üç dosyaya eklenecek.
- **K8 (kod bölme / SW):** Excel ve kırpma modülleri tembel yüklemeye hazır (yaprak modüller). `inlineEntryAssets`, ayrı chunk oluşunca bilerek hata verecek.
- **Köprünün kaldırılması:** `data-action` delegasyonuna geçildikçe `legacy/app.js`'teki yeniden dışa aktarma satırları modül modül silinebilir. Hedef: `app.js` ve `expose-globals.js` tamamen kalkacak.
