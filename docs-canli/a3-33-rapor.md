# A3-33 — Canlı: buluttan istemeden silme (risk analizi + düzeltme)

Dal: `canli-a3-33` (origin/main `a721ceb` tabanlı). Push yok, main'e dokunulmadı. Gerçek Firestore'a erişilmedi;
testler sahte Firebase ile (Firebase alan adlarına 0 istek).

| Commit | İçerik |
|---|---|
| `c3b5e83` | tests-canli/ `canli-a3-30-32` dalından alındı (index.html'e dokunmaz) |
| `c38734c` | **A** — harita, işlemler IndexedDB'ye yazıldıktan sonra; yerel yükleme güvenilmezse toplu silme yok (index.html + sw.js `tradelog-v10`) |
| `c3371cf` | **B** — buluttan silme yalnız açıkça silinenler için; toplu silme koruması (yalnız index.html) |
| `4e94755` | tests-canli/a3-33.test.js (13 senaryo) + mock-firebase.js eklemeleri |
| (bu rapor) | docs-canli/a3-33-rapor.md |

**Öneri: A + B birlikte main'e.** A tek başına bilinen tüm silme yollarını kapatır ve en küçük değişikliktir; B,
"haritada var, yerelde yok → buluttan sil" kuralını tümden kaldırdığı için bilinmeyen yollara (ve eski sürümün
bıraktığı bozuk haritalara, bkz. A3-33-12) karşı asıl güvenlik ağıdır. Yalnız biri seçilecekse A (risk düşük, davranış
değişikliği görünmez); ancak A, eski sürümde zaten bozulmuş bir haritayı onarmaz.

## CEO için sade özet

- **Risk gerçekti ve canlıda var (a721ceb).** Uygulama, buluttan gelen işlemi önce "bulutla eşit" listesine (harita,
  anında), sonra cihaza (IndexedDB, birkaç ms – birkaç yüz ms) yazıyordu. Bu aralıkta uygulama kapanırsa bir sonraki
  açılışta işlem "bu cihazda silinmiş" sanılıp **buluttan da siliniyordu** — tüm cihazlardan kaybolur.
- **Patron'un ek gözlemi doğrulandı:** cihazdaki IndexedDB verisi kaybolur ya da açılamazsa (harita localStorage'da
  durduğu sürece) **haritadaki TÜM işlemler buluttan silinir**. Eski sürümde test: 5/5 işlem silindi (A3-33-3/4/5).
  Ek bulgu: depolama dolu olduğunda (yeni işlem cihaza yazılamaz ama buluta gider) bir sonraki açılışta o işlem buluttan
  silinir (A3-33-13).
- **Init yarışı yok:** canlıda bulut bağlantısı `await initStorage()` bittikten sonra başlıyor (`init()` → `cloudInit()`
  en sonda). "İşlemler yüklenmeden ilk sunucu görüntüsü gelir" yolu canlıda oluşmaz (kodla doğrulandı).
