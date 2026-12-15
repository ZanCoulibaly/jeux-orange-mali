// Pages de jeux : navigation, inscription, chrono, Memory Cards et Puzzle Image.
// Les données passent par window.DATA (js/data.js) ; les règles et points par js/regles.js.

const $ = s => document.querySelector(s);
// window.DATA (js/data.js, Firebase) est chargé en module : on attend qu'il soit prêt
const dataReady = new Promise(r => window.DATA ? r() : addEventListener('data-ready', r, { once: true }));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const SINGLE = window.SINGLE || null;   // 'memory', 'puzzle' ou 'roue' quand on arrive par le lien d'un jeu
let CFG = null, ME = null, PLAYED = {}, pendingGame = null;
const G = { game:null, token:null, timer:null, left:0, moves:0, over:false };

// ---------- Navigation ----------
function go(v){
  if (G.token && !G.over && v !== 'game' && !confirm('Quitter la partie ? Votre participation sera perdue.')) return;
  if (G.token && !G.over && v !== 'game') endGame(false);
  document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === 'v-' + v));
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === v));
  if (v === 'home') renderHome();
  scrollTo(0, 0);
}

function renderWho(){
  $('#who').innerHTML = ME
    ? `<span class="uico" title="${esc(ME.nom)}" aria-label="${esc(ME.nom)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.2" fill="currentColor"/><path d="M3.5 21a8.5 8.5 0 0 1 17 0z" fill="currentColor"/></svg></span>`
      + `<span class="wnum">${esc(ME.numero.replace(/(\d{2})(?=\d)/g, '$1 '))}</span><button onclick="logout()">Déconnexion</button>`
    : '';
}
function logout(){ localStorage.removeItem('om_me'); ME = null; PLAYED = {}; renderWho(); go('home'); }

function renderHome(){
  for (const g of ['memory','puzzle','roue']) {
    const p = PLAYED[g], el = $('#act-' + g);
    if (!el) continue;   // sur le lien d'un seul jeu, la carte de l'autre jeu est retirée
    if (g === 'roue' && p) el.innerHTML = `<div class="done">Déjà tourné — <span>${esc(p.lot || '')}</span></div>`;
    else if (p && p.finished) el.innerHTML = `<div class="done">Déjà joué — <span>${p.score} pts</span> ${p.won ? '' : '(temps écoulé)'}</div>`;
    else if (p) el.innerHTML = `<div class="done">Participation utilisée (partie interrompue)</div>`;
    else el.innerHTML = `<button class="btn" onclick="play('${g}')">${g === 'roue' ? 'Tourner la roue' : 'Jouer maintenant'}</button>`;
    // Page d'accueil générale : afficher le lien à partager de chaque jeu
    if (!SINGLE && window.LINKS) el.innerHTML += `<div class="glink">Lien à partager : <a href="${LINKS[g]}">${location.origin}${LINKS[g]}</a></div>`;
  }
}

// ---------- Inscription ----------
$('#regForm').addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('#regErr'); err.classList.remove('on');
  try {
    const r = await DATA.register({ nom: $('#f-nom').value, numero: $('#f-num').value, adresse: $('#f-adr').value });
    ME = r.player; PLAYED = r.played; localStorage.setItem('om_me', JSON.stringify(ME)); renderWho();
    if (pendingGame && !PLAYED[pendingGame]) { const g = pendingGame; pendingGame = null; play(g); }
    else go('home');
  } catch (ex) { err.textContent = ex.message; err.classList.add('on'); }
});

