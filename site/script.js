import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, updateProfile, onAuthStateChanged, signOut, reauthenticateWithPopup, reauthenticateWithCredential, EmailAuthProvider } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, getDocFromCache, setDoc, collection, getDocs, writeBatch, serverTimestamp, query, orderBy, limit, startAfter, where, increment, onSnapshot } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { Chess } from './vendor/chess.js';
import { initI18n, t, getLang, getLocale, setLang, onLangChange, translateTree } from './lang/i18n.js';
import { PLANS, PLAN_FEATURES, PLAN_PRICES, TRIAL_DAYS, formatTimeLeft, resolveAccess } from './plans.js';
import { emptyPuzzleStats, mergePuzzleStats, mergeSolvedPuzzleIds } from './puzzle-progress.mjs';
import { initPlayPage } from './play.mjs';
import { initLearnPage } from './learn.mjs';
import { initWatchPage } from './watch.mjs';
import { recordLearningActivity } from './progress-utils.mjs';
import { initAuthScene3D, applyScene3DSettings } from './scene3d.js';
let billingPeriod = 'monthly';

// Configuration publique de l'application cloud ChessAnalyx.
const firebaseConfig = {
  apiKey: 'AIzaSyB23OBtkFEhuIoXSIbL7WrOEH6fCn8rZwo',
  authDomain: 'chessreview-0.firebaseapp.com',
  projectId: 'chessreview-0',
  storageBucket: 'chessreview-0.firebasestorage.app',
  messagingSenderId: '724975191818',
  appId: '1:724975191818:web:14557ff9dd8a6c62d21cf3'
};

const app = initializeApp(firebaseConfig);
// La balise canonique statique pointe vers le domaine de production ; sur les déploiements de préversion
// (netlify.app, localhost), on la laisse inchangée pour ne pas référencer une URL temporaire.
const canonicalLink = document.querySelector('link[rel="canonical"]');
if (!canonicalLink) { const link = document.createElement('link'); link.rel = 'canonical'; link.href = `${location.origin}${location.pathname}`; document.head.append(link); }
const auth = getAuth(app);
try { auth.languageCode = getLang() === 'fr' ? 'fr' : 'en'; } catch {}
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (error) { console.warn('Cache local persistant indisponible :', error); db = getFirestore(app); }
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const TABLE_CHUNK = 100;
// Jusqu'à 20 emplacements de profils (Chess.com et/ou Lichess). Basic : 10, Premium : 20 ; aucun accès sans abonnement.
const ACCOUNT_KEYS = Array.from({ length: 20 }, (_, i) => (i === 0 ? 'chesscom' : `chesscom${i + 1}`));
const maxProfiles = () => state.access?.maxProfiles ?? 0;
const REVIEW_VERSION = 3;
const DEFAULT_AVATAR = 'images/chess-avatar-default.svg';
// Toutes les pièces (analyse, mini-échiquiers, puzzles, vignettes et vidéo) proviennent du jeu local choisi dans les préférences.
// Chaque jeu est un dossier de 12 SVG (images/pieces/<jeu>/), aucun CDN externe n'est utilisé.
const PIECE_SETS = {
  classic:  { name: 'Classique',   desc: 'Épuré, plat et très lisible',        folder: '' },
  cburnett: { name: 'Tournoi',     desc: 'Le grand classique des tournois',    folder: 'cburnett/' },
  staunton: { name: 'Staunton 3D', desc: 'Ivoire & ébène, relief travaillé',   folder: 'staunton/' },
  neo:      { name: 'Néo',         desc: 'Géométrique et moderne',             folder: 'neo/' },
  neon:     { name: 'Néon',        desc: 'Verre lumineux cyan & magenta',      folder: 'neon/' }
};
const PIECE_SETS_PUBLIC = ['staunton', 'neo', 'neon', 'cburnett', 'classic'];
const DEFAULT_PIECE_SET = 'staunton';
const normalizePieceSet = value => (PIECE_SETS[value] ? value : DEFAULT_PIECE_SET);
const pieceSrc = (color, type) => `images/pieces/${PIECE_SETS[normalizePieceSet(state?.settings?.pieceSet)].folder}${color}${type}.svg`;
const MOVE_BADGE_SRC = cls => `images/move-badges/${cls}.svg`;
const emptyTotals = () => ({ total: 0, wins: 0, losses: 0, draws: 0, analysed: 0 });

const state = {
  user: null, profile: {}, pendingWelcome: false, currentGame: null, currentChess: null,
  verboseMoves: [], ply: 0, flipped: false, startFen: null, startColor: 'w', bookPly: 0,
  authMode: 'login', theme: 'dark',
  settings: { boardStyle: 'wood-dark', lightSquare: '#ead7bd', darkSquare: '#68452f', pieceSet: 'staunton', autoOrientation: true, showLegalMoves: true, analysisDepth: 16, acquisitionSource: '', lang: 'fr', onboardingCompleted: false },
  pool: null, enginePromise: null, engineLabel: '', engineBusy: false, analysisRun: 0,
  analysis: [], series: [], accuracy: null, startEw: undefined,
  activeChessAccountKey: 'chesscom', buckets: {}, syncStatus: {}, deleteArmed: null, addingProfile: false,
  analysisCache: new Map(), pendingDeletes: new Map(),
  // État interactif de l'échiquier & exploration libre
  selectedSquare: null, legalTargets: [], branch: null, branchRun: 0,
  engineReply: false, retryMode: null, pendingPromotion: null,
  userMarks: new Set(), userArrows: [],
  tableLimit: TABLE_CHUNK, livePollTimer: null, lastLiveCheck: 0,
  opponentAvatars: new Map(), currentPage: 'dashboard', pendingPly: 0
};

function bucket(key = state.activeChessAccountKey) {
  return state.buckets[key] ||= {
    games: [], gameIds: new Set(), totals: emptyTotals(), loaded: false, loading: null,
    seq: 0, cloudSynced: false, preload: null
  };
}
Object.defineProperties(state, {
  games: { get() { return bucket().games; }, set(value) { bucket().games = value; bucket().gameIds = new Set(value.map(g => g.id)); } },
  gameTotals: { get() { return bucket().totals; }, set(value) { bucket().totals = value; } }
});

function toast(message, type = 'success') {
  const node = document.createElement('div');
  node.className = `toast ${type === 'error' ? 'error' : ''}`;
  node.textContent = message;
  $('#toast-region')?.append(node);
  setTimeout(() => node.remove(), 4400);
}
function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) { button.dataset.oldText = button.innerHTML; button.disabled = true; button.textContent = label || 'Patiente…'; }
  else { button.disabled = false; if (button.dataset.oldText) button.innerHTML = button.dataset.oldText; }
}
function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function formatNumber(n) {
  return Number(n || 0).toLocaleString(getLocale());
}
function displayName(user) { return user?.displayName || user?.email?.split('@')[0] || 'Joueur'; }
function userRef() { return doc(db, 'users', state.user.uid); }
function gamesRef() { return collection(db, 'users', state.user.uid, 'games'); }
function chessAccounts() { return state.profile.accounts || {}; }
function activeChessAccount() { return chessAccounts()[state.activeChessAccountKey] || null; }
window.ChessAnalyxActiveProfile = () => activeChessAccount();
function safeDate(value) {
  if (!value) return 'Date inconnue';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Date inconnue' : d.toLocaleDateString(getLocale(), { day: '2-digit', month: 'short', year: 'numeric' });
}
function resultForPlayer(game) { return game.playerResult || 'unknown'; }
function resultLabel(result) { return result === 'win' ? 'Victoire' : result === 'loss' ? 'Défaite' : result === 'draw' ? 'Nulle' : 'Terminée'; }

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const chunkArray = (items, size) => { const out = []; for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size)); return out; };
const lsGet = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const lsSet = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
let lastToastText = '', lastToastAt = 0;
function toastOnce(message, type = 'error') {
  const now = Date.now();
  if (message === lastToastText && now - lastToastAt < 8000) return;
  lastToastText = message; lastToastAt = now; toast(message, type);
}

// ---------------- Formatage officiel des cadences ----------------
function timeCategory(raw = '') {
  const str = String(raw || '').trim();
  if (!str || str === '—') return 'other';
  if (str.includes('/')) return 'daily';
  const [baseStr, incStr] = str.split('+');
  const base = Number(baseStr) || 0;
  const inc = Number(incStr) || 0;
  const estimated = base + 40 * inc;
  if (estimated < 180) return 'bullet';
  if (estimated < 600) return 'blitz';
  return 'rapid';
}
function timeCategoryLabel(cat) {
  return { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Différé' }[cat] || '';
}
function formatTimeControl(raw = '') {
  const str = String(raw || '').trim();
  if (!str || str === '—') return 'Cadence libre';
  if (str.includes('/')) {
    const parts = str.split('/');
    const sec = Number(parts[1] || parts[0]) || 86400;
    const days = Math.max(1, Math.round(sec / 86400));
    return days === 1 ? '1 jour / coup' : `${days} jours / coup`;
  }
  const [baseStr, incStr] = str.split('+');
  const base = Number(baseStr);
  const inc = Number(incStr || 0);
  if (!Number.isFinite(base) || base <= 0) return str;
  let main;
  if (base < 60) {
    main = `${base} s`;
  } else {
    const mins = Math.floor(base / 60);
    const rem = base % 60;
    main = rem ? `${mins} min ${rem} s` : `${mins} min`;
  }
  return inc > 0 ? `${main} + ${inc} s` : main;
}

// ---------------- Stockage local haute capacité (1000 / 10 000+ parties instantanées) ----------------
const GAMES_DB_NAME = 'chessanalyx-games-v1';
let gamesDbPromise = null;
function openGamesDb() {
  if (gamesDbPromise) return gamesDbPromise;
  gamesDbPromise = new Promise(resolve => {
    if (!('indexedDB' in window)) return resolve(null);
    const req = indexedDB.open(GAMES_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains('games')) {
        const store = idb.createObjectStore('games', { keyPath: 'storeKey' });
        store.createIndex('byAccount', 'accountKey', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
  return gamesDbPromise;
}
function accountStoreKey(username) {
  return `${state.user?.uid || 'anon'}:${String(username || '').toLowerCase()}`;
}
async function readLocalGames(username) {
  const idb = await openGamesDb();
  if (!idb || !username) return [];
  const aKey = accountStoreKey(username);
  return new Promise(resolve => {
    try {
      const tx = idb.transaction('games', 'readonly');
      const req = tx.objectStore('games').index('byAccount').getAll(aKey);
      req.onsuccess = () => resolve((req.result || []).map(({ storeKey, accountKey, ...rest }) => rest));
      req.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}
async function writeLocalGames(username, games) {
  if (!games?.length || !username) return;
  const idb = await openGamesDb();
  if (!idb) return;
  const aKey = accountStoreKey(username);
  for (const part of chunkArray(games, 500)) {
    await new Promise(resolve => {
      try {
        const tx = idb.transaction('games', 'readwrite');
        const store = tx.objectStore('games');
        for (const g of part) {
          if (!g?.id) continue;
          store.put({ ...g, accountKey: aKey, storeKey: `${aKey}:${g.id}` });
        }
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      } catch { resolve(); }
    });
  }
}
async function deleteLocalGames(username) {
  const idb = await openGamesDb();
  if (!idb || !username) return;
  const aKey = accountStoreKey(username);
  return new Promise(resolve => {
    try {
      const tx = idb.transaction('games', 'readwrite');
      const store = tx.objectStore('games');
      const req = store.index('byAccount').getAllKeys(aKey);
      req.onsuccess = () => {
        for (const k of (req.result || [])) store.delete(k);
      };
      tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
    } catch { resolve(); }
  });
}

// ---------------- Authentification ----------------
function showAuthMode(mode) {
  state.authMode = mode;
  const signup = mode === 'signup';
  $('#auth-title').textContent = signup ? 'Crée ton compte.' : 'Connecte-toi.';
  $('#auth-subtitle').textContent = signup ? 'Ton studio d’analyse commence ici.' : 'Retrouve toutes tes parties et continue ton entraînement.';
  $('#auth-submit').innerHTML = signup ? 'Créer mon compte <i class="fa-solid fa-arrow-right"></i>' : 'Se connecter <i class="fa-solid fa-arrow-right"></i>';
  $('#switch-copy').textContent = signup ? 'Tu as déjà un compte ?' : 'Tu n’as pas encore de compte ?';
  $('#auth-switch').textContent = signup ? 'Se connecter' : 'Créer un compte';
  $('#name-field-wrap').classList.toggle('hidden', !signup);
  $('#forgot-password').classList.toggle('hidden', signup);
  $('#auth-password').autocomplete = signup ? 'new-password' : 'current-password';
}
$('#auth-switch').addEventListener('click', () => showAuthMode(state.authMode === 'login' ? 'signup' : 'login'));
$('#auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#auth-submit');
  setBusy(button, true, 'Connexion…');
  const email = $('#auth-email').value.trim();
  const password = $('#auth-password').value;
  try {
    if (state.authMode === 'signup') {
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      const name = $('#auth-name').value.trim();
      if (name) await updateProfile(credential.user, { displayName: name });
      await setDoc(doc(db, 'users', credential.user.uid), {
        displayName: name || email.split('@')[0], email, createdAt: serverTimestamp(),
        accounts: { chesscom: null },
        activeChessAccountKey: 'chesscom', settings: state.settings
      }, { merge: true });
      toast('Ton compte ChessAnalyx est prêt.');
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      toast('Connexion réussie.');
    }
  } catch (error) { toast(authError(error), 'error'); }
  finally { setBusy(button, false); }
});
$('#google-login').addEventListener('click', async () => {
  try { await signInWithPopup(auth, googleProvider); toast('Connexion Google réussie.'); }
  catch (error) { toast(authError(error), 'error'); }
});
$('#forgot-password').addEventListener('click', async () => {
  const email = $('#auth-email').value.trim();
  if (!email) return toast('Entre ton adresse e-mail avant de demander la réinitialisation.', 'error');
  const button = $('#forgot-password');
  setBusy(button, true, 'Envoi…');
  try {
    // E-mail de réinitialisation entièrement aux couleurs de ChessAnalyx, dans la langue choisie.
    // Si la fonction n'est pas disponible (aperçu local, e-mails non configurés), on bascule sur l'e-mail Firebase.
    let sent = false;
    try {
      const res = await fetch('/.netlify/functions/password-reset', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, lang: getLang() })
      });
      sent = res.ok;
    } catch {}
    if (!sent) await sendPasswordResetEmail(auth, email);
    toast('E-mail de réinitialisation envoyé. Consulte ta boîte de réception.');
  } catch (error) { toast(authError(error), 'error'); }
  finally { setBusy(button, false); }
});
function authError(error) {
  const map = {
    'auth/email-already-in-use': 'Cette adresse e-mail possède déjà un compte.',
    'auth/invalid-email': 'Adresse e-mail invalide.',
    'auth/weak-password': 'Choisis un mot de passe d’au moins 8 caractères.',
    'auth/invalid-credential': 'Adresse e-mail ou mot de passe incorrect.',
    'auth/popup-closed-by-user': 'La fenêtre Google a été fermée.',
    'auth/unauthorized-domain': 'Ce domaine n’est pas autorisé pour la connexion.'
  };
  return map[error.code] || error.message || 'Une erreur est survenue.';
}

// ---------------- Session / profil ----------------
const profileQueue = { patch: {}, timer: null, last: Promise.resolve() };
const isPlain = value => value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
function mergePatch(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (isPlain(value)) { if (!isPlain(target[key])) target[key] = {}; mergePatch(target[key], value); }
    else target[key] = value;
  }
  return target;
}
function saveProfile(patch) {
  mergePatch(state.profile, patch);
  mergePatch(profileQueue.patch, patch);
  if (!profileQueue.timer) profileQueue.timer = setTimeout(flushProfile, 40);
  return profileQueue.last;
}
function flushProfile() {
  clearTimeout(profileQueue.timer);
  profileQueue.timer = null;
  const patch = profileQueue.patch;
  profileQueue.patch = {};
  if (!state.user || !Object.keys(patch).length) return profileQueue.last;
  profileQueue.last = setDoc(userRef(), patch, { merge: true }).catch(error => {
    console.warn('Sauvegarde du profil en attente :', error);
    toastOnce('Sauvegarde en attente de connexion. Tes modifications sont conservées localement.');
  });
  return profileQueue.last;
}
window.addEventListener('pagehide', flushProfile);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushProfile();
  else if (document.visibilityState === 'visible' && state.user && activeChessAccount()) void checkLiveNewGames();
});
window.addEventListener('focus', () => { if (state.user && activeChessAccount()) void checkLiveNewGames(); });
window.addEventListener('online', () => { if (state.user && activeChessAccount()) void checkLiveNewGames(true); });

function applyProfile(data) {
  state.profile = { ...data };
  const baseAccounts = Object.fromEntries(ACCOUNT_KEYS.map(k => [k, null]));
  state.profile.accounts = { ...baseAccounts, ...(data.accounts || {}) };
  // Jeu de pièces choisi avant connexion (écran d'accueil) : utilisé si le profil n'en a pas encore enregistré.
  let preferredPieceSet = null; try { preferredPieceSet = localStorage.getItem('cr:pieceSet'); } catch {}
  state.settings = {
    boardStyle: 'wood-dark', lightSquare: '#ead7bd', darkSquare: '#68452f', pieceSet: normalizePieceSet(preferredPieceSet || DEFAULT_PIECE_SET),
    autoOrientation: true, showLegalMoves: true, analysisDepth: 16,
    acquisitionSource: '', onboardingCompleted: false, ...(data.settings || {})
  };
  // Les anciennes palettes libres sont remplacées par des styles cohérents.
  if (!['wood-dark', 'walnut', 'green', 'obsidian', 'classic'].includes(state.settings.boardStyle)) state.settings.boardStyle = 'wood-dark';
  state.settings.pieceSet = normalizePieceSet(state.settings.pieceSet);
  if (state.settings.autoOrientation === undefined) state.settings.autoOrientation = true;
  if (state.settings.showLegalMoves === undefined) state.settings.showLegalMoves = true;
  state.theme = data.theme || 'dark';
  if (data.settings?.lang && data.settings.lang !== getLang()) setLang(data.settings.lang);
  let key = data.activeChessAccountKey;
  if (!state.profile.accounts[key]) key = ACCOUNT_KEYS.find(k => state.profile.accounts[k]) || 'chesscom';
  state.activeChessAccountKey = key;
}
function reconcileProfile(data) {
  if (data.createdAt) state.profile.createdAt = data.createdAt;
  if (JSON.stringify(data.subscription || null) !== JSON.stringify(state.profile.subscription || null)) { state.profile.subscription = data.subscription || null; if (state.sessionReady) refreshAccess(); }
  const baseAccounts = Object.fromEntries(ACCOUNT_KEYS.map(k => [k, null]));
  const accounts = { ...baseAccounts, ...(data.accounts || {}) };
  const changed = ACCOUNT_KEYS.some(k => (accounts[k]?.username || '') !== (state.profile.accounts?.[k]?.username || ''));
  if (!changed) return;
  state.profile.accounts = accounts;
  if (!accounts[state.activeChessAccountKey]) state.activeChessAccountKey = ACCOUNT_KEYS.find(k => accounts[k]) || 'chesscom';
  renderAll();
  const key = state.activeChessAccountKey;
  if (accounts[key]) void openAccount(key);
}
function resetSession() {
  ++state.analysisRun; state.engineBusy = false;
  clearInterval(state.livePollTimer); state.livePollTimer = null;
  for (const run of Object.values(syncRuns)) run.id++;
  state.buckets = {}; state.profile = {}; state.pendingWelcome = false; state.profileCreationPromise = null; state.syncStatus = {};
  state.currentGame = null; state.currentChess = null; state.analysis = [];
  state.branch = null; state.selectedSquare = null; state.legalTargets = [];
  state.activeChessAccountKey = 'chesscom';
  state.access = null; state.sessionReady = false; state.servicesBooted = false; hidePlans();
}
function newProfileData(user) {
  const baseAccounts = Object.fromEntries(ACCOUNT_KEYS.map(k => [k, null]));
  return { displayName: displayName(user), email: user.email || '', accounts: baseAccounts, activeChessAccountKey: 'chesscom', settings: state.settings };
}

let bootSeq = 0;
onAuthStateChanged(auth, async (user) => {
  const seq = ++bootSeq;
  state.user = user;
  if (!user) { puzzleCloudReadyUid = null; $('#mobile-tabbar')?.setAttribute('hidden', ''); resetSession(); $('#auth-screen').classList.remove('hidden'); $('#app-shell').classList.add('hidden'); showDeviceProfilePicker(); return; }
  $('#mobile-tabbar')?.removeAttribute('hidden'); $('#auth-screen').classList.add('hidden'); $('#app-shell').classList.remove('hidden');
  try {
    let data = null, fromCache = false;
    try { const cached = await getDocFromCache(userRef()); if (cached.exists()) { data = cached.data(); fromCache = true; } } catch {}
    if (!data) {
      const snap = await getDoc(userRef());
      if (seq !== bootSeq) return;
      if (snap.exists()) data = snap.data();
      else { data = newProfileData(user); state.pendingWelcome = true; state.profileCreationPromise = setDoc(userRef(), { ...data, createdAt: serverTimestamp() }, { merge: true }).catch(error => { console.warn(error); throw error; }); }
    }
    if (seq !== bootSeq) return;
    applyProfile(data);
    void syncPuzzleProgressFromCloud();
    void syncLearningProgressFromCloud(user);
    try { const w = sessionStorage.getItem('cr:wantedProfile'); sessionStorage.removeItem('cr:wantedProfile'); if (w && state.profile.accounts[w]) state.activeChessAccountKey = w; } catch {}
    startSession();
    void checkAdminAccess();
    if (!state.profile.settings?.onboardingCompleted) showPreferencesOnboarding();
    const nextParam = new URLSearchParams(location.search).get('next');
    if (nextParam && /^payment(?:\.html)?(?:\?|$)/.test(nextParam)) {
      window.location.assign(nextParam);
      return;
    }
    if (new URLSearchParams(location.search).get('payment') === 'return') {
      history.replaceState({}, '', location.pathname + location.hash);
      toast('Retour du paiement. Vérification de ton abonnement…');
      // Vérifie automatiquement jusqu'à ce que Maketou confirme le paiement
      // (webhook en retard, réseau lent…), sans que l'utilisateur ait à cliquer.
      let paymentChecks = 0;
      const confirmPayment = async () => {
        if (!state.user) return;
        await pullSubscription(null, { silent: true });
        if (state.access?.paid) { toast('Abonnement actif. Bon jeu !', 'success'); return; }
        if (++paymentChecks < 30) setTimeout(() => void confirmPayment(), 4000);
        else toast('Paiement en cours de confirmation. Tu peux actualiser dans un instant.', 'error');
      };
      setTimeout(() => void confirmPayment(), 1200);
    }
    if (fromCache) getDoc(userRef()).then(snap => { if (seq === bootSeq && snap.exists()) reconcileProfile(snap.data()); }).catch(() => {});
  } catch (error) {
    console.error(error);
    toast('Impossible de charger ton espace pour le moment. Réessaie dans un instant.', 'error');
  }
});


// Sélecteur de profils à l'ouverture de session (style galerie, sans reprendre d'assets tiers).
function playProfileIntroSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [[392, 0, 0.16], [523.25, 0.19, 0.22], [659.25, 0.43, 0.28]].forEach(([frequency, delay, duration]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.075, now + delay + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now + delay); osc.stop(now + delay + duration + 0.02);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {}
}
function showProfilePicker() {
  const entries = ACCOUNT_KEYS.filter(key => state.profile.accounts?.[key]?.username);
  if (entries.length < 2) return;
  let overlay = $('#profile-pick-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'profile-pick-overlay';
    overlay.className = 'profile-pick-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    document.body.append(overlay);
  }
  overlay.innerHTML = `
    <div class="profile-pick-dialog">
      <div class="profile-pick-brand"><img src="images/chessanalyx-mark.svg" alt=""><span>ChessAnalyx</span></div>
      <h2>Qui joue aujourd’hui ?</h2>
      <p>Choisis le profil dont tu veux retrouver les parties.</p>
      <div class="profile-pick-grid">
        ${entries.map(key => {
          const account = state.profile.accounts[key];
          const source = account.source === 'lichess' ? 'Lichess' : 'Chess.com';
          return `<button type="button" class="profile-pick-card" data-pick-profile="${key}">
            <span class="profile-pick-avatar">${avatarImgHtml(account.avatar, account.username)}</span>
            <strong>${escapeHTML(account.username)}</strong>
            <small>${source} · ${escapeHTML(syncText(key) || 'Profil connecté')}</small>
          </button>`;
        }).join('')}
      </div>
      <p class="profile-pick-hint">Tu pourras changer de profil à tout moment.</p>
    </div>`;
  // Propriété (et non addEventListener) : showProfilePicker peut être rappelée, sans jamais empiler les écouteurs.
  overlay.onclick = event => {
    const button = event.target.closest('[data-pick-profile]');
    if (!button) return;
    playProfileIntroSound();
    const key = button.dataset.pickProfile;
    overlay.remove();
    if (key !== state.activeChessAccountKey) switchAccount(key);
  };
}

// ---------------- Offres payantes uniquement : Basic (10 profils), Premium (20) ----------------
function computeAccess() {
  // Compte tout juste créé : createdAt n'est pas encore revenu du serveur, on prend la date d'inscription Auth.
  return resolveAccess({ subscription: state.profile?.subscription || null, createdAt: state.profile?.createdAt || state.user?.metadata?.creationTime || null });
}
function refreshAccess() {
  const before = state.access;
  state.access = computeAccess();
  const a = state.access;
  if (before?.active && !a.active) {
    clearInterval(state.livePollTimer); state.livePollTimer = null;
    for (const run of Object.values(syncRuns)) run.id++;
    cancelAnalysis(); state.servicesBooted = false;
  }
  renderPlanUI();
  if (state.user && !a.active) showPlans({ blocking: true });
  else if (a.active && $('#plans-overlay')?.dataset.blocking === '1') hidePlans();
  if (state.user && a.active && state.sessionReady && !state.servicesBooted) bootServices();
  return a;
}
function requireAccess() { return !!refreshAccess().active; }
function trialLabel() { return getLang() === 'en' ? 'Free trial' : 'Essai gratuit'; }
function planLabel(plan) { return plan === 'expired' ? (state.profile?.subscription?.plan ? 'Abonnement expiré' : 'Aucun abonnement actif') : PLANS[plan]?.label || plan; }
function renderPlanUI() {
  const a = state.access; if (!a) return;
  const used = ACCOUNT_KEYS.filter(k => state.profile?.accounts?.[k]?.username).length;
  const pill = $('#plan-pill');
  if (pill) {
    pill.classList.toggle('hidden', !state.user);
    pill.dataset.plan = a.plan;
    pill.textContent = a.trial ? `${trialLabel()} · ${formatTimeLeft(a.msLeft, getLang())}` : planLabel(a.plan);
  }
  const panel = $('#plan-panel-body');
  if (panel) {
    const sub = state.profile?.subscription || {};
    const dateMs = value => value?.toMillis?.() ?? (typeof value === 'number' ? value : Date.parse(value || '') || null);
    const expires = a.expiresAt || dateMs(sub.expiresAt);
    const activated = dateMs(sub.activatedAt) || (expires ? expires - (sub.period === 'annual' ? 365 : 30) * 86400000 : null);
    const progress = expires && activated ? Math.max(0, Math.min(100, ((Date.now() - activated) / Math.max(1, expires - activated)) * 100)) : 0;
    const provider = a.trial ? trialLabel() : sub.provider === 'admin' ? 'Accès offert par l’administration' : sub.provider === 'maketou' ? 'Paiement sécurisé Maketou' : 'Aucun paiement actif';
    const timeRow = expires ? `<div class="setting-row"><div><strong>${a.active ? 'Prochaine échéance' : 'Date d’expiration'}</strong></div><span class="plan-value">${escapeHTML(new Date(expires).toLocaleDateString(getLocale(), { day: '2-digit', month: 'short', year: 'numeric' }))}</span></div>` : '';
    const progressRow = a.paid && expires ? `<div class="subscription-tracking"><div><strong>Suivi de ton abonnement</strong><span>${a.active ? 'Accès actif' : 'Accès expiré'} · ${Math.max(0, Math.ceil((expires - Date.now()) / 86400000))} jour(s) restant(s)</span></div><div class="subscription-track"><i style="width:${progress}%"></i></div></div>` : '';
    panel.innerHTML = `
      <div class="setting-row"><div><strong>Offre actuelle</strong></div><span class="plan-badge" data-plan="${a.plan}">${escapeHTML(a.trial ? trialLabel() : planLabel(a.plan))}</span></div>
      <div class="setting-row"><div><strong>Statut</strong></div><span class="plan-value">${a.active ? 'Actif' : 'Inactif'}</span></div>
      <div class="setting-row"><div><strong>Mode d’attribution</strong></div><span class="plan-value">${escapeHTML(provider)}</span></div>
      <div class="setting-row"><div><strong>Profils utilisés</strong></div><span class="plan-value">${used} / ${a.maxProfiles}</span></div>
      ${timeRow}${progressRow}
      <button type="button" class="button button-primary" data-open-plans>${a.paid ? 'Renouveler / changer d’offre' : 'Voir les offres'}</button>`;
  }
}
function hidePlans() { $('#plans-overlay')?.remove(); }
function showPlans({ blocking = false } = {}) {
  const a = state.access || computeAccess();
  let overlay = $('#plans-overlay');
  if (blocking && overlay && overlay.dataset.blocking === '1') return;
  overlay?.remove();
  overlay = document.createElement('div');
  overlay.id = 'plans-overlay'; overlay.className = 'plans-overlay'; overlay.dataset.blocking = blocking ? '1' : '0';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
  const hadPaid = !!state.profile?.subscription?.plan;
  const title = blocking ? (hadPaid ? 'Abonnement expiré' : 'Ton essai gratuit est terminé') : 'Choisis ton offre';
  const trialNote = a.trial ? (getLang() === 'en'
    ? `Free ${TRIAL_DAYS}-day trial: ${formatTimeLeft(a.msLeft, 'en')} left. No card required.`
    : `Essai gratuit de ${TRIAL_DAYS} jours : il te reste ${formatTimeLeft(a.msLeft, 'fr')}. Aucune carte bancaire demandée.`) : '';
  const card = plan => {
    const price = PLAN_PRICES[billingPeriod][plan];
    return `
    <article class="plan-card ${plan === 'premium' ? 'featured' : ''} ${a.paid && a.plan === plan ? 'current' : ''}">
      ${plan === 'premium' ? '<span class="plan-ribbon">Recommandé</span>' : ''}
      <h3>${PLANS[plan].label}</h3>
      <div class="plan-price">
        <span class="plan-price-current">${escapeHTML(price.main)}</span>
        <small>${price.unit}</small>
        ${price.old ? `<s class="plan-price-old" aria-label="Ancien prix">${escapeHTML(price.old)}</s>` : ''}
        ${price.save ? `<span class="plan-save">${escapeHTML(price.save)}</span>` : ''}
      </div>
      <div class="plan-note">${billingPeriod === 'annual' ? 'Paiement unique valable 1 an' : 'Paiement valable 1 mois'} · Prix en dollars US</div>
      <ul>${PLAN_FEATURES[plan].map(f => `<li><i class="fa-solid fa-check"></i>${f}</li>`).join('')}</ul>
      <button type="button" class="button ${plan === 'premium' ? 'button-primary' : 'button-outline'}" data-checkout="${plan}" ${a.paid && a.plan === plan ? 'disabled' : ''}>${a.paid && a.plan === plan ? 'Offre actuelle' : plan === 'basic' ? 'Choisir Basic' : 'Choisir Premium'}</button>
    </article>`;
  };
  overlay.innerHTML = `
    <div class="plans-dialog">
      <div class="profile-pick-brand"><img src="images/chessanalyx-mark.svg" alt=""><span>ChessAnalyx</span></div>
      <h2>${title}</h2>
      ${trialNote ? `<p data-no-i18n><strong>${trialNote}</strong></p>` : ''}
      <p>Choisis une offre pour continuer à utiliser ChessAnalyx. Tes profils et tes parties sont conservés.</p>
      <div class="billing-toggle" role="group" aria-label="Durée"><button type="button" data-billing="monthly" class="${billingPeriod === 'monthly' ? 'on' : ''}">Mensuel</button><button type="button" data-billing="annual" class="${billingPeriod === 'annual' ? 'on' : ''}">Annuel</button></div>
      <div class="plan-grid">${card('basic')}${card('premium')}</div>
      <p class="plan-hint">Paiement sécurisé par Maketou, en dollars US. Compte : <b data-no-i18n>${escapeHTML(state.user?.email || '')}</b></p>
      <div class="plan-actions">
        <button type="button" class="button button-outline" data-plan-refresh>J'ai déjà payé — actualiser</button>
        ${blocking ? '<button type="button" class="button button-outline" data-plan-logout>Se déconnecter</button>' : '<button type="button" class="button button-outline" data-plan-close>Fermer</button>'}
      </div>
    </div>`;
  overlay.addEventListener('click', async event => {
    const bill = event.target.closest('[data-billing]');
    if (bill) { billingPeriod = bill.dataset.billing; showPlans({ blocking }); return; }
    const checkout = event.target.closest('[data-checkout]');
    if (checkout) {
      await startMaketouCheckout(checkout.dataset.checkout, checkout, overlay);
    } else if (event.target.closest('[data-plan-refresh]')) await pullSubscription(event.target.closest('[data-plan-refresh]'));
    else if (event.target.closest('[data-plan-logout]')) logout(event);
    else if (event.target.closest('[data-plan-close]') || (!blocking && event.target === overlay)) hidePlans();
  });
  document.body.append(overlay);
}
// La sélection de l'offre ouvre notre page de paiement dédiée (prix en USD,
// récapitulatif clair), puis le checkout Maketou propose les moyens de paiement disponibles.
function startMaketouCheckout(plan, button) {
  if (!['basic', 'premium'].includes(plan) || !auth.currentUser) return;
  const url = new URL('payment.html', location.href);
  url.searchParams.set('plan', plan);
  url.searchParams.set('period', billingPeriod === 'annual' ? 'annual' : 'monthly');
  if (getLang() === 'fr') url.searchParams.set('lang', 'fr');
  window.location.assign(url.href);
}

async function pullSubscription(button, { silent = false } = {}) {
  if (!state.user) return;
  if (button) setBusy(button, true, 'Vérification…');
  try {
    try {
      const token = await auth.currentUser.getIdToken();
      await fetch('/.netlify/functions/maketou-verify', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    } catch (error) { console.warn('Vérification serveur du paiement :', error); }
    const snap = await getDoc(userRef());
    if (snap.exists()) { state.profile.subscription = snap.data().subscription || null; state.profile.createdAt = snap.data().createdAt || state.profile.createdAt; }
    const a = refreshAccess();
    if (!silent) toast(a.paid ? 'Abonnement actif.' : 'Aucun abonnement actif détecté pour le moment.', a.paid ? 'success' : 'error');
  } catch (error) { console.warn('Abonnement :', error); if (!silent) toast('Impossible de vérifier l’abonnement pour le moment.', 'error'); }
  finally { if (button) setBusy(button, false); }
}
document.addEventListener('click', event => { if (event.target.closest('[data-open-plans]') || event.target.closest('#plan-pill')) showPlans(); });
setInterval(() => { if (state.user && state.access) refreshAccess(); }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state.user && state.access && !state.access.paid) void pullSubscription(null, { silent: true }); });

