// ChessAnalyx — Exportateur vidéo MP4 dynamique (9:16 vertical & 16:9 horizontal)
// Animations fluides, zoom sur les moments clés, badges de coups, flèches, barre d'évaluation,
// intro, écran final et bande-son 100 % originale (Web Audio API).

import { Chess } from './vendor/chess.js';
import { getBoardColors, getPieceSrc } from './board-theme.mjs';
import { renderChessSound, soundKindForMove } from './sounds.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const easeOutCubic = t => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const easeInOutSine = t => -(Math.cos(Math.PI * Math.max(0, Math.min(1, t))) - 1) / 2;

const CLASSES_META = {
  brilliant:  { label: 'Brillant !!', color: '#1baaa6', key: true },
  great:      { label: 'Très bon !',  color: '#5c8bb0', key: true },
  best:       { label: 'Meilleur ★',  color: '#81b64c', key: false },
  excellent:  { label: 'Excellent',   color: '#81b64c', key: false },
  good:       { label: 'Bon',         color: '#a3b87a', key: false },
  book:       { label: 'Théorie',     color: '#a88865', key: false },
  inaccuracy: { label: 'Imprécision ?!', color: '#f7c631', key: false },
  mistake:    { label: 'Erreur ?',    color: '#ffa459', key: true },
  miss:       { label: 'Raté ✕',      color: '#ff7769', key: true },
  blunder:    { label: 'Gaffe ??',    color: '#fa412d', key: true },
  forced:     { label: 'Forcé',       color: '#8b968b', key: false }
};

function winChance(cp) {
  if (cp >= 90000) return 1;
  if (cp <= -90000) return 0;
  return 1 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));
}

function formatEvalText(ew, mate) {
  if (mate !== null && mate !== undefined) return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`;
  if (ew === null || ew === undefined || Number.isNaN(Number(ew))) return '0.0';
  const v = Number(ew) / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`;
}

function roundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  let s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  while (s.length > 2 && ctx.measureText(s + '…').width > maxWidth) s = s.slice(0, -1);
  return s + '…';
}

function squareToCoord(sq, flipped, boardX, boardY, cell) {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - Number(sq[1]);
  const col = flipped ? 7 - f : f;
  const row = flipped ? 7 - r : r;
  return { x: boardX + col * cell, y: boardY + row * cell, col, row };
}

