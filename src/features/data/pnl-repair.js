// TradeLog — "P&L'i yeniden hesapla": aday tarama ve onaylı düzeltme (Aşama 2, Kart 10 — A2-21).
//
// Bağlam: docs/raporlar/acil-duzeltme-p0.md "Eski (zaten bozulmuş) kayıtlar için öneri". Acil düzeltmeler
// yalnızca bundan sonraki hesapları düzeltti; eski kayıtlar otomatik değiştirilmedi. Bu modül:
//  - scanPnlRepairs(trades): SAF. Hiçbir kaydı değiştirmez; düzeltilebilir adayları (G-01, G-04, G-05)
//    "şu an kayıtlı → doğru hesaplanan" önizlemesiyle, G-03 adaylarını "elle kontrol edin" listesiyle döndürür.
//  - applyPnlRepairs(trades, ids): yalnızca kullanıcının onayladığı kimlikler için, taramayı o an yeniden
//    yapıp yalnızca `pnl` ve `outcome` alanlarını yazar. Başka alan eklenmez, silinmez, yeniden adlandırılmaz.
//    Kaydetme (saveData → IndexedDB + bulut push) çağıranın işi.
// Doğru değer, kapanış ve düzenleme formlarının kullandığı formülün ta kendisiyle hesaplanır (src/lib/pnl.js).
//
// Yanlış pozitif olmasın diye adaylar yalnızca hatanın bilinen izine göre seçilir; formülle uyuşmayan her
// kayıt aday değildir (ör. eski bir sürümde elle girilmiş P&L):
//  G-01 kapalı, kısmi çıkış var, kalan poz > 0 ve kayıtlı P&L = YALNIZCA kalanın P&L'i (kısmi realize eksik).
//       (Kısmi çıkışlı işlem kalan pozisyonla düzenlenince eski recalcEntry de aynı izi bırakıyordu — G-04'ün
//       bu biçimi de G-01 olarak listelenir; doğru değer aynı formülden gelir.)
//  G-04 kapalı, kısmi çıkış var, sonuç BE ve kayıtlı P&L 0, ama kısmi realize toplamı ≠ 0.
//  G-05 kapalı, kısmi çıkış yok, poz > 0; formülle hesaplanan P&L'in işareti (ya da WIN/LOSS) kayıtlıdan farklı.
//  G-03 kısmi çıkıştan sonra (aynı gün ya da sonra; sıra yalnızca gün düzeyinde biliniyor) kademe eklenmiş
//       olabilir → giriş/poz güvenilmez; otomatik düzeltilmez, yalnızca listelenir. Açık işlemler de listelenir.
import { computeClosePnl, roundPnl } from '../../lib/pnl.js';

const EPS = 0.011; // kayıtlı değerler 2 basamağa yuvarlı; yuvarlama farkını eşit say
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const sign = v => (v > 0.01 ? 1 : v < -0.01 ? -1 : 0);

function g03Reason(t) {
  const partials = Array.isArray(t.partialExits) ? t.partialExits : [];
  const entries = Array.isArray(t.entries) ? t.entries : [];
  if (!partials.length || entries.length < 2) return null;
  const pDates = partials.map(p => p && p.date).filter(Boolean).sort();
  const added = entries.slice(1);
  const firstPartial = pDates[0];
  const suspicious = added.filter(e => !e || !e.date || !firstPartial || e.date >= firstPartial);
  if (!suspicious.length) return null;
  return `Kısmi çıkıştan (${firstPartial || 'tarih yok'}) sonra kademe eklenmiş olabilir `
    + `(${suspicious.map(e => (e && e.date) || 'tarih yok').join(', ')}). Ortalama giriş ve pozisyon büyüklüğünü elle kontrol edin.`;
}

function classify(t) {
  if (!t || t.isOpen !== false) return null;
  if (!isNum(t.entry) || t.entry <= 0 || !isNum(t.exitPrice) || t.exitPrice <= 0 || !isNum(t.pnl)) return null;
  if (t.direction !== 'long' && t.direction !== 'short') return null;
  const partials = Array.isArray(t.partialExits) ? t.partialExits : [];
  const posSize = isNum(t.posSize) ? t.posSize : 0;
  const c = computeClosePnl({ direction: t.direction, entry: t.entry, exitPrice: t.exitPrice, posSize, partialExits: partials });
  const after = { pnl: roundPnl(c.usd), outcome: c.outcome };
  const stored = t.pnl;
  if (Math.abs(stored - after.pnl) <= EPS && t.outcome === after.outcome) return null; // zaten doğru

  let kind = null;
  if (partials.length) {
    if (Math.abs(c.realized) <= 0.01) return null;
    if (t.outcome === 'be' && Math.abs(stored) <= 0.01) kind = 'G-04';
    else if (posSize > 0 && Math.abs(stored - roundPnl(c.remUsd)) <= EPS) kind = 'G-01';
  } else if (posSize > 0) {
    const wl = o => o === 'win' || o === 'loss';
    const signFlip = sign(stored) !== 0 && sign(c.usd) !== 0 && sign(stored) !== sign(c.usd);
    const outcomeFlip = wl(t.outcome) && wl(after.outcome) && t.outcome !== after.outcome;
    if (signFlip || outcomeFlip) kind = 'G-05';
  }
  if (!kind) return null;
  return { kind, before: { pnl: stored, outcome: t.outcome }, after };
}

const KIND_TEXT = {
  'G-01': 'Kısmi çıkışların realize P&L\'i toplama eklenmemiş',
  'G-04': 'Kısmi çıkışlı işlem düzenlenince P&L 0 kalmış',
  'G-05': 'Yön değiştirildikten sonra eski yöne göre P&L/sonuç kalmış',
};

export function scanPnlRepairs(trades) {
  const fixes = [];
  const manual = [];
  for (const t of trades || []) {
    const reason = t ? g03Reason(t) : null;
    if (reason) { manual.push({ id: t.id, symbol: t.symbol, date: t.date, kind: 'G-03', reason }); continue; }
    const r = classify(t);
    if (r) fixes.push({ id: t.id, symbol: t.symbol, date: t.date, kind: r.kind, text: KIND_TEXT[r.kind], before: r.before, after: r.after });
  }
  return { fixes, manual };
}

/** Yalnızca onaylanan kimlikler; tarama o an yeniden yapılır (arada değişen kayıt yazılmaz). Yalnızca pnl ve outcome. */
export function applyPnlRepairs(trades, ids) {
  const want = new Set((ids || []).map(String));
  const applied = [];
  for (const f of scanPnlRepairs(trades).fixes) {
    if (!want.has(String(f.id))) continue;
    const t = trades.find(x => String(x.id) === String(f.id));
    if (!t) continue;
    t.pnl = f.after.pnl;
    t.outcome = f.after.outcome;
    applied.push(f);
  }
  return applied;
}
