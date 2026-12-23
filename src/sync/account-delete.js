// TradeLog — Hesap silme mantığı (Aşama 3, Kart 3.4). Pencere: ui/account-delete-dialog.js (ilk kullanımda
// dinamik import; bu modül de onunla birlikte yüklenir).
//
// Sıra (asama1-firebase-denetimi.md §6.3: önce veri, sonra Auth hesabı — Auth önce silinirse kurallar sahipliği
// doğrulayamaz, veri sahipsiz kalır):
//   0. Ön koşul: çevrimiçi, Firestore parçası yüklü. Son giriş RECENT_LOGIN_MS'ten eskiyse yeniden kimlik doğrulama
//      (veri silinmeden ÖNCE; aksi hâlde deleteUser auth/requires-recent-login verip yarım bırakırdı).
//   1. users/{uid}/trades sunucudan listelenir (getDocsFromServer; önbellekten değil). Buraya kadar hiçbir şey
//      değişmez; hata/iptal → "hiçbir şey silinmedi".
//   2. İstenirse JSON yedek: bu cihazdaki işlemler + yalnızca bulutta olanlar (aynı biçim, json-backup.js).
//   3. Senkron durdurulur, tradelog_acctdel_{uid} işareti yazılır (yarım kalırsa yeniden açılışta senkron başlamaz).
//   4. Belgeler writeBatch ile BATCH_LIMIT (500, Firestore toplu yazma sınırı) parçalık gruplarda silinir; liste boşalana
//      kadar yeniden okunur (başka cihazın araya giren yazmaları da silinir).
//   5. users/{uid} belgesi varsa silinir (uygulama yazmıyor; okuma izni yoksa atlanır, günlüğe yazılır — K7).
//   6. Sağlayıcı jeton iptali kancası (Apple, Aşama 5 yer tutucu) → deleteUser. auth/requires-recent-login gelirse
//      yeniden kimlik doğrulama istenir ve deleteUser bir kez daha denenir.
//   7. Yerel temizlik: tradelog_sync_{uid}, tradelog_fit_{uid}, işaret, Firestore önbelleği; kullanıcı seçtiyse bu
//      cihazdaki işlemler de.
// Yarım kalma: her adım tekrar edilebilir (silinmiş belgeyi yeniden silmek, olmayan belgeyi silmek hatasızdır).
// Bekleyen bir toplu yazma ağ gelince yine uygulanabilir; yeniden deneme listeyi baştan okur → tutarlı.
import { cloud, trades } from '../state/store.js';
import { cloudAccount, accountDeletionPending } from './firebase.js';
import { revokeProviderTokens } from './auth-provider.js';
import { downloadJsonBackup } from '../features/export/json-backup.js';

export const BATCH_LIMIT = 500;
export const RECENT_LOGIN_MS = 5 * 60 * 1000; // [Doğrulanamadı] Firebase'in "yakın tarihli giriş" eşiği belgelenmemiş; ~5 dk varsayımı
export const STEP_TIMEOUT_MS = 20000;
const MAX_ROUNDS = 10;

export class DeletionError extends Error {
  constructor(kind, message, { partial = false, cause = null } = {}) {
    super(message);
    this.kind = kind;       // offline | network | timeout | backup | reauth-cancelled | reauth-failed | permission | unknown
    this.partial = partial; // true: bulutta bir şeyler silinmiş olabilir (işaret duruyor, TEKRAR DENE)
    this.cause = cause;
  }
}

const NOTHING = 'Hiçbir şey silinmedi.';
const PARTIAL = 'Silme yarım kaldı: bu cihazdaki kayıtların duruyor, senkron durduruldu. Bağlantı gelince TEKRAR DENE ile kaldığı yerden sürer.';

function describe(e, partial) {
  const code = (e && e.code) || '';
  const tail = partial ? PARTIAL : NOTHING;
  if (!navigator.onLine || code === 'unavailable' || code === 'auth/network-request-failed') {
    return new DeletionError('network', `⚠️ Sunucuya ulaşılamadı. ${tail}`, { partial, cause: e });
  }
  if (code === 'deadline') return new DeletionError('timeout', `⚠️ Sunucu yanıt vermedi (bağlantı kesilmiş olabilir). ${tail}`, { partial, cause: e });
  if (code === 'permission-denied') return new DeletionError('permission', `⚠️ Sunucu silme izni vermedi (permission-denied). ${tail}`, { partial, cause: e });
  return new DeletionError('unknown', `⚠️ Beklenmeyen hata (${code || (e && e.message) || e}). ${tail}`, { partial, cause: e });
}

function withTimeout(p, ms = STEP_TIMEOUT_MS) {
  let t;
  return Promise.race([
    p,
    new Promise((_, rej) => { t = setTimeout(() => { const e = new Error('deadline'); e.code = 'deadline'; rej(e); }, ms); }),
  ]).finally(() => clearTimeout(t));
}

