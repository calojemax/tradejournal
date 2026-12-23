// TradeLog — Form taslağının otomatik kaydı (tradelog_draft).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  selectedDir, selectedTradeStatus, selectedPlan, selectedSetupQuality, editingTradeId,
} from '../../state/store.js';
import { DRAFT_KEY } from '../../storage/keys.js';
import { showToast } from '../../ui/toast.js';
import { SYMBOL_PRESETS, onMarketChange } from './symbols.js';
import { getSelectedStrategies, setSelectedStrategies } from './strategy.js';
import { setTradeStatus, recalcEntry, setDir, setSetupQuality, setPlan, recalc } from './entry-form.js';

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

export function loadDraft() {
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

export function applyDraft() {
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

export function discardDraft() {
  localStorage.removeItem(DRAFT_KEY);
  const banner = document.getElementById('draft-banner');
  if (banner) banner.remove();
}

export function attachDraftListeners() {
  const ids = ['f-symbol','f-entry','f-sl','f-tp','f-possize','f-note','f-trade-number','f-exit','f-exit-date','f-emotion','strategy-other-text','fib-level-custom'];
  ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', saveDraft);
  });
  document.getElementById('f-tf').addEventListener('change', saveDraft);
  document.getElementById('f-market').addEventListener('change', saveDraft);
  document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]').forEach(cb => cb.addEventListener('change', saveDraft));
}
