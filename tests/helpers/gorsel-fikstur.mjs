// A2-31 (Kart 12) — Tipik "trading ekran görüntüsü" fikstürleri: canvas ile çizilmiş mum grafikleri, ızgara,
// fiyat/zaman eksenleri ve küçük yazılar. Gerçek ekran görüntüsü depoya konmaz (telif/kişisel veri yok);
// her fikstür sabit tohumlu sözde-rastgele sayılarla her koşuda aynı pikselleri üretir.
//
// Kullanım (Playwright): const png = await page.evaluate(drawFixture, 'tv-koyu');  → data:image/png;base64,...
// Ölçüm aracı (tests/tools/gorsel-olcum.mjs) ve testler (tests/regression/gorsel-sikistirma.spec.mjs) aynı kodu kullanır.

/** Fikstür adları → boyut ve kısa açıklama (rapor tablosu için). */
export const FIXTURES = {
  'tv-koyu':  { w: 2560, h: 1440, label: 'TradingView koyu tema, 2560×1440 (QHD masaüstü), mumlar + hacim + 11 px eksen yazıları' },
  'tv-acik':  { w: 1920, h: 1080, label: 'Açık tema, 1920×1080, mum + RSI + MACD panelleri, 10 px yazılar' },
  'mobil':    { w: 1080, h: 2400, label: 'Telefon ekranı (dikey) 1080×2400, üstte grafik, altta yoğun emir defteri metni' },
  'yogun':    { w: 2560, h: 1600, label: 'Footprint/ısı haritası 2560×1600, her hücrede 9 px sayı (en kötü durum)' },
  'kucuk':    { w: 800,  h: 500,  label: 'Küçük kırpılmış grafik 800×500 (büyütülmemeli)' },
};

/**
 * Tarayıcıda çalışır (page.evaluate ile gönderilir; dış değişken kullanmaz).
 * @param {string} kind FIXTURES anahtarı
 * @returns {string} PNG data URL
 */
