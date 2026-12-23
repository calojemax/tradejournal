// Regresyon — hesap değiştirme sızıntısı (G-19 / TR-185, TR-188). Eski tests/hotfix/hesap-degistirme.test.js
// + mock-firebase.js'in 17 kontrolü (S1–S6). Taklit: tests/helpers/cloud-fake.js (persist: yenilemede
// oturum ve bulut sürer; çevrimdışıyken yazmalar sunucuya ulaşmaz). Gerçek Firebase'e bağlanılmaz.
// S3 → smoke TR-190'a birleştirildi (bulut + yerel kontrolü); S1'in ilk kontrolü smoke TR-188'de de var.
import fs from 'node:fs';
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import { openApp, waitReady, getTrades, expectToast, addOpenTrade, gotoTab } from '../helpers/app.mjs';
import { USER_A, USER_B, signInViaUi, signOutViaUi, cloudSymbols, cloudStatus } from '../helpers/cloud.mjs';

test.use({ cloudInit: { persist: true } });

/** Bütün onayları kabul eder; `reject.re` ile eşleşen mesajı reddeder. Gelen mesajları biriktirir. */
function dialogs(page) {
  const st = { seen: [], reject: null };
  page.on('dialog', d => {
    st.seen.push(d.message());
    return st.reject && st.reject.test(d.message()) ? d.dismiss() : d.accept();
  });
  return st;
}
const localSymbols = async page => (await getTrades(page)).map(t => t.symbol);

