// Galerie d'adversaires ChessAnalyx avec portraits illustrés originaux (SVG vectoriel haute qualité).

export function botAvatar(botOrIndex) {
  const bot = typeof botOrIndex === 'object' ? botOrIndex : null;
  const av = bot?.avatar || {};
  const bg = av.bg || ['#2e6f56', '#b85d38', '#3b648f', '#7d4e96', '#2f7a78', '#a86924'][Number(botOrIndex || 0) % 6];
  const skin = av.skin || '#efc4a4';
  const hair = av.hair || '#221c18';
  const style = av.hairStyle || 'short';
  const acc = av.accessory || 'none';
  const isBoss = !!bot?.isBoss;
  const idSeed = String(bot?.id || botOrIndex || '0').replace(/[^a-z0-9]/gi, '');
  const shirt = isBoss ? '#1c242b' : (av.shirt || '#24302a');

  let hairBack = '';
  let hairFront = '<path d="M26 42c0-18 48-18 48 0 0-7-8-13-24-13s-24 6-24 13z"/>';
  if (style === 'bob') {
    hairBack = '<path d="M20 46c0-26 60-26 60 0v22c-6-4-10-12-12-20H32c-2 8-6 16-12 20z"/>';
    hairFront = '<path d="M24 44c4-18 48-18 52 0-12-7-40-7-52 0z"/>';
  } else if (style === 'long') {
    hairBack = '<path d="M18 48c0-28 64-28 64 0v36l-12-5V46H30v33l-12 5z"/>';
    hairFront = '<path d="M24 43c6-17 46-17 52 0-14-6-38-6-52 0z"/>';
  } else if (style === 'spiky') {
    hairFront = '<path d="M24 42 20 19 35 28 50 11 65 28 80 19 76 42c-15-7-37-7-52 0z"/>';
  } else if (style === 'bun') {
    hairBack = '<circle cx="50" cy="17" r="12"/>';
    hairFront = '<path d="M25 43c2-18 48-18 50 0-10-7-40-7-50 0z"/>';
  } else if (style === 'visor') {
    hairFront = '<path d="M24 41c2-19 50-19 52 0z"/>';
  }

  let accessorySvg = '';
  if (acc === 'glasses') {
    accessorySvg = '<g fill="rgba(255,255,255,0.12)" stroke="#1b2420" stroke-width="2.5"><circle cx="39" cy="52" r="7.5"/><circle cx="61" cy="52" r="7.5"/><path d="M46.5 52h7" fill="none"/></g>';
  } else if (acc === 'crown') {
    accessorySvg = '<path d="M27 28 31 9 43 20 50 6 57 20 69 9 73 28Z" fill="#f7c844" stroke="#7a540b" stroke-width="2"/><circle cx="50" cy="19" r="2.5" fill="#fff5cc"/>';
  } else if (acc === 'cap') {
    accessorySvg = '<path d="M23 38c4-15 50-15 54 0l11 3H23z" fill="#e55a4f"/><path d="M36 32h28" stroke="#fff3" stroke-width="2" stroke-linecap="round"/>';
  } else if (acc === 'headband') {
    accessorySvg = '<path d="M25 36c15-5 35-5 50 0" fill="none" stroke="#f7c844" stroke-width="4.5" stroke-linecap="round"/>';
  } else if (acc === 'beard') {
    accessorySvg = `<path d="M30 59c2 18 38 18 40 0-7 6-33 6-40 0z" fill="${hair}" opacity="0.9"/>`;
  } else if (acc === 'visor') {
    accessorySvg = '<rect x="29" y="45" width="42" height="12" rx="6" fill="#0f2536" stroke="#6ae3ff" stroke-width="2"/>';
  }

  const eyes = acc === 'visor'
    ? '<circle cx="40" cy="51" r="2.6" fill="#6ae3ff"/><circle cx="60" cy="51" r="2.6" fill="#6ae3ff"/>'
    : `<path d="M33 45q6-3 11 0M56 45q5-3 11 0" fill="none" stroke="${hair}" stroke-width="2.2" stroke-linecap="round"/>
       <ellipse cx="39" cy="52" rx="3.8" ry="4.2" fill="#171e1a"/>
       <ellipse cx="61" cy="52" rx="3.8" ry="4.2" fill="#171e1a"/>
       <circle cx="40.2" cy="50.5" r="1.3" fill="#fff"/>
       <circle cx="62.2" cy="50.5" r="1.3" fill="#fff"/>`;

  const badge = isBoss
    ? '<circle cx="84" cy="18" r="10" fill="#f7c844"/><path d="M80 21l2-7 2 3 2-3 2 7z" fill="#1b1917"/>'
    : '<circle cx="84" cy="84" r="9" fill="rgba(0,0,0,0.45)"/><path d="M84 78c-2 0-3 1.2-3 2.7 0 1 .6 1.9 1.5 2.3l-1.5 5h6l-1.5-5c.9-.4 1.5-1.3 1.5-2.3 0-1.5-1-2.7-3-2.7z" fill="#81b64c"/>';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <linearGradient id="g${idSeed}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="#141816"/>
      </linearGradient>
    </defs>
    <rect width="100" height="100" rx="22" fill="url(#g${idSeed})"/>
    ${isBoss ? '<rect x="2" y="2" width="96" height="96" rx="20" fill="none" stroke="#f7c844" stroke-width="3.5"/>' : ''}
    <g fill="${hair}">${hairBack}</g>
    <path d="M18 100c3-20 61-20 64 0z" fill="${shirt}"/>
    <path d="M43 74h14v10c-4 3-10 3-14 0z" fill="${skin}"/>
    <circle cx="50" cy="52" r="23" fill="${skin}"/>
    <circle cx="34" cy="58" r="3.2" fill="#e88a78" opacity="0.28"/>
    <circle cx="66" cy="58" r="3.2" fill="#e88a78" opacity="0.28"/>
    <g fill="${hair}">${hairFront}</g>
    ${eyes}
    <path d="M44 65q6 4.5 12 0" fill="none" stroke="#7a3f2f" stroke-width="2.5" stroke-linecap="round"/>
    ${accessorySvg}
    ${badge}
  </svg>`;

  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function renderBotGallery(bots, select) {
  if (!select) return;
  const existing = select.closest('.play-side-panel')?.querySelector('.bot-gallery');
  existing?.remove();

  const box = document.createElement('div');
  box.className = 'bot-gallery';
  box.innerHTML = bots.map((b, i) => `
    <button type="button" data-bot="${b.id}" class="${b.isBoss ? 'bot-boss' : ''}">
      <img src="${botAvatar(b || i)}" alt="${b.name}" width="56" height="56">
      <b>${b.name}</b>
      <small>${b.isBoss ? 'BOSS · ' : ''}${b.elo} Elo</small>
      <span class="bot-style-tag">${b.style}</span>
    </button>
  `).join('');

  const mark = () => box.querySelectorAll('button').forEach(el => el.classList.toggle('on', el.dataset.bot === select.value));
  box.addEventListener('click', e => {
    const el = e.target.closest('[data-bot]');
    if (!el) return;
    select.value = el.dataset.bot;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    mark();
  });

  const label = select.closest('label');
  if (label) {
    label.hidden = true;
    label.after(box);
  }
  mark();
}
