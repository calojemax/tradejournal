// Regresyon — acil düzeltme P&L vakaları (eski tests/hotfix/pnl.test.js: G-01, G-03, G-04, G-05 + R-1…R-11).
// Smoke'ta birebir olan vakalar oraya birleştirildi (eşleme: docs/raporlar/asama2-testler-dalga2.md):
//   G-01a → TR-076 · G-04a → TR-063 + TR-088 · G-05a → TR-037 · R-1 → TR-072 · R-7 → TR-051/052/055
//   R-8 → TR-015 · R-10 → TR-061/063
// Eski betikten farklar: fonksiyonlar window'dan çağrılmak yerine kart düğmeleriyle açılır; yerel ayar
// tr-TR olduğu için önizlemelerde binlik ayırıcı nokta ("$1.000"); Firebase taklidi yüklü ama oturum kapalı.
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, getTrades, expectToast, gotoTab, card, calcRows, fillTrade, clickSave } from '../helpers/app.mjs';

const ID = 1700000000000;
const SYM = 'TEST';
const SHORT = { direction: 'short', sl: 110, tp: 80 };
const CLOSED_LONG_105 = { isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: '2026-12-02' };

function baseTrade(over = {}) {
  return {
    id: ID, symbol: SYM, date: '2026-12-01', time: '', tradeNumber: null,
    direction: 'long', timeframe: '1H', market: 'Kripto', entry: 100, sl: 95, tp: 120,
    posSize: 1000, rr: '4.00', strategies: [], emotion: null, setupQuality: null,
    planFollowed: null, note: '', screenshot: null, isOpen: true, outcome: 'open',
    pnl: null, exitPrice: null, exitDate: null, mistakes: [], closeNote: null,
    review: null, closeScreenshot: null, createdAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

const TOL = 0.015;
const expectNear = (actual, expected, what) => {
  expect(typeof actual, `${what}: sayı`).toBe('number');
  expect(Math.abs(actual - expected), `${what}: ${actual} ≈ ${expected}`).toBeLessThanOrEqual(TOL);
};

const trade = async page => (await getTrades(page)).find(t => t.id === ID);
const btn = (page, label) => card(page, SYM).locator('button.btn-close-trade', { hasText: label });

async function openWith(page, over) {
  await openApp(page, { idb: [baseTrade(over)] });
  await gotoTab(page, 'Journal');
}

async function partial(page, price, size) {
  const n = ((await trade(page)).partialExits || []).length;
  await btn(page, 'KISMİ ÇIKIŞ').click();
  await page.fill('#pc-price', String(price));
  await page.fill('#pc-size', String(size));
  await page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' }).click();
  await expect.poll(async () => ((await trade(page)).partialExits || []).length).toBe(n + 1);
}

async function addPos(page, price, size) {
  const n = ((await trade(page)).entries || [{}]).length;
  await btn(page, 'KADEME').click();
  await page.fill('#ap-price', String(price));
  await page.fill('#ap-size', String(size));
  const preview = await calcRows(page, '#ap-calc');
  await page.locator('#add-position-modal button', { hasText: 'KADEME EKLE' }).click();
  await expect.poll(async () => ((await trade(page)).entries || []).length).toBe(n + 1);
  return preview;
}

async function fullClose(page, price) {
  await btn(page, 'TAM KAPAT').click();
  await page.fill('#cf-exit', String(price));
  const rows = await calcRows(page, '#close-calc-box');
  await page.click('#btn-confirm-close');
  await expectToast(page, '✓ Pozisyon kapatıldı!');
  return rows;
}

async function editAndSave(page, beforeSave) {
  await card(page, SYM).locator('button.delete-btn', { hasText: '✏️' }).click();
  await expectToast(page, '✏️ Düzenleme modunda');
  if (beforeSave) await beforeSave();
  await clickSave(page);
  await expectToast(page, '✓ Güncellendi!');
}

/** + Ekle formundan doğrudan kapalı işlem; çıkış girildikten sonra istenirse yön değiştirilir. */
async function addClosedViaForm(page, { dir, entry, pos, exit, switchDirTo }) {
  await openApp(page);
  await fillTrade(page, { symbol: 'SOL', dir, entry, pos });
  await page.click('#status-closed');
  await page.fill('#f-exit', String(exit));
  if (switchDirTo) await page.click(switchDirTo === 'long' ? '#dir-long' : '#dir-short');
  const rows = await calcRows(page, '#entry-calc-box');
  await clickSave(page);
  await expectToast(page, '✓ Kaydedildi!');
  const t = (await getTrades(page)).find(x => x.symbol === 'SOL');
  return { t, rows };
}

test.describe('G-01 kısmi çıkıştan sonra tam kapatma', () => {
  test('G-01b long: kısmi 400@110 (+40) → tam kapat 120 (kalan 600: +120) → +160 WIN', async ({ page }) => {
    await openWith(page);
    await partial(page, 110, 400);
    await fullClose(page, 120);
    const t = await trade(page);
    expectNear(t.pnl, 160, 'pnl');
    expect(t).toMatchObject({ outcome: 'win', isOpen: false });
  });

  test('G-01c long: kısmi 500@120 (+100) → tam kapat 95 (kalan −25) → +75 WIN (düzeltme öncesi −25 LOSS)', async ({ page }) => {
    await openWith(page);
    await partial(page, 120, 500);
    const rows = await fullClose(page, 95);
    expect(rows['Sonuç'].text).toContain('WIN');
    const t = await trade(page);
    expectNear(t.pnl, 75, 'pnl');
    expect(t.outcome).toBe('win');
  });

  test('G-01d short: kısmi 500@105 (−25) → tam kapat 90 (kalan +50) → +25 WIN', async ({ page }) => {
    await openWith(page, SHORT);
    await partial(page, 105, 500);
    await fullClose(page, 90);
    const t = await trade(page);
    expectNear(t.pnl, 25, 'pnl');
    expect(t.outcome).toBe('win');
  });
});

test.describe('G-03 kısmi çıkış + kademe pozisyon toplamı', () => {
  test('G-03a long 1000@100; kısmi 500@110 → kademe +500@90 → poz 1000, ort. 95, önizleme $1.000', async ({ page }) => {
    await openWith(page);
    await partial(page, 110, 500);
    const preview = await addPos(page, 90, 500);
    expect(preview['Toplam Pozisyon'].text).toBe('$1.000');
    const t = await trade(page);
    expect(t.posSize).toBe(1000);
    expectNear(t.entry, 95, 'ort. giriş');
    await btn(page, 'KISMİ ÇIKIŞ').click();
    await expect(page.locator('#partial-close-summary')).toHaveText(/Kalan Poz:\s*\$1\.000/);
  });

  test('G-03b G-03a sonrası kısmi 500@100 → açık kalır (kalan 500); tam kapat 100 → ≈ +102.64 WIN', async ({ page }) => {
    await openWith(page);
    await partial(page, 110, 500);
    await addPos(page, 90, 500);
    await partial(page, 100, 500);
    const mid = await trade(page);
    expect(mid).toMatchObject({ isOpen: true, posSize: 500 });
    expectNear(mid.partialExits[1].pnl, 26.32, 'ikinci kısmi pnl');
    await fullClose(page, 100);
    const t = await trade(page);
    expectNear(t.pnl, 102.64, 'pnl');           // 50 + 26.32 + 26.32
    expect(t.outcome).toBe('win');
  });

  test('G-03c kademe önce: +1000@90 → kısmi 1000@105 → kademe 500@100 → poz 1500, ort. 96.6667 → kapat 110 → ≈ +312.16 WIN', async ({ page }) => {
    await openWith(page);
    await addPos(page, 90, 1000);
    await partial(page, 105, 1000);
    await addPos(page, 100, 500);
    const mid = await trade(page);
    expect(mid.posSize).toBe(1500);
    expectNear(mid.entry, 96.666667, 'ort. giriş');
    await fullClose(page, 110);
    const t = await trade(page);
    expectNear(t.pnl, 312.16, 'pnl');
    expect(t.outcome).toBe('win');
  });
});

test.describe('G-04 kısmi çıkışlı işlemi düzenleyip kaydetmek', () => {
  test('G-04b kısmi 500@110 → tam kapat 110 → düzenle → KAYDET → +100 WIN kalır', async ({ page }) => {
    await openWith(page);
    await partial(page, 110, 500);
    await fullClose(page, 110);
    await editAndSave(page);
    const t = await trade(page);
    expectNear(t.pnl, 100, 'pnl');
    expect(t.outcome).toBe('win');
  });

  test('G-04c short: kısmi 105/500 (−25) + 110/500 (−50) ile kapandı → düzenle → KAYDET → −75 LOSS', async ({ page }) => {
    await openWith(page, SHORT);
    await partial(page, 105, 500);
    await partial(page, 110, 500);
    expect((await trade(page)).isOpen).toBe(false);
    await editAndSave(page);
    const t = await trade(page);
    expectNear(t.pnl, -75, 'pnl');
    expect(t.outcome).toBe('loss');
    expect(t.partialExits).toHaveLength(2);
  });
});

test.describe('G-05 yön değişimi', () => {
  test('G-05b formda short 100/1000 kapalı çıkış 105 → LONG → KAYDET → +50 WIN', async ({ page }) => {
    const { t, rows } = await addClosedViaForm(page, { dir: 'short', entry: 100, pos: 1000, exit: 105, switchDirTo: 'long' });
    expect(rows['Sonuç'].text).toContain('WIN');
    expect(t).toMatchObject({ direction: 'long', outcome: 'win', pnl: 50 });
  });

  test('G-05c kapalı long (çıkış 105, +50) düzenle → SHORT → KAYDET → −50 LOSS', async ({ page }) => {
    await openWith(page, CLOSED_LONG_105);
    await editAndSave(page, () => page.click('#dir-short'));
    const t = await trade(page);
    expect(t.direction).toBe('short');
    expectNear(t.pnl, -50, 'pnl');
    expect(t.outcome).toBe('loss');
  });
});

test.describe('Regresyon: tam kapatma ve form', () => {
  test('R-2/TR-071 long zararlı kapat 97 → −30 LOSS (kayıt)', async ({ page }) => {
    await openWith(page);
    await fullClose(page, 97);
    const t = await trade(page);
    expectNear(t.pnl, -30, 'pnl');
    expect(t.outcome).toBe('loss');
  });

  test('R-3/TR-035 short kapat 95 → +50 WIN', async ({ page }) => {
    await openWith(page, SHORT);
    await fullClose(page, 95);
    const t = await trade(page);
    expectNear(t.pnl, 50, 'pnl');
    expect(t.outcome).toBe('win');
  });

  test('R-4/TR-035 short kapat 105 → −50 LOSS', async ({ page }) => {
    await openWith(page, SHORT);
    await fullClose(page, 105);
    const t = await trade(page);
    expectNear(t.pnl, -50, 'pnl');
    expect(t.outcome).toBe('loss');
  });

  test('R-5/TR-036 başabaş kapat 100 → 0 BE', async ({ page }) => {
    await openWith(page);
    await fullClose(page, 100);
    expect(await trade(page)).toMatchObject({ pnl: 0, outcome: 'be' });
  });

  test('R-6/TR-077 posSize null açık işlemi kapat 110 → 0 BE', async ({ page }) => {
    await openWith(page, { posSize: null });
    await fullClose(page, 110);
    expect(await trade(page)).toMatchObject({ pnl: 0, outcome: 'be' });
  });

  test('R-9/TR-036 formda short 100/1000 kapalı çıkış 100 → 0 BE', async ({ page }) => {
    const { t } = await addClosedViaForm(page, { dir: 'short', entry: 100, pos: 1000, exit: 100 });
    expect(t).toMatchObject({ pnl: 0, outcome: 'be' });
  });

  test('R-11/TR-087 kapalı basit işlemi (+50) düzenle → KAYDET → +50 WIN kalır', async ({ page }) => {
    await openWith(page, CLOSED_LONG_105);
    await editAndSave(page);
    const t = await trade(page);
    expectNear(t.pnl, 50, 'pnl');
    expect(t.outcome).toBe('win');
  });
});
