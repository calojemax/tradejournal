// A2-07 (Kart 8) — service worker güncelleme akışı: v-N açıkken v-N+1 yayınlanır.
//
// Her test kendi statik sunucusunu (tests/server.mjs, boş bir portta) açar. Sunulan klasör bir
// sembolik bağ: "yayınlamak" = bağı başka bir sürüm klasörüne çevirmek (GitHub Pages gibi eski
// sürümün dosyaları sunucudan kalkar, 404 döner). Sürümler derlemesiz üretilir: dist-test kopyalanır,
// assets/ altındaki her hash'li dosyanın adı değiştirilip bütün başvurular (index.html, sw.js, JS/CSS
// parçaları) güncellenir, index.html'e sürüm işareti, sw.js'e yeni BUILD_ID yazılır.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { test as base, expect, TODAY } from '../helpers/fixtures.mjs';
import { waitReady, expectToast, gotoTab, card, addOpenTrade, pollIDB } from '../helpers/app.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..');
const DIST = path.join(repo, process.env.STATIC_DIR || 'dist-test');
const BASE_PATH = '/tradejournal/';
const CACHE = 'tradelog-v4';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

const listFiles = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true })
  .flatMap(d => d.isDirectory() ? listFiles(dir, path.posix.join(rel, d.name)) : [path.posix.join(rel, d.name)]);

const TEXT = /\.(html|js|mjs|css|json)$/;

/** from klasöründen sürüm `n`'i üretir: assets/ adları değişir, başvurular güncellenir. */
function makeVersion(from, to, n) {
  fs.cpSync(from, to, { recursive: true });
  const assets = fs.readdirSync(path.join(to, 'assets'));
  const rename = new Map(assets.map(a => [a, a.replace(/(\.[a-z0-9]+)$/, `v${n}$1`)]));
  const names = [...rename.keys()].sort((a, b) => b.length - a.length);
  const re = new RegExp(names.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  for (const f of listFiles(to)) {
    const abs = path.join(to, f);
    if (TEXT.test(f)) fs.writeFileSync(abs, fs.readFileSync(abs, 'utf8').replace(re, m => rename.get(m)));
  }
  for (const [a, b] of rename) fs.renameSync(path.join(to, 'assets', a), path.join(to, 'assets', b));
  const html = path.join(to, 'index.html');
  fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/<meta name="tl-test-build"[^>]*>|<\/head>/,
    m => `<meta name="tl-test-build" content="${n}">${m.startsWith('</') ? m : ''}`));
  const sw = path.join(to, 'sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/^const BUILD_ID = '[0-9a-f]*';$/m,
    `const BUILD_ID = '${String(n).padStart(12, '0')}';`));
}

const test = base.extend({
  site: async ({}, use) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-sw-'));
    const versions = [null, path.join(tmp, 'v1')];
    makeVersion(DIST, versions[1], 1);
    const served = path.join(tmp, 'site');
    fs.symlinkSync(versions[1], served);
    const port = await freePort();
    const proc = spawn(process.execPath, [path.join(repo, 'tests/server.mjs')], {
      env: { ...process.env, PORT: String(port), BASE_PATH, STATIC_DIR: served }, stdio: ['ignore', 'pipe', 'inherit'],
    });
    await new Promise((resolve, reject) => {
      proc.once('error', reject);
      proc.stdout.on('data', d => { if (String(d).includes('[server]')) resolve(); });
    });
    const url = `http://127.0.0.1:${port}${BASE_PATH}`;
    const assetsOf = n => JSON.parse(fs.readFileSync(path.join(versions[n], 'sw.js'), 'utf8')
      .match(/^const BUILD_ASSETS = (\[.*\]);$/m)[1]).map(a => new URL(a, url).href);
    // drop: yarım dağıtım benzetimi — adı bu ifadeye uyan assets/ dosyası sunucuya konmaz
    const publish = (n, { drop } = {}) => {
      versions[n] = path.join(tmp, `v${n}`);
      makeVersion(versions[n - 1], versions[n], n);
      if (drop) for (const f of fs.readdirSync(path.join(versions[n], 'assets'))) if (drop.test(f)) fs.rmSync(path.join(versions[n], 'assets', f));
      const next = path.join(tmp, 'site.next');
      fs.symlinkSync(versions[n], next);
      fs.renameSync(next, served);  // atomik: sunucu bir sonraki istekte yeni sürümü verir
    };
    await use({ url, publish, assetsOf });
    proc.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  },
  baseURL: async ({ site }, use) => { await use(site.url); },
});

test.use({ serviceWorkers: 'allow' });

const build = page => page.locator('meta[name="tl-test-build"]').getAttribute('content');
const cachedUrls = page => page.evaluate(async c => (await (await caches.open(c)).keys()).map(r => r.url), CACHE);
const swUpdate = page => page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
const banner = page => page.locator('#sw-update-banner');

async function waitForSwControl(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

async function exportExcel(page, rows) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button.btn-export:has-text("EXCEL")')]);
  expect(dl.suggestedFilename()).toBe(`TradeJournal_${TODAY}.xlsx`);
  await expectToast(page, '✓ Excel indirildi!');
  const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
  expect(XLSX.utils.sheet_to_json(wb.Sheets['İşlemler'])).toHaveLength(rows);
}

