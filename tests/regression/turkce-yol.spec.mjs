// A2-33 (Kart A2-12): Türkçe (ASCII dışı) karakterli klasör ve dosya adlarıyla dosya seçimi.
// Kök neden test altyapısındaydı: Linux'ta Chromium yolları süreç yerel ayarıyla çözer; yerel ayar C/POSIX
// iken ASCII dışı yol çevrilemez ve setInputFiles hata vermeden hiçbir dosya seçmez (change olayı yok →
// kırpma modalı açılmaz). playwright.config.mjs tarayıcıya UTF-8 yerel ayarı (LC_ALL=C.UTF-8) verir.
// Bu dosya o ayarın korunduğunu ve uygulamanın dosya adından bağımsız çalıştığını doğrular. Gerçek
// kullanıcıda (Türkçe Windows/macOS/Android klasörleri) dosya işletim sisteminin seçicisinden gelir.
import { test, expect } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, readIDB, getTrades, expectToast, gotoTab, card, answerDialogs,
  fillTrade, clickSave, passChecklist, cropAndApply, IMG,
} from '../helpers/app.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const F1 = loadFixture('f1-basic.json');

/** os.tmpdir() altında Türkçe karakterli iç içe klasör + Türkçe dosya adı. */
function turkishPath(name) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tl-ğüşıöç-')), 'Ekran Görüntüleri', 'Şubat İşlemleri ÇĞÜ');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

test('A2-33 Türkçe klasördeki görsel seçilince kırpma modalı açılır, işlem görselle kaydedilir', async ({ page }) => {
  const file = turkishPath('işlem görseli ğ ş ı.png');
  fs.copyFileSync(IMG, file);
  expect(/[^\x00-\x7f]/.test(file), 'yol ASCII dışı karakter içermeli').toBe(true);
  await openApp(page);
  await gotoTab(page, '+ Ekle');
  await cropAndApply(page, '#f-screenshot', file);
  await expect(page.locator('#screenshot-preview')).toBeVisible();
  const data = await page.evaluate(() => screenshotData);
  expect(data).toMatch(/^data:image\/webp;base64,/); // Kart 12 (A2-31)
  await fillTrade(page, { symbol: 'BTC', entry: 100 });
  await clickSave(page);
  await passChecklist(page);
  const db = await pollIDB(page, d => d && d.length === 1);
  expect(db[0].screenshot).toBe(data);
});

test('A2-33 Türkçe klasördeki görsel tam kapatma formunda da kırpılır', async ({ page }) => {
  const file = turkishPath('kapanış ğ.png');
  fs.copyFileSync(IMG, file);
  await openApp(page, { idb: [F1[0]] });
  await gotoTab(page, 'Journal');
  await card(page, F1[0].symbol).locator('button.btn-close-trade', { hasText: 'TAM KAPAT' }).click();
  await expect(page.locator('#close-form')).toBeVisible();
  await cropAndApply(page, '#cf-screenshot', file);
  await expect(page.locator('#close-screenshot-preview')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('close-screenshot-img').src)).toMatch(/^data:image\/webp;base64,/); // Kart 12
});

test('A2-33 Türkçe klasördeki JSON yedeği girişsiz geri yüklenir', async ({ page }) => {
  const file = turkishPath('tradelog yedeği ğüşıöç.json');
  fs.writeFileSync(file, JSON.stringify(F1));
  await openApp(page);
  answerDialogs(page, ['accept']);
  await page.click('#backup-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
  await page.setInputFiles('#json-restore-input', file);
  await expectToast(page, `✓ ${F1.length} eklendi, 0 güncellendi`);
  expect(await getTrades(page)).toEqual(F1);
  await pollIDB(page, d => d && d.length === F1.length);
  expect(await readIDB(page)).toEqual(F1);
});
