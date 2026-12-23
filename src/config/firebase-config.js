// TradeLog — Firebase web yapılandırması (herkese açık; değerler değişmedi).
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

// ══════════════════════════════════════════════════════════════
// ── BULUT SENKRONİZASYONU (Firebase Auth + Firestore) ──
// Yapı: users/{uid}/trades/{tradeId} → { data: JSON string, u: updatedAt }
// Yerel kopya (IndexedDB) her zaman kalır; bulut, cihazlar arası köprüdür.
// ══════════════════════════════════════════════════════════════
export const firebaseConfig = {
  apiKey: "AIzaSyCOFKGT6FlWuXUs__c1ryDWd8Otyh0yHj4",
  authDomain: "tradejournal-ae527.firebaseapp.com",
  projectId: "tradejournal-ae527",
  storageBucket: "tradejournal-ae527.firebasestorage.app",
  messagingSenderId: "299041283678",
  appId: "1:299041283678:web:bc9c657a8d6743dd371ecf"
};
