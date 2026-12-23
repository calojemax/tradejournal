// TradeLog — Vite yapılandırması (Aşama 2, Kart 5: CDN bağımlılıkları pakette, tembel parçalar).
//
//  - Kökteki index.html Vite girişidir: stiller src/styles/{fonts,main}.css'ten, uygulama kodu
//    src/main.js'ten gelir. Firebase (modüler), Cropper.js, SheetJS ve fontlar npm paketlerinden
//    derlenir; HTML'de dış (CDN / Google Fonts) bağlantı kalmadı.
//  - Cropper.js (+CSS) ve SheetJS dinamik import ile ayrı parçalarda (src/lib/lazy-deps.js).
//  - manifest.json ve icons/icon-192.png bağlantıları kaynakta `vite-ignore` ile işaretli;
//    Vite bunları hash'lemez, özniteliği çıktıdan siler, href aynen kalır.
//  - manifest.json, icons/, screenshots/ dist/ köküne AYNI yollarla kopyalanır (`copyRootFiles`). public/ klasörüne
//    taşınmaz: kökteki dosyalar main'deki canlı Pages yayınını besliyor.
//  - dist/sw.js = kökteki sw.js + derlenen dosyaların listesi + derleme özeti (`swPrecache`, gerekçesi aşağıda).
//  - `vite build --mode test` → dist-test/: tek fark src/sync/firebase-sdk.js yerine Firebase test
//    taklidinin konmasıdır (`firebaseTestDouble`). Playwright testleri bu çıktıya karşı koşar.
import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));

// dist/ köküne aynen kopyalanacak dosya ve klasörler (yol değişmez). sw.js ayrıca ele alınır.
// screenshots/: manifest.json'daki ekran görüntüsü (Kart 8, scripts/make-screenshot.mjs üretir).
// hesap-silme.html: Play'in uygulama dışı hesap silme sayfası (Kart 3.4; tek başına, betiksiz statik sayfa).
const ROOT_COPIES = ['manifest.json', 'icons', 'screenshots', 'hesap-silme.html'];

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

// Kökteki sw.js yalnızca './', './index.html', './manifest.json'ı kuruluşta önbelleğe alır; diğer
// aynı-origin GET'leri ilk istekte (network-first) önbelleğe girer. Ancak ilk ziyarette sayfa SW
// denetiminden ÖNCE yüklenir (giriş JS/CSS'i önbelleğe girmez — Kart 3'te ölçüldü) ve tembel
// parçalar (Cropper, SheetJS) ile o ekranda kullanılmayan font dosyaları hiç istenmez. Bu yüzden
// derlemedeki her dosya dist/sw.js'teki BUILD_ASSETS listesine yazılır ve kuruluşta önceden
// önbelleğe alınır. .woff (woff2'nin eski yedeği; woff2 destekleyen tarayıcı indirmez) listeye girmez.
// Kart 8 (A2-07): BUILD_ID = derlemenin tamamının (index.html, manifest, assets/…) özeti. Yalnızca
// index.html değişse bile dist/sw.js bayt olarak değişir → tarayıcı yeni SW'yi kurar ve çevrimdışı
// kabuğu (index.html) kendi parçalarıyla birlikte yeniden önbelleğe alır. Güncelleme akışı sw.js'te.
const SW_PLACEHOLDER = 'const BUILD_ASSETS = [];';
const SW_ID_PLACEHOLDER = "const BUILD_ID = '';";
export const precacheable = (name) => name.startsWith('assets/') && !name.endsWith('.woff') && !name.endsWith('.map');

function buildId(bundle) {
  const h = crypto.createHash('sha256');
  for (const name of Object.keys(bundle).sort()) {
    if (name === 'sw.js') continue;
    const o = bundle[name];
    h.update(name).update('\0').update(o.type === 'chunk' ? o.code : o.source).update('\0');
  }
  return h.digest('hex').slice(0, 12);
}

