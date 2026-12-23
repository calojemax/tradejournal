// TR-230 [G-23] (Kart 8 — A2-19): manifest.json geçerliliği ve alt yolda (/tradejournal/) kapsam.
// Eskiden start_url/scope "/" idi (site kökü; Pages'te başka site) ve screenshots/screen1.png yoktu.
// Kart 10 (A2-32): "any maskable" birleşik amacı yerine ayrı "any" ve "maskable" girdileri. Maskable ikonlar
// (icons/icon-maskable-192/512.png) icons/icon-512.png'den scripts/make-maskable-icons.sh ile üretilir: simge
// ortadaki %80'lik alanda, kenar boşluğu düz siyah. Mevcut 5 ikon dosyası bayt bayt aynı kalır
// (build-apk.yml canlıdan icon-512.png indiriyor).
import crypto from 'node:crypto';
import { test, expect } from '../helpers/fixtures.mjs';

// Kart 10 öncesi ikonların SHA-256'sı — bu dosyalar değişmemeli.
const ICON_SHA256 = {
  'icons/icon-72.png': '188124a6e413fd783a705de4b5f0d4d7d12f4712bc916d475a917d0ceee5f595',
  'icons/icon-96.png': 'efb3d5635aeeaa78315d10c1b598aab589697a3fa9d2a8cb5a17811694f21a07',
  'icons/icon-128.png': 'fa04105ae7417900078f61616e41f1e328cf7008d2a3122490f22f29e4acc2cc',
  'icons/icon-192.png': '0a8edca8d1765a77197f17388dc4080a400057cc20a30366359068e03b4951e0',
  'icons/icon-512.png': '6fe9fb788925bdcd183c00ce67d56b397b0d58ddbb2760be801d3b97d4540ee9',
};

const pngSize = buf => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

test('TR-230 [G-23] manifest: göreli start_url/scope, id aynı, ayrı any/maskable ikonlar ve ekran görüntüsü var', async ({ page, baseURL }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestURL = new URL(href, baseURL).href;
  const res = await page.request.get(manifestURL);
  expect(res.status()).toBe(200);
  const m = await res.json();
  expect(m).toMatchObject({ name: 'Trade Journal', short_name: 'TradeLog', display: 'standalone', theme_color: '#0a0a0f' });
  // id DEĞİŞMEZ: kurulu PWA'nın kimliği (id start_url'den bağımsız tutulur)
  expect(m.id).toBe('trade-journal');
  // start_url ve scope manifest adresine göre çözülür → uygulamanın yayın yolu
  expect(m.start_url).toBe('./');
  expect(m.scope).toBe('./');
  expect(new URL(m.start_url, manifestURL).href).toBe(baseURL);
  expect(new URL(m.scope, manifestURL).href).toBe(baseURL);
  expect(m.icons).toHaveLength(7);
  for (const i of m.icons) {
    const r = await page.request.get(new URL(i.src, manifestURL).href);
    expect(r.status(), i.src).toBe(200);
    const [w, h] = i.sizes.split('x').map(Number);
    const body = await r.body();
    expect(pngSize(body), i.src).toEqual({ width: w, height: h });
    // A2-32: birleşik "any maskable" yok; her girdi tek amaçlı
    expect(['any', 'maskable'], `${i.src} purpose`).toContain(i.purpose);
    if (ICON_SHA256[i.src]) expect(crypto.createHash('sha256').update(body).digest('hex'), `${i.src} değişmemeli`).toBe(ICON_SHA256[i.src]);
  }
  const sizesOf = p => m.icons.filter(i => i.purpose === p).map(i => i.sizes).sort();
  expect(sizesOf('any')).toEqual(['128x128', '192x192', '512x512', '72x72', '96x96']);
  expect(sizesOf('maskable')).toEqual(['192x192', '512x512']);
  expect(m.icons.filter(i => i.purpose === 'any').map(i => i.src).sort()).toEqual(Object.keys(ICON_SHA256).sort());
  // Maskable güvenli alan: ortadaki %80'in dışı düz siyah (başlatıcı maskesi yalnızca boşluğu keser), içi simge
  for (const i of m.icons.filter(x => x.purpose === 'maskable')) {
    const res2 = await page.evaluate(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const { data, width } = ctx.getImageData(0, 0, c.width, c.height);
      const pad = Math.floor(width * 0.1) - 1; // 1 px yeniden örnekleme payı
      let outsideMax = 0, opaque = true, insideBright = 0;
      for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
        const k = (y * width + x) * 4;
        if (data[k + 3] !== 255) opaque = false;
        const v = Math.max(data[k], data[k + 1], data[k + 2]);
        const inside = x >= pad + 2 && x < width - pad - 2 && y >= pad + 2 && y < width - pad - 2;
        if (x < pad || y < pad || x >= width - pad || y >= width - pad) outsideMax = Math.max(outsideMax, v);
        else if (inside && v > 128) insideBright++;
      }
      return { outsideMax, opaque, insideBright };
    }, new URL(i.src, manifestURL).href);
    expect(res2.opaque, `${i.src} saydam piksel yok`).toBe(true);
    expect(res2.outsideMax, `${i.src} %80 dışı düz siyah`).toBeLessThanOrEqual(8);
    expect(res2.insideBright, `${i.src} simge içeride`).toBeGreaterThan(100);
  }
  expect(m.screenshots.length).toBeGreaterThan(0);
  for (const s of m.screenshots) {
    const r = await page.request.get(new URL(s.src, manifestURL).href);
    expect(r.status(), s.src).toBe(200);
    expect(r.headers()['content-type']).toBe('image/png');
    const [w, h] = s.sizes.split('x').map(Number);
    expect(pngSize(await r.body()), s.src).toEqual({ width: w, height: h });
  }
});
