import { test, describe as group } from 'node:test';
import assert from 'node:assert/strict';
import { GOALS, LADDER, nextStep, stepName, startOf, carriedOn, weaker, logOf, kindOf, needsOf, by } from '../js/goals.js';
import { day } from '../js/stats.js';
import { TYPES } from '../js/types.js';
import { session, run, lift, today, NOW, GOAL_EXAMPLES, nameGoal } from './helpers.js';

const started = '2026-01-05', goal = (kind, more) => ({ kind, days: 3, started, ...more });
const progress = (g, list = [], profile = {}) => kindOf(g).progress(g, list, today(), profile);
const next = (g, list = [], profile = {}) => kindOf(g).next(g, list, today(), profile);
const shown = (g, list, profile) => { const { now, target, pct } = progress(g, list, profile); return [now, target, pct]; };

group('every goal copes with a log that says little', () => {
  const bare = TYPES.map(t => session('2026-03-17', t.id)), logs = { 'an empty log': [], 'only dates and types': bare, 'exercises without sets': [lift('2026-03-17', 'Squat')] };
  for (const g of GOAL_EXAMPLES) for (const [name, list] of Object.entries(logs)) test(`${nameGoal(g)}: ${name}`, () => {
    const k = kindOf(g), p = progress(g, list), texts = [k.title(g), p.now, p.target, p.label, next(g, list), k.was(g, list), ...by(k.rules, g).flat()];
    for (const t of texts) { assert.equal(typeof t, 'string'); assert.doesNotMatch(t, /NaN|undefined|null|Infinity/); }
    assert.ok(p.pct === null || p.pct >= 0 && p.pct <= 100, `pct ${p.pct}`);
    assert.equal(typeof k.ends(g), 'boolean');
    assert.equal(typeof k.measured(g, list, started), 'boolean');
  });
});

group('raising a goal', () => {
  for (const g of GOAL_EXAMPLES.filter(g => kindOf(g).ends(g))) test(`${nameGoal(g)}: the next target is harder and makes sense`, () => {
    const k = kindOf(g), more = { ...g, ...k.raise(g) }, field = Object.keys(k.raise(g))[0];
    assert.ok(g.kind === 'race_time' ? more[field] < g[field] : more[field] > g[field]);
    assert.equal(k.check?.(more) || '', '');
  });
  test('losing weight or lowering a number goes further down', () => {
    assert.deepEqual(kindOf({ kind: 'muscle' }).raise({ start_kg: 80, kg: 75 }), { kg: 73 });
    assert.deepEqual(kindOf({ kind: 'own' }).raise({ measure: 'number', from: 60, amount: 50 }), { amount: 45 });
  });
});

