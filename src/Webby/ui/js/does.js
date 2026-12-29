// The Actions tab: what an element does, as sentences. Each one is ordinary steps in Logic, so both always show the same thing
import { h, icon, uid } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { chain, defaults, parts, shape, visible } from './logic-nodes.js';
import { editLogic, elementMenu, showNode } from './logic.js';
import { select, text, color, iconBtn, menu } from './controls.js';
import { pickAsset } from './left.js';
import { screenSelect } from './page-screens.js';
const { state } = st;
const field = (n) => n.type === 'input' || n.tag === 'form' || n.type === 'form', EVENTS = [
  ['load', 'load', 'out', 'When the page opens', (n) => n === st.root()], ['click', 'click', 'out', 'When clicked', (n) => n !== st.root()], ['enter', 'enter', 'out', (n) => (n.type === 'input' ? 'When Enter is pressed' : 'When the form is sent'), field], ['type', 'type', 'out', 'When someone types', field],
  ['hover', 'hover', 'out', 'When the pointer goes on', (n) => n !== st.root()], ['leave', 'hover', 'leave', 'When the pointer goes off', (n) => n !== st.root()], ['seen', 'seen', 'out', 'When it scrolls into view', (n) => n !== st.root()]];
// verb, what it says, its step, what it sets
const DOES = [['show', 'Show', 'show', { op: 'show' }], ['hide', 'Hide', 'show', { op: 'hide' }], ['flip', 'Show or hide', 'show', { op: 'flip' }], ['text', 'Change the words of', 'text'], ['message', 'Show a message', 'message'], ['toscreen', 'Go to screen', 'toscreen'], ['go', 'Go to', 'go'], ['scroll', 'Scroll to', 'scroll'], ['move', 'Animate', 'move', { op: 'pop' }], ['colour', 'Change the colour of', 'colour'], ['active', 'Make active', 'class', { op: 'only', v: 'is-active' }], ['sound', 'Play a sound', 'sound'], ['wait', 'Wait', 'wait'], ['confetti', 'Throw confetti', 'confetti']];
const verb = (s) => !s.p.more && DOES.find(([k, , t, p]) => t === s.t && (t === 'show' ? p.op === s.p.op : t !== 'class' || (s.p.op === 'only' && s.p.v === 'is-active')));
const said = (e, n) => (typeof e[3] === 'function' ? e[3](n) : e[3]);
const find = (l, id) => l.nodes.find((x) => x.id === id);

// a place on the graph with nothing in it
function free(l, x, y) { for (; l.nodes.some((n) => Math.abs(n.x - x) < 250 && Math.abs(n.y - y) < 170); y += 60); return { x, y }; }
const below = (l) => ({ x: l.nodes.length ? Math.min(...l.nodes.map((n) => n.x)) : 0, y: l.nodes.length ? Math.max(...l.nodes.map((n) => n.y)) + 320 : 0 });
// join an event to its steps in this order. Whatever came after the last one still does
function relink(l, ev, port, was, ids) {
  const end = was.at(-1), own = new Set([ev, ...was]); const tail = end ? l.wires.filter((w) => w.from === end && w.into === 'in' && !own.has(w.to)) : [];
  l.wires = l.wires.filter((w) => !(w.into === 'in' && ((w.from === ev && w.port === port) || was.includes(w.from) && !tail.includes(w)) && own.has(w.to)));
  ids.forEach((id, i) => l.wires.push({ from: i ? ids[i - 1] : ev, port: i ? 'out' : port, to: id, into: 'in' })); if (tail.length && ids.at(-1) !== end) tail.forEach((w) => { if (w.port === 'out') { w.from = ids.at(-1) || ev; if (!ids.length) w.port = port; } });
}
// going to another page ends the steps, so it's always last
const lastly = (l, ids) => [...ids].sort((a, b) => (find(l, a).t === 'go') - (find(l, b).t === 'go'));
function addStep(l, ev, port) {
  const e = find(l, ev), { steps } = chain(l, ev, port), prev = steps.at(-1) || e, s = { id: uid(), t: 'show', ...free(l, prev.x + 290, prev.y), p: { ...defaults('show'), op: 'show' }, ...(e.g ? { g: e.g } : {}) }; l.nodes.push(s);
  relink(l, ev, port, steps.map((x) => x.id), lastly(l, [...steps.map((x) => x.id), s.id]));
}
function addEvent(n, [, t, port]) {
  editLogic((l) => { let e = l.nodes.find((x) => x.t === t && (t === 'load' || x.p.el === n.id) && !l.wires.some((w) => w.from === x.id && w.port === port)); if (!e) l.nodes.push(e = { id: uid(), t, ...free(l, below(l).x, below(l).y), p: { ...defaults(t), ...(t === 'load' ? {} : { el: n.id }) } }); addStep(l, e.id, port); });
}
const showsIt = (l, id) => l.nodes.some((n) => n.t === 'show' && parts(n).some((p) => p.op === 'hide' && p.el === id));

