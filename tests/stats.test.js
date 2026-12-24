import { test, describe as group, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/stats.js';
import { TYPES } from '../js/types.js';
import { session, run, lift, today, THIS_WEEK } from './helpers.js';

group('dates', () => {
  const zone = process.env.TZ;
  afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

  for (const tz of ['UTC', 'Europe/Copenhagen', 'America/Los_Angeles', 'Pacific/Auckland']) test(`keep the local day in ${tz}`, () => {
    process.env.TZ = tz;
    assert.equal(S.iso(S.day('2026-03-05')), '2026-03-05');
    assert.equal(S.iso(new Date(2026, 2, 5, 0, 5)), '2026-03-05', 'just after midnight');
    assert.equal(S.iso(new Date(2026, 2, 5, 23, 55)), '2026-03-05', 'just before midnight');
    // A whole year, day by day, crosses every change of the clock.
    for (let i = 0, d = S.day('2026-01-01'); i < 365; i++, d = S.addDays(d, 1)) assert.equal(S.iso(d), new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10));
  });

  test('addDays crosses months, years and leap days, both ways', () => {
    const add = (s, n) => S.iso(S.addDays(S.day(s), n));
    assert.equal(add('2026-12-31', 1), '2027-01-01');
    assert.equal(add('2028-02-28', 1), '2028-02-29');
    assert.equal(add('2026-03-01', -1), '2026-02-28');
  });

  test('weeks start on Monday', () => {
    const monday = s => S.iso(S.monday(S.day(s)));
    assert.equal(monday('2026-03-16'), '2026-03-16', 'a Monday');
    assert.equal(monday('2026-03-18'), '2026-03-16', 'a Wednesday');
    assert.equal(monday('2026-03-22'), '2026-03-16', 'a Sunday');
    assert.equal(monday('2027-01-01'), '2026-12-28', 'across a new year');
  });
});

test('clock writes seconds as time', () => {
  for (const [seconds, text] of [[0, '0:00'], [5, '0:05'], [330, '5:30'], [3600, '1:00:00'], [3725, '1:02:05'], [3599.6, '1:00:00']]) assert.equal(S.clock(seconds), text);
});

group('the time field', () => {
  test('reads minutes, minutes and seconds, and hours', () => {
    for (const [text, seconds] of [['32', 1920], ['32:45', 1965], ['0:45', 45], ['90', 5400], ['90:30', 5430], ['1:02:45', 3765], ['1:02:', 3720], ['32:', 1920], [' 32 ', 1920], ['', 0], [undefined, 0]]) assert.equal(S.readTime(text), seconds, text);
  });

  test('refuses what is not a time', () => {
    for (const text of ['abc', '32:5', '32:75', '1:75:00', '1:2:30', '1:02:03:04', ':45', '-5', '32.5']) assert.equal(S.readTime(text), null, text);
  });

  test('a saved time opens as it would be typed, and reads back the same', () => {
    for (const [seconds, text] of [[1920, '32'], [1965, '32:45'], [45, '0:45'], [5400, '90'], [5430, '1:30:30'], [0, ''], [undefined, '']]) assert.equal(S.timeText(seconds), text);
    for (let s = 0; s < 8000; s++) assert.equal(S.readTime(S.timeText(s)), s);
  });
});

test('num keeps at most one decimal', () => {
  for (const [n, text] of [[5, '5'], [5.25, '5.3'], [5.04, '5'], [1234.5, '1,234.5']]) assert.equal(S.num(n), text);
});

