// TradeLog — Bulut senkronu: users/{uid}/trades/{tradeId} → { data: JSON-dize, u }. Auth, pull (onSnapshot),
// push, hesap değiştirme korumaları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.
// Kart 5: `firebase` artık CDN globali değil, ./firebase-sdk.js'ten (npm 10.12.2 compat) içe aktarılıyor.
// Aşama 3, Kart 3.2a: compat → modüler API (firebase@13.5.1). Senkron mantığı, veri biçimi ve anahtarlar
// değişmedi; yalnızca SDK çağrılarının biçimi (firebase.firestore().collection(…) → collection(db, …) vb.).
// Google girişi platforma göre ./auth-provider.js'te.
// Kart 3.4 / A3-15: Firebase SDK'sı tembel yüklenir (./firebase-sdk.js kapısı). Auth: cihazda kayıtlı oturum
// varsa (ya da önceki oturumun Firestore önbelleği duruyorsa) hemen, yoksa tarayıcı boşta kalınca ya da ☁ GİRİŞ'e
// dokunulunca. Firestore: yalnızca oturum açıkken ya da önceki oturumun önbelleği silinmeyi beklerken. Senkron
// mantığı, veri biçimi, anahtarlar ve Kart 7a/3.2a davranışları (kalıcı önbellek, hesap temizliği, includeMetadataChanges
// süzgeci) aynı; değişen yalnızca SDK işlevlerinin yüklenen modülden (authSdk / fs) çağrılması.

import { sdkAvailable, loadAuthSdk, loadFirestoreSdk, hasPersistedSession } from './firebase-sdk.js';
import { getAuthProvider, NATIVE_SIGN_IN_UNAVAILABLE } from './auth-provider.js';
import { trades, cloud, setTrades } from '../state/store.js';
import { registerCloudPush } from './push-hook.js';
import { cyrb53, tradeHash } from '../lib/hash.js';
import { firebaseConfig } from '../config/firebase-config.js';
import { showToast } from '../ui/toast.js';
import { shrinkImage } from '../features/images/compress.js';
import { dbSaveTrades } from '../storage/idb.js';
import { saveData } from '../storage/persist.js';
import { updateStats } from '../features/analytics/stats.js';
import { updateAnalytics } from '../features/analytics/analytics.js';
import { renderReview } from '../features/review/review.js';
import { renderTradeList } from '../features/trades/list.js';
import { downloadJsonBackup } from '../features/export/json-backup.js';
import { setSyncStatus } from './status.js';

const CLOUD_MAX_BYTES = 950000; // Firestore doc limit is ~1 MiB

function cloudSyncedKey() { return 'tradelog_sync_' + cloud.user.uid; }
function cloudLoadSynced() {
  try { cloud.synced = JSON.parse(localStorage.getItem(cloudSyncedKey()) || '{}'); } catch (e) { cloud.synced = {}; }
}
function cloudSaveSynced() {
  if (!cloud.user) return;
  try { localStorage.setItem(cloudSyncedKey(), JSON.stringify(cloud.synced)); } catch (e) {}
  cloudSaveFit();
}

