// Aşama 3, Kart 3.3 — yerel eklentiler (taklit Capacitor kabuğu, tests/helpers/yerel-kabuk.mjs).
//  K33-01 JSON yedek → Filesystem.writeFile (önbellek, UTF-8) + Share.share; içerik web indirmesiyle bayt bayt aynı (TR-244)
//  K33-02 Excel → Filesystem.writeFile (base64 xlsx) + Share.share; çalışma kitabı içeriği TR-151 ile aynı (TR-244)
//  K33-03 Paylaşım iptali sessiz; yazma hatası kullanıcıya bildirilir
//  K33-04 Geri yükleme yerelde standart <input type=file> ile çalışır (yakalanmaz)
//  K33-05 Görsel: galeri / kamera sonucu kırpma + encode.js akışına girer; vazgeçme sessiz
//  K33-06 Donanım geri tuşu (App backButton): sayfa → modal → kırpma → menü → arka plana al (TR-243)
// Web davranışı değişmedi: bu dosya web'i de denetler (K33-07: web'de eklenti çağrısı yok, indirme aynen).
import fs from 'node:fs';
import * as XLSX from 'xlsx';
import { test, expect, TODAY, FIXED_NOW } from '../helpers/fixtures.mjs';
import { installCloud } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, getTrades, expectToast, answerDialogs, gotoTab, card, IMG, waitReady,
} from '../helpers/app.mjs';
import { fakeNativeShellWithPlugins, nativeCalls } from '../helpers/yerel-kabuk.mjs';

const F1 = loadFixture('f1-basic.json');
const IMG_DATA_URL = 'data:image/png;base64,' + fs.readFileSync(IMG).toString('base64');

test.beforeEach(async ({ page }, info) => {
  if (info.title.startsWith('K33-07')) return;
  await page.addInitScript(fakeNativeShellWithPlugins);
});

const fireBack = (page, canGoBack = true) => page.evaluate(c => window.__fireNative('App', 'backButton', { canGoBack: c }), canGoBack);

async function openBackupMenu(page) {
  await page.click('#backup-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
}

test('K33-01 JSON yedek: önbelleğe UTF-8 yazılır, paylaşılır; içerik web indirmesiyle bayt bayt aynı', async ({ page }) => {
  // Türkçe karakter ve emoji içeren not: UTF-8 kodlaması da karşılaştırılır.
  const set = F1.map((t, i) => (i === 0 ? { ...t, note: 'Şüpheli çıkış — ğüşıöç İ 📈' } : t));
  await openApp(page, { idb: set });
  expect(await page.evaluate(() => document.documentElement.dataset.platform)).toBe('android');
  await openBackupMenu(page);
  await page.click('#sync-menu button:has-text("JSON yedek indir")');
  await expectToast(page, '✓ Yedek paylaşıldı (5 işlem)');

  const [write] = await nativeCalls(page, 'Filesystem', 'writeFile');
  expect(write.options).toMatchObject({ path: `tradelog-yedek-${TODAY}.json`, directory: 'CACHE', encoding: 'utf8' });
  expect(JSON.parse(write.options.data)).toEqual(await getTrades(page));
  const [share] = await nativeCalls(page, 'Share', 'share');
  expect(share.options.files).toEqual([`file:///data/user/0/com.calojemax.tradelog/cache/tradelog-yedek-${TODAY}.json`]);
  expect(await nativeCalls(page, 'Filesystem')).toHaveLength(1);

  // Aynı veriyle (aynı bağlam → aynı IndexedDB) web sayfası: tarayıcı indirmesi, eklenti yok.
  const web = await page.context().newPage();
  await installCloud(web, { cloud: 'fake' });
  await web.clock.install({ time: FIXED_NOW });
  await web.goto('./');
  await waitReady(web);
  expect(await web.evaluate(() => document.documentElement.hasAttribute('data-platform'))).toBe(false);
  await web.click('#backup-btn');
  const [dl] = await Promise.all([web.waitForEvent('download'), web.click('#sync-menu button:has-text("JSON yedek indir")')]);
  expect(dl.suggestedFilename()).toBe(`tradelog-yedek-${TODAY}.json`);
  const webBytes = fs.readFileSync(await dl.path());
  expect(Buffer.from(write.options.data, 'utf8').equals(webBytes)).toBe(true);
  await web.close();
});

test('K33-02 Excel: base64 xlsx önbelleğe yazılır ve paylaşılır; içerik TR-151 ile aynı', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await page.click('button.btn-export:has-text("EXCEL")');
  await expectToast(page, '✓ Excel paylaşıldı!');
  const [write] = await nativeCalls(page, 'Filesystem', 'writeFile');
  expect(write.options.path).toBe(`TradeJournal_${TODAY}.xlsx`);
  expect(write.options.directory).toBe('CACHE');
  expect(write.options.encoding).toBeUndefined(); // ikili: base64
  const wb = XLSX.read(Buffer.from(write.options.data, 'base64'), { type: 'buffer' });
  expect(wb.SheetNames).toEqual(['İşlemler', 'Özet']);
  const [header, ...rows] = XLSX.utils.sheet_to_json(wb.Sheets['İşlemler'], { header: 1, defval: null });
  expect(header).toHaveLength(29);
  expect(rows.map(r => r[header.indexOf('Sembol')])).toEqual(['BTC', 'ALTIN', 'ETH', 'SOL', 'XRP']);
  expect(rows.map(r => r[header.indexOf('P&L ($)')]).slice(1)).toEqual([25.64, 50, -20, 0]);
  const [share] = await nativeCalls(page, 'Share', 'share');
  expect(share.options.files).toEqual([`file:///data/user/0/com.calojemax.tradelog/cache/TradeJournal_${TODAY}.xlsx`]);
});

