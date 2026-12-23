// Konfetti över hela skärmen. Används när en milstolpe är nådd.

const COLORS = ['#f08a3c', '#3ecf8e', '#f3f4f6', '#5b9cf5', '#f2777a'];
const DURATION = 4200;

let stop = null;

export function stopConfetti() {
  stop?.();
  stop = null;
}

/** scale över 1 ger mer konfetti, för de större milstolparna. */
export function startConfetti(scale = 1) {
  stopConfetti();
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const g = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  g.scale(dpr, dpr);

  // Två salvor nerifrån hörnen plus ett regn uppifrån.
  const bits = [];
  const burst = (x, dir) => {
    for (let i = 0; i < 70 * scale; i++) {
      const angle = -Math.PI / 2 + dir * (0.15 + Math.random() * 0.75);
      const speed = 9 + Math.random() * 11;
      bits.push({ x, y: h + 10, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, delay: Math.random() * 180 });
    }
  };
  burst(0, 1);
  burst(w, -1);
  for (let i = 0; i < 60 * scale; i++) {
    bits.push({ x: Math.random() * w, y: -20 - Math.random() * h * 0.5, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, delay: 300 + Math.random() * 900 });
  }
  for (const b of bits) {
    b.size = 6 + Math.random() * 7;
    b.color = COLORS[Math.floor(Math.random() * COLORS.length)];
    b.rot = Math.random() * Math.PI;
    b.spin = (Math.random() - 0.5) * 0.35;
    b.round = Math.random() < 0.25;
  }

  const t0 = performance.now();
  let last = t0;
  let raf = 0;
  const frame = (now) => {
    const t = now - t0;
    const dt = Math.min(2.5, (now - last) / 16.7);
    last = now;
    g.clearRect(0, 0, w, h);
    g.globalAlpha = t > DURATION - 800 ? Math.max(0, (DURATION - t) / 800) : 1;
    for (const b of bits) {
      if (t < b.delay) continue;
      b.vy += 0.28 * dt;
      b.vx *= 1 - 0.012 * dt;
      b.vy = Math.min(b.vy, 7);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.rot);
      g.fillStyle = b.color;
      if (b.round) {
        g.beginPath();
        g.arc(0, 0, b.size / 2, 0, Math.PI * 2);
        g.fill();
      } else {
        // Smalnar av när biten vänder sig, så det ser ut som att den fladdrar.
        g.fillRect(-b.size / 2, (-b.size / 4) * Math.abs(Math.cos(b.rot * 2)) - 1, b.size, (b.size / 2) * Math.abs(Math.cos(b.rot * 2)) + 2);
      }
      g.restore();
    }
    if (t < DURATION) raf = requestAnimationFrame(frame);
    else stopConfetti();
  };
  raf = requestAnimationFrame(frame);
  stop = () => {
    cancelAnimationFrame(raf);
    canvas.remove();
  };
}
