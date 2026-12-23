// TradeLog — JSON yedek indir / geri yükle.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi (Kart 3.4: isteğe bağlı liste + dönüş değeri).
// Kart 3.3 (TR-244): yerel uygulamada indirme yerine önbelleğe yaz + paylaş (native-share.js). İçerik
// aynı JSON.stringify(trades) dizgesi, UTF-8: web'deki dosyayla bayt bayt aynı. Web yolu değişmedi.
// Geri yükleme yerelde de standart <input type=file> ile çalışır (Capacitor BridgeWebChromeClient
// onShowFileChooser → sistem dosya seçici); değişiklik yok.

import { trades } from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { saveData } from '../../storage/persist.js';
import { updateStats } from '../analytics/stats.js';
import { renderTradeList } from '../trades/list.js';
import { isNativePlatform } from '../../platform.js';
import { shareFileNative } from './native-share.js';

// ── JSON YEDEK ──
// Kart 3.4: isteğe bağlı `list` (hesap silmede yerel + yalnızca bulutta olan işlemler); verilmezse eskisi gibi
// `trades`. Dönüş (yeni, eski çağıranlar yok sayar): web 'downloaded'; yerel 'shared' | 'cancelled' | 'error' (söz).
export function downloadJsonBackup(list) {
  const data = Array.isArray(list) ? list : trades;
  // Yerel: dizge şimdi (eşzamanlı) üretilir — P&L onarımı yedeği aldıktan hemen sonra trades'i değiştirir.
  if (isNativePlatform()) return shareJsonBackupNative(JSON.stringify(data), data.length);
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'tradelog-yedek-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showToast('✓ Yedek indirildi (' + data.length + ' işlem)');
  return 'downloaded';
}
async function shareJsonBackupNative(json, count) {
  try {
    const r = await shareFileNative({
      filename: 'tradelog-yedek-' + new Date().toISOString().slice(0, 10) + '.json',
      data: json, encoding: 'utf8', title: 'TradeLog yedek',
    });
    showToast(r === 'shared' ? '✓ Yedek paylaşıldı (' + count + ' işlem)' : 'Yedek paylaşımı iptal edildi');
    return r === 'shared' ? 'shared' : 'cancelled';
  } catch (e) {
    console.warn('[yedek] paylaşılamadı', e);
    showToast('⚠️ Yedek kaydedilemedi: ' + (e && e.message || e), 'err');
    return 'error';
  }
}
export function restoreJsonBackup(input) {
  const file = input.files[0]; input.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch (e) { showToast('⚠️ Geçersiz yedek dosyası', 'err'); return; }
    if (!Array.isArray(data)) { showToast('⚠️ Geçersiz yedek dosyası', 'err'); return; }
    if (!confirm(data.length + ' işlem içeren yedek yüklensin mi?\nAynı işlemler yedekteki haliyle güncellenir, eksikler eklenir. Hiçbir şey silinmez.')) return;
    let added = 0, updated = 0;
    data.forEach(t => {
      if (!t || t.id == null) return;
      const idx = trades.findIndex(x => String(x.id) === String(t.id));
      if (idx >= 0) { trades[idx] = t; updated++; } else { trades.push(t); added++; }
    });
    trades.sort((a, b) => Number(b.id) - Number(a.id));
    saveData(); renderTradeList(); updateStats();
    document.getElementById('sync-menu').style.display = 'none';
    showToast(`✓ ${added} eklendi, ${updated} güncellendi`);
  };
  reader.readAsText(file);
}
