// TradeLog — Disiplin ve canlı risk uyarıları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';
import { todayLocal, localTimestamp } from '../../lib/date.js';

// ── DISCIPLINE WARNINGS ──
export function updateDisciplineWarnings() {
  const container = document.getElementById('discipline-warnings');
  if (!container) return;
  const warnings = [];

  const today = todayLocal();  // G-09: yerel gün
  const todaysTrades = trades.filter(t => t.date === today);
  if (todaysTrades.length >= 3) {
    warnings.push({ icon: '🚨', text: `Bugün ${todaysTrades.length} trade açtın. Overtrading riski.`, color: 'red' });
  }

  // Last 3 trades win streak
  const closed = trades.filter(t => !t.isOpen).slice(-3);
  if (closed.length === 3 && closed.every(t => t.outcome === 'win')) {
    warnings.push({ icon: '⚡', text: 'Son 3 trade kazanç. Overconfidence — kurallarına sıkı sıkı bağlı kal.', color: 'orange' });
  }

  // Last trade was loss → revenge risk
  const lastClosed = trades.filter(t => !t.isOpen).slice(-1)[0];
  if (lastClosed && lastClosed.outcome === 'loss') {
    const lastTime = localTimestamp(lastClosed.date, lastClosed.time || '00:00');  // G-31
    const hoursSince = (Date.now() - lastTime) / 3600000;
    if (hoursSince < 2) {
      warnings.push({ icon: '🛑', text: 'Son trade kayıptı (< 2 saat önce). İntikam tradesinden kaçın.', color: 'red' });
    }
  }

  // Today's loss streak
  const todaysLosses = todaysTrades.filter(t => t.outcome === 'loss').length;
  if (todaysLosses >= 2) {
    warnings.push({ icon: '⛔', text: `Bugün ${todaysLosses} kayıp aldın. Bugün durmayı düşün.`, color: 'red' });
  }

  if (warnings.length === 0) {
    container.style.display = 'none';
    return;
  }

  container.style.display = 'block';
  container.innerHTML = warnings.map(w => {
    const bg = w.color === 'red' ? 'rgba(255,61,110,0.1)' : 'rgba(255,149,0,0.1)';
    const border = w.color === 'red' ? 'var(--red)' : 'var(--orange)';
    const text = w.color === 'red' ? 'var(--red)' : 'var(--orange)';
    return `<div style="background:${bg};border:1px solid ${border};color:${text};padding:11px 14px;border-radius:10px;font-size:12px;line-height:1.5;margin-bottom:8px;font-weight:600">${w.icon} ${w.text}</div>`;
  }).join('');
}

// Live R:R + risk warnings tied to inputs
export function checkLiveRiskWarnings() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const sl = parseFloat(document.getElementById('f-sl').value);
  const tp = parseFloat(document.getElementById('f-tp').value);
  const pos = parseFloat(document.getElementById('f-possize').value);

  let liveWarn = '';
  if (entry && sl && tp) {
    const risk = Math.abs((sl - entry) / entry);
    const reward = Math.abs((tp - entry) / entry);
    if (risk > 0) {
      const rr = reward / risk;
      if (rr < 1.5) liveWarn += `<div style="background:rgba(255,149,0,0.1);border:1px solid var(--orange);color:var(--orange);padding:8px 12px;border-radius:8px;font-size:11px;margin-top:8px">⚠️ R:R ${rr.toFixed(2)} — 1:1.5 altında. Beklenen değer düşük.</div>`;
    }
  }
  if (entry && sl && pos) {
    const riskUsd = pos * Math.abs((sl - entry) / entry);
    // Assume $5000 baseline, warn if risk > $200 (4%)
    if (riskUsd > 200) liveWarn += `<div style="background:rgba(255,61,110,0.1);border:1px solid var(--red);color:var(--red);padding:8px 12px;border-radius:8px;font-size:11px;margin-top:8px">🚨 Risk: $${riskUsd.toFixed(0)}. Yüksek risk — pozisyonu küçült.</div>`;
  }

  // Append to discipline warnings live
  let liveBox = document.getElementById('live-risk-warnings');
  if (!liveBox) {
    liveBox = document.createElement('div');
    liveBox.id = 'live-risk-warnings';
    const calcBox = document.getElementById('calc-box');
    if (calcBox) calcBox.parentNode.insertBefore(liveBox, calcBox.nextSibling);
  }
  liveBox.innerHTML = liveWarn;
}
