// A2-08 (Kart 9) — Eski veri uyumluluğu (OFİS-KURALLARI kural 3; TEST-LISTESI §4.4 TR-250…254).
//
// Fikstürler tests/tools/altin-veri-uret.mjs ile ESKİ SÜRÜMLERİN KENDİSİNDE gerçek kullanıcı akışlarıyla üretildi
// (tarayıcının localStorage + IndexedDB dökümü, taklit buluttaki belgeler, o sürümde ekranda ölçülen değerler):
//   main-8e2fdd9.json        — bugünkü canlı sürüm; baştan girişli kullanıcı (oturum açık)
//   pre-hotfix-f4c0e58.json  — acil düzeltme öncesi; tradelog_v3 (localStorage dönemi) göçü + girişsiz kullanım +
//                              giriş + ESKİ çıkış (veri ve tradelog_sync_uid-A cihazda kaldı, oturum kapalı)
// Her fikstür yeni uygulamaya (dist-test) yüklenir. Ölçüm eski sürümle AYNI kodla (helpers/eski-surum.mjs → measure)
// yapılır ve eski sürümde ölçülenle birebir karşılaştırılır. Ters yön (geri dönüş): yeni uygulamanın yazdığı veri
// eski main ile açılır (tests/fixtures/legacy/main-8e2fdd9.index.html; CDN'ler yerelden, Firebase taklit).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, FIXED_NOW } from '../helpers/fixtures.mjs';
import { getTrades, answerDialogs, IMG } from '../helpers/app.mjs';
import { USER_A, USER_B, signInViaUi, signOutViaUi, tradeHash, writeLog } from '../helpers/cloud.mjs';
import {
  LEGACY_DIR, seedStorage, dumpStorage, measure, waitReady, settleCloud, openOldMain, editNoteUi,
  addTradeUi, addPositionUi, partialCloseUi, fullCloseUi, typeDraftUi, setCompactUi, gotoTab,
} from '../helpers/eski-surum.mjs';

const load = f => JSON.parse(fs.readFileSync(path.join(LEGACY_DIR, f), 'utf8'));
const FIXTURE_FILES = { main: 'main-8e2fdd9.json', pre: 'pre-hotfix-f4c0e58.json' };
const UID = USER_A.uid;
const SYNC_KEY = `tradelog_sync_${UID}`;

// Yeni uygulamanın eklemesi BEKLENEN anahtarlar (Kart 6 G-17 / G-15, Kart 7a A2-18)
const EXPECTED_NEW_KEY = k => /^tradelog_fit_/.test(k) || k === 'tradelog_v3_bozuk' || k === 'tradelog_fscache_owner';

const byId = list => [...list].sort((a, b) => a.id - b.id);

/** Fikstürü yeni uygulamaya yükler: önce depo (uygulama kodu çalışmadan), sonra uygulama. */
async function openWithFixture(page, fx) {
  await seedStorage(page, fx);
  await page.goto('./');
  await waitReady(page);
  if (fx.cloud.user) {
    await expect.poll(() => page.evaluate(() => cloud.status), { message: 'oturum açık: ilk senkron' }).toBe('ok');
    await settleCloud(page);
  }
}

/** Gönderim zamanlayıcısı (1.2 sn) dahil her şey duruldu: bir süre bekleyip yeniden durulmayı doğrular. */
async function quiet(page, signedIn) {
  await page.waitForTimeout(1600);
  if (signedIn) await settleCloud(page);
}

/** Bütün yerel işlemler buluta gönderilmiş (senkron haritası = yerel hash) ve bulut durgun. */
async function waitAllSynced(page) {
  await expect.poll(async () => {
    const { ts, map, fit } = await page.evaluate(uid => ({
      ts: JSON.parse(JSON.stringify(trades)),
      map: JSON.parse(localStorage.getItem('tradelog_sync_' + uid) || '{}'),
      fit: JSON.parse(localStorage.getItem('tradelog_fit_' + uid) || '{}'),
    }), UID);
    // G-17: küçültülmüş kopyası gönderilen işlem fit haritasıyla eşleşir
    return ts.every(t => { const id = String(t.id), h = tradeHash(t); return map[id] === h || (!!fit[id] && fit[id].c === map[id] && fit[id].l === h); });
  }, { message: 'hepsi gönderildi', timeout: 15_000 }).toBe(true);
  await settleCloud(page);
}