group('the next step for running without pain', () => {
  const steps = LADDER.slice(0, 4).map(stepName), step = (list, more = {}) => stepName(nextStep(list, more.target || 30, today(), more.back, more.from).step), min = n => `${n} min without a break`;
  const a = '2026-03-12', b = '2026-03-15';

  test('names', () => { assert.equal(steps[0], '6 x (1 min run, 2 min walk)'); assert.equal(stepName([1, 15, 0]), min(15)); });
  test('starts at the bottom, or where the person says they are', () => {
    assert.equal(step([]), steps[0]);
    assert.equal(step([session(b, 'run')]), steps[0], 'a run without a time says nothing');
    assert.equal(step([], { from: { minutes: 17, day: started } }), min(15));
    assert.equal(step([], { from: { minutes: undefined, day: started } }), steps[0]);
  });
  test('the starting point counts until a run is logged after it', () => {
    const from = { minutes: 20, day: '2026-03-01' };
    assert.equal(step([run('2026-02-20', 15, { pain: 0 })], { from }), min(20));
    assert.equal(step([run(b, 15, { pain: 0 })], { from }), min(15));
  });
  test('up after two calm runs', () => {
    assert.equal(step([run(a, 15, { pain: 1 }), run(b, 15, { pain: 2 })]), min(20));
    assert.equal(step([run(a, 15, { felt: 'right' }), run(b, 15, { felt: 'easy' })]), min(20));
    assert.equal(step([session(a, 'run', { mode: 'rounds', rounds: 3, run_min: 8, walk_min: 1, pain: 0 }), session(b, 'run', { mode: 'rounds', rounds: 3, run_min: 8, walk_min: 1, pain: 0 })]), min(15), 'from rounds to steady');
  });
  test('the same again after one calm run, a shorter one before it, some pain, or a hard run', () => {
    assert.equal(step([run(b, 15, { pain: 0 })]), min(15));
    assert.equal(step([run(a, 15, { pain: 0 }), run(b, 20, { pain: 0 })]), min(20));
    assert.equal(step([run(a, 15, { pain: 0 }), run(b, 15, { pain: 3 })]), min(15));
    assert.equal(step([run(a, 15, { felt: 'right' }), run(b, 15, { felt: 'hard' })]), min(15));
  });
  test('asks for a score when there is none', () => assert.match(nextStep([run(b, 15)], 30, today()).text, /Score the pain/));
  test('back after a painful run, but never below the first step', () => {
    const r = nextStep([run(b, 15, { pain: 1, pain_next: 6 })], 30, today());
    assert.equal(stepName(r.step), steps[3]); assert.match(r.text, /^Pain was 6\./);
    assert.equal(step([run(b, 15, { felt: 'painful' })]), steps[3]);
    assert.equal(step([session(b, 'run', { mode: 'rounds', rounds: 6, run_min: 1, walk_min: 2, pain: 8 })]), steps[0]);
  });
  test('a painful run counts even without a time', () => assert.equal(step([run(a, 15, { pain: 0 }), session(b, 'run', { pain: 7 })]), steps[3]));
  test('lower after a break: one step for every two weeks', () => {
    const calm = d => [run(d, 25, { pain: 0 })];
    assert.equal(step(calm('2026-03-05')), min(25), '13 days');
    assert.equal(step(calm('2026-03-04')), min(20), '14 days');
    assert.equal(step(calm('2026-02-18')), min(15), '28 days');
    assert.equal(step(calm('2025-03-18')), steps[0], 'a year');
  });
  test('two weeks are 14 days, also when the clock changes in between', () => {
    const zone = process.env.TZ;
    try {
      process.env.TZ = 'Europe/Copenhagen'; // summer time began on 29 March 2026
      assert.equal(stepName(nextStep([run('2026-03-20', 25, { pain: 0 })], 30, day('2026-04-03')).step), min(20));
    } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  });
  test('not lower for someone who chose to carry on', () => {
    assert.equal(step([run('2026-02-18', 25, { pain: 0 })], { back: '2026-03-17' }), min(25));
    assert.equal(carriedOn({ review: { back: '2026-03-17' } }), '2026-03-17');
    assert.equal(carriedOn({ review: { back: '2026-03-17', gentle: true } }), null);
    assert.equal(carriedOn({}), undefined);
  });
  test('a hard run at the goal is repeated without a warning', () => assert.match(nextStep([run(a, 30, { felt: 'right' }), run(b, 30, { felt: 'hard' })], 30, today()).text, /^Repeat 30 min/));
  test('never goes past the goal', () => {
    const twice = n => [run(a, n, { pain: 0 }), run(b, n, { pain: 0 })];
    assert.equal(step(twice(15), { target: 18 }), min(18));
    assert.equal(step(twice(30)), min(30));
    assert.equal(step(twice(45)), min(30));
  });
});

group('run without pain', () => {
  const g = goal('pain_free', { minutes: 30 });
  test('the longest calm run counts, not painful ones or those from before', () => {
    assert.deepEqual(shown(g, [run('2026-03-01', 15, { pain: 1 }), run('2026-03-02', 25, { pain: 3 }), run('2026-03-03', 28, { felt: 'painful' }), run('2025-12-01', 40, { pain: 0 })]), ['15 min', '30 min', 50]);
  });
  test('the starting point counts until a run is longer', () => {
    const f = { ...g, from: 12 };
    assert.equal(progress(f).label, 'Your starting point'); assert.deepEqual(shown(f), ['12 min', '30 min', 40]);
    assert.equal(progress(f, [run('2026-03-01', 15)]).now, '15 min');
    assert.deepEqual(startOf(f), { minutes: 12, day: started });
  });
  test('no more than 100 percent, and not 100 before the goal', () => { assert.equal(progress(g, [run('2026-03-01', 45)]).pct, 100); assert.equal(progress(g, [run('2026-03-01', 29.9)]).pct, 99); });
  test('a goal that is already met is refused', () => { const { check } = kindOf(g); assert.ok(check({ minutes: 30, from: 30 })); assert.equal(check({ minutes: 30, from: '' }), ''); });
  test('where it began', () => assert.equal(kindOf(g).was(g, [run('2026-03-01', 20), run('2026-02-01', 10)]), '10 min'));
});

