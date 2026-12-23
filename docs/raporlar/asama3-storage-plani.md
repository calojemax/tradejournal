# Aşama 3 — Görselleri Firebase Storage'a taşıma planı (yalnızca tasarım)

Kart: A2-31 (Kart 12) ek çıktısı. **Kod yok, dağıtım yok, kural değişikliği yok.** Bu belge bir karar
girdisidir. Aşama 1 denetimindeki §7 göç planının (`asama1-firebase-denetimi.md`) Kart 12 sonrası güncel hâlidir.

> **CEO kararı gerekir (AYRI karar):** Firebase Storage kovası `tradejournal-ae527.firebasestorage.app`
> biçiminde. Bu biçimdeki kovalar **Blaze (kullandıkça öde) planı gerektirir**. Blaze'e geçiş, kredi kartı
> tanımlamak ve bütçe uyarısı kurmak CEO'nun kimliğiyle yapılan bir hesap/ödeme işlemidir. Bu kart Blaze'e
> geçişi **önermez ve başlatmaz**; aşağıdaki her adım "Blaze kararı verilirse" koşuluna bağlıdır. Kart 12'nin
> yükleme anı sıkıştırması Blaze olmadan da tek başına yararlıdır (bkz. `asama3-kart12-gorsel.md`).

---

## 1. Neden (Kart 12 sonrası durum)

| | Bugün (v1, görsel belgede gömülü) | Storage sonrası (v2) |
|---|---|---|
| Yeni görsel boyutu | ~60–120 KB WebP (Kart 12) | Aynı dosya, Storage'da |
| Firestore belgesi (2 görselli işlem) | ~150–250 KB | ~2–30 KB (küçük önizleme dahil, §3) |
| Eski kayıtlar | 1280 JPEG 0,75 → ~100–450 KB/görsel | Tembel göçle Storage'a, **bayt bayt aynı** |
| Açılışta inen veri | Kalıcı önbellekle (Kart 7a) değişen belgeler; önbellek boşsa tüm koleksiyon | Belgeler küçük; görsel yalnızca gösterilince ve yerelde yoksa iner |
| 1 MiB belge sınırı ve G-17 fit yolu | Nadiren devreye girer | Kalkar (görsel belgede değil) |

## 2. Yol yapısı

```
users/{uid}/images/{tradeId}/{name}
  name = {rol}-{sha256 ilk 32 hex}.{uzantı}
  rol  = entry | close
  uzantı = webp | jpg | png   (dataURL'deki MIME'den)
örnek: users/uid-A/images/1797750000000/entry-3f9a…c41e.webp
```

- **İçerik adresli ad:** aynı görsel iki kez yüklenirse aynı yol; üzerine yazma ve çakışma olmaz. Dosyalar
  değişmez (immutable). Görsel değiştiğinde yeni ad oluşur; eski dosya, belge yeni yolu gösterdikten sonra silinir.
- `tradeId` bugünkü belge kimliğiyle aynı (`String(t.id)`). Firestore yolu (`users/{uid}/trades/{tradeId}`) değişmez.
- `customMetadata: { sha256, w, h }`; `contentType` dataURL'deki MIME.

## 3. Şema v2 — geriye uyumlu ekleme

**Kural 3 (alan silinmez/yeniden adlandırılmaz) korunur.** Belge yine `{ data: string, u }`; `data` yine işlem
nesnesinin JSON'u. Yalnızca **yeni alanlar eklenir**:

```
users/{uid}/trades/{tradeId} = {
  data: JSON.stringify({
    ...bugünkü bütün alanlar...,
    screenshot:      "data:image/webp;base64,…"   // KALIR: küçük önizleme (uzun kenar 320 px, ~8–15 KB) [Tahmin]
    closeScreenshot: "data:image/webp;base64,…"   // KALIR: küçük önizleme
    imgRef: {                                       // YENİ alan (işlem nesnesinin içinde)
      screenshot:      { path, sha256, w, h, bytes, thumbSha },
      closeScreenshot: { path, sha256, w, h, bytes, thumbSha }
    }
  }),
  u: <ms>,
  v: 2            // YENİ, isteğe bağlı belge alanı (sorgu/istatistik için; istemci mantığı buna dayanmaz)
}
```

Neden referans `data`'nın **içinde** (belge düzeyinde ayrı bir `img` haritası değil):
- Eski main (8e2fdd9) buluta `col.doc(id).set({ data, u })` ile **merge olmadan** yazar; belge düzeyindeki bilinmeyen
  alanları siler. İşlem nesnesinin içindeki bilinmeyen alanları ise korur: düzenlemede mevcut nesne korunarak form
  alanları üzerine yazılır (`saveTrade`, "preserve all fields that aren't in this form"), kapatmada `Object.assign(t, …)`
  kullanılır. (Kod okumasıyla; §6'daki emülatör testinde **doğrulanacak**.)
- `screenshot` alanı yine bir dataURL dizesi kalır → eski istemci kartta/detayda **bir görsel gösterir** (önizleme;
  tam çözünürlük değil). Alan boşalmaz, `null` olmaz.

**Yeni istemcinin okuma kuralı (çakışma çözümü):**
1. `imgRef.X` var ve `sha256(t.X) === imgRef.X.thumbSha` → tam görsel Storage'dan (önce yerel IndexedDB önbelleği).
2. `imgRef.X` var ama önizleme hash'i tutmuyor → eski istemci görseli **değiştirmiş** demektir: `t.X` (gömülü
   dataURL) geçerlidir; `imgRef.X` yok sayılır ve görsel yeniden yüklenir (yeni ad). Kayıp yok.
