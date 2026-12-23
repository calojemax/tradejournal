# Aşama 3 Ara Raporu — Capacitor ve Android

Tarih: 2026-12-23 · Dal: `app-store` (dd08d6f) · Hazırlayan: Patron

**Durum:** CEO kararı gerektirmeyen işlerin hepsi bitti. Kalan işler CEO kararlarına bağlı olduğu için aşama kapısı (A3-12) açılmadı; bu bir ara rapordur.

**Dokunulmayanlar:**
- main'e CEO onaylı APK iş akışı onarımı (9a41759) dışında hiçbir şey gitmedi.
- Gerçek Firestore ve Auth'a bağlanılmadı.
- Mevcut TWA ve canlı site aynı.

## Ne yapıldı

| Kart | Sonuç |
|---|---|
| 3.1 Capacitor kabuğu | Capacitor 9, Android projesi (targetSdk 36, minSdk 26), ikonlar, açılış ekranı. Paket adı **geçici** `com.calojemax.tradelog`, tek komutla değişir. Yerelde SW kapalı, "Ekrandan al" gizli |
| 3.2a Modüler Firebase | Firebase 13.5.1 modüler API. Giriş katmanı soyutlandı. Emülatörde 33/33; CEO'nun mevcut oturumu ve verisi korunuyor |
| A3-15 Tembel yükleme | Girişsiz ilk yük **221 → 35 KB gzip**. Firestore yalnızca oturum açıkken iniyor |
| 3.3 Yerel eklentiler | Excel/JSON paylaşım menüsüyle (yedek web'dekiyle bayt bayt aynı); kamera/galeri (ek izin yok); donanım geri tuşu |
| 3.4 Hesap silme | Uygulama içi silme ve web sayfası `hesap-silme.html`. Emülatörde 30/30; doğrulamada gerçek bir hata (sahipsiz veri kalması) bulunup düzeltildi |
| 3.6 İmzalı AAB | `android-release.yml`: anahtar varsa imzalı, yoksa imzasız ve yeşil. versionCode otomatik |
| 3.8 Android testi | CI'da gerçek Android 16 emülatöründe duman testi 5/5; WebKit (iPhone motoru) CI'da |
| 3.9 TWA ile yan yana | Geçiş rehberi ve takvim (`asama3-kart39-yan-yana.md`) |
| Aşama 2 kararları | SheetJS 0.20.3 (iki CVE kapalı); A2-30 kısmi P&L yeniden hesap; A2-31 yeni görseller ≤1600 px WebP |
| Hata düzeltmeleri | G-31 iOS tarih ayrıştırma, G-09 gece yarısı tarihi, Android favicon 404, targetSdk 37 hatası (CI yakaladı) |
| Storage tasarımı | `asama3-storage-plani.md` (yalnızca belge; Blaze CEO'nun ayrı kararı) |

**Test:**
- 349 web testi ve 8 üretim testi yeşil.
- GitHub Actions'ta web (WebKit dahil), Android debug APK, emülatör duman testi ve imzasız release AAB yeşil.
- AAB koşusu bir kez Maven Central'ın geçici 429 hatasıyla düştü, yeniden çalıştırmada geçti.

## Açık riskler
1. **Gerçek cihaz:** Gerçek cihazda elle test yapılmadı. Liste `asama3-kart33-36.md` §5'te.
2. **Telefonda giriş:** Telefonda Google girişi henüz yok. K3 olmadan uygulama yerelde yalnızca girişsiz çalışıyor.
3. **İki cihaz çakışması (A3-14):** İki istemci aynı hesaba yazınca çevrimdışı düzenleme ezilebilir ya da silinen işlem geri gelebilir. Bu, koddan çıkarılan bir risk; gerçek iki cihazla test edilmedi.
4. **Girişsiz TWA kullanıcısının verisi (A3-13):** Bu kullanıcı yerel verisini yeni uygulamaya bugün taşıyamaz, çünkü yedek düğmesi yalnızca `app-store`'da.
5. **Play hesap silme kuralı:** Web silme sayfasının Play kuralına uyumu doğrulanamadı; support.google.com bu ortamdan açılmıyor.

## CEO'dan istenenler (etki notları: `asama3-ceo-kararlari.md`)
1. **K1:** Kalıcı paket adı. Öneri `com.calojemax.tradelog`; Play'e yüklendikten sonra değişmez.
2. **K2:** Uygulama adı. Öneri: geçişte "TradeLog Test" → "TradeLog Beta" → "TradeLog".
3. **K3:** Firebase konsoluna Android uygulaması ve SHA parmak izleri eklenmesi. Telefonda giriş bunu bekliyor; web ve TWA girişi etkilenmez.
4. **K4:** App Check yalnızca izleme modunda. Hiçbir istek reddedilmez.
5. **K5:** Android yükleme anahtarı. CEO üretir ve GitHub Secrets'a ekler.
6. **K6:** Blaze planı. Öneri: şimdi geçme.
7. **K7:** Firestore kurallarının metni.
8. **A3-13:** Girişsiz kullanıcı için yedek yolu: B1 app-store'u main'e almak (önerilen, Pages ayarı A2-20 sonrası), B2 yalnızca düğme yaması, B3 kullanıcı bir kez giriş yapar.
9. **A3-14:** Çakışma iyileştirme kartı açılsın mı?
10. **Gerçek cihazda elle test:** CEO'nun telefonu ya da bir test cihazı. Debug APK artefaktı CI'da hazır; mevcut TWA'nın yanına ayrı paket olarak kurulur.

## Kararlar gelince sıradaki kartlar
- **3.2b:** `@capacitor-firebase/authentication` ile telefonda Google girişi (K1 ve K3 sonrası).
- **3.5:** App Check izleme modu (K4 sonrası).
- **3.6 tamamlama:** İlk imzalı AAB (K5 sonrası).
- **A3-14:** Çakışma iyileştirmesi (karar sonrası).
- **3.10:** Gerçek cihaz regresyonu, ardından Aşama 3 kapanış raporu (A3-12).
