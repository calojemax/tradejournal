// @ts-check
import { defineConfig, devices } from '@playwright/test';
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

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  testIgnore: ['prod/**'],    // tests/prod: üretim derlemesi (dist/), ayrı yapılandırma (playwright.prod.config.mjs)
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
