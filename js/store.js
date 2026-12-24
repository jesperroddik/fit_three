// Where the training log is saved. The rest of the app only knows these calls:
//   open(onChange, onStatus)  onChange({profile, sessions}) now and after every change
//   putSession(s), gives back its id / removeSession(id) / putProfile(p)
// To move to another backend (SQLite, Postgres, files), write one more store with the same calls.

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// In this browser only: used when the app runs outside claude.ai.
function localStore() {
  const KEY = 'fit3';
  let data = { profile: {}, sessions: [] }, tell = () => {};
  const save = next => { localStorage.setItem(KEY, JSON.stringify(next)); data = next; tell(data); };
  return {
    kind: 'browser',
    open(onChange) { tell = onChange; try { data = { ...data, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {} tell(data); },
    async putSession(s) { s = { ...s, id: s.id || newId() }; save({ ...data, sessions: [...data.sessions.filter(x => x.id !== s.id), s] }); return s.id; },
    async removeSession(id) { save({ ...data, sessions: data.sessions.filter(x => x.id !== id) }); },
    async putProfile(profile) { save({ ...data, profile }); },
  };
}

// The database of the claude.ai page. Everything sits under the viewer's own
// private path, so several people can use one page without seeing each other's log.
function claudeStore(db, uid) {
  const base = `data/users/${uid}`;
  const profileDoc = db.doc(`${base}/profile`), sessions = db.collection(`${base}/app/sessions`);
  return {
    kind: 'claude',
    open(onChange, onStatus) {
      let p, s, pFresh = false, sFresh = false;
      const timer = setTimeout(() => onStatus('The log cannot be reached right now. What you see may be out of date.'), 10000);
      const push = () => {
        if (pFresh && sFresh) { clearTimeout(timer); onStatus(''); }
        if (p && s) onChange({ profile: p, sessions: s, fresh: pFresh && sFresh });
      };
      const fail = () => { clearTimeout(timer); onStatus('The log is not available any more. Reload the page to try again.', true); };
      profileDoc.onSnapshot(d => { p = d.exists ? d.data() : {}; pFresh = !d.metadata.fromCache; push(); }, fail);
      sessions.onSnapshot(q => { s = q.docs.map(d => ({ ...d.data(), id: d.id })); sFresh = !q.metadata.fromCache; push(); }, fail);
    },
    async putSession({ id = newId(), ...s }) { await sessions.doc(id).set(s); return id; },
    async removeSession(id) { await sessions.doc(id).delete(); },
    async putProfile(p) { await profileDoc.set(p); },
  };
}

export async function getStore() {
  if (!window.claude?.use) return localStore();
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  const uid = db && user ? await user.id() : null;
  return uid ? claudeStore(db, uid) : null;
}
