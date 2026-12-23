// Madde 5: Yeni/düzenlenen işlem formunda otomatik taslak. Kullanım: node tests-canli/taslak.test.js
const { ROOT, serve, baseTrade, newPage, setVal, getTrade, text, partial, run } = require('./ortak');
let APP;
const ID = 1700000000000;
const ls = (page, k) => page.evaluate(k => localStorage.getItem(k), k);
const click = async (page, s) => { await page.click(s); await page.waitForTimeout(20); };
const type = async (page, id, v) => { await page.fill('#' + id, String(v)); };
const pickSymbol = async (page, sym) => { await page.selectOption('#f-symbol-select', '__other__'); await type(page, 'f-symbol', sym); };

async function fillNew(page) {
  await pickSymbol(page, 'TASLAK1');
  await type(page, 'f-entry', 100); await type(page, 'f-sl', 95); await type(page, 'f-possize', 1500);
  await click(page, '#dir-short'); await click(page, '#plan-yes');
  await type(page, 'f-note', 'giriş notu <b>');
  await click(page, '#status-closed'); await type(page, 'f-exit', 90);
  await click(page, '#irq-again-4');
  await type(page, 'icf-note', 'kapanış notu');
  await page.waitForTimeout(400);
}
const formState = (page) => page.evaluate(() => ({
  symbol: document.getElementById('f-symbol').value, entry: document.getElementById('f-entry').value, sl: document.getElementById('f-sl').value,
  pos: document.getElementById('f-possize').value, note: document.getElementById('f-note').value, exit: document.getElementById('f-exit').value,
  dir: selectedDir, plan: selectedPlan, status: selectedTradeStatus, again: inlineReview.again, icf: document.getElementById('icf-note').value, editing: editingTradeId,
}));

