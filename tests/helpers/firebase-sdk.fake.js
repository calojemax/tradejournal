// Firebase test taklidi — YALNIZCA test derlemesi (vite build --mode test → dist-test/).
// vite.config.mjs (firebaseTestDouble) src/sync/firebase-sdk.js (SDK kapısı) yerine bu modülü koyar; bu yüzden
// kapının HER adlandırılmış dışa aktarımı burada da olmalıdır, kapının yüklediği alt modüllerin (auth/firestore)
// adları da loadAuthSdk()/loadFirestoreSdk() sonuçlarında bulunmalıdır (denetim:
// tests/regression/firebase-yuzey.spec.mjs K32a-01). Uygulamalar window.__fakeFirebaseSdk'den gelir: onu, sayfa
// betiklerinden önce Playwright addInitScript ile çalışan cloud-fake.js kurar (tests/helpers/fixtures.mjs).
// cloud: 'none' testlerinde enjekte edilmez → sdkAvailable false → uygulamanın "SDK yüklenemedi" yolu.
// Kart 3.4 / A3-15: gerçek kapı alt modülleri dinamik import ile yükler; taklit aynı zaman uyumsuzluğu bir
// makro görev gecikmesiyle verir ve kaç kez yüklendiğini __fakeCloud.sdkLoads'a yazar (tembel yükleme testleri).
// scripts/check-dist.mjs bu işaretin dist/'te OLMADIĞINI, dist-test/'te olduğunu denetler.
const sdk = window.__fakeFirebaseSdk;
window.__TRADELOG_FIREBASE_TEST_DOUBLE__ = true;

const AUTH_NAMES = ['initializeApp', 'onLog', 'SDK_VERSION', 'initializeAuth', 'indexedDBLocalPersistence',
  'browserLocalPersistence', 'browserSessionPersistence', 'browserPopupRedirectResolver', 'GoogleAuthProvider',
  'signInWithPopup', 'signInWithRedirect', 'getRedirectResult', 'signInWithCredential', 'onAuthStateChanged', 'signOut',
  'deleteUser', 'reauthenticateWithPopup', 'reauthenticateWithCredential'];
const FIRESTORE_NAMES = ['onLog', 'initializeFirestore', 'persistentLocalCache', 'persistentSingleTabManager', 'collection',
  'doc', 'setDoc', 'deleteDoc', 'onSnapshot', 'getDocFromCache', 'terminate', 'clearIndexedDbPersistence',
  'writeBatch', 'getDocsFromServer', 'getDocFromServer', 'waitForPendingWrites'];

const pick = names => Object.freeze(Object.fromEntries(names.map(n => {
  if (!(n in sdk)) throw new Error(`[fake] Firebase taklidinde ${n} yok`);
  return [n, sdk[n]];
})));
const load = (kind, names) => () => {
  if (!sdk) return Promise.reject(new Error('[fake] Firebase taklidi yüklü değil'));
  sdk.__loads[kind]++;
  return new Promise(r => setTimeout(r, 0)).then(() => pick(names));
};

export const sdkAvailable = !!sdk;
export const loadAuthSdk = load('auth', AUTH_NAMES);
export const loadFirestoreSdk = load('firestore', FIRESTORE_NAMES);
export const hasPersistedSession = () => Promise.resolve(!!(sdk && sdk.__hasPersistedSession()));
