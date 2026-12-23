// Üretim derlemesi yoklaması (Kart A2-12) — GERÇEK Firebase SDK'lı (Kart 3.2a'dan beri modüler 13.5.1) dist/ (dist-test değil), ağ tamamen kapalı.
// Yapılandırma: playwright.prod.config.mjs (`npm run test:prod`). Ağ iki katmanda kapalı:
//   1) context.route: uygulama origin'i dışındaki her istek kaydedilir ve kesilir ('internetdisconnected');
//   2) tarayıcı başlatma bayrağı --host-resolver-rules: 127.0.0.1 dışında hiçbir ad çözülmez.
// Bu yüzden gerçek Firebase/Firestore sunucularına hiçbir istek ulaşamaz (kural 2: gerçek veriye dokunulmaz).
// Saat sabitlenmez, Firebase taklidi enjekte edilmez: uygulama kullanıcının tarayıcısındaki gibi açılır.
import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import { firebaseConfig } from '../../src/config/firebase-config.js';
import {
  waitReady, getTrades, expectToast, gotoTab, card, addOpenTrade, pollIDB, readIDB,
} from '../helpers/app.mjs';

const test = base.extend({
  // Kesilen dış isteklerin listesi; tamamlanan (yanıt alan) dış istek olmamalı.
  net: async ({ context, baseURL }, use) => {
    const appOrigin = new URL(baseURL).origin;
    const net = { blocked: [], responded: [] };
    await context.route(u => u.origin !== appOrigin, route => {
      net.blocked.push(route.request().url());
      return route.abort('internetdisconnected');
    });
    context.on('response', r => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== appOrigin) net.responded.push(r.url());
    });
    await use(net);
    expect(net.responded, 'dış sunucudan yanıt gelmemeli (ağ kapalı)').toEqual([]);
  },
  errors: async ({ page }, use) => {
    const errors = { page: [], console: [], rejections: [] };
    page.on('pageerror', e => errors.page.push(String(e && e.stack || e)));
    page.on('console', m => { if (m.type() === 'error') errors.console.push(m.text()); });
    await page.addInitScript(() => {
      window.__rejections = [];
      window.addEventListener('unhandledrejection', e => window.__rejections.push(String(e.reason && (e.reason.code || e.reason.message) || e.reason)));
    });
    await use(errors);
  },
});

const hosts = urls => [...new Set(urls.map(u => new URL(u).host))].sort();
const rejections = page => page.evaluate(() => window.__rejections);

