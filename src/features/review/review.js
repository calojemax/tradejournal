// TradeLog — Review sayfası (7 gün / 30 gün / tümü).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades } from '../../state/store.js';
import { escapeHtml as esc } from '../../lib/escape.js';
import { localTimestamp } from '../../lib/date.js';

// ── WEEKLY/MONTHLY/ALL REVIEW ──
let reviewPeriod = 7;

export function setReviewPeriod(btn, days) {
  reviewPeriod = days;
  document.querySelectorAll('#review-period-tabs .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderReview();
}

export function renderReview() {
  const el = document.getElementById('review-content');
  if (!el) return;

  const now = Date.now();
  const isAll = reviewPeriod === 'all';
  const cutoff = isAll ? 0 : now - reviewPeriod * 24 * 3600 * 1000;
  const periodTrades = trades.filter(t => {
    if (isAll) return true;
    const ts = localTimestamp(t.date || '', t.time || '00:00');  // G-31: Safari'de de yerel saat
    return ts >= cutoff;
  });
  const closed = periodTrades.filter(t => !t.isOpen);

  const periodLabel = isAll ? 'Tüm Zamanlar' : reviewPeriod === 7 ? 'Son 7 Gün' : `Son ${reviewPeriod} Gün`;
  const reportLabel = isAll ? 'Genel Rapor' : reviewPeriod === 7 ? 'Haftalık Rapor' : 'Aylık Rapor';

  if (periodTrades.length === 0) {
    el.innerHTML = `<div class="empty-state"><div class="icon">📊</div><h3>${periodLabel} için veri yok</h3><p>Trade kaydetmeye başla, özet burada belirir.</p></div>`;
    return;
  }

  const wins = closed.filter(t => t.outcome === 'win').length;
  const losses = closed.filter(t => t.outcome === 'loss').length;
  const wr = closed.length > 0 ? (wins / closed.length * 100).toFixed(0) : 0;
  const pnl = closed.reduce((s,t) => s + (t.pnl||0), 0);

  // Most common mistake
  const mistakeCount = {};
  closed.forEach(t => (t.mistakes||[]).forEach(m => { if (m !== 'Hatasız') mistakeCount[m] = (mistakeCount[m]||0) + 1; }));
  const topMistake = Object.entries(mistakeCount).sort((a,b) => b[1]-a[1])[0];

  // Best setup
  const setupPnl = {};
  closed.forEach(t => {
    const strats = Array.isArray(t.strategies) ? t.strategies : (t.strategy ? [t.strategy] : []);
    strats.forEach(s => { setupPnl[s] = (setupPnl[s]||0) + (t.pnl||0); });
  });
  const bestSetup = Object.entries(setupPnl).sort((a,b) => b[1]-a[1])[0];
  const worstSetup = Object.entries(setupPnl).sort((a,b) => a[1]-b[1])[0];

  // Worst emotion
  const emoPnl = {};
  closed.forEach(t => { if (t.emotion) emoPnl[t.emotion] = (emoPnl[t.emotion]||0) + (t.pnl||0); });
  const worstEmo = Object.entries(emoPnl).sort((a,b) => a[1]-b[1])[0];

  // Plan compliance
  const planFollowed = closed.filter(t => t.planCompliance === true).length;
  const planRate = closed.length > 0 ? (planFollowed / closed.length * 100).toFixed(0) : 0;

  // Daily distribution
  const byDay = {};
  periodTrades.forEach(t => { byDay[t.date] = (byDay[t.date]||0) + 1; });
  const days = Object.entries(byDay).sort();

  // Compute period days for overtrading check
  const periodDays = isAll ? Math.max(1, days.length) : reviewPeriod;
  const avgPerDay = periodTrades.length / periodDays;

  el.innerHTML = `
    <div style="margin-bottom:14px">
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:1.5px;font-weight:700;margin-bottom:4px">${reportLabel}</div>
      <div style="font-size:18px;font-weight:800">${periodLabel}</div>
    </div>

    <div class="analytics-grid">
      <div class="analytics-card">
        <div class="a-label">Trade Sayısı</div>
        <div class="a-val">${periodTrades.length}</div>
        <div class="a-sub">${closed.length} kapalı / ${periodTrades.length - closed.length} açık</div>
      </div>
      <div class="analytics-card">
        <div class="a-label">Win Rate</div>
        <div class="a-val ${wr >= 50 ? 'pos' : 'neg'}">${wr}%</div>
        <div class="a-sub">${wins}W / ${losses}L</div>
      </div>
      <div class="analytics-card full">
        <div class="a-label">Net P&L</div>
        <div class="a-val ${pnl >= 0 ? 'pos' : 'neg'}">${pnl>=0?'+':''}$${pnl.toFixed(2)}</div>
        <div class="a-sub">Plan uyumu: ${planRate}%</div>
      </div>
    </div>

    ${topMistake ? `
    <div class="analytics-card" style="margin-top:12px;border-color:var(--red)">
      <div class="a-label" style="color:var(--red)">⚠️ En Sık Yapılan Hata</div>
      <div style="font-size:18px;font-weight:700;margin-top:6px">${esc(topMistake[0])}</div>
      <div class="a-sub">${topMistake[1]} kez işaretledin — gelecek dönem için hedefin ne?</div>
    </div>` : ''}

    ${bestSetup ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label" style="color:var(--green)">🏆 En Kârlı Setup</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${esc(bestSetup[0])}</div>
      <div class="a-sub" style="color:var(--green)">+$${bestSetup[1].toFixed(0)}</div>
    </div>` : ''}

    ${worstSetup && worstSetup[1] < 0 ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label" style="color:var(--red)">🩸 En Zararlı Setup</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${esc(worstSetup[0])}</div>
      <div class="a-sub" style="color:var(--red)">$${worstSetup[1].toFixed(0)}</div>
    </div>` : ''}

    ${worstEmo && worstEmo[1] < 0 ? `
    <div class="analytics-card" style="margin-top:10px">
      <div class="a-label">🚨 Riskli Duygu Durumu</div>
      <div style="font-size:16px;font-weight:700;margin-top:6px">${esc(worstEmo[0])}</div>
      <div class="a-sub" style="color:var(--red)">$${worstEmo[1].toFixed(0)} bu duygu durumunda</div>
    </div>` : ''}

    <div class="analytics-card full" style="margin-top:12px">
      <div class="a-label">Günlük Aktivite</div>
      <div style="margin-top:8px;max-height:240px;overflow-y:auto">
        ${days.map(([d, n]) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px"><span style="font-family:'Space Mono',monospace">${esc(d)}</span><span style="color:${n >= 3 ? 'var(--red)' : 'var(--muted)'}">${n} trade${n >= 3 ? ' ⚠️' : ''}</span></div>`).join('')}
      </div>
    </div>

    <div class="analytics-card full" style="margin-top:12px;background:rgba(0,229,255,0.04);border-color:var(--accent)">
      <div class="a-label" style="color:var(--accent)">💭 Dönem Çıkarımları</div>
      <div style="margin-top:10px;font-size:13px;line-height:1.7;color:var(--text)">
        ${pnl >= 0 ? '✓ Dönem pozitif kapandı.' : '✗ Dönem negatif kapandı — hatalarına bak.'}<br>
        ${wr >= 50 ? '✓ Win rate ≥ %50.' : '✗ Win rate düşük — setup kalitesini sorgula.'}<br>
        ${planRate >= 80 ? '✓ Plan uyumu yüksek.' : '✗ Plan uyumu düşük — disiplin sorunu.'}<br>
        ${avgPerDay > 3 ? `✗ Günlük ${avgPerDay.toFixed(1)} trade ortalaması — overtrading.` : `✓ Trade sayısı makul (günlük ort. ${avgPerDay.toFixed(1)}).`}
      </div>
    </div>
  `;
}
