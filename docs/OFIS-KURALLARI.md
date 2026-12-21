# TradeLog Ofisi — Kalıcı kurallar

Her mühendis görev kartına bu kurallar eklenir.

## Genel
- Tüm iş `app-store` dalında. main dalına CEO'nun açık onayı olmadan push ve birleştirme yapılmaz.
- Gizli bilgiler (imza anahtarı, Apple sertifikaları, API anahtarları) koda, commit'e ya da sohbete konmaz. Bunlar CEO tarafından GitHub Secrets'a eklenir.
- Ödeme ve hesap açma gibi CEO'nun kimliğiyle yapılan işler CEO'ya yapılacaklar listesi olarak verilir.
- Kaynağı olmayan tahminler [Tahmin] diye, doğrulanamayan bilgiler [Doğrulanamadı] diye işaretlenir.

## CEO'nun kişisel kullanımı etkilenmez (CEO kararı, 2026-12-21)
1. **Canlı site ve mevcut TWA:** main dalı, calojemax.github.io/tradejournal ve mevcut TWA uygulaması CEO'nun açık onayı olmadan değişmez. Bu kural acil düzeltmeler için de geçerlidir.
2. **Gerçek veri:** Gerçek Firestore verisine (`users/{uid}/trades`) dokunulmaz. Testler yalnızca Firebase Emulator ya da sahte veriyle yapılır. Gerçek projede yazma, silme, toplu işlem ya da veri taşıma yapılmaz.
3. **Geriye dönük uyumluluk:** Veri yapısı ve localStorage anahtarları (`tradelog_v3`, `tradelog_sync_*` vb.) geriye dönük uyumlu kalır. Yeni uygulama mevcut kayıtları aynen okuyabilmelidir. Alan silinmez ya da yeniden adlandırılmaz.
4. **Firebase ayarları:** Firestore kuralları, App Check ve Auth ayarlarındaki her değişiklik, uygulanmadan önce CEO'ya "mevcut kullanımı nasıl etkiler" notuyla sunulur.
5. **Ayrı paket:** Mağaza uygulaması ayrı paket olarak geliştirilir. Mevcut TWA ve web sürümü, yeni uygulama onaylanıp yayına çıkana kadar olduğu gibi çalışır.
