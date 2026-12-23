// Regresyon — A2-18 (Aşama 2, Kart 7a): Firestore kalıcı önbelleği + artımlı senkron.
// Taklit: tests/helpers/cloud-fake.js (kalıcı önbellek localStorage['__fakefs_idb']'de; okuma sayacı
// __fakeCloud.reads). Gerçek Firebase'e bağlanılmaz. "Önce" ölçümü noPersistence:true ile (A2-18 öncesi
// davranış: her açılışta bellek önbelleği boş, abonelik tüm koleksiyonu okur).
import { test, expect, installCloud, installNetwork, FIXED_NOW } from '../helpers/fixtures.mjs';
import { openApp, waitReady, getTrades } from '../helpers/app.mjs';
import { USER_A, USER_B, cloudDoc, cloudStatus, cloudSymbols, signInViaUi, signOutViaUi, settleCloud } from '../helpers/cloud.mjs';

const N = 20;
const IMG = 'data:image/jpeg;base64,' + 'Q'.repeat(20_000); // görselli belge taklidi (~20 KB)
const mk = (i, sym = 'ONB') => ({
  id: 1766000000000 + i, symbol: sym + i, date: '2026-12-01', direction: 'long', status: 'closed',
  entry: 100, exit: 110, sl: 95, pos: 1, result: 10, screenshot: IMG,
});
const docsFor = (sym, n = N) => Object.fromEntries(Array.from({ length: n }, (_, i) => {
  const t = mk(i, sym); return [String(t.id), cloudDoc(t, FIXED_NOW.getTime() - 60_000)];
}));

const reads = page => page.evaluate(() => window.__fakeCloud.reads);
const persistence = page => page.evaluate(() => window.__fakeCloud.persistence);
const idbRaw = page => page.evaluate(() => window.__fakeCloud.idbRaw());
const owner = page => page.evaluate(() => localStorage.getItem('tradelog_fscache_owner'));
const cachedUids = async page => { const v = await idbRaw(page); return v ? Object.keys(v.docs).filter(u => Object.keys(v.docs[u]).length) : []; };

async function reopen(page) {
  await page.reload();
  await waitReady(page);
  await expect.poll(() => cloudStatus(page), { message: 'yeniden açılış: senkron ok' }).toBe('ok');
  await settleCloud(page);
  await expect.poll(() => page.evaluate(() => cloud.initialSynced)).toBe(true);
}
function acceptDialogs(page) { page.on('dialog', d => d.accept()); }

test.describe('ikinci açılış: tam yeniden indirme yok', () => {
  test.use({ cloudInit: { persist: true, user: USER_A, docs: { [USER_A.uid]: docsFor('ONB') } } });

  test('A2-18-1 önce/sonra: ilk açılış 20 belge okur, ikinci açılış 0 (değişen 1 belge varsa 1); gönderim çalışır', async ({ page, errors }) => {
    await openApp(page);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    expect((await getTrades(page)).length).toBe(N);
    expect(await persistence(page), 'tek sekme kipi: synchronizeTabs verilmez').toMatchObject({ enabled: true, calls: [{ cache: 'persistent', tabManager: 'persistentSingleTab' }] });
    const first = await reads(page);
    expect(first.server, 'ilk açılış: tüm koleksiyon sunucudan').toBe(N);
    expect(await owner(page)).toBe(USER_A.uid);

    // İkinci açılış, buluta değişiklik yok → sunucudan 0 belge; ilk senkron yine tamamlanır
    await reopen(page);
    const second = await reads(page);
    expect(second.server, 'ikinci açılış: sunucudan okunan belge').toBe(0);
    expect(second.cache, 'ikinci açılış: önbellekten').toBe(N);
    expect((await getTrades(page)).length).toBe(N);

    // Gönderim (initialSynced) çalışıyor: yerel düzenleme buluta gider
    await page.evaluate(() => { trades[0].note = 'onbellek-sonrasi'; cloudSyncNow(); });
    await expect.poll(async () => JSON.parse(Object.values(await page.evaluate(u => window.__fakeCloud.dump(u), USER_A.uid))
      .find(d => JSON.parse(d.data).note === 'onbellek-sonrasi')?.data || 'null')?.note).toBe('onbellek-sonrasi');
    await settleCloud(page);

    // Uygulama kapalıyken başka cihazdan 1 değişiklik + 1 silme → üçüncü açılışta yalnızca 1 belge okunur
    await page.evaluate(() => { cloud.unsub(); cloud.unsub = null; });
    const ids = Object.keys(await page.evaluate(u => window.__fakeCloud.dump(u), USER_A.uid));
    await page.evaluate(({ u, a, b }) => {
      const d = JSON.parse(window.__fakeCloud.dump(u)[a].data); d.note = 'baska-cihaz';
      window.__fakeCloud.remoteSet(u, a, d, Date.now() + 10_000);
      window.__fakeCloud.remoteDelete(u, b);
    }, { u: USER_A.uid, a: ids[1], b: ids[2] });
    await reopen(page);
    expect((await reads(page)).server, 'üçüncü açılış: yalnızca değişen belge').toBe(1);
    const local = await getTrades(page);
    expect(local.length).toBe(N - 1);
    expect(local.find(t => String(t.id) === ids[1]).note).toBe('baska-cihaz');
    expect(local.find(t => String(t.id) === ids[2]), 'başka cihazda silinen yerelden de kalktı').toBeUndefined();
    expect(errors.page).toEqual([]);
  });

  test('A2-18-2 devam belirteci 30 dk\'dan eskiyse sunucu yine tüm koleksiyonu okur (sınır, bilinçli model)', async ({ page }) => {
    await openApp(page);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    await page.evaluate(() => window.__fakeCloud.ageCache(31 * 60 * 1000));
    await reopen(page);
    const r = await reads(page);
    expect(r.server).toBe(N);
    expect(r.cache).toBe(N);
    expect((await getTrades(page)).length).toBe(N);
  });
});

