# Aşama 1 — Firebase Denetimi (Kimlik ve Veri)

**Hazırlayan:** Kimlik ve Veri Mühendisi, TradeLog Ofisi
**Tarih:** 2026-12-21
**Kapsam:** `index.html` (3843 satır; Firebase 10.12.2 compat SDK: app, auth, firestore), `sw.js` (27 satır), `.github/workflows/build-apk.yml` (yalnızca giriş akışına etkisi için).
**Yöntem:** Yalnızca statik kod okuması. Firebase'e bağlanılmadı; konsoldaki kurallar, yetkili alan adları, kota kullanımı ve Storage kovasının durumu **görülmedi**.

İşaretler:
- **[Tahmin]**: Sayısal veya davranışsal kestirim. Gerçek veriyle doğrulanmalı.
- **[Doğrulanamadı]**: Konsol erişimi ya da çalışan bir cihaz gerektiriyor. Koddan kanıtlanamıyor.

---

## 0. Yönetici özeti

1. Uygulama **yerel öncelikli** çalışıyor: veri IndexedDB'de duruyor, bulut isteğe bağlı bir köprü. Giriş yapmadan kullanım tam destekleniyor. Bu yapı mağaza yayını için iyi bir temel.
2. Her işlem (trade) ayrı bir Firestore belgesi (`users/{uid}/trades/{tradeId}`). Ancak **ekran görüntüleri base64 olarak belgenin içine gömülüyor**. 1 MiB sınırı "sığmayınca görseli küçült" mantığıyla aşılmıyor, ama bunun bedeli üç şey: sessiz kalite kaybı, **yerel orijinalin de küçültülmüş kopyayla değişmesi** ve yüksek indirme trafiği.
3. Firestore'da **kalıcı önbellek açık değil**. Bu yüzden her açılışta tüm koleksiyon, görsellerle birlikte, sunucudan yeniden iniyor. Ücretsiz (Spark) çıkış kotası tek bir yoğun kullanıcıda bile birkaç haftada dolabilir **[Tahmin]**.
4. **Güvenlik kuralları repoda yok.** İstemcideki `firebaseConfig` herkese açık olduğundan, verinin tek koruması konsoldaki kurallar. Kurallar "test modu"nda kaldıysa tüm kullanıcı verisi okunabilir/yazılabilir durumdadır **[Doğrulanamadı]**.
5. **Hesap silme akışı yok.** Bu, Google Play ve App Store için engelleyici bir eksik. **App Check yok.**
6. Cihazda **hesap değiştirildiğinde önceki hesabın işlemleri yeni hesaba yükleniyor** (veri karışması/gizlilik riski).
7. Yerel uygulamaya (Capacitor) geçişte mevcut popup/redirect girişi WebView'de Google tarafından engellenir. Yerel Google girişi, Apple ile Giriş ve modüler SDK'ya göç birlikte planlanmalı.
8. Görsellerin Firebase Storage'a taşınması güçlü biçimde öneriliyor. Ancak `*.firebasestorage.app` kovaları **Blaze planı gerektiriyor**. Bu bir CEO kararı.

---

## 1. Bulgular (satır numaralarıyla)

### 1.1 SDK yükleme ve başlatma

| # | Bulgu | Kanıt |
|---|---|---|
| B1 | Firebase 10.12.2 **compat** SDK gstatic CDN'den, SRI (`integrity`) olmadan yükleniyor: app, auth, firestore. Storage ve App Check SDK'sı yüklü değil. | `index.html:22-24` |
| B2 | `firebaseConfig` istemcide duruyor (apiKey, authDomain `tradejournal-ae527.firebaseapp.com`, projectId, storageBucket `tradejournal-ae527.firebasestorage.app`, messagingSenderId, appId). API anahtarı **mevcut** (değer bu rapora kopyalanmadı). Bu normaldir: Firebase web anahtarı gizli bir değer değil, proje tanımlayıcısıdır. | `index.html:1131-1138` (anahtar satırı 1132) |
| B3 | SDK yüklenemezse (çevrimdışı açılış) `cloudInit` sessizce çıkıyor, uygulama yerel modda çalışmaya devam ediyor. Bu doğru bir davranış. | `index.html:1208` |
| B4 | `sw.js` başka kökenden gelen istekleri önbelleğe almıyor. Bu yüzden Firebase SDK çevrimdışı açılışta yüklenmez ve bulut kapalı kalır. Tasarım gereği böyle. | `sw.js:2, 20` |
| B5 | `firebase.firestore()` varsayılan ayarlarla başlatılıyor. `enablePersistence()` / `persistentLocalCache` **çağrılmıyor**, yani bellek içi önbellek kullanılıyor. Her açılışta `onSnapshot` tüm koleksiyonu sunucudan baştan okuyor. | `index.html:1212, 1256` (dosyada `enablePersistence` geçmiyor) |
| B6 | App Check başlatılmıyor. | Dosyada `appCheck` geçmiyor |

### 1.2 Giriş akışı

