// Regresyon — Aşama 2, Kart 6: kalan veri hataları (G-14, G-15, …).
// Her test, düzeltmeden önce kalan ve sonra geçen davranışı sabitler.
// Rapor: docs/raporlar/asama2-kart6-veri-hatalari.md
import fs from 'node:fs';
import { test, expect, TODAY } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card, lsGet, waitReady,
  calcRows, fillTrade, clickSave, readIDB,
} from '../helpers/app.mjs';

import { USER_A, USER_B, signInViaUi, settleCloud, openSyncMenu, cloudStatus, dumpCloud, syncedMap, cyrb53, cloudDoc, tradeHash } from '../helpers/cloud.mjs';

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

// ── G-05 benzeri: çıkıştan sonra giriş fiyatı / pozisyon büyüklüğü değişimi ──
test.describe('Çıkış girildikten sonra f-entry / f-possize değişince P&L yeniden hesaplanır', () => {
  async function closedForm(page, change) {
    await openApp(page);
    await fillTrade(page, { symbol: 'SOL', entry: 100, pos: 1000 });
    await page.click('#status-closed');
    await page.fill('#f-exit', '105');
    expect((await calcRows(page, '#entry-calc-box'))['P&L (Long · spot)'].text).toBe('+$50.00');
    await change();
    const rows = await calcRows(page, '#entry-calc-box');
    await clickSave(page);
    await expectToast(page, '✓ Kaydedildi!');
    return { rows, t: (await getTrades(page)).find(x => x.symbol === 'SOL') };
  }

  test('long 100/1000 çıkış 105 → giriş 110 → −45.45 LOSS (önizleme ve kayıt)', async ({ page }) => {
    const { rows, t } = await closedForm(page, () => page.fill('#f-entry', '110'));
    expect(rows['Sonuç'].text).toContain('LOSS');
    expect(rows['P&L (Long · spot)'].text).toBe('$-45.45');
    expect(t).toMatchObject({ entry: 110, outcome: 'loss' });
    expectNear(t.pnl, -45.45, 'pnl');
  });

  test('long 100/1000 çıkış 105 → poz 2000 → +100 WIN', async ({ page }) => {
    const { rows, t } = await closedForm(page, () => page.fill('#f-possize', '2000'));
    expect(rows['P&L (Long · spot)'].text).toBe('+$100.00');
    expect(t).toMatchObject({ posSize: 2000, outcome: 'win', pnl: 100 });
  });

  test('kapalı işlemi düzenle: giriş 100 → 102 → KAYDET → +29.41 WIN', async ({ page }) => {
    await openApp(page, { idb: [{ ...BTC, isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: '2026-12-02' }] });
    await gotoTab(page, 'Journal');
    await card(page, 'BTC').locator('button.delete-btn', { hasText: '✏️' }).click();
    await expectToast(page, '✏️ Düzenleme modunda');
    await page.fill('#f-entry', '102');
    await clickSave(page);
    await expectToast(page, '✓ Güncellendi!');
    const t = (await getTrades(page))[0];
    expect(t.entry).toBe(102);
    expectNear(t.pnl, 29.41, 'pnl');
    expect(t.outcome).toBe('win');
  });
});

// ── A2-24 / G-37 ──
test.describe('A2-24 çevrimdışıyken yapılacak iş yoksa durum "✓ Senkronize" olmaz', () => {
  const UID = USER_A.uid;
  async function goOffline(page, context) {
    await openApp(page, { idb: F1 });
    await signInViaUi(page);
    await context.setOffline(true);
    await expect.poll(() => cloudStatus(page)).toBe('offline');
  }

  test('çevrimdışı → ⟳ Şimdi eşitle: durum offline kalır, menü uyarısı ve kırmızı nokta', async ({ page, context }) => {
    await goOffline(page, context);
    await openSyncMenu(page);
    await page.click('#sync-menu button:has-text("Şimdi eşitle")');
    // cloudPush eşzamansız; birkaç tur bekle ve durumun 'ok'a dönmediğini doğrula
    await page.waitForFunction(() => !cloud.pushing);
    await page.waitForTimeout(300);
    expect(await cloudStatus(page)).toBe('offline');
    await expect(page.locator('#sync-menu-status')).toHaveText('⚠ Çevrimdışı — bağlanınca gönderilecek');
    await expect(page.locator('#sync-btn span')).toHaveAttribute('style', /background:\s*var\(--red\)/);
  });

  test('çevrimdışıyken uzak anlık görüntü (iş yok) gelince de durum offline kalır; bağlanınca ok', async ({ page, context }) => {
    await goOffline(page, context);
    // Başka cihazdan gelen değişiklik: onSnapshot → cloudPush (gönderilecek iş yok)
    const remote = { ...F1[0], note: 'uzaktan' };
    await page.evaluate(([uid, t]) => window.__fakeCloud.remoteSet(uid, t.id, t, Date.now() + 1000), [UID, remote]);
    await expect.poll(async () => (await getTrades(page))[0].note).toBe('uzaktan');
    await page.waitForFunction(() => !cloud.pushing);
    await page.waitForTimeout(300);
    expect(await cloudStatus(page)).toBe('offline');

    await context.setOffline(false);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    expect(Object.keys(await dumpCloud(page, UID))).toHaveLength(5);
  });
});

