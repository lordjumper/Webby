const toLin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toGam = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
let pen;
export function rgb(css) {
  pen ||= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#000'; pen.fillStyle = css; pen.fillRect(0, 0, 1, 1);
  return [...pen.getImageData(0, 0, 1, 1).data].map((v) => v / 255);
}
const toLch = ([r, g, b]) => {
  [r, g, b] = [r, g, b].map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
};
const hex = ([L, C, H]) => {
  for (; ; C *= 0.94) {
    const A = C * Math.cos(H), B = C * Math.sin(H), l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (C < 0.002 || c.every((v) => v > -0.0005 && v < 1.0005)) return `#${c.map((v) => Math.round(Math.min(1, Math.max(0, toGam(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`;
  }
};
const lum = (css) => { const [r, g, b] = rgb(css).map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const isDark = (css) => lum(css) < 0.18;

export function otherLook(colors) {
  const get = (k) => colors.find((c) => c.key === k)?.value || '#888888', dark = !isDark(get('bg'));
  const at = (css, L, max) => { const [, C, H] = toLch(rgb(css)); return hex([L, Math.min(C, max), H]); };
  const L = dark ? { bg: 0.17, surface: 0.22, ink: 0.95, muted: 0.73, line: 0.32 } : { bg: 0.99, surface: 0.965, ink: 0.21, muted: 0.49, line: 0.9 };
  const out = Object.fromEntries(Object.entries(L).map(([k, l]) => [k, at(get(k), l, k === 'ink' || k === 'muted' ? 0.03 : 0.02)]));
  const readable = (css, need) => { let [l, C, H] = toLch(rgb(css)), v = hex([l, C, H]); for (let i = 0; i < 60 && contrast(v, out.bg) < need; i++) { l += dark ? 0.015 : -0.015; v = hex([Math.min(0.97, Math.max(0.05, l)), C, H]); } return v; };
  out.accent = readable(get('accent'), 4.5);
  const on = get('on-accent'); out['on-accent'] = contrast(on, out.accent) >= 4.5 ? on : contrast('#ffffff', out.accent) >= contrast('#101214', out.accent) ? '#ffffff' : '#101214';
  colors.forEach((c) => { if (!(c.key in out)) out[c.key] = readable(c.value, 3); });
  return { base: dark ? 'light' : 'dark', colors: out };
}
