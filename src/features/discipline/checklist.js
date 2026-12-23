// TradeLog — Pre-trade checklist modalı (onay → features/trades/save.js confirmChecklist).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

// ── PRE-TRADE CHECKLIST ──
export function showChecklist() {
  // Reset checks
  document.querySelectorAll('#checklist-items .mistake-item').forEach(el => el.classList.remove('selected'));
  document.getElementById('checklist-warning').style.display = 'none';
  document.getElementById('checklist-modal').classList.add('open');
}

export function closeChecklist(e) {
  if (e && e.target.id !== 'checklist-modal') return;
  document.getElementById('checklist-modal').classList.remove('open');
}

export function toggleCheck(el) {
  el.classList.toggle('selected');
  const all = document.querySelectorAll('#checklist-items .mistake-item');
  const allChecked = Array.from(all).every(x => x.classList.contains('selected'));
  const warn = document.getElementById('checklist-warning');
  if (!allChecked) {
    const missing = Array.from(all).filter(x => !x.classList.contains('selected'))
      .map(x => x.querySelector('.mistake-name').textContent).join(' • ');
    warn.textContent = '⚠️ Eksik: ' + missing + '. Hepsini onaylamadan kayıt zorlaşır.';
    warn.style.display = 'block';
  } else {
    warn.style.display = 'none';
  }
}
