// dist/ denetimi (CI ve `npm run check:dist`). Kart 3'ten itibaren dist/index.html kaynakla
// aynı değil (CSS/JS derlenip gömülüyor); bunun yerine canlıyı ilgilendiren sözleşme denetlenir:
//  1. sw.js, manifest.json, icons/** dist/ kökünde aynı yolda ve bayt bayt aynı.
//  2. index.html: manifest/ikon bağlantıları aynen, CDN etiketleri yerinde, src/ veya assets/
//     referansı yok (her şey gömülü → sw.js önbelleği çevrimdışı açılış için yeterli).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const problems = [];
const fail = (m) => problems.push(m);

function listFiles(rel) {
  const abs = path.join(root, rel);
  return fs.statSync(abs).isDirectory()
    ? fs.readdirSync(abs).sort().flatMap((n) => listFiles(path.posix.join(rel, n)))
    : [rel];
}
for (const entry of ['sw.js', 'manifest.json', 'icons']) {
  for (const f of listFiles(entry)) {
    const out = path.join(dist, f);
    if (!fs.existsSync(out)) fail(`dist/${f} yok`);
    else if (!fs.readFileSync(out).equals(fs.readFileSync(path.join(root, f)))) fail(`dist/${f} kökteki ${f} ile aynı değil`);
  }
}
const extra = fs.existsSync(path.join(dist, 'icons'))
  ? fs.readdirSync(path.join(dist, 'icons')).filter((n) => !fs.existsSync(path.join(root, 'icons', n)))
  : [];
if (extra.length) fail(`dist/icons fazladan dosya: ${extra.join(', ')}`);

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const must = [
  '<link rel="manifest" href="manifest.json"',
  '<link rel="apple-touch-icon" href="icons/icon-192.png"',
  "navigator.serviceWorker.register('sw.js')",
  'https://fonts.googleapis.com/css2?family=Space+Mono',
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.1/cropper.min.js"></script>',
  '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.1/cropper.min.css">',
  '<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>',
  '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>',
  '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>',
  '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>',
  '<style>',
  '<script type="module">',
];
for (const s of must) if (!html.includes(s)) fail(`dist/index.html şunu içermiyor: ${s}`);
for (const [re, why] of [
  [/vite-ignore/, 'vite-ignore özniteliği çıktıda kalmış'],
  [/(src|href)="[^"]*\bsrc\//, 'kaynak (src/) referansı kalmış'],
  [/(src|href)="[^"]*\bassets\//, 'assets/ referansı var (sw.js önbelleğinde olmaz)'],
]) if (re.test(html)) fail(`dist/index.html: ${why}`);
const modules = html.match(/<script type="module">/g) || [];
if (modules.length !== 1) fail(`dist/index.html: 1 gömülü modül betiği bekleniyordu, ${modules.length} var`);
if (/<script>\s*\/\/ ═+/.test(html)) fail('dist/index.html: eski satır içi uygulama betiği kalmış');
const left = fs.readdirSync(dist).filter((n) => !['index.html', 'sw.js', 'manifest.json', 'icons'].includes(n));
if (left.length) fail(`dist/ kökünde beklenmeyen çıktı: ${left.join(', ')}`);

if (problems.length) {
  console.error('dist denetimi BAŞARISIZ:\n - ' + problems.join('\n - '));
  process.exit(1);
}
console.log('dist denetimi tamam: sw.js, manifest.json, icons/ aynı; index.html sözleşmesi sağlanıyor.');
