import { Chess } from './vendor/chess.js';
import { BOT_PROFILES } from './bot-profiles.mjs';
import { renderBotGallery } from './bots-ui.mjs';
const FEATURED = Array.from({ length: 12 }, (_, i) => BOT_PROFILES[i * 90 + (i % 5)]);
import { recordLearningActivity } from './progress-utils.mjs';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, doc, collection, query, orderBy, limit, onSnapshot } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
export { BOT_PROFILES };

const $ = (s, root = document) => root.querySelector(s);
const PIECES = { wk:'wk', wq:'wq', wr:'wr', wb:'wb', wn:'wn', wp:'wp', bk:'bk', bq:'bq', br:'br', bb:'bb', bn:'bn', bp:'bp' };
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
    this.send('setoption name UCI_LimitStrength value true');
    this.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, bot.elo))}`);
    this.send(`setoption name Contempt value ${bot.contempt}`);
    this.send(`position fen ${fen}`);
    return new Promise((resolve, reject) => {
      this.searchResolve = resolve;
      const timer = setTimeout(() => { this.send('stop'); this.searchResolve = null; reject(new Error('Le moteur n’a pas répondu à temps.')); }, 20000);
      const finish = resolve;
      this.searchResolve = value => { clearTimeout(timer); finish(value); };
      this.send(`go depth ${Math.min(13, bot.depth)} movetime ${Math.max(180, 150 + bot.depth * 90)}`);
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
  const state = { game, mode: 'bot', bot: FEATURED[0], playerSide: 'w', botSide: 'b', selected: null, flipped: false, clock: 300, remaining: { w: 300, b: 300 }, increment: 0, running: false, timer: null, lastTick: 0, thinking: false, over: false, history: [], started: false, roomCode: null, roomData: null, roomUnsub: null, chatUnsub: null, onlineBusy: false, onlineTimer: null, presenceTimer: null, onlineLastMoveAt: 0, onlineBaseClocks: null, onlineFlagClaimed: false };
  const board = $('#play-board');
  const status = $('#play-status');
  const moveList = $('#play-moves');
  const clockText = color => { const n = Math.max(0, Math.ceil(state.remaining[color])); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
  function paintClocks() { $('#play-clock-white').textContent = clockText('w'); $('#play-clock-black').textContent = clockText('b'); $('#play-clock-white').classList.toggle('active', state.started && game.turn() === 'w' && !state.over); $('#play-clock-black').classList.toggle('active', state.started && game.turn() === 'b' && !state.over); }
  function paintStatus() {
    if (state.mode === 'online' && state.roomData?.status === 'waiting') { status.textContent = `Salle ${state.roomCode} créée. En attente de ton adversaire…`; return; }
    if (state.mode === 'online' && state.roomData?.status === 'active') { status.textContent = game.turn() === state.playerSide ? 'À toi de jouer.' : 'En attente du coup adverse…'; return; }
    if (state.mode === 'online' && state.roomData?.status === 'finished') { status.textContent = `Partie terminée · résultat ${state.roomData.result || '—'}.`; return; }
    if (game.isCheckmate()) status.textContent = `Échec et mat — ${game.turn() === 'w' ? 'Noirs' : 'Blancs'} gagnent.`;
    else if (game.isDraw()) status.textContent = 'Partie nulle.';
    else if (game.isCheck()) status.textContent = `Échec ! Au tour des ${game.turn() === 'w' ? 'Blancs' : 'Noirs'}.`;
    else status.textContent = `Au tour des ${game.turn() === 'w' ? 'Blancs' : 'Noirs'}.`;
    if (state.mode === 'bot' && game.turn() === state.botSide && !state.over) status.textContent += ` ${state.bot.name} réfléchit…`;
  }
  function paintMoves() {
    const history = state.mode === 'online' && state.roomData?.moves ? state.roomData.moves.map(m => m.san) : game.history();
    moveList.innerHTML = history.length ? Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => `<div class="play-move-row"><b>${i + 1}.</b><span>${history[i * 2] || ''}</span><span>${history[i * 2 + 1] || ''}</span></div>`).join('') : '<p class="play-muted">Les coups joués apparaîtront ici.</p>'; 
    moveList.scrollTop = moveList.scrollHeight;
  }
  function paintBoard() {
    const files = state.flipped ? [...FILES].reverse() : [...FILES];
    const ranks = state.flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1];
    const legal = state.selected ? game.moves({ square: state.selected, verbose: true }).map(m => m.to) : [];
    board.innerHTML = ranks.flatMap((rank, ri) => files.map((file, fi) => {
      const square = `${file}${rank}`, piece = game.get(square), light = (FILES.indexOf(file) + rank) % 2 === 0;
      const pieceKey = piece ? `${piece.color}${piece.type}` : '';
      const label = ri === 7 ? `<small>${file}</small>` : '';
      return `<button type="button" class="play-square ${light ? 'light' : 'dark'}${state.selected === square ? ' selected' : ''}${legal.includes(square) ? ' legal' : ''}" data-square="${square}" aria-label="${square}">${piece ? `<img class="play-piece" src="images/pieces/staunton/${PIECES[pieceKey]}.svg" alt="" draggable="false" />` : ''}${label}</button>`;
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
      if (state.remaining[side] <= 0) { state.over = true; stopClock(); const result = side === 'w' ? '0-1' : '1-0'; try { game.setHeader('Result', result); game.setHeader('Event', 'ChessAnalyx'); } catch {} status.textContent = `Temps écoulé — ${side === 'w' ? 'Noirs' : 'Blancs'} gagnent.`; awardXP(20, 'game'); paintMoves(); }
    }, 250);
  }
  function finishIfNeeded() {
    if (!game.isGameOver()) return false;
    state.over = true; stopClock();
    const result = game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') : '1/2-1/2';
    try { game.setHeader('Result', result); game.setHeader('Event', 'ChessAnalyx'); } catch {}
    awardXP(40, 'game'); paintStatus(); return true;
  }
  function makeMove(from, to, promotion = 'q') {
    if (state.mode === 'online') { if (state.onlineBusy || state.roomData?.status !== 'active' || game.turn() !== state.playerSide || !state.roomCode) return false; state.selected = null; paintBoard(); state.onlineBusy = true; void onlineRequest('move', { code: state.roomCode, from, to, promotion }).catch(error => { status.textContent = error.message; }).finally(() => { state.onlineBusy = false; }); return true; }
    try {
      const move = game.move({ from, to, promotion });
      if (!move) return false;
      state.selected = null; state.remaining[move.color] += state.increment;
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
      const result = await engine.move(game.fen(), state.bot);
      if (state.over || game.turn() !== state.botSide) return;
      let uci = result.best;
      // Les profils faibles commettent parfois une erreur volontaire, mais toujours un coup légal.
      const blunderChance = Math.max(0, (1320 - state.bot.elo) / 1320);
      const legalMoves = game.moves({ verbose: true });
      if (state.bot.elo < 1320 && legalMoves.length && Math.random() < blunderChance) {
        const randomMove = legalMoves[Math.floor(Math.random() * legalMoves.length)];
        makeMove(randomMove.from, randomMove.to, randomMove.promotion || 'q');
        return;
      }
      if (result.lines.length > 1 && state.bot.variety > 1) {
        const candidates = result.lines.slice(0, Math.min(state.bot.variety, result.lines.length));
        if (state.bot.style === 'imprévisible') uci = candidates[Math.floor(Math.random() * candidates.length)]?.pv || uci;
        else {
          const scored = candidates.map((candidate, index) => {
            const moveUci = candidate.pv || result.best, from = moveUci.slice(0,2), to = moveUci.slice(2,4);
            const probe = new Chess(game.fen()); let played = null; try { played = probe.move({ from, to, promotion: moveUci[4] || 'q' }); } catch {}
            if (!played) return { moveUci, score: -999 };
            let styleScore = 0;
            if (state.bot.style === 'agressif') styleScore += (played.captured ? 2.2 : 0) + (played.san.includes('+') ? 1.8 : 0) + (played.promotion ? 4 : 0);
            if (state.bot.style === 'défensif') styleScore += (played.san.includes('+') ? 1.2 : 0) - (played.piece === 'k' ? 0.8 : 0) - (played.captured && probe.isCheck() ? 0.3 : 0);
            if (state.bot.style === 'positionnel') { const f = to.charCodeAt(0)-97, r = Number(to[1])-1; styleScore += (3.5 - Math.abs(3.5-f)) * .18 + (3.5 - Math.abs(3.5-r)) * .18 + (played.piece === 'n' || played.piece === 'b' ? .35 : 0); }
            if (state.bot.style === 'tactique') styleScore += (played.captured ? 1.1 : 0) + (played.san.includes('+') ? .8 : 0);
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
    stopClock(); game.reset(); state.selected = null; state.over = false; state.started = false; state.thinking = false;
    state.playerSide = $('#play-color')?.value === 'black' ? 'b' : 'w'; state.botSide = state.playerSide === 'w' ? 'b' : 'w';
    const minutes = Number($('#play-time')?.value || 5); state.clock = minutes * 60; state.increment = Number($('#play-increment')?.value || 0);
    state.remaining = { w: state.clock, b: state.clock }; state.history = [];
    paintBoard(); paintMoves(); paintStatus();
    if (state.mode === 'bot' && state.playerSide === 'b') { state.flipped = true; paintBoard(); void botMove(); } else if (state.mode === 'bot') { state.flipped = false; paintBoard(); }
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
  $('#play-new')?.addEventListener('click', () => { if (state.mode === 'online') { status.textContent = 'Pour démarrer une autre partie en ligne, crée une nouvelle salle.'; return; } reset(); });
  $('#play-mode')?.addEventListener('change', event => { state.roomUnsub?.(); state.chatUnsub?.(); state.roomUnsub = null; state.chatUnsub = null; clearInterval(state.onlineTimer); clearInterval(state.presenceTimer); state.roomCode = null; state.roomData = null; state.mode = event.target.value; $('#play-bot-settings').classList.toggle('hidden', state.mode !== 'bot'); $('#play-online-controls').classList.toggle('hidden', state.mode !== 'online'); $('#play-room-chat').classList.add('hidden'); $('#play-bot-name').textContent = state.mode === 'local' ? 'Joueur 2' : 'Adversaire Stockfish'; reset(); });
  $('#play-bot-select')?.addEventListener('change', event => { state.bot = BOT_PROFILES[Math.max(0, Math.min(999, Number(event.target.value) - 1))]; $('#play-bot-name').textContent = `${state.bot.name} · ${state.bot.elo} Elo · ${state.bot.style}`; reset(); });
  $('#play-color')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); });
  $('#play-time')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); }); $('#play-increment')?.addEventListener('change', () => { if (state.mode !== 'online') reset(); });
  $('#play-flip')?.addEventListener('click', () => { state.flipped = !state.flipped; paintBoard(); });
  $('#play-resign')?.addEventListener('click', () => {
    if (state.mode === 'online' && state.roomCode) { void onlineRequest('resign', { code: state.roomCode }).catch(error => { status.textContent = error.message; }); return; }
    if (state.over) return;
    const resignedSide = game.turn(), winner = resignedSide === 'w' ? 'b' : 'w';
    state.over = true; stopClock();
    try { game.setHeader('Event', 'ChessAnalyx'); game.setHeader('Result', winner === 'w' ? '1-0' : '0-1'); } catch {}
    status.textContent = `${resignedSide === 'w' ? 'Blancs' : 'Noirs'} abandonnent — ${winner === 'w' ? 'Blancs' : 'Noirs'} gagnent.`;
    awardXP(10, 'game'); paintMoves(); paintStatus();
  });
  $('#play-undo')?.addEventListener('click', () => { if (state.mode === 'online') { status.textContent = 'Les coups en ligne sont définitifs pour garantir la synchronisation entre joueurs.'; return; } if (state.over || state.thinking || !game.history().length) return; game.undo(); if (state.mode === 'bot' && game.history().length) game.undo(); state.selected = null; paintBoard(); paintMoves(); paintStatus(); });
  $('#play-export')?.addEventListener('click', () => { const pgn = state.mode === 'online' ? (state.roomData?.pgn || '') : game.pgn({ max_width: 80 }); const blob = new Blob([pgn || '[Event "ChessAnalyx"]\n\n*'], { type: 'application/x-chess-pgn' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'chessanalyx-partie.pgn'; a.click(); URL.revokeObjectURL(url); });
  async function onlineRequest(action, payload = {}) {
    const user = getAuth().currentUser; if (!user) throw new Error('Connecte-toi pour jouer en ligne.');
    const token = await user.getIdToken();
    const response = await fetch('/.netlify/functions/multiplayer', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...payload }) });
    const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || 'Action multijoueur impossible.'); return data;
  }
  function watchRoom(code, side) {
    state.roomUnsub?.(); state.chatUnsub?.(); clearInterval(state.onlineTimer); clearInterval(state.presenceTimer); state.roomCode = code; state.playerSide = side; state.botSide = side === 'w' ? 'b' : 'w'; state.flipped = side === 'b';
    $('#play-room-code').value = code; $('#play-copy-room').classList.remove('hidden');
    $('#play-room-status').textContent = `Code : ${code} · Connexion à la salle…`;
    $('#play-room-chat').classList.remove('hidden');
    void onlineRequest('heartbeat', { code }).catch(() => {});
    state.presenceTimer = setInterval(() => { if (state.roomCode === code) void onlineRequest('heartbeat', { code }).catch(() => {}); }, 15000);
    const db = getFirestore();
    state.chatUnsub = onSnapshot(query(collection(db, 'publicGames', code, 'messages'), orderBy('createdAt', 'asc'), limit(100)), snap => {
      const uid = getAuth().currentUser?.uid;
      const messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      const box = $('#play-chat-messages');
      const escape = value => String(value || '').replace(/[&<>\"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '\"':'&quot;', "'":'&#39;' }[ch]));
      box.innerHTML = messages.length ? messages.map(m => { const stamp = m.createdAt?.toDate ? m.createdAt.toDate() : null; const time = stamp ? stamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''; return `<div class=\"play-chat-message ${m.uid === uid ? 'mine' : ''}\"><div class=\"play-chat-meta\"><b>${escape(m.name)}</b><time>${escape(time)}</time></div><p>${escape(m.text)}</p></div>`; }).join('') : '<p class=\"play-muted\">Aucun message pour le moment.</p>';
      box.scrollTop = box.scrollHeight;
    }, error => { $('#play-chat-messages').textContent = `Chat indisponible : ${error.message}`; });
    state.roomUnsub = onSnapshot(doc(db, 'publicGames', code), snap => {
      if (!snap.exists()) { $('#play-room-status').textContent = 'La salle n’existe plus.'; return; }
      state.roomData = snap.data();
      $('#play-room-chat').classList.toggle('hidden', state.roomData.status !== 'active');
      if (state.roomData.fen) { try { game.load(state.roomData.fen); } catch {} }
      state.over = state.roomData.status === 'finished'; state.started = state.roomData.status === 'active'; state.remaining = { w: Number(state.roomData.clocks?.w ?? state.clock), b: Number(state.roomData.clocks?.b ?? state.clock) };
      state.onlineBaseClocks = { ...state.remaining }; state.onlineLastMoveAt = state.roomData.lastMoveAt?.toMillis ? state.roomData.lastMoveAt.toMillis() : Date.now();
      clearInterval(state.onlineTimer); state.onlineFlagClaimed = false; if (state.roomData.status === 'active' && !state.over) state.onlineTimer = setInterval(() => { const sideNow = game.turn(); const elapsed = Math.max(0, (Date.now() - state.onlineLastMoveAt) / 1000); state.remaining = { ...state.onlineBaseClocks, [sideNow]: Math.max(0, state.onlineBaseClocks[sideNow] - elapsed) }; paintClocks(); if (state.remaining[sideNow] <= 0 && sideNow !== state.playerSide && !state.onlineFlagClaimed) { state.onlineFlagClaimed = true; void onlineRequest('claim-timeout', { code: state.roomCode }).catch(error => { $('#play-room-status').textContent = error.message; }); } }, 250);
      const opponent = side === 'w' ? state.roomData.blackName : state.roomData.whiteName;
      $('#play-bot-name').textContent = opponent || 'En attente de ton adversaire';
      const otherSeen = side === 'w' ? state.roomData.blackSeenAt : state.roomData.whiteSeenAt;
      const otherSeenMs = otherSeen?.toMillis ? otherSeen.toMillis() : 0;
      const opponentOnline = !!otherSeenMs && Date.now() - otherSeenMs < 45000;
      $('#play-room-status').textContent = state.roomData.status === 'waiting' ? `Salle ${code} · En attente d’un adversaire.` : state.roomData.status === 'active' ? `Salle ${code} · ${opponent || 'Adversaire'} · ${opponentOnline ? 'En ligne' : 'Hors ligne / reconnexion…'}.` : `Partie terminée · ${state.roomData.result || '—'}`;
      paintBoard(); paintMoves(); paintStatus();
    }, error => { $('#play-room-status').textContent = `Synchronisation impossible : ${error.message}`; });
  }
  $('#play-create-room')?.addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true;
    try { const minutes = Number($('#play-time').value || 5), increment = Number($('#play-increment').value || 0); const data = await onlineRequest('create', { minutes, increment }); watchRoom(data.code, data.side); }
    catch (error) { $('#play-room-status').textContent = error.message; } finally { button.disabled = false; }
  });
  $('#play-join-room')?.addEventListener('click', async event => {
    const button = event.currentTarget, code = ($('#play-room-code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,6); button.disabled = true;
    try { const data = await onlineRequest('join', { code }); watchRoom(code, data.side); }
    catch (error) { $('#play-room-status').textContent = error.message; } finally { button.disabled = false; }
  });
  $('#play-chat-form')?.addEventListener('submit', async event => { event.preventDefault(); const input = $('#play-chat-input'), text = input.value.trim(); if (!text || !state.roomCode) return; const button = event.currentTarget.querySelector('button'); button.disabled = true; try { await onlineRequest('send-message', { code: state.roomCode, text }); input.value = ''; } catch (error) { $('#play-room-status').textContent = error.message; } finally { button.disabled = false; input.focus(); } });
  $('#play-copy-room')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(state.roomCode || ''); $('#play-room-status').textContent = `Code ${state.roomCode} copié.`; } catch { $('#play-room-status').textContent = `Partage ce code : ${state.roomCode}`; } });
    const select = $('#play-bot-select'); if (select) select.innerHTML = FEATURED.map(bot => `<option value="${bot.id}">${bot.name} · ${bot.elo} Elo · ${bot.style}</option>`).join('');
  select.value = String(state.bot.id); $('#play-bot-name').textContent = `${state.bot.name} · ${state.bot.elo} Elo · ${state.bot.style}`;
  renderBotGallery(FEATURED, select);
  renderXP(); reset();
  window.addEventListener('pagehide', () => { stopClock(); clearInterval(state.onlineTimer); clearInterval(state.presenceTimer); state.roomUnsub?.(); state.chatUnsub?.(); engine.stop(); }, { once: true });
}
