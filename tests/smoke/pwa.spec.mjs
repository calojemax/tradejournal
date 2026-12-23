// P0 duman — 2.18 Service worker ve çevrimdışı açılış
// Bu dosya service worker'a izin verir (diğerleri 'block').
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import { test, expect, TODAY, installCloud } from '../helpers/fixtures.mjs';
import { geciciSunucu } from '../helpers/gecici-sunucu.mjs';
import {
  waitReady, getTrades, expectToast, gotoTab, card, addOpenTrade, pollIDB, openApp, cropAndApply, loadFixture,
} from '../helpers/app.mjs';

test.use({ serviceWorkers: 'allow' });

async function waitForSwControl(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  // sw.js clients.claim() çağırıyor; ilk açılışta denetim yeniden yüklemeden gelir
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

// sw.js önbellek adı acil düzeltmede tradelog-v2 → tradelog-v3 (8e2fdd9), Kart 5'te tradelog-v4 oldu.
// Kart 5: derlenen her dosya (JS parçaları, CSS, woff2) dist/sw.js'teki BUILD_ASSETS listesinden
// kuruluşta önbelleğe alınır; SW denetimi (activate) kuruluş bittikten sonra gelir.
const CACHE = 'tradelog-v4';
const cachedUrls = page => page.evaluate(async c => (await (await caches.open(c)).keys()).map(r => r.url), CACHE);

test('TR-220 service worker kaydı ve önbellek', async ({ page, baseURL }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain(CACHE);
  expect(await page.evaluate(() => caches.keys())).toEqual([CACHE]);
  const urls = await cachedUrls(page);
  for (const p of ['', 'index.html', 'manifest.json']) expect(urls).toContain(new URL(p, baseURL).href);
  // derleme listesi: ilk yük + tembel parçalar + fontlar, hepsi önbellekte
  const sw = await (await page.request.get('sw.js')).text();
  const list = JSON.parse(sw.match(/^const BUILD_ASSETS = (\[.*\]);$/m)[1]);
  expect(list.some(a => /\/xlsx-[\w-]+\.js$/.test(a))).toBe(true);
  expect(list.some(a => /\/cropper-bundle-[\w-]+\.js$/.test(a))).toBe(true);
  expect(list.some(a => /\/cropper-bundle-[\w-]+\.css$/.test(a))).toBe(true);
  expect(list.filter(a => a.endsWith('.woff2')).length).toBeGreaterThanOrEqual(7);
  for (const a of list) expect(urls).toContain(new URL(a, baseURL).href);
});

test('TR-221 çevrimdışı açılış', async ({ page, context, net, browserName }) => {
  // Playwright WebKit sınırı: context.setOffline(true) iken service worker'lı sayfada page.reload()
  // "WebKit encountered an internal error" ile düşüyor (Kart 3.8, ilk CI koşusu). Gezinme SW'ye ulaşmadan
  // öykünme katmanında kesiliyor; aynı sw.js Chromium'da (bu test) ve sunucu gerçekten kapalıyken WebKit'te
  // (aşağıdaki "sunucu kapalı" testi) çevrimdışı açılıyor. WebKit kapsamı o testte; burada atlanır.
  test.skip(browserName === 'webkit', 'Playwright WebKit: setOffline + SW reload öykünme sınırı; eşdeğeri "TR-221 … sunucu kapalı" testi');
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  await expect.poll(() => page.evaluate(() => caches.keys())).toContain(CACHE);
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);

  net.offline = true;              // CDN/Firebase/fonts istekleri de kesilir
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  // Stiller çevrimdışı da uygulanmalı (Kart 5: CSS ayrı dosya, sw.js BUILD_ASSETS ile önbellekte)
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 15)');
  // Fontlar çevrimdışı da yükleniyor (eskiden Google Fonts; çevrimdışında sistem fontuna düşüyordu)
  expect(await loadedFonts(page)).toEqual(FONTS.map(() => true));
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

// Öykünmesiz çevrimdışı: uygulama kendi (geçici) sunucusundan açılır, SW önbelleği dolar, sonra sunucu
// süreci ÖLDÜRÜLÜR (bağlantı reddi). Bütün motorlarda koşar; WebKit'te TR-221'in yerini tutar.
// navigator.onLine burada true kalır (ağ arayüzü açık, yalnızca sunucu yok); bunu yukarıdaki test denetler.
test('TR-221 çevrimdışı açılış: sunucu kapalı (gerçek bağlantı kopması, öykünme yok)', async ({ browser, cloud }, info) => {
  const sunucu = await geciciSunucu();
  const u = info.project.use;
  const ctx = await browser.newContext({
    viewport: u.viewport, userAgent: u.userAgent, deviceScaleFactor: u.deviceScaleFactor, isMobile: u.isMobile,
    hasTouch: u.hasTouch, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', serviceWorkers: 'allow',
  });
  const dis = [];
  try {
    await installCloud(ctx, { cloud });
    await ctx.route(url => url.origin !== sunucu.origin, r => { dis.push(r.request().url()); return r.abort('blockedbyclient'); });
    const page = await ctx.newPage();
    await page.goto(sunucu.url);
    await waitReady(page);
    await waitForSwControl(page);
    await expect.poll(() => page.evaluate(() => caches.keys())).toContain(CACHE);
    // Bütün derleme parçaları önbellekte olsun (kurulum bitti → activate → denetim; yine de yokla)
    await expect.poll(async () => (await cachedUrls(page)).length).toBeGreaterThan(10);
    await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
    await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
    await pollIDB(page, d => d && d.length === 1);

    await sunucu.kapat();
    await expect(fetch(sunucu.url), 'sunucu gerçekten kapalı olmalı').rejects.toThrow();
    await page.reload();
    await waitReady(page);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 15)');
    expect(await loadedFonts(page)).toEqual(FONTS.map(() => true));
    await gotoTab(page, 'Journal');
    await expect(card(page, 'BTC')).toBeVisible();
    // Yeni sekmede ikinci açılış (soğuk gezinme, SW önbelleğinden)
    const ikinci = await ctx.newPage();
    await ikinci.goto(sunucu.url);
    await waitReady(ikinci);
    await expect(card(ikinci, 'BTC')).toHaveCount(1);
    await ikinci.close();
    // Sunucu yokken işlem eklenebilir
    await gotoTab(page, '+ Ekle');
    await addOpenTrade(page, { symbol: 'ETH', entry: 50 });
    await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
    await pollIDB(page, d => d && d.length === 2);
    expect((await getTrades(page)).map(t => t.symbol)).toEqual(['ETH', 'BTC']);
    expect(dis, 'dış ağa istek olmamalı').toEqual([]);
  } finally {
    await ctx.close();
    await sunucu.kapat();
  }
});

