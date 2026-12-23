// TradeLog — "P&L'i yeniden hesapla" penceresi (Aşama 2, Kart 10 — A2-21).
//
// Veri menüsündeki (#sync-menu) düğme openPnlRepair()'i çağırır. Pencere yalnızca okur ve önizler:
// "şu an kayıtlı P&L/sonuç → doğru hesaplanan P&L/sonuç". Kayıt YALNIZCA kullanıcı "Seçilenleri düzelt" ya
// da "Tümünü düzelt" derse değişir ve yalnızca pnl + outcome alanları yazılır; sonra normal saveData()
// (IndexedDB + bulut push) yolu. İptal / Kapat / arka plana tıklama → hiçbir şey değişmez.
// G-03 adayları ayrı bir "Elle kontrol edin" listesinde gösterilir; seçilemez, değiştirilmez.
// Geri alma yok (CEO kararı): "Önce yedek indir" kutusu varsayılan işaretli; işaretliyse düzeltmeden HEMEN ÖNCE
// mevcut downloadJsonBackup() ile tam JSON yedeği (eski değerlerle) iner. Kullanıcı kutuyu kaldırabilir.
import { trades } from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { renderTradeList } from '../trades/list.js';
import { escapeHtml as esc } from '../../lib/escape.js';
import { scanPnlRepairs, applyPnlRepairs } from './pnl-repair.js';
import { downloadJsonBackup } from '../export/json-backup.js';

const MODAL_ID = 'pnl-repair-modal';
const money = v => (typeof v === 'number' ? `${v >= 0 ? '+' : '−'}$${Math.abs(v).toFixed(2)}` : '—');
const OUT = { win: 'WIN', loss: 'LOSS', be: 'BE', open: 'AÇIK' };
const outLabel = o => OUT[o] || String(o);

function ensureModal() {
  let el = document.getElementById(MODAL_ID);
  if (el) return el;
  el = document.createElement('div');
  el.id = MODAL_ID;
  el.className = 'modal-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = '<div class="modal"><div class="modal-title">🧮 P&amp;L\'i yeniden hesapla</div><div id="pnl-repair-body"></div></div>';
  el.addEventListener('click', e => { if (e.target === el) closePnlRepair(); });
  document.body.appendChild(el);
  return el;
}

export function closePnlRepair() {
  const el = document.getElementById(MODAL_ID);
  if (el) el.classList.remove('open');
}

function row(f) {
  return `<label class="pnl-repair-row" data-id="${esc(f.id)}" style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--border);cursor:pointer">
    <input type="checkbox" class="pnl-repair-check" data-id="${esc(f.id)}" checked style="margin-top:3px">
    <span style="flex:1;font-size:12px;line-height:1.5">
      <b>${esc(f.symbol)}</b> · ${esc(f.date)} · <span style="color:var(--orange)">${esc(f.kind)}</span><br>
      <span style="color:var(--muted)">${esc(f.text)}</span><br>
      <span class="pnl-repair-before">Kayıtlı: ${money(f.before.pnl)} ${esc(outLabel(f.before.outcome))}</span>
      → <span class="pnl-repair-after" style="color:var(--accent)">Doğru: ${money(f.after.pnl)} ${esc(outLabel(f.after.outcome))}</span>
    </span>
  </label>`;
}

function manualRow(m) {
  return `<div class="pnl-repair-manual-row" data-id="${esc(m.id)}" style="padding:10px 0;border-bottom:1px solid var(--border);font-size:12px;line-height:1.5">
    <b>${esc(m.symbol)}</b> · ${esc(m.date)} · <span style="color:var(--orange)">${esc(m.kind)}</span><br>
    <span style="color:var(--muted)">${esc(m.reason)}</span>
  </div>`;
}

const BTN = 'class="btn-confirm-close" style="margin-top:10px"';
const BTN_GHOST = 'class="btn-confirm-close" style="margin-top:10px;background:var(--surface2);color:var(--muted);border:1px solid var(--border)"';

export function openPnlRepair() {
  const menu = document.getElementById('sync-menu');
  if (menu) menu.style.display = 'none';
  const el = ensureModal();
  const { fixes, manual } = scanPnlRepairs(trades);
  const body = el.querySelector('#pnl-repair-body');

  let html = '<div style="font-size:12px;color:var(--muted);line-height:1.5;margin-bottom:12px">Eski hesap hatalarından etkilenmiş olabilecek kapalı işlemler aşağıda. '
    + 'Onaylarsanız yalnızca <b>P&amp;L</b> ve <b>sonuç</b> alanları güncellenir; başka hiçbir alan değişmez. Onaylamazsanız hiçbir kayıt değişmez.</div>';
  if (!fixes.length) {
    html += '<div id="pnl-repair-empty" style="padding:14px 0;font-weight:700">Düzeltilecek kayıt bulunamadı</div>';
  } else {
    html += `<div id="pnl-repair-list">${fixes.map(row).join('')}</div>`;
  }
  if (manual.length) {
    html += '<div class="modal-section-title" style="margin-top:16px;color:var(--orange)">⚠️ Elle kontrol edin (otomatik düzeltilmez)</div>'
      + `<div id="pnl-repair-manual">${manual.map(manualRow).join('')}</div>`;
  }
  if (fixes.length) {
    html += '<label style="display:flex;gap:8px;align-items:center;margin-top:14px;font-size:12px;cursor:pointer">'
      + '<input type="checkbox" id="pnl-repair-backup" checked> Önce yedek indir (JSON, düzeltmeden önceki değerlerle)</label>';
    html += `<button ${BTN} id="pnl-repair-apply-selected">SEÇİLENLERİ DÜZELT</button>`
      + `<button ${BTN} id="pnl-repair-apply-all">TÜMÜNÜ DÜZELT (${fixes.length})</button>`
      + `<button ${BTN_GHOST} id="pnl-repair-cancel">İPTAL</button>`;
  } else {
    html += `<button ${BTN_GHOST} id="pnl-repair-cancel">KAPAT</button>`;
  }
  body.innerHTML = html;

  body.querySelector('#pnl-repair-cancel').addEventListener('click', closePnlRepair);
  const sel = body.querySelector('#pnl-repair-apply-selected');
  if (sel) {
    sel.addEventListener('click', () => {
      const ids = [...body.querySelectorAll('.pnl-repair-check:checked')].map(c => c.dataset.id);
      if (!ids.length) { showToast('⚠️ Düzeltilecek kayıt seçin', 'err'); return; }
      apply(ids);
    });
    body.querySelector('#pnl-repair-apply-all').addEventListener('click', () => apply(fixes.map(f => f.id)));
  }
  el.classList.add('open');
}

function apply(ids) {
  const backup = document.getElementById('pnl-repair-backup');
  if (backup && backup.checked) downloadJsonBackup(); // trades o an seri hale getirilir → yedekte eski değerler
  const applied = applyPnlRepairs(trades, ids);
  closePnlRepair();
  if (!applied.length) { showToast('Düzeltilecek kayıt bulunamadı'); return; }
  saveData();
  renderTradeList();
  updateStats();
  showToast(`✓ ${applied.length} kayıt düzeltildi`);
}
