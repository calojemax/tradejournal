# Acil düzeltme testleri (2026-12-21)

Playwright betikleri; Kart 1'in `@playwright/test` takımına taşınacak.

- `pnl.test.js`: G-01, G-03, G-04, G-05 + regresyon (24 vaka). Kendi sunucusunu açar: `node tests/hotfix/pnl.test.js`
- `hesap-degistirme.test.js` + `mock-firebase.js`: G-19 (17 kontrol). Önce repo kökünde `python3 -m http.server 8765`, sonra `node tests/hotfix/hesap-degistirme.test.js`