async function waitForSwControl(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

/** Kart 3.4 / A3-15: yüklenen Firebase parçaları (Resource Timing; SW önbelleğinden gelenler de sayılır). */
const firebaseChunks = page => page.evaluate(() => performance.getEntriesByType('resource')
  .map(e => (e.name.match(/assets\/(firebase-(?:app|auth|firestore))-[\w-]+\.js/) || [])[1]).filter(Boolean).sort());

/** Gerçek SDK (taklit değil) yüklü mü: modüler Auth (ve oturum varsa Firestore) örnekleri var, taklidin ve compat
 *  globalinin izi yok. A3-15: Auth tembel (girişsizde boşta) yüklenir; Firestore YALNIZCA oturum varken. */
async function expectRealSdk(page, { firestore = false } = {}) {
  await page.waitForFunction(() => !!cloud.auth);
  if (firestore) await page.waitForFunction(() => !!cloud.db);
  const s = await page.evaluate(() => ({
    fake: typeof window.__fakeCloud !== 'undefined' || typeof window.__fakeFirebaseSdk !== 'undefined',
    compatGlobal: typeof window.firebase !== 'undefined',
    // Modüler Auth örneği (AuthImpl): uygulamaya bağlı, kalıcılık yöneticisi hazır
    auth: !!(cloud.auth && cloud.auth.app && cloud.auth.app.name === '[DEFAULT]' && typeof cloud.auth.onAuthStateChanged === 'function'),
    // Modüler Firestore örneği: type 'firestore'; compat'teki collection() yöntemi YOK
    db: !!(cloud.db && cloud.db.type === 'firestore' && cloud.db.app === cloud.auth.app && typeof cloud.db.collection === 'undefined'),
  }));
  expect(s).toEqual({ fake: false, compatGlobal: false, auth: true, db: firestore });
  const chunks = await firebaseChunks(page);
  expect(chunks.includes('firebase-auth') && chunks.includes('firebase-app'), chunks.join(',')).toBe(true);
  expect(chunks.includes('firebase-firestore'), 'Firestore parçası ' + (firestore ? 'yüklenmeli' : 'girişsiz yüklenmemeli')).toBe(firestore);
}

/** Gerçek SDK'nın kendi kalıcı oturum biçimiyle SAHTE bir kullanıcı (geçersiz, süresi dolmuş jeton) tohumlar.
 *  Ağ kapalı olduğu için hiçbir yere gönderilemez. Tohum, uygulama ÇALIŞMAYAN aynı origin'li bir sayfada
 *  (manifest.json) yazılır: uygulama açıkken yazılırsa SDK'nın ilk açılıştaki (oturumsuz) başlatması kaydı yarış
 *  hâlinde silebiliyordu (5×3 tekrarda 2 dalgalanma, A2-12 ölçümü). */
async function seedFakeSession(page) {
  await page.goto('./manifest.json');
  await page.evaluate(async ({ apiKey }) => {
    const now = Date.now();
    const value = {
      uid: 'prod-yoklama-sahte-uid', email: 'sahte@test.local', emailVerified: true, displayName: 'Sahte', isAnonymous: false,
      providerData: [{ providerId: 'google.com', uid: '0', displayName: 'Sahte', email: 'sahte@test.local', phoneNumber: null, photoURL: null }],
      stsTokenManager: { refreshToken: 'sahte-yenileme', accessToken: 'sahte.erisim.jetonu', expirationTime: now - 1000 },
      createdAt: String(now - 1e6), lastLoginAt: String(now - 1e5), apiKey, appName: '[DEFAULT]',
    };
    await new Promise((res, rej) => {
      const r = indexedDB.open('firebaseLocalStorageDb', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
      r.onerror = () => rej(r.error);
      r.onsuccess = () => {
        const tx = r.result.transaction('firebaseLocalStorage', 'readwrite');
        tx.objectStore('firebaseLocalStorage').put({ fbase_key: `firebase:authUser:${apiKey}:[DEFAULT]`, value });
        tx.oncomplete = () => { r.result.close(); res(); };
        tx.onerror = () => rej(tx.error);
      };
    });
  }, { apiKey: firebaseConfig.apiKey });
}

test('girişsiz yerel mod, ağ kapalı: konsol hatası yok, dış istek yok; işlem ekle → kapat → JSON yedek', async ({ page, net, errors }) => {
  await page.goto('./');
  await waitReady(page);
  await expectRealSdk(page);
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await expect(page.locator('#stat-total')).toHaveText('0');

  // Ekle (kontrol listesiyle açık işlem)
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);

  // Kapat (TAM KAPAT formu)
  await gotoTab(page, 'Journal');
  await card(page, 'BTC').locator('button.btn-close-trade', { hasText: 'TAM KAPAT' }).click();
  await page.fill('#cf-exit', '105');
  await page.click('#btn-confirm-close');
  await expectToast(page, '✓ Pozisyon kapatıldı!');
  const db = await pollIDB(page, d => d && d[0].isOpen === false);
  expect(db[0]).toMatchObject({ symbol: 'BTC', isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105 });
  await expect(page.locator('#stat-pnl')).toHaveText('+$50');

  // Yedek (girişsiz ⇅ YEDEK menüsü, G-20)
  await page.click('#backup-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sync-menu button:has-text("JSON yedek indir")')]);
  expect(dl.suggestedFilename()).toMatch(/^tradelog-yedek-\d{4}-\d{2}-\d{2}\.json$/);
  await expectToast(page, '✓ Yedek indirildi (1 işlem)');
  expect(JSON.parse(fs.readFileSync(await dl.path(), 'utf8'))).toEqual(await getTrades(page));

  // Bütün sekmeler açılır
  for (const t of ['Analiz', '📊 Review', 'Journal', '+ Ekle']) await gotoTab(page, t);

  // Girişsiz kullanımda gerçek SDK hiçbir dış sunucuya bağlanmaya çalışmaz
  expect(net.blocked, 'girişsiz açılışta dış istek olmamalı').toEqual([]);
  expect(errors.page).toEqual([]);
  expect(errors.console).toEqual([]);
  expect(await rejections(page)).toEqual([]);
});