/** Son giriş yeterince yakın değilse true (yeniden kimlik doğrulama veri silinmeden önce istenir). */
export function needsRecentLogin(user, now = Date.now()) {
  const t = Date.parse(user && user.metadata && user.metadata.lastSignInTime);
  return !(t && now - t >= 0 && now - t < RECENT_LOGIN_MS);
}

/** Yeniden kimlik doğrulama (popup). Hata kodları çağırana Türkçe metinle döner. */
export async function reauthenticate() {
  const user = (cloud.auth && cloud.auth.currentUser) || cloud.user;
  try {
    await cloudAccount.provider.reauthenticate(user);
    return { ok: true };
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return { ok: false, cancelled: true, message: 'Yeniden giriş iptal edildi.' };
    if (code === 'auth/user-mismatch') return { ok: false, message: '⚠️ Farklı bir Google hesabı seçildi. Silinecek hesapla (' + (user && user.email || '') + ') giriş yap.' };
    if (code === 'auth/popup-blocked') return { ok: false, message: '⚠️ Açılır pencere engellendi. Tarayıcıda bu siteye izin verip tekrar dene.' };
    if (code === 'auth/network-request-failed' || !navigator.onLine) return { ok: false, message: '⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.' };
    if (code === 'tradelog/native-sign-in-unavailable') return { ok: false, message: '📱 Uygulama içinden yeniden giriş henüz hazır değil. Hesabını web sitesindeki "Hesabımı sil" sayfasından silebilirsin.' };
    return { ok: false, message: `⚠️ Yeniden giriş yapılamadı (${code || e}).` };
  }
}

const tradesColRef = uid => cloudAccount.fs.collection(cloud.db, 'users', uid, 'trades');

/** users/{uid}/trades — SUNUCUDAN (önbellek değil). [{id, data:{data,u}}] */
export async function listCloudTrades(uid) {
  const snap = await withTimeout(cloudAccount.fs.getDocsFromServer(tradesColRef(uid)));
  return snap.docs.map(d => ({ id: d.id, data: d.data() }));
}

/** Yedek listesi: bu cihazdaki işlemler (yerelde bekleyen değişiklikler dahil) + yalnızca bulutta olanlar. */
export function backupList(local, cloudDocs) {
  const ids = new Set(local.map(t => String(t.id)));
  const extra = [];
  for (const d of cloudDocs) {
    if (ids.has(d.id) || !d.data || typeof d.data.data !== 'string') continue;
    try { extra.push(JSON.parse(d.data.data)); } catch (e) { /* bozuk belge yedeğe girmez */ }
  }
  return [...local, ...extra].sort((a, b) => Number(b.id) - Number(a.id));
}

// Bekleyen yazmalar (önceki yarım denemenin kuyrukta kalan toplu silmesi ya da senkronun gönderemediği işlemler)
// sunucuya ulaşana kadar beklenir. ÖNEMLİ (emülatörde bulundu, rapor §5 S5): Firestore, sunucudan okunan sorgu
// sonucunun üstüne yerel bekleyen yazmaları uygular; kuyrukta bekleyen bir silme, sunucuda duran belgeyi
// getDocsFromServer sonucunda "yok" gösterir. Bu bekleme olmadan liste boş görünüp Auth silinebilir ve veri
// sahipsiz kalırdı.
export function flushPendingWrites() {
  return withTimeout(cloudAccount.fs.waitForPendingWrites(cloud.db));
}

/** Belgeleri BATCH_LIMIT'lik toplu yazmalarla siler; liste boşalana kadar yeniden okur. Silinen belge sayısı. */
export async function deleteCloudTrades(uid, onProgress = () => {}) {
  const fs = cloudAccount.fs;
  let deleted = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    await flushPendingWrites();
    const docs = await listCloudTrades(uid);
    if (!docs.length) return deleted;
    for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
      const batch = fs.writeBatch(cloud.db);
      const part = docs.slice(i, i + BATCH_LIMIT);
      part.forEach(d => batch.delete(fs.doc(cloud.db, 'users', uid, 'trades', d.id)));
      await withTimeout(batch.commit());
      deleted += part.length;
      onProgress(deleted, docs.length);
    }
  }
  const e = new Error('liste boşalmadı'); e.code = 'aborted';
  throw e;
}

/** users/{uid} belgesi varsa siler. true: silindi, false: yoktu, null: okuma izni yok (atlandı). */
export async function deleteUserDoc(uid) {
  const fs = cloudAccount.fs;
  const ref = fs.doc(cloud.db, 'users', uid);
  let snap;
  try { snap = await withTimeout(fs.getDocFromServer(ref)); } catch (e) {
    if (e && e.code === 'permission-denied') { console.info('[hesap-silme] users/{uid} okunamadı (izin yok), atlandı'); return null; }
    throw e;
  }
  if (!snap.exists()) return false;
  const batch = fs.writeBatch(cloud.db);
  batch.delete(ref);
  await withTimeout(batch.commit());
  return true;
}

