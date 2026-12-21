// TradeLog — Vite giriş modülü (Aşama 2, Kart 3).
// Sıra eski iki klasik betikle aynı: önce app.js'in üst düzey kodu (bulut nesnesi, dinleyiciler,
// geri tuşu IIFE'si…) çalışır, sonra window köprüsü kurulur, en son init().
// <script type="module"> ertelenmiş (defer) çalışır: HTML tamamen ayrıştırılmış, head'deki
// CDN betikleri (Cropper, XLSX, Firebase compat) yüklenmiş olur; eski betikler de <body>
// sonundaydı, yani DOM ve CDN globalleri açısından sıra değişmedi.
import { init } from './legacy/app.js';
import { exposeGlobals, checkInlineHandlers } from './legacy/expose-globals.js';

exposeGlobals();
init();

if (import.meta.env.DEV) {
  // init() Journal listesini ve taslak bannerını şablonla çizer; ilk boyamadan sonra denetle.
  window.addEventListener('load', () => checkInlineHandlers());
}
