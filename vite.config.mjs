// TradeLog — Vite yapılandırması (Aşama 2, Kart 3: CSS ayrımı + tek legacy modül).
//
//  - Kökteki index.html Vite girişidir: stiller src/styles/main.css'ten, uygulama kodu
//    src/main.js → src/legacy/app.js ES modülünden gelir. CDN <script src> etiketleri ve
//    Google Fonts HTML'de kalır (Vite dış URL'lere dokunmaz).
//  - manifest.json ve icons/icon-192.png bağlantıları kaynakta `vite-ignore` ile işaretli;
//    Vite bunları hash'lemez, özniteliği çıktıdan siler, href aynen kalır.
//  - sw.js, manifest.json, icons/ dist/ köküne AYNI yollarla kopyalanır (`copyRootFiles`).
//    public/ klasörüne taşınmaz: kökteki dosyalar main'deki canlı Pages yayınını besliyor.
//  - Derlenen JS/CSS dist/index.html'e gömülür (`inlineEntryAssets`, gerekçesi aşağıda).
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// dist/ köküne aynen kopyalanacak dosya ve klasörler (yol değişmez).
const ROOT_COPIES = ['sw.js', 'manifest.json', 'icons'];

function listFiles(rel) {
  const abs = path.join(root, rel);
  if (fs.statSync(abs).isDirectory()) {
    return fs.readdirSync(abs).sort().flatMap((name) => listFiles(path.posix.join(rel, name)));
  }
  return [rel];
}

function copyRootFiles() {
  return {
    name: 'tradelog:copy-root-files',
    apply: 'build',
    buildStart() {
      for (const entry of ROOT_COPIES) for (const f of listFiles(entry)) this.addWatchFile(path.join(root, f));
    },
    generateBundle() {
      for (const entry of ROOT_COPIES) {
        for (const fileName of listFiles(entry)) {
          this.emitFile({ type: 'asset', fileName, source: fs.readFileSync(path.join(root, fileName)) });
        }
      }
    },
  };
}

// Derlenen giriş JS'ini ve CSS'ini dist/index.html'e satır içi gömer (geçici, Kart 3).
// Neden: sw.js (kökteki canlı dosya, değiştirilmiyor) yalnızca './', './index.html' ve
// './manifest.json'ı önbelleğe alıyor. assets/*.js|css ayrı dosya kalırsa ilk ziyaretten
// sonra çevrimdışı açılışta stiller ve uygulama kodu gelmez (ölçüldü: CSS 0 kural).
// Gömme ile index.html eskisi gibi kendi kendine yeterli kalır. SW önbellek listesi
// derlemeden üretilince (vite-plugin-pwa / injectManifest kartı) bu eklenti kaldırılır.
function inlineEntryAssets() {
  return {
    name: 'tradelog:inline-entry-assets',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') this.error('index.html çıktısı bulunamadı');
      let out = String(html.source);
      const take = (rel) => {
        const name = rel.replace(/^\.\//, '');
        const item = bundle[name];
        if (!item) this.error(`gömülecek dosya bulunamadı: ${name}`);
        delete bundle[name];
        return item.type === 'chunk' ? item.code : String(item.source);
      };
      out = out.replace(/<link rel="stylesheet" crossorigin href="(\.\/assets\/[^"]+\.css)">/g, (_m, href) => {
        const css = take(href);
        if (/<\/style/i.test(css)) this.error(`${href} içinde </style var; gömülemez`);
        return `<style>${css}</style>`;
      });
      out = out.replace(/<script type="module" crossorigin src="(\.\/assets\/[^"]+\.js)"><\/script>/g, (_m, src) => {
        const code = take(src);
        if (/<\/script/i.test(code)) this.error(`${src} içinde </script var; gömülemez`);
        return `<script type="module">${code}</script>`;
      });
      if (/assets\//.test(out)) this.error('index.html hâlâ assets/ referansı içeriyor (gömülemeyen dosya var)');
      const left = Object.keys(bundle).filter((n) => n.startsWith('assets/'));
      if (left.length) this.error(`gömülmeyen derleme çıktısı kaldı: ${left.join(', ')} — sw.js önbelleği bunları kapsamıyor`);
      html.source = out;
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Kaynak kod en fazla ES2020 sözdizimi kullanıyor (?. ve ??). Küçültücü varsayılan hedefte
    // &&= / ||= (ES2021) üretiyordu; bu, desteklenen tarayıcı tabanını sessizce yükseltirdi.
    target: 'es2020',
    // CSS küçültme kapalı: CSS çıktıda kaynakla birebir kalsın (Kart 3 = davranış değişmez).
    // Görsel karşılaştırmada küçültülmüş CSS ile + Ekle ekranında 4 pikselde ±1 RGB fark görüldü,
    // ama aynı bölge eski (satır içi) sürümde de koşudan koşuya değişiyor; yani kanıt kesin değil.
    // Maliyeti ~0,8 KB gzip. CSS bölme kartında (K8) görsel karşılaştırmayla açılması önerilir.
    cssMinify: false,
  },
  plugins: [copyRootFiles(), inlineEntryAssets()],
});
