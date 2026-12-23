// @ts-check
import { defineConfig, devices } from '@playwright/test';

// Kart 3'ten itibaren kaynak index.html derlenmeden çalışmaz; testler derleme çıktısına karşı koşar.
// BASE_URL verilirse testler o adrese karşı koşar ve yerel sunucu başlatılmaz
// (ör. BASE_URL=http://127.0.0.1:4173/tradejournal/ npx playwright test).
// STATIC_DIR yerel sunucunun sunacağı klasör (varsayılan: dist-test). Kart 5'ten beri testler
// `vite build --mode test` çıktısına karşı koşar: üretim derlemesinden (dist/) tek farkı Firebase
// compat SDK'sı yerine taklidin (tests/helpers/firebase-sdk.fake.js) gömülmesidir; bunu
// scripts/check-dist.mjs iki klasörde de denetler. Önce `npm run build:test` (ya da `npm test`).
// Varsayılan port 4174: eskiden kaynağı 4173'te sunan bir sunucu açık kalmışsa
// (reuseExistingServer) testler yanlışlıkla ona karşı koşmasın.
const STATIC_DIR = process.env.STATIC_DIR || 'dist-test';
const PORT = Number(process.env.PORT || 4174);
const BASE_PATH = process.env.BASE_PATH || '/tradejournal/';
const externalBase = process.env.BASE_URL;
const baseURL = externalBase || `http://127.0.0.1:${PORT}${BASE_PATH}`;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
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
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: externalBase ? undefined : {
    command: 'node tests/server.mjs',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT), BASE_PATH, STATIC_DIR },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
