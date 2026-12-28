// A3-30 / A3-31 / A3-32 (CEO onaylı; tradelog-app main 965854f ile aynı davranış):
//  A3-30 Analiz "Strateji Başarısı" strategies dizisini sayar; dizi yoksa/boşsa eski tekil strategy (yalnız görüntü).
//  A3-31 Her düzenleme açılışında form sıfırlanır: önceki işlemin değerleri boş alanlarda kalmaz (taslaklar bozulmaz).
//  A3-32 Zamanı boş/olmayan eski işlem düzenlenince zaman yazılmaz; formda "— (kayıtta yok)"; kullanıcı seçerse yazılır.
// Kullanım: node tests-canli/a3-30-32.test.js   (APP_DIR=<dizin> ile başka sürüm; gerçek Firebase'e bağlanmaz)
const { ROOT, serve, baseTrade, newPage, setVal, getTrade, getTrades, text, run } = require('./ortak');
let APP;
const ID = 1700000000000;
const FIREBASE_HOSTS = /firestore\.googleapis|identitytoolkit|securetoken|firebaseio|firebaseapp/;
function watchNet(page) {
  const hits = [];
  page.on('request', r => { if (FIREBASE_HOSTS.test(r.url())) hits.push(r.url()); });
  return hits;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function diff(orig, saved, allow) {
  const bad = [];
  for (const k of Object.keys(orig)) {
    if (!(k in saved)) bad.push(`${k}: SİLİNDİ`);
    else if (!allow.includes(k) && !same(orig[k], saved[k])) bad.push(`${k}: ${JSON.stringify(orig[k])} → ${JSON.stringify(saved[k])}`);
  }
  for (const k of Object.keys(saved)) if (!(k in orig) && !allow.includes(k)) bad.push(`${k}: EKLENDİ (${JSON.stringify(saved[k])})`);
  return bad;
}
const formState = page => page.evaluate(() => ({
  tf: document.getElementById('f-tf').value,
  tfText: document.getElementById('f-tf').selectedOptions[0]?.textContent || '',
  emotion: document.getElementById('f-emotion').value,
  quality: document.getElementById('f-quality').value,
  plan: selectedPlan, setupQuality: selectedSetupQuality,
  note: document.getElementById('f-note').value,
  strategies: getSelectedStrategies(),
  mistakes: [...selectedMistakes],
  temps: document.querySelectorAll('[data-temp="1"]').length,
  editing: editingTradeId,
}));
const ls = (page, k) => page.evaluate(k => localStorage.getItem(k), k);
const openEdit = async (page, id = ID) => { await page.evaluate(id => editTrade({ stopPropagation() {} }, id), id); await page.waitForTimeout(50); };
const save = async page => {
  await page.click('.btn-submit'); await page.waitForTimeout(50);
  await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m && m.classList.contains('open')) confirmChecklist(); });
  await page.waitForTimeout(50);
};

// A: dolu duygu/kalite/plan/strateji/hata; B: hepsi boş (açık işlem)
const A = baseTrade({
  id: ID + 2, market: 'Forex', symbol: 'EURUSD', timeframe: 'H4', emotion: 'Sakin', setupQuality: 'A', planFollowed: 'yes',
  strategies: ['Breakout', 'Fibonacci (0.618)', 'Diğer (Reversal)'], note: 'A notu',
  isOpen: false, outcome: 'win', exitPrice: 110, exitDate: '2026-12-02', pnl: 100,
  mistakes: ['FOMO'], review: { again: 4, exit: 3, plan: 5 }, closeNote: 'A kapanış',
});
const B = baseTrade({ id: ID + 1, symbol: 'BOS', timeframe: 'M15' });
const NO_TF = baseTrade({ symbol: 'NOTF' }); delete NO_TF.timeframe;
const EMPTY_TF = baseTrade({ id: ID + 1, symbol: 'BOSTF', timeframe: '' });

