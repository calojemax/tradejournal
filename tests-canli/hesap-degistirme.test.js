// Hesap değiştirme sızıntısı (G-19 / TR-188) — Playwright, sahte Firebase.
// Kullanım: (repo kökünde) python3 -m http.server 8765 & node tests/hotfix/hesap-degistirme.test.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765/index.html';
const MOCK = fs.readFileSync(path.join(__dirname, 'mock-firebase.js'), 'utf8');

const results = [];
function check(name, cond, info) { results.push({ name, ok: !!cond }); console.log((cond ? 'GEÇTİ  ' : 'KALDI  ') + name + (info ? '  — ' + info : '')); }

async function newPage(browser) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true });
  const page = await ctx.newPage();
  await page.route('**/firebase-app-compat.js', r => r.fulfill({ contentType: 'application/javascript', body: MOCK }));
  await page.route(/firebase-(auth|firestore)-compat\.js/, r => r.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route(/cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ body: '' }));
  page.__dialogs = []; page.__reject = null;
  page.on('dialog', d => { page.__dialogs.push(d.message()); (page.__reject && page.__reject.test(d.message())) ? d.dismiss() : d.accept(); });
  page.on('pageerror', e => console.log('  [sayfa hatası]', e.message));
  page.__downloads = 0; page.on('download', d => { page.__downloads++; console.log('  [indirme]', d.suggestedFilename()); });
  return { ctx, page };
}
async function open(page) {
  await page.goto(BASE);
  await page.waitForFunction(() => typeof cloud !== 'undefined' && cloud.auth);
  await page.waitForTimeout(150);
}
async function settle(page) {
  // girişliyse ilk senkron + itme bitene kadar bekle
  await page.waitForFunction(() => !cloud.user || (cloud.initialSynced && !cloud.pushing && cloud.status === 'ok'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1600); // 1.2 sn itme gecikmesi
  await page.waitForFunction(() => !cloud.pushing, null, { timeout: 5000 }).catch(() => {});
}
async function signIn(page, uid) {
  await page.evaluate(uid => { window.__nextUser = { uid, email: uid.toLowerCase() + '@ornek.test' }; cloudSignIn(); }, uid);
  await page.waitForFunction(uid => cloud.user && cloud.user.uid === uid, uid);
  await settle(page);
}
async function signOut(page) {
  await page.evaluate(() => cloudSignOut());
  await page.waitForFunction(() => !cloud.user);
  await page.waitForTimeout(400);
}
async function addTrade(page, sym) {
  await page.evaluate(sym => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    trades.unshift({ id, symbol: sym, direction: 'long', date: '2026-12-01', time: '10:00', entry: 100, sl: 95, posSize: 1, isOpen: true, outcome: null, pnl: null, strategies: [], entries: [], partialExits: [] });
    saveData(); renderTradeList(); updateStats();
  }, sym);
  await settle(page);
}
const cloudSyms = (page, uid) => page.evaluate(uid => Object.values(__mockfb.cloud(uid)).map(d => JSON.parse(d.data).symbol), uid);
const localSyms = page => page.evaluate(() => trades.map(t => t.symbol));