test.describe('önce (A2-18 öncesi davranış: kalıcı önbellek yok)', () => {
  test.use({ cloudInit: { persist: true, noPersistence: true, user: USER_A, docs: { [USER_A.uid]: docsFor('ONB') } } });
  test('A2-18-3 taban: ikinci açılışta tüm koleksiyon yeniden okunur', async ({ page, errors }) => {
    await openApp(page);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    expect((await reads(page)).server).toBe(N);
    await reopen(page);
    const r = await reads(page);
    expect(r.server, 'ikinci açılış: tümü yeniden').toBe(N);
    expect(r.serverBytes).toBeGreaterThan(N * 20_000);
    expect(await owner(page), 'kalıcı önbellek yokken sahip işareti yazılmaz').toBeNull();
    expect(errors.page).toEqual([]);
  });
});

test.describe('çıkış / başka hesap: önceki hesabın önbelleği sızmaz', () => {
  test.use({ cloudInit: { persist: true, docs: { [USER_A.uid]: docsFor('AAA', 5), [USER_B.uid]: docsFor('BBB', 3) } } });

  test('A2-18-4 A → çıkış (önbellek silinir) → B: önbellekte ve ekranda A yok; B ikinci açılışta önbellekten', async ({ page, errors }) => {
    await openApp(page);
    acceptDialogs(page);
    await signInViaUi(page, USER_A);
    expect(await cachedUids(page)).toEqual([USER_A.uid]);
    expect(await owner(page)).toBe(USER_A.uid);

    await signOutViaUi(page);
    await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
    await expect.poll(() => persistence(page).then(p => p.cleared), { message: 'çıkışta clearPersistence' }).toBe(1);
    expect(await idbRaw(page), 'çıkıştan sonra önbellek deposu yok').toBeNull();
    expect(await owner(page)).toBeNull();
    expect(await persistence(page), 'yeniden açılan örnekte kalıcılık yine açık').toMatchObject({ enabled: true, terminated: 1 });

    await signInViaUi(page, USER_B);
    expect(await cachedUids(page), 'önbellekte yalnızca B').toEqual([USER_B.uid]);
    expect(JSON.stringify(await idbRaw(page))).not.toContain('AAA');
    const syms = (await getTrades(page)).map(t => t.symbol);
    expect(syms.some(s => s.startsWith('AAA')), 'B yerelinde A işlemi yok').toBe(false);
    await expect(page.locator('body')).not.toContainText('AAA0');
    expect(await owner(page)).toBe(USER_B.uid);

    await reopen(page);
    expect((await reads(page)).server, 'B ikinci açılış: sunucudan 0').toBe(0);
    expect(errors.page).toEqual([]);
  });

  test('A2-18-5 çıkış yapılmadan hesap değişirse (ör. yönlendirme/başka sekme) önbellek abonelikten önce silinir', async ({ page, errors }) => {
    await openApp(page);
    acceptDialogs(page);
    await signInViaUi(page, USER_A);
    expect(await cachedUids(page)).toEqual([USER_A.uid]);
    // Oturum doğrudan B'ye geçer: cloudSignOut çalışmaz
    await page.evaluate(u => window.__fakeCloud.signInAs(u), USER_B);
    await expect.poll(() => page.evaluate(() => cloud.user && cloud.user.uid)).toBe(USER_B.uid);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    expect((await persistence(page)).cleared).toBe(1);
    expect(await cachedUids(page)).toEqual([USER_B.uid]);
    expect(JSON.stringify(await idbRaw(page))).not.toContain('AAA');
    expect(await owner(page)).toBe(USER_B.uid);
    expect(await cloudSymbols(page, USER_B.uid), 'B bulutuna A işlemi gitmedi').toEqual(expect.not.arrayContaining(['AAA0']));
    expect((await getTrades(page)).some(t => t.symbol.startsWith('AAA'))).toBe(false);

    // Oturum başka yerden kapanırsa (signOut, cloudSignOut değil) da önbellek silinir
    await page.evaluate(() => window.__fakeCloud.signOutNow());
    await expect.poll(() => persistence(page).then(p => p.cleared)).toBe(2);
    expect(await idbRaw(page)).toBeNull();
    expect(errors.page).toEqual([]);
  });

  test('A2-18-6 sayfa yenilemede (aynı hesap) önbellek silinmez', async ({ page }) => {
    await openApp(page);
    acceptDialogs(page);
    await signInViaUi(page, USER_A);
    await reopen(page);
    expect((await persistence(page)).cleared).toBe(0);
    expect((await reads(page)).server).toBe(0);
    expect(await cachedUids(page)).toEqual([USER_A.uid]);
  });
});

