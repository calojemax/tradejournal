// Firebase test taklidi — YALNIZCA test derlemesi (vite build --mode test → dist-test/).
// vite.config.mjs (firebaseTestDouble) src/sync/firebase-sdk.js yerine bu modülü koyar.
// window.firebase, sayfa betiklerinden önce Playwright addInitScript ile çalışan cloud-fake.js'ten
// gelir (tests/helpers/fixtures.mjs). cloud: 'none' testlerinde enjekte edilmez → undefined →
// uygulamanın "SDK yüklenemedi" yolu (eskiden gstatic isteğinin kesilmesiyle sağlanıyordu).
// scripts/check-dist.mjs bu işaretin dist/'te OLMADIĞINI, dist-test/'te olduğunu denetler.
const firebase = window.firebase;
window.__TRADELOG_FIREBASE_TEST_DOUBLE__ = true;
export default firebase;
