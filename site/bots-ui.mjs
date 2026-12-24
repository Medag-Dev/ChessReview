// Galerie d'adversaires avec avatars originaux (SVG générés, aucun téléchargement).
const COLORS = ['#6fbf73','#f2a93b','#5aa9e6','#e8657a','#a98bdb','#42b8a8'];
export function botAvatar(i) {
  const c = COLORS[i % 6];
  const ears = ['<path d="M18 30 22 6 40 20Z M82 30 78 6 60 20Z"/>','<circle cx="22" cy="24" r="13"/><circle cx="78" cy="24" r="13"/>','<path d="M46 4h8v16h-8z"/><circle cx="50" cy="6" r="6"/>','<path d="M20 28 18 8 34 18 50 4 66 18 82 8 80 28Z"/>'][i % 4];
  const eyes = i % 3 === 0 ? '<rect x="27" y="42" width="46" height="14" rx="7" fill="#14201a"/><circle cx="39" cy="49" r="4" fill="#fff"/><circle cx="61" cy="49" r="4" fill="#fff"/>' : '<circle cx="37" cy="49" r="8" fill="#fff"/><circle cx="63" cy="49" r="8" fill="#fff"/><circle cx="38" cy="50" r="4" fill="#14201a"/><circle cx="62" cy="50" r="4" fill="#14201a"/>';
  const mouth = i % 2 ? '<path d="M36 68q14 13 28 0"/>' : '<path d="M38 70h24"/>';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="${c}">${ears}<rect x="12" y="18" width="76" height="76" rx="${i % 2 ? 38 : 22}"/></g>${eyes}<g fill="none" stroke="#14201a" stroke-width="5" stroke-linecap="round">${mouth}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
export function renderBotGallery(bots, select) {
  if (!select) return;
  const box = document.createElement('div'); box.className = 'bot-gallery';
  box.innerHTML = bots.map((b, i) => `<button type="button" data-bot="${b.id}"><img src="${botAvatar(i)}" alt="" width="64" height="64"><b>${b.name.split(' ')[0]}</b><small>${b.elo} Elo · ${b.style}</small></button>`).join('');
  const mark = () => box.querySelectorAll('button').forEach(el => el.classList.toggle('on', el.dataset.bot === select.value));
  box.addEventListener('click', e => { const el = e.target.closest('[data-bot]'); if (!el) return; select.value = el.dataset.bot; select.dispatchEvent(new Event('change', { bubbles: true })); mark(); });
  select.closest('label').hidden = true; select.closest('label').after(box); mark();
}
