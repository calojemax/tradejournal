// Aşama 3, Kart 3.4 — uygulama içi hesap silme (src/sync/account-delete.js + src/ui/account-delete-dialog.js) ve
// A3-15 tembel Firebase yüklemesi. Taklit bulut: tests/helpers/cloud-fake.js (gerçek Firebase'e bağlanılmaz).
// Aynı akış gerçek SDK ile Firebase Emulator'da da doğrulandı (rapor §5: docs/raporlar/asama3-kart34-silme.md).
//  HS-01 düğme yalnızca girişliyken            HS-02 tam akış (yedek, belgeler, Auth, yerel anahtarlar, B'ye dokunulmaz)
//  HS-03 "bu cihazdaki kopyayı da sil"          HS-04 iptal her adımda hiçbir şeyi değiştirmez
//  HS-05 auth/requires-recent-login yolu         HS-06 eski giriş → veriden ÖNCE yeniden giriş; başka hesap seçilirse ret
//  HS-07 500'lük toplu yazma sınırı             HS-08 ağ kesildi → yarım kaldı → yenile → tekrar dene / vazgeç
//  HS-09 ?hesap-sil=1 bağlantısı yalnızca pencereyi açar   HS-10 users/{uid} kök belgesi   HS-11 web silme sayfası
//  LZ-01..03 tembel yükleme (girişsiz Firestore yok, oturumla hemen, önceki oturum önbelleği temizliği)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, getTrades, expectToast, readIDB, waitReady, loadFixture } from '../helpers/app.mjs';
import { USER_A, USER_B, signInViaUi, openSyncMenu, dumpCloud, cloudDoc, syncedMap } from '../helpers/cloud.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const F1 = loadFixture('f1-basic.json');
const LOCAL = F1.slice(0, 2);                                   // bu cihazda: BTC, ALTIN
const CLOUD_ONLY = { ...F1[2], id: 1797000000001, symbol: 'ETH', note: 'girişte buluttan iner' };
const LOCAL_AFTER = ['ALTIN', 'BTC', 'ETH'];                    // ilk senkrondan sonra bu cihazda
const B_TRADE = { ...F1[3], id: 1797000000002, symbol: 'SOL', note: 'B hesabı' };
const T0 = Date.parse('2026-12-20T10:00:00Z');

/** A: bulutta 1 yalnız-bulut işlemi (+ giriş sonrası yerel 2 işlem gönderilir); B: kendi verisi ve senkron haritası. */
const cloudInit = (extra = {}) => ({
  persist: true,
  docs: { [USER_A.uid]: { [CLOUD_ONLY.id]: cloudDoc(CLOUD_ONLY, T0) }, [USER_B.uid]: { [B_TRADE.id]: cloudDoc(B_TRADE, T0) } },
  ...extra,
});
const B_KEYS = { [`tradelog_sync_${USER_B.uid}`]: { [B_TRADE.id]: 'x1' }, [`tradelog_fit_${USER_B.uid}`]: { [B_TRADE.id]: { l: 'a', c: 'x1' } } };

const allLs = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith('tradelog_')).sort().map(k => [k, localStorage.getItem(k)])));
const fake = (page, fn, arg) => page.evaluate(([f, a]) => window.__fakeCloud[f](a), [fn, arg]);
const deletion = page => page.evaluate(() => window.__fakeCloud.deletion);
const authUser = page => page.evaluate(() => window.__fakeCloud.user && window.__fakeCloud.user.uid);