const DEVICE_KEY = 'cr:deviceProfiles';
function saveDeviceProfiles() {
  try {
    const profiles = ACCOUNT_KEYS.filter(k => state.profile.accounts?.[k]?.username).map(k => { const a = state.profile.accounts[k]; return { key: k, username: a.username, source: a.source || 'chess.com', avatar: a.avatar || '' }; });
    if (profiles.length) localStorage.setItem(DEVICE_KEY, JSON.stringify({ uid: state.user?.uid, email: state.user?.email || '', profiles }));
  } catch {}
}
function showDeviceProfilePicker() {
  let data = null; try { data = JSON.parse(localStorage.getItem(DEVICE_KEY)); } catch {}
  if (!data?.profiles?.length) return false;
  $('#profile-pick-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'profile-pick-overlay'; overlay.className = 'profile-pick-overlay'; overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `<div class="profile-pick-dialog"><div class="profile-pick-brand"><img src="images/chessanalyx-mark.svg" alt=""><span>ChessAnalyx</span></div>
    <h2>Qui joue aujourd’hui ?</h2><p>Choisis un profil, puis reconnecte-toi pour retrouver ses parties.</p>
    <div class="profile-pick-grid">${data.profiles.map(a => `<button type="button" class="profile-pick-card" data-device-profile="${escapeHTML(a.key)}"><span class="profile-pick-avatar">${avatarImgHtml(a.avatar, a.username)}</span><strong>${escapeHTML(a.username)}</strong><small>${a.source === 'lichess' ? 'Lichess' : 'Chess.com'}</small></button>`).join('')}</div>
    <p class="profile-pick-hint"><button type="button" class="text-button" data-device-other>Utiliser un autre compte</button> · <button type="button" class="text-button" data-device-forget>Retirer de cet appareil</button></p></div>`;
  overlay.addEventListener('click', event => {
    if (event.target.closest('[data-device-forget]')) { try { localStorage.removeItem(DEVICE_KEY); } catch {} overlay.remove(); return; }
    const pick = event.target.closest('[data-device-profile]');
    if (pick) { try { sessionStorage.setItem('cr:wantedProfile', pick.dataset.deviceProfile); } catch {} const em = $('#auth-email'); if (em && data.email) em.value = data.email; }
    if (pick || event.target.closest('[data-device-other]')) overlay.remove();
  });
  document.body.append(overlay);
  return true;
}
function startSession() {
  renderLearningProgress();
  saveDeviceProfiles();
  applySettings(); resetAnalysisView({ keepPage: true });
  state.sessionReady = true; state.servicesBooted = false;
  refreshAccess();
  renderAll();
  setTimeout(() => { void loadUserMessageSummary(); }, 900);
  if (state.access.active && !state.servicesBooted) bootServices();
}
function bootServices() {
  state.servicesBooted = true;
  // L'accueil progressif passe en premier : le sélecteur multi-profils s'affichera juste après sa fermeture.
  if (state.profile.settings?.onboardingCompleted) showProfilePicker();
  setTimeout(() => ensureEngine().catch(error => console.warn('Préchargement moteur :', error)), 600);
  resumePendingDeletes();
  startLiveWatcher();
  void refreshAllConnectedProfiles();
  if (!activeChessAccount()) { navigate('accounts'); $('#connect-banner')?.classList.remove('hidden'); return; }
  void openAccount(state.activeChessAccountKey);
  // Les autres profils sont lus en arrière-plan (stockage local) pour que le changement
  // de profil soit instantané, puis synchronisés un par un jusqu'à ce que leur
  // historique soit complet, sur les deux plateformes.
  const others = ACCOUNT_KEYS.filter(k => k !== state.activeChessAccountKey && state.profile.accounts?.[k]?.username).slice(0, 8);
  (async () => {
    for (const k of others) {
      await sleep(250);
      await preloadLocalGames(k).catch(() => {});
    }
    for (const k of others) {
      await sleep(900);
      if (state.profile.accounts?.[k]?.username && state.access?.active) {
        await syncAccount(k, { full: false, quiet: true }).catch(() => {});
      }
    }
  })();
}
async function preloadLocalGames(key) {
  const b = bucket(key); const username = accountUsername(key);
  if (!username || b.loaded || b.loading || b.games.length) return;
  const local = await readLocalGames(username);
  if (!local.length || b.loaded || b.games.length) return;
  b.games = sortGames(local); b.gameIds = new Set(b.games.map(g => g.id)); b.totals = totalsFromGames(b.games);
}
async function logout(event) {
  event?.preventDefault?.();
  // La déconnexion ne doit jamais dépendre d'une écriture Firestore :
  // une connexion lente ou hors ligne ne doit pas bloquer signOut().
  const buttons = [$('#logout-button'), $('#settings-logout')].filter(Boolean);
  saveDeviceProfiles(); navDrawer.close(); hidePlans();
  $('#app-shell').classList.add('hidden'); $('#auth-screen').classList.remove('hidden'); showDeviceProfilePicker();
  buttons.forEach(button => { button.disabled = true; button.setAttribute('aria-busy', 'true'); });
  try {
    try { await Promise.race([Promise.resolve(flushProfile()).catch(error => console.warn('Sauvegarde avant déconnexion :', error)), new Promise(resolve => setTimeout(resolve, 1200))]); }
    catch (error) { console.warn('Sauvegarde avant déconnexion ignorée :', error); }
    clearInterval(state.livePollTimer);
    await signOut(auth);
    toast('Tu es déconnecté.');
  } catch (error) {
    toast(authError(error), 'error');
  } finally {
    buttons.forEach(button => { button.disabled = false; button.removeAttribute('aria-busy'); });
  }
}
$('#logout-button')?.addEventListener('click', logout);
$('#settings-logout')?.addEventListener('click', logout);

// Service Worker optionnel pour veille / notification de synchronisation
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.periodicSync?.register?.('chessanalyx-periodic-sync', { minInterval: 15 * 60 * 1000 }).catch(() => {});
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'chessanalyx:bg-sync' && state.user && activeChessAccount()) void checkLiveNewGames(true);
  });
}

// ---------------- Stockage complet & synchronisation sans troncature ----------------
const accountUsername = key => state.profile.accounts?.[key]?.username?.toLowerCase() || '';
const sortGames = list => list.sort((a, b) => Number(b.endTime || 0) - Number(a.endTime || 0) || String(b.date || '').localeCompare(String(a.date || '')));
function totalsFromGames(list) {
  let wins = 0, losses = 0, draws = 0, analysed = 0;
  for (const g of list) {
    if (g.playerResult === 'win') wins++;
    else if (g.playerResult === 'loss') losses++;
    else if (g.playerResult === 'draw') draws++;
    if (g.reviewed || g.analysed) analysed++;
  }
  return { total: list.length, wins, losses, draws, analysed };
}
function paintIfActive(key) {
  if (key !== state.activeChessAccountKey) return;
  renderDashboard(); renderGames(); renderStats(); paintSyncStatus(); updateUserUI();
}
function ensureLoaded(key) {
  const b = bucket(key);
  if (b.loaded === true) return Promise.resolve();
  return b.loading ||= loadAccountGames(key).catch(error => console.warn('Chargement des parties :', error)).finally(() => { b.loading = null; });
}

async function loadAccountGames(key) {
  const username = accountUsername(key);
  const b = bucket(key);
  if (!username) {
    Object.assign(b, { games: [], gameIds: new Set(), totals: emptyTotals(), loaded: false });
    paintIfActive(key);
    return;
  }
  const seq = b.seq = (b.seq || 0) + 1;

  // 1) Lecture instantanée de TOUTES les parties depuis le stockage local (0 attente réseau, 10 000+ parties OK)
  const local = await readLocalGames(username);
  if (seq !== b.seq) return;
  if (local.length) {
    b.games = sortGames(local);
    b.gameIds = new Set(b.games.map(g => g.id));
    b.totals = totalsFromGames(b.games);
    b.loaded = true;
    paintIfActive(key);
  }

  // 2) Réconciliation cloud complète en arrière-plan (récupère d'éventuelles parties ou bilans faits sur un autre appareil)
  if (!b.cloudSynced && state.user) {
    b.cloudSynced = true;
    void reconcileCloudGames(key, username, seq);
  } else {
    b.loaded = true;
    paintIfActive(key);
  }
}

async function reconcileCloudGames(key, username, seq) {
  const b = bucket(key);
  try {
    const cloudList = [];
    let cursor = null;
    // Lecture paginée par 500 pour ne jamais manquer de parties même au-delà de 10 000
    for (let page = 0; ; page++) {
      const constraints = [where('accountUsername', '==', username), orderBy('endTime', 'desc'), limit(500)];
      if (cursor) constraints.push(startAfterDoc(cursor));
      const snap = await getDocs(query(gamesRef(), ...constraints)).catch(() => null);
      if (!snap || snap.empty || seq !== b.seq) break;
      snap.docs.forEach(d => {
        const data = d.data();
        cloudList.push({ id: d.id, ...data });
      });
      if (snap.docs.length < 500) break;
      cursor = snap.docs.at(-1);
    }
    if (seq !== b.seq) return;
    if (cloudList.length) {
      const map = new Map(b.games.map(g => [g.id, g]));
      let changed = false;
      for (const cg of cloudList) {
        const existing = map.get(cg.id);
        if (!existing) {
          map.set(cg.id, cg);
          changed = true;
        } else if ((cg.reviewed && !existing.reviewed) || (cg.pgn && !existing.pgn) || ((cg.updatedAt?.seconds || 0) > (existing.updatedAt?.seconds || 0))) {
          map.set(cg.id, { ...existing, ...cg });
          changed = true;
        }
      }
      if (changed) {
        b.games = sortGames([...map.values()]);
        b.gameIds = new Set(b.games.map(g => g.id));
        b.totals = totalsFromGames(b.games);
        void writeLocalGames(username, b.games);
      }
    }
    b.loaded = true;
    paintIfActive(key);
  } catch (error) {
    console.warn('Réconciliation cloud :', error);
    b.loaded = true;
    paintIfActive(key);
  }
}

// Helper pagination cloud
const startAfterDoc = d => startAfter(d);

// Écriture cloud en arrière-plan par lots de 450 (non bloquante)
async function writeGamesCloud(games) {
  if (!state.user || !games.length) return;
  await mapWithConcurrency(chunkArray(games, 450), 3, async part => {
    const batch = writeBatch(db);
    for (const game of part) {
      const { id, ...payload } = game;
      batch.set(doc(gamesRef(), id), { ...payload, updatedAt: serverTimestamp() }, { merge: true });
    }
    await batch.commit().catch(err => console.warn('Synchronisation cloud en attente :', err));
  });
}

async function commitGames(key, games) {
  if (!games.length) return 0;
  const b = bucket(key);
  const username = accountUsername(key);
  const map = new Map(b.games.map(g => [g.id, g]));
  const freshOrUpdated = [];
  let added = 0;

  for (const game of games) {
    if (!game?.id) continue;
    const prev = map.get(game.id);
    if (!prev) {
      map.set(game.id, game);
      freshOrUpdated.push(game);
      added++;
    } else if ((!prev.pgn && game.pgn) || (prev.result === '*' && game.result !== '*') || (game.fairPlay && !prev.fairPlay)) {
      const merged = { ...prev, ...game, reviewed: prev.reviewed, analysed: prev.analysed, analysis: prev.analysis, analysisVersion: prev.analysisVersion, accuracy: prev.accuracy, evalStart: prev.evalStart };
      map.set(game.id, merged);
      freshOrUpdated.push(merged);
    }
  }
  if (!freshOrUpdated.length) return 0;

  b.games = sortGames([...map.values()]);
  b.gameIds = new Set(b.games.map(g => g.id));
  b.totals = totalsFromGames(b.games);
  paintIfActive(key);

  await writeLocalGames(username, freshOrUpdated);
  void writeGamesCloud(freshOrUpdated);
  return added;
}

async function stableId(text) {
  const data = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

function playerResult(headers, username) {
  const white = (headers.White || '').toLowerCase();
  const black = (headers.Black || '').toLowerCase();
  const result = headers.Result || '*';
  const target = (username || '').toLowerCase();
  const isWhite = white === target;
  const isBlack = black === target;
  if (result === '1/2-1/2') return 'draw';
  if (result === '1-0') return isWhite ? 'win' : isBlack ? 'loss' : 'unknown';
  if (result === '0-1') return isWhite ? 'loss' : isBlack ? 'win' : 'unknown';
  return 'unknown';
}

// ---------------- Décodeur TCN Chess.com & PGN résilient ----------------
const TCN_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const TCN_PROMOS = 'qnrbkp';
function decodeTcnToPgn(tcn, headers = {}) {
  if (!tcn || typeof tcn !== 'string' || tcn.length < 2) return '';
  try {
    const chess = headers.FEN ? new Chess(headers.FEN) : new Chess();
    for (let i = 0; i + 1 < tcn.length; i += 2) {
      let s1 = TCN_CHARS.indexOf(tcn[i]);
      let s2 = TCN_CHARS.indexOf(tcn[i + 1]);
      if (s1 < 0 || s2 < 0) break;
      let promo;
      if (s2 > 63) {
        promo = TCN_PROMOS[Math.floor((s2 - 64) / 3)];
        s2 = s1 + (s1 < 16 ? -8 : 8) + ((s2 - 64) % 3) - 1;
      }
      if (s1 > 63) break;
      const from = 'abcdefgh'[s1 % 8] + (Math.floor(s1 / 8) + 1);
      const to = 'abcdefgh'[s2 % 8] + (Math.floor(s2 / 8) + 1);
      const mv = chess.move({ from, to, promotion: promo });
      if (!mv) break;
    }
    return chess.history().length ? chess.pgn() : '';
  } catch { return ''; }
}

function parseGamePgn(pgnText) {
  const chess = new Chess();
  if (!pgnText) return null;
  try {
    chess.loadPgn(pgnText, { strict: false });
    if (chess.history().length) return chess;
  } catch {}
  try {
    const stripped = String(pgnText)
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/;[^\n]*/g, ' ')
      .replace(/\([^()]*\)/g, ' ');
    const c2 = new Chess();
    c2.loadPgn(stripped, { strict: false });
    if (c2.history().length) return c2;
  } catch {}
  try {
    const fenMatch = String(pgnText).match(/^\[FEN\s+"([^"]+)"\]/mi);
    const c3 = fenMatch ? new Chess(fenMatch[1]) : new Chess();
    const body = String(pgnText).replace(/^\[.*\]\s*$/gm, ' ').replace(/\{[^}]*\}/g, ' ').replace(/\([^()]*\)/g, ' ');
    const tokens = body.split(/\s+/).filter(t => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
    for (const tok of tokens) {
      if (!c3.move(tok.replace(/[!?]+$/, ''), { strict: false })) break;
    }
    if (c3.history().length) return c3;
  } catch {}
  return null;
}

// ---------------- Conversion des parties Chess.com (TOUTES sans exception, fair-play inclus) ----------------
function pgnHeaders(pgn) {
  const headers = {};
  for (const match of String(pgn || '').matchAll(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm)) headers[match[1]] = match[2].replace(/\\"/g, '"');
  return headers;
}
function quickMoveCount(pgn) {
  const text = String(pgn || '').replace(/^\[.*\]\s*$/gm, '').replace(/\{[^}]*\}/g, ' ').replace(/\([^)]*\)/g, ' ');
  return text.split(/\s+/).filter(token => token && !/^\d+\.+$/.test(token) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token)).length;
}
function openingFromUrl(url = '') {
  const slug = String(url).split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
  if (!slug || /^https?:$/.test(slug)) return { name: '', bookPly: 0 };
  const tokens = [...slug.matchAll(/(\d+)(\.\.\.|\.)/g)];
  let cut = slug.length, bookPly = 0;
  if (tokens.length) {
    cut = tokens[0].index;
    const last = tokens.at(-1);
    const number = Number(last[1]);
    bookPly = last[2] === '...' ? number * 2 : number * 2 - 1;
  }
  let name = slug.slice(0, cut);
  try { name = decodeURIComponent(name); } catch {}
  return { name: name.replace(/-+$/, '').replace(/-/g, ' ').trim(), bookPly };
}
function ecoUrlOf(game) {
  if (/^https?:\/\//.test(game?.opening || '')) return game.opening;
  const fromOpening = String(game?.opening || '').match(/https?:\/\/\S+/);
  if (fromOpening) return fromOpening[0];
  return pgnHeaders(game?.pgn).ECOUrl || '';
}
function displayOpening(game) {
  const raw = String(game?.opening || '');
  if (!/https?:\/\//.test(raw) && !/^ECO\s/.test(raw)) return raw;
  return openingFromUrl(ecoUrlOf(game)).name || pgnHeaders(game?.pgn).Opening || raw.replace(/^ECO\s+/, '');
}

const LOSS_CODES = new Set(['checkmated', 'resigned', 'timeout', 'abandoned', 'lose', 'bughousepartnerlose', 'fair_play', 'fairplay', 'cheat', 'rules']);
const DRAW_CODES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient', 'threecheck', 'kingofthehill']);

function chessGameFromApi(game, username) {
  let pgn = typeof game.pgn === 'string' ? game.pgn : '';
  const headers = pgnHeaders(pgn);
  if (!pgn && game.tcn) {
    const reconstructed = decodeTcnToPgn(game.tcn, headers);
    if (reconstructed) {
      const whiteN = game.white?.username || 'Blancs';
      const blackN = game.black?.username || 'Noirs';
      pgn = `[White "${whiteN}"]\n[Black "${blackN}"]\n\n${reconstructed}`;
    }
  }
  const white = game.white?.username || headers.White || 'Blancs';
  const black = game.black?.username || headers.Black || 'Noirs';
  const wRes = String(game.white?.result || '').toLowerCase();
  const bRes = String(game.black?.result || '').toLowerCase();

  let result = '*';
  if (wRes === 'win') result = '1-0';
  else if (bRes === 'win') result = '0-1';
  else if (DRAW_CODES.has(wRes) || DRAW_CODES.has(bRes)) result = '1/2-1/2';
  else if (LOSS_CODES.has(wRes) && !LOSS_CODES.has(bRes)) result = '0-1';
  else if (LOSS_CODES.has(bRes) && !LOSS_CODES.has(wRes)) result = '1-0';
  else if (['1-0', '0-1', '1/2-1/2'].includes(headers.Result)) result = headers.Result;

  const termination = String(headers.Termination || '').toLowerCase();
  const fairPlay = /fair.?play|cheat|closed/i.test(`${wRes} ${bRes} ${termination}`);
  const isoDate = game.end_time ? new Date(game.end_time * 1000).toISOString().slice(0, 10) : (headers.UTCDate || headers.Date || '').replace(/\./g, '-');
  const opening = openingFromUrl(game.eco || headers.ECOUrl || '');
  const moves = quickMoveCount(pgn);

  return {
    pgn, source: 'chess.com', white, black,
    whiteElo: game.white?.rating || headers.WhiteElo || '',
    blackElo: game.black?.rating || headers.BlackElo || '',
    result, playerResult: playerResult({ White: white, Black: black, Result: result }, username),
    date: isoDate || null,
    timeControl: game.time_control || headers.TimeControl || '—',
    opening: opening.name || headers.Opening || 'Ouverture non renseignée',
    eco: headers.ECO || '', bookPly: opening.bookPly || 0,
    url: game.url || headers.Link || '', movesCount: moves, reviewable: moves > 0 && !!pgn,
    accountUsername: username.toLowerCase(), endTime: Number(game.end_time || 0),
    whiteAvatar: game.white?.avatar || '', blackAvatar: game.black?.avatar || '',
    rated: !!game.rated, fairPlay, rules: game.rules || 'chess'
  };
}

async function chessFetch(path, attempts = 4, asText = false) {
  const direct = `https://api.chess.com/pub/${path}`;
  const proxy = `/api/chesscom?path=${encodeURIComponent(path)}`;
  let lastError;
  for (const target of [direct, proxy]) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const response = await fetch(target, { headers: { 'Accept': asText ? 'text/plain, application/x-chess-pgn, */*' : 'application/json' } });
        if (response.status === 429) { await sleep(500 * (attempt + 1)); continue; }
        if (response.status === 404 && target === proxy) break;
        if (response.status === 404) { const error = new Error('Profil introuvable sur Chess.com.'); error.notFound = true; throw error; }
        if (!response.ok) throw new Error(`Service temporairement indisponible (${response.status})`);
        return response;
      } catch (error) {
        lastError = error;
        if (error.notFound) throw error;
        if (attempt < attempts - 1) await sleep(280 * (attempt + 1));
      }
    }
  }
  throw lastError || new Error('Chess.com ne répond pas pour le moment.');
}
const chessFetchUrl = (url, asText = false) => { const u = new URL(url); return chessFetch(u.pathname.replace(/^\/pub\//, ''), 4, asText); };

async function mapWithConcurrency(items, concurrency, worker, onProgress) {
  const output = new Array(items.length);
  let cursor = 0, completed = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      output[index] = await worker(items[index], index);
      completed++;
      onProgress?.(completed, items.length);
    }
  });
  await Promise.all(runners);
  return output;
}

// ---------------- Profil Chess.com complet (Photo + Titre + Classements) ----------------
async function fetchLichessProfile(username) {
  const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(username)}`);
  if (res.status === 404) { const e = new Error('introuvable'); e.notFound = true; throw e; }
  if (!res.ok) throw new Error(`Lichess ${res.status}`);
  const p = await res.json(); const pf = p.perfs || {}; const name = p.username || username;
  return { source: 'lichess', username: name, avatar: '', title: p.title || '', name: p.profile?.realName || '', status: '', url: `https://lichess.org/@/${name}`,
    ratings: { rapid: pf.rapid?.rating || null, blitz: pf.blitz?.rating || null, bullet: pf.bullet?.rating || null, daily: pf.correspondence?.rating || null }, profileFetchedAt: Date.now() };
}
function lichessGameToItem(g, username) {
  const w = g.players?.white, b = g.players?.black;
  const nm = p => p?.user?.name || (p?.aiLevel ? `Stockfish ${p.aiLevel}` : 'Anonyme');
  const white = nm(w), black = nm(b);
  let result = '*';
  if (g.winner === 'white') result = '1-0'; else if (g.winner === 'black') result = '0-1'; else if (['draw', 'stalemate'].includes(g.status)) result = '1/2-1/2';
  const clk = g.clock; const pgn = g.pgn || ''; const moves = quickMoveCount(pgn);
  return { pgn, source: 'lichess', white, black, whiteElo: w?.rating || '', blackElo: b?.rating || '', result,
    playerResult: playerResult({ White: white, Black: black, Result: result }, username),
    date: new Date(g.createdAt).toISOString().slice(0, 10),
    timeControl: clk ? `${clk.initial}${clk.increment ? '+' + clk.increment : ''}` : '—',
    opening: g.opening?.name || 'Ouverture non renseignée', eco: g.opening?.eco || '', bookPly: g.opening?.ply || 0,
    url: `https://lichess.org/${g.id}`, movesCount: moves, reviewable: moves > 0 && !!pgn && ['standard', 'fromPosition'].includes(g.variant),
    accountUsername: username.toLowerCase(), endTime: Math.floor((g.lastMoveAt || g.createdAt) / 1000),
    whiteAvatar: '', blackAvatar: '', rated: !!g.rated, fairPlay: false, rules: g.variant === 'standard' ? 'chess' : g.variant };
}
async function readLichessNdjson(response, onGame) {
  // Lecture en flux : on traite chaque partie dès son arrivée, sans attendre
  // que tout le corps de la réponse soit téléchargé.
  if (!response.body?.getReader) {
    const text = await response.text();
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try { const game = JSON.parse(line); if (game?.id) await onGame(game); } catch {}
    }
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
    let newline;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      try { const game = JSON.parse(line); if (game?.id) await onGame(game); } catch {}
    }
    if (done) break;
  }
  if (buffer.trim()) {
    try { const game = JSON.parse(buffer); if (game?.id) await onGame(game); } catch {}
  }
}

