// TradeLog — Geri tuşu → açık modalı kapat (history + MutationObserver).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı.
// Kart 3.3: kapatma mantığı closeHistoryModals() / isHistoryModalOpen() olarak dışa açıldı; yerel
// uygulamanın donanım geri tuşu (ui/native-back.js) aynı mantığı kullanır. Web davranışı aynı.

import {
  cropperInstance, setActiveCloseId, setCropperInstance, setActiveAddPositionId,
  setActivePartialCloseId,
} from '../state/store.js';

// Geri tuşunun kapattığı modallar (sınıf 'open') ve kırpma modalı (style.display = 'flex').
const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
const cropModal = () => document.getElementById('crop-modal');

/** Geri tuşunun kapatacağı bir modal açık mı? */
export function isHistoryModalOpen() {
  const crop = cropModal();
  return overlays.some(id => document.getElementById(id)?.classList.contains('open')) ||
    !!(crop && crop.style.display === 'flex');
}

/** Açık modalların hepsini kapatır (popstate işleyicisinin gövdesi). Bir şey kapandıysa true. */
export function closeHistoryModals() {
  let closed = false;
  overlays.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
      closed = true;
    }
  });
  const crop = cropModal();
  if (crop && crop.style.display === 'flex') {
    crop.style.display = 'none';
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
  }
  return closed;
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

  // Watch for modal class changes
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
  const crop = cropModal();
  if (crop) {
    new MutationObserver(() => {
      if (crop.style.display !== 'none' && crop.style.display !== '') {
        pushModalState();
      }
    }).observe(crop, { attributes: true, attributeFilter: ['style'] });
  }

  window.addEventListener('popstate', () => {
    // Close all open modals
    closeHistoryModals();
    modalOpenInHistory = false;
  });
})();
