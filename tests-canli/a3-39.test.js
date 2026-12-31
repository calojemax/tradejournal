// A3-39 — disiplin uyarıları doğru işlemlere bakar (canlı index.html). Playwright, sahte veri; gerçek Firebase yok.
// Hata (cb91cdf): trades en yeni başta tutulur (unshift) ama
//   - "Son 3 trade kazanç" `filter(!isOpen).slice(-3)` = en ESKİ 3 kapalı işlem,
//   - "İntikam" `filter(!isOpen).slice(-1)[0]` = en ESKİ kapalı işlem,
//   - "Bugün" `toISOString().slice(0,10)` = UTC; TR'de 00:00-03:00 arası önceki gün (overtrading sayımı yanlış).
// Saat: page.clock ile sabit (varsayılan 2026-12-21 10:00 İstanbul), saat dilimi Europe/Istanbul.
// Kullanım: node tests-canli/a3-39.test.js [id-süzgeci]
//   REV=cb91cdf node tests-canli/a3-39.test.js   → eski sürüme karşı (beklenen: hata senaryoları FAIL)
//   APP_DIR=<dizin> node tests-canli/a3-39.test.js
const { ROOT, serve, checkoutRev, baseTrade, run } = require('./ortak');
let APP;

const ID = 1700000000000;
const NOW = new Date('2026-12-21T10:00:00+03:00');
const GECE = new Date('2026-12-22T00:30:00+03:00');   // = 2026-12-21T21:30Z
const SERI = 'Son 3 trade kazanç';
const INTIKAM = 'İntikam tradesinden kaçın';
const OVER = 'trade açtın. Overtrading riski';

const kapali = (n, outcome, exitDate, over = {}) => baseTrade({
  id: ID + n, symbol: `S${n}`, date: exitDate, isOpen: false, outcome, exitDate,
  exitPrice: outcome === 'win' ? 110 : 90, pnl: outcome === 'win' ? 100 : -100, ...over,
});
const enYeniBasta = l => [...l].sort((a, b) => b.id - a.id);
const karisik = l => { const a = enYeniBasta(l); return [a[2], a[0], a[4], a[1], a[3], ...a.slice(5)].filter(Boolean); };
const ESKI_KAZANC_YENI_KAYIP = [
  kapali(1, 'win', '2026-12-01'), kapali(2, 'win', '2026-12-02'), kapali(3, 'win', '2026-12-03'),
  kapali(4, 'loss', '2026-12-18'), kapali(5, 'loss', '2026-12-19'), kapali(6, 'loss', '2026-12-20'),
];
const ESKI_KAYIP_YENI_KAZANC = [
  kapali(1, 'loss', '2026-12-01'), kapali(2, 'loss', '2026-12-02'), kapali(3, 'loss', '2026-12-03'),
  kapali(4, 'win', '2026-12-18'), kapali(5, 'win', '2026-12-19'), kapali(6, 'win', '2026-12-20'),
];
const INTIKAM_VAR = [
  kapali(1, 'win', '2026-12-10', { time: '14:00' }), kapali(2, 'win', '2026-12-15', { time: '14:00' }),
  kapali(3, 'loss', '2026-12-21', { time: '09:00' }),
];
// Aynı gün: 08:30 girişli kayıp önce, 09:30 girişli kazanç sonra; dizide kayıp sonda (eski kodun baktığı yer)
const INTIKAM_YOK = [
  kapali(1, 'win', '2026-12-21', { time: '09:30', id: ID + 2 }),
  kapali(2, 'loss', '2026-12-21', { time: '08:30', id: ID + 1 }),
];
const SAATSIZ = kayipId => [
  kapali(1, 'win', '2026-12-20', { id: ID + 1 }), kapali(2, 'win', '2026-12-20', { id: ID + 2 }),
  kapali(3, 'win', '2026-12-20', { id: ID + 3 }), kapali(4, 'loss', '2026-12-20', { id: kayipId }),
];

