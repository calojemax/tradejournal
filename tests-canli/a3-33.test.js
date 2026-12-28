// A3-33 — buluttan istemeden silme (canlı index.html). Playwright + sahte Firebase (mock-firebase.js); gerçek
// Firebase'e bağlanmaz (Firebase alan adlarına istek sayılır, 0 şart).
// Kök neden: bulut anlık görüntüsü işlem getirince senkron haritası (localStorage tradelog_sync_{uid}) hemen, işlemler
// (IndexedDB) sonra yazılıyordu. Sayfa IndexedDB işlemi bitmeden kapanırsa tarayıcı işlemi iptal eder; sonraki açılışta
// "haritada var, yerelde yok" = "burada silinmiş" sanılıp işlem cloudPush ile BULUTTAN siliniyordu. IndexedDB boş/açılamaz
// yüklenirse aynı yoldan haritadaki tüm işlemler silinebiliyordu.
// "Bitmeyen IndexedDB yazması" gerçek Chromium davranışıyla üretilir: tradelog_db/trades 'all' yazmasının işlemi ardışık
// okumalarla açık tutulur (holdTradeSaves); sayfa yenilenince Chromium işlemi iptal eder (tradelog-app
// tests/regression/hesap-gecisi.spec.mjs ile aynı teknik).
// Kullanım: node tests-canli/a3-33.test.js [id-süzgeci]
//   REV=a721ceb node tests-canli/a3-33.test.js   → o git sürümünün index.html'ine karşı (eski sürüm sonuçları)
//   APP_DIR=<dizin> node tests-canli/a3-33.test.js
const fs = require('fs');
const path = require('path');
const { ROOT, serve, checkoutRev, run } = require('./ortak');
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-firebase.js'), 'utf8');
const FIREBASE_HOSTS = /firestore\.googleapis|identitytoolkit|securetoken|firebaseio|firebaseapp/;
let APP;

const mk = (i, sym) => ({
  id: 1766000000000 + i, symbol: sym + i, direction: 'long', date: '2026-12-01', time: '10:00', entry: 100, sl: 95,
  posSize: 1, isOpen: false, outcome: 'win', pnl: 10, exitPrice: 110, strategies: [], entries: [], partialExits: [],
});
const docsFor = (sym, n, base = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => {
  const t = mk(base + i, sym); return [String(t.id), { data: JSON.stringify(t), u: 1766000000000 }];
}));
const USER_A = { uid: 'A', email: 'a@ornek.test' };

