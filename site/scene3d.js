// Scène 3D Three.js de l'écran de connexion ChessAnalyx.
// Three.js est chargé localement (vendor/three) et uniquement lorsque l'écran de connexion est visible.
// Si WebGL est indisponible, la scène 2.5D CSS existante reste affichée sans erreur.

const PALETTES = {
  'wood-dark': ['#ead7bd', '#68452f'],
  walnut: ['#e4cba7', '#533a2b'],
  green: ['#eeeed2', '#769656'],
  obsidian: ['#aeb4bd', '#343a40'],
  classic: ['#f0d9b5', '#b58863']
};
const SET_FOLDERS = { classic: '', cburnett: 'cburnett/', staunton: 'staunton/', neo: 'neo/', neon: 'neon/' };
const DEMO_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2PBPN2/PP1N1PPP/R1BQ1RK1 w - - 0 9';

const settings = { boardStyle: 'wood-dark', pieceSet: 'staunton' };
let api = null;          // API interne une fois Three.js chargé
let bootPromise = null;
let initialized = false;

function parseFen(fen) {
  const out = [];
  const rows = String(fen).split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let c = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { c += Number(ch); continue; }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      out.push({ color, type: ch.toLowerCase(), file: c, rank: 7 - r });
      c++;
    }
  });
  return out;
}

async function svgTexture(THREE, folder, key) {
  const url = `images/pieces/${SET_FOLDERS[folder] || ''}${key}.svg`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    let text = await res.text();
    // Taille intrinsèque explicite : certains navigateurs refusent de rasteriser un SVG sans dimensions.
    if (!/\swidth=/.test(text.slice(0, 300))) text = text.replace('<svg', '<svg width="100" height="100"');
    const blobUrl = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('SVG illisible'));
        image.src = blobUrl;
      });
      const texture = new THREE.Texture(img);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      return texture;
    } finally { setTimeout(() => URL.revokeObjectURL(blobUrl), 4000); }
  } catch { return null; }
}

