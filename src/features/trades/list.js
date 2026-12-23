// TradeLog — Journal listesi, filtre ve silme.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { trades, setTrades } from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';

let currentFilter = 'all';

// ── RENDER ──
export function setFilter(f, btn) {
  currentFilter = f;
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  renderTradeList();
}

export function renderTradeList() {
  const list = document.getElementById('trade-list');
  const filtered = trades.filter(t => {
    if (currentFilter === 'all') return true;
    if (currentFilter === 'open') return t.isOpen;
    if (currentFilter === 'closed') return !t.isOpen;
    if (currentFilter === 'win') return t.outcome === 'win';
    if (currentFilter === 'loss') return t.outcome === 'loss';
    if (currentFilter === 'long') return t.direction === 'long';
    if (currentFilter === 'short') return t.direction === 'short';
    return true;
  });

  if (filtered.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="icon">📋</div><h3>İşlem yok</h3><p>+ Ekle sekmesinden işlem kaydet</p></div>`;
    return;
  }

  list.innerHTML = filtered.map(t => {
    const isOpen = t.isOpen;
    const hasPnl = t.pnl !== null && t.pnl !== undefined;
    const pnlCls = isOpen ? 'open-col' : !hasPnl ? '' : t.pnl > 0 ? 'pos' : t.pnl < 0 ? 'neg' : '';
    const pnlStr = isOpen ? 'AÇIK' : !hasPnl ? '—' : t.pnl >= 0 ? `+$${t.pnl.toFixed(2)}` : `-$${Math.abs(t.pnl).toFixed(2)}`;

    let calcLine = '';
    if (t.posSize) {
      const parts = [`Poz: $${t.posSize.toLocaleString()}`];
      if (t.entries && t.entries.length > 1) parts.push(`Ort. Giriş: ${t.entry}  ·  ${t.entries.length}× kademe`);
      if (t.entry && t.sl) {
        const risk = t.posSize * Math.abs((t.sl-t.entry)/t.entry);
        parts.push(`Risk: $${risk.toFixed(0)}`);
      }
      if (t.rr) parts.push(`R:R 1:${t.rr}`);
      calcLine = parts.join('  ·  ');
    } else if (t.rr) {
      calcLine = `R:R 1:${t.rr}`;
    }

    // Partial exits summary line
    const partialLine = (t.partialExits && t.partialExits.length > 0)
      ? `<div class="card-calc" style="color:var(--accent)">📤 ${t.partialExits.length} kısmi çıkış · Realize: ${t.partialExits.reduce((s,p)=>s+p.pnl,0)>=0?'+':''}$${t.partialExits.reduce((s,p)=>s+p.pnl,0).toFixed(2)}</div>`
      : '';

    return `<div class="trade-card ${isOpen?'open':t.outcome}" onclick="showDetail(${t.id}, false)">
      <div class="card-top">
        <div>
          <div class="card-symbol">${t.symbol}${t.tradeNumber ? ` <span style="font-size:11px;color:var(--muted);font-weight:400">#${t.tradeNumber}</span>` : ''}</div>
          <div class="card-meta">
            <span class="badge badge-${t.direction}">${t.direction.toUpperCase()}</span>
            <span class="badge badge-tf">${t.timeframe}</span>
            ${(() => {
              const strats = Array.isArray(t.strategies) ? t.strategies : t.strategy ? [t.strategy] : [];
              return strats.length ? `<span class="badge badge-tf">${strats.join(' + ')}</span>` : '';
            })()}
            ${isOpen ? `<span class="badge badge-open">⏳ AÇIK</span>` : ''}
          </div>
        </div>
        <div style="text-align:right">
          <div class="card-pnl ${pnlCls}">${pnlStr}</div>
          <div class="card-date">${t.date} ${t.time}</div>
          <div style="display:flex;gap:4px;justify-content:flex-end;margin-top:6px">
            <button class="delete-btn" onclick="editTrade(event,${t.id})" style="position:static;padding:3px 6px">✏️</button>
            <button class="delete-btn" onclick="deleteTrade(event,${t.id})" style="position:static;padding:3px 6px">🗑</button>
          </div>
        </div>
      </div>
      ${calcLine ? `<div class="card-calc">${calcLine}</div>` : ''}
      ${partialLine}
      ${t.note ? `<div class="card-note">${t.note.slice(0,90)}${t.note.length>90?'...':''}</div>` : ''}
      ${isOpen ? `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin-top:10px">
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px" onclick="event.stopPropagation();openAddPositionModal(${t.id})">➕ KADEME</button>
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px;border-color:var(--accent);color:var(--accent)" onclick="event.stopPropagation();openPartialCloseModal(${t.id})">📤 KISMİ ÇIKIŞ</button>
          <button class="btn-close-trade" style="margin-top:0;font-size:9px;padding:8px 4px" onclick="event.stopPropagation();openCloseModal(${t.id})">🔒 TAM KAPAT</button>
        </div>` : ''}
    </div>`;
  }).join('');
}

export function deleteTrade(e, id) {
  e.stopPropagation();
  if (confirm('Bu işlemi silmek istiyor musun?')) {
    setTrades(trades.filter(t => t.id !== id));
    saveData(); renderTradeList(); updateStats();
    showToast('Silindi');
  }
}
