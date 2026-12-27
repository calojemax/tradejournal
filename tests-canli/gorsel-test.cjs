const { chromium } = require('playwright');
const fs = require('fs');
const BASE = 'http://localhost:8766/index.html';
const png = '/tmp/claude-0/s/004267869962/scratchpad/t.png';
const bad = '/tmp/claude-0/s/004267869962/scratchpad/bozuk.png'; fs.writeFileSync(bad, 'bu bir görsel değil');
let ok = 0, fail = 0; const say = (c, m) => { c ? ok++ : fail++; console.log((c ? 'GEÇTİ ' : 'KALDI ') + m); };
async function page(b, { blockVendor = false } = {}) {
  const ctx = await b.newContext(); const p = await ctx.newPage();
  const toasts = [];
  await p.route(/^https?:\/\/(?!localhost)/, r => r.fulfill({ status: 200, body: '', contentType: 'application/javascript' }));
  if (blockVendor) await p.route('**/vendor/cropper.min.*', r => r.abort());
  await p.goto(BASE); await p.waitForTimeout(600);
  await p.exposeFunction('__t', s => toasts.push(s));
  await p.evaluate(() => { const o = window.showToast; window.showToast = (m, t) => { window.__t(m); return o && o(m, t); }; });
  return { ctx, p, toasts };
}
(async () => {
  const b = await chromium.launch();
  // A: Cropper yüklü
  let { ctx, p, toasts } = await page(b);
  say(await p.evaluate(() => typeof Cropper === 'function'), 'A Cropper yerel vendor/den yüklendi');
  await p.setInputFiles('#f-screenshot', png); await p.waitForTimeout(800);
  say(await p.evaluate(() => !!cropperInstance), 'A kırpma örneği kuruldu');
  await p.evaluate(() => confirmCrop()); await p.waitForTimeout(300);
  let s = await p.evaluate(() => screenshotData || '');
  say(s.startsWith('data:image/jpeg') && await p.$eval('#crop-modal', e => getComputedStyle(e).display) === 'none', 'A Uygula: modal kapandı, görsel JPEG olarak kaydedildi');
  say(!toasts.some(t => /yüklenemedi/.test(t)), 'A yanlış "yüklenemedi" uyarısı yok');
  // A2: aynı görseli iptal sonrası tekrar
  await p.setInputFiles('#f-screenshot', []); await p.setInputFiles('#f-screenshot', png); await p.waitForTimeout(800);
  await p.evaluate(() => cancelCrop()); await p.setInputFiles('#f-screenshot', png); await p.waitForTimeout(800);
  say(await p.evaluate(() => !!cropperInstance), 'A2 iptal sonrası aynı görsel: kırpma yine kuruldu');
  await ctx.close();
  // B: Cropper engelli
  ({ ctx, p, toasts } = await page(b, { blockVendor: true }));
  say(await p.evaluate(() => typeof Cropper === 'undefined'), 'B Cropper engellendi (hata senaryosu)');
  await p.setInputFiles('#f-screenshot', png); await p.waitForTimeout(800);
  await p.evaluate(() => confirmCrop()); await p.waitForTimeout(300);
  s = await p.evaluate(() => screenshotData || '');
  const dims = await p.evaluate(s => new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = s; }), s);
  say(s.startsWith('data:image/jpeg') && await p.$eval('#screenshot-preview', e => getComputedStyle(e).display) === 'block', 'B Uygula: görsel kırpılmadan kaydedildi, önizleme görünüyor');
  say(Math.max(...dims) <= 1280, 'B boyut ≤1280 px (' + dims + ')');
  say(toasts.some(t => /kırpılmadan eklendi/.test(t)), 'B kullanıcıya bilgi verildi');
  // B2: kapanış görseli yolu
  await p.evaluate(() => { cropTarget = 'close'; }); await p.evaluate(() => openCropModalForClose(document.getElementById('screenshot-img').src)); await p.waitForTimeout(500);
  await p.evaluate(() => confirmCrop()); await p.waitForTimeout(300);
  say(((await p.evaluate(() => closeScreenshotData || '')) || '').startsWith('data:image/jpeg'), 'B2 kapanış görseli de Cropper olmadan kaydedildi');
  await ctx.close();
  // C: bozuk dosya
  ({ ctx, p, toasts } = await page(b));
  await p.setInputFiles('#f-screenshot', bad); await p.waitForTimeout(800);
  say(toasts.some(t => /açılamadı/.test(t)), 'C bozuk dosyada anlaşılır hata');
  // A3-19: görsel açılamayınca kırpma penceresi açık kalmamalı, dosya seçimi sıfırlanmalı
  say(await p.$eval('#crop-modal', e => getComputedStyle(e).display) === 'none', 'C A3-19 bozuk dosyada kırpma penceresi kapandı');
  say(await p.$eval('#f-screenshot', e => e.files.length === 0), 'C A3-19 dosya seçimi sıfırlandı (aynı dosya yeniden seçilebilir)');
  await p.evaluate(() => confirmCrop()); await p.waitForTimeout(300);
  say(!(await p.evaluate(() => screenshotData)), 'C bozuk dosya kaydedilmedi');
  // C2: ardından geçerli görsel normal açılıyor
  await p.setInputFiles('#f-screenshot', png); await p.waitForTimeout(800);
  say(await p.$eval('#crop-modal', e => getComputedStyle(e).display) === 'flex' && await p.evaluate(() => !!cropperInstance), 'C2 bozuk dosyadan sonra geçerli görsel kırpma penceresinde açıldı');
  await p.evaluate(() => cancelCrop());
  // C3: kapanış görseli yolunda da bozuk dosya pencereyi kapatıyor
  await p.evaluate(() => openCropModalForClose('data:image/png;base64,Ym96dWs=')); await p.waitForTimeout(500);
  say(await p.$eval('#crop-modal', e => getComputedStyle(e).display) === 'none' && toasts.filter(t => /açılamadı/.test(t)).length >= 2, 'C3 kapanış görseli bozuksa da mesaj + pencere kapandı');
  await ctx.close();
  // D: SW ile çevrimdışı
  const ctx2 = await b.newContext(); const p2 = await ctx2.newPage();
  await p2.route(/^https?:\/\/(?!localhost)/, r => r.fulfill({ status: 200, body: '' }));
  await p2.goto(BASE); await p2.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  await p2.reload(); await p2.waitForTimeout(1500);
  const cached = await p2.evaluate(async () => (await caches.keys()).join(','));
  await ctx2.setOffline(true); await p2.reload().catch(() => {}); await p2.waitForTimeout(1500);
  say(await p2.evaluate(() => typeof Cropper === 'function').catch(() => false), 'D çevrimdışı yeniden yüklemede Cropper önbellekten geldi (önbellek: ' + cached + ')');
  await ctx2.close();
  await b.close();
  console.log(`Sonuç: ${ok} geçti, ${fail} kaldı`);
})();
