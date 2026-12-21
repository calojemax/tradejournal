// Ortak Playwright fikstürleri: CDN yönlendirme, Firebase taklidi, sabit saat, hata toplama.
import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(here, '..', 'fixtures');
const VENDOR = path.join(FIXTURES, 'vendor');

// Bütün testler bu ana sabitlenir (İstanbul 10:00 = 07:00 UTC; G-09 bu saatte görünmez).
export const FIXED_NOW = new Date('2026-12-21T10:00:00+03:00');
export const TODAY = '2026-12-21';

const read = f => fs.readFileSync(f);
const CDN_FILES = [
  // cdnjs → tests/fixtures/vendor (npm paketlerinden alınan aynı sürümler; bkz. vendor/README.md)
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/cropperjs\/1\.6\.1\/cropper\.min\.js/, file: 'cropper.min.js', type: 'text/javascript' },
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/cropperjs\/1\.6\.1\/cropper\.min\.css/, file: 'cropper.min.css', type: 'text/css' },
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\/0\.18\.5\/xlsx\.full\.min\.js/, file: 'xlsx.full.min.js', type: 'text/javascript' },
];
const FAKE_CLOUD_JS = read(path.join(here, 'cloud-fake.js'));

/**
 * Dış istekleri yönlendirir. Aynı origin'e (uygulama) dokunmaz.
 * - Google Fonts → boş CSS (ağdan bağımsız, konsolda hata yok)
 * - cdnjs Cropper/SheetJS → yerel vendor kopyası
 * - gstatic Firebase → cloud='fake' ise taklit, 'none' ise istek kesilir (SDK yüklenemedi senaryosu)
 * - diğer her dış istek → kesilir
 * net.offline true iken bütün dış istekler kesilir (çevrimdışı senaryoları).
 */
export async function installNetwork(target, { cloud, net, baseURL }) {
  const appOrigin = new URL(baseURL).origin;
  await target.route(url => url.origin !== appOrigin, async route => {
    const url = route.request().url();
    if (net.offline) return route.abort('internetdisconnected');
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    }
    const cdn = CDN_FILES.find(c => c.re.test(url));
    if (cdn) return route.fulfill({ status: 200, contentType: cdn.type, body: read(path.join(VENDOR, cdn.file)) });
    if (/www\.gstatic\.com\/firebasejs\//.test(url)) {
      if (cloud === 'none') return route.abort('failed');
      if (/firebase-app-compat\.js/.test(url)) return route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_CLOUD_JS });
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* fake: bkz. firebase-app-compat */' });
    }
    return route.abort('blockedbyclient');
  });
}

export const test = base.extend({
  // 'fake' (varsayılan): taklit SDK yüklü, oturum kapalı. 'none': SDK yüklenemez.
  cloud: ['fake', { option: true }],
  // Başlangıç bulut durumu (window.__FAKE_CLOUD_INIT__)
  cloudInit: [null, { option: true }],
  // false verilirse saat sabitlenmez
  fixedClock: [true, { option: true }],

  net: async ({}, use) => { await use({ offline: false }); },

  errors: async ({ page }, use) => {
    const errors = { page: [], console: [], warnings: [] };
    page.on('pageerror', e => errors.page.push(String(e && e.stack || e)));
    page.on('console', m => {
      if (m.type() === 'error') errors.console.push(m.text());
      else if (m.type() === 'warning') errors.warnings.push(m.text());
    });
    await use(errors);
  },

  page: async ({ page, cloud, cloudInit, fixedClock, net, baseURL }, use) => {
    if (fixedClock) await page.clock.install({ time: FIXED_NOW });
    if (cloudInit) await page.addInitScript(init => { window.__FAKE_CLOUD_INIT__ = init; }, cloudInit);
    await installNetwork(page, { cloud, net, baseURL });
    await use(page);
  },
});

export { expect };
