// manifest.json'daki screenshots/screen1.png'yi üretir (Aşama 2, Kart 8 — A2-19).
//   npm run build:test && node scripts/make-screenshot.mjs
// dist-test'i (Firebase taklitli derleme) boş bir portta sunar, 430x932 (DPR 1) Chromium'da sabit
// saatle açar, IndexedDB'ye ÖRNEK (uydurma) işlemler yazar ve Journal ekranını çeker. Kişisel veri
// yok; dış ağa istek yapılmaz (aynı origin dışı her istek kesilir), service worker kapalı.
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'screenshots', 'screen1.png');
const STATIC_DIR = path.join(root, process.env.STATIC_DIR || 'dist-test');
const BASE_PATH = '/tradejournal/';
const NOW = new Date('2026-12-21T10:00:00+03:00');

// Örnek veri (uydurma): şema uygulamanın kaydettiği alanlarla aynı.
const t = (o) => ({
  time: '', tradeNumber: null, timeframe: 'H1', market: 'Kripto', strategies: ['Breakout'], emotion: 'Sakin',
  setupQuality: 'A', planFollowed: 'yes', note: '', screenshot: null, isOpen: false, exitPrice: null, exitDate: null,
  mistakes: [], closeNote: null, review: null, closeScreenshot: null, ...o,
  createdAt: `${o.date}T09:00:00.000Z`,
});
const SAMPLE = [
  t({ id: 1797750000000, symbol: 'BTC', date: '2026-12-20', direction: 'long', entry: 98400, sl: 96800, tp: 102000, posSize: 2000, rr: '2.25', isOpen: true, outcome: 'open', pnl: null, strategies: ['Breakout', 'VWAP'], note: 'Direnç kırılımı, hacim onaylı' }),
  t({ id: 1797660000000, symbol: 'ETH', date: '2026-12-19', direction: 'long', entry: 3420, sl: 3350, tp: 3560, posSize: 1500, rr: '2.00', outcome: 'win', pnl: 61.4, exitPrice: 3560, exitDate: '2026-12-19', setupQuality: 'A+', mistakes: ['Hatasız'], review: { again: 'yes', exit: 'right', plan: 'yes' } }),
  t({ id: 1797580000000, symbol: 'ALTIN', market: 'Emtia', timeframe: 'H4', date: '2026-12-18', direction: 'short', entry: 2655, sl: 2675, tp: 2615, posSize: 1000, rr: '2.00', outcome: 'win', pnl: 15.07, exitPrice: 2615, exitDate: '2026-12-18', strategies: ['Destek/Direnç'] }),
  t({ id: 1797490000000, symbol: 'SOL', date: '2026-12-17', direction: 'long', entry: 188, sl: 182, tp: 200, posSize: 800, rr: '2.00', outcome: 'loss', pnl: -25.53, exitPrice: 182, exitDate: '2026-12-17', emotion: 'Aceleci', setupQuality: 'B', planFollowed: 'partial', mistakes: ['Erken giriş'] }),
  t({ id: 1797400000000, symbol: 'XRP', date: '2026-12-16', direction: 'short', entry: 2.31, sl: 2.38, tp: 2.17, posSize: 600, rr: '2.00', outcome: 'win', pnl: 36.36, exitPrice: 2.17, exitDate: '2026-12-16' }),
  t({ id: 1797310000000, symbol: 'ETH', date: '2026-12-15', direction: 'short', entry: 3610, sl: 3660, tp: 3510, posSize: 1200, rr: '2.00', outcome: 'be', pnl: 0, exitPrice: 3610, exitDate: '2026-12-15' }),
];

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
  console.error(`${STATIC_DIR}/index.html yok — önce: npm run build:test`);
  process.exit(1);
}
const port = await freePort();
const server = spawn(process.execPath, [path.join(root, 'tests/server.mjs')], {
  env: { ...process.env, PORT: String(port), BASE_PATH, STATIC_DIR }, stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve) => server.stdout.on('data', (d) => String(d).includes('[server]') && resolve()));
const url = `http://127.0.0.1:${port}${BASE_PATH}`;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'tr-TR', timezoneId: 'Europe/Istanbul', serviceWorkers: 'block',
  });
  const origin = new URL(url).origin;
  await context.route((u) => u.origin !== origin, (r) => r.abort('blockedbyclient'));
  const page = await context.newPage();
  await page.clock.install({ time: NOW });
  await page.goto(url);
  await page.evaluate((trades) => new Promise((resolve, reject) => {
    localStorage.clear();
    const req = indexedDB.open('tradelog_db', 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('trades')) req.result.createObjectStore('trades'); };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction(['trades'], 'readwrite');
      tx.objectStore('trades').put(trades, 'all');
      tx.oncomplete = () => { req.result.close(); resolve(); };
    };
  }), SAMPLE);
  await page.reload();
  await page.waitForFunction(() => document.getElementById('trade-list')?.innerHTML.trim());
  await page.locator('.tabs .tab', { hasText: 'Journal' }).click();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await page.screenshot({ path: OUT });
  console.log(`yazıldı: ${path.relative(root, OUT)} (430x932)`);
} finally {
  await browser.close();
  server.kill();
}
