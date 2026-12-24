// Checks the lists people add to: workout types, exercises, gym splits, week templates and goals.
import { test, describe as group } from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, typeOf, has, count } from '../js/types.js';
import { EXERCISES } from '../js/exercises.js';
import { SPLITS } from '../js/programmes.js';
import { WEEKS, parse } from '../js/weeks.js';
import { GOALS, by } from '../js/goals.js';
import { key } from '../js/stats.js';
import { GOAL_EXAMPLES, nameGoal } from './helpers.js';

const unique = (list, what) => assert.equal(new Set(list).size, list.length, `${what} appear twice`);
const planned = kind => kind === 'any' || TYPES.some(t => t.id === kind);
const every = Object.values(EXERCISES).flat().map(key);

group('workout types', () => {
  test('are complete', () => {
    unique(TYPES.map(t => t.id), 'ids');
    for (const t of TYPES) {
      for (const f of ['id', 'name', 'one', 'many', 'eg']) assert.ok(t[f], `${t.id} has no ${f}`);
      assert.match(t.one, /^an? /, `${t.id}: "one" starts with a or an`);
      assert.ok(['circle', 'square', 'half', 'diamond'].includes(t.shape), `${t.id}: shape ${t.shape}`);
      for (const f of t.fields) assert.ok(['km', 'route', 'walk', 'pain', 'sets'].includes(f), `${t.id}: field ${f}`);
    }
  });
  test('an unknown type is shown as Other, which stays last', () => { assert.equal(TYPES.at(-1).id, 'other'); assert.equal(typeOf('juggling').id, 'other'); });
  test('has', () => { assert.ok(has('run', 'km')); assert.ok(has('crossfit', 'sets')); assert.ok(!has('yoga', 'km')); });
  test('count', () => { assert.equal(count(1, 'run'), '1 run'); assert.equal(count(0, 'run'), '0 runs'); assert.equal(count(2, 'gym'), '2 gym sessions'); assert.equal(count(1, 'hiit'), '1 HIIT session or class'); });
});

test('exercises are only listed once', () => unique(every, 'exercises'));

group('gym splits', () => {
  test('have their own id', () => unique(SPLITS.map(s => s.id), 'ids'));
  for (const s of SPLITS) test(`${s.name} only uses exercises from the list`, () => {
    unique(s.days.map(d => key(d.name)), 'session names');
    for (const d of s.days) for (const e of [...d.base, ...d.more]) assert.ok(every.includes(key(e)), `${d.name}: ${e}`);
  });
});

group('week templates', () => {
  for (const w of WEEKS) test(`${w.name} has seven days of known types`, () => {
    assert.equal(w.days.length, 7);
    for (const p of parse(w.days).flat()) assert.ok(planned(p.kind), p.kind);
  });
});

group('goals', () => {
  test('every goal has an example in helpers.js, so the tests cover it', () => assert.deepEqual([...new Set(GOAL_EXAMPLES.map(g => g.kind))], GOALS.map(g => g.id)));
  for (const g of GOAL_EXAMPLES) test(`${nameGoal(g)}: a week for 2 to 6 days`, () => {
    const week = by(GOALS.find(k => k.id === g.kind).week, g);
    for (const n of [2, 3, 4, 5, 6]) {
      const items = parse([week[n]])[0];
      assert.equal(items.length, n, `${n} days`);
      for (const p of items) assert.ok(planned(p.kind), p.kind);
    }
  });
});
