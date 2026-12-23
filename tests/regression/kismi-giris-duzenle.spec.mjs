// Kart 11 — A2-30 (CEO kararı): kısmi çıkışlı işlemin giriş fiyatı düzenleme formunda değiştirilip kaydedilince
// saklı partialExits[].pnl yeni girişle (kısmi çıkış formülü, src/lib/pnl.js partialExitPnl) yeniden hesaplanır;
// işlem kapalıysa toplam pnl/outcome da tutarlı güncellenir. Toast: "✓ Güncellendi! Kısmi çıkışların kâr/zararı
// yeniden hesaplandı". Giriş aynıysa hiçbir şey yeniden hesaplanmaz, mesaj yok. Kısmi çıkış yoksa davranış eskisi
// gibi. Yeni alan eklenmez. TEST-LISTESI TR-068 (a–h) ve TR-069.
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, getTrades, readIDB, expectToast, gotoTab, card, clickSave, passChecklist } from '../helpers/app.mjs';
import { partialExitPnl, recalcPartialExits, computeClosePnl, roundPnl } from '../../src/lib/pnl.js';
import { scanPnlRepairs } from '../../src/features/data/pnl-repair.js';

const MSG = '✓ Güncellendi! Kısmi çıkışların kâr/zararı yeniden hesaplandı';
const PLAIN = '✓ Güncellendi!';

