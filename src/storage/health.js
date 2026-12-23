// TradeLog — Depolama sağlık uyarısı.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../state/store.js';
import { showToast } from '../ui/toast.js';

export function checkStorageHealth() {
  try {
    const size = (JSON.stringify(trades).length / 1024 / 1024);
    // Only warn for extreme usage now that we use IndexedDB (which supports much more)
    if (size > 50) {
      console.warn(`[storage] Very high usage: ${size.toFixed(2)}MB`);
    }
    // Check IndexedDB availability
    if (!window.indexedDB) {
      setTimeout(() => showToast('⚠️ IndexedDB kullanılamıyor — localStorage limitine takılabilirsin', 'err'), 1500);
    }
  } catch(e) {}
}
