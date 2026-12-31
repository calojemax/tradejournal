// A3-29: Listede olmayan kayıtlı değerler (piyasa, zaman, strateji, duygu, setup kalitesi, hata) düzenlemede silinmez.
// Kullanım: node tests-canli/listede-olmayan.test.js   (gerçek Firebase'e bağlanmaz; dış istekler ortak.js'de taklit edilir)
const { ROOT, serve, baseTrade, newPage, setVal, getTrade, getTrades, editForm, run } = require('./ortak');
let APP;
const ID = 1700000000000;
const FIREBASE_HOSTS = /firestore\.googleapis|identitytoolkit|securetoken|firebaseio|firebaseapp/;

// Gerçek Firebase/Firestore ağ isteği oldu mu? (ortak.js gstatic/googleapis isteklerini boş yanıtla karşılar)
function watchNet(page) {
  const hits = [];
  page.on('request', r => { if (FIREBASE_HOSTS.test(r.url())) hits.push(r.url()); });
  return hits;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Düzenlenen alan dışında her alan aynen kalmalı; hiçbir anahtar silinmemeli
function diff(orig, saved, allow) {
  const bad = [];
  for (const k of Object.keys(orig)) {
    if (!(k in saved)) bad.push(`${k}: SİLİNDİ`);
    else if (!allow.includes(k) && !same(orig[k], saved[k])) bad.push(`${k}: ${JSON.stringify(orig[k])} → ${JSON.stringify(saved[k])}`);
  }
  return bad;
}
const formState = page => page.evaluate(() => ({
  market: document.getElementById('f-market').value,
  marketText: document.getElementById('f-market').selectedOptions[0]?.textContent || '',
  tf: document.getElementById('f-tf').value,
  emotion: document.getElementById('f-emotion').value,
  quality: document.getElementById('f-quality').value,
  symSel: document.getElementById('f-symbol-select').value,
  sym: document.getElementById('f-symbol').value,
  strategies: getSelectedStrategies(),
  inlineSel: [...document.querySelectorAll('#inline-mistake-list .mistake-item.selected')].map(m => m.dataset.val),
  temps: document.querySelectorAll('[data-temp="1"]').length,
}));
const openEdit = async page => { await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID); await page.waitForTimeout(50); };
const save = async page => {
  await page.click('.btn-submit'); await page.waitForTimeout(50);
  await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m && m.classList.contains('open')) confirmChecklist(); });
  await page.waitForTimeout(50);
};

const UNKNOWN_OPEN = baseTrade({
  market: 'Vadeli', symbol: 'XAUUSD', timeframe: '1H', emotion: 'Heyecanlı', setupQuality: 'S',
  strategies: ['Ichimoku', 'Breakout', 'Diğer (A) B)', 'Diğer (ikinci)', 'Fibonacci (0.705)'],
  mistakes: ['Geç Giriş X'], customField: { a: 1 },
});
const UNKNOWN_CLOSED = baseTrade({
  market: 'Emtia', symbol: 'ALTIN', timeframe: 'H4', emotion: 'Bıkkın', strategy: 'Eski Strateji', strategies: undefined,
  isOpen: false, outcome: 'win', exitPrice: 110, exitDate: '2026-12-02', pnl: 100,
  mistakes: ['FOMO', 'Haber Saatini Kaçırdım'], review: { again: 4, exit: 3, plan: 5 }, closeNote: 'kapanış notu',
});
delete UNKNOWN_CLOSED.strategies;
const KNOWN_CLOSED = baseTrade({
  market: 'Forex', symbol: 'EURUSD', timeframe: 'H4', emotion: 'Sakin', setupQuality: 'A',
  strategies: ['Breakout', 'Fibonacci (0.618)', 'Diğer (Reversal)'],
  isOpen: false, outcome: 'win', exitPrice: 110, exitDate: '2026-12-02', pnl: 100,
  mistakes: ['FOMO'], review: { again: 4, exit: 3, plan: 5 }, closeNote: 'not',
});

