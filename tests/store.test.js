import { test, describe as group, beforeEach, afterEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { getStore } from '../js/store.js';

// Stand-ins for the browser. Only what store.js uses.
const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
const old = ['window', 'localStorage'].map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
after(() => { for (const [n, d] of old) if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; });

function fakeStorage() { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); } }; }

// A small copy of the claude.ai page's database: documents by path, and snapshots after every change.
function fakeDb({ cached = false } = {}) {
  const docs = new Map(), watch = new Set(), snap = d => ({ ...d, metadata: { fromCache: cached } });
  const tell = () => { for (const w of watch) w(); };
  const doc = path => ({
    set: async v => { docs.set(path, structuredClone(v)); tell(); }, delete: async () => { docs.delete(path); tell(); },
    onSnapshot(next, fail) { const w = () => next(snap({ exists: docs.has(path), data: () => docs.get(path) })); w.fail = fail; watch.add(w); w(); },
  });
  return { docs, doc, live() { cached = false; tell(); }, fail() { for (const w of watch) w.fail(new Error('gone')); },
    collection: path => ({ doc: id => doc(`${path}/${id}`),
      onSnapshot(next, fail) { const w = () => next(snap({ docs: [...docs].filter(([p]) => p.startsWith(path + '/')).map(([p, v]) => ({ id: p.slice(path.length + 1), data: () => v })) })); w.fail = fail; watch.add(w); w(); } }) };
}
const claude = (db, id) => ({ claude: { use: async what => what === 'db' ? db : id === null ? null : { id: async () => id } } });
const opened = store => { const seen = { data: null, status: [] }; store.open(d => { seen.data = d; }, (...s) => seen.status.push(s)); return seen; };

beforeEach(() => { put('window', {}); put('localStorage', fakeStorage()); });

// Both stores have to behave the same.
for (const [name, setup] of [['this browser', () => {}], ['the claude.ai page', () => put('window', claude(fakeDb(), 'user-1'))]]) group(`saving in ${name}`, () => {
  beforeEach(setup);

  test('starts empty', async () => { const { data } = opened(await getStore()); assert.deepEqual([data.profile, data.sessions], [{}, []]); });

  test('adds, changes and removes a session, and tells the app each time', async () => {
    const store = await getStore(), seen = opened(store);
    const a = await store.putSession({ date: '2026-03-01', kind: 'yoga' }), b = await store.putSession({ date: '2026-03-02', kind: 'run', km: 5 });
    assert.ok(a && b && a !== b); assert.equal(seen.data.sessions.length, 2);
    assert.equal(await store.putSession({ id: b, date: '2026-03-02', kind: 'run' }), b);
    assert.deepEqual(seen.data.sessions.find(s => s.id === b), { id: b, date: '2026-03-02', kind: 'run' }, 'replaced, so removed fields are gone');
    await store.removeSession(a); assert.deepEqual(seen.data.sessions.map(s => s.id), [b]);
  });

  test('replaces the whole profile and leaves the sessions alone', async () => {
    const store = await getStore(), seen = opened(store); await store.putSession({ date: '2026-03-01', kind: 'yoga' });
    await store.putProfile({ weights: { '2026-03-01': 70 }, week: { days: {} } }); await store.putProfile({ settings: { felt: false } });
    assert.deepEqual(seen.data.profile, { settings: { felt: false } }); assert.equal(seen.data.sessions.length, 1);
  });

  test('is still there after a reload', async () => {
    const store = await getStore(); opened(store); const id = await store.putSession({ date: '2026-03-01', kind: 'gym', exercises: [{ name: 'Squat', sets: [{ reps: 5, kg: 60 }] }] }); await store.putProfile({ week: { days: {} } });
    const { data } = opened(await getStore());
    assert.deepEqual([data.profile, data.sessions], [{ week: { days: {} } }, [{ id, date: '2026-03-01', kind: 'gym', exercises: [{ name: 'Squat', sets: [{ reps: 5, kg: 60 }] }] }]]);
  });
});

group('this browser', () => {
  test('uses the key fit3', async () => { const store = await getStore(); opened(store); await store.putProfile({ a: 1 }); assert.equal(store.kind, 'browser'); assert.deepEqual(JSON.parse(localStorage.getItem('fit3')), { profile: { a: 1 }, sessions: [] }); });
  test('opens with an empty log when the saved one cannot be read', async () => { localStorage.setItem('fit3', '{broken'); assert.deepEqual(opened(await getStore()).data, { profile: {}, sessions: [] }); });
  test('fills in what an older log is missing', async () => { localStorage.setItem('fit3', '{"sessions":[{"id":"a"}]}'); assert.deepEqual(opened(await getStore()).data, { profile: {}, sessions: [{ id: 'a' }] }); });
  test('a full disk fails the save and keeps the log as it was', async () => {
    const store = await getStore(), seen = opened(store); await store.putProfile({ a: 1 }); localStorage.setItem = () => { throw new Error('full'); };
    await assert.rejects(store.putProfile({ a: 2 })); assert.deepEqual(seen.data.profile, { a: 1 });
  });
});

group('the claude.ai page', () => {
  test('keeps each person under their own path', async () => {
    const db = fakeDb(); put('window', claude(db, 'user-1')); const one = await getStore(); opened(one); await one.putProfile({ a: 1 }); const id = await one.putSession({ date: '2026-03-01', kind: 'run' });
    assert.equal(one.kind, 'claude'); assert.deepEqual([...db.docs.keys()], ['data/users/user-1/profile', `data/users/user-1/app/sessions/${id}`]);
    put('window', claude(db, 'user-2')); const { data } = opened(await getStore()); assert.deepEqual([data.profile, data.sessions], [{}, []]);
  });
  test('there is no store without a user or a database', async () => { put('window', claude(fakeDb(), null)); assert.equal(await getStore(), null); put('window', claude(null, 'user-1')); assert.equal(await getStore(), null); });

  group('when it is slow or gone', () => {
    beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
    afterEach(() => mock.timers.reset());
    test('says so after ten seconds with only an old copy, and stops saying it once it is back', async () => {
      const db = fakeDb({ cached: true }); put('window', claude(db, 'user-1')); const seen = opened(await getStore());
      assert.equal(seen.data.fresh, false); mock.timers.tick(9999); assert.equal(seen.status.length, 0); mock.timers.tick(1); assert.match(seen.status.at(-1)[0], /cannot be reached/);
      db.live(); assert.equal(seen.data.fresh, true); assert.deepEqual(seen.status.at(-1), ['']);
    });
    test('asks for a reload when it is lost', async () => {
      const db = fakeDb(); put('window', claude(db, 'user-1')); const seen = opened(await getStore()); db.fail();
      assert.match(seen.status.at(-1)[0], /Reload/); assert.equal(seen.status.at(-1)[1], true);
    });
  });
});
