// Start, knapptryck och timer. Allt som ändrar state går genom commit(),
// som sparar direkt. Då överlever ett pågående pass att mobilen laddar om appen.

import { load, save, defaultState, exportText, parseImport, keepBeforeImport, wipe } from './store.js';
import {
  LIFTS,
  planWorkout,
  advanceRotation,
  pullIndexAfterPhaseChange,
  nextForLift,
  outcome,
  snap,
  minJump,
  incrementOptions,
  dropWeight,
  liftsInProgram,
  milestoneToCelebrate,
} from './program.js';
import { renderApp, renderSheet, seriesFor, warmOpenDefault } from './views.js';
import { buildChart } from './chart.js';
import { keepAwake, primeAudio, beep, fanfare, vibrate, askPersist, saveFile } from './device.js';
import { startConfetti, stopConfetti } from './confetti.js';
import { mmss, uid, kg, fmtDay, fmtShort } from './util.js';

let state = load();

const ui = {
  tab: 'train',
  sheet: null,
  summary: null,
  histOpen: null,
  chartLift: 'squat',
  warmOpen: {},
  party: null,
  persisted: false,
  pendingImport: null,
};

const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet-root');
const $toast = document.getElementById('toast');

// ---------- Rita om ----------

let chartCoords = null;
let sheetShown = false;

function render() {
  const prev = $app.querySelector('main')?.dataset.view;
  const y = window.scrollY;
  $app.innerHTML = renderApp(state, ui);
  const now = $app.querySelector('main')?.dataset.view;
  window.scrollTo(0, now === prev ? y : 0);

  $sheet.innerHTML = renderSheet(state, ui);
  const open = !!ui.sheet;
  if (open && !sheetShown) $sheet.classList.add('enter');
  else $sheet.classList.remove('enter');
  sheetShown = open;
  document.body.classList.toggle('sheet-open', open);

  keepAwake(!!state.active && state.settings.keepAwake);
  bindChart();
  tick();
  reloadIfUpdated();
}

function commit() {
  if (!save(state)) toast('Det gick inte att spara. Är mobilens lagring full?');
  render();
}

let toastTimer = 0;
function toast(text) {
  $toast.textContent = text;
  $toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $toast.hidden = true;
  }, 3500);
}

// ---------- Timer ----------

function tick() {
  const a = state.active;
  if (!a) return;
  const now = Date.now();
  const clock = document.getElementById('elapsed');
  if (clock) clock.textContent = mmss((now - a.startedAt) / 1000);

  const r = a.rest;
  if (!r) return;
  // Tiden räknas alltid från klockan, aldrig genom att dra av sekunder.
  const left = (r.startedAt + r.dur * 1000 - now) / 1000;
  const bar = document.getElementById('rest');
  if (bar) {
    bar.classList.toggle('over', left <= 0);
    document.getElementById('rest-label').textContent = left > 0 ? 'Vila' : 'Vilan är slut';
    document.getElementById('rest-time').textContent = left > 0 ? mmss(Math.ceil(left)) : `+${mmss(-left)}`;
    document.getElementById('rest-fill').style.transform = `scaleX(${Math.min(1, Math.max(0, 1 - left / r.dur))})`;
  }
  if (left <= 0 && !r.fired) {
    r.fired = true;
    save(state);
    // Pip bara om tiden gick ut nu, inte om appen låg i bakgrunden när det hände.
    if (left > -3 && document.visibilityState === 'visible') {
      if (state.settings.sound) beep();
      vibrate([200, 100, 200]);
    }
  }
}

setInterval(tick, 250);
document.addEventListener('visibilitychange', tick);
window.addEventListener('pageshow', tick);

function startRest(sec) {
  state.active.rest = { startedAt: Date.now(), dur: sec, fired: false };
}

// ---------- Hjälpare ----------

