# Aşama 2 test raporu (A2-12): tam regresyon, kapsam haritası, üretim yoklaması, mobil, A2-33

Tarih: 2026-12-23 · Hazırlayan: TK (Test ve Kalite) · Dal: `app-store` (push yapılmadı) · Taban commit: `464f5e3`

Ortam: Linux konteyner, 4 çekirdek, Node 22, Playwright 1.63.0, yalnızca Chromium (WebKit indirilemedi: Playwright indirme sunucuları bu ortamdan erişilemiyor). Gerçek Firebase/Firestore kullanılmadı: ana takım taklit SDK'lı `dist-test/`'e, üretim yoklaması ağı tamamen kapalı bir tarayıcıda gerçek SDK'lı `dist/`'e karşı koştu.

## 1. Özet

| | Değer |
|---|---|
| Test sayısı (ana takım, `npx playwright test`) | **275** = masaüstü 165 + mobil-pixel7 55 + mobil-iphone14 55 |
| Üretim yoklaması (`npm run test:prod`) | **4** |
| Sonuç | Bütün koşular yeşil. 4 test bilinen hata için `test.fail` (G-38 ×1, G-39 ×3): beklendiği gibi kırmızı, koşuyu kırmıyor |
| Dalgalanma (ana takım) | **0** — 2.562 test yürütmesinde hiç başarısızlık yok (aşağıdaki koşular) |
| Dalgalanma (yeni üretim testi) | Geliştirme sırasında 1 test 15 tekrarda 2 kez düştü; kök neden bulundu ve giderildi (Bölüm 5.3); sonrasında 172/172 |
| P0 kapsamı | 74 P0 vakanın **67'si otomatik**, 1'i kısmen; 6'sı yalnızca cihazda/emülatörde (Bölüm 3) |
| Yeni bulgular | G-38, G-39 (mobil yerleşim), G-40, G-41 (üretim, ağ yok); A2-33'ün kökü test altyapısı (uygulama hatası değil) |

### 1.1 Koşular ve süreler

Süreler `npm test` için derlemeler (vite build ×2 + check:dist) dahildir.

| Koşu | Kod | Sonuç | Süre |
|---|---|---|---|
| `CI=1 npm test` ×3 (taban, bu karttan önce) | `464f5e3` | 152/152 ×3 | 94 s · 97 s · 95 s |
| `npx playwright test --repeat-each=3 --workers=4` (taban) | `464f5e3` | 456/456 | 164 s |
| `CI=1 npm test` ×3 (son hâl) | bu kartın commit'leri | 275/275 ×3 | 151 s · 154 s · 149 s |
| `npx playwright test --repeat-each=3 --workers=4` (son hâl) | aynı | 825/825 | 251 s |
| `CI=1 npm run test:prod` ×3 | aynı | 4/4 ×3 | 7 s · 7 s · 7 s |
| `playwright test -c playwright.prod.config.mjs --repeat-each=10 --workers=4` | aynı | 40/40 (ayrıca düzeltme sonrası 3×40 = 120/120) | 28 s |

En yavaş test 7,1 s (A2-08, eski main ile büyük görsel; zaman aşımı 120 s). Süre artışı (~95 s → ~150 s) mobil projelerden (110 test) geliyor.

## 2. Bu kartta eklenen/değişenler (yalnızca tests/, yapılandırma, CI, belgeler; src/ değişmedi)

| Commit | İçerik |
|---|---|
| `217e0a5` | A2-33: tarayıcıya UTF-8 yerel ayarı (`tests/helpers/browser-env.mjs`, `playwright.config.mjs`), `tests/regression/turkce-yol.spec.mjs` (3 test) |
| `6428c94` | Üretim yoklaması: `playwright.prod.config.mjs`, `tests/prod/uretim.spec.mjs` (4 test), `npm run test:prod`, CI adımı "Üretim yoklaması (dist, ağ kapalı)" |
| `7a5ea56` | Mobil projeler `mobil-pixel7`, `mobil-iphone14`, `npm run test:mobile`, `tests/mobil/yerlesim.spec.mjs` (10 test), `docs/raporlar/ekler/` (31 görsel, ~830 KB) |
| (bu commit) | `docs/TEST-LISTESI.md` §7 kapsam haritası, G-37…G-41, TR-240 ve §6.2 güncellendi; bu rapor |