// ── G-13: XSS ──
test.describe('G-13 kullanıcı kaynaklı alanlar kaçışlı basılır', () => {
  // Her alan için ayrı bir yük; çalışırsa window.__xss'e alan adını ekler.
  const P = k => `<img src=x onerror="(window.__xss=window.__xss||[]).push('${k}')">`;
  const A = k => `x" onerror="(window.__xss=window.__xss||[]).push('${k}')`; // öznitelikten kaçış
  const EVIL_CLOSED = {
    ...F1[2], id: 1700000999001, symbol: 'EVL' + P('symbol'), note: 'not ' + P('note'), closeNote: P('closeNote'),
    timeframe: P('timeframe'), tradeNumber: P('tradeNumber'), setupQuality: P('setupQuality'), emotion: P('emotion'),
    strategies: [P('strategy'), 'Diğer: ' + P('other')], mistakes: [P('mistake')], rr: P('rr'),
    exitDate: P('exitDate'), date: '2026-12-20', time: P('time'), outcome: 'loss', pnl: -10,
    review: { again: P('again'), exit: 'right', plan: 'yes' },
    partialExits: [{ price: P('pcPrice'), size: 10, date: '2026-12-20', pnl: -1, note: P('pcNote') }],
    entries: [{ price: 100, size: 5, date: P('entryDate') }, { price: 101, size: 5, date: '2026-12-20' }],
    screenshot: A('screenshot'), closeScreenshot: A('closeScreenshot'),
  };
  const EVIL_OPEN = {
    ...F1[0], id: 1700000999002, symbol: 'OPN' + P('symbol2'), entry: P('entry'), direction: 'long',
    strategy: P('legacyStrategy'), strategies: undefined,
  };
  const EVIL_LEGACY = { ...F2[0], id: 1700000999003, symbol: 'LEG', strategy: P('analyticsStrategy'), outcome: 'win' };

  test('Journal, detay, kısmi çıkış/kademe özeti, Analiz ve Review: hiçbir yük çalışmaz, metin aynen görünür', async ({ page, errors }) => {
    await openApp(page, { idb: [EVIL_OPEN, EVIL_CLOSED, EVIL_LEGACY] });
    await gotoTab(page, 'Journal');
    const evl = page.locator('#trade-list .trade-card').nth(1);
    await expect(evl.locator('.card-symbol')).toContainText('EVL<img src=x onerror=');
    await expect(evl.locator('.card-note')).toContainText('not <img');
    // Detay modalı
    await evl.click();
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#modal-body')).toContainText('<img src=x onerror="(window.__xss');
    await expect(page.locator('#modal-body img')).toHaveCount(2); // yalnızca iki görsel (giriş, kapanış)
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
    // Açık işlem: kademe ve kısmi çıkış özetleri
    await card(page, 'OPN').locator('button.btn-close-trade', { hasText: 'KADEME' }).click();
    await expect(page.locator('#add-position-summary')).toContainText('<img');
    await page.evaluate(() => document.getElementById('add-position-modal').classList.remove('open'));
    await card(page, 'OPN').locator('button.btn-close-trade', { hasText: 'KISMİ ÇIKIŞ' }).click();
    await expect(page.locator('#partial-close-summary')).toContainText('<img');
    await page.evaluate(() => document.getElementById('partial-close-modal').classList.remove('open'));
    // Analiz ve Review
    await gotoTab(page, 'Analiz');
    await expect(page.locator('#symbol-breakdown')).toContainText('EVL<img');
    await expect(page.locator('#strategy-breakdown')).toContainText('<img');
    await expect(page.locator('#emotion-breakdown')).toContainText('<img');
    await gotoTab(page, 'Review');
    await page.click('.filter-chip[data-period="all"]');
    await expect(page.locator('#page-review')).toContainText('En Sık Yapılan Hata');
    await expect(page.locator('#page-review')).toContainText('<img');
    expect(await page.evaluate(() => window.__xss || [])).toEqual([]);
    expect(errors.page).toEqual([]);
  });

  test('id dizesiyle gelen yük kart onclick içinde çalışmaz; kart yine açılır', async ({ page }) => {
    const id = "1);(window.__xss=window.__xss||[]).push('id');(1";
    await openApp(page, { idb: [{ ...F1[2], id, symbol: 'IDX' }] });
    await gotoTab(page, 'Journal');
    await card(page, 'IDX').click();
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#modal-title')).toContainText('IDX');
    expect(await page.evaluate(() => window.__xss || [])).toEqual([]);
  });

  test('görünüm aynı: F1 kart ve detay HTML\'i değişmez (özel karaktersiz veri)', async ({ page }) => {
    await openApp(page, { idb: F1 });
    await gotoTab(page, 'Journal');
    const html = await page.locator('#trade-list').innerHTML();
    expect(html).toMatchSnapshot('f1-journal.html');
    await card(page, 'ETH').click();
    expect(await page.locator('#modal-body').innerHTML()).toMatchSnapshot('f1-eth-detay.html');
  });
});

