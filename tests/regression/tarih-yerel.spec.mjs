// G-09 / G-31 — Yerel tarih yardımcıları (src/lib/date.js) ve "bugün" varsayılanı. Kart A3-16.
//
// G-09: Varsayılan tarihler eskiden `toISOString().slice(0,10)` ile UTC'ye göre üretiliyordu; İstanbul'da
// 00:00-03:00 arası önceki günü yazıyordu (TR-049). Bu dosyada saat 00:30 (İstanbul) = 21:30 UTC (önceki gün)
// sabitlenir: eski kod 2026-12-21, doğru kod 2026-12-22 yazar.
// Saklanan biçim aynı (YYYY-MM-DD); mevcut kayıtlar değişmez (OFİS-KURALLARI kural 3).
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, loadFixture, gotoTab, card, addOpenTrade, pollIDB, readIDB } from '../helpers/app.mjs';
import { parseLocalDate, parseLocalDateTime, localTimestamp, todayLocal } from '../../src/lib/date.js';

const F1 = loadFixture('f1-basic.json');
const GECE = new Date('2026-12-22T00:30:00+03:00');   // = 2026-12-21T21:30:00Z
const GECE_GUN = '2026-12-22';

test.describe('G-09 gece yarısından sonra yerel bugün (İstanbul 00:30)', () => {
  test.use({ fixedClock: false, timezoneId: 'Europe/Istanbul' });
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'saat dilimi mantığı: tek projede yeterli');
    await page.clock.install({ time: GECE });
  });

  test('TR-049 G-09 yeni işlem formu, kapanış, kademe ve kısmi çıkış varsayılanı yerel gün', async ({ page }) => {
    await openApp(page, { idb: F1 });
    expect(await page.evaluate(() => new Date().toISOString().slice(0, 10)), 'koşul: UTC hâlâ önceki gün').toBe('2026-12-21');
    await expect(page.locator('#f-date')).toHaveValue(GECE_GUN);

    await page.click('#status-closed');
    await expect(page.locator('#f-exit-date')).toHaveValue(GECE_GUN);
    await page.click('#status-open');

    await gotoTab(page, 'Journal');
    const btn = label => card(page, 'BTC').locator('button.btn-close-trade', { hasText: label });
    await btn('KADEME').click();
    await expect(page.locator('#ap-date')).toHaveValue(GECE_GUN);
    await page.locator('#add-position-modal').click({ position: { x: 5, y: 5 } });   // arka plana dokun: kapanır
    await expect(page.locator('#add-position-modal')).not.toHaveClass(/open/);
    await btn('KISMİ ÇIKIŞ').click();
    await expect(page.locator('#pc-date')).toHaveValue(GECE_GUN);
    await page.locator('#partial-close-modal').click({ position: { x: 5, y: 5 } });
    await expect(page.locator('#partial-close-modal')).not.toHaveClass(/open/);
    await btn('TAM KAPAT').click();
    await expect(page.locator('#cf-date')).toHaveValue(GECE_GUN);
  });

  test('G-09 yeni kayıt YYYY-MM-DD olarak yerel günle saklanır; mevcut kayıtların tarihleri aynen kalır', async ({ page }) => {
    await openApp(page, { idb: F1 });
    await addOpenTrade(page, { symbol: { custom: 'GECE' }, entry: 100, sl: 95, tp: 110, pos: 1000 });
    await pollIDB(page, a => a && a.some(t => t.symbol === 'GECE'), 'yeni kayıt IndexedDB\'ye yazılmalı');
    const all = await readIDB(page);
    const yeni = all.find(t => t.symbol === 'GECE');
    expect(yeni.date).toBe(GECE_GUN);
    expect(yeni.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const eski of F1) {
      const t = all.find(x => x.id === eski.id);
      expect({ date: t.date, time: t.time, exitDate: t.exitDate }, `mevcut kayıt ${eski.symbol}`).toEqual({ date: eski.date, time: eski.time, exitDate: eski.exitDate });
    }
  });

  test('G-09 disiplin uyarısı "bugün" yerel güne göre sayar', async ({ page }) => {
    const mk = (id, sym) => ({ ...F1[2], id, symbol: sym, date: GECE_GUN, time: '00:10', isOpen: true, outcome: 'open', pnl: null, exitPrice: null, exitDate: null });
    await openApp(page, { idb: [mk(1, 'A1'), mk(2, 'A2'), mk(3, 'A3')] });
    await expect(page.locator('#discipline-warnings')).toContainText('Bugün 3 trade açtın');
  });
});

test.describe('src/lib/date.js (saf yardımcılar)', () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name !== 'desktop-chromium', 'Node içinde: tek projede yeterli'); });

  test('parseLocalDateTime yerel saatle kurar (boşluklu, T\'li, ayrı alanlar)', () => {
    const beklenen = new Date(2026, 11, 19, 14, 30).getTime();
    expect(parseLocalDateTime('2026-12-19', '14:30').getTime()).toBe(beklenen);
    expect(parseLocalDateTime('2026-12-19 14:30').getTime()).toBe(beklenen);
    expect(parseLocalDateTime('2026-12-19T14:30').getTime()).toBe(beklenen);
    expect(parseLocalDateTime('2026-12-19', '9:05').getTime()).toBe(new Date(2026, 11, 19, 9, 5).getTime());
    expect(parseLocalDateTime('2026-12-19', '14:30:15').getTime()).toBe(new Date(2026, 11, 19, 14, 30, 15).getTime());
    expect(parseLocalDateTime('2026-12-19', '').getTime()).toBe(new Date(2026, 11, 19).getTime());
    expect(localTimestamp('2026-12-19', '00:00')).toBe(new Date(2026, 11, 19).getTime());
  });

  test('geçersiz ya da boş tarih Invalid Date (eski Chromium davranışıyla aynı)', () => {
    expect(localTimestamp('', '00:00')).toBeNaN();
    expect(localTimestamp(undefined, '00:00')).toBeNaN();
    expect(localTimestamp(null, null)).toBeNaN();
    expect(localTimestamp('2026-02-31', '10:00')).toBeNaN();
    expect(localTimestamp('2026-13-01', '10:00')).toBeNaN();
    expect(localTimestamp('2026-12-19', 'xx')).toBeNaN();
    expect(parseLocalDate('19.12.2026').getTime()).toBeNaN();
  });

  test('parseLocalDate yerel gece yarısı; todayLocal yerel bileşenler', () => {
    expect(parseLocalDate('2026-12-19').getTime()).toBe(new Date(2026, 11, 19).getTime());
    expect(todayLocal(new Date(2026, 11, 22, 0, 30))).toBe('2026-12-22');
    expect(todayLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(todayLocal()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
