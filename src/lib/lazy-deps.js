// TradeLog — tembel yüklenen bağımlılıklar (Aşama 2, Kart 5).
// Cropper.js ve SheetJS ilk yükte gelmez; kırpma modalı ya da Excel indirme ilk kez açılınca
// ayrı parçalar olarak yüklenir. Çevrimdışı açılış için parçalar sw.js'te önceden önbelleğe alınır
// (vite.config.mjs → swPrecache). Söz önbelleklenir; yükleme başarısız olursa bir sonraki
// denemede yeniden istenir.
let cropperP = null;
let xlsxP = null;

export function loadCropper() {
  if (!cropperP) {
    cropperP = import('./cropper-bundle.js').then((m) => m.default, (e) => { cropperP = null; throw e; });
  }
  return cropperP;
}

export function loadXlsx() {
  if (!xlsxP) {
    xlsxP = import('xlsx').then((m) => m, (e) => { xlsxP = null; throw e; });
  }
  return xlsxP;
}
