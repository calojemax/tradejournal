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
}

export async function openSyncMenu(page) {
  if (await page.locator('#sync-menu').isHidden()) await page.click('#sync-btn');
  await expect(page.locator('#sync-menu')).toBeVisible();
}
