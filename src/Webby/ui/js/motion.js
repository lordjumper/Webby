// What an animation comes down to: paths become plain movement, and one animation can be shared out over the things inside a box.
import { easer } from './curves.js';
import { round } from './util.js';

export const PATH = '--path';
const STEPS = 24, tables = new WeakMap();
const curve = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
// the path as many short lines, with how far along each one starts
export function table(path) {
  const key = JSON.stringify([path.pts, path.closed]), had = tables.get(path); if (had?.key === key) return had;
  const P = path.pts, n = P.length, at = (i) => (path.closed ? P[(i + n) % n] : P[Math.min(n - 1, Math.max(0, i))]), line = [[...P[0], 0, 0]];
  for (let i = 0; i < (path.closed ? n : n - 1); i++) for (let j = 1; j <= STEPS; j++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], x = curve(a[0], b[0], c[0], d[0], j / STEPS), y = curve(a[1], b[1], c[1], d[1], j / STEPS), last = line.at(-1);
    line.push([x, y, last[2] + Math.hypot(x - last[0], y - last[1]), i]);
  }
  const t = { key, line, length: line.at(-1)[2] }; tables.set(path, t); return t;
}
// where something is when it's this far along (0 to 1): x, y and the way it's heading
export function pointAt(path, k) {
  const { line, length } = table(path); if (line.length < 2 || !length) return [...path.pts[0], 0];
  const d = (path.closed ? (k === 1 ? 1 : ((k % 1) + 1) % 1) : k) * length; let lo = 0, hi = line.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m][2] <= d) lo = m; else hi = m; }
  const a = line[lo], b = line[hi], part = (d - a[2]) / (b[2] - a[2] || 1);
  return [a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI];
}
const along = (v) => (parseFloat(v) || 0) / 100;
// the keyframes a browser can play, as [property, keys]
export function tracksOf(a) {
  const out = [], on = a.path?.pts?.length > 1 && a.tracks[PATH]?.length;
  for (const [p, keys] of Object.entries(a.tracks)) {
    if (!keys.length || (p === 'translate' && on)) continue;
    if (p !== PATH) { out.push([p, [...keys].sort((x, y) => x.t - y.t)]); continue; }
    if (!on) continue;
    const l = [...keys].sort((x, y) => x.t - y.t), at = [[l[0].t, along(l[0].v)]];
    for (let i = 0; i < l.length - 1; i++) {
      const f = easer(l[i].e, a.ease), dt = l[i + 1].t - l[i].t, v0 = along(l[i].v), v1 = along(l[i + 1].v), n = v0 === v1 ? 1 : Math.max(12, Math.min(60, Math.round(dt / 33)));
      if ((l[i].e || a.ease) === 'hold') { at.push([l[i + 1].t - 1, v0], [l[i + 1].t, v1]); continue; }
      for (let j = 1; j <= n; j++) at.push([l[i].t + (dt * j) / n, v0 + (v1 - v0) * f(j / n)]);
    }
    const pts = at.map(([t, k]) => [t, ...pointAt(a.path, k)]), key = (t, v) => ({ t: round(t, 1), v, e: 'linear' });
    out.push(['translate', pts.map(([t, x, y]) => key(t, `${round(x, 1)}px ${round(y, 1)}px`))]);
    if (a.path.turn && !a.tracks.rotate) { let last = null; out.push(['rotate', pts.map(([t, , , d]) => { if (last !== null) d += Math.round((last - d) / 360) * 360; last = d; return key(t, `${round(d, 1)}deg`); })]); }
  }
  return out;
}

// ---- one after another
export const inside = (n) => (n.children || []).filter((c) => !c.hidden);
// whose turn it is, for the i-th of n
export function turn(i, n, from) {
  if (from === 'last') return n - 1 - i; if (from === 'center') return Math.floor(Math.abs(i - (n - 1) / 2));
  if (from === 'random') { const hash = (k) => ((k + 1) * 2654435761) >>> 0; return Array.from({ length: n }, (_, k) => k).sort((a, b) => hash(a) - hash(b)).indexOf(i); }
  return i;
}
export const targets = (n, a) => (a.each ? inside(n).map((c, i, l) => [c, turn(i, l.length, a.from) * a.each]) : [[n, 0]]);
// how long it takes until the last one is done
export const lengthOf = (n, a) => a.duration + (a.each ? Math.max(0, ...targets(n, a).map((x) => x[1])) : 0);

// ---- ready-made paths, starting where the thing already is
const ring = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2).map((v) => Math.round(v)));
export const PATHS = {
  arc: ['Arc', { pts: [[0, 0], [160, -110], [320, 0]] }],
  wave: ['Wave', { pts: [[0, 0], [90, -60], [180, 0], [270, 60], [360, 0]] }],
  circle: ['Circle', { closed: true, pts: ring(8, (a) => [120 * Math.sin(a), 120 - 120 * Math.cos(a)]) }],
  eight: ['Figure 8', { closed: true, pts: ring(12, (a) => [170 * Math.sin(a), 80 * Math.sin(2 * a)]) }],
};
// fewer points, same shape
export function simplify(pts, tol) {
  if (pts.length < 3) return pts; const [a, b] = [pts[0], pts.at(-1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], d = L ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / L : Math.hypot(p[0] - a[0], p[1] - a[1]); if (d > far) { far = d; at = i; } }
  return far > tol ? [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)] : [a, b];
}
