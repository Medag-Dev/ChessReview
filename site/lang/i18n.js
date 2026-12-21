// ChessAnalyx — traduction de l'interface (répertoire lang/ : fr.js et en.js).
// Les textes du code sont écrits en français (langue source). Pour l'anglais, chaque texte est
// retrouvé dans lang/en.js (correspondance exacte, puis motifs avec nombres / noms).
import fr from './fr.js';
import en from './en.js';

const DICTS = { fr, en };
export const LANGUAGES = [{ code: 'en', name: en.name }, { code: 'fr', name: fr.name }];
const STORAGE_KEY = 'cr:lang';
const norm = s => String(s).replace(/[\u2019\u2018]/g, "'").replace(/\s+/g, ' ').trim();

let current = (() => { try { const v = localStorage.getItem(STORAGE_KEY); return DICTS[v] ? v : 'en'; } catch { return 'en'; } })();
const listeners = new Set();
const cache = new Map();

export const getLang = () => current;
export const getLocale = () => DICTS[current].locale;
export const onLangChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

/** Traduit un texte source (français) vers la langue courante. */
export function t(text) {
  if (text == null || current === 'fr') return text;
  const raw = String(text);
  const key = norm(raw);
  if (!key || !/[A-Za-zÀ-ÿ]/.test(key)) return raw;
  const dict = DICTS[current];
  let out = cache.get(key);
  if (out === undefined) {
    out = dict.exact[key] ?? null;
    if (out === null) {
      for (const [re, rep] of dict.patterns) if (re.test(key)) { out = key.replace(re, rep); break; }
    }
    cache.set(key, out ?? false);
  }
  if (!out) return raw;
  const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
  return lead + out + trail;
}

// ---- Traduction du DOM (texte + attributs), réversible et suivie par MutationObserver ----
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const textState = new WeakMap();   // nœud texte -> { src, shown }
const attrState = new WeakMap();   // élément -> { attr: { src, shown } }
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);
let observer = null;

function translateTextNode(node) {
  if (!node.parentElement || SKIP.has(node.parentElement.tagName) || node.parentElement.closest('[data-no-i18n]')) return;
  let st = textState.get(node);
  if (!st || node.data !== st.shown) st = { src: node.data, shown: node.data };   // texte réécrit par l'appli
  const next = t(st.src);
  if (next !== node.data) node.data = next;
  st.shown = node.data;
  textState.set(node, st);
}
function translateAttrs(el) {
  if (el.closest?.('[data-no-i18n]')) return;
  let map = attrState.get(el);
  for (const attr of ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const value = el.getAttribute(attr);
    const prev = map?.[attr];
    const src = prev && value === prev.shown ? prev.src : value;
    const next = t(src);
    if (next !== value) el.setAttribute(attr, next);
    map ||= {}; map[attr] = { src, shown: next };
  }
  if (map) attrState.set(el, map);
}
export function translateTree(root = document.body) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) return translateTextNode(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  translateAttrs(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) translateTextNode(n); else translateAttrs(n);
  }
}
function startObserver() {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'characterData') translateTextNode(r.target);
      else if (r.type === 'attributes') translateAttrs(r.target);
      else r.addedNodes.forEach(n => translateTree(n));
    }
    if (document.title) document.title = t(titleSrc);
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

let titleSrc = '';
export function setLang(code) {
  if (!DICTS[code]) return;
  current = code;
  try { localStorage.setItem(STORAGE_KEY, code); } catch {}
  document.documentElement.lang = code;
  if (titleSrc) document.title = t(titleSrc);
  translateTree(document.body);
  document.querySelectorAll('[data-lang-choice]').forEach(b => b.classList.toggle('selected', b.dataset.langChoice === code));
  listeners.forEach(fn => { try { fn(code); } catch (e) { console.warn(e); } });
}
export function initI18n() {
  titleSrc = document.title || '';
  document.documentElement.lang = current;
  if (titleSrc) document.title = t(titleSrc);
  translateTree(document.body);
  document.querySelectorAll('[data-lang-choice]').forEach(b => {
    b.classList.toggle('selected', b.dataset.langChoice === current);
    b.addEventListener('click', () => setLang(b.dataset.langChoice));
  });
  startObserver();
}