// ── G-17 / TR-199: bulut için küçültme yerel orijinali ezmez ──
test.describe('G-17 buluta giden kopya küçülür, yerel görsel orijinal kalır', () => {
  const UID = USER_A.uid;
  test.use({ cloudInit: { persist: true } });

  /** Sayfada ~3 MB'lık PNG data URL üretir (gürültülü; 950 KB sınırını aşar). */
  const bigPng = page => page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 800;
    const g = c.getContext('2d'); const img = g.createImageData(1000, 800);
    let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) & 255;
    for (let i = 0; i < img.data.length; i += 4) { img.data[i] = rnd(); img.data[i + 1] = rnd(); img.data[i + 2] = rnd(); img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  });
  const writesFor = async (page, id) => (await page.evaluate(() => window.__fakeCloud.log())).filter(w => w.id === String(id)).length;

  test('giriş → gönderim: bulutta ≤ 950 KB JPEG, yerelde (bellek + IndexedDB) orijinal PNG; döngü yok; yenilemede ve çıkışta yanlış alarm yok', async ({ page }) => {
    await openApp(page);
    const png = await bigPng(page);
    expect(png.length).toBeGreaterThan(950_000);
    const BIG = { ...F1[2], screenshot: png };
    await openApp(page, { idb: [BIG, F1[0]] });
    await signInViaUi(page);

    const doc = (await dumpCloud(page, UID))[String(BIG.id)];
    expect(doc).toBeTruthy();
    expect(new TextEncoder().encode(JSON.stringify(JSON.parse(doc.data))).length).toBeLessThanOrEqual(950_000);
    expect(JSON.parse(doc.data).screenshot.startsWith('data:image/jpeg')).toBe(true);
    // Yerel kopya orijinal kalır
    const local = (await getTrades(page)).find(t => t.id === BIG.id);
    expect(local.screenshot === png, 'yerel görsel orijinal').toBe(true);
    const db = await pollIDB(page, d => d && d.find(t => t.id === BIG.id)?._u, 'IndexedDB _u yazıldı');
    expect(db.find(t => t.id === BIG.id).screenshot === png, 'IndexedDB görsel orijinal').toBe(true);
    // Senkron haritası bulut dokümanının hash'ini tutar (TR-204 sözleşmesi aynı)
    expect((await syncedMap(page, UID))[BIG.id]).toBe(cyrb53(doc.data));

    // Gereksiz yeniden gönderim döngüsü yok: "Şimdi eşitle" ve bekleme sonrası yazma sayısı 1
    expect(await writesFor(page, BIG.id)).toBe(1);
    await openSyncMenu(page);
    await page.click('#sync-menu button:has-text("Şimdi eşitle")');
    await settleCloud(page);
    await page.waitForTimeout(1600);
    expect(await writesFor(page, BIG.id)).toBe(1);

    // Yenileme (oturum sürer): ilk anlık görüntü yereli bulutun küçük kopyasıyla ezmez, yeniden yazmaz
    await page.reload();
    await waitReady(page);
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await settleCloud(page);
    await page.waitForTimeout(1600);
    expect((await getTrades(page)).find(t => t.id === BIG.id).screenshot === png, 'yerel görsel orijinal').toBe(true);
    expect(await writesFor(page, BIG.id)).toBe(0); // taklidin yazma günlüğü sayfayla sıfırlanır

    // Yerel düzenleme yine gönderilir (kirli algısı çalışıyor)
    await page.evaluate(id => { trades.find(t => t.id === id).note = 'düzenlendi'; }, BIG.id);
    await page.evaluate(() => cloudSyncNow());
    await expect.poll(() => writesFor(page, BIG.id)).toBe(1);
    await settleCloud(page);
    expect((await getTrades(page)).find(t => t.id === BIG.id).screenshot === png, 'yerel görsel orijinal').toBe(true);

    // Çıkış: "gönderilmemiş değişiklik" uyarısı çıkmaz (yalnızca ilk onay)
    const dialogs = answerDialogs(page, ['accept', 'dismiss']);
    await openSyncMenu(page);
    await page.click('#sync-menu-auth');
    await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
    expect(dialogs.map(d => d.message)).toEqual(['Çıkış yapılsın mı?\nVerilerin hesabında kalır; bu cihazdaki görünüm temizlenir, tekrar girince geri gelir.']);
    expect(await lsGet(page, `tradelog_fit_${UID}`)).toBeNull();
  });
  test('çık → aynı hesapla gir: fit haritası çıkışta silinir, işlem buluttan gelir, gereksiz gönderim yok; değişiklik gönderilir', async ({ page }) => {
    await openApp(page);
    const png = await bigPng(page);
    const BIG = { ...F1[2], screenshot: png };
    await openApp(page, { idb: [BIG, F1[0]] });
    await signInViaUi(page);
    const fitKey = `tradelog_fit_${UID}`;
    const fit = JSON.parse(await lsGet(page, fitKey));
    expect(Object.keys(fit)).toEqual([String(BIG.id)]);
    const cloudData = (await dumpCloud(page, UID))[String(BIG.id)].data;

    answerDialogs(page, ['accept']);
    await openSyncMenu(page);
    await page.click('#sync-menu-auth');
    await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
    expect(await lsGet(page, fitKey)).toBeNull();
    expect(await lsGet(page, `tradelog_sync_${UID}`)).toBeNull();
    expect(await getTrades(page)).toEqual([]);

    const before = await writesFor(page, BIG.id);
    await signInViaUi(page);
    await expect.poll(async () => (await getTrades(page)).length).toBe(2);
    // İşlem buluttaki (küçültülmüş) haliyle gelir; yeniden yazılmaz, fit kaydı oluşmaz
    const back = (await getTrades(page)).find(t => t.id === BIG.id);
    expect(JSON.stringify(back) === cloudData, 'yerel = bulut kopyası').toBe(true);
    await page.evaluate(() => cloudSyncNow());
    await settleCloud(page);
    await page.waitForTimeout(1600);
    expect(await writesFor(page, BIG.id)).toBe(before);
    expect(await lsGet(page, fitKey)).toBeNull();
    expect((await syncedMap(page, UID))[BIG.id]).toBe(cyrb53(cloudData));

    // Değişiklik → tam bir gönderim
    await page.evaluate(id => { trades.find(t => t.id === id).note = 'dönüşte düzenlendi'; }, BIG.id);
    await page.evaluate(() => cloudSyncNow());
    await expect.poll(() => writesFor(page, BIG.id)).toBe(before + 1);
    await settleCloud(page);
    expect(JSON.parse((await dumpCloud(page, UID))[String(BIG.id)].data).note).toBe('dönüşte düzenlendi');
  });

  test('cloudDropForeign: başka hesaba girişte sahip hesabın fit girdileri de temizlenir', async ({ page }) => {
    await openApp(page);
    const png = await bigPng(page);
    const BIG = { ...F1[2], screenshot: png };
    await openApp(page, { idb: [BIG, F1[0]] });
    await signInViaUi(page);
    expect(Object.keys(JSON.parse(await lsGet(page, `tradelog_fit_${UID}`)))).toEqual([String(BIG.id)]);
    // Eski sürümden kalan durum gibi: A çıkış yapmadan B oturumu açılır (S5)
    answerDialogs(page, ['dismiss']);
    await page.evaluate(u => window.__fakeCloud.signInAs(u), USER_B);
    await expect.poll(async () => (await getTrades(page)).length).toBe(0);
    expect(await lsGet(page, `tradelog_fit_${UID}`)).toBeNull();
    expect(Object.keys(await syncedMap(page, UID))).toEqual([]);
    expect(Object.keys(await dumpCloud(page, USER_B.uid))).toHaveLength(0);
  });
});

