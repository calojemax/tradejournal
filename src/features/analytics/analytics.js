// TradeLog — Analiz sayfası.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';
import { renderEquityCurve, renderQualityBreakdown, renderEmotionBreakdown } from './charts.js';
import { escapeHtml as esc } from '../../lib/escape.js';

// ── ANALYTICS ──
export function updateAnalytics() {
  // Render new sections regardless
  renderEquityCurve();
  renderQualityBreakdown();
  renderEmotionBreakdown();

  const closed = trades.filter(t => !t.isOpen);
  const openCount = trades.filter(t => t.isOpen).length;

  document.getElementById('a-total').textContent = trades.length;
  document.getElementById('a-open-count').textContent = openCount > 0 ? `${openCount} açık pozisyon` : 'tümü kapalı';

  if (closed.length === 0) return;
  const wins = closed.filter(t => t.outcome === 'win');
  const losses = closed.filter(t => t.outcome === 'loss');
  const wr = ((wins.length/closed.length)*100).toFixed(1);
  const netPnl = closed.reduce((s,t) => s+(t.pnl||0), 0);
  const pnlList = closed.map(t=>t.pnl||0).filter(p=>p!==0);
  const best = pnlList.length ? Math.max(...pnlList) : 0;
  const worst = pnlList.length ? Math.min(...pnlList) : 0;

  document.getElementById('a-wr').textContent = `${wr}%`;
  document.getElementById('a-wl-text').textContent = `${wins.length}W / ${losses.length}L`;
  document.getElementById('a-wl-bar').style.width = `${wr}%`;
  document.getElementById('a-wins').textContent = `${wins.length} kazanç`;
  document.getElementById('a-losses').textContent = `${losses.length} kayıp`;

  const pnlEl = document.getElementById('a-pnl');
  pnlEl.textContent = `${netPnl>=0?'+':''}$${netPnl.toFixed(2)}`;
  pnlEl.className = `a-val ${netPnl>=0?'pos':'neg'}`;

  const avgW = wins.length ? wins.reduce((s,t)=>s+(t.pnl||0),0)/wins.length : 0;
  const avgL = losses.length ? Math.abs(losses.reduce((s,t)=>s+(t.pnl||0),0)/losses.length) : 0;
  document.getElementById('a-rr').textContent = avgL > 0 ? `1:${(avgW/avgL).toFixed(2)}` : '—';

  document.getElementById('a-best').textContent = pnlList.length ? `+$${best.toFixed(2)}` : '—';
  document.getElementById('a-best-sym').textContent = closed.find(t=>t.pnl===best)?.symbol || '';
  document.getElementById('a-worst').textContent = pnlList.length ? `-$${Math.abs(worst).toFixed(2)}` : '—';
  document.getElementById('a-worst-sym').textContent = closed.find(t=>t.pnl===worst)?.symbol || '';

  // Strategy
  const strats = {};
  closed.forEach(t => {
    if (!t.strategy) return;
    if (!strats[t.strategy]) strats[t.strategy] = {total:0,wins:0};
    strats[t.strategy].total++;
    if (t.outcome === 'win') strats[t.strategy].wins++;
  });
  document.getElementById('strategy-breakdown').innerHTML = Object.keys(strats).length === 0
    ? '<span style="color:var(--muted);font-size:13px">Strateji verisi yok</span>'
    : Object.entries(strats).sort((a,b)=>b[1].total-a[1].total).map(([name,s]) => {
        const wr = Math.round(s.wins/s.total*100);
        return `<div class="symbol-row"><span class="symbol-name">${esc(name)}</span><div class="symbol-meta"><div class="${wr>=50?'pos':'neg'}" style="font-weight:700;font-family:'Space Mono',monospace">${wr}%</div><div class="symbol-trades">${s.total} işlem</div></div></div>`;
      }).join('');

  // Symbols
  const syms = {};
  closed.forEach(t => {
    if (!syms[t.symbol]) syms[t.symbol] = {total:0,pnl:0};
    syms[t.symbol].total++; syms[t.symbol].pnl += (t.pnl||0);
  });
  document.getElementById('symbol-breakdown').innerHTML = Object.entries(syms)
    .sort((a,b)=>b[1].total-a[1].total)
    .map(([sym,s]) => `<div class="symbol-row"><span class="symbol-name">${esc(sym)}</span><div class="symbol-meta"><div class="${s.pnl>=0?'pos':'neg'}" style="font-weight:700;font-family:'Space Mono',monospace">${s.pnl>=0?'+':''}$${s.pnl.toFixed(2)}</div><div class="symbol-trades">${s.total} işlem</div></div></div>`).join('')
    || '<span style="color:var(--muted);font-size:13px">Veri yok</span>';
}
