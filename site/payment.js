// ChessReview — page de paiement dédiée (prix en dollars US, récapitulatif clair).
// Le montant et le produit réels restent décidés côté serveur par Maketou.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initI18n, t, setLang, getLang } from './lang/i18n.js';
import { PLAN_FEATURES, PLAN_PRICES } from './plans.js';

const firebaseConfig = {
  apiKey: 'AIzaSyB23OBtkFEhuIoXSIbL7WrOEH6fCn8rZwo',
  authDomain: 'chessreview-0.firebaseapp.com',
  projectId: 'chessreview-0',
  storageBucket: 'chessreview-0.firebasestorage.app',
  messagingSenderId: '724975191818',
  appId: '1:724975191818:web:14557ff9dd8a6c62d21cf3'
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

const root = document.getElementById('pay-root');
const toastEl = document.getElementById('pay-toast');
const params = new URLSearchParams(location.search);
const langParam = params.get('lang');
let plan = params.get('plan');
let period = params.get('period');
let currentUser = null;
let submitting = false;

const $ = sel => document.querySelector(sel);
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const icon = name => ({
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.2 16.6 4.8 12.2l1.5-1.5 2.9 2.9 8.5-8.5 1.5 1.5-10 10Z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Zm3 4a1.5 1.5 0 0 1 .75 2.8V18a.75.75 0 0 1-1.5 0v-1.2A1.5 1.5 0 0 1 12 14Z"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm0 2v.2l8 5 8-5V7H4Zm16 10V9.6l-7.4 4.6a1.1 1.1 0 0 1-1.2 0L4 9.6V17h16Z"/></svg>',
  card: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm0 3v2h18V8H3Zm0 4v5h18v-5H3Zm2 2h5v1.5H5V14Z"/></svg>',
  mobile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm0 2v14h8V4H8Zm4 17.2a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z"/></svg>',
  crypto: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm.9 3.4v1.2c1.5.2 2.6 1.1 2.8 2.5h-1.8c-.1-.7-.6-1.1-1.4-1.1-.8 0-1.3.3-1.3.9 0 .5.4.8 1.6 1.1 1.9.4 2.9 1.1 2.9 2.6 0 1.5-1.1 2.5-2.8 2.7v1.2h-1.6v-1.2c-1.7-.2-2.8-1.1-3-2.7h1.8c.2.8.8 1.3 1.8 1.3 1 0 1.5-.4 1.5-1 0-.6-.4-.9-1.8-1.2-1.8-.4-2.7-1.1-2.7-2.5 0-1.4 1-2.3 2.6-2.5V7.4h1.4Z"/></svg>'
}[name] || '');

function toast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { toastEl.hidden = true; }, 5000);
}

function setUrl(plan, period) {
  const next = new URL(location.href);
  next.searchParams.set('plan', plan);
  next.searchParams.set('period', period);
  history.replaceState({}, '', next);
}

function validSelection() {
  if (!['basic', 'premium'].includes(plan)) plan = 'basic';
  if (!['monthly', 'annual'].includes(period)) period = 'monthly';
}

