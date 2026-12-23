// Kart 3.8 — Android duman testi için "cihaz" soyutlaması.
//
// İki arka uç:
//   adb   (varsayılan, CI): emülatördeki debug APK. WebView'a Chrome DevTools protokolüyle bağlanılır:
//         uygulama süreci `@webview_devtools_remote_<pid>` soyut UNIX soketini açar (debug derlemede
//         Capacitor WebView hata ayıklamasını kendiliğinden açar: CapConfig, FLAG_DEBUGGABLE), bu soket
//         `adb forward tcp:<port> localabstract:webview_devtools_remote_<pid>` ile bilgisayara taşınır
//         ve Playwright `chromium.connectOverCDP` ile bağlanır.
//   yerel (ANDROID_E2E_YEREL=1): Android SDK olmayan ortamda akışı denemek için. dist/ yerel sunucuda
//         sunulur, Playwright'ın Chromium'u --remote-debugging-port ile AYRI süreç olarak açılır ve aynı
//         connectOverCDP yolu kullanılır. Kapat-aç = süreci öldürüp aynı profil klasörüyle yeniden açmak.
//         Geri tuşu ve yerel kabuğa özgü denetimler bu modda atlanır (testlerde nedeniyle).
//
// Gerçek Firebase'e istek gitmemesi için: adb modunda emülatör uçak modunda (internet yok); ayrıca
// testler WebView'ın yaptığı her isteği kaydeder (ağ özeti).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

export const PAKET = process.env.ANDROID_PAKET || 'com.calojemax.tradelog';
export const YEREL = process.env.ANDROID_E2E_YEREL === '1';
const ADB = process.env.ADB || 'adb';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function poll(fn, { timeout = 60_000, interval = 500, msg = 'koşul' } = {}) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try { const v = await fn(); if (v) return v; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error(`${msg}: ${timeout} ms içinde sağlanmadı${last ? ` (${last.message})` : ''}`);
    await sleep(interval);
  }
}

export function adb(args, { encoding = 'utf8', check = true } = {}) {
  const r = spawnSync(ADB, args, { encoding, maxBuffer: 64 * 1024 * 1024 });
  if (check && r.status !== 0) {
    throw new Error(`adb ${args.join(' ')} → ${r.status}: ${r.stderr || ''}${r.error ? r.error.message : ''}`);
  }
  return r.stdout;
}

class AdbCihaz {
  constructor() { this.port = null; this.appPrefix = 'https://localhost'; }
  async temizle() { adb(['shell', 'pm', 'clear', PAKET]); }
  async ac() {
    // -W: etkinlik çizilene kadar bekler (soğuk açılış süresi "TotalTime" satırında)
    const out = adb(['shell', 'am', 'start', '-W', '-n', `${PAKET}/.MainActivity`]);
    const m = /TotalTime:\s*(\d+)/.exec(out);
    return { acilisMs: m ? Number(m[1]) : null };
  }
  async kapat() { adb(['shell', 'am', 'force-stop', PAKET]); }
  pid() { return adb(['shell', 'pidof', PAKET], { check: false }).trim().split(/\s+/)[0] || null; }
  async cdpUrl() {
    const pid = await poll(() => this.pid(), { timeout: 30_000, msg: 'uygulama süreci' });
    const soket = `webview_devtools_remote_${pid}`;
    await poll(() => adb(['shell', 'cat', '/proc/net/unix']).includes(`@${soket}`),
      { timeout: 60_000, msg: `${soket} soketi (debug derlemede WebView hata ayıklaması açık mı?)` });
    if (this.port) adb(['forward', '--remove', `tcp:${this.port}`], { check: false });
    this.port = await freePort();
    adb(['forward', `tcp:${this.port}`, `localabstract:${soket}`]);
    return `http://127.0.0.1:${this.port}`;
  }
  async geri() { adb(['shell', 'input', 'keyevent', '4']); }
  /** Ön plandaki (resumed) etkinliğin paketi */
  onPlandaki() {
    const out = adb(['shell', 'dumpsys', 'activity', 'activities']);
    const m = /(?:mResumedActivity|topResumedActivity|ResumedActivity)[^\n]*?\s([\w.]+)\/[\w.$]+/.exec(out);
    return m ? m[1] : null;
  }
  ekranGoruntusu(dosya) { fs.writeFileSync(dosya, adb(['exec-out', 'screencap', '-p'], { encoding: 'buffer' })); }
  async bitir() { if (this.port) adb(['forward', '--remove', `tcp:${this.port}`], { check: false }); }
}

