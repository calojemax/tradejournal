// TradeLog — Firebase modüler SDK: firestore (npm firebase@13.5.1). Kart 3.4 / A3-15: ayrı, tembel parça.
// Yalnızca ./firebase-sdk.js (loadFirestoreSdk) dinamik olarak içe aktarır: oturum açıkken (ya da cihazda
// önceki oturumun Firestore önbelleği silinmeyi beklerken). Girişsiz kullanıcı bu parçayı hiç indirmez.
// onLog burada da dışa aktarılır: @firebase/logger kullanıcı işleyicisini yalnızca o an var olan günlükçülere
// bağlar; Firestore'un günlükçüsü bu parça yüklenince oluşur (sync/firebase.js → watchCacheFallback).
export { onLog } from 'firebase/app';
export {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager, collection, doc,
  setDoc, deleteDoc, onSnapshot, getDocFromCache, terminate, clearIndexedDbPersistence,
  // Kart 3.4 hesap silme
  writeBatch, getDocsFromServer, getDocFromServer, waitForPendingWrites,
} from 'firebase/firestore';
