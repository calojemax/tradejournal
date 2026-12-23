// Regresyon — Aşama 3, Kart 12 (A2-31): yükleme anında görsel küçültme/sıkıştırma.
// Yeni eklenen görsel: uzun kenar ≤ 1600 px, WebP 0,8 (destek yoksa JPEG 0,75), tek görsel ≤ 450 000 karakter;
// küçük görsel büyütülmez. Mevcut kayıtlardaki görseller açılışta/senkronda yeniden kodlanmaz (bayt bayt aynı).
// Tipik görsellerle bulut belgesi < 300 KB kalır, G-17 fit yolu devreye girmez. Eski main (8e2fdd9) WebP dataURL'yi gösterir.
// Rapor: docs/raporlar/asama3-kart12-gorsel.md · Fikstürler: tests/helpers/gorsel-fikstur.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, FIXED_NOW } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, getTrades, readIDB, cropAndApply, imageSize, gotoTab, waitReady } from '../helpers/app.mjs';
import { USER_A, signInViaUi, settleCloud, dumpCloud, syncedMap, cyrb53 } from '../helpers/cloud.mjs';
import { addTradeUi, dumpStorage, openOldMain, cardOf } from '../helpers/eski-surum.mjs';
import { drawFixture } from '../helpers/gorsel-fikstur.mjs';

const F1 = loadFixture('f1-basic.json');
const UID = USER_A.uid;
const IMG_BUDGET = 450_000;     // src/features/images/encode.js
const TYPICAL_MAX = 150_000;    // tipik ekran görüntüsü (ölçüm: 66–97 KB)
const DOC_TARGET = 300_000;     // iki tipik görselli bulut belgesi hedefi

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-k12-'));
/** Fikstürü sayfada çizer; { file: PNG dosyası, png: dataURL } döner. */
async function fixture(page, kind) {
  const png = await page.evaluate(drawFixture, kind);
  const file = path.join(tmp, `${kind}.png`);
  if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
  return { file, png };
}
const lsJson = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), key);

test.describe('A2-31 yeni görsel: boyut ve biçim sınırda', () => {
  for (const [kind, w, h, typical] of [['tv-koyu', 1600, 900, true], ['tv-acik', 1600, 900, true], ['mobil', 720, 1600, true], ['yogun', 1600, 1000, false]]) {
    test(`kırpma → ${kind}: WebP, ${w}×${h}, bütçe içinde`, async ({ page }) => {
      await openApp(page);
      const { file } = await fixture(page, kind);
      await cropAndApply(page, '#f-screenshot', file);
      const data = await page.evaluate(() => screenshotData);
      expect(data).toMatch(/^data:image\/webp;base64,/);
      expect(await imageSize(page, data)).toEqual({ w, h });
      expect(data.length).toBeLessThanOrEqual(typical ? TYPICAL_MAX : IMG_BUDGET);
    });
  }

  test('büyük görsel küçülür (2560 → 1600), küçük görsel büyütülmez (800×500 aynı kalır)', async ({ page }) => {
    await openApp(page);
    await cropAndApply(page, '#f-screenshot', (await fixture(page, 'tv-koyu')).file);
    expect(await imageSize(page, await page.evaluate(() => screenshotData))).toEqual({ w: 1600, h: 900 });
    await page.click('#screenshot-remove-btn');
    await cropAndApply(page, '#f-screenshot', (await fixture(page, 'kucuk')).file);
    const small = await page.evaluate(() => screenshotData);
    expect(small).toMatch(/^data:image\/webp;base64,/);
    expect(await imageSize(page, small)).toEqual({ w: 800, h: 500 });
  });

  test('satır içi kapanış görseli (KAPALI) de aynı kodlamadan geçer', async ({ page }) => {
    await openApp(page);
    const { file } = await fixture(page, 'tv-koyu');
    await gotoTab(page, '+ Ekle');
    await page.click('#status-closed');
    await page.setInputFiles('#icf-screenshot', file);
    await expect(page.locator('#inline-close-screenshot-preview')).toBeVisible();
    const data = await page.evaluate(() => document.getElementById('inline-close-screenshot-img').src); // önizleme = saklanan değer
    expect(data).toMatch(/^data:image\/webp;base64,/);
    expect(await imageSize(page, data)).toEqual({ w: 1600, h: 900 });
    expect(data.length).toBeLessThanOrEqual(TYPICAL_MAX);
  });

  test('WebP kodlayamayan tarayıcı (Safari gibi) → JPEG, uzun kenar 1600', async ({ page }) => {
    await page.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = function (type, q) { return orig.call(this, type === 'image/webp' ? 'image/png' : type, q); };
    });
    await openApp(page);
    await cropAndApply(page, '#f-screenshot', (await fixture(page, 'tv-koyu')).file);
    const data = await page.evaluate(() => screenshotData);
    expect(data).toMatch(/^data:image\/jpeg;base64,/);
    expect(await imageSize(page, data)).toEqual({ w: 1600, h: 900 });
    expect(data.length).toBeLessThanOrEqual(IMG_BUDGET);
  });
});

