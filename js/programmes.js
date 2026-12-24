// Gym programmes: a split is a list of sessions, and each session is a list of exercises.
// The template of a split follows the goal. Once someone changes a session, their own version is kept in the profile:
//   profile.programme = {split, own: {splitId: [{name, exercises: [{name, sets, reps}]}]}}
import { EXERCISES } from './exercises.js';
import { key, newestFirst } from './stats.js';

const LEGS = { name: 'Legs', legs: true, base: ['Squat', 'Romanian deadlift', 'Leg press'], more: ['Leg curl', 'Calf raise'] };
// base: in every template. more: added when the goal is to build muscle. legs: gets extra calf and hip work for runners.
export const SPLITS = [
  { id: 'full', name: 'Full body', days: [
    { name: 'Full body A', legs: true, base: ['Squat', 'Bench press', 'Bent-over row', 'Crunch'], more: ['Lateral raise', 'Biceps curl'] },
    { name: 'Full body B', legs: true, base: ['Deadlift', 'Overhead press', 'Lat pulldown', 'Lunge'], more: ['Triceps pushdown', 'Calf raise'] }] },
  { id: 'ppl', name: 'Push, pull, legs', days: [
    { name: 'Push', base: ['Bench press', 'Overhead press', 'Incline dumbbell press'], more: ['Lateral raise', 'Triceps pushdown'] },
    { name: 'Pull', base: ['Bent-over row', 'Lat pulldown', 'Seated cable row'], more: ['Face pull', 'Biceps curl'] }, LEGS] },
  { id: 'ul', name: 'Upper, lower', days: [
    { name: 'Upper body', base: ['Bench press', 'Bent-over row', 'Overhead press', 'Lat pulldown'], more: ['Biceps curl', 'Triceps pushdown'] },
    { name: 'Lower body', legs: true, base: ['Squat', 'Romanian deadlift', 'Lunge'], more: ['Leg curl', 'Calf raise'] }] },
  { id: 'four', name: '4-day split', days: [
    { name: 'Chest and triceps', base: ['Bench press', 'Incline dumbbell press', 'Triceps pushdown'], more: ['Cable fly', 'Dip'] },
    { name: 'Back and biceps', base: ['Bent-over row', 'Lat pulldown', 'Biceps curl'], more: ['Seated cable row', 'Hammer curl'] }, LEGS,
    { name: 'Shoulders and arms', base: ['Overhead press', 'Lateral raise', 'Biceps curl', 'Triceps pushdown'], more: ['Face pull', 'Hammer curl'] }] },
  { id: 'own', name: 'My own', days: [] },
];

const RUNS = ['pain_free', 'race_time'];
// Sets and reps for a goal, and one sentence that says so.
export function scheme(goal) {
  if (goal?.kind === 'muscle') return { sets: 3, reps: 10, text: '3 sets of 10, with extra exercises for the smaller muscles.' };
  if (goal?.kind === 'lift') return { sets: 3, reps: 8, text: `${goal.exercise} comes first, 5 sets of ${goal.reps}. The rest is 3 sets of 8.` };
  if (RUNS.includes(goal?.kind)) return { sets: 2, reps: 12, text: '2 sets of 12 to go with your runs, with extra calf and hip exercises.' };
  return { sets: 3, reps: 10, text: '3 sets of 10 of the basic exercises.' };
}
const groupOf = name => Object.keys(EXERCISES).find(g => EXERCISES[g].some(e => key(e) === key(name)));

export function template(split, goal) {
  const { sets, reps } = scheme(goal), run = RUNS.includes(goal?.kind);
  const out = (SPLITS.find(s => s.id === split)?.days || []).map(d => ({ name: d.name,
    exercises: [...new Set([...d.base, ...(goal?.kind === 'muscle' ? d.more : []), ...(run && d.legs ? ['Calf raise', 'Glute bridge'] : [])])].map(name => ({ name, sets, reps })) }));
  if (goal?.kind === 'lift' && out.length) { // the lift goes first wherever it is trained, or in the session that trains the same muscles
    const is = e => key(e.name) === key(goal.exercise), group = groupOf(goal.exercise), has = out.filter(w => w.exercises.some(is));
    for (const w of has.length ? has : [out.find(w => group && groupOf(w.exercises[0].name) === group) || out[0]]) w.exercises = [{ name: goal.exercise, sets: 5, reps: goal.reps }, ...w.exercises.filter(e => !is(e))];
  }
  return out;
}

// The split someone gets before they choose one. Goals without gym days have none.
export function firstSplit(goal) {
  if (goal?.kind === 'muscle' || goal?.kind === 'lift') return { 2: 'full', 3: 'ppl', 4: 'ul' }[goal.days] || 'ppl';
  if (goal?.kind === 'own' && goal.type === 'gym') return { 2: 'full', 3: 'ppl', 4: 'ul' }[goal.days] || 'ppl';
  return RUNS.includes(goal?.kind) && goal.days > 3 ? 'full' : 'none';
}
// {split, sessions, changed}
export function programmeOf(profile) {
  const noGym = profile?.week && !Object.values(profile.week.days || {}).flat().some(s => s.kind === 'gym');
  const split = profile?.programme?.split || (noGym ? 'none' : firstSplit(profile?.goal)), own = profile?.programme?.own?.[split];
  return { split, sessions: own || template(split, profile?.goal), changed: !!own };
}
// The place in the programme after the latest logged session with one of its names.
export function nextUp(sessions, log) {
  const at = s => sessions.findIndex(w => key(w.name) === key(s.title || '')), last = newestFirst(log).find(s => s.kind === 'gym' && at(s) >= 0);
  return last ? (at(last) + 1) % sessions.length : 0;
}