async function setup(page, { ls = {} } = {}) {
  await openApp(page, { idb: LOCAL, ls: { ...B_KEYS, ...ls } });
  await signInViaUi(page, USER_A);
  await expect.poll(async () => Object.keys(await dumpCloud(page, USER_A.uid)).length).toBe(3);
}
async function openDialog(page) {
  await openSyncMenu(page);
  await expect(page.locator('#account-delete-btn')).toBeVisible();
  await page.click('#account-delete-btn');
  await expect(page.locator('#account-delete-modal')).toHaveClass(/open/);
}
async function confirmAndStart(page, { backup = true, keepLocal = true, text = 'SİL' } = {}) {
  if (!backup) await page.uncheck('#ad-backup');
  await page.check(keepLocal ? '#ad-local-keep' : '#ad-local-delete');
  await expect(page.locator('#ad-start')).toBeDisabled();
  await page.fill('#ad-confirm', text);
  await expect(page.locator('#ad-start')).toBeEnabled();
  await page.click('#ad-start');
}
/** Bulut, Auth ve yerel durumun anlık görüntüsü (iptal testleri: önce/sonra aynı olmalı). */
const snapshot = async page => ({
  cloudA: await dumpCloud(page, USER_A.uid), cloudB: await dumpCloud(page, USER_B.uid),
  user: await authUser(page), ls: await allLs(page), trades: (await getTrades(page)).map(t => t.id).sort(),
  deleted: (await deletion(page)).deleted, status: await page.evaluate(() => cloud.status),
});

test.use({ cloudInit: cloudInit() });