| # | Bulgu | Kanıt |
|---|---|---|
| B7 | Yalnızca Google sağlayıcısı var. Önce **`signInWithPopup`** deneniyor (`prompt: select_account`). `popup-blocked`, `operation-not-supported-in-this-environment` ve `web-storage-unsupported` hatalarında **`signInWithRedirect`** devreye giriyor. | `index.html:1234-1247` |
| B8 | Redirect dönüşü her açılışta `getRedirectResult()` ile alınıyor. Hata durumunda yalnızca konsola yazılıyor, kullanıcıya bildirim gösterilmiyor. | `index.html:1215` |
| B9 | Oturum kalıcılığı için `setPersistence` çağrısı yok, yani varsayılan `LOCAL` (IndexedDB) kullanılıyor. Oturum uygulama kapanınca korunuyor. | `index.html:1211-1216` (dosyada `setPersistence` geçmiyor) |
| B10 | Çıkış: onay penceresi gösteriliyor, ardından `auth.signOut()` çağrılıyor. Yerel veri cihazda kalıyor ("sadece senkronizasyon durur"). `onAuthStateChanged` dinleyiciyi kapatıyor. | `index.html:1249-1252, 1217` |
| B11 | **Giriş yapmadan kullanım (yerel mod) var.** Bulut yalnızca "☁ GİRİŞ" düğmesiyle açılıyor. Uygulama `init()` içinde önce IndexedDB'yi yüklüyor, `cloudInit()` en son çağrılıyor. | `index.html:1129, 1181-1183, 1193-1195, 1773-1789` |
| B12 | Android paketi bir **TWA** (`androidbrowserhelper` `LauncherActivity`). Açılan adres `https://calojemax.github.io/tradejournal/`. TWA Chrome üzerinde çalıştığı için Google'ın "gömülü WebView" engeli (`disallowed_useragent`) **TWA'da beklenmez**. Ancak uygulamanın kökeni (`github.io`) ile `authDomain` (`firebaseapp.com`) farklı. Chrome'un üçüncü taraf depolama bölümlemesi nedeniyle **redirect yedeği** bozulabilir **[Doğrulanamadı — cihazda test gerekli]**. | `build-apk.yml:112, 124-127`; `index.html:1133, 1241` |
| B13 | CI yalnızca `assembleDebug` derliyor. İmzalı release veya AAB üretimi yok. Repoda `/.well-known/assetlinks.json` da yok. Proje sitesi `/tradejournal` alt yolunda olduğu için doğrulama alan adı kökünde yapılmalı. Doğrulama olmazsa TWA adres çubuklu Custom Tab gibi görünür **[Doğrulanamadı]**. | `build-apk.yml:187, 141-148` |
| B14 | Hesap silme işlevi yok. `user.delete()` / `deleteUser` çağrısı bulunmuyor. "Tüm verileri sil" yalnızca işlemleri siliyor; Auth hesabı kalıyor. | `index.html:3291-3302` (dosyada `delete()` yalnızca belge silmede, 1386) |

### 1.3 Firestore veri yapısı ve senkronizasyon

| # | Bulgu | Kanıt |
|---|---|---|
| B15 | Yol: `users/{uid}/trades/{tradeId}`. **Her işlem ayrı belge**, tümü tek belgede değil. `tradeId` = `String(trade.id)` = `Date.now()` (13 haneli sayı). | `index.html:1128, 1171-1173, 1372, 2382` |
| B16 | Belge şeması: `{ data: <işlemin tamamının JSON metni>, u: <updatedAt ms> }`. İşlem alanları **opak bir metin** içinde, Firestore alanı olarak tutulmuyor. Bu yüzden kurallarda alan doğrulaması yapılamıyor ve sunucu tarafında sorgu çalıştırılamıyor. `users/{uid}` üst belgesi hiç yazılmıyor. | `index.html:1379` |
| B17 | Yazma sıklığı: her `saveData()` çağrısı 1,2 sn gecikmeli bir `cloudPush` planlıyor. Push yalnızca hash'i değişmiş işlemleri yazıyor ve aynı anda 4 iş çalıştırıyor. Tek bir alan değişse bile **belgenin tamamı, görsellerle birlikte**, yeniden yazılıyor (`set`, merge yok). | `index.html:3322, 1321-1325, 1371-1383, 1394-1397` |
| B18 | `cloudSyncedKey()` = `tradelog_sync_{uid}` (localStorage). İçinde `tradeId → buluttaki son bilinen sürümün cyrb53 hash'i` eşlemesi tutuluyor. Kirli tespiti `tradeHash(t) !== synced[id]` ile yapılıyor. Silme tespiti şöyle: `synced`'de olup yerelde olmayan kayıt buluttan siliniyor. | `index.html:1142, 1163-1170, 1374, 1384-1390` |
| B19 | Çakışma çözümü: **son yazan kazanır, istemci saatine (`_u = Date.now()`) göre.** Uzak belge geldiğinde yerel kopya kirliyse ve `_u` daha yeniyse yerel kazanıyor, değilse uzak kopya yereli eziyor. Saat kayması olan cihazlarda yanlış kazanan seçilebilir. Alan düzeyinde birleştirme yapılmıyor. | `index.html:1274-1280, 1376` |
| B20 | Uzak silme yalnızca yerel kopya değişmemişse uygulanıyor (`hash === synced`). İlk sunucu anlık görüntüsünde başka cihazdan yapılmış silmeler de yakalanıyor. Mantık özenli kurulmuş. | `index.html:1263-1266, 1291-1303` |
| B21 | **İlk girişte yerelden buluta göç örtük olarak yapılıyor.** `synced` boş olduğu için ilk sunucu anlık görüntüsünden sonra `cloudPush` tüm yerel işlemleri yüklüyor. Aynı `id` her iki tarafta da varsa ve yerel `_u` yoksa uzak kopya kazanıyor. | `index.html:1222, 1278, 1312, 1362, 1374` |
| B22 | **Hesap değiştirme sızıntısı.** Çıkışta yerel `trades` silinmiyor (B10). B hesabıyla girildiğinde `tradelog_sync_{B}` boş geliyor, bu yüzden A hesabının cihazdaki tüm işlemleri B'nin bulutuna yükleniyor ve B'nin işlemleri de yerel listeye karışıyor. | `index.html:1218-1223, 1250-1251, 1371-1383` |
| B23 | Push sırasında `fitTradeForCloud` görselleri **yerinde (in-place) küçültüyor**, ardından `dbSaveTrades(trades)` yerel IndexedDB'yi bu küçük kopyayla eziyor. Yani buluta sığdırmak için yapılan kalite kaybı **yerel orijinali de kalıcı olarak değiştiriyor.** | `index.html:1350-1359, 1377, 1399` |
| B24 | Push'ta önce `t._u = Date.now()` atanıyor. Boyut sınırına takılan işlem atlanıyor (`failed = true`, durum "hata"). Kullanıcıya hangi işlemin buluta gitmediği söylenmiyor. | `index.html:1376-1377, 1400` |
| B25 | "Tüm verileri sil" oturum açıkken bulut verisini de siliyor (uyarı gösteriliyor). Silme, push farkı üzerinden belge belge yapılıyor. | `index.html:3291-3295, 1384-1390` |
| B26 | JSON yedekten geri yükleme `id`'yi doğrulamadan (`t.id != null`) içeri alıyor. Gelen her `id` belge kimliği olarak buluta yazılacağı için kurallarda kimlik deseni doğrulanmalı. | `index.html:1427-1431` |
| B27 | IndexedDB'ye `navigator.storage.persist()` istenmiyor. Tarayıcı depolamayı tahliye ederse ve `tradelog_sync_{uid}` localStorage'da kalırsa, eksik yerel kayıtlar "yerelde silinmiş" sayılıp buluttan da silinebilir (B18 mantığı). Olasılık düşük, çünkü tahliye genelde kökenin tamamını birlikte siler **[Tahmin]**. | `index.html:1283, 1384-1390, 1495-1515` |

