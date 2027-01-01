import { Chess } from './vendor/chess.js';
import { initPath } from './path.mjs';
import { getPieceSrc } from './board-theme.mjs';
import { recordLearningActivity } from './progress-utils.mjs';

const $ = s => document.querySelector(s);

export const OPENINGS = [
  // ---- RÈGLES ----
  {
    id: 'rules-castling', category: 'Règles', name: 'Le roque et la sécurité', eco: 'RÈGLES', level: 'Débutant',
    startFen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    moves: ['O-O', 'O-O'],
    why: [
      'Le petit roque met le roi à l’abri en g1 et active la tour en f1 en un seul coup.',
      'Les Noirs roquent à leur tour pour protéger leur roi et relier leurs tours.'
    ],
    goal: 'Comprendre comment le roque protège le roi et développe une tour.',
    quiz: { q: 'Quand le roque est-il interdit ?', options: ['Si le roi est en échec ou traverse une case attaquée', 'Quand la dame est encore sur l’échiquier', 'Après le 10e coup'], answer: 0, explain: 'Le roi ne peut ni roquer s’il est en échec, ni traverser ou atterrir sur une case contrôlée par l’adversaire.' }
  },
  {
    id: 'rules-enpassant', category: 'Règles', name: 'La prise en passant', eco: 'RÈGLES', level: 'Débutant',
    startFen: 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
    moves: ['exd6', 'Qxd6'],
    why: [
      'Le pion noir vient d’avancer de deux cases (d7-d5) à côté du pion blanc e5 : la prise en passant exd6 est autorisée uniquement au coup suivant.',
      'La dame noire reprend le pion en d6.'
    ],
    goal: 'Maîtriser la règle spéciale de la prise en passant.',
    quiz: { q: 'Pendant combien de coups peut-on effectuer une prise en passant ?', options: ['Uniquement immédiatement au coup suivant', 'À tout moment de la partie', 'Uniquement en finale'], answer: 0, explain: 'Si tu ne prends pas en passant tout de suite, le droit disparaît au coup suivant.' }
  },
  {
    id: 'rules-mate-backrank', category: 'Règles', name: 'Échec et mat du couloir', eco: 'RÈGLES', level: 'Débutant',
    startFen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    moves: ['Rd8#'],
    why: ['La tour descend en d8 : le roi noir est bloqué par ses propres pions et ne peut fuir. Échec et mat !'],
    goal: 'Reconnaître le mat du couloir et penser à créer une case de fuite.',
    quiz: { q: 'Comment prévenir un mat du couloir ?', options: ['Avancer un pion devant le roi (ex. h3 ou h6) pour créer un luft', 'Mettre la dame en a1', 'Ne jamais roquer'], answer: 0, explain: 'Une petite case de fuite (luft) empêche la tour adverse de mater sur la dernière rangée.' }
  },

  // ---- TACTIQUES ----
  {
    id: 'tactic-fork', category: 'Tactiques', name: 'La fourchette royale', eco: 'TACTIQUE', level: 'Débutant',
    startFen: 'r1bqkb1r/pppp1ppp/2n5/4p3/2B1n3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 5',
    moves: ['Bxf7+', 'Kxf7', 'Nxe5+'],
    why: [
      'Le fou sacrifie en f7 pour attirer le roi sur une case vulnérable.',
      'Le roi est obligé de reprendre en f7.',
      'Le cavalier prend e5 avec échec et fourchette sur le roi et le cavalier e4 (ou menace tactique) !'
    ],
    goal: 'Attirer une pièce ou le roi sur une case où une fourchette devient fatale.',
    quiz: { q: 'Quelle pièce est la plus célèbre pour faire des fourchettes ?', options: ['Le cavalier, car il saute et attaque dans 8 directions', 'La tour', 'Le roi'], answer: 0, explain: 'Le cavalier attaque des cases que les pièces adverses ne peuvent pas contrer en s’interposant.' }
  },
  {
    id: 'tactic-pin', category: 'Tactiques', name: 'Le clouage absolu', eco: 'TACTIQUE', level: 'Intermédiaire',
    startFen: '4k3/8/4r3/8/8/8/4R3/4K3 w - - 0 1',
    moves: ['Rxe6+'],
    why: ['La tour noire est clouée devant son roi, ou ici capturée directement avec échec décisif.'],
    goal: 'Exploiter une pièce clouée qui ne peut pas bouger sans exposer le roi.'
  },
  {
    id: 'tactic-skewer', category: 'Tactiques', name: 'L’enfilade de tour', eco: 'TACTIQUE', level: 'Intermédiaire',
    startFen: '4k2q/8/8/8/8/8/8/R3K3 w - - 0 1',
    moves: ['Ra8+', 'Kf7', 'Rxh8'],
    why: [
      'La tour donne échec en a8 sur la même rangée que le roi et la dame.',
      'Le roi noir est forcé de s’écarter en f7.',
      'La tour capture la dame noire sans défense en h8 !'
    ],
    goal: 'Forcer une pièce de grande valeur à s’écarter pour capturer celle qui se trouve derrière.'
  },

  // ---- OUVERTURES ----
  { id:'italian', category:'Ouvertures', name:'Partie italienne', eco:'C50–C59', level:'Débutant', moves:['e4','e5','Nf3','Nc6','Bc4','Bc5','c3','Nf6','d4','exd4','cxd4','Bb4+'], why:['Occupe le centre et libère le fou.','Répond symétriquement et contrôle e4.','Développe le cavalier avec tempo.','Défend e5 et développe une pièce.','Vise la case f7, point sensible des Noirs.','Développe le fou et met la pression sur le centre.','Prépare d4 pour construire un centre fort.','Développe en attaquant e4.','Ouvre le centre pendant que les pièces sont actives.','Échange le pion central blanc.','Reprend avec un pion et ouvre la colonne c.','Échec intermédiaire : développe avec tempo.'], goal:'Développer rapidement les pièces et contrôler le centre.' },
  { id:'sicilian', category:'Ouvertures', name:'Défense sicilienne', eco:'B20–B99', level:'Intermédiaire', moves:['e4','c5','Nf3','d6','d4','cxd4','Nxd4','Nf6','Nc3','a6'], why:['Prend de l’espace au centre.','Combat e4 depuis le flanc et crée une structure asymétrique.','Développe et prépare d4.','Soutient e5 et prépare le développement.','Ouvre le centre pour obtenir de l’activité.','Échange le pion c contre le pion d.','Reprend avec une pièce et centralise le cavalier.','Attaque e4 et développe.','Renforce e4 et prépare le développement.','Prépare ...b5 et limite les pièces blanches.'], goal:'Créer un jeu dynamique et des positions déséquilibrées.' },
  { id:'queens-gambit', category:'Ouvertures', name:'Gambit dame', eco:'D06–D69', level:'Débutant', moves:['d4','d5','c4','e6','Nc3','Nf6','Bg5','Be7','e3','O-O'], why:['Contrôle le centre.','Occupe le centre et soutient e4.','Propose un pion pour détourner d5.','Soutient d5 et ouvre le fou.','Développe et augmente la pression sur d5.','Développe et contrôle e4.','Cloue le cavalier f6.','Développe et casse le clouage.','Renforce d4 et ouvre le fou f1.','Met le roi en sécurité.'], goal:'Obtenir une pression durable au centre et sur l’aile dame.' },
  { id:'french', category:'Ouvertures', name:'Défense française', eco:'C00–C19', level:'Intermédiaire', moves:['e4','e6','d4','d5','Nc3','Nf6','Bg5','Bb4','e5','h6'], why:['Prend de l’espace.','Prépare ...d5 et protège le pion d5.','Construit un centre de pions.','Attaque immédiatement e4.','Développe et défend e4.','Attaque e4 et développe.','Cloue le cavalier.','Cloue le cavalier c3 et exerce une pression.','Gagne de l’espace et chasse le cavalier.','Questionne le fou g5.'], goal:'Contester le centre blanc puis attaquer sa chaîne de pions.' },
  { id:'ruy', category:'Ouvertures', name:'Partie espagnole', eco:'C60–C99', level:'Intermédiaire', moves:['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','O-O','Be7'], why:['Contrôle le centre.','Occupe le centre.','Développe en attaquant e5.','Défend e5 et développe.','Met la pression sur le défenseur de e5.','Demande au fou de se décider.','Conserve le clouage indirect.','Développe et attaque e4.','Roi en sécurité et tour active.','Développe sans affaiblir le roi.'], goal:'Construire une pression positionnelle sur le centre noir.' },
  { id:'london', category:'Ouvertures', name:'Système de Londres', eco:'D02–D05', level:'Débutant', moves:['d4','d5','Nf3','Nf6','Bf4','e6','e3','Bd6','Bg3','O-O'], why:['Contrôle le centre.','Répond par une occupation centrale.','Développe et contrôle e5.','Développe et contrôle e4.','Place le fou hors de la chaîne de pions.','Ouvre le fou f8.','Renforce d4 et libère le fou f1.','Échange ou force une décision du fou f4.','Conserve le fou actif.','Met le roi en sécurité.'], goal:'Obtenir un développement harmonieux avec un plan facile à retenir.', quiz:{q:'Quel est le plan typique du système de Londres ?',options:['Développer rapidement le fou en f4 et soutenir le centre','Sacrifier immédiatement la dame','Avancer tous les pions de l’aile roi'],answer:0,explain:'Le fou sort tôt en f4, puis les Blancs renforcent le centre et développent leurs pièces.'} },
  { id:'kings-indian', category:'Ouvertures', name:'Défense est-indienne', eco:'E60–E99', level:'Intermédiaire', moves:['d4','Nf6','c4','g6','Nc3','Bg7','e4','d6','Nf3','O-O','Be2','e5'], why:['Occupe le centre.','Développe et contrôle e4.','Gagne de l’espace.','Prépare le fianchetto du fou.','Renforce le centre.','Place le fou sur la grande diagonale.','Construis un centre de pions.','Contrôle e5 et prépare le développement.','Développe et défend le centre.','Met le roi en sécurité.','Développe le fou.','Conteste le centre blanc.'], goal:'Laisser les Blancs occuper le centre puis le contre-attaquer.', quiz:{q:'Quel est le principe stratégique des Noirs ?',options:['Contester le centre depuis une structure compacte','Échanger toutes les pièces immédiatement','Jouer sans développer les cavaliers'],answer:0,explain:'Les Noirs acceptent souvent un centre blanc avancé pour le miner ensuite.'} },
  { id:'caro-kann', category:'Ouvertures', name:'Défense Caro-Kann', eco:'B10–B19', level:'Intermédiaire', moves:['e4','c6','d4','d5','Nc3','dxe4','Nxe4','Bf5','Ng3','Bg6','Nf3','Nd7'], why:['Occupe le centre.','Prépare ...d5 sans bloquer le fou c8.','Soutient e4.','Attaque le centre blanc.','Développe et défend e4.','Échange le pion central.','Reprend avec une pièce.','Développe le fou hors de la chaîne de pions.','Attaque le fou et gagne un tempo.','Conserve le fou actif.','Développe et contrôle e5.','Développe le cavalier.'], goal:'Obtenir une structure solide et un développement sain.' },

  // ---- STRATÉGIE ----
  {
    id: 'strategy-open-file', category: 'Stratégie', name: 'Contrôler une colonne ouverte', eco: 'STRATÉGIE', level: 'Intermédiaire',
    startFen: '3r2k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1',
    moves: ['Rc7'],
    why: ['La tour s’empare de la 7e rangée via la colonne ouverte c pour attaquer les pions et couper le roi.'],
    goal: 'Placer ses tours sur les colonnes ouvertes puis pénétrer sur la 7e rangée.',
    quiz: { q: 'Pourquoi la 7e rangée est-elle si forte pour une tour ?', options: ['Elle attaque les pions non avancés et enferme le roi adverse', 'Elle protège les fous', 'Elle permet de roquer deux fois'], answer: 0, explain: 'Une tour sur la 7e rangée paralyse le camp adverse et crée des menaces de mat.' }
  },
  {
    id: 'strategy-outpost', category: 'Stratégie', name: 'L’avant-poste du cavalier', eco: 'STRATÉGIE', level: 'Intermédiaire',
    startFen: 'r2q1rk1/pp2bppp/2p1bn2/3p4/3P4/2N1PN2/PP2BPPP/R2Q1RK1 w - - 0 10',
    moves: ['Ne5'],
    why: ['Le cavalier s’installe en e5, une case forte qu’aucun pion noir ne peut chasser facilement.'],
    goal: 'Identifier les trous dans la structure de pions adverse pour y loger un cavalier.'
  },

  // ---- FINALES ----
  {
    id: 'endgame-opposition', category: 'Finales', name: 'L’opposition des rois', eco: 'FINALE', level: 'Intermédiaire',
    startFen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1',
    moves: ['Kd4', 'Kd6', 'e5+', 'Ke6', 'Ke4'],
    why: [
      'Le roi blanc avance en d4 pour soutenir son pion et prendre l’espace.',
      'Le roi noir maintient la défense devant le pion.',
      'Le pion avance avec échec, chassant le roi noir.',
      'Le roi noir bloque en e6.',
      'Le roi blanc prend l’opposition face au roi noir : les Noirs devront céder le passage.'
    ],
    goal: 'Utiliser l’opposition pour escorter un pion jusqu’à la promotion.',
    quiz: { q: 'À quoi sert l’opposition en finale de pions ?', options: ['Forcer le roi adverse à reculer pour laisser passer son roi ou son pion', 'Échanger les tours', 'Obtenir le pat'], answer: 0, explain: 'Celui qui prend l’opposition oblige l’autre roi à céder des cases clés.' }
  },
  {
    id: 'endgame-queen-mate', category: 'Finales', name: 'Mater avec Roi et Dame', eco: 'FINALE', level: 'Débutant',
    startFen: '7k/8/5K2/8/8/8/8/3Q4 w - - 0 1',
    moves: ['Qg4', 'Kh7', 'Qg7#'],
    why: [
      'La dame coupe le roi noir sur la colonne g et le pousse au coin.',
      'Le roi noir n’a que h7.',
      'Échec et mat en g7, soutenu par le roi en f6 !'
    ],
    goal: 'Combiner le roi et la dame pour enfermer le roi adverse sur le bord.'
  }
];