async function syncLichess(key, full) {
  const acc = state.profile.accounts[key];
  const username = acc.username;
  await ensureLoaded(key);

  // Même expérience de synchronisation que Chess.com : récupération initiale
  // de l'historique, progression visible par lots, puis mises à jour incrémentales.
  // Lichess n'a pas d'archives mensuelles : son export NDJSON est paginé par date.
  const PAGE_SIZE = 3000;
  // Un historique incomplet (import interrompu, première connexion, réseau coupé) reprend
  // automatiquement là où il s'était arrêté, jusqu'à ce que TOUTES les parties soient traitées.
  const isInitialImport = full || acc.historyComplete !== true;
  const resumeMs = Number(acc.oldestSyncedMs || 0) || null;
  let since = isInitialImport ? null : (Number(acc.lastSyncedMs || 0) || null);
  let until = isInitialImport && acc.historyComplete !== true && resumeMs ? resumeMs - 1 : null;
  let processed = 0;
  let added = 0;
  let newestSeen = Number(acc.lastSyncedMs || 0);
  let page = 0;
  let keepGoing = true;
  let reachedEnd = false;
  let oldestSeen = resumeMs;

  while (keepGoing) {
    page++;
    const params = new URLSearchParams({ max: String(PAGE_SIZE), pgnInJson: 'true', opening: 'true', clocks: 'false' });
    if (since) params.set('since', String(since));
    if (until) params.set('until', String(until));
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?${params.toString()}`;
    setSyncMessage(key, page === 1 ? 'Connexion à Lichess · récupération des parties…' : `Lichess · récupération du lot ${page}…`, {
      mode: 'indeterminate', gamesLoaded: bucket(key).totals.total, page, processed
    });

    let response;
    for (let attempt = 0; attempt < 3; attempt++) {
      response = await fetch(url, { headers: { Accept: 'application/x-ndjson' } });
      if (response.status !== 429 && response.status < 500) break;
      if (attempt < 2) await sleep(1200 * (attempt + 1));
    }
    if (!response?.ok) throw new Error(response?.status === 429
      ? 'Lichess limite temporairement les demandes. Réessaie dans quelques instants.'
      : `Lichess ${response?.status || 'indisponible'}`);

    const games = [];
    let flushed = 0;
    let oldestInPage = Infinity;
    let newestInPage = 0;
    await readLichessNdjson(response, async game => {
      const item = lichessGameToItem(game, username);
      item.id = await stableId(`lichess:${game.id}`);
      games.push(item);
      if (games.length - flushed >= 400) { const part = games.slice(flushed); flushed = games.length; added += await commitGames(key, part); setSyncMessage(key, `Lichess · ${formatNumber(processed + games.length)} parties récupérées · lot ${page}`, { mode: 'indeterminate', gamesLoaded: bucket(key).totals.total, page, processed: processed + games.length }); }
      const createdAt = Number(game.createdAt) || 0;
      if (createdAt) { oldestInPage = Math.min(oldestInPage, createdAt); newestInPage = Math.max(newestInPage, createdAt); }
    });

    if (games.length) {
      added += await commitGames(key, games.slice(flushed));
      processed += games.length;
      newestSeen = Math.max(newestSeen, newestInPage);
      const b = bucket(key);
      b.totals = totalsFromGames(b.games);
      patchAccount(key, {
        lastSyncedAt: new Date().toISOString(),
        lastSyncedMs: Math.max(newestSeen + 1, Number(acc.lastSyncedMs || 0)),
        ...(isInitialImport && Number.isFinite(oldestInPage) && oldestInPage > 0
          ? { oldestSyncedMs: oldestSeen = oldestSeen ? Math.min(oldestSeen, oldestInPage) : oldestInPage }
          : {})
      });
    }

    setSyncMessage(key, `Lichess · ${formatNumber(processed)} parties récupérées · lot ${page}`, {
      mode: 'indeterminate', gamesLoaded: bucket(key).totals.total, page, processed
    });

    // On poursuit vers les parties plus anciennes tant que le lot est plein : on ne
    // s'arrête qu'une fois la fin de l'historique (ou la borne de reprise) atteinte.
    if (games.length < PAGE_SIZE) {
      reachedEnd = true;
      keepGoing = false;
    } else {
      const nextUntil = Number.isFinite(oldestInPage) ? oldestInPage - 1 : NaN;
      const reachedResumeLimit = isInitialImport && until !== null && Number.isFinite(nextUntil) && nextUntil >= until;
      if (!Number.isFinite(nextUntil) || reachedResumeLimit) keepGoing = false;
      else until = nextUntil;
    }
  }

  const b = bucket(key);
  b.totals = totalsFromGames(b.games);
  patchAccount(key, {
    lastSyncedAt: new Date().toISOString(),
    lastSyncedMs: Math.max(newestSeen + (newestSeen ? 1 : 0), Number(acc.lastSyncedMs || 0)),
    ...(isInitialImport && reachedEnd ? { historyComplete: true, oldestSyncedMs: oldestSeen || null } : {})
  });
  setSyncMessage(key, isInitialImport && !reachedEnd
    ? `${formatNumber(b.totals.total)} parties · import Lichess en cours (reprise auto)`
    : `${formatNumber(b.totals.total)} parties · ${processed ? 'synchronisé' : 'déjà à jour'}`, {
    mode: isInitialImport && !reachedEnd ? 'indeterminate' : 'complete', gamesLoaded: b.totals.total, page, processed
  });
  return added;
}
async function fetchChessProfileBundle(username, source = 'chesscom') {
  if (source === 'lichess') return fetchLichessProfile(username);
  const clean = encodeURIComponent(username);
  const [profileResponse, statsResponse] = await Promise.all([
    chessFetch(`player/${clean}`),
    chessFetch(`player/${clean}/stats`).catch(() => null)
  ]);
  if (!profileResponse.ok) {
    const error = new Error(profileResponse.status === 404 ? 'Compte introuvable.' : `Chess.com a répondu ${profileResponse.status}.`);
    error.notFound = profileResponse.status === 404;
    throw error;
  }
  const profile = await profileResponse.json();
  let stats = null;
  if (statsResponse?.ok) {
    try { stats = await statsResponse.json(); } catch {}
  }
  const fromUrl = String(profile.url || '').split('/').filter(Boolean).pop() || '';
  const canonical = fromUrl.toLowerCase() === String(profile.username || username).toLowerCase() ? fromUrl : (profile.username || username);
  const ratings = {
    rapid: stats?.chess_rapid?.last?.rating || null,
    blitz: stats?.chess_blitz?.last?.rating || null,
    bullet: stats?.chess_bullet?.last?.rating || null,
    daily: stats?.chess_daily?.last?.rating || null
  };
  return {
    source: 'chesscom', username: canonical,
    avatar: profile.avatar || '',
    title: profile.title || '',
    name: profile.name || '',
    status: profile.status || '',
    url: profile.url || '',
    ratings,
    profileFetchedAt: Date.now()
  };
}

async function refreshAllConnectedProfiles() {
  const entries = ACCOUNT_KEYS.filter(k => state.profile.accounts?.[k]?.username);
  for (const key of entries) {
    const acc = state.profile.accounts[key];
    const stale = (!acc.avatar && acc.source !== 'lichess') || !acc.ratings || (Date.now() - Number(acc.profileFetchedAt || 0) > 15 * 60 * 1000);
    if (!stale) continue;
    try {
      const fresh = await fetchChessProfileBundle(acc.username, acc.source);
      if (state.profile.accounts?.[key]?.username?.toLowerCase() === fresh.username.toLowerCase()) {
        patchAccount(key, fresh);
        renderAll();
      }
    } catch {}
  }
}

// ---------------- Synchronisation & préchargement complet (10 000+ parties) ----------------
const syncRuns = {};
async function fetchChessArchive(archiveUrl, username) {
  const data = await (await chessFetchUrl(archiveUrl)).json();
  const rawList = data.games || [];
  let missingPgnMap = null;
  // Si des parties n'ont pas de PGN dans le JSON (cas fréquent sur d'anciennes archives ou comptes sanctionnés),
  // on tente de récupérer le fichier multi-PGN du même mois en complément.
  if (rawList.some(g => !g.pgn && !g.tcn)) {
    try {
      const multiPgn = await (await chessFetchUrl(`${archiveUrl}/pgn`, true)).text();
      missingPgnMap = new Map();
      for (const block of multiPgn.split(/\n\n(?=\[Event\s)/)) {
        const h = pgnHeaders(block);
        if (h.Link) missingPgnMap.set(h.Link, block);
        if (h.White && h.Black && h.EndTime) missingPgnMap.set(`${h.White.toLowerCase()}:${h.Black.toLowerCase()}:${h.EndTime}`, block);
      }
    } catch {}
  }
  return Promise.all(rawList.map(async raw => {
    if (!raw.pgn && missingPgnMap) {
      raw.pgn = missingPgnMap.get(raw.url) || missingPgnMap.get(`${(raw.white?.username || '').toLowerCase()}:${(raw.black?.username || '').toLowerCase()}:${raw.end_time || ''}`) || '';
    }
    const item = chessGameFromApi(raw, username);
    item.id = await stableId(raw.uuid || raw.url || `${username}:${raw.end_time || ''}:${item.white}:${item.black}:${item.pgn}`);
    return item;
  }));
}

function patchAccount(key, fields) { return saveProfile({ accounts: { [key]: fields } }); }
function syncText(key) {
  const run = syncRuns[key];
  if (run?.running) return run.message || 'Synchronisation…';
  const account = state.profile.accounts?.[key];
  if (state.syncStatus[key]) return state.syncStatus[key];
  const b = bucket(key);
  if (account && !b.loaded && !b.games.length) return 'Chargement des parties…';
  return account ? (b.totals.total ? `${formatNumber(b.totals.total)} partie(s)` : 'Aucune partie trouvée') : '';
}
function setSyncMessage(key, message, progress = null) {
  const run = syncRuns[key] ||= { id: 0, running: false };
  run.message = message;
  run.progress = progress;
  state.syncStatus[key] = message;
  if (key === state.activeChessAccountKey) paintSyncStatus();
}
function paintSyncStatus() {
  const key = state.activeChessAccountKey;
  const run = syncRuns[key];
  const info = $('#chess-account-info');
  if (info) { const text = activeChessAccount() ? syncText(key) : ''; info.textContent = text; info.classList.toggle('hidden', !text); }
  const pill = $('#dashboard-chess-state');
  if (pill) {
    const running = !!run?.running;
    pill.textContent = activeChessAccount() ? (running ? 'Préchargement…' : 'Synchronisé') : 'À connecter';
    pill.classList.toggle('connected', !!activeChessAccount());
  }
  document.body.classList.toggle('is-syncing', !!run?.running);
  const bar = $('#sync-progress-bar');
  if (bar) { const pr = run?.progress; const pct = pr?.totalArchives ? Math.round(100 * (pr.doneArchives || 0) / pr.totalArchives) : null; bar.classList.toggle('on', !!run?.running); bar.style.setProperty('--p', pct === null ? '35%' : Math.max(6, pct) + '%'); bar.classList.toggle('indeterminate', pct === null); }
  const topSync = $('#topbar-sync-label');
  if (topSync) {
    topSync.innerHTML = run?.running
      ? `<i></i> ${escapeHTML(run.message || 'Synchronisation…')}`
      : '<i></i> Temps réel actif';
  }
  // Bannières de préchargement (Dashboard & Bibliothèque)
  const showBanner = !!(run?.running && run.progress);
  for (const prefix of ['preload-banner', 'library-preload']) {
    const wrap = prefix === 'preload-banner' ? $('#preload-banner') : $('#library-preload-bar');
    if (!wrap) continue;
    wrap.classList.toggle('hidden', !showBanner);
    if (showBanner) {
      const indeterminate = run.progress.mode === 'indeterminate';
      const pct = indeterminate ? null : Math.min(100, Math.round((run.progress.doneArchives / Math.max(1, run.progress.totalArchives)) * 100));
      const titleEl = prefix === 'preload-banner' ? $('#preload-banner-title') : $('#library-preload-title');
      const subEl = prefix === 'preload-banner' ? $('#preload-banner-sub') : $('#library-preload-sub');
      const pctEl = prefix === 'preload-banner' ? $('#preload-banner-pct') : $('#library-preload-pct');
      const barEl = prefix === 'preload-banner' ? $('#preload-banner-bar') : $('#library-preload-fill');
      if (titleEl) titleEl.textContent = indeterminate ? `Synchronisation Lichess · ${activeChessAccount()?.username || 'ton profil'}` : `Préchargement complet de ${activeChessAccount()?.username || 'ton profil'}…`;
      if (subEl) subEl.textContent = indeterminate
        ? `${formatNumber(run.progress.processed || 0)} parties récupérées · lot ${run.progress.page || 1} · ${formatNumber(run.progress.gamesLoaded ?? bucket(key).totals.total)} parties enregistrées`
        : `${formatNumber(bucket(key).totals.total)} parties chargées · ${run.progress.doneArchives}/${run.progress.totalArchives} archives`;
      if (pctEl) pctEl.textContent = indeterminate ? 'IMPORT EN COURS' : `${pct} %`;
      if (barEl) { barEl.style.width = indeterminate ? '38%' : `${pct}%`; barEl.classList.toggle('is-indeterminate', indeterminate); }
    }
  }
  document.querySelectorAll('[data-sync-status]').forEach(node => { node.textContent = syncText(node.dataset.syncStatus); });
}

function syncAccount(key, { full = false, quiet = true } = {}) {
  const account = state.profile.accounts?.[key];
  if (!account?.username || state.access?.active === false) return Promise.resolve(0);
  const run = syncRuns[key] ||= { id: 0, running: false };
  if (run.running) { run.again = true; run.againFull = run.againFull || full; return run.promise; }
  run.running = true; run.again = false; run.againFull = false;
  const id = ++run.id; const username = account.username;
  const alive = () => run.id === id && state.profile.accounts?.[key]?.username === username;

  run.promise = (async () => {
    let added = 0;
    try {
      if (account.source === 'lichess') {
        setSyncMessage(key, 'Synchronisation Lichess…');
        added = await syncLichess(key, full);
        if (!quiet && alive()) toast(added ? `${formatNumber(added)} nouvelle(s) partie(s) importée(s).` : 'Lichess : tout est à jour.');
        return added;
      }
      setSyncMessage(key, 'Connexion à Chess.com · vérification des archives…', { doneArchives: 0, totalArchives: 1 });
      await ensureLoaded(key);
      if (!alive()) return 0;
      const archives = (await (await chessFetch(`player/${encodeURIComponent(username)}/games/archives`)).json()).archives || [];
      if (!alive()) return 0;
      const done = new Set(state.profile.accounts?.[key]?.syncedArchives || []);
      const failedPrev = new Set(state.profile.accounts?.[key]?.lastSyncFailedArchives || []);
      const recent = new Set(archives.slice(-2));
      // On ne s'arrête jamais tant que TOUTES les archives ne sont pas traitées :
      // chaque mois non encore synchronisé (import interrompu, échec réseau, première
      // connexion) reste dans la file, en plus des deux derniers mois et des échecs.
      const todo = [...new Set(archives.filter(url => full || !done.has(url) || recent.has(url) || failedPrev.has(url)))].reverse();

      const completed = [], failed = [];
      let processed = 0;
      const totalTodo = Math.max(1, todo.length);
      let aborted = false, lastPatch = 0;
      const runPass = async (urls, concurrency, label) => {
        await mapWithConcurrency(urls, concurrency, async url => {
          if (aborted || !alive()) { aborted = true; return; }
          try {
            const games = await fetchChessArchive(url, username);
            if (!alive()) { aborted = true; return; }
            completed.push(url);
            added += await commitGames(key, games);
          } catch (error) {
            console.warn('Archive à réessayer :', url, error);
            failed.push(url);
          }
          processed++;
          setSyncMessage(key, `${label} · ${formatNumber(bucket(key).totals.total)} parties (${Math.min(processed, totalTodo)}/${totalTodo})`, {
            doneArchives: Math.min(processed, totalTodo), totalArchives: totalTodo
          });
          if (Date.now() - lastPatch > 1500) {
            lastPatch = Date.now();
            patchAccount(key, { syncedArchives: [...new Set([...done, ...completed])], lastSyncedAt: new Date().toISOString(), lastSyncFailedArchives: [...failed] });
          }
        });
      };
      setSyncMessage(key, `Préparation · ${todo.length} archive(s) à vérifier`, { doneArchives: 0, totalArchives: totalTodo });
      await runPass(todo, 12, 'Préchargement…');
      // Les archives en échec sont retentées automatiquement (3 passes) avant d'être
      // laissées en attente : la reprise se fait au prochain contrôle ou à l'ouverture.
      for (let round = 1; round <= 3 && !aborted && alive() && failed.length; round++) {
        const retry = failed.splice(0);
        setSyncMessage(key, `Nouvelle tentative (${round}/3) · ${retry.length} archive(s) en attente`, { doneArchives: Math.min(processed, totalTodo), totalArchives: totalTodo });
        await sleep(1500 * round);
        if (aborted || !alive()) break;
        await runPass(retry, 6, 'Reprise des archives…');
      }
      if (aborted || !alive()) return added;
      const synced = new Set([...done, ...completed]);
      const missing = archives.filter(url => !synced.has(url));
      const historyComplete = missing.length === 0 && failed.length === 0;
      patchAccount(key, {
        syncedArchives: [...synced], lastSyncedAt: new Date().toISOString(),
        lastSyncFailedArchives: [...failed], historyComplete
      });
      const b = bucket(key);
      b.totals = totalsFromGames(b.games);
      const totalStr = formatNumber(b.totals.total);
      setSyncMessage(key, historyComplete
        ? `${totalStr} parties · historique complet`
        : `${totalStr} parties · ${missing.length + failed.length} archive(s) en attente · reprise auto`, null);
      if (!quiet && alive()) toast(added ? `${formatNumber(added)} nouvelle(s) partie(s) importée(s).` : `Historique complet vérifié (${totalStr} parties).`);
      return added;
    } catch (error) {
      console.warn('Synchronisation :', error);
      if (alive()) setSyncMessage(key, `Synchronisation en pause : ${error.message}`, null);
      if (!quiet) toast(`Synchronisation : ${error.message}`, 'error');
      return added;
    } finally {
      run.running = false;
      paintSyncStatus();
      if (key === state.activeChessAccountKey) renderAccounts();
      if (run.again && alive()) {
        const againFull = !!run.againFull;
        run.again = false; run.againFull = false;
        void syncAccount(key, { full: againFull, quiet: true });
      }
    }
  })();
  return run.promise;
}

// Vérification en direct ultra-légère : ajoute instantanément toute nouvelle partie terminée
async function checkLiveNewGames(force = false) {
  const key = state.activeChessAccountKey;
  const account = activeChessAccount();
  if (!account?.username || !state.user || state.access?.active === false) return;
  if (syncRuns[key]?.running) return;
  if (account.source === 'lichess') {
    // Reprend l'import complet tant que l'historique Lichess n'est pas entièrement traité.
    if (account.historyComplete !== true) { void syncAccount(key, { full: true, quiet: true }); return; }
    if (Date.now() - state.lastLiveCheck > 30000) { state.lastLiveCheck = Date.now(); void syncAccount(key, { full: false, quiet: true }); }
    return;
  }
  const now = Date.now();
  if (!force && now - state.lastLiveCheck < 10000) return;
  state.lastLiveCheck = now;
  try {
    const archives = (await (await chessFetch(`player/${encodeURIComponent(account.username)}/games/archives`)).json()).archives || [];
    if (!archives.length) return;
    const latestUrl = archives.at(-1);
    const prevKnownArchives = new Set(account.syncedArchives || []);
    // Import incomplet, mois manquant ou archive en échec : on relance la synchro
    // qui reprendra exactement là où elle s'était arrêtée.
    if (account.historyComplete !== true || (account.lastSyncFailedArchives?.length || 0) > 0 || archives.some(u => !prevKnownArchives.has(u))) {
      void syncAccount(key, { full: false, quiet: true });
      return;
    }
    const latestGames = await fetchChessArchive(latestUrl, account.username);
    const added = await commitGames(key, latestGames);
    if (added > 0) {
      patchAccount(key, { lastSyncedAt: new Date().toISOString() });
      toast(`${added} nouvelle(s) partie(s) ajoutée(s) automatiquement.`);
    }
  } catch {}
}
let backgroundHistoryBusy = false;
// Relance en arrière-plan les profils inactifs dont l'historique n'est pas encore
// complet (Chess.com ou Lichess), jusqu'à ce que toutes leurs parties soient importées.
async function resumeIncompleteProfiles() {
  if (backgroundHistoryBusy) return;
  const keys = ACCOUNT_KEYS.filter(k => k !== state.activeChessAccountKey
    && state.profile.accounts?.[k]?.username
    && state.profile.accounts[k].historyComplete !== true
    && !syncRuns[k]?.running);
  if (!keys.length) return;
  backgroundHistoryBusy = true;
  try {
    for (const k of keys) {
      if (document.visibilityState !== 'visible' || !state.user || state.access?.active === false) break;
      await syncAccount(k, { full: false, quiet: true }).catch(() => {});
      await sleep(1200);
    }
  } finally {
    backgroundHistoryBusy = false;
  }
}
function startLiveWatcher() {
  clearInterval(state.livePollTimer);
  state.livePollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && state.user && activeChessAccount()) {
      void checkLiveNewGames();
      void resumeIncompleteProfiles();
    }
  }, 20000);
}

async function openAccount(key) {
  await ensureLoaded(key);
  if (key !== state.activeChessAccountKey) return;
  const acc = state.profile.accounts?.[key];
  // L'historique n'est considéré complet que lorsque TOUTES les parties ont été traitées
  // (Chess.com et Lichess). Sinon on reprend l'import exactement là où il s'était arrêté.
  const hasAllArchives = acc?.historyComplete === true;
  void syncAccount(key, { full: !hasAllArchives, quiet: true });
}

// ---------------- Comptes : ajouter / changer / supprimer ----------------
function renderAll() {
  updateUserUI(); renderAccounts(); renderProfileMenu(); renderDashboard(); renderGames(); renderStats(); paintSyncStatus();
}
function otherAccountKey(key) { return ACCOUNT_KEYS.find(k => k !== key && state.profile.accounts?.[k]?.username) || null; }

function switchAccount(key) {
  if (!state.profile.accounts?.[key]?.username || key === state.activeChessAccountKey) return;
  resetAnalysisView({ goToLibrary: true });
  state.activeChessAccountKey = key; state.deleteArmed = null; state.tableLimit = TABLE_CHUNK;
  if (state.user) lsSet(`cr:active:${state.user.uid}`, key);
  saveProfile({ activeChessAccountKey: key });
  renderAll();
  void openAccount(key);
}

async function addAccount(rawName, submitButton) {
  if (state.addingProfile) return;
  const typed = String(rawName || '').trim().replace(/^@/, '');
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(typed)) return toast('Entre un pseudo valide (lettres, chiffres, _ et -).', 'error');
  if (!requireAccess()) return;
  const accounts = chessAccounts();
  const existingKey = ACCOUNT_KEYS.find(k => accounts[k]?.username?.toLowerCase() === typed.toLowerCase());
  if (existingKey) { switchAccount(existingKey); hideAddForm(); return toast(`${accounts[existingKey].username} est déjà connecté.`); }

  const used = ACCOUNT_KEYS.filter(k => accounts[k]?.username).length;
  if (used >= maxProfiles()) {
    toast(`Limite atteinte : ton offre autorise ${maxProfiles()} profils.`, 'error');
    showPlans();
    return;
  }
  if (!ACCOUNT_KEYS.some(k => !accounts[k]?.username)) {
    toast('Tous les emplacements sont occupés. Retire un profil avant d’en ajouter un autre.', 'error');
    return;
  }

  state.addingProfile = true;
  setBusy(submitButton, true, 'Connexion…');
  try {
    const bundle = await fetchChessProfileBundle(typed, state.addSource || 'chesscom');
    const targetKey = ACCOUNT_KEYS.find(k => !chessAccounts()[k]?.username);
    if (!targetKey) throw new Error('Aucun emplacement libre. Actualise la page puis réessaie.');

    delete state.buckets[targetKey];
    resetAnalysisView({ goToLibrary: true });
    saveProfile({
      activeChessAccountKey: targetKey,
      accounts: {
        [targetKey]: {
          ...bundle,
          connectedAt: new Date().toISOString(),
          syncedArchives: [], lastSyncedAt: null, lastSyncFailedArchives: [],
          historyComplete: false, oldestSyncedMs: null
        }
      }
    });
    state.activeChessAccountKey = targetKey;
    state.deleteArmed = null;
    state.tableLimit = TABLE_CHUNK;
    if (state.user) lsSet(`cr:active:${state.user.uid}`, targetKey);
    hideAddForm();
    renderAll();
    navigate('dashboard');
    toast(`Profil ${bundle.username} ajouté. Synchronisation en arrière-plan…`);

    // La suppression d'anciennes archives ne bloque plus l'ajout à l'écran.
    // On attend uniquement avant la synchronisation pour éviter de réimporter des données supprimées.
    const cleanup = state.pendingDeletes.get(bundle.username.toLowerCase());
    if (cleanup) void cleanup.then(() => syncAccount(targetKey, { full: false, quiet: false }));
    else void syncAccount(targetKey, { full: false, quiet: false });
  } catch (error) {
    toast(error.notFound ? `Le compte « ${typed} » n’existe pas sur ${state.addSource === 'lichess' ? 'Lichess' : 'Chess.com'}.` : `Ajout impossible : ${error.message}`, 'error');
  } finally {
    state.addingProfile = false;
    setBusy(submitButton, false);
  }
}

const pendingKey = () => `cr:pending-delete:${state.user?.uid}`;
async function deleteGamesOf(username) {
  const lower = username.toLowerCase();
  await deleteLocalGames(lower);
  for (let guard = 0; guard < 400; guard++) {
    const snap = await getDocs(query(gamesRef(), where('accountUsername', '==', lower), limit(450)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach(item => batch.delete(item.ref));
    await batch.commit();
  }
}
function runPendingDelete(username, promiseToWait) {
  const lower = username.toLowerCase();
  lsSet(pendingKey(), [...new Set([...(lsGet(pendingKey()) || []), lower])]);
  const task = (async () => {
    try {
      await promiseToWait?.catch(() => {});
      await deleteGamesOf(lower);
      lsSet(pendingKey(), (lsGet(pendingKey()) || []).filter(name => name !== lower));
    } catch (error) {
      console.warn('Suppression en attente :', error);
      toastOnce('Certaines archives seront nettoyées à la prochaine ouverture.');
    }
  })();
  state.pendingDeletes.set(lower, task);
  task.finally(() => { if (state.pendingDeletes.get(lower) === task) state.pendingDeletes.delete(lower); });
  return task;
}
function resumePendingDeletes() {
  const names = lsGet(pendingKey()) || [];
  const present = new Set(ACCOUNT_KEYS.map(k => accountUsername(k)));
  for (const name of names) if (!present.has(name)) runPendingDelete(name);
}
async function removeAccount(key) {
  const account = state.profile.accounts?.[key]; if (!account?.username) return;
  const username = account.username; const wasActive = key === state.activeChessAccountKey;
  const run = syncRuns[key]; if (run) run.id++;
  const next = wasActive ? otherAccountKey(key) : state.activeChessAccountKey;
  if (wasActive) resetAnalysisView({ goToLibrary: true });
  delete state.buckets[key]; delete state.syncStatus[key]; state.deleteArmed = null;
  saveProfile({ accounts: { [key]: null }, activeChessAccountKey: next || 'chesscom' });
  await flushProfile();
  state.activeChessAccountKey = next || 'chesscom';
  if (state.user) lsSet(`cr:active:${state.user.uid}`, state.activeChessAccountKey);
  renderAll();
  toast(`Profil ${username} retiré.`);
  runPendingDelete(username, run?.promise);
  if (wasActive && next) void openAccount(next);
}

// ---------------- Interface Netflix des profils ----------------
let armTimer = null;
function avatarImgHtml(avatarUrl, alt = '') {
  const src = avatarUrl || DEFAULT_AVATAR;
  return `<img src="${escapeHTML(src)}" alt="${escapeHTML(alt)}" loading="lazy" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'">`;
}
function renderAccounts() {
  const switcher = $('#chess-profile-switcher'); if (!switcher) return;
  const entries = ACCOUNT_KEYS.filter(key => state.profile.accounts?.[key]?.username);
  const cards = entries.map(key => {
    const account = state.profile.accounts[key];
    const active = key === state.activeChessAccountKey;
    const armed = state.deleteArmed === key;
    const r = account.ratings || {};
    const ratingPills = [
      r.rapid ? `<span class="profile-rating-pill" title="Rapide"><i class="fa-solid fa-stopwatch"></i> ${r.rapid}</span>` : '',
      r.blitz ? `<span class="profile-rating-pill" title="Blitz"><i class="fa-solid fa-bolt"></i> ${r.blitz}</span>` : '',
      r.bullet ? `<span class="profile-rating-pill" title="Bullet"><i class="fa-solid fa-rocket"></i> ${r.bullet}</span>` : ''
    ].filter(Boolean).join('');
    return `
      <article class="chess-profile-card ${active ? 'active' : ''}">
        <button type="button" class="chess-profile-select" data-switch-chess-account="${key}" aria-pressed="${active}">
          <span class="chess-profile-avatar">
            ${avatarImgHtml(account.avatar, account.username)}
            <span class="profile-source-badge"><img src="${account.source === 'lichess' ? 'images/lichess.png' : 'images/chesscom-mark.png'}" alt=""></span>
            ${account.title ? `<span class="profile-title-badge">${escapeHTML(account.title)}</span>` : ''}
            ${active ? '<span class="profile-active-ring"><i class="fa-solid fa-check"></i></span>' : ''}
          </span>
          <span class="profile-card-copy">
            <strong>${escapeHTML(account.username)}</strong>
            <small data-sync-status="${key}">${escapeHTML(syncText(key))}</small>
            ${ratingPills ? `<div class="profile-ratings-row">${ratingPills}</div>` : ''}
          </span>
          <span class="profile-card-action">${active ? 'Profil actif' : 'Ouvrir ce profil →'}</span>
        </button>
        <div class="chess-profile-foot"><button type="button" class="delete-account ${armed ? 'armed' : ''}" data-delete-account="${key}">${armed ? 'Confirmer le retrait' : 'Retirer ce profil'}</button></div>
      </article>`;
  }).join('');

  const canAdd = entries.length < Math.min(ACCOUNT_KEYS.length, maxProfiles());
  const add = canAdd
    ? `<button type="button" class="chess-profile-add" id="add-chess-profile"><span><i class="fa-solid fa-plus"></i></span><strong>Ajouter un profil</strong><small>Connexion rapide · synchronisation en arrière-plan</small></button>`
    : `<button type="button" class="chess-profile-add chess-profile-upgrade" id="add-chess-profile"><span><i class="fa-solid fa-arrow-up"></i></span><strong>Augmenter ma limite</strong><small>${entries.length} profil(s) utilisé(s) · découvrir les offres</small></button>`;
  switcher.innerHTML = `
    <div class="profile-shelf-heading">
      <div><span class="eyebrow">PROFILS</span><strong>Qui analyse aujourd’hui ?</strong></div>
      <span class="profile-count">${entries.length} / ${maxProfiles()} profils</span>
    </div>
    <div class="profile-shelf-grid">${cards}${add}</div>`;

  const connectBanner = $('#connect-banner'); if (connectBanner) connectBanner.classList.toggle('hidden', !!activeChessAccount());
  const chess = activeChessAccount();
  $('#dashboard-chess-user').textContent = chess ? (chess.title ? `${chess.title} ${chess.username}` : chess.username) : 'Non connecté';
  const dashAvatar = $('#dashboard-chess-avatar');
  if (dashAvatar) dashAvatar.innerHTML = avatarImgHtml(chess?.avatar, chess?.username || '');
  const dashRatings = $('#dashboard-chess-ratings');
  if (dashRatings) {
    if (chess?.ratings && (chess.ratings.rapid || chess.ratings.blitz || chess.ratings.bullet)) {
      const parts = [];
      if (chess.ratings.rapid) parts.push(`Rapide ${chess.ratings.rapid}`);
      if (chess.ratings.blitz) parts.push(`Blitz ${chess.ratings.blitz}`);
      if (chess.ratings.bullet) parts.push(`Bullet ${chess.ratings.bullet}`);
      dashRatings.textContent = parts.join(' · ');
    } else {
      dashRatings.textContent = chess ? 'Historique complet synchronisé' : 'Ajoute un profil pour commencer';
    }
  }
  const dot = $('#chess-status-dot'); if (dot) dot.classList.toggle('connected', !!chess);
  paintSyncStatus();
}

$('#chess-profile-switcher').addEventListener('click', event => {
  const switchButton = event.target.closest('[data-switch-chess-account]');
  if (switchButton) { switchAccount(switchButton.dataset.switchChessAccount); return; }
  const deleteButton = event.target.closest('[data-delete-account]');
  if (deleteButton) {
    const key = deleteButton.dataset.deleteAccount;
    clearTimeout(armTimer);
    if (state.deleteArmed === key) { removeAccount(key); return; }
    state.deleteArmed = key; renderAccounts();
    armTimer = setTimeout(() => { if (state.deleteArmed === key) { state.deleteArmed = null; renderAccounts(); } }, 4000);
    return;
  }
  if (event.target.closest('#add-chess-profile')) showAddForm();
});
function showAddForm() {
  const form = $('#chess-connect-form');
  if (!form) return;
  const used = ACCOUNT_KEYS.filter(k => state.profile.accounts?.[k]?.username).length;
  if (!requireAccess() || used >= maxProfiles()) {
    if (used >= maxProfiles()) toast(`Limite atteinte : ${maxProfiles()} profil(s) avec ton offre actuelle.`, 'error');
    showPlans();
    return;
  }
  form.classList.remove('hidden');
  $('#chess-username').value = '';
  $('#chess-username').focus();
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function hideAddForm() { $('#chess-connect-form')?.classList.add('hidden'); }
$('#chess-connect-form').addEventListener('submit', event => { event.preventDefault(); void addAccount($('#chess-username').value, $('#chess-connect-submit')); });
$('#chess-connect-cancel')?.addEventListener('click', hideAddForm);

function renderProfileMenu() {
  const menu = $('#profile-menu'); if (!menu) return;
  const entries = ACCOUNT_KEYS.filter(key => state.profile.accounts?.[key]?.username);
  menu.innerHTML = entries.map(key => {
    const account = state.profile.accounts[key]; const active = key === state.activeChessAccountKey;
    return `<button type="button" role="menuitemradio" aria-checked="${active}" class="profile-menu-item ${active ? 'active' : ''}" data-menu-switch="${key}"><span class="profile-menu-avatar">${avatarImgHtml(account.avatar, account.username)}</span><span class="profile-menu-name">${escapeHTML(account.username)}</span>${active ? '<i class="fa-solid fa-check"></i>' : ''}</button>`;
  }).join('') + (entries.length < ACCOUNT_KEYS.length ? '<button type="button" class="profile-menu-item add" data-menu-add><span class="profile-menu-avatar"><i class="fa-solid fa-plus"></i></span><span class="profile-menu-name">Ajouter un profil</span></button>' : '');
}
function closeProfileMenu() { $('#profile-menu')?.classList.add('hidden'); $('#active-chess-profile')?.setAttribute('aria-expanded', 'false'); }
$('#active-chess-profile')?.addEventListener('click', event => {
  event.stopPropagation();
  if (!ACCOUNT_KEYS.some(key => state.profile.accounts?.[key]?.username)) { navigate('accounts'); showAddForm(); return; }
  const menu = $('#profile-menu'); const open = menu.classList.toggle('hidden') === false;
  $('#active-chess-profile').setAttribute('aria-expanded', String(open));
});
$('#profile-menu')?.addEventListener('click', event => {
  const item = event.target.closest('[data-menu-switch]');
  if (item) { switchAccount(item.dataset.menuSwitch); closeProfileMenu(); return; }
  if (event.target.closest('[data-menu-add]')) { closeProfileMenu(); navigate('accounts'); showAddForm(); }
});
document.addEventListener('click', event => { if (!event.target.closest('.profile-menu-wrap')) closeProfileMenu(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeProfileMenu(); });

function updateUserUI() {
  const name = displayName(state.user); const initial = name.charAt(0).toUpperCase();
  $('#user-name').textContent = name; $('#user-email').textContent = state.user?.email || 'Compte ChessAnalyx';
  const chessAvatar = activeChessAccount()?.avatar || '';
  for (const node of [$('#user-avatar'), $('#top-avatar')]) {
    if (!node) continue;
    node.textContent = chessAvatar ? '' : initial;
    node.style.backgroundImage = chessAvatar ? `url("${chessAvatar.replace(/["'()\\]/g, '')}")` : '';
    node.classList.toggle('has-photo', !!chessAvatar);
  }
  const activeDot = $('#active-chess-profile-dot');
  if (activeDot) activeDot.innerHTML = avatarImgHtml(chessAvatar, activeChessAccount()?.username || '');
  const activeProfileButton = $('#active-chess-profile-name');
  if (activeProfileButton) activeProfileButton.textContent = activeChessAccount()?.username || 'Ajouter un profil';
  $('#settings-avatar').textContent = chessAvatar ? '' : initial;
  $('#settings-avatar').style.backgroundImage = chessAvatar ? `url("${chessAvatar.replace(/["'()\\]/g, '')}")` : '';
  $('#settings-avatar').classList.toggle('has-photo', !!chessAvatar);
  $('#settings-name').textContent = name; $('#settings-email').textContent = state.user?.email || '—'; $('#hello-name').textContent = name;
}

// ---------------- Navigation ----------------
const pageNames = { dashboard: 'Accueil', accounts: 'Profil', play: 'Jouer', learn: 'Apprendre', pgn: 'Lecteur PGN', games: 'Mes parties', analysis: 'Analyse', watch: 'Regarder', puzzles: 'Problèmes', messages: 'Messages', stats: 'Statistiques', settings: 'Paramètres', admin: 'Administration' };
function navigate(page) {
  if (!pageNames[page] || (page === 'admin' && $('#admin-nav')?.classList.contains('hidden'))) return;
  state.currentPage = page;
  $$('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));
  $$('.nav-item[data-page]').forEach(el => el.classList.toggle('active', el.dataset.page === page));
  $$('.mobile-tabbar [data-page]').forEach(el => el.classList.toggle('active', el.dataset.page === page));
  $('#topbar-page').textContent = pageNames[page];
  $('#sidebar').classList.remove('open');
  document.body.classList.remove('nav-open');
  if (page === 'games') renderGames();
  if (page === 'play') initPlayPage();
  if (page === 'learn') initLearnPage();
  if (page === 'watch') initWatchPage();
  if (page === 'stats') renderStats();
  if (page === 'puzzles') void initPuzzlesPage();
  if (page === 'messages') void openMessagesPage();
  else stopMessagePolling();
  if (page === 'admin') void loadAdminThreads();
  try { history.replaceState(null, '', page === 'dashboard' ? location.pathname + location.search : `#${page}`); } catch {}
}
// Import direct depuis l'extension Chrome (?pgn=...)
(() => {
  try {
    const extPgn = new URLSearchParams(location.search).get('pgn');
    if (extPgn && extPgn.trim().length > 5) {
      window.addEventListener('load', () => {
        setTimeout(() => window.dispatchEvent(new CustomEvent('chessanalyx:open-pgn', { detail: { pgn: extPgn, source: 'extension' } })), 600);
      }, { once: true });
    }
  } catch {}
})();
document.addEventListener('click', (event) => {
  const pageTarget = event.target.closest('[data-page]');
  if (pageTarget) { navigate(pageTarget.dataset.page); }
});

// Progression XP : cache locale immédiate et synchronisation Firestore par UID dès qu'un compte est connecté.
function renderLearningProgress(data = null) {
  if (!data) { try { data = JSON.parse(localStorage.getItem('chessanalyx-learning-progress-v1') || '{}'); } catch { data = {}; } }
  const xp = Math.max(0, Number(data?.xp) || 0), level = Math.floor(xp / 250) + 1, within = xp % 250;
  if ($('#stats-learning-xp')) $('#stats-learning-xp').textContent = `${xp} XP`;
  if ($('#stats-learning-level')) $('#stats-learning-level').textContent = `Niveau ${level}`;
  if ($('#stats-learning-next')) $('#stats-learning-next').textContent = `${250 - within} XP avant le niveau suivant`;
  if ($('#stats-learning-fill')) $('#stats-learning-fill').style.width = `${within / 250 * 100}%`;
  if ($('#stats-learning-streak')) $('#stats-learning-streak').textContent = String(Math.max(0, Number(data?.dailyStreak) || 0));
  if ($('#stats-learning-badges')) $('#stats-learning-badges').textContent = `${Array.isArray(data?.badges) ? data.badges.length : 0} badges`;
  if ($('#stats-learning-lessons')) $('#stats-learning-lessons').textContent = String(Array.isArray(data?.lessons) ? data.lessons.length : 0);
  if ($('#stats-learning-puzzles')) $('#stats-learning-puzzles').textContent = String(Math.max(0, Number(data?.puzzlesSolved) || 0));
}
async function syncLearningProgressFromCloud(user = auth.currentUser) {
  if (!user?.uid) return;
  try {
    const ref = doc(db, 'users', user.uid, 'learningProgress', 'state');
    const snap = await getDoc(ref); if (!snap.exists()) return;
    const cloud = snap.data() || {}; let local = {};
    try { local = JSON.parse(localStorage.getItem('chessanalyx-learning-progress-v1') || '{}'); } catch {}
    const merged = { ...local, ...cloud, xp: Math.max(Number(local.xp) || 0, Number(cloud.xp) || 0), gamesPlayed: Math.max(Number(local.gamesPlayed) || 0, Number(cloud.gamesPlayed) || 0), puzzlesSolved: Math.max(Number(local.puzzlesSolved) || 0, Number(cloud.puzzlesSolved) || 0), dailyStreak: Math.max(Number(local.dailyStreak) || 0, Number(cloud.dailyStreak) || 0), lastActiveDate: [local.lastActiveDate, cloud.lastActiveDate].filter(Boolean).sort().at(-1) || '', lessons: [...new Set([...(Array.isArray(local.lessons) ? local.lessons : []), ...(Array.isArray(cloud.lessons) ? cloud.lessons : [])])].slice(0, 100), badges: [...new Set([...(Array.isArray(local.badges) ? local.badges : []), ...(Array.isArray(cloud.badges) ? cloud.badges : [])])].slice(0, 30) };
    try { localStorage.setItem('chessanalyx-learning-progress-v1', JSON.stringify(merged)); } catch {}
    const xpText = `${merged.xp} XP · Niveau ${Math.floor(merged.xp / 250) + 1}`;
    if ($('#play-xp')) $('#play-xp').textContent = xpText;
    if ($('#learn-xp')) $('#learn-xp').textContent = `${merged.xp} XP`;
    renderLearningProgress(merged);
  } catch (error) { console.warn('Lecture de la progression cloud impossible :', error); }
}
window.addEventListener('chessanalyx:progress', async event => {
  const user = auth.currentUser; if (!user?.uid) return;
  try {
    const ref = doc(db, 'users', user.uid, 'learningProgress', 'state');
    const [snap] = await Promise.all([getDoc(ref)]);
    const cloud = snap.exists() ? snap.data() : {}; let local = {};
    try { local = JSON.parse(localStorage.getItem('chessanalyx-learning-progress-v1') || '{}'); } catch {}
    const lessons = [...new Set([...(Array.isArray(cloud.lessons) ? cloud.lessons : []), ...(Array.isArray(local.lessons) ? local.lessons : [])])].slice(0, 100);
    const badges = [...new Set([...(Array.isArray(cloud.badges) ? cloud.badges : []), ...(Array.isArray(local.badges) ? local.badges : [])])].slice(0, 30);
    const payload = { xp: Math.max(0, Number(cloud.xp) || 0, Number(local.xp) || 0), gamesPlayed: Math.max(0, Number(cloud.gamesPlayed) || 0, Number(local.gamesPlayed) || 0), puzzlesSolved: Math.max(0, Number(cloud.puzzlesSolved) || 0, Number(local.puzzlesSolved) || 0), dailyStreak: Math.max(0, Number(cloud.dailyStreak) || 0, Number(local.dailyStreak) || 0), lastActiveDate: [cloud.lastActiveDate, local.lastActiveDate].filter(Boolean).sort().at(-1) || '', lessons, badges, updatedAt: serverTimestamp() };
    await setDoc(ref, payload, { merge: true });
    try { localStorage.setItem('chessanalyx-learning-progress-v1', JSON.stringify({ ...local, ...payload, updatedAt: new Date().toISOString() })); } catch {}
    renderLearningProgress(payload);
  } catch (error) { console.warn('Synchronisation de la progression impossible :', error); }
});
// ---------------- Navigation : tiroir mobile accessible ----------------
// Fond assombri, fermeture par Escape / clic extérieur / choix d'une page, scroll de la page verrouillé,
// contenu principal inerte pendant que le tiroir est ouvert (focus piégé dans le menu).
const navDrawer = (() => {
  const sidebar = $('#sidebar'), menuBtn = $('#mobile-menu'), main = $('.main-area');
  const backdrop = document.createElement('div');
  backdrop.className = 'sidebar-backdrop'; backdrop.setAttribute('aria-hidden', 'true');
  document.body.append(backdrop);
  const mq = window.matchMedia('(max-width: 760px)');
  menuBtn.setAttribute('aria-controls', 'sidebar'); menuBtn.setAttribute('aria-expanded', 'false');
  // Libellés au survol pour le rail d'icônes (tablette) et le menu replié (bureau).
  sidebar.querySelectorAll('.nav-item, .source-nav').forEach(el => { if (!el.title) el.title = el.textContent.replace(/\s+/g, ' ').trim().replace(/\s*\d+$/, ''); });
  function set(open, { restoreFocus = false } = {}) {
    const mobile = mq.matches; open = !!open && mobile;
    sidebar.classList.toggle('open', open);
    document.body.classList.toggle('nav-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
    sidebar.toggleAttribute('inert', mobile && !open);
    main?.toggleAttribute('inert', open);
    if (open) sidebar.querySelector('.nav-item.active, .nav-item')?.focus({ preventScroll: true });
    else if (restoreFocus) menuBtn.focus({ preventScroll: true });
  }
  menuBtn.addEventListener('click', () => set(!sidebar.classList.contains('open')));
  backdrop.addEventListener('click', () => set(false, { restoreFocus: true }));
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && sidebar.classList.contains('open')) set(false, { restoreFocus: true }); });
  sidebar.addEventListener('click', event => { if (event.target.closest('[data-page], #logout-button')) set(false); });
  (mq.addEventListener ? mq.addEventListener('change', () => set(false)) : mq.addListener(() => set(false)));
  set(false);
  return { close: () => set(false), isOpen: () => sidebar.classList.contains('open') };
})();
$('#sidebar-collapse').addEventListener('click', () => {
  document.body.classList.toggle('sidebar-collapsed');
  const collapsed = document.body.classList.contains('sidebar-collapsed');
  $('#sidebar-collapse').setAttribute('aria-label', collapsed ? 'Agrandir le menu' : 'Réduire le menu');
  $('#sidebar-collapse').title = collapsed ? 'Agrandir le menu' : 'Réduire le menu';
});
$('#theme-toggle')?.addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; applySettings(); saveSettings(false); });

// ---------------- Tableau de bord / Bibliothèque / Statistiques ----------------
function summary() {
  const games = state.games;
  const t = state.gameTotals || totalsFromGames(games);
  const finished = t.wins + t.losses + t.draws;
  return {
    total: t.total, wins: t.wins, losses: t.losses, draws: t.draws,
    finished, rate: finished ? Math.round(t.wins / finished * 100) : 0, analysed: t.analysed
  };
}

// Hydratation douce des photos d'adversaires Chess.com visibles
let avatarQueueBusy = false;
async function hydrateVisibleAvatars(usernames) {
  if (avatarQueueBusy) return;
  const missing = [...new Set(usernames.map(u => String(u || '').trim()).filter(u => u && u !== 'Blancs' && u !== 'Noirs' && !state.opponentAvatars.has(u.toLowerCase())))].slice(0, 8);
  if (!missing.length) return;
  avatarQueueBusy = true;
  try {
    let updated = false;
    for (const u of missing) {
      const lower = u.toLowerCase();
      state.opponentAvatars.set(lower, '');
      try {
        const p = await (await chessFetch(`player/${encodeURIComponent(u)}`, 1)).json();
        if (p?.avatar) { state.opponentAvatars.set(lower, p.avatar); updated = true; }
      } catch {}
    }
    if (updated) { renderDashboard(); if ($('#page-games')?.classList.contains('active')) renderGames(); }
  } finally { avatarQueueBusy = false; }
}

function renderDashboard() {
  const s = summary();
  $('#metric-games').textContent = formatNumber(s.total);
  $('#metric-wins').textContent = formatNumber(s.wins);
  $('#metric-draws').textContent = formatNumber(s.draws);
  $('#metric-analysed').textContent = formatNumber(s.analysed);
  $('#metric-win-rate').textContent = `${s.rate} % de victoires`;
  const ready = !!state.sessionReady && (bucket().games.length > 0 || !activeChessAccount() || (bucket().loaded && !syncRuns[state.activeChessAccountKey]?.running && !!state.syncStatus[state.activeChessAccountKey]));
  if (!ready) ['#metric-games', '#metric-wins', '#metric-draws', '#metric-analysed', '#games-count'].forEach(id => { const el = $(id); if (el) el.textContent = '…'; });
  $('#games-count').textContent = ready ? formatNumber(s.total) : '…';

  const ordered = state.games.slice(0, 6);
  const username = (activeChessAccount()?.username || '').toLowerCase();
  const toHydrate = [];
  const rows = ordered.length ? `<div class="recent-list">${ordered.map((g, index) => {
    const white = g.white || 'Blancs'; const black = g.black || 'Noirs';
    const isWhite = white.toLowerCase() === username;
    const opponent = isWhite ? black : white;
    const result = g.playerResult || 'unknown';
    const cachedAv = state.opponentAvatars.get(opponent.toLowerCase());
    const opponentAvatar = (isWhite ? g.blackAvatar : g.whiteAvatar) || cachedAv || '';
    if (!opponentAvatar) toHydrate.push(opponent);
    const cadence = formatTimeControl(g.timeControl);
    return `<button class="recent-row" data-open-game="${escapeHTML(g.id)}">
      <span class="recent-index">${String(index + 1).padStart(2, '0')}</span>
      <span class="recent-avatar">${avatarImgHtml(opponentAvatar, opponent)}</span>
      <span class="recent-opponent">
        <strong>contre ${escapeHTML(opponent)}${g.fairPlay ? '<span class="fairplay-chip">Fair-Play</span>' : ''}</strong>
        <small>${escapeHTML(displayOpening(g) || 'Partie classée')} <i>·</i> ${escapeHTML(cadence)} <i>·</i> ${safeDate(g.date)}</small>
      </span>
      <span class="recent-result ${escapeHTML(result)}">${resultLabel(result)}</span>
      <span class="recent-open" aria-hidden="true"><i class="fa-solid fa-arrow-up-right-from-square"></i></span>
    </button>`;
  }).join('')}</div>` : `<div class="recent-empty"><span class="recent-empty-mark"><img src="${DEFAULT_AVATAR}" alt="" style="width:100%;height:100%;border-radius:50%"></span><div><strong>Aucune partie pour le moment</strong><p>Connecte ton profil Chess.com pour charger automatiquement toutes tes parties.</p></div><button class="button button-outline" data-page="accounts">Connecter un profil</button></div>`;
  $('#recent-games').className = 'recent-games';
  $('#recent-games').innerHTML = rows;
  if (toHydrate.length) void hydrateVisibleAvatars(toHydrate);
}

function getFilteredGames() {
  const search = ($('#game-search')?.value || '').trim().toLowerCase();
  const result = $('#result-filter')?.value || 'all';
  const cadence = $('#cadence-filter')?.value || 'all';
  return state.games.filter(g => {
    if (result !== 'all' && g.playerResult !== result) return false;
    if (cadence !== 'all' && timeCategory(g.timeControl) !== cadence) return false;
    if (!search) return true;
    const text = `${g.white} ${g.black} ${displayOpening(g)} ${formatTimeControl(g.timeControl)}`.toLowerCase();
    return text.includes(search);
  });
}

function renderGames() {
  const body = $('#games-table-body'); if (!body) return;
  const filtered = getFilteredGames();
  const totalAll = state.games.length;
  const visible = filtered.slice(0, state.tableLimit);

  const summaryStrip = $('#library-count-summary');
  if (summaryStrip) {
    summaryStrip.textContent = filtered.length === totalAll
      ? `${formatNumber(totalAll)} partie(s) au total · affichage de ${formatNumber(visible.length)}`
      : `${formatNumber(filtered.length)} résultat(s) sur ${formatNumber(totalAll)} parties · affichage de ${formatNumber(visible.length)}`;
  }

  const moreButton = $('#load-more-games');
  if (moreButton) {
    const remaining = filtered.length - visible.length;
    moreButton.hidden = remaining <= 0;
    if (remaining > 0) moreButton.textContent = `Afficher ${Math.min(200, remaining)} parties suivantes (${formatNumber(remaining)} restantes)`;
  }

  if (!visible.length) {
    body.innerHTML = '<tr><td colspan="6" class="table-empty">Aucune partie trouvée dans cette sélection.</td></tr>';
    return;
  }

  const username = (activeChessAccount()?.username || '').toLowerCase();
  const toHydrate = [];
  body.innerHTML = visible.map(g => {
    const isWhite = (g.white || '').toLowerCase() === username;
    const opponent = isWhite ? g.black : g.white;
    const cachedAv = state.opponentAvatars.get((opponent || '').toLowerCase());
    const opponentAvatar = (isWhite ? g.blackAvatar : g.whiteAvatar) || cachedAv || '';
    if (!opponentAvatar) toHydrate.push(opponent);
    const cat = timeCategory(g.timeControl);
    const catLabel = timeCategoryLabel(cat);
    const cadenceTxt = formatTimeControl(g.timeControl);
    return `<tr>
      <td><div class="opponent-cell"><span class="opponent-avatar">${avatarImgHtml(opponentAvatar, opponent)}</span><span><strong>${escapeHTML(opponent || 'Adversaire')}${g.fairPlay ? '<span class="fairplay-chip">Fair-Play</span>' : ''}</strong><small>${escapeHTML(displayOpening(g) || 'Ouverture inconnue')}</small></span></div></td>
      <td><span class="result-tag ${escapeHTML(g.playerResult || 'unknown')}">${resultLabel(g.playerResult)}</span></td>
      <td><span class="cadence-cell">${catLabel ? `<span class="cadence-tag ${cat}">${catLabel}</span>` : ''}${escapeHTML(cadenceTxt)}</span></td>
      <td>${safeDate(g.date)}</td>
      <td>${g.reviewed ? '<span class="connection-pill connected">Bilan prêt</span>' : '<span class="connection-pill">À analyser</span>'}</td>
      <td><div class="game-row-actions"><button class="row-action" data-open-game="${escapeHTML(g.id)}" ${g.reviewable === false ? 'disabled title="Archive sans coups enregistrés"' : ''}>${g.reviewable === false ? 'Archive seule' : 'Ouvrir →'}</button>${g.pgn ? `<button class="row-video-action" data-video-game="${escapeHTML(g.id)}" title="Exporter cette partie en MP4 — Premium"><i class="fa-solid fa-film"></i> MP4</button>` : ''}</div></td>
    </tr>`;
  }).join('');
  if (toHydrate.length) void hydrateVisibleAvatars(toHydrate);
}

$('#load-more-games')?.addEventListener('click', () => { state.tableLimit += 200; renderGames(); });
$('#game-search')?.addEventListener('input', () => { state.tableLimit = TABLE_CHUNK; renderGames(); });
$('#result-filter')?.addEventListener('change', () => { state.tableLimit = TABLE_CHUNK; renderGames(); });
$('#cadence-filter')?.addEventListener('change', () => { state.tableLimit = TABLE_CHUNK; renderGames(); });

$('#sync-library')?.addEventListener('click', async event => {
  if (!activeChessAccount()) return navigate('accounts');
  const button = event.currentTarget;
  setBusy(button, true, 'Actualisation…');
  try { await syncAccount(state.activeChessAccountKey, { full: true, quiet: false }); }
  finally { setBusy(button, false); }
});

document.addEventListener('click', (event) => {
  const brilliant = event.target.closest('[data-brilliant-game]');
  if (brilliant) {
    const id = brilliant.dataset.brilliantGame, ply = Number(brilliant.dataset.brilliantPly) || 0;
    openGame(id);
    if (ply > 0) requestAnimationFrame(() => { if (state.currentGame?.id === id) goToPly(ply); });
    return;
  }
  const target = event.target.closest('[data-open-game]');
  if (target) openGame(target.dataset.openGame);
});

