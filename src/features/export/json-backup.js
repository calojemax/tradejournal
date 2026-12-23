// TradeLog — JSON yedek indir / geri yükle.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { renderTradeList } from '../trades/list.js';

// ── JSON YEDEK ──
export function downloadJsonBackup() {
  const blob = new Blob([JSON.stringify(trades)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tradelog-yedek-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showToast('✓ Yedek indirildi (' + trades.length + ' işlem)');
}
export function restoreJsonBackup(input) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch (e) { showToast('⚠️ Geçersiz yedek dosyası', 'err'); return; }
    if (!Array.isArray(data)) { showToast('⚠️ Geçersiz yedek dosyası', 'err'); return; }
    if (!confirm(data.length + ' işlem içeren yedek yüklensin mi?\nAynı işlemler yedekteki haliyle güncellenir, eksikler eklenir. Hiçbir şey silinmez.')) return;
    let added = 0, updated = 0;
    data.forEach(t => {
      if (!t || t.id == null) return;
      const idx = trades.findIndex(x => String(x.id) === String(t.id));
      if (idx >= 0) { trades[idx] = t; updated++; } else { trades.push(t); added++; }
    });
    trades.sort((a, b) => Number(b.id) - Number(a.id));
    saveData(); renderTradeList(); updateStats();
    document.getElementById('sync-menu').style.display = 'none';
    showToast(`✓ ${added} eklendi, ${updated} güncellendi`);
  };
  reader.readAsText(file);
}