export function doesTab(n, section, old) {
  const l = st.page().logic || { vars: [], nodes: [], wires: [] }, evs = EVENTS.filter((e) => e[4](n)), out = [], used = new Set();
  if (state.sel.length > 1) return [h('p', { class: 'hint pad' }, 'Choose one element to say what it does.')];
  for (const e of evs) for (const ev of l.nodes.filter((x) => x.t === e[1] && (e[1] === 'load' || x.p.el === n.id))) {
    const { steps, more } = chain(l, ev.id, e[2]); if (!steps.length && !more && (e[0] === 'leave' || e[0] === 'hover' && l.wires.some((w) => w.from === ev.id))) continue;
    used.add(e[0]); out.push(section(`do-${ev.id}-${e[2]}`, said(e, n), [
      steps.map((s) => sentence(n, l, s, ev.id, e[2], steps, more)),
      more ? h('button', { class: 'do-more', title: 'Show these steps in Logic', onclick: () => open(ev.id) }, icon('workflow', 14), h('span', {}, 'More happens after this. See it in Logic')) : h('button', { class: 'btn small do-add', onclick: () => editLogic((g) => addStep(g, ev.id, e[2])) }, icon('plus', 14), steps.length ? 'And then' : 'Do something'),
      e[1] === 'enter' && n.attrs.action && !n.fx.save ? h('p', { class: 'hint' }, 'These steps run in place of sending the form to its own address.') : null,
    ], iconBtn('ellipsis', 'More', (x) => menu(x.currentTarget, [['Try it', () => st.emit('try', n === st.root() ? undefined : n), { icon: 'play' }], ['See it in Logic', () => open(ev.id), { icon: 'workflow' }], ['Delete', () => editLogic((g) => { const own = new Set(steps.map((s) => s.id)); if (!g.wires.some((w) => w.from === ev.id && w.port !== e[2])) own.add(ev.id); g.nodes = g.nodes.filter((q) => !own.has(q.id)); g.wires = g.wires.filter((w) => !own.has(w.from) && !own.has(w.to) && !(w.from === ev.id && w.port === e[2])); }), { icon: 'trash-2', danger: true }]]), { size: 14 })));
  }
  return [out.length ? null : h('div', { class: 'do-none' }, h('strong', {}, n === st.root() ? 'What should this page do?' : `What should ${n.name} do?`), h('p', {}, 'Choose when it happens, then what happens.')),
    out, old, h('div', { class: 'do-when' }, evs.filter((e) => !used.has(e[0])).map((e) => h('button', { class: 'btn small', onclick: () => addEvent(n, e) }, icon('plus', 13), said(e, n))))];
}
const open = (id) => { st.emit('logic', true); showNode(id); };

