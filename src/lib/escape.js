// TradeLog — HTML kaçış yardımcıları (Aşama 2, Kart 6: G-13).
//
// İşlem alanları (sembol, not, strateji, duygu, hatalar, tarih, fiyat…) JSON geri yüklemeden ve buluttan
// dışarıdan gelebilir; innerHTML şablonlarına bu yardımcılardan geçmeden konmaz.
//
// escapeHtml(v): `${v}` ile birebir aynı metni üretir (null → "null", undefined → "undefined", sayı →
// String(sayı)); yalnızca & < > " ' karakterleri varlığa çevrilir. Özel karakter içermeyen veride çıktı
// eskisiyle bayt bayt aynıdır, yani görünüm değişmez. Hem metin hem de "…" içindeki öznitelik değeri için
// güvenlidir.
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(v) {
  return String(v).replace(/[&<>"']/g, c => MAP[c]);
}

// jsArg(v): satır içi işleyiciye (onclick="f(${…})") değer olarak konacak JS ifadesi. Sayısal kimlikte çıktı
// eskisiyle aynı (1700000000000); dize kimlik tırnaklı bir dize sabiti olur, kod olarak çalışmaz (G-21'in
// kod çalıştırma yönü). Çift tırnaklı öznitelik içinde kullanılır.
export function jsArg(v) {
  return escapeHtml(v === undefined ? 'undefined' : JSON.stringify(v));
}
