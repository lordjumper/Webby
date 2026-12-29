// The logic editor: page.logic = { vars, nodes: [{ id, t, x, y, p, g }], groups: [{ id, name, color, shut }], wires: [{ from, port, to, into }] }
import { h, icon, uid, clone, clamp, drag, $ } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { theSite, dbFields, NODES, GROUPS, KINDS, WAYS, defaults, visible, shape, logicProblems, syncColumns, inOrder, leftovers, dropLeftovers, moreSay, addMore, dropMore, extras, parts, PART } from './logic-nodes.js';
import { live, initLive, start as startLive, stop as stopLive, pause as pauseLive, next as nextStep } from './logic-live.js';
import { readCode, SAMPLE } from './logic-code.js';
import { codeGuide } from './code-guide.js';
import { asCode, canCode } from './logic-ascode.js';
import { expand, unpack, draft, finish, collapse, refresh, shapeOf, usesOf, within } from './logic-own.js';
import { pickAsset } from './left.js';
import { screenSelect } from './page-screens.js';
import { savedSteps, keepStep, bringStep, onLibrary } from './library.js';
import { STARTERS, EVERYDAY } from './logic-starters.js';
import { valueDialog as openValue } from './logic-values.js';
import { popover, closePopover, menu, dialog, text, select, toggle, color, iconBtn, toast, row } from './controls.js';
const { state } = st;
const SVG = 'http://www.w3.org/2000/svg';

let host, area, world, lines, side, open = false, view = { x: 60, y: 60, z: 1 }, sel = new Set(), wire = null, joining = null, picking = null, back = null, clip = null, queued = 0, query = '', faults = [], fresh = false;
const cards = new Map(), views = new Map();
export const logicOpen = () => open;
const graph = () => st.page().logic || { vars: [], nodes: [], wires: [] };
let spots = new Map(); // where each step sits in the list, checked each time in case the list has changed
const nodeAt = (id) => { const l = graph().nodes, hit = l[spots.get(id)]; if (hit?.id === id) return hit; spots = new Map(l.map((n, i) => [n.id, i])); return l[spots.get(id)]; };
const own = () => state.project.steps || [];
const shown = (l) => new Set(expand(l, own()).nodes.filter((n) => n.t === 'show').flatMap(parts).filter((p) => p.op !== 'hide').map((p) => p.el));
const edit = (fn, key = '') => st.commit(() => { const l = st.page().logic ||= { vars: [], nodes: [], wires: [], order: 1 }, was = shown(l); if (!l.order) { inOrder(l.wires, l); l.order = 1; } fn(l); tidy(l); syncColumns(l); const now = shown(l); was.forEach((id) => { const e = id && !now.has(id) && M.find(st.root(), id); if (e) delete e.away; }); }, key && `logic:${key}`); // nothing stays hidden once no step shows it
export { edit as editLogic };
const toWorld = (x, y) => { const r = area.getBoundingClientRect(); return [(x - r.left - view.x) / view.z, (y - r.top - view.y) / view.z]; };

export function initLogic(el) {
  host = el; onLibrary(() => { if (open) draw(); }); lines = document.createElementNS(SVG, 'svg'); lines.setAttribute('class', 'lg-lines');
  world = h('div', { class: 'lg-world' }); world.append(lines);
  area = h('div', { class: 'lg-area' }, world, h('div', { class: 'bd-bar' }, h('button', { class: 'btn lg-go', title: 'Run the page beside its logic and watch each step', onclick: () => (live.on ? stopLive() : startLive()) }), h('button', { class: 'btn lg-check', hidden: true, onclick: (e) => faultList(e.currentTarget) }), h('button', { class: 'btn lg-gbtn', title: 'Group the chosen steps (Ctrl G)', hidden: true, onclick: () => group() }, icon('group', 15), 'Group'), h('button', { class: 'btn lg-obtn', title: 'Save the chosen steps as one step you can use again', hidden: true, onclick: () => saveStep() }, icon('package', 15), 'Make one step'), h('button', { class: 'btn', title: 'Add a working game or shop cart to the bottom of this page', onclick: starters }, icon('puzzle', 15), 'Ready-made'), iconBtn('message-square', 'Add a comment', () => comment()), iconBtn('maximize', 'Show everything (Ctrl 0)', () => fitLogic())));
  side = h('div', { class: 'lg-side' }); host.append(side, area); suggestNames();
  initLive(host, { node: nodeAt, name: (id) => id && M.find(st.root(), id)?.name, paint: paintLive, show: goSee, follow, toggle: () => { const w = area.clientWidth, a = area.getBoundingClientRect(), all = [...cards.values()].every((c) => { const r = c.el.getBoundingClientRect(); return !r.width || (r.left >= a.left && r.right <= a.right && r.top >= a.top && r.bottom <= a.bottom); }); host.classList.toggle('live', live.on); goLabel(); if (!open) return; if (all) fitLogic(); else { view.x += (area.clientWidth - w) / 2; pan(); } } }); goLabel();
  area.addEventListener('pointerdown', (e) => {
    if (e.button > 1 || (e.target !== area && e.target !== world && e.target !== lines)) return;
    document.activeElement?.blur?.(); joining = null; choose([]);
    if (e.shiftKey) return lasso(e);
    const { x, y } = view; drag(e, { cursor: 'grabbing', move: (dx, dy) => { view.x = x + dx; view.y = y + dy; pan(); } });
  });
  area.addEventListener('contextmenu', (e) => { e.preventDefault(); const gr = e.target.closest('[data-group]'); if (gr) return groupMenu({ x: e.clientX, y: e.clientY }, gr.dataset.group); const c = e.target.closest('.lg-card'); if (!c && (e.target === area || area.querySelector('.lg-world').contains(e.target))) return menu({ x: e.clientX, y: e.clientY }, [['Add a step…', () => addMenu(e.clientX, e.clientY), { icon: 'plus' }], ['Add a comment', () => comment(toWorld(e.clientX, e.clientY)), { icon: 'message-square' }], ...(clip ? [['Paste', paste, { key: 'Ctrl V' }]] : [])]); if (c) { if (!sel.has(c.dataset.id)) choose([c.dataset.id]); return menu({ x: e.clientX, y: e.clientY }, [['Copy', copy, { key: 'Ctrl C' }], ['Duplicate', () => { copy(); paste(); }, { key: 'Ctrl D' }], ['Unplug', unplug], ...codable(c.dataset.id), '-', ['Make one step', () => saveStep(), { icon: 'package' }], ['Group', () => group(), { key: 'Ctrl G' }], ...(chosen().some((n) => n.g) ? [['Take out of the group', ungroup, { key: 'Ctrl Shift G' }]] : []), '-', ['Delete', remove, { danger: true, key: 'Del' }]]); } addMenu(e.clientX, e.clientY); });
  area.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && e.target.closest('.cm-scroller')) return;
    e.preventDefault();
    if (!e.ctrlKey) { view.x -= e.shiftKey ? e.deltaY : e.deltaX; view.y -= e.shiftKey ? 0 : e.deltaY; return pan(); }
    const r = area.getBoundingClientRect(); zoomTo(clamp((zoom?.view === view ? zoom.z : view.z) * Math.exp(-clamp(e.deltaMode ? e.deltaY * 33 : e.deltaY, -200, 200) * 0.00113), 0.04, 2), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  st.on('doc', soon); st.on('page', () => { if (open) { sel.clear(); wire = null; wipe(); fresh = true; const s = side.querySelector('.scroll'); if (s) s.scrollTop = 0; look(); soon(); } });
  st.on('sel', () => { if (picking && state.sel.length) donePicking(state.sel.at(-1)); });
}
const look = () => { const was = views.get(st.page().id); if (was) view = was; else { view = { x: 60, y: 60, z: 1 }; requestAnimationFrame(() => fitLogic()); } views.set(st.page().id, view); };
export function showLogic(on) {
  if (open === on) return; open = on; host.hidden = !on; $('#app').classList.toggle('boarding', on || !$('#board').hidden);
  if (!on) { stopLive(); closePopover(); joining = null; untip(); writing.clear(); shrink(); wipe(); return; }
  query = ''; fresh = true; look(); draw();
}
const wipe = () => { cards.forEach((c) => c.el.remove()); cards.clear(); frames.forEach((f) => f.el.remove()); frames.clear(); naming = null; };
const soon = () => { if (open && !queued) queued = requestAnimationFrame(() => { queued = 0; if (open) draw(); }); };

// ---- side panel
let sided = '', sideFor; // what it last showed, so moving a step doesn't build the whole list again
function drawSide() {
  untip();
  const top = side.querySelector('.scroll')?.scrollTop || 0, l = graph(), list = h('div', { class: 'scroll' }), typing = document.activeElement === side.querySelector('.search');
  const fill = () => {
    const q = query.toLowerCase(), hit = (d) => !q || d.l.toLowerCase().includes(q) || d.say.toLowerCase().includes(q);
    list.replaceChildren(
      ...(q ? [] : [h('h3', {}, 'Values'), h('div', { class: 'blist' }, l.vars.map((v) => h('div', { class: 'blk' }, h('button', { title: `Change ${v.name}`, onclick: () => valueDialog(v) }, icon({ number: 'hash', yesno: 'toggle-left', list: 'list', table: 'table-2', text: 'type' }[v.type] || 'type', 15), h('span', { class: 'grow clip' }, v.name), h('small', { class: 'clip', 'data-var': v.id }, live.vars[v.id] !== undefined ? short(live.vars[v.id]) : short(v.value))), iconBtn('x', `Delete ${v.name}`, () => dropValue(v), { size: 13 }))), h('button', { class: 'btn small', onclick: () => valueDialog() }, icon('plus', 14), 'New value')), ...(groups().length ? [h('h3', {}, 'Groups'), h('div', { class: 'lg-list' }, groups().map((g) => h('button', { class: 'lg-tile lg-gtile', style: tint(g), title: `Go to ${g.name}`, onclick: () => showGroup(g.id) }, h('i'), h('span', { class: 'grow clip' }, g.name), h('small', {}, members(g.id).filter((n) => n.t !== 'note').length))))] : [])]),
      ...GROUPS.flatMap(([g, label]) => { const items = Object.entries(NODES).filter(([t, d]) => d.g === g && !d.hide && hit(d) && (q || every() || COMMON.includes(t))); const made = g === 'own' ? own().filter((s) => !q || s.name.toLowerCase().includes(q)) : [], kept = g === 'own' ? spare().filter((x) => !q || x.name.toLowerCase().includes(q)) : []; return items.length || made.length || kept.length ? [h('h3', {}, label), h('div', { class: 'lg-list' }, made.map((s) => tile('own', ownShape(s), { step: s.id })), g === 'own' ? kept.map((x) => tile('own', savedShape(x), { saved: x })) : null, items.map(([t, d]) => tile(t, d)), ...(g === 'own' ? mine().filter((n) => !q || shape(n).l.toLowerCase().includes(q)).map((n) => tile('code', shape(n), n.p)) : []))] : []; }));
    if (!q) list.append(h('button', { class: 'btn small lg-every', onclick: () => { st.emit('pref', { allSteps: !every() }); drawSide(); } }, icon(every() ? 'chevron-up' : 'chevron-down', 14), every() ? 'Just the common steps' : `All ${Object.values(NODES).filter((d) => !d.hide).length} steps`));
    if (!list.children.length) list.append(h('p', { class: 'hint pad' }, `No step called “${query}”. Add Custom code to write your own.`), h('div', { class: 'lg-list' }, tile('code', NODES.code)));
  };
  fill();
  side.replaceChildren(h('div', { class: 'ph' }, h('input', { class: 'in search', placeholder: 'Search steps', value: query, oninput: (e) => { query = e.target.value; fill(); } })), list);
  list.scrollTop = top; if (typing) { const i = side.querySelector('.search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
// the ones most pages need. The rest are a click or a search away
const COMMON = ['load', 'click', 'enter', 'every', 'if', 'wait', 'set', 'text', 'show', 'toscreen', 'message', 'go', 'move', 'sound', 'note', 'code'], every = () => !!(state.prefs?.allSteps ?? state.prefs?.allSettings);
const short = (v) => { const s = Array.isArray(v) && typeof v[0] === 'object' ? `${v.length} row${v.length === 1 ? '' : 's'}` : Array.isArray(v) ? v.join(', ') : v === true ? 'yes' : v === false ? 'no' : String(v ?? ''); return s.length > 18 ? `${s.slice(0, 17)}…` : s; };
// custom steps already written in this project, to use again
const ownShape = (s) => ({ ...shape({ t: 'own', p: { shape: shapeOf(s) } }), say: `Your own step, made of ${s.nodes.filter((n) => n.t !== 'note').length} steps. Right-click it here to rename or delete it.` });
const savedShape = (x) => ({ ...ownShape({ ...x.step, name: x.name }), i: 'component', saved: true, say: `From your library${x.group ? `, in ${x.group}` : ''}.` });
const mine = () => { const out = new Map(); for (const p of state.project.pages) for (const n of p.logic?.nodes || []) if (n.t === 'code' && n.p.shape && !n.p.err) out.set(n.p.code, n); return [...out.values()]; };
// what a step does, beside it, as soon as the pointer rests on it
let tipEl;
const untip = () => { tipEl?.remove(); tipEl = null; };
function tip(at, d) {
  untip(); const s = d.g === 'own' && d.f.length + d.gives.length ? `${d.saved ? d.say : 'Your own step.'} ${d.f.length ? `Takes ${words(d.f.map((f) => f.l))}. ` : ''}${d.gives.length ? `Gives ${words(d.gives.map((g) => g[1]))}.` : ''}` : d.say;
  tipEl = document.body.appendChild(h('div', { class: 'lg-tip', role: 'tooltip' }, h('strong', {}, d.l), s)); const r = at.getBoundingClientRect(), b = tipEl.getBoundingClientRect(), right = r.right + 10 + b.width < innerWidth;
  Object.assign(tipEl.style, { left: `${right ? r.right + 10 : Math.max(8, r.left - b.width - 10)}px`, top: `${clamp(r.top + r.height / 2 - b.height / 2, 8, innerHeight - b.height - 8)}px` });
}
const words = (l) => { const w = l.map((x) => String(typeof x === 'function' ? '' : x).toLowerCase()); return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0] || ''; };
const hints = (d) => ({ onpointerenter: (e) => tip(e.currentTarget, d), onpointerleave: untip, onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) tip(e.currentTarget, d); }, onblur: untip });
// something set up under Data, still shown when it's gone from there
const dbPick = (v, options, set) => select({ value: v, ...(options.some((o) => !o[0]) ? {} : { ph: 'Choose…' }), options: [...options, ...(v && !options.some((o) => o[0] === v) ? [[v, `${v} (gone)`]] : [])], set });
const tile = (t, d, p) => h('button', { class: `lg-tile is-${d.g}`, 'aria-description': d.say, ...hints(d), oncontextmenu: (e) => { if (t !== 'own' || !p.step) return; e.preventDefault(); untip(); ownMenu({ x: e.clientX, y: e.clientY }, p.step); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); untip(); add(t, undefined, undefined, null, p); } }, onpointerdown: (e) => {
  if (e.button) return; let ghost;
  drag(e, { cursor: 'grabbing', move: (dx, dy, ev) => { if (!ghost && Math.hypot(dx, dy) < 5) return; untip(); ghost ||= document.body.appendChild(h('div', { class: 'ghost' }, icon(d.i, 15), d.l)); ghost.style.left = `${ev.clientX + 10}px`; ghost.style.top = `${ev.clientY + 10}px`; },
    up: (dx, dy, ev) => { ghost?.remove(); if (!ghost) return add(t, undefined, undefined, null, p); const r = area.getBoundingClientRect(); if (ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom) { const [x, y] = toWorld(ev.clientX, ev.clientY); add(t, x - 20, y - 16, null, p); } } });
} }, icon(d.i, 15), h('span', {}, d.l));

