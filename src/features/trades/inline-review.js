// TradeLog — + Ekle formunda KAPALI seçiliyken satır içi kapanış incelemesi.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.
// Kart 12 (A2-31): satır içi kapanış görseli encodeForStorage ile saklanır.

import {
  inlineReview, inlineMistakes, setInlineReviewState, setInlineMistakes,
  setInlineCloseScreenshotData,
} from '../../state/store.js';
import { encodeForStorage } from '../images/encode.js';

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
    // Kart 12 (A2-31): kırpma yolu ile aynı kodlama (uzun kenar ≤ 1600, WebP 0,8 / JPEG 0,75)
    const img = new Image();
    img.onload = () => {
      const compressed = encodeForStorage(img);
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
