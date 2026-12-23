// TradeLog — Uygulama başlatma sırası (src/main.js çağırır).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { initStorage } from './storage/idb.js';
import { checkStorageHealth } from './storage/health.js';
import { updateStats } from './features/analytics/stats.js';
import { updateDisciplineWarnings } from './features/discipline/warnings.js';
import { renderTradeList } from './features/trades/list.js';
import { cloudInit } from './sync/firebase.js';
import { enhanceImageDrops } from './features/images/capture.js';
import { onMarketChange } from './features/trades/symbols.js';
import { loadDraft, attachDraftListeners } from './features/trades/draft.js';
import { attachHandleListeners } from './ui/modals.js';
import { loadCompactPref } from './ui/compact.js';

export async function init() {
  const now = new Date();
  document.getElementById('f-date').value = now.toISOString().slice(0,10);
  // Load trades from IndexedDB (async). Falls back to localStorage if IndexedDB unavailable.
  await initStorage();
  renderTradeList();
  updateStats();
  attachDraftListeners();
  loadDraft();
  updateDisciplineWarnings();
  attachHandleListeners();
  loadCompactPref();
  onMarketChange();
  checkStorageHealth();
  enhanceImageDrops();
  cloudInit();
}
