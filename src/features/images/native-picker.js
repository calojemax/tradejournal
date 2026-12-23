// TradeLog — yerel uygulamada görsel ekleme: kamera ya da galeri (Aşama 3, Kart 3.3).
//
// Yerelde üç görsel alanının (giriş, satır içi kapanış, kapanış modalı) gizli <input type=file>'ına
// gelen tıklama durdurulur ve küçük bir seçim sayfası açılır: "📷 Kamera" / "🖼 Galeri" / "Vazgeç".
//  - Kamera:  @capacitor/camera takePhoto (sistem kamera uygulaması; CAMERA izni manifestte YOK →
//             eklenti izin istemez, ACTION_IMAGE_CAPTURE ile açar).
//  - Galeri:  chooseFromGallery (Android 11+ sistem fotoğraf seçici; READ_MEDIA_IMAGES istenmez).
// Seçilen dosya webPath'ten (Capacitor yerel sunucusu) Blob olarak okunur ve feedImageToInput ile
// ilgili input'a verilir: change olayı → handleScreenshot / handleCloseScreenshot /
// handleInlineCloseScreenshot → mevcut kırpma + encode.js (Kart 12) akışı aynen çalışır.
// Web'de bu modül yüklenmez; web'de dosya seçici aynen kalır.
import { feedImageToInput } from './capture.js';
import { showToast } from '../../ui/toast.js';

const INPUT_IDS = ['f-screenshot', 'icf-screenshot', 'cf-screenshot'];
export const SHEET_ID = 'image-source-sheet';
let pendingInput = null;

function ensureSheet() {
  let el = document.getElementById(SHEET_ID);
  if (el) return el;
  el = document.createElement('div');
  el.id = SHEET_ID;
  el.className = 'modal-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.style.zIndex = '350'; // kapanış modalının (300) üstünde, kırpma modalının (400) altında
  el.innerHTML = '<div class="modal"><div class="modal-title">Görsel ekle</div>' +
    '<button type="button" class="btn-export sync-menu-btn" data-source="camera">📷 Kamera</button>' +
    '<button type="button" class="btn-export sync-menu-btn" data-source="gallery">🖼 Galeri</button>' +
    '<button type="button" class="btn-export sync-menu-btn" data-source="cancel">Vazgeç</button></div>';
  el.addEventListener('click', e => {
    const btn = e.target.closest('[data-source]');
    if (e.target !== el && !btn) return;
    const source = btn ? btn.dataset.source : 'cancel';
    const inputId = pendingInput;
    closeImageSourceSheet();
    if (source !== 'cancel' && inputId) pickImage(inputId, source);
  });
  document.body.appendChild(el);
  return el;
}

export function isImageSourceSheetOpen() {
  return !!document.getElementById(SHEET_ID)?.classList.contains('open');
}

export function closeImageSourceSheet() {
  document.getElementById(SHEET_ID)?.classList.remove('open');
  pendingInput = null;
}

function openImageSourceSheet(inputId) {
  pendingInput = inputId;
  ensureSheet().classList.add('open');
}

// Kullanıcı vazgeçince eklenti hata ile döner (ör. "No picture taken", "... cancelled"): sessiz geç.
const isCancel = e => /cancel|no (picture|image|media)|not taken/i.test(String(e && e.message || e));

async function pickImage(inputId, source) {
  try {
    const { Camera } = await import('@capacitor/camera');
    const media = source === 'camera'
      ? await Camera.takePhoto({ quality: 90, correctOrientation: true, saveToGallery: false, editable: 'no' })
      : (await Camera.chooseFromGallery({ allowMultipleSelection: false, editable: 'no' })).results[0];
    if (!media || !media.webPath) return;
    const blob = await (await fetch(media.webPath)).blob();
    feedImageToInput(inputId, blob);
  } catch (e) {
    if (isCancel(e)) return;
    console.warn('[görsel] seçilemedi', e);
    showToast('⚠️ Görsel alınamadı: ' + (e && e.message || e), 'err');
  }
}

/** Yerelde çağrılır: gizli dosya girişlerine gelen tıklama seçim sayfasını açar. */
export function attachNativeImagePicker(doc = document) {
  INPUT_IDS.forEach(id => {
    const input = doc.getElementById(id);
    if (!input) return;
    input.addEventListener('click', e => {
      e.preventDefault(); // WebView dosya seçicisi açılmasın
      // Önizleme görseline dokunmak yeniden kırpmayı açar (satır içi onclick) ve tıklama alana da
      // ulaşır; o durumda yalnızca kırpma kalsın, kaynak sayfası açılmasın.
      if (document.getElementById('crop-modal')?.style.display === 'flex') return;
      openImageSourceSheet(id);
    });
  });
}
