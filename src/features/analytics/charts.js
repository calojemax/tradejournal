// TradeLog — Analiz sayfası grafik ve kırılımları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';
import { escapeHtml as esc } from '../../lib/escape.js';
import { localTimestamp } from '../../lib/date.js';

// ── EQUITY CURVE ──
export function renderEquityCurve() {
  const el = document.getElementById('equity-curve');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.pnl != null)
    .sort((a,b) => localTimestamp(a.date, a.time||'00:00') - localTimestamp(b.date, b.time||'00:00'));  // G-31
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px;padding:10px 0">Kapanmış trade yok</div>'; return; }

  let cum = 0;
  const points = closed.map(t => { cum += t.pnl; return cum; });
  const max = Math.max(0, ...points);
  const min = Math.min(0, ...points);
  const range = max - min || 1;
  const w = 340, h = 140, pad = 4;
  const xStep = points.length > 1 ? (w - pad*2) / (points.length - 1) : 0;
  const yMap = v => h - pad - ((v - min) / range) * (h - pad*2);

  const pathD = points.map((p,i) => `${i === 0 ? 'M' : 'L'} ${pad + i*xStep} ${yMap(p)}`).join(' ');
  const zeroY = yMap(0);
  const lastVal = points[points.length-1];
  const color = lastVal >= 0 ? 'var(--green)' : 'var(--red)';

  // Drawdown calc
  let peak = 0, maxDD = 0;
  points.forEach(p => { if (p > peak) peak = p; const dd = peak - p; if (dd > maxDD) maxDD = dd; });

  el.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block">
      <line x1="${pad}" y1="${zeroY}" x2="${w-pad}" y2="${zeroY}" stroke="var(--border)" stroke-dasharray="3,3"/>
      <path d="${pathD}" stroke="${color}" stroke-width="2" fill="none" stroke-linejoin="round"/>
      ${points.map((p,i) => `<circle cx="${pad + i*xStep}" cy="${yMap(p)}" r="2.5" fill="${p >= 0 ? 'var(--green)' : 'var(--red)'}"/>`).join('')}
    </svg>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:8px;font-family:'Space Mono',monospace">
      <span>Toplam: <span style="color:${lastVal>=0?'var(--green)':'var(--red)'};font-weight:700">$${lastVal.toFixed(0)}</span></span>
      <span>Max DD: <span style="color:var(--red);font-weight:700">-$${maxDD.toFixed(0)}</span></span>
      <span>${closed.length} trade</span>
    </div>
  `;
}

// ── SETUP QUALITY × OUTCOME ──
export function renderQualityBreakdown() {
  const el = document.getElementById('quality-breakdown');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.outcome);
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px">Veri yok</div>'; return; }

  const buckets = { 'A+': [], 'A': [], 'B': [], 'C': [], '?': [] };
  closed.forEach(t => {
    const q = t.setupQuality || '?';
    if (buckets[q]) buckets[q].push(t);
    else buckets['?'].push(t);
  });

  let html = '';
  Object.entries(buckets).forEach(([q, list]) => {
    if (list.length === 0) return;
    const wins = list.filter(t => t.outcome === 'win').length;
    const wr = (wins / list.length * 100).toFixed(0);
    const totalPnl = list.reduce((s,t) => s + (t.pnl||0), 0);
    const colors = { 'A+': 'var(--green)', 'A': 'var(--accent)', 'B': 'var(--orange)', 'C': 'var(--red)', '?': 'var(--muted)' };
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--border);font-size:13px">
      <div style="display:flex;align-items:center;gap:10px">
        <span style="font-family:'Space Mono',monospace;font-weight:700;color:${colors[q]};min-width:24px">${q}</span>
        <span style="color:var(--muted);font-size:11px">${list.length} trade</span>
      </div>
      <div style="text-align:right">
        <div style="font-family:'Space Mono',monospace;font-weight:700;font-size:13px">${wr}% WR</div>
        <div style="font-family:'Space Mono',monospace;font-size:11px;color:${totalPnl>=0?'var(--green)':'var(--red)'}">${totalPnl>=0?'+':''}$${totalPnl.toFixed(0)}</div>
      </div>
    </div>`;
  });
  el.innerHTML = html || '<div style="color:var(--muted);font-size:12px">Veri yok</div>';
}

// ── EMOTION × OUTCOME ──
export function renderEmotionBreakdown() {
  const el = document.getElementById('emotion-breakdown');
  if (!el) return;
  const closed = trades.filter(t => !t.isOpen && t.outcome && t.emotion);
  if (closed.length === 0) { el.innerHTML = '<div style="color:var(--muted);font-size:12px">Veri yok</div>'; return; }

  const groups = {};
  closed.forEach(t => {
    if (!groups[t.emotion]) groups[t.emotion] = [];
    groups[t.emotion].push(t);
  });

  const sorted = Object.entries(groups).sort((a,b) => b[1].length - a[1].length);
  let html = '';
  sorted.forEach(([emo, list]) => {
    const wins = list.filter(t => t.outcome === 'win').length;
    const wr = (wins / list.length * 100).toFixed(0);
    const totalPnl = list.reduce((s,t) => s + (t.pnl||0), 0);
    html += `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--border);font-size:13px">
      <div style="display:flex;align-items:center;gap:10px">
        <span style="font-weight:700;min-width:90px">${esc(emo)}</span>
        <span style="color:var(--muted);font-size:11px">${list.length}x</span>
      </div>
      <div style="text-align:right">
        <div style="font-family:'Space Mono',monospace;font-weight:700;font-size:13px">${wr}% WR</div>
        <div style="font-family:'Space Mono',monospace;font-size:11px;color:${totalPnl>=0?'var(--green)':'var(--red)'}">${totalPnl>=0?'+':''}$${totalPnl.toFixed(0)}</div>
      </div>
    </div>`;
  });
  el.innerHTML = html;
}
