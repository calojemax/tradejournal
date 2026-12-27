// Madde 6: Kapanış fiyatı alanlarının yanında TP / SL düğmeleri. Kullanım: node tests-canli/tp-sl.test.js
const { ROOT, serve, baseTrade, newPage, setVal, text, run } = require('./ortak');
let APP;
const ID = 1700000000000;

const cases = [
  { id: 'P1-kapanis', name: 'Kapanış penceresi: TP → 120 yazılır, WIN +$200; SL → 95, LOSS −$50', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => openCloseModal(id), ID);
    await page.click('#cf-exit-tp');
    const v1 = await page.inputValue('#cf-exit'); const box1 = await text(page, '#close-calc-box');
    await page.click('#cf-exit-sl');
    const v2 = await page.inputValue('#cf-exit'); const box2 = await text(page, '#close-calc-box'); await ctx.close();
    const ok = v1 === '120' && /WIN/.test(box1) && /\+\$200\.00/.test(box1) && v2 === '95' && /LOSS/.test(box2) && /-?\$-?50\.00/.test(box2) && !errors.length;
    return { ok, got: `TP=${v1} "${box1.slice(0, 90)}" · SL=${v2} "${box2.slice(0, 90)}"` };
  } },
  { id: 'P2-pasif', name: 'TP/SL girilmemiş işlemde düğmeler pasif ve alanı değiştirmez', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade({ tp: null, sl: null, rr: null })]);
    await page.evaluate(id => openCloseModal(id), ID);
    const d = [await page.isDisabled('#cf-exit-tp'), await page.isDisabled('#cf-exit-sl')];
    await page.evaluate(() => fillExitPrice('cf-exit', 'tp'));
    const v = await page.inputValue('#cf-exit');
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    await page.evaluate(id => openPartialCloseModal(id), ID);
    const d2 = [await page.isDisabled('#pc-price-tp'), await page.isDisabled('#pc-price-sl')]; await ctx.close();
    return { ok: d.every(Boolean) && d2.every(Boolean) && v === '' && !errors.length, got: `kapanış pasif=${d} kısmi pasif=${d2} değer="${v}"` };
  } },
  { id: 'P3-kismi', name: 'Kısmi çıkış: TP → pc-price 120; 500$ ile Kısmi P&L +$100', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await setVal(page, 'pc-size', 500);
    await page.click('#pc-price-tp');
    const v = await page.inputValue('#pc-price'); const box = await text(page, '#pc-calc'); await ctx.close();
    return { ok: v === '120' && /\+\$100\.00/.test(box) && !errors.length, got: `değer=${v} "${box}"` };
  } },
  { id: 'P4-form', name: 'Form (satır içi kapanış): TP alanı doluysa düğme etkin, basınca çıkışa yazılır ve sonuç hesaplanır; SL boşken pasif, yazılınca etkin', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await setVal(page, 'f-entry', 100); await setVal(page, 'f-possize', 1000); await setVal(page, 'f-tp', 120);
    await page.click('#status-closed');
    const slDis = await page.isDisabled('#f-exit-sl');
    await page.click('#f-exit-tp');
    const v = await page.inputValue('#f-exit'); const box = await text(page, '#entry-calc-box');
    await setVal(page, 'f-sl', 95);
    const slEn = !(await page.isDisabled('#f-exit-sl'));
    await page.click('#f-exit-sl'); const v2 = await page.inputValue('#f-exit'); await ctx.close();
    return { ok: slDis && v === '120' && /WIN/.test(box) && /\+\$200\.00/.test(box) && slEn && v2 === '95' && !errors.length, got: `SL pasif=${slDis} TP→${v} "${box.slice(0, 80)}" SL etkin=${slEn} SL→${v2}` };
  } },
  { id: 'P5-duzenle', name: 'Kapalı işlemi düzenleme: düğmeler işlemin TP/SL değerini kullanır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade({ isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: '2026-12-02' })]);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    await page.click('#f-exit-tp');
    const v = await page.inputValue('#f-exit'); const box = await text(page, '#entry-calc-box'); await ctx.close();
    return { ok: v === '120' && /\+\$200\.00/.test(box) && !errors.length, got: `${v} "${box.slice(0, 80)}"` };
  } },
  { id: 'P6-mobil', name: '320px: etiket + düğmeler taşmıyor', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()], { viewport: { width: 320, height: 700 } });
    await page.evaluate(id => openPartialCloseModal(id), ID);
    const r = await page.evaluate(() => { const l = document.getElementById('pc-price-tp').closest('label'); const b = document.getElementById('pc-price-sl').getBoundingClientRect(); const lr = l.getBoundingClientRect(); return { ok: b.right <= lr.right + 1 && b.right <= window.innerWidth, b: b.right, l: lr.right }; });
    await ctx.close();
    return { ok: r.ok && !errors.length, got: JSON.stringify(r) };
  } },
  { id: 'P7-etiket', name: 'A3-24: "Çıkış/Kapanış Fiyatı" etiket metnine dokunmak değer yazmaz, yalnızca alanı odaklar (3 yer); düğmeler çalışmaya devam eder', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()], { viewport: { width: 360, height: 800 } });
    // Etiketin metin kısmına (düğmelerin solundaki ilk karakterlere) dokun
    const tapLabel = async (btnId) => {
      const box = await page.evaluate(id => { const r = document.getElementById(id).closest('label').getBoundingClientRect(); return { x: r.left + 6, y: r.top + r.height / 2 }; }, btnId);
      await page.mouse.click(box.x, box.y);
    };
    const res = [];
    // 1) Kapanış penceresi
    await page.evaluate(id => openCloseModal(id), ID);
    await tapLabel('cf-exit-tp');
    res.push(['kapanış', await page.inputValue('#cf-exit'), await page.evaluate(() => document.activeElement.id)]);
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    // 2) Kısmi çıkış
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await tapLabel('pc-price-tp');
    res.push(['kısmi', await page.inputValue('#pc-price'), await page.evaluate(() => document.activeElement.id)]);
    await page.click('#pc-price-sl'); const pcSl = await page.inputValue('#pc-price');
    await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')));
    // 3) Ekle formu (satır içi kapanış)
    await setVal(page, 'f-entry', 100); await setVal(page, 'f-possize', 1000); await setVal(page, 'f-tp', 120);
    await page.click('#status-closed');
    await tapLabel('f-exit-tp');
    res.push(['form', await page.inputValue('#f-exit'), await page.evaluate(() => document.activeElement.id)]);
    await ctx.close();
    const exp = { kapanış: 'cf-exit', kısmi: 'pc-price', form: 'f-exit' };
    const ok = res.every(([k, v, f]) => v === '' && f === exp[k]) && pcSl === '95' && !errors.length;
    return { ok, got: res.map(([k, v, f]) => `${k}: değer="${v}" odak=${f}`).join(' · ') + ` · SL düğmesi→${pcSl}` + (errors.length ? ' HATA ' + errors : '') };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Madde 6 — TP/SL düğmeleri (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