// ── TR-066 (CEO kararı, Kart 6): kalandan büyük kısmi çıkış kaydedilmez ──
test.describe('TR-066 kalandan büyük kısmi çıkış', () => {
  const WARN = '#pc-size-warn';
  async function openPartial(page, trade = BTC) {
    await openApp(page, { idb: [trade] });
    await gotoTab(page, 'Journal');
    await cardBtn(page, 'BTC', 'KISMİ ÇIKIŞ').click();
    await expect(page.locator('#partial-close-modal')).toHaveClass(/open/);
  }
  const saveBtn = page => page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' });
  // İlk kısmi çıkışı yapılmış (kalan $500) işlem
  const HALF = { ...BTC, posSize: 500, originalPosSize: 1000, pnl: 50,
    partialExits: [{ price: 110, size: 500, date: '2026-12-20', pnl: 50, note: '' }] };

  test('(a) kalan $500 iken 800: kayıt yok, veri değişmez, uyarı alanın hemen altında; soru sorulmaz', async ({ page }) => {
    await openPartial(page, HALF);
    const dialogs = answerDialogs(page, []);
    await page.fill('#pc-price', '110');
    await page.fill('#pc-size', '800');
    await saveBtn(page).click();
    const warn = page.locator(WARN);
    await expect(warn).toBeVisible();
    await expect(warn).toHaveText('Kalan pozisyon $500; en fazla $500 çıkış girebilirsin.');
    // Miktar alanının hemen ardından gelen kardeş öğe
    expect(await page.evaluate(() => document.getElementById('pc-size').nextElementSibling?.id)).toBe('pc-size-warn');
    await expect(page.locator('#partial-close-modal')).toHaveClass(/open/);
    await expect(page.locator('#pc-calc')).not.toContainText('Pozisyon tamamen kapanır');
    expect(await getTrades(page)).toEqual([HALF]);
    await page.waitForTimeout(300);
    expect(await readIDB(page)).toEqual([HALF]);
    expect(dialogs).toEqual([]);
  });

  test('(a2) ilk çıkışta tüm poz $1.000 iken 1500: uyarı binlik ayırıcıyla', async ({ page }) => {
    await openPartial(page);
    await page.fill('#pc-price', '110');
    await page.fill('#pc-size', '1500');
    await expect(page.locator(WARN)).toHaveText('Kalan pozisyon $1.000; en fazla $1.000 çıkış girebilirsin.');
    await saveBtn(page).click();
    expect(await getTrades(page)).toEqual([BTC]);
  });

  test('(b) kalana eşit (500): bugünkü gibi işlem tamamen kapanır, uyarı yok', async ({ page }) => {
    await openPartial(page, HALF);
    await page.fill('#pc-price', '120');
    await page.fill('#pc-size', '500');
    await expect(page.locator(WARN)).toHaveCount(0);
    await expect(page.locator('#pc-calc')).toContainText('Pozisyon tamamen kapanır');
    await saveBtn(page).click();
    await expectToast(page, '✓ Pozisyon tamamen kapandı!');
    expect((await getTrades(page))[0]).toMatchObject({ isOpen: false, posSize: 0, pnl: 150, outcome: 'win' });
  });

  test('(c) kalandan küçük (200): bugünkü gibi kısmi çıkış', async ({ page }) => {
    await openPartial(page, HALF);
    await page.fill('#pc-price', '110');
    await page.fill('#pc-size', '200');
    await saveBtn(page).click();
    await expectToast(page, '✓ Kısmi çıkış · Kalan: $300 · Realize: +$20.00');
    expect((await getTrades(page))[0]).toMatchObject({ isOpen: true, posSize: 300, pnl: 70 });
  });

  test('(d) miktar düzeltilince uyarı kalkar ve kayıt yapılır; modal yeniden açılınca uyarı yok', async ({ page }) => {
    await openPartial(page, HALF);
    await page.fill('#pc-price', '110');
    await page.fill('#pc-size', '800');
    await saveBtn(page).click();
    await expect(page.locator(WARN)).toBeVisible();
    await page.fill('#pc-size', '300');
    await expect(page.locator(WARN)).toBeHidden();
    await saveBtn(page).click();
    await expectToast(page, '✓ Kısmi çıkış · Kalan: $200 · Realize: +$30.00');
    await cardBtn(page, 'BTC', 'KISMİ ÇIKIŞ').click();
    await expect(page.locator(WARN)).toBeHidden();
  });
});