group('run a distance in a set time', () => {
  const g = goal('race_time', { km: 5, minutes: 25 }), k = kindOf(g), at = (date, km, minutes, more) => run(date, minutes, { km, ...more });
  test('the best average pace over at least the distance', () => assert.deepEqual(shown(g, [at('2026-03-01', 10, 60), at('2026-03-02', 5, 31), at('2026-03-03', 3, 12), session('2026-03-04', 'run', { km: 5 })]), ['30:00', '25:00', 83]));
  test('no time yet', () => { assert.deepEqual(shown(g), ['No time yet', '25:00', 0]); assert.equal(progress(g).raw, null); });
  test('with a starting point the way from there counts', () => {
    const f = { ...g, from: 30 };
    assert.deepEqual(shown(f), ['30:00', '25:00', 0]);
    assert.deepEqual(shown(f, [at('2026-03-01', 5, 27.5)]), ['27:30', '25:00', 50]);
    assert.deepEqual(shown(f, [at('2026-03-01', 5, 24)]), ['24:00', '25:00', 100]);
  });
  test('advice', () => {
    assert.match(next(g), /^Goal pace: 5:00 per km\./);
    assert.match(next(g, [at('2026-03-15', 5, 30)]), /^Run intervals at 5:42 per km/, '5 percent faster than now');
    assert.match(next(g, [at('2026-03-15', 5, 30, { pain: 6 })]), /^Pain was 6\. Leave out intervals/);
    assert.match(next(g, [at('2026-03-15', 5, 30, { felt: 'painful' })]), /painful\. Leave out intervals/);
    assert.match(next(g, [at('2026-02-20', 5, 30)]), /^3 weeks without a run/);
  });
  test('a goal that is already met is refused', () => { assert.ok(k.check({ minutes: 25, from: 25 })); assert.equal(k.check({ minutes: 25, from: 26 }), ''); assert.equal(k.check({ minutes: 25, from: '' }), ''); });
});

group('build muscle', () => {
  const g = goal('muscle', { measure: 'lifts' });
  test('counts gym and CrossFit sessions this week', () => {
    const list = [session('2026-03-16', 'gym'), session('2026-03-17', 'crossfit'), session('2026-03-17', 'run'), session('2026-03-15', 'gym')];
    assert.deepEqual(shown(g, list), ['2', '3 sessions', 66]);
    assert.deepEqual(shown({ ...g, asked: 2 }, list), ['2', '2 sessions', 100], 'an easier week asks for less');
    assert.equal(kindOf(g).ends(g), false);
  });
  test('body weight, up or down', () => {
    const up = goal('muscle', { measure: 'weight', start_kg: 70, kg: 75 }), down = { ...up, start_kg: 80, kg: 70 };
    assert.deepEqual(shown(up), ['70 kg', '75 kg', 0]);
    assert.deepEqual(shown(up, [], { weights: { '2026-02-01': 71, '2026-03-01': 72, '2025-12-01': 90 } }), ['72 kg', '75 kg', 40]);
    assert.deepEqual(shown(up, [], { weights: { '2026-02-01': 69 } }), ['69 kg', '75 kg', 0]);
    assert.deepEqual(shown(down, [], { weights: { '2026-03-01': 75 } }), ['75 kg', '70 kg', 50]);
    assert.ok(progress(down, [], { weights: { '2026-03-01': 75 } }).raw > progress(down).raw, 'closer is better');
    assert.equal(kindOf(up).ends(up), true);
  });
  test('says when an exercise gets weaker, unless suggestions are off', () => {
    const list = [lift('2026-03-01', 'Squat', [5, 100]), lift('2026-03-05', 'Squat', [5, 95]), lift('2026-03-10', 'Squat', [4, 100])];
    assert.match(next(g, list), /^Squat was weaker/);
    assert.doesNotMatch(next(g, list, { review: { off: true } }), /weaker/);
  });
  test('counts the sets this week', () => { assert.equal(next(g, [lift('2026-03-16', 'Squat', [5, 100])]), '1 set logged this week.'); assert.equal(next(g, [lift('2026-03-16', 'Squat', [5, 100], [5, 100])]), '2 sets logged this week.'); });
});

