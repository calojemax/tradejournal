// TR-230 [G-23] (Kart 8 — A2-19): manifest.json geçerliliği ve alt yolda (/tradejournal/) kapsam.
// Eskiden start_url/scope "/" idi (site kökü; Pages'te başka site) ve screenshots/screen1.png yoktu.
import { test, expect } from '../helpers/fixtures.mjs';

const pngSize = buf => ({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) });

test('TR-230 [G-23] manifest: göreli start_url/scope, id aynı, ikonlar ve ekran görüntüsü var', async ({ page, baseURL }) => {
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
  expect(m.icons).toHaveLength(5);
  for (const i of m.icons) {
    const r = await page.request.get(new URL(i.src, manifestURL).href);
    expect(r.status(), i.src).toBe(200);
    const [w, h] = i.sizes.split('x').map(Number);
    expect(pngSize(await r.body()), i.src).toEqual({ width: w, height: h });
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
