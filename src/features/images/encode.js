// TradeLog — Yükleme anında görsel küçültme/sıkıştırma (Aşama 3, Kart 12 — A2-31).
// Yeni eklenen her görsel (kırpma sonrası giriş/kapanış görseli, "Ekrandan Al", yapıştır, sürükle-bırak,
// satır içi kapanış görseli) buradan geçer. Mevcut kayıtlardaki görsellere DOKUNULMAZ: bu modül yalnızca
// kullanıcı yeni bir görsel seçtiğinde çağrılır; açılışta, senkronda ya da göçte çağrılmaz.
//
// Veri biçimi aynı: alan yine bir dataURL dizesi ('data:image/webp;base64,...' ya da 'data:image/jpeg;base64,...').
// Eski main (8e2fdd9) görseli yalnızca <img src> ile gösterdiği ve bulut küçültmesinde 'data:image' önekine
// baktığı için WebP dataURL'yi de okur (tests/regression/gorsel-sikistirma.spec.mjs ile doğrulandı).
//
// Ölçüm ve gerekçe: docs/raporlar/asama3-kart12-gorsel.md (tests/tools/gorsel-olcum.mjs).

/** Uzun kenar üst sınırı (px). Küçük görseller büyütülmez. */
export const IMG_MAX_DIM = 1600;
/**
 * Tek görsel için dataURL bütçesi (karakter = bayt). İki görsel + meta veri bulut belge sınırının
 * (CLOUD_MAX_BYTES = 950 000) altında kalsın diye 450 000: yeni görsellerde G-17 bulut küçültmesi
 * pratikte devreye girmez. Tipik ekran görüntüsü ilk basamakta 60–120 KB'dır; merdiven yalnızca
 * çok yoğun (ısı haritası/footprint) görsellerde iner.
 */
export const IMG_BUDGET = 450_000;

// [uzun kenar, kalite] basamakları; ilk bütçeye sığan kullanılır, hiçbiri sığmazsa sonuncusu.
const STEPS = {
  'image/webp': [[1600, 0.8], [1600, 0.7], [1600, 0.6], [1280, 0.6]],
  'image/jpeg': [[1600, 0.75], [1600, 0.65], [1280, 0.6]],
};

let webpOk = null;
/** Tarayıcı canvas'tan WebP kodlayabiliyor mu? (Safari kodlayamaz: toDataURL PNG döndürür → JPEG'e düşülür.) */
export function canEncodeWebp() {
  if (webpOk === null) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 2;
      webpOk = c.toDataURL('image/webp', 0.8).startsWith('data:image/webp');
    } catch { webpOk = false; }
  }
  return webpOk;
}

/** Kaynağı (canvas ya da yüklenmiş <img>) uzun kenarı en fazla maxDim olacak biçimde yeni canvas'a çizer. */
function scaledCanvas(src, maxDim) {
  const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
  const k = Math.min(1, maxDim / Math.max(W, H));
  if (k === 1 && src instanceof HTMLCanvasElement) return src;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/**
 * Yeni eklenen görseli saklanacak dataURL'ye çevirir.
 * @param {HTMLCanvasElement|HTMLImageElement} src
 * @returns {string} data:image/webp (destek varsa) ya da data:image/jpeg dataURL
 */
export function encodeForStorage(src) {
  const type = canEncodeWebp() ? 'image/webp' : 'image/jpeg';
  let out = '';
  for (const [dim, q] of STEPS[type]) {
    out = scaledCanvas(src, Math.min(dim, IMG_MAX_DIM)).toDataURL(type, q);
    if (out.length <= IMG_BUDGET) break;
  }
  return out;
}
