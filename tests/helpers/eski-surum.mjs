// A2-08 (Kart 9) — Eski veri uyumluluğu: eski sürümü (tek dosya index.html) tarayıcıda açma, depolamayı
// tohumlama/dökme, gerçek kullanıcı akışları ve "ölçüm" (ekranda görünen değerlerin anlık görüntüsü).
// Hem altın veri üretici (tests/tools/altin-veri-uret.mjs) hem tests/regression/uyumluluk.spec.mjs kullanır;
// böylece eski sürümde ölçülen değerler ile yeni uygulamada ölçülen değerler AYNI kodla okunur.
//
// Eski sürüm (main 8e2fdd9 / f4c0e58) dış bağımlılıkları CDN'den yükler. Burada hepsi yerelden karşılanır:
//   cdnjs Cropper → node_modules'taki aynı sürüm (1.6.1)
//   cdnjs SheetJS 0.18.5 → tests/fixtures/legacy/xlsx-0.18.5.full.min.js (Kart 11 — A2-29: uygulama 0.20.3'e
//     geçti; eski sürümün yüklediği 0.18.5 dosyası npm paketinin dist/ kopyası olarak fikstürde saklanıyor)
//   gstatic firebase-*-compat.js → boş betik; window.firebase'i addInitScript ile cloud-fake.js kurar
//   Google Fonts → boş CSS
// Gerçek Firebase'e ya da başka bir dış adrese hiçbir istek gitmez (OFİS-KURALLARI kural 2).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..', '..');
export const LEGACY_DIR = path.join(here, '..', 'fixtures', 'legacy');
export const FAKE_CLOUD_JS = fs.readFileSync(path.join(here, 'cloud-fake.js'), 'utf8');

const CDN = [
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/cropperjs\/1\.6\.1\/cropper\.min\.js/, file: 'node_modules/cropperjs/dist/cropper.min.js', type: 'text/javascript' },
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/cropperjs\/1\.6\.1\/cropper\.min\.css/, file: 'node_modules/cropperjs/dist/cropper.min.css', type: 'text/css' },
  { re: /cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\/0\.18\.5\/xlsx\.full\.min\.js/, file: 'tests/fixtures/legacy/xlsx-0.18.5.full.min.js', type: 'text/javascript' },
];

/** Eski sürümün dış isteklerini yerelden karşılar; listede olmayan her dış istek kesilir ve `blocked`a yazılır. */
export async function routeLegacyCdn(target, appOrigin, blocked = []) {
  await target.route(url => url.origin !== appOrigin, route => {
    const url = route.request().url();
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    const c = CDN.find(x => x.re.test(url));
    if (c) return route.fulfill({ status: 200, contentType: c.type, body: fs.readFileSync(path.join(ROOT, c.file)) });
    if (/www\.gstatic\.com\/firebasejs\/10\.12\.2\/firebase-(app|auth|firestore)-compat\.js/.test(url)) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: '/* taklit: window.firebase cloud-fake.js ile kuruldu */' });
    }
    blocked.push(url);
    return route.abort('blockedbyclient');
  });
  return blocked;
}

/** Taklit bulutu sayfa betiklerinden önce kurar (eski ve yeni sürüm için aynı). */
export async function installFakeCloud(target, init) {
  if (init) await target.addInitScript(i => { window.__FAKE_CLOUD_INIT__ = i; }, init);
  await target.addInitScript({ content: FAKE_CLOUD_JS });
}

// Test altyapısının kendi anahtarları (cloud-fake.js): döküme girmez, karşılaştırmada yok sayılır.
export const isHarnessKey = k => k.startsWith('__fake');

/**
 * Uygulama kodu ÇALIŞMADAN depolamayı tohumlar: aynı origin'de uygulama olmayan bir adrese (404 sayfası)
 * gidilir, localStorage temizlenip yazılır, IndexedDB tradelog_db/trades yazılır. Ardından `appUrl` açılır.
 *   fx.localStorage: { anahtar: dize }      fx.indexedDB.all: dizi | undefined (anahtar yok)
 */
export async function seedStorage(page, fx, { seedUrl = './__tohum__' } = {}) {
  await page.goto(seedUrl);
  await page.evaluate(async ({ ls, all, hasAll }) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    await new Promise((resolve, reject) => {
      const del = indexedDB.deleteDatabase('tradelog_db');
      del.onsuccess = del.onerror = del.onblocked = () => {
        const req = indexedDB.open('tradelog_db', 1);
        req.onupgradeneeded = e => { e.target.result.createObjectStore('trades'); };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['trades'], 'readwrite');
          if (hasAll) tx.objectStore('trades').put(all, 'all');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      };
    });
  }, { ls: fx.localStorage, all: fx.indexedDB.all ?? null, hasAll: fx.indexedDB.all !== undefined });
}

