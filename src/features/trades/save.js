// TradeLog — İşlem kaydetme, düzenleme kaydı ve form sıfırlama; checklist onayı.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.
// Kart 11 (A2-30): düzenlemede giriş fiyatı değişince kısmi çıkış P&L'i yeniden hesaplanır (doSaveTrade).

import {
  trades, selectedDir, selectedTradeStatus, entryOutcome, entryPnl, selectedPlan,
  selectedSetupQuality, screenshotData, editingTradeId, inlineReview, inlineMistakes,
  inlineCloseScreenshotData, setSelectedTradeStatus, setEntryOutcome, setEntryPnl,
  setSelectedPlan, setSelectedSetupQuality, setSelectedMistakes,
  setEditingTradeId,
} from '../../state/store.js';
import { DRAFT_KEY } from '../../storage/keys.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { updateDisciplineWarnings } from '../discipline/warnings.js';
import { showChecklist } from '../discipline/checklist.js';
import { renderTradeList } from './list.js';
import { removeScreenshot } from '../images/screenshots.js';
import { onMarketChange } from './symbols.js';
import { getSelectedStrategies } from './strategy.js';
import { setTradeStatus, setDir, recalc } from './entry-form.js';
import { resetInlineReview } from './inline-review.js';
import { computeClosePnl, recalcPartialExits, roundPnl } from '../../lib/pnl.js';

// ── SAVE ──
export function saveTrade() {
  // Pre-flight: minimum check before showing checklist
  const symbol = document.getElementById('f-symbol').value.trim().toUpperCase();
  if (!symbol) { showToast('⚠️ Sembol girin!', 'err'); return; }

  // Show pre-trade checklist (only for open trades or when status=open)
  const isOpen = selectedTradeStatus === 'open';
  if (isOpen) {
    showChecklist();
    return;
  }
  doSaveTrade();
}

function doSaveTrade() {
  const symbol = document.getElementById('f-symbol').value.trim().toUpperCase();
  if (!symbol) { showToast('⚠️ Sembol girin!', 'err'); return; }

  const entry = parseFloat(document.getElementById('f-entry').value) || null;
  const sl = parseFloat(document.getElementById('f-sl').value) || null;
  const tp = parseFloat(document.getElementById('f-tp').value) || null;
  const pos = parseFloat(document.getElementById('f-possize').value) || null;

  let rr = null;
  if (entry && sl && tp) {
    const risk = Math.abs((sl-entry)/entry);
    const reward = Math.abs((tp-entry)/entry);
    if (risk > 0) rr = (reward/risk).toFixed(2);
  }

  const isOpen = selectedTradeStatus === 'open';
  let exitPrice = null;
  let exitDate = null;
  let outcome = 'open';
  let pnl = null;

  if (!isOpen) {
    exitPrice = parseFloat(document.getElementById('f-exit').value) || null;
    exitDate = document.getElementById('f-exit-date').value;
    if (!exitPrice) {
      showToast('⚠️ Çıkış fiyatı girin!', 'err');
      return;
    }
    // Use auto-calculated values from recalcEntry
    outcome = entryOutcome || 'be';
    pnl = entryPnl !== null ? parseFloat(entryPnl.toFixed(2)) : 0;
  }

  const strategies = getSelectedStrategies();
  const tradeNumber = parseInt(document.getElementById('f-trade-number').value) || null;
  const emotionVal = document.getElementById('f-emotion').value || null;

  // When editing, preserve all fields that aren't in this form (partials, review, close data, screenshots, mistakes)
  const existing = editingTradeId ? trades.find(t => t.id === editingTradeId) : null;

  // Only save fields the user controls from the add/edit form
  const formFields = {
    symbol,
    date: document.getElementById('f-date').value,
    time: '',
    tradeNumber,
    direction: selectedDir,
    timeframe: document.getElementById('f-tf').value,
    market: document.getElementById('f-market').value,
    entry, sl, tp, posSize: pos, rr,
    strategies,
    emotion: emotionVal,
    setupQuality: selectedSetupQuality,
    planFollowed: selectedPlan,
    note: document.getElementById('f-note').value.trim(),
    screenshot: screenshotData || (existing ? existing.screenshot : null),
  };

  // Status + outcome handling: form controls these
  const statusFields = {
    isOpen,
    outcome,
    pnl,
    exitPrice,
    exitDate,
  };

  // Collect inline close review data if trade is being saved as closed
  const inlineReviewHasData = !isOpen && (
    inlineReview.again || inlineReview.exit || inlineReview.plan ||
    inlineMistakes.length > 0 ||
    (document.getElementById('icf-note')?.value || '').trim() ||
    inlineCloseScreenshotData
  );
  const inlineCloseNote = (document.getElementById('icf-note')?.value || '').trim();

  let trade;
  let partialsRecalculated = false;
  if (existing) {
    // Edit mode: merge over existing, preserving fields that aren't in the form
    trade = { ...existing, ...formFields, ...statusFields };
    // Only touch close data if the trade is being closed via this form
    // (i.e. it was open and now being closed, or already closed and user edits exit price)
    if (!isOpen && (existing.isOpen || exitPrice)) {
      // If inline review has new data, use it; otherwise preserve existing
      if (inlineReviewHasData) {
        trade.review = { ...inlineReview };
        trade.closeNote = inlineCloseNote || null;
        trade.mistakes = [...inlineMistakes];
        trade.closeScreenshot = inlineCloseScreenshotData || existing.closeScreenshot || null;
      } else {
        trade.review = existing.review || null;
        trade.closeNote = existing.closeNote || null;
        trade.mistakes = existing.mistakes || [];
        trade.closeScreenshot = existing.closeScreenshot || null;
      }
    }
    // Preserve partials/entries if any
    if (existing.partialExits) trade.partialExits = existing.partialExits;
    if (existing.entries) trade.entries = existing.entries;
    // Kart 11 — A2-30: giriş fiyatı değiştiyse kısmi çıkışların pnl'i yeni girişle yeniden hesaplanır; kapalı
    // işlemde toplam pnl/outcome da yeni kısmi değerlerle (computeClosePnl, recalcEntry ile aynı girdiler).
    // Giriş aynıysa ya da kısmi çıkış yoksa hiçbir şey yeniden hesaplanmaz (davranış eskisi gibi).
    const partials = Array.isArray(existing.partialExits) ? existing.partialExits : [];
    if (partials.length && entry && entry !== existing.entry) {
      trade.partialExits = recalcPartialExits(partials, { direction: selectedDir, entry });
      partialsRecalculated = true;
      if (!isOpen) {
        const c = computeClosePnl({ direction: selectedDir, entry, exitPrice, posSize: pos, partialExits: trade.partialExits });
        trade.pnl = roundPnl(c.usd);
        trade.outcome = c.outcome;
      }
    }
  } else {
    // New trade - include inline review data when saved as closed
    trade = {
      id: Date.now(),
      ...formFields,
      ...statusFields,
      mistakes: !isOpen ? [...inlineMistakes] : [],
      closeNote: !isOpen ? (inlineCloseNote || null) : null,
      review: !isOpen && inlineReviewHasData ? { ...inlineReview } : null,
      closeScreenshot: !isOpen ? inlineCloseScreenshotData : null,
      createdAt: new Date().toISOString(),
    };
  }

  if (editingTradeId) {
    const idx = trades.findIndex(t => t.id === editingTradeId);
    if (idx !== -1) trades[idx] = trade;
  } else {
    trades.unshift(trade);
  }

  saveData(); // async IndexedDB write (fire-and-forget, errors shown via toast)
  localStorage.removeItem(DRAFT_KEY);
  showToast(editingTradeId
    ? (partialsRecalculated ? '✓ Güncellendi! Kısmi çıkışların kâr/zararı yeniden hesaplandı' : '✓ Güncellendi!')
    : isOpen ? '⏳ Açık pozisyon kaydedildi!' : '✓ Kaydedildi!');
  resetForm();
  renderTradeList();
  updateStats();
  updateDisciplineWarnings();
}

