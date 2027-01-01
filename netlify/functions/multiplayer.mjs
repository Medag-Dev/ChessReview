// Matchmaking, Elo serveur, pendules, nulle, revanche, anti-triche, signalement et parrainage ChessAnalyx.
import { Chess } from 'chess.js';
import { randomInt } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';
import { resolveAccess } from '../../site/plans.js';

const cleanCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const cleanName = value => String(value || 'Joueur').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Joueur';
const newCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');

function cadenceFromMinutes(minutes) {
  if (minutes <= 2) return 'bullet';
  if (minutes <= 5) return 'blitz';
  return 'rapid';
}

function computeEloDelta(ratingA, ratingB, scoreA) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const k = ratingA < 2100 ? 32 : ratingA < 2400 ? 24 : 16;
  return Math.round(k * (scoreA - expectedA));
}

async function applyEloOutcome(db, room, result) {
  if (!room.whiteUid || !room.blackUid || room.eloApplied) return null;
  const cadence = room.cadence || cadenceFromMinutes((room.baseSeconds || 300) / 60);
  const wRef = db.collection('users').doc(room.whiteUid);
  const bRef = db.collection('users').doc(room.blackUid);
  const [wSnap, bSnap] = await Promise.all([wRef.get(), bRef.get()]);
  const wElo = Number(wSnap.data()?.onlineElo?.[cadence] ?? 1200);
  const bElo = Number(bSnap.data()?.onlineElo?.[cadence] ?? 1200);
  const scoreW = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  const deltaW = computeEloDelta(wElo, bElo, scoreW);
  const deltaB = computeEloDelta(bElo, wElo, 1 - scoreW);
  const nextW = Math.max(100, wElo + deltaW);
  const nextB = Math.max(100, bElo + deltaB);
  await Promise.all([
    wRef.set({ onlineElo: { [cadence]: nextW } }, { merge: true }),
    bRef.set({ onlineElo: { [cadence]: nextB } }, { merge: true })
  ]);
  return { cadence, whiteElo: nextW, blackElo: nextB, deltaW, deltaB };
}