// ── G-17 (Kart 6): bulut için küçültülmüş kopya ──
// Görseli büyük işlem buluta KÜÇÜLTÜLMÜŞ KOPYA olarak gider; yereldeki nesne (bellek + IndexedDB) orijinal
// kalır. tradelog_sync_{uid} eskisi gibi bulut dokümanının hash'ini tutar: cyrb53(data) (TR-204; biçim ve
// anlam aynı). Yerel nesnenin hash'i bu durumda farklı olacağı için ek, yeni bir harita tutulur:
//   tradelog_fit_{uid} = { tradeId: { l: yerel nesnenin hash'i (gönderildiği an), c: gönderilen dokümanın hash'i } }
// Bir işlem "bulutla eşit" sayılır: tradeHash(t) === synced[id]  YA DA  fit[id].c === synced[id] && fit[id].l === tradeHash(t).
// Küçültme gerekmeyen işlemlerde fit kaydı yoktur, davranış bayt bayt eskisi gibidir. Anahtar 'tradelog_sync_'
// önekiyle başlamaz; cloudDropForeign onu başka hesabın senkron haritası sanmaz. Eski sürüm bu anahtarı okumaz:
// geri dönülürse buluta yeniden gönderim olmaz (A2-08 ölçümü), ama eski sürüm büyük görselli işlemlerde yerel görseli buluttaki küçültülmüş kopyayla değiştirir.
let cloudFit = {};
function cloudFitKey(uid) { return 'tradelog_fit_' + uid; }
function readFit(uid) {
  try { const v = JSON.parse(localStorage.getItem(cloudFitKey(uid)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}
function cloudSaveFit() {
  if (!cloud.user) return;
  // Bayat kayıtları ayıkla: bulut hash'i artık senkron haritasındakiyle aynı değilse kayıt geçersizdir
  Object.keys(cloudFit).forEach(id => { if (!cloudFit[id] || cloudFit[id].c !== cloud.synced[id]) delete cloudFit[id]; });
  try {
    if (Object.keys(cloudFit).length) localStorage.setItem(cloudFitKey(cloud.user.uid), JSON.stringify(cloudFit));
    else localStorage.removeItem(cloudFitKey(cloud.user.uid));
  } catch (e) {}
}
// t, senkron haritası `synced` ve fit haritası `fit` ile bulutta bilinen sürümle aynı mı?
function matchesCloud(t, synced, fit, h = tradeHash(t)) {
  const id = String(t.id);
  const s = synced[id];
  if (s === undefined) return false;
  if (h === s) return true;
  const f = fit && fit[id];
  return !!f && f.c === s && f.l === h;
}
const isSynced = (t, h) => matchesCloud(t, cloud.synced, cloudFit, h);
function tradesCol() {
  return fs.collection(cloud.db, 'users', cloud.user.uid, 'trades');
}

// ── A2-18 (Kart 7a): Firestore kalıcı önbelleği ──
// Kart 3.2a: compat'teki firestore().enablePersistence() yerine modüler karşılığı
// initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }) }).
// TEK SEKME kipi (persistentMultipleTabManager / synchronizeTabs yok):
// çok sekme kipinde bekleyen yazmalar sekmeler arasında paylaşılır ve diğer sekmenin yazması burada
// hasPendingWrites:true görünür → aşağıdaki "kendi yazmamızın yankısı" atlaması onu kaçırırdı. Tek sekme
// kipinde ikinci sekme 'failed-precondition' alır ve eskisi gibi bellek önbelleğiyle çalışır. Önbellek uid'den
// bağımsız tek IndexedDB'dir: sahibi tradelog_fscache_owner anahtarında tutulur; çıkışta ve başka hesapla girişte
// terminate()+clearIndexedDbPersistence() ile silinir. Kalıcılığı açamayan tarayıcıda (unimplemented) davranış
// eskisiyle aynıdır.
// Modüler API'de kalıcılığın açılıp açılmadığını bildiren bir söz (enablePersistence'ın sözü) yok: SDK önbelleği
// ilk işlemde tembel açar, açamazsa (failed-precondition / unimplemented) "Falling back to memory cache" uyarısını
// günlüğe yazıp bellek önbelleğiyle sürer. Bu yüzden (1) onLog ile Firestore'un bu uyarısı dinlenir, (2) açılışta
// yalnızca yerel önbellekten tek belge okunarak (getDocFromCache; ağa gitmez) SDK'nın önbelleği açması beklenir.
// Okuma bittiğinde uyarı görülmediyse kalıcı önbellek bu sekmede açıktır. Bellek kipindeki sekme IndexedDB'ye
// dokunmaz (aksi hâlde sahibi olan sekmenin önbelleğini silerdi).
const CACHE_OWNER_KEY = 'tradelog_fscache_owner';
const CACHE_FALLBACK_RE = /Falling back to memory cache/;
let cacheEnabled = Promise.resolve(false); // bu sekmede kalıcı önbellek açık mı
let cacheResetting = null;
let cacheFallback = null; // açık Firestore örneği için görülen geri düşme uyarısı
let firebaseApp = null;
let authProvider = null;
let authSdk = null;   // yüklenmiş firebase-sdk-auth.js (app + auth)
let fs = null;        // yüklenmiş firebase-sdk-firestore.js
let authLoading = null, fsLoading = null;
let authSettled = null, settleAuth = null; // ilk onAuthStateChanged geldi mi (oturum durumu biliniyor)
function cacheOwner() { try { return localStorage.getItem(CACHE_OWNER_KEY); } catch (e) { return null; } }
// @firebase/logger kullanıcı işleyicisini yalnızca o an var olan günlükçülere bağlar: Firestore parçası yüklendikten
// SONRA çağrılır (Kart 3.2a'da Firestore statik olduğu için cloudInit'te çağrılıyordu).
function watchCacheFallback() {
  fs.onLog(({ type, message }) => {
    if (type === '@firebase/firestore' && CACHE_FALLBACK_RE.test(message)) cacheFallback = message;
  }, { level: 'warn' });
}
function cloudOpenDb() {
  cacheFallback = null;
  const db = cloud.db = fs.initializeFirestore(firebaseApp, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentSingleTabManager() }),
  });
  cacheEnabled = fs.getDocFromCache(fs.doc(db, 'users', 'tradelog-onbellek-yoklama', 'trades', '0'))
    .catch(() => null) // önbellekte yok (beklenen) ya da okunamadı: karar yine uyarıya göre
    .then(() => {
      if (cloud.db !== db || !cacheFallback) return cloud.db === db;
      // failed-precondition: başka sekmede açık; unimplemented: tarayıcı desteklemiyor → bellek önbelleği
      const m = /code=([\w-]+)/.exec(cacheFallback);
      console.info('[cloud] kalıcı önbellek kapalı:', m ? m[1] : cacheFallback);
      return false;
    });
}
// Bu sekme kalıcı önbelleğin sahibiyse önbelleği siler ve Firestore'u yeniden açar.
function cloudResetCache() {
  if (cacheResetting) return cacheResetting;
  cacheResetting = (async () => {
    if (fsLoading) await fsLoading;    // Firestore parçası hâlâ yükleniyorsa (A3-15) önce o
    if (!(await cacheEnabled)) return; // bellek kipindeki sekme IndexedDB'ye dokunmaz
    if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
    const db = cloud.db;
    try {
      await fs.terminate(db);
      await fs.clearIndexedDbPersistence(db);
      try { localStorage.removeItem(CACHE_OWNER_KEY); } catch (e) {}
    } catch (e) {
      console.warn('[cloud] önbellek silinemedi', e);
    }
    cloudOpenDb();
  })().finally(() => { cacheResetting = null; });
  return cacheResetting;
}
async function cloudPrepareCache(uid) {
  if (!(await ensureFirestore())) return;
  if (cacheResetting) await cacheResetting;
  if (!(await cacheEnabled)) return;
  const owner = cacheOwner();
  if (owner && owner !== uid) await cloudResetCache();
  if (await cacheEnabled) try { localStorage.setItem(CACHE_OWNER_KEY, uid); } catch (e) {}
}