async function newPage(browser, { cloud = {}, user = null } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const net = [], errors = [];
  page.on('request', r => { if (FIREBASE_HOSTS.test(r.url())) net.push(r.url()); });
  await page.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
  await page.route(/firebase-(auth|firestore)-compat\.js/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route(/cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ body: '' }));
  page.__dialogs = []; page.__answer = () => true;
  page.on('dialog', d => { page.__dialogs.push(d.message()); page.__answer(d.message()) ? d.accept() : d.dismiss(); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(([cloud, user]) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('__mockfb_store', JSON.stringify(cloud));
      if (user) localStorage.setItem('__mockfb_user', JSON.stringify(user));
      sessionStorage.setItem('seeded', '1');
    }
    // A3-33-4: IndexedDB açılamıyor (ör. WebKit "Connection to Indexed Database server lost", bozuk veritabanı)
    if (sessionStorage.getItem('idbFail')) {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, v) {
        if (name === 'tradelog_db') throw new DOMException('test: IndexedDB açılamıyor', 'UnknownError');
        return open.call(this, name, v);
      };
    }
  }, [cloud, user]);
  await open(page);
  return { ctx, page, net, errors };
}
async function open(page) {
  if (page.url().startsWith('http')) await page.reload(); else await page.goto(APP.base);
  await page.waitForFunction(() => typeof cloud !== 'undefined' && cloud.auth);
  await page.waitForTimeout(150);
}
async function settle(page) {
  await page.waitForFunction(() => !cloud.user || (cloud.initialSynced && !cloud.pushing && cloud.status === 'ok'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1600); // 1.2 sn itme gecikmesi
  await page.waitForFunction(() => !cloud.pushing, null, { timeout: 5000 }).catch(() => {});
}
async function signIn(page, user) {
  await page.evaluate(u => { window.__nextUser = u; cloudSignIn(); }, user);
  await page.waitForFunction(uid => cloud.user && cloud.user.uid === uid, user.uid);
  await settle(page);
}
async function reopen(page) { await open(page); await settle(page); }
/** Bu belgede tradelog_db 'all' yazmaları tamamlanmaz (işlem açık kalır); kaç yazmanın tutulduğunu sayar. */
async function holdTradeSaves(page) {
  await page.evaluate(() => {
    window.__heldSaves = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      const req = put.call(this, value, key);
      if (key === 'all' && this.name === 'trades' && this.transaction.db.name === 'tradelog_db') {
        window.__heldSaves++;
        const st = this;
        const spin = () => { st.count().onsuccess = spin; };
        req.addEventListener('success', spin);
      }
      return req;
    };
  });
}
const readIDB = page => page.evaluate(() => new Promise(res => {
  const r = indexedDB.open('tradelog_db');
  r.onsuccess = () => { try { const g = r.result.transaction('trades').objectStore('trades').get('all'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); } catch (e) { res(null); } };
  r.onerror = () => res(null);
}));
const wipeIDB = page => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('tradelog_db');
  r.onsuccess = () => { const tx = r.result.transaction('trades', 'readwrite'); tx.objectStore('trades').delete('all'); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
  r.onerror = () => rej(r.error);
}));
const writeIDB = (page, arr) => page.evaluate(arr => new Promise((res, rej) => {
  const r = indexedDB.open('tradelog_db');
  r.onsuccess = () => { const tx = r.result.transaction('trades', 'readwrite'); tx.objectStore('trades').put(arr, 'all'); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
  r.onerror = () => rej(r.error);
}), arr);
const mapOf = (page, uid = 'A') => page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), 'tradelog_sync_' + uid);
const cloudSyms = (page, uid = 'A') => page.evaluate(uid => Object.values(__mockfb.cloud(uid)).map(d => JSON.parse(d.data).symbol).sort(), uid);
const localSyms = page => page.evaluate(() => trades.map(t => t.symbol).sort());
const deletes = page => page.evaluate(() => __mockfb.deletes());
async function poll(fn, ok, ms = 6000) { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (ok(v)) return v; await new Promise(r => setTimeout(r, 100)); } return v; }
// Giriş yapılmış, 5 işlem yerelde (IndexedDB) ve haritada kalıcı
async function synced5(browser, extra = {}) {
  const o = await newPage(browser, { cloud: { A: docsFor('AAA', extra.n || 5) }, user: USER_A });
  await settle(o.page);
  const n = extra.n || 5;
  await poll(async () => ((await readIDB(o.page)) || []).length, v => v === n);
  await poll(async () => Object.keys((await mapOf(o.page)) || {}).length, v => v === n);
  return o;
}
const AAA = n => Array.from({ length: n }, (_, i) => 'AAA' + i).sort();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fin = (o, ok, got) => ({ ok: ok && !o.net.length && !o.errors.length, got: got + (o.net.length ? ` FIREBASE İSTEĞİ=${o.net.length}` : '') + (o.errors.length ? ` SAYFA HATASI=${o.errors[0]}` : '') });

