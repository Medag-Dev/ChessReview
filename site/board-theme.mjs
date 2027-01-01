// Shared board & piece theme configuration so every chessboard in ChessAnalyx
// (Analyse, Jouer, Problèmes, Apprendre, Regarder, MP4 Video) uses the exact same style.

export const BOARD_STYLES = {
  'wood-dark': { name: 'Bois foncé', light: '#ead7bd', dark: '#68452f' },
  walnut: { name: 'Noyer', light: '#e4cba7', dark: '#533a2b' },
  green: { name: 'Vert classique', light: '#eeeed2', dark: '#769656' },
  obsidian: { name: 'Obsidienne', light: '#aeb4bd', dark: '#343a40' },
  classic: { name: 'Classique', light: '#f0d9b5', dark: '#b58863' }
};

export const PIECE_SETS = {
  staunton: { name: 'Staunton 3D', desc: 'Relief classique et lisible', folder: 'staunton/' },
  neo: { name: 'Néo', desc: 'Géométrique et moderne', folder: 'neo/' },
  neon: { name: 'Néon', desc: 'Verre lumineux cyan & magenta', folder: 'neon/' },
  cburnett: { name: 'Tournoi', desc: 'Standard de compétition (GPLv2+)', folder: 'cburnett/' },
  classic: { name: 'Classique', desc: 'Plat, contraste élevé', folder: '' }
};

export const DEFAULT_BOARD_STYLE = 'wood-dark';
export const DEFAULT_PIECE_SET = 'staunton';

export function normalizeBoardStyle(value) {
  return BOARD_STYLES[value] ? value : DEFAULT_BOARD_STYLE;
}

export function normalizePieceSet(value) {
  return PIECE_SETS[value] ? value : DEFAULT_PIECE_SET;
}

export function getSavedPieceSet() {
  try {
    return normalizePieceSet(localStorage.getItem('cr:pieceSet') || DEFAULT_PIECE_SET);
  } catch {
    return DEFAULT_PIECE_SET;
  }
}

export function getSavedBoardStyle() {
  try {
    return normalizeBoardStyle(localStorage.getItem('cr:boardStyle') || DEFAULT_BOARD_STYLE);
  } catch {
    return DEFAULT_BOARD_STYLE;
  }
}

export function getBoardColors(styleKey = getSavedBoardStyle()) {
  const key = normalizeBoardStyle(styleKey);
  return BOARD_STYLES[key];
}

export function getPieceSrc(color, type, pieceSet = getSavedPieceSet()) {
  const folder = PIECE_SETS[normalizePieceSet(pieceSet)].folder;
  return `images/pieces/${folder}${color}${type}.svg`;
}

export function applyBoardCssVars(styleKey = getSavedBoardStyle()) {
  const colors = getBoardColors(styleKey);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--light-square', colors.light);
    document.documentElement.style.setProperty('--dark-square', colors.dark);
  }
  return colors;
}