test('çevrimdışı ikinci açılış (SW önbelleği): uygulama açılır, kayıtlar yerinde, işlem eklenir', async ({ page, context, net, errors }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain('tradelog-v4');
  await addOpenTrade(page, { symbol: 'ETH', entry: 50 });
  await pollIDB(page, d => d && d.length === 1);

  await context.setOffline(true);
  // Aynı sayfayı yenile + yeni sekmede aç (uygulamanın ikinci açılışı)
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  const second = await context.newPage();
  await second.goto(page.url());
  await waitReady(second);
  for (const p of [page, second]) {
    expect(await p.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 15)');
    await expect(p.locator('#stat-total')).toHaveText('1 (1⏳)');
  }
  await expectRealSdk(second);
  await gotoTab(second, '+ Ekle');
  await addOpenTrade(second, { symbol: 'SOL', entry: 20 });
  await expectToast(second, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(second, d => d && d.length === 2);
  expect(net.blocked).toEqual([]);
  expect(errors.page).toEqual([]);
  expect(errors.console).toEqual([]);
  await context.setOffline(false);
});

test('GİRİŞ, Firebase sunucularına erişilemezken: hata bildirimi, çökme yok, yerel mod çalışmaya devam eder', async ({ page, net, errors }) => {
  await page.goto('./');
  await waitReady(page);
  await page.click('#sync-btn');
  // Popup/iframe için gereken Google betiği (apis.google.com) kesilir → SDK hata döner, uygulama toast gösterir.
  // G-40 (kapandı): önceden "⚠️ Giriş hatası: auth/internal-error"; şimdi anlaşılır Türkçe metin.
  await expect(page.locator('#toast')).toHaveText('⚠️ Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.');
  expect(await page.evaluate(() => cloud.user)).toBeNull();
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await addOpenTrade(page, { symbol: 'XRP', entry: 2 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);
  expect(net.blocked.length, 'SDK bağlanmayı denedi (kesildi)').toBeGreaterThan(0);
  expect(hosts(net.blocked).every(h => /(^|\.)(google|googleapis|gstatic|firebaseapp)\.com$/.test(h)), hosts(net.blocked).join(',')).toBe(true);
  expect(errors.page).toEqual([]);
  expect(await rejections(page)).toEqual([]);
  // Konsoldaki hatalar yalnızca kesilen istek ve uygulamanın kendi [cloud] günlüğü
  expect(errors.console.filter(m => !/ERR_INTERNET_DISCONNECTED|^\[cloud\] sign-in/.test(m))).toEqual([]);
});

test('G-40 GİRİŞ, tarayıcı çevrimdışıyken (navigator.onLine false): "İnternet bağlantısı yok" mesajı, çökme yok', async ({ page, context, net, errors }) => {
  await page.goto('./');
  await waitReady(page);
  await context.setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await page.click('#sync-btn');
  await expect(page.locator('#toast')).toHaveText('⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.');
  expect(await page.evaluate(() => cloud.user)).toBeNull();
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await addOpenTrade(page, { symbol: 'XRP', entry: 2 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  expect(hosts(net.blocked).every(h => /(^|\.)(google|googleapis|gstatic|firebaseapp)\.com$/.test(h)), hosts(net.blocked).join(',')).toBe(true);
  expect(errors.page).toEqual([]);
  expect(await rejections(page)).toEqual([]);
  expect(errors.console.filter(m => !/ERR_INTERNET_DISCONNECTED|^\[cloud\] sign-in|^\[cloud\] init failed/.test(m))).toEqual([]);
  // A3-15: Auth parçası çevrimdışıyken indirilemediyse bağlantı gelince yeniden denenir (yükleme hatası kalıcı değil)
  await context.setOffline(false);
  await page.click('#sync-btn');
  await expect(page.locator('#toast')).toHaveText('⚠️ Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.');
  await page.waitForFunction(() => !!cloud.auth);
});

test('kalıcı (sahte) oturumla açılış, Firebase sunucuları kesik: SDK jeton yenilemeyi/Firestore bağlantısını dener, uygulama çökmez', async ({ page, net, errors }) => {
  // Ağ kapalı olduğu için hiçbir yere gönderilemez; amaç SDK'yı sunuculara bağlanmaya zorlamak.
  await seedFakeSession(page);
  await page.goto('./');
  await waitReady(page);
  await expect.poll(() => page.evaluate(() => cloud.user && cloud.user.uid)).toBe('prod-yoklama-sahte-uid');
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  // A3-15: kayıtlı oturum → Auth hemen, oturum açılınca Firestore da yüklenir
  await expectRealSdk(page, { firestore: true });
  // SDK jeton yenilemeyi dener (securetoken.googleapis.com) → kesilir
  await expect.poll(() => hosts(net.blocked)).toContain('securetoken.googleapis.com');

  // Uygulama yerel olarak çalışmaya devam eder; işlem eklenir ve IndexedDB'ye yazılır (bulut gönderimi bekler)
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);
  await page.waitForTimeout(3000); // bekleyen gönderim denemeleri (cloudSchedulePush) çalışsın
  // G-41 (kapandı): navigator.onLine true iken sunucu yanıt vermiyor; durum 'ok' olmamalı ve gösterge
  // ~15 sn sonra "⟳ Senkronize ediliyor…"dan "Bağlantı bekleniyor"a dönmeli (önceden 45 sn sonra hâlâ senkronize ediliyor)
  expect(await page.evaluate(() => cloud.status)).not.toBe('ok');
  await expect(page.locator('#sync-btn')).toHaveAttribute('data-sync-shown', 'waiting', { timeout: 25_000 });
  await page.click('#sync-btn');
  await expect(page.locator('#sync-menu-status')).toHaveText('⚠ Bağlantı bekleniyor — sunucuya ulaşılamıyor, bağlanınca gönderilecek');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => cloud.status), 'yalnızca gösterim').toBe('syncing');
  for (const t of ['Analiz', '📊 Review', 'Journal']) await gotoTab(page, t);
  await expect(card(page, 'BTC')).toBeVisible();
  expect((await readIDB(page)).map(t => t.symbol)).toEqual(['BTC']);

  expect(hosts(net.blocked).every(h => /(^|\.)(googleapis|google|gstatic|firebaseapp)\.com$/.test(h)), hosts(net.blocked).join(',')).toBe(true);
  expect(errors.page).toEqual([]);
  expect(await rejections(page)).toEqual([]);
  // Konsol: yalnızca kesilen istekler ve Firestore'un "backend'e ulaşılamadı" günlüğü beklenir
  expect(errors.console.filter(m => !/ERR_INTERNET_DISCONNECTED|@firebase\/firestore: .*Could not reach Cloud Firestore backend|^\[cloud\]/.test(m))).toEqual([]);
});

test('K32a modüler kalıcı önbellek (gerçek SDK, ağ kapalı): 1. sekme IndexedDB önbelleğini açar, 2. sekme bellek kipine düşer', async ({ page, context, net, errors }) => {
  const infos = p => { const a = []; p.on('console', m => { if (/\[cloud\] kalıcı önbellek/.test(m.text())) a.push(m.text()); }); return a; };
  const i1 = infos(page);
  // A3-15: Firestore yalnızca oturum varken yüklenir → kalıcı (sahte) oturumla açılır (ağ kapalı)
  await seedFakeSession(page);
  await page.goto('./');
  await waitReady(page);
  await expectRealSdk(page, { firestore: true });
  const dbName = `firestore/[DEFAULT]/${firebaseConfig.projectId}/main`;
  // persistentLocalCache ilk işlemde (uygulamanın getDocFromCache yoklaması) IndexedDB'yi açar; ağa gidilmez
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(d => d.name))).toContain(dbName);
  const second = await context.newPage();
  const i2 = infos(second);
  const warn2 = [];
  second.on('console', m => { if (m.type() === 'warning') warn2.push(m.text()); });
  await second.goto(page.url());
  await waitReady(second);
  // Tek sekme kipi: SDK 2. sekmede "Falling back to memory cache" uyarısı verir, uygulama bunu onLog ile yakalar
  await expect.poll(() => i2).toEqual(['[cloud] kalıcı önbellek kapalı: failed-precondition']);
  expect(warn2.some(m => /Falling back to memory cache/.test(m)), warn2.join('\n')).toBe(true);
  expect(i1).toEqual([]);
  await second.close();
  // Oturum açık olduğu için SDK jeton yenilemeyi dener (kesilir); başka dış adres yok
  expect(hosts(net.blocked).every(h => /(^|\.)(googleapis|google|gstatic|firebaseapp)\.com$/.test(h)), hosts(net.blocked).join(',')).toBe(true);
  expect(errors.page).toEqual([]);
  expect(errors.console.filter(m => !/ERR_INTERNET_DISCONNECTED|@firebase\/firestore: .*Could not reach Cloud Firestore backend|^\[cloud\]/.test(m))).toEqual([]);
  expect(await rejections(page)).toEqual([]);
});

