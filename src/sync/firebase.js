// TradeLog — Bulut senkronu: users/{uid}/trades/{tradeId} → { data: JSON-dize, u }. Auth, pull (onSnapshot),
// push, hesap değiştirme korumaları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades, cloud, setTrades } from '../state/store.js';
import { registerCloudPush } from './push-hook.js';
import { cyrb53, tradeHash } from '../lib/hash.js';
import { firebaseConfig } from '../config/firebase-config.js';
import { showToast } from '../ui/toast.js';
import { shrinkImage } from '../features/images/compress.js';
import { dbSaveTrades } from '../storage/idb.js';
import { saveData } from '../storage/persist.js';
import { updateStats } from '../features/analytics/stats.js';
import { updateAnalytics } from '../features/analytics/analytics.js';
import { renderReview } from '../features/review/review.js';
import { renderTradeList } from '../features/trades/list.js';
import { downloadJsonBackup } from '../features/export/json-backup.js';
import { setSyncStatus } from './status.js';

const CLOUD_MAX_BYTES = 950000; // Firestore doc limit is ~1 MiB

function cloudSyncedKey() { return 'tradelog_sync_' + cloud.user.uid; }
function cloudLoadSynced() {
  try { cloud.synced = JSON.parse(localStorage.getItem(cloudSyncedKey()) || '{}'); } catch (e) { cloud.synced = {}; }
}
function cloudSaveSynced() {
  if (!cloud.user) return;
  try { localStorage.setItem(cloudSyncedKey(), JSON.stringify(cloud.synced)); } catch (e) {}
}
function tradesCol() {
  return cloud.db.collection('users').doc(cloud.user.uid).collection('trades');
}

// ── AUTH ──
export function cloudInit() {
  if (typeof firebase === 'undefined') { console.warn('[cloud] Firebase SDK not loaded'); return; }
  try {
    firebase.initializeApp(firebaseConfig);
    cloud.auth = firebase.auth();
    cloud.db = firebase.firestore();
  } catch (e) { console.error('[cloud] init failed', e); return; }

  cloud.auth.getRedirectResult().catch(e => console.warn('[cloud] redirect result', e));
  cloud.auth.onAuthStateChanged(user => {
    if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
    cloud.user = user || null;
    cloud.initialSynced = false;
    if (user) {
      document.getElementById('sync-menu-user').textContent = user.email || user.displayName || '';
      cloudLoadSynced();
      cloudDropForeign(user.uid);
      cloudSubscribe();
    } else {
      document.getElementById('sync-menu').style.display = 'none';
    }
    setSyncStatus(user ? (navigator.onLine ? 'syncing' : 'offline') : 'off');
  });

  window.addEventListener('online', () => { if (cloud.user) { setSyncStatus('syncing'); cloudSchedulePush(); } });
  window.addEventListener('offline', () => { if (cloud.user) setSyncStatus('offline'); });
}

export function cloudSignIn() {
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  cloud.auth.signInWithPopup(provider).then(() => {
    showToast('✓ Giriş yapıldı — senkronize ediliyor');
  }).catch(e => {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) {
      cloud.auth.signInWithRedirect(provider);
    } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      console.error('[cloud] sign-in', e);
      showToast('⚠️ Giriş hatası: ' + (e.code || e.message), 'err');
    }
  });
}

// Yerel görünümü boşalt (hesap verisi kendi bulutunda durur). Eski tradelog_v3 de silinir;
// yoksa IndexedDB boşken initStorage onu geri yükler ve bir sonraki hesaba gider.
function cloudClearLocalView() {
  setTrades([]);
  try { localStorage.removeItem('tradelog_v3'); } catch (e) {}
  saveData();
  renderTradeList(); updateStats();
  if (document.getElementById('page-analytics')?.classList.contains('active')) updateAnalytics();
  if (document.getElementById('page-review')?.classList.contains('active')) renderReview();
}

