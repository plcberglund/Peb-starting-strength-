// Alla vyer. Varje funktion tar state och returnerar HTML som text.
// Text som användaren själv skrivit (anteckningar) går alltid genom esc().

import {
  LIFTS,
  PHASE_INFO,
  planWorkout,
  warmups,
  loadable,
  outcome,
  liftsInProgram,
  incrementOptions,
  minJump,
  breakDrop,
  liftStats,
} from './program.js';
import { esc, kg, signed, mmss, fmtDay, fmtMonth, fmtShort, daysBetween, weekStart, relDay } from './util.js';
import { ALL_PLATES } from './store.js';
import { buildChart } from './chart.js';
import { isStandalone, isIOS, wakeLockSupported } from './device.js';

export const VERSION = '1.0.0';

// ---------- Små byggstenar ----------

const ICONS = {
  train:
    '<path d="M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  history:
    '<path d="M5 6h14M5 12h14M5 18h9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  progress:
    '<path d="M4 18l5-6 4 3 7-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  settings:
    '<path d="M4 7h10M18 7h2M4 17h2M10 17h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="7" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="17" r="2" fill="none" stroke="currentColor" stroke-width="2"/>',
};

const TABS = [
  ['train', 'Träna'],
  ['history', 'Historik'],
  ['progress', 'Utveckling'],
  ['settings', 'Inställningar'],
];

const scheme = (ex) => (LIFTS[ex.lift].bodyweight ? `${ex.sets.length} × max` : `${ex.sets.length} × ${ex.reps}`);

const perSideText = (weight, settings) => {
  const { perSide } = loadable(weight, settings.barKg, settings.plates);
  return perSide.length ? perSide.map(kg).join(' + ') : 'tom stång';
};

const setsText = (ex) =>
  ex.sets
    .map((s) => (s == null ? '<i class="na">–</i>' : !LIFTS[ex.lift].bodyweight && s < ex.reps ? `<i class="miss">${s}</i>` : s))
    .join(' ');

/** Senaste loggade passet för ett lyft. */
export function lastFor(state, lift) {
  for (let i = state.history.length - 1; i >= 0; i--) {
    const ex = state.history[i].exercises.find((e) => e.lift === lift && outcome(e) !== 'skipped');
    if (ex) return { ex, workout: state.history[i] };
  }
  return null;
}

const weekCount = (state, now = Date.now()) => state.history.filter((w) => w.startedAt >= weekStart(now)).length;

function weekDots(n) {
  const dots = [0, 1, 2].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  return `<div class="week" aria-label="${n} av 3 pass den här veckan"><span class="dots">${dots}</span><span>${Math.min(n, 9)} av 3 i veckan</span></div>`;
}

function seg(key, options, current, act = 'setting') {
  return `<div class="seg" role="group">${options
    .map(
      ([val, label]) =>
        `<button type="button" data-act="${act}" data-key="${key}" data-val="${val}" aria-pressed="${val === current}">${label}</button>`,
    )
    .join('')}</div>`;
}

// ---------- Ram ----------

export function renderApp(state, ui) {
  if (!state.onboarded) return `<main class="view" data-view="onboarding">${onboarding(state)}</main>`;
  let key = ui.tab;
  let body;
  if (ui.tab === 'train') {
    if (ui.summary) [key, body] = ['summary', summary(state, ui)];
    else if (state.active) [key, body] = ['workout', workout(state, ui)];
    else body = home(state, ui);
  } else if (ui.tab === 'history') {
    const w = ui.histOpen && state.history.find((h) => h.id === ui.histOpen);
    if (w) [key, body] = ['hist-detail', historyDetail(state, w)];
    else body = history(state);
  } else if (ui.tab === 'progress') body = progress(state, ui);
  else body = settings(state, ui);

  const rest = state.active?.rest ? restBar() : '';
  const tabs = TABS.map(
    ([id, label]) =>
      `<button type="button" class="tab" data-act="tab" data-tab="${id}" aria-current="${ui.tab === id ? 'page' : 'false'}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id]}</svg>
        <span>${label}</span>${id === 'train' && state.active ? '<i class="live"></i>' : ''}
      </button>`,
  ).join('');

  return `<main class="view${rest ? ' has-rest' : ''}" data-view="${key}">${body}</main>${rest}<nav class="tabs">${tabs}</nav>${ui.party ? party(state, ui.party) : ''}`;
}

// ---------- Firandet vid 10, 25, 50 och 100 pass ----------

const PARTY = {
  10: {
    title: 'Tio pass, Peb!',
    lead: () => 'De flesta lägger av långt innan hit. Det gjorde inte du.',
    next: 'Vidare mot 25',
  },
  25: {
    title: '25 pass, Peb!',
    lead: (span) => `${span} sedan första passet. Det här är en vana nu, inget försök.`,
    next: 'Vidare mot 50',
  },
  50: {
    title: 'Femtio pass, Peb!',
    lead: (span) => `Femtio gånger under stången på ${span.toLowerCase()}. Kolla kurvan en gång till, den är din.`,
    next: 'Vidare mot 100',
  },
  100: {
    title: 'Hundra pass, Peb!',
    lead: (span) => `Hundra gånger valde du gymmet före soffan. ${span} av ren envishet.`,
    next: 'Fortsätt lyfta',
  },
};