test('HS-01 "Hesabımı sil" yalnızca girişliyken görünür; girişsiz ⇅ YEDEK menüsünde yok', async ({ page, errors }) => {
  await openApp(page, { idb: LOCAL });
  await page.click('#backup-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
  await expect(page.locator('#account-delete-btn')).toBeHidden();
  expect(await page.evaluate(() => typeof openAccountDeletion)).toBe('function');
  // Konsoldan çağrılsa bile girişsiz pencere açılmaz
  await page.evaluate(() => openAccountDeletion());
  await expectToast(page, 'Hesabını silmek için önce ☁ GİRİŞ ile giriş yap');
  await expect(page.locator('#account-delete-modal')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await signInViaUi(page, USER_A);
  await openSyncMenu(page);
  await expect(page.locator('#account-delete-btn')).toBeVisible();
  expect(errors.page).toEqual([]);
});

test('HS-02 tam akış: yedek (yerel + yalnız-bulut) iner, A\'nın belgeleri ve Auth kullanıcısı silinir, yerel izler temizlenir, B\'ye dokunulmaz, yerel kopya girişsiz kalır', async ({ page, errors }) => {
  await setup(page);
  expect(await syncedMap(page, USER_A.uid)).not.toBeNull();
  const before = await snapshot(page);
  await openDialog(page);
  await expect(page.locator('#ad-body')).toContainText('bulut verilerin (tüm işlem kayıtları ve görselleri) kalıcı olarak silinir');
  await expect(page.locator('#ad-body')).toContainText('Bu cihazdaki veriler (3 işlem)');
  await expect(page.locator('#ad-backup')).toBeChecked();          // yedek varsayılan işaretli
  await expect(page.locator('#ad-local-keep')).toBeChecked();      // yerel kopya varsayılan: sakla
  const [dl] = await Promise.all([page.waitForEvent('download'), confirmAndStart(page)]);
  await expect(page.locator('#ad-done')).toContainText('Hesabın ve bulut verilerin (3 kayıt) silindi');
  await expect(page.locator('#ad-done')).toContainText('girişsiz olarak duruyor');

  // Yedek: bu cihazdaki 3 işlem (yalnızca bulutta olan işlemin yedeğe girmesi: HS-08), uygulamanın yedek biçiminde
  expect(dl.suggestedFilename()).toMatch(/^tradelog-yedek-\d{4}-\d{2}-\d{2}\.json$/);
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  expect(backup.map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  expect(backup.find(t => t.symbol === 'ETH')).toEqual(CLOUD_ONLY);

  // Bulut: A boş, B aynen; Auth: A silindi; toplu yazma kullanıldı
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(await dumpCloud(page, USER_B.uid)).toEqual(before.cloudB);
  const d = await deletion(page);
  expect(d.deleted).toEqual([USER_A.uid]);
  expect(d.batches).toEqual([3]);
  expect(await authUser(page)).toBeNull();
  const log = await page.evaluate(() => window.__fakeCloud.log());
  expect(log.filter(e => e.op === 'batch-delete').every(e => e.uid === USER_A.uid)).toBe(true);

  // Yerel: A'nın anahtarları ve Firestore önbelleği gitti, B'ninkiler aynen; işlemler girişsiz durur
  const ls = await allLs(page);
  for (const k of [`tradelog_sync_${USER_A.uid}`, `tradelog_fit_${USER_A.uid}`, `tradelog_acctdel_${USER_A.uid}`, 'tradelog_fscache_owner']) expect(ls[k], k).toBeUndefined();
  expect(ls[`tradelog_sync_${USER_B.uid}`]).toBe(before.ls[`tradelog_sync_${USER_B.uid}`]);
  expect(ls[`tradelog_fit_${USER_B.uid}`]).toBe(before.ls[`tradelog_fit_${USER_B.uid}`]);
  expect(await page.evaluate(() => window.__fakeCloud.idbRaw())).toBeNull();
  expect((await getTrades(page)).map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  expect((await readIDB(page)).map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  await page.click('#ad-close');
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await expect(page.locator('#backup-btn')).toBeVisible();
  expect(await page.evaluate(() => cloud.status)).toBe('off');

  // Yenileme: oturum yok, yerel kayıtlar yerinde, bulut boş kalır (yeniden gönderim yok)
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await expect(page.locator('#stat-total')).toHaveText('3 (2⏳)');
  await page.waitForTimeout(300);
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(errors.page).toEqual([]);
  expect(errors.console).toEqual([]);
});

test('HS-03 "bu cihazdaki kopyayı da sil": yedeksiz; yerel işlemler ve eski yedek anahtarları da silinir', async ({ page, errors }) => {
  await setup(page, { ls: { tradelog_v3_backup: '[]' } });
  let downloads = 0;
  page.on('download', () => downloads++);
  await openDialog(page);
  await confirmAndStart(page, { backup: false, keepLocal: false, text: 'sil' }); // küçük harf de kabul
  await expect(page.locator('#ad-done')).toContainText('Bu cihazdaki işlemler de silindi');
  expect(downloads).toBe(0);
  expect(await getTrades(page)).toEqual([]);
  expect(await readIDB(page)).toEqual([]);
  const ls = await allLs(page);
  expect(ls.tradelog_v3).toBeUndefined();
  expect(JSON.parse(ls.tradelog_v3_backup || '[]')).toEqual([]);
  expect(ls[`tradelog_sync_${USER_B.uid}`]).toBeDefined();
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(Object.keys(await dumpCloud(page, USER_B.uid))).toEqual([String(B_TRADE.id)]);
  await expect(page.locator('#stat-total')).toHaveText('0');
  expect(errors.page).toEqual([]);
});

test('HS-04 iptal her adımda hiçbir şeyi değiştirmez (açıklama, yanlış onay metni, arka plan, yeniden giriş)', async ({ page, errors }) => {
  await setup(page);
  const before = await snapshot(page);
  let downloads = 0;
  page.on('download', () => downloads++);

  // a) açıklama ekranında İPTAL
  await openDialog(page);
  await page.click('#ad-cancel');
  await expect(page.locator('#account-delete-modal')).not.toHaveClass(/open/);
  // b) yanlış metin → düğme kapalı; Enter/klik hiçbir şey yapmaz; arka plana tıklayınca kapanır
  await openDialog(page);
  for (const t of ['', 'SILL', 'evet', 'S İ L', 'DELETE']) {
    await page.fill('#ad-confirm', t);
    await expect(page.locator('#ad-start')).toBeDisabled();
  }
  await page.locator('#ad-start').dispatchEvent('click'); // devre dışı düğmeye zorla tıklama da başlatmaz
  await page.mouse.click(5, 5);
  await expect(page.locator('#account-delete-modal')).not.toHaveClass(/open/);
  // c) yeniden giriş istendiğinde İPTAL (son giriş eski)
  await fake(page, 'ageSignIn', 10 * 60 * 1000);
  await openDialog(page);
  await confirmAndStart(page);
  await expect(page.locator('#ad-reauth-msg')).toContainText('yeniden giriş yapman gerekiyor');
  await page.click('#ad-reauth-cancel');
  await expect(page.locator('#ad-cancelled')).toHaveText('Yeniden giriş iptal edildi. Hiçbir şey silinmedi.');
  // d) yeniden giriş penceresi kapatıldı (popup-closed) → İPTAL
  await page.fill('#ad-confirm', 'SİL');
  await page.click('#ad-start');
  await fake(page, 'failReauth', 'auth/popup-closed-by-user');
  await page.click('#ad-reauth-btn');
  await expect(page.locator('#ad-reauth-error')).toHaveText('Yeniden giriş iptal edildi.');
  await page.click('#ad-reauth-cancel');
  await page.click('#ad-cancel');

  const after = await snapshot(page);
  expect(after).toEqual({ ...before, ls: after.ls });
  // tradelog_sync_{A} içeriği aynı; yeni anahtar (silme işareti) yok
  expect(after.ls).toEqual(before.ls);
  expect(downloads, 'yedek yalnızca silme başlarken iner').toBe(0);
  expect(await page.evaluate(() => cloud.deleting)).toBe(false);
  // Senkron sürüyor: yeni bir uzak değişiklik yerelde görünür
  await page.evaluate(([uid, t]) => window.__fakeCloud.remoteSet(uid, t.id, t), [USER_A.uid, { ...F1[4], id: 1797000000009, symbol: 'XRP' }]);
  await expect.poll(async () => (await getTrades(page)).some(t => t.symbol === 'XRP')).toBe(true);
  expect(errors.page).toEqual([]);
});

test('HS-05 auth/requires-recent-login: belgeler silinir, yeniden giriş istenir, sonra Auth silinir', async ({ page, errors }) => {
  await setup(page);
  await fake(page, 'requireRecentLogin', true);
  await openDialog(page);
  await confirmAndStart(page, { backup: false });
  await expect(page.locator('#ad-reauth-msg')).toHaveText('Bulut verilerin silindi. Hesabı silmek için Google hesabınla yeniden giriş yapman gerekiyor.');
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(await authUser(page)).toBe(USER_A.uid);
  expect(await page.evaluate(k => !!localStorage.getItem(k), `tradelog_acctdel_${USER_A.uid}`)).toBe(true);
  await page.click('#ad-reauth-btn');
  await expect(page.locator('#ad-done')).toBeVisible();
  expect((await deletion(page)).reauths).toBe(1);
  expect((await deletion(page)).deleted).toEqual([USER_A.uid]);
  expect(await page.evaluate(k => localStorage.getItem(k), `tradelog_acctdel_${USER_A.uid}`)).toBeNull();
  expect(errors.page).toEqual([]);
});

test('HS-05b requires-recent-login sırasında yeniden giriş iptal → yarım kaldı mesajı, TEKRAR DENE ile tamamlanır', async ({ page }) => {
  await setup(page);
  await fake(page, 'requireRecentLogin', true);
  await openDialog(page);
  await confirmAndStart(page, { backup: false });
  await page.click('#ad-reauth-cancel');
  await expect(page.locator('#ad-error')).toContainText('Bulut verilerin silindi ama hesabın henüz silinmedi');
  await expect(page.locator('#ad-abandon')).toBeVisible();
  await page.click('#ad-retry');
  await page.click('#ad-reauth-btn');
  await expect(page.locator('#ad-done')).toBeVisible();
  expect(await authUser(page)).toBeNull();
});

test('HS-06 son giriş eskiyse yeniden giriş VERİDEN ÖNCE istenir; başka Google hesabı seçilirse reddedilir', async ({ page }) => {
  await setup(page);
  await fake(page, 'ageSignIn', 30 * 60 * 1000);
  await openDialog(page);
  await confirmAndStart(page, { backup: false });
  await expect(page.locator('#ad-reauth-msg')).toContainText('silmeden önce');
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(3); // henüz hiçbir şey silinmedi
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), USER_B);
  await page.click('#ad-reauth-btn');
  await expect(page.locator('#ad-reauth-error')).toContainText('Farklı bir Google hesabı seçildi');
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(3);
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), USER_A);
  await page.click('#ad-reauth-btn');
  await expect(page.locator('#ad-done')).toBeVisible();
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(Object.keys(await dumpCloud(page, USER_B.uid))).toHaveLength(1);
});

test.describe('çok belge', () => {
  const many = Object.fromEntries(Array.from({ length: 1203 }, (_, i) => {
    const t = { ...F1[4], id: 1700000000000 + i, symbol: 'XRP', note: 'n' + i };
    return [String(t.id), cloudDoc(t, T0)];
  }));
  test.use({ cloudInit: cloudInit({ docs: { [USER_A.uid]: many, [USER_B.uid]: { [B_TRADE.id]: cloudDoc(B_TRADE, T0) } } }) });
  test('HS-07 1203 belge 500\'lük toplu yazmalarla (500+500+203) silinir', async ({ page }) => {
    test.setTimeout(60_000);
    await openApp(page, { idb: [] });
    await signInViaUi(page, USER_A);
    await expect.poll(async () => Object.keys(await dumpCloud(page, USER_A.uid)).length).toBe(1203);
    await openDialog(page);
    await confirmAndStart(page, { backup: false, keepLocal: false });
    await expect(page.locator('#ad-done')).toContainText('1203 kayıt', { timeout: 20_000 });
    expect((await deletion(page)).batches).toEqual([500, 500, 203]);
    expect(await dumpCloud(page, USER_A.uid)).toEqual({});
    expect(Object.keys(await dumpCloud(page, USER_B.uid))).toHaveLength(1);
  });
});

test('HS-08 ağ kesildi: yarım kaldı → yenilemede senkron başlamaz, yerel kopya korunur → yedek (yalnız-bulut dahil) + devam tamamlar', async ({ page, context, errors }) => {
  await setup(page);
  await fake(page, 'failNextCommit', 'unavailable'); // ilk toplu yazma sunucuya ulaşamadı
  await openDialog(page);
  await confirmAndStart(page, { backup: false });
  await expect(page.locator('#ad-error')).toContainText('Sunucuya ulaşılamadı');
  await expect(page.locator('#ad-error')).toContainText('Silme yarım kaldı');
  expect(await page.evaluate(k => JSON.parse(localStorage.getItem(k)).step, `tradelog_acctdel_${USER_A.uid}`)).toBe('trades');
  expect(await page.evaluate(() => [cloud.deleting, cloud.status, !!cloud.unsub])).toEqual([true, 'deleting', false]);

  // Yenile: oturum açık ama senkron başlamaz (bulutta kalanlar indirilmez, yerel kopya "silindi" sanılıp silinmez)
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  await expect.poll(() => page.evaluate(() => cloud.status)).toBe('deleting');
  // Başka bir cihaz bu arada buluta yeni bir işlem yazdı: senkron durduğu için bu cihaza inmez
  const OTHER = { ...F1[4], id: 1797000000007, symbol: 'XRP', note: 'başka cihaz' };
  await page.evaluate(([uid, t]) => window.__fakeCloud.remoteSet(uid, t.id, t), [USER_A.uid, OTHER]);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [cloud.unsub, cloud.initialSynced])).toEqual([null, false]);
  expect((await getTrades(page)).map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  await openSyncMenu(page);
  await expect(page.locator('#sync-menu-status')).toHaveText('⚠ Hesap silme sürüyor ya da yarım kaldı — senkron durduruldu');
  await page.click('#account-delete-btn');
  await expect(page.locator('#ad-title')).toHaveText('🗑 Hesap silme yarım kaldı');
  await expect(page.locator('#ad-resume-note')).toBeVisible();

  // Çevrimdışı: başlatılamaz, durum değişmez
  await context.setOffline(true);
  await page.fill('#ad-confirm', 'SİL');
  await page.click('#ad-start');
  await expect(page.locator('#ad-error')).toContainText('İnternet bağlantısı yok');
  await page.click('#ad-close');
  await context.setOffline(false);
  // Yeniden: yedek işaretli → bu cihazdaki 3 + yalnızca bulutta olan XRP
  await openDialog(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), confirmAndStart(page)]);
  await expect(page.locator('#ad-done')).toBeVisible();
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  expect(backup.map(t => t.symbol).sort()).toEqual([...LOCAL_AFTER, 'XRP']);
  expect(backup.find(t => t.symbol === 'XRP')).toEqual(OTHER);
  expect(await dumpCloud(page, USER_A.uid)).toEqual({});
  expect(await authUser(page)).toBeNull();
  expect(await page.evaluate(k => localStorage.getItem(k), `tradelog_acctdel_${USER_A.uid}`)).toBeNull();
  expect((await getTrades(page)).map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  expect(Object.keys(await dumpCloud(page, USER_B.uid))).toHaveLength(1);
  expect(errors.page).toEqual([]);
});

