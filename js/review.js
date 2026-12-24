// The review: looks at how the last weeks went and finds at most one thing worth asking about.
// It only looks and suggests. Nothing in the plan changes until the person chooses it (js/app.js).
// Kept in the profile:
//   plans    {monday: {days, part}}   what was planned from that Monday on. part: changed in the middle of the week
//   only     {monday: days}           a plan for that one week, such as an easier one or the first weeks of building up
//   excused  {monday: true}           weeks that do not count: ill, away, busy
//   review   {off, later, last, quiet: {key: day}, back, gentle}   off: ask nothing at all, later: not today, last answer, suggestions to leave alone until a day, last return.
//                                     gentle: they came back easier, so the goal keeps the lower step
import { iso, day, addDays, monday, inWeek, newestFirst } from './stats.js';
import { count } from './types.js';
import { kindOf, needsOf } from './goals.js';
import { weekOf, match, reachedGoal, goalOf } from './weeks.js';

export const RULES = {
  away: 14,        // days without a session before it asks how to continue
  look: 3,         // weeks it looks back for a pattern
  pattern: 2,      // weeks out of those that make a pattern
  enough: 2 / 3,   // doing less than this part of the week is well under the plan
  rated: 4,        // sessions with an answer to how they felt before it says anything about them
  mostly: 2 / 3,   // hard or easy this often is a pattern
  painful: 2,      // painful sessions in two weeks
  still: 4,        // weeks without progress, or full weeks in a row
  quiet: 28,       // days a declined suggestion stays away
};
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 864e5);

// The weeks before this one that can be judged, newest first: whole weeks under the current plan that are not excused or eased.
export function pastWeeks(profile, sessions, today, n) {
  const plan = weekOf(profile), last = Object.keys(profile.plans || {}).sort().at(-1), out = [];
  if (!plan.days.some(d => d.length) || !last) return out;
  for (let i = 1; i <= n; i++) {
    const start = addDays(monday(today), -7 * i), m = iso(start);
    if (m < last || m === last && profile.plans[last].part || plan.from > m || profile.excused?.[m] || profile.only?.[m]) continue;
    const logged = inWeek(sessions, start), r = match({ days: plan.days }, start, logged), planned = plan.days.flat().length;
    out.push({ monday: m, i, planned, done: planned - r.open.length, open: [...r.open, ...r.swapped], other: [...r.extra, ...logged.filter(s => s.instead)] });
  }
  return out;
}

// The planned sessions that stay open most often: [{day, kind, title, n}]
export function skipped(weeks) {
  const m = new Map();
  for (const w of weeks) for (const p of w.open) { const k = `${p.day} ${p.kind} ${p.title || ''}`, old = m.get(k) || { ...p, n: 0 }; old.n++; m.set(k, old); }
  return [...m.values()].sort((a, b) => b.n - a.n || b.day - a.day);
}
const kindsPlanned = days => [...new Set(days.flat().map(p => p.kind))];

