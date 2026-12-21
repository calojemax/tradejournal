# Aşama 1 — TradeLog: tek dosyadan Vite derlemesine geçiş planı

> **Hazırlayan:** Mimari ve Web mühendisliği · **Tarih:** 2026-12-21 · **Dal:** `app-store` (main = canlı)
> **Kapsam:** Plan ve modül önerisi. Bu aşamada **kod taşınmadı**, paket kurulmadı, commit yapılmadı.
> **Etiketler:** **[Tahmin]** = mühendislik tahmini · **[Doğrulanamadı]** = bu oturumdan doğrulanamayan bilgi · **[Doğrulandı: npm]** = `npm view` ile 2026-12-21'de npm kayıt defterinden okundu (kurulum yapılmadı).

---

## 0. Yönetici özeti

- `index.html` 188 329 bayt, 3 843 satır: ~1,4 KB `<head>`, **~19 KB CSS** (25–382), **~49 KB HTML gövdesi** (383–1124), **~13 KB bulut JS'i** (script #1, 1125–1439), **~105 KB uygulama JS'i** (script #2, 1441–3841). Ek olarak 4,5 KB'lık base64 logo var.
- **112 adlandırılmış fonksiyon**, **~37 üst düzey `let/const` durum değişkeni**, gizli bir global olan **`window.CLOSE_ID`** (8 kullanım), **144 satır içi olay işleyici** (126 `onclick`, 11 `oninput`, 7 `onchange`) var. Bu işleyiciler **58 farklı global fonksiyona** ve doğrudan **2 global durum değişkenine** (`screenshotData`, `closeScreenshotData`) erişiyor.
- İki `<script>` bloğu, klasik betiklerin **ortak global sözcüksel kapsamına** dayanıyor. Örneğin bulut betiği, ikinci blokta tanımlı `trades`, `saveData`, `renderTradeList` ve `showToast`'u kullanıyor; `typeof cloud !== 'undefined'` gibi korumalar da var. ES modüllerine geçişte bu kapsam paylaşımı **en büyük kırılma kaynağı**. Çözüm adım adım geçmek: önce **tek bir "legacy" modül** + `window`'a açma, sonra **`state` deposu**, en son özellik modüllerine bölme.
- Birleştirilmiş JS, ES modülü olarak sözdizimi denetiminden geçti (`node --check`, katı mod). Statik taramada açıkta kalan (bildirilmemiş) bir atama bulunmadı. Bu yine de ESLint `no-undef` ile doğrulanmalı.
- **Önerim:** Tek bir derleme çıktısı (`base: './'`) üretelim. Pages ve Capacitor aynı `dist/`'i kullanır. Service worker elle yazılmış `public/sw.js` olarak **aynı URL'de** kalır, Capacitor'da çalışma anında kayıt dışı kalır. Pages dağıtımı **GitHub Actions** ile yapılır ve geçiş önce main'de "içerik değiştirmeyen" bir dağıtım adımıyla güvenceye alınır.
- **Canlı sistem için kritik koşullar:** URL'ler (`/tradejournal/`, `/tradejournal/sw.js`, `/tradejournal/icons/icon-512.png`) değişmemeli. localStorage ve IndexedDB anahtarları birebir korunmalı. Pages kaynağı Actions'a geçmeden Vite kaynağı main'e **birleştirilmemeli**.

---

## 1. Mevcut yapının haritası

### 1.1 `<head>` ve harici bağımlılıklar (satır 1–24)

| Satır | Öğe | Not |
|---|---|---|
| 9 | `<link rel="manifest" href="manifest.json">` | göreli yol, Pages alt yolunda doğru çözülüyor |
| 12 | `apple-touch-icon` → `icons/icon-192.png` | |
| 13–17 | satır içi SW kaydı: `navigator.serviceWorker.register('sw.js')` | kapsam `/tradejournal/` |
| 18 | Google Fonts: Space Mono 400/700, Syne 400–800 | Türkçe karakterler için latin-ext gerekiyor |
| 19–20 | Cropper.js 1.6.1 JS+CSS (cdnjs) | global `Cropper`, 1 kullanım (`_openCropper`) |
| 21 | SheetJS xlsx 0.18.5 full (cdnjs) | global `XLSX`, yalnızca **yazma**: `utils.book_new/json_to_sheet/...`, `writeFile` |
| 22–24 | Firebase 10.12.2 compat: app, auth, firestore (gstatic) | global `firebase` |

Tüm CDN betikleri **senkron** ve render'ı engelliyor. Bugün xlsx (~900 KB [Tahmin]) ilk açılışta indiriliyor, ancak yalnızca Excel düğmesinde kullanılıyor.

### 1.2 CSS bölümleri (satır 25–382, ~19 KB)

| Satır | Bölüm | Hedef dosya |
|---|---|---|
| 26–38 | `:root` renk değişkenleri (`--bg`, `--accent`, `--green` …) | `styles/tokens.css` |
| 40–57 | reset, `body` (max-width 430px), `body::before` gürültü SVG'si | `styles/base.css` |
| 59–83 | `.header`, `.logo`, `.btn-export`, `.shot-toolbar/.shot-btn`, `.sync-menu-btn` | `styles/layout.css` |
| 85–96 | `.fib-btn` | `styles/form.css` |
| 98–104 | `.stats-bar`, `.stat*`, `.pos/.neg/.open-col` | `styles/layout.css` |
| 106–120 | `.tabs/.tab`, `.content`, `.page` | `styles/layout.css` |
| 121–163 | `/* FORM */`, `/* Checkbox override */`, `/* CALC BOX */` | `styles/form.css` |
| 164–230 | `/* TOGGLES */` | `styles/toggles.css` |
| 231–279 | `/* TRADE LIST */` | `styles/trade-list.css` |
| 280–302 | `/* COMPACT VIEW */` | `styles/trade-list.css` |
| 303–317 | `/* ANALYTICS */` | `styles/analytics.css` |
| 318–340 | `/* MODAL */` (+ `.detail-row`, `.section-sep`) | `styles/modal.css` |
| 341–353 | `/* CLOSE FORM */`, `.btn-confirm-close` | `styles/modal.css` |
| 354–381 | `/* TOAST */`, sayı input reset, `.mistake-item*` | `styles/components.css` |

HTML içinde ayrıca çok sayıda satır içi `style="..."` var (ör. `#sync-menu`, 1115). Aşama 1'de bunlara dokunulmuyor.

### 1.3 Sayfa ve modal listesi (HTML 383–1124)

| Satır | Öğe | Kimlik | Açan / kapatan fonksiyonlar |
|---|---|---|---|
| 386–409 | Başlık + istatistik çubuğu | `#sync-btn`, `#stat-total/wr/pnl` | `syncButtonClick`, `resetAllData`, `exportToExcel`, `updateStats` |
| 411–416 | Sekmeler (4) | `.tab` | `switchPage('add'/'journal'/'analytics'/'review', this)` |
| 421–776 | **Sayfa: + Ekle** | `#page-add` | form, auto calc (~487), fib/strateji, screenshot (608–619), **satır içi kapanış incelemesi** (~652–775) |
| 777–791 | **Sayfa: Journal** | `#page-journal`, `#trade-list`, `#compact-toggle` | `setFilter`, `renderTradeList`, `toggleCompact` |
| 792–855 | **Sayfa: Analiz** | `#page-analytics`, `#a-*`, `#equity-curve`, `#quality-/emotion-/strategy-/symbol-breakdown` | `updateAnalytics`, `renderEquityCurve`, `render*Breakdown` |
| 856–865 | **Sayfa: Review** | `#page-review`, `#review-period-tabs`, `#review-content` | `setReviewPeriod`, `renderReview` |
| 867–1009 | **Modal: Detay + Kapanış formu** | `#modal-overlay`, `#modal-title`, `#modal-body`, `cf-*` | `showDetail`, `openCloseModal`, `closeTrade`, `closeAnyModal` (`closeModal` tanımlı ama hiç çağrılmıyor) |
| 1010–1042 | **Modal: Pre-trade checklist** | `#checklist-modal` | `showChecklist`, `confirmChecklist`, `closeChecklist` |
| 1044–1069 | **Modal: Kademe ekle** | `#add-position-modal` | `openAddPositionModal`, `confirmAddPosition`, `closeAddPositionModal` |
| 1070–1099 | **Modal: Kısmi çıkış** | `#partial-close-modal` | `openPartialCloseModal`, `confirmPartialClose`, `closePartialCloseModal` |
| 1100–1112 | **Modal: Kırpma** (`style.display` ile açılıyor, `.open` sınıfı kullanılmıyor) | `#crop-modal`, `#crop-image` | `_openCropper`, `confirmCrop`, `cancelCrop` |
| 1113 | Toast | `#toast` | `showToast` |
| 1115–1123 | Senkron menüsü (açılır) | `#sync-menu`, `#json-restore-input` | `syncButtonClick`, `cloudSyncNow`, `downloadJsonBackup`, `restoreJsonBackup`, `cloudSignOut` |

Dinamik olarak bir de **taslak banner'ı** (`#draft-banner`, `loadDraft` içinde oluşturuluyor) ve ekran görüntüsü araç çubukları (`enhanceImageDrops`) eklenir.

### 1.4 JS bölümleri

**Script #1 — bulut (1125–1439)**

| Satır | Bölüm | Fonksiyonlar |
|---|---|---|
| 1131–1173 | yapılandırma, `cloud` nesnesi, hash | `cyrb53`, `tradeHash` (ok fonksiyon), `cloudSyncedKey`, `cloudLoadSynced`, `cloudSaveSynced`, `tradesCol` |
| 1175–1205 | UI | `setSyncStatus`, `syncButtonClick`, belge düzeyinde tıklama dinleyicisi (menüyü kapatır) |
| 1206–1253 | AUTH | `cloudInit`, `cloudSignIn` (popup → redirect yedeği), `cloudSignOut` |
| 1254–1319 | PULL | `cloudSubscribe` (onSnapshot, hash ile çakışma çözümü) |
| 1320–1406 | PUSH | `cloudSchedulePush`, `cloudSyncNow`, `shrinkImage`, `fitTradeForCloud`, `cloudPush` |
| 1407–1438 | JSON yedek | `downloadJsonBackup`, `restoreJsonBackup` |

**Script #2 — uygulama (1441–3841)**

| Satır | Bölüm (orijinal başlık) | Fonksiyonlar |
|---|---|---|
| 1444–1514 | INDEXEDDB STORAGE LAYER | `openDB`, `dbLoadTrades`, `dbSaveTrades`, `initStorage` |
| 1516–1527 | form durumu | (değişkenler) |
| 1528–1566 | SYMBOL PRESETS | `onMarketChange`, `onSymbolPresetChange` |
| 1567–1662 | INLINE CLOSE REVIEW | `setInlineReview`, `toggleInlineMistake`, `handleInlineCloseScreenshot`, `removeInlineCloseScreenshot`, `resetInlineReview` |
| 1663–1772 | TASLAK OTOMATİK KAYIT | `saveDraft`, `loadDraft`, `applyDraft`, `discardDraft`, `attachDraftListeners` |
| 1773–1814 | başlatma / gezinme | `init`, `checkStorageHealth`, `switchPage` |
| 1815–1986 | strateji, fib, toggle'lar | `checkOtherStrategy`, `selectFibLevel`, `clearFibButtons`, `getFibLevel`, `setFibLevel`, `getSelectedStrategies`, `setSelectedStrategies`, `setTradeStatus`, `recalcEntry`, `setDir`, `setEmotion`, `setSetupQuality`, `toggleMistake` |
| 1987–2052 | screenshot + kırpma | `handleScreenshot`, `openCropModal`, `openCropModalForClose`, `_openCropper`, `confirmCrop` |
| 2053–2210 | EKRAN GÖRÜNTÜSÜ (yakala / yapıştır / sürükle) | `feedImageToInput`, `captureScreenTo`, `pasteImageTo`, `isVisible`, `pickPasteTarget`, `enhanceImageDrops`, `cancelCrop`, `handleCloseScreenshot`, `removeCloseScreenshot`, `removeScreenshot`, `setPlan` |
| 2211–2263 | AUTO CALC | `recalc` |
| 2264–2451 | SAVE | `saveTrade`, `doSaveTrade`, `resetForm` |
| 2452–2534 | ADD POSITION (KADEME) | `openAddPositionModal`, `recalcAddPosition`, `confirmAddPosition`, `closeAddPositionModal` |
| 2535–2778 | PARTIAL CLOSE + CLOSE | `openPartialCloseModal`, `recalcPartialClose`, `confirmPartialClose`, `closePartialCloseModal`, `openCloseModal`, `setReview`, `recalcClose`, `parsePnl`, `closeTrade` |
| 2779–3147 | RENDER | `setFilter`, `renderTradeList`, `showDetail`, `closeModal`, `editTrade`, `deleteTrade` |
| 3148–3230 | STATS / ANALYTICS | `updateStats`, `updateAnalytics` |
| 3231–3334 | EXCEL + veri | `exportToExcel`, `resetAllData`, `saveData`, `showToast` |
| 3335–3379 | MODAL HANDLE & SWIPE | `closeAnyModal`, `attachHandleListeners` |
| 3380–3499 | CHECKLIST + DISCIPLINE | `showChecklist`, `closeChecklist`, `toggleCheck`, `confirmChecklist`, `updateDisciplineWarnings`, `checkLiveRiskWarnings` |
| 3500–3607 | EQUITY / QUALITY / EMOTION | `renderEquityCurve`, `renderQualityBreakdown`, `renderEmotionBreakdown` |
| 3608–3623 | COMPACT VIEW | `toggleCompact`, `loadCompactPref` |
| 3624–3763 | REVIEW | `setReviewPeriod`, `renderReview` |
| 3765–3837 | geri tuşu IIFE'si (MutationObserver + popstate) | `pushModalState`, `popModalState` (IIFE içinde) |
| 3839 | `init();` | |

**Ölü kod adayları** (tanımı dışında hiç referans yok): `setEmotion`, `parsePnl`, `closeModal`, `popModalState`. Bunlar taşınırken korunur, silme ayrı bir commit olur.

### 1.5 Global durum değişkenleri

| Grup | Değişkenler (satır) | Önerilen `state` alanı |
|---|---|---|
| Veri | `trades` (1444; **yeniden atanıyor**: 1499, 1505, 3142, 3294) | `state.trades` |
| Bulut | `firebaseConfig` (1131), `cloud` (1140), `CLOUD_MAX_BYTES` (1147) | `sync/firebase.js` modül içi |
| IDB | `DB_NAME`, `DB_VERSION`, `STORE_NAME` (1447–1449), `dbInstance`, `dbReady` (1450–1451) | `storage/idb.js` modül içi |
| Giriş formu | `selectedDir`, `selectedTradeStatus`, `entryOutcome`, `entryPnl`, `selectedOutcome`, `selectedEmotion`, `selectedPlan`, `selectedSetupQuality`, `selectedMistakes`, `screenshotData` (1516–1525) | `state.form.*` |
| Liste | `currentFilter` (1526) | `state.ui.filter` |
| Kapanış modalı | `cfOutcome`, `cfPnl`, `cfReview`, `activeCloseId`, `editingTradeId` (1567–1571), **`window.CLOSE_ID`** (2645, 2671, 2685, 2743, 2867, 3008, 3347, 3834) | `state.close.*` (`activeCloseId` ile `CLOSE_ID` birleştirilmeli: Aşama 2) |
| Satır içi inceleme | `inlineReview`, `inlineMistakes`, `inlineCloseScreenshotData` (1574–1576) | `state.inline.*` |
| Görsel | `cropperInstance`, `closeScreenshotData`, `cropTarget` (1997–1999), `lastImageTarget` (2061) | `features/images` modül içi + `state.form.closeScreenshot` |
| Pozisyon | `activeAddPositionId` (2454), `activePartialCloseId` (2536) | `state.positions.*` |
| Diğer | `_pendingSaves` (3306), `reviewPeriod` (3625) | `storage/persist.js`, `state.ui.reviewPeriod` |
| Sabitler | `SYMBOL_PRESETS` (1529), `DRAFT_KEY` (1664), `IMG_TARGETS` (2056) | ilgili modül |

**Betikler arası örtük bağımlılıklar** (modüle geçişte açıkça import edilmeli):
- Script #1 → script #2'deki `trades`, `saveData`, `renderTradeList`, `updateStats`, `showToast`.
- Script #2 → script #1'deki `cloud`, `cloudSchedulePush`, `cloudInit`. Bunlar `typeof` korumalıdır: 3292 ve 3322 satırları.
- `typeof checkLiveRiskWarnings === 'function'` (2261) ve `typeof cropperInstance !== 'undefined'` (3824) aynı betik içinde.

### 1.6 Kalıcı anahtarlar: **birebir korunmalı**

| Depo | Anahtar | Kullanan |
|---|---|---|
| IndexedDB | veritabanı `tradelog_db`, sürüm `1`, store `trades`, kayıt anahtarı `'all'` | `openDB`, `dbLoadTrades`, `dbSaveTrades` |
| localStorage | `tradelog_v3` (eski veri, geçiş kaynağı) | `initStorage`, `resetAllData` |
| localStorage | `tradelog_v3_backup` (ilk 100 trade, görselsiz) | `saveData`, `resetAllData` |
| localStorage | `tradelog_draft` (`DRAFT_KEY`) | taslak fonksiyonları |
| localStorage | `tradelog_compact` | `toggleCompact`, `loadCompactPref` |
| localStorage | `tradelog_sync_{uid}` | `cloudLoadSynced`, `cloudSaveSynced` |
| Cache Storage | `tradelog-v2` | `sw.js` |
| Firestore | `users/{uid}/trades/{tradeId}` → `{ data: JSON-string, u }` | bulut fonksiyonları |

Veri **origin'e bağlıdır** (`https://calojemax.github.io`). Yol aynı kaldığı sürece Vite geçişi veriyi etkilemez. **Capacitor'un origin'i farklıdır** (`https://localhost` veya `capacitor://localhost`), bu yüzden uygulama içinde yerel veri boş başlar. Veriyi oraya taşımanın yolu bulut senkronu veya JSON yedeğidir (bkz. §7).

### 1.7 Satır içi işleyiciler ve `window`'a açma stratejisi

**Sayım:** 144 işleyici. 134'ü statik HTML'de, 10'u JS şablon dizelerinde:
- `loadDraft` (`applyDraft`, `discardDraft`)
- `enhanceImageDrops` (`captureScreenTo`, `pasteImageTo`)
- `renderTradeList` (`showDetail`, `editTrade`, `deleteTrade`, `openAddPositionModal`, `openPartialCloseModal`, `openCloseModal`)

Bu işleyicilerin çağırdığı **58 global fonksiyon:**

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

En sık kullanılanlar: `checkOtherStrategy` ×16, `toggleMistake` ×12, `toggleInlineMistake` ×12, `setReview` ×9, `setInlineReview` ×9, `selectFibLevel` ×8, `setFilter` ×7.

**Durum değişkenine doğrudan erişen işleyiciler.** Bunlar `window`'a fonksiyon açarak çözülmez:
- `onclick="if(screenshotData) openCropModal(screenshotData)"`
- `onclick="event.stopPropagation();if(closeScreenshotData) openCropModalForClose(closeScreenshotData)"`

Bu iki işleyici `recropEntryScreenshot()` ve `recropCloseScreenshot(event)` sarmalayıcılarıyla değiştirilecek. Bu, HTML'de yapılacak tek zorunlu değişiklik.

**Strateji (iki aşamalı):**
1. **Aşama 1, köprü.** `src/legacy/expose-globals.js` tek yerde `Object.assign(window, { applyDraft, cancelCrop, … })` yapar. Liste yukarıdaki 58 fonksiyon + 2 sarmalayıcıdır. `this` ve `event` argümanları aynen çalışır. **Geliştirme modunda bir handler denetçisi** çalışır: `[onclick],[onchange],[oninput]` öğelerinin ilk tanımlayıcısı `window` üzerinde yoksa konsola hata basar. Bu denetçi, bölme sırasında unutulan export'ları anında yakalar. `cloudSignIn` işleyicide yok (`syncButtonClick` içinden çağrılıyor), bu yüzden açılmasına gerek yok.
2. **Aşama 2, kalıcı çözüm.** İşleyiciler modül modül `data-action="setFilter" data-arg="win"` biçimine ve `ui/actions.js` içindeki **tek bir delegasyon dinleyicisine** dönüştürülür. Bir modül tamamen dönüştüğünde fonksiyonları `expose-globals` listesinden düşer. Hedef `window` üzerinde 0 fonksiyon. Bu, ileride CSP'de `unsafe-inline`'ı kaldırmanın da ön koşulu.

---

## 2. Önerilen dizin yapısı

```
tradejournal/
├─ index.html                  ← Vite giriş şablonu (HTML gövdesi aynen; CSS/JS çıkarılmış)
├─ vite.config.js
├─ package.json / package-lock.json
├─ .env.example                ← VITE_FIREBASE_* anahtar adları
├─ .env.production             ← herkese açık Firebase web yapılandırması (gizli değil, bkz. §4.5)
├─ vendor/xlsx-<sürüm>.tgz     ← SheetJS resmi tarball'ı, repoda sabitlenmiş (bkz. §3.3)
├─ public/                     ← değiştirilmeden kopyalanır, URL'ler korunur
│  ├─ sw.js
│  ├─ manifest.json
│  └─ icons/icon-{72,96,128,192,512}.png
├─ src/
│  ├─ main.js                  ← CSS/font importları, init(), SW kaydı
│  ├─ legacy/
│  │  ├─ app.js                ← (geçici) iki script bloğunun birebir birleşimi
│  │  └─ expose-globals.js     ← window köprüsü + geliştirme denetçisi
│  ├─ config/firebase-config.js
│  ├─ lib/hash.js              ← cyrb53, tradeHash
│  ├─ state/store.js           ← state nesnesi + setTrades()
│  ├─ storage/  keys.js · idb.js · persist.js · health.js
│  ├─ sync/     firebase.js
│  ├─ features/
│  │  ├─ trades/    symbols.js · entry-form.js · strategy.js · inline-review.js · draft.js
│  │  │             save.js · positions.js · close.js · list.js · detail.js
│  │  ├─ discipline/ checklist.js · warnings.js
│  │  ├─ images/    compress.js · cropper.js · capture.js · screenshots.js
│  │  ├─ analytics/ stats.js · analytics.js · charts.js
│  │  ├─ review/    review.js
│  │  └─ export/    excel.js · json-backup.js
│  ├─ ui/  toast.js · pages.js · modals.js · modal-history.js · sync-menu.js · compact.js · actions.js
│  └─ styles/ main.css (@import'lar) · tokens.css · base.css · layout.css · form.css
│             toggles.css · trade-list.css · analytics.css · modal.css · components.css
├─ docs/raporlar/
└─ .github/workflows/ build-apk.yml (mevcut) · ci.yml (yeni) · deploy-pages.yml (yeni)
```

### 2.1 Modül → sorumluluk → mevcut fonksiyonlar

| Modül | Sorumluluk | Alacağı mevcut fonksiyonlar / değişkenler |
|---|---|---|
| `src/main.js` | Giriş: stiller, fontlar, başlatma sırası, SW kaydı | `init` (1773), `<head>`'deki SW kayıt betiği (13–17) |
| `legacy/expose-globals.js` | Satır içi işleyiciler için `window` köprüsü | §1.7'deki 58 ad + `recropEntryScreenshot`, `recropCloseScreenshot` |
| `config/firebase-config.js` | `import.meta.env.VITE_FIREBASE_*` → nesne | `firebaseConfig` (1131) |
| `lib/hash.js` | Saf yardımcılar | `cyrb53`, `tradeHash` |
| `state/store.js` | Tek durum kaynağı; `trades` yeniden atamalarını `setTrades()` ile yapar | `trades`, §1.5'teki form/kapanış/satır içi/pozisyon/UI değişkenleri, `window.CLOSE_ID` |
| `storage/keys.js` | Tüm anahtar sabitleri (§1.6) | `DB_NAME`, `DB_VERSION`, `STORE_NAME`, `DRAFT_KEY`, `'tradelog_v3'`, `'tradelog_v3_backup'`, `'tradelog_compact'`, `cloudSyncedKey` öneki |
| `storage/idb.js` | IndexedDB erişimi ve localStorage geçişi | `openDB`, `dbLoadTrades`, `dbSaveTrades`, `initStorage` |
| `storage/persist.js` | Kaydet / sıfırla, bulut push tetikleme | `saveData`, `_pendingSaves`, `resetAllData` |
| `storage/health.js` | Depolama sağlık uyarısı | `checkStorageHealth` |
| `sync/firebase.js` | Auth, Firestore pull/push, senkron hash'leri | `cloud`, `CLOUD_MAX_BYTES`, `cloudSyncedKey`, `cloudLoadSynced`, `cloudSaveSynced`, `tradesCol`, `cloudInit`, `cloudSignIn`, `cloudSignOut`, `cloudSubscribe`, `cloudSchedulePush`, `cloudSyncNow`, `fitTradeForCloud`, `cloudPush` |
| `ui/sync-menu.js` | Senkron düğmesi ve menü durumu | `setSyncStatus`, `syncButtonClick`, menüyü dışarı tıklamada kapatan dinleyici (1199) |
| `features/trades/symbols.js` | Piyasa/sembol ön ayarları | `SYMBOL_PRESETS`, `onMarketChange`, `onSymbolPresetChange` |
| `features/trades/strategy.js` | Strateji ve fib seçimi | `checkOtherStrategy`, `selectFibLevel`, `clearFibButtons`, `getFibLevel`, `setFibLevel`, `getSelectedStrategies`, `setSelectedStrategies` |
| `features/trades/entry-form.js` | Giriş formu toggle'ları ve hesap | `setTradeStatus`, `recalcEntry`, `setDir`, `setEmotion` (ölü), `setSetupQuality`, `toggleMistake`, `setPlan`, `recalc` |
| `features/trades/inline-review.js` | KAPALI seçiliyken formdaki inceleme | `setInlineReview`, `toggleInlineMistake`, `handleInlineCloseScreenshot`, `removeInlineCloseScreenshot`, `resetInlineReview` |
| `features/trades/draft.js` | Taslak otomatik kaydı | `saveDraft`, `loadDraft`, `applyDraft`, `discardDraft`, `attachDraftListeners` |
| `features/trades/save.js` | Kayıt ve düzenleme kaydı | `saveTrade`, `doSaveTrade`, `resetForm` |
| `features/trades/positions.js` | Kademe ve kısmi çıkış modalları | `openAddPositionModal`, `recalcAddPosition`, `confirmAddPosition`, `closeAddPositionModal`, `openPartialCloseModal`, `recalcPartialClose`, `confirmPartialClose`, `closePartialCloseModal` |
| `features/trades/close.js` | Kapanış formu | `openCloseModal`, `setReview`, `recalcClose`, `parsePnl` (ölü), `closeTrade` |
| `features/trades/list.js` | Journal listesi ve filtre | `setFilter`, `renderTradeList`, `deleteTrade` |
| `features/trades/detail.js` | Detay modalı ve düzenlemeye geçiş | `showDetail`, `closeModal` (ölü), `editTrade` |
| `features/discipline/checklist.js` | Pre-trade checklist | `showChecklist`, `closeChecklist`, `toggleCheck`, `confirmChecklist` |
| `features/discipline/warnings.js` | Disiplin ve canlı risk uyarıları | `updateDisciplineWarnings`, `checkLiveRiskWarnings` |
| `features/images/compress.js` | Görsel küçültme (tek kaynak) | `shrinkImage` (bulut tarafından da kullanılıyor); `handleInlineCloseScreenshot` içindeki yinelenen canvas sıkıştırması buraya çekilir (Aşama 2) |
| `features/images/cropper.js` | Kırpma modalı, **Cropper'ı tembel yükler** | `cropperInstance`, `cropTarget`, `openCropModal`, `openCropModalForClose`, `_openCropper`, `confirmCrop`, `cancelCrop`, + yeni `recrop*` sarmalayıcıları |
| `features/images/capture.js` | Ekran yakalama, yapıştırma, sürükle-bırak | `IMG_TARGETS`, `lastImageTarget`, `feedImageToInput`, `captureScreenTo`, `pasteImageTo`, `isVisible`, `pickPasteTarget`, `enhanceImageDrops` |
| `features/images/screenshots.js` | Giriş ve kapanış screenshot alanları | `handleScreenshot`, `handleCloseScreenshot`, `removeCloseScreenshot`, `removeScreenshot` |
| `features/analytics/stats.js` | Başlık istatistikleri | `updateStats` |
| `features/analytics/analytics.js` | Analiz sayfası | `updateAnalytics` |
| `features/analytics/charts.js` | Grafik ve kırılımlar | `renderEquityCurve`, `renderQualityBreakdown`, `renderEmotionBreakdown` |
| `features/review/review.js` | Haftalık, aylık ve tümü incelemesi | `reviewPeriod`, `setReviewPeriod`, `renderReview` |
| `features/export/excel.js` | **xlsx'i tembel yükleyerek** Excel üretir | `exportToExcel` |
| `features/export/json-backup.js` | JSON yedek indir / geri yükle | `downloadJsonBackup`, `restoreJsonBackup` |
| `ui/toast.js` | Bildirim | `showToast` |
| `ui/pages.js` | Sekme gezinmesi | `switchPage` |
| `ui/modals.js` | Ortak modal kapatma ve kaydırarak kapatma | `closeAnyModal`, `attachHandleListeners` |
| `ui/modal-history.js` | Geri tuşu → modal kapatma | 3765–3837 IIFE: `pushModalState`, `popModalState` (ölü), MutationObserver ve `popstate` |
| `ui/compact.js` | Kompakt görünüm tercihi | `toggleCompact`, `loadCompactPref` |
| `ui/actions.js` (Aşama 2) | `data-action` delegasyonu | — |

Kapsama: 112 fonksiyonun tamamı ve `tradeHash` bir modüle atandı. `init` sırası korunur: `initStorage → renderTradeList → updateStats → attachDraftListeners → loadDraft → updateDisciplineWarnings → attachHandleListeners → loadCompactPref → onMarketChange → checkStorageHealth → enhanceImageDrops → cloudInit`.

**Döngüsel import riski.** `persist.saveData → sync.cloudSchedulePush` ve `sync.cloudSubscribe → list.renderTradeList / stats.updateStats / persist.saveData` birbirine bağlı. Kural: `sync/firebase.js` UI'ı doğrudan import etmez. `cloudInit({ onRemoteChange })` geri çağrısı alır ve bu geri çağrıyı `main.js` bağlar. Bugünkü `typeof cloudSchedulePush === 'function'` koruması da bu kayıt ile değiştirilir.

---

## 3. Bağımlılık stratejisi

### 3.1 Paketler ve sürümler

| Paket | Bugün (CDN) | npm'de güncel (2026-12-21) | Aşama 1 önerisi | Not |
|---|---|---|---|---|
| `vite` | — | **8.4.5** [Doğrulandı: npm]; Node `^20.19 \|\| >=22.12` | `^8.4.5` (devDep) | yerel Node 22.23.5; Actions'ta `node-version: 22` |
| `firebase` | 10.12.2 compat | **13.5.1** [Doğrulandı: npm]; 13.5.1 hâlâ `./compat/app\|auth\|firestore` export ediyor [Doğrulandı: npm] | önce **`10.12.2` birebir, compat importlarıyla** | modülere geçiş ve 13.x yükseltmesi **ayrı adımlar** (§3.2) |
| `cropperjs` | 1.6.1 | `latest` = 2.3.1; `latest-1` = **1.7.0** (2026-10-07) [Doğrulandı: npm] | **`1.6.1` sabit** (birebir eşlik), sonra ayrı commit'te 1.7.0 | 2.x, web components tabanlı bir API değişimi; **geçilmez**. 1.7.0 değişiklik içeriği [Doğrulanamadı] |
| `xlsx` (SheetJS) | 0.18.5 full | npm'de son sürüm **0.18.5** (2022-03-24) [Doğrulandı: npm] | npm sürümü **kullanılmaz**, resmi tarball kullanılır (§3.3) | |
| `@fontsource/space-mono` | Google Fonts | **5.3.1** [Doğrulandı: npm] | `^5.3.1` | ağırlıklar 400, 700 |
| `@fontsource/syne` | Google Fonts | **5.3.1** [Doğrulandı: npm] | `^5.3.1` | ağırlıklar 400, 500, 600, 700, 800 |
| `vite-plugin-pwa` | — | 2.0.0, peer `vite ^3…^8` [Doğrulandı: npm] | **Aşama 1'de kullanılmaz** (§4.3) | Aşama 2'de değerlendirilir |
| `@capacitor/core` / `cli` | — | 9.2.0 [Doğrulandı: npm] | Aşama 1 dışı | yalnızca bilgi için |

`package-lock.json` commit'lenir, CI'da `npm ci` kullanılır. Sürümler Aşama 1'de **tam sabitlenir** (`^` yalnızca devDep'lerde). Böylece "CDN'deki davranışın aynısı" garantilenir.