test('A3-15 girişsiz açılış: ilk yükte Firebase yok, Auth boşta yüklenir, Firestore hiç indirilmez; dış istek yok', async ({ page, net, errors }) => {
  // index.html'in yüklediği betikler (ilk yük) Firebase içermez; scripts/check-dist.mjs de denetler
  const initial = [];
  page.on('request', r => { if (/\/assets\/[^/]+\.js$/.test(r.url())) initial.push(r.url().split('/assets/')[1]); });
  await page.goto('./');
  await waitReady(page);
  // Sunucunun verdiği index.html (DOM değil: Vite'ın ön-yükleme yardımcısı tembel yüklemede <link rel=modulepreload> ekler)
  const html = await (await page.request.get('./')).text();
  const firstScripts = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)="\.\/assets\/([^"]+\.js)"/g)].map(m => m[1]);
  expect(firstScripts.length).toBeGreaterThan(0);
  expect(firstScripts.some(f => /firebase/.test(f)), firstScripts.join(',')).toBe(false);
  await expectRealSdk(page, { firestore: false });
  await page.waitForTimeout(1500);
  expect(initial.some(f => /firebase-firestore/.test(f)), initial.join(',')).toBe(false);
  expect(await page.evaluate(() => cloud.db)).toBeNull();
  expect(net.blocked).toEqual([]);
  expect(errors.page).toEqual([]);
  expect(errors.console).toEqual([]);
});

