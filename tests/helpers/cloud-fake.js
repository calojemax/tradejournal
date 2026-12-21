// Firebase compat (10.12.2) tarayıcı içi taklidi — TEST-LISTESI.md §6.4 seçenek A.
// gstatic'teki firebase-app-compat.js isteği bu dosyayla karşılanır; auth/firestore
// compat dosyaları boş döner. Uygulamanın kullandığı yüzey:
//   firebase.initializeApp, firebase.auth() {getRedirectResult, onAuthStateChanged,
//   signInWithPopup, signInWithRedirect, signOut}, firebase.auth.GoogleAuthProvider,
//   firebase.firestore().collection('users').doc(uid).collection('trades')
//     {onSnapshot(opts, next, err), doc(id).set(obj), doc(id).delete()}
// Testin kontrol yüzeyi: window.__fakeCloud (aşağıda).
// Başlangıç durumu window.__FAKE_CLOUD_INIT__ ile verilebilir: { user, docs: {uid: {id: {data,u}}} }
(function () {
  'use strict';
  const init = window.__FAKE_CLOUD_INIT__ || {};
  const store = {};          // uid -> Map(id -> {data, u})
  const listeners = [];      // {uid, next, err, active}
  const authListeners = [];
  const log = [];            // yazma günlüğü: {op, uid, id, at}
  let currentUser = init.user || null;
  let popupUser = { uid: 'uid-A', email: 'a@test.local', displayName: 'Test A' };
  let popupError = null;
  let latency = 0;

  Object.entries(init.docs || {}).forEach(([uid, docs]) => {
    store[uid] = new Map(Object.entries(docs).map(([id, d]) => [id, { ...d }]));
  });
  const col = uid => (store[uid] = store[uid] || new Map());
  const wait = () => new Promise(r => setTimeout(r, latency));
  const later = fn => setTimeout(fn, 0);

  function makeDoc(uid, id, data, pending) {
    return {
      id,
      data: () => (data ? { ...data } : undefined),
      metadata: { hasPendingWrites: !!pending, fromCache: false },
    };
  }
  function makeSnap(uid, changes, fromCache) {
    const docs = [...col(uid).entries()].map(([id, d]) => makeDoc(uid, id, d, false));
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
        const l = { uid, next, err, active: true };
        listeners.push(l);
        later(() => {
          if (!l.active) return;
          const changes = [...col(uid).entries()].map(([id, d]) => ({ type: 'added', doc: makeDoc(uid, id, d, false) }));
          try { next(makeSnap(uid, changes, false)); } catch (e) { console.error('[fakeCloud] listener', e); }
        });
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
            later(() => emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, obj, true) }]));
          },
          async delete() {
            await wait();
            const old = col(uid).get(id);
            col(uid).delete(id);
            log.push({ op: 'delete', uid, id, at: Date.now() });
            if (old) later(() => emit(uid, [{ type: 'removed', doc: makeDoc(uid, id, old, true) }]));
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
      later(emitAuth);
      return { user: currentUser };
    },
    async signInWithRedirect() { window.__fakeCloud.redirectCalled = true; },
    async signOut() { currentUser = null; later(emitAuth); },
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
    signInAs(u) { currentUser = { ...u }; emitAuth(); },
    signOutNow() { currentUser = null; emitAuth(); },
    remoteSet(uid, id, data, u) {
      id = String(id);
      const existed = col(uid).has(id);
      const d = { data: typeof data === 'string' ? data : JSON.stringify(data), u: u || Date.now() };
      col(uid).set(id, d);
      emit(uid, [{ type: existed ? 'modified' : 'added', doc: makeDoc(uid, id, d, false) }]);
    },
    remoteDelete(uid, id) {
      id = String(id);
      const old = col(uid).get(id);
      col(uid).delete(id);
      if (old) emit(uid, [{ type: 'removed', doc: makeDoc(uid, id, old, false) }]);
    },
    emitError(uid, code) {
      listeners.filter(l => l.active && l.uid === uid).forEach(l => { const e = new Error(code); e.code = code; l.err && l.err(e); });
    },
    setLatency(ms) { latency = ms; },
    dump(uid) { return Object.fromEntries([...col(uid).entries()].map(([id, d]) => [id, { ...d }])); },
    log() { return log.slice(); },
    get user() { return currentUser; },
  };
})();
