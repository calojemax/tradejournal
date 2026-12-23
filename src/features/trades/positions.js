// TradeLog — Kademe ekleme ve kısmi çıkış modalları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  trades, activeAddPositionId, activePartialCloseId, setActiveAddPositionId,
  setActivePartialCloseId,
} from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { renderTradeList } from './list.js';
import { escapeHtml as esc } from '../../lib/escape.js';
import { partialExitPnl } from '../../lib/pnl.js';
import { todayLocal } from '../../lib/date.js';

// ── CLOSE TRADE ──
// ── ADD POSITION (KADEME) ──

export function openAddPositionModal(id) {
  setActiveAddPositionId(id);
  const t = trades.find(x => x.id === id);
  if (!t) return;

  const entries = t.entries || [{ price: t.entry, size: t.posSize, date: t.date }];
  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  const totalSize = closedSize ? (t.posSize || 0) : entries.reduce((s, e) => s + (e.size || 0), 0); // kısmi çıkış varsa açık poz
  const avgEntry = t.entry; // already computed

  document.getElementById('add-position-summary').innerHTML =
    `Ort. Giriş: <span style="color:var(--accent)">${esc(avgEntry)}</span>  ·  Toplam Poz: <span style="color:var(--accent)">$${esc(totalSize.toLocaleString())}</span>  ·  Kademeler: <span style="color:var(--accent)">${entries.length}×</span>`;

  document.getElementById('ap-price').value = '';
  document.getElementById('ap-size').value = '';
  document.getElementById('ap-date').value = todayLocal();  // G-09
  document.getElementById('ap-calc').className = 'calc-box';
  document.getElementById('ap-calc').innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → yeni ortalama hesaplanır</div>';
  document.getElementById('add-position-modal').classList.add('open');
}