function expectMeasuredEqual(got, want) {
  expect(got.header, 'başlık istatistikleri (işlem sayısı / kazanma % / net P&L)').toEqual(want.header);
  expect(got.compact, 'kompakt mod').toEqual(want.compact);
  expect(got.cards, 'Journal kartları').toEqual(want.cards);
  expect(got.details, 'işlem detayları ve görseller').toEqual(want.details);
  expect(got.analytics, 'Analiz kartları').toEqual(want.analytics);
  expect(got.review, 'Review (son 7 gün)').toEqual(want.review);
}

for (const [name, file] of Object.entries(FIXTURE_FILES)) {
  const FX = load(file);
  const signedIn = !!FX.cloud.user;
  const ALL = FX.indexedDB.all;

  test.describe(`A2-08 eski veri: ${file}`, () => {
    // Taklit bulut, eski oturumun bulut belgeleriyle; main'de oturum açık, pre-hotfix'te kapalı (eski çıkış)
    test.use({ cloudInit: { user: FX.cloud.user, docs: FX.cloud.docs } });

    test('fikstür boyutu makul (< 2 MB) ve gerçekçi içerik', async () => {
      expect(fs.statSync(path.join(LEGACY_DIR, file)).size).toBeLessThan(2 * 1024 * 1024);
      expect(FX.indexedDB).toMatchObject({ version: 1, stores: ['trades'], keys: ['all'] });
      expect(ALL.some(t => t.entries), 'kademe').toBe(true);
      expect(ALL.some(t => t.partialExits && t.isOpen), 'kısmi çıkışlı açık işlem').toBe(true);
      expect(ALL.some(t => t.review && !t.isOpen), 'review').toBe(true);
      expect(ALL.some(t => t.screenshot) && ALL.some(t => t.closeScreenshot), 'görseller').toBe(true);
      expect(ALL.every(t => !t.screenshot || t.screenshot.startsWith('data:image/jpeg;base64,'))).toBe(true);
      expect(Object.keys(JSON.parse(FX.localStorage[SYNC_KEY])).length, 'senkron haritası').toBe(ALL.length);
      expect(FX.localStorage.tradelog_draft).toBeTruthy();
    });

    test('TR-251 açılış: bütün işlemler aynı alan değerleriyle; ekrandaki değerler eski sürümde ölçülenle birebir', async ({ page, errors }) => {
      test.setTimeout(60_000);
      await openWithFixture(page, FX);
      expect(byId(await getTrades(page)), 'bellekteki işlemler fikstürle aynı').toEqual(byId(ALL));
      expectMeasuredEqual(await measure(page), FX.expected);
      expect(errors.page).toEqual([]);
    });

    test('görseller açılır (detayda kayıtlı JPEG birebir)', async ({ page, errors }) => {
      await openWithFixture(page, FX);
      const withImg = ALL.filter(t => t.screenshot || t.closeScreenshot);
      for (const t of withImg) {
        await page.evaluate(id => showDetail(id), t.id);
        for (const [alt, src] of [['Giriş Screenshot', t.screenshot], ['Kapanış Screenshot', t.closeScreenshot]]) {
          const img = page.locator(`#modal-body img[alt="${alt}"]`);
          if (!src) { await expect(img).toHaveCount(0); continue; }
          await expect(img).toBeVisible();
          expect(await img.getAttribute('src')).toBe(src);
          await expect.poll(() => img.evaluate(i => i.complete && i.naturalWidth > 0)).toBe(true);
        }
        await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
      }
      expect(errors.page).toEqual([]);
    });

    test('taslak geri gelir', async ({ page }) => {
      const d = JSON.parse(FX.localStorage.tradelog_draft);
      await openWithFixture(page, FX);
      await gotoTab(page, 'Ekle');
      await expect(page.locator('#draft-banner')).toContainText('Kaydedilmemiş taslak var');
      await page.locator('#draft-banner button', { hasText: 'DEVAM ET' }).click();
      await expect(page.locator('#f-symbol')).toHaveValue(d.symbol);
      await expect(page.locator('#f-entry')).toHaveValue(d.entry);
      await expect(page.locator('#f-sl')).toHaveValue(d.sl);
      await expect(page.locator('#f-note')).toHaveValue(d.note);
      await expect(page.locator('#f-date')).toHaveValue(d.date);
      await expect(page.locator(`#dir-${d.dir}`)).toHaveClass(/active/);
      for (const s of d.strategies) await expect(page.locator(`#strategy-checkboxes input[value="${s}"]`)).toBeChecked();
    });

    test('kompakt mod korunur', async ({ page }) => {
      await openWithFixture(page, FX);
      const on = FX.localStorage.tradelog_compact === '1';
      expect(await page.evaluate(() => document.body.classList.contains('compact'))).toBe(on);
      await expect(page.locator('#compact-toggle')).toHaveClass(on ? /active/ : /^(?!.*\bactive\b).*$/);
    });

    test('açılış sonrası mevcut anahtarlar silinmez, değerleri değişmez; yalnızca beklenen anahtarlar eklenir', async ({ page }) => {
      await openWithFixture(page, FX);
      await quiet(page, signedIn);
      const after = await dumpStorage(page);
      for (const [k, v] of Object.entries(FX.localStorage)) {
        expect(after.localStorage[k], `localStorage['${k}'] korunmalı`).toBe(v);
      }
      const added = Object.keys(after.localStorage).filter(k => !(k in FX.localStorage));
      expect(added.filter(k => !EXPECTED_NEW_KEY(k)), 'beklenmeyen yeni anahtar').toEqual([]);
      expect(after.indexedDB.meta).toEqual({ version: 1, stores: ['trades'] });
      expect(after.indexedDB.keys).toEqual(['all']);
      expect(after.indexedDB.all, 'IndexedDB tradelog_db/trades/all değişmemeli').toEqual(ALL);
    });

    if (signedIn) {
      test('TR-252 girişli açılış: gereksiz gönderim yok, çoğalma yok, senkron haritası aynı', async ({ page }) => {
        await openWithFixture(page, FX);
        await quiet(page, true);
        expect(await writeLog(page), 'buluta yazma olmamalı').toEqual([]);
        const ts = await getTrades(page);
        expect(new Set(ts.map(t => t.id)).size).toBe(ALL.length);
        expect(await page.evaluate(k => localStorage.getItem(k), SYNC_KEY)).toBe(FX.localStorage[SYNC_KEY]);
        // TR-253: eski sürümün haritasındaki hash'ler yeni uygulamanın tradeHash'iyle aynı
        const map = JSON.parse(FX.localStorage[SYNC_KEY]);
        for (const t of ALL) expect(map[String(t.id)], `hash ${t.symbol}`).toBe(tradeHash(t));
      });

      test('çıkış + aynı hesapla yeniden giriş: veri geri gelir, çoğalma ve gereksiz gönderim yok', async ({ page }) => {
        answerDialogs(page, ['accept', 'accept', 'accept']);
        await openWithFixture(page, FX);
        await quiet(page, true);
        await signOutViaUi(page);
        await expect.poll(() => page.evaluate(() => trades.length)).toBe(0);
        await signInViaUi(page, USER_A);
        await quiet(page, true);
        expect(byId(await getTrades(page))).toEqual(byId(ALL));
        expect((await writeLog(page)).filter(w => w.op === 'set' || w.op === 'delete'), 'yeniden girişte yazma olmamalı').toEqual([]);
        expect(JSON.parse(await page.evaluate(k => localStorage.getItem(k), SYNC_KEY))).toEqual(JSON.parse(FX.localStorage[SYNC_KEY]));
      });
    } else {
      test('TR-252 eski çıkıştan kalan veri: girişsiz görünür; aynı hesapla yeniden giriş gönderim/çoğalma yapmaz', async ({ page }) => {
        await openWithFixture(page, FX);
        await expect(page.locator('#trade-list .trade-card')).toHaveCount(ALL.length);
        await signInViaUi(page, USER_A);
        await quiet(page, true);
        const ts = await getTrades(page);
        expect(ts.length, 'çoğalma yok').toBe(ALL.length);
        expect(byId(ts)).toEqual(byId(ALL));
        expect(await writeLog(page), 'yeniden girişte yazma olmamalı').toEqual([]);
        const after = await dumpStorage(page);
        for (const [k, v] of Object.entries(FX.localStorage)) expect(after.localStorage[k], `localStorage['${k}'] korunmalı`).toBe(v);
        expect(after.indexedDB.all).toEqual(ALL);
      });
    }
  });
}

