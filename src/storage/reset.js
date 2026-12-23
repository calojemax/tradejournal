// TradeLog — Tüm veriyi sıfırlama (persist.js'ten ayrı: liste/istatistik yenilemesi persist ↔ list döngüsü
// kurmasın).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { cloud, setTrades } from '../state/store.js';
import { showToast } from '../ui/toast.js';
import { saveData } from './persist.js';
import { updateStats } from '../features/analytics/stats.js';
import { renderTradeList } from '../features/trades/list.js';

export function resetAllData() {
  const cloudWarn = cloud.user ? '\n\n⚠️ Bulut hesabındaki veriler de silinir — tüm cihazlardan kaybolur!' : '';
  if (confirm('Tüm işlemleri silmek istediğine emin misin? Bu işlem geri alınamaz.' + cloudWarn)) {
    setTrades([]);
    saveData();
    // Also clear legacy localStorage
    try { localStorage.removeItem('tradelog_v3'); localStorage.removeItem('tradelog_v3_backup'); } catch(e) {}
    renderTradeList();
    updateStats();
    showToast('✓ Tüm veriler silindi');
  }
}
