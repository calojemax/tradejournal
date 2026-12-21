// P0 duman — 2.1 Açılış, gezinme, genel
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, gotoTab } from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');

test('TR-001 boş veriyle ilk açılış', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.tabs .tab').first()).toHaveClass(/active/);
  await expect(page.locator('#page-add')).toHaveClass(/active/);
  await expect(page.locator('#f-date')).toHaveValue(TODAY);
  await expect(page.locator('#stat-total')).toHaveText('0');
  await expect(page.locator('#stat-wr')).toHaveText('—');
  // Not: TEST-LISTESI "$0" yazıyor; kod 0 için "+$0" üretiyor (netPnl>=0). Taban davranış sabitlendi.
  await expect(page.locator('#stat-pnl')).toHaveText('+$0');
  await gotoTab(page, 'Journal');
  await expect(page.locator('#trade-list .empty-state h3')).toHaveText('İşlem yok');
});

test('TR-002 dört sekme arasında geçiş', async ({ page }) => {
  await openApp(page);
  const tabs = [['Journal', 'journal'], ['Analiz', 'analytics'], ['Review', 'review'], ['+ Ekle', 'add']];
  for (const [label, id] of tabs) {
    await gotoTab(page, label);
    await expect(page.locator('.page.active')).toHaveCount(1);
    await expect(page.locator(`#page-${id}`)).toHaveClass(/active/);
    await expect(page.locator('.tabs .tab.active')).toHaveCount(1);
    await expect(page.locator('.tabs .tab.active')).toContainText(label);
    if (id === 'analytics') {
      // updateAnalytics çalıştı: equity eğrisi boş durum metniyle dolar
      await expect(page.locator('#equity-curve')).toContainText('Kapanmış trade yok');
      await expect(page.locator('#a-open-count')).toHaveText('tümü kapalı');
    }
    if (id === 'review') {
      // renderReview çalıştı
      await expect(page.locator('#review-content')).toContainText('Son 7 Gün için veri yok');
    }
  }
});

test('TR-003 konsolda hata yok (F1, tüm sekmeler)', async ({ page, errors }) => {
  await openApp(page, { idb: F1 });
  for (const label of ['Journal', 'Analiz', 'Review', '+ Ekle']) await gotoTab(page, label);
  await gotoTab(page, 'Journal');
  await page.locator('#trade-list .trade-card').first().click(); // detay modalı da hatasız çizilmeli
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
  const consoleErrors = errors.console.filter(m => !/firebase|\[cloud\]/i.test(m));
  expect(errors.page, 'pageerror').toEqual([]);
  expect(consoleErrors, 'console.error').toEqual([]);
  // Kart 3: legacy modüle geçişte yeni uyarı da çıkmamalı (Playwright'ın SW engel uyarısı hariç)
  const warnings = errors.warnings.filter(m => !/Service Worker registration blocked by Playwright/.test(m));
  expect(warnings, 'console.warn').toEqual([]);
});

test('TR-004 başlık istatistik bandı', async ({ page }) => {
  const set = [F1[0] /* açık BTC */, F1[2] /* ETH win +50 */, F1[3] /* SOL loss -20 */];
  await openApp(page, { idb: set });
  await expect(page.locator('#stat-total')).toHaveText('3 (1⏳)');
  await expect(page.locator('#stat-wr')).toHaveText('50%');
  await expect(page.locator('#stat-wr')).toHaveClass(/pos/);
  await expect(page.locator('#stat-pnl')).toHaveText('+$30');
  await expect(page.locator('#stat-pnl')).toHaveClass(/pos/);
});

test('TR-007 satır içi olay bağlayıcılarının hepsi window üzerinde fonksiyon', async ({ page }) => {
  await openApp(page, { idb: F1 });
  for (const label of ['Journal', 'Analiz', 'Review', '+ Ekle']) await gotoTab(page, label);
  const result = await page.evaluate(() => {
    const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'return', 'function', 'typeof', 'new', 'catch']);
    const names = new Set();
    let attrCount = 0;
    document.querySelectorAll('*').forEach(el => {
      for (const a of el.attributes) {
        if (!/^on[a-z]+$/.test(a.name)) continue;
        attrCount++;
        // nokta ile başlamayan çağrılar: foo(...)  (document.getElementById(...) gibi üye çağrıları hariç)
        const re = /(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g;
        let m;
        while ((m = re.exec(a.value))) if (!KEYWORDS.has(m[2])) names.add(m[2]);
      }
    });
    const missing = [...names].filter(n => typeof window[n] !== 'function');
    return { attrCount, names: [...names].sort(), missing };
  });
  expect(result.attrCount).toBeGreaterThan(100);
  expect(result.names.length).toBeGreaterThan(40);
  expect(result.missing).toEqual([]);
});