- **Düzeltme:** A (harita yalnız cihaza yazma başarılı olunca; yükleme güvenilmezse silme yerine yeniden indirme) +
  B (buluttan yalnız kullanıcının sildiği işlem silinir; 5'ten fazla / yarıdan fazla silmede sorulur).
- **Kontrol:** Firebase konsolundaki belge sayısı ile uygulamadaki işlem sayısı ve eski JSON/Excel yedekleri
  karşılaştırılmalı (aşağıda adım adım). Silinen bulut belgesi, önceden açılmış PITR/yedek yoksa Firebase tarafından
  geri getirilemez; elde JSON yedeği varsa uygulamanın "Yedekten geri yükle" düğmesi hiçbir şeyi silmeden eksikleri ekler.

## 1. Risk analizi — hangi akışta, hangi koşulda silme olur (a721ceb)

Silme tek bir yerde olur: `cloudPush` (~satır 1440-1447) haritada (`tradelog_sync_{uid}`, localStorage) olup bellekteki
`trades` dizisinde olmayan her kimlik için `col.doc(id).delete()` çağırır. Yani **harita ile yerel veri arasında
"haritada var, yerelde yok" tutarsızlığı doğuran her olay buluttan silme demektir.** Açılışta bu tutarsızlık
`cloudSubscribe`'ın "Known version but missing locally → deleted here" dalında işlemi geri yüklememe, ardından ilk
sunucu görüntüsünden sonra `cloudPush` ile silme olarak sonuçlanır.

| # | Akış / koşul | Sonuç (eski) | Test | Olasılık |
|---|---|---|---|---|
| R1 | Buluttan işlem iner (ilk giriş, başka cihazda eklenen/düzenlenen işlem) → harita anında, IndexedDB yazması sürerken uygulama kapanır / sekme kapanır / yenilenir / Android süreci öldürür | Sonraki açılışta inen işlemler buluttan silinir. Aynı anda başka cihazda silinen işlem ise geri yüklenir (A3-33-2'de görüldü) | A3-33-1, A3-33-2 | [Tahmin] düşük ama sıfır değil: pencere = tüm işlem dizisinin (görseller dahil, her seferinde dizinin tamamı) IndexedDB'ye yazılma süresi; az işlemde ms, çok görselli onlarca MB'lık günlükte telefonda yüzlerce ms – saniye. En olası an: uygulamayı açıp hemen son uygulamalardan kaydırıp kapatmak, TWA'da açılır açılmaz başka uygulamaya geçip sistemin süreci öldürmesi, ilk girişten hemen sonra kapatma |
| R2 | IndexedDB kaydı kaybolur ama localStorage (harita) durur, oturum açık | Açılışta haritadaki **tüm** işlemler buluttan silinir | A3-33-3 | [Tahmin] çok düşük: tarayıcıların "site verilerini temizle" akışları genelde ikisini birlikte siler (o durumda harita da gider → silme olmaz). Yalnız IndexedDB'nin silindiği durum (depolama baskısında tahliye, elle IndexedDB silme, bozulma) [Doğrulanamadı — Chrome/Android'in tahliyede localStorage'ı da silip silmediği bu oturumda doğrulanmadı] |
| R3 | IndexedDB açılamaz (`openDB` hatası → `dbLoadTrades` null) | `trades` = `tradelog_v3` (eski anahtar, genelde boş) → haritadaki tüm işlemler buluttan silinir | A3-33-4 | [Tahmin] düşük: bozuk veritabanı, çok düşük disk, WebKit'in bilinen "Connection to Indexed Database server lost" hatası (iOS Safari/PWA), eski Firefox gizli pencere. Not: IndexedDB *okuma* hatası eski kodda yakalanmıyordu → `init()` duruyor, bulut hiç başlamıyordu (kazara güvenli) |
| R4 | Oturum uygulama dışından düşer (token geçersiz, Firebase oturum deposu silinir) + IndexedDB boş + harita durur → aynı hesapla yeniden giriş | Girişte tüm işlemler buluttan silinir | A3-33-5 | [Tahmin] çok düşük; Firebase Auth oturumu da IndexedDB'de tutulduğu için "IndexedDB silindi, localStorage duruyor" durumunda en olası yol budur |
| R5 | Yeni işlem eklendi, cihaza yazma başarısız ("⚠️ Kaydedilemedi" uyarısı; dolu depolama) ama buluta gitti | Sonraki açılışta o işlem buluttan silinir | A3-33-13 | [Tahmin] düşük; yalnız depolaması dolu cihazda. Kullanıcı kırmızı uyarı görür |
| R6 | Eski sürümün bıraktığı tutarsız harita (R1 yarışı bir kez yaşanmış ama silme gönderilememiş) | A ile de silinir; yalnız B geri yükler | A3-33-12 | R1'e bağlı |

**Doğrudan hesap geçişi (çıkış yapmadan A → B; başka sekme/yönlendirme):** canlıda kalıcı Firestore önbelleği ve
`terminate` yok (compat SDK, `enablePersistence` çağrılmıyor) → tradelog-app'teki önbellek/terminate kilitlenmesi canlıda
yok. İncelenen yollar:
- Yoldaki A gönderiminin onayı, `cloud.synced` artık B'nin nesnesi olduğundan A kimliğini **B'nin haritasına** yazabilir.
  Sonuç: B'nin bir sonraki gönderiminde B'de olmayan belgeye silme (etkisiz; veri kaybı yok). B ile bu kimlik açık silme
  sayılmadığı için hiç silme gönderilmez, haritadan temizlenir.
- `cloudDropForeign`, başka hesabın haritasındaki işlemleri görünümden kaldırırken o hesabın haritasından da çıkarır →
  o hesapla dönüşte buluttan yeniden iner, **silinmez** (kod incelemesi; hesap-degistirme S5 yeşil).
- B hesabının haritası dururken yerelde A görünümü varsa (B uygulama dışında düşmüş, sonra başka sekmede A, sonra yine B):
  eski kodda B'nin buluttaki işlemleri silinebilir (R2/R4 ile aynı mekanizma); A'nın "yükleme güvenilmez" koruması bu
  yolu kapsamaz (yükleme başarılıydı), **B kapsar** (açık silme yok → silinmez, geri iner).
- Bu görev kapsamı dışında kalan (silme değil, sızıntı) risk: çıkışsız doğrudan geçişte A'nın henüz gönderilmemiş
  işlemi "hesapsız" sayılıp B'ye yüklenebilir (tradelog-app raporu 2d). Canlıda değiştirilmedi; ayrı karar.

**Bugüne kadar olmuş olabilir mi?** Senkron kodu canlıya 2026-10-31'de (`ac19ec0`) girdi; o tarihten beri R1–R5 mümkün.
[Tahmin] R1 en olası olanı: özellikle iki cihaz (PC + telefon) kullanılıyorsa, telefonda uygulama açılıp PC'de eklenen
işlemler inerken hemen kapatılması. Belirtisi: "başka cihazda eklediğim işlem bir süre sonra her yerden kayboldu" ya da
"telefonu açınca işlemlerim azaldı". Kanıt olarak elimizde kullanıcı verisi yok; olup olmadığı yalnız aşağıdaki
karşılaştırmayla anlaşılır. [Doğrulanamadı]

## 2. CEO kontrol adımları (gerçek veriye dokunmadan, yalnız okuma)

1. **UID'yi bul:** Firebase konsolu → Authentication → Users → kendi e-postanın satırındaki "User UID".
2. **Buluttaki işlem sayısı:** Firebase konsolu → Firestore Database → Data → `users` → `{uid}` → `trades`. Belge
   sayısını say (her belge bir işlem; belge adı işlemin kimliği = oluşturma zaman damgası, ms). Konsolun Query/sorgu
   panelinde sayım varsa kullanılabilir [Doğrulanamadı — konsol arayüzü bu oturumda görülmedi]. Hiçbir belgeyi açıp
   düzenleme/silme yapma.
3. **Uygulamadaki sayı:** Uygulama ana ekranının üstündeki toplam işlem sayısı (ör. "42 (3⏳)"). Telefon ve PC'de ayrı ayrı
   bak; bulut, telefon ve PC sayıları aynı olmalı.
4. **Eski yedeklerle karşılaştır:** Bilgisayardaki/telefondaki eski dosyalar:
   - `tradelog-yedek-YYYY-MM-DD.json` (☁ menüsü → "JSON yedek indir"; ayrıca çıkışta/kısmi çıkış geri almada otomatik
     iniyor): her öğe bir işlem, `id` alanı Firestore belge adıyla aynı.
   - `TradeJournal_YYYY-MM-DD.xlsx` ("↓ EXCEL"): "İşlemler" sayfasındaki satırlar.
   Yedekte olup bugün bulutta/uygulamada olmayan işlem = ya bilerek silindi ya da bu hatayla kayboldu. Kullanıcının
   hatırladığı silmeler çıkarılınca kalan fark kayıp adayıdır.
5. **Geri getirme seçenekleri:**
   - Firestore'da silinen belge, ancak silmeden **önce** açılmış Point-in-Time Recovery (PITR, en çok 7 gün geriye) ya da
     planlı yedek/dışa aktarma varsa geri getirilebilir; bunlar ücretli (Blaze) plan ister, Spark (ücretsiz) planda yok
     [Doğrulanamadı — proje planı ve güncel Firebase koşulları bu oturumda kontrol edilmedi]. Sonradan açılan PITR,
     açılmadan önceki silmeleri geri getirmez.
   - **Pratik yol:** elde bir JSON yedeği varsa uygulamada ☁ menüsü → "Yedekten geri yükle". Bu akış hiçbir şeyi silmez,
     yalnız eksikleri ekler / aynı kimliklileri yedekteki haliyle günceller (onay penceresinde yazıyor) ve buluta gönderir.
     Not: yedekten sonra düzenlenmiş işlemler yedekteki eski hale döner; önce o günkü JSON yedeğini indirip saklamak iyi olur.
   - Cihazın localStorage'ında `tradelog_v3_backup` (ilk 100 işlem, görselsiz, son başarılı yerel kayıttan) bulunabilir;
     yalnız masaüstü tarayıcı geliştirici araçlarıyla okunur. R1'de kaybolan işlemler hiç cihaza yazılmadığı için burada
     olmaz; R2/R3'te işe yarayabilir. [Tahmin]
6. Düzeltme canlıya çıkana kadar [Tahmin] riski azaltan alışkanlık: uygulama açılınca senkron göstergesi "✓ Senkronize"
   olana kadar birkaç saniye beklemeden kapatmamak; düzenli JSON yedeği almak.

## 3. Düzeltme A (`c38734c`) — en küçük güvenli düzeltme

- `dbSaveTrades` artık bekleyen yazmaları sayar (`whenTradesSaved()`; iç yazma `writeTrades`). IndexedDB işlemleri aynı
  depoda başladıkları sırayla biter → son biten yazma son verilen dizidir.
- `cloudSaveSynced`: harita, bekleyen bütün işlem yazmaları bitince ve **son yazma başarılıysa** ve aynı hesap hâlâ
  açıksa yazılır. Başarısızsa yazılmaz: diskteki eski harita + diskteki eski işlemler tutarlı kalır, eksikler sonraki
  açılışta buluttan yeniden iner.
- `cloudSubscribe`: önce `dbSaveTrades`, sonra harita. `cloudPush` sonunda yerel kayıttan sonra harita yeniden yazılır.
- `initStorage`: IndexedDB'den dolu dizi gelmediyse (açılamadı / kayıt yok / boş) `localLoadSuspect`; girişte
  (`cloudLoadSynced`) haritadaki yerelde olmayan kimlikler haritadan çıkarılır → silinmez, yeniden iner.
- `dbLoadTrades`: okuma hatası da yakalanır (eskiden `init()` duruyordu).
- `sw.js`: `tradelog-v10`.

## 4. Düzeltme B (`c3371cf`) — ek güvenlik ağı

- Buluttan silme **yalnız açık silme istekleri** için: `deleteTrade` ve SIFIRLA (`resetAllData`). Canlıda hesap silme
  akışı yok. İstek, sayfa kapanırsa kaybolmasın diye hemen **ek anahtara** yazılır: `tradelog_deleted_{uid}` (`{ "<id>": 1 }`).
  Mevcut anahtarlar/alanlar ve Firestore belge yapısı değişmedi; eski sürümler yeni anahtarı görmez. Anahtar boşalınca silinir.
- Haritada olup yerelde olmayan ama açıkça silinmemiş işlem: açılışta buluttan yeniden indirilir; oturum içinde
  `cloudPush` son anlık görüntüden geri yükler. Hiç silme gönderilmez.
- **Toplu silme koruması:** tek seferde 5'ten fazla ya da (birden çok ise) silme öncesi yerel sayının %50'sinden fazla
  bulut silmesi gerekiyorsa sorulur: "⚠️ N işlem buluttan da silinecek (tüm cihazlardan kaybolur). Devam edilsin mi?"
  İptal → buluttan silinmez, işlemler buluttan geri yüklenir. SIFIRLA'nın kendi onayı yeterli sayılır (ikinci soru yok).
- Çıkışta (`cloudSignOut`) `tradelog_deleted_{uid}` de silinir (harita gibi).

### Davranış değişiklikleri (B; A görünür bir davranış değiştirmez)

| Durum | Eski | Yeni |
|---|---|---|
| Çevrimiçi tek işlem silme | Buluttan silinir | Aynı (A3-33-6) |
| Çevrimdışı silme, sonra uygulama kapatıldı | Sonraki açılışta buluttan silinir | Aynı; istek `tradelog_deleted_{uid}`'de saklı (A3-33-7) |
| Silme onayının hemen ardından (ms içinde, yerel kayıt bitmeden) kapanış | İşlem yerelde kalır, silme kaybolur | Aynı (güvenli yön: geri gelir) |
| Başka cihazda silinen işlem | Açıkken `removed` olayıyla, kapalıyken ilk sunucu görüntüsüyle silinir | Aynı mantık korunur (A3-33-8); yerelde düzenlenmiş (gönderilmemiş) kopya eskisi gibi korunur |
| Haritada var, yerelde yok, açık silme yok (kayıt kaybı) | **Buluttan silinir** | Buluttan yeniden iner (A3-33-1..5, 12, 13) |
| 6+ işlemi 1,2 sn içinde art arda silmek / yarıdan fazlasını silmek | Sorusuz silinir | Bir kez sorulur; İptal → geri yüklenir (A3-33-9/10) |
| SIFIRLA (girişliyken) | Tüm bulut silinir | Aynı, ek soru yok (A3-33-11) |
| Eski sürümde çevrimdışı silinip gönderilmeden yeni sürüme geçilirse | — | O işlemler (istek anahtarı olmadığı için) buluttan geri gelir; kullanıcı tekrar silmeli [Tahmin: nadir] |
| IndexedDB kullanılamıyor | Bulut silinebilir | İşlemler bellekte buluttan görünür, harita güncellenmez, "Kaydedilemedi" uyarıları eskisi gibi |

## 5. Testler

`tests-canli/a3-33.test.js` (13 senaryo; gerçek Chromium IndexedDB işlem iptaliyle; Firebase alan adlarına istek sayılır,
her senaryoda 0). `REV=<sürüm>` ile eski index.html'e karşı koşar. `mock-firebase.js`: başka cihazdan yazma/silme, silme
günlüğü, çevrimdışında silme onayı gelmez (önceki testleri etkilemez).

| Senaryo | a721ceb (eski) | yalnız A (`c38734c`) | A + B (`c3371cf`) |
|---|---|---|---|
| A3-33-1 ilk giriş, IndexedDB yazması bitmeden yenileme | **FAIL** (5/5 buluttan silindi) | PASS | PASS |
| A3-33-2 başka cihazdan gelen işlem, yazma bitmeden kapanış; uzakta silinen geri gelmez | **FAIL** (UZAK silindi, uzakta silinen geri yüklendi) | PASS | PASS |
| A3-33-3 IndexedDB kaydı kayboldu, harita duruyor | **FAIL** (5/5 silindi) | PASS | PASS |
| A3-33-4 IndexedDB açılamıyor | **FAIL** (5/5 silindi) | PASS | PASS |
| A3-33-5 oturum düşmüş + IndexedDB boş + harita → yeniden giriş | **FAIL** (5/5 silindi) | PASS | PASS |
| A3-33-6 açık silme (çevrimiçi) buluttan siliyor | PASS | PASS | PASS |
| A3-33-7 açık silme çevrimdışı + kapanış → sonra siliniyor | PASS | PASS | PASS |
| A3-33-8 başka cihazda silinen bu cihazdan da kalkıyor | PASS | PASS | PASS |
| A3-33-9 toplu silme koruması, İptal | **FAIL** (sorusuz 6 silme) | **FAIL** | PASS |
| A3-33-10 toplu silme koruması, Tamam | **FAIL** (soru yok) | **FAIL** | PASS |
| A3-33-11 SIFIRLA tüm bulutu siliyor, ek soru yok | PASS | PASS | PASS |
| A3-33-12 eski sürümden kalan tutarsız harita (IndexedDB dolu, 1 eksik) | **FAIL** (1 silindi) | **FAIL** (1 silindi) | PASS |
| A3-33-13 düşük depolama: yerel yazma başarısız, buluta gitti | **FAIL** (1 silindi) | PASS | PASS |
| **Toplam** | **4 PASS / 9 FAIL** | **10 PASS / 3 FAIL** | **13 PASS / 0 FAIL** |

Tüm tests-canli, A + B ile iki kez üst üste: degerlendirme 7, hesap-degistirme 17, kart-ozet 5, kismi-cikis 14,
listede-olmayan 6, pnl 24, taslak 9, tekli-secim 6, tp-sl 6, gorsel-test 13 (önbellek `tradelog-v10`), a3-30-32 9,
a3-33 13 → **129/129 PASS, her iki koşuda** (önceki 116 + 13). Yalnız A ile: önceki 116 PASS + a3-33 10/13.

Koşu: `export PATH=/opt/node24/bin:$PATH NODE_PATH=/opt/node-tools/node_modules`; `node tests-canli/<ad>.test.js`;
hesap-degistirme için kökte 8765, gorsel-test için 8766 portunda `python3 -m http.server`.

## 6. Değişmeyenler / kalan riskler

- Firestore kuralları, Auth, App Check, Firestore belge yapısı (`users/{uid}/trades/{id}` → `{data, u}`) değişmedi.
  Yeni olan yalnız ek localStorage anahtarı `tradelog_deleted_{uid}`.
- Çıkışta harita (localStorage) ve yerel görünüm (IndexedDB) atomik değil (tradelog-app raporu §6.1); B ile bu yoldan
  silme çıkmaz, en kötü durumda işlemler yeniden iner ya da hesapsız sayılıp yeni hesaba yüklenebilir (sızıntı riski,
  ayrı karar).
- Çıkışsız doğrudan hesap geçişinde gönderilmemiş A işleminin B'ye yüklenmesi (sızıntı) canlıda değiştirilmedi.
- Toplu silme sorusu arka plandaki gönderim sırasında çıkar (kullanıcı başka ekrandayken de); İptal güvenli yöndür.
