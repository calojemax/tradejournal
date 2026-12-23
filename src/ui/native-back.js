// TradeLog — yerel uygulamada Android donanım geri tuşu (Aşama 3, Kart 3.3, TR-243).
//
// @capacitor/app 'backButton' dinleyicisi kurulunca Capacitor'ın varsayılan davranışı (WebView
// geçmişinde geri, yoksa uygulamayı kapat) devre dışı kalır; sıra burada belirlenir:
//  1. Görsel kaynağı sayfası (Kamera/Galeri) açıksa kapat.
//  2. Geri tuşunun web'de de kapattığı modallar (ui/modal-history.js: işlem/kapanış, pozisyon ekle,
//     kısmi kapanış, kontrol listesi, kırpma) açıksa: history.back() → mevcut popstate işleyicisi
//     kapatır (web ile aynı yol, geçmiş yığını tutarlı kalır). Geçmişte geri gidilemiyorsa doğrudan kapat.
//  3. Başka bir açık modal (ör. P&L onarımı) ya da senkron/yedek menüsü açıksa kapat.
//  4. Hiçbiri yoksa uygulamayı arka plana al (App.minimizeApp). Android 12+'nın kök ekrandaki
//     varsayılan geri davranışıyla aynı: süreç ve durum korunur, "çıkmak istiyor musun?" onayı yok.
// Web'de bu modül yüklenmez; tarayıcının geri tuşu modal-history.js ile aynen çalışır.
import { isHistoryModalOpen, closeHistoryModals } from './modal-history.js';
import { isImageSourceSheetOpen, closeImageSourceSheet } from '../features/images/native-picker.js';

/** Geri tuşu olayını işler. App: @capacitor/app eklentisi (yalnızca minimizeApp kullanılır). */
export function handleNativeBack({ canGoBack }, App) {
  if (isImageSourceSheetOpen()) { closeImageSourceSheet(); return 'sheet'; }
  if (isHistoryModalOpen()) {
    if (canGoBack) history.back(); else closeHistoryModals();
    return 'modal';
  }
  const other = document.querySelector('.modal-overlay.open');
  if (other) { other.classList.remove('open'); return 'modal'; }
  const menu = document.getElementById('sync-menu');
  if (menu && menu.style.display !== 'none') { menu.style.display = 'none'; return 'menu'; }
  App.minimizeApp();
  return 'minimize';
}

export async function attachNativeBackButton() {
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', ev => handleNativeBack(ev || {}, App));
  } catch (e) {
    // Eklenti yoksa (ör. eski APK) Capacitor'ın varsayılan geri davranışı sürer.
    console.warn('[geri tuşu] App eklentisi kullanılamıyor', e);
  }
}
