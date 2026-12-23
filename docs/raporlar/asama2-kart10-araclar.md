# Aşama 2 — Kart 10: P&L'i yeniden hesapla aracı, maskable ikonlar, CI önizleme artefaktı

Dal: `app-store` (doğrudan). Push yapılmadı. `main` ve `docs/BACKLOG.md` değişmedi. Gerçek Firestore'a bağlanılmadı; bulut testi taklit Firebase ile.

| Commit | İş |
|---|---|
| `4f1083c` | A2-21: "P&L'i yeniden hesapla" aracı (`src/lib/pnl.js`, `src/features/data/pnl-repair.js`, `src/features/data/pnl-repair-ui.js`, veri menüsünde düğme, TR-270…TR-278) |
| `546ad9b` | A2-32: manifest'te ayrı `any` / `maskable` ikonlar, `icons/icon-maskable-192.png` ve `icon-maskable-512.png`, `scripts/make-maskable-icons.sh`, TR-230 güncellendi |
| `bd4bfff` | A2-09: `test.yml`'de üretim `dist/` → `tradelog-dist` artefaktı (14 gün) |
| (bu rapor) | `docs/raporlar/asama2-kart10-araclar.md` |

**Sonuç:** `CI=1 PORT=4251 npm test` üst üste 3 kez yeşil: **128/128** (119 eski + 9 yeni). Ek ("Önce yedek indir") sonrası: **131/131** (+3), 3 kez yeşil. Derleme uyarısız, `check:dist` iki klasörde de geçiyor.

---

## Kural 1–3 notu: aracın CEO'nun verisine etkisi

- **Kendiliğinden hiçbir şey olmaz.** Araç yalnızca CEO veri menüsünden "🧮 P&L'i yeniden hesapla"ya basarsa açılır. Açılışta ve sonrasında otomatik göç, arka plan düzeltmesi ya da açılışta tarama **yok**.
- **Açmak yalnızca okur.** Pencere, etkilenmiş olabilecek kapalı işlemleri "Kayıtlı: … → Doğru: …" önizlemesiyle listeler. İptal, Kapat ya da arka plana tıklama → hiçbir kayıt değişmez, kaydetme çağrılmaz (TR-273).
- **Yalnızca onaylanan kayıtlar, yalnızca iki alan.** CEO "Seçilenleri düzelt" ya da "Tümünü düzelt" derse, yalnızca o kayıtların `pnl` ve `outcome` alanları yazılır. Başka alan eklenmez, silinmez, yeniden adlandırılmaz; anahtar kümesi aynı kalır (TR-271, TR-272, TR-277).
- **Normal kayıt yolu.** Düzeltme `saveData()` ile IndexedDB'ye yazılır ve girişliyse normal senkronla (`requestCloudPush`) o hesabın bulutuna gider; değişen kayıtlar tek tek normal push ile güncellenir, toplu işlem yok (TR-276, taklit bulut). Bu, CEO'nun kayıtları elle düzenleyip kaydetmesiyle aynı yoldur.
- **G-03 adaylarına dokunulmaz.** "Elle kontrol edin" listesinde gösterilir, seçilemez.
- **Geri alma yerine otomatik yedek (CEO eki):** Onay penceresinde "Önce yedek indir" kutusu varsayılan işaretli. İşaretliyse "Seçilenleri/Tümünü düzelt" tıklanınca, düzeltmeden HEMEN ÖNCE mevcut `downloadJsonBackup()` ile tam JSON yedeği iner (düzeltme öncesi değerlerle). Bu yedek aynı menüdeki "⬆ Yedekten geri yükle" ile geri yüklenerek eski değerlere dönülebilir. Kullanıcı kutuyu kaldırabilir; o zaman yedek inmez (TR-279, TR-280).
- Canlı site, mevcut TWA ve `main` bu karttan etkilenmez (yalnızca `app-store`).

## 1. A2-21 — "P&L'i yeniden hesapla"

### Ortak saf formül (`src/lib/pnl.js`)
`computeClosePnl({direction, entry, exitPrice, posSize, partialExits})` → `{priceDiff, remUsd, realized, usd, outcome, isProfit, partials}` ve `roundPnl`. `recalcClose` (close.js) ve `recalcEntry` (entry-form.js) artık bunu çağırıyor; DOM/şablon kodu aynı. Davranış değişmedi:
- UI düzeyinde: mevcut `pnl.spec`, `ekleme-hesap`, `pozisyon` testleri (G-01/G-04/G-05 dahil) değişmeden geçiyor.
- Formül düzeyinde: TR-278, eski iki gövdenin birebir kopyasını 2.000'den fazla girdilik ızgarada (long/short, poz 0/null/NaN, kısmi çıkış yok/boş/null P&L, ±0.01 eşik değerleri) `Object.is` ile karşılaştırıyor. Eşik `>` → `>=` yapılınca testin kırıldığı elle doğrulandı (mutasyon denemesi, geri alındı).

### Aday seçimi (`src/features/data/pnl-repair.js`, saf)
Yanlış pozitif olmasın diye yalnızca hatanın bilinen izi aranır. Formülle uyuşmayan her kayıt aday değildir:

