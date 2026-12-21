// TradeLog — legacy uygulama modülü (Aşama 2, Kart 3).
//
// index.html'deki iki satır içi <script> bloğunun BİREBİR birleşimi; fonksiyon gövdeleri
// değiştirilmedi. Tek fark: dosya artık ES modülü (katı mod, kendi kapsamı). Bu yüzden
//  - en alttaki `init();` src/main.js'e taşındı (köprü kurulduktan sonra çağrılır),
//  - satır içi onclick/oninput/onchange işleyicilerinin ve testlerin eriştiği adlar
//    dosyanın sonunda export edilir; src/legacy/expose-globals.js bunları window'a açar.
// İki blok tek modülde olduğu için ortak kapsam korunur: `trades`'in yeniden atamaları ve
// `typeof cloud` / `typeof cloudSchedulePush` korumaları eskisi gibi çalışır.
// Modüllere bölme Kart 4'te.

// ════════════════════════ (eski satır içi script #1: bulut) ════════════════════════
// ══════════════════════════════════════════════════════════════
// ── BULUT SENKRONİZASYONU (Firebase Auth + Firestore) ──
// Yapı: users/{uid}/trades/{tradeId} → { data: JSON string, u: updatedAt }
// Yerel kopya (IndexedDB) her zaman kalır; bulut, cihazlar arası köprüdür.
// ══════════════════════════════════════════════════════════════
const firebaseConfig = {
  apiKey: "AIzaSyCOFKGT6FlWuXUs__c1ryDWd8Otyh0yHj4",
  authDomain: "tradejournal-ae527.firebaseapp.com",
  projectId: "tradejournal-ae527",
  storageBucket: "tradejournal-ae527.firebasestorage.app",
  messagingSenderId: "299041283678",
  appId: "1:299041283678:web:bc9c657a8d6743dd371ecf"
};

const cloud = {
  auth: null, db: null, user: null, unsub: null,
  synced: {},            // tradeId -> hash of last version known to be in the cloud
  initialSynced: false,  // first server snapshot processed?
  pushTimer: null, pushing: false, pushAgain: false,
  status: 'off'          // off | syncing | ok | offline | error
};
const CLOUD_MAX_BYTES = 950000; // Firestore doc limit is ~1 MiB

// Fast 53-bit string hash (cyrb53)
function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const tradeHash = t => cyrb53(JSON.stringify(t));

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

// ── UI ──
function setSyncStatus(s) {
  cloud.status = s;
  const btn = document.getElementById('sync-btn');
  if (!btn) return;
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

function syncButtonClick() {
  if (!cloud.auth) { showToast('⚠️ Bulut servisi yüklenemedi (internet?)', 'err'); return; }
  if (!cloud.user) { cloudSignIn(); return; }
  const m = document.getElementById('sync-menu');
  m.style.display = m.style.display === 'none' ? 'block' : 'none';
}
document.addEventListener('click', e => {
  const m = document.getElementById('sync-menu');
  if (m && m.style.display !== 'none' && !m.contains(e.target) && e.target.id !== 'sync-btn' && !e.target.closest('#sync-btn')) {
    m.style.display = 'none';
  }
});

// ── AUTH ──
function cloudInit() {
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

function cloudSignIn() {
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
  trades = [];
  try { localStorage.removeItem('tradelog_v3'); } catch (e) {}
  saveData();
  renderTradeList(); updateStats();
  if (document.getElementById('page-analytics')?.classList.contains('active')) updateAnalytics();
  if (document.getElementById('page-review')?.classList.contains('active')) renderReview();
}

async function cloudSignOut() {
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
  trades = trades.filter(t => !ids.has(String(t.id)));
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

function cloudSyncNow() {
  if (!cloud.user) return;
  setSyncStatus('syncing');
  cloudPush();
}

// Shrink screenshots of a trade until its JSON fits in one Firestore document
function shrinkImage(dataUrl, maxDim, quality) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; } else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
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
    setSyncStatus(failed ? 'error' : 'ok');
  } finally {
    cloud.pushing = false;
    if (cloud.pushAgain) { cloud.pushAgain = false; cloudPush(); }
  }
}

// ── JSON YEDEK ──
function downloadJsonBackup() {
  const blob = new Blob([JSON.stringify(trades)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tradelog-yedek-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showToast('✓ Yedek indirildi (' + trades.length + ' işlem)');
}
function restoreJsonBackup(input) {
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

// ════════════════════════ (eski satır içi script #2: uygulama) ════════════════════════
// Trades stored in IndexedDB (unlimited capacity vs localStorage's 5-10MB limit)
// localStorage used as legacy fallback and for migration
let trades = JSON.parse(localStorage.getItem('tradelog_v3') || '[]'); // sync fallback, replaced by IndexedDB load in init()

// ── INDEXEDDB STORAGE LAYER ──
const DB_NAME = 'tradelog_db';
const DB_VERSION = 1;
const STORE_NAME = 'trades';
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

async function dbSaveTrades(tradesArray) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_NAME], 'readwrite');
    tx.objectStore(STORE_NAME).put(tradesArray, 'all');
    tx.oncomplete = () => resolve({ ok: true });
    tx.onerror = () => reject(tx.error || new Error('Transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

async function initStorage() {
  const dbTrades = await dbLoadTrades();
  if (dbTrades && dbTrades.length > 0) {
    // IndexedDB has data, use it
    trades = dbTrades;
    console.log('[storage] Loaded', trades.length, 'trades from IndexedDB');
  } else {
    // Migration: localStorage → IndexedDB
    const legacy = JSON.parse(localStorage.getItem('tradelog_v3') || '[]');
    if (legacy.length > 0) {
      trades = legacy;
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
let selectedDir = 'long';
let selectedTradeStatus = 'open';
let entryOutcome = null;
let entryPnl = null;
let selectedOutcome = null;
let selectedEmotion = '';
let selectedPlan = null;
let selectedSetupQuality = null;
let selectedMistakes = [];
let screenshotData = null;
let currentFilter = 'all';

// ── SYMBOL PRESETS ──
const SYMBOL_PRESETS = {
  'Kripto': ['BTC', 'ETH', 'SOL', 'LTC', 'XRP', 'AVAX'],
  'Emtia':  ['Altın', 'Gümüş', 'UKOIL'],
};

function onMarketChange() {
  const market = document.getElementById('f-market').value;
  const sel = document.getElementById('f-symbol-select');
  const customWrap = document.getElementById('symbol-custom-wrap');
  const custom = document.getElementById('f-symbol');
  const presets = SYMBOL_PRESETS[market];
  sel.innerHTML = '<option value="">— seç —</option>';
  if (presets) {
    presets.forEach(s => sel.innerHTML += `<option value="${s}">${s}</option>`);
    sel.innerHTML += '<option value="__other__">Diğer...</option>';
    sel.style.display = '';
    customWrap.style.display = 'none';
    custom.value = '';
  } else {
    // No presets — always show text input
    sel.style.display = 'none';
    customWrap.style.display = '';
  }
}

function onSymbolPresetChange() {
  const sel = document.getElementById('f-symbol-select');
  const customWrap = document.getElementById('symbol-custom-wrap');
  const custom = document.getElementById('f-symbol');
  if (sel.value === '__other__') {
    customWrap.style.display = '';
    custom.value = '';
    custom.focus();
  } else {
    customWrap.style.display = 'none';
    custom.value = sel.value;
  }
}
let cfOutcome = null;
let cfPnl = null;
let cfReview = { again: null, exit: null, plan: null };
let activeCloseId = null;
let editingTradeId = null;

// ── INLINE CLOSE REVIEW STATE (for + Ekle form when KAPALI selected) ──
let inlineReview = { again: null, exit: null, plan: null };
let inlineMistakes = [];
let inlineCloseScreenshotData = null;

function setInlineReview(key, val) {
  inlineReview[key] = val;
  const cls = { yes:'active-yes', no:'active-no', partial:'active-partial', early:'active-no', right:'active-yes', late:'active-partial' };
  const groups = { again:['yes','partial','no'], exit:['early','right','late'], plan:['yes','partial','no'] };
  groups[key].forEach(v => {
    const el = document.getElementById(`irq-${key}-${v}`);
    if (el) el.className = 't3-btn' + (v === val ? ' ' + cls[v] : '');
  });
}

function toggleInlineMistake(el) {
  const val = el.dataset.val;
  if (val === 'Hatasız') {
    document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));
    inlineMistakes = el.classList.toggle('selected') ? ['Hatasız'] : [];
    if (!el.classList.contains('selected')) inlineMistakes = [];
    return;
  }
  const hatasizEl = document.querySelector('#inline-mistake-list .mistake-item[data-val="Hatasız"]');
  if (hatasizEl) hatasizEl.classList.remove('selected');
  inlineMistakes = inlineMistakes.filter(m => m !== 'Hatasız');
  el.classList.toggle('selected');
  if (el.classList.contains('selected')) {
    if (!inlineMistakes.includes(val)) inlineMistakes.push(val);
  } else {
    inlineMistakes = inlineMistakes.filter(m => m !== val);
  }
}

function handleInlineCloseScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    // Compress via canvas before storing to localStorage
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      const maxDim = 1280;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const compressed = canvas.toDataURL('image/jpeg', 0.75);
      inlineCloseScreenshotData = compressed;
      document.getElementById('inline-close-screenshot-img').src = compressed;
      document.getElementById('inline-close-screenshot-preview').style.display = 'block';
      document.getElementById('inline-close-screenshot-placeholder').style.display = 'none';
      document.getElementById('inline-close-screenshot-remove').style.display = 'block';
      document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--accent)';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function removeInlineCloseScreenshot() {
  inlineCloseScreenshotData = null;
  document.getElementById('icf-screenshot').value = '';
  document.getElementById('inline-close-screenshot-img').src = '';
  document.getElementById('inline-close-screenshot-preview').style.display = 'none';
  document.getElementById('inline-close-screenshot-placeholder').style.display = 'block';
  document.getElementById('inline-close-screenshot-remove').style.display = 'none';
  document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--border)';
}

function resetInlineReview() {
  inlineReview = { again: null, exit: null, plan: null };
  inlineMistakes = [];
  ['again-yes','again-partial','again-no','exit-early','exit-right','exit-late','plan-yes','plan-partial','plan-no'].forEach(k => {
    const el = document.getElementById('irq-' + k);
    if (el) el.className = 't3-btn';
  });
  document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));
  const noteEl = document.getElementById('icf-note');
  if (noteEl) noteEl.value = '';
  removeInlineCloseScreenshot();
}

// ── TASLAK OTOMATİK KAYIT ──
const DRAFT_KEY = 'tradelog_draft';

function saveDraft() {
  if (editingTradeId) return; // Düzenleme modunda taslak kaydetme
  const draft = {
    symbol: document.getElementById('f-symbol').value,
    date: document.getElementById('f-date').value,
    time: '',
    tradeNumber: document.getElementById('f-trade-number').value,
    entry: document.getElementById('f-entry').value,
    sl: document.getElementById('f-sl').value,
    tp: document.getElementById('f-tp').value,
    posSize: document.getElementById('f-possize').value,
    note: document.getElementById('f-note').value,
    exit: document.getElementById('f-exit').value,
    exitDate: document.getElementById('f-exit-date').value,
    tf: document.getElementById('f-tf').value,
    market: document.getElementById('f-market').value,
    emotion: document.getElementById('f-emotion').value,
    otherText: document.getElementById('strategy-other-text').value,
    fibLevel: document.getElementById('fib-level-custom').value,
    dir: selectedDir,
    tradeStatus: selectedTradeStatus,
    plan: selectedPlan,
    setupQuality: selectedSetupQuality,
    strategies: getSelectedStrategies(),
    emotion_val: document.getElementById('f-emotion').value,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

function loadDraft() {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    if (!d.symbol && !d.entry && !d.note) return; // Boş taslak, yükleme
    
    // Taslak bildir
    const banner = document.createElement('div');
    banner.id = 'draft-banner';
    banner.style.cssText = 'background:rgba(255,149,0,0.15);border:1px solid var(--orange);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--orange)';
    banner.innerHTML = `<span>📝 Kaydedilmemiş taslak var</span><div style="display:flex;gap:8px"><button onclick="applyDraft()" style="background:var(--orange);color:var(--bg);border:none;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;font-family:'Space Mono',monospace;cursor:pointer">DEVAM ET</button><button onclick="discardDraft()" style="background:transparent;color:var(--muted);border:1px solid var(--border);border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;font-family:'Space Mono',monospace;cursor:pointer">SİL</button></div>`;
    const content = document.getElementById('page-add');
    content.insertBefore(banner, content.firstChild);
  } catch(e) {}
}

function applyDraft() {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    if (d.market) { document.getElementById('f-market').value = d.market; onMarketChange(); }
    if (d.symbol) {
      const sel = document.getElementById('f-symbol-select');
      const preset = SYMBOL_PRESETS[d.market];
      if (preset && preset.includes(d.symbol)) {
        sel.value = d.symbol;
        document.getElementById('f-symbol').value = d.symbol;
      } else {
        if (preset) sel.value = '__other__';
        document.getElementById('symbol-custom-wrap').style.display = '';
        document.getElementById('f-symbol').value = d.symbol;
      }
    }
    if (d.date) document.getElementById('f-date').value = d.date;
    if (d.tradeNumber) document.getElementById('f-trade-number').value = d.tradeNumber;
    if (d.entry) document.getElementById('f-entry').value = d.entry;
    if (d.sl) document.getElementById('f-sl').value = d.sl;
    if (d.tp) document.getElementById('f-tp').value = d.tp;
    if (d.posSize) document.getElementById('f-possize').value = d.posSize;
    if (d.note) document.getElementById('f-note').value = d.note;
    if (d.tf) document.getElementById('f-tf').value = d.tf;
    if (d.emotion_val) document.getElementById('f-emotion').value = d.emotion_val;
    if (d.otherText) document.getElementById('strategy-other-text').value = d.otherText;
    if (d.fibLevel) document.getElementById('fib-level-custom').value = d.fibLevel;
    if (d.dir) setDir(d.dir);
    if (d.plan) setPlan(d.plan);
    if (d.setupQuality) setSetupQuality(d.setupQuality);
    if (d.tradeStatus) setTradeStatus(d.tradeStatus);
    if (d.exit) document.getElementById('f-exit').value = d.exit;
    if (d.exitDate) document.getElementById('f-exit-date').value = d.exitDate;
    if (d.strategies) setSelectedStrategies(d.strategies);
    recalc();
    recalcEntry();
  } catch(e) {}
  const banner = document.getElementById('draft-banner');
  if (banner) banner.remove();
  showToast('✓ Taslak yüklendi');
}