async function boot(container) {
  const THREE = await import('./vendor/three/three.module.min.js');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch { return null; }
  if (!renderer?.getContext?.()) return null;

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'auth-3d-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1.3, 0.1, 80);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;

  // Lumières : ambiance froide, clé chaude, contre-jour cyan.
  scene.add(new THREE.HemisphereLight(0xbfe6ff, 0x1a2418, 1.15));
  const key = new THREE.DirectionalLight(0xfff3dd, 2.1); key.position.set(-6, 11, 7); scene.add(key);
  const rim = new THREE.DirectionalLight(0x7fd8ff, 1.25); rim.position.set(7, 5, -6); scene.add(rim);

  const boardGroup = new THREE.Group();
  scene.add(boardGroup);
  boardGroup.rotation.x = 0.04;

  // Base et cadre de l'échiquier.
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x14212c, roughness: 0.55, metalness: 0.35 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(9.25, 0.34, 9.25), baseMat);
  base.position.y = -0.24; boardGroup.add(base);
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f3446, roughness: 0.35, metalness: 0.6, emissive: 0x0d2638, emissiveIntensity: 0.6 });
  const trim = new THREE.Mesh(new THREE.BoxGeometry(8.95, 0.1, 8.95), trimMat);
  trim.position.y = -0.05; boardGroup.add(trim);

  const squareGeo = new THREE.BoxGeometry(0.97, 0.16, 0.97);
  const lightMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.08 });
  const darkMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.08 });
  const squares = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const mesh = new THREE.Mesh(squareGeo, (r + c) % 2 === 0 ? lightMat : darkMat);
    mesh.position.set(c - 3.5, 0.02, r - 3.5);
    boardGroup.add(mesh); squares.push(mesh);
  }

  // Halo lumineux sous l'échiquier (disque dégradé dessiné sur un canvas).
  try {
    const haloCanvas = document.createElement('canvas'); haloCanvas.width = haloCanvas.height = 256;
    const hctx = haloCanvas.getContext('2d');
    const grad = hctx.createRadialGradient(128, 128, 10, 128, 128, 126);
    grad.addColorStop(0, 'rgba(141,216,255,.55)'); grad.addColorStop(0.45, 'rgba(95,227,196,.18)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    hctx.fillStyle = grad; hctx.fillRect(0, 0, 256, 256);
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = -0.5; scene.add(halo);
  } catch {}

  // Poussière lumineuse en arrière-plan.
  const particleCount = 70;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const cA = new THREE.Color(0x8dd8ff), cB = new THREE.Color(0xb8e06b);
  for (let i = 0; i < particleCount; i++) {
    const ang = Math.random() * Math.PI * 2, rad = 4.2 + Math.random() * 5.5;
    positions[i * 3] = Math.cos(ang) * rad;
    positions[i * 3 + 1] = 0.4 + Math.random() * 5.2;
    positions[i * 3 + 2] = Math.sin(ang) * rad - 1.5;
    const col = cA.clone().lerp(cB, Math.random() * 0.55);
    colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.085, vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(particles);

  // Pièces : sprites à partir des SVG locaux du jeu sélectionné + ombre douce.
  const pieceGroup = new THREE.Group(); boardGroup.add(pieceGroup);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x03070a, transparent: true, opacity: 0.32, depthWrite: false });
  const shadowGeo = new THREE.CircleGeometry(0.33, 22);
  const pieces = parseFen(DEMO_FEN);
  const slotBySquare = new Map();
  const pieceSprites = [];
  for (const p of pieces) {
    const sq = `${'abcdefgh'[p.file]}${8 - p.rank}`;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    const scale = p.type === 'p' ? 0.98 : p.type === 'k' ? 1.3 : 1.16;
    sprite.scale.set(scale, scale, 1);
    sprite.position.set(p.file - 3.5, 0.11 + scale * 0.5, p.rank - 3.5);
    sprite.renderOrder = 3;
    pieceGroup.add(sprite);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2; shadow.position.set(p.file - 3.5, 0.105, p.rank - 3.5 + 0.12);
    pieceGroup.add(shadow);
    slotBySquare.set(sq, { sprite, scale, p });
    pieceSprites.push({ sprite, p });
  }

  let loadedSet = null, loadToken = 0;
  async function loadPieceTextures(setKey) {
    const token = ++loadToken; loadedSet = setKey;
    const folder = SET_FOLDERS[setKey] ? setKey : 'staunton';
    const keys = [...new Set(pieceSprites.map(({ p }) => p.color + p.type))];
    const map = {};
    await Promise.all(keys.map(async k => { map[k] = await svgTexture(THREE, folder, k); }));
    if (token !== loadToken) { Object.values(map).forEach(t => t?.dispose?.()); return; }
    for (const { sprite, p } of pieceSprites) {
      const tex = map[p.color + p.type];
      if (!tex) continue;
      const old = sprite.material.map;
      sprite.material.map = tex; sprite.material.needsUpdate = true;
      if (old && old !== tex) old.dispose?.();
    }
  }

  function paintBoard(styleKey) {
    const [light, dark] = PALETTES[styleKey] || PALETTES['wood-dark'];
    lightMat.color.set(light); darkMat.color.set(dark);
    trimMat.emissive.set(styleKey === 'neon' ? 0x1a2f6b : 0x0d2638);
  }
  paintBoard(settings.boardStyle);

  // Caméra adaptée au conteneur (portrait ou paysage).
  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    const narrow = aspect < 1.05;
    camera.position.set(narrow ? 0 : 0.8, narrow ? 9.6 : 8.0, narrow ? 13.4 : 11.4);
    camera.lookAt(0, 0.42, narrow ? 0 : 0.15);
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(() => resize());
  ro.observe(container);

  // Parallaxe douce suivant le pointeur.
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  window.addEventListener('pointermove', e => {
    if (!isVisible()) return;
    pointer.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    pointer.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  const clock = new THREE.Clock();
  let raf = 0, running = false, onScreen = false;
  function isVisible() {
    const auth = document.getElementById('auth-screen');
    return onScreen && !!auth && !auth.classList.contains('hidden') && auth.style.display !== 'none';
  }
  function tick() {
    if (!running) return;
    raf = requestAnimationFrame(tick);
    if (!isVisible() || document.hidden) return;
    const t = clock.getElapsedTime();
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    if (!reduced) {
      boardGroup.rotation.y = Math.sin(t * 0.28) * 0.24 + pointer.x * 0.22;
      boardGroup.rotation.x = 0.04 + Math.sin(t * 0.21) * 0.025 - pointer.y * 0.04;
      particles.rotation.y = t * 0.035;
      particles.position.y = Math.sin(t * 0.5) * 0.12;
    } else {
      boardGroup.rotation.y = pointer.x * 0.22;
      boardGroup.rotation.x = 0.04 - pointer.y * 0.04;
    }
    renderer.render(scene, camera);
  }
  function start() { if (running) return; running = true; clock.start(); tick(); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function setOnScreen(value) { onScreen = value; if (value && !document.hidden) start(); else stop(); }

  const auth = document.getElementById('auth-screen');
  if (auth) {
    const mo = new MutationObserver(() => { if (!isVisible() && !onScreen) stop(); });
    mo.observe(auth, { attributes: true, attributeFilter: ['class', 'style'] });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else if (isVisible()) start(); });

  const io = new IntersectionObserver(entries => {
    const entry = entries[0];
    setOnScreen(!!entry?.isIntersecting);
  }, { threshold: 0.02 });
  io.observe(container);

  return {
    setTheme(next = {}) {
      if (next.boardStyle && next.boardStyle !== settings.boardStyle) { settings.boardStyle = next.boardStyle; paintBoard(settings.boardStyle); }
      if (next.pieceSet && next.pieceSet !== loadedSet) { const setKey = next.pieceSet; settings.pieceSet = setKey; void loadPieceTextures(setKey); }
    },
    initialSet: settings.pieceSet
  };
}

export async function initAuthScene3D() {
  if (initialized) return;
  initialized = true;
  const container = document.getElementById('auth-3d-stage');
  if (!container) return;
  // Panneau illustré masqué (mobile) : on n'importe pas Three.js inutilement, le fallback CSS reste seul en jeu.
  if (!container.offsetParent || container.clientWidth < 80 || container.clientHeight < 80) { container.classList.add('is-fallback'); return; }
  try {
    bootPromise = boot(container);
    api = await bootPromise;
    if (!api) { container.classList.add('is-fallback'); return; }
    container.classList.add('is-live');
    container.closest('.promo-board')?.classList.add('scene3d-live');
    await api.setTheme({ boardStyle: settings.boardStyle, pieceSet: settings.pieceSet });
  } catch (error) {
    console.warn('Scène 3D indisponible, affichage 2D conservé :', error?.message || error);
    container.classList.add('is-fallback');
  }
}

export function applyScene3DSettings(next = {}) {
  if (next.boardStyle) settings.boardStyle = next.boardStyle;
  if (next.pieceSet) settings.pieceSet = next.pieceSet;
  try { api?.setTheme({ boardStyle: settings.boardStyle, pieceSet: settings.pieceSet }); } catch {}
}
