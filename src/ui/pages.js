// TradeLog — Sekme gezinmesi.
// Aşama 2, Kart 4: src/legacy/app.js'ten taşındı; fonksiyon gövdeleri değişmedi.

import { updateAnalytics } from '../features/analytics/analytics.js';
import { renderReview } from '../features/review/review.js';
import { updateDisciplineWarnings } from '../features/discipline/warnings.js';

export function switchPage(page, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  btn.classList.add('active');
  if (page === 'analytics') updateAnalytics();
  if (page === 'review') renderReview();
  if (page === 'add') updateDisciplineWarnings();
}