async function ac(browser, seed, now = NOW) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'Europe/Istanbul', locale: 'tr-TR', viewport: { width: 420, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/gstatic\.com|cdnjs\.cloudflare\.com|fonts\.googleapis|fonts\.gstatic|googleapis\.com/, r =>
    r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await page.clock.install({ time: now });
  await page.addInitScript(seed => {
    window.confirm = () => true;
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('tradelog_v3', JSON.stringify(seed)); sessionStorage.setItem('seeded', '1'); }
  }, seed);
  await page.goto(APP.base);
  await page.waitForFunction(() => typeof trades !== 'undefined' && document.getElementById('trade-list') !== null);
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}
const uyari = page => page.evaluate(() => {
  const b = document.getElementById('discipline-warnings');
  return b && b.style.display !== 'none' ? b.innerText.replace(/\s+/g, ' ').trim() : '';
});
/** Veriyle açar, uyarı metnini döner. */
async function metin(browser, seed, now) {
  const o = await ac(browser, seed, now);
  try { return { w: await uyari(o.page), err: o.errors }; } finally { await o.ctx.close(); }
}
const kisa = w => w ? w.replace(/[^\wçğıöşüÇĞİÖŞÜ<>() .,—-]/g, '').slice(0, 140) : '(uyarı yok)';
const res = (ok, got, err = []) => ({ ok: ok && !err.length, got: got + (err.length ? ` · sayfa hatası: ${err[0]}` : '') });

