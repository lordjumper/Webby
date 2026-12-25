// Ctrl K: type what you want and go to it.
import { h, icon } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { closePopover } from './controls.js';
import { settingsIndex, goSetting } from './inspector.js';
import { ELEMENTS, BLOCKS, make } from './elements.js';
import { groups, apply } from './presets.js';
import { reveal } from './canvas.js';
const { state } = st;

// other words people use for the same thing
const ALSO = { 'border-radius': 'corners rounded radius', 'letter-spacing': 'tracking kerning letters', 'line-height': 'leading lines', 'z-index': 'layer order front behind', 'mix-blend-mode': 'blending', 'clip-path': 'crop cut', 'box-shadow': 'drop shadow glow', 'background-color': 'background fill colour color', color: 'text colour color font', 'font-family': 'typeface font', 'font-size': 'bigger smaller text', opacity: 'transparent see through fade', position: 'sticky fixed absolute', 'object-fit': 'crop picture', overflow: 'clip scroll cut off', 'aspect-ratio': 'proportions shape', padding: 'spacing', margin: 'spacing gap', filter: 'effect',
  Inside: 'padding', Outside: 'margin', 'Over it': 'gradient background picture image', Glass: 'liquid frosted blur', Shape: 'circle star heart triangle', Transform: 'rotate 3d tilt skew', 'Live shader': 'moving background animated', Particles: 'snow confetti', 'Appear on scroll': 'fade in reveal', Link: 'url href go to', 'Custom cursor': 'mouse pointer', Colour: 'color', 'Gradient text': 'rainbow' };
const words = (s) => s.toLowerCase().replace(/colour/g, 'color').replace(/centre/g, 'center').replace(/grey/g, 'gray').split(/[^a-z0-9]+/).filter(Boolean);
export function score(q, name, more = '') {
  const a = words(name), b = words(more); let s = 0;
  for (const w of words(q)) { const i = a.findIndex((x) => x.startsWith(w)); if (a.includes(w)) s += 6; else if (i >= 0) s += 4; else if (b.some((x) => x.startsWith(w))) s += 2; else if (w.length > 2 && a.some((x) => x.includes(w))) s += 1; else return 0; }
  return s + (words(name).join(' ').startsWith(words(q).join(' ')) ? 4 : 0) - a.length * 0.1;
}
function everything(actions) {
  const out = actions.map(([name, fn, ic, key, also = '']) => ({ kind: 'Do', name, fn, icon: ic, key, also }));
  for (const s of settingsIndex()) out.push({ kind: `Settings for ${st.primary() === st.root() ? 'this page' : st.primary().name}`, name: s.label, where: s.title !== s.label ? s.title : { design: 'Design', motion: 'Motion', settings: 'Settings' }[s.tab], icon: { design: 'sliders-horizontal', motion: 'diamond', settings: 'settings-2' }[s.tab], also: `${s.title} ${s.prop} ${ALSO[s.prop] || ''} ${ALSO[s.label] || ''}`, fn: () => goSetting(s) });
  const add = (key, name, ic) => out.push({ kind: 'Add to the page', name, icon: ic, also: 'add insert new', fn: () => { const n = make(key); if (n) { st.insertSmart(n); requestAnimationFrame(() => reveal(n.id)); } } });
  ELEMENTS.forEach((g) => g.items.forEach(([k, l, ic]) => add(k, l, ic))); BLOCKS.forEach(([k, l]) => add(k, l, 'rows-3'));
  if (st.primary() !== st.root()) groups().forEach(([g, l]) => l.forEach(([name, p]) => out.push({ kind: 'Movements', name, where: g, icon: 'diamond', also: 'animate animation move preset', fn: () => apply(name, p) })));
  state.project.pages.forEach((p) => out.push({ kind: 'Pages', name: p.name, icon: 'file', also: 'page open go', fn: () => st.goPage(p.id) }));
  let left = 400; M.walk(st.root(), (n) => { if (n === st.root() || left-- < 0) return; const said = M.isText(n) ? (n.html || '').replace(/<[^>]+>/g, ' ').slice(0, 60) : ''; out.push({ kind: 'On this page', name: n.name, where: said, icon: M.TYPES[n.type]?.icon, also: said, fn: () => { st.select(n.id); reveal(n.id); } }); });
  return out;
}
let open = null;
export const finderOpen = () => !!open;
export function finder(actions) {
  if (open) return open(); closePopover(); const all = everything(actions), prev = document.activeElement; let at = 0, shown = [];
  const list = h('div', { class: 'fd-list', role: 'listbox', id: 'fd-list' }), input = h('input', { class: 'fd-in', placeholder: 'Find a setting, an action or something on the page', spellcheck: false, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'fd-list', 'aria-label': 'Find anything', oninput: () => { at = 0; draw(); }, onkeydown: (e) => {
    e.stopPropagation(); const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); at = (at + d + shown.length) % Math.max(1, shown.length); mark(); } else if (e.key === 'Enter') { e.preventDefault(); go(shown[at]); } else if (e.key === 'Escape' || (e.ctrlKey && e.key.toLowerCase() === 'k')) { e.preventDefault(); close(); }
  } });
  const back = h('div', { class: 'dim fd-dim', onpointerdown: (e) => { if (e.target === back) close(); } }, h('div', { class: 'fd', role: 'dialog', 'aria-label': 'Find anything' }, h('div', { class: 'fd-top' }, icon('search', 17), input), list));
  const close = () => { open = null; back.remove(); prev?.focus?.(); }, go = (x) => { if (!x) return; close(); x.fn(); };
  const mark = () => [...list.querySelectorAll('button')].forEach((b, i) => { b.classList.toggle('on', i === at); b.setAttribute('aria-selected', String(i === at)); if (i === at) { b.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', b.id); } });
  function draw() {
    const q = input.value.trim(), by = new Map();
    if (q) all.map((x) => [score(q, x.name, x.also), x]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).slice(0, 40).forEach(([, x]) => { if (!by.has(x.kind)) by.set(x.kind, []); if (by.get(x.kind).length < 8) by.get(x.kind).push(x); }); else by.set('Do', all.filter((x) => x.kind === 'Do'));
    shown = [...by.values()].flat(); let i = 0;
    list.replaceChildren(...(shown.length ? [...by].flatMap(([kind, l]) => [h('h4', {}, kind), ...l.map((x) => { const k = i++; return h('button', { role: 'option', id: `fd-${k}`, tabIndex: -1, onpointermove: () => { if (at !== k) { at = k; mark(); } }, onclick: () => go(x) }, icon(x.icon || 'square', 15), h('span', {}, x.name), x.where ? h('small', {}, x.where) : null, x.key ? h('kbd', {}, x.key) : null); })]) : [h('p', { class: 'hint pad' }, 'Nothing called that. Try another word.')])); mark();
  }
  open = close; document.body.append(back); draw(); input.focus();
}
