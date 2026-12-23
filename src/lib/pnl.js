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
