// Prépare le site à publier sur Firebase Hosting dans le dossier dist/ :
//  - une page par jeu (/memoire, /puzzle, /roue) avec son aperçu Facebook, plus l'accueil et /admin
//  - la liste des images des dossiers « jeu de memoire card » et « jeu Puzzle »
// Lancé automatiquement par « firebase deploy ». Manuellement : node build.js
const fs = require('fs');
const path = require('path');

const ROOT = __dirname, PUB = path.join(ROOT, 'public'), DIST = path.join(ROOT, 'dist');
const DIRS = { memory: 'jeu de memoire card', puzzle: 'jeu Puzzle' };

// Adresse publique du site (liens Facebook et aperçus) : SITE_URL, sinon l'adresse Firebase Hosting.
// Les adresses en .pages.dev (Cloudflare) sont introuvables sur certains réseaux mobiles au Mali : le site est servi
// par Firebase Hosting (site « dfacom » du projet, en .web.app), qui fonctionne en données mobiles.
const PUBLIC_URL = 'https://dfacom.web.app';
function siteUrl() {
  return (process.env.SITE_URL || PUBLIC_URL).replace(/\/$/, '');
}

const PAGES = {
  memory: {
    file: 'memoire.html', slug: '/memoire',
    title: 'Jeu Memory Cards – Orange Mali',
    desc: 'Retrouvez les paires des services Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-memoire.jpg',
  },
  puzzle: {
    file: 'puzzle.html', slug: '/puzzle',
    title: 'Jeu Puzzle Image – Orange Mali',
    desc: 'Reconstituez le visuel Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-puzzle.jpg',
  },
  roue: {
    file: 'roue.html', slug: '/roue',
    title: 'Roue des cadeaux – Orange Mali',
    desc: 'Tournez la roue Orange Mali et tentez de gagner un bonus internet, du crédit ou des SMS !',
    share: 'partage-roue.jpg',
  },
};

const listImages = dir => fs.readdirSync(path.join(ROOT, dir))
  .filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f))
  .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// 1. dossier dist/ propre, copie de public/
fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(PUB, DIST, { recursive: true });

// 2. images (noms d'URL sans espaces ni accents), optimisées pour le web si Python + Pillow sont installés :
//    icônes du memory en WebP 300 px ; visuels du puzzle en WebP 900 px (jeu) et 600 px (vignette d'accueil),
//    plus un JPEG 1200 px réservé à l'aperçu Facebook (Facebook ne lit pas bien le WebP). Originaux non modifiés.
const { execFileSync } = require('child_process');
const slugify = f => f.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, '-');
// clé -> [dossier source, taille max (px), format, qualité]
const OPTIM = {
  memory:     [DIRS.memory, '300', 'webp', '82'],
  puzzle:     [DIRS.puzzle, '900', 'webp', '75'],
  puzzleMini: [DIRS.puzzle, '600', 'webp', '68'],
  puzzleOg:   [DIRS.puzzle, '1200', 'jpeg', '80'],
};
const IMAGES = {};
for (const [game, [dir, ...opts]] of Object.entries(OPTIM)) {
  const out = path.join(DIST, 'assets', game);
  fs.mkdirSync(out, { recursive: true });
  const files = listImages(dir);
  let names;
  try {
    const bases = Object.fromEntries(files.map(f => [f, slugify(f).replace(/\.[^.]+$/, '')]));
    names = JSON.parse(execFileSync(process.env.PYTHON || 'python',
      [path.join(ROOT, 'outils', 'optimiser_images.py'), path.join(ROOT, dir), out, ...opts],
      { input: JSON.stringify(bases), stdio: ['pipe', 'pipe', 'pipe'] }).toString());
  } catch {
    console.warn(`(images ${game} copiées sans optimisation : Python + Pillow introuvables)`);
    names = Object.fromEntries(files.map(f => { fs.copyFileSync(path.join(ROOT, dir, f), path.join(out, slugify(f))); return [f, slugify(f)]; }));
  }
  IMAGES[game] = files.map(f => `/assets/${game}/${names[f]}`);
}
fs.copyFileSync(path.join(ROOT, 'logo orange mali.jpg'), path.join(DIST, 'logo.jpg'));
const { puzzleOg, ...PAGE_IMAGES } = IMAGES;   // l'image Facebook n'est pas utilisée par les pages
fs.writeFileSync(path.join(DIST, 'js', 'config.js'), `// Généré par build.js\nwindow.IMAGES = ${JSON.stringify(PAGE_IMAGES, null, 2)};\n`);

// Configuration Firebase : lue dans firebase.config.json (hors de GitHub, voir firebase.config.exemple.json)
// et écrite codée dans le site publié (aucune clé lisible en clair dans le code).
const FB_FILE = path.join(ROOT, 'firebase.config.json');
if (!fs.existsSync(FB_FILE)) { console.error('firebase.config.json manquant : copiez firebase.config.exemple.json et remplissez-le (console Firebase > Paramètres du projet > Vos applications).'); process.exit(1); }
const fbCode = Buffer.from(JSON.stringify(JSON.parse(fs.readFileSync(FB_FILE, 'utf8')))).toString('base64').split('').reverse().join('');
fs.writeFileSync(path.join(DIST, 'js', 'firebase-config.js'),
  `window.FIREBASE_CONFIG=JSON.parse(atob(${JSON.stringify(fbCode)}.split("").reverse().join("")));`);

