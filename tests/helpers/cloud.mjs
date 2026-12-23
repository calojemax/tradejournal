// Firebase taklidi üzerinden bulut adımları (bkz. cloud-fake.js).
import { expect } from './fixtures.mjs';

export const USER_A = { uid: 'uid-A', email: 'a@test.local', displayName: 'Test A' };
export const USER_B = { uid: 'uid-B', email: 'b@test.local', displayName: 'Test B' };

export const cloudStatus = page => page.evaluate(() => cloud.status);
export const dumpCloud = (page, uid) => page.evaluate(uid => window.__fakeCloud.dump(uid), uid);

/** ☁ GİRİŞ'e basar (taklit popup verilen kullanıcıyla döner) ve ilk senkronun bitmesini bekler. */
export async function signInViaUi(page, user = USER_A) {
  await page.evaluate(u => window.__fakeCloud.setPopupUser(u), user);
  await page.click('#sync-btn');
  await expect(page.locator('#sync-btn')).toContainText('BULUT');
  await expect.poll(() => cloudStatus(page), { message: 'senkron ok' }).toBe('ok');
  await settleCloud(page);
}

/** Bulut duruldu: kendi yazmalarımızın yankıları teslim edildi, gönderim yok, durum ok.
 *  (Yankı anlık görüntüsü de cloudPush çağırır; çevrimdışına geçmeden önce bitmeli — TR-198.) */
export async function settleCloud(page) {
  await page.waitForFunction(() => window.__fakeCloud.pendingEchoes === 0 && !cloud.pushing && cloud.status === 'ok');
}

export async function openSyncMenu(page) {
  if (await page.locator('#sync-menu').isHidden()) await page.click('#sync-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
}

/** Uygulamadaki cyrb53/tradeHash'in test kopyası (src/legacy/app.js; TR-204). Senkron haritası tohumlamak için. */
export function cyrb53(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
export const tradeHash = t => cyrb53(JSON.stringify(t));

/** Taklit bulut dokümanı ({data: JSON string, u}) */
export const cloudDoc = (t, u) => ({ data: JSON.stringify(t), u });

/** Buluttaki işlemlerin sembolleri. */
export const cloudSymbols = async (page, uid) =>
  Object.values(await dumpCloud(page, uid)).map(d => JSON.parse(d.data).symbol);

export const syncedMap = (page, uid) =>
  page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), `tradelog_sync_${uid}`);

export const writeLog = page => page.evaluate(() => window.__fakeCloud.log());

/** Menü → Çıkış yap. Onay diyaloglarını çağıran taraf yanıtlar (answerDialogs). */
export async function signOutViaUi(page) {
  await openSyncMenu(page);
  await page.click('#sync-menu-auth');
}
