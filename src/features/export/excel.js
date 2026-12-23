// TradeLog — Excel dışa aktarma (SheetJS, tembel yüklenir).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.
// Kart 5: XLSX CDN globali yerine loadXlsx() (npm xlsx, ayrı parça); fonksiyon async oldu.
// Kart 11 (A2-29): SheetJS 0.20.3 (vendor/xlsx-0.20.3.tgz, resmi cdn.sheetjs.com tarball'ı); gövde değişmedi.
// Kart 3.3 (TR-244): yerel uygulamada XLSX.writeFile (tarayıcı indirmesi) yerine aynı çalışma kitabı
// base64 olarak önbelleğe yazılır ve paylaşım sayfası açılır (native-share.js). Web yolu değişmedi.

import { trades } from '../../state/store.js';
import { showToast } from '../../ui/toast.js';
import { loadXlsx } from '../../lib/lazy-deps.js';
import { isNativePlatform } from '../../platform.js';
import { shareFileNative } from './native-share.js';
import { todayLocal } from '../../lib/date.js';

// ── EXCEL ──
export async function exportToExcel() {
  if (trades.length === 0) { showToast('⚠️ İşlem yok!'); return; }
  const rAgain = {yes:'Kesinlikle alırdım',partial:'Belki',no:'Almazdım'};
  const rExit = {early:'Erken çıktım',right:'Doğru zamanlama',late:'Geç kaldım'};
  const rPlan = {yes:'Tam uydum',partial:'Kısmen',no:'Plansız girişti'};

  const data = trades.map(t => {
    const risk = (t.entry&&t.sl&&t.posSize) ? (t.posSize*Math.abs((t.sl-t.entry)/t.entry)).toFixed(2) : '';
    const tpUsd = (t.entry&&t.tp&&t.posSize) ? (t.posSize*Math.abs((t.tp-t.entry)/t.entry)).toFixed(2) : '';
    const strats = Array.isArray(t.strategies) ? t.strategies.join(' + ') : t.strategy || '';
    return {
      'Giriş Tarihi':t.date, 'Giriş Saati':t.time, 
      'Gün İçi Sıra':t.tradeNumber||'',
      'Sembol':t.symbol, 'Piyasa':t.market,
      'Yön':t.direction==='long'?'Long':'Short', 'Zaman Dilimi':t.timeframe,
      'Strateji':strats,
      'Setup Kalitesi':t.setupQuality||'',
      'Giriş':t.entry||'', 'SL':t.sl||'', 'TP':t.tp||'',
      'Çıkış Fiyatı':t.exitPrice||'', 'Çıkış Tarihi':t.exitDate||t.exitTime||'',
      'Pozisyon ($)':t.posSize||'', 'Risk ($)':risk, 'Hedef Kâr ($)':tpUsd, 'R:R':t.rr?`1:${t.rr}`:'',
      'Sonuç':t.isOpen?'Açık':t.outcome==='win'?'Kazanç':t.outcome==='loss'?'Kayıp':'Başabaş',
      'P&L ($)':t.pnl!==null?t.pnl:'',
      'Duygu':t.emotion||'',
      'Yapılan Hatalar':t.mistakes&&t.mistakes.length?t.mistakes.join(', '):'',
      'Plan Uyumu (Giriş)':t.planFollowed==='yes'?'Evet':t.planFollowed==='no'?'Hayır':'',
      'Giriş Notu':t.note||'',
      'Tekrar Alır Mıydın?':t.review?.again?rAgain[t.review.again]:'',
      'Çıkış Zamanlaması':t.review?.exit?rExit[t.review.exit]:'',
      'Kapanış Plan Uyumu':t.review?.plan?rPlan[t.review.plan]:'',
      'Kapanış Notu':t.closeNote||'',
      'Screenshot':t.screenshot?'Var':'',
    };
  });

  const closed = trades.filter(t=>!t.isOpen);
  const wins = closed.filter(t=>t.outcome==='win');
  const losses = closed.filter(t=>t.outcome==='loss');
  const netPnl = closed.reduce((s,t)=>s+(t.pnl||0),0);
  const summary = [
    {İstatistik:'Toplam İşlem', Değer:trades.length},
    {İstatistik:'Açık Pozisyon', Değer:trades.filter(t=>t.isOpen).length},
    {İstatistik:'Win Rate', Değer:closed.length?((wins.length/closed.length)*100).toFixed(1)+'%':'—'},
    {İstatistik:'Net P&L ($)', Değer:netPnl.toFixed(2)},
    {İstatistik:'Ort. Kazanç ($)', Değer:wins.length?(wins.reduce((s,t)=>s+(t.pnl||0),0)/wins.length).toFixed(2):'—'},
    {İstatistik:'Ort. Kayıp ($)', Değer:losses.length?(losses.reduce((s,t)=>s+(t.pnl||0),0)/losses.length).toFixed(2):'—'},
    {İstatistik:'Export', Değer:new Date().toLocaleDateString('tr-TR')},
  ];

  let XLSX;
  try { XLSX = await loadXlsx(); } catch (e) {
    console.error('[excel] SheetJS yüklenemedi', e);
    showToast('⚠️ Excel modülü yüklenemedi (internet?)', 'err'); return;
  }
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(data);
  const ws2 = XLSX.utils.json_to_sheet(summary);
  ws1['!cols'] = Array(24).fill({wch:16});
  XLSX.utils.book_append_sheet(wb, ws1, 'İşlemler');
  XLSX.utils.book_append_sheet(wb, ws2, 'Özet');
  const filename = `TradeJournal_${todayLocal()}.xlsx`;
  if (isNativePlatform()) {
    try {
      const r = await shareFileNative({
        filename, data: XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }), encoding: 'base64', title: 'TradeLog Excel',
      });
      showToast(r === 'shared' ? '✓ Excel paylaşıldı!' : 'Excel paylaşımı iptal edildi');
    } catch (e) {
      console.warn('[excel] paylaşılamadı', e);
      showToast('⚠️ Excel kaydedilemedi: ' + (e && e.message || e), 'err');
    }
    return;
  }
  XLSX.writeFile(wb, filename);
  showToast('✓ Excel indirildi!');
}