### 1.4 Görseller

| # | Bulgu | Kanıt |
|---|---|---|
| B28 | İşlem başına 2 görsel alanı var: `screenshot` (giriş) ve `closeScreenshot` (kapanış). İkisi de **base64 JPEG dataURL**. | `index.html:1354, 2368, 2388` |
| B29 | Yükleme anında sıkıştırma var: kırpıcı en fazla 1280 px, JPEG kalite 0,75. Satır içi kapanış görseli de en fazla 1280 px, 0,75. Ekran yakalama/yapıştırma PNG blob'u aynı giriş yoluna besleniyor. | `index.html:2030-2031, 1617-1627, 2096-2097` |
| B30 | Bulut tarafında ek sınır var: `CLOUD_MAX_BYTES = 950000`. Sığmazsa sırasıyla 1280/0,6 → 1024/0,55 → 800/0,5 → 640/0,45 adımlarıyla küçültülüyor. Görseller **Firestore belgesinin içine gömülüyor** (`data` metni). | `index.html:1147, 1350-1359, 1378-1379` |
| B31 | localStorage'daki küçük yedek görselleri dışarıda bırakıyor (ilk 100 işlem). Bu doğru bir tercih. | `index.html:3310-3316` |

---

## 2. Görsel boyutu ve 1 MiB riski — sayısal hesap

Firestore belge sınırı 1 MiB = 1.048.576 bayt. Kod 950.000 baytı hedefliyor (B30).

