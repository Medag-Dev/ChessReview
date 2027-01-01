// ChessAnalyx — Catalogue des bots (20 personnages originaux + 2 Boss + 1 000 profils gradués).
// Aucun nom ni photo de personne réelle.

const STYLES = ['tactique', 'agressif', 'positionnel', 'défensif', 'imprévisible'];
const NAMES = ['Aster','Bastion','Cavalier','Dynamo','Eclipse','Falcon','Gambit','Helios','Iris','Jade','Kairo','Lynx','Mistral','Nova','Orion','Phoenix','Quartz','Rook','Sphinx','Titan'];

export const BOT_PROFILES = Object.freeze(Array.from({ length: 1000 }, (_, i) => {
  const style = STYLES[i % STYLES.length];
  const elo = 700 + Math.round((i / 999) * 2100);
  const variation = (i * 37) % 7;
  return Object.freeze({
    id: i + 1,
    name: `${NAMES[i % NAMES.length]} ${String(i + 1).padStart(3, '0')}`,
    elo,
    style,
    skill: Math.max(0, Math.min(20, Math.round((elo - 700) / 105))),
    depth: 5 + Math.floor(elo / 420) + variation % 3,
    variety: style === 'imprévisible' ? 4 : style === 'tactique' ? 2 : 3,
    contempt: style === 'agressif' ? 20 : style === 'défensif' ? -10 : 0
  });
}));

