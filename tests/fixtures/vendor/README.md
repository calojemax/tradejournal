# Vendor kopyaları (yalnızca testler için)

`index.html` bu dosyaları cdnjs'ten yükler. Testler ağdan bağımsız ve deterministik olsun diye
`tests/helpers/fixtures.mjs` cdnjs isteklerini bu yerel kopyalarla karşılar (`page.route`).

| Dosya | Kaynak | Sürüm | Lisans |
|---|---|---|---|
| cropper.min.js, cropper.min.css | npm `cropperjs@1.6.1` → `dist/` | 1.6.1 | MIT (LICENSE-cropperjs) |
| xlsx.full.min.js | npm `xlsx@0.18.5` → `dist/` | 0.18.5 | Apache-2.0 (LICENSE-xlsx) |

cdnjs bu paketleri npm yayınlarından derler; sürümler index.html'deki URL'lerle aynıdır.
Kopyalar alınırken cdnjs'e erişim yoktu, bu yüzden bayt bayt karşılaştırma yapılamadı
(rapordaki açık konulara bakın). SHA-256:

```
b20765dff4a5c832a07a5e86d2f46d429ba60024b2c8a0a746d7f5ef5eaad33c  cropper.min.js
f7f61b6cc4219716618f8295502eadf36f9612f4a4a8fadfce9d165bd58dbac4  cropper.min.css
c9506197caf809a075b6dee1da0d36fb19da7158ffe8a88e7b0c96c5d8623c99  xlsx.full.min.js
```
