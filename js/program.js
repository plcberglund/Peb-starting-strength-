// Programmets regler. Ren logik utan DOM, så att den går att testa i Node.
// Siffrorna bygger på Starting Strength-programmet och går till stor del att ändra i appens inställningar.

export const LIFTS = {
  squat: { name: 'Knäböj', sets: 3, reps: 5, inc: 2.5, start: 40, barWarmup: true },
  press: { name: 'Militärpress', sets: 3, reps: 5, inc: 2.5, start: 25, barWarmup: true },
  bench: { name: 'Bänkpress', sets: 3, reps: 5, inc: 2.5, start: 35, barWarmup: true },
  deadlift: { name: 'Marklyft', sets: 1, reps: 5, inc: 5, start: 60, barWarmup: false },
  powerclean: { name: 'Frivändning', sets: 5, reps: 3, inc: 2.5, start: 30, barWarmup: true },
  row: { name: 'Skivstångsrodd', sets: 3, reps: 5, inc: 2.5, start: 40, barWarmup: true },
  chinup: { name: 'Chins', sets: 3, reps: 0, bodyweight: true },
};

/** Ordning i listor och diagram. */
export const LIFT_ORDER = ['squat', 'press', 'bench', 'deadlift', 'powerclean', 'row', 'chinup'];

const UPPER = ['press', 'bench'];

// 'clean' byts mot frivändning eller rodd beroende på inställning.
const PULL = {
  1: ['deadlift'],
  2: ['deadlift', 'clean'],
  3: ['deadlift', 'chinup', 'clean', 'chinup'],
};

export const PHASE_INFO = {
  1: 'Marklyft varje pass.',
  2: 'Marklyft och frivändning varannan gång.',
  3: 'Marklyft, chins, frivändning, chins i rullande ordning.',
};

const r2 = (n) => Math.round(n * 100) / 100;

const resolvePull = (slot, settings) => (slot === 'clean' ? settings.pullAlt : slot);

export const pullRotation = (settings) => PULL[settings.phase].map((s) => resolvePull(s, settings));

/** Lyft som ingår i programmet med nuvarande inställningar. */
export function liftsInProgram(settings) {
  const set = new Set(['squat', ...UPPER, ...pullRotation(settings)]);
  return LIFT_ORDER.filter((id) => set.has(id));
}

function workoutLabel(phase, upper, pullSlot) {
  if (phase === 1) return upper === 'press' ? 'A' : 'B';
  if (phase === 2) return pullSlot === 'deadlift' ? 'A' : 'B';
  return pullSlot === 'chinup' ? 'B' : 'A';
}

/** Nästa pass utifrån var i rotationen vi står. */
export function planWorkout(state) {
  const { settings, rot, lifts } = state;
  const slots = PULL[settings.phase];
  const upper = UPPER[rot.upper % UPPER.length];
  const pullSlot = slots[rot.pull % slots.length];
  const ids = ['squat', upper, resolvePull(pullSlot, settings)];
  return {
    label: workoutLabel(settings.phase, upper, pullSlot),
    exercises: ids.map((id) => {
      const def = LIFTS[id];
      return {
        lift: id,
        weight: def.bodyweight ? 0 : lifts[id].weight,
        reps: def.reps,
        sets: Array(def.sets).fill(null),
      };
    }),
  };
}

/** Rotationen efter ett genomfört pass. */
export function advanceRotation(state) {
  const slots = PULL[state.settings.phase];
  return {
    upper: (state.rot.upper + 1) % UPPER.length,
    pull: (state.rot.pull + 1) % slots.length,
  };
}

/** Var pull-rotationen ska stå efter ett fasbyte. */
export function pullIndexAfterPhaseChange(oldPhase, newPhase, oldIndex) {
  // Från fas 1 har han just marklyft, så fas 2 börjar med frivändning.
  if (oldPhase === 1 && newPhase === 2) return 1;
  const next = PULL[oldPhase][oldIndex % PULL[oldPhase].length];
  const i = PULL[newPhase].indexOf(next);
  return i < 0 ? 0 : i;
}

// ---------- Skivor ----------

