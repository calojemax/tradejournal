# A3-30 / A3-31 / A3-32 — canlı TradeLog düzeltmeleri (CEO onaylı kapsam)

Dal: `canli-a3-30-32` (taban origin/main e5b8f34). Push yapılmadı. Davranış tradelog-app main 965854f'teki
aynı üç düzeltmeyle birebir (referans: `docs/raporlar/a3-29-port.md`, `tests/regression/listede-olmayan.spec.mjs` a/b/c).

## Commit'ler
- `7aea4bd` tests-canli/ canli-a3-29 dalından alındı (index.html'e dokunmaz).
- `77f030a` **kod commit'i (main'e önerilen)**: index.html + sw.js.
- `11dfbca` yeni canlı testi `tests-canli/a3-30-32.test.js`.
- (bu rapor ayrı commit)

## Ne değişti (index.html, +29/−6 satır; sw.js 1 satır)
- **A3-30** `updateAnalytics` "Strateji Başarısı": `strategies` dizisi sayılır; dizi yoksa ya da boşsa eski tekil
  `strategy`. Bir işlemde aynı değer bir kez sayılır. Strateji adı `esc()` ile basılır (artık kullanıcı metni
  "Diğer (…)" de burada görünür). Yalnız görüntü; veri değişmez.
- **A3-31** `resetForm` ikiye ayrıldı: `resetForm` (yeni işlem taslağı anahtarını siler — eskisi gibi, yalnız düzenleme
  dışında) + taslağa dokunmayan `resetFormFields`. `editTrade` `flushDraft()` → `removeDraftBanner()` sonrasında
  `resetFormFields()` çağırır: önceki işlemin duygu/kalite/plan/strateji/hata/görsel vb. değerleri kalmaz.
- **A3-32** `selectEmptyTimeframe()`: zamanı boş/olmayan eski işlemde `f-tf`'ye geçici (`data-temp="1"`)
  "— (kayıtta yok)" seçeneği eklenip seçilir. `doSaveTrade` düzenlemede zaman `''` ise kayıttaki değeri aynen bırakır
  (alan yoksa eklenmez). Kullanıcı bir zaman seçerse yazılır. Geçici seçenek `clearTempOptions` ile kalkar; seçiliyse
  varsayılan H1'e döner (yeni işlem H1 ile başlar).
- **sw.js** `tradelog-v8` → `tradelog-v9`.
- Veri yapısı: alan silme/yeniden adlandırma yok; localStorage anahtarları aynı (`tradelog_v3`, `tradelog_draft`,
  `tradelog_edit_draft_{id}` …).

## Testler
Yeni `tests-canli/a3-30-32.test.js` (9 senaryo; Firebase alan adlarına istek sayılıyor, 0 şart):
a-strateji (dizi, eski strategy, boş dizi + strategy, açık işlem sayılmaz, aynı değer bir kez; veri değişmez) ·
b-gecis (A → iptalsiz B; B'ye A'nın değerleri yazılmaz) · b-iptal · b-taslak (A'daki yarım değişiklik A'nın düzenleme
taslağında kalır, B'ye geçmez) · c-zaman (alan yok → eklenmez, '' → '' kalır, H4 seçilince yazılır, kayıt sonrası
form H1 ve geçici yok) · c-sonra-dolu (önceki işlemin H4'ü yazılmaz) · c-taslak (zamansız işlemin düzenleme taslağı
yeniden açılınca geri gelir, zaman yine eklenmez) · yeni-taslak (yeni işlem taslağı düzenleme açılışında
silinmez/değişmez, iptal sonrası geri yüklenip kaydedilir) · yeni-sonra (zamansız düzenlemeden sonra yeni işlem H1).

Eski sürüme (e5b8f34) karşı (`APP_DIR=<git show e5b8f34:index.html>`): **7 FAIL / 2 PASS** (b-iptal ve yeni-taslak
eski sürümde de doğruydu; bozulmama korumaları).

Tüm tests-canli iki kez üst üste: degerlendirme 7, hesap-degistirme 17, kart-ozet 5, kismi-cikis 14,
listede-olmayan 6, pnl 24, taslak 9, tekli-secim 6, tp-sl 6, gorsel-test 13 (önbellek tradelog-v9), a3-30-32 9 →
**116/116 PASS, her iki koşuda** (önceki 107 + 9).

Uyumluluk (tradelog-app, dal `uyum-a3-30-32`, worktree): `tests/regression/uyumluluk-a3-30-32.spec.mjs` canlı
77f030a fikstürüyle — (a)(b)(c) aynı düzenleme iki uygulamada birebir aynı kaydı yazar (A3-29'daki kasıtlı fark (c)
artık yok), Strateji Başarısı satırları aynı; gidiş-dönüş (tradelog-app → canlı → tradelog-app) değerler ve
tradelog_lists / tradelog_settings aynen. Aynı spec e5b8f34 fikstürüne karşı 2/2 başarısız.

## Riskler / notlar
- Zaman alanı formda kalıcı varsayılana dönmez: bilinen bir zamanla kaydedilen işlemden sonra yeni işlem o zamanla
  başlar (değişmeyen eski davranış; yalnız geçici seçenek seçiliyse H1'e döner).
- "— (kayıtta yok)" seçeneği düzenleme boyunca listede kalır; kullanıcı başka zaman seçip geri dönebilir — o zaman
  kayıttaki değer korunur (bilinçli).
- Analiz kartında eski işlemler artık "Diğer (…)" / "Fibonacci (…)" ayrıntılı adlarıyla ayrı satır olarak görünür
  (tradelog-app ile aynı); kullanıcı açısından görünüm değişikliği.
- `editTrade` artık formu sıfırlıyor: yeni işlem taslağı önce `flushDraft` ile yazılıyor, `resetFormFields` taslak
  anahtarlarına dokunmuyor (taslak 9/9 ve a3-30-32 taslak senaryoları yeşil). Düzenleme sırasında seçilmiş ama
  kaydedilmemiş görsel artık bir sonraki düzenlemeye taşınmaz (doğru davranış).
- Service worker v9: cihazlar bir sonraki çevrimiçi açılışta yeni sürümü alır.