### 3.2 Firebase: compat'tan modülere ayrı adım mı?

**Evet, ayrı ve en sonda yapılır.** Gerekçeler:
- Bulut kodu (~13 KB) çakışma çözümü içeren hassas bir mantık: `cloudSubscribe` hash karşılaştırması, `cloudPush` eşzamanlı işçi, `fitTradeForCloud`. Derleme aracını değiştirmek ile API'yi değiştirmek aynı commit'te yapılırsa regresyonun kaynağı ayırt edilemez.
- Sıralama üç adımdır:
  - **(a)** CDN'den npm `firebase@10.12.2` compat'a geçiş: `import firebase from 'firebase/compat/app'; import 'firebase/compat/auth'; import 'firebase/compat/firestore'`. Kod değişmez.
  - **(b)** Aşama 2: compat altında 13.x'e yükseltme ve senkron testleri.
  - **(c)** Aşama 2: modüler API'ye geçiş: `initializeApp`, `getAuth`, `GoogleAuthProvider`, `signInWithPopup/Redirect`, `getFirestore`, `collection/doc/onSnapshot/setDoc/deleteDoc`. Kazanç, tree-shaking ile ~%30–40 daha küçük paket [Tahmin].
- **Capacitor notu (Aşama 3 riski):** `signInWithPopup` ve `signInWithRedirect` Capacitor WebView'ında güvenilir çalışmaz [Doğrulanamadı: sürüme bağlı]. Native Google girişi için bir eklenti gerekecek (ör. `@capacitor-firebase/authentication`, sürüm [Doğrulanamadı]). Modüler API bu eklentiyle daha kolay bütünleşir. Bu durum (c)'nin Capacitor'dan **önce** bitmesini gerektirir.