test('HS-08b ağ kesildi (onay gelmiyor) → zaman aşımı; VAZGEÇ: senkron sürer, bulut bu cihazdan geri yüklenir, yerel kayıp yok', async ({ page }) => {
  test.setTimeout(60_000);
  await setup(page);
  await fake(page, 'hangCommits', true);
  await openDialog(page);
  await confirmAndStart(page, { backup: false });
  await expect(page.locator('#ad-status')).toContainText('Bulut verilerin siliniyor');
  await page.clock.runFor(21_000); // zaman aşımı (20 sn); saat fikstürde kurulu
  await expect(page.locator('#ad-error')).toContainText('Sunucu yanıt vermedi');
  // Bekleyen toplu yazma ağ gelince yine uygulanır (gerçek SDK'da da kuyrukta kalır)
  await fake(page, 'hangCommits', false);
  await expect.poll(async () => Object.keys(await dumpCloud(page, USER_A.uid)).length).toBe(0);
  await page.click('#ad-abandon');
  await expectToast(page, 'Hesap silmeden vazgeçildi — senkron yeniden başladı');
  await expect.poll(async () => Object.values(await dumpCloud(page, USER_A.uid)).map(d => JSON.parse(d.data).symbol).sort()).toEqual(LOCAL_AFTER);
  expect((await getTrades(page)).map(t => t.symbol).sort()).toEqual(LOCAL_AFTER);
  expect(await authUser(page)).toBe(USER_A.uid);
  expect(await page.evaluate(k => localStorage.getItem(k), `tradelog_acctdel_${USER_A.uid}`)).toBeNull();
  await expect.poll(() => page.evaluate(() => cloud.status)).toBe('ok');
});

