// Turns keyframes into lines you can look at and pull about.
import { EASINGS } from './generate.js';
import { round, clamp } from './util.js';

const css = (e, base) => EASINGS[e || base]?.[1] || e || base || 'linear';
// the two handles of an easing, or null for ones that aren't a single curve (springs, holds)
export function handles(e, base) {
  const v = css(e, base); if (v === 'linear') return [1 / 3, 1 / 3, 2 / 3, 2 / 3];
  const m = /^cubic-bezier\(([^)]+)\)$/.exec(v), n = m && m[1].split(',').map(Number); return n?.length === 4 && n.every(Number.isFinite) ? n : null;
}
export const toBezier = (c) => `cubic-bezier(${c.map((v) => round(v, 3)).join(',')})`;
// how far along (0 to 1, or past it) an easing is at a moment
export function easer(e, base) {
  const v = css(e, base), c = handles(e, base);
  if (c && v !== 'linear') {
    const at = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (at(c[0], c[2], m) < x) lo = m; else hi = m; } return at(c[1], c[3], (lo + hi) / 2); };
  }
  if (/^steps/.test(v)) return (x) => (x >= 1 ? 1 : 0);
  const m = /^linear\((.+)\)$/.exec(v);
  if (m) { const p = m[1].split(',').map(parseFloat), n = p.length - 1; return (x) => { const k = clamp(x, 0, 1) * n, i = Math.min(n - 1, Math.floor(k)); return p[i] + (p[i + 1] - p[i]) * (k - i); }; }
  return (x) => clamp(x, 0, 1);
}

const NUM = /(?<![\w#.])-?\d*\.?\d+(?:e-?\d+)?/gi, AXES = ['X', 'Y', 'Z'];
// splits values such as "120px 0px" into numbers that can be drawn. Colours and mixed units can't be, so those show only their timing
export function read(prop, keys) {
  const vals = keys.map((k) => String(k.v).trim()), shapes = vals.map((v) => v.replace(NUM, '\u0001'));
  const plain = !/color$|colou?r|shadow|image/.test(prop) && !vals.some((v) => /#|rgb|hsl|var\(|calc\(|color|oklch|polygon/.test(v)) && shapes.every((s) => s === shapes[0]) && shapes[0].includes('\u0001');
  if (!plain) return { plain: false, nums: vals.map((_, i) => [i]), parts: [{ i: 0, label: 'Timing' }], build: null, unit: '' };
  const nums = vals.map((v) => v.match(NUM).map(Number)), bits = shapes[0].split('\u0001'), n = nums[0].length;
  const fnAt = (i) => /([\w-]+)\([^()]*$/.exec(bits.slice(0, i + 1).join('0'))?.[1];
  let parts = Array.from({ length: n }, (_, i) => ({ i, label: ['translate', 'scale', 'background-position'].includes(prop) ? AXES[i] || '' : fnAt(i) || (n > 1 ? String(i + 1) : ''), unit: /^[a-z%]+/i.exec(bits[i + 1])?.[0] || '' }));
  const moving = parts.filter((p) => nums.some((v) => v[p.i] !== nums[0][p.i])); if (moving.length) parts = moving;
  return { plain: true, nums, parts, build: (list) => bits.map((b, i) => (i < n ? b + round(list[i], 3) : b)).join('') };
}
// the numbers at a moment
export function valueAt(d, keys, base, t) {
  if (t <= keys[0].t) return d.nums[0]; const last = keys.length - 1; if (t >= keys[last].t) return d.nums[last];
  const i = keys.findIndex((k, j) => t >= k.t && t < keys[j + 1]?.t), k = easer(keys[i].e, base)((t - keys[i].t) / (keys[i + 1].t - keys[i].t));
  return d.nums[i].map((v, j) => v + (d.nums[i + 1][j] - v) * k);
}
// a small picture of an easing for buttons
export function picture(e, w = 30, h = 20) {
  const f = easer(e), pts = Array.from({ length: 41 }, (_, i) => f(i / 40)), lo = Math.min(0, ...pts), hi = Math.max(1, ...pts), y = (v) => h - 2 - ((v - lo) / (hi - lo)) * (h - 4);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${pts.map((v, i) => `${i ? 'L' : 'M'}${round(2 + (i / 40) * (w - 4), 1)} ${round(y(v), 1)}`).join('')}"/></svg>`;
}
