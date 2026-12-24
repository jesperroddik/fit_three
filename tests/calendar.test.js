import test from 'node:test';
import assert from 'node:assert/strict';
import { ahead, eventsOf, icsOf, googleLink, slotOf } from '../js/calendar.js';

const wed = new Date(2027, 0, 6, 12), mon = new Date(2027, 0, 4), nextMon = new Date(2027, 0, 11);
const w = (name, ...ex) => ({ name, exercises: ex.map(name => ({ name, sets: 3, reps: 8 })) });
const profile = {
  week: { from: '2026-12-01', days: { 0: [{ kind: 'gym' }], 2: [{ kind: 'gym' }], 4: [{ kind: 'gym' }], 6: [{ kind: 'run', title: 'Long run' }] } },
  programme: { split: 'own', own: { own: [w('A', 'Squat'), w('B', 'Row'), w('C')] } },
};
const names = l => l.map(p => `${p.date} ${p.name}`);

test('an empty log and no plan give nothing', () => {
  assert.deepEqual(ahead({}, [], mon, wed), []);
  assert.deepEqual(ahead(undefined, [], nextMon, wed), []);
});
test('this week holds only what is not done and not in the past', () => {
  const log = [{ id: '1', date: '2027-01-04', kind: 'gym', title: 'A' }];
  assert.deepEqual(names(ahead(profile, log, mon, wed)), ['2027-01-06 B', '2027-01-08 C', '2027-01-10 Long run']);
  assert.deepEqual(names(ahead(profile, [{ id: '1', date: '2027-01-04', kind: 'gym' }, { id: '2', date: '2027-01-06', kind: 'gym' }], mon, wed)), ['2027-01-08 A', '2027-01-10 Long run']);
});
test('gym names go on from this week into the next', () => {
  const log = [{ id: '1', date: '2027-01-04', kind: 'gym', title: 'A' }, { id: '2', date: '2027-01-06', kind: 'gym', title: 'B' }];
  assert.deepEqual(names(ahead(profile, log, nextMon, wed)), ['2027-01-11 A', '2027-01-13 B', '2027-01-15 C', '2027-01-17 Long run']);
});
test('a week with its own plan uses that plan', () => {
  const easy = { ...profile, only: { '2027-01-11': { 1: [{ kind: 'yoga' }] } } };
  assert.deepEqual(names(ahead(easy, [], nextMon, wed)), ['2027-01-12 Yoga']);
});
test('without a time it is an all-day event, also over the new year', () => {
  const [e] = eventsOf([{ day: 3, kind: 'run', name: 'Run', date: '2026-12-31' }]);
  assert.deepEqual([e.from, e.to, e.timed, e.details], ['20261231', '20270101', false, '']);
});
test('with a time it lasts the chosen minutes, also past midnight and through summer time', () => {
  const p = { day: 6, kind: 'run', title: 'Long run', name: 'Long run', date: '2027-03-28' }, at = (t, minutes) => { const [e] = eventsOf([p], { minutes, times: { [slotOf(p)]: t } }); return [e.from, e.to]; };
  assert.deepEqual(at('01:30', 90), ['20270328T013000', '20270328T030000']);
  assert.deepEqual(at('23:30'), ['20270328T233000', '20270329T003000']);
});
test('each event has its own uid, and it stays the same', () => {
  const p = { day: 0, kind: 'gym', name: 'A', date: '2027-01-04' }, a = eventsOf([p, p], { id: 'x' }), b = eventsOf([p, p], { id: 'x', times: { [slotOf(p)]: '18:00' } });
  assert.notEqual(a[0].uid, a[1].uid);
  assert.deepEqual(a.map(e => e.uid), b.map(e => e.uid));
  assert.notEqual(a[0].uid, eventsOf([p], { id: 'y' })[0].uid);
});
test('the iCal file is escaped, folded and complete', () => {
  const name = 'Løb; let, rolig \\ ' + 'æøå'.repeat(20), planned = [{ day: 0, kind: 'gym', name, date: '2027-01-04', workout: w('A', 'Squat', 'Row') }];
  const ics = icsOf(eventsOf(planned), new Date(Date.UTC(2027, 0, 1, 9))), lines = ics.split('\r\n'), flat = ics.replaceAll('\r\n ', '');
  assert.ok(lines.every(l => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics));
  assert.ok(flat.includes('SUMMARY:Løb\\; let\\, rolig \\\\ æøå'));
  assert.ok(flat.includes('DESCRIPTION:Gym\\nSquat\\, 3 x 8\\nRow\\, 3 x 8\r\n'));
  assert.ok(flat.includes('DTSTAMP:20270101T090000Z') && flat.includes('DTSTART;VALUE=DATE:20270104') && flat.includes('DTEND;VALUE=DATE:20270105'));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
});
test('the Google link carries the name, time and details', () => {
  const p = { day: 0, kind: 'run', title: 'Easy & short', name: 'Easy & short', date: '2027-01-04' }, u = new URL(googleLink(eventsOf([p], { times: { [slotOf(p)]: '07:00' } })[0]));
  assert.deepEqual([u.host, ...['action', 'text', 'dates', 'details'].map(k => u.searchParams.get(k))], ['calendar.google.com', 'TEMPLATE', 'Easy & short', '20270104T070000/20270104T080000', 'Run']);
});
