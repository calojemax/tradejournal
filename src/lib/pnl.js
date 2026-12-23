// TradeLog — kapanış P&L'i ve sonucu için ortak saf hesap (Aşama 2, Kart 10 — A2-21).
//
// Eskiden aynı formül iki yerde ayrı ayrı yazılıydı: kapanış formu (close.js → recalcClose) ve
// + Ekle/düzenleme formu (entry-form.js → recalcEntry). "P&L'i yeniden hesapla" aracı da aynı formülü
// kullanmalı; üç kopya yerine tek saf fonksiyon. DOM'a, depolamaya ve global duruma dokunmaz.
// Formül ve eşikler iki fonksiyondaki eski satırlarla birebir aynı (davranış değişmez):
//   priceDiff = long ? exit − entry : entry − exit
//   remUsd    = posSize ? posSize · |exit − entry| / entry · (priceDiff ≥ 0 ? 1 : −1) : 0
//   realized  = Σ partialExits[i].pnl (eksikse 0)
//   usd       = remUsd + realized
//   outcome   = |usd| > 0.01 ? (usd > 0 ? 'win' : 'loss') : 'be'
//   isProfit  = kısmi çıkış varsa usd ≥ 0, yoksa priceDiff ≥ 0 (yalnızca gösterim rengi)
// Kayda yazılan P&L iki formda da parseFloat(usd.toFixed(2)) — roundPnl.

export function computeClosePnl({ direction, entry, exitPrice, posSize, partialExits }) {
  const priceDiff = direction === 'long' ? exitPrice - entry : entry - exitPrice;
  const remUsd = posSize ? posSize * Math.abs(exitPrice - entry) / entry * (priceDiff >= 0 ? 1 : -1) : 0;
  const partials = partialExits || [];
  const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);
  const usd = remUsd + realized;
  const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;
  return { priceDiff, remUsd, realized, usd, outcome: outcomeForPnl(usd), isProfit, partials };
}

export function outcomeForPnl(usd) {
  let outcome = 'be';
  if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';
  return outcome;
}

export const roundPnl = usd => parseFloat(usd.toFixed(2));

// Kart 11 — A2-30: kısmi çıkış P&L'i. positions.js'teki (recalcPartialClose / confirmPartialClose) eski satırın
// birebir aynısı: size · |price − entry| / entry · (priceDiff ≥ 0 ? 1 : −1). Kayda roundPnl ile yazılır.
export function partialExitPnl({ direction, entry, price, size }) {
  const priceDiff = direction === 'long' ? price - entry : entry - price;
  return size * Math.abs(price - entry) / entry * (priceDiff >= 0 ? 1 : -1);
}

const isNum = v => typeof v === 'number' && Number.isFinite(v);

/**
 * Kart 11 — A2-30: giriş fiyatı düzenlenen işlemin kısmi çıkışlarını yeni girişle yeniden hesaplar. SAF: girdiyi
 * değiştirmez; her kısmi çıkış için yeni bir nesne döner. Yalnızca `pnl` değişir (anahtar kümesi, sıra ve diğer
 * alanlar aynı; yeni alan eklenmez). Fiyatı ya da miktarı sayı olmayan kısmi çıkışın pnl'i olduğu gibi kalır.
 * entry geçersizse (sayı değil ya da ≤ 0) liste olduğu gibi kopyalanır.
 */
export function recalcPartialExits(partialExits, { direction, entry }) {
  const list = Array.isArray(partialExits) ? partialExits : [];
  const ok = isNum(entry) && entry > 0;
  return list.map(p => {
    if (!p || typeof p !== 'object') return p;
    if (!ok || !isNum(p.price) || !isNum(p.size)) return { ...p };
    return { ...p, pnl: roundPnl(partialExitPnl({ direction, entry, price: p.price, size: p.size })) };
  });
}