export function drawFixture(kind) {
  const SIZES = { 'tv-koyu': [2560, 1440], 'tv-acik': [1920, 1080], mobil: [1080, 2400], yogun: [2560, 1600], kucuk: [800, 500] };
  const [W, H] = SIZES[kind];
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let s = 20261223; const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const dark = kind !== 'tv-acik';
  const BG = dark ? '#131722' : '#ffffff', GRID = dark ? '#1f2433' : '#eef0f3', TXT = dark ? '#b2b5be' : '#131722';
  const UP = '#26a69a', DN = '#ef5350';
  const font = px => `${px}px sans-serif`;

  function candles(x0, y0, w, h, n, opts = {}) {
    g.fillStyle = BG; g.fillRect(x0, y0, w, h);
    g.strokeStyle = GRID; g.lineWidth = 1;
    for (let x = x0; x < x0 + w; x += 80) { g.beginPath(); g.moveTo(x + 0.5, y0); g.lineTo(x + 0.5, y0 + h); g.stroke(); }
    for (let y = y0; y < y0 + h; y += 60) { g.beginPath(); g.moveTo(x0, y + 0.5); g.lineTo(x0 + w, y + 0.5); g.stroke(); }
    const axisW = 70, plotW = w - axisW, cw = plotW / n;
    let p = 100, lo = Infinity, hi = -Infinity; const bars = [];
    for (let i = 0; i < n; i++) {
      const o = p, cl = p + (rnd() - 0.48) * 3, hh = Math.max(o, cl) + rnd() * 1.5, ll = Math.min(o, cl) - rnd() * 1.5;
      bars.push([o, hh, ll, cl, rnd()]); p = cl; lo = Math.min(lo, ll); hi = Math.max(hi, hh);
    }
    const volH = opts.volume ? h * 0.18 : 0, ph = h - volH - 24;
    const Y = v => y0 + 8 + (hi - v) / (hi - lo) * (ph - 16);
    bars.forEach(([o, hh, ll, cl, v], i) => {
      const x = x0 + i * cw + cw / 2, col = cl >= o ? UP : DN;
      g.strokeStyle = col; g.beginPath(); g.moveTo(x, Y(hh)); g.lineTo(x, Y(ll)); g.stroke();
      g.fillStyle = col; const t = Y(Math.max(o, cl)), b = Y(Math.min(o, cl));
      g.fillRect(x - cw * 0.35, t, cw * 0.7, Math.max(1, b - t));
      if (volH) { g.globalAlpha = 0.5; g.fillRect(x - cw * 0.35, y0 + h - 24 - v * volH, cw * 0.7, v * volH); g.globalAlpha = 1; }
    });
    // fiyat ekseni ve etiketler
    g.fillStyle = BG; g.fillRect(x0 + plotW, y0, axisW, h);
    g.fillStyle = TXT; g.font = font(opts.px || 11); g.textBaseline = 'middle';
    for (let k = 0; k <= 12; k++) { const v = lo + (hi - lo) * k / 12; g.fillText(v.toFixed(2), x0 + plotW + 6, Y(v)); }
    // zaman ekseni
    g.textBaseline = 'alphabetic';
    for (let i = 0; i < n; i += Math.ceil(n / 14)) g.fillText(`${String(9 + (i % 15)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`, x0 + i * cw, y0 + h - 6);
    // yatay seviyeler (SL/TP/giriş) ve etiketleri
    [[lo + (hi - lo) * 0.3, DN, 'SL 98.42'], [lo + (hi - lo) * 0.55, '#2962ff', 'Giriş 101.15'], [lo + (hi - lo) * 0.85, UP, 'TP 104.80']].forEach(([v, col, t]) => {
      g.strokeStyle = col; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x0 + plotW, Y(v)); g.stroke(); g.setLineDash([]);
      g.fillStyle = col; g.fillRect(x0 + plotW, Y(v) - 9, axisW, 18); g.fillStyle = '#fff'; g.fillText(t, x0 + plotW + 3, Y(v) + 4);
    });
    // sol üst bilgi satırı (küçük yazı)
    g.fillStyle = TXT; g.font = font(opts.px || 11);
    g.fillText('BTCUSDT · 15 · BINANCE   O 101.23  H 101.88  L 100.97  C 101.45  +0.22 (+0.21%)   Vol 12.34K', x0 + 8, y0 + 16);
    return { Y, lo, hi };
  }

  function lineIndicator(x0, y0, w, h, n, label) {
    g.fillStyle = BG; g.fillRect(x0, y0, w, h); g.strokeStyle = GRID; g.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    g.strokeStyle = '#7e57c2'; g.lineWidth = 1.5; g.beginPath();
    let v = 50; for (let i = 0; i < n; i++) { v = Math.min(90, Math.max(10, v + (rnd() - 0.5) * 10)); const x = x0 + i * (w - 70) / n, y = y0 + h - v / 100 * h; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.lineWidth = 1;
    g.fillStyle = TXT; g.font = font(10); g.fillText(label, x0 + 6, y0 + 14);
    [30, 50, 70].forEach(k => g.fillText(String(k), x0 + w - 60, y0 + h - k / 100 * h + 4));
  }
  function histIndicator(x0, y0, w, h, n, label) {
    g.fillStyle = BG; g.fillRect(x0, y0, w, h); g.strokeStyle = GRID; g.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    const mid = y0 + h / 2, bw = (w - 70) / n; let v = 0;
    for (let i = 0; i < n; i++) { v += (rnd() - 0.5) * 0.4; v *= 0.95; g.fillStyle = v >= 0 ? UP : DN; g.fillRect(x0 + i * bw, mid, bw * 0.7, -v * h * 0.8); }
    g.fillStyle = TXT; g.font = font(10); g.fillText(label, x0 + 6, y0 + 14);
    g.fillText('0.0000', x0 + w - 60, mid + 4);
  }

  g.fillStyle = BG; g.fillRect(0, 0, W, H);
  if (kind === 'tv-koyu') {
    // üst araç çubuğu + sol çizim araçları
    g.fillStyle = '#1e222d'; g.fillRect(0, 0, W, 38); g.fillRect(0, 38, 48, H - 38);
    g.fillStyle = TXT; g.font = font(13);
    ['BTCUSDT', '1m', '5m', '15m', '1h', '4h', 'D', 'Göstergeler', 'Uyarı', 'Tekrar oynat'].forEach((t, i) => g.fillText(t, 70 + i * 110, 25));
    for (let i = 0; i < 18; i++) { g.strokeStyle = '#787b86'; g.strokeRect(14, 56 + i * 44, 20, 20); }
    candles(48, 38, W - 48 - 300, H - 38, 180, { volume: true, px: 11 });
    // sağ panel: izleme listesi (küçük yazılar)
    g.fillStyle = '#1e222d'; g.fillRect(W - 300, 38, 300, H - 38); g.font = font(12);
    for (let i = 0; i < 40; i++) {
      const up = rnd() > 0.5; g.fillStyle = TXT; g.fillText(['BTCUSDT', 'ETHUSDT', 'XAUUSD', 'NAS100', 'EURUSD', 'SOLUSDT', 'US30', 'XRPUSDT'][i % 8], W - 290, 70 + i * 30);
      g.fillText((1000 + rnd() * 90000).toFixed(2), W - 170, 70 + i * 30);
      g.fillStyle = up ? UP : DN; g.fillText((up ? '+' : '-') + (rnd() * 3).toFixed(2) + '%', W - 70, 70 + i * 30);
    }
  } else if (kind === 'tv-acik') {
    g.fillStyle = '#f0f3fa'; g.fillRect(0, 0, W, 34); g.fillStyle = TXT; g.font = font(12);
    ['XAUUSD', '5m', 'Göstergeler', 'Şablonlar', 'Kaydet'].forEach((t, i) => g.fillText(t, 20 + i * 120, 22));
    candles(0, 34, W, 640, 160, { px: 10 });
    lineIndicator(0, 674, W, 190, 160, 'RSI 14 close  54.32');
    histIndicator(0, 864, W, 216, 160, 'MACD 12 26 close 9  0.0123  -0.0045  0.0168');
  } else if (kind === 'mobil') {
    g.fillStyle = '#1e222d'; g.fillRect(0, 0, W, 90); g.fillStyle = TXT; g.font = font(30);
    g.fillText('09:41', 40, 58); g.fillText('BTC/USDT  64,231.50  +1.24%', 220, 58);
    candles(0, 90, W, 1000, 70, { volume: true, px: 22 });
    g.font = font(26);
    for (let i = 0; i < 38; i++) {
      const y = 1140 + i * 33, ask = i < 19; g.fillStyle = ask ? DN : UP;
      g.globalAlpha = 0.18; g.fillRect(W - rnd() * 500, y - 24, 500, 30); g.globalAlpha = 1;
      g.fillText((64231.5 + (19 - i) * 0.5).toFixed(2), 30, y);
      g.fillStyle = TXT; g.fillText((rnd() * 4).toFixed(4), 420, y); g.fillText((rnd() * 250000).toFixed(0), 760, y);
    }
  } else if (kind === 'yogun') {
    const cw = 64, ch = 20; g.font = font(9); g.textBaseline = 'middle';
    for (let x = 0; x < W - 80; x += cw) for (let y = 0; y < H; y += ch) {
      const v = rnd(); g.fillStyle = `hsl(${(1 - v) * 240},70%,${20 + v * 35}%)`; g.fillRect(x, y, cw - 1, ch - 1);
      g.fillStyle = '#fff'; g.fillText(`${Math.floor(rnd() * 999)}x${Math.floor(rnd() * 999)}`, x + 4, y + ch / 2);
    }
    g.fillStyle = '#000'; g.fillRect(W - 80, 0, 80, H); g.fillStyle = '#ddd';
    for (let y = 0; y < H; y += ch) g.fillText((20000 + y / ch * 0.25).toFixed(2), W - 74, y + ch / 2);
  } else if (kind === 'kucuk') {
    candles(0, 0, W, H, 60, { px: 11 });
  }
  return c.toDataURL('image/png');
}
