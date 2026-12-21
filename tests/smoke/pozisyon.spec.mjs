// P0 duman — 2.5 Kademe, 2.6 Kısmi çıkış, 2.7 Tam kapatma
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, gotoTab, card, calcRows, cropAndApply,
} from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');
const BTC = F1[0]; // açık long; giriş 100, SL 95, TP 110, poz 1000

async function openJournalWith(page, trades) {
  await openApp(page, { idb: trades });
  await gotoTab(page, 'Journal');
}
const btn = (page, sym, label) => card(page, sym).locator('button.btn-close-trade', { hasText: label });

async function addPosition(page, sym, price, size) {
  await btn(page, sym, 'KADEME').click();
  await page.fill('#ap-price', String(price));
  await page.fill('#ap-size', String(size));
  await page.locator('#add-position-modal button', { hasText: 'KADEME EKLE' }).click();
}
async function partialClose(page, sym, price, size, note) {
  await btn(page, sym, 'KISMİ ÇIKIŞ').click();
  await page.fill('#pc-price', String(price));
  await page.fill('#pc-size', String(size));
  if (note) await page.fill('#pc-note', note);
  await page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' }).click();
}

test.describe('2.5 Kademe', () => {
  test('TR-050 kademe modalının açılması', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'KADEME').click();
    await expect(page.locator('#add-position-modal')).toHaveClass(/open/);
    // Not: tr-TR yerel ayarında toLocaleString() binlik ayırıcısı nokta: "$1.000" (listede "$1,000").
    await expect(page.locator('#add-position-summary')).toHaveText(/Ort\. Giriş: 100\s+·\s+Toplam Poz: \$1\.000\s+·\s+Kademeler: 1×/);
    await expect(page.locator('#ap-date')).toHaveValue(TODAY);
    await expect(page.locator('#ap-price')).toHaveValue('');
    await expect(page.locator('#ap-size')).toHaveValue('');
  });

  test('TR-051 kademe ön hesabı', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'KADEME').click();
    await page.fill('#ap-price', '90');
    await page.fill('#ap-size', '1000');
    const rows = await calcRows(page, '#ap-calc');
    expect(rows['Yeni Ort. Giriş'].text).toBe('95.0000');
    expect(rows['Toplam Pozisyon'].text).toBe('$2.000');
    expect(rows['Kademe Sayısı'].text).toBe('2×');
  });

  test('TR-052 kademe onayı', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await addPosition(page, 'BTC', 90, 1000);
    await expectToast(page, '✓ Kademe eklendi!');
    await expect(page.locator('#add-position-modal')).not.toHaveClass(/open/);
    const db = await pollIDB(page, d => d && d[0].entries);
    expect(db[0].entries).toEqual([{ price: 100, size: 1000, date: BTC.date }, { price: 90, size: 1000, date: TODAY }]);
    expect(db[0]).toMatchObject({ entry: 95, posSize: 2000 });
    await expect(card(page, 'BTC').locator('.card-calc').first()).toContainText('Ort. Giriş: 95  ·  2× kademe');
  });

  test('TR-055 kademeden sonra tam kapatma', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await addPosition(page, 'BTC', 90, 1000);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await page.fill('#cf-exit', '100');
    const rows = await calcRows(page, '#close-calc-box');
    expect(rows['Sonuç'].text).toBe('✓ WIN');
    expect(rows['Gerçekleşen P&L'].text).toBe('+$105.26');
    await page.click('#btn-confirm-close');
    await expectToast(page, '✓ Pozisyon kapatıldı!');
    expect((await getTrades(page))[0]).toMatchObject({ isOpen: false, outcome: 'win', pnl: 105.26 });
  });

  // acil düzeltme bekleniyor
  test.fail('TR-056 [G-03] kısmi çıkıştan sonra kademe açık pozisyonu doğru toplar', async ({ page }) => {
    // Not: listedeki sıra (1000 → 500 kısmi → +500 kademe) hatayı göstermiyor; ilk kademede
    // entries kalan pozisyondan (500) kurulduğu için sonuç tesadüfen doğru (1000) çıkıyor.
    // Hata, kısmi çıkıştan ÖNCE kademe varsa görünür: kademeler toplamı kısmi çıkışı yok sayar.
    await openJournalWith(page, [BTC]);
    await addPosition(page, 'BTC', 100, 1000);     // 2 kademe, poz 2000
    await expectToast(page, '✓ Kademe eklendi!');
    await partialClose(page, 'BTC', 100, 500);     // kalan 1500
    await expectToast(page, /Kısmi çıkış · Kalan: \$1\.500/);
    await addPosition(page, 'BTC', 100, 500);      // kalan 1500 + 500
    await expectToast(page, '✓ Kademe eklendi!');
    // 2000 − 500 (kısmi) + 500 (kademe) = 2000; bugün 2500 (kademeler toplamı)
    expect((await getTrades(page))[0].posSize).toBe(2000);
  });
});

