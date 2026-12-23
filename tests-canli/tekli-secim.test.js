// Madde 3: Tekli seçim düğmelerine tekrar dokununca seçim kalkar. Kullanım: node tests-canli/tekli-secim.test.js
const { ROOT, serve, baseTrade, newPage, setVal, getTrade, run } = require('./ortak');
let APP;
const ID = 1700000000000;
const sel = (page, s) => page.$eval(s, e => e.classList.contains('selected') || e.classList.contains('active') || /active-/.test(e.className));

async function openForm(page) {
  await page.evaluate(() => switchPage('add', document.querySelector('.tab')));
  await page.evaluate(() => { document.getElementById('f-market').value = 'Diğer'; onMarketChange(); });
  await setVal(page, 'f-symbol', 'FORM'); await setVal(page, 'f-entry', 100); await setVal(page, 'f-possize', 1000);
}

const cases = [
  { id: 'T1-modal', name: 'Kapanış penceresi: "Hatasız / Mükemmel uygulama" iki kez → seçim kalkar, kayıtta hata listesi boş', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => openCloseModal(id), ID);
    const h = '#mistake-list .mistake-item[data-val="Hatasız"]';
    await page.click(h); const s1 = await sel(page, h); const a1 = await page.evaluate(() => [...selectedMistakes]);
    await page.click(h); const s2 = await sel(page, h); const a2 = await page.evaluate(() => [...selectedMistakes]);
    await setVal(page, 'cf-exit', 110); await page.click('#btn-confirm-close');
    const t = await getTrade(page); await ctx.close();
    return { ok: s1 && a1.join() === 'Hatasız' && !s2 && a2.length === 0 && t.mistakes.length === 0 && !errors.length, got: `1. dokunuş=${s1} ${a1}; 2. dokunuş=${s2} [${a2}]; kayıt=${JSON.stringify(t.mistakes)}` };
  } },
  { id: 'T2-form', name: 'Formdaki satır içi kapanış: Hatasız iki kez → seçim kalkar, kayıtta boş', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await openForm(page);
    await page.click('#status-closed'); await setVal(page, 'f-exit', 110);
    const h = '#inline-mistake-list .mistake-item[data-val="Hatasız"]';
    await page.click(h); const s1 = await sel(page, h);
    await page.click(h); const s2 = await sel(page, h);
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await page.evaluate(() => JSON.parse(JSON.stringify(trades.find(t => t.symbol === 'FORM')))); await ctx.close();
    return { ok: s1 && !s2 && t && t.mistakes.length === 0 && !errors.length, got: `1=${s1} 2=${s2} kayıt=${t && JSON.stringify(t.mistakes)}` };
  } },
  { id: 'T3-kapsam', name: 'Kapanış penceresinde Hatasız → FOMO: penceredeki Hatasız seçimi görsel olarak da kalkar; form listesi etkilenmez', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(() => { const el = document.querySelector('#inline-mistake-list .mistake-item[data-val="FOMO"]'); toggleInlineMistake(el); });
    await page.evaluate(id => openCloseModal(id), ID);
    await page.click('#mistake-list .mistake-item[data-val="Hatasız"]');
    await page.click('#mistake-list .mistake-item[data-val="FOMO"]');
    const hModal = await sel(page, '#mistake-list .mistake-item[data-val="Hatasız"]');
    const fInline = await sel(page, '#inline-mistake-list .mistake-item[data-val="FOMO"]');
    const arr = await page.evaluate(() => [...selectedMistakes]); await ctx.close();
    return { ok: !hModal && fInline && arr.join() === 'FOMO' && !errors.length, got: `pencere Hatasız=${hModal} form FOMO=${fInline} seçili=${arr}` };
  } },
  { id: 'T4-plan', name: 'Plan Uyumu (PLAN DAHİLİ) iki kez → seçim kalkar, planFollowed null kaydedilir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await openForm(page);
    await page.click('#plan-yes'); const s1 = await sel(page, '#plan-yes');
    await page.click('#plan-yes'); const s2 = await sel(page, '#plan-yes');
    await page.click('#status-closed'); await setVal(page, 'f-exit', 110);
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    const t = await page.evaluate(() => JSON.parse(JSON.stringify(trades.find(t => t.symbol === 'FORM')))); await ctx.close();
    return { ok: s1 && !s2 && t.planFollowed === null && !errors.length, got: `1=${s1} 2=${s2} planFollowed=${t.planFollowed}` };
  } },
  { id: 'T5-review', name: 'Kapanış değerlendirmesi düğmesi iki kez → seçim kalkar (pencere ve form)', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => openCloseModal(id), ID);
    const m = '#close-form .three-toggle button[id^="rq-again-"], #close-form [id^="rq-again-"]';
    const first = await page.$eval(m, e => e.id);
    await page.click('#' + first); const r1 = await page.evaluate(() => cfReview.again);
    await page.click('#' + first); const r2 = await page.evaluate(() => cfReview.again);
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    await page.evaluate(() => switchPage('add', document.querySelector('.tab')));
    await page.click('#status-closed');
    const fi = await page.$eval('[id^="irq-plan-"]', e => e.id);
    await page.click('#' + fi); const i1 = await page.evaluate(() => inlineReview.plan);
    await page.click('#' + fi); const i2 = await page.evaluate(() => inlineReview.plan);
    const cls = await page.$eval('#' + fi, e => e.className); await ctx.close();
    return { ok: r1 != null && r2 === null && i1 != null && i2 === null && !/active-/.test(cls) && !errors.length, got: `pencere: ${r1} → ${r2}; form: ${i1} → ${i2} (${cls})` };
  } },
  { id: 'T6-fib', name: 'Fibonacci seviye düğmesi iki kez → seçim ve değer temizlenir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await page.evaluate(() => { document.getElementById('strategy-fib-cb').click(); });
    const btn = '.fib-btn:nth-child(4)';
    await page.click(btn); const v1 = await page.inputValue('#fib-level-custom'); const s1 = await sel(page, btn);
    await page.click(btn); const v2 = await page.inputValue('#fib-level-custom'); const s2 = await sel(page, btn); await ctx.close();
    return { ok: v1 === '0.618' && s1 && v2 === '' && !s2 && !errors.length, got: `1=${v1}/${s1} 2="${v2}"/${s2}` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Madde 3 — tekli seçim düğmeleri (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