const thousands = new Intl.NumberFormat('sv-SE');

/** Jämförelse som växer med vikten: bilar, elefanter, blåvalar. */
function likeText(tons) {
  const whales = tons / 150;
  if (whales >= 0.8) return whales < 1.5 ? ' Det är ungefär en blåval.' : ` Det är ungefär ${Math.round(whales)} blåvalar.`;
  const elephants = Math.round(tons / 5);
  if (elephants >= 2) return ` Det är ungefär ${elephants} elefanter.`;
  if (elephants === 1) return ' Det är ungefär en elefant.';
  const cars = Math.round(tons / 1.5);
  return cars >= 2 ? ` Det är ungefär ${cars} personbilar.` : '';
}

function party(state, m) {
  const text = PARTY[m] ?? PARTY[10];
  const stats = liftStats(state.history);
  const tons = stats.kg / 1000;
  const amount = tons >= 1 ? `${tons.toFixed(1).replace('.', ',')} ton` : `${kg(Math.round(stats.kg))} kg`;

  const first = state.history[0];
  const days = first ? daysBetween(first.startedAt, Date.now()) : 0;
  const span = days >= 14 ? `${Math.round(days / 7)} veckor` : `${Math.max(1, days)} dagar`;

  // Varje milstolpe lägger till en ny siffra.
  const tiles = [];
  if (m >= 25 && stats.heaviest) {
    tiles.push(`<div><b>${kg(stats.heaviest.weight)} kg</b><span>tyngsta lyftet, ${LIFTS[stats.heaviest.lift].name.toLowerCase()}</span></div>`);
  }
  if (m >= 50) tiles.push(`<div><b>${thousands.format(stats.reps)}</b><span>reps i arbetsseten</span></div>`);
  if (m >= 100 && stats.ms >= 3600000) tiles.push(`<div><b>${Math.round(stats.ms / 3600000)} timmar</b><span>i gymmet</span></div>`);

  const gains = Object.keys(LIFTS)
    .filter((id) => !LIFTS[id].bodyweight)
    .map((id) => {
      const pts = seriesFor(state, id);
      return pts.length > 1 ? { id, diff: Math.round((pts[pts.length - 1].v - pts[0].v) * 100) / 100 } : null;
    })
    .filter((x) => x && x.diff > 0)
    .map((x) => `<li><span>${LIFTS[x.id].name}</span><b>${signed(x.diff)} kg</b></li>`)
    .join('');

  return `<div class="party" role="dialog" aria-modal="true" aria-label="${m} pass loggade">
    <div class="party-scroll">
      <div class="party-box">
        <div class="party-num${m >= 100 ? ' wide' : ''}">${m}</div>
        <h2>${text.title}</h2>
        <p class="party-lead">${text.lead(span)}</p>
        <div class="party-fact"><b>${amount}</b><span>har du lyft sammanlagt.${likeText(tons)}</span></div>
        ${tiles.length ? `<div class="party-tiles">${tiles.join('')}</div>` : ''}
        ${gains ? `<ul class="party-gains">${gains}</ul>` : ''}
      </div>
    </div>
    <div class="party-foot"><button type="button" class="btn primary big" data-act="party-done">${text.next}</button></div>
  </div>`;
}

function restBar() {
  return `<div class="rest" id="rest" role="timer">
    <div class="rest-track"><i id="rest-fill"></i></div>
    <div class="rest-row">
      <div class="rest-read"><span id="rest-label">Vila</span><b id="rest-time">0:00</b></div>
      <div class="rest-btns">
        <button type="button" data-act="rest-add" data-sec="-30" aria-label="30 sekunder kortare">−30</button>
        <button type="button" data-act="rest-add" data-sec="30" aria-label="30 sekunder längre">+30</button>
        <button type="button" class="strong" data-act="rest-skip">Klar</button>
      </div>
    </div>
  </div>`;
}

// ---------- Kom igång ----------

function onboarding(state) {
  const rows = ['squat', 'press', 'bench', 'deadlift']
    .map((id) => {
      const l = state.lifts[id];
      return `<div class="start-row">
        <div><b>${LIFTS[id].name}</b><span class="muted">${LIFTS[id].sets} × ${LIFTS[id].reps}</span></div>
        <div class="stepper">
          <button type="button" data-act="start-step" data-lift="${id}" data-d="-2.5" aria-label="Minska ${LIFTS[id].name}">−</button>
          <button type="button" class="stepper-val" data-act="weight" data-lift="${id}"><b>${kg(l.weight)}</b> kg</button>
          <button type="button" data-act="start-step" data-lift="${id}" data-d="2.5" aria-label="Öka ${LIFTS[id].name}">+</button>
        </div>
      </div>`;
    })
    .join('');

  return `<header class="hero">
      <div class="eyebrow">Pebs Liftlog</div>
      <h1>Vad börjar du på?</h1>
      <p class="lead">Välj en vikt du klarar med god marginal. Den höjs efter varje pass där du får alla set.</p>
    </header>
    <section class="card">${rows}</section>
    <section class="card">
      <div class="field"><label>Stången väger</label>${seg('barKg', [[20, '20 kg'], [15, '15 kg'], [10, '10 kg']], state.settings.barKg)}</div>
    </section>
    <p class="note">Tre pass i veckan med en vilodag emellan. Allt går att ändra senare under Inställningar.</p>
    <button type="button" class="btn primary big" data-act="onboard-done">Kör igång</button>`;
}

