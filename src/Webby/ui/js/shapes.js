// Shapes made by cutting a box. Each is a list of points, so it scales with the element.
const r1 = (v) => Math.round(v * 10) / 10;
// softens corners: each one becomes a short curve
function soften(pts, amount) {
  if (!amount) return pts;
  return pts.flatMap((b, i) => {
    const a = pts.at(i - 1), c = pts[(i + 1) % pts.length], to = (q) => { const d = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, k = Math.min(0.5, amount / d); return [b[0] + (q[0] - b[0]) * k, b[1] + (q[1] - b[1]) * k]; }, s = to(a), e = to(c);
    return [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [0, 1].map((j) => (1 - t) ** 2 * s[j] + 2 * t * (1 - t) * b[j] + t * t * e[j]));
  });
}
// stretches the points to fill the box
function fill(pts) {
  const [x, y] = [0, 1].map((j) => { const l = pts.map((p) => p[j]), a = Math.min(...l), b = Math.max(...l); return [a, b - a || 1]; });
  return pts.map((p) => [((p[0] - x[0]) / x[1]) * 100, ((p[1] - y[0]) / y[1]) * 100]);
}
const cut = (pts) => ({ 'clip-path': `polygon(${pts.map((p) => `${r1(p[0])}% ${r1(p[1])}%`).join(', ')})` });
const spin = (n, f) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, d = f(i, a); return [50 + Math.cos(a) * d, 50 + Math.sin(a) * d]; });
const round = ['round', 'Soft corners', 0, 40, 1, '%'];
const poly = (label, pts, extra = []) => ({ label, opts: [...extra, round], css: (o) => cut(soften(fill(typeof pts === 'function' ? pts(o) : pts), o.round)), start: { round: 0 } });
const curve = (label, pts) => ({ label, opts: [], css: () => cut(fill(pts)) });
const many = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));

export const SHAPES = {
  square: { label: 'Square', opts: [], css: () => ({}) },
  rounded: { label: 'Rounded', opts: [['radius', 'Roundness', 0, 200, 1, 'px']], start: { radius: 24 }, css: (o) => ({ 'border-radius': `${o.radius}px` }) },
  circle: { label: 'Circle', opts: [], css: () => ({ 'border-radius': '50%' }) },
  pill: { label: 'Pill', opts: [], css: () => ({ 'border-radius': '999px' }) },
  ring: { label: 'Ring', opts: [['thick', 'Thickness', 2, 95, 1, '%']], start: { thick: 30 }, css: (o) => ({ 'border-radius': '50%', 'mask-image': `radial-gradient(closest-side, transparent ${100 - o.thick - 0.6}%, #000 ${100 - o.thick}%)` }) },
  half: curve('Half circle', [...Array.from({ length: 33 }, (_, i) => { const a = Math.PI + (i / 32) * Math.PI; return [Math.cos(a), Math.sin(a)]; })]),
  triangle: poly('Triangle', [[50, 0], [100, 100], [0, 100]]),
  corner: poly('Corner', [[0, 0], [100, 100], [0, 100]]),
  diamond: poly('Diamond', [[50, 0], [100, 50], [50, 100], [0, 50]]),
  polygon: { ...poly('Many sides', (o) => spin(o.sides, () => 50), [['sides', 'Sides', 5, 12, 1, '']]), start: { sides: 6, round: 0 } },
  star: { ...poly('Star', (o) => spin(o.points * 2, (i) => (i % 2 ? o.depth / 2 : 50)), [['points', 'Points', 3, 24, 1, ''], ['depth', 'Middle', 10, 95, 1, '%']]), start: { points: 5, depth: 42, round: 0 } },
  flower: { label: 'Flower', opts: [['petals', 'Petals', 3, 16, 1, ''], ['depth', 'Depth', 2, 45, 1, '%']], start: { petals: 8, depth: 14 }, css: (o) => cut(fill(many(120, (a) => { const d = 50 - o.depth / 2 + (Math.cos(a * o.petals) * o.depth) / 2; return [Math.sin(a) * d, -Math.cos(a) * d]; }))) },
  heart: curve('Heart', many(64, (a) => [16 * Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))])),
  drop: curve('Drop', many(64, (a) => [Math.sin(a) * Math.sin(a / 2) ** 1.4 * 40, -Math.cos(a) * 50])),
  blob: { label: 'Blob', opts: [['seed', 'Try another', 1, 40, 1, '']], start: { seed: 3 }, css: (o) => { const q = (k) => { const s = Math.sin(o.seed * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }; return cut(fill(many(72, (a) => { const d = 1 + 0.16 * Math.sin(2 * a + q(1) * 6.3) + 0.11 * Math.sin(3 * a + q(2) * 6.3) + 0.05 * Math.sin(5 * a + q(3) * 6.3); return [Math.cos(a) * d, Math.sin(a) * d]; }))); } },
  arrow: { ...poly('Arrow', (o) => { const k = o.stem / 2, n = 100 - o.head; return [[0, 50 - k], [n, 50 - k], [n, 0], [100, 50], [n, 100], [n, 50 + k], [0, 50 + k]]; }, [['head', 'Head', 15, 90, 1, '%'], ['stem', 'Stem', 10, 90, 1, '%']]), start: { head: 45, stem: 40, round: 0 } },
  chevron: { ...poly('Chevron', (o) => [[0, 0], [100 - o.depth, 0], [100, 50], [100 - o.depth, 100], [0, 100], [o.depth, 50]], [['depth', 'Point', 5, 60, 1, '%']]), start: { depth: 35, round: 0 } },
  cross: { ...poly('Cross', (o) => { const a = 50 - o.thick / 2, b = 50 + o.thick / 2; return [[a, 0], [b, 0], [b, a], [100, a], [100, b], [b, b], [b, 100], [a, 100], [a, b], [0, b], [0, a], [a, a]]; }, [['thick', 'Thickness', 8, 80, 1, '%']]), start: { thick: 34, round: 0 } },
  slant: { ...poly('Slanted', (o) => [[o.lean, 0], [100, 0], [100 - o.lean, 100], [0, 100]], [['lean', 'Lean', 2, 60, 1, '%']]), start: { lean: 22, round: 0 } },
  speech: { ...poly('Speech bubble', () => [[0, 0], [100, 0], [100, 76], [42, 76], [22, 100], [22, 76], [0, 76]]), start: { round: 8 } },
};
const OWNS = ['clip-path', 'border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius', 'mask-image'];
export const kindOf = (n) => (n.shape && Object.hasOwn(SHAPES, n.shape.k) ? n.shape.k : '');
export function shapeStyles(k, given = {}) {
  const S = SHAPES[k], o = { ...S.start };
  for (const [key, , min, max] of S.opts) { const v = Number(given[key]); if (Number.isFinite(v) && given[key] !== undefined) o[key] = Math.min(max, Math.max(min, v)); }
  return { o, css: S.css(o) };
}
// gives an element a shape, keeping settings the new shape also has
export function setShape(n, k, given) {
  const { o, css } = shapeStyles(k, { ...n.shape, ...given }), d = n.styles.desktop;
  OWNS.forEach((p) => { delete d[p]; }); Object.assign(d, css); n.shape = { k, ...o };
}