function discardDraft() {
  localStorage.removeItem(DRAFT_KEY);
  const banner = document.getElementById('draft-banner');
  if (banner) banner.remove();
}

function attachDraftListeners() {
  const ids = ['f-symbol','f-entry','f-sl','f-tp','f-possize','f-note','f-trade-number','f-exit','f-exit-date','f-emotion','strategy-other-text','fib-level-custom'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', saveDraft);
  });
  document.getElementById('f-tf').addEventListener('change', saveDraft);
  document.getElementById('f-market').addEventListener('change', saveDraft);
  document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]').forEach(cb => cb.addEventListener('change', saveDraft));
}

async function init() {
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

function checkStorageHealth() {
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

function switchPage(page, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  btn.classList.add('active');
  if (page === 'analytics') updateAnalytics();
  if (page === 'review') renderReview();
  if (page === 'add') updateDisciplineWarnings();
}

function checkOtherStrategy() {
  const otherCb = document.getElementById('strategy-other-cb');
  const otherField = document.getElementById('strategy-other-field');
  if (otherField) otherField.style.display = otherCb?.checked ? 'block' : 'none';
  const fibCb = document.getElementById('strategy-fib-cb');
  const fibField = document.getElementById('strategy-fib-field');
  if (fibField) fibField.style.display = fibCb?.checked ? 'block' : 'none';
}

function selectFibLevel(btn, val) {
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('fib-level-custom').value = val;
}

function clearFibButtons() {
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
}

function getFibLevel() {
  const fibCb = document.getElementById('strategy-fib-cb');
  if (!fibCb?.checked) return null;
  return document.getElementById('fib-level-custom')?.value.trim() || null;
}

function setFibLevel(val) {
  if (!val) return;
  const input = document.getElementById('fib-level-custom');
  if (input) input.value = val;
  document.querySelectorAll('.fib-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('onclick').includes("'" + val + "'"));
  });
}

function getSelectedStrategies() {
  const checkboxes = document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]:checked');
  const selected = Array.from(checkboxes).map(cb => {
    if (cb.value === 'Diğer') {
      const customText = document.getElementById('strategy-other-text').value.trim();
      return customText ? `Diğer (${customText})` : 'Diğer';
    }
    if (cb.value === 'Fibonacci') {
      const fibLevel = getFibLevel();
      return fibLevel ? `Fibonacci (${fibLevel})` : 'Fibonacci';
    }
    return cb.value;
  });
  return selected;
}

function setSelectedStrategies(strategies) {
  const checkboxes = document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]');
  checkboxes.forEach(cb => {
    const isSelected = Array.isArray(strategies)
      ? strategies.some(s => s === cb.value || (cb.value === 'Diğer' && s.startsWith('Diğer')) || (cb.value === 'Fibonacci' && s.startsWith('Fibonacci')))
      : strategies === cb.value;
    cb.checked = isSelected;
  });
  const otherStrategy = Array.isArray(strategies) ? strategies.find(s => s.startsWith('Diğer (')) : null;
  if (otherStrategy) {
    const match = otherStrategy.match(/Diğer \((.*?)\)/);
    if (match) document.getElementById('strategy-other-text').value = match[1];
  }
  const fibStrategy = Array.isArray(strategies) ? strategies.find(s => s.startsWith('Fibonacci (')) : null;
  if (fibStrategy) {
    const match = fibStrategy.match(/Fibonacci \((.*?)\)/);
    if (match) setFibLevel(match[1]);
  }
  checkOtherStrategy();
}

function setTradeStatus(status) {
  selectedTradeStatus = status;
  document.getElementById('status-open').classList.toggle('active', status === 'open');
  document.getElementById('status-closed').classList.toggle('active', status === 'closed');
  document.getElementById('exit-fields').style.display = status === 'closed' ? 'block' : 'none';
  // Inline close review section visibility (shows close questions in form when KAPALI)
  const reviewSection = document.getElementById('close-review-inline');
  if (reviewSection) reviewSection.style.display = status === 'closed' ? 'block' : 'none';
  if (status === 'closed') {
    const now = new Date();
    document.getElementById('f-exit-date').value = now.toISOString().slice(0,10);
  }
}

