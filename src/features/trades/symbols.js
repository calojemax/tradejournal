// TradeLog — Piyasa / sembol ön ayarları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

// ── SYMBOL PRESETS ──
export const SYMBOL_PRESETS = {
  'Kripto': ['BTC', 'ETH', 'SOL', 'LTC', 'XRP', 'AVAX'],
  'Emtia':  ['Altın', 'Gümüş', 'UKOIL'],
};

export function onMarketChange() {
  const market = document.getElementById('f-market').value;
  const sel = document.getElementById('f-symbol-select');
  const customWrap = document.getElementById('symbol-custom-wrap');
  const custom = document.getElementById('f-symbol');
  const presets = SYMBOL_PRESETS[market];
  sel.innerHTML = '<option value="">— seç —</option>';
  if (presets) {
    presets.forEach(s => sel.innerHTML += `<option value="${s}">${s}</option>`);
    sel.innerHTML += '<option value="__other__">Diğer...</option>';
    sel.style.display = '';
    customWrap.style.display = 'none';
    custom.value = '';
  } else {
    // No presets — always show text input
    sel.style.display = 'none';
    customWrap.style.display = '';
  }
}

export function onSymbolPresetChange() {
  const sel = document.getElementById('f-symbol-select');
  const customWrap = document.getElementById('symbol-custom-wrap');
  const custom = document.getElementById('f-symbol');
  if (sel.value === '__other__') {
    customWrap.style.display = '';
    custom.value = '';
    custom.focus();
  } else {
    customWrap.style.display = 'none';
    custom.value = sel.value;
  }
}
