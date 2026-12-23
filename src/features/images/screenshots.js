// TradeLog — Giriş ve kapanış ekran görüntüsü alanları.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { setScreenshotData, setCloseScreenshotData } from '../../state/store.js';
import { openCropModal, openCropModalForClose } from './cropper.js';

export function handleScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    openCropModal(e.target.result);
  };
  reader.readAsDataURL(file);
}

export function handleCloseScreenshot(input) {
  const file = input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => openCropModalForClose(e.target.result);
  reader.readAsDataURL(file);
}

export function removeCloseScreenshot() {
  setCloseScreenshotData(null);
  document.getElementById('cf-screenshot').value = '';
  document.getElementById('close-screenshot-img').src = '';
  document.getElementById('close-screenshot-preview').style.display = 'none';
  document.getElementById('close-screenshot-placeholder').style.display = 'block';
  document.getElementById('close-screenshot-remove').style.display = 'none';
  document.getElementById('close-screenshot-drop').style.borderColor = 'var(--border)';
}

export function removeScreenshot() {
  setScreenshotData(null);
  document.getElementById('f-screenshot').value = '';
  document.getElementById('screenshot-img').src = '';
  document.getElementById('screenshot-preview').style.display = 'none';
  document.getElementById('screenshot-placeholder').style.display = 'block';
  document.getElementById('screenshot-remove-btn').style.display = 'none';
  document.getElementById('screenshot-drop-area').style.borderColor = 'var(--border)';
}