export function recalcAddPosition() {
  const t = trades.find(x => x.id === activeAddPositionId);
  if (!t) return;
  const newPrice = parseFloat(document.getElementById('ap-price').value);
  const newSize = parseFloat(document.getElementById('ap-size').value);
  const box = document.getElementById('ap-calc');

  if (!newPrice || !newSize) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → yeni ortalama hesaplanır</div>';
    return;
  }

  const entries = t.entries || [{ price: t.entry, size: t.posSize, date: t.date }];
  // Kısmi çıkış varsa taban = açık pozisyon (posSize) ve mevcut ort. giriş
  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  const totalSize = closedSize ? (t.posSize || 0) : entries.reduce((s, e) => s + (e.size || 0), 0);
  const weightedSum = closedSize ? totalSize * t.entry : entries.reduce((s, e) => s + (e.price * e.size), 0);
  const newAvg = (weightedSum + newPrice * newSize) / (totalSize + newSize);

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row"><span class="calc-key">Eski Ort. Giriş</span><span class="calc-val">${t.entry}</span></div>
    <div class="calc-row"><span class="calc-key">Yeni Ort. Giriş</span><span class="calc-val" style="color:var(--accent)">${newAvg.toFixed(4)}</span></div>
    <div class="calc-row"><span class="calc-key">Toplam Pozisyon</span><span class="calc-val">$${(totalSize + newSize).toLocaleString()}</span></div>
    <div class="calc-row"><span class="calc-key">Kademe Sayısı</span><span class="calc-val">${entries.length + 1}×</span></div>
  `;
}

export function confirmAddPosition() {
  const t = trades.find(x => x.id === activeAddPositionId);
  if (!t) return;
  const newPrice = parseFloat(document.getElementById('ap-price').value);
  const newSize = parseFloat(document.getElementById('ap-size').value);
  const newDate = document.getElementById('ap-date').value;
  if (!newPrice || !newSize) { showToast('⚠️ Fiyat ve miktar girin!', 'err'); return; }

  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  if (!t.entries) t.entries = [{ price: t.entry, size: t.originalPosSize || t.posSize, date: t.date }];
  t.entries.push({ price: newPrice, size: newSize, date: newDate });

  if (closedSize) {
    // Kısmi çıkış sonrası: açık poz = kalan + yeni; ort. giriş = açık pozun ağırlıklı ortalaması;
    // originalPosSize (toplam açılan) yeni kademe kadar artar → kalan = originalPosSize − kapanan
    const openSize = t.posSize || 0;
    t.entry = parseFloat(((openSize * t.entry + newPrice * newSize) / (openSize + newSize)).toFixed(6));
    t.posSize = openSize + newSize;
    t.originalPosSize = (t.originalPosSize || openSize + closedSize) + newSize;
  } else {
  // Recalc average entry and total size
  const totalSize = t.entries.reduce((s, e) => s + (e.size || 0), 0);
  const newAvg = t.entries.reduce((s, e) => s + e.price * e.size, 0) / totalSize;
  t.entry = parseFloat(newAvg.toFixed(6));
  t.posSize = totalSize;
  }

  saveData();
  document.getElementById('add-position-modal').classList.remove('open');
  setActiveAddPositionId(null);
  renderTradeList();
  updateStats();
  showToast('✓ Kademe eklendi!');
}

export function closeAddPositionModal(e) {
  if (e.target === document.getElementById('add-position-modal')) {
    document.getElementById('add-position-modal').classList.remove('open');
    setActiveAddPositionId(null);
  }
}

// ── PARTIAL CLOSE (KISMİ ÇIKIŞ) ──

// TR-066 (Kart 6, CEO kararı): kalan pozisyondan büyük kısmi çıkış kaydedilmez; miktar alanının hemen altında
// satır içi uyarı gösterilir. Birim uygulamanın gösterimiyle aynı: posSize dolar, biçim özet satırındaki gibi
// "$" + toLocaleString(). Kalana eşit ya da küçük miktar eskisi gibi çalışır.
function partialRemaining(t) {
  const closedSize = (t.partialExits || []).reduce((s, p) => s + (p.size || 0), 0);
  return (t.originalPosSize || t.posSize + closedSize) - closedSize;
}
const PC_EPS = 1e-9;
function setPartialSizeWarning(text) {
  let el = document.getElementById('pc-size-warn');
  if (!text) { if (el) { el.textContent = ''; el.style.display = 'none'; } return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'pc-size-warn';
    el.setAttribute('role', 'alert');
    el.style.cssText = 'color:var(--red);font-size:11px;font-weight:600;margin-top:6px;line-height:1.4';
    document.getElementById('pc-size').insertAdjacentElement('afterend', el);
  }
  el.textContent = text;
  el.style.display = 'block';
}
function checkPartialSize(t, closeSize) {
  const remaining = partialRemaining(t);
  if (closeSize > remaining + PC_EPS) {
    const r = `$${Math.max(0, remaining).toLocaleString()}`;
    setPartialSizeWarning(`Kalan pozisyon ${r}; en fazla ${r} çıkış girebilirsin.`);
    return false;
  }
  setPartialSizeWarning('');
  return true;
}

export function openPartialCloseModal(id) {
  setActivePartialCloseId(id);
  const t = trades.find(x => x.id === id);
  if (!t) return;

  const partials = t.partialExits || [];
  const closedSize = partials.reduce((s, p) => s + (p.size || 0), 0);
  const totalOriginal = t.originalPosSize || t.posSize + closedSize;
  const remainingSize = totalOriginal - closedSize;
  const realizedPnl = partials.reduce((s, p) => s + (p.pnl || 0), 0);

  document.getElementById('partial-close-summary').innerHTML =
    `Ort. Giriş: <span style="color:var(--accent)">${esc(t.entry)}</span>  ·  Kalan Poz: <span style="color:var(--accent)">$${esc(remainingSize.toLocaleString())}</span>` +
    (partials.length ? `<br>Önceki çıkışlar: <span style="color:var(--green)">${partials.length}× · Realize: ${realizedPnl >= 0 ? '+' : ''}$${realizedPnl.toFixed(2)}</span>` : '');

  document.getElementById('pc-price').value = '';
  document.getElementById('pc-size').value = remainingSize > 0 ? '' : '';
  document.getElementById('pc-date').value = todayLocal();  // G-09
  document.getElementById('pc-note').value = '';
  document.getElementById('pc-calc').className = 'calc-box';
  document.getElementById('pc-calc').innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → kısmi P&L hesaplanır</div>';
  setPartialSizeWarning('');
  document.getElementById('partial-close-modal').classList.add('open');
}

export function recalcPartialClose() {
  const t = trades.find(x => x.id === activePartialCloseId);
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('pc-price').value);
  const closeSize = parseFloat(document.getElementById('pc-size').value);
  const box = document.getElementById('pc-calc');
  const sizeOk = closeSize ? checkPartialSize(t, closeSize) : (setPartialSizeWarning(''), true);

  if (!exitPrice || !closeSize) {
    box.className = 'calc-box';
    box.innerHTML = '<div class="calc-empty">Fiyat ve miktar gir → kısmi P&L hesaplanır</div>';
    return;
  }

  // Kart 11 — A2-30: formül src/lib/pnl.js partialExitPnl'de (giriş düzenlemesinde yeniden hesapla ortak)
  const pnl = partialExitPnl({ direction: t.direction, entry: t.entry, price: exitPrice, size: closeSize });
  const isProfit = pnl >= 0;

  const partials = t.partialExits || [];
  const closedSize = partials.reduce((s, p) => s + (p.size || 0), 0);
  // G-02 (Kart 6): posSize her kısmi çıkışta zaten kalana indiriliyor; eskiden kapanan miktar bir kez
  // daha düşülüyordu. Kalan, modal özetindeki (openPartialCloseModal) formülle aynı hesaplanır.
  const totalOriginal = t.originalPosSize || t.posSize + closedSize;
  const remainingAfter = totalOriginal - closedSize - closeSize;

  box.className = 'calc-box has-data';
  box.innerHTML = `
    <div class="calc-row"><span class="calc-key">Kısmi P&L</span><span class="calc-val ${isProfit ? 'pos' : 'neg'}">${isProfit ? '+' : ''}$${pnl.toFixed(2)}</span></div>
    <div class="calc-row"><span class="calc-key">Kalan Pozisyon</span><span class="calc-val ${remainingAfter <= 0 ? 'neg' : 'open-col'}">$${Math.max(0, remainingAfter).toLocaleString()}</span></div>
    ${remainingAfter <= 0 && sizeOk ? '<div class="calc-row"><span class="calc-key" style="color:var(--orange)">⚠️ Pozisyon tamamen kapanır</span><span class="calc-val"></span></div>' : ''}
  `;
}

export function confirmPartialClose() {
  const t = trades.find(x => x.id === activePartialCloseId);
  if (!t) return;
  const exitPrice = parseFloat(document.getElementById('pc-price').value);
  const closeSize = parseFloat(document.getElementById('pc-size').value);
  const date = document.getElementById('pc-date').value;
  const note = document.getElementById('pc-note').value.trim();

  if (!exitPrice || !closeSize) { showToast('⚠️ Fiyat ve miktar girin!', 'err'); return; }
  if (!checkPartialSize(t, closeSize)) return; // TR-066: kalandan büyük → kayıt yok, uyarı alanın altında

  // Kart 11 — A2-30: formül src/lib/pnl.js partialExitPnl'de (giriş düzenlemesinde yeniden hesapla ortak)
  const pnl = partialExitPnl({ direction: t.direction, entry: t.entry, price: exitPrice, size: closeSize });

  if (!t.partialExits) t.partialExits = [];
  t.partialExits.push({ price: exitPrice, size: closeSize, date, pnl: parseFloat(pnl.toFixed(2)), note });

  // Check if fully closed
  const closedSize = t.partialExits.reduce((s, p) => s + (p.size || 0), 0);
  const totalPnl = t.partialExits.reduce((s, p) => s + (p.pnl || 0), 0);
  const remainingSize = (t.originalPosSize || t.posSize) - closedSize;

  // Store original posSize first time
  if (!t.originalPosSize) t.originalPosSize = t.posSize;

  if (closedSize >= t.originalPosSize) {
    t.isOpen = false;
    t.posSize = 0;
    t.pnl = parseFloat(totalPnl.toFixed(2));
    t.outcome = totalPnl > 0.01 ? 'win' : totalPnl < -0.01 ? 'loss' : 'be';
    t.exitPrice = exitPrice;
    t.exitDate = date;
    showToast('✓ Pozisyon tamamen kapandı!');
  } else {
    t.posSize = parseFloat(remainingSize.toFixed(2));
    t.pnl = parseFloat(totalPnl.toFixed(2));
    showToast(`✓ Kısmi çıkış · Kalan: $${t.posSize.toLocaleString()} · Realize: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`);
  }

  saveData();
  document.getElementById('partial-close-modal').classList.remove('open');
  setActivePartialCloseId(null);
  renderTradeList();
  updateStats();
}

export function closePartialCloseModal(e) {
  if (e.target === document.getElementById('partial-close-modal')) {
    document.getElementById('partial-close-modal').classList.remove('open');
    setActivePartialCloseId(null);
  }
}
