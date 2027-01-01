// ChessAnalyx — Page Regarder : Retransmissions GM en direct (API Broadcast Lichess, avec attribution)
// et lecteurs officiels Twitch / YouTube avec leurs commentateurs.

import { Chess } from './vendor/chess.js';
import { getPieceSrc } from './board-theme.mjs';

const $ = (s, root = document) => root.querySelector(s);
const FILES = 'abcdefgh';

const OFFICIAL_STREAMS = [
  { id: 'twitch-chess', platform: 'twitch', channel: 'chess', title: 'Twitch · Chess (Commentateurs officiels)', host: 'chess' },
  { id: 'twitch-lichess', platform: 'twitch', channel: 'lichessdotorg', title: 'Twitch · Lichess Official', host: 'lichessdotorg' },
  { id: 'yt-fide', platform: 'youtube', channelId: 'UCis-3M96L1_W2sD0F38y4wQ', title: 'YouTube · FIDE Chess', url: 'https://www.youtube.com/@FIDE_chess/live' },
  { id: 'yt-chessbase', platform: 'youtube', channelId: 'UCIsEhwBMPkRHsEgqYAPQHsA', title: 'YouTube · ChessBase India', url: 'https://www.youtube.com/@ChessBaseIndiachannel/live' }
];

function splitMultiPgn(text) {
  return String(text || '')
    .split(/\n\n(?=\[Event\s)/g)
    .map(s => s.trim())
    .filter(Boolean)
    .slice(0, 30);
}

export function initWatchPage() {
  const root = $('#page-watch');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';

  const state = {
    broadcasts: [],
    games: [],
    activeGame: null,
    moves: [],
    ply: 0,
    flipped: false,
    activeStream: OFFICIAL_STREAMS[0].id
  };

  function paintBoard() {
    const boardEl = $('#watch-board');
    if (!boardEl) return;
    const chess = new Chess();
    for (let i = 0; i < state.ply; i++) {
      try { chess.move(state.moves[i].san); } catch { break; }
    }
    const last = state.ply > 0 ? state.moves[state.ply - 1] : null;
    const next = state.ply < state.moves.length ? state.moves[state.ply] : null;
    const files = state.flipped ? [...FILES].reverse() : [...FILES];
    const ranks = state.flipped ? [1,2,3,4,5,6,7,8] : [8,7,6,5,4,3,2,1];

    let html = ranks.flatMap(rank => files.map(file => {
      const sq = `${file}${rank}`;
      const p = chess.get(sq);
      const light = (FILES.indexOf(file) + rank) % 2 === 0;
      const isLast = last && (last.from === sq || last.to === sq);
      return `<div class="play-square ${light ? 'light' : 'dark'}${isLast ? ' selected' : ''}">${p ? `<img class="play-piece" src="${getPieceSrc(p.color, p.type)}" alt="" draggable="false" />` : ''}</div>`;
    })).join('');

    // Flèche d'analyse autorisée sur les retransmissions de grands maîtres
    if (next) {
      const coord = sq => {
        const f = sq.charCodeAt(0) - 97, r = 8 - Number(sq[1]);
        const c = state.flipped ? 7 - f : f, row = state.flipped ? 7 - r : r;
        return { x: c * 100 + 50, y: row * 100 + 50 };
      };
      const a = coord(next.from), b = coord(next.to);
      html += `<svg class="board-arrows" viewBox="0 0 800 800" aria-hidden="true"><defs><marker id="w-arr" markerWidth="4" markerHeight="4" refX="2.5" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 Z" fill="#38bdf8"/></marker></defs><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#38bdf8" stroke-width="14" stroke-linecap="round" opacity="0.82" marker-end="url(#w-arr)"/></svg>`;
    }

    boardEl.innerHTML = html;
    if ($('#watch-move-counter')) {
      $('#watch-move-counter').textContent = state.moves.length
        ? `${state.ply} / ${state.moves.length} coups`
        : 'En attente';
    }
  }

  function selectGame(idx) {
    const g = state.games[idx];
    if (!g) return;
    state.activeGame = g;
    state.moves = g.moves;
    state.ply = g.moves.length;
    $('#watch-game-title').textContent = `${g.white} vs ${g.black}`;
    $('#watch-game-sub').textContent = `${g.event || 'Tournoi en direct'} · Résultat : ${g.result || '*'}`;
    root.querySelectorAll('.watch-game-pill').forEach((el, i) => el.classList.toggle('active', i === idx));
    paintBoard();
  }

  async function loadRound(roundId, tourneyName) {
    const listEl = $('#watch-games-list');
    listEl.innerHTML = '<span class="play-muted">Chargement des échiquiers du tournoi…</span>';
    try {
      const res = await fetch(`https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`, {
        headers: { Accept: 'application/x-chess-pgn, text/plain' }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const pgnText = await res.text();
      const blocks = splitMultiPgn(pgnText);
      const parsedGames = [];
      for (const pgn of blocks) {
        const c = new Chess();
        try {
          if (c.loadPgn(pgn) === false) continue;
          const h = c.getHeaders?.() || {};
          parsedGames.push({
            white: h.White || 'Blancs',
            black: h.Black || 'Noirs',
            result: h.Result || '*',
            event: h.Event || tourneyName,
            pgn,
            moves: c.history({ verbose: true })
          });
        } catch {}
      }
      state.games = parsedGames;
      if (!parsedGames.length) {
        listEl.innerHTML = '<span class="play-muted">Aucune partie disponible pour cette ronde pour le moment.</span>';
        return;
      }
      listEl.innerHTML = parsedGames.map((g, i) => `
        <button type="button" class="watch-game-pill${i === 0 ? ' active' : ''}" data-watch-game="${i}">
          <b>${g.white}</b> vs <b>${g.black}</b> <small>${g.result}</small>
        </button>
      `).join('');
      selectGame(0);
    } catch {
      listEl.innerHTML = '<span class="play-muted">Impossible de charger les parties de cette ronde pour le moment.</span>';
    }
  }

  async function loadBroadcasts() {
    const box = $('#watch-broadcasts');
    box.innerHTML = '<div class="puzzle-card-loading"><span class="pay-spinner" aria-hidden="true"></span><p>Chargement des tournois Lichess…</p></div>';
    try {
      const res = await fetch('https://lichess.org/api/broadcast?nb=10', {
        headers: { Accept: 'application/x-ndjson, application/json' }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const items = text.trim().split('\n').filter(Boolean).map(line => {
        try { return JSON.parse(line); } catch { return null; }
      }).filter(Boolean);
      state.broadcasts = items;
      if (!items.length) {
        box.innerHTML = '<p class="play-muted">Aucun tournoi en direct trouvé actuellement.</p>';
        return;
      }
      box.innerHTML = items.map((b, idx) => {
        const tour = b.tour || {};
        const round = b.round || (Array.isArray(b.rounds) ? b.rounds.find(r => r.ongoing) || b.rounds[0] : null);
        const ongoing = round?.ongoing;
        return `
          <button type="button" class="watch-event-card${idx === 0 ? ' active' : ''}" data-round-id="${round?.id || ''}" data-tour-name="${(tour.name || 'Tournoi').replace(/"/g, '')}">
            <div class="watch-event-top">
              <span class="watch-live-badge ${ongoing ? 'live' : ''}">${ongoing ? '● EN DIRECT' : 'TERMINÉ / À VENIR'}</span>
              <small>${round?.name || ''}</small>
            </div>
            <strong>${tour.name || 'Tournoi officiel'}</strong>
            <p>${(tour.description || 'Retransmission officielle via Lichess Broadcast.').slice(0, 110)}</p>
          </button>
        `;
      }).join('');

      const firstBtn = box.querySelector('[data-round-id]');
      if (firstBtn?.dataset.roundId) {
        void loadRound(firstBtn.dataset.roundId, firstBtn.dataset.tourName);
      }
    } catch {
      box.innerHTML = '<p class="play-muted">API Lichess Broadcast momentanément indisponible. Réessaie dans un instant.</p>';
    }
  }

  function renderStreams() {
    const tabs = $('#watch-stream-tabs');
    const player = $('#watch-stream-player');
    if (!tabs || !player) return;
    tabs.innerHTML = OFFICIAL_STREAMS.map(s => `
      <button type="button" class="button ${s.id === state.activeStream ? 'button-primary' : 'button-outline'} button-small" data-stream="${s.id}">${s.title}</button>
    `).join('');
    const current = OFFICIAL_STREAMS.find(s => s.id === state.activeStream) || OFFICIAL_STREAMS[0];
    const parentHost = location.hostname || 'localhost';
    const src = current.platform === 'twitch'
      ? `https://player.twitch.tv/?channel=${encodeURIComponent(current.channel)}&parent=${encodeURIComponent(parentHost)}&muted=true`
      : `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(current.channelId)}`;
    const fallbackUrl = current.platform === 'twitch'
      ? `https://www.twitch.tv/${encodeURIComponent(current.channel)}`
      : current.url;
    player.innerHTML = `
      <div class="watch-iframe-wrap">
        <iframe src="${src}" title="${current.title}" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>
      </div>
      <p class="watch-stream-note">Lecteur officiel intégré (${current.title}). <a href="${fallbackUrl}" target="_blank" rel="noopener noreferrer">Ouvrir directement sur ${current.platform === 'twitch' ? 'Twitch' : 'YouTube'}</a></p>
    `;
  }

  root.addEventListener('click', event => {
    const evCard = event.target.closest('[data-round-id]');
    if (evCard) {
      root.querySelectorAll('.watch-event-card').forEach(c => c.classList.toggle('active', c === evCard));
      if (evCard.dataset.roundId) void loadRound(evCard.dataset.roundId, evCard.dataset.tourName);
      return;
    }
    const gBtn = event.target.closest('[data-watch-game]');
    if (gBtn) { selectGame(Number(gBtn.dataset.watchGame)); return; }
    const sBtn = event.target.closest('[data-stream]');
    if (sBtn) { state.activeStream = sBtn.dataset.stream; renderStreams(); return; }
  });

  $('#watch-refresh')?.addEventListener('click', () => void loadBroadcasts());
  $('#watch-flip')?.addEventListener('click', () => { state.flipped = !state.flipped; paintBoard(); });
  $('#watch-first')?.addEventListener('click', () => { state.ply = 0; paintBoard(); });
  $('#watch-prev')?.addEventListener('click', () => { state.ply = Math.max(0, state.ply - 1); paintBoard(); });
  $('#watch-next')?.addEventListener('click', () => { state.ply = Math.min(state.moves.length, state.ply + 1); paintBoard(); });
  $('#watch-last')?.addEventListener('click', () => { state.ply = state.moves.length; paintBoard(); });
  $('#watch-analyze-btn')?.addEventListener('click', () => {
    if (!state.activeGame?.pgn) return;
    window.dispatchEvent(new CustomEvent('chessanalyx:open-pgn', {
      detail: { pgn: state.activeGame.pgn, white: state.activeGame.white, black: state.activeGame.black, source: 'broadcast' }
    }));
  });

  window.addEventListener('chessanalyx:theme-changed', () => paintBoard());
  renderStreams();
  paintBoard();
  void loadBroadcasts();
}
