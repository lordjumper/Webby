// The logic editor: page.logic = { vars, nodes: [{ id, t, x, y, p, g }], groups: [{ id, name, color, shut }], wires: [{ from, port, to, into }] }
import { h, icon, uid, clone, clamp, drag, $ } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { NODES, GROUPS, KINDS, defaults, visible, shape, logicProblems, syncColumns } from './logic-nodes.js';
import { readCode, SAMPLE } from './logic-code.js';
import { pickAsset } from './left.js';
import { STARTERS } from './logic-starters.js';
import { popover, closePopover, menu, dialog, text, select, toggle, color, iconBtn, toast, row } from './controls.js';
const { state } = st;
const SVG = 'http://www.w3.org/2000/svg';

let host, area, world, lines, side, open = false, view = { x: 60, y: 60, z: 1 }, sel = new Set(), wire = null, joining = null, picking = null, clip = null, queued = 0, query = '';
const cards = new Map(), views = new Map();
export const logicOpen = () => open;
const graph = () => st.page().logic || { vars: [], nodes: [], wires: [] };
const nodeAt = (id) => graph().nodes.find((n) => n.id === id);
const edit = (fn, key = '') => st.commit(() => { const l = st.page().logic ||= { vars: [], nodes: [], wires: [] }; fn(l); tidy(l); syncColumns(l); }, key && `logic:${key}`);
const toWorld = (x, y) => { const r = area.getBoundingClientRect(); return [(x - r.left - view.x) / view.z, (y - r.top - view.y) / view.z]; };

export function initLogic(el) {
  host = el; lines = document.createElementNS(SVG, 'svg'); lines.setAttribute('class', 'lg-lines');
  world = h('div', { class: 'lg-world' }); world.append(lines);
  area = h('div', { class: 'lg-area' }, world, h('div', { class: 'bd-bar' }, h('button', { class: 'btn lg-gbtn', title: 'Group the chosen steps (Ctrl G)', hidden: true, onclick: () => group() }, icon('group', 15), 'Group'), h('button', { class: 'btn', title: 'Add a working game or shop cart to the bottom of this page', onclick: starters }, icon('puzzle', 15), 'Ready-made'), iconBtn('maximize', 'Show everything (Ctrl 0)', () => fitLogic())));
  side = h('div', { class: 'lg-side' }); host.append(side, area);
  area.addEventListener('pointerdown', (e) => {
    if (e.button > 1 || (e.target !== area && e.target !== world && e.target !== lines)) return;
    document.activeElement?.blur?.(); joining = null; choose([]);
    if (e.shiftKey) return lasso(e);
    const { x, y } = view; drag(e, { cursor: 'grabbing', move: (dx, dy) => { view.x = x + dx; view.y = y + dy; pan(); } });
  });
  area.addEventListener('contextmenu', (e) => { e.preventDefault(); const gr = e.target.closest('[data-group]'); if (gr) return groupMenu({ x: e.clientX, y: e.clientY }, gr.dataset.group); const c = e.target.closest('.lg-card'); if (c) { if (!sel.has(c.dataset.id)) choose([c.dataset.id]); return menu({ x: e.clientX, y: e.clientY }, [['Copy', copy, { key: 'Ctrl C' }], ['Duplicate', () => { copy(); paste(); }, { key: 'Ctrl D' }], ['Unplug', unplug], '-', ['Group', () => group(), { key: 'Ctrl G' }], ...(chosen().some((n) => n.g) ? [['Take out of the group', ungroup, { key: 'Ctrl Shift G' }]] : []), '-', ['Delete', remove, { danger: true, key: 'Del' }]]); } addMenu(e.clientX, e.clientY); });
  area.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && e.target.closest('.cm-scroller')) return;
    e.preventDefault();
    if (!e.ctrlKey) { view.x -= e.shiftKey ? e.deltaY : e.deltaX; view.y -= e.shiftKey ? 0 : e.deltaY; return pan(); }
    const r = area.getBoundingClientRect(), z = clamp(view.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.04, 2), k = z / view.z, x = e.clientX - r.left, y = e.clientY - r.top;
    view = { z, x: x - (x - view.x) * k, y: y - (y - view.y) * k }; pan();
  }, { passive: false });
  st.on('doc', soon); st.on('page', () => { if (open) { sel.clear(); wire = null; wipe(); const s = side.querySelector('.scroll'); if (s) s.scrollTop = 0; look(); soon(); } });
  st.on('sel', () => { if (picking && state.sel.length) donePicking(state.sel.at(-1)); });
}
const look = () => { const was = views.get(st.page().id); if (was) view = was; else { view = { x: 60, y: 60, z: 1 }; requestAnimationFrame(() => fitLogic()); } views.set(st.page().id, view); };
export function showLogic(on) {
  if (open === on) return; open = on; host.hidden = !on; $('#app').classList.toggle('boarding', on || !$('#board').hidden);
  if (!on) { closePopover(); joining = null; untip(); writing.clear(); wipe(); return; }
  query = ''; look(); draw();
}
const wipe = () => { cards.forEach((c) => c.el.remove()); cards.clear(); frames.forEach((f) => f.el.remove()); frames.clear(); naming = null; };
const soon = () => { if (open && !queued) queued = requestAnimationFrame(() => { queued = 0; if (open) draw(); }); };