test.describe('2.6 Kısmi çıkış', () => {
  test('TR-060 kısmi çıkış modalının açılması', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'KISMİ ÇIKIŞ').click();
    await expect(page.locator('#partial-close-modal')).toHaveClass(/open/);
    await expect(page.locator('#partial-close-summary')).toHaveText(/Ort\. Giriş: 100\s+·\s+Kalan Poz: \$1\.000/);
    await expect(page.locator('#pc-date')).toHaveValue(TODAY);
  });

  test('TR-061 ilk kısmi çıkış (long)', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'KISMİ ÇIKIŞ').click();
    await page.fill('#pc-price', '110');
    await page.fill('#pc-size', '500');
    const rows = await calcRows(page, '#pc-calc');
    expect(rows['Kısmi P&L'].text).toBe('+$50.00');
    expect(rows['Kalan Pozisyon'].text).toBe('$500');
    await page.fill('#pc-note', 'TP1');
    await page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' }).click();
    await expectToast(page, '✓ Kısmi çıkış · Kalan: $500 · Realize: +$50.00');
    const db = await pollIDB(page, d => d && d[0].partialExits);
    expect(db[0].partialExits).toEqual([{ price: 110, size: 500, date: TODAY, pnl: 50, note: 'TP1' }]);
    expect(db[0]).toMatchObject({ originalPosSize: 1000, posSize: 500, pnl: 50, isOpen: true });
  });

  test('TR-063 kısmi çıkışlarla tamamen kapanma', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await partialClose(page, 'BTC', 110, 500, 'TP1');
    await expectToast(page, /Kısmi çıkış/);
    await partialClose(page, 'BTC', 120, 500, 'TP2');
    await expectToast(page, '✓ Pozisyon tamamen kapandı!');
    const db = await pollIDB(page, d => d && d[0].isOpen === false);
    expect(db[0]).toMatchObject({ isOpen: false, posSize: 0, pnl: 150, outcome: 'win', exitPrice: 120, exitDate: TODAY });
  });
});

test.describe('2.7 Tam kapatma', () => {
  test('TR-070 kapatma formunun açılması', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#close-form')).toBeVisible();
    await expect(page.locator('#close-form .modal-section-title').first()).toHaveText('🔒 Pozisyonu Kapat');
    await expect(page.locator('#cf-date')).toHaveValue(TODAY);
    await expect(page.locator('#cf-exit')).toHaveValue('');
    await expect(page.locator('#cf-note')).toHaveValue('');
    await expect(page.locator('#close-form .t3-btn[class*="active-"]')).toHaveCount(0);
    await expect(page.locator('#mistake-list .mistake-item.selected')).toHaveCount(0);
    await expect(page.locator('#close-screenshot-preview')).toBeHidden();
  });

  test('TR-071 kapatma ön hesabı', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await page.fill('#cf-exit', '97');
    const rows = await calcRows(page, '#close-calc-box');
    expect(rows['Fiyat Hareketi'].text).toBe('-3.00%');
    expect(rows['Yön Bazlı Hareket'].text).toBe('-3.00% (Long)');
    expect(rows['Sonuç'].text).toBe('✗ LOSS');
    // Not: listede "−$30.00"; kod "$-30.00" basıyor (bkz. TR-035 notu).
    expect(rows['Gerçekleşen P&L'].text).toBe('$-30.00');
    expect(rows["SL'e Mesafe"].text).toBe('40% kaldı');
  });

  test('TR-072 kaydet ve kapat', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await page.fill('#cf-exit', '105');
    await page.click('#rq-again-yes');
    await page.click('#rq-exit-right');
    await page.click('#rq-plan-yes');
    await page.click('#mistake-list .mistake-item[data-val="Hatasız"]');
    await page.fill('#cf-note', 'plana uydum');
    await cropAndApply(page, '#cf-screenshot');
    await expect(page.locator('#close-screenshot-preview')).toBeVisible();
    await page.click('#btn-confirm-close');
    await expectToast(page, '✓ Pozisyon kapatıldı!');
    await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
    const db = await pollIDB(page, d => d && d[0].isOpen === false);
    expect(db[0]).toMatchObject({
      isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: TODAY,
      closeNote: 'plana uydum', mistakes: ['Hatasız'], review: { again: 'yes', exit: 'right', plan: 'yes' },
    });
    expect(db[0].closeScreenshot).toMatch(/^data:image\/jpeg;base64,/);
  });

  test('TR-073 kapanış fiyatı boş', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await page.click('#btn-confirm-close');
    await expectToast(page, '⚠️ Kapanış fiyatı girin!');
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    expect((await getTrades(page))[0]).toMatchObject({ isOpen: true, outcome: 'open', pnl: null });
  });

  // acil düzeltme bekleniyor
  test.fail('TR-076 [G-01] kısmi çıkıştan sonra tam kapatma realize P&L\'yi korur', async ({ page }) => {
    await openJournalWith(page, [BTC]);
    await partialClose(page, 'BTC', 110, 500, 'TP1');
    await expectToast(page, /Realize: \+\$50\.00/);
    await btn(page, 'BTC', 'TAM KAPAT').click();
    await page.fill('#cf-exit', '110');
    await page.click('#btn-confirm-close');
    await expectToast(page, '✓ Pozisyon kapatıldı!');
    // 500 × 10/100 (kısmi) + 500 × 10/100 (kalan) = +100
    expect((await getTrades(page))[0]).toMatchObject({ isOpen: false, outcome: 'win', pnl: 100 });
  });
});
