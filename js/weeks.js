// The training week: seven days from Monday, each with any number of planned sessions of any type.
// The goal suggests a week. Once someone changes it, their own is kept in the profile and the goal no longer decides:
//   profile.week = {from: 'YYYY-MM-DD', days: {0: [{kind, title}], ... 6: [...]}}   0 is Monday, title is optional
// The days are a guide. A logged session ticks off a planned one of the same type, whatever day it is done.
import { kindOf, by } from './goals.js';
import { typeOf, has } from './types.js';
import { iso, addDays, monday, key } from './stats.js';

// Starting points to edit. One string per day: 'kind' or 'kind:Name', several with commas, '' for rest. Add your own here.
export const WEEKS = [
  { name: '3 gym', days: ['gym', '', 'gym', '', 'gym', '', ''] },
  { name: '3 gym, 2 runs', days: ['gym', 'run:Easy run', 'gym', '', 'gym', '', 'run:Long run'] },
  { name: '3 gym, 1 run, 1 ride', days: ['gym', 'run', 'gym', '', 'gym', '', 'bike'] },
  { name: '2 gym, 2 runs, 1 ride', days: ['gym', 'run:Easy run', '', 'gym', 'bike', '', 'run:Long run'] },
  { name: '3 runs, 1 gym', days: ['run:Easy run', '', 'gym', 'run:Intervals', '', '', 'run:Long run'] },
  { name: '2 runs, 2 rides, 1 swim', days: ['swim', 'run', '', 'bike', '', 'run', 'bike:Long ride'] },
  { name: '2 walks, 2 yoga', days: ['walk', '', 'yoga', '', 'walk', '', 'yoga'] },
  { name: 'Empty', days: ['', '', '', '', '', '', ''] },
];
export const parse = days => days.map(d => d.split(',').filter(Boolean).map(s => { const [kind, title] = s.split(':'); return title ? { kind, title } : { kind }; }));

const SPREAD = { 2: [1, 4], 3: [0, 2, 5], 4: [0, 2, 4, 6], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 4, 5, 6] };
function suggested(goal) {
  const days = Array(7).fill(''), k = kindOf(goal);
  if (k) by(k.week, goal)[goal.days].split(',').forEach((s, i) => { days[SPREAD[goal.days][i]] = s; });
  return parse(days);
}
export const pack = days => Object.fromEntries(days.map((l, n) => [n, l]).filter(([, l]) => l.length));
export const unpack = days => Array.from({ length: 7 }, (_, i) => days?.[i] || []);
// {days: seven lists of {kind, title}, own, from}. Planned days before `from` are not expected.
// With a Monday, the plan for that one week if it has its own (js/review.js), else the usual week.
export function weekOf(profile, week) {
  const w = profile?.week, g = profile?.goal, only = week && profile?.only?.[week];
  if (only) return { own: true, only: true, days: unpack(only) };
  return w ? { own: true, from: w.from, days: unpack(w.days) } : { own: false, from: g?.started, days: suggested(g) };
}
// Notes in the profile what is planned from this week on, so that old weeks can be compared with the plan they had.
export function remember(profile, today) {
  const m = iso(monday(today)), w = weekOf(profile), days = pack(w.days), last = Object.keys(profile.plans || {}).sort().at(-1), text = d => JSON.stringify(unpack(d).map(l => l.map(p => [p.kind, p.title || ''])));
  if (last ? text(profile.plans[last].days) === text(days) : !Object.keys(days).length) return profile;
  return { ...profile, plans: { ...profile.plans, [m]: { days, part: iso(today) > m } } };
}
// The name to show. Gym sessions without a name of their own take the next one from the programme, in order.
export const nameOf = item => item.title || (item.kind === 'any' ? 'Any session' : typeOf(item.kind).name);
export function named(items, sessions, next = 0) {
  return items.map(p => { const w = p.kind !== 'gym' || !sessions.length ? null : p.title ? sessions.find(s => key(s.name) === key(p.title)) : sessions[next++ % sessions.length]; return { ...p, name: p.title || w?.name || nameOf(p), workout: w || null }; });
}
// Compares a week that starts on `start` with the sessions logged in it. Each session ticks off one planned item:
// the one it was counted for if the person said so, else the one with its name, else one on its own day, else the first
// of its type. "Any session" is ticked off last.
//   open: planned items that are left. extra: sessions that were not planned. swapped: items done with another type
export function match(week, start, logged) {
  const dates = Array.from({ length: 7 }, (_, i) => iso(addDays(start, i))), open = week.days.flatMap((d, day) => d.map(p => ({ ...p, day }))).filter(p => !week.from || dates[p.day] >= week.from), swapped = [];
  let extra = logged.filter(s => !week.from || s.date >= week.from).sort((a, b) => a.date.localeCompare(b.date));
  const same = (p, s) => !s.instead && p.kind === s.kind, here = (p, s) => dates[p.day] === s.date, stand = (p, s) => s.instead && p.kind === s.instead.kind;
  for (const fits of [(p, s) => stand(p, s) && p.day === s.instead.day, (p, s) => stand(p, s) && key(p.title || '') === key(s.instead.title || ''), stand, (p, s) => same(p, s) && p.title && key(p.title) === key(s.title || ''), (p, s) => same(p, s) && here(p, s), same, (p, s) => p.kind === 'any' && here(p, s), p => p.kind === 'any'])
    extra = extra.filter(s => { const i = open.findIndex(p => fits(p, s)); if (i >= 0) { const [p] = open.splice(i, 1); if (stand(p, s)) swapped.push(p); } return i < 0; });
  return { open, extra, swapped };
}
export const leftOf = (week, start, logged) => match(week, start, logged).open;
// How many sessions a week the goal asks for: counted from someone's own week, if they have one.
export function goalOf(profile) {
  const g = profile?.goal; if (!g || !profile.week) return g;
  const n = weekOf(profile).days.flat().filter(p => g.kind !== 'muscle' || has(p.kind, 'sets')).length;
  return { ...g, days: n || g.days };
}
// True once the target is met and the person has not yet said what is next.
export function reachedGoal(profile, sessions, today) {
  const g = goalOf(profile), k = kindOf(g);
  return !!k && !g.kept && k.ends(g) && k.progress(g, sessions, today, profile).pct >= 100;
}