function base(id, symbol, over = {}) {
  return {
    id, symbol, date: '2026-12-01', time: '', tradeNumber: null,
    direction: 'long', timeframe: 'H1', market: 'Kripto', entry: 100, sl: 95, tp: 120,
    posSize: 1000, rr: '4.00', strategies: [], emotion: null, setupQuality: null,
    planFollowed: null, note: '', screenshot: null, isOpen: false, outcome: 'win',
    pnl: 50, exitPrice: 105, exitDate: '2026-12-02', mistakes: [], closeNote: null,
    review: null, closeScreenshot: null, createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

// Kapalı long: kısmi 500@110 (+50), kalan 500 120'de kapandı (+100) → +150
const CL_LONG = base(1700000201000, 'KLONG', {
  originalPosSize: 1000, posSize: 500, exitPrice: 120, pnl: 150, outcome: 'win',
  partialExits: [{ price: 110, size: 500, date: '2026-12-01', pnl: 50, note: 'TP1' }],
});
// Kapalı short, kısmi çıkışlarla tamamen kapanmış (poz 0): 500@95 (+25), 500@90 (+50) → +75
const CL_SHORT = base(1700000202000, 'KSHORT', {
  direction: 'short', sl: 110, tp: 80, originalPosSize: 1000, posSize: 0, exitPrice: 90, pnl: 75, outcome: 'win',
  partialExits: [
    { price: 95, size: 500, date: '2026-12-01', pnl: 25, note: '' },
    { price: 90, size: 500, date: '2026-12-02', pnl: 50, note: 'TP2' },
  ],
});
// Açık long: kısmi 400@110 (+40), kalan 600
const OP_LONG = base(1700000203000, 'ALONG', {
  isOpen: true, outcome: 'open', pnl: 40, exitPrice: null, exitDate: null, posSize: 600, originalPosSize: 1000,
  partialExits: [{ price: 110, size: 400, date: '2026-12-01', pnl: 40, note: '' }],
});
// Açık short: kısmi 300@90 (+30), kalan 700
const OP_SHORT = base(1700000204000, 'ASHORT', {
  direction: 'short', sl: 110, tp: 80, isOpen: true, outcome: 'open', pnl: 30, exitPrice: null, exitDate: null,
  posSize: 700, originalPosSize: 1000,
  partialExits: [{ price: 90, size: 300, date: '2026-12-01', pnl: 30, note: '' }],
});
// Kısmi çıkışsız kapalı long: 100 → 105, poz 1000 → +50
const NO_PART = base(1700000205000, 'YALIN');

// Testin kendi (bağımsız) formülü: kısmi P&L = size · |price − entry| / entry, işareti yöne göre
const expPartial = (dir, entry, p) => {
  const diff = dir === 'long' ? p.price - entry : entry - p.price;
  return Math.round(p.size * Math.abs(p.price - entry) / entry * (diff >= 0 ? 1 : -1) * 100) / 100;
};

/** ✏️ → giriş alanı (verilirse) ve not değiştirilir → KAYDET (açık işlemde kontrol listesi). Toast döner. */
async function edit(page, t, { entry, note }) {
  await gotoTab(page, 'Journal');
  await card(page, t.symbol).locator('button.delete-btn', { hasText: '✏️' }).click();
  await expectToast(page, '✏️ Düzenleme modunda');
  if (entry != null) await page.fill('#f-entry', String(entry));
  if (note != null) await page.fill('#f-note', note);
  await clickSave(page);
  if (t.isOpen) await passChecklist(page);
}
const find = async (page, id) => (await getTrades(page)).find(x => x.id === id);

/** a ile b yalnızca izin verilen alanlarda farklı; anahtar kümesi aynı (yeni alan yok). */
function expectOnlyChanged(before, after, allowed) {
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
  for (const k of Object.keys(before)) if (!allowed.includes(k)) expect(after[k], k).toEqual(before[k]);
}
function expectPartialsOnlyPnl(before, after, wantPnls) {
  expect(after).toHaveLength(before.length);
  before.forEach((p, i) => {
    expect(Object.keys(after[i])).toEqual(Object.keys(p));          // anahtarlar ve sırası aynı
    expect({ ...after[i], pnl: p.pnl }).toEqual(p);                 // pnl dışında her şey aynı
    expect(after[i].pnl, `partialExits[${i}].pnl`).toBe(wantPnls[i]);
  });
}
// Formun kendisinin her düzenlemede yeniden yazdığı alanlar (giriş değişince rr de değişir)
const EDITED = ['entry', 'rr', 'note', 'partialExits', 'pnl', 'outcome'];

test.describe('TR-068 giriş fiyatı değişince kısmi çıkış P&L\'i yeniden hesaplanır (A2-30)', () => {
  test('TR-068a kapalı long: kısmi ve toplam P&L yeni girişle; mesaj görünür', async ({ page }) => {
    await openApp(page, { idb: [CL_LONG] });
    await edit(page, CL_LONG, { entry: 105 });
    await expectToast(page, MSG);
    const t = await find(page, CL_LONG.id);
    const p0 = expPartial('long', 105, CL_LONG.partialExits[0]);       // 500·5/105 = 23.81
    expect(p0).toBe(23.81);
    expectPartialsOnlyPnl(CL_LONG.partialExits, t.partialExits, [p0]);
    const total = Math.round((p0 + 500 * 15 / 105) * 100) / 100;       // + kalan 500·15/105 = 71.43 → 95.24
    expect(t).toMatchObject({ entry: 105, pnl: total, outcome: 'win', isOpen: false, posSize: 500, exitPrice: 120 });
    expectOnlyChanged(CL_LONG, t, EDITED);
    expect((await readIDB(page)).find(x => x.id === CL_LONG.id)).toEqual(t);   // kalıcı
    // Kart ve detay yeni değerleri gösterir
    await expect(card(page, 'KLONG')).toContainText('Realize: +$23.81');
  });

  test('TR-068b kapalı short, kısmi çıkışlarla tamamen kapanmış: işaret döner, sonuç LOSS', async ({ page }) => {
    await openApp(page, { idb: [CL_SHORT] });
    await edit(page, CL_SHORT, { entry: 92 });
    await expectToast(page, MSG);
    const t = await find(page, CL_SHORT.id);
    const want = CL_SHORT.partialExits.map(p => expPartial('short', 92, p));    // −16.30, +10.87
    expect(want).toEqual([-16.3, 10.87]);
    expectPartialsOnlyPnl(CL_SHORT.partialExits, t.partialExits, want);
    // posSize 0 → null: formun bugünkü davranışı (parseFloat(...) || null; TR-088 ile aynı), A2-30'la ilgisiz
    expect(t).toMatchObject({ entry: 92, pnl: -5.43, outcome: 'loss', isOpen: false, posSize: null });
    expectOnlyChanged(CL_SHORT, t, [...EDITED, 'posSize']);
  });

  test('TR-068c açık long: kısmi P&L yeni girişle; işlem açık kalır; mesaj görünür', async ({ page }) => {
    await openApp(page, { idb: [OP_LONG] });
    await edit(page, OP_LONG, { entry: 102 });
    await expectToast(page, MSG);
    const t = await find(page, OP_LONG.id);
    expectPartialsOnlyPnl(OP_LONG.partialExits, t.partialExits, [31.37]);      // 400·8/102
    expect(t).toMatchObject({ entry: 102, isOpen: true, outcome: 'open', posSize: 600, originalPosSize: 1000 });
  });

  test('TR-068d açık short: kısmi P&L yeni girişle', async ({ page }) => {
    await openApp(page, { idb: [OP_SHORT] });
    await edit(page, OP_SHORT, { entry: 95 });
    await expectToast(page, MSG);
    const t = await find(page, OP_SHORT.id);
    expectPartialsOnlyPnl(OP_SHORT.partialExits, t.partialExits, [15.79]);     // 300·5/95
    expect(t).toMatchObject({ entry: 95, isOpen: true, posSize: 700 });
  });

  test('TR-068e kapalı, giriş değişmedi: hiçbir şey yeniden hesaplanmaz, mesaj yok', async ({ page }) => {
    await openApp(page, { idb: [CL_LONG] });
    await edit(page, CL_LONG, { note: 'yalnızca not' });
    await expectToast(page, PLAIN);
    const t = await find(page, CL_LONG.id);
    expect(t.partialExits).toEqual(CL_LONG.partialExits);
    expect(t).toMatchObject({ entry: 100, pnl: 150, outcome: 'win' });
    expectOnlyChanged(CL_LONG, t, ['note']);
  });

  test('TR-068f açık, giriş değişmedi (aynı değer yeniden yazıldı): kısmi P&L aynı, mesaj yok', async ({ page }) => {
    // Saklı kısmi pnl formülle uyuşmasa bile (ör. eski sürümde girilmiş) giriş aynıysa dokunulmaz
    const odd = { ...OP_LONG, partialExits: [{ ...OP_LONG.partialExits[0], pnl: 39.99 }] };
    await openApp(page, { idb: [odd] });
    await edit(page, odd, { entry: '100.0', note: 'aynı giriş' });
    await expectToast(page, PLAIN);
    expect((await find(page, odd.id)).partialExits).toEqual(odd.partialExits);
  });

  test('TR-068g kısmi çıkış yok: davranış eskisi gibi (formun P&L\'i), mesaj yok, alan eklenmez', async ({ page }) => {
    await openApp(page, { idb: [NO_PART] });
    await edit(page, NO_PART, { entry: 104 });
    await expectToast(page, PLAIN);
    const t = await find(page, NO_PART.id);
    expect(t).toMatchObject({ entry: 104, pnl: roundPnl(1000 * 1 / 104), outcome: 'win' });
    expect('partialExits' in t).toBe(false);
    expectOnlyChanged(NO_PART, t, EDITED);
  });

  test('TR-068h saf fonksiyonlar: partialExitPnl eski satırla aynı; recalcPartialExits girdiyi değiştirmez', () => {
    const old = (dir, entry, price, size) => {   // positions.js'teki eski satırların kopyası
      const priceDiff = dir === 'long' ? price - entry : entry - price;
      return size * Math.abs(price - entry) / entry * (priceDiff >= 0 ? 1 : -1);
    };
    let n = 0;
    for (const dir of ['long', 'short']) for (const entry of [0.5123, 1, 95, 100, 1950.5]) {
      for (const price of [0.4, 0.5123, 1, 90, 100, 110, 2000]) for (const size of [0, 1, 250, 1000.5]) {
        expect(partialExitPnl({ direction: dir, entry, price, size })).toBe(old(dir, entry, price, size)); n++;
      }
    }
    expect(n).toBe(280);
    const src = [{ price: 110, size: 500, date: 'd', pnl: 50, note: 'x' }, { price: 'bozuk', size: 1, pnl: 7 }];
    const copy = JSON.parse(JSON.stringify(src));
    const out = recalcPartialExits(src, { direction: 'long', entry: 105 });
    expect(src).toEqual(copy);
    expect(out[0]).not.toBe(src[0]);
    expect(out).toEqual([{ price: 110, size: 500, date: 'd', pnl: 23.81, note: 'x' }, { price: 'bozuk', size: 1, pnl: 7 }]);
    expect(recalcPartialExits(src, { direction: 'long', entry: 0 })).toEqual(copy);   // geçersiz giriş: değişmez
  });
});

test('TR-069 giriş düzenlenen kısmi çıkışlı kayıtlar P&L\'i yeniden hesapla aracında aday değil', async ({ page }) => {
  await openApp(page, { idb: [CL_LONG, CL_SHORT, OP_LONG] });
  await edit(page, CL_LONG, { entry: 105 });
  await expectToast(page, MSG);
  await edit(page, CL_SHORT, { entry: 92 });
  await expectToast(page, MSG);
  await edit(page, OP_LONG, { entry: 98 });
  await expectToast(page, MSG);
  const after = await getTrades(page);
  // saf tarama: düzeltilecek ya da elle kontrol edilecek kayıt yok; kapalıların pnl'i formülle aynı
  expect(scanPnlRepairs(after)).toEqual({ fixes: [], manual: [] });
  for (const t of after.filter(x => !x.isOpen)) {
    const c = computeClosePnl({ direction: t.direction, entry: t.entry, exitPrice: t.exitPrice, posSize: t.posSize, partialExits: t.partialExits });
    expect(t.pnl, t.symbol).toBe(roundPnl(c.usd));
    expect(t.outcome, t.symbol).toBe(c.outcome);
  }
  // araç arayüzü
  await page.click('#backup-btn');
  await page.click('#pnl-repair-btn');
  await expect(page.locator('#pnl-repair-modal')).toHaveClass(/open/);
  await expect(page.locator('#pnl-repair-empty')).toHaveText('Düzeltilecek kayıt bulunamadı');
  await expect(page.locator('#pnl-repair-list')).toHaveCount(0);
});
