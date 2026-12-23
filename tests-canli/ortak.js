// Canlı düzeltme testleri için ortak yardımcılar (Playwright, sahte veri; gerçek Firebase'e bağlanmaz).
// Uygulama: depo kökündeki index.html. Eski sürümler `git show <rev>:index.html` ile geçici dizine çıkarılır.
const { chromium } = require('playwright');
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TOL = 0.015;

function serve(dir) {
  const port = 9100 + Math.floor(Math.random() * 800);
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' });
  return { base: `http://127.0.0.1:${port}/index.html`, kill: () => srv.kill() };
}

// Belirli bir git sürümünün index.html'ini (vendor/ ile) geçici dizine çıkarır
function checkoutRev(rev) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-' + rev.slice(0, 7) + '-'));
  fs.writeFileSync(path.join(dir, 'index.html'), execSync(`git show ${rev}:index.html`, { cwd: ROOT, maxBuffer: 1 << 26 }));
  for (const d of ['vendor', 'icons']) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  return dir;
}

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

async function newPage(browser, base, seedTrades, opts = {}) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: opts.viewport || { width: 420, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errors.push('console: ' + m.text()); });
  await page.route(/gstatic\.com|cdnjs\.cloudflare\.com|fonts\.googleapis|fonts\.gstatic|googleapis\.com/, r =>
    r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.addInitScript(([seed, extra]) => {
    window.__confirms = [];
    window.confirm = (m) => { window.__confirms.push(m); return window.__confirmAnswer !== false; };
    if (!sessionStorage.getItem('seeded')) {
      if (seed) localStorage.setItem('tradelog_v3', JSON.stringify(seed));
      if (extra) for (const k in extra) localStorage.setItem(k, extra[k]);
      sessionStorage.setItem('seeded', '1');
    }
  }, [seedTrades || null, opts.localStorage || null]);
  await page.goto(base);
  await page.waitForFunction(() => typeof trades !== 'undefined' && document.getElementById('trade-list') !== null);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

const setVal = (page, id, v) => page.evaluate(([id, v]) => {
  const el = document.getElementById(id); el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, [id, String(v)]);
const getTrade = (page, id = 1700000000000) => page.evaluate(id => JSON.parse(JSON.stringify(trades.find(t => t.id === id) || null)), id);
const getTrades = (page) => page.evaluate(() => JSON.parse(JSON.stringify(trades)));
const text = async (page, sel) => ((await page.textContent(sel)) || '').replace(/\s+/g, ' ').trim();

async function partial(page, price, size, id = 1700000000000) {
  await page.evaluate(id => openPartialCloseModal(id), id);
  await setVal(page, 'pc-price', price);
  await setVal(page, 'pc-size', size);
  const preview = await text(page, '#pc-calc');
  await page.click('#partial-close-modal .btn-confirm-close');
  await page.waitForTimeout(30);
  return preview;
}
async function addPos(page, price, size, id = 1700000000000) {
  await page.evaluate(id => openAddPositionModal(id), id);
  await setVal(page, 'ap-price', price);
  await setVal(page, 'ap-size', size);
  await page.click('#add-position-modal .btn-confirm-close');
  await page.waitForTimeout(30);
}
// Düzenleme formunda işlemi aç/kapat durumuna getirip Poz alanını ayarlar
async function editForm(page, { pos, status, id = 1700000000000 } = {}) {
  await page.evaluate(id => editTrade({ stopPropagation() {} }, id), id);
  await page.waitForTimeout(50);
  if (status) await page.click(status === 'open' ? '#status-open' : '#status-closed');
  if (pos !== undefined) await setVal(page, 'f-possize', pos);
  await page.click('.btn-submit');
  await page.waitForTimeout(50);
  // Açık işlem kaydında ön kontrol listesi çıkar → DEVAM ET (confirm otomatik "Tamam")
  await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m && m.classList.contains('open')) confirmChecklist(); });
  await page.waitForTimeout(50);
}

const near = (a, b, tol = TOL) => typeof a === 'number' && Math.abs(a - b) <= tol;

// Basit koşucu: cases = [{id, name, fn(browser) → {ok, got}}]
async function run(title, cases) {
  const browser = await chromium.launch();
  const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
  let pass = 0, fail = 0;
  console.log(`# ${title}`);
  try {
    for (const c of cases) {
      if (only && !only.test(c.id)) continue;
      let res;
      try { res = await c.fn(browser); } catch (e) { res = { ok: false, got: 'HATA: ' + String(e.message).split('\n').slice(0, process.env.DEBUG ? 15 : 1).join(' / ') }; }
      console.log(`${res.ok ? 'PASS' : 'FAIL'}  ${c.id.padEnd(14)} ${c.name}\n        → ${res.got}`);
      res.ok ? pass++ : fail++;
    }
  } finally { await browser.close(); }
  console.log(`\nToplam: ${pass} PASS, ${fail} FAIL`);
  process.exitCode = fail ? 1 : 0;
}

module.exports = { ROOT, TOL, serve, checkoutRev, baseTrade, newPage, setVal, getTrade, getTrades, text, partial, addPos, editForm, near, run };
