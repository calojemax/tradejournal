// TradeLog — Vite yapılandırması (Aşama 2, Kart 2: iskelet).
//
// Bu kartta amaç DAVRANIŞI DEĞİŞTİRMEDEN derlemek:
//  - Kökteki index.html giriş noktasıdır; satır içi <script>/<style> blokları ve CDN
//    <script src> etiketleri olduğu gibi kalır. Vite normalde satır içi CSS'i küçültür ve
//    manifest.json / icons/*.png bağlantılarını hash'li assets/ dosyalarına çevirir; bu
//    kartta istenmediği için `preserveSourceHtml` çıktı HTML'ini kaynakla birebir aynı yapar
//    ve yalnızca o dönüşümden doğan, artık referanssız assets/ dosyalarını siler.
//  - sw.js, manifest.json, icons/ dist/ köküne AYNI yollarla kopyalanır (`copyRootFiles`).
//    public/ klasörüne taşınmaz: kökteki dosyalar main'deki canlı Pages yayınını besliyor.
// Kod bölme / modüle geçiş sonraki kartlarda; o zaman preserveSourceHtml kaldırılacak.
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

function preserveSourceHtml() {
  return {
    name: 'tradelog:preserve-source-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(_opts, bundle) {
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') this.error('index.html çıktısı bulunamadı');
      const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
      html.source = source;
      // HTML dönüşümünden doğup artık hiçbir yerden referans almayan assets/ dosyalarını sil.
      const texts = Object.values(bundle)
        .map((o) => (o.type === 'chunk' ? o.code : typeof o.source === 'string' ? o.source : ''))
        .join('\n');
      for (const [name, out] of Object.entries(bundle)) {
        if (out.type === 'asset' && name.startsWith('assets/') && !texts.includes(path.posix.basename(name))) {
          delete bundle[name];
        }
      }
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  plugins: [copyRootFiles(), preserveSourceHtml()],
});
