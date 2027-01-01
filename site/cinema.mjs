import { Chess } from './vendor/chess.js';
import { getPieceSrc } from './board-theme.mjs';
import { playChessSound, soundKindForMove, isSoundMuted } from './sounds.js';

const MATCHS = [
  ['L’Immortelle, Londres 1851', 'Anderssen contre Kieseritzky', '1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7#'],
  ['La partie de l’Opéra, Paris 1858', 'Morphy contre le duc de Brunswick et le comte Isouard', '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#']
];
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const xy = sq => `translate(${(sq.charCodeAt(0) - 97) * 100}%, ${(8 - sq[1]) * 100}%)`;

document.head.append(el('style', { textContent: `
#cine{border:0;padding:16px;border-radius:16px;background:#101511;color:#fff;width:min(94vw,560px,70vh)}#cine::backdrop{background:#000d}
#cine .b{position:relative;width:100%;aspect-ratio:1;background:repeating-conic-gradient(#769656 0 25%,#eeeed2 0 50%) 0 0/25% 25%;overflow:hidden}
#cine .b img{position:absolute;left:0;top:0;width:12.5%;height:12.5%;transition:transform .35s ease}
#cine progress{width:100%;accent-color:#5cb85c}#cine h2{margin:0 0 4px;font-size:20px}#cine p{margin:6px 0;min-height:1.5em}
#cine button,#cine-list button{font:inherit;border:0;border-radius:8px;padding:10px 14px;margin:4px 6px 0 0;background:#3f8f4f;color:#fff;cursor:pointer}
#cine-list button{display:block;width:100%;text-align:left}` }));

function say(text) {
  if (isSoundMuted() || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'fr-FR'; speechSynthesis.speak(u);
}
function dialog(...kids) {
  document.getElementById('cine')?.remove();
  const d = el('dialog', { id: 'cine' }, ...kids); document.body.append(d);
  d.addEventListener('close', () => { window.speechSynthesis?.cancel(); d.remove(); });
  d.showModal(); return d;
}

export function playVideo({ title, subtitle = '', fen, moves, pauseAt = 0 }) {
  let speed = 1;
  const game = fen ? new Chess(fen) : new Chess();
  const start = game.fen();
  const history = moves.map(m => game.move(m));
  const board = el('div', { className: 'b' }), caption = el('p'), bar = el('progress', { max: history.length, value: 0 });
  let i = 0, timer = null, pos = new Chess(start);
  const draw = () => board.replaceChildren(...pos.board().flat().filter(Boolean).map(p => {
    const img = el('img', { src: getPieceSrc(p.color, p.type), alt: '' }); img.dataset.sq = p.square; img.style.transform = xy(p.square); return img; }));
  const toggle = el('button', { textContent: 'Pause' });
  const stop = () => { clearTimeout(timer); timer = null; toggle.textContent = 'Lecture'; };
  const step = () => {
    if (!d.isConnected) return;
    if (i >= history.length) return stop();
    const m = history[i++];
    board.querySelector(`[data-sq="${m.to}"]`)?.remove();
    const img = board.querySelector(`[data-sq="${m.from}"]`); if (img) img.style.transform = xy(m.to);
    playChessSound(soundKindForMove(m));
    pos.move(m.san); bar.value = i; caption.textContent = `Coup ${Math.ceil(i / 2)} : ${m.san}`;
    if (m.san.endsWith('#')) say('Échec et mat !');
    timer = setTimeout(() => { draw();
      if (i === pauseAt) { stop(); toggle.textContent = 'Voir la solution'; caption.textContent = 'À toi : quel est le meilleur coup ?'; say(caption.textContent); return; }
      step(); }, 1100 / speed);
  };
  const play = () => { toggle.textContent = 'Pause'; timer = setTimeout(step, 600); };
  const reset = () => { stop(); i = 0; bar.value = 0; caption.textContent = ''; pos = new Chess(start); draw(); play(); };
  toggle.onclick = () => (timer ? (stop(), draw()) : i >= history.length ? reset() : play());
  const d = dialog(el('h2', { textContent: title }), el('p', { textContent: subtitle }), board, bar, caption,
    toggle, el('button', { textContent: 'Revoir', onclick: reset }), el('button', { textContent: 'Fermer', onclick: () => d.close() }));
  const pace = el('button', { textContent: 'Vitesse ×1' });
  pace.onclick = () => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; pace.textContent = 'Vitesse ×' + speed; };
  const share = el('button', { textContent: 'Partager' });
  share.onclick = async () => {
    const data = JSON.stringify({ t: title, s: subtitle, f: start, m: history.map(m => m.san), p: pauseAt });
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('v', btoa(String.fromCharCode(...new TextEncoder().encode(data))));
    try {
      if (navigator.share) await navigator.share({ title, url: url.href });
      else { await navigator.clipboard.writeText(url.href); share.textContent = 'Lien copié'; }
    } catch {}
  };
  d.append(pace, share, el('button', { textContent: 'Plein écran', onclick: () => d.requestFullscreen?.().catch(() => {}) }));
  d.addEventListener('close', () => clearTimeout(timer));
  draw(); say(title); play();
}

