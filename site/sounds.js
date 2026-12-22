// Sons discrets générés par le navigateur (aucun fichier audio), avec bouton muet et volume bas.
let ctx, muted = false, last = 0;
try { muted = localStorage.getItem('ca-mute') === '1'; } catch {}
document.body.insertAdjacentHTML('beforeend', '<button id="ca-mute" type="button" style="position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:1500;width:40px;height:40px;border-radius:50%;border:1px solid #2b4a39;background:#10241b;cursor:pointer"></button>');
const mute = document.getElementById('ca-mute');
const paint = () => { mute.textContent = muted ? '🔇' : '🔊'; mute.setAttribute('aria-label', muted ? 'Activer les sons des boutons' : 'Couper les sons des boutons'); };
paint();
document.addEventListener('click', e => {
  if (e.target.closest('#ca-mute')) { muted = !muted; try { localStorage.setItem('ca-mute', muted ? '1' : '0'); } catch {} paint(); }
  if (muted || !e.target.closest('button') || e.target.closest('[data-pz-sq]') || performance.now() - last < 90) return;
  last = performance.now();
  try {
    ctx ||= new AudioContext(); ctx.resume();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.frequency.value = 520; g.gain.setValueAtTime(.04, t); g.gain.exponentialRampToValueAtTime(.0001, t + .06);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .07);
  } catch {}
}, true);