group('lift a set weight', () => {
  const g = goal('lift', { exercise: 'Squat', kg: 100, reps: 5 });
  test('the heaviest set with enough reps of that exercise', () => {
    assert.deepEqual(shown(g, [lift('2026-03-01', 'squat', [5, 80], [4, 95]), lift('2026-03-02', 'Front squat', [5, 90]), lift('2025-12-01', 'Squat', [5, 99])]), ['80 kg', '100 kg', 80]);
    assert.equal(progress(g).raw, null);
  });
  test('the starting point counts until a set is heavier', () => { assert.deepEqual(shown({ ...g, from: 70 }), ['70 kg', '100 kg', 70]); assert.equal(progress({ ...g, from: 70 }, [lift('2026-03-01', 'Squat', [5, 75])]).now, '75 kg'); });
  test('advice', () => {
    assert.match(next({ ...g, from: 80 }), /^Start with sets of 5 at 72\.5 kg/);
    assert.match(next(g, [lift('2026-03-01', 'Squat', [5, 100]), lift('2026-03-05', 'Squat', [5, 95]), lift('2026-03-10', 'Squat', [5, 95])]), /Go down to 90 kg/);
    assert.equal(next(g), 'Log the exercise as "Squat", so it counts.');
  });
});

test('weaker needs two sessions in a row below the one before', () => {
  const list = (...sets) => sets.map((s, i) => lift(`2026-03-0${i + 1}`, 'Squat', s));
  assert.deepEqual(weaker(list([5, 100], [4, 100], [5, 95]), 'squat'), { reps: 5, kg: 100 });
  assert.equal(weaker(list([5, 100], [5, 95], [5, 100]), 'Squat'), null);
  assert.equal(weaker(list([5, 100], [5, 95]), 'Squat'), null);
});

test('train regularly counts every session this week', () => {
  const g = goal('regular');
  assert.deepEqual(shown(g, [session(NOW, 'yoga'), session(NOW, 'other'), session('2026-03-15', 'run')]), ['2', '3 sessions', 66]);
  assert.equal(kindOf(g).title({ days: 1 }), 'Train once a week');
});