function play(game){
  if (!ME) { pendingGame = game; return go('register'); }
  if (PLAYED[game]) return go('home');
  if (game === 'roue') return playRoue();
  G.game = game; G.token = null; G.over = false;
  const g = CFG.games[game];
  const rules = game === 'memory'
    ? [`Retrouvez les <b>${g.pairs} paires</b> de cartes.`, `Vous avez <b>${g.duration} secondes</b>.`, 'Points : 1000 + 10 par seconde restante, −10 par coup en trop.', 'Si le chrono se termine avant la fin : 0 point.']
    : ['Touchez deux pièces pour les <b>échanger</b> (ou glissez-déposez).', `Reconstituez l’image en <b>${g.duration} secondes</b>.`, 'Points : 1000 + 10 par seconde restante, −3 par échange.', 'Si le chrono se termine avant la fin : 0 point.'];
  $('#gameIntro').style.display = '';
  $('#gameArea').style.display = 'none';
  $('#gameIntro').innerHTML = `<h2>${g.label}</h2><ul>${rules.map(r => `<li>${r}</li>`).join('')}</ul>
    <div class="warn">⚠ Une seule participation : dès que vous cliquez sur « Commencer », votre essai est utilisé.</div>
    <button class="btn" id="startBtn">Commencer</button> <button class="btn ghost" onclick="go('home')">Retour</button>`;
  $('#startBtn').onclick = startGame;
  go('game');
}

async function startGame(){
  $('#startBtn').disabled = true;
  try {
    const r = await DATA.start(ME.numero, G.game);
    G.token = r.token; G.left = r.duration; G.duration = r.duration; G.moves = 0; G.over = false;
    PLAYED[G.game] = { finished:false };
  } catch (ex) {
    alert(ex.message);
    if (/déjà joué/.test(ex.message)) { try { PLAYED = await DATA.status(ME.numero); } catch {} return go('home'); }
    $('#startBtn').disabled = false; return;
  }
  $('#gameIntro').style.display = 'none';
  $('#gameArea').style.display = '';
  $('#gTitle').textContent = CFG.games[G.game].label;
  $('#gMoves').textContent = 0;
  G.game === 'memory' ? initMemory() : initPuzzle();
  tick();
  G.timer = setInterval(() => { G.left--; tick(); if (G.left <= 0) endGame(false); }, 1000);
}
function tick(){
  $('#gTime').textContent = Math.max(0, G.left) + 's';
  $('#gBar').style.width = (Math.max(0, G.left) / G.duration * 100) + '%';
  $('#gTimeBox').classList.toggle('low', G.left <= 10);
}
function addMove(){ G.moves++; $('#gMoves').textContent = G.moves; }

async function endGame(won){
  if (G.over) return; G.over = true; clearInterval(G.timer);
  let r;
  try { r = await DATA.finish(G.token, won, G.moves); }
  catch (ex) { r = { won:false, score:0, error: ex.message }; }
  PLAYED[G.game] = { finished:true, score:r.score, won:r.won };
  const gameName = G.game; G.token = null;
  $('#mbox').innerHTML = r.won
    ? `<h2>Bravo ${esc(ME.nom.split(' ')[0])} !</h2><div class="pts">${r.score}</div><p>points gagnés en ${r.elapsed} s et ${G.moves} coups.<br>Votre score est enregistré. Les gagnants seront contactés par Orange Mali.</p>`
    : `<h2>Temps écoulé</h2><div class="pts" style="color:var(--g4)">0</div><p>${r.error ? esc(r.error) : 'Le chrono s’est terminé avant la fin du jeu. Merci pour votre participation !'}</p>`;
  const label = CFG.games[gameName].label;
  $('#mbox').innerHTML += shareBlock(gameName, r.won
    ? `J'ai marqué ${r.score} points au jeu ${label} d'Orange Mali en ${r.elapsed} s ! Fais mieux que moi :`
    : `Je viens de jouer au jeu ${label} d'Orange Mali. À ton tour de battre le chrono :`)
    + `<div class="acts"><button class="btn ghost" onclick="closeModal('home')">Accueil</button></div>`;
  setTimeout(() => $('#modal').classList.add('on'), won ? 500 : 100);
}
function closeModal(v){ $('#modal').classList.remove('on'); go(v); }