async function addTrade(page, sym) {
  await gotoTab(page, '+ Ekle');
  await addOpenTrade(page, { symbol: { custom: sym }, entry: 100, sl: 95, pos: 1 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
}
/** Girişliyken: işlem buluta ulaşana kadar bekler. */
async function addTradeSynced(page, sym, uid) {
  await addTrade(page, sym);
  await expect.poll(() => cloudSymbols(page, uid), { message: `${sym} → ${uid} bulutu` }).toContain(sym);
  await expect.poll(() => cloudStatus(page)).toBe('ok');
}
async function signOut(page) {
  await signOutViaUi(page);
  await expectToast(page, 'Çıkış yapıldı');
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
}
/** Eski (düzeltme öncesi) çıkışı taklit eder: yerel veri ve senkron haritası temizlenmeden oturum kapanır. */
async function rawSignOut(page) {
  await page.evaluate(() => window.__fakeCloud.signOutNow()); // SDK düzeyinde oturum kapanır (uygulamanın çıkış akışı atlanır)
  await page.waitForFunction(() => !cloud.user);
}

test('S1+S2+S4 A → çıkış → B → çıkış → A: hesaplar birbirine sızmaz; yenilemede çoğalma olmaz', async ({ page }) => {
  await openApp(page);
  dialogs(page);
  await signInViaUi(page, USER_A);
  await addTradeSynced(page, 'AAA1', USER_A.uid);
  expect(await cloudSymbols(page, USER_A.uid), 'Ön koşul: A bulutunda AAA1').toContain('AAA1');
  await signOut(page);

  // S1 — B hesabı
  await signInViaUi(page, USER_B);
  expect(await cloudSymbols(page, USER_B.uid), 'S1: B bulutunda A işlemi yok').not.toContain('AAA1');
  expect(await localSymbols(page), 'S1: B yerelinde A işlemi yok').not.toContain('AAA1');
  await expect(page.locator('body'), 'S1: B ekranında A işlemi yok').not.toContainText('AAA1');
  await addTradeSynced(page, 'BBB1', USER_B.uid);
  expect(await cloudSymbols(page, USER_B.uid), 'S1: B kendi işlemini kendi bulutuna yazar').toEqual(['BBB1']);
  await signOut(page);

  // S2 — A geri döner
  await signInViaUi(page, USER_A);
  await expect.poll(() => localSymbols(page), { message: 'S2: A dönünce AAA1 geri gelir' }).toContain('AAA1');
  const aCloud = await cloudSymbols(page, USER_A.uid);
  expect(aCloud, 'S2: A bulutu bozulmadı (AAA1 var)').toContain('AAA1');
  expect(aCloud, 'S2: A bulutu bozulmadı (BBB1 yok)').not.toContain('BBB1');
  expect(await localSymbols(page), 'S2: A ekranında B işlemi yok').not.toContain('BBB1');
  await expect(page.locator('body')).not.toContainText('BBB1');

  // S4 — sayfa yenileme
  const before = await localSymbols(page);
  await page.reload();
  await waitReady(page);
  await expect.poll(() => cloudStatus(page), { message: 'yenileme sonrası senkron ok' }).toBe('ok');
  expect(await page.evaluate(() => cloud.user && cloud.user.uid), 'S4: A oturumu sürer').toBe(USER_A.uid);
  const after = await localSymbols(page);
  expect(after, 'S4: yerel veri çoğalmadı').toEqual(before);
  expect(new Set(after).size, 'S4: yerelde yinelenen yok').toBe(after.length);
  expect(await cloudSymbols(page, USER_A.uid), 'S4: bulut çoğalmadı').toEqual(aCloud);
});

test('S5 eski sürümden kalan durum: A verisi + A senkron haritası yerelde iken B girişi', async ({ page }) => {
  await openApp(page);
  dialogs(page);
  await signInViaUi(page, USER_A);
  await addTradeSynced(page, 'ESKI1', USER_A.uid);
  await rawSignOut(page);
  await addTrade(page, 'HESAPSIZ1');                     // çıkıştan sonra girilen (hesapsız) işlem

  await signInViaUi(page, USER_B);
  await expect.poll(() => cloudSymbols(page, USER_B.uid), { message: 'S5: hesapsız işlem B bulutuna taşınır' }).toContain('HESAPSIZ1');
  expect(await cloudSymbols(page, USER_B.uid), 'S5: B bulutuna A işlemi (ESKI1) gitmez').not.toContain('ESKI1');

  await rawSignOut(page);
  await signInViaUi(page, USER_A);
  expect(await cloudSymbols(page, USER_A.uid), 'S5: A bulutundaki ESKI1 silinmedi').toContain('ESKI1');
  await expect.poll(() => localSymbols(page), { message: 'S5: A dönünce ESKI1 geri gelir' }).toContain('ESKI1');
});

test('S6 çevrimdışıyken gönderilemeyen değişiklik + çıkış: uyarı; İptal → oturum kalır; Tamam → önce JSON yedek', async ({ page, context }) => {
  await openApp(page);
  const dlg = dialogs(page);
  await signInViaUi(page, USER_A);
  await context.setOffline(true);
  await addTrade(page, 'GONDERILMEDI1');
  await expect.poll(() => page.evaluate(() => window.__fakeCloud.pendingOffline), { message: 'yazma sunucuya ulaşmadı' }).toBe(1);

  // 1. deneme: ikinci uyarı İptal
  dlg.reject = /gönderilemedi/;
  await signOutViaUi(page);
  await expect.poll(() => dlg.seen.length).toBe(2);
  expect(dlg.seen[0]).toContain('Çıkış yapılsın mı?');
  expect(dlg.seen[1]).toContain('1 işlem buluta henüz gönderilemedi');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => cloud.user && cloud.user.uid), 'S6: iptal → oturum sürer').toBe(USER_A.uid);
  expect(await localSymbols(page), 'S6: iptal → veri durur').toContain('GONDERILMEDI1');
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  expect(await cloudSymbols(page, USER_A.uid)).not.toContain('GONDERILMEDI1');

  // 2. deneme: Tamam → yedek iner, sonra çıkış
  dlg.reject = null; dlg.seen.length = 0;
  const download = page.waitForEvent('download');
  await signOutViaUi(page);
  const dl = await download;
  await expectToast(page, 'Çıkış yapıldı');
  expect(dlg.seen).toHaveLength(2);
  expect(dl.suggestedFilename()).toBe(`tradelog-yedek-${TODAY}.json`);
  // Yedek, görünüm temizlenmeden ÖNCE alındı: gönderilemeyen işlem içinde
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  expect(backup.map(t => t.symbol), 'S6: onay → önce JSON yedeği indi').toEqual(['GONDERILMEDI1']);
  expect(await page.evaluate(() => cloud.user)).toBeNull();
  expect(await getTrades(page)).toEqual([]);
  await context.setOffline(false);
});