function renderStats() {
  const s = summary();
  $('#stats-total').textContent = formatNumber(s.total);
  $('#stats-rate').textContent = `${s.rate} %`;
  $('#stats-wins').textContent = formatNumber(s.wins);
  $('#stats-losses').textContent = formatNumber(s.losses);

  const results = [{ label: 'Victoires', value: s.wins, cls: 'win' }, { label: 'Nulles', value: s.draws, cls: 'draw' }, { label: 'Défaites', value: s.losses, cls: 'loss' }];
  const chart = $('#results-chart');
  if (!s.finished) chart.innerHTML = '<div class="chart-empty">Synchronise des parties pour afficher tes statistiques.</div>';
  else chart.innerHTML = results.map(r => `<div class="bar-column"><strong>${formatNumber(r.value)}</strong><i style="height:${Math.max(4, r.value / s.finished * 100)}%;${r.cls === 'draw' ? 'background:#9aa398' : r.cls === 'loss' ? 'background:var(--red)' : ''}"></i><small>${r.label}</small></div>`).join('');

  const byCat = { bullet: 0, blitz: 0, rapid: 0, daily: 0 };
  for (const g of state.games) {
    const c = timeCategory(g.timeControl);
    if (c in byCat) byCat[c]++;
  }
  const maxCat = Math.max(1, s.total);
  $('#sources-chart').innerHTML = s.total
    ? [
        { name: 'Rapide', count: byCat.rapid },
        { name: 'Blitz', count: byCat.blitz },
        { name: 'Bullet', count: byCat.bullet },
        { name: 'Différé', count: byCat.daily }
      ].map(row => `<div class="source-line"><div><strong>${row.name}</strong><span>${formatNumber(row.count)} partie(s)</span></div><div class="source-track"><i style="width:${Math.round(row.count / maxCat * 100)}%"></i></div></div>`).join('')
    : '<div class="chart-empty">Connecte un profil pour voir la répartition par cadence.</div>';

  const brilliants = collectBrilliantMoves();
  const brilliantCount = $('#stats-brilliant');
  if (brilliantCount) brilliantCount.textContent = formatNumber(brilliants.length);
  const gallery = $('#stats-brilliant-content');
  if (gallery) {
    gallery.innerHTML = brilliants.length
      ? brilliants.slice(0, 24).map((b, index) => `
        <button type="button" class="brilliant-card" data-brilliant-game="${escapeHTML(b.game.id)}" data-brilliant-ply="${b.ply}" title="Revoir ce coup brillant dans l'analyse">
          <div class="brilliant-thumb">${miniBoardMarkup(b.fenAfter, { flipped: b.color === 'b', lastMove: b.move, cls: 'brilliant' })}</div>
          <div class="brilliant-card-body">
            <span class="brilliant-index">#${index + 1} · ${b.move.color === 'w' ? 'Blancs' : 'Noirs'} · coup ${Math.ceil(b.ply / 2)}</span>
            <strong><span class="brilliant-san">${escapeHTML(b.san)}</span> <span class="brilliant-gem">!!</span></strong>
            <small>${escapeHTML(b.game.white || 'Blancs')} vs ${escapeHTML(b.game.black || 'Noirs')}${b.item?.acc != null ? ` · précision ${Number(b.item.acc).toFixed(0)} %` : ''}</small>
            <span class="brilliant-open">Revoir la position <i class="fa-solid fa-arrow-right"></i></span>
          </div>
        </button>`).join('')
      : `<div class="chart-empty"><i class="fa-solid fa-gem"></i> Lance le bilan d'une partie pour voir apparaître tes coups brillants.</div>`;
  }
}

function miniBoardMarkup(fen, { flipped = false, lastMove = null, cls = '' } = {}) {
  let board;
  try { board = new Chess(fen).board(); } catch { return ''; }
  const styleKey = BOARD_STYLES[state.settings?.boardStyle] ? state.settings.boardStyle : 'wood-dark';
  const palette = BOARD_STYLES[styleKey] || BOARD_STYLES['wood-dark'];
  const ranks = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  let cells = '';
  for (const r of ranks) for (const c of files) {
    const piece = board[r][c];
    const isDark = (r + c) % 2 === 1;
    const square = 'abcdefgh'[c] + (8 - r);
    const mark = lastMove && (lastMove.from === square || lastMove.to === square);
    cells += `<span class="mbp-square${isDark ? ' dark' : ' light'}${mark ? ' last' : ''}${mark && lastMove.to === square && cls ? ` ${cls}` : ''}">${piece ? `<img src="${pieceSrc(piece.color, piece.type)}" alt="" draggable="false" />` : ''}${mark && lastMove.to === square && cls === 'brilliant' ? '<img class="mbp-badge" src="' + MOVE_BADGE_SRC('brilliant') + '" alt="" />' : ''}</span>`;
  }
  return `<div class="mini-board-preview${flipped ? ' flipped' : ''}" style="--ml:${palette.light};--md:${palette.dark}" role="img" aria-label="Aperçu de la position">${cells}</div>`;
}

// Parcourt les bilans enregistrés et reconstruit la position exacte après chaque coup brillant.
function collectBrilliantMoves() {
  const out = [];
  for (const game of state.games || []) {
    if (!Array.isArray(game.analysis) || !game.analysis.some(item => item?.cls === 'brilliant')) continue;
    const parsed = parseGamePgn(game.pgn); if (!parsed) continue;
    const moves = parsed.history({ verbose: true });
    if (moves.length !== game.analysis.length) continue;
    const fenHeader = String(game.pgn || '').match(/^\[FEN\s+"([^"]+)"\]/mi);
    let replay; try { replay = fenHeader ? new Chess(fenHeader[1]) : new Chess(); } catch { continue; }
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const ok = replay.move(m.san);
      if (!ok) break;
      const item = game.analysis[i];
      if (item?.cls === 'brilliant') out.push({ game, ply: i + 1, san: item.san || m.san, move: m, item, fenAfter: replay.fen(), color: m.color });
    }
  }
  return out.filter(b => b.game.reviewable !== false);
}

// ---------------- Sons originaux d'échecs (Web Audio API) ----------------
function soundForMove(move) {
  if (move?.promotion) return 'promote';
  if (move?.san?.includes('+') || move?.san?.includes('#')) return 'check';
  if (move?.captured) return 'capture';
  if (move?.san?.includes('O-O')) return 'castle';
  return 'move';
}
function playMoveSound(kind = 'move') {
  window.ChessAnalyxSound?.play?.(kind);
}

// ---------------- Classification & Précision des coups ----------------
const WIN_K = 0.00368208;
const MATE_CP = 100000;
const CLASSES = {
  brilliant:  { label: 'Brillant',    symbol: '!!', color: '#1baaa6', hl: 'rgba(27,170,166,.62)',  text: 'est un coup brillant',        why: 'Un sacrifice judicieux : c’est le meilleur choix et la position n’était pas déjà gagnée sans lui.' },
  great:      { label: 'Très bon',    symbol: '!',  color: '#5c8bb0', hl: 'rgba(92,139,176,.62)',  text: 'est un très bon coup',        why: 'Un coup décisif : c’était la seule bonne option dans cette position.' },
  best:       { label: 'Meilleur',    symbol: '★',  color: '#81b64c', hl: 'rgba(129,182,76,.58)',  text: 'est le meilleur coup',        why: 'C’est le choix optimal recommandé dans cette position.' },
  excellent:  { label: 'Excellent',   symbol: '',   color: '#81b64c', hl: 'rgba(129,182,76,.5)',   text: 'est un excellent coup',       why: 'Presque aussi fort que le meilleur coup : tes chances restent intactes.' },
  good:       { label: 'Bon',         symbol: '',   color: '#a3b87a', hl: 'rgba(163,184,122,.5)',  text: 'est un bon coup',             why: 'Un coup solide, même s’il existait une nuance un peu plus forte.' },
  book:       { label: 'Théorie',     symbol: '',   color: '#a88865', hl: 'rgba(168,136,101,.55)', text: 'est un coup théorique',       why: 'Un coup reconnu de la théorie d’ouverture.' },
  inaccuracy: { label: 'Imprécision', symbol: '?!', color: '#f7c631', hl: 'rgba(247,198,49,.6)',   text: 'est une imprécision',         why: 'Un coup imprécis qui cède une petite partie de ton avantage.' },
  mistake:    { label: 'Erreur',      symbol: '?',  color: '#ffa459', hl: 'rgba(255,164,89,.6)',   text: 'est une erreur',              why: 'Un coup qui affaiblit immédiatement ta position.' },
  miss:       { label: 'Raté',        symbol: '✕',  color: '#ff7769', hl: 'rgba(255,119,105,.6)',  text: 'est une occasion manquée',    why: 'Tu as manqué l’occasion de punir une erreur adverse.' },
  blunder:    { label: 'Gaffe',       symbol: '??', color: '#fa412d', hl: 'rgba(250,65,45,.62)',   text: 'est une gaffe',               why: 'Une faute grave qui concède du matériel ou la partie.' },
  forced:     { label: 'Forcé',       symbol: '',   color: '#8b968b', hl: 'rgba(139,150,139,.45)', text: 'est un coup forcé',           why: 'C’était le seul coup autorisé dans cette position.' }
};
// Ordre d'affichage du bilan : les coups brillants sont affichés tout en bas du tableau.
const CLASS_ORDER = ['great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const CLASS_LAST = 'brilliant';
const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function winChance(cp) {
  if (cp >= 90000) return 1;
  if (cp <= -90000) return 0;
  return 1 / (1 + Math.exp(-WIN_K * Math.max(-1000, Math.min(1000, cp))));
}
function moveAccuracy(winBefore, winAfter) {
  const raw = 103.1668 * Math.exp(-0.04354 * (winBefore * 100 - winAfter * 100)) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}
function materialDiff(chess, color) {
  let mine = 0, theirs = 0;
  for (const row of chess.board()) for (const square of row) if (square) { if (square.color === color) mine += PIECE_VALUE[square.type]; else theirs += PIECE_VALUE[square.type]; }
  return mine - theirs;
}
function captureSearch(chess, depth, alpha, beta) {
  const stand = materialDiff(chess, chess.turn());
  if (depth === 0) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const captures = chess.moves({ verbose: true }).filter(move => move.captured)
    .sort((a, b) => PIECE_VALUE[b.captured] - PIECE_VALUE[a.captured] || PIECE_VALUE[a.piece] - PIECE_VALUE[b.piece]);
  for (const move of captures) {
    chess.move(move);
    const score = -captureSearch(chess, depth - 1, -beta, -alpha);
    chess.undo();
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}
function isPieceSacrifice(fenBefore, san) {
  try {
    const chess = new Chess(fenBefore); const mover = chess.turn();
    const before = materialDiff(chess, mover);
    if (!chess.move(san) || chess.isGameOver()) return false;
    const after = -captureSearch(chess, 4, -100, 100);
    return after - before <= -2;
  } catch { return false; }
}
function parseInfoLine(line) {
  if (!line.startsWith('info ') || !line.includes(' pv ') || /\b(upperbound|lowerbound)\b/.test(line)) return null;
  const score = line.match(/\bscore (cp|mate) (-?\d+)/); if (!score) return null;
  const value = Number(score[2]);
  const pv = line.split(' pv ')[1].trim();
  return {
    depth: Number(line.match(/\bdepth (\d+)/)?.[1] || 0), multipv: Number(line.match(/\bmultipv (\d+)/)?.[1] || 1),
    score: score[1] === 'cp' ? value : Math.sign(value) * (MATE_CP - Math.abs(value)), mate: score[1] === 'mate' ? value : null,
    move: pv.split(/\s+/)[0], pv
  };
}
function uciToSan(fen, uci) {
  if (!uci || uci.length < 4) return '';
  try { const position = new Chess(fen); const move = { from: uci.slice(0, 2), to: uci.slice(2, 4) }; if (uci[4]) move.promotion = uci[4]; return position.move(move)?.san || uci; } catch { return uci; }
}
const whitePov = (result, fen) => (fen.split(' ')[1] === 'w' ? result.score : -result.score);
const round = (value, digits) => { const f = 10 ** digits; return Math.round(value * f) / f; };

function evaluateMove({ index, san, uci, fenBefore, fenAfter, before, after, legalCount, played, prevMove, prevLoss = 0, bookPly = 0 }) {
  const top = before.lines[0] || { move: null, score: before.score };
  const second = before.lines[1] || null;
  const bestScore = top.score;
  const isTop = !!top.move && uci === top.move;
  let moverAfter;
  if (isTop) moverAfter = bestScore;
  else if (second && uci === second.move) moverAfter = second.score;
  else moverAfter = -after.score;
  const wpBest = winChance(bestScore), wpAfter = winChance(moverAfter);
  const loss = Math.max(0, wpBest - wpAfter);
  const isSecondBest = !isTop && !!second && uci === second.move && loss <= 0.004;
  const alt = isTop ? second : top;
  const altWin = alt ? winChance(alt.score) : null;

  let key;
  if (index < bookPly) key = 'book';
  else if (legalCount === 1) key = 'forced';
  else if (isTop || isSecondBest) key = 'best';
  else if (loss <= 0.02) key = 'excellent';
  else if (loss <= 0.05) key = 'good';
  else if (loss <= 0.10) key = 'inaccuracy';
  else if (loss <= 0.20) key = 'mistake';
  else key = 'blunder';

  if (key === 'best' || key === 'excellent') {
    // Critères « à la Chess.com » : un vrai sacrifice matériel, meilleur (ou quasi seul bon) coup,
    // la position n'était pas déjà gagnante sans le sacrifice, et l'avantage obtenu est réel.
    const bestGap = altWin === null ? 1 : wpBest - altWin;
    const isSacrifice = (isTop || loss <= 0.005) && isPieceSacrifice(fenBefore, san);
    const alreadyWinning = altWin === null ? wpBest >= 0.85 : altWin >= 0.72;
    // Sacrifice gagnant classique (éval non décisive avant) ou sacrifice de mat forcé quand seule cette suite gagne.
    const winningEnough = wpBest < 0.97 || (wpAfter >= 0.97 && bestGap >= 0.12);
    if (isSacrifice && wpAfter >= 0.45 && winningEnough && !alreadyWinning && wpBest - wpAfter <= 0.06 && bestGap >= 0.06) key = 'brilliant';
    else if (key === 'best' && altWin !== null && bestGap >= 0.20 && wpBest > 0.10 && wpBest < 0.93 && !(prevMove?.captured && played && prevMove.to === played.to)) key = 'great';
  }
  if ((key === 'inaccuracy' || key === 'mistake') && prevLoss >= 0.10 && wpBest >= 0.65 && wpAfter < 0.62) key = 'miss';

  const moverIsWhite = fenBefore.split(' ')[1] === 'w';
  const ew = moverIsWhite ? -after.score : after.score;
  const afterMate = after.lines?.[0]?.mate ?? null;
  return {
    san, cls: key, loss: round(loss, 4), acc: round(moveAccuracy(wpBest, wpAfter), 1), wb: round(wpBest, 4), wa: round(wpAfter, 4),
    bestUci: top.move || '', bestSan: uciToSan(fenBefore, top.move), ew: Math.round(ew), mate: afterMate === null ? null : (moverIsWhite ? -afterMate : afterMate)
  };
}

function computeAccuracy(items, series, startColor = 'w') {
  const n = items.length; if (!n) return { w: null, b: null };
  const windowSize = Math.max(2, Math.min(8, Math.floor(n / 10)));
  const bySide = { w: { acc: [], weight: [] }, b: { acc: [], weight: [] } };
  const mean = list => list.reduce((a, b) => a + b, 0) / (list.length || 1);
  for (let j = 0; j < n; j++) {
    const start = Math.max(0, j - (windowSize - 2));
    const slice = series.slice(start, start + windowSize);
    const avg = mean(slice); const deviation = Math.sqrt(mean(slice.map(v => (v - avg) ** 2)));
    const side = (startColor === 'w') === (j % 2 === 0) ? 'w' : 'b';
    bySide[side].acc.push(items[j].acc); bySide[side].weight.push(Math.max(0.5, Math.min(12, deviation)));
  }
  const finish = ({ acc, weight }) => {
    if (!acc.length) return null;
    const weighted = acc.reduce((sum, a, i) => sum + a * weight[i], 0) / weight.reduce((a, b) => a + b, 0);
    const harmonic = acc.length / acc.reduce((sum, a) => sum + 1 / Math.max(a, 0.1), 0);
    return round((weighted + harmonic) / 2, 1);
  };
  return { w: finish(bySide.w), b: finish(bySide.b) };
}
function classCounts(items, startColor = 'w') {
  const blank = () => Object.fromEntries(Object.keys(CLASSES).map(key => [key, 0]));
  const counts = { w: blank(), b: blank() };
  items.forEach((item, index) => { if (item?.cls) counts[(startColor === 'w') === (index % 2 === 0) ? 'w' : 'b'][item.cls]++; });
  return counts;
}
function buildSeries(items, startEw) {
  const series = [winChance(startEw ?? 0) * 100];
  for (const item of items) { if (!item) break; series.push(winChance(item.ew) * 100); }
  return series;
}
function formatEval(ew, mate) {
  if (mate !== null && mate !== undefined) return `${mate < 0 ? '-' : ''}#${Math.abs(mate)}`;
  if (ew === null || ew === undefined) return '—';
  if (Math.abs(ew) >= 90000) return ew > 0 ? '1-0' : '0-1';
  const value = (ew / 100).toFixed(1); return `${ew > 0 ? '+' : ''}${value}`;
}

// ---------------- Moteur d'analyse interne ----------------
class AnalysisCancelled extends Error {}
class UciEngine {
  constructor(worker, label) { this.worker = worker; this.label = label; this.busy = false; this.aborted = false; this.onLine = null; worker.onmessage = event => { if (typeof event.data === 'string') this.onLine?.(event.data); }; }
  send(command) { this.worker.postMessage(command); }
  abort() { this.aborted = true; this.send('stop'); }
  search(fen, depth, moveTime) {
    return new Promise((resolve, reject) => {
      const lines = new Map(); let settled = false; this.aborted = false;
      const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); this.onLine = null; fn(value); };
      const timer = setTimeout(() => { this.send('stop'); setTimeout(() => finish(reject, new Error('Délai d’analyse dépassé.')), 3000); }, moveTime + 12000);
      this.onLine = line => {
        if (line.startsWith('info ')) { const info = parseInfoLine(line); if (info && info.depth >= (lines.get(info.multipv)?.depth || 0)) lines.set(info.multipv, info); return; }
        if (line.startsWith('bestmove')) {
          const ordered = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, value]) => value);
          if (!ordered.length) return finish(reject, new Error('Aucune évaluation disponible.'));
          finish(resolve, { lines: ordered.map(l => ({ move: l.move, score: l.score, mate: l.mate })), score: ordered[0].score, depth: ordered[0].depth, aborted: this.aborted });
        }
      };
      this.send(`position fen ${fen}`);
      this.send(`go depth ${depth} movetime ${moveTime}`);
    });
  }
}
const SF16 = 'vendor/stockfish16/stockfish-nnue-16-single.js';
// Stockfish 18 Lite est prioritaire (version locale de la génération utilisée par Chess.com) ;
// les moteurs 19 Lite et 16 NNUE restent disponibles en secours si le CDN est indisponible.
const ENGINE_CANDIDATES = [
  { label: 'Stockfish 18 Lite', kind: 'blob', js: 'https://cdn.jsdelivr.net/npm/stockfish@18.0.8/bin/stockfish-18-lite-single.js', wasm: 'https://cdn.jsdelivr.net/npm/stockfish@18.0.8/bin/stockfish-18-lite-single.wasm', pool: true, maxPool: 4, initTimeout: 30000, hash: 16 },
  { label: 'Stockfish 19 Lite (local secours rapide)', kind: 'local', js: 'vendor/stockfish/stockfish-19-lite-single.js', pool: true, maxPool: 4, initTimeout: 20000, hash: 16, fallback: true },
  { label: 'Stockfish 16 NNUE', kind: 'local', js: SF16, pool: true, nnue: true, maxPool: 3, initTimeout: 120000, hash: 32, fallback: true },
  { label: 'Stockfish 19 Lite (cloud)', kind: 'blob', js: 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.js', wasm: 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm', pool: true, maxPool: 4, initTimeout: 30000, hash: 16, fallback: true },
  { label: 'Stockfish 19 (ASM)', kind: 'blob', js: 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-asm.js', pool: false, initTimeout: 30000, hash: 16, fallback: true },
  { label: 'Stockfish 10 (secours)', kind: 'legacy', js: 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js', pool: false, initTimeout: 30000, hash: 16, fallback: true }
];
async function spawnEngine(candidate) {
  let worker, blobUrl = null;
  if (candidate.kind === 'local') worker = new Worker(new URL(candidate.js, document.baseURI));
  else if (candidate.kind === 'legacy') {
    const response = await fetch(candidate.js, { cache: 'force-cache' }); if (!response.ok) throw new Error(`HTTP ${response.status}`);
    blobUrl = URL.createObjectURL(new Blob([await response.text()], { type: 'text/javascript' })); worker = new Worker(blobUrl);
  } else {
    blobUrl = URL.createObjectURL(new Blob([`importScripts(${JSON.stringify(candidate.js)});`], { type: 'text/javascript' }));
    worker = new Worker(candidate.wasm ? `${blobUrl}#${encodeURIComponent(candidate.wasm)}` : blobUrl);
  }
  const engine = new UciEngine(worker, candidate.label);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('initialisation trop longue')), candidate.initTimeout || 15000);
      worker.onerror = event => { clearTimeout(timer); reject(new Error(event.message || 'erreur interne')); };
      let nnueOn = false, warmed = false;
      engine.onLine = line => {
        if (line.includes('uciok')) {
          if (candidate.nnue) engine.send('setoption name Use NNUE value true');
          engine.send('setoption name MultiPV value 2'); engine.send(`setoption name Hash value ${candidate.hash || 16}`); engine.send('isready');
        } else if (line.includes('readyok') && !warmed) {
          // Stockfish 16 ne lit son réseau NNUE qu'à la première recherche : on la lance ici (profondeur 1)
          // pour que le réseau soit chargé et vérifié avant la première vraie analyse.
          if (candidate.nnue) { warmed = true; engine.send('position startpos'); engine.send('go depth 1'); }
          else { clearTimeout(timer); engine.onLine = null; resolve(); }
        } else if (candidate.nnue && /NNUE evaluation enabled/i.test(line)) nnueOn = true;
        else if (candidate.nnue && /classical evaluation enabled|network file was not loaded|not loaded successfully/i.test(line)) nnueOn = false;
        else if (candidate.nnue && line.startsWith('bestmove')) {
          clearTimeout(timer); engine.onLine = null;
          if (nnueOn) { engine.send('ucinewgame'); resolve(); } else reject(new Error('réseau NNUE non chargé'));
        }
      };
      engine.send('uci');
    });
  } catch (error) { try { worker.terminate(); } catch {} if (blobUrl) URL.revokeObjectURL(blobUrl); throw error; }
  worker.onerror = null;
  return engine;
}
function poolTarget(candidate) { return candidate.pool ? Math.max(1, Math.min(candidate.maxPool || 4, (navigator.hardwareConcurrency || 2) - 1)) : 1; }
function releaseEngine(engine) {
  const pool = state.pool; engine.busy = false;
  const next = pool.waiters.shift(); if (next) { engine.busy = true; next(engine); }
}
function acquireEngine() {
  const pool = state.pool; const free = pool.engines.find(engine => !engine.busy);
  if (free) { free.busy = true; return Promise.resolve(free); }
  return new Promise(resolve => pool.waiters.push(resolve));
}
function ensureEngine() {
  if (state.pool?.engines.length) return Promise.resolve(state.pool);
  return state.enginePromise ||= (async () => {
    for (const candidate of ENGINE_CANDIDATES) {
      try {
        setEngineStatus(candidate.nnue ? 'Chargement de Stockfish 16 NNUE (40 Mo, une seule fois)…' : `Démarrage · ${candidate.label}…`, true);
        const first = await spawnEngine(candidate);
        state.pool = { engines: [first], waiters: [], candidate, target: poolTarget(candidate) };
        state.engineLabel = candidate.label; setEngineStatus(`${candidate.label} · prêt`, false);
        if (candidate.fallback) console.warn('Stockfish 16 NNUE indisponible : moteur de secours utilisé (', candidate.label, ')');
        (async () => { for (let i = 1; i < state.pool.target; i++) { try { const extra = await spawnEngine(candidate); extra.busy = true; state.pool.engines.push(extra); releaseEngine(extra); } catch { break; } } })();
        return state.pool;
      } catch (error) { console.warn('Moteur de secours :', candidate.label, error); }
    }
    state.enginePromise = null;
    setEngineStatus('Moteur indisponible', false);
    throw new Error('Le coach d’analyse n’a pas pu démarrer.');
  })();
}
function setEngineStatus(text, running, progress = null) {
  const status = $('#engine-status'); if (status) status.textContent = text;
  $('#engine-indicator')?.classList.toggle('running', !!running);
  const bar = $('#analysis-progress');
  if (bar) { bar.classList.toggle('hidden', progress === null); const fill = bar.firstElementChild; if (fill && progress !== null) fill.style.width = `${Math.round(progress * 100)}%`; }
}
function cancelAnalysis() {
  state.analysisRun++;
  state.branchRun++;
  if (state.engineBusy) {
    state.engineBusy = false;
    state.pool?.engines.forEach(engine => { if (engine.busy) engine.abort(); });
    setEngineStatus(state.engineLabel ? `${state.engineLabel} · prêt` : 'Coach d’analyse · prêt', false, null);
  }
}

const REVIEW_CACHE_DB = 'chessanalyx-analysis-cache-v2';
let reviewCacheDbPromise;
function openReviewCache() {
  return new Promise(resolve => {
    if (!('indexedDB' in window)) return resolve(null);
    const request = indexedDB.open(REVIEW_CACHE_DB, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('positions')) request.result.createObjectStore('positions', { keyPath: 'key' }); };
    request.onsuccess = () => resolve(request.result); request.onerror = () => resolve(null);
  });
}
async function readPositionCache(key) {
  if (state.analysisCache.has(key)) return state.analysisCache.get(key);
  try {
    reviewCacheDbPromise ||= openReviewCache(); const cache = await reviewCacheDbPromise; if (!cache) return null;
    const value = await new Promise((resolve, reject) => { const req = cache.transaction('positions', 'readonly').objectStore('positions').get(key); req.onsuccess = () => resolve(req.result?.value || null); req.onerror = () => reject(req.error); });
    if (value) state.analysisCache.set(key, value); return value;
  } catch { return null; }
}
async function writePositionCache(key, value) {
  state.analysisCache.set(key, value);
  try {
    reviewCacheDbPromise ||= openReviewCache(); const cache = await reviewCacheDbPromise; if (!cache) return;
    await new Promise(resolve => { const req = cache.transaction('positions', 'readwrite').objectStore('positions').put({ key, value, savedAt: Date.now() }); req.onsuccess = req.onerror = () => resolve(); });
  } catch {}
}
// Temps de recherche plafonné pour accélérer les bilans longs ; les positions déjà calculées sont mises en cache localement.
const moveTimeFor = depth => Math.min(1200, 250 + depth * 35);
async function searchPosition(fen, depth, run, isBranch = false) {
  const key = `d${depth}:${fen.split(' ').slice(0, 4).join(' ')}`;
  const cached = await readPositionCache(key); if (cached) return cached;
  const engine = await acquireEngine();
  try {
    if (!isBranch && run !== state.analysisRun) throw new AnalysisCancelled();
    if (isBranch && run !== state.branchRun) throw new AnalysisCancelled();
    const result = await engine.search(fen, depth, moveTimeFor(depth));
    if (result.aborted) throw new AnalysisCancelled();
    void writePositionCache(key, result);
    return result;
  } finally { releaseEngine(engine); }
}
function terminalResult(chess) { return { score: chess.isCheckmate() ? -MATE_CP : 0, lines: [], depth: 0, terminal: true }; }

function recomputeDerived() {
  const items = state.analysis.filter(Boolean);
  state.series = buildSeries(state.analysis, state.startEw);
  state.accuracy = items.length ? computeAccuracy(items, state.series, state.startColor) : null;
}
let refreshQueued = false;
function queueRefresh() { if (refreshQueued) return; refreshQueued = true; requestAnimationFrame(() => { refreshQueued = false; refreshView({ summary: true }); }); }

async function analyseCurrentGame() {
  const game = state.currentGame; if (!game || state.engineBusy) return;
  const run = ++state.analysisRun;
  const cancelled = () => run !== state.analysisRun || state.currentGame !== game;
  const button = $('#start-analysis');
  state.engineBusy = true; button.disabled = true; button.textContent = 'Analyse…';
  setEngineStatus('Démarrage du coach…', true, 0);
  try {
    const pool = await ensureEngine(); if (cancelled()) return;
    const depth = Math.max(8, Math.min(20, Number(state.settings.analysisDepth) || 14));
    const moves = state.verboseMoves; const n = moves.length;
    const replay = state.startFen ? new Chess(state.startFen) : new Chess();
    const fens = [replay.fen()], legal = [], played = [], terminals = [replay.isGameOver() ? terminalResult(replay) : null];
    for (let i = 0; i < n; i++) {
      legal.push(replay.moves().length);
      const move = replay.move(moves[i].san);
      if (!move) throw new Error(`Coup ${i + 1} illisible.`);
      played.push(move); fens.push(replay.fen()); terminals.push(replay.isGameOver() ? terminalResult(replay) : null);
    }
    state.analysis = new Array(n).fill(null); state.series = []; state.accuracy = null; state.startEw = undefined;
    if (!state.branch) state.ply = 0;
    refreshView({ summary: true, list: true });
    const results = new Array(n + 1); const items = []; let built = 0, done = 0;
    const build = () => {
      if (results[0] && state.startEw === undefined) state.startEw = whitePov(results[0], fens[0]);
      while (built < n && results[built] && results[built + 1]) {
        const i = built, move = played[i], uci = move.from + move.to + (move.promotion || '');
        items[i] = evaluateMove({ index: i, san: move.san, uci, fenBefore: fens[i], fenAfter: fens[i + 1], before: results[i], after: results[i + 1], legalCount: legal[i], played: move, prevMove: played[i - 1], prevLoss: items[i - 1]?.loss || 0, bookPly: state.bookPly });
        state.analysis[i] = items[i]; built++;
      }
    };
    const order = [...Array(n + 1).keys()];
    await mapWithConcurrency(order, Math.max(1, pool.target), async index => {
      if (cancelled()) throw new AnalysisCancelled();
      results[index] = terminals[index] || await searchPosition(fens[index], depth, run);
      done++; build();
      if (!cancelled()) { recomputeDerived(); setEngineStatus(`Analyse… ${done}/${n + 1} positions`, true, done / (n + 1)); queueRefresh(); }
    });
    if (cancelled()) return;
    build(); recomputeDerived();
    const payload = {
      analysis: items, analysisVersion: REVIEW_VERSION, analysisDepth: depth,
      analysisEngine: state.engineLabel, reviewed: true, analysed: true,
      evalStart: Math.round(state.startEw ?? 0), accuracy: state.accuracy, reviewedAt: Date.now()
    };
    const wasReviewed = !!game.reviewed;
    Object.assign(game, payload);
    const key = state.activeChessAccountKey; const isPgn = game.source === 'pgn';
    if (!wasReviewed && !isPgn) bucket(key).totals = totalsFromGames(bucket(key).games);
    if (!isPgn) {
    void writeLocalGames(accountUsername(key), [game]);
    setDoc(doc(gamesRef(), game.id), { ...payload, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {
      toastOnce('Bilan affiché, synchronisation cloud en attente.');
    });
    }
    refreshView({ summary: true, list: true });
    paintIfActive(key);
    toast('Bilan complet prêt.');
  } catch (error) {
    if (error instanceof AnalysisCancelled) return;
    console.error(error); setEngineStatus('Coach indisponible', false, null); toast(error.message || 'Analyse impossible.', 'error');
  } finally {
    if (run === state.analysisRun) {
      state.engineBusy = false; button.disabled = !state.verboseMoves.length;
      button.textContent = state.currentGame?.reviewed && state.currentGame.analysisVersion === REVIEW_VERSION ? 'Ré-analyser' : 'Lancer le bilan';
      setEngineStatus(state.engineLabel ? `${state.engineLabel} · prêt` : 'Coach d’analyse · prêt', false, null);
    }
  }
}
$('#start-analysis').addEventListener('click', analyseCurrentGame);

// ---------------- Échiquier interactif, variantes & bilan en direct ----------------
function resetAnalysisView({ goToLibrary = false, keepPage = false } = {}) {
  cancelAnalysis();
  Object.assign(state, {
    currentGame: null, currentChess: null, verboseMoves: [], analysis: [], series: [], accuracy: null,
    ply: 0, startEw: undefined, branch: null, selectedSquare: null, legalTargets: [],
    retryMode: null, pendingPromotion: null, userMarks: new Set(), userArrows: []
  });
  const board = $('#chessboard');
  if (board) board.innerHTML = `<div class="board-placeholder"><img src="${pieceSrc('w', 'n')}" alt="" /><span>Charge une partie pour afficher l'échiquier</span></div>`;
  const list = $('#move-list'); if (list) list.innerHTML = '<div class="empty-state compact"><div class="empty-icon"><i class="fa-solid fa-chess-knight"></i></div><strong>En attente d\'une partie</strong><p>Les coups et tes variantes apparaîtront ici.</p></div>';
  const summaryEl = $('#game-summary-content'); if (summaryEl) summaryEl.innerHTML = '<div class="summary-empty">Le bilan apparaîtra ici dès que l\'analyse de la partie sera lancée.</div>';
  $('#coach-box')?.classList.add('hidden');
  $('#branch-controls')?.classList.add('hidden');
  $('#promotion-modal')?.classList.add('hidden');
  const subtitle = $('#analysis-subtitle'); if (subtitle) subtitle.textContent = 'Sélectionne une partie dans ta bibliothèque pour démarrer.';
  const start = $('#start-analysis'); if (start) { start.disabled = true; start.textContent = 'Lancer le bilan'; }
  setEngineStatus(state.engineLabel ? `${state.engineLabel} · prêt` : 'Coach d’analyse · prêt', false, null);
  if (goToLibrary && !keepPage && $('#page-analysis')?.classList.contains('active')) navigate('games');
}

function savedAnalysisFor(game, moves) {
  if (game.analysisVersion !== REVIEW_VERSION || !Array.isArray(game.analysis) || game.analysis.length !== moves.length) return null;
  return game.analysis.every((item, i) => item && item.san === moves[i].san) ? game.analysis : null;
}

function openGame(id) {
  const game = state.pgnGames?.get(id) || state.games.find(g => g.id === id); if (!game) return;
  if (!game.pgn || game.reviewable === false) return toast('Cette archive contient le résultat mais pas la liste des coups.', 'error');
  const chess = parseGamePgn(game.pgn);
  if (!chess) return toast('Impossible de reconstruire les coups de cette partie.', 'error');

  cancelAnalysis();
  state.currentGame = game;
  state.currentChess = chess;
  state.verboseMoves = chess.history({ verbose: true });
  state.ply = 0;
  state.branch = null;
  state.selectedSquare = null;
  state.legalTargets = [];
  state.retryMode = null;
  state.pendingPromotion = null;
  state.userMarks = new Set();
  state.userArrows = [];

  const fenHeader = String(game.pgn).match(/^\[FEN\s+"([^"]+)"\]/mi);
  state.startFen = fenHeader?.[1] || null;
  state.startColor = state.startFen?.split(/\s+/)[1] === 'b' ? 'b' : 'w';
  state.bookPly = Number.isFinite(game.bookPly) && game.bookPly > 0 ? game.bookPly : openingFromUrl(ecoUrlOf(game)).bookPly;
  const saved = savedAnalysisFor(game, state.verboseMoves);
  state.analysis = state.verboseMoves.map((_, i) => saved?.[i] ?? null);
  state.startEw = saved ? (game.evalStart ?? 0) : undefined;
  recomputeDerived();

  // Orientation automatique vers le joueur connecté (Blancs en bas si Blancs, Noirs en bas si Noirs)
  const username = (activeChessAccount()?.username || '').toLowerCase();
  const isPlayerBlack = !!(username && (game.black || '').toLowerCase() === username);
  state.flipped = !!(state.settings.autoOrientation && isPlayerBlack);

  $('#analysis-subtitle').textContent = `${game.white} contre ${game.black} · ${safeDate(game.date)} · ${formatTimeControl(game.timeControl)}`;
  $('#board-white').textContent = game.white;
  $('#board-black').textContent = game.black;
  $('#board-white-rating').textContent = game.whiteElo ? `${game.whiteElo} Elo` : '—';
  $('#board-black-rating').textContent = game.blackElo ? `${game.blackElo} Elo` : '—';
  $('#board-result').textContent = game.result || '—';
  $('#board-opening').textContent = displayOpening(game) || 'Ouverture non renseignée';
  $('#move-total').textContent = `${Math.ceil(state.verboseMoves.length / 2)} coups · ${state.verboseMoves.length} demi-coups`;
  navigate('analysis');
  refreshView({ summary: true, list: true });
  $('#start-analysis').disabled = !state.verboseMoves.length;
  $('#start-analysis').textContent = saved ? 'Ré-analyser' : 'Préparer le bilan';
  // Le bilan démarre sans action supplémentaire pour les utilisateurs peu habitués.
  if (!saved && state.verboseMoves.length) {
    setEngineStatus('Préparation automatique du bilan…', true, 0);
    requestAnimationFrame(() => { if (state.currentGame === game && !state.engineBusy) void analyseCurrentGame(); });
  }
}

function positionAt(ply) {
  const chess = state.startFen ? new Chess(state.startFen) : new Chess();
  for (let i = 0; i < ply; i++) chess.move(state.verboseMoves[i].san);
  return chess;
}
function activePosition() {
  if (!state.branch) return positionAt(state.ply);
  const chess = new Chess(state.branch.baseFen);
  for (let i = 0; i < state.branch.ply; i++) chess.move(state.branch.moves[i].san);
  return chess;
}
function currentItem() {
  if (state.branch) return state.branch.ply > 0 ? state.branch.analysis[state.branch.ply - 1] || null : itemAt(state.branch.basePly);
  return itemAt(state.ply);
}
const itemAt = ply => (ply > 0 ? state.analysis[ply - 1] : null);

function squareCenter(square) {
  const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1;
  return { x: (state.flipped ? 7 - file : file) * 100 + 50, y: (state.flipped ? rank : 7 - rank) * 100 + 50 };
}

function drawSvgArrow(svg, ns, fromSq, toSq, { color = '#81b64c', dashed = false, opacity = 0.9 } = {}) {
  const from = squareCenter(fromSq), to = squareCenter(toSq);
  const dx = to.x - from.x, dy = to.y - from.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
  const head = 44, endX = to.x - ux * 12, endY = to.y - uy * 12, baseX = endX - ux * head, baseY = endY - uy * head;
  const line = document.createElementNS(ns, 'line');
  const attrs = { x1: from.x, y1: from.y, x2: baseX, y2: baseY, stroke: color, 'stroke-width': 16, 'stroke-linecap': 'round', opacity };
  if (dashed) attrs['stroke-dasharray'] = '20 14';
  for (const [k, v] of Object.entries(attrs)) line.setAttribute(k, v);
  const arrow = document.createElementNS(ns, 'polygon');
  arrow.setAttribute('points', `${endX},${endY} ${baseX - uy * 25},${baseY + ux * 25} ${baseX + uy * 25},${baseY - ux * 25}`);
  arrow.setAttribute('fill', color);
  arrow.setAttribute('opacity', opacity);
  svg.append(line, arrow);
}

function appendBoardArrows(boardEl) {
  if (document.body.dataset.liveHumanGame === '1') return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'board-arrows');
  svg.setAttribute('viewBox', '0 0 800 800');
  svg.setAttribute('aria-hidden', 'true');

  // 1) Flèche du coup qu'il fallait jouer (vert) si le coup joué n'était pas optimal
  const item = currentItem();
  if (item?.bestUci && (state.branch || !['best', 'brilliant', 'great', 'book', 'forced', 'excellent'].includes(item.cls))) {
    drawSvgArrow(svg, ns, item.bestUci.slice(0, 2), item.bestUci.slice(2, 4), { color: '#81b64c', opacity: 0.92 });
  }
  // 2) Flèche du coup à jouer depuis la position actuelle (bleu) ou variante explorée
  if (state.branch && state.branch.ply > 0) {
    const bMove = state.branch.moves[state.branch.ply - 1];
    if (bMove) drawSvgArrow(svg, ns, bMove.from, bMove.to, { color: '#38bdf8', dashed: true, opacity: 0.85 });
  } else if (state.retryMode?.hintArrow) {
    drawSvgArrow(svg, ns, state.retryMode.hintArrow.from, state.retryMode.hintArrow.to, { color: '#38bdf8', dashed: true, opacity: 0.85 });
  } else if (!state.branch && state.ply < state.verboseMoves.length) {
    const nextItem = state.analysis[state.ply];
    if (nextItem?.bestUci && nextItem.bestUci.length >= 4) {
      drawSvgArrow(svg, ns, nextItem.bestUci.slice(0, 2), nextItem.bestUci.slice(2, 4), { color: '#38bdf8', opacity: 0.88 });
    }
  }
  // 3) Flèches personnalisées dessinées au clic droit (ambre en pointillés)
  for (const a of state.userArrows) {
    drawSvgArrow(svg, ns, a.from, a.to, { color: '#f59e0b', dashed: true, opacity: 0.88 });
  }
  boardEl.append(svg);
}

