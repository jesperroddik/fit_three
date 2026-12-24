import { test, describe as group } from 'node:test';
import assert from 'node:assert/strict';
import { RULES, review, pastWeeks, skipped, swap, smaller, add, easier, ramp, refit, sum, warning, feelings, standIn } from '../js/review.js';
import { parse, pack } from '../js/weeks.js';
import { day, iso, addDays } from '../js/stats.js';
import { session, run, today, NOW, THIS_WEEK, PAST } from './helpers.js';

const text = days => days.map(d => d.map(p => p.title || p.kind).join(',')).join('|');
const DAYS = parse(['gym', '', 'run', '', 'gym', '', '']);
// Someone who has had the same week since January.
const person = (more, days = DAYS) => ({ week: { from: '2026-01-05', days: pack(days) }, plans: { '2026-01-05': { days: pack(days), part: false } }, ...more });
const on = (monday, d) => iso(addDays(day(monday), d));
// The planned sessions of these weeks, done on their day. `keep` picks which ones.
const done = (weeks, { days = DAYS, keep = () => true, more } = {}) => weeks.flatMap(m => days.flatMap((list, d) => list.filter(p => keep(p, d)).map(p => session(on(m, d), p.kind === 'any' ? 'yoga' : p.kind, more))));
const ask = (profile, sessions) => review(profile, sessions, today());

group('looking back at past weeks', () => {
  const list = done(PAST);
  test('whole weeks, newest first, without this one', () => {
    assert.deepEqual(pastWeeks(person(), list, today(), 3).map(w => [w.monday, w.done, w.planned]), PAST.slice(0, 3).map(m => [m, 3, 3]));
  });
  test('weeks that are excused, eased or from before the plan are left out', () => {
    const mondays = p => pastWeeks(p, list, today(), 3).map(w => w.monday), days = pack(DAYS);
    assert.deepEqual(mondays(person({ excused: { [PAST[0]]: true } })), [PAST[1], PAST[2]]);
    assert.deepEqual(mondays(person({ only: { [PAST[1]]: days } })), [PAST[0], PAST[2]]);
    assert.deepEqual(mondays(person({ plans: { [PAST[1]]: { days, part: false } } })), [PAST[0], PAST[1]]);
    assert.deepEqual(mondays(person({ plans: { [PAST[1]]: { days, part: true } } })), [PAST[0]], 'changed in the middle of the week');
    assert.deepEqual(mondays({}), []);
  });
  test('the sessions skipped most often', () => {
    const weeks = pastWeeks(person(), done(PAST, { keep: (p, d) => p.kind !== 'run' && !(d === 4) }), today(), 2);
    assert.deepEqual(skipped(weeks).map(p => [p.day, p.kind, p.n]), [[4, 'gym', 2], [2, 'run', 2]]);
  });
});

group('changing a week never changes the one it was given', () => {
  const days = parse(['gym', 'run:Easy run', 'gym', '', 'gym', '', 'run:Long run']), before = structuredClone(days);
  const same = f => { const out = f(); assert.deepEqual(days, before); return out; };

  test('swap', () => {
    assert.equal(text(same(() => swap(days, { day: 1, kind: 'run', title: 'Easy run' }, 'swim'))), 'gym|swim|gym||gym||Long run');
    assert.deepEqual(swap(days, { day: 3, kind: 'run' }, 'swim'), days, 'not in the week');
  });
  test('add uses the free day furthest from the others, or the given day', () => {
    assert.equal(text(add(parse(['gym', '', '', '', '', '', '']), 'run')), 'gym|||run|||');
    assert.equal(text(same(() => add(days, 'swim', 0))), 'gym,swim|Easy run|gym||gym||Long run');
    assert.equal(add(parse(Array(7).fill('gym')), 'run'), null);
  });
  test('smaller drops what is skipped most, and keeps at least one', () => {
    const weeks = [{ done: 4, open: [{ day: 4, kind: 'gym' }] }, { done: 4, open: [{ day: 4, kind: 'gym' }] }];
    assert.equal(text(same(() => smaller(days, weeks))), 'gym|Easy run|gym||||Long run');
    assert.equal(text(smaller(days, [{ done: 2, open: [] }])).split('|').filter(Boolean).length, 2, 'as many as were done');
    assert.equal(smaller(parse(['gym', '', '', '', '', '', '']), []).flat().length, 1);
  });
  test('smaller keeps what the goal needs', () => assert.equal(text(smaller(DAYS, [], { kind: 'race_time' })), 'gym||run||||'));
  test('smaller tells sessions of one type apart by day and name, and drops the latest when all else is equal', () => {
    assert.equal(text(smaller(days, [{ done: 4, open: [{ day: 1, kind: 'run', title: 'Easy run' }] }])), 'gym||gym||gym||Long run');
    assert.equal(text(smaller(parse(['run:Hills,run:Track', '', '', '', '', '', '']), [{ done: 1, open: [{ day: 0, kind: 'run', title: 'Track' }] }])), 'Hills||||||');
    assert.equal(text(smaller(DAYS, [])), 'gym||run||||');
  });
  test('easier is about half, one of each type first', () => assert.equal(text(same(() => easier(days))), 'gym|Easy run|gym||||'));
  test('easier keeps each type before it repeats one', () => assert.equal(text(easier(parse(['gym', 'gym', 'gym', '', '', '', 'run']))), 'gym||||||run'));
  test('easier fills free days first when sessions move', () => assert.equal(text(easier(parse(['gym', 'run', 'swim', '', 'yoga', '', '']), 3)), '|||gym|run||'));
  test('easier in the middle of a week moves sessions to the days that are left', () => {
    const out = easier(days, 5); assert.equal(out.flat().length, 2); assert.equal(out.slice(0, 5).flat().length, 0);
  });
});

