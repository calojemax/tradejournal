// TradeLog — "Hesabımı sil" penceresi (Aşama 3, Kart 3.4). Veri menüsündeki (#sync-menu, yalnızca girişliyken
// görünen) "🗑 Hesabımı sil…" düğmesi ui/sync-menu.js → openAccountDeletion() ile bu modülü dinamik yükler.
//
// Yanlışlıkla tetiklenmeye karşı: (1) düğme menünün en altında, küçük ve soluk; (2) pencere önce ne silineceğini
// açıklar; (3) "SİL" yazılmadan başlat düğmesi etkin olmaz; (4) yeniden giriş gerekebilir; (5) pencere hiçbir
// adımı kendiliğinden başlatmaz (web silme sayfasının bağlantısı da yalnızca bu pencereyi açar).
// İptal / Kapat / arka plana tıklama (silme başlamadan önce) → hiçbir şey değişmez.
import { cloud, trades } from '../state/store.js';
import { showToast } from './toast.js';
import { escapeHtml as esc } from '../lib/escape.js';
import { accountDeletionPending } from '../sync/firebase.js';
import { runAccountDeletion, reauthenticate, abandonAccountDeletion } from '../sync/account-delete.js';

const MODAL_ID = 'account-delete-modal';
const BTN = 'class="btn-confirm-close" style="margin-top:10px"';
const BTN_DANGER = 'class="btn-confirm-close" style="margin-top:10px;background:var(--red);color:#fff"';
const BTN_GHOST = 'class="btn-confirm-close" style="margin-top:10px;background:var(--surface2);color:var(--muted);border:1px solid var(--border)"';
const P = 'style="font-size:12px;line-height:1.55;margin:0 0 10px"';
let busy = false;

/** Onay metni: "SİL" (Türkçe klavye) ya da "SIL"; büyük/küçük harf fark etmez. */
export const isConfirmText = v => ['SİL', 'SIL'].includes(String(v || '').trim().toLocaleUpperCase('tr-TR'));

function ensureModal() {
  let el = document.getElementById(MODAL_ID);
  if (el) return el;
  el = document.createElement('div');
  el.id = MODAL_ID;
  el.className = 'modal-overlay';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = '<div class="modal"><div class="modal-title" id="ad-title">🗑 Hesabımı sil</div><div id="ad-body"></div></div>';
  el.addEventListener('click', e => { if (e.target === el && !busy) closeDialog(); });
  document.body.appendChild(el);
  return el;
}

function closeDialog() {
  const el = document.getElementById(MODAL_ID);
  if (el) el.classList.remove('open');
}

function body() { return document.querySelector(`#${MODAL_ID} #ad-body`); }

export function openAccountDeleteDialog() {
  if (!cloud.user) { showToast('Hesabını silmek için önce ☁ GİRİŞ ile giriş yap', 'err'); return; }
  const el = ensureModal();
  renderIntro();
  el.classList.add('open');
}

function renderIntro() {
  const u = cloud.user;
  const resumed = accountDeletionPending(u.uid);
  document.getElementById('ad-title').textContent = resumed ? '🗑 Hesap silme yarım kaldı' : '🗑 Hesabımı sil';
  const n = trades.length;
  body().innerHTML = `
    ${resumed ? `<p ${P} id="ad-resume-note" style="color:var(--orange)">Önceki silme tamamlanmadı; bulut senkronu bu hesapta durduruldu. Bu cihazdaki kayıtların duruyor. Silmeye devam edebilir ya da vazgeçip senkronu sürdürebilirsin.</p>` : ''}
    <p ${P}><b>${esc(u.email || u.displayName || '')}</b> hesabı ve bu hesaba ait <b>bulut verilerin (tüm işlem kayıtları ve görselleri) kalıcı olarak silinir.</b> Bu işlem geri alınamaz; diğer cihazlarında da bu veriler kaybolur.</p>
    <p ${P}><b>Bu cihazdaki veriler</b> (${n} işlem) hesaptan bağımsız olarak bu cihazda durur. Ne olacağını sen seç:</p>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:12px;margin:0 0 6px;cursor:pointer">
      <input type="radio" name="ad-local" id="ad-local-keep" value="keep" checked> <span>Bu cihazda <b>girişsiz olarak sakla</b> (uygulama hesapsız çalışmaya devam eder)</span></label>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:12px;margin:0 0 12px;cursor:pointer">
      <input type="radio" name="ad-local" id="ad-local-delete" value="delete"> <span>Bu cihazdaki kopyayı <b>da sil</b></span></label>
    <label style="display:flex;gap:8px;align-items:center;font-size:12px;margin:0 0 12px;cursor:pointer">
      <input type="checkbox" id="ad-backup" checked> Önce JSON yedeği indir (bu cihazdaki + buluttaki tüm işlemler)</label>
    <label for="ad-confirm" style="display:block;font-size:12px;margin:0 0 6px">Onaylamak için kutuya <b>SİL</b> yaz:</label>
    <input id="ad-confirm" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" placeholder="SİL"
      style="width:100%;box-sizing:border-box;padding:10px;background:var(--surface2);color:var(--text);border:1px solid var(--border);border-radius:8px;font-family:inherit;font-size:14px">
    <button ${BTN_DANGER} id="ad-start" disabled>${resumed ? 'SİLMEYE DEVAM ET' : 'HESABIMI KALICI OLARAK SİL'}</button>
    ${resumed ? `<button ${BTN} id="ad-abandon">VAZGEÇ — SENKRONU SÜRDÜR</button>` : ''}
    <button ${BTN_GHOST} id="ad-cancel">İPTAL</button>`;
  const b = body();
  const input = b.querySelector('#ad-confirm');
  const start = b.querySelector('#ad-start');
  input.addEventListener('input', () => { start.disabled = !isConfirmText(input.value); });
  start.addEventListener('click', () => {
    if (!isConfirmText(input.value)) return;
    run({ backup: b.querySelector('#ad-backup').checked, keepLocal: b.querySelector('#ad-local-keep').checked });
  });
  b.querySelector('#ad-cancel').addEventListener('click', closeDialog);
  const ab = b.querySelector('#ad-abandon');
  if (ab) ab.addEventListener('click', abandon);
}

