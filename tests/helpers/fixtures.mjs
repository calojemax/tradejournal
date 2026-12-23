// Ortak Playwright fikstürleri: dış istek kesme/denetimi, Firebase taklidi, sabit saat, hata toplama.
import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURES = path.join(here, '..', 'fixtures');

// Bütün testler bu ana sabitlenir (İstanbul 10:00 = 07:00 UTC; G-09 bu saatte görünmez).
export const FIXED_NOW = new Date('2026-12-21T10:00:00+03:00');
export const TODAY = '2026-12-21';

const FAKE_CLOUD_JS = fs.readFileSync(path.join(here, 'cloud-fake.js'), 'utf8');

/**
 * Dış istekleri keser ve kaydeder. Aynı origin'e (uygulama) dokunmaz.
 * Kart 5'ten beri uygulamanın hiçbir dış bağımlılığı yok (Firebase compat, Cropper, SheetJS ve
 * fontlar pakette); bu yüzden dış istek beklenmez: `page` fikstürü test sonunda listenin boş
 * olduğunu doğrular (gstatic, cdnjs, fonts.googleapis/gstatic dahil hiçbir dış adres).
 * net.offline true iken kesme nedeni 'internetdisconnected' olur (çevrimdışı senaryoları).
 */
export async function installNetwork(target, { net, baseURL, external = [] }) {
  const appOrigin = new URL(baseURL).origin;
  await target.route(url => url.origin !== appOrigin, async route => {
    external.push(route.request().url());
    return route.abort(net.offline ? 'internetdisconnected' : 'blockedbyclient');
  });
  return external;
}

/**
 * Firebase taklidi: test derlemesinde (dist-test) src/sync/firebase-sdk.js yerine
 * tests/helpers/firebase-sdk.fake.js var ve window.__fakeFirebaseSdk'yi modüler adlarla dışa aktarıyor
 * (Kart 3.2a; eski sürüm testleri için window.firebase compat yüzeyi de var). Bunları cloud-fake.js kurar; sayfa betiklerinden önce çalışsın diye addInitScript ile enjekte edilir
 * (eskiden gstatic'teki firebase-app-compat.js isteği bu dosyayla karşılanıyordu).
 * cloud='none' → enjekte edilmez → SDK yok yolu.
 */
export async function installCloud(target, { cloud, cloudInit }) {
  if (cloudInit) await target.addInitScript(init => { window.__FAKE_CLOUD_INIT__ = init; }, cloudInit);
  if (cloud === 'fake') await target.addInitScript({ content: FAKE_CLOUD_JS });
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

  // Testin denediği dış isteklerin listesi (hepsi kesilir; test sonunda boş olmalı).
  externalRequests: async ({}, use) => { await use([]); },

  page: async ({ page, cloud, cloudInit, fixedClock, net, baseURL, externalRequests }, use) => {
    if (fixedClock) await page.clock.install({ time: FIXED_NOW });
    await installCloud(page, { cloud, cloudInit });
    await installNetwork(page, { net, baseURL, external: externalRequests });
    // Yönlendirmeyi atlayabilecek istekler (ör. service worker'ın kendi istekleri) de sayılır.
    const appOrigin = new URL(baseURL).origin;
    page.context().on('request', r => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== appOrigin) externalRequests.push(r.url());
    });
    await use(page);
    expect(externalRequests, 'dış ağa istek olmamalı (CDN/Google Fonts/gstatic kaldırıldı)').toEqual([]);
  },
});

export { expect };
