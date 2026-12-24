import { getStore } from './store.js';
import * as S from './stats.js';
import * as R from './route.js';
import { GOALS, MEASURES, kindOf, nextStep, stepName, startOf, logOf, by, carriedOn } from './goals.js';
import { EXERCISES } from './exercises.js';
import { SPLITS, programmeOf, scheme, nextUp } from './programmes.js';
import { WEEKS, parse, pack, weekOf, nameOf, named, leftOf, goalOf, remember, reachedGoal } from './weeks.js';
import { review, pastWeeks, skipped, swap, smaller, add, easier, ramp, refit, sum, warning, standIn, RULES } from './review.js';
import { TYPES, typeOf, has, count } from './types.js';
import { ahead, eventsOf, icsOf, googleLink, slotOf, MINUTES } from './calendar.js';

const $ = id => document.getElementById(id);
// h('p.soft', {onclick}, 'text', child): builds elements; text is never read as markup.
function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) if (v != null && v !== false) k.startsWith('on') || k === 'value' ? (e[k] = v) : k === 'style' ? (e.style.cssText = v) : e.setAttribute(k, v === true ? '' : v);
  e.append(...kids.flat(3).filter(x => x != null && x !== false));
  return e;
}
const mark = (kind, plan, size) => h('i.m.' + (kind === 'rest' ? 'rest' : kind === 'any' ? 'square.any' : typeOf(kind).shape) + (kind === 'run' ? '.track' : '') + (plan ? '.plan' : ''), { style: size ? `--s:${size}px` : null, 'aria-hidden': 'true' });
const FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], today = () => new Date();
const nice = s => { const d = S.day(s), n = Math.round((S.day(S.iso(today())) - d) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === today().getFullYear() ? undefined : 'numeric' }); };

let keepSaid = false, store, data = null, draft = null, pick = null, ui = { lens: 'all', day: null, all: false };

// Every change of the profile goes through here, so the plan of each week is kept.
const putProfile = p => store.putProfile(remember(p, today()));
// The settings, kept in the profile as settings: {felt: false}. What is not there is on.
const isOn = name => data.profile.settings?.[name] !== false;
const setOn = (name, on) => attempt(() => putProfile({ ...data.profile, settings: { ...data.profile.settings, [name]: on } }));
// While the app does not ask how a session felt, the answers are put aside here, so nothing shows or uses them.
// They go back in with every save and with the download, so none are lost.
let aside = new Map();
const withFelt = s => aside.has(s.id) ? { ...s, felt: aside.get(s.id) } : s, putSession = s => store.putSession(withFelt(s));
function take(d) {
  const off = d.profile.settings?.felt === false; aside = new Map(off ? d.sessions.filter(s => s.felt).map(s => [s.id, s.felt]) : []);
  data = off ? { ...d, sessions: d.sessions.map(({ felt, ...s }) => s) } : d;
}

// ---------- shared pieces
const sessionList = (list, empty) => list.length ? h('ul.list', { id: 'list' }, list.map(s => { const d = S.describe(s); return h('li', null, h('button', { type: 'button', onclick: () => openLog(s) }, mark(s.kind), h('span.grow', null, h('b', null, d.title), h('br'), h('span.soft.small', null, [nice(s.date), d.detail].filter(Boolean).join('. '))), h('span', null, d.value))); })) : h('p.soft', null, empty);
function chart(rows, kind, unit) {
  const max = Math.max(...rows.map(r => r.value)), top = rows.findLastIndex(r => r.value === max);
  return h('figure', null, h(`div.chart.${kind}`, { role: 'img', 'aria-label': `The last 12 weeks: ${rows.map(r => S.num(r.value)).join(', ')} ${unit}` }, rows.map((r, i) => h('div', { title: `Week of ${nice(r.start)}: ${S.num(r.value)} ${unit}` }, r.value && (i === top || i === 11) ? S.num(r.value) : null, h('i', { style: `height:${r.value ? Math.max(3, r.value / max * 95) : 0}px` })))), h('figcaption.ends.soft.small', null, h('span', null, '12 weeks ago'), h('span', null, 'This week')));
}
const choice = (options, value, onpick) => h('div.choice', { role: 'radiogroup' }, options.map(o => h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.value === value), onclick: () => onpick(o.value) }, h('b', null, o.name), h('span.small', null, o.blurb))));
// A line through weigh-ins or other logged numbers, broken where more than six weeks are missing. The goal is dashed.
function weightLine(list, goal, name, unit) {
  const has = goal != null, kgs = [...list.map(w => w.kg), ...(has ? [goal] : [])], lo = Math.min(...kgs), hi = Math.max(...kgs), t = d => +S.day(d), a = t(list[0].date), b = t(list.at(-1).date), y = kg => hi === lo ? 50 : 95 - (kg - lo) / (hi - lo) * 90;
  const parts = []; list.forEach((w, i) => { if (!i || t(w.date) - t(list[i - 1].date) > 43 * 864e5) parts.push([]); parts.at(-1).push(`${(t(w.date) - a) / (b - a) * 100},${y(w.kg)}`); });
  const ns = 'http://www.w3.org/2000/svg', el = (n, p) => { const e = document.createElementNS(ns, n); for (const k in p) e.setAttribute(k, p[k]); return e; }, first = list[0], last = list.at(-1), say = w => `${nice(w.date)}, ${unit(w.kg)}`;
  const svg = el('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': `${name}, ${list.length} entries. ${say(first)}. ${say(last)}. ${has ? `Goal ${unit(goal)}` : `Between ${unit(lo)} and ${unit(hi)}`}` });
  if (has) svg.append(el('line', { x1: 0, x2: 100, y1: y(goal), y2: y(goal), class: 'aim' }));
  svg.append(...parts.map(p => el('polyline', { points: (p.length > 1 ? p : [p[0], p[0]]).join(' ') })));
  return h('figure.line', null, svg, h('figcaption.ends.soft.small', null, h('span', null, say(first)), h('span', null, has ? 'Dashed: goal' : `${S.num(lo)} to ${unit(hi)}`), h('span', null, say(last))));
}
function weightSection(button) {
  const g = data.profile.goal;
  return numbers('Body weight', S.weighIns(data.profile), g?.measure === 'weight' ? g.kg : null, n => `${S.num(n)} kg`, openWeight, button && 'Log body weight');
}
const ownUnit = g => n => [S.num(n), g.word].filter(Boolean).join(' ');
const ownSection = g => numbers(g.name, logOf(g), g.amount, ownUnit(g), openNumber);
function numbers(name, list, goal, unit, open, button) {
  return list.length > 0 && h('section', null, h('h2', null, name), list.length > 1 && weightLine(list, goal, name, unit),
    h('ul.list', null, list.slice(ui.weights ? 0 : -4).reverse().map(w => h('li', null, h('button', { type: 'button', onclick: () => open(w) }, h('span.grow', null, nice(w.date)), h('span', null, unit(w.kg)))))),
    (button || list.length > 4 && !ui.weights) && h('div.row', null, button && h('button.lined', { type: 'button', onclick: () => open() }, button), list.length > 4 && !ui.weights && h('button.lined', { type: 'button', onclick: () => { ui.weights = true; render(); } }, `Show all ${list.length}`)));
}
function goalPanel(g, full) {
  const k = kindOf(g), own = weekOf(data.profile, S.iso(S.monday(today()))), fit = g.kind === 'muscle' ? p => has(p.kind, 'sets') : g.kind === 'own' && g.type !== 'any' ? p => p.kind === g.type : () => true;
  // In an easier week, or while building up, the goal only asks for what that week holds.
  const asked = own.only ? own.days.flat().filter(fit).length : 0, e = { ...goalOf(data.profile), ...(asked && { asked }) }, p = k.progress(e, data.sessions, today(), data.profile), n = k.next(e, data.sessions, today(), data.profile);
  const ask = k.id === 'muscle' && !g.measure, weight = g.measure === 'weight', lift = g.measure === 'lifts' ? S.lifts(data.sessions, g.started) : [];
  return h('div.goal', null, ask && h('div.ask', null, h('h3', null, 'How do you want to measure it?'), choice(MEASURES, null, v => setMeasure(g, v))), h('span.big', null, p.now), p.pct != null && h(`div.bar.${by(k.mark, g)}`, { role: 'img', 'aria-label': `${p.pct} percent of the way` }, h('i', { style: `width:${p.pct}%` })), h('div.ends.small', null, h('span.soft', null, p.label), h('span.keep', null, p.target)), g.kept && h('p', null, `Reached ${nice(g.kept).replace(/^(Today|Yesterday)$/, w => w.toLowerCase())}. You are keeping it up.`), !g.kept && data.profile.review?.off && k.ends(e) && p.pct >= 100 && h('p', null, 'You have reached your target.'), n && h('p', null, n),
    g.measure === 'number' && h('div', null, h('button.lined', { type: 'button', onclick: () => openNumber() }, 'Log a new number')),
    weight && h('div', null, h('button.lined', { type: 'button', onclick: () => openWeight() }, 'Log body weight')),
    lift.length > 0 && h('ul.lifts', { 'aria-label': 'Heaviest set per exercise' }, lift.slice(0, full ? 99 : 4).map(l => h('li', null, h('span.grow', null, l.name), h('span.soft', null, l.times > 1 ? S.setText(l.first) : ''), h('span', null, S.setText(l.last)), h('b', null, S.change(l))))),
    g.measure === 'lifts' && !lift.length && h('p.soft.small', null, 'Add exercises to a gym session, and their weights show up here.'));
}

const segment = (label, options, value, onpick) => h('div.seg', { role: 'radiogroup', 'aria-label': label }, options.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), onclick: () => onpick(v) }, t)));
const splitRow = (value, onpick) => segment('Gym split', [['none', 'None'], ...SPLITS.map(s => [s.id, s.name])], value, onpick);
const sure = (text, act) => ({ type: 'button', onclick: e => { if (e.target.dataset.sure) act(); else { e.target.dataset.sure = 1; e.target.textContent = text; } } });
const putProgramme = change => attempt(() => putProfile({ ...data.profile, programme: { ...data.profile.programme, ...change } }));
const putSessions = (split, sessions) => { const { [split]: gone, ...own } = data.profile.programme?.own || {}; return putProgramme({ split, own: sessions ? { ...own, [split]: sessions } : own }); };
function programmeSection() {
  const { split, sessions, changed } = programmeOf(data.profile);
  return h('section', { id: 'programme' }, h('h2', null, 'Gym programme'), splitRow(split, v => putProgramme({ split: v })),
    h('p.soft', null, split === 'none' ? 'Choose a split to get ready-made gym sessions. You can change every exercise.' : split === 'own' ? 'Your own sessions, in the order you train them.' : changed ? 'You have changed these sessions, so they stay as they are when your goal changes.' : `A simple start for your goal: ${scheme(data.profile.goal).text}`),
    sessions.length > 0 && h('div.cards', null, sessions.map((w, i) => h('div.card', null, h('h3', null, w.name), w.exercises.length ? h('ul.plan-list', null, w.exercises.map(e => h('li', null, h('span', null, e.name), h('span.soft.keep', null, `${e.sets} x ${e.reps}`)))) : h('p.soft.small', null, 'No exercises yet.'), h('div', null, h('button.text', { type: 'button', 'aria-label': `Change ${w.name}`, onclick: () => openWorkout(i) }, 'Change'))))),
    split !== 'none' && h('div.row', null, h('button.lined', { type: 'button', onclick: () => openWorkout(-1) }, 'Add a session'), changed && split !== 'own' && h('button', sure('Tap again to undo your changes', () => putSessions(split, null)), 'Back to the template')));
}