export default async req => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices();
    const token = bearerToken(req); if (!token) return json(401, { error: 'Connexion requise.' });
    let user; try { user = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    const userRef = db.collection('users').doc(user.uid);
    const userSnap = await userRef.get();
    if (!userSnap.exists || !resolveAccess(userSnap.data()).active) {
      return json(403, { error: 'Un abonnement actif ou essai gratuit est nécessaire pour jouer en ligne.' });
    }
    const userData = userSnap.data() || {};
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');
    const activeProfile = body.profile && typeof body.profile === 'object' ? body.profile : null;
    const playerName = cleanName(activeProfile?.username || userData.activeProfileName || user.name || user.email?.split('@')[0]);
    const playerAvatar = typeof activeProfile?.avatar === 'string' && /^https?:\/\//.test(activeProfile.avatar) ? activeProfile.avatar.slice(0, 300) : null;
    const profileSeedElo = Math.max(400, Math.min(3200, Number(activeProfile?.elo) || 1200));

    // Blocage strict côté serveur : aucune flèche ni aide d'analyse autorisée pendant une partie humaine en cours.
    if (['arrows', 'hint', 'eval', 'analysis'].includes(action) || body.includeAnalysis) {
      const checkCode = cleanCode(body.code);
      const checkSnap = checkCode.length === 6 ? await db.collection('publicGames').doc(checkCode).get() : null;
      if (!checkSnap?.exists || checkSnap.data().status !== 'finished') {
        return json(403, { error: 'Les flèches et aides d’analyse sont strictement interdites pendant une partie contre un humain.' });
      }
    }

    // Parrainage aléatoire : attribue un parrain aléatoire parmi les joueurs inscrits
    if (action === 'random-referral') {
      if (userData.referredBy) {
        return json(200, { ok: true, alreadyReferred: true, referredBy: userData.referredBy });
      }
      const candidatesSnap = await db.collection('users').limit(40).get();
      const pool = candidatesSnap.docs.filter(d => d.id !== user.uid);
      if (!pool.length) return json(404, { error: 'Aucun autre joueur disponible pour le parrainage aléatoire.' });
      const chosen = pool[randomInt(pool.length)];
      const codeRef = `CA-${Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('')}`;
      await Promise.all([
        userRef.set({ referredBy: chosen.id, referralCode: userData.referralCode || codeRef }, { merge: true }),
        chosen.ref.set({ referralCount: FieldValue.increment(1) }, { merge: true })
      ]);
      return json(200, { ok: true, sponsorId: chosen.id, sponsorName: cleanName(chosen.data()?.displayName || 'Joueur ChessAnalyx'), myCode: userData.referralCode || codeRef });
    }

    // Matchmaking automatique par cadence (bullet / blitz / rapide) basé sur le profil connecté
    if (action === 'matchmake') {
      const minutes = Math.max(1, Math.min(60, Number(body.minutes) || 5));
      const increment = Math.max(0, Math.min(30, Number(body.increment) || 0));
      const cadence = ['bullet', 'blitz', 'rapid'].includes(body.cadence) ? body.cadence : cadenceFromMinutes(minutes);
      const playerElo = Number(userData.onlineElo?.[cadence] ?? profileSeedElo);

      const waitingSnap = await db.collection('publicGames')
        .where('status', '==', 'waiting')
        .where('isMatchmaking', '==', true)
        .where('cadence', '==', cadence)
        .limit(10)
        .get();

      for (const docSnap of waitingSnap.docs) {
        const candidate = docSnap.data();
        if (candidate.whiteUid === user.uid || candidate.blackUid) continue;
        // Ignore les joueurs partis (aucun signal depuis 90 s)
        if (Date.now() - (candidate.whiteSeenAt?.toMillis?.() ?? 0) > 90000) continue;
        const joined = await db.runTransaction(async tx => {
          const snap = await tx.get(docSnap.ref);
          if (!snap.exists) return null;
          const room = snap.data();
          if (room.status !== 'waiting' || room.blackUid || room.whiteUid === user.uid) return null;
          tx.update(docSnap.ref, {
            blackUid: user.uid, blackName: playerName, blackAvatar: playerAvatar, blackElo: playerElo,
            status: 'active', lastMoveAt: FieldValue.serverTimestamp(),
            blackSeenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
          });
          return { code: docSnap.id, side: 'b', status: 'active' };
        });
        if (joined) return json(200, { ok: true, matched: true, ...joined });
      }

      let code = newCode(), ref = db.collection('publicGames').doc(code);
      for (let tries = 0; tries < 4; tries++) {
        if (!(await ref.get()).exists) break;
        code = newCode(); ref = db.collection('publicGames').doc(code);
      }
      await ref.create({
        code, status: 'waiting', isMatchmaking: true, cadence,
        hostUid: user.uid, whiteUid: user.uid, blackUid: null,
        whiteName: playerName, whiteAvatar: playerAvatar, blackName: null, blackAvatar: null,
        whiteElo: playerElo, blackElo: null,
        fen: new Chess().fen(), pgn: '', turn: 'w', moves: [], moveTimesMs: [],
        result: null, drawOfferBy: null, rematchCode: null, eloApplied: false,
        clocks: { w: minutes * 60, b: minutes * 60 }, baseSeconds: minutes * 60, increment,
        lastMoveAt: null, whiteSeenAt: FieldValue.serverTimestamp(), blackSeenAt: null,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
      });
      return json(200, { ok: true, matched: false, code, side: 'w', status: 'waiting', cadence });
    }

    // Création d'un lien d'invitation avec parrainage
    if (action === 'create') {
      const minutes = Math.max(1, Math.min(60, Number(body.minutes) || 5));
      const increment = Math.max(0, Math.min(30, Number(body.increment) || 0));
      const cadence = cadenceFromMinutes(minutes);
      const playerElo = Number(userData.onlineElo?.[cadence] ?? profileSeedElo);
      let code = newCode(), ref = db.collection('publicGames').doc(code);
      for (let tries = 0; tries < 4; tries++) {
        const exists = await ref.get(); if (!exists.exists) break;
        code = newCode(); ref = db.collection('publicGames').doc(code);
      }
      await ref.create({
        code, status: 'waiting', isMatchmaking: false, cadence,
        hostUid: user.uid, whiteUid: user.uid, blackUid: null,
        whiteName: playerName, whiteAvatar: playerAvatar, blackName: null, blackAvatar: null,
        whiteElo: playerElo, blackElo: null,
        fen: new Chess().fen(), pgn: '', turn: 'w', moves: [], moveTimesMs: [],
        result: null, drawOfferBy: null, rematchCode: null, eloApplied: false,
        clocks: { w: minutes * 60, b: minutes * 60 }, baseSeconds: minutes * 60, increment,
        lastMoveAt: null, whiteSeenAt: FieldValue.serverTimestamp(), blackSeenAt: null,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
      });
      return json(200, { ok: true, code, side: 'w', status: 'waiting', referrerUid: user.uid });
    }

    const code = cleanCode(body.code);
    if (code.length !== 6) return json(400, { error: 'Code d’invitation invalide.' });
    const ref = db.collection('publicGames').doc(code);

    if (action === 'join') {
      const refUid = typeof body.ref === 'string' && body.ref.length <= 64 && body.ref !== user.uid ? body.ref : null;
      const joined = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data();
        if (room.whiteUid === user.uid) return { side: 'w', status: room.status };
        if (room.blackUid === user.uid) return { side: 'b', status: room.status };
        if (room.status !== 'waiting' || room.blackUid) throw new Error('PARTY_UNAVAILABLE');
        const cadence = room.cadence || cadenceFromMinutes((room.baseSeconds || 300) / 60);
        const blackElo = Number(userData.onlineElo?.[cadence] ?? profileSeedElo);
        tx.update(ref, {
          blackUid: user.uid, blackName: playerName, blackAvatar: playerAvatar,
          blackElo, status: 'active', lastMoveAt: FieldValue.serverTimestamp(),
          blackSeenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
        });
        return { side: 'b', status: 'active', referrerUid: room.hostUid };
      }).catch(error => { if (error.message === 'PARTY_NOT_FOUND' || error.message === 'PARTY_UNAVAILABLE') return { error: error.message }; throw error; });
      if (joined.error) return json(joined.error === 'PARTY_NOT_FOUND' ? 404 : 409, { error: joined.error === 'PARTY_NOT_FOUND' ? 'Invitation introuvable.' : 'Cette partie n’est plus disponible.' });

      // Enregistrement du parrainage si un lien avec ref a été utilisé
      const sponsorUid = refUid || joined.referrerUid;
      if (sponsorUid && sponsorUid !== user.uid && !userData.referredBy) {
        await Promise.all([
          userRef.set({ referredBy: sponsorUid }, { merge: true }),
          db.collection('users').doc(sponsorUid).set({ referralCount: FieldValue.increment(1) }, { merge: true })
        ]).catch(() => {});
      }
      return json(200, { ok: true, code, side: joined.side, status: joined.status });
    }

    if (action === 'heartbeat') {
      const snap = await ref.get();
      if (!snap.exists) return json(404, { error: 'Partie introuvable.' });
      const room = snap.data();
      const side = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
      if (!side) return json(403, { error: 'Tu ne participes pas à cette partie.' });
      const field = side === 'w' ? 'whiteSeenAt' : 'blackSeenAt';
      await ref.update({ [field]: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return json(200, { ok: true, side });
    }

    if (action === 'claim-timeout') {
      const claim = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data(); if (room.status !== 'active') return { finished: room.status === 'finished', result: room.result || null };
        const claimant = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
        const current = room.turn;
        if (!claimant || claimant === current) throw new Error('NOT_OPPONENT');
        const last = room.lastMoveAt?.toDate ? room.lastMoveAt.toDate().getTime() : Date.now();
        const remaining = Number(room.clocks?.[current] ?? room.baseSeconds) - Math.max(0, (Date.now() - last) / 1000);
        if (remaining > 0) return { expired: false, remaining };
        const result = claimant === 'w' ? '1-0' : '0-1';
        tx.update(ref, { status: 'finished', result, finishReason: 'timeout', updatedAt: FieldValue.serverTimestamp() });
        return { expired: true, result, room };
      }).catch(error => {
        if (error.message === 'NOT_OPPONENT') return { error: 'Ce n’est pas à toi de réclamer le temps.' };
        throw error;
      });
      if (claim.error) return json(409, { error: claim.error });
      if (claim.expired && claim.room) {
        await applyEloOutcome(db, claim.room, claim.result);
        await ref.update({ eloApplied: true }).catch(() => {});
      }
      return json(200, { ok: true, expired: claim.expired, result: claim.result });
    }

    if (action === 'move') {
      const from = String(body.from || ''), to = String(body.to || ''), promotion = String(body.promotion || 'q');
      if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to) || !'qrbn'.includes(promotion)) return json(400, { error: 'Coup invalide.' });
      const outcome = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data();
        if (room.status !== 'active') throw new Error('PARTY_NOT_ACTIVE');
        const side = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
        if (!side) throw new Error('NOT_PLAYER');
        if (room.turn !== side) throw new Error('NOT_YOUR_TURN');
        const chess = new Chess(room.fen);
        const now = Date.now();
        const last = room.lastMoveAt?.toDate ? room.lastMoveAt.toDate().getTime() : now;
        const thinkMs = Math.max(0, now - last);
        const clocks = { w: Number(room.clocks?.w ?? room.baseSeconds), b: Number(room.clocks?.b ?? room.baseSeconds) };
        clocks[side] = Math.max(0, clocks[side] - thinkMs / 1000);
        if (clocks[side] <= 0) {
          const winner = side === 'w' ? 'b' : 'w';
          const result = winner === 'w' ? '1-0' : '0-1';
          tx.update(ref, { status: 'finished', result, finishReason: 'timeout', clocks, updatedAt: FieldValue.serverTimestamp() });
          return { timeout: true, result, room };
        }
        let move; try { move = chess.move({ from, to, promotion }); } catch { move = null; }
        if (!move) throw new Error('ILLEGAL_MOVE');
        clocks[side] += Number(room.increment) || 0;
        const finished = chess.isGameOver();
        const result = chess.isCheckmate() ? (side === 'w' ? '1-0' : '0-1') : (finished ? '1/2-1/2' : null);
        const moves = Array.isArray(room.moves) ? room.moves.slice(-399) : [];
        moves.push({ san: move.san, from, to, promotion: move.promotion || null, by: user.uid });
        const moveTimesMs = Array.isArray(room.moveTimesMs) ? room.moveTimesMs.slice(-399) : [];
        moveTimesMs.push(Math.round(thinkMs));

        // Heuristique anti-triche côté serveur : détection d'un rythme robotique uniforme
        let antiCheatFlag = room.antiCheatFlag || false;
        if (moveTimesMs.length >= 16) {
          const sideTimes = moveTimesMs.filter((_, idx) => (idx % 2 === 0) === (side === 'w')).slice(-8);
          const avg = sideTimes.reduce((a, b) => a + b, 0) / sideTimes.length;
          const variance = sideTimes.reduce((a, b) => a + (b - avg) ** 2, 0) / sideTimes.length;
          if (avg >= 1200 && avg <= 3500 && Math.sqrt(variance) < 110) antiCheatFlag = true;
        }

        tx.update(ref, {
          fen: chess.fen(), pgn: chess.pgn(), moves, moveTimesMs, antiCheatFlag,
          turn: chess.turn(), clocks, drawOfferBy: null,
          lastMoveAt: finished ? null : FieldValue.serverTimestamp(),
          status: finished ? 'finished' : 'active',
          result, finishReason: finished ? (chess.isCheckmate() ? 'checkmate' : 'draw') : null,
          updatedAt: FieldValue.serverTimestamp()
        });
        return { ok: true, fen: chess.fen(), result, status: finished ? 'finished' : 'active', arrowsAllowed: finished, room: finished ? room : null };
      }).catch(error => {
        const messages = { PARTY_NOT_FOUND: 'Partie introuvable.', PARTY_NOT_ACTIVE: 'Cette partie est terminée ou en attente.', NOT_PLAYER: 'Tu ne participes pas à cette partie.', NOT_YOUR_TURN: 'Ce n’est pas ton tour.', ILLEGAL_MOVE: 'Ce coup est illégal.' };
        if (messages[error.message]) return { error: error.message, message: messages[error.message] };
        throw error;
      });
      if (outcome.error) return json(outcome.error === 'PARTY_NOT_FOUND' ? 404 : 409, { error: outcome.message });
      if ((outcome.status === 'finished' || outcome.timeout) && outcome.room && outcome.result) {
        await applyEloOutcome(db, outcome.room, outcome.result);
        await ref.update({ eloApplied: true }).catch(() => {});
      }
      return json(200, { ok: true, fen: outcome.fen, result: outcome.result, status: outcome.status, arrowsAllowed: outcome.arrowsAllowed, timeout: outcome.timeout });
    }

    if (action === 'draw-offer') {
      const snap = await ref.get();
      if (!snap.exists) return json(404, { error: 'Partie introuvable.' });
      const room = snap.data();
      const side = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
      if (!side || room.status !== 'active') return json(409, { error: 'Impossible de proposer nulle.' });
      await ref.update({ drawOfferBy: side, updatedAt: FieldValue.serverTimestamp() });
      return json(200, { ok: true, drawOfferBy: side });
    }

    if (action === 'draw-respond') {
      const accept = Boolean(body.accept);
      const res = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data();
        const side = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
        if (!side || room.status !== 'active' || !room.drawOfferBy || room.drawOfferBy === side) {
          throw new Error('NO_DRAW_OFFER');
        }
        if (accept) {
          tx.update(ref, { status: 'finished', result: '1/2-1/2', finishReason: 'agreement', drawOfferBy: null, updatedAt: FieldValue.serverTimestamp() });
          return { accepted: true, room };
        }
        tx.update(ref, { drawOfferBy: null, updatedAt: FieldValue.serverTimestamp() });
        return { accepted: false };
      }).catch(e => ({ error: e.message }));
      if (res.error) return json(409, { error: 'Aucune proposition de nulle en attente.' });
      if (res.accepted && res.room) {
        await applyEloOutcome(db, res.room, '1/2-1/2');
        await ref.update({ eloApplied: true }).catch(() => {});
      }
      return json(200, { ok: true, accepted: res.accepted });
    }

    if (action === 'rematch') {
      const snap = await ref.get();
      if (!snap.exists) return json(404, { error: 'Partie introuvable.' });
      const room = snap.data();
      if (room.status !== 'finished') return json(409, { error: 'La partie n’est pas encore terminée.' });
      if (![room.whiteUid, room.blackUid].includes(user.uid)) return json(403, { error: 'Non autorisé.' });
      if (room.rematchCode) {
        const nextSnap = await db.collection('publicGames').doc(room.rematchCode).get();
        if (nextSnap.exists) {
          const nr = nextSnap.data();
          const side = nr.whiteUid === user.uid ? 'w' : 'b';
          return json(200, { ok: true, code: room.rematchCode, side });
        }
      }
      let nextCode = newCode(), nextRef = db.collection('publicGames').doc(nextCode);
      for (let t = 0; t < 4; t++) { if (!(await nextRef.get()).exists) break; nextCode = newCode(); nextRef = db.collection('publicGames').doc(nextCode); }
      const cadence = room.cadence || cadenceFromMinutes((room.baseSeconds || 300) / 60);
      await nextRef.create({
        code: nextCode, status: 'active', isMatchmaking: false, cadence, rematchFrom: code,
        hostUid: user.uid, whiteUid: room.blackUid, blackUid: room.whiteUid,
        whiteName: room.blackName || 'Joueur', blackName: room.whiteName || 'Joueur',
        whiteElo: room.blackElo ?? 1200, blackElo: room.whiteElo ?? 1200,
        fen: new Chess().fen(), pgn: '', turn: 'w', moves: [], moveTimesMs: [],
        result: null, drawOfferBy: null, rematchCode: null, eloApplied: false,
        clocks: { w: room.baseSeconds || 300, b: room.baseSeconds || 300 }, baseSeconds: room.baseSeconds || 300, increment: room.increment || 0,
        lastMoveAt: FieldValue.serverTimestamp(), whiteSeenAt: FieldValue.serverTimestamp(), blackSeenAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
      });
      await ref.update({ rematchCode: nextCode, updatedAt: FieldValue.serverTimestamp() });
      const mySide = room.blackUid === user.uid ? 'w' : 'b';
      return json(200, { ok: true, code: nextCode, side: mySide });
    }

    if (action === 'report') {
      const reason = String(body.reason || 'comportement').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
      const snap = await ref.get();
      if (!snap.exists) return json(404, { error: 'Partie introuvable.' });
      const room = snap.data();
      if (![room.whiteUid, room.blackUid].includes(user.uid)) return json(403, { error: 'Non autorisé.' });
      const reportedUid = room.whiteUid === user.uid ? room.blackUid : room.whiteUid;
      await db.collection('gameReports').add({
        code, reporterUid: user.uid, reportedUid: reportedUid || null,
        reason, antiCheatFlag: !!room.antiCheatFlag, createdAt: FieldValue.serverTimestamp()
      });
      return json(200, { ok: true, message: 'Signalement enregistré. Notre équipe va examiner la partie.' });
    }

    if (action === 'send-message') {
      const text = String(body.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 500);
      if (!text) return json(400, { error: 'Le message est vide.' });
      const snap = await ref.get();
      if (!snap.exists) return json(404, { error: 'Partie introuvable.' });
      const room = snap.data();
      if (room.status !== 'active' || ![room.whiteUid, room.blackUid].includes(user.uid)) return json(403, { error: 'Tu ne peux pas écrire dans cette partie.' });
      const messageRef = ref.collection('messages').doc();
      await messageRef.create({ uid: user.uid, name: cleanName(user.name || user.email?.split('@')[0]), text, createdAt: FieldValue.serverTimestamp() });
      return json(200, { ok: true, id: messageRef.id });
    }

    if (action === 'resign') {
      const result = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data(); const side = room.whiteUid === user.uid ? 'w' : room.blackUid === user.uid ? 'b' : null;
        if (!side || room.status !== 'active') throw new Error('PARTY_UNAVAILABLE');
        const winner = side === 'w' ? 'b' : 'w'; const pgnResult = winner === 'w' ? '1-0' : '0-1';
        tx.update(ref, { status: 'finished', result: pgnResult, finishReason: 'resignation', updatedAt: FieldValue.serverTimestamp() });
        return { ok: true, result: pgnResult, room };
      });
      if (result.room) {
        await applyEloOutcome(db, result.room, result.result);
        await ref.update({ eloApplied: true }).catch(() => {});
      }
      return json(200, { ok: true, result: result.result });
    }

    return json(400, { error: 'Action inconnue.' });
  } catch (error) {
    if (error instanceof ConfigError) return json(503, { error: error.message });
    console.error('multiplayer', error);
    return json(500, { error: 'Le service multijoueur est momentanément indisponible.' });
  }
};
