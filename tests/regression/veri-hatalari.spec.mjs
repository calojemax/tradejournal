// Regresyon — Aşama 2, Kart 6: kalan veri hataları (G-14, G-15, …).
// Her test, düzeltmeden önce kalan ve sonra geçen davranışı sabitler.
// Rapor: docs/raporlar/asama2-kart6-veri-hatalari.md
import { test, expect } from '../helpers/fixtures.mjs';
import {
  openApp, loadFixture, pollIDB, getTrades, expectToast, answerDialogs, gotoTab, card, lsGet, waitReady,
} from '../helpers/app.mjs';

const F1 = loadFixture('f1-basic.json');
const F2 = loadFixture('f2-legacy.json');

// ── G-14 / TR-217 ──
test.describe('G-14 IndexedDB boşken eski tradelog_v3 geri yüklenmez', () => {
  test('F2 göçü → tüm işlemleri tek tek sil → yenile: liste boş kalır, tradelog_v3 silinmez', async ({ page, errors }) => {
    await openApp(page, { idb: null, ls: { tradelog_v3: F2 } });
    await gotoTab(page, 'Journal');
    await expect(page.locator('#trade-list .trade-card')).toHaveCount(3);
    await pollIDB(page, d => d && d.length === 3, 'göç bitti');
    answerDialogs(page, ['accept', 'accept', 'accept']);
    for (let n = 3; n > 0; n--) {
      await page.locator('#trade-list .trade-card .delete-btn', { hasText: '🗑' }).first().click();
      await expect(page.locator('#trade-list .trade-card')).toHaveCount(n - 1);
    }
    await pollIDB(page, d => Array.isArray(d) && d.length === 0, 'IndexedDB []');
    await page.reload();
    await waitReady(page);
    expect(await getTrades(page)).toEqual([]);
    await gotoTab(page, 'Journal');
    await expect(page.locator('#trade-list .trade-card')).toHaveCount(0);
    // Anahtar ve içerik aynen durur (kural 3: silme/göç yok); yalnızca artık göç kaynağı olarak okunmaz
    expect(JSON.parse(await lsGet(page, 'tradelog_v3'))).toEqual(F2);
    expect(errors.page).toEqual([]);
  });

  test('IndexedDB anahtarı hiç yoksa göç eskisi gibi çalışır (TR-212 ile aynı)', async ({ page }) => {
    await openApp(page, { idb: null, ls: { tradelog_v3: F2 } });
    expect(await getTrades(page)).toEqual(F2);
  });
});
