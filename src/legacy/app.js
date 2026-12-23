// TradeLog — legacy geçiş dosyası (Aşama 2, Kart 4).
//
// Kart 3'te index.html'deki iki satır içi <script> bloğu burada birleşmişti. Kart 4'te bütün kod
// src/ altındaki modüllere taşındı (harita: docs/raporlar/asama2-kart4-moduller.md); paylaşılan
// durum src/state/store.js'te, başlatma src/init.js'te.
// Bu dosyada artık kod yok: yalnızca satır içi işleyicilerin (onclick/oninput/onchange) çağırdığı
// fonksiyonları modüllerinden yeniden dışa aktarıyor; src/legacy/expose-globals.js bunları
// window'a açar. İşleyiciler data-action + tek delegasyon dinleyicisine dönüşünce (plan §1.7
// adım 2) bu dosya ve köprü kalkar.

// ── window köprüsü için dışa aktarımlar (bkz. expose-globals.js): satır içi işleyicilerin çağırdığı 58 fonksiyon ──
export { setReviewPeriod } from '../features/review/review.js';
export { closeChecklist, toggleCheck } from '../features/discipline/checklist.js';
export { deleteTrade, setFilter } from '../features/trades/list.js';
export { downloadJsonBackup, restoreJsonBackup } from '../features/export/json-backup.js';
export { openPnlRepair } from '../features/data/pnl-repair-ui.js';
export { exportToExcel } from '../features/export/excel.js';
export { resetAllData } from '../storage/reset.js';
export { cloudSignOut, cloudSyncNow } from '../sync/firebase.js';
export { syncButtonClick, backupButtonClick, openAccountDeletion } from '../ui/sync-menu.js';
export { cancelCrop, confirmCrop, openCropModal, openCropModalForClose } from '../features/images/cropper.js';
export {
  handleCloseScreenshot, handleScreenshot, removeCloseScreenshot, removeScreenshot,
} from '../features/images/screenshots.js';
export { captureScreenTo, pasteImageTo } from '../features/images/capture.js';
export { switchPage } from '../ui/pages.js';
export { onMarketChange, onSymbolPresetChange } from '../features/trades/symbols.js';
export { checkOtherStrategy, clearFibButtons, selectFibLevel } from '../features/trades/strategy.js';
export {
  recalc, recalcEntry, setDir, setPlan, setSetupQuality, setTradeStatus, toggleMistake,
} from '../features/trades/entry-form.js';
export {
  handleInlineCloseScreenshot, removeInlineCloseScreenshot, setInlineReview, toggleInlineMistake,
} from '../features/trades/inline-review.js';
export {
  closeAddPositionModal, closePartialCloseModal, confirmAddPosition, confirmPartialClose,
  openAddPositionModal, openPartialCloseModal, recalcAddPosition, recalcPartialClose,
} from '../features/trades/positions.js';
export { editTrade, showDetail } from '../features/trades/detail.js';
export { closeTrade, openCloseModal, recalcClose, setReview } from '../features/trades/close.js';
export { applyDraft, discardDraft } from '../features/trades/draft.js';
export { confirmChecklist, saveTrade } from '../features/trades/save.js';
export { toggleCompact } from '../ui/compact.js';
