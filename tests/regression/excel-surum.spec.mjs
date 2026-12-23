// Kart 11 — A2-29: SheetJS 0.18.5 → 0.20.3 yükseltmesi Excel çıktısını değiştirmiyor (TEST-LISTESI TR-158).
//
// Eski sürüm: tests/fixtures/legacy/xlsx-0.18.5.full.min.js (npm xlsx@0.18.5 dist/ kopyası; canlı main'in
// cdnjs'ten yüklediği sürüm). Yeni sürüm: uygulamanın bağımlılığı `xlsx` (vendor/xlsx-0.20.3.tgz).
//   TR-158a (node): aynı veri iki sürümle yazılır; iki dosya iki sürümle de okunur; bütün hücreler aynı.
//   TR-158b (tarayıcı): eski main (0.18.5, cdnjs yerelden) ve yeni uygulama (0.20.3) aynı F1 verisi ve aynı
//           saatle ↓ EXCEL; indirilen iki dosyanın sayfa adları, aralıkları, sütun genişlikleri ve her
//           hücrenin türü/değeri/metni aynı.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as XLSX from 'xlsx';
import { test, expect, FIXED_NOW, TODAY } from '../helpers/fixtures.mjs';
import { openApp, loadFixture } from '../helpers/app.mjs';
import { LEGACY_DIR, openOldMain } from '../helpers/eski-surum.mjs';

const F1 = loadFixture('f1-basic.json');

/** 0.18.5'i ayrı bir V8 bağlamında yükler (UMD → bağlamın XLSX globali). Dosyalar 'binary' dizeyle taşınır. */
function loadOld() {
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(LEGACY_DIR, 'xlsx-0.18.5.full.min.js'), 'utf8'), ctx);
  return ctx.XLSX;
}
const OLD = loadOld();

/** Çalışma kitabının karşılaştırılabilir dökümü: sayfa adları; her sayfa için !ref, !cols ve hücre {t,v,w}. */
function cells(lib, bin) {
  const wb = lib.read(bin, { type: 'binary' });
  const out = { names: [...wb.SheetNames], sheets: {} };
  for (const n of wb.SheetNames) {
    const ws = wb.Sheets[n];
    const c = {};
    for (const k of Object.keys(ws).filter(k => k[0] !== '!').sort()) c[k] = { t: ws[k].t, v: ws[k].v, w: ws[k].w };
    out.sheets[n] = { ref: ws['!ref'], cols: JSON.parse(JSON.stringify(ws['!cols'] || null)), cells: c };
  }
  return JSON.parse(JSON.stringify(out));   // bağlamlar arası nesneleri düz veriye çevir
}

test('TR-158a SheetJS sürümü güvenli ve iki sürümün yazdığı hücreler aynı (node)', () => {
  expect(OLD.version).toBe('0.18.5');
  // CVE-2023-30533 (≤0.19.2) ve CVE-2024-22363 (≤0.20.1) kapalı: en az 0.20.2
  const [a, b, c] = XLSX.version.split('.').map(Number);
  expect(a > 0 || b > 20 || (b === 20 && c >= 2), `xlsx ${XLSX.version} ≥ 0.20.2`).toBe(true);
  expect(XLSX.version).toBe('0.20.3');

  // Uygulamanın exportToExcel'deki çağrılarıyla aynı biçim: json_to_sheet + !cols + iki sayfa
  const data = [
    { 'Giriş Tarihi': '2026-12-20', 'Sembol': 'ÇĞİÖŞÜ çğıöşü', 'Giriş': 100, 'P&L ($)': 25.64, 'Sonuç': 'Kazanç', 'Not': '' },
    { 'Giriş Tarihi': '2026-12-19', 'Sembol': 'XRP', 'Giriş': 0.5123, 'P&L ($)': -20, 'Sonuç': 'Kayıp', 'Not': 'a, b <c> & "d"' },
    { 'Giriş Tarihi': '2026-12-18', 'Sembol': 'ALTIN', 'Giriş': 1950, 'P&L ($)': 0, 'Sonuç': 'Başabaş', 'Not': '1:2.00' },
  ];
  const summary = [{ İstatistik: 'Toplam İşlem', Değer: 3 }, { İstatistik: 'Win Rate', Değer: '33.3%' }, { İstatistik: 'Net P&L ($)', Değer: '5.64' }];
  const write = lib => {
    const wb = lib.utils.book_new();
    const ws1 = lib.utils.json_to_sheet(data);
    ws1['!cols'] = Array(24).fill({ wch: 16 });
    lib.utils.book_append_sheet(wb, ws1, 'İşlemler');
    lib.utils.book_append_sheet(wb, lib.utils.json_to_sheet(summary), 'Özet');
    return lib.write(wb, { bookType: 'xlsx', type: 'binary' });
  };
  const oldBin = write(OLD), newBin = write(XLSX);
  const ref = cells(OLD, oldBin);
  expect(ref.names).toEqual(['İşlemler', 'Özet']);
  expect(ref.sheets['İşlemler'].cells.B2).toEqual({ t: 's', v: 'ÇĞİÖŞÜ çğıöşü', w: 'ÇĞİÖŞÜ çğıöşü' });
  expect(ref.sheets['İşlemler'].cells.D2).toMatchObject({ t: 'n', v: 25.64 });
  // dört çapraz okuma da aynı döküm
  expect(cells(XLSX, newBin), 'yeni yazar, yeni okur').toEqual(ref);
  expect(cells(OLD, newBin), 'yeni yazar, eski okur').toEqual(ref);
  expect(cells(XLSX, oldBin), 'eski yazar, yeni okur').toEqual(ref);
});

test('TR-158b eski main (0.18.5) ve yeni uygulama (0.20.3) Excel çıktısı hücre hücre aynı', async ({ page, browser, baseURL }) => {
  const download = async p => {
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('button.btn-export:has-text("EXCEL")')]);
    expect(dl.suggestedFilename()).toBe(`TradeJournal_${TODAY}.xlsx`);
    return fs.readFileSync(await dl.path()).toString('binary');
  };

  // Eski canlı main: SheetJS 0.18.5 (cdnjs isteği fikstür dosyasıyla karşılanır)
  const old = await openOldMain(browser, baseURL, {
    storage: { localStorage: {}, indexedDB: { all: F1 } }, cloudInit: null, now: FIXED_NOW,
  });
  await expect.poll(() => old.page.evaluate(() => typeof XLSX !== 'undefined' && XLSX.version)).toBe('0.18.5');
  const oldBin = await download(old.page);
  expect(old.errors).toEqual([]);
  expect(old.blocked).toEqual([]);
  await old.ctx.close();

  // Yeni uygulama (fikstür saati FIXED_NOW; "Export" satırındaki tarih aynı)
  await openApp(page, { idb: F1 });
  const newBin = await download(page);

  const want = cells(OLD, oldBin);
  expect(want.names).toEqual(['İşlemler', 'Özet']);
  expect(Object.keys(want.sheets['İşlemler'].cells).length).toBeGreaterThan(29 * 5);
  expect(cells(XLSX, newBin)).toEqual(cells(XLSX, oldBin));
  expect(cells(OLD, newBin)).toEqual(want);
});