// ── A3-15: tembel yükleme ──
// Firestore parçası; ilk çağrı yükler ve kalıcı önbelleği açar (Kart 7a/3.2a: cloudOpenDb). true: hazır.
// Yüklenemezse (ör. ilk ziyarette çevrimdışı) false; bir sonraki çağrı yeniden dener.
function ensureFirestore() {
  if (fs) return Promise.resolve(true);
  if (!fsLoading) {
    fsLoading = loadFirestoreSdk().then(m => {
      fs = m;
      watchCacheFallback();
      cloudOpenDb();
      return true;
    }).catch(e => {
      console.error('[cloud] Firestore yüklenemedi', e);
      return false;
    }).finally(() => { fsLoading = null; });
  }
  return fsLoading;
}

// Auth parçası; yükler, Auth'u kurar ve İLK oturum durumu bilinince (onAuthStateChanged ilk çağrısı) true döner.
// Yüklenemezse false (☁ GİRİŞ "Bulut servisi yüklenemedi" der); bir sonraki çağrı yeniden dener.
export function cloudEnsureAuth() {
  if (!sdkAvailable) return Promise.resolve(false);
  if (cloud.auth) return authSettled;
  if (!authLoading) {
    authLoading = loadAuthSdk().then(m => {
      authSdk = m;
      startAuth();
      return authSettled;
    }).catch(e => {
      console.error('[cloud] init failed', e);
      return false;
    }).finally(() => { authLoading = null; });
  }
  return authLoading;
}