function resetForm() {
  localStorage.removeItem(DRAFT_KEY);
  ['f-symbol','f-entry','f-sl','f-tp','f-possize','f-exit','f-note','f-trade-number','strategy-other-text','fib-level-custom'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('f-emotion').value = '';
  document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]').forEach(cb => cb.checked = false);
  document.getElementById('f-exit-date').value = '';
  document.getElementById('strategy-other-field').style.display = 'none';
  const fibFieldReset = document.getElementById('strategy-fib-field'); if(fibFieldReset) fibFieldReset.style.display = 'none';
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.mistake-item').forEach(m => m.classList.remove('selected'));
  document.querySelectorAll('.quality-btn').forEach(b => b.className = 'quality-btn');
  setSelectedMistakes([]);
  setSelectedSetupQuality(null);
  removeScreenshot();
  setSelectedPlan(null);
  setSelectedTradeStatus('open');
  setEditingTradeId(null);
  setEntryOutcome(null);
  setEntryPnl(null);
  
  document.getElementById('plan-yes').classList.remove('active');
  document.getElementById('plan-no').classList.remove('active');
  document.getElementById('exit-fields').style.display = 'none';
  document.getElementById('entry-calc-box').className = 'calc-box';
  document.getElementById('entry-calc-box').innerHTML = '<div class="calc-empty">Çıkış fiyatı gir → Sonuç ve P&L otomatik hesaplanır</div>';
  
  setDir('long');
  setTradeStatus('open');
  // Reset inline close review state
  resetInlineReview();
  // Reset market/symbol/quality selects
  const marketSel = document.getElementById('f-market');
  if (marketSel) marketSel.value = 'Kripto';
  const qualitySel = document.getElementById('f-quality');
  if (qualitySel) qualitySel.value = '';
  onMarketChange();
  recalc();
}

export function confirmChecklist() {
  const all = document.querySelectorAll('#checklist-items .mistake-item');
  const allChecked = Array.from(all).every(x => x.classList.contains('selected'));
  if (!allChecked) {
    if (!confirm('⚠️ Tüm kontroller işaretlenmedi. Yine de kaydetmek istiyor musun?')) return;
  }
  document.getElementById('checklist-modal').classList.remove('open');
  doSaveTrade();
}