const UNIT = 0.25; // alla vanliga kg-skivor är multiplar av 0,25
const MAX_SIDE_UNITS = 1000; // 250 kg per sida

const tableCache = new Map();

/** Minsta antal skivor för varje vikt per sida (i enheter om 0,25 kg). */
function plateTable(plates) {
  const key = plates.join('|');
  if (tableCache.has(key)) return tableCache.get(key);
  const units = plates.map((p) => Math.round(p / UNIT)).filter((u) => u > 0);
  const count = new Int16Array(MAX_SIDE_UNITS + 1).fill(-1);
  const last = new Int16Array(MAX_SIDE_UNITS + 1).fill(0);
  count[0] = 0;
  for (let w = 1; w <= MAX_SIDE_UNITS; w++) {
    for (const u of units) {
      if (u <= w && count[w - u] >= 0 && (count[w] < 0 || count[w - u] + 1 < count[w])) {
        count[w] = count[w - u] + 1;
        last[w] = u;
      }
    }
  }
  const table = { count, last };
  tableCache.set(key, table);
  return table;
}

/**
 * Närmaste vikt som går att lasta, och skivorna per sida.
 * Vid lika avstånd väljs den lägre vikten.
 */
export function loadable(target, barKg, plates) {
  if (!(target > barKg)) return { weight: barKg, perSide: [] };
  const { count, last } = plateTable(plates);
  const want = Math.min(MAX_SIDE_UNITS, (target - barKg) / 2 / UNIT);
  let best = 0;
  for (let d = 0; d <= MAX_SIDE_UNITS; d++) {
    const lo = Math.floor(want - d);
    const hi = Math.ceil(want + d);
    const cands = [];
    if (lo >= 0 && count[lo] >= 0) cands.push(lo);
    if (hi <= MAX_SIDE_UNITS && count[hi] >= 0) cands.push(hi);
    if (cands.length) {
      best = cands.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) - 1e-9 ? b : a));
      break;
    }
  }
  const perSide = [];
  for (let w = best; w > 0; w -= last[w]) perSide.push(last[w] * UNIT);
  perSide.sort((a, b) => b - a);
  return { weight: r2(barKg + best * 2 * UNIT), perSide };
}

export const snap = (target, settings) => loadable(target, settings.barKg, settings.plates).weight;

/** Minsta möjliga höjning med de skivor som finns. */
export const minJump = (plates) => r2(2 * Math.min(...plates));

/** Höjningar att välja mellan. */
export function incrementOptions(plates) {
  const min = minJump(plates);
  return [0.5, 1, 2.5, 5, 10].filter((v) => v >= min);
}

// ---------- Uppvärmning ----------

const coarse = (x, span) => (span >= 40 ? Math.round(x / 5) * 5 : Math.round(x / 2.5) * 2.5);

/** Uppvärmningsset: [{ weight, reps, sets }]. */
export function warmups(liftId, work, settings) {
  const def = LIFTS[liftId];
  if (def.bodyweight) return [];
  const bar = settings.barKg;
  const out = [];
  let base;
  let steps;

  if (def.barWarmup) {
    out.push({ weight: bar, reps: 5, sets: 2 });
    base = bar;
    const span = work - bar;
    const r = def.reps <= 3 ? [3, 2, 1] : [5, 3, 2];
    if (span >= 40) steps = [[0.25, r[0]], [0.5, r[1]], [0.75, r[2]]];
    else if (span >= 20) steps = [[0.4, r[0]], [0.7, r[1]]];
    else if (span >= 10) steps = [[0.5, r[0]]];
    else steps = [];
  } else {
    // Marklyft: skivor på stången från första uppvärmningssetet.
    if (work >= 80) base = 60;
    else if (work >= 50) base = 40;
    else base = Math.max(bar, coarse(work * 0.6, 0));
    if (base <= work - 5) out.push({ weight: snap(base, settings), reps: 5, sets: 1 });
    const span = work - base;
    if (span >= 40) steps = [[0.45, 3], [0.75, 2]];
    else if (span >= 15) steps = [[0.55, 3]];
    else steps = [];
  }

  const span = work - base;
  for (const [f, reps] of steps) {
    const w = snap(coarse(base + span * f, span), settings);
    const prev = out[out.length - 1];
    if (w > base && w < work && (!prev || w > prev.weight)) out.push({ weight: w, reps, sets: 1 });
  }
  return out;
}

