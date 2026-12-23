# Aşama 2 Raporu — Yeniden yapılandırma (Vite)

Tarih: 2026-12-23 · Dal: `app-store` · Hazırlayan: Patron

## Özet

Tek dosyalık `index.html` (~188 KB) Vite derlemesine ve 43 modüle bölündü. Dış CDN'lere bağımlılık kalktı, uygulama çevrimdışı tam çalışıyor. Canlıdaki P0 veri hataları acil düzeltmeyle main'e alındı. Kalan veri hataları ve iki ürün kararı `app-store` dalında uygulandı.

**Test durumu:**
- 282 otomatik test yeşil; A2-12 tekrar koşularında (2.562 yürütme) dalgalanma yok. G-38-41 (dar ekran başlığı, kırpma kutusu, anlaşılmaz giriş hatası, takılı senkron durumu) kapanışta düzeltildi.
- Üretim derlemesi için 5 ayrı test, ağ kapalıyken.
- Eski sürümlerin verisiyle ileri ve geri uyumluluk kanıtlandı.

**Dokunulmayanlar:**
- **main:** Yalnızca CEO onaylı acil düzeltme main'e gitti (8e2fdd9, 2026-12-23).
- **Canlı site ve TWA:** Acil düzeltme dışında aynen çalışıyor.
- **Gerçek Firestore:** Hiç dokunulmadı.

## Ne yapıldı

| Kart | Sonuç | Rapor |
|---|---|---|
| Acil düzeltme | Hesap sızıntısı (G-19) ve 4 kâr/zarar hatası; main'e alındı | `acil-duzeltme-p0.md` |
| 1 | Playwright altyapısı, sahte Firebase, P0 duman seti | `asama2-kart1-test-raporu.md` |
| 2 | Vite iskeleti (derleme kaynakla bayt bayt aynı) | `asama2-kart2-vite-iskeleti.md` |
| 3 | CSS ayrımı, tek modül + `window` köprüsü | `asama2-kart3-css-legacy-modul.md` |
| 4 | 43 modül, durum deposu, döngüsel import yok | `asama2-kart4-moduller.md` |
| 5 | Firebase/Cropper/SheetJS/fontlar npm'de; ilk yük JS ~516 → ~166 KB gzip; çevrimdışı kırpma ve Excel | `asama2-kart5-bagimliliklar.md` |
| 6 | Görsel ezilmesi, XSS, bozuk veriyle açılmama, silinen işlemin geri dönmesi, ön hesap hataları; iki ürün kararı | `asama2-kart6-veri-hatalari.md` |
| 7a | Firestore kalıcı önbellek, hesaplar arası temizlik | `asama2-kart7a-onbellek.md` |
| 8 | SW güncelleme akışı ("Yeni sürüm hazır" şeridi), manifest `start_url`, temizlik | `asama2-kart8-sw-manifest.md` |
| 10 | "P&L'i yeniden hesapla" aracı (önizleme, onay, otomatik yedek), maskable ikon, CI önizleme artefaktı | `asama2-kart10-araclar.md` |
| A2-08 | Eski veri uyumluluğu (canlı main ve acil düzeltme öncesi) | `asama2-uyumluluk.md` |
| A2-12 | Tam regresyon, üretim yoklaması, mobil görünüm | `asama2-test-raporu.md` |
| A2-23 | APK iş akışı onarıldı (önceden var olan sorun); CI'da başarılı | `apk-is-akisi-inceleme.md` |

**CEO ürün kararları (uygulandı):**
- **Kalandan büyük kısmi çıkış:** Uyarılır ve engellenir. Birim `$`.
- **JSON yedek:** Girişsiz kullanıcılar da alabilir.

## Veri uyumluluğu (kural 3)

- **Değişmeyenler:** Mevcut alanlar ve anahtarlar silinmedi, adı değişmedi, otomatik göç yok.
- **Yeni anahtarlar:**
  - `tradelog_fit_{uid}`: yalnızca büyük görselli işlemlerde.
  - `tradelog_v3_bozuk`: yalnızca bozuk eski veri varsa.
  - `tradelog_fscache_owner`.
- **Eski veri → yeni uygulama:** Canlı main'in ürettiği veri yeni uygulamada birebir açılıyor.
- **Geri dönüş:** Yeni uygulamanın verisi eski main'de açılıyor. Tek fark: büyük görselli işlemlerde görsel kalitesi düşüyor, veri kaybı yok.

## Açık riskler

1. **main'e birleşme ön koşulu:** `app-store`'daki kaynak `index.html` artık derlenmeden çalışmıyor. GitHub Pages kaynağı "dal"dan "GitHub Actions + `dist/`"e çevrilmeden birleşirse canlı site kırılır (A2-20; repo ayarı + CEO onayı).
2. **Firestore maliyeti:** Kalıcı önbelleğin gerçek Firestore'da tasarruf sağladığı **doğrulanamadı**. Emülatör ikinci açılışta yine her şeyi gönderdi. Kalıcı çözüm, görselleri belgeden çıkarmak (A2-31). Önbellek cihazda +250-325 MB yer tutabilir [Tahmin].
3. **SheetJS 0.18.5:** Bilinen iki açık var. Uygulama yalnızca yazdığı için risk düşük; yükseltme kararı bekliyor (A2-29).
4. **Doğrulanmayanlar:**
   - **WebKit:** Testlerde yok; iOS'a özgü tarih ayrıştırma riski (G-31) kapsanmıyor.
   - **Gerçek ortam:** Gerçek Google girişi, gerçek cihaz ve gerçek Firestore test edilmedi (kural 2 gereği).