// Bir sonraki girişte (ya da oturum açıksa ilk oturum durumunda) bir kez çağrılır (Kart 3.4: web silme bağlantısı).
const userWaiters = [];
export function whenSignedIn(cb) { userWaiters.push(cb); }

// ── AUTH ──
export function cloudInit() {
  if (!sdkAvailable) { console.warn('[cloud] Firebase SDK not loaded'); return; }
  window.addEventListener('online', () => { if (cloud.user && !cloud.deleting) { setSyncStatus('syncing'); cloudSchedulePush(); } });
  window.addEventListener('offline', () => { if (cloud.user && !cloud.deleting) setSyncStatus('offline'); });
  // Kayıtlı oturum (ya da silinmeyi bekleyen önceki oturum önbelleği) varsa Auth hemen yüklenir; yoksa ilk boyamadan
  // sonra, tarayıcı boşta kalınca (girişsiz kullanıcının ilk yükünde Firebase kodu yok). ☁ GİRİŞ'e dokunmak
  // yüklemeyi öne çeker: Google açılır penceresi kullanıcı hareketinin içinde açılabilsin.
  const now = () => { cloudEnsureAuth(); };
  const btn = document.getElementById('sync-btn');
  if (btn) for (const ev of ['pointerdown', 'focus', 'mouseenter']) btn.addEventListener(ev, now, { once: true, passive: true });
  if (cacheOwner()) { now(); return; }
  hasPersistedSession(firebaseConfig.apiKey).then(has => {
    if (has) now();
    else if (typeof requestIdleCallback === 'function') requestIdleCallback(now, { timeout: 3000 });
    else setTimeout(now, 1500);
  }, now);
}

function startAuth() {
  try {
    firebaseApp = authSdk.initializeApp(firebaseConfig);
    authProvider = getAuthProvider(authSdk);
    cloud.auth = authProvider.createAuth(firebaseApp);
  } catch (e) { console.error('[cloud] init failed', e); authSettled = Promise.resolve(false); return; }
  authSettled = new Promise(r => { settleAuth = r; });

  authProvider.completePendingSignIn(cloud.auth).catch(e => console.warn('[cloud] redirect result', e));
  authSdk.onAuthStateChanged(cloud.auth, user => {
    if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
    cloud.user = user || null;
    cloud.initialSynced = false;
    cloud.deleting = false;
    if (user) {
      document.getElementById('sync-menu-user').textContent = user.email || user.displayName || '';
      cloudLoadSynced();
      cloudFit = readFit(user.uid);
      cloudDropForeign(user.uid);
      // A2-18: önbellek başka hesaba aitse önce silinir; abonelik ondan sonra açılır
      const uid = user.uid;
      // Kart 3.4: bu hesapta yarım kalmış bir hesap silme varsa senkron başlamaz (silinen belgeler geri yüklenmesin,
      // yerel kopya "başka cihazda silindi" sanılıp silinmesin); kullanıcı menüden devam eder ya da vazgeçer.
      if (accountDeletionPending(uid)) cloud.deleting = true;
      userWaiters.splice(0).forEach(cb => { try { cb(user); } catch (e) { console.error('[cloud] whenSignedIn', e); } });
      cloudPrepareCache(uid).then(() => {
        if (cloud.user && cloud.user.uid === uid && !cloud.unsub && !cloud.deleting && fs) cloudSubscribe();
      });
    } else {
      document.getElementById('sync-menu').style.display = 'none';
      // Oturum başka yerden (ör. diğer sekme) kapandıysa da bu cihazdaki Firestore önbelleği silinir
      // (A3-15: Firestore parçası henüz yüklenmediyse önce yüklenir)
      if (cacheOwner()) ensureFirestore().then(ok => { if (ok && !cloud.user) cloudResetCache(); });
    }
    setSyncStatus(user ? (cloud.deleting ? 'deleting' : navigator.onLine ? 'syncing' : 'offline') : 'off');
    if (settleAuth) { settleAuth(true); settleAuth = null; }
  });
}

