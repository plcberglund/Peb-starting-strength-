// Små hjälpfunktioner utan beroenden.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** 62.5 -> "62,5" (svenskt decimalkomma, inga onödiga nollor). */
export const kg = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Med tecken: 2.5 -> "+2,5", -5 -> "−5". */
export const signed = (n) => (n > 0 ? '+' : n < 0 ? '−' : '±') + kg(Math.abs(n));

export const mmss = (sec) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const dayFmt = new Intl.DateTimeFormat('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
const monthFmt = new Intl.DateTimeFormat('sv-SE', { month: 'long', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' });

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDay = (ts) => cap(dayFmt.format(new Date(ts)).replace(/\./g, ''));
export const fmtMonth = (ts) => cap(monthFmt.format(new Date(ts)));
export const fmtShort = (ts) => shortFmt.format(new Date(ts)).replace(/\./g, '');

const DAY = 86400000;
const midnight = (ts) => {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Hela kalenderdagar mellan två tidpunkter. */
export const daysBetween = (a, b) => Math.round((midnight(b) - midnight(a)) / DAY);

/** Måndag 00:00 i den vecka som innehåller ts. */
export const weekStart = (ts) => {
  const d = new Date(midnight(ts));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

export const relDay = (ts, now = Date.now()) => {
  const n = daysBetween(ts, now);
  if (n <= 0) return 'i dag';
  if (n === 1) return 'i går';
  return `${n} dagar sen`;
};
