// G-07: Review'daki "plan uyumu" gerçekten yazılan alanlardan hesaplanır (review.plan, yoksa planFollowed).
// Kural: işlem başına puan — review.plan 1–5 → (v−1)/4; eski yes/partial/no → 1/0.5/0; yoksa planFollowed yes=1/no=0;
// hiçbiri yoksa paydaya girmez. Yüzde = ortalama × 100 (yuvarlanır). Hiç veri yoksa "veri yok".
// Kullanım: node tests-canli/plan-uyumu.test.js        (çalışma ağacındaki index.html)
//           APP_DIR=<dizin> node tests-canli/plan-uyumu.test.js   (ör. main 1cc803b çıkarılmış dizin)
const { ROOT, serve, baseTrade, newPage, text, run } = require('./ortak');
let APP;
const ID = 1700000000000;

// Review süzgeci yerel saatle "son 7 gün"e bakar; bugünün yerel tarihi kullanılır
const d = new Date();
const TODAY = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let seq = 0;
const closed = (over = {}) => baseTrade(Object.assign({ id: ID + (seq++), date: TODAY, time: '10:00', isOpen: false, outcome: 'win', pnl: 10, exitPrice: 110, exitDate: TODAY }, over));
const open = (over = {}) => baseTrade(Object.assign({ id: ID + (seq++), date: TODAY, time: '10:00' }, over));

async function review(b, seed, period) {
  const { ctx, page, errors } = await newPage(b, APP.base, seed);
  await page.evaluate(() => switchPage('review', document.querySelectorAll('.tab')[3]));
  if (period) await page.evaluate(p => setReviewPeriod(document.querySelector(`#review-period-tabs [data-period="${p}"]`), p === 'all' ? 'all' : Number(p)), period);
  await page.waitForTimeout(100);
  const r = await text(page, '#review-content');
  const after = await page.evaluate(() => ({ mem: JSON.parse(JSON.stringify(trades)), ls: localStorage.getItem('tradelog_v3') }));
  await ctx.close();
  const rate = (r.match(/Plan uyumu: ([^ ]+(?: yok)?)/) || [])[1] || '?';
  const msg = (r.match(/[✓✗–] Plan uyumu[^.]*\./) || [''])[0];
  return { r, rate, msg, errors, after };
}
const sameData = (seed, after) => {
  const sort = a => [...a].sort((x, y) => x.id - y.id);
  return JSON.stringify(sort(after.mem)) === JSON.stringify(sort(seed)) && (after.ls === null || JSON.stringify(sort(JSON.parse(after.ls))) === JSON.stringify(sort(seed)));
};
const got = (x, extra = '') => `oran="${x.rate}" mesaj="${x.msg}"${extra}${x.errors.length ? ' | HATA: ' + x.errors : ''}`;

const cases = [
  { id: 'P1-eski-3lu', name: 'Eski kapanış değerlendirmesi yes/partial/no → (1+0.5+0)/3 = %50, "✗ düşük"', fn: async (b) => {
    const seed = [closed({ review: { plan: 'yes' } }), closed({ review: { plan: 'partial' } }), closed({ review: { plan: 'no' } })];
    const x = await review(b, seed);
    return { ok: x.rate === '50%' && /✗ Plan uyumu düşük/.test(x.msg) && sameData(seed, x.after) && !x.errors.length, got: got(x) };
  } },
  { id: 'P2-yeni-1-5', name: 'Yeni 1–5 değerlendirme 5/5/4 → (1+1+0.75)/3 = %92, "✓ yüksek"', fn: async (b) => {
    const seed = [closed({ review: { plan: 5 } }), closed({ review: { plan: 5 } }), closed({ review: { plan: 4 } })];
    const x = await review(b, seed);
    return { ok: x.rate === '92%' && /✓ Plan uyumu yüksek/.test(x.msg) && !x.errors.length, got: got(x) };
  } },
  { id: 'P3-karisik', name: 'Karışık: eski yes(1) + yeni 3(0.5) + yalnız planFollowed no(0) + review 5 & planFollowed no (review öncelikli → 1) = %63; kayıtlar değişmez', fn: async (b) => {
    const seed = [closed({ review: { plan: 'yes', again: 'no' } }), closed({ review: { plan: 3 } }), closed({ planFollowed: 'no' }),
      closed({ planFollowed: 'no', review: { plan: 5, again: 2, exit: 3 } })];
    const x = await review(b, seed);
    const same = sameData(seed, x.after);
    return { ok: x.rate === '63%' && /✗ Plan uyumu düşük/.test(x.msg) && same && !x.errors.length, got: got(x, ` veri aynı=${same}`) };
  } },
  { id: 'P4-planFollowed', name: 'Yalnızca girişteki planFollowed: 4×yes + 1×no = %80 → eşikte "✓ yüksek"', fn: async (b) => {
    const seed = [1, 2, 3, 4].map(() => closed({ planFollowed: 'yes' })).concat([closed({ planFollowed: 'no' })]);
    const x = await review(b, seed);
    return { ok: x.rate === '80%' && /✓ Plan uyumu yüksek/.test(x.msg) && !x.errors.length, got: got(x) };
  } },
  { id: 'P5-veri-yok', name: 'Hiç plan verisi yok (planFollowed null, review yok/boş) → "veri yok", "%0"/"✗ düşük" yok', fn: async (b) => {
    const seed = [closed(), closed({ review: { again: 4, exit: 3, plan: null } }), closed({ review: null, planFollowed: null })];
    const x = await review(b, seed);
    return { ok: x.rate === 'veri yok' && /veri yok/.test(x.msg) && !/Plan uyumu: 0%/.test(x.r) && !/✗ Plan uyumu düşük/.test(x.r) && !x.errors.length, got: got(x) };
  } },
  { id: 'P6-acik-haric', name: 'Açık işlemler hariç: açık planFollowed no + açık review 1 sayılmaz; kapalı yes → %100', fn: async (b) => {
    const seed = [open({ planFollowed: 'no' }), open({ review: { plan: 1 } }), closed({ planFollowed: 'yes' })];
    const x = await review(b, seed);
    return { ok: x.rate === '100%' && /✓ Plan uyumu yüksek/.test(x.msg) && !x.errors.length, got: got(x) };
  } },
  { id: 'P7-tarih', name: 'Tarih süzgeci: Son 7 Gün yalnız bugünkü (5 → %100), Tüm Zamanlar eski no ile (%50)', fn: async (b) => {
    const seed = [closed({ review: { plan: 5 } }), closed({ date: '2020-01-01', exitDate: '2020-01-02', review: { plan: 'no' } })];
    const w = await review(b, seed);
    const a = await review(b, seed, 'all');
    return { ok: w.rate === '100%' && a.rate === '50%' && /✓/.test(w.msg) && /✗/.test(a.msg) && !w.errors.length && !a.errors.length,
      got: `7 gün: ${got(w)} | tümü: ${got(a)}` };
  } },
];

(async () => {
  APP = serve(process.env.APP_DIR || ROOT);
  await new Promise(r => setTimeout(r, 700));
  try { await run(`G-07 — Review plan uyumu (${process.env.APP_DIR || ROOT})`, cases); } finally { APP.kill(); }
})();
