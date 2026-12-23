// TradeLog — Kalıcı depolama anahtar sabitleri (IndexedDB adı/sürümü/store, taslak anahtarı). Diğer
// localStorage anahtarları (tradelog_v3, tradelog_v3_backup, tradelog_compact, tradelog_sync_)
// kullanıldıkları yerde dize olarak duruyor.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

// Trades stored in IndexedDB (unlimited capacity vs localStorage's 5-10MB limit)
// localStorage used as legacy fallback and for migration

// ── INDEXEDDB STORAGE LAYER ──
export const DB_NAME = 'tradelog_db';
export const DB_VERSION = 1;
export const STORE_NAME = 'trades';

// ── TASLAK OTOMATİK KAYIT ──
export const DRAFT_KEY = 'tradelog_draft';
