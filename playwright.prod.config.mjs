// @ts-check
// Üretim derlemesi yoklaması (Kart A2-12): tests/prod/ yalnızca GERÇEK Firebase SDK'lı dist/'e karşı koşar
// (dist-test DEĞİL). Ağ tamamen kapalıdır: uygulama origin'i (yerel sunucu) dışındaki her istek kesilir ve
// kaydedilir; ayrıca tarayıcının ad çözümleyicisi 127.0.0.1 dışında hiçbir adı çözmez (iki kat güvence:
// gerçek Firebase/Firestore sunucularına hiçbir istek ULAŞAMAZ; kural 2 — gerçek veri — korunur).
// Çalıştırma: `npm run test:prod` (önce `vite build`). Ana takım (playwright.config.mjs) tests/prod'u yok sayar.
import { defineConfig, devices } from '@playwright/test';
import net from 'node:net';
import { browserEnv } from './tests/helpers/browser-env.mjs';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
if (!process.env.PROD_PORT) process.env.PROD_PORT = String(await freePort());
const PORT = Number(process.env.PROD_PORT);
const BASE_PATH = '/tradejournal/';
const baseURL = `http://127.0.0.1:${PORT}${BASE_PATH}`;

export default defineConfig({
  testDir: './tests/prod',
  testMatch: '**/*.spec.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/prod' }]] : [['list']],
  outputDir: 'test-results/prod',
  use: {
    baseURL,
    trace: 'off', screenshot: 'off', video: 'off',
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    serviceWorkers: 'allow',   // ikinci (çevrimdışı) açılış SW önbelleğinden
    acceptDownloads: true,
    launchOptions: {
      ...(browserEnv ? { env: browserEnv } : {}),
      // Ad çözümleme düzeyinde de ağ kapalı: yalnızca yerel sunucu
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    },
  },
  projects: [
    { name: 'prod-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'node tests/server.mjs',
    url: baseURL,
    reuseExistingServer: false,
    env: { PORT: String(PORT), BASE_PATH, STATIC_DIR: 'dist' },
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
