# TradeLog — release (minifyEnabled true, R8) kuralları. Kart 3.6 denetimi:
#
# - Capacitor çekirdeği (@capacitor/android) consumerProguardFiles ile kendi kurallarını getirir:
#   @CapacitorPlugin sınıfları, @PluginMethod / @PermissionCallback / @ActivityCallback yöntemleri ve
#   Plugin alt sınıflarının tamamı korunur (eklentiler capacitor.plugins.json'dan adla, yansımayla yüklenir).
# - Eklentiler (app, camera, filesystem, share 9.x) consumerProguardFiles bildiriyor; sınıfları yukarıdaki
#   Plugin kuralıyla korunur. ioncamera/ionfilesystem kütüphanelerinde yansıma yok (model sınıflarında
#   yalnızca Gson @SerializedName notu var, Gson çağrılmıyor).
# - WebView köprüsü (@JavascriptInterface) proguard-android-optimize.txt varsayılanıyla korunur.
# - Firebase yerel SDK'sı YOK: Firebase (Auth/Firestore) web katmanında JS SDK olarak çalışır, R8'den etkilenmez.
#   Kart 3.2'de yerel bir Firebase/Google giriş eklentisi eklenirse onun consumer kuralları denetlenmeli.
# R8 eşleme dosyası (mapping.txt) CI'da AAB ile birlikte artefakta konur (Play Console'a yüklenebilir).

# Play Console / çökme raporlarında okunur yığın izleri için satır numaraları korunur.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
