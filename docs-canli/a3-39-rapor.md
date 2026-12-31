# A3-39 — Canlı: disiplin uyarıları yanlış işlemlere bakıyor (düzeltme)

Dal: `canli-a3-39` (origin/main `cb91cdf` tabanlı). Push yok, main'e dokunulmadı. Veri/anahtar değişikliği yok;
gerçek Firebase yok (testler sahte veriyle).

| Commit | İçerik |
|---|---|
| `ae83e31` | tests-canli/ `canli-a3-33` dalından alındı (index.html'e dokunmaz) |
| `41fb7d9` | **KOD — main'e önerilen:** disiplin uyarıları düzeltmesi (yalnız `index.html` + `sw.js` `tradelog-v10` → `tradelog-v11`) |
| `8c21333` | tests-canli/a3-39.test.js (10 senaryo) |
| (bu rapor) | docs-canli/a3-39-rapor.md |

## CEO için sade özet

- `trades` dizisi **en yeni başta** tutulur (kayıt `unshift`; buluttan geri yükleme de yeniyi üste koyar). Disiplin
  uyarıları ise dizinin **sonuna** bakıyordu:
  1. "Son 3 trade kazanç" → `filter(!isOpen).slice(-3)` = **en eski** 3 kapalı işlem. Eski kazançlar varsa, son
     işlemler kayıp olsa bile uyarı çıkıyordu; son 3 işlem gerçekten kazançken çıkmıyordu.
  2. "İntikam" → `filter(!isOpen).slice(-1)[0]` = **en eski** kapalı işlem → pratikte hiç çıkmıyordu.
  3. "Bugün" `toISOString().slice(0,10)` = **UTC**; Türkiye'de 00:00–03:00 arası önceki gün sayılıyordu
     (overtrading ve "bugün N kayıp" sayımı yanlış gün).
- Düzeltme yalnız hangi işlemlere bakıldığını değiştirir. **Metinler, eşikler (≥3 işlem, son 3 kazanç, < 2 saat,
  ≥2 kayıp) ve intikam süre kuralı aynı.**

## Değişiklik (index.html)

- `localYmd(d)`: yerel takvime göre `YYYY-MM-DD`. "Bugün" artık bununla.
- Formun tarih varsayılanları da yerel gün: `f-date` (yeni işlem), `f-exit-date` (kapalı kaydet), `cf-date` (tam
  kapat), `pc-date` (kısmi çıkış). Neden: kayıttaki `date` alanı formdan gelir ve eskiden de UTC günüyle
  dolduruluyordu; yalnız "bugün"ü yerel yapmak, gece 00:30'da eklenen işlemin "bugün" sayılmaması demekti.
  Böylece karşılaştırma aynı takvimde (yeni uygulama G-09 ile aynı). Kademe (`ap-date`), yedek/Excel dosya adları
  uyarılarla ilgisiz olduğu için değiştirilmedi. Saklanan biçim aynı; mevcut kayıtlara dokunulmaz.
- `closedNewestFirst(list)`: kapalı işlemler, **en yeni kapanan başta**, dizi sırasından bağımsız.

### Sıralama kuralı (iki uygulamada aynı)

Kayıtlarda gerçekte bulunan alanlar (koddan doğrulandı: `closeTrade`, kısmi çıkış, form kaydı, Excel içe aktarma):
`exitDate` = yalnız **gün** (`YYYY-MM-DD`); kapanış saati ya da kapanış anı damgası **hiçbir akışta yazılmıyor**.
`exitTime` yalnız çok eski kayıtlarda (`YYYY-MM-DD…`). `time` formda boş (`''`) yazılır; saat yalnız eski kayıtlarda.
`id` = oluşturma anı (`Date.now()`, ms). (`createdAt` da var ama oluşturma anı, kapanış değil; `id` ile aynı bilgi.)

1. Kapanış günü: `exitDate`, yoksa `exitTime`'ın gün kısmı, o da yoksa giriş günü `date`. Geç gün önce.
2. Aynı kapanış gününde giriş anı `date + time`. **Saat boşsa o günün 00:00'ı** (saatli kayıtların gerisinde);
   geçersiz tarih en eski.
3. Yine eşitse `id` büyük olan önce → saat boş kayıtlar aynı gün içinde **oluşturulma sırasına** göre.
4. Hepsi eşitse dizideki sıra (önde olan daha yeni).

"Son 3" = bu sıranın ilk 3'ü; "son kapanan" = ilki. İntikam süresi önceki gibi son kapananın **giriş** tarih+saatinden
hesaplanır (kural değişmedi; saat boş kayıtta 00:00 sayıldığı için çoğu yeni kayıtta yalnız gece 00:00–02:00 arası
tetiklenebilir — bu mevcut kuralın sonucu, ayrı karar konusu).

## Testler

`tests-canli/a3-39.test.js` — sabit saat (`page.clock`, 2026-12-21 10:00 İstanbul; gece senaryoları 2026-12-22 00:30),
saat dilimi `Europe/Istanbul`. `REV=cb91cdf node tests-canli/a3-39.test.js` eski sürüme karşı koşar.

| Senaryo | cb91cdf (eski) | 41fb7d9 (yeni) |
|---|---|---|
| A3-39-1 eski kazançlar + yeni 3 kayıp (sıralı dizi): seri çıkmaz | **FAIL** (seri çıkıyor) | PASS |
| A3-39-2 aynı veri, ters dizi | PASS (ters dizide eski kod tesadüfen doğru) | PASS |
| A3-39-3 eski kayıplar + yeni 3 kazanç (sıralı): seri çıkar | **FAIL** | PASS |
| A3-39-4 aynı veri, karışık ve ters dizi | **FAIL** | PASS |
| A3-39-5 intikam: son kapanan kayıp, 1 saat önce | **FAIL** (çıkmıyor) | PASS |
| A3-39-6 son kapanan kazanç (kayıp dizide sonda): intikam yok; 2 saat sınırı (07:30 yok / 08:01 var) | **FAIL** | PASS |
| A3-39-7 saat boş, aynı gün: sıra id'den (4 dizilim) | **FAIL** | PASS |
| A3-39-8 gece 00:30: dünün 3 işlemi sayılmaz; form yerel günü yazar; eklenen sayılır | **FAIL** | PASS |
| A3-39-9 gece 00:30: kapanış/kısmi çıkış tarih varsayılanı yerel gün | **FAIL** | PASS |
| A3-39-10 kontrol: metinler/eşikler aynı (bugün 3 işlem + 2 kayıp) | PASS | PASS |
| **Toplam** | **2 PASS / 8 FAIL** | **10 PASS / 0 FAIL** |

Tüm tests-canli, yeni kodla **iki kez üst üste**: degerlendirme 7, hesap-degistirme 17, kart-ozet 5, kismi-cikis 14,
listede-olmayan 6, pnl 24, taslak 9, tekli-secim 6, tp-sl 6, gorsel-test 13 (önbellek `tradelog-v11`), a3-30-32 9,
a3-33 13, a3-39 10 → **139/139 PASS, her iki koşuda** (önceki 129 + 10).

Koşu: `export PATH=/opt/node24/bin:$PATH NODE_PATH=/opt/node-tools/node_modules`; `node tests-canli/<ad>.test.js`;
hesap-degistirme için kökte 8765, gorsel-test için 8766 portunda `python3 -m http.server`.

## Değişmeyenler

- Uyarı metinleri, eşikler, intikam süre kuralı; `tradelog_settings` (uyarı ayarları canlıda bu uyarıları etkilemez).
- Kayıt biçimi, localStorage/IndexedDB anahtarları, Firestore belge yapısı.
- Yeni uygulama (tradelog-app `a3-39` dalı) aynı sıralama kuralını `src/features/discipline/kapanis-sirasi.js` ile
  uygular; "bugün" orada zaten yerel (G-09).
