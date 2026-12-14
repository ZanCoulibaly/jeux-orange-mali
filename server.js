// Jeux Orange Mali - serveur Node.js
// Lancer :  npm install  (une fois)  puis  node server.js   et ouvrir http://localhost:3000
// En ligne : définir DATABASE_URL (base PostgreSQL gratuite, ex. Neon) pour conserver les données.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { openStore } = require('./store');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DB_FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'db.json');
// Clé pour l'export CSV : http://localhost:3000/api/export?key=...
const ADMIN_KEY = process.env.ADMIN_KEY || 'orange-admin-2026';

// Préfixes Orange Mali (8 chiffres). À ajuster si nécessaire.
const ORANGE_REGEX = /^(7\d|8[2-4]|9[0-4])\d{6}$/;

const DIRS = {
  memory: path.join(ROOT, 'jeu de memoire card'),
  puzzle: path.join(ROOT, 'jeu Puzzle'),
};

const GAMES = {
  memory: { label: 'Memory Cards', duration: 60, pairs: 8 },   // 8 paires = 16 cartes (grille 4x4)
  puzzle: { label: 'Puzzle Image', duration: 60, grid: 3 },    // 3x3 = 9 pièces
};

// ---------- Données (voir store.js) ----------
let db = { players: {}, plays: [] };   // copie en mémoire, chargée au démarrage
let store = null;

function normalizeNumber(n) {
  let s = String(n || '').replace(/[\s.\-()]/g, '');
  if (s.startsWith('+223')) s = s.slice(4);
  else if (s.startsWith('00223')) s = s.slice(5);
  return s;
}
function listImages(dir) {
  try {
    return fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp|gif)$/i.test(f)).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
  } catch { return []; }
}
// Accès admin : clé dans l'en-tête X-Admin-Key (page /admin) ou ?key= (export direct)
function isAdmin(req, url) {
  const k = String(req.headers['x-admin-key'] || url.searchParams.get('key') || '');
  const a = Buffer.from(k), b = Buffer.from(ADMIN_KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Points ----------
const ms = p => p.elapsedMs ?? (p.elapsed ?? 0) * 1000;
const chrono = p => Math.round(ms(p) / 100) / 10;          // secondes, 1 décimale
const ranking = (a, b) => b.score - a.score || ms(a) - ms(b) || a.finishedAt - b.finishedAt;

function computeScore(game, won, elapsed, moves) {
  if (!won) return 0;
  const g = GAMES[game];
  const timeLeft = Math.max(0, g.duration - elapsed);
  if (game === 'memory') {
    const extra = Math.max(0, moves - g.pairs);           // coups au-delà du parfait
    return Math.max(100, Math.round(1000 + timeLeft * 10 - extra * 10));
  }
  return Math.max(100, Math.round(1000 + timeLeft * 10 - moves * 3));
}

// Parties abandonnées (page fermée) : comptées à 0 point une fois le chrono dépassé
async function finalizeExpired() {
  for (const p of db.plays) {
    const g = GAMES[p.game];
    if (!p.finishedAt && Date.now() - p.startedAt > (g.duration + 10) * 1000) {
      const upd = { ...p, finishedAt: p.startedAt + g.duration * 1000, won: false, score: 0, elapsed: g.duration, elapsedMs: g.duration * 1000 };
      await store.savePlay(upd);
      Object.assign(p, upd);
    }
  }
}

async function leaderboard(game) {
  await finalizeExpired();
  return db.plays
    .filter(p => p.game === game && p.finishedAt)
    .sort(ranking)
    .map((p, i) => {
      const pl = db.players[p.numero] || {};
      return {
        rang: i + 1, nom: pl.nom || '?', numero: p.numero, adresse: pl.adresse || '',
        score: p.score, gagne: p.won, temps: chrono(p), coups: p.moves, date: p.finishedAt,
      };
    });
}

// ---------- HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); } });
  });
}
function serveFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: 'Introuvable' });
    send(res, 200, buf, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}