const cases = [
  { id: 'A3-33-1', name: 'ilk girişte inen işlemler IndexedDB\'ye yazılamadan yenileme → buluttan silinmez, yeniden iner', fn: async b => {
    const o = await newPage(b, { cloud: { A: docsFor('AAA', 5) } }); const { page } = o;
    await holdTradeSaves(page);
    await signIn(page, USER_A);
    const held = await page.evaluate(() => window.__heldSaves);
    const mapBefore = await mapOf(page);
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    const idb = await poll(async () => ((await readIDB(page)) || []).length, v => v === 5);
    await o.ctx.close();
    return fin(o, held > 0 && !del.length && same(c, AAA(5)) && same(l, AAA(5)) && idb === 5,
      `tutulan yazma=${held} yenileme öncesi harita=${mapBefore ? Object.keys(mapBefore).length : 'yok'} silme=${del.length} bulut=${c.length} yerel=${l.length} idb=${idb}`);
  } },
  { id: 'A3-33-2', name: 'başka cihazdan gelen işlem yerele yazılamadan kapanış → buluttan silinmez; uzakta silinen geri gelmez', fn: async b => {
    const o = await synced5(b); const { page } = o;
    await holdTradeSaves(page);
    const gone = String(mk(0, 'AAA').id), uz = mk(50, 'UZAK');
    await page.evaluate(([gone, uz]) => { __mockfb.remoteSet('A', String(uz.id), { data: JSON.stringify(uz), u: Date.now() }); __mockfb.remoteDelete('A', gone); }, [gone, uz]);
    await poll(() => localSyms(page), v => v.includes('UZAK50') && !v.includes('AAA0'));
    await settle(page);
    const held = await page.evaluate(() => window.__heldSaves);
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    const want = ['AAA1', 'AAA2', 'AAA3', 'AAA4', 'UZAK50'];
    return fin(o, held > 0 && !del.length && same(c, want) && same(l, want),
      `tutulan yazma=${held} silme=${JSON.stringify(del)} bulut=${c} yerel=${l}`);
  } },
  { id: 'A3-33-3', name: 'IndexedDB kaydı kayboldu (harita duruyor, oturum açık) → yenilemede toplu silme yok, işlemler yeniden iner', fn: async b => {
    const o = await synced5(b); const { page } = o;
    await wipeIDB(page);
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    return fin(o, !del.length && same(c, AAA(5)) && same(l, AAA(5)), `silme=${del.length} bulut=${c.length} yerel=${l.length}`);
  } },
  { id: 'A3-33-4', name: 'IndexedDB açılamıyor (yükleme başarısız, harita duruyor) → toplu silme yok, bulut eksiksiz', fn: async b => {
    const o = await synced5(b); const { page } = o;
    await page.evaluate(() => sessionStorage.setItem('idbFail', '1'));
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    const m = await mapOf(page);
    await o.ctx.close();
    return fin(o, !del.length && same(c, AAA(5)) && same(l, AAA(5)), `silme=${del.length} bulut=${c.length} yerel (bellek)=${l.length} harita=${m ? Object.keys(m).length : 'yok'}`);
  } },
  { id: 'A3-33-5', name: 'oturum düşmüş + IndexedDB boş + eski harita duruyor → aynı hesapla yeniden girişte toplu silme yok', fn: async b => {
    const o = await synced5(b); const { page } = o;
    await page.evaluate(() => cloud.auth.signOut()); // uygulama dışı oturum kaybı (çıkış akışı haritayı silmedi)
    await page.waitForFunction(() => !cloud.user);
    await wipeIDB(page);
    await reopen(page);
    await signIn(page, USER_A);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    return fin(o, !del.length && same(c, AAA(5)) && same(l, AAA(5)), `silme=${del.length} bulut=${c.length} yerel=${l.length}`);
  } },
  { id: 'A3-33-6', name: 'açık silme (çevrimiçi) buluttan siliyor', fn: async b => {
    const o = await synced5(b); const { page } = o;
    const id = mk(2, 'AAA').id;
    await page.evaluate(id => deleteTrade({ stopPropagation() {} }, id), id);
    await settle(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    const marks = await page.evaluate(() => localStorage.getItem('tradelog_deleted_A'));
    await reopen(page);
    const c2 = await cloudSyms(page), l2 = await localSyms(page);
    await o.ctx.close();
    const want = ['AAA0', 'AAA1', 'AAA3', 'AAA4'];
    return fin(o, same(del, ['A/' + id]) && same(c, want) && same(l, want) && same(c2, want) && same(l2, want) && marks === null,
      `silme=${JSON.stringify(del)} bulut=${c} yerel=${l} yenileme sonrası bulut=${c2.length} yerel=${l2.length} bekleyen silme anahtarı=${marks}`);
  } },
  { id: 'A3-33-7', name: 'açık silme çevrimdışı + uygulama kapandı → sonraki açılışta buluttan siliniyor, geri gelmiyor', fn: async b => {
    const o = await synced5(b); const { page } = o;
    const id = mk(3, 'AAA').id;
    await page.evaluate(() => { window.__mockOffline = true; });
    await page.evaluate(id => deleteTrade({ stopPropagation() {} }, id), id);
    await page.waitForTimeout(1800); // gönderim başladı, silme onayı gelmiyor
    const before = await cloudSyms(page);
    await reopen(page); // __mockOffline yenilemede kalkar
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    const want = ['AAA0', 'AAA1', 'AAA2', 'AAA4'];
    return fin(o, before.length === 5 && same(c, want) && same(l, want) && del.filter(x => x === 'A/' + id).length >= 1,
      `kapanışta bulut=${before.length} sonra bulut=${c} yerel=${l} silme=${JSON.stringify(del)}`);
  } },
  { id: 'A3-33-8', name: 'başka cihazda silinen işlem bu cihazdan da kalkıyor (açıkken ve kapalıyken), geri yüklenmiyor', fn: async b => {
    const o = await synced5(b); const { page } = o;
    const a = String(mk(1, 'AAA').id), c4 = String(mk(4, 'AAA').id);
    await page.evaluate(a => __mockfb.remoteDelete('A', a), a);
    await poll(() => localSyms(page), v => !v.includes('AAA1'));
    await settle(page);
    // kapalıyken: bulut deposu doğrudan değişir (bu sayfaya olay gitmez), sonra açılış
    await page.evaluate(id => { const s = JSON.parse(localStorage.getItem('__mockfb_store')); delete s.A[id]; localStorage.setItem('__mockfb_store', JSON.stringify(s)); }, c4);
    await reopen(page);
    const l = await localSyms(page), c = await cloudSyms(page), del = await deletes(page);
    await o.ctx.close();
    const want = ['AAA0', 'AAA2', 'AAA3'];
    return fin(o, same(l, want) && same(c, want) && !del.length, `yerel=${l} bulut=${c} bu cihazın silmesi=${del.length}`);
  } },
  { id: 'A3-33-9', name: 'toplu silme koruması: tek seferde 6 bulut silmesi → soruluyor; İptal → buluttan silinmez, geri yüklenir', fn: async b => {
    const o = await synced5(b, { n: 8 }); const { page } = o;
    page.__answer = m => !/buluttan da silinecek/.test(m);
    await page.evaluate(ids => ids.forEach(id => deleteTrade({ stopPropagation() {} }, id)), [0, 1, 2, 3, 4, 5].map(i => mk(i, 'AAA').id));
    await settle(page);
    const asked = page.__dialogs.filter(m => /buluttan da silinecek/.test(m)).length;
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await reopen(page);
    const l2 = await localSyms(page), del2 = await deletes(page);
    await o.ctx.close();
    return fin(o, asked === 1 && !del.length && !del2.length && same(c, AAA(8)) && same(l, AAA(8)) && same(l2, AAA(8)),
      `soru=${asked} silme=${del.length}/${del2.length} bulut=${c.length} yerel=${l.length} yenileme sonrası yerel=${l2.length}`);
  } },
  { id: 'A3-33-10', name: 'toplu silme koruması: onaylanırsa 6 işlem buluttan siliniyor', fn: async b => {
    const o = await synced5(b, { n: 8 }); const { page } = o;
    await page.evaluate(ids => ids.forEach(id => deleteTrade({ stopPropagation() {} }, id)), [0, 1, 2, 3, 4, 5].map(i => mk(i, 'AAA').id));
    await settle(page);
    const asked = page.__dialogs.filter(m => /buluttan da silinecek/.test(m)).length;
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    return fin(o, asked === 1 && del.length === 6 && same(c, ['AAA6', 'AAA7']) && same(l, ['AAA6', 'AAA7']),
      `soru=${asked} silme=${del.length} bulut=${c} yerel=${l}`);
  } },
  { id: 'A3-33-11', name: 'SIFIRLA (onaylı) tüm bulutu siliyor; toplu koruma ikinci kez sormuyor', fn: async b => {
    const o = await synced5(b, { n: 8 }); const { page } = o;
    await page.evaluate(() => resetAllData());
    await settle(page);
    const extra = page.__dialogs.filter(m => /buluttan da silinecek/.test(m)).length;
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await reopen(page);
    const c2 = await cloudSyms(page), l2 = await localSyms(page);
    await o.ctx.close();
    return fin(o, extra === 0 && del.length === 8 && !c.length && !l.length && !c2.length && !l2.length,
      `ek soru=${extra} silme=${del.length} bulut=${c.length} yerel=${l.length} yenileme sonrası ${c2.length}/${l2.length}`);
  } },
  { id: 'A3-33-12', name: 'eski sürümden kalan tutarsız durum (IndexedDB dolu ama haritadaki 1 işlem eksik) → silinmez, geri yüklenir', fn: async b => {
    const o = await synced5(b); const { page } = o;
    // a721ceb'deki yarışın bıraktığı iz: harita önde, IndexedDB'deki dizi (boş değil) bir işlem eksik
    const arr = ((await readIDB(page)) || []).filter(t => t.symbol !== 'AAA2');
    await writeIDB(page, arr);
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    const idb = await poll(async () => ((await readIDB(page)) || []).length, v => v === 5);
    await o.ctx.close();
    return fin(o, !del.length && same(c, AAA(5)) && same(l, AAA(5)) && idb === 5, `IndexedDB'de ${arr.length} işlem; silme=${JSON.stringify(del)} bulut=${c.length} yerel=${l.length} sonra idb=${idb}`);
  } },
  { id: 'A3-33-13', name: 'düşük depolama: yeni işlem IndexedDB\'ye yazılamadı ama buluta gitti → sonraki açılışta buluttan silinmez', fn: async b => {
    const o = await synced5(b); const { page } = o;
    page.__answer = () => true;
    await page.evaluate(() => { // QuotaExceeded benzeri: 'all' yazma işlemi iptal olur
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v, k) { const r = put.call(this, v, k); if (k === 'all' && this.name === 'trades') this.transaction.abort(); return r; };
      const id = 1766000000099;
      trades.unshift({ id, symbol: 'YENI99', direction: 'long', date: '2026-12-02', time: '10:00', entry: 100, sl: 95, posSize: 1, isOpen: true, outcome: null, pnl: null, strategies: [], entries: [], partialExits: [] });
      saveData(); renderTradeList(); updateStats();
    });
    await settle(page);
    const before = await cloudSyms(page);
    await reopen(page);
    const del = await deletes(page), c = await cloudSyms(page), l = await localSyms(page);
    await o.ctx.close();
    const want = [...AAA(5), 'YENI99'].sort();
    return fin(o, before.includes('YENI99') && !del.length && same(c, want) && same(l, want), `kapanışta bulut=${before.length} silme=${JSON.stringify(del)} bulut=${c.length} yerel=${l.length}`);
  } },
];

(async () => {
  const dir = process.env.APP_DIR || (process.env.REV ? checkoutRev(process.env.REV) : ROOT);
  APP = serve(dir);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`A3-33 — buluttan istemeden silme (${process.env.REV || dir})`, cases); } finally { APP.kill(); }
})();
