// TradeLog — legacy geçiş modülü (Aşama 2, Kart 4).
//
// Kart 3'te index.html'deki iki satır içi <script> bloğu burada birleşmişti. Kart 4'te kod
// src/ altındaki modüllere taşınıyor (harita: docs/raporlar/asama2-kart4-moduller.md);
// fonksiyon gövdelerinin mantığı değişmedi. Paylaşılan durum src/state/store.js'te.
// Bu dosya, henüz taşınmamış kodu ve satır içi işleyicilerin çağırdığı fonksiyonların
// dışa aktarımlarını (src/legacy/expose-globals.js bunları window'a açar) tutar.

import {
  trades, selectedDir, selectedTradeStatus, entryOutcome, entryPnl, selectedPlan,
  selectedSetupQuality, selectedMistakes, screenshotData, editingTradeId, inlineReview,
  inlineMistakes, inlineCloseScreenshotData, cropperInstance, closeScreenshotData,
  setSelectedTradeStatus, setEntryOutcome, setEntryPnl, setSelectedOutcome, setSelectedPlan,
  setSelectedSetupQuality, setSelectedMistakes, setScreenshotData, setEditingTradeId,
  setActiveCloseId, setInlineReviewState, setInlineMistakes, setInlineCloseScreenshotData,
  setCropperInstance, setActiveAddPositionId, setActivePartialCloseId,
} from '../state/store.js';
import { DRAFT_KEY } from '../storage/keys.js';
import { showToast } from '../ui/toast.js';
import { initStorage } from '../storage/idb.js';
import { saveData } from '../storage/persist.js';
import { checkStorageHealth } from '../storage/health.js';
import { updateStats } from '../features/analytics/stats.js';
import { updateDisciplineWarnings } from '../features/discipline/warnings.js';
import { showChecklist } from '../features/discipline/checklist.js';
import { renderTradeList } from '../features/trades/list.js';
import { cloudInit } from '../sync/firebase.js';
import { removeCloseScreenshot, removeScreenshot } from '../features/images/screenshots.js';
import { enhanceImageDrops } from '../features/images/capture.js';
import { switchPage } from '../ui/pages.js';
import { SYMBOL_PRESETS, onMarketChange } from '../features/trades/symbols.js';
import { getSelectedStrategies, setSelectedStrategies } from '../features/trades/strategy.js';
import {
  setTradeStatus, recalcEntry, setDir, setSetupQuality, setPlan, recalc,
} from '../features/trades/entry-form.js';
import { setInlineReview, resetInlineReview } from '../features/trades/inline-review.js';

let cfOutcome = null;
let cfPnl = null;
let cfReview = { again: null, exit: null, plan: null };

function saveDraft() {
  if (editingTradeId) return; // Düzenleme modunda taslak kaydetme
  const draft = {
    symbol: document.getElementById('f-symbol').value,
    date: document.getElementById('f-date').value,
    time: '',
    tradeNumber: document.getElementById('f-trade-number').value,
    entry: document.getElementById('f-entry').value,
    sl: document.getElementById('f-sl').value,
    tp: document.getElementById('f-tp').value,
    posSize: document.getElementById('f-possize').value,
    note: document.getElementById('f-note').value,
    exit: document.getElementById('f-exit').value,
    exitDate: document.getElementById('f-exit-date').value,
    tf: document.getElementById('f-tf').value,
    market: document.getElementById('f-market').value,
    emotion: document.getElementById('f-emotion').value,
    otherText: document.getElementById('strategy-other-text').value,
    fibLevel: document.getElementById('fib-level-custom').value,
    dir: selectedDir,
    tradeStatus: selectedTradeStatus,
    plan: selectedPlan,
    setupQuality: selectedSetupQuality,
    strategies: getSelectedStrategies(),
    emotion_val: document.getElementById('f-emotion').value,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
}

function loadDraft() {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    if (!d.symbol && !d.entry && !d.note) return; // Boş taslak, yükleme
    
    // Taslak bildir
    const banner = document.createElement('div');
    banner.id = 'draft-banner';
    banner.style.cssText = 'background:rgba(255,149,0,0.15);border:1px solid var(--orange);border-radius:10px;padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--orange)';
    banner.innerHTML = `<span>📝 Kaydedilmemiş taslak var</span><div style="display:flex;gap:8px"><button onclick="applyDraft()" style="background:var(--orange);color:var(--bg);border:none;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;font-family:'Space Mono',monospace;cursor:pointer">DEVAM ET</button><button onclick="discardDraft()" style="background:transparent;color:var(--muted);border:1px solid var(--border);border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;font-family:'Space Mono',monospace;cursor:pointer">SİL</button></div>`;
    const content = document.getElementById('page-add');
    content.insertBefore(banner, content.firstChild);
  } catch(e) {}
}

