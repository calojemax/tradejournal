// Aşama 3, Kart 3.2a — Firebase modüler SDK yüzeyi ve giriş katmanı (src/sync/auth-provider.js).
// Taklit: tests/helpers/cloud-fake.js (modüler yüzey). Gerçek SDK'yla aynı yüzey: tests/prod/uretim.spec.mjs.
//  - Taklit, src/sync/firebase-sdk.js'in dışa aktardığı her adı aynen dışa aktarır (takas eksiksiz).
//  - Web: Auth, compat ile aynı kalıcılık sırasıyla ve popup/redirect çözücüsüyle kurulur; giriş popup ile,
//    popup açılamazsa redirect ile (compat'teki liste); Google hesabı seçimi her girişte sorulur.
//  - Yerel kabuk (Capacitor taklidi): popup/redirect çözücüsü YOK, giriş anlaşılır bir mesajla reddedilir,
//    yerel mod çalışır.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../helpers/fixtures.mjs';
import { openApp, expectToast, addOpenTrade, pollIDB } from '../helpers/app.mjs';
import { USER_A } from '../helpers/cloud.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const exportedNames = file => {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\/\/.*$/gm, '');
  const names = new Set();
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) m[1].split(',').map(x => x.trim()).filter(Boolean).forEach(x => names.add(x.split(/\s+as\s+/).pop()));
  for (const m of src.matchAll(/export\s+(?:const|let|function|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  return [...names].sort();
};

const WEB_PERSISTENCE = ['indexedDBLocalPersistence', 'browserLocalPersistence', 'browserSessionPersistence'];
const fakeNativeShell = () => {
  window.androidBridge = { postMessage() {} };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android' };
};

test('K32a-01 taklit, gerçek SDK yüzeyinin her adını dışa aktarır (default dışa aktarım yok)', () => {
  const real = exportedNames('src/sync/firebase-sdk.js');
  const fake = exportedNames('tests/helpers/firebase-sdk.fake.js');
  expect(real.length).toBeGreaterThan(20);
  expect(fake).toEqual(real);
  for (const f of ['src/sync/firebase-sdk.js', 'tests/helpers/firebase-sdk.fake.js']) {
    expect(fs.readFileSync(path.join(ROOT, f), 'utf8'), f).not.toMatch(/export\s+default/);
  }
});

test('K32a-02 web: Auth compat ile aynı kalıcılık sırası + popup çözücüsü; giriş popup ile, hesap seçimi sorulur', async ({ page, errors }) => {
  await openApp(page);
  expect(await page.evaluate(() => window.__fakeCloud.authInit)).toEqual([
    { persistence: WEB_PERSISTENCE, popupRedirectResolver: 'browserPopupRedirectResolver' },
  ]);
  await page.click('#sync-btn');
  await expectToast(page, '✓ Giriş yapıldı — senkronize ediliyor');
  expect(await page.evaluate(() => window.__fakeCloud.lastProviderParams)).toEqual({ prompt: 'select_account' });
  expect(await page.evaluate(() => cloud.user && cloud.user.uid)).toBe(USER_A.uid);
  expect(await page.evaluate(() => window.__fakeCloud.redirectCalled)).toBe(false);
  expect(errors.page).toEqual([]);
});

for (const code of ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported']) {
  test(`K32a-03 web: ${code} → aynı giriş redirect ile denenir; hata ya da "giriş yapıldı" bildirimi yok`, async ({ page, errors }) => {
    await openApp(page);
    await page.evaluate(c => window.__fakeCloud.failSignIn(c), code);
    await page.click('#sync-btn');
    await expect.poll(() => page.evaluate(() => window.__fakeCloud.redirectCalled)).toBe(true);
    await page.waitForTimeout(200);
    await expect(page.locator('#toast')).not.toHaveText(/Giriş yapıldı|Giriş yapılamadı/);
    expect(errors.console.filter(m => /\[cloud\] sign-in/.test(m))).toEqual([]);
    expect(errors.page).toEqual([]);
  });
}

test('K32a-04 web: popup kapatıldı / iptal edildi → sessiz (bildirim yok), oturum kapalı', async ({ page, errors }) => {
  await openApp(page);
  for (const code of ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']) {
    await page.evaluate(c => window.__fakeCloud.failSignIn(c), code);
    await page.click('#sync-btn');
    await page.waitForTimeout(200);
    await expect(page.locator('#toast')).not.toHaveText(/Giriş/);
    expect(await page.evaluate(() => cloud.user)).toBeNull();
  }
  expect(await page.evaluate(() => window.__fakeCloud.redirectCalled)).toBe(false);
  expect(errors.console).toEqual([]);
});

test('K32a-05 yerel kabuk: çözücüsüz Auth, giriş anlaşılır mesajla reddedilir, popup/redirect yok, yerel mod çalışır', async ({ page, errors }) => {
  await page.addInitScript(fakeNativeShell);
  await openApp(page);
  expect(await page.evaluate(() => document.documentElement.dataset.platform)).toBe('android');
  expect(await page.evaluate(() => window.__fakeCloud.authInit)).toEqual([
    { persistence: ['indexedDBLocalPersistence', 'browserLocalPersistence'], popupRedirectResolver: null },
  ]);
  await page.click('#sync-btn');
  await expectToast(page, '📱 Uygulama içinden Google girişi henüz hazır değil. Kayıtların bu cihazda saklanıyor; yedek için ⇅ YEDEK menüsünü kullanabilirsin.');
  expect(await page.evaluate(() => ({ user: cloud.user, redirect: window.__fakeCloud.redirectCalled, popup: window.__fakeCloud.lastProviderParams })))
    .toEqual({ user: null, redirect: false, popup: null });
  await expect(page.locator('#sync-btn')).toHaveText('☁ GİRİŞ');
  await addOpenTrade(page, { symbol: 'BTC', entry: 100 });
  await expectToast(page, '⏳ Açık pozisyon kaydedildi!');
  await pollIDB(page, d => d && d.length === 1);
  // getRedirectResult yerelde çağrılmaz (çözücüsüz Auth'ta auth/argument-error verirdi)
  expect(errors.warnings.filter(m => /redirect result/.test(m))).toEqual([]);
  expect(errors.console).toEqual([]);
  expect(errors.page).toEqual([]);
});
