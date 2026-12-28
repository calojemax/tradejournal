// Madde 2: Kapanmış (kısmi çıkışlı) işlem kartında çıkış özeti. Kullanım: node tests-canli/kart-ozet.test.js
const { ROOT, serve, baseTrade, newPage, text, run } = require('./ortak');
let APP;
const ID = 1700000000000;

const closedByPartials = baseTrade({
  entry: 43746.666667, posSize: 0, originalPosSize: 3000, isOpen: false, outcome: 'win', pnl: 124.22, exitPrice: 46000, exitDate: '2026-12-15',
  entries: [{ price: 43000, size: 1000, date: '2026-12-10' }, { price: 43740, size: 1000, date: '2026-12-11' }, { price: 44500, size: 1000, date: '2026-12-12' }],
  partialExits: [
    { price: 44000, size: 1000, date: '2026-12-13', pnl: 5.79, note: '' },
    { price: 45000, size: 1000, date: '2026-12-14', pnl: 28.65, note: '' },
    { price: 46000, size: 1000, date: '2026-12-15', pnl: 89.78, note: '' }],
});
// 1000@100 → kısmi 400@110 (+40) → TAM KAPAT 120 (kalan 600: +120) → toplam +160
const closedByFull = baseTrade({ posSize: 600, originalPosSize: 1000, isOpen: false, outcome: 'win', pnl: 160, exitPrice: 120, exitDate: '2026-12-03',
  partialExits: [{ price: 110, size: 400, date: '2026-12-02', pnl: 40, note: '' }] });

const card = (page) => text(page, '#trade-list .trade-card');

const cases = [
  { id: 'O1', name: 'Kısmi çıkışlarla kapanmış: ort. giriş, toplam poz, her çıkış fiyat/tutar/kâr-zarar, ort. çıkış, toplam P&L', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [closedByPartials]);
    const c = await card(page);
    const ex = await page.$$eval('#trade-list .card-exits .ce-exit', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
    await ctx.close();
    const ok = /Ort\. giriş: 43746\.67/.test(c) && /Toplam poz: \$3,000/.test(c) && ex.length === 3
      && /44000 · \$1,000.*\+\$5\.79/.test(ex[0]) && /45000 · \$1,000.*\+\$28\.65/.test(ex[1]) && /46000 · \$1,000.*\+\$89\.78/.test(ex[2])
      && /Ort\. çıkış: 45000/.test(c) && /Toplam P&L: \+\$124\.22/.test(c) && !errors.length;
    return { ok, got: `kart="${c.slice(0, 400)}"${errors.length ? ' | ' + errors : ''}` };
  } },
  { id: 'O2', name: 'Kısmi + TAM KAPAT: kalan kapanış da listelenir; ort. çıkış tutar ağırlıklı (400@110 + 600@120 = 116); toplam +$160', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [closedByFull]);
    const c = await card(page);
    const ex = await page.$$eval('#trade-list .card-exits .ce-exit', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
    await page.evaluate(id => showDetail(id, false), ID);
    const d = await text(page, '#modal-body');
    await ctx.close();
    const ok = ex.length === 2 && /110 · \$400.*\+\$40\.00/.test(ex[0]) && /Kapanış 120 · \$600.*\+\$120\.00/.test(ex[1]) && /Toplam poz: \$1,000/.test(c)
      && /Ort\. çıkış: 116(?![\d.])/.test(c) && /Toplam P&L: \+\$160\.00/.test(c) && /Toplam Poz\s*\$1,000/.test(d) && /Ort\. Çıkış\s*116/.test(d) && !errors.length;
    return { ok, got: `çıkışlar=${JSON.stringify(ex)} kart="${c.slice(0, 300)}" detay="${d.slice(0, 200)}"` };
  } },
  { id: 'O3', name: 'Kullanıcı kaynaklı alanlar kaçışlı: HTML içeren giriş/fiyat değeri öğe oluşturmaz, betik çalışmaz', fn: async (b) => {
    const evil = '<img src=x onerror="window.__xss=1">';
    const t = Object.assign({}, closedByFull, { entry: evil, partialExits: [{ price: evil, size: 400, date: evil, pnl: 40, note: evil }] });
    const { ctx, page, errors } = await newPage(b, APP.base, [t]);
    await page.evaluate(id => { showDetail(id, false); openPartialEditModal(id); }, ID);
    await page.waitForTimeout(200);
    const imgs = await page.$$eval('#trade-list .card-exits img, #partial-edit-body img, #modal-body img', e => e.length);
    const xss = await page.evaluate(() => window.__xss);
    const shown = await text(page, '#trade-list .card-exits');
    const shown2 = await text(page, '#partial-edit-body');
    await ctx.close();
    return { ok: imgs === 0 && xss === undefined && /<img/.test(shown2) && /Giriş: —/.test(shown), got: `img=${imgs} xss=${xss} kart="${shown.slice(0, 80)}" düzenle="${shown2.slice(0, 80)}"` };
  } },
  { id: 'O4', name: 'Mobil 320px: kart ve özet yatay taşmıyor (çok çıkışlı, uzun sayılar)', fn: async (b) => {
    const many = Object.assign({}, closedByPartials, { partialExits: Array.from({ length: 6 }, (_, i) => ({ price: 0.000012345678 + i, size: 123456789.12, date: '2026-12-1' + i, pnl: -98765.43, note: '' })) });
    const { ctx, page, errors } = await newPage(b, APP.base, [many], { viewport: { width: 320, height: 700 } });
    await page.click('.tab:nth-child(2)');
    const m = await page.evaluate(() => {
      const c = document.querySelector('#trade-list .trade-card'); const e = c.querySelector('.card-exits');
      return { cw: c.clientWidth, sw: c.scrollWidth, ew: e ? e.scrollWidth : -1, ec: e ? e.clientWidth : -1, doc: document.documentElement.scrollWidth, vw: window.innerWidth };
    });
    await ctx.close();
    return { ok: m.ew > 0 && m.sw <= m.cw && m.ew <= m.ec && m.doc <= m.vw && !errors.length, got: JSON.stringify(m) };
  } },
  { id: 'O5', name: 'Açık işlem kartı eskisi gibi tek satır "kısmi çıkış · Realize"', fn: async (b) => {
    const t = baseTrade({ posSize: 600, originalPosSize: 1000, pnl: 40, partialExits: [{ price: 110, size: 400, date: '2026-12-02', pnl: 40, note: '' }] });
    const { ctx, page, errors } = await newPage(b, APP.base, [t]);
    const c = await card(page); const has = await page.$('#trade-list .card-exits'); await ctx.close();
    return { ok: /1 kısmi çıkış · Realize: \+\$40\.00/.test(c) && !has && !errors.length, got: c.slice(0, 200) };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Madde 2 — kapanmış işlem kartı özeti (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