const weekRow = (label, days, plan) => h('ol.week', { 'aria-label': label }, days.map((d, i) => h('li', null, h('span.soft.small', null, DAYS[i]), h('span.marks', null, d.length ? d.map(p => mark(p.kind, plan)) : mark('rest')), h('span.what.small', null, d.length ? d.map(p => p.name).join(', ') : 'Rest'))));
// Names the gym days of a whole week, from the first session of the programme.
function nameWeek(days, sessions) { let n = 0; return days.map(d => { const out = named(d, sessions, n); n += d.filter(p => p.kind === 'gym' && !p.title).length; return out; }); }
const dropWeek = () => { const { week, ...profile } = data.profile; return attempt(() => putProfile(fullWeeks(profile))); };
// Without the easier weeks that are still ahead, so the usual week counts from now on.
const fullWeeks = p => p.only ? { ...p, only: Object.fromEntries(Object.entries(p.only).filter(([m]) => m < S.iso(S.monday(today())))) } : p;
// A new usual week. Easier weeks ahead stay easier, and building up goes on with the new sessions.
function withWeek(days) {
  const p = data.profile, start = S.iso(S.monday(today())), week = { from: p.week?.from || p.goal?.started || S.iso(today()), days: pack(days) }; if (!p.only) return { ...p, week };
  const only = refit(p.only, days, start), last = Object.keys(only).filter(m => m >= start).sort().at(-1);
  return { ...p, week, only, ...(p.goal?.full > start && { goal: { ...p.goal, full: last ? S.iso(S.addDays(S.day(last), 7)) : start } }) };
}
function easyNote() {
  const g = data.profile.goal, m = S.iso(S.monday(today())), week = weekOf(data.profile, m); if (!week.only) return null;
  const up = g?.full > m;
  return h('p.soft.small', null, up ? `You are building up: ${sum(week.days)} this week. The full week starts on ${nice(g.full)}. ` : 'An easier week. Your usual week is back on Monday. ', h('button.text.small', { type: 'button', onclick: () => { ui.said = null; attempt(() => putProfile(fullWeeks(data.profile))); } }, up ? 'Use the full week now' : 'Use my usual week now'));
}
function weekSection() {
  const w = weekOf(data.profile), g = data.profile.goal, some = w.days.some(d => d.length);
  return h('section', null, h('h2', null, 'Your week'), some && weekRow('Your week', nameWeek(w.days, programmeOf(data.profile).sessions)),
    h('p.soft', null, some ? `${w.own ? '' : 'Suggested by your goal. '}The days are a guide: a session counts whichever day you do it.` : 'Nothing planned. Mix any types of session, start from a template, or leave it empty and just log.'), easyNote(),
    h('div.row', null, h('button.lined', { type: 'button', onclick: openWeek }, some ? 'Change week' : 'Plan a week'), some && h('button.lined', { type: 'button', onclick: openCalendar }, 'Add to calendar'), some && h('button', { type: 'button', onclick: () => ask({ id: 'own', own: true }) }, 'Review my week'), w.own && h('button', sure('Tap again to remove your week', dropWeek), g ? 'Use the week from my goal' : 'Remove plan')),
    some && data.profile.review?.off && h('p.soft.small', null, 'Suggestions are off. ', h('a.text.small', { href: '#settings' }, 'Change in Settings')));
}

// ---------- the review: one card on Today that asks about the plan (what it looks for is in js/review.js)
// ui.card is the card the person is in the middle of, ui.said the line that tells what happened.
const putReview = (change, more) => attempt(() => putProfile({ ...data.profile, ...more, review: { ...data.profile.review, ...change } }));
function ask(card) { ui.card = card; ui.said = null; ui.finish = false; if (location.hash === '#today' || !location.hash) { render(); scrollTo(0, 0); } else location.hash = '#today'; }
// Every answer ends the review for this week. A declined suggestion also stays away for a while.
async function answer(said, { quiet, ...more } = {}) {
  const old = data.profile.review || {}, now = S.iso(today()), card = ui.card; ui.card = null; ui.said = said;
  if (!await putReview({ last: now, ...(more.back && { back: now, gentle: !more.same }), quiet: { ...old.quiet, ...(quiet && { [quiet]: S.iso(S.addDays(today(), RULES.quiet)) }) } }, more.profile)) { ui.card = card; ui.said = null; }
  render(); scrollTo(0, 0);
}
const useWeek = days => answer(`Your week is now ${sum(days)}.`, { profile: withWeek(days) });
function useEasier(now) {
  const start = S.monday(today()), di = (today().getDay() + 6) % 7, at = now || di < 4 ? start : S.addDays(start, 7), days = easier(weekOf(data.profile, S.iso(at)).days, at === start ? di : 0);
  return { days, next: at !== start, profile: { only: { ...data.profile.only, [S.iso(at)]: pack(days) } } };
}
const options = list => h('div.choice', { role: 'group' }, list.filter(Boolean).map(([name, text, act]) => h('button', { type: 'button', onclick: act }, h('b', null, name), text && h('span.small', null, text))));
const panel = (title, text, ...rest) => h('section.ask.review', { 'aria-label': 'Review' }, h('h2', null, title), text && h('p', null, text), ...rest);
const goneFor = n => n >= 14 ? `${Math.floor(n / 7)} weeks` : `${n} days`;
function reviewCard() {
  if (ui.said) return h('p.said', { role: 'status' }, ui.said);
  const usual = weekOf(data.profile).days, g = data.profile.goal, found = review(data.profile, data.sessions, today()), c = ui.card || found;
  if (!c) return null;
  const go = card => { ui.card = card; render(); }, first = () => go(c.own || !found ? { id: 'own', own: true } : null), back = h('button', { type: 'button', onclick: first }, 'Back'), keep = () => answer('Your week stays as it is.', { quiet: c.key });
  const weeks = pastWeeks(data.profile, data.sessions, today(), RULES.look), edit = days => { ui.card = null; openWeek(days); }, start = S.monday(today());
  const foot = h('div.row', null, h('button.text.small', { type: 'button', onclick: () => { ui.card = null; putReview({ later: S.iso(today()) }); } }, 'Not now'), h('button.text.small', { type: 'button', onclick: () => { ui.card = null; ui.said = 'Suggestions are off. You can turn them on again under Settings.'; putReview({ off: true }); } }, 'Turn suggestions off'));
  const change = (days, title) => { const warn = warning(data.profile, days); return panel(title, null, h('dl.rules', null, h('div', null, h('dt', null, 'Now'), h('dd', null, sum(usual))), h('div', null, h('dt', null, 'New'), h('dd', null, sum(days)))), weekRow('The new week', nameWeek(days, programmeOf(data.profile).sessions), true),
    warn && h('p', null, warn, ' ', h('button.text', { type: 'button', onclick: () => { ui.card = null; pick = { kind: g.kind, days: g.days, values: { ...g } }; location.hash = '#goal'; } }, 'Change goal')),
    h('div.row', null, h('button.solid', { type: 'button', onclick: () => useWeek(days) }, 'Use this week'), h('button.lined', { type: 'button', onclick: () => edit(days) }, 'Change it myself'), back)); };
  const fewer = () => go({ ...c, id: 'show', days: smaller(usual, weeks, g), title: 'A smaller week' }), other = () => go({ ...c, id: 'types' }), hurts = () => go({ ...c, id: 'hurts' });
  const plus = kind => add(usual, kind), more = kinds => kinds.filter(k => k !== 'any' && plus(k)).map(k => [`Add ${typeOf(k).one}`, `New week: ${sum(plus(k))}`, () => go({ ...c, id: 'show', days: plus(k), title: 'A little more' })]);
  const planned = [...new Set(usual.flat().map(p => p.kind))].slice(0, 3);

  if (c.id === 'back') { const e = useEasier(true); return panel(c.never ? 'Ready to start?' : 'Welcome back', c.never ? 'You have a week planned, but nothing is logged yet. How do you want to start?' : `It has been ${goneFor(c.days)} since your last session. How do you want to continue?`, options([
    [c.never ? 'Start small' : 'Ease back in', `This week only: ${sum(e.days)}. After that, your usual week.`, () => answer('This week is an easier one. Your usual week is back on Monday.', { back: true, profile: { ...e.profile, ...rested(c.last) } })],
    ['Carry on as planned', `Your usual week: ${sum(usual)}`, () => answer(c.never ? 'Your week stays as it is.' : 'Welcome back. Your plan goes on where you left it.', { back: true, same: true, profile: rested(c.last) })],
    ['Change my week', 'If your routine is different now', () => { answer('The weeks without a session do not count as missed.', { back: true, profile: rested(c.last) }); edit(); }]]), foot); }
  if (c.id === 'pain') { const from = usual.flatMap((d, day) => d.map(p => ({ ...p, day }))).find(p => c.kinds.includes(p.kind)); return panel(`${c.n} painful sessions in two weeks`, `${c.kinds.length === 1 ? `All of them were ${typeOf(c.kinds[0]).many}. ` : ''}What do you want to do? If the pain stays for two weeks, ask a doctor or a physio.`, options([
    ['Take it easier', 'See an easier week', hurts], from && ['Do something else instead', `Swap ${nameOf(from)} for another type`, () => go({ ...c, id: 'types', from })], ['Keep my week', 'Nothing changes', keep]]), foot); }
  if (c.id === 'hard') { const e = useEasier(), eased = weekOf(data.profile, S.iso(e.next ? S.addDays(start, 7) : start)).only, when = e.next ? 'Next week' : 'This week'; return panel('Your sessions feel hard', `${c.n} of the last ${c.of} you rated felt hard. Is that how you want it?`, options([
    !eased && ['One easier week', `${when} only: ${sum(e.days)}`, () => answer(`${when} is an easier one.`, { profile: e.profile })], usual.flat().length > 1 && ['Do less every week', 'See a smaller week', fewer], ['Hard is fine', 'Your week stays as it is', keep]]), foot); }
  if (c.id === 'easy') return panel('Your sessions feel easy', `${c.n} of the last ${c.of} you rated felt easy, and you did all you had planned. Do you want more?`, options([...more(c.kinds), ['Something else', 'Change the week yourself', () => { answer(null, { quiet: c.key }); edit(); }], ['Easy is fine', 'Your week stays as it is', keep]]), foot);
  if (c.id === 'other') { const what = count(c.times, c.kind), some = typeOf(c.kind).one, sw = c.skip && swap(usual, c.skip, c.kind), ad = add(usual, c.kind, c.day);
    return panel(`You logged ${what} outside your plan`, c.skip ? `${nameOf(c.skip)} on ${FULL[c.skip.day]} stayed open in ${c.skip.n} of the last ${c.weeks} weeks. Your week now: ${sum(usual)}.` : `Your week now: ${sum(usual)}.`, options([
      sw && [`Swap ${nameOf(c.skip)} for ${some}`, `New week: ${sum(sw)}`, () => go({ ...c, id: 'show', days: sw, title: 'Your new week' })],
      [`Add ${some} to my week`, `New week: ${sum(ad)}`, () => go({ ...c, id: 'show', days: ad, title: 'Your new week' })],
      ['Keep it as an extra', 'Your week stays as it is', keep]]), foot); }
  if (c.id === 'under') return panel('What got in the way?', `You did ${c.done} of ${c.planned} planned sessions in the last ${c.weeks.length} weeks you had this plan.`, options([
    ['It was too much', 'See a smaller week', fewer], ['I was ill, away or busy', 'Those weeks will not count', () => answer('Those weeks do not count. Your week stays as it is.', { profile: excuse(c.weeks.map(w => w.monday)) })],
    ['I would rather do something else', 'Swap a type of session', other], ['It hurts', 'See an easier week', hurts], ['Keep my week', 'Nothing changes', keep]]), foot);
  if (c.id === 'still') return panel('You train steadily, but the goal is standing still', `You logged ${c.n} sessions in the last ${RULES.still} weeks, and you are still at ${c.now}.`, options([
    ['Change my week', 'Another mix of sessions', () => { answer(null, { quiet: c.key }); edit(); }], usual.flat().some(p => p.kind === 'gym') && ['Change my gym programme', 'Other exercises, sets or reps', async () => { await answer(null, { quiet: c.key }); location.hash = '#goal'; setTimeout(() => $('programme')?.scrollIntoView(), 50); }],
    ['Change my target', kindOf(g).title(goalOf(data.profile)), async () => { await answer(null, { quiet: c.key }); pick = { kind: g.kind, days: g.days, values: { ...g } }; location.hash = '#goal'; }], ['Carry on', 'It asks again in four weeks at the earliest', keep]]), foot);
  if (c.id === 'full') return panel(`${RULES.still} full weeks in a row`, 'You did every planned session. Is the week still right for you?', options([['Keep it as it is', sum(usual), keep], ...more(c.kinds), ['Something else', 'Change the week yourself', () => { answer(null, { quiet: c.key }); edit(); }]]), foot);
  if (c.id === 'own') return panel('How does your week fit?', `Your week now: ${sum(usual)}.`, options([
    ['It fits well', 'Nothing changes', () => answer('Your week stays as it is.')], ['It is too much', 'See a smaller week', fewer], ['It is too little', 'Add a session', () => go({ ...c, id: 'more' })],
    ['I would rather do something else', 'Swap a type of session', other], ['It hurts', 'See an easier week', hurts], ['I am ill, away or busy', 'This week will not count', () => answer('This week does not count. Your usual week is back on Monday.', { profile: excuse([S.iso(start)]) })]]), h('div', null, h('button', { type: 'button', onclick: () => go(null) }, 'Close')));
  if (c.id === 'more') return panel('Add a session', null, options([...more(planned), ['Something else', 'Change the week yourself', () => edit()]]), h('div', null, back));
  if (c.id === 'types') { const from = c.from || skipped(weeks)[0], list = usual.flatMap((d, day) => d.map(p => ({ ...p, day })));
    if (!from) return panel('Which session do you want to swap?', null, options(list.map(p => [nameOf(p), FULL[p.day], () => go({ ...c, from: p })])), h('div', null, back));
    const used = S.kindsIn(data.sessions).map(k => k.kind).filter(k => k !== from.kind);
    return panel(`What instead of ${nameOf(from)} on ${FULL[from.day]}?`, null, typeGrid([...TYPES].filter(t => t.id !== from.kind).sort((a, b) => (used.indexOf(a.id) + 1 || 99) - (used.indexOf(b.id) + 1 || 99)).map(t => [t.id, t.name]), kind => go({ ...c, id: 'show', days: swap(usual, from, kind), title: 'Your new week' })),
      h('div.row', null, list.length > 1 && h('button.lined', { type: 'button', onclick: () => go({ ...c, id: 'which' }) }, 'Swap another session'), back)); }
  if (c.id === 'which') return panel('Which session do you want to swap?', null, options(usual.flatMap((d, day) => d.map(p => [nameOf(p), FULL[day], () => go({ ...c, id: 'types', from: { ...p, day } })]))), h('div', null, back));
  if (c.id === 'hurts') { const e = useEasier(); return panel('Take it easier', `${e.next ? 'Next week' : 'This week'} only: ${sum(e.days)}. After that, your usual week. If the pain stays for two weeks, ask a doctor or a physio.`,
    h('div.row', null, h('button.solid', { type: 'button', onclick: () => answer(`${e.next ? 'Next week' : 'This week'} is an easier one.`, { profile: e.profile }) }, e.next ? 'Ease next week' : 'Ease this week'), h('button.lined', { type: 'button', onclick: other }, 'Swap a session instead'), back)); }
  return change(c.days, c.title);
}
const excuse = mondays => ({ excused: { ...data.profile.excused, ...Object.fromEntries(mondays.map(m => [m, true])) } });
// The weeks between the last session and this one, which do not count as missed.
function rested(last) { const out = []; for (let m = S.monday(S.day(last)); S.iso(m) < S.iso(S.monday(today())); m = S.addDays(m, 7)) out.push(S.iso(m)); return excuse(out); }

