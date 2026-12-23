// TradeLog — Kompakt liste görünümü tercihi (tradelog_compact).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

// ── COMPACT VIEW ──
export function toggleCompact(btn) {
  const on = !document.body.classList.contains('compact');
  document.body.classList.toggle('compact', on);
  btn.classList.toggle('active', on);
  localStorage.setItem('tradelog_compact', on ? '1' : '0');
}

export function loadCompactPref() {
  if (localStorage.getItem('tradelog_compact') === '1') {
    document.body.classList.add('compact');
    const btn = document.getElementById('compact-toggle');
    if (btn) btn.classList.add('active');
  }
}
