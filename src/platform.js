// TradeLog — çalışma zamanı platform algılama (Aşama 3, Kart 3.1).
//
// Aynı derleme (dist/) hem web'de (GitHub Pages, TWA) hem Capacitor kabuğunda (yerel Android
// uygulaması) çalışır. Yerel kabuk, sayfa betiklerinden ÖNCE window.Capacitor'ı (native bridge)
// enjekte eder; @capacitor/core onu okur. Web'de getPlatform() 'web', isNativePlatform() false döner.
//
// Kullanım yerleri:
//   - index.html: service worker kaydı yerelde atlanır (satır içi betik, aynı denetim; dosyalar APK'da).
//   - main.js: SW güncelleme bildirimi yerelde kurulmaz.
//   - features/images/capture.js: "Ekrandan Al" (getDisplayMedia) yerelde gizli (A3-05).
// Yerelde <html data-platform="android|ios"> eklenir (stil için); web'de DOM'a dokunulmaz.
import { Capacitor } from '@capacitor/core';

/** 'web' | 'android' | 'ios' */
export function getPlatform() {
  return Capacitor.getPlatform();
}

/** Capacitor yerel kabuğunda mı (Android/iOS uygulaması)? Web ve TWA'da false. */
export function isNativePlatform() {
  return Capacitor.isNativePlatform();
}

/** Yerelde <html data-platform="…"> işaretini koyar. Web'de hiçbir şey yapmaz. */
export function markPlatform(doc = document) {
  if (isNativePlatform()) doc.documentElement.dataset.platform = getPlatform();
}
