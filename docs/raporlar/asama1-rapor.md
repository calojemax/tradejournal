# Aşama 1 Raporu — Hazırlık ve denetim

Tarih: 2026-12-21 · Dal: `app-store` · Hazırlayan: Patron

## Ne yapıldı

| Çıktı | Rol | Dosya |
|---|---|---|
| İş listesi (Aşama 1-7, rol, süre, bağımlılık) | Patron | `docs/BACKLOG.md` |
| Mağaza kuralları doğrulaması | Mağaza ve Uyum | `docs/raporlar/asama1-magaza-kurallari.md` |
| Regresyon test listesi (181 vaka) | Test ve Kalite | `docs/TEST-LISTESI.md` |
| Firebase denetimi | Kimlik ve Veri | `docs/raporlar/asama1-firebase-denetimi.md` |
| Vite geçiş planı (34 modül, 13 kart) | Mimari ve Web | `docs/raporlar/asama1-vite-gecis-plani.md` |

Kod değişmedi. main dalına dokunulmadı. Test: bu aşamada çalıştırılacak test yok (Playwright altyapısı Aşama 2'nin ilk kartı).

## Ana bulgular

**Mağaza kuralları**
- Play hedef API: 31 Ağustos 2026'dan beri yeni uygulama ve güncellemelerde **API 36** zorunlu (developer.android.com, doğrulandı). Planımız uygun. Ağustos 2027'de API 37 bekleniyor; 1 Şubat 2027'den itibaren 16 KB sayfa boyutu desteği gerekiyor.
- Play kapalı test (13 Kasım 2023 sonrası açılan kişisel hesaplar): **12 tester, 14 gün kesintisiz** opt-in. **[Doğrulanamadı]**: Play Yardım sayfası bu ortamdan açılamadı, ikincil kaynaklar ve arama özetleriyle tutarlı. Kurum hesapları muaf görünüyor.
- Apple 4.2.2: Capacitor kabuğu "paketlenmiş web sitesi" sayılabilir, **yüksek risk**. Varlıklar pakete gömülmeli, çevrimdışı çalışmalı, yerel özellikler (paylaşım, kamera, biyometrik kilit, bildirim) eklenmeli.
- Apple 4.8: Google girişi varken eşdeğer gizlilikli ikinci bir giriş zorunlu. Pratikte bu **Apple ile Giriş** demek.
- Apple 5.1.1(v): uygulama içinden kalıcı hesap silme zorunlu; Apple ile Giriş tokenları iptal edilmeli.
- Ek risk: Apple 3.2.1(viii) ve 5.1.1(ix) "trading" algısı nedeniyle. Mağaza metninde "aracı kurum değildir, emir iletmez, yatırım tavsiyesi değildir" açıkça yazılmalı.

**Firebase**
- Veri `users/{uid}/trades/{id}` = `{data: JSON metni, u: zaman}`. Görseller base64 JPEG olarak belgeye gömülü; 950 KB üstünde küçültme zinciri var, **1 MiB sınırı fiilen aşılmıyor** ama görsel kalitesi düşüyor.
- Asıl risk maliyet: kalıcı önbellek kapalı, her açılışta tüm koleksiyon iniyor. Görselli 500 işlemde Spark planının aylık indirme kotası tek kullanıcıda ~40 açılışta doluyor [Tahmin].
- Firestore kuralları repoda yok, App Check yok, hesap silme yok, CDN betiklerinde bütünlük doğrulaması (SRI) yok.
- Apple token iptali: Kimlik ve Veri mühendisi Firebase'in `revokeAccessToken` işlevinin yeterli olduğunu (anahtar Firebase konsolunda durur, kendi sunucumuz gerekmez), Mağaza mühendisi sunucu gerektiğini yazdı. Patron kararı: Firebase yolu tercih edilecek, Aşama 5'te (A5-04) gerçek cihazda doğrulanacak. Yarım kalan silmeleri temizlemek için Cloud Function (Blaze) yine önerilir.

**Canlı uygulamada bulunan hatalar** (Test ve Firebase denetiminden, kodda kısmen doğrulandı)
- **P0 — hesap değiştirme sızıntısı:** Aynı cihazda başka hesapla girilince önceki hesabın işlemleri yeni hesabın bulutuna yükleniyor.
- **P0 — P&L bozulmaları:** kısmi çıkış sonrası tam kapatmada realize kâr/zarar kayboluyor (`closeTrade`); düzenlemede P&L 0'a dönüyor; yön değişiminde eski WIN/LOSS kalıyor; kısmi çıkış sonrası kademe eklemede boyut yanlış.
- **P1:** yerel görsel orijinali bulut küçültmesiyle eziliyor; kaçışsız `innerHTML` (kötü niyetli JSON yedeğiyle XSS); bozuk `tradelog_v3` uygulamayı açılmaz yapıyor; çevrimdışıyken kırpma/Excel çöküyor; manifest `start_url` site köküne işaret ediyor; tarihler UTC yüzünden gece yarısından sonra önceki güne yazılıyor.
- Toplam 36 gözlem `docs/TEST-LISTESI.md` "Gözlemler" bölümünde.

**Mimari**
- 112 fonksiyon, ~37 global, 144 satır içi işleyici. İki `<script>` bloğu ortak global kapsamı paylaşıyor, bu yüzden bölme sırası kritik: önce tek modül ve `window` köprüsü, sonra durum deposu, en son bölme.
- Tek `dist/` ve `base: './'` ile hem Pages hem Capacitor beslenecek.
- **Pages tuzağı:** Pages kaynağı "branch" iken Vite kaynağı main'e birleşirse canlı anında kırılır. Birleşmeden önce Pages kaynağı GitHub Actions'a çevrilmeli (repo ayarı, CEO onayıyla).
- Capacitor'da origin değişeceği için yerel veri yeni uygulamaya kendiliğinden geçmez. Göç yolu bulut senkronu ya da JSON yedek olacak (bugün JSON yedek yalnızca giriş yapanlara açık).

## İş listesi özeti

| Aşama | İş gücü [Tahmin] | Not |
|---|---|---|
| 1 Hazırlık | 4 gün | Bitti |
| 2 Vite + hata düzeltmeleri | ~18 gün | 20 görev; canlı hataları burada düzeltilir |
| 3 Capacitor + Android | ~13 gün | Paket adı onayı bu kapıda |
| 4 Play yayını | ~5 gün + ≥14 gün kapalı test | Play hesabı bu aşamadan önce |
| 5 iOS | ~10 gün | Apple hesabı bu aşamadan önce |
| 6 App Store | ~3 gün + inceleme | |
| 7 Ücretli katman | taslak | |

Toplam ≈ 50-55 mühendis-günü, takvim ≈ 8-12 hafta [Tahmin].

## Açık riskler

1. Apple 4.2.2 reddi (yerel özellik eklenmezse yüksek olasılık).
2. Canlıdaki P0 veri hataları (hesap sızıntısı, P&L) bugün kullanıcıları etkiliyor; düzeltme `app-store` dalında yapılırsa canlıya ancak birleşmeyle ulaşır.
3. Firestore indirme kotası/maliyeti, kullanıcı ve görsel sayısıyla hızla büyür.
4. Konsoldaki Firestore kuralları görülmedi; açık kural varsa veri güvenliği riski.
5. Capacitor'a geçişte yerel verinin taşınması (bulut veya yedek şart).
6. Play kapalı test kuralı birincil kaynaktan doğrulanamadı.

## CEO'dan istenenler

**Şimdi (Aşama 2 için)**
1. Aşama 2'ye geçiş onayı.
2. **Canlı hata kararı:** P0 hatalar (hesap sızıntısı, P&L) için main'e küçük bir acil düzeltme mi yapalım, yoksa Aşama 2 sonunda birleşmeyi mi bekleyelim? (main'e push ancak açık onayınızla.)
3. Firebase konsolundaki mevcut Firestore kurallarının metni (gizli değil; sohbete yapıştırılabilir).
4. Firebase Authentication'daki yetkili alan adlarının listesi.
5. Ürün kararları: girişsiz kullanıcıya JSON yedek açılsın mı; kalandan büyük kısmi çıkış girilirse ne olsun (engelle / tam kapatmaya çevir).
6. (Bilgi) GitHub Pages kaynağının Actions'a çevrilmesi Aşama 2 sonunda onayınızla yapılacak.
7. (İsteğe bağlı) Bu ortamın ağ izinlerine `support.google.com` eklenirse kapalı test kuralı birincil kaynaktan doğrulanır.