function recalcEntry() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const exit = parseFloat(document.getElementById('f-exit').value);
  const pos = parseFloat(document.getElementById('f-possize').value);
  const box = document.getElementById('entry-calc-box');
  // Düzenlenen işlemde kısmi çıkış varsa realize P&L toplama eklenir (kalan poz 0 olabilir)
  const editing = editingTradeId ? trades.find(t => t.id === editingTradeId) : null;
  const partials = (editing && editing.partialExits) || [];
  const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);

  if (!exit || !entry || (!pos && !partials.length)) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Çıkış fiyatı gir → Sonuç ve P&L otomatik hesaplanır</div>';
    entryOutcome = null;
    entryPnl = null;
    return;
  }

  const priceDiff = selectedDir === 'long' ? exit - entry : entry - exit;
  const usd = (pos ? pos * Math.abs(exit - entry) / entry * (priceDiff >= 0 ? 1 : -1) : 0) + realized;
  const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;

  let outcome = 'be';
  if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';

  // Direction-aware move: positive = profit direction
  const dirMovePct = priceDiff / entry * 100;
  const rawMovePct = (exit - entry) / entry * 100;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row">
      <span class="calc-key">Fiyat Hareketi</span>
      <span class="calc-val ${rawMovePct>=0?'pos':'neg'}">${rawMovePct>=0?'+':''}${rawMovePct.toFixed(2)}%</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Sonuç</span>
      <span class="calc-val" style="font-weight:800;font-size:15px;color:${outcome==='win'?'var(--green)':outcome==='loss'?'var(--red)':'var(--muted)'}">
        ${outcome==='win'?'✓ WIN':outcome==='loss'?'✗ LOSS':'= BE'}
      </span>
    </div>
    ${partials.length ? `<div class="calc-row"><span class="calc-key">Kısmi Realize (${partials.length}×)</span><span class="calc-val">${realized>=0?'+':''}$${realized.toFixed(2)}</span></div>` : ''}
    <div class="calc-row">
      <span class="calc-key">P&L (${selectedDir==='long'?'Long':'Short'} · spot)</span>
      <span class="calc-val ${isProfit?'pos':'neg'}">${isProfit?'+':''}$${usd.toFixed(2)}</span>
    </div>
  `;

  entryOutcome = outcome;
  entryPnl = usd;
}

function setDir(dir) {
  selectedDir = dir;
  document.getElementById('dir-long').classList.toggle('active', dir === 'long');
  document.getElementById('dir-short').classList.toggle('active', dir === 'short');
  recalc();
  recalcEntry(); // çıkış girilmişse sonuç/P&L yeni yöne göre yeniden hesaplanır
}

function setEmotion(val) {
  selectedEmotion = val;
  document.querySelectorAll('.star').forEach((s,i) => s.classList.toggle('active', i < val));
}

function setSetupQuality(q) {
  selectedSetupQuality = q || null;
  const sel = document.getElementById('f-quality');
  if (sel && sel.value !== (q || '')) sel.value = q || '';
}

function toggleMistake(el) {
  const val = el.dataset.val;
  if (val === 'Hatasız') {
    // Clear all others, toggle only Hatasız
    document.querySelectorAll('.mistake-item').forEach(m => m.classList.remove('selected'));
    selectedMistakes = el.classList.toggle('selected') ? ['Hatasız'] : [];
    if (!el.classList.contains('selected')) selectedMistakes = [];
    return;
  }
  // Remove Hatasız if selecting an error
  const hatasizEl = document.querySelector('.mistake-item[data-val="Hatasız"]');
  if (hatasizEl) hatasizEl.classList.remove('selected');
  selectedMistakes = selectedMistakes.filter(m => m !== 'Hatasız');

  el.classList.toggle('selected');
  if (el.classList.contains('selected')) {
    if (!selectedMistakes.includes(val)) selectedMistakes.push(val);
  } else {
    selectedMistakes = selectedMistakes.filter(m => m !== val);
  }
}

function handleScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    openCropModal(e.target.result);
  };
  reader.readAsDataURL(file);
}

let cropperInstance = null;
let closeScreenshotData = null;
let cropTarget = null; // 'entry' or 'close'

function openCropModal(src) {
  cropTarget = 'entry';
  _openCropper(src);
}

function openCropModalForClose(src) {
  cropTarget = 'close';
  _openCropper(src);
}

function _openCropper(src) {
  const modal = document.getElementById('crop-modal');
  modal.style.display = 'flex';
  const img = document.getElementById('crop-image');
  img.src = src;
  if (cropperInstance) { cropperInstance.destroy(); cropperInstance = null; }
  img.onload = () => {
    cropperInstance = new Cropper(img, {
      viewMode: 1, dragMode: 'move', autoCropArea: 1,
      restore: false, guides: true, center: true,
      highlight: false, cropBoxMovable: true, cropBoxResizable: true,
      toggleDragModeOnDblclick: false, background: false,
    });
  };
}

function confirmCrop() {
  if (!cropperInstance) return;
  // Compress more aggressively to avoid localStorage quota issues
  const canvas = cropperInstance.getCroppedCanvas({ maxWidth: 1280, maxHeight: 1280, imageSmoothingQuality: 'high' });
  const data = canvas.toDataURL('image/jpeg', 0.75);
  cropperInstance.destroy(); cropperInstance = null;
  document.getElementById('crop-modal').style.display = 'none';

  if (cropTarget === 'close') {
    closeScreenshotData = data;
    document.getElementById('close-screenshot-img').src = data;
    document.getElementById('close-screenshot-preview').style.display = 'block';
    document.getElementById('close-screenshot-placeholder').style.display = 'none';
    document.getElementById('close-screenshot-remove').style.display = 'block';
    document.getElementById('close-screenshot-drop').style.borderColor = 'var(--accent)';
  } else {
    screenshotData = data;
    document.getElementById('screenshot-img').src = data;
    document.getElementById('screenshot-preview').style.display = 'block';
    document.getElementById('screenshot-placeholder').style.display = 'none';
    document.getElementById('screenshot-remove-btn').style.display = 'block';
    document.getElementById('screenshot-drop-area').style.borderColor = 'var(--accent)';
  }
}

// ══════════════════════════════════════════════════════════════
// ── EKRAN GÖRÜNTÜSÜ: ekrandan yakala / Ctrl+V yapıştır / sürükle-bırak (masaüstü) ──
// Tüm yollar görseli ilgili file input'a verir; mevcut kırpma akışı aynen çalışır.
// ══════════════════════════════════════════════════════════════
const IMG_TARGETS = [
  { drop: 'screenshot-drop-area',          input: 'f-screenshot' },
  { drop: 'inline-close-screenshot-drop',  input: 'icf-screenshot' },
  { drop: 'close-screenshot-drop',         input: 'cf-screenshot' },
];
let lastImageTarget = null;

function feedImageToInput(inputId, blob) {
  const input = document.getElementById(inputId);
  if (!input || !blob) return;
  const ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const file = new File([blob], 'ekran-' + Date.now() + '.' + ext, { type: blob.type || 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

async function captureScreenTo(inputId, ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  lastImageTarget = inputId;
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'window' }, audio: false,
      selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude', monitorTypeSurfaces: 'include'
    });
  } catch (e) {
    if (e && e.name !== 'NotAllowedError' && e.name !== 'AbortError') showToast('⚠️ Ekran yakalanamadı: ' + (e.message || e.name), 'err');
    return;
  }
  try {
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    await video.play();
    for (let i = 0; i < 50 && !video.videoWidth; i++) await new Promise(r => setTimeout(r, 40));
    await new Promise(r => setTimeout(r, 150)); // let the first real frame arrive
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext('2d').drawImage(video, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    feedImageToInput(inputId, blob);
  } finally {
    stream.getTracks().forEach(t => t.stop());
  }
}

async function pasteImageTo(inputId, ev) {
  if (ev) { ev.preventDefault(); ev.stopPropagation(); }
  lastImageTarget = inputId;
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find(t => t.startsWith('image/'));
      if (type) { feedImageToInput(inputId, await item.getType(type)); return; }
    }
    showToast('Panoda görsel yok — önce Win+Shift+S ile ekran alıntısı al', 'err');
  } catch (e) {
    showToast('Panoya erişilemedi — Ctrl+V ile yapıştırmayı dene', 'err');
  }
}

function isVisible(el) { return !!el && el.offsetParent !== null; }

function pickPasteTarget() {
  if (document.getElementById('crop-modal')?.style.display === 'flex') return null;
  if (document.getElementById('modal-overlay')?.classList.contains('open')) {
    return isVisible(document.getElementById('close-screenshot-drop')) ? 'cf-screenshot' : null;
  }
  const last = IMG_TARGETS.find(t => t.input === lastImageTarget);
  if (last && isVisible(document.getElementById(last.drop))) return last.input;
  return isVisible(document.getElementById('screenshot-drop-area')) ? 'f-screenshot' : null;
}

document.addEventListener('paste', e => {
  const items = e.clipboardData ? [...e.clipboardData.items] : [];
  const imgItem = items.find(i => i.kind === 'file' && i.type.startsWith('image/'));
  if (!imgItem) return; // normal text paste continues as usual
  const target = pickPasteTarget();
  if (!target) { showToast('Görseli eklemek için önce "+ Ekle" sayfasını veya kapanış ekranını aç', 'err'); return; }
  e.preventDefault();
  feedImageToInput(target, imgItem.getAsFile());
});

function enhanceImageDrops() {
  const desktop = window.matchMedia('(pointer: fine)').matches;
  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  IMG_TARGETS.forEach(({ drop, input }) => {
    const area = document.getElementById(drop);
    if (!area) return;
    // remember which area the user last interacted with (for Ctrl+V)
    ['mouseenter', 'click'].forEach(ev => area.addEventListener(ev, () => { lastImageTarget = input; }));
    // drag & drop
    area.addEventListener('dragover', e => { e.preventDefault(); area.style.borderColor = 'var(--accent)'; });
    area.addEventListener('dragleave', () => { area.style.borderColor = ''; });
    area.addEventListener('drop', e => {
      e.preventDefault(); area.style.borderColor = '';
      const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('image/'));
      if (f) { lastImageTarget = input; feedImageToInput(input, f); }
    });
    if (!desktop) return;
    const bar = document.createElement('div');
    bar.className = 'shot-toolbar';
    bar.innerHTML =
      (canCapture ? `<button type="button" class="shot-btn" onclick="captureScreenTo('${input}', event)">🖥 Ekrandan Al</button>` : '') +
      `<button type="button" class="shot-btn" onclick="pasteImageTo('${input}', event)">📋 Yapıştır</button>` +
      `<div class="shot-hint">Win+Shift+S ile alıntı alıp Ctrl+V ile de yapıştırabilir ya da görseli buraya sürükleyebilirsin</div>`;
    area.insertAdjacentElement('afterend', bar);
  });
}

function cancelCrop() {
  if (cropperInstance) { cropperInstance.destroy(); cropperInstance = null; }
  document.getElementById('crop-modal').style.display = 'none';
  if (cropTarget === 'close') {
    document.getElementById('cf-screenshot').value = '';
  } else {
    document.getElementById('f-screenshot').value = '';
  }
}

function handleCloseScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => openCropModalForClose(e.target.result);
  reader.readAsDataURL(file);
}

function removeCloseScreenshot() {
  closeScreenshotData = null;
  document.getElementById('cf-screenshot').value = '';
  document.getElementById('close-screenshot-img').src = '';
  document.getElementById('close-screenshot-preview').style.display = 'none';
  document.getElementById('close-screenshot-placeholder').style.display = 'block';
  document.getElementById('close-screenshot-remove').style.display = 'none';
  document.getElementById('close-screenshot-drop').style.borderColor = 'var(--border)';
}

function removeScreenshot() {
  screenshotData = null;
  document.getElementById('f-screenshot').value = '';
  document.getElementById('screenshot-img').src = '';
  document.getElementById('screenshot-preview').style.display = 'none';
  document.getElementById('screenshot-placeholder').style.display = 'block';
  document.getElementById('screenshot-remove-btn').style.display = 'none';
  document.getElementById('screenshot-drop-area').style.borderColor = 'var(--border)';
}

function setPlan(p) {
  selectedPlan = p;
  document.getElementById('plan-yes').classList.toggle('active', p === 'yes');
  document.getElementById('plan-no').classList.toggle('active', p === 'no');
}

// ── AUTO CALC (ENTRY FORM) ──
function recalc() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const sl = parseFloat(document.getElementById('f-sl').value);
  const tp = parseFloat(document.getElementById('f-tp').value);
  const pos = parseFloat(document.getElementById('f-possize').value);
  const box = document.getElementById('calc-box');
  const rows = [];

  if (!entry || isNaN(entry)) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Giriş · SL · Pozisyon gir → otomatik hesap</div>';
    return;
  }

  if (sl && !isNaN(sl)) {
    const riskPct = Math.abs((sl - entry) / entry * 100);
    rows.push({ k:'SL Uzaklığı', v:`%${riskPct.toFixed(2)}`, c:'neg' });
    if (pos && !isNaN(pos)) {
      const riskUsd = pos * riskPct / 100;
      rows.push({ k:'Risk ($)', v:`-$${riskUsd.toFixed(2)}`, c:'neg' });
    }
  }

  if (tp && !isNaN(tp)) {
    const tpPct = Math.abs((tp - entry) / entry * 100);
    rows.push({ k:'TP Uzaklığı', v:`%${tpPct.toFixed(2)}`, c:'pos' });
    if (pos && !isNaN(pos)) {
      const tpUsd = pos * tpPct / 100;
      rows.push({ k:'Hedef Kâr ($)', v:`+$${tpUsd.toFixed(2)}`, c:'pos' });
    }
  }

  if (sl && tp && !isNaN(sl) && !isNaN(tp)) {
    const riskPct = Math.abs((sl - entry) / entry);
    const rewardPct = Math.abs((tp - entry) / entry);
    if (riskPct > 0) {
      const rr = (rewardPct / riskPct).toFixed(2);
      rows.push({ k:'R:R Oranı', v:`1 : ${rr}`, c: parseFloat(rr)>=1?'pos':'neg' });
    }
  }

  if (rows.length === 0) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Giriş · SL · Pozisyon gir → otomatik hesap</div>';
    return;
  }

  box.className = 'calc-box has-data';
  box.innerHTML = rows.map(r => `<div class="calc-row"><span class="calc-key">${r.k}</span><span class="calc-val ${r.c||''}">${r.v}</span></div>`).join('');
  if (typeof checkLiveRiskWarnings === 'function') checkLiveRiskWarnings();
}

// ── SAVE ──
function saveTrade() {
  // Pre-flight: minimum check before showing checklist
  const symbol = document.getElementById('f-symbol').value.trim().toUpperCase();
  if (!symbol) { showToast('⚠️ Sembol girin!', 'err'); return; }

  // Show pre-trade checklist (only for open trades or when status=open)
  const isOpen = selectedTradeStatus === 'open';
  if (isOpen) {
    showChecklist();
    return;
  }
  doSaveTrade();
}

function doSaveTrade() {
  const symbol = document.getElementById('f-symbol').value.trim().toUpperCase();
  if (!symbol) { showToast('⚠️ Sembol girin!', 'err'); return; }

  const entry = parseFloat(document.getElementById('f-entry').value) || null;
  const sl = parseFloat(document.getElementById('f-sl').value) || null;
  const tp = parseFloat(document.getElementById('f-tp').value) || null;
  const pos = parseFloat(document.getElementById('f-possize').value) || null;

  let rr = null;
  if (entry && sl && tp) {
    const risk = Math.abs((sl-entry)/entry);
    const reward = Math.abs((tp-entry)/entry);
    if (risk > 0) rr = (reward/risk).toFixed(2);
  }

  const isOpen = selectedTradeStatus === 'open';
  let exitPrice = null;
  let exitDate = null;
  let outcome = 'open';
  let pnl = null;

  if (!isOpen) {
    exitPrice = parseFloat(document.getElementById('f-exit').value) || null;
    exitDate = document.getElementById('f-exit-date').value;
    if (!exitPrice) {
      showToast('⚠️ Çıkış fiyatı girin!', 'err');
      return;
    }
    // Use auto-calculated values from recalcEntry
    outcome = entryOutcome || 'be';
    pnl = entryPnl !== null ? parseFloat(entryPnl.toFixed(2)) : 0;
  }

  const strategies = getSelectedStrategies();
  const tradeNumber = parseInt(document.getElementById('f-trade-number').value) || null;
  const emotionVal = document.getElementById('f-emotion').value || null;

  // When editing, preserve all fields that aren't in this form (partials, review, close data, screenshots, mistakes)
  const existing = editingTradeId ? trades.find(t => t.id === editingTradeId) : null;

  // Only save fields the user controls from the add/edit form
  const formFields = {
    symbol,
    date: document.getElementById('f-date').value,
    time: '',
    tradeNumber,
    direction: selectedDir,
    timeframe: document.getElementById('f-tf').value,
    market: document.getElementById('f-market').value,
    entry, sl, tp, posSize: pos, rr,
    strategies,
    emotion: emotionVal,
    setupQuality: selectedSetupQuality,
    planFollowed: selectedPlan,
    note: document.getElementById('f-note').value.trim(),
    screenshot: screenshotData || (existing ? existing.screenshot : null),
  };

  // Status + outcome handling: form controls these
  const statusFields = {
    isOpen,
    outcome,
    pnl,
    exitPrice,
    exitDate,
  };

  // Collect inline close review data if trade is being saved as closed
  const inlineReviewHasData = !isOpen && (
    inlineReview.again || inlineReview.exit || inlineReview.plan ||
    inlineMistakes.length > 0 ||
    (document.getElementById('icf-note')?.value || '').trim() ||
    inlineCloseScreenshotData
  );
  const inlineCloseNote = (document.getElementById('icf-note')?.value || '').trim();

  let trade;
  if (existing) {
    // Edit mode: merge over existing, preserving fields that aren't in the form
    trade = { ...existing, ...formFields, ...statusFields };
    // Only touch close data if the trade is being closed via this form
    // (i.e. it was open and now being closed, or already closed and user edits exit price)
    if (!isOpen && (existing.isOpen || exitPrice)) {
      // If inline review has new data, use it; otherwise preserve existing
      if (inlineReviewHasData) {
        trade.review = { ...inlineReview };
        trade.closeNote = inlineCloseNote || null;
        trade.mistakes = [...inlineMistakes];
        trade.closeScreenshot = inlineCloseScreenshotData || existing.closeScreenshot || null;
      } else {
        trade.review = existing.review || null;
        trade.closeNote = existing.closeNote || null;
        trade.mistakes = existing.mistakes || [];
        trade.closeScreenshot = existing.closeScreenshot || null;
      }
    }
    // Preserve partials/entries if any
    if (existing.partialExits) trade.partialExits = existing.partialExits;
    if (existing.entries) trade.entries = existing.entries;
  } else {
    // New trade - include inline review data when saved as closed
    trade = {
      id: Date.now(),
      ...formFields,
      ...statusFields,
      mistakes: !isOpen ? [...inlineMistakes] : [],
      closeNote: !isOpen ? (inlineCloseNote || null) : null,
      review: !isOpen && inlineReviewHasData ? { ...inlineReview } : null,
      closeScreenshot: !isOpen ? inlineCloseScreenshotData : null,
      createdAt: new Date().toISOString(),
    };
  }

  if (editingTradeId) {
    const idx = trades.findIndex(t => t.id === editingTradeId);
    if (idx !== -1) trades[idx] = trade;
  } else {
    trades.unshift(trade);
  }

  saveData(); // async IndexedDB write (fire-and-forget, errors shown via toast)
  localStorage.removeItem(DRAFT_KEY);
  showToast(editingTradeId ? '✓ Güncellendi!' : isOpen ? '⏳ Açık pozisyon kaydedildi!' : '✓ Kaydedildi!');
  resetForm();
  renderTradeList();
  updateStats();
  updateDisciplineWarnings();
}

function resetForm() {
  localStorage.removeItem(DRAFT_KEY);
  ['f-symbol','f-entry','f-sl','f-tp','f-possize','f-exit','f-note','f-trade-number','strategy-other-text','fib-level-custom'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('f-emotion').value = '';
  document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]').forEach(cb => cb.checked = false);
  document.getElementById('f-exit-date').value = '';
  document.getElementById('strategy-other-field').style.display = 'none';
  const fibFieldReset = document.getElementById('strategy-fib-field'); if(fibFieldReset) fibFieldReset.style.display = 'none';
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.mistake-item').forEach(m => m.classList.remove('selected'));
  document.querySelectorAll('.quality-btn').forEach(b => b.className = 'quality-btn');
  selectedMistakes = [];
  selectedSetupQuality = null;
  removeScreenshot();
  selectedOutcome = null;
  selectedPlan = null;
  selectedTradeStatus = 'open';
  editingTradeId = null;
  entryOutcome = null;
  entryPnl = null;
  
  document.getElementById('plan-yes').classList.remove('active');
  document.getElementById('plan-no').classList.remove('active');
  document.getElementById('exit-fields').style.display = 'none';
  document.getElementById('entry-calc-box').className = 'calc-box';
  document.getElementById('entry-calc-box').innerHTML = '<div class="calc-empty">Çıkış fiyatı gir → Sonuç ve P&L otomatik hesaplanır</div>';
  
  setDir('long');
  setTradeStatus('open');
  // Reset inline close review state
  resetInlineReview();
  // Reset market/symbol/quality selects
  const marketSel = document.getElementById('f-market');
  if (marketSel) marketSel.value = 'Kripto';
  const qualitySel = document.getElementById('f-quality');
  if (qualitySel) qualitySel.value = '';
  onMarketChange();
  recalc();
}

// ── CLOSE TRADE ──
// ── ADD POSITION (KADEME) ──
let activeAddPositionId = null;

function openAddPositionModal(id) {
  activeAddPositionId = id;
  const t = trades.find(x => x.id === id);
  if (!t) return;

  const entries = t.entries || [{ price: t.entry, size: t.posSize, date: t.date }];
  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  const totalSize = closedSize ? (t.posSize || 0) : entries.reduce((s, e) => s + (e.size || 0), 0); // kısmi çıkış varsa açık poz
  const avgEntry = t.entry; // already computed

  document.getElementById('add-position-summary').innerHTML =
    `Ort. Giriş: <span style="color:var(--accent)">${avgEntry}</span>  ·  Toplam Poz: <span style="color:var(--accent)">$${totalSize.toLocaleString()}</span>  ·  Kademeler: <span style="color:var(--accent)">${entries.length}×</span>`;

  document.getElementById('ap-price').value = '';
  document.getElementById('ap-size').value = '';
  document.getElementById('ap-date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('ap-calc').className = 'calc-box';
  document.getElementById('ap-calc').innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → yeni ortalama hesaplanır</div>';
  document.getElementById('add-position-modal').classList.add('open');
}

function recalcAddPosition() {
  const t = trades.find(x => x.id === activeAddPositionId);
  if (!t) return;
  const newPrice = parseFloat(document.getElementById('ap-price').value);
  const newSize = parseFloat(document.getElementById('ap-size').value);
  const box = document.getElementById('ap-calc');

  if (!newPrice || !newSize) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → yeni ortalama hesaplanır</div>';
    return;
  }

  const entries = t.entries || [{ price: t.entry, size: t.posSize, date: t.date }];
  // Kısmi çıkış varsa taban = açık pozisyon (posSize) ve mevcut ort. giriş
  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  const totalSize = closedSize ? (t.posSize || 0) : entries.reduce((s, e) => s + (e.size || 0), 0);
  const weightedSum = closedSize ? totalSize * t.entry : entries.reduce((s, e) => s + (e.price * e.size), 0);
  const newAvg = (weightedSum + newPrice * newSize) / (totalSize + newSize);

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row"><span class="calc-key">Eski Ort. Giriş</span><span class="calc-val">${t.entry}</span></div>
    <div class="calc-row"><span class="calc-key">Yeni Ort. Giriş</span><span class="calc-val" style="color:var(--accent)">${newAvg.toFixed(4)}</span></div>
    <div class="calc-row"><span class="calc-key">Toplam Pozisyon</span><span class="calc-val">$${(totalSize + newSize).toLocaleString()}</span></div>
    <div class="calc-row"><span class="calc-key">Kademe Sayısı</span><span class="calc-val">${entries.length + 1}×</span></div>
  `;
}

