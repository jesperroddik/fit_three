// Planned sessions as calendar events: an iCal file with a whole week, or a Google Calendar link per session.
// Neither needs a server or an account with the app. What the person chose is kept in the profile:
//   profile.calendar = {id, minutes, times: {slot: 'HH:MM'}}   all optional; a session without a time lasts all day
//   id is random, so events from two people who share a calendar are not mixed up
// Times have no time zone, so the calendar reads them as local time.
import { iso, addDays, monday, inWeek, key } from './stats.js';
import { typeOf } from './types.js';
import { weekOf, leftOf, named } from './weeks.js';
import { programmeOf, nextUp } from './programmes.js';

export const MINUTES = 60; // how long a session with a time lasts, unless the person says something else

// What a time is remembered for: the same session on the same day of the week.
export const slotOf = p => [p.day, p.kind, key(p.title || '')].filter(x => x !== '').join(' ');

// The sessions still ahead in the week that starts on `start`: {day, kind, title, name, workout, date}.
// Gym sessions without a name take the next one from the programme, counted on from this week.
export function ahead(profile, sessions, start, today) {
  const gym = programmeOf(profile).sessions, end = iso(start);
  let next = gym.length ? nextUp(gym, sessions) : 0;
  for (let m = monday(today); iso(m) <= end; m = addDays(m, 7)) {
    const left = leftOf(weekOf(profile, iso(m)), m, inWeek(sessions, m));
    if (iso(m) === end) return named(left, gym, next).map(p => ({ ...p, date: iso(addDays(m, p.day)) })).filter(p => p.date >= iso(today));
    next += left.filter(p => p.kind === 'gym' && !p.title).length;
  }
  return [];
}

// {uid, title, details, from, to, timed}. from and to are 'YYYYMMDD' or 'YYYYMMDDTHHMMSS', as calendars write them.
export function eventsOf(planned, { id = '', minutes, times = {} } = {}) {
  const seen = {};
  return planned.map(p => {
    const time = times[slotOf(p)], [y, m, d] = p.date.split('-').map(Number), [h, min] = (time || '0:0').split(':').map(Number);
    // Counted in UTC, so a change to or from summer time does not move the end.
    const at = extra => new Date(Date.UTC(y, m - 1, d, h, min) + extra * 6e4).toISOString().replace(/[-:]|\.\d+Z/g, '').slice(0, time ? 15 : 8);
    const slot = `${p.date} ${p.kind}`, n = seen[slot] = (seen[slot] || 0) + 1, type = p.kind === 'any' ? '' : typeOf(p.kind).name;
    const details = [type && key(type) !== key(p.name) && type, ...(p.workout?.exercises || []).map(e => `${e.name}, ${e.sets} x ${e.reps}`)].filter(Boolean).join('\n');
    return { uid: `${[p.date, p.kind, n, id].filter(Boolean).join('-')}@fit3`, title: p.name, details, from: at(0), to: at(time ? (minutes > 0 ? minutes : MINUTES) : 1440), timed: !!time };
  });
}

// iCal wants special characters escaped, and no line longer than 75 bytes.
const text = s => s.replace(/[\\;,]/g, c => '\\' + c).replace(/\r?\n/g, '\\n');
function fold(line) {
  const size = new TextEncoder(), out = ['']; let used = 0;
  for (const c of line) { const n = size.encode(c).length; if (used + n > 74) { out.push(''); used = 0; } out[out.length - 1] += c; used += n; }
  return out.join('\r\n ');
}
// The iCal file (RFC 5545). The uid of a session stays the same and the sequence goes up,
// so a calendar that supports it updates the event when the same week is added again.
export function icsOf(events, now) {
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ''), date = (name, e, v) => `${name}${e.timed ? '' : ';VALUE=DATE'}:${v}`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fit 3//Training week//EN', 'CALSCALE:GREGORIAN',
    ...events.flatMap(e => ['BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.floor(now / 6e4)}`, date('DTSTART', e, e.from), date('DTEND', e, e.to),
      `SUMMARY:${text(e.title)}`, ...(e.details ? [`DESCRIPTION:${text(e.details)}`] : []), ...(e.timed ? [] : ['TRANSP:TRANSPARENT']), 'END:VEVENT']),
    'END:VCALENDAR', ''].map(fold).join('\r\n');
}

// Opens a filled-in event in Google Calendar, where the person saves it.
export const googleLink = e => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${e.from}/${e.to}`, ...(e.details && { details: e.details }) });
