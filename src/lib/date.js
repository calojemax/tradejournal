// TradeLog — Tarih yardımcıları (Aşama 3, Kart A3-16: G-31 ve G-09). Saf fonksiyonlar, DOM'a dokunmaz.
//
// G-31: Kayıtlardaki tarih "YYYY-MM-DD", saat "HH:MM" dizgesi olarak saklanır. Eskiden okumada
// `new Date(date + ' ' + time)` kullanılıyordu; bu ISO DIŞI (boşluklu) bir biçim ve ayrıştırması motora
// kalmış: Chromium yerel saat diye okur, eski iOS Safari/JavaScriptCore Invalid Date verir. Buradaki
// fonksiyonlar bileşenleri elle ayırıp `new Date(yıl, ay-1, gün, saat, dakika)` ile YEREL saat diliminde
// kurar: Chromium'daki eski davranışla aynı sonuç, ama her motorda.
//
// G-09: "Bugün" eskiden `new Date().toISOString().slice(0,10)` ile, yani UTC'ye göre üretiliyordu; Türkiye'de
// 00:00-03:00 arası önceki günü yazıyordu. todayLocal() aynı biçimi (YYYY-MM-DD) yerel takvime göre verir.
//
// SAKLANAN BİÇİM DEĞİŞMEZ: bu dosya yalnızca okur ve "bugün" dizgesi üretir; kayıtlardaki date/time/exitDate
// alanlarına dokunmaz, göç yapmaz.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

const pad2 = n => String(n).padStart(2, '0');

// Bileşenlerden yerel Date; taşan değerler (ör. 2026-02-31, 25:00) motorların da yaptığı gibi Invalid Date.
function build(y, mo, d, h = 0, mi = 0, s = 0) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 24 || mi > 59 || s > 59 || (h === 24 && (mi || s))) return new Date(NaN);
  const dt = new Date(y, mo - 1, d, h, mi, s);
  if (h !== 24 && (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d)) {
    // Ay sonunu taşan gün (2026-02-31). Yaz saati geçişindeki olmayan saatler gün değiştirmez, geçerli kalır.
    return new Date(NaN);
  }
  return dt;
}

/** "YYYY-MM-DD" → o günün YEREL gece yarısı. Biçim dışı ya da boş değerde Invalid Date. */
export function parseLocalDate(s) {
  const m = typeof s === 'string' ? DATE_RE.exec(s.trim()) : null;
  if (!m) return new Date(NaN);
  return build(+m[1], +m[2], +m[3]);
}

/**
 * Yerel tarih-saat. İki kullanım:
 *   parseLocalDateTime('2026-12-19', '14:30')   — kayıttaki date + time alanları
 *   parseLocalDateTime('2026-12-19 14:30')      — tek dizge (boşluk ya da 'T' ile)
 * Saat yoksa/boşsa 00:00. Saniye isteğe bağlı. Tarih geçersizse Invalid Date (eski davranışla aynı:
 * Chromium da `new Date(' 00:00')` için Invalid Date veriyordu). Tanınmayan bir biçimde (ör. eski bir
 * yedekten gelen alışılmadık dizge) motorun kendi ayrıştırmasına düşülür: Chromium'daki eski sonuç korunur.
 */
export function parseLocalDateTime(date, time) {
  let str;
  if (time === undefined) str = typeof date === 'string' ? date.trim() : '';
  else {
    const d = typeof date === 'string' ? date.trim() : '';
    const t = typeof time === 'string' ? time.trim() : '';
    str = t ? `${d} ${t}` : d;
  }
  if (!str) return new Date(NaN);
  const m = DATETIME_RE.exec(str);
  if (!m) {
    if (/^\d{4}-\d{2}-\d{2}\s/.test(str)) return new Date(NaN);  // tarih tamam, saat bozuk: Invalid Date
    return new Date(str);
  }
  return build(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}

/** parseLocalDateTime(...).getTime(); geçersizde NaN. Sıralama ve süzgeçler için. */
export function localTimestamp(date, time) {
  return parseLocalDateTime(date, time).getTime();
}

/** Yerel takvime göre "YYYY-MM-DD" (G-09). Saklanan biçimle aynı; UTC'ye bakmaz. */
export function todayLocal(now = new Date()) {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}