// ---- values
const valueDialog = (v, then, first) => openValue({ graph, edit, rename }, v, then, first);
const rename = (nodes, from, to) => nodes.forEach((n) => { for (const [k, v] of Object.entries(n.p)) if (typeof v === 'string' && !['code', 'err'].includes(k)) n.p[k] = v.replace(/\{([^{}]+)\}/g, (all, x) => { const [, name, as = ''] = /^\s*(.+?)(\s+as\s+\w+)?\s*$/i.exec(x) || []; const low = name?.toLowerCase(), was = from.toLowerCase(); return low === was ? `{${to}${as}}` : low?.startsWith(`${was}.`) ? `{${to}${name.slice(from.length)}${as}}` : all; }); });
const uses = (text, name) => { const t = String(text).toLowerCase(), k = `{${name.toLowerCase()}`; return t.includes(`${k}}`) || t.includes(`${k} as `) || t.includes(`${k}.`); };
function dropValue(v) {
  const used = graph().nodes.filter((n) => shape(n)?.f.some((f) => (f.t === 'var' ? n.p[f.k] === v.id : [n.p[f.k], n.p[f.k + PART]].some((x) => typeof x === 'string' && uses(x, v.name))))).length;
  edit((l) => { l.vars = l.vars.filter((x) => x.id !== v.id); }); toast(used ? `${v.name} is gone, but ${used} step${used > 1 ? 's' : ''} still use${used > 1 ? '' : 's'} it.` : `${v.name} is gone.`, ['Undo', st.doUndo]);
}

