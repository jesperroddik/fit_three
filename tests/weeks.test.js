import { test, describe as group } from 'node:test';
import assert from 'node:assert/strict';
import { parse, pack, unpack, weekOf, remember, nameOf, named, match, leftOf, goalOf, reachedGoal } from '../js/weeks.js';
import { day } from '../js/stats.js';
import { session, run, today, NOW, THIS_WEEK } from './helpers.js';

const start = day(THIS_WEEK), week = (...days) => ({ days: parse(days) });
const kinds = days => days.map(d => d.map(p => p.kind).join(','));

test('parse reads types, names, several sessions and rest', () => assert.deepEqual(parse(['gym,run:Easy run', '']), [[{ kind: 'gym' }, { kind: 'run', title: 'Easy run' }], []]));

test('pack leaves out rest days, and unpack brings them back', () => {
  const days = parse(['gym', '', 'run', '', '', '', '']);
  assert.deepEqual(pack(days), { 0: [{ kind: 'gym' }], 2: [{ kind: 'run' }] });
  assert.deepEqual(unpack(pack(days)), days);
  assert.deepEqual(unpack(undefined), [[], [], [], [], [], [], []]);
});

group('the week of a profile', () => {
  const goal = { kind: 'muscle', days: 3, started: '2026-02-02' };
  test('is empty without a goal or a week', () => { for (const p of [undefined, {}]) { const w = weekOf(p); assert.equal(w.own, false); assert.equal(w.days.flat().length, 0); assert.equal(w.days.length, 7); } });
  test('is suggested by the goal', () => assert.deepEqual(weekOf({ goal }), { own: false, from: '2026-02-02', days: parse(['gym', '', 'gym', '', '', 'gym', '']) }));
  test('an own week wins over the goal', () => assert.deepEqual(weekOf({ goal, week: { from: '2026-03-02', days: { 1: [{ kind: 'swim' }] } } }), { own: true, from: '2026-03-02', days: parse(['', 'swim', '', '', '', '', '']) }));
  test('a plan for one week is used in that week only', () => {
    const p = { goal, only: { [THIS_WEEK]: { 3: [{ kind: 'yoga' }] } } };
    assert.deepEqual(kinds(weekOf(p, THIS_WEEK).days), ['', '', '', 'yoga', '', '', '']);
    assert.equal(weekOf(p, '2026-03-23').days.flat().length, 3);
    assert.equal(weekOf(p).days.flat().length, 3, 'the usual week');
  });
});

group('remembering the plan of each week', () => {
  const days = { 0: [{ kind: 'gym' }] }, plans = { '2026-03-02': { days, part: false } };
  test('nothing planned and nothing before: nothing to note', () => { const p = {}; assert.equal(remember(p, today()), p); });
  test('a new plan is noted under this Monday, and as part of a week after Monday', () => {
    assert.deepEqual(remember({ week: { days } }, today()).plans, { [THIS_WEEK]: { days, part: true } });
    assert.deepEqual(remember({ week: { days } }, start).plans, { [THIS_WEEK]: { days, part: false } });
  });
  test('the same plan is not noted again', () => { const p = { week: { days }, plans }; assert.equal(remember(p, today()), p); });
  test('a changed plan keeps the old one', () => assert.deepEqual(Object.keys(remember({ week: { days: { 1: [{ kind: 'gym' }] } }, plans }, today()).plans), ['2026-03-02', THIS_WEEK]));
  test('a new name is a change, and so is removing the plan', () => {
    assert.ok(remember({ week: { days: { 0: [{ kind: 'gym', title: 'Push' }] } }, plans }, today()).plans[THIS_WEEK]);
    assert.deepEqual(remember({ plans }, today()).plans[THIS_WEEK].days, {});
  });
});

test('names of planned sessions', () => {
  assert.equal(nameOf({ kind: 'any' }), 'Any session');
  assert.equal(nameOf({ kind: 'bike' }), 'Bike ride');
  assert.equal(nameOf({ kind: 'bike', title: 'Long ride' }), 'Long ride');
  const sessions = ['Push', 'Pull'].map(name => ({ name })), gym = { kind: 'gym' };
  assert.deepEqual(named([gym, { kind: 'run' }, gym, gym], sessions, 1).map(p => p.name), ['Pull', 'Run', 'Push', 'Pull'], 'gym days follow the programme in order');
  assert.deepEqual(named([{ kind: 'gym', title: 'pull' }, gym], sessions).map(p => p.workout?.name), ['Pull', 'Push'], 'a named gym day finds its session and does not use up a turn');
  assert.deepEqual(named([gym], []), [{ kind: 'gym', name: 'Gym', workout: null }]);
});

