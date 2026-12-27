// Madde 1: Kısmi çıkışta kalan pozisyon (CEO: "Kalan Poz: $0 · 1000$ çıkış işlemi kapatıyor").
// (a)(b)(c) veri biçimleri ESKİ f4c0e58 index.html'inin gerçek akışlarıyla üretilir, sonra test edilen
// sürüme (depo kökü) yüklenir. Kullanım: node tests-canli/kismi-cikis.test.js [id-regex]
const { ROOT, serve, checkoutRev, baseTrade, newPage, setVal, getTrade, text, partial, addPos, editForm, near, run } = require('./ortak');

const OLD_REV = 'f4c0e58';
const ID = 1700000000000;
let OLD, NEW;

// Eski sürümde akışı çalıştırıp ortaya çıkan işlemi döndürür
async function produceOld(browser, seedOver, flow) {
  const { ctx, page } = await newPage(browser, OLD.base, [baseTrade(Object.assign({ entry: 43000, sl: 42000, tp: 46000 }, seedOver))]);
  await flow(page);
  const t = await getTrade(page);
  await ctx.close();
  return t;
}
async function openNew(browser, trade) {
  const r = await newPage(browser, NEW.base, [trade]);
  r.downloads = [];
  r.page.on('download', d => r.downloads.push(d.suggestedFilename()));
  return r;
}
async function summary(page, id = ID) {
  await page.evaluate(id => openPartialCloseModal(id), id);
  const s = await text(page, '#partial-close-summary');
  await page.evaluate(() => document.getElementById('partial-close-modal').classList.remove('open'));
  return s;
}
async function undo(page, idx, id = ID) {
  await page.evaluate(id => openPartialEditModal(id), id);
  await page.click(`#partial-edit-modal .pe-undo[data-idx="${idx}"]`);
  await page.waitForTimeout(100);
}
async function fixOpen(page, val, id = ID) {
  await page.evaluate(id => openPartialEditModal(id), id);
  await setVal(page, 'pe-open-size', val);
  await page.click('#pe-open-save');
  await page.waitForTimeout(100);
}
const errs = (e) => e.length ? ` | HATA: ${e.join('; ')}` : '';

// Eski sürüm akışları
const FLOW_A1 = async (p) => { await partial(p, 43500, 500); await addPos(p, 43740, 1000); await addPos(p, 44500, 500); };
const FLOW_A2 = async (p) => { await FLOW_A1(p); await partial(p, 44000, 500); };
const FLOW_B1 = async (p) => { await partial(p, 43500, 400); await editForm(p, { pos: 2000 }); };
const FLOW_B2 = async (p) => { await partial(p, 43500, 500); await partial(p, 44000, 500); await editForm(p, { status: 'open', pos: 2000 }); };
const FLOW_C0 = async (p) => { await partial(p, 43500, 300); };
const FLOW_C1 = async (p) => { await FLOW_C0(p); await editForm(p, { status: 'open', pos: '' }); };

