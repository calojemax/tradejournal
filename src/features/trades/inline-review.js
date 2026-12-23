// TradeLog — + Ekle formunda KAPALI seçiliyken satır içi kapanış incelemesi.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import {
  inlineReview, inlineMistakes, setInlineReviewState, setInlineMistakes,
  setInlineCloseScreenshotData,
} from '../../state/store.js';

// ── INLINE CLOSE REVIEW STATE (for + Ekle form when KAPALI selected) ──

export function setInlineReview(key, val) {
  inlineReview[key] = val;
  const cls = { yes:'active-yes', no:'active-no', partial:'active-partial', early:'active-no', right:'active-yes', late:'active-partial' };
  const groups = { again:['yes','partial','no'], exit:['early','right','late'], plan:['yes','partial','no'] };
  groups[key].forEach(v => {
    const el = document.getElementById(`irq-${key}-${v}`);
    if (el) el.className = 't3-btn' + (v === val ? ' ' + cls[v] : '');
  });
}

export function toggleInlineMistake(el) {
  const val = el.dataset.val;
  if (val === 'Hatasız') {
    document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));
    setInlineMistakes(el.classList.toggle('selected') ? ['Hatasız'] : []);
    if (!el.classList.contains('selected')) setInlineMistakes([]);
    return;
  }
  const hatasizEl = document.querySelector('#inline-mistake-list .mistake-item[data-val="Hatasız"]');
  if (hatasizEl) hatasizEl.classList.remove('selected');
  setInlineMistakes(inlineMistakes.filter(m => m !== 'Hatasız'));
  el.classList.toggle('selected');
  if (el.classList.contains('selected')) {
    if (!inlineMistakes.includes(val)) inlineMistakes.push(val);
  } else {
    setInlineMistakes(inlineMistakes.filter(m => m !== val));
  }
}

export function handleInlineCloseScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    // Compress via canvas before storing to localStorage
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      const maxDim = 1280;
      if (w > maxDim || h > maxDim) {
        if (w > h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      const compressed = canvas.toDataURL('image/jpeg', 0.75);
      setInlineCloseScreenshotData(compressed);
      document.getElementById('inline-close-screenshot-img').src = compressed;
      document.getElementById('inline-close-screenshot-preview').style.display = 'block';
      document.getElementById('inline-close-screenshot-placeholder').style.display = 'none';
      document.getElementById('inline-close-screenshot-remove').style.display = 'block';
      document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--accent)';
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

export function removeInlineCloseScreenshot() {
  setInlineCloseScreenshotData(null);
  document.getElementById('icf-screenshot').value = '';
  document.getElementById('inline-close-screenshot-img').src = '';
  document.getElementById('inline-close-screenshot-preview').style.display = 'none';
  document.getElementById('inline-close-screenshot-placeholder').style.display = 'block';
  document.getElementById('inline-close-screenshot-remove').style.display = 'none';
  document.getElementById('inline-close-screenshot-drop').style.borderColor = 'var(--border)';
}

export function resetInlineReview() {
  setInlineReviewState({ again: null, exit: null, plan: null });
  setInlineMistakes([]);
  ['again-yes','again-partial','again-no','exit-early','exit-right','exit-late','plan-yes','plan-partial','plan-no'].forEach(k => {
    const el = document.getElementById('irq-' + k);
    if (el) el.className = 't3-btn';
  });
  document.querySelectorAll('#inline-mistake-list .mistake-item').forEach(m => m.classList.remove('selected'));
  const noteEl = document.getElementById('icf-note');
  if (noteEl) noteEl.value = '';
  removeInlineCloseScreenshot();
}
