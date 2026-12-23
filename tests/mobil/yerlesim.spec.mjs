// Mobil yerleşim (Kart A2-12, TEST-LISTESI W3): 320/360/390 px genişlikte başlık ve modallarda taşma ölçümü.
// Sahte veri (F1 fikstürü + taklit bulut). EKRAN=1 verilirse ekran görüntüleri docs/raporlar/ekler/ altına yazılır:
//   EKRAN=1 npx playwright test tests/mobil --project=desktop-chromium
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, gotoTab, card, fillTrade, clickSave, IMG } from '../helpers/app.mjs';
import { signInViaUi, openSyncMenu } from '../helpers/cloud.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const F1 = loadFixture('f1-basic.json');
const EKLER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'raporlar', 'ekler');
const SHOT = !!process.env.EKRAN;

/** Görünür öğelerden görünüm alanı dışına taşanlar + metni kutusuna sığmayan düğmeler. */
function measure(page, rootSel) {
  return page.evaluate(sel => {
    const vw = document.documentElement.clientWidth;
    const root = document.querySelector(sel) || document.body;
    const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
    const name = el => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')) + (el.textContent ? ` "${el.textContent.trim().slice(0, 18)}"` : '');
    const out = { vw, pageOverflow: document.documentElement.scrollWidth - vw, offscreen: [], clipped: [] };
    for (const el of root.querySelectorAll('*')) {
      if (!vis(el)) continue;
      const r = el.getBoundingClientRect();
      // kaydırılabilir bir atası içinde değilse görünüm dışına taşma
      let p = el.parentElement, scrollable = false;
      while (p && p !== document.body) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') { scrollable = true; break; } p = p.parentElement; }
      if (!scrollable && (r.right > vw + 0.5 || r.left < -0.5)) out.offscreen.push(`${name(el)} [${Math.round(r.left)}..${Math.round(r.right)}]`);
      if ((el.tagName === 'BUTTON' || el.classList.contains('stat-val')) && el.scrollWidth > el.clientWidth + 1) out.clipped.push(`${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
    }
    out.offscreen = out.offscreen.slice(0, 12);
    return out;
  }, rootSel);
}

const clean = m => ({ pageOverflow: m.pageOverflow, offscreen: m.offscreen, clipped: m.clipped });
const OK = { pageOverflow: 0, offscreen: [], clipped: [] };

for (const width of [320, 360, 390]) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

    // Yalnızca başlık, menü ve modallar; CSS pikseli ölçeğinde JPEG (depoda küçük kalsın)
    const SHOT_KEYS = ['baslik-girissiz', 'baslik-girisli', 'yedek-menu', 'bulut-menu', 'kontrol-listesi', 'kirpma', 'detay', 'tam-kapat', 'kismi-cikis', 'kademe'];
    const shot = async (page, key, clip) => {
      if (!SHOT || !SHOT_KEYS.includes(key)) return;
      await page.screenshot({ path: path.join(EKLER, `mobil-${width}-${key}.jpg`), type: 'jpeg', quality: 80, scale: 'css', ...(clip ? { clip } : {}) });
    };
    const headerClip = async page => { const t = await page.locator('.tabs').boundingBox(); return { x: 0, y: 0, width, height: Math.ceil(t.y + t.height) }; };

    // G-38 (kapandı): girişsizken başlıktaki 4 düğme (☁ GİRİŞ, ⇅ YEDEK, 🗑 SIFIRLA, ↓ EXCEL) 320 px'e sığmıyordu
    // (↓ EXCEL 31 px taşıyor, sayfa yatay kayıyordu). Düzeltme: main.css'te ≤400/≤360 px için yatay boşluklar daralır.
    test(`başlık (girişsiz) ${width}px: taşma yok, düğme metni kırpılmıyor`, async ({ page }) => {
      await openApp(page, { idb: F1 });
      await expect(page.locator('#backup-btn')).toBeVisible();
      await shot(page, 'baslik-girissiz', await headerClip(page));
      expect(clean(await measure(page, '.header'))).toEqual(OK);
    });

    // G-39 (kapandı): kırpma modalında görselin ebeveyninde padding:10px vardı; Cropper 1.x kap genişliğini
    // ebeveynin offsetWidth'inden (padding dahil) aldığı için dikey ekranda tuval ve kırpma kutusu kabın 20 px
    // dışına taşıyor, sağ kenar ve sağ tutamaçlar görünmüyordu. Düzeltme: padding dış sarmalayıcıda (index.html).
    test(`kırpma tuvali, kutusu ve tutamaçları kabın içinde ${width}px`, async ({ page }) => {
      await openApp(page);
      await page.setInputFiles('#f-screenshot', IMG);
      await page.waitForFunction(() => cropperInstance && cropperInstance.ready);
      const r = await page.evaluate(() => {
        const R = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
        const cont = document.querySelector('#crop-modal .cropper-container');
        return {
          vw: document.documentElement.clientWidth,
          parent: R(cont.parentElement), cont: R(cont),
          box: R(document.querySelector('#crop-modal .cropper-crop-box')),
          canvas: R(document.querySelector('#crop-modal .cropper-canvas')),
          points: [...document.querySelectorAll('#crop-modal .cropper-point')].map(R),
        };
      });
      const inside = (a, b) => a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 && a.b <= b.b + 0.5;
      expect(inside(r.cont, r.parent), 'Cropper kabı görselin ebeveyninin içinde').toBe(true);
      expect(r.cont.r, 'kap görünüm alanının içinde').toBeLessThanOrEqual(r.vw + 0.5);
      expect(inside(r.box, r.cont), 'kırpma kutusu kabın içinde').toBe(true);
      expect(inside(r.canvas, r.cont), 'görsel tuvali kabın içinde').toBe(true);
      expect(r.points).toHaveLength(8);
      // tutamaçlar kutunun kenarına ortalanır (yarısı dışarıda); merkezleri kabın içinde olmalı
      for (const p of r.points) {
        const cx = (p.l + p.r) / 2, cy = (p.t + p.b) / 2;
        expect(cx >= r.cont.l - 0.5 && cx <= r.cont.r + 0.5 && cy >= r.cont.t - 0.5 && cy <= r.cont.b + 0.5, 'tutamaç merkezi kabın içinde').toBe(true);
      }
    });

    test(`başlık (girişli), modallar ve sekmeler ${width}px: modal içeriği görünüm alanında`, async ({ page }) => {
      const results = {};
      // Modal/sekme ölçümünde sayfanın yatay taşması (G-38, girişsiz başlık) ayrı testte; burada yalnızca kökün kendi öğeleri
      const check = async (key, rootSel, { whole = false, clip } = {}) => {
        const m = await measure(page, rootSel);
        results[key] = m;
        await shot(page, key, clip);
        expect({ offscreen: m.offscreen, clipped: m.clipped }, key).toEqual({ offscreen: [], clipped: [] });
        if (whole) expect(m.pageOverflow, `${key}: sayfa yatay taşma`).toBe(0);
      };
      const closeOpen = async () => {
        await page.locator('.modal-overlay.open .modal-handle').first().click();
        await expect(page.locator('.modal-overlay.open')).toHaveCount(0);
      };
      await openApp(page, { idb: F1 });
      await page.click('#backup-btn');
      await expect(page.locator('#sync-menu')).toBeVisible();
      await check('yedek-menu', '#sync-menu');
      await page.click('#backup-btn');
      await gotoTab(page, '+ Ekle');
      await check('ekle-formu', '#page-add');
      await fillTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
      await clickSave(page);
      await expect(page.locator('#checklist-modal')).toHaveClass(/open/);
      await check('kontrol-listesi', '#checklist-modal');
      await closeOpen();
      await page.setInputFiles('#f-screenshot', IMG);
      await expect(page.locator('#crop-modal')).toBeVisible();
      await page.waitForFunction(() => cropperInstance && cropperInstance.ready);
      await check('kirpma', '#crop-modal');
      await page.locator('#crop-modal button', { hasText: 'İPTAL' }).click();
      await gotoTab(page, 'Journal');
      await check('journal', '#page-journal');
      await card(page, 'ETH').click();
      await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
      await check('detay', '#modal-overlay');
      await closeOpen();
      const btn = label => card(page, 'BTC').locator('button.btn-close-trade', { hasText: label });
      await btn('TAM KAPAT').click();
      await expect(page.locator('#close-form')).toBeVisible();
      await check('tam-kapat', '#modal-overlay');
      await closeOpen();
      await btn('KISMİ ÇIKIŞ').click();
      await expect(page.locator('#partial-close-modal')).toHaveClass(/open/);
      await check('kismi-cikis', '#partial-close-modal');
      await closeOpen();
      await btn('KADEME').click();
      await expect(page.locator('#add-position-modal')).toHaveClass(/open/);
      await check('kademe', '#add-position-modal');
      await closeOpen();
      await gotoTab(page, 'Analiz');
      await check('analiz', '#page-analytics');
      await gotoTab(page, '📊 Review');
      await check('review', '#page-review');
      // Girişliyken ⇅ YEDEK gizli: başlık her genişlikte sığmalı ve sayfa yatay taşmamalı
      await signInViaUi(page);
      await gotoTab(page, '+ Ekle');
      await check('baslik-girisli', '.header', { whole: true, clip: await headerClip(page) });
      await openSyncMenu(page);
      await check('bulut-menu', '#sync-menu', { whole: true });
      await test.info().attach('olcum.json', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
    });
  });
}

// A2-32 maskable ikon: başlatıcıların uyguladığı maskelerle (daire, yuvarlak kare) küçük boyutlarda önizleme.
// Simgenin güvenli bölgede (ortadaki %80) kaldığı manifest.spec'te piksel düzeyinde doğrulanıyor; burada
// en yaygın maske olan tam dairede (yarıçap %50) simgenin kesilmediği ölçülür. Simge piksellerinin bir kısmı
// (A2-12 ölçümü: 192 px'te %14'ü) W3C güvenli bölgesinin (yarıçap %40) dışında: daha küçük maske kullanan
// başlatıcılarda çerçeve köşeleri kesilebilir → Aşama 3'te gerçek cihazda elle bakılacak (raporda açık risk).
test('A2-32 maskable ikon daire maskesinde (yarıçap %50) kesilmiyor; 48/72/96 px önizleme', async ({ page }) => {
  await page.goto('./');
  const r = await page.evaluate(async () => {
    const img = new Image(); img.src = 'icons/icon-maskable-192.png'; await img.decode();
    const n = img.naturalWidth, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, n, n).data;
    // Simge (siyah olmayan) piksellerinden merkeze uzaklığı r'yi aşanların sayısı
    const R = n / 2, beyond = { '0.40': 0, '0.45': 0, '0.50': 0 }; let total = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      if (d[i] + d[i + 1] + d[i + 2] <= 30) continue;
      total++;
      const dist = Math.hypot(x + 0.5 - R, y + 0.5 - R) / n;
      for (const k of Object.keys(beyond)) if (dist > Number(k)) beyond[k]++;
    }
    // önizleme sahnesi
    document.body.innerHTML = '<div id="ikon" style="display:flex;gap:16px;padding:16px;background:#333;align-items:center;width:max-content"></div>';
    for (const size of [48, 72, 96]) for (const radius of ['50%', '22%']) {
      const e = new Image(); e.src = img.src; e.style.cssText = `width:${size}px;height:${size}px;border-radius:${radius}`;
      document.getElementById('ikon').appendChild(e);
    }
    await Promise.all([...document.images].map(i => i.decode()));
    return { n, total, beyond };
  });
  if (SHOT) await page.locator('#ikon').screenshot({ path: path.join(EKLER, 'a2-32-maskable-onizleme.png') });
  await test.info().attach('maskable-olcum.json', { body: JSON.stringify(r), contentType: 'application/json' });
  expect(r.beyond['0.50'], 'daire maskesinin (yarıçap %50) dışında simge pikseli').toBe(0);
  expect(r.total, 'simge boş değil').toBeGreaterThan(0.3 * r.n * r.n);
});
