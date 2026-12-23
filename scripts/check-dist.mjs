// dist/ denetimi (CI ve `npm run check:dist`). Kart 5'ten itibaren (CDN'ler pakette, tembel parçalar):
//   node scripts/check-dist.mjs [klasör=dist] [--test]
//  1. manifest.json, icons/**, screenshots/** klasör kökünde aynı yolda ve bayt bayt aynı; icons/'ta fazladan dosya yok;
//     manifest'in başvurduğu her ikon ve ekran görüntüsü dosyası var.
//  2. sw.js = kökteki sw.js + BUILD_ASSETS listesi + BUILD_ID (başka hiçbir fark yok); önbellek adı tradelog-v4;
//     liste assets/ altındaki her dosyayı (.woff hariç) içeriyor, olmayan dosya içermiyor.
//     → çevrimdışı açılışta uygulama, stiller, fontlar, kırpma ve Excel parçaları önbellekte.
//  3. index.html: manifest/ikon/SW kaydı aynen; dış (http/https) betik/stil/font bağlantısı yok
//     (CDN'ler ve Google Fonts kaldırıldı); src/ referansı yok; başvurulan her assets/ dosyası var.
//  4. CSS'te dış url() yok; fontlar (Space Mono 400/700, Syne 400–800) woff2 olarak pakette.
//  5. Cropper ve SheetJS ayrı (tembel) parçalarda: index.html onları yüklemez/ön-yüklemez. SheetJS parçası
//     kurulu xlsx sürümünü (Kart 11: 0.20.3, ≥ 0.20.2) taşır.
//  6. Firebase: üretim derlemesinde (dist) kurulu npm firebase sürümü (Kart 3.2a: modüler 13.5.1) ilk yük
//     parçalarında ve test taklidi YOK; --test derlemesinde (dist-test) taklit VAR, gerçek SDK yok. Böylece iki derlemenin
//     tek farkı Firebase modülüdür.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const isTest = args.includes('--test');
const distName = args.find((a) => !a.startsWith('--')) || 'dist';
const dist = path.join(root, distName);
const problems = [];
const fail = (m) => problems.push(m);
const TEST_MARKER = '__TRADELOG_FIREBASE_TEST_DOUBLE__';
const FIREBASE_VERSION = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/firebase/package.json'), 'utf8')).version;

function listFiles(base, rel) {
  const abs = path.join(base, rel);
  return fs.statSync(abs).isDirectory()
    ? fs.readdirSync(abs).sort().flatMap((n) => listFiles(base, path.posix.join(rel, n)))
    : [rel];
}

// 1. manifest + ikonlar
for (const entry of ['manifest.json', 'icons', 'screenshots']) {
  for (const f of listFiles(root, entry)) {
    const out = path.join(dist, f);
    if (!fs.existsSync(out)) fail(`${distName}/${f} yok`);
    else if (!fs.readFileSync(out).equals(fs.readFileSync(path.join(root, f)))) fail(`${distName}/${f} kökteki ${f} ile aynı değil`);
  }
}
const extra = fs.existsSync(path.join(dist, 'icons'))
  ? fs.readdirSync(path.join(dist, 'icons')).filter((n) => !fs.existsSync(path.join(root, 'icons', n)))
  : [];
if (extra.length) fail(`${distName}/icons fazladan dosya: ${extra.join(', ')}`);
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
for (const { src } of [...(manifest.icons || []), ...(manifest.screenshots || [])]) {
  if (!fs.existsSync(path.join(dist, src))) fail(`manifest.json → ${src} ${distName}/ içinde yok`);
}

// 2. sw.js
const assetFiles = fs.existsSync(path.join(dist, 'assets')) ? listFiles(dist, 'assets') : [];
const rootSw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const distSw = fs.existsSync(path.join(dist, 'sw.js')) ? fs.readFileSync(path.join(dist, 'sw.js'), 'utf8') : '';
if (!distSw) fail(`${distName}/sw.js yok`);
if (!rootSw.includes("const CACHE_NAME = 'tradelog-v4';")) fail("sw.js: önbellek adı 'tradelog-v4' değil");
const m = distSw.match(/^const BUILD_ASSETS = (\[.*\]);$/m);
if (!m) fail(`${distName}/sw.js: BUILD_ASSETS listesi enjekte edilmemiş`);
else {
  const id = distSw.match(/^const BUILD_ID = '([0-9a-f]{12})';$/m);
  if (!id) fail(`${distName}/sw.js: BUILD_ID (12 haneli özet) enjekte edilmemiş`);
  else if (distSw.replace(m[0], 'const BUILD_ASSETS = [];').replace(id[0], "const BUILD_ID = '';") !== rootSw) {
    fail(`${distName}/sw.js: BUILD_ASSETS ve BUILD_ID dışında kökteki sw.js'ten farklı`);
  }
  const listed = JSON.parse(m[1]);
  const want = assetFiles.filter((f) => !f.endsWith('.woff')).map((f) => './' + f);
  const missing = want.filter((f) => !listed.includes(f));
  const ghost = listed.filter((f) => !want.includes(f));
  if (missing.length) fail(`sw.js önbellek listesinde eksik: ${missing.join(', ')}`);
  if (ghost.length) fail(`sw.js önbellek listesinde olmayan dosya: ${ghost.join(', ')}`);
}