test.describe('A2-31 mevcut kayıtlar ve senkron', () => {
  test.use({ cloudInit: { persist: true } });

  test('mevcut görseller açılışta ve senkronda yeniden kodlanmaz (bayt bayt aynı); fit yolu yok', async ({ page }) => {
    await openApp(page);
    const big = (await fixture(page, 'tv-acik')).png;            // 1920×1080 PNG: yeniden kodlansa küçülürdü
    const jpeg = await page.evaluate(src => new Promise(res => {  // bugünkü yolun ürettiği biçim (1280 JPEG 0,75)
      const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; c.getContext('2d').drawImage(i, 0, 0, 1280, 720); res(c.toDataURL('image/jpeg', 0.75)); }; i.src = src;
    }), big);
    const SET = F1.map((t, i) => (i === 2 ? { ...t, screenshot: big, closeScreenshot: jpeg } : i === 0 ? { ...t, screenshot: jpeg } : t));
    await openApp(page, { idb: SET });
    await page.reload();
    await waitReady(page);
    expect(await getTrades(page)).toEqual(SET);
    expect(await readIDB(page)).toEqual(SET);
    await signInViaUi(page);
    const docs = await dumpCloud(page, UID);
    for (const t of SET) {
      const d = JSON.parse(docs[String(t.id)].data);
      expect(d.screenshot === t.screenshot && d.closeScreenshot === t.closeScreenshot, `bulut görseli aynı: ${t.symbol}`).toBe(true);
    }
    const local = await getTrades(page);
    expect(local.map(t => [t.screenshot, t.closeScreenshot])).toEqual(SET.map(t => [t.screenshot, t.closeScreenshot]));
    expect(await lsJson(page, `tradelog_fit_${UID}`)).toEqual({});
  });

  test('iki tipik yeni görselli işlem: bulut belgesi < 300 KB, G-17 fit yolu devreye girmez', async ({ page }) => {
    await openApp(page);
    await signInViaUi(page);
    const entry = (await fixture(page, 'tv-koyu')).file, close = (await fixture(page, 'mobil')).file;
    await addTradeUi(page, { market: 'Kripto', preset: 'SOL', dir: 'long', entry: 100, sl: 95, tp: 115, pos: 1000,
      image: entry, closed: { exit: 110, review: { again: 'yes', exit: 'right', plan: 'yes' }, mistakes: ['Hatasız'], image: close } });
    await expect.poll(async () => {
      const t = (await getTrades(page)).find(x => x.symbol === 'SOL');
      return !!t && (await syncedMap(page, UID))[t.id] === cyrb53(JSON.stringify(t));
    }, { message: 'gönderildi (fit haritası olmadan)' }).toBe(true);
    await settleCloud(page);
    const t = (await getTrades(page)).find(x => x.symbol === 'SOL');
    expect(t.screenshot).toMatch(/^data:image\/webp;base64,/);
    expect(t.closeScreenshot).toMatch(/^data:image\/webp;base64,/);
    const doc = (await dumpCloud(page, UID))[String(t.id)];
    expect(doc.data === JSON.stringify(t), 'bulut belgesi yerel nesnenin aynısı').toBe(true);
    expect(new TextEncoder().encode(doc.data).length).toBeLessThan(DOC_TARGET);
    expect(await lsJson(page, `tradelog_fit_${UID}`)).toEqual({});
  });
});

test.describe('A2-31 eski main (8e2fdd9) WebP dataURL', () => {
  test.use({ cloudInit: { persist: true } });

  test('yeni uygulamanın WebP görselleri eski main\'de gösterilir; eski main yeniden göndermez', async ({ page, browser, baseURL }) => {
    test.setTimeout(90_000);
    await openApp(page);
    await signInViaUi(page);
    const entry = (await fixture(page, 'tv-koyu')).file, close = (await fixture(page, 'tv-acik')).file;
    await addTradeUi(page, { market: 'Kripto', preset: 'SOL', dir: 'long', entry: 100, sl: 95, tp: 115, pos: 1000,
      image: entry, closed: { exit: 110, review: { again: 'yes', exit: 'right', plan: 'yes' }, mistakes: ['Hatasız'], image: close } });
    await expect.poll(async () => Object.keys(await syncedMap(page, UID)).length).toBe(1);
    await settleCloud(page);
    const dump = await dumpStorage(page);
    const docs = await dumpCloud(page, UID);
    const sol = dump.indexedDB.all.find(t => t.symbol === 'SOL');
    expect(sol.screenshot).toMatch(/^data:image\/webp;base64,/);

    const { ctx, page: old, errors } = await openOldMain(browser, baseURL, {
      storage: { localStorage: dump.localStorage, indexedDB: { all: dump.indexedDB.all } },
      cloudInit: { user: USER_A, docs: { [UID]: docs } }, now: FIXED_NOW,
    });
    try {
      await expect.poll(() => old.evaluate(() => cloud.status)).toBe('ok');
      await old.waitForTimeout(1600);
      await old.waitForFunction(() => window.__fakeCloud.pendingEchoes === 0 && !cloud.pushing);
      expect(await old.evaluate(() => window.__fakeCloud.log()), 'eski main yeniden gönderim yapmamalı').toEqual([]);
      const ts = await old.evaluate(() => JSON.parse(JSON.stringify(trades)));
      expect(ts.find(t => t.id === sol.id)).toEqual(sol);
      await old.locator('.tabs .tab', { hasText: 'Journal' }).click();
      await cardOf(old, 'SOL').click();
      await expect(old.locator('#modal-overlay')).toHaveClass(/open/);
      const imgs = old.locator('#modal-body img');
      await expect(imgs).toHaveCount(2);
      const shown = await imgs.evaluateAll(list => Promise.all(list.map(i => (i.complete ? Promise.resolve() : new Promise(r => { i.onload = i.onerror = r; }))
        .then(() => ({ webp: i.src.startsWith('data:image/webp'), w: i.naturalWidth, h: i.naturalHeight })))));
      expect(shown).toEqual([{ webp: true, w: 1600, h: 900 }, { webp: true, w: 1600, h: 900 }]);
      expect(errors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});
