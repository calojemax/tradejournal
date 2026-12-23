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
//   reauthenticate(user)       → yeniden kimlik doğrulama (Kart 3.4 hesap silme, auth/requires-recent-login)
import { isNativePlatform } from '../platform.js';

/** Yerel kabukta Google girişi henüz bağlı değil (eklenti kurulmadı). */
export const NATIVE_SIGN_IN_UNAVAILABLE = 'tradelog/native-sign-in-unavailable';

// Popup bu ortamda açılamıyorsa aynı giriş redirect ile denenir (compat sürümündeki liste, aynen).
const REDIRECT_FALLBACK = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'];

// Kart 3.4 / A3-15: Auth SDK'sı artık tembel yüklenir (sync/firebase-sdk.js → loadAuthSdk). Sağlayıcı, yüklenen
// SDK modülüyle (`sdk`: firebase-sdk-auth.js'in adlandırılmış dışa aktarımları) kurulur; davranış Kart 3.2a ile aynı.
function makeWebProvider(sdk) {
  const googleProvider = () => {
    const provider = new sdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };
  return {
    kind: 'web',
    // getAuth()'un tarayıcıdaki varsayılanıyla ve compat'in hiyerarşisiyle aynı kalıcılık sırası: mevcut oturum
    // (IndexedDB firebaseLocalStorageDb, anahtar firebase:authUser:<apiKey>:[DEFAULT]) güncellemede aynen okunur.
    createAuth(app) {
      return sdk.initializeAuth(app, {
        persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence, sdk.browserSessionPersistence],
        popupRedirectResolver: sdk.browserPopupRedirectResolver,
      });
    },
    completePendingSignIn(auth) { return sdk.getRedirectResult(auth); },
    async signIn(auth) {
      const provider = googleProvider();
      try {
        await sdk.signInWithPopup(auth, provider);
        return { redirected: false };
      } catch (e) {
        if (!REDIRECT_FALLBACK.includes(e && e.code)) throw e;
        await sdk.signInWithRedirect(auth, provider); // sayfa Google'a gider; dönüşte completePendingSignIn
        return { redirected: true };
      }
    },
    signOut(auth) { return sdk.signOut(auth); },
    // Kart 3.4 hesap silme: auth/requires-recent-login için yeniden kimlik doğrulama. Yalnızca popup (redirect,
    // silme akışının ortasında sayfadan ayrılırdı). Popup açılamazsa hata kodu çağırana döner (Türkçe mesaj orada).
    // Başka Google hesabı seçilirse SDK auth/user-mismatch verir.
    reauthenticate(user) { return sdk.reauthenticateWithPopup(user, googleProvider()); },
  };
}

function makeNativeProvider(sdk) {
  const unavailable = () => {
    // İleride (bkz. asama3-kart32a-moduler.md §5):
    //   const r = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    //   await signInWithCredential(auth, GoogleAuthProvider.credential(r.credential.idToken));
    const e = new Error('Yerel Google girişi henüz bağlı değil');
    e.code = NATIVE_SIGN_IN_UNAVAILABLE;
    return e;
  };
  return {
    kind: 'native',
    // Yönlendirme çözücüsü YOK: WebView'da Google'ın iframe/betiği yüklenmez, popup/redirect kullanılmaz.
    // Oturum yine web SDK'sında, IndexedDB'de kalıcıdır (signInWithCredential sonrası da aynı).
    createAuth(app) {
      return sdk.initializeAuth(app, { persistence: [sdk.indexedDBLocalPersistence, sdk.browserLocalPersistence] });
    },
    completePendingSignIn() { return Promise.resolve(null); },
    async signIn() { throw unavailable(); },
    // İleride: önce FirebaseAuthentication.signOut() (yerel Google hesabı seçimini sıfırlar), sonra web SDK'sı.
    signOut(auth) { return sdk.signOut(auth); },
    // İleride: yerel Google girişinden yeni kimlik jetonu → sdk.reauthenticateWithCredential(user, credential).
    async reauthenticate() { throw unavailable(); },
  };
}

/** Çalışılan platformun giriş sağlayıcısı; `sdk` = yüklenmiş Auth SDK modülü (loadAuthSdk sonucu). */
export function getAuthProvider(sdk) {
  return isNativePlatform() ? makeNativeProvider(sdk) : makeWebProvider(sdk);
}

// ── Kart 3.4: sağlayıcı jetonlarının iptali (Apple ile Giriş — Aşama 5 YER TUTUCU) ──
// Apple 5.1.1(v): Apple ile Giriş kullanan hesap silinirken Apple jetonları iptal edilmeli. Firebase JS SDK'sında
// revokeAccessToken(auth, appleAuthorizationCode) var (firebase/auth 13.5.1 dışa aktarıyor); kod, silmeden hemen önce
// yapılan YENİ bir Apple girişinden (yeniden kimlik doğrulama) alınır. Apple ile Giriş henüz yok: bu kanca bugün
// Apple sağlayıcılı bir hesapta yalnızca günlüğe yazar ve silmeyi DURDURMAZ (böyle hesap bugün oluşamaz).
// Aşama 5'te: sağlayıcıya `appleAuthorizationCode()` eklenip burada `sdk.revokeAccessToken(auth, code)` çağrılır;
// iptal başarısızsa silme durdurulur ve kullanıcıya bildirilir.
export async function revokeProviderTokens(user /* , auth, sdk */) {
  const providers = ((user && user.providerData) || []).map(p => p && p.providerId);
  if (providers.includes('apple.com')) {
    console.warn('[hesap-silme] Apple jeton iptali henüz uygulanmadı (Aşama 5 yer tutucu)');
    return { revoked: [], skipped: ['apple.com'] };
  }
  return { revoked: [], skipped: [] };
}
