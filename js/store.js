// Lagring i mobilen. Allt ligger i en nyckel i localStorage.
// Prefixet är unikt eftersom alla sidor under samma github.io-adress delar utrymme.

import { LIFTS } from './program.js';

const KEY = 'peb-ss:state';
const BEFORE_IMPORT = 'peb-ss:before-import';
export const SCHEMA = 1;
const APP_ID = 'peb-starting-strength';

export const ALL_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25, 0.5, 0.25];

export function defaultState() {
  const lifts = {};
  for (const [id, def] of Object.entries(LIFTS)) {
    if (!def.bodyweight) lifts[id] = { weight: def.start, inc: def.inc, fails: 0 };
  }
  return {
    schema: SCHEMA,
    onboarded: false,
    settings: {
      barKg: 20,
      plates: [25, 20, 15, 10, 5, 2.5, 1.25],
      phase: 1,
      pullAlt: 'powerclean',
      restSec: 180,
      restFailSec: 300,
      failLimit: 2,
      resetPct: 10,
      sound: true,
      keepAwake: true,
    },
    lifts,
    rot: { upper: 0, pull: 0 },
    active: null,
    history: [],
    // Diverse som appen minns: bortklickade tips, senaste backup.
    meta: {
      lastBackupAt: null,
      lastBackupCount: 0,
      installDismissed: false,
      breakHandledFor: null,
      phaseHintAfter: 0,
      phaseSince: 0,
      celebrated: 0,
    },
  };
}

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Fyller i saknade fält och rensar bort skräp, så att gammal eller importerad data går att lita på. */
export function normalize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const s = base;
  s.onboarded = !!raw.onboarded;

  const rs = raw.settings || {};
  const st = s.settings;
  st.barKg = [20, 15, 10].includes(rs.barKg) ? rs.barKg : st.barKg;
  const plates = Array.isArray(rs.plates) ? ALL_PLATES.filter((p) => rs.plates.includes(p)) : [];
  if (plates.length) st.plates = plates;
  st.phase = [1, 2, 3].includes(rs.phase) ? rs.phase : st.phase;
  st.pullAlt = rs.pullAlt === 'row' ? 'row' : 'powerclean';
  st.restSec = Math.min(900, Math.max(30, num(rs.restSec, st.restSec)));
  st.restFailSec = Math.min(900, Math.max(30, num(rs.restFailSec, st.restFailSec)));
  st.failLimit = rs.failLimit === 3 ? 3 : 2;
  st.resetPct = rs.resetPct === 5 ? 5 : 10;
  st.sound = rs.sound !== false;
  st.keepAwake = rs.keepAwake !== false;

  for (const id of Object.keys(s.lifts)) {
    const rl = raw.lifts?.[id] || {};
    const l = s.lifts[id];
    l.weight = Math.max(0, num(rl.weight, l.weight));
    l.inc = Math.max(0.5, num(rl.inc, l.inc));
    l.fails = Math.max(0, Math.round(num(rl.fails, 0)));
  }

  s.rot.upper = Math.max(0, Math.round(num(raw.rot?.upper, 0)));
  s.rot.pull = Math.max(0, Math.round(num(raw.rot?.pull, 0)));

  const cleanEx = (e) => {
    if (!e || !LIFTS[e.lift] || !Array.isArray(e.sets)) return null;
    return {
      lift: e.lift,
      weight: Math.max(0, num(e.weight, 0)),
      reps: Math.max(0, Math.round(num(e.reps, LIFTS[e.lift].reps))),
      sets: e.sets.slice(0, 12).map((v) => (v == null ? null : Math.max(0, Math.round(num(v, 0))))),
      ...(Array.isArray(e.warm) ? { warm: e.warm.map(Boolean) } : {}),
    };
  };

  const cleanWorkout = (w) => {
    if (!w || !Array.isArray(w.exercises)) return null;
    const exercises = w.exercises.map(cleanEx).filter(Boolean);
    if (!exercises.length) return null;
    return {
      id: String(w.id || ''),
      label: w.label === 'B' ? 'B' : 'A',
      startedAt: num(w.startedAt, Date.now()),
      endedAt: w.endedAt == null ? null : num(w.endedAt, null),
      exercises,
      note: typeof w.note === 'string' ? w.note.slice(0, 500) : '',
    };
  };

  if (Array.isArray(raw.history)) {
    s.history = raw.history.map(cleanWorkout).filter((w) => w && w.id);
    s.history.sort((a, b) => a.startedAt - b.startedAt);
  }

  const act = cleanWorkout(raw.active);
  if (act && act.id) {
    const r = raw.active.rest;
    act.rest =
      r && typeof r === 'object' && Number.isFinite(r.startedAt) && Number.isFinite(r.dur)
        ? { startedAt: r.startedAt, dur: r.dur, fired: !!r.fired }
        : null;
    s.active = act;
  }

  const rm = raw.meta || {};
  s.meta.lastBackupAt = rm.lastBackupAt == null ? null : num(rm.lastBackupAt, null);
  s.meta.lastBackupCount = Math.max(0, Math.round(num(rm.lastBackupCount, 0)));
  s.meta.installDismissed = !!rm.installDismissed;
  s.meta.breakHandledFor = typeof rm.breakHandledFor === 'string' ? rm.breakHandledFor : null;
  s.meta.phaseHintAfter = Math.max(0, Math.round(num(rm.phaseHintAfter, 0)));
  s.meta.phaseSince = Math.max(0, Math.round(num(rm.phaseSince, 0)));
  // party10 är det gamla namnet från när bara tio pass firades.
  s.meta.celebrated = Math.max(0, Math.round(num(rm.celebrated, rm.party10 ? 10 : 0)));
  return s;
}

export function load() {
  try {
    const text = localStorage.getItem(KEY);
    return text ? normalize(JSON.parse(text)) : defaultState();
  } catch {
    return defaultState();
  }
}

/** Returnerar false om det inte gick att spara (fullt eller avstängt). */
export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportText(state) {
  return JSON.stringify({ app: APP_ID, schema: SCHEMA, exportedAt: new Date().toISOString(), state }, null, 1);
}

/** Läser en exportfil. Kastar Error med ett meddelande som går att visa. */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Filen går inte att läsa. Är det rätt fil?');
  }
  if (!data || data.app !== APP_ID || !data.state) {
    throw new Error('Det här ser inte ut som en backup från den här appen.');
  }
  if (typeof data.schema !== 'number' || data.schema > SCHEMA) {
    throw new Error('Backupen kommer från en nyare version av appen. Uppdatera appen först.');
  }
  const state = normalize(data.state);
  state.onboarded = true;
  return state;
}

/** Sparar undan nuvarande data innan en import skriver över den. */
export function keepBeforeImport(state) {
  try {
    localStorage.setItem(BEFORE_IMPORT, JSON.stringify(state));
  } catch {
    /* utrymmet räcker inte, importen går vidare ändå */
  }
}

export function wipe() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* inget att göra */
  }
}
