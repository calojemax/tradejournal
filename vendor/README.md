# vendor/ — depoya konmuş üçüncü taraf paketler

## SheetJS Community Edition 0.20.3 (`xlsx-0.20.3.tgz`) — Kart 11, A2-29

| | |
|---|---|
| Kaynak | Resmi SheetJS CDN: `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (2026-12-23 indirildi) |
| Sürüm seçimi | `https://cdn.sheetjs.com/xlsx.lst` listesindeki en yeni sürüm (0.20.3); `xlsx-latest/package/package.json` da 0.20.3 |
| SHA-256 | `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8` (`SHA256SUMS`) |
| npm bütünlüğü | `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==` (`package-lock.json`) |
| Güvenlik | CVE-2023-30533 (≤0.19.2) ve CVE-2024-22363 (≤0.20.1) bu sürümde kapalı (cdn.sheetjs.com/advisories) |
| Lisans | Apache-2.0. Tarball içindeki `package/LICENSE` değiştirilmedi; aynı metin `xlsx-0.20.3.LICENSE` olarak da burada |

`package.json`: `"xlsx": "file:vendor/xlsx-0.20.3.tgz"`. `npm ci` dosyayı lockfile'daki sha512 ile doğrular;
bayt farkında kurulum hata verir. Elle doğrulama: `cd vendor && sha256sum -c SHA256SUMS`.

Neden CDN URL'si değil de depoda dosya: CI ve yerel kurulum cdn.sheetjs.com'un erişilebilirliğine bağlı kalmasın
(bu ortamda Kart 5'te host kapalıydı; CDN Cloudflare arkasında). Gerekçe: `docs/raporlar/asama3-kart11.md`.

Yükseltme: yeni tarball'ı indir → SHA-256'yı yaz → eski tarball'ı sil → `npm install --save file:vendor/xlsx-<sürüm>.tgz`
→ `CI=1 npm test` (TR-151, TR-158, TR-222).