| Senaryo | JPEG (ikili) | base64 (×4/3) | 2 görsel + ~2 KB metadata | 950 KB'a sığar mı? |
|---|---|---|---|---|
| Sade grafik, 1280 px, q0,75 **[Tahmin]** | ~120 KB | ~160 KB | ~322 KB | Evet |
| Tipik TradingView ekranı, 1280 px, q0,75 **[Tahmin]** | ~250 KB | ~333 KB | ~668 KB | Evet |
| Yoğun gösterge/heatmap, 1280×1280, q0,75 **[Tahmin]** | ~450 KB | ~600 KB | ~1.202 KB | **Hayır**: 1280/0,6 adımına iniyor (~420–480 KB'a düşer **[Tahmin]**) |
| En kötü durum, son adım 640 px q0,45 **[Tahmin]** | ~50 KB | ~67 KB | ~136 KB | Her zaman sığar |

**Sonuç:** Belge **hiçbir zaman 1 MiB'ı aşmaz** (bu bir başarısızlık riski değil). Asıl riskler başka:
- **Sessiz kalite kaybı.** Yoğun görsellerde 1024/800 px'e kadar iniliyor ve bu küçültme yerel orijinale de yazılıyor (B23).
- **Trafik ve maliyet.** Tüm işlemler tek belgede **değil**, bu yüzden toplam veri belge sınırına takılmıyor. Ancak indirme trafiği şöyle büyüyor (B5, kalıcı önbellek yok):

| Varsayım **[Tahmin]** | Değer |
|---|---|
| İşlem sayısı (1 yıl aktif trader) | 500 |
| Ortalama belge boyutu (yarısında 2, yarısında 1 görsel) | ~500 KB |
| Koleksiyonun toplam boyutu | ~250 MB |
| Her uygulama açılışında inen veri (bellek önbelleği) | **~250 MB** |
| Spark ücretsiz Firestore çıkış kotası | 10 GiB/ay |
| Kotanın dolduğu açılış sayısı | **≈ 40 açılış/ay**, yani **tek kullanıcı** için günde 1–2 açılış |
| Okuma sayısı (açılış başına 500 belge) | Spark 50.000/gün sınırıyla ~100 açılış/gün |
| Depolama (Spark 1 GiB) | Bu profildeki ~4 kullanıcıda dolar |

Not: Kalıcı önbellek açılsa bile, 30 dakikadan uzun kopuk kalan dinleyici için Firestore okumayı yeni sorgu gibi ücretlendirir. Bu yüzden asıl çözüm **görselleri belgeden çıkarmaktır**. Görselsiz bir belge ~2 KB olur ve açılış başına ~1 MB'a iner.

---

## 3. Risk tablosu

| # | Risk | Olasılık | Etki | Öneri | Öncelik |
|---|---|---|---|---|---|
| R1 | Firestore kuralları açık/test modunda (repoda yok) | Orta **[Doğrulanamadı]** | Kritik (tüm kullanıcı verisi okunur/silinir) | Konsoldaki kuralları hemen al. §5.1 taslağını repoya ekleyip CI'dan dağıt. | P0 |
| R2 | Hesap silme yok → Play/App Store reddi | Kesin (yerel yayında) | Yüksek | §6.3 akışını uygula. Uygulama içi silme + web'den silme bağlantısı. | P0 |
| R3 | Hesap değiştirmede veri karışması (B22) | Orta | Yüksek (gizlilik) | uid değişince yerel veriyi ayır (uid başına IndexedDB anahtarı) veya "Bu cihazdaki X işlemi bu hesaba eklensin mi?" onayı sor. | P0 |
| R4 | Her açılışta tüm koleksiyonun inmesi → kota/maliyet (B5, §2) | Yüksek **[Tahmin]** | Yüksek | Kısa vade: kalıcı önbellek. Asıl çözüm: görselleri Storage'a taşı (§7). | P1 |
| R5 | Bulut için küçültülen görselin yerel orijinali ezmesi (B23) | Yüksek (yoğun görsellerde) | Orta (geri dönüşsüz kalite kaybı) | `fitTradeForCloud` bir kopya üzerinde çalışsın. Yerel `trades` değişmesin. | P1 |
| R6 | App Check yok → API anahtarıyla kötüye kullanım, fatura şişirme | Orta | Orta–Yüksek (Blaze'de para) | §5.3 App Check. Ayrıca API anahtarına HTTP referrer/uygulama kısıtı. | P1 |
| R7 | Capacitor WebView'de Google OAuth engeli (`disallowed_useragent`) | Kesin (WebView'de popup/redirect) | Yüksek | `@capacitor-firebase/authentication` ile yerel giriş (§6.1). | P1 (mobil geçişte) |
| R8 | iOS'ta Google girişi var, Apple ile Giriş yok → Kılavuz 4.8 reddi | Yüksek | Yüksek | Apple ile Giriş ekle (§6.1). | P1 (iOS) |
| R9 | TWA'da redirect yedeğinin depolama bölümlemesiyle bozulması (B12) | Düşük–Orta **[Doğrulanamadı]** | Orta | Uygulamayı Firebase Hosting'e veya özel alan adına taşı, `authDomain`'i aynı kökene al. Yoksa yalnızca popup kullan ve cihazda test et. | P2 |
| R10 | İstemci saatine dayalı LWW, saat kaymasında yanlış kazanan (B19) | Düşük | Orta | `u` alanını `serverTimestamp()` ile yaz, sürüm sayacı ekle. | P2 |
| R11 | Boyut sınırına takılıp atlanan işlem kullanıcıya bildirilmiyor (B24) | Düşük | Orta | İşlem adıyla toast göster, "senkronize edilmeyen" rozeti ekle. | P2 |
| R12 | CDN betiklerinde SRI yok (B1) | Düşük | Yüksek (tedarik zinciri) | Modüler SDK'yı paketle (Vite) veya SRI/CSP ekle. | P2 |
| R13 | IndexedDB tahliyesinin bulutta silme olarak yayılması (B27) | Düşük **[Tahmin]** | Yüksek | `navigator.storage.persist()`. Toplu silme algılanırsa (ör. >%20) push'u durdurup kullanıcıya sor. | P2 |
| R14 | Opak `data` metni → kurallarda alan doğrulaması yapılamıyor (B16) | — | Düşük–Orta | Şema v2'de alanları Firestore alanlarına aç (§7). | P3 |

---

## 4. Öneriler (önceliklendirilmiş)

**P0 — mağaza başvurusundan önce zorunlu**
1. Konsoldaki Firestore (ve varsa Storage) kurallarını al. §5.1 taslağını `firestore.rules` olarak repoya koy ve emülatör testleriyle CI'dan dağıt (dağıtım için servis hesabı gerekir, bkz. §8).
2. Hesap silme akışını yap (§6.3): uygulama içi düğme + Play için web üzerinden silme talebi sayfası.
3. Hesap değiştirme sızıntısını kapat (R3). Asgari çözüm: `onAuthStateChanged` içinde önceki uid ile yeni uid farklıysa ve yerelde işlem varsa push'u durdur ve kullanıcıya sor.

**P1**
4. `fitTradeForCloud` derin kopya (`structuredClone(t)`) üzerinde çalışsın. Yerel görseller değişmesin (R5).
5. Kalıcı önbelleği aç (geçici iyileştirme). Compat'ta `firebase.firestore().enablePersistence({synchronizeTabs:true})`, modülerde `persistentLocalCache`.
6. App Check'i kur ve önce yalnızca izle (§5.3). API anahtarını Google Cloud konsolundan kısıtla: web için HTTP referrer `calojemax.github.io/*`, Android/iOS için ayrı anahtarlar ve paket/bundle kısıtı.
7. Görselleri Storage'a taşı (§7). Blaze kararı gerekiyor.
8. Mobil geçiş: modüler SDK + Capacitor yerel giriş + Apple ile Giriş (§6).

**P2**
9. `u` alanını sunucu zamanıyla yaz, push hatalarını işlem bazında göster.
10. Hosting'i Firebase Hosting'e (veya özel alan adına) taşı. `authDomain` aynı köken olur, redirect güvenilir çalışır ve `assetlinks.json` kökten sunulabilir.
11. `navigator.storage.persist()` iste, toplu silmeye karşı sigorta ekle (R13).

**P3**
12. Şema v2: alanları opak metinden çıkarıp gerçek Firestore alanlarına aç. Silmeler için "tombstone" + `u > lastSync` delta senkronizasyonu ekle.

---

## 5. Kural ve yapılandırma taslakları

> Bunlar **taslaktır**. Ayrı dosya olarak oluşturulmadı. Dağıtmadan önce Firebase Emulator Suite ile test edilmeli.

### 5.1 `firestore.rules` taslağı

Bugünkü şemayla (v1: `{data, u}`) ve §7'deki göç sonrası şemayla (v2) uyumlu.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function signedIn()      { return request.auth != null; }
    function isOwner(uid)    { return signedIn() && request.auth.uid == uid; }
    function validTradeId(id){ return id.matches('^[A-Za-z0-9_-]{1,40}$'); }

    // v1: { data: string(JSON), u: int }
    // v2: { data: string(JSON, görselsiz), u: int|timestamp, v: 2, img: map }
    function validTrade() {
      let d = request.resource.data;
      return d.keys().hasOnly(['data', 'u', 'v', 'img'])
          && d.keys().hasAll(['data', 'u'])
          && d.data is string
          && d.data.size() <= 1000000          // v1: görsel gömülü; v2 sonrası 64000'e düşür
          && (d.u is int || d.u is timestamp)
          && (!('v' in d) || (d.v is int && d.v in [1, 2]))
          && (!('img' in d) || (d.img is map && d.img.size() <= 4));
    }

    // Kullanıcı kök belgesi (ileride: şema sürümü, göç bayrağı, tercihler)
    match /users/{uid} {
      allow read, delete: if isOwner(uid);
      allow create, update: if isOwner(uid)
        && request.resource.data.keys().hasOnly(['schema', 'migratedAt', 'updatedAt', 'deleteRequestedAt'])
        && request.resource.size() < 10000;   // [Doğrulanamadı] rules'ta belge boyutu yok; alan bazında sınırla gerekirse

      match /trades/{tradeId} {
        allow read:   if isOwner(uid);
        allow delete: if isOwner(uid);
        allow create, update: if isOwner(uid) && validTradeId(tradeId) && validTrade();
      }
    }

    // Diğer her şey kapalı
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

Notlar:
- `request.resource.size()` Firestore kurallarında yoktur. Yukarıdaki satırı alan bazlı denetimle (`d.schema is int` vb.) değiştirin. Bu satır, test sırasında düzeltilmesi gereken bir hatırlatma olarak bırakıldı.
- Hesap silme için istemcinin kendi belgelerini silebilmesi gerekir. Bunu `allow delete: if isOwner(uid)` sağlıyor.
- İsteğe bağlı olarak e-posta doğrulaması (`request.auth.token.email_verified == true`) eklenebilir. Google ve Apple bunu zaten doğrular.

### 5.2 `storage.rules` taslağı

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {

    function isOwner(uid) { return request.auth != null && request.auth.uid == uid; }

    // users/{uid}/trades/{tradeId}/{entry|close}-{hash}.jpg
    match /users/{uid}/trades/{tradeId}/{fileName} {
      allow read:   if isOwner(uid);
      allow delete: if isOwner(uid);
      allow create: if isOwner(uid)
        && tradeId.matches('^[A-Za-z0-9_-]{1,40}$')
        && fileName.matches('^(entry|close)-[a-f0-9]{8,64}\\.(jpg|webp|png)$')
        && request.resource.size < 3 * 1024 * 1024
        && request.resource.contentType.matches('image/(jpeg|webp|png)');
      // Dosyalar değişmez (immutable): güncelleme yok, yeni içerik = yeni ad
      allow update: if false;
    }

    // Hesap silmede listeleme için (list, rules_version 2 gerektirir)
    match /users/{uid}/{allPaths=**} {
      allow list: if isOwner(uid);
    }

    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
```

### 5.3 App Check önerisi

| Platform | Sağlayıcı | Not |
|---|---|---|
| Web (GitHub Pages / TWA) | **reCAPTCHA Enterprise** (tercih edilen) veya reCAPTCHA v3 | TWA, Chrome içinde web olarak çalışır ve web sağlayıcısını kullanır. Site anahtarı gizli değildir. |
| Android (Capacitor) | **Play Integrity** | Play App Signing SHA-256 parmak izi Firebase Android uygulamasına eklenmeli. |
| iOS (Capacitor) | **App Attest** (iOS 14+), yedek olarak DeviceCheck | Apple Developer'da App Attest yetkisi gerekli. |
| CI/emülatör | Debug sağlayıcısı | Debug token GitHub Secrets'ta tutulur. |

Devreye alma: 1) SDK'yı ekle → 2) konsolda **izleme modunda** 1–2 hafta "doğrulanmış istek" oranını takip et → 3) oran >%95 olunca Firestore ve Storage için **zorunlu kıl** (enforce). Compat SDK'da `firebase-app-check-compat.js` gerekir. Modüler SDK'ya geçince `initializeAppCheck` kullanılır.

---

## 6. Mobil geçiş planı

### 6.1 Yerel giriş: Google + Apple (`@capacitor-firebase/authentication`)

Neden gerekli: Capacitor uygulaması sistem WebView'inde çalışır. Google, gömülü WebView'de OAuth'u `403 disallowed_useragent` ile engeller. `signInWithPopup`/`Redirect` bu yüzden çalışmaz (R7).

Önerilen mimari, **"yerel kimlik + JS SDK oturumu"**:
1. `capacitor.config` içinde `FirebaseAuthentication: { skipNativeAuth: true, providers: ['google.com', 'apple.com'] }` ayarlanır. Yerel katman yalnızca kimlik bilgisini (idToken) alır, oturum JS SDK'da tutulur. Böylece Firestore/Storage JS SDK'sı tek kod yoluyla çalışır.
2. Google: `FirebaseAuthentication.signInWithGoogle()` → `GoogleAuthProvider.credential(result.credential.idToken)` → `signInWithCredential(auth, cred)`.
3. Apple: `FirebaseAuthentication.signInWithApple()` → `new OAuthProvider('apple.com').credential({ idToken, rawNonce })` → `signInWithCredential`. Apple ad/e-postayı **yalnızca ilk girişte** verir. İlk girişte `displayName` kaydedilmeli.
4. Web/TWA'da mevcut popup akışı korunur. Platform seçimi `Capacitor.isNativePlatform()` ile yapılır.
5. Capacitor'da `getAuth()` yerine `initializeAuth(app, { persistence: indexedDBLocalPersistence })` kullanılır. `browserPopupRedirectResolver` yüklenmez; WebView'de takılma ve gereksiz iframe yüklemesini önler.
6. Apple ile Giriş, web için de (Android ve web kullanıcıları dahil) eklenebilir. Bunun için Apple **Services ID**, alan adı doğrulaması ve dönüş URL'si (`https://<authDomain>/__/auth/handler`) gerekir.
7. Aynı e-postayla iki sağlayıcı: Firebase'de "her e-posta için tek hesap" ayarı açıksa `auth/account-exists-with-different-credential` hatası ele alınıp `linkWithCredential` akışı kurulmalı. Apple "e-postamı gizle" seçeneği farklı bir relay e-posta üretir; bu durumda hesaplar otomatik birleşmez.

### 6.2 Compat → modüler SDK göçü

- **Hedef:** Modüler SDK v11 veya güncel kararlı sürüm (ör. 11.x/12.x). Sürüm, göç zamanında kesin bir sürüme sabitlenmeli **[Doğrulanamadı — güncel sürüm göçte seçilecek]**.
- **Yöntem:** Tek HTML'de kalınacaksa gstatic ESM adresleri (`https://www.gstatic.com/firebasejs/<sürüm>/firebase-app.js` vb.) ile `<script type="module">` kullanılabilir. Capacitor zaten bir paketleme adımı gerektirdiği için **Vite ile paketleme** önerilir: tree-shaking ile boyut düşer, SRI/CDN sorunu kalkar ve web ile yerel aynı paketi kullanır.
- **Eşleme:** `firebase.auth()` → `getAuth/initializeAuth`. `db.collection('users').doc(uid).collection('trades')` → `collection(db, 'users', uid, 'trades')`. `.onSnapshot` → `onSnapshot(q, …)`. `.set` → `setDoc`. `.delete` → `deleteDoc`. Firestore başlatma `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })` ile yapılır (B5'i çözer).
- **Sıra:** 1) Davranışı değiştirmeden birebir modüler çeviri (aynı şema). 2) Firestore + Auth emülatörüyle senkronizasyon testleri (B19–B22 senaryoları). 3) App Check ve Storage ekle. 4) Capacitor.
- **Uyumluluk:** Compat ve modüler aynı IndexedDB oturum anahtarını kullanır, mevcut oturumlar korunur **[Tahmin — göç testinde doğrulanmalı]**.