// ---- side panel
function drawSide() {
  untip();
  const top = side.querySelector('.scroll')?.scrollTop || 0, l = graph(), list = h('div', { class: 'scroll' }), typing = document.activeElement === side.querySelector('.search');
  const fill = () => {
    const q = query.toLowerCase(), hit = (d) => !q || d.l.toLowerCase().includes(q) || d.say.toLowerCase().includes(q);
    list.replaceChildren(
      ...(q ? [] : [h('h3', {}, 'Values'), h('div', { class: 'blist' }, l.vars.map((v) => h('div', { class: 'blk' }, h('button', { title: `Change ${v.name}`, onclick: () => valueDialog(v) }, icon({ number: 'hash', yesno: 'toggle-left', list: 'list', table: 'table-2', text: 'type' }[v.type] || 'type', 15), h('span', { class: 'grow clip' }, v.name), h('small', { class: 'clip' }, short(v.value))), iconBtn('x', `Delete ${v.name}`, () => dropValue(v), { size: 13 }))), h('button', { class: 'btn small', onclick: () => valueDialog() }, icon('plus', 14), 'New value')), ...(groups().length ? [h('h3', {}, 'Groups'), h('div', { class: 'lg-list' }, groups().map((g) => h('button', { class: 'lg-tile lg-gtile', style: tint(g), title: `Go to ${g.name}`, onclick: () => showGroup(g.id) }, h('i'), h('span', { class: 'grow clip' }, g.name), h('small', {}, members(g.id).length))))] : [])]),
      ...GROUPS.flatMap(([g, label]) => { const items = Object.entries(NODES).filter(([, d]) => d.g === g && hit(d)); return items.length ? [h('h3', {}, label), h('div', { class: 'lg-list' }, items.map(([t, d]) => tile(t, d)), ...(g === 'own' ? mine().filter((n) => !q || shape(n).l.toLowerCase().includes(q)).map((n) => tile('code', shape(n), n.p)) : []))] : []; }));
    if (!list.children.length) list.append(h('p', { class: 'hint pad' }, `No step called “${query}”. Add Custom code to write your own.`), h('div', { class: 'lg-list' }, tile('code', NODES.code)));
  };
  fill();
  side.replaceChildren(h('div', { class: 'ph' }, h('input', { class: 'in search', placeholder: 'Search steps', value: query, oninput: (e) => { query = e.target.value; fill(); } })), list);
  list.scrollTop = top; if (typing) { const i = side.querySelector('.search'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
const short = (v) => { const s = Array.isArray(v) && typeof v[0] === 'object' ? `${v.length} row${v.length === 1 ? '' : 's'}` : Array.isArray(v) ? v.join(', ') : v === true ? 'yes' : v === false ? 'no' : String(v ?? ''); return s.length > 18 ? `${s.slice(0, 17)}…` : s; };
// custom steps already written in this project, to use again
const mine = () => { const out = new Map(); for (const p of state.project.pages) for (const n of p.logic?.nodes || []) if (n.t === 'code' && n.p.shape && !n.p.err) out.set(n.p.code, n); return [...out.values()]; };
// what a step does, beside it, as soon as the pointer rests on it
let tipEl;
const untip = () => { tipEl?.remove(); tipEl = null; };
function tip(at, d) {
  untip(); const s = d.g === 'own' && d.f.length + d.gives.length ? `Your own step. ${d.f.length ? `Takes ${words(d.f.map((f) => f.l))}. ` : ''}${d.gives.length ? `Gives ${words(d.gives.map((g) => g[1]))}.` : ''}` : d.say;
  tipEl = document.body.appendChild(h('div', { class: 'lg-tip', role: 'tooltip' }, h('strong', {}, d.l), s)); const r = at.getBoundingClientRect(), b = tipEl.getBoundingClientRect(), right = r.right + 10 + b.width < innerWidth;
  Object.assign(tipEl.style, { left: `${right ? r.right + 10 : Math.max(8, r.left - b.width - 10)}px`, top: `${clamp(r.top + r.height / 2 - b.height / 2, 8, innerHeight - b.height - 8)}px` });
}
const words = (l) => { const w = l.map((x) => String(typeof x === 'function' ? '' : x).toLowerCase()); return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w.at(-1)}` : w[0] || ''; };
const hints = (d) => ({ onpointerenter: (e) => tip(e.currentTarget, d), onpointerleave: untip, onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) tip(e.currentTarget, d); }, onblur: untip });
const tile = (t, d, p) => h('button', { class: `lg-tile is-${d.g}`, 'aria-description': d.say, ...hints(d), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); untip(); add(t, undefined, undefined, null, p); } }, onpointerdown: (e) => {
  if (e.button) return; let ghost;
  drag(e, { cursor: 'grabbing', move: (dx, dy, ev) => { if (!ghost && Math.hypot(dx, dy) < 5) return; untip(); ghost ||= document.body.appendChild(h('div', { class: 'ghost' }, icon(d.i, 15), d.l)); ghost.style.left = `${ev.clientX + 10}px`; ghost.style.top = `${ev.clientY + 10}px`; },
    up: (dx, dy, ev) => { ghost?.remove(); if (!ghost) return add(t, undefined, undefined, null, p); const r = area.getBoundingClientRect(); if (ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom) { const [x, y] = toWorld(ev.clientX, ev.clientY); add(t, x - 20, y - 16, null, p); } } });
} }, icon(d.i, 15), h('span', {}, d.l));

// ---- values
function valueDialog(v, then, first) {
  const kind = select({ value: v?.type || first || 'text', options: KINDS, set: () => swap() }), name = h('input', { class: 'in', value: v?.name || '', placeholder: 'score', maxlength: 40 }), box = h('div', {});
  let start = v?.value ?? '', keep = !!v?.keep, was = v?.type || 'text'; const cols = h('input', { class: 'in', value: (v?.cols || []).join(', '), placeholder: 'title, done' }), colBox = h('label', { class: 'field' }, 'Columns', cols, h('small', {}, 'Put a comma between them. Every row also gets an id.'));
  const columns = () => [...new Set(cols.value.split(',').map((x) => x.replace(/[{}.]/g, '').trim()).filter((x) => x && x.toLowerCase() !== 'id'))].slice(0, 30);
  // rows as text: one on each line, commas between
  const asText = (rows, c) => rows.map((r) => c.map((k) => { const s = String(r[k] ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(', ')).join('\n');
  const asRows = (t, c) => { const out = []; let row = [], cell = '', q = false; const end = () => { row.push(cell.trim()); cell = ''; }, line = () => { end(); if (row.some(Boolean)) out.push(row); row = []; }; for (let i = 0; i < t.length; i++) { const x = t[i]; if (q) { if (x === '"') { if (t[i + 1] === '"') { cell += x; i++; } else q = false; } else cell += x; } else if (x === '"' && !cell.trim()) { q = true; cell = ''; } else if (x === ',') end(); else if (x === '\n') line(); else cell += x; } line(); return out.map((r, i) => ({ id: v?.type === 'table' && v.value[i]?.id || uid(), ...Object.fromEntries(c.map((k, j) => [k, r[j] ?? ''])) })); };
  const swap = () => {
    const k = kind.value; colBox.hidden = k !== 'table'; if (was === 'table' && k !== 'table') start = ''; was = k;
    if (k === 'table') { if (typeof start !== 'string' || !v || v.type === 'table') start = Array.isArray(start) && typeof start[0] !== 'string' ? asText(start, v?.cols || []) : ''; const i = h('textarea', { class: 'in', value: start, rows: 5, placeholder: 'One row on each line, with commas between', oninput: () => { start = i.value; } }); i.value = start; box.replaceChildren(i); return; }
    if (k === 'yesno') { start = start === true || /^(yes|true|1)$/i.test(start); box.replaceChildren(select({ value: start ? 'yes' : 'no', options: [['yes', 'Yes'], ['no', 'No']], set: (x) => { start = x === 'yes'; } })); return; }
    const say = Array.isArray(start) ? start.join('\n') : typeof start === 'boolean' ? '' : String(start);
    const i = h(k === 'list' ? 'textarea' : 'input', { class: 'in', value: say, rows: k === 'list' ? 6 : undefined, placeholder: { list: 'One on each line', number: '0' }[k] || '', oninput: () => { start = i.value; } }); start = say; box.replaceChildren(i);
  };
  const keepBox = () => { const t = toggle({ value: keep, label: 'Remember between visits', set: (x) => { keep = x; t.replaceWith(keepBox()); } }); return t; };
  swap();
  dialog(v ? 'Change value' : 'New value', [h('label', { class: 'field' }, 'Name', name, h('small', {}, 'Write {name} in any text box to use it. {name as money} makes it look like $5.00.')), h('label', { class: 'field' }, 'Kind', kind), colBox, h('label', { class: 'field' }, 'Starts as', box), row('Remember it', keepBox())], [['Cancel', () => {}], [v ? 'Save' : 'Add', () => {
    const n = name.value.replace(/[{}]/g, '').trim(); if (!n) { toast('Give it a name.'); return false; }
    if (graph().vars.some((x) => x.id !== v?.id && x.name.toLowerCase() === n.toLowerCase())) { toast(`There is already a value called ${n}.`); return false; }
    const isTable = kind.value === 'table', c = columns(); if (isTable && !c.length) { toast('Give the table at least one column.'); return false; }
    const value = isTable ? asRows(String(start), c) : kind.value === 'list' ? String(start).split('\n').map((x) => x.trim()).filter(Boolean) : kind.value === 'number' ? Number(start) || 0 : start;
    let made; edit((l) => {
      if (v) { const x = l.vars.find((q) => q.id === v.id); if (x.name !== n) rename(l.nodes, x.name, n); made = Object.assign(x, { name: n, type: kind.value, value, keep }); if (isTable) x.cols = c; else delete x.cols; } else { made = { id: uid(), name: n, type: kind.value, value, keep, ...(isTable ? { cols: c } : {}) }; l.vars.push(made); }
    }); then?.(made);
  }, 'primary']]); name.focus(); name.select();
}
const rename = (nodes, from, to) => nodes.forEach((n) => { for (const [k, v] of Object.entries(n.p)) if (typeof v === 'string' && !['code', 'err'].includes(k)) n.p[k] = v.replace(/\{([^{}]+)\}/g, (all, x) => { const [, name, as = ''] = /^\s*(.+?)(\s+as\s+\w+)?\s*$/i.exec(x) || []; return name?.toLowerCase() === from.toLowerCase() ? `{${to}${as}}` : all; }); });
const uses = (text, name) => { const t = String(text).toLowerCase(), k = `{${name.toLowerCase()}`; return t.includes(`${k}}`) || t.includes(`${k} as `); };
function dropValue(v) {
  const used = graph().nodes.filter((n) => shape(n)?.f.some((f) => (f.t === 'var' ? n.p[f.k] === v.id : typeof n.p[f.k] === 'string' && uses(n.p[f.k], v.name)))).length;
  edit((l) => { l.vars = l.vars.filter((x) => x.id !== v.id); }); toast(used ? `${v.name} is gone, but ${used} step${used > 1 ? 's' : ''} still use${used > 1 ? '' : 's'} it.` : `${v.name} is gone.`, ['Undo', st.doUndo]);
}

// ---- cards
function draw() {
  const active = document.activeElement?.closest?.('.lg-card [data-f]'), key = active && [active.closest('.lg-card').dataset.id, active.dataset.f];
  const l = graph(), bad = new Map(logicProblems(st.page(), (id) => id && M.find(st.root(), id)).map((b) => [b.id, b.text]));
  cards.forEach((c, id) => { if (!l.nodes.some((n) => n.id === id)) { c.el.remove(); cards.delete(id); sel.delete(id); writing.delete(id); } });
  const names = new Map(); M.walk(st.root(), (n) => { names.set(n.id, n.name); });
  for (const n of l.nodes) {
    const d = shape(n); if (!d) continue;
    const plugs = l.wires.filter((w) => w.to === n.id || w.from === n.id).map((w) => [w.from, w.port, w.to, w.into]), sig = JSON.stringify([n.t, writing.has(n.id) ? Object.entries(n.p).filter(([k]) => !['code', 'shape', 'err'].includes(k)) : n.p, plugs, writing.has(n.id) ? '' : bad.get(n.id), l.vars.map((v) => [v.id, v.name, v.type, v.cols]), d.f.filter((f) => f.t === 'el').map((f) => names.get(n.p[f.k])), state.project.pages.map((p) => p.name), writing.has(n.id)]);
    let c = cards.get(n.id);
    if (!c || c.sig !== sig) { const el = card(n, d, l, bad.get(n.id), names); c ? c.el.replaceWith(el) : world.append(el); c = { el, sig }; cards.set(n.id, c); }
    c.x = n.x; c.y = n.y; c.el.hidden = !!shutIn(n);
  }
  drawGroups(names);
  if (key) { const f = cards.get(key[0])?.el.querySelector(`[data-f="${key[1]}"]`); if (f && !f.contains(document.activeElement)) (f.matches('input,select,textarea,button') ? f : f.querySelector('input,select,textarea,button'))?.focus({ preventScroll: true }); }
  drawSide(); area.classList.toggle('none', !l.nodes.length);
  area.querySelector('.lg-empty')?.remove(); if (!l.nodes.length) area.append(h('div', { class: 'lg-empty' }, h('strong', {}, 'Make this page do something'), h('p', {}, 'Drag in a step from the left, then pull a line from its dot to the next one. Or add something ready-made. It comes with its own section, so you can try it straight away.'), h('div', {}, STARTERS.map((s) => h('button', { class: 'btn', onclick: () => useStarter(s) }, icon(s.icon, 15), s.name)))));
  place();
}
function card(n, d, l, problem, names) {
  const id = n.id, put = (k, v, key) => edit((g) => { const x = g.nodes.find((q) => q.id === id); if (x) x.p[k] = v; }, key);
  const into = (k) => l.wires.find((w) => w.to === id && w.into === k), used = (p) => l.wires.some((w) => w.from === id && w.port === p);
  const port = (dir, kind, k, label, on) => h('button', { class: `lg-pt p${dir} ${kind} ${on ? 'on' : ''}`, title: `${label}${dir === 'out' ? ': drag to connect' : ''}`, 'aria-label': `${d.l}, ${label}`, 'data-port': k, 'data-dir': dir, 'data-kind': kind, 'data-f': `${dir}-${k}`, onpointerdown: (e) => { if (!e.button) { e.stopPropagation(); pull(e, id, k, dir, kind); } }, onkeydown: (e) => { if (['Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); join(id, k, dir, kind); } } });
  const field = (f) => {
    const v = n.p[f.k] ?? f.d, w = f.t === 'val' && into(f.k), name = typeof f.l === 'function' ? f.l(n.p) : f.l; let c;
    if (w) { const from = nodeAt(w.from); c = h('span', { class: 'lg-from clip' }, icon('link', 12), from ? shape(from).gives.find((g) => g[0] === w.port)?.[1] || shape(from).l : ''); } else if (f.t === 'val' || f.t === 'text') { c = text({ value: v, ph: f.ph || '', set: (x) => put(f.k, x) }); if (f.file) c = h('div', { class: 'lg-file' }, c, iconBtn('folder-open', 'Choose a file', async () => { const a = await pickAsset(f.file); if (a) put(f.k, a); }, { size: 14 })); }
    else if (f.t === 'pick') c = select({ value: v, options: f.o, set: (x) => put(f.k, x) });
    else if (f.t === 'color') c = color({ value: v, set: (x) => put(f.k, x, `${id}:${f.k}`), clear: false });
    else if (f.t === 'page') c = select({ value: v, options: [['again', 'Start this page again'], ...state.project.pages.map((p) => [`page:${p.id}`, p.name]), ['url', 'A web address']], set: (x) => put(f.k, x) });
    else if (f.t === 'var') c = select({ value: v && l.vars.some((x) => x.id === v) ? v : '', ph: 'Choose…', options: [...l.vars.filter((x) => !f.kind || x.type === f.kind).map((x) => [x.id, x.name]), ['+', f.kind ? 'New table…' : 'New value…']], set: (x) => { if (x !== '+') return put(f.k, x); cards.get(id).sig = ''; soon(); valueDialog(null, (made) => put(f.k, made.id), f.kind); } });
    else if (f.t === 'col') { const cs = l.vars.find((x) => x.id === n.p.var)?.cols || []; c = select({ value: v, options: [...(f.none ? [['', f.none]] : []), ...(f.any ? [['*', f.any]] : []), ...(f.none ? [] : [['id', 'id']]), ...cs.map((x) => [x, x]), ...(v && v !== '*' && v !== 'id' && !cs.includes(v) ? [[v, `${v} (gone)`]] : [])], set: (x) => put(f.k, x) }); }
    else c = h('button', { class: `in lg-el ${names.get(v) ? '' : 'dimtext'}`, onclick: (e) => elementMenu(e.currentTarget, (x) => put(f.k, x), !!f.ph && v) }, h('span', { class: 'clip' }, names.get(v) || f.ph || 'Choose…'), icon('chevron-down', 13));
    (c.matches('.lg-file') ? c.firstChild : c).dataset.f = f.k; if (name) (c.matches('input,select,button') ? c : c.querySelector('input,select,button') || c).setAttribute('aria-label', name);
    return h('div', { class: `lg-row ${name ? '' : 'bare'}` }, f.t === 'val' ? port('in', 'val', f.k, name || 'Value', !!w) : null, name ? h('span', { class: 'lg-lb' }, name) : null, c);
  };
  const outs = (list, kind) => list.map(([k, label]) => h('div', { class: `lg-out ${kind}` }, h('span', {}, label), port('out', kind, k, label, used(k))));
  return h('div', { class: `lg-card is-${d.g} ${sel.has(id) ? 'on' : ''} ${writing.has(id) ? 'wide' : ''}`, 'data-id': id, role: 'group', 'aria-label': d.l, tabIndex: 0, onpointerdown: (e) => lift(e, id), onfocus: (e) => { if (e.target === e.currentTarget && !sel.has(id) && e.currentTarget.matches(':focus-visible')) choose([id]); } },
    h('header', {}, d.takes ? port('in', 'flow', 'in', 'Start here', !!into('in')) : null, h('span', { class: 'lg-ic', ...hints(d) }, icon(d.i, 15)), h('strong', {}, d.l), n.t === 'code' && !writing.has(id) ? iconBtn('pencil', 'Change the code', () => openStep(id), { size: 13 }) : null, problem ? h('span', { class: 'lg-bad', title: problem }, icon('triangle-alert', 14)) : null),
    writing.has(id) ? writing.get(id).el : null, visible(n).map(field), outs(d.out, 'flow'), outs(d.gives, 'val'));
}
// ---- writing a step in code: the card opens up, and folds away again when it's done
const writing = new Map();
async function openStep(id) {
  const n = nodeAt(id); if (!n || writing.has(id)) return;
  const box = h('div', { class: 'cm-host' }), say = h('p', { class: 'lg-io', role: 'status' }), w = { el: h('div', { class: 'lg-code', onpointerdown: (e) => e.stopPropagation(), oncontextmenu: (e) => e.stopPropagation(), onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeStep(id); } else if ((e.ctrlKey || e.metaKey) && ['Enter', 's'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); closeStep(id); } } }, box, say, h('footer', {}, h('span', { class: 'hint grow' }, 'The names in the brackets are its inputs. What it returns are its outputs.'), iconBtn('circle-question-mark', 'What you can write', (e) => codeHelp(e.currentTarget), { size: 15 }), h('button', { class: 'btn small primary', onclick: () => closeStep(id) }, 'Done'))) };
  writing.set(id, w); draw(); choose([id]);
  const { createEditor } = await import('./vendor/codemirror.js'); let turn = 0;
  const look = async () => { const me = ++turn, r = await readCode(w.ed.get()); if (me !== turn) return; say.classList.toggle('bad', !!r.err); say.replaceChildren(...(r.err ? [icon('triangle-alert', 13), r.err] : [h('b', {}, 'In '), r.ins.map((x) => x.l).join(', ') || 'nothing', h('b', {}, ' Out '), [...(r.outs.length > 1 || r.outs[0][0] !== 'out' ? r.outs.map((o) => `${o[1]} →`) : []), ...r.gives.map((g) => g[1])].join(', ') || 'nothing'])); if (writing.get(id) === w && w.ed.get() !== (nodeAt(id)?.p.code || SAMPLE)) keep(id, w.ed.get(), r); };
  if (writing.get(id) !== w) return; w.ed = createEditor(box, look); w.ed.set(n.p.code || SAMPLE, 'js', false); look(); w.ed.focus(); requestAnimationFrame(() => { cardIntoView(id); wires(); });
}
// saved as it's typed, so nothing is lost by leaving
function keep(id, code, r) { edit((l) => { const x = l.nodes.find((q) => q.id === id); if (!x) return; x.p.code = code; if (r.err) { x.p.err = r.err; return; } delete x.p.err; const { err, ...s } = r; x.p.shape = s; }, `code:${id}`); }
async function closeStep(id) {
  const w = writing.get(id), n = nodeAt(id); if (!w?.ed || !n) { writing.delete(id); return soon(); }
  const code = w.ed.get(), r = await readCode(code); writing.delete(id); document.activeElement?.blur?.();
  if (code !== n.p.code || !n.p.shape) keep(id, code, r);
  let lost = 0; if (r.err) { soon(); return toast('It still has a mistake, so it won’t run yet.'); }
  const x = nodeAt(id); if (!x) return;
    // lines stay on the dots that are still there
    const d = shape(x), stays = (q) => (q.from !== id || d[q.into === 'in' ? 'out' : 'gives'].some((o) => o[0] === q.port)) && (q.to !== id || q.into === 'in' || d.f.some((f) => f.k === q.into)), l = graph(); lost = l.wires.filter((q) => !stays(q)).length; if (lost) edit((g) => { g.wires = g.wires.filter(stays); });
  soon(); if (lost) toast(`${lost} line${lost > 1 ? 's' : ''} came off, because ${lost > 1 ? 'those dots are' : 'that dot is'} gone.`, ['Undo', st.doUndo]);
}
function cardIntoView(id) { const c = cards.get(id); if (!c) return; const a = area.getBoundingClientRect(), r = c.el.getBoundingClientRect(), dx = r.right > a.right - 20 ? a.right - 20 - r.right : 0, dy = r.bottom > a.bottom - 70 ? Math.max(a.bottom - 70 - r.bottom, a.top + 20 - r.top) : 0; if (dx || dy) { view.x += dx; view.y += dy; place(); } }
const codeHelp = (at) => popover(at, h('div', { class: 'lg-help' }, ...[
  ['Inputs', 'Each name in the brackets gets a dot and a box. Add = 20 to use 20 when the box is empty.', 'function addTax(price, rate = 20)'],
  ['An element as an input', 'Start the name with $ to choose something on your page.', 'function bigger($photo)'],
  ['Outputs', 'Return names in curly brackets and each gets a dot. Return one thing and you get Result.', 'return { tax, total }'],
  ['More than one way out', 'Pick a way by name. You can hand on values too.', "return go('Found', { name })"],
  ['Waiting for something', 'Put async in front of function, then use await.', 'async function getPrice(item)'],
].flatMap(([t, b, c]) => [h('strong', {}, t), h('p', {}, b), h('code', {}, c)])), { width: 330 });
function elementMenu(at, set, clear) {
  const list = h('div', { class: 'scrolly lg-els' });
  const fill = (q = '') => { const out = []; const go = (n, deep) => (n.children || []).forEach((c) => { if (!q || c.name.toLowerCase().includes(q)) out.push(h('button', { style: { paddingLeft: `${9 + (q ? 0 : deep * 12)}px` }, onclick: () => { closePopover(); set(c.id); } }, icon(M.TYPES[c.type]?.icon || 'square', 14), h('span', { class: 'clip' }, c.name))); go(c, deep + 1); }); go(st.root(), 0); list.replaceChildren(...out); };
  fill();
  popover(at, [h('div', { class: 'menu' }, h('button', { onclick: () => { closePopover(); pickOnPage(set); } }, icon('mouse-pointer-click', 15), 'Point at it on the page'), clear ? h('button', { onclick: () => { closePopover(); set(''); } }, icon('x', 15), 'None') : null), h('input', { class: 'in', placeholder: 'Search layers', oninput: (e) => fill(e.target.value.trim().toLowerCase()) }), list], { width: 250 });
}
let banner;
function pickOnPage(set) {
  picking = set; st.emit('logic', false); st.select([]);
  banner = h('div', { class: 'lg-pick', role: 'status' }, icon('mouse-pointer-click', 15), 'Click the element on the page', h('button', { class: 'btn small', onclick: () => cancelPick() }, 'Cancel')); document.body.append(banner);
}
function donePicking(id) { const set = picking; picking = null; banner?.remove(); if (id) set(id); st.emit('logic', true); }
export function cancelPick() { if (!picking) return false; donePicking(null); return true; }
export function dropPick() { picking = null; banner?.remove(); }

// ---- moving and choosing
function choose(ids) { sel = new Set(ids); wire = null; cards.forEach((c, id) => c.el.classList.toggle('on', sel.has(id))); lightGroups(); wires(); }
function lift(e, id) {
  if (e.button || e.target.closest('input,select,textarea,button,.lg-code')) return;
  if (e.shiftKey || e.ctrlKey) { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); choose(s); if (!s.has(id)) return; } else if (!sel.has(id)) choose([id]);
  document.activeElement?.blur?.(); area.focus?.();
  carry(e, true);
}
function carry(e, joins) {
  const from = [...sel].map((k) => [k, nodeAt(k).x, nodeAt(k).y]); let dx = 0, dy = 0;
  drag(e, { cursor: 'grabbing', move: (x, y) => { dx = Math.round(x / view.z); dy = Math.round(y / view.z); from.forEach(([k, X, Y]) => { const c = cards.get(k); if (c) { c.x = X + dx; c.y = Y + dy; } }); homing = joins && (dx || dy) ? homes([...sel]) : null; place(); }, up: () => { const to = homing; homing = null; if (dx || dy) edit((l) => from.forEach(([k, X, Y]) => { const n = l.nodes.find((q) => q.id === k); if (n) { n.x = X + dx; n.y = Y + dy; if (to?.has(k)) setGroup(n, to.get(k)); } })); else place(); } });
}
function lasso(e) {
  const box = area.appendChild(h('div', { class: 'lg-lasso' })), r = area.getBoundingClientRect();
  drag(e, { move: (dx, dy, ev) => { const x = Math.min(e.clientX, ev.clientX), y = Math.min(e.clientY, ev.clientY); Object.assign(box.style, { left: `${x - r.left}px`, top: `${y - r.top}px`, width: `${Math.abs(dx)}px`, height: `${Math.abs(dy)}px` }); },
    up: () => { const b = box.getBoundingClientRect(), hit = (el) => { const q = el.getBoundingClientRect(); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; }; box.remove(); choose([...[...cards].filter(([, c]) => hit(c.el)).map(([id]) => id), ...groups().filter((g) => g.shut && hit(frames.get(g.id).el)).flatMap((g) => members(g.id).map((n) => n.id))]); } });
}
// moving the view leaves the cards and lines alone, so big graphs stay smooth
function pan() {
  views.set(st.page().id, view); world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  area.style.backgroundPosition = `${view.x}px ${view.y}px`; area.style.backgroundSize = `${28 * view.z}px ${28 * view.z}px`;
  world.style.setProperty('--z', view.z);
}
function place() { pan(); cards.forEach((c) => { c.el.style.left = `${c.x}px`; c.el.style.top = `${c.y}px`; }); placeGroups(); wires(); }
export function fitLogic() {
  if (!open || !cards.size) return; fitTo([...[...cards.values()].filter((c) => !c.el.hidden).map((c) => ({ x: c.x, y: c.y, w: c.el.offsetWidth, h: c.el.offsetHeight })), ...[...frames.values()].filter((f) => f.box).map((f) => f.box)]);
}
function fitTo(l) {
  if (!l.length) return; const x0 = Math.min(...l.map((c) => c.x)), y0 = Math.min(...l.map((c) => c.y)), x1 = Math.max(...l.map((c) => c.x + c.w)), y1 = Math.max(...l.map((c) => c.y + c.h)), W = area.clientWidth, H = area.clientHeight - 60;
  const z = clamp(Math.min((W - 80) / (x1 - x0), (H - 60) / (y1 - y0)), 0.04, 1); view = { z, x: (W - (x1 - x0) * z) / 2 - x0 * z, y: (H - (y1 - y0) * z) / 2 + 10 - y0 * z }; place();
}

// ---- groups: a named frame round some steps, which can fold up into one card
const TINTS = { blue: '#3b82f6', green: '#2f9e63', yellow: '#c98a00', red: '#d9485f', purple: '#8a5cf0', grey: '#7a808a' };
const frames = new Map(); let homing = null, naming = null;
const groups = () => graph().groups || [], members = (id) => graph().nodes.filter((n) => n.g === id), chosen = () => graph().nodes.filter((n) => sel.has(n.id));
const shutIn = (n) => n.g && groups().find((g) => g.id === n.g && g.shut), tint = (g) => ({ '--g': TINTS[g.color] || TINTS.blue });
const setGroup = (n, id) => { if (id) n.g = id; else delete n.g; };
const tidy = (l) => { if (!l.groups) return; const used = new Set(l.nodes.map((n) => n.g)); l.groups = l.groups.filter((g) => used.has(g.id)); if (!l.groups.length) delete l.groups; };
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
  menu(at, [[g.shut ? 'Open' : 'Fold up', () => fold(id, !g.shut), { icon: g.shut ? 'maximize-2' : 'minimize-2' }], ['Rename', () => { naming = id; draw(); }, { icon: 'pencil' }], ['Colour', () => tints(at, id), { icon: 'palette' }], ['Duplicate', () => { copy(); paste(); }, { icon: 'copy', key: 'Ctrl D' }], '-', ['Ungroup', ungroup, { icon: 'ungroup', key: 'Ctrl Shift G' }], ['Delete with its steps', remove, { danger: true, icon: 'trash-2', key: 'Del' }]]);
}
const tints = (at, id) => popover(at, h('div', { class: 'lg-tints' }, Object.entries(TINTS).map(([k, v]) => h('button', { style: { background: v }, title: k, 'aria-label': k, onclick: () => { closePopover(); editGroup(id, (g) => { g.color = k; }); } }))), { width: 'auto' });
function showGroup(id) { choose(members(id).map((n) => n.id)); const b = frames.get(id)?.box; if (b) fitTo([b]); }
const lightGroups = () => { const btn = area.querySelector('.lg-gbtn'); if (btn) btn.hidden = !sel.size; frames.forEach((f, id) => { const m = members(id); f.el.classList.toggle('on', m.length > 0 && m.every((n) => sel.has(n.id))); }); };
// what a folded group is joined to outside: one dot for each
function edges(id) {
  const l = graph(), inn = new Set(members(id).map((n) => n.id)), ins = new Map(), outs = new Map();
  const say = (n) => (['named', 'call'].includes(n.t) ? n.p.name : '') || shape(n)?.l || '';
  for (const w of l.wires) {
    if (inn.has(w.to) && !inn.has(w.from)) { const n = nodeAt(w.to); ins.set(`${w.to} ${w.into}`, [w.into === 'in' ? 'flow' : 'val', say(n)]); }
    if (inn.has(w.from) && !inn.has(w.to)) { const n = nodeAt(w.from), s = shape(n), o = [...s.out, ...s.gives].find((x) => x[0] === w.port)?.[1]; outs.set(`${w.from} ${w.port}`, [w.into === 'in' ? 'flow' : 'val', !o || o === 'Next' ? say(n) : `${say(n)}: ${o}`]); }
  }
  return { ins: [...ins], outs: [...outs] };
}
function drawGroups() {
  const list = groups(); frames.forEach((f, id) => { if (!list.some((g) => g.id === id)) { f.el.remove(); frames.delete(id); } });
  for (const g of list) {
    const all = members(g.id), e = g.shut ? edges(g.id) : null, sig = JSON.stringify([g, all.length, e, naming === g.id]); let f = frames.get(g.id);
    if (!f || f.sig !== sig) { const el = frame(g, all.length, e); f ? f.el.replaceWith(el) : world.prepend(el); f = { el, sig }; frames.set(g.id, f); if (naming === g.id) { const i = el.querySelector('input'); requestAnimationFrame(() => { i.focus({ preventScroll: true }); i.select(); }); } }
  }
  lightGroups();
}
function frame(g, count, e) {
  const id = g.id, flip = iconBtn(g.shut ? 'maximize-2' : 'minimize-2', g.shut ? 'Open' : 'Fold up', () => fold(id, !g.shut), { size: 14 }), done = (v) => { if (naming !== id) return; naming = null; v = v.trim(); if (v && v !== g.name) editGroup(id, (x) => { x.name = v; }); else soon(); };
  const name = naming === id ? h('input', { class: 'in', value: g.name, maxlength: 40, 'aria-label': 'Group name', onblur: (ev) => done(ev.target.value), onkeydown: (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(ev.target.value); if (ev.key === 'Escape') done(''); } }) : h('strong', {}, g.name);
  const head = h('header', { tabIndex: 0, 'data-group': id, role: 'group', 'aria-label': `Group: ${g.name}`, title: 'Drag to move, double-click to rename', ondblclick: (ev) => { if (ev.target.closest('button')) return; naming = id; draw(); }, onkeydown: (ev) => { if (ev.target !== ev.currentTarget) return; if (ev.key === 'Enter') { ev.preventDefault(); fold(id, !g.shut); } if (ev.key === 'F2') { naming = id; draw(); } },
    onfocus: (ev) => { if (ev.currentTarget.matches(':focus-visible')) choose(members(id).map((n) => n.id)); },
    onpointerdown: (ev) => { if (ev.button || ev.target.closest('button,input')) return; const all = members(id).map((n) => n.id); choose(ev.shiftKey ? [...sel, ...all] : all); carry(ev); } }, name, h('small', {}, `${count} step${count === 1 ? '' : 's'}`), flip, iconBtn('ellipsis', 'More', (ev) => groupMenu(ev.currentTarget, id), { size: 14 }));
  const row = (dir) => ([k, [kind, label]]) => h('div', { class: `lg-edge to-${dir}` }, h('span', { class: `lg-pt p${dir} ${kind} on`, 'data-dot': k }), h('span', { class: 'clip' }, label));
  return h('div', { class: `lg-group ${g.shut ? 'shut' : ''}`, style: tint(g), 'data-gid': id }, head, e ? h('div', { class: 'lg-edges' }, h('div', {}, e.ins.map(row('in'))), h('div', {}, e.outs.map(row('out')))) : null);
}
const PAD = 22;
const around = (l) => { const x = Math.min(...l.map((c) => c.x)), y = Math.min(...l.map((c) => c.y)); return { x: x - PAD, y: y - PAD, w: Math.max(...l.map((c) => c.x + c.el.offsetWidth)) - x + PAD * 2, h: Math.max(...l.map((c) => c.y + c.el.offsetHeight)) - y + PAD * 2 }; };
function placeGroups() {
  const l = graph();
  for (const g of groups()) {
    const f = frames.get(g.id); if (!f) continue;
    const all = l.nodes.filter((n) => (homing?.has(n.id) ? homing.get(n.id) : n.g) === g.id).map((n) => cards.get(n.id)).filter(Boolean); f.el.hidden = !all.length; if (!all.length) continue;
    f.el.classList.toggle('aim', !!homing && [...homing].some(([id, to]) => to === g.id && nodeAt(id)?.g !== g.id));
    if (g.shut) { const x = Math.min(...all.map((c) => c.x)), y = Math.min(...all.map((c) => c.y)); f.el.style.left = `${x}px`; f.el.style.top = `${y}px`; f.box = { x, y, w: f.el.offsetWidth, h: f.el.offsetHeight }; continue; }
    const b = around(all); f.box = { ...b, y: b.y - 34, h: b.h + 34 }; Object.assign(f.el.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
  }
}
// where moved steps end up: in the frame they're over, in their own while they're near it, or in none
function homes(ids) {
  const l = graph(), moving = new Set(ids), out = new Map(), rest = new Map();
  for (const g of groups()) if (!g.shut) { const still = l.nodes.filter((n) => n.g === g.id && !moving.has(n.id)).map((n) => cards.get(n.id)).filter(Boolean); rest.set(g.id, still.length ? around(still) : null); }
  const inBox = (b, x, y, m) => b && x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;
  for (const id of ids) {
    const n = nodeAt(id), c = cards.get(id); if (!c || shutIn(n) || (n.g && !rest.get(n.g))) continue;
    const x = c.x + c.el.offsetWidth / 2, y = c.y + c.el.offsetHeight / 2, over = [...rest].find(([, b]) => inBox(b, x, y, 0))?.[0], to = over || (n.g && inBox(rest.get(n.g), x, y, 220) ? n.g : '');
    if (to !== (n.g || '')) out.set(id, to);
  }
  return out;
}
const groupUnder = (x, y) => groups().find((g) => { const b = !g.shut && frames.get(g.id)?.box; return b && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h; })?.id;

// ---- wires
const spot = (id, k, dir) => { const n = nodeAt(id), f = n && shutIn(n), p = f ? frames.get(f.id)?.el.querySelector(`.p${dir}[data-dot="${id} ${k}"]`) : cards.get(id)?.el.querySelector(`.lg-pt.p${dir}[data-port="${k}"]`); if (!p) return null; const a = p.getBoundingClientRect(); return toWorld(a.left + a.width / 2, a.top + a.height / 2); };
const curve = ([x1, y1], [x2, y2]) => { const b = Math.max(36, Math.min(160, Math.abs(x2 - x1) * 0.5 + (x2 < x1 ? 40 : 0))); return `M${x1} ${y1} C${x1 + b} ${y1} ${x2 - b} ${y2} ${x2} ${y2}`; };
function wires(extra) {
  const home = new Map(graph().nodes.map((n) => [n.id, shutIn(n)?.id]));
  lines.replaceChildren(...graph().wires.flatMap((w, i) => {
    if (home.get(w.from) && home.get(w.from) === home.get(w.to)) return [];
    const a = spot(w.from, w.port, 'out'), b = spot(w.to, w.into, 'in'); if (!a || !b) return [];
    const d = curve(a, b), on = wire === i, kind = w.into === 'in' ? 'flow' : 'val', lit = sel.has(w.from) || sel.has(w.to);
    const hit = document.createElementNS(SVG, 'path'), p = document.createElementNS(SVG, 'path'); hit.setAttribute('d', d); hit.setAttribute('class', 'hit'); p.setAttribute('d', d); p.setAttribute('class', `${kind} ${on ? 'on' : ''} ${lit ? 'lit' : ''}`);
    hit.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); document.activeElement?.blur?.(); choose([]); wire = i; wires(); }); return [p, hit];
  }));
  if (extra) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', extra); p.setAttribute('class', 'loose'); lines.append(p); }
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
  const at = old ? { id: old.from, k: old.port, dir: 'out' } : { id, k, dir }, a = spot(at.id, at.k, at.dir);
  let lit; const light = (p) => { lit?.classList.remove('aim'); lit = p; lit?.classList.add('aim'); };
  drag(e, { cursor: 'crosshair', move: (dx, dy, ev) => { if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; const b = toWorld(ev.clientX, ev.clientY); light(landing(ev.clientX, ev.clientY, at.dir, kind, at.id)?.el); wires(at.dir === 'out' ? curve(a, b) : curve(b, a)); },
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
  joining = joining?.id === id && joining.k === k ? null : { id, k, dir, kind }; if (joining) { cards.get(id).el.querySelector(`.lg-pt.p${dir}[data-port="${k}"]`).classList.add('aim'); toast('Now click the dot to connect it to.'); }
}

// ---- adding
function add(t, x, y, link, from) {
  untip(); const n = { id: uid(), t, x: 0, y: 0, p: from ? { code: from.code, shape: clone(from.shape) } : t === 'code' ? { code: '' } : defaults(t) }, d = shape(n), l = graph(), r = area.getBoundingClientRect();
  if (x === undefined) { [x, y] = toWorld(r.left + r.width / 2 - 110, r.top + r.height / 3); while (l.nodes.some((q) => Math.abs(q.x - x) < 24 && Math.abs(q.y - y) < 24)) { x += 28; y += 28; } }
  n.x = Math.round(x); n.y = Math.round(y);
  const first = d.f.find((f) => f.t === 'el' && !f.ph); if (first && state.sel.length === 1 && M.find(st.root(), state.sel[0])) n.p[first.k] = state.sel[0];
  const v = d.f.find((f) => f.t === 'var'), fits = v ? l.vars.filter((x) => !v.kind || x.type === v.kind) : []; if (fits.length === 1) n.p[v.k] = fits[0].id;
  const under = groupUnder(n.x + 112, n.y + 50); if (under) n.g = under;
  edit((g) => { g.nodes.push(n); if (link) { const w = link.dir === 'out' ? { from: link.id, port: link.k, to: n.id, into: link.kind === 'flow' ? 'in' : visible(n).find((f) => f.t === 'val')?.k } : { from: n.id, port: (link.kind === 'flow' ? d.out : d.gives)[0]?.[0], to: link.id, into: link.k }; if (w.into && w.port) { if (w.into !== 'in') g.wires = g.wires.filter((q) => q.to !== w.to || q.into !== w.into); g.wires.push(w); } } });
  requestAnimationFrame(() => requestAnimationFrame(() => { if (cards.has(n.id)) { choose([n.id]); if (t === 'code' && !from) openStep(n.id); } }));
}
const suits = (d, l) => !l || (d.g === 'own' && !d.f.length ? l.kind === 'flow' : l.dir === 'out' ? (l.kind === 'flow' ? d.takes : d.f.some((f) => f.t === 'val')) : l.kind === 'flow' ? d.out.length > 0 : d.gives.length > 0);
function addMenu(cx, cy, link) {
  const [x, y] = toWorld(cx, cy), list = h('div', { class: 'scrolly lg-list' });
  const fill = (q = '') => list.replaceChildren(...GROUPS.flatMap(([g]) => Object.entries(NODES).filter(([, d]) => d.g === g && suits(d, link) && d.l.toLowerCase().includes(q))).map(([t, d]) => h('button', { class: `lg-tile is-${d.g}`, ...hints(d), onclick: () => { closePopover(); untip(); add(t, link?.dir === 'in' ? x - 240 : x, y - 20, link); } }, icon(d.i, 15), h('span', {}, d.l))));
  fill(); popover({ x: cx, y: cy }, [h('input', { class: 'in', placeholder: 'Search steps', oninput: (e) => fill(e.target.value.trim().toLowerCase()), onkeydown: (e) => { if (e.key === 'Enter') list.querySelector('button')?.click(); } }), list], { width: 230, onclose: () => { untip(); if (open) wires(); } }).querySelector('input').focus();
}
const starters = (e) => menu(e.currentTarget, STARTERS.map((s) => [s.name, () => useStarter(s), { icon: s.icon }]));
function useStarter(s) {
  const made = s.make(), pr = state.project;
  edit((l) => {
    const ids = {}, r = st.root(); M.adopt(pr, made.section, { ids }); const foot = r.children.at(-1)?.tag === 'footer' ? r.children.length - 1 : r.children.length; r.children.splice(foot, 0, made.section);
    merge(l, { vars: made.vars, nodes: made.nodes, wires: made.wires, groups: made.groups }, ids, true);
  });
  requestAnimationFrame(() => requestAnimationFrame(() => fitLogic())); toast('Added to the bottom of your page, with its steps here.', ['Try it', () => st.emit('try', made.section)]);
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
function copy() { const l = graph(); if (!sel.size) return; const nodes = l.nodes.filter((n) => sel.has(n.id)), t = JSON.stringify(nodes).toLowerCase(); clip = clone({ nodes, groups: groups().filter((g) => members(g.id).every((n) => sel.has(n.id))), wires: l.wires.filter((w) => sel.has(w.from) && sel.has(w.to)), vars: l.vars.filter((v) => t.includes(v.id.toLowerCase()) || uses(t, v.name)) }); clip.times = 0; }
function paste() { if (!clip) return; let ids; const k = 30 * ++clip.times; edit((l) => { ids = merge(l, clip, {}, false, k, k); }); draw(); choose(ids); }
function unplug() { edit((l) => { l.wires = l.wires.filter((w) => !sel.has(w.from) && !sel.has(w.to)); }); }
function remove() { if (wire !== null) { const i = wire; wire = null; return edit((l) => { l.wires.splice(i, 1); }); } if (sel.size) edit((l) => { l.nodes = l.nodes.filter((n) => !sel.has(n.id)); l.wires = l.wires.filter((w) => !sel.has(w.from) && !sel.has(w.to)); }); }
export function logicKey(k, c, shift) {
  if (c) { const f = { c: copy, v: paste, d: () => { copy(); paste(); }, x: () => { copy(); remove(); }, a: () => choose(cards.keys()), g: () => (shift ? ungroup() : group()), 0: fitLogic }[k]; if (f) f(); return !!f; }
  if (k === 'delete' || k === 'backspace') { remove(); return true; }
  if (k === 'escape') { if (joining || sel.size || wire !== null) { joining = null; document.querySelectorAll('.lg-pt.aim').forEach((p) => p.classList.remove('aim')); choose([]); } else st.emit('logic', false); return true; }
  const d = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k]; if (!d || !sel.size) return false;
  const n = shift ? 40 : 8; edit((l) => l.nodes.forEach((q) => { if (sel.has(q.id)) { q.x += d[0] * n; q.y += d[1] * n; } }), `nudge:${[...sel]}`); return true;
}
export function showNode(id) { const f = nodeAt(id) && shutIn(nodeAt(id)); if (f) { fold(f.id, false); draw(); } requestAnimationFrame(() => { const c = cards.get(id); if (!c) return; view = { z: 1, x: area.clientWidth / 2 - c.x - 110, y: area.clientHeight / 3 - c.y }; place(); choose([id]); }); }
