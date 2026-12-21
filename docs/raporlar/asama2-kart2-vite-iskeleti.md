# Aşama 2 — Kart 2: Vite iskeleti

Dal: `app-store` · Tarih: 2026-12-21 · Plan: `asama1-vite-gecis-plani.md` adım 0–2

## Özet

- `vite@8.4.5` sabit sürümle devDependency olarak eklendi. Bu sürüm plan §3'teki sürümle aynı ve `npm view vite version` ile doğrulandı. Yerel Node 22.23.5, CI'da `node-version: 22`.
- `vite build` bir `dist/` üretiyor. **`dist/index.html` kök `index.html` ile bayt bayt aynı** (`cmp` sessiz). `sw.js`, `manifest.json` ve `icons/*` de `dist/` köküne aynı yollarla ve aynı içerikle kopyalanıyor.
- Playwright takımı kaynağa karşı 52/52 ve `dist/`'e karşı 52/52 geçti, ikisi de 2'şer kez koşuldu.
- `index.html`, `sw.js`, `manifest.json` ve `icons/` değişmedi: `git diff b5ee076 -- index.html sw.js manifest.json icons` boş. localStorage ve IndexedDB anahtarlarına, `sw.js` yoluna, `tradelog-v3` önbellek adına ve manifest `id`'sine dokunulmadı.

## Commit'ler

