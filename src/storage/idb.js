// TradeLog — IndexedDB erişimi (tradelog_db / trades / 'all') ve localStorage → IndexedDB geçişi.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades, setTrades } from '../state/store.js';
import { DB_NAME, DB_VERSION, STORE_NAME } from './keys.js';
import { readLegacyTrades } from './legacy.js';

let dbInstance = null;
let dbReady = false;

function openDB() {
  if (dbInstance) return Promise.resolve(dbInstance);
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB not supported')); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = e => { dbInstance = e.target.result; dbReady = true; resolve(dbInstance); };
    req.onerror = e => reject(e.target.error);
  });
}

async function dbLoadTrades() {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_NAME], 'readonly');
      const req = tx.objectStore(STORE_NAME).get('all');
      req.onsuccess = e => resolve(e.target.result || null);
      req.onerror = e => reject(e.target.error);
    });
  } catch (err) {
    console.warn('[db] Load failed, using localStorage:', err);
    return null;
  }
}

export async function dbSaveTrades(tradesArray) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME], 'readwrite');
    tx.objectStore(STORE_NAME).put(tradesArray, 'all');
    tx.oncomplete = () => resolve({ ok: true });
    tx.onerror = () => reject(tx.error || new Error('Transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export async function initStorage() {
  const dbTrades = await dbLoadTrades();
  // G-14 (Kart 6): IndexedDB'de 'all' anahtarı VARSA (boş dizi dahil) kaynak odur. Eskiden yalnızca
  // dolu dizi kabul ediliyordu; göçten sonra işlemler tek tek silinince [] kalıyor, eski tradelog_v3
  // yeniden yükleniyor ve silinen işlemler geri dönüyordu. Göç yalnızca anahtar hiç yokken (null) yapılır.
  if (Array.isArray(dbTrades)) {
    // IndexedDB has data, use it
    setTrades(dbTrades);
    console.log('[storage] Loaded', trades.length, 'trades from IndexedDB');
  } else {
    // Migration: localStorage → IndexedDB
    const legacy = readLegacyTrades(); // G-15: bozuk değer uygulamayı durdurmaz
    if (legacy.length > 0) {
      setTrades(legacy);
      try {
        await dbSaveTrades(trades);
        console.log('[migration] Moved', trades.length, 'trades to IndexedDB');
        // Keep localStorage as backup for now, clear later if desired
      } catch (err) {
        console.warn('[migration] Failed:', err);
      }
    }
  }
}