// ---------- Partage du résultat : Facebook, X, WhatsApp ----------
const SHARE_ICONS = {
  fb: '<path fill="#fff" d="M13.6 21.5v-7.7h2.6l.4-3h-3V8.9c0-.9.2-1.5 1.5-1.5h1.6V4.7c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6v7.7z"/>',
  x: '<path fill="#fff" d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/>',
  wa: '<path fill="#fff" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
};
function shareBlock(game, text){
  const url = window.SHARE_URL || (window.LINKS ? location.origin + LINKS[game] : location.href);
  const t = encodeURIComponent(text), u = encodeURIComponent(url);
  const links = [
    ['fb', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['x', 'X', `https://twitter.com/intent/tweet?text=${t}&url=${u}`],
    ['wa', 'WhatsApp', `https://wa.me/?text=${encodeURIComponent(text + ' ' + url)}`],
  ];
  return `<div class="share"><small>Partagez votre résultat</small><div class="sicons">${links.map(([k, n, href]) =>
    `<a class="sico ${k}" href="${href}" target="_blank" rel="noopener" title="Partager sur ${n}" aria-label="Partager sur ${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${SHARE_ICONS[k]}</svg></a>`).join('')}</div></div>`;
}

// ---------- Roue des cadeaux ----------
// Le lot n'est pas choisi par la page : Firebase enregistre l'heure du tour, le lot en découle (REGLES.roueLot).
function playRoue(){
  const g = CFG.games.roue;
  $('#gameArea').style.display = 'none';
  $('#gameIntro').style.display = '';
  $('#gameIntro').innerHTML = `<div class="rw"><h2>${g.label}</h2>
    <canvas id="roueCv" aria-label="Roue des cadeaux"></canvas>
    <div class="warn">⚠ Un seul tour par numéro : le lot obtenu est définitif.</div>
    <button class="btn" id="spinBtn">Tourner la roue</button> <button class="btn ghost" id="spinBack" onclick="go('home')">Retour</button></div>`;
  go('game');
  const roue = new Roue($('#roueCv'));
  roue.setItems(g.segments.map(s => s.label));
  $('#spinBtn').onclick = async () => {
    $('#spinBtn').disabled = true; $('#spinBack').style.visibility = 'hidden';
    let r;
    try { r = await DATA.spin(ME.numero); }
    catch (ex) { alert(ex.message); $('#spinBtn').disabled = false; $('#spinBack').style.visibility = ''; return; }
    PLAYED.roue = r;
    await roue.spinTo(r.index, r.again ? 2500 : 5500);
    const prenom = esc(ME.nom.split(' ')[0]);
    $('#mbox').innerHTML = (r.again ? `<h2>Vous avez déjà tourné la roue</h2><p>Votre lot :</p><div class="lot">${esc(r.lot)}</div>` :
      r.won ? `<h2>Félicitations ${prenom} !</h2><p>Vous gagnez :</p><div class="lot">${esc(r.lot)}</div><p>Votre gain est enregistré. Orange Mali vous contactera au +223 ${esc(ME.numero)}.</p>`
            : `<h2>Pas de chance, ${prenom}</h2><div class="lot" style="color:var(--g4)">Perdu</div><p>Merci pour votre participation ! Tentez votre chance sur nos autres jeux.</p>`)
      + shareBlock('roue', r.won
        ? `J'ai gagné ${r.lot} à la Roue des cadeaux Orange Mali ! Tente ta chance toi aussi :`
        : `J'ai tourné la Roue des cadeaux Orange Mali. Tente ta chance toi aussi :`)
      + `<div class="acts"><button class="btn ghost" onclick="closeModal('home')">Accueil</button></div>`;
    setTimeout(() => $('#modal').classList.add('on'), 400);
  };
}

// ---------- Memory ----------
function initMemory(){
  const imgs = shuffle([...CFG.memoryImages]).slice(0, CFG.games.memory.pairs);
  const deck = shuffle([...imgs, ...imgs].map(src => ({ src, id: imgs.indexOf(src) })));
  // pas de préchargement : une image n'est téléchargée qu'au retournement de sa carte
  $('#gProgLbl').textContent = 'Paires'; $('#gProg').textContent = '0/' + imgs.length;
  const b = $('#board'); b.className = 'mgrid'; b.innerHTML = '';
  let open = [], lock = false, found = 0;
  deck.forEach(c => {
    const el = document.createElement('button');
    el.className = 'card';
    // Anti-triche : l'image n'est mise dans la page qu'au moment où la carte est retournée
    // (sinon l'inspecteur du navigateur montrerait toutes les paires dès le début).
    el.innerHTML = `<div class="in"><div class="b"><span>orange</span></div><div class="f"></div></div>`;
    const face = el.querySelector('.f');
    el.onclick = () => {
      if (lock || G.over || el.classList.contains('flip') || el.classList.contains('ok')) return;
      face.innerHTML = `<img src="${c.src}" alt="" draggable="false">`;
      el.classList.add('flip'); open.push({ el, c, face });
      if (open.length < 2) return;
      addMove();
      const [a, z] = open; open = [];
      if (a.c.id === z.c.id) {
        a.el.classList.add('ok'); z.el.classList.add('ok');
        found++; $('#gProg').textContent = found + '/' + imgs.length;
        if (found === imgs.length) endGame(true);
      } else {
        lock = true;
        setTimeout(() => {
          a.el.classList.remove('flip'); z.el.classList.remove('flip'); lock = false;
          setTimeout(() => { if (!a.el.classList.contains('flip')) a.face.innerHTML = ''; if (!z.el.classList.contains('flip')) z.face.innerHTML = ''; }, 450); // après l'animation
        }, 800);
      }
    };
    b.appendChild(el);
  });
}

// ---------- Puzzle ----------
function initPuzzle(){
  const N = CFG.games.puzzle.grid, src = CFG.puzzleImages[Math.floor(Math.random() * CFG.puzzleImages.length)];
  const b = $('#board'); b.className = '';
  b.innerHTML = `<div class="pwrap"><div class="pboard" id="pb"></div><div class="ref"><img src="${src}" alt="Modèle"><p>Modèle à reconstituer. Touchez une pièce puis une autre pour les échanger.</p></div></div>`;
  const pb = $('#pb');
  pb.style.gridTemplateColumns = `repeat(${N},1fr)`;
  let order; do { order = shuffle([...Array(N * N).keys()]); } while (order.filter((v, i) => v === i).length > 1); // au plus 1 pièce déjà en place
  let sel = null, dragFrom = null;
  const img = new Image();
  img.onload = () => { pb.style.aspectRatio = img.naturalWidth + '/' + img.naturalHeight; };
  img.src = src;
  const count = () => { const g = order.filter((v, i) => v === i).length; $('#gProg').textContent = g + '/' + N * N; return g; };
  $('#gProgLbl').textContent = 'Pièces';
  function render(){
    pb.innerHTML = '';
    order.forEach((piece, pos) => {
      const t = document.createElement('div');
      t.className = 'tile' + (piece === pos ? ' good' : '') + (sel === pos ? ' sel' : '');
      t.style.backgroundImage = `url("${src}")`;
      t.style.backgroundSize = `${N * 100}% ${N * 100}%`;
      t.style.backgroundPosition = `${(piece % N) / (N - 1) * 100}% ${Math.floor(piece / N) / (N - 1) * 100}%`;
      t.draggable = true;
      t.onclick = () => {
        if (G.over) return;
        if (sel === null) { sel = pos; return render(); }
        if (sel !== pos) swap(sel, pos);
        sel = null; render();
      };
      t.ondragstart = () => { dragFrom = pos; t.classList.add('drag'); };
      t.ondragend = () => t.classList.remove('drag');
      t.ondragover = e => e.preventDefault();
      t.ondrop = e => { e.preventDefault(); if (dragFrom !== null && dragFrom !== pos && !G.over) { swap(dragFrom, pos); sel = null; render(); } dragFrom = null; };
      pb.appendChild(t);
    });
  }
  function swap(a, z){
    [order[a], order[z]] = [order[z], order[a]]; addMove();
    if (count() === N * N) { render(); endGame(true); }
  }
  count(); render();
}

// ---------- Dissuasion : clic droit et raccourcis des outils de développement ----------
// Décourage les curieux ; la vraie protection reste les règles Firestore (chrono et participation vérifiés par Firebase).
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dragstart', e => { if (e.target.tagName === 'IMG') e.preventDefault(); });
document.addEventListener('keydown', e => {
  const k = e.key.toUpperCase(), ctrl = e.ctrlKey || e.metaKey;
  if (k === 'F12' || (ctrl && e.shiftKey && ['I', 'J', 'C'].includes(k)) || (ctrl && ['U', 'S'].includes(k))) {
    e.preventDefault(); e.stopPropagation();
  }
}, true);

// ---------- Démarrage ----------
window.addEventListener('beforeunload', e => { if (G.token && !G.over) { e.preventDefault(); e.returnValue = ''; } });

(async function init(){
  CFG = { games: GAMES, memoryImages: IMAGES.memory, puzzleImages: IMAGES.puzzle };
  $('#dur-memory').textContent = CFG.games.memory.duration + ' s';
  $('#dur-puzzle').textContent = CFG.games.puzzle.duration + ' s';
  $('#n-memory').textContent = CFG.games.memory.pairs;
  $('#n-puzzle').textContent = CFG.games.puzzle.grid ** 2;
  // illustration : cartes vues de dos (aucune image du jeu n'est chargée avant la partie)
  $('#thumb-memory').innerHTML += [0, 1, 2, 3].map(i => `<div class="mini" style="--r:${[-8, 4, -3, 7][i]}deg"><span>orange</span></div>`).join('');
  const vignette = (IMAGES.puzzleMini || CFG.puzzleImages)[0];   // vignette légère (600 px)
  if (vignette) $('#thumb-puzzle').style.backgroundImage = `url("${vignette}")`;
  $('#n-roue').textContent = CFG.games.roue.segments.length;
  const mini = new Roue($('#miniRoue')); mini.setItems(CFG.games.roue.segments.map(s => s.label));
  if (SINGLE) {
    for (const other of ['memory', 'puzzle', 'roue']) if (other !== SINGLE) $('#card-' + other).remove();
    $('#games').classList.add('single');
    $('#heroIntro').textContent = 'Un défi Orange Mali vous attend.';
    $('#card-' + SINGLE + ' .tag').textContent = CFG.games[SINGLE].label;
    if (SINGLE === 'roue') {
      $('#heroTitle').innerHTML = 'Tournez la roue et <em>gagnez des cadeaux Orange.</em>';
      $('#heroText').textContent = 'Inscrivez-vous avec votre numéro Orange Mali, tournez la roue et découvrez votre lot : bonus internet, crédit, SMS ou minutes d’appel.';
      $('#heroRules').innerHTML = '<b>1.</b> Inscription avec votre numéro Orange Mali<br><b>2.</b> Tournez la roue des cadeaux<br><b>3.</b> Le lot est tiré au hasard par le serveur<br><b>4.</b> <b>Un seul tour</b> par numéro';
    }
  }
  await dataReady;
  try { ME = JSON.parse(localStorage.getItem('om_me') || 'null'); } catch { ME = null; }
  if (ME) { try { PLAYED = await DATA.status(ME.numero); } catch { /* hors ligne : on réessaiera au clic */ } }
  renderWho(); go('home');
})();
