// P0 duman — 2.8 Journal (filtre, düzenleme, silme), 2.9 Görsel, 2.14 Modal/geri tuşu
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card,
  fillTrade, clickSave, passChecklist, cropAndApply, imageSize, IMG,
} from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');

test('TR-080 yedi filtre (F1)', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await gotoTab(page, 'Journal');
  const expected = [['Tümü', 5], ['⏳ Açık', 2], ['✓ Kapalı', 3], ['Win', 1], ['Loss', 1], ['Long', 4], ['Short', 1]];
  const chips = page.locator('#page-journal .filters .filter-chip:not(#compact-toggle)');
  for (const [label, n] of expected) {
    const chip = chips.filter({ hasText: label }).first();
    await chip.click();
    await expect(page.locator('#trade-list .trade-card'), label).toHaveCount(n);
    await expect(chip).toHaveClass(/active/);
    await expect(chips.and(page.locator('.active')), `${label}: yalnızca bir çip aktif`).toHaveCount(1);
  }
});

test('TR-086 açık işlemi düzenle', async ({ page }) => {
  await openApp(page, { idb: F1 });
  const gold = F1[1]; // ALTIN: kademeli + kısmi çıkışlı, açık
  await gotoTab(page, 'Journal');
  await card(page, 'ALTIN').locator('button.delete-btn', { hasText: '✏️' }).click();
  await expect(page.locator('#page-add')).toHaveClass(/active/);
  await expectToast(page, '✏️ Düzenleme modunda');
  await expect(page.locator('#f-symbol')).toHaveValue('ALTIN');
  await expect(page.locator('#f-market')).toHaveValue('Emtia');
  await expect(page.locator('#f-entry')).toHaveValue('1950');
  await expect(page.locator('#f-sl')).toHaveValue('1850');
  await expect(page.locator('#status-open')).toHaveClass(/active/);
  await page.fill('#f-sl', '1860');
  await clickSave(page);
  await passChecklist(page);
  await expectToast(page, '✓ Güncellendi!');
  const db = await pollIDB(page, d => d && d.find(t => t.id === gold.id)?.sl === 1860);
  expect(db).toHaveLength(5);
  const t = db.find(x => x.id === gold.id);
  expect(t.entries).toEqual(gold.entries);
  expect(t.partialExits).toEqual(gold.partialExits);
  expect(t).toMatchObject({ id: gold.id, sl: 1860, posSize: 1500, isOpen: true, originalPosSize: 2000 });
});

test('TR-088 [G-04] kısmi çıkışlarla kapanmış işlemi düzenlemek P&L\'yi bozmaz', async ({ page }) => {
  // TR-063 sonucuyla aynı kayıt: 2 kısmi çıkışla tamamen kapanmış, posSize 0, pnl 150
  const closedByPartials = {
    ...F1[0], isOpen: false, outcome: 'win', posSize: 0, pnl: 150, exitPrice: 120, exitDate: TODAY, originalPosSize: 1000,
    partialExits: [
      { price: 110, size: 500, date: TODAY, pnl: 50, note: 'TP1' },
      { price: 120, size: 500, date: TODAY, pnl: 100, note: 'TP2' },
    ],
  };
  await openApp(page, { idb: [closedByPartials] });
  await gotoTab(page, 'Journal');
  await card(page, 'BTC').locator('button.delete-btn', { hasText: '✏️' }).click();
  await expectToast(page, '✏️ Düzenleme modunda');
  await expect(page.locator('#status-closed')).toHaveClass(/active/);
  await clickSave(page);
  await expectToast(page, '✓ Güncellendi!');
  expect((await getTrades(page))[0]).toMatchObject({ pnl: 150, outcome: 'win', isOpen: false });
  expect((await getTrades(page))[0].partialExits).toHaveLength(2);   // eski hotfix G-04a
});

test('TR-089 tek işlemi sil', async ({ page }) => {
  await openApp(page, { idb: F1 });
  const dialogs = answerDialogs(page, ['dismiss', 'accept']);
  await gotoTab(page, 'Journal');
  const del = card(page, 'SOL').locator('button.delete-btn', { hasText: '🗑' });
  await del.click();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0].message).toBe('Bu işlemi silmek istiyor musun?');
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(5);
  await del.click();
  await expectToast(page, 'Silindi');
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(4);
  await expect(card(page, 'SOL')).toHaveCount(0);
  const db = await pollIDB(page, d => d && d.length === 4);
  expect(db.map(t => t.symbol)).toEqual(['BTC', 'ALTIN', 'ETH', 'XRP']);
});

test('TR-100 görsel: dosya → kırpma → uygula → kayıt', async ({ page }) => {
  await openApp(page);
  await cropAndApply(page, '#f-screenshot');
  await expect(page.locator('#screenshot-preview')).toBeVisible();
  await expect(page.locator('#screenshot-remove-btn')).toBeVisible();
  const data = await page.evaluate(() => screenshotData);
  // Kart 12 (A2-31): yeni görsel WebP (Chromium kodlayabiliyor), uzun kenar ≤ 1600
  expect(data).toMatch(/^data:image\/webp;base64,/);
  const { w, h } = await imageSize(page, data);
  expect(Math.max(w, h)).toBe(1600);
  expect(w / h).toBeCloseTo(2000 / 1500, 1);
  await fillTrade(page, { symbol: 'BTC', entry: 100 });
  await clickSave(page);
  await passChecklist(page);
  const db = await pollIDB(page, d => d && d.length === 1);
  expect(db[0].screenshot).toBe(data);
});

test('TR-172 geri tuşu modalı kapatır, sayfadan çıkılmaz', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await gotoTab(page, 'Journal');
  const url = page.url();
  await card(page, 'ETH').click();
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
  await expect.poll(() => page.evaluate(() => history.state && history.state.modal)).toBe(true);
  await page.goBack();
  await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
  expect(page.url()).toBe(url);
  await expect(page.locator('#page-journal')).toHaveClass(/active/);
  // Kırpma modalı açıkken geri: kırpma kapanır, Cropper yok edilir
  await gotoTab(page, '+ Ekle');
  await page.setInputFiles('#f-screenshot', IMG);
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state && history.state.modal)).toBe(true);
  await page.goBack();
  await expect(page.locator('#crop-modal')).toBeHidden();
  expect(await page.evaluate(() => cropperInstance)).toBeNull();
  expect(page.url()).toBe(url);
});
