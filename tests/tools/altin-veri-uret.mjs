#!/usr/bin/env node
// A2-08 (Kart 9) — ALTIN VERİ ÜRETİCİ
//
// Eski sürümleri (git'teki tek dosya index.html) tarayıcıda açar, taklit Firebase ile GERÇEK kullanıcı akışları
// (açık işlem, kademe, kısmi çıkış, tam kapatma, görselli işlem, review, taslak, kompakt mod, girişli senkron
// haritası) yürütür ve tarayıcının localStorage + IndexedDB içeriğini fikstür olarak döker:
//   tests/fixtures/legacy/main-8e2fdd9.json         (bugünkü canlı sürüm, main)
//   tests/fixtures/legacy/pre-hotfix-f4c0e58.json   (acil düzeltme öncesi; ayrıca daha eski localStorage dönemi
//                                                   tradelog_v3 verisinden göç)
//   tests/fixtures/legacy/main-8e2fdd9.index.html   (geri dönüş testi için eski main'in kendisi; CI'da sığ klon
//                                                   git nesnesine ulaşamayacağı için kopyası tutulur)
// Her fikstürde ayrıca o sürümde EKRANDA ölçülen değerler (expected) ve taklit buluttaki belgeler (cloud) var.
//
// Kullanım (depo kökünde, npm ci sonrası; git geçmişi gerekir):
//   node tests/tools/altin-veri-uret.mjs
// Gerçek Firebase'e, CDN'e ya da başka bir dış adrese istek gitmez. Görseller tarayıcıda çizilen küçük JPEG'lerdir
// (kişisel veri yok). Saat sabittir (Europe/Istanbul, tr-TR); çıktı içerik olarak tekrarlanabilir.
import { chromium, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LEGACY_DIR, routeLegacyCdn, installFakeCloud, seedStorage, dumpStorage, waitReady, settleCloud, measure,
  addTradeUi, addPositionUi, partialCloseUi, fullCloseUi, typeDraftUi, setCompactUi, signInUi, signOutUi,
} from '../helpers/eski-surum.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..', '..');
const BASE_PATH = '/tradejournal/';
const FIXED_NOW = new Date('2026-12-21T10:00:00+03:00'); // tests/helpers/fixtures.mjs ile aynı
export const USER_A = { uid: 'uid-A', email: 'a@test.local', displayName: 'Test A' };
const F2 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/f2-legacy.json'), 'utf8'));

const at = (day, hh = 10, mm = 0) => new Date(`2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+03:00`);
const ymd = day => `2026-12-${String(day).padStart(2, '0')}`;

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function startServer(dir) {
  const port = await freePort();
  const proc = spawn(process.execPath, [path.join(ROOT, 'tests/server.mjs')], {
    env: { ...process.env, STATIC_DIR: dir, PORT: String(port), BASE_PATH }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', d => { if (String(d).includes('[server]')) resolve(); });
    proc.on('exit', c => reject(new Error('sunucu kapandı: ' + c)));
  });
  return { proc, base: `http://127.0.0.1:${port}${BASE_PATH}` };
}

/** Küçük, kişisel veri içermeyen JPEG (tarayıcıda canvas ile çizilir). */
async function makeJpeg(page, file, label, hue, w = 480, h = 300) {
  const dataUrl = await page.evaluate(({ label, hue, w, h }) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, `hsl(${hue},60%,20%)`); g.addColorStop(1, `hsl(${(hue + 60) % 360},60%,45%)`);
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath();
    for (let i = 0; i <= 12; i++) { const px = i * w / 12, py = h * (0.7 - 0.4 * Math.sin(i / 2 + hue)); i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke();
    x.fillStyle = '#fff'; x.font = 'bold 28px sans-serif'; x.fillText(label, 16, 40);
    return c.toDataURL('image/jpeg', 0.8);
  }, { label, hue, w, h });
  fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return file;
}

