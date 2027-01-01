// Parcours progressif : étapes à débloquer, 3 vies, et révision des erreurs.
import { Chess } from './vendor/chess.js';
import { getPieceSrc } from './board-theme.mjs';

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const PROGRESS = 'chessanalyx-learning-progress-v1', ERRORS = 'chessanalyx-path-errors';

export function initPath(lessons, award) {
  const root = document.getElementById('learn-path'); if (!root || root.dataset.pathReady) return;
  root.dataset.pathReady = '1';
  const steps = lessons.flatMap(o => {
    const chunkSize = Math.max(2, Math.ceil(o.moves.length / 2));
    return [0, 1].map(part => {
      const items = o.moves.map((san, ply) => ({ id: o.id, ply, why: o.why[ply] || o.goal || '' }))
        .slice(part * chunkSize, (part + 1) * chunkSize);
      return items.length ? { id: `path-${o.id}-${part}`, name: `${o.name}${part ? ' II' : ' I'}`, category: o.category || 'Ouvertures', items } : null;
    }).filter(Boolean);
  });
  let run = null;

  function map() {
    run = null;
    const p = load(PROGRESS, {}), done = new Set(p.lessons || []), errors = load(ERRORS, []);
    const next = steps.findIndex(s => !done.has(s.id));
    root.innerHTML = `<div class="path-stats"><span>🔥 ${p.dailyStreak || 0} jour(s)</span><span>⭐ ${p.xp || 0} XP</span><span>🏁 ${steps.filter(s => done.has(s.id)).length}/${steps.length}</span></div>
      ${errors.length ? `<button type="button" class="button button-primary path-review" data-review>Revoir mes erreurs (${errors.length})</button>` : ''}
      <div class="path-track">${steps.map((s, i) => {
        const state = done.has(s.id) ? 'done' : i === next ? 'now' : 'locked';
        return `<button type="button" class="path-node ${state}" style="--x:${[0, 55, 80, 55, 0, -55, -80, -55][i % 8]}px" data-step="${i}" ${state === 'locked' ? 'disabled' : ''}><i>${state === 'done' ? '✓' : state === 'now' ? '♞' : '🔒'}</i><small>${s.name}</small></button>`;
      }).join('')}</div>`;
  }

  function start(step, items) {
    run = { step, queue: [...items], total: items.length, ok: 0, lives: 3, from: null, note: '' };
    ask();
    root.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function position() {
    const item = run.queue[0];
    const o = lessons.find(x => x.id === item.id) || lessons[0];
    const game = new Chess(o.startFen || undefined);
    o.moves.slice(0, item.ply).forEach(m => { try { game.move(m); } catch {} });
    return { item, o, game, san: o.moves[item.ply] };
  }

  function ask() {
    const { o, game, item } = position();
    const flip = game.turn() === 'b';
    const squares = game.board().flatMap((row, r) => row.map((pc, c) => ({ pc, sq: 'abcdefgh'[c] + (8 - r), light: (r + c) % 2 === 0 })));
    if (flip) squares.reverse();
    root.innerHTML = `<div class="path-lesson"><div class="path-top"><button type="button" data-quit aria-label="Quitter">✕</button><progress value="${run.ok}" max="${run.total}"></progress><span>${'❤️'.repeat(run.lives)}</span></div>
      <h3>${o.name} : joue le coup des ${flip ? 'Noirs' : 'Blancs'}</h3><p>${item.why}</p>
      <div class="path-board">${squares.map(s => `<button type="button" data-sq="${s.sq}" class="${s.light ? 'l' : 'd'}${run.from === s.sq ? ' sel' : ''}" aria-label="${s.sq}">${s.pc ? `<img src="${getPieceSrc(s.pc.color, s.pc.type)}" alt="">` : ''}</button>`).join('')}</div>
      <p class="path-note" role="status">${run.note}</p></div>`;
  }

  function play(sq) {
    const { item, game, san } = position(), piece = game.get(sq);
    if (piece?.color === game.turn()) { run.from = sq; return ask(); }
    if (!run.from) return;
    let move; try { move = game.move({ from: run.from, to: sq, promotion: 'q' }); } catch { move = null; }
    run.from = null;
    if (!move) return ask();
    const errors = load(ERRORS, []), same = e => e.id === item.id && e.ply === item.ply;
    if (move.san === san) {
      window.ChessAnalyxSound?.play?.('move');
      run.queue.shift(); run.ok++; run.note = `✅ Bravo : ${san}`;
      if (!run.step) save(ERRORS, errors.filter(e => !same(e)));
    } else {
      window.ChessAnalyxSound?.play?.('blunder');
      run.lives--; run.note = `❌ Le bon coup était ${san}. Il reviendra.`;
      if (!errors.some(same)) save(ERRORS, [...errors, item].slice(-30));
      run.queue.push(run.queue.shift());
    }
    if (!run.lives || !run.queue.length) return end();
    ask();
  }

  function end() {
    const won = !run.queue.length;
    if (won && run.step) award(20, run.step.id);
    root.innerHTML = `<div class="path-lesson path-end"><b>${won ? '🎉' : '💪'}</b><h3>${won ? 'Leçon réussie !' : 'Plus de vies, recommence !'}</h3><button type="button" class="button button-primary" data-quit>Continuer</button></div>`;
  }

  root.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.step) start(steps[t.dataset.step], steps[t.dataset.step].items);
    else if ('review' in t.dataset) start(null, load(ERRORS, []).slice(0, 8));
    else if ('quit' in t.dataset) map();
    else if (t.dataset.sq && run) play(t.dataset.sq);
  });
  window.addEventListener('chessanalyx:theme-changed', () => { if (run) ask(); });
  window.addEventListener('focus', () => { if (!run) map(); });
  map();
}
