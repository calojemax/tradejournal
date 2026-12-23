// Dalga 2 — taklit bulutlu P0 senkron vakaları (TEST-LISTESI 2.16): TR-191…198.
// Bulut: tests/helpers/cloud-fake.js (tarayıcı içi Firebase compat taklidi). Gerçek Firestore'a bağlanılmaz.
import { test, expect, FIXED_NOW, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card, clickSave, addOpenTrade,
} from '../helpers/app.mjs';
import {
  USER_A, signInViaUi, openSyncMenu, dumpCloud, cloudStatus, cloudDoc, tradeHash, syncedMap, writeLog,
} from '../helpers/cloud.mjs';

const F1 = loadFixture('f1-basic.json');
const [BTC, ALTIN, ETH, SOL, XRP] = F1;
const UID = USER_A.uid;
const NOW = FIXED_NOW.getTime();
const SYNC_KEY = `tradelog_sync_${UID}`;
const ids = list => list.map(t => t.id);
const localById = async (page, id) => (await getTrades(page)).find(t => t.id === id);
const cloudTrade = async (page, id) => {
  const d = (await dumpCloud(page, UID))[String(id)];
  return d && { ...JSON.parse(d.data), __u: d.u };
};
/** Girişten sonraki yazma günlüğü (op:id). */
const writesSince = async (page, n) => (await writeLog(page)).slice(n).map(w => `${w.op}:${w.id}`);

async function editNote(page, sym, note) {
  await gotoTab(page, 'Journal');
  await card(page, sym).locator('button.delete-btn', { hasText: '✏️' }).click();
  await expectToast(page, '✏️ Düzenleme modunda');
  await page.fill('#f-note', note);
  await clickSave(page);
  await expectToast(page, '✓ Güncellendi!');
}

test.describe('TR-191 ilk giriş birleştirme', () => {
  const A = BTC, B = ETH, C = ALTIN;          // id sırası: A > C > B
  const B_REMOTE = { ...B, note: 'B buluttaki hali', _u: NOW - 60_000 };
  test.use({ cloudInit: { docs: { [UID]: {
    [B.id]: cloudDoc(B_REMOTE, NOW - 60_000),
    [C.id]: cloudDoc(C, NOW - 120_000),
  } } } });

  test('yerel A,B + bulut B′,C → A,C,B′ (sıra korunur), A buluta yazılır, B/C yeniden yazılmaz', async ({ page }) => {
    await openApp(page, { idb: [A, B] });       // B'de yerel _u yok (hiç senkron edilmemiş cihaz)
    await signInViaUi(page);
    const local = await getTrades(page);
    expect(ids(local)).toEqual([A.id, C.id, B.id]);
    expect(local.find(t => t.id === B.id)).toEqual(B_REMOTE);   // buluttaki sürüm kalır
    expect(local.find(t => t.id === C.id)).toEqual(C);
    // A buluta gitti; B ve C dokunulmadan kaldı
    expect(await writesSince(page, 0)).toEqual([`set:${A.id}`]);
    const cloud = await dumpCloud(page, UID);
    expect(Object.keys(cloud).sort()).toEqual([A.id, B.id, C.id].map(String).sort());
    expect(cloud[B.id].u).toBe(NOW - 60_000);
    expect(JSON.parse(cloud[A.id].data)).toMatchObject({ ...A, _u: cloud[A.id].u });
    const synced = await syncedMap(page, UID);
    expect(Object.keys(synced).sort()).toEqual([A.id, B.id, C.id].map(String).sort());
    await pollIDB(page, d => d && d.length === 3 && d.some(t => t.id === C.id), 'IndexedDB A,C,B′');
    await expect(page.locator('#stat-total')).toHaveText('3 (2⏳)');
  });
});