group('building up', () => {
  const days = parse(['gym', 'run', 'gym', '', 'gym', '', 'run']), sizes = r => Object.entries(r).map(([m, d]) => [m, Object.values(d).flat().length]);
  test('one more session every week, up to the full week', () => assert.deepEqual(sizes(ramp(days, 2, today())), [['2026-03-16', 3], ['2026-03-23', 4]]));
  test('from Friday this week is only a warm-up', () => assert.deepEqual(sizes(ramp(days, 2, day('2026-03-20'))), [['2026-03-16', 3], ['2026-03-23', 3], ['2026-03-30', 4]]));
  test('nothing to build up to', () => assert.deepEqual(ramp(days, 5, today()), {}));
  test('after a new usual week, the weeks ahead keep their size and use its sessions', () => {
    const only = { [PAST[0]]: { 0: [{ kind: 'gym' }] }, [THIS_WEEK]: { 0: [{ kind: 'gym' }], 2: [{ kind: 'gym' }] }, '2026-03-23': pack(days) };
    const out = refit(only, parse(['swim', 'swim', 'swim', '', '', '', '']), THIS_WEEK);
    assert.deepEqual(out[PAST[0]], only[PAST[0]], 'past weeks stay');
    assert.deepEqual(Object.values(out[THIS_WEEK]).flat(), [{ kind: 'swim' }, { kind: 'swim' }]);
    assert.ok(!('2026-03-23' in out), 'no longer easier than the usual week');
    assert.deepEqual(refit(undefined, days, THIS_WEEK), {});
  });
});

test('a week in words', () => { assert.equal(sum(parse(['gym', 'any', 'gym', 'run'])), '2 gym sessions, 1 of any type, 1 run'); assert.equal(sum([[], []]), 'Nothing planned'); });

test('warns when a new week holds too little for the goal', () => {
  const goal = { kind: 'race_time', km: 5, minutes: 25, days: 3, started: '2026-01-05' }, less = parse(['run', 'gym', '', '', '', '', '']);
  assert.equal(warning({ goal }, less), 'This leaves 1 run a week. That is little for your goal: 5 km in 25:00.');
  assert.match(warning({ goal }, parse(['gym'])), /^This leaves no runs a week/);
  assert.equal(warning({ goal }, parse(['run', 'run'])), '');
  assert.equal(warning({ goal, week: { days: pack(less) } }, less), '', 'it was already that little');
  assert.equal(warning({}, less), '');
});

group('how sessions felt', () => {
  const felt = (date, f, kind = 'run') => session(date, kind, { felt: f });
  test('counts two weeks, and only sessions with an answer', () => {
    const list = [felt('2026-03-04', 'hard'), felt('2026-03-05', 'hard'), felt('2026-03-10', 'painful', 'gym'), felt('2026-03-12', 'easy'), felt('2026-03-13', 'right'), session('2026-03-14', 'run'), felt('2026-03-19', 'hard')];
    assert.deepEqual(feelings(person(), list, today()), { rated: 4, hard: 2, easy: 1, painful: 1, kinds: ['gym'] });
  });
  test('answers from before the last review are left out', () => assert.equal(feelings(person({ review: { last: '2026-03-12' } }), [felt('2026-03-12', 'hard'), felt('2026-03-13', 'hard')], today()).rated, 1));
  test('the type that hurt most comes first', () => assert.deepEqual(feelings(person(), [felt('2026-03-10', 'painful', 'gym'), felt('2026-03-11', 'painful'), felt('2026-03-12', 'painful')], today()).kinds, ['run', 'gym']));
  test('answers from the day the plan began count, or from the next Monday when it changed in the middle of a week', () => {
    const rated = (monday, part) => feelings(person({ plans: { [monday]: { days: pack(DAYS), part } } }), [felt('2026-03-09', 'hard'), felt('2026-03-16', 'hard')], today()).rated;
    assert.deepEqual([rated(PAST[0], false), rated(PAST[0], true)], [2, 1]);
  });
  test('after the week changed only pain still counts', () => {
    const f = feelings(person({ plans: { [THIS_WEEK]: { days: pack(DAYS), part: false } } }), [felt('2026-03-12', 'painful'), felt('2026-03-12', 'hard')], today());
    assert.deepEqual([f.rated, f.painful], [0, 1]);
  });
});

