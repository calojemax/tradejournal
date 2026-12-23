// P0 duman — 2.13 Excel/JSON, sıfırlama; 2.17 Yerel depolama ve göç
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, readIDB, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card,
  addOpenTrade, lsGet, waitReady,
} from '../helpers/app.mjs';
import { signInViaUi, openSyncMenu } from '../helpers/cloud.mjs';

const F1 = loadFixture('f1-basic.json');
const F2 = loadFixture('f2-legacy.json');

test('TR-151 Excel indirme ve içerik', async ({ page }) => {
  await openApp(page, { idb: F1 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button.btn-export:has-text("EXCEL")')]);
  expect(dl.suggestedFilename()).toBe(`TradeJournal_${TODAY}.xlsx`);
  // Kart 5: SheetJS artık sayfada global değil (tembel modül); dosya Node'da aynı paketle
  // (uygulamanın bağımlılığı xlsx; Kart 11: 0.20.3) ayrıştırılır.
  const wb = XLSX.read(fs.readFileSync(await dl.path()), { type: 'buffer' });
  const sheet = n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: null });
  const book = { names: wb.SheetNames, trades: sheet('İşlemler'), summary: sheet('Özet') };
  expect(book.names).toEqual(['İşlemler', 'Özet']);
  const [header, ...rows] = book.trades;
  expect(header).toHaveLength(29);
  expect(header[0]).toBe('Giriş Tarihi');
  expect(header[28]).toBe('Screenshot');
  expect(rows).toHaveLength(5);
  const col = name => rows.map(r => r[header.indexOf(name)]);
  expect(col('Sembol')).toEqual(['BTC', 'ALTIN', 'ETH', 'SOL', 'XRP']);
  expect(col('Sonuç')).toEqual(['Açık', 'Açık', 'Kazanç', 'Kayıp', 'Başabaş']);
  expect(col('P&L ($)').slice(1)).toEqual([25.64, 50, -20, 0]);
  const summary = Object.fromEntries(book.summary.slice(1).map(([k, v]) => [k, v]));
  expect(summary).toMatchObject({ 'Toplam İşlem': 5, 'Açık Pozisyon': 2, 'Win Rate': '33.3%', 'Net P&L ($)': '30.00' });
});

test('TR-156 JSON gidiş-dönüş bütünlüğü (taklit bulut)', async ({ page }) => {
  await openApp(page);
  const jpeg = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 48;
    const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 64, 48);
    return c.toDataURL('image/jpeg', 0.75);
  });
  const set = F1.map((t, i) => (i === 2 ? { ...t, screenshot: jpeg, closeScreenshot: jpeg } : t));
  await openApp(page, { idb: set });
  const dialogs = answerDialogs(page, ['accept', 'accept']);
  await signInViaUi(page);
  await openSyncMenu(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sync-menu button:has-text("JSON yedek indir")')]);
  expect(dl.suggestedFilename()).toBe(`tradelog-yedek-${TODAY}.json`);
  await expectToast(page, '✓ Yedek indirildi (5 işlem)');
  const filePath = await dl.path();
  const backup = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  expect(backup).toEqual(await getTrades(page));
  expect(backup[2].screenshot).toBe(jpeg);

  await page.click('button.btn-export:has-text("SIFIRLA")');
  await expectToast(page, '✓ Tüm veriler silindi');
  expect(await getTrades(page)).toEqual([]);

  // Geri yükleme sonrası bulut gönderimi (1,2 sn debounce) _u alanını yeniler; karşılaştırma için saati durdur
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 100);
  await openSyncMenu(page);
  await page.setInputFiles('#json-restore-input', filePath);
  await expectToast(page, '✓ 5 eklendi, 0 güncellendi');
  expect(await getTrades(page)).toEqual(backup);   // _u dahil derin eşit
  await page.clock.resume();
  expect(dialogs.map(d => d.type)).toEqual(['confirm', 'confirm']);
});

test('TR-160 tüm veriyi sıfırlama', async ({ page }) => {
  await openApp(page, { idb: F1, ls: { tradelog_v3: F2, tradelog_v3_backup: F2 } });
  const dialogs = answerDialogs(page, ['dismiss', 'accept']);
  const reset = page.locator('button.btn-export:has-text("SIFIRLA")');
  await reset.click();
  await expect.poll(() => dialogs.length).toBe(1);
  expect(dialogs[0].message).toBe('Tüm işlemleri silmek istediğine emin misin? Bu işlem geri alınamaz.');
  expect(await getTrades(page)).toHaveLength(5);
  await reset.click();
  await expectToast(page, '✓ Tüm veriler silindi');
  expect(await getTrades(page)).toEqual([]);
  await pollIDB(page, d => Array.isArray(d) && d.length === 0, 'IndexedDB []');
  expect(await lsGet(page, 'tradelog_v3')).toBeNull();
  // Not: TEST-LISTESI "tradelog_v3_backup silinir" diyor. Gerçekte resetAllData önce saveData()'yı çağırıyor;
  // asenkron IndexedDB yazımı bitince yedek anahtarı "[]" olarak YENİDEN yazılıyor (removeItem'dan sonra).
  // Taban davranış sabitlendi; zararsız ama listeyle çelişiyor (raporda gözlem olarak geçti).
  await expect.poll(() => lsGet(page, 'tradelog_v3_backup')).toBe('[]');
  await expect(page.locator('#stat-total')).toHaveText('0');
});

test('TR-210 IndexedDB yazma ve kalıcılık', async ({ page }) => {
  await openApp(page);
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  const db = await pollIDB(page, d => d && d.length === 1);
  await page.reload();
  await waitReady(page);
  await gotoTab(page, 'Journal');
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(1);
  await expect(card(page, 'BTC')).toBeVisible();
  expect(await getTrades(page)).toEqual(db);
  // Şema: tradelog_db v1, store trades, anahtar 'all'
  const meta = await page.evaluate(() => new Promise(r => {
    const q = indexedDB.open('tradelog_db');
    q.onsuccess = () => { const d = q.result; r({ v: d.version, stores: [...d.objectStoreNames] }); d.close(); };
  }));
  expect(meta).toEqual({ v: 1, stores: ['trades'] });
});

test('TR-212 göç: localStorage (F2 eski şema) → IndexedDB', async ({ page, errors }) => {
  await openApp(page, { idb: null, ls: { tradelog_v3: F2 } });
  await gotoTab(page, 'Journal');
  await expect(page.locator('#trade-list .trade-card')).toHaveCount(3);
  // Eski "strategy" alanı rozet olarak görünür
  await expect(card(page, 'BTCUSDT').locator('.badge', { hasText: 'Breakout' })).toBeVisible();
  const db = await pollIDB(page, d => d && d.length === 3, 'IndexedDB\'ye taşındı');
  expect(db).toEqual(F2);
  expect(JSON.parse(await lsGet(page, 'tradelog_v3'))).toEqual(F2);  // silinmez
  await expect(page.locator('#stat-total')).toHaveText('3 (1⏳)');
  expect(errors.page).toEqual([]);
});
