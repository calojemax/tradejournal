# Aşama 3 — Kart 3.4 (uygulama içi hesap silme) + A3-15 (Firebase'i tembel yükleme)

Dal: `kart34-silme` (`app-store` e3d8278'den). **Push yapılmadı.** `main`, `app-store` ve `docs/BACKLOG.md` değişmedi. Test mühendisinin alanlarına (`.github/workflows`, `tests/android`, `tests/webkit`) dokunulmadı. Firebase konsolunda, kurallarda, App Check'te ve Auth ayarlarında değişiklik yok. **Gerçek Firestore/Auth'a bağlanılmadı.** Testler sahte SDK ile, doğrulamalar Firebase Emulator ile (`demo-tradelog`) yapıldı.

**Sonuç**

| Ölçüt | Durum |
|---|---|
| `CI=1 npm test` | **336/336** yeşil (319 eski/uyarlanmış + 17 yeni); son hâlde **art arda 3 kez** yeşil (§5.1: ara koşularda görülen bir test altyapısı yarışı bulundu ve giderildi) |
| `CI=1 npm run test:prod` | **8/8** yeşil, son hâlde 2 kez art arda (önceki 2 koşu + `--repeat-each=4` ile 32/32 de yeşil) (6 eski/uyarlanmış + 2 yeni) |
| `vite build` | **Uyarı yok** (500 kB uyarısı gerekçeli sınırla kalktı, §1.3) |
| İlk yük JS (girişsiz) | **746 385 → 117 930 B ham; 221 183 → 35 321 B gzip (−84 %)**, §1.2 |
| Emulator (gerçek SDK) | **30/30 kontrol geçti**, §5.3. Bu doğrulama sırasında bir sahipsiz veri hatası bulundu ve düzeltildi |

---

## 1. A3-15: Firebase ilk yükten çıktı

### 1.1 Tasarım
- `src/sync/firebase-sdk.js` artık bir **kapı**. Firebase kodu içermiyor. Dışa aktardıkları: `sdkAvailable`, `loadAuthSdk()` → `firebase-sdk-auth.js` (app + auth, dinamik import), `loadFirestoreSdk()` → `firebase-sdk-firestore.js` (firestore, dinamik import), `hasPersistedSession(apiKey)` (Firebase'i yüklemeden cihazda kayıtlı oturum olup olmadığına bakar). Test derlemesi yine yalnızca bu kapıyı takas ediyor (`tests/helpers/firebase-sdk.fake.js`). K32a-01, kapının ve iki alt modülün adlarının taklitle birebir aynı olduğunu denetliyor.
- **Firestore** yalnızca iki durumda yüklenir: (a) oturum açıldığında (`onAuthStateChanged(user)` → `cloudPrepareCache` → `ensureFirestore`), (b) cihazda önceki oturumun Firestore önbelleği silinmeyi bekliyorsa (`tradelog_fscache_owner` var, oturum yok). Bu, Kart 7a'nın "oturum başka yerden kapandıysa önbelleği sil" davranışı. **Girişsiz kullanıcı Firestore'u hiç indirmez.** Bu, prod testinde ve emülatörde (Z0) ölçüldü.
- **Auth da tembel.** Kayıtlı oturum varsa (IndexedDB `firebaseLocalStorageDb` içinde `firebase:authUser:<apiKey>:[DEFAULT]` anahtarı, localStorage/sessionStorage yedeği ya da yarım kalmış redirect) Auth **hemen** yüklenir. Oturum yoksa ilk boyamadan sonra **tarayıcı boşta kalınca** (`requestIdleCallback`, en geç 3 sn) yüklenir. ☁ GİRİŞ'e dokunmak ya da üstüne gelmek yüklemeyi öne çeker.
  - **Gerekçe:** Auth'u yalnızca tıklamada yüklemek, Google açılır penceresinin kullanıcı hareketinden saniyeler sonra açılmasına yol açardı. Chrome bunu 5 sn tolere ediyor. Safari daha katı, pencereyi engelleyip redirect'e düşebilir **[Doğrulanamadı: Safari'de denenmedi]**. Boşta yükleme Auth'u kritik yoldan çıkarıyor ve tıklandığında Auth çoğunlukla hazır oluyor.
  - Oturum yoklaması yanılırsa sonuç yalnızca gecikme olur, yanlış davranış olmaz. "Oturum yok" deyip oturum çıkarsa Auth boşta yüklenir ve oturum yine açılır. Şüphede (hata, desteklenmeyen API) "var" kabul edilir. Firebase'in veritabanı yoksa yoklama onu **oluşturmaz** (sürüm yükseltmesi iptal edilir).
  - Tıklandığında Auth henüz yüklenmemişse önce ilk oturum durumu beklenir. Kayıtlı oturum çıkarsa açılır pencere açılmaz, menü açılır.
- Parçalar (`vite.config.mjs` → `codeSplitting.groups`): `firebase-app` (@firebase/app, util, component, logger, idb), `firebase-auth`, `firebase-firestore`. `check-dist` şunları denetler: Auth ve Firestore aynı parçada değil, Auth parçası Firestore parçasını statik olarak içe aktarmıyor, ilk yükte (index.html betikleri + statik içe aktarımlarının kapanışı) hiçbir Firebase işareti yok.

**Kart 7a / 3.2a davranışları korundu.** Kalıcı önbellek tek sekme kipinde. Hesap değiştirme ve çıkış temizliği aynı. `includeMetadataChanges` süzgeci ve G-17 fit mantığı değişmedi. Tek teknik fark şu: `onLog` (kalıcılık algılama) artık Firestore parçası yüklendikten **sonra** çağrılıyor. Çünkü `@firebase/logger` kullanıcı işleyicisini yalnızca o an var olan günlükçülere bağlıyor (13.5.1 kaynağı, `setUserLogHandler`). Erken çağrılsaydı ikinci sekmenin "Falling back to memory cache" uyarısı kaçardı. Prod K32a testi bunu gerçek SDK ile doğruluyor.

### 1.2 Boyut (önce / sonra)
Ölçüm: `dist/index.html`'in yüklediği ya da ön-yüklediği betikler ve onların statik içe aktarımları. gzip −9, brotli varsayılan. Betik: karalama alanında `measure.mjs`.

| | Ham | gzip | brotli |
|---|---|---|---|
| **Önce** (app-store e3d8278: giriş + runtime + firebase) | 746 385 B | 221 183 B | 188 849 B |
| **Sonra, ilk yük** (giriş + runtime) | **117 930 B** | **35 321 B** | **30 526 B** |
| Sonra, girişsiz, boşta yüklenen (+ firebase-app + firebase-auth) | 226 067 B | 67 440 B | 59 079 B |
| Sonra, girişli, tamamı (+ firebase-firestore) | 758 863 B | 226 227 B | 194 948 B |
| Hesap silme penceresi (yalnızca açılınca) | 11 472 B | 4 576 B | 4 069 B |

Girişli kullanıcıda toplam +5 KB gzip artış var (parça sınırlarının ek yükü). Ama artık indirme paralel ve kritik yolun dışında. Uygulama, Firebase gelmeden çiziliyor.

### 1.3 Build uyarısı
`firebase-firestore` parçası küçültülmüş hâliyle 532 KB. Bu kod tek bir üst akış modülünden geliyor (`@firebase/firestore/dist/common-*.esm.js`, küçültülmemiş 1,25 MB) ve paketleyici bir modülü bölemiyor. Parça yalnızca girişliyken yükleniyor ve SW ön önbelleğinde. Bu yüzden `build.chunkSizeWarningLimit: 600` yapıldı (gerekçe yorumu `vite.config.mjs`'te). İlk yük bütçesini ayrıca `scripts/check-dist.mjs` koruyor: ilk yük JS ≤ 160 KB ham ve içinde Firebase yok. 600 KB'ı aşan yeni bir parça yine uyarı verir. `xlsx` parçası (487 KB) uyarı sınırının altında kalıyor.

### 1.4 Service worker
Kart 5/8 mekanizması değişmeden yeni parçaları kapsıyor. `BUILD_ASSETS` `assets/` altındaki her dosyayı içeriyor ve `check-dist` bunu denetliyor (dist: 40 girdi). Yeni prod testi şunları gösteriyor: kurulumdan sonra `firebase-app/auth/firestore` ve `account-delete-dialog` önbellekte. **Çevrimdışı ikinci açılışta, kayıtlı oturumla**, Auth ve Firestore SW'den yükleniyor ve kalıcı önbellek açılıyor. Eski çevrimdışı açılış testleri yeşil.

### 1.5 Bilinçli küçük davranış farkları
- İlk ziyarette Auth parçası indirilmeden çevrimdışı olunursa ☁ GİRİŞ artık "Bulut servisi yüklenemedi" yerine G-40 metnini gösteriyor: "⚠️ İnternet bağlantısı yok. Bağlanınca tekrar dene." Bağlantı gelince yükleme yeniden deneniyor. Hata kalıcı değil, prod G-40 testi bunu da doğruluyor.
- Kayıtlı oturum yoklaması "yok" dediğinde Auth en geç ~3 sn içinde yükleniyor. Yoklama yanılırsa oturum bu süre sonunda açılıyor.

## 2. Kart 3.4: Uygulama içi hesap silme

Dosyalar: `src/sync/account-delete.js` (mantık), `src/ui/account-delete-dialog.js` (pencere). İkisi de yalnızca "Hesabımı sil" tıklanınca dinamik import ile yükleniyor. `src/sync/firebase.js` içinde iç yüzey olarak `cloudAccount` ve `accountDeletionPending` var. Menüde `index.html` → `#account-delete-btn` (`.cloud-only`) yer alıyor.

**Akış** (her adımın durum mesajı Türkçe):
1. **Açıklama:** "`<e-posta>` hesabı ve bu hesaba ait bulut verilerin (tüm işlem kayıtları ve görselleri) kalıcı olarak silinir…". Bu cihazdaki N işlem için iki seçenek var: **"girişsiz olarak sakla"** (varsayılan) ya da **"bu cihazdaki kopyayı da sil"**. Altında **JSON yedek** kutusu (varsayılan işaretli) ve **yazılı onay** kutusu bulunuyor ("SİL"; "sil" ve Türkçe klavyesi olmayanlar için "SIL" de kabul). Onay yazılmadan başlat düğmesi etkin olmuyor.
2. Çevrimiçi olmak zorunlu. Son giriş 5 dakikadan eskiyse veri silinmeden **önce** yeniden giriş isteniyor (`reauthenticateWithPopup`, düğmeyle, kullanıcı hareketi içinde) **[Doğrulanamadı: Firebase'in "yakın tarihli giriş" eşiği belgelenmemiş, 5 dk varsayımı]**.
3. `users/{uid}/trades` **sunucudan** listeleniyor (`getDocsFromServer`). Yedek bu listeyle hazırlanıyor: bu cihazdaki işlemler + **yalnızca bulutta olanlar**, mevcut yedek biçiminde. Yerelde yedek paylaşımı iptal edilirse silme başlamıyor. Buraya kadar hiçbir şey değişmiyor.
4. Senkron durduruluyor (abonelik kapanıyor, gönderim duruyor) ve `tradelog_acctdel_{uid}` işareti yazılıyor.
5. Belgeler **`writeBatch` ile 500'lük gruplar** hâlinde siliniyor (Firestore sınırı). Liste boşalana kadar yeniden okunuyor, böylece başka cihazın araya giren yazmaları da siliniyor.
6. `users/{uid}` belgesi varsa siliniyor. Uygulama bu belgeyi yazmıyor. Okuma izni yoksa adım atlanıyor ve günlüğe yazılıyor (K7).
7. Bekleyen yazmalar sunucuya ulaşana kadar bekleniyor (`waitForPendingWrites`). Ardından son bir sunucu listesi alınıyor ve belge kaldıysa Auth **silinmiyor** (§5.3 S5 bulgusu).
8. Sağlayıcı jeton iptali kancası çalışıyor (`revokeProviderTokens`, Apple için yer tutucu). Ardından `deleteUser`. `auth/requires-recent-login` gelirse "Bulut verilerin silindi. Hesabı silmek için… yeniden giriş" mesajı çıkıyor, yeniden girişten sonra `deleteUser` bir kez daha deneniyor.
9. **Yerel temizlik:** `tradelog_sync_{uid}`, `tradelog_fit_{uid}`, işaret ve Firestore kalıcı önbelleği (`terminate` + `clearIndexedDbPersistence`, `tradelog_fscache_owner`) siliniyor. Kullanıcı "da sil" dediyse bu cihazdaki işlemler de siliniyor. Başka hesapların anahtarlarına dokunulmuyor.

**Yarım kalma (ağ kesildi, sekme kapandı)**
- Her adım tekrarlanabilir: zaten silinmiş belgeyi ya da olmayan belgeyi silmek hata vermiyor. Her adımda 20 sn zaman aşımı var.
- İşaret durduğu sürece o hesapta senkron **başlamıyor**, sayfa yenilense de. Gerekçe: bulutta yarı silinmiş liste "başka cihazda silindi" sanılırsa yerel kopya da silinirdi, ya da gönderim silinenleri geri yüklerdi. Menüde "⚠ Hesap silme sürüyor ya da yarım kaldı — senkron durduruldu" görünüyor. Pencere "Hesap silme yarım kaldı" kipinde açılıyor ve iki seçenek sunuyor:
  - **SİLMEYE DEVAM ET** (yine "SİL" yazılması gerekiyor)
  - **VAZGEÇ — SENKRONU SÜRDÜR**: işaret siliniyor, senkron haritası sıfırlanıyor, bulutta silinmiş kayıtlar bu cihazdan **geri yükleniyor**. Yerel kayıp olmuyor.
- Silme başladıktan sonraki hata mesajları şu biçimde: "… Silme yarım kaldı: bu cihazdaki kayıtların duruyor, senkron durduruldu. Bağlantı gelince TEKRAR DENE ile kaldığı yerden sürer."
- Kalan risk: sekme 7. ile 8. adım arasında kapanırsa (belgeler silinmiş, Auth duruyor) işaret kalıyor. Kullanıcı tekrar açınca devam edebiliyor. Auth silinip yerel temizlik yarım kalırsa oturum zaten yok, yalnızca bayat yerel anahtarlar kalıyor. Bunlar başka hesaba veri sızdırmıyor, çünkü `cloudDropForeign` mevcut kuralıyla bayat haritaları "başka hesabın" sayıyor **[Tahmin: kod okuması]**.

**Apple ile Giriş (Aşama 5, yer tutucu):** `src/sync/auth-provider.js` → `revokeProviderTokens(user, auth, sdk)`. Bugün Apple sağlayıcılı bir hesapta yalnızca günlüğe yazıyor (böyle bir hesap bugün oluşamıyor). Aşama 5'te yapılacaklar:
- Sağlayıcıya, yeniden girişte Apple `authorizationCode` döndüren bir yöntem eklenir ve `sdk.revokeAccessToken(auth, code)` çağrılır (firebase/auth 13.5.1 bunu dışa aktarıyor, parçaya henüz alınmadı).
- İptal başarısız olursa silme durdurulur.
- Yerel kabukta kodu `@capacitor-firebase/authentication` vermeli **[Doğrulanamadı]**.
- Yerel giriş bağlanınca `nativeProvider.reauthenticate` da aynı şekilde `reauthenticateWithCredential` ile doldurulur. Bugün yerelde yeniden giriş "web sitesindeki Hesabımı sil sayfasını kullan" mesajıyla reddediliyor. Yerel uygulamada giriş zaten henüz yok.

## 3. Kural 1 notu: CEO'nun hesabına etkisi

- Bu dal canlı siteyi, `main`'i ve mevcut TWA'yı **değiştirmiyor**. Özellik yalnızca bu dal yayına alınırsa var olur.
- Silme **yalnızca CEO bilerek tetiklerse** çalışır. Kendiliğinden ya da yan etkiyle çalışan bir yol yok. "Tüm verileri SIFIRLA", "Çıkış yap" ve senkron akışları değişmedi.
- **Yanlışlıkla tetiklenmeye karşı önlemler:**
  1. Düğme menünün en altında, küçük ve soluk ("🗑 Hesabımı sil…"), yalnızca girişliyken görünüyor.
  2. Pencere önce neyin silineceğini açıklıyor.
  3. **"SİL" yazılmadan** başlat düğmesi etkin olmuyor (devre dışı düğmeye zorla tıklama da başlatmıyor, HS-04).
  4. Son giriş eskiyse Google ile yeniden giriş isteniyor.
  5. Varsayılanlar güvenli tarafta: JSON yedek işaretli, yerel kopya korunuyor.
  6. Web sayfasının bağlantısı (`?hesap-sil=1`) yalnızca pencereyi açıyor, hiçbir adımı başlatmıyor (HS-09).
  7. Başlamadan önceki her iptal hiçbir şeyi değiştirmiyor (HS-04: bulut, Auth, localStorage, işlemler, durum aynı).
- Senkron sırasında araya giren bir silme denemesi CEO'nun öteki cihazlarını etkilemez. Silme tamamlanmadıkça veri yerinde kalır. Tamamlanırsa öteki cihazlardaki **yerel** kopyalar, o cihazlar bir sonraki açılışta oturumu kapalı bulduğunda girişsiz olarak kalır.
- **Veri anahtarları geriye dönük uyumlu.** Tek yeni anahtar `tradelog_acctdel_{uid}`, yalnızca silme sırasında var. Mevcut anahtarlar ve belge biçimi aynı.

## 4. Web silme sayfası (Play)

`hesap-silme.html` kökte duruyor ve `vite.config.mjs` → `ROOT_COPIES` ile `dist/` köküne aynen kopyalanıyor. Betik ve dış bağlantı içermiyor (`check-dist` ve HS-11 denetliyor). İçerik:
- **Web üzerinden silme** (uygulama gerekmez): "Hesabımı sil sayfasını aç" → `./?hesap-sil=1` → web uygulaması açılır → Google ile giriş → uygulamadaki aynı silme penceresi, aynı akış.
- Uygulama içinden silmenin yolu.
- **Silinen veriler:** Auth hesabı, bulut işlem kayıtları ve kayıt içindeki görseller.
- **Kalan veriler:** cihazdaki yerel kopya (kullanıcının seçimi), Google'ın sistem yedekleri (Google'ın politikasına bağlı süre).
- Silme anında yapılır, bekleme süresi yoktur.
- "Giriş yapamıyorsan" bölümü: mağaza sayfasındaki geliştirici e-postasına yazma.

**Play kuralına uyum:** Asama 1 raporuna göre Play şunları istiyor: uygulamayı kaldırmış kullanıcının yeniden yüklemeden silme başlatabileceği bir web bağlantısı (Veri güvenliği formuna girilir), uygulama/geliştirici adının anılması, adımların açıkça yazılması, silinen ve saklanan veri türleri ile saklama süresi. **"Giriş yapıp aynı akışı tetikleme"** yolu, kullanıcının kendi kendine ve hemen silebildiği tam çözüm. Talimat + e-posta bölümü de hesabına erişemeyenler için talep yolu. İkisi birlikte Play metninin iki kabul edilen biçimini (web üzerinden silme ya da silme talebi) karşılıyor **[Doğrulanamadı: Play Console Yardım makalesi bu oturumdan okunamadı (support.google.com ağ izni yok); asama1-magaza-kurallari.md §4 ile aynı kısıt]**.

**CEO'ya yapılacaklar (Aşama 4):**
1. Sayfanın herkese açık bir adreste yayınlanması gerekiyor. Mağaza uygulamasının web sürümü nerede yayınlanacaksa orada (ör. `…/hesap-silme.html`). Canlı site `main` dalı, kural 1 gereği CEO onayı olmadan değişmez.
2. Sayfadaki uygulama/geliştirici adı mağaza kaydıyla aynı yapılmalı.
3. "Giriş yapamıyorsan" yolu için bir **elle silme süreci** gerekiyor. Gerçek projede kullanıcı silme işlemini yalnızca CEO yapabilir (kural 2: mühendisler gerçek veriye dokunmaz). Önerilen süreç: Firebase konsolu → Authentication → kullanıcıyı sil, Firestore → `users/{uid}` ağacını sil. İsteğe bağlı olarak Blaze + "Delete User Data" uzantısı (K6).

## 5. Testler

### 5.1 Sahte bulut (CI)
Yeni dosya: `tests/regression/hesap-silme.spec.mjs`, 17 test.

| Test | Kapsam |
|---|---|
| HS-01 | Düğme yalnızca girişliyken görünür; konsoldan çağrılsa bile girişsiz pencere açılmaz |
| HS-02 | Tam akış: yedek iner (biçim aynı), A'nın 3 belgesi tek toplu yazmayla silinir, Auth silinir; `tradelog_sync/fit/acctdel_{A}` ve `fscache_owner` yok, Firestore önbelleği boş. **B'nin belgeleri ve anahtarları aynen duruyor.** Yerel kopya girişsiz kalıyor, yenilemede buluta yeniden gönderim yok, konsol hatası yok |
| HS-03 | "Bu cihazdaki kopyayı da sil" + yedeksiz + küçük harf "sil" |
| HS-04 | **İptal her adımda hiçbir şey değiştirmez:** açıklama İPTAL, yanlış metinler (`SILL`, `S İ L`, `DELETE`…), devre dışı düğmeye zorla tıklama, arka plan, yeniden giriş İPTAL, açılır pencere kapatıldı. Önce/sonra anlık görüntüsü aynı, yedek inmedi, senkron sürüyor |
| HS-05 / 05b | `auth/requires-recent-login`: belgeler silinir, yeniden giriş istenir, sonra Auth silinir. Yeniden giriş iptal edilirse yarım kaldı mesajı çıkar, TEKRAR DENE ile tamamlanır |
| HS-06 | Eski giriş → veri silinmeden önce yeniden giriş; başka Google hesabı seçilirse `auth/user-mismatch` reddi, veri dokunulmadan kalır |
| HS-07 | 1203 belge → toplu yazmalar **500 + 500 + 203** (taklit 500'ü aşan toplu yazmayı reddediyor, gerçek sınır) |
| HS-08 | Toplu yazma ağ hatası → yarım kaldı; yenilemede senkron başlamaz, yerel kopya korunur, başka cihazın yeni yazdığı belge inmez; çevrimdışı başlatılamaz; devamda yedek **yalnızca bulutta olan işlemi de** içerir; tamamlanır |
| HS-08b | Onay gelmiyor → 20 sn zaman aşımı; bekleyen toplu yazma sonra uygulanır; VAZGEÇ: bulut bu cihazdan geri yüklenir, yerel kayıp yok, senkron ok |
| HS-09 | `?hesap-sil=1` / `#hesap-sil`: girişsizken giriş ister, girişten sonra yalnızca pencereyi açar |
| HS-10 / 10b | `users/{uid}` varsa silinir (B'ninki kalır); okuma izni yoksa atlanır ve silme tamamlanır |
| HS-11 | `hesap-silme.html` dist'te, betiksiz, bağlantı uygulamadaki pencereyi açar |
| LZ-01…03 | Girişsiz: Firestore yüklenmez, Auth bir kez yüklenir; kayıtlı oturum: ikisi de yüklenir ve senkron tamamlanır; önceki oturumun önbelleği: Firestore yüklenip önbellek silinir |

Uyarlanan testler (kontroller zayıflamadı): K32a-01 (kapı + iki alt modülün ad eşliği; `firebase/…`'ı kapı dışında hiçbir kaynak içe aktarmıyor), K32a-02 (Auth boşta yüklendiği için `expect.poll`).

Sahte SDK'ya eklenenler (`tests/helpers/cloud-fake.js`):
- `deleteUser` (son giriş 5 dk'dan eskiyse `requires-recent-login`), `reauthenticateWithPopup/Credential` (`user-mismatch` dahil), kullanıcıda `metadata.lastSignInTime`
- `writeBatch` (500 sınırı), `getDocsFromServer`, `getDocFromServer`, `waitForPendingWrites`, `users/{uid}` kök belgesi
- Hata enjeksiyonları ve yükleme sayaçları (`sdkLoads`)

**Koşular ve bulunan test altyapısı yarışı:** `CI=1 npm test` ilk 7 koşudan 3'ünde birer kez Kart 7a'nın `onbellek.spec.mjs` testlerinden biri (A2-18-1, A2-18-2, A2-18-7; her seferinde farklısı) başarısız oldu. Başka hiçbir yerde hata görülmedi. Hata yalnızca tam takımda çıkıyordu, tek başına çoklu tekrarda çıkmıyordu.
- **Neden** (A2-18-1 hatasından çıkarıldı: durum `ok`, 0 işlem): `openApp` yardımcısı uygulamayı bir kez açıp, uygulama hâlâ çalışırken `localStorage.clear()` ile depoyu tohumluyordu. Firebase artık tembel yüklendiği için ilk açılışın bulut işi (senkron haritası, Firestore önbelleği) `waitReady`'den sonra da sürüyor. Bu yazmalar temizlikten **sonra** gelince tohum bozuluyordu: bayat senkron haritası + boş IndexedDB, mevcut "bu cihazda silinmiş" kuralıyla işlemlerin görünümden kalkmasına yol açıyordu.
- Bu bir uygulama davranış değişikliği değil. Aynı durum gerçek kullanımda yalnızca IndexedDB tahliyesiyle oluşur: denetimdeki R13/B27, önceden bilinen bir risk.
- **Düzeltme** (`tests/helpers/app.mjs`): tohumlama, uygulamanın çalışmadığı aynı origin'li bir sayfada (`manifest.json`, `location.replace` ile, geçmişe girdi eklemeden) yapılıyor. `eski-surum.mjs` zaten böyle yapıyordu.
- Düzeltmeden sonra: **3 tam koşu art arda 336/336**, prod 2 koşu 8/8, build uyarısız.

### 5.2 Prod yoklaması (gerçek SDK, ağ kapalı)
- Uyarlanan: `expectRealSdk` artık Auth'u bekliyor ve Firestore parçasının yalnızca oturumla yüklendiğini Resource Timing ile denetliyor. Kalıcı oturum tohumu `seedFakeSession` yardımcısına alındı. K32a artık tohumlanmış oturumla koşuyor, çünkü Firestore girişsiz yüklenmiyor. G-40 testine "çevrimdışı yükleme hatasından sonra bağlantı gelince yeniden deneme" eklendi.
- Yeni: **A3-15 girişsiz açılış** (sunucunun index.html'inde Firebase betiği yok, Firestore istenmiyor, `cloud.db` null, dış istek 0) ve **A3-15 çevrimdışı ikinci açılış, kayıtlı oturumla** (yeni parçalar SW önbelleğinde, Auth + Firestore SW'den, kalıcı önbellek açılıyor).

### 5.3 Firebase Emulator (gerçek modüler SDK 13.5.1)
Ortam ve betikler 3.2a ile aynı düzende, karalama alanında. Depoya alınmadılar, CI'da yoklar:
- `emu34/run.mjs`, `emu34/auth-emu.js`, `emu34/fs-emu.js`, `emu34/vite.emu.mjs`
- firebase-tools 14.27.0, Firestore Emulator 1.19.8, Auth Emulator, `demo-tradelog`

Bu dalın üretim derlemesinde yalnızca iki alt modül (`firebase-sdk-auth.js`, `firebase-sdk-firestore.js`) emülatöre bağlanan sarmalayıcılarla takas edildi. Uygulama koduna dokunulmadı. Kurallar emülatöre REST ile yüklendi. Varsayılan olarak denetim raporu §5.1 taslağının sahiplik kısmı kullanıldı (`users/{uid}` ve `trades` sahibine açık). Emülatör dışı her istek kesildi. Yeniden giriş, açılır pencere yerine aynı Google kimlik jetonuyla `reauthenticateWithCredential` üzerinden yapıldı. Sonuç: **30/30 kontrol geçti** (+2 bilgi satırı), son kod üzerinde.

| # | Senaryo | Sonuç |
|---|---|---|
| Z0 | Girişsiz açılış / giriş / yenileme | Girişsiz: `firebase-app,firebase-auth` yüklendi, **Firestore istenmedi**, `cloud.db` null. Girişte Firestore yüklendi, ilk senkron ok, kalıcı önbellek açıldı. Yenilemede kayıtlı oturumla hemen açıldı. Konsol hatası ve dış istek yok |
| S1 | Tam akış: A (yerel 2 + bulut 3 = 5), B (1 belge), ikisinde de `users/{uid}` | Yedek 5 işlem. A'nın 5 belgesi ve `users/{A}` silindi; B'nin belgesi ve `users/{B}` duruyor. **Auth: A silindi (gerçek `deleteUser`), B duruyor.** Yerel A anahtarları ve `fscache_owner` silindi, `tradelog_sync_{B}` duruyor. Firestore önbelleğinde belge kalmadı. Yerel 5 işlem girişsiz duruyor, yenilemede bulut A boş kalıyor. Konsol hatası ve dış istek yok |
| S2 | 1203 belge, "bu cihazdaki kopyayı da sil" | Hepsi silindi (500'lük `writeBatch`, gerçek sınır aşılmadı), Auth silindi, yerel IndexedDB boş |
| S3 | Kurallar yalnızca `trades`'e izin veriyor | `users/{uid}` okunamadı ve atlandı; trades + Auth silindi |
| S4 | **Kurallar silmeyi reddediyor** (K7 riski) | "Sunucu silme izni vermedi (permission-denied)… yarım kaldı". **Auth silinmedi**, belgeler duruyor. VAZGEÇ → senkron ok, veri yerinde |
| S5 | Yazma kanalı kesildi (toplu yazma sunucuya ulaşmıyor) | 20 sn → yarım kaldı, işaret yazıldı, Auth duruyor. Yenileme: oturum açık, durum `deleting`, senkron başlamadı, yerel 3 işlem duruyor. Bağlantı gelince devam: belgeler + Auth silindi, işaret kalktı, yerel kopya duruyor |
| S6 | `reauthenticateWithCredential` | Çalışıyor. `deleteUser`'ın `requires-recent-login` üretmesi emülatörde **denenmedi** (oturum yaşı ileri alınamıyor) **[Doğrulanamadı]**. Bu yol sahte bulutta HS-05/05b/06 ile kapsandı |

**Emülatörde bulunan ve düzeltilen hata (S5, ilk koşu):** Kesinti sırasında gönderilemeyen toplu silme, Firestore'un kalıcı kuyruğunda kaldı. Devam turunda `getDocsFromServer` sonucu, Firestore'un yerel bekleyen yazmaları sunucu sonucunun üstüne uygulaması yüzünden **boş göründü**. Sunucuda 3 belge durduğu hâlde akış `deleteUser`'a geçti ve Auth silindi. Sahipsiz veri kaldı ve bu veri artık kurallarla silinemezdi. Düzeltme: her listeden önce ve Auth silinmeden önce `waitForPendingWrites` (zaman aşımlı) ve son bir sunucu denetimi (§2 adım 7). İkinci koşuda S5 geçti. Sahte SDK bu "bekleyen yazma örtüsünü" taklit etmiyor. Bu yüzden bu senaryo yalnızca emülatörde kapsanıyor (§7).

## 6. K7: Firestore kuralları bilinmiyor

Üretim kuralları okunmadı (CEO'dan bekleniyor, K7). Silme akışı istemciden şunları ister:
- `users/{uid}/trades` üzerinde **list** (`getDocsFromServer`) ve **delete**
- `users/{uid}` üzerinde **get** (izin yoksa atlanır) ve **delete** (yalnızca belge varsa)

Kurallar silmeye izin vermiyorsa ne olur (emülatör S4): ilk toplu yazma `permission-denied` alır, Auth **silinmez**, veri yerinde kalır, kullanıcı anlaşılır bir mesaj görür ve VAZGEÇ ile senkrona dönebilir. Yani yanlış kural **veri kaybı ya da sahipsiz veri üretmez**, yalnızca silmeyi engeller. Ancak bu durumda mağaza gereksinimi karşılanmaz. Kural metni geldiğinde emülatörde S1–S5 o kurallarla koşulmalı. Gerekirse kural önerisi kural 4 notuyla CEO'ya sunulur (denetim raporu §5.1: `allow read, delete: if isOwner(uid)`).

## 7. Riskler ve açık noktalar

1. **Test altyapısı yarışı** (§5.1) `openApp` değişikliğiyle giderildi: düzeltmeden sonra 3/3 tam koşu yeşil. Az sayıda koşuya dayanıyor. Test mühendisi CI'da `onbellek.spec.mjs`'i izlemeli. Diğer yardımcılarda (uygulama açıkken depoyu temizleyen) aynı desen yok, tarandı.
2. **Bekleyen yazma örtüsü** yalnızca emülatörde test edildi (sahte SDK taklit etmiyor). Firebase sürüm yükseltmelerinde emülatör S5 yeniden koşulmalı.
3. Safari/iOS'ta Auth boşta yüklenmeden ☁ GİRİŞ'e çok hızlı basılırsa açılır pencere engellenebilir ve redirect'e düşülür **[Doğrulanamadı]**. Yeniden giriş yalnızca popup ile yapılıyor. Engellenirse "Açılır pencere engellendi…" mesajı çıkıyor.
4. "Yakın tarihli giriş" eşiği 5 dk varsayımı **[Doğrulanamadı]**. Eşik farklıysa akış yine doğru (requires-recent-login yolu), yalnızca yeniden giriş veriden sonra istenir.
5. Görseller bugün işlem kaydının içinde (Firestore). Storage'a taşınırsa (`asama3-storage-plani.md`) silme akışına `listAll` + `deleteObject` adımı eklenmeli (denetim raporu §6.3 adım 4).
6. Yarım kalmış silmeyi sunucu tarafında temizleyen bir işlev (Auth silme tetikleyicisi / "Delete User Data" uzantısı) yok, Blaze gerektiriyor (K6). İstemci akışı yarım kalmayı işaretle yönetiyor.
7. Emülatör betikleri depoda değil. 3.2a §7.4'teki gibi, gerekirse ayrı kartta `tests/emulator/` olarak alınabilir.
8. Web silme sayfasının Play metnine uygunluğu birincil kaynaktan okunamadı (§4).