function confirmAddPosition() {
  const t = trades.find(x => x.id === activeAddPositionId);
  if (!t) return;
  const newPrice = parseFloat(document.getElementById('ap-price').value);
  const newSize = parseFloat(document.getElementById('ap-size').value);
  const newDate = document.getElementById('ap-date').value;
  if (!newPrice || !newSize) { showToast('⚠️ Fiyat ve miktar girin!', 'err'); return; }

  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  if (!t.entries) t.entries = [{ price: t.entry, size: t.originalPosSize || t.posSize, date: t.date }];
  t.entries.push({ price: newPrice, size: newSize, date: newDate });

  if (closedSize) {
    // Kısmi çıkış sonrası: açık poz = kalan + yeni; ort. giriş = açık pozun ağırlıklı ortalaması;
    // originalPosSize (toplam açılan) yeni kademe kadar artar → kalan = originalPosSize − kapanan
    const openSize = t.posSize || 0;
    t.entry = parseFloat(((openSize * t.entry + newPrice * newSize) / (openSize + newSize)).toFixed(6));
    t.posSize = openSize + newSize;
    t.originalPosSize = (t.originalPosSize || openSize + closedSize) + newSize;
  } else {
  // Recalc average entry and total size
  const totalSize = t.entries.reduce((s, e) => s + (e.size || 0), 0);
  const newAvg = t.entries.reduce((s, e) => s + e.price * e.size, 0) / totalSize;
  t.entry = parseFloat(newAvg.toFixed(6));
  t.posSize = totalSize;
  }

  saveData();
  document.getElementById('add-position-modal').classList.remove('open');
  activeAddPositionId = null;
  renderTradeList();
  updateStats();
  showToast('✓ Kademe eklendi!');
}

function closeAddPositionModal(e) {
  if (e.target === document.getElementById('add-position-modal')) {
    document.getElementById('add-position-modal').classList.remove('open');
    activeAddPositionId = null;
  }
}

// ── PARTIAL CLOSE (KISMİ ÇIKIŞ) ──
let activePartialCloseId = null;

