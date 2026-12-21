// Küçük statik sunucu (bağımlılıksız). Playwright bunu STATIC_DIR=dist ile başlatır.
// GitHub Pages'teki gibi uygulamayı bir alt yolda yayınlar (varsayılan /tradejournal/),
// böylece göreli yollar ve service worker kapsamı gerçekçi test edilir.
//   STATIC_DIR  sunulacak klasör (doğrudan çalıştırınca varsayılan: repo kökü; Kart 3'ten beri
//               kök index.html derlenmeden çalışmaz, `STATIC_DIR=dist npm run serve` kullanın)
//   PORT        dinlenecek port (varsayılan: 4173)
//   BASE_PATH   alt yol (varsayılan: /tradejournal/)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.env.STATIC_DIR || path.join(here, '..'));
const port = Number(process.env.PORT || 4173);
let base = process.env.BASE_PATH || '/tradejournal/';
if (!base.endsWith('/')) base += '/';

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let p = decodeURIComponent(url.pathname);
  if (p === base.slice(0, -1)) { res.writeHead(301, { Location: base }); return res.end(); }
  if (!p.startsWith(base)) { res.writeHead(404); return res.end('not found'); }
  p = p.slice(base.length);
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const file = path.resolve(root, p);
  if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(port, '127.0.0.1', () => console.log(`[server] ${root} → http://127.0.0.1:${port}${base}`));