// ── Ters yön (geri dönüş senaryosu): yeni uygulamanın yazdığı veri eski main (8e2fdd9) ile açılır ──
test.describe('A2-08 geri dönüş: yeni uygulamanın verisi eski main ile', () => {
  const FX = load(FIXTURE_FILES.main);
  test.use({ cloudInit: { user: FX.cloud.user, docs: FX.cloud.docs } });

  test('yeni uygulamada değişen veri eski main\'de aynı görünür; eski main gereksiz gönderim yapmaz', async ({ page, browser, baseURL, errors }) => {
    test.setTimeout(120_000);
    // 1) Yeni uygulama: eski veriyle aç, üzerine gerçek akışlarla yaz
    await openWithFixture(page, FX);
    await addTradeUi(page, { date: '2026-12-21', market: 'Kripto', preset: 'LTC', dir: 'long', entry: 100, sl: 95, tp: 115, pos: 1000,
      strategies: ['POC'], emotion: 'Sakin', quality: 'A', plan: 'yes', note: 'yeni uygulamada eklendi', image: IMG });
    await addPositionUi(page, 'ALTIN', 2600, 600);
    await partialCloseUi(page, 'ALTIN', 2700, 800, 'yeni TP1');
    await fullCloseUi(page, 'BTC', { exit: 99000, review: { again: 'yes', exit: 'late', plan: 'partial' }, mistakes: ['Geç Çıkış'], note: 'yeni uygulamada kapatıldı' });
    await setCompactUi(page, false);
    await typeDraftUi(page, { symbol: 'YENITASLAK', entry: 7, sl: 6, strategies: ['SFP'], note: 'yeni uygulamanın taslağı' });
    await waitAllSynced(page);
    expect(errors.page).toEqual([]);
    const mNew = await measure(page);
    const dump = await dumpStorage(page);
    const docs = await page.evaluate(uid => window.__fakeCloud.dump(uid), UID);
    expect(dump.indexedDB.all.length).toBe(FX.indexedDB.all.length + 1);
    // TR-254: yeni uygulamada aynı akışla (formdan görselli açık işlem) kaydedilen nesnenin alan sırası eski main'inkiyle aynı
    const keys = t => Object.keys(t).filter(k => k !== '_u');
    const ltc = dump.indexedDB.all.find(t => t.symbol === 'LTC');
    const altinOld = FX.indexedDB.all.find(t => t.symbol === 'ALTIN');
    expect(keys(ltc)).toEqual(keys(altinOld));

    // 2) Eski main: aynı origin'de, aynı depo ve aynı bulut ile
    const { ctx, page: old, errors: oldErrors, blocked } = await openOldMain(browser, baseURL, {
      storage: { localStorage: dump.localStorage, indexedDB: { all: dump.indexedDB.all } },
      cloudInit: { user: USER_A, docs: { [UID]: docs } }, now: FIXED_NOW,
    });
    try {
      await expect.poll(() => old.evaluate(() => cloud.status)).toBe('ok');
      await settleCloud(old);
      expect(byId(await old.evaluate(() => JSON.parse(JSON.stringify(trades))))).toEqual(byId(dump.indexedDB.all));
      const mOld = await measure(old);
      expectMeasuredEqual(mOld, mNew);
      await quiet(old, true);
      expect(await old.evaluate(() => window.__fakeCloud.log()), 'eski main yeniden gönderim yapmamalı').toEqual([]);
      // Taslak eski main'de de geri gelir
      await gotoTab(old, 'Ekle');
      await expect(old.locator('#draft-banner')).toContainText('Kaydedilmemiş taslak var');
      expect(oldErrors).toEqual([]);
      expect(blocked).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});

// Geri dönüşte bilinen fark (Kart 6, G-17): bulut sınırını (950 KB) aşan görselli işlemde yeni uygulama yerel orijinali
// korur, buluta küçültülmüş kopya gönderir ve eşleşmeyi tradelog_fit_{uid} ile tutar. Eski main bu anahtarı bilmez.
// Ölçülen davranış: eski main ilk sunucu anlık görüntüsünde yerel (büyük) ile bulut (küçük) hash'lerini farklı bulur,
// _u eşit olduğu için yereli bulut kopyasıyla DEĞİŞTİRİR (görsel küçülür — eski sürümün zaten yaptığı şey); buluta yazmaz.
// (src/sync/firebase.js yorumundaki "bir kez daha gönderilir" beklentisi ölçümle doğrulanmadı; bkz. rapor.)
test.describe('A2-08 geri dönüş: büyük görselli işlem (G-17) eski main ile', () => {
  const FX = load(FIXTURE_FILES.main);
  test.use({ cloudInit: { user: FX.cloud.user, docs: FX.cloud.docs } });

  test('eski main büyük görselli işlemin yerel kopyasını buluttaki küçültülmüş kopyayla değiştirir; gönderim ve çoğalma yok', async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    await openWithFixture(page, FX);
    // Gürültülü 1280×1280 PNG → kırpma 1280 JPEG q0.75 ≈ 1 MB+ (bulut sınırı 950 KB)
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 1280;
      const x = c.getContext('2d'); const d = x.createImageData(1280, 1280);
      let s = 12345; for (let i = 0; i < d.data.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; d.data[i] = i % 4 === 3 ? 255 : (s >>> 16) & 255; }
      x.putImageData(d, 0, 0); return c.toDataURL('image/png');
    });
    // A2-33 çözüldü (playwright.config: tarayıcıya UTF-8 yerel ayarı); geçici dosya yine de os.tmpdir() altında
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tl-a208-')), 'gurultu.png');
    fs.writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
    await addTradeUi(page, { date: '2026-12-21', market: 'Kripto', preset: 'XRP', dir: 'long', entry: 2, sl: 1.9, tp: 2.3, pos: 500,
      strategies: ['SFP'], quality: 'B', plan: 'yes', note: 'büyük görsel', image: file });
    await waitAllSynced(page);
    const dump = await dumpStorage(page);
    const big = dump.indexedDB.all.find(t => t.symbol === 'XRP');
    expect(big.screenshot.length, 'yerel orijinal bulut sınırından büyük').toBeGreaterThan(950_000);
    expect(dump.localStorage[`tradelog_fit_${UID}`], 'G-17 fit haritası').toBeTruthy();
    const docs = await page.evaluate(uid => window.__fakeCloud.dump(uid), UID);

    const { ctx, page: old, errors: oldErrors } = await openOldMain(browser, baseURL, {
      storage: { localStorage: dump.localStorage, indexedDB: { all: dump.indexedDB.all } },
      cloudInit: { user: USER_A, docs: { [UID]: docs }, persist: true }, now: FIXED_NOW,
    });
    try {
      await expect.poll(() => old.evaluate(() => cloud.status)).toBe('ok');
      await quiet(old, true);
      expect(await old.evaluate(() => window.__fakeCloud.log()), 'eski main buluta yazmamalı').toEqual([]);
      const ts = await old.evaluate(() => JSON.parse(JSON.stringify(trades)));
      expect(ts.length, 'çoğalma yok').toBe(dump.indexedDB.all.length);
      const oldBig = ts.find(t => t.id === big.id);
      // Yerel kopya buluttaki küçültülmüş kopyayla aynı; görsel dışındaki bütün alanlar korunur
      expect(oldBig).toEqual(JSON.parse(docs[String(big.id)].data));
      const strip = ({ screenshot, ...r }) => r;
      expect(strip(oldBig)).toEqual(strip(big));
      expect(oldBig.screenshot.length).toBeLessThan(950_000);
      expect(oldBig.screenshot).toMatch(/^data:image\/jpeg;base64,/);
      // Diğer işlemler bayt bayt aynı
      expect(byId(ts.filter(t => t.id !== big.id))).toEqual(byId(dump.indexedDB.all.filter(t => t.id !== big.id)));
      // İkinci açılış: gönderim yok
      await old.reload();
      await waitReady(old);
      await expect.poll(() => old.evaluate(() => cloud.status)).toBe('ok');
      await quiet(old, true);
      expect(await old.evaluate(() => window.__fakeCloud.log())).toEqual([]);
      expect(oldErrors).toEqual([]);
    } finally {
      await ctx.close();
    }
  });
});

