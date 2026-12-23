# Ayrıştırma planı: mağaza uygulaması ayrı repoya

Tarih: 2026-12-23 · Hazırlayan: Patron · CEO talimatı: mağaza uygulaması çalışması canlı uygulamayla aynı yerde yürümeyecek.

## Hedef durum

| | Canlı (bugünkü) | Mağaza uygulaması (yeni) |
|---|---|---|
| Repo | `calojemax/tradejournal` | **`calojemax/tradelog-app`** (öneri, **özel/private**) |
| İçerik | Tek `index.html`, `sw.js`, `manifest.json`, `icons/`, `build-apk.yml` (TWA) | `app-store` dalının tamamı: Vite + modüller, testler, Capacitor/Android, CI, `docs/` |
| Yayın | GitHub Pages (main dalından) + TWA | Mağazalar (Play/App Store); web önizlemesi CI artefaktı |
| Kim değiştirir | Yalnızca CEO onayıyla, acil düzeltmeler | Ofis (tüm Aşama 3-7 işleri) |

Firebase projesi **ortak kalır**. Aynı Google hesabıyla iki uygulama da aynı `users/{uid}` verisini görür; veri taşıma yolu budur. Ayrı proje açılırsa CEO'nun verisi yeni uygulamaya kendiliğinden gelmez. Bu yüzden önerilmez.

## Adımlar

### CEO'nun yapacakları (hesap/kimlik işi; biz yapmayız)
1. GitHub'da boş, **private** bir repo oluştur: `tradelog-app`. README, .gitignore ve lisans eklenmesin; boş olsun.
2. Claude GitHub uygulamasına bu repoya erişim ver (repo ayarlarından ya da https://github.com/apps/claude/installations/select_target). Böylece ofis oturumu repoyu ekleyip push edebilir.
3. İleride: imza anahtarı, App Store Connect anahtarı gibi Secrets'ı **yeni repoya** ekle. Eski repoya ekleme.

### Ofisin yapacakları (CEO repoyu açtıktan sonra)
1. **Taşıma (geçmiş korunur):** `app-store` dalı yeni repoya `main` olarak gönderilir. Tüm commit geçmişi, raporlar ve BACKLOG korunur.
2. **Yeni repoda temizlik (tek commit):**
   - `.github/workflows/build-apk.yml` (TWA, canlıya ait) kaldırılır.
   - İş akışlarındaki `branches: [app-store]` tetikleyicileri `main` olur.
   - `docs/OFIS-KURALLARI.md` güncellenir: "tüm iş `tradelog-app` reposunda; `tradejournal` yalnızca canlı, CEO onayıyla".
   - README yazılır.
3. **CI'ı yeni repoda doğrulama:** web testleri (WebKit dahil), Android debug APK, emülatör duman testi, imzasız AAB. Hepsi yeşil olmadan taşıma tamamlanmış sayılmaz.
4. **Eski repoda `app-store` dalı:**
   - Önce `app-store-son` etiketiyle dondurulur, yeni repoda her şeyin çalıştığı doğrulanır.
   - Ardından CEO onayıyla eski repodan silinir. `kart*`, `apk-inceleme`, `hotfix-p0` gibi yardımcı dallar da temizlenir.
   - main'e dokunulmaz.
5. **Eski repoda kalanlar:** yalnızca canlı dosyalar. Ofis eski repoya yalnızca CEO onaylı acil düzeltmeler için dokunur.

## Değişen kararlar ve etkiler
- **A2-20 (Pages kaynağını Actions'a çevirme):** Artık gerekmiyor. Yeni yapı canlı siteye birleşmeyecek; canlı site eski repoda bugünkü gibi daldan yayınlanmaya devam eder.
- **A3-13 (girişsiz kullanıcı yedek yolu):** "B1 app-store'u main'e almak" seçeneği düşer. Kalan seçenekler:
  - **B2:** Canlıya küçük bir "⇅ YEDEK" yaması (eski repoda, CEO onayıyla).
  - **B3:** Kullanıcı taşımadan önce bir kez giriş yapar.
  - **Öneri:** B2. Değişiklik küçük, testleri yeni repodan alınabilir.
- **Canlıdaki düzeltmeler iki tarafa da işlenir:** Bugünkü Cropper hatası gibi canlı düzeltmeler eski repoda yapılır. Yeni repoda karşılığı varsa ayrıca port edilir; yapılar farklı olduğu için birebir cherry-pick olmaz. Her canlı düzeltmede "yeni repoda karşılığı" maddesi BACKLOG'a eklenir.
  - Cropper örneği: yeni repoda G-22 zaten Kart 5'te çözülmüştü (Cropper npm'de, SW ön önbellekte). Yalnızca yedek yol ve hata mesajı port edilir.
- **Uyumluluk testleri:** Yeni repodaki eski sürüm fikstürleri (`tests/fixtures/legacy/main-8e2fdd9.index.html` vb.) kopya olarak durur, eski repoya bağımlılık yoktur. Canlıya yeni düzeltme girince fikstür güncellenir. Böylece "yeni uygulama canlının ürettiği veriyi okur" kanıtı sürer.
- **Bu oturum:** Şu an yalnızca `calojemax/tradejournal` reposuna erişebiliyor. CEO repoyu açıp Claude uygulamasına erişim verince repo oturuma eklenir ve taşıma yapılır.
- **Firebase:** Ortak proje, aynı kurallar. Kural değişiklikleri (K7) iki uygulamayı birlikte etkiler. Etki notunda her zaman "canlı site ve TWA nasıl etkilenir" bölümü olur.

## Riskler
- **Taşıma sırası:** Taşıma sırasında eski repodaki `app-store`'a commit gelirse kaybolabilir. Taşıma anında başka iş yürütülmez.
- **Secrets:** Yeni repoda Secrets olmadan imzalı AAB üretilmez. İş akışı imzasız derler ve yeşil kalır.
- **Artefaktlar:** Eski repodaki Actions artefaktları (APK/AAB) yeni repoya taşınmaz. Süreleri dolunca silinirler; gerekirse yeni repoda yeniden üretilir.

## CEO'dan istenenler
1. Repo adı onayı: `tradelog-app` (ya da başka bir ad) ve **private** olması.
2. Repoyu oluşturup Claude uygulamasına erişim vermek.
3. Taşıma doğrulandıktan sonra eski repodaki `app-store` ve yardımcı dalların silinmesine onay.
4. A3-13 için B2 (canlıya küçük yedek yaması) onayı.