test('A3-15 çevrimdışı ikinci açılış, kayıtlı oturumla: Auth ve Firestore parçaları SW önbelleğinden gelir, kalıcı önbellek açılır', async ({ page, context, net, errors }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  // SW kurulumu bütün derleme dosyalarını (yeni Firebase parçaları dahil) önceden önbelleğe alır
  const cached = await page.evaluate(async () => (await (await caches.open('tradelog-v4')).keys()).map(r => r.url.split('/assets/')[1]).filter(Boolean));
  for (const k of ['firebase-app', 'firebase-auth', 'firebase-firestore', 'account-delete-dialog']) expect(cached.some(f => f.startsWith(k + '-')), k).toBe(true);
  await seedFakeSession(page);
  await context.setOffline(true);
  await page.goto('./');
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect.poll(() => page.evaluate(() => cloud.user && cloud.user.uid)).toBe('prod-yoklama-sahte-uid');
  await expectRealSdk(page, { firestore: true });
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  const dbName = `firestore/[DEFAULT]/${firebaseConfig.projectId}/main`;
  await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).map(d => d.name))).toContain(dbName);
  await addOpenTrade(page, { symbol: 'SOL', entry: 1 });
  await pollIDB(page, d => d && d.length === 1);
  expect(errors.page).toEqual([]);
  expect(await rejections(page)).toEqual([]);
  await context.setOffline(false);
});
