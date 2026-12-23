// TradeLog — Senkron durum göstergesi (düğme rengi ve menü metni).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı.
// G-41: 'syncing' durumu SYNC_WAIT_MS boyunca başka bir duruma geçmezse (ağ "bağlı" görünüyor ama sunuculara
// ulaşılamıyor: kapalı portal, DNS/engelleme) gösterge "Bağlantı bekleniyor"a döner. Yalnızca GÖSTERİM:
// cloud.status 'syncing' kalır; senkron/veri mantığı değişmez. Bir sonraki durum değişikliğinde (ör. sunucu
// yanıt verince 'ok') gösterge normale döner.

import { cloud } from '../state/store.js';

export const SYNC_WAIT_MS = 15000;
let waitTimer = null;
let waiting = false; // gösterge "Bağlantı bekleniyor"da mı

function clearWait() {
  clearTimeout(waitTimer);
  waitTimer = null;
  waiting = false;
}

// ── UI ──
export function setSyncStatus(s) {
  const prev = cloud.status;
  cloud.status = s;
  if (s !== 'syncing' || !cloud.user) clearWait();
  // Yeni başlayan 'syncing' süreyi başlatır; süregiden 'syncing' içindeki tekrar çağrılar (ör. yeni gönderim) sayacı sıfırlamaz
  else if (prev !== 'syncing' || (!waitTimer && !waiting)) {
    clearWait();
    waitTimer = setTimeout(() => {
      waitTimer = null;
      if (cloud.status === 'syncing' && cloud.user) { waiting = true; renderSyncStatus(); }
    }, SYNC_WAIT_MS);
  }
  renderSyncStatus();
}

function renderSyncStatus() {
  const s = cloud.status;
  const shown = waiting && s === 'syncing' ? 'waiting' : s;
  const btn = document.getElementById('sync-btn');
  if (!btn) return;
  btn.dataset.syncShown = shown;
  // G-20: girişsiz yedek düğmesi yalnızca oturum kapalıyken görünür
  const backupBtn = document.getElementById('backup-btn');
  if (backupBtn) backupBtn.style.display = cloud.user ? 'none' : '';
  const colors = { ok: 'var(--green)', syncing: 'var(--orange)', waiting: 'var(--red)', offline: 'var(--red)', error: 'var(--red)', deleting: 'var(--red)' };
  if (!cloud.user) {
    btn.innerHTML = '☁ GİRİŞ';
    btn.style.borderColor = 'var(--accent)'; btn.style.color = 'var(--accent)';
  } else {
    btn.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${colors[shown] || 'var(--muted)'};margin-right:6px;vertical-align:middle"></span>BULUT`;
    btn.style.borderColor = colors[shown] || 'var(--muted)'; btn.style.color = 'var(--text)';
  }
  const labels = {
    ok: '✓ Senkronize', syncing: '⟳ Senkronize ediliyor…',
    waiting: '⚠ Bağlantı bekleniyor — sunucuya ulaşılamıyor, bağlanınca gönderilecek',
    offline: '⚠ Çevrimdışı — bağlanınca gönderilecek', error: '⚠ Senkronizasyon hatası', off: '',
    // Kart 3.4: hesap silme sürüyor ya da yarım kaldı (senkron durduruldu)
    deleting: '⚠ Hesap silme sürüyor ya da yarım kaldı — senkron durduruldu',
  };
  const st = document.getElementById('sync-menu-status');
  if (st) { st.textContent = labels[shown] || ''; st.style.color = colors[shown] || 'var(--muted)'; }
}