test('K33-03 paylaşım iptali sessiz bildirim; yazma hatası hata bildirimi', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await page.evaluate(() => { window.__nativeResults['Share.share'] = () => Promise.reject(new Error('Share canceled')); });
  await openBackupMenu(page);
  await page.click('#sync-menu button:has-text("JSON yedek indir")');
  await expectToast(page, 'Yedek paylaşımı iptal edildi');
  await page.evaluate(() => { window.__nativeResults['Filesystem.writeFile'] = () => Promise.reject(new Error('disk dolu')); });
  await page.click('button.btn-export:has-text("EXCEL")');
  await expectToast(page, '⚠️ Excel kaydedilemedi: disk dolu');
  expect(await nativeCalls(page, 'Share', 'share')).toHaveLength(1); // yazılamayan dosya paylaşılmaz
});

test('K33-04 geri yükleme: yerelde standart dosya seçici (input type=file) yakalanmaz', async ({ page }, info) => {
  await openApp(page);
  const file = info.outputPath('yedek.json');
  fs.writeFileSync(file, JSON.stringify(F1));
  const dialogs = answerDialogs(page, ['accept']);
  await page.setInputFiles('#json-restore-input', file);
  await expectToast(page, '✓ 5 eklendi, 0 güncellendi');
  expect(await getTrades(page)).toHaveLength(5);
  expect(dialogs).toHaveLength(1);
  expect(await nativeCalls(page, 'Camera')).toEqual([]);
});

