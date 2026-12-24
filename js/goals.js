// The kinds of goal. Add one by adding an object to GOALS; nothing else needs to change.
//   fields    what the person fills in; when(values, current goal) decides if a field is shown. optional: may be left empty
//   check     a sentence if the values do not make sense together, or ''
//   title     the goal in words
//   week      sessions for 2 to 6 training days, as 'kind' or 'kind:Name', or 'any' for any type.
//             It is a suggestion: people can change every day (js/weeks.js)
//   progress  {now, target, pct, label}
//   from      in every goal that has it: where the person was before they started, in their own words. It sets the first step
//   next      one sentence on what to do next, or ''
//   rules     how the plan adapts, shown to the person
//   felt      how it uses the answer to how a session felt, shown while that is asked
//   ends      true if the goal can be reached, false if it is a weekly habit
//   raise     the next target to suggest once it is reached
//   was       where the person was when they started, or ''
//   needs     the sessions the goal depends on, and how few a week is too few
//   measured  true if something was logged since a day that could have shown progress
import { inWeek, monday, newestFirst, longestStretch, worstPain, calm, hurt, runSeconds, setCount, weighIns, topSet, clock, num, key, iso, day } from './stats.js';
import { has, typeOf, count, TYPES } from './types.js';

const pct = (a, b) => Math.max(0, Math.min(100, Math.floor(a / b * 100 + 1e-9)));
const runs = list => newestFirst(list.filter(s => s.kind === 'run'));

// Steps from walking to running without a break. [rounds, run minutes, walk minutes]
export const LADDER = [[6, 1, 2], [6, 2, 2], [6, 3, 1], [3, 8, 1], [1, 15, 0], [1, 20, 0], [1, 25, 0], [1, 30, 0], [1, 40, 0], [1, 50, 0], [1, 60, 0]];
export const stepName = ([n, r, w]) => w ? `${n} x (${r} min run, ${w} min walk)` : `${r} min without a break`;

// The next step after the latest runs: up after two calm runs, back after a painful one, the same again after a hard one.
// After two weeks or more without a run it starts lower, one step for every two weeks, unless the person chose to carry on.
const AWAY = 14;
const off = (last, today, back) => { const n = last && today ? Math.round((day(iso(today)) - day(last)) / 864e5) : 0; return n >= AWAY && !(back > last) ? n : 0; };
const weeksOff = n => `${Math.floor(n / 7)} weeks`;
// The day someone chose to carry on as planned after a break. Easing back in keeps the lower step.
export const carriedOn = p => p?.review?.gentle ? null : p?.review?.back;
// from: {minutes, day}, what someone could run when they chose the goal. It counts until they have logged a run.
export function nextStep(list, target, today, back, from) {
  const steps = LADDER.filter(([, r, w]) => w || r < target).concat([[1, target, 0]]);
  const reach = min => { let i = 0; steps.forEach(([, m], k) => { if (min >= m) i = k; }); return i; }, at = r => reach(longestStretch(r) / 60);
  const all = runs(list), [a, b] = all.filter(longestStretch), last = all[0];
  if (from?.minutes && !(a?.date >= from.day)) { const step = steps[reach(from.minutes)]; return { text: `Start with ${stepName(step)}.`, step }; }
  if (!a) return { text: `Start with ${stepName(steps[0])}.`, step: steps[0] };
  const i = at(a), now = worstPain(last), lower = steps[Math.max(0, i - 1)], away = off(last.date, today, back);
  if (away) { const step = steps[Math.max(0, i - Math.floor(away / AWAY))]; return { text: `${weeksOff(away)} without a run. Start again with ${stepName(step)}.`, step }; }
  if (hurt(last)) return { text: `${now > 4 ? `Pain was ${now}` : 'Your last run was painful'}. Step back to ${stepName(lower)}.`, step: lower };
  if (worstPain(a) < 0 && !a.felt) return { text: `Repeat ${stepName(steps[i])}. Score the pain after your runs, and the plan can move you up.`, step: steps[i] };
  if (calm(a) && a.felt === 'hard' && i < steps.length - 1) return { text: `Your last run felt hard. Repeat ${stepName(steps[i])}.`, step: steps[i] };
  if (calm(a) && b && at(b) >= i && calm(b) && i < steps.length - 1) return { text: `Two calm runs in a row. Next: ${stepName(steps[i + 1])}.`, step: steps[i + 1] };
  return { text: `Repeat ${stepName(steps[i])}.`, step: steps[i] };
}