function summaryHtml() {
  const price = PLAN_PRICES[period][plan];
  const planName = plan === 'premium' ? 'Premium' : 'Basic';
  const periodName = period === 'annual' ? t('Annuel') : t('Mensuel');
  return `
    <section class="pay-card pay-summary" aria-labelledby="pay-title">
      <span class="pay-eyebrow">${escapeHTML(t('RÉCAPITULATIF'))}</span>
      <h1 id="pay-title">${escapeHTML(t('Offre'))} ChessReview ${escapeHTML(planName)}</h1>
      <p class="pay-sub">${escapeHTML(t('Ton abonnement démarre dès la confirmation du paiement.'))}</p>
      <div class="pay-period-toggle" role="group" aria-label="${escapeHTML(t('Durée de l’abonnement'))}">
        <button type="button" data-period="monthly" class="${period === 'monthly' ? 'on' : ''}" aria-pressed="${period === 'monthly'}">${escapeHTML(t('Mensuel'))}</button>
        <button type="button" data-period="annual" class="${period === 'annual' ? 'on' : ''}" aria-pressed="${period === 'annual'}">${escapeHTML(t('Annuel'))}</button>
      </div>
      <div class="pay-price-block">
        <span class="pay-price-now">${escapeHTML(price.main)}</span>
        <span class="pay-price-unit">${escapeHTML(price.unit)}</span>
        ${price.old ? `<s class="pay-price-old" aria-label="${escapeHTML(t('Ancien prix'))}">${escapeHTML(price.old)}</s>` : ''}
        ${price.save ? `<span class="pay-price-save">${escapeHTML(price.save)}</span>` : ''}
      </div>
      <ul class="pay-features">
        ${PLAN_FEATURES[plan].map(feature => `<li>${icon('check')}<span>${escapeHTML(t(feature))}</span></li>`).join('')}
      </ul>
      <div class="pay-total">
        <span>${escapeHTML(t('Total à payer aujourd’hui'))}</span>
        <div>
          <strong>${escapeHTML(price.main)}</strong>
          <small>${escapeHTML(periodName)} · ${escapeHTML(t('paiement unique'))}</small>
        </div>
      </div>
    </section>`;
}

function formHtml() {
  const price = PLAN_PRICES[period][plan];
  const displayName = String(currentUser?.displayName || '').trim();
  const first = displayName.split(/\s+/)[0] || '';
  const last = displayName.split(/\s+/).slice(1).join(' ') || '';
  return `
    <section class="pay-card pay-form" aria-labelledby="pay-form-title">
      <h2 id="pay-form-title">${escapeHTML(t('Finalise ton paiement'))}</h2>
      <p class="pay-sub">${escapeHTML(t('Vérifie tes informations puis choisis ton moyen de paiement.'))}</p>
      <div class="pay-account">
        ${icon('mail')}<span>${escapeHTML(t('Compte'))}</span><b data-no-i18n>${escapeHTML(currentUser?.email || '')}</b>
      </div>
      <form id="pay-form" novalidate>
        <div id="pay-error-slot"></div>
        <div class="pay-fields">
          <label class="pay-field">
            <span>${escapeHTML(t('Prénom'))}</span>
            <input id="pay-first" name="firstName" type="text" autocomplete="given-name" maxlength="60" required value="${escapeHTML(first)}" placeholder="${escapeHTML(t('Ton prénom'))}" />
          </label>
          <label class="pay-field">
            <span>${escapeHTML(t('Nom'))}</span>
            <input id="pay-last" name="lastName" type="text" autocomplete="family-name" maxlength="60" required value="${escapeHTML(last)}" placeholder="${escapeHTML(t('Ton nom'))}" />
          </label>
        </div>
        <p class="pay-methods-title">${escapeHTML(t('Moyen de paiement souhaité'))}</p>
        <div class="pay-methods" role="radiogroup" aria-label="${escapeHTML(t('Moyen de paiement souhaité'))}">
          <label class="pay-method">
            <input type="radio" name="paymentMethod" value="card" checked />
            <span class="pay-method-icon">${icon('card')}</span>
            <span class="pay-method-copy"><strong>${escapeHTML(t('Carte bancaire'))}</strong><small>${escapeHTML(t('Visa, Mastercard — paiement international en USD'))}</small></span>
            <span class="pay-method-check" aria-hidden="true"></span>
          </label>
          <label class="pay-method">
            <input type="radio" name="paymentMethod" value="mobile_money" />
            <span class="pay-method-icon">${icon('mobile')}</span>
            <span class="pay-method-copy"><strong>${escapeHTML(t('Mobile Money'))}</strong><small>${escapeHTML(t('Orange Money, MTN, Moov, Wave…'))}</small></span>
            <span class="pay-method-check" aria-hidden="true"></span>
          </label>
          <label class="pay-method">
            <input type="radio" name="paymentMethod" value="crypto" />
            <span class="pay-method-icon">${icon('crypto')}</span>
            <span class="pay-method-copy"><strong>${escapeHTML(t('Crypto-monnaie'))}</strong><small>${escapeHTML(t('USDT, USDC, BTC…'))}</small></span>
            <span class="pay-method-check" aria-hidden="true"></span>
          </label>
        </div>
        <button type="submit" class="pay-submit" id="pay-submit">${escapeHTML(t('Payer'))} ${escapeHTML(price.main)}</button>
      </form>
      <p class="pay-note">${icon('lock')}<span>${escapeHTML(t('Paiement sécurisé par Maketou. Tu seras redirigé vers la page de paiement pour confirmer en dollars US.'))}</span></p>
      <a class="pay-back" href="./">← ${escapeHTML(t('Retour à ChessReview'))}</a>
    </section>`;
}