group('an own goal', () => {
  const own = more => goal('own', { type: 'any', ...more }), title = g => kindOf(g).title(g);
  test('titles', () => {
    assert.equal(title(own({ measure: 'weekly', type: 'yoga', amount: 2 })), '2 yoga sessions a week');
    assert.equal(title(own({ measure: 'weekly', amount: 1 })), '1 session a week');
    assert.equal(title(own({ measure: 'total', type: 'swim', unit: 'sessions', amount: 50 })), '50 swims');
    assert.equal(title(own({ measure: 'total', type: 'bike', unit: 'km', amount: 500 })), '500 km of bike rides');
    assert.equal(title(own({ measure: 'best', type: 'hike', unit: 'km', amount: 20 })), 'A hike of 20 km');
    assert.equal(title(own({ measure: 'number', name: 'Pull-ups', amount: 10, word: 'reps' })), 'Pull-ups: 10 reps');
    assert.equal(title(own({ measure: 'total', name: 'Summer on the bike', unit: 'km', amount: 500 })), 'Summer on the bike');
  });
  test('times a week counts its own type', () => assert.deepEqual(shown(own({ measure: 'weekly', type: 'yoga', amount: 2 }), [session(NOW, 'yoga'), session(NOW, 'run'), session('2026-03-15', 'yoga')]), ['1', '2 yoga sessions', 50]));
  test('a total adds up since the start, with what was done before', () => {
    const list = [session('2026-02-01', 'bike', { km: 30 }), session('2026-03-01', 'bike', { km: 20 }), session('2026-03-02', 'bike'), session('2026-03-02', 'run', { km: 5 }), session('2025-12-01', 'bike', { km: 99 })], g = own({ measure: 'total', type: 'bike', unit: 'km', amount: 200, from: 50 });
    assert.deepEqual(shown(g, list), ['100 km', '200 km', 50]); assert.equal(next(g, list), '100 km to go.');
    assert.deepEqual(shown(own({ measure: 'total', unit: 'hours', amount: 4 }), [run(NOW, 60)]), ['1 hour', '4 hours', 25]);
  });
  test('one big session takes the best one', () => {
    const g = own({ measure: 'best', type: 'bike', unit: 'km', amount: 100, from: 40 }), list = [session('2026-02-01', 'bike', { km: 60 }), session('2026-03-01', 'bike', { km: 50 })];
    assert.deepEqual(shown(g, list), ['60 km', '100 km', 60]); assert.equal(progress(g).label, 'Your starting point');
  });
  test('a logged number, up or down', () => {
    const up = own({ measure: 'number', name: 'Pull-ups', from: 2, amount: 10, log: { '2026-03-01': 6, '2026-02-01': 4 } }), down = { ...up, from: 60, amount: 50, log: { '2026-03-01': 55 } };
    assert.deepEqual(shown(up), ['6', '10', 50]); assert.deepEqual(shown(down), ['55', '50', 50]); assert.deepEqual(shown({ ...up, log: undefined }), ['2', '10', 0]);
    assert.deepEqual(logOf(up).map(w => w.kg), [4, 6]);
  });
  test('0 is a starting point and a logged number', () => { const g = own({ measure: 'number', name: 'Pull-ups', from: 0, amount: 5 }); assert.equal(kindOf(g).was(g), '0'); assert.equal(progress({ ...g, from: 3, log: { [NOW]: 0 } }).now, '0'); });
  test('one long session in minutes', () => assert.deepEqual(shown(own({ measure: 'best', unit: 'min', amount: 60 }), [run(NOW, 45)]), ['45 min', '60 min', 75]));
  test('the next target is a round number that fits its size', () => {
    const raise = (measure, amount) => kindOf(own()).raise({ measure, amount }).amount;
    assert.deepEqual([raise('total', 100), raise('total', 20), raise('total', 6), raise('best', 100), raise('best', 5)], [150, 30, 9, 110, 6]);
  });
  test('says what counts', () => {
    const counts = more => by(kindOf(own()).rules, own(more))[0][1];
    assert.equal(counts({ measure: 'weekly', type: 'yoga' }), 'Every one of your yoga sessions, on any day');
    assert.equal(counts({ measure: 'total', type: 'bike', unit: 'km' }), 'Every session of this type since you started, if you fill in the distance');
    assert.equal(counts({ measure: 'total', unit: 'sessions' }), 'Every session since you started');
    assert.equal(counts({ measure: 'best', unit: 'min' }), 'Your longest time in one session');
  });
  test('one the person ends themselves', () => { const g = own({ measure: 'done', name: 'My first triathlon' }); assert.deepEqual(shown(g, [session(NOW, 'swim')]), ['1 session', '', null]); assert.equal(kindOf(g).ends(g), false); });
  test('a goal that is already met is refused', () => {
    const { check } = kindOf(own());
    assert.ok(check({ measure: 'total', from: 50, amount: 50 })); assert.ok(check({ measure: 'number', from: 5, amount: 5 }));
    assert.equal(check({ measure: 'number', from: 60, amount: 50 }), ''); assert.equal(check({ measure: 'weekly', amount: 2 }), '');
  });
  test('the suggested week holds the sessions it asks for', () => {
    const week = more => by(kindOf(own()).week, own(more)), yoga = s => s.split(',').filter(k => k === 'yoga').length;
    assert.equal(yoga(week({ measure: 'weekly', type: 'yoga', amount: 2 })[4]), 2);
    assert.equal(week({ measure: 'done' })[3], 'any,any,any');
  });
});

group('the start day', () => {
  // [goal, a session or profile from the day itself, progress it gives]
  const that = started, squat = lift(that, 'Squat', [5, 60]), ride = session(that, 'bike', { km: 30 });
  for (const [g, list, profile, now] of [
    [goal('pain_free', { minutes: 30 }), [run(that, 15, { pain: 2 })], {}, '15 min'],
    [goal('race_time', { km: 5, minutes: 25 }), [run(that, 30, { km: 5 })], {}, '30:00'],
    [goal('muscle', { measure: 'weight', start_kg: 70, kg: 75 }), [], { weights: { [that]: 71 } }, '71 kg'],
    [goal('lift', { exercise: 'Squat', kg: 100, reps: 5 }), [squat], {}, '60 kg'],
    [goal('own', { measure: 'total', type: 'bike', unit: 'km', amount: 100 }), [ride], {}, '30 km'],
    [goal('own', { measure: 'number', name: 'Pull-ups', from: 1, amount: 9, log: { [that]: 3 } }), [], {}, '3'],
  ]) test(`${nameGoal(g)}: counts, and could have shown progress`, () => {
    assert.equal(progress(g, list, profile).now, now);
    assert.equal(kindOf(g).measured(g, list, that, profile), true);
    assert.equal(kindOf(g).measured(g, list, '2026-01-06', profile), false, 'nothing since the day after');
  });
  test('a new target for the same goal counts from the day the goal began', () => assert.equal(progress(goal('pain_free', { minutes: 30, started: '2026-03-01', since: started }), [run('2026-02-01', 20)]).now, '20 min'));
});

