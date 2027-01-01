// ChessAnalyx Chrome Extension — Content Script (Chess.com & Lichess.org)
// Affiche un bouton « Analyser avec ChessAnalyx » à la fin de la partie (et dans les contrôles de partie).

(function () {
  const BTN_CLASS = 'chessanalyx-ext-btn';
  const DEFAULT_APP_URL = 'https://chessanalyx.com/';
  const isLichess = location.hostname.includes('lichess.org');

  function getAppUrl() {
    return new Promise(resolve => {
      try {
        chrome.storage.sync.get({ appUrl: DEFAULT_APP_URL }, items => {
          resolve(items.appUrl || DEFAULT_APP_URL);
        });
      } catch {
        resolve(DEFAULT_APP_URL);
      }
    });
  }

  async function extractPgn() {
    if (isLichess) {
      const m = location.pathname.match(/^\/([a-zA-Z0-9]{8,12})/);
      if (m) {
        try {
          const res = await fetch(`https://lichess.org/game/export/${m[1]}?clocks=false&evals=false`, {
            headers: { Accept: 'application/x-chess-pgn' }
          });
          if (res.ok) {
            const txt = await res.text();
            if (txt.trim().length > 10) return txt.trim();
          }
        } catch {}
      }
      const liMoves = [...document.querySelectorAll('l4x kwdb, .tview2 move, rm6 l4x kwdb')].map(n => n.textContent.trim()).filter(Boolean);
      if (liMoves.length >= 2) {
        return `[Event "Lichess Game"]\n[Site "${location.href}"]\n\n${liMoves.join(' ')}`;
      }
      return '';
    }

    // Chess.com
    const selectors = [
      'textarea[name="pgn"]',
      '.share-menu-tab-pgn-textarea',
      '[data-cy="share-pgn-textarea"]',
      'textarea.pgn-textarea'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el && el.value && el.value.trim().length > 10) return el.value.trim();
    }
    const moveNodes = document.querySelectorAll('.move-text-component, [data-whole-move-number] .node, wc-simple-move-list .node');
    if (moveNodes.length > 0) {
      const moves = [...moveNodes].map(n => n.textContent.trim()).filter(Boolean);
      if (moves.length >= 2) return `[Event "Chess.com Game"]\n[Site "${location.href}"]\n\n${moves.join(' ')}`;
    }
    return '';
  }

  async function openInChessAnalyx() {
    const base = await getAppUrl();
    const pgn = await extractPgn();
    const target = new URL(base);
    if (pgn) target.searchParams.set('pgn', pgn);
    else target.searchParams.set('gameUrl', location.href);
    target.hash = 'analysis';
    window.open(target.toString(), '_blank', 'noopener,noreferrer');
  }

  function createButton(compact = false) {
    const btn = document.createElement('button');
    btn.className = BTN_CLASS;
    btn.type = 'button';
    btn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" style="flex:0 0 auto">
        <rect width="24" height="24" rx="6" fill="#1b2615"/>
        <path d="M7 18h10v-2H7v2Zm1.5-3.5 1.5-5.5L8 7.5 11.5 5l3 2-1.5 3 2.5 4.5h-7Z" fill="#81b64c"/>
      </svg>
      <span>Analyser avec ChessAnalyx</span>
    `;
    Object.assign(btn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '8px',
      padding: compact ? '9px 12px' : '11px 16px',
      margin: '8px 0',
      width: '100%',
      background: '#81b64c',
      color: '#ffffff',
      border: '0',
      borderRadius: '10px',
      fontWeight: '800',
      fontSize: '14px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      cursor: 'pointer',
      boxShadow: '0 4px 0 #4e7826',
      zIndex: '9999'
    });
    btn.addEventListener('click', openInChessAnalyx);
    return btn;
  }

  function injectTargets() {
    // 1. Fenêtre de fin de partie (Chess.com & Lichess)
    const endTargets = isLichess
      ? [document.querySelector('.result-wrap'), document.querySelector('.rcontrols'), document.querySelector('.follow-up')]
      : [
          document.querySelector('.game-over-modal-content'),
          document.querySelector('.game-over-buttons-component'),
          document.querySelector('[data-cy="game-over-modal"]'),
          document.querySelector('.game-review-buttons-component'),
          document.querySelector('.board-layout-sidebar .game-controls-controller-component')
        ];

    for (const host of endTargets) {
      if (!host || host.querySelector(`.${BTN_CLASS}`)) continue;
      host.prepend(createButton());
    }
  }

  injectTargets();
  const obs = new MutationObserver(() => injectTargets());
  obs.observe(document.body, { childList: true, subtree: true });
})();
