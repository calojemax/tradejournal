// Kart 3.8 — Android emülatöründe debug APK duman testi (CDP ile WebView'a bağlanarak).
// Yapılandırma: playwright.android.config.mjs. CI: .github/workflows/android.yml → emulator-smoke işi
// (scripts/android-e2e.sh). Ana takım (playwright.config.mjs) tests/android'i yok sayar.
//
// Sıra önemli (serial): temiz açılış → işlem ekle/kapat → kapat-aç → geri tuşu.
// Girişsiz yerel mod: gerçek Firebase'e istek gitmemeli. adb modunda emülatör uçak modunda; ayrıca WebView'ın
// her dış isteği kaydedilir ve test-results/android/ag-ozeti.json'a yazılır (rapor: iş özeti).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { cihazOlustur, baglan, PAKET, YEREL } from './cihaz.mjs';
import { waitReady, getTrades, expectToast, gotoTab, card, addOpenTrade, pollIDB } from '../helpers/app.mjs';

test.describe.configure({ mode: 'serial' });

const CIKTI = path.resolve('test-results/android');
const cihaz = cihazOlustur();
const ag = [];        // dış istekler (bütün koşu boyunca)
const hatalar = [];   // konsol hataları ve sayfa hataları (bütün koşu boyunca)
const bilinen = [];   // BILINEN_GURULTU'ya uyan konsol iletileri (cihaz.mjs; denetimden düşülür, raporlanır)
const yanitlar = [];  // 4xx/5xx yanıtlar (URL'leriyle; tanı için)
const sureler = {};   // ölçümler (ms)
let oturum = null;    // { browser, page }

async function yenidenBaglan() {
  if (oturum) await oturum.browser.close().catch(() => {});
  oturum = await baglan(cihaz, { ag, hatalar, bilinen, yanitlar });
  return oturum.page;
}

async function goruntu(page, ad) {
  fs.mkdirSync(CIKTI, { recursive: true });
  // Cihaz görüntüsü (sistem çubukları dahil) + WebView görüntüsü
  try { cihaz.ekranGoruntusu(path.join(CIKTI, `${ad}-cihaz.png`)); } catch (e) { console.log(`screencap: ${e.message}`); }
  await page.screenshot({ path: path.join(CIKTI, `${ad}-webview.png`), timeout: 15_000 }).catch(e => console.log(`screenshot: ${e.message}`));
}

test.beforeAll(async () => {
  fs.mkdirSync(CIKTI, { recursive: true });
  await cihaz.kapat();
  await cihaz.temizle();   // pm clear: temiz kurulum gibi (yerel depo boş)
});

test.afterAll(async () => {
  if (oturum) await oturum.browser.close().catch(() => {});
  const ozet = {
    mod: YEREL ? 'yerel (Chromium, CDP)' : `adb (${PAKET})`,
    sureler,
    disIstekSayisi: ag.length,
    disIstekler: ag,
    firebaseIstekleri: ag.filter(r => /googleapis\.com|firebase|gstatic\.com|google\.com/.test(r.url)),
    hatalar,
    bilinenGurultu: bilinen,
    hataliYanitlar: yanitlar,
  };
  fs.writeFileSync(path.join(CIKTI, 'ag-ozeti.json'), JSON.stringify(ozet, null, 2));
  await cihaz.bitir();
});

test('A-01 temiz açılış: uygulama açılıyor, yerel kabuk, girişsiz, konsol hatası yok, "Ekrandan Al" yok', async () => {
  const t0 = Date.now();
  const { acilisMs } = await cihaz.ac();
  sureler.sogukAcilis_amStart = acilisMs;
  const page = await yenidenBaglan();
  sureler.cdpBaglanti = Date.now() - t0;
  // İlk yüklemedeki hatalar bağlantıdan önce olmuş olabilir: dinleyiciler kuruluyken bir kez yeniden yükle.
  await page.reload();
  await waitReady(page);
  sureler.yenidenYuklemeHazir = Date.now() - t0;

  if (!YEREL) {
    const kabuk = await page.evaluate(() => ({
      native: !!(window.Capacitor && window.Capacitor.isNativePlatform()),
      platform: window.Capacitor && window.Capacitor.getPlatform(),
      dataPlatform: document.documentElement.dataset.platform,
      eklentiler: ['App', 'Camera', 'Filesystem', 'Share'].filter(p => window.Capacitor.isPluginAvailable(p)),
      ua: navigator.userAgent,
    }));
    console.log(`WebView: ${kabuk.ua}`);
    expect(kabuk).toMatchObject({ native: true, platform: 'android', dataPlatform: 'android', eklentiler: ['App', 'Camera', 'Filesystem', 'Share'] });
  }
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await expect(page.locator('#stat-total')).toHaveText('0');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(10, 10, 15)');

  // A3-05: yerel kabukta "Ekrandan Al" (getDisplayMedia) gösterilmez. Dokunmatik cihazda araç çubuğu da yok.
  await gotoTab(page, '+ Ekle');
  await expect(page.locator('#f-entry')).toBeVisible();
  if (!YEREL) {
    await expect(page.locator('button.shot-btn', { hasText: 'Ekrandan Al' })).toHaveCount(0);
  }
  await goruntu(page, '01-acilis');
  expect(hatalar, `konsol/sayfa hatası olmamalı (4xx/5xx yanıtlar: ${JSON.stringify(yanitlar)})`).toEqual([]);
});

