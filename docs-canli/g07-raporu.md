# G-07 — Review'da "plan uyumu" hep %0 (rapor)

Dal: `canli-g07` (taban `origin/main` 1cc803b). Push edilmedi.
Commit'ler: `b781b81` (index.html), `92fb4ec` (sw.js → tradelog-v6), `101c8b2` (tests-canli/).

## Kök neden
`renderReview` içinde plan uyumu `t.planCompliance === true` sayılarak hesaplanıyordu. Bu alanı uygulamada hiçbir yer yazmıyor. Bu yüzden oran her zaman %0'dı ve her dönemde "✗ Plan uyumu düşük" yazıyordu. Analiz ekranında plan uyumu hesabı yok, değişiklik yalnızca Review'da.

## Gerçekte yazılan alanlar
- `planFollowed`: giriş formundaki "✓ PLAN DAHİLİ / ✗ PLANSIZ" seçimi. Değerleri `'yes'`, `'no'` ya da `null`.
- `review.plan`: kapanış değerlendirmesindeki "Planıma ne kadar uydum?" sorusu. Yeni kayıtlarda 1–5 sayı, eski kayıtlarda `'yes'`/`'partial'`/`'no'`.

## Kural ve eşleme
Yalnızca kapalı işlemler (`!t.isOpen`) ve Review'ın mevcut tarih süzgeci kullanılır. Her işlem için bir uyum puanı hesaplanır (`planComplianceScore`):
1. `review.plan` varsa o kullanılır. Mevcut `reviewScore('plan', …)` ile 1–5 puana çevrilir (eski değerler: yes=5, partial=3, no=1), sonra `(puan−1)/4` alınır. Sonuç: 5→1, 4→0.75, 3 ve partial→0.5, 2→0.25, 1 ve no→0, yes→1.
2. `review.plan` yoksa `planFollowed` kullanılır: yes=1, no=0. Savunma amaçlı `'partial'`=0.5 ve `true`/`false` da tanınır.
3. İkisi de yoksa işlem paydaya girmez.

Yüzde, puanların ortalamasının 100 ile çarpılıp yuvarlanmasıyla bulunur. Kapanıştaki değerlendirme, girişteki seçimden önce gelir. Gerekçe: kapanış değerlendirmesi işlemin tamamını kapsar ve daha ayrıntılıdır. Eşik değişmedi (%80 ve üstü "✓ yüksek"). Kayıtlara hiçbir şey yazılmıyor, yalnızca okunuyor.

## CEO'nun göreceği değişiklik
- Net P&L kartının altında artık "Plan uyumu: 67% (3 işlem)" yazıyor. Parantezdeki sayı, hesaba giren işlem sayısı.
- Plan bilgisi olan hiç işlem yoksa "Plan uyumu: veri yok" yazıyor. Dönem Çıkarımları'nda da "– Plan uyumu için veri yok (giriş ya da kapanışta plan uyumu seçilmemiş)." görünüyor.
- Eski kayıtlar da sayılıyor. Bu yüzden geçmiş dönemlerde %0 yerine gerçek oran çıkacak.

## Testler
`tests-canli/plan-uyumu.test.js`, 7 senaryo: eski 3'lü, yeni 1–5, karışık (kayıtların değişmediği de denetleniyor), yalnızca planFollowed (%80 eşiği), hiç veri yok, açık işlemler hariç, 7 gün / tüm zamanlar süzgeci.
- main 1cc803b üzerinde (`APP_DIR=<çıkarılmış main>`): **0 PASS, 7 FAIL**. Hepsinde "0%" ve "✗ düşük" çıktı.
- Düzeltmeden sonra: **7 PASS, 0 FAIL**.
- Mevcut canlı testlerin hepsi yeşil: pnl 24/24, kismi-cikis 14/14, kart-ozet 5/5, tekli-secim 6/6, degerlendirme 7/7, taslak 9/9, tp-sl 6/6, hesap-degistirme 17/17, gorsel-test 13/13 (önbellek: tradelog-v6).