const fromPgn = (title, subtitle, pgn) => { const g = new Chess(); g.loadPgn(pgn); const h = g.history({ verbose: true });
  return { title, subtitle, fen: h[0]?.before, moves: h.map(m => m.san) }; };

async function dailyPuzzle(offset) {
  const { default: all } = await import('./data/puzzles-seed.js');
  const p = all[(Math.floor(Date.now() / 864e5) + offset) % all.length];
  const uci = [p.u, ...(Array.isArray(p.m) ? p.m : p.m.split(' '))].filter(Boolean);
  playVideo({ title: 'Problème du jour ' + (offset + 1), subtitle: `Niveau ${p.r} : trouve la suite avant la vidéo`, fen: p.f, pauseAt: 1,
    moves: uci.map(u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })) });
}

function gallery() {
  const item = (text, onclick) => el('button', { textContent: text, onclick });
  const list = el('div', { id: 'cine-list' },
    ...[0, 1, 2].map(n => item('Problème du jour ' + (n + 1), () => dailyPuzzle(n))),
    ...MATCHS.map(m => item(m[0], () => playVideo(fromPgn(...m)))),
    item('Ma partie (PGN du lecteur)', () => {
      try { const v = fromPgn('Ma partie', '', document.getElementById('pgn-input').value); if (!v.moves.length) throw 0; playVideo(v); }
      catch { alert('Colle d’abord une partie dans « Lecteur PGN ».'); } }));
  const d = dialog(el('h2', { textContent: 'Vidéos' }), list, el('button', { textContent: 'Fermer', onclick: () => d.close() }));
}

document.querySelector('.sidebar-bottom')?.before(el('button', { className: 'nav-item', type: 'button', title: 'Vidéos', onclick: gallery,
  innerHTML: '<span class="nav-icon"><i class="fa-solid fa-circle-play"></i></span> Vidéos' }));
// Sur mobile : bouton flottant au-dessus de la barre du bas
if (matchMedia('(max-width:899px)').matches) document.querySelector('.main-area')?.append(el('button', { type: 'button', textContent: '▶ Vidéos', onclick: gallery,
  style: 'position:fixed;right:12px;bottom:calc(var(--tabbar,0px) + 72px);z-index:40;border:0;border-radius:24px;padding:12px 16px;background:#3f8f4f;color:#fff' }));

// Ouverture d'une vidéo partagée (?v=...)
const shared = new URLSearchParams(location.search).get('v');
if (shared) {
  try {
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(shared.replaceAll(' ', '+')), c => c.charCodeAt(0))));
    playVideo({ title: String(v.t), subtitle: String(v.s || ''), fen: v.f, moves: v.m, pauseAt: Number(v.p) || 0 });
  } catch { console.warn('Lien vidéo illisible'); }
}
