// TradeLog — Senkron durum göstergesi (düğme rengi ve menü metni).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { cloud } from '../state/store.js';

// ── UI ──
export function setSyncStatus(s) {
  cloud.status = s;
  const btn = document.getElementById('sync-btn');
  if (!btn) return;
  // G-20: girişsiz yedek düğmesi yalnızca oturum kapalıyken görünür
  const backupBtn = document.getElementById('backup-btn');
  if (backupBtn) backupBtn.style.display = cloud.user ? 'none' : '';
  const colors = { ok: 'var(--green)', syncing: 'var(--orange)', offline: 'var(--red)', error: 'var(--red)' };
  if (!cloud.user) {
    btn.innerHTML = '☁ GİRİŞ';
    btn.style.borderColor = 'var(--accent)'; btn.style.color = 'var(--accent)';
  } else {
    btn.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${colors[s] || 'var(--muted)'};margin-right:6px;vertical-align:middle"></span>BULUT`;
    btn.style.borderColor = colors[s] || 'var(--muted)'; btn.style.color = 'var(--text)';
  }
  const labels = { ok: '✓ Senkronize', syncing: '⟳ Senkronize ediliyor…', offline: '⚠ Çevrimdışı — bağlanınca gönderilecek', error: '⚠ Senkronizasyon hatası', off: '' };
  const st = document.getElementById('sync-menu-status');
  if (st) { st.textContent = labels[s] || ''; st.style.color = colors[s] || 'var(--muted)'; }
}