// The two ways to measure building muscle. Someone without an answer yet is asked.
export const MEASURES = [
  { value: 'weight', name: 'Body weight', blurb: 'You set a goal weight and log your weight now and then' },
  { value: 'lifts', name: 'What I lift', blurb: 'You log sets, reps and weight, and see each exercise move' },
];
export const startOf = g => ({ minutes: g.from, day: since(g) });
const sessions = n => `${n} ${n === 1 ? 'session' : 'sessions'}`;
const since = g => g.since || g.started;
const liftsOf = (list, name) => newestFirst(list).filter(s => (s.exercises || []).some(e => key(e.name) === key(name) && topSet(e))).map(s => topSet(s.exercises.find(e => key(e.name) === key(name) && topSet(e))));
// The best set before two weaker sessions in a row, or null.
export function weaker(list, name) { const [a, b, c] = liftsOf(list, name), less = x => x.kg < c.kg || x.kg === c.kg && x.reps < c.reps; return c && less(a) && less(b) ? c : null; }
const strength = list => list.filter(s => has(s.kind, 'sets'));

const RUNNING = { fits: k => k === 'run', one: 'run', many: 'runs', min: 2 }, LIFTING = { fits: k => has(k, 'sets'), one: 'gym session', many: 'gym sessions', min: 2 };
const raceTimes = (g, list) => runs(list).filter(r => r.date >= since(g) && r.km >= g.km && runSeconds(r)).map(r => runSeconds(r) / r.km * g.km);

// ---------- someone's own goal
export const OWN = [
  { value: 'weekly', name: 'Times a week', blurb: 'For example yoga twice a week' },
  { value: 'total', name: 'A total', blurb: 'For example 50 swims, or 500 km by bike' },
  { value: 'best', name: 'One big session', blurb: 'For example a 100 km ride, or a 20 km hike' },
  { value: 'number', name: 'A number I log myself', blurb: 'For example pull-ups in a row, or resting heart rate' },
  { value: 'done', name: 'I decide when it is done', blurb: 'For example finish a race, or learn to swim' },
];
const UNITS = [{ id: 'sessions', name: 'Sessions', for: ['total'] }, { id: 'km', name: 'Kilometres', for: ['total', 'best'] }, { id: 'hours', name: 'Hours', for: ['total'] }, { id: 'min', name: 'Minutes', for: ['best'] }];
const needsName = v => v.measure === 'number' || v.measure === 'done', counts = v => ['weekly', 'total', 'best'].includes(v.measure);
const fitsOwn = (g, kind) => !counts(g) || g.type === 'any' || kind === g.type;
const amountOf = (g, s) => g.unit === 'km' ? s.km || 0 : g.unit === 'hours' ? runSeconds(s) / 3600 : g.unit === 'min' ? runSeconds(s) / 60 : 1;
const ownText = (g, n) => g.measure === 'number' ? [num(n), g.word].filter(Boolean).join(' ') : g.unit === 'sessions' ? g.type === 'any' ? sessions(n) : count(n, g.type) : g.unit === 'hours' ? `${num(n)} ${n === 1 ? 'hour' : 'hours'}` : `${num(n)} ${g.unit}`;
const neat = n => { const a = Math.abs(n), step = a >= 50 ? 10 : a >= 10 ? 5 : 1; return Math.sign(n) * Math.max(1, Math.round(a / step) * step); };
// The numbers logged for an own goal, oldest first, in the shape of weigh-ins so they share one chart.
export const logOf = g => Object.entries(g?.log || {}).map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));