function sentence(n, l, s, ev, port, steps, more) {
  const d = shape(s), v = verb(s), id = s.id, ids = steps.map((x) => x.id), put = (o, key) => editLogic((g) => Object.assign(find(g, id).p, o), key && `${id}:${key}`), fed = (k) => l.wires.some((w) => w.to === id && w.into === k);
  const drop = iconBtn('x', 'Remove this', () => editLogic((g) => { relink(g, ev, port, ids, ids.filter((x) => x !== id)); g.nodes = g.nodes.filter((x) => x.id !== id); g.wires = g.wires.filter((w) => w.from !== id && w.to !== id); }), { size: 13 });
  if (!v) return h('div', { class: 'do' }, h('div', { class: 'do-top' }, h('button', { class: 'in do-other', title: `${d.say} Change it in Logic`, onclick: () => open(id) }, icon(d.i, 14), h('span', { class: 'clip' }, d.l)), more && s === steps.at(-1) ? null : drop));
  const swap = (k) => { const [, , t, p] = DOES.find((x) => x[0] === k); editLogic((g) => {
    const x = find(g, id), el = x.p.el, words = ['text', 'message'].includes(x.t) && ['text', 'message'].includes(t) ? x.p.v : undefined; if (x.t !== t) { x.p = { ...defaults(t), ...(el && 'el' in defaults(t) ? { el } : {}), ...(words ? { v: words } : {}) }; g.wires = g.wires.filter((w) => w.to !== id || w.into === 'in'); }
    x.t = t; Object.assign(x.p, p); if (k === 'active') x.p.el = n.id; if (k === 'show' && x.p.el) startHidden(g, x.p.el); relink(g, ev, port, ids, lastly(g, ids)); }); };
  const target = (f) => { const at = s.p[f.k] && M.find(st.root(), s.p[f.k]); return h('button', { class: `in lg-el ${at ? '' : 'dimtext wrong'}`, 'data-f': f.k, 'aria-label': f.l, onclick: (e) => elementMenu(e.currentTarget, (x) => editLogic((g) => { find(g, id).p[f.k] = x; if (v[0] === 'show') startHidden(g, x); }), false, n) }, h('span', { class: 'clip' }, at ? (at === n ? 'this' : at.name) : 'Choose what…'), icon('chevron-down', 13)); };
  const box = (f) => { const x = s.p[f.k] ?? f.d, l2 = typeof f.l === 'function' ? f.l(s.p) : f.l; if (fed(f.k)) return h('button', { class: 'in do-fed', title: 'Set by another step. See it in Logic', onclick: () => open(id) }, icon('link', 12), 'Worked out in Logic');
    if (f.t === 'el') return target(f); if (f.t === 'pick') return select({ value: x, options: f.o, set: (y) => put({ [f.k]: y }) }); if (f.t === 'color') return color({ value: x, clear: false, set: (y) => put({ [f.k]: y }, f.k) });
    if (f.t === 'screen') return screenSelect(x, (y) => editLogic((g) => { find(g, id).p[f.k] = y; startScreens(); }), () => st.emit('sel'));
    if (f.t === 'page') return select({ value: x, options: [...state.project.pages.map((p) => [`page:${p.id}`, p.name]), ['url', 'A web address'], ['again', 'This page, started again']], set: (y) => put({ [f.k]: y }) });
    const i = text({ value: x, ph: s.t === 'text' ? 'New words' : f.ph || l2, set: (y) => put({ [f.k]: y }) }); i.setAttribute('aria-label', l2 || 'Text'); return f.file ? h('div', { class: 'lg-file' }, i, iconBtn('folder-open', 'Choose a file', async () => { const a = await pickAsset(f.file); if (a) put({ [f.k]: a }); }, { size: 14 })) : i; };
  const show = visible(s).filter((f) => !(s.t === 'show' && f.k === 'op') && !(v[0] === 'active' && f.k !== 'el')), at = s.t === 'show' && s.p.op !== 'hide' && s.p.el && M.find(st.root(), s.p.el), css = at && Object.values(at.styles).some((x) => x.display === 'none');
  return h('div', { class: 'do' }, h('div', { class: 'do-top' }, select({ value: v[0], options: DOES.filter((x) => !more || x[0] !== 'go' || v[0] === 'go').map((x) => [x[0], x[1]]), set: swap }), drop), show.map((f) => h('div', { class: 'do-line' }, box(f), s.t === 'wait' ? h('small', {}, 'seconds') : null)),
    at && !css ? h('label', { class: 'do-tick' }, h('input', { type: 'checkbox', checked: !!at.away, onchange: (e) => { const on = e.target.checked; st.commit(() => { if (on) at.away = true; else delete at.away; }); } }), 'Hidden until then') : null);
}
// the same for screens: if none of them starts out of sight yet, the page opens on its first one
function startScreens() { const p = st.page(), { show, hide } = M.screenParts(p, p.screens?.[0]?.id); if (![...show, ...hide].some((n) => n.away || Object.values(n.styles).some((x) => x.display === 'none'))) hide.forEach((n) => { n.away = true; }); }
// showing something only makes sense if it starts out of sight, unless another step hides it
function startHidden(l, id) { const e = M.find(st.root(), id); if (e && !showsIt(l, id) && !Object.values(e.styles).some((x) => x.display === 'none')) e.away = true; }
