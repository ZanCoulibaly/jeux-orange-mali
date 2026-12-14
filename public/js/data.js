// Accès aux données pour la page des jeux (Firebase Firestore).
// Expose window.DATA = { register, status, start, finish } puis déclenche l'événement « data-ready ».
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  getFirestore, doc, setDoc, updateDoc, getDoc, getDocFromServer, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

const app = initializeApp(window.FIREBASE_CONFIG);
const db = getFirestore(app);
/*@local*/
// Tests sur l'ordinateur uniquement (retiré du site publié par build.js) : base de test locale
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  const { connectFirestoreEmulator } = await import('https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js');
  connectFirestoreEmulator(db, location.hostname, 8080);
}
/*@fin-local*/

const R = window.REGLES;
const refused = e => e && e.code === 'permission-denied';
const ms = t => (t && t.toMillis ? t.toMillis() : null);
const playRef = (numero, game) => doc(db, 'plays', numero + '_' + game);
const toPlay = d => ({ ...d, startedAt: ms(d.startedAt), finishedAt: ms(d.finishedAt) });

function check({ nom, numero, adresse }) {
  nom = String(nom || '').trim().slice(0, 80);
  adresse = String(adresse || '').trim().slice(0, 160);
  numero = R.normalizeNumber(numero);
  if (nom.length < 3) throw new Error('Veuillez saisir votre nom et prénom.');
  if (!R.ORANGE_REGEX.test(numero)) throw new Error('Numéro invalide : saisissez un numéro Orange Mali à 8 chiffres.');
  if (adresse.length < 2) throw new Error('Veuillez saisir votre adresse.');
  return { nom, numero, adresse };
}

// Parties déjà jouées par ce numéro : { memory: {finished, won, score}, ... }
async function status(numero) {
  const out = {};
  for (const game of Object.keys(GAMES)) {
    const s = await getDoc(playRef(numero, game));
    if (s.exists()) out[game] = R.playResult(game, toPlay(s.data()));
  }
  return out;
}

async function register(input) {
  const pl = check(input);
  let existing = false;
  try {
    await setDoc(doc(db, 'players', pl.numero), { ...pl, createdAt: serverTimestamp() });
  } catch (e) {
    // déjà inscrit : Firestore refuse de réécrire la fiche, on continue avec ce numéro
    if (refused(e)) existing = true; else throw netError(e);
  }
  return { player: pl, existing, played: await status(pl.numero) };
}

async function start(numero, game) {
  const ref = playRef(numero, game);
  try {
    await setDoc(ref, { numero, game, startedAt: serverTimestamp(), finished: false });
  } catch (e) {
    if (!refused(e)) throw netError(e);
    const s = await getDoc(ref);
    throw new Error(s.exists()
      ? 'Vous avez déjà joué à ce jeu. Une seule participation par numéro.'
      : 'Inscrivez-vous d\'abord.');
  }
  return { token: ref.id, duration: GAMES[game].duration };
}

// Roue des cadeaux : un seul tour. Firebase fixe l'heure, le lot en découle (REGLES.roueLot).
// Si le numéro a déjà tourné la roue, on renvoie le lot obtenu la première fois.
async function spin(numero) {
  const ref = playRef(numero, 'roue');
  let again = false;
  try { await setDoc(ref, { numero, game: 'roue', startedAt: serverTimestamp(), finished: true }); }
  catch (e) { if (!refused(e)) throw netError(e); again = true; }
  const s = await getDocFromServer(ref).catch(e => { throw netError(e); });
  if (!s.exists()) throw new Error('Inscrivez-vous d’abord.');
  return { ...R.playResult('roue', toPlay(s.data())), again };
}

async function finish(token, won, moves) {
  const ref = doc(db, 'plays', token);
  const data = w => ({ finished: true, finishedAt: serverTimestamp(), won: w, moves });
  try { await updateDoc(ref, data(won)); }
  catch (e) {
    // victoire refusée par les règles (trop tard, ou invraisemblable) : on enregistre une défaite
    if (refused(e) && won) await updateDoc(ref, data(false)); else throw netError(e);
  }
  const s = await getDocFromServer(ref);
  const game = s.data().game;
  const r = R.playResult(game, toPlay(s.data()));
  return { won: r.won, score: r.score, elapsed: R.chrono(r.elapsedMs).toLocaleString('fr-FR', { minimumFractionDigits: 1 }) };
}

function netError(e) {
  console.error(e);
  return new Error(e && e.code === 'unavailable'
    ? 'Connexion impossible. Vérifiez votre connexion internet et réessayez.'
    : 'Erreur, veuillez réessayer.');
}

window.DATA = { register, status, start, finish, spin };
window.dispatchEvent(new Event('data-ready'));
