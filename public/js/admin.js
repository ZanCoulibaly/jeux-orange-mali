// Page d'administration : connexion Firebase, classements, Roue des cadeaux, tirage au sort, tri, recherche et export CSV.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, collection, getDocs, doc, getDoc, addDoc, deleteDoc, serverTimestamp, writeBatch }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app), db = getFirestore(app);
/*@local*/
// Tests sur l'ordinateur uniquement (retiré du site publié par build.js) : base et comptes de test locaux
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  const { connectAuthEmulator } = await import('https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js');
  const { connectFirestoreEmulator } = await import('https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js');
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, 8080);
}
/*@fin-local*/

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const R = window.REGLES;
let GAME = 'memory', ALL = null, SORT = 'score';

function showErr(m){ $('#err').textContent = m; $('#err').style.display = 'block'; }

$('#login').addEventListener('submit', async e => {
  e.preventDefault(); $('#err').style.display = 'none';
  try { await signInWithEmailAndPassword(auth, $('#email').value.trim(), $('#pass').value); }
  catch (ex) { showErr(/invalid|wrong|user-not-found/.test(ex.code || '') ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible : ' + (ex.code || ex.message)); }
});
window.logout = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (!user) {
    ALL = null; $('#login').style.display = ''; $('#dash').style.display = 'none'; $('#logout').style.display = 'none'; $('#who').textContent = '';
    return;
  }
  const isAdmin = (await getDoc(doc(db, 'admins', user.uid)).catch(() => null))?.exists();
  if (!isAdmin) {
    showErr(`Ce compte n'est pas administrateur. Ajoutez son identifiant (UID : ${user.uid}) dans la collection « admins » de Firestore.`);
    await signOut(auth); return;
  }
  $('#who').textContent = user.email;
  $('#login').style.display = 'none'; $('#dash').style.display = ''; $('#logout').style.display = '';
  load();
});

// Charge tous les joueurs et toutes les parties, puis calcule les classements
window.load = async () => {
  $('#body').innerHTML = '<div class="empty">Chargement…</div>';
  try {
    const [ps, gs, ts] = await Promise.all([getDocs(collection(db, 'players')), getDocs(collection(db, 'plays')), getDocs(collection(db, 'tirages'))]);
    DRAW.wins = []; ts.forEach(d => { const t = d.data(); DRAW.wins.push({ ...t, id: d.id, at: t.at?.toMillis() || Date.now() }); });
    DRAW.wins.sort((a, b) => a.at - b.at); renderWins();
    const players = {}; ps.forEach(d => players[d.id] = d.data());
    const now = Date.now(), byGame = { memory: [], puzzle: [], roue: [] };
    gs.forEach(d => {
      const p = d.data();
      if (!byGame[p.game]) return;
      const r = R.playResult(p.game, { ...p, startedAt: p.startedAt?.toMillis(), finishedAt: p.finishedAt?.toMillis() }, now);
      if (!r.finished) return;   // partie en cours
      const pl = players[p.numero] || {};
      byGame[p.game].push({ ...r, nom: pl.nom || '?', numero: p.numero, adresse: pl.adresse || '', gagne: r.won,
        temps: R.chrono(r.elapsedMs), coups: r.moves });
    });
    for (const g of ['memory', 'puzzle']) byGame[g].sort(R.ranking).forEach((r, i) => r.rang = i + 1);
    byGame.roue.sort((a, b) => a.date - b.date).forEach((r, i) => r.rang = i + 1);   // n° = ordre des tours
    ALL = { players: Object.keys(players).length, byGame,
      list: Object.entries(players).map(([numero, p]) => ({ nom: p.nom, numero, adresse: p.adresse })) };
    render(); drawPool();
  } catch (ex) {
    console.error(ex);
    $('#body').innerHTML = `<div class="empty">Lecture impossible (${esc(ex.code || ex.message)}).</div>`;
  }
};

window.setGame = g => {
  GAME = g; document.querySelectorAll('[data-g]').forEach(b => b.classList.toggle('on', b.dataset.g === g));
  $('#list').style.display = g === 'tirage' ? 'none' : '';
  $('#draw').style.display = g === 'tirage' ? '' : 'none';
  $('#sort').style.display = g === 'roue' ? 'none' : '';
  $('.kpis').style.display = g === 'tirage' ? 'none' : '';
  if (g === 'tirage') { DRAW.roue || (DRAW.roue = new Roue($('#drawCv'))); drawPool(); }
  render();
};

