import { nowTip } from './keys.js';
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'title') el.title = nowTip(v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? el.style.setProperty(p, x) : (el.style[p] = x);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && !['list', 'form', 'type', 'width', 'height'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
let ICONS = {};
export const loadIcons = async () => { ICONS = await (await fetch('js/vendor/icons.json')).json(); };
export const iconNames = () => Object.keys(ICONS);
// ours: a playhead with clips beside it
const OWN = { 'webby-timeline': '<path d="M4 3h6v2.5l-3 3-3-3z" fill="currentColor"/><path d="M7 8v13"/><rect x="11" y="8" width="10" height="4.5" rx="1.2"/><rect x="11" y="16" width="6" height="4.5" rx="1.2"/>' };
export const iconBody = (name) => OWN[name] || ICONS[name] || '';
const made = new Map(); // drawn once each, then copied, which is much quicker than reading the shape again
export function icon(name, size = 16) {
  const key = `${name} ${size}`; let s = made.get(key); if (s) return s.cloneNode(true);
  s = document.createElement('span');
  s.className = 'ico';
  s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${iconBody(name) || ICONS.square || ''}</svg>`;
  made.set(key, s); return s.cloneNode(true);
}
export const uid = () => Math.random().toString(36).slice(2, 9);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const round = (v, d = 0) => { const k = 10 ** d; return Math.round(v * k) / k; };
export const slug = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const clone = (o) => structuredClone(o);
export const $ = (s, r = document) => r.querySelector(s);
export const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(...a); }, ms); };
  d.pending = () => !!t; d.cancel = () => { clearTimeout(t); t = 0; };
  return d;
}
export function drag(e, { move, up, cursor }) {
  e.preventDefault();
  const x0 = e.clientX, y0 = e.clientY;
  const shield = h('div', { class: 'drag-shield', style: { cursor: cursor || 'default' } });
  document.body.append(shield);
  let done = false;
  const mv = (ev) => move && move(ev.clientX - x0, ev.clientY - y0, ev);
  const end = (ev) => {
    if (done) return; done = true;
    removeEventListener('pointermove', mv, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true);
    shield.remove(); if (up) up(ev.clientX - x0, ev.clientY - y0, ev);
  };
  addEventListener('pointermove', mv, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
}
export const parseUnit = (v) => { const m = /^\s*(-?\d*\.?\d+)\s*([a-z%]*)\s*$/i.exec(v ?? ''); return m ? { n: parseFloat(m[1]), u: m[2] } : null; };

const SIDES = ['top', 'right', 'bottom', 'left'];
const splitTop = (s) => { const out = []; let d = 0, c = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (/\s/.test(ch) && !d) { if (c) out.push(c); c = ''; } else c += ch; } if (c) out.push(c); return out; };
export function S(text) {
  const out = {};
  let depth = 0, cur = '', q = '';
  const parts = [];
  for (const ch of text || '') {
    if (q) { if (ch === q) q = ''; } else if (ch === '"' || ch === "'") q = ch; else if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ';' && !depth && !q) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  for (const p of parts) {
    const i = p.indexOf(':');
    if (i < 0) continue;
    const k = p.slice(0, i).trim(), v = p.slice(i + 1).trim();
    if (k && v) Object.assign(out, expand(k, v));
  }
  return out;
}
export function expand(k, v) {
  if (k === 'padding' || k === 'margin' || k === 'inset') {
    const a = splitTop(v), b = [a[0], a[1] ?? a[0], a[2] ?? a[0], a[3] ?? a[1] ?? a[0]];
    return Object.fromEntries(SIDES.map((s, i) => [k === 'inset' ? s : `${k}-${s}`, b[i]]));
  }
  if (k === 'border') {
    if (v === 'none' || v === '0') return { 'border-style': 'none' };
    const a = splitTop(v), st = a.find((x) => /^(solid|dashed|dotted|double)$/.test(x)), w = a.find((x) => /^[\d.]/.test(x));
    return { 'border-width': w || '1px', 'border-style': st || 'solid', 'border-color': a.find((x) => x !== st && x !== w) || 'currentColor' };
  }
  if (k === 'background') return /gradient\(|url\(/.test(v) ? { 'background-image': v } : { 'background-color': /^(none|0)$/i.test(v.trim()) ? 'transparent' : v };
  return { [k]: v };
}
export function collapse(styles) {
  const s = { ...styles }, out = {};
  const four = (keys, name) => {
    if (!keys.every((k) => s[k])) return;
    const [t, r, b, l] = keys.map((k) => s[k]);
    out[name] = l !== r ? `${t} ${r} ${b} ${l}` : t !== b ? `${t} ${r} ${b}` : t !== r ? `${t} ${r}` : t;
    keys.forEach((k) => delete s[k]);
  };
  four(SIDES, 'inset'); four(SIDES.map((x) => `margin-${x}`), 'margin'); four(SIDES.map((x) => `padding-${x}`), 'padding');
  if (s['border-width'] && s['border-style'] && s['border-color'] && !/\s/.test(s['border-width'].trim())) {
    out.border = `${s['border-width']} ${s['border-style']} ${s['border-color']}`;
    delete s['border-width']; delete s['border-style']; delete s['border-color'];
  }
  return { ...s, ...out };
}
export const fnGet = (v, name) => { const m = new RegExp(`(?:^|\\s)${name}\\(([^)]*)\\)`).exec(v || ''); return m ? m[1] : ''; };
export const fnSet = (v, name, arg) => {
  const rest = (v || '').replace(new RegExp(`(?:^|\\s)${name}\\([^)]*\\)`), '').replace(/^none$/, '').trim();
  return [rest, arg ? `${name}(${arg})` : ''].filter(Boolean).join(' ');
};
