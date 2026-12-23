// Firebase MODÜLER SDK (13.5.1) tarayıcı içi taklidi — TEST-LISTESI.md §6.4 seçenek A.
// Kart 5'ten beri: fixtures.mjs bu dosyayı addInitScript ile sayfa betiklerinden önce çalıştırır;
// test derlemesindeki tests/helpers/firebase-sdk.fake.js window.__fakeFirebaseSdk'yi src/sync/firebase-sdk.js
// ile AYNI adlı dışa aktarımlar olarak uygulamaya verir. Kart 3.2a: compat yüzeyi (window.firebase) yerine
// modüler yüzey. Uygulamanın kullandığı yüzey:
//   app:       initializeApp, onLog, SDK_VERSION
//   auth:      initializeAuth(app, {persistence, popupRedirectResolver}), *Persistence, browserPopupRedirectResolver,
//              GoogleAuthProvider (+ .credential), signInWithPopup, signInWithRedirect, getRedirectResult
//              (çözücü yoksa auth/argument-error, gerçek SDK gibi), signInWithCredential, onAuthStateChanged, signOut
//   firestore: initializeFirestore(app, {localCache}), persistentLocalCache, persistentSingleTabManager,
//              collection(db,'users',uid,'trades'), doc(col,id) | doc(db,'users',uid,'trades',id),
//              onSnapshot(col, opts, next, err), setDoc, deleteDoc, getDocFromCache, terminate,
//              clearIndexedDbPersistence
// Kart 3.4 (hesap silme): auth deleteUser, reauthenticateWithPopup/Credential (kullanıcıda metadata.lastSignInTime);
//              firestore writeBatch (en çok 500 işlem, gerçek sınır), getDocsFromServer, getDocFromServer,
//              doc(db,'users',uid) (kullanıcı kök belgesi; init.userDocs ile tohumlanır).
// Kart 3.4 / A3-15: SDK kapısının tembel yüklemesi için __loads (kaç kez yüklendi) ve __hasPersistedSession.
// Testin kontrol yüzeyi: window.__fakeCloud (aşağıda).
// Başlangıç durumu window.__FAKE_CLOUD_INIT__ ile verilebilir:
//   { user, docs: {uid: {id: {data,u}}},
//     persist: true          → bulut deposu + oturum localStorage['__fakecloud_state'] içinde tutulur;
//                              sayfa yenilemesinde (gerçek Firebase gibi) oturum ve veri sürer.
//     cacheFirst: true|'hold' → onSnapshot önce yerel önbellekten (fromCache:true) bir anlık görüntü,
//                              sonra sunucudan (fromCache:false) bir anlık görüntü verir (TR-197).
//                              'hold': sunucu anlık görüntüsü __fakeCloud.releaseServer() çağrılana kadar bekler.
//     cacheDocs: {uid: {id: {data,u}}} → önbellek anlık görüntüsünün içeriği (varsayılan: depodaki hali) }
//     noPersistence: true    → kalıcı önbellek 'unimplemented' ile açılamaz, bellek kipine düşer (A2-18 öncesi davranış; ölçüm tabanı)
//     resumeWindowMs: 1800000 → kalıcı önbellek taklidinde devam belirtecinin geçerlilik süresi (varsayılan 30 dk) }
// Kalıcı önbellek taklidi (A2-18, Kart 7a; Kart 3.2a'da modüler): initializeFirestore localCache:
// persistentLocalCache(...) ile çağrılırsa önbellek, gerçek SDK gibi İLK İŞLEMDE (onSnapshot/setDoc/deleteDoc/
// getDocFromCache) açılır ve localStorage['__fakefs_idb'] içinde tutulur (gerçekte origin başına tek IndexedDB).
//   Tek sekme kipi: kilit localStorage['__fakefs_lease'] (1 sn nabız, 5 sn'de bayatlar, pagehide'da bırakılır);
//   başka canlı sekme kilitliyse açılış 'failed-precondition' ile başarısız olur: gerçek SDK gibi onLog
//   dinleyicisine ve console.warn'a "Error using user provided cache. Falling back to memory cache: …" yazılır,
//   örnek bellek kipinde sürer. Çok sekme yöneticisi (persistentMultipleTabManager) taklitte YOK.
//   onSnapshot: önbellekte belge ya da önceki sorgu sonucu varsa önce fromCache:true anlık görüntü; sonra sunucu
//   farkı (added/modified/removed). Yalnız-meta anlık görüntüler (sunucu teyidi değişikliksiz, yazma onayı)
//   gerçek SDK gibi yalnızca includeMetadataChanges:true ile teslim edilir.
//   Okuma ölçümü (__fakeCloud.reads.server): bellek kipinde her abonelik tüm belgeleri okur; kalıcı kipte
//   devam belirteci resumeWindowMs içindeyse yalnızca eklenen/değişen belgeler, değilse yine tümü sayılır
//   (Firestore faturalandırması: 30 dk'dan uzun kopuk dinleyici yeni sorgu gibi ücretlenir [Doğrulanamadı]).
//   terminate()/clearIndexedDbPersistence() desteklenir; ikincisi başlamış ve sonlandırılmamış örnekte (gerçek SDK
//   gibi eşzamanlı) hata fırlatır. terminate sonrası initializeFirestore yeni örnek verir.
// Çevrimdışı (navigator.onLine === false) iken setDoc()/deleteDoc() sunucuya ulaşmaz: kuyrukta bekler,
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
  const userDocs = {};       // uid -> {..} (users/{uid} kök belgesi; uygulama yazmaz)
  Object.entries(init.userDocs || {}).forEach(([uid, d]) => { userDocs[uid] = { ...d }; });
  const del = { requireRecentLogin: false, deleted: [], reauths: 0, reauthError: null, batches: [], hangCommits: false,
    heldCommits: [], failNextCommit: null, failNextList: null, userDocDenied: !!init.userDocDenied, failDeleteUser: null };
  const withMeta = u => ({ ...u, metadata: { creationTime: new Date(Date.now() - 86400000).toUTCString(), lastSignInTime: new Date().toUTCString() } });
  let popupUser = { uid: 'uid-A', email: 'a@test.local', displayName: 'Test A' };
  let popupError = null;
  let popupErrorNow = null;  // beklemeden (çevrimdışı kuyruğa girmeden) fırlatılacak giriş hatası
  let logHandler = null;     // onLog
  const authInit = [];       // initializeAuth seçenekleri (adlarıyla)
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
  let inflight = 0;           // sunucu onayı bekleyen yazmalar (waitForPendingWrites)
  const wait = async () => {
    inflight++;
    try {
      await new Promise(r => setTimeout(r, latency));
      if (!navigator.onLine) await new Promise(r => offlineQueue.push(r));
    } finally { inflight--; }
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
        ensureStarted();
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
            checkAlive(); ensureStarted();
            await wait();
            const existed = col(uid).has(id);
            col(uid).set(id, { ...obj });
            if (!terminated) cachePut(uid, id, obj);
            log.push({ op: 'set', uid, id, at: Date.now() });
            persist();
            echo(() => emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, obj, true) }]));
          },
          async delete() {
            checkAlive(); ensureStarted();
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

  class GoogleAuthProvider {
    constructor() { this.providerId = 'google.com'; this.params = {}; }
    setCustomParameters(p) { this.params = p; return this; }
    static credential(idToken, accessToken) { return { providerId: 'google.com', signInMethod: 'google.com', idToken, accessToken }; }
  }
  const authError = code => { const e = new Error(code); e.code = code; e.name = 'FirebaseError'; return e; };

  let authObj = null; // initializeAuth ile oluşur
  const authFns = {
    getRedirectResult(auth) {
      // Gerçek SDK: popupRedirectResolver verilmemiş Auth'ta auth/argument-error
      if (!auth.resolver) return Promise.reject(authError('auth/argument-error'));
      return Promise.resolve(null);
    },
    onAuthStateChanged(auth, cb) {
      authListeners.push(cb);
      later(() => cb(currentUser));
      return () => { const i = authListeners.indexOf(cb); if (i >= 0) authListeners.splice(i, 1); };
    },
    async signInWithPopup(auth, provider) {
      if (!(provider instanceof GoogleAuthProvider)) throw authError('auth/argument-error');
      if (!auth.resolver) throw authError('auth/argument-error');
      window.__fakeCloud.lastProviderParams = { ...provider.params };
      if (popupErrorNow) { const c = popupErrorNow; popupErrorNow = null; throw authError(c); }
      await wait();
      if (popupError) { const c = popupError; popupError = null; throw authError(c); }
      currentUser = withMeta(popupUser);
      persist();
      later(emitAuth);
      return { user: currentUser };
    },
    async signInWithRedirect(auth) {
      if (!auth.resolver) throw authError('auth/argument-error');
      window.__fakeCloud.redirectCalled = true;
    },
    async signInWithCredential(auth, cred) {
      if (!cred || cred.providerId !== 'google.com' || !cred.idToken) throw authError('auth/invalid-credential');
      await wait();
      currentUser = withMeta(popupUser);
      persist();
      later(emitAuth);
      return { user: currentUser };
    },
    async signOut() { currentUser = null; persist(); later(emitAuth); },
    // ── Kart 3.4 ──
    async deleteUser(user) {
      if (!user || !currentUser || user.uid !== currentUser.uid) throw authError('auth/user-token-expired');
      await wait();
      if (del.failDeleteUser) { const c = del.failDeleteUser; del.failDeleteUser = null; throw authError(c); }
      const t = Date.parse(currentUser.metadata && currentUser.metadata.lastSignInTime);
      if (del.requireRecentLogin || !(t && Date.now() - t < 5 * 60 * 1000)) throw authError('auth/requires-recent-login');
      del.deleted.push(currentUser.uid);
      currentUser = null; persist(); later(emitAuth);
    },
    async reauthenticateWithPopup(user, provider) {
      if (!(provider instanceof GoogleAuthProvider)) throw authError('auth/argument-error');
      if (!authObj || !authObj.resolver) throw authError('auth/argument-error');
      window.__fakeCloud.lastProviderParams = { ...provider.params };
      await wait();
      if (del.reauthError) { const c = del.reauthError; del.reauthError = null; throw authError(c); }
      if (!currentUser || !user || user.uid !== currentUser.uid) throw authError('auth/user-mismatch');
      if (popupUser.uid !== currentUser.uid) throw authError('auth/user-mismatch');
      del.reauths++;
      del.requireRecentLogin = false;
      currentUser = { ...currentUser, metadata: { ...(currentUser.metadata || {}), lastSignInTime: new Date().toUTCString() } };
      persist();
      return { user: currentUser };
    },
    async reauthenticateWithCredential(user, cred) {
      if (!cred || !cred.idToken) throw authError('auth/invalid-credential');
      return authFns.reauthenticateWithPopup(user, Object.assign(new GoogleAuthProvider(), {}));
    },
  };
  function initializeAuth(app, deps) {
    if (authObj) throw authError('auth/already-initialized');
    deps = deps || {};
    authInit.push({
      persistence: (deps.persistence || []).map(p => p && p.name),
      popupRedirectResolver: deps.popupRedirectResolver ? deps.popupRedirectResolver.name : null,
    });
    authObj = { app, name: app.name, resolver: deps.popupRedirectResolver || null, get currentUser() { return currentUser; } };
    return authObj;
  }

  // Bir Firestore örneği. Modüler SDK gibi: initializeFirestore uygulama başına bir kez (terminate sonrası yeniden);
  // kalıcı önbellek ilk işlemde (ensureStarted) açılır, açılamazsa uyarı + bellek kipi.
  let started = false, terminated = false, dbListeners = [], localCache = null;
  const SDK_VERSION = 'fake-13.5.1';
  const fsError = (code, msg) => { const e = new Error(msg || code); e.code = code; e.name = 'FirebaseError'; return e; };
  function checkAlive() { if (terminated) throw fsError('failed-precondition', 'The client has already been terminated.'); }
  function logWarn(msg) {
    const message = `Firestore (${SDK_VERSION}): ${msg}`;
    if (logHandler && logHandler.fn) try { logHandler.fn({ level: 'warn', message, args: [message], type: '@firebase/firestore' }); } catch (e) { console.error('[fakeCloud] onLog', e); }
    console.warn('@firebase/firestore: ' + message);
  }
  function fallBack(code, msg) {
    persistence.enabled = false;
    persistence.error = code;
    logWarn(`Error using user provided cache. Falling back to memory cache: FirebaseError: [code=${code}]: ${msg}`);
  }
  function ensureStarted() {
    if (started) return;
    started = true;
    if (!localCache || localCache.kind !== 'persistent') return;
    if (init.noPersistence) return fallBack('unimplemented', 'fake: persistence disabled (noPersistence)');
    const lease = readLease();
    if (lease && lease.owner !== tabId && Date.now() - lease.at < 5000 && Date.now() - lease.at > -60000) {
      return fallBack('failed-precondition', 'Failed to obtain exclusive access to the persistence layer.');
    }
    const take = () => { try { localStorage.setItem(LEASE_KEY, JSON.stringify({ owner: tabId, at: Date.now() })); } catch (e) {} };
    take(); clearInterval(leaseTimer); leaseTimer = setInterval(take, 1000);
    idb = readIdb();
    persistence.enabled = true; persistence.error = null;
  }
  let currentDb = null;
  function initializeFirestore(app, settings) {
    if (currentDb) throw fsError('failed-precondition', 'initializeFirestore() has already been called with different options.');
    started = false; terminated = false; dbListeners = []; idb = null;
    localCache = (settings && settings.localCache) || null;
    persistence.calls.push(localCache ? { cache: localCache.kind, tabManager: localCache.tabManager ? localCache.tabManager.kind : null } : null);
    currentDb = { type: 'firestore', app, _terminated: false };
    return currentDb;
  }
  const isDb = db => db && db.type === 'firestore';
  function checkDb(db) {
    if (!isDb(db)) throw new Error('[fakeCloud] Firestore örneği bekleniyordu');
    if (db !== currentDb || db._terminated) throw fsError('failed-precondition', 'The client has already been terminated.');
  }
  // Yollar: yalnızca users/{uid}/trades ve users/{uid}/trades/{id}
  function parsePath(segs) {
    const parts = segs.flatMap(x => String(x).split('/')).filter(Boolean);
    if (parts.length === 2 && parts[0] === 'users' && parts[1]) return parts; // Kart 3.4: users/{uid} kök belgesi
    if (parts[0] !== 'users' || parts[2] !== 'trades' || !parts[1] || parts.length > 4) throw new Error('[fakeCloud] beklenmeyen yol: ' + parts.join('/'));
    return parts;
  }
  const fsFns = {
    collection(db, ...segs) {
      checkDb(db);
      const p = parsePath(segs);
      if (p.length !== 3) throw new Error('[fakeCloud] koleksiyon yolu bekleniyordu: ' + p.join('/'));
      return { type: 'collection', firestore: db, uid: p[1], path: p.join('/') };
    },
    doc(parent, ...segs) {
      if (parent && parent.type === 'collection') {
        if (segs.length !== 1) throw new Error('[fakeCloud] doc(col, id) bekleniyordu');
        return { type: 'document', firestore: parent.firestore, uid: parent.uid, id: String(segs[0]), parent };
      }
      checkDb(parent);
      const p = parsePath(segs);
      if (p.length === 2) return { type: 'document', firestore: parent, uid: p[1], id: null, userRoot: true };
      if (p.length !== 4) throw new Error('[fakeCloud] belge yolu bekleniyordu: ' + p.join('/'));
      return { type: 'document', firestore: parent, uid: p[1], id: p[3] };
    },
    onSnapshot(ref, opts, next, err) {
      if (!ref || ref.type !== 'collection') throw new Error('[fakeCloud] onSnapshot yalnızca koleksiyon için taklit edildi');
      checkDb(ref.firestore);
      return tradesRef(ref.uid).onSnapshot(opts, next, err);
    },
    setDoc(ref, obj) {
      if (!ref || ref.type !== 'document') throw new Error('[fakeCloud] setDoc: belge bekleniyordu');
      checkDb(ref.firestore);
      return tradesRef(ref.uid).doc(ref.id).set(obj);
    },
    deleteDoc(ref) {
      if (!ref || ref.type !== 'document') throw new Error('[fakeCloud] deleteDoc: belge bekleniyordu');
      checkDb(ref.firestore);
      return tradesRef(ref.uid).doc(ref.id).delete();
    },
    // ── Kart 3.4 ──
    async getDocsFromServer(ref) {
      if (!ref || ref.type !== 'collection') throw new Error('[fakeCloud] getDocsFromServer: koleksiyon bekleniyordu');
      checkDb(ref.firestore); checkAlive(); ensureStarted();
      await new Promise(r => setTimeout(r, latency));
      if (!navigator.onLine) throw fsError('unavailable', 'Failed to get documents from server. (client is offline)');
      if (del.failNextList) { const c = del.failNextList; del.failNextList = null; throw fsError(c); }
      const entries = [...col(ref.uid).entries()];
      entries.forEach(([, d]) => readDoc(d));
      return { docs: entries.map(([id, d]) => ({ id, data: () => ({ ...d }), exists: () => true })), size: entries.length, empty: !entries.length };
    },
    async getDocFromServer(ref) {
      if (!ref || ref.type !== 'document') throw new Error('[fakeCloud] getDocFromServer: belge bekleniyordu');
      checkDb(ref.firestore); checkAlive(); ensureStarted();
      await new Promise(r => setTimeout(r, latency));
      if (!navigator.onLine) throw fsError('unavailable', 'Failed to get document from server. (client is offline)');
      if (ref.userRoot && del.userDocDenied) throw fsError('permission-denied', 'Missing or insufficient permissions.');
      const d = ref.userRoot ? userDocs[ref.uid] : col(ref.uid).get(ref.id);
      return { id: ref.userRoot ? ref.uid : ref.id, exists: () => !!d, data: () => (d ? { ...d } : undefined) };
    },
    async waitForPendingWrites(db) {
      checkDb(db);
      while (inflight > 0) await new Promise(r => setTimeout(r, 20));
    },
    writeBatch(db) {
      checkDb(db);
      const ops = [];
      let committed = false;
      return {
        delete(ref) {
          if (committed) throw fsError('failed-precondition', 'A write batch can no longer be used after commit() has been called.');
          if (!ref || ref.type !== 'document') throw new Error('[fakeCloud] batch.delete: belge bekleniyordu');
          ops.push({ op: 'delete', ref }); return this;
        },
        async commit() {
          if (committed) throw fsError('failed-precondition', 'A write batch can no longer be used after commit() has been called.');
          committed = true;
          checkAlive(); ensureStarted();
          if (ops.length > 500) throw fsError('invalid-argument', 'Maximum 500 writes allowed per request');
          if (del.failNextCommit) { const c = del.failNextCommit; del.failNextCommit = null; throw fsError(c); }
          if (del.hangCommits) { inflight++; await new Promise(r => del.heldCommits.push(r)); inflight--; } // ağ kesildi: onay gelmez
          await wait();
          del.batches.push(ops.length);
          const byUid = {};
          ops.forEach(({ ref }) => {
            if (ref.userRoot) { delete userDocs[ref.uid]; log.push({ op: 'delete-user-doc', uid: ref.uid, at: Date.now() }); return; }
            const old = col(ref.uid).get(ref.id);
            col(ref.uid).delete(ref.id);
            if (!terminated) cachePut(ref.uid, ref.id, null);
            log.push({ op: 'batch-delete', uid: ref.uid, id: ref.id, at: Date.now() });
            if (old) (byUid[ref.uid] = byUid[ref.uid] || []).push({ type: 'removed', doc: makeDoc(ref.uid, ref.id, old, true) });
          });
          persist();
          Object.entries(byUid).forEach(([uid, ch]) => echo(() => emit(uid, ch)));
        },
      };
    },
    async getDocFromCache(ref) {
      if (!ref || ref.type !== 'document') throw new Error('[fakeCloud] getDocFromCache: belge bekleniyordu');
      checkDb(ref.firestore);
      ensureStarted();
      await new Promise(r => later(r));
      const d = idb && idb.docs[ref.uid] && idb.docs[ref.uid][ref.id];
      if (!d) throw fsError('unavailable', 'Failed to get document from cache.');
      return { id: ref.id, exists: () => true, data: () => ({ ...d }), metadata: { fromCache: true, hasPendingWrites: false } };
    },
    async terminate(db) {
      if (!isDb(db)) throw new Error('[fakeCloud] Firestore örneği bekleniyordu');
      if (db._terminated) return;
      db._terminated = true;
      terminated = true; persistence.terminated++;
      dbListeners.forEach(l => { l.active = false; });
      if (idb) { saveIdb(); releaseLease(); }
      idb = null; persistence.enabled = false;
      if (currentDb === db) currentDb = null;
    },
    clearIndexedDbPersistence(db) {
      if (!isDb(db)) throw new Error('[fakeCloud] Firestore örneği bekleniyordu');
      // Gerçek SDK: eşzamanlı FirestoreError
      if (!db._terminated && db === currentDb && started) throw fsError('failed-precondition', 'Persistence can only be cleared before a Firestore instance is initialized or after it is terminated.');
      const lease = readLease();
      if (lease && lease.owner !== tabId && Date.now() - lease.at < 5000) return Promise.reject(fsError('failed-precondition', 'another tab holds the persistence layer'));
      localStorage.removeItem(IDB_KEY);
      persistence.cleared++;
      return Promise.resolve();
    },
    initializeFirestore,
    persistentLocalCache: s => ({ kind: 'persistent', tabManager: s && s.tabManager }),
    persistentSingleTabManager: s => ({ kind: 'persistentSingleTab', forceOwnership: !!(s && s.forceOwnership) }),
  };

  window.__fakeFirebaseSdk = {
    __loads: { auth: 0, firestore: 0 },
    __hasPersistedSession: () => !!currentUser,
    SDK_VERSION,
    initializeApp: (cfg, name) => ({ name: name || '[DEFAULT]', options: { ...cfg } }),
    onLog(fn, opts) { logHandler = fn ? { fn, level: opts && opts.level } : null; },
    initializeAuth,
    indexedDBLocalPersistence: { type: 'LOCAL', name: 'indexedDBLocalPersistence' },
    browserLocalPersistence: { type: 'LOCAL', name: 'browserLocalPersistence' },
    browserSessionPersistence: { type: 'SESSION', name: 'browserSessionPersistence' },
    browserPopupRedirectResolver: { name: 'browserPopupRedirectResolver' },
    GoogleAuthProvider,
    ...authFns,
    ...fsFns,
  };

  // ── compat yüzeyi (window.firebase) — YALNIZCA eski sürüm uyumluluk testleri için ──
  // tests/helpers/eski-surum.mjs eski main'i (gstatic compat 10.12.2 betikleriyle) açar; o sürüm window.firebase
  // compat API'sini kullanır. Yeni uygulama bunu kullanmaz (modüler yüzey yukarıda). Aynı depo, aynı oturum.
  const compatApp = { name: '[DEFAULT]', options: {} };
  let compatAuth = null;
  function compatFirestore() {
    if (!currentDb) initializeFirestore(compatApp, {});
    const db = currentDb;
    return {
      collection(name) {
        checkAlive();
        if (name !== 'users') throw new Error('[fakeCloud] beklenmeyen koleksiyon: ' + name);
        return { doc: uid => ({ collection: sub => { if (sub !== 'trades') throw new Error('[fakeCloud] ' + sub); return tradesRef(uid); } }) };
      },
      settings() { checkAlive(); },
      enablePersistence(settings) {
        if (started || terminated) return Promise.reject(fsError('failed-precondition', 'Firestore has already been started and persistence can no longer be enabled.'));
        localCache = { kind: 'persistent', tabManager: { kind: settings && settings.synchronizeTabs ? 'persistentMultipleTab' : 'persistentSingleTab' } };
        persistence.calls.push({ cache: 'persistent', tabManager: localCache.tabManager.kind, compat: true });
        ensureStarted();
        return persistence.enabled ? Promise.resolve() : Promise.reject(fsError(persistence.error, 'fake: persistence ' + persistence.error));
      },
      terminate: () => fsFns.terminate(db),
      clearPersistence: async () => fsFns.clearIndexedDbPersistence(db),
    };
  }
  function compatAuthFn() {
    if (!compatAuth) {
      const a = authObj || initializeAuth(compatApp, { popupRedirectResolver: { name: 'compat' } });
      compatAuth = {
        get currentUser() { return currentUser; },
        getRedirectResult: () => authFns.getRedirectResult(a),
        onAuthStateChanged: cb => authFns.onAuthStateChanged(a, cb),
        signInWithPopup: p => authFns.signInWithPopup(a, p),
        signInWithRedirect: p => authFns.signInWithRedirect(a, p),
        signOut: () => authFns.signOut(a),
      };
    }
    return compatAuth;
  }
  compatAuthFn.GoogleAuthProvider = GoogleAuthProvider;
  window.firebase = {
    SDK_VERSION: 'fake-compat-10.12.2',
    initializeApp: cfg => { compatApp.options = { ...cfg }; return compatApp; },
    auth: compatAuthFn,
    firestore: compatFirestore,
  };

  window.__fakeCloud = {
    redirectCalled: false,
    setPopupUser(u) { popupUser = { ...u }; },
    failSignIn(code) { popupError = code; },
    /** Bir sonraki popup girişi BEKLEMEDEN (çevrimdışı kuyruğa girmeden) bu kodla başarısız olur — gerçek SDK'nın hemen döndüğü hata */
    failSignInNow(code) { popupErrorNow = code; },
    /** initializeAuth çağrıları: kalıcılık sırası ve yönlendirme çözücüsü (adlarıyla) */
    get authInit() { return JSON.parse(JSON.stringify(authInit)); },
    lastProviderParams: null,
    signInAs(u) { currentUser = withMeta(u); persist(); emitAuth(); },
    // ── Kart 3.4: hesap silme kontrolleri ──
    /** SDK kapısının alt modülleri kaç kez yüklendi: { auth, firestore } */
    get sdkLoads() { return { ...window.__fakeFirebaseSdk.__loads }; },
    /** deleteUser bir sonraki çağrıda auth/requires-recent-login versin (yeniden kimlik doğrulamaya kadar) */
    requireRecentLogin(v = true) { del.requireRecentLogin = !!v; },
    /** Oturumdaki kullanıcının son giriş zamanını ms kadar geriye al */
    ageSignIn(ms) { if (currentUser) { currentUser = { ...currentUser, metadata: { ...(currentUser.metadata || {}), lastSignInTime: new Date(Date.now() - ms).toUTCString() } }; persist(); } },
    failReauth(code) { del.reauthError = code; },
    failNextCommit(code) { del.failNextCommit = code; },
    failNextList(code) { del.failNextList = code; },
    failDeleteUser(code) { del.failDeleteUser = code; },
    /** true: toplu yazma onayları gelmez (ağ kesildi); false: bekleyenler bırakılır */
    hangCommits(v) { del.hangCommits = !!v; if (!v) del.heldCommits.splice(0).forEach(r => r()); },
    get deletion() { return { deleted: del.deleted.slice(), reauths: del.reauths, batches: del.batches.slice(), heldCommits: del.heldCommits.length }; },
    userDoc(uid) { return userDocs[uid] ? { ...userDocs[uid] } : null; },
    /** Auth kullanıcısı var mı (silinmemiş): oturumdaki kullanıcı ya da silinenler listesinde olmayan */
    isDeleted(uid) { return del.deleted.includes(uid); },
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
    /** initializeFirestore localCache ayarları (calls) ve kalıcı önbellek durumu */
    get persistence() { return JSON.parse(JSON.stringify(persistence)); },
    /** Kalıcı önbellek deposunun (taklit IndexedDB) ham içeriği; yoksa null */
    idbRaw() { try { return JSON.parse(localStorage.getItem(IDB_KEY) || 'null'); } catch (e) { return null; } },
    /** Devam belirteçlerini ms kadar eskitir (30 dk kuralını denemek için) */
    ageCache(ms) { const v = this.idbRaw(); if (!v) return; Object.keys(v.targets).forEach(k => { v.targets[k] -= ms; }); localStorage.setItem(IDB_KEY, JSON.stringify(v)); if (idb) Object.keys(idb.targets).forEach(k => { idb.targets[k] -= ms; }); },
    get user() { return currentUser; },
  };
})();
