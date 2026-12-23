// TradeLog — kayıt → bulut push bağlantısı (Aşama 2, Kart 4, adım 2).
//
// Eskiden saveData() `if (typeof cloudSchedulePush === 'function') cloudSchedulePush();` diyordu:
// iki klasik betik ortak global kapsamı paylaştığı için bulut betiği yüklüyse çağrı yapılıyordu.
// Modüllerde bu örtük bağ yok; ayrıca storage/persist.js → sync/firebase.js doğrudan import'u
// döngü kurardı (firebase.js de saveData'yı kullanıyor). Bu yüzden bulut modülü push
// fonksiyonunu burada kaydeder, saveData yalnızca requestCloudPush()'u çağırır.
// sync/firebase.js modül değerlendirilirken kaydolur, yani init()'ten ve ilk saveData()'dan
// önce; davranış eskisiyle aynı (bulut modülü her zaman yükleniyor).
let pushHook = null;

export function registerCloudPush(fn) { pushHook = fn; }

export function requestCloudPush() { if (pushHook) pushHook(); }