function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return p.startsWith(base) ? p : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);

  try {
    // ----- API -----
    if (p === '/api/config' && req.method === 'GET') {
      return send(res, 200, {
        games: GAMES,
        memoryImages: listImages(DIRS.memory).map(f => '/assets/memory/' + encodeURIComponent(f)),
        puzzleImages: listImages(DIRS.puzzle).map(f => '/assets/puzzle/' + encodeURIComponent(f)),
      });
    }

    if (p === '/api/register' && req.method === 'POST') {
      const b = await readBody(req);
      const nom = String(b.nom || '').trim().slice(0, 80);
      const adresse = String(b.adresse || '').trim().slice(0, 160);
      const numero = normalizeNumber(b.numero);
      if (nom.length < 3) return send(res, 400, { error: 'Veuillez saisir votre nom et prénom.' });
      if (!ORANGE_REGEX.test(numero)) return send(res, 400, { error: 'Numéro invalide : saisissez un numéro Orange Mali à 8 chiffres.' });
      if (adresse.length < 2) return send(res, 400, { error: 'Veuillez saisir votre adresse.' });
      const existing = db.players[numero];
      if (!existing) {
        const pl = { nom, numero, adresse, createdAt: Date.now() };
        db.players[numero] = pl;
        try { await store.savePlayer(pl); } catch (e) { delete db.players[numero]; throw e; }
      }
      return send(res, 200, { player: db.players[numero], played: await playedGames(numero), existing: !!existing });
    }

    if (p === '/api/status' && req.method === 'GET') {
      const numero = normalizeNumber(url.searchParams.get('numero'));
      const pl = db.players[numero];
      if (!pl) return send(res, 404, { error: 'Joueur inconnu' });
      return send(res, 200, { player: pl, played: await playedGames(numero) });
    }

    if (p === '/api/start' && req.method === 'POST') {
      const b = await readBody(req);
      const numero = normalizeNumber(b.numero);
      const game = b.game;
      if (!GAMES[game]) return send(res, 400, { error: 'Jeu inconnu' });
      if (!db.players[numero]) return send(res, 403, { error: 'Inscrivez-vous d\'abord.' });
      if (db.plays.some(x => x.numero === numero && x.game === game))
        return send(res, 409, { error: 'Vous avez déjà joué à ce jeu. Une seule participation par numéro.' });
      const token = crypto.randomBytes(16).toString('hex');
      const play = { token, numero, game, startedAt: Date.now(), finishedAt: null, won: false, score: 0, elapsed: null, elapsedMs: null, moves: 0 };
      db.plays.push(play);   // ajouté en mémoire tout de suite : bloque un 2e essai simultané
      try { await store.savePlay(play); }
      catch (e) {
        db.plays.splice(db.plays.indexOf(play), 1);
        if (e.code === '23505') return send(res, 409, { error: 'Vous avez déjà joué à ce jeu. Une seule participation par numéro.' });
        throw e;
      }
      return send(res, 200, { token, duration: GAMES[game].duration });
    }

    if (p === '/api/finish' && req.method === 'POST') {
      const b = await readBody(req);
      const play = db.plays.find(x => x.token === b.token);
      if (!play) return send(res, 404, { error: 'Partie introuvable' });
      if (play.finishedAt) return send(res, 409, { error: 'Partie déjà terminée', score: play.score });
      const g = GAMES[play.game];
      const elapsedMs = Date.now() - play.startedAt;
      const elapsed = Math.round(elapsedMs / 1000);
      // Victoire valable seulement avant la fin du chrono (2 s de tolérance réseau)
      const moves = Math.max(0, parseInt(b.moves, 10) || 0);
      // Garde-fou : une victoire humainement impossible (trop rapide / trop peu de coups) est refusée
      const plausible = play.game === 'memory' ? (elapsed >= 6 && moves >= g.pairs) : (elapsed >= 4 && moves >= 3);
      const won = !!b.won && plausible && elapsed <= g.duration + 2;
      const upd = { ...play, finishedAt: Date.now(), elapsed: Math.min(elapsed, g.duration),
        elapsedMs: Math.min(elapsedMs, g.duration * 1000), moves, won };
      upd.score = computeScore(play.game, won, upd.elapsed, moves);
      await store.savePlay(upd);
      Object.assign(play, upd);
      return send(res, 200, { won, score: play.score, elapsed: chrono(play) });
    }

    if (p === '/api/leaderboard' && req.method === 'GET') {
      if (!isAdmin(req, url)) return send(res, 403, { error: 'Clé administrateur incorrecte.' });
      const game = url.searchParams.get('game');
      if (!GAMES[game]) return send(res, 400, { error: 'Jeu inconnu' });
      return send(res, 200, { game, rows: await leaderboard(game), inscrits: Object.keys(db.players).length });
    }

    if (p === '/api/export' && req.method === 'GET') {
      if (!isAdmin(req, url)) return send(res, 403, { error: 'Accès refusé' });
      const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      await finalizeExpired();
      const lines = [['Jeu', 'Rang', 'Nom et prénom', 'Numéro', 'Adresse', 'Points', 'Gagné', 'Chrono (s)', 'Coups', 'Date'].map(esc).join(';')];
      for (const game of Object.keys(GAMES)) {
        db.plays.filter(x => x.game === game && x.finishedAt)
          .sort(ranking)
          .forEach((x, i) => {
            const pl = db.players[x.numero] || {};
            lines.push([GAMES[game].label, i + 1, pl.nom, x.numero, pl.adresse, x.score, x.won ? 'Oui' : 'Non',
              chrono(x).toFixed(1).replace('.', ','), x.moves, new Date(x.finishedAt).toLocaleString('fr-FR')].map(esc).join(';'));
          });
      }
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="classement-jeux-orange.csv"' });
      return res.end('﻿' + lines.join('\r\n'));
    }

    // ----- Pages de jeu séparées (liens à partager sur Facebook) -----
    if (p === '/admin' || p === '/admin/') return serveFile(res, path.join(ROOT, 'public', 'admin.html'));
    if (p === '/admin.html') return send(res, 404, {});
    const slugGame = Object.keys(PAGES).find(g => PAGES[g].slug === p.replace(/\/$/, ''));
    if (p === '/' || p === '/index.html' || slugGame) return servePage(req, res, slugGame || null);

    // ----- Fichiers -----
    if (p.startsWith('/assets/memory/')) { const f = safeJoin(DIRS.memory, p.slice(15)); return f ? serveFile(res, f) : send(res, 404, {}); }
    if (p.startsWith('/assets/puzzle/')) { const f = safeJoin(DIRS.puzzle, p.slice(15)); return f ? serveFile(res, f) : send(res, 404, {}); }
    if (p === '/logo.jpg') return serveFile(res, path.join(ROOT, 'logo orange mali.jpg'));
    if (p === '/share/partage-memoire.jpg' || p === '/share/partage-puzzle.jpg') return serveFile(res, path.join(ROOT, p.slice(7)));
    const pub = path.join(ROOT, 'public');
    const f = safeJoin(pub, p === '/' ? 'index.html' : p.slice(1));
    return f ? serveFile(res, f) : send(res, 404, {});
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Erreur serveur' });
  }
});