/** localStorage (test anahtarları hariç) + IndexedDB tradelog_db dökümü. */
export async function dumpStorage(page) {
  return page.evaluate(async () => {
    const ls = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith('__fake')) ls[k] = localStorage.getItem(k);
    }
    const sorted = Object.fromEntries(Object.keys(ls).sort().map(k => [k, ls[k]]));
    const idb = await new Promise((resolve, reject) => {
      const req = indexedDB.open('tradelog_db');
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const meta = { version: db.version, stores: [...db.objectStoreNames] };
        if (!meta.stores.includes('trades')) { db.close(); return resolve({ meta, keys: [], all: undefined }); }
        const st = db.transaction(['trades'], 'readonly').objectStore('trades');
        const kq = st.getAllKeys();
        kq.onsuccess = () => {
          const g = st.get('all');
          g.onsuccess = () => { db.close(); resolve({ meta, keys: kq.result, all: g.result }); };
          g.onerror = () => reject(g.error);
        };
      };
    });
    return { localStorage: sorted, indexedDB: idb };
  });
}

export async function waitReady(page) {
  await page.waitForFunction(() => {
    const l = document.getElementById('trade-list');
    return l && l.innerHTML.trim() !== '';
  });
}

/** Bulut duruldu: yankılar teslim edildi, gönderim/zamanlayıcı yok, durum ok. */
export async function settleCloud(page) {
  await page.waitForFunction(() => window.__fakeCloud.pendingEchoes === 0 && !cloud.pushing && cloud.status === 'ok');
}

export const gotoTab = (page, name) => page.locator('.tabs .tab', { hasText: name }).click();

/** Journal kartı: .card-symbol metni tam olarak sembolle (ve varsa ' #n') başlar. */
export function cardOf(page, symbol) {
  const esc = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page.locator('#trade-list .trade-card').filter({ has: page.locator('.card-symbol', { hasText: new RegExp(`^${esc}(\\s|$)`) }) });
}
const cardBtn = (page, sym, label) => cardOf(page, sym).locator('button.btn-close-trade', { hasText: label });

async function expectToast(page, re) {
  await expect(page.locator('#toast')).toHaveText(re);
}