// Right after logging something else than planned: does it stand in for a planned session this week?
function standInCard() {
  const list = ui.logged && !data.profile.review?.off ? standIn(data.profile, data.sessions, ui.logged, today()) : []; if (!list.length) return null;
  const s = data.sessions.find(x => x.id === ui.logged), done = () => { ui.logged = null; render(); };
  return h('section.ask.review', { 'aria-label': 'Count it instead' }, h('h2', null, `${S.describe(s).title} was not in your plan. Count it instead of something else?`), h('p.soft', null, 'For this week only. It ticks off your week, but only counts for your goal if the goal includes it.'),
    h('div.row', null, list.map(p => h('button.lined', { type: 'button', onclick: async () => { if (await attempt(() => putSession({ ...s, instead: { kind: p.kind, day: p.day, ...(p.title && { title: p.title }) } }))) done(); } }, `Instead of ${nameOf(p)}, ${DAYS[p.day]}`)), h('button', { type: 'button', onclick: done }, 'No, it is an extra')));
}

// The goal is reached: where it started, where it ended, and three ways on.
function finishCard() {
  const g = data.profile.goal; if (!g || !(ui.finish || !data.profile.review?.off && reachedGoal(data.profile, data.sessions, today()))) return null;
  const e = goalOf(data.profile), k = kindOf(g), p = k.progress(e, data.sessions, today(), data.profile), was = k.was(e, data.sessions), since = g.since || g.started, own = data.sessions.filter(s => s.date >= since), n = Math.floor((S.day(S.iso(today())) - S.day(since)) / 6048e5) + 1, next = k.raise && k.ends(e) && !(g.kind === 'own' && g.measure === 'done') && { ...g, ...k.raise(g) };
  const met = p.pct >= 100;
  return h('section.ask.review.finish', { 'aria-label': 'Goal reached' }, h('div.stack.tight', null, h('span.soft', null, met || !k.ends(e) ? 'You reached your goal' : 'Done with this goal?'), h('h2', null, k.title(e))),
    k.ends(e) && h('div.then', null, was && was !== p.now && h('div', null, h('span.soft.small', null, 'When you started'), h('span.big.soft', null, was)), h('div', null, h('span.soft.small', null, 'Now'), h('span.big', null, p.now))),
    own.length > 0 && h('p', null, `${S.kindsIn(own).map(x => count(x.n, x.kind)).join(', ')} in ${n} ${n === 1 ? 'week' : 'weeks'}.`),
    options([[next ? 'Raise the target' : 'Do a little more', next ? k.title(next) : 'Add to your week', () => { if (!next) { ui.finish = false; edit(); return; } pick = { kind: g.kind, days: g.days, values: next, raise: true }; ui.finish = false; location.hash === '#goal' ? render() : location.hash = '#goal'; scrollTo(0, 0); }],
      ['Keep it up', 'Same goal and same week, without a new target', async () => { ui.finish = false; ui.said = 'Well done. Your goal and your week stay as they are.'; await attempt(() => putProfile({ ...data.profile, goal: { ...g, kept: S.iso(today()) } })); render(); scrollTo(0, 0); }],
      ['Pick a new goal', 'Your week, programme and log stay', () => endGoal(true)]]),
    ui.finish && h('div', null, h('button', { type: 'button', onclick: () => { ui.finish = false; render(); } }, 'Not yet')));
  function edit() { openWeek(); render(); }
}
const earlier = past => past.length > 0 && h('section', null, h('h2', null, 'Earlier goals'), h('dl.rules', null, [...past].reverse().map(p => h('div', null, h('dt', null, p.reached ? 'Reached' : 'Stopped'), h('dd', null, `${kindOf(p)?.title(p) || p.kind}, ${nice(p.ended)}`)))));

