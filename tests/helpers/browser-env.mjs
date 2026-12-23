// A2-33 (Kart A2-12): Linux'ta Chromium dosya yollarını süreç yerel ayarıyla (LC_ALL > LC_CTYPE > LANG)
// çözer. Yerel ayar C/POSIX iken (ör. LANG boş bir konteyner) ASCII dışı karakterli bir yolu
// (`/tmp/tl-ğ-…/a.png`) çeviremez; setInputFiles hata vermeden HİÇBİR dosya seçmez, change olayı
// tetiklenmez, kırpma modalı açılmaz. Uygulama hatası değil (uygulama yalnızca File nesnesini
// FileReader ile okur). Tarayıcıya UTF-8 yerel ayarı verilir; tests/regression/turkce-yol.spec bunu korur.
const utf8Locale = /utf-?8/i.test(process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || '');
export const browserEnv = process.platform === 'linux' && !utf8Locale ? { ...process.env, LC_ALL: 'C.UTF-8' } : undefined;
