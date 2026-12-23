// Firebase test taklidi — YALNIZCA test derlemesi (vite build --mode test → dist-test/).
// vite.config.mjs (firebaseTestDouble) src/sync/firebase-sdk.js yerine bu modülü koyar; bu yüzden
// src/sync/firebase-sdk.js'teki HER adlandırılmış dışa aktarım burada da olmalıdır (denetim:
// tests/regression/firebase-yuzey.spec.mjs). Uygulamalar window.__fakeFirebaseSdk'den gelir: onu, sayfa
// betiklerinden önce Playwright addInitScript ile çalışan cloud-fake.js kurar (tests/helpers/fixtures.mjs).
// cloud: 'none' testlerinde enjekte edilmez → sdkAvailable false → uygulamanın "SDK yüklenemedi" yolu
// (eskiden gstatic isteğinin kesilmesiyle sağlanıyordu).
// scripts/check-dist.mjs bu işaretin dist/'te OLMADIĞINI, dist-test/'te olduğunu denetler.
const sdk = window.__fakeFirebaseSdk;
window.__TRADELOG_FIREBASE_TEST_DOUBLE__ = true;

const missing = name => () => { throw new Error(`[fake] Firebase taklidi yüklü değil (${name})`); };
const fn = name => (sdk && typeof sdk[name] === 'function') ? sdk[name] : missing(name);
const val = name => (sdk ? sdk[name] : undefined);

export const sdkAvailable = !!sdk;
export const SDK_VERSION = val('SDK_VERSION');
// app
export const initializeApp = fn('initializeApp');
export const onLog = fn('onLog');
// auth
export const initializeAuth = fn('initializeAuth');
export const indexedDBLocalPersistence = val('indexedDBLocalPersistence');
export const browserLocalPersistence = val('browserLocalPersistence');
export const browserSessionPersistence = val('browserSessionPersistence');
export const browserPopupRedirectResolver = val('browserPopupRedirectResolver');
export const GoogleAuthProvider = sdk ? sdk.GoogleAuthProvider : class { constructor() { missing('GoogleAuthProvider')(); } };
export const signInWithPopup = fn('signInWithPopup');
export const signInWithRedirect = fn('signInWithRedirect');
export const getRedirectResult = fn('getRedirectResult');
export const signInWithCredential = fn('signInWithCredential');
export const onAuthStateChanged = fn('onAuthStateChanged');
export const signOut = fn('signOut');
// firestore
export const initializeFirestore = fn('initializeFirestore');
export const persistentLocalCache = fn('persistentLocalCache');
export const persistentSingleTabManager = fn('persistentSingleTabManager');
export const collection = fn('collection');
export const doc = fn('doc');
export const setDoc = fn('setDoc');
export const deleteDoc = fn('deleteDoc');
export const onSnapshot = fn('onSnapshot');
export const getDocFromCache = fn('getDocFromCache');
export const terminate = fn('terminate');
export const clearIndexedDbPersistence = fn('clearIndexedDbPersistence');
