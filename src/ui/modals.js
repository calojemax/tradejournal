// TradeLog — Ortak modal kapatma, tutamaçtan kaydırarak kapatma.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { setActiveCloseId, setActiveAddPositionId, setActivePartialCloseId } from '../state/store.js';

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

export function attachHandleListeners() {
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