test('A-02 girişsiz işlem ekle → TAM KAPAT', async () => {
  const page = oturum.page;
  await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, tp: 110, pos: 1000 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);

  await gotoTab(page, 'Journal');
  await card(page, 'BTC').locator('button.btn-close-trade', { hasText: 'TAM KAPAT' }).click();
  await page.fill('#cf-exit', '105');
  await page.click('#btn-confirm-close');
  await expectToast(page, '✓ Pozisyon kapatıldı!');
  const db = await pollIDB(page, d => d && d[0].isOpen === false);
  expect(db[0]).toMatchObject({ symbol: 'BTC', isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105 });
  await expect(page.locator('#stat-pnl')).toHaveText('+$50');
  for (const t of ['Analiz', 'Review', 'Journal']) await gotoTab(page, t);
  await goruntu(page, '02-islem-kapatildi');
  expect(hatalar).toEqual([]);
});

test('A-03 uygulamayı kapat-aç: kayıt yerinde (IndexedDB kalıcı)', async () => {
  const once = await getTrades(oturum.page);
  await oturum.browser.close().catch(() => {});
  oturum = null;
  await cihaz.kapat();     // adb: am force-stop (süreç tamamen öldürülür)
  const t0 = Date.now();
  const { acilisMs } = await cihaz.ac();
  sureler.ikinciAcilis_amStart = acilisMs;
  const page = await yenidenBaglan();
  await waitReady(page);
  sureler.ikinciAcilisHazir = Date.now() - t0;
  expect(await getTrades(page)).toEqual(once);
  await expect(page.locator('#stat-total')).toHaveText('1');
  await expect(page.locator('#stat-pnl')).toHaveText('+$50');
  await gotoTab(page, 'Journal');
  await expect(card(page, 'BTC')).toBeVisible();
  await goruntu(page, '03-kapat-ac');
  expect(hatalar).toEqual([]);
});

test('A-04 donanım geri tuşu (keyevent 4): modal kapanır, uygulama kalır; boşta arka plana alınır (TR-243)', async () => {
  test.skip(YEREL, 'yerel modda donanım geri tuşu yok (yalnızca emülatörde)');
  const page = oturum.page;
  await gotoTab(page, 'Journal');
  // Açık klavye ilk geri basışını yutar: odaktaki alanı bırak (modal kapanışını ölçüyoruz, klavyeyi değil).
  await page.evaluate(() => { window.__sicakIsaret = 'ayni-surec'; document.activeElement && document.activeElement.blur(); });

  await card(page, 'BTC').click();
  await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
  await goruntu(page, '04a-modal-acik');
  await cihaz.geri();
  await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
  expect(cihaz.onPlandaki(), 'modal kapandıktan sonra uygulama ön planda kalmalı').toBe(PAKET);
  await goruntu(page, '04b-geri-sonrasi');

  // Açık bir şey yokken geri → App.minimizeApp: arka plana geçer, süreç ve sayfa durumu korunur
  await cihaz.geri();
  await expect.poll(() => cihaz.onPlandaki(), { timeout: 10_000, message: 'uygulama arka plana geçmeli' }).not.toBe(PAKET);
  await cihaz.ac();   // singleTask: mevcut etkinlik öne gelir
  await expect.poll(() => cihaz.onPlandaki(), { timeout: 10_000 }).toBe(PAKET);
  expect(await page.evaluate(() => window.__sicakIsaret), 'soğuk açılış olmamalı (aynı sayfa)').toBe('ayni-surec');
  await goruntu(page, '04c-geri-donus');
  expect(hatalar).toEqual([]);
});

test('A-05 ağ: girişsiz kullanımda dış sunucuya (Firebase dahil) istek yok', async () => {
  // Bilgi amaçlı ayrıntı afterAll'da ag-ozeti.json'a yazılır.
  expect(ag.map(r => `${r.yontem} ${r.url} (${r.sonuc})`), 'girişsiz modda dış istek olmamalı').toEqual([]);
});