// ── Eşdeğerlik: aynı eski veri + aynı kullanıcı adımı → yeni uygulama ve eski main aynı depo durumunu üretir ──
const PRE = load(FIXTURE_FILES.pre);
const NEW_KEYS_OUT = ls => Object.fromEntries(Object.entries(ls).filter(([k]) => !EXPECTED_NEW_KEY(k)));

/** Aynı başlangıç deposu ve bulutla adımı önce yeni uygulamada, sonra eski main'de yürütür; iki tarafın dökümünü döndürür. */
async function runBoth({ page, browser, baseURL }, { storage, cloudInit, action, dialogAnswer = () => 'accept' }) {
  const newDialogs = [];
  page.on('dialog', d => { newDialogs.push(d.message()); return dialogAnswer(d.message()) === 'accept' ? d.accept() : d.dismiss(); });
  await seedStorage(page, storage);
  await page.goto('./');
  await waitReady(page);
  await action(page);
  await quiet(page, await page.evaluate(() => !!cloud.user));
  const snap = async p => ({
    storage: await dumpStorage(p),
    docs: await p.evaluate(() => ({ A: window.__fakeCloud.dump('uid-A'), B: window.__fakeCloud.dump('uid-B') })),
    log: (await p.evaluate(() => window.__fakeCloud.log())).map(w => `${w.op}:${w.uid}:${w.id}`),
  });
  const n = { ...(await snap(page)), dialogs: newDialogs };
  const o = await openOldMain(browser, baseURL, { storage, cloudInit, now: FIXED_NOW, dialogAnswer });
  try {
    await action(o.page);
    await quiet(o.page, await o.page.evaluate(() => !!cloud.user));
    expect(o.errors).toEqual([]);
    expect(o.blocked).toEqual([]);
    return { n, o: { ...(await snap(o.page)), dialogs: o.dialogs } };
  } finally {
    await o.ctx.close();
  }
}

