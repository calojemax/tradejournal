// Aşama 3, Kart 3.1 — platform algılama (src/platform.js) ve Capacitor kabuğundaki farklar.
// Yerel kabuk Playwright'ta taklit edilir: Capacitor'ın Android native bridge'i sayfa betiklerinden
// önce window.androidBridge ve window.Capacitor'ı (isNativePlatform → true) enjekte eder; aynısını
// addInitScript ile yapıyoruz. Web davranışı (taklitsiz) değişmemeli.
// Bu dosya service worker'a izin verir (kaydın yapılıp yapılmadığı ölçülüyor).
import { test, expect } from '../helpers/fixtures.mjs';
import { waitReady, gotoTab, addOpenTrade, expectToast, pollIDB } from '../helpers/app.mjs';

test.use({ serviceWorkers: 'allow' });

const fakeNativeShell = () => {
  window.androidBridge = { postMessage() {} };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
};

const registrations = page => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
const shotButtons = page => page.locator('#screenshot-drop-area + .shot-toolbar .shot-btn');

test('K31-01 web: platform işareti yok, SW kaydı ve "Ekrandan Al" (masaüstü) aynen', async ({ page }, info) => {
  await page.goto('./');
  await waitReady(page);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-platform'))).toBe(false);
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(await registrations(page)).toBe(1);
  await gotoTab(page, '+ Ekle');
  if (info.project.name === 'desktop-chromium') {
    await expect(shotButtons(page)).toHaveText(['🖥 Ekrandan Al', '📋 Yapıştır']);
  }
});

test('K31-02 yerel kabuk: SW kaydedilmez, "Ekrandan Al" gizli, girişsiz yerel mod çalışır', async ({ page }, info) => {
  await page.addInitScript(fakeNativeShell);
  await page.goto('./');
  await waitReady(page);
  expect(await page.evaluate(() => document.documentElement.dataset.platform)).toBe('android');
  // load olayından sonra kayıt yapılmadığını doğrula
  await page.waitForLoadState('load');
  await page.waitForTimeout(300);
  expect(await registrations(page)).toBe(0);
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBe(null);

  await gotoTab(page, '+ Ekle');
  if (info.project.name === 'desktop-chromium') {
    // Fare/dokunmatik ayrımı ne olursa olsun yerelde getDisplayMedia düğmesi yok; Yapıştır kalır.
    await expect(shotButtons(page)).toHaveText(['📋 Yapıştır']);
  }
  await expect(page.getByText('Ekrandan Al')).toHaveCount(0);

  // Firebase girişi olmadan (yerel mod) işlem eklenir ve IndexedDB'ye yazılır.
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);
});