// ---------- Hem ----------

function banners(state) {
  const out = [];
  const { meta, history: hist, settings: st } = state;
  const last = hist[hist.length - 1];

  if (!isStandalone() && !meta.installDismissed) {
    out.push(`<div class="banner">
      <p><b>Lägg appen på hemskärmen.</b> I en vanlig flik kan mobilen rensa loggen efter en vecka utan besök.</p>
      <div class="banner-btns"><button type="button" class="btn small" data-act="install-how">Visa hur</button><button type="button" class="btn small ghost" data-act="install-dismiss">Stäng</button></div>
    </div>`);
  }

  if (last) {
    const days = daysBetween(last.startedAt, Date.now());
    const drop = breakDrop(days);
    if (drop && meta.breakHandledFor !== last.id) {
      out.push(`<div class="banner">
        <p><b>${days} dagar sen sist.</b> Efter ett sånt uppehåll brukar det löna sig att sänka vikterna ${drop} % och jobba sig upp igen.</p>
        <div class="banner-btns"><button type="button" class="btn small" data-act="break-drop" data-pct="${drop}">Sänk ${drop} %</button><button type="button" class="btn small ghost" data-act="break-keep">Behåll vikterna</button></div>
      </div>`);
    }
  }

  const sinceBackup = hist.length - meta.lastBackupCount;
  if (sinceBackup >= 6) {
    out.push(`<div class="banner">
      <p><b>${sinceBackup} pass sedan senaste backup.</b> Loggen finns bara i den här mobilen.</p>
      <div class="banner-btns"><button type="button" class="btn small" data-act="export">Spara backup</button></div>
    </div>`);
  }

  const inPhase = hist.length - meta.phaseSince;
  if (hist.length >= meta.phaseHintAfter && ((st.phase === 1 && inPhase >= 6) || (st.phase === 2 && inPhase >= 12))) {
    const text =
      st.phase === 1
        ? '<b>Börjar marklyft varje pass bli tungt?</b> Fas 2 kör marklyft och frivändning varannan gång.'
        : '<b>Tar marklyften ut sin rätt?</b> Fas 3 glesar ut dem och lägger in chins.';
    out.push(`<div class="banner">
      <p>${text}</p>
      <div class="banner-btns"><button type="button" class="btn small" data-act="phase-up">Byt till fas ${st.phase + 1}</button><button type="button" class="btn small ghost" data-act="phase-later">Inte än</button></div>
    </div>`);
  }

  return out.slice(0, 2).join('');
}

function home(state) {
  const plan = planWorkout(state);
  const last = state.history[state.history.length - 1];

  const rows = plan.exercises
    .map((ex) => {
      const def = LIFTS[ex.lift];
      const prev = lastFor(state, ex.lift);
      const prevLine = prev
        ? def.bodyweight
          ? `Sist ${setsText(prev.ex)} reps`
          : `Sist ${kg(prev.ex.weight)} kg · ${setsText(prev.ex)}`
        : def.bodyweight
          ? 'Så många du orkar'
          : 'Startvikt';
      if (def.bodyweight) {
        return `<li><div class="plan-row"><div class="plan-main"><b>${def.name}</b><span class="muted">${scheme(ex)}</span><span class="prev">${prevLine}</span></div><div class="plan-w"><b>Kroppsvikt</b></div></div></li>`;
      }
      let delta = '';
      if (prev) {
        const d = Math.round((ex.weight - prev.ex.weight) * 100) / 100;
        delta = d > 0 ? `<span class="delta up">${signed(d)}</span>` : d < 0 ? `<span class="delta down">${signed(d)}</span>` : '<span class="delta">samma</span>';
      }
      return `<li><button type="button" class="plan-row" data-act="weight" data-lift="${ex.lift}" aria-label="${def.name}, ${kg(ex.weight)} kg. Tryck för att ändra">
        <div class="plan-main"><b>${def.name}</b><span class="muted">${scheme(ex)}</span><span class="prev">${prevLine}</span></div>
        <div class="plan-w"><b>${kg(ex.weight)}<small> kg</small></b>${delta}</div>
      </button></li>`;
    })
    .join('');

  return `<header class="hero">
      <div class="hero-top"><div class="eyebrow">Nästa pass</div>${weekDots(weekCount(state))}</div>
      <h1>Pass ${plan.label}</h1>
      <p class="lead">${last ? `Senaste passet var ${relDay(last.startedAt)}.` : 'Första passet. Tryck på en vikt om du vill ändra den.'}</p>
    </header>
    ${banners(state)}
    <ul class="plan card">${rows}</ul>
    <button type="button" class="btn primary big" data-act="start">Starta pass</button>
    <button type="button" class="btn ghost" data-act="swap">Byt till nästa pass i ordningen</button>`;
}

