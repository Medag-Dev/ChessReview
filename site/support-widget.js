import { getApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, doc, getDoc, collection, query, orderBy, onSnapshot, writeBatch, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const app = getApp(), db = getFirestore(app);
document.head.insertAdjacentHTML('beforeend', `<style>
#sw-btn,#sw-box{position:fixed;right:16px;z-index:2000;font-family:inherit}
#sw-btn{bottom:calc(16px + env(safe-area-inset-bottom,0px));width:56px;height:56px;border-radius:50%;border:0;background:#1f7a4d;color:#fff;font-size:24px;cursor:pointer;box-shadow:0 6px 20px #0006}
#sw-btn b{position:absolute;top:0;right:0;width:14px;height:14px;border-radius:50%;background:#e5484d}
#sw-box{bottom:calc(82px + env(safe-area-inset-bottom,0px));width:min(360px,calc(100vw - 32px));height:min(480px,70dvh);display:flex;flex-direction:column;background:#10241b;color:#eef5f0;border-radius:16px;overflow:hidden;box-shadow:0 12px 40px #0008}
#sw-box[hidden],#sw-btn[hidden],#sw-btn b[hidden]{display:none}
#sw-box header{background:#1f7a4d;padding:14px 16px;font-weight:700}
#sw-list{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px}
#sw-list p{margin:0;padding:8px 12px;border-radius:14px;max-width:80%;white-space:pre-wrap;overflow-wrap:anywhere;background:#2a3a30;align-self:flex-start}
#sw-list p.me{background:#1f7a4d;align-self:flex-end}
#sw-box footer{display:flex;gap:8px;padding:10px}
#sw-text{flex:1;min-width:0;font-size:16px;padding:10px;border-radius:10px;border:1px solid #3c5245;background:#0f1712;color:inherit}
#sw-send{border:0;border-radius:10px;padding:0 14px;background:#1f7a4d;color:#fff;cursor:pointer}
</style>`);
document.body.insertAdjacentHTML('beforeend', `<button id="sw-btn" type="button" aria-label="Ouvrir la discussion" hidden><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor" aria-hidden="true"><path d="M12 3C6.5 3 2 6.7 2 11.2c0 2.3 1.2 4.400 3.100 5.900L4 21l4.500-2.100c1.100.3 2.300.5 3.500.5 5.500 0 10-3.700 10-8.200S17.500 3 12 3z"/></svg><b hidden></b></button>
<section id="sw-box" aria-label="Support ChessAnalyx" hidden><header>Support ChessAnalyx</header><div id="sw-list" aria-live="polite"></div>
<footer><input id="sw-text" maxlength="4000" placeholder="Écris ton message" aria-label="Message"><button id="sw-send" type="button">Envoyer</button></footer></section>`);
const $ = s => document.querySelector(s), btn = $('#sw-btn'), box = $('#sw-box'), list = $('#sw-list'), input = $('#sw-text'), dot = $('#sw-btn b');
let user = null, stop = null, latestAdmin = '';
const seen = () => { try { localStorage.setItem('sw-seen-' + user.uid, latestAdmin); } catch {} dot.hidden = true; };
const note = text => { const p = document.createElement('p'); p.textContent = text; list.append(p); };

onAuthStateChanged(getAuth(app), u => {
  stop?.(); user = u; latestAdmin = ''; list.replaceChildren(); btn.hidden = !u; box.hidden = true; dot.hidden = true;
  if (!u) return;
  stop = onSnapshot(query(collection(db, 'supportThreads', u.uid, 'messages'), orderBy('createdAt')), snap => {
    list.replaceChildren();
    if (snap.empty) note('Bonjour ! Décris ton problème, l’équipe te répondra ici.');
    snap.forEach(d => { const m = d.data(); note(m.text); if (m.sender === 'user') list.lastChild.className = 'me'; else latestAdmin = d.id; });
    list.scrollTop = list.scrollHeight;
    let last = ''; try { last = localStorage.getItem('sw-seen-' + u.uid) || ''; } catch {}
    if (!box.hidden) seen(); else dot.hidden = !latestAdmin || latestAdmin === last;
  }, () => note('Messagerie indisponible pour le moment.'));
});
btn.onclick = () => { box.hidden = !box.hidden; if (!box.hidden) { seen(); input.focus(); list.scrollTop = list.scrollHeight; } };
let sending = false;
async function send() {
  const text = input.value.trim(); if (!text || !user || sending) return;
  sending = true;
  try {
    const ref = doc(db, 'supportThreads', user.uid), exists = (await getDoc(ref)).exists(), batch = writeBatch(db);
    const data = { lastMessage: text.slice(0, 180), lastSender: 'user', updatedAt: serverTimestamp(), userUnread: 0, adminUnread: exists ? increment(1) : 1, userName: (user.displayName || 'Joueur').slice(0, 120), userEmail: user.email || '' };
    if (!exists) Object.assign(data, { subject: 'Support', category: 'general', createdAt: serverTimestamp() });
    batch.set(ref, data, { merge: true });
    batch.set(doc(collection(ref, 'messages')), { sender: 'user', text, createdAt: serverTimestamp() });
    input.value = '';
    await batch.commit();
  } catch (e) { console.error(e); input.value = text; note('Message non envoyé. Réessaie.'); }
  sending = false;
}
$('#sw-send').onclick = send;
input.onkeydown = e => { if (e.key === 'Enter') send(); };
document.addEventListener('click', e => { if (e.target.closest('[data-open-chat]') && user && box.hidden) btn.click(); });