(async () => {
  const browser = await chromium.launch();
  try {
    // ── Senaryo 1 + 2 + 4 ──
    {
      const { ctx, page } = await newPage(browser);
      await open(page);
      await signIn(page, 'A');
      await addTrade(page, 'AAA1');
      check('Ön koşul: A bulutunda AAA1 var', (await cloudSyms(page, 'A')).includes('AAA1'));
      await signOut(page);
      await signIn(page, 'B');
      const bCloud = await cloudSyms(page, 'B');
      check('S1: B bulutunda A işlemi YOK', !bCloud.includes('AAA1'), 'B bulutu=' + JSON.stringify(bCloud));
      const bLocal = await localSyms(page);
      const bScreen = await page.evaluate(() => document.body.innerText.includes('AAA1'));
      check('S1: B ekranında/yerelinde A işlemi YOK', !bLocal.includes('AAA1') && !bScreen, 'B yerel=' + JSON.stringify(bLocal));
      await addTrade(page, 'BBB1');
      check('S1: B kendi işlemini kendi bulutuna yazıyor', (await cloudSyms(page, 'B')).includes('BBB1'));
      await signOut(page);
      await signIn(page, 'A');
      const aLocal = await localSyms(page);
      const aCloud = await cloudSyms(page, 'A');
      check('S2: A geri dönünce AAA1 geri geliyor', aLocal.includes('AAA1'), 'A yerel=' + JSON.stringify(aLocal));
      check('S2: A bulutu bozulmadı (AAA1 var, BBB1 yok)', aCloud.includes('AAA1') && !aCloud.includes('BBB1'), 'A bulutu=' + JSON.stringify(aCloud));
      check('S2: A ekranında B işlemi yok', !aLocal.includes('BBB1'));
      // ── Senaryo 4: yenileme ──
      const before = await localSyms(page);
      await open(page);
      await settle(page);
      const uid = await page.evaluate(() => cloud.user && cloud.user.uid);
      const after = await localSyms(page);
      const aCloud2 = await cloudSyms(page, 'A');
      check('S4: yenileme sonrası A oturumu sürüyor', uid === 'A');
      check('S4: yerel veri çoğalmadı', after.length === before.length && after.length === new Set(after).size, JSON.stringify(after));
      check('S4: bulut çoğalmadı', aCloud2.length === aCloud.length, JSON.stringify(aCloud2));
      await ctx.close();
    }
    // ── Senaryo 3: girişsiz veri ilk girişte hesaba taşınır ──
    {
      const { ctx, page } = await newPage(browser);
      await open(page);
      await addTrade(page, 'YEREL1');
      await signIn(page, 'A');
      const aCloud = await cloudSyms(page, 'A');
      check('S3: girişsiz işlem ilk girişte A bulutuna gidiyor', aCloud.includes('YEREL1'), JSON.stringify(aCloud));
      check('S3: yerelde de duruyor', (await localSyms(page)).includes('YEREL1'));
      await ctx.close();
    }
    // ── Senaryo 5: eski sürümden kalan durum (çıkış yapılmış, A verisi + A senkron haritası yerelde) ──
    {
      const { ctx, page } = await newPage(browser);
      await open(page);
      await signIn(page, 'A');
      await addTrade(page, 'ESKI1');
      // Düzeltme öncesi çıkışı taklit et: yerel veri temizlenmeden oturumu kapat
      await page.evaluate(() => cloud.auth.signOut());
      await page.waitForFunction(() => !cloud.user);
      await addTrade(page, 'HESAPSIZ1'); // çıkıştan sonra girilen (hesapsız) işlem
      await signIn(page, 'B');
      const bCloud = await cloudSyms(page, 'B');
      check('S5: eski durumda bile B bulutuna A işlemi (ESKI1) gitmiyor', !bCloud.includes('ESKI1'), JSON.stringify(bCloud));
      check('S5: hesapsız işlem (HESAPSIZ1) B bulutuna taşınıyor', bCloud.includes('HESAPSIZ1'));
      await page.evaluate(() => cloud.auth.signOut());
      await page.waitForFunction(() => !cloud.user);
      await signIn(page, 'A');
      const aCloud = await cloudSyms(page, 'A');
      check('S5: A bulutundaki ESKI1 silinmedi ve A dönünce geri geliyor', aCloud.includes('ESKI1') && (await localSyms(page)).includes('ESKI1'), JSON.stringify(aCloud));
      await ctx.close();
    }
    // ── Senaryo 6: gönderilemeyen değişiklik varken çıkış → uyarı (iptal edilebilir) + JSON yedek ──
    {
      const { ctx, page } = await newPage(browser);
      await open(page);
      await signIn(page, 'A');
      await page.evaluate(() => { window.__mockOffline = true; });
      await addTrade(page, 'GONDERILMEDI1');
      page.__reject = /gönderilemedi/;
      await page.evaluate(() => cloudSignOut());
      await page.waitForTimeout(500);
      check('S6: uyarı gösterildi, iptal edilince oturum ve veri duruyor',
        page.__dialogs.some(m => /gönderilemedi/.test(m)) && await page.evaluate(() => !!cloud.user && trades.some(t => t.symbol === 'GONDERILMEDI1')));
      page.__reject = null; page.__dialogs = [];
      await page.evaluate(() => cloudSignOut());
      await page.waitForFunction(() => !cloud.user, null, { timeout: 15000 });
      await page.waitForTimeout(500);
      check('S6: onaylanınca önce JSON yedeği indirildi, sonra çıkıldı', page.__downloads >= 1);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  const failed = results.filter(r => !r.ok).length;
  console.log(`\nSonuç: ${results.length - failed}/${results.length} geçti`);
  process.exit(failed ? 1 : 0);
})();