### 6.3 Hesap silme akışı

Mağaza gereksinimleri: Google Play, hesap oluşturulabilen uygulamalarda uygulama içi silme **ve** web üzerinden silme talebi bağlantısı ister. Apple 5.1.1(v) uygulama içinden hesap silmeyi zorunlu kılar. Apple ile Giriş kullanılıyorsa **Apple token iptali** de beklenir.

**İstemci tarafı akış (Spark planında da çalışır):**
1. Uyarı ekranı: "Bulut verisi + hesap silinecek. Önce JSON yedeği indir." (`downloadJsonBackup` hazır, `index.html:1408`).
2. **Yeniden kimlik doğrulama:** `user.delete()` yakın tarihli giriş ister (`auth/requires-recent-login`). Google/Apple ile `reauthenticateWithCredential` veya popup.
3. Apple kullanıcısıysa: yeni bir Apple girişinden `authorizationCode` alınır, ardından **`revokeAccessToken(auth, authorizationCode)`** (modüler JS SDK) veya iOS yerelde `Auth.auth().revokeToken(withAuthorizationCode:)` çağrılır. Firebase iptali kendi tarafında, konsolda tanımlı Apple anahtarıyla yapar. Bu yüzden **kendi sunucumuz zorunlu değildir.** `@capacitor-firebase/authentication` içinde doğrudan iptal yöntemi bulunup bulunmadığı **[Doğrulanamadı]**. Bulunmuyorsa authorizationCode JS SDK'nın `revokeAccessToken`'ına verilir.
4. Storage: `listAll(ref(storage, 'users/{uid}'))` ile dosyalar özyinelemeli listelenip silinir (kurallarda `list` izni gerekir, §5.2).
5. Firestore: `users/{uid}/trades` belgeleri 500'lük `writeBatch` parçalarıyla silinir. Ardından `users/{uid}` silinir.
6. `user.delete()` → yerel `tradelog_sync_{uid}` temizlenir. Yerel işlemleri silme kararı kullanıcıya bırakılır ("Bu cihazdaki kopyayı da sil").
7. Sıra önemli: **önce veri, sonra Auth hesabı.** Auth hesabı önce silinirse kurallar artık sahipliği doğrulayamaz ve veriler sahipsiz kalır.