function applyDraft() {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return;
  try {
    const d = JSON.parse(raw);
    if (d.market) { document.getElementById('f-market').value = d.market; onMarketChange(); }
    if (d.symbol) {
      const sel = document.getElementById('f-symbol-select');
      const preset = SYMBOL_PRESETS[d.market];
      if (preset && preset.includes(d.symbol)) {
        sel.value = d.symbol;
        document.getElementById('f-symbol').value = d.symbol;
      } else {
        if (preset) sel.value = '__other__';
        document.getElementById('symbol-custom-wrap').style.display = '';
        document.getElementById('f-symbol').value = d.symbol;
      }
    }
    if (d.date) document.getElementById('f-date').value = d.date;
    if (d.tradeNumber) document.getElementById('f-trade-number').value = d.tradeNumber;
    if (d.entry) document.getElementById('f-entry').value = d.entry;
    if (d.sl) document.getElementById('f-sl').value = d.sl;
    if (d.tp) document.getElementById('f-tp').value = d.tp;
    if (d.posSize) document.getElementById('f-possize').value = d.posSize;
    if (d.note) document.getElementById('f-note').value = d.note;
    if (d.tf) document.getElementById('f-tf').value = d.tf;
    if (d.emotion_val) document.getElementById('f-emotion').value = d.emotion_val;
    if (d.otherText) document.getElementById('strategy-other-text').value = d.otherText;
    if (d.fibLevel) document.getElementById('fib-level-custom').value = d.fibLevel;
    if (d.dir) setDir(d.dir);
    if (d.plan) setPlan(d.plan);
    if (d.setupQuality) setSetupQuality(d.setupQuality);
    if (d.tradeStatus) setTradeStatus(d.tradeStatus);
    if (d.exit) document.getElementById('f-exit').value = d.exit;
    if (d.exitDate) document.getElementById('f-exit-date').value = d.exitDate;
    if (d.strategies) setSelectedStrategies(d.strategies);
    recalc();
    recalcEntry();
  } catch(e) {}
  const banner = document.getElementById('draft-banner');
  if (banner) banner.remove();
  showToast('✓ Taslak yüklendi');
}

function discardDraft() {
  localStorage.removeItem(DRAFT_KEY);
  const banner = document.getElementById('draft-banner');
  if (banner) banner.remove();
}

function attachDraftListeners() {
  const ids = ['f-symbol','f-entry','f-sl','f-tp','f-possize','f-note','f-trade-number','f-exit','f-exit-date','f-emotion','strategy-other-text','fib-level-custom'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', saveDraft);
  });
  document.getElementById('f-tf').addEventListener('change', saveDraft);
  document.getElementById('f-market').addEventListener('change', saveDraft);
  document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]').forEach(cb => cb.addEventListener('change', saveDraft));
}