function drawCanvasArrow(ctx, fromSq, toSq, flipped, boardX, boardY, cell, color, dashed = false) {
  if (!fromSq || !toSq || fromSq === toSq) return;
  const a = squareToCoord(fromSq, flipped, boardX, boardY, cell);
  const b = squareToCoord(toSq, flipped, boardX, boardY, cell);
  const x1 = a.x + cell / 2, y1 = a.y + cell / 2;
  const x2 = b.x + cell / 2, y2 = b.y + cell / 2;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = cell * 0.28;
  const endX = x2 - Math.cos(angle) * (head * 0.65);
  const endY = y2 - Math.sin(angle) * (head * 0.65);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = Math.max(4, cell * 0.12);
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([cell * 0.16, cell * 0.14]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

async function loadVideoAssets() {
  const images = { pieces: {}, badges: {} };
  const keys = ['wk', 'wq', 'wr', 'wb', 'wn', 'wp', 'bk', 'bq', 'br', 'bb', 'bn', 'bp'];
  const badgeKeys = Object.keys(CLASSES_META);
  await Promise.all([
    ...keys.map(k => new Promise(res => {
      const img = new Image();
      img.onload = () => { images.pieces[k] = img; res(); };
      img.onerror = () => res();
      img.src = getPieceSrc(k[0], k[1]);
    })),
    ...badgeKeys.map(k => new Promise(res => {
      const img = new Image();
      img.onload = () => { images.badges[k] = img; res(); };
      img.onerror = () => res();
      img.src = `images/move-badges/${k}.svg`;
    }))
  ]);
  return images;
}

export function chooseVideoOptions() {
  return new Promise(resolve => {
    document.getElementById('video-options-dialog')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'video-options-dialog';
    overlay.className = 'plans-overlay';
    overlay.innerHTML = `
      <section class="plans-dialog video-options-dialog" role="dialog" aria-modal="true" aria-labelledby="vo-title">
        <button type="button" class="video-download-close" aria-label="Fermer">×</button>
        <span class="video-kicker">CHESSANALYX · MONTAGE DYNAMIQUE MP4</span>
        <h2 id="vo-title">Choisis le format de ta vidéo</h2>
        <p>Animations fluides, zoom sur les moments clés, flèches tactiques, barre d'évaluation et sons synchronisés.</p>
        <div class="video-format-grid">
          <button type="button" class="video-format-card selected" data-format="vertical">
            <i class="fa-solid fa-mobile-screen-button"></i>
            <strong>Vertical 9:16</strong>
            <small>720×1280 · TikTok, Reels, Shorts</small>
          </button>
          <button type="button" class="video-format-card" data-format="horizontal">
            <i class="fa-solid fa-display"></i>
            <strong>Horizontal 16:9</strong>
            <small>1280×720 · YouTube &amp; bureau</small>
          </button>
        </div>
        <label class="video-music-toggle">
          <input type="checkbox" id="vo-music" checked />
          <span>Ajouter une ambiance musicale originale (synthétisée)</span>
        </label>
        <button type="button" class="button button-primary button-full" id="vo-start"><i class="fa-solid fa-film"></i> Générer la vidéo MP4</button>
      </section>
    `;
    document.body.append(overlay);
    let format = 'vertical';
    overlay.querySelectorAll('[data-format]').forEach(btn => {
      btn.addEventListener('click', () => {
        format = btn.dataset.format;
        overlay.querySelectorAll('[data-format]').forEach(b => b.classList.toggle('selected', b === btn));
      });
    });
    const finish = val => { overlay.remove(); resolve(val); };
    overlay.querySelector('.video-download-close').addEventListener('click', () => finish(null));
    overlay.addEventListener('click', e => { if (e.target === overlay) finish(null); });
    overlay.querySelector('#vo-start').addEventListener('click', () => {
      const music = overlay.querySelector('#vo-music')?.checked !== false;
      finish({ format, music });
    });
  });
}

function presentVideoDownload(blob, filename, formatLabel) {
  const url = URL.createObjectURL(blob);
  document.getElementById('video-download-dialog')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'video-download-dialog';
  overlay.className = 'plans-overlay';
  overlay.innerHTML = `<section class="plans-dialog video-download-dialog" role="dialog" aria-modal="true" aria-labelledby="video-download-title"><button type="button" class="video-download-close" aria-label="Fermer">×</button><span class="video-kicker">CHESSANALYX · EXPORT VIDÉO</span><h2 id="video-download-title">Ta vidéo est prête</h2><p>Vérifie l’aperçu, puis appuie sur Télécharger (${formatLabel}).</p><video controls playsinline preload="metadata" src="${url}"></video><a class="button button-primary video-download-link" href="${url}" download="${filename}"><i class="fa-solid fa-download"></i> Télécharger ${formatLabel}</a></section>`;
  document.body.append(overlay);
  const close = () => { overlay.remove(); URL.revokeObjectURL(url); };
  overlay.querySelector('.video-download-close').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}

function startAmbientMusic(ctx, dest) {
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.06, ctx.currentTime);
  master.connect(dest);

  const notes = [130.81, 196.0, 246.94, 293.66]; // C3, G3, B3, D4 (warm ambient)
  const oscs = notes.map((freq, idx) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    g.gain.setValueAtTime(0.22 / notes.length, ctx.currentTime);
    osc.connect(g).connect(master);
    osc.start();
    return osc;
  });

  return () => {
    try {
      master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
      setTimeout(() => oscs.forEach(o => { try { o.stop(); } catch {} }), 350);
    } catch {}
  };
}