// Popup (web) → açılamazsa redirect; yerelde şimdilik anlaşılır bir mesaj (bkz. auth-provider.js).
export function cloudSignIn() {
  if (!authProvider) return; // Auth yüklenmedi (cloudEnsureAuth false; çağıran zaten uyarır)
  authProvider.signIn(cloud.auth).then(({ redirected }) => {
    if (!redirected) showToast('✓ Giriş yapıldı — senkronize ediliyor');
  }).catch(e => {
    if (e.code === NATIVE_SIGN_IN_UNAVAILABLE) {
      console.info('[cloud] sign-in: yerel giriş henüz bağlı değil');
      showToast(signInErrorMessage(e), 'err');
    } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      console.error('[cloud] sign-in', e);
      showToast(signInErrorMessage(e), 'err');
    }
  });
}

// G-40: giriş hatasını anlaşılır Türkçe metne çevirir. İnternet yokken gerçek SDK 'auth/network-request-failed'
// ya da (Google betiği yüklenemeyince) 'auth/internal-error' döner. Bilinmeyen hatalarda kod parantez içinde kalır.
export function signInErrorMessage(e) {
  const code = (e && (e.code || e.message)) || 'bilinmeyen hata';
  if (code === NATIVE_SIGN_IN_UNAVAILABLE) return '📱 Uygulama içinden Google girişi henüz hazır değil. Kayıtların bu cihazda saklanıyor; yedek için ⇅ YEDEK menüsünü kullanabilirsin.';
  if (!navigator.onLine || code === 'auth/network-request-failed') return '⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.';
  if (code === 'auth/internal-error') return '⚠️ Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.';
  if (code === 'auth/too-many-requests') return '⚠️ Çok fazla giriş denemesi. Biraz bekleyip tekrar dene.';
  return `⚠️ Giriş yapılamadı. Tekrar dene. (${code})`;
}

// Yerel görünümü boşalt (hesap verisi kendi bulutunda durur). Eski tradelog_v3 de silinir;
// yoksa IndexedDB boşken initStorage onu geri yükler ve bir sonraki hesaba gider.
export function cloudClearLocalView() {
  setTrades([]);
  try { localStorage.removeItem('tradelog_v3'); } catch (e) {}
  saveData();
  renderTradeList(); updateStats();
  if (document.getElementById('page-analytics')?.classList.contains('active')) updateAnalytics();
  if (document.getElementById('page-review')?.classList.contains('active')) renderReview();
}

export async function cloudSignOut() {
  if (!confirm('Çıkış yapılsın mı?\nVerilerin hesabında kalır; bu cihazdaki görünüm temizlenir, tekrar girince geri gelir.')) return;
  const uid = cloud.user.uid;
  // Önce bekleyen değişiklikleri bu hesabın kendi bulutuna gönder (en çok ~8 sn)
  clearTimeout(cloud.pushTimer);
  if (cloud.initialSynced && navigator.onLine) {
    cloudPush();
    for (let i = 0; i < 80 && cloud.pushing; i++) await new Promise(r => setTimeout(r, 100));
  }
  const unsent = trades.filter(t => !isSynced(t)).length;
  if (unsent) {
    if (!confirm(`⚠️ ${unsent} işlem buluta henüz gönderilemedi (çevrimdışı olabilirsin).\nÇıkışta bu cihazdaki kopyaları temizlenir.\n\nTamam: önce JSON yedeği indir, sonra çıkış yap\nİptal: çıkışı iptal et`)) return;
    downloadJsonBackup();
  }
  await authProvider.signOut(cloud.auth);
  if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
  cloud.user = null; cloud.initialSynced = false; clearTimeout(cloud.pushTimer);
  await cloudResetCache(); // A2-18: bu hesabın Firestore önbelleği cihazdan silinir
  // Haritayı da sil: kalırsa aynı hesapla dönüşte bulut kayıtları "burada silinmiş" sanılıp buluttan silinir
  try { localStorage.removeItem('tradelog_sync_' + uid); } catch (e) {}
  try { localStorage.removeItem(cloudFitKey(uid)); } catch (e) {}
  cloudFit = {};
  cloudClearLocalView();
  showToast('Çıkış yapıldı');
}

