// Page d'administration : connexion Firebase, classements, tri, recherche et export CSV.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, collection, getDocs, doc, getDoc }
  from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

const app = initializeApp(window.FIREBASE_CONFIG);
const auth = getAuth(app), db = getFirestore(app);
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, 8080);
}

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
    const [ps, gs] = await Promise.all([getDocs(collection(db, 'players')), getDocs(collection(db, 'plays'))]);
    const players = {}; ps.forEach(d => players[d.id] = d.data());
    const now = Date.now(), byGame = { memory: [], puzzle: [] };
    gs.forEach(d => {
      const p = d.data();
      if (!byGame[p.game]) return;
      const r = R.playResult(p.game, { ...p, startedAt: p.startedAt?.toMillis(), finishedAt: p.finishedAt?.toMillis() }, now);
      if (!r.finished) return;   // partie en cours
      const pl = players[p.numero] || {};
      byGame[p.game].push({ ...r, nom: pl.nom || '?', numero: p.numero, adresse: pl.adresse || '', gagne: r.won,
        temps: R.chrono(r.elapsedMs), coups: r.moves });
    });
    for (const g in byGame) byGame[g].sort(R.ranking).forEach((r, i) => r.rang = i + 1);
    ALL = { players: Object.keys(players).length, byGame };
    render();
  } catch (ex) {
    console.error(ex);
    $('#body').innerHTML = `<div class="empty">Lecture impossible (${esc(ex.code || ex.message)}).</div>`;
  }
};

window.setGame = g => { GAME = g; document.querySelectorAll('[data-g]').forEach(b => b.classList.toggle('on', b.dataset.g === g)); render(); };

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

window.render = () => {
  if (!ALL) return;
  const all = ALL.byGame[GAME];
  $('#k-ins').textContent = ALL.players;
  $('#k-par').textContent = all.length;
  $('#k-win').textContent = all.filter(x => x.gagne).length;
  $('#k-top').textContent = all[0] ? all[0].score : '–';
  const q = $('#q').value.trim().toLowerCase().replace(/\s/g, '');
  const rows = all.filter(r => !q || r.nom.toLowerCase().replace(/\s/g, '').includes(q) || r.numero.includes(q));
  if (!rows.length) { $('#body').innerHTML = `<div class="empty">${all.length ? 'Aucun résultat.' : 'Aucune partie jouée pour le moment.'}</div>`; return; }
  rows.sort(SORTS[SORT]);
  const fmt = n => n.replace(/(\d{2})(?=\d)/g, '$1 ');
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

// Export Excel (CSV) des deux jeux, dans l'ordre officiel
window.exportCsv = () => {
  if (!ALL) return;
  const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['Jeu', 'Rang', 'Nom et prénom', 'Numéro', 'Adresse', 'Points', 'Gagné', 'Chrono (s)', 'Coups', 'Date'].map(c).join(';')];
  for (const g of Object.keys(GAMES))
    for (const r of ALL.byGame[g])
      lines.push([GAMES[g].label, r.rang, r.nom, r.numero, r.adresse, r.score, r.gagne ? 'Oui' : 'Non',
        r.temps.toFixed(1).replace('.', ','), r.coups, fmtDate(r.date)].map(c).join(';'));
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = 'classement-jeux-orange-' + new Date().toISOString().slice(0, 10) + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
