# A2-23 — "Build TradeLog APK" iş akışı incelemesi

Tarih: 2026-12-23 · Dal: `apk-inceleme` · Dosya: `.github/workflows/build-apk.yml`

Kapsam: Bu yalnızca mevcut debug APK derlemesinin onarımı. Mevcut TWA'nın davranışı aynı kalıyor: paket `com.tradelog.app`, versionCode 2 / versionName 1.0.1, `DEFAULT_URL` canlı site, manifest ve kaynak dosyalar. "Create TWA Android Project" adımı main'deki sürümle **bayt bayt aynı** (YAML ayrıştırılıp adım adım karşılaştırıldı). Tetikleyici yine yalnızca `workflow_dispatch`. main'e ve app-store'a dokunulmadı, push yapılmadı, iş akışı tetiklenmedi.

## 1. Kök neden

**`android-actions/setup-android@v3` varsayılan olarak `tools` paketini kurmaya çalışıyor. Google bu paketi artık sunmuyor. Bu yüzden `sdkmanager tools` çıkış kodu 1 ile bitiyor ve iş "Setup Android SDK" adımında duruyor.**

- v3 (SHA `9fc6c4e9…`, `action.yml`): `packages` varsayılanı `'tools platform-tools'`, `cmdline-tools-version` varsayılanı `12266719` (16.0).
- v4.0.4 (SHA `be39fa83…`, 2026-09-17): `packages` varsayılanı `'platform-tools'`. README'de "The deprecated `tools` package" bölümü var: *"Google no longer serves the `tools` package … Asking for it fails with `Failed to find package 'tools'`, so it is no longer part of the default value of `packages`."* (Kaynak: github.com/android-actions/setup-android, `v4.0.4:README.md` ve `action.yml`. Depo yerelde klonlanıp okundu.)
- Sorun runner imajından **bağımsız**. İlk hata (2026-10-17, run 39012899168) **ubuntu-24.04** imajında, sonrakiler (10-31, 12-09, 12-15) **ubuntu-26.04** imajında aynı satırla düşüyor.

### Zaman çizelgesi (REST: `actions/workflows/build-apk.yml/runs`, toplam 33 koşu)
| Dönem | Sonuç |
|---|---|
| 2026-04-06 → 2026-08-22 (21 koşu, son: 32564695587) | hepsi **success** (aynı yml, 96d962c) |
| 2026-10-17 → 2026-12-15 (12 koşu) | hepsi **failure**, "Setup Android SDK" adımında |
| f4c0e58 (2026-12-15 20:02 UTC) sonrası | hiç koşmadı (yalnızca `workflow_dispatch`). Bu beklenen davranış |

Son başarılı koşunun logları süresi dolduğu için alınamadı (`HTTP 410`). Başarılı koşuların ayrıntısı bu yüzden yalnızca sonuç düzeyinde biliniyor.

## 2. Kanıt (log satırları)

Run **48292738722** (job 148264154301, 2026-12-09, `push`, `head_sha c4f86b3`):
```
Image: ubuntu-26.04
Version: 20261129.15.1
Download action repository 'android-actions/setup-android@v3' (SHA:9fc6c4e9069bf8d3d10b2204b1fb8f6ef7065407)
Run android-actions/setup-android@v3
  cmdline-tools-version: 12266719
  packages: tools platform-tools
Found preinstalled sdkmanager in /usr/local/lib/android/sdk/cmdline-tools/latest with following source.properties:
Pkg.Revision=20.0
Wrong version in preinstalled sdkmanager
Downloading commandline tools from https://dl.google.com/android/repository/commandlinetools-linux-12266719_latest.zip
[command]/usr/local/lib/android/sdk/cmdline-tools/16.0/bin/sdkmanager --licenses
Accept? (y/N): All SDK package licenses accepted
[command]/usr/local/lib/android/sdk/cmdline-tools/16.0/bin/sdkmanager tools
Warning: Failed to find package 'tools'
Error: The process '/usr/local/lib/android/sdk/cmdline-tools/16.0/bin/sdkmanager' failed with exit code 1
```
Run **49584974709** (job 152686341120, 2026-12-15, `push`, `head_sha 043dda2`): aynı imaj (20261129.15.1), aynı satırlar. Zaman damgaları dışında iki log arasında anlamlı bir fark yok.
Run **39012899168** (2026-10-17): `Image: ubuntu-24.04`, `Version: 20261012.334.1`, aynı `Failed to find package 'tools'` satırı.

Adım durumu her iki koşuda da şöyle: Set up job / checkout / Setup Java 17 = success, **Setup Android SDK = failure**, sonraki tüm adımlar = skipped. Yani SDK sonrasındaki adımlar (imagemagick, Gradle, derleme) Ekim'den beri hiç denenmedi.