function authRequiredHtml() {
  const next = 'payment.html?' + params.toString();
  return `
    <section class="pay-card pay-auth">
      <img src="images/chessreview-mark.svg" alt="" />
      <h1>${escapeHTML(t('Connecte-toi pour payer'))}</h1>
      <p>${escapeHTML(t('Ton paiement est rattaché à ton compte ChessReview. Connecte-toi puis reviens sur cette page.'))}</p>
      <a class="pay-submit" href="./?next=${encodeURIComponent(next)}">${escapeHTML(t('Se connecter'))}</a>
    </section>`;
}

function render() {
  validSelection();
  if (!currentUser) {
    root.innerHTML = authRequiredHtml();
    return;
  }
  root.innerHTML = `${summaryHtml()}${formHtml()}`;
  bindForm();
}

function bindForm() {
  document.querySelectorAll('[data-period]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.period === period) return;
      period = button.dataset.period;
      setUrl(plan, period);
      render();
    });
  });
  const form = $('#pay-form');
  if (!form) return;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitting) return;
    const errorSlot = $('#pay-error-slot');
    errorSlot.innerHTML = '';
    const firstName = String($('#pay-first')?.value || '').trim();
    const lastName = String($('#pay-last')?.value || '').trim();
    const paymentMethod = form.querySelector('input[name="paymentMethod"]:checked')?.value || 'card';
    if (!firstName || !lastName) {
      errorSlot.innerHTML = `<p class="pay-error" role="alert">${escapeHTML(t('Renseigne ton prénom et ton nom pour continuer.'))}</p>`;
      (!$('#pay-first')?.value.trim() ? $('#pay-first') : $('#pay-last'))?.focus();
      return;
    }
    submitting = true;
    const button = $('#pay-submit');
    if (button) {
      button.disabled = true;
      button.innerHTML = `<span class="pay-spinner" aria-hidden="true"></span>${escapeHTML(t('Préparation du paiement…'))}`;
    }
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch('/.netlify/functions/maketou-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan, period, firstName, lastName, paymentMethod })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.redirectUrl) throw new Error(data.error || t('Le paiement n’est pas disponible pour le moment. Réessaie dans un instant.'));
      const paymentUrl = new URL(data.redirectUrl);
      if (paymentUrl.protocol !== 'https:') throw new Error(t('Adresse de paiement non sécurisée.'));
      window.location.assign(paymentUrl.href);
    } catch (error) {
      submitting = false;
      if (button) {
        button.disabled = false;
        button.textContent = `${t('Payer')} ${PLAN_PRICES[period][plan].main}`;
      }
      errorSlot.innerHTML = `<p class="pay-error" role="alert">${escapeHTML(error.message || t('Impossible de préparer le paiement. Réessaie plus tard.'))}</p>`;
      toast(error.message || t('Impossible de préparer le paiement. Réessaie plus tard.'));
    }
  });
}

initI18n();
if (langParam === 'fr' || langParam === 'en') setLang(langParam);
document.documentElement.lang = getLang();

onAuthStateChanged(auth, user => {
  currentUser = user;
  render();
});