// ---------- Pågående pass ----------

function setButton(ex, i, s, ctx) {
  const v = ex.sets[s];
  const bw = LIFTS[ex.lift].bodyweight;
  let cls = 'set';
  let text;
  if (v == null) text = bw ? '+' : ex.reps;
  else {
    cls += bw || v >= ex.reps ? ' done' : ' miss';
    text = v;
  }
  const label = v == null ? `Set ${s + 1}, inte loggat` : `Set ${s + 1}, ${v} reps`;
  return `<button type="button" class="${cls}" data-act="set" data-ctx="${ctx}" data-i="${i}" data-s="${s}" aria-label="${label}">${text}</button>`;
}

/** Uppvärmningen är utfälld för nästa övning på tur och fälls ihop när första arbetssetet är loggat. */
export function warmOpenDefault(state, i) {
  const exs = state.active.exercises;
  return i === exs.findIndex((e) => outcome(e) === 'skipped');
}

function exerciseCard(state, ex, i, ui) {
  const def = LIFTS[ex.lift];
  const st = state.settings;
  const res = outcome(ex);
  const sets = ex.sets.map((_, s) => setButton(ex, i, s, 'active')).join('');

  let warm = '';
  if (!def.bodyweight) {
    const list = warmups(ex.lift, ex.weight, st);
    if (list.length) {
      const done = (ex.warm || []).filter(Boolean).length;
      const open = ui.warmOpen[i] ?? warmOpenDefault(state, i);
      const rows = open
        ? `<ul class="warm-list">${list
            .map(
              (w, k) => `<li><button type="button" class="warm-row${ex.warm?.[k] ? ' done' : ''}" data-act="warm" data-i="${i}" data-k="${k}">
                <i class="check"></i><b>${kg(w.weight)} kg</b><span>${w.sets > 1 ? `${w.sets} × ${w.reps}` : `${w.reps} reps`}</span><span class="muted">${perSideText(w.weight, st)}</span>
              </button></li>`,
            )
            .join('')}</ul>`
        : '';
      warm = `<div class="warm"><button type="button" class="warm-toggle" data-act="warm-toggle" data-i="${i}" aria-expanded="${open}">
          <span>Uppvärmning</span><span class="muted">${done} av ${list.length}</span><i class="chev"></i>
        </button>${rows}</div>`;
    }
  }

  const weight = def.bodyweight
    ? '<div class="wbtn static"><b>Kroppsvikt</b></div>'
    : `<button type="button" class="wbtn" data-act="weight" data-ctx="active" data-i="${i}" aria-label="${kg(ex.weight)} kg. Tryck för att ändra"><b>${kg(ex.weight)}</b><span>kg</span></button>`;

  return `<section class="card ex ${res}">
    <div class="ex-top">
      <div><h2>${def.name}</h2><div class="muted">${scheme(ex)}${def.bodyweight ? '' : ` · per sida ${perSideText(ex.weight, st)}`}</div></div>
      ${weight}
    </div>
    ${warm}
    <div class="sets">${sets}</div>
  </section>`;
}

function workout(state, ui) {
  const a = state.active;
  const cards = a.exercises.map((ex, i) => exerciseCard(state, ex, i, ui)).join('');
  const anyLogged = a.exercises.some((e) => e.sets.some((s) => s != null));
  const allDone = a.exercises.every((e) => e.sets.every((s) => s != null));
  return `<header class="wk-head">
      <div><div class="eyebrow">Pass ${a.label} pågår</div><div class="clock" id="elapsed">${mmss((Date.now() - a.startedAt) / 1000)}</div></div>
      <button type="button" class="btn small ghost" data-act="cancel-ask">Avbryt</button>
    </header>
    ${anyLogged ? '' : '<p class="note">Tryck på en cirkel när setet är gjort. Fick du färre reps trycker du igen tills siffran stämmer.</p>'}
    ${cards}
    <button type="button" class="btn big ${allDone ? 'primary' : ''}" data-act="finish">Avsluta pass</button>`;
}

// ---------- Sammanfattning ----------