const cases = [
  { id: 'L1-acik', name: 'Açık işlem: listede olmayan piyasa/zaman/strateji/duygu/kalite seçili görünür, Poz değişince kalanlar aynen kalır', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [UNKNOWN_OPEN]); const net = watchNet(page);
    await openEdit(page); const f = await formState(page);
    await setVal(page, 'f-possize', 2500); await save(page);
    const t = await getTrade(page);
    // Kalıcılık: tradelog_v3 açılışta IndexedDB'ye taşınır; yeniden yüklemede okunan kayıt aynı olmalı
    await page.waitForTimeout(300); await page.reload();
    await page.waitForFunction(() => typeof trades !== 'undefined' && trades.length > 0); await page.waitForTimeout(300);
    const stored = await getTrade(page);
    const temps = await page.evaluate(() => document.querySelectorAll('[data-temp="1"]').length); await ctx.close();
    const bad = diff(UNKNOWN_OPEN, t, ['posSize']);
    const formOk = f.market === 'Vadeli' && /Vadeli/.test(f.marketText) && f.tf === '1H' && f.emotion === 'Heyecanlı' && f.quality === 'S' && f.sym === 'XAUUSD'
      && same([...f.strategies].sort(), [...UNKNOWN_OPEN.strategies].sort());
    return { ok: formOk && !bad.length && t.posSize === 2500 && same(stored, t) && temps === 0 && !net.length && !errors.length,
      got: `form=${JSON.stringify(f)} | fark=[${bad.join('; ')}] poz=${t.posSize} yenileme sonrası aynı=${same(stored, t)} geçici=${temps} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'L2-kapali', name: 'Kapalı işlem: listede olmayan hata/duygu/eski strateji korunur; ALTIN Emtia listesinde "Altın" olarak seçili', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [UNKNOWN_CLOSED]); const net = watchNet(page);
    await openEdit(page); const f = await formState(page);
    await setVal(page, 'f-note', 'yeni not'); await save(page);
    const t = await getTrade(page); await ctx.close();
    const bad = diff(UNKNOWN_CLOSED, t, ['note']);
    const formOk = f.market === 'Emtia' && f.symSel === 'Altın' && f.sym === 'ALTIN' && f.emotion === 'Bıkkın'
      && same(f.inlineSel.sort(), ['FOMO', 'Haber Saatini Kaçırdım'].sort()) && same(f.strategies, ['Eski Strateji']);
    return { ok: formOk && !bad.length && t.note === 'yeni not' && same(t.strategies, ['Eski Strateji']) && t.strategy === 'Eski Strateji' && !net.length && !errors.length,
      got: `form=${JSON.stringify(f)} | fark=[${bad.join('; ')}] strategies=${JSON.stringify(t.strategies)} strategy=${t.strategy} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'L3-bilinen', name: 'Bilinen değerler: normal düzenleme akışı aynı, geçici seçenek eklenmez', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [KNOWN_CLOSED]); const net = watchNet(page);
    await openEdit(page); const f = await formState(page);
    await setVal(page, 'f-possize', 1000); await setVal(page, 'f-note', 'değişti'); await save(page);
    const t = await getTrade(page); await ctx.close();
    const bad = diff(KNOWN_CLOSED, t, ['note']);
    return { ok: f.temps === 0 && f.market === 'Forex' && f.tf === 'H4' && f.emotion === 'Sakin' && f.quality === 'A' && !bad.length && t.note === 'değişti' && !net.length && !errors.length,
      got: `form=${JSON.stringify(f)} | fark=[${bad.join('; ')}] ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'L4-yeni', name: 'Bilinmeyen değerli işlemi düzenleyip kaydettikten sonra yeni işlem ekleme bozulmaz (geçici seçenek kalmaz)', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [UNKNOWN_OPEN]); const net = watchNet(page);
    await openEdit(page); await save(page);
    const after = await formState(page);
    const counts = await page.evaluate(() => ['f-market', 'f-tf', 'f-emotion', 'f-quality'].map(id => document.getElementById(id).options.length));
    await page.evaluate(() => { document.getElementById('f-market').value = 'Kripto'; onMarketChange(); });
    await page.selectOption('#f-symbol-select', 'BTC');
    await setVal(page, 'f-entry', 100); await setVal(page, 'f-possize', 500);
    await page.selectOption('#f-emotion', 'Nötr');
    await page.check('#strategy-checkboxes input[value="VWAP"]');
    await save(page);
    const all = await getTrades(page); await ctx.close();
    const n = all.find(t => t.id !== ID);
    return { ok: after.temps === 0 && same(counts, [5, 7, 11, 5]) && all.length === 2 && n && n.symbol === 'BTC' && n.market === 'Kripto' && n.emotion === 'Nötr' && same(n.strategies, ['VWAP']) && n.timeframe === "H1" && after.tf === "H1" && !net.length && !errors.length,
      got: `geçici=${after.temps} seçenek sayıları=${counts} yeni=${n && JSON.stringify({ s: n.symbol, m: n.market, e: n.emotion, st: n.strategies, tf: n.timeframe })} ağ=${net.length} hata=${errors.join('|')}` };
  } },
  { id: 'L5-kaldir', name: 'Kullanıcı listede olmayan strateji ve hatanın işaretini kaldırırsa yalnız onlar çıkar', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [UNKNOWN_CLOSED, Object.assign({}, UNKNOWN_OPEN, { id: ID + 1 })]);
    await openEdit(page);
    await page.uncheck('#strategy-checkboxes [data-temp="1"] input');
    await page.click('#inline-mistake-list .mistake-item[data-temp="1"]');
    await save(page);
    const t = await getTrade(page); await ctx.close();
    return { ok: same(t.strategies, []) && same(t.mistakes, ['FOMO']) && t.emotion === 'Bıkkın' && t.strategy === 'Eski Strateji' && !errors.length,
      got: `strategies=${JSON.stringify(t.strategies)} mistakes=${JSON.stringify(t.mistakes)} emotion=${t.emotion}` };
  } },
  { id: 'L6-gecis', name: 'Bilinmeyen değerli işlemden iptal ile çıkıp bilinen işlemi düzenleyince eski geçici seçenekler görünmez', fn: async (b) => {
    const { ctx, page, errors } = await newPage(b, APP.base, [Object.assign({}, UNKNOWN_OPEN, { id: ID + 1 }), KNOWN_CLOSED]);
    await page.evaluate(id => editTrade({ stopPropagation() {} }, id), ID + 1); await page.waitForTimeout(50);
    const t1 = (await formState(page)).temps;
    await page.evaluate(() => cancelEdit());
    const t2 = (await formState(page)).temps;
    await openEdit(page); const f = await formState(page); await save(page);
    const t = await getTrade(page); const other = await getTrade(page, ID + 1); await ctx.close();
    return { ok: t1 > 0 && t2 === 0 && f.temps === 0 && !diff(KNOWN_CLOSED, t, []).length && !diff(UNKNOWN_OPEN, other, ['id']).length && !errors.length,
      got: `geçici: düzenlemede=${t1} iptal sonrası=${t2} bilinende=${f.temps}; fark=[${diff(KNOWN_CLOSED, t, []).join('; ')}]` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`A3-29 — listede olmayan değerleri koruma (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
