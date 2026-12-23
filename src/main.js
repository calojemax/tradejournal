// TradeLog — Vite giriş modülü (Aşama 2, Kart 3 → Kart 4).
// Sıra eski iki klasik betikle aynı: önce modüllerin üst düzey kodu (durum deposu, belge
// dinleyicileri, overlay dokunma ve geri tuşu IIFE'leri…) import sırasında çalışır, sonra window
// köprüsü kurulur, en son init().
// <script type="module"> ertelenmiş (defer) çalışır: HTML tamamen ayrıştırılmış, head'deki
// CDN betikleri (Cropper, XLSX, Firebase compat) yüklenmiş olur; eski betikler de <body>
// sonundaydı, yani DOM ve CDN globalleri açısından sıra değişmedi.
// ui/modal-history.js yalnızca yan etkisi için (geri tuşu → modal kapatma) içe aktarılıyor;
// hiçbir modül ondan ad almıyor.
import { init } from './init.js';
import './ui/modal-history.js';
import { exposeGlobals, checkInlineHandlers } from './legacy/expose-globals.js';

exposeGlobals();
init();

if (import.meta.env.DEV) {
  // init() Journal listesini ve taslak bannerını şablonla çizer; ilk boyamadan sonra denetle.
  window.addEventListener('load', () => checkInlineHandlers());
}