// 3. index.html
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
for (const s of [
  '<link rel="manifest" href="manifest.json"',
  '<link rel="apple-touch-icon" href="icons/icon-192.png"',
  "navigator.serviceWorker.register('sw.js')",
]) if (!html.includes(s)) fail(`${distName}/index.html şunu içermiyor: ${s}`);
for (const [re, why] of [
  [/vite-ignore/, 'vite-ignore özniteliği çıktıda kalmış'],
  [/(src|href)="[^"]*\bsrc\//, 'kaynak (src/) referansı kalmış'],
  [/<(script|link)\b[^>]*\b(src|href)="(https?:)?\/\//i, 'dış betik/stil bağlantısı var'],
  [/fonts\.googleapis|fonts\.gstatic|cdnjs\.cloudflare|www\.gstatic\.com\/firebasejs/, 'CDN / Google Fonts adresi kalmış'],
]) if (re.test(html)) fail(`${distName}/index.html: ${why}`);
const refs = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((x) => x[1]);
for (const r of refs) if (!assetFiles.includes(r)) fail(`${distName}/index.html → ${r} yok`);
if (!refs.some((r) => r.endsWith('.js'))) fail(`${distName}/index.html: giriş betiği (assets/*.js) yok`);
if (!refs.some((r) => r.endsWith('.css'))) fail(`${distName}/index.html: stil dosyası (assets/*.css) yok`);
if (/<script>\s*\/\/ ═+/.test(html)) fail(`${distName}/index.html: eski satır içi uygulama betiği kalmış`);

// 4. CSS ve fontlar
const read = (f) => fs.readFileSync(path.join(dist, f), 'utf8');
const css = assetFiles.filter((f) => f.endsWith('.css'));
for (const f of css) if (/url\(\s*["']?(https?:)?\/\//.test(read(f))) fail(`${distName}/${f}: dış url() var`);
const fonts = assetFiles.filter((f) => f.endsWith('.woff2'));
for (const w of ['400', '700']) if (!fonts.some((f) => f.includes(`space-mono-latin-${w}-normal`))) fail(`Space Mono ${w} woff2 yok`);
for (const w of ['400', '500', '600', '700', '800']) if (!fonts.some((f) => f.includes(`syne-latin-${w}-normal`))) fail(`Syne ${w} woff2 yok`);
if (!css.some((f) => /font-family:\s*['"]Space Mono['"]/.test(read(f)) && /font-family:\s*['"]Syne['"]/.test(read(f)))) fail('@font-face (Space Mono / Syne) ilk yük CSS\'inde yok');

// 5. Tembel parçalar
const js = assetFiles.filter((f) => f.endsWith('.js'));
const initial = new Set(refs.filter((r) => r.endsWith('.js')));
const cropperChunk = js.find((f) => read(f).includes('cropper-container'));
// Kart 11 (A2-29): SheetJS 0.20.3 (vendor/ tarball'ı). Parça kurulu paketin sürümünü taşımalı ve sürüm ≥ 0.20.2
// olmalı (CVE-2023-30533 ≤0.19.2, CVE-2024-22363 ≤0.20.1).
const XLSX_VERSION = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/xlsx/package.json'), 'utf8')).version;
const [xa, xb, xc] = XLSX_VERSION.split('.').map(Number);
if (!(xa > 0 || xb > 20 || (xb === 20 && xc >= 2))) fail(`SheetJS ${XLSX_VERSION} güvenli değil (en az 0.20.2)`);
const esc = (v) => v.replace(/\./g, '\\.');
const xlsxChunk = js.find((f) => new RegExp(`\\.version\\s*=\\s*[\`"']${esc(XLSX_VERSION)}[\`"']`).test(read(f)));
if (!cropperChunk) fail('Cropper.js parçası bulunamadı');
else if (initial.has(cropperChunk)) fail(`Cropper ilk yükte (${cropperChunk}); tembel olmalı`);
if (!xlsxChunk) fail(`SheetJS ${XLSX_VERSION} parçası bulunamadı`);
else if (initial.has(xlsxChunk)) fail(`SheetJS ilk yükte (${xlsxChunk}); tembel olmalı`);
if (!css.some((f) => f.includes('cropper') && read(f).includes('.cropper-container'))) fail('Cropper CSS parçası bulunamadı');

// 6. Firebase
const initialCode = [...initial].map(read).join('\n');
const allCode = js.map(read).join('\n');
if (isTest) {
  if (!initialCode.includes(TEST_MARKER)) fail('test derlemesinde Firebase taklidi yok');
  if (allCode.includes('identitytoolkit.googleapis.com')) fail('test derlemesinde gerçek Firebase SDK var');
} else {
  if (allCode.includes(TEST_MARKER)) fail('ÜRETİM derlemesinde Firebase TEST TAKLİDİ var');
  if (![`"${FIREBASE_VERSION}"`, `\`${FIREBASE_VERSION}\``, `'${FIREBASE_VERSION}'`].some((q) => initialCode.includes(q))) fail(`Firebase ${FIREBASE_VERSION} ilk yük parçalarında yok`);
}

const left = fs.readdirSync(dist).filter((n) => !['index.html', 'sw.js', 'manifest.json', 'icons', 'screenshots', 'assets'].includes(n));
if (left.length) fail(`${distName}/ kökünde beklenmeyen çıktı: ${left.join(', ')}`);

if (problems.length) {
  console.error(`${distName} denetimi BAŞARISIZ:\n - ` + problems.join('\n - '));
  process.exit(1);
}
console.log(`${distName} denetimi tamam${isTest ? ' (test derlemesi)' : ''}: manifest/icons aynı; sw.js = kök + ${assetFiles.filter((f) => !f.endsWith('.woff')).length} önbellek girdisi; dış bağlantı yok; Cropper/SheetJS tembel; Firebase ${isTest ? 'taklit' : FIREBASE_VERSION}.`);
