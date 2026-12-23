// Bağlantı yokken kullanıcıya gösterilen metinler (Aşama 2 kapanış): G-40 giriş hatası mesajı.
// Bulut: tests/helpers/cloud-fake.js (taklit). Gerçek SDK'yla aynı senaryolar: tests/prod/uretim.spec.mjs.
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, expectToast } from '../helpers/app.mjs';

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
