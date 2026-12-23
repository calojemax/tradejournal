// TR-270…TR-280 (Kart 10 — A2-21): "P&L'i yeniden hesapla" aracı.
// Bağlam: docs/raporlar/acil-duzeltme-p0.md "Eski kayıtlar için öneri" — G-01, G-04, G-05 tam kurtarılabilir,
// G-03 otomatik kurtarılamaz (yalnızca listelenir). Araç onaysız hiçbir kaydı değiştirmez; onaylanırsa
// YALNIZCA pnl ve outcome yazılır (saveData → IndexedDB + bulut push).
// Ayrıca ortak saf formül (src/lib/pnl.js) eski recalcClose/recalcEntry satırlarının kopyasıyla karşılaştırılır:
// mevcut davranışın değişmediğini pnl.spec / ekleme-hesap / pozisyon testleri UI üzerinden, TR-278 de
// doğrudan formül düzeyinde kanıtlar.
import fs from 'node:fs';
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, getTrades, readIDB, pollIDB, expectToast, loadFixture } from '../helpers/app.mjs';
import { signInViaUi, openSyncMenu, dumpCloud, settleCloud, USER_A } from '../helpers/cloud.mjs';
import { computeClosePnl, roundPnl } from '../../src/lib/pnl.js';
import { scanPnlRepairs, applyPnlRepairs } from '../../src/features/data/pnl-repair.js';