Not: Üretim yoklaması ayrı yapılandırma dosyasında (`playwright.prod.config.mjs`): sunucu `dist/`'i sunar, ağ kapalı başlatma bayrağı ve SW izni yalnızca orada. Ana yapılandırma `tests/prod/**`'u yok sayar.

## 3. Kapsam haritası özeti

Ayrıntılı tablo (192 satır, her vaka için durum ve spec dosyası): `docs/TEST-LISTESI.md` §7.

| Öncelik | Vaka | Otomatik | Kısmen | Elle / mobil-elle | Kapsam dışı | Otomatik değil (PW'ye uygun, yazılmadı) |
|---|---|---|---|---|---|---|
| P0 | 74 | 67 | 1 | 5 | 1 | 0 |
| P1 | 83 | 18 | 0 | 6 | 0 | 59 |
| P2 | 35 | 5 | 0 | 2 | 0 | 28 |
| **Toplam** | **192** | **90** | **1** | **13** | **1** | **87** |

Sayım kuralı: test başlığında TR numarası, ya da vakanın `[G-xx]` hatası başlıkta, ya da dosyada vakaya ayrılmış blok yorumu varsa "otomatik". §3'teki eski sayım (181 vaka / 67 P0) Bölüm 4.5'in 11 vakasını ve sonradan değişen öncelikleri içermiyor.

**Otomatik olmayan P0'lar ve nedenleri:**

| Vaka | Durum | Neden |
|---|---|---|
| TR-186 Android uygulama içinde giriş | elle | Gerçek Google hesabı ve cihaz; Capacitor'da native giriş gerekecek (G-36). Taklitle giriş akışı TR-181/185'te otomatik |
| TR-187 iOS PWA/Safari'de giriş | elle | Gerçek hesap ve iOS cihaz; WebKit bu ortamda yok |
| TR-203 iki gerçek cihaz uçtan uca | elle | Gerçek Firestore gerekir (kural 2): yalnızca sürüm öncesi, CEO onayıyla ve test hesabıyla |
| TR-205 Firestore kuralları | kapsam dışı | Kurallar repoda yok; uygulamada emülatör kancası yok (KV ile) |
| TR-243 Android donanım geri tuşu | elle | Tarayıcı geri davranışı TR-172'de otomatik; donanım tuşu/Capacitor `backButton` yalnızca cihazda |
| TR-244 dosya indirme (mobil) | elle | Masaüstü indirmeleri otomatik (TR-151/152, G-20); WebView'da indirme yalnızca cihazda |
| TR-245 origin değişimi ve veri göçü | kısmen | JSON yedekle göç yolu `regression/uyumluluk.spec`'te otomatik; gerçek origin değişimi cihazda |

En büyük otomasyon açığı P1/P2: §2.2 form ayrıntıları (10), §2.9 görsel (11: ekrandan alma, pano, sürükle-bırak), §2.11–2.12 Analiz/Review (13, çoğu bilinen hata: G-06, G-07, G-08, G-10, G-11), §2.4 disiplin uyarıları (5).

## 4. Kapanan hatalar ve onları koruyan testler

| Hata | Kapanış | Test (tests/) |
|---|---|---|
| G-01 kısmi çıkış sonrası tam kapatmada realize P&L kaybı | Acil düzeltme (main'de) | `regression/pnl.spec` G-01b/c/d, `smoke/pozisyon.spec` TR-076 |
| G-02 kısmi çıkış ön hesabında kalan | Kart 6 | `regression/veri-hatalari.spec` (G-02 / TR-065) |
| G-03 kısmi çıkış sonrası kademe boyutu | Acil düzeltme | `regression/pnl.spec` G-03a/b/c, `smoke/pozisyon.spec` TR-056 |
| G-04 kısmi çıkışlı işlemi düzenleyince P&L 0 | Acil düzeltme | `regression/pnl.spec` G-04b/c, `smoke/journal.spec` TR-088 |
| G-05 yön değişiminde eski WIN/LOSS | Acil düzeltme | `regression/pnl.spec` G-05b/c, `smoke/ekleme-hesap.spec` TR-037 |
| Giriş/büyüklük değişince P&L yeniden hesap (acil düzeltme raporu "kalan") | Kart 6 | `regression/veri-hatalari.spec` |
| G-13 XSS | Kart 6 | `regression/veri-hatalari.spec` (G-13) |
| G-14 IndexedDB boşken eski veri dönmesi | Kart 6 | `regression/veri-hatalari.spec` (TR-217), `regression/uyumluluk.spec` (kasıtlı fark) |
| G-15 bozuk `tradelog_v3` ile açılmama | Kart 6 | `regression/veri-hatalari.spec` (TR-216) |
| G-17 bulut küçültmesi yerel orijinali eziyor | Kart 6 | `regression/veri-hatalari.spec` (TR-199), `regression/uyumluluk.spec` |
| G-19 hesap değiştirmede veri sızıntısı | Acil düzeltme | `regression/hesap-degistirme.spec` S1–S6, `smoke/bulut.spec` TR-188 |
| G-20 girişsiz JSON yedek yok | Kart 6 (CEO kararı) | `regression/veri-hatalari.spec` (G-20), `regression/pnl-yeniden-hesap.spec` (TR-157), `prod/uretim.spec` |
| G-22 çevrimdışında kırpma/Excel yok (CDN) | Kart 5 | `smoke/pwa.spec` TR-222 (TR-113 dahil), `prod/uretim.spec` |
| G-23 manifest `start_url`/`scope`, ekran görüntüsü, any/maskable | Kart 8 + Kart 10 (A2-32) | `regression/manifest.spec` TR-230, `mobil/yerlesim.spec` (maskable daire maskesi) |
| G-37 çevrimdışıyken "✓ Senkronize" (TR-198 dalgalanması) | Kart 6 (A2-24) | `regression/veri-hatalari.spec`, `regression/senkron.spec` TR-198 |
| TR-066 / G-28'in kısmi çıkış kısmı: kalandan büyük kısmi çıkış | Kart 6 (CEO kararı) | `regression/veri-hatalari.spec` TR-066 a–d |
| A2-33 Türkçe yollu dosya seçiminde kırpma açılmıyor | Bu kart (test altyapısı) | `regression/turkce-yol.spec` |

## 5. Üretim derlemesi yoklaması (`tests/prod/uretim.spec.mjs`)

### 5.1 Kurulum
- `dist/` (gerçek Firebase 10.12.2 compat SDK'lı üretim çıktısı) yerel sunucuda `/tradejournal/` altında.
- Ağ iki katmanda kapalı: `context.route` uygulama origin'i dışındaki her isteği kaydedip keser (`internetdisconnected`); tarayıcı `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1` ile başlar. Her test sonunda "dış sunucudan yanıt yok" doğrulanır. Gerçek Firebase'e istek ulaşamaz; gerçek veri riski yok.
- Saat sabitlenmez, taklit enjekte edilmez; testin başında taklidin izi olmadığı ve gerçek compat API'nin (`signInWithPopup`, `collection`) yüklü olduğu denetlenir.

### 5.2 Sonuçlar
| Test | Sonuç |
|---|---|
| Girişsiz yerel mod: işlem ekle → TAM KAPAT → JSON yedek, bütün sekmeler | ✅ `pageerror` yok, `console.error` yok, yakalanmamış söz yok. **Girişsiz kullanımda gerçek SDK hiçbir dış sunucuya istek atmıyor** (0 istek) |
| Çevrimdışı ikinci açılış (SW önbelleği; yenileme + yeni sekme) | ✅ stiller ve kayıtlar yerinde, işlem eklenir, konsol temiz |
| ☁ GİRİŞ, sunuculara erişilemezken | ✅ çökme yok; SDK `apis.google.com` betiğini ister (kesilir), uygulama hata bildirimi gösterir, yerel mod sürer. Bulgu G-40: metin "⚠️ Giriş hatası: auth/internal-error" |
| Kalıcı SAHTE oturumla açılış (gerçek SDK'nın kendi saklama biçimiyle, geçersiz jeton) | ✅ SDK `securetoken.googleapis.com`'a jeton yenileme dener (kesilir), Firestore "backend'e ulaşılamadı" günlüğü yazar; uygulama çökmez, işlem eklenir ve IndexedDB'ye yazılır. Bulgu G-41: durum 45 sn sonra hâlâ "⟳ Senkronize ediliyor…" |

Yalnızca uyarı düzeyinde: Firestore `enableIndexedDbPersistence() will be deprecated` uyarısı (A2-18'in seçtiği compat API'den; hata değil).

### 5.3 Dalgalanma ve düzeltme
"Kalıcı oturum" testinin ilk sürümü 5×3 tekrarda 2 kez düştü (oturum açılmamış görünüyordu). Kök neden: sahte oturum kaydı uygulama açıkken yazılıyordu; SDK'nın oturumsuz ilk başlatması kayıtla yarışıp onu silebiliyordu. Düzeltme: kayıt, uygulama çalışmayan aynı origin'li bir sayfada (`manifest.json`) yazılıyor, sonra uygulama açılıyor. Doğrulama gevşetilmedi. Sonrasında 172/172.

## 6. Mobil sonuçlar

### 6.1 P0 duman seti (W3)
`mobil-pixel7` (Chromium, Pixel 7 tanımı) ve `mobil-iphone14` (WebKit yok → Chromium + iPhone 14 viewport/UA/`isMobile`/`hasTouch`): 55 P0 testi (TEST-LISTESI §3 listesi; `smoke/` + `regression/senkron.spec`) her cihazda **55/55**, 3 tam koşu + 3 tekrarda dalgalanma yok. WebKit kurulursa `playwright.config.mjs` iPhone projesini kendiliğinden WebKit'e alır.

### 6.2 Yerleşim (320/360/390 px; `tests/mobil/yerlesim.spec.mjs`, görseller `docs/raporlar/ekler/mobil-<genişlik>-<ekran>.jpg`)
Ölçüm: başlık, ⇅ YEDEK ve bulut menüsü, ekle formu, kontrol listesi, kırpma, Journal, detay, tam kapatma, kısmi çıkış, kademe, Analiz, Review; görünüm alanı dışına taşan öğe, kırpılan düğme metni, sayfanın yatay taşması.

| Sorun | 320 | 360 | 390 | Not |
|---|---|---|---|---|
| **G-38** girişsizken başlık düğmeleri (☁ GİRİŞ, **⇅ YEDEK**, 🗑 SIFIRLA, ↓ EXCEL) sığmıyor | ❌ ↓ EXCEL 31 px taşıyor, sayfa yatay kayıyor | ✅ | ✅ | Girişliyken ⇅ YEDEK gizli → 320'de de sığıyor. Android büyük yazı tipinde 360'ta da taşabilir [Tahmin]. Görsel: `mobil-320-baslik-girissiz.jpg` |
| **G-39** kırpma tuvali ve kutusu kabın 20 px sağına taşıyor | ❌ | ❌ | ❌ | Görselin ebeveyninde `padding:10px`; Cropper 1.6.1 kap genişliğini `offsetWidth` (padding dahil) ile alıyor. Sağ şerit ve sağ tutamaçlar görünmüyor/tutulamıyor. Eski main'de aynı işaretleme ve aynı Cropper sürümü (gerileme değil; eski sürümde ayrıca ölçülmedi). Masaüstünde sorun yok. Görsel: `mobil-360-kirpma.jpg` |
| Modallar, menüler, sekmeler, formlar | ✅ | ✅ | ✅ | Taşma ya da kırpılan düğme metni yok |
| **A2-32** maskable ikon | — | — | — | Daire maskesinde (yarıçap %50) kesilen simge pikseli yok (ölçüldü). Ama simge piksellerinin %14'ü W3C güvenli bölgesinin (yarıçap %40) dışında: daha küçük maske kullanan başlatıcılarda çerçeve köşeleri kesilebilir. 48 px'te "TradeLog" yazısı çok küçük. Görsel: `a2-32-maskable-onizleme.png`. Gerçek başlatıcıda bakılmadı [Doğrulanamadı] |

G-38 ve G-39 `test.fail` olarak işaretli: düzeltilince test "beklenmeyen geçiş" verir ve işaret kaldırılır. Düzeltme önerisi (src'ye dokunmadım): G-38 için başlık düğmelerinin dar ekranda sarılması ya da simgeye inmesi; G-39 için padding'in görselin ebeveyninden bir dış sarmalayıcıya taşınması.

## 7. A2-33 incelemesi: Türkçe karakterli yoldaki dosya seçilince kırpma modalı açılmıyor

**Sonuç: test altyapısı. Uygulama hatası değil.**

- Yeniden üretim: `/tmp/tl-ğüş-…/a.png`, `/tmp/tl-ascii-…/görsel.png` ve `/tmp/tl-é-…/a.png` seçilince modal açılmadı; ASCII yol (boşluklu da) açıldı. Yani sorun Türkçeye değil, **herhangi bir ASCII dışı karaktere** bağlı.
- Sayfa içinde: ASCII dışı yolda `change` olayı hiç tetiklenmiyor, `input.files` boş. Dosya uygulamaya hiç ulaşmıyor.
- Kök neden: konteynerde `LANG`/`LC_*` boş (C/POSIX yerel ayarı). Linux'ta Chromium dosya yolunu süreç yerel ayarıyla çeviriyor; C yerel ayarında ASCII dışı bayt çevrilemiyor ve Playwright'ın `setInputFiles`'ı hata vermeden hiçbir dosya seçmiyor. Aynı testler `LANG=C.UTF-8` ile geçiyor.
- Uygulama tarafı: `src/features/images/screenshots.js` ve `json-backup.js` yalnızca `File` nesnesini `FileReader` ile okuyor; dosya adı ya da yolu işlemiyor, URL üretmiyor. Gerçek kullanıcıda dosya işletim sisteminin seçicisinden gelir; tarayıcı UTF-8 yerel ayarında çalışır.
- Düzeltme (testlerde): Linux'ta yerel ayar UTF-8 değilse tarayıcı `LC_ALL=C.UTF-8` ile başlatılır (`tests/helpers/browser-env.mjs`). Kalıcı test: `tests/regression/turkce-yol.spec.mjs` (Türkçe klasör + dosya adıyla giriş görseli kırp-kaydet, tam kapatma görseli, girişsiz JSON geri yükleme). Ayar kaldırılınca üç test de kırmızı oluyor (doğrulandı), yani test ayarı koruyor.

## 8. Açık hatalar ve riskler

**Bu kartta bulunanlar (src'ye dokunulmadı, düzeltme MW/KV'ye):**
- G-38 (düşük-orta): 320 px'te girişsiz başlık taşıyor.
- G-39 (orta): mobilde kırpma kutusunun sağ kenarı ve tutamaçları görünmüyor.
- G-40 (düşük): çevrimdışı GİRİŞ'te "auth/internal-error" metni.
- G-41 (düşük): sunuculara ulaşılamazken durum "senkronize ediliyor"da kalıyor.

**Önceden bilinen, hâlâ açık (TEST-LISTESI §5):** G-06 ve G-07 (Analiz strateji/Review plan uyumu yanlış alanı okuyor), G-08 (disiplin uyarıları en eski işlemlere bakıyor), G-09 (UTC tarih; `src/`'de hâlâ 8 `toISOString().slice(0,10)`), G-10/11 (Analiz küçükleri), G-12, G-16, G-18 (son yazan kazanır, belgelendi), G-21 (geri yüklemede şema doğrulama), G-24, G-25 (Excel sütunları), G-26 (taslak), G-27, G-28'in kademe kısmı, G-29, G-30, G-31 (iOS tarih ayrıştırma), G-32, G-33 (geri tuşu history), G-34, G-35, G-36 (Capacitor'da popup giriş). Bunların çoğu için §2.4/2.11/2.12'de `test.fail` vakaları henüz yazılmadı. Bu kartta tek tek yeniden denenmedi [Doğrulanamadı]; G-07, G-08, G-09 için koddaki ilgili satırlar değişmemiş.

**Test altyapısı riskleri:**
- WebKit yok: iPhone projesi Chromium'da koşuyor; WebKit'e özgü davranışlar (G-31 tarih ayrıştırma, ITP, `getDisplayMedia` yokluğu) kapsanmıyor. Öneri: CI'ye `npx playwright install --with-deps webkit` eklenirse yapılandırma iPhone projesini kendiliğinden WebKit'e alır (CI'de denenmedi).
- CI iş akışı yerelde YAML olarak ayrıştırıldı; GitHub Actions'ta koşulmadı (push yok) [Doğrulanamadı].
- Bulut testleri taklit SDK'yla; gerçek Auth/Firestore davranışı (kotalar, kurallar, gerçek ağ gecikmesi) yalnızca TR-203'te elle doğrulanabilir.
- Mobil projeler CI süresini yerelde ~55 s uzattı (CI zaman aşımı 20 dk; sorun beklenmez).

## 9. Aşama 3 (Capacitor/Android) için test önerileri

**Elle (gerçek Android cihaz, Capacitor APK; imzalı, sahte/test hesabıyla):**
1. TR-186 native Google girişi (G-36): giriş, çıkış, başka hesapla giriş (G-19 davranışı aynı mı), uygulama öldürülüp açılınca oturum.
2. TR-243 donanım geri tuşu ve geri hareketi: açık modal kapanır, sayfada uygulamadan çıkılmaz; G-33 (tutamakla kapatılan modaldan sonra ilk geri) kontrolü.
3. TR-244 Excel ve JSON indirme: dosya nereye iniyor, paylaş menüsü, Türkçe dosya adı (`İşlemler` sayfası), yeniden yükleme (TR-153) aynı dosyayla.
4. TR-245 göç: TWA'da veri varken Capacitor sürümünü kur; yerel depo boş başlar; JSON yedek → geri yükle ve bulut girişiyle veri gelir; çoğalma yok.
5. TR-112 dosya seçici: galeri, kamera, "Dosyalar"; Türkçe adlı klasörden görsel (A2-33'ün gerçek cihaz karşılığı); büyük görsel (>950 KB, G-17).
6. G-39 kırpma: dokunmatikle sağ kenar ve tutamaçlar tutulabiliyor mu; yakınlaştırma/kaydırma.
7. G-38 ve yazı tipi ölçeği: Android "Yazı tipi boyutu" en büyük, "Ekran boyutu" büyük ayarlarında başlık, sekmeler, modallar; 320–360 dp cihazlar.
8. TR-241 sayısal klavye ve ondalık ayırıcı (tr-TR virgül) giriş/SL/TP/poz alanlarında.
9. Klavye açıkken modal düzeni (92dvh), alt güvenli alan, hareketli gezinme çubuğu, durum çubuğu rengi/çentik.
10. Çevrimdışı: uçak modunda soğuk açılış (Capacitor yerel paket; SW'nin rolü değişir), çevrimdışı işlem ekle → çevrimiçi olunca gönderim (TR-198); kapalı Wi-Fi portalında durum göstergesi (G-41); çevrimdışı GİRİŞ mesajı (G-40).
11. TR-246 arka plan/ön plan: uzun süre arka planda kalınca senkron sürüyor mu, bekleyen gönderim kayboluyor mu.
12. Simge: adaptive/maskable simge farklı başlatıcılarda (Pixel, Samsung One UI) kesiliyor mu (A2-32, güvenli bölge dışı %14).
13. "Ekrandan Al"/"Yapıştır" araç çubuğu mobilde gizli (TR-111); pano izinleri.
14. Firestore kalıcı önbelleği (A2-18) WebView IndexedDB'de: ikinci açılışta okuma sayısı, çıkışta önbellek silinmesi.

**Otomasyon:**
- Capacitor WebView'a Playwright `_android` (deneysel) ile bağlanıp P0 duman setinin bir alt kümesi; olmazsa yukarıdaki liste imzalı elle kontrol listesi olur (TEST-LISTESI §6.6 Aşama 3 kapısı).
- `tests/prod/uretim.spec` Capacitor'ın yerel paketine (ör. `https://localhost`) uyarlanabilir: ağ kapalı açılış ve SDK'nın sunuculara erişemediği durum.
- Firebase Emulator kancası eklenirse TR-205 (kurallar) ve gerçek SDK'yla senkron testleri gece koşusuna alınabilir.

## 10. Yeniden üretme

```
npm ci
CI=1 npm test                                   # ana takım (masaüstü + mobil), 282 test (kapanış eki sonrası)
npx playwright test --repeat-each=3 --workers=4 # dalgalanma avı
npm run test:prod                               # üretim derlemesi, ağ kapalı, 5 test (kapanış eki sonrası)
npm run test:mobile                             # yalnızca mobil P0 duman seti
EKRAN=1 npx playwright test tests/mobil --project=desktop-chromium   # ekran görüntülerini yeniden üret
```

## Kapanış eki (Aşama 2 kapanış: G-38, G-39, G-40, G-41)

Tarih: 2026-12-23 · Dal: `app-store` (push yok). Her hata ayrı commit; her biri için önce eski kodla kırmızı, sonra yeşil olduğu görüldü.

| Hata | Commit | Düzeltme | Koruyan test |
|---|---|---|---|
| G-38 girişsiz başlık 320 px'te taşıyor | `5cd78fc` | `main.css`: ≤400 px ve ≤360 px için düğme iç boşluğu, harf aralığı ve düğme arası daralır (≤360'ta başlık yan boşluğu 12 px). Yazı boyu ve başlık yüksekliği aynı (`.tabs top:106px`). Masaüstü değişmedi | `mobil/yerlesim.spec` 320/360/390, girişli ve girişsiz; `test.fail` kaldırıldı. 320 px'te ↓ EXCEL'in sağ kenarı 308 px (önce 351) |
| G-39 kırpma kutusu kabın 20 px sağına taşıyor | `22ebcc3` | `index.html`: `padding:10px` görselin ebeveyninden dış sarmalayıcıya taşındı | `mobil/yerlesim.spec`: kap ebeveynin ve görünüm alanının içinde, tuval ve kutu kabın içinde, 8 tutamacın merkezi kabın içinde; `test.fail` kaldırıldı |
| G-40 çevrimdışı GİRİŞ "auth/internal-error" | `db1f443` | `firebase.js` `signInErrorMessage`: çevrimdışı ya da `auth/network-request-failed` → "İnternet bağlantısı yok. Bağlanınca tekrar dene."; `auth/internal-error` → "Giriş sunucusuna ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene."; `auth/too-many-requests` ayrı metin; bilinmeyen hatada kod parantez içinde | `regression/baglanti-durumu.spec` (taklit, 5 vaka); `prod/uretim.spec` gerçek SDK: sunuculara ulaşılamıyor (internal-error metni) ve yeni test: tarayıcı çevrimdışı ("İnternet bağlantısı yok") |
| G-41 sunuculara ulaşılamazken "Senkronize ediliyor…"da kalıyor | `690644e` | `status.js`: 'syncing' 15 sn başka duruma geçmezse gösterge "⚠ Bağlantı bekleniyor — sunucuya ulaşılamıyor, bağlanınca gönderilecek", kırmızı nokta; sonraki durum değişikliğinde normale döner. Yalnızca gösterim: `cloud.status` 'syncing' kalır, senkron mantığı aynı. Gösterilen durum `#sync-btn[data-sync-shown]` | `regression/baglanti-durumu.spec` (taklit: ilk sunucu yanıtı bekletilir, saat ileri alınır, sonra sunucu yanıt verir → "✓ Senkronize"; kısa senkronlar bekleme göstergesine düşmez); `prod/uretim.spec` kalıcı sahte oturum testi artık ~15 sn sonra göstergeyi doğruluyor |

Koşular (son hâl): `CI=1 npm test` ×2 → 282/282 ×2 (2,4 dk · 2,6 dk); `CI=1 npm run test:prod` ×2 → 5/5 ×2 (18 s). Derlemelerde uyarı yok. Ana takım 275 → 282 (7 yeni test), üretim 4 → 5. Ekran görüntüleri (`docs/raporlar/ekler/mobil-*.jpg`) yeniden üretildi.

Kalan risk: Android "yazı tipi boyutu" büyük ayarında 320–360 dp cihazlarda başlık yine taşabilir [Tahmin]; §9 madde 7'deki cihaz kontrolü geçerli. G-41'in 15 sn eşiği gerçek kapalı portal/DNS engelinde elle denenmedi [Doğrulanamadı].