const cases = [
  { id: 'K1-CEO', name: 'CEO verisi birebir benzeri: 3 kademe, ort. 43746.666667, 2 kısmi (+87.30), posSize 2000, originalPosSize=Σçıkış → kalan $2,000, 1000$ çıkış kapatmaz', fn: async (b) => {
    const t0 = baseTrade({ entry: 43746.666667, sl: 42000, tp: 46000, posSize: 2000, originalPosSize: 1000,
      entries: [{ price: 43000, size: 1000, date: '2026-12-10' }, { price: 43740, size: 1000, date: '2026-12-11' }, { price: 44500, size: 1000, date: '2026-12-12' }],
      partialExits: [{ price: 44500, size: 500, date: '2026-12-13', pnl: 8.61, note: '' }, { price: 47000, size: 500, date: '2026-12-14', pnl: 78.69, note: '' }],
      pnl: 87.3 });
    const { ctx, page, errors } = await openNew(b, t0);
    const s = await summary(page);
    const prev = await partial(page, 45000, 1000);
    const t = await getTrade(page); await ctx.close();
    const ok = /Kalan Poz: \$2,000/.test(s) && /Realize: \+\$87\.30/.test(s) && !/tamamen kapanır/i.test(prev) && /Kalan Pozisyon ?\$1,000/.test(prev)
      && t.isOpen === true && t.posSize === 1000 && t.partialExits.length === 3 && t.originalPosSize === 3000 && !errors.length;
    return { ok, got: `özet="${s}" önhesap="${prev}" → isOpen=${t.isOpen} posSize=${t.posSize} orig=${t.originalPosSize}${errs(errors)}` };
  } },
  { id: 'K2-G02', name: 'G-02: 1000 → kısmi 500 → 2. çıkış ön hesabı 110/200 → "Kalan Pozisyon $300", uyarı yok', fn: async (b) => {
    const { ctx, page, errors } = await openNew(b, baseTrade());
    await partial(page, 110, 500);
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await setVal(page, 'pc-price', 110); await setVal(page, 'pc-size', 200);
    const prev = await text(page, '#pc-calc'); await ctx.close();
    return { ok: /Kalan Pozisyon ?\$300/.test(prev) && !/tamamen/i.test(prev) && !errors.length, got: `"${prev}"${errs(errors)}` };
  } },
  { id: 'K3-TR066', name: 'Kalandan büyük çıkış kaydedilmez, satır içi uyarı; düzeltince kalkar; kalana eşit çıkış kapatır', fn: async (b) => {
    const { ctx, page, errors } = await openNew(b, baseTrade());
    await partial(page, 110, 500);
    const before = await getTrade(page);
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await setVal(page, 'pc-price', 110); await setVal(page, 'pc-size', 800);
    const warn1 = await text(page, '#pc-size-warn');
    const vis1 = await page.isVisible('#pc-size-warn');
    await page.click('#partial-close-modal .btn-confirm-close'); await page.waitForTimeout(50);
    const mid = await getTrade(page);
    const stillOpenModal = await page.evaluate(() => document.getElementById('partial-close-modal').classList.contains('open'));
    const noConfirm = await page.evaluate(() => window.__confirms.length === 0);
    await setVal(page, 'pc-size', 300);
    const vis2 = await page.isVisible('#pc-size-warn');
    await page.click('#partial-close-modal .btn-confirm-close'); await page.waitForTimeout(50);
    const t2 = await getTrade(page);
    await partial(page, 120, 200);
    const t3 = await getTrade(page); await ctx.close();
    const ok = warn1 === 'Kalan pozisyon $500; en fazla $500 çıkış girebilirsin.' && vis1 && JSON.stringify(mid) === JSON.stringify(before) && stillOpenModal && noConfirm
      && !vis2 && t2.posSize === 200 && t2.isOpen && t3.isOpen === false && t3.posSize === 0 && near(t3.pnl, 50 + 30 + 40) && t3.outcome === 'win' && !errors.length;
    return { ok, got: `uyarı="${warn1}" görünür=${vis1} veri değişmedi=${JSON.stringify(mid) === JSON.stringify(before)} soru yok=${noConfirm}; 300 → posSize=${t2.posSize}; eşit 200 → isOpen=${t3.isOpen} pnl=${t3.pnl}${errs(errors)}` };
  } },
  { id: 'K4-a1', name: '(a) eski kodla kısmi çıkış sonrası 2 kademe (posSize 2000, originalPosSize 1000) → kalan $2,000; 1000$ çıkış kapatmaz', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_A1);
    const { ctx, page, errors } = await openNew(b, old);
    const s = await summary(page);
    await partial(page, 45000, 1000);
    const t = await getTrade(page); await ctx.close();
    const ok = old.posSize === 2000 && old.originalPosSize === 1000 && /Kalan Poz: \$2,000/.test(s) && t.isOpen && t.posSize === 1000 && t.originalPosSize === 2500 && !errors.length;
    return { ok, got: `eski veri: posSize=${old.posSize} orig=${old.originalPosSize}; yeni özet="${s}" → isOpen=${t.isOpen} posSize=${t.posSize} orig=${t.originalPosSize}${errs(errors)}` };
  } },
  { id: 'K4-a1-geri', name: '(a) Geri al: yedek iner, onay sorulur, çıkış silinir, tutarı açık pozisyona eklenir', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_A1);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    await undo(page, 0);
    const t = await getTrade(page);
    const confirms = await page.evaluate(() => window.__confirms.length); await ctx.close();
    const ok = downloads.length === 1 && /tradelog-yedek/.test(downloads[0]) && confirms === 1 && t.partialExits.length === 0 && t.posSize === 2500 && t.isOpen && t.originalPosSize === 2500 && !errors.length;
    return { ok, got: `indirilen=${downloads} onay=${confirms} → çıkış=${t.partialExits.length} posSize=${t.posSize} orig=${t.originalPosSize}${errs(errors)}` };
  } },
  { id: 'K4-a2', name: '(a) eski kodda 2. çıkış işlemi yanlışlıkla kapatmış → Geri al yeniden açar; Açık pozisyonu düzelt 1500 → 1000$ çıkış kapatmaz', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_A2);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    await undo(page, 1);
    const r = await getTrade(page);
    const note = await text(page, '#partial-edit-modal');
    await fixOpen(page, 1500);
    const f = await getTrade(page);
    await partial(page, 45000, 1000);
    const t = await getTrade(page); await ctx.close();
    const p0 = old.partialExits[0].pnl;
    const ok = old.isOpen === false && old.posSize === 0 && downloads.length >= 1
      && r.isOpen === true && r.exitPrice === null && r.exitDate === null && r.outcome === 'open' && r.posSize === 500 && r.partialExits.length === 1 && near(r.pnl, p0)
      && r.symbol === old.symbol && JSON.stringify(r.entries) === JSON.stringify(old.entries)
      && /Açık pozisyonu düzelt/.test(note)
      && f.posSize === 1500 && f.originalPosSize === 2000 && t.isOpen && t.posSize === 500 && !errors.length;
    return { ok, got: `eski: isOpen=${old.isOpen} posSize=${old.posSize}; geri al → isOpen=${r.isOpen} exit=${r.exitPrice} outcome=${r.outcome} posSize=${r.posSize} pnl=${r.pnl}; düzelt → posSize=${f.posSize} orig=${f.originalPosSize}; 1000 çıkış → isOpen=${t.isOpen} posSize=${t.posSize}${errs(errors)}` };
  } },
  { id: 'K5-b1', name: '(b) eski kodla kısmi çıkış sonrası formdan Poz 2000 yapılmış → kalan $2,000; 1000$ çıkış kapatmaz; Geri al çalışır', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_B1);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    const s = await summary(page);
    await partial(page, 45000, 1000);
    const t = await getTrade(page);
    await undo(page, 1);
    const u = await getTrade(page); await ctx.close();
    const ok = old.posSize === 2000 && old.originalPosSize === 1000 && /Kalan Poz: \$2,000/.test(s) && t.isOpen && t.posSize === 1000
      && downloads.length === 1 && u.isOpen && u.posSize === 2000 && u.partialExits.length === 1 && !errors.length;
    return { ok, got: `eski: posSize=${old.posSize} orig=${old.originalPosSize}; özet="${s}" → posSize=${t.posSize}; geri al → posSize=${u.posSize}${errs(errors)}` };
  } },
  { id: 'K5-b2', name: '(b) doğru kapanmış işlem formdan AÇIK + Poz 2000 ile yeniden açılmış (CEO ekranı: Kalan $0, 2×) → kalan $2,000; 1000$ kapatmaz', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_B2);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    const s = await summary(page);
    await partial(page, 45000, 1000);
    const t = await getTrade(page);
    await undo(page, 2);
    const u = await getTrade(page); await ctx.close();
    const ok = old.isOpen && old.posSize === 2000 && old.originalPosSize === 1000 && old.partialExits.length === 2
      && /Kalan Poz: \$2,000/.test(s) && /Önceki çıkışlar: 2×/.test(s) && t.isOpen && t.posSize === 1000
      && downloads.length === 1 && u.posSize === 2000 && u.partialExits.length === 2 && u.isOpen && !errors.length;
    return { ok, got: `eski: isOpen=${old.isOpen} posSize=${old.posSize} orig=${old.originalPosSize}; özet="${s}" → posSize=${t.posSize}; geri al → posSize=${u.posSize}${errs(errors)}` };
  } },
  { id: 'K6-c1', name: '(c) posSize boş: kalan bilinmiyor → çıkış engellenir ve "Açık pozisyonu düzelt" yolu gösterilir; düzeltince 1000$ çıkış kapatmaz', fn: async (b) => {
    const old = await produceOld(b, { posSize: null }, FLOW_C1);
    const { ctx, page, errors } = await openNew(b, old);
    const s = await summary(page);
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await setVal(page, 'pc-price', 45000); await setVal(page, 'pc-size', 1000);
    const warn = await text(page, '#pc-size-warn');
    await page.click('#partial-close-modal .btn-confirm-close'); await page.waitForTimeout(50);
    const mid = await getTrade(page);
    await page.click('#pc-size-warn .pc-fix-link'); await page.waitForTimeout(50);
    const editOpen = await page.evaluate(() => document.getElementById('partial-edit-modal').classList.contains('open'));
    await setVal(page, 'pe-open-size', 1500);
    await page.click('#pe-open-save'); await page.waitForTimeout(80);
    const f = await getTrade(page);
    await partial(page, 45000, 1000);
    const t = await getTrade(page); await ctx.close();
    const ok = old.isOpen && old.posSize === null && old.partialExits.length === 1 && /bilinmiyor/.test(s)
      && /Açık pozisyonu düzelt/.test(warn) && JSON.stringify(mid) === JSON.stringify(old) && editOpen
      && f.posSize === 1500 && f.originalPosSize === 1800 && t.isOpen && t.posSize === 500 && !errors.length;
    return { ok, got: `eski: posSize=${old.posSize}; özet="${s}" uyarı="${warn}" veri değişmedi=${JSON.stringify(mid) === JSON.stringify(old)}; düzelt → posSize=${f.posSize} orig=${f.originalPosSize}; 1000 → isOpen=${t.isOpen} posSize=${t.posSize}${errs(errors)}` };
  } },
  { id: 'K6-c0', name: '(c) posSize boşken ilk çıkış işlemi kapatmış (eski kod) → Geri al: yedek, yeniden açık, posSize = çıkış tutarı', fn: async (b) => {
    const old = await produceOld(b, { posSize: null }, FLOW_C0);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    await undo(page, 0);
    const r = await getTrade(page); await ctx.close();
    const ok = old.isOpen === false && downloads.length === 1 && r.isOpen && r.posSize === 300 && r.partialExits.length === 0 && r.exitPrice === null && r.outcome === 'open' && near(r.pnl, 0) && !errors.length;
    return { ok, got: `eski: isOpen=${old.isOpen} posSize=${old.posSize}; geri al → isOpen=${r.isOpen} posSize=${r.posSize} pnl=${r.pnl}${errs(errors)}` };
  } },
  { id: 'K7-iptal', name: 'Geri al onayında İptal: yedek iner ama işlem değişmez', fn: async (b) => {
    const old = await produceOld(b, {}, FLOW_A2);
    const { ctx, page, errors, downloads } = await openNew(b, old);
    await page.evaluate(() => { window.__confirmAnswer = false; });
    await undo(page, 1);
    const r = await getTrade(page); await ctx.close();
    return { ok: downloads.length === 1 && JSON.stringify(r) === JSON.stringify(old) && !errors.length, got: `indirilen=${downloads.length} değişmedi=${JSON.stringify(r) === JSON.stringify(old)}${errs(errors)}` };
  } },
  { id: 'K4-a3', name: '(a) eski/main kodla kademe sonrası 2. çıkış posSize\'ı bozmuş (200, gerçek 1700) → 1000$ engellenir; "Kalan yanlış mı?" → düzelt 1700 → 1000$ kapatmaz', fn: async (b) => {
    const old = await produceOld(b, {}, async (p) => { await FLOW_A1(p); await partial(p, 44000, 300); });
    const { ctx, page, errors } = await openNew(b, old);
    await page.evaluate(id => openPartialCloseModal(id), ID);
    await setVal(page, 'pc-price', 45000); await setVal(page, 'pc-size', 1000);
    const warn = await text(page, '#pc-size-warn');
    await page.click('#pc-edit-link'); await page.waitForTimeout(50);
    await setVal(page, 'pe-open-size', 1700); await page.click('#pe-open-save'); await page.waitForTimeout(80);
    const prev = await text(page, '#pc-calc');
    await page.click('#partial-close-modal .btn-confirm-close'); await page.waitForTimeout(50);
    const t = await getTrade(page); await ctx.close();
    const ok = old.posSize === 200 && warn === 'Kalan pozisyon $200; en fazla $200 çıkış girebilirsin.' && /Kalan Pozisyon ?\$700/.test(prev) && t.isOpen && t.posSize === 700 && t.partialExits.length === 3 && !errors.length;
    return { ok, got: `eski: posSize=${old.posSize}; uyarı="${warn}"; düzelt sonrası önhesap="${prev}" → posSize=${t.posSize}${errs(errors)}` };
  } },
  { id: 'K8-yeni-akis', name: 'Yeni kodda: 3 kademe → 2 kısmi → 3. kademe → kısmi; kalan her adımda posSize ile aynı ve originalPosSize = Σçıkış + açık', fn: async (b) => {
    const { ctx, page, errors } = await openNew(b, baseTrade());
    await addPos(page, 110, 500); await addPos(page, 90, 500);
    await partial(page, 120, 400); await partial(page, 130, 600);
    await addPos(page, 100, 1000);
    const s = await summary(page);
    await partial(page, 105, 1500);
    const t = await getTrade(page); await ctx.close();
    const closed = t.partialExits.reduce((a, p) => a + p.size, 0);
    const ok = /Kalan Poz: \$2,000/.test(s) && t.isOpen && t.posSize === 500 && t.originalPosSize === closed + t.posSize && !errors.length;
    return { ok, got: `özet="${s}" → posSize=${t.posSize} orig=${t.originalPosSize} Σçıkış=${closed}${errs(errors)}` };
  } },
  { id: 'K9-kapali-orta', name: 'TAM KAPAT ile kapanmış işlemde (kalan>0) işlemi kapatmayan bir çıkış geri alınamaz; veri değişmez', fn: async (b) => {
    const { ctx, page, errors, downloads } = await openNew(b, baseTrade());
    await partial(page, 110, 400);
    await page.evaluate(id => openCloseModal(id), ID); await setVal(page, 'cf-exit', 120); await page.click('#btn-confirm-close');
    const before = await getTrade(page);
    await page.evaluate(id => openPartialEditModal(id), ID);
    const disabled = await page.isDisabled('#partial-edit-modal .pe-undo[data-idx="0"]');
    await page.evaluate(id => undoPartialExit(id, 0), ID); await page.waitForTimeout(50);
    const after = await getTrade(page); await ctx.close();
    return { ok: disabled && JSON.stringify(before) === JSON.stringify(after) && downloads.length === 0 && !errors.length, got: `pasif=${disabled} değişmedi=${JSON.stringify(before) === JSON.stringify(after)}${errs(errors)}` };
  } },
];

(async () => {
  OLD = serve(checkoutRev(OLD_REV));
  NEW = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 800));
  try { await run(`Madde 1 — kısmi çıkış (test edilen: ${process.env.APP_DIR || ROOT}, eski veri: ${OLD_REV})`, cases); }
  finally { OLD.kill(); NEW.kill(); }
})();
