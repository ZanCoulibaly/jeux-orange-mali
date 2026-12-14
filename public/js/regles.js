// Règles des jeux, partagées par la page des jeux et la page admin.
// ⚠ Les durées et minimums sont AUSSI vérifiés dans firestore.rules : modifiez les deux ensemble.
window.GAMES = {
  memory: { label: 'Memory Cards', duration: 60, pairs: 8 },   // 8 paires = 16 cartes (grille 4x4)
  puzzle: { label: 'Puzzle Image', duration: 60, grid: 3 },    // 3x3 = 9 pièces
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

  // Résultat d'une partie à partir de ce qui est enregistré (heures données par Firebase, en ms).
  // Une partie jamais terminée (page fermée) compte comme « temps écoulé » une fois le chrono dépassé.
  playResult(game, p, nowMs = Date.now()) {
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
