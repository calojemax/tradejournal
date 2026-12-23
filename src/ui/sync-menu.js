// TradeLog — Senkron düğmesi ve açılır menü (dışarı tıklayınca kapanır).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { cloud } from '../state/store.js';
import { showToast } from './toast.js';
import { cloudSignIn, cloudEnsureAuth, whenSignedIn } from '../sync/firebase.js';

// Kart 3.4 / A3-15: Auth parçası tembel yüklenir. Henüz yüklenmediyse (ya da ilk oturum durumu bilinmiyorsa) önce
// yüklenir; kayıtlı oturum çıkarsa açılır pencere açılmaz, menü açılır. Yükleme çoğunlukla zaten bitmiştir
// (boşta yükleme, düğmeye dokunma/üstüne gelme ile öne çekme); Chrome'da kullanıcı hareketi 5 sn geçerli.
export async function syncButtonClick() {
  if (!(await cloudEnsureAuth())) {
    // Auth parçası indirilemedi: çevrimdışıysa G-40 metni (önceden SDK'nın auth/network-request-failed'ine verilen)
    showToast(navigator.onLine ? '⚠️ Bulut servisi yüklenemedi (internet?)' : '⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene.', 'err');
    return;
  }
  if (!cloud.user) { cloudSignIn(); return; }
  const m = document.getElementById('sync-menu');
  const wasLocal = m.classList.contains('local-only');
  m.classList.remove('local-only');
  m.style.display = m.style.display === 'none' || wasLocal ? 'block' : 'none';
}

// G-20 / TR-157 (Kart 6, CEO kararı): girişsiz kullanıcı da JSON yedeği indirip geri yükleyebilir.
// Aynı #sync-menu, yalnızca "JSON yedek indir" ve "Yedekten geri yükle" düğmeleriyle açılır; dosya biçimi ve
// geri yükleme akışı (downloadJsonBackup / restoreJsonBackup) girişli kullanıcınınkiyle aynı. Düğme
// (#backup-btn) yalnızca oturum kapalıyken görünür (setSyncStatus); girişli kullanıcının akışı değişmez.
export function backupButtonClick() {
  const m = document.getElementById('sync-menu');
  const open = m.style.display !== 'none' && m.classList.contains('local-only');
  m.classList.add('local-only');
  m.style.display = open ? 'none' : 'block';
}
document.addEventListener('click', e => {
  const m = document.getElementById('sync-menu');
  if (m && m.style.display !== 'none' && !m.contains(e.target) && e.target.id !== 'sync-btn' && !e.target.closest('#sync-btn') && !e.target.closest('#backup-btn')) {
    m.style.display = 'none';
  }
});

// Kart 3.4: "Hesabımı sil" (yalnızca girişliyken görünür: .cloud-only). Pencere ve silme mantığı ilk kullanımda
// dinamik import ile yüklenir (ui/account-delete-dialog.js → sync/account-delete.js).
export function openAccountDeletion() {
  const m = document.getElementById('sync-menu');
  if (m) m.style.display = 'none';
  if (!cloud.user) { showToast('Hesabını silmek için önce ☁ GİRİŞ ile giriş yap', 'err'); return; }
  import('./account-delete-dialog.js').then(d => d.openAccountDeleteDialog())
    .catch(e => { console.error('[hesap-silme] yüklenemedi', e); showToast('⚠️ Hesap silme ekranı yüklenemedi (internet?)', 'err'); });
}

// Kart 3.4: web silme sayfasındaki bağlantı (index.html?hesap-sil=1 ya da #hesap-sil). Yalnızca silme penceresini
// açar (silme yine açıklama + "SİL" yazma + gerekirse yeniden giriş ister); girişsizse girişten sonra açar.
export function handleAccountDeletionLink(loc = window.location) {
  const want = /(^|[?&])hesap-sil(=|&|$)/.test(String(loc.search).replace(/^\?/, '')) || loc.hash === '#hesap-sil';
  if (!want) return false;
  cloudEnsureAuth().then(ok => {
    if (!ok) { showToast('⚠️ Bulut servisi yüklenemedi (internet?)', 'err'); return; }
    if (cloud.user) { openAccountDeletion(); return; }
    showToast('Hesabını silmek için önce ☁ GİRİŞ ile giriş yap; ardından silme penceresi açılır');
    whenSignedIn(() => setTimeout(openAccountDeletion, 0));
  });
  return true;
}