// ---------- changes to a week. Each takes and returns seven lists.
const find = (days, p) => days[p.day].findIndex(x => x.kind === p.kind && (x.title || '') === (p.title || ''));
export function swap(days, p, kind) { const out = structuredClone(days), i = find(out, p); if (i >= 0) out[p.day][i] = { kind }; return out; }
export function smaller(days, weeks, goal) {
  const out = structuredClone(days), all = out.flat().length, avg = weeks.length ? weeks.reduce((t, w) => t + w.done, 0) / weeks.length : all - 1;
  const helps = p => needsOf(goal)?.fits(p.kind) ? 1 : 0, often = skipped(weeks), n = p => often.find(o => o.day === p.day && o.kind === p.kind && (o.title || '') === (p.title || ''))?.n || 0;
  const order = out.flatMap((d, i) => d.map(p => ({ ...p, day: i }))).sort((a, b) => n(b) - n(a) || helps(a) - helps(b) || b.day - a.day);
  for (const p of order.slice(0, Math.max(1, all - Math.max(1, Math.ceil(avg))))) if (out.flat().length > 1) out[p.day].splice(find(out, p), 1);
  return out;
}
// Adds a session on the free day furthest from the others, or on a given day. Null when every day is taken.
export function add(days, kind, on) {
  const free = d => { for (let k = 0; k < 4; k++) if (days[(d + k) % 7].length || days[(d + 7 - k) % 7].length) return k; return 4; };
  const at = on ?? [0, 1, 2, 3, 4, 5, 6].filter(d => !days[d].length).sort((a, b) => free(b) - free(a))[0];
  if (at == null) return null;
  const out = structuredClone(days); out[at].push({ kind }); return out;
}
// Part of a week (easier: about half), one of each type first, on the days that are left from `from` (0 is Monday).
export const easier = (days, from = 0) => part(days, Math.ceil(days.flat().length / 2), from);
// The first weeks for someone who trains `now` times a week and wants more: one session more every week, up to the full week.
// Gives {monday: days}. From Friday on, this week is only a warm-up and does not count as a step.
export function ramp(days, now, today) {
  const total = days.flat().length, di = (today.getDay() + 6) % 7, steps = []; for (let n = now + 1; n < total; n++) steps.push(n);
  if (steps.length && di > 3) steps.unshift(steps[0]);
  return Object.fromEntries(steps.map((n, w) => { const l = part(days, n, w ? 0 : di); return [iso(addDays(monday(today), 7 * w)), Object.fromEntries(l.map((d, i) => [i, d]).filter(([, d]) => d.length))]; }));
}
// After the usual week changed: the easier weeks from `start` on keep their size, but take their sessions from the new week.
export function refit(only, days, start) {
  const total = days.flat().length;
  return Object.fromEntries(Object.entries(only || {}).flatMap(([m, old]) => { if (m < start) return [[m, old]]; const on = Object.keys(old).filter(d => old[d].length).map(Number), n = on.reduce((t, d) => t + old[d].length, 0); return n && n < total ? [[m, Object.fromEntries(part(days, n, m === start ? Math.min(...on) : 0).map((d, i) => [i, d]).filter(([, d]) => d.length))]] : []; }));
}
function part(days, n, from) {
  const all = days.flatMap((d, i) => d.map(p => ({ ...p, day: i }))), firsts = all.filter((p, i) => all.findIndex(x => x.kind === p.kind) === i), out = Array.from({ length: 7 }, () => []);
  const list = [...firsts, ...all.filter(p => !firsts.includes(p))].slice(0, Math.min(n, 7 - from));
  const late = list.filter(p => p.day < from), put = ({ day: d, ...p }, at) => out[at].push(p);
  for (const p of list) if (p.day >= from) put(p, p.day);
  for (const p of late) put(p, [0, 1, 2, 3, 4, 5, 6].find(d => d >= from && !out[d].length) ?? 6);
  return out;
}
// "2 gym sessions, 1 run"
export function sum(days) { const n = {}; for (const p of days.flat()) n[p.kind] = (n[p.kind] || 0) + 1; return Object.keys(n).map(k => k === 'any' ? `${n[k]} of any type` : count(n[k], k)).join(', ') || 'Nothing planned'; }
// A plain warning when a new week holds too little for the goal, or ''.
export function warning(profile, days) {
  const g = profile.goal, need = needsOf(g); if (!need) return '';
  const n = days.flat().filter(p => need.fits(p.kind)).length, was = weekOf(profile).days.flat().filter(p => need.fits(p.kind)).length;
  return n < need.min && n < was ? `This leaves ${n || 'no'} ${n === 1 ? need.one : need.many} a week. That is little for your goal: ${kindOf(g).title(goalOf(profile))}.` : '';
}

// How the sessions of the last two weeks felt. Leaves out those from before the last answer, and those from before the week was changed.
export function feelings(profile, sessions, today) {
  const now = iso(today), last = Object.keys(profile.plans || {}).sort().at(-1), plan = last && profile.plans[last].part ? iso(addDays(day(last), 7)) : last || '', from = iso(addDays(today, -13));
  const recent = sessions.filter(s => s.felt && s.date >= from && s.date <= now && !(s.date <= profile.review?.last)), rated = recent.filter(s => s.date >= plan), n = f => rated.filter(s => s.felt === f).length;
  const hurts = recent.filter(s => s.felt === 'painful'), kinds = {}; for (const s of hurts) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
  return { rated: rated.length, hard: n('hard') + n('painful'), easy: n('easy'), painful: hurts.length, kinds: Object.keys(kinds).sort((a, b) => kinds[b] - kinds[a]) };
}

