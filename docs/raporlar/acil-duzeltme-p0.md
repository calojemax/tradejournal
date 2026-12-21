# Acil düzeltme raporu: P0 veri hataları

Tarih: 2026-12-21 · Onay: CEO, "Onay ve acil düzeltme" (2026-12-21 18:17 UTC) · Kapsam: yalnızca aşağıdaki hatalar, mevcut `index.html` üzerinde en küçük değişiklik

## Commit'ler (`hotfix-p0` dalı, origin/main f4c0e58 üstünde, fast-forward)

| Commit | Hata | Rol | Değişiklik |
|---|---|---|---|
| 83a7cd3 | G-19: hesap değiştirmede veri sızıntısı | Kimlik ve Veri | `cloudSignOut` yeniden yazıldı; yeni `cloudClearLocalView`, `cloudDropForeign`; girişte `cloudDropForeign(uid)` çağrısı |
| bda35a7 | G-01: kısmi çıkış sonrası tam kapatmada realize P&L kaybı | Mimari ve Web | `recalcClose`: toplam = Σ kısmi realize + kalanın P&L'i |
| 5af7961 | G-04: kısmi çıkışlı işlem düzenlenince P&L 0 | Mimari ve Web | `recalcEntry`: düzenlenen işlemin kısmi realize toplamı eklenir |
| 812264f | G-05: yön değişiminde eski WIN/LOSS | Mimari ve Web | `setDir` → `recalcEntry()` çağrısı |
| db4d7cc | G-03: kısmi çıkış sonrası kademe eklemede yanlış boyut | Mimari ve Web | `confirmAddPosition`, `openAddPositionModal`, `recalcAddPosition`: taban açık pozisyon |
| 8e2fdd9 | Önbellek sürümü | Patron | `sw.js`: `tradelog-v2` → `tradelog-v3` |

Toplam: `index.html` +94/−12, `sw.js` 1 satır. Veri yapısı ve depolama anahtarları değişmedi; yeni anahtar yok; eski kayıtlar otomatik düzeltilmiyor.

## Davranış değişikliği (kullanıcının fark edeceği)

- **Çıkış yapınca** işlemler cihazdaki görünümden temizleniyor. Veri hesabın bulutunda duruyor ve aynı hesapla girince geri geliyor. Eskiden çıkışta veri cihazda kalıyordu; sızıntının kaynağı da buydu.
- **Çıkış öncesi:** Bekleyen değişiklikler en fazla ~8 saniye içinde kendi hesabına gönderiliyor. Gönderilemeyen işlem varsa kullanıcı uyarılıyor: İptal derse çıkış iptal ediliyor, Tamam derse önce JSON yedeği iniyor, sonra çıkış yapılıyor.
- **Başka hesapla giriş:** Cihazda başka hesaba ait olduğu bilinen işlemler yeni hesaba yüklenmiyor. Hiçbir hesaba ait olmayan (girişsiz eklenmiş) işlemler eskisi gibi ilk girişte hesaba taşınıyor.
- **Kâr/zarar ön hesap kutuları:** Kısmi çıkış varsa ayrıca "Kısmi Realize" satırı görünüyor.

## Test sonucu (Playwright, sahte Firebase ile)

| Takım | Düzeltmeden önce | Düzeltmeden sonra (birleşik dal) |
|---|---|---|
| `tests/hotfix/pnl.test.js` (13 hata vakası + 11 regresyon) | 11 geçti / 13 kaldı | **24/24 geçti** |
| `tests/hotfix/hesap-degistirme.test.js` (17 kontrol, S1-S6) | 10/17 | **17/17 geçti** |

Testler birleşik `hotfix-p0` dalında ve `app-store` dalında ayrı ayrı koşuldu. Gerçek Firebase'e karşı ve gerçek cihazda test **yapılmadı**.

## Eski (zaten bozulmuş) kayıtlar için öneri

Otomatik düzeltme yapılmadı. Öneri, Aşama 2'de isteğe bağlı bir **"P&L'i yeniden hesapla"** aracı. Araç değişecek kayıtları önce listeler, kullanıcı onaylarsa yazar.

**Kâr/zarar kayıtları:**