// ---------- the four sections
const views = {
  today() {
    const now = today(), g = data.profile.goal, gym = programmeOf(data.profile).sessions, next = nextUp(gym, data.sessions), start = S.monday(now), di = (now.getDay() + 6) % 7, done = S.byDate(S.inWeek(data.sessions, start)), t = done[S.iso(now)], trained = !!t?.some(s => s.kind === 'gym'), week = weekOf(data.profile, S.iso(start)), planned = week.days.some(d => d.length), left = named(leftOf(week, start, S.inWeek(data.sessions, start)), gym, next), due = left.filter(p => p.day === di), n = Object.values(done).flat().length;
    const title = t ? t.length > 2 ? `${t.length} sessions done today` : `${[...new Set(t.map(s => S.describe(s).title))].join(' and ')} done today` : due.length ? due.length > 2 ? `${due.length} sessions today` : `${due.map(p => p.name).join(' and ')} today` : planned ? 'Rest today' : g || data.sessions.length ? 'What did you do today?' : 'Welcome. What are you training for?';
    const recent = data.sessions.filter(s => s.date >= S.iso(S.addDays(start, -77))), kinds = [...new Set([...S.kindsIn(recent), ...S.kindsIn(data.sessions)].map(k => k.kind))], top = kinds.slice(0, 2), rest = data.sessions.filter(s => !top.includes(s.kind));
    return [
      h('div.head', null, h('h1', null, title), h('p.soft', null, n ? `${n} ${n === 1 ? 'session' : 'sessions'} this week` : 'Nothing logged this week yet')),
      finishCard() || standInCard() || reviewCard(),
      !g && h('div.row', null, h('a.solid.btn', { href: '#goal' }, 'Pick your main goal'), h('span.soft.small', null, 'Or just start logging. You can pick one later.')),
      h('ol.week', { 'aria-label': 'This week' }, DAYS.map((d, i) => {
        const l = done[S.iso(S.addDays(start, i))] || [], open = left.filter(p => p.day === i), rest = planned && !l.length && !week.days[i].length && !(week.from > S.iso(S.addDays(start, i)));
        return h(i === di ? 'li.now' : 'li', null, h('span.soft.small', null, d), h(i < di ? 'span.marks.past' : 'span.marks', null, l.map(s => mark(s.kind)), open.map(p => mark(p.kind, true)), !l.length && !open.length && mark('rest')), h('span.what.small', null, [...l.map(s => S.describe(s).title), ...(i < di ? [] : open.map(p => p.name))].join(', ') || (rest ? 'Rest' : '')));
      })),
      g && h('section', null, h('h2', null, kindOf(g).title(goalOf(data.profile))), goalPanel(g)),
      left.length > 0 && h('section', null, h('h2', null, 'Left this week'), h('ul.list', { 'aria-label': 'Left this week' }, left.map(p => h('li', null, h('button', { type: 'button', onclick: () => logPlanned(p) }, mark(p.kind, true), h('span.grow', null, h('b', null, p.name), h('br'), h('span.soft.small', null, [p.day === di ? 'Today' : p.day < di ? `Planned for ${FULL[p.day]}, still open` : FULL[p.day], p.workout?.exercises.map(e => e.name).join(', ')].filter(Boolean).join('. '))), h('span', null, 'Log'))))),
        easyNote()),
      gym.length > 0 && !trained && !left.some(p => p.kind === 'gym') && h('section', null, h('h2', null, `Next in the gym: ${gym[next].name}`), gym[next].exercises.length > 0 && h('p.soft', null, gym[next].exercises.map(e => e.name).join(', ')), h('div', null, h('button.lined', { type: 'button', onclick: () => logPlanned({ kind: 'gym', workout: gym[next] }) }, 'Log this session'))),
      top.length > 0 && h('div.two', null, top.map(k => { const own = data.sessions.filter(s => s.kind === k), win = recent.filter(s => s.kind === k), timed = win.length > 0 && win.every(S.runSeconds), many = typeOf(k).many;
        return h('div.stack', null, h('section', null, h('h2', null, `Latest ${many}`), sessionList(S.newestFirst(own).slice(0, 4))),
          win.length > 0 && h('section', null, h('h2', null, `${many[0].toUpperCase() + many.slice(1)}, ${timed ? 'minutes a week' : 'a week'}`.replace(', a week', ' a week')), chart(S.lastWeeks(win, now, timed ? s => S.runSeconds(s) / 60 : () => 1), k, timed ? 'minutes' : many))); })),
      rest.length > 0 && h('section', null, h('h2', null, 'Other latest sessions'), sessionList(S.newestFirst(rest).slice(0, 4))),
    ];
  },
  history() {
    const map = S.byDate(data.sessions), now = S.iso(today()), years = [...new Set([now.slice(0, 4), ...data.sessions.map(s => s.date.slice(0, 4))])].sort().reverse();
    const kinds = S.kindsIn(data.sessions); if (!kinds.some(k => k.kind === ui.lens)) ui.lens = 'all';
    const shown = data.sessions.filter(s => ui.lens === 'all' || s.kind === ui.lens), list = S.newestFirst(ui.day ? shown.filter(s => s.date === ui.day) : shown), cut = ui.all || ui.day ? list : list.slice(0, 20), N = data.sessions.length;
    return [
      h('div.head', null, h('h1', null, N ? `${N} ${N === 1 ? 'session' : 'sessions'} logged` : 'Your years will show up here'), kinds.length > 1 && h('div.seg', { role: 'group', 'aria-label': 'Show' }, [['all', 'Everything'], ...kinds.map(k => [k.kind, typeOf(k.kind).name])].map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(ui.lens === k), onclick: () => { ui.lens = k; render(); } }, t)))),
      years.map(y => { const own = data.sessions.filter(s => s.date.startsWith(y)), first = S.monday(new Date(+y, 0, 1)), cells = [];
        for (let w = 0; w < 54; w++) { const a = S.addDays(first, w * 7); if (a.getFullYear() > +y) break; const m = Array.from({ length: 7 }, (_, i) => S.addDays(a, i)).find(d => d.getDate() === 1 && d.getFullYear() === +y); cells.push(h('span.mon', null, m ? m.toLocaleDateString('en-GB', { month: 'short' }) : ''));
          for (let i = 0; i < 7; i++) { const d = S.addDays(a, i), k = S.iso(d), l = map[k], hit = l && (ui.lens === 'all' ? l[0] : l.find(s => s.kind === ui.lens)); cells.push(d.getFullYear() !== +y || k > now && !l ? h('span.future') : l ? h(hit ? 'button' : 'button.off', { type: 'button', title: `${nice(k)}: ${l.map(s => S.describe(s).title).join(', ')}`, 'aria-label': `${nice(k)}: ${l.map(s => S.describe(s).title).join(', ')}`, 'aria-pressed': String(ui.day === k), onclick: () => { ui.day = ui.day === k ? null : k; render(); $('list')?.scrollIntoView({ block: 'nearest' }); } }, mark((hit || l[0]).kind)) : h('span', null, mark('rest'))); } }
        return h('section', null, h('div.row', null, h('h2', null, y), h('span.soft.small', null, S.kindsIn(own).map(k => count(k.n, k.kind)).join(', '))), h('div.year', { 'data-y': y }, h('div.cal', null, cells))); }),
      ui.lens === 'all' && !ui.day && weightSection(true),
      h('section', null, h('div.row', null, h('h2', null, ui.day ? nice(ui.day) : 'All sessions'), ui.day && h('button.text', { type: 'button', onclick: () => { ui.day = null; render(); } }, 'Show all days')), sessionList(cut, N ? 'Nothing here with this filter.' : 'Log a session, and its day gets a mark.'), cut.length < list.length && h('div', null, h('button.lined', { type: 'button', onclick: () => { ui.all = true; render(); } }, `Show all ${list.length}`))),
    ];
  },
  goal() {
    const g = data.profile.goal, past = data.profile.past_goals || [];
    if (g && !pick) { const k = kindOf(g); return [
      h('div.head', null, h('h1', null, k.title(goalOf(data.profile))), h('p.soft', null, `Your main goal since ${nice(g.started).replace(/^(Today|Yesterday)$/, w => w.toLowerCase())}`)),
      ui.said && h('p.said', { role: 'status' }, ui.said), finishCard(), goalPanel(g, true),
      g.measure === 'weight' && weightSection(), g.measure === 'number' && ownSection(g),
      weekSection(),
      programmeSection(),
      h('section', null, h('h2', null, 'How it adapts'), h('dl.rules', null, rulesOf(k, g).map(([a, b]) => h('div', null, h('dt', null, a), h('dd', null, b))))),
      h('div.row', null, h('button.solid', { type: 'button', onclick: () => { ui.finish = true; ui.said = null; render(); scrollTo(0, 0); } }, g.kept ? 'Finish this goal' : 'I reached it'), h('button.lined', { type: 'button', onclick: () => { pick = { kind: g.kind, days: g.days, values: { ...g } }; render(true); } }, 'Change goal')),
      earlier(past),
    ]; }
    pick ||= { kind: null, days: 3, values: {} };
    const k = GOALS.find(x => x.id === pick.kind), fields = k ? shown(k) : [], open = fields.some(f => f.type === 'choice' && !pick.values[f.id]), same = g?.kind === k?.id && !pick.raise, v = pick.values;
    const ready = k && !open;
    let climb = {};
    // The part that shows the week. It is drawn again while a number is typed, without touching the field.
    const plan = () => {
      const trial = { ...data.profile, goal: { ...v, kind: k.id, days: daysOf(k) }, programme: pick.split ? { ...data.profile.programme, split: pick.split } : data.profile.programme, week: pick.fresh ? undefined : data.profile.week }, week = nameWeek(weekOf(trial).days, programmeOf(trial).sessions), total = week.flat().length, first = pick.now != null && total ? ramp(weekOf(trial).days, pick.now, today()) : {}, steps = Object.values(first).map(d => Object.values(d).flat().length);
      climb = first;
      return h('div.plan-part', { id: 'g-plan' },
          data.profile.week && h('div.f', null, 'Your week', segment('Your week', [[false, 'Keep my own week'], [true, 'Use the week for this goal']], !!pick.fresh, v => { pick.fresh = v; render(true); })),
          (!data.profile.week || pick.fresh) && h('div.f', null, 'Training days a week', h('div.seg', { role: 'radiogroup', 'aria-label': 'Training days a week' }, [2, 3, 4, 5, 6].map(n => h('button', { type: 'button', role: 'radio', 'aria-checked': String(n === daysOf(k)), onclick: () => { pick.days = n; render(true); } }, String(n))))),
          week.flat().some(p => p.kind === 'gym') && h('div.f', null, 'Gym split', splitRow(programmeOf(trial).split, v => { pick.split = v; render(true); })),
          h('datalist', { id: 'exercises' }, Object.values(EXERCISES).flat().map(n => h('option', { value: n }))),
          weekRow('The week you get', week, true),
          total > 1 && !same && !pick.raise && h('div.f', null, 'How many times a week do you train now?', segment('How many times a week do you train now?', [[null, 'Skip'], ...Array.from({ length: Math.min(total, 6) }, (_, n) => [n, String(n)]), [99, `${Math.min(total, 6)} or more`]], pick.now ?? null, n => { pick.now = n; render(true); })),
          steps.length > 0 && !same && !pick.raise && h('div.f', null, 'Your first weeks', segment('Your first weeks', [[false, 'Build up'], [true, 'Start with the full week']], !!pick.all, x => { pick.all = x; render(true); }), !pick.all && h('p', null, `${steps.map(n => `${n} ${n === 1 ? 'session' : 'sessions'}`).join(', then ')}. The full week starts on ${nice(S.iso(S.addDays(S.monday(today()), 7 * steps.length)))}.`)));
    };
    return [
      !g && ui.said && h('p.said', { role: 'status' }, ui.said),
      h('div.head', null, h('h1', null, pick.raise ? 'Raise the target' : 'What are you training for?'), h('p.soft', null, pick.raise ? 'What you have reached is kept under earlier goals, and you go on from where you are.' : g ? 'You have one main goal at a time. Starting a new one ends the current one, and your sessions stay.' : 'Pick one main goal. You can change it whenever you like.')),
      h('div.two', null, !pick.raise && h('div.goals', null, GOALS.map(x => h('button', { type: 'button', 'aria-pressed': String(x.id === pick.kind), onclick: () => { pick = { kind: x.id, days: pick.days, values: x.id === g?.kind ? { ...startValues(x), ...g } : startValues(x) }; render(true); if (innerWidth < 760) $('setup').scrollIntoView({ block: 'start' }); } }, h('b', null, x.name), h('span.soft.small', null, x.blurb)))),
        k ? h('form', { id: 'setup', onsubmit: e => { e.preventDefault(); startGoal(k, e.submitter?.value === 'new', !pick.all && !pick.raise && climb); } }, h('h2', null, k.name),
          fields.filter(f => f.type === 'choice').map(f => h('div.f', null, f.label, choice(f.options, v[f.id], x => { v[f.id] = x; render(true); }))),
          fields.some(f => f.type !== 'choice') && h('div.fields', null, fields.filter(f => f.type !== 'choice').map(f => h('label', null, by(f.label, v), f.type === 'pick'
            ? h('select', { id: 'g-' + f.id, onchange: e => { v[f.id] = e.target.value; render(true); } }, f.options(v).map(([id, name]) => h('option', { value: id, selected: id === v[f.id] }, name)))
            : h('input', { id: 'g-' + f.id, type: f.type || 'number', step: 'any', min: by(f.min, v), max: by(f.max, v), maxlength: f.type && 60, autocomplete: 'off', placeholder: f.eg && `e.g. ${by(f.eg, v)}`, required: !by(f.optional, v), list: f.list, inputmode: f.type ? null : 'decimal', value: v[f.id] ?? f.value, oninput: e => { const t = e.target.value; v[f.id] = f.type || t === '' ? t : +t; $('g-err').textContent = ''; if (f.id === 'amount') $('g-plan')?.replaceWith(plan()); } })))),
          ready && plan(),
          ready && h('p.soft.small', null, 'You can change everything afterwards.'), h('p.err', { id: 'g-err', role: 'alert' }),
          h('div.row', null, h('button.solid', { type: 'submit', disabled: open }, same ? 'Save changes' : pick.raise ? 'Start the new target' : g ? 'Start this goal instead' : 'Start this goal'), same && k.id === 'own' && h('button.lined', { type: 'submit', value: 'new', disabled: open }, 'Start it as a new goal'), g && h('button', { type: 'button', onclick: () => { pick = null; render(true); } }, 'Keep my goal'))) : h('p.soft', null, 'Choose a goal to see the week it gives you.')),
      !g && !k && weekSection(), !g && !k && programmeSection(), !g && earlier(past),
    ];
  },
  settings() {
    const N = data.sessions.length, off = !!data.profile.review?.off;
    return [
      h('div.head', null, h('h1', null, 'Settings')),
      h('section', { id: 'suggestions' }, h('h2', null, 'Suggestions about your programme'),
        segment('Suggestions about your programme', [[false, 'On'], [true, 'Off']], off, v => { ui.card = null; ui.finish = false; putReview({ off: v }); }),
        h('p', { role: 'status' }, off ? 'Fit 3 asks nothing and suggests no changes to your programme.' : 'Fit 3 can ask you a question on Today, and suggest a change you can take or leave:'),
        off ? h('p.soft', null, 'Your week still shows what is planned, and your goal still shows the next step. You can review your week yourself under Goal at any time.')
          : h('ul.plain', null, ['When your last weeks did not go to plan, or all of them did', 'When you train steadily, but your goal stands still', ...(isOn('felt') ? ['When most sessions feel hard or easy, or several are painful'] : []), 'When you have not trained for two weeks', 'When you log something that was not planned', 'When you reach your goal'].map(t => h('li', null, t)))),
      h('section', { id: 'felt' }, h('h2', null, 'How a session felt'),
        segment('How a session felt', [[true, 'On'], [false, 'Off']], isOn('felt'), v => setOn('felt', v)),
        h('p', null, isOn('felt') ? 'When you log a session you can say if it felt easy, about right, hard or painful. You can always skip it.' : 'Fit 3 does not ask how a session felt.'),
        h('p.soft', null, isOn('felt') ? `Your next step uses it if your goal is about running.${off ? '' : ' It can also lead to a question about your week.'}` : 'Earlier answers are kept, but not shown or used. They come back if you turn it on.')),
      store.kind !== 'claude' && h('section', null, h('h2', null, 'Routes'),
        segment('Trace routes on a map', [[true, 'On'], [false, 'Off']], isOn('route'), v => setOn('route', v)),
        h('p', null, isOn('route') ? 'When you log a run, ride, walk or hike you can trace the route on a map to get the distance. You can always skip it.' : 'Fit 3 does not offer the map. Routes you have saved are kept.')),
      h('section', null, h('h2', null, 'Your data'), h('p.soft', null, store.kind === 'claude' ? 'Saved with this page, under your own account. Other people who open the page cannot see it.' : 'Saved in this browser only.'),
        h('p', null, `You can download one file with your goal and ${N} ${N === 1 ? 'session' : 'sessions'}.`), h('div.row', null, h('button.lined', { type: 'button', onclick: exportFile }, 'Download JSON')), h('p.small', { id: 'exported', role: 'status' })),
    ];
  },
};

