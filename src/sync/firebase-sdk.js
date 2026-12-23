// TradeLog — Firebase compat SDK'sı (npm firebase@10.12.2; eskiden gstatic CDN'den 3 klasik betik).
// Aynı sürüm, aynı compat API: firebase.initializeApp, firebase.auth(), firebase.firestore(),
// firebase.auth.GoogleAuthProvider. window.firebase globali artık yok; sync/firebase.js buradan alır.
// Test derlemesinde (vite build --mode test) bu modülün yerine tests/helpers/firebase-sdk.fake.js
// konur (vite.config.mjs → firebaseTestDouble). Modüler API'ye geçiş ayrı karttır.
import firebase from 'firebase/compat/app';
import 'firebase/compat/auth';
import 'firebase/compat/firestore';

export default firebase;
