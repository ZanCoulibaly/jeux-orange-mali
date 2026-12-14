// Prépare le site à publier sur Firebase Hosting dans le dossier dist/ :
//  - une page par jeu (/jeu-memoire, /jeu-puzzle) avec son aperçu Facebook, plus l'accueil et /admin
//  - la liste des images des dossiers « jeu de memoire card » et « jeu Puzzle »
// Lancé automatiquement par « firebase deploy ». Manuellement : node build.js
const fs = require('fs');
const path = require('path');

const ROOT = __dirname, PUB = path.join(ROOT, 'public'), DIST = path.join(ROOT, 'dist');
const DIRS = { memory: 'jeu de memoire card', puzzle: 'jeu Puzzle' };

// Adresse publique du site (pour les aperçus Facebook) : SITE_URL, sinon https://<projet>.web.app
function siteUrl() {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  try {
    const id = JSON.parse(fs.readFileSync(path.join(ROOT, '.firebaserc'), 'utf8')).projects.default;
    if (id && !id.startsWith('demo-')) return `https://${id}.web.app`;
  } catch {}
  return 'http://localhost:5000';
}

const PAGES = {
  memory: {
    file: 'jeu-memoire.html', slug: '/jeu-memoire',
    title: 'Jeu Memory Cards – Orange Mali',
    desc: 'Retrouvez les paires des services Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-memoire.jpg',
  },
  puzzle: {
    file: 'jeu-puzzle.html', slug: '/jeu-puzzle',
    title: 'Jeu Puzzle Image – Orange Mali',
    desc: 'Reconstituez le visuel Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-puzzle.jpg',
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
//    icônes du memory en WebP 300 px, visuels du puzzle en JPEG 1200 px. Les originaux ne sont pas modifiés.
const { execFileSync } = require('child_process');
const slugify = f => f.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9.]+/g, '-');
const OPTIM = { memory: ['300', 'webp'], puzzle: ['1200', 'jpeg'] };
const IMAGES = {};
for (const [game, dir] of Object.entries(DIRS)) {
  const out = path.join(DIST, 'assets', game);
  fs.mkdirSync(out, { recursive: true });
  const files = listImages(dir);
  let names;
  try {
    const bases = Object.fromEntries(files.map(f => [f, slugify(f).replace(/\.[^.]+$/, '')]));
    names = JSON.parse(execFileSync(process.env.PYTHON || 'python',
      [path.join(ROOT, 'outils', 'optimiser_images.py'), path.join(ROOT, dir), out, ...OPTIM[game]],
      { input: JSON.stringify(bases), stdio: ['pipe', 'pipe', 'pipe'] }).toString());
  } catch {
    console.warn(`(images ${game} copiées sans optimisation : Python + Pillow introuvables)`);
    names = Object.fromEntries(files.map(f => { fs.copyFileSync(path.join(ROOT, dir, f), path.join(out, slugify(f))); return [f, slugify(f)]; }));
  }
  IMAGES[game] = files.map(f => `/assets/${game}/${names[f]}`);
}
fs.copyFileSync(path.join(ROOT, 'logo orange mali.jpg'), path.join(DIST, 'logo.jpg'));
fs.writeFileSync(path.join(DIST, 'js', 'config.js'), `// Généré par build.js\nwindow.IMAGES = ${JSON.stringify(IMAGES, null, 2)};\n`);

// 3. pages
const base = siteUrl();
const template = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
const LINKS = Object.fromEntries(Object.entries(PAGES).map(([g, p]) => [g, p.slug]));

fs.writeFileSync(path.join(DIST, 'index.html'),
  template.replace('<!--OG-->', `<script>window.SINGLE=null;window.LINKS=${JSON.stringify(LINKS)};</script>`));

for (const [game, pg] of Object.entries(PAGES)) {
  let img = '/logo.jpg';
  if (fs.existsSync(path.join(ROOT, pg.share))) { fs.copyFileSync(path.join(ROOT, pg.share), path.join(DIST, pg.share)); img = '/' + pg.share; }
  else if (game === 'puzzle' && IMAGES.puzzle[0]) img = IMAGES.puzzle[0];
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

console.log(`Site prêt dans dist/ (adresse : ${base})`);
for (const pg of Object.values(PAGES)) console.log(`  ${base}${pg.slug}`);
console.log(`  ${base}/admin`);
