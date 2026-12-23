// TradeLog — Giriş katmanı soyutlaması (Aşama 3, Kart 3.2a).
//
// sync/firebase.js Google girişini doğrudan Firebase'e değil, buradaki "giriş sağlayıcısına" yaptırır.
// Sağlayıcı platforma göre seçilir (src/platform.js):
//   - web (GitHub Pages, TWA, tarayıcı): Firebase Auth popup; popup açılamazsa redirect. Compat
//     sürümüyle birebir aynı akış ve aynı oturum kalıcılığı (IndexedDB → localStorage → sessionStorage).
//   - yerel (Capacitor Android/iOS): WebView'da Google OAuth popup/redirect çalışmaz (Google gömülü
//     WebView'u reddeder). İleride @capacitor-firebase/authentication ile yerel Google girişi yapılıp
//     kimlik bilgisi web SDK'sına signInWithCredential ile verilecek (skipNativeAuth: true). Eklenti henüz
//     kurulu değil (google-services.json CEO kararıyla gelecek); bu yüzden yerelde giriş, anlaşılır bir
//     hata koduyla (NATIVE_SIGN_IN_UNAVAILABLE) reddedilir. Bağlama adımları:
//     docs/raporlar/asama3-kart32a-moduler.md §5.
//
// Arayüz (her sağlayıcı):
//   createAuth(app)            → Auth örneği (kalıcılık ve yönlendirme çözücüsü platforma uygun)
//   completePendingSignIn(auth)→ yarım kalmış redirect girişini tamamlar (web); yerelde no-op
//   signIn(auth)               → { redirected: boolean }; hata: Firebase Auth hata kodlu Error
//   signOut(auth)              → oturumu kapatır
import { isNativePlatform } from '../platform.js';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence,
  browserPopupRedirectResolver, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, signOut,
} from './firebase-sdk.js';

/** Yerel kabukta Google girişi henüz bağlı değil (eklenti kurulmadı). */
export const NATIVE_SIGN_IN_UNAVAILABLE = 'tradelog/native-sign-in-unavailable';

// Popup bu ortamda açılamıyorsa aynı giriş redirect ile denenir (compat sürümündeki liste, aynen).
const REDIRECT_FALLBACK = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'];

function googleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

const webProvider = {
  kind: 'web',
  // getAuth()'un tarayıcıdaki varsayılanıyla ve compat'in hiyerarşisiyle aynı kalıcılık sırası: mevcut oturum
  // (IndexedDB firebaseLocalStorageDb, anahtar firebase:authUser:<apiKey>:[DEFAULT]) güncellemede aynen okunur.
  createAuth(app) {
    return initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  },
  completePendingSignIn(auth) { return getRedirectResult(auth); },
  async signIn(auth) {
    const provider = googleProvider();
    try {
      await signInWithPopup(auth, provider);
      return { redirected: false };
    } catch (e) {
      if (!REDIRECT_FALLBACK.includes(e && e.code)) throw e;
      await signInWithRedirect(auth, provider); // sayfa Google'a gider; dönüşte completePendingSignIn
      return { redirected: true };
    }
  },
  signOut(auth) { return signOut(auth); },
};

const nativeProvider = {
  kind: 'native',
  // Yönlendirme çözücüsü YOK: WebView'da Google'ın iframe/betiği yüklenmez, popup/redirect kullanılmaz.
  // Oturum yine web SDK'sında, IndexedDB'de kalıcıdır (signInWithCredential sonrası da aynı).
  createAuth(app) {
    return initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  },
  completePendingSignIn() { return Promise.resolve(null); },
  async signIn() {
    // İleride (bkz. rapor §5):
    //   const r = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    //   await signInWithCredential(auth, GoogleAuthProvider.credential(r.credential.idToken));
    const e = new Error('Yerel Google girişi henüz bağlı değil');
    e.code = NATIVE_SIGN_IN_UNAVAILABLE;
    throw e;
  },
  // İleride: önce FirebaseAuthentication.signOut() (yerel Google hesabı seçimini sıfırlar), sonra web SDK'sı.
  signOut(auth) { return signOut(auth); },
};

/** Çalışılan platformun giriş sağlayıcısı. */
export function getAuthProvider() {
  return isNativePlatform() ? nativeProvider : webProvider;
}