test.describe('A2-08 eşdeğerlik (pre-hotfix verisi): yeni uygulama = eski main', () => {
  const storage = { localStorage: PRE.localStorage, indexedDB: { all: PRE.indexedDB.all } };

  test.describe('girişsiz', () => {
    const cloudInit = { user: null, docs: PRE.cloud.docs };
    test.use({ cloudInit });
    test('TR-250 eski şemalı (strategy, sayısal emotion) işlemi düzenleme: aynı nesne, aynı alan sırası', async ({ page, browser, baseURL, errors }) => {
      test.setTimeout(60_000);
      const action = p => editNoteUi(p, 'BTCUSDT', 'eski kayıt 1 — düzenlendi');
      const { n, o } = await runBoth({ page, browser, baseURL }, { storage, cloudInit, action });
      const edited = n.storage.indexedDB.all.find(t => t.symbol === 'BTCUSDT');
      expect(edited.note).toBe('eski kayıt 1 — düzenlendi');
      expect(edited.strategies, 'strategy → strategies (TR-250)').toEqual(['Breakout']);
      expect(n.storage.indexedDB.all).toEqual(o.storage.indexedDB.all);
      expect(Object.keys(edited), 'TR-254 alan sırası').toEqual(Object.keys(o.storage.indexedDB.all.find(t => t.symbol === 'BTCUSDT')));
      expect(NEW_KEYS_OUT(n.storage.localStorage)).toEqual(NEW_KEYS_OUT(o.storage.localStorage));
      expect(errors.page).toEqual([]);
    });
  });

  test.describe('başka hesapla giriş', () => {
    const cloudInit = { user: null, docs: PRE.cloud.docs };
    test.use({ cloudInit });
    test('eski çıkıştan kalan A verisiyle B hesabına giriş: aynı ayıklama, aynı depo, B\'ye sızıntı yok', async ({ page, browser, baseURL }) => {
      test.setTimeout(60_000);
      const action = async p => {
        await p.evaluate(u => window.__fakeCloud.setPopupUser(u), USER_B);
        await p.click('#sync-btn');
        await expect.poll(() => p.evaluate(() => cloud.status)).toBe('ok');
        await settleCloud(p);
      };
      // "Kaldırmadan önce JSON yedeği indirilsin mi?" → Hayır (indirme yok)
      const dialogAnswer = m => (/JSON yedeği/.test(m) ? 'dismiss' : 'accept');
      const { n, o } = await runBoth({ page, browser, baseURL }, { storage, cloudInit, action, dialogAnswer });
      expect(n.dialogs).toEqual(o.dialogs);
      expect(n.storage.indexedDB.all).toEqual(o.storage.indexedDB.all);
      expect(n.storage.indexedDB.all, 'A\'nın işlemleri B görünümünden kaldırıldı').toEqual([]);
      expect(n.docs).toEqual(o.docs);
      expect(n.docs.B, 'B bulutuna sızıntı yok').toEqual({});
      expect(n.docs.A, 'A bulutu değişmedi').toEqual(PRE.cloud.docs[UID]);
      expect(n.log).toEqual(o.log);
      expect(NEW_KEYS_OUT(n.storage.localStorage)).toEqual(NEW_KEYS_OUT(o.storage.localStorage));
      // Not: tradelog_v3 ve tradelog_sync_uid-A girdileri burada İKİ sürümde de silinir/boşaltılır (acil düzeltme
      // davranışı, 8e2fdd9). Veri A'nın bulutunda durur; A ile girince geri gelir. Kural 3 ihlali değil, bkz. rapor.
    });
  });
});

