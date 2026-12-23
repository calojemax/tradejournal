// TradeLog — Geri tuşu → açık modalı kapat (history + MutationObserver).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  cropperInstance, setActiveCloseId, setCropperInstance, setActiveAddPositionId,
  setActivePartialCloseId,
} from '../state/store.js';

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