// Yerelde, başka bir hesabın senkron haritasında (tradelog_sync_{uid}) bulunan işlemler o hesaba aittir:
// bu hesaba yüklenmez, görünümden kaldırılır. Haritası olmayan (hesapsız) işlemler eskisi gibi taşınır.
function cloudDropForeign(uid) {
  const maps = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('tradelog_sync_') && k !== 'tradelog_sync_' + uid) {
      try { maps.push({ k, m: JSON.parse(localStorage.getItem(k) || '{}'), f: readFit(k.slice('tradelog_sync_'.length)) }); } catch (e) {}
    }
  }
  const foreign = trades.filter(t => cloud.synced[String(t.id)] === undefined && maps.some(o => o.m[String(t.id)] !== undefined));
  if (!foreign.length) return;
  const unsent = foreign.filter(t => !maps.some(o => matchesCloud(t, o.m, o.f))).length;
  if (unsent && confirm(`⚠️ Bu cihazda başka bir hesaba ait ${foreign.length} işlem var; ${unsent} tanesinde o hesaba gönderilmemiş değişiklik olabilir.\nBu hesaba yüklenmeyecek ve görünümden kaldırılacak (o hesapla girince geri gelir).\n\nKaldırmadan önce JSON yedeği indirilsin mi?`)) downloadJsonBackup();
  const ids = new Set(foreign.map(t => String(t.id)));
  // Sahip hesabın haritasından da çıkar: o hesapla dönüşte buluttan yeniden indirilsin, silinmesin
  maps.forEach(o => {
    let ch = false;
    ids.forEach(id => { if (o.m[id] !== undefined) { delete o.m[id]; ch = true; } });
    if (ch) try { localStorage.setItem(o.k, JSON.stringify(o.m)); } catch (e) {}
    // G-17 fit haritası da (tradelog_fit_{sahip}) aynı işlemlerden temizlenir; senkron girdisi silinen
    // işlemin fit girdisi zaten geçersizdir (c ≠ synced), ama artık diskte de kalmaz
    let fch = false;
    ids.forEach(id => { if (o.f[id] !== undefined) { delete o.f[id]; fch = true; } });
    if (fch) {
      const fk = cloudFitKey(o.k.slice('tradelog_sync_'.length));
      try { if (Object.keys(o.f).length) localStorage.setItem(fk, JSON.stringify(o.f)); else localStorage.removeItem(fk); } catch (e) {}
    }
  });
  setTrades(trades.filter(t => !ids.has(String(t.id))));
  try { localStorage.removeItem('tradelog_v3'); } catch (e) {}
  saveData();
  renderTradeList(); updateStats();
  showToast(`Başka hesaba ait ${foreign.length} işlem bu hesaba yüklenmedi`);
}

