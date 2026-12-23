// TradeLog — Firebase SDK kapısı (Aşama 3, Kart 3.2a → Kart 3.4 / A3-15: tembel yükleme).
// Uygulamanın Firebase'e TEK giriş noktası. Bu modül ilk yükte yer alır ama Firebase kodu İÇERMEZ:
//   loadAuthSdk()      → ./firebase-sdk-auth.js      (firebase/app + firebase/auth; dinamik import)
//   loadFirestoreSdk() → ./firebase-sdk-firestore.js (firebase/firestore; dinamik import, yalnızca oturum açıkken
//                        ya da cihazda önceki oturumun Firestore önbelleği varken — bkz. sync/firebase.js)
//   hasPersistedSession(apiKey) → Firebase'i yüklemeden, cihazda kayıtlı bir Firebase oturumu OLABİLİR mi?
// Test derlemesinde (vite build --mode test) bu modülün yerine tests/helpers/firebase-sdk.fake.js konur
// (vite.config.mjs → firebaseTestDouble); taklit AYNI adları dışa aktarmak zorundadır (K32a-01).
// Yeni bir SDK işlevi gerektiğinde: ilgili alt modüle (auth/firestore), taklide (cloud-fake.js) ve gerekirse
// tests/prod yoklamasına eklenir.

/** Gerçek SDK pakette her zaman vardır. Taklit, window'da taklit kurulu değilse false verir ("SDK yok" yolu). */
export const sdkAvailable = true;

/** firebase/app + firebase/auth (ayrı parça). */
export const loadAuthSdk = () => import('./firebase-sdk-auth.js');

/** firebase/firestore (ayrı parça; ilk yükte ve girişsiz kullanımda hiç indirilmez). */
export const loadFirestoreSdk = () => import('./firebase-sdk-firestore.js');

// Firebase Auth'un kalıcı oturumu (Kart 3.2a, web sağlayıcısının kalıcılık sırası): IndexedDB
// firebaseLocalStorageDb/firebaseLocalStorage içinde `firebase:authUser:<apiKey>:[DEFAULT]`, yedek olarak aynı
// anahtar localStorage/sessionStorage'da. Yarım kalmış redirect girişi sessionStorage'da `firebase:pendingRedirect:…`.
// Bu yoklama yalnızca Auth'un NE ZAMAN yükleneceğini seçer (hemen / boşta). Yanılırsa sonuç yalnızca gecikmedir:
// "yok" denip oturum çıkarsa Auth boşta yüklenince oturum yine açılır; şüphede (hata, desteklenmeyen API) true.
const AUTH_DB = 'firebaseLocalStorageDb', AUTH_STORE = 'firebaseLocalStorage';
export function hasPersistedSession(apiKey) {
  const key = `firebase:authUser:${apiKey}:[DEFAULT]`;
  try {
    if (localStorage.getItem(key) || sessionStorage.getItem(key)) return Promise.resolve(true);
    for (let i = 0; i < sessionStorage.length; i++) if (String(sessionStorage.key(i)).startsWith('firebase:')) return Promise.resolve(true);
  } catch (e) { return Promise.resolve(true); }
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.resolve(false);
  return new Promise(resolve => {
    let created = false, req;
    try { req = indexedDB.open(AUTH_DB); } catch (e) { resolve(true); return; }
    // Veritabanı yoksa oluşturulmaz: sürüm yükseltmesi iptal edilir (Auth onu kendi şemasıyla kendisi kurar)
    req.onupgradeneeded = () => { created = true; try { req.transaction.abort(); } catch (e) {} };
    req.onerror = () => resolve(!created);
    req.onblocked = () => resolve(true);
    req.onsuccess = () => {
      const db = req.result;
      try {
        if (!db.objectStoreNames.contains(AUTH_STORE)) { db.close(); resolve(false); return; }
        const g = db.transaction(AUTH_STORE, 'readonly').objectStore(AUTH_STORE).count(key);
        g.onsuccess = () => { db.close(); resolve(g.result > 0); };
        g.onerror = () => { db.close(); resolve(true); };
      } catch (e) { try { db.close(); } catch (_) {} resolve(true); }
    };
  });
}