3. `imgRef` yok → v1 kaydı: `t.X` gömülü dataURL olduğu gibi gösterilir (bugünkü davranış).

**Senkron hash'i:** `tradelog_sync_{uid}` yine gönderilen `data` dizesinin `cyrb53` hash'i (TR-204 sözleşmesi aynı).
Yerelde tam görsel IndexedDB'de ayrı bir depoda (`tradelog_db` sürüm 2'de `images` deposu: anahtar `sha256`) tutulur;
yerel işlem nesnesi buluttakiyle aynı `data`'yı taşır → göç sırasında her işlemin "kirli" görünüp yeniden yazılması
önlenir. G-17 `tradelog_fit_{uid}` haritası v2 kayıtlarda gereksizleşir ama **silinmez** (eski kayıtlar için okunur).

## 4. `storage.rules` taslağı

> Taslak. Dosya oluşturulmadı, dağıtılmadı. Kural 4 gereği uygulanmadan önce "mevcut kullanımı nasıl etkiler"
> notuyla CEO'ya sunulur. Mevcut kullanım etkisi: **yok** (bugün Storage hiç kullanılmıyor; yeni kural yalnızca
> yeni yolları açar).

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{uid}/images/{tradeId}/{name} {
      function isOwner() { return request.auth != null && request.auth.uid == uid; }
      function validName() {
        return tradeId.matches('^[A-Za-z0-9_-]{1,40}$')
            && name.matches('^(entry|close)-[0-9a-f]{32}\\.(webp|jpg|png)$');
      }
      allow read: if isOwner();
      allow create: if isOwner() && validName()
        && request.resource.size < 2 * 1024 * 1024                // yeni görseller ≤ 450 KB; eski PNG'lere pay
        && request.resource.contentType.matches('image/(webp|jpeg|png)')
        && request.resource.metadata.sha256.matches('^[0-9a-f]{64}$');
      allow update: if false;                                      // içerik adresli: değişmez
      allow delete: if isOwner();
    }
    match /{all=**} { allow read, write: if false; }
  }
}
```

Firestore tarafında (denetim §5.1 taslağı) `v` alanına izin ve `d.data.size()` sınırı gerekir. v2 belgeleri de
`data` + `u` taşıdığı için bugünkü kural (varsa) değişmeden kabul eder; `v` alanı yalnızca `hasOnly` kullanan bir
kuralda eklenmelidir. **[Doğrulanamadı]** Canlı projedeki Firestore kuralının içeriği bu ortamdan görülmedi.

## 5. Eski istemci uyumluluğu

| İstemci | v2 belgeyi görünce | Risk | Önlem |
|---|---|---|---|
| Eski main (8e2fdd9, canlı site/TWA) | `screenshot` önizlemesini gösterir; tam görsel yok | Kullanıcı eski sürümde küçük görsel görür | TWA ağ öncelikli yüklediği için eski istemci kısa yaşar; `users/{uid}.schema = 2` okununca yeni sürümde "uygulamayı yenile" uyarısı |
| Eski main işlemi düzenler | `imgRef` korunur (bkz. §3), `set({data,u})` `v`'yi siler | `v` kaybı | İstemci mantığı `v`'ye dayanmaz; yalnızca istatistik |
| Eski main görseli değiştirir | `screenshot` tam dataURL olur | `imgRef` bayatlar | §3 kural 2: hash tutmuyorsa gömülü görsel geçerli, yeniden yüklenir |
| Eski main G-17 fit yolu | v2 belge küçük; tetiklenmez | — | — |
| Kart 12 öncesi app-store derlemesi | Aynı (eski main gibi) | — | — |

## 6. Emülatörde göç testi planı (gerçek projeye bağlanmadan)

Ortam: Firebase Emulator Suite (`auth`, `firestore`, `storage`), proje kimliği `demo-tradelog` (demo- öneki gerçek
projeye hiç bağlanmaz). Kart 7a'daki Firestore emülatör düzeni genişletilir. Testler Playwright ile, ayrı bir
yapılandırmada (`playwright.emulator.config.mjs`), CI'de isteğe bağlı iş olarak.

| # | Senaryo | Beklenen |
|---|---|---|
| E1 | `storage.rules` birim testleri (`@firebase/rules-unit-testing`) | sahibi okur/yazar; başka uid reddedilir; 2 MB üstü, yanlış MIME, yanlış ad, `update` reddedilir |
| E2 | v1 fikstürleri (`tests/fixtures/legacy/main-8e2fdd9.json` + Kart 12 WebP kayıtları) emülatöre tohumlanır → yeni istemci tembel göç | her belge v2; Storage dosyasının sha256'sı = gömülü dataURL'nin base64 çözümünün sha256'sı (**yeniden kodlama yok**) |
| E3 | Göç ortasında ağ kesilir (yükleme bitti, `set` olmadı / yükleme yarım) | belge v1 olarak tam kalır; yeniden denemede aynı ad, çoğalma yok |
| E4 | Göç sonrası eski main (fikstür HTML) aynı emülatörle açılır | önizleme görünür; buluta gereksiz yazma yok; düzenleme `imgRef`'i korur |
| E5 | Eski main görseli değiştirir → yeni istemci açılır | §3 kural 2: yeni görsel gösterilir ve yüklenir; eski dosya temizlenir |
| E6 | İki cihaz aynı anda göç eder | içerik adresli ad sayesinde tek dosya; son `set` kazanır, sonuç aynı |
| E7 | Hesap değiştirme / çıkış (Kart 7a önbellek temizliği) | `images` yerel deposu sahibe göre temizlenir; başka hesabın görseli görünmez |
| E8 | Ters göç betiği (v2 → v1) | görseller `data`'ya geri gömülür; 950 KB'ı aşan işlemde G-17 zinciri |

Gerçek projede göç yalnızca CEO onayından sonra, önce CEO'nun kendi hesabında JSON yedeğiyle ve tek işlemle denenir
(Kural 2: gerçek veride toplu işlem/taşıma CEO onayı olmadan yapılmaz).

## 7. Blaze gereksinimi ve maliyet tahmini

- **Gereksinim:** `*.firebasestorage.app` kovası Blaze ister (Firebase'in Ekim 2024 politikası; denetim §7).
  Kovanın konsolda oluşturulup oluşturulmadığı **[Doğrulanamadı]**.
- **Ücretsiz dilim** (Blaze içinde, belirli ABD bölgelerinde): yaklaşık 5 GB depolama, ayda ~100 GB çıkış ve
  günlük işlem kotaları **[Doğrulanamadı — resmi fiyat sayfası bu ortamdan açılamadı; karar öncesi güncel fiyat
  sayfası kontrol edilmeli]**.

Hesap **[Tahmin]** (Kart 12 ölçümlerine dayanır: yeni görsel ~80 KB ortalama):

| Varsayım | Değer |
|---|---|
| Aktif trader, yılda işlem | 500 |
| İşlem başına görsel (ortalama) | 1,5 |
| Yeni görsel ortalaması (WebP 1600) | ~80 KB |
| Yıllık yeni Storage verisi / kullanıcı | 500 × 1,5 × 80 KB ≈ **60 MB** |
| Eski kayıtların göçü (1280 JPEG, ~150 KB ort.) / kullanıcı | ~110 MB (bir kez) |
| 5 GB ücretsiz depolamaya sığan | ~30 kullanıcı-yılı (göç dahil) |
| Çıkış: görsel yerel IndexedDB'de önbellekli; yalnızca yeni cihazda/temizlenmiş önbellekte iner | kullanıcı başına ayda ~0,1–0,3 GB |
| Ücretsiz dilimi aşınca birim fiyatlar | depolama ~0,02–0,03 $/GB-ay, çıkış ~0,10–0,12 $/GB |
| **Bugünkü CEO kullanımı (tek kullanıcı)** | ücretsiz dilim içinde → **beklenen fatura 0 $/ay** |
| 100 aktif kullanıcı (1 yıl sonra) | ~6 GB depolama + ~20 GB çıkış/ay → ayda **< 1 $** |

Firestore tarafında da tasarruf olur: belge ~200 KB → ~20 KB; önbellek boşken açılış trafiği ~%90 düşer **[Tahmin]**.

**Bütçe güvenliği (Blaze seçilirse):** Cloud Billing bütçe uyarısı (ör. 5 $), App Check zorunlu, Storage kurallarında
boyut sınırı (yukarıda). Bunlar CEO yapılacaklar listesine girer.

## 8. Önerilen sıra (Blaze kararı verilirse)

1. CEO: Blaze + bütçe uyarısı (hesap işlemi; CEO yapar).
2. Emülatör testleri E1–E8 ve `storage.rules` + Firestore kuralı değişikliği → "mevcut kullanımı nasıl etkiler" notuyla CEO onayı (Kural 4).
3. Çift okuma (v2 okuyabilen istemci), yazma biçimi değişmeden yayına.
4. Yeni yazımlar v2 (bayrakla). 5. Tembel göç (önce CEO hesabında tek işlem). 6. ≥30 gün gözlem; v1 okuma yolu açık kalır.

Blaze kararı verilmezse: Kart 12 sıkıştırması + Kart 7a kalıcı önbellek ile Spark'ta kalınır; bu plan bekletilir.
