// TradeLog — Firebase modüler SDK yüzeyi (npm firebase@13.5.1; Aşama 3, Kart 3.2a).
// Uygulamanın kullandığı modüler API'nin TEK giriş noktası: sync/firebase.js ve sync/auth-provider.js
// Firebase'i yalnızca buradan alır. Adlandırılmış dışa aktarımlar sayesinde paketleyici kullanılmayan
// SDK kodunu atar (compat'te tüm API ilk yüke giriyordu).
// Test derlemesinde (vite build --mode test) bu modülün yerine tests/helpers/firebase-sdk.fake.js
// konur (vite.config.mjs → firebaseTestDouble); taklit AYNI adları dışa aktarmak zorundadır.
// Yeni bir SDK işlevi gerektiğinde: buraya, taklide (firebase-sdk.fake.js + cloud-fake.js) ve
// gerekirse tests/prod yoklamasına eklenir.
export { initializeApp, onLog, SDK_VERSION } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
  browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, signInWithCredential, onAuthStateChanged, signOut,
} from 'firebase/auth';
export {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, collection, doc,
  setDoc, deleteDoc, onSnapshot, getDocFromCache, terminate, clearIndexedDbPersistence,
} from 'firebase/firestore';

/** Gerçek SDK pakette her zaman vardır. Taklit, window'da taklit kurulu değilse false verir ("SDK yok" yolu). */
export const sdkAvailable = true;
