// TradeLog — Eski localStorage verisi (tradelog_v3) için güvenli okuma (Aşama 2, Kart 6: G-15).
//
// tradelog_v3 eskiden ana veri anahtarıydı; bugün yalnızca IndexedDB göçünün kaynağı. Değer bozuksa
// (ayrıştırılamaz ya da dizi değil) eskiden JSON.parse modül yüklenirken hata fırlatıyor ve uygulama
// hiç açılmıyordu. Artık bozuk değer YOK SAYILIR ve SİLİNMEZ; ayrıca bir kez tradelog_v3_bozuk
// anahtarına kopyalanır. Böylece sonradan tradelog_v3'ü silen akışlar (çıkış, sıfırlama, başka hesap
// temizliği) çalışsa bile ham değer elle kurtarılabilir. Geçerli değerlerin okunması aynen eskisi gibi.

export const LEGACY_KEY = 'tradelog_v3';
export const LEGACY_CORRUPT_KEY = 'tradelog_v3_bozuk';

let warned = false;

export function readLegacyTrades() {
  let raw = null;
  try { raw = localStorage.getItem(LEGACY_KEY); } catch (e) { return []; }
  if (raw === null || raw === '') return [];
  let value;
  try { value = JSON.parse(raw); } catch (e) { value = undefined; }
  if (Array.isArray(value)) return value;
  try {
    if (localStorage.getItem(LEGACY_CORRUPT_KEY) !== raw) localStorage.setItem(LEGACY_CORRUPT_KEY, raw);
  } catch (e) { /* kota dolu: değer yine de tradelog_v3'te duruyor */ }
  if (!warned) {
    warned = true;
    console.warn(`[storage] ${LEGACY_KEY} okunamadı (bozuk ya da dizi değil); yok sayıldı, silinmedi. Kopya: ${LEGACY_CORRUPT_KEY}`);
  }
  return [];
}