function openPartialCloseModal(id) {
  activePartialCloseId = id;
  const t = trades.find(x => x.id === id);
  if (!t) return;

  const partials = t.partialExits || [];
  const closedSize = partials.reduce((s, p) => s + (p.size || 0), 0);
  const totalOriginal = t.originalPosSize || t.posSize + closedSize;
  const remainingSize = totalOriginal - closedSize;
  const realizedPnl = partials.reduce((s, p) => s + (p.pnl || 0), 0);

  document.getElementById('partial-close-summary').innerHTML =
    `Ort. Giriş: <span style="color:var(--accent)">${t.entry}</span>  ·  Kalan Poz: <span style="color:var(--accent)">$${remainingSize.toLocaleString()}</span>` +
    (partials.length ? `<br>Önceki çıkışlar: <span style="color:var(--green)">${partials.length}× · Realize: ${realizedPnl >= 0 ? '+' : ''}$${realizedPnl.toFixed(2)}</span>` : '');

  document.getElementById('pc-price').value = '';
  document.getElementById('pc-size').value = remainingSize > 0 ? '' : '';
  document.getElementById('pc-date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('pc-note').value = '';
  document.getElementById('pc-calc').className = 'calc-box';
  document.getElementById('pc-calc').innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → kısmi P&L hesaplanır</div>';
  document.getElementById('partial-close-modal').classList.add('open');
}

function recalcPartialClose() {
  const t = trades.find(x => x.id === activePartialCloseId);
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('pc-price').value);
  const closeSize = parseFloat(document.getElementById('pc-size').value);
  const box = document.getElementById('pc-calc');

  if (!exitPrice || !closeSize) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → kısmi P&L hesaplanır</div>';
    return;
  }

  const priceDiff = t.direction === 'long' ? exitPrice - t.entry : t.entry - exitPrice;
  const pnl = closeSize * Math.abs(exitPrice - t.entry) / t.entry * (priceDiff >= 0 ? 1 : -1);
  const isProfit = pnl >= 0;

  const partials = t.partialExits || [];
  const closedSize = partials.reduce((s, p) => s + (p.size || 0), 0);
  const remainingAfter = t.posSize - closedSize - closeSize;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row"><span class="calc-key">Kısmi P&L</span><span class="calc-val ${isProfit ? 'pos' : 'neg'}">${isProfit ? '+' : ''}$${pnl.toFixed(2)}</span></div>
    <div class="calc-row"><span class="calc-key">Kalan Pozisyon</span><span class="calc-val ${remainingAfter <= 0 ? 'neg' : 'open-col'}">$${Math.max(0, remainingAfter).toLocaleString()}</span></div>
    ${remainingAfter <= 0 ? '<div class="calc-row"><span class="calc-key" style="color:var(--orange)">⚠️ Pozisyon tamamen kapanır</span><span class="calc-val"></span></div>' : ''}
  `;
}

function confirmPartialClose() {
  const t = trades.find(x => x.id === activePartialCloseId);
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('pc-price').value);
  const closeSize = parseFloat(document.getElementById('pc-size').value);
  const date = document.getElementById('pc-date').value;
  const note = document.getElementById('pc-note').value.trim();

  if (!exitPrice || !closeSize) { showToast('⚠️ Fiyat ve miktar girin!', 'err'); return; }

  const priceDiff = t.direction === 'long' ? exitPrice - t.entry : t.entry - exitPrice;
  const pnl = closeSize * Math.abs(exitPrice - t.entry) / t.entry * (priceDiff >= 0 ? 1 : -1);

  if (!t.partialExits) t.partialExits = [];
  t.partialExits.push({ price: exitPrice, size: closeSize, date, pnl: parseFloat(pnl.toFixed(2)), note });

  // Check if fully closed
  const closedSize = t.partialExits.reduce((s, p) => s + (p.size || 0), 0);
  const totalPnl = t.partialExits.reduce((s, p) => s + (p.pnl || 0), 0);
  const remainingSize = (t.originalPosSize || t.posSize) - closedSize;

  // Store original posSize first time
  if (!t.originalPosSize) t.originalPosSize = t.posSize;

  if (closedSize >= t.originalPosSize) {
    t.isOpen = false;
    t.posSize = 0;
    t.pnl = parseFloat(totalPnl.toFixed(2));
    t.outcome = totalPnl > 0.01 ? 'win' : totalPnl < -0.01 ? 'loss' : 'be';
    t.exitPrice = exitPrice;
    t.exitDate = date;
    showToast('✓ Pozisyon tamamen kapandı!');
  } else {
    t.posSize = parseFloat(remainingSize.toFixed(2));
    t.pnl = parseFloat(totalPnl.toFixed(2));
    showToast(`✓ Kısmi çıkış · Kalan: $${t.posSize.toLocaleString()} · Realize: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`);
  }

  saveData();
  document.getElementById('partial-close-modal').classList.remove('open');
  activePartialCloseId = null;
  renderTradeList();
  updateStats();
}

function closePartialCloseModal(e) {
  if (e.target === document.getElementById('partial-close-modal')) {
    document.getElementById('partial-close-modal').classList.remove('open');
    activePartialCloseId = null;
  }
}

function openCloseModal(id) {
  // Store ID globally FIRST - before anything else
  window.CLOSE_ID = id;
  activeCloseId = id;
  cfOutcome = null;
  cfPnl = null;
  cfReview = { again: null, exit: null, plan: null };

  ['again-yes','again-partial','again-no','exit-early','exit-right','exit-late','plan-yes','plan-partial','plan-no'].forEach(k => {
    const el = document.getElementById('rq-' + k);
    if (el) el.className = 't3-btn';
  });

  document.getElementById('cf-exit').value = '';
  document.getElementById('cf-note').value = '';
  document.getElementById('cf-date').value = new Date().toISOString().slice(0,10);
  document.getElementById('close-calc-box').className = 'calc-box';
  document.getElementById('close-calc-box').innerHTML = '<div class="calc-empty">Kapanış fiyatı gir → P&L ve sonuç otomatik hesaplanır</div>';

  // Reset mistakes
  selectedMistakes = [];
  document.querySelectorAll('#mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));

  // Reset close screenshot
  removeCloseScreenshot();

  showDetail(id, true);
  // Store ID globally - most reliable approach
  window.CLOSE_ID = id;
}

function setReview(key, val) {
  cfReview[key] = val;
  const cls = { yes:'active-yes', no:'active-no', partial:'active-partial', early:'active-no', right:'active-yes', late:'active-partial' };
  const groups = { again:['yes','partial','no'], exit:['early','right','late'], plan:['yes','partial','no'] };
  groups[key].forEach(v => {
    const el = document.getElementById(`rq-${key}-${v}`);
    if (el) el.className = 't3-btn' + (v === val ? ' ' + cls[v] : '');
  });
}

function recalcClose() {
  const id = window.CLOSE_ID;
  const t = trades.find(x => x.id === id || String(x.id) === String(id));
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('cf-exit').value);
  const box = document.getElementById('close-calc-box');

  if (!exitPrice || !t.entry) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Kapanış fiyatı gir → P&L ve sonuç otomatik hesaplanır</div>';
    return;
  }

  // For LONG: profit if exit > entry. For SHORT: profit if exit < entry.
  const priceDiff = t.direction === 'long' ? exitPrice - t.entry : t.entry - exitPrice;
  const remUsd = t.posSize ? t.posSize * Math.abs(exitPrice - t.entry) / t.entry * (priceDiff >= 0 ? 1 : -1) : 0;
  // Toplam P&L = kısmi çıkışların realize P&L toplamı + kalan pozisyonun kapanış P&L'i
  const partials = t.partialExits || [];
  const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);
  const usd = remUsd + realized;
  const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;

  let outcome = 'be';
  if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';

  const rawMovePct = (exitPrice - t.entry) / t.entry * 100;
  // Direction-aware: positive = profit for this direction
  const dirMovePct = priceDiff / t.entry * 100;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row">
      <span class="calc-key">Fiyat Hareketi</span>
      <span class="calc-val ${rawMovePct>=0?'pos':'neg'}">${rawMovePct>=0?'+':''}${rawMovePct.toFixed(2)}%</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Yön Bazlı Hareket</span>
      <span class="calc-val ${dirMovePct>=0?'pos':'neg'}">${dirMovePct>=0?'+':''}${dirMovePct.toFixed(2)}% (${t.direction==='long'?'Long':'Short'})</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Sonuç</span>
      <span class="calc-val" style="font-weight:800;font-size:15px;color:${outcome==='win'?'var(--green)':outcome==='loss'?'var(--red)':'var(--muted)'}">
        ${outcome==='win'?'✓ WIN':outcome==='loss'?'✗ LOSS':'= BE'}
      </span>
    </div>
    ${partials.length ? `<div class="calc-row"><span class="calc-key">Kısmi Realize (${partials.length}×) + Kalan</span><span class="calc-val">${realized>=0?'+':''}$${realized.toFixed(2)} ${remUsd>=0?'+':'−'} $${Math.abs(remUsd).toFixed(2)}</span></div>` : ''}
    <div class="calc-row">
      <span class="calc-key">Gerçekleşen P&L</span>
      <span class="calc-val ${isProfit?'pos':'neg'}">${isProfit?'+':''}$${usd.toFixed(2)}</span>
    </div>
    ${t.sl ? `<div class="calc-row"><span class="calc-key">SL'e Mesafe</span><span class="calc-val">${(Math.abs(exitPrice-t.sl)/Math.abs(t.entry-t.sl)*100).toFixed(0)}% kaldı</span></div>` : ''}
  `;

  cfOutcome = outcome;
  cfPnl = usd;
}

function parsePnl(val) {
  if (!val && val !== 0) return NaN;
  // Replace comma with dot for locales that use comma as decimal separator
  return parseFloat(String(val).replace(',', '.'));
}

function closeTrade() {
  const id = window.CLOSE_ID;
  const t = trades.find(x => x.id === id || String(x.id) === String(id));
  if (!t) { showToast('⚠️ Modalı kapatıp tekrar aç. ID: ' + id, 'err'); return; }

  const exitPrice = parseFloat(document.getElementById('cf-exit').value);
  if (!exitPrice) {
    showToast('⚠️ Kapanış fiyatı girin!', 'err');
    return;
  }

  // Use auto-calculated values from recalcClose, or fallback if no entry
  const finalOutcome = cfOutcome || 'be';
  const finalPnl = cfPnl !== null ? cfPnl : 0;

  Object.assign(t, {
    isOpen: false,
    outcome: finalOutcome,
    pnl: parseFloat(finalPnl.toFixed(2)),
    exitPrice,
    exitDate: document.getElementById('cf-date').value,
    closeNote: document.getElementById('cf-note').value.trim(),
    mistakes: [...selectedMistakes],
    closeScreenshot: closeScreenshotData,
    review: { ...cfReview }
  });

  saveData();
  document.getElementById('modal-overlay').classList.remove('open');
  activeCloseId = null;
  cfOutcome = null;
  cfPnl = null;
  renderTradeList();
  updateStats();
  showToast('✓ Pozisyon kapatıldı!');
}

// ── RENDER ──
function setFilter(f, btn) {
  currentFilter = f;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderTradeList();
}

function renderTradeList() {
  const list = document.getElementById('trade-list');
  const filtered = trades.filter(t => {
    if (currentFilter === 'all') return true;
    if (currentFilter === 'open') return t.isOpen;
    if (currentFilter === 'closed') return !t.isOpen;
    if (currentFilter === 'win') return t.outcome === 'win';
    if (currentFilter === 'loss') return t.outcome === 'loss';
    if (currentFilter === 'long') return t.direction === 'long';
    if (currentFilter === 'short') return t.direction === 'short';
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="icon">📋</div><h3>İşlem yok</h3><p>+ Ekle sekmesinden işlem kaydet</p></div>`;
    return;
  }

  list.innerHTML = filtered.map(t => {
    const isOpen = t.isOpen;
    const hasPnl = t.pnl !== null && t.pnl !== undefined;
    const pnlCls = isOpen ? 'open-col' : !hasPnl ? '' : t.pnl > 0 ? 'pos' : t.pnl < 0 ? 'neg' : '';
    const pnlStr = isOpen ? 'AÇIK' : !hasPnl ? '—' : t.pnl >= 0 ? `+$${t.pnl.toFixed(2)}` : `-$${Math.abs(t.pnl).toFixed(2)}`;

    let calcLine = '';
    if (t.posSize) {
      const parts = [`Poz: $${t.posSize.toLocaleString()}`];
      if (t.entries && t.entries.length > 1) parts.push(`Ort. Giriş: ${t.entry}  ·  ${t.entries.length}× kademe`);
      if (t.entry && t.sl) {
        const risk = t.posSize * Math.abs((t.sl-t.entry)/t.entry);
        parts.push(`Risk: $${risk.toFixed(0)}`);
      }
      if (t.rr) parts.push(`R:R 1:${t.rr}`);
      calcLine = parts.join('  ·  ');
    } else if (t.rr) {
      calcLine = `R:R 1:${t.rr}`;
    }

    // Partial exits summary line
    const partialLine = (t.partialExits && t.partialExits.length > 0)
      ? `<div class="card-calc" style="color:var(--accent)">📤 ${t.partialExits.length} kısmi çıkış · Realize: ${t.partialExits.reduce((s,p)=>s+p.pnl,0)>=0?'+':''}$${t.partialExits.reduce((s,p)=>s+p.pnl,0).toFixed(2)}</div>`
      : '';

    return `<div class="trade-card ${isOpen?'open':t.outcome}" onclick="showDetail(${t.id}, false)">
      <div class="card-top">
        <div>
          <div class="card-symbol">${t.symbol}${t.tradeNumber ? ` <span style="font-size:11px;color:var(--muted);font-weight:400">#${t.tradeNumber}</span>` : ''}</div>
          <div class="card-meta">
            <span class="badge badge-${t.direction}">${t.direction.toUpperCase()}</span>
            <span class="badge badge-tf">${t.timeframe}</span>
            ${(() => {
              const strats = Array.isArray(t.strategies) ? t.strategies : t.strategy ? [t.strategy] : [];
              return strats.length ? `<span class="badge badge-tf">${strats.join(' + ')}</span>` : '';
            })()}
            ${isOpen ? `<span class="badge badge-open">⏳ AÇIK</span>` : ''}
          </div>
        </div>
        <div style="text-align:right">
          <div class="card-pnl ${pnlCls}">${pnlStr}</div>
          <div class="card-date">${t.date} ${t.time}</div>
          <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:6px">
            <button class="delete-btn" onclick="editTrade(event,${t.id})" style="position:static;padding:3px 6px">✏️</button>
            <button class="delete-btn" onclick="deleteTrade(event,${t.id})" style="position:static;padding:3px 6px">🗑</button>
          </div>
        </div>
      </div>
      ${calcLine ? `<div class="card-calc">${calcLine}</div>` : ''}
      ${partialLine}
      ${t.note ? `<div class="card-note">${t.note.slice(0,90)}${t.note.length>90?'...':''}</div>` : ''}
      ${isOpen ? `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:10px">
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px" onclick="event.stopPropagation();openAddPositionModal(${t.id})">➕ KADEME</button>
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px;border-color:var(--accent);color:var(--accent)" onclick="event.stopPropagation();openPartialCloseModal(${t.id})">📤 KISMİ ÇIKIŞ</button>
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px" onclick="event.stopPropagation();openCloseModal(${t.id})">🔒 TAM KAPAT</button>
        </div>` : ''}
    </div>`;
  }).join('');
}

function showDetail(id, openClose = false) {
  if (openClose) window.CLOSE_ID = id;
  const t = trades.find(x => x.id === id);
  if (!t) return;
  const eMap = ['','😰 Çok Kötü','😕 Kötü','😐 Normal','🙂 İyi','😎 Çok İyi'];
  const rAgain = {yes:'Kesinlikle alırdım', partial:'Belki alırdım', no:'Almazdım'};
  const rExit = {early:'Erken çıktım', right:'Doğru zamanlama', late:'Geç kaldım'};
  const rPlan = {yes:'Tam uydum', partial:'Kısmen uydum', no:'Plansız girişti'};

  const hasPnl = t.pnl !== null && t.pnl !== undefined;
  const pnlStr = t.isOpen ? '—' : !hasPnl ? '—' : t.pnl >= 0 ? `+$${t.pnl.toFixed(2)}` : `-$${Math.abs(t.pnl).toFixed(2)}`;

  // Calculated derived values
  const dirCls = t.direction === 'long' ? 'pos' : 'neg';
  const outcomeCls = t.isOpen ? 'open-col' : t.outcome === 'win' ? 'pos' : t.outcome === 'loss' ? 'neg' : '';
  const outcomeLbl = t.isOpen ? '⏳ AÇIK' : t.outcome.toUpperCase();
  const riskVal = (t.entry && t.sl && t.posSize) ? `-$${(t.posSize*Math.abs((t.sl-t.entry)/t.entry)).toFixed(2)}` : null;
  const targetVal = (t.entry && t.tp && t.posSize) ? `+$${(t.posSize*Math.abs((t.tp-t.entry)/t.entry)).toFixed(2)}` : null;
  const stratsArr = Array.isArray(t.strategies) ? t.strategies : t.strategy ? [t.strategy] : [];

  // ROW GROUPS — each is a compact inline row
  const groups = [];

  // Status chips row: LONG · AÇIK · #1 · H4
  const chips = [
    `<span class="${dirCls}" style="font-weight:800">${t.direction.toUpperCase()}</span>`,
    `<span class="${outcomeCls}" style="font-weight:800">${outcomeLbl}</span>`,
    t.tradeNumber ? `<span style="color:var(--muted)">#${t.tradeNumber}</span>` : null,
    t.timeframe ? `<span style="color:var(--muted)">${t.timeframe}</span>` : null,
  ].filter(Boolean);
  groups.push({ type: 'chips', content: chips.join(' <span style="color:var(--border)">·</span> ') });

  // Poz + R:R pair
  const pair1 = [];
  if (t.posSize) pair1.push({ k: 'Poz', v: `$${t.posSize.toLocaleString()}` });
  if (t.rr) pair1.push({ k: 'R:R', v: `1 : ${t.rr}` });
  if (pair1.length) groups.push({ type: 'row', fields: pair1 });

  // Risk + Hedef pair
  const pair2 = [];
  if (riskVal) pair2.push({ k: 'Risk', v: riskVal, cls: 'neg' });
  if (targetVal) pair2.push({ k: 'Hedef', v: targetVal, cls: 'pos' });
  if (pair2.length) groups.push({ type: 'row', fields: pair2 });

  // P&L standalone (closed)
  if (!t.isOpen && hasPnl) {
    groups.push({ type: 'row', fields: [{ k: 'P&L', v: pnlStr, cls: t.pnl >= 0 ? 'pos' : 'neg', big: true }] });
  }

  // Giriş + SL + TP triple
  const priceFields = [];
  if (t.entry) {
    const entryDisp = t.entries && t.entries.length > 1
      ? `${t.entry} <span style="color:var(--muted);font-size:10px">(${t.entries.length}×)</span>`
      : String(t.entry);
    priceFields.push({ k: 'Giriş', v: entryDisp });
  }
  if (t.sl) priceFields.push({ k: 'SL', v: String(t.sl) });
  if (t.tp) priceFields.push({ k: 'TP', v: String(t.tp) });
  if (priceFields.length) groups.push({ type: 'row', fields: priceFields });

  // Exit info (closed)
  const exitFields = [];
  if (t.exitPrice) exitFields.push({ k: 'Çıkış', v: String(t.exitPrice) });
  if (t.exitDate || t.exitTime) exitFields.push({ k: 'Çıkış T.', v: t.exitDate || t.exitTime });
  if (exitFields.length) groups.push({ type: 'row', fields: exitFields });

  // Setup + Plan + Duygu
  const meta = [];
  if (t.setupQuality) meta.push({ k: 'Setup', v: t.setupQuality });
  if (t.planFollowed) meta.push({ k: 'Plan', v: t.planFollowed === 'yes' ? '✓ Dahili' : '✗ Plansız' });
  if (t.emotion) meta.push({ k: 'Duygu', v: t.emotion });
  if (meta.length) groups.push({ type: 'row', fields: meta });

  // Strateji (full)
  if (stratsArr.length) groups.push({ type: 'full', k: 'Strateji', v: stratsArr.join(' + ') });

  // Not (full)
  if (t.note) groups.push({ type: 'full', k: 'Giriş Notu', v: t.note });

  // Kademe / Kısmi çıkış detayları
  if (t.entries && t.entries.length > 1) {
    groups.push({ type: 'sep', label: '── Kademeler', color: 'var(--accent)' });
    t.entries.forEach((e, i) => groups.push({ type: 'full', k: `Kademe ${i+1}`, v: `${e.price}  ·  $${e.size?.toLocaleString()}  ·  ${e.date}` }));
  }
  if (t.partialExits && t.partialExits.length > 0) {
    groups.push({ type: 'sep', label: '── Kısmi Çıkışlar', color: 'var(--accent)' });
    t.partialExits.forEach((p, i) => {
      groups.push({ type: 'full', k: `Kısmi ${i+1}`, v: `${p.price}  ·  $${p.size?.toLocaleString()}  ·  <span class="${p.pnl>=0?'pos':'neg'}">${p.pnl>=0?'+':''}$${p.pnl.toFixed(2)}</span>${p.note?' · '+p.note:''}` });
    });
    const totalRealized = t.partialExits.reduce((s,p)=>s+p.pnl, 0);
    groups.push({ type: 'row', fields: [{ k: 'Toplam Realize', v: `${totalRealized>=0?'+':''}$${totalRealized.toFixed(2)}`, cls: totalRealized >= 0 ? 'pos' : 'neg' }] });
  }
  // Review + mistakes
  if (!t.isOpen && t.review && (t.review.again || t.review.exit || t.review.plan || t.closeNote)) {
    groups.push({ type: 'sep', label: '── Kapanış Değerlendirmesi', color: 'var(--accent)' });
    if (t.review.again) groups.push({ type: 'full', k: 'Tekrar alır mıydın?', v: rAgain[t.review.again]||t.review.again });
    if (t.review.exit) groups.push({ type: 'full', k: 'Çıkış zamanlaması', v: rExit[t.review.exit]||t.review.exit });
    if (t.review.plan) groups.push({ type: 'full', k: 'Plan uyumu (çıkış)', v: rPlan[t.review.plan]||t.review.plan });
    if (t.closeNote) groups.push({ type: 'full', k: 'Kapanış Notu', v: t.closeNote });
  }
  if (!t.isOpen && t.mistakes && t.mistakes.length > 0) {
    groups.push({ type: 'sep', label: '── Hatalar', color: 'var(--red)' });
    groups.push({ type: 'full', k: 'Yapılan Hatalar', v: t.mistakes.join(', ') });
  }

  document.getElementById('modal-title').textContent = `${t.symbol}${t.market ? ' · ' + t.market : ''} — ${t.date}`;

  // Render groups
  let bodyHtml = '';
  groups.forEach(g => {
    if (g.type === 'chips') {
      bodyHtml += `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-family:'Space Mono',monospace;font-size:13px;letter-spacing:0.5px">${g.content}</div>`;
    } else if (g.type === 'sep') {
      bodyHtml += `<div class="section-sep" style="color:${g.color};margin:10px 0 4px">${g.label}</div>`;
    } else if (g.type === 'full') {
      bodyHtml += `<div style="padding:7px 0;border-bottom:1px solid var(--border)"><div style="font-size:10px;color:#b0b0c8;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">${g.k}</div><div style="font-family:'Space Mono',monospace;font-size:13px;font-weight:700;word-break:break-word">${g.v}</div></div>`;
    } else if (g.type === 'row') {
      const n = g.fields.length;
      const gridCols = n === 1 ? '1fr' : n === 2 ? '1fr 1fr' : n === 3 ? '1.2fr 1fr 1fr' : 'repeat(' + n + ', 1fr)';
      bodyHtml += `<div style="display:grid;grid-template-columns:${gridCols};gap:0 12px;padding:7px 0;border-bottom:1px solid var(--border)">`;
      g.fields.forEach(f => {
        const valStyle = `font-family:'Space Mono',monospace;font-size:${f.big?'16px':'13px'};font-weight:700;word-break:break-word`;
        const valClass = f.cls ? ` class="${f.cls}"` : '';
        bodyHtml += `<div style="min-width:0"><div style="font-size:10px;color:#b0b0c8;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">${f.k}</div><div${valClass} style="${valStyle}">${f.v}</div></div>`;
      });
      bodyHtml += '</div>';
    }
  });

  if (t.screenshot || t.closeScreenshot) {
    bodyHtml += `<div style="margin-top:14px"><div class="section-sep" style="color:var(--muted);margin-bottom:8px">── Görseller</div>`;
    if (t.screenshot) bodyHtml += `<div style="margin-bottom:8px"><div style="font-size:10px;color:var(--muted);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.8px">Giriş</div><img src="${t.screenshot}" style="width:100%;border-radius:10px;border:1px solid var(--border)" alt="Giriş Screenshot"></div>`;
    if (t.closeScreenshot) bodyHtml += `<div><div style="font-size:10px;color:var(--muted);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.8px">Kapanış</div><img src="${t.closeScreenshot}" style="width:100%;border-radius:10px;border:1px solid var(--border)" alt="Kapanış Screenshot"></div>`;
    bodyHtml += `</div>`;
  }

  document.getElementById('modal-body').innerHTML = bodyHtml;

  document.getElementById('close-form').style.display = (t.isOpen || openClose) ? 'block' : 'none';
  // Set CLOSE_ID whenever close form is shown (open trade or explicit close)
  if (t.isOpen || openClose) {
    window.CLOSE_ID = id;
    activeCloseId = id;
    const idStr = String(id);
    document.getElementById('close-trade-id').value = idStr;
    document.getElementById('btn-confirm-close').dataset.closeId = idStr;
    document.getElementById('cf-exit').dataset.tradeId = idStr;
  }
  document.getElementById('modal-overlay').classList.add('open');
}

