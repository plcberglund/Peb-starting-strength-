import test from 'node:test';
import assert from 'node:assert/strict';
import {
  loadable,
  warmups,
  planWorkout,
  advanceRotation,
  pullIndexAfterPhaseChange,
  nextForLift,
  outcome,
  breakDrop,
  dropWeight,
  minJump,
  incrementOptions,
} from '../js/program.js';
import { defaultState, normalize, exportText, parseImport } from '../js/store.js';

const st = () => defaultState().settings;
const ex = (lift, weight, sets, reps = 5) => ({ lift, weight, reps, sets });

test('skivor per sida', () => {
  assert.deepEqual(loadable(62.5, 20, st().plates), { weight: 62.5, perSide: [20, 1.25] });
  assert.deepEqual(loadable(20, 20, st().plates), { weight: 20, perSide: [] });
  assert.deepEqual(loadable(15, 20, st().plates), { weight: 20, perSide: [] });
  assert.deepEqual(loadable(100, 20, st().plates).perSide, [25, 15]);
  // 61 kg går inte med 1,25 som minsta skiva, närmaste är 60
  assert.equal(loadable(61, 20, st().plates).weight, 60);
  // girig räkning hade missat den här: 1,5 per sida = tre halvkilosskivor
  assert.deepEqual(loadable(23, 20, [1.25, 0.5]), { weight: 23, perSide: [0.5, 0.5, 0.5] });
});

test('minsta höjning följer minsta skivan', () => {
  assert.equal(minJump([25, 1.25]), 2.5);
  assert.deepEqual(incrementOptions([20, 1.25, 0.5]), [1, 2.5, 5, 10]);
});

test('uppvärmning knäböj 100 kg', () => {
  assert.deepEqual(warmups('squat', 100, st()), [
    { weight: 20, reps: 5, sets: 2 },
    { weight: 40, reps: 5, sets: 1 },
    { weight: 60, reps: 3, sets: 1 },
    { weight: 80, reps: 2, sets: 1 },
  ]);
});

test('uppvärmning nära stången blir kort', () => {
  assert.deepEqual(warmups('press', 25, st()), [{ weight: 20, reps: 5, sets: 2 }]);
  assert.deepEqual(warmups('press', 30, st()), [
    { weight: 20, reps: 5, sets: 2 },
    { weight: 25, reps: 5, sets: 1 },
  ]);
});

test('marklyft värms upp med skivor, aldrig tom stång', () => {
  const w = warmups('deadlift', 100, st());
  assert.deepEqual(w, [
    { weight: 60, reps: 5, sets: 1 },
    { weight: 80, reps: 3, sets: 1 },
    { weight: 90, reps: 2, sets: 1 },
  ]);
  assert.ok(warmups('deadlift', 60, st()).every((s) => s.weight > 20 && s.weight < 60));
});

test('uppvärmningen stiger hela vägen och når aldrig arbetsvikten', () => {
  for (const lift of ['squat', 'press', 'bench', 'deadlift', 'powerclean', 'row']) {
    for (let w = 20; w <= 220; w += 2.5) {
      const list = warmups(lift, w, st());
      for (let i = 0; i < list.length; i++) {
        assert.ok(list[i].weight < w || (w === 20 && list[i].weight === 20), `${lift} ${w}: ${list[i].weight}`);
        if (i) assert.ok(list[i].weight > list[i - 1].weight, `${lift} ${w} stiger inte`);
      }
    }
  }
});

test('fas 1: knäböj och marklyft varje pass, press och bänk varannan gång', () => {
  const s = defaultState();
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const p = planWorkout(s);
    seen.push(`${p.label}:${p.exercises.map((e) => e.lift).join(',')}`);
    s.rot = advanceRotation(s);
  }
  assert.deepEqual(seen, ['A:squat,press,deadlift', 'B:squat,bench,deadlift', 'A:squat,press,deadlift', 'B:squat,bench,deadlift']);
  assert.deepEqual(planWorkout(defaultState()).exercises[0].sets, [null, null, null]);
  assert.deepEqual(planWorkout(defaultState()).exercises[2].sets, [null]);
});