test('HS-09 ?hesap-sil=1 bağlantısı: girişsizken giriş ister, girişten sonra YALNIZCA pencereyi açar (silme yok)', async ({ page, baseURL }) => {
  await openApp(page, { idb: LOCAL });
  await page.goto(new URL('./?hesap-sil=1', baseURL).href);
  await waitReady(page);
  await expectToast(page, 'Hesabını silmek için önce ☁ GİRİŞ ile giriş yap; ardından silme penceresi açılır');
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), USER_A);
  await page.click('#sync-btn');
  await expect(page.locator('#account-delete-modal')).toHaveClass(/open/);
  await expect(page.locator('#ad-start')).toBeDisabled();
  await page.waitForTimeout(300);
  expect(Object.keys(await dumpCloud(page, USER_A.uid)).length).toBeGreaterThan(0);
  expect((await deletion(page)).deleted).toEqual([]);
  await page.click('#ad-cancel');
  // Oturum açıkken bağlantı: pencere hemen açılır
  await page.goto(new URL('./#hesap-sil', baseURL).href);
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#account-delete-modal')).toHaveClass(/open/);
});

test.describe('users/{uid} kök belgesi', () => {
  test.use({ cloudInit: cloudInit({ userDocs: { [USER_A.uid]: { schema: 1 }, [USER_B.uid]: { schema: 1 } } }) });
  test('HS-10 users/{uid} varsa silinir; B\'ninki kalır', async ({ page }) => {
    await setup(page);
    await openDialog(page);
    await confirmAndStart(page, { backup: false });
    await expect(page.locator('#ad-done')).toBeVisible();
    expect(await page.evaluate(u => window.__fakeCloud.userDoc(u), USER_A.uid)).toBeNull();
    expect(await page.evaluate(u => window.__fakeCloud.userDoc(u), USER_B.uid)).toEqual({ schema: 1 });
  });
});
test.describe('users/{uid} okuma izni yok (kurallar bilinmiyor — K7)', () => {
  test.use({ cloudInit: cloudInit({ userDocDenied: true }) });
  test('HS-10b kök belgeye izin yoksa atlanır, silme yine tamamlanır', async ({ page, errors }) => {
    await setup(page);
    await openDialog(page);
    await confirmAndStart(page, { backup: false });
    await expect(page.locator('#ad-done')).toBeVisible();
    expect(await authUser(page)).toBeNull();
    expect(errors.page).toEqual([]);
  });
});