// How the plan adapts, with what it does with the answers to how a session felt.
const rulesOf = (k, g) => [...by(k.rules, g), ...(isOn('felt') && (k.felt || !data.profile.review?.off) ? [['How it felt', [k.felt, !data.profile.review?.off && 'When most sessions feel hard or easy, or several are painful, Fit 3 asks if your week still fits.'].filter(Boolean).join(' ')]] : [])];

// ---------- goal changes
const closeGoal = (p, reached) => p.goal ? { ...p, goal: null, past_goals: [...(p.past_goals || []), { ...goalOf(p), ended: S.iso(today()), reached }] } : p;
// A reached goal leaves its suggested week behind, so the person can go on training.
function shown(k) {
  const v = pick.values, list = k.fields.filter(f => !(pick.raise && f.id === 'from') && (!f.when || f.when(v, data.profile.goal)));
  for (const f of list) if (f.type === 'pick') { const ids = f.options(v).map(o => o[0]); if (!ids.includes(v[f.id])) v[f.id] = ids[0]; }
  return list;
}
// A goal of three times a week needs at least three training days.
const daysOf = k => k.id === 'own' && pick.values.measure === 'weekly' ? Math.min(6, Math.max(pick.days, pick.values.amount || 0)) : pick.days;
const startValues = k => Object.fromEntries(k.fields.map(f => [f.id, f.weigh ? S.weighIns(data.profile).at(-1)?.kg ?? '' : f.value]));
// The same kind of goal is changed in place and keeps its start day; another kind ends the old goal.
async function startGoal(k, anew, climb) {
  const old = data.profile.goal, same = old?.kind === k.id && !pick.raise && !anew, fields = shown(k), day = S.iso(today()), wrong = k.check?.(pick.values);
  if (wrong) { $('g-err').textContent = wrong; return; }
  const profile = same ? { ...data.profile } : closeGoal(data.profile, !!pick.raise || !!old?.kept);
  const goal = { ...Object.fromEntries(fields.map(f => [f.id, pick.values[f.id] ?? f.value]).map(([id, x]) => [id, typeof x === 'string' ? x.trim() : x]).filter(([, x]) => x !== '')), kind: k.id, days: daysOf(k), started: same ? old.started : day };
  if (same) for (const f of ['since', 'kept', 'log', 'full']) if (old[f] && (f !== 'kept' || k.fields.every(x => goal[x.id] === old[x.id]))) goal[f] = old[f];
  if (same && goal.measure === 'weight') goal.start_kg ??= old.start_kg;
  if (pick.raise) { goal.since = old.since || old.started; for (const f of ['from', 'log']) if (old[f] != null) goal[f] = old[f]; if (goal.measure === 'weight') goal.start_kg = S.weighIns(data.profile).at(-1)?.kg ?? old.kg; }
  if (pick.fresh) delete profile.week;
  if (!same && !pick.raise) { delete goal.full; Object.assign(profile, fullWeeks(profile)); const n = Object.keys(climb || {}).length; if (n) { profile.only = { ...profile.only, ...climb }; goal.full = S.iso(S.addDays(S.monday(today()), 7 * n)); } }
  if (pick.split) profile.programme = { ...profile.programme, split: pick.split };
  const weigh = fields.find(f => f.weigh); if (weigh) profile.weights = { ...profile.weights, [day]: goal[weigh.id] };
  if (await attempt(() => putProfile({ ...profile, goal }))) { pick = null; location.hash = '#today'; render(); }
}
async function setMeasure(g, measure) {
  if (measure === 'lifts') { const { sets, ...rest } = g; await attempt(() => putProfile({ ...data.profile, goal: { ...rest, measure } })); return; }
  pick = { kind: g.kind, days: g.days, values: { ...startValues(kindOf(g)), ...g, measure } }; location.hash === '#goal' ? render(true) : location.hash = '#goal';
}
async function endGoal(reached) {
  const old = data.profile, title = kindOf(old.goal).title(goalOf(old)), w = weekOf(old), p = closeGoal(old, reached);
  if (!await attempt(() => putProfile(reached && !old.week && w.days.some(d => d.length) ? { ...p, week: { from: w.from, days: pack(w.days) } } : p))) return;
  pick = null; ui.finish = false; ui.said = `Reached: ${title}. You will find it under earlier goals.`; keepSaid = true;
  if (location.hash === '#goal') { keepSaid = false; render(); } else location.hash = '#goal';
  scrollTo(0, 0);
}
async function attempt(fn) { try { await fn(); return true; } catch (e) { notice(e?.code === 'quota_exceeded' ? 'The log is full, so nothing was saved.' : 'That was not saved. Check your connection and try again.'); return false; } }