async function init() {
  const now = new Date();
  document.getElementById('f-date').value = now.toISOString().slice(0,10);
  // Load trades from IndexedDB (async). Falls back to localStorage if IndexedDB unavailable.
  await initStorage();
  renderTradeList();
  updateStats();
  attachDraftListeners();
  loadDraft();
  updateDisciplineWarnings();
  attachHandleListeners();
  loadCompactPref();
  onMarketChange();
  checkStorageHealth();
  enhanceImageDrops();
  cloudInit();
}

// ── SAVE ──
function saveTrade() {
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
  showToast(editingTradeId ? '✓ Güncellendi!' : isOpen ? '⏳ Açık pozisyon kaydedildi!' : '✓ Kaydedildi!');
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
  setSelectedOutcome(null);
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

function openCloseModal(id) {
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

function setReview(key, val) {
  cfReview[key] = val;
  const cls = { yes:'active-yes', no:'active-no', partial:'active-partial', early:'active-no', right:'active-yes', late:'active-partial' };
  const groups = { again:['yes','partial','no'], exit:['early','right','late'], plan:['yes','partial','no'] };
  groups[key].forEach(v => {
    const el = document.getElementById(`rq-${key}-${v}`);
    if (el) el.className = 't3-btn' + (v === val ? ' ' + cls[v] : '');
  });
}

function recalcClose() {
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

function closeTrade() {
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

function showDetail(id, openClose = false) {
  if (openClose) window.CLOSE_ID = id;
  const t = trades.find(x => x.id === id);
  if (!t) return;
  const eMap = ['','😰 Çok Kötü','😕 Kötü','😐 Normal','🙂 İyi','😎 Çok İyi'];
  const rAgain = {yes:'Kesinlikle alırdım', partial:'Belki alırdım', no:'Almazdım'};
  const rExit = {early:'Erken çıktım', right:'Doğru zamanlama', late:'Geç kaldım'};
  const rPlan = {yes:'Tam uydum', partial:'Kısmen uydum', no:'Plansız girişti'};

  const hasPnl = t.pnl !== null && t.pnl !== undefined;
  const pnlStr = t.isOpen ? '—' : !hasPnl ? '—' : t.pnl >= 0 ? `+$${t.pnl.toFixed(2)}` : `-$${Math.abs(t.pnl).toFixed(2)}`;

  // Calculated derived values
  const dirCls = t.direction === 'long' ? 'pos' : 'neg';
  const outcomeCls = t.isOpen ? 'open-col' : t.outcome === 'win' ? 'pos' : t.outcome === 'loss' ? 'neg' : '';
  const outcomeLbl = t.isOpen ? '⏳ AÇIK' : t.outcome.toUpperCase();
  const riskVal = (t.entry && t.sl && t.posSize) ? `-$${(t.posSize*Math.abs((t.sl-t.entry)/t.entry)).toFixed(2)}` : null;
  const targetVal = (t.entry && t.tp && t.posSize) ? `+$${(t.posSize*Math.abs((t.tp-t.entry)/t.entry)).toFixed(2)}` : null;
  const stratsArr = Array.isArray(t.strategies) ? t.strategies : t.strategy ? [t.strategy] : [];

  // ROW GROUPS — each is a compact inline row
  const groups = [];

  // Status chips row: LONG · AÇIK · #1 · H4
  const chips = [
    `<span class="${dirCls}" style="font-weight:800">${t.direction.toUpperCase()}</span>`,
    `<span class="${outcomeCls}" style="font-weight:800">${outcomeLbl}</span>`,
    t.tradeNumber ? `<span style="color:var(--muted)">#${t.tradeNumber}</span>` : null,
    t.timeframe ? `<span style="color:var(--muted)">${t.timeframe}</span>` : null,
  ].filter(Boolean);
  groups.push({ type: 'chips', content: chips.join(' <span style="color:var(--border)">·</span> ') });

  // Poz + R:R pair
  const pair1 = [];
  if (t.posSize) pair1.push({ k: 'Poz', v: `$${t.posSize.toLocaleString()}` });
  if (t.rr) pair1.push({ k: 'R:R', v: `1 : ${t.rr}` });
  if (pair1.length) groups.push({ type: 'row', fields: pair1 });

  // Risk + Hedef pair
  const pair2 = [];
  if (riskVal) pair2.push({ k: 'Risk', v: riskVal, cls: 'neg' });
  if (targetVal) pair2.push({ k: 'Hedef', v: targetVal, cls: 'pos' });
  if (pair2.length) groups.push({ type: 'row', fields: pair2 });

  // P&L standalone (closed)
  if (!t.isOpen && hasPnl) {
    groups.push({ type: 'row', fields: [{ k: 'P&L', v: pnlStr, cls: t.pnl >= 0 ? 'pos' : 'neg', big: true }] });
  }

  // Giriş + SL + TP triple
  const priceFields = [];
  if (t.entry) {
    const entryDisp = t.entries && t.entries.length > 1
      ? `${t.entry} <span style="color:var(--muted);font-size:10px">(${t.entries.length}×)</span>`
      : String(t.entry);
    priceFields.push({ k: 'Giriş', v: entryDisp });
  }
  if (t.sl) priceFields.push({ k: 'SL', v: String(t.sl) });
  if (t.tp) priceFields.push({ k: 'TP', v: String(t.tp) });
  if (priceFields.length) groups.push({ type: 'row', fields: priceFields });

  // Exit info (closed)
  const exitFields = [];
  if (t.exitPrice) exitFields.push({ k: 'Çıkış', v: String(t.exitPrice) });
  if (t.exitDate || t.exitTime) exitFields.push({ k: 'Çıkış T.', v: t.exitDate || t.exitTime });
  if (exitFields.length) groups.push({ type: 'row', fields: exitFields });

  // Setup + Plan + Duygu
  const meta = [];
  if (t.setupQuality) meta.push({ k: 'Setup', v: t.setupQuality });
  if (t.planFollowed) meta.push({ k: 'Plan', v: t.planFollowed === 'yes' ? '✓ Dahili' : '✗ Plansız' });
  if (t.emotion) meta.push({ k: 'Duygu', v: t.emotion });
  if (meta.length) groups.push({ type: 'row', fields: meta });

  // Strateji (full)
  if (stratsArr.length) groups.push({ type: 'full', k: 'Strateji', v: stratsArr.join(' + ') });

  // Not (full)
  if (t.note) groups.push({ type: 'full', k: 'Giriş Notu', v: t.note });

  // Kademe / Kısmi çıkış detayları
  if (t.entries && t.entries.length > 1) {
    groups.push({ type: 'sep', label: '── Kademeler', color: 'var(--accent)' });
    t.entries.forEach((e, i) => groups.push({ type: 'full', k: `Kademe ${i+1}`, v: `${e.price}  ·  $${e.size?.toLocaleString()}  ·  ${e.date}` }));
  }
  if (t.partialExits && t.partialExits.length > 0) {
    groups.push({ type: 'sep', label: '── Kısmi Çıkışlar', color: 'var(--accent)' });
    t.partialExits.forEach((p, i) => {
      groups.push({ type: 'full', k: `Kısmi ${i+1}`, v: `${p.price}  ·  $${p.size?.toLocaleString()}  ·  <span class="${p.pnl>=0?'pos':'neg'}">${p.pnl>=0?'+':''}$${p.pnl.toFixed(2)}</span>${p.note?' · '+p.note:''}` });
    });
    const totalRealized = t.partialExits.reduce((s,p)=>s+p.pnl, 0);
    groups.push({ type: 'row', fields: [{ k: 'Toplam Realize', v: `${totalRealized>=0?'+':''}$${totalRealized.toFixed(2)}`, cls: totalRealized >= 0 ? 'pos' : 'neg' }] });
  }
  // Review + mistakes
  if (!t.isOpen && t.review && (t.review.again || t.review.exit || t.review.plan || t.closeNote)) {
    groups.push({ type: 'sep', label: '── Kapanış Değerlendirmesi', color: 'var(--accent)' });
    if (t.review.again) groups.push({ type: 'full', k: 'Tekrar alır mıydın?', v: rAgain[t.review.again]||t.review.again });
    if (t.review.exit) groups.push({ type: 'full', k: 'Çıkış zamanlaması', v: rExit[t.review.exit]||t.review.exit });
    if (t.review.plan) groups.push({ type: 'full', k: 'Plan uyumu (çıkış)', v: rPlan[t.review.plan]||t.review.plan });
    if (t.closeNote) groups.push({ type: 'full', k: 'Kapanış Notu', v: t.closeNote });
  }
  if (!t.isOpen && t.mistakes && t.mistakes.length > 0) {
    groups.push({ type: 'sep', label: '── Hatalar', color: 'var(--red)' });
    groups.push({ type: 'full', k: 'Yapılan Hatalar', v: t.mistakes.join(', ') });
  }

  document.getElementById('modal-title').textContent = `${t.symbol}${t.market ? ' · ' + t.market : ''} — ${t.date}`;

  // Render groups
  let bodyHtml = '';
  groups.forEach(g => {
    if (g.type === 'chips') {
      bodyHtml += `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-family:'Space Mono',monospace;font-size:13px;letter-spacing:0.5px">${g.content}</div>`;
    } else if (g.type === 'sep') {
      bodyHtml += `<div class="section-sep" style="color:${g.color};margin:10px 0 4px">${g.label}</div>`;
    } else if (g.type === 'full') {
      bodyHtml += `<div style="padding:7px 0;border-bottom:1px solid var(--border)"><div style="font-size:10px;color:#b0b0c8;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">${g.k}</div><div style="font-family:'Space Mono',monospace;font-size:13px;font-weight:700;word-break:break-word">${g.v}</div></div>`;
    } else if (g.type === 'row') {
      const n = g.fields.length;
      const gridCols = n === 1 ? '1fr' : n === 2 ? '1fr 1fr' : n === 3 ? '1.2fr 1fr 1fr' : 'repeat(' + n + ', 1fr)';
      bodyHtml += `<div style="display:grid;grid-template-columns:${gridCols};gap:0 12px;padding:7px 0;border-bottom:1px solid var(--border)">`;
      g.fields.forEach(f => {
        const valStyle = `font-family:'Space Mono',monospace;font-size:${f.big?'16px':'13px'};font-weight:700;word-break:break-word`;
        const valClass = f.cls ? ` class="${f.cls}"` : '';
        bodyHtml += `<div style="min-width:0"><div style="font-size:10px;color:#b0b0c8;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:2px">${f.k}</div><div${valClass} style="${valStyle}">${f.v}</div></div>`;
      });
      bodyHtml += '</div>';
    }
  });

  if (t.screenshot || t.closeScreenshot) {
    bodyHtml += `<div style="margin-top:14px"><div class="section-sep" style="color:var(--muted);margin-bottom:8px">── Görseller</div>`;
    if (t.screenshot) bodyHtml += `<div style="margin-bottom:8px"><div style="font-size:10px;color:var(--muted);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.8px">Giriş</div><img src="${t.screenshot}" style="width:100%;border-radius:10px;border:1px solid var(--border)" alt="Giriş Screenshot"></div>`;
    if (t.closeScreenshot) bodyHtml += `<div><div style="font-size:10px;color:var(--muted);margin-bottom:4px;text-transform:uppercase;letter-spacing:0.8px">Kapanış</div><img src="${t.closeScreenshot}" style="width:100%;border-radius:10px;border:1px solid var(--border)" alt="Kapanış Screenshot"></div>`;
    bodyHtml += `</div>`;
  }

  document.getElementById('modal-body').innerHTML = bodyHtml;

  document.getElementById('close-form').style.display = (t.isOpen || openClose) ? 'block' : 'none';
  // Set CLOSE_ID whenever close form is shown (open trade or explicit close)
  if (t.isOpen || openClose) {
    window.CLOSE_ID = id;
    setActiveCloseId(id);
    const idStr = String(id);
    document.getElementById('close-trade-id').value = idStr;
    document.getElementById('btn-confirm-close').dataset.closeId = idStr;
    document.getElementById('cf-exit').dataset.tradeId = idStr;
  }
  document.getElementById('modal-overlay').classList.add('open');
}

function closeModal(e) {
  if (e.target === document.getElementById('modal-overlay') && e.type === 'click') {
    document.getElementById('modal-overlay').classList.remove('open');
    setActiveCloseId(null);
  }
}

// Touch-safe modal close — only close if tap started AND ended on overlay (not scroll)
(function() {
  let touchStartTarget = null;
  const overlay = document.getElementById('modal-overlay');
  overlay.addEventListener('touchstart', e => { touchStartTarget = e.target; }, { passive: true });
  overlay.addEventListener('touchend', e => {
    if (touchStartTarget === overlay && e.target === overlay) {
      overlay.classList.remove('open');
      setActiveCloseId(null);
    }
    touchStartTarget = null;
  });
  // Also handle mouse click for desktop
  overlay.addEventListener('click', e => {
    if (e.target === overlay) {
      overlay.classList.remove('open');
      setActiveCloseId(null);
    }
  });
})();

function editTrade(e, id) {
  e.stopPropagation();
  const t = trades.find(x => x.id === id);
  if (!t) return;

  // Switch to add page
  switchPage('add', document.querySelector('.tab'));
  
  // Fill form
  setEditingTradeId(t.id);
  document.getElementById('f-date').value = t.date || '';
  document.getElementById('f-trade-number').value = t.tradeNumber || '';
  document.getElementById('f-entry').value = t.entry || '';
  document.getElementById('f-sl').value = t.sl || '';
  document.getElementById('f-tp').value = t.tp || '';
  document.getElementById('f-possize').value = t.posSize || '';
  document.getElementById('f-note').value = t.note || '';

  // Market + Symbol restore
  document.getElementById('f-market').value = t.market || 'Kripto';
  onMarketChange();
  const sel = document.getElementById('f-symbol-select');
  const preset = SYMBOL_PRESETS[t.market || 'Kripto'];
  if (preset && preset.includes(t.symbol)) {
    sel.value = t.symbol;
    document.getElementById('f-symbol').value = t.symbol;
    document.getElementById('symbol-custom-wrap').style.display = 'none';
  } else if (t.symbol) {
    if (preset) sel.value = '__other__';
    document.getElementById('symbol-custom-wrap').style.display = '';
    document.getElementById('f-symbol').value = t.symbol;
  }
  if (t.timeframe) document.getElementById('f-tf').value = t.timeframe;
  
  setSelectedStrategies(t.strategies || t.strategy || []);
  setDir(t.direction || 'long');
  if (t.emotion) document.getElementById('f-emotion').value = t.emotion;
  if (t.planFollowed) setPlan(t.planFollowed);
  if (t.setupQuality) setSetupQuality(t.setupQuality);
  // Restore mistakes
  setSelectedMistakes(t.mistakes ? [...t.mistakes] : []);
  document.querySelectorAll('.mistake-item').forEach(m => {
    m.classList.toggle('selected', selectedMistakes.includes(m.dataset.val));
  });
  // Restore screenshot
  if (t.screenshot) {
    setScreenshotData(t.screenshot);
    document.getElementById('screenshot-img').src = t.screenshot;
    document.getElementById('screenshot-preview').style.display = 'block';
    document.getElementById('screenshot-placeholder').style.display = 'none';
    document.getElementById('screenshot-remove-btn').style.display = 'block';
    document.getElementById('screenshot-drop-area').style.borderColor = 'var(--accent)';
  }
  
  if (t.isOpen) {
    setTradeStatus('open');
  } else {
    setTradeStatus('closed');
    document.getElementById('f-exit').value = t.exitPrice || '';
    document.getElementById('f-exit-date').value = t.exitDate || t.exitTime || '';
    recalcEntry();
    // Restore inline close review data for closed trades
    if (t.review) {
      setInlineReviewState({ again: t.review.again || null, exit: t.review.exit || null, plan: t.review.plan || null });
      if (t.review.again) setInlineReview('again', t.review.again);
      if (t.review.exit) setInlineReview('exit', t.review.exit);
      if (t.review.plan) setInlineReview('plan', t.review.plan);
    }
    if (t.mistakes && t.mistakes.length) {
      setInlineMistakes([...t.mistakes]);
      document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => {
        m.classList.toggle('selected', inlineMistakes.includes(m.dataset.val));
      });
    }
    if (t.closeNote) {
      const noteEl = document.getElementById('icf-note');
      if (noteEl) noteEl.value = t.closeNote;
    }
    if (t.closeScreenshot) {
      setInlineCloseScreenshotData(t.closeScreenshot);
      document.getElementById('inline-close-screenshot-img').src = t.closeScreenshot;
      document.getElementById('inline-close-screenshot-preview').style.display = 'block';
      document.getElementById('inline-close-screenshot-placeholder').style.display = 'none';
      document.getElementById('inline-close-screenshot-remove').style.display = 'block';
      document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--accent)';
    }
  }

  recalc();
  window.scrollTo(0, 0);
  showToast('✏️ Düzenleme modunda');
}

// ── MODAL HANDLE & SWIPE TO CLOSE ──
function closeAnyModal() {
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  overlays.forEach(id => {
    const el = document.getElementById(id);
    if (el && el.classList.contains('open')) {
      el.classList.remove('open');
    }
  });
  setActiveCloseId(null);
  setActiveAddPositionId(null);
  setActivePartialCloseId(null);
  window.CLOSE_ID = null;
}

function attachHandleListeners() {
  document.querySelectorAll('.modal-handle').forEach(handle => {
    if (handle.dataset.attached) return;
    handle.dataset.attached = '1';
    // Tap to close
    handle.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAnyModal();
    });
    // Swipe down to close
    let startY = null;
    const modal = handle.closest('.modal');
    handle.addEventListener('touchstart', (e) => {
      startY = e.touches[0].clientY;
    }, { passive: true });
    handle.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 0 && modal) modal.style.transform = `translateY(${Math.min(dy, 200)}px)`;
    }, { passive: true });
    handle.addEventListener('touchend', (e) => {
      if (startY === null) return;
      const dy = (e.changedTouches[0].clientY) - startY;
      if (modal) modal.style.transform = '';
      if (dy > 60) closeAnyModal();
      startY = null;
    });
  });
}