group('matching logged sessions to the plan', () => {
  const plan = week('gym', 'run:Easy run', '', 'gym', '', '', 'run:Long run');
  const open = (w, logged) => leftOf(w, start, logged).map(p => `${p.day} ${p.title || p.kind}`);

  test('a session counts on whatever day it is done', () => assert.deepEqual(open(week('run', '', '', '', '', '', ''), [session('2026-03-19', 'run')]), []));
  test('nothing logged leaves the whole plan', () => assert.deepEqual(open(plan, []), ['0 gym', '1 Easy run', '3 gym', '6 Long run']));
  test('the name comes first, then the day, then the first of its type', () => {
    assert.deepEqual(open(plan, [session('2026-03-17', 'run', { title: 'long run' })]), ['0 gym', '1 Easy run', '3 gym']);
    assert.deepEqual(open(plan, [session('2026-03-19', 'gym')]), ['0 gym', '1 Easy run', '6 Long run']);
    assert.deepEqual(open(plan, [session('2026-03-18', 'gym')]), ['1 Easy run', '3 gym', '6 Long run']);
  });
  test('each session ticks off one planned session, and the rest are extra', () => {
    const r = match(week('run', '', '', '', '', '', ''), start, [run('2026-03-18', 20), run('2026-03-16', 20), session('2026-03-17', 'yoga')]);
    assert.deepEqual(r.open, []); assert.deepEqual(r.extra.map(s => `${s.date} ${s.kind}`), ['2026-03-17 yoga', '2026-03-18 run']);
  });
  test('"any session" takes every type, but is ticked off last', () => {
    const w = week('any', 'run', '', '', '', '', '');
    assert.deepEqual(open(w, [session('2026-03-16', 'run')]), ['0 any']);
    assert.deepEqual(open(w, [session('2026-03-20', 'climbing')]), ['1 run']);
  });
  test('a session counted for another ticks that one off', () => {
    const r = match(plan, start, [session('2026-03-18', 'swim', { instead: { kind: 'run', day: 6, title: 'Long run' } })]);
    assert.deepEqual(r.swapped.map(p => p.day), [6]); assert.deepEqual(r.extra, []); assert.equal(r.open.length, 3);
  });
  test('a session counted for another finds it by name when the plan has moved it, else by type', () => {
    const w = week('', '', '', 'run:Easy run', '', '', 'run:Long run'), day = instead => match(w, start, [session('2026-03-18', 'swim', { instead: { kind: 'run', day: 1, ...instead } })]).swapped.map(p => p.day);
    assert.deepEqual(day({ title: 'Long run' }), [6]); assert.deepEqual(day({ title: 'Trail run' }), [3]);
  });
  test('a session counted for another does not also count as its own type', () => assert.deepEqual(open(week('swim', 'run', '', '', '', '', ''), [session('2026-03-16', 'swim', { instead: { kind: 'run', day: 1 } })]), ['0 swim']));
  test('days before the plan began are not expected, and sessions from then do not count', () => {
    const r = match({ ...plan, from: NOW }, start, [session('2026-03-16', 'gym')]);
    assert.deepEqual(r.open.map(p => p.day), [3, 6]); assert.deepEqual(r.extra, []);
  });
  test('the day the plan began does count', () => assert.deepEqual(match({ ...week('gym', '', '', '', '', '', ''), from: THIS_WEEK }, start, [session(THIS_WEEK, 'gym')]), { open: [], extra: [], swapped: [] }));
  test('does not change the plan', () => { const before = structuredClone(plan); match(plan, start, [session('2026-03-16', 'gym')]); assert.deepEqual(plan, before); });
});

group('the goal and the own week', () => {
  const days = { 0: [{ kind: 'gym' }], 1: [{ kind: 'run' }], 2: [{ kind: 'crossfit' }], 4: [{ kind: 'yoga' }] };
  test('without an own week the goal keeps its days', () => { assert.equal(goalOf({ goal: { kind: 'regular', days: 3 } }).days, 3); assert.equal(goalOf({}), undefined); });
  test('the own week decides, and building muscle only counts sessions with sets', () => {
    assert.equal(goalOf({ goal: { kind: 'regular', days: 3 }, week: { days } }).days, 4);
    assert.equal(goalOf({ goal: { kind: 'muscle', days: 3 }, week: { days } }).days, 2);
    assert.equal(goalOf({ goal: { kind: 'muscle', days: 3 }, week: { days: { 1: [{ kind: 'run' }] } } }).days, 3, 'never zero');
  });
});

test('a goal is reached once the target is met, until the person says what is next', () => {
  const goal = { kind: 'pain_free', minutes: 30, days: 3, started: '2026-02-02' }, long = [run('2026-03-10', 30, { pain: 0 })];
  assert.equal(reachedGoal({ goal }, long, today()), true);
  assert.equal(reachedGoal({ goal }, [run('2026-03-10', 29, { pain: 0 })], today()), false);
  assert.equal(reachedGoal({ goal: { ...goal, kept: '2026-03-11' } }, long, today()), false);
  assert.equal(reachedGoal({ goal: { kind: 'regular', days: 1, started: '2026-02-02' } }, [session(NOW, 'yoga')], today()), false, 'a weekly habit never ends');
  assert.equal(reachedGoal({}, long, today()), false);
});