function base(id, symbol, over = {}) {
  return {
    id, symbol, date: '2026-12-01', time: '', tradeNumber: null,
    direction: 'long', timeframe: '1H', market: 'Kripto', entry: 100, sl: 95, tp: 120,
    posSize: 1000, rr: '4.00', strategies: [], emotion: null, setupQuality: null,
    planFollowed: null, note: '', screenshot: null, isOpen: false, outcome: 'win',
    pnl: 50, exitPrice: 105, exitDate: '2026-12-02', mistakes: [], closeNote: null,
    review: null, closeScreenshot: null, createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

// ── Bozuk kayıtlar (eski hatalı kodun bıraktığı iz) ──
// G-01: kısmi 400@110 (+40), kalan 600 tam kapat 120 → eski kod yalnızca kalanı yazdı (+120); doğrusu +160
const G01 = base(1700000001000, 'G01A', {
  originalPosSize: 1000, posSize: 600, exitPrice: 120, pnl: 120, outcome: 'win',
  partialExits: [{ price: 110, size: 400, date: '2026-12-01', pnl: 40, note: '' }],
});
// G-01 işaret değişen: kısmi 500@120 (+100), kalan 500 kapat 95 (−25) → eski −25 LOSS; doğrusu +75 WIN
const G01B = base(1700000002000, 'G01B', {
  originalPosSize: 1000, posSize: 500, exitPrice: 95, pnl: -25, outcome: 'loss',
  partialExits: [{ price: 120, size: 500, date: '2026-12-01', pnl: 100, note: '' }],
});
// G-04: kısmi çıkışlarla tamamen kapanmış (poz 0), sonra düzenlenip kaydedilmiş → eski 0 BE; doğrusu +150 WIN
const G04 = base(1700000003000, 'G04', {
  originalPosSize: 1000, posSize: 0, exitPrice: 120, pnl: 0, outcome: 'be',
  partialExits: [
    { price: 110, size: 500, date: '2026-12-01', pnl: 50, note: '' },
    { price: 120, size: 500, date: '2026-12-02', pnl: 100, note: '' },
  ],
});
// G-05: short 100 → 105, poz 1000; çıkış girildikten sonra long'dan short'a geçilmiş → eski +50 WIN; doğrusu −50 LOSS
const G05 = base(1700000004000, 'G05', { direction: 'short', sl: 110, tp: 80, pnl: 50, outcome: 'win' });
// G-03: kısmi çıkıştan (12-02) sonra kademe (12-03) — giriş/poz güvenilmez; P&L da formülle uyuşmuyor ama
// otomatik düzeltilmez, yalnızca listelenir
const G03 = base(1700000005000, 'G03', {
  entry: 95, posSize: 1500, originalPosSize: 2000, exitPrice: 110, pnl: 999, outcome: 'win',
  entries: [{ price: 100, size: 1000, date: '2026-12-01' }, { price: 90, size: 1000, date: '2026-12-03' }],
  partialExits: [{ price: 110, size: 500, date: '2026-12-02', pnl: 50, note: '' }],
});

// ── Doğru kayıtlar (listelenmemeli: yanlış pozitif yok) ──
const OK = [
  base(1700000101000, 'OKLONG'),                                                        // +50 WIN
  base(1700000102000, 'OKSHORT', { direction: 'short', posSize: 400, pnl: -20, outcome: 'loss' }),
  base(1700000103000, 'OKBE', { entry: 1, exitPrice: 1, posSize: 500, pnl: 0, outcome: 'be' }),
  base(1700000104000, 'OKG01', {                                                         // düzeltme sonrası kapanmış: +160
    originalPosSize: 1000, posSize: 600, exitPrice: 120, pnl: 160, outcome: 'win',
    partialExits: [{ price: 110, size: 400, date: '2026-12-01', pnl: 40, note: '' }],
  }),
  base(1700000105000, 'OKPART', {                                                        // kısmi çıkışlarla tam kapanış
    originalPosSize: 1000, posSize: 0, exitPrice: 120, pnl: 150, outcome: 'win',
    partialExits: [
      { price: 110, size: 500, date: '2026-12-01', pnl: 50, note: '' },
      { price: 120, size: 500, date: '2026-12-02', pnl: 100, note: '' },
    ],
  }),
  base(1700000106000, 'OKOPEN', {                                                        // açık, kısmi çıkışlı
    isOpen: true, outcome: 'open', pnl: 40, exitPrice: null, exitDate: null, posSize: 600, originalPosSize: 1000,
    partialExits: [{ price: 110, size: 400, date: '2026-12-01', pnl: 40, note: '' }],
  }),
  base(1700000107000, 'OKKADEME', {                                                      // kademe kısmi çıkıştan ÖNCE
    isOpen: true, outcome: 'open', pnl: 25.64, exitPrice: null, exitDate: null, entry: 1950, posSize: 1500,
    entries: [{ price: 2000, size: 1000, date: '2026-12-01' }, { price: 1900, size: 1000, date: '2026-12-01' }],
    partialExits: [{ price: 2050, size: 500, date: '2026-12-02', pnl: 25.64, note: '' }],
  }),
  // Formülle aynı işaretli ama farklı büyüklükte P&L (ör. eski sürümde elle girilmiş): bilinen hata izi değil → listelenmez
  base(1700000108000, 'MANUEL', { pnl: 47.5, outcome: 'win' }),
  // Kayıtta yön değişmiş ama P&L 0/BE (poz boşken kaydedilmiş): G-05 izi değil → listelenmez
  base(1700000109000, 'BOSPOZ', { posSize: null, pnl: 0, outcome: 'be' }),
  ...loadFixture('f2-legacy.json'),
];

const BROKEN = [G01, G01B, G04, G05];
const ALL = [...BROKEN, G03, ...OK];
const EXPECTED = {
  [G01.id]: { pnl: 160, outcome: 'win', kind: 'G-01', preview: ['Kayıtlı: +$120.00 WIN', 'Doğru: +$160.00 WIN'] },
  [G01B.id]: { pnl: 75, outcome: 'win', kind: 'G-01', preview: ['Kayıtlı: −$25.00 LOSS', 'Doğru: +$75.00 WIN'] },
  [G04.id]: { pnl: 150, outcome: 'win', kind: 'G-04', preview: ['Kayıtlı: +$0.00 BE', 'Doğru: +$150.00 WIN'] },
  [G05.id]: { pnl: -50, outcome: 'loss', kind: 'G-05', preview: ['Kayıtlı: +$50.00 WIN', 'Doğru: −$50.00 LOSS'] },
};

const byId = (arr, id) => arr.find(t => String(t.id) === String(id));

async function openTool(page) {
  // Girişsiz kullanıcı: ⇅ YEDEK aynı #sync-menu'yü açar (TR-157)
  await page.click('#backup-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
  await page.click('#pnl-repair-btn');
  await expect(page.locator('#pnl-repair-modal')).toHaveClass(/open/);
  await expect(page.locator('#sync-menu')).toBeHidden();
}

/** a ile b yalnızca izin verilen alanlarda farklı mı (başka alan eklenmemiş/silinmemiş). */
function expectOnlyChanged(before, after, allowed) {
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  for (const k of Object.keys(before)) {
    if (allowed.includes(k)) continue;
    expect(after[k], `${before.symbol}.${k} değişmemeli`).toEqual(before[k]);
  }
}

test('TR-270 önizleme: her hata tipi doğru "kayıtlı → doğru" değeriyle listelenir; doğru kayıtlar listelenmez; G-03 ayrı', async ({ page }) => {
  await openApp(page, { idb: ALL });
  await openTool(page);
  const rows = page.locator('#pnl-repair-list .pnl-repair-row');
  await expect(rows).toHaveCount(BROKEN.length);
  const ids = await rows.evaluateAll(els => els.map(e => e.dataset.id));
  expect(ids.sort()).toEqual(BROKEN.map(t => String(t.id)).sort());
  for (const [id, exp] of Object.entries(EXPECTED)) {
    const row = page.locator(`#pnl-repair-list .pnl-repair-row[data-id="${id}"]`);
    await expect(row).toContainText(exp.kind);
    await expect(row.locator('.pnl-repair-before')).toHaveText(exp.preview[0]);
    await expect(row.locator('.pnl-repair-after')).toHaveText(exp.preview[1]);
    await expect(row.locator('input.pnl-repair-check')).toBeChecked();
  }
  // G-03 yalnızca "Elle kontrol edin" listesinde; seçim kutusu yok
  const manual = page.locator('#pnl-repair-manual .pnl-repair-manual-row');
  await expect(manual).toHaveCount(1);
  await expect(manual).toHaveAttribute('data-id', String(G03.id));
  await expect(manual).toContainText('G-03');
  await expect(manual).toContainText('elle kontrol edin');
  await expect(manual.locator('input')).toHaveCount(0);
  await expect(page.locator('#pnl-repair-modal')).toContainText('Elle kontrol edin');
  await expect(page.locator('#pnl-repair-empty')).toHaveCount(0);
});

test('TR-271 tümünü düzelt: yalnızca bozuk kayıtların pnl/outcome alanı değişir; diğer her şey bayt bayt aynı', async ({ page }) => {
  await openApp(page, { idb: ALL });
  await openTool(page);
  await page.click('#pnl-repair-apply-all');
  await expectToast(page, `✓ ${BROKEN.length} kayıt düzeltildi`);
  await expect(page.locator('#pnl-repair-modal')).not.toHaveClass(/open/);
  const idb = await pollIDB(page, d => d && byId(d, G01.id).pnl === 160, 'IndexedDB düzeltilmiş');
  for (const src of ALL) {
    const after = byId(idb, src.id);
    const exp = EXPECTED[src.id];
    if (exp) {
      expectOnlyChanged(src, after, ['pnl', 'outcome']);
      expect(after.pnl).toBe(exp.pnl);
      expect(after.outcome).toBe(exp.outcome);
    } else {
      expect(after, `${src.symbol} değişmemeli`).toEqual(src); // G-03 ve doğru kayıtlar
    }
  }
  // Bellek görünümü de aynı ve istatistikler yenilendi
  expect(byId(await getTrades(page), G05.id)).toMatchObject({ pnl: -50, outcome: 'loss' });
  // İkinci tarama: düzeltilecek kayıt kalmadı; G-03 hâlâ listede
  await openTool(page);
  await expect(page.locator('#pnl-repair-empty')).toHaveText('Düzeltilecek kayıt bulunamadı');
  await expect(page.locator('#pnl-repair-manual .pnl-repair-manual-row')).toHaveCount(1);
});

test('TR-272 tek tek onay: yalnızca seçilen kayıt düzelir', async ({ page }) => {
  await openApp(page, { idb: ALL });
  await openTool(page);
  for (const t of BROKEN) if (t !== G04) await page.locator(`.pnl-repair-check[data-id="${t.id}"]`).uncheck();
  await page.click('#pnl-repair-apply-selected');
  await expectToast(page, '✓ 1 kayıt düzeltildi');
  const idb = await pollIDB(page, d => d && byId(d, G04.id).pnl === 150, 'IndexedDB G-04 düzeltilmiş');
  expectOnlyChanged(G04, byId(idb, G04.id), ['pnl', 'outcome']);
  expect(byId(idb, G04.id).outcome).toBe('win');
  for (const t of ALL) if (t !== G04) expect(byId(idb, t.id)).toEqual(t);
  // Hiçbiri seçili değilse hiçbir şey yazılmaz
  await openTool(page);
  for (const t of [G01, G01B, G05]) await page.locator(`.pnl-repair-check[data-id="${t.id}"]`).uncheck();
  await page.click('#pnl-repair-apply-selected');
  await expectToast(page, '⚠️ Düzeltilecek kayıt seçin');
  expect(byId(await getTrades(page), G01.id)).toEqual(G01);
});

test('TR-273 iptal / arka plan: hiçbir kayıt değişmez, kaydetme yapılmaz', async ({ page }) => {
  await openApp(page, { idb: ALL });
  const before = await readIDB(page);
  await openTool(page);
  await page.click('#pnl-repair-cancel');
  await expect(page.locator('#pnl-repair-modal')).not.toHaveClass(/open/);
  await openTool(page);
  await page.locator('#pnl-repair-modal').click({ position: { x: 5, y: 5 } }); // arka plan
  await expect(page.locator('#pnl-repair-modal')).not.toHaveClass(/open/);
  await page.waitForTimeout(300);
  expect(await getTrades(page)).toEqual(ALL);
  expect(await readIDB(page)).toEqual(before);
  expect(before).toEqual(ALL);
});

test('TR-274 aday yoksa "Düzeltilecek kayıt bulunamadı"; düzeltme düğmesi yok', async ({ page }) => {
  await openApp(page, { idb: [...OK, ...loadFixture('f1-basic.json')] });
  await openTool(page);
  await expect(page.locator('#pnl-repair-empty')).toHaveText('Düzeltilecek kayıt bulunamadı');
  await expect(page.locator('#pnl-repair-list')).toHaveCount(0);
  await expect(page.locator('#pnl-repair-manual')).toHaveCount(0);
  await expect(page.locator('#pnl-repair-apply-all')).toHaveCount(0);
  await expect(page.locator('#pnl-repair-cancel')).toHaveText('KAPAT');
  await page.click('#pnl-repair-cancel');
  await expect(page.locator('#pnl-repair-modal')).not.toHaveClass(/open/);
});

test('TR-275 yalnızca G-03 adayı varsa: düzeltilecek kayıt yok, G-03 elle kontrol listesinde, değişmez', async ({ page }) => {
  await openApp(page, { idb: [G03, OK[0]] });
  await openTool(page);
  await expect(page.locator('#pnl-repair-empty')).toHaveText('Düzeltilecek kayıt bulunamadı');
  await expect(page.locator('#pnl-repair-manual .pnl-repair-manual-row')).toHaveCount(1);
  await page.click('#pnl-repair-cancel');
  expect(await getTrades(page)).toEqual([G03, OK[0]]);
});

test('TR-276 düzeltme normal senkron yoluyla buluta gider (taklit bulut; yalnızca pnl/outcome farklı)', async ({ page }) => {
  await openApp(page, { idb: [G01, OK[0]] });
  await signInViaUi(page);
  const cloudBefore = JSON.parse((await dumpCloud(page, USER_A.uid))[String(G01.id)].data);
  expect(cloudBefore.pnl).toBe(120);
  await openSyncMenu(page);
  await page.click('#pnl-repair-btn');
  await page.click('#pnl-repair-apply-all');
  await expectToast(page, '✓ 1 kayıt düzeltildi');
  await expect.poll(async () => JSON.parse((await dumpCloud(page, USER_A.uid))[String(G01.id)].data).pnl).toBe(160);
  await settleCloud(page);
  const cloudAfter = JSON.parse((await dumpCloud(page, USER_A.uid))[String(G01.id)].data);
  expectOnlyChanged(cloudBefore, cloudAfter, ['pnl', 'outcome', '_u']);
  expect(cloudAfter.outcome).toBe('win');
  const okDoc = JSON.parse((await dumpCloud(page, USER_A.uid))[String(OK[0].id)].data);
  expect(okDoc.pnl).toBe(50);
});

test('TR-279 "Önce yedek indir" varsayılan işaretli: uygulamadan önce yedek iner, yedekte ESKİ değerler; sonra kayıtlar güncellenir', async ({ page }) => {
  await openApp(page, { idb: ALL });
  await openTool(page);
  await expect(page.locator('#pnl-repair-backup')).toBeChecked();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#pnl-repair-apply-all')]);
  expect(dl.suggestedFilename()).toMatch(/^tradelog-yedek-\d{4}-\d{2}-\d{2}\.json$/);
  const backup = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  expect(backup).toEqual(ALL); // düzeltmeden önceki hal, eksiksiz
  expect(byId(backup, G01.id)).toMatchObject({ pnl: 120, outcome: 'win' });
  expect(byId(backup, G05.id)).toMatchObject({ pnl: 50, outcome: 'win' });
  await expectToast(page, `✓ ${BROKEN.length} kayıt düzeltildi`);
  const idb = await pollIDB(page, d => d && byId(d, G01.id).pnl === 160, 'IndexedDB düzeltilmiş');
  expect(byId(idb, G05.id)).toMatchObject({ pnl: -50, outcome: 'loss' });
});

test('TR-280 "Önce yedek indir" kaldırılınca yedek inmez; düzeltme yine yapılır', async ({ page }) => {
  await openApp(page, { idb: ALL });
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await openTool(page);
  await page.locator('#pnl-repair-backup').uncheck();
  await page.click('#pnl-repair-apply-all');
  await expectToast(page, `✓ ${BROKEN.length} kayıt düzeltildi`);
  await pollIDB(page, d => d && byId(d, G01.id).pnl === 160, 'IndexedDB düzeltilmiş');
  await page.waitForTimeout(500);
  expect(downloads).toHaveLength(0);
});

test('TR-280b iptal edilince yedek de inmez', async ({ page }) => {
  await openApp(page, { idb: ALL });
  const downloads = [];
  page.on('download', d => downloads.push(d));
  await openTool(page);
  await page.click('#pnl-repair-cancel');
  await page.waitForTimeout(300);
  expect(downloads).toHaveLength(0);
  expect(await getTrades(page)).toEqual(ALL);
});

// ── Saf fonksiyonlar (tarayıcısız) ──
test('TR-277 scanPnlRepairs/applyPnlRepairs saf: tarama hiçbir şeyi değiştirmez; uygulama yalnızca onaylananı ve yalnızca pnl/outcome', () => {
  const data = structuredClone(ALL);
  const { fixes, manual } = scanPnlRepairs(data);
  expect(data).toEqual(ALL);
  expect(fixes.map(f => [f.id, f.kind, f.after.pnl, f.after.outcome]).sort()).toEqual(
    BROKEN.map(t => [t.id, EXPECTED[t.id].kind, EXPECTED[t.id].pnl, EXPECTED[t.id].outcome]).sort());
  expect(manual.map(m => m.id)).toEqual([G03.id]);
  expect(applyPnlRepairs(data, [])).toEqual([]);
  expect(data).toEqual(ALL);
  expect(applyPnlRepairs(data, [String(G05.id), G03.id, OK[0].id]).map(f => f.id)).toEqual([G05.id]);
  expectOnlyChanged(G05, byId(data, G05.id), ['pnl', 'outcome']);
  for (const t of ALL) if (t !== G05) expect(byId(data, t.id)).toEqual(t);
  // İdempotent: düzeltilmiş kayıt yeniden aday olmaz
  expect(scanPnlRepairs(data).fixes.map(f => f.id)).not.toContain(G05.id);
});

test('TR-278 ortak formül eski recalcClose/recalcEntry satırlarıyla birebir aynı (ızgara)', () => {
  // Kart 10 öncesi close.js recalcClose ve entry-form.js recalcEntry gövdelerinin kopyası
  const oldClose = (t, exitPrice) => {
    const priceDiff = t.direction === 'long' ? exitPrice - t.entry : t.entry - exitPrice;
    const remUsd = t.posSize ? t.posSize * Math.abs(exitPrice - t.entry) / t.entry * (priceDiff >= 0 ? 1 : -1) : 0;
    const partials = t.partialExits || [];
    const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);
    const usd = remUsd + realized;
    const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;
    let outcome = 'be';
    if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';
    return { usd, remUsd, realized, isProfit, outcome, priceDiff };
  };
  const oldEntry = (dir, entry, exit, pos, partials) => {
    const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);
    const priceDiff = dir === 'long' ? exit - entry : entry - exit;
    const usd = (pos ? pos * Math.abs(exit - entry) / entry * (priceDiff >= 0 ? 1 : -1) : 0) + realized;
    const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;
    let outcome = 'be';
    if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';
    return { usd, isProfit, outcome };
  };
  let n = 0;
  const diffs = [];
  for (const direction of ['long', 'short']) for (const entry of [1, 1.07, 100, 36000]) {
    for (const k of [0.5, 0.95, 0.99999, 1, 1.00001, 1.05, 2]) for (const posSize of [0, null, NaN, 0.5, 600, 1000]) {
      for (const partialExits of [undefined, [], [{ pnl: 40 }], [{ pnl: -25.5 }, { pnl: 100 }], [{ pnl: null }], [{ pnl: 0.004 }], [{ pnl: 0.01 }], [{ pnl: -0.01 }]]) {
        const exitPrice = entry * k;
        const t = { direction, entry, posSize, partialExits };
        const o = oldClose(t, exitPrice);
        const c = computeClosePnl({ direction, entry, exitPrice, posSize, partialExits });
        for (const key of ['usd', 'remUsd', 'realized', 'isProfit', 'outcome', 'priceDiff']) if (!Object.is(c[key], o[key])) diffs.push(['close', key, t, exitPrice]);
        const e = oldEntry(direction, entry, exitPrice, posSize, partialExits || []);
        const c2 = computeClosePnl({ direction, entry, exitPrice, posSize, partialExits: partialExits || [] });
        for (const key of ['usd', 'isProfit', 'outcome']) if (!Object.is(c2[key], e[key])) diffs.push(['entry', key, t, exitPrice]);
        if (!Object.is(roundPnl(c.usd), parseFloat(o.usd.toFixed(2)))) diffs.push(['round', t, exitPrice]);
        n++;
      }
    }
  }
  expect(n).toBeGreaterThan(1000);
  expect(diffs).toEqual([]);
});