test('TR-192 yerel değişiklik → 1,2 sn debounce sonra yalnızca değişen doküman yazılır', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await signInViaUi(page);
  const n0 = (await writeLog(page)).length;
  expect(n0).toBe(5);

  // 1) yeni işlem
  const t0 = await page.evaluate(() => Date.now());
  await addOpenTrade(page, { symbol: { custom: 'YENI1' }, entry: 100, sl: 95, pos: 10 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  expect(await writesSince(page, n0), 'debounce dolmadan yazma yok').toEqual([]);
  await expect.poll(() => writesSince(page, n0)).toHaveLength(1);
  const yeni = (await getTrades(page)).find(t => t.symbol === 'YENI1');
  expect(await writesSince(page, n0)).toEqual([`set:${yeni.id}`]);
  const w = (await writeLog(page))[n0];
  expect(w.at - t0, 'en az 1,2 sn sonra').toBeGreaterThanOrEqual(1200);
  await expect.poll(() => cloudStatus(page)).toBe('ok');
  expect((await syncedMap(page, UID))[yeni.id]).toBe(tradeHash(yeni));

  // 2) var olan tek işlemi düzenle → yalnızca o doküman
  const n1 = (await writeLog(page)).length;
  await editNote(page, 'ETH', 'ETH notu değişti');
  await expect.poll(() => writesSince(page, n1)).toEqual([`set:${ETH.id}`]);
  await page.waitForTimeout(1500);                       // başka gönderim turu olmamalı
  expect(await writesSince(page, n1)).toEqual([`set:${ETH.id}`]);
  expect((await cloudTrade(page, ETH.id)).note).toBe('ETH notu değişti');
});

test('TR-193 uzak değişiklik → yerel güncellenir, liste/başlık yeniden çizilir, IndexedDB yazılır', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await signInViaUi(page);
  await gotoTab(page, 'Journal');
  await expect(page.locator('#stat-total')).toHaveText('5 (2⏳)');
  await expect(card(page, 'BTC').locator('button.btn-close-trade', { hasText: 'TAM KAPAT' })).toBeVisible();
  const n0 = (await writeLog(page)).length;

  // Başka cihaz: BTC'yi kapattı
  const local = await localById(page, BTC.id);
  const closed = { ...local, isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: TODAY, _u: NOW + 5000 };
  await page.evaluate(([uid, id, d, u]) => window.__fakeCloud.remoteSet(uid, id, d, u), [UID, BTC.id, closed, NOW + 5000]);
  await expect(page.locator('#stat-total')).toHaveText('5 (1⏳)');
  await expect(card(page, 'BTC').locator('button.btn-close-trade', { hasText: 'TAM KAPAT' })).toHaveCount(0);
  expect(await localById(page, BTC.id)).toEqual(closed);
  await pollIDB(page, d => d && d.find(t => t.id === BTC.id)?.isOpen === false, 'IndexedDB güncel');
  expect((await syncedMap(page, UID))[BTC.id]).toBe(tradeHash(closed));

  // Başka cihaz: yeni işlem ekledi → doğru sıraya girer
  const added = { ...SOL, id: 1797700000000, symbol: 'UZAK1', note: 'başka cihaz' };
  await page.evaluate(([uid, id, d]) => window.__fakeCloud.remoteSet(uid, id, d, Date.now()), [UID, added.id, added]);
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(6);
  expect(ids(await getTrades(page))).toEqual([BTC.id, added.id, ALTIN.id, ETH.id, SOL.id, XRP.id]);
  await pollIDB(page, d => d && d.length === 6, 'IndexedDB 6 kayıt');
  // Uzak değişiklik geri yazılmaz (yankı yok)
  await page.waitForTimeout(1500);
  expect(await writesSince(page, n0)).toEqual([]);
});

test.describe('TR-194 [G-18] çakışma: yerel kirli', () => {
  const X_LOCAL = { ...ETH, note: 'yerel değişiklik' };
  const X_REMOTE = { ...ETH, note: 'uzak değişiklik' };
  const seedLs = { [SYNC_KEY]: { [ETH.id]: 'eski-hash' } };   // son bilinen sürüm ikisinden de farklı → yerel kirli

  test.describe('(a) yerel _u > uzak u', () => {
    test.use({ cloudInit: { docs: { [UID]: { [ETH.id]: cloudDoc({ ...X_REMOTE, _u: NOW - 60_000 }, NOW - 60_000) } } } });
    test('yerel korunur ve buluta gönderilir', async ({ page }) => {
      await openApp(page, { idb: [{ ...X_LOCAL, _u: NOW - 1000 }], ls: seedLs });
      await signInViaUi(page);
      expect((await localById(page, ETH.id)).note).toBe('yerel değişiklik');
      expect(await writesSince(page, 0)).toEqual([`set:${ETH.id}`]);
      const c = await cloudTrade(page, ETH.id);
      expect(c.note).toBe('yerel değişiklik');
      expect(c.__u).toBeGreaterThan(NOW - 60_000);
    });
  });

  test.describe('(b) uzak u > yerel _u', () => {
    test.use({ cloudInit: { docs: { [UID]: { [ETH.id]: cloudDoc({ ...X_REMOTE, _u: NOW - 1000 }, NOW - 1000) } } } });
    test('uzak kazanır, yerel değişiklik düşer (son yazan kazanır), bulut yeniden yazılmaz', async ({ page }) => {
      await openApp(page, { idb: [{ ...X_LOCAL, _u: NOW - 60_000 }], ls: seedLs });
      await signInViaUi(page);
      expect(await localById(page, ETH.id)).toEqual({ ...X_REMOTE, _u: NOW - 1000 });
      await pollIDB(page, d => d && d[0].note === 'uzak değişiklik', 'IndexedDB uzak sürüm');
      expect(await writesSince(page, 0)).toEqual([]);
      expect((await cloudTrade(page, ETH.id)).__u).toBe(NOW - 1000);
    });
  });
});