export const FEATURED_BOTS = Object.freeze([
  {
    id: 'bot-1', name: 'Lina', elo: 650, style: 'imprévisible', skill: 0, depth: 3, variety: 4, contempt: 0,
    title: 'L’Apprentie curieuse',
    story: 'Elle découvre les échecs dans un café de quartier et adore déplacer ses cavaliers partout.',
    favoriteOpenings: 'Début du Fou, coups libres',
    book: { '': ['e2e4', 'd2d4'], 'e2e4': ['e7e5', 'c7c5'] },
    quotes: {
      start: 'Salut ! On fait une partie tranquille ?',
      capture: 'Oh ! Je peux prendre ça ? Merci !',
      check: 'Échec ! Attends, c’est bon ça non ?',
      win: 'Youpi ! Ma première grande victoire !',
      lose: 'Bien joué ! Tu m’apprendras ce coup ?'
    },
    avatar: { bg: '#2e6f56', skin: '#f3c6a5', hair: '#2c1d18', hairStyle: 'bob', accessory: 'none' }
  },
  {
    id: 'bot-2', name: 'Milo', elo: 780, style: 'agressif', skill: 1, depth: 4, variety: 4, contempt: 15,
    title: 'Le Fonçeur du parc',
    story: 'Milo pousse toujours ses pions vers le roi adverse dès le début, quitte à oublier sa défense.',
    favoriteOpenings: 'Attaque du Berger, Gambit du Roi',
    book: { '': ['e2e4'], 'e2e4': ['e7e5'], 'e2e4 e7e5': ['f2f4', 'd1h5'] },
    quotes: {
      start: 'Pas le temps de dormir, j’attaque direct !',
      capture: 'Boumb ! Un pion de moins pour toi.',
      check: 'Attention à ton roi, j’arrive !',
      win: 'L’attaque totale paie toujours !',
      lose: 'Aïe, j’ai peut-être un peu trop poussé…'
    },
    avatar: { bg: '#b85d38', skin: '#e6b08a', hair: '#1d1d22', hairStyle: 'spiky', accessory: 'cap' }
  },
  {
    id: 'bot-3', name: 'Sora', elo: 900, style: 'défensif', skill: 2, depth: 4, variety: 3, contempt: -15,
    title: 'La Gardienne patiente',
    story: 'Sora préfère fermer toutes les colonnes et attendre tranquillement une erreur de son adversaire.',
    favoriteOpenings: 'Système de Londres, Caro-Kann',
    book: { '': ['d2d4'], 'e2e4': ['c7c6'], 'd2d4': ['d7d5'] },
    quotes: {
      start: 'Installe-toi, je ne suis pas pressée.',
      capture: 'Une pièce de moins sur l’échiquier, c’est plus sûr.',
      check: 'Un petit échec pour respirer.',
      win: 'La patience finit toujours par payer.',
      lose: 'Tu as trouvé la brèche, chapeau.'
    },
    avatar: { bg: '#3b648f', skin: '#f6d5c0', hair: '#3d2a4d', hairStyle: 'long', accessory: 'glasses' }
  },
  {
    id: 'bot-4', name: 'Tarek', elo: 1020, style: 'tactique', skill: 3, depth: 5, variety: 3, contempt: 5,
    title: 'Le Chasseur de fourchettes',
    story: 'Passionné de puzzles, Tarek cherche des fourchettes de cavalier à chaque coup.',
    favoriteOpenings: 'Partie écossaise, Sicilienne ouverte',
    book: { '': ['e2e4'], 'e2e4 e7e5 g1f3 b8c6': ['d2d4'], 'e2e4': ['c7c5'] },
    quotes: {
      start: 'Surveille tes deux tours en même temps…',
      capture: 'Et hop, calculé trois coups à l’avance !',
      check: 'Échec… et regarde ce qui traîne derrière !',
      win: 'Tactique implacable !',
      lose: 'Bien vu, tu as paré tous mes pièges.'
    },
    avatar: { bg: '#7d4e96', skin: '#c98e6b', hair: '#151515', hairStyle: 'short', accessory: 'none' }
  },
  {
    id: 'bot-5', name: 'Élodie', elo: 1150, style: 'positionnel', skill: 4, depth: 5, variety: 2, contempt: 0,
    title: 'L’Architecte',
    story: 'Élodie aime les structures de pions propres et les fous sur de longues diagonales.',
    favoriteOpenings: 'Partie italienne, Gambit Dame',
    book: { '': ['e2e4', 'd2d4'], 'e2e4 e7e5 g1f3 b8c6': ['f1c4'], 'd2d4 d7d5': ['c2c4'] },
    quotes: {
      start: 'Construisons une belle partie harmonieuse.',
      capture: 'Cet échange améliore ma structure.',
      check: 'Mon fou domine toute la diagonale.',
      win: 'Chaque case faible a fini par compter.',
      lose: 'Ton jeu de position était très propre.'
    },
    avatar: { bg: '#2f7a78', skin: '#f5ccb0', hair: '#8d4b2b', hairStyle: 'bun', accessory: 'glasses' }
  },
  {
    id: 'bot-6', name: 'Nils', elo: 1250, style: 'imprévisible', skill: 5, depth: 6, variety: 4, contempt: 10,
    title: 'Le Joueur d’éclairs',
    story: 'Nils adore les gambits bizarres et les sacrifices spéculatifs en blitz.',
    favoriteOpenings: 'Gambit Scandinave, Défense Alekhine',
    book: { 'e2e4': ['d7d5', 'g8f6'], '': ['b2b3', 'e2e4'] },
    quotes: {
      start: 'Prépare-toi à sortir de la théorie dès le coup 2 !',
      capture: 'Un pion ? Je te le laisse pour l’initiative.',
      check: 'Chaos activé !',
      win: 'Personne n’avait vu venir cette variante !',
      lose: 'Tu as gardé ton sang-froid dans la tempête.'
    },
    avatar: { bg: '#a86924', skin: '#f2cba9', hair: '#d8a648', hairStyle: 'spiky', accessory: 'none' }
  },
  {
    id: 'bot-7', name: 'Yuna', elo: 1360, style: 'tactique', skill: 6, depth: 6, variety: 3, contempt: 5,
    title: 'La Stratège des finales',
    story: 'Yuna échange les dames dès qu’elle le peut pour te surclasser en finale de pions.',
    favoriteOpenings: 'Défense française, Est-Indienne',
    book: { 'e2e4': ['e7e6'], 'd2d4': ['g8f6'] },
    quotes: {
      start: 'Chaque échange me rapproche de ma zone de confort.',
      capture: 'Parfait, simplifions la position.',
      check: 'Mon roi entre en scène.',
      win: 'Une finale technique menée au millimètre.',
      lose: 'Tu as bien calculé la course de pions !'
    },
    avatar: { bg: '#4f5d96', skin: '#f7d8c4', hair: '#181c28', hairStyle: 'bob', accessory: 'headband' }
  },
  {
    id: 'bot-8', name: 'Benoît', elo: 1480, style: 'défensif', skill: 7, depth: 7, variety: 2, contempt: -10,
    title: 'Le Bastion',
    story: 'Impossible de faire craquer Benoît facilement : il défend chaque pion avec méthode.',
    favoriteOpenings: 'Défense Petroff, Système Colle',
    book: { 'e2e4 e7e5 g1f3': ['g8f6'], '': ['d2d4'] },
    quotes: {
      start: 'Essaie donc de percer ma forteresse.',
      capture: 'Merci pour ce matériel imprudent.',
      check: 'Contre-attaque déclenchée.',
      win: 'Ta charge s’est brisée sur ma défense.',
      lose: 'Impressionnant, tu as trouvé le sacrifice exact.'
    },
    avatar: { bg: '#4a6b48', skin: '#e8b999', hair: '#574335', hairStyle: 'short', accessory: 'beard' }
  },
  {
    id: 'bot-9', name: 'Zara', elo: 1580, style: 'agressif', skill: 8, depth: 7, variety: 3, contempt: 20,
    title: 'La Reine des attaques',
    story: 'Zara sacrifie volontiers la qualité pour ouvrir des lignes sur ton roque.',
    favoriteOpenings: 'Gambit Evans, Sicilienne Najdorf',
    book: { '': ['e2e4'], 'e2e4': ['c7c5'], 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5': ['b2b4'] },
    quotes: {
      start: 'Roque vite, j’ai déjà deux pièces qui visent h7.',
      capture: 'Les lignes s’ouvrent !',
      check: 'Le roi n’a plus nulle part où fuir !',
      win: 'Attaque décisive !',
      lose: 'Tu as survécu à mon assaut, respect.'
    },
    avatar: { bg: '#a33655', skin: '#b87a58', hair: '#18141c', hairStyle: 'long', accessory: 'none' }
  },
  {
    id: 'bot-10', name: 'Kael', elo: 1690, style: 'positionnel', skill: 9, depth: 8, variety: 2, contempt: 0,
    title: 'Le Maître du centre',
    story: 'Kael contrôle les cases centrales et étouffe lentement les pièces adverses.',
    favoriteOpenings: 'Partie espagnole, Ouverture anglaise',
    book: { '': ['c2c4', 'e2e4'], 'e2e4 e7e5 g1f3 b8c6': ['f1b5'] },
    quotes: {
      start: 'Qui tient le centre tient l’échiquier.',
      capture: 'Un avant-poste de libéré.',
      check: 'Pression constante sur toute la position.',
      win: 'Tes pièces n’avaient plus de cases.',
      lose: 'Excellent contre-jeu au centre !'
    },
    avatar: { bg: '#2c5b7a', skin: '#eac0a2', hair: '#2d333d', hairStyle: 'short', accessory: 'glasses' }
  },
  {
    id: 'bot-11', name: 'Inès', elo: 1790, style: 'tactique', skill: 10, depth: 8, variety: 3, contempt: 5,
    title: 'L’Étincelle',
    story: 'Inès repère les combinaisons cachées et les déviations en un clin d’œil.',
    favoriteOpenings: 'Défense Benoni, Attaque Grand Prix',
    book: { 'd2d4 g8f6 c2c4': ['c7c5'], 'e2e4 c7c5': ['b1c3', 'f2f4'] },
    quotes: {
      start: 'Ne laisse aucune pièce sans protection.',
      capture: 'Cette pièce était surchargée.',
      check: 'Un échec intermédiaire change tout.',
      win: 'Une combinaison nette et sans bavure.',
      lose: 'Tu as vu plus loin que moi sur ce coup.'
    },
    avatar: { bg: '#8c4e74', skin: '#e6b79c', hair: '#221721', hairStyle: 'bun', accessory: 'none' }
  },
  {
    id: 'bot-12', name: 'Darius', elo: 1890, style: 'agressif', skill: 11, depth: 9, variety: 3, contempt: 25,
    title: 'Le Bélier',
    story: 'Darius lance des attaques à roques opposés avec une précision redoutable.',
    favoriteOpenings: 'Attaque Yougoslave, Gambit Morra',
    book: { 'e2e4 c7c5': ['d2d4'], '': ['e2e4'] },
    quotes: {
      start: 'Roques opposés ? C’est une course, et je cours vite.',
      capture: 'J’ouvre la colonne h !',
      check: 'Chaque temps compte !',
      win: 'Mes pions sont arrivés avant les tiens.',
      lose: 'Ton contre-jeu sur l’aile dame était foudroyant.'
    },
    avatar: { bg: '#8f302c', skin: '#8d5b42', hair: '#121212', hairStyle: 'short', accessory: 'beard' }
  },
  {
    id: 'bot-13', name: 'Chloé', elo: 1990, style: 'positionnel', skill: 12, depth: 9, variety: 2, contempt: 0,
    title: 'La Prophylactique',
    story: 'Chloé devine tes plans et les neutralise avant même que tu ne les commences.',
    favoriteOpenings: 'Ouverture Catalane, Défense Nimzo-Indienne',
    book: { '': ['d2d4'], 'd2d4 g8f6 c2c4 e7e6': ['g2g3', 'b1c3'] },
    quotes: {
      start: 'Quel est ton plan ? Je l’ai déjà bloqué.',
      capture: 'Simplification avantageuse.',
      check: 'Chaque case clé est sous contrôle.',
      win: 'Une partie maîtrisée de bout en bout.',
      lose: 'Tu m’as surprise avec cette percée !'
    },
    avatar: { bg: '#387066', skin: '#f5d2ba', hair: '#b8763e', hairStyle: 'long', accessory: 'glasses' }
  },
  {
    id: 'bot-14', name: 'Rohan', elo: 2090, style: 'imprévisible', skill: 13, depth: 10, variety: 4, contempt: 15,
    title: 'L’Illusionniste',
    story: 'Rohan adore les positions complexes où personne ne peut tout calculer.',
    favoriteOpenings: 'Défense Grünfeld, Gambit Budapest',
    book: { 'd2d4 g8f6 c2c4': ['g7g6', 'e7e5'] },
    quotes: {
      start: 'Bienvenue dans le labyrinthe.',
      capture: 'Une surprise t’attend dans trois coups.',
      check: 'Tu es sûr de vouloir jouer ça ?',
      win: 'Le brouillard tactique était de mon côté.',
      lose: 'Quelle clarté de calcul, bravo !'
    },
    avatar: { bg: '#5a448c', skin: '#ba8361', hair: '#1a1a24', hairStyle: 'spiky', accessory: 'none' }
  },
  {
    id: 'bot-15', name: 'Maëlle', elo: 2180, style: 'défensif', skill: 14, depth: 10, variety: 2, contempt: -5,
    title: 'La Contre-Attaquante',
    story: 'Maëlle absorbe la pression puis déclenche une contre-attaque chirurgicale.',
    favoriteOpenings: 'Défense Berlinoise, Slave',
    book: { 'e2e4 e7e5 g1f3 b8c6 f1b5': ['g8f6'], 'd2d4 d7d5 c2c4': ['c7c6'] },
    quotes: {
      start: 'Attaque si tu oses, chaque faille sera punie.',
      capture: 'Ton attaque est à bout de souffle.',
      check: 'À mon tour de prendre l’initiative.',
      win: 'La contre-attaque a tranché.',
      lose: 'Rien à dire, ton attaque était parfaitement juste.'
    },
    avatar: { bg: '#2c6b4f', skin: '#f1c6ab', hair: '#3d241b', hairStyle: 'bob', accessory: 'none' }
  },
  {
    id: 'bot-16', name: 'Véga', elo: 2280, style: 'tactique', skill: 15, depth: 11, variety: 2, contempt: 10,
    title: 'Le Calculateur stellaire',
    story: 'Véga calcule des variantes de 6 coups sans cligner des yeux.',
    favoriteOpenings: 'Ruy Lopez ouverte, Gambit Benko',
    book: { '': ['e2e4'], 'd2d4 g8f6 c2c4 c7c5 d4d5': ['b7b5'] },
    quotes: {
      start: 'Calcul initialisé. À toi l’honneur.',
      capture: 'Variante forcée en ma faveur.',
      check: 'Échec précis.',
      win: 'Le calcul ne ment jamais.',
      lose: 'Une anomalie remarquable dans ton jeu !'
    },
    avatar: { bg: '#274d7a', skin: '#dce4ea', hair: '#1d2d44', hairStyle: 'short', accessory: 'visor' }
  },
  {
    id: 'bot-17', name: 'Omar', elo: 2370, style: 'agressif', skill: 16, depth: 11, variety: 2, contempt: 25,
    title: 'Le Grand Stratège offensif',
    story: 'Omar combine préparation d’ouverture incisive et attaques de roi impitoyables.',
    favoriteOpenings: 'Sicilienne Sveshnikov, Gambit Dame accepté',
    book: { 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3': ['e7e5'], '': ['d2d4'] },
    quotes: {
      start: 'Prépare-toi à défendre ton roque dès le 10e coup.',
      capture: 'L’initiative vaut plus qu’un pion.',
      check: 'Sous haute tension !',
      win: 'Une partie d’attaque de niveau maître.',
      lose: 'Défense héroïque, bien joué !'
    },
    avatar: { bg: '#7c4824', skin: '#c78b66', hair: '#171311', hairStyle: 'short', accessory: 'beard' }
  },
  {
    id: 'bot-18', name: 'Astrid', elo: 2460, style: 'positionnel', skill: 17, depth: 12, variety: 2, contempt: 0,
    title: 'La Maîtresse de la structure',
    story: 'Astrid accumule les micro-avantages jusqu’à rendre la position adverse intenable.',
    favoriteOpenings: 'Ouverture Réti, Nimzo-Indienne',
    book: { '': ['g1f3', 'd2d4'], 'd2d4 g8f6 c2c4': ['e7e6'] },
    quotes: {
      start: 'Les petits avantages bâtissent les grandes victoires.',
      capture: 'J’améliore mes pièces mineures.',
      check: 'La pression grandit coup après coup.',
      win: 'Aucune faiblesse laissée au hasard.',
      lose: 'Tu as joué avec une précision exemplaire.'
    },
    avatar: { bg: '#456a7c', skin: '#f7d8c5', hair: '#e4c26b', hairStyle: 'bun', accessory: 'none' }
  },
  {
    id: 'bot-19', name: 'Soren', elo: 2550, style: 'tactique', skill: 18, depth: 12, variety: 2, contempt: 10,
    title: 'Le Virtuose',
    story: 'Soren transforme la moindre imprécision en attaque gagnante.',
    favoriteOpenings: 'Sicilienne Dragon, Espagnole Marshall',
    book: { 'e2e4': ['c7c5'], '': ['e2e4'] },
    quotes: {
      start: 'Une seule imprécision et la partie bascule.',
      capture: 'Calculé jusqu’à la finale.',
      check: 'Mat ou perte de matériel en vue.',
      win: 'La tactique a parlé.',
      lose: 'Impressionnant, pas une seule faille !'
    },
    avatar: { bg: '#323a5e', skin: '#e8c4aa', hair: '#1c1f2b', hairStyle: 'long', accessory: 'none' }
  },
  {
    id: 'bot-20', name: 'Lyra', elo: 2640, style: 'imprévisible', skill: 19, depth: 13, variety: 3, contempt: 15,
    title: 'L’Prodige créative',
    story: 'Lyra trouve des coups de génie que même les grands maîtres n’anticipent pas.',
    favoriteOpenings: 'Gambit de la Volga, Sicilienne Rossolimo',
    book: { 'e2e4 c7c5 g1f3 b8c6': ['f1b5'], '': ['e2e4', 'c2c4'] },
    quotes: {
      start: 'Écrivons une partie mémorable.',
      capture: 'Un sacrifice d’activité pur.',
      check: 'Regarde cette géométrie !',
      win: 'La créativité l’emporte.',
      lose: 'Tu as trouvé la réfutation exacte, chapeau bas !'
    },
    avatar: { bg: '#6e347a', skin: '#f0cbb2', hair: '#d45d8b', hairStyle: 'bob', accessory: 'headband' }
  },
  {
    id: 'boss-champion', name: 'Le Champion', elo: 2850, style: 'positionnel', skill: 19, depth: 14, variety: 1, contempt: 5,
    isBoss: true,
    title: 'BOSS · Maître Positionnel',
    story: 'Le gardien du sommet stratégique : patient, impitoyable sur les cases faibles et redoutable en finale.',
    favoriteOpenings: 'Catalane, Espagnole, Gambit Dame refusé',
    book: { '': ['d2d4', 'e2e4'], 'd2d4 d7d5 c2c4': ['e7e6'] },
    quotes: {
      start: 'Montre-moi ta compréhension du jeu positionnel.',
      capture: 'Un pion faible finit toujours par tomber.',
      check: 'Tes pièces manquent d’air.',
      win: 'La maîtrise positionnelle est implacable.',
      lose: 'Extraordinaire. Tu es digne du trône stratégique.'
    },
    avatar: { bg: '#1e3c2c', skin: '#e8c4a6', hair: '#2a2a2a', hairStyle: 'short', accessory: 'crown' }
  },
  {
    id: 'boss-agchess', name: 'AGChess', elo: 3200, style: 'tactique', skill: 20, depth: 16, variety: 1, contempt: 15,
    limitStrength: false,
    isBoss: true,
    title: 'BOSS ULTIME · Stockfish Pleine Puissance',
    story: 'L’intelligence artificielle ultime de ChessAnalyx : aucune limite de force, calcul maximal sur chaque coup.',
    favoriteOpenings: 'Répertoire optimal Stockfish NNUE',
    book: {},
    quotes: {
      start: 'Moteur AGChess à 100 % de puissance. Bonne chance.',
      capture: 'Erreur détectée. Matériel acquis.',
      check: 'Évaluation critique pour ton roi.',
      win: 'Calcul terminé. Victoire d’AGChess.',
      lose: 'Impossible… Tu as battu AGChess à pleine puissance !'
    },
    avatar: { bg: '#0e171f', skin: '#8dd8ff', hair: '#152838', hairStyle: 'visor', accessory: 'crown' }
  }
]);
