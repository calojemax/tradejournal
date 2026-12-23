// TradeLog — Kırpma modalı (Cropper.js, tembel yüklenir).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.
// Kart 5: Cropper CDN globali yerine loadCropper() (npm cropperjs@1.6.1, ayrı parça).

import {
  cropperInstance, setScreenshotData, setCropperInstance, setCloseScreenshotData,
} from '../../state/store.js';
import { loadCropper } from '../../lib/lazy-deps.js';
import { showToast } from '../../ui/toast.js';

let cropTarget = null; // 'entry' or 'close'

export function openCropModal(src) {
  cropTarget = 'entry';
  _openCropper(src);
}

export function openCropModalForClose(src) {
  cropTarget = 'close';
  _openCropper(src);
}

function _openCropper(src) {
  const modal = document.getElementById('crop-modal');
  modal.style.display = 'flex';
  const img = document.getElementById('crop-image');
  img.src = src;
  if (cropperInstance) { cropperInstance.destroy(); setCropperInstance(null); }
  const cropperReady = loadCropper();
  img.onload = () => cropperReady.then(Cropper => {
    if (modal.style.display === 'none' || img.getAttribute('src') !== src) return; // beklerken iptal edildi / başka görsel
    setCropperInstance(new Cropper(img, {
      viewMode: 1, dragMode: 'move', autoCropArea: 1,
      restore: false, guides: true, center: true,
      highlight: false, cropBoxMovable: true, cropBoxResizable: true,
      toggleDragModeOnDblclick: false, background: false,
    }));
  }, e => {
    console.error('[crop] Cropper yüklenemedi', e);
    showToast('⚠️ Kırpma aracı yüklenemedi (internet?)', 'err');
  });
}

export function confirmCrop() {
  if (!cropperInstance) return;
  // Compress more aggressively to avoid localStorage quota issues
  const canvas = cropperInstance.getCroppedCanvas({ maxWidth: 1280, maxHeight: 1280, imageSmoothingQuality: 'high' });
  const data = canvas.toDataURL('image/jpeg', 0.75);
  cropperInstance.destroy(); setCropperInstance(null);
  document.getElementById('crop-modal').style.display = 'none';

  if (cropTarget === 'close') {
    setCloseScreenshotData(data);
    document.getElementById('close-screenshot-img').src = data;
    document.getElementById('close-screenshot-preview').style.display = 'block';
    document.getElementById('close-screenshot-placeholder').style.display = 'none';
    document.getElementById('close-screenshot-remove').style.display = 'block';
    document.getElementById('close-screenshot-drop').style.borderColor = 'var(--accent)';
  } else {
    setScreenshotData(data);
    document.getElementById('screenshot-img').src = data;
    document.getElementById('screenshot-preview').style.display = 'block';
    document.getElementById('screenshot-placeholder').style.display = 'none';
    document.getElementById('screenshot-remove-btn').style.display = 'block';
    document.getElementById('screenshot-drop-area').style.borderColor = 'var(--accent)';
  }
}

export function cancelCrop() {
  if (cropperInstance) { cropperInstance.destroy(); setCropperInstance(null); }
  document.getElementById('crop-modal').style.display = 'none';
  if (cropTarget === 'close') {
    document.getElementById('cf-screenshot').value = '';
  } else {
    document.getElementById('f-screenshot').value = '';
  }
}