// ── PULL: cloud → local ──
function cloudSubscribe() {
  // A2-18: includeMetadataChanges:true — kalıcı önbellekle ilk anlık görüntü önbellekten (fromCache:true)
  // gelir; sunucuda değişiklik yoksa sunucu teyidi yalnızca meta değişikliğidir ve false ile HİÇ teslim
  // edilmez (SDK QueryListener) → initialSynced hiç true olmaz, gönderim başlamazdı. docChanges() meta
  // değişikliklerini yine dışarıda bırakır; yalnız-meta anlık görüntüler, ilk sunucu teyidi dışında,
  // eskisi gibi yok sayılır.
  cloud.unsub = fs.onSnapshot(tradesCol(), { includeMetadataChanges: true }, snap => {
    let changed = false;
    const changes = snap.docChanges();
    if (!changes.length && (cloud.initialSynced || snap.metadata.fromCache)) return;

    changes.forEach(ch => {
      const id = ch.doc.id;
      const idx = trades.findIndex(t => String(t.id) === id);

      if (ch.type === 'removed') {
        if (idx >= 0 && isSynced(trades[idx])) { trades.splice(idx, 1); changed = true; }
        delete cloud.synced[id];
        return;
      }
      if (ch.doc.metadata.hasPendingWrites) return; // our own write echo

      const d = ch.doc.data();
      if (!d || typeof d.data !== 'string') return;
      const rh = cyrb53(d.data);

      if (idx >= 0) {
        const lh = tradeHash(trades[idx]);
        if (lh === rh) { cloud.synced[id] = rh; return; }
        // G-17: bulutta bizim küçültülmüş kopyamız duruyor ve yerel orijinal o gönderimden beri değişmedi → yerel kalır
        if (rh === cloud.synced[id] && isSynced(trades[idx], lh)) return;
        const localDirty = !isSynced(trades[idx], lh);
        if (localDirty && (trades[idx]._u || 0) > (d.u || 0)) return; // local is newer; push will win
        trades[idx] = JSON.parse(d.data);
        cloud.synced[id] = rh; changed = true;
      } else {
        // Known version but missing locally → deleted here, deletion pending push
        if (cloud.synced[id] === rh) return;
        const t = JSON.parse(d.data);
        const pos = trades.findIndex(x => Number(x.id) < Number(t.id)); // keep newest-first order
        if (pos === -1) trades.push(t); else trades.splice(pos, 0, t);
        cloud.synced[id] = rh; changed = true;
      }
    });

    // First server snapshot: detect trades deleted on other devices while this one was away
    if (!cloud.initialSynced && !snap.metadata.fromCache) {
      const remoteIds = new Set(snap.docs.map(d => d.id));
      for (let i = trades.length - 1; i >= 0; i--) {
        const id = String(trades[i].id);
        if (!remoteIds.has(id) && cloud.synced[id] !== undefined) {
          if (isSynced(trades[i])) { trades.splice(i, 1); changed = true; }
          delete cloud.synced[id];
        }
      }
      Object.keys(cloud.synced).forEach(id => { if (!remoteIds.has(id)) delete cloud.synced[id]; });
      cloud.initialSynced = true;
    }

    cloudSaveSynced();
    if (changed) {
      dbSaveTrades(trades).catch(err => console.error('[cloud] local save', err));
      renderTradeList(); updateStats();
      if (document.getElementById('page-analytics')?.classList.contains('active')) updateAnalytics();
      if (document.getElementById('page-review')?.classList.contains('active')) renderReview();
    }
    if (cloud.initialSynced) cloudPush();
  }, err => {
    console.error('[cloud] snapshot', err);
    setSyncStatus('error');
    showToast('⚠️ Bulut okunamadı: ' + (err.code || err.message), 'err');
  });
}

// ── PUSH: local → cloud ──
function cloudSchedulePush() {
  if (!cloud.user || cloud.deleting) return;
  clearTimeout(cloud.pushTimer);
  cloud.pushTimer = setTimeout(cloudPush, 1200);
}
// saveData() bunu requestCloudPush() ile çağırır (bkz. sync/push-hook.js).
registerCloudPush(cloudSchedulePush);

export function cloudSyncNow() {
  if (!cloud.user || cloud.deleting) return;
  setSyncStatus(navigator.onLine ? 'syncing' : 'offline'); // A2-24
  cloudPush();
}
async function fitTradeForCloud(t) {
  const steps = [[1280, 0.6], [1024, 0.55], [800, 0.5], [640, 0.45]];
  for (const [dim, q] of steps) {
    if (new TextEncoder().encode(JSON.stringify(t)).length <= CLOUD_MAX_BYTES) return true;
    for (const k of ['screenshot', 'closeScreenshot']) {
      if (typeof t[k] === 'string' && t[k].startsWith('data:image')) t[k] = await shrinkImage(t[k], dim, q);
    }
  }
  return new TextEncoder().encode(JSON.stringify(t)).length <= CLOUD_MAX_BYTES;
}

