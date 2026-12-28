// Madde 4: Kapanış değerlendirmesi 1–5 ölçek; eski değerler okunur; eski sürüm yeni değerle çökmez.
// Kullanım: node tests-canli/degerlendirme.test.js
const { ROOT, serve, checkoutRev, baseTrade, newPage, setVal, getTrade, text, run } = require('./ortak');
let APP, MAIN;
const ID = 1700000000000;
const closedTrade = (review) => baseTrade({ isOpen: false, outcome: 'win', pnl: 100, exitPrice: 110, exitDate: '2026-12-02', review, closeNote: 'not' });
const active = (page, id) => page.$eval('#' + id, e => /active-/.test(e.className)).catch(() => false);

const cases = [
  { id: 'D1-pencere', name: 'Kapanış penceresi: her soruda 1–5 düğme ve anlam etiketleri; seçim sayı olarak kaydedilir, detayda etiketle görünür', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => openCloseModal(id), ID);
    const counts = await page.evaluate(() => ['again', 'exit', 'plan'].map(k => document.querySelectorAll(`#rq-${k}-group .ft-btns button`).length));
    const legA = await text(page, '#rq-again-group .scale-legend');
    const legE = await text(page, '#rq-exit-group .scale-legend');
    const legP = await text(page, '#rq-plan-group .scale-legend');
    await page.click('#rq-again-4'); await page.click('#rq-exit-2'); await page.click('#rq-plan-5');
    const cur = await text(page, '#rq-again-current');
    await setVal(page, 'cf-exit', 110); await page.click('#btn-confirm-close');
    const t = await getTrade(page);
    await page.evaluate(id => showDetail(id, false), ID);
    const d = await text(page, '#modal-body'); await ctx.close();
    const ok = counts.join() === '5,5,5' && /1 = Kesinlikle almazdım/.test(legA) && /5 = Kesinlikle alırdım/.test(legA)
      && /1 = Çok erken/.test(legE) && /3 = Tam zamanında/.test(legE) && /5 = Çok geç/.test(legE) && /1 = Hiç uymadım/.test(legP) && /5 = Tam uydum/.test(legP)
      && /4\/5 · Muhtemelen alırdım/.test(cur)
      && t.review.again === 4 && t.review.exit === 2 && t.review.plan === 5
      && /4\/5 · Muhtemelen alırdım/.test(d) && /2\/5 · Biraz erken/.test(d) && /5\/5 · Tam uydum/.test(d) && !errors.length;
    return { ok, got: `düğmeler=${counts} kayıt=${JSON.stringify(t.review)} detay="${(d.match(/Kapanış Değerlendirmesi.*/) || [''])[0].slice(0, 160)}"${errors.length ? ' | ' + errors : ''}` };
  } },
  { id: 'D2-form', name: 'Formdan kapalı yeni işlem: 1–5 seçimleri sayı olarak kaydedilir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await page.evaluate(() => { document.getElementById('f-market').value = 'Diğer'; onMarketChange(); });
    await setVal(page, 'f-symbol', 'FORM'); await setVal(page, 'f-entry', 100); await setVal(page, 'f-possize', 1000);
    await page.click('#status-closed'); await setVal(page, 'f-exit', 105);
    await page.click('#irq-again-1'); await page.click('#irq-exit-3'); await page.click('#irq-plan-2');
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await page.evaluate(() => JSON.parse(JSON.stringify(trades.find(t => t.symbol === 'FORM')))); await ctx.close();
    return { ok: t.review.again === 1 && t.review.exit === 3 && t.review.plan === 2 && !errors.length, got: JSON.stringify(t.review) };
  } },
  { id: 'D3-eski-oku', name: 'Eski kayıt (yes/early/partial): detayda eski etiketler; düzenlemede eşlenen düğme seçili (5/2/3); dokunmadan kaydedince değer aynen kalır', fn: async (b) => {
    const rv = { again: 'yes', exit: 'early', plan: 'partial' };
    const { ctx, page, errors } = await newPage(b, APP.base, [closedTrade(rv)]);
    await page.evaluate(id => showDetail(id, false), ID);
    const d = await text(page, '#modal-body');
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID); await page.waitForTimeout(50);
    const a = [await active(page, 'irq-again-5'), await active(page, 'irq-exit-2'), await active(page, 'irq-plan-3')];
    const cur = await text(page, '#irq-exit-current');
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await getTrade(page); await ctx.close();
    const ok = /Kesinlikle alırdım/.test(d) && /Erken çıktım/.test(d) && /Kısmen uydum/.test(d) && a.every(Boolean) && /Erken çıktım \(eski kayıt\)/.test(cur)
      && JSON.stringify(t.review) === JSON.stringify(rv) && !errors.length;
    return { ok, got: `detay ok=${/Kesinlikle alırdım/.test(d)} seçili=${a} gösterge="${cur}" kayıt=${JSON.stringify(t.review)}` };
  } },
  { id: 'D4-eski-degis', name: 'Eski kayıtta yalnızca bir soru değiştirilir (again → 2): o alan sayı olur, diğerleri eski metin kalır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [closedTrade({ again: 'yes', exit: 'late', plan: 'no' })]);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID); await page.waitForTimeout(50);
    await page.click('#irq-again-2');
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await getTrade(page); await ctx.close();
    return { ok: t.review.again === 2 && t.review.exit === 'late' && t.review.plan === 'no' && !errors.length, got: JSON.stringify(t.review) };
  } },
  { id: 'D5-eski-surum', name: 'Eski sürüm (main cf94587) yeni sayısal veriyi açar: hata yok, detay sayıyı gösterir, düzenle-kaydet değeri korur', fn: async (b) => {
    const rv = { again: 4, exit: 2, plan: 5 };
    const { ctx, page, errors } = await newPage(b, MAIN.base, [closedTrade(rv), baseTrade({ id: ID + 1, isOpen: false, outcome: 'loss', pnl: -5, exitPrice: 99, review: { again: 1, exit: 5, plan: 1 } })]);
    await page.evaluate(id => showDetail(id, false), ID);
    const d = await text(page, '#modal-body');
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    await page.evaluate(() => { switchPage('analytics', document.querySelectorAll('.tab')[2]); switchPage('review', document.querySelectorAll('.tab')[3]); switchPage('journal', document.querySelectorAll('.tab')[1]); });
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID); await page.waitForTimeout(50);
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await getTrade(page); await ctx.close();
    const ok = /Tekrar alır mıydın\?\s*4/.test(d) && /Çıkış zamanlaması\s*2/.test(d) && JSON.stringify(t.review) === JSON.stringify(rv) && !errors.length;
    return { ok, got: `detay="${(d.match(/Kapanış Değerlendirmesi.*/) || [''])[0].slice(0, 120)}" kayıt=${JSON.stringify(t.review)}${errors.length ? ' | HATA: ' + errors : ''}` };
  } },
  { id: 'D6-analiz', name: 'Analiz/Review ekranları sayısal ve eski değerlerle hatasız açılır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [closedTrade({ again: 4, exit: 2, plan: 5 }), baseTrade({ id: ID + 1, isOpen: false, outcome: 'loss', pnl: -5, exitPrice: 99, review: { again: 'no', exit: 'late', plan: 'partial' } })]);
    await page.evaluate(() => { switchPage('analytics', document.querySelectorAll('.tab')[2]); switchPage('review', document.querySelectorAll('.tab')[3]); });
    await page.waitForTimeout(200);
    const r = await text(page, '#review-content'); await ctx.close();
    return { ok: r.length > 0 && !errors.length, got: `review uzunluk=${r.length}${errors.length ? ' | ' + errors : ''}` };
  } },
  { id: 'D7-mobil', name: '320px: 1–5 düğmeler ve etiketler yatay taşmaz', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()], { viewport: { width: 320, height: 700 } });
    await page.evaluate(id => openCloseModal(id), ID);
    const m = await page.evaluate(() => [...document.querySelectorAll('#close-form .five-toggle')].map(g => g.scrollWidth <= g.clientWidth + 1));
    const doc = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth); await ctx.close();
    return { ok: m.length === 3 && m.every(Boolean) && doc && !errors.length, got: `grup sığıyor=${m} sayfa=${doc}` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  MAIN = serve(checkoutRev('cf94587'));
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Madde 4 — 1–5 değerlendirme (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); MAIN.kill(); }
})();