function closeModal(e) {
  if (e.target === document.getElementById('modal-overlay') && e.type === 'click') {
    document.getElementById('modal-overlay').classList.remove('open');
    activeCloseId = null;
  }
}

// Touch-safe modal close — only close if tap started AND ended on overlay (not scroll)
(function() {
  let touchStartTarget = null;
  const overlay = document.getElementById('modal-overlay');
  overlay.addEventListener('touchstart', e => { touchStartTarget = e.target; }, { passive: true });
  overlay.addEventListener('touchend', e => {
    if (touchStartTarget === overlay && e.target === overlay) {
      overlay.classList.remove('open');
      activeCloseId = null;
    }
    touchStartTarget = null;
  });
  // Also handle mouse click for desktop
  overlay.addEventListener('click', e => {
    if (e.target === overlay) {
      overlay.classList.remove('open');
      activeCloseId = null;
    }
  });
})();

function editTrade(e, id) {
  e.stopPropagation();
  const t = trades.find(x => x.id === id);
  if (!t) return;

  // Switch to add page
  switchPage('add', document.querySelector('.tab'));
  
  // Fill form
  editingTradeId = t.id;
  document.getElementById('f-date').value = t.date || '';
  document.getElementById('f-trade-number').value = t.tradeNumber || '';
  document.getElementById('f-entry').value = t.entry || '';
  document.getElementById('f-sl').value = t.sl || '';
  document.getElementById('f-tp').value = t.tp || '';
  document.getElementById('f-possize').value = t.posSize || '';
  document.getElementById('f-note').value = t.note || '';

  // Market + Symbol restore
  document.getElementById('f-market').value = t.market || 'Kripto';
  onMarketChange();
  const sel = document.getElementById('f-symbol-select');
  const preset = SYMBOL_PRESETS[t.market || 'Kripto'];
  if (preset && preset.includes(t.symbol)) {
    sel.value = t.symbol;
    document.getElementById('f-symbol').value = t.symbol;
    document.getElementById('symbol-custom-wrap').style.display = 'none';
  } else if (t.symbol) {
    if (preset) sel.value = '__other__';
    document.getElementById('symbol-custom-wrap').style.display = '';
    document.getElementById('f-symbol').value = t.symbol;
  }
  if (t.timeframe) document.getElementById('f-tf').value = t.timeframe;
  
  setSelectedStrategies(t.strategies || t.strategy || []);
  setDir(t.direction || 'long');
  if (t.emotion) document.getElementById('f-emotion').value = t.emotion;
  if (t.planFollowed) setPlan(t.planFollowed);
  if (t.setupQuality) setSetupQuality(t.setupQuality);
  // Restore mistakes
  selectedMistakes = t.mistakes ? [...t.mistakes] : [];
  document.querySelectorAll('.mistake-item').forEach(m => {
    m.classList.toggle('selected', selectedMistakes.includes(m.dataset.val));
  });
  // Restore screenshot
  if (t.screenshot) {
    screenshotData = t.screenshot;
    document.getElementById('screenshot-img').src = t.screenshot;
    document.getElementById('screenshot-preview').style.display = 'block';
    document.getElementById('screenshot-placeholder').style.display = 'none';
    document.getElementById('screenshot-remove-btn').style.display = 'block';
    document.getElementById('screenshot-drop-area').style.borderColor = 'var(--accent)';
  }
  
  if (t.isOpen) {
    setTradeStatus('open');
  } else {
    setTradeStatus('closed');
    document.getElementById('f-exit').value = t.exitPrice || '';
    document.getElementById('f-exit-date').value = t.exitDate || t.exitTime || '';
    recalcEntry();
    // Restore inline close review data for closed trades
    if (t.review) {
      inlineReview = { again: t.review.again || null, exit: t.review.exit || null, plan: t.review.plan || null };
      if (t.review.again) setInlineReview('again', t.review.again);
      if (t.review.exit) setInlineReview('exit', t.review.exit);
      if (t.review.plan) setInlineReview('plan', t.review.plan);
    }
    if (t.mistakes && t.mistakes.length) {
      inlineMistakes = [...t.mistakes];
      document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => {
        m.classList.toggle('selected', inlineMistakes.includes(m.dataset.val));
      });
    }
    if (t.closeNote) {
      const noteEl = document.getElementById('icf-note');
      if (noteEl) noteEl.value = t.closeNote;
    }
    if (t.closeScreenshot) {
      inlineCloseScreenshotData = t.closeScreenshot;
      document.getElementById('inline-close-screenshot-img').src = t.closeScreenshot;
      document.getElementById('inline-close-screenshot-preview').style.display = 'block';
      document.getElementById('inline-close-screenshot-placeholder').style.display = 'none';
      document.getElementById('inline-close-screenshot-remove').style.display = 'block';
      document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--accent)';
    }
  }

  recalc();
  window.scrollTo(0, 0);
  showToast('✏️ Düzenleme modunda');
}

function deleteTrade(e, id) {
  e.stopPropagation();
  if (confirm('Bu işlemi silmek istiyor musun?')) {
    trades = trades.filter(t => t.id !== id);
    saveData(); renderTradeList(); updateStats();
    showToast('Silindi');
  }
}

// ── STATS ──
function updateStats() {
  const closed = trades.filter(t => !t.isOpen);
  const wins = closed.filter(t => t.outcome === 'win').length;
  const openCount = trades.filter(t => t.isOpen).length;
  const netPnl = closed.reduce((s,t) => s+(t.pnl||0), 0);
  const wr = closed.length > 0 ? Math.round(wins/closed.length*100) : null;

  document.getElementById('stat-total').textContent = trades.length + (openCount > 0 ? ` (${openCount}⏳)` : '');
  document.getElementById('stat-wr').textContent = wr !== null ? `${wr}%` : '—';
  document.getElementById('stat-wr').className = `stat-val ${wr >= 50 ? 'pos' : wr !== null ? 'neg' : ''}`;
  document.getElementById('stat-pnl').textContent = `${netPnl>=0?'+':''}$${netPnl.toFixed(0)}`;
  document.getElementById('stat-pnl').className = `stat-val ${netPnl>0?'pos':netPnl<0?'neg':''}`;
}

// ── ANALYTICS ──
function updateAnalytics() {
  // Render new sections regardless
  renderEquityCurve();
  renderQualityBreakdown();
  renderEmotionBreakdown();

  const closed = trades.filter(t => !t.isOpen);
  const openCount = trades.filter(t => t.isOpen).length;

  document.getElementById('a-total').textContent = trades.length;
  document.getElementById('a-open-count').textContent = openCount > 0 ? `${openCount} açık pozisyon` : 'tümü kapalı';

  if (closed.length === 0) return;
  const wins = closed.filter(t => t.outcome === 'win');
  const losses = closed.filter(t => t.outcome === 'loss');
  const wr = ((wins.length/closed.length)*100).toFixed(1);
  const netPnl = closed.reduce((s,t) => s+(t.pnl||0), 0);
  const pnlList = closed.map(t=>t.pnl||0).filter(p=>p!==0);
  const best = pnlList.length ? Math.max(...pnlList) : 0;
  const worst = pnlList.length ? Math.min(...pnlList) : 0;

  document.getElementById('a-wr').textContent = `${wr}%`;
  document.getElementById('a-wl-text').textContent = `${wins.length}W / ${losses.length}L`;
  document.getElementById('a-wl-bar').style.width = `${wr}%`;
  document.getElementById('a-wins').textContent = `${wins.length} kazanç`;
  document.getElementById('a-losses').textContent = `${losses.length} kayıp`;

  const pnlEl = document.getElementById('a-pnl');
  pnlEl.textContent = `${netPnl>=0?'+':''}$${netPnl.toFixed(2)}`;
  pnlEl.className = `a-val ${netPnl>=0?'pos':'neg'}`;

  const avgW = wins.length ? wins.reduce((s,t)=>s+(t.pnl||0),0)/wins.length : 0;
  const avgL = losses.length ? Math.abs(losses.reduce((s,t)=>s+(t.pnl||0),0)/losses.length) : 0;
  document.getElementById('a-rr').textContent = avgL > 0 ? `1:${(avgW/avgL).toFixed(2)}` : '—';

  document.getElementById('a-best').textContent = pnlList.length ? `+$${best.toFixed(2)}` : '—';
  document.getElementById('a-best-sym').textContent = closed.find(t=>t.pnl===best)?.symbol || '';
  document.getElementById('a-worst').textContent = pnlList.length ? `-$${Math.abs(worst).toFixed(2)}` : '—';
  document.getElementById('a-worst-sym').textContent = closed.find(t=>t.pnl===worst)?.symbol || '';

  // Strategy
  const strats = {};
  closed.forEach(t => {
    if (!t.strategy) return;
    if (!strats[t.strategy]) strats[t.strategy] = {total:0,wins:0};
    strats[t.strategy].total++;
    if (t.outcome === 'win') strats[t.strategy].wins++;
  });
  document.getElementById('strategy-breakdown').innerHTML = Object.keys(strats).length === 0
    ? '<span style="color:var(--muted);font-size:13px">Strateji verisi yok</span>'
    : Object.entries(strats).sort((a,b)=>b[1].total-a[1].total).map(([name,s]) => {
        const wr = Math.round(s.wins/s.total*100);
        return `<div class="symbol-row"><span class="symbol-name">${name}</span><div class="symbol-meta"><div class="${wr>=50?'pos':'neg'}" style="font-weight:700;font-family:'Space Mono',monospace">${wr}%</div><div class="symbol-trades">${s.total} işlem</div></div></div>`;
      }).join('');

  // Symbols
  const syms = {};
  closed.forEach(t => {
    if (!syms[t.symbol]) syms[t.symbol] = {total:0,pnl:0};
    syms[t.symbol].total++; syms[t.symbol].pnl += (t.pnl||0);
  });
  document.getElementById('symbol-breakdown').innerHTML = Object.entries(syms)
    .sort((a,b)=>b[1].total-a[1].total)
    .map(([sym,s]) => `<div class="symbol-row"><span class="symbol-name">${sym}</span><div class="symbol-meta"><div class="${s.pnl>=0?'pos':'neg'}" style="font-weight:700;font-family:'Space Mono',monospace">${s.pnl>=0?'+':''}$${s.pnl.toFixed(2)}</div><div class="symbol-trades">${s.total} işlem</div></div></div>`).join('')
    || '<span style="color:var(--muted);font-size:13px">Veri yok</span>';
}