// Tri : le rang affiché reste le classement officiel (points, puis chrono, puis heure de fin)
const SORTS = {
  score:      R.ranking,
  temps:      (a, b) => (b.gagne - a.gagne) || a.elapsedMs - b.elapsedMs || b.score - a.score || a.date - b.date, // gagnants d'abord, du plus rapide au plus lent
  'date-desc':(a, b) => b.date - a.date,
  'date-asc': (a, b) => a.date - b.date,
};
window.setSort = k => {
  // un clic sur l'en-tête Date inverse l'ordre si on trie déjà par date
  if (k === 'date') k = SORT === 'date-desc' ? 'date-asc' : 'date-desc';
  SORT = k; $('#sort').value = k; render();
};
const th = (label, key, cls = '') => {
  const on = SORT === key || (key === 'date' && SORT.startsWith('date'));
  const arrow = !on ? '' : key === 'score' ? '↓' : key === 'temps' ? '↑' : SORT === 'date-desc' ? '↓' : '↑';
  return `<th class="s ${cls} ${on ? 'on' : ''}" onclick="setSort('${key}')" title="Trier">${label}<i>${arrow}</i></th>`;
};
const fmtDate = t => new Date(t).toLocaleString('fr-FR', { day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit' });

const fmt = n => n.replace(/(\d{2})(?=\d)/g, '$1 ');
const KPI = {
  jeu:  ['Parties jouées', 'Gagnées à temps', 'Meilleur score'],
  roue: ['Tours de roue', 'Lots gagnés', 'Perdus'],
};

window.render = () => {
  if (!ALL) return;
  const roue = GAME === 'roue', all = ALL.byGame[GAME === 'tirage' ? 'memory' : GAME];
  const [l1, l2, l3] = roue ? KPI.roue : KPI.jeu;
  $('#l-par').textContent = l1; $('#l-win').textContent = l2; $('#l-top').textContent = l3;
  $('#k-ins').textContent = ALL.players;
  $('#k-par').textContent = all.length;
  $('#k-win').textContent = all.filter(x => x.gagne).length;
  $('#k-top').textContent = roue ? all.filter(x => !x.gagne).length : all[0] ? all[0].score : '–';
  if (GAME === 'tirage') return;
  const q = $('#q').value.trim().toLowerCase().replace(/\s/g, '');
  const rows = all.filter(r => !q || r.nom.toLowerCase().replace(/\s/g, '').includes(q) || r.numero.includes(q));
  if (!rows.length) { $('#body').innerHTML = `<div class="empty">${all.length ? 'Aucun résultat.' : roue ? 'Personne n\'a encore tourné la roue.' : 'Aucune partie jouée pour le moment.'}</div>`; return; }
  if (roue) return renderRoue(rows);
  rows.sort(SORTS[SORT]);
  $('#body').innerHTML = `<table><thead><tr><th>Rang</th><th>Nom et prénom</th><th>Numéro</th><th>Adresse</th><th>Résultat</th>${th('Chrono', 'temps', 'num')}<th class="num">Coups</th>${th('Points', 'score', 'num')}${th('Date et heure', 'date')}</tr></thead><tbody>${
    rows.map(r => `<tr class="r${r.rang}">
      <td class="c-rk"><span class="rk">${r.rang}</span></td>
      <td class="c-nom"><b>${esc(r.nom)}</b></td>
      <td class="c-num">+223 ${esc(fmt(r.numero))}</td>
      <td class="c-adr">${esc(r.adresse)}</td>
      <td class="c-res">${r.gagne ? '<span class="tag ok">Gagné</span>' : `<span class="tag ko">${r.abandoned ? 'Abandon' : 'Temps écoulé'}</span>`}</td>
      <td class="num c-chr" data-l="Chrono">${r.temps.toLocaleString('fr-FR', { minimumFractionDigits: 1 })} s</td>
      <td class="num c-cps" data-l="Coups">${r.coups}</td>
      <td class="num pts c-pts">${r.score}<small> pts</small></td>
      <td class="muted c-date" data-l="Le">${fmtDate(r.date)}</td></tr>`).join('')
  }</tbody></table>`;
};

// Roue des cadeaux : plus récent d'abord ; n° = ordre du tour
function renderRoue(rows){
  rows.sort((a, b) => b.date - a.date);
  $('#body').innerHTML = `<table><thead><tr><th>N°</th><th>Nom et prénom</th><th>Numéro</th><th>Adresse</th><th>Lot</th><th>Date et heure</th></tr></thead><tbody>${
    rows.map(r => `<tr>
      <td class="c-rk"><span class="rk">${r.rang}</span></td>
      <td class="c-nom"><b>${esc(r.nom)}</b></td>
      <td class="c-num">+223 ${esc(fmt(r.numero))}</td>
      <td class="c-adr">${esc(r.adresse)}</td>
      <td class="c-res">${r.gagne ? `<span class="tag lot">${esc(r.lot)}</span>` : '<span class="tag ko">Perdu</span>'}</td>
      <td class="muted c-date" data-l="Le">${fmtDate(r.date)}</td></tr>`).join('')
  }</tbody></table>`;
}

// ---------- Tirage au sort ----------
// Tirage avec le générateur aléatoire sécurisé du navigateur (crypto), puis la roue s'arrête sur le gagnant.
// Les gagnants tirés sont enregistrés dans Firestore (collection « tirages », réservée aux administrateurs).
const DRAW = { roue: null, pool: [], wins: [] };
const POOLS = {
  all:            () => ALL.list,
  'win-memory':   () => ALL.byGame.memory.filter(r => r.gagne),
  'win-puzzle':   () => ALL.byGame.puzzle.filter(r => r.gagne),
  'top10-memory': () => ALL.byGame.memory.filter(r => r.gagne).slice(0, 10),
  'top10-puzzle': () => ALL.byGame.puzzle.filter(r => r.gagne).slice(0, 10),
  'win-roue':     () => ALL.byGame.roue.filter(r => r.gagne),
};
window.drawPool = () => {
  if (!ALL || !DRAW.roue) return;
  const deja = new Set($('#dremove').checked ? DRAW.wins.map(w => w.numero) : []);   // déjà tirés : retirés de la roue
  DRAW.pool = POOLS[$('#pool').value]().filter(p => !deja.has(p.numero));
  DRAW.roue.setItems(DRAW.pool.map(p => p.nom));
  $('#dcount').innerHTML = `<b>${DRAW.pool.length}</b> participant${DRAW.pool.length > 1 ? 's' : ''} sur la roue`;
  $('#drawBtn').disabled = DRAW.pool.length < 1;
};
const randInt = n => { const a = new Uint32Array(1); let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= Math.floor(4294967296 / n) * n); return x % n; };
window.drawSpin = async () => {
  if (DRAW.roue.spinning || !DRAW.pool.length) return;
  $('#drawBtn').disabled = true; $('#pool').disabled = true;
  const i = randInt(DRAW.pool.length), w = DRAW.pool[i];
  await DRAW.roue.spinTo(i, 6500);
  const win = { nom: w.nom, numero: w.numero, adresse: w.adresse || '', liste: $('#pool').selectedOptions[0].textContent };
  let saved = true;
  try { const ref = await addDoc(collection(db, 'tirages'), { ...win, at: serverTimestamp(), par: auth.currentUser?.email || '' }); win.id = ref.id; }
  catch (ex) { console.error(ex); saved = false; }
  DRAW.wins.push({ ...win, at: Date.now() });
  $('#dbox').innerHTML = `<small>Gagnant du tirage n°${DRAW.wins.length}</small><h2>${esc(w.nom)}</h2>
    <p>+223 ${esc(fmt(w.numero))}${w.adresse ? ' · ' + esc(w.adresse) : ''}</p>${saved ? '' : '<p style="color:#ff6b6b;margin-top:10px"><b>Attention : non enregistré</b> (connexion ?). Notez ce gagnant.</p>'}<p class="muted" style="margin-top:14px">Touchez pour fermer</p>`;
  $('#dmodal').classList.add('on');
  renderWins();
  $('#pool').disabled = false;
  setTimeout(drawPool, 800);
};
function renderWins(){
  $('#dwin').innerHTML = DRAW.wins.length
    ? DRAW.wins.map((x, i) => `<li><b>${esc(x.nom)}</b> — +223 ${esc(fmt(x.numero))}${x.id ? `<button class="dx" title="Annuler ce tirage" onclick="drawCancel(${i})">✕</button>` : ''}<span>${esc(x.liste)} · ${fmtDate(x.at)}</span></li>`).join('')
    : '<li class="muted">Aucun tirage pour le moment.</li>';
}
// Annuler un tirage (ex. gagnant injoignable) : il est retiré de l'historique et peut être retiré à nouveau
window.drawCancel = async i => {
  const w = DRAW.wins[i];
  if (!w || !confirm(`Annuler le tirage de ${w.nom} ? Il sera retiré de la liste des gagnants.`)) return;
  try { await deleteDoc(doc(db, 'tirages', w.id)); DRAW.wins.splice(i, 1); renderWins(); drawPool(); }
  catch (ex) { alert('Suppression impossible : ' + (ex.code || ex.message)); }
};
// Export Excel (CSV) des gagnants tirés
window.exportWins = () => {
  const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['N°', 'Nom et prénom', 'Numéro', 'Adresse', 'Liste', 'Date et heure'].map(c).join(';'),
    ...DRAW.wins.map((w, i) => [i + 1, w.nom, w.numero, w.adresse, w.liste, fmtDate(w.at)].map(c).join(';'))];
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'gagnants-tirage-orange-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
// ---------- Vider la base (inscriptions + parties, et en option les gagnants des tirages) ----------
const RC = { players: 0, plays: 0 };
window.$r = () => { $('#rgo').disabled = $('#rconf').value.trim().toUpperCase() !== 'VIDER'; };
window.openReset = async () => {
  $('#rconf').value = ''; $('#rtir').checked = false; $('#rerr').style.display = 'none'; $r();
  $('#rcount').textContent = 'Comptage…'; $('#rmodal').classList.add('on');
  try {
    const [ps, gs] = await Promise.all([getDocs(collection(db, 'players')), getDocs(collection(db, 'plays'))]);
    RC.players = ps.size; RC.plays = gs.size;
    $('#rcount').textContent = `${ps.size} inscription${ps.size > 1 ? 's' : ''} et ${gs.size} partie${gs.size > 1 ? 's' : ''} seront supprimées.`;
  } catch { $('#rcount').textContent = ''; }
  $('#rtirn').textContent = DRAW.wins.length;
  $('#rconf').focus();
};
window.closeReset = () => $('#rmodal').classList.remove('on');
async function wipe(name){
  const snap = await getDocs(collection(db, name)); let n = 0;
  for (let i = 0; i < snap.docs.length; i += 400) {   // par lots (limite Firestore : 500 opérations)
    const b = writeBatch(db); snap.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); n += Math.min(400, snap.docs.length - i);
  }
  return n;
}
window.doReset = async () => {
  if ($('#rconf').value.trim().toUpperCase() !== 'VIDER') return;
  $('#rgo').disabled = true; $('#rgo').textContent = 'Suppression…';
  try {
    const out = [`${await wipe('plays')} partie(s)`, `${await wipe('players')} inscription(s)`];
    if ($('#rtir').checked) { out.push(`${await wipe('tirages')} gagnant(s) de tirage`); DRAW.wins = []; renderWins(); }
    closeReset(); await load();
    $('#dbox').innerHTML = `<small>Base vidée</small><h2>Terminé</h2><p>Supprimé : ${out.join(', ')}.</p><p class="muted" style="margin-top:14px">Touchez pour fermer</p>`;
    $('#dmodal').classList.add('on');
  } catch (ex) {
    console.error(ex);
    $('#rerr').textContent = 'Suppression impossible : ' + (ex.code || ex.message); $('#rerr').style.display = 'block';
  } finally { $('#rgo').textContent = 'Vider définitivement'; $r(); }
};