group('runs', () => {
  test('time comes from the total, else from the rounds, else is not known', () => {
    assert.equal(S.runSeconds({ seconds: 1200, rounds: 6, run_min: 1, walk_min: 2 }), 1200);
    assert.equal(S.runSeconds({ rounds: 6, run_min: 1, walk_min: 2 }), 6 * 3 * 60);
    assert.equal(S.runSeconds({ rounds: 3, run_min: 8 }), 24 * 60);
    assert.equal(S.runSeconds({ run_min: 8 }), 0);
    assert.equal(S.runSeconds({}), 0);
  });

  test('the longest stretch is one round, or a whole steady run', () => {
    assert.equal(S.longestStretch({ mode: 'rounds', rounds: 6, run_min: 3, seconds: 1440 }), 180);
    assert.equal(S.longestStretch({ mode: 'steady', seconds: 1200 }), 1200);
    assert.equal(S.longestStretch({ seconds: 1200 }), 0, 'nobody said if there were walk breaks');
    assert.equal(S.longestStretch({ mode: 'rounds' }), 0);
  });

  test('pace needs both distance and time', () => {
    assert.equal(S.pace({ km: 5, seconds: 1500 }), 300);
    assert.equal(S.pace({ km: 5 }), null);
    assert.equal(S.pace({ seconds: 1500 }), null);
  });

  test('the worst of the two pain scores counts, and 0 is a score', () => {
    assert.equal(S.worstPain({ pain: 1, pain_next: 4 }), 4);
    assert.equal(S.worstPain({ pain: 0 }), 0);
    assert.equal(S.worstPain({}), -1);
  });

  test('calm and hurt: a pain score wins over the answer, except that a painful run is never calm', () => {
    for (const [r, calm, hurt] of [
      [{}, false, false],
      [{ pain: 2 }, true, false], [{ pain: 3 }, false, false], [{ pain: 4 }, false, false], [{ pain: 5 }, false, true],
      [{ pain: 0, pain_next: 6 }, false, true],
      [{ felt: 'easy' }, true, false], [{ felt: 'right' }, true, false], [{ felt: 'hard' }, true, false], [{ felt: 'painful' }, false, true],
      [{ felt: 'easy', pain: 5 }, false, true], [{ felt: 'painful', pain: 1 }, false, false],
    ]) assert.deepEqual([S.calm(r), S.hurt(r)], [calm, hurt], JSON.stringify(r));
  });
});

test('names that differ only in capitals, spaces or hyphens are the same', () => {
  assert.equal(S.key('  Bent-Over  ROW '), S.key('bent over row'));
  assert.notEqual(S.key('Squat'), S.key('Front squat'));
  assert.equal(S.key('Bænkpres'), 'bænkpres', 'letters outside English are kept');
  assert.equal(S.key(''), '');
});

group('lists', () => {
  test('newestFirst sorts by day, then id, and leaves the list alone', () => {
    const list = [{ id: 'a', date: '2026-03-01' }, { id: 'b', date: '2026-03-02' }, { id: 'c', date: '2026-03-01' }];
    assert.deepEqual(S.newestFirst(list).map(s => s.id), ['b', 'c', 'a']);
    assert.deepEqual(list.map(s => s.id), ['a', 'b', 'c']);
  });

  test('byDate groups sessions of the same day', () => {
    const a = session('2026-03-01', 'run'), b = session('2026-03-01', 'gym'), c = session('2026-03-02', 'yoga');
    assert.deepEqual(S.byDate([a, b, c]), { '2026-03-01': [a, b], '2026-03-02': [c] });
  });

  test('inWeek holds Monday to Sunday', () => {
    const list = ['2026-03-15', '2026-03-16', '2026-03-22', '2026-03-23'].map(d => session(d, 'run'));
    assert.deepEqual(S.inWeek(list, S.day(THIS_WEEK)).map(s => s.date), ['2026-03-16', '2026-03-22']);
  });

  test('lastWeeks adds up each week, with this week last and empty weeks as 0', () => {
    const list = [session('2026-03-02', 'run', { km: 3 }), session('2026-03-08', 'run', { km: 4 }), session('2026-03-17', 'run', { km: 5 }), session('2026-03-17', 'gym')];
    assert.deepEqual(S.lastWeeks(list, today(), s => s.km || 0, 3), [{ start: '2026-03-02', value: 7 }, { start: '2026-03-09', value: 0 }, { start: '2026-03-16', value: 5 }]);
    assert.equal(S.lastWeeks([], today(), () => 1).length, 12);
  });

  test('kindsIn counts the types, most common first', () => {
    assert.deepEqual(S.kindsIn(['run', 'gym', 'gym'].map(k => session('2026-03-01', k))), [{ kind: 'gym', n: 2 }, { kind: 'run', n: 1 }]);
    assert.deepEqual(S.kindsIn([]), []);
  });

  test('weighIns go from oldest to newest, and there may be none', () => {
    assert.deepEqual(S.weighIns({ weights: { '2026-03-02': 71, '2026-02-01': 70 } }), [{ date: '2026-02-01', kg: 70 }, { date: '2026-03-02', kg: 71 }]);
    assert.deepEqual(S.weighIns({}), []);
    assert.deepEqual(S.weighIns(undefined), []);
  });
});