function renderBoard() {
  const liveBoard = $('#chessboard'); if (!state.currentChess) return;
  const boardEl = liveBoard.cloneNode(false); // construit hors écran, puis seules les différences sont appliquées
  const chess = activePosition();
  const board = chess.board();
  const files = state.flipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = state.flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];

  const last = state.branch
    ? (state.branch.ply > 0 ? state.branch.moves[state.branch.ply - 1] : state.verboseMoves[state.branch.basePly - 1])
    : (state.ply ? state.verboseMoves[state.ply - 1] : null);
  const item = currentItem();
  const meta = item?.cls ? CLASSES[item.cls] : null;
  const legalDestMap = new Map();
  if (state.selectedSquare) {
    for (const m of state.legalTargets) legalDestMap.set(m.to, m);
  }

  boardEl.innerHTML = '';
  let badgeAt = null;
  ranks.forEach((rank, rowIndex) => files.forEach((file, colIndex) => {
    const col = file.charCodeAt(0) - 97;
    const piece = board[8 - rank][col];
    // Coloration échiquéenne officielle : a1 = foncée (verte), h1 = claire, a8 = claire, h8 = foncée (verte)
    const isDark = (rank + col) % 2 !== 0;
    const square = document.createElement('div');
    square.className = `board-square playable ${isDark ? 'dark' : ''}`;
    const name = `${file}${rank}`;
    square.dataset.square = name;

    if (state.selectedSquare === name) square.classList.add('selected');
    if (state.retryMode?.hintSquare === name) square.classList.add('retry-hint');
    if (state.userMarks.has(name)) square.classList.add('user-mark');
    if (last && (last.from === name || last.to === name)) {
      square.classList.add('last-move');
      if (meta) { square.classList.add('has-class'); square.style.setProperty('--hl', meta.hl); }
    }
    if (last && last.to === name) badgeAt = { row: rowIndex, col: colIndex };

    if (piece) {
      const image = document.createElement('img');
      image.className = 'piece-image';
      image.draggable = true;
      image.src = pieceSrc(piece.color, piece.type);
      image.alt = `${piece.color === 'w' ? 'Blanche' : 'Noire'} ${({ k: 'roi', q: 'dame', r: 'tour', b: 'fou', n: 'cavalier', p: 'pion' })[piece.type]}`;
      square.append(image);
    }

    // Points / anneaux de coups légaux selon le paramètre utilisateur
    if (state.settings.showLegalMoves && legalDestMap.has(name)) {
      const indicator = document.createElement('span');
      indicator.className = piece ? 'legal-capture' : 'legal-dot';
      square.append(indicator);
    }

    if (state.flipped ? file === 'h' : file === 'a') {
      const coord = document.createElement('span'); coord.className = 'coord'; coord.textContent = rank; square.append(coord);
    }
    if (state.flipped ? rank === 8 : rank === 1) {
      const coord = document.createElement('span'); coord.className = 'coord coord-file'; coord.textContent = file; square.append(coord);
    }
    boardEl.append(square);
  }));

  if (badgeAt && item?.cls && item.cls !== 'forced') {
    const badge = document.createElement('img');
    badge.className = 'board-move-badge';
    badge.src = `images/move-badges/${item.cls}.svg`;
    badge.alt = meta.label;
    badge.title = `${meta.label}${meta.symbol ? ` ${meta.symbol}` : ''}`;
    badge.style.left = `${(badgeAt.col + 1) * 12.5 - 5.6}%`;
    badge.style.top = `${badgeAt.row * 12.5 + 0.2}%`;
    boardEl.append(badge);
  }
  appendBoardArrows(boardEl);
  patchDom(liveBoard, boardEl);

  if (state.branch) {
    const m = state.branch.moves[state.branch.ply - 1];
    $('#move-counter').textContent = m ? `Variante · ${m.san}` : 'Début de variante';
  } else {
    $('#move-counter').textContent = state.ply ? `${Math.ceil(state.ply / 2)}${state.ply % 2 ? '…' : '.'} ${state.verboseMoves[state.ply - 1]?.san || ''}` : 'Position initiale';
  }

  renderBranchControls();
  renderEvalBar();
}

function renderBranchControls() {
  const bar = $('#branch-controls');
  if (!bar) return;
  bar.classList.toggle('hidden', !state.branch);
  if (state.branch) {
    const count = state.branch.moves.length;
    $('#branch-status-text').textContent = `Variante libre (${state.branch.ply}/${count} coup${count > 1 ? 's' : ''})`;
  }
  const replyBtn = $('#toggle-engine-reply');
  const playBtn = $('#toggle-engine-play');
  if (replyBtn) replyBtn.innerHTML = `<i class="fa-solid fa-robot"></i> Réponse auto : ${state.engineReply ? 'On' : 'Off'}`;
  if (playBtn) playBtn.innerHTML = `<i class="fa-solid fa-robot"></i> Mode duel : ${state.engineReply ? 'On' : 'Off'}`;
}

function renderEvalBar() {
  const bar = $('#eval-bar'); if (!bar) return;
  const item = currentItem();
  const ew = state.branch
    ? (state.branch.ply > 0 ? item?.ew : (itemAt(state.branch.basePly)?.ew ?? state.startEw))
    : (state.ply ? item?.ew : state.startEw);
  const mate = (state.branch ? state.branch.ply > 0 : state.ply > 0) ? item?.mate : null;
  const known = ew !== undefined && ew !== null;
  const white = known ? winChance(ew) * 100 : 50;
  bar.classList.toggle('flipped', state.flipped);
  const fill = $('#eval-fill'); if (fill) fill.style.height = `${known ? Math.max(2, Math.min(98, white)) : 50}%`;
  const label = $('#eval-bar-label'); label.textContent = known ? formatEval(ew, mate) : '—';
  const whiteLeads = !known || ew >= 0; const atBottom = whiteLeads !== state.flipped;
  bar.classList.toggle('label-bottom', atBottom); label.classList.toggle('on-light', whiteLeads);
}

// ---------------- Interaction pièces (Clic + Glisser-Déposer + Promotion + Flèches) ----------------
function selectSquare(sq) {
  const chess = activePosition();
  const moves = chess.moves({ square: sq, verbose: true });
  if (!moves.length) {
    state.selectedSquare = null;
    state.legalTargets = [];
    renderBoard();
    return false;
  }
  state.selectedSquare = sq;
  state.legalTargets = moves;
  renderBoard();
  return true;
}

function showPromotionPicker(from, to, color) {
  const modal = $('#promotion-modal'); if (!modal) return;
  state.pendingPromotion = { from, to };
  const pieces = [['q', 'Dame'], ['r', 'Tour'], ['b', 'Fou'], ['n', 'Cavalier']];
  modal.innerHTML = pieces.map(([p, label]) => `<button type="button" class="promotion-choice" data-promo="${p}" title="Promouvoir en ${label}"><img src="${pieceSrc(color, p)}" alt="${label}"></button>`).join('');
  modal.classList.remove('hidden');
}
$('#promotion-modal')?.addEventListener('click', event => {
  const btn = event.target.closest('[data-promo]');
  if (!btn || !state.pendingPromotion) return;
  const { from, to } = state.pendingPromotion;
  state.pendingPromotion = null;
  $('#promotion-modal').classList.add('hidden');
  void tryUserMove(from, to, btn.dataset.promo);
});

async function tryUserMove(from, to, promotion = null) {
  if (!state.currentChess) return false;
  const chess = activePosition();
  const legal = chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!legal.length) return false;

  if (legal.some(m => m.promotion) && !promotion) {
    showPromotionPicker(from, to, chess.turn());
    return true;
  }

  const fenBefore = chess.fen();
  const legalCount = chess.moves().length;
  const played = chess.move({ from, to, promotion: promotion || undefined });
  if (!played) return false;
  const fenAfter = chess.fen();

  state.selectedSquare = null;
  state.legalTargets = [];
  state.userArrows = [];
  state.userMarks.clear();

  // Mode « Rejouer ce coup » : retour immédiat si l'utilisateur joue exactement la même gaffe
  if (state.retryMode && !state.branch && state.ply === state.retryMode.targetPly - 1) {
    const realMove = state.verboseMoves[state.ply];
    if (realMove && realMove.from === from && realMove.to === to && (!realMove.promotion || realMove.promotion === played.promotion)) {
      toast('C’est le coup joué dans la partie — essaie d’en trouver un meilleur !', 'error');
      renderBoard();
      return false;
    }
    state.retryMode = null;
  }

  // Si on est sur la ligne principale et que l'utilisateur joue exactement le coup de la partie, on avance simplement
  if (!state.branch && state.ply < state.verboseMoves.length) {
    const nextMain = state.verboseMoves[state.ply];
    if (nextMain.from === from && nextMain.to === to && (!nextMain.promotion || nextMain.promotion === played.promotion)) {
      goToPly(state.ply + 1);
      return true;
    }
  }

  // Entrée ou poursuite de variante libre (et continuation du bilan en direct)
  if (!state.branch) {
    const baseChess = positionAt(state.ply);
    state.branch = {
      basePly: state.ply,
      baseFen: baseChess.fen(),
      moves: [],
      ply: 0,
      analysis: [],
      evals: [],
      startEw: itemAt(state.ply)?.ew ?? state.startEw ?? 0
    };
  }
  if (state.branch.ply < state.branch.moves.length) {
    state.branch.moves = state.branch.moves.slice(0, state.branch.ply);
    state.branch.analysis = state.branch.analysis.slice(0, state.branch.ply);
  }
  const branchIndex = state.branch.moves.length;
  state.branch.moves.push(played);
  state.branch.ply = state.branch.moves.length;

  playMoveSound(soundForMove(played));
  if (chess.isGameOver()) playMoveSound('end');

  refreshView({ summary: false, list: true });

  // Évaluation tactique immédiate du coup exploré pour continuer le bilan en direct
  await evaluateBranchMove(branchIndex, { fenBefore, fenAfter, played, legalCount });

  // Réponse automatique du coach si activée
  if (state.engineReply && state.branch && !chess.isGameOver()) {
    const evalAfter = state.branch.evals?.[branchIndex];
    const replyUci = evalAfter?.lines?.[0]?.move;
    if (replyUci && replyUci.length >= 4) {
      await sleep(320);
      if (state.branch && state.branch.ply === branchIndex + 1) {
        await tryUserMove(replyUci.slice(0, 2), replyUci.slice(2, 4), replyUci[4] || null);
      }
    }
  }
  return true;
}

async function evaluateBranchMove(branchIndex, { fenBefore, fenAfter, played, legalCount }) {
  const b = state.branch;
  if (!b) return;
  const run = ++state.branchRun;
  try {
    await ensureEngine();
    if (run !== state.branchRun || state.branch !== b) return;
    const depth = Math.min(14, Math.max(10, Number(state.settings.analysisDepth) || 12));
    const cBefore = new Chess(fenBefore);
    const cAfter = new Chess(fenAfter);
    const [before, after] = await Promise.all([
      cBefore.isGameOver() ? terminalResult(cBefore) : searchPosition(fenBefore, depth, run, true),
      cAfter.isGameOver() ? terminalResult(cAfter) : searchPosition(fenAfter, depth, run, true)
    ]);
    if (run !== state.branchRun || state.branch !== b) return;
    const uci = played.from + played.to + (played.promotion || '');
    const prevMove = branchIndex > 0 ? b.moves[branchIndex - 1] : state.verboseMoves[b.basePly - 1];
    const prevLoss = branchIndex > 0 ? (b.analysis[branchIndex - 1]?.loss || 0) : (itemAt(b.basePly - 1)?.loss || 0);
    const evaluated = evaluateMove({
      index: b.basePly + branchIndex, san: played.san, uci, fenBefore, fenAfter,
      before, after, legalCount, played, prevMove, prevLoss, bookPly: 0
    });
    b.analysis[branchIndex] = evaluated;
    b.evals ||= [];
    b.evals[branchIndex] = after;
    refreshView({ summary: true, list: true });
  } catch (error) {
    if (!(error instanceof AnalysisCancelled)) console.warn('Évaluation variante :', error);
  }
}

// Clics et Drag & Drop sur l'échiquier
let dragFrom = null;
let rightDragFrom = null;
$('#chessboard')?.addEventListener('click', event => {
  if (!state.currentChess) return;
  const sqEl = event.target.closest('.board-square');
  if (!sqEl) return;
  const sq = sqEl.dataset.square;
  state.userMarks.clear();
  state.userArrows = [];

  if (state.selectedSquare && state.legalTargets.some(m => m.to === sq)) {
    void tryUserMove(state.selectedSquare, sq);
    return;
  }
  if (state.selectedSquare === sq) {
    state.selectedSquare = null; state.legalTargets = []; renderBoard(); return;
  }
  const chess = activePosition();
  const piece = chess.get(sq);
  if (piece && piece.color === chess.turn()) {
    selectSquare(sq);
  } else {
    state.selectedSquare = null; state.legalTargets = []; renderBoard();
  }
});

$('#chessboard')?.addEventListener('dragstart', event => {
  const sqEl = event.target.closest('.board-square');
  if (!sqEl || !state.currentChess) return;
  const sq = sqEl.dataset.square;
  const chess = activePosition();
  const piece = chess.get(sq);
  if (!piece || piece.color !== chess.turn()) { event.preventDefault(); return; }
  dragFrom = sq;
  selectSquare(sq);
});
$('#chessboard')?.addEventListener('dragover', event => { if (dragFrom) event.preventDefault(); });
$('#chessboard')?.addEventListener('drop', event => {
  if (!dragFrom) return;
  event.preventDefault();
  const sqEl = event.target.closest('.board-square');
  const targetSq = sqEl?.dataset.square;
  const from = dragFrom;
  dragFrom = null;
  if (targetSq && targetSq !== from) void tryUserMove(from, targetSq);
});

// Clic droit sur l'échiquier pour marquer des cases ou tracer des flèches en pointillés
$('#chessboard')?.addEventListener('contextmenu', event => { event.preventDefault(); });
$('#chessboard')?.addEventListener('mousedown', event => {
  if (event.button !== 2) return;
  const sqEl = event.target.closest('.board-square');
  rightDragFrom = sqEl?.dataset.square || null;
});
$('#chessboard')?.addEventListener('mouseup', event => {
  if (event.button !== 2 || !rightDragFrom) return;
  const sqEl = event.target.closest('.board-square');
  const to = sqEl?.dataset.square;
  const from = rightDragFrom;
  rightDragFrom = null;
  if (!to) return;
  if (to === from) {
    if (state.userMarks.has(to)) state.userMarks.delete(to);
    else state.userMarks.add(to);
  } else {
    const idx = state.userArrows.findIndex(a => a.from === from && a.to === to);
    if (idx >= 0) state.userArrows.splice(idx, 1);
    else state.userArrows.push({ from, to });
  }
  renderBoard();
});

// Contrôles de variante
function exitBranch(goToBase = true) {
  if (!state.branch) return;
  const basePly = state.branch.basePly;
  state.branch = null;
  state.branchRun++;
  state.selectedSquare = null;
  state.legalTargets = [];
  if (goToBase) state.ply = basePly;
  refreshView({ summary: true, list: true });
}
$('#branch-reset')?.addEventListener('click', () => exitBranch(true));
$('#branch-undo')?.addEventListener('click', () => {
  if (!state.branch) return;
  if (state.branch.ply <= 1) { exitBranch(true); return; }
  state.branch.ply--;
  state.branch.moves = state.branch.moves.slice(0, state.branch.ply);
  state.branch.analysis = state.branch.analysis.slice(0, state.branch.ply);
  refreshView({ summary: true, list: true });
});
function toggleEngineReply() {
  state.engineReply = !state.engineReply;
  renderBranchControls();
  toast(state.engineReply ? 'Mode duel activé : le coach répondra à tes coups.' : 'Mode duel désactivé.');
}
$('#toggle-engine-reply')?.addEventListener('click', toggleEngineReply);
$('#toggle-engine-play')?.addEventListener('click', toggleEngineReply);

// ---------------- Feuille de partie, graphique & Coach ----------------
function moveBadgeMarkup(item) {
  if (!item?.cls || item.cls === 'forced') return '';
  return `<img class="move-badge-image" src="images/move-badges/${item.cls}.svg" alt="${escapeHTML(CLASSES[item.cls].label)}" onerror="this.style.display='none'"/>`;
}
function renderMoveList() {
  const container = $('#move-list');
  if (!state.verboseMoves.length) { container.innerHTML = '<div class="empty-state compact"><div class="empty-icon"><i class="fa-solid fa-chess-knight"></i></div><strong>Aucun coup</strong><p>Cette archive ne contient pas de coups lisibles.</p></div>'; return; }
  const rows = []; let next = 0; let number = state.startFen ? Math.max(1, Number.parseInt(state.startFen.trim().split(/\s+/)[5] || '1', 10) || 1) : 1;
  if (state.startColor === 'b') { rows.push({ number: `${number}...`, white: null, black: next++ }); number++; }
  while (next < state.verboseMoves.length) { const white = next++; const black = next < state.verboseMoves.length ? next++ : null; rows.push({ number: `${number}.`, white, black }); number++; }
  const button = index => {
    if (index == null) return '<span class="move-empty"></span>';
    const item = state.analysis[index]; const label = item?.cls ? CLASSES[item.cls].label : 'Coup non analysé';
    const isActive = !state.branch && state.ply === index + 1;
    return `<button class="move-button ${item?.cls ? `cls-${item.cls}` : ''} ${isActive ? 'active' : ''}" data-ply="${index + 1}" title="${escapeHTML(label)}"><span class="move-san">${escapeHTML(state.verboseMoves[index].san)}</span>${moveBadgeMarkup(item)}</button>`;
  };
  const branchMarkup = (row) => {
    if (!state.branch) return '';
    const bPly = state.branch.basePly;
    if (row.white !== bPly - 1 && row.black !== bPly - 1 && !(bPly === 0 && row.white === 0)) return '';
    const bBtns = state.branch.moves.map((m, i) => {
      const a = state.branch.analysis[i];
      return `<button type="button" class="move-branch-btn ${state.branch.ply === i + 1 ? 'active' : ''}" data-branch-ply="${i + 1}">${escapeHTML(m.san)}${moveBadgeMarkup(a)}</button>`;
    }).join('');
    return `<div class="move-branch-box"><span class="move-branch-label">Variante</span>${bBtns}</div>`;
  };
  container.innerHTML = rows.map(row => `<div class="move-row"><span class="move-number">${row.number}</span>${button(row.white)}${button(row.black)}</div>${branchMarkup(row)}`).join('');
  // Ne pas appeler scrollIntoView ici : sur mobile cela déplace toute la page
  // et fait perdre l'échiquier. La liste reste librement défilable par l'utilisateur.
}

function evalGraphMarkup() {
  const s = state.series;
  if (s.length < 2 && !(state.branch && state.branch.analysis.length)) return '';
  const totalMain = Math.max(1, state.verboseMoves.length);
  const extra = state.branch ? state.branch.moves.length : 0;
  const W = 300, H = 64, step = W / Math.max(1, totalMain + (state.branch ? Math.max(0, state.branch.basePly + extra - totalMain) : 0));
  const pts = s.map((v, i) => `${(i * step).toFixed(1)},${(H - v / 100 * H).toFixed(1)}`);
  const area = pts.length >= 2 ? `M0,${H} L${pts.join(' L')} L${((s.length - 1) * step).toFixed(1)},${H} Z` : '';

  let branchPath = '';
  if (state.branch && state.branch.analysis.filter(Boolean).length) {
    const startVal = winChance(state.branch.startEw ?? 0) * 100;
    const bPts = [`${(state.branch.basePly * step).toFixed(1)},${(H - startVal / 100 * H).toFixed(1)}`];
    state.branch.analysis.forEach((it, idx) => {
      if (!it) return;
      const v = winChance(it.ew) * 100;
      bPts.push(`${((state.branch.basePly + idx + 1) * step).toFixed(1)},${(H - v / 100 * H).toFixed(1)}`);
    });
    branchPath = `<polyline points="${bPts.join(' ')}" fill="none" stroke="#38bdf8" stroke-width="2" stroke-dasharray="4 3"/>`;
  }

  return `<div class="eval-graph" id="eval-graph" title="Clique pour naviguer dans la partie"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><rect width="${W}" height="${H}" fill="#3a3733"/>${area ? `<path d="${area}" fill="#f2f2ee"/>` : ''}<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8b968b" stroke-width=".6" stroke-dasharray="2 2"/>${branchPath}<line id="eval-marker" x1="0" x2="0" y1="0" y2="${H}" stroke="#81b64c" stroke-width="1.4"/></svg></div>`;
}
function updateGraphMarker() {
  const marker = $('#eval-marker'); if (!marker) return;
  const totalMain = Math.max(1, state.verboseMoves.length);
  const pos = state.branch ? state.branch.basePly + state.branch.ply : state.ply;
  const denom = Math.max(1, totalMain + (state.branch ? Math.max(0, state.branch.basePly + state.branch.moves.length - totalMain) : 0));
  const x = pos * (300 / denom);
  marker.setAttribute('x1', x); marker.setAttribute('x2', x);
}
function renderGameSummary() {
  const target = $('#game-summary-content'); if (!target || !state.currentGame) return;
  const items = state.analysis.filter(Boolean); const total = state.verboseMoves.length;
  if (!items.length && !(state.branch && state.branch.analysis.some(Boolean))) {
    target.innerHTML = '<div class="summary-empty">Le bilan apparaîtra ici dès que l\'analyse de la partie sera lancée.</div>';
    return;
  }
  const counts = classCounts(state.analysis.map(item => item || null), state.startColor);
  const acc = state.accuracy || { w: null, b: null }; const fmt = v => (v == null ? '—' : v.toFixed(1));
  const rows = [...CLASS_ORDER, ...(counts.w.forced + counts.b.forced ? ['forced'] : []), CLASS_LAST].map(key => {
    const meta = CLASSES[key]; const w = counts.w[key], b = counts.b[key];
    return `<div class="review-row ${w + b ? '' : 'zero'}"><span class="review-label" style="--c:${meta.color}"><img src="images/move-badges/${key}.svg" alt="" onerror="this.style.display='none'"/>${meta.label}</span><b class="${w ? 'has' : ''}">${w}</b><b class="${b ? 'has' : ''}">${b}</b></div>`;
  }).join('');
  const done = items.length === total && state.analysis.every(Boolean);
  const brilliantSpots = currentBrilliantSpots();
  const totalBrilliant = counts.w.brilliant + counts.b.brilliant;
  const brilliantHead = `<div class="summary-brilliant-head"><div><span class="brilliant-kicker"><i class="fa-solid fa-gem"></i> COUPS BRILLANTS</span><strong>${totalBrilliant ? `${totalBrilliant} sacrifice${totalBrilliant > 1 ? 's' : ''} décisif${totalBrilliant > 1 ? 's' : ''} repéré${totalBrilliant > 1 ? 's' : ''}` : 'Aucun coup brillant pour le moment'}</strong><small>${totalBrilliant ? 'Clique sur un aperçu pour revoir la position sur l’échiquier.' : 'Les coups brillants apparaissent ici dès que le bilan les détecte.'}</small></div><span class="brilliant-total"><b>${totalBrilliant}</b><i class="fa-solid fa-gem"></i></span></div>`;
  const brilliantCards = brilliantSpots.length ? `<div class="brilliant-gallery summary-brilliant-gallery">${brilliantSpots.map((b, index) => `
    <button type="button" class="brilliant-card" data-summary-ply="${b.ply}" title="Afficher la position de ce coup brillant">
      <div class="brilliant-thumb">${miniBoardMarkup(b.fenAfter, { flipped: b.color === 'b', lastMove: b.move, cls: 'brilliant' })}</div>
      <div class="brilliant-card-body">
        <span class="brilliant-index">#${index + 1} · ${b.color === 'w' ? 'Blancs' : 'Noirs'} · coup ${Math.ceil(b.ply / 2)}</span>
        <strong><span class="brilliant-san">${escapeHTML(b.san)}</span> <span class="brilliant-gem">!!</span></strong>
        <small>${escapeHTML(state.currentGame.white || 'Blancs')} vs ${escapeHTML(state.currentGame.black || 'Noirs')}${b.item?.acc != null ? ` · précision ${Number(b.item.acc).toFixed(0)} %` : ''}</small>
        <span class="brilliant-open">Voir sur l'échiquier <i class="fa-solid fa-arrow-right"></i></span>
      </div>
    </button>`).join('')}</div>` : '';
  target.innerHTML = `<div class="review-players"><div class="review-player"><span>${escapeHTML(state.currentGame.white)}</span><strong class="acc-white">${fmt(acc.w)}</strong><small>Précision</small></div><div class="review-player"><span>${escapeHTML(state.currentGame.black)}</span><strong class="acc-black">${fmt(acc.b)}</strong><small>Précision</small></div></div>${evalGraphMarkup()}<div class="summary-count-head"><span>Classement des coups</span><span>Blancs</span><span>Noirs</span></div><div class="summary-categories review-table">${rows}</div><div class="summary-foot">${items.length} / ${total} demi-coups évalués · ${done ? 'Bilan complet' : items.length ? 'Analyse en cours' : 'Exploration libre'}<br>Précision calculée coup par coup à partir de l’évaluation positionnelle.</div><div class="summary-brilliant">${brilliantHead}${brilliantCards}</div>`;
  updateGraphMarker();
}

// Liste les coups brillants de la partie affichée avec la position exacte qui suit chaque sacrifice.
function currentBrilliantSpots() {
  const out = [];
  if (!state.verboseMoves?.length) return out;
  let replay; try { replay = state.startFen ? new Chess(state.startFen) : new Chess(); } catch { return out; }
  for (let i = 0; i < state.verboseMoves.length; i++) {
    const move = state.verboseMoves[i];
    const played = replay.move(move.san); if (!played) break;
    const item = state.analysis[i];
    if (item?.cls === 'brilliant') out.push({ ply: i + 1, san: item.san || move.san, move: played, item, fenAfter: replay.fen(), color: played.color });
  }
  return out;
}

function explainMove(item, playedMove) {
  const meta = CLASSES[item.cls] || CLASSES.good;
  const lossPct = ((item.loss || 0) * 100).toFixed(1);
  if (item.mate !== null && item.mate !== undefined && Math.abs(item.mate) <= 8) {
    return `${meta.why} Suite de mat en ${Math.abs(item.mate)} coup(s).`;
  }
  if (item.cls === 'brilliant') {
    return `Sacrifice brillant (${item.san}) ! C'est le meilleur coup pour renverser ou dominer la position.`;
  }
  if (item.cls === 'great') {
    return `Seul coup vraiment fort dans une position tendue (${item.san}).`;
  }
  if (['inaccuracy', 'mistake', 'miss', 'blunder'].includes(item.cls) && item.bestSan && item.bestSan !== item.san) {
    return `${meta.why} (-${lossPct} % de chances de gain). Il fallait jouer ${item.bestSan}.`;
  }
  if (playedMove?.captured) {
    return `${meta.why} La capture en ${playedMove.to} maintient la pression.`;
  }
  return meta.why;
}
function renderCoach() {
  const box = $('#coach-box'); if (!box) return;
  if (state.retryMode && !state.branch) {
    box.classList.remove('hidden');
    box.style.setProperty('--c', '#8dd8ff');
    box.innerHTML = `<img class="coach-icon" src="images/move-badges/best.svg" alt=""/><div class="coach-text"><strong>À toi de jouer !</strong><small>Trouve un meilleur coup sur l’échiquier (les points t’indiquent les coups autorisés si activés).</small></div><button type="button" class="coach-retry-btn" id="cancel-retry">Passer</button>`;
    return;
  }
  const item = currentItem();
  if (!item?.cls) { box.classList.add('hidden'); return; }
  const meta = CLASSES[item.cls];
  const playedMove = state.branch ? state.branch.moves[state.branch.ply - 1] : state.verboseMoves[state.ply - 1];
  const canRetry = !state.branch && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(item.cls) && state.ply > 0;
  const better = !['best', 'brilliant', 'great', 'book', 'forced'].includes(item.cls) && item.bestSan && item.bestSan !== item.san;
  const explanation = explainMove(item, playedMove);
  box.classList.remove('hidden'); box.style.setProperty('--c', meta.color);
  box.innerHTML = `
    <img class="coach-icon" src="images/move-badges/${item.cls}.svg" alt=""/>
    <div class="coach-text">
      <strong>${escapeHTML(item.san)} ${meta.text}</strong>
      <small>${better ? `Il fallait jouer <b>${escapeHTML(item.bestSan)}</b> · ` : ''}${escapeHTML(explanation)}</small>
    </div>
    ${canRetry ? `<button type="button" class="coach-retry-btn" data-retry-ply="${state.ply}"><i class="fa-solid fa-rotate-left"></i> Rejouer ce coup</button>` : ''}
    <span class="coach-eval">${escapeHTML(formatEval(item.ew, item.mate))}</span>`;
}
$('#coach-box')?.addEventListener('click', event => {
  const retryBtn = event.target.closest('[data-retry-ply]');
  if (retryBtn) {
    const targetPly = Number(retryBtn.dataset.retryPly);
    const badMove = state.verboseMoves[targetPly - 1];
    state.retryMode = { targetPly, hintSquare: badMove?.from || null, hintArrow: badMove ? { from: badMove.from, to: badMove.to } : null };
    state.branch = null;
    state.ply = Math.max(0, targetPly - 1);
    if (badMove?.from) selectSquare(badMove.from);
    refreshView({ summary: false, list: true });
    return;
  }
  if (event.target.closest('#cancel-retry')) {
    state.retryMode = null;
    refreshView({ summary: false, list: true });
  }
});