function summary(state, ui) {
  const s = ui.summary;
  const w = state.history.find((h) => h.id === s.id);
  const limit = state.settings.failLimit === 3 ? 'Tredje' : 'Andra';
  const rows = s.items
    .map((it) => {
      const def = LIFTS[it.lift];
      let text;
      let right;
      if (it.result === 'none') {
        text = 'Hoppades över';
        right = '<span class="muted">ingen ändring</span>';
      } else if (def.bodyweight) {
        text = 'Loggat';
        right = `<b>${it.reps}</b><span class="muted">reps</span>`;
      } else if (it.result === 'up') {
        text = 'Alla set klara';
        right = `<b class="up">${kg(it.to)} kg</b><span class="muted">${signed(it.to - it.from)} nästa gång</span>`;
      } else if (it.result === 'repeat') {
        text = 'Missade reps. Samma vikt nästa gång.';
        right = `<b>${kg(it.to)} kg</b><span class="muted">samma</span>`;
      } else if (it.result === 'reset') {
        text = `${limit} missen i rad. Vikten sänks så att du kan ta ny fart.`;
        right = `<b class="down">${kg(it.to)} kg</b><span class="muted">${signed(it.to - it.from)} nästa gång</span>`;
      } else {
        text = 'Alla set loggades inte. Samma vikt nästa gång.';
        right = `<b>${kg(it.to)} kg</b><span class="muted">samma</span>`;
      }
      return `<li class="sum-row"><div><b>${def.name}</b><span class="muted">${text}</span></div><div class="sum-next">${right}</div></li>`;
    })
    .join('');

  const missed = s.items.some((it) => it.result === 'repeat' || it.result === 'reset');
  const tip = missed
    ? `<section class="card tip"><h3>Innan nästa pass</h3><p>Vilade du minst fem minuter mellan de tunga seten? Är höjningen för stor? Har du ätit och sovit ordentligt? Det är de tre vanligaste skälen till en miss.</p></section>`
    : '';

  return `<header class="hero">
      <div class="hero-top"><div class="eyebrow">Klart</div>${weekDots(weekCount(state))}</div>
      <h1>Pass ${w?.label ?? ''} loggat</h1>
      <p class="lead">${s.minutes ? `${s.minutes} minuter. ` : ''}Så här ser nästa gång ut.</p>
    </header>
    <ul class="card sum">${rows}</ul>
    ${tip}
    <section class="card"><div class="field"><label for="sum-note">Anteckning</label>
      <textarea id="sum-note" rows="2" maxlength="500" placeholder="Hur kändes det?" data-input="note" data-id="${s.id}">${esc(w?.note)}</textarea></div></section>
    <button type="button" class="btn primary big" data-act="summary-done">Klar</button>`;
}

// ---------- Historik ----------

const minutes = (w) => (w.endedAt ? Math.max(1, Math.round((w.endedAt - w.startedAt) / 60000)) : null);

function history(state) {
  if (!state.history.length) {
    return `<header class="hero"><h1>Historik</h1></header>
      <div class="empty"><p>Inga pass än. De hamnar här när du har kört det första.</p></div>`;
  }
  let out = '<header class="hero"><h1>Historik</h1></header>';
  let month = '';
  for (let i = state.history.length - 1; i >= 0; i--) {
    const w = state.history[i];
    const m = fmtMonth(w.startedAt);
    if (m !== month) {
      out += `<h3 class="month">${m}</h3>`;
      month = m;
    }
    const min = minutes(w);
    const lines = w.exercises
      .filter((e) => outcome(e) !== 'skipped')
      .map(
        (e) =>
          `<div class="hist-line"><span>${LIFTS[e.lift].name}</span><span class="hist-w">${LIFTS[e.lift].bodyweight ? '' : `${kg(e.weight)} kg`}</span><span class="hist-sets">${setsText(e)}</span></div>`,
      )
      .join('');
    out += `<button type="button" class="card hist" data-act="hist-open" data-id="${esc(w.id)}">
      <div class="hist-head"><b>${fmtDay(w.startedAt)}</b><span class="muted">Pass ${w.label}${min ? ` · ${min} min` : ''}</span></div>
      ${lines || '<div class="muted">Inget loggat</div>'}
      ${w.note ? `<p class="hist-note">${esc(w.note)}</p>` : ''}
    </button>`;
  }
  return out;
}

function historyDetail(state, w) {
  const cards = w.exercises
    .map((ex, i) => {
      const def = LIFTS[ex.lift];
      const sets = ex.sets.map((_, s) => setButton(ex, i, s, 'history')).join('');
      const weight = def.bodyweight
        ? '<div class="wbtn static"><b>Kroppsvikt</b></div>'
        : `<button type="button" class="wbtn" data-act="weight" data-ctx="history" data-i="${i}" aria-label="${kg(ex.weight)} kg. Tryck för att ändra"><b>${kg(ex.weight)}</b><span>kg</span></button>`;
      return `<section class="card ex"><div class="ex-top"><div><h2>${def.name}</h2><div class="muted">${scheme(ex)}</div></div>${weight}</div><div class="sets">${sets}</div></section>`;
    })
    .join('');
  const min = minutes(w);
  return `<header class="wk-head">
      <button type="button" class="btn small ghost back" data-act="hist-close">‹ Historik</button>
    </header>
    <header class="hero"><h1>${fmtDay(w.startedAt)}</h1><p class="lead">Pass ${w.label}${min ? `, ${min} minuter` : ''}. Tryck på en cirkel eller en vikt för att rätta.</p></header>
    ${cards}
    <section class="card"><div class="field"><label for="hist-note">Anteckning</label>
      <textarea id="hist-note" rows="2" maxlength="500" data-input="note" data-id="${esc(w.id)}">${esc(w.note)}</textarea></div></section>
    <p class="note">Ändringar här rättar loggen. Vikten för nästa pass ändrar du på Träna.</p>
    <button type="button" class="btn danger" data-act="hist-delete-ask">Ta bort passet</button>`;
}

