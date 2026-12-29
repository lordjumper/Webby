import { h, icon, clamp, round, drag, parseUnit } from './util.js';
import { nowKeys } from './keys.js';
import { state } from './store.js';
import * as st from './store.js';
import { fontStack } from './generate.js';

let open = null;
export function closePopover() { if (open) { const o = open; open = null; o.el.remove(); removeEventListener('pointerdown', o.away, true); o.onclose?.(); } }
export function popover(anchor, content, { width, onclose, side } = {}) {
  closePopover();
  const el = h('div', { class: 'pop', style: { width: width ? `${width}px` : '' } }, content);
  document.body.append(el);
  const a = anchor.x !== undefined && !anchor.getBoundingClientRect ? { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y } : anchor.getBoundingClientRect();
  const w = el.offsetWidth, hh = el.offsetHeight;
  const x = side === 'left' ? a.left - w - 8 : a.left, y = side === 'left' ? a.top : a.bottom + 6;
  el.style.left = `${clamp(x, 8, innerWidth - w - 8)}px`;
  el.style.top = `${y + hh > innerHeight - 8 ? Math.max(8, side === 'left' ? innerHeight - hh - 8 : a.top - hh - 6) : y}px`;
  const away = (e) => { if (!el.contains(e.target) && !e.target.closest('.drag-shield')) closePopover(); };
  setTimeout(() => addEventListener('pointerdown', away, true));
  open = { el, away, onclose };
  return el;
}
export const popoverOpen = () => !!open;
// items: [label, fn, { icon, key, danger, off, on }] or '-'
export function menu(anchor, items) {
  popover(anchor, h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map((i) => (i === '-' ? h('hr') : h('button', { role: 'menuitem', class: i[2]?.danger ? 'danger' : '', disabled: i[2]?.off, onclick: () => { closePopover(); i[1](); } }, i[2]?.icon ? icon(i[2].icon, 15) : h('span', { class: 'ico' }, i[2]?.on ? icon('check', 15) : ''), h('span', {}, i[0]), nowKeys(i[2]?.key) ? h('kbd', {}, nowKeys(i[2].key)) : null)))));
}
export function dialog(title, body, actions = [], { width = 440, onclose, stay } = {}) {
  const prev = document.activeElement;
  const close = () => { back.remove(); removeEventListener('keydown', esc, true); prev?.focus?.(); onclose?.(); };
  const leave = () => (stay?.() ? toast('Save or cancel first, so nothing is lost.') : close()), esc = (e) => { if (e.key === 'Escape' && !open) { e.stopPropagation(); leave(); } };
  const back = h('div', { class: 'dim', onpointerdown: (e) => { if (e.target === back) leave(); } },
    h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: { width: `${width}px` } }, h('header', {}, h('h2', {}, title), iconBtn('x', 'Close', close)), h('div', { class: 'dialog-body' }, body), actions.length ? h('footer', {}, actions.map(([label, fn, kind]) => h('button', { class: `btn ${kind || ''}`, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { if ((await fn(close)) !== false) close(); } finally { b.disabled = false; } } }, label))) : null));
  document.body.append(back);
  addEventListener('keydown', esc, true);
  back.querySelector('input, .primary')?.focus();
  return close;
}
export const confirmBox = (title, text, yes, danger) => new Promise((r) => { let v = false; dialog(title, h('p', {}, text), [['Cancel', () => {}], [yes, () => { v = true; }, danger ? 'danger' : 'primary']], { onclose: () => r(v) }); });
let toastT;
export function toast(text, action) {
  document.querySelector('.toast')?.remove(); clearTimeout(toastT);
  const t = h('div', { class: 'toast', role: 'status' }, text, action ? h('button', { onclick: () => { t.remove(); action[1](); } }, action[0]) : null);
  document.body.append(t);
  toastT = setTimeout(() => t.remove(), action ? 8000 : 4200);
}
st.on('toast', toast);

export const iconBtn = (name, title, onclick, x = {}) => h('button', { class: `ib ${x.on ? 'on' : ''} ${x.class || ''}`, title, 'aria-label': title, onclick, disabled: x.disabled, 'aria-pressed': x.on === undefined ? undefined : String(!!x.on) }, icon(name, x.size || 16));

