import { test, describe as group } from 'node:test';
import assert from 'node:assert/strict';
import { SPLITS, scheme, template, firstSplit, programmeOf, nextUp } from '../js/programmes.js';
import { key } from '../js/stats.js';
import { session, GOAL_EXAMPLES, nameGoal } from './helpers.js';

const names = w => w.exercises.map(e => e.name);
const squat = { kind: 'lift', exercise: 'Squat', kg: 100, reps: 5, days: 3 };

group('templates', () => {
  for (const goal of [undefined, ...GOAL_EXAMPLES]) for (const split of SPLITS.filter(s => s.days.length)) test(`${split.name} for ${goal ? nameGoal(goal) : 'no goal'}`, () => {
    const out = template(split.id, goal);
    assert.deepEqual(out.map(w => w.name), split.days.map(d => d.name));
    for (const w of out) {
      assert.equal(new Set(names(w).map(key)).size, names(w).length, `${w.name} has an exercise twice`);
      for (const e of w.exercises) assert.ok(e.sets > 0 && e.reps > 0, `${w.name}: ${e.name}`);
    }
  });

  test('building muscle adds exercises', () => {
    assert.deepEqual(names(template('ppl')[0]), ['Bench press', 'Overhead press', 'Incline dumbbell press']);
    assert.deepEqual(names(template('ppl', { kind: 'muscle' })[0]), ['Bench press', 'Overhead press', 'Incline dumbbell press', 'Lateral raise', 'Triceps pushdown']);
  });

  test('runners get calf and hip exercises on leg days only, with fewer sets', () => {
    const [push, , legs] = template('ppl', { kind: 'pain_free' });
    assert.deepEqual(names(legs).slice(-2), ['Calf raise', 'Glute bridge']);
    assert.ok(!names(push).includes('Calf raise'));
    assert.deepEqual([legs.exercises[0].sets, legs.exercises[0].reps], [2, 12]);
  });

  test('the lift comes first where it is trained, with 5 sets', () => {
    const [push, pull, legs] = template('ppl', { ...squat, exercise: 'overhead PRESS' });
    assert.deepEqual(push.exercises[0], { name: 'overhead PRESS', sets: 5, reps: 5 });
    assert.equal(names(push).filter(n => key(n) === 'overhead press').length, 1);
    assert.equal(pull.exercises[0].sets, 3);
    assert.equal(legs.exercises[0].sets, 3);
  });

  test('a lift that is not in the split goes to the session for the same muscles, else to the first', () => {
    assert.equal(names(template('ppl', { ...squat, exercise: 'Front squat' })[2])[0], 'Front squat');
    assert.equal(names(template('ppl', { ...squat, exercise: 'Stone lifting' })[0])[0], 'Stone lifting');
  });

  test('making a template does not change the split', () => {
    const before = structuredClone(SPLITS); template('ppl', squat)[2].exercises.pop();
    assert.deepEqual(SPLITS, before);
  });

  test('my own, none and unknown splits are empty', () => { for (const id of ['own', 'none', 'gone']) assert.deepEqual(template(id, squat), []); });
  test('the sentence about sets names the lift', () => assert.match(scheme(squat).text, /^Squat comes first, 5 sets of 5\./));
});

test('the first split follows the goal and its days', () => {
  for (const [goal, split] of [
    [undefined, 'none'], [{ kind: 'regular', days: 3 }, 'none'],
    [{ kind: 'muscle', days: 2 }, 'full'], [{ kind: 'muscle', days: 3 }, 'ppl'], [{ kind: 'lift', days: 4 }, 'ul'], [{ kind: 'muscle', days: 6 }, 'ppl'],
    [{ kind: 'pain_free', days: 3 }, 'none'], [{ kind: 'race_time', days: 4 }, 'full'],
    [{ kind: 'own', type: 'gym', days: 2 }, 'full'], [{ kind: 'own', type: 'yoga', days: 2 }, 'none'],
  ]) assert.equal(firstSplit(goal), split, JSON.stringify(goal));
});

group('the programme of a profile', () => {
  const muscle = { kind: 'muscle', days: 3 }, mine = [{ name: 'Rings', exercises: [] }];
  test('empty profile', () => { for (const p of [undefined, {}]) assert.deepEqual(programmeOf(p), { split: 'none', sessions: [], changed: false }); });
  test('follows the goal until a split is chosen', () => { assert.equal(programmeOf({ goal: muscle }).split, 'ppl'); assert.equal(programmeOf({ goal: muscle, programme: { split: 'four' } }).split, 'four'); });
  test('none when the own week has no gym, unless one is chosen', () => {
    const week = { days: { 0: [{ kind: 'run' }] } };
    assert.equal(programmeOf({ goal: muscle, week }).split, 'none');
    assert.equal(programmeOf({ goal: muscle, week, programme: { split: 'ul' } }).split, 'ul');
    assert.equal(programmeOf({ goal: muscle, week: { days: { 0: [{ kind: 'gym' }] } } }).split, 'ppl');
  });
  test('own sessions replace the template of that split only', () => {
    const programme = { split: 'ppl', own: { ppl: mine } };
    assert.deepEqual(programmeOf({ goal: muscle, programme }), { split: 'ppl', sessions: mine, changed: true });
    assert.equal(programmeOf({ goal: muscle, programme: { ...programme, split: 'ul' } }).changed, false);
  });
});

test('the next session comes after the latest one with a known name, and starts over at the end', () => {
  const sessions = ['Push', 'Pull', 'Legs'].map(name => ({ name })), gym = (date, title) => session(date, 'gym', { title });
  assert.equal(nextUp(sessions, []), 0);
  assert.equal(nextUp(sessions, [gym('2026-03-02', 'push')]), 1);
  assert.equal(nextUp(sessions, [gym('2026-03-04', 'Legs'), gym('2026-03-02', 'Push')]), 0);
  assert.equal(nextUp(sessions, [gym('2026-03-02', 'Push'), gym('2026-03-04', 'Arms'), session('2026-03-05', 'gym'), session('2026-03-06', 'yoga', { title: 'Pull' })]), 1, 'other names, no name and other types are skipped');
});
