// Firebase compat (10.12.2) tarayıcı içi taklidi — TEST-LISTESI.md §6.4 seçenek A.
// Kart 5'ten beri: fixtures.mjs bu dosyayı addInitScript ile sayfa betiklerinden önce çalıştırır;
// test derlemesindeki tests/helpers/firebase-sdk.fake.js window.firebase'i uygulamaya verir
// (eskiden gstatic'teki firebase-app-compat.js isteği bu dosyayla karşılanıyordu). Uygulamanın kullandığı yüzey:
//   firebase.initializeApp, firebase.auth() {getRedirectResult, onAuthStateChanged,
//   signInWithPopup, signInWithRedirect, signOut}, firebase.auth.GoogleAuthProvider,
//   firebase.firestore().collection('users').doc(uid).collection('trades')
//     {onSnapshot(opts, next, err), doc(id).set(obj), doc(id).delete()}
// Testin kontrol yüzeyi: window.__fakeCloud (aşağıda).
// Başlangıç durumu window.__FAKE_CLOUD_INIT__ ile verilebilir:
//   { user, docs: {uid: {id: {data,u}}},
//     persist: true          → bulut deposu + oturum localStorage['__fakecloud_state'] içinde tutulur;
//                              sayfa yenilemesinde (gerçek Firebase gibi) oturum ve veri sürer.
//     cacheFirst: true|'hold' → onSnapshot önce yerel önbellekten (fromCache:true) bir anlık görüntü,
//                              sonra sunucudan (fromCache:false) bir anlık görüntü verir (TR-197).
//                              'hold': sunucu anlık görüntüsü __fakeCloud.releaseServer() çağrılana kadar bekler.
//     cacheDocs: {uid: {id: {data,u}}} → önbellek anlık görüntüsünün içeriği (varsayılan: depodaki hali) }
// Çevrimdışı (navigator.onLine === false) iken set()/delete() sunucuya ulaşmaz: kuyrukta bekler,
// 'online' olayıyla sırayla boşalır (gerçek Firestore'da yazma sözü sunucu onayıyla çözülür).
(function () {
  'use strict';
  const init = window.__FAKE_CLOUD_INIT__ || {};
  const PERSIST_KEY = '__fakecloud_state';
  const store = {};          // uid -> Map(id -> {data, u})
  const listeners = [];      // {uid, next, err, active}
  const authListeners = [];
  const log = [];            // yazma günlüğü: {op, uid, id, at}
  const offlineQueue = [];   // çevrimdışıyken bekleyen yazmaların çözücüleri
  const heldServer = [];     // cacheFirst:'hold' ile bekletilen sunucu anlık görüntüleri
  let currentUser = init.user || null;
  let popupUser = { uid: 'uid-A', email: 'a@test.local', displayName: 'Test A' };
  let popupError = null;
  let latency = 0;

  let docsInit = init.docs || {};
  if (init.persist) {
    try {
      const saved = JSON.parse(localStorage.getItem(PERSIST_KEY) || 'null');
      if (saved) { docsInit = saved.docs || {}; currentUser = saved.user || null; }
    } catch (e) { /* bozuk durum → başlangıç değerleri */ }
  }
  Object.entries(docsInit).forEach(([uid, docs]) => {
    store[uid] = new Map(Object.entries(docs).map(([id, d]) => [id, { ...d }]));
  });
  const col = uid => (store[uid] = store[uid] || new Map());
  const dumpAll = () => Object.fromEntries(Object.entries(store).map(([uid, m]) => [uid, Object.fromEntries(m)]));
  function persist() {
    if (!init.persist) return;
    try { localStorage.setItem(PERSIST_KEY, JSON.stringify({ docs: dumpAll(), user: currentUser })); } catch (e) {}
  }
  const wait = async () => {
    await new Promise(r => setTimeout(r, latency));
    if (!navigator.onLine) await new Promise(r => offlineQueue.push(r));
  };
  window.addEventListener('online', () => { offlineQueue.splice(0).forEach(r => r()); });
  const later = fn => setTimeout(fn, 0);
  // Kendi yazmamızın yankısı (hasPendingWrites) — bekleyen yankı sayısı testte 'durulma' için okunur
  let pendingEchoes = 0;
  const echo = fn => { pendingEchoes++; later(() => { pendingEchoes--; fn(); }); };

  function makeDoc(uid, id, data, pending) {
    return {
      id,
      data: () => (data ? { ...data } : undefined),
      metadata: { hasPendingWrites: !!pending, fromCache: false },
    };
  }
  function makeSnap(uid, changes, fromCache, entries) {
    const docs = (entries || [...col(uid).entries()]).map(([id, d]) => makeDoc(uid, id, d, false));
    return {
      docs,
      size: docs.length,
      empty: docs.length === 0,
      metadata: { fromCache: !!fromCache, hasPendingWrites: changes.some(c => c.doc.metadata.hasPendingWrites) },
      docChanges: () => changes,
    };
  }
  function emit(uid, changes) {
    listeners.filter(l => l.active && l.uid === uid).forEach(l => {
      try { l.next(makeSnap(uid, changes, false)); } catch (e) { console.error('[fakeCloud] listener', e); }
    });
  }
  function emitAuth() {
    authListeners.forEach(cb => { try { cb(currentUser); } catch (e) { console.error('[fakeCloud] auth listener', e); } });
  }

  function tradesRef(uid) {
    return {
      onSnapshot(opts, next, err) {
        if (typeof opts === 'function') { err = next; next = opts; }
        // cacheFirst iken sunucu anlık görüntüsü gelene kadar canlı değişiklikler dinleyiciye gitmez
        const l = { uid, next, err, active: !init.cacheFirst };
        listeners.push(l);
        const deliver = snap => { try { next(snap); } catch (e) { console.error('[fakeCloud] listener', e); } };
        if (!init.cacheFirst) {
          later(() => {
            if (!l.active) return;
            const changes = [...col(uid).entries()].map(([id, d]) => ({ type: 'added', doc: makeDoc(uid, id, d, false) }));
            deliver(makeSnap(uid, changes, false));
          });
        } else {
          const cacheSrc = (init.cacheDocs && init.cacheDocs[uid]) || Object.fromEntries(col(uid));
          const cache = Object.entries(cacheSrc).map(([id, d]) => [id, { ...d }]);
          let closed = false;
          later(() => {
            if (closed) return;
            deliver(makeSnap(uid, cache.map(([id, d]) => ({ type: 'added', doc: makeDoc(uid, id, d, false) })), true, cache));
            const server = () => {
              if (closed) return;
              // Sunucu hali önbellekle karşılaştırılır: yeni/değişen → added/modified, önbellekte olup sunucuda olmayan → removed
              const cacheMap = new Map(cache);
              const changes = [];
              col(uid).forEach((d, id) => {
                const c = cacheMap.get(id);
                if (!c) changes.push({ type: 'added', doc: makeDoc(uid, id, d, false) });
                else if (c.data !== d.data || c.u !== d.u) changes.push({ type: 'modified', doc: makeDoc(uid, id, d, false) });
              });
              cacheMap.forEach((d, id) => { if (!col(uid).has(id)) changes.push({ type: 'removed', doc: makeDoc(uid, id, d, false) }); });
              l.active = true;
              deliver(makeSnap(uid, changes, false));
            };
            if (init.cacheFirst === 'hold') heldServer.push(server); else later(server);
          });
          return () => { closed = true; l.active = false; };
        }
        return () => { l.active = false; };
      },
      doc(id) {
        id = String(id);
        return {
          async set(obj) {
            await wait();
            const existed = col(uid).has(id);
            col(uid).set(id, { ...obj });
            log.push({ op: 'set', uid, id, at: Date.now() });
            persist();
            echo(() => emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, obj, true) }]));
          },
          async delete() {
            await wait();
            const old = col(uid).get(id);
            col(uid).delete(id);
            log.push({ op: 'delete', uid, id, at: Date.now() });
            persist();
            if (old) echo(() => emit(uid, [{ type: 'removed', doc: makeDoc(uid, id, old, true) }]));
          },
        };
      },
    };
  }

  function GoogleAuthProvider() { this.params = {}; }
  GoogleAuthProvider.prototype.setCustomParameters = function (p) { this.params = p; };

  const authObj = {
    get currentUser() { return currentUser; },
    getRedirectResult: () => Promise.resolve({ user: null }),
    onAuthStateChanged(cb) {
      authListeners.push(cb);
      later(() => cb(currentUser));
      return () => { const i = authListeners.indexOf(cb); if (i >= 0) authListeners.splice(i, 1); };
    },
    async signInWithPopup() {
      await wait();
      if (popupError) { const e = new Error(popupError); e.code = popupError; popupError = null; throw e; }
      currentUser = { ...popupUser };
      persist();
      later(emitAuth);
      return { user: currentUser };
    },
    async signInWithRedirect() { window.__fakeCloud.redirectCalled = true; },
    async signOut() { currentUser = null; persist(); later(emitAuth); },
  };

  const dbObj = {
    collection(name) {
      if (name !== 'users') throw new Error('[fakeCloud] beklenmeyen koleksiyon: ' + name);
      return { doc: uid => ({ collection: sub => { if (sub !== 'trades') throw new Error('[fakeCloud] ' + sub); return tradesRef(uid); } }) };
    },
  };

  const auth = () => authObj;
  auth.GoogleAuthProvider = GoogleAuthProvider;
  window.firebase = {
    SDK_VERSION: 'fake-10.12.2',
    initializeApp: cfg => ({ name: '[DEFAULT]', options: cfg }),
    auth,
    firestore: () => dbObj,
  };

  window.__fakeCloud = {
    redirectCalled: false,
    setPopupUser(u) { popupUser = { ...u }; },
    failSignIn(code) { popupError = code; },
    signInAs(u) { currentUser = { ...u }; persist(); emitAuth(); },
    signOutNow() { currentUser = null; persist(); emitAuth(); },
    remoteSet(uid, id, data, u) {
      id = String(id);
      const existed = col(uid).has(id);
      const d = { data: typeof data === 'string' ? data : JSON.stringify(data), u: u || Date.now() };
      col(uid).set(id, d);
      persist();
      emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, d, false) }]);
    },
    remoteDelete(uid, id) {
      id = String(id);
      const old = col(uid).get(id);
      col(uid).delete(id);
      persist();
      if (old) emit(uid, [{ type: 'removed', doc: makeDoc(uid, id, old, false) }]);
    },
    /** cacheFirst:'hold' ile bekletilen sunucu anlık görüntülerini gönderir. Kaç tane gönderildiğini döndürür. */
    releaseServer() { const h = heldServer.splice(0); h.forEach(f => later(f)); return h.length; },
    get heldServerCount() { return heldServer.length; },
    get pendingOffline() { return offlineQueue.length; },
    get pendingEchoes() { return pendingEchoes; },
    emitError(uid, code) {
      listeners.filter(l => l.active && l.uid === uid).forEach(l => { const e = new Error(code); e.code = code; l.err && l.err(e); });
    },
    setLatency(ms) { latency = ms; },
    dump(uid) { return Object.fromEntries([...col(uid).entries()].map(([id, d]) => [id, { ...d }])); },
    log() { return log.slice(); },
    get user() { return currentUser; },
  };
})();