// ── Kasıtlı davranış farkı (Kart 6, G-14): IndexedDB'de boş dizi + eski tradelog_v3 dolu ──
test.describe('A2-08 kasıtlı fark G-14', () => {
  const F2 = JSON.parse(fs.readFileSync(path.join(LEGACY_DIR, '..', 'f2-legacy.json'), 'utf8'));
  const storage = { localStorage: { tradelog_v3: JSON.stringify(F2) }, indexedDB: { all: [] } };
  test.use({ cloudInit: { user: null, docs: {} } });

  test('eski main silinmiş işlemleri tradelog_v3\'ten geri getirir; yeni uygulama getirmez ve tradelog_v3\'e dokunmaz', async ({ page, browser, baseURL }) => {
    await seedStorage(page, storage);
    await page.goto('./');
    await waitReady(page);
    await quiet(page, false);
    expect(await getTrades(page)).toEqual([]);
    const after = await dumpStorage(page);
    expect(after.localStorage.tradelog_v3, 'tradelog_v3 korunur').toBe(storage.localStorage.tradelog_v3);
    expect(after.indexedDB.all).toEqual([]);
    const o = await openOldMain(browser, baseURL, { storage, cloudInit: { user: null, docs: {} }, now: FIXED_NOW });
    try {
      expect(await o.page.evaluate(() => trades.length), 'eski main (G-14 hatası): 3 işlem geri gelir').toBe(3);
    } finally {
      await o.ctx.close();
    }
  });
});

