// TradeLog — Başlıktaki istatistik çubuğu.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';

// ── STATS ──
export function updateStats() {
  const closed = trades.filter(t => !t.isOpen);
  const wins = closed.filter(t => t.outcome === 'win').length;
  const openCount = trades.filter(t => t.isOpen).length;
  const netPnl = closed.reduce((s,t) => s+(t.pnl||0), 0);
  const wr = closed.length > 0 ? Math.round(wins/closed.length*100) : null;

  document.getElementById('stat-total').textContent = trades.length + (openCount > 0 ? ` (${openCount}⏳)` : '');
  document.getElementById('stat-wr').textContent = wr !== null ? `${wr}%` : '—';
  document.getElementById('stat-wr').className = `stat-val ${wr >= 50 ? 'pos' : wr !== null ? 'neg' : ''}`;
  document.getElementById('stat-pnl').textContent = `${netPnl>=0?'+':''}$${netPnl.toFixed(0)}`;
  document.getElementById('stat-pnl').className = `stat-val ${netPnl>0?'pos':netPnl<0?'neg':''}`;
}