export function text({ value = '', ph = '', set, live, mono, area }) {
  const el = h(area ? 'textarea' : 'input', { class: `in ${mono ? 'mono' : ''}`, value, placeholder: ph, spellcheck: false, rows: area || undefined, onchange: () => set(el.value), oninput: live ? () => set(el.value) : null, onkeydown: (e) => { if (e.key === 'Enter' && !area) el.blur(); if (e.key === 'Escape') { el.value = value; el.blur(); } } });
  return el;
}
export function num({ label = '', title, value = '', ph = '', unit = 'px', step = 1, min = -Infinity, max = Infinity, set, dec }) {
  const d = dec ?? (step < 1 ? (step < 0.1 ? 2 : 1) : 0);
  const fix = (v) => { v = String(v).trim(); return /^-?\d*\.?\d+$/.test(v) && unit && v !== '0' ? v + unit : v; };
  const base = () => parseUnit(el.value) || parseUnit(ph) || { n: 0, u: unit };
  const bump = (from, k) => { const v = `${round(clamp(from.n + k, min, max), d)}${from.u || unit}`; el.value = v; set(v); };
  const el = h('input', { class: 'in num', value, placeholder: ph, spellcheck: false, 'aria-label': title || label, onfocus: () => el.select(), onchange: () => { el.value = fix(el.value); set(el.value); },
    onkeydown: (e) => { if (e.key === 'Enter') el.blur(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const b = base(); bump(b, (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1) * (['em', 'rem'].includes(b.u) && step === 1 ? 0.1 : 1)); } } });
  const grip = h('span', { class: 'grip', title: `${title || label} (drag to change)`, onpointerdown: (e) => { const b = base(); drag(e, { cursor: 'ew-resize', move: (dx, dy, ev) => bump(b, Math.round(dx / 2) * step * (ev.shiftKey ? 10 : 1) * (['em', 'rem'].includes(b.u) && step === 1 ? 0.1 : 1)), up: st.endMerge }); } }, label);
  return h('div', { class: 'numbox' }, grip, el);
}
export function seg({ value, options, set, off = true }) {
  return h('div', { class: 'seg', role: 'group' }, options.map(([v, ic, title]) => h('button', { class: v === value ? 'on' : '', title, 'aria-label': title, 'aria-pressed': String(v === value), onclick: () => set(v === value && off ? '' : v) }, ic ? icon(ic, 15) : title)));
}
export function select({ value = '', options, set, ph, whole }) {
  // a long list only gets its choices once someone reaches for it, so a screen full of them opens quickly
  if (options.length > 24 && !whole) {
    const few = options.filter((o) => (Array.isArray(o) ? o[0] === value || o[1] === ph : o === value || o === ph)), el = select({ value, options: few, set, ph, whole: true }), on = ['pointerenter', 'pointerdown', 'focus'];
    const fill = () => { on.forEach((t) => el.removeEventListener(t, fill)); const v = el.value; el.replaceChildren(...select({ value, options, set, ph, whole: true }).childNodes); el.value = v; }; on.forEach((t) => el.addEventListener(t, fill)); return el;
  }
  const known = options.some((o) => (Array.isArray(o) ? o[0] : o) === value);
  // when what's in use now is one of the choices, show that one instead of listing it twice
  const now = value === '' && ph !== undefined ? options.find((o) => (Array.isArray(o) ? o[1] : o) === ph) : null;
  const el = h('select', { class: 'in', onchange: () => set(el.value) }, ph !== undefined && !now && !options.some((o) => (Array.isArray(o) ? o[1] : o) === ph) ? h('option', { value: '' }, ph) : null, !known && value ? h('option', { value }, /[ (]/.test(value) && value.length > 22 ? 'Custom' : value) : null, options.map((o) => (Array.isArray(o) ? h('option', { value: o[0] }, o[1]) : h('option', { value: o }, o))));
  el.value = now ? (Array.isArray(now) ? now[0] : now) : value;
  return el;
}
export const toggle = ({ value, set, label }) => h('button', { class: `tg ${value ? 'on' : ''}`, role: 'switch', 'aria-checked': String(!!value), 'aria-label': label, onclick: () => set(!value) }, h('i'));
export function range({ value, min = 0, max = 1, step = 0.01, set, unit = '' }) {
  const out = h('output', {}, `${round(value, 2)}${unit}`);
  const el = h('input', { type: 'range', min, max, step, value, oninput: () => { out.textContent = `${round(+el.value, 2)}${unit}`; set(+el.value); }, onchange: st.endMerge });
  return h('div', { class: 'rng' }, el, out);
}
export const row = (label, ...c) => h('div', { class: 'row' }, h('span', { class: 'lb' }, label), h('div', { class: 'ct' }, c));
export const cols = (...c) => h('div', { class: 'cols' }, c);

const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
export function parseColor(css) {
  const m = /^var\(--([\w-]+)\)$/.exec(css || '');
  if (m) css = state.project?.theme.colors.find((c) => c.key === m[1])?.value || '#000';
  if (!css || !CSS.supports('color', css)) return null;
  cx.clearRect(0, 0, 1, 1); cx.fillStyle = css; cx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: round(a / 255, 2) };
}
const hex = ({ r, g, b, a }) => { const s = '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); return a >= 1 ? s : `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${round(a, 2)})`; };
const toHsv = ({ r, g, b, a }) => { r /= 255; g /= 255; b /= 255; const v = Math.max(r, g, b), c = v - Math.min(r, g, b); const hh = c && (v === r ? (g - b) / c : v === g ? 2 + (b - r) / c : 4 + (r - g) / c); return { h: ((hh * 60) + 360) % 360, s: v && c / v, v, a }; };
const toRgb = ({ h: H, s, v, a }) => { const f = (n, k = (n + H / 60) % 6) => (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; return { r: f(5), g: f(3), b: f(1), a }; };

function pickerBody(value, set) {
  let c = toHsv(parseColor(value) || { r: 0, g: 0, b: 0, a: 1 });
  const dot = h('i'), hueDot = h('i'), alphaDot = h('i'), inp = h('input', { class: 'in mono', value, spellcheck: false, 'aria-label': 'Colour value', onchange: () => { const p = parseColor(inp.value); if (p) { c = toHsv(p); paint(); set(inp.value); } } });
  const paint = () => {
    const solid = hex({ ...toRgb(c), a: 1 });
    sv.style.background = `linear-gradient(#0000,#000),linear-gradient(90deg,#fff,hsl(${c.h} 100% 50%))`;
    dot.style.cssText = `left:${c.s * 100}%;top:${(1 - c.v) * 100}%;background:${solid}`; hueDot.style.left = `${c.h / 3.6}%`; alphaDot.style.left = `${c.a * 100}%`; al.style.setProperty('--c', solid);
  };
  const send = () => { paint(); const v = hex(toRgb(c)); inp.value = v; set(v); };
  const track = (el, fn) => el.addEventListener('pointerdown', (e) => { const go = (ev) => { const r = el.getBoundingClientRect(); fn(clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)); send(); }; drag(e, { move: (a, b, ev) => go(ev), up: st.endMerge }); go(e); });
  const sv = h('div', { class: 'sv' }, dot), hu = h('div', { class: 'hue' }, hueDot), al = h('div', { class: 'alpha' }, alphaDot);
  track(sv, (x, y) => { c.s = x; c.v = 1 - y; }); track(hu, (x) => { c.h = x * 359.9; }); track(al, (x) => { c.a = round(x, 2); });
  paint();
  const drop = window.EyeDropper ? iconBtn('pipette', 'Pick from screen', async () => { try { const r = await new window.EyeDropper().open(); c = toHsv(parseColor(r.sRGBHex)); send(); } catch { } }) : null;
  return h('div', { class: 'picker' }, state.project ? h('div', { class: 'swatches' }, state.project.theme.colors.map((t) => h('button', { title: `${t.name} (theme)`, 'aria-label': t.name, class: value === `var(--${t.key})` ? 'on' : '', style: { background: t.value }, onclick: () => { set(`var(--${t.key})`); inp.value = `var(--${t.key})`; c = toHsv(parseColor(t.value)); paint(); } }))) : null, sv, hu, al, h('div', { class: 'cols' }, inp, drop));
}
export const colorPopover = (anchor, value, set) => popover(anchor, pickerBody(value, set), { width: 236, side: 'left' });
// a computed colour, by its theme name if it has one
function shortColor(v) { const p = parseColor(v); if (!p) return v; const h6 = hex(p); return state.project?.theme.colors.find((c) => css(c.value) === h6)?.name || h6; }
export function color({ value = '', ph = '', set, clear = true }) {
  const name = (v) => { const m = /^var\(--([\w-]+)\)$/.exec(v); return m ? state.project?.theme.colors.find((c) => c.key === m[1])?.name || v : /^rgba?\(/.test(v) ? shortColor(v) : v; };
  const chip = h('i', { style: { '--c': css(value || ph) } }), lab = h('span', { class: value ? '' : 'dimtext' }, name(value) || (ph && !/^rgba\(0, 0, 0, 0\)$/.test(ph) ? name(ph) : 'None'));
  const btn = h('button', { class: 'in colorbtn', onclick: () => colorPopover(btn, value || ph, (v) => { value = v; chip.style.setProperty('--c', css(v)); lab.textContent = name(v); lab.className = ''; set(v); }) }, chip, lab);
  return h('div', { class: 'colorbox' }, btn, clear && value ? iconBtn('x', 'Clear', () => set(''), { size: 13 }) : null);
}
const css = (v) => { const p = parseColor(v); return p ? hex(p) : 'transparent'; };

export function parseGradient(v) {
  const m = /^(linear|radial|conic)-gradient\((.*)\)$/s.exec(v || '');
  if (!m) return null;
  const parts = []; let d = 0, cur = '';
  for (const ch of m[2]) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { parts.push(cur.trim()); cur = ''; } else cur += ch; }
  parts.push(cur.trim());
  let angle = 180;
  if (/deg|^to |circle|ellipse|^from|^at/.test(parts[0])) { const a = /(-?[\d.]+)deg/.exec(parts[0]); if (a) angle = +a[1]; parts.shift(); }
  const stops = parts.map((p, i) => { const s = /^(.*?)(?:\s+(-?[\d.]+)%)?$/s.exec(p); return { c: s[1].trim(), p: s[2] !== undefined ? +s[2] : round((i / Math.max(1, parts.length - 1)) * 100) }; });
  return { type: m[1], angle, stops };
}
export const gradientCss = (g) => `${g.type}-gradient(${g.type === 'linear' ? `${g.angle}deg` : g.type === 'conic' ? `from ${g.angle}deg` : 'circle at 50% 50%'}, ${[...g.stops].sort((a, b) => a.p - b.p).map((s) => `${s.c} ${s.p}%`).join(', ')})`;
export function gradient({ value, set }) {
  const g = parseGradient(value) || { type: 'linear', angle: 135, stops: [{ c: 'var(--accent)', p: 0 }, { c: 'var(--ink)', p: 100 }] };
  const put = () => { set(gradientCss(g)); bar.style.background = barCss(); };
  const resolved = (s) => css(s.c), barCss = () => `linear-gradient(90deg, ${[...g.stops].sort((a, b) => a.p - b.p).map((s) => `${resolved(s)} ${s.p}%`).join(', ')})`;
  const bar = h('div', { class: 'gbar', title: 'Click to add a colour', style: { background: barCss() }, onpointerdown: (e) => { if (e.target !== bar) return; const r = bar.getBoundingClientRect(); g.stops.push({ c: g.stops[0].c, p: round(((e.clientX - r.left) / r.width) * 100) }); put(); } });
  g.stops.forEach((s, i) => {
    const k = h('button', { class: 'gstop', 'aria-label': `Colour stop ${i + 1}`, title: 'Click to change, drag to move, right-click to remove', style: { left: `${s.p}%`, background: resolved(s) }, oncontextmenu: (e) => { e.preventDefault(); if (g.stops.length > 2) { g.stops.splice(i, 1); put(); } },
      onpointerdown: (e) => { e.stopPropagation(); const p0 = s.p; let moved = false; drag(e, { move: (dx) => { if (Math.abs(dx) > 2) moved = true; if (moved) { s.p = round(clamp(p0 + (dx / bar.offsetWidth) * 100, 0, 100)); k.style.left = `${s.p}%`; put(); } }, up: () => { st.endMerge(); if (!moved) colorPopover(k, s.c, (v) => { s.c = v; k.style.background = resolved(s); put(); }); } }); } });
    bar.append(k);
  });
  return h('div', { class: 'stackctl' }, bar, cols(select({ value: g.type, options: [['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']], set: (v) => { g.type = v; put(); } }), g.type === 'radial' ? null : num({ label: '∠', title: 'Angle', value: `${g.angle}deg`, unit: 'deg', set: (v) => { g.angle = parseFloat(v) || 0; put(); } })));
}

export function fontPicker({ value, ph, set, themeOptions = true, fonts }) {
  const label = (v) => (v === 'var(--font-head)' ? 'Theme heading' : v === 'var(--font-body)' ? 'Theme body' : /^"([^"]+)"/.exec(v || '')?.[1] || v || '');
  const btn = h('button', { class: 'in fontbtn', onclick: () => {
    const list = h('div', { class: 'fontlist' });
    const fill = (q = '') => list.replaceChildren(...[...(themeOptions ? [['var(--font-head)', 'Theme heading'], ['var(--font-body)', 'Theme body']] : []), ...(state.project.fonts || []).map((f) => [fontStack(f.family), f.family]), ...fonts.map((f) => [fontStack(f), f])].filter((f) => f[1].toLowerCase().includes(q.toLowerCase())).map(([v, n]) => h('button', { class: v === value ? 'on' : '', onclick: () => { closePopover(); set(v, n); } }, n)));
    fill();
    popover(btn, [h('input', { class: 'in', placeholder: 'Search fonts', oninput: (e) => fill(e.target.value) }), list], { width: 230, side: 'left' }).querySelector('input').focus();
  } }, h('span', { class: value ? '' : 'dimtext' }, label(value) || label(ph) || 'Inherited'), icon('chevron-down', 14));
  return btn;
}
// like replaceChildren, but takes lists and skips what's empty
export const fill = (el, ...kids) => el.replaceChildren(...kids.flat(9).filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