class YerelCihaz {
  constructor() {
    this.profil = fs.mkdtempSync(path.join(os.tmpdir(), 'tradelog-android-yerel-'));
    this.sunucu = null; this.tarayici = null; this.cdpPort = null; this.appPrefix = null;
  }
  async sunucuyuBaslat() {
    if (this.sunucu) return;
    const port = await freePort();
    this.appPrefix = `http://127.0.0.1:${port}/tradejournal/`;
    this.sunucu = spawn(process.execPath, ['tests/server.mjs'], {
      env: { ...process.env, PORT: String(port), STATIC_DIR: process.env.STATIC_DIR || 'dist' }, stdio: 'ignore',
    });
    await poll(() => fetch(this.appPrefix).then(r => r.ok), { timeout: 15_000, msg: 'yerel sunucu' });
  }
  async temizle() { fs.rmSync(this.profil, { recursive: true, force: true }); fs.mkdirSync(this.profil); }
  async ac() {
    await this.sunucuyuBaslat();
    this.cdpPort = await freePort();
    const t0 = Date.now();
    this.tarayici = spawn(chromium.executablePath(), [
      '--headless=new', `--remote-debugging-port=${this.cdpPort}`, `--user-data-dir=${this.profil}`,
      '--no-first-run', '--no-default-browser-check', '--lang=tr-TR', '--window-size=412,915',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-proxy-server',
      '--disable-background-networking', '--disable-component-update',
      ...(process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []),   // kapsayıcıda root
      this.appPrefix,
    ], { stdio: 'ignore' });
    await poll(() => fetch(`http://127.0.0.1:${this.cdpPort}/json/version`).then(r => r.ok), { timeout: 30_000, msg: 'yerel CDP' });
    return { acilisMs: Date.now() - t0 };
  }
  async kapat() {
    if (!this.tarayici) return;
    const p = this.tarayici; this.tarayici = null;
    const bitti = new Promise(r => p.once('exit', r));
    p.kill('SIGTERM');
    await Promise.race([bitti, sleep(10_000)]);
  }
  async cdpUrl() { return `http://127.0.0.1:${this.cdpPort}`; }
  async geri() { throw new Error('yerel modda donanım geri tuşu yok'); }
  onPlandaki() { return null; }
  ekranGoruntusu() { /* yerel modda yalnızca sayfa görüntüsü alınır */ }
  async bitir() {
    await this.kapat();
    if (this.sunucu) this.sunucu.kill();
    fs.rmSync(this.profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

export function cihazOlustur() { return YEREL ? new YerelCihaz() : new AdbCihaz(); }

/**
 * Açık uygulamaya CDP ile bağlanır; uygulama sayfasını (Capacitor: https://localhost/) bulur ve
 * olay dinleyicilerini kurar. ag/hatalar/bilinen/yanitlar dizileri çağıranındır (kapat-aç boyunca birikir).
 */
export async function baglan(cihaz, { ag, hatalar, bilinen = [], yanitlar = [] }) {
  const url = await cihaz.cdpUrl();
  await poll(() => fetch(`${url}/json/version`).then(r => r.ok), { timeout: 30_000, msg: 'CDP /json/version' });
  // noDefaults: varsayılan bağlama indirme davranışı vb. uygulanmaz (WebView'da Browser.setDownloadBehavior yok;
  // Playwright'ın kendi _android WebView yolu da bunu atlar). Uygulama olduğu gibi gözlemlenir.
  const browser = await chromium.connectOverCDP(url, { timeout: 30_000, noDefaults: true });
  const page = await poll(() => {
    const pages = browser.contexts().flatMap(c => c.pages());
    return pages.find(p => p.url().startsWith(cihaz.appPrefix));
  }, { timeout: 30_000, msg: `${cihaz.appPrefix} sayfası` });
  const ctx = page.context();
  const dis = u => /^https?:$/.test(u.protocol) && !(cihaz.appPrefix && (u.href.startsWith(cihaz.appPrefix) || u.origin === new URL(cihaz.appPrefix).origin));
  ctx.on('request', r => {
    const u = new URL(r.url());
    if (dis(u)) ag.push({ url: r.url(), yontem: r.method(), tur: r.resourceType(), sonuc: 'istek' });
  });
  ctx.on('requestfailed', r => {
    const u = new URL(r.url());
    if (dis(u)) ag.push({ url: r.url(), yontem: r.method(), tur: r.resourceType(), sonuc: `başarısız: ${r.failure()?.errorText}` });
  });
  // 4xx/5xx yanıtlar URL'leriyle (konsoldaki "Failed to load resource" iletisi URL taşımayabilir).
  ctx.on('response', r => { if (r.status() >= 400) yanitlar.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const url = (m.location && m.location().url) || '';
    const b = /^Failed to load resource/.test(m.text()) && BILINEN_GURULTU.find(x => x.url.test(url));
    if (b) bilinen.push(`${m.text()} [${url}] — ${b.neden}`);
    else hatalar.push(`konsol: ${m.text()}${url ? ` [${url}]` : ''}`);
  });
  page.on('pageerror', e => hatalar.push(`sayfa: ${String(e && e.stack || e)}`));
  return { browser, page };
}

/**
 * Uygulamadan değil yerel kabuktan gelen, bilinen konsol iletileri. DAR tutulur: tam URL eşleşmesi.
 * Konsol hatası denetiminden düşülür ama ag-ozeti.json'da ve iş özetinde "bilinen" olarak listelenir.
 *  - /favicon.ico: index.html'de <link rel="icon"> yok → WebView /favicon.ico ister. Capacitor 9
 *    WebViewLocalServer bu yola bilerek GÖVDESİZ yanıt döndürür (`new WebResourceResponse("image/png", null, null)`,
 *    WebViewLocalServer.java ~satır 525); WebView gövdesiz yanıtı 404 sayar ve konsola
 *    "Failed to load resource: … 404" yazar. Uygulama davranışını etkilemez. Kalıcı çözüm (index.html'e
 *    rel="icon" eklemek) uygulama ekibinde; eklendiğinde bu satır gereksizleşir.
 */
export const BILINEN_GURULTU = [
  { url: /^https:\/\/localhost\/favicon\.ico$/, neden: 'Capacitor favicon gövdesiz yanıtı (index.html\'de rel="icon" yok)' },
];