// ---------- Utveckling ----------

/** Punkter till kurvan för ett lyft. */
export function seriesFor(state, lift) {
  const bw = LIFTS[lift].bodyweight;
  const pts = [];
  for (const w of state.history) {
    const ex = w.exercises.find((e) => e.lift === lift);
    if (!ex) continue;
    const res = outcome(ex);
    if (res === 'skipped') continue;
    const v = bw ? Math.max(...ex.sets.filter((s) => s != null)) : ex.weight;
    pts.push({ t: w.startedAt, v, miss: res === 'fail', sets: setsText(ex) });
  }
  return pts;
}

function progress(state, ui) {
  const lifts = [...new Set([...liftsInProgram(state.settings), ...state.history.flatMap((w) => w.exercises.map((e) => e.lift))])];
  const ordered = Object.keys(LIFTS).filter((id) => lifts.includes(id));
  const lift = ordered.includes(ui.chartLift) ? ui.chartLift : ordered[0];
  const def = LIFTS[lift];
  const unit = def.bodyweight ? 'reps' : 'kg';
  const pts = seriesFor(state, lift);
  const chips = `<div class="chips" role="group" aria-label="Välj lyft">${ordered
    .map((id) => `<button type="button" class="chip" data-act="chart-lift" data-lift="${id}" aria-pressed="${id === lift}">${LIFTS[id].name}</button>`)
    .join('')}</div>`;

  if (!pts.length) {
    return `<header class="hero"><h1>Utveckling</h1></header>${chips}
      <div class="empty"><p>Kurvan för ${def.name.toLowerCase()} ritas när du har loggat det första passet.</p></div>`;
  }

  const first = pts[0];
  const last = pts[pts.length - 1];
  const best = Math.max(...pts.map((p) => p.v));
  const chart = buildChart(pts, { unit, dateLabel: fmtShort });
  const anyMiss = pts.some((p) => p.miss);
  const rows = pts
    .slice(-8)
    .reverse()
    .map((p) => `<tr><td>${fmtDay(p.t)}</td><td class="num">${def.bodyweight ? '' : `${kg(p.v)} kg`}</td><td class="num">${p.sets}</td></tr>`)
    .join('');

  return `<header class="hero"><h1>Utveckling</h1></header>
    ${chips}
    <section class="card">
      <div class="stats">
        <div><span>Nu</span><b>${kg(last.v)}<small> ${unit}</small></b></div>
        <div><span>Start</span><b>${kg(first.v)}<small> ${unit}</small></b></div>
        <div><span>Ökning</span><b>${signed(Math.round((last.v - first.v) * 100) / 100)}<small> ${unit}</small></b></div>
        <div><span>Bäst</span><b>${kg(best)}<small> ${unit}</small></b></div>
      </div>
      <div class="chart" id="chart" data-lift="${lift}" tabindex="0" aria-label="Kurva för ${def.name}. Dra fingret över den för att se varje pass.">
        ${chart.svg}
        <div class="ch-tip" id="ch-tip" hidden><b></b><span></span></div>
      </div>
      ${anyMiss ? '<p class="legend"><svg viewBox="0 0 12 12" aria-hidden="true"><circle class="ch-dot miss" cx="6" cy="6" r="4"/></svg> Ihålig punkt betyder missade reps</p>' : ''}
    </section>
    <section class="card">
      <h3>Senaste passen</h3>
      <table class="tbl"><thead><tr><th>Dag</th><th class="num">Vikt</th><th class="num">Reps</th></tr></thead><tbody>${rows}</tbody></table>
    </section>`;
}

// ---------- Inställningar ----------

const restLabel = (sec) => mmss(sec);