window.drawFull = () => {
  const el = $('#draw');
  if (document.fullscreenElement) document.exitFullscreen();
  else if (el.requestFullscreen) el.requestFullscreen().then(() => DRAW.roue.resize()).catch(() => {});
};
document.addEventListener('fullscreenchange', () => {
  // la fenêtre du gagnant doit rester visible en plein écran
  const m = $('#dmodal'); (document.fullscreenElement || document.body).appendChild(m);
  setTimeout(() => DRAW.roue && DRAW.roue.resize(), 50);
});

// Export Excel (CSV) des trois jeux (classement officiel ; roue dans l'ordre des tours)
window.exportCsv = () => {
  if (!ALL) return;
  const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['Jeu', 'Rang', 'Nom et prénom', 'Numéro', 'Adresse', 'Points', 'Gagné', 'Chrono (s)', 'Coups', 'Lot', 'Date'].map(c).join(';')];
  for (const g of Object.keys(GAMES))
    for (const r of ALL.byGame[g])
      lines.push(g === 'roue'
        ? [GAMES[g].label, r.rang, r.nom, r.numero, r.adresse, '', r.gagne ? 'Oui' : 'Non', '', '', r.lot, fmtDate(r.date)].map(c).join(';')
        : [GAMES[g].label, r.rang, r.nom, r.numero, r.adresse, r.score, r.gagne ? 'Oui' : 'Non',
           r.temps.toFixed(1).replace('.', ','), r.coups, '', fmtDate(r.date)].map(c).join(';'));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'classement-jeux-orange-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