test('A2-07 v-N açıkken v-N+1 yayınlanır: sayfa çalışır, yenilemede yeni sürüm, çevrimdışı açılır', async ({ page, context, net, errors, site }) => {
  // v1 ile aç; ilk kurulumda "yeni sürüm" bildirimi yok
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  expect(await build(page)).toBe('1');
  const v1 = site.assetsOf(1);
  await expect.poll(async () => { const c = await cachedUrls(page); return v1.filter(u => !c.includes(u)); }).toEqual([]);
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);
  await expect(banner(page)).toHaveCount(0);

  // v2 yayınlandı (v1'in assets/ dosyaları sunucuda artık 404); açık sekme güncellemeyi fark eder
  site.publish(2);
  const v2 = site.assetsOf(2);
  expect((await page.request.get(v1.find(u => /\/xlsx-/.test(u)))).status()).toBe(404);
  await swUpdate(page);
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).toContainText('Yeni sürüm hazır');
  expect(await build(page)).toBe('1');   // otomatik yenileme yok

  // eski sekme çalışmaya devam eder: v1'in hiç istenmemiş tembel Excel parçası önbellekten gelir
  await exportExcel(page, 1);
  await gotoTab(page, '+ Ekle');
  await addOpenTrade(page, { symbol: 'ETH', entry: 50 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 2);

  // önbellekte v2'nin tamamı ve (bir sürüm boyunca) v1'in parçaları
  let cached = await cachedUrls(page);
  expect(v2.filter(u => !cached.includes(u))).toEqual([]);
  expect(v1.filter(u => !cached.includes(u))).toEqual([]);

  // YENİLE → yeni sürüm; veri aynen
  await banner(page).getByRole('button', { name: 'YENİLE' }).click();
  await page.waitForFunction(() => document.querySelector('meta[name="tl-test-build"]')?.content === '2');
  await waitReady(page);
  await expect(banner(page)).toHaveCount(0);
  const scripts = await page.evaluate(() => [...document.scripts].map(s => s.src).filter(Boolean));
  expect(scripts.length).toBeGreaterThan(0);
  for (const s of scripts) expect(s).toMatch(/v2\.js$/);
  await gotoTab(page, 'Journal');
  await expect(card(page, 'BTC')).toBeVisible();
  await expect(card(page, 'ETH')).toBeVisible();

  // çevrimdışı: v2 kabuğu ve parçaları önbellekten; Excel de çalışır
  net.offline = true;
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(await build(page)).toBe('2');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 10, 15)');
  await gotoTab(page, 'Journal');
  await expect(card(page, 'BTC')).toBeVisible();
  await exportExcel(page, 2);
  await context.setOffline(false);
  net.offline = false;

  // v3: v1'in dosyaları artık önbellekten düşer, v2'ninkiler (bir sürüm) kalır
  site.publish(3);
  await swUpdate(page);
  await expect(banner(page)).toBeVisible();
  const v3 = site.assetsOf(3);
  await expect.poll(async () => { const c = await cachedUrls(page); return v1.filter(u => c.includes(u)); }).toEqual([]);
  cached = await cachedUrls(page);
  expect(v2.filter(u => !cached.includes(u))).toEqual([]);
  expect(v3.filter(u => !cached.includes(u))).toEqual([]);
  expect(await page.evaluate(() => caches.keys())).toEqual([CACHE]);
  expect(errors.page).toEqual([]);
});

test('A2-07 yarım dağıtımda yeni SW kurulmaz, eski sürüm çevrimdışı eksiksiz kalır', async ({ page, context, net, site }) => {
  await page.goto('./');
  await waitReady(page);
  await waitForSwControl(page);
  const v1 = site.assetsOf(1);
  await expect.poll(async () => { const c = await cachedUrls(page); return v1.filter(u => !c.includes(u)); }).toEqual([]);
  await addOpenTrade(page, { symbol: 'BTC', entry: 100 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);

  // v2 yayınlanır ama SheetJS parçası sunucuda yok: ön önbellekleme başarısız → kurulum başarısız
  site.publish(2, { drop: /^xlsx-/ });
  await swUpdate(page).catch(() => {});
  await expect.poll(() => page.evaluate(async () => {
    const r = await navigator.serviceWorker.getRegistration();
    return !r.installing && !r.waiting;
  })).toBe(true);
  await page.waitForTimeout(300);
  await expect(banner(page)).toHaveCount(0);
  // önbellekteki kabuk hâlâ v1 (v2'nin index.html'i, parçaları eksikken önbelleğe girmedi)
  expect(await page.evaluate(async () => (await (await caches.match('./index.html')).text()).includes('content="1"'))).toBe(true);

  // çevrimdışında v1 eksiksiz açılır, Excel çalışır
  net.offline = true;
  await context.setOffline(true);
  await page.reload();
  await waitReady(page);
  expect(await build(page)).toBe('1');
  await exportExcel(page, 1);
  await context.setOffline(false);
  net.offline = false;
});
