// Matchmaking et validation serveur des parties ChessAnalyx.
import { Chess } from 'chess.js';
import { randomInt } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { json, bearerToken, originAllowed } from '../lib/http.mjs';
import { adminServices, ConfigError } from '../lib/firebase.mjs';

const cleanCode = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const cleanName = value => String(value || 'Joueur').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Joueur';
const newCode = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
function paid(sub = {}) {
  const expires = sub.expiresAt?.toDate ? sub.expiresAt.toDate().getTime() : Date.parse(sub.expiresAt || '');
  return ['basic', 'premium'].includes(String(sub.plan || '').toLowerCase()) && sub.status === 'active' && Number.isFinite(expires) && expires > Date.now();
}

export default async req => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!originAllowed(req)) return json(403, { error: 'Origine non autorisée.' });
  try {
    const { auth, db } = adminServices();
    const token = bearerToken(req); if (!token) return json(401, { error: 'Connexion requise.' });
    let user; try { user = await auth.verifyIdToken(token); } catch { return json(401, { error: 'Session expirée.' }); }
    const userSnap = await db.collection('users').doc(user.uid).get();
    if (!userSnap.exists || !paid(userSnap.data()?.subscription || {})) return json(403, { error: 'Un abonnement actif est nécessaire pour jouer en ligne.' });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    if (action === 'create') {
      const minutes = Math.max(1, Math.min(60, Number(body.minutes) || 5));
      const increment = Math.max(0, Math.min(30, Number(body.increment) || 0));
      let code = newCode(), ref = db.collection('publicGames').doc(code);
      for (let tries = 0; tries < 4; tries++) {
        const exists = await ref.get(); if (!exists.exists) break;
        code = newCode(); ref = db.collection('publicGames').doc(code);
      }
      await ref.create({ code, status: 'waiting', hostUid: user.uid, whiteUid: user.uid, blackUid: null, whiteName: cleanName(user.name || user.email?.split('@')[0]), blackName: null, fen: new Chess().fen(), pgn: '', turn: 'w', moves: [], result: null, clocks: { w: minutes * 60, b: minutes * 60 }, baseSeconds: minutes * 60, increment, lastMoveAt: null, whiteSeenAt: FieldValue.serverTimestamp(), blackSeenAt: null, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return json(200, { ok: true, code, side: 'w', status: 'waiting' });
    }

    const code = cleanCode(body.code);
    if (code.length !== 6) return json(400, { error: 'Code de partie invalide.' });
    const ref = db.collection('publicGames').doc(code);
    if (action === 'join') {
      const joined = await db.runTransaction(async tx => {
        const snap = await tx.get(ref); if (!snap.exists) throw new Error('PARTY_NOT_FOUND');
        const room = snap.data();
        // Un joueur déjà inscrit peut revenir après une coupure ou un rechargement.
        if (room.whiteUid === user.uid) return { side: 'w', status: room.status };
        if (room.blackUid === user.uid) return { side: 'b', status: room.status };
        if (room.status !== 'waiting' || room.blackUid) throw new Error('PARTY_UNAVAILABLE');
        tx.update(ref, { blackUid: user.uid, blackName: cleanName(user.name || user.email?.split('@')[0]), status: 'active', lastMoveAt: FieldValue.serverTimestamp(), blackSeenAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
        return { side: 'b', status: 'active' };
      }).catch(error => { if (error.message === 'PARTY_NOT_FOUND' || error.message === 'PARTY_UNAVAILABLE') return { error: error.message }; throw error; });
      if (joined.error) return json(joined.error === 'PARTY_NOT_FOUND' ? 404 : 409, { error: joined.error === 'PARTY_NOT_FOUND' ? 'Partie introuvable.' : 'Cette partie n’est plus disponible.' });
      return json(200, { ok: true, code, ...joined });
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
        const winner = claimant, result = winner === 'w' ? '1-0' : '0-1';
        tx.update(ref, { status: 'finished', result, finishReason: 'timeout', updatedAt: FieldValue.serverTimestamp() });
        return { expired: true, result };
      }).catch(error => {
        if (error.message === 'NOT_OPPONENT') return { error: 'Ce n’est pas à toi de réclamer le temps.' };
        throw error;
      });
      if (claim.error) return json(409, { error: claim.error });
      return json(200, { ok: true, ...claim });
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
        const clocks = { w: Number(room.clocks?.w ?? room.baseSeconds), b: Number(room.clocks?.b ?? room.baseSeconds) };
        clocks[side] = Math.max(0, clocks[side] - Math.max(0, (now - last) / 1000));
        if (clocks[side] <= 0) {
          const winner = side === 'w' ? 'b' : 'w';
          tx.update(ref, { status: 'finished', result: winner === 'w' ? '1-0' : '0-1', finishReason: 'timeout', clocks, updatedAt: FieldValue.serverTimestamp() });
          return { timeout: true, result: winner === 'w' ? '1-0' : '0-1' };
        }
        let move; try { move = chess.move({ from, to, promotion }); } catch { move = null; }
        if (!move) throw new Error('ILLEGAL_MOVE');
        clocks[side] += Number(room.increment) || 0;
        const finished = chess.isGameOver();
        const result = chess.isCheckmate() ? (side === 'w' ? '1-0' : '0-1') : (finished ? '1/2-1/2' : null);
        const moves = Array.isArray(room.moves) ? room.moves.slice(-399) : [];
        moves.push({ san: move.san, from, to, promotion: move.promotion || null, by: user.uid });
        tx.update(ref, { fen: chess.fen(), pgn: chess.pgn(), moves, turn: chess.turn(), clocks, lastMoveAt: finished ? null : FieldValue.serverTimestamp(), status: finished ? 'finished' : 'active', result, finishReason: finished ? (chess.isCheckmate() ? 'checkmate' : 'draw') : null, updatedAt: FieldValue.serverTimestamp() });
        return { ok: true, fen: chess.fen(), result, status: finished ? 'finished' : 'active' };
      }).catch(error => {
        const messages = { PARTY_NOT_FOUND: 'Partie introuvable.', PARTY_NOT_ACTIVE: 'Cette partie est terminée ou en attente.', NOT_PLAYER: 'Tu ne participes pas à cette partie.', NOT_YOUR_TURN: 'Ce n’est pas ton tour.', ILLEGAL_MOVE: 'Ce coup est illégal.' };
        if (messages[error.message]) return { error: error.message, message: messages[error.message] };
        throw error;
      });
      if (outcome.error) return json(outcome.error === 'PARTY_NOT_FOUND' ? 404 : 409, { error: outcome.message });
      return json(200, outcome);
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
        return { ok: true, result: pgnResult };
      });
      return json(200, result);
    }
    return json(400, { error: 'Action inconnue.' });
  } catch (error) {
    if (error instanceof ConfigError) return json(503, { error: error.message });
    console.error('multiplayer', error);
    return json(500, { error: 'Le service multijoueur est momentanément indisponible.' });
  }
};
