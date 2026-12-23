// P0 duman — 2.2 İşlem ekleme, 2.3 Kâr/zarar ve R:R hesapları
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, readIDB, pollIDB, getTrades, expectToast, answerDialogs, gotoTab,
  fillTrade, clickSave, passChecklist, card, calcRows,
} from '../helpers/app.mjs';

test.describe('2.2 İşlem ekleme', () => {
  test('TR-010 sembol boşken kayıt', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { entry: 100 });
    await clickSave(page);
    await expectToast(page, '⚠️ Sembol girin!');
    await expect(page.locator('#checklist-modal')).not.toHaveClass(/open/);
    expect(await getTrades(page)).toHaveLength(0);
  });

  test('TR-011 açık işlem (kontrol listesi ile)', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
    await clickSave(page);
    await passChecklist(page);
    await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
    const db = await pollIDB(page, d => d && d.length === 1, 'IndexedDB 1 kayıt');
    expect(db[0]).toMatchObject({ symbol: 'BTC', isOpen: true, outcome: 'open', pnl: null, rr: '2.00', direction: 'long', entry: 100, sl: 95, tp: 110, posSize: 1000 });
    expect(typeof db[0].id).toBe('number');
    await gotoTab(page, 'Journal');
    const c = card(page, 'BTC');
    await expect(c).toHaveClass(/open/);
    await expect(c.locator('.card-pnl')).toHaveText('AÇIK');
  });

  test('TR-012 kontrol listesi eksik onayla devam', async ({ page }) => {
    await openApp(page);
    const dialogs = answerDialogs(page, ['dismiss', 'accept']);
    await fillTrade(page, { symbol: 'ETH', entry: 100 });
    await clickSave(page);
    await passChecklist(page, ['plan']);           // 1 madde → confirm → İptal
    await expect.poll(() => dialogs.length).toBe(1);
    expect(dialogs[0].message).toContain('Tüm kontroller işaretlenmedi');
    await expect(page.locator('#checklist-modal')).toHaveClass(/open/);
    expect(await getTrades(page)).toHaveLength(0);
    await page.click('#checklist-confirm-btn');    // confirm → Tamam
    await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
    await expect(page.locator('#checklist-modal')).not.toHaveClass(/open/);
    expect(await getTrades(page)).toHaveLength(1);
  });

  test('TR-015 doğrudan kapalı işlem', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: 'SOL', entry: 100, pos: 1000 });
    await page.click('#status-closed');
    await expect(page.locator('#exit-fields')).toBeVisible();
    await expect(page.locator('#close-review-inline')).toBeVisible();
    await expect(page.locator('#f-exit-date')).toHaveValue(TODAY);
    await page.fill('#f-exit', '105');
    await clickSave(page);
    await expect(page.locator('#checklist-modal')).not.toHaveClass(/open/);
    await expectToast(page, '✓ Kaydedildi!');
    const db = await pollIDB(page, d => d && d.length === 1);
    expect(db[0]).toMatchObject({ symbol: 'SOL', isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: TODAY });
  });

  test('TR-016 kapalı işlem, çıkış fiyatı yok', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: 'SOL', entry: 100, pos: 1000 });
    await page.click('#status-closed');
    await clickSave(page);
    await expectToast(page, '⚠️ Çıkış fiyatı girin!');
    expect(await getTrades(page)).toHaveLength(0);
    expect(await readIDB(page)).toBeNull();
  });
});

test.describe('2.3 Kâr/zarar ve R:R', () => {
  test('TR-030 canlı hesap kutusu (long)', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { entry: 100, sl: 95, tp: 110, pos: 1000 });
    const rows = await calcRows(page, '#calc-box');
    expect(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.text]))).toEqual({
      'SL Uzaklığı': '%5.00',
      'Risk ($)': '-$50.00',
      'TP Uzaklığı': '%10.00',
      'Hedef Kâr ($)': '+$100.00',
      'R:R Oranı': '1 : 2.00',
    });
    expect(rows['R:R Oranı'].cls).toContain('pos');
  });

  test('TR-034 kapalı formda long kârı', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { entry: 100, pos: 1000 });
    await page.click('#status-closed');
    await page.fill('#f-exit', '105');
    const rows = await calcRows(page, '#entry-calc-box');
    expect(rows['Fiyat Hareketi'].text).toBe('+5.00%');
    expect(rows['Sonuç'].text).toBe('✓ WIN');
    expect(rows['P&L (Long · spot)'].text).toBe('+$50.00');
  });

  test('TR-035 short kâr ve zarar', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { entry: 100, pos: 1000, dir: 'short' });
    await page.click('#status-closed');
    await page.fill('#f-exit', '105');
    let rows = await calcRows(page, '#entry-calc-box');
    expect(rows['Sonuç'].text).toBe('✗ LOSS');
    // Not: TEST-LISTESI "−$50.00" yazıyor; kod negatif P&L'i "$-50.00" biçiminde basıyor. Taban sabitlendi.
    expect(rows['P&L (Short · spot)'].text).toBe('$-50.00');
    expect(rows['P&L (Short · spot)'].cls).toContain('neg');
    await page.fill('#f-exit', '95');
    rows = await calcRows(page, '#entry-calc-box');
    expect(rows['Sonuç'].text).toBe('✓ WIN');
    expect(rows['P&L (Short · spot)'].text).toBe('+$50.00');
  });

  test('TR-037 [G-05] çıkış girildikten sonra yön değişimi sonucu günceller', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: 'BTC', entry: 100, pos: 1000 });
    await page.click('#status-closed');
    await page.fill('#f-exit', '105');
    await page.click('#dir-short');
    // eski hotfix G-05a: canlı hesap kutusu da yön değişimini yansıtır
    expect((await calcRows(page, '#entry-calc-box'))['Sonuç'].text).toBe('✗ LOSS');
    await clickSave(page);
    await expectToast(page, '✓ Kaydedildi!');
    const t = (await getTrades(page))[0];
    expect({ direction: t.direction, outcome: t.outcome, pnl: t.pnl }).toEqual({ direction: 'short', outcome: 'loss', pnl: -50 });
  });
});