// ---------- what to ask about, or null. The first that fits wins.
export function review(profile, sessions, today) {
  const r = profile.review || {}, now = iso(today), start = monday(today), plan = weekOf(profile);
  if (r.off || r.later === now || !plan.days.some(d => d.length)) return null;
  const last = newestFirst(sessions).find(s => s.date <= now)?.date;
  const since = [last, r.back, plan.from].filter(Boolean).sort().at(-1); // someone who planned a week but never logged is asked too
  if (since && daysBetween(since, now) >= RULES.away) return { id: 'back', never: !last, days: daysBetween(last || since, now), last: last || since };
  if (!last) return null;
  if (r.last >= iso(start)) return null;
  const open = k => !(r.quiet?.[k] > now), felt = feelings(profile, sessions, today), mostly = n => felt.rated >= RULES.rated && n >= felt.rated * RULES.mostly;
  if (felt.painful >= RULES.painful && open('pain')) return { id: 'pain', key: 'pain', n: felt.painful, kinds: felt.kinds };
  const weeks = pastWeeks(profile, sessions, today, RULES.look), planned = kindsPlanned(plan.days), n = {};
  for (const w of weeks) for (const k of new Set(w.other.map(s => s.kind))) if (!planned.includes(k)) n[k] = (n[k] || 0) + 1;
  const often = Object.keys(n).filter(k => n[k] >= RULES.pattern && open('other:' + k)).sort((a, b) => n[b] - n[a])[0];
  if (often) {
    const list = weeks.flatMap(w => w.other.filter(s => s.kind === often)), on = {}; for (const s of list) { const d = (day(s.date).getDay() + 6) % 7; on[d] = (on[d] || 0) + 1; }
    return { id: 'other', key: 'other:' + often, kind: often, times: list.length, weeks: weeks.length, day: +Object.keys(on).sort((a, b) => on[b] - on[a])[0], skip: skipped(weeks).find(p => p.kind !== 'any' && p.n >= RULES.pattern) || null };
  }
  if (mostly(felt.hard) && open('hard')) return { id: 'hard', key: 'hard', n: felt.hard, of: felt.rated };
  const under = weeks.filter(w => w.done < w.planned * RULES.enough);
  if (under.length >= RULES.pattern && open('under')) return { id: 'under', key: 'under', weeks, done: weeks.reduce((t, w) => t + w.done, 0), planned: weeks.reduce((t, w) => t + w.planned, 0) };
  const two = pastWeeks(profile, sessions, today, 2);
  if (two.length === 2 && two.every(w => !w.open.length) && mostly(felt.easy) && !felt.painful && open('easy') && add(plan.days, 'any')) return { id: 'easy', key: 'easy', n: felt.easy, of: felt.rated, kinds: planned.filter(k => k !== 'any').slice(0, 3) };
  const four = pastWeeks(profile, sessions, today, RULES.still);
  if (four.length === RULES.still) {
    const g = goalOf(profile), k = kindOf(g), cut = iso(addDays(today, -7 * RULES.still));
    if (k && !reachedGoal(profile, sessions, today) && !g.kept && g.started < cut && open('still') && four.every(w => w.done >= w.planned * RULES.enough)) {
      const then = { ...profile, weights: Object.fromEntries(Object.entries(profile.weights || {}).filter(([d]) => d < cut)) }, before = g.log ? { ...g, log: Object.fromEntries(Object.entries(g.log).filter(([d]) => d < cut)) } : g, a = k.progress(before, sessions.filter(s => s.date < cut), today, then), b = k.progress(g, sessions, today, profile);
      if (a.raw != null && b.raw != null && b.raw <= a.raw && k.measured(g, sessions, cut, profile)) return { id: 'still', key: 'still', now: b.now, n: sessions.filter(s => s.date >= cut).length };
    }
    if (four.every(w => !w.open.length) && open('full') && add(plan.days, 'any')) return { id: 'full', key: 'full', kinds: planned.filter(k => k !== 'any').slice(0, 3) };
  }
  return null;
}
// A session that is not in the plan while something else is still open: which planned sessions could it stand in for?
export function standIn(profile, sessions, id, today) {
  const start = monday(today), s = inWeek(sessions, start).find(x => x.id === id); if (!s || s.instead) return [];
  const r = match(weekOf(profile, iso(start)), start, inWeek(sessions, start));
  return r.extra.some(x => x.id === id) ? r.open.filter(p => p.kind !== 'any' && p.kind !== s.kind).sort((a, b) => a.day - b.day).slice(0, 3) : [];
}


