// Uygulamayı açma, depolamayı tohumlama/okuma ve sık kullanılan UI adımları.
import fs from 'node:fs';
import path from 'node:path';
import { expect, FIXTURES } from './fixtures.mjs';

export const loadFixture = name => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), 'utf8'));
export const IMG = path.join(FIXTURES, 'img-2000x1500.png');

/** init() bitti mi? renderTradeList init'te initStorage'dan sonra koşar; geri kalanı aynı görevde biter. */
export async function waitReady(page) {
  await page.waitForFunction(() => {
    const l = document.getElementById('trade-list');
    return l && l.innerHTML.trim() !== '';
  });
}

/**
 * Uygulamayı verilen depolama durumuyla açar.
 *  idb: işlem dizisi → IndexedDB tradelog_db/trades/'all' (null: anahtar yok)
 *  ls:  { anahtar: değer } → localStorage (string değilse JSON.stringify edilir)
 * Önce boş açar, depoyu temizleyip tohumlar, sonra yeniden yükler.
 * Kart 3.4 / A3-15: tohumlama uygulamanın ÇALIŞMADIĞI aynı origin'li bir sayfada (manifest.json) yapılır. Firebase artık
 * tembel yüklendiği için ilk açılışın bulut işi (senkron haritası, Firestore önbelleği yazımı) waitReady'den sonra da
 * sürebiliyor; uygulama açıkken temizlenirse bu yazmalar temizlikten SONRA gelip tohumu bozuyordu (ör. bayat senkron
 * haritası + boş IndexedDB → "bu cihazda silinmiş" sanılan işlemler; 7 tam koşuda 3 onbellek.spec dalgalanması).
 */
export async function openApp(page, { idb = null, ls = {} } = {}) {
  await page.goto('./');
  await waitReady(page);
  // Uygulama durur (pagehide: Firestore taklidinin sekme kilidi de bırakılır). location.replace: geçmişe yeni girdi
  // eklenmez (eskiden reload ile tek girdi vardı; geri tuşu testleri geçmiş uzunluğuna dayanabilir).
  await Promise.all([page.waitForURL(/manifest\.json$/), page.evaluate(() => { setTimeout(() => location.replace('./manifest.json'), 0); })]);
  await page.evaluate(async ({ idb, ls }) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('tradelog_db', 1);
      req.onupgradeneeded = e => { const db = e.target.result; if (!db.objectStoreNames.contains('trades')) db.createObjectStore('trades'); };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(['trades'], 'readwrite');
        const st = tx.objectStore('trades');
        if (idb === null) st.delete('all'); else st.put(idb, 'all');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, { idb, ls });
  await Promise.all([page.waitForURL(u => !/manifest\.json$/.test(u.href)), page.evaluate(() => { setTimeout(() => location.replace('./'), 0); })]);
  await waitReady(page);
}

/** IndexedDB'deki 'all' dizisini okur (uygulamanın açık bağlantısından bağımsız). */
export async function readIDB(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const req = indexedDB.open('tradelog_db', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const g = db.transaction(['trades'], 'readonly').objectStore('trades').get('all');
      g.onsuccess = () => { db.close(); resolve(g.result === undefined ? null : g.result); };
      g.onerror = () => reject(g.error);
    };
  }));
}

/** IndexedDB yazımı fire-and-forget; koşul sağlanana kadar bekler. */
export async function pollIDB(page, fn, msg) {
  await expect.poll(async () => fn(await readIDB(page)), { message: msg }).toBeTruthy();
  return readIDB(page);
}

export const getTrades = page => page.evaluate(() => JSON.parse(JSON.stringify(trades)));
export const lsGet = (page, k) => page.evaluate(k => localStorage.getItem(k), k);

export async function expectToast(page, text) {
  const t = page.locator('#toast');
  await expect(t).toHaveText(text);
  await expect(t).toHaveClass(/show/);
}

/** Dialog yanıt kuyruğu: sırayla 'accept' / 'dismiss'. Kuyruk biterse dismiss. Gelen mesajları döndürür. */
export function answerDialogs(page, answers) {
  const queue = [...answers];
  const seen = [];
  page.on('dialog', d => {
    seen.push({ type: d.type(), message: d.message() });
    const a = queue.shift();
    return a === 'accept' ? d.accept() : d.dismiss();
  });
  return seen;
}

export async function gotoTab(page, name) {
  await page.locator('.tabs .tab', { hasText: name }).click();
}

/** + Ekle formunu doldurur. symbol: Kripto ön ayarı (BTC…) ya da { custom: 'ABC' }. */
export async function fillTrade(page, { market, symbol, dir, entry, sl, tp, pos, note } = {}) {
  if (market) await page.selectOption('#f-market', market);
  if (symbol) {
    if (typeof symbol === 'string') await page.selectOption('#f-symbol-select', symbol);
    else { await page.selectOption('#f-symbol-select', '__other__'); await page.fill('#f-symbol', symbol.custom); }
  }
  if (dir === 'short') await page.click('#dir-short');
  if (entry != null) await page.fill('#f-entry', String(entry));
  if (sl != null) await page.fill('#f-sl', String(sl));
  if (tp != null) await page.fill('#f-tp', String(tp));
  if (pos != null) await page.fill('#f-possize', String(pos));
  if (note != null) await page.fill('#f-note', note);
}

export async function clickSave(page) { await page.click('button.btn-submit'); }

/** Kontrol listesinde verilen maddeleri işaretler ve DEVAM ET'e basar. */
export async function passChecklist(page, checks = ['plan', 'sl', 'quality']) {
  await expect(page.locator('#checklist-modal')).toHaveClass(/open/);
  for (const c of checks) await page.click(`#checklist-items .mistake-item[data-check="${c}"]`);
  await page.click('#checklist-confirm-btn');
}

/** Açık işlem ekle (UI üzerinden, kontrol listesi tam onaylı). */
export async function addOpenTrade(page, opts) {
  await fillTrade(page, opts);
  await clickSave(page);
  await passChecklist(page);
}

/** Journal'daki karta göre kart locator'ı (sembol metniyle). */
export function card(page, symbol) {
  return page.locator('#trade-list .trade-card', { has: page.locator('.card-symbol', { hasText: symbol }) });
}

/** Kırpma modalına görsel yükleyip ✓ UYGULA'ya basar. */
export async function cropAndApply(page, inputSel, file = IMG) {
  await page.setInputFiles(inputSel, file);
  await expect(page.locator('#crop-modal')).toBeVisible();
  await expect(page.locator('#crop-modal .cropper-container')).toBeVisible();
  await page.waitForFunction(() => typeof cropperInstance !== 'undefined' && cropperInstance && cropperInstance.ready);
  await page.locator('#crop-modal button', { hasText: 'UYGULA' }).click();
  await expect(page.locator('#crop-modal')).toBeHidden();
}

/** data URL görselinin boyutları. */
export async function imageSize(page, dataUrl) {
  return page.evaluate(src => new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = rej; i.src = src;
  }), dataUrl);
}

/** Calc kutusundaki satırları {anahtar: değer} olarak okur. */
export async function calcRows(page, boxSel) {
  return page.locator(`${boxSel} .calc-row`).evaluateAll(rows => Object.fromEntries(rows.map(r => [
    r.querySelector('.calc-key').textContent.trim(),
    { text: r.querySelector('.calc-val').textContent.trim(), cls: r.querySelector('.calc-val').className },
  ])));
}