group('how a session is described', () => {
  for (const t of TYPES) test(`${t.name} with only a date and a type`, () => {
    assert.deepEqual(S.describe(session('2026-03-01', t.id)), { title: t.id === 'other' ? 'Session' : t.name, detail: '', value: '' });
  });

  const is = (s, title, detail, value) => assert.deepEqual(S.describe(s), { title, detail, value });
  test('a steady run', () => is(run('2026-03-01', 25, { km: 5 }), 'Run', '25:00 without a break, 5:00 per km', '5 km'));
  test('a run with walk breaks', () => is(session('2026-03-01', 'run', { mode: 'rounds', rounds: 6, run_min: 2, walk_min: 1 }), 'Run', '6 x (2 min run, 1 min walk)', '18 min'));
  test('a run with a round but no number of rounds', () => is(session('2026-03-01', 'run', { mode: 'rounds', run_min: 2 }), 'Run', '2 min run', ''));
  test('a ride shows speed instead of pace', () => is(session('2026-03-01', 'bike', { km: 30, seconds: 3600 }), 'Bike ride', '1:00:00, 30 km/h', '30 km'));
  test('a named session also says its type', () => is(session('2026-03-01', 'racket', { title: 'Padel', seconds: 5400 }), 'Padel', 'Racket sport', '90 min'));
  test('a name that is the type is not repeated', () => is(session('2026-03-01', 'yoga', { title: 'yoga' }), 'yoga', '', ''));
  test('a named session of another type', () => is(session('2026-03-01', 'other', { title: 'Juggling' }), 'Juggling', '', ''));
  test('gym with sets', () => is(lift('2026-03-01', 'Squat', [5, 100], [5, 100]), 'Gym', 'Squat', '2 sets'));
  test('one set', () => is(lift('2026-03-01', 'Squat', [5, 100]), 'Gym', 'Squat', '1 set'));
  test('how it felt, and what it counted as', () => is(session('2026-03-01', 'swim', { felt: 'hard', instead: { kind: 'run', day: 0 } }), 'Swim', 'Counted as Run, Felt hard', ''));
  test('a type that is not known any more', () => is(session('2026-03-01', 'juggling'), 'Other', '', ''));
});

group('lifts', () => {
  const set = (reps, kg) => ({ reps, kg });

  test('the top set is the heaviest, then the one with most reps', () => {
    assert.deepEqual(S.topSet({ sets: [set(10, 50), set(3, 60), set(5, 60)] }), set(5, 60));
    assert.equal(S.topSet({ sets: [] }), null);
    assert.equal(S.topSet({}), null);
  });

  test('each exercise has its first and latest top set, most trained first', () => {
    const list = [lift('2026-03-09', 'squat', [5, 105]), lift('2026-03-02', 'Squat ', [5, 100]), lift('2026-03-03', 'Lunge', [10, 20]), lift('2026-01-01', 'Squat', [5, 60]), session('2026-03-04', 'gym'), lift('2026-03-05', 'Crunch')];
    assert.deepEqual(S.lifts(list, '2026-02-01'), [{ name: 'squat', first: set(5, 100), last: set(5, 105), times: 2 }, { name: 'Lunge', first: set(10, 20), last: set(10, 20), times: 1 }]);
  });

  test('the first day counts', () => assert.equal(S.lifts([lift('2026-03-02', 'Squat', [5, 100])], '2026-03-02').length, 1));

  test('a set in words', () => {
    for (const [s, text] of [[set(5, 62.5), '5 x 62.5 kg'], [set(8, 0), '8 reps'], [set(1, 0), '1 rep'], [set(0, 60), '60 kg'], [set(0, 0), '']]) assert.equal(S.setText(s), text);
  });

  test('all sets in one line, together when the weight is the same', () => {
    assert.equal(S.setsText([set(10, 60), set(10, 60), set(8, 60)]), '10, 10, 8 x 60 kg');
    assert.equal(S.setsText([set(10, 60), set(8, 65)]), '10 x 60 kg, 8 x 65 kg');
    assert.equal(S.setsText([set(10, 0), set(8, 0)]), '10, 8 reps');
  });

  test('last time is the latest session where the exercise has sets', () => {
    const list = [lift('2026-03-02', 'Squat', [5, 100]), lift('2026-03-09', 'Squat'), lift('2026-02-02', 'Squat', [5, 90]), session('2026-03-10', 'gym')];
    assert.deepEqual(S.lastSets(list, 'SQUAT'), [set(5, 100)]);
    assert.equal(S.lastSets(list, 'Lunge'), null);
  });

  test('the change since the first time', () => {
    const change = (first, last, times = 2) => S.change({ first, last, times });
    assert.equal(change(set(5, 60), set(5, 60), 1), 'First time');
    assert.equal(change(set(5, 60), set(3, 62.5)), '+2.5 kg');
    assert.equal(change(set(5, 60), set(5, 55)), '\u22125 kg');
    assert.equal(change(set(5, 60), set(6, 60)), '+1 rep');
    assert.equal(change(set(5, 60), set(3, 60)), '\u22122 reps');
    assert.equal(change(set(5, 60), set(5, 60)), 'Same as first time');
  });
});
