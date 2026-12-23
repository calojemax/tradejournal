// Bağlantı yokken kullanıcıya gösterilen metinler (Aşama 2 kapanış): G-40 giriş hatası mesajı,
// G-41 sunucuya ulaşılamazken senkron göstergesi.
// Bulut: tests/helpers/cloud-fake.js (taklit). Gerçek SDK'yla aynı senaryolar: tests/prod/uretim.spec.mjs.
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, expectToast, addOpenTrade, gotoTab } from '../helpers/app.mjs';
import { USER_A, signInViaUi, openSyncMenu, cloudStatus, dumpCloud } from '../helpers/cloud.mjs';

// G-40: gerçek SDK internet yokken 'auth/network-request-failed' ya da (Google betiği yüklenemeyince)
// 'auth/internal-error' döner; önceden kullanıcı "⚠️ Giriş hatası: auth/internal-error" görüyordu.
const GIRIS = [
  ['auth/network-request-failed', '⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.'],
  ['auth/internal-error', '⚠️ Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.'],
  ['auth/too-many-requests', '⚠️ Çok fazla giriş denemesi. Biraz bekleyip tekrar dene.'],
  // bilinmeyen hata: kod parantez içinde korunur
  ['auth/bilinmeyen-bir-kod', '⚠️ Giriş yapılamadı. Tekrar dene. (auth/bilinmeyen-bir-kod)'],
];
for (const [code, text] of GIRIS) {
  test(`G-40 giriş hatası ${code}: anlaşılır Türkçe mesaj, oturum kapalı kalır`, async ({ page }) => {
    await openApp(page);
    await page.evaluate(c => window.__fakeCloud.failSignIn(c), code);
    await page.click('#sync-btn');
    await expectToast(page, text);
    await expect(page.locator('#toast')).toHaveCSS('background-color', 'rgba(255, 61, 110, 0.95)'); // hata rengi
    await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
    expect(await page.evaluate(() => cloud.user)).toBeNull();
    // bir sonraki deneme başarılı olur
    await page.click('#sync-btn');
    await expectToast(page, '✓ Giriş yapıldı — senkronize ediliyor');
  });
}

test('G-40 navigator.onLine false iken giriş hatası: kod ne olursa olsun "İnternet bağlantısı yok"', async ({ page }) => {
  await openApp(page);
  // Taklit SDK çevrimdışıyken popup'ı bekletir; gerçek SDK'nın hemen döndüğü hatayı doğrudan üretmek için
  // onLine false yapılıp uygulamanın hata yolu çağrılır (gerçek SDK'yla: prod/uretim.spec).
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
    cloud.auth.signInWithPopup = async () => { const e = new Error('internal'); e.code = 'auth/internal-error'; throw e; };
  });
  await page.click('#sync-btn');
  await expectToast(page, '⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.');
});

// G-41: ağ "bağlı" görünürken (navigator.onLine true) sunucu yanıt vermiyorsa gösterge süresiz
// "⟳ Senkronize ediliyor…"da kalıyordu. Şimdi SYNC_WAIT_MS (15 sn) sonra "Bağlantı bekleniyor"a döner;
// sunucu yanıt verince normal akış. Yalnızca gösterim: cloud.status 'syncing' kalır.
// Taklit: oturum açık başlar, ilk sunucu anlık görüntüsü releaseServer()'a kadar bekletilir.
test.describe('G-41 sunucuya ulaşılamıyor (ilk sunucu yanıtı gelmiyor)', () => {
  test.use({ cloudInit: { user: USER_A, cacheFirst: 'hold', cacheDocs: { [USER_A.uid]: {} } } });

  test('15 sn sonra "Bağlantı bekleniyor", sunucu yanıt verince "✓ Senkronize"', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('#sync-btn')).toContainText('BULUT');
    await expect.poll(() => page.evaluate(() => window.__fakeCloud.heldServerCount)).toBe(1);
    const status = page.locator('#sync-menu-status');
    await openSyncMenu(page);
    await expect(status).toHaveText('⟳ Senkronize ediliyor…');
    await expect(page.locator('#sync-btn')).toHaveAttribute('data-sync-shown', 'syncing');

    await page.clock.fastForward(10_000);
    await expect(status, '10 sn: henüz bekleme göstergesi yok').toHaveText('⟳ Senkronize ediliyor…');
    // Bu sırada işlem eklenir (yerel kayıt); süregiden 'syncing' sayacı sıfırlamaz
    await page.keyboard.press('Escape');
    await addOpenTrade(page, { symbol: 'BTC', entry: 100, sl: 95, pos: 10 });
    await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
    await page.clock.fastForward(6_000);

    await expect(page.locator('#sync-btn')).toHaveAttribute('data-sync-shown', 'waiting');
    await expect(page.locator('#sync-btn span')).toHaveAttribute('style', /background:\s*var\(--red\)/);
    await openSyncMenu(page);
    await expect(status).toHaveText('⚠ Bağlantı bekleniyor — sunucuya ulaşılamıyor, bağlanınca gönderilecek');
    expect(await cloudStatus(page), 'yalnızca gösterim: senkron durumu değişmez').toBe('syncing');
    expect(await page.evaluate(() => cloud.initialSynced)).toBe(false);
    expect(await dumpCloud(page, USER_A.uid), 'sunucu yanıtı gelmeden gönderim yok').toEqual({});

    // Bağlantı gelir: normal akış (ilk sunucu görüntüsü → gönderim → ok)
    await page.evaluate(() => window.__fakeCloud.releaseServer());
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await expect(status).toHaveText('✓ Senkronize');
    await expect(page.locator('#sync-btn')).toHaveAttribute('data-sync-shown', 'ok');
    expect(Object.values(await dumpCloud(page, USER_A.uid)).map(d => JSON.parse(d.data).symbol)).toEqual(['BTC']);
  });
});

test('G-41 kısa süren senkronlar bekleme göstergesine düşmez; yeni senkron sayacı baştan başlatır', async ({ page }) => {
  await openApp(page);
  await signInViaUi(page);
  // Normal gönderimler (syncing → ok) arasında geçen toplam süre 15 sn'yi aşsa da gösterge bekleme olmaz
  for (const sym of ['A1', 'A2']) {
    await gotoTab(page, '+ Ekle');
    await addOpenTrade(page, { symbol: { custom: sym }, entry: 10 });
    await expect.poll(() => cloudStatus(page)).toBe('ok');
    await page.clock.fastForward(10_000);
  }
  await expect(page.locator('#sync-btn')).toHaveAttribute('data-sync-shown', 'ok');
  await openSyncMenu(page);
  await expect(page.locator('#sync-menu-status')).toHaveText('✓ Senkronize');
});
