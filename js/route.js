// A route traced on a map: its points, its length, and where things sit on the map.
// No page code here. The map itself is drawn in js/app.js.
//   A point is [latitude, longitude]. A session keeps its route as text, "55.1,12.2 55.3,12.4", which every store can hold.
//   A view is {x, y, z}: the middle of the map, from 0 to 1 across the whole world, and the zoom.

// Where the map images come from. To use another map, change the address, the credit and the closest zoom it has.
export const MAP = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', credit: '\u00a9 OpenStreetMap', link: 'https://www.openstreetmap.org/copyright', max: 19 };
const TILE = 256, MIN = 1, clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

const short = n => String(+n.toFixed(5)); // about a metre
export const writeRoute = points => points.map(p => p.map(short).join(',')).join(' ');
export const readRoute = text => String(text || '').split(' ').map(p => p.split(',').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);

// The length in km, in straight lines from point to point.
export function lengthOf(points) {
  const rad = Math.PI / 180; let km = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1], [c, d] = points[i];
    const s = Math.sin((c - a) * rad / 2) ** 2 + Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2;
    km += 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  return km;
}
export const twoDecimals = km => Math.round(km * 100) / 100;
export const backToStart = points => [...points, points[0]];
export const sameWayBack = points => [...points, ...points.slice(0, -1).reverse()];

// Between points and the flat map, which goes from 0 to 1 both ways.
export function flat([lat, lng]) { const s = Math.sin(clamp(lat, -85, 85) * Math.PI / 180); return [lng / 360 + .5, .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; }
export function round([x, y]) { return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI, (x - Math.floor(x)) * 360 - 180]; }

const size = z => TILE * 2 ** z; // how many pixels wide the world is
export const toScreen = (v, w, h, p) => { const [x, y] = flat(p), dx = x - v.x; return [(dx - Math.round(dx)) * size(v.z) + w / 2, (y - v.y) * size(v.z) + h / 2]; };
export const toPoint = (v, w, h, x, y) => round([v.x + (x - w / 2) / size(v.z), clamp(v.y + (y - h / 2) / size(v.z), 0, 1)]);
export const move = (v, dx, dy) => { const x = v.x - dx / size(v.z); return { ...v, x: x - Math.floor(x), y: clamp(v.y - dy / size(v.z), 0, 1) }; };
// Zoom while the place at (x, y) stays where it is.
export function zoomAt(v, w, h, by, x = w / 2, y = h / 2) {
  const z = clamp(v.z + by, MIN, MAP.max), dx = x - w / 2, dy = y - h / 2;
  return move({ ...move(v, -dx, -dy), z }, dx, dy);
}
// The view that shows all points.
export function fit(points, w, h, pad = 40) {
  if (!points.length) return { x: .5, y: .4, z: MIN };
  const start = flat(points[0]), all = points.map(flat).map(([x, y]) => [start[0] + (x - start[0]) - Math.round(x - start[0]), y]), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], x = (l + r) / 2;
  const z = Math.log2(Math.min(Math.max(1, w - 2 * pad) / (r - l || 1e-9), Math.max(1, h - 2 * pad) / (b - t || 1e-9)) / TILE);
  return { x: x - Math.floor(x), y: (t + b) / 2, z: clamp(z, MIN, 16) };
}
// The map images a view needs, and where a given image goes.
export function tiles(v, w, h) {
  const z = clamp(Math.round(v.z), 0, MAP.max), n = 2 ** z, s = size(v.z) / n, list = [];
  const x0 = Math.floor(v.x * n - w / 2 / s), x1 = Math.floor(v.x * n + w / 2 / s), y0 = Math.max(0, Math.floor(v.y * n - h / 2 / s)), y1 = Math.min(n - 1, Math.floor(v.y * n + h / 2 / s));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) list.push({ x, y, z, url: MAP.url.replace('{z}', z).replace('{x}', (x % n + n) % n).replace('{y}', y) });
  return list;
}
export function place(v, w, h, t) { const n = 2 ** t.z, s = size(v.z) / n; return { left: (t.x - v.x * n) * s + w / 2, top: (t.y - v.y * n) * s + h / 2, size: s }; }

// The route as a small drawing without a map: points for an SVG line in a w by h box.
export function outline(points, w, h, pad = 4) { const v = fit(points, w, h, pad); return points.map(p => toScreen(v, w, h, p).map(n => +n.toFixed(1))); }
