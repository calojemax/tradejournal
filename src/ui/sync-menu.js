// TradeLog — Senkron düğmesi ve açılır menü (dışarı tıklayınca kapanır).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { cloud } from '../state/store.js';
import { showToast } from './toast.js';
import { cloudSignIn } from '../sync/firebase.js';

export function syncButtonClick() {
  if (!cloud.auth) { showToast('⚠️ Bulut servisi yüklenemedi (internet?)', 'err'); return; }
  if (!cloud.user) { cloudSignIn(); return; }
  const m = document.getElementById('sync-menu');
  m.style.display = m.style.display === 'none' ? 'block' : 'none';
}
document.addEventListener('click', e => {
  const m = document.getElementById('sync-menu');
  if (m && m.style.display !== 'none' && !m.contains(e.target) && e.target.id !== 'sync-btn' && !e.target.closest('#sync-btn')) {
    m.style.display = 'none';
  }
});