// ---------- Resultat och nästa vikt ----------

/**
 * 'success'    alla set klarade
 * 'fail'       minst ett loggat set under målet
 * 'incomplete' inga missar men alla set är inte loggade
 * 'skipped'    inget loggat
 */
export function outcome(ex) {
  const logged = ex.sets.filter((s) => s != null);
  if (!logged.length) return 'skipped';
  if (LIFTS[ex.lift].bodyweight) return logged.length === ex.sets.length ? 'success' : 'incomplete';
  if (logged.some((s) => s < ex.reps)) return 'fail';
  return logged.length === ex.sets.length ? 'success' : 'incomplete';
}

/**
 * Räknar ut nästa vikt för ett lyft efter ett pass.
 * Returnerar { result, weight, fails } där result är
 * 'up' | 'repeat' | 'reset' | 'hold' | 'none'.
 */
export function nextForLift(liftState, ex, settings) {
  const res = outcome(ex);
  if (LIFTS[ex.lift].bodyweight || res === 'skipped') {
    return { result: 'none', weight: liftState.weight, fails: liftState.fails };
  }
  // Missar räknas bara på samma vikt.
  const fails = ex.weight === liftState.weight ? liftState.fails : 0;
  if (res === 'success') {
    const up = snap(ex.weight + liftState.inc, settings);
    // Om höjningen är mindre än minsta skivan tar vi minsta möjliga hopp.
    const weight = up > ex.weight ? up : snap(ex.weight + minJump(settings.plates), settings);
    return { result: 'up', weight, fails: 0 };
  }
  if (res === 'incomplete') return { result: 'hold', weight: ex.weight, fails };
  if (fails + 1 >= settings.failLimit) {
    let w = snap(ex.weight * (1 - settings.resetPct / 100), settings);
    if (w >= ex.weight) w = snap(ex.weight - minJump(settings.plates), settings);
    return { result: 'reset', weight: w, fails: 0 };
  }
  return { result: 'repeat', weight: ex.weight, fails: fails + 1 };
}

/** Antal loggade pass som firas. */
export const MILESTONES = [10, 25, 50, 100];

/**
 * Milstolpen som ska firas när passet som just loggats är nummer count, annars null.
 * Firas bara exakt på 10, 25, 50 och 100. En milstolpe som passerats tas inte igen.
 */
export function milestoneToCelebrate(count, celebrated) {
  return MILESTONES.includes(count) && count > celebrated ? count : null;
}

/** Siffror till firandet: antal reps, tyngsta lyftet och tid i gymmet. */
export function liftStats(history) {
  let reps = 0;
  let ms = 0;
  let heaviest = null;
  for (const w of history) {
    if (w.endedAt) ms += Math.max(0, w.endedAt - w.startedAt);
    for (const ex of w.exercises) {
      if (LIFTS[ex.lift]?.bodyweight) continue;
      const done = ex.sets.reduce((sum, r) => sum + (r ?? 0), 0);
      reps += done;
      if (done > 0 && (!heaviest || ex.weight > heaviest.weight)) heaviest = { lift: ex.lift, weight: ex.weight };
    }
  }
  return { kg: totalLifted(history), reps, heaviest, ms };
}

/** Allt som lyfts i arbetsseten, i kg. Uppvärmning och chins räknas inte. */
export function totalLifted(history) {
  let kg = 0;
  for (const w of history) {
    for (const ex of w.exercises) {
      if (LIFTS[ex.lift]?.bodyweight) continue;
      kg += ex.weight * ex.sets.reduce((sum, reps) => sum + (reps ?? 0), 0);
    }
  }
  return r2(kg);
}

/** Föreslagen sänkning efter ett uppehåll, i procent. 0 betyder ingen. */
export function breakDrop(days) {
  if (days >= 31) return 30;
  if (days >= 14) return 20;
  if (days >= 7) return 10;
  return 0;
}

export const dropWeight = (weight, pct, settings) => snap(weight * (1 - pct / 100), settings);