function bCase(id, name, between) {
  return { id, name, fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [A, B]); const net = watchNet(page);
    await openEdit(page, A.id);
    const extra = await between(page);
    await openEdit(page, B.id);
    const f = await formState(page);
    await save(page);
    const t = await getTrade(page, B.id); const a = await getTrade(page, A.id);
    const newDraft = await ls(page, 'tradelog_draft'); await ctx.close();
    const bad = diff(B, t, []);
    const formOk = f.emotion === '' && f.quality === '' && f.plan === null && f.setupQuality === null && same(f.strategies, [])
      && same(f.mistakes, []) && f.tf === 'M15' && f.note === '' && f.editing === B.id;
    const ok = formOk && !bad.length && !diff(A, a, []).length && newDraft === null && extra.ok && !net.length && !errors.length;
    return { ok, got: `form=${JSON.stringify(f)} | B fark=[${bad.join('; ')}] A fark=[${diff(A, a, []).join('; ')}] ${extra.got} yeni taslak=${newDraft} ağ=${net.length} hata=${errors.join('|')}` };
  } };
}

const cases = [
  { id: 'a-strateji', name: 'Strateji Başarısı: strategies dizisi sayılır, dizi yok/boşsa eski strategy; açık işlem sayılmaz; aynı değer bir kez', fn: async (b) => {
    const W = Object.assign({}, A, { id: ID + 1, strategies: ['Breakout', 'VWAP', 'VWAP'] });
    const L = Object.assign({}, A, { id: ID + 2, strategies: ['Breakout'], outcome: 'loss', pnl: -50 });
    const OLD = baseTrade({ id: ID + 3, strategy: 'Eski Strateji', isOpen: false, outcome: 'win', exitPrice: 110, exitDate: '2026-12-02', pnl: 100 });
    delete OLD.strategies;
    const EMPTY_ARR = baseTrade({ id: ID + 4, strategies: [], strategy: 'Boş Dizi', isOpen: false, outcome: 'loss', exitPrice: 90, exitDate: '2026-12-02', pnl: -100 });
    const OPEN = baseTrade({ id: ID + 5, strategies: ['Açık Strateji'] });
    const { ctx, page, errors } = await newPage(b, APP.base, [W, L, OLD, EMPTY_ARR, OPEN]); const net = watchNet(page);
    const before = await getTrades(page);
    await page.click('.tab:nth-child(3)'); await page.waitForTimeout(50);
    const rows = await page.$$eval('#strategy-breakdown .symbol-row', rs => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()));
    const after = await getTrades(page); await ctx.close();
    const want = ['Breakout 50% 2 işlem', 'VWAP 100% 1 işlem', 'Eski Strateji 100% 1 işlem', 'Boş Dizi 0% 1 işlem'];
    return { ok: same(rows, want) && same(before, after) && !net.length && !errors.length,
      got: `satırlar=${JSON.stringify(rows)} veri değişmedi=${same(before, after)} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  bCase('b-gecis', 'A düzenlenip iptal edilmeden B (boş duygu/kalite/plan/strateji) düzenlenir → kaydet → B\'ye A\'nın değerleri yazılmaz', async () => ({ ok: true, got: '' })),
  bCase('b-iptal', 'A düzenlenip iptal edilir → B düzenlenir → kaydet → B aynen', async (page) => { await page.evaluate(() => cancelEdit()); return { ok: true, got: '' }; }),
  bCase('b-taslak', 'A\'da yazılan değişiklik A\'nın düzenleme taslağına gider; doğrudan B\'ye geçince B\'ye taşınmaz, A taslağı kalır', async (page) => {
    await page.fill('#f-note', 'A yarım'); await page.waitForTimeout(400);
    const d = JSON.parse(await ls(page, 'tradelog_edit_draft_' + A.id) || '{}');
    return { ok: d.note === 'A yarım' && d.editingId === A.id, got: `A taslağı not=${d.note}` };
  }),
  { id: 'c-zaman', name: 'Zamanı olmayan / boş eski işlem: formda "— (kayıtta yok)", başka alan değişince zaman eklenmez / boş kalır; kullanıcı seçerse yazılır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [NO_TF, EMPTY_TF]); const net = watchNet(page);
    await openEdit(page); const f1 = await formState(page);
    await setVal(page, 'f-note', 'x'); await save(page);
    const t1 = await getTrade(page); const afterSave = await formState(page);
    await openEdit(page, EMPTY_TF.id); const f2 = await formState(page);
    await setVal(page, 'f-possize', 2000); await save(page);
    const t2 = await getTrade(page, EMPTY_TF.id);
    await openEdit(page, EMPTY_TF.id); await page.selectOption('#f-tf', 'H4'); await save(page);
    const t3 = await getTrade(page, EMPTY_TF.id); await ctx.close();
    const b1 = diff(NO_TF, t1, ['note']), b2 = diff(EMPTY_TF, t2, ['posSize']);
    const ok = f1.tf === '' && /kayıtta yok/.test(f1.tfText) && !('timeframe' in t1) && t1.note === 'x' && !b1.length
      && afterSave.tf === 'H1' && afterSave.temps === 0
      && f2.tf === '' && t2.timeframe === '' && t2.posSize === 2000 && !b2.length && t3.timeframe === 'H4' && !net.length && !errors.length;
    return { ok, got: `form1=${f1.tf}/"${f1.tfText}" t1.timeframe=${'timeframe' in t1 ? JSON.stringify(t1.timeframe) : 'YOK'} fark1=[${b1.join('; ')}] kayıt sonrası tf=${afterSave.tf} geçici=${afterSave.temps} | form2=${f2.tf} t2=${JSON.stringify(t2.timeframe)} fark2=[${b2.join('; ')}] | seçince=${t3.timeframe} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'c-sonra-dolu', name: 'Zamanı dolu işlemden sonra zamansız işlem düzenlenince öncekinin zamanı (H4) yazılmaz', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [NO_TF, A]);
    await openEdit(page, A.id); await openEdit(page); const f = await formState(page);
    await setVal(page, 'f-note', 'y'); await save(page);
    const t = await getTrade(page); await ctx.close();
    return { ok: f.tf === '' && !('timeframe' in t) && !diff(NO_TF, t, ['note']).length && !errors.length,
      got: `form tf=${f.tf} kayıt=${'timeframe' in t ? JSON.stringify(t.timeframe) : 'YOK'} fark=[${diff(NO_TF, t, ['note']).join('; ')}]` };
  } },
  { id: 'c-taslak', name: 'Zamansız işlemin düzenleme taslağı yeniden açılınca geri gelir, zaman yine eklenmez', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [NO_TF]);
    await openEdit(page); await page.fill('#f-note', 'taslak notu'); await page.waitForTimeout(400);
    const d = JSON.parse(await ls(page, 'tradelog_edit_draft_' + ID) || '{}');
    await page.reload(); await page.waitForTimeout(500);
    await page.click('#draft-continue'); await page.waitForTimeout(50);
    const f = await formState(page); await save(page);
    const t = await getTrade(page); const left = await ls(page, 'tradelog_edit_draft_' + ID); await ctx.close();
    return { ok: d.tf === '' && f.note === 'taslak notu' && f.tf === '' && f.editing === ID && !('timeframe' in t) && t.note === 'taslak notu' && !diff(NO_TF, t, ['note']).length && left === null && !errors.length,
      got: `taslak tf=${JSON.stringify(d.tf)} form=${JSON.stringify(f)} kayıt tf=${'timeframe' in t ? JSON.stringify(t.timeframe) : 'YOK'} taslak kaldı=${left !== null} hata=${errors.join('|')}` };
  } },
  { id: 'yeni-taslak', name: 'Yeni işlem taslağı düzenleme açılınca silinmez/değişmez; iptal sonrası geri yüklenip kaydedilir; sonraki yeni işlem temiz', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [NO_TF, A]); const net = watchNet(page);
    await page.selectOption('#f-symbol-select', '__other__'); await page.fill('#f-symbol', 'YENI');
    await page.fill('#f-entry', '50'); await page.fill('#f-possize', '300'); await page.selectOption('#f-tf', 'D1');
    await page.selectOption('#f-emotion', 'Nötr'); await page.fill('#f-note', 'yeni işlem notu');
    await page.waitForTimeout(400);
    const d0 = await ls(page, 'tradelog_draft');
    await openEdit(page, A.id); await openEdit(page);
    const d1 = await ls(page, 'tradelog_draft');
    await page.evaluate(() => cancelEdit());
    const d2 = await ls(page, 'tradelog_draft');
    const empty = await formState(page);
    await page.evaluate(() => applyDraft()); await page.waitForTimeout(50);
    const f = await page.evaluate(() => ({ sym: document.getElementById('f-symbol').value, tf: document.getElementById('f-tf').value, emo: document.getElementById('f-emotion').value, note: document.getElementById('f-note').value }));
    await save(page);
    const all = await getTrades(page); const d3 = await ls(page, 'tradelog_draft');
    // ardından taslaksız ikinci yeni işlem: alanlar boş; zaman seçimi önceki kayıttan (D1) taşınır — değişmeyen eski davranış
    await page.selectOption('#f-symbol-select', '__other__'); await page.fill('#f-symbol', 'IKINCI'); await page.fill('#f-entry', '10'); await page.fill('#f-possize', '10');
    await save(page);
    const all2 = await getTrades(page); await ctx.close();
    const n = all.find(t => t.symbol === 'YENI'); const n2 = all2.find(t => t.symbol === 'IKINCI');
    const ok = d0 && d0 === d1 && d0 === d2 && empty.note === '' && empty.temps === 0 && f.sym === 'YENI' && f.tf === 'D1' && f.emo === 'Nötr'
      && n && n.timeframe === 'D1' && n.emotion === 'Nötr' && n.note === 'yeni işlem notu' && n.entry === 50 && all.length === 3 && d3 === null
      && n2 && n2.timeframe === 'D1' && n2.emotion === null && n2.note === '' && all2.length === 4 && !net.length && !errors.length;
    return { ok, got: `taslak aynı kaldı=${d0 === d1 && d0 === d2} geri yüklenen=${JSON.stringify(f)} yeni=${n && JSON.stringify({ tf: n.timeframe, e: n.emotion, note: n.note, entry: n.entry })} taslak silindi=${d3 === null} ikinci=${n2 && JSON.stringify({ tf: n2.timeframe, e: n2.emotion, note: n2.note })} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'yeni-sonra', name: 'Zamansız işlem düzenlenip kaydedildikten sonra yeni işlem: zaman H1, geçici seçenek yok, kayıtta timeframe H1', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [NO_TF]);
    await openEdit(page); await save(page);
    const f = await formState(page);
    const tfOpts = await page.evaluate(() => [...document.getElementById('f-tf').options].map(o => o.value));
    await page.selectOption('#f-symbol-select', '__other__'); await page.fill('#f-symbol', 'YENI2'); await page.fill('#f-entry', '10'); await page.fill('#f-possize', '10');
    await save(page);
    const n = (await getTrades(page)).find(t => t.symbol === 'YENI2'); const t = await getTrade(page); await ctx.close();
    return { ok: f.tf === 'H1' && f.temps === 0 && same(tfOpts, ['M15', 'M30', 'H1', 'H4', 'D1', 'W1', 'MN']) && n && n.timeframe === 'H1' && !('timeframe' in t) && !errors.length,
      got: `tf=${f.tf} seçenekler=${tfOpts} yeni tf=${n && n.timeframe} eski kayıtta tf=${'timeframe' in t ? t.timeframe : 'YOK'}` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`A3-30/31/32 — strateji başarısı, düzenleme sıfırlama, zamansız eski işlem (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
