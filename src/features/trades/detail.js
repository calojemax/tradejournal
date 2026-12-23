// TradeLog — Detay modalı ve düzenlemeye geçiş.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  trades, selectedMistakes, inlineMistakes, setSelectedMistakes, setScreenshotData,
  setEditingTradeId, setActiveCloseId, setInlineReviewState, setInlineMistakes,
  setInlineCloseScreenshotData,
} from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { switchPage } from '../../ui/pages.js';
import { SYMBOL_PRESETS, onMarketChange } from './symbols.js';
import { setSelectedStrategies } from './strategy.js';
import { setTradeStatus, recalcEntry, setDir, setSetupQuality, setPlan, recalc } from './entry-form.js';
import { setInlineReview } from './inline-review.js';

export function showDetail(id, openClose = false) {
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

export function editTrade(e, id) {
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