let activeCategory = 'Toutes';
let current = OPENINGS[0];
let ply = 0;
let chess = new Chess(current.startFen || undefined);
const XP_KEY = 'chessanalyx-learning-progress-v1';

export function award(amount, lessonId) {
  let p = {}; try { p = JSON.parse(localStorage.getItem(XP_KEY) || '{}'); } catch {}
  if ((p.lessons || []).includes(lessonId)) return;
  p = recordLearningActivity(p, { amount, reason: 'lesson', lessonId });
  try { localStorage.setItem(XP_KEY, JSON.stringify(p)); } catch {}
  window.dispatchEvent(new CustomEvent('chessanalyx:progress', { detail: { ...p, amount, reason: 'lesson' } }));
  const el = $('#learn-xp'); if (el) el.textContent = `${p.xp} XP`;
}

function renderBoard() {
  const board = $('#learn-board'); if (!board) return;
  const fen = chess.board();
  board.innerHTML = fen.flatMap((row, r) => row.map((p, c) => {
    const light = (r + c) % 2 === 0;
    return `<span class="learn-square ${light ? 'light' : 'dark'}">${p ? `<img src="${getPieceSrc(p.color, p.type)}" alt="" />` : ''}</span>`;
  })).join('');
}

function renderQuiz() {
  const q = $('#learn-quiz'); if (!q) return;
  const quiz = current.quiz;
  if (!quiz) { q.innerHTML = '<p class="learn-quiz-muted">Rejoue les coups ou clique sur une étape du parcours ci-dessus pour pratiquer.</p>'; return; }
  q.innerHTML = `<div class="learn-quiz-head"><strong>Vérifie ta compréhension</strong><span>+15 XP</span></div><p>${quiz.q}</p><div class="learn-quiz-options">${quiz.options.map((o, i) => `<button type="button" class="learn-quiz-option" data-answer="${i}">${o}</button>`).join('')}</div><p class="learn-quiz-feedback" aria-live="polite"></p>`;
  q.querySelectorAll('[data-answer]').forEach(btn => btn.addEventListener('click', () => {
    const picked = Number(btn.dataset.answer), correct = picked === quiz.answer;
    q.querySelectorAll('button').forEach(b => {
      b.disabled = true;
      if (Number(b.dataset.answer) === quiz.answer) b.classList.add('correct');
      else if (b === btn) b.classList.add('incorrect');
    });
    const feedback = q.querySelector('.learn-quiz-feedback');
    feedback.textContent = (correct ? 'Bonne réponse ! ' : 'Pas tout à fait. ') + quiz.explain;
    if (correct) award(15, `${current.id}-quiz`);
  }));
}

