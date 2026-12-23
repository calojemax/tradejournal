// P0 duman — 2.15 Google giriş/çıkış, 2.16 Firestore senkronu, 2.13 JSON (Firebase compat taklidi ile)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, lsGet, gotoTab } from '../helpers/app.mjs';
import { USER_A, USER_B, signInViaUi, openSyncMenu, dumpCloud, cloudStatus } from '../helpers/cloud.mjs';

const F1 = loadFixture('f1-basic.json');

test('TR-181 popup ile başarılı giriş', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await page.click('#sync-btn');
  await expectToast(page, '✓ Giriş yapıldı — senkronize ediliyor');
  await expect(page.locator('#sync-btn')).toHaveText('BULUT');
  await expect.poll(() => cloudStatus(page)).toBe('ok');
  // yeşil nokta
  await expect(page.locator('#sync-btn span')).toHaveAttribute('style', /background:\s*var\(--green\)/);
  await openSyncMenu(page);
  await expect(page.locator('#sync-menu-user')).toHaveText(USER_A.email);
  await expect(page.locator('#sync-menu-status')).toHaveText('✓ Senkronize');
});

// Acil düzeltmeyle (83a7cd3, G-19) bilinçli davranış değişikliği: çıkışta işlemler cihaz görünümünden
// temizlenir, hesabın bulutunda durur ve aynı hesapla girince geri gelir.
test('TR-185 çıkış: görünüm temizlenir, aynı hesapla girince işlemler geri gelir', async ({ page }) => {
  await openApp(page, { idb: F1 });
  const dialogs = answerDialogs(page, ['accept']);
  await signInViaUi(page);
  const beforeSignOut = await getTrades(page);       // gönderimden sonra (_u dahil)
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(5);
  await openSyncMenu(page);
  await page.click('#sync-menu-auth');
  await expectToast(page, 'Çıkış yapıldı');
  // Bekleyen gönderilmemiş değişiklik yok → yalnızca çıkış onayı sorulur, yedek indirilmez
  expect(dialogs).toHaveLength(1);
  expect(dialogs[0].message).toContain('Çıkış yapılsın mı?');
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await expect(page.locator('#sync-menu')).toBeHidden();
  expect(await page.evaluate(() => cloud.unsub)).toBeNull();
  // Cihaz görünümü boş; IndexedDB de boş; senkron haritası silindi
  expect(await getTrades(page)).toEqual([]);
  await expect(page.locator('#stat-total')).toHaveText('0');
  await gotoTab(page, 'Journal');
  await expect(page.locator('#trade-list .empty-state h3')).toHaveText('İşlem yok');
  await pollIDB(page, d => Array.isArray(d) && d.length === 0, 'IndexedDB []');
  expect(await lsGet(page, `tradelog_sync_${USER_A.uid}`)).toBeNull();
  // Veri hesabın bulutunda duruyor ve çıkıştan sonra buluta yazma olmuyor
  const logLen = await page.evaluate(() => window.__fakeCloud.log().length);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__fakeCloud.log().length)).toBe(logLen);
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(5);
  // Aynı hesapla tekrar giriş → işlemler aynı sırayla ve aynı içerikle geri gelir
  await signInViaUi(page, USER_A);
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(5);
  await expect(page.locator('#stat-total')).toHaveText('5 (2⏳)');
  expect(await getTrades(page)).toEqual(beforeSignOut);
  await pollIDB(page, d => d && d.length === 5, 'IndexedDB 5 kayıt');
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(5);
});

test('TR-190 ilk giriş göçü (bulut boş)', async ({ page }) => {
  const three = F1.slice(0, 3);
  await openApp(page, { idb: three });
  await signInViaUi(page);
  const docs = await dumpCloud(page, USER_A.uid);
  expect(Object.keys(docs).sort()).toEqual(three.map(t => String(t.id)).sort());
  for (const t of three) {
    const d = docs[String(t.id)];
    expect(typeof d.data).toBe('string');
    expect(typeof d.u).toBe('number');
    const parsed = JSON.parse(d.data);
    expect(parsed).toMatchObject({ ...t, _u: d.u });
  }
  const synced = JSON.parse(await lsGet(page, `tradelog_sync_${USER_A.uid}`));
  expect(Object.keys(synced)).toHaveLength(3);
  // eski hotfix S3: girişsiz işlemler buluta taşınınca yerelde de kalır
  expect((await getTrades(page)).map(t => t.id)).toEqual(three.map(t => t.id));
  await openSyncMenu(page);
  await expect(page.locator('#sync-menu-status')).toHaveText('✓ Senkronize');
});