const cases = [
  { id: 'S1-yeni-geri', name: 'Yeni işlem: alanlar + yön/plan/durum/değerlendirme doldurulur → sayfa yeniden açılır (geri tuşu) → DEVAM ET ile hepsi geri gelir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await fillNew(page);
    await page.reload(); await page.waitForTimeout(500);
    const banner = await text(page, '#draft-banner');
    await click(page, '#draft-continue');
    const f = await formState(page); await ctx.close();
    const ok = /Kaydedilmemiş taslak/.test(banner) && f.symbol === 'TASLAK1' && f.entry === '100' && f.sl === '95' && f.pos === '1500' && f.note === 'giriş notu <b>'
      && f.dir === 'short' && f.plan === 'yes' && f.status === 'closed' && f.exit === '90' && f.again === 4 && f.icf === 'kapanış notu' && !errors.length;
    return { ok, got: `banner="${banner}" form=${JSON.stringify(f)}${errors.length ? ' | ' + errors : ''}` };
  } },
  { id: 'S2-sekme', name: 'Yeni işlem: sekme değiştirip geri gelince alanlar yerinde; taslak hemen yazılmış', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await pickSymbol(page, 'SEKME'); await type(page, 'f-entry', 42);
    await page.click('.tab:nth-child(2)');
    const d = JSON.parse(await ls(page, 'tradelog_draft') || '{}');
    await page.click('.tab:nth-child(1)');
    const f = await formState(page); await ctx.close();
    return { ok: d.symbol === 'SEKME' && d.entry === '42' && f.symbol === 'SEKME' && f.entry === '42' && !errors.length, got: `taslak=${d.symbol}/${d.entry} form=${f.symbol}/${f.entry}` };
  } },
  { id: 'S3-duzenle', name: 'Düzenleme: değişiklikler tradelog_edit_draft_{id} anahtarına yazılır; yeniden açınca "Yarım kalan düzenleme" → kaldığı yerden; kaydedince temizlenir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade({ note: 'eski not' })]);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    await type(page, 'f-entry', 101); await type(page, 'f-note', 'yeni not'); await click(page, '#plan-no');
    await page.waitForTimeout(400);
    const k = await ls(page, 'tradelog_edit_draft_' + ID);
    const nd = await ls(page, 'tradelog_draft');
    await page.reload(); await page.waitForTimeout(500);
    const banner = await text(page, '#draft-banner');
    await click(page, '#draft-continue'); await page.waitForTimeout(50);
    const f = await formState(page);
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m.classList.contains('open')) confirmChecklist(); });
    await page.waitForTimeout(50);
    const t = await getTrade(page);
    const k2 = await ls(page, 'tradelog_edit_draft_' + ID); await ctx.close();
    const ok = !!k && nd === null && /Yarım kalan düzenleme: TEST/.test(banner) && f.editing === ID && f.entry === '101' && f.note === 'yeni not' && f.plan === 'no'
      && t.entry === 101 && t.note === 'yeni not' && t.planFollowed === 'no' && t.posSize === 1000 && k2 === null && !errors.length;
    return { ok, got: `anahtar=${!!k} yeniTaslak=${nd} banner="${banner}" form=${JSON.stringify(f)} kayıt entry=${t.entry} note=${t.note} plan=${t.planFollowed}; sonra anahtar=${k2}${errors.length ? ' | ' + errors : ''}` };
  } },
  { id: 'S4-iptal', name: 'Düzenleme iptal: taslak silinir, işlem değişmez; tekrar açınca orijinal değerler', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    const before = await getTrade(page);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    const vis = await page.isVisible('#btn-cancel-edit');
    await type(page, 'f-entry', 222); await page.waitForTimeout(400);
    await click(page, '#btn-cancel-edit');
    const k = await ls(page, 'tradelog_edit_draft_' + ID);
    const after = await getTrade(page);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    const f = await formState(page); await ctx.close();
    return { ok: vis && k === null && JSON.stringify(after) === JSON.stringify(before) && f.entry === '100' && !errors.length, got: `düğme=${vis} anahtar=${k} değişmedi=${JSON.stringify(after) === JSON.stringify(before)} entry=${f.entry}` };
  } },
  { id: 'S5-ayri', name: 'Yeni işlem taslağı varken başka işlem düzenlenip kaydedilince yeni işlem taslağı (tradelog_draft) korunur', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await pickSymbol(page, 'YARIM'); await type(page, 'f-entry', 7); await page.waitForTimeout(400);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    await type(page, 'f-note', 'düzenleme'); await page.waitForTimeout(400);
    await page.click('.btn-submit'); await page.waitForTimeout(50);
    await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m.classList.contains('open')) confirmChecklist(); });
    await page.waitForTimeout(50);
    const d = JSON.parse(await ls(page, 'tradelog_draft') || '{}');
    const t = await getTrade(page); await ctx.close();
    return { ok: d.symbol === 'YARIM' && t.note === 'düzenleme' && !errors.length, got: `yeni taslak=${d.symbol} kayıt not=${t.note}` };
  } },
  { id: 'S6-bayat', name: 'Düzenleme taslağından sonra kısmi çıkış yapıldıysa taslak sessizce uygulanmaz, uyarı çıkar (posSize ezilmez)', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [baseTrade()]);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    await type(page, 'f-note', 'bayat'); await page.waitForTimeout(400);
    await page.click('.tab:nth-child(2)');
    await partial(page, 110, 400);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID);
    const banner = await text(page, '#draft-banner');
    const f = await formState(page); await ctx.close();
    return { ok: /başka yoldan değişti/.test(banner) && f.pos === '600' && f.note === '' && !errors.length, got: `banner="${banner.slice(0, 80)}" pos=${f.pos} note="${f.note}"` };
  } },
  { id: 'S7-gorsel', name: 'Görsel taslağa yazılmaz (localStorage kotası): görselli formda taslak küçük ve görselsiz', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await page.evaluate(() => { screenshotData = 'data:image/jpeg;base64,' + 'A'.repeat(600000); inlineCloseScreenshotData = screenshotData; });
    await pickSymbol(page, 'GORSEL'); await page.waitForTimeout(400);
    const raw = await ls(page, 'tradelog_draft'); await ctx.close();
    return { ok: !!raw && raw.length < 5000 && !/data:image/.test(raw) && !errors.length, got: `taslak uzunluk=${raw && raw.length}` };
  } },
  { id: 'S8-kayit', name: 'Yeni işlem kaydedilince taslak temizlenir', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await fillNew(page);
    const before = await ls(page, 'tradelog_draft');
    await page.click('.btn-submit'); await page.waitForTimeout(100);
    const after = await ls(page, 'tradelog_draft'); await ctx.close();
    return { ok: !!before && after === null && !errors.length, got: `önce=${!!before} sonra=${after}` };
  } },
  { id: 'S9-gizlenme', name: 'Uygulama arka plana geçince (visibilitychange) bekleyen taslak hemen yazılır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, []);
    await page.selectOption('#f-symbol-select', '__other__');
    await page.evaluate(() => { const el = document.getElementById('f-symbol'); el.value = 'ANINDA'; el.dispatchEvent(new Event('input', { bubbles: true }));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    const raw = JSON.parse(await ls(page, 'tradelog_draft') || '{}'); await ctx.close();
    return { ok: raw.symbol === 'ANINDA' && !errors.length, got: `taslak=${raw.symbol}` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`Madde 5 — form taslağı (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