function settings(state, ui) {
  const st = state.settings;
  const { meta } = state;
  const liftRows = liftsInProgram(st)
    .filter((id) => !LIFTS[id].bodyweight)
    .map((id) => {
      const l = state.lifts[id];
      return `<li><button type="button" class="row" data-act="weight" data-lift="${id}">
        <span><b>${LIFTS[id].name}</b><span class="muted">höjs ${kg(l.inc)} kg per pass</span></span>
        <span class="row-val">${kg(l.weight)} kg<i class="chev right"></i></span>
      </button></li>`;
    })
    .join('');

  const plates = ALL_PLATES.map(
    (p) => `<button type="button" class="chip" data-act="plate" data-p="${p}" aria-pressed="${st.plates.includes(p)}">${kg(p)}</button>`,
  ).join('');

  const stepRow = (key, label) => `<div class="field inline"><label>${label}</label>
    <div class="stepper"><button type="button" data-act="rest-step" data-key="${key}" data-d="-30" aria-label="Kortare">−</button><span class="stepper-val"><b>${restLabel(st[key])}</b></span><button type="button" data-act="rest-step" data-key="${key}" data-d="30" aria-label="Längre">+</button></div></div>`;

  const toggle = (key, label, hint) => `<button type="button" class="row toggle" data-act="toggle" data-key="${key}" role="switch" aria-checked="${st[key]}">
      <span><b>${label}</b>${hint ? `<span class="muted">${hint}</span>` : ''}</span><i class="switch"></i></button>`;

  const backupLine = meta.lastBackupAt
    ? `Senaste backup ${relDay(meta.lastBackupAt)}, ${state.history.length - meta.lastBackupCount} pass sedan dess.`
    : 'Ingen backup sparad än.';

  const storage = ui.persisted
    ? 'Mobilen har lovat att inte rensa loggen.'
    : isStandalone()
      ? 'Appen körs från hemskärmen.'
      : 'Appen körs i en vanlig flik. Lägg den på hemskärmen så ligger loggen säkrare.';

  return `<header class="hero"><h1>Inställningar</h1></header>

    <section class="card">
      <h3>Program</h3>
      <div class="field"><label>Fas</label>${seg('phase', [[1, 'Fas 1'], [2, 'Fas 2'], [3, 'Fas 3']], st.phase)}
        <p class="hint">${PHASE_INFO[st.phase]} Knäböj varje pass, militärpress och bänkpress varannan gång.</p></div>
      ${
        st.phase > 1
          ? `<div class="field"><label>Frivändning eller rodd</label>${seg('pullAlt', [['powerclean', 'Frivändning'], ['row', 'Rodd']], st.pullAlt)}
        <p class="hint">Programmet föreskriver frivändning. Rodd är ett avsteg för den som inte kan frivända säkert.</p></div>`
          : ''
      }
    </section>

    <section class="card">
      <h3>Vikter</h3>
      <ul class="rows">${liftRows}</ul>
      <p class="hint">Tryck på ett lyft för att ändra nästa vikt eller hur mycket den höjs.</p>
    </section>

    <section class="card">
      <h3>Utrustning</h3>
      <div class="field"><label>Stången väger</label>${seg('barKg', [[20, '20 kg'], [15, '15 kg'], [10, '10 kg']], st.barKg)}</div>
      <div class="field"><label>Skivor som finns i gymmet</label><div class="chips wrap">${plates}</div>
        <p class="hint">Minsta höjning blir ${kg(minJump(st.plates))} kg. Militärpressen brukar behöva skivor på 0,5 kg för att fortsätta uppåt.</p></div>
    </section>

    <section class="card">
      <h3>Vila</h3>
      ${stepRow('restSec', 'Efter ett klarat set')}
      ${stepRow('restFailSec', 'Efter en miss')}
      ${toggle('sound', 'Pip när vilan är slut', 'Hörs inte om mobilen står på ljudlös')}
      ${wakeLockSupported() ? toggle('keepAwake', 'Håll skärmen tänd under passet', '') : ''}
    </section>

    <section class="card">
      <h3>När det tar stopp</h3>
      <div class="field"><label>Sänk vikten efter</label>${seg('failLimit', [[2, '2 missar i rad'], [3, '3 missar i rad']], st.failLimit)}</div>
      <div class="field"><label>Sänk med</label>${seg('resetPct', [[5, '5 %'], [10, '10 %']], st.resetPct)}</div>
    </section>

    <section class="card">
      <h3>Backup</h3>
      <p class="hint">${backupLine} Loggen finns bara i den här mobilen, så spara en fil då och då.</p>
      <div class="btn-row">
        <button type="button" class="btn" data-act="export">Spara backup</button>
        <label class="btn">Läs in backup<input type="file" accept=".json,.txt,application/json,text/plain" data-input="import" hidden></label>
      </div>
      <p class="hint">${storage}</p>
    </section>

    <section class="card">
      <h3>Appen</h3>
      <div class="btn-col">
        <button type="button" class="btn" data-act="update">Sök efter ny version</button>
        ${isStandalone() ? '' : '<button type="button" class="btn" data-act="install-how">Lägg på hemskärmen</button>'}
        <button type="button" class="btn danger" data-act="wipe-ask">Nollställ allt</button>
      </div>
      <p class="hint">Version ${VERSION}</p>
    </section>`;
}

// ---------- Ark som glider upp nerifrån ----------

const PLATE_H = { 25: 66, 20: 66, 15: 58, 10: 50, 5: 40, 2.5: 32, 1.25: 26, 0.5: 20, 0.25: 16 };
const PLATE_W = { 25: 13, 20: 11, 15: 10, 10: 9, 5: 8, 2.5: 7, 1.25: 6, 0.5: 5, 0.25: 5 };

function barbell(perSide) {
  let x = 44;
  const rects = perSide
    .map((p) => {
      const h = PLATE_H[p] ?? 30;
      const w = PLATE_W[p] ?? 7;
      const r = `<rect class="plate${p >= 20 ? ' big' : ''}" x="${x}" y="${40 - h / 2}" width="${w}" height="${h}" rx="2"/>`;
      x += w + 2;
      return r;
    })
    .join('');
  const end = Math.max(x + 26, 150);
  return `<svg class="bar" viewBox="0 0 ${end + 4} 80" aria-hidden="true">
    <rect class="shaft" x="0" y="37" width="36" height="6" rx="1"/>
    <rect class="collar" x="34" y="31" width="8" height="18" rx="2"/>
    <rect class="sleeve" x="42" y="35" width="${end - 42}" height="10" rx="2"/>
    ${rects}
  </svg>`;
}