/** Kırpma modalında ✓ UYGULA (dosya önceden seçildi). */
async function applyCrop(page) {
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => typeof cropperInstance !== 'undefined' && cropperInstance && cropperInstance.ready, null, { timeout: 20_000 });
  await page.locator('#crop-modal button', { hasText: 'UYGULA' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();
}

/** Ön ayarlı pazarda "Diğer..." seçilir; ön ayarsız pazarda (Forex, Hisse, Endeks) seçim kutusu gizlidir. */
async function fillCustomSymbol(page, symbol) {
  if (await page.locator('#f-symbol-select').isVisible()) await page.selectOption('#f-symbol-select', '__other__');
  await page.fill('#f-symbol', symbol);
}

/**
 * + Ekle formundan işlem ekler (gerçek kullanıcı akışı).
 * t: { date, market, preset | symbol, dir, entry, sl, tp, pos, tf, tradeNumber, strategies[], quality, plan,
 *      emotion, note, image, closed: { exit, exitDate, review:{again,exit,plan}, mistakes[], image } }
 */
export async function addTradeUi(page, t) {
  await gotoTab(page, 'Ekle');
  if (t.market) await page.selectOption('#f-market', t.market);
  if (t.preset) await page.selectOption('#f-symbol-select', t.preset);
  else await fillCustomSymbol(page, t.symbol);
  if (t.date) await page.fill('#f-date', t.date);
  if (t.tradeNumber) await page.fill('#f-trade-number', String(t.tradeNumber));
  if (t.tf) await page.selectOption('#f-tf', t.tf);
  await page.click(t.dir === 'short' ? '#dir-short' : '#dir-long');
  if (t.entry != null) await page.fill('#f-entry', String(t.entry));
  if (t.sl != null) await page.fill('#f-sl', String(t.sl));
  if (t.tp != null) await page.fill('#f-tp', String(t.tp));
  if (t.pos != null) await page.fill('#f-possize', String(t.pos));
  for (const s of t.strategies || []) await page.check(`#strategy-checkboxes input[value="${s}"]`);
  if (t.emotion) await page.selectOption('#f-emotion', t.emotion);
  if (t.quality) await page.selectOption('#f-quality', t.quality);
  if (t.plan) await page.click(`#plan-${t.plan}`);
  if (t.note) await page.fill('#f-note', t.note);
  if (t.image) { await page.setInputFiles('#f-screenshot', t.image); await applyCrop(page); }
  if (t.closed) {
    const c = t.closed;
    await page.click('#status-closed');
    await page.fill('#f-exit', String(c.exit));
    if (c.exitDate) await page.fill('#f-exit-date', c.exitDate);
    for (const [k, v] of Object.entries(c.review || {})) await page.click(`#irq-${k}-${v}`);
    for (const m of c.mistakes || []) await page.click(`#inline-mistake-list .mistake-item[data-val="${m}"]`);
    if (c.note) await page.fill('#icf-note', c.note).catch(() => {});
    if (c.image) {
      await page.setInputFiles('#icf-screenshot', c.image);
      await expect(page.locator('#inline-close-screenshot-preview')).toBeVisible();
    }
    await page.click('button.btn-submit');
  } else {
    await page.click('button.btn-submit');
    await expect(page.locator('#checklist-modal')).toHaveClass(/open/);
    for (const k of ['plan', 'sl', 'quality']) await page.click(`#checklist-items .mistake-item[data-check="${k}"]`);
    await page.click('#checklist-confirm-btn');
  }
  await expectToast(page, /kaydedildi|eklendi/i);
}

export async function addPositionUi(page, sym, price, size) {
  await gotoTab(page, 'Journal');
  await cardBtn(page, sym, 'KADEME').click();
  await page.fill('#ap-price', String(price));
  await page.fill('#ap-size', String(size));
  await page.locator('#add-position-modal button', { hasText: 'KADEME EKLE' }).click();
  await expectToast(page, '✓ Kademe eklendi!');
}

export async function partialCloseUi(page, sym, price, size, note) {
  await gotoTab(page, 'Journal');
  await cardBtn(page, sym, 'KISMİ ÇIKIŞ').click();
  await page.fill('#pc-price', String(price));
  await page.fill('#pc-size', String(size));
  if (note) await page.fill('#pc-note', note);
  await page.locator('#partial-close-modal button', { hasText: 'KISMİ ÇIKIŞ KAYDET' }).click();
  await expectToast(page, /Kısmi çıkış|tamamen kapandı/);
}

/** TAM KAPAT formu: c = { exit, date, review:{again,exit,plan}, mistakes[], note, image } */
export async function fullCloseUi(page, sym, c) {
  await gotoTab(page, 'Journal');
  await cardBtn(page, sym, 'TAM KAPAT').click();
  await expect(page.locator('#close-form')).toBeVisible();
  await page.fill('#cf-exit', String(c.exit));
  if (c.date) await page.fill('#cf-date', c.date);
  for (const [k, v] of Object.entries(c.review || {})) await page.click(`#rq-${k}-${v}`);
  for (const m of c.mistakes || []) await page.click(`#mistake-list .mistake-item[data-val="${m}"]`);
  if (c.note) await page.fill('#cf-note', c.note);
  if (c.image) {
    await page.setInputFiles('#cf-screenshot', c.image);
    await applyCrop(page);
    await expect(page.locator('#close-screenshot-preview')).toBeVisible();
  }
  await page.click('#btn-confirm-close');
  await expectToast(page, '✓ Pozisyon kapatıldı!');
  await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
}

/** Kaydedilmeyen taslak: d = { symbol, entry, sl, note, dir, strategies[] } (input olayları saveDraft'ı tetikler). */
export async function typeDraftUi(page, d) {
  await gotoTab(page, 'Ekle');
  await fillCustomSymbol(page, d.symbol);
  if (d.dir === 'short') await page.click('#dir-short');
  if (d.entry != null) await page.fill('#f-entry', String(d.entry));
  if (d.sl != null) await page.fill('#f-sl', String(d.sl));
  for (const s of d.strategies || []) await page.check(`#strategy-checkboxes input[value="${s}"]`);
  await page.fill('#f-note', d.note);
  await page.locator('#f-note').blur();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tradelog_draft'))).toContain(d.note);
}

export async function setCompactUi(page, on) {
  await gotoTab(page, 'Journal');
  const isOn = await page.evaluate(() => document.body.classList.contains('compact'));
  if (isOn !== on) await page.click('#compact-toggle');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tradelog_compact'))).toBe(on ? '1' : '0');
}

export async function signInUi(page, user) {
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), user);
  await page.click('#sync-btn');
  await expect.poll(() => page.evaluate(() => cloud.status)).toBe('ok');
  await settleCloud(page);
}

/** Menü → Çıkış yap (onay diyaloğunu çağıran taraf kabul eder). */
export async function signOutUi(page) {
  if (await page.locator('#sync-menu').isHidden()) await page.click('#sync-btn');
  await page.click('#sync-menu-auth');
  await expect.poll(() => page.evaluate(() => cloud.user)).toBeNull();
}