**Aşama 3 kapısında**
- Kalıcı paket adı (mevcut TWA `com.tradelog.app` kullanıyor; aynı ad mı yeni ad mı).
- Firebase Blaze plan ve bütçe kararı (Storage göçü ve temizlik fonksiyonu için).
- Android upload keystore'unun GitHub Secrets'a eklenmesi (ad listesi o kapıda verilecek).

**Aşama 4'ten önce**
- Google Play Console hesabı (kişisel ya da kurum; kişiselde 12 tester × 14 gün kuralı, kurumda D-U-N-S gerekir ve 28 güne kadar sürebilir).
- Gizlilik politikası ve hesap silme sayfası için alan adı kararı (GitHub Pages altı da olur).
- Kapalı test için tester listesi (kişisel hesapsa 15-20 kişi öneriliyor).
- Hukuk görüşü (SPK/KVKK) önerilir.

**Aşama 5'ten önce**
- Apple Developer Program üyeliği (yıllık; kurum olarak kayıt için D-U-N-S, web sitesi ve kurum e-postası).
- App Store Connect API anahtarı ve imza sertifikalarının GitHub Secrets'a eklenmesi.

## Aşama 2 görev kartları

Ayrıntılı 13 kart `asama1-vite-gecis-plani.md` içinde (K1-K13). Özet:

