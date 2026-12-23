// TradeLog — "Yeni sürüm hazır" bildirimi (Aşama 2, Kart 8 — A2-07).
//
// sw.js skipWaiting + clients.claim kullanıyor: yeni sürüm yayınlanınca yeni service worker açık
// sekmenin denetimini hemen alır, ama sayfadaki JS eski sürümdür. Eski sürümün tembel parçaları
// (Excel, kırpma) sw.js'te bir sürüm boyunca önbellekte tutulduğu için sekme çalışmaya devam eder;
// yine de kullanıcıya yenilemesi söylenir. Otomatik yenileme YOK: yarım kalmış form kaybolmasın.
//
//  - İlk kurulumda (sayfa denetimsiz açıldı, ilk SW denetimi aldı) bildirim gösterilmez.
//  - Uzun süre açık kalan sekme / kurulu uygulama (TWA) öne gelince en çok 30 dakikada bir
//    güncelleme denetlenir (tarayıcı kendiliğinden yalnızca gezinmede denetler).
// Kullanıcı verisine (IndexedDB, localStorage) dokunmaz.

export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

export function showUpdateBanner(doc = document) {
  if (doc.getElementById('sw-update-banner')) return;
  const bar = doc.createElement('div');
  bar.id = 'sw-update-banner';
  bar.setAttribute('role', 'status');
  // Akış içinde, sekmelerin altında (taslak bannerı gibi): hiçbir düğmenin ya da modalın üstünü örtmez.
  bar.style.cssText = 'background:rgba(0,229,255,0.12);border:1px solid var(--accent, #00e5ff);border-radius:10px;'
    + 'padding:10px 14px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;gap:8px;'
    + 'font-size:12px;color:var(--accent, #00e5ff)';
  const btn = "border-radius:6px;padding:5px 10px;font-size:11px;font-weight:700;font-family:'Space Mono',monospace;cursor:pointer";
  bar.innerHTML = '<span>⟳ Yeni sürüm hazır</span><div style="display:flex;gap:8px">'
    + `<button type="button" data-sw="reload" style="background:var(--accent, #00e5ff);color:var(--bg, #0a0a0f);border:none;${btn}">YENİLE</button>`
    + `<button type="button" data-sw="later" style="background:transparent;color:var(--muted, #888);border:1px solid var(--border, #333);${btn}">SONRA</button>`
    + '</div>';
  bar.querySelector('[data-sw="reload"]').addEventListener('click', () => location.reload());
  bar.querySelector('[data-sw="later"]').addEventListener('click', () => bar.remove());
  const content = doc.querySelector('.content') || doc.body;
  content.insertBefore(bar, content.firstChild);
}

export function watchServiceWorkerUpdates({ sw = navigator.serviceWorker, doc = document, onUpdate = () => showUpdateBanner(doc) } = {}) {
  if (!sw) return;
  // İlk kurulumda (denetleyen SW yokken) ilk controllerchange clients.claim'dir, güncelleme değil.
  let controlled = !!sw.controller;
  let notified = false;
  sw.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return; }
    if (notified) return;
    notified = true;
    onUpdate();
  });

  let lastCheck = Date.now();
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
    lastCheck = Date.now();
    sw.getRegistration().then(reg => reg && reg.update()).catch(() => {});
  });
}