function abandon() {
  abandonAccountDeletion();
  closeDialog();
  showToast('Hesap silmeden vazgeçildi — senkron yeniden başladı');
}

function renderStatus(msg) {
  body().innerHTML = `<p ${P} id="ad-status" role="status" aria-live="polite">${esc(msg)}</p>
    <p ${P} style="color:var(--muted)">Lütfen bu pencereyi kapatma ve bağlantını kesme.</p>`;
}

// Yeniden kimlik doğrulama: Google açılır penceresi kullanıcı hareketiyle açılmalı → düğme.
function askReauth(reason) {
  return new Promise(resolve => {
    busy = false;
    body().innerHTML = `<p ${P} id="ad-reauth-msg">${esc(reason)}</p>
      <p ${P} id="ad-reauth-error" style="color:var(--red)"></p>
      <button ${BTN} id="ad-reauth-btn">YENİDEN GİRİŞ YAP</button>
      <button ${BTN_GHOST} id="ad-reauth-cancel">İPTAL</button>`;
    const b = body();
    b.querySelector('#ad-reauth-btn').addEventListener('click', async () => {
      const btn = b.querySelector('#ad-reauth-btn');
      btn.disabled = true;
      const r = await reauthenticate();
      if (r.ok) { busy = true; resolve(true); return; }
      btn.disabled = false;
      b.querySelector('#ad-reauth-error').textContent = r.message;
    });
    b.querySelector('#ad-reauth-cancel').addEventListener('click', () => { busy = true; resolve(false); });
  });
}

async function run(opts) {
  busy = true;
  renderStatus('Başlıyor…');
  try {
    const r = await runAccountDeletion(opts, { status: renderStatus, reauth: askReauth });
    busy = false;
    if (r.cancelled) {
      renderIntro();
      const note = document.createElement('p');
      note.id = 'ad-cancelled';
      note.setAttribute('style', 'font-size:12px;color:var(--muted);margin:10px 0 0');
      note.textContent = 'Yeniden giriş iptal edildi. Hiçbir şey silinmedi.';
      body().appendChild(note);
      return;
    }
    renderDone(r, opts);
  } catch (e) {
    busy = false;
    console.warn('[hesap-silme]', e && e.kind, e && (e.cause || e));
    renderError(e, opts);
  }
}

function renderDone(r, opts) {
  document.getElementById('ad-title').textContent = '✓ Hesabın silindi';
  // Sayı bu denemede silinen belgeler; önceki yarım denemenin kuyruktaki silmesi sonradan uygulandıysa 0 olabilir
  body().innerHTML = `<p ${P} id="ad-done">Hesabın ve bulut verilerin${r.deleted ? ` (${r.deleted} kayıt)` : ''} silindi. ${opts.keepLocal
    ? 'Bu cihazdaki işlemlerin girişsiz olarak duruyor.' : 'Bu cihazdaki işlemler de silindi.'}</p>
    <button ${BTN_GHOST} id="ad-close">KAPAT</button>`;
  body().querySelector('#ad-close').addEventListener('click', closeDialog);
  showToast('✓ Hesabın silindi');
}

function renderError(e, opts) {
  const msg = (e && e.message) || String(e);
  const partial = !!(e && e.partial);
  body().innerHTML = `<p ${P} id="ad-error" style="color:var(--red)">${esc(msg)}</p>
    <button ${BTN} id="ad-retry">TEKRAR DENE</button>
    ${partial ? `<button ${BTN} id="ad-abandon">VAZGEÇ — SENKRONU SÜRDÜR</button>` : ''}
    <button ${BTN_GHOST} id="ad-close">KAPAT</button>`;
  const b = body();
  // Tekrar deneme yedeği yeniden indirmez (ilk denemede indi; bu cihazdaki kayıtlar değişmedi)
  b.querySelector('#ad-retry').addEventListener('click', () => run({ ...opts, backup: partial ? false : opts.backup }));
  b.querySelector('#ad-close').addEventListener('click', closeDialog);
  const ab = b.querySelector('#ad-abandon');
  if (ab) ab.addEventListener('click', abandon);
}

// Web silme sayfasının bağlantısı (?hesap-sil=1 ya da #hesap-sil): yalnızca bu pencereyi açar; girişsizse önce giriş ister.
export function openFromLink() {
  if (cloud.user) { openAccountDeleteDialog(); return true; }
  showToast('Hesabını silmek için önce ☁ GİRİŞ ile giriş yap; ardından silme penceresi açılır');
  return false;
}