test('fas 2 växlar marklyft och frivändning, fas 3 lägger in chins', () => {
  const s = defaultState();
  s.settings.phase = 2;
  const p2 = [];
  for (let i = 0; i < 2; i++) {
    p2.push(planWorkout(s).exercises[2].lift);
    s.rot = advanceRotation(s);
  }
  assert.deepEqual(p2, ['deadlift', 'powerclean']);

  s.settings.phase = 3;
  s.rot = { upper: 0, pull: 0 };
  const p3 = [];
  for (let i = 0; i < 4; i++) {
    const p = planWorkout(s);
    p3.push(`${p.label}:${p.exercises[2].lift}`);
    s.rot = advanceRotation(s);
  }
  assert.deepEqual(p3, ['A:deadlift', 'B:chinup', 'A:powerclean', 'B:chinup']);

  s.settings.pullAlt = 'row';
  s.rot = { upper: 0, pull: 2 };
  assert.equal(planWorkout(s).exercises[2].lift, 'row');
});

test('fasbyte 1 till 2 börjar med frivändning', () => {
  assert.equal(pullIndexAfterPhaseChange(1, 2, 0), 1);
  assert.equal(pullIndexAfterPhaseChange(2, 3, 1), 2);
  assert.equal(pullIndexAfterPhaseChange(3, 1, 3), 0);
});

test('utfall av ett lyft', () => {
  assert.equal(outcome(ex('squat', 60, [5, 5, 5])), 'success');
  assert.equal(outcome(ex('squat', 60, [5, 5, 4])), 'fail');
  assert.equal(outcome(ex('squat', 60, [5, 5, null])), 'incomplete');
  assert.equal(outcome(ex('squat', 60, [5, 3, null])), 'fail');
  assert.equal(outcome(ex('squat', 60, [null, null, null])), 'skipped');
  assert.equal(outcome(ex('chinup', 0, [8, 6, 5], 0)), 'success');
});

test('klarat pass höjer vikten', () => {
  const l = { weight: 60, inc: 2.5, fails: 1 };
  assert.deepEqual(nextForLift(l, ex('squat', 60, [5, 5, 5]), st()), { result: 'up', weight: 62.5, fails: 0 });
  assert.equal(nextForLift({ weight: 100, inc: 5, fails: 0 }, ex('deadlift', 100, [5]), st()).weight, 105);
});

test('första missen ger samma vikt, andra i rad sänker 10 %', () => {
  const s = st();
  const first = nextForLift({ weight: 80, inc: 2.5, fails: 0 }, ex('squat', 80, [5, 5, 4]), s);
  assert.deepEqual(first, { result: 'repeat', weight: 80, fails: 1 });
  const second = nextForLift({ weight: 80, inc: 2.5, fails: 1 }, ex('squat', 80, [5, 4, 3]), s);
  assert.deepEqual(second, { result: 'reset', weight: 72.5, fails: 0 });
});

test('tre missar och 5 % går att välja', () => {
  const s = { ...st(), failLimit: 3, resetPct: 5 };
  assert.equal(nextForLift({ weight: 80, inc: 2.5, fails: 1 }, ex('squat', 80, [5, 4, 3]), s).result, 'repeat');
  assert.deepEqual(nextForLift({ weight: 80, inc: 2.5, fails: 2 }, ex('squat', 80, [5, 4, 3]), s), { result: 'reset', weight: 75, fails: 0 });
});

test('missar räknas bara på samma vikt', () => {
  const r = nextForLift({ weight: 80, inc: 2.5, fails: 1 }, ex('squat', 75, [5, 5, 4]), st());
  assert.deepEqual(r, { result: 'repeat', weight: 75, fails: 1 });
});

test('ologgade set varken höjer eller räknas som miss', () => {
  assert.deepEqual(nextForLift({ weight: 80, inc: 2.5, fails: 1 }, ex('squat', 80, [5, 5, null]), st()), { result: 'hold', weight: 80, fails: 1 });
  assert.equal(nextForLift({ weight: 80, inc: 2.5, fails: 0 }, ex('squat', 80, [null, null, null]), st()).result, 'none');
});

test('höjning som är mindre än minsta skivan blir minsta möjliga hopp', () => {
  assert.equal(nextForLift({ weight: 60, inc: 1, fails: 0 }, ex('press', 60, [5, 5, 5]), st()).weight, 62.5);
});

test('sänkning nära stången går ändå neråt', () => {
  assert.equal(nextForLift({ weight: 22.5, inc: 2.5, fails: 1 }, ex('press', 22.5, [5, 4, 4]), st()).weight, 20);
});

test('uppehåll', () => {
  assert.deepEqual([3, 7, 13, 14, 30, 31, 200].map(breakDrop), [0, 10, 10, 20, 20, 30, 30]);
  assert.equal(dropWeight(100, 10, st()), 90);
  assert.equal(dropWeight(62.5, 10, st()), 55);
});