5. **Firestore kuralları:** Repoda yok, konsoldaki metin görülmedi (A2-10). Aşama 3'teki hesap silme ve App Check işleri için gerekli.
6. **Kısmi çıkış + giriş fiyatı:** Kısmi çıkışlı işlemde giriş fiyatı düzenlenince eski kısmi kâr/zararlar eski fiyatla kalıyor (A2-30, ürün kararı).

## CEO'dan istenenler

**Aşama 2 kapanışı için**
1. Aşama 2 onayı ve Aşama 3'e geçiş onayı.
2. Firestore kurallarının metni ve Auth yetkili alan adları (CEO ofis oturumuna yapıştıracak).
3. Kararlar:
   - A2-29 SheetJS yükseltmesi;
   - A2-30 kısmi çıkış + giriş fiyatı davranışı;
   - A2-31 görselleri belgeden çıkarma yönü;
   - APK iş akışı onarımının main'e alınması (yalnızca `.github/workflows/build-apk.yml`).
4. (Bilgi) `app-store`'un main'e birleşmesi bu aşamada **önerilmiyor**. Önce Pages kaynağının değişmesi ve CEO'nun yeni sürümü önizlemede denemesi gerekir. Önizleme paketi CI'da `tradelog-dist` artefaktı olarak duruyor.

**Aşama 3 kapısında**
1. **Kalıcı paket adı (A3-00):** Kural 5 gereği mevcut TWA'nın `com.tradelog.app` adı kullanılamaz.
   - Öneri: `com.calojemax.tradelog` ya da kurum alan adı varsa `com.<alanadi>.tradelog`.
   - Paket adı yayından sonra **değiştirilemez**.
2. **Uygulama adı:** Mağazada ve ana ekranda görünecek ad. Mevcut TWA "TradeLog"; ayırt etmek için geçiş döneminde farklı bir ad düşünülebilir.
3. **Firebase konsolu (kural 4; her birini uygulamadan önce etki notuyla sunacağız):**
   - yeni Android uygulamasının Firebase projesine eklenmesi ve SHA-1/SHA-256 parmak izleri;
   - App Check'in izleme modunda açılması.
4. **Android yükleme anahtarı:** CEO üretir ya da biz üretip yalnızca GitHub Secrets'a koyarız. Kullanılacak adlar: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Değerler hiçbir zaman sohbete ya da repoya konmaz.
5. **Blaze plan kararı:** Storage (A3-08) ve olası temizlik fonksiyonu için.

## Aşama 3 görev kartları (özet)

Aşama 3'te Play hesabı gerekmiyor. Çıktı, cihazda ve emülatörde test edilen imzalı bir AAB.

| Kart | Rol | Hedef | Bağımlılık | Başarı ölçütü |
|---|---|---|---|---|
| 3.1 Capacitor kabuğu | MOB | `capacitor.config` (appId = onaylı paket adı, `webDir: dist`), Android projesi targetSdk 36, ikonlar/splash; Capacitor'da SW kaydı kapalı | A3-00 | Emülatörde açılır, 275 web testi yeşil kalır |
| 3.2 Modüler Firebase + yerel Google girişi | KV | Compat → modüler SDK; `@capacitor-firebase/authentication` (skipNativeAuth + signInWithCredential); web akışı korunur | 3.1, CEO konsol onayı | Emülatörde giriş (test hesabıyla); web testleri yeşil; mevcut veri biçimi aynı |
| 3.3 Yerel eklentiler | MOB | Filesystem + Share (Excel/JSON), Camera (görsel), geri tuşu, mobilde "Ekrandan al" gizleme | 3.1 | TR-243/244 cihazda elle geçer |
| 3.4 Hesap silme | KV | Uygulama içi silme (Firestore `users/{uid}` + Auth) + web silme sayfası | 3.2 | Yalnızca Firebase Emulator'da test (kural 2) |
| 3.5 App Check (izleme modu) | KV | Play Integrity + web reCAPTCHA; zorlama yok | 3.2, CEO onayı | Etki notu CEO'ya sunulmuş; emülatörde token alınıyor |
| 3.6 İmzalı AAB iş akışı | MOB | GitHub Actions: Secrets'tan keystore, versionCode otomasyonu, AAB artefaktı | 3.1, CEO Secrets | CI'da imzalı AAB üretilir; anahtar repoda yok |
| 3.7 Storage tasarımı | KV | Görselleri Storage'a taşıma tasarımı ve emülatörde göç testi; gerçek veride göç yok | 3.2, CEO kararı (A2-31) | Emülatörde ileri/geri göç testi |
| 3.8 Android regresyonu | TK | Emülatör + elle test listesi (14 madde), WebKit ekleme denemesi | 3.1-3.6 | Test raporu |
| 3.9 TWA ile yan yana | MOB + MU | Ayrı paket, mevcut TWA aynı kalır; veri taşıma yolu (JSON yedek / bulut) kullanıcı rehberi | A3-00 | Aynı cihazda iki uygulama birlikte çalışır |

Onay olmadan Aşama 3'e geçilmeyecek.
