# Aşama 3 — Kart 3.9 (A3-11): Mevcut TWA ile yan yana çalışma ve geçiş planı

Dal: `kart39-yan-yana` (`app-store` bc4bf30'dan). **Yalnızca belge.** Kod, iş akışı, `main`, `docs/BACKLOG.md` değişmedi. Push yapılmadı. Gerçek Firebase projesine ya da konsola erişilmedi (kural 2, 4).

**Yöntem:** Statik kod okuması: `app-store` çalışma ağacı ve `origin/main` (9a41759, canlı site ve TWA'nın açtığı kod), `git show` ile okundu. Raporlar: Kart 3.1, A2-08 (uyumluluk), Kart 7a (önbellek), Aşama 1 mağaza kuralları ve Firebase denetimi. Cihazda deneme yapılmadı.

**Etiketler:** Kaynak gösterilmeyen tahminler **[Tahmin]**, kontrol edilemeyen bilgiler **[Doğrulanamadı]** olarak işaretli.

---

## 0. Özet: CEO'nun bilmesi gereken 5 nokta

1. **İki uygulama aynı telefonda sorunsuz durur, verileri ayrıdır.** Paket adları farklı: TWA `com.tradelog.app`, yeni uygulama `com.calojemax.tradelog` (geçici). TWA'nın verisi Chrome'da `calojemax.github.io` kökeninde durur. Yeni uygulamanın verisi kendi WebView'unda, `https://localhost` kökenindedir. Biri diğerinin verisini göremez, silemez, güncelleyemez.
2. **Önemli bulgu:** Canlı sitede (`origin/main`) girişsiz kullanıcı için **"⇅ YEDEK" düğmesi yok**. Bu düğme yalnızca `app-store` dalında var (Kart 6, G-20). Canlıda JSON yedek yalnızca ☁ menüsünde çıkıyor, menü de yalnızca girişliyken açılıyor (`origin/main:index.html:1119-1120, 1193-1197`). Yani bugün **girişsiz TWA kullanıcısının yerel verisini yeni uygulamaya taşıyacağı bir düğme yok.** Çözüm seçenekleri §2.3'te. Hepsi CEO kararı gerektiriyor.
3. **Aynı hesapla iki uygulama aynı buluta yazabilir.** Çakışma çözümü işlem (belge) bazında "son gönderen kazanır" kuralına dayanıyor. Farklı işlemlerde sorun yok. **Aynı işlem iki cihazda çevrimdışıyken düzenlenirse** bir taraftaki değişiklik kaybolabilir. Silinen bir işlem de geri gelebilir (§1.4). Bu risk bugün iki telefon ya da telefon+bilgisayar arasında da var; yeni bir risk değil, sadece kullanım sıklığı artabilir.
4. **TWA Play'de değil.** `build-apk.yml` yalnızca elle tetiklenen bir **debug APK** üretiyor (`assembleDebug`, artefakt 30 gün). Bu yüzden TWA kullanıcılarına mağaza üzerinden bildirim ya da güncelleme gönderilemez. Bildirim ancak (a) kişisel iletişimle ya da (b) canlı siteye eklenecek bir şeritle yapılabilir. (b) main değişikliği demek, yani CEO onayı gerekir (kural 1).
5. **Yeni uygulamanın kalıcı paket adı `com.tradelog.app` OLMAMALI** (A3-00 için öneri). TWA'yla aynı ad olursa iki uygulama aynı telefonda yan yana duramaz, kural 5 bozulur (§1.1).

---

## 1. Aynı telefonda iki uygulama

### 1.1 Paket adı ve kurulum

| | Mevcut TWA | Yeni uygulama (Capacitor) |
|---|---|---|
| Paket | `com.tradelog.app` (`build-apk.yml`: `applicationId "com.tradelog.app"`) | `com.calojemax.tradelog` **GEÇİCİ** (`capacitor.config.json` `appId`; Kart 3.1 §2, A3-00) |
| Ad (ikon altı) | `TradeLog` (`android:label="TradeLog"`, `strings.xml app_name`) | `TradeLog` (`capacitor.config.json` `appName`) |
| İkon | Canlı sitedeki `icons/icon-512.png` (`build-apk.yml` "Download app icon") | Aynı kaynak: `icons/icon-512.png` + maskable (Kart 3.1 §3, `scripts/android-ikonlar.py`) |
| İçerik | Canlı URL `https://calojemax.github.io/tradejournal/`, Chrome üzerinden (`DEFAULT_URL`) | APK içindeki `dist/`, WebView'da `https://localhost` (Kart 3.1 §4) |
| İmza / dağıtım | Debug anahtarı, Play'de değil | Şimdilik debug (android.yml), ileride Play App Signing (A3-09) |

Paket adları farklı olduğu için iki uygulama aynı cihaza birlikte kurulur. Biri diğerini güncellemez ya da kaldırmaz (Kart 3.1 §5).

**A3-00 uyarısı:** Kalıcı paket adı `com.tradelog.app` seçilirse Android yeni uygulamayı TWA'nın güncellemesi sayar. İmza anahtarları farklı olduğu için kurulum "imza uyuşmuyor" hatasıyla reddedilir. Kullanıcı önce TWA'yı kaldırmak zorunda kalır. Bu kural 5'e aykırı **[Tahmin: Android'in aynı paket + farklı imza davranışı; cihazda denenmedi]**. Öneri: farklı bir kalıcı ad seçilsin (örn. şu anki `com.calojemax.tradelog` ya da CEO'nun alan adına göre başka bir ad).

### 1.2 Ad ve ikon ayrımı önerisi

**Sorun:** Bugün iki ikon da birebir aynı görünür, ikisinin altında da "TradeLog" yazar. Telefonda Chrome'dan "Ana ekrana ekle" ile kurulmuş bir PWA varsa üçüncü bir "TradeLog" ikonu da olabilir (`manifest.json short_name: "TradeLog"`). PWA, TWA ve Chrome sekmesi aynı kökeni, yani **aynı veriyi** paylaşır. Yeni uygulamanın verisi ise ayrıdır.

Aynı ad ve ikon kullanıcıyı şaşırtır **[Tahmin, kullanıcı deneyimi değerlendirmesi]**:
- Kullanıcı yeni uygulamayı açıp "işlemlerim kayboldu" sanabilir, çünkü girişsiz yerel veri yeni uygulamada yoktur.
- Bir işlemi bir uygulamaya, ertesi gün başka bir işlemi öbürüne girebilir. Girişsizse veri iki yere bölünür.
- Yanlış uygulamayı kaldırabilir. TWA'yı kaldırmak verisini doğrudan silmez, çünkü veri Chrome'dadır. Ama kullanıcı bunu bilmez (§1.3).

**Öneri (aşamalı):**

| Dönem | Yeni uygulama adı (`appName`) | İkon | TWA |
|---|---|---|---|
| Dahili test (debug APK) | `TradeLog Test` | İkonda köşede "β" / "TEST" rozeti **[öneri; ikon betiğine küçük ek, ayrı kart]** | Değişmez (kural 1) |
| Kapalı test (Play) | `TradeLog Beta` | Rozetli | Değişmez |
| Üretim | `TradeLog` (kalıcı ad) | Rozetsiz, son ikon | Değişmez. Şaşırma riski bildirim ve rehberle azaltılır (§3) |

- `appName` değişikliği tek satırdır: `capacitor.config.json` + `node scripts/android-kimlik.mjs` (Kart 3.1 §2). Paket adından farklı olarak sonradan değiştirilebilir. Mağazadaki ad Play Console'da ayrıca girilir.
- TWA'yı "TradeLog (Eski)" diye yeniden adlandırmak mümkün, ama önermiyorum: build-apk.yml değişikliği (kural 1, CEO onayı), yeni debug APK'nın dağıtımı ve imza farkı yüzünden kaldır-yeniden kur gerekebilir **[Tahmin: Kart 3.1 §5 — runner'da debug anahtarı kalıcı değil]**. Kaldır-yeniden kur da kullanıcıyı ayrıca şaşırtır.
- Android launcher uzun adları kısaltır (`TradeLog B…`) **[Tahmin]**. Kısa tutulmalı.

### 1.3 Veri ayrı mı? Evet.

| | TWA (ve aynı telefondaki Chrome sekmesi / PWA) | Yeni uygulama |
|---|---|---|
| Köken | `https://calojemax.github.io` (Chrome profili) | `https://localhost` (uygulamanın kendi WebView'u) |
| İşlemler | IndexedDB `trades/all`, `tradelog_v3*` | Aynı anahtar adları, ama **ayrı depo** |
| Firebase oturumu | Chrome'da (`firebaseLocalStorageDb`) | WebView'da, ayrı. Yeni uygulamada ayrıca giriş gerekir |
| Firestore önbelleği | Eski main kalıcı önbellek açmıyor (A2-08 §5) | `enablePersistence` açık, `tradelog_fscache_owner` ile sahip denetimi (Kart 7a §3) |

Kaynaklar: Kart 3.1 §5 ("Veri paylaşılmaz"), A2-08 §5 ("Mağaza uygulamasında origin farklı olacak, yerel depo hiç taşınmayacak").

Sonuçları:
- Yeni uygulama ilk açılışta **boştur**. Taşıma bulutla ya da JSON'la yapılır (§2).
- **TWA'yı kaldırmak verisini silmez**, çünkü veri Chrome'dadır. Chrome kaldırma anında "site verisini temizle" önerisi gösterebilir **[Doğrulanamadı: Chrome/android-browser-helper sürümüne bağlı; cihazda denenmedi]**. Bu yüzden rehberde "TWA'yı ancak taşımayı doğruladıktan sonra kaldırın" yazmalı.
- **Yeni uygulamayı kaldırmak onun yerel verisini siler** (WebView verisi uygulamayla birlikte gider) **[Tahmin: Android'in uygulama verisi davranışı]**. Girişsiz kullanıcı kaldırmadan önce JSON yedek almalı.
- Kural 3 bu ayrımdan etkilenmez: anahtarlar ve biçim aynı, yeni uygulama eski kayıtları birebir okuyor (A2-08 §3, testler 3–12).

### 1.4 Aynı Firebase hesabıyla iki istemci aynı buluta yazarsa

İki uygulama aynı Google hesabıyla aynı Firebase projesine girerse aynı `uid`'yi alır ve aynı `users/{uid}/trades` koleksiyonunu okuyup yazar **[Tahmin: Firebase'in proje içi kullanıcı kimliği davranışı; bu oturumda belgeden okunmadı. Yeni uygulamanın aynı projeye bağlanacağı `src/config/firebase-config.js`'ten görülüyor]**. Bu durum bugün iki telefonla ya da telefon+bilgisayarla yaşanan çoklu cihaz kullanımıyla aynıdır. A2-08 testleri 13–16, eski main ile yeni kodun aynı bulutta birbirini bozmadan çalıştığını (0 yazma, çoğalma yok, hash'ler aynı) taklit bulutla kanıtladı.

**Mevcut çakışma kuralı** (kod: `src/sync/firebase.js:252-330`; aynı satırlar canlıda `origin/main:index.html:1336` civarında):
- Birim **işlem**dir (her işlem ayrı belge, `{data, u}`; Firebase denetimi B15–B17). Alan düzeyinde birleştirme yok, belgenin tamamı yazılır (`set`, merge yok).
- `u` / `_u`, **gönderim anında** cihaz saatiyle konuyor (`t._u = Date.now()`, firebase.js:367). Düzenleme anında konmuyor. Başka hiçbir yerde `_u` yazılmıyor (grep).
- Gelen değişiklikte: yerel kopya değişmemişse buluttaki alınır. Yerel kopya kirliyse ve `yerel _u > bulut u` ise yerel kalır, sonra gönderilir. Aksi halde **buluttaki yerelin üstüne yazılır** (firebase.js:285-287).

**Riskler** (kod okumasından çıkarım; gerçek iki cihazla **test edilmedi** **[Doğrulanamadı]**):

| # | Senaryo | Sonuç | Olasılık |
|---|---|---|---|
| Ç1 | İki uygulamada **farklı** işlemler eklenir ya da düzenlenir | Sorun yok, ikisi de buluta gider ve iki tarafa da gelir | Yaygın, güvenli |
| Ç2 | **Aynı** işlem iki uygulamada, ikisi de çevrimiçiyken art arda düzenlenir | Son gönderilen kazanır, öbür taraf onu alır. Düzenlemeler birkaç saniye arayla yapılırsa birinin değişikliği sessizce kaybolur | Düşük |
| Ç3 | Aynı işlem A'da **çevrimdışı** düzenlenir, bu arada B'de düzenlenip gönderilir | A çevrimiçi olunca anlık görüntü önce gelir. A'nın yerel `_u`'su **son gönderim zamanıdır**, düzenleme zamanı değil, bu yüzden B'ninkinden eskidir. Sonuç: **A'nın gönderilmemiş düzenlemesi buluttakiyle ezilir** (firebase.js:285-287) | Düşük–Orta (telefonda çevrimdışı kullanım yaygın) |
| Ç4 | İşlem A'da silinir, B'de aynı işlem çevrimdışı düzenlenmiştir | B'de `removed` gelir. Yerel kopya kirli olduğu için silinmez, sonra B onu yeniden gönderir: **silinen işlem geri gelir** (firebase.js:267-270, 362-376) | Düşük |
| Ç5 | Cihaz saatleri farklı | `_u` karşılaştırması cihaz saatine dayanıyor. Saati ileri olan cihaz Ç3'te haksız yere kazanabilir **[Tahmin]** | Düşük |
| Ç6 | 🗑 SIFIRLA girişliyken | Buluttaki bütün işlemler silinir, **iki uygulamadan da gider**. Uyarı metni zaten var ("Bulut hesabındaki veriler de silinir — tüm cihazlardan kaybolur!", `src/storage/reset.js:12`, canlıda aynı) | Düşük, etkisi büyük |
| Ç7 | Büyük görselli işlem (> 950 KB) | Yeni uygulama buluta küçültülmüş kopya gönderir (G-17). TWA (eski main) bu işlemi alınca yerel kopyasını küçültülmüş haliyle değiştirir, ama buluta yazmaz (A2-08 §4.2, test 17). Kalite düşer, veri kaybı yok | Orta (görselli kullanıcıda) |
| Ç8 | İki uygulamada aynı anda farklı hesaplar | Her uygulamanın kendi oturumu var, birbirini etkilemez. Hesap değiştirme koruması her uygulamada ayrı çalışır (A2-08 test 19) | Düşük |

**Öneriler:**
1. **Kullanıcı rehberi (bugün yapılabilir, kod değişikliği yok):** "Geçiş döneminde tek bir uygulamada veri girin. Diğerini yalnızca bakmak için kullanın." ve "Uygulama değiştirmeden önce ☁ menüsünde ✓ Senkronize yazısını görün."
2. **Teknik (ayrı kart, CEO onayıyla, kural 3'e uygun):** `_u`'yu düzenleme anında da güncellemek Ç3'ü büyük ölçüde kapatır. Alan adı değişmez, yalnızca değeri daha erken konur. Eski main bunu aynı alan olarak okur. Ç4 için silme işaretleri (tombstone) gerekir; bu daha büyük bir iş. İkisi de bu kartın kapsamı dışında, **öneri** olarak not edildi.
3. Ç3/Ç4 için Firebase Emulator'la iki istemcili test (yalnızca emülatör, kural 2), A3-10 regresyonuna eklenebilir.

---

## 2. Veri taşıma yolları ve kullanıcı rehberi

### 2.1 Yolların karşılaştırması

| Yol | Kimin için | Görseller | Bugün çalışıyor mu? |
|---|---|---|---|
| (a) Bulut: aynı Google hesabıyla giriş | Girişli kullanıcı | Bulut kopyası. 950 KB'ı aşan işlemlerde küçültülmüş (G-17). Küçültmeye rağmen sığmayan işlem buluta hiç gitmez (`trade too large, skipped`, firebase.js:371) | **Hayır, henüz değil.** Yeni uygulamada Google girişi Kart 3.2 / A3-03'e bağlı. WebView'da `signInWithPopup` çalışmıyor (Kart 3.1 §4) |
| (b) JSON yedek | Herkes | **Orijinal kalitede.** Görseller işlem içinde data URL olarak yedeğe girer (`JSON.stringify(trades)`, `src/features/export/json-backup.js:12`) | Kısmen: TWA'da indirme yalnızca **girişliyken** yapılabiliyor (§2.3). Yeni uygulamada geri yükleme dosya seçiciye, indirme A3-04'e bağlı |

Uyumluluk kanıtı: eski main'de indirilen yedek, yeni uygulamada birebir geri yükleniyor ("✓ 7 eklendi, 0 güncellendi"; A2-08 test 21, TR-245). Bulut yolu ile giriş, yeniden giriş ve eski çıkıştan kalan veri: A2-08 testleri 13–15. İkisi de **taklit bulutla** yapıldı. Gerçek Firebase oturumuyla deneme yapılmadı **[Doğrulanamadı]** (A2-08 §5).

### 2.2 Rehber (a): Girişli kullanıcı — bulutla taşıma

*Ön koşul: Yeni uygulamada Google girişi çalışıyor olmalı (A3-03). Rehber o zaman yayınlanmalı.*

1. **Eski uygulamada (TradeLog / TWA)** sağ üstteki **☁** düğmesine dokunun. Açılan menüde durumun **"✓ Senkronize"** olduğunu görün. "Bekleyen" ya da hata görünüyorsa **⟳ Şimdi eşitle**'ye dokunup bekleyin. İnternet bağlantısı olmalı.
2. (Önerilir, güvenlik için) Aynı menüde **⬇ JSON yedek indir**'e dokunun. Dosya `tradelog-yedek-YYYY-AA-GG.json` adıyla İndirilenler klasörüne kaydedilir.
3. **Yeni uygulamayı** açın. Üst çubuktaki **☁ GİRİŞ** düğmesine dokunun ve eski uygulamada kullandığınız **aynı Google hesabını** seçin.
4. İşlemleriniz birkaç saniye içinde gelir. Başlıktaki işlem sayısını, kazanma yüzdesini ve net P&L'i eski uygulamadakiyle karşılaştırın.
5. Görselli birkaç işlemi açıp görsellerin geldiğini kontrol edin. Çok büyük görsellerin bulutta küçültülmüş kopyası tutulur, yeni uygulamada biraz daha düşük çözünürlükte görünebilir. Orijinal kalite isterseniz 2. adımdaki yedeği yeni uygulamada **⬆ Yedekten geri yükle** ile yükleyin (☁ menüsünde).
6. Bundan sonra **yalnızca bir uygulamada** veri girin (§1.4). Eski uygulamayı bir süre silmeyin.

### 2.3 Rehber (b): Girişsiz kullanıcı — JSON yedekle taşıma

**Engel:** Kart görev tanımı TWA'da "⇅ YEDEK" düğmesini varsayıyor. Ama TWA canlı siteyi (main) açıyor ve **canlıda bu düğme yok**. Canlı üst çubukta yalnızca `☁ GİRİŞ`, `🗑 SIFIRLA`, `↓ EXCEL` var (`origin/main:index.html:390-392`). JSON yedek düğmeleri ☁ menüsünde, menü de girişsiz kullanıcıda açılmıyor; dokununca giriş başlıyor (`syncButtonClick`, `origin/main:index.html:1193-1197`). "⇅ YEDEK" `app-store`'da eklendi (`index.html:29`, `src/ui/sync-menu.js:17-27`, G-20/TR-157) ama main'e alınmadı. Excel dışa aktarma geri yüklenemez; uygulamada Excel içe aktarma yok (grep).

**Seçenekler (CEO kararı, K2):**

| | Seçenek | Ne gerekir | Etkisi |
|---|---|---|---|
| B1 | `app-store` web sürümünü main'e almak (Aşama 2 birleşmesi) | CEO onayı (kural 1). Uyumluluk kanıtı hazır (A2-08 §3: birleşmeye veri açısından engel yok) | TWA ve web'de "⇅ YEDEK" görünür. Aşama 2 düzeltmeleri de canlıya çıkar, SW önbelleği `tradelog-v3` → `v4` olur (Kart 8). Geri dönüş testli (A2-08 test 16) |
| B2 | Yalnızca "⇅ YEDEK" düğmesini main'e küçük bir yama olarak eklemek | CEO onayı (kural 1). Küçük ama main'de ayrı bir kod yolu demek | Riski küçük, ama `app-store` ile main arasında ikinci bir fark daha oluşur |
| B3 | Kod değişikliği yok: kullanıcı TWA'da **bir kez giriş yapar** | Hiçbir şey | Yerel veri kullanıcının kendi bulut hesabına gönderilir, sonra (a) yolu ya da menüdeki ⬇ JSON yedek kullanılır. Kullanıcı istemiyorsa (bulut kullanmak istemeyen kullanıcı) uygun değil |

**Öneri:** B1. Zaten planlı bir birleşme ve test kanıtı var. B1'e kadar girişsiz kullanıcıya B3 anlatılır.

**Rehber metni (B1 sonrası için):**

1. **Eski uygulamada (TradeLog / TWA)** üst çubuktaki **⇅ YEDEK** düğmesine dokunun.
2. Açılan menüde **⬇ JSON yedek indir**'e dokunun. "✓ Yedek indirildi (N işlem)" mesajını görün. Dosya İndirilenler klasörüne `tradelog-yedek-YYYY-AA-GG.json` adıyla kaydedilir.
3. **Yeni uygulamayı** açın. Üst çubuktaki **⇅ YEDEK** düğmesine dokunun.
4. **⬆ Yedekten geri yükle**'ye dokunun ve dosya seçicide İndirilenler'den az önce indirdiğiniz dosyayı seçin.
5. "N işlem içeren yedek yüklensin mi? … Hiçbir şey silinmez." sorusuna **Tamam** deyin. "✓ N eklendi, 0 güncellendi" mesajını görün.
6. Başlıktaki işlem sayısını, kazanma yüzdesini ve net P&L'i eski uygulamadakiyle karşılaştırın. Görselli birkaç işlemi açın.
7. Bundan sonra **yalnızca yeni uygulamada** veri girin. Yedek dosyasını bir süre saklayın. Aynı yedeği ikinci kez yüklemek çoğaltma yapmaz, aynı işlemleri günceller (`restoreJsonBackup`: kimliğe göre eşleştirme).

*B1 öncesi (B3) metni:* 1–2 yerine: "☁ GİRİŞ'e dokunun, Google hesabınızla girin. ☁ menüsünde ✓ Senkronize yazısını görün. İsterseniz ⬇ JSON yedek indir." Ardından §2.2'nin 3. adımından devam edilir.

### 2.4 Görseller ve bilinen sınırlar (A2-08 notları dahil)

- **JSON yedek görsellerin orijinalini taşır.** Dosya büyük olabilir: işlem başına görseller onlarca–yüzlerce KB (Kart 12 ölçümleri). Yüzlerce görselli işlemde yedek onlarca MB'a çıkabilir **[Tahmin]**. Telefonda belleği zayıf cihazlarda `JSON.parse` yavaşlayabilir **[Tahmin]**.
- **Bulut yolu, büyük görselli işlemlerde küçültülmüş kopyayı taşır** (G-17, 950 KB sınırı; Kart 12 tablosu: 1280/0,6 → 640/0,45). En küçük adımda bile sığmayan işlem buluta hiç gitmez. Bu durumda yalnızca JSON yolu taşır.
- **Yeni uygulamada JSON indirme** (`<a download>` + blob) WebView'da çalışmayabilir **[Doğrulanamadı]** (Kart 3.1 §7 madde 8). Filesystem + Share ile A3-04'te çözülecek. Yeni uygulamadan geri dönüş yedeği alabilmek için A3-04 gerekli.
- **Yeni uygulamada geri yükleme** `<input type="file">` ile yapılıyor. Capacitor WebView dosya seçiciyi destekliyor **[Tahmin: cihazda denenmedi; Kart 3.1 §7 madde 8 elle testte]**.
- **Taklit bulut:** A2-08'in tüm bulut kanıtları taklit Firestore'la. Gerçek Auth oturumu ve gerçek Firestore önbelleği taşınması denenmedi (A2-08 §5).
- **G-14:** Eski sürümde bütün işlemlerini tek tek silmiş kullanıcıda eski main işlemleri `tradelog_v3`'ten geri getirir, yeni uygulama getirmez (A2-08 §4.3). Taşımada farklı origin olduğu için `tradelog_v3` hiç taşınmaz. Bu fark taşımayı etkilemez.
- **Taslak ve kompakt tercih** JSON'da yok (yedek yalnızca `trades` dizisi). Kaydedilmemiş taslak yeni uygulamaya geçmez, kompakt mod yeniden seçilir.
- **Tersine taşıma** (yeni → TWA): aynı yollarla mümkün. Yeni uygulamanın yazdığı veriyi eski main aynen okuyor (A2-08 test 16).

---

## 3. Geçiş takvimi önerisi

### 3.1 Doğrulanan durum: TWA Play'de değil

`build-apk.yml` (main ile `app-store`'da aynı):
- Tetikleme yalnızca `workflow_dispatch` (elle).
- Derleme `./gradlew assembleDebug`. Release ya da AAB yok, imza anahtarı Secrets'tan gelmiyor.
- Çıktı `TradeLog-APK` artefaktı, `retention-days: 30`.
- `versionCode 2`, `versionName "1.0.1"`.

Firebase denetimi B13 de aynı sonuca varıyor (`assetlinks.json` yok, yalnızca debug). Play'de yayında olmadığı bu oturumda Play Console'dan **doğrulanamadı**, ama depoda Play'e yükleme yapabilecek bir iş akışı yok.

Sonuçları:
- TWA'yı kim kullanıyor, bilinmiyor. APK elle dağıtılmış. Kullanıcı sayısı **[Doğrulanamadı]** (CEO ve yakın çevresi olduğu tahmin ediliyor **[Tahmin]**).
- Play'den otomatik güncelleme ya da "bu uygulama yerine şunu kullanın" bildirimi **yok**.
- TWA'nın içeriği canlı siteden geldiği için web'deki her değişiklik TWA'ya da yansır (`build-apk.yml` başındaki not).

### 3.2 Aşamalar

Süreler göreli verildi. Tarihler CEO'nun hesap türü ve tester kararına bağlı.

| Aşama | Ne olur | TWA / web | Önkoşul | Süre |
|---|---|---|---|---|
| **G0 — Dahili test** (şimdi) | Debug APK (`android.yml`) ofis ve CEO cihazında, TWA'nın yanında. Ad `TradeLog Test` | Değişmez | Kart 3.1 ✅ | Sürüyor |
| **G1 — Giriş ve dışa aktarma** | Yerel Google girişi (A3-03), Filesystem/Share (A3-04), hesap silme (A3-06) | Değişmez | Firebase'e Android uygulaması + SHA (K4) | A3-03/04/06 tahminleri: 1,5 + 1,5 + 1,5 gün (BACKLOG) |
| **G2 — Kapalı test** | İmzalı AAB (A3-09), Play kapalı test kanalı. Ad `TradeLog Beta`. Tester'lar TWA'yı silmeden kurar | Değişmez. Tester'lara §2 rehberi verilir | Play hesabı, Secrets, A3-10 regresyonu | Kişisel hesapta **en az 14 gün, 12+ tester** (mağaza kuralları §2, **[Doğrulanamadı]**). Yaklaşık 3–5 hafta ("Riskler" madde 5, **[Tahmin]**) |
| **G3 — Üretim** | Play'de yayın. Ad `TradeLog` | TWA çalışmaya devam eder (kural 5). Web, K3 kararına göre | Üretim başvurusu onayı | — |
| **G4 — TWA kullanıcılarına bildirim** | Kişisel mesaj (öneri) ve/veya canlı sitede yalnızca TWA'da görünen şerit: "TradeLog artık Play Store'da. Verinizi taşıma rehberi: …" | Şerit main değişikliği demek (kural 1, CEO onayı). TWA'da algılama `document.referrer` = `android-app://com.tradelog.app` ile yapılabilir **[Tahmin: TWA'nın bilinen davranışı, denenmedi]** | G3 + K3 | — |
| **G5 — TWA emekliliği** (isteğe bağlı) | TWA'nın yeni sürümü derlenmez. Kullanıcılar kendileri kaldırır | TWA canlı URL'yi açtığı sürece **çalışmaya devam eder**. Web kapatılırsa TWA da çalışmaz | K3 | CEO kararı |

### 3.3 Web sürümünün durumu (K3: CEO kararı)

TWA, canlı web sürümünün bir kabuğudur. Web hakkındaki karar TWA'yı doğrudan belirler.

| Seçenek | Açıklama | Artıları | Eksileri / etkisi |
|---|---|---|---|
| **W1 — Web kalıcı kalır** (öneri) | calojemax.github.io/tradejournal ve mağaza uygulaması aynı koddan (Vite `dist`) yayınlanır | Masaüstü/bilgisayar kullanımı sürer. iOS yayını yokken iPhone kullanıcıları web'i kullanır. TWA kendiliğinden çalışmaya devam eder. Kural 5 ile tam uyumlu | İki yayın hedefi: web için SW/önbellek (Kart 8), uygulama için AAB. Web'de de App Check (A3-07, reCAPTCHA) ve hesap silme sayfası gerekir. Mağaza için hesap silme web sayfası zaten zorunlu (mağaza kuralları §4) |
| **W2 — Web yalnızca okuma/yönlendirme** | Web'de veri girişi kapatılır, "uygulamayı indirin" + JSON yedek indir kalır | Tek aktif istemci, Ç1–Ç5 riskleri azalır | Masaüstü kullanıcısı kaybolur. TWA da salt okunur olur. main'de büyük değişiklik (kural 1) |
| **W3 — Web kapatılır** | Pages yayını durdurulur | En az bakım | **TWA bozulur.** Girişsiz web/TWA kullanıcısının verisi Chrome'da kalır ve taşıma düğmesi erişilemez hale gelir (veri kaybı riski). Önerilmez. En azından G4 bildirimi ve uzun bir geçiş süresi gerekir |

Not: Barındırma kararı (GitHub Pages → Firebase Hosting / özel alan adı, Firebase denetimi R9 ve soru 8) web'in kökenini değiştirirse TWA ve web'in yerel verisi de yeni kökene **taşınmaz**. Aynı JSON/bulut yolu gerekir. Bu, ayrı bir geçiş planı ister.

---

## 4. Firebase Auth ayarları ve yerel uygulama (K4: CEO kararı)

Kural 4 gereği aşağıdakiler **öneridir, uygulanmadı**. Konsol görülmedi; mevcut değerler (yetkili alan adları listesi, API anahtarı kısıtları) **[Doğrulanamadı]** (Firebase denetimi §Yöntem, soru 3 ve 6 hâlâ açık).

| # | Ayar (konsol yolu) | Neden | Mevcut kullanımı nasıl etkiler |
|---|---|---|---|
| F1 | Firebase → Proje ayarları → **Android uygulaması ekle**. Paket = kesin `appId` (A3-00 kararından **sonra**; paket adı Firebase'de sonradan değiştirilemez **[Tahmin]**) | Yerel Google girişi (`@capacitor-firebase/authentication`, Firebase denetimi §6.1) ve `google-services.json` (Secrets: `GOOGLE_SERVICES_JSON_BASE64`) | Web uygulaması kaydı ve web kullanıcıları etkilenmez. Projeye yeni bir istemci eklenir **[Tahmin: Firebase'in uygulama ekleme davranışı]** |
| F2 | Android uygulamasına **SHA-1 ve SHA-256** parmak izleri: debug (yerel/CI testi), upload anahtarı, **Play App Signing** anahtarı (Play Console → Uygulama bütünlüğü) | Google girişi için Android OAuth istemcisi SHA-1 ister. App Check Play Integrity SHA-256 ister (denetim §5.3) | Yeni OAuth istemcisi oluşur, web OAuth istemcisi değişmez **[Tahmin]**. CI'daki debug anahtarı kalıcı değilse debug SHA'sı her koşuda değişir (Kart 3.1 §5) → test için sabit bir debug keystore'u Secrets'a koymak gerekebilir |
| F3 | Authentication → Settings → **Yetkili alan adları**: `localhost` | Yerel akışta `skipNativeAuth: true` + `signInWithCredential` kullanılıyor, popup/redirect yok. Yetkili alan adı denetimi popup/redirect akışlarında yapılır, bu yüzden **büyük olasılıkla gerekmez** **[Tahmin]**. Firebase yeni projelerde `localhost`'u varsayılan olarak ekler **[Tahmin]**. Önce listeye bakılmalı, gerekmiyorsa eklenmemeli | `localhost` eklemek, herhangi bir yerel geliştirme sunucusundan popup girişine izin verir. Riski küçüktür, ama gereksizse eklenmemeli. `calojemax.github.io` listede kalmalı, **kaldırılırsa web ve TWA girişi bozulur** |
| F4 | Google Cloud → API anahtarı kısıtları | Kart 3.1 §4: anahtarda HTTP referrer kısıtı varsa `https://localhost`'tan Firestore/Auth istekleri reddedilebilir **[Doğrulanamadı]**. Çözüm: Android için ayrı anahtar (paket + SHA kısıtlı, `google-services.json` ile gelir) ya da referrer listesine `https://localhost/*` eklemek | Mevcut anahtara dokunmadan Android için ayrı anahtar kullanmak, web/TWA'yı **hiç etkilemez** (öneri). Mevcut anahtarın kısıtını değiştirmek web'i bozabilir, dikkat |
| F5 | Authentication → Sağlayıcılar: Google (zaten etkin, B7) | Değişiklik yok | — |
| F6 | App Check (A3-07): Android'de Play Integrity, web'de reCAPTCHA. Önce **izleme modu** | Kötüye kullanıma karşı (R6) | **Zorunlu moda geçmek, App Check SDK'sı olmayan istemcileri reddeder: canlı web ve TWA (eski main) da buna dahil.** Web'e SDK eklenmeden (main değişikliği) zorunlu kılınmamalı. Geçiş döneminde yalnızca izleme |

Firestore kuralları: yeni uygulama aynı `users/{uid}/trades` yolunu kullandığı için **değişiklik gerekmez** (Kart 3.1: Firebase bu kartta değişmedi).

---

## 5. Riskler ve CEO'dan istenen kararlar

### 5.1 Riskler

| # | Risk | Olasılık | Etki | Önlem |
|---|---|---|---|---|
| R1 | Girişsiz TWA kullanıcısının verisini taşıyacak düğme canlıda yok (§2.3) | Kesin (bugünkü durum) | Yüksek (taşınamayan veri) | K2: B1 (main birleşmesi) ya da B3 rehberi |
| R2 | Aynı ad ve ikon yüzünden yanlış uygulamaya veri girmek ya da "veri kayboldu" sanmak | Orta **[Tahmin]** | Orta | §1.2 ad/rozet önerisi, rehber, "tek uygulamada veri girin" |
| R3 | İki istemcide aynı işlem çevrimdışı düzenlenince değişiklik kaybı (Ç3) ya da silinenin geri gelmesi (Ç4) | Düşük–Orta | Orta | Rehber. Ayrı kart: `_u`'yu düzenleme anında güncellemek; emülatörde iki istemcili test |
| R4 | Kalıcı paket adı `com.tradelog.app` seçilirse yan yana kurulum imkânsız | Karara bağlı | Yüksek (kural 5) | K1: farklı paket adı |
| R5 | Yeni uygulama kaldırılınca girişsiz yerel veri gider | Orta **[Tahmin]** | Yüksek | Rehber; yeni uygulamada JSON indirme (A3-04) |
| R6 | API anahtarı referrer kısıtı yerel uygulamayı engeller | Bilinmiyor **[Doğrulanamadı]** | Yüksek (bulut çalışmaz) | F4: konsolda kontrol, Android'e ayrı anahtar |
| R7 | App Check zorunlu yapılırsa TWA/web bulutu kesilir | Karara bağlı | Yüksek | F6: geçişte yalnızca izleme |
| R8 | Web kapatılırsa (W3) TWA bozulur, Chrome'daki girişsiz veri erişilemez olur | Karara bağlı | Yüksek | K3: W1 |
| R9 | Bulut yolunda büyük görseller küçülür, sığmayan işlem buluta gitmez | Orta (görselli kullanıcıda) | Düşük–Orta | Rehberde JSON'u da önermek; A3-08 Storage planı kalıcı çözüm |
| R10 | TWA kullanıcı listesi bilinmiyor, bildirim herkese ulaşmayabilir | Orta | Düşük–Orta | G4: kişisel iletişim + (onaylanırsa) yalnızca TWA'da görünen şerit |
| R11 | Kanıtların hepsi taklit bulut ve masaüstü Chromium'da; gerçek cihaz ve gerçek Firebase'de denenmedi | — | Orta | A3-10 cihaz regresyonuna §2 akışları ve Ç1–Ç4 eklenmeli (emülatörde) |

### 5.2 CEO'dan istenen kararlar

| # | Karar | Seçenekler | Öneri |
|---|---|---|---|
| **K1** (A3-00) | Kalıcı paket adı ve uygulama adı | `com.calojemax.tradelog` / başka bir ad. **`com.tradelog.app` değil** (R4) | Geçiş dönemi adları: `TradeLog Test` → `TradeLog Beta` → `TradeLog` |
| **K2** | Girişsiz TWA kullanıcısı için JSON yedek yolu | B1 `app-store` web'ini main'e almak / B2 yalnızca düğme yaması / B3 kod yok, bir kez giriş | B1 (kural 1: açık onay gerekir) |
| **K3** | Web sürümünün geleceği | W1 kalıcı / W2 salt okunur / W3 kapat | W1 |
| **K4** | Firebase konsol ayarları (kural 4) | F1 Android uygulaması, F2 SHA'lar, F3 `localhost` (gerekiyorsa), F4 API anahtarı, F6 App Check izleme | F1 + F2 + F4 (ayrı Android anahtarı). F3 yalnızca liste kontrolünden sonra ve gerekirse. F6 yalnızca izleme |
| **K5** | TWA kullanıcılarına bildirim yöntemi | Kişisel mesaj / sitede TWA'ya özel şerit (main değişikliği) / ikisi | Kişisel mesaj. Kullanıcı sayısı fazlaysa şerit |
| **K6** | TWA'nın geleceği | Olduğu gibi kalsın (yeni derleme yok) / ileride emekli edilsin | Olduğu gibi kalsın. Web açık kaldıkça çalışır, bakım gerektirmez |
| **K7** | (Bilgi talebi) Firebase konsolundaki yetkili alan adları listesi ve API anahtarı kısıt türü | Ekran görüntüsü ya da evet/hayır | F3/F4'ü kesinleştirmek için gerekli (denetim soru 3, 6) |
| **K8** (isteğe bağlı) | Çakışma iyileştirmesi (`_u`'yu düzenleme anında güncellemek) ayrı kart olsun mu? | Evet / hayır | Evet, G2'den önce. Kural 3'e uygun (alan değişmiyor) |

---

## Kaynaklar (depoda)

- `.github/workflows/build-apk.yml`: TWA paket, ad, URL, `assembleDebug`, `workflow_dispatch`
- `capacitor.config.json`; `docs/raporlar/asama3-kart31-capacitor.md` §2, §4, §5, §7
- `src/sync/firebase.js:157-161` (popup/redirect), `:252-330` (anlık görüntü/çakışma), `:340-376` (gönderim, `_u`, G-17)
- `src/features/export/json-backup.js`; `src/ui/sync-menu.js:17-27`; `index.html:29, 765`; `src/sync/status.js:43-44`
- `origin/main:index.html:390-392, 1115-1122, 1193-1197, 1336, 3373-3384` (canlı sürüm)
- `src/storage/reset.js:11-21`; `manifest.json`
- `docs/raporlar/asama2-uyumluluk.md` §2 (testler 13–17, 21), §4.2, §4.3, §5
- `docs/raporlar/asama2-kart7a-onbellek.md` §1, §3
- `docs/raporlar/asama1-magaza-kurallari.md` §2, §4, "Riskler"
- `docs/raporlar/asama1-firebase-denetimi.md` B7, B12, B13, B15–B18, §5.3, §6.1, sorular 3, 6, 8, 11, 12
- `docs/BACKLOG.md` A3-00…A3-11 (yalnızca okundu)