test('backup går runt utan att tappa något', () => {
  const s = defaultState();
  s.onboarded = true;
  s.lifts.squat.weight = 82.5;
  s.history.push({ id: 'a1', label: 'B', startedAt: 1000, endedAt: 2000, exercises: [ex('squat', 80, [5, 5, 4])], note: 'tungt' });
  const back = parseImport(exportText(s));
  assert.deepEqual(back, s);
});

test('skräp i en importfil rensas bort eller avvisas', () => {
  assert.throws(() => parseImport('inte json'), /går inte att läsa/);
  assert.throws(() => parseImport('{"app":"annat","state":{}}'), /ser inte ut som en backup/);
  assert.throws(() => parseImport(JSON.stringify({ app: 'peb-starting-strength', schema: 99, state: {} })), /nyare version/);
  const s = normalize({
    settings: { barKg: 7, plates: ['x'], phase: 9, restSec: -5 },
    lifts: { squat: { weight: 'NaN', inc: 0 } },
    history: [{ id: 'ok', exercises: [{ lift: 'squat', weight: 50, reps: 5, sets: [5, '<b>', null] }] }, { id: 'bad', exercises: [{ lift: 'okänd', sets: [] }] }, null],
  });
  assert.equal(s.settings.barKg, 20);
  assert.equal(s.settings.phase, 1);
  assert.equal(s.settings.restSec, 30);
  assert.equal(s.lifts.squat.weight, 40);
  assert.equal(s.history.length, 1);
  assert.deepEqual(s.history[0].exercises[0].sets, [5, 0, null]);
});

test('sammanlagt lyft räknar arbetsseten, inte chins eller ologgade set', async () => {
  const { totalLifted } = await import('../js/program.js');
  const history = [
    { exercises: [ex('squat', 100, [5, 5, 5]), ex('press', 40, [5, 4, null]), ex('deadlift', 120, [5]), ex('chinup', 0, [8, 6, 5], 0)] },
    { exercises: [ex('squat', 102.5, [5, 5, 5])] },
  ];
  assert.equal(totalLifted(history), 1500 + 360 + 600 + 1537.5);
  assert.equal(totalLifted([]), 0);
});

test('milstolpar firas bara exakt när de nås, en gång var', async () => {
  const { milestoneToCelebrate } = await import('../js/program.js');
  assert.equal(milestoneToCelebrate(9, 0), null);
  assert.equal(milestoneToCelebrate(10, 0), 10);
  assert.equal(milestoneToCelebrate(25, 10), 25);
  assert.equal(milestoneToCelebrate(50, 25), 50);
  assert.equal(milestoneToCelebrate(100, 50), 100);
  // en milstolpe som redan passerats tas inte igen
  assert.equal(milestoneToCelebrate(11, 0), null);
  assert.equal(milestoneToCelebrate(31, 0), null);
  assert.equal(milestoneToCelebrate(101, 100), null);
  // tar han bort ett pass och loggar om det firas det inte en gång till
  assert.equal(milestoneToCelebrate(10, 10), null);
  assert.equal(milestoneToCelebrate(25, 25), null);
});

test('siffror till firandet', async () => {
  const { liftStats } = await import('../js/program.js');
  const history = [
    { startedAt: 0, endedAt: 3600000, exercises: [ex('squat', 100, [5, 5, 5]), ex('deadlift', 140, [null]), ex('chinup', 0, [8, 6, 5], 0)] },
    { startedAt: 0, endedAt: null, exercises: [ex('press', 40, [5, 4, 0]), ex('deadlift', 120, [5])] },
  ];
  const s = liftStats(history);
  assert.equal(s.reps, 15 + 9 + 5);
  assert.deepEqual(s.heaviest, { lift: 'deadlift', weight: 120 }, 'ett lyft utan loggade reps räknas inte som tyngst');
  assert.equal(s.ms, 3600000);
  assert.equal(s.kg, 1500 + 360 + 600);
  assert.deepEqual(liftStats([]), { kg: 0, reps: 0, heaviest: null, ms: 0 });
});

test('gammal flagga för tio pass följer med till den nya', () => {
  assert.equal(normalize({ meta: { party10: true } }).meta.celebrated, 10);
  assert.equal(normalize({ meta: { celebrated: 50, party10: true } }).meta.celebrated, 50);
  assert.equal(normalize({ meta: {} }).meta.celebrated, 0);
});