async function openLegacy(browser, base, rev, { cloudInit }) {
  const context = await browser.newContext({
    locale: 'tr-TR', timezoneId: 'Europe/Istanbul', serviceWorkers: 'block', acceptDownloads: true,
    viewport: { width: 1280, height: 900 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.clock.install({ time: at(1, 9) });
  await installFakeCloud(page, cloudInit);
  const blocked = await routeLegacyCdn(page, new URL(base).origin);
  return { context, page, errors, blocked, appUrl: `${base}${rev}/` };
}

async function finish(page, appUrl, errors, blocked, rev, meta) {
  // Ölçüm "bugün" yapılır (testlerle aynı an): sayfa yeniden açılır, kalıcılık da böylece denenmiş olur.
  await page.clock.setSystemTime(FIXED_NOW);
  await page.goto(appUrl);
  await waitReady(page);
  const signedIn = await page.evaluate(() => !!cloud.user);
  if (signedIn) { await expect.poll(() => page.evaluate(() => cloud.status)).toBe('ok'); await settleCloud(page); }
  const writesBefore = (await page.evaluate(() => window.__fakeCloud.log())).length;
  const expected = await measure(page);
  if (signedIn) await settleCloud(page);
  const storage = await dumpStorage(page);
  const cloudState = await page.evaluate(uid => ({ user: window.__fakeCloud.user, docs: { [uid]: window.__fakeCloud.dump(uid) } }), 'uid-A');
  const writesAfter = (await page.evaluate(() => window.__fakeCloud.log())).length;
  if (errors.length) throw new Error(`${rev}: pageerror\n${errors.join('\n')}`);
  if (blocked.length) throw new Error(`${rev}: beklenmeyen dış istek\n${blocked.join('\n')}`);
  if (writesAfter !== writesBefore) throw new Error(`${rev}: ölçüm sırasında buluta yazıldı`);
  return {
    meta: {
      kaynak: rev === 'main' ? 'main @ 8e2fdd9 (canlı sürüm)' : 'f4c0e58 (acil düzeltme öncesi)',
      uretici: 'tests/tools/altin-veri-uret.mjs',
      saat: FIXED_NOW.toISOString(), locale: 'tr-TR', timezone: 'Europe/Istanbul',
      ...meta,
    },
    localStorage: storage.localStorage,
    indexedDB: { version: storage.indexedDB.meta.version, stores: storage.indexedDB.meta.stores, keys: storage.indexedDB.keys, all: storage.indexedDB.all },
    cloud: cloudState,
    expected,
  };
}

/** Girişliyken: bütün yerel işlemler buluta gönderildi (eski sürümün kendi tradeHash'iyle) ve bulut duruldu. */
async function waitAllSynced(page) {
  await page.waitForFunction(() => cloud.initialSynced && trades.every(t => tradeHash(t) === cloud.synced[String(t.id)]), null, { timeout: 15000 });
  await settleCloud(page);
}

// ── Senaryo 1: main 8e2fdd9 — baştan girişli kullanıcı (oturum açık kalır) ──
async function scenarioMain(browser, base, img) {
  const { context, page, errors, blocked, appUrl } = await openLegacy(browser, base, 'main', { cloudInit: { persist: true } });
  await page.goto(appUrl);
  await waitReady(page);
  await signInUi(page, USER_A);

  await page.clock.setSystemTime(at(1, 10));
  await addTradeUi(page, { date: ymd(1), market: 'Kripto', preset: 'BTC', dir: 'long', entry: 95000, sl: 93000, tp: 100000, pos: 1000,
    tf: 'H4', tradeNumber: 1, strategies: ['Breakout', 'VWAP'], emotion: 'Sakin', quality: 'A', plan: 'yes',
    note: 'Kırılım sonrası retest; hacim teyitli', image: img.g1 });
  await page.clock.setSystemTime(at(2, 11));
  await addTradeUi(page, { date: ymd(2), market: 'Kripto', preset: 'ETH', dir: 'short', entry: 3500, sl: 3600, tp: 3200, pos: 800,
    tf: 'H1', strategies: ['Destek/Direnç'], emotion: 'Özgüvenli', quality: 'A+', plan: 'yes', note: 'Direnç reddi' });
  await page.clock.setSystemTime(at(3, 14));
  await addPositionUi(page, 'BTC', 93500, 500);
  await page.clock.setSystemTime(at(4, 16));
  await fullCloseUi(page, 'ETH', { exit: 3300, date: ymd(4), review: { again: 'yes', exit: 'right', plan: 'yes' }, mistakes: ['Hatasız'],
    note: 'Plan dahilinde TP öncesi çıkış', image: img.g2 });
  await page.clock.setSystemTime(at(5, 12));
  await partialCloseUi(page, 'BTC', 98000, 600, 'TP1');
  await page.clock.setSystemTime(at(6, 9, 30));
  await addTradeUi(page, { date: ymd(6), market: 'Forex', symbol: 'EURUSD', dir: 'long', entry: 1.08, sl: 1.075, tp: 1.09, pos: 2000,
    tf: 'M15', strategies: ['Trend Takibi'], emotion: 'Sabırsız', quality: 'B', plan: 'no', note: 'Haber öncesi giriş',
    closed: { exit: 1.074, exitDate: ymd(6), review: { again: 'no', exit: 'late', plan: 'partial' }, mistakes: ['FOMO', 'Geç Çıkış'],
      note: 'Stop geç uygulandı', image: img.g3 } });
  await page.clock.setSystemTime(at(8, 10));
  await addTradeUi(page, { date: ymd(8), market: 'Kripto', preset: 'SOL', dir: 'long', entry: 180, sl: 170, tp: 200, pos: 600,
    strategies: ['SFP'], emotion: 'Nötr', quality: 'A', plan: 'yes', note: 'SFP sonrası' });
  await page.clock.setSystemTime(at(9, 10));
  await partialCloseUi(page, 'SOL', 190, 300, 'TP1');
  await page.clock.setSystemTime(at(10, 10));
  await partialCloseUi(page, 'SOL', 200, 300, 'TP2');
  await page.clock.setSystemTime(at(11, 10));
  await addTradeUi(page, { date: ymd(11), market: 'Hisse', symbol: 'THYAO', dir: 'long', entry: 300, sl: 285, tp: 330, pos: 1500,
    tf: 'D1', strategies: ['EMA Crossover'], emotion: 'Endişeli', quality: 'C', plan: 'yes', note: 'Kademeli alım planı' });
  await page.clock.setSystemTime(at(12, 10));
  await addPositionUi(page, 'THYAO', 290, 1000);
  await page.clock.setSystemTime(at(14, 17));
  await fullCloseUi(page, 'THYAO', { exit: 280, date: ymd(14), review: { again: 'partial', exit: 'late', plan: 'no' }, mistakes: ['Stop Yok Sayıldı'],
    note: 'Stop kaydırıldı' });
  await page.clock.setSystemTime(at(15, 10));
  await addTradeUi(page, { date: ymd(15), market: 'Forex', symbol: 'GBPUSD', dir: 'short', entry: 1.27, sl: 1.275, tp: 1.26, pos: 1000,
    strategies: ['RSI Uyumsuzluğu'], emotion: 'Kararsız', quality: 'B', plan: 'yes', note: 'BE çıkış',
    closed: { exit: 1.27, exitDate: ymd(15), review: { again: 'partial', exit: 'early', plan: 'yes' }, mistakes: ['Erken Çıkış'] } });
  await page.clock.setSystemTime(at(19, 10));
  await addTradeUi(page, { date: ymd(19), market: 'Emtia', preset: 'Altın', dir: 'long', entry: 2650, sl: 2620, tp: 2720, pos: 1200,
    strategies: ['News Trade', 'POC'], emotion: 'Coşkulu', quality: 'A', plan: 'yes', note: 'CVD + POC', image: img.g4 });

  await page.clock.setSystemTime(at(20, 21));
  await setCompactUi(page, true);
  await waitAllSynced(page);
  await typeDraftUi(page, { symbol: 'AVAXUSDT', dir: 'short', entry: 42.5, sl: 44, strategies: ['Breakout'], note: 'yarım kalan taslak (main)' });
  await settleCloud(page);

  const fx = await finish(page, appUrl, errors, blocked, 'main', {
    senaryo: 'Baştan girişli (uid-A) kullanıcı: 7 işlem (açık+kademe+kısmi, tam kapatma+review+kapanış görseli, formdan kapalı+inline review+görsel, '
      + 'kısmi çıkışlarla kapanan, kademe+zararla kapanan, BE, görselli açık), kompakt AÇIK, kaydedilmemiş taslak. Oturum açık kalır.',
  });
  await context.close();
  return fx;
}

// ── Senaryo 2: f4c0e58 (acil düzeltme öncesi) — localStorage döneminden göç, girişsiz kullanım, sonra giriş, sonra çıkış ──
async function scenarioPreHotfix(browser, base, img) {
  const { context, page, errors, blocked, appUrl } = await openLegacy(browser, base, 'prehotfix', { cloudInit: { persist: true } });
  // Daha eski sürümün (IndexedDB öncesi) bıraktığı veri: tradelog_v3 = F2 (eski şema: strategy, sayısal emotion, time, exitTime)
  await seedStorage(page, { localStorage: { tradelog_v3: JSON.stringify(F2) }, indexedDB: {} }, { seedUrl: appUrl + '__tohum__' });
  await page.goto(appUrl);
  await waitReady(page);
  await expect.poll(() => page.evaluate(() => trades.length)).toBe(3);

  await page.clock.setSystemTime(at(2, 10));
  await addTradeUi(page, { date: ymd(2), market: 'Kripto', preset: 'AVAX', dir: 'long', entry: 40, sl: 37, tp: 48, pos: 900,
    strategies: ['MSB Backtest'], emotion: 'Sakin', quality: 'A', plan: 'yes', note: 'Girişsiz kullanımda açık işlem', image: img.g1 });
  await page.clock.setSystemTime(at(3, 10));
  await addTradeUi(page, { date: ymd(3), market: 'Kripto', preset: 'XRP', dir: 'short', entry: 2.4, sl: 2.5, tp: 2.1, pos: 700,
    strategies: ['Haftalık H/L Likidite'], emotion: 'Nötr', quality: 'B', plan: 'yes', note: 'Likidite avı' });
  await page.clock.setSystemTime(at(4, 10));
  await addPositionUi(page, 'XRP', 2.45, 300);
  await page.clock.setSystemTime(at(5, 10));
  await partialCloseUi(page, 'XRP', 2.2, 400, 'yarısı');
  await page.clock.setSystemTime(at(7, 10));
  await fullCloseUi(page, 'XRP', { exit: 2.3, date: ymd(7), review: { again: 'yes', exit: 'early', plan: 'yes' }, mistakes: ['Erken Çıkış'], note: 'Kalan erken kapandı', image: img.g2 });
  await page.clock.setSystemTime(at(8, 10));
  await addTradeUi(page, { date: ymd(8), market: 'Endeks', symbol: 'NAS100', dir: 'long', entry: 21000, sl: 20800, tp: 21500, pos: 2500,
    strategies: ['Diğer'], emotion: 'Açgözlü', quality: 'C', plan: 'no', note: 'Plansız giriş',
    closed: { exit: 20850, exitDate: ymd(8), review: { again: 'no', exit: 'right', plan: 'no' }, mistakes: ['Plansız', 'Duygusal'], note: 'Ders: plan', image: img.g3 } });
  await page.clock.setSystemTime(at(9, 10));
  await setCompactUi(page, true);
  await setCompactUi(page, false); // kullanıcı denedi, geri kapattı → '0'

  // Giriş: yerel 6 işlem (3 eski + 3 yeni) buluta gönderilir, tradelog_sync_uid-A oluşur
  await page.clock.setSystemTime(at(10, 10));
  await signInUi(page, USER_A);
  await page.clock.setSystemTime(at(16, 10));
  await addTradeUi(page, { date: ymd(16), market: 'Emtia', preset: 'Gümüş', dir: 'long', entry: 31, sl: 30, tp: 34, pos: 1000,
    strategies: ['Hacim Uyumsuzluğu'], emotion: 'Özgüvenli', quality: 'A', plan: 'yes', note: 'Girişliyken eklendi', image: img.g4 });
  await page.clock.setSystemTime(at(17, 10));
  await partialCloseUi(page, 'GÜMÜŞ', 33, 500, 'TP1');
  await waitAllSynced(page);

  // Eski (f4c0e58) çıkış: yerel veri ve tradelog_sync_uid-A haritası CİHAZDA KALIR, oturum kapanır
  await page.clock.setSystemTime(at(18, 10));
  await signOutUi(page);
  await page.clock.setSystemTime(at(20, 22));
  await typeDraftUi(page, { symbol: 'LTCUSDT', entry: 105, sl: 99, strategies: ['Kırılım Backtest'], note: 'yarım kalan taslak (pre-hotfix)' });

  const fx = await finish(page, appUrl, errors, blocked, 'prehotfix', {
    senaryo: 'Eski localStorage dönemi verisi (tradelog_v3 = F2, 3 işlem) f4c0e58 ile IndexedDB\'ye göçtü; girişsiz 3 işlem (görselli açık, '
      + 'kademe+kısmi+tam kapatma+review+görsel, formdan kapalı+inline review+görsel); kompakt aç-kapa (\'0\'); uid-A ile giriş (hepsi gönderildi), '
      + 'girişliyken görselli işlem + kısmi çıkış; ESKİ çıkış davranışı: veri ve tradelog_sync_uid-A cihazda kaldı, oturum kapalı; kaydedilmemiş taslak.',
  });
  await context.close();
  return fx;
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tradelog-eski-'));
  const revs = { main: '8e2fdd9', prehotfix: 'f4c0e58' };
  const htmls = {};
  for (const [dir, rev] of Object.entries(revs)) {
    fs.mkdirSync(path.join(tmp, dir));
    htmls[dir] = execFileSync('git', ['show', `${rev}:index.html`], { cwd: ROOT, maxBuffer: 64 << 20 });
    fs.writeFileSync(path.join(tmp, dir, 'index.html'), htmls[dir]);
  }
  const imgDir = path.join(tmp, 'img');
  fs.mkdirSync(imgDir);
  const { proc, base } = await startServer(tmp);
  const browser = await chromium.launch();
  try {
    const p = await (await browser.newContext()).newPage();
    const img = {
      g1: await makeJpeg(p, path.join(imgDir, 'g1.jpg'), 'TEST GRAFİK 1', 200),
      g2: await makeJpeg(p, path.join(imgDir, 'g2.jpg'), 'TEST GRAFİK 2', 20),
      g3: await makeJpeg(p, path.join(imgDir, 'g3.jpg'), 'TEST GRAFİK 3', 120, 360, 240),
      g4: await makeJpeg(p, path.join(imgDir, 'g4.jpg'), 'TEST GRAFİK 4', 290, 400, 400),
    };
    fs.mkdirSync(LEGACY_DIR, { recursive: true });
    const out = [
      ['main-8e2fdd9.json', await scenarioMain(browser, base, img)],
      ['pre-hotfix-f4c0e58.json', await scenarioPreHotfix(browser, base, img)],
    ];
    for (const [name, fx] of out) {
      const file = path.join(LEGACY_DIR, name);
      fs.writeFileSync(file, JSON.stringify(fx, null, 1) + '\n');
      console.log(`${name}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB, ${fx.indexedDB.all.length} işlem, ls anahtarları: ${Object.keys(fx.localStorage).join(', ')}`);
    }
    fs.writeFileSync(path.join(LEGACY_DIR, 'main-8e2fdd9.index.html'), htmls.main);
  } finally {
    await browser.close();
    proc.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e); process.exit(1); });
