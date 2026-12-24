// Shared by the tests. Everything here is made up: never use someone's real log.
import { day } from '../js/stats.js';

// Most tests happen on this day, a Wednesday. The Mondays before it: 9 and 2 March, 23, 16 and 9 February.
export const NOW = '2026-03-18', THIS_WEEK = '2026-03-16';
export const PAST = ['2026-03-09', '2026-03-02', '2026-02-23', '2026-02-16', '2026-02-09'];
export const today = () => day(NOW);

let n = 0;
export const session = (date, kind, more) => ({ id: `s${String(++n).padStart(4, '0')}`, date, kind, ...more });
export const run = (date, minutes, more) => session(date, 'run', { mode: 'steady', seconds: minutes * 60, ...more });
// lift('2026-03-02', 'Squat', [5, 100], [5, 90]): a gym session with one exercise, sets as [reps, kg]
export const lift = (date, name, ...sets) => session(date, 'gym', { exercises: [{ name, sets: sets.map(([reps, kg]) => ({ reps, kg })) }] });

// One goal of every kind, and of every way to measure it.
export const GOAL_EXAMPLES = [
  { kind: 'pain_free', minutes: 30 },
  { kind: 'pain_free', minutes: 30, from: 10 },
  { kind: 'race_time', km: 5, minutes: 25 },
  { kind: 'race_time', km: 5, minutes: 25, from: 30 },
  { kind: 'muscle' },
  { kind: 'muscle', measure: 'lifts' },
  { kind: 'muscle', measure: 'weight', start_kg: 70, kg: 75 },
  { kind: 'lift', exercise: 'Squat', kg: 100, reps: 5 },
  { kind: 'lift', exercise: 'Squat', kg: 100, reps: 5, from: 80 },
  { kind: 'regular' },
  { kind: 'own', measure: 'weekly', type: 'yoga', amount: 2 },
  { kind: 'own', measure: 'total', type: 'swim', unit: 'sessions', amount: 50 },
  { kind: 'own', measure: 'total', type: 'any', unit: 'hours', amount: 100, from: 10 },
  { kind: 'own', measure: 'best', type: 'bike', unit: 'km', amount: 100 },
  { kind: 'own', measure: 'number', name: 'Pull-ups in a row', from: 2, amount: 10, word: 'reps' },
  { kind: 'own', measure: 'done', name: 'My first triathlon' },
].map(g => ({ days: 3, started: '2026-01-05', ...g }));
export const nameGoal = g => [g.kind, g.measure, g.from && 'with a starting point'].filter(Boolean).join(', ');
