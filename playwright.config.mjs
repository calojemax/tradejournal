// @ts-check
import { defineConfig, devices, webkit } from '@playwright/test';
import fs from 'node:fs';
import net from 'node:net';
import { browserEnv } from './tests/helpers/browser-env.mjs';

// Kart 3'ten itibaren kaynak index.html derlenmeden çalışmaz; testler derleme çıktısına karşı koşar.
// BASE_URL verilirse testler o adrese karşı koşar ve yerel sunucu başlatılmaz
// (ör. BASE_URL=http://127.0.0.1:4173/tradejournal/ npx playwright test).
// STATIC_DIR yerel sunucunun sunacağı klasör (varsayılan: dist-test). Kart 5'ten beri testler
// `vite build --mode test` çıktısına karşı koşar: üretim derlemesinden (dist/) tek farkı Firebase
// compat SDK'sı yerine taklidin (tests/helpers/firebase-sdk.fake.js) gömülmesidir; bunu
// scripts/check-dist.mjs iki klasörde de denetler. Önce `npm run build:test` (ya da `npm test`).
// Port (Kart 8 — A2-26, paralel worktree'lerde çakışma): PORT verilmezse işletim sisteminden boş
// bir port alınır ve process.env.PORT'a yazılır (Playwright işçileri ortamı devralır, aynı baseURL'yi
// hesaplar). Var olan bir sunucu ASLA yeniden kullanılmaz (reuseExistingServer: false): verilen port
// doluysa koşu hemen hata verir; testler başka bir worktree'nin dist-test'ine karşı sessizce koşmaz.
// Belirli bir port için: PORT=4241 npm test.
const STATIC_DIR = process.env.STATIC_DIR || 'dist-test';
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
if (!process.env.BASE_URL && !process.env.PORT) process.env.PORT = String(await freePort());
const PORT = Number(process.env.PORT);
const BASE_PATH = process.env.BASE_PATH || '/tradejournal/';
const externalBase = process.env.BASE_URL;
const baseURL = externalBase || `http://127.0.0.1:${PORT}${BASE_PATH}`;

// Mobil projeler (Kart A2-12, TEST-LISTESI W3): P0 duman seti (TEST-LISTESI §3) Pixel 7 ve iPhone 14
// cihaz tanımlarıyla (isMobile, hasTouch, viewport, UA). iPhone 14 WebKit kuruluysa WebKit'te, değilse
// Chromium + iPhone 14 viewport/UA ile koşar. Kart 3.8'den beri CI (test.yml) WebKit'i kurar; yerelde
// WebKit indirilemiyorsa (ör. indirme sunucusu kapalı ortam) proje Chromium'a düşer ve bu, koşu başında
// bir kez yazılır (aşağıda). Zorunlu kılmak için REQUIRE_WEBKIT=1 (CI'da açık): WebKit yoksa koşu durur.
// Yalnızca mobil: `npm run test:mobile`. Masaüstü: `--project=desktop-chromium`.
const P0_SMOKE = ['001', '002', '003', '004', '007', '010', '011', '012', '015', '016', '030', '034', '035', '050', '051',
  '052', '055', '060', '061', '063', '070', '071', '072', '073', '080', '086', '089', '100', '120', '121', '130', '140', '151',
  '156', '160', '172', '210', '212', '220', '221',
  /* taklit bulut */ '152', '153', '161', '181', '185', '190', '191', '192', '193', '194', '195', '196', '198'];
// Kart 3.8: TR-242 (G-31, iOS tarih ayrıştırma; P1) mobil projelerde de koşar: iPhone 14 projesinde WebKit'e
// özgü motor davranışını yakalamak için (tests/regression/tarih-ayristirma.spec.mjs).
const MOBIL_EK = ['242'];
const P0_SMOKE_GREP = new RegExp(`\\bTR-(${[...P0_SMOKE, ...MOBIL_EK].join('|')})\\b`);
const hasWebkit = (() => { try { return fs.existsSync(webkit.executablePath()); } catch { return false; } })();
if (!hasWebkit) {
  if (process.env.REQUIRE_WEBKIT === '1') throw new Error('REQUIRE_WEBKIT=1 ama WebKit kurulu değil: npx playwright install --with-deps webkit');
  if (!process.env.TEST_WORKER_INDEX) console.log('[playwright.config] WebKit kurulu değil: mobil-iphone14 projesi Chromium + iPhone 14 viewport/UA ile koşuyor (G-31 gerçek motor testi WebKit\'i kapsamıyor).');
}
const mobile = { testMatch: ['smoke/**/*.spec.mjs', 'regression/senkron.spec.mjs', 'regression/tarih-ayristirma.spec.mjs'], grep: P0_SMOKE_GREP };

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  // tests/prod: üretim derlemesi (dist/), ayrı yapılandırma (playwright.prod.config.mjs)
  // tests/android: emülatördeki APK'ya CDP ile (Kart 3.8, playwright.android.config.mjs)
  testIgnore: ['prod/**', 'android/**'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,                 // altın taban: tekrar deneme yok, dalgalanma görünür olsun
  workers: process.env.CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    serviceWorkers: 'block',  // yalnızca pwa.spec 'allow' kullanır
    acceptDownloads: true,
    launchOptions: browserEnv ? { env: browserEnv } : {},  // A2-33: UTF-8 yerel ayarı (tests/helpers/browser-env.mjs)
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobil-pixel7', ...mobile, use: { ...devices['Pixel 7'] } },
    { name: 'mobil-iphone14', ...mobile,
      use: hasWebkit ? { ...devices['iPhone 14'] } : { ...devices['iPhone 14'], defaultBrowserType: 'chromium' } },
  ],
  webServer: externalBase ? undefined : {
    command: 'node tests/server.mjs',
    url: baseURL,
    reuseExistingServer: false,
    env: { PORT: String(PORT), BASE_PATH, STATIC_DIR },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