// Offers a file to save, and gives back what to tell the person.
async function saveFile(filename, text, type) {
  try {
    if (window.claude?.use) { const d = await window.claude.use('downloads'); if (!d) return 'Downloads are not available here.'; await d.save({ filename, data: text }); }
    else { const url = URL.createObjectURL(new Blob([text], { type })); h('a', { href: url, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    return 'Saved.';
  } catch { return 'The file was not saved.'; }
}
async function exportFile() {
  const text = JSON.stringify({ app: 'fit3', version: 1, profile: data.profile, sessions: S.newestFirst(data.sessions).map(withFelt) }, null, 2);
  $('exported').textContent = await saveFile(`fit3-${S.iso(today())}.json`, text, 'application/json');
}

// ---------- logging
// Only the date is needed. Whatever is left empty is left out of the log.
const blank = kind => ({ kind, date: S.iso(today()), title: '', note: '', time: '', km: '', mode: null, rounds: '', run_min: '', walk_min: '', pain: null, pain_next: null, felt: null, exercises: [] });
// Names to suggest: the ones in the programme and the week, then the ones used before.
const names = kind => [...new Set([...(kind === 'gym' ? programmeOf(data.profile).sessions.map(w => w.name) : []), ...weekOf(data.profile).days.flat().filter(p => p.kind === kind && p.title).map(p => p.title), ...S.newestFirst(data.sessions).filter(s => s.kind === kind && s.title).map(s => s.title)])];
const detailed = s => !!s && !!(s.note || s.km || s.pain != null || s.pain_next != null);
const newDraft = kind => ({ ...blank(kind), open: detailed(S.newestFirst(data.sessions.filter(s => s.kind === kind))[0]) });
function openLog(s) {
  draft = !s ? { kind: null } : { ...blank(s.kind), ...structuredClone(s), time: S.timeText(s.seconds), open: detailed(s) };
  showLog();
}
function logPlanned(p) {
  if (p.kind === 'any') { openLog(); return; }
  draft = newDraft(p.kind); if (p.workout) useWorkout(draft, p.workout); else draft.title = p.title || '';
  showLog();
}
function showLog() { drawLog(); if (!$('sheet').open) $('sheet').showModal(); $('sheet').scrollTop = 0; }
function openWeight(w) { draft = { kind: 'weight', date: w?.date || S.iso(today()), was: w?.date, kg: w?.kg ?? '' }; drawLog(); if (!$('sheet').open) $('sheet').showModal(); $('l-kg').focus(); }
function openNumber(w) { draft = { kind: 'number', date: w?.date || S.iso(today()), was: w?.date, kg: w?.kg ?? '' }; drawLog(); if (!$('sheet').open) $('sheet').showModal(); $('l-kg').focus(); }
function drawWeight(d) {
  const err = h('p.err', { role: 'alert' }), own = d.kind === 'number' && data.profile.goal, save = async kg => { const { [d.was]: gone, ...list } = (own ? own.log : data.profile.weights) || {}; if (kg != null) list[d.date] = kg; if (await attempt(() => putProfile({ ...data.profile, ...(own ? { goal: { ...own, log: list } } : { weights: list }) }))) closeLog(); else err.textContent = 'That was not saved. Try again.'; };
  $('sheet').replaceChildren(h('div', null, h('h2', null, own ? own.name : d.was ? 'Edit body weight' : 'Log body weight'), h('form', { onsubmit: e => { e.preventDefault(); save(+d.kg); } },
    h('div.fields', null, field('Date', 'date', { type: 'date', required: true, min: null, step: null, inputmode: null }), own ? field(own.word ? own.word[0].toUpperCase() + own.word.slice(1) : 'Number', 'kg', { required: true, min: null }) : field('Weight, kg', 'kg', { required: true, min: 20 })), err,
    h('div.row', null, h('button.solid', { type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: closeLog }, 'Cancel'), d.was && h('button', { type: 'button', onclick: e => { if (e.target.dataset.sure) save(null); else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete'; } } }, 'Delete')))));
}
const closeLog = () => { draft = null; $('sheet').close(); };
const field = (label, key, props = {}) => h('label', null, label, h('input', { id: 'l-' + key, type: 'number', step: 'any', min: 0, inputmode: 'decimal', value: draft[key] ?? '', ...props, oninput: e => { draft[key] = e.target.value; } }));
// One field for the time: 32 or 32:45. The number keys on a phone have no colon, so a comma or full stop turns into one.
function timeField() {
  const check = el => el.setCustomValidity(S.readTime(el.value) == null ? 'Write the time as 32, 32:45 or 1:02:45.' : ''), label = field('Time, min', 'time', { ...words, inputmode: 'decimal', maxlength: 9, autocomplete: 'off', placeholder: '32 or 32:45' }), el = label.querySelector('input');
  el.addEventListener('input', () => { const at = el.selectionStart, text = el.value.replace(/[.,]/g, ':'); if (text !== el.value) { el.value = text; el.setSelectionRange(at, at); } draft.time = text; check(el); });
  check(el); return label;
}
const words = { type: 'text', step: null, min: null, inputmode: null, maxlength: 60 };
const painRow = (label, key) => h('div.f', null, label, h('div.pain', { role: 'radiogroup', 'aria-label': label }, Array.from({ length: 11 }, (_, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(draft[key] === i), onclick: () => { draft[key] = draft[key] === i ? null : i; drawLog(); } }, String(i)))));
const walkRow = d => [
  segment('Kind of run', [['steady', 'Without a break'], ['rounds', 'Run and walk']], d.mode, k => { d.mode = d.mode === k ? null : k; drawLog(); }),
  d.mode === 'rounds' && h('div.fields', null, field('Rounds', 'rounds', { inputmode: 'numeric' }), field('Run, min', 'run_min'), field('Walk, min', 'walk_min'))];

// ---------- exercises: in a gym session, and in the programme
// Fill a session from the programme. What has sets already stays; a second tap takes the plan out again.
function useWorkout(d, w) {
  const off = d.workout === w.name, kept = d.exercises.filter(e => !e.plan || e.sets.length), ours = programmeOf(data.profile).sessions.some(x => x.name === d.title);
  if (!d.title || ours) d.title = off ? '' : w.name;
  d.workout = off ? null : w.name;
  d.exercises = off ? kept : [...w.exercises.map(p => kept.find(e => S.key(e.name) === S.key(p.name)) || { name: p.name, sets: [], plan: { sets: p.sets, reps: p.reps } }), ...kept.filter(e => !w.exercises.some(p => S.key(p.name) === S.key(e.name)))];
}
function workoutRow(d) {
  const { sessions } = programmeOf(data.profile);
  if (d.kind !== 'gym' || d.id && d.exercises.some(e => !e.plan)) return null;
  if (!sessions.length) return h('div', null, h('button.text', { type: 'button', onclick: () => { closeLog(); location.hash = '#goal'; setTimeout(() => $('programme')?.scrollIntoView(), 50); } }, 'Choose a split to get ready-made sessions'));
  return h('div.f', null, `Your programme. Next up: ${sessions[nextUp(sessions, data.sessions.filter(s => s.id !== d.id))].name}`, segment('Session from your programme', sessions.map(w => [w.name, w.name]), d.workout, n => { useWorkout(d, sessions.find(w => w.name === n)); drawLog(); }));
}
const exHead = (e, list, i, up) => h('div.ex-head', null, h('h3', null, e.name || 'Exercise'), up && h('button.soft', { type: 'button', 'aria-label': `Move ${e.name} up`, onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); drawLog(); } }, 'Up'), h('button.soft', { type: 'button', 'aria-label': `Swap ${e.name}`, onclick: () => openFinder(list, i, name => ({ ...e, name }), drawLog) }, 'Swap'), h('button.soft', { type: 'button', 'aria-label': `Remove ${e.name}`, onclick: () => { list.splice(i, 1); drawLog(); } }, 'Remove'));
function setRows(d) {
  const before = data.sessions.filter(s => s.id !== d.id && s.date <= d.date);
  return h('div.stack.exs', null,
    d.exercises.map((e, i) => {
      const last = S.lastSets(before, e.name), p = e.plan, small = { type: 'number', min: 0 };
      return h('div.ex', null, h('div', null, exHead(e, d.exercises, i), (last || p) && h('p.soft.small', null, [p && `Plan: ${p.sets} x ${p.reps}`, last && `Last time: ${S.setsText(last)}`].filter(Boolean).join('. '))),
        e.sets.map((s, j) => h('div.set', null, h('span.soft.small', null, `Set ${j + 1}`), h('input', { ...small, id: `l-r${i}-${j}`, inputmode: 'numeric', placeholder: 'reps', 'aria-label': `Reps, set ${j + 1}`, value: s.reps || '', oninput: ev => { s.reps = ev.target.value; } }), h('input', { ...small, id: `l-k${i}-${j}`, step: 'any', inputmode: 'decimal', placeholder: 'kg', 'aria-label': `Weight in kg, set ${j + 1}`, value: s.kg || '', oninput: ev => { s.kg = ev.target.value; } }), h('button', { type: 'button', 'aria-label': `Remove set ${j + 1}`, onclick: () => { e.sets.splice(j, 1); drawLog(); } }, '\u00d7'))),
        h('div.row.acts', null, !e.sets.length && (last || p) && h('button.lined', { type: 'button', onclick: () => { e.sets = last ? structuredClone(last) : Array.from({ length: p.sets }, () => ({ reps: p.reps, kg: '' })); drawLog(); } }, last ? 'Same as last time' : `Fill in ${p.sets} x ${p.reps}`),
          h('button', { type: 'button', onclick: () => { e.sets.push({ ...(e.sets.at(-1) || { reps: '', kg: '' }) }); drawLog(); $(`l-r${i}-${e.sets.length - 1}`).focus(); } }, 'Add set')));
    }),
    h('div.row', null, h('button.lined', { type: 'button', onclick: () => openFinder(d.exercises, -1, name => ({ name, sets: [] }), drawLog) }, 'Add exercise'), d.exercises.some(e => e.plan && !e.sets.length) && h('span.soft.small', null, 'Planned exercises without sets are not saved.')));
}
// The list of exercises. at: the one to swap, or -1 to add as many as you like.
function openFinder(list, at, make, back) {
  const box = $('sheet'), y = box.scrollTop, more = box.querySelector('details'), done = () => { back(); box.scrollTop = y; }, has = n => list.findIndex(e => S.key(e.name) === S.key(n));
  if (more) draft.open = more.open;
  const known = Object.values(EXERCISES).flat(), seen = new Map([...data.sessions.flatMap(s => s.exercises || []), ...Object.values(data.profile.programme?.own || {}).flat().flatMap(w => w.exercises), ...list].map(e => [S.key(e.name), e.name]));
  for (const n of known) seen.delete(S.key(n)); seen.delete('');
  const groups = { ...(seen.size ? { Yours: [...seen.values()] } : {}), ...EXERCISES }, out = h('div.groups'), find = h('input', { id: 'l-find', type: 'text', maxlength: 60, autocomplete: 'off', oninput: () => fill(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); out.querySelector('button')?.click(); } } });
  const take = n => { const i = has(n); if (at >= 0) { list[at] = make(n); done(); return; } if (i < 0) list.push(make(n)); else if (!list[i].sets?.length) list.splice(i, 1); fill(); };
  const chip = (n, text = n) => h('button.lined', { type: 'button', 'aria-pressed': String(has(n) >= 0), onclick: () => take(n) }, text);
  const fill = () => { const q = find.value.trim(), k = S.key(q), all = Object.values(groups).flat(), hit = Object.entries(groups).map(([g, l]) => [g, l.filter(n => S.key(n).includes(k))]).filter(([, l]) => l.length);
    out.replaceChildren(...hit.map(([g, l]) => h('div.f', null, g, h('div.row.chips', null, l.map(n => chip(n))))), ...(k && !all.some(n => S.key(n) === k) ? [h('div.f', null, 'Not in the list', h('div', null, chip(q, `Add "${q}"`)))] : [])); };
  fill();
  box.replaceChildren(h('div', null, h('h2', null, at >= 0 ? `Swap ${list[at].name}` : 'Add exercises'), h('label', null, 'Search, or type your own', find), out, h('div.row.save', null, h('button.solid', { type: 'button', onclick: done }, at >= 0 ? 'Cancel' : 'Done'))));
  box.scrollTop = 0;
}
// One session of the programme.
function openWorkout(i) { const w = programmeOf(data.profile).sessions[i]; draft = { kind: 'workout', i, name: w?.name || '', exercises: structuredClone(w?.exercises || []) }; showLog(); }
function drawWorkout(d) {
  const box = $('sheet'), y = box.scrollTop, act = document.activeElement?.id, { split, sessions } = programmeOf(data.profile), { sets, reps } = scheme(data.profile.goal), err = h('p.err', { role: 'alert' });
  const put = async list => { if (await putSessions(split, list)) closeLog(); else err.textContent = 'That was not saved. Try again.'; };
  const save = () => {
    const rest = sessions.filter((_, k) => k !== d.i), taken = n => rest.some(w => S.key(w.name) === S.key(n)), base = d.name.trim() || 'Session'; let name = base, n = 2; while (taken(name)) name = `${base} ${n++}`;
    const w = { name, exercises: d.exercises.map(e => ({ name: e.name, sets: Math.max(1, Math.round(+e.sets) || sets), reps: Math.max(1, Math.round(+e.reps) || reps) })) };
    put(d.i < 0 ? [...sessions, w] : sessions.map((x, k) => k === d.i ? w : x));
  };
  const cell = (e, i, k, label) => h('label', null, label, h('input', { id: `w-${k}${i}`, type: 'number', min: 1, max: 99, inputmode: 'numeric', value: e[k], oninput: ev => { e[k] = ev.target.value; } }));
  box.replaceChildren(h('div', null, h('h2', null, d.i < 0 ? 'Add a session' : `Change ${sessions[d.i]?.name ?? d.name}`), h('form', { onsubmit: e => { e.preventDefault(); save(); } },
    h('label', null, 'Name', h('input', { id: 'w-name', type: 'text', maxlength: 60, autocomplete: 'off', placeholder: 'Push, Legs, Session A', value: d.name, oninput: e => { d.name = e.target.value; } })),
    h('div.stack.exs', null, d.exercises.map((e, i) => h('div.ex', null, exHead(e, d.exercises, i, i > 0), h('div.fields.two-up', null, cell(e, i, 'sets', 'Sets'), cell(e, i, 'reps', 'Reps')))),
      h('div', null, h('button.lined', { type: 'button', onclick: () => openFinder(d.exercises, -1, name => ({ name, sets, reps }), drawLog) }, 'Add exercise'))),
    err, h('div.row.save', null, h('button.solid', { type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: closeLog }, 'Cancel'), d.i >= 0 && h('button', sure('Tap again to remove', () => put(sessions.filter((_, k) => k !== d.i))), 'Remove session')))));
  box.scrollTop = y; if (act) $(act)?.focus();
}
// ---------- planning the week
const typeGrid = (order, onpick) => h('div.types', null, order.map(([id, name]) => h('button.lined.row', { type: 'button', onclick: () => onpick(id) }, mark(id), name)));
function openWeek(days) { draft = { kind: 'week', days: structuredClone(Array.isArray(days) ? days : weekOf(data.profile).days), at: null }; showLog(); }
// at: null for the week, {day} to add a session to a day, {day, i} to change one.
function drawWeek(d) {
  const box = $('sheet'), y = box.scrollTop, act = document.activeElement?.id, err = h('p.err', { role: 'alert' }), go = at => { d.at = at; drawLog(); box.scrollTop = 0; };
  if (d.at && d.at.i == null) { box.replaceChildren(h('div', null, h('h2', null, `Add to ${FULL[d.at.day]}`), typeGrid([...TYPES.map(t => [t.id, t.name]), ['any', 'Any session']], kind => { d.days[d.at.day].push({ kind }); go(null); }), h('div', null, h('button.text', { type: 'button', onclick: () => go(null) }, 'Back')))); return; }
  if (d.at) {
    const { day, i } = d.at, item = d.days[day][i], gym = item.kind === 'gym' ? programmeOf(data.profile).sessions : [];
    box.replaceChildren(h('div', null, h('div.row', null, mark(item.kind, false, 18), h('h2', null, item.kind === 'any' ? 'Any session' : typeOf(item.kind).name)), h('form', { onsubmit: e => { e.preventDefault(); go(null); } },
      item.kind !== 'any' && h('label', null, 'Name, if you like', h('input', { id: 'k-title', type: 'text', maxlength: 60, autocomplete: 'off', list: 'titles', placeholder: typeOf(item.kind).eg, value: item.title || '', oninput: e => { const t = e.target.value.trim(); if (t) item.title = t; else delete item.title; } }), h('datalist', { id: 'titles' }, names(item.kind).map(t => h('option', { value: t })))),
      gym.length > 0 && h('p.soft.small', null, `Without a name, it is the next session in your programme. Write ${gym[0].name} to always train that one here.`),
      h('div.f', null, 'Day', segment('Day', DAYS.map((t, n) => [n, t]), day, n => { d.days[day].splice(i, 1); d.days[n].push(item); d.at = { day: n, i: d.days[n].length - 1 }; drawLog(); })),
      h('div.row.save', null, h('button.solid', { type: 'submit' }, 'Done'), h('button', { type: 'button', onclick: () => { d.days[day].splice(i, 1); go(null); } }, 'Remove')))));
    if (act) $(act)?.focus(); return;
  }
  const save = async () => { if (await attempt(() => putProfile(withWeek(d.days)))) closeLog(); else err.textContent = 'That was not saved. Try again.'; };
  box.replaceChildren(h('div', null, h('h2', null, 'Your week'),
    h('div.f', null, 'Start from a template', h('div.row.chips', null, WEEKS.map(w => h('button.lined', { type: 'button', onclick: () => { d.days = parse(w.days); drawLog(); } }, w.name)))),
    h('ul.days', null, d.days.map((l, day) => h('li', null, h('span.day', null, DAYS[day]), h('div.row.chips', null, l.map((p, i) => h('button.planned', { type: 'button', 'aria-label': `Change ${nameOf(p)} on ${FULL[day]}`, onclick: () => go({ day, i }) }, mark(p.kind), nameOf(p))), h('button.soft', { type: 'button', 'aria-label': `Add to ${FULL[day]}`, onclick: () => go({ day }) }, l.length ? '+' : '+ Add'))))),
    h('p.soft.small', null, 'Tap a session to name it, move it or remove it. A day can hold several.'), err,
    h('div.row.save', null, h('button.solid', { type: 'button', onclick: save }, 'Save'), h('button', { type: 'button', onclick: closeLog }, 'Cancel'))));
  box.scrollTop = y;
}
// ---------- a planned week to a calendar (js/calendar.js)
const weeksAhead = () => Array.from({ length: 4 }, (_, i) => S.addDays(S.monday(today()), 7 * i));
function openCalendar() {
  const weeks = weeksAhead(), { id, minutes, times } = data.profile.calendar || {}, first = weeks.find(w => ahead(data.profile, data.sessions, w, today()).length) || weeks[0];
  draft = { kind: 'calendar', week: S.iso(first), id: id || crypto.getRandomValues(new Uint32Array(2)).join(''), minutes: minutes || MINUTES, times: { ...times } }; showLog();
}
function drawCalendar(d) {
  const box = $('sheet'), planned = ahead(data.profile, data.sessions, S.day(d.week), today()), out = h('p.small', { role: 'status' }), links = [], date = s => S.day(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const events = () => eventsOf(planned, { id: d.id, minutes: +d.minutes, times: d.times }), relink = () => events().forEach((e, i) => { links[i].href = googleLink(e); });
  const keep = () => attempt(() => putProfile({ ...data.profile, calendar: { id: d.id, minutes: +d.minutes > 0 ? +d.minutes : MINUTES, times: d.times } }));
  const rows = planned.map((p, i) => { const slot = slotOf(p); links[i] = h('a.text.small', { target: '_blank', rel: 'noopener', 'aria-label': `Add ${p.name}, ${date(p.date)}, to Google Calendar` }, 'Google');
    return h('li', null, mark(p.kind, true), h('span.grow', null, h('b', null, p.name), h('br'), h('span.soft.small', null, date(p.date))),
      h('input', { type: 'time', 'aria-label': `Time for ${p.name}, ${date(p.date)}`, value: d.times[slot] || '', oninput: e => { if (e.target.value) d.times[slot] = e.target.value; else delete d.times[slot]; relink(); }, onchange: keep }), links[i]); });
  relink();
  box.replaceChildren(h('div', null, h('h2', null, 'Add to calendar'),
    segment('Week', weeksAhead().map((w, i) => [S.iso(w), ['This week', 'Next week'][i] || `From ${w.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`]), d.week, w => { d.week = w; drawLog(); }),
    planned.length ? [h('p.soft.small', null, 'Download the whole week as an iCal file, for Apple Calendar, Outlook and most others. Or tap Google to add one session to Google Calendar. A session without a time lasts all day.'), h('ul.events', { 'aria-label': 'Sessions to add' }, rows), h('div.fields.two-up', null, h('label', null, 'Minutes each', h('input', { type: 'number', min: 1, max: 1440, inputmode: 'numeric', value: d.minutes, oninput: e => { d.minutes = e.target.value; relink(); }, onchange: keep }))),
      h('p.soft.small', null, 'Google Calendar can also import the file, but only on a computer. If you change your week later, your calendar does not follow.')]
      : h('p.soft', null, 'Nothing left to add in this week.'),
    h('div.row.save', null, planned.length > 0 && h('button.solid', { type: 'button', onclick: async () => { out.textContent = await saveFile(`training-week-${d.week}.ics`, icsOf(events(), new Date()), 'text/calendar'); keep(); } }, 'Download iCal file'), h('button', { type: 'button', onclick: closeLog }, 'Close'), out)));
}
let drawn = null;
function drawLog() {
  const box = $('sheet'), y = box.scrollTop, d = draft, act = document.activeElement?.id;
  if (drawn === d && box.querySelector('details')) d.open = box.querySelector('details').open;
  drawn = d;
  if (d.kind === 'weight' || d.kind === 'number') { drawWeight(d); return; }
  if (d.kind === 'workout') { drawWorkout(d); return; }
  if (d.kind === 'week') { drawWeek(d); return; }
  if (d.kind === 'calendar') { drawCalendar(d); return; }
  if (!d.kind) {
    const used = S.kindsIn(data.sessions).map(k => k.kind), order = [...TYPES].sort((a, b) => (a.id === 'other') - (b.id === 'other') || (used.indexOf(a.id) + 1 || 99) - (used.indexOf(b.id) + 1 || 99));
    box.replaceChildren(h('div', null, h('h2', null, 'What did you do?'), typeGrid(order.map(t => [t.id, t.name]), id => { draft = newDraft(id); drawLog(); }), h('div.stack.tight', null, h('span.soft.small', null, 'Or, if you want to follow it'), h('div', null, h('button.lined', { type: 'button', onclick: () => openWeight() }, 'Body weight'), data.profile.goal?.measure === 'number' && [' ', h('button.lined', { type: 'button', onclick: () => openNumber() }, data.profile.goal.name)])), h('div', null, h('button.text', { type: 'button', onclick: closeLog }, 'Close')))); return; }
  const g = data.profile.goal, stepped = d.kind === 'run' && g?.kind === 'pain_free', st = stepped && !d.id ? nextStep(data.sessions, g.minutes, today(), carriedOn(data.profile), startOf(g)).step : null, could = d.id && !d.instead ? standIn(data.profile, data.sessions, d.id, today()) : [];
  const err = h('p.err', { role: 'alert' }), speed = h('p.small', { role: 'status' }, speedLine(d));
  const del = d.id && h('button', { type: 'button', onclick: async e => { if (e.target.dataset.sure) { if (await attempt(() => store.removeSession(d.id))) closeLog(); else err.textContent = 'It was not deleted. Try again.'; } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete'; } } }, 'Delete');
  box.replaceChildren(h('div', null, h('div.row', null, mark(d.kind, false, 18), h('h2', null, `${d.id ? 'Edit' : 'Log'} ${typeOf(d.kind).one}`)),
    h('form', { oninput: () => { speed.textContent = speedLine(d); }, onsubmit: async e => { e.preventDefault(); const b = e.submitter; if (b) b.disabled = true; let id; if (await attempt(async () => { id = await putSession(clean(d)); })) { closeLog(); ui.said = null; if (!d.id) { ui.logged = id; render(); } } else { if (b) b.disabled = false; err.textContent = 'That was not saved. Try again.'; } } },
      h('div.fields', null, field('Date', 'date', { type: 'date', required: true, min: null, step: null, inputmode: null }), timeField()),
      field('Name, if you like', 'title', { ...words, list: 'titles', autocomplete: 'off', placeholder: typeOf(d.kind).eg }), h('datalist', { id: 'titles' }, names(d.kind).map(t => h('option', { value: t }))),
      has(d.kind, 'sets') && [workoutRow(d), setRows(d)],
      routeRow(d), speed,
      stepped && walkRow(d),
      st && h('div', null, h('button.text', { type: 'button', onclick: () => { Object.assign(d, st[2] ? { mode: 'rounds', rounds: st[0], run_min: st[1], walk_min: st[2], time: '' } : { mode: 'steady', time: S.timeText(st[1] * 60) }); drawLog(); } }, `Fill in the plan: ${stepName(st)}`)),
      isOn('felt') && h('div.f', null, 'How did it feel?', segment('How did it feel?', S.FELT, d.felt, f => { d.felt = d.felt === f ? null : f; drawLog(); })),
      d.instead && h('div.row', null, h('span.soft.small', null, `Counted instead of ${nameOf(d.instead)}.`), h('button.text.small', { type: 'button', onclick: () => { delete d.instead; drawLog(); } }, 'Undo')),
      could.length > 0 && h('div.f', null, 'Not in your plan this week. Count it instead of', h('div.row.chips', null, could.map(p => h('button.lined', { type: 'button', onclick: () => { d.instead = { kind: p.kind, day: p.day, ...(p.title && { title: p.title }) }; drawLog(); } }, `${nameOf(p)}, ${DAYS[p.day]}`)))),
      h('details', { open: d.open }, h('summary', null, 'Add details'), h('div.more', null,
        has(d.kind, 'walk') && !stepped && walkRow(d),
        has(d.kind, 'km') && field('Distance, km', 'km'),
        has(d.kind, 'pain') && [painRow('Pain after the run, 0 is none', 'pain'), painRow('Pain the next morning', 'pain_next')],
        h('label', null, 'Note', h('textarea', { id: 'l-note', rows: 2, maxlength: 1000, value: d.note || '', oninput: e => { d.note = e.target.value; } })),
        h('label', null, 'Type', h('select', { id: 'l-kind', onchange: e => { d.kind = e.target.value; drawLog(); } }, TYPES.map(t => h('option', { value: t.id, selected: t.id === d.kind }, t.name)))))),
      err, h('div.row.save', null, h('button.solid', { type: 'submit' }, 'Save'), h('button', { type: 'button', onclick: closeLog }, 'Cancel'), del, !d.id && h('span.soft.small', null, 'Only the date is needed.')))));
  box.scrollTop = y; if (act) $(act)?.focus();
}
// From what was typed to what is stored: numbers as numbers, empty fields left out.
function clean(d) {
  const n = v => v === '' || v == null || !Number.isFinite(+v) ? null : +v, k = d.kind, out = { id: d.id, kind: k, date: d.date, source: d.source || 'app' };
  const put = (key, v) => { if (v != null && v !== '' && v !== 0) out[key] = v; };
  put('title', (d.title || '').trim()); put('note', (d.note || '').trim()); put('felt', d.felt); put('seconds', S.readTime(d.time));
  if (has(k, 'km')) put('km', n(d.km));
  if (has(k, 'route')) put('route', d.route);
  if (has(k, 'walk')) { put('mode', d.mode); if (d.mode === 'rounds') for (const f of ['rounds', 'run_min', 'walk_min']) put(f, n(d[f])); }
  if (has(k, 'pain')) for (const f of ['pain', 'pain_next']) if (d[f] != null) out[f] = d[f];
  if (d.instead && d.instead.kind !== k) out.instead = d.instead;
  if (has(k, 'sets')) { // a set needs reps or a weight; a planned exercise needs a set
    const ex = d.exercises.map(e => ({ plan: e.plan, name: e.name.trim(), sets: e.sets.filter(s => n(s.reps) || n(s.kg)).map(s => ({ reps: n(s.reps) || 0, kg: n(s.kg) || 0 })) })).filter(e => e.sets.length || e.name && !e.plan).map(e => ({ name: e.name || 'Exercise', sets: e.sets }));
    if (ex.length) out.exercises = ex;
  }
  return out;
}

// ---------- the route map (the sums are in js/route.js)
// The claude.ai page cannot load map images, so there the app leaves the map out. A saved route is still kept and drawn.
const canTrace = () => store.kind !== 'claude' && isOn('route');
const svg = (n, p, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', n); for (const k in p) e.setAttribute(k, p[k]); e.append(...kids); return e; };
const kmText = km => `${km.toLocaleString('en-GB', { maximumFractionDigits: 2 })} km`;
const speedLine = d => { const s = clean(d), p = S.paceText(s); return p ? `${kmText(s.km)} in ${S.clock(S.runSeconds(s))}: ${p}` : ''; };
function routeRow(d) {
  if (!has(d.kind, 'route')) return null;
  const points = R.readRoute(d.route), some = points.length > 1; if (!some && !canTrace()) return null;
  return h('div.row.route', null, some && svg('svg', { viewBox: '0 0 72 56', class: d.kind === 'run' ? 'run' : '', role: 'img', 'aria-label': 'The shape of your route' }, svg('polyline', { points: R.outline(points, 72, 56).join(' ') })),
    canTrace() && h('button.lined', { type: 'button', id: 'l-route', onclick: () => openRoute(d) }, some ? 'Change route' : 'Trace route on a map'),
    some && h('button', { type: 'button', onclick: () => { d.route = ''; drawLog(); } }, 'Remove route'));
}
function openRoute(d) {
  const box = $('sheet'), y = box.scrollTop, more = box.querySelector('details'), was = { time: d.time }; if (more) d.open = more.open;
  let points = R.readRoute(d.route); const steps = [], last = S.newestFirst(data.sessions).find(s => s.route), km = () => R.twoDecimals(R.lengthOf(points));
  const total = h('span.big'), speed = h('span.soft'), status = h('p.soft.small', { role: 'status' });
  const set = next => { steps.push(points); points = next; show(); };
  const undo = () => { if (steps.length) { points = steps.pop(); show(); } };
  const tool = (name, act) => h('button.lined', { type: 'button', onclick: act }, name);
  const acts = [tool('Undo', undo), tool('Back to start', () => set(R.backToStart(points))), tool('Same way back', () => set(R.sameWayBack(points)))];
  const use = h('button.solid', { type: 'button', onclick: () => done(true) }, 'Use route');
  const map = routeMap({ kind: d.kind, points: () => points, set, undo, failed: () => { status.textContent = 'Parts of the map did not load. Check your connection.'; } });
  const find = navigator.geolocation && tool('Find me', () => { status.textContent = 'Looking for where you are.'; navigator.geolocation.getCurrentPosition(p => { status.textContent = ''; map.show([[p.coords.latitude, p.coords.longitude]]); }, () => { status.textContent = 'Your place was not found. Zoom in on the map instead.'; }, { timeout: 10000 }); });
  function done(keep) { if (keep) { d.route = R.writeRoute(points); d.km = km(); d.open = true; } else Object.assign(d, was); drawLog(); box.scrollTop = y; $('l-route')?.focus(); }
  function pace() { speed.textContent = S.paceText(clean({ ...d, km: km() })) || (points.length > 1 ? 'Add the time to see your pace' : ''); }
  function show() { total.textContent = kmText(km()); acts[0].disabled = !steps.length; acts[1].disabled = points.length < 3 || String(points[0]) === String(points.at(-1)); acts[2].disabled = points.length < 2; use.disabled = !km(); pace(); map.draw(); }
  box.replaceChildren(h('div', { oninput: pace }, h('div.stack.tight', null, h('h2', null, 'Trace your route'), h('p.soft.small', null, 'Tap along the way to add points. Drag a point to move it.')),
    h('div.ends.sums', null, h('div', null, total, h('br'), speed), timeField()),
    map.el, status, h('div.row.chips', null, acts, find),
    h('p.soft.small', null, 'The map comes from OpenStreetMap, which can see the area you look at. Your route is saved only in your log.'),
    h('div.row.save', null, use, h('button', { type: 'button', onclick: () => done(false) }, 'Cancel'))));
  box.scrollTop = 0; map.show(points.length ? points : R.readRoute(last?.route)); show();
}
// The map: drag to move it, pinch, scroll or use the buttons to zoom, tap to add a point, drag a point to move it.
// With a keyboard: arrows, + and -, Enter for a point in the middle, Backspace to undo.
function routeMap({ kind, points, set, undo, failed }) {
  const NEAR = 18, SLOP = 6, images = new Map(), fingers = new Map(), ground = h('div.ground'), over = svg('svg', { 'aria-hidden': 'true' });
  let view = R.fit([], 1, 1), held = null, moved = false, tapping = false, tidy = () => {};
  const zoom = by => { const r = el.getBoundingClientRect(); view = R.zoomAt(view, r.width, r.height, by > 0 ? Math.floor(view.z + by + .01) - view.z : Math.ceil(view.z + by - .01) - view.z); draw(); };
  const el = h('div.map' + (kind === 'run' ? '.run' : ''), { tabindex: 0, role: 'application', 'aria-label': 'Map. Arrow keys move it, plus and minus zoom, Enter adds a point in the middle, Backspace takes the last step back.' }, ground, over, h('i.aim', { 'aria-hidden': 'true' }),
    h('div.zoom', null, h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoom(1) }, '+'), h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoom(-1) }, '\u2212')), h('a.credit', { href: R.MAP.link, target: '_blank', rel: 'noopener' }, R.MAP.credit));
  const box = () => [el.clientWidth, el.clientHeight], on = p => R.toScreen(view, ...box(), p), at = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const near = ([x, y]) => { let best = -1, far = NEAR; points().forEach((p, i) => { const [a, b] = on(p), n = Math.hypot(a - x, b - y); if (n < far) { far = n; best = i; } }); return best; };

  // The points, with the one being dragged where the finger is.
  const withHeld = () => held?.point ? points().map((p, i) => i === held.i ? held.point : p) : points();

  function drawImages() {
    const want = new Map(R.tiles(view, ...box()).map(t => [`${t.z}/${t.x}/${t.y}`, t]));
    for (const [id, t] of want) if (!images.has(id)) { const img = h('img', { alt: '', draggable: 'false' }), end = ok => { t.done = true; if (!ok) { img.remove(); failed(); } tidy(); }; images.set(id, { t, img }); img.onload = () => end(true); img.onerror = () => end(false); img.src = t.url; ground.append(img); }
    // The old images stay until the new ones are there, so the map does not blink.
    tidy = () => { if ([...want.keys()].every(id => !images.has(id) || images.get(id).t.done)) for (const [id, { img }] of images) if (!want.has(id)) { img.remove(); images.delete(id); } };
    tidy();
    for (const { t, img } of images.values()) { const p = R.place(view, ...box(), t); img.style.cssText = `width:${p.size + .5}px;height:${p.size + .5}px;transform:translate(${p.left}px,${p.top}px)`; }
  }
  function draw() {
    if (!el.clientWidth) return;
    drawImages();
    const list = withHeld().map(on), line = list.map(p => p.map(n => n.toFixed(1))).join(' '), dot = ([cx, cy], c, r) => svg('circle', { cx, cy, r, class: c });
    over.replaceChildren(svg('polyline', { points: line, class: 'edge' }), svg('polyline', { points: line }), ...list.slice(1, -1).map(p => dot(p, '', 4)), ...(list.length > 1 ? [dot(list.at(-1), 'end', 7)] : []), ...(list.length ? [dot(list[0], 'start', 7)] : []));
  }
  el.onpointerdown = e => {
    if (e.target.closest('button,a') || e.button) return;
    el.setPointerCapture(e.pointerId); fingers.set(e.pointerId, at(e));
    if (fingers.size === 1) { moved = false; tapping = true; const i = near(at(e)); held = { i, from: at(e) }; } else tapping = false;
  };
  el.onpointermove = e => {
    const old = fingers.get(e.pointerId), now = at(e); if (!old) return;
    if (fingers.size === 1) {
      if (!moved && Math.hypot(now[0] - held.from[0], now[1] - held.from[1]) < SLOP) return;
      const from = moved ? old : held.from; moved = true;
      if (held.i >= 0 && tapping) held.point = R.toPoint(view, ...box(), ...now); else view = R.move(view, now[0] - from[0], now[1] - from[1]);
    } else if (fingers.size === 2) {
      const other = [...fingers].find(([id]) => id !== e.pointerId)[1], mid = p => [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2], span = p => Math.max(1, Math.hypot(p[0] - other[0], p[1] - other[1])), a = mid(old), b = mid(now);
      view = R.zoomAt(R.move(view, b[0] - a[0], b[1] - a[1]), ...box(), Math.log2(span(now) / span(old)), ...b); held.point = null; moved = true;
    }
    fingers.set(e.pointerId, now);
    draw();
  };
  el.onpointerup = e => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    if (tapping && !moved) set([...points(), held.i === 0 && points().length > 2 ? points()[0] : R.toPoint(view, ...box(), ...at(e))]); // a tap on the first point closes the loop
    else if (tapping && held.point) { const next = withHeld(); held = null; set(next); }
  };
  el.onpointercancel = e => { fingers.delete(e.pointerId); tapping = false; if (held) held.point = null; draw(); };
  el.addEventListener('wheel', e => { e.preventDefault(); view = R.zoomAt(view, ...box(), Math.max(-.5, Math.min(.5, -e.deltaY * (e.deltaMode ? 20 : 1) / 300)), ...at(e)); draw(); }, { passive: false });
  el.onkeydown = e => {
    if (e.target !== el) return;
    const [dx, dy] = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key] || [];
    if (dx != null) { view = R.move(view, dx, dy); draw(); } else if (e.key === '+' || e.key === '=') zoom(1); else if (e.key === '-') zoom(-1);
    else if (e.key === 'Enter') set([...points(), R.toPoint(view, ...box(), ...box().map(n => n / 2))]); else if (e.key === 'Backspace') undo(); else return;
    e.preventDefault();
  };
  new ResizeObserver(draw).observe(el);
  return { el, draw, show(list) { view = R.fit(list, ...box()); draw(); } };
}

// ---------- page
const notice = t => { $('notice').textContent = t; $('notice').hidden = !t; };
function render(keep) {
  if (!data) return;
  const v = views[location.hash.slice(1)] ? location.hash.slice(1) : 'today', act = document.activeElement?.id, y = scrollY;
  for (const a of $('nav').children) a.hash === '#' + v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const left = Object.fromEntries([...document.querySelectorAll('.year')].map(e => [e.dataset.y, e.scrollLeft]));
  $('view').replaceChildren(...views[v]().flat().filter(Boolean));
  for (const e of document.querySelectorAll('.year')) e.scrollLeft = left[e.dataset.y] ?? (e.dataset.y === String(today().getFullYear()) ? S.monday(today()).getMonth() / 12 * e.scrollWidth - e.clientWidth / 2 : 0);
  if (act) $(act)?.focus(); if (keep !== false) scrollTo(0, y);
}
addEventListener('hashchange', () => { ui.day = null; ui.logged = null; if (!keepSaid) ui.said = null; keepSaid = false; if (location.hash !== '#today') { ui.card = null; } ui.finish = false; pick = location.hash === '#goal' ? pick : null; render(false); scrollTo(0, 0); });
addEventListener('claude:export', e => { if (data) e.detail.setRows('#list', S.newestFirst(data.sessions).map(s => { const d = S.describe(s); return { Date: s.date, Type: typeOf(s.kind).name, Name: d.title, Details: d.detail, Amount: d.value, Felt: S.FELT.find(f => f[0] === s.felt)?.[1] || '', Pain: s.pain ?? '', Note: s.note || '' }; })); });
$('log').onclick = () => openLog();
$('sheet').addEventListener('cancel', () => { draft = null; });
let lastDay = S.iso(today()); setInterval(() => { if (S.iso(today()) !== lastDay && !draft && !pick) { lastDay = S.iso(today()); render(); } }, 60000);

async function start(saved) {
  store = await getStore();
  if (!store) { $('view').replaceChildren(h('div.head', null, h('h1', null, 'Sign in to keep a log'), h('p.soft', null, 'Fit 3 saves your training under your own account, so it needs you to be signed in and allowed to use this page.'))); return; }
  let restored = false;
  store.open(d => {
    take(d); $('log').disabled = d.fresh === false;
    if (!restored && d.fresh !== false) { restored = true; if (saved?.pick) pick = saved.pick; if (saved?.draft?.kind) { draft = ['weight', 'number', 'workout', 'week', 'calendar'].includes(saved.draft.kind) ? saved.draft : { ...blank(saved.draft.kind), ...saved.draft }; drawLog(); $('sheet').showModal(); } }
    if (!(pick && document.activeElement?.id?.startsWith('g-'))) render();
  }, notice);
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ draft, pick }));
hot?.ready ? hot.ready(start) : start(hot?.data);