| Commit | İçerik |
|---|---|
| `390e9aa` | vite 8.4.5 devDep, npm script'leri, `.gitignore`'a `dist/` |
| `fff92db` | `vite.config.mjs` (base `./`, `dist/`, kök dosyaları kopyalama, kaynak HTML'i koruma) |
| `84bca5a` | CI: `npm run build`, çıktı eşdeğerlik denetimi ve `dist/`'e karşı test koşusu |
| (bu rapor) | `docs/raporlar/asama2-kart2-vite-iskeleti.md` |

Push yapılmadı. main'e ve Pages ayarına dokunulmadı.

## Nasıl çalıştırılır

```bash
npm ci
npm run dev          # Vite geliştirme sunucusu (kök index.html)
npm run build        # dist/ üretir
npm run preview      # dist/'i http://localhost:4173/ altında sunar (base './' sayesinde çalışır)
npm test             # Playwright, kaynağa (repo kökü) karşı, /tradejournal/ alt yolunda
npm run test:dist    # önce build, sonra Playwright dist/'e karşı (STATIC_DIR=dist PORT=4174)
```

`test:dist` bilinçli olarak **4174** portunu kullanıyor. Yerelde `reuseExistingServer` açık olduğu için 4173'te kaynağı sunan bir sunucu açık kalmışsa, testler fark edilmeden kaynağa karşı koşabilirdi. Ayrı port bu karışıklığı önlüyor. CI'da `CI=1` olduğu için zaten yeniden kullanım yok.

## vite.config.mjs: neden iki küçük eklenti?

Uzantı `.mjs`. `package.json`'a `"type": "module"` eklenmedi; böylece mevcut dosyaların modül türü değişmiyor ve Vite'ın CJS uyarısı da çıkmıyor.

1. **`tradelog:copy-root-files`**: `generateBundle` içinde `sw.js`, `manifest.json` ve `icons/**` dosyalarını `emitFile({ fileName })` ile `dist/` köküne aynı yollarla yazıyor. `public/` klasörü yok, kökteki dosyalar yerinde duruyor. Kopyalanan dosyalar build çıktı listesinde de görünüyor.
2. **`tradelog:preserve-source-html`** (`enforce: 'post'`): Vite'ın HTML hattı, satır içi script'leri ve CDN `<script src>` etiketlerini zaten olduğu gibi bırakıyor, ama kaynak HTML'i iki noktada **değiştiriyordu**. Eklentisiz ilk derlemede görülen farklar:
   - `<link rel="manifest" href="manifest.json">` → `./assets/manifest-DLwTciDv.json`, ve `apple-touch-icon` → `./assets/icon-192-B8nDjEHy.png`. Hash'li kopyalar üretiyordu. Bu, manifest URL'sini değiştirir; PWA kurulumu ve manifest kimliği açısından riskli.
   - Satır içi `<style>` bloğu (kaynakta 358 satır) lightningcss ile tek satıra küçültülüyordu (ör. `#00ff88` → `#0f8`).

   Eklenti, çıktıdaki `index.html`'i kaynak dosyanın içeriğiyle değiştiriyor. Ardından bu dönüşümden doğan ve artık hiçbir yerden referans almayan `assets/*` dosyalarını siliyor. Sonuçta `dist/` içinde `assets/` klasörü oluşmuyor.

   **Bu geçici bir koruma.** Kod modüllere bölünüp `<script type="module" src="/src/main.js">` girişine geçildiğinde (plan adım 3) eklenti kaldırılmalı. O noktada manifest ve ikon bağlantılarının hash'lenmemesi için ya `vite-ignore` özniteliği ya da `public/` stratejisi seçilmeli (bkz. sonraki kart notları).

## dist/ ile kaynak arasındaki farklar

```
$ npm run build
dist/sw.js                 1.01 kB
dist/manifest.json         1.24 kB
dist/icons/icon-72.png … icon-512.png
dist/index.html          193.97 kB

$ cmp index.html dist/index.html && cmp sw.js dist/sw.js && cmp manifest.json dist/manifest.json && diff -r icons dist/icons
(çıktı yok → hepsi aynı)
```

**Fark yok.** `dist/` = `index.html` + `sw.js` + `manifest.json` + `icons/` (5 PNG). Bu eşdeğerlik CI'da ayrı bir adımla da denetleniyor. İleride bir Vite sürüm yükseltmesi HTML'i istemeden değiştirirse CI kırmızıya döner.

Ek kontrol: `STATIC_DIR=dist` ile sunucu `/tradejournal/`, `/tradejournal/sw.js`, `/tradejournal/manifest.json` ve `/tradejournal/icons/icon-512.png` için 200 döndü. Canlıdaki URL düzeni korunuyor.

## Test sonuçları (Playwright 1.63.0, desktop-chromium, `CI=1`, retries 0)

| Koşu | Hedef | Sonuç |
|---|---|---|
| 1 | kaynak (repo kökü) | 52 passed (22.9 s) |
| 2 | kaynak | 52 passed (20.9 s) |
| 1 | `STATIC_DIR=dist` | 52 passed (22.5 s) |
| 2 | `STATIC_DIR=dist` | 52 passed (22.2 s) |
| ek | `npm run test:dist` (build dahil) | 52 passed (20.2 s) |

`npm ci` temiz kurulumdan sonra build tekrarlandı; sonuç aynı. Workflow YAML'ı ayrıştırılarak doğrulandı. CI gerçekte koşulmadı, çünkü push yapılmadı.

## CI değişikliği (`.github/workflows/test.yml`)

Tetikleyiciler aynı kaldı: yalnızca `app-store` push ve PR. Sıra şöyle:

1. Testler (kaynak)
2. `npm run build`
3. Eşdeğerlik denetimi (`cmp`/`diff -r`)
4. Testler (dist), `STATIC_DIR=dist`, `PORT=4174`

## Riskler

- **Koruma eklentisi Vite'ın HTML işini bilerek atıyor.** Bu kartta istenen de buydu: davranış birebir aynı. Yine de "Vite derliyor" ifadesi şimdilik "Vite paketliyor ve kopyalıyor" anlamına geliyor. Gerçek dönüşüm adım 3'te başlayacak.
- `package-lock.json`, rolldown/lightningcss için platforma özel isteğe bağlı ikili paketler içeriyor (yaklaşık 820 satır). Linux CI'da `npm ci` sorunsuz; farklı bir platformda lock yeniden üretilirse büyük diff çıkabilir.
- Yerelde `test:dist` dışında elle `STATIC_DIR=dist npx playwright test` koşulursa ve 4173'te eski bir kaynak sunucusu açıksa, testler yanlış hedefe koşabilir. Elle koşarken `PORT=4174` verilmeli.

## Sonraki kart için notlar

- Adım 3'te (tek legacy modül + `window`'a açma) `preserveSourceHtml` kaldırılmalı ve CI'daki `cmp index.html dist/index.html` adımı, yerine "beklenen fark" denetimi konarak çıkarılmalı. `sw.js`/`manifest.json`/`icons` için `cmp` adımları kalabilir.
- Manifest ve ikon bağlantılarının hash'lenmemesi için iki seçenek var:
  - (a) kaynak HTML'de `vite-ignore` özniteliği,
  - (b) dosyaları `public/`'e taşımak. Bu ancak Pages kaynağı Actions'a geçtikten sonra yapılabilir, çünkü kök dosyalar main'deki canlıyı besliyor.

  Bu karara kadar `copyRootFiles` eklentisi işini görür.
- CSS çıkarıldığında lightningcss küçültmesi devreye girecek. `#00ff88` → `#0f8` gibi dönüşümler görsel olarak eşdeğer; yine de görsel regresyon testi yoksa ekran görüntüsü karşılaştırması düşünülebilir.
- `acil-duzeltme-p0.md`'deki düzeltmeler `index.html`'de olduğu gibi duruyor ve bu kartta dokunulmadı.