function confirmChecklist() {
  const all = document.querySelectorAll('#checklist-items .mistake-item');
  const allChecked = Array.from(all).every(x => x.classList.contains('selected'));
  if (!allChecked) {
    if (!confirm('⚠️ Tüm kontroller işaretlenmedi. Yine de kaydetmek istiyor musun?')) return;
  }
  document.getElementById('checklist-modal').classList.remove('open');
  doSaveTrade();
}

// ── COMPACT VIEW ──
function toggleCompact(btn) {
  const on = !document.body.classList.contains('compact');
  document.body.classList.toggle('compact', on);
  btn.classList.toggle('active', on);
  localStorage.setItem('tradelog_compact', on ? '1' : '0');
}

function loadCompactPref() {
  if (localStorage.getItem('tradelog_compact') === '1') {
    document.body.classList.add('compact');
    const btn = document.getElementById('compact-toggle');
    if (btn) btn.classList.add('active');
  }
}

// Close any open modal when user presses back instead of leaving the page
(function() {
  let modalOpenInHistory = false;

  // Override modal open functions to push history state
  function pushModalState() {
    if (!modalOpenInHistory) {
      history.pushState({ modal: true }, '');
      modalOpenInHistory = true;
    }
  }

  function popModalState() {
    if (modalOpenInHistory) {
      modalOpenInHistory = false;
      // Don't call history.back() here - already happening
    }
  }

  // Watch for modal class changes
  const overlays = ['modal-overlay', 'add-position-modal', 'partial-close-modal', 'checklist-modal'];
  const observers = overlays.map(id => {
    const el = document.getElementById(id);
    if (!el) return null;
    return new MutationObserver(() => {
      if (el.classList.contains('open')) {
        pushModalState();
      }
    });
  });
  observers.forEach((obs, i) => {
    if (obs) {
      const el = document.getElementById(overlays[i]);
      obs.observe(el, { attributes: true, attributeFilter: ['class'] });
    }
  });

  // Watch crop modal too
  const cropModal = document.getElementById('crop-modal');
  if (cropModal) {
    new MutationObserver(() => {
      if (cropModal.style.display !== 'none' && cropModal.style.display !== '') {
        pushModalState();
      }
    }).observe(cropModal, { attributes: true, attributeFilter: ['style'] });
  }

  window.addEventListener('popstate', () => {
    // Close all open modals
    let closed = false;
    overlays.forEach(id => {
      const el = document.getElementById(id);
      if (el && el.classList.contains('open')) {
        el.classList.remove('open');
        closed = true;
      }
    });
    if (cropModal && cropModal.style.display === 'flex') {
      cropModal.style.display = 'none';
      if (cropperInstance) {
        cropperInstance.destroy();
        setCropperInstance(null);
      }
      closed = true;
    }
    if (closed) {
      setActiveCloseId(null);
      setActiveAddPositionId(null);
      setActivePartialCloseId(null);
      window.CLOSE_ID = null;
    }
    modalOpenInHistory = false;
  });
})();

