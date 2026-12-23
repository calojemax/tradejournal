# Aşama 2 · Kart 7a (A2-18) — Firestore kalıcı önbellek + artımlı senkron

Dal: `kart7a-onbellek` (app-store'dan). Push yapılmadı. Gerçek Firebase projesine hiçbir istek gitmedi:
testler sahte bulutla (tests/helpers/cloud-fake.js), SDK doğrulaması yerel Firestore Emulator'la
(`demo-tradelog` projesi, 127.0.0.1:8080) yapıldı.

## 1. Özet

- Firestore **kalıcı önbelleği açıldı**: compat API'nin belgelenmiş yolu `firebase.firestore().enablePersistence()`,
  **tek sekme kipinde** (`synchronizeTabs` verilmedi; gerekçe §2.2).
- Kalıcı önbellekle birlikte açığa çıkan **gerçek bir hata önlendi**: `onSnapshot({includeMetadataChanges:false})`
  ile, önbellekten ilk anlık görüntü geldikten sonra sunucuda değişiklik yoksa sunucu teyidi **hiç teslim
  edilmiyor**. Uygulama `cloud.initialSynced`'i true yapamıyor, gönderim (push) ve "başka cihazda silinen"
  tespiti hiç çalışmıyordu. Emulator'la kanıtlandı (§4, H2). Mevcut S4 testi de (hesap-degistirme) bu durumda
  kırılıyor. Düzeltme: `includeMetadataChanges:true`. Yalnızca meta değişikliği taşıyan anlık görüntüler,
  ilk sunucu teyidi dışında, eskisi gibi yok sayılıyor.
- **Hesaplar arası önbellek sızıntısına karşı**: önbelleğin sahibi `tradelog_fscache_owner` anahtarında tutuluyor.
  Çıkışta, oturum başka yerden kapandığında ve başka hesapla girişte `terminate()` + `clearPersistence()` ile
  önbellek siliniyor ve Firestore yeniden açılıyor. Başka hesapla girişte abonelik ancak silme bittikten sonra açılıyor.
- Ölçüm (sahte bulut, 20 görselli belge): ikinci açılışta sunucudan okunan belge **20 → 0**. Bir belge değiştiyse **1**.
  **Önemli sınır:** Emulator ikinci açılışta yine tüm baytları gönderdi (§4). Üretimdeki bayt tasarrufu ve
  30 dakika kuralı **[Doğrulanamadı]**.
- `PORT=4231 CI=1 npm test`: **116/116 yeşil, 3 kez üst üste** (109 eski + 7 yeni).

## 2. Seçenekler ve seçilen yol

| Seçenek | Durum (firebase 10.12.2, kaynak: `node_modules`) | Karar |
|---|---|---|
| (a) compat `enablePersistence({synchronizeTabs:true})` | Çalışıyor, compat türlerinde belgeli (`firebase/compat/index.d.ts` "Attempts to enable persistent storage…"). Her açılışta konsola şu uyarıyı basıyor: `enableMultiTabIndexedDbPersistence() will be deprecated in the future, you can use FirestoreSettings.cache instead.` (`@firebase/firestore/dist/index.esm2017.js`). Kaldırılmış değil; "ileride" kaldırılacak. | Kalıcılık evet. Çok sekme kipi **hayır** (§2.2). |
| (a′) compat `enablePersistence()` (tek sekme) | Aynı yol. Uyarı `enableIndexedDbPersistence() will be deprecated in the future…`. İkinci sekmede `failed-precondition` ile reddediyor ve örnek bellek kipinde kullanılabilir kalıyor (d.ts: "the firestore instance will remain usable"). | **SEÇİLDİ** |
| (b) compat + `settings({localCache: persistentLocalCache(...)})` | Teknik olarak çalışabilir: compat `settings()` ayarları `_delegate._setSettings`'e geçiriyor, `FirestoreSettingsImpl` de `localCache` alanını okuyor. Ama compat `Settings` türünde `localCache` alanı **yok**, yani belgelenmemiş. Ayrıca `firebase/firestore` modüler paketinin ayrıca içe aktarılması ve iki paketin aynı örneği paylaşması gerekiyor. | Hayır (belgesiz yol) |
| (c) Yalnızca senkron modülünü modüler API'ye geçirmek | `initializeFirestore(app,{localCache: persistentLocalCache(...)})` resmi yol. Ancak firebase.js'in tamamını (auth dahil, compat ile aynı app) taşımayı gerektiriyor. Daha büyük bir değişiklik; zaten ayrı bir kart olarak planlı (Aşama 1 denetimi §Modüler). | Hayır (bu kart için büyük) |

**Gerekçe:** (a′) en küçük değişiklik. Tek satırlık bir çağrı ve belgeli bir API. Geri almak da kolay:
`cloudOpenDb()` içindeki `enablePersistence` çağrısını kaldırmak yeter. Önbellek dosyası kalırsa zararsızdır, çıkışta zaten silinir.
Kullanımdan kalkma uyarısı yalnızca konsolda görünüyor. Kalıcı çözüm modüler geçiş kartında
`persistentLocalCache` olacak.

Resmi dokümanlar (firebase.google.com) bu ortamdan **açılamadı** (ağ izni yok). Bu yüzden kaynak olarak, kullanılan
paketin kendi API belgeleri (`firebase/compat/index.d.ts`) ve kaynak kodu kullanıldı. Kullanımdan kalkma uyarısının metni
doğrudan SDK kodundan alındı. Dokümandaki güncel ifade **[Doğrulanamadı]**.

### 2.2 Neden tek sekme (synchronizeTabs yok)

Çok sekme kipinde bekleyen yazmalar sekmeler arasında paylaşılıyor. B sekmesinin yazması A sekmesine önce
`hasPendingWrites:true` olarak, sunucu onayından sonra da yalnızca meta değişikliği olarak geliyor. Emulator'la
kanıtlandı (§4, H6). Uygulamanın `if (ch.doc.metadata.hasPendingWrites) return; // our own write echo`
satırı bu yazmayı "kendi yankım" sanıp atlıyor ve A sekmesi değişikliği hiç almıyor. Tek sekme kipinde ise
ikinci sekme eskisi gibi bellek önbelleğiyle çalışıyor ve diğer sekmenin yazmasını sunucu değişikliği olarak
(`hasPendingWrites:false`) alıyor (H4). Bu, bugünkü davranışla birebir aynı. TWA/telefonda zaten tek sekme var.

## 3. Kod değişiklikleri

`src/sync/firebase.js`:
- `cloudOpenDb()`: `firebase.firestore()` + `enablePersistence()`. Hata durumunda (`failed-precondition`/`unimplemented`)
  `console.info` yazılıyor ve bellek kipine düşülüyor.
- `cloudPrepareCache(uid)`: oturum açılınca, önbelleğin sahibi farklı bir uid ise `cloudResetCache()`. Ardından sahip yazılıyor.
  Abonelik (`cloudSubscribe`) bu işlem bitince ve hâlâ aynı kullanıcı girişliyse açılıyor.
- `cloudResetCache()`: bu sekme kalıcı önbelleğin sahibiyse aboneliği kapatıyor, `terminate()` ve `clearPersistence()` çağırıyor,
  sahip anahtarını siliyor, yeni bir Firestore örneği açıyor. Aynı anda gelen çağrıları tek işlemde birleştiriyor. Bellek kipindeki sekme
  IndexedDB'ye dokunmuyor.
- `cloudSignOut`: yerel görünüm temizlenmeden önce `await cloudResetCache()`. `onAuthStateChanged(null)`: sahip
  işareti varsa (oturum başka sekmede ya da başka yoldan kapandıysa) da siliniyor.
- `cloudSubscribe`: `includeMetadataChanges:true` ve yalnız-meta süzgeci. Çakışma çözümü, `cloudDropForeign` ve G-17 fit
  mantığına dokunulmadı.

Veri yapısı ve anahtarlar: Firestore belge biçimi (`{data,u}`), `tradelog_v3`, `tradelog_sync_*` ve `tradelog_fit_*`
değişmedi. Tek yeni anahtar `tradelog_fscache_owner` (uid dizesi). `tradelog_sync_` önekiyle başlamadığı için
`cloudDropForeign` onu başka hesabın haritası sanmıyor. Eski sürüm bu anahtarı okumuyor; sürüm geri alınırsa
anahtar yalnızca orada kalıyor. Firestore kuralları, App Check ve Auth ayarlarına dokunulmadı.

## 4. Kanıt: onSnapshot davranışı (fromCache / hasPendingWrites)

**Firebase Emulator ile gerçek SDK (10.12.2 compat)**, Chromium, `demo-tradelog` projesi, 20 belge × ~20 KB.
Betikler: oturum karalama alanında (`emu/run.mjs`, `emu/bytes.mjs`). Depoya girmedi. Dış istek: **0**.

| # | Senaryo | Sonuç |
|---|---|---|
| H1 | Kalıcı, ilk açılış | `enablePersistence` ok. Tek anlık görüntü `fromCache:false`, 20 değişiklik |
| H2 | Yeniden açılış, `includeMetadataChanges:false` | **Yalnızca** `fromCache:true` (20). Sunucu teyidi 4 sn içinde **hiç gelmedi** → eski kodla `initialSynced` hiç true olmazdı |
| H3 | Yeniden açılış, `includeMetadataChanges:true` | `fromCache:true` (20), ardından `fromCache:false`, 0 değişiklik → düzeltme doğru |
| H4 | İkinci sekme, tek sekme kipi | 2. sekme `failed-precondition`, bellek kipinde normal çalıştı (`fromCache:false`, 20). 2. sekmenin yazması 1. sekmeye `modified`, `hasPendingWrites:false` olarak geldi |
| H5 | `terminate()` + `clearPersistence()` | `indexedDB.databases()`: `firestore/[DEFAULT]/demo-tradelog/main` → **[]**. Sonraki açılışta önbellek yok, `fromCache:false` |
| H6 | Çok sekme kipi (`synchronizeTabs:true`) | B'nin yazması A'ya `modified`, `hasPendingWrites:true` olarak geldi, ardından 0 değişiklikli meta → uygulama atlardı (§2.2) |

Ek olarak uygulama mantığı, sahte bulutta (gerçek SDK'nın H2/H3 kuralını taklit edecek şekilde güncellendi) şu testlerle
doğrulandı. `tests/regression/onbellek.spec.mjs` (7 yeni test):

- **A2-18-1:** ilk açılış 20 okuma; ikinci açılış sunucudan 0, önbellekten 20; ardından yerel düzenleme buluta gidiyor
  (initialSynced çalışıyor). Kapalıyken 1 değişiklik ve 1 silme → üçüncü açılışta 1 okuma; silinen işlem yerelden de kalkıyor.
- **A2-18-2:** devam belirteci 31 dk eskitilince sunucu yine 20 belge okuyor (sınırın modeli).
- **A2-18-3 (taban/önce):** `noPersistence` ile ikinci açılışta yine 20 okuma (> 400 KB).
- **A2-18-4:** A → çıkış: `clearPersistence` çağrılıyor, önbellek deposu yok, sahip işareti yok, kalıcılık yeniden açık. B girişi: önbellekte
  yalnızca B var, ekranda ve yerelde A yok. B ikinci açılışta sunucudan 0 okuyor.
- **A2-18-5:** çıkış yapılmadan oturum doğrudan B'ye geçince önbellek, abonelikten önce siliniyor. Oturum başka yoldan
  kapanınca da siliniyor.
- **A2-18-6:** aynı hesapla yenilemede önbellek silinmiyor.
- **A2-18-7:** iki sekme: 2. sekme `failed-precondition` alıp bellek kipine düşüyor. Sayfa hatası ve konsol hatası yok,
  iki sekme de `ok`, 2. sekmede yazma çalışıyor. 1. sekme kapanınca 2. sekme yenilemede kalıcı önbelleği alıyor.

**Mutasyon kontrolü:** `includeMetadataChanges:false`'a geri dönülünce 4 yeni test ve mevcut
`hesap-degistirme S1+S2+S4` kırılıyor. Önbellek silme çağrıları kaldırılınca A2-18-4 ve A2-18-5 kırılıyor.

## 5. Ölçüm (önce / sonra)

**Sahte bulut** (taklit okumalar sayılıyor; 20 belge × ~20 KB):

| | 1. açılış (sunucu) | 2. açılış (sunucu) | 2. açılış (önbellek) | 1 belge değişmiş 3. açılış |
|---|---|---|---|---|
| Önce (bellek önbelleği) | 20 | **20** | 0 | 20 |
| Sonra (kalıcı, < 30 dk) | 20 | **0** | 20 | **1** |
| Sonra (kalıcı, > 30 dk) | 20 | 20 | 20 | 20 |

**Emulator'dan gelen bayt** (CDP `Network.dataReceived`, 20 × 20 KB):

| Önce 1 | Önce 2 | Sonra 1 | Sonra 2 (değişiklik yok) | Sonra 3 (1 değişti) |
|---|---|---|---|---|
| 406 154 | 406 154 | 406 154 | 406 297 | 406 297 |

SDK ikinci açılışta `addTarget` içinde `resumeToken` **gönderiyor** (istek gövdesinde görüldü). Emulator ise
yine tüm belgeleri yollayıp istemci tarafında farkı hesaplıyor. Yani emulator, devam belirteciyle sağlanan bayt tasarrufunu
**göstermiyor**. Üretim Firestore'unun yalnızca değişiklikleri göndereceği ve 30 dakikadan uzun kopuk dinleyicinin
yeni sorgu gibi ücretleneceği (Aşama 1 denetimi §2 notu) bu ortamda **[Doğrulanamadı]**. Doküman açılamadı, üretime de
bağlanmak yasak.

## 6. Riskler

1. **Tasarruf, kullanım düzenine bağlı.** Uygulama 30 dk'dan uzun aralıklarla açılıyorsa okuma ücreti azalmayabilir
   **[Doğrulanamadı]**. Kalıcı ve garantili çözüm, görselleri belgeden çıkarmak (Aşama 1 §7) ya da uygulama düzeyinde
   artımlı çekme (`where('u','>',sonOkunan)`). Ancak bu ikincisi silmeleri algılamak için mezar taşı (tombstone) alanı ister. Bu bir veri yapısı
   değişikliği olduğundan **ayrı kart** önerilir (A2-18b).
2. **Cihazda ek depolama.** Dinlenen sorgunun belgeleri LRU temizliğinden muaf. Bu yüzden `cacheSizeBytes` (varsayılan 40 MB)
   koleksiyonun tamamının saklanmasını engellemiyor. Önbellek ≈ buluttaki koleksiyon boyutu kadar oluyor (§7).
3. **Kullanımdan kalkma uyarısı** konsolda görünüyor (işlevsel değil). Modüler geçiş kartında `persistentLocalCache` ile kaldırılacak.
4. **Silme başarısız olursa** (ör. tarayıcı IndexedDB silmeyi bloke ederse): uyarı yazılıyor, sahip işareti kalıyor ve bir sonraki
   başka hesap girişinde yeniden deneniyor. Önbellek, sorgu yolu `users/{uid}` olduğu için B'nin ekranına zaten çıkmaz; risk yalnızca
   A'nın verisinin cihazda kalması. `clearPersistence` verinin güvenli imhasını garanti etmiyor (SDK notu: "does not attempt to securely overwrite").
5. **Çevrimdışıyken kapatılan oturum:** kalıcı kipte, yanıtlanmamış yazmalar bir sonraki açılışta SDK tarafından yeniden
   gönderilir. Uygulama da kendi gönderimini yapar (aynı içerik, idempotent `set`). Çıkışta bu kuyruk siliniyor. Çıkış
   onayı zaten "gönderilemeyen işlem var, JSON yedeği indir" uyarısını veriyor (davranış değişmedi).
6. **Çok sekme:** yalnızca ilk sekme önbellekten yararlanıyor, diğerleri eskisi gibi tam indiriyor.

## 7. Kural 1 notu — CEO'nun kişisel kullanımını nasıl etkiler

Bu dal app-store'dan ayrıldı. main, canlı site ve mevcut TWA **değişmiyor**. Aşağıdakiler, bu değişiklik ileride
yayına girerse geçerli olacak:

- **İlk açılış:** bugünkü ile aynı. Önbellek boş olduğu için tüm koleksiyon bir kez iner ve bu sefer IndexedDB'ye yazılır.
  Kullanıcıdan hiçbir işlem istenmiyor, veri biçimi değişmiyor.
- **Sonraki açılışlar:** liste önceden olduğu gibi uygulamanın kendi yerel kopyasından hemen görünüyor. Firestore ise
  önbellekten başlayıp sunucudan yalnızca farkı istiyor (tasarruf miktarı §5–§6 sınırlarıyla).
- **Cihazda ek depolama [Tahmin]:** önbellek boyutu, buluttaki koleksiyon boyutuna yaklaşık eşit (IndexedDB ek yükü dahil
  ×1–1,3 **[Tahmin]**). Aşama 1 denetimindeki örnekte (500 işlem × ~500 KB) ≈ **250–325 MB**. 50 işlem için ≈ 25–35 MB.
  Bu, uygulamanın görsellerin orijinalini tutan kendi IndexedDB kopyasına **ek** olarak geliyor.
- **Çıkışta silinenler:** bu cihazdaki Firestore önbelleğinin tamamı (`firestore/[DEFAULT]/<proje>/main` IndexedDB'si,
  gönderilmemiş yazma kuyruğu dahil) ve `tradelog_fscache_owner`. Mevcut çıkış temizliği aynen sürüyor:
  yerel görünüm, `tradelog_v3`, `tradelog_sync_{uid}`, `tradelog_fit_{uid}`. Buluttaki veri **silinmiyor**.
- **Başka hesapla giriş:** önceki hesabın önbelleği, yeni hesabın aboneliği açılmadan silinir.
- Firestore kuralları, App Check ve Auth ayarlarında değişiklik **yok**.

## 8. Sahte bulutun sınırları ve emulator doğrulaması

Sahte bulut (cloud-fake.js) şunları **temsil ediyor**: önbellek-önce anlık görüntü, sunucu farkı (added/modified/removed),
değişikliksiz sunucu teyidinin yalnızca `includeMetadataChanges:true` ile teslimi (H2/H3 ile doğrulandı), yazma onayı meta anlık
görüntüsü, tek sekme kilidi (`failed-precondition`), `terminate`/`clearPersistence` ön koşulları, önbelleğin uid'den bağımsız tek
depo olması, 30 dk devam penceresi.

**Temsil etmiyor:** gerçek IndexedDB (localStorage'da JSON), LRU/GC ve boyut sınırı, kalıcı yazma kuyruğu (çevrimdışı kapatılan
oturumun SDK tarafından yeniden gönderilmesi), çok sekme kipinin paylaşılan kuyruğu (yalnızca `synchronizeTabs` verilmediği
denetleniyor), varlık filtresi (existence filter) uyuşmazlığında tam yeniden sorgu, gerçek bayt/ücret hesabı. Okuma sayıları bir **modeldir**.

**Emulator:** bu ortamda **çalıştı**. `firebase-tools` ile `cloud-firestore-emulator-v1.19.8.jar` indirildi ve
`java -jar … --port 8080` ile çalıştırıldı. §4'teki H1–H6 gerçek SDK ile doğrulandı. Uygulamanın kendisi emulator'a bağlanmadı:
bunun için `useEmulator` çağıran bir derleme ayarı gerekiyor, bu kartta uygulama koduna eklenmedi.
**Sonraki adım planı:** (1) `vite build --mode emulator` ile `firestore().useEmulator('127.0.0.1',8080)` + `demo-` proje
kimliği kullanan ayrı bir test derlemesi; Auth için Auth Emulator. (2) Mevcut `onbellek.spec` senaryolarını bu derlemeye karşı
koşmak. (3) Bayt ve okuma tasarrufu emulator'la ölçülemediği için (devam belirteci yok sayılıyor), üretimdeki etkiyi CEO'nun
Firebase konsolundaki "Usage" grafiğinden yayın öncesi/sonrası karşılaştırmak. Bu salt okunur bir işlem; CEO'ya yapılacaklar listesine eklenebilir.
