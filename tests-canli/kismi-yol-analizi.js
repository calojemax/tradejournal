// Madde 1 kök neden analizi: (a)(b)(c) ve ek yolların verisini ESKİ f4c0e58 ile gerçek akışla üretir,
// sonra aynı veriyi main (cf94587, düzeltme öncesi canlı) ve depo kökündeki sürümde açar.
// Her sürüm için: kısmi çıkış penceresindeki "Kalan Poz" ve 1000$ (ya da kalan) çıkışın işlemi kapatıp kapatmadığı.
// Kullanım: node tests-canli/kismi-yol-analizi.js
const { chromium } = require('playwright');
const { ROOT, serve, checkoutRev, baseTrade, newPage, setVal, getTrade, text, partial, addPos, editForm } = require('./ortak');

const flows = {
  'a1 eski: kısmi 500 → +1000 → +500 kademe': async p => { await partial(p, 43500, 500); await addPos(p, 43740, 1000); await addPos(p, 44500, 500); },
  'a2 eski: a1 + 2. kısmi 500 (eski kod kapatır)': async p => { await partial(p, 43500, 500); await addPos(p, 43740, 1000); await addPos(p, 44500, 500); await partial(p, 44000, 500); },
  'a3 eski: a1 + 2. kısmi 300 (posSize bozulur)': async p => { await partial(p, 43500, 500); await addPos(p, 43740, 1000); await addPos(p, 44500, 500); await partial(p, 44000, 300); },
  'b1 eski: kısmi 400 → formdan Poz 2000': async p => { await partial(p, 43500, 400); await editForm(p, { pos: 2000 }); },
  'b2 eski: 500+500 kapandı → formdan AÇIK, Poz 2000': async p => { await partial(p, 43500, 500); await partial(p, 44000, 500); await editForm(p, { status: 'open', pos: 2000 }); },
  'b3 eski: 500+500 kapandı → formdan AÇIK, Poz boş': async p => { await partial(p, 43500, 500); await partial(p, 44000, 500); await editForm(p, { status: 'open', pos: '' }); },
  'c0 eski: Poz boş → kısmi 300 (eski kod kapatır)': async p => { await partial(p, 43500, 300); },
  'c1 eski: c0 → formdan AÇIK, Poz boş': async p => { await partial(p, 43500, 300); await editForm(p, { status: 'open', pos: '' }); },
  'd1 küsurat: 300 → kısmi 100.1 + 199.9': async p => { await partial(p, 43500, 100.1); await partial(p, 44000, 199.9); },
};
const seeds = { 'c0': { posSize: null }, 'c1': { posSize: null }, 'd1': { posSize: 300 } };

(async () => {
  const OLD = serve(checkoutRev('f4c0e58')), MAIN = serve(checkoutRev('cf94587')), NEW = serve(ROOT);
  await new Promise(r => setTimeout(r, 800));
  const b = await chromium.launch();
  try {
    for (const [name, flow] of Object.entries(flows)) {
      const seed = baseTrade(Object.assign({ entry: 43000, sl: 42000, tp: 46000 }, seeds[name.slice(0, 2)] || {}));
      let { ctx, page } = await newPage(b, OLD.base, [seed]);
      await flow(page);
      const old = await getTrade(page); await ctx.close();
      const closed = (old.partialExits || []).reduce((s, p) => s + p.size, 0);
      console.log(`\n## ${name}\n   veri: isOpen=${old.isOpen} posSize=${old.posSize} originalPosSize=${old.originalPosSize} Σçıkış=${closed} çıkış=${(old.partialExits || []).length}`);
      for (const [lbl, srv] of [['main cf94587', MAIN], ['yeni', NEW]]) {
        ({ ctx, page } = await newPage(b, srv.base, [old]));
        if (!old.isOpen) { console.log(`   ${lbl}: işlem kapalı (kısmi çıkış düğmesi yok)`); await ctx.close(); continue; }
        await page.evaluate(id => openPartialCloseModal(id), old.id);
        const s = await text(page, '#partial-close-summary');
        await setVal(page, 'pc-price', 45000); await setVal(page, 'pc-size', 1000);
        const prev = await text(page, '#pc-calc');
        const warn = await page.evaluate(() => (document.getElementById('pc-size-warn') || {}).textContent || '');
        await page.click('#partial-close-modal .btn-confirm-close'); await page.waitForTimeout(50);
        const t = await getTrade(page);
        const k = (s.match(/Kalan Poz: ([^Ö]*)/) || [])[1];
        console.log(`   ${lbl}: Kalan Poz=${k} | 1000$ çıkış → ${t.isOpen ? 'açık, posSize=' + t.posSize : 'KAPANDI'}${(t.partialExits || []).length === (old.partialExits || []).length ? ' (kaydedilmedi)' : ''}${/tamamen/.test(prev) ? ' [ön hesap: tamamen kapanır]' : ''}${warn ? ' [uyarı: ' + warn.trim() + ']' : ''}`);
        await ctx.close();
      }
    }
  } finally { await b.close(); OLD.kill(); MAIN.kill(); NEW.kill(); }
})();