test.describe('TR-195 uzak silme', () => {
  test('(a) yerel temizken uzakta silinen işlem yerelden de silinir', async ({ page }) => {
    await openApp(page, { idb: F1 });
    await signInViaUi(page);
    await gotoTab(page, 'Journal');
    await page.evaluate(([uid, id]) => window.__fakeCloud.remoteDelete(uid, id), [UID, SOL.id]);
    await expect(page.locator('#trade-list .trade-card')).toHaveCount(4);
    await expect(card(page, 'SOL')).toHaveCount(0);
    expect(ids(await getTrades(page))).toEqual([BTC.id, ALTIN.id, ETH.id, XRP.id]);
    await pollIDB(page, d => d && d.length === 4, 'IndexedDB 4 kayıt');
    expect((await syncedMap(page, UID))[SOL.id]).toBeUndefined();
  });

  test('(b) yerel kirliyken uzakta silinen işlem yerelde korunur ve yeniden yüklenir', async ({ page }) => {
    await openApp(page, { idb: F1 });
    await signInViaUi(page);
    await page.evaluate(() => window.__fakeCloud.setLatency(3000));   // gönderim yoldayken yerel kirli kalsın
    await editNote(page, 'SOL', 'SOL yerelde değişti');
    await page.waitForFunction(() => cloud.pushing, null, { timeout: 5000 });
    await page.evaluate(([uid, id]) => window.__fakeCloud.remoteDelete(uid, id), [UID, SOL.id]);
    expect((await localById(page, SOL.id))?.note, 'yerelde korunur').toBe('SOL yerelde değişti');
    await expect(card(page, 'SOL')).toHaveCount(1);
    await page.evaluate(() => window.__fakeCloud.setLatency(0));
    await expect.poll(() => cloudTrade(page, SOL.id).then(c => c && c.note), { timeout: 8000 }).toBe('SOL yerelde değişti');
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    expect((await syncedMap(page, UID))[SOL.id]).toBe(tradeHash(await localById(page, SOL.id)));
    expect(await getTrades(page)).toHaveLength(5);
  });
});

test('TR-196 yerel silme → buluttaki doküman silinir, senkron haritasından çıkar', async ({ page }) => {
  await openApp(page, { idb: F1 });
  answerDialogs(page, ['accept']);
  await signInViaUi(page);
  const n0 = (await writeLog(page)).length;
  await gotoTab(page, 'Journal');
  await card(page, 'SOL').locator('button.delete-btn', { hasText: '🗑' }).click();
  await expectToast(page, 'Silindi');
  await expect.poll(async () => Object.keys(await dumpCloud(page, UID)).length).toBe(4);
  expect(await dumpCloud(page, UID)).not.toHaveProperty(String(SOL.id));
  expect(await writesSince(page, n0)).toEqual([`delete:${SOL.id}`]);
  await expect.poll(async () => (await syncedMap(page, UID))[SOL.id]).toBeUndefined();
  expect(Object.keys(await syncedMap(page, UID))).toHaveLength(4);
});

