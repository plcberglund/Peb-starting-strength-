// Linjediagram för ett lyft. Returnerar SVG som text plus punkternas lägen,
// så att app.js kan visa hårkors och ruta vid tryck.

import { kg } from './util.js';

const W = 340;
const H = 190;
const M = { l: 38, r: 46, t: 14, b: 26 };

const STEPS = [0.5, 1, 2.5, 5, 10, 20, 25, 50, 100];

function yTicks(min, max) {
  if (max - min < 1e-9) {
    min -= 5;
    max += 5;
  }
  const step = STEPS.find((s) => (max - min) / s <= 4) ?? 100;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

/**
 * points: [{ t, v, miss }] sorterade på tid.
 * Returnerar { svg, coords, width, height } eller null om det inte finns något att rita.
 */
export function buildChart(points, { unit = 'kg', dateLabel }) {
  if (!points.length) return null;
  const { lo, hi, ticks } = yTicks(Math.min(...points.map((p) => p.v)), Math.max(...points.map((p) => p.v)));
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const pw = W - M.l - M.r;
  const ph = H - M.t - M.b;
  const x = (t) => (t1 === t0 ? M.l + pw / 2 : M.l + ((t - t0) / (t1 - t0)) * pw);
  const y = (v) => M.t + ph - ((v - lo) / (hi - lo)) * ph;
  const f = (n) => n.toFixed(1);

  const coords = points.map((p) => ({ ...p, x: x(p.t), y: y(p.v) }));
  const last = coords[coords.length - 1];
  const showDots = coords.length <= 40;

  const grid = ticks
    .map(
      (v) =>
        `<line class="ch-grid" x1="${M.l}" x2="${W - M.r}" y1="${f(y(v))}" y2="${f(y(v))}"/>` +
        `<text class="ch-tick" x="${M.l - 6}" y="${f(y(v) + 3.5)}" text-anchor="end">${kg(v)}</text>`,
    )
    .join('');

  const line =
    coords.length > 1
      ? `<polyline class="ch-line" points="${coords.map((c) => `${f(c.x)},${f(c.y)}`).join(' ')}"/>`
      : '';

  // Fylld punkt = klarat pass. Ihålig = missade reps. Formen bär betydelsen, inte färgen.
  const dots = coords
    .filter((c, i) => showDots || i === coords.length - 1)
    .map((c) => `<circle class="ch-dot${c.miss ? ' miss' : ''}" cx="${f(c.x)}" cy="${f(c.y)}" r="4"/>`)
    .join('');

  const xLabels =
    coords.length > 1
      ? `<text class="ch-tick" x="${M.l}" y="${H - 6}">${dateLabel(t0)}</text>` +
        `<text class="ch-tick" x="${W - M.r}" y="${H - 6}" text-anchor="end">${dateLabel(t1)}</text>`
      : `<text class="ch-tick" x="${f(last.x)}" y="${H - 6}" text-anchor="middle">${dateLabel(t0)}</text>`;

  const endLabel = `<text class="ch-end" x="${f(last.x + 9)}" y="${f(last.y + 4)}">${kg(last.v)}</text>`;

  const svg =
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Utveckling i ${unit} över tid">` +
    grid +
    `<line class="ch-cross" id="ch-cross" x1="0" x2="0" y1="${M.t}" y2="${M.t + ph}" visibility="hidden"/>` +
    line +
    dots +
    `<circle class="ch-focus" id="ch-focus" r="6" visibility="hidden"/>` +
    xLabels +
    endLabel +
    `</svg>`;

  return { svg, coords, width: W, height: H };
}