// ── EXCEL ──
function exportToExcel() {
  if (trades.length === 0) { showToast('⚠️ İşlem yok!'); return; }
  const eMap = {1:'Çok Kötü',2:'Kötü',3:'Normal',4:'İyi',5:'Çok İyi'};
  const rAgain = {yes:'Kesinlikle alırdım',partial:'Belki',no:'Almazdım'};
  const rExit = {early:'Erken çıktım',right:'Doğru zamanlama',late:'Geç kaldım'};
  const rPlan = {yes:'Tam uydum',partial:'Kısmen',no:'Plansız girişti'};

  const data = trades.map(t => {
    const risk = (t.entry&&t.sl&&t.posSize) ? (t.posSize*Math.abs((t.sl-t.entry)/t.entry)).toFixed(2) : '';
    const tpUsd = (t.entry&&t.tp&&t.posSize) ? (t.posSize*Math.abs((t.tp-t.entry)/t.entry)).toFixed(2) : '';
    const strats = Array.isArray(t.strategies) ? t.strategies.join(' + ') : t.strategy || '';
    return {
      'Giriş Tarihi':t.date, 'Giriş Saati':t.time, 
      'Gün İçi Sıra':t.tradeNumber||'',
      'Sembol':t.symbol, 'Piyasa':t.market,
      'Yön':t.direction==='long'?'Long':'Short', 'Zaman Dilimi':t.timeframe,
      'Strateji':strats,
      'Setup Kalitesi':t.setupQuality||'',
      'Giriş':t.entry||'', 'SL':t.sl||'', 'TP':t.tp||'',
      'Çıkış Fiyatı':t.exitPrice||'', 'Çıkış Tarihi':t.exitDate||t.exitTime||'',
      'Pozisyon ($)':t.posSize||'', 'Risk ($)':risk, 'Hedef Kâr ($)':tpUsd, 'R:R':t.rr?`1:${t.rr}`:'',
      'Sonuç':t.isOpen?'Açık':t.outcome==='win'?'Kazanç':t.outcome==='loss'?'Kayıp':'Başabaş',
      'P&L ($)':t.pnl!==null?t.pnl:'',
      'Duygu':t.emotion||'',
      'Yapılan Hatalar':t.mistakes&&t.mistakes.length?t.mistakes.join(', '):'',
      'Plan Uyumu (Giriş)':t.planFollowed==='yes'?'Evet':t.planFollowed==='no'?'Hayır':'',
      'Giriş Notu':t.note||'',
      'Tekrar Alır Mıydın?':t.review?.again?rAgain[t.review.again]:'',
      'Çıkış Zamanlaması':t.review?.exit?rExit[t.review.exit]:'',
      'Kapanış Plan Uyumu':t.review?.plan?rPlan[t.review.plan]:'',
      'Kapanış Notu':t.closeNote||'',
      'Screenshot':t.screenshot?'Var':'',
    };
  });

  const closed = trades.filter(t=>!t.isOpen);
  const wins = closed.filter(t=>t.outcome==='win');
  const losses = closed.filter(t=>t.outcome==='loss');
  const netPnl = closed.reduce((s,t)=>s+(t.pnl||0),0);
  const summary = [
    {İstatistik:'Toplam İşlem', Değer:trades.length},
    {İstatistik:'Açık Pozisyon', Değer:trades.filter(t=>t.isOpen).length},
    {İstatistik:'Win Rate', Değer:closed.length?((wins.length/closed.length)*100).toFixed(1)+'%':'—'},
    {İstatistik:'Net P&L ($)', Değer:netPnl.toFixed(2)},
    {İstatistik:'Ort. Kazanç ($)', Değer:wins.length?(wins.reduce((s,t)=>s+(t.pnl||0),0)/wins.length).toFixed(2):'—'},
    {İstatistik:'Ort. Kayıp ($)', Değer:losses.length?(losses.reduce((s,t)=>s+(t.pnl||0),0)/losses.length).toFixed(2):'—'},
    {İstatistik:'Export', Değer:new Date().toLocaleDateString('tr-TR')},
  ];

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(data);
  const ws2 = XLSX.utils.json_to_sheet(summary);
  ws1['!cols'] = Array(24).fill({wch:16});
  XLSX.utils.book_append_sheet(wb, ws1, 'İşlemler');
  XLSX.utils.book_append_sheet(wb, ws2, 'Özet');
  XLSX.writeFile(wb, `TradeJournal_${new Date().toISOString().slice(0,10)}.xlsx`);
  showToast('✓ Excel indirildi!');
}

function resetAllData() {
  const cloudWarn = (typeof cloud !== 'undefined' && cloud.user) ? '\n\n⚠️ Bulut hesabındaki veriler de silinir — tüm cihazlardan kaybolur!' : '';
  if (confirm('Tüm işlemleri silmek istediğine emin misin? Bu işlem geri alınamaz.' + cloudWarn)) {
    trades = [];
    saveData();
    // Also clear legacy localStorage
    try { localStorage.removeItem('tradelog_v3'); localStorage.removeItem('tradelog_v3_backup'); } catch(e) {}
    renderTradeList();
    updateStats();
    showToast('✓ Tüm veriler silindi');
  }
}

// Fire-and-forget save: writes to IndexedDB in background.
// localStorage used as small backup (first 50 trades without screenshots) for safety.
let _pendingSaves = 0;
function saveData() {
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
  if (typeof cloudSchedulePush === 'function') cloudSchedulePush();
  return { ok: true }; // Optimistic - IndexedDB rarely fails
}

function showToast(msg, type) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.background = type === 'err' ? 'rgba(255,61,110,0.95)' : 'rgba(0,229,255,0.95)';
  t.classList.add('show');
  clearTimeout(t._hideTimer);
  t._hideTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

// ── MODAL HANDLE & SWIPE TO CLOSE ──
function closeAnyModal() {
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  overlays.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
    }
  });
  activeCloseId = null;
  activeAddPositionId = null;
  activePartialCloseId = null;
  window.CLOSE_ID = null;
}

function attachHandleListeners() {
  document.querySelectorAll('.modal-handle').forEach(handle => {
    if (handle.dataset.attached) return;
    handle.dataset.attached = '1';
    // Tap to close
    handle.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAnyModal();
    });
    // Swipe down to close
    let startY = null;
    const modal = handle.closest('.modal');
    handle.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
    }, { passive: true });
    handle.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0 && modal) modal.style.transform = `translateY(${Math.min(dy, 200)}px)`;
    }, { passive: true });
    handle.addEventListener('touchend', (e) => {
      if (startY === null) return;
      const dy = (e.changedTouches[0].clientY) - startY;
      if (modal) modal.style.transform = '';
      if (dy > 60) closeAnyModal();
      startY = null;
    });
  });
}

// ── PRE-TRADE CHECKLIST ──
function showChecklist() {
  // Reset checks
  document.querySelectorAll('#checklist-items .mistake-item').forEach(el => el.classList.remove('selected'));
  document.getElementById('checklist-warning').style.display = 'none';
  document.getElementById('checklist-modal').classList.add('open');
}

function closeChecklist(e) {
  if (e && e.target.id !== 'checklist-modal') return;
  document.getElementById('checklist-modal').classList.remove('open');
}

function toggleCheck(el) {
  el.classList.toggle('selected');
  const all = document.querySelectorAll('#checklist-items .mistake-item');
  const allChecked = Array.from(all).every(x => x.classList.contains('selected'));
  const warn = document.getElementById('checklist-warning');
  if (!allChecked) {
    const missing = Array.from(all).filter(x => !x.classList.contains('selected'))
      .map(x => x.querySelector('.mistake-name').textContent).join(' • ');
    warn.textContent = '⚠️ Eksik: ' + missing + '. Hepsini onaylamadan kayıt zorlaşır.';
    warn.style.display = 'block';
  } else {
    warn.style.display = 'none';
  }
}

function confirmChecklist() {
  const all = document.querySelectorAll('#checklist-items .mistake-item');
  const allChecked = Array.from(all).every(x => x.classList.contains('selected'));
  if (!allChecked) {
    if (!confirm('⚠️ Tüm kontroller işaretlenmedi. Yine de kaydetmek istiyor musun?')) return;
  }
  document.getElementById('checklist-modal').classList.remove('open');
  doSaveTrade();
}

// ── DISCIPLINE WARNINGS ──
function updateDisciplineWarnings() {
  const container = document.getElementById('discipline-warnings');
  if (!container) return;
  const warnings = [];

  const today = new Date().toISOString().slice(0,10);
  const todaysTrades = trades.filter(t => t.date === today);
  if (todaysTrades.length >= 3) {
    warnings.push({ icon: '🚨', text: `Bugün ${todaysTrades.length} trade açtın. Overtrading riski.`, color: 'red' });
  }

  // Last 3 trades win streak
  const closed = trades.filter(t => !t.isOpen).slice(-3);
  if (closed.length === 3 && closed.every(t => t.outcome === 'win')) {
    warnings.push({ icon: '⚡', text: 'Son 3 trade kazanç. Overconfidence — kurallarına sıkı sıkı bağlı kal.', color: 'orange' });
  }

  // Last trade was loss → revenge risk
  const lastClosed = trades.filter(t => !t.isOpen).slice(-1)[0];
  if (lastClosed && lastClosed.outcome === 'loss') {
    const lastDate = lastClosed.date + ' ' + (lastClosed.time || '00:00');
    const lastTime = new Date(lastDate).getTime();
    const hoursSince = (Date.now() - lastTime) / 3600000;
    if (hoursSince < 2) {
      warnings.push({ icon: '🛑', text: 'Son trade kayıptı (< 2 saat önce). İntikam tradesinden kaçın.', color: 'red' });
    }
  }

  // Today's loss streak
  const todaysLosses = todaysTrades.filter(t => t.outcome === 'loss').length;
  if (todaysLosses >= 2) {
    warnings.push({ icon: '⛔', text: `Bugün ${todaysLosses} kayıp aldın. Bugün durmayı düşün.`, color: 'red' });
  }

  if (warnings.length === 0) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'block';
  container.innerHTML = warnings.map(w => {
    const bg = w.color === 'red' ? 'rgba(255,61,110,0.1)' : 'rgba(255,149,0,0.1)';
    const border = w.color === 'red' ? 'var(--red)' : 'var(--orange)';
    const text = w.color === 'red' ? 'var(--red)' : 'var(--orange)';
    return `<div style="background:${bg};border:1px solid ${border};color:${text};padding:11px 14px;border-radius:10px;font-size:12px;line-height:1.5;margin-bottom:8px;font-weight:600">${w.icon} ${w.text}</div>`;
  }).join('');
}

// Live R:R + risk warnings tied to inputs
function checkLiveRiskWarnings() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const sl = parseFloat(document.getElementById('f-sl').value);
  const tp = parseFloat(document.getElementById('f-tp').value);
  const pos = parseFloat(document.getElementById('f-possize').value);

  let liveWarn = '';
  if (entry && sl && tp) {
    const risk = Math.abs((sl - entry) / entry);
    const reward = Math.abs((tp - entry) / entry);
    if (risk > 0) {
      const rr = reward / risk;
      if (rr < 1.5) liveWarn += `<div style="background:rgba(255,149,0,0.1);border:1px solid var(--orange);color:var(--orange);padding:8px 12px;border-radius:8px;font-size:11px;margin-top:8px">⚠️ R:R ${rr.toFixed(2)} — 1:1.5 altında. Beklenen değer düşük.</div>`;
    }
  }
  if (entry && sl && pos) {
    const riskUsd = pos * Math.abs((sl - entry) / entry);
    // Assume $5000 baseline, warn if risk > $200 (4%)
    if (riskUsd > 200) liveWarn += `<div style="background:rgba(255,61,110,0.1);border:1px solid var(--red);color:var(--red);padding:8px 12px;border-radius:8px;font-size:11px;margin-top:8px">🚨 Risk: $${riskUsd.toFixed(0)}. Yüksek risk — pozisyonu küçült.</div>`;
  }

  // Append to discipline warnings live
  let liveBox = document.getElementById('live-risk-warnings');
  if (!liveBox) {
    liveBox = document.createElement('div');
    liveBox.id = 'live-risk-warnings';
    const calcBox = document.getElementById('calc-box');
    if (calcBox) calcBox.parentNode.insertBefore(liveBox, calcBox.nextSibling);
  }
  liveBox.innerHTML = liveWarn;
}

// ── EQUITY CURVE ──
function renderEquityCurve() {
  const el = document.getElementById('equity-curve');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.pnl != null)
    .sort((a,b) => new Date(a.date + ' ' + (a.time||'00:00')) - new Date(b.date + ' ' + (b.time||'00:00')));
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:10px 0">Kapanmış trade yok</div>'; return; }

  let cum = 0;
  const points = closed.map(t => { cum += t.pnl; return cum; });
  const max = Math.max(0, ...points);
  const min = Math.min(0, ...points);
  const range = max - min || 1;
  const w = 340, h = 140, pad = 4;
  const xStep = points.length > 1 ? (w - pad*2) / (points.length - 1) : 0;
  const yMap = v => h - pad - ((v - min) / range) * (h - pad*2);

  const pathD = points.map((p,i) => `${i === 0 ? 'M' : 'L'} ${pad + i*xStep} ${yMap(p)}`).join(' ');
  const zeroY = yMap(0);
  const lastVal = points[points.length-1];
  const color = lastVal >= 0 ? 'var(--green)' : 'var(--red)';

  // Drawdown calc
  let peak = 0, maxDD = 0;
  points.forEach(p => { if (p > peak) peak = p; const dd = peak - p; if (dd > maxDD) maxDD = dd; });

  el.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
      <line x1="${pad}" y1="${zeroY}" x2="${w-pad}" y2="${zeroY}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <path d="${pathD}" stroke="${color}" stroke-width="2" fill="none" stroke-linejoin="round"/>
      ${points.map((p,i) => `<circle cx="${pad + i*xStep}" cy="${yMap(p)}" r="2.5" fill="${p >= 0 ? 'var(--green)' : 'var(--red)'}"/>`).join('')}
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:8px;font-family:'Space Mono',monospace">
      <span>Toplam: <span style="color:${lastVal>=0?'var(--green)':'var(--red)'};font-weight:700">$${lastVal.toFixed(0)}</span></span>
      <span>Max DD: <span style="color:var(--red);font-weight:700">-$${maxDD.toFixed(0)}</span></span>
      <span>${closed.length} trade</span>
    </div>
  `;
}

// ── SETUP QUALITY × OUTCOME ──
function renderQualityBreakdown() {
  const el = document.getElementById('quality-breakdown');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.outcome);
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px">Veri yok</div>'; return; }

  const buckets = { 'A+': [], 'A': [], 'B': [], 'C': [], '?': [] };
  closed.forEach(t => {
    const q = t.setupQuality || '?';
    if (buckets[q]) buckets[q].push(t);
    else buckets['?'].push(t);
  });

  let html = '';
  Object.entries(buckets).forEach(([q, list]) => {
    if (list.length === 0) return;
    const wins = list.filter(t => t.outcome === 'win').length;
    const wr = (wins / list.length * 100).toFixed(0);
    const totalPnl = list.reduce((s,t) => s + (t.pnl||0), 0);
    const colors = { 'A+': 'var(--green)', 'A': 'var(--accent)', 'B': 'var(--orange)', 'C': 'var(--red)', '?': 'var(--muted)' };
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--border);font-size:13px">
      <div style="display:flex;align-items:center;gap:10px">
        <span style="font-family:'Space Mono',monospace;font-weight:700;color:${colors[q]};min-width:24px">${q}</span>
        <span style="color:var(--muted);font-size:11px">${list.length} trade</span>
      </div>
      <div style="text-align:right">
        <div style="font-family:'Space Mono',monospace;font-weight:700;font-size:13px">${wr}% WR</div>
        <div style="font-family:'Space Mono',monospace;font-size:11px;color:${totalPnl>=0?'var(--green)':'var(--red)'}">${totalPnl>=0?'+':''}$${totalPnl.toFixed(0)}</div>
      </div>
    </div>`;
  });
  el.innerHTML = html || '<div style="color:var(--muted);font-size:12px">Veri yok</div>';
}

