// TradeLog — geçici window köprüsü (Aşama 2, Kart 3).
//
// Eskiden iki klasik <script> bloğundaki üst düzey function/let/const adları global kapsamdaydı;
// satır içi işleyiciler (onclick="setFilter('win')") ve testler onlara doğrudan erişiyordu.
// Kart 4'ten beri kod src/ altındaki ES modüllerinde; adlar modül kapsamında kalır. app.js onları yeniden
// dışa aktaran ince bir dosya; bu dosya gerekenleri window'a açar.
//
//  - FUNCTIONS: index.html'deki ve JS şablon dizelerindeki 144 işleyicinin çağırdığı 58 fonksiyon (+ Kart 6: backupButtonClick; + Kart 10: openPnlRepair; + Kart 3.4: openAccountDeletion)
//    (plan §1.7; TR-007 hepsinin window'da fonksiyon olduğunu denetler).
//  - STATE: salt okunur getter'lar (Object.defineProperty). Değer her okumada src/state/store.js'teki
//    canlı bağdan gelir; setTrades(…) gibi yeniden atamalar anında görünür. Hiçbir satır içi
//    işleyici bu değişkenlere ATAMA yapmıyor, bu yüzden setter yok (atama sessizce yok sayılır,
//    katı modda TypeError) — yazma gerekirse store.js'teki set* fonksiyonu açılmalı.
//  - window.CLOSE_ID Kart 8'de kaldırıldı: kapanış kimliğinin tek kaynağı store.js activeCloseId.
//
// Kalıcı çözüm (plan §1.7 adım 2): data-action + tek delegasyon dinleyicisi; dönüşen
// fonksiyonlar bu listeden düşer, hedef window'da 0 ad.
import * as app from './app.js';
import * as store from '../state/store.js';

export const FUNCTIONS = [
  'applyDraft', 'backupButtonClick', 'cancelCrop', 'captureScreenTo', 'checkOtherStrategy', 'clearFibButtons', 'closeAddPositionModal',
  'closeChecklist', 'closePartialCloseModal', 'closeTrade', 'cloudSignOut', 'cloudSyncNow', 'confirmAddPosition',
  'confirmChecklist', 'confirmCrop', 'confirmPartialClose', 'deleteTrade', 'discardDraft', 'downloadJsonBackup',
  'editTrade', 'exportToExcel', 'handleCloseScreenshot', 'handleInlineCloseScreenshot', 'handleScreenshot',
  'onMarketChange', 'onSymbolPresetChange', 'openAddPositionModal', 'openCloseModal', 'openCropModal',
  'openAccountDeletion', 'openCropModalForClose', 'openPartialCloseModal', 'openPnlRepair', 'pasteImageTo', 'recalc', 'recalcAddPosition', 'recalcClose',
  'recalcEntry', 'recalcPartialClose', 'removeCloseScreenshot', 'removeInlineCloseScreenshot', 'removeScreenshot',
  'resetAllData', 'restoreJsonBackup', 'saveTrade', 'selectFibLevel', 'setDir', 'setFilter', 'setInlineReview', 'setPlan',
  'setReview', 'setReviewPeriod', 'setSetupQuality', 'setTradeStatus', 'showDetail', 'switchPage', 'syncButtonClick',
  'toggleCheck', 'toggleCompact', 'toggleInlineMistake', 'toggleMistake',
];

// screenshotData, closeScreenshotData: satır içi işleyiciler okuyor
//   (onclick="if(screenshotData) openCropModal(screenshotData)" ve kapanış eşdeğeri).
// trades, cloud, cropperInstance: Playwright testleri ve konsoldan hata ayıklama okuyor.
export const STATE = ['trades', 'cloud', 'screenshotData', 'closeScreenshotData', 'cropperInstance'];

export function exposeGlobals(target = window) {
  for (const name of FUNCTIONS) {
    if (typeof app[name] !== 'function') throw new Error(`[legacy] ${name} app.js'ten dışa aktarılmamış`);
    target[name] = app[name];
  }
  for (const name of STATE) {
    if (!(name in store)) throw new Error(`[legacy] ${name} store.js'te yok`);
    Object.defineProperty(target, name, { get: () => store[name], enumerable: true, configurable: true });
  }
}

// Geliştirme denetçisi (yalnızca `vite` dev sunucusunda): DOM'daki satır içi işleyicilerin
// çağırdığı ilk düzey adlar window'da fonksiyon değilse konsola hata basar. Bölme sırasında
// unutulan dışa aktarımları anında gösterir. Üretim derlemesinden tamamen çıkarılır.
export function checkInlineHandlers(root = document) {
  const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'return', 'function', 'typeof', 'new', 'catch']);
  const missing = new Set();
  root.querySelectorAll('*').forEach((el) => {
    for (const a of el.attributes) {
      if (!/^on[a-z]+$/.test(a.name)) continue;
      const re = /(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g;
      let m;
      while ((m = re.exec(a.value))) if (!KEYWORDS.has(m[2]) && typeof window[m[2]] !== 'function') missing.add(m[2]);
    }
  });
  if (missing.size) console.error('[legacy] window köprüsünde eksik işleyici fonksiyonları:', [...missing].sort());
  return [...missing];
}