function weightSheet(state, sh) {
  const st = state.settings;
  let weight;
  let lift;
  if (sh.ctx === 'active') {
    lift = state.active.exercises[sh.i].lift;
    weight = state.active.exercises[sh.i].weight;
  } else if (sh.ctx === 'history') {
    const w = state.history.find((h) => h.id === sh.id);
    lift = w.exercises[sh.i].lift;
    weight = w.exercises[sh.i].weight;
  } else {
    lift = sh.lift;
    weight = state.lifts[lift].weight;
  }
  const { perSide } = loadable(weight, st.barKg, st.plates);
  const min = minJump(st.plates);
  const jumps = [...new Set([min, 2.5, 5, 10])].filter((j) => j >= min).slice(0, 3);
  const btn = (d) => `<button type="button" data-act="w-step" data-d="${d}">${signed(d)}</button>`;
  const grid = `<div class="wgrid" style="--n:${jumps.length}">${jumps.map((j) => btn(-j)).reverse().join('')}${jumps.map(btn).join('')}</div>`;
  const inc =
    sh.ctx === 'history'
      ? ''
      : `<div class="field"><label>Höjning per klarat pass</label>${seg(
          'inc',
          incrementOptions(st.plates).map((v) => [v, `${kg(v)} kg`]),
          state.lifts[lift].inc,
          'w-inc',
        )}</div>`;
  const sub = sh.ctx === 'active' ? 'Vikt i dagens pass' : sh.ctx === 'history' ? 'Vikt i det här passet' : 'Vikt nästa pass';

  return `<div class="sheet-head"><div><h2>${LIFTS[lift].name}</h2><span class="muted">${sub}</span></div><button type="button" class="btn small primary" data-act="sheet-close">Klar</button></div>
    <div class="wbig"><input id="w-input" type="text" inputmode="decimal" autocomplete="off" value="${kg(weight)}" style="width:${Math.max(2, kg(weight).length)}ch" data-input="weight" aria-label="Vikt i kg"><span>kg</span></div>
    ${barbell(perSide)}
    <p class="per-side">${perSide.length ? `Per sida: ${perSide.map(kg).join(' + ')}` : 'Tom stång'}</p>
    ${grid}
    ${inc}`;
}

function repsSheet(state, sh) {
  const w = sh.ctx === 'active' ? state.active : state.history.find((h) => h.id === sh.id);
  const ex = w.exercises[sh.i];
  const v = ex.sets[sh.s] ?? 0;
  return `<div class="sheet-head"><div><h2>${LIFTS[ex.lift].name}</h2><span class="muted">Set ${sh.s + 1}</span></div><button type="button" class="btn small primary" data-act="sheet-close">Klar</button></div>
    <div class="reps-step">
      <button type="button" data-act="reps-step" data-d="-1" aria-label="En färre">−</button>
      <div class="wbig"><b id="reps-val">${v}</b><span>reps</span></div>
      <button type="button" data-act="reps-step" data-d="1" aria-label="En till">+</button>
    </div>
    <button type="button" class="btn ghost" data-act="reps-clear">Rensa setet</button>`;
}

function confirmSheet(sh) {
  return `<div class="sheet-head"><div><h2>${sh.title}</h2></div></div>
    <p class="sheet-text">${sh.text}</p>
    <div class="btn-col">
      <button type="button" class="btn big ${sh.danger ? 'danger solid' : 'primary'}" data-act="${sh.then}">${sh.yes}</button>
      <button type="button" class="btn big" data-act="sheet-close">${sh.no ?? 'Avbryt'}</button>
    </div>`;
}

function installSheet() {
  const steps = isIOS()
    ? `<ol class="steps"><li>Öppna sidan i Safari.</li><li>Tryck på dela-knappen, rutan med en pil uppåt.</li><li>Välj <b>Lägg till på hemskärmen</b>. Den kan ligga under Visa fler.</li><li>Öppna appen från hemskärmen och börja logga där.</li></ol>
       <p class="hint">Hemskärmsappen har egen lagring. Har du redan loggat pass här i fliken sparar du en backup först och läser in den i appen.</p>`
    : `<ol class="steps"><li>Öppna webbläsarens meny, de tre prickarna uppe till höger.</li><li>Välj <b>Lägg till på startskärmen</b> eller <b>Installera app</b>.</li><li>Öppna appen från startskärmen.</li></ol>`;
  return `<div class="sheet-head"><div><h2>Lägg på hemskärmen</h2></div><button type="button" class="btn small primary" data-act="sheet-close">Klar</button></div>${steps}`;
}

export function renderSheet(state, ui) {
  const sh = ui.sheet;
  if (!sh) return '';
  let body;
  if (sh.type === 'weight') body = weightSheet(state, sh);
  else if (sh.type === 'reps') body = repsSheet(state, sh);
  else if (sh.type === 'confirm') body = confirmSheet(sh);
  else body = installSheet();
  return `<div class="scrim" data-act="sheet-close"></div><div class="sheet" role="dialog" aria-modal="true">${body}</div>`;
}