/**
 * Ölçüm: kullanıcının gördüğü değerler. Eski ve yeni sürümde aynı kodla okunur.
 *  header (işlem sayısı / kazanma % / net P&L), Journal kart metinleri (id sırasıyla), kompakt durum,
 *  her işlemin detay modalı metni ve görsellerinin açılıp açılmadığı, Analiz kartları, Review (7 gün) metni.
 */
export async function measure(page) {
  const out = {};
  out.header = await page.evaluate(() => ({
    total: document.getElementById('stat-total').textContent.trim(),
    wr: document.getElementById('stat-wr').textContent.trim(),
    pnl: document.getElementById('stat-pnl').textContent.trim(),
  }));
  await gotoTab(page, 'Journal');
  out.compact = await page.evaluate(() => ({
    body: document.body.classList.contains('compact'),
    button: !!document.getElementById('compact-toggle')?.classList.contains('active'),
  }));
  out.cards = await page.locator('#trade-list .trade-card').evaluateAll(cs => cs.map(c => c.innerText.replace(/\s+/g, ' ').trim()));
  const ids = await page.evaluate(() => trades.map(t => t.id));
  out.details = {};
  for (const id of ids) {
    await page.evaluate(id => showDetail(id), id);
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    const imgs = page.locator('#modal-body img');
    const n = await imgs.count();
    for (let i = 0; i < n; i++) {
      await expect.poll(() => imgs.nth(i).evaluate(im => im.complete && im.naturalWidth > 0), { message: `görsel açılmalı (işlem ${id})` }).toBe(true);
    }
    out.details[id] = await page.evaluate(() => ({
      title: document.getElementById('modal-title').innerText.trim(),
      body: document.getElementById('modal-body').innerText.replace(/\s+/g, ' ').trim(),
      images: [...document.querySelectorAll('#modal-body img')].map(im => ({ alt: im.alt, w: im.naturalWidth, h: im.naturalHeight, srcLen: im.src.length })),
    }));
    await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
  }
  await gotoTab(page, 'Analiz');
  out.analytics = await page.locator('#page-analytics [id^="a-"]').evaluateAll(es =>
    Object.fromEntries(es.map(e => [e.id, e.id === 'a-wl-bar' ? e.getAttribute('style') : e.textContent.replace(/\s+/g, ' ').trim()])));
  await gotoTab(page, 'Review');
  out.review = (await page.locator('#review-content').innerText()).replace(/\s+/g, ' ').trim();
  await gotoTab(page, 'Journal');
  return out;
}

/**
 * Eski main'i (tests/fixtures/legacy/main-8e2fdd9.index.html) test sunucusunun origin'inde, AYRI bir bağlamda açar:
 * ./eski-main/ yolu eski dosyayla karşılanır, CDN'ler yerelden, Firebase taklit. Depo önce tohumlanır.
 *   storage: { localStorage, indexedDB: { all } }   cloudInit: cloud-fake.js başlangıç durumu
 * Döner: { ctx, page, errors (pageerror), blocked (kesilen dış istekler), dialogs (görülen onay metinleri) }
 */
export async function openOldMain(browser, baseURL, { storage, cloudInit, now, dialogAnswer = () => 'accept' }) {
  const ctx = await browser.newContext({ baseURL, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [], dialogs = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => { dialogs.push(d.message()); return dialogAnswer(d.message()) === 'accept' ? d.accept() : d.dismiss(); });
  await page.clock.install({ time: now });
  await installFakeCloud(page, cloudInit);
  const blocked = await routeLegacyCdn(page, new URL(baseURL).origin);
  const html = fs.readFileSync(path.join(LEGACY_DIR, 'main-8e2fdd9.index.html'));
  await page.route(u => u.pathname.endsWith('/eski-main/'), r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
  await seedStorage(page, storage, { seedUrl: './eski-main/__tohum__' });
  await page.goto('./eski-main/');
  await waitReady(page);
  // Gerçekten eski main: CDN betikli tek dosya
  await expect(page.locator('script[src*="gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"]')).toHaveCount(1);
  return { ctx, page, errors, blocked, dialogs };
}

/** Journal'da işlemi düzenleme moduna alır, notu değiştirip kaydeder (kapalı işlem: kontrol listesi yok). */
export async function editNoteUi(page, sym, note) {
  await gotoTab(page, 'Journal');
  await cardOf(page, sym).locator('button.delete-btn', { hasText: '✏️' }).click();
  await expectToast(page, '✏️ Düzenleme modunda');
  await page.fill('#f-note', note);
  await page.click('button.btn-submit');
  await expectToast(page, '✓ Güncellendi!');
}
