// TradeLog — Vite giriş modülü (Aşama 2, Kart 3 → Kart 4).
// Sıra eski iki klasik betikle aynı: önce modüllerin üst düzey kodu (durum deposu, belge
// dinleyicileri, overlay dokunma ve geri tuşu IIFE'leri…) import sırasında çalışır, sonra window
// köprüsü kurulur, en son init().
// <script type="module"> ertelenmiş (defer) çalışır: HTML tamamen ayrıştırılmış olur; eski
// betikler de <body> sonundaydı. Kart 5'ten beri CDN globali yok. Kart 3.4 / A3-15: Firebase (Auth, Firestore)
// sync/firebase-sdk.js kapısından dinamik import; Cropper ve SheetJS ilk kullanımda dinamik import (lib/lazy-deps.js).
// ui/modal-history.js yalnızca yan etkisi için (geri tuşu → modal kapatma) içe aktarılıyor;
// hiçbir modül ondan ad almıyor.
import { init } from './init.js';
import './ui/modal-history.js';
import { exposeGlobals, checkInlineHandlers } from './legacy/expose-globals.js';
import { watchServiceWorkerUpdates } from './pwa/sw-update.js';
import { isNativePlatform, markPlatform } from './platform.js';
import { handleAccountDeletionLink } from './ui/sync-menu.js';

exposeGlobals();
init().then(() => handleAccountDeletionLink());
markPlatform();
// Kart 8 (A2-07): yeni SW açık sekmenin denetimini alınca "Yeni sürüm hazır — YENİLE" bildirimi.
// Kart 3.1: yerel uygulamada SW yok (index.html kaydetmez), bildirim de kurulmaz.
if (!isNativePlatform()) watchServiceWorkerUpdates();
// Kart 3.3: yerelde donanım geri tuşu (@capacitor/app) ve kamera/galeri seçimi (@capacitor/camera).
// Modüller ve eklentiler dinamik import: web'de hiç yüklenmez.
if (isNativePlatform()) {
  import('./ui/native-back.js').then(m => m.attachNativeBackButton());
  import('./features/images/native-picker.js').then(m => m.attachNativeImagePicker());
}

if (import.meta.env.DEV) {
  // init() Journal listesini ve taslak bannerını şablonla çizer; ilk boyamadan sonra denetle.
  window.addEventListener('load', () => checkInlineHandlers());
}