function renderMoveDetail() {
  const pane = $('#details-tab'); const item = currentItem();
  if (!item) { pane.innerHTML = '<div class="detail-empty">Lance le bilan ou joue un coup sur l’échiquier pour voir l’évaluation détaillée.</div>'; return; }
  const meta = CLASSES[item.cls];
  const playedMove = state.branch ? state.branch.moves[state.branch.ply - 1] : state.verboseMoves[state.ply - 1];
  pane.innerHTML = `<div class="detail-card"><span class="detail-class" style="color:${meta.color}">${escapeHTML(meta.symbol)} ${escapeHTML(meta.label)}</span><h3>${escapeHTML(item.san)}</h3><p>${escapeHTML(explainMove(item, playedMove))}</p><p>Chances de gain cédées : <strong>${(item.loss * 100).toFixed(1)} %</strong></p><p>Évaluation après le coup : <strong>${escapeHTML(formatEval(item.ew, item.mate))}</strong></p>${item.bestSan ? `<div class="best-line">Coup qu’il fallait jouer : <strong>${escapeHTML(item.bestSan)}</strong></div>` : ''}</div>`;
}
function refreshView({ summary = false, list = true } = {}) {
  if (!state.currentChess) return;
  if (list) renderMoveList();
  if (summary) renderGameSummary(); else updateGraphMarker();
  renderBoard(); renderCoach(); renderMoveDetail();
}
function goToPly(ply) {
  if (!state.currentChess) return;
  state.branch = null;
  state.retryMode = null;
  state.selectedSquare = null;
  state.legalTargets = [];
  const previous = state.ply;
  state.ply = Math.max(0, Math.min(state.verboseMoves.length, ply));
  if (state.ply > previous) {
    playMoveSound(soundForMove(state.verboseMoves[state.ply - 1]));
    if (state.ply === state.verboseMoves.length && state.currentGame?.result && state.currentGame.result !== '*') playMoveSound('end');
  }
  refreshView({ summary: true, list: true });
}
$('#move-list').addEventListener('click', event => {
  const bBtn = event.target.closest('[data-branch-ply]');
  if (bBtn && state.branch) {
    state.branch.ply = Number(bBtn.dataset.branchPly);
    state.selectedSquare = null; state.legalTargets = [];
    refreshView({ summary: false, list: true });
    return;
  }
  const button = event.target.closest('[data-ply]');
  if (button) goToPly(Number(button.dataset.ply));
});
$('#game-summary-content').addEventListener('click', event => {
  const spot = event.target.closest('[data-summary-ply]');
  if (spot) { goToPly(Number(spot.dataset.summaryPly)); $('#chessboard')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  const graph = event.target.closest('#eval-graph'); if (!graph) return;
  const rect = graph.getBoundingClientRect();
  goToPly(Math.round((event.clientX - rect.left) / rect.width * state.verboseMoves.length));
});
$$('[data-analysis-tab]').forEach(button => button.addEventListener('click', () => {
  const tab = button.dataset.analysisTab;
  $$('.analysis-tab').forEach(b => b.classList.toggle('active', b === button));
  $('#moves-tab').classList.toggle('hidden', tab !== 'moves');
  $('#details-tab').classList.toggle('hidden', tab !== 'details');
}));
$('#move-first').addEventListener('click', () => goToPly(0));
$('#move-prev').addEventListener('click', () => {
  if (state.branch) {
    if (state.branch.ply > 1) { state.branch.ply--; refreshView({ list: true }); }
    else exitBranch(true);
  } else goToPly(state.ply - 1);
});
$('#move-next').addEventListener('click', () => {
  if (state.branch) {
    if (state.branch.ply < state.branch.moves.length) { state.branch.ply++; refreshView({ list: true }); }
  } else goToPly(state.ply + 1);
});
$('#move-last').addEventListener('click', () => goToPly(state.verboseMoves.length));
$('#flip-board').addEventListener('click', () => { state.flipped = !state.flipped; renderBoard(); });
document.addEventListener('keydown', event => {
  if (!$('#page-analysis')?.classList.contains('active') || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
  if (event.key === 'ArrowLeft') { event.preventDefault(); $('#move-prev').click(); }
  else if (event.key === 'ArrowRight') { event.preventDefault(); $('#move-next').click(); }
  else if (event.key === 'Home') { event.preventDefault(); goToPly(0); }
  else if (event.key === 'End') { event.preventDefault(); goToPly(state.verboseMoves.length); }
});

// ---------------- Préférences ----------------
const BOARD_STYLES = {
  'wood-dark': { name: 'Bois foncé', light: '#ead7bd', dark: '#68452f' },
  walnut: { name: 'Noyer', light: '#e4cba7', dark: '#533a2b' },
  green: { name: 'Vert classique', light: '#eeeed2', dark: '#769656' },
  obsidian: { name: 'Obsidienne', light: '#aeb4bd', dark: '#343a40' },
  classic: { name: 'Classique', light: '#f0d9b5', dark: '#b58863' }
};
function applySettings() {
  const styleKey = BOARD_STYLES[state.settings.boardStyle] ? state.settings.boardStyle : 'wood-dark';
  state.settings.boardStyle = styleKey;
  state.settings.lightSquare = BOARD_STYLES[styleKey].light;
  state.settings.darkSquare = BOARD_STYLES[styleKey].dark;
  state.settings.pieceSet = normalizePieceSet(state.settings.pieceSet);
  document.body.classList.toggle('light-theme', state.theme === 'light');
  document.body.dataset.pieceSet = state.settings.pieceSet;
  document.documentElement.style.setProperty('--light-square', state.settings.lightSquare);
  document.documentElement.style.setProperty('--dark-square', state.settings.darkSquare);
  try { localStorage.setItem('cr:boardStyle', styleKey); localStorage.setItem('cr:pieceSet', state.settings.pieceSet); } catch {}
  $$('[data-board-style]').forEach(button => button.classList.toggle('selected', button.dataset.boardStyle === styleKey));
  $$('[data-piece-set]').forEach(button => { const on = button.dataset.pieceSet === state.settings.pieceSet; button.classList.toggle('selected', on); button.setAttribute('aria-checked', String(on)); });
  $('#auto-orientation').checked = state.settings.autoOrientation !== false;
  const legalToggle = $('#show-legal-moves');
  if (legalToggle) legalToggle.checked = state.settings.showLegalMoves !== false;
  const depthSelect = $('#analysis-depth');
  if (depthSelect) depthSelect.value = String(state.settings.analysisDepth || 14);
  if ($('#acquisition-source')) $('#acquisition-source').value = state.settings.acquisitionSource || '';
  $$('#lang-switch [data-lang-choice]').forEach(b => b.classList.toggle('selected', b.dataset.langChoice === getLang()));
  $$('[data-theme]').forEach(b => b.classList.toggle('selected', b.dataset.theme === state.theme));
  const themeBtn = $('#theme-toggle');
  if (themeBtn) {
    themeBtn.innerHTML = state.theme === 'dark' ? '<i class="fa-regular fa-moon"></i>' : '<i class="fa-regular fa-sun"></i>';
    themeBtn.title = state.theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre';
  }
  const soundEnabledEl = $('#setting-sound-enabled');
  const soundVolEl = $('#setting-sound-volume');
  if (soundEnabledEl && window.ChessAnalyxSound) soundEnabledEl.checked = !window.ChessAnalyxSound.isMuted();
  if (soundVolEl && window.ChessAnalyxSound) soundVolEl.value = String(window.ChessAnalyxSound.getVolume());
  const notifEl = $('#setting-notifications');
  if (notifEl) { try { notifEl.checked = localStorage.getItem('ca-notifications') === '1'; } catch {} }
  window.dispatchEvent(new CustomEvent('chessanalyx:theme-changed', { detail: { boardStyle: styleKey, pieceSet: state.settings.pieceSet, theme: state.theme } }));
  applyScene3DSettings({ boardStyle: styleKey, pieceSet: state.settings.pieceSet });
  if (state.currentChess) renderBoard();
}
// Écran de connexion : aperçu de l'échiquier et des pièces flottantes avec le jeu sélectionné.
const AUTH_PROMO_FEN = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 4';
function authPromoBoardMarkup(fen) {
  let board; try { board = new Chess(fen).board(); } catch { return ''; }
  let html = '';
  for (const row of board) for (const piece of row) {
    html += piece ? `<span><img src="${pieceSrc(piece.color, piece.type)}" alt="" draggable="false" /></span>` : '<span></span>';
  }
  return html;
}
function syncAuthPromoPieces() {
  const mini = $('#auth-mini-board');
  if (mini && mini.dataset.fen !== AUTH_PROMO_FEN + state.settings.pieceSet) {
    mini.innerHTML = authPromoBoardMarkup(AUTH_PROMO_FEN);
    mini.dataset.fen = AUTH_PROMO_FEN + state.settings.pieceSet;
  }
  const floatA = $('.promo-float-a img'); if (floatA) floatA.src = pieceSrc('w', 'q');
  const floatB = $('.promo-float-b img'); if (floatB) floatB.src = pieceSrc('b', 'n');
  const badge = $('.auth-3d-cube img'); if (badge) badge.src = pieceSrc('w', 'n');
}

$$('[data-theme]').forEach(button => button.addEventListener('click', async () => {
  state.theme = button.dataset.theme; applySettings();
  try { if (state.user) await saveProfile({ theme: state.theme }); }
  catch { toast('Le thème ne peut pas être synchronisé pour le moment.', 'error'); }
}));
$('#save-settings').addEventListener('click', () => saveSettings(true));
async function saveSettings(showToast = true) {
  // Les couleurs viennent du style sélectionné, pour garder des pointeurs lisibles.
  state.settings.autoOrientation = $('#auto-orientation').checked;
  state.settings.showLegalMoves = $('#show-legal-moves') ? $('#show-legal-moves').checked : true;
  state.settings.acquisitionSource = $('#acquisition-source')?.value || '';
  state.settings.analysisDepth = 16;
  if (state.currentGame) {
    const username = (activeChessAccount()?.username || '').toLowerCase();
    const isPlayerBlack = !!(username && (state.currentGame.black || '').toLowerCase() === username);
    state.flipped = !!(state.settings.autoOrientation && isPlayerBlack);
  }
  try {
    if (state.user) await saveProfile({ settings: state.settings, theme: state.theme });
    applySettings();
    if (showToast) toast('Préférences enregistrées.');
  } catch { toast('Impossible de sauvegarder les préférences.', 'error'); }
}
$$('[data-board-style]').forEach(button => button.addEventListener('click', () => {
  const style = button.dataset.boardStyle;
  if (!BOARD_STYLES[style]) return;
  state.settings.boardStyle = style; applySettings(); void saveSettings(false);
}));
// Style des pièces : grille générée depuis le registre local (Paramètres + onboarding).
function pieceSetPreview(set, keys) {
  return keys.map(k => `<img src="images/pieces/${set.folder}${k}.svg" alt="" loading="lazy" draggable="false" />`).join('');
}
function renderPieceSetGrid() {
  const grid = $('#piece-set-grid'); if (!grid) return;
  const active = normalizePieceSet(state.settings.pieceSet);
  grid.innerHTML = PIECE_SETS_PUBLIC.map(key => {
    const set = PIECE_SETS[key];
    return `<button type="button" role="radio" aria-checked="${key === active}" class="piece-set-option${key === active ? ' selected' : ''}" data-piece-set="${key}"><span class="piece-set-preview">${pieceSetPreview(set, ['wk', 'wq', 'wn', 'bk', 'bq', 'bn'])}</span><strong>${escapeHTML(set.name)}</strong><small>${escapeHTML(set.desc)}</small></button>`;
  }).join('');
  translateTree(grid);
}
function refreshPieceSetViews() {
  // Re-rend les échiquiers visibles (analyse, énigmes, bilan) avec le jeu de pièces choisi.
  try { if (state.sessionReady) renderAll(); } catch {}
  try { if (state.currentChess) renderBoard(); } catch {}
  try { if (state.currentPage === 'puzzles' && puzzleState.loaded) { renderPuzzleShell(); if (puzzleState.modal) renderPuzzleModal(); } } catch {}
  try { if ($('#preferences-onboarding')) { /* l'onboarding gère son propre aperçu */ } } catch {}
}
$('#piece-set-grid')?.addEventListener('click', event => {
  const button = event.target.closest('[data-piece-set]'); if (!button) return;
  const set = button.dataset.pieceSet; if (!PIECE_SETS[set]) return;
  state.settings.pieceSet = set;
  try { localStorage.setItem('cr:pieceSet', set); } catch {}
  applySettings();
  refreshPieceSetViews();
  toast(`Pièces « ${PIECE_SETS[set].name} » sélectionnées.`);
  void saveSettings(false);
});
renderPieceSetGrid();
$('#auto-orientation')?.addEventListener('change', () => { void saveSettings(false); });
$('#show-legal-moves')?.addEventListener('change', () => { void saveSettings(false); });

// Son & Notifications (gérés uniquement dans Paramètres)
$('#setting-sound-enabled')?.addEventListener('change', event => {
  window.ChessAnalyxSound?.setSettings?.({ isMuted: !event.target.checked });
  if (event.target.checked) window.ChessAnalyxSound?.play?.('move');
});
$('#setting-sound-volume')?.addEventListener('input', event => {
  const vol = Number(event.target.value);
  window.ChessAnalyxSound?.setSettings?.({ nextVolume: vol, isMuted: vol <= 0 });
  const cb = $('#setting-sound-enabled');
  if (cb) cb.checked = vol > 0;
});
$('#setting-notifications')?.addEventListener('change', async event => {
  const on = event.target.checked;
  try { localStorage.setItem('ca-notifications', on ? '1' : '0'); } catch {}
  if (on && 'Notification' in window && Notification.permission === 'default') {
    const perm = await Notification.requestPermission().catch(() => 'denied');
    if (perm !== 'granted') {
      event.target.checked = false;
      try { localStorage.setItem('ca-notifications', '0'); } catch {}
      return toast('Autorisation de notification refusée par le navigateur.', 'error');
    }
  }
  toast(on ? 'Notifications activées.' : 'Notifications désactivées.');
});

// Export complet des données (RGPD)
$('#export-user-data')?.addEventListener('click', () => {
  if (!state.user) return toast('Connecte-toi pour exporter tes données.', 'error');
  const payload = {
    exportedAt: new Date().toISOString(),
    account: { uid: state.user.uid, email: state.user.email, displayName: state.user.displayName },
    profile: state.profile,
    settings: state.settings,
    learningProgress: lsGet('chessanalyx-learning-progress-v1') || {},
    puzzleProgress: lsGet('chessanalyx-puzzle-progress-v1') || {},
    gamesCount: state.games?.length || 0,
    games: (state.games || []).map(g => ({ id: g.id, source: g.source, white: g.white, black: g.black, result: g.result, date: g.date, pgn: g.pgn }))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `chessanalyx-donnees-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Export JSON de tes données téléchargé.');
});

// Suppression complète du compte après ré-authentification
$('#delete-account-btn')?.addEventListener('click', async () => {
  const user = auth.currentUser;
  if (!user) return toast('Connecte-toi d’abord.', 'error');
  const confirmed = confirm('Action irréversible : ton compte, tes parties synchronisées, ta progression et tes messages seront définitivement supprimés. Continuer ?');
  if (!confirmed) return;

  try {
    const hasGoogle = user.providerData?.some(p => p.providerId === 'google.com');
    if (hasGoogle) {
      await reauthenticateWithPopup(user, googleProvider);
    } else {
      const pwd = prompt('Pour confirmer ton identité, saisis ton mot de passe actuel :');
      if (!pwd) return toast('Suppression annulée.', 'error');
      const cred = EmailAuthProvider.credential(user.email, pwd);
      await reauthenticateWithCredential(user, cred);
    }
    const freshToken = await user.getIdToken(true);
    const res = await fetch('/.netlify/functions/account-delete', {
      method: 'POST',
      headers: { Authorization: `Bearer ${freshToken}`, 'Content-Type': 'application/json' }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Suppression impossible.');
    try { localStorage.clear(); } catch {}
    await signOut(auth).catch(() => {});
    toast('Ton compte et toutes tes données ont été supprimés.');
    location.reload();
  } catch (err) {
    toast(err?.message || 'Ré-authentification ou suppression impossible.', 'error');
  }
});

// Pages légales (CGU, Confidentialité, Mentions légales)
const LEGAL_DOCS = {
  cgu: {
    title: 'Conditions Générales d’Utilisation (CGU)',
    body: `<p>ChessAnalyx est un service indépendant d’analyse échiquéenne, d’entraînement tactique, de jeu en ligne et d’export vidéo.</p>
      <p><strong>Essai &amp; Abonnements :</strong> chaque nouveau compte bénéficie d’un essai gratuit de 7 jours (sans carte bancaire). Les offres Basic et Premium sont facturées en USD via le prestataire sécurisé Maketou.</p>
      <p><strong>Fair-play :</strong> l’utilisation de moteurs d’échecs ou d’aides extérieures pendant une partie en ligne contre un humain est strictement interdite et entraîne des mesures de modération.</p>`
  },
  privacy: {
    title: 'Politique de Confidentialité (RGPD)',
    body: `<p>ChessAnalyx collecte uniquement les données nécessaires à ton compte (e-mail, nom affiché, préférences, progression et parties importées depuis les API publiques Chess.com / Lichess).</p>
      <p><strong>Tes droits :</strong> tu peux exporter l’intégralité de tes données au format JSON ou supprimer définitivement ton compte et toutes ses données depuis la page Paramètres.</p>
      <p>Les données sont hébergées sur Google Firebase (Auth &amp; Firestore) et les fonctions serveur sur Netlify.</p>`
  },
  mentions: {
    title: 'Mentions légales &amp; Attributions',
    body: `<p><strong>Éditeur :</strong> ChessAnalyx — Contact : <a href="mailto:contact@chessanalyx.com">contact@chessanalyx.com</a></p>
      <p><strong>Propriété intellectuelle :</strong> l’interface, les sons Web Audio, les portraits de bots et les badges de coups sont des créations originales ChessAnalyx. ChessAnalyx n’est affilié ni à Chess.com ni à Lichess.org.</p>
      <p><strong>Licences tierces :</strong> Stockfish (GPLv3), jeu de pièces Tournoi cburnett (GPLv2+ via Lichess), base d’énigmes et API Broadcast Lichess (CC0 / attribution publique), chess.js (BSD-2), Three.js (MIT).</p>`
  }
};
document.addEventListener('click', event => {
  const docBtn = event.target.closest('[data-legal-doc]');
  if (!docBtn) return;
  const docData = LEGAL_DOCS[docBtn.dataset.legalDoc];
  if (!docData) return;
  document.getElementById('legal-doc-dialog')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'legal-doc-dialog';
  overlay.className = 'plans-overlay';
  overlay.innerHTML = `<section class="plans-dialog legal-doc-dialog" role="dialog" aria-modal="true"><button type="button" class="video-download-close" aria-label="Fermer">×</button><span class="video-kicker">CHESSANALYX · INFORMATIONS LÉGALES</span><h2>${docData.title}</h2><div class="legal-doc-body">${docData.body}</div></section>`;
  document.body.append(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('.video-download-close').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
});

async function sendWelcomeNotification() {
  try { if (!auth.currentUser) return; await state.profileCreationPromise; const token=await auth.currentUser.getIdToken(); await fetch('/.netlify/functions/sendpulse-event',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({event:'welcome'})}); }
  catch(error) { console.warn('E-mail de bienvenue différé :',error); }
}

/* Parcours d'accueil progressif : bienvenue → langue → apparence → découverte.
   Chaque étape tient sur un seul écran, même sur mobile, et les choix sont enregistrés à la fin. */
function showPreferencesOnboarding() {
  if (!state.user || $('#preferences-onboarding')) return;
  const overlay = document.createElement('div');
  overlay.id = 'preferences-onboarding';
  overlay.className = 'plans-overlay onboarding-overlay';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-labelledby', 'onboard-title');
  const currentSet = normalizePieceSet(state.settings.pieceSet);
  const boardButtons = Object.entries(BOARD_STYLES).map(([key, b]) => `<button type="button" class="onboard-board-opt${state.settings.boardStyle === key ? ' selected' : ''}" data-onboard-board="${key}"><span class="board-style-preview ${key}"><i></i><i></i><i></i><i></i></span><strong>${b.name}</strong></button>`).join('');
  const pieceButtons = PIECE_SETS_PUBLIC.map(key => {
    const set = PIECE_SETS[key];
    return `<button type="button" class="onboard-piece-opt${key === currentSet ? ' selected' : ''}" data-onboard-piece="${key}" aria-pressed="${key === currentSet}" title="${escapeHTML(set.name)}"><span class="onboard-piece-preview">${pieceSetPreview(set, ['wk', 'wq', 'wn', 'bk'])}</span><strong>${escapeHTML(set.name)}</strong></button>`;
  }).join('');
  overlay.innerHTML = `
    <div class="plans-dialog onboarding-dialog">
      <div class="onboarding-art" aria-hidden="true">
        <div class="onboarding-art-glow"></div>
        <div class="profile-pick-brand"><img src="images/chessanalyx-mark.svg" alt=""><span>ChessAnalyx</span></div>
        <div class="onboarding-art-copy"><span class="onboarding-kicker">BIENVENUE À BORD</span><h2>Ton studio d'analyse,<br><em>à ta façon.</em></h2><p>Quelques choix rapides pour que chaque partie, chaque échiquier et chaque e-mail te ressemble.</p></div>
        <div class="onboarding-board-wrap"><div id="onboard-board-preview" class="onboarding-board-preview"></div><span class="onboarding-float-chip chip-a"><i class="fa-solid fa-gem"></i> Coups brillants</span><span class="onboarding-float-chip chip-b"><i class="fa-solid fa-film"></i> PGN to video</span></div>
        <div class="onboarding-art-foot"><span><i class="fa-solid fa-lock"></i> Accès sécurisé après paiement</span><span><i class="fa-solid fa-shield-halved"></i> Sans engagement</span></div>
      </div>
      <div class="onboarding-main">
        <div class="onboarding-topline"><span id="onboard-step-label">Étape 1 sur 4</span><div class="onboarding-progress" id="onboard-progress" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i === 0 ? 'on' : ''}"></i>`).join('')}</div></div>
        <div class="onboarding-steps">
          <section class="onboarding-slide active" data-onboard-step="0">
            <span class="onboarding-icon"><i class="fa-solid fa-chess-knight"></i></span>
            <h2 id="onboard-title">Bienvenue sur ChessAnalyx.</h2>
            <p class="onboarding-lead">Ton espace est prêt. En moins d'une minute, choisissons ensemble la langue, le thème et ton échiquier.</p>
            <ul class="onboarding-perks"><li><i class="fa-solid fa-check"></i> Analyse Chess.com &amp; Lichess</li><li><i class="fa-solid fa-check"></i> Lecteur PGN &amp; export vidéo MP4</li><li><i class="fa-solid fa-check"></i> Énigmes quotidiennes et bilan complet</li></ul>
          </section>
          <section class="onboarding-slide" data-onboard-step="1">
            <span class="onboarding-icon"><i class="fa-solid fa-language"></i></span>
            <h3>Choisis ta langue</h3>
            <p class="onboarding-lead">L'interface et les e-mails ChessAnalyx utiliseront cette langue. Tu pourras en changer à tout moment.</p>
            <div class="onboarding-choice-grid two" id="onboard-lang" role="radiogroup" aria-label="Langue">
              <button type="button" class="onboarding-choice${getLang() === 'fr' ? ' selected' : ''}" data-onboard-lang="fr" role="radio" aria-checked="${getLang() === 'fr'}"><span class="choice-flag">FR</span><span><strong>Français</strong><small>Interface &amp; e-mails en français</small></span><i class="fa-solid fa-circle-check"></i></button>
              <button type="button" class="onboarding-choice${getLang() === 'en' ? ' selected' : ''}" data-onboard-lang="en" role="radio" aria-checked="${getLang() === 'en'}"><span class="choice-flag">EN</span><span><strong>English</strong><small>Interface &amp; e-mails in English</small></span><i class="fa-solid fa-circle-check"></i></button>
            </div>
          </section>
          <section class="onboarding-slide" data-onboard-step="2">
            <span class="onboarding-icon"><i class="fa-solid fa-palette"></i></span>
            <h3>Ton thème et ton échiquier</h3>
            <p class="onboarding-lead">Prévisualise en direct : le thème s'applique derrière cette fenêtre et l'aperçu à gauche utilise ton style d'échiquier.</p>
            <div class="onboarding-field"><span class="onboarding-label">Thème de l'application</span><div class="segmented-control onboard-theme-switch" id="onboard-theme" role="group" aria-label="Thème"><button type="button" data-onboard-theme="dark" class="${state.theme !== 'light' ? 'selected' : ''}"><i class="fa-solid fa-moon"></i> Sombre</button><button type="button" data-onboard-theme="light" class="${state.theme === 'light' ? 'selected' : ''}"><i class="fa-solid fa-sun"></i> Clair</button></div></div>
            <div class="onboarding-field"><span class="onboarding-label">Style de l'échiquier</span><div class="onboard-board-grid" id="onboard-board">${boardButtons}</div></div>
            <div class="onboarding-field"><span class="onboarding-label">Style des pièces</span><div class="onboard-piece-grid" id="onboard-pieces" role="group" aria-label="Style des pièces">${pieceButtons}</div></div>
          </section>
          <section class="onboarding-slide" data-onboard-step="3">
            <span class="onboarding-icon"><i class="fa-solid fa-compass"></i></span>
            <h3>Comment as-tu connu ChessAnalyx ?</h3>
            <p class="onboarding-lead">Facultatif — cette réponse nous aide simplement à améliorer nos contenus et à mieux t'accompagner.</p>
            <label class="onboarding-select-label" for="onboard-source">Où as-tu découvert ChessAnalyx ?</label>
            <select id="onboard-source" class="settings-select onboarding-select"><option value="">Choisir…</option><option value="google">Google / moteur de recherche</option><option value="youtube">YouTube</option><option value="tiktok">TikTok</option><option value="chesscom">Chess.com</option><option value="lichess">Lichess</option><option value="friend">Ami / recommandation</option><option value="social">Réseaux sociaux</option><option value="other">Autre</option></select>
          </section>
        </div>
        <div class="onboarding-actions">
          <button type="button" class="button button-outline" id="onboard-back"><i class="fa-solid fa-arrow-left"></i> Retour</button>
          <span class="onboarding-spacer"></span>
          <button type="button" class="text-button onboarding-skip" id="onboard-skip">Passer la découverte</button>
          <button type="button" class="button button-primary" id="onboard-next">Commencer <i class="fa-solid fa-arrow-right"></i></button>
          <button type="button" class="button button-primary hidden" id="onboard-save">Enregistrer et entrer <i class="fa-solid fa-arrow-right"></i></button>
        </div>
      </div>
    </div>`;
  document.body.append(overlay);
  translateTree(overlay);

  let step = 0;
  let lang = getLang() === 'en' ? 'en' : 'fr';
  let theme = state.theme === 'light' ? 'light' : 'dark';
  let boardStyle = BOARD_STYLES[state.settings.boardStyle] ? state.settings.boardStyle : 'wood-dark';
  let pieceSet = normalizePieceSet(state.settings.pieceSet);
  const totalSteps = 4;

  const paintPreview = () => {
    const preview = $('#onboard-board-preview', overlay); if (!preview) return;
    preview.innerHTML = miniBoardMarkup('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5', { lastMove: { from: 'f1', to: 'c4' } });
    preview.dataset.board = boardStyle;
  };
  const paint = () => {
    $$('[data-onboard-step]', overlay).forEach(el => el.classList.toggle('active', Number(el.dataset.onboardStep) === step));
    $$('#onboard-progress i', overlay).forEach((el, i) => { el.classList.toggle('on', i <= step); el.classList.toggle('current', i === step); });
    const label = $('#onboard-step-label', overlay); if (label) label.textContent = `Étape ${step + 1} sur ${totalSteps}`;
    $('#onboard-back', overlay).style.visibility = step === 0 ? 'hidden' : 'visible';
    const next = $('#onboard-next', overlay), save = $('#onboard-save', overlay), skip = $('#onboard-skip', overlay);
    const last = step === totalSteps - 1;
    next.classList.toggle('hidden', last); save.classList.toggle('hidden', !last);
    skip.classList.toggle('hidden', step !== 3);
    next.innerHTML = step === 0 ? 'Commencer <i class="fa-solid fa-arrow-right"></i>' : 'Continuer <i class="fa-solid fa-arrow-right"></i>';
    overlay.querySelector('.onboarding-steps')?.scrollTo({ top: 0 });
  };
  const applyPreview = () => {
    state.theme = theme; state.settings.boardStyle = boardStyle; state.settings.pieceSet = pieceSet; applySettings(); paintPreview();
  };
  const focusStep = () => { const el = overlay.querySelector('.onboarding-slide.active h2, .onboarding-slide.active h3'); el?.setAttribute('tabindex', '-1'); el?.focus({ preventScroll: true }); };

  overlay.addEventListener('click', event => {
    const langBtn = event.target.closest('[data-onboard-lang]');
    if (langBtn) {
      lang = langBtn.dataset.onboardLang === 'en' ? 'en' : 'fr';
      $$('[data-onboard-lang]', overlay).forEach(b => { const on = b === langBtn; b.classList.toggle('selected', on); b.setAttribute('aria-checked', String(on)); });
      if (getLang() !== lang) setLang(lang);
      return;
    }
    const themeBtn = event.target.closest('[data-onboard-theme]');
    if (themeBtn) {
      theme = themeBtn.dataset.onboardTheme === 'light' ? 'light' : 'dark';
      $$('[data-onboard-theme]', overlay).forEach(b => b.classList.toggle('selected', b === themeBtn));
      applyPreview(); return;
    }
    const boardBtn = event.target.closest('[data-onboard-board]');
    if (boardBtn) {
      if (!BOARD_STYLES[boardBtn.dataset.onboardBoard]) return;
      boardStyle = boardBtn.dataset.onboardBoard;
      $$('[data-onboard-board]', overlay).forEach(b => b.classList.toggle('selected', b === boardBtn));
      applyPreview(); return;
    }
    const pieceBtn = event.target.closest('[data-onboard-piece]');
    if (pieceBtn) {
      if (!PIECE_SETS[pieceBtn.dataset.onboardPiece]) return;
      pieceSet = pieceBtn.dataset.onboardPiece;
      $$('[data-onboard-piece]', overlay).forEach(b => { const on = b === pieceBtn; b.classList.toggle('selected', on); b.setAttribute('aria-pressed', String(on)); });
      applyPreview(); return;
    }
    if (event.target.closest('#onboard-next')) { if (step < totalSteps - 1) { step++; paint(); focusStep(); } return; }
    if (event.target.closest('#onboard-back')) { if (step > 0) { step--; paint(); focusStep(); } return; }
    if (event.target.closest('#onboard-skip')) { step = totalSteps - 1; paint(); focusStep(); return; }
    if (event.target.closest('#onboard-save')) void finish();
  });
  overlay.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); step = totalSteps - 1; paint(); focusStep(); }
  });
  overlay.addEventListener('change', event => {
  });

  async function finish() {
    const button = $('#onboard-save', overlay);
    setBusy(button, true, 'Enregistrement…');
    state.settings.lang = lang;
    state.settings.acquisitionSource = $('#onboard-source', overlay)?.value || '';
    state.settings.onboardingCompleted = true;
    state.settings.pieceSet = pieceSet;
    try {
      try { localStorage.setItem('cr:pieceSet', pieceSet); } catch {}
      if (getLang() !== lang) setLang(lang);
      applyPreview();
      await saveProfile({ theme: state.theme, settings: state.settings });
      overlay.remove();
      toast('Préférences enregistrées. Bienvenue sur ChessAnalyx !');
      showProfilePicker();
      if (state.pendingWelcome) { state.pendingWelcome = false; void sendWelcomeNotification(); }
    } catch {
      state.settings.onboardingCompleted = false;
      toast('Impossible de sauvegarder les préférences. Réessaie.', 'error');
      setBusy(button, false);
    }
  }

  const savedLang = state.settings.lang;
  if (savedLang && ['fr', 'en'].includes(savedLang) && getLang() !== savedLang) setLang(savedLang);
  $$('[data-onboard-lang]', overlay).forEach(b => { const on = b.dataset.onboardLang === getLang(); b.classList.toggle('selected', on); b.setAttribute('aria-checked', String(on)); });
  $$('[data-onboard-theme]', overlay).forEach(b => b.classList.toggle('selected', b.dataset.onboardTheme === theme));
  $('#onboard-source', overlay).value = state.settings.acquisitionSource || '';
  paintPreview(); paint(); focusStep();
}

/* Administration sécurisée : l'autorisation est toujours vérifiée côté Netlify. */
let adminUsersCache = []; let adminNextCursor = null; let adminMailReady = true; let adminMailProvider = '';
async function adminRequest(path, body = null) {
  if (!auth.currentUser) throw new Error('Connexion requise.');
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(`/.netlify/functions/${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Action administrative impossible.');
  return data;
}
async function checkAdminAccess() {
  const nav = $('#admin-nav'); if (!nav || !auth.currentUser) return;
  try { const data = await adminRequest('admin-users'); nav.classList.remove('hidden'); adminUsersCache = data.users || []; adminNextCursor = data.nextCursor || null; adminMailReady = data.mailReady !== false; adminMailProvider = data.mailProvider || ''; renderAdminUsers(); void loadAdminThreads(); }
  catch (e) { nav.classList.add('hidden'); console.warn('Administration indisponible :', e.message); }
}
function renderAdminUsers() {
  const body = $('#admin-users-body'); if (!body) return;
  const term = ($('#admin-search')?.value || '').trim().toLowerCase();
  const users = adminUsersCache.filter(u => `${u.email} ${u.displayName} ${u.uid}`.toLowerCase().includes(term));
  $('#admin-count').textContent = `${users.length} utilisateur(s) affiché(s)` + (adminMailReady ? (adminMailProvider ? ` · E-mails via ${adminMailProvider}` : '') : ' · ⚠ E-mails non configurés (variables Netlify)');
  const more=$('#admin-load-more');if(more)more.hidden=!adminNextCursor;
  if (!users.length) { body.innerHTML = '<tr><td colspan="5" class="table-empty">Aucun utilisateur trouvé.</td></tr>'; return; }
  body.innerHTML = users.map(u => `<tr><td><strong>${escapeHTML(u.displayName || 'Joueur')}</strong>${u.isAdmin ? ' <span class="badge">Admin</span>' : ''}<br><small>${escapeHTML(u.email || u.uid)}</small></td><td>${escapeHTML(u.subscription?.plan || 'Gratuit / essai')}</td><td>${u.subscription?.expiresAt ? safeDate(u.subscription.expiresAt) : '—'}</td><td>${escapeHTML(u.settings?.acquisitionSource || '—')}</td><td><div class="admin-grant-controls"><select data-admin-plan="${escapeHTML(u.uid)}"><option value="premium">Premium gratuit</option><option value="basic">Basic gratuit</option><option value="free">Retirer l’abonnement</option></select><input data-admin-days="${escapeHTML(u.uid)}" type="number" min="1" max="3650" value="30" aria-label="Durée en jours"><button class="button button-primary" data-admin-grant="${escapeHTML(u.uid)}">Appliquer</button></div></td></tr>`).join('');
}

// ===== Annonces e-mail (administrateur) =====
const annVals = () => ({ kind: $('#ann-kind').value, code: $('#ann-code').value.trim(), validUntil: $('#ann-until').value, subject: $('#ann-subject').value.trim(), title: $('#ann-title').value.trim(), message: $('#ann-message').value.trim(), cta: $('#ann-cta').value.trim(), url: $('#ann-url').value.trim(), audience: $('#ann-audience').value });
function annValid(v) { if (!v.subject || !v.title || !v.message) { toast('Objet, titre et message sont obligatoires.', 'error'); return false; } return true; }
$('#ann-preview')?.addEventListener('click', async e => {
  const v = annVals(); if (!annValid(v)) return; const btn = e.currentTarget; setBusy(btn, true, 'Aperçu…');
  try {
    const r = await adminRequest('admin-announce', { action: 'preview', ...v });
    let f = $('#ann-frame');
    if (!f) {
      // Iframe créée seulement à la demande, en sandbox strict (aucun script autorisé) : l'aperçu reste inerte
      // et l'application ne charge aucun cadre vide à l'ouverture.
      f = document.createElement('iframe');
      f.id = 'ann-frame'; f.className = 'announce-frame'; f.title = 'Aperçu de l’annonce';
      f.setAttribute('sandbox', '');
      $('#ann-send')?.closest('section')?.append(f);
    }
    f.srcdoc = r.html; f.hidden = false;
  } catch (err) { toast(err.message, 'error'); } finally { setBusy(btn, false); }
});
$('#ann-test')?.addEventListener('click', async e => {
  const v = annVals(); if (!annValid(v)) return; const btn = e.currentTarget; setBusy(btn, true, 'Envoi…');
  try { const r = await adminRequest('admin-announce', { action: 'test', ...v }); toast(`Test envoyé à ${r.to}. Vérifie ta boîte (et les spams la première fois).`); } catch (err) { toast(err.message, 'error'); } finally { setBusy(btn, false); }
});
$('#ann-send')?.addEventListener('click', async e => {
  const v = annVals(); if (!annValid(v)) return;
  const label = { all: 'TOUS les utilisateurs', free: 'les utilisateurs SANS abonnement', paid: 'les utilisateurs ABONNÉS' }[v.audience];
  if (!confirm(`Envoyer cette annonce à ${label} ?\nCette action est définitive.`)) return;
  const btn = e.currentTarget, status = $('#ann-status'); setBusy(btn, true, 'Envoi…');
  const annId = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => (b % 36).toString(36)).join('') + Date.now().toString(36);
  let cursor = '', sent = 0, failed = 0, skipped = 0, errors = [], tries = 0;
  try {
    for (;;) {
      try {
        const r = await adminRequest('admin-announce', { action: 'send', annId, cursor, ...v });
        tries = 0; sent += r.sent; failed += r.failed; skipped += r.skipped; errors = errors.concat(r.errors || []).slice(0, 3);
        status.textContent = `Envoi en cours… ${sent} envoyé(s), ${skipped} ignoré(s), ${failed} échec(s).`;
        if (r.done) break; cursor = r.nextCursor;
      } catch (err) { if (++tries >= 3) throw err; await new Promise(res => setTimeout(res, 1500)); }
    }
    status.textContent = `Terminé : ${sent} envoyé(s), ${skipped} ignoré(s) (désinscrits, sans e-mail ou hors cible), ${failed} échec(s).` + (errors.length ? ` Cause : ${errors[0]}` : '');
    toast(failed ? `Annonce envoyée avec ${failed} échec(s).` : 'Annonce envoyée.', failed ? 'error' : undefined);
  } catch (err) { status.textContent = `Interrompu après ${sent} envoi(s) : ${err.message}`; toast(err.message, 'error'); }
  finally { setBusy(btn, false); }
});
$('#admin-refresh')?.addEventListener('click', async () => { try { await checkAdminAccess(); toast('Liste administrateur actualisée.'); } catch(e) { toast(e.message,'error'); } });
$('#admin-search')?.addEventListener('input', renderAdminUsers);
$('#admin-load-more')?.addEventListener('click', async e=>{if(!adminNextCursor)return;const button=e.currentTarget;setBusy(button,true,'Chargement…');try{const data=await adminRequest(`admin-users?cursor=${encodeURIComponent(adminNextCursor)}`);adminUsersCache.push(...(data.users||[]));adminNextCursor=data.nextCursor||null;renderAdminUsers();}catch(err){toast(err.message,'error')}finally{setBusy(button,false)}});
$('#admin-users-body')?.addEventListener('click', async e => {
  const button = e.target.closest('[data-admin-grant]'); if (!button) return;
  const uid = button.dataset.adminGrant, plan = $(`[data-admin-plan="${CSS.escape(uid)}"]`)?.value;
  const days = Number($(`[data-admin-days="${CSS.escape(uid)}"]`)?.value || 30);
  setBusy(button, true, 'Application…');
  try { const res = await adminRequest('admin-subscription', { uid, plan, days }); toast((plan === 'free' ? 'Abonnement retiré.' : `Accès ${plan} offert pour ${days} jours.`) + (res.emailSent ? ' E-mail envoyé.' : ` E-mail NON envoyé : ${res.emailError || 'raison inconnue'}`), res.emailSent ? undefined : 'error'); await checkAdminAccess(); }
  catch(err) { toast(err.message, 'error'); } finally { setBusy(button, false); }
});

/* Export vidéo Premium : rendu local de l'échiquier, encodage WebM puis conversion MP4 à la demande. */
function premiumVideoAllowed() { if (state.access?.plan === 'premium' && state.access?.active) return true; showPlans(); toast('L’export vidéo MP4 est réservé à Premium.', 'error'); return false; }
const sleepVideo = ms => new Promise(resolve => setTimeout(resolve, ms));
function presentVideoDownload(blob, filename, formatLabel) {
  const url = URL.createObjectURL(blob);
  document.getElementById('video-download-dialog')?.remove();
  const overlay = document.createElement('div'); overlay.id = 'video-download-dialog'; overlay.className = 'plans-overlay';
  overlay.innerHTML = `<section class="plans-dialog video-download-dialog" role="dialog" aria-modal="true" aria-labelledby="video-download-title"><button type="button" class="video-download-close" aria-label="Fermer">×</button><span class="video-kicker">CHESSANALYX · EXPORT VIDÉO</span><h2 id="video-download-title">Ta vidéo est prête</h2><p>Vérifie l’aperçu, puis appuie sur le bouton pour télécharger le fichier ${formatLabel}. Ton navigateur peut te demander d’autoriser le téléchargement.</p><video controls playsinline preload="metadata" src="${url}"></video><a class="button button-primary video-download-link" href="${url}" download="${filename}"><i class="fa-solid fa-download"></i> Télécharger ${formatLabel}</a></section>`;
  document.body.append(overlay);
  const close = () => { overlay.remove(); URL.revokeObjectURL(url); };
  overlay.querySelector('.video-download-close').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}
async function loadVideoPieceImages() {
  const images = {};
  const keys = ['wk','wq','wr','wb','wn','wp','bk','bq','br','bb','bn','bp'];
  // Le jeu de pièces choisi dans les préférences (ou lors de la connexion) est utilisé dans la vidéo.
  await Promise.all(keys.map(key => new Promise(resolve => {
    const img = new Image(); img.onload = () => { images[key] = img; resolve(); };
    img.onerror = () => resolve(); img.src = pieceSrc(key[0], key[1]);
  })));
  await new Promise(resolve => {
    const badge = new Image(); badge.onload = () => { images.brilliantBadge = badge; resolve(); };
    badge.onerror = () => resolve(); badge.src = MOVE_BADGE_SRC('brilliant');
  });
  return images;
}
function fitCanvasText(ctx, text, maxWidth) {
  let value = String(text || '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  while (value.length > 2 && ctx.measureText(value + '…').width > maxWidth) value = value.slice(0, -1);
  return value + '…';
}
function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + radius, y); ctx.lineTo(x + w - radius, y); ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius); ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h); ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius); ctx.lineTo(x, y + radius); ctx.quadraticCurveTo(x, y, x + radius, y); ctx.closePath();
}
function drawChessVideoFrame(ctx, chess, index, total, headers, boardStyle = 'green', lastMove = null, analysisItem = null, flipped = false, pieceImages = {}) {
  const W = 1280, H = 720, cell = 80, boardSize = cell * 8, boardX = 72, boardY = 40, panelX = 784;
  // Fond premium : dégradé profond, halos discrets et grain de lumière.
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#13241b'); bg.addColorStop(0.55, '#0c1711'); bg.addColorStop(1, '#070d0a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  let glow = ctx.createRadialGradient(110, 80, 10, 110, 80, 520); glow.addColorStop(0, 'rgba(141,216,255,.16)'); glow.addColorStop(1, 'rgba(141,216,255,0)'); ctx.fillStyle = glow; ctx.fillRect(0, 0, 760, 720);
  glow = ctx.createRadialGradient(1120, 660, 10, 1120, 660, 440); glow.addColorStop(0, 'rgba(129,182,76,.16)'); glow.addColorStop(1, 'rgba(129,182,76,0)'); ctx.fillStyle = glow; ctx.fillRect(640, 200, 640, 520);

  // Cadre de l'échiquier avec ombre portée.
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 42; ctx.shadowOffsetY = 20;
  roundedRectPath(ctx, boardX - 14, boardY - 14, boardSize + 28, boardSize + 28, 24); ctx.fillStyle = '#1c2b22'; ctx.fill();
  ctx.restore();
  roundedRectPath(ctx, boardX - 14, boardY - 14, boardSize + 28, boardSize + 28, 24); ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 2; ctx.stroke();

  const board = chess.board();
  const palette = { 'wood-dark':['#ead7bd','#68452f'], walnut:['#e4cba7','#533a2b'], green:['#eeeed2','#769656'], obsidian:['#aeb4bd','#343a40'], classic:['#f0d9b5','#b58863'] };
  const squares = state.settings.lightSquare && state.settings.darkSquare ? [state.settings.lightSquare, state.settings.darkSquare] : (palette[boardStyle] || palette.green);
  ctx.save(); roundedRectPath(ctx, boardX, boardY, boardSize, boardSize, 10); ctx.clip();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const x = boardX + c * cell, y = boardY + r * cell;
    ctx.fillStyle = (r + c) % 2 === 0 ? squares[0] : squares[1]; ctx.fillRect(x, y, cell, cell);
    const sourceR = flipped ? 7 - r : r, sourceC = flipped ? 7 - c : c;
    const squareName = 'abcdefgh'[sourceC] + String(8 - sourceR);
    if (lastMove && (squareName === lastMove.from || squareName === lastMove.to)) {
      ctx.fillStyle = squareName === lastMove.to ? 'rgba(184,217,107,.52)' : 'rgba(232,214,107,.38)'; ctx.fillRect(x, y, cell, cell);
    }
    const piece = board[sourceR][sourceC];
    if (piece) {
      const img = pieceImages[piece.color + piece.type];
      if (img) {
        ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
        ctx.drawImage(img, x + 6, y + 5, 68, 68); ctx.restore();
      } else {
        // Repli graphique neutre (aucun glyphe Unicode) : pastille aux couleurs de la pièce.
        ctx.beginPath(); ctx.arc(x + 40, y + 40, 24, 0, Math.PI * 2); ctx.fillStyle = piece.color === 'w' ? 'rgba(250,248,240,.92)' : 'rgba(18,24,20,.92)'; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = piece.color === 'w' ? 'rgba(20,30,24,.38)' : 'rgba(255,255,255,.35)'; ctx.stroke();
      }
    }
    if (r === 7) { ctx.fillStyle = (sourceR + sourceC) % 2 === 0 ? 'rgba(20,30,24,.55)' : 'rgba(255,255,255,.72)'; ctx.font = '700 12px Arial'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText('abcdefgh'[sourceC], x + 6, y + cell - 5); }
    if (c === 0) { ctx.fillStyle = (sourceR + sourceC) % 2 === 0 ? 'rgba(20,30,24,.55)' : 'rgba(255,255,255,.72)'; ctx.font = '700 12px Arial'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(String(8 - sourceR), x + 6, y + 5); }
  }
  ctx.restore();

  // Panneau de droite.
  const mark = pieceImages.wn;
  if (mark) ctx.drawImage(mark, panelX, 50, 38, 38);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#eef5ea'; ctx.font = '800 19px Manrope,Arial'; ctx.fillText('ChessAnalyx', panelX + 48, 77);
  ctx.fillStyle = '#8dd8ff'; ctx.font = '800 11px Arial'; ctx.fillText('PGN TO VIDEO', panelX + 48, 95);

  ctx.fillStyle = 'rgba(255,255,255,.07)'; roundedRectPath(ctx, panelX, 120, 440, 118, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = '#f3f8f0'; ctx.font = '700 25px Manrope,Arial'; ctx.fillText(fitCanvasText(ctx, headers.White || t('Blancs'), 390), panelX + 20, 162);
  ctx.fillStyle = '#8fa397'; ctx.font = '600 12px Arial'; ctx.fillText('VS', panelX + 20, 183);
  ctx.fillStyle = '#f3f8f0'; ctx.font = '700 25px Manrope,Arial'; ctx.fillText(fitCanvasText(ctx, headers.Black || t('Noirs'), 390), panelX + 20, 216);

  ctx.fillStyle = '#8fa397'; ctx.font = '700 11px Arial'; ctx.fillText(headers.Event ? fitCanvasText(ctx, String(headers.Event).toUpperCase(), 430) : t('PARTIE COMMENTÉE'), panelX, 270);
  ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(panelX, 286, 440, 1);

  ctx.fillStyle = '#9db0a3'; ctx.font = '700 13px Arial'; ctx.fillText(index === 0 ? t('POSITION INITIALE') : t(`COUP ${Math.ceil(index / 2)}${index % 2 ? '.' : '…'}  ·  ${index} / ${total}`), panelX, 332);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 64px Manrope,Arial'; ctx.fillText(lastMove?.san || '—', panelX, 404);
  if (lastMove?.san && lastMove.color === 'b') { ctx.fillStyle = '#8fa397'; ctx.font = '600 16px Arial'; ctx.fillText(t('trait aux Blancs'), panelX + 190, 398); }

  if (analysisItem?.cls) {
    const meta = CLASSES[analysisItem.cls] || { label: analysisItem.cls, color: '#8dd8ff' };
    ctx.font = '800 15px Arial'; const label = ` ${t(meta.label).toUpperCase()} `; const w = ctx.measureText(label).width + 28;
    const pillW = Math.max(120, w);
    roundedRectPath(ctx, panelX, 432, pillW, 38, 19); ctx.fillStyle = meta.color + '26'; ctx.fill(); ctx.strokeStyle = meta.color + '88'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = meta.color; ctx.fillText(label, panelX + 16, 457);
    if (analysisItem.cls === 'brilliant' && pieceImages.brilliantBadge) ctx.drawImage(pieceImages.brilliantBadge, panelX + pillW + 10, 433, 36, 36);
    if (analysisItem.bestSan && analysisItem.bestSan !== analysisItem.san) { ctx.fillStyle = '#b7c8ba'; ctx.font = '600 16px Arial'; ctx.fillText(t(`Meilleur coup : ${analysisItem.bestSan}`), panelX, 498); }
    else if (Number.isFinite(analysisItem.ew)) { ctx.fillStyle = '#b7c8ba'; ctx.font = '600 16px Arial'; ctx.fillText(t(`Évaluation : ${formatEval(analysisItem.ew, analysisItem.mate)}`), panelX, 498); }
  } else if (index === 0) {
    ctx.fillStyle = '#b7c8ba'; ctx.font = '600 17px Arial'; ctx.fillText(t('La partie commence. Chaque coup compte.'), panelX, 460);
  }

  // Barre de progression et pied de page.
  const barY = 574, ratio = total ? index / total : 0;
  roundedRectPath(ctx, panelX, barY, 440, 10, 5); ctx.fillStyle = 'rgba(255,255,255,.09)'; ctx.fill();
  if (ratio > 0) { roundedRectPath(ctx, panelX, barY, Math.max(10, 440 * ratio), 10, 5); const pg = ctx.createLinearGradient(panelX, 0, panelX + 440, 0); pg.addColorStop(0, '#81b64c'); pg.addColorStop(1, '#8dd8ff'); ctx.fillStyle = pg; ctx.fill(); }
  ctx.fillStyle = '#7f9487'; ctx.font = '600 13px Arial'; ctx.fillText(t(`${Math.round(ratio * 100)} % de la partie`), panelX, 612);
  ctx.fillStyle = '#7f9487'; ctx.font = '600 14px Arial'; ctx.fillText(t('ChessAnalyx · Comprends chaque coup.'), panelX, 680);
  ctx.textAlign = 'right'; ctx.fillText(headers.Result || '', panelX + 440, 680); ctx.textAlign = 'left';
}
async function exportGameMp4(game, triggerButton = $('#pgn-video-export')) {
  if (!premiumVideoAllowed()) return;
  const username = (activeChessAccount()?.username || '').toLowerCase();
  const flipped = !!(state.settings.autoOrientation && username && String(game.black || '').toLowerCase() === username);
  const { exportDynamicGameMp4 } = await import('./video-exporter.mjs');
  return exportDynamicGameMp4(game, {
    triggerButton,
    boardStyle: state.settings.boardStyle,
    flipped,
    toast
  });
}
$('#pgn-video-export')?.addEventListener('click',e=>{ const text=$('#pgn-input')?.value?.trim(); if(!text)return toast('Colle ou charge un PGN avant de créer la vidéo.','error'); const parsed=parseGamePgn(text); if(!parsed)return toast('PGN invalide ou sans coups.','error'); void exportGameMp4({pgn:text},e.currentTarget); });
$('#analysis-video-export')?.addEventListener('click',e=>{ if(!state.currentGame?.pgn && !state.currentChess)return toast('Charge une partie avant de créer la vidéo.','error'); const pgn = state.currentGame?.pgn || state.currentChess?.pgn?.(); if(!pgn)return toast('PGN indisponible.','error'); void exportGameMp4({ ...state.currentGame, pgn, analysis: state.analysis, accuracy: state.accuracy }, e.currentTarget); });
$('#games-table-body')?.addEventListener('click',e=>{ const b=e.target.closest('[data-video-game]'); if(!b)return; const game=state.games.find(g=>g.id===b.dataset.videoGame); if(game) void exportGameMp4(game,b); });
$('#export-all-pgn')?.addEventListener('click',async e=>{
  const button=e.currentTarget; if(!state.user)return; setBusy(button,true,'Chargement de toutes les parties…');
  try {
    const usernames=[...new Set(Object.values(chessAccounts()).map(a=>(a?.username||'').toLowerCase()).filter(Boolean))];
    const map=new Map(); for(const b of Object.values(state.buckets)) for(const g of (b.games||[])) map.set(g.id,g);
    let cursor=null;
    if(usernames.length){ for(;;){ const accountFilter=usernames.length===1?where('accountUsername','==',usernames[0]):where('accountUsername','in',usernames); const q=[accountFilter,orderBy('endTime','desc'),limit(500)]; if(cursor)q.push(startAfter(cursor)); const snap=await getDocs(query(gamesRef(),...q)); if(snap.empty)break; for(const d of snap.docs){if(!map.has(d.id))map.set(d.id,{id:d.id,...d.data()});} button.textContent=`Chargement… ${formatNumber(map.size)} parties`; if(snap.docs.length<500)break; cursor=snap.docs.at(-1); } }
    const all=[...map.values()]; const pgns=all.filter(g=>g.pgn).map(g=>g.pgn.trim()); if(!pgns.length)throw new Error('Aucun PGN disponible à exporter.');
    const blob=new Blob([pgns.join('\n\n\n')+'\n'],{type:'application/x-chess-pgn'}); const url=URL.createObjectURL(blob); const a=document.createElement('a');a.href=url;a.download=`ChessAnalyx-toutes-les-parties-${pgns.length}.pgn`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast(`${pgns.length} parties exportées en un seul fichier PGN.`);
  } catch(err){toast(err.message||'Export impossible.','error')} finally{setBusy(button,false)}
});

