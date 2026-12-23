// TradeLog — legacy geçiş modülü (Aşama 2, Kart 4).
//
// Kart 3'te index.html'deki iki satır içi <script> bloğu burada birleşmişti. Kart 4'te kod
// src/ altındaki modüllere taşınıyor (harita: docs/raporlar/asama2-kart4-moduller.md);
// fonksiyon gövdelerinin mantığı değişmedi. Paylaşılan durum src/state/store.js'te.
// Bu dosya, henüz taşınmamış kodu ve satır içi işleyicilerin çağırdığı fonksiyonların
// dışa aktarımlarını (src/legacy/expose-globals.js bunları window'a açar) tutar.

import {
  cropperInstance, setActiveCloseId, setCropperInstance, setActiveAddPositionId,
  setActivePartialCloseId,
} from '../state/store.js';
import { initStorage } from '../storage/idb.js';
import { checkStorageHealth } from '../storage/health.js';
import { updateStats } from '../features/analytics/stats.js';
import { updateDisciplineWarnings } from '../features/discipline/warnings.js';
import { renderTradeList } from '../features/trades/list.js';
import { cloudInit } from '../sync/firebase.js';
import { enhanceImageDrops } from '../features/images/capture.js';
import { onMarketChange } from '../features/trades/symbols.js';
import { loadDraft, attachDraftListeners } from '../features/trades/draft.js';

async function init() {
  const now = new Date();
  document.getElementById('f-date').value = now.toISOString().slice(0,10);
  // Load trades from IndexedDB (async). Falls back to localStorage if IndexedDB unavailable.
  await initStorage();
  renderTradeList();
  updateStats();
  attachDraftListeners();
  loadDraft();
  updateDisciplineWarnings();
  attachHandleListeners();
  loadCompactPref();
  onMarketChange();
  checkStorageHealth();
  enhanceImageDrops();
  cloudInit();
}

// ── MODAL HANDLE & SWIPE TO CLOSE ──
function closeAnyModal() {
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  overlays.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
    }
  });
  setActiveCloseId(null);
  setActiveAddPositionId(null);
  setActivePartialCloseId(null);
  window.CLOSE_ID = null;
}

function attachHandleListeners() {
  document.querySelectorAll('.modal-handle').forEach(handle => {
    if (handle.dataset.attached) return;
    handle.dataset.attached = '1';
    // Tap to close
    handle.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAnyModal();
    });
    // Swipe down to close
    let startY = null;
    const modal = handle.closest('.modal');
    handle.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
    }, { passive: true });
    handle.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0 && modal) modal.style.transform = `translateY(${Math.min(dy, 200)}px)`;
    }, { passive: true });
    handle.addEventListener('touchend', (e) => {
      if (startY === null) return;
      const dy = (e.changedTouches[0].clientY) - startY;
      if (modal) modal.style.transform = '';
      if (dy > 60) closeAnyModal();
      startY = null;
    });
  });
}

// ── COMPACT VIEW ──
function toggleCompact(btn) {
  const on = !document.body.classList.contains('compact');
  document.body.classList.toggle('compact', on);
  btn.classList.toggle('active', on);
  localStorage.setItem('tradelog_compact', on ? '1' : '0');
}

function loadCompactPref() {
  if (localStorage.getItem('tradelog_compact') === '1') {
    document.body.classList.add('compact');
    const btn = document.getElementById('compact-toggle');
    if (btn) btn.classList.add('active');
  }
}

// Close any open modal when user presses back instead of leaving the page
(function() {
  let modalOpenInHistory = false;

  // Override modal open functions to push history state
  function pushModalState() {
    if (!modalOpenInHistory) {
      history.pushState({ modal: true }, '');
      modalOpenInHistory = true;
    }
  }

  function popModalState() {
    if (modalOpenInHistory) {
      modalOpenInHistory = false;
      // Don't call history.back() here - already happening
    }
  }

  // Watch for modal class changes
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  const observers = overlays.map(id => {
    const el = document.getElementById(id);
    if (!el) return null;
    return new MutationObserver(() => {
      if (el.classList.contains('open')) {
        pushModalState();
      }
    });
  });
  observers.forEach((obs, i) => {
    if (obs) {
      const el = document.getElementById(overlays[i]);
      obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });

  // Watch crop modal too
  const cropModal = document.getElementById('crop-modal');
  if (cropModal) {
    new MutationObserver(() => {
      if (cropModal.style.display !== 'none' && cropModal.style.display !== '') {
        pushModalState();
      }
    }).observe(cropModal, { attributes: true, attributeFilter: ['style'] });
  }

  window.addEventListener('popstate', () => {
    // Close all open modals
    let closed = false;
    overlays.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.classList.contains('open')) {
        el.classList.remove('open');
        closed = true;
      }
    });
    if (cropModal && cropModal.style.display === 'flex') {
      cropModal.style.display = 'none';
      if (cropperInstance) {
        cropperInstance.destroy();
        setCropperInstance(null);
      }
      closed = true;
    }
    if (closed) {
      setActiveCloseId(null);
      setActiveAddPositionId(null);
      setActivePartialCloseId(null);
      window.CLOSE_ID = null;
    }
    modalOpenInHistory = false;
  });
})();

// ── window köprüsü için dışa aktarımlar (bkz. expose-globals.js): satır içi işleyicilerin çağırdığı 58 fonksiyon ──
export {
  toggleCompact,
};
export { setReviewPeriod } from '../features/review/review.js';
export { closeChecklist, toggleCheck } from '../features/discipline/checklist.js';
export { deleteTrade, setFilter } from '../features/trades/list.js';
export { downloadJsonBackup, restoreJsonBackup } from '../features/export/json-backup.js';
export { exportToExcel } from '../features/export/excel.js';
export { resetAllData } from '../storage/reset.js';
export { cloudSignOut, cloudSyncNow } from '../sync/firebase.js';
export { syncButtonClick } from '../ui/sync-menu.js';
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
// Başlatma (src/main.js çağırır):
export { init };
