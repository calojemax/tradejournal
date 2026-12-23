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
//     noPersistence: true    → enablePersistence 'unimplemented' ile reddedilir (A2-18 öncesi davranış; ölçüm tabanı)
//     resumeWindowMs: 1800000 → kalıcı önbellek taklidinde devam belirtecinin geçerlilik süresi (varsayılan 30 dk) }
// Kalıcı önbellek taklidi (A2-18, Kart 7a): firestore().enablePersistence() çağrılırsa önbellek
// localStorage['__fakefs_idb'] içinde tutulur (gerçekte origin başına tek IndexedDB; uid'den bağımsız).
//   Tek sekme kipi: kilit localStorage['__fakefs_lease'] (1 sn nabız, 5 sn'de bayatlar, pagehide'da bırakılır);
//   başka canlı sekme kilitliyse enablePersistence 'failed-precondition' ile reddedilir, örnek bellek kipinde kalır.
//   onSnapshot: önbellekte belge ya da önceki sorgu sonucu varsa önce fromCache:true anlık görüntü; sonra sunucu
//   farkı (added/modified/removed). Yalnız-meta anlık görüntüler (sunucu teyidi değişikliksiz, yazma onayı)
//   gerçek SDK gibi yalnızca includeMetadataChanges:true ile teslim edilir.
//   Okuma ölçümü (__fakeCloud.reads.server): bellek kipinde her abonelik tüm belgeleri okur; kalıcı kipte
//   devam belirteci resumeWindowMs içindeyse yalnızca eklenen/değişen belgeler, değilse yine tümü sayılır
//   (Firestore faturalandırması: 30 dk'dan uzun kopuk dinleyici yeni sorgu gibi ücretlenir [Doğrulanamadı]).
//   terminate()/clearPersistence() desteklenir; clearPersistence başlamış ve sonlandırılmamış örnekte reddedilir.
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
  const reads = { server: 0, cache: 0, serverBytes: 0 }; // bu sayfa yüklemesinde sunucudan / önbellekten okunan belge (+ bayt)
  const readDoc = d => { reads.server++; reads.serverBytes += (d && typeof d.data === 'string') ? d.data.length : 0; };
  const RESUME_WINDOW = init.resumeWindowMs || 30 * 60 * 1000;
  const IDB_KEY = '__fakefs_idb', LEASE_KEY = '__fakefs_lease';
  const tabId = Math.random().toString(36).slice(2);
  const persistence = { calls: [], enabled: false, error: null, cleared: 0, terminated: 0 };
  let idb = null; // kalıcı önbellek açıkken: { docs: {uid: {id: {data,u}}}, targets: {uid: resumeAt} }
  let leaseTimer = null;
  const readIdb = () => { try { return JSON.parse(localStorage.getItem(IDB_KEY) || 'null') || { docs: {}, targets: {} }; } catch (e) { return { docs: {}, targets: {} }; } };
  const saveIdb = () => { if (idb) try { localStorage.setItem(IDB_KEY, JSON.stringify(idb)); } catch (e) {} };
  const readLease = () => { try { return JSON.parse(localStorage.getItem(LEASE_KEY) || 'null'); } catch (e) { return null; } };
  function releaseLease() {
    clearInterval(leaseTimer); leaseTimer = null;
    const l = readLease();
    if (l && l.owner === tabId) localStorage.removeItem(LEASE_KEY);
  }
  window.addEventListener('pagehide', releaseLease);
  // Kalıcı önbelleğe sunucu halini yansıt (dinleyici sunucuyla eşitken)
  function cachePut(uid, id, d) {
    if (!idb) return;
    const m = (idb.docs[uid] = idb.docs[uid] || {});
    if (d) m[id] = { ...d }; else delete m[id];
    saveIdb();
  }
  function cacheTouch(uid) { if (idb) { idb.targets[uid] = Date.now(); saveIdb(); } }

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
    const ls = listeners.filter(l => l.active && l.uid === uid);
    if (ls.length) {
      // Uzak değişiklikler sunucudan okunur (kendi yazmamızın yankısı okunmaz); önbellek ve belirteç güncellenir
      changes.forEach(c => { if (!c.doc.metadata.hasPendingWrites && c.type !== 'removed') readDoc(c.doc.data()); });
      changes.forEach(c => cachePut(uid, c.doc.id, c.type === 'removed' ? null : c.doc.data()));
      if (ls.some(l => l.persistent)) cacheTouch(uid);
    }
    ls.forEach(l => {
      try { l.next(makeSnap(uid, changes, false)); } catch (e) { console.error('[fakeCloud] listener', e); }
      // Yazma onayı: hasPendingWrites true → false, yalnız-meta anlık görüntü (yalnızca includeMetadataChanges:true)
      if (l.includeMeta && changes.some(c => c.doc.metadata.hasPendingWrites)) {
        later(() => { if (l.active) try { l.next(makeSnap(uid, [], false)); } catch (e) { console.error('[fakeCloud] listener', e); } });
      }
    });
  }
  function emitAuth() {
    authListeners.forEach(cb => { try { cb(currentUser); } catch (e) { console.error('[fakeCloud] auth listener', e); } });
  }

  function tradesRef(uid) {
    return {
      onSnapshot(opts, next, err) {
        if (typeof opts === 'function') { err = next; next = opts; opts = {}; }
        checkAlive();
        started = true;
        const includeMeta = !!(opts && opts.includeMetadataChanges);
        // cacheFirst iken sunucu anlık görüntüsü gelene kadar canlı değişiklikler dinleyiciye gitmez
        const l = { uid, next, err, active: !init.cacheFirst && !idb, includeMeta, persistent: !!idb };
        listeners.push(l);
        dbListeners.push(l);
        const deliver = snap => { try { next(snap); } catch (e) { console.error('[fakeCloud] listener', e); } };
        if (!init.cacheFirst && idb) {
          // Kalıcı önbellek: önce önbellek, sonra sunucu farkı
          const cacheMap = new Map(Object.entries(idb.docs[uid] || {}).map(([id, d]) => [id, { ...d }]));
          const resumeAt = idb.targets[uid];
          let closed = false, raised = false;
          later(() => {
            if (closed) return;
            if (cacheMap.size || resumeAt !== undefined) {
              reads.cache += cacheMap.size;
              raised = true;
              deliver(makeSnap(uid, [...cacheMap].map(([id, d]) => ({ type: 'added', doc: makeDoc(uid, id, d, false) })), true, [...cacheMap]));
            }
            later(() => {
              if (closed) return;
              const changes = [];
              col(uid).forEach((d, id) => {
                const c = cacheMap.get(id);
                if (!c) changes.push({ type: 'added', doc: makeDoc(uid, id, d, false) });
                else if (c.data !== d.data || c.u !== d.u) changes.push({ type: 'modified', doc: makeDoc(uid, id, d, false) });
              });
              cacheMap.forEach((d, id) => { if (!col(uid).has(id)) changes.push({ type: 'removed', doc: makeDoc(uid, id, d, false) }); });
              const fresh = resumeAt !== undefined && Date.now() - resumeAt >= 0 && Date.now() - resumeAt < RESUME_WINDOW;
              if (fresh) changes.forEach(c => { if (c.type !== 'removed') readDoc(c.doc.data()); }); else col(uid).forEach(readDoc);
              idb.docs[uid] = Object.fromEntries([...col(uid)].map(([id, d]) => [id, { ...d }]));
              idb.targets[uid] = Date.now();
              saveIdb();
              l.active = true;
              // Gerçek SDK: değişikliksiz sunucu teyidi, önbellek anlık görüntüsü verildiyse yalnızca meta değişikliğidir
              if (raised && !changes.length && !includeMeta) return;
              deliver(makeSnap(uid, changes, false));
            });
          });
          return () => { closed = true; l.active = false; };
        }
        if (!init.cacheFirst) {
          later(() => {
            if (!l.active) return;
            col(uid).forEach(readDoc);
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
            checkAlive(); started = true;
            await wait();
            const existed = col(uid).has(id);
            col(uid).set(id, { ...obj });
            if (!terminated) cachePut(uid, id, obj);
            log.push({ op: 'set', uid, id, at: Date.now() });
            persist();
            echo(() => emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, obj, true) }]));
          },
          async delete() {
            checkAlive(); started = true;
            await wait();
            const old = col(uid).get(id);
            col(uid).delete(id);
            if (!terminated) cachePut(uid, id, null);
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

  // Bir Firestore örneği: terminate() sonrası firebase.firestore() yeni örnek verir (compat davranışı)
  let started = false, terminated = false, dbListeners = [];
  const fsError = (code, msg) => { const e = new Error(msg || code); e.code = code; e.name = 'FirebaseError'; return e; };
  function checkAlive() { if (terminated) throw fsError('failed-precondition', 'The client has already been terminated.'); }
  function makeDb() {
    started = false; terminated = false; dbListeners = []; idb = null;
    return {
      collection(name) {
        checkAlive();
        if (name !== 'users') throw new Error('[fakeCloud] beklenmeyen koleksiyon: ' + name);
        return { doc: uid => ({ collection: sub => { if (sub !== 'trades') throw new Error('[fakeCloud] ' + sub); return tradesRef(uid); } }) };
      },
      settings() { checkAlive(); },
      enablePersistence(settings) {
        persistence.calls.push(settings === undefined ? null : { ...settings });
        if (init.noPersistence) { started = true; persistence.error = 'unimplemented'; return Promise.reject(fsError('unimplemented', 'fake: persistence disabled (noPersistence)')); }
        if (started || terminated) return Promise.reject(fsError('failed-precondition', 'Firestore has already been started and persistence can no longer be enabled.'));
        started = true;
        const lease = readLease();
        if (lease && lease.owner !== tabId && Date.now() - lease.at < 5000 && Date.now() - lease.at > -60000) {
          persistence.enabled = false;
          persistence.error = 'failed-precondition';
          return Promise.reject(fsError('failed-precondition', 'Failed to obtain exclusive access to the persistence layer.'));
        }
        const take = () => { try { localStorage.setItem(LEASE_KEY, JSON.stringify({ owner: tabId, at: Date.now() })); } catch (e) {} };
        take(); clearInterval(leaseTimer); leaseTimer = setInterval(take, 1000);
        idb = readIdb();
        persistence.enabled = true; persistence.error = null;
        return Promise.resolve();
      },
      async terminate() {
        terminated = true; persistence.terminated++;
        dbListeners.forEach(l => { l.active = false; });
        if (idb) { saveIdb(); releaseLease(); }
        idb = null; persistence.enabled = false;
        currentDb = null;
      },
      async clearPersistence() {
        if (started && !terminated) throw fsError('failed-precondition', 'Persistence can only be cleared before a Firestore instance is initialized or after it is terminated.');
        const lease = readLease();
        if (lease && lease.owner !== tabId && Date.now() - lease.at < 5000) throw fsError('failed-precondition', 'another tab holds the persistence layer');
        localStorage.removeItem(IDB_KEY);
        persistence.cleared++;
      },
    };
  }
  let currentDb = null;
  const firestore = () => (currentDb = currentDb || makeDb());

  const auth = () => authObj;
  auth.GoogleAuthProvider = GoogleAuthProvider;
  window.firebase = {
    SDK_VERSION: 'fake-10.12.2',
    initializeApp: cfg => ({ name: '[DEFAULT]', options: cfg }),
    auth,
    firestore,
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
    /** Bu sayfa yüklemesinde okunan belge sayıları: server (sunucudan, faturalanan), cache (yerel önbellekten). */
    get reads() { return { ...reads }; },
    resetReads() { reads.server = 0; reads.cache = 0; reads.serverBytes = 0; },
    /** enablePersistence çağrıları ve kalıcı önbellek durumu */
    get persistence() { return JSON.parse(JSON.stringify(persistence)); },
    /** Kalıcı önbellek deposunun (taklit IndexedDB) ham içeriği; yoksa null */
    idbRaw() { try { return JSON.parse(localStorage.getItem(IDB_KEY) || 'null'); } catch (e) { return null; } },
    /** Devam belirteçlerini ms kadar eskitir (30 dk kuralını denemek için) */
    ageCache(ms) { const v = this.idbRaw(); if (!v) return; Object.keys(v.targets).forEach(k => { v.targets[k] -= ms; }); localStorage.setItem(IDB_KEY, JSON.stringify(v)); if (idb) Object.keys(idb.targets).forEach(k => { idb.targets[k] -= ms; }); },
    get user() { return currentUser; },
  };
})();