**Kart 1 — Altın taban testleri (Test ve Kalite)**
- Hedef: Mevcut index.html'e karşı Playwright + sahte `window.firebase` ile P0 duman seti (~40 vaka).
- Girdi: `docs/TEST-LISTESI.md`, `index.html`.
- Çıktı: `tests/`, `playwright.config`, CI işi.
- Başarı: P0 seti mevcut sürümde yeşil; bilinen hatalar `test.fail`.
- Sınır: index.html değişmez.

**Kart 2 — Vite iskeleti (Mimari ve Web)**
- Hedef: index.html'i değiştirmeden Vite ile derleyip aynı davranışı almak.
- Girdi: geçiş planı adım 0-2.
- Çıktı: `package.json`, `vite.config`, `dist/`.
- Başarı: Kart 1 testleri `dist/`'e karşı yeşil.
- Sınır: localStorage/IndexedDB anahtarları ve `sw.js` yolu korunur.

**Kart 3 — CSS ayrımı ve tek legacy modül + window köprüsü (Mimari ve Web)**
- Bağımlılık: Kart 2.
- Başarı: Duman testleri yeşil.

**Kart 4 — Durum deposu ve modüllere bölme (Mimari ve Web)**
- Hedef: 34 modüllük yapı, her modül ayrı commit.
- Bağımlılık: Kart 3.
- Başarı: Her commit'te duman testleri yeşil.

**Kart 5 — Bağımlılıkları pakete alma (Mimari ve Web)**
- Hedef: Cropper, SheetJS (resmi tarball), fontlar; xlsx/cropper dinamik import; Firebase 10.12.2 compat npm'den.
- Başarı: Çevrimdışı kırpma/Excel çalışır, ilk yük JS ≤ 170 KB gzip [Tahmin].

**Kart 6 — Veri hataları (Kimlik ve Veri + Mimari ve Web)**
- Hedef: hesap sızıntısı, P&L hataları, görsel ezilmesi, XSS, bozuk veriyle açılış.
- Başarı: İlgili `test.fail` vakaları yeşile döner; eski veriyle açılış testi geçer.

**Kart 7 — Firestore önbellek + kurallar dosyası (Kimlik ve Veri)**
- Hedef: kalıcı önbellek, artımlı senkron, `firestore.rules` + emülatör testi.
- Girdi: CEO'nun ileteceği mevcut kurallar.
- Sınır: Konsola deploy yok; CEO onayıyla yapılır.

**Kart 8 — Service worker ve manifest (Mimari ve Web)**
- Hedef: `tradelog-v3` önbelleği, `start_url` düzeltmesi.
- Başarı: Çevrimdışı açılış testi geçer; mevcut TWA kırılmaz.

**Kart 9 — CI ve Pages önizlemesi (Mimari ve Web)**
- Hedef: `app-store` dalında build + test + önizleme.
- Sınır: main'e ve Pages ayarına dokunulmaz.

**Kart 10 — Aşama 2 tam regresyon raporu (Test ve Kalite)**
- Bağımlılık: Kart 1-9.
