// Sahte Firebase compat API (yalnızca index.html'in kullandığı kadar).
// Bulut deposu ve oturum, sayfa yenilemelerinde kalıcı olsun diye localStorage'da (__mockfb_*) tutulur.
(function () {
  const SK = '__mockfb_store', UK = '__mockfb_user';
  const load = () => JSON.parse(localStorage.getItem(SK) || '{}');
  const save = s => localStorage.setItem(SK, JSON.stringify(s));
  const listeners = []; // {uid, next}
  let user = JSON.parse(localStorage.getItem(UK) || 'null');
  const authCbs = [];
  const mkDoc = (id, data, pending) => ({ id, data: () => data, metadata: { hasPendingWrites: !!pending } });
  function emit(uid, changes) {
    const s = load(); const col = s[uid] || {};
    const docs = Object.keys(col).map(id => mkDoc(id, col[id]));
    listeners.filter(l => l.uid === uid).forEach(l => setTimeout(() => l.next({
      docChanges: () => changes, docs, metadata: { fromCache: false }
    }), 0));
  }
  function tradesCol(uid) {
    return {
      onSnapshot(opts, next, err) {
        const l = { uid, next }; listeners.push(l);
        setTimeout(() => {
          const col = load()[uid] || {};
          const docs = Object.keys(col).map(id => mkDoc(id, col[id]));
          next({ docChanges: () => docs.map(d => ({ type: 'added', doc: d })), docs, metadata: { fromCache: false } });
        }, 30);
        return () => { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
      },
      doc(id) {
        return {
          async set(v) {
            if (window.__mockOffline) return new Promise(() => {}); // çevrimdışı: sunucu onayı hiç gelmez
            const s = load(); s[uid] = s[uid] || {}; const existed = !!s[uid][id];
            s[uid][id] = v; save(s);
            emit(uid, [{ type: existed ? 'modified' : 'added', doc: mkDoc(id, v, true) }]);
          },
          async delete() {
            if (window.__mockOffline) return new Promise(() => {}); // çevrimdışı: sunucu onayı hiç gelmez
            const log = JSON.parse(localStorage.getItem('__mockfb_dellog') || '[]'); log.push(uid + '/' + id);
            localStorage.setItem('__mockfb_dellog', JSON.stringify(log)); // buluttan silme günlüğü (A3-33)
            const s = load(); const v = (s[uid] || {})[id]; if (!v) return;
            delete s[uid][id]; save(s);
            emit(uid, [{ type: 'removed', doc: mkDoc(id, v) }]);
          }
        };
      }
    };
  }
  const authObj = {
    get currentUser() { return user; },
    onAuthStateChanged(cb) { authCbs.push(cb); setTimeout(() => cb(user), 0); return () => {}; },
    getRedirectResult() { return Promise.resolve({ user: null }); },
    signInWithPopup() {
      user = window.__nextUser; localStorage.setItem(UK, JSON.stringify(user));
      setTimeout(() => authCbs.forEach(cb => cb(user)), 0);
      return Promise.resolve({ user });
    },
    signInWithRedirect() { return this.signInWithPopup(); },
    signOut() {
      user = null; localStorage.removeItem(UK);
      setTimeout(() => authCbs.forEach(cb => cb(null)), 0);
      return Promise.resolve();
    }
  };
  function GoogleAuthProvider() {} GoogleAuthProvider.prototype.setCustomParameters = function () {};
  const auth = () => authObj; auth.GoogleAuthProvider = GoogleAuthProvider;
  window.firebase = {
    initializeApp() {},
    auth,
    firestore: () => ({ collection: n => ({ doc: uid => ({ collection: c => tradesCol(uid) }) }) })
  };
  window.__mockfb = {
    cloud: uid => load()[uid] || {},
    deletes: () => JSON.parse(localStorage.getItem('__mockfb_dellog') || '[]'),
    // Başka cihazdan yazma/silme (bu cihazın yankısı değil: hasPendingWrites false)
    remoteSet(uid, id, v) {
      const s = load(); s[uid] = s[uid] || {}; const existed = !!s[uid][id]; s[uid][id] = v; save(s);
      emit(uid, [{ type: existed ? 'modified' : 'added', doc: mkDoc(id, v) }]);
    },
    remoteDelete(uid, id) {
      const s = load(); const v = (s[uid] || {})[id]; if (!v) return; delete s[uid][id]; save(s);
      emit(uid, [{ type: 'removed', doc: mkDoc(id, v) }]);
    }
  };
})();