const activeEx = (i) => state.active.exercises[i];
const histWorkout = () => state.history.find((h) => h.id === ui.histOpen);
const exFor = (ctx, i) => (ctx === 'history' ? histWorkout().exercises[i] : activeEx(i));

function resnapAll() {
  const st = state.settings;
  const options = incrementOptions(st.plates);
  for (const l of Object.values(state.lifts)) {
    l.weight = snap(Math.max(st.barKg, l.weight), st);
    if (l.inc < minJump(st.plates)) l.inc = options[0];
  }
}

function setPhase(next) {
  const st = state.settings;
  if (next === st.phase) return;
  state.rot.pull = pullIndexAfterPhaseChange(st.phase, next, state.rot.pull);
  st.phase = next;
  state.meta.phaseSince = state.history.length;
  state.meta.phaseHintAfter = 0;
}

function sheetWeight(value) {
  const sh = ui.sheet;
  const st = state.settings;
  const v = snap(Math.max(st.barKg, value), st);
  if (sh.ctx === 'active') {
    const ex = activeEx(sh.i);
    if (ex.weight !== v) ex.warm = [];
    ex.weight = v;
  } else if (sh.ctx === 'history') {
    histWorkout().exercises[sh.i].weight = v;
  } else {
    const l = state.lifts[sh.lift];
    if (l.weight !== v) l.fails = 0;
    l.weight = v;
  }
  commit();
}

function currentSheetWeight() {
  const sh = ui.sheet;
  if (sh.ctx === 'active') return activeEx(sh.i).weight;
  if (sh.ctx === 'history') return histWorkout().exercises[sh.i].weight;
  return state.lifts[sh.lift].weight;
}

const sheetLift = () => {
  const sh = ui.sheet;
  return sh.ctx === 'lift' ? sh.lift : exFor(sh.ctx, sh.i).lift;
};

function confirm(opts) {
  ui.sheet = { type: 'confirm', ...opts };
  render();
}

function celebrate(m) {
  startConfetti(m >= 100 ? 2 : m >= 50 ? 1.5 : m >= 25 ? 1.25 : 1);
  if (state.settings.sound) fanfare(m >= 50);
  vibrate([60, 60, 60, 60, 240]);
}

function logSet(ctx, i, s, value) {
  const ex = exFor(ctx, i);
  const before = ex.sets[s];
  ex.sets[s] = value;
  if (ctx !== 'active') return;
  const st = state.settings;
  const allDone = state.active.exercises.every((e) => e.sets.every((v) => v != null));
  const miss = !LIFTS[ex.lift].bodyweight && value != null && value < ex.reps;
  if (allDone || value == null) {
    if (allDone) state.active.rest = null;
  } else if (before == null) {
    startRest(miss ? st.restFailSec : st.restSec);
  } else if (miss && state.active.rest && state.active.rest.dur < st.restFailSec) {
    // Första trycket startade en vanlig vila. Blev det en miss förlängs den.
    state.active.rest.dur = st.restFailSec;
    state.active.rest.fired = false;
  }
}

// ---------- Knapptryck ----------