async function cloudPush() {
  if (!cloud.user || !cloud.initialSynced || cloud.deleting || !fs) return;
  if (cloud.pushing) { cloud.pushAgain = true; return; }
  cloud.pushing = true;
  const col = tradesCol();
  let localModified = false, failed = false;

  try {
    const localIds = new Set();
    const jobs = [];
    for (const t of trades) {
      const id = String(t.id);
      localIds.add(id);
      if (isSynced(t)) continue;
      jobs.push(async () => {
        t._u = Date.now(); localModified = true;
        // G-17: küçültme yerel nesneye değil, buluta gidecek kopyaya uygulanır
        const localStr = JSON.stringify(t);
        const out = JSON.parse(localStr);
        if (!(await fitTradeForCloud(out))) { console.warn('[cloud] trade too large, skipped', id); failed = true; return; }
        const str = JSON.stringify(out);
        await fs.setDoc(fs.doc(col, id), { data: str, u: out._u });
        const ch = cyrb53(str);
        cloud.synced[id] = ch;
        if (str !== localStr) cloudFit[id] = { l: cyrb53(localStr), c: ch }; else delete cloudFit[id];
        cloudSaveSynced();
      });
    }
    Object.keys(cloud.synced).forEach(id => {
      if (!localIds.has(id)) jobs.push(async () => {
        await fs.deleteDoc(fs.doc(col, id));
        delete cloud.synced[id];
        cloudSaveSynced();
      });
    });

    if (jobs.length) {
      setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
      // run 4 at a time
      let i = 0;
      const worker = async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch (e) { failed = true; console.error('[cloud] write', e); } } };
      await Promise.all([worker(), worker(), worker(), worker()]);
    }
    if (localModified) await dbSaveTrades(trades).catch(() => {});
    // A2-24 / G-37 (Kart 6): çevrimdışıyken gönderilecek iş yoksa (ya da iş yalnızca yerel önbelleğe
    // yazıldıysa) "✓ Senkronize" denmez; durum 'offline' kalır. Bağlanınca 'online' olayı yeniden gönderir.
    setSyncStatus(failed ? 'error' : navigator.onLine ? 'ok' : 'offline');
  } finally {
    cloud.pushing = false;
    if (cloud.pushAgain) { cloud.pushAgain = false; cloudPush(); }
  }
}

// ── Kart 3.4: hesap silme için iç yüzey (sync/account-delete.js kullanır) ──
// Yarım kalan silmenin işareti: tradelog_acctdel_{uid} = { at, step }. YENİ bir anahtar (mevcut anahtarlara
// dokunulmaz; 'tradelog_sync_' önekiyle başlamaz → cloudDropForeign onu senkron haritası sanmaz). İşaret
// varken o hesapta senkron (abonelik + gönderim) çalışmaz; silme tamamlanınca ya da kullanıcı vazgeçince silinir.
const ACCT_DEL_PREFIX = 'tradelog_acctdel_';
export function accountDeletionPending(uid) {
  try { return !!localStorage.getItem(ACCT_DEL_PREFIX + uid); } catch (e) { return false; }
}
export const cloudAccount = {
  get authSdk() { return authSdk; },
  get fs() { return fs; },
  get provider() { return authProvider; },
  ensureFirestore,
  /** Gönderim sürüyorsa bitmesini bekler (en çok ~8 sn), sonra senkronu durdurur. */
  async pauseSync() {
    cloud.deleting = true;
    clearTimeout(cloud.pushTimer);
    for (let i = 0; i < 80 && cloud.pushing; i++) await new Promise(r => setTimeout(r, 100));
    if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
    setSyncStatus('deleting');
  },
  markDeletion(uid, step) {
    try { localStorage.setItem(ACCT_DEL_PREFIX + uid, JSON.stringify({ at: Date.now(), step })); } catch (e) {}
  },
  /** Silmeden vazgeç: işaret silinir, senkron haritası sıfırlanır (bulutta silinmiş belgeler yerelden geri
   *  yüklenir, yerel kopya silinmez), abonelik yeniden açılır. */
  abandonDeletion(uid) {
    try { localStorage.removeItem(ACCT_DEL_PREFIX + uid); } catch (e) {}
    if (!cloud.user || cloud.user.uid !== uid) return;
    cloud.synced = {}; cloudFit = {};
    cloudSaveSynced();
    cloud.deleting = false;
    cloud.initialSynced = false;
    if (!cloud.unsub && fs) cloudSubscribe();
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
  },
  /** Auth kullanıcısı silindikten sonra: o hesabın yerel izleri (senkron/fit haritası, işaret, Firestore önbelleği);
   *  keepLocal false ise bu cihazdaki işlemler de. */
  async finishLocal(uid, { keepLocal }) {
    for (const k of ['tradelog_sync_' + uid, cloudFitKey(uid), ACCT_DEL_PREFIX + uid]) {
      try { localStorage.removeItem(k); } catch (e) {}
    }
    if (cloud.unsub) { cloud.unsub(); cloud.unsub = null; }
    cloud.user = null; cloud.initialSynced = false; cloud.synced = {}; cloudFit = {};
    clearTimeout(cloud.pushTimer);
    await cloudResetCache();
    cloud.deleting = false;
    if (!keepLocal) cloudClearLocalView(); // saveData() tradelog_v3_backup'ı da boş listeyle yazar
    setSyncStatus('off');
  },
};