**Sunucu tarafı (Cloud Function) gerekli mi?**
- **Zorunlu değil.** Yukarıdaki istemci akışı Spark'ta çalışır. Apple iptali için de Firebase'in `revokeAccessToken`'ı yeterlidir.
- **Önerilir:** İstemci yarıda kalırsa (ağ kesilmesi) artık veri kalabilir. Sağlam çözüm, Auth silme tetikleyicisi (`auth.user().onDelete`, 1. nesil) veya "Delete User Data" uzantısıdır. Bunlar silinen kullanıcının `users/{uid}` ağacını ve Storage klasörünü temizler. **Cloud Functions Blaze planı gerektirir.**
- **Web silme talebi (Play):** GitHub Pages'te "Hesabımı sil" sayfası (giriş + aynı akış) yeterlidir. Sunucu gerekmez.
- Storage kullanılacaksa Blaze zaten gerekecek (§7). Bu durumda tetikleyici fonksiyonu da eklemek düşük ek maliyetlidir.

---

## 7. Görselleri Firebase Storage'a taşıma göç planı

**Ön koşul:** Yapılandırmadaki kova `tradejournal-ae527.firebasestorage.app` (`index.html:1135`) yeni biçimde. Firebase'in Ekim 2024 politikasına göre bu biçimdeki varsayılan kovalar **Blaze planı gerektirir**. Kovanın konsolda gerçekten oluşturulup oluşturulmadığı **[Doğrulanamadı]**. Blaze'in ücretsiz kullanım dilimi vardır; bütçe uyarısı şarttır.

