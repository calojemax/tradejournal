// TradeLog — Firebase modüler SDK: app + auth (npm firebase@13.5.1). Kart 3.4 / A3-15: ayrı, tembel parça.
// Yalnızca ./firebase-sdk.js (loadAuthSdk) dinamik olarak içe aktarır. Adlandırılmış dışa aktarımlar sayesinde
// paketleyici kullanılmayan SDK kodunu atar. Test derlemesinde bu modül hiç yüklenmez (kapı taklitle takas edilir).
export { initializeApp, onLog, SDK_VERSION } from 'firebase/app';
export {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
  browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, signInWithCredential, onAuthStateChanged, signOut,
  // Kart 3.4 hesap silme
  deleteUser, reauthenticateWithPopup, reauthenticateWithCredential,
} from 'firebase/auth';