export const GOALS = [
  { id: 'pain_free', mark: 'run', name: 'Run without pain', blurb: 'Build up from run and walk to running without a break',
    fields: [{ id: 'minutes', label: 'Goal: minutes without a break', value: 30, min: 5 }, { id: 'from', label: 'Minutes you can run now, if you know', value: '', min: 1, optional: true }],
    check: v => v.from >= v.minutes ? 'You can already do that. Choose more minutes as your goal.' : '',
    title: g => `Run ${g.minutes} minutes without pain`,
    week: { 2: 'run,run', 3: 'run,run,run', 4: 'run,gym,run,run', 5: 'run,gym,run,gym,run', 6: 'run,gym,run,gym,run,mobility' },
    progress(g, list) { const own = Math.max(0, ...runs(list).filter(r => r.date >= since(g) && worstPain(r) <= 2 && r.felt !== 'painful').map(longestStretch)) / 60, m = Math.max(own, g.from || 0); return { raw: m, now: num(m) + ' min', target: g.minutes + ' min', pct: pct(m, g.minutes), label: g.from > own ? 'Your starting point' : 'Longest run without a break. Painful runs, or runs with pain above 2, do not count' }; },
    next: (g, list, today, profile) => nextStep(list, g.minutes, today, carriedOn(profile), startOf(g)).text,
    ends: () => true, raise: g => ({ minutes: g.minutes + 10 }), needs: RUNNING, measured: (g, list, from) => runs(list).some(r => r.date >= from && longestStretch(r)),
    was: (g, list) => { if (g.from) return num(g.from) + ' min'; const r = runs(list).filter(r => r.date >= since(g) && longestStretch(r)).at(-1); return r ? num(longestStretch(r) / 60) + ' min' : ''; },
    rules: [['Move up when', 'Two runs in a row have pain at 2 or lower'], ['Step back when', 'Pain is above 4 after the run or the next morning'], ['See someone when', 'Pain stays for two weeks: ask a doctor or a physio']],
    felt: 'After a run that felt hard you repeat the step. After a painful one you step back.' },
  { id: 'race_time', mark: 'run', name: 'Run a distance in a set time', blurb: 'For example 5 km in 25 minutes',
    fields: [{ id: 'km', label: 'Distance, km', value: 5, min: 1 }, { id: 'minutes', label: 'Goal time, minutes', value: 25, min: 1 }, { id: 'from', label: 'Your time now, minutes, if you know', value: '', min: 1, optional: true }],
    check: v => v.from && v.from <= v.minutes ? 'You already run that time. Choose a faster one as your goal.' : '',
    title: g => `${num(g.km)} km in ${clock(g.minutes * 60)}`,
    week: { 2: 'run:Intervals,run:Long run', 3: 'run:Intervals,run:Easy run,run:Long run', 4: 'run:Intervals,gym,run:Easy run,run:Long run', 5: 'gym,run:Intervals,gym,run:Easy run,run:Long run', 6: 'gym,run:Intervals,run:Easy run,gym,run:Easy run,run:Long run' },
    progress(g, list) { const t = raceTimes(g, list), best = Math.min(...t, g.from ? g.from * 60 : Infinity); if (best === Infinity) return { raw: null, now: 'No time yet', target: clock(g.minutes * 60), pct: 0, label: `Best time over ${num(g.km)} km, from the average pace of your runs` }; const start = g.from * 60, aim = g.minutes * 60; return { raw: -best, now: clock(best), target: clock(aim), pct: g.from > g.minutes ? pct(start - best, start - aim) : pct(aim, best), label: best === start ? 'Your starting point' : `Best time over ${num(g.km)} km, from the average pace of your runs` }; },
    next(g, list, today, profile) {
      const last = runs(list)[0], pain = last ? worstPain(last) : -1, away = off(last?.date, today, carriedOn(profile)), aim = g.minutes * 60 / g.km, now = Math.min(...raceTimes(g, list), g.from ? g.from * 60 : Infinity) / g.km, first = now * 0.95;
      return away && !(g.from && last.date < since(g)) ? `${weeksOff(away)} without a run. Start with easy runs for a week, then go back to intervals.` : last && hurt(last) ? pain > 4 ? `Pain was ${pain}. Leave out intervals and run easy until it is 2 or lower.` : 'Your last run was painful. Leave out intervals and run easy until it is not.' : first < Infinity && first > aim ? `Run intervals at ${clock(first)} per km, a little faster than you race now. Everything else slower. Goal pace: ${clock(aim)}.` : `Goal pace: ${clock(aim)} per km. Intervals go at that pace, everything else slower.`;
    },
    ends: () => true, raise: g => ({ minutes: Math.max(1, Math.round(g.minutes * 0.95 * 2) / 2) }), needs: RUNNING, measured: (g, list, from) => runs(list).some(r => r.date >= from && r.km >= g.km && runSeconds(r)),
    was: (g, list) => { if (g.from) return clock(g.from * 60); const t = raceTimes(g, list).at(-1); return t ? clock(t) : ''; },
    rules: [['Test', 'Run the full distance every fourth week'], ['Move up when', 'The goal pace holds for every interval'], ['Step back when', 'Pain is above 4, or you have been away for two weeks']],
    felt: 'After a painful run you leave out intervals.' },
  { id: 'muscle', mark: 'gym', name: 'Build muscle', blurb: 'Measured by your body weight, or by what you lift',
    fields: [{ id: 'measure', type: 'choice', label: 'How do you want to measure it?', options: MEASURES },
      { id: 'start_kg', label: 'Your weight now, kg', value: '', min: 20, weigh: true, when: (v, g) => v.measure === 'weight' && g?.measure !== 'weight' },
      { id: 'kg', label: 'Goal weight, kg', value: '', min: 20, when: v => v.measure === 'weight' }],
    title: g => g.measure === 'weight' ? `Build muscle, up to ${num(g.kg)} kg` : 'Build muscle',
    week: { 2: 'gym,gym', 3: 'gym,gym,gym', 4: 'gym,gym,gym,gym', 5: 'gym,gym,gym,gym,gym', 6: 'gym,gym,gym,gym,gym,gym' },
    progress(g, list, today, profile) {
      const n = strength(inWeek(list, monday(today))).length;
      if (g.measure !== 'weight') return { now: String(n), target: sessions(g.asked || g.days), pct: pct(n, g.asked || g.days), label: 'Gym and CrossFit sessions this week' };
      const kg = weighIns(profile).filter(w => w.date >= g.started).at(-1)?.kg ?? g.start_kg, way = g.kg - g.start_kg;
      return { raw: way < 0 ? -kg : kg, now: num(kg) + ' kg', target: num(g.kg) + ' kg', pct: way ? pct(kg - g.start_kg, way) : 100, label: `Body weight, from ${num(g.start_kg)} kg` };
    },
    ends: g => g.measure === 'weight' && g.kg !== g.start_kg, raise: g => ({ kg: g.kg + (g.kg < g.start_kg ? -2 : 2) }), needs: LIFTING, measured: (g, list, from, profile) => weighIns(profile).some(w => w.date >= from), was: g => g.measure === 'weight' ? num(g.start_kg) + ' kg' : '',
    next(g, list, today = new Date(), profile) {
      const week = inWeek(list, monday(today)), n = strength(week).length, sets = week.reduce((t, s) => t + setCount(s), 0);
      if (g.measure === 'weight') return `${n} of ${g.asked || g.days} gym and CrossFit sessions this week.`;
      const low = [...new Set(list.filter(s => s.date >= since(g)).flatMap(s => (s.exercises || []).map(e => e.name)))].find(n => weaker(list.filter(s => s.date >= since(g)), n));
      if (low && !profile?.review?.off) return `${low} was weaker two sessions in a row. An easier week can help.`;
      return sets ? `${sets} ${sets === 1 ? 'set' : 'sets'} logged this week.` : 'Every session counts, with or without sets.';
    },
    rules: [['Counts', 'Every gym and CrossFit session, with or without sets'], ['Move up when', 'You reach your target reps in every set: add a little weight'], ['Step back when', 'Two sessions in a row are weaker: take an easy week']] },
  { id: 'lift', mark: 'gym', name: 'Lift a set weight', blurb: 'One exercise, one weight, a number of reps',
    fields: [{ id: 'exercise', label: 'Exercise', value: 'Squat', type: 'text', list: 'exercises' }, { id: 'kg', label: 'Goal weight, kg', value: 100, min: 1 }, { id: 'reps', label: 'Reps', value: 5, min: 1 }, { id: 'from', label: 'What you lift now, kg, if you know', value: '', min: 1, optional: true }],
    check: v => v.from >= v.kg ? 'You already lift that. Choose a heavier weight as your goal.' : '',
    title: g => `${g.exercise}: ${g.reps} x ${num(g.kg)} kg`,
    week: { 2: 'gym,gym', 3: 'gym,gym,gym', 4: 'gym,gym,gym,gym', 5: 'gym,gym,gym,gym,gym', 6: 'gym,gym,gym,gym,gym,run:Easy run' },
    progress(g, list) { const own = Math.max(0, ...list.filter(s => s.date >= since(g)).flatMap(s => s.exercises || []).filter(e => key(e.name) === key(g.exercise)).flatMap(e => e.sets).filter(s => s.reps >= g.reps).map(s => s.kg)), kg = Math.max(own, g.from || 0); return { raw: kg || null, now: num(kg) + ' kg', target: num(g.kg) + ' kg', pct: pct(kg, g.kg), label: g.from > own ? 'Your starting point' : `Heaviest set of ${g.reps} or more reps` }; },
    next(g, list) { const mine = list.filter(s => s.date >= since(g)), top = weaker(mine, g.exercise), half = n => num(Math.round(n / 2.5) * 2.5); if (g.from && !liftsOf(mine, g.exercise).length) return `Start with sets of ${g.reps} at ${half(g.from * 0.9)} kg, and add a little when you get every rep. Log it as "${g.exercise}", so it counts.`; return top?.kg ? `Two weaker sessions in a row. Go down to ${half(top.kg * 0.9)} kg and build up again.` : `Log the exercise as "${g.exercise}", so it counts.`; },
    ends: () => true, raise: g => ({ kg: g.kg + 5 }), needs: { ...LIFTING, min: 1 }, measured: (g, list, from) => liftsOf(list.filter(s => s.date >= from), g.exercise).length > 0,
    was: (g, list) => { if (g.from) return num(g.from) + ' kg'; const t = liftsOf(list.filter(s => s.date >= since(g)), g.exercise).at(-1); return t?.kg ? num(t.kg) + ' kg' : ''; },
    rules: [['Move up when', 'You get all reps in every set: add a little weight'], ['Step back when', 'Two sessions in a row are weaker: go down 10 percent']] },
  { id: 'regular', mark: 'gym', name: 'Train regularly', blurb: 'Every type of session counts',
    fields: [], title: g => g.days === 1 ? 'Train once a week' : `Train ${g.days} times a week`,
    week: { 2: 'any,any', 3: 'any,any,any', 4: 'any,any,any,any', 5: 'any,any,any,any,any', 6: 'any,any,any,any,any,any' },
    progress(g, list, today) { const n = inWeek(list, monday(today)).length; const of = g.asked || g.days; return { now: String(n), target: sessions(of), pct: pct(n, of), label: 'Sessions this week' }; },
    ends: () => false, measured: () => false, was: () => '',
    next: () => '', rules: [['Counts', 'Every session of every type, short or long']] },
  // Someone's own goal: a name, a way to measure it, a target and a starting point.
  //   {name, measure, type, unit, amount, from, log: {day: number}}   type: a workout type or 'any'. log: only when they log the number themselves
  { id: 'own', mark: g => g.type === 'run' ? 'run' : 'gym', name: 'My own goal', blurb: 'You name it, and choose how to measure it',
    fields: [{ id: 'name', type: 'text', label: v => needsName(v) ? 'What do you want to do?' : 'Name, if you like', value: '', eg: v => ({ number: 'Pull-ups in a row', done: 'My first triathlon' }[v.measure] || 'Summer on the bike'), optional: v => !needsName(v), when: v => !!v.measure },
      { id: 'measure', type: 'choice', label: 'How do you want to measure it?', options: OWN },
      { id: 'type', type: 'pick', label: 'Type of session', options: () => [['any', 'Any type'], ...TYPES.map(t => [t.id, t.name])], when: v => counts(v) },
      { id: 'unit', type: 'pick', label: 'Counted in', options: v => UNITS.filter(u => u.for.includes(v.measure) && (u.id !== 'km' || v.type === 'any' || has(v.type, 'km'))).map(u => [u.id, u.name]), when: v => v.measure === 'total' || v.measure === 'best' },
      { id: 'amount', label: v => v.measure === 'weekly' ? 'Times a week' : 'Your goal', value: '', eg: v => ({ weekly: '2', total: '50', best: '60', number: '10' }[v.measure]), min: v => v.measure === 'number' ? null : 1, max: v => v.measure === 'weekly' ? 7 : null, when: v => v.measure && v.measure !== 'done' },
      { id: 'from', label: v => ({ total: 'Already done, if any', best: 'Your best now, if you know' }[v.measure] || 'Where you are now'), value: '', min: v => v.measure === 'number' ? null : 0, optional: v => v.measure !== 'number', when: v => ['total', 'best', 'number'].includes(v.measure) },
      { id: 'word', type: 'text', label: 'Unit, if any', value: '', eg: () => 'reps, steps, minutes', optional: true, when: v => v.measure === 'number' }],
    check: v => v.measure === 'number' ? v.from === v.amount ? 'Your goal is where you are now. Choose another number.' : '' : v.from >= v.amount && v.measure !== 'weekly' ? 'You are already there. Choose a higher goal.' : '',
    title: g => g.measure === 'number' ? `${g.name}: ${ownText(g, g.amount)}` : g.name || { weekly: () => `${ownText({ ...g, unit: 'sessions' }, g.amount)} a week`, total: () => g.unit === 'sessions' ? ownText(g, g.amount) : `${ownText(g, g.amount)} of ${g.type === 'any' ? 'training' : typeOf(g.type).many}`, best: () => `${g.type === 'any' ? 'A session' : typeOf(g.type).one.replace(/^a/, 'A')} of ${ownText(g, g.amount)}` }[g.measure]?.() || 'My own goal',
    week: g => Object.fromEntries([2, 3, 4, 5, 6].map(n => { const own = !counts(g) || g.type === 'any' ? 0 : g.measure === 'weekly' ? Math.min(n, g.amount || 1) : Math.ceil(n * 2 / 3); return [n, Array.from({ length: n }, (_, i) => Math.floor((i + 1) * own / n) > Math.floor(i * own / n) ? g.type : 'any').join(',')]; })),
    progress(g, list, today) {
      const mine = list.filter(s => fitsOwn(g, s.kind) && s.date >= since(g)), t = ownText(g, g.amount);
      if (g.measure === 'weekly') { const n = inWeek(list, monday(today)).filter(s => fitsOwn(g, s.kind)).length, of = g.asked || g.amount; return { now: String(n), target: ownText({ ...g, unit: 'sessions' }, of), pct: pct(n, of), label: 'This week' }; }
      if (g.measure === 'number') { const last = logOf(g).at(-1)?.kg, v = last ?? g.from, way = g.amount - g.from; return { raw: way < 0 ? -v : v, now: ownText(g, v), target: t, pct: way ? pct(v - g.from, way) : 100, label: last == null ? 'Your starting point' : `Latest number, from ${ownText(g, g.from)}` }; }
      if (g.measure === 'done') return { raw: null, now: sessions(mine.length), target: '', pct: null, label: 'Since you started' };
      const all = mine.map(s => amountOf(g, s)), v = g.measure === 'total' ? all.reduce((a, b) => a + b, g.from || 0) : Math.max(g.from || 0, ...all);
      return { raw: v, now: ownText(g, v), target: t, pct: pct(v, g.amount), label: g.measure === 'total' ? g.from ? `So far, with the ${ownText(g, g.from)} from before` : 'So far' : all.some(x => x >= v && x) ? 'Your best in one session' : g.from ? 'Your starting point' : 'Your best in one session' };
    },
    next(g, list, today, profile) {
      if (g.measure === 'number') return logOf(g).length ? '' : 'Log a new number whenever you measure it.';
      if (g.measure === 'done') return 'You decide when it is reached.';
      const p = this.progress(g, list, today, profile); return g.measure === 'total' && p.pct < 100 ? `${ownText(g, g.amount - p.raw)} to go.` : '';
    },
    ends: g => !['weekly', 'done'].includes(g.measure),
    raise: g => g.measure === 'number' ? { amount: g.amount + neat((g.amount - g.from) / 2) } : { amount: g.amount + neat(g.amount * (g.measure === 'total' ? 0.5 : 0.1)) },
    needs: g => counts(g) && g.type !== 'any' ? { fits: k => k === g.type, one: typeOf(g.type).one.replace(/^an? /, ''), many: typeOf(g.type).many, min: g.measure === 'weekly' ? g.amount : 1 } : null,
    measured: (g, list, from) => g.measure === 'number' ? logOf(g).some(w => w.date >= from) : list.some(s => s.date >= from && fitsOwn(g, s.kind) && amountOf(g, s)),
    was: g => g.from != null && g.measure !== 'done' ? ownText(g, g.from) : '',
    rules: g => [['Counts', { weekly: () => g.type === 'any' ? 'Every session of every type' : `Every one of your ${typeOf(g.type).many}, on any day`, total: () => `Every session${g.type === 'any' ? '' : ' of this type'} since you started${g.unit === 'sessions' ? '' : `, if you fill in the ${g.unit === 'km' ? 'distance' : 'minutes'}`}`, best: () => `Your ${g.unit === 'km' ? 'longest distance' : 'longest time'} in one session`, number: () => 'Only the numbers you log yourself', done: () => 'You see your sessions add up, and you decide when it is reached' }[g.measure]()]] },
];
export const kindOf = g => g && GOALS.find(k => k.id === g.kind);
export const needsOf = g => { const n = kindOf(g)?.needs; return typeof n === 'function' ? n(g) : n; };
// Most settings of a goal are the same for everyone; those of an own goal depend on what was filled in.
export const by = (x, g) => typeof x === 'function' ? x(g) : x;