// 3. pages
const base = siteUrl();
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)/.test(base);
const template = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
const LINKS = Object.fromEntries(Object.entries(PAGES).map(([g, p]) => [g, p.slug]));

fs.writeFileSync(path.join(DIST, 'index.html'),
  template.replace('<!--OG-->', `<script>window.SINGLE=null;window.LINKS=${JSON.stringify(LINKS)};</script>`));

for (const [game, pg] of Object.entries(PAGES)) {
  let img = '/logo.jpg';
  if (fs.existsSync(path.join(ROOT, pg.share))) { fs.copyFileSync(path.join(ROOT, pg.share), path.join(DIST, pg.share)); img = '/' + pg.share; }
  else if (game === 'puzzle' && IMAGES.puzzleOg[0]) img = IMAGES.puzzleOg[0];
  const tags = `<meta property="og:type" content="website">
<meta property="og:site_name" content="Orange Mali">
<meta property="og:title" content="${attr(pg.title)}">
<meta property="og:description" content="${attr(pg.desc)}">
<meta property="og:url" content="${attr(base + pg.slug)}">
<meta property="og:image" content="${attr(base + img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="${attr(pg.desc)}">
<script>window.SINGLE=${JSON.stringify(game)};window.SHARE_URL=${JSON.stringify(base + pg.slug)};</script>`;
  fs.writeFileSync(path.join(DIST, pg.file),
    template.replace(/<title>.*?<\/title>/, `<title>${attr(pg.title)}</title>`).replace('<!--OG-->', tags));
}

// 4. Protection : code compressé (sans commentaires) et fichiers renommés avec des noms illisibles.
//    /js/jeux.js -> /s/<empreinte>.js, /css/jeux.css -> /s/<empreinte>.css, images -> /i/<empreinte>.<ext>
//    Les dossiers js/, css/ et assets/ n'existent plus dans la version publiée.
const crypto = require('crypto');
let esbuild = null;
try { esbuild = require('esbuild'); } catch { console.warn('(esbuild absent : code non compressé, lancez « npm install »)'); }
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
const RENAMED = {};   // ancien chemin -> nouveau chemin
const replaceAll = (text) => Object.entries(RENAMED).reduce((t, [a, b]) => t.split(a).join(b), text);
fs.mkdirSync(path.join(DIST, 's')); fs.mkdirSync(path.join(DIST, 'i'));

// 4a. images (et logo, aperçus Facebook)
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const images = [...walk(path.join(DIST, 'assets')), path.join(DIST, 'logo.jpg'),
  ...Object.values(PAGES).map(p => path.join(DIST, p.share)).filter(f => fs.existsSync(f))];
for (const f of images) {
  const buf = fs.readFileSync(f), ext = path.extname(f).toLowerCase();
  const to = `/i/${hash(buf)}${ext}`;
  fs.writeFileSync(path.join(DIST, to), buf);
  RENAMED['/' + path.relative(DIST, f).split(path.sep).join('/')] = to;
  fs.rmSync(f);
}
fs.rmSync(path.join(DIST, 'assets'), { recursive: true, force: true });

// 4b. CSS et JS : chemins d'images remplacés, compression, puis renommage
for (const dir of ['css', 'js']) {
  for (const f of fs.readdirSync(path.join(DIST, dir))) {
    const ext = path.extname(f);
    let code = replaceAll(fs.readFileSync(path.join(DIST, dir, f), 'utf8'));
    // site publié : le code de test local (connexion aux émulateurs) est retiré
    if (!LOCAL) code = code.replace(/\/\*@local\*\/[\s\S]*?\/\*@fin-local\*\//g, '');
    if (esbuild) code = esbuild.transformSync(code, { loader: ext === '.css' ? 'css' : 'js', minify: true, legalComments: 'none', charset: 'utf8' }).code;
    const to = `/s/${hash(code)}${ext}`;
    fs.writeFileSync(path.join(DIST, to), code);
    RENAMED[`/${dir}/${f}`] = to;
  }
  fs.rmSync(path.join(DIST, dir), { recursive: true });
}

// 4c. pages HTML : nouveaux chemins, sans commentaires ni indentation
for (const f of fs.readdirSync(DIST).filter(f => f.endsWith('.html'))) {
  const html = replaceAll(fs.readFileSync(path.join(DIST, f), 'utf8'))
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\n\s+/g, '\n').replace(/\n{2,}/g, '\n');
  fs.writeFileSync(path.join(DIST, f), html);
}

// 5. Cloudflare Pages : en-têtes (cache long des fichiers à empreinte, admin non indexée)
//    et redirection des anciens liens /jeu-xxx vers les liens courts
fs.writeFileSync(path.join(DIST, '_headers'), `/s/*
  Cache-Control: public, max-age=31536000, immutable
/i/*
  Cache-Control: public, max-age=31536000, immutable
/admin
  X-Robots-Tag: noindex, nofollow
`);
fs.writeFileSync(path.join(DIST, '_redirects'), `/jeu-memoire /memoire 301
/jeu-puzzle /puzzle 301
/jeu-roue /roue 301
`);

console.log(`Site prêt dans dist/ (adresse : ${base}) — ${Object.keys(RENAMED).length} fichiers renommés${esbuild ? ', code compressé' : ''}`);
for (const pg of Object.values(PAGES)) console.log(`  ${base}${pg.slug}`);
console.log(`  ${base}/admin`);