test('HS-11 web silme sayfası (hesap-silme.html): dist\'te, betiksiz, uygulamadaki silme penceresine bağlanır', async ({ page, baseURL }) => {
  const src = fs.readFileSync(path.join(ROOT, 'hesap-silme.html'), 'utf8');
  expect(src).not.toMatch(/<script/i);
  await page.goto(new URL('./hesap-silme.html', baseURL).href);
  await expect(page.locator('h1')).toHaveText('TradeLog — Hesap ve veri silme');
  for (const id of ['#web', '#app', '#silinen', '#kalan', '#destek']) await expect(page.locator(id)).toBeVisible();
  await expect(page.locator('#open-delete')).toHaveAttribute('href', './?hesap-sil=1');
  await page.click('#open-delete');
  await waitReady(page);
  await expectToast(page, 'Hesabını silmek için önce ☁ GİRİŞ ile giriş yap; ardından silme penceresi açılır');
});

test.describe('A3-15 tembel yükleme', () => {
  test('LZ-01 girişsiz: Firestore parçası hiç yüklenmez, Auth boşta bir kez yüklenir; ☁ GİRİŞ sonrası Firestore yüklenir', async ({ page }) => {
    await openApp(page, { idb: LOCAL });
    await expect.poll(() => page.evaluate(() => window.__fakeCloud.sdkLoads)).toEqual({ auth: 1, firestore: 0 });
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => [window.__fakeCloud.sdkLoads.firestore, cloud.db, window.__fakeCloud.persistence.calls.length])).toEqual([0, null, 0]);
    await signInViaUi(page, USER_A);
    expect(await page.evaluate(() => window.__fakeCloud.sdkLoads)).toEqual({ auth: 1, firestore: 1 });
  });
});
test.describe('A3-15 kayıtlı oturum', () => {
  test.use({ cloudInit: { user: USER_A, docs: { [USER_A.uid]: { [CLOUD_ONLY.id]: cloudDoc(CLOUD_ONLY, T0) } } } });
  test('LZ-02 kayıtlı oturumla açılış: Auth hemen, Firestore oturum açılınca; senkron tamamlanır', async ({ page }) => {
    await openApp(page, { idb: LOCAL });
    await expect.poll(() => page.evaluate(() => cloud.status)).toBe('ok');
    expect(await page.evaluate(() => window.__fakeCloud.sdkLoads)).toEqual({ auth: 1, firestore: 1 });
    expect((await getTrades(page)).map(t => t.symbol).sort()).toEqual(['ALTIN', 'BTC', 'ETH']);
  });
});
test('LZ-03 oturum başka yerden kapanmış ama önceki oturumun Firestore önbelleği duruyor: Firestore yüklenip önbellek silinir', async ({ page }) => {
  await openApp(page, { idb: LOCAL, ls: { tradelog_fscache_owner: 'uid-eski', __fakefs_idb: { docs: { 'uid-eski': { 1: { data: '{}', u: 1 } } }, targets: {} } } });
  await expect.poll(() => page.evaluate(() => window.__fakeCloud.sdkLoads)).toEqual({ auth: 1, firestore: 1 });
  await expect.poll(() => page.evaluate(() => [localStorage.getItem('tradelog_fscache_owner'), window.__fakeCloud.idbRaw()])).toEqual([null, null]);
});