// ── window köprüsü için dışa aktarımlar (bkz. expose-globals.js): satır içi işleyicilerin çağırdığı 58 fonksiyon ──
export {
  applyDraft, closeTrade, confirmChecklist, discardDraft, editTrade, openCloseModal, recalcClose,
  saveTrade, setReview, showDetail, toggleCompact,
};
export { setReviewPeriod } from '../features/review/review.js';
export { closeChecklist, toggleCheck } from '../features/discipline/checklist.js';
export { deleteTrade, setFilter } from '../features/trades/list.js';
export { downloadJsonBackup, restoreJsonBackup } from '../features/export/json-backup.js';
export { exportToExcel } from '../features/export/excel.js';
export { resetAllData } from '../storage/reset.js';
export { cloudSignOut, cloudSyncNow } from '../sync/firebase.js';
export { syncButtonClick } from '../ui/sync-menu.js';
export { cancelCrop, confirmCrop, openCropModal, openCropModalForClose } from '../features/images/cropper.js';
export {
  handleCloseScreenshot, handleScreenshot, removeCloseScreenshot, removeScreenshot,
} from '../features/images/screenshots.js';
export { captureScreenTo, pasteImageTo } from '../features/images/capture.js';
export { switchPage } from '../ui/pages.js';
export { onMarketChange, onSymbolPresetChange } from '../features/trades/symbols.js';
export { checkOtherStrategy, clearFibButtons, selectFibLevel } from '../features/trades/strategy.js';
export {
  recalc, recalcEntry, setDir, setPlan, setSetupQuality, setTradeStatus, toggleMistake,
} from '../features/trades/entry-form.js';
export {
  handleInlineCloseScreenshot, removeInlineCloseScreenshot, setInlineReview, toggleInlineMistake,
} from '../features/trades/inline-review.js';
export {
  closeAddPositionModal, closePartialCloseModal, confirmAddPosition, confirmPartialClose,
  openAddPositionModal, openPartialCloseModal, recalcAddPosition, recalcPartialClose,
} from '../features/trades/positions.js';
// Başlatma (src/main.js çağırır):
export { init };
