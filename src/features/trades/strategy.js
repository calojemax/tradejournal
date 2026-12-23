// TradeLog — Strateji ve fib seçimi.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

export function checkOtherStrategy() {
  const otherCb = document.getElementById('strategy-other-cb');
  const otherField = document.getElementById('strategy-other-field');
  if (otherField) otherField.style.display = otherCb?.checked ? 'block' : 'none';
  const fibCb = document.getElementById('strategy-fib-cb');
  const fibField = document.getElementById('strategy-fib-field');
  if (fibField) fibField.style.display = fibCb?.checked ? 'block' : 'none';
}

export function selectFibLevel(btn, val) {
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('fib-level-custom').value = val;
}

export function clearFibButtons() {
  document.querySelectorAll('.fib-btn').forEach(b => b.classList.remove('active'));
}

function getFibLevel() {
  const fibCb = document.getElementById('strategy-fib-cb');
  if (!fibCb?.checked) return null;
  return document.getElementById('fib-level-custom')?.value.trim() || null;
}

function setFibLevel(val) {
  if (!val) return;
  const input = document.getElementById('fib-level-custom');
  if (input) input.value = val;
  document.querySelectorAll('.fib-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('onclick').includes("'" + val + "'"));
  });
}

export function getSelectedStrategies() {
  const checkboxes = document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]:checked');
  const selected = Array.from(checkboxes).map(cb => {
    if (cb.value === 'Diğer') {
      const customText = document.getElementById('strategy-other-text').value.trim();
      return customText ? `Diğer (${customText})` : 'Diğer';
    }
    if (cb.value === 'Fibonacci') {
      const fibLevel = getFibLevel();
      return fibLevel ? `Fibonacci (${fibLevel})` : 'Fibonacci';
    }
    return cb.value;
  });
  return selected;
}

export function setSelectedStrategies(strategies) {
  const checkboxes = document.querySelectorAll('#strategy-checkboxes input[type="checkbox"]');
  checkboxes.forEach(cb => {
    const isSelected = Array.isArray(strategies)
      ? strategies.some(s => s === cb.value || (cb.value === 'Diğer' && s.startsWith('Diğer')) || (cb.value === 'Fibonacci' && s.startsWith('Fibonacci')))
      : strategies === cb.value;
    cb.checked = isSelected;
  });
  const otherStrategy = Array.isArray(strategies) ? strategies.find(s => s.startsWith('Diğer (')) : null;
  if (otherStrategy) {
    const match = otherStrategy.match(/Diğer \((.*?)\)/);
    if (match) document.getElementById('strategy-other-text').value = match[1];
  }
  const fibStrategy = Array.isArray(strategies) ? strategies.find(s => s.startsWith('Fibonacci (')) : null;
  if (fibStrategy) {
    const match = fibStrategy.match(/Fibonacci \((.*?)\)/);
    if (match) setFibLevel(match[1]);
  }
  checkOtherStrategy();
}