function renderCatalog() {
  const catBox = $('#learn-catalog'); if (!catBox) return;
  const categories = ['Toutes', 'Règles', 'Tactiques', 'Ouvertures', 'Stratégie', 'Finales'];
  const filtered = activeCategory === 'Toutes' ? OPENINGS : OPENINGS.filter(o => o.category === activeCategory);
  catBox.innerHTML = `
    <div class="learn-cat-tabs">${categories.map(c => `<button type="button" class="learn-cat-tab${c === activeCategory ? ' active' : ''}" data-cat="${c}">${c}</button>`).join('')}</div>
    <div class="learn-cat-list">${filtered.map(o => `<button type="button" class="learn-opening${o.id === current.id ? ' active' : ''}" data-opening="${o.id}"><strong>${o.name}</strong><span>${o.category} · ${o.level}</span></button>`).join('')}</div>
  `;
}

function render() {
  chess = new Chess(current.startFen || undefined);
  for (let i = 0; i < ply; i++) { try { chess.move(current.moves[i]); } catch { break; } }
  renderBoard();
  const moves = current.moves.map((m, i) => `<button type="button" class="learn-move ${i === ply - 1 ? 'active' : ''}" data-ply="${i + 1}">${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '…'} ${m}</button>`).join('');
  $('#learn-moves').innerHTML = moves;
  $('#learn-title').textContent = current.name;
  $('#learn-eco').textContent = `${current.category.toUpperCase()} · ${current.eco} · ${current.level}`;
  $('#learn-goal').textContent = current.goal;
  $('#learn-explanation').textContent = ply ? (current.why[ply - 1] || current.goal) : 'Clique sur Coup suivant pour découvrir cette leçon étape par étape.';
  $('#learn-counter').textContent = `${ply} / ${current.moves.length} demi-coups`;
  $('#learn-prev').disabled = ply === 0;
  $('#learn-next').disabled = ply >= current.moves.length;
  renderQuiz();
  renderCatalog();
}

export function initLearnPage() {
  initPath(OPENINGS, award);
  const root = $('#learn-workspace'); if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  $('#learn-catalog').addEventListener('click', e => {
    const cat = e.target.closest('[data-cat]');
    if (cat) { activeCategory = cat.dataset.cat; renderCatalog(); return; }
    const b = e.target.closest('[data-opening]');
    if (!b) return;
    current = OPENINGS.find(o => o.id === b.dataset.opening) || OPENINGS[0];
    ply = 0;
    render();
  });
  $('#learn-prev').addEventListener('click', () => { ply = Math.max(0, ply - 1); render(); });
  $('#learn-next').addEventListener('click', () => {
    if (ply < current.moves.length) {
      ply++;
      window.ChessAnalyxSound?.play?.('move');
      render();
      if (ply === current.moves.length) award(25, current.id);
    }
  });
  $('#learn-reset').addEventListener('click', () => { ply = 0; render(); });
  $('#learn-moves').addEventListener('click', e => { const b = e.target.closest('[data-ply]'); if (b) { ply = Number(b.dataset.ply); render(); } });
  window.addEventListener('chessanalyx:theme-changed', () => renderBoard());
  render();
}
