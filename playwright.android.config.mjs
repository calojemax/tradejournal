// @ts-check
// Kart 3.8 — Android emülatör duman testi (tests/android). Tarayıcı BAŞLATILMAZ ve web sunucusu yoktur:
// testler emülatördeki debug APK'nın WebView'ına CDP ile bağlanır (tests/android/cihaz.mjs).
// CI: scripts/android-e2e.sh (android.yml → emulator-smoke). Yerelde Android SDK yoksa akış
// ANDROID_E2E_YEREL=1 ile Chromium'a karşı denenebilir (önce `npm run build`):
//   ANDROID_E2E_YEREL=1 npx playwright test -c playwright.android.config.mjs
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/android',
  testMatch: '**/*.spec.mjs',
  fullyParallel: false,
  workers: 1,                 // tek cihaz
  forbidOnly: !!process.env.CI,
  retries: 0,                 // dalgalanma görünür olsun (rapor: kararlılık notu)
  timeout: 120_000,           // emülatörde ilk açılış/bağlantı yavaş olabilir
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/android' }]] : [['list']],
  outputDir: 'test-results/android-pw',
});
