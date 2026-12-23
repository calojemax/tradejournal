// TradeLog — Senkron düğmesi ve açılır menü (dışarı tıklayınca kapanır).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { cloud } from '../state/store.js';
import { showToast } from './toast.js';
import { cloudSignIn } from '../sync/firebase.js';

export function syncButtonClick() {
  if (!cloud.auth) { showToast('⚠️ Bulut servisi yüklenemedi (internet?)', 'err'); return; }
  if (!cloud.user) { cloudSignIn(); return; }
  const m = document.getElementById('sync-menu');
  const wasLocal = m.classList.contains('local-only');
  m.classList.remove('local-only');
  m.style.display = m.style.display === 'none' || wasLocal ? 'block' : 'none';
}

// G-20 / TR-157 (Kart 6, CEO kararı): girişsiz kullanıcı da JSON yedeği indirip geri yükleyebilir.
// Aynı #sync-menu, yalnızca "JSON yedek indir" ve "Yedekten geri yükle" düğmeleriyle açılır; dosya biçimi ve
// geri yükleme akışı (downloadJsonBackup / restoreJsonBackup) girişli kullanıcınınkiyle aynı. Düğme
// (#backup-btn) yalnızca oturum kapalıyken görünür (setSyncStatus); girişli kullanıcının akışı değişmez.
export function backupButtonClick() {
  const m = document.getElementById('sync-menu');
  const open = m.style.display !== 'none' && m.classList.contains('local-only');
  m.classList.add('local-only');
  m.style.display = open ? 'none' : 'block';
}
document.addEventListener('click', e => {
  const m = document.getElementById('sync-menu');
  if (m && m.style.display !== 'none' && !m.contains(e.target) && e.target.id !== 'sync-btn' && !e.target.closest('#sync-btn') && !e.target.closest('#backup-btn')) {
    m.style.display = 'none';
  }
});