Diğer uyarılar (hata değil): `setup-java v4 is deprecated`, `Node.js 20 is deprecated … actions/checkout@v4, actions/setup-java@v4 … forced to run on Node.js 24`.

## 3. Dosya geçmişi (`git log -p -- .github/workflows/build-apk.yml`)
- 8845c87 → e8bcdca: Bubblewrap'tan elle oluşturulan Gradle projesine geçiş.
- 0fa708c / ae065a6 / 4d3bd22 / 96d962c (Mart 2026): sırasıyla minSdk 21, appcompat, ikonlar, versionCode 2 / 1.0.1, imagemagick. 96d962c, Nisan-Ağustos arasında başarıyla derlenen sürüm.
- **f4c0e58** (2026-12-15): `push` tetikleyicisi kaldırıldı, `setup-android@v3` yerine "runner'da hazır gelen SDK" (`$ANDROID_SDK_ROOT/cmdline-tools/latest/bin` PATH'e ekleniyor) geldi. Bu sürüm hiç koşmadı.

## 4. Güncel yml'in (f4c0e58) statik incelemesi

Kaynak olarak koşuların kendi imajı olan `actions/runner-images` deposu `ubuntu26/20261129.15` etiketindeki `images/ubuntu/Ubuntu2604-Readme.md` kullanıldı (yerelde okundu).

| # | Nokta | Durum |
|---|---|---|
| 1 | `ANDROID_SDK_ROOT` / `ANDROID_HOME` | İkisi de `/usr/local/lib/android/sdk` (Readme, "Environment variables"). f4c0e58'deki `ANDROID_HOME=$ANDROID_SDK_ROOT` satırı zararsız ama gereksiz. **Doğrulandı** |
| 2 | `cmdline-tools/latest` yolu | Logda `Found preinstalled sdkmanager in /usr/local/lib/android/sdk/cmdline-tools/latest` (Pkg.Revision 20.0) görünüyor. Readme: "Android Command Line Tools 20.0". Yol bugün mevcut, ancak Readme'de yol olarak taahhüt edilmiyor, yalnızca bir imaj ayrıntısı. **Doğrulandı (bugün için)**, ileride kırılabilir |
| 3 | `platforms;android-34`, `build-tools;34.0.0` | İkisi de imajda kurulu (Readme: "android-34 (rev 3)", Build-tools "34.0.0"). sdkmanager yine de uzak depoyu okuyor (dl.google.com). **Doğrulandı** |
| 4 | `gradle wrapper --gradle-version 8.2` | Runner'daki Gradle ile çalışıyor. 26.04 imajında bu **Gradle 9.9.3**, Ağustos'taki 24.04 imajında (`ubuntu24/20260816.277`) **9.7.0** idi. Yani adım AGP 8.2.0 içeren projeyi Gradle 9.x ile yapılandırıyor. Ağustos'ta 9.7.0 ile başarılı oldu (run 32564695587 success, adımda `|| true` yok). 9.9.3 ile de çalışması beklenir **[Tahmin]**, ama sonuç imaj güncellemesine bağlı. **Kırılgan** |
| 5 | AGP 8.2.0 / Gradle 8.2 / JDK 17 / compileSdk 34 | AGP 8.2 sürüm notlarına göre en düşük Gradle 8.2, JDK 17, varsayılan build-tools 34.0.0, desteklenen en yüksek API 34. Gradle 8.2 JDK 17'de çalışır (Gradle uyumluluk matrisi). Kaynaklar: developer.android.com/build/releases/past-releases/agp-8-2-0-release-notes, docs.gradle.org/current/userguide/compatibility.html. Bu oturumda ağ kısıtı nedeniyle sayfalar yeniden açılamadı: **[Doğrulanamadı — bilgi bu kaynaklardan, bu oturumda yeniden kontrol edilmedi]** |
| 6 | `androidbrowserhelper:2.5.0`, `appcompat:1.6.1` | Nisan-Ağustos arasındaki 21 başarılı derlemede aynı sürümler kullanıldı, yani Google Maven'de mevcutlar. Güncel en son sürüm ve 2.5.0'ın hâlâ sunulup sunulmadığı **[Doğrulanamadı]** (dl.google.com bu oturumdan erişilemedi) |
| 7 | `sudo apt-get install -y imagemagick` (önce `apt-get update` yok) | Readme'de ImageMagick yok, yani adım paketi kuruyor. Taze runner'da apt listesi eski olursa 404 alınabilir. **[Tahmin]** risk |
| 8 | `convert` komutu | Ubuntu 26.04'teki ImageMagick sürümü (6 mı, 7 mi) **[Doğrulanamadı]**. IM7'de `convert` uyumluluk için hâlâ var, ancak "deprecated" uyarısı verir **[Tahmin]** |
| 9 | İkonun canlıdan `curl -L … 2>/dev/null` ile indirilmesi | `-f` olmadığı için 404/HTML yanıtı `icon.png` olarak kaydediliyor, hata ancak `convert`'te ve belirsiz bir mesajla görünüyor. Derleme canlı sitenin o anki durumuna bağlı. Canlı site değişirse ikon da değişir. **Kırılgan** |
| 10 | `actions/checkout@v4`, `actions/setup-java@v4` | Node 20 hedefli. Şimdilik zorla Node 24'te çalışıyor (yalnızca uyarı). İleride kırılabilir **[Tahmin]** |
| 11 | `runs-on: ubuntu-latest` | Kasım 2026'dan beri 26.04'e işaret ediyor (Readme duyurusu). İmaj değişimi tekrar beklenmedik kırılma getirebilir |
| 12 | İmzalama | Debug APK, her koşuda runner'ın o koşuya özel debug anahtarıyla imzalanıyor. Telefondaki mevcut TWA farklı bir anahtarla imzalıysa yeni APK onun **üzerine kurulamaz** (imza uyuşmazlığı). Kaldırıp yeniden kurmak gerekir. Bu, CEO'nun mevcut kurulumunu ilgilendiren bir karar, bkz. §7 |
| 13 | Digital Asset Links | Depoda `.well-known/assetlinks.json` yok. Proje sitesi (`calojemax.github.io/tradejournal`) alan adının köküne de yazamıyor. TWA doğrulaması büyük olasılıkla zaten başarısız, uygulama adres çubuğuyla (Custom Tab) açılıyor **[Tahmin]**. Bu inceleme bunu değiştirmiyor |

## 5. Yapılan onarım (commit 1)

Yalnızca `.github/workflows/build-apk.yml` değişti (+18/−7):

1. **SDK kurulumu:** runner yoluna elle PATH eklemek yerine `android-actions/setup-android@be39fa834029ff78f1a44aa3bb0819b8fc2bd8fd # v4.0.4`, `packages: 'platform-tools'`. Kök nedeni (`tools` paketi) upstream'in kendi düzeltmesiyle kaldırıyor. SHA'ya sabitlendi, `cmdline-tools/latest` imaj ayrıntısına bağımlılık da kalkıyor.
2. **Gradle sabitleme:** `gradle/actions/setup-gradle@e8fca55a592a1b6a1217db26eec54c8faaf5aceb # v6.5.0`, `gradle-version: '8.2'`. Bu sayede mevcut `gradle wrapper --gradle-version 8.2` adımı runner'daki 9.x ile değil, Gradle 8.2 ile çalışıyor (madde 4). Wrapper ve derleme adımlarının metni değişmedi.
3. **Küçük sağlamlaştırma:** imagemagick kurulumundan önce `sudo apt-get update` eklendi (madde 7). İkon indirmesi artık `curl -fsSL --retry 3`: 404'te bu adımda açık hatayla düşüyor (madde 9). URL aynı.

Değişmeyenler: tetikleyici (`workflow_dispatch`), "Accept Android licenses" ve "Install SDK components" adımları, "Create TWA Android Project" adımının tamamı (paket adı, versionCode/versionName, URL, manifest, kaynaklar), "Setup Gradle wrapper", "Build debug APK", "Upload APK".

Yerel doğrulama:
- `python3 -c "import yaml; yaml.safe_load(...)"` (PyYAML 6.0.3) dosyayı hatasız ayrıştırdı. Tetikleyici `['workflow_dispatch']`.
- `actionlint v1.7.7` hem yeni hem eski dosyada **0 bulgu** verdi (çıkış 0). Not: shellcheck kurulu olmadığından `run:` betikleri shellcheck ile denetlenmedi.
- Adım adım karşılaştırma: "Create TWA Android Project", "Setup Gradle wrapper", "Build debug APK", "Upload APK" ve tetikleyici main ile **aynı** (True).
- Gerçek derleme yerelde yapılamadı. Bu ortamdan dl.google.com'a erişim yok ve Android SDK kurulu değil. **Onarımın çalıştığı ancak dispatch koşusuyla doğrulanır.**

## 6. Kalan riskler
- AGP 8.2.0 + Gradle 8.2 + androidbrowserhelper 2.5.0 kombinasyonu Ağustos'tan beri derlenmedi. Google Maven'den artefakt indirme sorunu çıkarsa **[Tahmin]** düşük olasılıkla "Build debug APK" adımında görünür.
- `setup-android` v4.0.4, imajdaki 20.0 yerine kendi varsayılanı olan cmdline-tools 15859902'yi (22.0) indiriyor. Bu ek bir indirme ve dl.google.com'a bir bağımlılık daha getiriyor.
- `convert` (ImageMagick sürümü) ve Node 20 hedefli `checkout@v4` / `setup-java@v4` uyarıları duruyor. Kapsamı küçük tutmak için bunlar yükseltilmedi.
- İkon hâlâ canlı siteden indiriliyor. Canlı site ulaşılamazsa derleme düşer (artık açık mesajla).
- `setup-gradle` Gradle kullanıcı ev dizinini önbelleğe alıyor ve job summary yazıyor. İkisi de zararsız, ama Actions önbellek kotasını biraz kullanır.
- İmza ve kurulum: §4 madde 12.

## 7. Nasıl test edilir (Patron kararı; ben tetiklemedim)
1. Bu commit'i Patron onayıyla `app-store` dalına al (ör. `git cherry-pick <sha>` ya da `apk-inceleme` dalını birleştir) ve push et. `workflow_dispatch` olduğu için push iş akışını **tetiklemez**.
2. Tetikleme (iki yoldan biri):
   - Arayüz: Actions → "Build TradeLog APK" → "Run workflow" → Branch: **app-store** → Run.
   - CLI: `gh workflow run build-apk.yml --ref app-store` ya da REST: `gh api -X POST repos/calojemax/tradejournal/actions/workflows/build-apk.yml/dispatches -f ref=app-store`.
   Not: GitHub, `workflow_dispatch` iş akışının **varsayılan dalda** (main) da tanımlı olmasını ister. main'de zaten `workflow_dispatch` olan sürüm var, yani app-store'u `--ref` ile seçmek mümkün ve koşu app-store'daki yml ile çalışır.
3. İzleme: `gh run list --workflow=build-apk.yml --branch app-store -L 1`, ardından `gh run view <id> --log-failed`.
4. Başarı ölçütleri:
   - "Setup Android SDK" logunda `sdkmanager tools` satırı **olmamalı**, yalnızca `platform-tools` görünmeli.
   - "Setup Gradle wrapper" logunda Gradle 8.2 kullanılmalı (`gradle --version` çıktısı / "Welcome to Gradle 8.2").
   - "Find APK" adımı `twa-app/app/build/outputs/apk/debug/app-debug.apk` göstermeli, artefakt olarak `TradeLog-APK` yüklenmeli.
5. APK'yı kontrol etme (isteğe bağlı, cihaza kurmadan): `aapt2 dump badging app-debug.apk | head -3` → `package: name='com.tradelog.app' versionCode='2' versionName='1.0.1'`.
6. **Telefona kurma kararı CEO'nundur.** Yeni debug APK farklı bir anahtarla imzalı olacağı için mevcut TWA'nın üzerine kurulamaz (§4 madde 12). Kişisel kullanımı etkilememek için cihaza kurmadan yalnızca derlemenin başarısını doğrulamak yeterli.

## 8. Aşama 3 (Capacitor iş akışı) için notlar
- `android-actions/setup-android` v3 kullanılmamalı. v4'ü SHA'ya sabitleyip `packages` açıkça verilmeli, `tools` asla istenmemeli.
- Gradle wrapper (`gradlew`, `gradle-wrapper.jar`, `gradle-wrapper.properties`) **depoya commit edilmeli** (Capacitor bunu `npx cap add android` ile üretir). Runner'daki `gradle` komutuna hiç güvenilmemeli. `gradle/actions/setup-gradle` yalnızca önbellek ve wrapper doğrulaması için kullanılmalı.
- Capacitor'ın istediği AGP / Gradle / JDK / compileSdk üçlüsü, AGP sürüm notlarındaki uyumluluk tablosuyla birlikte sabitlenmeli. Play Store hedef API şartı yıllık yükseliyor, targetSdk 34 mağaza için muhtemelen yetersiz **[Tahmin — Play hedef API politikası ayrıca doğrulanmalı]**.
- `runs-on` sabit bir imaj etiketiyle (ör. `ubuntu-24.04`) verilmeli ki `ubuntu-latest` geçişleri sürpriz yaratmasın.
- İkon ve kaynaklar canlıdan indirilmemeli, depoda tutulmalı.
- Ayrı paket adı (com.tradelog.app **değil**) ve CEO'nun GitHub Secrets'a ekleyeceği **sabit bir yükleme anahtarı** ile release imzalama yapılmalı. Debug anahtarına güvenilmemeli. Anahtar asla depoya ya da loga girmemeli.
- Tetikleyici `workflow_dispatch` (ve gerekirse yalnızca `app-store` dalında `push`) olmalı. main'e push'ta tetiklenmemeli.
- `actions/checkout`, `actions/setup-java` gibi eylemler Node 24 hedefli güncel sürümlerle ve SHA'ya sabitlenmiş halde kullanılmalı.