/**
 * Tam akış. opts: { backup: bool, keepLocal: bool }
 * hooks: { status(msg), reauth(reasonMsg) → Promise<boolean> (kullanıcı yeniden giriş yaptıysa true; iptal → false) }
 * Dönüş: { done: true, deleted, userDoc } | { cancelled: true }  — hata: DeletionError
 */
export async function runAccountDeletion(opts, hooks) {
  const status = hooks.status || (() => {});
  const user = cloud.user;
  if (!user) throw new DeletionError('unknown', '⚠️ Oturum kapalı. ' + NOTHING);
  const uid = user.uid;
  const resumed = accountDeletionPending(uid);
  if (!navigator.onLine) throw new DeletionError('offline', '⚠️ İnternet bağlantısı yok; hesap silmek için bağlantı gerekli. ' + (resumed ? PARTIAL : NOTHING), { partial: resumed });
  if (!(await cloudAccount.ensureFirestore())) throw new DeletionError('network', '⚠️ Bulut servisi yüklenemedi. ' + (resumed ? PARTIAL : NOTHING), { partial: resumed });

  // 0. Yakın tarihli giriş (veri silinmeden önce). metadata Auth'un güncel kullanıcı nesnesinden okunur.
  if (needsRecentLogin((cloud.auth && cloud.auth.currentUser) || user)) {
    status('Güvenlik için yeniden giriş gerekiyor…');
    if (!(await hooks.reauth('Güvenlik için, silmeden önce Google hesabınla yeniden giriş yapman gerekiyor.'))) {
      return { cancelled: true };
    }
  }
  if (!cloud.user || cloud.user.uid !== uid) throw new DeletionError('unknown', '⚠️ Oturum değişti. ' + NOTHING);

  // 1. Liste (sunucudan)
  status('Bulut verilerin okunuyor…');
  let docs;
  try { docs = await listCloudTrades(uid); } catch (e) { throw describe(e, resumed); }

  // 2. Yedek
  if (opts.backup) {
    status('Yedek hazırlanıyor…');
    const r = await downloadJsonBackup(backupList(trades, docs));
    if (r !== 'downloaded' && r !== 'shared') {
      throw new DeletionError('backup', '⚠️ Yedek kaydedilemedi ya da paylaşım iptal edildi; silme başlamadı. ' + (resumed ? PARTIAL : NOTHING), { partial: resumed });
    }
  }

  // 3. Senkronu durdur + işaret
  await cloudAccount.pauseSync();
  cloudAccount.markDeletion(uid, 'trades');

  // 4. Belgeler
  let deleted = 0, userDoc = null;
  try {
    status(`Bulut verilerin siliniyor… (0/${docs.length})`);
    deleted = await deleteCloudTrades(uid, (n, total) => status(`Bulut verilerin siliniyor… (${n}/${total})`));
    // 5. users/{uid}
    cloudAccount.markDeletion(uid, 'user-doc');
    status('Hesap belgesi siliniyor…');
    userDoc = await deleteUserDoc(uid);
    // Auth silinmeden önce son denetim: kuyruk boş ve sunucuda bu hesabın belgesi kalmadı
    await flushPendingWrites();
    const left = await listCloudTrades(uid);
    if (left.length) { const e = new Error(`${left.length} belge kaldı`); e.code = 'aborted'; throw e; }
  } catch (e) { throw describe(e, true); }

  // 6. Jeton iptali (yer tutucu) + Auth kullanıcısı
  cloudAccount.markDeletion(uid, 'auth');
  status('Hesabın siliniyor…');
  const authUser = () => (cloud.auth && cloud.auth.currentUser) || user;
  await revokeProviderTokens(authUser(), cloud.auth, cloudAccount.authSdk);
  for (let attempt = 0; ; attempt++) {
    try {
      await withTimeout(cloudAccount.authSdk.deleteUser(authUser()));
      break;
    } catch (e) {
      if (e && e.code === 'auth/requires-recent-login' && attempt === 0) {
        status('Güvenlik için yeniden giriş gerekiyor…');
        if (await hooks.reauth('Bulut verilerin silindi. Hesabı silmek için Google hesabınla yeniden giriş yapman gerekiyor.')) continue;
        throw new DeletionError('reauth-cancelled', '⚠️ Bulut verilerin silindi ama hesabın henüz silinmedi: yeniden giriş gerekiyor. ' + PARTIAL, { partial: true, cause: e });
      }
      throw describe(e, true);
    }
  }

  // 7. Yerel temizlik
  status('Bu cihaz temizleniyor…');
  await cloudAccount.finishLocal(uid, { keepLocal: !!opts.keepLocal });
  return { done: true, deleted, userDoc };
}

/** Yarım kalan silmeden vazgeç: senkron yeniden başlar, bulutta silinen kayıtlar bu cihazdan geri yüklenir. */
export function abandonAccountDeletion() {
  if (cloud.user) cloudAccount.abandonDeletion(cloud.user.uid);
}