**Hedef şema (v2):**
```
users/{uid}/trades/{tradeId} = {
  data: "<görselsiz işlem JSON'u>",          // ~1–3 KB
  u: <serverTimestamp | ms>,
  v: 2,
  img: {
    screenshot:      { path: "users/{uid}/trades/{id}/entry-<sha>.jpg", w, h, bytes, sha256 },
    closeScreenshot: { path: "users/{uid}/trades/{id}/close-<sha>.jpg", w, h, bytes, sha256 }
  }
}
```
Görseller yerelde IndexedDB'de (ayrı bir `images` deposunda) orijinal kalitede tutulmaya devam eder. Bulutta da **orijinal 1280/0,75** saklanır; 950 KB küçültme zinciri kaldırılır.

**Adımlar:**

| Adım | Ne yapılır | Doğrulama | Geri dönüş |
|---|---|---|---|
| 0. Yedek | Kullanıcıya JSON yedek uyarısı göster. Yönetici tarafında Firestore yönetilen dışa aktarım (`gcloud firestore export` → GCS; Blaze gerekir). | Dışa aktarım dosyası mevcut | — |
| 1. Altyapı | Blaze + bütçe uyarısı. Storage kovası, §5.2 kuralları, App Check (izleme). Firestore kurallarına `v`/`img` alanlarını ekle (§5.1 zaten kapsıyor). | Emülatör testleri yeşil | Kural değişikliğini geri al |
| 2. Çift okuma (v2 istemci) | İstemci iki biçimi de okur: `img.*.path` varsa Storage'dan (yerel önbellekle), yoksa `data` içindeki base64'ten. **Henüz yazma biçimi değişmez.** | Eski ve yeni belgeler doğru görüntüleniyor | İstemciyi önceki sürüme al (TWA canlı siteyi açtığı için anında) |
| 3. Yeni yazımlar v2 | Yeni/değişen işlemlerde görsel önce Storage'a yüklenir (`uploadBytes`, `customMetadata.sha256`). Yükleme **tamamlanıp** `getMetadata().size` doğrulandıktan sonra belge `v:2` ile yazılır. Yükleme başarısızsa belge v1 olarak (gömülü) yazılmaya devam eder. | Belge ≤ 64 KB, Storage'da dosya mevcut | Bayrakla v1 yazımına dön. Storage dosyaları zararsız kalır. |
| 4. Tembel göç (mevcut veri) | Her istemci, kendi v1 belgelerini arka planda tek tek taşır: base64 → Blob (bit düzeyinde aynı JPEG, yeniden sıkıştırma yok) → yükle → sha256 karşılaştır → **tek bir `setDoc`** ile `data` içindeki dataURL'i kaldırıp `img` ve `v:2` yaz. Yerel IndexedDB'deki orijinal, adım tamamlanana kadar silinmez. Sıra: önce küçük belgeler; Wi-Fi'de; başarısızlıkta üstel bekleme. | `users/{uid}.schema = 2`, `migratedAt` yazılır. Sayaç: v1 belge sayısı = 0 | Belge v2'ye geçmediyse hiçbir şey kaybolmaz. Geçtiyse adım 6'daki ters betik kullanılır. |
| 5. Gözlem (≥30 gün) | v1 okuma yolu açık kalır. Storage dosyaları **silinmez** (immutable ad). Firestore çıkış ve okuma metrikleri izlenir. | Çıkış trafiği ~%95+ düşmüş olmalı **[Tahmin]** | — |
| 6. Kapanış | v1 okuma kodunu kaldır. Firestore kuralında `data.size() <= 64000` yap. | Kural reddi olmadan 1 hafta | **Ters göç betiği:** Storage'dan indir → base64'e çevir → `data`'ya geri göm → `v:1`. Belge 950 KB'ı aşarsa yalnızca o işlem için eski küçültme zinciri kullanılır. Yerel IndexedDB ve JSON yedekler ikinci emniyet katmanıdır. |

