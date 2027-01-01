import { Chess } from './vendor/chess.js';
import { BOT_PROFILES, FEATURED_BOTS } from './bot-profiles.mjs';
import { botAvatar, renderBotGallery } from './bots-ui.mjs';
import { getPieceSrc } from './board-theme.mjs';
import { recordLearningActivity } from './progress-utils.mjs';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, doc, collection, query, orderBy, limit, onSnapshot, getDoc } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
export { BOT_PROFILES, FEATURED_BOTS };

const $ = (s, root = document) => root.querySelector(s);
const FILES = 'abcdefgh';

class BotEngine {
  constructor() { this.worker = null; this.ready = false; this.waiters = []; this.searchResolve = null; this.lines = []; this.startTimer = null; }
  async start() {
    if (this.ready) return;
    if (!this.worker) {
      this.worker = new Worker(new URL('./vendor/stockfish/stockfish-19-lite-single.js', import.meta.url));
      this.worker.onmessage = ({ data }) => this.onLine(String(data));
      this.worker.onerror = () => this.fail(new Error('Stockfish ne peut pas démarrer sur cet appareil.'));
    }
    await new Promise((resolve, reject) => {
      this.startTimer = setTimeout(() => reject(new Error('Le moteur met trop de temps à démarrer.')), 25000);
      this.waiters.push(() => { clearTimeout(this.startTimer); this.startTimer = null; resolve(); });
      this.send('uci');
      this._reject = reject;
    });
  }
  send(command) { this.worker?.postMessage(command); }
  onLine(line) {
    if (line.includes('uciok')) { this.send('setoption name MultiPV value 4'); this.send('isready'); }
    else if (line.includes('readyok') && !this.ready) { this.ready = true; this.waiters.splice(0).forEach(fn => fn()); }
    else if (line.startsWith('info ')) {
      const depth = Number(line.match(/\bdepth (\d+)/)?.[1] || 0);
      const multipv = Number(line.match(/\bmultipv (\d+)/)?.[1] || 1);
      const pv = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/)?.[1];
      if (pv) this.lines[multipv - 1] = { depth, pv };
    } else if (line.startsWith('bestmove')) {
      const best = line.split(/\s+/)[1];
      const result = this.searchResolve; this.searchResolve = null;
      if (result) result({ best, lines: this.lines.filter(Boolean) });
    }
  }
  fail(error) { this.waiters = []; clearTimeout(this.startTimer); this.startTimer = null; this._reject?.(error); }
  async move(fen, bot) {
    await this.start();
    this.lines = [];
    this.send(`setoption name Skill Level value ${bot.skill}`);
    if (bot.limitStrength === false) {
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name MultiPV value 1');
    } else {
      this.send('setoption name MultiPV value 4');
      this.send('setoption name UCI_LimitStrength value true');
      this.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, bot.elo))}`);
    }
    this.send(`setoption name Contempt value ${bot.contempt || 0}`);
    this.send(`position fen ${fen}`);
    const maxDepth = bot.limitStrength === false ? 16 : Math.min(14, bot.depth);
    const moveMs = bot.limitStrength === false ? 1200 : Math.max(180, 150 + bot.depth * 90);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.send('stop'); this.searchResolve = null; reject(new Error('Le moteur n’a pas répondu à temps.')); }, 20000);
      this.searchResolve = value => { clearTimeout(timer); resolve(value); };
      this.send(`go depth ${maxDepth} movetime ${moveMs}`);
    });
  }
  stop() { try { this.worker?.terminate(); } catch {} this.worker = null; this.ready = false; }
}

const xpKey = 'chessanalyx-learning-progress-v1';
function awardXP(amount, reason) {
  let data = {}; try { data = JSON.parse(localStorage.getItem(xpKey) || '{}'); } catch {}
  data = recordLearningActivity(data, { amount, reason });
  try { localStorage.setItem(xpKey, JSON.stringify(data)); } catch {}
  window.dispatchEvent(new CustomEvent('chessanalyx:progress', { detail: { ...data, amount, reason } }));
  renderXP();
}
function renderXP() {
  let data = {}; try { data = JSON.parse(localStorage.getItem(xpKey) || '{}'); } catch {}
  const xp = Math.max(0, Number(data.xp) || 0), level = Math.floor(xp / 250) + 1;
  const el = $('#play-xp'); if (el) el.textContent = `${xp} XP · Niveau ${level}`;
}

export function initPlayPage() {
  const root = $('#play-workspace'); if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  const game = new Chess();
  const engine = new BotEngine();
  const state = {
    game, mode: 'bot', bot: FEATURED_BOTS[0], playerSide: 'w', botSide: 'b',
    selected: null, flipped: false, clock: 300, remaining: { w: 300, b: 300 },
    increment: 0, timer: null, lastTick: 0, thinking: false, over: false,
    started: false, roomCode: null, roomData: null, roomUnsub: null, chatUnsub: null,
    onlineBusy: false, onlineTimer: null, presenceTimer: null,
    onlineLastMoveAt: 0, onlineBaseClocks: null, onlineFlagClaimed: false,
    uciHistory: [], userArrows: []
  };

  const board = $('#play-board');
  const status = $('#play-status');
  const moveList = $('#play-moves');

  const arrowsAllowed = () => {
    if (state.mode === 'bot') return true;
    if (state.mode === 'online') return state.over && state.roomData?.status === 'finished';
    return state.over;
  };

  function syncLiveHumanFlag() {
    const liveHuman = (state.mode === 'online' && state.roomData?.status === 'active') || (state.mode === 'local' && !state.over && state.started);
    document.body.dataset.liveHumanGame = liveHuman ? '1' : '0';
    if (liveHuman) state.userArrows = [];
  }

  function showBotQuote(event = 'start') {
    const card = $('#play-bot-card');
    if (!card) return;
    card.classList.toggle('hidden', state.mode !== 'bot');
    if (state.mode !== 'bot') return;
    const b = state.bot;
    const img = $('#play-bot-portrait');
    if (img) img.src = botAvatar(b);
    if ($('#play-bot-title')) $('#play-bot-title').textContent = `${b.name} · ${b.elo} Elo`;
    if ($('#play-bot-style')) $('#play-bot-style').textContent = b.isBoss ? `BOSS · ${b.style}` : b.style;
    if ($('#play-bot-story')) $('#play-bot-story').textContent = b.story;
    if ($('#play-bot-openings')) $('#play-bot-openings').textContent = `Ouvertures : ${b.favoriteOpenings}`;
    const qEl = $('#play-bot-quote');
    if (qEl && b.quotes?.[event]) qEl.textContent = `« ${b.quotes[event]} »`;
  }

  const clockText = color => { const n = Math.max(0, Math.ceil(state.remaining[color])); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  function paintClocks() {
    $('#play-clock-white').textContent = clockText('w');
    $('#play-clock-black').textContent = clockText('b');
    $('#play-clock-white').classList.toggle('active', state.started && game.turn() === 'w' && !state.over);
    $('#play-clock-black').classList.toggle('active', state.started && game.turn() === 'b' && !state.over);
  }

  function paintStatus() {
    syncLiveHumanFlag();
    const isOnline = state.mode === 'online';
    const isFinished = state.over || (isOnline && state.roomData?.status === 'finished');
    $('#play-draw-offer')?.classList.toggle('hidden', !(isOnline && state.roomData?.status === 'active'));
    $('#play-rematch')?.classList.toggle('hidden', !(isOnline && isFinished));
    $('#play-report-btn')?.classList.toggle('hidden', !(isOnline && state.roomData));
    $('#play-analyze-finished')?.classList.toggle('hidden', !(isFinished && game.history().length > 0));

    if (isOnline && state.roomData?.status === 'waiting') { status.textContent = 'En attente d’un adversaire…'; return; }
    if (isOnline && state.roomData?.status === 'active') {
      status.textContent = (game.turn() === state.playerSide ? 'À toi de jouer.' : 'En attente du coup adverse…') + ' · Flèches bloquées (partie humaine)';
      return;
    }
    if (isOnline && state.roomData?.status === 'finished') { status.textContent = `Partie terminée · résultat ${state.roomData.result || '—'}.`; return; }
    if (game.isCheckmate()) status.textContent = `Échec et mat — ${game.turn() === 'w' ? 'Noirs' : 'Blancs'} gagnent.`;
    else if (game.isDraw()) status.textContent = 'Partie nulle.';
    else if (game.isCheck()) status.textContent = `Échec ! Au tour des ${game.turn() === 'w' ? 'Blancs' : 'Noirs'}.`;
    else status.textContent = `Au tour des ${game.turn() === 'w' ? 'Blancs' : 'Noirs'}.`;
    if (state.mode === 'bot' && game.turn() === state.botSide && !state.over) status.textContent += ` ${state.bot.name} réfléchit…`;
  }

  function paintMoves() {
    const history = state.mode === 'online' && state.roomData?.moves ? state.roomData.moves.map(m => m.san) : game.history();
    moveList.innerHTML = history.length
      ? Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => `<div class="play-move-row"><b>${i + 1}.</b><span>${history[i * 2] || ''}</span><span>${history[i * 2 + 1] || ''}</span></div>`).join('')
      : '<p class="play-muted">Les coups joués apparaîtront ici.</p>';
    moveList.scrollTop = moveList.scrollHeight;
  }

  function paintBoard() {
    const files = state.flipped ? [...FILES].reverse() : [...FILES];
    const ranks = state.flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1];
    const legal = state.selected ? game.moves({ square: state.selected, verbose: true }).map(m => m.to) : [];
    board.innerHTML = ranks.flatMap((rank, ri) => files.map(file => {
      const square = `${file}${rank}`, piece = game.get(square), light = (FILES.indexOf(file) + rank) % 2 === 0;
      const label = ri === 7 ? `<small>${file}</small>` : '';
      return `<button type="button" class="play-square ${light ? 'light' : 'dark'}${state.selected === square ? ' selected' : ''}${legal.includes(square) ? ' legal' : ''}" data-square="${square}" aria-label="${square}">${piece ? `<img class="play-piece" src="${getPieceSrc(piece.color, piece.type)}" alt="" draggable="false" />` : ''}${label}</button>`;
    })).join('');
    paintClocks();
  }

  function stopClock() { clearInterval(state.timer); state.timer = null; }
  function startClock() {
    if (state.timer || state.over) return;
    state.started = true;
    state.lastTick = Date.now();
    state.timer = setInterval(() => {
      const now = Date.now(), elapsed = (now - state.lastTick) / 1000; state.lastTick = now;
      const side = game.turn(); state.remaining[side] = Math.max(0, state.remaining[side] - elapsed);
      paintClocks();
      if (state.remaining[side] <= 0) {
        state.over = true; stopClock();
        const result = side === 'w' ? '0-1' : '1-0';
        try { game.setHeader('Result', result); game.setHeader('Event', 'ChessAnalyx'); } catch {}
        window.ChessAnalyxSound?.play?.('end');
        status.textContent = `Temps écoulé — ${side === 'w' ? 'Noirs' : 'Blancs'} gagnent.`;
        awardXP(20, 'game'); paintMoves(); paintStatus();
      }
    }, 250);
  }

  function finishIfNeeded() {
    if (!game.isGameOver()) return false;
    state.over = true; stopClock();
    const result = game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    try { game.setHeader('Result', result); game.setHeader('Event', 'ChessAnalyx'); } catch {}
    window.ChessAnalyxSound?.play?.('end');
    if (state.mode === 'bot') {
      const playerWon = (result === '1-0' && state.playerSide === 'w') || (result === '0-1' && state.playerSide === 'b');
      showBotQuote(playerWon ? 'lose' : 'win');
    }
    awardXP(40, 'game'); paintStatus(); return true;
  }

  function makeMove(from, to, promotion = 'q') {
    if (state.mode === 'online') {
      if (state.onlineBusy || state.roomData?.status !== 'active' || game.turn() !== state.playerSide || !state.roomCode) return false;
      state.selected = null; paintBoard(); state.onlineBusy = true;
      void onlineRequest('move', { code: state.roomCode, from, to, promotion })
        .then(() => { window.ChessAnalyxSound?.play?.('move'); })
        .catch(error => { status.textContent = error.message; })
        .finally(() => { state.onlineBusy = false; });
      return true;
    }
    try {
      const move = game.move({ from, to, promotion });
      if (!move) return false;
      state.uciHistory.push(move.from + move.to + (move.promotion || ''));
      state.selected = null; state.remaining[move.color] += state.increment;
      const sKind = window.ChessAnalyxSound?.kindForMove?.(move) || 'move';
      window.ChessAnalyxSound?.play?.(sKind);
      if (state.mode === 'bot' && move.color === state.botSide) {
        if (move.san.includes('+')) showBotQuote('check');
        else if (move.captured) showBotQuote('capture');
      }
      paintBoard(); paintMoves(); paintStatus(); startClock();
      if (finishIfNeeded()) return true;
      if (state.mode === 'bot' && game.turn() === state.botSide) void botMove();
      return true;
    } catch { return false; }
  }

  async function botMove() {
    if (state.thinking || state.over || state.mode !== 'bot' || game.turn() !== state.botSide) return;
    state.thinking = true; paintStatus();
    try {
      // Ouvertures favorites du bot (si présentes dans son répertoire)
      const bookKey = state.uciHistory.join(' ');
      const bookChoices = state.bot.book?.[bookKey];
      if (Array.isArray(bookChoices) && bookChoices.length) {
        const pick = bookChoices[Math.floor(Math.random() * bookChoices.length)];
        const probe = new Chess(game.fen());
        if (pick && probe.move({ from: pick.slice(0,2), to: pick.slice(2,4), promotion: pick[4] || 'q' })) {
          await new Promise(r => setTimeout(r, 260));
          if (!state.over && game.turn() === state.botSide) {
            makeMove(pick.slice(0,2), pick.slice(2,4), pick[4] || 'q');
            return;
          }
        }
      }

      const result = await engine.move(game.fen(), state.bot);
      if (state.over || game.turn() !== state.botSide) return;
      let uci = result.best;
      const blunderChance = Math.max(0, (1250 - state.bot.elo) / 1450);
      const legalMoves = game.moves({ verbose: true });
      if (state.bot.elo < 1250 && state.bot.limitStrength !== false && legalMoves.length && Math.random() < blunderChance) {
        const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
        makeMove(randomMove.from, randomMove.to, randomMove.promotion || 'q');
        return;
      }
      if (result.lines.length > 1 && state.bot.variety > 1 && state.bot.limitStrength !== false) {
        const candidates = result.lines.slice(0, Math.min(state.bot.variety, result.lines.length));
        if (state.bot.style === 'imprévisible') uci = candidates[Math.floor(Math.random() * candidates.length)]?.pv || uci;
        else {
          const scored = candidates.map((candidate, index) => {
            const moveUci = candidate.pv || result.best, from = moveUci.slice(0,2), to = moveUci.slice(2,4);
            const probe = new Chess(game.fen()); let played = null; try { played = probe.move({ from, to, promotion: moveUci[4] || 'q' }); } catch {}
            if (!played) return { moveUci, score: -999 };
            let styleScore = 0;
            if (state.bot.style === 'agressif') styleScore += (played.captured ? 2.2 : 0) + (played.san.includes('+') ? 1.8 : 0) + (played.promotion ? 4 : 0);
            if (state.bot.style === 'défensif') styleScore += (played.san.includes('+') ? 1.0 : 0) - (played.piece === 'k' ? 0.8 : 0);
            if (state.bot.style === 'positionnel') { const f = to.charCodeAt(0)-97, r = Number(to[1])-1; styleScore += (3.5 - Math.abs(3.5-f)) * .22 + (3.5 - Math.abs(3.5-r)) * .22 + (played.piece === 'n' || played.piece === 'b' ? .4 : 0); }
            if (state.bot.style === 'tactique') styleScore += (played.captured ? 1.2 : 0) + (played.san.includes('+') ? .9 : 0);
            return { moveUci, score: styleScore - index * .35 };
          }).sort((a,b) => b.score-a.score);
          uci = scored[0]?.moveUci || uci;
        }
      }
      if (uci && uci.length >= 4) makeMove(uci.slice(0,2), uci.slice(2,4), uci[4] || 'q');
    } catch (error) { status.textContent = error.message || 'Le bot est indisponible.'; }
    finally { state.thinking = false; paintStatus(); }
  }

  function reset() {
    stopClock(); game.reset(); state.selected = null; state.over = false; state.started = false; state.thinking = false; state.uciHistory = [];
    state.playerSide = $('#play-color')?.value === 'black' ? 'b' : 'w'; state.botSide = state.playerSide === 'w' ? 'b' : 'w';
    const minutes = Number($('#play-time')?.value || 5); state.clock = minutes * 60; state.increment = Number($('#play-increment')?.value || 0);
    state.remaining = { w: state.clock, b: state.clock };
    showBotQuote('start'); paintBoard(); paintMoves(); paintStatus();
    if (state.mode === 'bot' && state.playerSide === 'b') { state.flipped = true; paintBoard(); void botMove(); }
    else if (state.mode === 'bot') { state.flipped = false; paintBoard(); }
  }

  board.addEventListener('click', event => {
    const cell = event.target.closest('[data-square]'); if (!cell || state.over || state.thinking) return;
    if ((state.mode === 'bot' || state.mode === 'online') && game.turn() !== state.playerSide) return;
    if (state.mode === 'online' && state.roomData?.status !== 'active') return;
    const square = cell.dataset.square, piece = game.get(square);
    if (state.selected) {
      if (makeMove(state.selected, square)) return;
      if (piece && piece.color === game.turn()) { state.selected = square; paintBoard(); return; }
      state.selected = null; paintBoard(); return;
    }
    if (piece && piece.color === game.turn()) { state.selected = square; paintBoard(); }
  });
  board.addEventListener('contextmenu', event => {
    if (!arrowsAllowed()) {
      event.preventDefault();
      status.textContent = 'Les flèches sont interdites pendant une partie humaine.';
    }
  });

  async function refreshOnlineElo() {
    const u = getAuth().currentUser;
    const strip = $('#play-online-elo-strip');
    if (!u || !strip) return;
    try {
      const snap = await getDoc(doc(getFirestore(), 'users', u.uid));
      const elo = snap.data()?.onlineElo || {};
      strip.innerHTML = `Bullet <b>${elo.bullet ?? 1200}</b> · Blitz <b>${elo.blitz ?? 1200}</b> · Rapide <b>${elo.rapid ?? 1200}</b>`;
    } catch {}
  }

  $('#play-new')?.addEventListener('click', () => {
    if (state.mode === 'online') { status.textContent = 'Utilise Matchmaking ou Inviter un ami pour démarrer une partie en ligne.'; return; }
    reset();
  });
  $('#play-mode')?.addEventListener('change', event => {
    state.roomUnsub?.(); state.chatUnsub?.(); state.roomUnsub = null; state.chatUnsub = null;
    clearInterval(state.onlineTimer); clearInterval(state.presenceTimer);
    state.roomCode = null; state.roomData = null; state.mode = event.target.value;
    $('#play-bot-settings').classList.toggle('hidden', state.mode !== 'bot');
    $('#play-online-controls').classList.toggle('hidden', state.mode !== 'online');
    $('#play-room-chat').classList.add('hidden');
    $('#play-invite-box')?.classList.add('hidden');
    $('#play-bot-name').textContent = state.mode === 'local' ? 'Joueur 2' : state.bot.name;
    if (state.mode === 'online') void refreshOnlineElo();
    reset();
  });
  $('#play-bot-select')?.addEventListener('change', event => {
    state.bot = FEATURED_BOTS.find(b => b.id === event.target.value) || FEATURED_BOTS[0];
    $('#play-bot-name').textContent = state.bot.name;
    if ($('#play-opp-elo')) $('#play-opp-elo').textContent = `${state.bot.elo} Elo · ${state.bot.style}`;
    reset();
  });
  $('#play-color')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); });
  $('#play-time')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); });
  $('#play-increment')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); });
  $('#play-flip')?.addEventListener('click', () => { state.flipped = !state.flipped; paintBoard(); });

  $('#play-resign')?.addEventListener('click', () => {
    if (state.mode === 'online' && state.roomCode) { void onlineRequest('resign', { code: state.roomCode }).catch(error => { status.textContent = error.message; }); return; }
    if (state.over) return;
    const resignedSide = game.turn(), winner = resignedSide === 'w' ? 'b' : 'w';
    state.over = true; stopClock();
    try { game.setHeader('Event', 'ChessAnalyx'); game.setHeader('Result', winner === 'w' ? '1-0' : '0-1'); } catch {}
    window.ChessAnalyxSound?.play?.('end');
    status.textContent = `${resignedSide === 'w' ? 'Blancs' : 'Noirs'} abandonnent — ${winner === 'w' ? 'Blancs' : 'Noirs'} gagnent.`;
    awardXP(10, 'game'); paintMoves(); paintStatus();
  });
  $('#play-undo')?.addEventListener('click', () => {
    if (state.mode === 'online') { status.textContent = 'Coups définitifs en ligne.'; return; }
    if (state.over || state.thinking || !game.history().length) return;
    game.undo(); state.uciHistory.pop();
    if (state.mode === 'bot' && game.history().length) { game.undo(); state.uciHistory.pop(); }
    state.selected = null; paintBoard(); paintMoves(); paintStatus();
  });
  $('#play-export')?.addEventListener('click', () => {
    const pgn = state.mode === 'online' ? (state.roomData?.pgn || '') : game.pgn({ max_width: 80 });
    const blob = new Blob([pgn || '[Event "ChessAnalyx"]\n\n*'], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'chessanalyx-partie.pgn'; a.click(); URL.revokeObjectURL(url);
  });
  $('#play-analyze-finished')?.addEventListener('click', () => {
    const pgn = state.mode === 'online' ? (state.roomData?.pgn || '') : game.pgn({ max_width: 80 });
    if (!pgn) return;
    window.dispatchEvent(new CustomEvent('chessanalyx:open-pgn', { detail: { pgn } }));
  });

  async function onlineRequest(action, payload = {}) {
    const user = getAuth().currentUser; if (!user) throw new Error('Connecte-toi pour jouer en ligne.');
    const token = await user.getIdToken();
    const prof = window.ChessAnalyxActiveProfile?.();
    const profile = prof ? { username: prof.username, avatar: prof.avatar, source: prof.source, elo: prof.elo || prof.rating || 1200 } : null;
    const response = await fetch('/.netlify/functions/multiplayer', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, profile, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Action multijoueur impossible.');
    return data;
  }

  function watchRoom(code, side) {
    state.roomUnsub?.(); state.chatUnsub?.(); clearInterval(state.onlineTimer); clearInterval(state.presenceTimer);
    state.roomCode = code; state.playerSide = side; state.botSide = side === 'w' ? 'b' : 'w'; state.flipped = side === 'b';
    try { localStorage.setItem('ca-active-room', JSON.stringify({ code, side })); } catch {}
    $('#play-room-status').textContent = `Invitation ${code} · Connexion…`;
    $('#play-room-chat').classList.remove('hidden');
    void onlineRequest('heartbeat', { code }).catch(() => {});
    state.presenceTimer = setInterval(() => { if (state.roomCode === code) void onlineRequest('heartbeat', { code }).catch(() => {}); }, 15000);
    const db = getFirestore();
    state.chatUnsub = onSnapshot(query(collection(db, 'publicGames', code, 'messages'), orderBy('createdAt', 'asc'), limit(100)), snap => {
      const uid = getAuth().currentUser?.uid;
      const messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const box = $('#play-chat-messages');
      const esc = v => String(v || '').replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
      box.innerHTML = messages.length ? messages.map(m => {
        const stamp = m.createdAt?.toDate ? m.createdAt.toDate() : null;
        const time = stamp ? stamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
        return `<div class="play-chat-message ${m.uid === uid ? 'mine' : ''}"><div class="play-chat-meta"><b>${esc(m.name)}</b><time>${esc(time)}</time></div><p>${esc(m.text)}</p></div>`;
      }).join('') : '<p class="play-muted">Aucun message pour le moment.</p>';
      box.scrollTop = box.scrollHeight;
    }, () => {});

    state.roomUnsub = onSnapshot(doc(db, 'publicGames', code), snap => {
      if (!snap.exists()) { $('#play-room-status').textContent = 'La partie n’existe plus.'; return; }
      state.roomData = snap.data();
      $('#play-room-chat').classList.toggle('hidden', state.roomData.status !== 'active');
      if (state.roomData.fen) { try { game.load(state.roomData.fen); } catch {} }
      state.over = state.roomData.status === 'finished';
      state.started = state.roomData.status === 'active';
      state.remaining = { w: Number(state.roomData.clocks?.w ?? state.clock), b: Number(state.roomData.clocks?.b ?? state.clock) };
      state.onlineBaseClocks = { ...state.remaining };
      state.onlineLastMoveAt = state.roomData.lastMoveAt?.toMillis ? state.roomData.lastMoveAt.toMillis() : Date.now();
      clearInterval(state.onlineTimer); state.onlineFlagClaimed = false;
      if (state.roomData.status === 'active' && !state.over) {
        state.onlineTimer = setInterval(() => {
          const sideNow = game.turn();
          const elapsed = Math.max(0, (Date.now() - state.onlineLastMoveAt) / 1000);
          state.remaining = { ...state.onlineBaseClocks, [sideNow]: Math.max(0, state.onlineBaseClocks[sideNow] - elapsed) };
          paintClocks();
          if (state.remaining[sideNow] <= 0 && sideNow !== state.playerSide && !state.onlineFlagClaimed) {
            state.onlineFlagClaimed = true;
            void onlineRequest('claim-timeout', { code: state.roomCode }).catch(() => {});
          }
        }, 250);
      }

      // Draw offer banner
      const offerFromOpp = state.roomData.status === 'active' && state.roomData.drawOfferBy && state.roomData.drawOfferBy !== state.playerSide;
      $('#play-draw-banner')?.classList.toggle('hidden', !offerFromOpp);

      // Rematch auto-notification
      if (state.roomData.rematchCode && state.roomData.status === 'finished') {
        $('#play-rematch').textContent = 'Rejoindre la revanche';
      }

      const oppName = side === 'w' ? state.roomData.blackName : state.roomData.whiteName;
      const oppElo = side === 'w' ? state.roomData.blackElo : state.roomData.whiteElo;
      const myElo = side === 'w' ? state.roomData.whiteElo : state.roomData.blackElo;
      $('#play-bot-name').textContent = oppName || 'En attente d’un adversaire';
      if ($('#play-opp-elo')) $('#play-opp-elo').textContent = oppElo ? `${oppElo} Elo` : 'En attente';
      if ($('#play-self-elo')) $('#play-self-elo').textContent = myElo ? `${myElo} Elo` : 'Toi';

      const otherSeen = side === 'w' ? state.roomData.blackSeenAt : state.roomData.whiteSeenAt;
      const otherSeenMs = otherSeen?.toMillis ? otherSeen.toMillis() : 0;
      const opponentOnline = !!otherSeenMs && Date.now() - otherSeenMs < 45000;
      $('#play-room-status').textContent = state.roomData.status === 'waiting'
        ? `En attente d’un adversaire (${state.roomData.cadence || 'blitz'})…`
        : state.roomData.status === 'active'
          ? `${oppName || 'Adversaire'} · ${opponentOnline ? 'En ligne' : 'Reconnexion en cours…'}`
          : `Terminée · ${state.roomData.result || '—'} (${state.roomData.finishReason || 'fin'})`;
      if (state.over) { try { localStorage.removeItem('ca-active-room'); } catch {} void refreshOnlineElo(); }
      paintBoard(); paintMoves(); paintStatus();
    }, error => { $('#play-room-status').textContent = `Synchronisation impossible : ${error.message}`; });
  }

  $('#play-matchmake')?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const minutes = Number($('#play-time').value || 5), increment = Number($('#play-increment').value || 0);
      const cadence = minutes <= 2 ? 'bullet' : minutes <= 5 ? 'blitz' : 'rapid';
      const data = await onlineRequest('matchmake', { minutes, increment, cadence });
      watchRoom(data.code, data.side);
    } catch (err) { $('#play-room-status').textContent = err.message; }
    finally { btn.disabled = false; }
  });

  $('#play-create-invite')?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const minutes = Number($('#play-time').value || 5), increment = Number($('#play-increment').value || 0);
      const data = await onlineRequest('create', { minutes, increment });
      const url = `${location.origin}${location.pathname}?invite=${data.code}&ref=${encodeURIComponent(data.referrerUid || '')}#play`;
      $('#play-invite-link').value = url;
      $('#play-invite-box')?.classList.remove('hidden');
      watchRoom(data.code, data.side);
    } catch (err) { $('#play-room-status').textContent = err.message; }
    finally { btn.disabled = false; }
  });

  $('#play-copy-invite')?.addEventListener('click', async () => {
    const val = $('#play-invite-link')?.value || '';
    try { await navigator.clipboard.writeText(val); $('#play-room-status').textContent = 'Lien d’invitation + parrainage copié !'; } catch {}
  });
  $('#play-random-ref')?.addEventListener('click', async e => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const data = await onlineRequest('random-referral');
      $('#play-room-status').textContent = data.alreadyReferred
        ? `Tu as déjà un parrain attribué (${data.referredBy}).`
        : `Parrainage aléatoire activé ! Parrain : ${data.sponsorName} · Ton code : ${data.myCode}`;
    } catch (err) { $('#play-room-status').textContent = err.message; }
    finally { btn.disabled = false; }
  });

  $('#play-draw-offer')?.addEventListener('click', () => {
    if (state.roomCode) void onlineRequest('draw-offer', { code: state.roomCode }).then(() => { $('#play-room-status').textContent = 'Proposition de nulle envoyée.'; }).catch(e => { status.textContent = e.message; });
  });
  $('#play-draw-accept')?.addEventListener('click', () => {
    if (state.roomCode) void onlineRequest('draw-respond', { code: state.roomCode, accept: true }).catch(e => { status.textContent = e.message; });
  });
  $('#play-draw-decline')?.addEventListener('click', () => {
    if (state.roomCode) void onlineRequest('draw-respond', { code: state.roomCode, accept: false }).catch(e => { status.textContent = e.message; });
  });
  $('#play-rematch')?.addEventListener('click', async () => {
    if (!state.roomCode) return;
    try {
      const data = await onlineRequest('rematch', { code: state.roomCode });
      watchRoom(data.code, data.side);
    } catch (e) { status.textContent = e.message; }
  });
  $('#play-report-btn')?.addEventListener('click', async () => {
    if (!state.roomCode) return;
    const reason = prompt('Raison du signalement (triche suspectée, comportement…) :', 'Aide extérieure / triche suspectée');
    if (!reason) return;
    try {
      const res = await onlineRequest('report', { code: state.roomCode, reason });
      status.textContent = res.message || 'Signalement envoyé.';
    } catch (e) { status.textContent = e.message; }
  });

  $('#play-chat-form')?.addEventListener('submit', async event => {
    event.preventDefault(); const input = $('#play-chat-input'), text = input.value.trim(); if (!text || !state.roomCode) return;
    const button = event.currentTarget.querySelector('button'); button.disabled = true;
    try { await onlineRequest('send-message', { code: state.roomCode, text }); input.value = ''; }
    catch (error) { $('#play-room-status').textContent = error.message; }
    finally { button.disabled = false; input.focus(); }
  });

  // Populate 20 bots + 2 bosses
  const select = $('#play-bot-select');
  if (select) {
    select.innerHTML = FEATURED_BOTS.map(bot => `<option value="${bot.id}">${bot.isBoss ? '👑 ' : ''}${bot.name} · ${bot.elo} Elo · ${bot.style}</option>`).join('');
    select.value = state.bot.id;
  }
  $('#play-bot-name').textContent = state.bot.name;
  renderBotGallery(FEATURED_BOTS, select);

  // Sync piece/board theme changes & active profile display
  window.addEventListener('chessanalyx:theme-changed', () => paintBoard());
  const activeProf = window.ChessAnalyxActiveProfile?.();
  if (activeProf?.username && $('#play-self-name')) {
    $('#play-self-name').textContent = `${activeProf.username} (${activeProf.source === 'lichess' ? 'Lichess' : 'Chess.com'})`;
  }

  // Rejoin via ?invite=CODE&ref=UID or saved ca-active-room
  const params = new URLSearchParams(location.search);
  const inviteCode = params.get('invite');
  const refUid = params.get('ref');
  if (inviteCode && /^[A-Za-z0-9]{6}$/.test(inviteCode)) {
    $('#play-mode').value = 'online';
    $('#play-mode').dispatchEvent(new Event('change'));
    void onlineRequest('join', { code: inviteCode.toUpperCase(), ref: refUid || '' })
      .then(data => watchRoom(inviteCode.toUpperCase(), data.side))
      .catch(err => { $('#play-room-status').textContent = err.message; });
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem('ca-active-room') || 'null');
      if (saved?.code) {
        $('#play-mode').value = 'online';
        $('#play-mode').dispatchEvent(new Event('change'));
        watchRoom(saved.code, saved.side || 'w');
      }
    } catch {}
  }

  renderXP(); reset();
  window.addEventListener('pagehide', () => {
    stopClock(); clearInterval(state.onlineTimer); clearInterval(state.presenceTimer);
    state.roomUnsub?.(); state.chatUnsub?.(); engine.stop();
  }, { once: true });
}