test.describe('çok sekme', () => {
  test.use({ cloudInit: { persist: true, user: USER_A, docs: { [USER_A.uid]: docsFor('TAB', 4) } } });

  test('A2-18-7 iki sekme: ikinci sekme bellek kipine düşer, hata yok, iki sekme de senkronda; ilk sekme kapanınca kilit bırakılır', async ({ page, context, baseURL, errors, externalRequests }) => {
    await openApp(page);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    expect((await persistence(page)).enabled).toBe(true);

    const p2 = await context.newPage();
    const e2 = [];
    p2.on('pageerror', e => e2.push(String(e)));
    p2.on('console', m => { if (m.type() === 'error') e2.push(m.text()); });
    await p2.clock.install({ time: FIXED_NOW });
    await installCloud(p2, { cloud: 'fake', cloudInit: { persist: true, user: USER_A, docs: { [USER_A.uid]: docsFor('TAB', 4) } } });
    await installNetwork(p2, { net: { offline: false }, baseURL, external: externalRequests });
    await p2.goto('./');
    await waitReady(p2);
    await expect.poll(() => cloudStatus(p2), { message: '2. sekme senkron ok' }).toBe('ok');
    await settleCloud(p2);
    expect(await persistence(p2), '2. sekme: failed-precondition → bellek kipi').toMatchObject({ enabled: false, error: 'failed-precondition' });
    expect((await getTrades(p2)).length).toBe(4);
    expect(await p2.evaluate(() => cloud.initialSynced)).toBe(true);

    // 2. sekmede yazma çalışır; 1. sekmede durum bozulmaz
    await p2.evaluate(() => { trades[0].note = 'sekme2'; cloudSyncNow(); });
    await expect.poll(async () => Object.values(await p2.evaluate(u => window.__fakeCloud.dump(u), USER_A.uid)).some(d => JSON.parse(d.data).note === 'sekme2')).toBe(true);
    await settleCloud(p2);
    expect(await cloudStatus(page)).toBe('ok');

    // 2. sekmeden çıkış: bellek kipindeki sekme IndexedDB'ye dokunmaz (önbelleği sahibi olan sekme siler)
    expect((await persistence(p2)).cleared).toBe(0);

    // 1. sekme kapanır (pagehide → kilit bırakılır); 2. sekme yenilenince kalıcı önbelleği alır
    await page.close({ runBeforeUnload: true });
    await p2.reload();
    await waitReady(p2);
    await expect.poll(() => cloudStatus(p2)).toBe('ok');
    expect((await persistence(p2)).enabled).toBe(true);
    expect(e2).toEqual([]);
    expect(errors.page).toEqual([]);
    await p2.close();
  });
});
