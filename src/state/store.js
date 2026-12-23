// TradeLog — paylaşılan durum deposu (Aşama 2, Kart 4).
//
// Birden fazla modülün okuduğu ya da yazdığı üst düzey değişkenler burada yaşar.
// ES modülü dışa aktarımları canlı bağdır: okuyan modüller `trades`, `selectedDir` … adlarını
// eskisi gibi doğrudan kullanır, her okumada güncel değeri görür. İçe aktarılan bağ ise
// başka modülden yeniden atanamaz; bu yüzden her yeniden atama `setX(v)` ile yapılır
// (`x = v` → `setX(v)`; setter atanan değeri döndürür, ifade anlamı aynı kalır).
// Yerinde değişiklikler (`trades.push`, `cfReview.again = …`, `cloud.user = …`) setter gerektirmez.
// Not: `inlineReview`'in setter'ı `setInlineReviewState`; `setInlineReview` adı zaten
// satır içi işleyicinin (features/trades/inline-review.js).

import { readLegacyTrades } from '../storage/legacy.js';

// ── Veri: işlem listesi ve bulut durumu ──
export let trades = readLegacyTrades(); // G-15: güvenli okuma. sync fallback, replaced by IndexedDB load in init()
export const cloud = {
  auth: null, db: null, user: null, unsub: null,
  synced: {},            // tradeId -> hash of last version known to be in the cloud
  initialSynced: false,  // first server snapshot processed?
  pushTimer: null, pushing: false, pushAgain: false,
  deleting: false,       // Kart 3.4: hesap silme sürüyor ya da yarım kaldı → senkron durur
  status: 'off'          // off | syncing | ok | offline | error | deleting
};

// ── Giriş formu (+ Ekle) ──
export let selectedDir = 'long';
export let selectedTradeStatus = 'open';
export let entryOutcome = null;
export let entryPnl = null;
export let selectedPlan = null;
export let selectedSetupQuality = null;
export let selectedMistakes = [];
export let screenshotData = null;
export let editingTradeId = null;

// ── Kapanış modalı: kapanış kimliğinin tek kaynağı (Kart 8: window.CLOSE_ID kaldırıldı; recalcClose/closeTrade buradan okur) ──
export let activeCloseId = null;

// ── Satır içi kapanış incelemesi (+ Ekle, KAPALI seçiliyken) ──
export let inlineReview = { again: null, exit: null, plan: null };
export let inlineMistakes = [];
export let inlineCloseScreenshotData = null;

// ── Görsel / kırpma ──
export let cropperInstance = null;
export let closeScreenshotData = null;

// ── Pozisyon modalları (kademe ekle, kısmi çıkış) ──
export let activeAddPositionId = null;
export let activePartialCloseId = null;

// ── Setter'lar ──
export function setTrades(v) { return (trades = v); }
export function setSelectedDir(v) { return (selectedDir = v); }
export function setSelectedTradeStatus(v) { return (selectedTradeStatus = v); }
export function setEntryOutcome(v) { return (entryOutcome = v); }
export function setEntryPnl(v) { return (entryPnl = v); }
export function setSelectedPlan(v) { return (selectedPlan = v); }
export function setSelectedSetupQuality(v) { return (selectedSetupQuality = v); }
export function setSelectedMistakes(v) { return (selectedMistakes = v); }
export function setScreenshotData(v) { return (screenshotData = v); }
export function setEditingTradeId(v) { return (editingTradeId = v); }
export function setActiveCloseId(v) { return (activeCloseId = v); }
export function setInlineReviewState(v) { return (inlineReview = v); }
export function setInlineMistakes(v) { return (inlineMistakes = v); }
export function setInlineCloseScreenshotData(v) { return (inlineCloseScreenshotData = v); }
export function setCropperInstance(v) { return (cropperInstance = v); }
export function setCloseScreenshotData(v) { return (closeScreenshotData = v); }
export function setActiveAddPositionId(v) { return (activeAddPositionId = v); }
export function setActivePartialCloseId(v) { return (activePartialCloseId = v); }
