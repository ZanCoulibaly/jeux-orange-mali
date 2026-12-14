// Roue aux couleurs Orange, dessinée dans un <canvas>. Utilisée par la Roue des cadeaux (jeux) et le tirage au sort (admin).
//   const r = new Roue(canvas);  r.setItems(['Lot A', 'Lot B', ...]);  await r.spinTo(index);
// La flèche est en haut : spinTo(i) fait tourner la roue plusieurs tours puis s'arrête sur la case i.
(function () {
  const COLORS = ['#FF7900', '#4BB4E6', '#50BE87', '#FFD200', '#A885D8', '#FFB4E6'];
  const TAU = Math.PI * 2;

  class Roue {
    constructor(canvas) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.items = []; this.rot = 0; this.spinning = false;
      this.resize = this.resize.bind(this);
      addEventListener('resize', this.resize);
      if (window.ResizeObserver) new ResizeObserver(this.resize).observe(canvas);
    }
    setItems(items) { this.items = items.map(String); this.draw(); }

    // Couleur d'une case : on évite que la dernière ait la même couleur que la première
    color(i) {
      const n = this.items.length; let k = i % COLORS.length;
      if (i === n - 1 && n > 1 && k === 0) k = 2;
      return COLORS[k];
    }

    resize() {
      const w = this.c.clientWidth || 300, dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (this.c.width !== Math.round(w * dpr)) { this.c.width = this.c.height = Math.round(w * dpr); }
      this.draw();
    }

    draw() {
      const { c, ctx } = this, n = this.items.length;
      if (!c.width) return this.resize();
      const S = c.width, R = S / 2 - S * 0.035, cx = S / 2, cy = S / 2 + S * 0.01;
      ctx.clearRect(0, 0, S, S);
      // bord blanc
      ctx.beginPath(); ctx.arc(cx, cy, R + S * 0.018, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
      if (!n) {
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fillStyle = '#333'; ctx.fill();
      } else {
        const a = TAU / n;
        // taille du texte selon la place disponible (au-delà de ~150 cases, pas de texte)
        const fs = Math.min(R * 0.075, R * 0.72 * a * 0.62);
        for (let i = 0; i < n; i++) {
          const start = this.rot + i * a - Math.PI / 2;   // 0 = en haut, sens des aiguilles d'une montre
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, start, start + a); ctx.closePath();
          ctx.fillStyle = this.color(i); ctx.fill();
          if (n > 1) { ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = Math.max(1, S * 0.002); ctx.stroke(); }
          if (fs < S * 0.012) continue;
          ctx.save();
          ctx.translate(cx, cy); ctx.rotate(start + a / 2);
          ctx.fillStyle = '#000'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
          ctx.font = `700 ${fs}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
          let t = this.items[i]; const max = R * 0.66;
          if (ctx.measureText(t).width > max) { while (t.length > 1 && ctx.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; }
          ctx.fillText(t, R * 0.92, 0);
          ctx.restore();
        }
      }
      // centre : carré Orange
      const r0 = R * 0.2;
      ctx.beginPath(); ctx.arc(cx, cy, r0, 0, TAU); ctx.fillStyle = '#000'; ctx.fill();
      ctx.lineWidth = S * 0.012; ctx.strokeStyle = '#fff'; ctx.stroke();
      const q = r0 * 1.05;
      ctx.fillStyle = '#FF7900'; ctx.fillRect(cx - q / 2, cy - q / 2, q, q);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.font = `700 ${q * 0.24}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
      ctx.fillText('orange', cx - q / 2 + q * 0.08, cy + q / 2 - q * 0.1);
      // flèche en haut
      const pw = S * 0.05, ph = S * 0.075, top = cy - R - S * 0.03;
      ctx.beginPath(); ctx.moveTo(cx - pw, top); ctx.lineTo(cx + pw, top); ctx.lineTo(cx, top + ph); ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = S * 0.008; ctx.strokeStyle = '#000'; ctx.stroke();
    }

    // Case actuellement sous la flèche
    current() {
      const n = this.items.length, a = TAU / n;
      return ((Math.floor(((-this.rot) % TAU + TAU) % TAU / a)) % n + n) % n;
    }

    spinTo(index, ms = 5500) {
      const n = this.items.length; if (!n) return Promise.resolve();
      const a = TAU / n;
      // position d'arrivée : le milieu de la case, avec un léger décalage pour faire naturel
      const off = (Math.random() - 0.5) * a * 0.6;
      let target = -(index + 0.5) * a + off;
      const from = this.rot, minTurns = 6;
      target += Math.ceil((from + minTurns * TAU - target) / TAU) * TAU;
      this.spinning = true;
      return new Promise(res => {
        const t0 = performance.now();
        const ease = t => 1 - Math.pow(1 - t, 4);
        const step = now => {
          const t = Math.min(1, (now - t0) / ms);
          this.rot = from + (target - from) * ease(t);
          this.draw();
          if (t < 1) requestAnimationFrame(step);
          else { this.rot %= TAU; this.spinning = false; res(index); }
        };
        requestAnimationFrame(step);
      });
    }
  }
  window.Roue = Roue;
})();