test('only sessions that could show progress are a measure of it', () => {
  const yes = (g, s) => kindOf(g).measured(g, [s], started);
  const race = goal('race_time', { km: 5, minutes: 25 }), ride = goal('own', { measure: 'best', type: 'bike', unit: 'km', amount: 100 });
  assert.equal(yes(race, run(NOW, 20, { km: 3 })), false); assert.equal(yes(race, session(NOW, 'run', { km: 5 })), false);
  assert.equal(yes(ride, session(NOW, 'bike')), false); assert.equal(yes(ride, session(NOW, 'run', { km: 5 })), false);
});

group('what the goal form asks', () => {
  const fields = (kind, v, g) => kindOf({ kind }).fields.filter(f => !f.when || f.when(v, g)).map(f => f.id), field = id => kindOf({ kind: 'own' }).fields.find(f => f.id === id);
  test('build muscle asks for weights only when it is measured by weight, and for the start only once', () => {
    assert.deepEqual(fields('muscle', { measure: 'lifts' }), ['measure']);
    assert.deepEqual(fields('muscle', { measure: 'weight' }), ['measure', 'start_kg', 'kg']);
    assert.deepEqual(fields('muscle', { measure: 'weight' }, { measure: 'weight' }), ['measure', 'kg']);
  });
  test('an own goal asks for what its measure needs', () => {
    for (const [measure, ids] of Object.entries({ weekly: ['name', 'measure', 'type', 'amount'], total: ['name', 'measure', 'type', 'unit', 'amount', 'from'], best: ['name', 'measure', 'type', 'unit', 'amount', 'from'], number: ['name', 'measure', 'amount', 'from', 'word'], done: ['name', 'measure'] })) assert.deepEqual(fields('own', { measure }), ids, measure);
    assert.deepEqual(fields('own', {}), ['measure'], 'before a measure is chosen');
  });
  test('a name is only needed where nothing else says what the goal is', () => assert.deepEqual(['weekly', 'total', 'best', 'number', 'done'].filter(measure => !field('name').optional({ measure })), ['number', 'done']));
  test('the starting number is needed for a number, and may be negative', () => { assert.equal(field('from').optional({ measure: 'number' }), false); assert.equal(field('from').optional({ measure: 'total' }), true); assert.equal(field('from').min({ measure: 'number' }), null); assert.equal(field('from').min({ measure: 'total' }), 0); });
  test('limits of the target', () => { const { min, max } = field('amount'); assert.deepEqual([min({ measure: 'weekly' }), max({ measure: 'weekly' }), min({ measure: 'number' }), max({ measure: 'total' })], [1, 7, null, null]); });
  test('kilometres are only offered for types that have them', () => {
    const units = (measure, type) => field('unit').options({ measure, type }).map(([id]) => id);
    assert.deepEqual(units('total', 'bike'), ['sessions', 'km', 'hours']); assert.deepEqual(units('total', 'yoga'), ['sessions', 'hours']);
    assert.deepEqual(units('best', 'any'), ['km', 'min']); assert.deepEqual(units('best', 'gym'), ['min']);
  });
});

test('what a goal depends on', () => {
  assert.equal(needsOf(undefined), undefined);
  assert.equal(needsOf(goal('regular')), undefined);
  assert.ok(needsOf(goal('muscle')).fits('crossfit')); assert.ok(!needsOf(goal('race_time')).fits('bike'));
  assert.equal(needsOf(goal('own', { measure: 'weekly', type: 'yoga', amount: 3 })).min, 3);
  assert.equal(needsOf(goal('own', { measure: 'weekly', type: 'any', amount: 3 })), null);
});
