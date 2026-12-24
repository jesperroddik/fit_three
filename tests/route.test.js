import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/route.js';
import { paceText } from '../js/stats.js';

// Made-up points in the open sea.
const a = [0, 0], b = [0, .01], c = [.01, .01], near = (x, y, by = 1e-6) => assert.ok(Math.abs(x - y) <= by, `${x} is not ${y}`);

test('length: none, one point, and known distances', () => {
  assert.equal(R.lengthOf([]), 0); assert.equal(R.lengthOf([a]), 0);
  near(R.lengthOf([[0, 0], [1, 0]]), 111.195, .001);
  near(R.lengthOf([[60, 0], [60, 1]]), 55.6, .01); // half as wide this far north
  near(R.lengthOf([a, b, c]), 2 * 1.11195, .0001);
  near(R.lengthOf([[0, 179.995], [0, -179.995]]), 1.11195, .0001); // across the date line
});
test('ways home', () => {
  near(R.lengthOf(R.sameWayBack([a, b, c])), 2 * R.lengthOf([a, b, c]));
  assert.deepEqual(R.sameWayBack([a, b, c]), [a, b, c, b, a]);
  assert.deepEqual(R.backToStart([a, b, c]).at(-1), a);
});
test('a route is saved as text and read back; bad text gives no points', () => {
  assert.equal(R.writeRoute([[1.1234567, -2], a]), '1.12346,-2 0,0');
  assert.deepEqual(R.readRoute('1.12346,-2 0,0'), [[1.12346, -2], [0, 0]]);
  for (const t of [undefined, null, '', 'x', '1', '1,2,3', '95,0']) assert.deepEqual(R.readRoute(t), []);
});
test('screen and back again', () => {
  const v = R.fit([a, b, c], 400, 300);
  for (const p of [a, b, c]) { const [x, y] = R.toScreen(v, 400, 300, p); assert.ok(x >= 39 && x <= 361 && y >= 39 && y <= 261); const q = R.toPoint(v, 400, 300, x, y); near(q[0], p[0]); near(q[1], p[1]); }
});
test('zoom keeps the place under the finger, within the limits', () => {
  const v = R.fit([a, b], 400, 300), p = R.toPoint(v, 400, 300, 50, 60), [x, y] = R.toScreen(R.zoomAt(v, 400, 300, 1.5, 50, 60), 400, 300, p);
  near(x, 50, 1e-3); near(y, 60, 1e-3);
  assert.equal(R.zoomAt(v, 400, 300, 99).z, R.MAP.max);
});
test('map images cover the view and stay inside the world', () => {
  const v = R.fit([[0, 179.99], [0, -179.99]], 400, 300), list = R.tiles(v, 400, 300), at = list.map(t => R.place(v, 400, 300, t));
  assert.ok(Math.min(...at.map(t => t.left)) <= 0 && Math.max(...at.map(t => t.left + t.size)) >= 400);
  assert.ok(Math.min(...at.map(t => t.top)) <= 0 && Math.max(...at.map(t => t.top + t.size)) >= 300);
  for (const t of list) { const [z, x, y] = t.url.match(/\d+/g).map(Number); assert.ok(x >= 0 && x < 2 ** z && y >= 0 && y < 2 ** z); }
  assert.ok(R.tiles(R.fit([], 400, 300), 400, 300).length);
});
test('pace needs both distance and time', () => {
  assert.equal(paceText({ kind: 'run', km: 5, seconds: 1500 }), '5:00 per km');
  assert.equal(paceText({ kind: 'bike', km: 30, seconds: 3600 }), '30 km/h');
  assert.equal(paceText({ kind: 'run', km: 5 }), ''); assert.equal(paceText({ kind: 'bike', seconds: 60 }), ''); assert.equal(paceText({ kind: 'run' }), '');
});
