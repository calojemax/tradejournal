// P0 duman — 2.18 Service worker ve çevrimdışı açılış
// Bu dosya service worker'a izin verir (diğerleri 'block').
import { test, expect } from '../helpers/fixtures.mjs';
import { waitReady, getTrades, expectToast, gotoTab, card, addOpenTrade, pollIDB } from '../helpers/app.mjs';

test.use({ serviceWorkers: 'allow' });

async function waitForSwControl(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  // sw.js clients.claim() çağırıyor; ilk açılışta denetim yeniden yüklemeden gelir
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

// sw.js önbellek adı acil düzeltmede tradelog-v2 → tradelog-v3 oldu (8e2fdd9).
test('TR-220 service worker kaydı ve önbellek', async ({ page, baseURL }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain('tradelog-v3');
  const urls = await page.evaluate(async () => (await (await caches.open('tradelog-v3')).keys()).map(r => r.url));
  for (const p of ['', 'index.html', 'manifest.json']) expect(urls).toContain(new URL(p, baseURL).href);
});

test('TR-221 çevrimdışı açılış', async ({ page, context, net }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain('tradelog-v3');
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);

  net.offline = true;              // CDN/Firebase/fonts istekleri de kesilir
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  // Stiller çevrimdışı da uygulanmalı (Kart 3: CSS index.html'e gömülü; ayrı dosya olsaydı SW önbelleğinde olmazdı)
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 15)');
  await gotoTab(page, 'Journal');
  await expect(card(page, 'BTC')).toBeVisible();
  // çevrimdışıyken işlem eklenebilir
  await gotoTab(page, '+ Ekle');
  await addOpenTrade(page, { symbol: 'ETH', entry: 50 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 2);
  expect((await getTrades(page)).map(t => t.symbol)).toEqual(['ETH', 'BTC']);
  await context.setOffline(false);
});
