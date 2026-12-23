// A2-31 (Kart 12) — Görsel sıkıştırma ölçümü: fikstür × kodlama seçeneği → boyut ve kalite tablosu.
// Çalıştırma: node tests/tools/gorsel-olcum.mjs   (ağ yok; yalnızca yerel Chromium, about:blank)
// Çıktı: Markdown tablo (docs/raporlar/asama3-kart12-gorsel.md'deki tablo bununla üretildi).
//
// Kalite ölçüleri (parlaklık kanalı, 8×8 pencereli SSIM; 1 = birebir):
//   SSIM-k: saklanan görsel, AYNI boyuta küçültülmüş kayıpsız orijinalle karşılaştırılır → yalnızca sıkıştırma kaybı.
//   SSIM-o: saklanan görsel orijinal boyuta büyütülüp orijinalle karşılaştırılır → küçültme + sıkıştırma, yani
//           "tam ekranda büyütüp okuyunca" kalan netlik (küçük yazıların okunabilirliği için asıl ölçü).
import { chromium } from '@playwright/test';
import { FIXTURES, drawFixture } from '../helpers/gorsel-fikstur.mjs';

const OPTIONS = [
  { name: 'Bugün: 1280 JPEG 0,75', dim: 1280, type: 'image/jpeg', q: 0.75 },
  { name: '1600 JPEG 0,75', dim: 1600, type: 'image/jpeg', q: 0.75 },
  { name: '1600 JPEG 0,80', dim: 1600, type: 'image/jpeg', q: 0.8 },
  { name: '1280 WebP 0,80', dim: 1280, type: 'image/webp', q: 0.8 },
  { name: '1600 WebP 0,75', dim: 1600, type: 'image/webp', q: 0.75 },
  { name: '1600 WebP 0,80', dim: 1600, type: 'image/webp', q: 0.8 },
  { name: '1920 WebP 0,80', dim: 1920, type: 'image/webp', q: 0.8 },
  // Bütçe merdiveni basamakları (yalnızca bütçeyi aşan görsellerde; bkz. src/features/images/encode.js)
  { name: 'merdiven: 1600 WebP 0,70', dim: 1600, type: 'image/webp', q: 0.7 },
  { name: 'merdiven: 1600 WebP 0,60', dim: 1600, type: 'image/webp', q: 0.6 },
  { name: 'merdiven: 1280 WebP 0,60', dim: 1280, type: 'image/webp', q: 0.6 },
  { name: 'merdiven: 1600 JPEG 0,65', dim: 1600, type: 'image/jpeg', q: 0.65 },
  { name: 'merdiven: 1280 JPEG 0,60', dim: 1280, type: 'image/jpeg', q: 0.6 },
];

function measureInPage({ png, options }) {
  const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const draw = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h); return c; };
  const luma = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const l = new Float32Array(c.width * c.height); for (let i = 0, j = 0; i < d.length; i += 4, j++) l[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return l; };
  function ssim(a, b, w, h) {
    const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2; let sum = 0, n = 0;
    for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) {
      let ma = 0, mb = 0; for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) { const k = (y + yy) * w + x + xx; ma += a[k]; mb += b[k]; }
      ma /= 64; mb /= 64; let va = 0, vb = 0, cov = 0;
      for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) { const k = (y + yy) * w + x + xx; const da = a[k] - ma, db = b[k] - mb; va += da * da; vb += db * db; cov += da * db; }
      va /= 63; vb /= 63; cov /= 63;
      sum += ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)); n++;
    }
    return sum / n;
  }
  return load(png).then(async orig => {
    const W = orig.width, H = orig.height, lo = luma(draw(orig, W, H));
    const out = [];
    for (const o of options) {
      const k = Math.min(1, o.dim / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
      const ref = draw(orig, w, h), url = ref.toDataURL(o.type, o.q);
      const dec = await load(url);
      const ssimK = ssim(luma(ref), luma(draw(dec, w, h)), w, h);
      const ssimO = ssim(lo, luma(draw(dec, W, H)), W, H);
      out.push({ name: o.name, w, h, type: url.slice(5, url.indexOf(';')), bytes: url.length, ssimK, ssimO });
    }
    return out;
  });
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route('**/*', r => r.abort());
  const rows = [];
  for (const kind of Object.keys(FIXTURES)) {
    const png = await page.evaluate(drawFixture, kind);
    const res = await page.evaluate(measureInPage, { png, options: OPTIONS });
    rows.push({ kind, pngBytes: png.length, res });
  }
  const kb = b => (b / 1024).toFixed(0);
  console.log(`Chromium ${browser.version()}\n`);
  for (const { kind, pngBytes, res } of rows) {
    console.log(`\n**${kind}** — ${FIXTURES[kind].label} (kaynak PNG dataURL ${kb(pngBytes)} KB)\n`);
    console.log('| Seçenek | Boyut (px) | Biçim | dataURL (KB) | SSIM-k | SSIM-o |');
    console.log('|---|---|---|---:|---:|---:|');
    for (const r of res) console.log(`| ${r.name} | ${r.w}×${r.h} | ${r.type} | ${kb(r.bytes)} | ${r.ssimK.toFixed(4)} | ${r.ssimO.toFixed(4)} |`);
  }
} finally {
  await browser.close();
}