### 3.3 SheetJS: npm sorunu ve resmi tarball

- SheetJS, npm'e 0.18.5'ten sonra yayın yapmayı bıraktı. Güncel sürümler yalnızca `https://cdn.sheetjs.com/` üzerinden tarball olarak dağıtılıyor. npm `xlsx@0.18.5` 2022 tarihli [Doğrulandı: npm].
- **Bilinen güvenlik açıkları (0.18.5'i etkiler):** CVE-2023-30533 (dosya **okurken** prototype pollution, 0.19.3'te düzeltildi) ve CVE-2024-22363 (ReDoS, 0.20.2'de düzeltildi) [bilgi eğitim verisine dayanıyor; güncel CVE durumu Doğrulanamadı]. TradeLog **yalnızca yazıyor** (`json_to_sheet`, `writeFile`). Güvenilmeyen dosya okumadığı için gerçek risk düşük. Yine de `npm audit` bulguyu her derlemede raporlar, mağaza incelemeleri ve tedarik zinciri hijyeni açısından da düzeltilmesi gerekir. Bugünkü canlı cdnjs 0.18.5 de aynı açıkları taşıyor.
- **Öneri:**
  1. Resmi tarball indirilir (ör. `xlsx-0.20.3.tgz`; **en güncel sürüm numarası [Doğrulanamadı]**, cdn.sheetjs.com bu oturumun ağından erişilemedi) ve SHA-256'sı kaydedilerek `vendor/` altına commit'lenir.
  2. `package.json`'da `"xlsx": "file:vendor/xlsx-0.20.3.tgz"` kullanılır. Doğrudan `https://cdn.sheetjs.com/...` URL'si de çalışır, ancak CI'ı dış bir alana bağımlı kılar; vendoring tekrarlanabilirlik sağlar.
  3. `package-lock.json` bütünlük hash'ini sabitler. Güncelleme her zaman ayrı bir PR olur ve tarball'ın SHA-256'sı SheetJS'in yayınladığı değerle karşılaştırılır.
- Alternatif (Aşama 2+): Yalnızca yazma ihtiyacı için daha küçük bir kütüphane kullanılabilir (ör. `write-excel-file`, sürüm ve uygunluk [Doğrulanamadı]). Bu, Excel çıktısı birebir aynı kalırsa değerlendirilir.

### 3.4 Tembel yükleme (dinamik import)

| Bağımlılık | Tetikleyici | Değişiklik |
|---|---|---|
| `xlsx` | `exportToExcel` | `const XLSX = await import('xlsx');` → fonksiyon `async` olur. Düğme tepkisi için "Hazırlanıyor…" toast'ı gösterilir. |
| `cropperjs` + CSS | `_openCropper` | `const { default: Cropper } = await import('cropperjs'); await import('cropperjs/dist/cropper.css');` → `_openCropper` `async` olur. `img.onload` atamasından önce modül yüklenir. |
| Firebase | `cloudInit` (Aşama 2 seçeneği) | Oturum hiç açılmamış kullanıcı için `requestIdleCallback` sonrasında dinamik import edilebilir. Aşama 1'de **statik** kalır (davranış eşliği için). |

Önbellek notu: Tembel parçalar ilk kullanımda ağdan gelir. Çevrimdışıyken ilk kez Excel veya kırpma kullanılırsa başarısız olur. Bugün CDN betikleri SW tarafından da önbelleklenmiyor (çapraz origin), yani durum mevcut halden kötü değil. Aşama 2'de SW bu parçaları önceden önbelleğe alabilir.

### 3.5 Hedef paket boyutları [Tahmin]

| Parça | Bugün (CDN, ilk yükte) | Aşama 1 sonu | Aşama 2 sonu (modüler Firebase) |
|---|---|---|---|
| Uygulama JS (kendi kodu) | ~118 KB ham, satır içi | ~65 KB min / **~20 KB gzip** | benzer |
| CSS | ~19 KB satır içi | ~14 KB min / ~4 KB gzip | benzer |
| Firebase | compat 3 dosya ~ 450 KB min / ~140 KB gzip | aynı, npm'den ve paket içinde | ~280 KB min / **~85 KB gzip** |
| xlsx | ~900 KB min / ~300 KB gzip, **ilk yükte** | ~450 KB min / ~150 KB gzip, **tembel** | aynı |
| Cropper | ~37 KB + 4 KB CSS, ilk yükte | ~12 KB gzip, **tembel** | aynı |
| Fontlar | Google, 2 aile, latin + latin-ext | woff2 kendi sunucumuzdan; `unicode-range` sayesinde yalnızca kullanılan altküme iner (~120–160 KB toplam) | Syne yerine değişken font değerlendirilebilir |
| **İlk yük JS (gzip)** | **~470 KB** | **≤ 170 KB** | **≤ 115 KB** |

Başarı ölçütü önerisi: `vite build` çıktısında ilk yüklenen JS ≤ 170 KB gzip, `xlsx` ve `cropperjs` ayrı parçalarda.

---

## 4. Vite yapılandırması

### 4.1 `base`: tek çıktı mı, ikili yapı mı?

| Seçenek | Artı | Eksi |
|---|---|---|
| **A. Tek çıktı, `base: './'`** (önerilen) | Pages (`/tradejournal/index.html`) ve Capacitor aynı `dist/`'i birebir kullanır (görev kartındaki "aynı dist/" şartı). Tek derleme, tek test. | Yönlendirici (alt yol) eklenirse göreli yollar bozulur; bugün yönlendirici yok. Manifest ve SW yolları da göreli yazılmalı (zaten öyle). |
| B. Modlu ikili yapı: `vite build` → `/tradejournal/`, `vite build --mode capacitor` → `./` | Mutlak yollar Pages'te daha öngörülebilir. | İki farklı paket; Capacitor'da test edilen paket canlıdakiyle aynı olmaz. |

**Karar önerisi:** A. B, yalnızca bir yönlendirici eklenirse devreye girecek bir yedek olarak `vite.config.js`'de hazır tutulur. Platform farkı (SW kaydı, giriş yöntemi) **çalışma anında** algılanır.

```js
// vite.config.js — taslak (Aşama 2'de yazılacak)
import { defineConfig } from 'vite';
export default defineConfig(({ mode }) => ({
  base: mode === 'pages-abs' ? '/tradejournal/' : './',
  build: {
    outDir: 'dist',
    target: 'es2020',          // TWA Chrome + iOS 14+ WKWebView için yeterli [Tahmin]
    sourcemap: true,           // Pages'te sorun ayıklama; istenirse 'hidden'
    assetsInlineLimit: 0,      // ikon/font yolları öngörülebilir kalsın
    rollupOptions: { output: { manualChunks: { firebase: ['firebase/compat/app', 'firebase/compat/auth', 'firebase/compat/firestore'] } } },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
}));
```

Yerel önizleme alt yolu taklit etmeli. `vite preview` sırasında sayfa `http://localhost:4173/` altında açılır, `base: './'` sayesinde çalışır. Pages benzeri test için `dist/` bir `tradejournal/` klasörüne kopyalanıp statik sunucuyla açılabilir: `npx serve` veya `python3 -m http.server`.

### 4.2 `index.html` şablonu

- Gövde HTML aynen kalır. `<style>` bloğu `src/styles/main.css`'e, iki `<script>` bloğu `src/legacy/app.js`'e taşınır, yerlerine `<script type="module" src="/src/main.js"></script>` konur.
- CDN `<script>` etiketleri ilgili adımlara kadar **yerinde kalır** (Firebase, Cropper, xlsx). Vite klasik harici betiklere dokunmaz.
- Base64 logo (4,5 KB) Aşama 2'de `src/assets/logo.png`'ye taşınabilir; Aşama 1'de dokunulmaz.

### 4.3 Service worker: `vite-plugin-pwa` mı, elle `sw.js` mi?

**Aşama 1 kararı: elle yazılmış `public/sw.js`, aynı dosya adı ve URL.** Gerekçeler:
- Mevcut kullanıcılarda ve TWA'da `/tradejournal/sw.js` kayıtlı. SW URL'si değişirse (ör. eklentinin varsayılanı `sw.js` olsa bile kayıt kodu ve kapsam farklılaşırsa) eski SW sahipsiz kalabilir. **Dosya adı ve yolu korunmalı.**
- Mevcut strateji (aynı origin için network-first + önbellek yedeği, çapraz origin'e dokunmama) hash'li Vite varlıklarıyla doğal olarak uyumlu: `index.html` her zaman ağdan, `assets/*-[hash].js` ilk istekte önbelleğe.
- Gerekli değişiklikler (Adım 9):
  - `CACHE_NAME = 'tradelog-v3'`. `activate` mevcut koduyla `tradelog-v2`'yi siler. Eski önbellekteki CDN tabanlı `index.html` böylece temizlenir.
  - `SHELL = ['./', './index.html', './manifest.json']` aynı kalır.
  - Hash'li eski parçalar önbellekte birikir. `activate`'te veya `fetch` sonrasında `assets/` altında en fazla N giriş tutan basit bir temizlik eklenir [Aşama 2'de opsiyonel].
  - Kayıt, `<head>` satır içi betiğinden `main.js`'e taşınır: `navigator.serviceWorker.register('./sw.js')` (göreli, `base './'` ile uyumlu).
- **Capacitor'da SW devre dışı:** `main.js`'te `const isNative = !!window.Capacitor?.isNativePlatform?.();` ile kontrol edilir. Native ise kayıt yapılmaz ve `navigator.serviceWorker?.getRegistrations().then(rs => rs.forEach(r => r.unregister()))` çalışır. iOS WKWebView özel şemada SW desteklemez; Android'de `https://localhost` altında kaydolabilir ve yerel varlıkları gereksiz yere önbelleğe alır. Capacitor'un `window.Capacitor`'ı import olmadan da enjekte ettiği bilgisi [Doğrulanamadı: Capacitor 9 için]. Yedek kontrol olarak `location.protocol === 'capacitor:' || location.hostname === 'localhost'` eklenebilir; ancak bu koşul yerel geliştirmede `vite preview`'ı da yakalar, o yüzden `import.meta.env.DEV` ve bir bayrakla ayrıştırılmalı.
- `vite-plugin-pwa` (2.0.0) **Aşama 2'de** `strategies: 'injectManifest'`, `filename: 'sw.js'`, `injectRegister: false` ile değerlendirilir. Kazanç önbellek listesinin otomatik üretilmesi ve tembel parçaların önceden önbelleğe alınması; maliyet Workbox bağımlılığı.

### 4.4 Manifest ve ikonlar

- `manifest.json` ve `icons/` → `public/`. URL'ler değişmez. `build-apk.yml` canlıdan `icons/icon-512.png` indirdiği için bu yol **mutlaka korunmalı**.
- **Mevcut hatalar (ayrı commit'te düzeltilmeli):**
  - `"start_url": "/"` ve `"scope": "/"` manifest URL'sine göre **origin köküne** (`https://calojemax.github.io/`) çözülüyor, `/tradejournal/`'a değil. Kurulu PWA kökü açıyor olabilir. Öneri `"start_url": "./"`, `"scope": "./"`.
  - `"id": "trade-journal"` **değiştirilmemeli**. Değişirse kurulu PWA farklı bir uygulama sayılır.
  - `screenshots/screen1.png` repoda yok (404). Dosya eklenmeli ya da girdi kaldırılmalı.
  - Tüm ikonlar `"purpose": "any maskable"` olarak işaretli. Ayrı `maskable` ikon üretimi Aşama 2'ye bırakılır.
- TWA, web manifestini değil AndroidManifest'teki `DEFAULT_URL`'i kullanır. Manifest düzeltmesi TWA'yı etkilemez.

### 4.5 Ortam değişkenleri (firebaseConfig)

- `src/config/firebase-config.js`, değerleri `import.meta.env.VITE_FIREBASE_API_KEY`, `..._AUTH_DOMAIN`, `..._PROJECT_ID`, `..._STORAGE_BUCKET`, `..._MESSAGING_SENDER_ID` ve `..._APP_ID`'den okur. Eksik değer varsa derleme anında `throw` eder, böylece sessiz bir "bulut yok" durumu oluşmaz.
- **Firebase web yapılandırması gizli değildir.** Pakete gömülür ve bugün de `index.html`'de açıkta. Bu yüzden `.env.production` commit'lenebilir (veya Actions `vars` kullanılır; `secrets` gerekmez). Güvenlik **Firestore kurallarına** (yalnızca `request.auth.uid == uid`) ve **Auth yetkili alanlarına** dayanır. Mevcut kuralların içeriği [Doğrulanamadı: repoda yok]. Aşama 2'de `firestore.rules` repoya alınmalı.
- Capacitor için (Aşama 3) Firebase Auth yetkili alanlarına `localhost` eklenmeli; API anahtarında HTTP referrer kısıtı varsa yeni origin'ler eklenmeli.

---

## 5. GitHub Pages dağıtımı

### 5.1 Bugünkü durum

- Pages büyük olasılıkla "Deploy from a branch: `main` / root" ile yayında [Doğrulanamadı: repo ayarları bu oturumdan okunamıyor]. Kök `index.html` doğrudan servis ediliyor.
- `build-apk.yml` yalnızca `workflow_dispatch` ile çalışıyor ve web dağıtımıyla ilgisi yok. TWA paketi `com.tradelog.app`, `DEFAULT_URL = https://calojemax.github.io/tradejournal/`, `pathPrefix="/tradejournal"`.
- TWA'nın adres çubuğu olmadan açılması için Digital Asset Links dosyası `https://calojemax.github.io/.well-known/assetlinks.json` adresinde olmalı. Bu dosya **bu reponun değil, kullanıcı kök Pages sitesinin** konusudur. Vite geçişi onu etkilemez. Varlığı [Doğrulanamadı].

### 5.2 Hedef iş akışları

**`ci.yml`:** `app-store` ve PR'larda çalışır, **yayın yapmaz.** Adımlar: `npm ci` → `npm run build` → `npm audit --omit=dev` (rapor) → `dist/` artifact olarak yüklenir (7 gün). Bu artifact indirilip yerelde veya telefonda test edilebilir.

**`deploy-pages.yml`:** yalnızca `main`'e push ve `workflow_dispatch` ile çalışır.

```yaml
# taslak — Aşama 2'de yazılacak
name: Deploy Pages
on:
  push: { branches: [main] }
  workflow_dispatch:
permissions: { contents: read, pages: write, id-token: write }
concurrency: { group: pages, cancel-in-progress: false }
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: '${{ steps.d.outputs.page_url }}' }
    steps:
      - id: d
        uses: actions/deploy-pages@v4
```

Action ana sürümleri (`checkout@v4`, `setup-node@v4`, `upload-pages-artifact@v3`, `deploy-pages@v4`) bilgi kesintime göre verildi; daha yeni ana sürümler olabilir [Doğrulanamadı]. `github-pages` ortamının varsayılan dal kuralı yalnızca varsayılan dala izin verir. Bu, `app-store`'dan yanlışlıkla yayın yapılmasını ek olarak engeller.

### 5.3 main'e birleşene kadar canlıyı etkilememe

- Tüm iş `app-store`'da yapılır. `deploy-pages.yml` `main` dışında tetiklenmez. `ci.yml` yayın yapmaz.
- **Kritik tuzak:** Pages kaynağı hâlâ "branch: main" iken Vite kaynağı main'e birleşirse, Pages **derlenmemiş** `index.html`'i (`/src/main.js` referanslı) servis eder ve site anında kırılır. Bu yüzden geçiş iki aşamalı yapılır:
  1. **Adım 10a (main'de, içerik değiştirmeyen):** main'e mevcut statik dosyaları (`index.html`, `sw.js`, `manifest.json`, `icons/`) `_site/`'a kopyalayıp yayınlayan bir `deploy-pages.yml` eklenir. Ardından repo sahibi **Settings → Pages → Source: GitHub Actions** yapar. Canlı birebir aynı içerikle Actions'tan yayınlanmalı (R1, R12, R14 ile doğrulanır). Geri dönüş: Source tekrar "branch"e çekilir.
  2. **Adım 10b (birleşme):** `app-store` → `main` birleşir. Bu birleşmede `deploy-pages.yml` derleme adımlı sürümle değişir ve ilk push `dist/`'i yayınlar.
- 10a, main'e dokunan tek ön adımdır. Canlı içeriği değiştirmez ama **repo sahibinin onayını ve ayar değişikliğini** gerektirir.

### 5.4 Mevcut TWA'nın kırılmaması

| Etken | Etki | Önlem |
|---|---|---|
| URL `/tradejournal/` | Değişmiyor | `dist/index.html` kökte kalır |
| `sw.js` yolu ve kapsamı | Değişmiyor | `public/sw.js`, göreli kayıt |
| SW önbellek adı `tradelog-v2` → `tradelog-v3` | Yeni SW (bayt farkı nedeniyle) kurulur, `skipWaiting` + `clients.claim` ile hemen devralır, `activate` v2'yi siler. Network-first olduğu için kullanıcı çevrimiçiyken zaten yeni `index.html`'i görür. | Yalnızca ilk çevrimdışı açılışta eski kabuk görülebilir; sorun değil |
| Eski önbellekteki `index.html` CDN betiklerine bağlı | Çevrimdışı ve CDN önbelleği yoksa bugün de bulut ve xlsx çalışmıyor; değişiklik yok | — |
| IndexedDB ve localStorage | Aynı origin, aynı anahtarlar → veri korunur | §1.6 anahtarları `storage/keys.js`'de sabit; R2 testi |
| `icons/icon-512.png` | `build-apk.yml` canlıdan indiriyor | `public/icons/` yolu korunur |
| assetlinks | Etkilenmez (kök site) | — |
| Yeni hash'li varlıklar ve Pages önbelleği | Pages `index.html`'i ~10 dk önbelleğe alabilir [Tahmin], hash'li dosyalar çakışmaz | Dağıtım sonrası 10–15 dk izlenir |

---

## 6. Adım adım geçiş planı

Her adım = **bir commit** (veya küçük bir commit dizisi), `app-store` dalında. Her adımdan sonra `npm run build` + `vite preview` + ilgili regresyon testleri koşulur. **Geri dönüş varsayılanı:** `git revert <commit>`. Adımlar birbirinin üstüne kurulur, ama her biri tek başına geri alınabilir.

### 6.1 Regresyon testi kataloğu (manuel duman testi)

> **Gerçek veriyle test etmeden önce JSON yedeği alınmalı** (`downloadJsonBackup`). Bulut testleri ayrı bir **test Google hesabıyla** yapılır. R15 yalnızca test verisinde koşulur.

| Kod | Test | Kapsadığı fonksiyonlar |
|---|---|---|
| R1 | Açılış: konsolda hata yok, 4 sekme geçişi, handler denetçisi temiz | `init`, `switchPage` |
| R2 | Veri koruma: trade sayısı ve Net P&L bazal ekran görüntüsüyle aynı; DevTools'ta IDB `tradelog_db` ve localStorage anahtarları duruyor | `initStorage`, `updateStats` |
| R3 | Açık trade ekleme: long/short, piyasa/sembol, auto calc, fib, strateji, checklist, disiplin ve canlı risk uyarıları | `recalcEntry`, `recalc`, `showChecklist`, `confirmChecklist`, `doSaveTrade`, `updateDisciplineWarnings`, `checkLiveRiskWarnings` |
| R4 | KAPALI trade + satır içi inceleme + satır içi screenshot | `setTradeStatus`, `setInlineReview`, `toggleInlineMistake`, `handleInlineCloseScreenshot` |
| R5 | Taslak: formu doldur, yenile, banner'ı uygula ve at | `saveDraft`, `loadDraft`, `applyDraft`, `discardDraft` |
| R6 | Kademe ekleme, kısmi çıkış, kapanış (inceleme + screenshot) | `confirmAddPosition`, `confirmPartialClose`, `openCloseModal`, `closeTrade` |
| R7 | Journal: 7 filtre, kompakt mod (yenilemeden sonra da kalıcı), detay, düzenleme, silme | `setFilter`, `toggleCompact`, `loadCompactPref`, `showDetail`, `editTrade`, `deleteTrade` |
| R8 | Görsel: dosya seç → kırp → onayla/iptal; detayda tekrar kırp; masaüstünde yapıştır, sürükle, ekran yakala | `_openCropper`, `confirmCrop`, `cancelCrop`, `captureScreenTo`, `pasteImageTo`, `enhanceImageDrops` |
| R9 | Analiz ve Review: rakamlar bazal ile aynı; equity, kalite, duygu kırılımları; 7/30/tümü | `updateAnalytics`, `render*`, `renderReview` |
| R10 | Excel: 2 sayfa, kolon başlıkları ve satır sayısı bazal dosyayla aynı; JSON yedek indir ve geri yükle | `exportToExcel`, `downloadJsonBackup`, `restoreJsonBackup` |
| R11 | Bulut: giriş (popup ve redirect), ilk senkron, ikinci cihazdan değişiklik, çevrimdışı → çevrimiçi push, büyük görsel küçültme, çıkış | `cloud*`, `fitTradeForCloud` |
| R12 | PWA/SW: kapsam `/tradejournal/`, önbellek adı, çevrimdışı açılış, güncelleme sonrası eski önbelleğin silinmesi | `sw.js` |
| R13 | Modallar: geri tuşu kapatır, kaydırarak kapatma, overlay tıklama | `modal-history`, `attachHandleListeners`, `closeAnyModal` |
| R14 | TWA: Android uygulaması açılır, adres çubuğu yok, veri duruyor | — |
| R15 | Sıfırla (yalnızca test verisi ve test hesabı) | `resetAllData` |

**Bazal (Adım 0):** Mevcut canlı sürümde R1–R13 bir kez koşulur. Ekran görüntüleri, bir Excel ve bir JSON dosyası saklanır (repoya değil, yerel klasöre). Sonraki adımlarda bunlarla karşılaştırılır. Aşama 2'de bu katalog Playwright duman testlerine dönüştürülmeli (kart K11).

### 6.2 Adımlar

| # | Adım (commit) | İçerik | Testler | Geri dönüş |
|---|---|---|---|---|
| 0 | Bazal + etiket | main'de `pre-vite` etiketi (repo sahibi), bazal çıktıların kaydı | R1–R13 | — |
| 1 | Vite iskeleti | `package.json` (vite), `vite.config.js`, `.gitignore` (`node_modules`, `dist`). `sw.js`, `manifest.json` ve `icons/` → `public/`. `index.html` **değişmez**: satır içi CSS ve JS, CDN'ler aynen. | build başarılı; R1, R2, R12 (önizlemede) | revert |
| 2 | CSS ayrıştırma | `<style>` → `src/styles/main.css` (tek dosya, birebir), `src/main.js` import eder, `index.html`'e `type="module"` etiketi | R1 + tüm sayfaların görsel karşılaştırması | revert |
| 3 | JS → legacy modül | İki script bloğu **aynı sırayla** `src/legacy/app.js`'e taşınır (script #1 önce). Sonuna `expose-globals.js` (58 ad + 2 sarmalayıcı) eklenir. İki satır içi işleyici sarmalayıcıya çevrilir. `init()` modül sonunda çalışır. Geliştirme handler denetçisi eklenir. | **R1–R13 tam set**; konsolda ReferenceError ve katı mod hatası yok | revert (tek commit) |
| 4 | ESLint (yalnızca denetim) | `no-undef` + `no-unused-vars` raporu; kod değişmez. Açıkta kalan global varsa düzeltme ayrı commit'te yapılır. | lint raporu | revert |
| 5 | Fontlar yerel | Google Fonts `<link>`'i kaldırılır, `@fontsource/space-mono` (400, 700) ve `@fontsource/syne` (400–800) import edilir | R1; Türkçe karakter kontrolü (ğ, ş, İ, ı, ç, ö, ü); çevrimdışı açılışta fontlar | revert |
| 6 | Cropper npm + tembel | CDN etiketleri kaldırılır, `cropperjs@1.6.1`, `_openCropper` içinde dinamik import | R4, R6, R8 | revert |
| 7 | SheetJS tarball + tembel | `vendor/xlsx-*.tgz`, `exportToExcel` `async` olur | R10 (bazal dosyayla karşılaştırma); `npm audit` temiz | revert |
| 8 | Firebase npm compat | CDN'ler kaldırılır, `firebase@10.12.2` compat importları, `manualChunks` | R11 tam, R2 | revert |
| 9 | Yapılandırma, SW, manifest | `firebaseConfig` → `.env.production`. SW kaydı `main.js`'e taşınır, Capacitor koruması eklenir. `CACHE_NAME='tradelog-v3'`. Manifest `start_url/scope "./"`, eksik screenshot girdisi kaldırılır. | R11, R12 (önizlemede; v2→v3 yükseltmesi gerçek ortamda 10b sonrası) | revert |
| 10a | **main:** Actions ile statik yayın | §5.3/1. Repo sahibi Pages kaynağını değiştirir | R1, R12, R14 canlıda | Source → branch |
| 10b | **Birleşme ve geçiş** | `app-store` → `main` (PR), derlemeli `deploy-pages.yml` | Canlıda R1–R14, ilk 24 saat izleme | §6.3 |
| 11+ | Modüllere bölme | Aşama 2 kartları (§7): önce `state/store.js`, sonra her modül ayrı commit, her commit sonrası `expose-globals` güncellenir | ilgili R'ler + R1 | revert |

**Sıralama gerekçesi.** Riskin en büyük olduğu tek nokta 3. adım (klasik → modül). Bu yüzden 3. adımda başka hiçbir şey değişmez. Bağımlılık değişiklikleri (5–8) birbirinden bağımsızdır ve tek tek geri alınabilir. Bölme (11+) canlıya geçişten **sonra** yapılır. Böylece canlıya çıkan ilk Vite sürümü davranış olarak eskisinin birebir kopyası olur ve sorun çıkarsa kaynağı derleme altyapısıdır, mantık değil.

### 6.3 Geri dönüş planı (canlı)

1. **Hızlı:** main'de birleşme commit'i `git revert -m 1` ile geri alınır. `deploy-pages.yml` 10a'daki statik yayın sürümüne döner ve eski `index.html`'i yayınlar (~2–5 dk).
2. **Acil:** Actions'ta önceki başarılı "Deploy Pages" koşusu yeniden çalıştırılır (artifact süresi dolmadıysa) veya Settings → Pages → Source tekrar "branch" yapılır ve main `pre-vite` içeriğine revert edilir. Zorla push yapılmaz.
3. **SW etkisi:** network-first olduğu için kullanıcılar bir sonraki çevrimiçi açılışta geri alınan sürümü alır. Geri dönüş sürümündeki `sw.js` de bayt olarak farklı olmalı (ör. `tradelog-v3-rb`). Böylece yeni SW kurulur ve v3 önbelleğini temizler.
4. **Veri:** Geçiş veri şemasına dokunmaz. Geri dönüş veri kaybına yol açmaz. Yine de Adım 0'daki JSON yedeği saklanır.

### 6.4 Riskler

| Risk | Olasılık / etki | Önlem |
|---|---|---|
| Satır içi işleyicinin çağırdığı fonksiyon `window`'da yok (unutulan export) | Yüksek / orta | `expose-globals` tek liste + geliştirme denetçisi + R1–R13 |
| Betikler arası paylaşılan `let` (`trades` 4 yeniden atama) modüllere bölününce kırılır | Kesin (bölmede) / yüksek | Adım 3'te tek modül; bölmeden önce `state.trades` + `setTrades()` (K3) |
| Katı mod farkları (modüller katıdır) | Düşük / orta | `node --check` modül sözdizimi geçti; ESLint `no-undef` (Adım 4) |
| Global sıralama ve zamanlama: modüller `defer` edilir; `init()` artık DOMContentLoaded'dan önce, ayrıştırma bitince çalışır | Düşük | Bugün de betik gövde sonunda; davranış eşdeğer. Satır içi SW kaydı `load` olayında kalır |
| `typeof X === 'function'` korumaları bölmede sessizce `false` döner | Orta / orta (bulut push durur!) | 3292, 3322, 2261, 3824 satırlarındaki korumalar açık import veya geri çağrı kaydına çevrilir; R11 |
| `window.CLOSE_ID` ve `activeCloseId` çift kaynak | Orta | Aşama 2'de `state.close.activeId`'de birleştirilir; R6 |
| localStorage ve IDB anahtarlarının yanlışlıkla değişmesi | Düşük / **çok yüksek** (veri "kaybolmuş" görünür) | `storage/keys.js` sabitleri + R2; anahtar dizeleri için kod incelemesinde özel kontrol |
| Pages kaynağı değişmeden birleşme → site kırılır | Orta / yüksek | 10a → 10b sırası zorunlu |
| SW yolu veya kapsamı değişir → sahipsiz SW | Düşük / orta | `public/sw.js` aynı ad, göreli kayıt; R12 |
| SheetJS tarball ve CDN erişimi | Düşük | `vendor/` altında repoda sabitlenir |
| Tembel parçalar çevrimdışında yok | Orta / düşük | Toast ile açık hata; Aşama 2'de önceden önbellekleme |
| Firebase sürüm sıçraması (10 → 13) | Orta | Aşama 1'de 10.12.2 sabit; yükseltme ayrı kart |
| Capacitor'da Google girişi (popup ve redirect) | Yüksek / yüksek (Aşama 3) | Modüler Firebase + native auth eklentisi; Aşama 3'e taşındı |

---

## 7. Aşama 2 görev kartı önerileri

Süreler bir mühendis için net çalışma süresidir **[Tahmin]**. Her kartta ortak sınırlar geçerli: iş yalnızca `app-store`'da yapılır, main'e dokunulmaz (K10 hariç), localStorage/IDB/Firestore şeması değişmez, commit'ler küçük ve geri alınabilir tutulur.

**K1: Vite iskeleti ve legacy modül (Adım 1–4)**
- Hedef: Tek dosyayı davranış değiştirmeden Vite derlemesine almak.
- Girdi: `index.html`, `sw.js`, `manifest.json`, `icons/`, bu rapor §1.7, §6.
- Çıktı: `package.json`, `vite.config.js`, `src/main.js`, `src/styles/main.css`, `src/legacy/app.js`, `src/legacy/expose-globals.js`, `public/`, ESLint raporu.
- Başarı ölçütü: R1–R13 bazalla aynı, konsol temiz, handler denetçisi 0 uyarı.
- Sınırlar: Mantık değişmez, CDN'ler kalır, bölme yapılmaz.
- Süre: 1–1,5 gün.

**K2: CI iş akışı (`ci.yml`)**
- Hedef: `app-store` ve PR'larda derleme ve artifact.
- Girdi: K1.
- Çıktı: `.github/workflows/ci.yml`.
- Başarı ölçütü: Push'ta yeşil koşu, `dist` artifact'ı indirilebilir, yayın yapılmaz.
- Sınırlar: `deploy` adımı yok, `build-apk.yml`'e dokunulmaz.
- Süre: 0,25 gün.

**K3: Durum deposu ve storage modülü**
- Hedef: `trades` ve §1.5 değişkenlerini `state`'e taşımak; `storage/keys.js`, `idb.js`, `persist.js`, `health.js`.
- Girdi: K1, §1.5, §1.6.
- Çıktı: `src/state/store.js`, `src/storage/*`.
- Başarı ölçütü: `trades =` yeniden ataması kalmaz; R2, R3, R7, R15; anahtar dizeleri yalnızca `keys.js`'de bulunur (grep ile doğrulanır).
- Sınırlar: Anahtar adları ve IDB sürümü değişmez.
- Süre: 1 gün.

**K4: Bağımlılıkları npm'e taşıma (Adım 5–8)**
- Hedef: Fontlar, Cropper, SheetJS ve Firebase compat'ı paket içine almak; xlsx ve cropper'ı tembel yüklemek.
- Girdi: K1, §3.
- Çıktı: `package.json` güncellemesi, `vendor/xlsx-*.tgz` (SHA-256 notuyla), dinamik importlar.
- Başarı ölçütü: `index.html`'de harici CDN kalmaz; ilk yük JS ≤ 170 KB gzip; R8, R10, R11; `npm audit --omit=dev` yüksek bulgu yok.
- Sınırlar: Firebase 10.12.2 compat (API değişmez), cropperjs 1.x.
- Süre: 1 gün.

**K5: Yapılandırma, SW ve manifest (Adım 9)**
- Hedef: `firebaseConfig` → env, SW v3 + Capacitor koruması, manifest düzeltmeleri.
- Girdi: K4, §4.3–4.5.
- Çıktı: `.env.example`, `.env.production`, `src/config/firebase-config.js`, `public/sw.js`, `public/manifest.json`.
- Başarı ölçütü: R11, R12; env eksikken derleme anlamlı hatayla durur; manifest Lighthouse'ta geçerli.
- Sınırlar: `sw.js` adı, yolu ve `manifest.id` değişmez.
- Süre: 0,5 gün.

**K6: Trades özelliği modüllere bölme**
- Hedef: `features/trades/*` (symbols, strategy, entry-form, inline-review, draft, save, positions, close, list, detail).
- Girdi: K3, §2.1 tablosu.
- Çıktı: 10 modül, güncellenmiş `expose-globals`.
- Başarı ölçütü: R3–R7, R13; `legacy/app.js`'ten bu fonksiyonlar silinmiş; döngüsel import uyarısı yok.
- Sınırlar: Davranış değişmez, ölü kod ayrı commit'te silinir.
- Süre: 1,5–2 gün.

**K7: Görsel, analitik, review ve export modülleri**
- Hedef: `features/images/*`, `analytics/*`, `review/*`, `export/*`, `ui/*`, `sync/firebase.js` (geri çağrı kaydıyla).
- Girdi: K6.
- Çıktı: Modüller; `legacy/app.js` **boş, silinmiş**.
- Başarı ölçütü: R1–R13; `typeof` korumaları kalmamış.
- Sınırlar: Firebase API değişmez.
- Süre: 1,5 gün.

**K8: CSS bölme**
- Hedef: `main.css`'i §1.2 tablosuna göre 9 dosyaya ayırmak.
- Girdi: K1.
- Çıktı: `src/styles/*.css`.
- Başarı ölçütü: Görsel karşılaştırmada fark yok; derlenmiş CSS boyutu ±%2.
- Sınırlar: Seçiciler ve değerler değişmez.
- Süre: 0,5 gün.

**K9: Satır içi işleyiciler → `data-action` delegasyonu**
- Hedef: 144 satır içi işleyiciyi kaldırmak.
- Girdi: K6, K7, §1.7.
- Çıktı: `src/ui/actions.js`, güncellenmiş HTML ve şablon dizeleri.
- Başarı ölçütü: `grep -c 'on\(click\|change\|input\)='` = 0; `window` üzerinde uygulama fonksiyonu yok; R1–R13.
- Sınırlar: Görünüm değişmez; modül başına bir commit.
- Süre: 1,5 gün.

**K10: Pages geçişi (Adım 10a/10b)**
- Hedef: Canlıyı Actions + `dist/` ile yayınlamak.
- Girdi: K1–K5 (en az), §5.
- Çıktı: main'de statik `deploy-pages.yml` (10a); birleşme PR'ı (10b); geri dönüş notu.
- Başarı ölçütü: Canlıda R1–R14; TWA açılıyor; `tradelog-v2` önbelleği silinmiş, `tradelog-v3` aktif.
- Sınırlar: **Repo sahibinin onayı ve Pages ayar değişikliği gerekir**; zorla push yok.
- Süre: 0,5 gün + 24 saat izleme.

**K11: Playwright duman testleri**
- Hedef: R1–R10 ve R13'ü otomatikleştirmek (R11 için Firebase emülatörü, opsiyonel).
- Girdi: K1, §6.1.
- Çıktı: `tests/smoke/*.spec.js`, `ci.yml` adımı.
- Başarı ölçütü: CI'da < 3 dk, kararlı (3 ardışık yeşil).
- Sınırlar: Gerçek Firebase projesine yazılmaz.
- Süre: 1,5–2 gün.

**K12: Firebase 13.x ve modüler API**
- Hedef: Önce compat altında 13.x'e yükseltme, sonra modüler API.
- Girdi: K7, K11, §3.2.
- Çıktı: `sync/firebase.js` modüler.
- Başarı ölçütü: R11 (iki cihaz, çevrimdışı, büyük görsel); Firebase parçası ≤ 90 KB gzip; senkron hash'leri değişmez.
- Sınırlar: Firestore veri yapısı (`users/{uid}/trades/{id}`, `{data,u}`) değişmez.
- Süre: 1,5 gün.

**K13: Capacitor hazırlık analizi (Aşama 3 girişi)**
- Hedef: Aynı `dist/` ile Android ve iOS kabuğu için risk ve plan raporu.
- Girdi: K5, K12.
- Çıktı: `docs/raporlar/asama3-capacitor-plani.md`.
- Başarı ölçütü: Native Google girişi, origin değişimi ve veri taşıma, SW devre dışı bırakma, dosya ve ekran yakalama API farkları ile mağaza gereksinimleri ele alınmış.
- Sınırlar: Kod yok.
- Süre: 0,5–1 gün.

**Toplam Aşama 2 tahmini:** ~12–15 iş günü [Tahmin]. Kritik yol: K1 → K3 → K4 → K5 → K10. Bölme ve modernleştirme kartları (K6–K9, K12) canlıya geçişten sonra paralel ilerleyebilir.

---

## Ek A: Doğrulama notları

- Fonksiyon, işleyici ve değişken sayımları `grep` ile `index.html`'den çıkarıldı (2026-12-21, `app-store` dalı, HEAD `f4c0e58`).
- Modül sözdizimi denetimi: iki script bloğu birleştirilip `node --check` ile (Node 22.23.5, ESM katı mod) denetlendi, geçti. Geçici dosya scratchpad'de tutuldu, repoya yazılmadı.
- npm sürümleri `npm view` ile okundu, kurulum yapılmadı. cdn.sheetjs.com bu oturumun ağ politikası nedeniyle erişilemedi. SheetJS güncel sürümü ve CVE durumu [Doğrulanamadı].
- Repo ayarları (Pages kaynağı), Firestore kuralları ve `assetlinks.json` bu oturumdan okunamadı [Doğrulanamadı].