// Chaque jeu a son lien et son aperçu Facebook (Open Graph).
// Pour une image d'aperçu personnalisée, déposez "partage-memoire.jpg" ou "partage-puzzle.jpg" à la racine.
const PAGES = {
  memory: {
    slug: '/jeu-memoire',
    title: 'Jeu Memory Cards – Orange Mali',
    desc: 'Retrouvez les paires des services Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-memoire.jpg',
    fallback: () => '/logo.jpg',
  },
  puzzle: {
    slug: '/jeu-puzzle',
    title: 'Jeu Puzzle Image – Orange Mali',
    desc: 'Reconstituez le visuel Orange Mali en moins de 60 secondes et gagnez un maximum de points !',
    share: 'partage-puzzle.jpg',
    fallback: () => { const i = listImages(DIRS.puzzle)[0]; return i ? '/assets/puzzle/' + encodeURIComponent(i) : '/logo.jpg'; },
  },
};

function servePage(req, res, game) {
  fs.readFile(path.join(ROOT, 'public', 'index.html'), 'utf8', (err, html) => {
    if (err) return send(res, 500, { error: 'Page introuvable' });
    const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0];
    const base = proto + '://' + (req.headers['x-forwarded-host'] || req.headers.host);
    const a = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    let tags;
    if (game) {
      const pg = PAGES[game];
      const img = fs.existsSync(path.join(ROOT, pg.share)) ? '/share/' + pg.share : pg.fallback();
      tags = `<meta property="og:type" content="website">
<meta property="og:site_name" content="Orange Mali">
<meta property="og:title" content="${a(pg.title)}">
<meta property="og:description" content="${a(pg.desc)}">
<meta property="og:url" content="${a(base + pg.slug)}">
<meta property="og:image" content="${a(base + img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="description" content="${a(pg.desc)}">
<script>window.SINGLE=${JSON.stringify(game)};window.SHARE_URL=${JSON.stringify(base + pg.slug)};</script>`;
      html = html.replace(/<title>.*?<\/title>/, `<title>${a(pg.title)}</title>`);
    } else {
      tags = `<script>window.SINGLE=null;window.LINKS=${JSON.stringify(Object.fromEntries(Object.keys(PAGES).map(g => [g, PAGES[g].slug])))};</script>`;
    }
    send(res, 200, html.replace('<!--OG-->', tags), 'text/html; charset=utf-8');
  });
}

async function playedGames(numero) {
  await finalizeExpired();
  const out = {};
  for (const x of db.plays) if (x.numero === numero) out[x.game] = { score: x.score, won: x.won, finished: !!x.finishedAt };
  return out;
}

openStore({ databaseUrl: process.env.DATABASE_URL, dbFile: DB_FILE }).then(s => {
  store = s; db = s.db;
  server.listen(PORT, () => {
  console.log(`Données : ${s.mode} (${Object.keys(db.players).length} inscrits, ${db.plays.length} parties)`);
  console.log(`Jeux Orange Mali : http://localhost:${PORT}`);
  for (const g of Object.keys(PAGES)) console.log(`  ${GAMES[g].label} : http://localhost:${PORT}${PAGES[g].slug}`);
  // La clé n'est affichée qu'en local (jamais dans les journaux d'un hébergeur)
  console.log(`Export CSV (admin) : /api/export?key=${process.env.ADMIN_KEY ? '<ADMIN_KEY>' : ADMIN_KEY}`);
  });
}).catch(e => {
  console.error("Impossible d'ouvrir la base de données :", e.message);
  process.exit(1);
});
