const css=`html,body{overflow-x:clip}img,video,canvas{max-width:100%}
@media(min-width:900px){body.sidebar-collapsed .sidebar :is(.workspace-label,.free-card,.sidebar-divider,.nav-count,.user-mini-info,.sidebar-brand>span,.source-nav>span:not(.source-logo)){display:none!important}
body.sidebar-collapsed .sidebar .nav-item{font-size:0!important;justify-content:center;gap:0;padding-inline:0}
body.sidebar-collapsed .sidebar .nav-icon{font-size:18px!important;margin:0}}
.main-area{padding-bottom:var(--tabbar,0px)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.chips button{font:inherit;font-size:13px;padding:8px 12px;border-radius:8px;border:1px solid #8886;background:none;color:inherit;cursor:pointer}
.chips button[aria-pressed=true]{background:#3f8f4f;border-color:#3f8f4f;color:#fff}
#tour{max-width:min(420px,90vw);border:0;border-radius:16px;padding:24px;background:#1d241f;color:#fff}#tour::backdrop{background:#000a}
#tour button{margin:12px 8px 0 0;padding:10px 16px;border:0;border-radius:8px;cursor:pointer;background:#3f8f4f;color:#fff}`;
document.head.append(Object.assign(document.createElement('style'),{textContent:css}));

const bar=document.getElementById('mobile-tabbar');
if(bar){const fit=()=>document.documentElement.style.setProperty('--tabbar',bar.offsetHeight+'px');new ResizeObserver(fit).observe(bar);fit();}

// Listes courtes : boutons visibles à la place des menus déroulants
const syncs=[];
for(const s of document.querySelectorAll('select')){
  if(!s.options.length||s.options.length>8)continue;
  const box=Object.assign(document.createElement('div'),{className:'chips'});
  box.setAttribute('role','group');box.setAttribute('aria-label',s.getAttribute('aria-label')||'Choix');
  let last='';
  const sync=()=>{
    const key=s.value+s.disabled+[...s.options].map(o=>o.text).join('|');
    if(key===last)return;last=key;
    if(s.options.length>8){box.hidden=true;s.style.display='';return;}
    box.hidden=false;s.style.display='none';
    box.replaceChildren(...[...s.options].map(o=>{
      const b=Object.assign(document.createElement('button'),{type:'button',textContent:o.text,disabled:s.disabled});
      b.setAttribute('aria-pressed',o.value===s.value);
      b.onclick=e=>{e.preventDefault();s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));sync();};
      return b;}));
  };
  s.after(box);sync();syncs.push(sync);
}
setInterval(()=>syncs.forEach(f=>f()),500);

// Guide de première visite
const steps=[['Bienvenue sur ChessAnalyx','Ajoute ton pseudo Chess.com ou Lichess dans « Profil » pour retrouver tes parties.'],
['Analyser','Ouvre une partie ou colle un PGN, puis avance coup par coup.'],
['Jouer','Dans « Jouer », choisis un bot, une partie à deux ou le jeu en ligne.'],
['Progresser','Les problèmes et les leçons te donnent de l’XP.']];
function tour(){
  let i=0;const d=document.createElement('dialog');d.id='tour';document.body.append(d);
  const end=()=>{try{localStorage.setItem('ca-tour','1')}catch{}d.close();d.remove();};
  const draw=()=>{d.innerHTML=`<h2>${steps[i][0]}</h2><p>${steps[i][1]}</p><button data-n>${i<steps.length-1?'Suivant':'Commencer'}</button><button data-x>Passer</button>`;
    d.querySelector('[data-n]').onclick=()=>{if(++i<steps.length)draw();else end();};d.querySelector('[data-x]').onclick=end;};
  d.addEventListener('cancel',end);draw();d.showModal();
}
// Le guide attend que l'application (après connexion) soit visible
let seen=false;try{seen=localStorage.getItem('ca-tour')==='1'}catch{}
if(!seen){const t=setInterval(()=>{if(document.getElementById('sidebar-collapse')?.getClientRects().length){clearInterval(t);tour();}},800);}

// Liens directs (#play, #puzzles, #learn) : ouvre la page une fois l'application visible
const target=document.querySelector(`.nav-item[data-page="${location.hash.slice(1).replace(/[^a-z]/g,'')}"]`);
if(target){let n=0;const w=setInterval(()=>{if(document.getElementById('sidebar-collapse')?.getClientRects().length){clearInterval(w);target.click();}else if(++n>60)clearInterval(w);},500);}