/* Footer + PGN export */
(() => {
  const f = document.createElement('footer'); f.className = 'app-footer';
  f.innerHTML = 'Développé par <strong>ChessAnalyx</strong> · <a href="mailto:contact@chessanalyx.com">contact@chessanalyx.com</a>'; 
  document.querySelector('.page-container')?.insertAdjacentElement('afterend', f);
  $('#export-pgn')?.addEventListener('click', () => {
    const g = state.currentGame; if (!g?.pgn) return toast('Aucune partie à exporter.', 'error');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([g.pgn], { type: 'application/x-chess-pgn' }));
    a.download = 'chessanalyx-game.pgn'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  });
})();

/* Sélecteur de source + lecteur PGN */
(() => {
  state.addSource = 'chesscom';
  $$('#source-pick .source-opt').forEach(btn => btn.addEventListener('click', () => {
    state.addSource = btn.dataset.source;
    $$('#source-pick .source-opt').forEach(b => b.classList.toggle('active', b === btn));
    const li = state.addSource === 'lichess';
    $('#chess-username-label').textContent = li ? 'Pseudo Lichess' : 'Pseudo Chess.com';
    $('#source-prefix').textContent = li ? 'lichess.org/@/' : 'chess.com/member/';
  }));
  $('#pgn-file')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (f) $('#pgn-input').value = await f.text(); e.target.value = '';
  });
  $('#pgn-open')?.addEventListener('click', async () => {
    const text = $('#pgn-input').value.trim();
    if (!text) return toast('Colle un PGN ou charge un fichier.', 'error');
    const first = text.split(/\n\n(?=\[Event\s)/)[0];
    if (!parseGamePgn(first)) return toast('PGN invalide ou sans coups.', 'error');
    const hd = pgnHeaders(first); const id = 'pgn-' + await stableId(first);
    state.pgnGames ||= new Map();
    state.pgnGames.set(id, { id, pgn: first, source: 'pgn', white: hd.White || 'Blancs', black: hd.Black || 'Noirs', whiteElo: hd.WhiteElo || '', blackElo: hd.BlackElo || '',
      result: hd.Result || '*', playerResult: 'unknown', date: (hd.UTCDate || hd.Date || '').replace(/\./g, '-') || null, timeControl: hd.TimeControl || '—',
      opening: hd.Opening || 'Ouverture non renseignée', eco: hd.ECO || '', bookPly: 0, url: hd.Link || '', movesCount: quickMoveCount(first), reviewable: true,
      accountUsername: '', rated: false, fairPlay: false, rules: 'chess', whiteAvatar: '', blackAvatar: '' });
    openGame(id);
  });
  window.addEventListener('chessanalyx:open-pgn', async event => {
    const text = String(event.detail?.pgn || '').trim();
    if (!text) return;
    const first = text.split(/\n\n(?=\[Event\s)/)[0];
    if (!parseGamePgn(first)) return toast('PGN invalide ou sans coups.', 'error');
    const hd = pgnHeaders(first); const id = 'pgn-' + await stableId(first);
    state.pgnGames ||= new Map();
    state.pgnGames.set(id, { id, pgn: first, source: event.detail?.source || 'pgn', white: event.detail?.white || hd.White || 'Blancs', black: event.detail?.black || hd.Black || 'Noirs', whiteElo: hd.WhiteElo || '', blackElo: hd.BlackElo || '',
      result: hd.Result || '*', playerResult: 'unknown', date: (hd.UTCDate || hd.Date || '').replace(/\./g, '-') || null, timeControl: hd.TimeControl || '—',
      opening: hd.Opening || 'Ouverture non renseignée', eco: hd.ECO || '', bookPly: 0, url: hd.Link || '', movesCount: quickMoveCount(first), reviewable: true,
      accountUsername: '', rated: false, fairPlay: false, rules: 'chess', whiteAvatar: '', blackAvatar: '' });
    openGame(id);
  });
})();