test('K33-05 görsel: galeri ve kamera sonucu kırpma + encode akışına girer; vazgeçme sessiz', async ({ page }) => {
  await openApp(page);
  await page.evaluate(src => {
    window.__nativeResults['Camera.chooseFromGallery'] = () => ({ results: [{ type: 0, webPath: src, saved: false }] });
  }, IMG_DATA_URL);
  await gotoTab(page, '+ Ekle');
  const sheet = page.locator('#image-source-sheet');
  // Görsel alanına dokun → WebView dosya seçicisi yerine kaynak sayfası
  await page.click('#screenshot-drop-area');
  await expect(sheet).toHaveClass(/open/);
  await sheet.locator('button', { hasText: 'Galeri' }).click();
  await expect(sheet).not.toHaveClass(/open/);
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  await page.waitForFunction(() => cropperInstance && cropperInstance.ready);
  await page.locator('#crop-modal button', { hasText: 'UYGULA' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();
  const data = await page.evaluate(() => screenshotData);
  expect(data).toMatch(/^data:image\/(webp|jpeg);base64,/); // encode.js (Kart 12): WebP ya da JPEG
  const size = await page.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), data);
  expect(Math.max(...size)).toBeLessThanOrEqual(1600); // IMG_MAX_DIM; kaynak 2000×1500
  const [gallery] = await nativeCalls(page, 'Camera', 'chooseFromGallery');
  expect(gallery.options).toMatchObject({ allowMultipleSelection: false });

  // Önizleme görseline dokunmak: yalnızca yeniden kırpma, kaynak sayfası açılmaz
  await page.click('#screenshot-img');
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  await expect(sheet).not.toHaveClass(/open/);
  await page.locator('#crop-modal button', { hasText: 'İPTAL' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();

  // Kamera: kullanıcı vazgeçer → bildirim yok, kırpma açılmaz (alanın görsel dışı köşesine dokun)
  const corner = { position: { x: 6, y: 6 } };
  await page.evaluate(() => { window.__nativeResults['Camera.takePhoto'] = () => Promise.reject(new Error('No picture taken.')); });
  await page.click('#screenshot-drop-area', corner);
  await sheet.locator('button', { hasText: 'Kamera' }).click();
  await expect.poll(() => nativeCalls(page, 'Camera', 'takePhoto').then(c => c.length)).toBe(1);
  await expect(page.locator('#crop-modal')).toBeHidden();
  await expect(page.locator('#toast')).not.toHaveClass(/show/);

  // Kamera: fotoğraf çekildi → aynı kırpma akışı
  await page.evaluate(src => { window.__nativeResults['Camera.takePhoto'] = () => ({ type: 0, webPath: src, saved: false }); }, IMG_DATA_URL);
  await page.click('#screenshot-drop-area', corner);
  await sheet.locator('button', { hasText: 'Kamera' }).click();
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  const calls = await nativeCalls(page, 'Camera', 'takePhoto');
  expect(calls[1].options).toMatchObject({ saveToGallery: false, correctOrientation: true });
  await page.locator('#crop-modal button', { hasText: 'İPTAL' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();
  // Kaynak sayfasında Vazgeç: eklenti çağrılmaz
  await page.click('#screenshot-drop-area', corner);
  await sheet.locator('button', { hasText: 'Vazgeç' }).click();
  await expect(sheet).not.toHaveClass(/open/);
  expect(await nativeCalls(page, 'Camera')).toHaveLength(3);
});

test('K33-06 donanım geri tuşu: modal, kırpma, kaynak sayfası ve menü kapanır; boşta arka plana alınır', async ({ page }) => {
  await openApp(page, { idb: F1 });
  await expect.poll(() => nativeCalls(page, 'App', 'addListener').then(c => c.map(x => x.options.eventName))).toEqual(['backButton']);
  await gotoTab(page, 'Journal');
  const url = page.url();

  // İşlem detayı modalı → geri: kapanır (history.back → mevcut popstate yolu), uygulama kalır
  await card(page, 'ETH').click();
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
  await expect.poll(() => page.evaluate(() => history.state && history.state.modal)).toBe(true);
  await fireBack(page, true);
  await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
  await expect.poll(() => page.evaluate(() => history.state && history.state.modal)).toBeFalsy();
  expect(page.url()).toBe(url);

  // Geçmişte geri gidilemiyorsa (canGoBack=false) modal doğrudan kapatılır
  await card(page, 'ETH').click();
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
  await fireBack(page, false);
  await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);

  // Kırpma modalı → geri: kapanır, Cropper yok edilir
  await gotoTab(page, '+ Ekle');
  await page.setInputFiles('#f-screenshot', IMG);
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  await fireBack(page, true);
  await expect(page.locator('#crop-modal')).toBeHidden();
  expect(await page.evaluate(() => cropperInstance)).toBeNull();

  // Görsel kaynağı sayfası → geri: yalnızca sayfa kapanır
  await page.click('#screenshot-drop-area');
  await expect(page.locator('#image-source-sheet')).toHaveClass(/open/);
  await fireBack(page, true);
  await expect(page.locator('#image-source-sheet')).not.toHaveClass(/open/);

  // Yedek menüsü → geri: kapanır
  await openBackupMenu(page);
  await fireBack(page, false);
  await expect(page.locator('#sync-menu')).toBeHidden();
  expect(await nativeCalls(page, 'App', 'minimizeApp')).toEqual([]);

  // Açık bir şey yok → uygulama arka plana alınır (Android 12+ varsayılanı), çıkış yok
  await fireBack(page, false);
  await expect.poll(() => nativeCalls(page, 'App', 'minimizeApp').then(c => c.length)).toBe(1);
  expect(await nativeCalls(page, 'App', 'exitApp')).toEqual([]);
});

test('K33-07 web: eklenti yolu devrede değil, indirme ve dosya seçici aynen', async ({ page }) => {
  await openApp(page, { idb: F1 });
  expect(await page.evaluate(() => typeof window.__nativeCalls)).toBe('undefined');
  await page.click('#backup-btn');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#sync-menu button:has-text("JSON yedek indir")')]);
  expect(dl.suggestedFilename()).toBe(`tradelog-yedek-${TODAY}.json`);
  await expectToast(page, '✓ Yedek indirildi (5 işlem)');
  await gotoTab(page, '+ Ekle');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#screenshot-drop-area')]);
  expect(await chooser.element().getAttribute('id')).toBe('f-screenshot');
  await expect(page.locator('#image-source-sheet')).toHaveCount(0);
});