// ---- cards
function draw() {
  const active = document.activeElement?.closest?.('.lg-card [data-f]'), key = active && [active.closest('.lg-card').dataset.id, active.dataset.f];
  const l = graph(), bad = new Map(), seen = new Map(); M.walk(st.root(), (n) => { seen.set(n.id, n); }); faults = logicProblems(st.page(), (id) => seen.get(id), state.project.pages); for (const b of faults) bad.set(b.id, [...(bad.get(b.id) || []), b]);
  const ids = new Set(l.nodes.map((n) => n.id)), plugs = new Map(), every1 = JSON.stringify([l.vars.map((v) => [v.id, v.name, v.type, v.cols]), state.project.pages.map((p) => p.name), theSite()]), shut = new Set(groups().filter((g) => g.shut).map((g) => g.id));
  for (const w of l.wires) for (const id of new Set([w.from, w.to])) { const at = plugs.get(id); at ? at.push(w) : plugs.set(id, [w]); }
  cards.forEach((c, id) => { if (!ids.has(id)) { c.el.remove(); cards.delete(id); sel.delete(id); writing.delete(id); } }); if (big && !writing.has(big.id)) shrink();
  const names = new Map([...seen].map(([id, n]) => [id, n.name])), grown = [], told = [...new Set(l.nodes.filter((n) => n.t === 'named' && n.p.name).map((n) => n.p.name))];
  for (const n of l.nodes) {
    const d = shape(n); if (!d) continue;
    const sig = JSON.stringify([n.t, writing.has(n.id) ? Object.entries(n.p).filter(([k]) => !['code', 'shape', 'err'].includes(k)) : n.p, (plugs.get(n.id) || []).map((w) => [w.from, w.port, w.to, w.into]), writing.has(n.id) ? '' : bad.get(n.id), d.f.filter((f) => f.t === 'el').map((f) => names.get(n.p[f.k])), writing.has(n.id), big?.id === n.id, n.t === 'call' && told]) + (d.note ? '' : every1);
    let c = cards.get(n.id);
    if (!c || c.sig !== sig) { const el = card(n, d, l, bad.get(n.id), names); c ? c.el.replaceWith(el) : world.append(el); if (c && !writing.has(n.id)) grown.push([n, c.h]); c = { el, sig, h: c?.h }; cards.set(n.id, c); }
    c.x = n.x; c.y = n.y; seatCard(c); const away = shut.has(n.g); if (c.el.hidden !== away) c.el.hidden = away;
  }
  drawGroups(names); pan(); sizeTitles(); if (fresh) { fresh = false; unstack(); } else grown.forEach(([n, h]) => makeRoom(n, h)); cards.forEach((c, id) => { if (!c.el.hidden && !writing.has(id)) c.h ??= c.el.offsetHeight; });
  if (key) { const f = cards.get(key[0])?.el.querySelector(`[data-f="${key[1]}"]`); if (f && !f.contains(document.activeElement)) (f.matches('input,select,textarea,button') ? f : f.querySelector('input,select,textarea,button'))?.focus({ preventScroll: true }); }
  const has = JSON.stringify([st.page().id, l.vars, groups().map((g) => [g.id, g.name, g.color]), (state.project.steps || []).map((s) => [s.id, s.name, s.nodes.length, shapeOf(s)]), mine().map((n) => n.p.code), spare().map((x) => [x.id, x.name, x.group]), every(), live.on]);
  if (sided !== has || sideFor !== state.project || !side.firstChild) { sided = has; sideFor = state.project; drawSide(); } faultButton(); area.classList.toggle('none', !l.nodes.length); if (live.on && !l.nodes.length) stopLive();
  area.querySelector('.lg-empty')?.remove(); if (!l.nodes.length) area.append(h('div', { class: 'lg-empty' }, h('strong', {}, 'Make this page do something'), h('p', {}, 'The easy way is to choose something on your page and say what it does. Webby puts the steps here for you.'), h('div', {}, h('button', { class: 'btn primary', onclick: () => st.emit('does') }, icon('mouse-pointer-click', 15), 'Start from the page')), h('p', {}, 'Or add something ready-made, with its own section to try straight away.'), [EVERYDAY, STARTERS].map((l) => h('div', {}, l.map((s) => h('button', { class: 'btn', onclick: () => useStarter(s) }, icon(s.icon, 15), s.name))))));
  place(); if (live.on) paintLive();
}
function card(n, d, l, problems = [], names) {
  if (d.note) return noteCard(n);
  const id = n.id, put = (k, v, key) => edit((g) => { const x = g.nodes.find((q) => q.id === id); if (!x) return; if (x.t === 'named' && k === 'name') retell(g, x, v); x.p[k] = v; }, key);
  const into = (k) => l.wires.find((w) => w.to === id && w.into === k), used = (p) => l.wires.some((w) => w.from === id && w.port === p);
  const port = (dir, kind, k, label, on) => h('button', { class: `lg-pt p${dir} ${kind} ${on ? 'on' : ''}`, title: `${label}${dir === 'out' ? ': drag to connect' : ''}`, 'aria-label': `${d.l}, ${label}`, 'data-port': k, 'data-dir': dir, 'data-kind': kind, 'data-f': `${dir}-${k}`, onpointerdown: (e) => { if (!e.button) { e.stopPropagation(); pull(e, id, k, dir, kind); } }, onkeydown: (e) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); join(id, k, dir, kind); } } });
  const field = (f) => {
    const v = n.p[f.k] ?? f.d, w = f.t === 'val' && into(f.k), name = typeof f.l === 'function' ? f.l(n.p) : f.l; let c;
    if (w) { const from = nodeAt(w.from); const as = n.p[f.k + PART], says = from ? shape(from).gives.find((g) => g[0] === w.port)?.[1] || shape(from).l : ''; c = h('button', { class: 'lg-from', title: as ? `Uses ${as} of “${says}”` : `Uses all of “${says}”. Click to use one part of it`, onclick: (e) => partMenu(e.currentTarget, as, (x) => edit((g) => { const q = g.nodes.find((y) => y.id === id); if (x) q.p[f.k + PART] = x; else delete q.p[f.k + PART]; })) }, icon(as ? 'filter' : 'link', 12), h('span', { class: 'clip' }, as || says)); } else if (f.t === 'val' || f.t === 'text') { c = text({ value: v, ph: f.ph || '', set: (x) => put(f.k, x) }); if (f.file) c = h('div', { class: 'lg-file' }, c, iconBtn('folder-open', 'Choose a file', async () => { const a = await pickAsset(f.file); if (a) put(f.k, a); }, { size: 14 })); }
    else if (f.t === 'pick') c = select({ value: v, options: f.o, set: (x) => put(f.k, x) });
    else if (f.t === 'color') c = color({ value: v, set: (x) => put(f.k, x, `${id}:${f.k}`), clear: false });
    else if (f.t === 'screen') c = screenSelect(v, (x) => put(f.k, x), () => { cards.get(id).sig = ''; soon(); });
    else if (f.t === 'dbtable') c = dbPick(v, theSite().tables.map((t) => [t.name, t.name.replace(/_/g, ' ')]), (x) => put(f.k, x));
    else if (f.t === 'dbcol') c = dbPick(v, [['', f.none], ...(f.id ? [['id', 'Row id']] : []), ...dbFields(n.p.table).map((x) => [x.name, x.name.replace(/_/g, ' ')])], (x) => put(f.k, x));
    else if (f.t === 'way') c = dbPick(v, theSite().ways, (x) => put(f.k, x));
    else if (f.t === 'page') c = select({ value: v, options: [['again', 'Start this page again'], ...state.project.pages.map((p) => [`page:${p.id}`, p.name]), ['url', 'A web address']], set: (x) => put(f.k, x) });
    else if (f.t === 'var') c = select({ value: v && l.vars.some((x) => x.id === v) ? v : '', ph: 'Choose…', options: [...l.vars.filter((x) => !f.kind || x.type === f.kind).map((x) => [x.id, x.name]), ['+', f.kind ? 'New table…' : 'New value…']], set: (x) => { if (x !== '+') return put(f.k, x); cards.get(id).sig = ''; soon(); valueDialog(null, (made) => put(f.k, made.id), f.kind); } });
    else if (f.t === 'cases') c = chips(String(v ?? ''), (x) => put(f.k, x));
    else if (f.t === 'told') { const all = [...new Map(l.nodes.filter((x) => x.t === 'named' && x.p.name).map((x) => [x.p.name.trim().toLowerCase(), x.p.name])).values()], hit = all.find((x) => x.trim().toLowerCase() === String(v).trim().toLowerCase()); c = select({ value: hit || v, ph: 'Choose…', options: [...(v && !hit ? [[v, `${v} (missing)`]] : []), ...all.map((x) => [x, x]), ['\n', 'New steps…']], set: (x) => (x === '\n' ? newTold(id) : put(f.k, x)) }); }
    else if (f.t === 'col') { const cs = l.vars.find((x) => x.id === n.p.var)?.cols || []; c = select({ value: v, options: [...(f.none ? [['', f.none]] : []), ...(f.any ? [['*', f.any]] : []), ...(f.none ? [] : [['id', 'id']]), ...cs.map((x) => [x, x]), ...(v && v !== '*' && v !== 'id' && !cs.includes(v) ? [[v, `${v} (gone)`]] : [])], set: (x) => put(f.k, x) }); }
    else c = h('button', { class: `in lg-el ${names.get(v) ? '' : 'dimtext'}`, onclick: (e) => elementMenu(e.currentTarget, (x) => put(f.k, x), !!f.ph && v) }, h('span', { class: 'clip' }, names.get(v) || f.ph || 'Choose…'), icon('chevron-down', 13));
    (c.matches('.lg-file') ? c.firstChild : c.matches('.lg-chips') ? c.lastChild : c).dataset.f = f.k; if (name) (c.matches('input,select,button') ? c : c.querySelector('input,select,button') || c).setAttribute('aria-label', name);
    const wrong = problems.find((b) => b.k === f.k);
    return h('div', { class: `lg-row ${name ? '' : 'bare'} ${wrong ? 'wrong' : ''}`, title: wrong?.text, 'data-row': f.k }, f.t === 'val' ? port('in', 'val', f.k, name || 'Value', !!w) : null, name ? h('span', { class: 'lg-lb' }, name) : null, c);
  };
  // several of the same thing, one under another
  const more = moreSay(n), count = extras(n), fields = (l) => [l.map((f, i) => { const r = field(f); if (!f.of || l[i - 1]?.of === f.of) return r; return [h('div', { class: `lg-of ${f.of === 1 && !i ? 'first' : ''}` }, iconBtn('x', 'Take this one out', () => edit((g) => dropMore(g, g.nodes.find((q) => q.id === id), f.of)), { size: 12 })), r]; }),
    more && count < 40 ? h('button', { class: 'lg-more', 'data-f': 'more', onclick: () => edit((g) => addMore(g.nodes.find((q) => q.id === id))) }, more) : null];
  const outs = (list, kind) => list.map(([k, label]) => h('div', { class: `lg-out ${kind}`, 'data-gives': kind === 'val' ? k : undefined }, h('span', {}, label), port('out', kind, k, label, used(k))));
  return h('div', { class: `lg-card is-${d.g} ${sel.has(id) ? 'on' : ''} ${writing.has(id) && big?.id !== id ? 'wide' : ''}`, 'data-id': id, role: 'group', 'aria-label': d.l, tabIndex: 0, onpointerdown: (e) => lift(e, id), onfocus: (e) => { if (e.target === e.currentTarget && !sel.has(id) && e.currentTarget.matches(':focus-visible')) choose([id]); } },
    h('header', {}, d.takes ? port('in', 'flow', 'in', 'Start here', !!into('in')) : null, h('span', { class: 'lg-ic', ...hints(d) }, icon(d.i, 15)), h('strong', {}, d.l), n.t === 'code' && !writing.has(id) ? iconBtn('pencil', 'Change the code', () => openStep(id), { size: 13 }) : null, n.t === 'code' && !writing.has(id) ? iconBtn('maximize-2', 'Change the code in a big window', () => openStep(id, true), { size: 13 }) : null, n.t === 'own' ? iconBtn('pencil', 'Open it up to change it', () => openOwn(id), { size: 13 }) : null, problems.length ? h('span', { class: `lg-bad ${problems.every((b) => b.soft) ? 'soft' : ''}`, title: problems.map((b) => b.text).join('\n') }, icon(problems.every((b) => b.soft) ? 'info' : 'triangle-alert', 14)) : null),
    big?.id === id ? h('p', { class: 'hint lg-away' }, 'Open in the big window') : writing.has(id) ? writing.get(id).el : null, fields(visible(n)), outs(d.out, 'flow'), outs(d.gives, 'val'));
}
// which part of what comes in along a line to use
function partMenu(at, now, set) {
  const i = h('input', { class: 'in', value: now || '', placeholder: '{this.name}', 'aria-label': 'Part to use', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); use(); } } }), use = () => { const v = i.value.trim(); closePopover(); set(/^[^{}]+$/.test(v) && /^[\p{L}\p{N}_ .-]+$/u.test(v) ? `{this.${v.replace(/^this\./i, '')}}` : v); };
  popover(at, h('div', { class: 'lg-part' }, h('strong', {}, 'Use one part of it'), i, h('p', { class: 'hint' }, 'For an answer with a name in it, type name. You can mix in words too, such as Hello {this.name}.'), h('div', {}, h('button', { class: 'btn small', onclick: () => { closePopover(); set(''); } }, 'Use all of it'), h('button', { class: 'btn small primary', onclick: use }, 'Use this'))), { width: 270 }); i.focus(); i.select();
}
// ---- comments: words beside the steps, which do nothing
function noteCard(n) {
  const id = n.id, change = (k, key) => (v) => edit((l) => { const x = l.nodes.find((q) => q.id === id); if (x) { if (v) x.p[k] = v; else delete x.p[k]; } }, key), wide = clamp(Number(n.p.w) || 260, 160, 720);
  const words = h('textarea', { 'data-f': 'v', rows: 2, value: n.p.v || '', placeholder: 'Write a comment…', 'aria-label': 'Comment', spellcheck: true, onchange: (e) => change('v')(e.target.value), onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.target.blur(); } } });
  const el = h('div', { class: `lg-card lg-note ${sel.has(id) ? 'on' : ''}`, 'data-id': id, role: 'group', 'aria-label': 'Comment', tabIndex: 0, style: { '--g': TINTS[n.p.c] || TINTS.yellow, width: `${wide}px` }, onpointerdown: (e) => lift(e, id), onfocus: (e) => { if (e.target === e.currentTarget && !sel.has(id) && e.currentTarget.matches(':focus-visible')) choose([id]); } },
    h('header', {}, icon('message-square', 13), h('span', { class: 'grow' }), iconBtn('palette', 'Colour', (e) => tints(e.currentTarget, change('c')), { size: 13 })), words,
    h('span', { class: 'lg-wide', title: 'Drag to make it wider', onpointerdown: (e) => { if (e.button) return; e.stopPropagation(); let w = wide; drag(e, { cursor: 'ew-resize', move: (dx) => { w = Math.round(clamp(wide + dx / view.z, 160, 720)); el.style.width = `${w}px`; placeGroups(); }, up: () => { if (w !== wide) change('w')(w); } }); } }));
  return el;
}
// beside what's chosen, or in the middle of what's showing
function comment(at) {
  const l = at ? [] : chosen(), g = at ? groupUnder(...at) : l.length && l.every((n) => n.g === l[0].g) && !shutIn(l[0]) ? l[0].g : null, id = uid(), r = area.getBoundingClientRect(); let [x, y] = at || (l.length ? [Math.min(...l.map((n) => n.x)), Math.min(...l.map((n) => n.y)) - 110] : toWorld(r.left + r.width / 2 - 130, r.top + r.height / 3));
  while (graph().nodes.some((n) => Math.abs(n.x - x) < 24 && Math.abs(n.y - y) < 24)) { x += 28; y += 28; }
  edit((q) => q.nodes.push({ id, t: 'note', x: Math.round(x), y: Math.round(y), p: {}, ...(g ? { g } : {}) })); draw(); choose([id]); cardIntoView(id); cards.get(id)?.el.querySelector('textarea').focus({ preventScroll: true });
}
// a short list written as tags
function chips(v, set) {
  const all = v.split(',').map((x) => x.trim()).filter(Boolean), add = (t) => { const got = t.split(',').map((x) => x.trim()).filter((x, i, l) => x && l.indexOf(x) === i && !all.some((y) => y.toLowerCase() === x.toLowerCase())); if (got.length) set([...all, ...got].join(', ')); };
  const i = h('input', { 'data-f': 'cases', placeholder: 'Add…', 'aria-label': 'Add something it could be', onkeydown: (e) => { if (['Enter', ','].includes(e.key)) { e.preventDefault(); const t = i.value; i.value = ''; add(t); } else if (e.key === 'Backspace' && !i.value && all.length) { e.preventDefault(); set(all.slice(0, -1).join(', ')); } }, onchange: () => { const t = i.value; i.value = ''; add(t); } });
  return h('div', { class: 'in lg-chips' }, all.map((x) => h('span', {}, x, h('button', { title: `Remove ${x}`, 'aria-label': `Remove ${x}`, onclick: () => set(all.filter((y) => y !== x).join(', ')) }, icon('x', 11)))), i);
}
// ---- writing a step in code: the card opens up, and folds away again when it's done
const writing = new Map(); let big = null;
// the same editor, in a window of its own
function shrink() { big?.el.remove(); big = null; }
function grow(id) {
  const w = writing.get(id); if (!w) return; const was = big?.id === id; shrink(); w.size.replaceChildren(icon(was ? 'maximize-2' : 'minimize-2', 15)); w.size.title = was ? 'Big window' : 'Back to the small box'; w.size.setAttribute('aria-label', w.size.title);
  if (!was) { const el = h('div', { class: 'dim', onpointerdown: (e) => { if (e.target === el) closeStep(id); } }, h('div', { class: 'dialog lg-big', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Custom code' }, h('header', {}, icon('braces', 16), h('h2', {}, shape(nodeAt(id)).l), iconBtn('x', 'Done', () => closeStep(id))), h('div', { class: 'lg-both' }, w.el))); big = { id, el }; document.body.append(el); }
  draw(); w.ed?.focus(); if (was) requestAnimationFrame(() => { cardIntoView(id); wires(); });
}
// the guide sits beside the code, so both can be read
function guide(id) {
  if (big?.id !== id) grow(id); const both = big?.el.querySelector('.lg-both'), w = writing.get(id); if (!both) return; const old = both.querySelector('.cg'); if (old) { old.remove(); return w.ed.focus(); }
  const use = (code, whole) => {
    const v = w.ed.view, doc = v.state.doc, at = v.state.selection.main; let { from, to } = at, text = code;
    if (whole) { from = 0; to = doc.length; } else if (!from && !to && /\{[ \t]*\n/.test(doc.toString())) { const open = /\{[ \t]*\n/.exec(doc.toString()); from = to = open.index + open[0].length; text = `  ${code}\n`; } else { const line = doc.lineAt(from), empty = !line.text.trim(); if (from === to) { from = to = empty ? line.from : line.to; const pad = /^\s*/.exec(empty && line.number > 1 ? doc.line(line.number - 1).text : line.text)[0], deep = empty && line.number > 1 && /\{\s*$/.test(doc.line(line.number - 1).text) || !empty && /\{\s*$/.test(line.text) ? '  ' : ''; if (empty) to = line.to; text = `${empty ? '' : '\n'}${pad || (line.number > 1 || !empty) && '  ' || ''}${pad ? deep : ''}${code}`; } }
    v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, scrollIntoView: true }); w.ed.focus();
  };
  both.append(codeGuide(use, () => guide(id))); both.querySelector('.cg input').focus();
}
async function openStep(id, wide) {
  const n = nodeAt(id); if (!n || writing.has(id)) return;
  const size = iconBtn('maximize-2', 'Big window', () => grow(id), { size: 15 }), box = h('div', { class: 'cm-host' }), say = h('p', { class: 'lg-io', role: 'status' }), w = { size, el: h('div', { class: 'lg-code', onpointerdown: (e) => e.stopPropagation(), oncontextmenu: (e) => e.stopPropagation(), onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeStep(id); } else if ((e.ctrlKey || e.metaKey) && ['Enter', 's'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); closeStep(id); } } }, box, say, h('footer', {}, h('span', { class: 'hint grow' }, 'The names in the brackets are its inputs. What it returns are its outputs.'), iconBtn('book-open', 'Code guide', () => guide(id), { size: 15 }), size, h('button', { class: 'btn small primary', onclick: () => closeStep(id) }, 'Done'))) };
  writing.set(id, w); if (wide) grow(id); else draw(); choose([id]);
  const { createEditor } = await import('./vendor/codemirror.js'); let turn = 0;
  const look = async () => { const me = ++turn, r = await readCode(w.ed.get()); if (me !== turn) return; if (!r.err && big?.id === id) big.el.querySelector('h2').textContent = r.l; say.classList.toggle('bad', !!r.err); say.replaceChildren(...(r.err ? [icon('triangle-alert', 13), r.err] : [h('b', {}, 'In '), r.ins.map((x) => x.l).join(', ') || 'nothing', h('b', {}, ' Out '), [...(r.outs.length > 1 || r.outs[0][0] !== 'out' ? r.outs.map((o) => `${o[1]} →`) : []), ...r.gives.map((g) => g[1])].join(', ') || 'nothing'])); if (writing.get(id) === w && w.ed.get() !== (nodeAt(id)?.p.code || SAMPLE)) keep(id, w.ed.get(), r); };
  if (writing.get(id) !== w) return; w.ed = createEditor(box, look); w.ed.set(n.p.code || SAMPLE, 'js', false); look(); w.ed.focus(); if (big?.id !== id) requestAnimationFrame(() => { cardIntoView(id); wires(); });
}
// saved as it's typed, so nothing is lost by leaving
function keep(id, code, r) { edit((l) => { const x = l.nodes.find((q) => q.id === id); if (!x) return; x.p.code = code; if (r.err) { x.p.err = r.err; return; } delete x.p.err; const { err, ...s } = r; x.p.shape = s; }, `code:${id}`); }
async function closeStep(id) {
  const w = writing.get(id), n = nodeAt(id); if (!w?.ed || !n) { writing.delete(id); shrink(); return soon(); }
  const code = w.ed.get(), r = await readCode(code); writing.delete(id); shrink(); document.activeElement?.blur?.();
  if (code !== n.p.code || !n.p.shape) keep(id, code, r);
  let lost = 0; if (r.err) { soon(); return toast('It still has a mistake, so it won’t run yet.'); }
  const x = nodeAt(id); if (!x) return;
    // lines stay on the dots that are still there
    const d = shape(x), stays = (q) => (q.from !== id || d[q.into === 'in' ? 'out' : 'gives'].some((o) => o[0] === q.port)) && (q.to !== id || q.into === 'in' || d.f.some((f) => f.k === q.into)), l = graph(); lost = l.wires.filter((q) => !stays(q)).length; if (lost) edit((g) => { g.wires = g.wires.filter(stays); });
  soon(); if (lost) toast(`${lost} line${lost > 1 ? 's' : ''} came off, because ${lost > 1 ? 'those dots are' : 'that dot is'} gone.`, ['Undo', st.doUndo]);
}
function cardIntoView(id) { const c = cards.get(id); if (!c) return; const a = area.getBoundingClientRect(), r = c.el.getBoundingClientRect(), dx = r.right > a.right - 20 ? a.right - 20 - r.right : 0, dy = r.bottom > a.bottom - 70 ? Math.max(a.bottom - 70 - r.bottom, a.top + 20 - r.top) : 0; if (dx || dy) { view.x += dx; view.y += dy; place(); } }
export function elementMenu(at, set, clear, from) {
  const list = h('div', { class: 'scrolly lg-els' });
  const fill = (q = '') => { const out = []; const go = (n, deep) => (n.children || []).forEach((c) => { if (!q || c.name.toLowerCase().includes(q)) out.push(h('button', { style: { paddingLeft: `${9 + (q ? 0 : deep * 12)}px` }, onclick: () => { closePopover(); set(c.id); } }, icon(M.TYPES[c.type]?.icon || 'square', 14), h('span', { class: 'clip' }, c.name))); go(c, deep + 1); }); go(st.root(), 0); list.replaceChildren(...out); };
  fill();
  popover(at, [h('div', { class: 'menu' }, h('button', { onclick: () => { closePopover(); pickOnPage(set, from); } }, icon('mouse-pointer-click', 15), 'Point at it on the page'), from && from !== st.root() ? h('button', { onclick: () => { closePopover(); set(from.id); } }, icon('scan', 15), 'This element') : null, clear ? h('button', { onclick: () => { closePopover(); set(''); } }, icon('x', 15), 'None') : null), h('input', { class: 'in', placeholder: 'Search layers', oninput: (e) => fill(e.target.value.trim().toLowerCase()) }), list], { width: 250 });
}
let banner;
function pickOnPage(set, from) {
  picking = set; back = from && from.id; if (!from) st.emit('logic', false); st.select([]);
  banner = h('div', { class: 'lg-pick', role: 'status' }, icon('mouse-pointer-click', 15), 'Click the element on the page', h('button', { class: 'btn small', onclick: () => cancelPick() }, 'Cancel')); document.body.append(banner);
}
function donePicking(id) { const set = picking, to = back; picking = back = null; banner?.remove(); if (id) set(id); if (!to) return st.emit('logic', true); setTimeout(() => st.select(to === st.root().id ? [] : to)); }
export function cancelPick() { if (!picking) return false; donePicking(null); return true; }
export function dropPick() { picking = back = null; banner?.remove(); }

// ---- moving and choosing
function choose(ids) { sel = new Set(ids); wire = null; cards.forEach((c, id) => c.el.classList.toggle('on', sel.has(id))); lightGroups(); lightWires(); }
function lift(e, id) {
  if (e.button || e.target.closest('input,select,textarea,button,.lg-code')) return;
  if (e.shiftKey || e.ctrlKey) { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); choose(s); if (!s.has(id)) return; } else if (!sel.has(id)) choose([id]);
  document.activeElement?.blur?.(); area.focus?.();
  carry(e, id);
}
function carry(e, held) {
  const from = [...sel].map((k) => [k, nodeAt(k).x, nodeAt(k).y]), was = held && apart([...sel]); let dx = 0, dy = 0;
  drag(e, { cursor: 'grabbing', move: (x, y) => { dx = Math.round(x / view.z); dy = Math.round(y / view.z); from.forEach(([k, X, Y]) => { const c = cards.get(k); if (c) { c.x = X + dx; c.y = Y + dy; } }); homing = held && (dx || dy) ? homes([...sel], held, was) : null; pan(); from.forEach(([k]) => { const c = cards.get(k); if (c) seatCard(c); }); placeGroups(); moveWires(sel); }, up: () => { const to = homing; homing = null; if (dx || dy) edit((l) => from.forEach(([k, X, Y]) => { const n = l.nodes.find((q) => q.id === k); if (n) { n.x = X + dx; n.y = Y + dy; if (to?.has(k)) setGroup(n, to.get(k)); } })); else place(); } });
}
function lasso(e) {
  const box = area.appendChild(h('div', { class: 'lg-lasso' })), r = area.getBoundingClientRect();
  drag(e, { move: (dx, dy, ev) => { const x = Math.min(e.clientX, ev.clientX), y = Math.min(e.clientY, ev.clientY); Object.assign(box.style, { left: `${x - r.left}px`, top: `${y - r.top}px`, width: `${Math.abs(dx)}px`, height: `${Math.abs(dy)}px` }); },
    up: () => { const b = box.getBoundingClientRect(), hit = (el) => { const q = el.getBoundingClientRect(); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; }; box.remove(); choose([...[...cards].filter(([, c]) => hit(c.el)).map(([id]) => id), ...groups().filter((g) => g.shut && hit(frames.get(g.id).el)).flatMap((g) => members(g.id).map((n) => n.id))]); } });
}
// glides to a size, keeping what's under the pointer where it is
let zoom = null, saidZ = 0;
function zoomTo(z, x, y) {
  const going = zoom?.view === view; zoom = { z, x, y, view, at: going ? zoom.at : performance.now() }; if (going) return;
  const step = (now) => {
    if (!zoom || zoom.view !== view) { zoom = null; return; }
    const far = Math.log(zoom.z / view.z), done = Math.abs(far) < 0.002 || matchMedia('(prefers-reduced-motion: reduce)').matches, to = done ? zoom.z : view.z * Math.exp(far * (1 - Math.exp(-Math.min(64, Math.max(1, now - zoom.at)) / 45))), k = to / view.z;
    view.x = zoom.x - (zoom.x - view.x) * k; view.y = zoom.y - (zoom.y - view.y) * k; view.z = to; zoom.at = now; pan(); if (done) zoom = null; else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// only the titles of groups need to know the size, so nothing else is worked out again
function sizeTitles() { saidZ = clamp(view.z, 0.16, 1); frames.forEach((f) => f.el.style.setProperty('--z', saidZ)); world.classList.toggle('far', view.z < 0.75); }
// moving the view leaves the cards and lines alone, so big graphs stay smooth
function pan() {
  views.set(st.page().id, view); world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  area.style.backgroundPosition = `${view.x}px ${view.y}px`; area.style.backgroundSize = `${28 * view.z}px ${28 * view.z}px`;
  if (saidZ !== clamp(view.z, 0.16, 1)) sizeTitles();
}
const seatCard = (c) => { const at = `${c.x} ${c.y}`; if (c.el.webbyAt !== at) { c.el.webbyAt = at; c.el.style.left = `${c.x}px`; c.el.style.top = `${c.y}px`; } };
function place() { pan(); cards.forEach(seatCard); placeGroups(); wires(); }
export function fitLogic() {
  if (!open || !cards.size) return; fitTo([...[...cards.values()].filter((c) => !c.el.hidden).map((c) => ({ x: c.x, y: c.y, w: c.el.offsetWidth, h: c.el.offsetHeight })), ...[...frames.values()].filter((f) => f.box).map((f) => f.box)]);
}
function fitTo(l) {
  if (!l.length) return; const x0 = Math.min(...l.map((c) => c.x)), y0 = Math.min(...l.map((c) => c.y)), x1 = Math.max(...l.map((c) => c.x + c.w)), y1 = Math.max(...l.map((c) => c.y + c.h)), W = area.clientWidth, H = area.clientHeight - 60;
  const z = clamp(Math.min((W - 80) / (x1 - x0), (H - 60) / (y1 - y0)), 0.04, 1); view = { z, x: (W - (x1 - x0) * z) / 2 - x0 * z, y: (H - (y1 - y0) * z) / 2 + 10 - y0 * z }; place();
}

// ---- keeping steps off each other
// steps can get taller, by a choice made in them or by a newer Webby. The ones underneath move down
const boxOf = (n) => { const c = cards.get(n.id); return !c || n.t === 'note' || c.el.hidden || writing.has(n.id) ? null : { n, x: n.x, w: c.el.offsetWidth, h: c.el.offsetHeight }; };
function unstack() {
  const all = graph().nodes.map(boxOf).filter(Boolean).sort((a, b) => a.n.y - b.n.y);
  for (let i = 0; i < all.length; i++) { const a = all[i]; for (const b of all.slice(i + 1)) if (Math.abs(a.x - b.x) < a.w && b.n.y > a.n.y + 20 && b.n.y < a.n.y + a.h) moveTo(b, a.n.y + a.h + 20); all.sort((p, q) => p.n.y - q.n.y); }
}
function makeRoom(n, was) {
  const a = boxOf(n), c = cards.get(n.id); if (!a) return; c.h = a.h; if (!was || a.h <= was) return;
  const from = n.y + was, others = graph().nodes.map(boxOf).filter((b) => b && b.n !== n && Math.abs(a.x - b.x) < a.w && b.n.y >= from).sort((p, q) => p.n.y - q.n.y); let end = n.y + a.h;
  for (const b of others) { if (b.n.y >= end) break; moveTo(b, end + 20); end = b.n.y + b.h; }
}
const moveTo = (b, y) => { b.n.y = Math.round(y); const c = cards.get(b.n.id); if (c) c.y = b.n.y; };

// ---- what's wrong, and putting it right
function faultButton() {
  const b = area.querySelector('.lg-check'), hard = faults.filter((f) => !f.soft).length, all = faults.length; b.hidden = !all; b.classList.toggle('hard', hard > 0);
  b.replaceChildren(icon(hard ? 'triangle-alert' : 'info', 15), hard ? `${hard} to fix` : `${all} to look at`); b.title = 'Show what might not work';
}
function faultList(at) {
  const rows = [...faults].sort((a, b) => !!a.soft - !!b.soft);
  const left = leftovers(graph(), goneNow());
  popover(at, h('div', { class: 'scrolly lg-faults' }, leftIn(left) ? h('div', { class: 'lg-left' }, h('span', { class: 'grow' }, `${steps(left)} here ${leftIn(left) === 1 ? 'was' : 'were'} for something you deleted.`), h('button', { class: 'btn small', onclick: () => { closePopover(); clearLeftovers(); } }, 'Remove')) : null, rows.map((f) => h('div', { class: f.soft ? 'soft' : '' }, h('button', { class: 'grow', onclick: () => { closePopover(); showNode(f.id); } }, icon(f.soft ? 'info' : 'triangle-alert', 14), h('span', {}, f.text)), f.fix ? h('button', { class: 'btn small', onclick: () => { closePopover(); edit((l) => { const n = l.nodes.find((x) => x.id === f.id); if (n) n.p[f.in || f.k] = f.put; }); toast(`Changed to ${f.fix}.`, ['Undo', st.doUndo]); } }, `Use ${f.fix}`) : null))), { width: 360 });
}
const goneNow = () => { const here = new Set(); M.walk(st.root(), (n) => { here.add(n.id); }); return (id) => !here.has(id); }, leftIn = (l) => l.nodes.size + l.cut.length, steps = (l) => `${leftIn(l)} step${leftIn(l) === 1 ? '' : 's'}`;
function clearLeftovers() { const left = leftovers(graph(), goneNow()); if (!leftIn(left)) return; edit((l) => dropLeftovers(l, left)); toast(`Removed ${steps(left)}${left.vars.size ? ` and ${left.vars.size} value${left.vars.size === 1 ? '' : 's'}` : ''}.`, ['Undo', st.doUndo]); }
// after something's deleted: offer to take the steps that were for it too
export function offerLeftovers(ids, name) { const had = new Set(ids), left = leftovers(graph(), (id) => had.has(id)); if (leftIn(left)) toast(`${name} deleted. ${steps(left)} in Logic ${leftIn(left) === 1 ? 'was' : 'were'} only for it.`, ['Remove them too', clearLeftovers]); }
// renaming a "When told to" step takes its Tells with it
function retell(l, x, to) { const was = String(x.p.name || '').trim().toLowerCase(); if (!was || !to.trim() || l.nodes.some((n) => n !== x && n.t === 'named' && String(n.p.name).trim().toLowerCase() === was)) return; l.nodes.forEach((n) => { if (n.t === 'call' && String(n.p.name).trim().toLowerCase() === was) n.p.name = to; }); }
function newTold(id) {
  const l = graph(), from = nodeAt(id); let name = 'new steps'; for (let i = 2; l.nodes.some((n) => n.t === 'named' && n.p.name === name); i++) name = `new steps ${i}`;
  let y = from.y + (cards.get(id)?.el.offsetHeight || 120) + 60; while (l.nodes.some((n) => Math.abs(n.x - from.x) < 230 && n.y < y + 120 && n.y + (cards.get(n.id)?.el.offsetHeight || 120) > y)) y += 60;
  const made = uid(); edit((g) => { g.nodes.push({ id: made, t: 'named', x: from.x, y, p: { name } }); g.nodes.find((n) => n.id === id).p.name = name; });
  requestAnimationFrame(() => requestAnimationFrame(() => { choose([made]); cardIntoView(made); const i = cards.get(made)?.el.querySelector('input'); i?.focus(); i?.select(); }));
}
// typing { in a box offers the values there are
function suggestNames() {
  let box, input, list = [], on = 0; const shut = () => { box?.remove(); box = input = null; };
  const look = () => {
    const at = input.selectionStart, m = /\{([^{}]*)$/.exec(input.value.slice(0, at)); if (!m) return shut(); const way = /^\s*(.+?)\s+as\s+(\w*)$/i.exec(m[1]), q = (way ? way[2] : m[1]).trim().toLowerCase();
    const all = way ? WAYS.map(([w, l]) => ({ put: `${way[1]} as ${w}`, l: w, s: l })) : graph().vars.map((v) => ({ put: v.name, l: v.name, s: short(live.vars[v.id] ?? v.value) }));
    list = all.filter((x) => x.l.toLowerCase().includes(q)).sort((a, b) => b.l.toLowerCase().startsWith(q) - a.l.toLowerCase().startsWith(q)).slice(0, 8); if (!list.length) return box?.remove();
    on = clamp(on, 0, list.length - 1); box?.remove(); box = document.body.appendChild(h('div', { class: 'lg-names', role: 'listbox' }, list.map((x, i) => h('button', { class: i === on ? 'on' : '', role: 'option', tabIndex: -1, 'aria-selected': String(i === on), onpointerdown: (e) => { e.preventDefault(); take(x); } }, h('span', { class: 'grow clip' }, x.l), h('small', { class: 'clip' }, x.s)))));
    const r = input.getBoundingClientRect(), b = box.getBoundingClientRect(); Object.assign(box.style, { left: `${Math.min(r.left, innerWidth - b.width - 8)}px`, top: `${r.bottom + b.height + 8 > innerHeight ? r.top - b.height - 4 : r.bottom + 4}px` });
  };
  const take = (x) => {
    const i = input, at = i.selectionStart, from = i.value.lastIndexOf('{', at - 1), after = i.value.slice(at).replace(/^[^{}]*\}/, ''); i.value = `${i.value.slice(0, from)}{${x.put}}${after}`; const end = from + x.put.length + 2; i.setSelectionRange(end, end); shut();
    let told = false; i.addEventListener('change', () => { told = true; }, { once: true }); i.addEventListener('blur', () => { if (!told) i.dispatchEvent(new Event('change')); }, { once: true });
  };
  area.addEventListener('input', (e) => { const n = nodeAt(e.target.closest?.('.lg-card')?.dataset.id), f = n && visible(n).find((x) => x.k === e.target.dataset.f); if (f?.t !== 'val') return shut(); if (input !== e.target) on = 0; input = e.target; look(); });
  area.addEventListener('keydown', (e) => {
    if (!box?.isConnected || e.target !== input) return; const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) on = (on + d + list.length) % list.length; else if (['Enter', 'Tab'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); return take(list[on]); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return shut(); } else return;
    e.preventDefault(); e.stopPropagation(); look();
  }, true);
  area.addEventListener('focusout', (e) => { if (e.target === input) shut(); }); area.addEventListener('wheel', () => shut(), { passive: true });
}

// ---- the running page, drawn over the steps
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const goLabel = () => { const b = area.querySelector('.lg-go'); b.replaceChildren(icon(live.on ? 'square' : 'play', 14), live.on ? 'Stop' : 'Run'); b.classList.toggle('primary', !live.on); };
function paintLive(now) {
  if (!open) return; cards.forEach((c) => { c.dots = null; }); const flash = (e, frames, ms) => { if (e && !calm.matches) e.animate(frames, { duration: ms, easing: 'ease-out' }); };
  for (const n of graph().nodes) {
    const c = cards.get(n.id); if (!c) continue; const err = live.errs[n.id]; c.el.classList.toggle('went', live.on && live.trail.steps.has(n.id)); c.el.classList.toggle('next', live.on && live.at === n.id); c.el.classList.toggle('broke', !!err); err ? c.el.setAttribute('data-err', err) : c.el.removeAttribute('data-err');
    c.el.querySelectorAll('[data-gives]').forEach((r) => { const v = live.vals[`${n.id} ${r.dataset.gives}`]; v === undefined ? r.removeAttribute('data-now') : r.setAttribute('data-now', v === '' ? 'empty' : v); });
    if (now?.steps.has(n.id) && !c.el.hidden) flash(c.el, [{ outline: '3px solid var(--go)', outlineOffset: '3px' }, { outline: '3px solid transparent', outlineOffset: '3px' }], 700);
  }
  frames.forEach((f, id) => { const g = f.el.classList.contains('shut') && members(id); f.el.classList.toggle('next', !!g && g.some((n) => n.id === live.at)); if (g && now && g.some((n) => now.steps.has(n.id))) flash(f.el, [{ outline: '3px solid var(--go)' }, { outline: '3px solid transparent' }], 700); });
  paths.forEach((p, k) => { p.classList.toggle('went', live.on && live.trail.wires.has(k)); if (now?.wires.has(k)) flash(p, [{ strokeWidth: '6px', stroke: 'var(--go)' }, {}], 700); });
  tags.forEach(([t, k]) => saying(t, k)); const at = new Map(graph().vars.map((v) => [v.id, v])); side.querySelectorAll('[data-var]').forEach((s) => { const id = s.dataset.var, v = live.vars[id]; s.textContent = short(v ?? at.get(id)?.value); if (now?.vars.includes(id)) flash(s, [{ color: 'var(--go)' }, {}], 900); });
}
// bring a step into view without opening its group
function goSee(id) { const n = nodeAt(id); if (!n) return; const g = shutIn(n); if (g) return fitTo([frames.get(g.id).box]); const c = cards.get(id), z = Math.max(view.z, 0.8); view = { z, x: area.clientWidth * 0.3 - c.x * z, y: area.clientHeight * 0.3 - c.y * z }; place(); }
function follow(id) { const n = nodeAt(id), e = n && (shutIn(n) ? frames.get(n.g)?.el : cards.get(id)?.el); if (!e) return; const a = area.getBoundingClientRect(), r = e.getBoundingClientRect(); if (view.z < 0.5 || r.left < a.left + 10 || r.right > a.right - 10 || r.top < a.top + 10 || r.bottom > a.bottom - 60) goSee(id); }

// ---- groups: a named frame round some steps, which can fold up into one card
const TINTS = { blue: '#3b82f6', green: '#2f9e63', yellow: '#c98a00', red: '#d9485f', purple: '#8a5cf0', grey: '#7a808a' };
const frames = new Map(); let homing = null, naming = null;
const groups = () => graph().groups || [], members = (id) => graph().nodes.filter((n) => n.g === id), chosen = () => graph().nodes.filter((n) => sel.has(n.id));
const shutIn = (n) => n.g && groups().find((g) => g.id === n.g && g.shut), tint = (g) => ({ '--g': TINTS[g.color] || TINTS.blue });
const setGroup = (n, id) => { if (id) n.g = id; else delete n.g; };
const tidy = (l) => {
  // the part to use goes when its line does
  const kept = l.nodes.filter((n) => Object.keys(n.p).some((k) => k.endsWith(PART))); if (kept.length) { const fed = new Set(l.wires.map((w) => `${w.to} ${w.into}${PART}`)); kept.forEach((n) => Object.keys(n.p).forEach((k) => { if (k.endsWith(PART) && !fed.has(`${n.id} ${k}`) && shape(n)?.f.every((f) => f.k !== k)) delete n.p[k]; })); }
  if (!l.groups) return; const used = new Set(l.nodes.map((n) => n.g)); l.groups = l.groups.filter((g) => used.has(g.id)); if (!l.groups.length) delete l.groups; };
const editGroup = (id, fn, key) => edit((l) => { const g = l.groups?.find((x) => x.id === id); if (g) fn(g, l); }, key);
const fold = (id, on) => { editGroup(id, (g) => { if (on) g.shut = true; else delete g.shut; }); };
function group() {
  if (!sel.size) return toast('Choose some steps first. Hold Shift and drag around them.');
  const id = uid(), used = groups().map((g) => g.color), color = Object.keys(TINTS).find((c) => !used.includes(c)) || Object.keys(TINTS)[groups().length % 6];
  naming = id; edit((l) => { (l.groups ||= []).push({ id, name: 'Group', color }); l.nodes.forEach((n) => { if (sel.has(n.id)) n.g = id; }); });
}
function ungroup() { edit((l) => l.nodes.forEach((n) => { if (sel.has(n.id)) delete n.g; })); }
function groupMenu(at, id) {
  const g = groups().find((x) => x.id === id), all = members(id).map((n) => n.id); choose(all);
  menu(at, [g.step ? ['Save the step', () => saveStep(id), { icon: 'package' }] : ['Make one step', () => { choose(all); saveStep(); }, { icon: 'package' }], '-', [g.shut ? 'Open' : 'Fold up', () => fold(id, !g.shut), { icon: g.shut ? 'maximize-2' : 'minimize-2' }], ['Rename', () => { naming = id; draw(); }, { icon: 'pencil' }], ['Colour', () => tints(at, (k) => editGroup(id, (x) => { x.color = k; })), { icon: 'palette' }], ['Duplicate', () => { copy(); paste(); }, { icon: 'copy', key: 'Ctrl D' }], '-', ['Ungroup', ungroup, { icon: 'ungroup', key: 'Ctrl Shift G' }], ['Delete with its steps', remove, { danger: true, icon: 'trash-2', key: 'Del' }]]);
}
const tints = (at, set) => popover(at, h('div', { class: 'lg-tints' }, Object.entries(TINTS).map(([k, v]) => h('button', { style: { background: v }, title: k, 'aria-label': k, onclick: () => { closePopover(); set(k); } }))), { width: 'auto' });
function showGroup(id) { choose(members(id).map((n) => n.id)); const b = frames.get(id)?.box; if (b) fitTo([b]); }
const lightGroups = () => { area.querySelectorAll('.lg-gbtn, .lg-obtn').forEach((b) => { b.hidden = !sel.size; }); const some = new Set(), not = new Set(); for (const n of graph().nodes) if (n.g) (sel.has(n.id) ? some : not).add(n.g); frames.forEach((f, id) => f.el.classList.toggle('on', some.has(id) && !not.has(id))); };
// what a folded group is joined to outside: one dot for each
function edges(id) {
  const l = graph(), inn = new Set(members(id).map((n) => n.id)), ins = new Map(), outs = new Map();
  const say = (n) => (['named', 'call'].includes(n.t) ? n.p.name : '') || shape(n)?.l || '';
  for (const w of l.wires) {
    if (inn.has(w.to) && !inn.has(w.from)) { const n = nodeAt(w.to); ins.set(`${w.to} ${w.into}`, [w.into === 'in' ? 'flow' : 'val', say(n)]); }
    if (inn.has(w.from) && !inn.has(w.to)) { const n = nodeAt(w.from), s = shape(n), o = [...s.out, ...s.gives].find((x) => x[0] === w.port)?.[1]; outs.set(`${kindOf(w)}/${w.from} ${w.port}`, [kindOf(w), !o || o === 'Next' ? say(n) : `${say(n)}: ${o}`]); }
  }
  return { ins: [...ins], outs: [...outs] };
}
function drawGroups() {
  const list = groups(); frames.forEach((f, id) => { if (!list.some((g) => g.id === id)) { f.el.remove(); frames.delete(id); } });
  for (const g of list) {
    const all = members(g.id).filter((n) => n.t !== 'note'), e = g.shut ? edges(g.id) : null, sig = JSON.stringify([g, all.length, e, naming === g.id]); let f = frames.get(g.id);
    if (!f || f.sig !== sig) { const el = frame(g, all.length, e); f ? f.el.replaceWith(el) : world.prepend(el); f = { el, sig }; frames.set(g.id, f); if (naming === g.id) { const i = el.querySelector('input'); requestAnimationFrame(() => { i.focus({ preventScroll: true }); i.select(); }); } }
  }
  lightGroups();
}
function frame(g, count, e) {
  const id = g.id, flip = iconBtn(g.shut ? 'maximize-2' : 'minimize-2', g.shut ? 'Open' : 'Fold up', () => fold(id, !g.shut), { size: 14 }), done = (v) => { if (naming !== id) return; naming = null; v = v.trim(); if (v && v !== g.name) editGroup(id, (x) => { x.name = v; }); else soon(); };
  const name = naming === id ? h('input', { class: 'in', value: g.name, maxlength: 40, 'aria-label': 'Group name', onblur: (ev) => done(ev.target.value), onkeydown: (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(ev.target.value); if (ev.key === 'Escape') done(''); } }) : h('strong', {}, g.name);
  const head = h('header', { tabIndex: 0, 'data-group': id, role: 'group', 'aria-label': `Group: ${g.name}`, title: 'Drag to move, double-click to rename', ondblclick: (ev) => { if (ev.target.closest('button')) return; naming = id; draw(); }, onkeydown: (ev) => { if (ev.target !== ev.currentTarget) return; if (ev.key === 'Enter') { ev.preventDefault(); fold(id, !g.shut); } if (ev.key === 'F2') { naming = id; draw(); } },
    onfocus: (ev) => { if (ev.currentTarget.matches(':focus-visible')) choose(members(id).map((n) => n.id)); },
    onpointerdown: (ev) => { if (ev.button || ev.target.closest('button,input')) return; const all = members(id).map((n) => n.id); choose(ev.shiftKey ? [...sel, ...all] : all); carry(ev); } }, name, h('small', {}, `${count} step${count === 1 ? '' : 's'}`), g.step ? h('button', { class: 'lg-save', title: 'Fold these back into one step, and change it everywhere it’s used', onclick: () => saveStep(id) }, 'Save step') : null, flip, iconBtn('ellipsis', 'More', (ev) => groupMenu(ev.currentTarget, id), { size: 14 }));
  const row = (dir) => ([k, [kind, label]]) => h('div', { class: `lg-edge to-${dir}` }, h('span', { class: `lg-pt p${dir} ${kind} on`, 'data-dot': k.replace(/^(flow|val)\//, '') }), h('span', { class: 'clip' }, label));
  return h('div', { class: `lg-group ${g.shut ? 'shut' : ''}`, style: tint(g), 'data-gid': id }, head, e ? h('div', { class: 'lg-edges' }, h('div', {}, e.ins.map(row('in'))), h('div', {}, e.outs.map(row('out')))) : null);
}
const PAD = 22;
// a card is measured once and again only after it's rebuilt, except ones whose size changes as you type
const sizeOf = (c) => (c.w && !c.el.matches('.lg-note') && !c.el.querySelector('.lg-code') ? c : { w: c.w = c.el.offsetWidth, tall: c.tall = c.el.offsetHeight });
const around = (l) => { const x = Math.min(...l.map((c) => c.x)), y = Math.min(...l.map((c) => c.y)); return { x: x - PAD, y: y - PAD, w: Math.max(...l.map((c) => c.x + sizeOf(c).w)) - x + PAD * 2, h: Math.max(...l.map((c) => c.y + sizeOf(c).tall)) - y + PAD * 2 }; };
function placeGroups() {
  sizeTitles();
  const by = new Map(); for (const n of graph().nodes) { const g = homing?.has(n.id) ? homing.get(n.id) : n.g, c = g && cards.get(n.id); if (c) by.has(g) ? by.get(g).push(c) : by.set(g, [c]); }
  by.forEach((l) => l.forEach(sizeOf)); // measured before anything is moved
  for (const g of groups()) {
    const f = frames.get(g.id); if (!f) continue;
    const all = by.get(g.id) || []; if (f.el.hidden !== !all.length) f.el.hidden = !all.length; if (!all.length) continue;
    f.el.classList.toggle('aim', !!homing && [...homing].some(([id, to]) => to === g.id && nodeAt(id)?.g !== g.id));
    if (g.shut) { const x = Math.min(...all.map((c) => c.x)), y = Math.min(...all.map((c) => c.y)); f.el.style.left = `${x}px`; f.el.style.top = `${y}px`; f.box = { x, y, w: f.el.offsetWidth, h: f.el.offsetHeight }; continue; }
    const b = around(all); f.box = { ...b, y: b.y - 34, h: b.h + 34 }; Object.assign(f.el.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  }
}
// where moved steps end up. Ones from the same frame go together: into the frame they're over, out of their own once they're pulled well away, or nowhere new
const bunches = (ids) => { const by = new Map(); for (const id of ids) { const n = nodeAt(id), c = cards.get(id); if (c && !shutIn(n)) by.set(n.g || '', [...(by.get(n.g || '') || []), c]); } return by; };
const resting = (ids) => { const moving = new Set(ids), l = graph(); return new Map(groups().filter((g) => !g.shut).map((g) => { const still = l.nodes.filter((n) => n.g === g.id && !moving.has(n.id)).map((n) => cards.get(n.id)).filter(Boolean); return [g.id, still.length ? around(still) : null]; })); };
const gap = (a, b) => Math.hypot(Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w), Math.max(0, a.y - b.y - b.h, b.y - a.y - a.h));
const apart = (ids) => { const rest = resting(ids), out = new Map(); bunches(ids).forEach((l, g) => { if (rest.get(g)) out.set(g, gap(around(l), rest.get(g))); }); return out; };
function homes(ids, held, was) {
  const out = new Map(), rest = resting(ids);
  bunches(ids).forEach((l, g) => {
    if (g && !rest.get(g)) return; // the whole frame is moving
    const all = around(l), lead = l.includes(cards.get(held)) ? cards.get(held) : null, x = lead ? lead.x + sizeOf(lead).w / 2 : all.x + all.w / 2, y = lead ? lead.y + sizeOf(lead).tall / 2 : all.y + all.h / 2;
    const over = [...rest].filter(([, b]) => b && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h).map(([id]) => id), to = over.includes(g) ? g : over[0] || (g && gap(all, rest.get(g)) <= (was.get(g) || 0) + 180 ? g : '');
    if (to !== g) l.forEach((c) => out.set(c.el.dataset.id, to));
  });
  return out;
}
const groupUnder = (x, y) => groups().find((g) => { const b = !g.shut && frames.get(g.id)?.box; return b && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h; })?.id;

// ---- wires
// where each dot sits on its card is measured once, so moving a card needs no measuring
const dotsOf = (c) => { if (c.dots) return c.dots; const r = c.el.getBoundingClientRect(); if (!r.width) return null; c.dots = new Map(); c.el.querySelectorAll('.lg-pt').forEach((p) => { const a = p.getBoundingClientRect(); c.dots.set(`${p.dataset.dir} ${p.dataset.kind} ${p.dataset.port}`, [(a.left + a.width / 2 - r.left) / view.z, (a.top + a.height / 2 - r.top) / view.z]); }); return c.dots; };
// what a step leads to and what it gives back can share a name, so the kind tells their dots apart
const kindOf = (w) => (w.into === 'in' ? 'flow' : 'val');
const spot = (id, k, dir, kind) => { const c = cards.get(id); if (c && !c.el.hidden && !writing.has(id)) { const d = dotsOf(c)?.get(`${dir} ${kind} ${k}`); return d ? [c.x + d[0], c.y + d[1]] : null; } return measured(id, k, dir, kind); };
const measured = (id, k, dir, kind) => { const n = nodeAt(id), f = n && shutIn(n), p = f ? frames.get(f.id)?.el.querySelector(`.p${dir}.${kind}[data-dot="${id} ${k}"]`) : cards.get(id)?.el.querySelector(`.lg-pt.p${dir}.${kind}[data-port="${k}"]`); if (!p) return null; const a = p.getBoundingClientRect(); return toWorld(a.left + a.width / 2, a.top + a.height / 2); };
const curve = ([x1, y1], [x2, y2]) => { const b = Math.max(36, Math.min(160, Math.abs(x2 - x1) * 0.5 + (x2 < x1 ? 40 : 0))); return `M${x1} ${y1} C${x1 + b} ${y1} ${x2 - b} ${y2} ${x2} ${y2}`; };
// lines are kept from one drawing to the next, and only made again when what they join has changed
let drawn = [], drawnFor = '';
const homeOf = () => { const shut = new Set(groups().filter((g) => g.shut).map((g) => g.id)); return new Map(graph().nodes.map((n) => [n.id, shut.has(n.g) ? n.g : undefined])); };
function wires() {
  const home = homeOf(), all = graph().wires, key = JSON.stringify([st.page().id, all, [...home].filter(([, g]) => g), graph().order || graph().nodes.map((n) => n.y)]);
  if (key === drawnFor && lines.isConnected && drawn.length) { loose(''); moveWires(); lightWires(); drawn.forEach((q) => { q.p.classList.toggle('went', live.on && live.trail.wires.has(q.key)); if (q.tag) saying(q.tag, q.from); }); return; }
  const turns = forks(); paths.clear(); tags.clear(); drawn = []; drawnFor = key;
  lines.replaceChildren(...all.flatMap((w, i) => {
    if (home.get(w.from) && home.get(w.from) === home.get(w.to)) return [];
    const a = spot(w.from, w.port, 'out', kindOf(w)), b = spot(w.to, w.into, 'in', kindOf(w)); if (!a || !b) { drawnFor = ''; return []; }
    const d = curve(a, b), kind = w.into === 'in' ? 'flow' : 'val', hit = document.createElementNS(SVG, 'path'), p = document.createElementNS(SVG, 'path'); hit.setAttribute('d', d); hit.setAttribute('class', 'hit'); p.setAttribute('d', d); p.setAttribute('class', kind);
    hit.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); document.activeElement?.blur?.(); choose([]); wire = i; lightWires(); });
    const key = `${w.from} ${w.port} ${w.to} ${w.into}`, q = { w, i, d, hit, p, key, from: `${w.from} ${w.port}` }; drawn.push(q); paths.set(key, p); if (live.on && live.trail.wires.has(key)) p.classList.add('went');
    if (kind === 'val') { q.tag = tag(key, w.from, w.port, a, b); return [p, hit, q.tag]; } const nth = turns.get(i); if (nth) { q.mark = turnMark(i, nth, a, b); return [p, hit, q.mark]; } return [p, hit];
  })); lightWires();
}
// the ones joined to these steps, or all of them, follow where their dots are now
function moveWires(ids) {
  const home = ids && homeOf(), moved = ids && new Set([...ids].map((id) => home.get(id)).filter(Boolean)), near = (id) => ids.has(id) || moved.has(home.get(id));
  for (const q of drawn) {
    const { w } = q; if (ids && !near(w.from) && !near(w.to)) continue; const a = spot(w.from, w.port, 'out', kindOf(w)), b = spot(w.to, w.into, 'in', kindOf(w)); if (!a || !b) continue;
    const d = curve(a, b); if (d === q.d) continue; q.d = d; q.p.setAttribute('d', d); q.hit.setAttribute('d', d); if (q.tag) seatTag(q.tag, a, b); if (q.mark) seatMark(q.mark, a, b);
  }
}
function lightWires() { for (const q of drawn) { q.p.classList.toggle('on', wire === q.i); q.p.classList.toggle('lit', sel.has(q.w.from) || sel.has(q.w.to)); } }
// the line that follows the pointer while it's being pulled
function loose(d) { let p = lines.querySelector('.loose'); if (!d) return p?.remove(); if (!p) { p = document.createElementNS(SVG, 'path'); p.setAttribute('class', 'loose'); lines.append(p); } p.setAttribute('d', d); }
const seatTag = (t, [x1, y1], [x2, y2]) => { t.setAttribute('x', (x1 + x2) / 2); t.setAttribute('y', (y1 + y2) / 2 - 7); }, seatMark = (g, [x1, y1], [x2, y2]) => g.setAttribute('transform', `translate(${x1 + (x2 - x1) * 0.72} ${y1 + (y2 - y1) * 0.8})`);
const paths = new Map(), tags = new Map();
// what's travelling along a line, while the page runs
function tag(key, from, port, a, b) { const t = document.createElementNS(SVG, 'text'); t.setAttribute('class', 'now'); seatTag(t, a, b); tags.set(key, [t, `${from} ${port}`]); saying(t, `${from} ${port}`); return t; }
const saying = (t, k) => { const v = live.on ? live.vals[k] : undefined; t.textContent = v === undefined ? '' : v === '' ? 'empty' : short(v); };
// a dot that leads to several steps runs them one after another, so each line says when its turn is
function forks() { const by = new Map(), out = new Map(), l = graph(), nth = new Map(l.wires.map((w, i) => [w, i])); inOrder([...l.wires], l).forEach((w) => { if (w.into !== 'in') return; const k = `${w.from} ${w.port}`; by.set(k, [...(by.get(k) || []), nth.get(w)]); }); for (const all of by.values()) if (all.length > 1) all.forEach((i, n) => out.set(i, [n + 1, all])); return out; }
const NTH = ['', '1st', '2nd', '3rd'], nthOf = (n) => NTH[n] || `${n}th`;
function turnMark(i, [n, all], a, b) {
  const g = document.createElementNS(SVG, 'g'), c = document.createElementNS(SVG, 'circle'), t = document.createElementNS(SVG, 'text'), say = document.createElementNS(SVG, 'title');
  g.setAttribute('class', 'turn'); seatMark(g, a, b); c.setAttribute('r', 9); t.setAttribute('y', 4); t.textContent = n; say.textContent = `Runs ${nthOf(n)}. Click to change`; g.append(say, c, t);
  g.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, all.map((_, k) => [`Run ${nthOf(k + 1)}`, () => setTurn(i, k), { on: k === n - 1 }])); }); return g;
}
function setTurn(i, to) {
  const l = graph(), all = forks().get(i)?.[1].map((k) => l.wires[k]), w = l.wires[i]; if (!all) return; all.splice(all.indexOf(w), 1); all.splice(to, 0, w); const ids = all.map((x) => JSON.stringify(x));
  edit((g) => { const mine = g.wires.filter((x) => ids.includes(JSON.stringify(x))).sort((a, b) => ids.indexOf(JSON.stringify(a)) - ids.indexOf(JSON.stringify(b))); g.wires = g.wires.map((x) => (ids.includes(JSON.stringify(x)) ? mine.shift() : x)); });
}
const reaches = (from, to) => { const l = graph(), seen = new Set(); const go = (id) => id === to || (!seen.has(id) && !!seen.add(id) && l.wires.some((w) => w.from === id && w.into !== 'in' && go(w.to))); return go(from); };
function connect(from, port, to, into) {
  if (into !== 'in' && reaches(to, from)) return toast('That would go round in a circle.');
  if (graph().wires.some((w) => w.from === from && w.port === port && w.to === to && w.into === into)) return;
  edit((l) => { if (into !== 'in') l.wires = l.wires.filter((w) => w.to !== to || w.into !== into); l.wires.push({ from, port, to, into }); });
}
// where a line can be dropped: on a dot, or anywhere on a card
function landing(x, y, dir, kind, id) {
  const e = document.elementsFromPoint(x, y).find((q) => q.closest('.lg-card') && !q.closest('.drag-shield')), c = e?.closest('.lg-card'); if (!c || c.dataset.id === id) return null;
  const all = [...c.querySelectorAll(`.lg-pt.${dir === 'out' ? 'pin' : 'pout'}.${kind}`)]; if (!all.length) return null;
  const near = all.map((p) => { const r = p.getBoundingClientRect(); return [Math.hypot(r.left + r.width / 2 - x, r.top + r.height / 2 - y), p]; }).sort((a, b) => a[0] - b[0])[0][1];
  return { id: c.dataset.id, k: near.dataset.port, el: near };
}
function pull(e, id, k, dir, kind) {
  const old = dir === 'in' && graph().wires.filter((w) => w.to === id && w.into === k).at(-1); let moved = false;
  // pulling a plugged-in line takes it out
  const at = old ? { id: old.from, k: old.port, dir: 'out' } : { id, k, dir }, a = spot(at.id, at.k, at.dir, kind);
  let lit; const light = (p) => { lit?.classList.remove('aim'); lit = p; lit?.classList.add('aim'); };
  drag(e, { cursor: 'crosshair', move: (dx, dy, ev) => { if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; const b = toWorld(ev.clientX, ev.clientY); light(landing(ev.clientX, ev.clientY, at.dir, kind, at.id)?.el); loose(at.dir === 'out' ? curve(a, b) : curve(b, a)); },
    up: (dx, dy, ev) => {
      light(null); if (!moved) return join(id, k, dir, kind);
      const to = landing(ev.clientX, ev.clientY, at.dir, kind, at.id);
      if (old && !(to && to.id === old.to && to.k === old.into)) edit((l) => { l.wires = l.wires.filter((w) => !(w.from === old.from && w.port === old.port && w.to === old.to && w.into === old.into)); });
      if (to) at.dir === 'out' ? connect(at.id, at.k, to.id, to.k) : connect(to.id, to.k, at.id, at.k); else if (!old) addMenu(ev.clientX, ev.clientY, { ...at, kind }); wires();
    } });
}
// click one dot and then another, for people who don't drag
function join(id, k, dir, kind) {
  document.querySelectorAll('.lg-pt.aim').forEach((p) => p.classList.remove('aim'));
  if (joining && joining.dir !== dir && joining.kind === kind && joining.id !== id) { const [a, b] = dir === 'in' ? [joining, { id, k }] : [{ id, k }, joining]; joining = null; return connect(a.id, a.k, b.id, b.k); }
  joining = joining?.id === id && joining.k === k ? null : { id, k, dir, kind }; if (joining) { cards.get(id).el.querySelector(`.lg-pt.p${dir}.${kind}[data-port="${k}"]`).classList.add('aim'); toast('Now click the dot to connect it to.'); }
}

// ---- steps made out of other steps
const filled = (id, more = []) => { const s = [...own(), ...more].find((x) => x.id === id), sh = shapeOf(s); return { shape: sh, ...Object.fromEntries(sh.f.map((f) => [f.k, f.d])) }; };
const codable = (id) => { const n = nodeAt(id); return sel.size === 1 && n && canCode(n) ? [['Turn into code', () => intoCode(id), { icon: 'braces' }]] : []; };
async function intoCode(id) {
  const c = asCode(nodeAt(id)), r = c && await readCode(c.code), n = nodeAt(id); if (!n || !r || r.err) return; const { err, ...s } = r, p = { code: c.code, shape: s }; for (const [k, to] of Object.entries(c.ins)) p[`in_${to}`] = n.p[k] ?? '';
  edit((l) => { const x = l.nodes.find((q) => q.id === id); x.t = 'code'; x.p = p; l.wires = l.wires.flatMap((w) => { let y = w; if (w.to === id && w.into !== 'in') { if (!c.ins[w.into]) return []; y = { ...y, into: `in_${c.ins[w.into]}` }; } if (w.from === id) { if (w.into === 'in') y = { ...y, port: c.outs[w.port] || w.port }; else { if (!(w.port in c.gives)) return []; y = { ...y, port: `v_${c.gives[w.port]}` }; } } return [y]; }); });
  draw(); openStep(id); toast('It does the same as before. Change the code any way you like.', ['Undo', () => { writing.delete(id); st.doUndo(); }]);
}
function openOwn(id) {
  const n = nodeAt(id), s = own().find((x) => x.id === n?.p.step); if (!s) return toast('What’s inside this step is gone.'); let made;
  edit((l) => { const x = l.nodes.find((q) => q.id === id), g = uid(), { x: x0 } = x, inn = unpack(l, x, s, uid), by = Math.max(0, Math.max(...inn.map((q) => q.x)) - x0 + 40); made = inn.map((q) => { q.g = g; return q.id; }); l.nodes.forEach((q) => { if (q.g !== g && q.x > x0 + 40) q.x += by; }); (l.groups ||= []).push({ id: g, name: s.name, color: 'purple', step: s.id, by }); });
  draw(); choose(made); showGroup(nodeAt(made[0]).g); toast('Change what’s inside, then choose Save step.');
}
function ownMenu(at, id) {
  const s = own().find((x) => x.id === id), n = usesOf(state.project, id);
  if (!s) return;
  menu(at, [['Save to my library…', () => keepStep(id), { icon: 'component' }], ['Rename', () => { const i = h('input', { class: 'in', value: s.name, maxlength: 40 }); dialog('Rename step', h('label', { class: 'field' }, 'Name', i), [['Cancel', () => {}], ['Rename', () => { const v = i.value.trim(); if (v) edit(() => { const x = own().find((q) => q.id === id); x.name = v; refresh(state.project, x); }); }, 'primary']]); }, { icon: 'pencil' }],
    ['Delete', () => (n ? toast(`It’s used in ${n} place${n === 1 ? '' : 's'}. Take it out of there first.`) : (edit(() => { state.project.steps = own().filter((x) => x.id !== id); if (!state.project.steps.length) delete state.project.steps; }), toast(`${s.name} is gone.`, ['Undo', st.doUndo]))), { icon: 'trash-2', danger: true }]]);
}
// from a group that was opened up, or from what's chosen
function saveStep(gid) {
  const g = gid && groups().find((x) => x.id === gid), was = g && own().find((s) => s.id === g.step), ids = g ? members(gid).map((n) => n.id) : [...sel]; if (ids.every((id) => nodeAt(id)?.t === 'note')) return;
  const d = draft(graph(), ids, (id) => M.find(st.root(), id)?.name, was); if (!d.nodes.length) return;
  if (d.entries.length > 1) return toast('Lines come into more than one of these steps. Choose steps that all start from the same one.');
  if (d.nodes.some((n) => n.t === 'code' && n.p.err)) return toast('Fix the mistake in the code first.');
  if (was && d.nodes.some((n) => n.t === 'own' && within(own(), n.p.step).has(was.id))) return toast('A step can’t have itself inside it.');
  const name = h('input', { class: 'in', value: was?.name || (d.nodes[0].g && groups().find((x) => x.id === d.nodes[0].g)?.name !== 'Group' && groups().find((x) => x.id === d.nodes[0].g)?.name) || '', placeholder: 'Add points', maxlength: 40 });
  const line = (x, note) => { const r = h('div', { class: 'own-row' }, x.must ? h('span', { class: 'own-on', title: 'Always needed' }, icon('check', 14)) : h('input', { type: 'checkbox', checked: x.on, 'aria-label': `Use ${x.l}`, onchange: (e) => { x.on = e.target.checked; } }), h('input', { class: 'in', value: x.l, 'aria-label': 'Name', onchange: (e) => { x.l = e.target.value.trim() || x.l; e.target.value = x.l; } }), h('small', { class: 'clip', title: note }, note)); return r; };
  const what = (i) => (i.t === 'el' ? 'An element' : i.t === 'var' ? (i.kind ? 'One of your tables' : 'One of your values') : i.from ? 'Comes from another step' : i.put === '' || i.put === undefined ? 'Empty now' : `Now ${short(i.put)}`), more = d.ins.filter((i) => !i.on), sure = d.ins.filter((i) => i.on), back = d.gives.filter((x) => x.on), spare = d.gives.filter((x) => !x.on);
  const part = (title, list, rest, say, restSay) => (list.length || rest.length ? [h('h3', {}, title), list.length ? h('div', { class: 'own-list' }, list.map((x) => line(x, say(x)))) : null, rest.length ? h('details', { open: !list.length && rest.length < 4 }, h('summary', {}, restSay), h('div', { class: 'own-list' }, rest.map((x) => line(x, say(x))))) : null] : null);
  const save = () => {
    const words = name.value.trim(); if (!words) { name.focus(); return false; } const id = was?.id || uid(), made = uid(); let lost = 0;
    edit((l) => { const def = finish(d, id, words); if (was) state.project.steps[state.project.steps.findIndex((s) => s.id === id)] = def; else (state.project.steps ||= []).push(def); const c = collapse(l, d, def, made); if (g?.by) l.nodes.forEach((q) => { if (q !== c && q.x > c.x + 40 + g.by) q.x -= g.by; }); lost = refresh(state.project, def); });
    draw(); choose([made]); const n = usesOf(state.project, id); toast(lost ? `Saved. ${lost} line${lost > 1 ? 's' : ''} came off, because what ${lost > 1 ? 'they were' : 'it was'} joined to is gone.` : was && n > 1 ? `Saved. All ${n} uses of it have changed.` : was ? 'Saved.' : 'Saved. Find it on the left under Your own.', ['Undo', st.doUndo]);
  };
  dialog(was ? `Save ${was.name}` : 'Make one step', h('div', { class: 'own-box' }, h('label', { class: 'field' }, 'Name', name), part('What can be different each time', sure, more, what, 'Let more be changed'), part('What it gives back', back, spare, (x) => `From ${x.of}`, 'Give more back')), [['Cancel', () => {}], ['Save', save, 'primary']], { width: 460 });
}

// ---- adding
function add(t, x, y, link, from) {
  if (from?.saved) return addSaved(from.saved, x, y, link);
  untip(); const n = { id: uid(), t, x: 0, y: 0, p: t === 'own' ? { step: from.step, ...filled(from.step, from.defs) } : from ? { code: from.code, shape: clone(from.shape) } : t === 'code' ? { code: '' } : defaults(t) }, d = shape(n), l = graph(), r = area.getBoundingClientRect();
  if (x === undefined) { [x, y] = toWorld(r.left + r.width / 2 - 110, r.top + r.height / 3); while (l.nodes.some((q) => Math.abs(q.x - x) < 24 && Math.abs(q.y - y) < 24)) { x += 28; y += 28; } }
  n.x = Math.round(x); n.y = Math.round(y);
  const first = d.f.find((f) => f.t === 'el' && !f.ph); if (first && state.sel.length === 1 && M.find(st.root(), state.sel[0])) n.p[first.k] = state.sel[0];
  const v = d.f.find((f) => f.t === 'var'), fits = v ? l.vars.filter((x) => !v.kind || x.type === v.kind) : []; if (fits.length === 1) n.p[v.k] = fits[0].id;
  const under = groupUnder(n.x + 112, n.y + 50); if (under) n.g = under;
  edit((g) => { for (const s of from?.defs || []) if (!own().some((o) => o.id === s.id)) (state.project.steps ||= []).push(s); g.nodes.push(n); if (link) { const w = link.dir === 'out' ? { from: link.id, port: link.k, to: n.id, into: link.kind === 'flow' ? 'in' : visible(n).find((f) => f.t === 'val')?.k } : { from: n.id, port: (link.kind === 'flow' ? d.out : d.gives)[0]?.[0], to: link.id, into: link.k }; if (w.into && w.port) { if (w.into !== 'in') g.wires = g.wires.filter((q) => q.to !== w.to || q.into !== w.into); g.wires.push(w); } } });
  requestAnimationFrame(() => requestAnimationFrame(() => { if (cards.has(n.id)) { choose([n.id]); if (t === 'code' && !from) openStep(n.id); } }));
}
// one from the library joins this project the first time it's used
const spare = () => savedSteps().filter((x) => !own().some((s) => s.id === x.step.id));
async function addSaved(x, ...at) { // at: x, y, link
  let defs; try { defs = await bringStep(x); } catch (e) { return toast(e.message); }
  if (open) add('own', ...at, { step: x.step.id, defs });
}
st.on('usestep', (x) => { if (!open) st.emit('logic', true); requestAnimationFrame(() => (own().some((s) => s.id === x.step.id) ? add('own', undefined, undefined, null, { step: x.step.id }) : addSaved(x, undefined, undefined, null))); });
const suits = (d, l) => !l || (d.g === 'own' && !d.own && !d.f.length ? l.kind === 'flow' : l.dir === 'out' ? (l.kind === 'flow' ? d.takes : d.f.some((f) => f.t === 'val')) : l.kind === 'flow' ? d.out.length > 0 : d.gives.length > 0);
function addMenu(cx, cy, link) {
  const [x, y] = toWorld(cx, cy), list = h('div', { class: 'scrolly lg-list' });
  const fill = (q = '') => list.replaceChildren(...own().map((s) => ['own', ownShape(s), { step: s.id }]).concat(spare().map((x) => ['own', savedShape(x), { saved: x }])).filter(([, d]) => suits(d, link) && d.l.toLowerCase().includes(q)).concat(GROUPS.flatMap(([g]) => Object.entries(NODES).filter(([, d]) => d.g === g && !d.hide && suits(d, link) && d.l.toLowerCase().includes(q)))).map(([t, d, p]) => h('button', { class: `lg-tile is-${d.g}`, ...hints(d), onclick: () => { closePopover(); untip(); add(t, link?.dir === 'in' ? x - 240 : x, y - 20, link, p); } }, icon(d.i, 15), h('span', {}, d.l))));
  fill(); popover({ x: cx, y: cy }, [h('input', { class: 'in', placeholder: 'Search steps', oninput: (e) => fill(e.target.value.trim().toLowerCase()), onkeydown: (e) => { if (e.key === 'Enter') list.querySelector('button')?.click(); } }), list], { width: 230, onclose: () => { untip(); if (open) wires(); } }).querySelector('input').focus();
}
const starters = (e) => menu(e.currentTarget, [EVERYDAY, STARTERS].flatMap((l, i) => [...(i ? ['-'] : []), ...l.map((s) => [s.name, () => useStarter(s), { icon: s.icon }])]));
function useStarter(s) {
  const made = s.make(), pr = state.project; inOrder(made.wires, made); fresh = true;
  edit((l) => {
    const ids = {}, r = st.root(); M.adopt(pr, made.section, { ids }); const foot = r.children.at(-1)?.tag === 'footer' ? r.children.length - 1 : r.children.length; r.children.splice(foot, 0, made.section);
    merge(l, { vars: made.vars, nodes: made.nodes, wires: made.wires, groups: made.groups }, ids, true);
  });
  requestAnimationFrame(() => requestAnimationFrame(() => fitLogic())); toast(s.note || 'Added to the bottom of your page, with its steps here.', ['Try it', () => st.emit('try', made.section)]);
}
// put another graph in, without clashing names
function merge(l, from, ids = {}, below, dx = 0, dy = 0) {
  const g = clone(from), vid = {}, nid = {}, lowest = below && l.nodes.length ? Math.max(...l.nodes.map((n) => n.y + (cards.get(n.id)?.el.offsetHeight || 200))) + 80 : 0;
  for (const v of g.vars) {
    const same = !below && l.vars.find((x) => x.name.toLowerCase() === v.name.toLowerCase()); if (same) { vid[v.id] = same.id; continue; }
    let name = v.name; for (let i = 2; l.vars.some((x) => x.name.toLowerCase() === name.toLowerCase()); i++) name = `${v.name} ${i}`; if (name !== v.name) rename(g.nodes, v.name, name);
    vid[v.id] = uid(); l.vars.push({ ...v, id: vid[v.id], name });
  }
  const told = new Set(l.nodes.filter((n) => n.t === 'named').map((n) => n.p.name));
  g.nodes.forEach((n) => {
    nid[n.id] = uid(); n.id = nid[n.id]; n.x += dx; n.y += dy + lowest;
    shape(n).f.forEach((f) => { if (f.t === 'var') n.p[f.k] = vid[n.p[f.k]] || ''; if (f.t === 'el') { const e = ids[n.p[f.k]] || n.p[f.k]; n.p[f.k] = e && M.find(st.root(), e) ? e : ''; } });
    if (below && ['named', 'call'].includes(n.t)) { let k = n.p.name; for (let i = 2; told.has(k); i++) k = `${n.p.name} ${i}`; n.p.name = k; }
  });
  const gid = {}; (g.groups || []).forEach((x) => { gid[x.id] = uid(); (l.groups ||= []).push({ ...x, id: gid[x.id] }); }); g.nodes.forEach((n) => setGroup(n, gid[n.g] || (l.groups?.some((x) => x.id === n.g) ? n.g : '')));
  l.nodes.push(...g.nodes); l.wires.push(...g.wires.map((w) => ({ ...w, from: nid[w.from], to: nid[w.to] }))); return g.nodes.map((n) => n.id);
}
function copy() { const l = graph(); if (!sel.size) return; const nodes = l.nodes.filter((n) => sel.has(n.id)), t = JSON.stringify(nodes).toLowerCase(); clip = clone({ nodes, groups: groups().filter((g) => members(g.id).every((n) => sel.has(n.id))), wires: inOrder([...l.wires], l).filter((w) => sel.has(w.from) && sel.has(w.to)), vars: l.vars.filter((v) => t.includes(v.id.toLowerCase()) || uses(t, v.name)) }); clip.steps = clone(own().filter((s) => nodes.some((n) => n.t === 'own' && within(own(), n.p.step).has(s.id)))); clip.times = 0; }
function paste() { if (!clip) return; let ids; const k = 30 * ++clip.times; edit((l) => { clip.steps?.forEach((s) => { if (!own().some((x) => x.id === s.id)) (state.project.steps ||= []).push(clone(s)); }); ids = merge(l, clip, {}, false, k, k); }); draw(); choose(ids); }
function unplug() { edit((l) => { l.wires = l.wires.filter((w) => !sel.has(w.from) && !sel.has(w.to)); }); }
function remove() { if (wire !== null) { const i = wire; wire = null; return edit((l) => { l.wires.splice(i, 1); }); } if (sel.size) edit((l) => { l.nodes = l.nodes.filter((n) => !sel.has(n.id)); l.wires = l.wires.filter((w) => !sel.has(w.from) && !sel.has(w.to)); }); }
export function logicKey(k, c, shift) {
  if (c && k === 'enter') { live.on ? stopLive() : graph().nodes.length && startLive(); return true; } if (k === 'f8' && live.on) { pauseLive(); return true; } if (k === 'f10' && live.on) { nextStep(); return true; }
  if (c) { const f = { c: copy, v: paste, d: () => { copy(); paste(); }, x: () => { copy(); remove(); }, a: () => choose(cards.keys()), g: () => (shift ? ungroup() : group()), 0: fitLogic }[k]; if (f) f(); return !!f; }
  if (k === 'delete' || k === 'backspace') { remove(); return true; }
  if (k === 'escape') { if (joining || sel.size || wire !== null) { joining = null; document.querySelectorAll('.lg-pt.aim').forEach((p) => p.classList.remove('aim')); choose([]); } else st.emit('logic', false); return true; }
  const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]; if (!d || !sel.size) return false;
  const n = shift ? 40 : 8; edit((l) => l.nodes.forEach((q) => { if (sel.has(q.id)) { q.x += d[0] * n; q.y += d[1] * n; } }), `nudge:${[...sel]}`); return true;
}
export function showNode(id) { if (!nodeAt(id)) return; const f = nodeAt(id) && shutIn(nodeAt(id)); if (f) { fold(f.id, false); draw(); } requestAnimationFrame(() => { const c = cards.get(id); if (!c) return; view = { z: 1, x: area.clientWidth / 2 - c.x - 110, y: area.clientHeight / 3 - c.y }; place(); choose([id]); }); }