const actions = {
  tab({ tab }) {
    if (tab === 'history' && ui.tab === 'history') ui.histOpen = null;
    ui.tab = tab;
    ui.sheet = null;
    render();
  },

  // Kom igång
  'start-step'({ lift, d }) {
    const st = state.settings;
    state.lifts[lift].weight = snap(Math.max(st.barKg, state.lifts[lift].weight + Number(d)), st);
    commit();
  },
  'onboard-done'() {
    state.onboarded = true;
    commit();
    askPersist().then((ok) => {
      ui.persisted = ok;
    });
  },

  // Hem
  start() {
    primeAudio();
    const plan = planWorkout(state);
    state.active = {
      id: uid(),
      label: plan.label,
      startedAt: Date.now(),
      endedAt: null,
      exercises: plan.exercises.map((e) => ({ ...e, warm: [] })),
      note: '',
      rest: null,
    };
    ui.warmOpen = {};
    ui.summary = null;
    commit();
  },
  swap() {
    state.rot = advanceRotation(state);
    commit();
  },
  'install-how'() {
    ui.sheet = { type: 'install' };
    render();
  },
  'install-dismiss'() {
    state.meta.installDismissed = true;
    commit();
  },
  'break-drop'({ pct }) {
    for (const id of liftsInProgram(state.settings)) {
      const l = state.lifts[id];
      if (!l) continue;
      l.weight = dropWeight(l.weight, Number(pct), state.settings);
      l.fails = 0;
    }
    state.meta.breakHandledFor = state.history[state.history.length - 1].id;
    commit();
    toast(`Vikterna sänkta ${pct} %`);
  },
  'break-keep'() {
    state.meta.breakHandledFor = state.history[state.history.length - 1].id;
    commit();
  },
  'phase-up'() {
    setPhase(Math.min(3, state.settings.phase + 1));
    commit();
    toast(`Nu kör du fas ${state.settings.phase}`);
  },
  'phase-later'() {
    state.meta.phaseHintAfter = state.history.length + 6;
    commit();
  },

  // Vikt
  weight({ ctx, lift, i }) {
    if (ctx === 'active') ui.sheet = { type: 'weight', ctx, i: Number(i) };
    else if (ctx === 'history') ui.sheet = { type: 'weight', ctx, i: Number(i), id: ui.histOpen };
    else ui.sheet = { type: 'weight', ctx: 'lift', lift };
    render();
  },
  'w-step'({ d }) {
    sheetWeight(currentSheetWeight() + Number(d));
  },
  'w-inc'({ val }) {
    state.lifts[sheetLift()].inc = Number(val);
    commit();
  },
  'sheet-close'() {
    ui.sheet = null;
    ui.pendingImport = null;
    render();
  },

  // Pågående pass och rättning i historiken
  set({ ctx, i, s }) {
    i = Number(i);
    s = Number(s);
    const ex = exFor(ctx, i);
    if (ctx === 'active') primeAudio();
    if (LIFTS[ex.lift].bodyweight) {
      ui.sheet = { type: 'reps', ctx, i, s, id: ui.histOpen };
      render();
      return;
    }
    const v = ex.sets[s];
    // Tomt -> alla reps -> en färre per tryck -> noll -> tomt igen.
    logSet(ctx, i, s, v == null ? ex.reps : v > 0 ? v - 1 : null);
    vibrate(10);
    commit();
  },
  'reps-step'({ d }) {
    const sh = ui.sheet;
    const ex = exFor(sh.ctx, sh.i);
    logSet(sh.ctx, sh.i, sh.s, Math.min(99, Math.max(0, (ex.sets[sh.s] ?? 0) + Number(d))));
    commit();
  },
  'reps-clear'() {
    const sh = ui.sheet;
    logSet(sh.ctx, sh.i, sh.s, null);
    ui.sheet = null;
    commit();
  },
  'warm-toggle'({ i }) {
    i = Number(i);
    ui.warmOpen[i] = !(ui.warmOpen[i] ?? warmOpenDefault(state, i));
    render();
  },
  warm({ i, k }) {
    const ex = activeEx(Number(i));
    ex.warm ??= [];
    ex.warm[Number(k)] = !ex.warm[Number(k)];
    commit();
  },
  'rest-add'({ sec }) {
    const r = state.active?.rest;
    if (!r) return;
    r.dur = Math.max(15, r.dur + Number(sec));
    if (Date.now() < r.startedAt + r.dur * 1000) r.fired = false;
    commit();
  },
  'rest-skip'() {
    if (state.active) state.active.rest = null;
    commit();
  },
  'cancel-ask'() {
    confirm({
      title: 'Avbryta passet?',
      text: 'Det du har loggat i det här passet försvinner.',
      yes: 'Avbryt passet',
      no: 'Fortsätt träna',
      danger: true,
      then: 'cancel-do',
    });
  },
  'cancel-do'() {
    state.active = null;
    ui.sheet = null;
    commit();
  },
  finish() {
    const sets = state.active.exercises.flatMap((e) => e.sets);
    const open = sets.filter((s) => s == null).length;
    if (open === sets.length) {
      confirm({
        title: 'Inget är loggat',
        text: 'Vill du avbryta passet i stället?',
        yes: 'Avbryt passet',
        no: 'Fortsätt träna',
        danger: true,
        then: 'cancel-do',
      });
    } else if (open) {
      confirm({
        title: 'Avsluta passet?',
        text: `${open} set är inte loggade. Lyft med ologgade set behåller sin vikt till nästa gång.`,
        yes: 'Avsluta ändå',
        no: 'Fortsätt träna',
        then: 'finish-do',
      });
    } else actions['finish-do']();
  },
  'finish-do'() {
    const a = state.active;
    const now = Date.now();
    const items = [];
    for (const ex of a.exercises) {
      if (LIFTS[ex.lift].bodyweight) {
        const done = ex.sets.filter((s) => s != null);
        items.push(done.length ? { lift: ex.lift, result: 'bw', reps: done.join(' + ') } : { lift: ex.lift, result: 'none' });
        continue;
      }
      const l = state.lifts[ex.lift];
      const n = nextForLift(l, ex, state.settings);
      items.push({ lift: ex.lift, result: n.result, from: ex.weight, to: n.weight });
      if (n.result !== 'none') {
        l.weight = n.weight;
        l.fails = n.fails;
      }
    }
    // Ett pass som legat öppet över natten får ingen tid, den vore ändå fel.
    const tooLong = now - a.startedAt > 4 * 3600 * 1000;
    state.history.push({
      id: a.id,
      label: a.label,
      startedAt: a.startedAt,
      endedAt: tooLong ? null : now,
      exercises: a.exercises.map(({ lift, weight, reps, sets }) => ({ lift, weight, reps, sets })),
      note: '',
    });
    state.rot = advanceRotation(state);
    state.active = null;
    ui.sheet = null;
    ui.summary = { id: a.id, items, minutes: tooLong ? null : Math.max(1, Math.round((now - a.startedAt) / 60000)) };
    // Firas en gång per milstolpe, precis när pass nummer 10, 25, 50 eller 100 loggas.
    const m = milestoneToCelebrate(state.history.length, state.meta.celebrated);
    if (m) {
      state.meta.celebrated = m;
      ui.party = m;
    }
    commit();
    if (m) celebrate(m);
  },
  'party-done'() {
    ui.party = null;
    stopConfetti();
    render();
  },
  'summary-done'() {
    ui.summary = null;
    render();
  },

  // Historik
  'hist-open'({ id }) {
    ui.histOpen = id;
    render();
  },
  'hist-close'() {
    ui.histOpen = null;
    render();
  },
  'hist-delete-ask'() {
    confirm({
      title: 'Ta bort passet?',
      text: `${fmtDay(histWorkout().startedAt)} försvinner ur loggen. Det går inte att ångra.`,
      yes: 'Ta bort',
      danger: true,
      then: 'hist-delete-do',
    });
  },
  'hist-delete-do'() {
    state.history = state.history.filter((h) => h.id !== ui.histOpen);
    const n = state.history.length;
    state.meta.lastBackupCount = Math.min(state.meta.lastBackupCount, n);
    state.meta.phaseSince = Math.min(state.meta.phaseSince, n);
    ui.histOpen = null;
    ui.sheet = null;
    commit();
  },

  // Utveckling
  'chart-lift'({ lift }) {
    ui.chartLift = lift;
    render();
  },

  // Inställningar
  setting({ key, val }) {
    const st = state.settings;
    if (key === 'phase') setPhase(Number(val));
    else if (key === 'pullAlt') st.pullAlt = val === 'row' ? 'row' : 'powerclean';
    else if (['barKg', 'failLimit', 'resetPct'].includes(key)) st[key] = Number(val);
    if (key === 'barKg') resnapAll();
    commit();
  },
  plate({ p }) {
    const st = state.settings;
    const v = Number(p);
    const next = st.plates.includes(v) ? st.plates.filter((x) => x !== v) : [...st.plates, v].sort((a, b) => b - a);
    if (!next.length) return toast('Minst en skiva måste finnas kvar');
    st.plates = next;
    resnapAll();
    commit();
  },
  'rest-step'({ key, d }) {
    if (key !== 'restSec' && key !== 'restFailSec') return;
    state.settings[key] = Math.min(900, Math.max(30, state.settings[key] + Number(d)));
    commit();
  },
  toggle({ key }) {
    if (key !== 'sound' && key !== 'keepAwake') return;
    state.settings[key] = !state.settings[key];
    if (key === 'sound' && state.settings.sound) {
      primeAudio();
      setTimeout(beep, 150);
    }
    commit();
  },
  async export() {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const res = await saveFile(`pebs-liftlog-${stamp}.json`, exportText(state));
    if (res === 'cancelled') return;
    state.meta.lastBackupAt = Date.now();
    state.meta.lastBackupCount = state.history.length;
    commit();
    toast(res === 'shared' ? 'Backup delad' : 'Backup sparad bland nedladdade filer');
  },
  'import-do'() {
    if (!ui.pendingImport) return;
    keepBeforeImport(state);
    state = ui.pendingImport;
    ui.pendingImport = null;
    ui.sheet = null;
    ui.summary = null;
    ui.histOpen = null;
    commit();
    toast('Backupen är inläst');
  },
  'wipe-ask'() {
    confirm({
      title: 'Nollställa allt?',
      text: 'Alla pass, vikter och inställningar tas bort från den här mobilen. Spara en backup först om du vill kunna ångra dig.',
      yes: 'Nollställ',
      danger: true,
      then: 'wipe-do',
    });
  },
  'wipe-do'() {
    wipe();
    state = defaultState();
    Object.assign(ui, { tab: 'train', sheet: null, summary: null, histOpen: null, warmOpen: {} });
    commit();
  },
  async update() {
    // ?ping går förbi cachen i sw.js. Utan nät får cachen inte tömmas, då startar inte appen.
    try {
      const res = await fetch(`./manifest.webmanifest?ping=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('offline');
    } catch {
      return toast('Ingen uppkoppling. Försök igen när du har nät.');
    }
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch {
      /* cachen töms ändå */
    }
    try {
      if (window.caches) for (const k of await caches.keys()) if (k.startsWith('peb-ss-')) await caches.delete(k);
    } catch {
      /* laddar om ändå */
    }
    location.reload();
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el.dataset, el);
});

// Skrivna värden: vikt, anteckning, importfil.
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.input === 'weight' && ui.sheet?.type === 'weight') {
    const v = parseFloat(el.value.replace(',', '.'));
    if (Number.isFinite(v) && v > 0) sheetWeight(v);
    else render();
  } else if (el.dataset.input === 'import' && el.files?.[0]) {
    el.files[0]
      .text()
      .then((text) => {
        const next = parseImport(text);
        ui.pendingImport = next;
        const n = next.history.length;
        const last = n ? `, det senaste från ${fmtDay(next.history[n - 1].startedAt)}` : '';
        confirm({
          title: 'Läsa in backupen?',
          text: `Den innehåller ${n} pass${last}. Det som finns i appen nu ersätts.`,
          yes: 'Läs in',
          then: 'import-do',
        });
      })
      .catch((err) => toast(err.message || 'Filen gick inte att läsa'));
    el.value = '';
  }
});

document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.input === 'weight') el.style.width = `${Math.max(2, el.value.length)}ch`;
  if (el.dataset.input !== 'note') return;
  const w = state.history.find((h) => h.id === el.dataset.id);
  if (w) {
    w.note = el.value.slice(0, 500);
    save(state);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset?.input === 'weight') e.target.blur();
  if (e.key === 'Escape' && ui.sheet) actions['sheet-close']();
});

// ---------- Kurvan: hårkors och ruta ----------

function bindChart() {
  const el = document.getElementById('chart');
  chartCoords = null;
  if (!el) return;
  const lift = el.dataset.lift;
  const unit = LIFTS[lift].bodyweight ? 'reps' : 'kg';
  const chart = buildChart(seriesFor(state, lift), { unit, dateLabel: fmtShort });
  if (!chart) return;
  chartCoords = chart.coords;
  const tip = document.getElementById('ch-tip');
  const cross = document.getElementById('ch-cross');
  const focus = document.getElementById('ch-focus');
  let index = -1;

  const show = (i) => {
    index = Math.min(chartCoords.length - 1, Math.max(0, i));
    const c = chartCoords[index];
    cross.setAttribute('x1', c.x);
    cross.setAttribute('x2', c.x);
    cross.setAttribute('visibility', 'visible');
    focus.setAttribute('cx', c.x);
    focus.setAttribute('cy', c.y);
    focus.setAttribute('visibility', 'visible');
    tip.querySelector('b').textContent = `${kg(c.v)} ${unit}`;
    tip.querySelector('span').textContent = fmtDay(c.t) + (c.miss ? ', missade reps' : '');
    const pct = (c.x / chart.width) * 100;
    tip.style.left = `${pct}%`;
    tip.dataset.side = pct < 28 ? 'left' : pct > 72 ? 'right' : 'mid';
    tip.hidden = false;
  };
  const hide = () => {
    index = -1;
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    focus.setAttribute('visibility', 'hidden');
  };
  const fromPointer = (e) => {
    const rect = el.querySelector('svg').getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * chart.width;
    let best = 0;
    chartCoords.forEach((c, i) => {
      if (Math.abs(c.x - x) < Math.abs(chartCoords[best].x - x)) best = i;
    });
    show(best);
  };

  el.addEventListener('pointerdown', fromPointer);
  el.addEventListener('pointermove', fromPointer);
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') hide();
  });
  el.addEventListener('blur', hide);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(index < 0 ? chartCoords.length - 1 : index - 1);
    else if (e.key === 'ArrowRight') show(index < 0 ? 0 : index + 1);
    else return;
    e.preventDefault();
  });
}

// ---------- Ny version ----------

// När en ny version har installerats laddar appen om sig själv, så att den syns direkt
// och inte först nästa gång appen öppnas. Det väntar tills det inte stör: inte mitt i
// ett pass (ljudet till vilotimern skulle tystna), och inte medan en ruta eller
// sammanfattningen visas.
let updateReady = false;
let reloading = false;

function reloadIfUpdated() {
  if (!updateReady || reloading) return;
  if (!state.onboarded || state.active || ui.sheet || ui.summary || ui.party || ui.pendingImport) return;
  reloading = true;
  try {
    // Kommer ihåg fliken och hoppar över startanimationen efter omladdningen.
    sessionStorage.setItem('peb-ss:reload', ui.tab);
  } catch {
    /* laddar om ändå */
  }
  location.reload();
}

// ---------- Start ----------

try {
  const tab = sessionStorage.getItem('peb-ss:reload');
  sessionStorage.removeItem('peb-ss:reload');
  if (['train', 'history', 'progress', 'settings'].includes(tab)) ui.tab = tab;
} catch {
  /* börjar på första fliken */
}

render();

if (state.onboarded) {
  askPersist().then((ok) => {
    ui.persisted = ok;
    if (ui.tab === 'settings') render();
  });
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  // Första gången appen öppnas finns ingen tidigare version att byta från. Då behövs ingen omladdning.
  const hadVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion) return;
    updateReady = true;
    reloadIfUpdated();
  });
  document.addEventListener('visibilitychange', reloadIfUpdated);
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
