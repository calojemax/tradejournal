// Regresyon — Aşama 2, Kart 6: kalan veri hataları (G-14, G-15, …).
// Her test, düzeltmeden önce kalan ve sonra geçen davranışı sabitler.
// Rapor: docs/raporlar/asama2-kart6-veri-hatalari.md
import { test, expect } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card, lsGet, waitReady,
  calcRows, fillTrade, clickSave,
} from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');
const F2 = loadFixture('f2-legacy.json');
const BTC = F1[0]; // açık long; giriş 100, SL 95, TP 110, poz 1000
const cardBtn = (page, sym, label) => card(page, sym).locator('button.btn-close-trade', { hasText: label });
const TOL = 0.015;
const expectNear = (actual, expected, what) => {
  expect(typeof actual, `${what}: sayı`).toBe('number');
  expect(Math.abs(actual - expected), `${what}: ${actual} ≈ ${expected}`).toBeLessThanOrEqual(TOL);
};

// ── G-14 / TR-217 ──
test.describe('G-14 IndexedDB boşken eski tradelog_v3 geri yüklenmez', () => {
  test('F2 göçü → tüm işlemleri tek tek sil → yenile: liste boş kalır, tradelog_v3 silinmez', async ({ page, errors }) => {
    await openApp(page, { idb: null, ls: { tradelog_v3: F2 } });
    await gotoTab(page, 'Journal');
    await expect(page.locator('#trade-list .trade-card')).toHaveCount(3);
    await pollIDB(page, d => d && d.length === 3, 'göç bitti');
    answerDialogs(page, ['accept', 'accept', 'accept']);
    for (let n = 3; n > 0; n--) {
      await page.locator('#trade-list .trade-card .delete-btn', { hasText: '🗑' }).first().click();
      await expect(page.locator('#trade-list .trade-card')).toHaveCount(n - 1);
    }
    await pollIDB(page, d => Array.isArray(d) && d.length === 0, 'IndexedDB []');
    await page.reload();
    await waitReady(page);
    expect(await getTrades(page)).toEqual([]);
    await gotoTab(page, 'Journal');
    await expect(page.locator('#trade-list .trade-card')).toHaveCount(0);
    // Anahtar ve içerik aynen durur (kural 3: silme/göç yok); yalnızca artık göç kaynağı olarak okunmaz
    expect(JSON.parse(await lsGet(page, 'tradelog_v3'))).toEqual(F2);
    expect(errors.page).toEqual([]);
  });

  test('IndexedDB anahtarı hiç yoksa göç eskisi gibi çalışır (TR-212 ile aynı)', async ({ page }) => {
    await openApp(page, { idb: null, ls: { tradelog_v3: F2 } });
    expect(await getTrades(page)).toEqual(F2);
  });
});

// ── G-15 / TR-216 ──
test.describe('G-15 bozuk tradelog_v3 uygulamayı durdurmaz', () => {
  for (const [name, raw] of [['ayrıştırılamaz', '{bozuk'], ['dizi değil', '{"a":1}'], ['null', 'null']]) {
    test(`${name} değer: uygulama açılır, IndexedDB verisi görünür, değer silinmeden kenara alınır`, async ({ page, errors }) => {
      await openApp(page, { idb: F1, ls: { tradelog_v3: raw } });
      expect(await getTrades(page)).toHaveLength(F1.length);
      await expect(page.locator('#stat-total')).toHaveText('5 (2⏳)');
      // Değer yerinde durur ve ayrıca kenara kopyalanır (sonraki çıkış/sıfırlama silse bile kurtarılabilir)
      expect(await lsGet(page, 'tradelog_v3')).toBe(raw);
      expect(await lsGet(page, 'tradelog_v3_bozuk')).toBe(raw);
      expect(errors.page).toEqual([]);
      // Uygulama çalışıyor: yeni işlem eklenebilir
      await page.selectOption('#f-symbol-select', 'BTC');
      await page.fill('#f-entry', '100');
      await page.click('button.btn-submit');
      await expect(page.locator('#checklist-modal')).toHaveClass(/open/);
    });
  }

  test('IndexedDB boş/yokken bozuk değer: uygulama boş açılır, hata yok', async ({ page, errors }) => {
    await openApp(page, { idb: null, ls: { tradelog_v3: '{bozuk' } });
    expect(await getTrades(page)).toEqual([]);
    await expect(page.locator('#stat-total')).toHaveText('0');
    expect(await lsGet(page, 'tradelog_v3')).toBe('{bozuk');
    expect(errors.page).toEqual([]);
  });
});

// ── G-02 / TR-065 ──
test.describe('G-02 kısmi çıkış ön hesabı kalanı doğru gösterir', () => {
  async function partialClose(page, price, size) {
    await cardBtn(page, 'BTC', 'KISMİ ÇIKIŞ').click();
    await page.fill('#pc-price', String(price));
    await page.fill('#pc-size', String(size));
    const rows = await calcRows(page, '#pc-calc');
    const warn = await page.locator('#pc-calc', { hasText: 'Pozisyon tamamen kapanır' }).count();
    return { rows, warn };
  }
  const save = page => page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' }).click();

  test('1000 → kısmi 500@110 → ikinci kısmi 200@110: "Kalan Pozisyon $300", uyarı yok; kayıt aynı', async ({ page }) => {
    await openApp(page, { idb: [BTC] });
    await gotoTab(page, 'Journal');
    const first = await partialClose(page, 110, 500);
    expect(first.rows['Kalan Pozisyon'].text).toBe('$500');
    await save(page);
    await expectToast(page, '✓ Kısmi çıkış · Kalan: $500 · Realize: +$50.00');
    await expect(page.locator('#partial-close-modal')).not.toHaveClass(/open/);

    const second = await partialClose(page, 110, 200);
    await expect(page.locator('#partial-close-summary')).toContainText('Kalan Poz: $500');
    expect(second.rows['Kısmi P&L'].text).toBe('+$20.00');
    expect(second.rows['Kalan Pozisyon'].text).toBe('$300');
    expect(second.rows['Kalan Pozisyon'].cls).toContain('open-col');
    expect(second.warn).toBe(0);
    await save(page);
    await expectToast(page, '✓ Kısmi çıkış · Kalan: $300 · Realize: +$20.00');
    const t = (await getTrades(page))[0];
    expect(t).toMatchObject({ posSize: 300, originalPosSize: 1000, pnl: 70, isOpen: true });

    // Kalanın tamamı girilince uyarı hâlâ çıkar
    const last = await partialClose(page, 110, 300);
    expect(last.rows['Kalan Pozisyon'].text).toBe('$0');
    expect(last.warn).toBe(1);
  });
});
