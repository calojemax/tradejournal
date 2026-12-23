// TradeLog — Kaydetme: IndexedDB + tradelog_v3_backup yedeği, ardından bulut push isteği.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../state/store.js';
import { requestCloudPush } from '../sync/push-hook.js';
import { showToast } from '../ui/toast.js';
import { dbSaveTrades } from './idb.js';

// Fire-and-forget save: writes to IndexedDB in background.
// localStorage used as small backup (first 100 trades without screenshots) for safety.
let _pendingSaves = 0;
export function saveData() {
  _pendingSaves++;
  dbSaveTrades(trades).then(() => {
    // Optional lightweight localStorage backup (trade metadata only, no screenshots)
    try {
      const slim = trades.slice(0, 100).map(t => {
        const { screenshot, closeScreenshot, ...rest } = t;
        return rest;
      });
      localStorage.setItem('tradelog_v3_backup', JSON.stringify(slim));
    } catch(e) { /* ignore - backup is optional */ }
  }).catch(err => {
    console.error('[saveData] IndexedDB failed:', err);
    showToast(`⚠️ Kaydedilemedi: ${err.name || err.message || 'Hata'}`, 'err');
  }).finally(() => _pendingSaves--);
  requestCloudPush();
  return { ok: true }; // Optimistic - IndexedDB rarely fails
}