function swPrecache() {
  return {
    name: 'tradelog:sw-precache',
    apply: 'build',
    enforce: 'post',
    buildStart() { this.addWatchFile(path.join(root, 'sw.js')); },
    generateBundle(_opts, bundle) {
      const src = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
      for (const ph of [SW_PLACEHOLDER, SW_ID_PLACEHOLDER]) {
        if (src.split(ph).length !== 2) this.error(`sw.js içinde tam bir kez "${ph}" bekleniyordu`);
      }
      if (!bundle['index.html']) this.error('index.html derleme çıktısında yok (BUILD_ID hesaplanamaz)');
      const assets = Object.keys(bundle).filter(precacheable).sort().map((n) => './' + n);
      if (!assets.length) this.error('önbelleğe alınacak derleme çıktısı bulunamadı');
      const out = src
        .replace(SW_PLACEHOLDER, `const BUILD_ASSETS = ${JSON.stringify(assets)};`)
        .replace(SW_ID_PLACEHOLDER, `const BUILD_ID = '${buildId(bundle)}';`);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: out });
    },
  };
}

// Test derlemesi: Firebase SDK yüzeyinin (src/sync/firebase-sdk.js) yerine tarayıcı içi taklit (tests/helpers/firebase-sdk.fake.js).
// Testler gerçek Firebase'e hiç bağlanmaz; taklit eskiden gstatic isteği yönlendirilerek veriliyordu.
const FIREBASE_SDK = path.join(root, 'src/sync/firebase-sdk.js');
const FIREBASE_FAKE = path.join(root, 'tests/helpers/firebase-sdk.fake.js');
function firebaseTestDouble() {
  return {
    name: 'tradelog:firebase-test-double',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !source.includes('firebase-sdk')) return null;
      const r = await this.resolve(source, importer, { ...options, skipSelf: true });
      return r && path.normalize(r.id) === FIREBASE_SDK ? FIREBASE_FAKE : null;
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    outDir: mode === 'test' ? 'dist-test' : 'dist',
    emptyOutDir: true,
    // Kaynak kod en fazla ES2020 sözdizimi kullanıyor (?. ve ??). Küçültücü varsayılan hedefte
    // &&= / ||= (ES2021) üretiyordu; bu, desteklenen tarayıcı tabanını sessizce yükseltirdi.
    target: 'es2020',
    // CSS küçültme kapalı: CSS çıktıda kaynakla birebir kalsın (Kart 3 = davranış değişmez).
    // Görsel karşılaştırmada küçültülmüş CSS ile + Ekle ekranında 4 pikselde ±1 RGB fark görüldü,
    // ama aynı bölge eski (satır içi) sürümde de koşudan koşuya değişiyor; yani kanıt kesin değil.
    // Maliyeti ~0,8 KB gzip. CSS bölme kartında (K8) görsel karşılaştırmayla açılması önerilir.
    cssMinify: false,
    // Font dosyaları (woff2 ~10–25 KB) da ayrı dosya kalsın; satır içi base64 CSS'i şişirir.
    assetsInlineLimit: 0,
    // Kart 3.4 / A3-15: Firebase artık ilk yükte değil (src/sync/firebase-sdk.js kapısı, dinamik import). Firestore
    // parçası tek bir üst akış modülünden (@firebase/firestore dist/common-*.esm.js, 1,25 MB küçültülmemiş) geliyor ve
    // küçültülünce ~550 KB; paketleyici bir modülü bölemez. Bu parça YALNIZCA oturum açıkken tembel yüklenir ve SW
    // ön önbelleğindedir. Uyarı sınırı bu yüzden 600 KB; ilk yük bütçesini ayrıca scripts/check-dist.mjs denetler
    // (ilk yük JS'inde Firebase yok, toplam ≤ 160 KB ham). Sınırı aşan YENİ bir parça yine uyarı verir.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Firebase üç ayrı, tembel parçada (uygulama kodu değişince kullanıcı Firebase'i yeniden indirmez):
        //   firebase-firestore: yalnızca oturum açıkken; firebase-auth: oturum varsa hemen, yoksa boşta;
        //   firebase-app: ikisinin ortak çekirdeği (@firebase/app, util, component, logger, idb).
        codeSplitting: {
          groups: [
            { name: 'firebase-firestore', priority: 1, test: /node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|firebase[\\/]firestore)[\\/]|src[\\/]sync[\\/]firebase-sdk-firestore\.js$/ },
            { name: 'firebase-auth', priority: 2, test: /node_modules[\\/](@firebase[\\/]auth|firebase[\\/]auth)[\\/]|src[\\/]sync[\\/]firebase-sdk-auth\.js$/ },
            { name: 'firebase-app', priority: 3, test: /node_modules[\\/](@firebase[\\/](app|util|component|logger)|firebase[\\/]app|idb)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [...(mode === 'test' ? [firebaseTestDouble()] : []), copyRootFiles(), swPrecache()],
}));
