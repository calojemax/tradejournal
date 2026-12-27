// Mobil hizalama: Ekle formunda Piyasa ve Sembol her piyasa seçeneğinde AYNI SATIRDA kalmalı.
// Kullanım: node tests-canli/piyasa-sembol.test.js   (APP_DIR=<dizin> ile eski sürüm denenebilir)
const { ROOT, serve, baseTrade, newPage, run } = require('./ortak');
let APP;
const MARKETS = ['Kripto', 'Forex', 'Hisse', 'Emtia', 'Endeks'];
const WIDTHS = [320, 360, 390, 412, 1280];

// Görünen sembol giriş kutusunu (seçim listesi ya da metin alanı) ve etiketleri ölçer
const measure = (page) => page.evaluate(() => {
  const r = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height }; };
  const vis = el => el && el.offsetParent !== null && getComputedStyle(el).display !== 'none';
  const mk = document.getElementById('f-market');
  const sel = document.getElementById('f-symbol-select');
  const inp = document.getElementById('f-symbol');
  const labels = [...document.querySelectorAll('#page-add label')];
  const lp = labels.find(l => l.textContent.trim() === 'Piyasa');
  const ls = labels.find(l => l.textContent.trim() === 'Sembol');
  return {
    market: r(mk), lp: r(lp), ls: r(ls),
    sel: vis(sel) ? r(sel) : null, inp: vis(inp) ? r(inp) : null,
    vw: window.innerWidth, sw: document.documentElement.scrollWidth,
  };
});

// Piyasa ve verilen sembol kutusu aynı satırda, Sembol etiketinin altında, taşmasız mı?
function sameRow(m, box) {
  const errs = [];
  if (!box) return ['sembol kutusu görünmüyor'];
  if (Math.abs(box.t - m.market.t) > 2) errs.push(`üst farkı ${Math.round(box.t - m.market.t)}px`);
  if (Math.abs(box.h - m.market.h) > 2) errs.push(`yükseklik ${box.h}≠${m.market.h}`);
  if (box.l < m.market.r) errs.push('Piyasa ile çakışıyor');
  if (box.r > m.vw + 0.5) errs.push(`sağdan taşma ${box.r}>${m.vw}`);
  if (Math.abs(box.l - m.ls.l) > 1) errs.push(`Sembol etiketiyle hizasız (${box.l}≠${m.ls.l})`);
  if (box.t < m.ls.b - 1) errs.push('etiketin üstüne biniyor');
  if (Math.abs(m.ls.t - m.lp.t) > 1) errs.push('etiketler aynı satırda değil');
  if (m.sw > m.vw) errs.push(`yatay kaydırma ${m.sw}>${m.vw}`);
  return errs;
}

const cases = WIDTHS.map(w => ({
  id: `H-${w}`, name: `${w}px: tüm piyasalarda Piyasa+Sembol aynı satırda (ve "Diğer..." metin alanı Sembol sütununda)`,
  fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [], { viewport: { width: w, height: 800 } });
    const bad = [];
    for (const mkt of MARKETS) {
      await page.selectOption('#f-market', mkt);
      const m = await measure(page);
      const box = m.sel || m.inp;
      const e = sameRow(m, box);
      if (e.length) bad.push(`${mkt}: ${e.join(', ')}`);
      if (m.sel) {
        // Hazır listeli piyasa: "Diğer..." → metin alanı Sembol sütununun içinde kalmalı
        await page.selectOption('#f-symbol-select', '__other__');
        const d = await measure(page);
        const e2 = sameRow(d, d.sel);
        if (!d.inp) e2.push('metin alanı görünmüyor');
        else {
          if (d.inp.l < d.ls.l - 1 || d.inp.r > d.sel.r + 1) e2.push(`metin alanı Sembol sütunu dışında (${d.inp.l}-${d.inp.r} / ${d.ls.l}-${d.sel.r})`);
          if (d.inp.t < d.sel.b - 1) e2.push('metin alanı listenin üstüne biniyor');
        }
        if (d.sw > d.vw) e2.push('yatay kaydırma');
        if (e2.length) bad.push(`${mkt}/Diğer: ${e2.join(', ')}`);
      }
    }
    await ctx.close();
    return { ok: !bad.length && !errors.length, got: bad.length ? bad.join(' | ') : `${MARKETS.length} piyasa + Diğer hizalı` + (errors.length ? ' HATA ' + errors : '') };
  },
}));

cases.push({ id: 'H-yaz', name: 'Endeks: Sembol alanına yazılan değer kaydedilecek alana gider (f-symbol)', fn: async (b) => {
  const { ctx, page, errors } = await newPage(b, APP.base, [], { viewport: { width: 360, height: 800 } });
  await page.selectOption('#f-market', 'Endeks');
  await page.fill('#f-symbol', 'nas100');
  const v = await page.inputValue('#f-symbol'); await ctx.close();
  return { ok: v === 'nas100' && !errors.length, got: `f-symbol="${v}"` };
} });

cases.push({ id: 'H-duzenle', name: '360px: Endeks işlemini düzenlerken de Sembol aynı satırda ve değer dolu', fn: async (b) => {
  const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade({ market: 'Endeks', symbol: 'US30' })], { viewport: { width: 360, height: 800 } });
  await page.evaluate(id => editTrade({ stopPropagation() {} }, id), 1700000000000);
  await page.waitForTimeout(50);
  const m = await measure(page); const e = sameRow(m, m.sel || m.inp);
  const v = await page.inputValue('#f-symbol'); await ctx.close();
  return { ok: !e.length && v === 'US30' && !errors.length, got: `${e.join(', ') || 'hizalı'} · f-symbol="${v}"` };
} });

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Piyasa + Sembol mobil hizalama (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