test('TR-152 JSON yedek indirme', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await signInViaUi(page);
  await openSyncMenu(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sync-menu button:has-text("JSON yedek indir")')]);
  expect(dl.suggestedFilename()).toBe(`tradelog-yedek-${TODAY}.json`);
  await expectToast(page, '✓ Yedek indirildi (5 işlem)');
  expect(JSON.parse(fs.readFileSync(await dl.path(), 'utf8'))).toEqual(await getTrades(page));
});

test('TR-153 birleştirerek geri yükleme', async ({ page }) => {
  const [A, B, C] = [F1[0], F1[2], F1[3]];
  await openApp(page, { idb: [A, B] });
  const dialogs = answerDialogs(page, ['accept']);
  await signInViaUi(page);
  const B2 = { ...B, note: 'B yedekteki hali' };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tr153-')), 'yedek.json');
  fs.writeFileSync(file, JSON.stringify([B2, C]));
  await openSyncMenu(page);
  await page.setInputFiles('#json-restore-input', file);
  await expectToast(page, '✓ 1 eklendi, 1 güncellendi');
  expect(dialogs[0].message).toContain('2 işlem içeren yedek yüklensin mi?');
  const ids = (await getTrades(page)).map(t => t.id);
  expect(ids).toEqual([A.id, B.id, C.id].sort((x, y) => y - x));
  const db = await pollIDB(page, d => d && d.length === 3);
  expect(db.find(t => t.id === B.id).note).toBe('B yedekteki hali');
  // bulut gönderimi planlandı → C buluta ulaşır
  await expect.poll(async () => Object.keys(await dumpCloud(page, USER_A.uid)).length).toBe(3);
});

test('TR-161 girişliyken sıfırlama bulutu da siler', async ({ page }) => {
  await openApp(page, { idb: F1 });
  const dialogs = answerDialogs(page, ['accept']);
  await signInViaUi(page);
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(5);
  await page.click('button.btn-export:has-text("SIFIRLA")');
  await expectToast(page, '✓ Tüm veriler silindi');
  expect(dialogs[0].message).toContain('⚠️ Bulut hesabındaki veriler de silinir');
  await expect.poll(async () => Object.keys(await dumpCloud(page, USER_A.uid)).length).toBe(0);
});

test.describe('SDK yok', () => {
  test.use({ cloud: 'none' });
  test('TR-180 bulut servisi yüklenemedi uyarısı, uygulama çalışır', async ({ page, errors }) => {
    await openApp(page, { idb: F1 });
    expect(await page.evaluate(() => typeof firebase)).toBe('undefined');
    await page.click('#sync-btn');
    await expectToast(page, '⚠️ Bulut servisi yüklenemedi (internet?)');
    await expect(page.locator('#stat-total')).toHaveText('5 (2⏳)');
    expect(errors.page).toEqual([]);
  });
});

test('TR-188 [G-19] farklı hesapla girişte önceki hesabın işlemleri yeni hesaba sızmaz', async ({ page }) => {
  await openApp(page, { idb: F1.slice(0, 2) });
  answerDialogs(page, ['accept']);                 // çıkış onayı; sonrakiler (ör. "yüklensin mi?") → İptal
  await signInViaUi(page, USER_A);
  expect(Object.keys(await dumpCloud(page, USER_A.uid))).toHaveLength(2);
  await openSyncMenu(page);
  await page.click('#sync-menu-auth');
  await expectToast(page, 'Çıkış yapıldı');
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), USER_B);
  await page.click('#sync-btn');
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  // senkron otursun (ok/error) ya da en çok 5 sn bekle; ardından B'nin bulutu boş olmalı
  await page.waitForFunction(() => cloud.status === 'ok' || cloud.status === 'error', null, { timeout: 5000 }).catch(() => {});
  expect(Object.keys(await dumpCloud(page, USER_B.uid))).toEqual([]);
});