group('what the app asks', () => {
  const steady = done(PAST), poor = done(PAST, { keep: (p, d) => d === 0 }), hurt = [...steady, ...['2026-03-16', '2026-03-17'].map(d => session(d, 'run', { felt: 'painful' }))];

  test('nothing, for an empty log or a week without a plan', () => { assert.equal(ask({}, []), null); assert.equal(ask({}, steady), null); assert.equal(ask(person({ week: { from: NOW, days: pack(DAYS) } }), []), null); });
  test('nothing, when suggestions are off, whatever happened', () => { for (const list of [[], poor, hurt]) assert.equal(ask(person({ review: { off: true } }), list), null); });
  test('nothing until tomorrow after "not now"', () => { assert.equal(ask(person({ review: { later: NOW } }), poor), null); assert.equal(ask(person({ review: { later: '2026-03-17' } }), poor).id, 'under'); });
  test('at most once a week', () => { assert.equal(ask(person({ review: { last: THIS_WEEK } }), poor), null); assert.equal(ask(person({ review: { last: '2026-03-15' } }), poor).id, 'under'); });

  test('back after 14 days without a session', () => {
    const last = d => ask(person(), [session(d, 'gym')]);
    assert.deepEqual(last('2026-03-04'), { id: 'back', never: false, days: 14, last: '2026-03-04' });
    assert.notEqual(last('2026-03-05')?.id, 'back');
    assert.notEqual(ask(person({ review: { back: '2026-03-10' } }), [session('2026-02-01', 'gym')])?.id, 'back', 'they already answered');
  });
  test('back, for someone who planned a week but never logged', () => assert.deepEqual([ask(person(), []).id, ask(person(), []).never], ['back', true]));
  test('a session in the future does not count as training', () => assert.equal(ask(person(), [session('2026-02-01', 'gym'), session('2026-04-01', 'gym')]).id, 'back'));

  test('two painful sessions in two weeks', () => {
    assert.deepEqual(ask(person(), hurt), { id: 'pain', key: 'pain', n: 2, kinds: ['run'] });
    assert.notEqual(ask(person(), hurt.slice(0, -1))?.id, 'pain');
  });
  test('another workout instead, in two of three weeks', () => {
    const swims = [PAST[0], PAST[1]].map(m => session(on(m, 3), 'swim')), list = [...done(PAST, { keep: p => p.kind !== 'run' }), ...swims], r = ask(person(), list);
    assert.deepEqual([r.id, r.kind, r.times, r.weeks, r.day], ['other', 'swim', 2, 3, 3]); assert.deepEqual([r.skip.day, r.skip.kind], [2, 'run']);
    assert.notEqual(ask(person(), list.slice(0, -1))?.id, 'other', 'one week is not a pattern');
  });
  test('mostly hard, from four answers', () => {
    const rate = (n, f, m = 'right') => steady.map(s => { const i = steady.filter(x => x.date >= '2026-03-05').indexOf(s); return i < 0 ? s : { ...s, felt: i < n ? f : m }; });
    const near = [...rate(3, 'hard'), session('2026-03-16', 'gym', { felt: 'hard' })]; // 6 March and the three of last week, then Monday
    assert.deepEqual(ask(person(), near), { id: 'hard', key: 'hard', n: 4, of: 5 });
    assert.notEqual(ask(person(), rate(1, 'hard'))?.id, 'hard');
    assert.notEqual(ask(person(), steady.map(s => s.date >= '2026-03-09' ? { ...s, felt: 'hard' } : s))?.id, 'hard', 'only three answers');
  });
  test('the workout and the day that come up most often', () => {
    const weeks = PAST.slice(0, 3), kept = done(PAST, { keep: p => p.kind !== 'run' }), extra = (m, d, kind) => session(on(m, d), kind);
    const r = ask(person(), [...kept, extra(weeks[0], 1, 'yoga'), extra(weeks[1], 1, 'yoga'), extra(weeks[0], 6, 'swim'), extra(weeks[1], 6, 'swim'), extra(weeks[2], 1, 'swim')]);
    assert.deepEqual([r.kind, r.key, r.times, r.day], ['swim', 'other:swim', 3, 6]);
    assert.equal(ask(person(), [...done(PAST), extra(weeks[0], 1, 'swim'), extra(weeks[1], 1, 'swim')]).skip, null, 'nothing is skipped for it');
  });
  test('well under the plan in two of three weeks', () => {
    const r = ask(person(), poor); assert.deepEqual([r.id, r.done, r.planned], ['under', 3, 9]);
    assert.notEqual(ask(person(), done(PAST, { keep: (p, d) => d !== 4 }))?.id, 'under', 'two of three sessions is enough');
    assert.notEqual(ask(person({ excused: { [PAST[0]]: true, [PAST[1]]: true } }), poor)?.id, 'under');
  });
  test('mostly easy, when everything planned was done', () => {
    const easy = steady.map(s => ({ ...s, felt: 'easy' }));
    const r = ask(person(), easy); assert.deepEqual([r.id, r.n, r.of, r.kinds], ['easy', 4, 4, ['gym', 'run']]);
    assert.notEqual(ask(person(), easy.filter(s => s.date !== on(PAST[0], 4)))?.id, 'easy');
  });
  test('four full weeks', () => { assert.deepEqual(ask(person(), steady), { id: 'full', key: 'full', kinds: ['gym', 'run'] }); assert.equal(ask(person(), done(PAST.slice(0, 3))), null); });
  test('not four full weeks when no day is free', () => { const days = parse(Array(7).fill('any')); assert.equal(ask(person({}, days), done(PAST, { days })), null); });

  group('four weeks without progress', () => {
    const goal = { kind: 'pain_free', minutes: 30, days: 3, started: '2026-01-05' }, runs = (before, after) => done(PAST).map(s => s.kind === 'run' ? { ...s, mode: 'steady', seconds: (s.date < '2026-02-18' ? before : after) * 60 } : s);
    test('asks when the longest run is the same', () => { const r = ask(person({ goal }), runs(15, 15)); assert.deepEqual([r.id, r.now], ['still', '15 min']); });
    test('not with progress, a new goal, or one that is reached or kept', () => {
      assert.equal(ask(person({ goal }), runs(15, 20)).id, 'full');
      assert.equal(ask(person({ goal: { ...goal, started: '2026-03-01' } }), runs(15, 15)).id, 'full');
      assert.equal(ask(person({ goal }), runs(30, 30)).id, 'full');
      assert.equal(ask(person({ goal: { ...goal, kept: '2026-02-01' } }), runs(30, 30)).id, 'full');
    });
    test('works for body weight and logged numbers too, by what was known four weeks ago', () => {
      const weight = kg => ask(person({ goal: { kind: 'muscle', measure: 'weight', start_kg: 70, kg: 75, days: 3, started: '2026-01-05' }, weights: { '2026-02-01': 71, '2026-03-10': kg } }), steady).id;
      const number = n => ask(person({ goal: { kind: 'own', measure: 'number', name: 'Pull-ups', from: 1, amount: 9, days: 3, started: '2026-01-05', log: { '2026-02-01': 4, '2026-03-10': n } } }), steady).id;
      assert.deepEqual([weight(71), weight(72), number(4), number(5)], ['still', 'full', 'still', 'full']);
    });
    test('not when nothing was logged that could show it', () => assert.equal(ask(person({ goal: { ...goal, from: 15 } }), steady).id, 'full'));
  });

  test('a declined suggestion stays away for its time, then comes back', () => {
    const quiet = until => ask(person({ review: { quiet: { under: until } } }), poor);
    assert.equal(quiet('2026-03-19'), null); assert.equal(quiet(NOW).id, 'under'); assert.equal(RULES.quiet, 28);
  });
  test('declining one question leaves room for the next', () => assert.equal(ask(person({ review: { quiet: { pain: '2026-04-01' } } }), hurt).id, 'full'));
});

group('counting a session instead of a planned one', () => {
  const offer = (list, id, p = person()) => standIn(p, list, id, today()).map(p => `${p.day} ${p.kind}`);
  test('offers what is still open, of another type', () => { const s = session(NOW, 'swim'); assert.deepEqual(offer([s, session(THIS_WEEK, 'gym')], s.id), ['2 run', '4 gym']); });
  test('not for a planned session, one already counted, one from last week, or an unknown one', () => {
    const planned = run(NOW, 20), counted = session(NOW, 'swim', { instead: { kind: 'run', day: 2 } }), old = session(PAST[0], 'swim');
    for (const s of [planned, counted, old]) assert.deepEqual(offer([s], s.id), []);
    assert.deepEqual(offer([], 'gone'), []);
  });
  test('not without a plan', () => { const s = session(NOW, 'swim'); assert.deepEqual(offer([s], s.id, {}), []); });
  test('follows the plan of an easier week', () => { const s = session(NOW, 'swim'); assert.deepEqual(offer([s], s.id, person({ only: { [THIS_WEEK]: { 4: [{ kind: 'gym' }] } } })), ['4 gym']); });
});