// ── G-20 / TR-157 (CEO kararı, Kart 6): girişsiz JSON yedek ──
test.describe('G-20 girişsiz kullanıcı JSON yedeği indirir ve geri yükler', () => {
  const jpegOf = page => page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 48;
    const g = c.getContext('2d'); g.fillStyle = '#a37'; g.fillRect(0, 0, 64, 48);
    return c.toDataURL('image/jpeg', 0.75);
  });
  const withImages = jpeg => F1.map((t, i) => (i === 2 ? { ...t, screenshot: jpeg, closeScreenshot: jpeg } : i === 0 ? { ...t, screenshot: jpeg } : t));
  const download = async (page, sel) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click(sel)]);
    return { name: dl.suggestedFilename(), path: await dl.path(), text: fs.readFileSync(await dl.path(), 'utf8') };
  };

  test('indir → SIFIRLA → geri yükle: işlemler görseller dahil birebir döner; düğme yalnızca girişsizken', async ({ page }) => {
    await openApp(page);
    const SET = withImages(await jpegOf(page));
    await openApp(page, { idb: SET });
    await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
    await page.click('#backup-btn');
    await expect(page.locator('#sync-menu')).toBeVisible();
    // Yalnızca JSON düğmeleri; bulut öğeleri gizli
    await expect(page.locator('#sync-menu button:has-text("Şimdi eşitle")')).toBeHidden();
    await expect(page.locator('#sync-menu-auth')).toBeHidden();
    const f = await download(page, '#sync-menu button:has-text("JSON yedek indir")');
    expect(f.name).toBe(`tradelog-yedek-${TODAY}.json`);
    await expectToast(page, `✓ Yedek indirildi (${SET.length} işlem)`);
    expect(JSON.parse(f.text)).toEqual(SET);

    answerDialogs(page, ['accept', 'accept']);
    await page.click('button.btn-export:has-text("SIFIRLA")');
    await expectToast(page, '✓ Tüm veriler silindi');
    expect(await getTrades(page)).toEqual([]);

    await page.click('#backup-btn');
    await page.setInputFiles('#json-restore-input', f.path);
    await expectToast(page, `✓ ${SET.length} eklendi, 0 güncellendi`);
    expect(await getTrades(page)).toEqual(SET);
    await pollIDB(page, d => d && d.length === SET.length, 'IndexedDB yazıldı');
    expect(await readIDB(page)).toEqual(SET);
    await expect(page.locator('#sync-menu')).toBeHidden();
  });

  test('girişsiz yedek dosyası girişli yedekle bayt bayt aynı; girişliyken ⇅ YEDEK gizli, bulut menüsü eskisi gibi', async ({ page }) => {
    await openApp(page);
    const SET = withImages(await jpegOf(page));
    // Bulut ve senkron haritası yerelle aynı: girişte hiçbir şey gönderilmez, _u eklenmez → içerik aynı kalır
    const docs = Object.fromEntries(SET.map(t => [String(t.id), cloudDoc(t, 1)]));
    await openApp(page, { idb: SET, ls: { [`tradelog_sync_${USER_A.uid}`]: Object.fromEntries(SET.map(t => [t.id, tradeHash(t)])) } });
    await page.evaluate(d => { for (const [id, doc] of Object.entries(d)) window.__fakeCloud.remoteSet('uid-A', id, doc.data, doc.u); }, docs);

    await page.click('#backup-btn');
    const local = await download(page, '#sync-menu button:has-text("JSON yedek indir")');
    await page.mouse.click(5, 300); // dışarı tıkla → menü kapanır
    await expect(page.locator('#sync-menu')).toBeHidden();

    await signInViaUi(page);
    await expect(page.locator('#backup-btn')).toBeHidden();
    await openSyncMenu(page);
    await expect(page.locator('#sync-menu button:has-text("Şimdi eşitle")')).toBeVisible();
    await expect(page.locator('#sync-menu-auth')).toBeVisible();
    await expect(page.locator('#sync-menu-status')).toBeVisible();
    const cloudFile = await download(page, '#sync-menu button:has-text("JSON yedek indir")');
    expect(cloudFile.name).toBe(local.name);
    expect(cloudFile.text === local.text, 'iki dosya bayt bayt aynı').toBe(true);
    const a = JSON.parse(local.text), b = JSON.parse(cloudFile.text);
    a.forEach((t, i) => expect(Object.keys(t)).toEqual(Object.keys(b[i])));
  });
});
