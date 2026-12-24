// Pure functions over sessions. No page code here, so they are easy to test.
// A session needs a day and a kind. Everything else is optional, so every function copes without it.
//   {id, date:'YYYY-MM-DD', kind, title, note, seconds, km, felt:'easy'|'right'|'hard'|'painful'}
//   run:            {mode:'steady'|'rounds', rounds, run_min, walk_min, pain, pain_next}
//   run, bike, walk, hike:  {route}, the points of a traced route as text (js/route.js)
//   gym, crossfit:  {exercises:[{name, sets:[{reps, kg}]}]}
import { typeOf } from './types.js';

const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const monday = d => addDays(d, -((d.getDay() + 6) % 7));
export const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + p2(m) : m) + ':' + p2(s % 60); };
// The time field in the log form: whole minutes as 32, otherwise 32:45 or 1:02:45.
export const timeText = s => { s = Math.round(s || 0); return !s ? '' : s % 60 ? clock(s) : String(s / 60); };
// Back to seconds. 0: left empty, null: not a time. A colon with nothing after it yet is fine, so 32: is 32 minutes.
export function readTime(text) {
  const m = /^(?:(?:(\d+):(?=\d\d:))?(\d+)(?::([0-5]\d)?)?)?$/.exec(String(text ?? '').trim());
  return !m || m[1] && +m[2] > 59 ? null : (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}
export const num = n => (Math.round(n * 10) / 10).toLocaleString('en-GB');

export const runSeconds = r => r.seconds || (r.rounds && r.run_min ? r.rounds * (r.run_min + (r.walk_min || 0)) * 60 : 0); // 0: not known
export const longestStretch = r => r.mode === 'rounds' ? (r.run_min || 0) * 60 : r.mode === 'steady' ? r.seconds || 0 : 0; // seconds without a walk break, 0: not known
export const pace = r => r.km && runSeconds(r) ? runSeconds(r) / r.km : null;
// How fast, as people say it: minutes per km for a run, km/h for the rest. Empty when it is not known.
export const paceText = s => { const p = pace(s); return !p ? '' : s.kind === 'run' ? `${clock(p)} per km` : `${num(3600 / p)} km/h`; };
export const worstPain = r => Math.max(r.pain ?? -1, r.pain_next ?? -1); // -1: not scored
// How a session felt, in the order it is asked. The setting for it is in js/app.js.
export const FELT = [['easy', 'Easy'], ['right', 'About right'], ['hard', 'Hard'], ['painful', 'Painful']];
const FELT_TEXT = { easy: 'Felt easy', right: 'Felt about right', hard: 'Felt hard', painful: 'Painful' };
// A pain score says more than the tap, so it wins where both are there. A painful run is never a calm one.
export const calm = r => r.felt !== 'painful' && (worstPain(r) >= 0 ? worstPain(r) <= 2 : !!r.felt);
export const hurt = r => worstPain(r) > 4 || r.felt === 'painful' && worstPain(r) < 0;
// Names that differ only in capitals, spaces or hyphens are the same name.
export const key = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const setCount = g => (g.exercises || []).reduce((n, e) => n + e.sets.length, 0);

export const newestFirst = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
export const byDate = list => list.reduce((m, s) => ((m[s.date] ||= []).push(s), m), {});
export const inWeek = (list, start) => { const a = iso(start), b = iso(addDays(start, 7)); return list.filter(s => s.date >= a && s.date < b); };
export function lastWeeks(list, today, value, n = 12) {
  return Array.from({ length: n }, (_, i) => { const w = addDays(monday(today), (i - n + 1) * 7); return { start: iso(w), value: inWeek(list, w).reduce((t, s) => t + value(s), 0) }; });
}
// The kinds in a list, most common first.
export const kindsIn = list => { const n = {}; for (const s of list) n[s.kind] = (n[s.kind] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a]).map(kind => ({ kind, n: n[kind] })); };
export function describe(s) {
  const sec = runSeconds(s), n = setCount(s), p = paceText(s), parts = [];
  if (s.mode === 'rounds' && s.run_min) { const r = `${num(s.run_min)} min run` + (s.walk_min ? `, ${num(s.walk_min)} min walk` : ''); parts.push(s.rounds ? `${s.rounds} x (${r})` : r); }
  else if (s.mode === 'steady' && sec) parts.push(`${clock(sec)} without a break`);
  else if (s.km && sec) parts.push(clock(sec));
  if (p) parts.push(p);
  if (n) parts.push(s.exercises.map(e => e.name).join(', '));
  if (s.instead) parts.push(`Counted as ${s.instead.title || typeOf(s.instead.kind).name}`);
  if (FELT_TEXT[s.felt]) parts.push(FELT_TEXT[s.felt]);
  if (s.title && s.kind !== 'other' && s.title.toLowerCase() !== typeOf(s.kind).name.toLowerCase()) parts.unshift(typeOf(s.kind).name);
  return { title: s.title || (s.kind === 'other' ? 'Session' : typeOf(s.kind).name), detail: parts.join(', '), value: s.km ? num(s.km) + ' km' : n ? n + (n === 1 ? ' set' : ' sets') : sec ? num(sec / 60) + ' min' : '' };
}

// Heaviest set of an exercise; with equal weight, the one with most reps.
export const topSet = e => (e.sets || []).reduce((a, b) => !a || b.kg > a.kg || b.kg === a.kg && b.reps > a.reps ? b : a, null);
// Every exercise since a day: its top set the first and the latest time, most trained first.
export function lifts(list, from) {
  const m = new Map();
  for (const s of newestFirst(list).reverse()) if (s.date >= from) for (const e of s.exercises || []) {
    const top = topSet(e), id = key(e.name), old = m.get(id);
    if (top) m.set(id, { name: e.name.trim(), first: old?.first || top, last: top, times: (old?.times || 0) + 1 });
  }
  return [...m.values()].sort((a, b) => b.times - a.times);
}
export const setText = s => [s.reps ? s.kg ? s.reps : `${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}` : '', s.kg ? `${num(s.kg)} kg` : ''].filter(Boolean).join(' x ');
// All sets of an exercise in one line: "10, 10, 8 x 60 kg" when the weight is the same.
export const setsText = sets => sets.every(s => s.reps && s.kg === sets[0].kg) ? setText({ reps: sets.map(s => s.reps).join(', '), kg: sets[0].kg }) : sets.map(setText).join(', ');
// The sets from the latest time an exercise was done, or null.
export function lastSets(list, name) { for (const s of newestFirst(list)) { const e = (s.exercises || []).find(e => key(e.name) === key(name) && e.sets.length); if (e) return e.sets; } return null; }
export function change({ first, last, times }) {
  const kg = last.kg - first.kg, reps = last.reps - first.reps, sign = n => (n > 0 ? '+' : '\u2212') + num(Math.abs(n));
  return times < 2 ? 'First time' : kg ? `${sign(kg)} kg` : reps ? `${sign(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}` : 'Same as first time';
}
// Weigh-ins, {day: kg}, as a list from oldest to newest.
export const weighIns = profile => Object.entries(profile?.weights || {}).map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