export async function cloudSignOut() {
  if (!confirm('Çıkış yapılsın mı?\nVerilerin hesabında kalır; bu cihazdaki görünüm temizlenir, tekrar girince geri gelir.')) return;
  const uid = cloud.user.uid;
  // Önce bekleyen değişiklikleri bu hesabın kendi bulutuna gönder (en çok ~8 sn)
  clearTimeout(cloud.pushTimer);
  if (cloud.initialSynced && navigator.onLine) {
    cloudPush();
    for (let i = 0; i < 80 && cloud.pushing; i++) await new Promise(r => setTimeout(r, 100));
  }
  const unsent = trades.filter(t => tradeHash(t) !== cloud.synced[String(t.id)]).length;
  if (unsent) {
    if (!confirm(`⚠️ ${unsent} işlem buluta henüz gönderilemedi (çevrimdışı olabilirsin).\nÇıkışta bu cihazdaki kopyaları temizlenir.\n\nTamam: önce JSON yedeği indir, sonra çıkış yap\nİptal: çıkışı iptal et`)) return;
    downloadJsonBackup();
  }
  await cloud.auth.signOut();
  if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
  cloud.user = null; cloud.initialSynced = false; clearTimeout(cloud.pushTimer);
  // Haritayı da sil: kalırsa aynı hesapla dönüşte bulut kayıtları "burada silinmiş" sanılıp buluttan silinir
  try { localStorage.removeItem('tradelog_sync_' + uid); } catch (e) {}
  cloudClearLocalView();
  showToast('Çıkış yapıldı');
}

// Yerelde, başka bir hesabın senkron haritasında (tradelog_sync_{uid}) bulunan işlemler o hesaba aittir:
// bu hesaba yüklenmez, görünümden kaldırılır. Haritası olmayan (hesapsız) işlemler eskisi gibi taşınır.
function cloudDropForeign(uid) {
  const maps = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('tradelog_sync_') && k !== 'tradelog_sync_' + uid) {
      try { maps.push({ k, m: JSON.parse(localStorage.getItem(k) || '{}') }); } catch (e) {}
    }
  }
  const foreign = trades.filter(t => cloud.synced[String(t.id)] === undefined && maps.some(o => o.m[String(t.id)] !== undefined));
  if (!foreign.length) return;
  const unsent = foreign.filter(t => !maps.some(o => o.m[String(t.id)] === tradeHash(t))).length;
  if (unsent && confirm(`⚠️ Bu cihazda başka bir hesaba ait ${foreign.length} işlem var; ${unsent} tanesinde o hesaba gönderilmemiş değişiklik olabilir.\nBu hesaba yüklenmeyecek ve görünümden kaldırılacak (o hesapla girince geri gelir).\n\nKaldırmadan önce JSON yedeği indirilsin mi?`)) downloadJsonBackup();
  const ids = new Set(foreign.map(t => String(t.id)));
  // Sahip hesabın haritasından da çıkar: o hesapla dönüşte buluttan yeniden indirilsin, silinmesin
  maps.forEach(o => {
    let ch = false;
    ids.forEach(id => { if (o.m[id] !== undefined) { delete o.m[id]; ch = true; } });
    if (ch) try { localStorage.setItem(o.k, JSON.stringify(o.m)); } catch (e) {}
  });
  setTrades(trades.filter(t => !ids.has(String(t.id))));
  try { localStorage.removeItem('tradelog_v3'); } catch (e) {}
  saveData();
  renderTradeList(); updateStats();
  showToast(`Başka hesaba ait ${foreign.length} işlem bu hesaba yüklenmedi`);
}

// ── PULL: cloud → local ──
function cloudSubscribe() {
  cloud.unsub = tradesCol().onSnapshot({ includeMetadataChanges: false }, snap => {
    let changed = false;

    snap.docChanges().forEach(ch => {
      const id = ch.doc.id;
      const idx = trades.findIndex(t => String(t.id) === id);

      if (ch.type === 'removed') {
        if (idx >= 0 && tradeHash(trades[idx]) === cloud.synced[id]) { trades.splice(idx, 1); changed = true; }
        delete cloud.synced[id];
        return;
      }
      if (ch.doc.metadata.hasPendingWrites) return; // our own write echo

      const d = ch.doc.data();
      if (!d || typeof d.data !== 'string') return;
      const rh = cyrb53(d.data);

      if (idx >= 0) {
        const lh = tradeHash(trades[idx]);
        if (lh === rh) { cloud.synced[id] = rh; return; }
        const localDirty = lh !== cloud.synced[id];
        if (localDirty && (trades[idx]._u || 0) > (d.u || 0)) return; // local is newer; push will win
        trades[idx] = JSON.parse(d.data);
        cloud.synced[id] = rh; changed = true;
      } else {
        // Known version but missing locally → deleted here, deletion pending push
        if (cloud.synced[id] === rh) return;
        const t = JSON.parse(d.data);
        const pos = trades.findIndex(x => Number(x.id) < Number(t.id)); // keep newest-first order
        if (pos === -1) trades.push(t); else trades.splice(pos, 0, t);
        cloud.synced[id] = rh; changed = true;
      }
    });

    // First server snapshot: detect trades deleted on other devices while this one was away
    if (!cloud.initialSynced && !snap.metadata.fromCache) {
      const remoteIds = new Set(snap.docs.map(d => d.id));
      for (let i = trades.length - 1; i >= 0; i--) {
        const id = String(trades[i].id);
        if (!remoteIds.has(id) && cloud.synced[id] !== undefined) {
          if (tradeHash(trades[i]) === cloud.synced[id]) { trades.splice(i, 1); changed = true; }
          delete cloud.synced[id];
        }
      }
      Object.keys(cloud.synced).forEach(id => { if (!remoteIds.has(id)) delete cloud.synced[id]; });
      cloud.initialSynced = true;
    }

    cloudSaveSynced();
    if (changed) {
      dbSaveTrades(trades).catch(err => console.error('[cloud] local save', err));
      renderTradeList(); updateStats();
      if (document.getElementById('page-analytics')?.classList.contains('active')) updateAnalytics();
      if (document.getElementById('page-review')?.classList.contains('active')) renderReview();
    }
    if (cloud.initialSynced) cloudPush();
  }, err => {
    console.error('[cloud] snapshot', err);
    setSyncStatus('error');
    showToast('⚠️ Bulut okunamadı: ' + (err.code || err.message), 'err');
  });
}