// ── TR-245 göç yolu (mağaza uygulamasının origin'i farklı → yerel depo taşınmaz): eski main'in JSON yedeği ──
test.describe('A2-08 JSON yedek: eski main → yeni uygulama', () => {
  const FX = load(FIXTURE_FILES.main);
  test.use({ cloudInit: { user: null, docs: {} } });

  test('eski main\'de indirilen JSON yedeği yeni uygulamada (boş, girişsiz) aynen geri yüklenir ve aynı görünür', async ({ page, browser, baseURL, errors }) => {
    test.setTimeout(60_000);
    const o = await openOldMain(browser, baseURL, {
      storage: { localStorage: FX.localStorage, indexedDB: { all: FX.indexedDB.all } },
      cloudInit: { user: FX.cloud.user, docs: FX.cloud.docs }, now: FIXED_NOW,
    });
    let file;
    try {
      await expect.poll(() => o.page.evaluate(() => cloud.status)).toBe('ok');
      await settleCloud(o.page);
      await o.page.click('#sync-btn');
      const [dl] = await Promise.all([o.page.waitForEvent('download'), o.page.click('#sync-menu button:has-text("JSON yedek indir")')]);
      file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tl-a208-')), 'yedek.json');
      await dl.saveAs(file);
      expect(o.errors).toEqual([]);
    } finally {
      await o.ctx.close();
    }
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(FX.indexedDB.all);

    await seedStorage(page, { localStorage: {}, indexedDB: {} });
    await page.goto('./');
    await waitReady(page);
    page.on('dialog', d => d.accept());
    await page.setInputFiles('#json-restore-input', file);
    await expect(page.locator('#toast')).toHaveText(`✓ ${FX.indexedDB.all.length} eklendi, 0 güncellendi`);
    expect(await getTrades(page)).toEqual(FX.indexedDB.all);
    // Kompakt tercihi yedeğe girmez (yeni cihazda kapalı); kart metni kompakt modda farklı olduğu için eski ölçümle
    // aynı koşulda karşılaştırmak üzere kullanıcı gibi açılır
    await setCompactUi(page, FX.localStorage.tradelog_compact === '1');
    expectMeasuredEqual(await measure(page), FX.expected);
    expect(errors.page).toEqual([]);
  });
});
