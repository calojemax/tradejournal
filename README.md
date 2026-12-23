# tradejournal
## Derleme ve testler

```sh
npm ci
npm test            # build + build:test + check:dist + Playwright (dist-test'e karşı)
npm run screenshot  # manifest'teki screenshots/screen1.png'yi örnek veriyle yeniden üretir
```

- **Port:** `PORT` verilmezse Playwright boş bir port seçer; bu yüzden paralel worktree'lerde
  koşular çakışmaz. Var olan sunucu hiçbir zaman yeniden kullanılmaz (`reuseExistingServer: false`):
  `PORT=4241 npm test` gibi sabit bir port doluysa koşu hemen hata verir, başka bir worktree'nin
  derlemesine karşı sessizce koşmaz.
- `BASE_URL=http://127.0.0.1:4173/tradejournal/ npx playwright test` verilirse yerel sunucu
  başlatılmaz, testler o adrese karşı koşar.
