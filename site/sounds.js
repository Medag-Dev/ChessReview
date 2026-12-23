// Sons ChessAnalyx : volume et coupure réglables, avec signaux distincts pour la progression.
let ctx, muted = false, volume = 0.28, last = 0;
try { muted = localStorage.getItem('ca-mute') === '1'; volume = Math.max(0, Math.min(1, Number(localStorage.getItem('ca-volume') ?? 0.28))); } catch {}
document.body.insertAdjacentHTML('beforeend', `
  <div id="ca-sound-control" style="position:fixed;left:12px;bottom:12px;z-index:1500">
    <div style="display:flex;gap:6px"><button id="ca-mute" type="button" style="width:42px;height:42px;border-radius:50%;border:1px solid #2b4a39;background:#10241b;color:#fff;cursor:pointer"></button><button id="ca-sound-settings" type="button" style="width:34px;height:42px;border-radius:12px;border:1px solid #2b4a39;background:#10241b;color:#fff;cursor:pointer" aria-expanded="false" aria-controls="ca-sound-panel">⚙</button></div>
    <div id="ca-sound-panel" hidden style="position:absolute;left:0;bottom:50px;width:190px;padding:12px;border:1px solid #315440;border-radius:12px;background:#10241b;color:#fff;box-shadow:0 12px 32px #0008">
      <label for="ca-volume" style="display:grid;gap:8px;font:600 12px system-ui">Volume <input id="ca-volume" type="range" min="0" max="1" step="0.05"></label>
      <button id="ca-sound-test" type="button" style="margin-top:10px;width:100%;padding:7px;border:1px solid #477258;border-radius:7px;background:#1c3829;color:#fff">Tester le son</button>
    </div>
  </div>`);
const mute = document.getElementById('ca-mute'), settings = document.getElementById('ca-sound-settings'), panel = document.getElementById('ca-sound-panel'), range = document.getElementById('ca-volume');
const paint = () => { const silent = muted || volume <= 0; mute.textContent = silent ? '🔇' : '🔊'; mute.setAttribute('aria-label', silent ? 'Activer les sons' : 'Couper les sons'); range.value = String(volume); };
function tone(frequency, duration = 0.09, delay = 0, strength = 1) {
  if (muted || volume <= 0) return;
  try {
    ctx ||= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume();
    const start = ctx.currentTime + delay, oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(Math.max(0.0001, volume * 0.12 * strength), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(gain).connect(ctx.destination); oscillator.start(start); oscillator.stop(start + duration + 0.01);
  } catch {}
}
function cue(kind = 'activity') {
  const patterns = {
    lesson: [[523,0],[659,.09]], puzzle: [[587,0],[784,.09]], game: [[440,0],[554,.08]],
    level: [[523,0],[659,.1],[784,.2],[1046,.3]], reward: [[659,0],[784,.1],[988,.2]], activity: [[494,0],[622,.09]]
  };
  (patterns[kind] || patterns.activity).forEach(([hz, delay]) => tone(hz, .11, delay));
}
paint();
mute.addEventListener('click', () => {
  muted = !muted;
  try { localStorage.setItem('ca-mute', muted ? '1' : '0'); } catch {}
  paint();
});
settings.addEventListener('click', () => { panel.hidden = !panel.hidden; settings.setAttribute('aria-expanded', String(!panel.hidden)); });
range.addEventListener('input', () => { volume = Number(range.value); if (volume > 0) muted = false; try { localStorage.setItem('ca-volume', String(volume)); localStorage.setItem('ca-mute', muted ? '1' : '0'); } catch {} paint(); });
document.getElementById('ca-sound-test').addEventListener('click', () => cue('reward'));
document.addEventListener('click', e => {
  if (!e.target.closest('#ca-sound-control') && !panel.hidden) { panel.hidden = true; settings.setAttribute('aria-expanded', 'false'); }
  if (e.target.closest('#ca-sound-control')) return;
  if (muted || !e.target.closest('button') || e.target.closest('[data-pz-sq]') || performance.now() - last < 90) return;
  last = performance.now(); tone(520, .055, 0, .45);
}, true);
window.addEventListener('chessanalyx:progress', event => {
  const detail = event.detail || {};
  const levelUp = Number(detail.xp || 0) > 0 && Number(detail.xp || 0) % 250 < Number(detail.amount || 0);
  cue(levelUp ? 'level' : (detail.reason === 'lesson' ? 'lesson' : detail.reason === 'puzzle' ? 'puzzle' : detail.reason === 'game' ? 'game' : 'activity'));
});
