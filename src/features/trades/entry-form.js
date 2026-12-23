// TradeLog — + Ekle formu: yön, durum, kalite, hata seçimleri ve hesaplar.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  trades, selectedDir, selectedMistakes, editingTradeId, setSelectedDir, setSelectedTradeStatus,
  setEntryOutcome, setEntryPnl, setSelectedPlan, setSelectedSetupQuality, setSelectedMistakes,
} from '../../state/store.js';
import { checkLiveRiskWarnings } from '../discipline/warnings.js';

let selectedEmotion = '';

export function setTradeStatus(status) {
  setSelectedTradeStatus(status);
  document.getElementById('status-open').classList.toggle('active', status === 'open');
  document.getElementById('status-closed').classList.toggle('active', status === 'closed');
  document.getElementById('exit-fields').style.display = status === 'closed' ? 'block' : 'none';
  // Inline close review section visibility (shows close questions in form when KAPALI)
  const reviewSection = document.getElementById('close-review-inline');
  if (reviewSection) reviewSection.style.display = status === 'closed' ? 'block' : 'none';
  if (status === 'closed') {
    const now = new Date();
    document.getElementById('f-exit-date').value = now.toISOString().slice(0,10);
  }
}

export function recalcEntry() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const exit = parseFloat(document.getElementById('f-exit').value);
  const pos = parseFloat(document.getElementById('f-possize').value);
  const box = document.getElementById('entry-calc-box');
  // Düzenlenen işlemde kısmi çıkış varsa realize P&L toplama eklenir (kalan poz 0 olabilir)
  const editing = editingTradeId ? trades.find(t => t.id === editingTradeId) : null;
  const partials = (editing && editing.partialExits) || [];
  const realized = partials.reduce((s, p) => s + (p.pnl || 0), 0);

  if (!exit || !entry || (!pos && !partials.length)) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Çıkış fiyatı gir → Sonuç ve P&L otomatik hesaplanır</div>';
    setEntryOutcome(null);
    setEntryPnl(null);
    return;
  }

  const priceDiff = selectedDir === 'long' ? exit - entry : entry - exit;
  const usd = (pos ? pos * Math.abs(exit - entry) / entry * (priceDiff >= 0 ? 1 : -1) : 0) + realized;
  const isProfit = partials.length ? usd >= 0 : priceDiff >= 0;

  let outcome = 'be';
  if (Math.abs(usd) > 0.01) outcome = usd > 0 ? 'win' : 'loss';

  // Direction-aware move: positive = profit direction
  const dirMovePct = priceDiff / entry * 100;
  const rawMovePct = (exit - entry) / entry * 100;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row">
      <span class="calc-key">Fiyat Hareketi</span>
      <span class="calc-val ${rawMovePct>=0?'pos':'neg'}">${rawMovePct>=0?'+':''}${rawMovePct.toFixed(2)}%</span>
    </div>
    <div class="calc-row">
      <span class="calc-key">Sonuç</span>
      <span class="calc-val" style="font-weight:800;font-size:15px;color:${outcome==='win'?'var(--green)':outcome==='loss'?'var(--red)':'var(--muted)'}">
        ${outcome==='win'?'✓ WIN':outcome==='loss'?'✗ LOSS':'= BE'}
      </span>
    </div>
    ${partials.length ? `<div class="calc-row"><span class="calc-key">Kısmi Realize (${partials.length}×)</span><span class="calc-val">${realized>=0?'+':''}$${realized.toFixed(2)}</span></div>` : ''}
    <div class="calc-row">
      <span class="calc-key">P&L (${selectedDir==='long'?'Long':'Short'} · spot)</span>
      <span class="calc-val ${isProfit?'pos':'neg'}">${isProfit?'+':''}$${usd.toFixed(2)}</span>
    </div>
  `;

  setEntryOutcome(outcome);
  setEntryPnl(usd);
}

export function setDir(dir) {
  setSelectedDir(dir);
  document.getElementById('dir-long').classList.toggle('active', dir === 'long');
  document.getElementById('dir-short').classList.toggle('active', dir === 'short');
  recalc();
  recalcEntry(); // çıkış girilmişse sonuç/P&L yeni yöne göre yeniden hesaplanır
}

export function setSetupQuality(q) {
  setSelectedSetupQuality(q || null);
  const sel = document.getElementById('f-quality');
  if (sel && sel.value !== (q || '')) sel.value = q || '';
}

export function toggleMistake(el) {
  const val = el.dataset.val;
  if (val === 'Hatasız') {
    // Clear all others, toggle only Hatasız
    document.querySelectorAll('.mistake-item').forEach(m => m.classList.remove('selected'));
    setSelectedMistakes(el.classList.toggle('selected') ? ['Hatasız'] : []);
    if (!el.classList.contains('selected')) setSelectedMistakes([]);
    return;
  }
  // Remove Hatasız if selecting an error
  const hatasizEl = document.querySelector('.mistake-item[data-val="Hatasız"]');
  if (hatasizEl) hatasizEl.classList.remove('selected');
  setSelectedMistakes(selectedMistakes.filter(m => m !== 'Hatasız'));

  el.classList.toggle('selected');
  if (el.classList.contains('selected')) {
    if (!selectedMistakes.includes(val)) selectedMistakes.push(val);
  } else {
    setSelectedMistakes(selectedMistakes.filter(m => m !== val));
  }
}

export function setPlan(p) {
  setSelectedPlan(p);
  document.getElementById('plan-yes').classList.toggle('active', p === 'yes');
  document.getElementById('plan-no').classList.toggle('active', p === 'no');
}

// ── AUTO CALC (ENTRY FORM) ──
// Kart 6 (G-05 benzeri): f-entry, f-sl, f-tp ve f-possize oninput="recalc()" çağırıyor. Çıkış fiyatı
// girildikten sonra giriş ya da pozisyon değişince sonuç/P&L (recalcEntry) da yenilenmeli; eskiden
// yalnızca risk kutusu yenileniyor, kayıtta eski WIN/LOSS ve P&L kalıyordu. Çıkış boşsa recalcEntry
// kutuyu ve entryOutcome/entryPnl'i zaten temizler (bugünkü davranış).
export function recalc() {
  recalcRiskBox();
  recalcEntry();
}

function recalcRiskBox() {
  const entry = parseFloat(document.getElementById('f-entry').value);
  const sl = parseFloat(document.getElementById('f-sl').value);
  const tp = parseFloat(document.getElementById('f-tp').value);
  const pos = parseFloat(document.getElementById('f-possize').value);
  const box = document.getElementById('calc-box');
  const rows = [];

  if (!entry || isNaN(entry)) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Giriş · SL · Pozisyon gir → otomatik hesap</div>';
    return;
  }

  if (sl && !isNaN(sl)) {
    const riskPct = Math.abs((sl - entry) / entry * 100);
    rows.push({ k:'SL Uzaklığı', v:`%${riskPct.toFixed(2)}`, c:'neg' });
    if (pos && !isNaN(pos)) {
      const riskUsd = pos * riskPct / 100;
      rows.push({ k:'Risk ($)', v:`-$${riskUsd.toFixed(2)}`, c:'neg' });
    }
  }

  if (tp && !isNaN(tp)) {
    const tpPct = Math.abs((tp - entry) / entry * 100);
    rows.push({ k:'TP Uzaklığı', v:`%${tpPct.toFixed(2)}`, c:'pos' });
    if (pos && !isNaN(pos)) {
      const tpUsd = pos * tpPct / 100;
      rows.push({ k:'Hedef Kâr ($)', v:`+$${tpUsd.toFixed(2)}`, c:'pos' });
    }
  }

  if (sl && tp && !isNaN(sl) && !isNaN(tp)) {
    const riskPct = Math.abs((sl - entry) / entry);
    const rewardPct = Math.abs((tp - entry) / entry);
    if (riskPct > 0) {
      const rr = (rewardPct / riskPct).toFixed(2);
      rows.push({ k:'R:R Oranı', v:`1 : ${rr}`, c: parseFloat(rr)>=1?'pos':'neg' });
    }
  }

  if (rows.length === 0) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Giriş · SL · Pozisyon gir → otomatik hesap</div>';
    return;
  }

  box.className = 'calc-box has-data';
  box.innerHTML = rows.map(r => `<div class="calc-row"><span class="calc-key">${r.k}</span><span class="calc-val ${r.c||''}">${r.v}</span></div>`).join('');
  checkLiveRiskWarnings();
}