| Hata | Kurtarılabilir mi | Belirti ve doğru değer |
|---|---|---|
| G-01 | Tam | Belirti: `!isOpen && partialExits.length && posSize > 0`. Doğru P&L: saklanan `pnl` + Σ `partialExits.pnl`. |
| G-04 | Tam | Belirti: kapalı işlem, kısmi çıkış var, sonuç BE, kısmi toplam ≠ 0. Doğru P&L: Σ kısmi (+ varsa kalan). |
| G-05 | Tam | Kısmi çıkışsız kapalı işlemde formülle yeniden hesaplanır; işaret saklanan değerden farklıysa kayıt etkilenmiştir. |
| G-03 | Otomatik kurtarılamaz | Olayların sırası yalnızca gün düzeyinde biliniyor. Bu kayıtlar listelenip kullanıcıya elle kontrol ettirilmeli. |

**Hesap sızıntısı (G-19):**
- Sızan kayıtlar hem A'nın hem B'nin bulutunda aynı belge kimliğiyle duruyor; A'dakiler sağlam.
- Öneri: yönetici tarafında tek seferlik, yalnızca okuyan bir tespit betiği. Betik, B'de aynı kimlik ve aynı içerikle A'da da bulunan kayıtları listeler.
- Silme kararı kullanıcıya bırakılır, silmeden önce dışa aktarım alınır.
- Basit yol: B, o kayıtları uygulamada elle silebilir. Bu yalnızca B'nin bulutunu etkiler.

## Kalan riskler ve kapsam dışı bulgular

- **Kapsam dışı uç durum:** A girişliyken çevrimdışı eklenip hiç gönderilmemiş bir işlem, oturum dışarıdan düşerse (açık çıkış yapılmadan) B girişinde hesapsız sayılıp B'ye gidebilir.
- **Taslak:** `tradelog_draft` (kaydedilmemiş form taslağı) bilerek temizlenmiyor; B girişinde A'nın yarım taslağı formda görünebilir.
- **Kâr/zarar tarafında kalanlar:**
  - G-02: kısmi çıkış ön hesap kutusu kalanı yanlış gösteriyor; kayıt doğru.
  - Giriş fiyatı ya da büyüklük, çıkış girildikten sonra değişirse P&L yeniden hesaplanmıyor.
  - Kısmi çıkışlı işlemin giriş fiyatı düzenlenirse eski kısmi P&L'ler kalıyor.
  - TR-066: kalandan büyük kısmi çıkış kabul ediliyor.
  - Bunlar Aşama 2'de (A2-15) ele alınacak.

## CEO'nun kişisel kullanımını nasıl etkiler (kural 1 ve 3 gereği onay notu)

Düzeltme, CEO yeniden açık onay verene kadar main'e **gitmeyecek**; `hotfix-p0` dalında bekliyor. Onaylanırsa CEO'nun cihazında şunlar olur:

- **Hiç değişmeyenler:**
  - Mevcut kayıtlar, Firestore veri yapısı ve localStorage/IndexedDB anahtarları aynı kalır.
  - Eski kayıtlar otomatik değiştirilmez.
  - Gerçek Firestore'da toplu işlem ya da veri taşıma yapılmaz.
- **Tek hesapla, oturum açık kullanım:** Görünür bir fark yok. Kâr/zarar düzeltmeleri yalnızca bundan sonra kapatılan ya da düzenlenen işlemlerin hesabını etkiler.
  - Dikkat: kısmi çıkışlı eski bir işlem düzenlenip kaydedilirse, kâr/zarar artık doğru formülle (kısmi çıkışlar dahil) yeniden yazılır.
- **Çıkış yapılırsa (değişen tek davranış):**
  - İşlemler cihazdaki görünümden temizlenir; aynı hesapla girince buluttan geri gelir.
  - Çıkıştan önce bekleyen değişiklikler buluta gönderilir.
  - Gönderilemeyen işlem varsa uyarı çıkar. İptal derse çıkış yapılmaz; Tamam derse önce JSON yedeği iner.
  - Temizlenen yerel öğeler: `tradelog_v3` (eski kopya), o hesabın `tradelog_sync_{uid}` haritası ve IndexedDB'deki görünüm. Bu bir silme işlemidir, yapı değişikliği değildir. Veri bulutta durur.
  - CEO çıkış yapmadan kullanıyorsa hiçbir şey değişmez.
- **Başka bir Google hesabıyla giriş:** Cihazda önceki hesaba ait işlemler yeni hesaba yüklenmez ve görünümden kaldırılır (önceki hesabın bulutunda durur).
- **Önbellek:** `sw.js` sürümü değiştiği için ilk açılışta yeni sürüm yüklenir. Çevrimdışı önbellek bir kez yenilenir.
- **Mevcut TWA:** Canlı siteyi açtığı için güncellemeyi otomatik alır. APK'nın yeniden derlenmesi gerekmez.
