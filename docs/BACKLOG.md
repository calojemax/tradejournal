# TradeLog — İş Listesi (BACKLOG)

Son güncelleme: 2026-12-21 · Dal: `app-store` · Sahibi: Patron (PM/Teknik lider)

**Roller:** MW = Mimari ve Web · MOB = Mobil · KV = Kimlik ve Veri · MU = Mağaza ve Uyum · TK = Test ve Kalite · CEO = CEO'nun kendi kimliğiyle yapacağı işler

**Durum:** ⬜ Bekliyor · 🟦 Sürüyor · ✅ Bitti · ⛔ Engelli (CEO girdisi bekliyor)

**Süreler:** mühendis-günü, hepsi [Tahmin]. Mağaza inceleme ve kapalı test bekleme süreleri takvim günüdür ve iş gücüne dahil değildir.

> **Kalıcı kurallar:** `docs/OFIS-KURALLARI.md` (CEO'nun kişisel kullanımı etkilenmez; gerçek Firestore verisine dokunulmaz; mağaza uygulaması ayrı paket).
>
> **CEO kararı (2026-12-21):** Play hesabı Aşama 4'ten, Apple hesabı Aşama 5'ten önce açılacak; Aşama 1-3 hesap gerektirmeyen işlerle yürür. Kalıcı paket adı Aşama 3 kapısında onaylanacak.
>
> Mevcut durum özeti (Aşama 1 denetiminden): tek `index.html` (~188 KB, ~112 fonksiyon, 126 inline `onclick`), Firebase 10.12.2 compat (Auth + Firestore `users/{uid}/trades/{id}`), yerel veri `localStorage` (`tradelog_v3`, `tradelog_v3_backup`, `tradelog_compact`, taslak) + IndexedDB, görseller JPEG dataURL (kalite 0.75). Android tarafı yalnızca TWA debug APK (`com.tradelog.app`, targetSdk 34, imzasız). Firestore kuralları repoda yok.

---

## Aşama 1 — Hazırlık ve denetim

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A1-01 | `app-store` dalını aç | Patron | 0,1 | — | ✅ |
| A1-02 | Kod incelemesi ve bu BACKLOG | Patron | 0,5 | A1-01 | ✅ |
| A1-03 | Play/Apple kurallarını resmi kaynaktan doğrula → `docs/raporlar/asama1-magaza-kurallari.md` | MU | 0,5 | — | ✅ |
| A1-04 | Regresyon test listesi → `docs/TEST-LISTESI.md` | TK | 1 | — | ✅ |
| A1-05 | Firebase denetimi → `docs/raporlar/asama1-firebase-denetimi.md` | KV | 1 | — | ✅ |
| A1-06 | Vite geçiş planı → `docs/raporlar/asama1-vite-gecis-plani.md` | MW | 1 | — | ✅ |
| A1-07 | Aşama 1 raporu → `docs/raporlar/asama1-rapor.md` | Patron | 0,25 | A1-03..06 | ✅ |
| A1-08 | Paket adı kararı → Aşama 3 kapısına ertelendi (CEO kararı, 2026-12-21); hesaplar Aşama 4/5 öncesi | CEO | — | A1-07 | ⬜ |

## Aşama 2 — Yeniden yapılandırma (Vite)

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A2-01 | Vite iskeleti (package.json, vite.config, `base` ikili yapı), mevcut index.html'i değişmeden derleyip aynı çıktıyı almak — dist/ kaynakla bayt bayt aynı, 52/52 (Kart 2) | MW | 0,5 | A1-06 | ✅ |
| A2-02 | Playwright altyapısı + Firebase taklidi + P0 duman testleri — 52 test yeşil (Kart 1, c0e557b); kalan: taklit bulutlu Dalga 2 (TR-191..198) | TK | 1,5 | A1-04 | ✅ |
| A2-03 | CSS'i `src/styles/` altına ayırma + tek legacy modül ve window köprüsü (Kart 3; JS/CSS dist/index.html'e gömülü, 52/52) | MW | 0,5 | A2-01 | ✅ |
| A2-22 | Acil düzeltme testleri Playwright takımına taşındı + Dalga 2 (TR-191..198); takım 83 test | TK | 1 | A2-03 | ✅ |
| A2-04 | JS'i modüllere bölme — 43 modül, durum deposu (src/state/store.js), döngüsel import yok, 4 ölü fonksiyon silindi (Kart 4) | MW | 3 | A2-03 | ✅ |
| A2-05 | CDN kütüphaneleri npm'e alındı (Firebase 10.12.2 compat, Cropper 1.6.1, SheetJS 0.18.5, @fontsource); Cropper/xlsx tembel yükleme; SW ön önbellekleme (tradelog-v4); çevrimdışı kırpma/Excel çalışıyor (G-22, TR-222); ilk yük JS ~166 KB gzip (Kart 5) | MW | 1 | A2-04 | ✅ |
| A2-06 | Firebase'i npm paketine alma — compat 10.12.2 npm'den yapıldı (Kart 5); modüler API'ye geçiş A3-03 ile birlikte Aşama 3'e taşındı | MW + KV | 1,5 | A2-04 | ✅ |
| A2-07 | SW güncelleme akışı: sürümler arası güvenli önbellek, "Yeni sürüm hazır — YENİLE" şeridi, yarım dağıtım koruması (Kart 8) | MW | 0,5 | A2-05 | ✅ |
| A2-08 | Eski veri uyumluluğu: canlı main (8e2fdd9) ve acil düzeltme öncesi (f4c0e58) sürümlerin gerçek akışlarla ürettiği veri yeni uygulamada birebir; ters yönde de eski main yeni veriyi açıyor (21 test) | TK | 0,5 | A2-04 | ✅ |
| A2-09 | GitHub Actions: build + test (dist-test) + üretim dist/ artefaktı `tradelog-dist` (önizleme; Pages'e dağıtım yok) | MW | 0,5 | A2-01 | ✅ |
| A2-10 | Firestore/Storage kurallarını repoya ekleme (`firestore.rules`, `firebase.json`) — konsoldaki mevcut kuralla karşılaştırma | KV | 0,5 | A1-05, CEO girdisi | ⬜ |
| A2-11 | Görsel boyut sınırı/sıkıştırma sertleştirmesi (1 MiB riskine ara önlem) | KV | 0,5 | A2-04 | ✅ |
| A2-12 | Tam regresyon (282 test + 5 üretim testi; dalgalanma yok), mobil projeler, üretim yoklaması; G-38..41 düzeltildi | TK | 1 | — | ✅ |
| A2-14 | Hesap değiştirmede veri sızıntısı (G-19 / Firebase P0) — acil düzeltme `hotfix-p0` (83a7cd3); main'e alındı 2026-12-23 (8e2fdd9, CEO onayıyla), Pages dağıtımı başarılı | KV | 1 | — | ✅ |
| A2-15 | P&L hataları G-01/03/04/05 (acil düzeltme, main'de) + G-02 ve giriş/büyüklük değişiminde yeniden hesap (Kart 6) | MW + TK | 1,5 | — | ✅ |
| A2-21 | "P&L'i yeniden hesapla" aracı: önizlemeli, yalnızca onayla ve yalnızca pnl/outcome; G-03 adayları yalnızca listelenir; uygulamadan önce otomatik JSON yedek (varsayılan açık) (Kart 10) | MW | 1 | A2-15 | ✅ |
| A2-16 | Yerel görsel orijinalinin bulut küçültmesiyle ezilmesi (G-17) — düzeltildi; yeni anahtar `tradelog_fit_{uid}` (Kart 6) | KV | 0,5 | A2-04 | ✅ |
| A2-17 | XSS (G-13), bozuk `tradelog_v3` ile açılmama (G-15), IndexedDB boşken eski veri dönmesi (G-14) — düzeltildi (Kart 6) | MW | 1 | A2-04 | ✅ |
| A2-18 | Firestore kalıcı önbellek (compat enablePersistence, tek sekme; hesaplar arası temizlik; yeni anahtar `tradelog_fscache_owner`) — sahte bulutta ikinci açılış okuması 20→0; gerçek Firestore'da tasarruf [Doğrulanamadı]; cihazda +250-325 MB [Tahmin] (Kart 7a) | KV | 1 | A2-06 | ✅ |
| A2-19 | manifest start_url/scope "./" (id aynı), screenshots/screen1.png örnek veriyle üretildi (Kart 8) | MW | 0,25 | A2-01 | ✅ |
| A2-20 | Pages kaynağını "branch"ten Actions'a çevirme hazırlığı (CEO onayı + repo ayarı gerekir, main'e dokunur) | MW + CEO | 0,5 | A2-09 | ⛔ |
| A2-23 | [Önceden var olan sorun] "Build TradeLog APK": kök neden setup-android@v3'ün artık sunulmayan 'tools' paketini istemesi. Onarım apk-inceleme dalında (fb87e6e) ve app-store'da (c5b3a0d); CI koşusu 51284410058 başarılı, TradeLog-APK oluştu. main'e alındı (9a41759, CEO onayıyla; iş akışı tetiklenmedi) | MOB | 0,5 | — | ✅ |
| A2-24 | Aday hata (G-37): çevrimdışıyken yapılacak iş yoksa cloudPush durumu "✓ Senkronize" gösteriyor (TR-198 dalgalanmasının kökü) | KV | 0,25 | A2-04 | ✅ |
| A2-25 | Kod temizliği: `activeCloseId`/`window.CLOSE_ID` çift kaynağı; ölü değişkenler (selectedOutcome, selectedEmotion, dbReady, dirMovePct, eMap); saveData yorum düzeltmesi | MW | 0,25 | A2-04 | ✅ |
| A2-26 | Test altyapısı: paralel worktree'lerde port çakışması — her koşuya ayrı PORT, yerelde reuseExistingServer kapatma | TK | 0,1 | — | ✅ |
| A2-27 | TR-066 ürün kararı (CEO, 2026-12-23): kalandan büyük kısmi çıkış → uyar ve engelle, soru sorma; birim $ olarak kaldı (CEO bilgilendirildi, itiraz yok) | KV | 0,25 | A2-04 | ✅ |
| A2-28 | G-20 / TR-157 ürün kararı (CEO, 2026-12-23): girişsiz kullanıcıya JSON yedek (aynı biçim, geri yüklenebilir) | KV | 0,25 | A2-04 | ✅ |
| A2-29 | SheetJS 0.20.3'e yükseltildi (resmi tarball vendor/; iki CVE kapalı; Excel çıktısı eskiyle hücre hücre aynı) (Kart 11) | MW | 0,5 | A2-05 | ✅ |
| A2-30 | CEO kararı: kısmi çıkışlı işlemde giriş fiyatı değişince kısmi P&L'ler yeni girişle yeniden hesaplanır + "Kısmi çıkışların kâr/zararı yeniden hesaplandı" bilgisi | MW | 0,5 | — | ✅ |
| A2-31 | Yeni görseller yüklenirken ≤1600 px WebP 0,8 (JPEG yedek); mevcut kayıtlar değişmez; Storage tasarımı docs/raporlar/asama3-storage-plani.md (Blaze ayrı CEO kararı) (Kart 12) | KV | 1 | A2-18 | ✅ |
| A2-32 | manifest ikonlarında "any maskable" ayrımı (G-23 kalanı) — ayrı maskable ikon | MW | 0,25 | A2-19 | ✅ |
| A2-33 | Türkçe yol + kırpma: uygulama hatası değil, konteyner yerel ayarı (LC_ALL=C.UTF-8 ile çözüldü, test eklendi) | TK | 0,25 | — | ✅ |
| A2-13 | Aşama 2 raporu (`docs/raporlar/asama2-rapor.md`), CEO onayladı 2026-12-23 | Patron | 0,25 | A2-12 | ✅ |

## Aşama 3 — Capacitor ve Android

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A3-00 | Kalıcı paket adı onayı (Aşama 3 kapısında istenecek) | CEO | — | A2-13 | ⬜ |
| A3-01 | Capacitor 9 kurulumu (`capacitor.config.json`, `webDir: dist`); appId GEÇİCİ `com.calojemax.tradelog` — tek yerden değiştirilebilir (`scripts/android-kimlik.mjs`) (Kart 3.1) | MOB | 0,5 | A2-13 | ✅ |
| A3-02 | Android projesi: targetSdk 36, compileSdk 37, minSdk 26, ikonlar/splash; CI'da debug APK (android.yml) | MOB | 1 | A3-01 — CI koşusu 51360665766 başarılı | ✅ |
| A3-03 | Yerel Google girişi: (a) modüler SDK geçişi — firebase 13.5.1, emülatörde 33/33, CEO oturumu korunuyor (Kart 3.2a) ✅; (b) @capacitor-firebase/authentication bağlama — Firebase konsoluna Android uygulaması + SHA (CEO kararı K3) bekliyor | KV | 1,5 | A3-01 | 🟦 |
| A3-04 | Eklentiler: Filesystem + Share (Excel/JSON), Camera (galeri/kamera, ek izin yok), geri tuşu (Kart 3.3) — cihazda elle test bekliyor | MOB | 1,5 | A3-01 | ✅ |
| A3-05 | Mobilde `getDisplayMedia` ("Ekrandan al") gizleme, platform algılama | MOB | 0,25 | A3-01 | ✅ |
| A3-06 | Uygulama içi hesap silme (yedek + "SİL" onayı + yeniden giriş + toplu silme + Auth + yerel temizlik, yarım kalırsa sürdür/vazgeç) + web sayfası hesap-silme.html; emülatörde 30/30. Kalan: sayfanın herkese açık yayını ve elle silme süreci (CEO) | KV | 1,5 | A3-03 | ✅ |
| A3-07 | App Check (Play Integrity + web reCAPTCHA Enterprise), önce izleme modunda | KV | 1 | A3-03 | ⬜ |
| A3-08 | Görselleri Storage'a taşıma: tasarım belgesi hazır (asama3-storage-plani.md); emülatörde göç kodu ve testi CEO'nun Storage/Blaze yön kararından sonra — gerçek veride göç YOK | KV | 2,5 | A2-10, A3-03 | 🟦 |
| A3-09 | android-release.yml: imzalı AAB (Secrets yoksa imzasız, yeşil); versionCode = run number + ofset; CI koşusu 51367976757 başarılı (Kart 3.6) — imza anahtarı CEO kararı K5 | MOB | 1 | A3-02 | ✅ |
| A3-10 | Android regresyonu: CI'da API 36 emülatörde duman testi A-01..05 yeşil (run 51380524793), WebKit/iPhone projesi CI'da yeşil; favicon 404 düzeltildi. Kalan: gerçek cihazda elle test listesi | TK | 1,5 | A3-02..A3-09 | 🟦 |
| A3-11 | TWA ile yan yana çalışma ve geçiş planı — docs/raporlar/asama3-kart39-yan-yana.md (Kart 3.9) | MOB + MU | 0,25 | A3-00 | ✅ |
| A3-13 | Girişsiz TWA kullanıcısı için veri taşıma yolu canlıda yok ("⇅ YEDEK" yalnızca app-store'da). Seçenekler: B1 app-store'u main'e almak (A2-20 sonrası), B2 yalnızca düğme yaması main'e, B3 kullanıcı bir kez giriş yapar — CEO kararı | CEO + MW | 0,25 | — | ⬜ |
| A3-14 | İki istemci aynı buluta yazınca çakışma riskleri (Ç1–Ç8; `_u` gönderim anında konuyor, çevrimdışı düzenleme ezilebilir, silinen işlem geri gelebilir) — iyileştirme kartı açılsın mı (CEO), emülatörde iki istemci testi | KV + TK | 1,5 | A3-03 | ⬜ |
| A3-15 | Firebase tembel yükleme: girişsiz ilk yük 221→35 KB gzip; Firestore yalnızca oturum açıkken; build uyarısız | KV | 0,5 | A3-03 | ✅ |
| A3-16 | G-31 iOS/eski Safari tarih ayrıştırma + G-09 yerel "bugün" düzeltildi (src/lib/date.js); saklanan biçim aynı, göç yok | MW | 0,5 | — | ✅ |
| A3-17 | Canlı görsel düzeltmesinin (main cf94587: vendor Cropper, Cropper yoksa kırpmadan kaydetme yedek yolu, try/catch, onload src'den önce, "kırpılmadan eklendi" ve onerror mesajları) yeni yapıya portu (Cropper npm/SW kısmı Kart 5'te var) | MW | 0,25 | A3-18 | ⬜ |
| A3-19 | Görsel açılamadığında (onerror) kırpma penceresini de kapat (canlıda ve yeni yapıda; canlı için CEO onayı) | MW | 0,1 | — | ⬜ |
| A3-20 | Canlı düzeltmelerin (main 1cc803b; canli-duzeltmeler dalı, rapor docs-canli/canli-duzeltmeler-raporu.md) yeni yapıya portu: (1) kısmi çıkışta kalan = posSize, kalandan büyük çıkış engeli, "Kısmi çıkışları düzenle / Geri al / Açık pozisyonu düzelt", G-02 ve a3 yolu; (2) kapanmış kart çıkış özeti; (3) tekli seçimin ikinci dokunuşta kalkması; (4) değerlendirme 1–5 (aynı alanlarda sayı; eski yes/partial/no→5/3/1, early/right/late→2/3/4); (5) yeni/düzenleme taslağı (`tradelog_edit_draft_{id}`); (6) TP/SL düğmeleri — app-store'daki karşılıklarıyla birleştirilerek, testleriyle | MW + KV + TK | 2,5 | A3-18 | ⬜ |
| A3-21 | G-07 plan uyumu %0: canlı düzeltme canli-g07 dalında hazır (b781b81 + sw 92fb4ec; 7 yeni test), main'e alınması CEO izni bekliyor; yeni yapıya portu A3-20 ile | MW | 0,25 | — | 🟦 |
| A3-18 | Ayrıştırma: mağaza uygulamasını ayrı repoya (`calojemax/tradelog-app`, private) taşıma — CEO repoyu açıp erişim verecek; plan docs/raporlar/ayristirma-plani.md | Patron + CEO | 0,5 | — | ⛔ |
| A3-12 | Aşama 3 raporu, CEO onayı | Patron | 0,25 | A3-10 | ⬜ |

## Aşama 4 — Google Play yayını

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A4-01 | Play Console geliştirici hesabı açma ve kimlik doğrulama (Aşama 4 başlamadan önce) | CEO | — | A3-12 | ⬜ |
| A4-02 | Gizlilik politikası (TR + EN), web'de yayın (GitHub Pages altında) | MU | 0,5 | A1-05 | ⬜ |
| A4-03 | Veri güvenliği formu taslağı (toplanan veri: e-posta, ad, UID, işlem verisi, görseller) | MU + KV | 0,5 | A3-08 | ⬜ |
| A4-04 | Mağaza metinleri (kısa/uzun açıklama TR+EN), "yatırım tavsiyesi değildir" uyarısı (uygulama içi + mağaza) | MU | 0,5 | — | ⬜ |
| A4-05 | Ekran görüntüsü listesi ve üretimi (Playwright ile telefon/tablet boyutları), özellik grafiği | MU + TK | 1 | A3-10 | ⬜ |
| A4-06 | İçerik derecelendirme anketi, hedef kitle, reklam beyanı, finans uygulaması beyanları | MU (taslak) / CEO (gönderim) | 0,25 | A4-01 | ⬜ |
| A4-07 | Kapalı test kanalı: tester listesi (gereken sayı ve gün kuralı A1-03 raporunda) | CEO + MU | — (takvim: ≥14 gün [rapora bkz.]) | A3-12, A4-01 | ⬜ |
| A4-08 | Kapalı testte gelen hataların düzeltilmesi | MW/MOB/KV | 2 | A4-07 | ⬜ |
| A4-09 | Üretime erişim başvurusu ve üretim yayını | CEO + MU | — | A4-07 | ⬜ |
| A4-10 | Aşama 4 raporu | Patron | 0,25 | A4-09 | ⬜ |

## Aşama 5 — iOS

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A5-01 | Apple Developer Program üyeliği (bireysel/kurum; kurum için D-U-N-S) (Aşama 5 başlamadan önce) | CEO | — | A4-10 | ⬜ |
| A5-02 | iOS Capacitor projesi, Bundle ID, ikonlar, launch screen, Info.plist izin metinleri (kamera, fotoğraf) | MOB | 1 | A3-12 | ⬜ |
| A5-03 | Apple ile Giriş (Firebase Auth) + iOS yerel Google girişi | KV | 1,5 | A5-02, A5-01 | ⬜ |
| A5-04 | Hesap silmede Apple token iptali (Cloud Function, Blaze plan gerekebilir) | KV | 1,5 | A5-03, A3-06 | ⬜ |
| A5-05 | App Check App Attest | KV | 0,5 | A5-02 | ⬜ |
| A5-06 | iOS'a özgü UI: safe area, klavye, dosya paylaşımı, kamera | MOB | 1,5 | A5-02 | ⬜ |
| A5-07 | GitHub Actions macOS runner: derleme, imzalama (Secrets), TestFlight yükleme (App Store Connect API anahtarı) | MOB | 1,5 | A5-02, CEO Secrets | ⬜ |
| A5-08 | iOS cihaz/TestFlight regresyonu + test raporu | TK | 1,5 | A5-03..A5-07 | ⬜ |
| A5-09 | 4.2 riskini azaltan yerel özellik kontrol listesi (yerel paylaşım, kamera, çevrimdışı, bildirim/widget opsiyonel) | MU + MOB | 0,5 | A1-03 | ⬜ |
| A5-10 | Aşama 5 raporu, CEO onayı | Patron | 0,25 | A5-08 | ⬜ |

## Aşama 6 — App Store yayını

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A6-01 | App Store Connect kaydı, uygulama oluşturma, vergi/banka (ücretli katman öncesi) | CEO | — | A5-01 | ⛔ |
| A6-02 | App Privacy etiketleri (Nutrition labels) taslağı | MU + KV | 0,5 | A5-08 | ⬜ |
| A6-03 | App Store metinleri, anahtar kelimeler, ekran görüntüleri (6.9", 6.5" vb. güncel zorunlu boyutlar) | MU + TK | 1 | A5-08 | ⬜ |
| A6-04 | İnceleme notları (demo hesap, hesap silme yolu, yatırım tavsiyesi değildir) | MU | 0,25 | A6-03 | ⬜ |
| A6-05 | İncelemeye gönderim; ret olursa düzeltme döngüsü | CEO + Patron | — (takvim: 1-7 gün [Tahmin]) | A6-01..04 | ⬜ |
| A6-06 | Aşama 6 raporu | Patron | 0,25 | A6-05 | ⬜ |

## Aşama 7 — Ücretli katman (taslak, ayrıntı Aşama 6 sonrası)

| ID | Görev | Rol | Süre | Bağımlılık | Durum |
|---|---|---|---|---|---|
| A7-01 | Ücretli özellik kapsamı ve fiyat kararı | CEO | — | A6-06 | ⬜ |
| A7-02 | Play Billing + StoreKit (ör. RevenueCat değerlendirmesi), sunucu doğrulama | MOB + KV | 4 [Tahmin] | A7-01 | ⬜ |

---

## Kritik yol ve toplam [Tahmin]

A1 → A2 (~18 gün iş, hata düzeltmeleri dahil) → A3 (~13 gün) → A4 (kapalı test takvimi baskın) → A5 (~10 gün) → A6.
iOS işleri (A5-02 sonrası) Play kapalı testi sürerken paralel yürütülebilir. Toplam mühendis iş gücü ≈ 50-55 gün; takvim ≈ 8-12 hafta [Tahmin], büyük belirsizlik mağaza incelemeleri ve CEO hesap açılış süreleri.