const cases = [
  { id: 'A3-39-1', name: 'eski kazançlar + yeni 3 kayıp (sıralı dizi): "son 3 kazanç" ÇIKMAZ', fn: async b => {
    const { w, err } = await metin(b, enYeniBasta(ESKI_KAZANC_YENI_KAYIP));
    return res(!w.includes(SERI), kisa(w), err);
  } },
  { id: 'A3-39-2', name: 'eski kazançlar + yeni 3 kayıp (ters dizi): "son 3 kazanç" ÇIKMAZ', fn: async b => {
    const { w, err } = await metin(b, [...enYeniBasta(ESKI_KAZANC_YENI_KAYIP)].reverse());
    return res(!w.includes(SERI), kisa(w), err);
  } },
  { id: 'A3-39-3', name: 'eski kayıplar + yeni 3 kazanç (sıralı dizi): "son 3 kazanç" ÇIKAR', fn: async b => {
    const { w, err } = await metin(b, enYeniBasta(ESKI_KAYIP_YENI_KAZANC));
    return res(w.includes('⚡ Son 3 trade kazanç. Overconfidence — kurallarına sıkı sıkı bağlı kal.'), kisa(w), err);
  } },
  { id: 'A3-39-4', name: 'eski kayıplar + yeni 3 kazanç (karışık ve ters dizi): "son 3 kazanç" ÇIKAR', fn: async b => {
    const a = await metin(b, karisik(ESKI_KAYIP_YENI_KAZANC));
    const c = await metin(b, [...enYeniBasta(ESKI_KAYIP_YENI_KAZANC)].reverse());
    return res(a.w.includes(SERI) && c.w.includes(SERI), `karışık: ${kisa(a.w)} | ters: ${kisa(c.w)}`, [...a.err, ...c.err]);
  } },
  { id: 'A3-39-5', name: 'intikam: son kapanan kayıp, girişi 1 saat önce → ÇIKAR (sıralı ve ters dizi)', fn: async b => {
    const a = await metin(b, enYeniBasta(INTIKAM_VAR));
    const c = await metin(b, [...enYeniBasta(INTIKAM_VAR)].reverse());
    return res(a.w.includes('🛑 Son trade kayıptı (< 2 saat önce). İntikam tradesinden kaçın.') && c.w.includes(INTIKAM),
      `sıralı: ${kisa(a.w)} | ters: ${kisa(c.w)}`, [...a.err, ...c.err]);
  } },
  { id: 'A3-39-6', name: 'intikam: son kapanan kazanç (kayıp ondan önce, dizide sonda) → ÇIKMAZ; 2 saat kuralı aynı', fn: async b => {
    const a = await metin(b, INTIKAM_YOK);
    const eski = await metin(b, [kapali(1, 'loss', '2026-12-21', { time: '07:30' })]);   // 2,5 saat → yok
    const yeni = await metin(b, [kapali(1, 'loss', '2026-12-21', { time: '08:01' })]);   // 1,98 saat → var
    return res(!a.w.includes(INTIKAM) && !eski.w.includes(INTIKAM) && yeni.w.includes(INTIKAM),
      `son kazanç: ${kisa(a.w)} | 07:30 kayıp: ${kisa(eski.w)} | 08:01 kayıp: ${kisa(yeni.w)}`, [...a.err, ...eski.err, ...yeni.err]);
  } },
  { id: 'A3-39-7', name: 'saat boş, aynı kapanış günü: sıra id\'den (dizi sırası değil)', fn: async b => {
    const r = [
      ['kayıp en yeni id, dizide başta', SAATSIZ(ID + 9).reverse(), false],
      ['kayıp en yeni id, dizide sonda', SAATSIZ(ID + 9), false],
      ['kayıp en eski id, dizide sonda', SAATSIZ(ID), true],
      ['kayıp en eski id, dizide başta', SAATSIZ(ID).reverse(), true],
    ];
    const out = [], err = []; let ok = true;
    for (const [ad, seed, want] of r) {
      const m = await metin(b, seed); err.push(...m.err);
      const has = m.w.includes(SERI); ok = ok && has === want; out.push(`${ad}: seri=${has}`);
    }
    return res(ok, out.join(' | '), err);
  } },
  { id: 'A3-39-8', name: 'gece 00:30 İstanbul: dünün (UTC bugünün) 3 işlemi sayılmaz; form yerel günü yazar; eklenen sayılır', fn: async b => {
    const acik = (n, date) => baseTrade({ id: ID + n, symbol: `G${n}`, date });
    const seed = enYeniBasta([acik(1, '2026-12-21'), acik(2, '2026-12-21'), acik(3, '2026-12-21'), acik(4, '2026-12-22'), acik(5, '2026-12-22')]);
    const o = await ac(b, seed, GECE);
    const { page } = o;
    try {
      const utc = await page.evaluate(() => new Date().toISOString().slice(0, 10));
      const fDate = await page.inputValue('#f-date');
      const once = await uyari(page);
      await page.selectOption('#f-symbol-select', '__other__'); await page.fill('#f-symbol', 'GECE');
      await page.fill('#f-entry', '100'); await page.fill('#f-possize', '1000');
      await page.click('.btn-submit'); await page.waitForTimeout(50);
      await page.evaluate(() => { const m = document.getElementById('checklist-modal'); if (m && m.classList.contains('open')) confirmChecklist(); });
      await page.waitForTimeout(100);
      const yeni = await page.evaluate(() => (trades.find(t => t.symbol === 'GECE') || {}).date);
      const sonra = await uyari(page);
      return res(utc === '2026-12-21' && fDate === '2026-12-22' && !once.includes(OVER) && yeni === '2026-12-22' &&
        sonra.includes('🚨 Bugün 3 trade açtın. Overtrading riski.'),
        `UTC=${utc} f-date=${fDate} önce: ${kisa(once)} | yeni kayıt date=${yeni} | sonra: ${kisa(sonra)}`, o.errors);
    } finally { await o.ctx.close(); }
  } },
  { id: 'A3-39-9', name: 'gece 00:30: kapanış/kısmi çıkış tarih varsayılanı yerel gün', fn: async b => {
    const o = await ac(b, [baseTrade({ date: '2026-12-22' })], GECE);
    const { page } = o;
    try {
      await page.click('#status-closed'); const ex = await page.inputValue('#f-exit-date'); await page.click('#status-open');
      await page.evaluate(id => openCloseModal(id), ID); const cf = await page.inputValue('#cf-date');
      await page.evaluate(() => document.getElementById('modal-overlay').classList.remove('open'));
      await page.evaluate(id => openPartialCloseModal(id), ID); const pc = await page.inputValue('#pc-date');
      return res(ex === '2026-12-22' && cf === '2026-12-22' && pc === '2026-12-22', `f-exit-date=${ex} cf-date=${cf} pc-date=${pc}`, o.errors);
    } finally { await o.ctx.close(); }
  } },
  { id: 'A3-39-10', name: 'kontrol: metinler/eşikler aynı — bugün 3 işlem + 2 kayıp; intikam 2 saati geçmiş', fn: async b => {
    const seed = [
      baseTrade({ id: ID + 3, symbol: 'ACIK', date: '2026-12-21', time: '07:00' }),
      kapali(2, 'loss', '2026-12-21', { time: '06:30' }), kapali(1, 'loss', '2026-12-21', { time: '06:00' }),
    ];
    const { w, err } = await metin(b, seed);
    return res(w.includes('🚨 Bugün 3 trade açtın. Overtrading riski.') && w.includes('⛔ Bugün 2 kayıp aldın. Bugün durmayı düşün.') &&
      !w.includes(SERI) && !w.includes(INTIKAM), kisa(w), err);
  } },
];

(async () => {
  const dir = process.env.APP_DIR || (process.env.REV ? checkoutRev(process.env.REV) : ROOT);
  APP = serve(dir);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`A3-39 — disiplin uyarıları (${process.env.REV || dir})`, cases); } finally { APP.kill(); }
})();