// ============================================================================
// ÉNIGMES — bibliothèque quotidienne (Lichess CC0 + Chess.com), solveur local
// ============================================================================
const PUZZLE_THEME_LABELS = {
  fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', discoveredAttack: 'Attaque à la découverte', doubleCheck: 'Échec double',
  mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5',
  backRankMate: 'Mat du couloir', smotheredMate: 'Mat étouffé', sacrifice: 'Sacrifice', deflection: 'Déviation', attraction: 'Attraction',
  clearance: 'Dégagement', interference: 'Interférence', quietMove: 'Coup calme', defensiveMove: 'Défense', hangingPiece: 'Pièce en prise',
  trappedPiece: 'Pièce piégée', xRayAttack: 'Attaque rayons X', promotion: 'Promotion', zugzwang: 'Zugzwang', enPassant: 'Prise en passant',
  castling: 'Roque', advancedPawn: 'Pion avancé', kingsideAttack: 'Attaque côté roi', queensideAttack: 'Attaque côté dame', exposedKing: 'Roi exposé',
  rookEndgame: 'Finale de tours', pawnEndgame: 'Finale de pions', mate: 'Mat', endgame: 'Finale', middlegame: 'Milieu de partie', opening: 'Ouverture',
  advantage: 'Avantage', crushing: 'Position gagnante', equality: 'Égalité', oneMove: 'Un seul coup', short: 'Court', long: 'Long', brilliant: 'Coup brillant'
};
const PUZZLE_SOLVED_KEY = 'chessanalyx:puzzles-solved';
const PUZZLE_STATS_KEY = 'chessanalyx:puzzle-stats';
const PUZZLE_LIVE_KEY = 'chessanalyx:puzzles-live';
const puzzleLocalKey = (base, uid = auth.currentUser?.uid || 'guest') => `${base}:${uid}`;
const loadSolvedPuzzles = (uid = auth.currentUser?.uid || 'guest') => { try { return new Set(JSON.parse(localStorage.getItem(puzzleLocalKey(PUZZLE_SOLVED_KEY, uid)) || '[]')); } catch { return new Set(); } };
const saveSolvedPuzzles = (set, uid = auth.currentUser?.uid || 'guest') => { try { localStorage.setItem(puzzleLocalKey(PUZZLE_SOLVED_KEY, uid), JSON.stringify([...set].slice(-5000))); } catch {} };
// Statistiques distinctes : puzzle du jour Lichess, problème du jour Chess.com, entraînement libre.
const puzzleToday = () => new Date().toISOString().slice(0, 10);
const emptyDailySide = () => ({ played: 0, solved: 0, streak: 0, best: 0, lastDate: '', lastResult: '' });
function loadPuzzleStats(uid = auth.currentUser?.uid || 'guest') {
  const base = emptyPuzzleStats();
  try {
    const raw = JSON.parse(localStorage.getItem(puzzleLocalKey(PUZZLE_STATS_KEY, uid)) || 'null');
    if (!raw || typeof raw !== 'object') return base;
    for (const side of ['lichess', 'chesscom']) Object.assign(base.daily[side], raw.daily?.[side] || {});
    const tr = raw.training || {};
    base.training = { played: Number(tr.played) || 0, solved: Number(tr.solved) || 0, wrong: Number(tr.wrong) || 0, history: Array.isArray(tr.history) ? tr.history.slice(0, 80) : [] };
  } catch {}
  return base;
}
let puzzleCloudSaveTimer = null;
let puzzleCloudStatus = 'local';
let puzzleCloudReadyUid = null;
const savePuzzleStats = () => {
  try { localStorage.setItem(puzzleLocalKey(PUZZLE_STATS_KEY), JSON.stringify(puzzleState.stats)); } catch {}
  if (!auth.currentUser || !db) { puzzleCloudStatus = 'local'; return; }
  clearTimeout(puzzleCloudSaveTimer);
  puzzleCloudSaveTimer = setTimeout(() => { void persistPuzzleProgress(); }, 450);
};
async function persistPuzzleProgress() {
  const user = auth.currentUser; if (!user || puzzleCloudReadyUid !== user.uid) return;
  try {
    const ref = doc(db, 'users', user.uid, 'puzzleProgress', 'state');
    await setDoc(ref, { stats: puzzleState.stats, solved: mergeSolvedPuzzleIds([...puzzleState.solved]), updatedAt: serverTimestamp() }, { merge: true });
    puzzleCloudStatus = 'cloud';
    const badge = $('#puzzle-user-stats .pz-stats-saved'); if (badge) badge.innerHTML = '<i class="fa-solid fa-cloud-arrow-up"></i> Synchronisées avec ton compte';
  } catch (error) {
    puzzleCloudStatus = 'pending'; console.warn('Synchronisation des statistiques de puzzles impossible :', error);
    const badge = $('#puzzle-user-stats .pz-stats-saved'); if (badge) badge.innerHTML = '<i class="fa-solid fa-cloud"></i> En attente de synchronisation';
  }
}
async function syncPuzzleProgressFromCloud() {
  const user = auth.currentUser; if (!user) return;
  puzzleCloudReadyUid = null;
  puzzleState.stats = loadPuzzleStats(user.uid);
  puzzleState.solved = loadSolvedPuzzles(user.uid);
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'puzzleProgress', 'state'));
    if (auth.currentUser?.uid !== user.uid) return;
    if (snap.exists()) {
      const cloud = snap.data() || {};
      puzzleState.stats = mergePuzzleStats(puzzleState.stats, cloud.stats || {});
      puzzleState.solved = new Set(mergeSolvedPuzzleIds([...puzzleState.solved], cloud.solved));
    } else {
      // Migration unique des anciennes statistiques locales non cloisonnées, vers le premier compte connecté.
      try {
        const legacyStats = JSON.parse(localStorage.getItem(PUZZLE_STATS_KEY) || 'null');
        const legacySolved = JSON.parse(localStorage.getItem(PUZZLE_SOLVED_KEY) || '[]');
        if (legacyStats) puzzleState.stats = mergePuzzleStats(puzzleState.stats, legacyStats);
        if (Array.isArray(legacySolved)) puzzleState.solved = new Set(mergeSolvedPuzzleIds([...puzzleState.solved], legacySolved));
      } catch {}
    }
    puzzleCloudReadyUid = user.uid;
    try { localStorage.setItem(puzzleLocalKey(PUZZLE_STATS_KEY, user.uid), JSON.stringify(puzzleState.stats)); localStorage.setItem(puzzleLocalKey(PUZZLE_SOLVED_KEY, user.uid), JSON.stringify(mergeSolvedPuzzleIds([...puzzleState.solved]))); } catch {}
    puzzleCloudStatus = 'cloud';
    await persistPuzzleProgress();
    try { localStorage.removeItem(PUZZLE_STATS_KEY); localStorage.removeItem(PUZZLE_SOLVED_KEY); } catch {}
    if (state.currentPage === 'puzzles') renderPuzzleUserStats();
  } catch (error) {
    puzzleCloudStatus = 'pending'; console.warn('Lecture du progrès puzzle cloud impossible :', error);
  }
}
function shiftDay(dateStr, delta) {
  const d = new Date(`${dateStr}T00:00:00Z`); if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + delta); return d.toISOString().slice(0, 10);
}
function puzzleHash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const parseUciMove = uci => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) });
const puzzleState = {
  loaded: false, liveLoading: false, all: [], filter: { search: '', source: 'all', theme: 'all', sort: 'easy-old', min: 600, max: 2600 },
  shown: 24, solved: loadSolvedPuzzles(), stats: loadPuzzleStats(), modal: null, session: 0, searchTimer: null, lastLiveDate: ''
};
function normalizePuzzle(raw) {
  if (!raw?.i || !raw?.f || !raw?.m) return null;
  return { i: String(raw.i), s: raw.s === 'chesscom' ? 'chesscom' : 'lichess', f: String(raw.f), u: String(raw.u || ''), m: String(raw.m), r: Number(raw.r) || 1500, t: String(raw.t || ''), a: Number(raw.a) || Date.now(), d: String(raw.d || ''), k: raw.k === 'extra' ? 'extra' : 'daily', l: String(raw.l || ''), n: String(raw.n || '') };
}
const puzzleThemes = p => String(p.t || '').split(/\s+/).filter(Boolean);
const puzzleThemeLabel = key => PUZZLE_THEME_LABELS[key] ? t(PUZZLE_THEME_LABELS[key]) : '';
const puzzleSourceLabel = p => p.s === 'chesscom' ? 'Chess.com' : 'Lichess';
function formatPuzzleDay(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? dateStr : d.toLocaleDateString(getLocale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
function mergePuzzleList(list) {
  const byId = new Map(puzzleState.all.map(p => [p.i, p]));
  for (const p of list) if (p?.i) byId.set(p.i, { ...(byId.get(p.i) || {}), ...p });
  puzzleState.all = [...byId.values()];
}
// Renouvellement quotidien garanti même hors-ligne : un défi local par source est dérivé de la date du jour.
function ensureLocalDailies() {
  const today = puzzleToday();
  puzzleState.all = puzzleState.all.filter(p => !String(p.i).startsWith('local-'));
  const covered = new Set(puzzleState.all.filter(p => p.d === today && p.k !== 'extra').map(p => p.s));
  for (const source of ['lichess', 'chesscom']) {
    if (covered.has(source)) continue;
    // On privilégie les énigmes jamais publiées ; s'il n'y en a plus (ex. Chess.com hors ligne),
    // on fait tourner les énigmes déjà connues pour garantir un défi quotidien par source.
    const known = puzzleState.all.filter(p => p.s === source && p.d !== today);
    const pool = known.filter(p => !p.d);
    const candidates = pool.length ? pool : known;
    if (!candidates.length) continue;
    const pick = candidates[puzzleHash(`${today}:${source}`) % candidates.length];
    puzzleState.all.push({
      ...pick, i: `local-${source}-${today}`, d: today, a: Date.now(),
      n: pick.n || (source === 'lichess' ? 'Puzzle du jour · Lichess' : 'Problème du jour · Chess.com')
    });
  }
}
function loadLivePuzzleCache() {
  try {
    const cache = JSON.parse(localStorage.getItem(PUZZLE_LIVE_KEY) || 'null');
    const fresh = (cache?.puzzles || []).map(normalizePuzzle).filter(Boolean);
    // On garde les énigmes quotidiennes des 14 derniers jours (la bibliothèque s'enrichit chaque jour).
    const minDate = shiftDay(puzzleToday(), -14);
    mergePuzzleList(fresh.filter(p => !p.d || p.d >= minDate));
  } catch {}
}
function saveLivePuzzleCache(puzzles, date) {
  try {
    const cache = JSON.parse(localStorage.getItem(PUZZLE_LIVE_KEY) || 'null');
    const byId = new Map((cache?.puzzles || []).map(p => [p.i, p]));
    for (const p of puzzles) byId.set(p.i, p);
    const kept = [...byId.values()].sort((a, b) => (Number(!!b.d) - Number(!!a.d)) || String(b.d).localeCompare(String(a.d)) || (b.a - a.a)).slice(0, 3500);
    localStorage.setItem(PUZZLE_LIVE_KEY, JSON.stringify({ date, savedAt: Date.now(), puzzles: kept }));
  } catch {}
}
async function initPuzzlesPage() {
  if (!puzzleState.loaded) {
    const { default: seedPuzzles } = await import('./data/puzzles-seed.js');
    puzzleState.all = seedPuzzles.map(normalizePuzzle).filter(Boolean);
    puzzleState.loaded = true;
    loadLivePuzzleCache();
    ensureLocalDailies();
    renderPuzzleShell();
  } else {
    ensureLocalDailies();
    renderPuzzleShell();
  }
  void refreshLivePuzzles();
}
// Récupère les énigmes du jour en direct (mises en cache par la fonction Netlify) et les fusionne avec la bibliothèque locale.
async function refreshLivePuzzles() {
  if (puzzleState.liveLoading || !navigator.onLine) return;
  puzzleState.liveLoading = true;
  try {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 5500);
    const day = puzzleToday();
    const res = await fetch(`/.netlify/functions/puzzles-daily?d=${day}`, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (!res.ok) return;
    const data = await res.json();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(data.date || '')) ? data.date : day;
    const fresh = (data.puzzles || []).map(normalizePuzzle).filter(Boolean);
    if (!fresh.length) return;
    // Les énigmes reçues portent la date du serveur pour garantir le renouvellement quotidien.
    for (const p of fresh) if (!p.d || p.d === date) p.d = date;
    puzzleState.lastLiveDate = date;
    saveLivePuzzleCache(fresh, date);
    mergePuzzleList(fresh);
    ensureLocalDailies();
    if (state.currentPage === 'puzzles') { renderPuzzleShell(); if (puzzleState.modal) renderPuzzleModal(); }
  } catch {}
  finally { puzzleState.liveLoading = false; }
}
function puzzleDailies() {
  const dated = puzzleState.all.filter(p => p.d);
  if (!dated.length) return [];
  const official = dated.filter(p => p.k !== 'extra');
  const pool = official.length ? official : dated;
  const latest = pool.reduce((max, p) => p.d > max ? p.d : max, '');
  // Toutes les énigmes du lot quotidien restent accessibles ; la carte d'accueil en met trois en avant.
  return pool.filter(p => p.d === latest).sort((a, b) => (a.r - b.r)
    || (a.s === 'lichess' ? -1 : 1) || String(a.i).localeCompare(String(b.i)));
}
function filteredPuzzles() {
  const f = puzzleState.filter, term = f.search.trim().toLowerCase();
  const list = puzzleState.all.filter(p => {
    if (f.source !== 'all' && p.s !== f.source) return false;
    if (f.theme !== 'all' && !puzzleThemes(p).includes(f.theme)) return false;
    if (p.r < f.min || p.r > f.max) return false;
    if (!term) return true;
    return `${p.i} ${p.n} ${p.l} ${p.s} ${p.t}`.toLowerCase().includes(term);
  });
  const cmp = {
    'easy-old': (a, b) => (a.r - b.r) || (a.a - b.a) || a.i.localeCompare(b.i),
    'old-easy': (a, b) => (a.a - b.a) || (a.r - b.r) || a.i.localeCompare(b.i),
    'hard-easy': (a, b) => (b.r - a.r) || (a.a - b.a) || a.i.localeCompare(b.i),
    daily: (a, b) => (Number(!!b.d) - Number(!!a.d)) || String(b.d).localeCompare(String(a.d)) || (a.r - b.r) || (a.a - b.a)
  }[f.sort] || ((a, b) => a.r - b.r);
  return list.sort(cmp);
}
function renderPuzzleShell() {
  const all = puzzleState.all;
  const ratings = all.map(p => p.r);
  const total = $('#puzzle-stat-total'), daily = $('#puzzle-stat-daily'), range = $('#puzzle-stat-range');
  if (total) total.textContent = formatNumber(all.length);
  if (daily) daily.textContent = formatNumber(puzzleDailies().length);
  if (range) range.textContent = ratings.length ? `${Math.min(...ratings)}–${Math.max(...ratings)}` : '—';
  const navCount = $('#puzzles-count'); if (navCount) navCount.textContent = formatNumber(all.length);
  // Thèmes tactiques utiles pour le filtre.
  const counts = new Map();
  for (const p of all) for (const key of puzzleThemes(p)) if (PUZZLE_THEME_LABELS[key]) counts.set(key, (counts.get(key) || 0) + 1);
  const select = $('#puzzle-theme');
  if (select) {
    const current = puzzleState.filter.theme;
    select.innerHTML = '<option value="all">Tous les thèmes</option>' + [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([key, n]) => `<option value="${key}">${escapeHTML(t(PUZZLE_THEME_LABELS[key]))} (${n})</option>`).join('');
    select.value = counts.has(current) ? current : 'all'; if (!counts.has(current)) puzzleState.filter.theme = 'all';
  }
  ['source', 'sort'].forEach(key => { const el = $(`#puzzle-${key}`); if (el) el.value = puzzleState.filter[key]; });
  const search = $('#puzzle-search'); if (search && search.value !== puzzleState.filter.search) search.value = puzzleState.filter.search;
  const minR = $('#puzzle-min-rating'), maxR = $('#puzzle-max-rating');
  if (minR) minR.value = puzzleState.filter.min; if (maxR) maxR.value = puzzleState.filter.max;
  const minL = $('#puzzle-min-label'), maxL = $('#puzzle-max-label');
  if (minL) minL.textContent = puzzleState.filter.min; if (maxL) maxL.textContent = puzzleState.filter.max;
  renderPuzzleDaily(); renderPuzzleUserStats(); renderPuzzleList();
}
// Statistiques officielles distinctes pour chaque rendez-vous quotidien et pour l'entraînement libre.
function recordPuzzleResult(m, solved) {
  if (!m || m.recorded) return;
  m.recorded = true;
  const stats = puzzleState.stats, p = m.p, today = puzzleToday();
  if (p.d === today) {
    const side = stats.daily[p.s] || (stats.daily[p.s] = emptyDailySide());
    side.history = Array.isArray(side.history) ? side.history : [];
    // Une tentative officielle par puzzle et par compte : les 200 énigmes du jour comptent séparément.
    if (side.history.some(item => item.id === p.i && item.d === today)) return;
    side.history.unshift({ d: today, id: p.i, ok: !!solved });
    side.history = side.history.slice(0, 1000);
    side.played = Math.max(0, Number(side.played) || 0) + 1;
    if (solved) side.solved = Math.max(0, Number(side.solved) || 0) + 1;
    if (solved && side.lastSolvedDate !== today) {
      side.streak = side.lastSolvedDate === shiftDay(today, -1) ? (side.streak || 0) + 1 : 1;
      side.lastSolvedDate = today;
      side.best = Math.max(side.best || 0, side.streak || 0);
    }
    side.lastDate = today;
    side.lastResult = solved || side.lastSolvedDate === today ? 'solved' : 'failed';
  } else {
    const tr = stats.training;
    tr.played += 1; if (solved) tr.solved += 1; tr.wrong += Math.max(0, m.wrong || 0);
    tr.history = [{ d: today, id: p.i, ok: !!solved, r: p.r, s: p.s, t: p.t }, ...(tr.history || [])].slice(0, 80);
  }
  savePuzzleStats();
  renderPuzzleUserStats();
}
function puzzleSideStats(source) {
  const side = puzzleState.stats.daily[source] || emptyDailySide();
  const today = puzzleToday();
  const doneToday = side.lastSolvedDate === today;
  return {
    today: doneToday ? 'solved' : (side.lastDate === today ? 'failed' : 'todo'),
    streak: doneToday || side.lastSolvedDate === shiftDay(today, -1) ? side.streak : 0,
    best: side.best || 0, solved: side.solved || 0, played: side.played || 0,
    rate: side.played ? Math.round(side.solved / side.played * 100) : 0
  };
}
function renderPuzzleUserStats() {
  const root = $('#puzzle-user-stats'); if (!root) return;
  const li = puzzleSideStats('lichess'), cc = puzzleSideStats('chesscom'), tr = puzzleState.stats.training;
  const trRate = tr.played ? Math.round(tr.solved / tr.played * 100) : 0;
  // 7 derniers jours d'entraînement libre (pastilles).
  const dayMap = new Map(); for (const h of tr.history || []) { const cur = dayMap.get(h.d) || { ok: 0, ko: 0 }; if (h.ok) cur.ok++; else cur.ko++; dayMap.set(h.d, cur); }
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = shiftDay(puzzleToday(), i - 6); const v = dayMap.get(d);
    const cls = !v ? 'none' : v.ok && !v.ko ? 'ok' : v.ok && v.ko ? 'mix' : 'ko';
    const label = new Date(`${d}T12:00:00Z`).toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
    return `<i class="pz-week-dot ${cls}" title="${escapeHTML(label)} · ${v ? `${v.ok} ✓ / ${v.ko} ✗` : '—'}"></i>`;
  }).join('');
  const sideCard = (kind, source, title, icon, s) => {
    const badge = s.today === 'solved' ? '<span class="pz-stat-today ok"><i class="fa-solid fa-circle-check"></i> Résolu aujourd\'hui</span>' : s.today === 'failed' ? '<span class="pz-stat-today ko"><i class="fa-solid fa-circle-xmark"></i> Manqué aujourd\'hui</span>' : '<span class="pz-stat-today todo"><i class="fa-regular fa-clock"></i> À résoudre aujourd\'hui</span>';
    return `<article class="puzzle-stat-card ${kind}">
      <div class="pz-stat-head"><span class="pz-stat-icon"><i class="fa-solid ${icon}"></i></span><div><strong>${escapeHTML(title)}</strong><small>${source === 'lichess' ? 'Lichess · renouvelé chaque jour' : 'Chess.com · renouvelé chaque jour'}</small></div>${badge}</div>
      <div class="pz-stat-grid">
        <div><b>${formatNumber(s.streak)}</b><span>Série en cours</span></div>
        <div><b>${formatNumber(s.best)}</b><span>Meilleure série</span></div>
        <div><b>${formatNumber(s.solved)}</b><span>Résolus</span></div>
        <div><b>${s.played ? `${s.rate} %` : '—'}</b><span>Taux de réussite</span></div>
      </div>
    </article>`;
  };
  root.innerHTML = `<div class="puzzle-user-stats-head"><div><span class="eyebrow">TES STATISTIQUES D'ÉNIGMES</span><h2>Tes performances, séparément pour chaque défi.</h2></div><span class="pz-stats-saved"><i class="fa-solid fa-cloud"></i> ${puzzleCloudStatus === 'cloud' ? 'Synchronisées avec ton compte' : puzzleCloudStatus === 'pending' ? 'En attente de synchronisation' : 'Enregistrées sur cet appareil'}</span></div>
    <div class="puzzle-stat-cards">
      ${sideCard('lichess', 'lichess', 'Puzzle du jour · Lichess', 'fa-puzzle-piece', li)}
      ${sideCard('chesscom', 'chesscom', 'Problème du jour · Chess.com', 'fa-chess-board', cc)}
      <article class="puzzle-stat-card training">
        <div class="pz-stat-head"><span class="pz-stat-icon"><i class="fa-solid fa-dumbbell"></i></span><div><strong>Entraînement libre</strong><small>Bibliothèque complète · hors défis du jour</small></div><span class="pz-stat-today free"><i class="fa-solid fa-infinity"></i> Illimité</span></div>
        <div class="pz-stat-grid">
          <div><b>${formatNumber(tr.solved)}</b><span>Énigmes résolues</span></div>
          <div><b>${tr.played ? `${trRate} %` : '—'}</b><span>Taux de réussite</span></div>
          <div><b>${formatNumber(tr.played)}</b><span>Sessions jouées</span></div>
          <div><b>${formatNumber(tr.wrong)}</b><span>Erreurs commises</span></div>
        </div>
        <div class="pz-stat-week"><span>7 derniers jours</span><div>${week}</div></div>
      </article>
    </div>`;
  translateTree(root);
}
function renderPuzzleDaily() {
  const root = $('#puzzle-daily-card'); if (!root) return;
  const dailies = puzzleDailies();
  if (!dailies.length) { root.innerHTML = '<div class="chart-empty">Aucune énigme du jour disponible pour le moment.</div>'; return; }
  const day = formatPuzzleDay(dailies[0].d);
  root.innerHTML = `<div class="puzzle-daily-head"><span class="puzzle-day-pill"><i class="fa-solid fa-calendar-day"></i> ÉNIGME DU JOUR</span><span class="puzzle-daily-date">${escapeHTML(day)}</span></div>
    <div class="puzzle-daily-items">${dailies.slice(0, 3).map(p => {
      const solved = puzzleState.solved.has(p.i);
      const title = p.n || (p.s === 'lichess' ? 'Composition tactique Lichess' : 'Énigme quotidienne Chess.com');
      const themes = puzzleThemes(p).map(puzzleThemeLabel).filter(Boolean).slice(0, 2);
      const dailyKind = p.s === 'chesscom' ? 'Problème du jour' : 'Puzzle du jour';
      return `<button type="button" class="puzzle-daily-item${solved ? ' solved' : ''}" data-puzzle-open="${escapeHTML(p.i)}">
        <span class="puzzle-daily-thumb">${miniBoardMarkup(p.f)}</span>
        <span class="puzzle-daily-info"><span class="puzzle-daily-source">${p.s === 'chesscom' ? '<img src="images/chesscom-mark.svg" alt="" />' : '<img src="images/lichess-mark.svg" alt="" />'} ${dailyKind} · ${puzzleSourceLabel(p)} ${solved ? '<em><i class="fa-solid fa-check"></i> Résolu</em>' : ''}</span><strong>${escapeHTML(title)}</strong><small>Niveau ${formatNumber(p.r)}${themes.length ? ` · ${escapeHTML(themes.join(' · '))}` : ''}</small><span class="puzzle-play-link">Jouer l'énigme <i class="fa-solid fa-arrow-right"></i></span></span>
      </button>`;
    }).join('')}</div>`;
}
function renderPuzzleList() {
  const list = $('#puzzle-list'), count = $('#puzzle-count'), more = $('#puzzle-load-more');
  if (!list) return;
  const filtered = filteredPuzzles(); const visible = filtered.slice(0, puzzleState.shown);
  if (count) count.textContent = `${formatNumber(filtered.length)} énigme${filtered.length > 1 ? 's' : ''} sur ${formatNumber(puzzleState.all.length)}`;
  const note = document.querySelector('.puzzle-order-note');
  if (note) note.textContent = { 'easy-old': 'Tri : facile → difficile, ancien → récent', 'old-easy': 'Tri : ancien → récent, facile → difficile', 'hard-easy': 'Tri : difficile → facile', daily: 'Tri : énigmes du jour d\'abord' }[puzzleState.filter.sort] || '';
  if (!visible.length) {
    list.innerHTML = '<div class="puzzle-empty"><i class="fa-solid fa-puzzle-piece"></i><strong>Aucune énigme ne correspond à ces filtres</strong><p>Élargis la plage de niveau ou réinitialise les filtres pour retrouver toute la bibliothèque.</p></div>';
    if (more) more.hidden = true; return;
  }
  list.innerHTML = visible.map(p => {
    const solved = puzzleState.solved.has(p.i);
    const labels = puzzleThemes(p).map(puzzleThemeLabel).filter(Boolean);
    const primary = labels.filter(l => !['Court', 'Long', 'Milieu de partie', 'Finale', 'Position gagnante', 'Avantage'].includes(l));
    const shownThemes = (primary.length ? primary : labels).slice(0, 3);
    const title = p.n || `${puzzleSourceLabel(p)} #${p.i.replace(/^[a-z]+-/, '')}`;
    const added = p.a ? new Date(p.a).toLocaleDateString(getLocale(), { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    return `<button type="button" class="puzzle-card${solved ? ' solved' : ''}" data-puzzle-open="${escapeHTML(p.i)}">
      <span class="puzzle-card-thumb">${miniBoardMarkup(p.f, { flipped: String(p.f).split(' ')[1] === 'b' })}</span>
      <span class="puzzle-card-body">
        <span class="puzzle-card-top"><span class="puzzle-source-badge ${p.s}">${p.s === 'chesscom' ? '<img src="images/chesscom-mark.svg" alt="" />' : '<img src="images/lichess-mark.svg" alt="" />'} ${puzzleSourceLabel(p)}</span><span class="puzzle-rating-badge"><i class="fa-solid fa-gauge-high"></i> ${formatNumber(p.r)} Elo</span>${p.d ? '<span class="puzzle-daily-badge"><i class="fa-solid fa-star"></i> Du jour</span>' : ''}${solved ? '<span class="puzzle-solved-badge"><i class="fa-solid fa-check"></i> Résolue</span>' : ''}</span>
        <strong class="puzzle-card-title">${escapeHTML(title)}</strong>
        <span class="puzzle-tags">${shownThemes.map(t => `<i>${escapeHTML(t)}</i>`).join('')}</span>
        <span class="puzzle-card-meta"><span>${p.m.split(/\s+/).length} demi-coups</span>${added ? `<span>Ajoutée le ${escapeHTML(added)}</span>` : ''}<span class="puzzle-card-open">Résoudre <i class="fa-solid fa-arrow-right"></i></span></span>
      </span>
    </button>`;
  }).join('');
  if (more) { const remaining = filtered.length - visible.length; more.hidden = remaining <= 0; more.textContent = `Afficher plus d'énigmes (${formatNumber(remaining)} restantes)`; }
}
function puzzleBoardMarkup(m) {
  const board = m.chess.board();
  const styleKey = BOARD_STYLES[state.settings.boardStyle] ? state.settings.boardStyle : 'wood-dark';
  const palette = BOARD_STYLES[styleKey] || BOARD_STYLES['wood-dark'];
  const ranks = m.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = m.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const targets = new Map((m.targets || []).map(t => [t.to, t]));
  let cells = '';
  for (const r of ranks) for (const c of files) {
    const piece = board[r][c]; const isDark = (r + c) % 2 === 1; const sq = 'abcdefgh'[c] + (8 - r);
    const cls = ['pz-square', isDark ? 'dark' : 'light'];
    if (m.selected === sq) cls.push('selected');
    if (m.hint === sq) cls.push('hint');
    if (m.lastMove && m.lastMove.from === sq) cls.push('last-from');
    if (m.lastMove && m.lastMove.to === sq) cls.push('last-to');
    if (targets.has(sq)) cls.push(piece ? 'target-capture' : 'target');
    if (m.chess.inCheck() && piece?.type === 'k' && piece.color === m.chess.turn()) cls.push('in-check');
    cells += `<button type="button" class="${cls.join(' ')}" data-pz-sq="${sq}" aria-label="Case ${sq}">${piece ? `<img src="${pieceSrc(piece.color, piece.type)}" alt="" draggable="false" />` : ''}${targets.has(sq) && !piece ? '<i class="pz-dot"></i>' : ''}${targets.has(sq) && piece ? '<i class="pz-ring"></i>' : ''}${(m.flipped ? c === 7 : c === 0) ? `<small class="pz-coord">${8 - r}</small>` : ''}${(m.flipped ? r === 0 : r === 7) ? `<small class="pz-coord file">${'abcdefgh'[c]}</small>` : ''}</button>`;
  }
  return `<div class="pz-board${m.shake ? ' shake' : ''}" style="--ml:${palette.light};--ms:${palette.dark}" role="grid" aria-label="Échiquier de l'énigme">${cells}</div>`;
}
function openPuzzleModal(id) {
  const p = puzzleState.all.find(item => item.i === id); if (!p) return;
  let chess; try { chess = new Chess(p.f); } catch { return toast('Position de puzzle illisible.', 'error'); }
  let setupMove = null;
  if (p.u) { try { setupMove = chess.move(parseUciMove(p.u)); } catch {} }
  const solution = p.m.split(/\s+/).filter(Boolean);
  if (!solution.length) return toast('Solution du puzzle indisponible.', 'error');
  const solverColor = chess.turn();
  puzzleState.modal = {
    p, chess, initialFen: p.f, solution, step: 0, solverColor, flipped: solverColor === 'b', selected: null, targets: [],
    lastMove: setupMove ? { from: setupMove.from, to: setupMove.to } : null, status: 'playing', message: 'À toi de jouer : trouve le meilleur coup.', attempts: 0,
    wrong: 0, hints: 0, recorded: false,
    hint: null, auto: false, token: ++puzzleState.session, promo: null, shake: false
  };
  renderPuzzleModal();
  const dialog = $('#puzzle-solver-overlay .puzzle-modal'); dialog?.focus({ preventScroll: true });
}
function closePuzzleModal() {
  puzzleState.session++; puzzleState.modal = null;
  const root = $('#puzzle-modal-root'); if (root) root.innerHTML = '';
  document.body.classList.remove('puzzle-modal-open');
}
function patchDom(old, next) {
  if (old.nodeType !== next.nodeType || old.nodeName !== next.nodeName) { old.replaceWith(next); return; }
  if (old.nodeType !== 1) { if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue; return; }
  for (const { name } of [...old.attributes]) if (!next.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  const before = [...old.childNodes], after = [...next.childNodes];
  after.forEach((node, i) => before[i] ? patchDom(before[i], node) : old.appendChild(node));
  before.slice(after.length).forEach(node => node.remove());
}
function renderPuzzleModal() {
  const root = $('#puzzle-modal-root'), m = puzzleState.modal; if (!root) return;
  if (!m) { root.innerHTML = ''; document.body.classList.remove('puzzle-modal-open'); return; }
  document.body.classList.add('puzzle-modal-open');
  const p = m.p, labels = puzzleThemes(p).map(puzzleThemeLabel).filter(Boolean);
  const solved = m.status === 'solved', revealed = m.status === 'revealed';
  const promo = m.promo ? `<div class="pz-promo" role="group" aria-label="Choisir une pièce de promotion">${[['q', 'Dame'], ['r', 'Tour'], ['b', 'Fou'], ['n', 'Cavalier']].map(([code, label]) => `<button type="button" data-pz-promo="${code}" title="Promouvoir en ${label}"><img src="${pieceSrc(m.chess.turn(), code)}" alt="${label}" /></button>`).join('')}</div>` : '';
  const history = m.solution.slice(0, m.step).map((uci, i) => {
    let san = uci; try { const tmp = new Chess(m.solverColor === 'w' ? m.chess.fen() : m.chess.fen()); san = uci; } catch {}
    return `<span class="pz-move ${i % 2 === 0 ? 'mine' : 'opp'}">${escapeHTML(uciToSanAtStep(m, i))}</span>`;
  }).join('');
  const html = `<div class="puzzle-solver-overlay${solved ? ' is-solved' : ''}" id="puzzle-solver-overlay">
    <section class="puzzle-modal" role="dialog" aria-modal="true" aria-labelledby="pz-title" tabindex="-1">
      <button type="button" class="puzzle-modal-close" data-pz-close aria-label="Fermer l'énigme"><i class="fa-solid fa-xmark"></i></button>
      <div class="puzzle-modal-board-col">
        <div class="puzzle-modal-board-wrap"><span class="pz-side-tag">${m.solverColor === 'w' ? 'Trait aux Blancs' : 'Trait aux Noirs'}</span>${puzzleBoardMarkup(m)}${promo}${solved ? '<div class="pz-solved-stamp"><i class="fa-solid fa-check"></i> Résolue</div>' : revealed ? '<div class="pz-solved-stamp revealed"><i class="fa-solid fa-eye"></i> Solution</div>' : ''}</div>
        <div class="pz-actions"><button type="button" class="button button-outline button-small" data-pz-hint><i class="fa-solid fa-lightbulb"></i> Indice</button><button type="button" class="button button-outline button-small" data-pz-solution><i class="fa-solid fa-eye"></i> Solution</button><button type="button" class="button button-outline button-small" data-pz-reset><i class="fa-solid fa-rotate-left"></i> Recommencer</button></div>
      </div>
      <div class="puzzle-modal-info">
        <div class="puzzle-modal-badges"><span class="puzzle-source-badge ${p.s}">${p.s === 'chesscom' ? '<img src="images/chesscom-mark.svg" alt="" />' : '<img src="images/lichess-mark.svg" alt="" />'} ${puzzleSourceLabel(p)}</span><span class="puzzle-rating-badge"><i class="fa-solid fa-gauge-high"></i> ${formatNumber(p.r)} Elo</span>${p.d ? '<span class="puzzle-daily-badge"><i class="fa-solid fa-star"></i> Du jour</span>' : ''}</div>
        <h2 id="pz-title">${escapeHTML(p.n || `Énigme ${puzzleSourceLabel(p)}`)}</h2>
        <p class="pz-sub">${p.d ? `Énigme du jour du ${escapeHTML(formatPuzzleDay(p.d))} · ` : ''}Les Blancs et les Noirs jouent le meilleur coup. À toi de trouver la combinaison !</p>
        <div class="pz-status ${solved ? 'ok' : revealed ? 'revealed' : m.shake ? 'bad' : ''}" aria-live="polite"><i class="fa-solid ${solved ? 'fa-circle-check' : revealed ? 'fa-eye' : m.shake ? 'fa-circle-xmark' : m.auto ? 'fa-hourglass-half' : 'fa-chess-knight'}"></i><span>${escapeHTML(m.message)}</span></div>
        <div class="pz-progress"><div><span>Progression</span><strong>${Math.min(m.step, m.solution.length)} / ${m.solution.length} demi-coups</strong></div><div class="pz-progress-track"><i style="width:${Math.round(Math.min(m.step, m.solution.length) / m.solution.length * 100)}%"></i></div></div>
        ${history ? `<div class="pz-line"><span>Ligne jouée</span><div>${history}</div></div>` : ''}
        <div class="pz-tags">${labels.slice(0, 6).map(t => `<i>${escapeHTML(t)}</i>`).join('')}</div>
        ${p.d || p.l ? `<a class="pz-source-link" href="${escapeHTML(p.l || '#')}" target="_blank" rel="noopener noreferrer">${p.s === 'chesscom' ? 'Voir sur Chess.com' : 'Voir sur Lichess'} <i class="fa-solid fa-arrow-up-right-from-square"></i></a>` : ''}
        ${solved || revealed ? `<button type="button" class="button button-primary pz-next-puzzle" data-pz-next><i class="fa-solid fa-arrow-right"></i> Énigme suivante</button>` : ''}
      <div class="pz-tip"><i class="fa-solid fa-circle-info"></i> Le coup de mise en place de l'adversaire est déjà joué. Clique sur une pièce puis sur sa case d'arrivée.</div>
      </div>
    </section>
  </div>`;
  // Mise à jour ciblée : le plateau et les pièces inchangées restent en place (ni flash ni retour visuel).
  const tpl = document.createElement('template'); tpl.innerHTML = html.trim();
  if (root.firstElementChild && root.dataset.pz === String(m.token)) patchDom(root.firstElementChild, tpl.content.firstElementChild);
  else { root.replaceChildren(tpl.content); root.dataset.pz = String(m.token); }
}
function uciToSanAtStep(m, index) {
  // Rejoue la ligne depuis la position de départ du solveur pour afficher des coups lisibles (Cxf7, O-O…).
  try {
    const c = new Chess(m.initialFen);
    if (m.p.u) c.move(parseUciMove(m.p.u));
    for (let i = 0; i <= index; i++) { const mv = c.move(parseUciMove(m.solution[i])); if (i === index) return mv?.san || m.solution[i]; }
  } catch {}
  return m.solution[index] || '';
}
function updatePuzzleStatusOnly(m) {
  const status = $('#puzzle-solver-overlay .pz-status');
  if (!status) return;
  status.className = 'pz-status bad';
  status.innerHTML = `<i class="fa-solid fa-circle-xmark"></i><span>${escapeHTML(m.message)}</span>`;
}
function puzzleWrong(m, attempt) {
  if (puzzleState.race?.active) {
    puzzleState.race.lives--;
    playMoveSound('blunder');
    if (puzzleState.race.lives <= 0) {
      endPuzzleRace('Plus de vies !');
      return;
    }
    advancePuzzleRace();
    return;
  }
  m.attempts++; m.wrong = (m.wrong || 0) + 1; m.selected = null; m.targets = []; m.hint = null; m.shake = false; m.auto = false;
  m.message = m.attempts >= 3 ? "Toujours pas : utilise l'indice ou observe les pièces non défendues et les cases de mat." : "Ce n'est pas le coup attendu. Vérifie les échecs, les captures et les menaces.";
  // Ne pas reconstruire le modal/échiquier pour une simple erreur : cela provoquait un flash et un saut visuel.
  let bad = null; if (attempt) try { bad = m.chess.move(attempt); } catch {}
  if (bad) { m.bad = true; m.prev = m.lastMove; m.lastMove = { from: bad.from, to: bad.to }; m.message = 'Ce n’est pas le coup attendu. Touche l’échiquier pour réessayer.'; renderPuzzleModal(); }
  updatePuzzleStatusOnly(m);
}
async function playPuzzleMove(from, to, promotion = '') {
  const m = puzzleState.modal; if (!m || m.auto || m.status !== 'playing') return;
  const uci = from + to + (promotion || '');
  let mates = false; try { const t = new Chess(m.chess.fen()); t.move({ from, to, promotion: promotion || undefined }); mates = t.isCheckmate(); } catch {}
  if (uci !== m.solution[m.step] && !mates) { puzzleWrong(m, { from, to, promotion: promotion || undefined }); return; }
  if (mates) m.step = m.solution.length - 1;
  let played; try { played = m.chess.move({ from, to, promotion: promotion || undefined }); } catch {}
  if (!played) { puzzleWrong(m); return; }
  m.lastMove = { from: played.from, to: played.to }; m.selected = null; m.targets = []; m.hint = null; m.promo = null; m.shake = false; m.attempts = 0; m.step++;
  playMoveSound(soundForMove(played));
  if (m.step >= m.solution.length) { markPuzzleSolved(m); return; }
  m.auto = true; m.message = 'Bien joué ! L’adversaire répond…'; renderPuzzleModal();
  const token = m.token;
  setTimeout(() => {
    if (puzzleState.modal !== m || m.token !== token) return;
    let reply = null; try { reply = m.chess.move(parseUciMove(m.solution[m.step])); } catch {}
    m.lastMove = reply ? { from: reply.from, to: reply.to } : m.lastMove; m.step++; m.auto = false;
    if (reply) playMoveSound(soundForMove(reply));
    if (m.step >= m.solution.length) { markPuzzleSolved(m); return; }
    m.message = 'À toi de jouer : poursuis la combinaison.'; renderPuzzleModal();
  }, 520);
}
function awardPuzzleLearningXP(amount = 10) {
  let progress = {}; try { progress = JSON.parse(localStorage.getItem('chessanalyx-learning-progress-v1') || '{}'); } catch {}
  progress = recordLearningActivity(progress, { amount, reason: 'puzzle' });
  try { localStorage.setItem('chessanalyx-learning-progress-v1', JSON.stringify(progress)); } catch {}
  window.dispatchEvent(new CustomEvent('chessanalyx:progress', { detail: { ...progress, amount, reason: 'puzzle' } }));
  const level = Math.floor(progress.xp / 250) + 1;
  if ($('#play-xp')) $('#play-xp').textContent = `${progress.xp} XP · Niveau ${level}`;
  if ($('#learn-xp')) $('#learn-xp').textContent = `${progress.xp} XP`;
}
function markPuzzleSolved(m) {
  m.status = 'solved'; m.auto = false; m.selected = null; m.targets = []; m.hint = null;
  m.message = m.attempts === 0 ? 'Énigme résolue sans erreur ! Tactique maîtrisée.' : 'Énigme résolue ! Rejoue-la pour ancrer le motif.';
  if (!puzzleState.solved.has(m.p.i)) { puzzleState.solved.add(m.p.i); saveSolvedPuzzles(puzzleState.solved); awardPuzzleLearningXP(10); }
  recordPuzzleResult(m, true);
  playMoveSound('end');
  if (puzzleState.race?.active) {
    puzzleState.race.score++;
    setTimeout(() => { if (puzzleState.race?.active) advancePuzzleRace(); }, 380);
    return;
  }
  renderPuzzleModal(); renderPuzzleList(); renderPuzzleDaily();
}
function stopPuzzleRaceTimer() {
  if (puzzleState.race?.timer) clearInterval(puzzleState.race.timer);
}
function endPuzzleRace(reason = 'Temps écoulé !') {
  stopPuzzleRaceTimer();
  const r = puzzleState.race;
  if (!r) return;
  r.active = false;
  const best = Math.max(Number(localStorage.getItem('ca-puzzle-race-best') || 0), r.score);
  try { localStorage.setItem('ca-puzzle-race-best', String(best)); } catch {}
  if (puzzleState.modal) {
    puzzleState.modal.status = 'solved';
    puzzleState.modal.message = `🏁 Mode Course terminé (${reason}) · Score : ${r.score} · Record : ${best}`;
    renderPuzzleModal();
  }
  toast(`Course terminée : ${r.score} problème(s) résolu(s) ! Record : ${best}`);
}
function advancePuzzleRace() {
  const r = puzzleState.race; if (!r?.active) return;
  const pool = [...puzzleState.all].sort((a, b) => (a.r || 1500) - (b.r || 1500));
  const next = pool[r.index % pool.length];
  r.index += Math.max(1, Math.floor(pool.length / 60));
  if (next) {
    openPuzzleModal(next.i);
    if (puzzleState.modal) {
      const m = Math.floor(r.secondsLeft / 60), s = String(r.secondsLeft % 60).padStart(2, '0');
      puzzleState.modal.message = `🏁 COURSE · ⏱️ ${m}:${s} · Score : ${r.score} · ${'❤️'.repeat(r.lives)}`;
      renderPuzzleModal();
    }
  }
}
function startPuzzleRace() {
  if (!puzzleState.all?.length) return toast('Chargement des problèmes en cours…', 'error');
  stopPuzzleRaceTimer();
  puzzleState.race = { active: true, score: 0, lives: 3, secondsLeft: 180, index: 0, timer: null };
  puzzleState.race.timer = setInterval(() => {
    const r = puzzleState.race;
    if (!r?.active) return stopPuzzleRaceTimer();
    r.secondsLeft--;
    if (r.secondsLeft <= 0) { endPuzzleRace('Temps écoulé !'); return; }
    if (puzzleState.modal) {
      const m = Math.floor(r.secondsLeft / 60), s = String(r.secondsLeft % 60).padStart(2, '0');
      puzzleState.modal.message = `🏁 COURSE · ⏱️ ${m}:${s} · Score : ${r.score} · ${'❤️'.repeat(r.lives)}`;
      updatePuzzleStatusOnly(puzzleState.modal);
    }
  }, 1000);
  advancePuzzleRace();
}
function revealPuzzleSolution() {
  const m = puzzleState.modal; if (!m || m.auto) return;
  if (m.bad) { m.chess.undo(); m.bad = false; m.lastMove = m.prev; }
  if (m.status === 'solved') return;
  m.auto = true; m.selected = null; m.targets = []; m.hint = null; m.promo = null; m.message = 'Solution en cours d’affichage…';
  renderPuzzleModal();
  const token = m.token;
  const advance = () => {
    if (puzzleState.modal !== m || m.token !== token) return;
    if (m.step >= m.solution.length) {
      m.auto = false; m.status = 'revealed'; m.message = 'Solution complète affichée. Recommence pour la retrouver seul.';
      recordPuzzleResult(m, false); renderPuzzleModal(); return;
    }
    let mv = null; try { mv = m.chess.move(parseUciMove(m.solution[m.step])); } catch {}
    m.lastMove = mv ? { from: mv.from, to: mv.to } : m.lastMove; m.step++; renderPuzzleModal();
    setTimeout(advance, 640);
  };
  advance();
}
function bindPuzzleEvents() {
  const page = $('#page-puzzles'); if (!page) return;
  page.addEventListener('click', event => {
    const open = event.target.closest('[data-puzzle-open]');
    if (open) { openPuzzleModal(open.dataset.puzzleOpen); return; }
    if (event.target.closest('#puzzle-race-btn')) { startPuzzleRace(); return; }
    if (event.target.closest('#puzzle-random')) {
      const pool = filteredPuzzles(); const pick = pool[Math.floor(Math.random() * pool.length)] || puzzleState.all[Math.floor(Math.random() * puzzleState.all.length)];
      if (pick) openPuzzleModal(pick.i); return;
    }
    if (event.target.closest('#puzzle-start-easy')) {
      const f = puzzleState.filter; f.sort = 'easy-old'; const el = $('#puzzle-sort'); if (el) el.value = 'easy-old';
      const first = filteredPuzzles()[0]; if (first) openPuzzleModal(first.i); else toast('Aucune énigme dans cette sélection.', 'error'); return;
    }
    if (event.target.closest('#puzzle-start-daily')) { const d = puzzleDailies()[0]; if (d) openPuzzleModal(d.i); return; }
    if (event.target.closest('#puzzle-load-more')) { puzzleState.shown += 24; renderPuzzleList(); return; }
    if (event.target.closest('#puzzle-reset-filters')) {
      puzzleState.filter = { search: '', source: 'all', theme: 'all', sort: 'easy-old', min: 600, max: 2600 }; puzzleState.shown = 24; renderPuzzleShell(); return;
    }
  });
  $('#puzzle-search')?.addEventListener('input', event => {
    const value = event.target.value; clearTimeout(puzzleState.searchTimer);
    puzzleState.searchTimer = setTimeout(() => { puzzleState.filter.search = value; puzzleState.shown = 24; renderPuzzleList(); }, 160);
  });
  $('#puzzle-source')?.addEventListener('change', event => { puzzleState.filter.source = event.target.value; puzzleState.shown = 24; renderPuzzleList(); });
  $('#puzzle-theme')?.addEventListener('change', event => { puzzleState.filter.theme = event.target.value; puzzleState.shown = 24; renderPuzzleList(); });
  $('#puzzle-sort')?.addEventListener('change', event => { puzzleState.filter.sort = event.target.value; puzzleState.shown = 24; renderPuzzleList(); });
  const onRange = () => {
    let min = Number($('#puzzle-min-rating')?.value || 600), max = Number($('#puzzle-max-rating')?.value || 2600);
    if (min > max - 50) { if (document.activeElement?.id === 'puzzle-min-rating') { min = Math.max(600, max - 50); $('#puzzle-min-rating').value = min; } else { max = Math.min(2600, min + 50); $('#puzzle-max-rating').value = max; } }
    puzzleState.filter.min = min; puzzleState.filter.max = max;
    if ($('#puzzle-min-label')) $('#puzzle-min-label').textContent = min; if ($('#puzzle-max-label')) $('#puzzle-max-label').textContent = max;
    puzzleState.shown = 24; renderPuzzleList();
  };
  $('#puzzle-min-rating')?.addEventListener('input', onRange); $('#puzzle-max-rating')?.addEventListener('input', onRange);

  const root = $('#puzzle-modal-root');
  root?.addEventListener('click', event => {
    const m = puzzleState.modal;
    if (event.target.closest('[data-pz-close]')) { closePuzzleModal(); return; }
    if (!m) return;
    if (event.target.closest('[data-pz-reset]')) { openPuzzleModal(m.p.i); return; }
    if (event.target.closest('[data-pz-next]')) {
      const ordered = filteredPuzzles();
      const currentIndex = ordered.findIndex(p => p.i === m.p.i);
      const next = ordered.slice(currentIndex + 1).find(p => !puzzleState.solved.has(p.i))
        || ordered.find(p => !puzzleState.solved.has(p.i) && p.i !== m.p.i)
        || ordered.find(p => p.i !== m.p.i);
      if (next) openPuzzleModal(next.i);
      else { closePuzzleModal(); toast('Tu as terminé cette sélection. Élargis les filtres pour continuer.'); }
      return;
    }
    if (event.target.closest('[data-pz-hint]') && !m.bad) {
      if (m.auto || m.status !== 'playing') return;
      const expected = m.solution[m.step] || ''; const from = expected.slice(0, 2);
      const piece = m.chess.get(from);
      m.hint = from; m.hints = (m.hints || 0) + 1; m.selected = null; m.targets = []; m.shake = false;
      m.message = piece ? `Indice : concentre-toi sur la pièce en ${from}.` : 'Indice : observe les cases autour du roi adverse.';
      renderPuzzleModal(); return;
    }
    if (event.target.closest('[data-pz-solution]')) { revealPuzzleSolution(); return; }
    const promoBtn = event.target.closest('[data-pz-promo]');
    if (promoBtn && m.promo) { const { from, to } = m.promo; m.promo = null; void playPuzzleMove(from, to, promoBtn.dataset.pzPromo); return; }
    const sq = event.target.closest('[data-pz-sq]')?.dataset.pzSq;
    if (m.bad) { if (sq) { m.chess.undo(); m.bad = false; m.lastMove = m.prev; m.message = 'À toi de jouer.'; renderPuzzleModal(); } return; }
    if (!sq || m.auto || m.status !== 'playing') return;
    if (m.promo) { m.promo = null; renderPuzzleModal(); return; }
    if (m.selected && m.targets.some(t => t.to === sq)) {
      const options = m.targets.filter(t => t.to === sq);
      if (options.some(t => t.promotion)) { m.promo = { from: m.selected, to: sq }; renderPuzzleModal(); return; }
      void playPuzzleMove(m.selected, sq); return;
    }
    const piece = m.chess.get(sq);
    if (piece && piece.color === m.chess.turn()) {
      m.selected = sq; m.targets = m.chess.moves({ square: sq, verbose: true }); m.hint = null; m.shake = false;
      m.message = 'Choisis la case d’arrivée.'; renderPuzzleModal();
    } else if (m.selected) { m.selected = null; m.targets = []; renderPuzzleModal(); }
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && puzzleState.modal) closePuzzleModal(); });
}

// ============================================================================
// MESSAGERIE — un fil privé par joueur, boîte de réception unique côté admin
// ============================================================================
const supportState = { thread: null, messages: [], pollTimer: null, loading: false, adminThreads: [], adminActive: null, adminThread: null, adminMessages: [] };
const supportThreadRef = uid => doc(db, 'supportThreads', uid);
const supportMessagesCol = uid => collection(db, 'supportThreads', uid, 'messages');
function chatTime(value) {
  let d = null;
  if (value && typeof value.toDate === 'function') d = value.toDate();
  else if (value && typeof value.seconds === 'number') d = new Date(value.seconds * 1000);
  else if (value) d = new Date(value);
  if (!d || Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(getLocale(), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function updateMessageBadge(unread = supportState.thread?.userUnread || 0) {
  const badge = $('#messages-nav-count'); if (!badge) return;
  const count = Math.max(0, Number(unread) || 0);
  badge.textContent = count ? String(count) : '';
  badge.classList.toggle('hidden', !count);
}
function stopMessagePolling() { clearInterval(supportState.pollTimer); supportState.pollTimer = null; }
function startMessagePolling() {
  stopMessagePolling();
  supportState.pollTimer = setInterval(() => { if (state.currentPage === 'messages' && state.user && document.visibilityState === 'visible') void loadUserMessages({ silent: true }); }, 15000);
}
async function loadUserMessageSummary() {
  if (!state.user) return;
  try { const snap = await getDoc(supportThreadRef(state.user.uid)); if (snap.exists()) { supportState.thread = snap.data(); updateMessageBadge(snap.data().userUnread || 0); } } catch {}
}
async function openMessagesPage() {
  if (!state.user) return;
  await loadUserMessages();
  startMessagePolling();
}
async function loadUserMessages({ silent = false } = {}) {
  if (!state.user || supportState.loading) return;
  supportState.loading = true;
  const uid = state.user.uid;
  try {
    const threadSnap = await getDoc(supportThreadRef(uid));
    const thread = threadSnap.exists() ? threadSnap.data() : null;
    let messages = [];
    if (thread) {
      const snap = await getDocs(query(supportMessagesCol(uid), orderBy('createdAt', 'asc'), limit(300)));
      messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    supportState.thread = thread; supportState.messages = messages;
    const unread = Number(thread?.userUnread) || 0;
    updateMessageBadge(unread);
    renderUserMessages();
    if (thread && unread > 0) {
      supportState.thread = { ...thread, userUnread: 0 };
      updateMessageBadge(0);
      setDoc(supportThreadRef(uid), { userUnread: 0, userReadAt: serverTimestamp() }, { merge: true }).catch(() => {});
    }
  } catch (error) {
    console.warn('Messagerie :', error);
    if (!silent) {
      const list = $('#messages-list');
      if (list) list.innerHTML = `<div class="messages-empty"><i class="fa-solid fa-triangle-exclamation"></i><strong>Messagerie momentanément indisponible</strong><p>${escapeHTML(error?.message || 'Vérifie ta connexion puis réessaie.')}</p></div>`;
    }
  } finally { supportState.loading = false; }
}
function renderUserMessages() {
  const list = $('#messages-list'), sub = $('#messages-thread-sub'); if (!list) return;
  const thread = supportState.thread, messages = supportState.messages || [];
  if (!thread || !messages.length) {
    if (sub) sub.textContent = 'Aucun message pour le moment.';
    list.innerHTML = `<div class="messages-empty"><i class="fa-regular fa-comments"></i><strong>La conversation commence ici</strong><p>Une question sur ton abonnement, un bug, une idée d'amélioration ? Envoie ton premier message.</p></div>`;
    return;
  }
  if (sub) sub.textContent = `${thread.subject || 'Conversation'} · ${messages.length} message${messages.length > 1 ? 's' : ''}`;
  const wasNearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  list.innerHTML = messages.map(m => {
    const mine = m.sender !== 'admin';
    return `<article class="chat-message ${mine ? 'from-user' : 'from-admin'}">
      <div class="chat-avatar">${mine ? '<i class="fa-solid fa-user"></i>' : '<img src="images/chessanalyx-mark.svg" alt="" />'}</div>
      <div class="chat-bubble-wrap"><div class="chat-meta"><strong>${mine ? 'Vous' : 'Équipe ChessAnalyx'}</strong><time>${escapeHTML(chatTime(m.createdAt))}</time></div><div class="chat-bubble">${escapeHTML(m.text || '').replace(/\n/g, '<br>')}</div></div>
    </article>`;
  }).join('');
  if (wasNearBottom || !list.dataset.scrolled) { list.scrollTop = list.scrollHeight; list.dataset.scrolled = '1'; }
}
function bindMessageEvents() {
  const form = $('#message-form'); if (!form) return;
  const counter = $('#message-chars'), text = $('#message-text');
  text?.addEventListener('input', () => { if (counter) counter.textContent = `${text.value.length} / 4000`; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!state.user) return toast('Connexion requise.', 'error');
    const subject = $('#message-subject').value.trim(), category = $('#message-category').value || 'general', body = $('#message-text').value.trim();
    if (!subject) return toast('Indique un objet pour ton message.', 'error');
    if (body.length < 2) return toast('Écris ton message avant de l’envoyer.', 'error');
    const btn = $('#message-send'); setBusy(btn, true, 'Envoi…');
    try {
      const uid = state.user.uid;
      const first = !supportState.thread;
      const msgRef = doc(supportMessagesCol(uid));
      await setDoc(msgRef, { sender: 'user', text: body, createdAt: serverTimestamp() });
      const threadPatch = { subject, category, userName: displayName(state.user), userEmail: state.user.email || '', lastMessage: body.slice(0, 180), lastSender: 'user', updatedAt: serverTimestamp(), adminUnread: increment(1), userUnread: 0 };
      if (first) threadPatch.createdAt = serverTimestamp();
      await setDoc(supportThreadRef(uid), threadPatch, { merge: true });
      $('#message-text').value = ''; if (counter) counter.textContent = '0 / 4000';
      if (first) $('#message-subject').value = subject;
      toast('Message envoyé à l’équipe ChessAnalyx.');
      supportState.loading = false;
      await loadUserMessages({ silent: true });
    } catch (error) { console.warn('Envoi message :', error); toast('Impossible d’envoyer le message pour le moment. Réessaie.', 'error'); }
    finally { setBusy(btn, false); }
  });
  $('#messages-refresh')?.addEventListener('click', async event => { const btn = event.currentTarget; setBusy(btn, true, 'Actualisation…'); await loadUserMessages(); setBusy(btn, false); });
}
$('#message-text')?.addEventListener('input', () => { const c = $('#message-chars'); if (c) c.textContent = `${$('#message-text').value.length} / 4000`; });

// --- Administration : boîte de réception unique et réponses ---
async function loadAdminThreads() {
  const listEl = $('#admin-thread-list'); if (!listEl || !auth.currentUser) return;
  try {
    const data = await adminRequest('support-chat', { action: 'list' });
    supportState.adminThreads = data.threads || [];
    renderAdminThreadList();
    if (supportState.adminActive && supportState.adminThreads.some(t => t.uid === supportState.adminActive)) {
      // Garde le fil ouvert ; le rafraîchissement manuel recharge les messages.
    } else if (supportState.adminActive) {
      supportState.adminActive = null; supportState.adminThread = null; supportState.adminMessages = []; renderAdminConversation();
    }
  } catch (error) { listEl.innerHTML = `<div class="chat-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>${escapeHTML(error.message || 'Messages indisponibles.')}</p></div>`; }
}
function renderAdminThreadList() {
  const listEl = $('#admin-thread-list'); if (!listEl) return;
  const threads = supportState.adminThreads || [];
  if (!threads.length) { listEl.innerHTML = '<div class="chat-empty"><i class="fa-regular fa-comments"></i><p>Aucune conversation pour le moment. Les messages des joueurs apparaîtront ici.</p></div>'; return; }
  listEl.innerHTML = threads.map(t => {
    const initial = String(t.userName || t.userEmail || 'J').charAt(0).toUpperCase();
    return `<button type="button" class="admin-thread-item${supportState.adminActive === t.uid ? ' active' : ''}${Number(t.adminUnread) > 0 ? ' unread' : ''}" data-admin-thread="${escapeHTML(t.uid)}">
      <span class="admin-thread-avatar">${initial}</span>
      <span class="admin-thread-copy"><span class="admin-thread-top"><strong>${escapeHTML(t.userName || 'Joueur')}</strong><time>${escapeHTML(chatTime(t.updatedAt))}</time></span><span class="admin-thread-subject">${escapeHTML(t.subject || 'Sans objet')}${Number(t.adminUnread) > 0 ? ` <b class="admin-unread-dot">${Number(t.adminUnread)}</b>` : ''}</span><small>${escapeHTML(t.lastSender === 'admin' ? 'Vous : ' : '')}${escapeHTML(t.lastMessage || '')}</small></span>
    </button>`;
  }).join('');
}
async function openAdminThread(uid) {
  if (!uid) return;
  supportState.adminActive = uid;
  renderAdminThreadList();
  const box = $('#admin-thread-messages'); if (box) box.innerHTML = '<div class="chat-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>Chargement de la conversation…</p></div>';
  try {
    const data = await adminRequest('support-chat', { action: 'thread', uid });
    supportState.adminActive = uid; supportState.adminThread = data.thread || null; supportState.adminMessages = data.messages || [];
    renderAdminConversation();
    void loadAdminThreads();
  } catch (error) { if (box) box.innerHTML = `<div class="chat-empty"><i class="fa-solid fa-triangle-exclamation"></i><p>${escapeHTML(error.message)}</p></div>`; }
}
function renderAdminConversation() {
  const head = $('#admin-thread-head'), box = $('#admin-thread-messages'), form = $('#admin-reply-form');
  const t = supportState.adminThread, msgs = supportState.adminMessages || [];
  if (!t || !supportState.adminActive) {
    if (head) head.innerHTML = '<strong>Sélectionne une conversation</strong><span>Les messages des joueurs apparaissent ici.</span>';
    if (box) box.innerHTML = '<div class="chat-empty"><i class="fa-regular fa-comments"></i><p>Aucune conversation ouverte.</p></div>';
    form?.classList.add('hidden'); return;
  }
  if (head) head.innerHTML = `<div><strong>${escapeHTML(t.subject || 'Conversation')}</strong><span>${escapeHTML(t.userName || 'Joueur')} · ${escapeHTML(t.userEmail || '')}${t.category ? ` · ${escapeHTML(({ general: 'Question générale', billing: 'Abonnement & paiement', bug: 'Problème technique', idea: 'Suggestion' })[t.category] || t.category)}` : ''}</span></div><span class="admin-thread-count">${msgs.length} message${msgs.length > 1 ? 's' : ''}</span>`;
  if (box) box.innerHTML = msgs.map(m => {
    const fromAdmin = m.sender === 'admin';
    return `<article class="chat-message ${fromAdmin ? 'from-admin' : 'from-user'}"><div class="chat-avatar">${fromAdmin ? '<img src="images/chessanalyx-mark.svg" alt="" />' : '<i class="fa-solid fa-user"></i>'}</div><div class="chat-bubble-wrap"><div class="chat-meta"><strong>${fromAdmin ? 'Équipe ChessAnalyx' : escapeHTML(t.userName || 'Joueur')}</strong><time>${escapeHTML(chatTime(m.createdAt))}</time></div><div class="chat-bubble">${escapeHTML(m.text || '').replace(/\n/g, '<br>')}</div></div></article>`;
  }).join('') || '<div class="chat-empty"><p>Cette conversation est vide.</p></div>';
  if (box) box.scrollTop = box.scrollHeight;
  form?.classList.remove('hidden');
}
function bindAdminChatEvents() {
  $('#admin-thread-list')?.addEventListener('click', event => { const btn = event.target.closest('[data-admin-thread]'); if (btn) void openAdminThread(btn.dataset.adminThread); });
  $('#admin-msg-refresh')?.addEventListener('click', async event => {
    const btn = event.currentTarget; setBusy(btn, true, 'Actualisation…');
    await loadAdminThreads(); if (supportState.adminActive) await openAdminThread(supportState.adminActive);
    setBusy(btn, false);
  });
  $('#admin-reply-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const uid = supportState.adminActive, textEl = $('#admin-reply-text'), text = textEl?.value.trim() || '';
    if (!uid) return; if (!text) return toast('Écris une réponse avant de l’envoyer.', 'error');
    const btn = $('#admin-reply-send'); setBusy(btn, true, 'Envoi…');
    try {
      await adminRequest('support-chat', { action: 'reply', uid, text });
      textEl.value = ''; toast('Réponse envoyée au joueur.');
      await openAdminThread(uid);
    } catch (error) { toast(error.message || 'Réponse impossible.', 'error'); }
    finally { setBusy(btn, false); }
  });
}

// ---------------- Langue (répertoire lang/ : fr.js, en.js) ----------------
bindPuzzleEvents(); bindMessageEvents(); bindAdminChatEvents();
initI18n();
try { applySettings(); } catch (error) { console.warn('Préférences initiales :', error); }
if (matchMedia('(min-width: 761px) and (prefers-reduced-motion: no-preference)').matches && !navigator.connection?.saveData) initAuthScene3D();
$$('[data-lang-choice]').forEach(button => button.addEventListener('click', () => setLang(button.dataset.langChoice)));
onLangChange(code => {
  state.settings.lang = code;
  if (state.user) { try { saveProfile({ settings: { lang: code } }); } catch {} renderAll(); renderPlanUI(); }
});

// Installation PWA : ChessAnalyx reste la même webapp, installable sur les appareils compatibles.
let deferredInstallPrompt = null;
const installNotice = $('#app-install-notice');
const installButton = $('#app-install-button');
const isIOSInstall = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches;
const installedFlag = v => { try { if (v === undefined) return localStorage.getItem('ca-installed') === '1'; v ? localStorage.setItem('ca-installed', '1') : localStorage.removeItem('ca-installed'); } catch {} return false; };
if (installNotice) installNotice.hidden = window.matchMedia('(display-mode: standalone)').matches || installedFlag();
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault(); deferredInstallPrompt = event; installedFlag(false); // proposée par le navigateur = pas installée
  if (installNotice) installNotice.hidden = false;
});
window.addEventListener('appinstalled', () => { installedFlag(true); deferredInstallPrompt = null; if (installNotice) installNotice.hidden = true; toast('ChessAnalyx est installée sur ton appareil.'); });
if (isIOSInstall && installNotice && !installedFlag()) installNotice.hidden = false;
installButton?.addEventListener('click', async () => {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    if (choice?.outcome === 'accepted') { deferredInstallPrompt = null; /* appinstalled confirme l'installation réelle */ }
  } else if (isIOSInstall) {
    toast('Sur iPhone/iPad : touche Partager, puis « Sur l’écran d’accueil ».');
  } else {
    toast('Ouvre le menu de ton navigateur et choisis « Installer ChessAnalyx » ou « Ajouter à l’écran d’accueil ».');
  }
});
if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) { installedFlag(true); if (installNotice) installNotice.hidden = true; }
$('#app-install-dismiss')?.addEventListener('click', () => { installedFlag(true); if (installNotice) installNotice.hidden = true; });
navigator.getInstalledRelatedApps?.().then(apps => { if (apps.length) { installedFlag(true); if (installNotice) installNotice.hidden = true; } }).catch(() => {});
