// P0 duman — 2.10 Taslak, 2.11 Analiz, 2.12 Review
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, expectToast, gotoTab, fillTrade, lsGet, waitReady } from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');
const draft = async page => JSON.parse(await lsGet(page, 'tradelog_draft'));

test.describe('2.10 Taslak', () => {
  test('TR-120 yazınca taslak kaydedilir', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: { custom: 'ABC' }, entry: 100, note: 'taslak notu' });
    const d = await draft(page);
    expect(d).toMatchObject({ symbol: 'ABC', entry: '100', note: 'taslak notu', market: 'Kripto', dir: 'long', tradeStatus: 'open' });
  });

  test('TR-121 yenileyince taslak geri yüklenir', async ({ page }) => {
    await openApp(page);
    await fillTrade(page, { symbol: { custom: 'ABC' }, entry: 100, note: 'taslak notu' });
    await page.check('#strategy-checkboxes input[value="Breakout"]');
    await page.click('#dir-short');
    await page.selectOption('#f-quality', 'A');
    await page.click('#plan-yes');
    await page.click('#status-closed');
    await page.fill('#f-exit', '95');          // input olayı: yön/plan/kalite/durum bu anda taslağa girer (G-26)
    expect(await draft(page)).toMatchObject({ dir: 'short', tradeStatus: 'closed', plan: 'yes', setupQuality: 'A', strategies: ['Breakout'], exit: '95' });
    const exitDate = await page.inputValue('#f-exit-date');

    await page.reload();
    await waitReady(page);
    const banner = page.locator('#draft-banner');
    await expect(banner).toContainText('📝 Kaydedilmemiş taslak var');
    await banner.locator('button', { hasText: 'DEVAM ET' }).click();
    await expectToast(page, '✓ Taslak yüklendi');
    await expect(banner).toHaveCount(0);
    await expect(page.locator('#f-market')).toHaveValue('Kripto');
    await expect(page.locator('#f-symbol-select')).toHaveValue('__other__');
    await expect(page.locator('#symbol-custom-wrap')).toBeVisible();
    await expect(page.locator('#f-symbol')).toHaveValue('ABC');
    await expect(page.locator('#f-entry')).toHaveValue('100');
    await expect(page.locator('#f-note')).toHaveValue('taslak notu');
    await expect(page.locator('#strategy-checkboxes input[value="Breakout"]')).toBeChecked();
    await expect(page.locator('#dir-short')).toHaveClass(/active/);
    await expect(page.locator('#plan-yes')).toHaveClass(/active/);
    await expect(page.locator('#f-quality')).toHaveValue('A');
    await expect(page.locator('#status-closed')).toHaveClass(/active/);
    await expect(page.locator('#f-exit')).toHaveValue('95');
    await expect(page.locator('#f-exit-date')).toHaveValue(exitDate);
  });
});

test('TR-130 Analiz özet kartları (F1)', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await gotoTab(page, 'Analiz');
  await expect(page.locator('#a-total')).toHaveText('5');
  await expect(page.locator('#a-open-count')).toHaveText('2 açık pozisyon');
  await expect(page.locator('#a-wr')).toHaveText('33.3%');
  await expect(page.locator('#a-wl-text')).toHaveText('1W / 1L');
  await expect(page.locator('#a-wl-bar')).toHaveAttribute('style', /width:\s*33\.3%/);
  await expect(page.locator('#a-pnl')).toHaveText('+$30.00');
  await expect(page.locator('#a-rr')).toHaveText('1:2.50');
  await expect(page.locator('#a-best')).toHaveText('+$50.00');
  await expect(page.locator('#a-best-sym')).toHaveText('ETH');
  await expect(page.locator('#a-worst')).toHaveText('-$20.00');
  await expect(page.locator('#a-worst-sym')).toHaveText('SOL');
  // Equity eğrisi: 3 kapalı işlem, toplam +30
  await expect(page.locator('#equity-curve svg path')).toHaveCount(1);
  await expect(page.locator('#equity-curve')).toContainText('3 trade');
  await expect(page.locator('#equity-curve')).toContainText('Toplam: $30');
});

test('TR-140 Review varsayılan 7 gün', async ({ page }) => {
  const mk = (id, date, extra) => ({ ...F1[2], id, date, symbol: 'R' + id, ...extra });
  const set = [
    mk(5, '2026-12-21', { isOpen: true, outcome: 'open', pnl: null, exitPrice: null }),
    mk(4, '2026-12-19', { outcome: 'win', pnl: 40 }),
    mk(3, '2026-12-16', { outcome: 'loss', pnl: -10 }),
    mk(2, '2026-12-01', { outcome: 'win', pnl: 500 }),   // 20 gün önce: dönem dışı
    mk(1, '2026-11-30', { outcome: 'loss', pnl: -300 }), // 21 gün önce: dönem dışı
  ];
  await openApp(page, { idb: set });
  await gotoTab(page, 'Review');
  const rc = page.locator('#review-content');
  await expect(rc).toContainText('Haftalık Rapor');
  await expect(rc).toContainText('Son 7 Gün');
  const cards = rc.locator('.analytics-grid .analytics-card');
  await expect(cards.nth(0).locator('.a-val')).toHaveText('3');
  await expect(cards.nth(0).locator('.a-sub')).toHaveText('2 kapalı / 1 açık');
  await expect(cards.nth(1).locator('.a-val')).toHaveText('50%');
  await expect(cards.nth(1).locator('.a-sub')).toHaveText('1W / 1L');
  await expect(cards.nth(2).locator('.a-val')).toHaveText('+$30.00');
});
