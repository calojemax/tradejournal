# Aşama 3 — Kart 3.2a: Firebase compat → modüler SDK geçişi

Dal: `kart32-moduler` (`app-store` bc4bf30'dan). Push yapılmadı. `main`, `app-store` ve `docs/BACKLOG.md` değişmedi. Mobil mühendisin alanlarına (`src/features/export`, `src/features/images`, `android/`) dokunulmadı. Firebase konsolunda, kurallarda, App Check'te ve Auth ayarlarında değişiklik yok. Gerçek Firestore/Auth'a bağlanılmadı: testler sahte SDK ile, doğrulamalar Firebase Emulator ile (`demo-tradelog`) yapıldı.

| Commit | İş |
|---|---|
| `661771f` | firebase 10.12.2 → **13.5.1** (package.json'da yalnızca bu satır), `check-dist` sürümü paketten okuyor |
| `fc32854` | `src/sync/` modüler API'ye taşındı, `src/sync/auth-provider.js` eklendi, sahte SDK modüler yüzeye uyarlandı, testler yeni yüzeye uyarlandı, prod yoklamasına gerçek SDK ile kalıcı önbellek testi eklendi |
| `89a8575` | Yeni testler K32a-01…05 (SDK yüzeyi, giriş sağlayıcısı) |
| (bu rapor) | `docs/raporlar/asama3-kart32a-moduler.md` |

**Sonuç:** `CI=1 npm test` **312/312** yeşil, art arda 2 kez (305 eski + 7 yeni). `CI=1 npm run test:prod` **6/6** yeşil, 2 kez (5 eski + 1 yeni). Eski veri uyumluluk testleri (`tests/regression/uyumluluk.spec.mjs`, eski main'in compat uygulamasıyla geri dönüş dahil) bu koşuların içinde yeşil. Testlerde dış istek 0. Emulator doğrulaması 33/33 kontrol geçti (§4). **Ancak ilk yük JS'i küçülmedi, büyüdü (+46 KB gzip).** Nedeni sürüm yükseltmesi, ayrıntısı §2'de.

---

## 1. Sürüm seçimi: 13.5.1

| Kontrol (npm view, 2026-12-23) | Sonuç |
|---|---|
| `@capacitor-firebase/authentication` güncel | **9.0.0** (Capacitor 9 hattı; projede `@capacitor/core` 9.2.1) |
| 9.0.0 `peerDependencies` | `firebase: ^13.4.0` (isteğe bağlı eş bağımlılık: `peerDependenciesMeta.firebase.optional = true`), `@capacitor/core: >=9.0.0` |
| 8.x (Capacitor 8 için) | `firebase: ^12.6.0` (bu projeye uymuyor) |
| firebase `latest` | **13.5.1** |
| Deneme (karalama alanında): firebase 10.12.2 + `@capacitor/core` 9.2.1 kuruluyken `npm i @capacitor-firebase/authentication@9.0.0` | **ERESOLVE**: "Conflicting peer dependency: firebase@13.5.1 … peerOptional firebase@^13.4.0". İsteğe bağlı eş bağımlılık da ağaçta varsa sürüm aralığına uymak zorunda |

**Karar:** 13.5.1. 10.12.2'de kalınsaydı, eklenti kurulurken `--legacy-peer-deps` ya da `overrides` gerekecekti. Kartın amacı da yerel giriş için zemin hazırlamak. Modüler API'ye geçiş ve sürüm yükseltmesi bu yüzden aynı kartta yapıldı. Sürüm yükseltmesinin veri biçimine ve önbelleğe etkisi ayrıca test edildi (§4 E6).

Gözlem: paket 13.5.1 olduğu hâlde `SDK_VERSION` (firebase/app) **"13.5.0"** döndürüyor (emulator koşusunda görüldü). Bu yüzden `check-dist` sürümü `node_modules/firebase/package.json`'dan okuyor ve ilk yük parçalarında bu sürüm dizesini (Firebase'in `registerVersion('firebase', '13.5.1')` kaydı) arıyor.

## 2. İlk yük JS boyutu (önce / sonra)

Ölçüm `dist/index.html`'in yüklediği betiklerden yapıldı (giriş + rolldown çalışma zamanı + firebase parçası). Tembel Cropper/SheetJS parçaları dahil değil. gzip −9, brotli varsayılan ayarla.

| | Ham | gzip | brotli |
|---|---|---|---|
| **Önce:** compat 10.12.2 (app-store bc4bf30) | 602 251 B | 174 334 B | 148 496 B |
| **Sonra:** modüler 13.5.1 (bu dal) | 744 624 B | 220 446 B | 188 326 B |
| Fark | **+142 KB** | **+46 KB** | **+40 KB** |

Neden büyüdü? Yalnızca Firebase kısmı, aynı yüzeyle ayrı derlenerek ölçüldü (karalama, ham / gzip):

| | compat (tüm API) | modüler (uygulamanın kullandığı ~25 işlev) | tree-shaking kazancı |
|---|---|---|---|
| 10.12.2 | 492 406 / 141 723 | 365 956 / 108 800 | −126 KB / −33 KB |
| 13.5.1 | 761 462 / 221 802 | 627 838 / 186 131 | −134 KB / −36 KB |

- Modüler API, iki sürümde de beklendiği gibi ~130 KB (ham) kazandırıyor.
- Ama 13.x'te Firestore modülü neredeyse iki katına çıkmış: yalnızca Firestore 10.12.2'de 297 KB / 89 KB gzip, 13.5.1'de 547 KB / 163 KB gzip. Auth 86 → 101 KB. 13.x Firestore'un ortak parçası, pipeline ifadeleri ve BSON türleri gibi yeni API'leri tek modülde taşıyor. Bu kodun büyük kısmı, uygulama kullanmasa da atılamıyor **[Tahmin: kaynağın dışa aktarım listesinden; tek tek ölçülmedi]**.
- Sonuç: modüler 10.12.2'de kalınsaydı ilk yük ≈ 477 KB / 142 KB gzip olurdu (bugünkünden −33 KB gzip). Ama o zaman §1'deki eklenti engeli kalırdı.
- Etkisi: yavaş bağlantıda (1,5 Mbit/s) ilk açılışta +46 KB gzip ≈ **+0,25 sn** **[Tahmin: hesap]**. Sonraki açılışlar service worker önbelleğinden geldiği için fark etmez.
- Derleme artık "chunk > 500 kB" uyarısı veriyor (firebase parçası 633 KB, yalnızca uyarı).

**Öneri (ayrı kart, A3-32b):** Firestore'u (`firebase/firestore`, ilk yük JS'inin ~%70'i) dinamik import ile yalnızca oturum açıkken yüklemek. Girişsiz kullanıcının ilk yükü ≈ −160 KB gzip azalır **[Tahmin]**. Girişli kullanıcıda kazanç olmaz, yükleme yalnızca paralelleşir. `cloudInit` zaman uyumsuz hâle gelir, bu yüzden ayrı test turu gerekir. Bu kartta yapılmadı, çünkü web davranışının birebir aynı kalması isteniyordu.

## 3. Ne değişti

### 3.1 `src/sync/firebase-sdk.js`: tek giriş noktası
Compat'in varsayılan dışa aktarımı yerine adlandırılmış modüler dışa aktarımlar var (`initializeApp`, `onLog`, `initializeAuth` + kalıcılıklar + `browserPopupRedirectResolver`, `GoogleAuthProvider`, `signInWithPopup/Redirect`, `getRedirectResult`, `signInWithCredential`, `onAuthStateChanged`, `signOut`, `initializeFirestore`, `persistentLocalCache`, `persistentSingleTabManager`, `collection`, `doc`, `setDoc`, `deleteDoc`, `onSnapshot`, `getDocFromCache`, `terminate`, `clearIndexedDbPersistence`) ve `sdkAvailable`. Test derlemesi bu modülü yine `firebase-sdk.fake.js` ile takas ediyor. K32a-01 testi iki dosyanın aynı adları dışa aktardığını denetliyor.

`writeBatch` kullanılmadı. Gönderim belge belge yapılıyor (4 paralel `setDoc`/`deleteDoc`, compat'teki gibi). Toplu yazmaya geçmek yazma sırasını ve hata davranışını değiştirirdi, kartın "web davranışı aynı" şartına aykırı olurdu.

### 3.2 `src/sync/firebase.js`
Senkron mantığına, çakışma çözümüne, `cloudDropForeign`'a ve G-17 fit mantığına dokunulmadı. Değişen yalnızca SDK çağrılarının biçimi:

| compat | modüler |
|---|---|
| `firebase.initializeApp(cfg)`; `firebase.auth()` | `initializeApp(cfg)`; `authProvider.createAuth(app)` (§3.3) |
| `db.collection('users').doc(uid).collection('trades')` | `collection(db, 'users', uid, 'trades')` (**yol aynı**) |
| `col.doc(id).set({data,u})` / `.delete()` | `setDoc(doc(col,id), {data,u})` / `deleteDoc(doc(col,id))` (**belge biçimi aynı**) |
| `col.onSnapshot({includeMetadataChanges:true}, …)` | `onSnapshot(col, {includeMetadataChanges:true}, …)`: Kart 7a süzgeci aynen duruyor |
| `firebase.firestore()` + `enablePersistence()` (tek sekme) | `initializeFirestore(app, {localCache: persistentLocalCache({tabManager: persistentSingleTabManager()})})` |
| `db.terminate()` + `db.clearPersistence()` | `terminate(db)` + `clearIndexedDbPersistence(db)`, ardından yeni `initializeFirestore` |
| `auth.getRedirectResult()`, `auth.onAuthStateChanged(cb)`, `auth.signOut()` | `authProvider.completePendingSignIn(auth)`, `onAuthStateChanged(auth, cb)`, `authProvider.signOut(auth)` |

**Kalıcılığın açılıp açılmadığını anlama (Kart 7a'nın "bellek kipindeki sekme IndexedDB'ye dokunmaz" kuralı için):** compat'te `enablePersistence()` bir söz döndürüyordu. Modüler API'de böyle bir söz yok. SDK önbelleği ilk işlemde tembel açıyor. Açamazsa (`failed-precondition`: başka sekme; `unimplemented`: tarayıcı) günlüğe "Error using user provided cache. Falling back to memory cache: …" yazıp bellek önbelleğiyle sürüyor (13.5.1 kaynağında `__PRIVATE_ensureOfflineComponents`). Çözüm iki parçalı:
1. `onLog` (firebase/app, herkese açık API) ile `@firebase/firestore` türündeki bu uyarı dinleniyor.
2. Açılışta yalnızca yerel önbellekten tek bir belge okunuyor (`getDocFromCache`; ağa gitmez, sonuç kullanılmaz). Bu okuma SDK'nın önbelleği açmasını tetikliyor. Okuma bitince uyarı görülmediyse `cacheEnabled = true` oluyor.

Bu, SDK'nın uyarı metnine dayanıyor. Gerçek SDK ile iki yerde doğrulandı: `tests/prod` K32a testi (ağ kapalı, 2. sekme `[cloud] kalıcı önbellek kapalı: failed-precondition` yazıyor, 1. sekme yazmıyor, IndexedDB `firestore/[DEFAULT]/tradejournal-ae527/main` açılıyor) ve emulator E5. SDK ileride metni değiştirirse prod testi kırılır. Sürüm yükseltmelerinde bu test mutlaka koşulmalı.

### 3.3 `src/sync/auth-provider.js`: giriş katmanı soyutlaması
`getAuthProvider()` platforma göre (`src/platform.js`) bir sağlayıcı döndürüyor. Arayüz: `createAuth(app)`, `completePendingSignIn(auth)`, `signIn(auth) → {redirected}`, `signOut(auth)`.

- **web:** `initializeAuth(app, {persistence: [indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence], popupRedirectResolver: browserPopupRedirectResolver})`. Bu, `getAuth()`'un tarayıcıdaki varsayılanıyla ve compat'in hiyerarşisiyle aynı sıra (compat: IndexedDB → localStorage → sessionStorage → bellek). Giriş popup ile, `prompt: select_account`. `auth/popup-blocked`, `auth/operation-not-supported-in-this-environment` ve `auth/web-storage-unsupported` gelirse redirect deneniyor. Popup kapatma/iptal sessiz, diğer hatalar G-40 Türkçe mesajıyla gösteriliyor.
- **yerel (Capacitor):** yönlendirme çözücüsüz Auth. WebView'da Google'ın iframe/betiği hiç yüklenmiyor, `getRedirectResult` çağrılmıyor. Giriş `tradelog/native-sign-in-unavailable` koduyla reddediliyor ve kullanıcıya şu mesaj gösteriliyor: **"📱 Uygulama içinden Google girişi henüz hazır değil. Kayıtların bu cihazda saklanıyor; yedek için ⇅ YEDEK menüsünü kullanabilirsin."** Web akışı yerelde denenmedi, çünkü Google OAuth gömülü WebView'u reddediyor (`disallowed_useragent`) **[Doğrulanamadı: cihazda denenmedi]**. Yerel girişin bağlanması §5'te.

**Bilinçli küçük davranış farkı:** compat'te redirect çağrısı beklenmiyordu ve hatası yakalanmamış söz reddi olarak kalıyordu. Şimdi bekleniyor, hata olursa giriş hatası mesajı gösteriliyor. Diğer bütün web akışları aynı (K32a-02…04 ve mevcut G-40 testleri).

### 3.4 Sahte SDK (`tests/helpers/cloud-fake.js`, `firebase-sdk.fake.js`)
- Yeni modüler yüzey `window.__fakeFirebaseSdk`'de. `firebase-sdk.fake.js` bunu gerçek modülle aynı adlarla dışa aktarıyor.
- Kalıcı önbellek artık gerçek SDK gibi **ilk işlemde** açılıyor (onSnapshot/setDoc/deleteDoc/getDocFromCache). Tek sekme kilidi alınamazsa ya da `noPersistence` verilmişse `onLog` dinleyicisine ve `console.warn`'a gerçek SDK biçiminde "Falling back to memory cache: FirebaseError: [code=…]" yazılıyor ve örnek bellek kipinde sürüyor.
- `initializeFirestore` ikinci kez çağrılırsa hata veriyor, `terminate` sonrası yeni örnek veriyor. `clearIndexedDbPersistence` başlamış ve sonlandırılmamış örnekte (gerçek SDK gibi eşzamanlı) hata fırlatıyor. Yollar yalnızca `users/{uid}/trades[/{id}]`. `getRedirectResult`, `signInWithPopup` ve `signInWithRedirect` çözücüsüz Auth'ta `auth/argument-error` veriyor (gerçek SDK gibi).
- Eski main'i (gstatic compat 10.12.2) açan uyumluluk testleri için compat yüzeyi (`window.firebase`) **aynı depo ve oturum** üzerinde korunuyor.
- Kontrol yüzeyine eklenenler: `authInit`, `lastProviderParams`, `failSignInNow(code)`.

### 3.5 Test uyarlamaları (kontroller zayıflamadı)
| Test | Önce | Sonra |
|---|---|---|
| onbellek A2-18-1 | `calls: [null]` (enablePersistence ayarsız = synchronizeTabs yok) | `calls: [{cache:'persistent', tabManager:'persistentSingleTab'}]` (tek sekme yöneticisi, tek çağrı) |
| hesap-değiştirme `rawSignOut` | `cloud.auth.signOut()` (compat yöntemi) | `__fakeCloud.signOutNow()` (SDK düzeyinde çıkış, uygulamanın çıkış akışı yine atlanıyor) |
| bağlantı-durumu G-40 çevrimdışı | `cloud.auth.signInWithPopup = …` ile yöntem değiştirme | `__fakeCloud.failSignInNow('auth/internal-error')` (aynı anlık hata) |
| prod `expectRealSdk` | compat yöntemleri var mı | modüler Auth ve Firestore örnekleri (aynı app), `cloud.db.collection` YOK, `window.firebase` YOK |

Yeni testler: K32a-01 (yüzey eşliği), K32a-02 (web kalıcılık sırası, çözücü, `select_account`), K32a-03 ×3 (popup → redirect), K32a-04 (sessiz iptal), K32a-05 (yerel: çözücüsüz Auth, mesaj, popup/redirect yok, yerel mod çalışıyor), prod K32a (gerçek SDK tek sekme kalıcı önbellek, dış istek 0).

## 4. Emulator doğrulaması (gerçek SDK)

Ortam: firebase-tools 14.27.0 (16.x Java 25 istiyor, burada Java 21 var), Firestore Emulator 1.19.8 (Kart 7a'da önbelleğe alınmış jar), Auth Emulator, `demo-tradelog`, kullanıcı başına kural (`request.auth.uid == uid`) **[Tahmin: üretim kurallarıyla aynı niyet; üretim kuralları okunmadı]**. İki derleme aynı origin'de servis edildi: **yeni** (bu dal, modüler 13.5.1) ve **eski** (app-store bc4bf30, compat 10.12.2; `git archive` ile çıkarıldı). Her iki derlemede de `firebase-sdk.js`, emulator'a bağlanan bir sarmalayıcıyla takas edildi, uygulama koduna dokunulmadı. Giriş, emulator'un imzasız Google kimlik jetonuyla `signInWithCredential(GoogleAuthProvider.credential(idToken))` üzerinden yapıldı. Bu, yerel girişin ileride kullanacağı yolun kendisi. Emulator dışı her istek kesildi. Betikler karalama alanında (`emu/run.mjs`, `emu/sdk-emu-new.js`, `old/sdk-emu-old.js`, `emu/vite.emu.mjs`). Depoya girmedi ve CI'da yok. Sonuç: **33/33 kontrol geçti.**

| # | Senaryo | Sonuç |
|---|---|---|
| E0 | Google kimlik jetonu → `signInWithCredential` | A ve B için ayrı uid. Yerel giriş iskeletinin web SDK tarafı çalışıyor |
| E1 | İlk senkron: yerelde 2 işlem + bulutta 3 belge | 5 işlem, durum `ok`. Bulutta 5 belge, alanlar yalnızca `data,u`, yol `users/{uid}/trades/{id}`. `tradelog_sync_{uid}` 5 girdi, `tradelog_fscache_owner` = uid. Kalıcı önbellekte A'nın 5 belgesi |
| E2 | Çakışma | Uzaktan daha yeni `u` ile gelen değişiklik yerele geldi. Çevrimdışı yerel düzenleme (daha yeni `_u`), daha eski `u` ile yapılmış uzak düzenlemeyi yendi (bulutta yerel sürüm) |
| E3 | Kalıcı önbellek / yenileme | Yenilemede oturum korundu, ilk senkron tamamlandı (`includeMetadataChanges` süzgeci). Gereksiz yazma yok (`updateTime` aynı). Sunucular kesikken yenilemede oturum ve veri yerinde, durum `syncing` ("ok" denmiyor) |
| E4 | Hesap değiştirme temizliği | Çıkışta Firestore önbelleği boşaldı, sahip işareti ve senkron haritası silindi. B girişinde A'nın verisi yok, B'nin yazması yalnızca B'ye gitti, önbellekte yalnızca B var. **Çıkış yapmadan B→A geçişinde** önbellek abonelikten önce silindi, önbellekte yalnızca A kaldı, B'nin işlemi A'ya yüklenmedi |
| E5 | İkinci sekme | `[cloud] kalıcı önbellek kapalı: failed-precondition` (onLog ile algılandı), senkron çalışıyor |
| E6 | **Güncelleme:** compat 10.12.2 → modüler 13.5.1 → geri dönüş | §6'da |
| E7 | Karşılaştırma: eski compat, sunucu kesik | Aşağıdaki not |

Konsol hatası yok. E3'te bilerek kesilen bağlantının ağ günlükleri ve Firestore'un "Could not reach backend" günlüğü bu sayıma girmedi, prod testinde de aynısı kabul ediliyor. **Dış istek notu:** normal çalışmada emulator dışına 0 istek gitti. Sunucuya ulaşılamadığında Firestore'un WebChannel katmanı `www.google.com/images/cleardot.gif` ile bağlantı yoklaması yapıyor (E3'te 4 istek, kesildi). Eski compat 10.12.2 de aynı durumda aynısını yapıyor (E7: 5 istek). Yani bu yeni bir davranış değil. Prod yoklaması (test 5) bu yüzden zaten `google.com` alanlarını kabul ediyordu.

## 5. Yerel Google girişinin bağlanması (iskelet + adımlar)

Akış: yerel Google hesabı seçimi (Android Credential Manager) → kimlik jetonu → web SDK'sında `signInWithCredential`. `skipNativeAuth: true` ile oturum **yalnızca web SDK'sında** tutuluyor. Firestore ve senkron kodu hiç değişmiyor, oturum web ile aynı IndexedDB anahtarında saklanıyor.

**CEO'ya yapılacaklar (kural 4 notu ile):**
1. Firebase konsolu → Proje ayarları → Android uygulaması ekle: paket `com.calojemax.tradelog` (capacitor.config.json). Debug ve release imza anahtarlarının **SHA-1 ve SHA-256** parmak izleri girilir (release anahtarı GitHub Secrets'ta. Play App Signing kullanılacaksa Play Console'daki "uygulama imzalama anahtarı" parmak izi de eklenir).
2. `google-services.json` indirilir ve Mobil mühendise verilir (`android/app/`). **Mevcut kullanıma etkisi [Tahmin]:** Android uygulaması kaydı ve SHA eklemek web istemcisini, yetkili alanları, Firestore kurallarını ve mevcut oturumları değiştirmez. Google girişinin OAuth istemcileri listesine bir Android istemcisi eklenir. Konsolda kayıt uygulanmadan önce yine CEO onayına sunulur (kural 4).

**Mühendislik adımları (eklenti kurulduğunda, ayrı kart 3.2b):**
1. `npm i @capacitor-firebase/authentication@9.0.0` (eş bağımlılık `firebase ^13.4.0`: bu kartla karşılandı) ve `npx cap sync android`.
2. `capacitor.config.json`: `"plugins": { "FirebaseAuthentication": { "skipNativeAuth": true, "providers": ["google.com"] } }`.
3. Android: eklentinin Google sağlayıcısını açan Gradle değişkeni (`android/variables.gradle`'da `rgcfaIncludeGoogle = true`) ve `google-services` eklentisi **[Doğrulanamadı: değişken adı eklentinin 9.x README'sinden kurulum anında teyit edilmeli]**. Bu adım Mobil mühendisin alanında.
4. `src/sync/auth-provider.js` → `nativeProvider` (yalnızca bu blok değişir):

```js
async signIn(auth) {
  // Dinamik import: eklenti web paketine girmez
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  const r = await FirebaseAuthentication.signInWithGoogle(); // skipNativeAuth: true → yalnızca jeton döner
  const idToken = r.credential && r.credential.idToken;
  if (!idToken) { const e = new Error('no idToken'); e.code = 'auth/invalid-credential'; throw e; }
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  return { redirected: false };
},
async signOut(auth) {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  await FirebaseAuthentication.signOut().catch(() => {}); // yerel hesap seçimini sıfırlar
  await signOut(auth);
},
```
   Kullanıcının iptali, eklentinin hata koduyla (ör. "canceled") yakalanıp `auth/popup-closed-by-user` gibi sessiz yola çevrilmeli **[Doğrulanamadı: kod adı eklenti sürümüne göre]**. `NATIVE_SIGN_IN_UNAVAILABLE` mesajı, eklenti yüklenemezse yedek yol olarak kalabilir.
5. Testler: `tests/regression/firebase-yuzey.spec.mjs` K32a-05, sahte eklentiyle (`window.Capacitor.Plugins.FirebaseAuthentication` taklidi) "giriş → signInWithCredential → senkron" senaryosuna çevrilir. Emulator E0 aynı yolu gerçek SDK ile zaten doğruladı. Cihazda gerçek giriş, CI APK'sıyla elle denenir.
6. iOS sonra: `GoogleService-Info.plist` + URL şeması.

## 6. Kural 1 notu: CEO'nun oturumu ve verisi güncellemede nasıl etkilenir

Bu dal `main`'i, canlı siteyi ve mevcut TWA'yı **değiştirmiyor**. Aşağıdakiler, bu değişiklik ileride yayına alınırsa geçerli. Hepsi emulator E6'da, gerçek kullanım sırasıyla (aynı origin, aynı tarayıcı profili) ölçüldü.

| Soru | Cevap (E6 ölçümü) |
|---|---|
| Mevcut oturum korunuyor mu? | **Evet.** Eski uygulamada giriş yapılmış profil, yeni sürümde yeniden giriş istemeden aynı uid ile açıldı |
| compat ve modüler aynı IndexedDB oturum anahtarını mı kullanıyor? | **Evet.** İki sürümde de `firebaseLocalStorageDb` / `firebaseLocalStorage` içinde tek anahtar `firebase:authUser:<apiKey>:[DEFAULT]`. Kalıcılık sırası aynı (§3.3). `tests/prod` test 5 de gerçek SDK'nın bu biçimdeki tohum oturumu okuduğunu ağ kapalıyken doğruluyor |
| Yerel veri | Aynen (IndexedDB `tradelog_db`, işlemler ve notlar). Uygulama localStorage anahtarları aynı küme (`tradelog_sync_{uid}`, `tradelog_fscache_owner` …). Yeni anahtar yok |
| Bulut verisi | Biçim ve yol aynı (`{data,u}`, `users/{uid}/trades/{id}`). Geçişte **yeniden gönderim yok** (bütün belgelerin `updateTime` değeri aynı kaldı) |
| Firestore kalıcı önbelleği | 10.12.2'nin önbelleği 13.5.1 tarafından yerinde yükseltilerek açıldı (geri düşme uyarısı yok, 3 belge → 3 belge). Yeniden tam indirme gerekmedi |
| İlk açılış hızı | İlk yük JS'i +46 KB gzip (§2). SW önbelleği güncellemede yeni dosyaları bir kez indirir |
| **Geri dönüş** (yeni sürümden sonra eski compat 10.12.2'ye) | Oturum korunuyor, senkron `ok`, yeni sürümün yazdığı veri görünüyor, konsol hatası yok. **Ancak** eski SDK yeni önbellek şemasını açamıyor ("A newer version of the Firestore SDK was previously used…") ve **bellek önbelleğine düşüyor**. Uygulama Kart 7a öncesi gibi her açılışta koleksiyonu sunucudan okuyor. Bu durumda eski sürümde çıkış yapılırsa önbellek IndexedDB'den silinmiyor (bellek kipindeki sekme dokunmaz). Yeni sürüme tekrar geçilip başka hesapla girişte sahip işareti üzerinden siliniyor |
| Firebase ayarları | Değişiklik yok. Yerel giriş için gereken konsol adımları §5'te ve CEO onayına bağlı |

## 7. Riskler ve açık noktalar

1. **Boyut** (§2): +46 KB gzip. Firestore'u tembel yükleme önerisi A3-32b.
2. **Kalıcılık algılaması SDK günlük metnine bağlı** (§3.2). Prod K32a testi bunu koruyor, firebase yükseltmelerinde mutlaka koşulmalı. Algılama yanlışlıkla "açık" derse, ikinci sekme çıkışta sahibi olan sekmenin önbelleğini silmeye çalışabilir. Yanlışlıkla "kapalı" derse çıkışta önbellek cihazda kalır.
3. **Sahte SDK sınırları** Kart 7a §8'deki gibi. Ek olarak sahte SDK'da çok sekme yöneticisi ve gerçek IndexedDB şema yükseltmesi yok. Bunlar emulator E6 ile kapsandı, CI'da kapsanmıyor.
4. Emulator betikleri tekrarlanabilir bir `npm run test:emulator` olarak eklenmedi: package.json'da yalnızca firebase sürümünün değişmesine izin var ve firebase-tools bağımlılık değil. Gerekirse ayrı kartta `tests/emulator/` + `playwright.emulator.config.mjs` olarak depoya alınabilir.
5. `package-lock.json`'da firebase 13'ün geçişli bağımlılıkları (ör. `@opentelemetry/*`, `web-vitals`) var. Bunlar uygulamanın içe aktarmadığı `firebase/telemetry` gibi giriş noktalarına ait ve pakete girmiyor: `dist/assets/*.js` içinde `opentelemetry` ve `web-vitals` dizeleri yok (tarandı), dış istek 0.
