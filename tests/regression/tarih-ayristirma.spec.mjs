// TR-242 / G-31 — "YYYY-MM-DD HH:MM" tarih ayrıştırma (iOS Safari riski). Kart 3.8.
//
// Kod: src/features/review/review.js (Review dönem süzgeci) ve src/features/analytics/charts.js (Equity
// sıralaması) `new Date(date + ' ' + time)` kullanır. Bu ISO DIŞI bir biçimdir (boşluklu); ECMAScript
// ayrıştırmayı motora bırakır. Eski Safari/JavaScriptCore bunu Invalid Date (NaN) yapıyordu: Review süzgeci
// bütün işlemleri dışarıda bırakır, Equity sıralaması bozulur.
//
// İki test:
//   1) Gerçek motor: mobil-iphone14 projesi WebKit kuruluysa (CI'da test.yml kurar) WebKit'te koşar.
//      Motor bu biçimi ayrıştıramıyorsa test "beklenen başarısızlık" (test.fail) olarak işaretlenir ve
//      notu (annotation) koşu raporunda görünür; ayrıştırabiliyorsa davranış tam doğrulanır.
//      Yerelde WebKit indirilemiyorsa (bu ortamda indirme sunucusu kapalı) proje Chromium'la koşar.
//   2) Eski Safari benzetimi: Date, "YYYY-MM-DD HH:MM" için NaN döndürecek şekilde sarılır (motordan
//      bağımsız). G-31 açık olduğu sürece BAŞARISIZ olması beklenir (test.fail). src/ düzeltildiğinde test
//      geçer ve Playwright "beklenmedik geçiş" diye kırmızı verir: o zaman test.fail kaldırılmalı.
import { test, expect, FIXED_NOW } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, gotoTab } from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');
const mk = (id, date, time, extra) => ({ ...F1[2], id, date, time, symbol: 'G' + id, createdAt: `${date}T08:00:00.000Z`, ...extra });

// Saat sabit: 2026-12-21 10:00 (İstanbul). Son 7 gün: 2026-12-14 10:00 sonrası.
const REVIEW_SET = [
  mk(5, '2026-12-21', '09:15', { isOpen: true, outcome: 'open', pnl: null, exitPrice: null }),
  mk(4, '2026-12-19', '14:30', { outcome: 'win', pnl: 40 }),
  mk(3, '2026-12-16', '23:05', { outcome: 'loss', pnl: -10 }),
  mk(2, '2026-12-01', '10:00', { outcome: 'win', pnl: 500 }),   // dönem dışı
];
// Equity: dizi sırası A, C, B; zaman sırası A, B, C. Doğru sıralamada birikimli -50, -80, +20 → Max DD 80.
// Sıralama bozulursa (karşılaştırıcı NaN) dizi sırası kalır: -50, +50, +20 → Max DD 50.
const EQUITY_SET = [
  mk(11, '2026-12-10', '09:30', { symbol: 'EA', outcome: 'loss', pnl: -50 }),
  mk(13, '2026-12-20', '10:00', { symbol: 'EC', outcome: 'win', pnl: 100 }),
  mk(12, '2026-12-15', '14:00', { symbol: 'EB', outcome: 'loss', pnl: -30 }),
];

async function expectReviewAndEquity(page) {
  await openApp(page, { idb: REVIEW_SET });
  await gotoTab(page, 'Review');
  const rc = page.locator('#review-content');
  await expect(rc).toContainText('Son 7 Gün');
  const cards = rc.locator('.analytics-grid .analytics-card');
  await expect(cards.nth(0).locator('.a-val'), 'Review son 7 gün: 3 işlem (G-31: Invalid Date hepsini dışarıda bırakır)').toHaveText('3');
  await expect(cards.nth(0).locator('.a-sub')).toHaveText('2 kapalı / 1 açık');
  await expect(cards.nth(2).locator('.a-val')).toHaveText('+$30.00');

  await openApp(page, { idb: EQUITY_SET });
  await gotoTab(page, 'Analiz');
  const eq = page.locator('#equity-curve');
  await expect(eq).toContainText('3 trade');
  await expect(eq).toContainText('Toplam: $20');
  await expect(eq, 'Equity zaman sırasına göre: Max DD 80').toContainText('Max DD: -$80');
}

test('TR-242 G-31 gerçek motor: "YYYY-MM-DD HH:MM" kayıtları Review ve Equity\'de doğru işlenir', async ({ page, browserName }) => {
  await page.goto('./');
  const motor = await page.evaluate(() => ({
    bosluklu: new Date('2026-12-19 14:30').getTime(),
    iso: new Date('2026-12-19T14:30').getTime(),
    ua: navigator.userAgent,
  }));
  const gecersiz = Number.isNaN(motor.bosluklu);
  test.info().annotations.push({
    type: 'G-31',
    description: `${browserName}: new Date('2026-12-19 14:30') → ${gecersiz ? 'Invalid Date' : 'geçerli'}` +
      `${!gecersiz && motor.bosluklu !== motor.iso ? ' (ISO yerel saatten FARKLI)' : ''}`,
  });
  test.fail(gecersiz, `G-31 açık: ${browserName} motoru boşluklu tarihi ayrıştıramıyor (src/ düzeltilene kadar beklenen başarısızlık)`);
  if (!gecersiz) expect(motor.bosluklu, 'boşluklu biçim yerel saat olarak ayrıştırılmalı').toBe(motor.iso);
  await expectReviewAndEquity(page);
});

test('TR-242 G-31 eski Safari benzetimi: Date boşluklu biçimi reddederken Review ve Equity doğru kalmalı', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'motordan bağımsız benzetim: tek projede yeterli');
  test.fail(true, 'G-31 açık: review.js / charts.js ISO dışı biçim kullanıyor. Düzeltilince bu satır kaldırılmalı.');
  // Sabit saatten (fixtures: page.clock) SONRA kurulur; onun Date'ini sarar.
  await page.addInitScript(() => {
    const Asil = Date;
    const bosluklu = /^\d{4}-\d{2}-\d{2} \d{1,2}:\d{2}/;
    const red = a => a.length === 1 && typeof a[0] === 'string' && bosluklu.test(a[0]);
    function EskiSafariDate(...a) {
      if (!new.target) return Asil();
      return red(a) ? new Asil(NaN) : new Asil(...a);
    }
    EskiSafariDate.prototype = Asil.prototype;
    EskiSafariDate.now = () => Asil.now();
    EskiSafariDate.UTC = (...a) => Asil.UTC(...a);
    EskiSafariDate.parse = s => (red([s]) ? NaN : Asil.parse(s));
    window.Date = EskiSafariDate;
  });
  await page.goto('./');
  expect(await page.evaluate(() => [Number.isNaN(new Date('2026-12-19 14:30').getTime()), new Date('2026-12-19T14:30') instanceof Date]))
    .toEqual([true, true]);
  const simdi = await page.evaluate(() => Date.now());   // sabit saat sarmalayıcıdan geçiyor
  expect(simdi - FIXED_NOW.getTime()).toBeGreaterThanOrEqual(0);
  expect(simdi - FIXED_NOW.getTime()).toBeLessThan(60_000);
  await expectReviewAndEquity(page);
});
