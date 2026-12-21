// Hotfix P&L testleri (G-01, G-03, G-04, G-05 + regresyon). COMMIT EDİLMEZ.
// Kullanım: node tests/hotfix/pnl.test.js   (sunucuyu kendisi başlatır)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const PORT = 8765 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}/index.html`;
const TOL = 0.015;

function baseTrade(over = {}) {
  return Object.assign({
    id: 1700000000000, symbol: 'TEST', date: '2026-12-01', time: '', tradeNumber: null,
    direction: 'long', timeframe: '1H', market: 'Kripto', entry: 100, sl: 95, tp: 120,
    posSize: 1000, rr: '4.00', strategies: [], emotion: null, setupQuality: null,
    planFollowed: null, note: '', screenshot: null, isOpen: true, outcome: 'open',
    pnl: null, exitPrice: null, exitDate: null, mistakes: [], closeNote: null,
    review: null, closeScreenshot: null, createdAt: '2026-12-01T10:00:00.000Z',
  }, over);
}

async function newPage(browser, seedTrades) {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // Firebase / diğer CDN'ler: boş yanıt → uygulama yerel modda açılır
  await page.route(/gstatic\.com|cdnjs\.cloudflare\.com|fonts\.googleapis|fonts\.gstatic/, r =>
    r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.addInitScript(seed => {
    window.confirm = () => true;
    if (seed && !sessionStorage.getItem('seeded')) {
      localStorage.setItem('tradelog_v3', JSON.stringify(seed));
      sessionStorage.setItem('seeded', '1');
    }
  }, seedTrades || null);
  await page.goto(BASE);
  await page.waitForFunction(() => typeof trades !== 'undefined' && document.getElementById('trade-list') !== null);
  await page.waitForTimeout(300);
  const fbUndefined = await page.evaluate(() => typeof firebase === 'undefined' && cloud.status === 'off');
  return { ctx, page, errors, fbUndefined };
}

const setVal = (page, id, v) => page.evaluate(([id, v]) => {
  const el = document.getElementById(id); el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, [id, String(v)]);
const getTrade = (page, id = 1700000000000) => page.evaluate(id => JSON.parse(JSON.stringify(trades.find(t => t.id === id))), id);

async function partial(page, price, size, id = 1700000000000) {
  await page.evaluate(id => openPartialCloseModal(id), id);
  await setVal(page, 'pc-price', price);
  await setVal(page, 'pc-size', size);
  await page.click('#partial-close-modal .btn-confirm-close');
}
async function addPos(page, price, size, id = 1700000000000) {
  await page.evaluate(id => openAddPositionModal(id), id);
  await setVal(page, 'ap-price', price);
  await setVal(page, 'ap-size', size);
  const preview = await page.textContent('#ap-calc');
  await page.click('#add-position-modal .btn-confirm-close');
  return preview;
}
async function fullClose(page, price, id = 1700000000000) {
  await page.evaluate(id => openCloseModal(id), id);
  await setVal(page, 'cf-exit', price);
  const box = await page.textContent('#close-calc-box');
  await page.click('#btn-confirm-close');
  return box;
}
async function editAndSave(page, id = 1700000000000) {
  await page.evaluate(id => editTrade({ stopPropagation() {} }, id), id);
  await page.waitForTimeout(50);
  await page.click('.btn-submit');
}
// Ekle formundan yeni kapalı işlem
async function addClosedViaForm(page, { dir, entry, pos, exit, switchDirTo }) {
  await page.evaluate(() => switchPage('add', document.querySelector('.tab')));
  await page.evaluate(() => { document.getElementById('f-market').value = 'Diğer'; onMarketChange(); });
  await setVal(page, 'f-symbol', 'FORM');
  await page.click(dir === 'long' ? '#dir-long' : '#dir-short');
  await setVal(page, 'f-entry', entry);
  await setVal(page, 'f-possize', pos);
  await page.click('#status-closed');
  await setVal(page, 'f-exit', exit);
  if (switchDirTo) await page.click(switchDirTo === 'long' ? '#dir-long' : '#dir-short');
  const box = await page.textContent('#entry-calc-box');
  await page.click('.btn-submit');
  await page.waitForTimeout(50);
  const t = await page.evaluate(() => JSON.parse(JSON.stringify(trades.find(t => t.symbol === 'FORM'))));
  return { t, box };
}

const near = (a, b) => typeof a === 'number' && Math.abs(a - b) <= TOL;
const cases = [];
const test = (id, name, fn, seed) => cases.push({ id, name, fn, seed });

// ─────────────── G-01 ───────────────
test('G-01a/TR-076', 'Long 1000@100; kısmi 500@110 (+50) → tam kapat 110 → pnl +100 WIN', async (page) => {
  await partial(page, 110, 500);
  await fullClose(page, 110);
  const t = await getTrade(page);
  return { ok: near(t.pnl, 100) && t.outcome === 'win' && t.isOpen === false, got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('G-01b', 'Long 1000@100; kısmi 400@110 (+40) → tam kapat 120 (kalan 600: +120) → pnl +160 WIN', async (page) => {
  await partial(page, 110, 400);
  await fullClose(page, 120);
  const t = await getTrade(page);
  return { ok: near(t.pnl, 160) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('G-01c', 'Long 1000@100; kısmi 500@120 (+100) → tam kapat 95 (kalan: −25) → pnl +75 WIN (önce: −25 LOSS)', async (page) => {
  await partial(page, 120, 500);
  const box = await fullClose(page, 95);
  const t = await getTrade(page);
  return { ok: near(t.pnl, 75) && t.outcome === 'win' && /WIN/.test(box), got: `pnl=${t.pnl} outcome=${t.outcome} kutu="${box.replace(/\s+/g, ' ').trim()}"` };
});
test('G-01d', 'Short 1000@100; kısmi 500@105 (−25) → tam kapat 90 (kalan: +50) → pnl +25 WIN', async (page) => {
  await partial(page, 105, 500);
  await fullClose(page, 90);
  const t = await getTrade(page);
  return { ok: near(t.pnl, 25) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { direction: 'short', sl: 110, tp: 80 });

// ─────────────── G-04 ───────────────
test('G-04a/TR-088', 'Kısmi 110/500 + 120/500 ile kapanmış (pnl 150 WIN) → düzenle → KAYDET → pnl 150 WIN', async (page) => {
  await partial(page, 110, 500);
  await partial(page, 120, 500);
  const before = await getTrade(page);
  await editAndSave(page);
  const t = await getTrade(page);
  return { ok: near(before.pnl, 150) && near(t.pnl, 150) && t.outcome === 'win' && t.partialExits.length === 2, got: `kayıt öncesi pnl=${before.pnl}; sonrası pnl=${t.pnl} outcome=${t.outcome}` };
});
test('G-04b', 'Kısmi 110/500 → tam kapat 110 → düzenle → KAYDET → pnl +100 WIN', async (page) => {
  await partial(page, 110, 500);
  await fullClose(page, 110);
  await editAndSave(page);
  const t = await getTrade(page);
  return { ok: near(t.pnl, 100) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('G-04c', 'Kısmi zarar: short 1000@100; 105/500 (−25) + 110/500 (−50) kapandı → düzenle → KAYDET → pnl −75 LOSS', async (page) => {
  await partial(page, 105, 500);
  await partial(page, 110, 500);
  await editAndSave(page);
  const t = await getTrade(page);
  return { ok: near(t.pnl, -75) && t.outcome === 'loss', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { direction: 'short', sl: 110, tp: 80 });

// ─────────────── G-05 ───────────────
test('G-05a/TR-037', 'Formda Long 100/1000 KAPALI çıkış 105 → SHORT → KAYDET → LOSS −50', async (page) => {
  const { t, box } = await addClosedViaForm(page, { dir: 'long', entry: 100, pos: 1000, exit: 105, switchDirTo: 'short' });
  return { ok: t.direction === 'short' && near(t.pnl, -50) && t.outcome === 'loss' && /LOSS/.test(box), got: `dir=${t.direction} pnl=${t.pnl} outcome=${t.outcome} kutu="${box.replace(/\s+/g, ' ').trim()}"` };
}, null);
test('G-05b', 'Formda Short 100/1000 KAPALI çıkış 105 → LONG → KAYDET → WIN +50', async (page) => {
  const { t } = await addClosedViaForm(page, { dir: 'short', entry: 100, pos: 1000, exit: 105, switchDirTo: 'long' });
  return { ok: t.direction === 'long' && near(t.pnl, 50) && t.outcome === 'win', got: `dir=${t.direction} pnl=${t.pnl} outcome=${t.outcome}` };
}, null);
test('G-05c', 'Kapalı long işlem (çıkış 105, +50) düzenle → SHORT → KAYDET → LOSS −50', async (page) => {
  await page.evaluate(id => editTrade({ stopPropagation() {} }, id), 1700000000000);
  await page.click('#dir-short');
  await page.click('.btn-submit');
  const t = await getTrade(page);
  return { ok: t.direction === 'short' && near(t.pnl, -50) && t.outcome === 'loss', got: `dir=${t.direction} pnl=${t.pnl} outcome=${t.outcome}` };
}, { isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: '2026-12-02' });

// ─────────────── G-03 ───────────────
test('G-03a/TR-056', 'Long 1000@100; kısmi 500@110 → kademe +500@90 → açık poz 1000, ort. 95, önizleme $1,000', async (page) => {
  await partial(page, 110, 500);
  const preview = await addPos(page, 90, 500);
  const t = await getTrade(page);
  await page.evaluate(id => openPartialCloseModal(id), 1700000000000);
  const summary = await page.textContent('#partial-close-summary');
  const ok = t.posSize === 1000 && near(t.entry, 95) && /Toplam Pozisyon\s*\$1,000/.test(preview) && /Kalan Poz:\s*\$1,000/.test(summary);
  return { ok, got: `posSize=${t.posSize} entry=${t.entry} originalPosSize=${t.originalPosSize} önizleme="${preview.replace(/\s+/g, ' ').trim()}" kısmiÖzet="${summary.replace(/\s+/g, ' ').trim()}"` };
});
test('G-03b', 'G-03a sonrası kısmi 500@100 → işlem AÇIK kalmalı, kalan 500; sonra tam kapat 100 → pnl ≈ 50+26.32+26.32 = 102.64 WIN', async (page) => {
  await partial(page, 110, 500);
  await addPos(page, 90, 500);
  await partial(page, 100, 500);
  const mid = await getTrade(page);
  await fullClose(page, 100);
  const t = await getTrade(page);
  const ok = mid.isOpen === true && mid.posSize === 500 && near(mid.partialExits[1].pnl, 26.32) && near(t.pnl, 102.64) && t.outcome === 'win';
  return { ok, got: `ara: isOpen=${mid.isOpen} posSize=${mid.posSize}; son: pnl=${t.pnl} outcome=${t.outcome}` };
});
test('G-03c', 'Kademe önce: 1000@100 + 1000@90 (ort 95, 2000) → kısmi 1000@105 (+105.26) → kademe 500@100 → poz 1500, ort 96.6667 → tam kapat 110 → pnl ≈ 312.16 WIN', async (page) => {
  await addPos(page, 90, 1000);
  await partial(page, 105, 1000);
  await addPos(page, 100, 500);
  const mid = await getTrade(page);
  await fullClose(page, 110);
  const t = await getTrade(page);
  const ok = mid.posSize === 1500 && near(mid.entry, 96.666667) && near(t.pnl, 312.16) && t.outcome === 'win';
  return { ok, got: `ara: posSize=${mid.posSize} entry=${mid.entry}; son: pnl=${t.pnl} outcome=${t.outcome}` };
});

// ─────────────── Regresyon ───────────────
test('R-1/TR-072', 'Basit long tam kapat 105 → +50 WIN', async (page) => {
  await fullClose(page, 105); const t = await getTrade(page);
  return { ok: near(t.pnl, 50) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('R-2/TR-071', 'Basit long zararlı kapat 97 → −30 LOSS', async (page) => {
  await fullClose(page, 97); const t = await getTrade(page);
  return { ok: near(t.pnl, -30) && t.outcome === 'loss', got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('R-3/TR-035', 'Basit short kapat 95 → +50 WIN', async (page) => {
  await fullClose(page, 95); const t = await getTrade(page);
  return { ok: near(t.pnl, 50) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { direction: 'short', sl: 110, tp: 80 });
test('R-4/TR-035', 'Basit short kapat 105 → −50 LOSS', async (page) => {
  await fullClose(page, 105); const t = await getTrade(page);
  return { ok: near(t.pnl, -50) && t.outcome === 'loss', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { direction: 'short', sl: 110, tp: 80 });
test('R-5/TR-036', 'Başabaş kapat 100 → 0 BE', async (page) => {
  await fullClose(page, 100); const t = await getTrade(page);
  return { ok: t.pnl === 0 && t.outcome === 'be', got: `pnl=${t.pnl} outcome=${t.outcome}` };
});
test('R-6/TR-077', 'posSize null açık işlemi kapat 110 → 0 BE', async (page) => {
  await fullClose(page, 110); const t = await getTrade(page);
  return { ok: t.pnl === 0 && t.outcome === 'be', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { posSize: null });
test('R-7/TR-052,055', 'Yalnızca kademe: 1000@100 + 1000@90 → entry 95, poz 2000, önizleme $2,000 → tam kapat 100 → +105.26 WIN', async (page) => {
  const preview = await addPos(page, 90, 1000);
  const mid = await getTrade(page);
  await fullClose(page, 100); const t = await getTrade(page);
  const ok = mid.entry === 95 && mid.posSize === 2000 && mid.entries.length === 2 && mid.entries[0].size === 1000 && /Toplam Pozisyon\s*\$2,000/.test(preview) && near(t.pnl, 105.26) && t.outcome === 'win';
  return { ok, got: `entry=${mid.entry} posSize=${mid.posSize} pnl=${t.pnl} outcome=${t.outcome}` };
});
test('R-8/TR-034', 'Formda long 100/1000 KAPALI çıkış 105 (yön değişmeden) → +50 WIN', async (page) => {
  const { t } = await addClosedViaForm(page, { dir: 'long', entry: 100, pos: 1000, exit: 105 });
  return { ok: near(t.pnl, 50) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, null);
test('R-9/TR-036', 'Formda short 100/1000 KAPALI çıkış 100 → 0 BE', async (page) => {
  const { t } = await addClosedViaForm(page, { dir: 'short', entry: 100, pos: 1000, exit: 100 });
  return { ok: t.pnl === 0 && t.outcome === 'be', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, null);
test('R-10/TR-061,063', 'Yalnızca kısmi çıkışlar: 110/500 (+50, açık, poz 500) + 120/500 → kapandı pnl 150 WIN', async (page) => {
  await partial(page, 110, 500);
  const mid = await getTrade(page);
  await partial(page, 120, 500);
  const t = await getTrade(page);
  const ok = mid.isOpen && mid.posSize === 500 && mid.pnl === 50 && mid.originalPosSize === 1000 && !t.isOpen && t.pnl === 150 && t.outcome === 'win' && t.posSize === 0;
  return { ok, got: `ara: posSize=${mid.posSize} pnl=${mid.pnl}; son: pnl=${t.pnl} outcome=${t.outcome}` };
});
test('R-11/TR-087', 'Kapalı basit işlemi (+50) düzenle → KAYDET → +50 WIN kalır', async (page) => {
  await editAndSave(page); const t = await getTrade(page);
  return { ok: near(t.pnl, 50) && t.outcome === 'win', got: `pnl=${t.pnl} outcome=${t.outcome}` };
}, { isOpen: false, outcome: 'win', pnl: 50, exitPrice: 105, exitDate: '2026-12-02' });

const _cases = cases; // seed: undefined → tek açık long 1000@100; null → boş; nesne → baseTrade üzerine yazılır

(async () => {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 800));
  const browser = await chromium.launch();
  let pass = 0, fail = 0;
  const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
  try {
    for (const c of _cases) {
      if (only && !only.test(c.id)) continue;
      const seed = c.seed === null ? [] : [baseTrade(c.seed || {})];
      const { ctx, page, errors, fbUndefined } = await newPage(browser, seed);
      let res;
      try { res = await c.fn(page); } catch (e) { res = { ok: false, got: 'HATA: ' + e.message.split('\n')[0] }; }
      if (!fbUndefined) res = { ok: false, got: 'Firebase yerel mod doğrulanamadı; ' + res.got };
      if (errors.length) res.got += ` | pageerror: ${errors.join('; ')}`;
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(16)} ${c.name}\n        → ${res.got}`);
      res.ok ? pass++ : fail++;
      await ctx.close();
    }
  } finally {
    await browser.close();
    srv.kill();
  }
  console.log(`\nToplam: ${pass} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