function drawFrame(ctx, opts) {
  const {
    W, H, vertical, board, headers, flipped, colors, assets,
    moveIndex, totalMoves, lastMove, animT, movingPiece, animFrom, animTo,
    analysisItem, evalEw, evalMate, zoomFactor, zoomTarget, phase, phaseT, accuracy
  } = opts;

  // Fond dégradé
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#102118');
  bg.addColorStop(0.6, '#0a140f');
  bg.addColorStop(1, '#050a07');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Géométrie selon 9:16 ou 16:9
  const cell = vertical ? 80 : 78;
  const boardSize = cell * 8;
  const boardX = vertical ? (W - boardSize) / 2 : 76;
  const boardY = vertical ? 280 : 48;

  // Intro card
  if (phase === 'intro') {
    const alpha = easeOutCubic(Math.min(1, phaseT * 2));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8cc77d';
    ctx.font = '800 18px Manrope, Arial';
    ctx.fillText('CHESSANALYX · BILAN VIDÉO', W / 2, H * 0.30);

    ctx.fillStyle = '#f4f8f2';
    ctx.font = `800 ${vertical ? 38 : 48}px Manrope, Arial`;
    ctx.fillText(fitText(ctx, headers.White || 'Blancs', W - 80), W / 2, H * 0.42);
    ctx.fillStyle = '#8fa397';
    ctx.font = '700 22px Manrope, Arial';
    ctx.fillText('VS', W / 2, H * 0.49);
    ctx.fillStyle = '#f4f8f2';
    ctx.font = `800 ${vertical ? 38 : 48}px Manrope, Arial`;
    ctx.fillText(fitText(ctx, headers.Black || 'Noirs', W - 80), W / 2, H * 0.56);

    ctx.fillStyle = '#8dd8ff';
    ctx.font = '600 18px Arial';
    ctx.fillText(fitText(ctx, headers.Event || 'Analyse de partie', W - 80), W / 2, H * 0.66);
    ctx.restore();
    return;
  }

  // Barre d'évaluation
  const whitePct = evalEw !== null && evalEw !== undefined ? Math.max(4, Math.min(96, winChance(evalEw) * 100)) : 50;
  if (vertical) {
    const barX = boardX, barY = boardY - 26, barW = boardSize, barH = 14;
    roundedRect(ctx, barX, barY, barW, barH, 7);
    ctx.fillStyle = '#1b221e';
    ctx.fill();
    const wFill = (barW * whitePct) / 100;
    roundedRect(ctx, barX, barY, wFill, barH, 7);
    ctx.fillStyle = '#f0f4ee';
    ctx.fill();
    ctx.fillStyle = '#cfe0d4';
    ctx.font = '700 15px Arial';
    ctx.textAlign = 'right';
    ctx.fillText(formatEvalText(evalEw, evalMate), barX + barW, barY - 8);
  } else {
    const barX = 28, barY = boardY, barW = 24, barH = boardSize;
    roundedRect(ctx, barX, barY, barW, barH, 8);
    ctx.fillStyle = '#1b221e';
    ctx.fill();
    const wH = (barH * whitePct) / 100;
    const fillY = flipped ? barY : barY + (barH - wH);
    roundedRect(ctx, barX, fillY, barW, wH, 8);
    ctx.fillStyle = '#f0f4ee';
    ctx.fill();
    ctx.fillStyle = '#cfe0d4';
    ctx.font = '700 13px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(formatEvalText(evalEw, evalMate), barX + barW / 2, barY - 10);
  }

  // Échiquier avec zoom dynamique sur les moments clés
  ctx.save();
  if (zoomFactor > 1.001 && zoomTarget) {
    const zc = squareToCoord(zoomTarget, flipped, boardX, boardY, cell);
    const focusX = zc.x + cell / 2;
    const focusY = zc.y + cell / 2;
    ctx.translate(focusX, focusY);
    ctx.scale(zoomFactor, zoomFactor);
    ctx.translate(-focusX, -focusY);
  }

  // Ombre du plateau
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 32;
  roundedRect(ctx, boardX - 10, boardY - 10, boardSize + 20, boardSize + 20, 16);
  ctx.fillStyle = '#192820';
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, boardX, boardY, boardSize, boardSize, 8);
  ctx.clip();

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const x = boardX + c * cell;
      const y = boardY + r * cell;
      const srcR = flipped ? 7 - r : r;
      const srcC = flipped ? 7 - c : c;
      const sqName = 'abcdefgh'[srcC] + String(8 - srcR);
      ctx.fillStyle = (r + c) % 2 === 0 ? colors.light : colors.dark;
      ctx.fillRect(x, y, cell, cell);

      if (lastMove && (sqName === lastMove.from || sqName === lastMove.to)) {
        const meta = analysisItem?.cls ? CLASSES_META[analysisItem.cls] : null;
        ctx.fillStyle = meta ? meta.color + '66' : 'rgba(184,217,107,0.48)';
        ctx.fillRect(x, y, cell, cell);
      }

      const piece = board[srcR][srcC];
      const isAnimatingTarget = animT < 1 && animTo === sqName;
      if (piece && !isAnimatingTarget) {
        const img = assets.pieces[piece.color + piece.type];
        if (img) ctx.drawImage(img, x + 5, y + 5, cell - 10, cell - 10);
      }
    }
  }

  // Pièce glissante animée
  if (animT < 1 && movingPiece && animFrom && animTo) {
    const p1 = squareToCoord(animFrom, flipped, boardX, boardY, cell);
    const p2 = squareToCoord(animTo, flipped, boardX, boardY, cell);
    const ease = easeOutCubic(animT);
    const cx = p1.x + (p2.x - p1.x) * ease;
    const cy = p1.y + (p2.y - p1.y) * ease;
    const img = assets.pieces[movingPiece.color + movingPiece.type];
    if (img) ctx.drawImage(img, cx + 5, cy + 5, cell - 10, cell - 10);
  }

  // Flèches (coup joué + meilleur coup si erreur)
  if (lastMove && animT >= 0.7) {
    drawCanvasArrow(ctx, lastMove.from, lastMove.to, flipped, boardX, boardY, cell, '#38bdf8', true);
    if (analysisItem?.bestUci && analysisItem.bestUci.length >= 4 && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(analysisItem.cls)) {
      drawCanvasArrow(ctx, analysisItem.bestUci.slice(0, 2), analysisItem.bestUci.slice(2, 4), flipped, boardX, boardY, cell, '#81b64c', false);
    }
  }

  // Badge sur la case d'arrivée
  if (lastMove && analysisItem?.cls && animT >= 0.85) {
    const badge = assets.badges[analysisItem.cls];
    if (badge) {
      const dst = squareToCoord(lastMove.to, flipped, boardX, boardY, cell);
      ctx.drawImage(badge, dst.x + cell - 26, dst.y + 2, 24, 24);
    }
  }

  ctx.restore(); // clip
  ctx.restore(); // zoom

  // Cartouches joueurs & infos du coup
  if (vertical) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8cc77d';
    ctx.font = '800 16px Manrope, Arial';
    ctx.fillText('CHESSANALYX', boardX, 58);

    // Joueur haut (Noirs si non retourné)
    const topName = flipped ? (headers.White || 'Blancs') : (headers.Black || 'Noirs');
    const botName = flipped ? (headers.Black || 'Noirs') : (headers.White || 'Blancs');
    ctx.fillStyle = '#f1f5f0';
    ctx.font = '700 24px Manrope, Arial';
    ctx.fillText(fitText(ctx, topName, boardSize), boardX, 224);
    ctx.fillText(fitText(ctx, botName, boardSize), boardX, boardY + boardSize + 44);

    // Carte coup & badge sous le plateau
    const cardY = boardY + boardSize + 72;
    roundedRect(ctx, boardX, cardY, boardSize, 190, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.fillStyle = '#9eb3a6';
    ctx.font = '700 14px Arial';
    ctx.fillText(moveIndex === 0 ? 'POSITION INITIALE' : `COUP ${Math.ceil(moveIndex / 2)} · ${moveIndex}/${totalMoves}`, boardX + 20, cardY + 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px Manrope, Arial';
    ctx.fillText(lastMove?.san || '—', boardX + 20, cardY + 90);

    if (analysisItem?.cls) {
      const meta = CLASSES_META[analysisItem.cls] || { label: analysisItem.cls, color: '#8dd8ff' };
      ctx.fillStyle = meta.color;
      ctx.font = '800 20px Manrope, Arial';
      ctx.fillText(meta.label, boardX + 20, cardY + 132);
      if (analysisItem.bestSan && analysisItem.bestSan !== analysisItem.san) {
        ctx.fillStyle = '#c0d1c5';
        ctx.font = '600 16px Arial';
        ctx.fillText(`Meilleur coup : ${analysisItem.bestSan}`, boardX + 20, cardY + 164);
      }
    }
  } else {
    const panelX = 748, panelW = 472;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#eef5ea';
    ctx.font = '800 22px Manrope, Arial';
    ctx.fillText('ChessAnalyx', panelX, 74);
    ctx.fillStyle = '#8dd8ff';
    ctx.font = '800 12px Arial';
    ctx.fillText('MONTAGE DYNAMIQUE', panelX, 94);

    roundedRect(ctx, panelX, 118, panelW, 116, 16);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.fillStyle = '#f3f8f0';
    ctx.font = '700 24px Manrope, Arial';
    ctx.fillText(fitText(ctx, headers.White || 'Blancs', panelW - 40), panelX + 20, 158);
    ctx.fillStyle = '#8fa397';
    ctx.font = '700 12px Arial';
    ctx.fillText('VS', panelX + 20, 180);
    ctx.fillStyle = '#f3f8f0';
    ctx.font = '700 24px Manrope, Arial';
    ctx.fillText(fitText(ctx, headers.Black || 'Noirs', panelW - 40), panelX + 20, 212);

    ctx.fillStyle = '#9db0a3';
    ctx.font = '700 13px Arial';
    ctx.fillText(moveIndex === 0 ? 'POSITION INITIALE' : `COUP ${Math.ceil(moveIndex / 2)} · ${moveIndex} / ${totalMoves}`, panelX, 290);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 58px Manrope, Arial';
    ctx.fillText(lastMove?.san || '—', panelX, 360);

    if (analysisItem?.cls) {
      const meta = CLASSES_META[analysisItem.cls] || { label: analysisItem.cls, color: '#8dd8ff' };
      ctx.fillStyle = meta.color;
      ctx.font = '800 22px Manrope, Arial';
      ctx.fillText(meta.label, panelX, 412);
      if (analysisItem.bestSan && analysisItem.bestSan !== analysisItem.san) {
        ctx.fillStyle = '#b7c8ba';
        ctx.font = '600 16px Arial';
        ctx.fillText(`Meilleur coup : ${analysisItem.bestSan}`, panelX, 448);
      }
    }

    const ratio = totalMoves ? moveIndex / totalMoves : 0;
    roundedRect(ctx, panelX, 560, panelW, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fill();
    if (ratio > 0) {
      roundedRect(ctx, panelX, 560, Math.max(10, panelW * ratio), 10, 5);
      ctx.fillStyle = '#8cc77d';
      ctx.fill();
    }
    ctx.fillStyle = '#7f9487';
    ctx.font = '600 14px Arial';
    ctx.fillText('ChessAnalyx · Comprends chaque coup.', panelX, 666);
  }

  // Écran final (outro overlay)
  if (phase === 'outro') {
    const alpha = easeOutCubic(Math.min(1, phaseT * 2.5));
    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    ctx.fillStyle = '#070d0a';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8cc77d';
    ctx.font = '800 18px Manrope, Arial';
    ctx.fillText('FIN DE PARTIE', W / 2, H * 0.34);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 56px Manrope, Arial';
    ctx.fillText(headers.Result || '1/2-1/2', W / 2, H * 0.44);
    if (accuracy?.w != null && accuracy?.b != null) {
      ctx.fillStyle = '#d3e4d7';
      ctx.font = '700 22px Manrope, Arial';
      ctx.fillText(`Précision · Blancs ${accuracy.w.toFixed(1)}%  |  Noirs ${accuracy.b.toFixed(1)}%`, W / 2, H * 0.54);
    }
    ctx.fillStyle = '#8fa397';
    ctx.font = '600 16px Arial';
    ctx.fillText('ChessAnalyx · Comprends chaque coup.', W / 2, H * 0.65);
    ctx.restore();
  }
}

export async function exportDynamicGameMp4(game, { triggerButton, boardStyle, flipped, toast }) {
  if (!game?.pgn) return toast('Le PGN de cette partie est indisponible.', 'error');
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    return toast('Ton navigateur ne prend pas en charge l’enregistrement vidéo.', 'error');
  }
  const parser = new Chess();
  try {
    if (parser.loadPgn(game.pgn) === false) return toast('PGN invalide.', 'error');
  } catch {
    return toast('Impossible de lire le PGN.', 'error');
  }
  const headers = parser.getHeaders?.() || {};
  const moves = parser.history({ verbose: true });
  if (!moves.length) return toast('Aucun coup à exporter.', 'error');

  const options = await chooseVideoOptions();
  if (!options) return;

  const vertical = options.format === 'vertical';
  const W = vertical ? 720 : 1280;
  const H = vertical ? 1280 : 720;

  const assets = await loadVideoAssets();
  const colors = getBoardColors(boardStyle);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return toast('Canvas vidéo indisponible.', 'error');

  // AudioContext + MediaStreamDestination pour des sons synchronisés
  let audioCtx = null;
  let audioDest = null;
  let stopMusic = null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    audioDest = audioCtx.createMediaStreamDestination();
    if (options.music) stopMusic = startAmbientMusic(audioCtx, audioDest);
  } catch {}

  const videoStream = canvas.captureStream(30);
  const combinedTracks = [...videoStream.getVideoTracks(), ...(audioDest ? audioDest.stream.getAudioTracks() : [])];
  const stream = new MediaStream(combinedTracks);

  const mime = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm'
  ].find(t => MediaRecorder.isTypeSupported(t));

  if (!mime) {
    stream.getTracks().forEach(t => t.stop());
    return toast('Format vidéo non pris en charge par ce navigateur.', 'error');
  }

  let recorder;
  const chunks = [];
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 });
  } catch {
    stream.getTracks().forEach(t => t.stop());
    return toast('Impossible de démarrer l’enregistrement vidéo.', 'error');
  }
  recorder.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
  const stopped = new Promise((res, rej) => {
    recorder.onstop = res;
    recorder.onerror = () => rej(new Error('Enregistrement interrompu.'));
  });

  const oldLabel = triggerButton?.textContent;
  const setProgress = (txt) => {
    if (triggerButton) {
      triggerButton.disabled = true;
      triggerButton.textContent = txt;
    }
  };

  const replay = new Chess();
  if (headers.FEN) { try { replay.load(headers.FEN); } catch {} }

  const renderInterval = 1000 / 30;
  try {
    recorder.start(500);

    // 1. Intro (1.6s)
    setProgress('Intro…');
    for (let f = 0; f < 48; f++) {
      drawFrame(ctx, {
        W, H, vertical, board: replay.board(), headers, flipped, colors, assets,
        moveIndex: 0, totalMoves: moves.length, lastMove: null, animT: 1,
        analysisItem: null, evalEw: 0, evalMate: null, zoomFactor: 1, zoomTarget: null,
        phase: 'intro', phaseT: f / 48, accuracy: game.accuracy
      });
      await sleep(renderInterval);
    }

    // 2. Coups avec animation fluide (280ms) + pause (700ms) + zoom sur moments clés
    for (let i = 0; i < moves.length; i++) {
      setProgress(`Montage · ${i + 1}/${moves.length}`);
      const m = moves[i];
      const analysisItem = game.analysis?.[i] || null;
      const isKeyMoment = !!(analysisItem?.cls && CLASSES_META[analysisItem.cls]?.key) || m.san.includes('#') || Boolean(m.promotion);

      const played = replay.move(m.san);
      const evalEw = analysisItem?.ew ?? 0;
      const evalMate = analysisItem?.mate ?? null;

      // Son synchronisé sur le coup
      if (audioCtx && audioDest) {
        let kind = soundKindForMove(played);
        if (analysisItem?.cls === 'brilliant') kind = 'brilliant';
        else if (analysisItem?.cls === 'blunder') kind = 'blunder';
        renderChessSound(audioCtx, audioDest, kind, 0.55);
      }

      const animFrames = 9; // ~300ms de glissement
      const holdFrames = isKeyMoment ? 36 : 18; // pause plus longue sur les moments clés
      const totalFrames = animFrames + holdFrames;

      for (let f = 0; f < totalFrames; f++) {
        const animT = Math.min(1, (f + 1) / animFrames);
        let zoomFactor = 1;
        if (isKeyMoment) {
          const zProgress = f / totalFrames;
          zoomFactor = 1 + 0.14 * easeInOutSine(zProgress < 0.5 ? zProgress * 2 : (1 - zProgress) * 2);
        }
        drawFrame(ctx, {
          W, H, vertical, board: replay.board(), headers, flipped, colors, assets,
          moveIndex: i + 1, totalMoves: moves.length, lastMove: played, animT,
          movingPiece: { color: played.color, type: played.piece }, animFrom: played.from, animTo: played.to,
          analysisItem, evalEw, evalMate, zoomFactor, zoomTarget: played.to,
          phase: 'play', phaseT: 1, accuracy: game.accuracy
        });
        await sleep(renderInterval);
      }
    }

    // 3. Outro (2.0s)
    if (audioCtx && audioDest) renderChessSound(audioCtx, audioDest, 'end', 0.55);
    setProgress('Écran final…');
    const lastAnalysis = game.analysis?.[moves.length - 1] || null;
    for (let f = 0; f < 60; f++) {
      drawFrame(ctx, {
        W, H, vertical, board: replay.board(), headers, flipped, colors, assets,
        moveIndex: moves.length, totalMoves: moves.length, lastMove: moves[moves.length - 1], animT: 1,
        analysisItem: lastAnalysis, evalEw: lastAnalysis?.ew ?? 0, evalMate: lastAnalysis?.mate ?? null,
        zoomFactor: 1, zoomTarget: null, phase: 'outro', phaseT: f / 60, accuracy: game.accuracy
      });
      await sleep(renderInterval);
    }

    stopMusic?.();
    recorder.stop();
    await stopped;
  } catch (e) {
    stopMusic?.();
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach(t => t.stop());
    try { await audioCtx?.close(); } catch {}
    if (triggerButton) { triggerButton.disabled = false; triggerButton.textContent = oldLabel || 'Créer ma vidéo MP4'; }
    return toast(e.message || 'Échec du montage vidéo.', 'error');
  }

  stream.getTracks().forEach(t => t.stop());
  try { await audioCtx?.close(); } catch {}

  const rawBlob = new Blob(chunks, { type: mime });
  const baseName = `ChessAnalyx-${(headers.White || 'Blanc').replace(/[^a-z0-9_-]/gi, '_')}-vs-${(headers.Black || 'Noir').replace(/[^a-z0-9_-]/gi, '_')}-${options.format}`;

  if (mime.startsWith('video/mp4')) {
    presentVideoDownload(new Blob(chunks, { type: 'video/mp4' }), `${baseName}.mp4`, 'MP4');
    if (triggerButton) { triggerButton.disabled = false; triggerButton.textContent = oldLabel || 'Créer ma vidéo MP4'; }
    return toast('Vidéo MP4 prête !');
  }

  toast('Montage terminé. Encodage MP4 en cours…');
  try {
    const { FFmpeg } = await import('https://esm.sh/@ffmpeg/ffmpeg@0.12.10');
    const { toBlobURL } = await import('https://esm.sh/@ffmpeg/util@0.12.1');
    const ffmpeg = new FFmpeg();
    ffmpeg.on('progress', ({ progress }) => {
      if (triggerButton) triggerButton.textContent = `Conversion MP4 · ${Math.round(progress * 100)}%`;
    });
    const base = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm')
    });
    await ffmpeg.writeFile('input.webm', new Uint8Array(await rawBlob.arrayBuffer()));
    const result = await ffmpeg.exec([
      '-i', 'input.webm', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'output.mp4'
    ]);
    if (result !== 0) throw new Error('Conversion MP4 impossible.');
    const bytes = await ffmpeg.readFile('output.mp4');
    const mp4Blob = new Blob([bytes], { type: 'video/mp4' });
    presentVideoDownload(mp4Blob, `${baseName}.mp4`, 'MP4');
    await ffmpeg.deleteFile('input.webm').catch(() => {});
    await ffmpeg.deleteFile('output.mp4').catch(() => {});
    await ffmpeg.terminate();
    toast('Vidéo MP4 prête : ouvre l’aperçu puis télécharge.');
  } catch (err) {
    console.error('MP4 conversion:', err);
    presentVideoDownload(rawBlob, `${baseName}.webm`, 'WebM');
    toast('Conversion MP4 indisponible sur ce navigateur. Vidéo WebM prête.', 'error');
  } finally {
    if (triggerButton) { triggerButton.disabled = false; triggerButton.textContent = oldLabel || 'Créer ma vidéo MP4'; }
  }
}
