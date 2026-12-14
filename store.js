// Stockage des joueurs et des parties.
// - Si DATABASE_URL est défini (ex. base Neon / Supabase) : PostgreSQL, les données survivent aux redémarrages.
// - Sinon : fichier JSON local (data/db.json), pratique pour tester sur son ordinateur.
// Dans les deux cas, le serveur garde une copie en mémoire (une seule instance) et écrit chaque changement
// dans le stockage AVANT de répondre au joueur.
const fs = require('fs');
const path = require('path');

async function openStore({ databaseUrl, dbFile }) {
  return databaseUrl ? openPostgres(databaseUrl) : openFile(dbFile);
}

// ---------- Fichier JSON (local) ----------
function openFile(dbFile) {
  let db;
  try { db = JSON.parse(fs.readFileSync(dbFile, 'utf8')); }
  catch { db = { players: {}, plays: [] }; }
  const save = () => {
    fs.mkdirSync(path.dirname(dbFile), { recursive: true });
    const tmp = dbFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, dbFile);
  };
  return {
    mode: 'fichier ' + dbFile,
    db,
    async savePlayer() { save(); },
    async savePlay() { save(); },
  };
}

// ---------- PostgreSQL (en ligne) ----------
async function openPostgres(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
  // Les bases gratuites coupent les connexions inactives : on l'ignore, le pool se reconnecte tout seul.
  pool.on('error', err => console.warn('PostgreSQL : connexion inactive fermée (' + err.message + ')'));

  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      numero      TEXT PRIMARY KEY,
      nom         TEXT NOT NULL,
      adresse     TEXT NOT NULL,
      created_at  BIGINT NOT NULL
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS plays (
      token       TEXT PRIMARY KEY,
      numero      TEXT NOT NULL REFERENCES players(numero),
      game        TEXT NOT NULL,
      started_at  BIGINT NOT NULL,
      finished_at BIGINT,
      won         BOOLEAN NOT NULL DEFAULT FALSE,
      score       INTEGER NOT NULL DEFAULT 0,
      elapsed     INTEGER,
      elapsed_ms  INTEGER,
      moves       INTEGER NOT NULL DEFAULT 0,
      UNIQUE (numero, game)   -- une seule participation par numéro et par jeu, garantie par la base
    )`);

  const n = v => (v == null ? null : Number(v));   // BIGINT arrive en texte avec pg
  const db = { players: {}, plays: [] };
  for (const r of (await pool.query('SELECT * FROM players')).rows)
    db.players[r.numero] = { nom: r.nom, numero: r.numero, adresse: r.adresse, createdAt: n(r.created_at) };
  for (const r of (await pool.query('SELECT * FROM plays')).rows)
    db.plays.push({
      token: r.token, numero: r.numero, game: r.game, startedAt: n(r.started_at), finishedAt: n(r.finished_at),
      won: r.won, score: r.score, elapsed: r.elapsed, elapsedMs: r.elapsed_ms, moves: r.moves,
    });

  return {
    mode: 'PostgreSQL',
    db,
    async savePlayer(pl) {
      await pool.query(
        'INSERT INTO players (numero, nom, adresse, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (numero) DO NOTHING',
        [pl.numero, pl.nom, pl.adresse, pl.createdAt]);
    },
    async savePlay(p) {
      await pool.query(
        `INSERT INTO plays (token, numero, game, started_at, finished_at, won, score, elapsed, elapsed_ms, moves)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (token) DO UPDATE SET finished_at = EXCLUDED.finished_at, won = EXCLUDED.won, score = EXCLUDED.score,
           elapsed = EXCLUDED.elapsed, elapsed_ms = EXCLUDED.elapsed_ms, moves = EXCLUDED.moves`,
        [p.token, p.numero, p.game, p.startedAt, p.finishedAt, p.won, p.score, p.elapsed, p.elapsedMs ?? null, p.moves]);
    },
  };
}

module.exports = { openStore };