// Kullanılan aileler ve ağırlıklar (eski Google Fonts bağlantısıyla aynı). Türkçe karakterli metin
// latin + latin-ext alt kümelerini birlikte ister.
const FONTS = ['400 12px "Space Mono"', '700 12px "Space Mono"',
  ...[400, 500, 600, 700, 800].map(w => `${w} 12px Syne`)];
const loadedFonts = page => page.evaluate(async fonts => Promise.all(fonts.map(async f => {
  const faces = await document.fonts.load(f, 'Aa ŞşĞğİı');
  return faces.length > 0 && faces.every(x => x.status === 'loaded');
})), FONTS);

const F1 = loadFixture('f1-basic.json');

// G-22: eskiden Cropper ve SheetJS cdnjs'ten geliyordu; çevrimdışında kırpma ve Excel çalışmıyordu.
// İlk çevrimiçi açılışta kırpma da Excel de hiç kullanılmadan (tembel parçalar hiç istenmeden)
// çevrimdışına geçilir; ikisi de SW önbelleğinden çalışmalı.
test('TR-222 [G-22] çevrimdışı kırpma modalı ve Excel indirme', async ({ page, context, net, errors }) => {
  await openApp(page, { idb: F1 });
  await waitForSwControl(page);
  const requested = [];
  page.on('request', r => requested.push(r.url()));
  net.offline = true;
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(await page.locator('#stat-total').textContent()).toBe('5 (2⏳)');

  // Excel: tembel SheetJS parçası önbellekten
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button.btn-export:has-text("EXCEL")')]);
  expect(dl.suggestedFilename()).toBe(`TradeJournal_${TODAY}.xlsx`);
  await expectToast(page, '✓ Excel indirildi!');
  const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
  expect(wb.SheetNames).toEqual(['İşlemler', 'Özet']);
  expect(XLSX.utils.sheet_to_json(wb.Sheets['İşlemler'])).toHaveLength(5);

  // Kırpma: tembel Cropper parçası + CSS önbellekten; modal açılır, Cropper kurulur, uygulanır
  await gotoTab(page, '+ Ekle');
  await cropAndApply(page, '#f-screenshot');
  await expect(page.locator('#screenshot-preview')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('screenshot-img').src)).toMatch(/^data:image\/webp;base64,/); // Kart 12
  // Önizlemeye dokununca kırpma yeniden açılır; Cropper CSS'i uygulanmış (cropper.css: .cropper-crop-box mutlak konumlu)
  await page.click('#screenshot-img');
  await page.waitForFunction(() => cropperInstance && cropperInstance.ready);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#crop-modal .cropper-crop-box')).position)).toBe('absolute');
  await page.locator('#crop-modal button', { hasText: 'İPTAL' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();

  // tembel parçalar gerçekten bu çevrimdışı oturumda istendi (önbellekten karşılandı)
  expect(requested.some(u => /\/assets\/xlsx-[\w-]+\.js$/.test(u))).toBe(true);
  expect(requested.some(u => /\/assets\/cropper-bundle-[\w-]+\.js$/.test(u))).toBe(true);
  expect(requested.some(u => /\/assets\/cropper-bundle-[\w-]+\.css$/.test(u))).toBe(true);
  expect(errors.page).toEqual([]);
  await context.setOffline(false);
});