// ── PUSH: local → cloud ──
function cloudSchedulePush() {
  if (!cloud.user) return;
  clearTimeout(cloud.pushTimer);
  cloud.pushTimer = setTimeout(cloudPush, 1200);
}
// saveData() bunu requestCloudPush() ile çağırır (bkz. sync/push-hook.js).
registerCloudPush(cloudSchedulePush);

export function cloudSyncNow() {
  if (!cloud.user) return;
  setSyncStatus(navigator.onLine ? 'syncing' : 'offline'); // A2-24
  cloudPush();
}
async function fitTradeForCloud(t) {
  const steps = [[1280, 0.6], [1024, 0.55], [800, 0.5], [640, 0.45]];
  for (const [dim, q] of steps) {
    if (new TextEncoder().encode(JSON.stringify(t)).length <= CLOUD_MAX_BYTES) return true;
    for (const k of ['screenshot', 'closeScreenshot']) {
      if (typeof t[k] === 'string' && t[k].startsWith('data:image')) t[k] = await shrinkImage(t[k], dim, q);
    }
  }
  return new TextEncoder().encode(JSON.stringify(t)).length <= CLOUD_MAX_BYTES;
}

async function cloudPush() {
  if (!cloud.user || !cloud.initialSynced) return;
  if (cloud.pushing) { cloud.pushAgain = true; return; }
  cloud.pushing = true;
  const col = tradesCol();
  let localModified = false, failed = false;

  try {
    const localIds = new Set();
    const jobs = [];
    for (const t of trades) {
      const id = String(t.id);
      localIds.add(id);
      if (tradeHash(t) === cloud.synced[id]) continue;
      jobs.push(async () => {
        t._u = Date.now(); localModified = true;
        if (!(await fitTradeForCloud(t))) { console.warn('[cloud] trade too large, skipped', id); failed = true; return; }
        const str = JSON.stringify(t);
        await col.doc(id).set({ data: str, u: t._u });
        cloud.synced[id] = cyrb53(str);
        cloudSaveSynced();
      });
    }
    Object.keys(cloud.synced).forEach(id => {
      if (!localIds.has(id)) jobs.push(async () => {
        await col.doc(id).delete();
        delete cloud.synced[id];
        cloudSaveSynced();
      });
    });

    if (jobs.length) {
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      // run 4 at a time
      let i = 0;
      const worker = async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { failed = true; console.error('[cloud] write', e); } } };
      await Promise.all([worker(), worker(), worker(), worker()]);
    }
    if (localModified) await dbSaveTrades(trades).catch(() => {});
    // A2-24 / G-37 (Kart 6): çevrimdışıyken gönderilecek iş yoksa (ya da iş yalnızca yerel önbelleğe
    // yazıldıysa) "✓ Senkronize" denmez; durum 'offline' kalır. Bağlanınca 'online' olayı yeniden gönderir.
    setSyncStatus(failed ? 'error' : navigator.onLine ? 'ok' : 'offline');
  } finally {
    cloud.pushing = false;
    if (cloud.pushAgain) { cloud.pushAgain = false; cloudPush(); }
  }
}
