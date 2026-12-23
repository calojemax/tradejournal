// Teste özel, kapatılabilir statik sunucu (tests/server.mjs'in ayrı bir süreci).
// Ortak webServer bütün işçilerce paylaşıldığı için kapatılamaz. "Sunucuya ulaşılamıyor" durumunu
// tarayıcı öykünmesi (context.setOffline) OLMADAN, gerçek bağlantı reddiyle üretmek için kullanılır.
// Kart 3.8 düzeltmesi: Playwright WebKit'te setOffline + service worker ile reload "WebKit encountered an
// internal error" veriyor (bkz. tests/smoke/pwa.spec.mjs TR-221); bu sunucu motordan bağımsız eşdeğer yoldur.
import { spawn } from 'node:child_process';
import net from 'node:net';

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

export async function geciciSunucu({ staticDir = process.env.STATIC_DIR || 'dist-test', basePath = '/tradejournal/' } = {}) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}${basePath}`;
  const child = spawn(process.execPath, ['tests/server.mjs'], {
    env: { ...process.env, PORT: String(port), STATIC_DIR: staticDir, BASE_PATH: basePath }, stdio: 'ignore',
  });
  const end = Date.now() + 15_000;
  for (;;) {
    try { if ((await fetch(url)).ok) break; } catch { /* henüz açılmadı */ }
    if (Date.now() > end) { child.kill(); throw new Error(`geçici sunucu açılmadı: ${url}`); }
    await new Promise(r => setTimeout(r, 100));
  }
  return {
    url,
    origin: new URL(url).origin,
    /** Süreci öldürür; dönüşte porta bağlantı reddedilir. */
    async kapat() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const bitti = new Promise(r => child.once('exit', r));
      child.kill('SIGKILL');
      await bitti;
    },
  };
}