test.describe('TR-197 uzaktayken başka cihazda silinen işlem (önce önbellek, sonra sunucu)', () => {
  // X: yerelde değişmemiş (hash = senkron haritası) · Y: yerelde değişmiş (_u önbellekten yeni) · Z: bulutta yeni
  const X = ETH;
  const Y_OLD = SOL;
  const Y = { ...SOL, note: 'Y yerelde değişti', _u: NOW - 1000 };
  const Z = XRP;
  const seed = { idb: [X, Y], ls: { [SYNC_KEY]: { [X.id]: tradeHash(X), [Y.id]: tradeHash(Y_OLD) } } };

  async function signInHeld(page) {
    await page.click('#sync-btn');
    await expect(page.locator('#sync-btn')).toContainText('BULUT');
    await expect.poll(() => page.evaluate(() => window.__fakeCloud.heldServerCount), { message: 'sunucu anlık görüntüsü bekletildi' }).toBe(1);
  }
  async function cachePhaseAsserts(page) {
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => cloud.initialSynced), 'önbellek görüntüsü ilk senkron sayılmaz').toBe(false);
    expect(ids(await getTrades(page)), 'önbellek görüntüsünde hiçbir şey silinmez').toEqual([X.id, Y.id]);
    expect(await writesSince(page, 0), 'ilk sunucu görüntüsünden önce gönderim yok').toEqual([]);
  }
  async function serverPhaseAsserts(page) {
    await page.evaluate(() => window.__fakeCloud.releaseServer());
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    const local = await getTrades(page);
    expect(ids(local), 'X silinir, Y kalır, Z eklenir').toEqual([Y.id, Z.id]);
    expect(local[0]).toMatchObject({ note: 'Y yerelde değişti' });
    expect(await writesSince(page, 0), 'yalnızca Y yeniden gönderilir; X için silme yok').toEqual([`set:${Y.id}`]);
    const cloud = await dumpCloud(page, UID);
    expect(Object.keys(cloud).sort()).toEqual([Y.id, Z.id].map(String).sort());
    expect(JSON.parse(cloud[Y.id].data).note).toBe('Y yerelde değişti');
    const synced = await syncedMap(page, UID);
    expect(Object.keys(synced).sort()).toEqual([Y.id, Z.id].map(String).sort());
    await pollIDB(page, d => d && d.length === 2 && !d.some(t => t.id === X.id), 'IndexedDB: X yok');
  }

  test.describe('önbellek boş (ilk sunucu görüntüsü dalı)', () => {
    test.use({ cloudInit: { cacheFirst: 'hold', cacheDocs: { [UID]: {} }, docs: { [UID]: { [Z.id]: cloudDoc(Z, NOW - 30_000) } } } });
    test('yerel değişmemişse silinir; değişmişse kalır ve yeniden gönderilir', async ({ page }) => {
      await openApp(page, seed);
      await signInHeld(page);
      await cachePhaseAsserts(page);
      await serverPhaseAsserts(page);
    });
  });

  test.describe('önbellekte eski kopyalar var (removed değişiklikleri)', () => {
    test.use({ cloudInit: {
      cacheFirst: 'hold',
      cacheDocs: { [UID]: { [X.id]: cloudDoc(X, NOW - 100_000), [Y.id]: cloudDoc(Y_OLD, NOW - 100_000) } },
      docs: { [UID]: { [Z.id]: cloudDoc(Z, NOW - 30_000) } },
    } });
    test('aynı sonuç: X silinir, Y korunur ve yeniden gönderilir', async ({ page }) => {
      await openApp(page, seed);
      await signInHeld(page);
      await cachePhaseAsserts(page);
      expect((await localById(page, Y.id)).note, 'önbellekteki eski Y yerel değişikliği ezmez').toBe('Y yerelde değişti');
      await serverPhaseAsserts(page);
    });
  });
});

test('TR-198 çevrimdışı → çevrimiçi: nokta kırmızı + uyarı, işlem yerelde kalır, bağlanınca gönderilir', async ({ page, context }) => {
  await openApp(page, { idb: F1 });
  await signInViaUi(page);
  await context.setOffline(true);
  await expect.poll(() => cloudStatus(page)).toBe('offline');
  await expect(page.locator('#sync-btn span')).toHaveAttribute('style', /background:\s*var\(--red\)/);
  await openSyncMenu(page);
  await expect(page.locator('#sync-menu-status')).toHaveText('⚠ Çevrimdışı — bağlanınca gönderilecek');
  await page.keyboard.press('Escape');

  await gotoTab(page, '+ Ekle');
  await addOpenTrade(page, { symbol: { custom: 'OFFLINE1' }, entry: 100, sl: 95, pos: 10 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 6, 'IndexedDB 6 kayıt');
  await expect.poll(() => page.evaluate(() => window.__fakeCloud.pendingOffline), { message: 'yazma kuyrukta' }).toBe(1);
  expect(Object.keys(await dumpCloud(page, UID))).toHaveLength(5);
  expect(await cloudStatus(page)).toBe('offline');

  await context.setOffline(false);
  await expect.poll(async () => Object.keys(await dumpCloud(page, UID)).length).toBe(6);
  await expect.poll(() => cloudStatus(page)).toBe('ok');
  await expect(page.locator('#sync-btn span')).toHaveAttribute('style', /background:\s*var\(--green\)/);
  const t = (await getTrades(page)).find(x => x.symbol === 'OFFLINE1');
  expect((await syncedMap(page, UID))[t.id]).toBe(tradeHash(t));
});