**Bozulmayı önleyen kurallar:**
- Görsel baytları **yeniden kodlanmaz**. Base64 çözümü kayıpsızdır ve sha256 ile doğrulanır.
- Belge güncellemesi yalnızca yükleme doğrulandıktan sonra yapılır. Ara durumda belge v1 olarak tam kalır.
- Dosya adı içerik hash'i içerir. Aynı görsel iki kez yüklense de çakışma veya üzerine yazma olmaz.
- Senkronizasyon hash'i (`cloud.synced`) v2 belgelerde `data` + `img` üzerinden hesaplanmalı. Aksi halde göç sırasında her işlem "kirli" sayılıp yeniden yazılır.
- Eski istemci riski: TWA ve web canlı siteyi ağ öncelikli yüklediği için (`sw.js:18-26`) eski istemci kısa süre yaşar. Yine de `users/{uid}.schema` alanını okuyup "uygulamayı yenile" uyarısı göstermek önerilir.

---

## 8. CEO'dan istenenler

> **Gizli değer istemiyoruz.** Aşağıdakiler ya gizli olmayan tanımlayıcılar ya da kararlardır. Gizli olanlar yalnızca **GitHub Secrets'a hangi adla ekleneceği** belirtilerek listelendi.

**Firebase konsolundan (kopya/ekran görüntüsü):**
1. **Firestore Rules** sekmesindeki mevcut kuralların tam metni ve son yayın tarihi.
2. Storage etkin mi? Etkinse kova adı, konumu ve mevcut **Storage Rules** metni.
3. Authentication → Settings → **Yetkili alan adları** listesi (`calojemax.github.io` var mı?).
4. Etkin oturum açma sağlayıcıları ve "her e-posta için tek hesap" ayarı.
5. Kullanım ve faturalama → son 30 günün Firestore okuma, yazma, depolama ve **ağ çıkışı** değerleri (§2 tahminlerini doğrulamak için). Kayıtlı kullanıcı sayısı.
6. Google Cloud Console → API anahtarının kısıtlamaları var mı? (Yalnızca evet/hayır ve kısıt türü. Anahtar değeri gerekmez.)

**Kararlar:**
7. **Blaze planına geçiş** (Storage ve Cloud Functions için gerekli) ve aylık **bütçe uyarısı eşiği**.
8. Barındırma: GitHub Pages'te kalmak mı, Firebase Hosting veya özel alan adına geçmek mi (R9, TWA doğrulaması)?
9. iOS yayını hedefleniyor mu? (Apple ile Giriş ve App Attest kapsamı buna bağlı.)
10. Hesap silindiğinde yerel cihaz verisinin varsayılan davranışı (sil / sor).

**Gizli olmayan tanımlayıcılar:**
11. Android paket adı onayı: şu an `com.tradelog.app` (`build-apk.yml:93-96`).
12. **SHA-1 ve SHA-256 parmak izleri:** debug anahtarı, upload anahtarı ve **Play App Signing** anahtarı (Play Console → Uygulama bütünlüğü). Firebase Android uygulamasına ve `assetlinks.json`'a girecek.
13. iOS **Bundle ID**, Apple **Team ID**, Sign in with Apple için **Services ID** ve **Key ID** (anahtar dosyasının kendisi Firebase konsoluna yüklenecek, bize gönderilmemeli).
14. Gizlilik politikası URL'si ve hesap silme web sayfası için kullanılacak URL.

**GitHub Secrets'a eklenecekler (değerler yalnızca CEO tarafından girilir):**

| Secret adı | İçerik | Kullanım |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | Upload keystore (base64) | İmzalı AAB (şu an yalnızca debug derleniyor, B13) |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Keystore bilgileri | İmzalama |
| `GOOGLE_SERVICES_JSON_BASE64` | `google-services.json` | Capacitor Android derlemesi |
| `GOOGLE_SERVICE_INFO_PLIST_BASE64` | `GoogleService-Info.plist` | Capacitor iOS derlemesi |
| `FIREBASE_SERVICE_ACCOUNT` | Kurallar/hosting dağıtımı için en az yetkili servis hesabı JSON'u | `firebase deploy --only firestore:rules,storage` CI adımı |
| `APP_STORE_CONNECT_API_KEY_BASE64`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` | App Store Connect API anahtarı | iOS yükleme |
| `APP_CHECK_DEBUG_TOKEN` | App Check debug token | CI/E2E testleri |

Not: Sign in with Apple özel anahtarı (.p8) **GitHub'a değil**, Firebase konsoluna (Authentication → Apple) yüklenir. İleride Cloud Function içinde gerekirse Google Secret Manager'da tutulur. reCAPTCHA site anahtarı ve `firebaseConfig` gizli değildir.

---

## 9. Doğrulanamayanlar listesi

- Konsoldaki Firestore/Storage kuralları, yetkili alan adları, Storage kovasının varlığı, plan türü ve kullanım metrikleri.
- TWA'da popup ve redirect akışının fiilen çalışıp çalışmadığı (cihaz testi gerekli).
- `assetlinks.json`'un `calojemax.github.io` kökünde sunulup sunulmadığı.
- §2'deki tüm görsel boyutu ve trafik rakamları (**[Tahmin]**). Gerçek ortalama, 20–30 örnek işlemin `JSON.stringify(t).length` ölçümüyle doğrulanmalı.
- `@capacitor-firebase/authentication` eklentisinin Apple token iptali yöntemi ve güncel modüler SDK sürüm numarası.