// ── EMOTION × OUTCOME ──
function renderEmotionBreakdown() {
  const el = document.getElementById('emotion-breakdown');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.outcome && t.emotion);
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px">Veri yok</div>'; return; }

  const groups = {};
  closed.forEach(t => {
    if (!groups[t.emotion]) groups[t.emotion] = [];
    groups[t.emotion].push(t);
  });

  const sorted = Object.entries(groups).sort((a,b) => b[1].length - a[1].length);
  let html = '';
  sorted.forEach(([emo, list]) => {
    const wins = list.filter(t => t.outcome === 'win').length;
    const wr = (wins / list.length * 100).toFixed(0);
    const totalPnl = list.reduce((s,t) => s + (t.pnl||0), 0);
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--border);font-size:13px">
      <div style="display:flex;align-items:center;gap:10px">
        <span style="font-weight:700;min-width:90px">${emo}</span>
        <span style="color:var(--muted);font-size:11px">${list.length}x</span>
      </div>
      <div style="text-align:right">
        <div style="font-family:'Space Mono',monospace;font-weight:700;font-size:13px">${wr}% WR</div>
        <div style="font-family:'Space Mono',monospace;font-size:11px;color:${totalPnl>=0?'var(--green)':'var(--red)'}">${totalPnl>=0?'+':''}$${totalPnl.toFixed(0)}</div>
      </div>
    </div>`;
  });
  el.innerHTML = html;
}

// ── COMPACT VIEW ──
function toggleCompact(btn) {
  const on = !document.body.classList.contains('compact');
  document.body.classList.toggle('compact', on);
  btn.classList.toggle('active', on);
  localStorage.setItem('tradelog_compact', on ? '1' : '0');
}

function loadCompactPref() {
  if (localStorage.getItem('tradelog_compact') === '1') {
    document.body.classList.add('compact');
    const btn = document.getElementById('compact-toggle');
    if (btn) btn.classList.add('active');
  }
}

// ── WEEKLY/MONTHLY/ALL REVIEW ──
let reviewPeriod = 7;

function setReviewPeriod(btn, days) {
  reviewPeriod = days;
  document.querySelectorAll('#review-period-tabs .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderReview();
}

function renderReview() {
  const el = document.getElementById('review-content');
  if (!el) return;

  const now = Date.now();
  const isAll = reviewPeriod === 'all';
  const cutoff = isAll ? 0 : now - reviewPeriod * 24 * 3600 * 1000;
  const periodTrades = trades.filter(t => {
    if (isAll) return true;
    const ts = new Date((t.date || '') + ' ' + (t.time || '00:00')).getTime();
    return ts >= cutoff;
  });
  const closed = periodTrades.filter(t => !t.isOpen);

  const periodLabel = isAll ? 'Tüm Zamanlar' : reviewPeriod === 7 ? 'Son 7 Gün' : `Son ${reviewPeriod} Gün`;
  const reportLabel = isAll ? 'Genel Rapor' : reviewPeriod === 7 ? 'Haftalık Rapor' : 'Aylık Rapor';

  if (periodTrades.length === 0) {
    el.innerHTML = `<div class="empty-state"><div class="icon">📊</div><h3>${periodLabel} için veri yok</h3><p>Trade kaydetmeye başla, özet burada belirir.</p></div>`;
    return;
  }

  const wins = closed.filter(t => t.outcome === 'win').length;
  const losses = closed.filter(t => t.outcome === 'loss').length;
  const wr = closed.length > 0 ? (wins / closed.length * 100).toFixed(0) : 0;
  const pnl = closed.reduce((s,t) => s + (t.pnl||0), 0);

  // Most common mistake
  const mistakeCount = {};
  closed.forEach(t => (t.mistakes||[]).forEach(m => { if (m !== 'Hatasız') mistakeCount[m] = (mistakeCount[m]||0) + 1; }));
  const topMistake = Object.entries(mistakeCount).sort((a,b) => b[1]-a[1])[0];

  // Best setup
  const setupPnl = {};
  closed.forEach(t => {
    const strats = Array.isArray(t.strategies) ? t.strategies : (t.strategy ? [t.strategy] : []);
    strats.forEach(s => { setupPnl[s] = (setupPnl[s]||0) + (t.pnl||0); });
  });
  const bestSetup = Object.entries(setupPnl).sort((a,b) => b[1]-a[1])[0];
  const worstSetup = Object.entries(setupPnl).sort((a,b) => a[1]-b[1])[0];

  // Worst emotion
  const emoPnl = {};
  closed.forEach(t => { if (t.emotion) emoPnl[t.emotion] = (emoPnl[t.emotion]||0) + (t.pnl||0); });
  const worstEmo = Object.entries(emoPnl).sort((a,b) => a[1]-b[1])[0];

  // Plan compliance
  const planFollowed = closed.filter(t => t.planCompliance === true).length;
  const planRate = closed.length > 0 ? (planFollowed / closed.length * 100).toFixed(0) : 0;

  // Daily distribution
  const byDay = {};
  periodTrades.forEach(t => { byDay[t.date] = (byDay[t.date]||0) + 1; });
  const days = Object.entries(byDay).sort();

  // Compute period days for overtrading check
  const periodDays = isAll ? Math.max(1, days.length) : reviewPeriod;
  const avgPerDay = periodTrades.length / periodDays;

  el.innerHTML = `
    <div style="margin-bottom:14px">
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1.5px;font-weight:700;margin-bottom:4px">${reportLabel}</div>
      <div style="font-size:18px;font-weight:800">${periodLabel}</div>
    </div>

    <div class="analytics-grid">
      <div class="analytics-card">
        <div class="a-label">Trade Sayısı</div>
        <div class="a-val">${periodTrades.length}</div>
        <div class="a-sub">${closed.length} kapalı / ${periodTrades.length - closed.length} açık</div>
      </div>
      <div class="analytics-card">
        <div class="a-label">Win Rate</div>
        <div class="a-val ${wr >= 50 ? 'pos' : 'neg'}">${wr}%</div>
        <div class="a-sub">${wins}W / ${losses}L</div>
      </div>
      <div class="analytics-card full">
        <div class="a-label">Net P&L</div>
        <div class="a-val ${pnl >= 0 ? 'pos' : 'neg'}">${pnl>=0?'+':''}$${pnl.toFixed(2)}</div>
        <div class="a-sub">Plan uyumu: ${planRate}%</div>
      </div>
    </div>

    ${topMistake ? `
    <div class="analytics-card" style="margin-top:12px;border-color:var(--red)">
      <div class="a-label" style="color:var(--red)">⚠️ En Sık Yapılan Hata</div>
      <div style="font-size:18px;font-weight:700;margin-top:6px">${topMistake[0]}</div>
      <div class="a-sub">${topMistake[1]} kez işaretledin — gelecek dönem için hedefin ne?</div>
    </div>` : ''}

    ${bestSetup ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label" style="color:var(--green)">🏆 En Kârlı Setup</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${bestSetup[0]}</div>
      <div class="a-sub" style="color:var(--green)">+$${bestSetup[1].toFixed(0)}</div>
    </div>` : ''}

    ${worstSetup && worstSetup[1] < 0 ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label" style="color:var(--red)">🩸 En Zararlı Setup</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${worstSetup[0]}</div>
      <div class="a-sub" style="color:var(--red)">$${worstSetup[1].toFixed(0)}</div>
    </div>` : ''}

    ${worstEmo && worstEmo[1] < 0 ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label">🚨 Riskli Duygu Durumu</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${worstEmo[0]}</div>
      <div class="a-sub" style="color:var(--red)">$${worstEmo[1].toFixed(0)} bu duygu durumunda</div>
    </div>` : ''}

    <div class="analytics-card full" style="margin-top:12px">
      <div class="a-label">Günlük Aktivite</div>
      <div style="margin-top:8px;max-height:240px;overflow-y:auto">
        ${days.map(([d, n]) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px"><span style="font-family:'Space Mono',monospace">${d}</span><span style="color:${n >= 3 ? 'var(--red)' : 'var(--muted)'}">${n} trade${n >= 3 ? ' ⚠️' : ''}</span></div>`).join('')}
      </div>
    </div>

    <div class="analytics-card full" style="margin-top:12px;background:rgba(0,229,255,0.04);border-color:var(--accent)">
      <div class="a-label" style="color:var(--accent)">💭 Dönem Çıkarımları</div>
      <div style="margin-top:10px;font-size:13px;line-height:1.7;color:var(--text)">
        ${pnl >= 0 ? '✓ Dönem pozitif kapandı.' : '✗ Dönem negatif kapandı — hatalarına bak.'}<br>
        ${wr >= 50 ? '✓ Win rate ≥ %50.' : '✗ Win rate düşük — setup kalitesini sorgula.'}<br>
        ${planRate >= 80 ? '✓ Plan uyumu yüksek.' : '✗ Plan uyumu düşük — disiplin sorunu.'}<br>
        ${avgPerDay > 3 ? `✗ Günlük ${avgPerDay.toFixed(1)} trade ortalaması — overtrading.` : `✓ Trade sayısı makul (günlük ort. ${avgPerDay.toFixed(1)}).`}
      </div>
    </div>
  `;
}


// Close any open modal when user presses back instead of leaving the page
(function() {
  let modalOpenInHistory = false;

  // Override modal open functions to push history state
  function pushModalState() {
    if (!modalOpenInHistory) {
      history.pushState({ modal: true }, '');
      modalOpenInHistory = true;
    }
  }

  function popModalState() {
    if (modalOpenInHistory) {
      modalOpenInHistory = false;
      // Don't call history.back() here - already happening
    }
  }

  // Watch for modal class changes
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  const observers = overlays.map(id => {
    const el = document.getElementById(id);
    if (!el) return null;
    return new MutationObserver(() => {
      if (el.classList.contains('open')) {
        pushModalState();
      }
    });
  });
  observers.forEach((obs, i) => {
    if (obs) {
      const el = document.getElementById(overlays[i]);
      obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });

  // Watch crop modal too
  const cropModal = document.getElementById('crop-modal');
  if (cropModal) {
    new MutationObserver(() => {
      if (cropModal.style.display !== 'none' && cropModal.style.display !== '') {
        pushModalState();
      }
    }).observe(cropModal, { attributes: true, attributeFilter: ['style'] });
  }

  window.addEventListener('popstate', () => {
    // Close all open modals
    let closed = false;
    overlays.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.classList.contains('open')) {
        el.classList.remove('open');
        closed = true;
      }
    });
    if (cropModal && cropModal.style.display === 'flex') {
      cropModal.style.display = 'none';
      if (typeof cropperInstance !== 'undefined' && cropperInstance) {
        cropperInstance.destroy();
        cropperInstance = null;
      }
      closed = true;
    }
    if (closed) {
      activeCloseId = null;
      activeAddPositionId = null;
      activePartialCloseId = null;
      window.CLOSE_ID = null;
    }
    modalOpenInHistory = false;
  });
})();

// init(); → src/main.js'e taşındı: window köprüsü (expose-globals.js) kurulduktan sonra çağrılır.

// ── window köprüsü için dışa aktarımlar (bkz. expose-globals.js) ──
// Satır içi işleyicilerin çağırdığı 58 fonksiyon:
export {
  applyDraft, cancelCrop, captureScreenTo, checkOtherStrategy, clearFibButtons, closeAddPositionModal,
  closeChecklist, closePartialCloseModal, closeTrade, cloudSignOut, cloudSyncNow, confirmAddPosition,
  confirmChecklist, confirmCrop, confirmPartialClose, deleteTrade, discardDraft, downloadJsonBackup,
  editTrade, exportToExcel, handleCloseScreenshot, handleInlineCloseScreenshot, handleScreenshot, onMarketChange,
  onSymbolPresetChange, openAddPositionModal, openCloseModal, openCropModal, openCropModalForClose, openPartialCloseModal,
  pasteImageTo, recalc, recalcAddPosition, recalcClose, recalcEntry, recalcPartialClose,
  removeCloseScreenshot, removeInlineCloseScreenshot, removeScreenshot, resetAllData, restoreJsonBackup, saveTrade,
  selectFibLevel, setDir, setFilter, setInlineReview, setPlan, setReview,
  setReviewPeriod, setSetupQuality, setTradeStatus, showDetail, switchPage, syncButtonClick,
  toggleCheck, toggleCompact, toggleInlineMistake, toggleMistake,
};
// Başlatma (src/main.js çağırır):
export { init };
// Durum: satır içi işleyicilerin okuduğu (screenshotData, closeScreenshotData) ve
// testlerin / konsoldan hata ayıklamanın okuduğu (trades, cloud, cropperInstance).
// ES modülü dışa aktarımları canlı bağdır: yeniden atamalar (ör. trades = ...) okuyana yansır.
export { trades, cloud, screenshotData, closeScreenshotData, cropperInstance };
