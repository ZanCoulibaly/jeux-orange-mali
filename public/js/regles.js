// Règles des jeux, partagées par la page des jeux et la page admin.
// ⚠ Les durées et minimums sont AUSSI vérifiés dans firestore.rules : modifiez les deux ensemble.
window.GAMES = {
  memory: { label: 'Memory Cards', duration: 60, pairs: 8 },   // 8 paires = 16 cartes (grille 4x4)
  puzzle: { label: 'Puzzle Image', duration: 60, grid: 3 },    // 3x3 = 9 pièces
  // Roue des cadeaux : un seul tour par numéro. Cases dans l'ordre de la roue.
  // « chance » = poids relatif (sur le total). perdu: true = case sans lot.
  // ⚠ Changer les cases ou les chances après le lancement change aussi les lots déjà affichés dans l'admin.
  roue: {
    label: 'Roue des cadeaux', spin: true,
    segments: [
      { label: 'Super lot 5 Go',  chance: 2 },
      { label: 'Perdu',           chance: 20, perdu: true },
      { label: '500 F de crédit', chance: 10 },
      { label: '100 SMS',         chance: 15 },
      { label: 'Perdu',           chance: 20, perdu: true },
      { label: '500 Mo internet', chance: 15 },
      { label: '30 min d’appel',  chance: 10 },
      { label: '1 Go internet',   chance: 8 },
    ],
  },
};

window.REGLES = {
  // Numéros Orange Mali (8 chiffres). À ajuster si nécessaire (et dans firestore.rules).
  ORANGE_REGEX: /^(7\d|8[2-4]|9[0-4])\d{6}$/,

  normalizeNumber(n) {
    let s = String(n || '').replace(/[\s.\-()]/g, '');
    if (s.startsWith('+223')) s = s.slice(4);
    else if (s.startsWith('00223')) s = s.slice(5);
    return s;
  },

  // Points : 1000 + 10 par seconde restante, moins les coups en trop. 0 si perdu.
  computeScore(game, won, elapsedSec, moves) {
    if (!won) return 0;
    const g = GAMES[game];
    const timeLeft = Math.max(0, g.duration - elapsedSec);
    if (game === 'memory') return Math.max(100, Math.round(1000 + timeLeft * 10 - Math.max(0, moves - g.pairs) * 10));
    return Math.max(100, Math.round(1000 + timeLeft * 10 - moves * 3));
  },

  // Lot de la roue : tiré à partir de l'heure exacte (à la milliseconde) enregistrée par Firebase et du numéro.
  // Personne ne choisit cette heure : ni le joueur, ni la page. La page et l'admin font le même calcul.
  roueLot(numero, ms) {
    let h = 2166136261 >>> 0;
    for (const ch of numero + ':' + ms) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    h ^= h >>> 16; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); h ^= h >>> 16;
    const segs = GAMES.roue.segments, total = segs.reduce((s, x) => s + x.chance, 0);
    let u = (h >>> 0) / 4294967296 * total;
    for (let i = 0; i < segs.length; i++) { u -= segs[i].chance; if (u < 0) return i; }
    return segs.length - 1;
  },

  // Résultat d'une partie à partir de ce qui est enregistré (heures données par Firebase, en ms).
  // Une partie jamais terminée (page fermée) compte comme « temps écoulé » une fois le chrono dépassé.
  playResult(game, p, nowMs = Date.now()) {
    if (game === 'roue') {
      const index = this.roueLot(p.numero, p.startedAt), s = GAMES.roue.segments[index];
      return { finished: true, won: !s.perdu, score: 0, lot: s.label, index, elapsedMs: 0, moves: 0, date: p.startedAt };
    }
    const g = GAMES[game], durMs = g.duration * 1000;
    if (!p.finished) {
      if (p.startedAt && nowMs - p.startedAt > durMs + 10000)
        return { finished: true, abandoned: true, won: false, score: 0, elapsedMs: durMs, moves: p.moves || 0, date: p.startedAt + durMs };
      return { finished: false };
    }
    const elapsedMs = Math.min(Math.max(0, p.finishedAt - p.startedAt), durMs);
    const sec = Math.round(elapsedMs / 1000);
    return { finished: true, won: !!p.won, score: this.computeScore(game, !!p.won, sec, p.moves), elapsedMs, moves: p.moves, date: p.finishedAt };
  },

  chrono: ms => Math.round(ms / 100) / 10,   // secondes, 1 décimale

  // Classement officiel : points, puis chrono, puis heure de fin
  ranking: (a, b) => b.score - a.score || a.elapsedMs - b.elapsedMs || a.date - b.date,
};
