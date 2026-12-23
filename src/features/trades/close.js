// TradeLog — Kapanış formu (kapanış kimliği window.CLOSE_ID).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  trades, selectedMistakes, closeScreenshotData, setSelectedMistakes, setActiveCloseId,
} from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { renderTradeList } from './list.js';
import { removeCloseScreenshot } from '../images/screenshots.js';
import { showDetail } from './detail.js';

let cfOutcome = null;
let cfPnl = null;
let cfReview = { again: null, exit: null, plan: null };

export function openCloseModal(id) {
  // Store ID globally FIRST - before anything else
  window.CLOSE_ID = id;
  setActiveCloseId(id);
  cfOutcome = null;
  cfPnl = null;
  cfReview = { again: null, exit: null, plan: null };

  ['again-yes','again-partial','again-no','exit-early','exit-right','exit-late','plan-yes','plan-partial','plan-no'].forEach(k => {
    const el = document.getElementById('rq-' + k);
    if (el) el.className = 't3-btn';
  });

  document.getElementById('cf-exit').value = '';
  document.getElementById('cf-note').value = '';
  document.getElementById('cf-date').value = new Date().toISOString().slice(0,10);
  document.getElementById('close-calc-box').className = 'calc-box';
  document.getElementById('close-calc-box').innerHTML = '<div class="calc-empty">Kapanış fiyatı gir → P&L ve sonuç otomatik hesaplanır</div>';

  // Reset mistakes
  setSelectedMistakes([]);
  document.querySelectorAll('#mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));

  // Reset close screenshot
  removeCloseScreenshot();

  showDetail(id, true);
  // Store ID globally - most reliable approach
  window.CLOSE_ID = id;
}

export function setReview(key, val) {
  cfReview[key] = val;
  const cls = { yes:'active-yes', no:'active-no', partial:'active-partial', early:'active-no', right:'active-yes', late:'active-partial' };
  const groups = { again:['yes','partial','no'], exit:['early','right','late'], plan:['yes','partial','no'] };
  groups[key].forEach(v => {
    const el = document.getElementById(`rq-${key}-${v}`);
    if (el) el.className = 't3-btn' + (v === val ? ' ' + cls[v] : '');
  });
}

export function recalcClose() {
  const id = window.CLOSE_ID;
  const t = trades.find(x => x.id === id || String(x.id) === String(id));
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('cf-exit').value);
  const box = document.getElementById('close-calc-box');

  if (!exitPrice || !t.entry) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Kapanış fiyatı gir → P&L ve sonuç otomatik hesaplanır</div>';
    return;
  }

  // For LONG: profit if exit > entry. For SHORT: profit if exit < entry.
  const priceDiff = t.direction === 'long' ? exitPrice - t.entry : t.entry - exitPrice;
  const remUsd = t.posSize ? t.posSize * Math.abs(exitPrice - t.entry) / t.entry * (priceDiff >= 0 ? 1 : -1) : 0;
  // Toplam P&L = kısmi çıkışların realize P&L toplamı + kalan pozisyonun kapanış P&L'i
  const partials = t.partialExits || [];
  const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);
  const usd = remUsd + realized;
  const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;

  let outcome = 'be';
  if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';

  const rawMovePct = (exitPrice - t.entry) / t.entry * 100;
  // Direction-aware: positive = profit for this direction
  const dirMovePct = priceDiff / t.entry * 100;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row">
      <span class="calc-key">Fiyat Hareketi</span>
      <span class="calc-val ${rawMovePct>=0?'pos':'neg'}">${rawMovePct>=0?'+':''}${rawMovePct.toFixed(2)}%</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Yön Bazlı Hareket</span>
      <span class="calc-val ${dirMovePct>=0?'pos':'neg'}">${dirMovePct>=0?'+':''}${dirMovePct.toFixed(2)}% (${t.direction==='long'?'Long':'Short'})</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Sonuç</span>
      <span class="calc-val" style="font-weight:800;font-size:15px;color:${outcome==='win'?'var(--green)':outcome==='loss'?'var(--red)':'var(--muted)'}">
        ${outcome==='win'?'✓ WIN':outcome==='loss'?'✗ LOSS':'= BE'}
      </span>
    </div>
    ${partials.length ? `<div class="calc-row"><span class="calc-key">Kısmi Realize (${partials.length}×) + Kalan</span><span class="calc-val">${realized>=0?'+':''}$${realized.toFixed(2)} ${remUsd>=0?'+':'−'} $${Math.abs(remUsd).toFixed(2)}</span></div>` : ''}
    <div class="calc-row">
      <span class="calc-key">Gerçekleşen P&L</span>
      <span class="calc-val ${isProfit?'pos':'neg'}">${isProfit?'+':''}$${usd.toFixed(2)}</span>
    </div>
    ${t.sl ? `<div class="calc-row"><span class="calc-key">SL'e Mesafe</span><span class="calc-val">${(Math.abs(exitPrice-t.sl)/Math.abs(t.entry-t.sl)*100).toFixed(0)}% kaldı</span></div>` : ''}
  `;

  cfOutcome = outcome;
  cfPnl = usd;
}

function parsePnl(val) {
  if (!val && val !== 0) return NaN;
  // Replace comma with dot for locales that use comma as decimal separator
  return parseFloat(String(val).replace(',', '.'));
}

export function closeTrade() {
  const id = window.CLOSE_ID;
  const t = trades.find(x => x.id === id || String(x.id) === String(id));
  if (!t) { showToast('⚠️ Modalı kapatıp tekrar aç. ID: ' + id, 'err'); return; }

  const exitPrice = parseFloat(document.getElementById('cf-exit').value);
  if (!exitPrice) {
    showToast('⚠️ Kapanış fiyatı girin!', 'err');
    return;
  }

  // Use auto-calculated values from recalcClose, or fallback if no entry
  const finalOutcome = cfOutcome || 'be';
  const finalPnl = cfPnl !== null ? cfPnl : 0;

  Object.assign(t, {
    isOpen: false,
    outcome: finalOutcome,
    pnl: parseFloat(finalPnl.toFixed(2)),
    exitPrice,
    exitDate: document.getElementById('cf-date').value,
    closeNote: document.getElementById('cf-note').value.trim(),
    mistakes: [...selectedMistakes],
    closeScreenshot: closeScreenshotData,
    review: { ...cfReview }
  });

  saveData();
  document.getElementById('modal-overlay').classList.remove('open');
  setActiveCloseId(null);
  cfOutcome = null;
  cfPnl = null;
  renderTradeList();
  updateStats();
  showToast('✓ Pozisyon kapatıldı!');
}