| Tip | İz (yalnızca kapalı işlem, giriş/çıkış/P&L sayı) | Doğru değer |
|---|---|---|
| G-01 | Kısmi çıkış var, kalan poz > 0, kayıtlı P&L = yalnızca kalanın P&L'i (±0.011), kısmi realize ≠ 0 | formül: kalan + Σ kısmi |
| G-04 | Kısmi çıkış var, sonuç BE ve kayıtlı P&L 0, kısmi realize ≠ 0 | formül (Σ kısmi + varsa kalan) |
| G-05 | Kısmi çıkış yok, poz > 0, formüldeki P&L'in işareti ya da WIN/LOSS kayıtlıdan farklı | formül |
| G-03 | Kısmi çıkış + ≥2 kademe ve eklenen kademelerden biri ilk kısmi çıkışla aynı gün ya da sonra (tarih yoksa da) | — yalnızca listelenir; açık işlemler dahil; bu kayıt G-01/04/05 adayı olsa bile düzeltilmez |

Notlar:
- Kısmi çıkışlı bir işlem kalan pozisyonla düzenlenince eski `recalcEntry` de "yalnızca kalan" izini bırakıyordu; bu G-04 biçimi G-01 olarak etiketlenir (doğru değer aynı formülden).
- Bilerek listelenmeyenler: aynı işaretli ama farklı büyüklükte P&L (ör. eski sürümde elle girilmiş), pozu boş BE kayıt, açık işlemler (G-03 dışında). Bu yüzden "giriş fiyatı/büyüklük çıkıştan sonra değişti" türü eski farklar araçta görünmez [Tahmin: CEO verisinde nadir].
- `applyPnlRepairs` onay anında taramayı yeniden yapar; arada değişmiş bir kayıt artık aday değilse yazılmaz. İdempotent.

### Arayüz
- `index.html` `#sync-menu`'ye "🧮 P&L'i yeniden hesapla" (`#pnl-repair-btn`) eklendi. Hem girişli menüde hem girişsiz "⇅ YEDEK" menüsünde görünür. `openPnlRepair` `expose-globals` FUNCTIONS listesine eklendi (TR-007).
- Pencere dinamik oluşturulur (`#pnl-repair-modal`, mevcut `.modal-overlay` stili). Bütün alanlar `escapeHtml`'den geçer. Satır başına seçim kutusu (varsayılan seçili), "Önce yedek indir" kutusu (varsayılan işaretli), "SEÇİLENLERİ DÜZELT", "TÜMÜNÜ DÜZELT (n)", "İPTAL". Aday yoksa "Düzeltilecek kayıt bulunamadı" ve yalnızca "KAPAT".

### Testler (`tests/regression/pnl-yeniden-hesap.spec.mjs`, TEST-LISTESI §4.5)
TR-270 önizleme (4 bozuk + 1 G-03 + 12 doğru kayıt) · TR-271 tümünü düzelt (yalnızca pnl/outcome; diğer kayıtlar `toEqual`) · TR-272 tek tek · TR-273 iptal/arka plan · TR-274 aday yok · TR-275 yalnızca G-03 · TR-276 taklit bulut push · TR-277 saf tarama/uygulama · TR-278 formül ızgarası · TR-279 yedek işaretli → önce yedek (eski değerler), sonra güncelleme · TR-280/280b yedek kaldırıldı ya da iptal → yedek inmez.

TR numaraları (TR-270…280): TR-240…254 TEST-LISTESI'nde başka vakalara ayrılmış olduğu için TR-270…278 kullanıldı.

## 2. A2-32 — Maskable ikonlar

- Mevcut 5 girdi `"purpose": "any"`; yeni 2 girdi `"purpose": "maskable"`: `icons/icon-maskable-192.png`, `icons/icon-maskable-512.png`.
- Üretim: `scripts/make-maskable-icons.sh` (ImageMagick `convert`, Lanczos). `icon-512.png` tuvalin ortadaki %80'ine küçültülür, kenar kaynağın köşe rengiyle (düz siyah) doldurulur. Çıktı belirlenimci (`-strip`, tarih öbeği yok; iki koşuda aynı md5).
- **Mevcut ikon dosyaları değişmedi.** TR-230 beş dosyanın SHA-256'sını sabit değerle karşılaştırıyor (`build-apk.yml` canlıdan `icon-512.png` indiriyor).
- TR-230 artık: 7 ikon, birleşik amaç yok, any = 72/96/128/192/512, maskable = 192/512, maskable'da %80 dışı düz siyah ve opak, içeride simge var.
- Not: Kaynak ikon zaten yuvarlak kare bir çerçeve. %80 kare alana sığdırıldığı için en sert maskede (tam daire, çap %80) "TradeLog" yazısının köşeleri az miktarda kesilebilir; yuvarlak kare/damla maskelerde sorun beklenmez [Doğrulanamadı: gerçek cihazda bakılmadı]. Gerekirse daha küçük oran (ör. %70) aynı betikle üretilebilir.

## 3. A2-09 — CI önizleme artefaktı

`.github/workflows/test.yml`: `check:dist` adımından sonra `actions/upload-artifact@v4` ile `dist/` (üretim, gerçek Firebase SDK'lı; `dist-test` değil) → `tradelog-dist`, `retention-days: 14`, `if-no-files-found: error`. Testlerden önce yüklenir, böylece testler kırmızı olsa da önizleme alınabilir. Yollar göreli (`base: './'`), herhangi bir statik sunucuda açılır. Pages'e dağıtım yok. [Doğrulanamadı: GitHub Actions'ta koşulmadı; push yapılmadı. YAML ayrıştırması yerelde geçti.]

## Kalan / açık
- Araçta ayrı bir geri alma düğmesi yok; geri dönüş, varsayılan olarak inen JSON yedeğinin geri yüklenmesiyle.
- G-03 adayları ve "bilinen iz dışı" farklar elle kontrol ister.
- Maskable ikonun gerçek Android başlatıcılarındaki görünümü elle kontrol edilmeli.
