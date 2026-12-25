import { h, icon, clamp, drag, round } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { EASINGS } from './generate.js';
import { seek, computed, syncAnims } from './canvas.js';
import { iconBtn, select, num, text, menu, popover, closePopover, seg, row } from './controls.js';
import { PATH, targets, lengthOf } from './motion.js';
import { gallery, savePreset } from './presets.js';
import { pathMenu, setPath, pathFromMoves } from './pathtool.js';
import { handles, toBezier, easer, read, valueAt as numsAt, picture } from './curves.js';
const { state, root, primary, activeAnim, openAnims, lead, startOf } = st;
const T = state.timeline;

const PROPS = [['translate', 'Move', '0px 0px'], ['scale', 'Scale', '1'], ['rotate', 'Rotate', '0deg'], ['opacity', 'Opacity', '1'], ['filter', 'Filter', 'blur(0px)'], ['color', 'Text colour'], ['background-color', 'Fill colour'], ['border-radius', 'Roundness'], ['width', 'Width'], ['height', 'Height'], ['left', 'Left'], ['top', 'Top'], ['clip-path', 'Mask', 'inset(0% 0% 0% 0%)'], ['box-shadow', 'Shadow'], ['letter-spacing', 'Letter spacing'], ['transform', '3D transform', 'perspective(900px) rotateY(0deg)'], ['background-position', 'Background position'], ['font-variation-settings', 'Variable font']];
const label = (p) => p === PATH ? 'Path' : PROPS.find((x) => x[0] === p)?.[1] || p;
const WHEN = [['load', 'On load'], ['view', 'When seen'], ['hover', 'On hover'], ['click', 'On click'], ['scroll', 'With scroll']], CURVE = ['#f0a63a', '#5aa9ff', '#5fd08a', '#e57bd0'];
let host, laneW = 600, scale = 1, led = null, held = null, again = false;
export function initTimeline(el) {
  host = el;
  st.on('timeline', draw);
  st.on('sel', () => { if (T.open && lead()?.[1].id !== led?.id) { follow(); syncAnims(); } draw(); });
  st.on('doc', () => { if (!host.contains(document.activeElement?.closest?.('input')) || document.querySelector('.drag-shield')) draw(); });
  new ResizeObserver(() => { const w = host.querySelector('.tl-ruler')?.clientWidth; if (w && Math.abs(w - laneW) > 2) draw(); }).observe(host);
  host.addEventListener('wheel', wheel, { passive: false });
}
export function toggleTimeline(open = !T.open) {
  T.open = open; T.playing = false; T.rec = open && T.rec;
  if (open && !activeAnim()) T.animId = primary().anims?.[0]?.id || null;
  st.emit('timeline');
}
// times are kept from the start of the animation being worked on; the ruler counts from when it's set off
const frame = () => 1000 / state.project.fps;
const snapT = (t) => Math.round(Math.round(t / frame()) * frame());
const lag = () => (lead() ? startOf(lead()[1]) : 0);
const local = (a) => T.time + lag() - startOf(a);
const X = (abs) => (abs - T.from) * scale, absAt = (clientX) => (clientX - host.querySelector('.tl-ruler').getBoundingClientRect().left) / scale + T.from;
const reach = () => Math.max(...openAnims().map(([n, a]) => startOf(a) + lengthOf(n, a)));
const first = () => Math.min(...openAnims().map(([, a]) => startOf(a)));
// switching to another open animation leaves the playhead where it is on the ruler
function follow() {
  const a = lead()?.[1]; if (!a) { led = null; return; }
  if (led && led.id !== a.id && T.more.length) T.time += led.start - startOf(a);
  led = { id: a.id, start: startOf(a) };
}
export function setTime(t) {
  const l = lead(); if (!l) return;
  const d = lag(); T.time = clamp(t, Math.min(0, first() - d), reach() - d); seek(T.time);
  const head = host.querySelector('.tl-head'), out = host.querySelector('.tl-time'), x = X(T.time + d);
  if (T.playing && T.zoom > 1 && (x < 0 || x > laneW)) { T.from = Math.max(0, T.time + d); return draw(); }
  if (head) head.style.left = `${x}px`;
  if (out) out.textContent = clock();
  if (!T.playing) host.querySelectorAll('.tl-val').forEach((i) => { if (document.activeElement !== i) i.value = valueAt(i.of, i.dataset.p); });
}
export const step = (n) => { T.playing = false; setTime(snapT(T.time + n * frame())); draw(); };
const clock = () => `${((T.time + lag()) / 1000).toFixed(2)}s  ·  frame ${Math.round((T.time + lag()) / frame())}`;
const hereIn = (a, p) => a.tracks[p]?.find((k) => Math.abs(k.t - local(a)) < 2);
const tidy = (v) => String(v).replace(/-?\d+\.\d{3,}/g, (m) => round(+m, 2));
// what a property is right now; a path is how far along it is
const seen = (n, a, p) => { const l = a.tracks[p]; return p === PATH ? (l?.length ? `${round(numsAt(read(p, l), l, a.ease, local(a))[0], 1)}%` : '0%') : tidy(computed(targets(n, a)[0]?.[0].id || n.id, p)); };
const valueAt = ([n, a], p) => hereIn(a, p)?.v ?? seen(n, a, p);
export function play() {
  const l = lead(); if (!l) return; const a = l[1], end = () => reach() - lag(), start = () => first() - lag();
  T.playing = !T.playing;
  if (T.playing) {
    if (T.time >= end() - 1) T.time = start();
    let last = performance.now();
    const loop = (now) => { if (!T.playing || !T.open || !lead()) return; let t = T.time + now - last; last = now; if (t >= end()) { if (again || a.loop === 'infinite' || a.loop > 1) t = start() + ((t - start()) % Math.max(1, end() - start())); else { T.playing = false; setTime(end()); return draw(); } } setTime(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  draw();
}

// ---- keyframes, picked in any of the open animations
const kid = (a, p, t) => `${a.id}|${p}|${t}`;
const picked = () => (T.open ? openAnims().flatMap(([n, a]) => Object.entries(a.tracks).flatMap(([p, l]) => l.filter((k) => T.keys.includes(kid(a, p, k.t))).map((k) => ({ n, a, p, k })))) : []);
export const keysPicked = () => picked().length;
export function pickKeys(list) { T.keys = list; draw(); }
export function pickAllKeys() {
  const all = T.open ? openAnims().flatMap(([, a]) => Object.entries(a.tracks).flatMap(([p, l]) => l.map((k) => kid(a, p, k.t)))) : [];
  if (!all.length || all.every((k) => T.keys.includes(k))) return false;
  pickKeys(all); return true;
}
const change = (fn, key) => st.commit(fn, key ? `anim:${key}` : '');
export function deleteKeys() { const ids = T.keys; change(() => openAnims().forEach(([, a]) => { for (const p of Object.keys(a.tracks)) { a.tracks[p] = a.tracks[p].filter((k) => !ids.includes(kid(a, p, k.t))); if (!a.tracks[p].length) delete a.tracks[p]; } })); T.keys = []; draw(); }
export function copyKeys() { const l = picked(), t0 = Math.min(...l.map(({ k }) => k.t)); state.keyClip = l.map(({ p, k }) => ({ p, t: k.t - t0, v: k.v, e: k.e })); state.clipboard = null; }
export function pasteKeys() {
  const c = state.keyClip, a = lead()?.[1]; if (!c?.length || !a) return; const at = Math.max(0, snapT(T.time));
  change(() => { a.duration = Math.max(a.duration, ...c.map((k) => at + k.t)); T.keys = c.map((k) => { const t = Math.round(at + k.t); st.setKey(a, k.p, t, k.v, k.e); return kid(a, k.p, a.tracks[k.p].find((q) => Math.abs(q.t - t) < 2).t); }); });
}
const room = () => { const l = picked(); return [-Math.min(...l.map(({ k }) => k.t)), Math.min(...l.map(({ a, k }) => a.duration - k.t))]; };
export function moveKeys(dt, key) {
  if (!picked().length) return;
  dt = clamp(dt, ...room()); if (!dt) return;
  change(() => {
    const mine = new Set(T.keys), next = [];
    for (const [, a] of openAnims()) for (const [p, l] of Object.entries(a.tracks)) {
      const go = l.filter((k) => mine.has(kid(a, p, k.t))), stay = l.filter((k) => !go.includes(k)); if (!go.length) continue;
      go.forEach((k) => { k.t = Math.round(k.t + dt); next.push(kid(a, p, k.t)); });
      a.tracks[p] = [...go, ...stay.filter((k) => !go.some((g) => Math.abs(g.t - k.t) < 2))].sort((c, d) => c.t - d.t);
    }
    T.keys = next;
  }, key);
}
export const nudgeKeys = (n) => moveKeys(n * frame(), 'nudge');

// ---- which animations are open
const every = () => { const l = []; M.walk(root(), (n) => { for (const a of n.anims || []) l.push([n, a]); }); return l; };
function leadWith(n, a) { if (lead()?.[1] === a && primary() === n) return; const keys = T.keys; T.animId = a.id; if (primary() !== n) st.select(n.id); T.animId = a.id; T.keys = keys; follow(); st.emit('timeline'); }
function openAlso(a) { const l = lead()?.[1]; T.more = [...new Set([...T.more, ...(l ? [l.id] : []), a.id])]; st.emit('timeline'); }
function shutOne(a) {
  T.more = T.more.filter((x) => x !== a.id); T.keys = T.keys.filter((k) => !k.startsWith(`${a.id}|`));
  if (T.animId === a.id) { const next = openAnims().find(([, x]) => x !== a); if (!next) { T.animId = null; return toggleTimeline(false); } return leadWith(...next); }
  st.emit('timeline');
}
function openMenu(e) {
  const all = every(), open = openAnims().map(([, a]) => a.id);
  menu(e.currentTarget, [...all.map(([n, a]) => [`${n.name}: ${a.name}`, () => (open.includes(a.id) ? shutOne(a) : openAlso(a)), { on: open.includes(a.id) }]), all.length > 1 ? '-' : null,
    all.length > 1 ? ['Open them all', () => { T.more = all.map(([, a]) => a.id); st.emit('timeline'); }] : null, open.length > 1 ? ['Only this one', () => { const a = lead()[1]; T.more = []; if (activeAnim() !== a) leadWith(...lead()); st.emit('timeline'); }] : null]);
}

function wheel(e) {
  if (!T.open || !lead() || !e.target.closest('.tl-ruler, .lane, .tl-plot')) return;
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomTo(T.zoom * Math.exp(-e.deltaY / 300), absAt(e.clientX)); } else if ((e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) && T.zoom > 1) { e.preventDefault(); T.from += ((e.deltaX || e.deltaY) / scale); draw(); }
}
function zoomTo(z, at = T.time + lag()) { const x = X(at), full = reach() * 1.08; T.zoom = clamp(z, 1, 40); const s = (laneW * T.zoom) / full; T.from = at - x / s; draw(); }

function settings(n, a) {
  const set = (k) => (v) => change(() => { a[k] = v; }, k), sc = a.trigger === 'scroll';
  return {
    name: h('div', { class: 'w110' }, text({ value: a.name, set: (v) => set('name')(v || a.name) })),
    when: select({ value: a.trigger, options: WHEN, set: set('trigger') }),
    length: num({ label: 'Length', value: `${a.duration}ms`, unit: 'ms', step: 50, min: 50, set: (v) => { const d = Math.max(50, toMs(v)); change(() => stretch(a, d), 'dur'); } }),
    wait: sc ? null : num({ label: 'Wait', value: `${a.delay || 0}ms`, unit: 'ms', step: 50, min: 0, set: (v) => set('delay')(toMs(v)) }),
    loop: sc ? null : select({ value: String(a.loop), options: [['1', 'Once'], ['2', 'Twice'], ['3', '3 times'], ['infinite', 'Forever']], set: (v) => set('loop')(v === 'infinite' ? v : +v) }),
    dir: sc ? null : select({ value: a.direction, options: [['normal', 'Forwards'], ['reverse', 'Backwards'], ['alternate', 'There and back']], set: set('direction') }),
    each: n !== root() && M.isContainer(n) && n.children.length > 1 ? select({ value: a.each ? 'each' : '', options: [['', 'The whole thing'], ['each', 'Each thing inside']], set: (v) => { change(() => { if (v) a.each = 120; else { delete a.each; delete a.from; } }); if (v) T.rec = false; again2(); } }) : null,
    gap: a.each ? num({ label: 'Gap', value: `${a.each}ms`, unit: 'ms', step: 10, min: 10, set: (v) => set('each')(Math.max(1, toMs(v))) }) : null,
    from: a.each ? select({ value: a.from || 'first', options: [['first', 'From the first'], ['last', 'From the last'], ['center', 'From the middle'], ['random', 'Mixed up']], set: set('from') }) : null,
    fps: select({ value: String(state.project.fps), options: [['12', '12 fps'], ['24', '24 fps'], ['30', '30 fps'], ['60', '60 fps']], set: (v) => st.commit(() => { state.project.fps = +v; }) }),
  };
}
let again2 = () => {};
function showSettings(at) { const make = () => { const l = lead(); if (!l) return null; const m = settings(...l); return [m.each && row('Plays on', m.each), m.gap && row('One every', m.gap), m.from && row('Order', m.from), m.wait && row('Wait', m.wait), m.loop && row('Plays', m.loop), m.dir && row('Direction', m.dir), row('Frame rate', m.fps), h('button', { class: 'btn small', onclick: () => { closePopover(); savePreset(lead()[1]); } }, icon('bookmark-plus', 14), 'Save this movement')]; }; const box = h('div', { class: 'tl-more' }, make()); again2 = () => { if (box.isConnected) box.replaceChildren(...make().filter(Boolean)); }; popover(at, box, { width: 270 }); }
const stretch = (a, d) => { const k = d / a.duration; Object.values(a.tracks).forEach((l) => l.forEach((q) => { q.t = Math.round(q.t * k); })); a.duration = d; };

function draw() {
  if (!host) return;
  host.hidden = !T.open;
  if (!T.open || !state.project) return;
  const n = primary(), groups = openAnims(), closeBtn = () => iconBtn('x', 'Close timeline', () => toggleTimeline(false));
  if (!groups.length) {
    T.playing = false; led = null;
    host.replaceChildren(h('div', { class: 'tl-bar' }, h('strong', {}, 'Timeline'), h('span', { class: 'grow' }), every().length ? h('button', { class: 'btn small apply', onclick: openMenu }, icon('list-video', 14), 'Animations') : null, closeBtn()),
      n === root() ? h('div', { class: 'empty flat' }, h('p', {}, 'Select something on the page to animate it.')) : h('div', { class: 'mvs' }, h('div', { class: 'mvs-top' }, h('strong', {}, `Pick how ${state.sel.length > 1 ? 'they move' : `${n.name} moves`}`), h('span', { class: 'grow' }), h('button', { class: 'btn small apply', onclick: () => st.addAnim() }, icon('plus', 14), 'Start from nothing')), gallery()));
    return;
  }
  follow(); const [ln, la] = lead(), S = settings(ln, la), tight = host.clientWidth < 1180;
  const bar = h('div', { class: 'tl-bar' },
    iconBtn('skip-back', 'Back to start', () => { T.playing = false; setTime(first() - lag()); draw(); }), iconBtn('step-back', 'Previous frame ( , )', () => step(-1)), iconBtn(T.playing ? 'pause' : 'play', 'Play (Space)', play), iconBtn('step-forward', 'Next frame ( . )', () => step(1)), iconBtn('repeat', 'Keep playing over and over', () => { again = !again; draw(); }, { on: again }),
    h('button', { class: `rec ${T.rec ? 'on' : ''}`, disabled: !!la.each, 'aria-pressed': String(!!T.rec), title: la.each ? 'Recording works on one thing at a time. Set Plays on to The whole thing first' : 'While recording, moving, resizing or styling this element sets keyframes at the playhead', onclick: () => { T.rec = !T.rec; draw(); st.emit('sel'); } }, h('i'), 'Record'),
    h('span', { class: 'tl-time' }, clock()), h('span', { class: 'grow' }),
    S.name, S.when, S.length, tight ? null : [S.wait, S.loop, S.dir, S.fps], iconBtn('route', la.path ? 'Change the path it follows' : 'Follow a path', (e) => pathMenu(e.currentTarget, la), { on: !!la.path }), iconBtn('sliders-horizontal', 'More animation settings', (e) => showSettings(e.currentTarget), { on: !!la.each }),
    closeBtn());

  const full = reach() * 1.08; laneW = Math.max(200, host.clientWidth - 288); scale = (laneW * T.zoom) / full; T.from = clamp(T.from, 0, full - full / T.zoom);
  const tick = [10, 20, 50, 100, 250, 500, 1000, 2000, 5000].find((x) => x * scale > 56) || 10000, ticks = [], to = T.from + full / T.zoom;
  for (let t = Math.floor(T.from / tick) * tick; t <= to; t += tick) ticks.push(h('span', { style: { left: `${X(t)}px` } }, `${round(t / 1000, 2)}s`));
  if (frame() * scale > 5) for (let i = Math.floor(T.from / frame()); i * frame() <= to; i++) ticks.push(h('i', { style: { left: `${X(i * frame())}px` } }));
  const ruler = h('div', { class: 'tl-ruler', title: 'Ctrl + wheel to zoom, Shift + wheel to move along', onpointerdown: (e) => { T.playing = false; const go = (x) => setTime(snapT(absAt(x)) - lag()); go(e.clientX); drag(e, { cursor: 'ew-resize', move: (_, __, ev) => go(ev.clientX), up: draw }); } }, ticks);

  const keep = host.querySelector('.tl-rows')?.scrollTop || 0;
  const corner = h('div', { class: 'tl-name tl-corner' }, seg({ value: T.view, off: false, options: [['keys', 'diamond', 'Keyframes'], ['graph', 'spline', 'Curves: shape how each change speeds up and slows down']], set: (v) => { T.view = v; draw(); } }), iconBtn('list-video', 'Open more animations', openMenu, { on: groups.length > 1 }), h('span', { class: 'grow' }),
    iconBtn('zoom-out', 'Zoom out', () => zoomTo(T.zoom / 1.6), { disabled: T.zoom <= 1, size: 15 }), iconBtn('zoom-in', 'Zoom in', () => zoomTo(T.zoom * 1.6), { size: 15 }));
  const heads = groups.map((g) => head(g, groups.length)), rows = T.view === 'graph' ? null : groups.flatMap((g, i) => [heads[i], ...tracks(g)]);
  const others = every().filter(([, b]) => !groups.some(([, a]) => a === b) && b.trigger === la.trigger && ['load', 'view'].includes(b.trigger));
  const area = T.view === 'graph' ? graph(groups) : h('div', { class: 'tl-rows', onpointerdown: boxPick }, rows, others.length ? [h('div', { class: 'tl-row tl-also' }, h('div', { class: 'tl-name' }, h('span', {}, 'Also on this page')), h('div', { class: 'lane' })), others.map(([o, b]) => h('div', { class: 'tl-row dim2' }, h('div', { class: 'tl-name' }, h('span', { title: b.name }, o.name), iconBtn('plus', `Open ${b.name} here too`, () => openAlso(b), { size: 14 })), h('div', { class: 'lane' }, span(o, b))))] : null);
  host.replaceChildren(bar, h('div', { class: 'tl-body' }, h('div', { class: 'tl-top' }, corner, ruler), area,
    h('div', { class: 'tl-over' }, h('div', { class: 'tl-end', title: 'End of the animation', style: { left: `${X(startOf(la) + lengthOf(ln, la))}px` } }), h('div', { class: 'tl-head', style: { left: `${X(T.time + lag())}px` } }))));
  const list = host.querySelector('.tl-rows'); if (list) list.scrollTop = keep;
}
// the bar showing when an animation runs: drag it to start later, or its end to make it longer
function span(n, a) {
  const on = lead()[1] === a, b = h('button', { class: `obar ${on ? 'on' : ''}`, title: `${n.name}: ${a.name}\nDrag to change when it starts`, style: { left: `${X(startOf(a))}px`, width: `${a.duration * scale}px` },
    onpointerdown: (e) => {
      if (e.button) return; e.stopPropagation(); const end = e.target.closest('i'), d0 = startOf(a), l0 = a.duration, k0 = scale; let mv = false;
      const wait = (dx) => snapT(Math.max(0, d0 + dx / k0)), len = (dx) => Math.max(50, snapT(l0 + dx / k0));
      drag(e, { cursor: 'ew-resize', move: (dx) => { if (Math.abs(dx) > 3) mv = true; if (!mv) return; if (end) b.style.width = `${len(dx) * k0}px`; else if (a.trigger !== 'scroll') b.style.left = `${X(wait(dx))}px`; },
        up: (dx) => { if (!mv) return leadWith(n, a); if (end) change(() => stretch(a, len(dx))); else if (a.trigger !== 'scroll') change(() => { a.delay = wait(dx); }); } });
    } }, h('span', {}, a.name), h('i', { title: 'Drag to change the length' }));
  return a.each && lengthOf(n, a) > a.duration ? [h('span', { class: 'otail', title: 'Until the last one is done', style: { left: `${X(startOf(a))}px`, width: `${lengthOf(n, a) * scale}px` } }), b] : b;
}
function head([n, a], many) {
  const on = lead()[1] === a, pinned = T.more.includes(a.id);
  return h('div', { class: `tl-row tl-group ${on ? 'on' : ''}` }, h('div', { class: 'tl-name' }, h('button', { class: 'grow clip', title: `${n.name}: ${a.name}`, onclick: () => leadWith(n, a) }, h('strong', {}, n.name), many > 1 ? h('small', {}, a.name) : null), addProp([n, a]),
    many > 1 ? iconBtn('x', `Close ${a.name}`, () => shutOne(a), { size: 13 }) : iconBtn(pinned ? 'pin-off' : 'pin', pinned ? 'Stop keeping it open' : 'Keep it open when you select something else', () => { T.more = pinned ? T.more.filter((x) => x !== a.id) : [...T.more, a.id]; draw(); }, { size: 13, on: pinned })), h('div', { class: 'lane' }, span(n, a)));
}
function addProp([n, a]) {
  const add = (p, d) => { let v = p.startsWith('--') ? computed(n.id, p) : seen(n, a, p); if (!v || v === 'none' || v === 'auto' || v === 'normal') v = d || v; if (!v) return st.emit('toast', `"${p}" can't be animated here.`); T.prop = `${a.id}|${p}`; change(() => st.setKey(a, p, local(a), v)); };
  const btn = h('button', { class: 'btn small', title: 'Animate something else about it', onclick: () => {
    const custom = h('input', { class: 'in mono', placeholder: 'Any CSS property', onkeydown: (e) => { if (e.key === 'Enter' && custom.value.trim()) { closePopover(); add(custom.value.trim()); } } });
    popover(btn, h('div', { class: 'menu scrolly' }, a.path ? null : h('button', { onclick: () => { closePopover(); leadWith(n, a); const p = pathFromMoves(a); if (p) setPath(a, p); else pathMenu(btn, a); } }, h('span', {}, pathFromMoves(a) ? 'Path, from its moves' : 'Path…')), PROPS.filter(([p]) => !a.tracks[p] && !(a.path && p === 'translate')).map(([p, l, d]) => h('button', { onclick: () => { closePopover(); add(p, d); } }, h('span', {}, l))), custom), { width: 190 });
  } }, icon('plus', 13), 'Property');
  return btn;
}
const delKey = (a, p, t) => change(() => { a.tracks[p] = a.tracks[p].filter((q) => q.t !== t); if (!a.tracks[p].length) delete a.tracks[p]; });
function valueBox(g, p) {
  const [n, a] = g, val = h('input', { class: 'in mono tl-val', value: valueAt(g, p), spellcheck: false, 'aria-label': `${label(p)} at the playhead`, onchange: () => { if (!CSS.supports(p, val.value)) { st.emit('toast', `"${val.value}" isn't a valid ${label(p).toLowerCase()}.`); return draw(); } change(() => st.setKey(a, p, local(a), val.value)); val.blur(); draw(); }, onkeydown: (e) => e.key === 'Enter' && val.blur() });
  val.dataset.p = p; val.of = g; return [val, keyBtn(n, a, p)];
}
const keyBtn = (n, a, p) => { const here = hereIn(a, p); return h('button', { class: `kbtn ${here ? 'on' : ''}`, title: here ? 'Remove this keyframe' : 'Add a keyframe here', 'aria-label': 'Toggle keyframe', onclick: () => { const k = hereIn(a, p); if (k) delKey(a, p, k.t); else change(() => st.setKey(a, p, local(a), seen(n, a, p))); } }, icon('diamond', 12)); };
function tracks(g) {
  const [n, a] = g, D = startOf(a), list = Object.entries(a.tracks);
  if (!list.length) return [h('p', { class: 'hint pad' }, 'Press Record, move the playhead, then move or restyle the element. Or add a property.')];
  return list.map(([p, keys]) => {
    const lane = h('div', { class: 'lane', ondblclick: (e) => { if (e.target !== lane) return; const t = clamp(snapT(absAt(e.clientX)) - D, 0, a.duration); leadWith(n, a); setTime(t); change(() => st.setKey(a, p, t, seen(n, a, p))); } });
    keys.slice(0, -1).forEach((k, i) => lane.append(h('b', { style: { left: `${X(D + k.t)}px`, width: `${(keys[i + 1].t - k.t) * scale}px` } })));
    keys.forEach((k, i) => {
      const id = kid(a, p, k.t), b = h('button', { class: `kf ${T.keys.includes(id) ? 'on' : ''}`, 'aria-label': `${label(p)} keyframe at ${k.t}ms`, title: `${k.v}\n${EASINGS[k.e || a.ease]?.[0] || 'Custom'}\nDrag to move, right-click for easing, Shift-click to select more`, style: { left: `${X(D + k.t)}px` },
        oncontextmenu: (e) => { e.preventDefault(); if (!T.keys.includes(id)) pickKeys([id]); keyMenu(e, a, p, i); },
        onpointerdown: (e) => {
          if (e.button) return; e.stopPropagation(); const had = T.keys.includes(id);
          if (e.shiftKey || e.ctrlKey) { e.preventDefault(); return pickKeys(had ? T.keys.filter((x) => x !== id) : [...T.keys, id]); }
          if (!had) T.keys = [id]; T.playing = false; leadWith(n, a); if (!had) draw(); setTime(k.t);
          const t0 = k.t, [lo, hi] = room(), by = (dx) => clamp(snapT(t0 + dx / scale) - t0, lo, hi), all = [...host.querySelectorAll('.kf.on')].map((q) => [q, parseFloat(q.style.left)]); let moved = false;
          drag(e, { cursor: 'ew-resize', move: (dx) => { if (Math.abs(dx) < 3 && !moved) return; moved = true; all.forEach(([q, x0]) => { q.style.left = `${x0 + by(dx) * scale}px`; }); }, up: (dx) => { if (!moved) { T.keys = [id]; draw(); return; } const d = by(dx); moveKeys(d); setTime(t0 + d); draw(); } });
        } });
      b.dataset.id = id; lane.append(b);
    });
    return h('div', { class: 'tl-row' }, h('div', { class: 'tl-name' }, h('span', { title: p }, label(p)), valueBox(g, p)), lane);
  });
}
// dragging over empty space picks every keyframe inside the box
function boxPick(e) {
  if (e.button || !e.target.matches('.lane, .tl-rows')) return;
  const x0 = e.clientX, y0 = e.clientY, had = e.shiftKey ? T.keys : []; let box = null;
  const area = (ev) => ({ l: Math.min(x0, ev.clientX), r: Math.max(x0, ev.clientX), t: Math.min(y0, ev.clientY), b: Math.max(y0, ev.clientY) });
  const move = (ev) => { if (!box && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return; if (!box) { box = h('div', { class: 'tl-box' }); document.body.append(box); } const r = area(ev); Object.assign(box.style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` }); };
  const up = (ev) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    if (!box) { if (T.keys.length && !e.shiftKey) pickKeys([]); return; }
    box.remove(); const r = area(ev); pickKeys([...new Set([...had, ...[...host.querySelectorAll('.kf')].filter((k) => { const q = k.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2; return x >= r.l && x <= r.r && y >= r.t && y <= r.b; }).map((k) => k.dataset.id)])]);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

// ---- curves
const EASES = ['linear', 'smooth', 'in', 'out', 'expo', 'inout', 'back', 'anticipate', 'spring', 'bouncy', 'hold'];
function graph(groups) {
  const all = groups.flatMap((g) => Object.keys(g[1].tracks).map((p) => ({ g, p, id: `${g[1].id}|${p}` })));
  const cur = all.find((x) => x.id === T.prop) || all.find((x) => x.g[1] === lead()[1]) || all[0];
  const side = h('div', { class: 'tl-side' }, groups.map((g) => [h('div', { class: `tl-gname ${g[1] === lead()[1] ? 'on' : ''}` }, h('strong', { class: 'grow clip' }, g[0].name), addProp(g), groups.length > 1 ? iconBtn('x', `Close ${g[1].name}`, () => shutOne(g[1]), { size: 13 }) : null),
    all.filter((x) => x.g === g).map((x) => h('div', { class: `tl-pick ${x === cur ? 'on' : ''}` }, h('button', { class: 'grow clip', title: x.p, onclick: () => { T.prop = x.id; T.keys = []; leadWith(...x.g); draw(); } }, label(x.p)), valueBox(x.g, x.p)))]));
  if (!cur) return h('div', { class: 'tl-graph' }, side, h('p', { class: 'hint pad' }, 'Add a property and give it two keyframes to see its curve.'));
  T.prop = cur.id; return h('div', { class: 'tl-graph' }, side, plot(cur));
}
function plot({ g: [n, a], p }) {
  const keys = a.tracks[p], D = startOf(a), d = read(p, keys), H = Math.max(110, (host.querySelector('.tl-body')?.clientHeight || host.clientHeight - 45) - 33), id = (i) => kid(a, p, keys[i].t);
  // each stretch between two keyframes, as points to draw
  const lines = d.parts.map((part) => keys.slice(0, -1).map((k, i) => { const f = easer(k.e, a.ease), s = /^(spring|bouncy)$/.test(k.e || a.ease) ? 90 : 36, A = d.nums[i][part.i], B = d.nums[i + 1][part.i]; const l = Array.from({ length: s + 1 }, (_, j) => [k.t + (keys[i + 1].t - k.t) * (j / s), A + (B - A) * f(j / s)]); return (k.e || a.ease) === 'hold' ? [[k.t, A], [keys[i + 1].t, A], [keys[i + 1].t, B]] : l; }));
  let range = held;
  if (!range) { const v = [...lines.flat(2).map((q) => q[1]), ...d.nums.flatMap((q) => d.parts.map((x) => q[x.i]))]; let lo = Math.min(...v), hi = Math.max(...v); if (hi - lo < 1e-6) { const w = Math.abs(hi) * 0.2 || 1; lo -= w; hi += w; } const m = (hi - lo) * 0.16; range = [lo - m, hi + m]; }
  const [lo, hi] = range, Y = (v) => 48 + (1 - (v - lo) / (hi - lo)) * (H - 62), V = (y) => lo + (1 - (y - 48) / (H - 62)) * (hi - lo), nice = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(nice)), gap = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= nice), dec = Math.max(0, -Math.floor(Math.log10(gap)));
  const out = [], esc1 = (v) => round(v, 1), path = (l) => l.map((q, j) => `${j ? 'L' : 'M'}${esc1(X(D + q[0]))} ${esc1(Y(q[1]))}`).join('');
  if (d.plain) for (let v = Math.ceil(lo / gap) * gap; v <= hi; v += gap) out.push(`<path class="gl${Math.abs(v) < gap / 100 ? ' zero' : ''}" d="M0 ${esc1(Y(v))}H${laneW}"/><text class="gt" x="${laneW - 6}" y="${esc1(Y(v)) - 4}">${v.toFixed(dec)}${d.parts[0].unit}</text>`);
  d.parts.forEach((part, c) => {
    const ink = CURVE[c % CURVE.length], lv = (i) => d.nums[i][part.i], end = keys.length - 1;
    out.push(`<path class="gx" stroke="${ink}" d="M${esc1(X(0))} ${esc1(Y(lv(0)))}H${esc1(X(D + keys[0].t))}M${esc1(X(D + keys[end].t))} ${esc1(Y(lv(end)))}H${laneW}"/>`);
    lines[c].forEach((l, i) => {
      const on = T.keys.includes(id(i)); out.push(`<path class="gc${on ? ' on' : ''}" stroke="${ink}" d="${path(l)}"/><path class="gh" data-seg="${i}" d="${path(l)}"><title>Click to choose this stretch, then pick a curve or pull its handles</title></path>`);
      const b = handles(keys[i].e, a.ease), A = lv(i), B = lv(i + 1); if (!b || A === B || !(on || keys.length < 7)) return;
      const t0 = keys[i].t, dt = keys[i + 1].t - t0, P = [[X(D + t0 + b[0] * dt), Y(A + b[1] * (B - A))], [X(D + t0 + b[2] * dt), Y(A + b[3] * (B - A))]];
      out.push(`<path class="ga" d="M${esc1(X(D + t0))} ${esc1(Y(A))}L${esc1(P[0][0])} ${esc1(P[0][1])}M${esc1(X(D + t0 + dt))} ${esc1(Y(B))}L${esc1(P[1][0])} ${esc1(P[1][1])}"/>${P.map((q, j) => `<circle class="gb" data-grab="${i},${j},${part.i}" cx="${esc1(q[0])}" cy="${esc1(q[1])}" r="5" stroke="${ink}"/>`).join('')}`);
    });
    keys.forEach((k, i) => { const x = esc1(X(D + k.t)), y = esc1(Y(lv(i))), on = T.keys.includes(id(i)); out.push(`<rect class="gk${on ? ' on' : ''}" data-key="${i},${part.i}" x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" transform="rotate(45 ${x} ${y})" fill="${ink}"/>`); if (on && d.plain) out.push(`<text class="gv" x="${x + 10}" y="${y - 9}">${round(lv(i), 3)}${part.unit}</text>`); });
  });
  const svg = h('div', { class: 'tl-svg' }); svg.innerHTML = `<svg width="${laneW}" height="${H}" viewBox="0 0 ${laneW} ${H}">${out.join('')}</svg>`;
  const stretches = () => { const on = keys.map((_, i) => i).filter((i) => T.keys.includes(id(i)) && i < keys.length - 1); return on.length ? on : keys.map((_, i) => i).slice(0, -1); };
  svg.addEventListener('pointerdown', (e) => {
    if (e.button) return; const q = e.target.dataset, r = svg.getBoundingClientRect(); T.playing = false;
    if (q.grab) {
      // pulling a handle bends that stretch; the canvas follows as you go
      const [i, j, c] = q.grab.split(',').map(Number), t0 = keys[i].t, dt = keys[i + 1].t - t0, A = d.nums[i][c], B = d.nums[i + 1][c], b = [...handles(keys[i].e, a.ease)]; held = range; T.keys = [id(i)];
      drag(e, { cursor: 'grabbing', move: (_, __, ev) => { b[j * 2] = clamp((absAt(ev.clientX) - D - t0) / dt, 0, 1); b[j * 2 + 1] = clamp((V(ev.clientY - r.top) - A) / (B - A), -1.5, 2.5); if (ev.shiftKey) b[j * 2 + 1] = j; change(() => { a.tracks[p][i].e = toBezier(b); }, `curve${a.id}${p}${i}`); }, up: () => { held = null; st.endMerge(); draw(); } }); return;
    }
    if (q.key) {
      const [i, c] = q.key.split(',').map(Number), t0 = keys[i].t, was = [...d.nums[i]], lo2 = i ? keys[i - 1].t + frame() : 0, hi2 = i < keys.length - 1 ? keys[i + 1].t - frame() : a.duration, digits = hi - lo < 6 ? 2 : hi - lo < 60 ? 1 : 0;
      if (e.shiftKey || e.ctrlKey) { e.preventDefault(); return pickKeys(T.keys.includes(id(i)) ? T.keys.filter((x) => x !== id(i)) : [...T.keys, id(i)]); }
      T.keys = [id(i)]; leadWith(n, a); setTime(t0); held = range; let moved = false; const y0 = e.clientY;
      drag(e, { cursor: 'move', move: (dx, dy, ev) => {
        if (!moved && Math.hypot(dx, dy) < 3) return; moved = true; const flat = ev.shiftKey && Math.abs(dx) > Math.abs(dy), tall = ev.shiftKey && !flat, t = tall ? t0 : clamp(snapT(t0 + dx / scale), lo2, hi2);
        change(() => { const k = a.tracks[p][i]; k.t = Math.round(t); if (d.build && !flat) { const v = [...was]; v[c] = round(was[c] + V(ev.clientY - r.top) - V(y0 - r.top), digits); const next = d.build(v); if (CSS.supports(p, next)) k.v = next; } else if (d.build) k.v = d.build(was); T.keys = [kid(a, p, k.t)]; }, `curvekey${a.id}${p}${i}`); setTime(a.tracks[p][i].t);
      }, up: () => { held = null; st.endMerge(); draw(); } }); return;
    }
    if (q.seg) { leadWith(n, a); return pickKeys(e.shiftKey ? [...new Set([...T.keys, id(+q.seg)])] : [id(+q.seg)]); }
    if (T.keys.length) pickKeys([]);
  });
  svg.addEventListener('dblclick', (e) => { if (e.target.dataset.key || e.target.dataset.grab || !d.build) return; const t = snapT(absAt(e.clientX)) - D; if (t <= 0 || t >= a.duration) return; const v = d.build(numsAt(d, keys, a.ease, t)); T.keys = [kid(a, p, Math.round(t))]; change(() => st.setKey(a, p, t, v)); });
  svg.addEventListener('contextmenu', (e) => { e.preventDefault(); const i = e.target.dataset.key ? +e.target.dataset.key.split(',')[0] : e.target.dataset.seg ? +e.target.dataset.seg : -1; if (i < 0) return; if (!T.keys.includes(id(i))) pickKeys([id(i)]); keyMenu(e, a, p, i); });
  const used = new Set(stretches().map((i) => keys[i].e || a.ease));
  return h('div', { class: 'tl-plot' }, svg, h('div', { class: 'tl-eases' }, d.parts.length > 1 || d.parts[0].label ? h('span', { class: 'tl-keyed' }, d.parts.map((x, c) => h('span', {}, h('i', { style: { background: CURVE[c % CURVE.length] } }), x.label))) : null, h('span', { class: 'grow' }), h('span', { class: 'tl-ename' }, used.size === 1 ? EASINGS[[...used][0]]?.[0] || 'Your own curve' : used.size ? 'Different curves' : ''),
    EASES.map((k) => { const b = h('button', { class: used.size === 1 && used.has(k) ? 'on' : '', title: `${EASINGS[k][0]}${T.keys.length ? '' : ' (whole line)'}`, 'aria-label': EASINGS[k][0], disabled: keys.length < 2, onpointerenter: (e) => { const t = e.currentTarget.closest('.tl-eases').querySelector('.tl-ename'); t.dataset.was ??= t.textContent; t.textContent = EASINGS[k][0]; }, onpointerleave: (e) => { const t = e.currentTarget.closest('.tl-eases')?.querySelector('.tl-ename'); if (t) t.textContent = t.dataset.was; }, onclick: () => { const l = stretches(); change(() => l.forEach((i) => { a.tracks[p][i].e = k; })); } }); b.innerHTML = picture(k); return b; })));
}

const toMs = (v) => { const m = /^([\d.]+)\s*(s|ms)?$/.exec(String(v).trim()); return m ? Math.round(parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1)) : 0; };
function keyMenu(e, a, p, i) {
  const k = a.tracks[p][i], put = (v) => change(() => { picked().forEach(({ k: q }) => { q.e = v; }); });
  menu({ x: e.clientX, y: e.clientY }, [...Object.entries(EASINGS).map(([id, [l]]) => [l, () => put(id), { on: (k.e || a.ease) === id }]), '-',
    T.view === 'keys' ? ['Edit the curve…', () => { T.view = 'graph'; T.prop = `${a.id}|${p}`; draw(); }, { icon: 'spline' }] : null,
    ['Use for the whole animation', () => change(() => { a.ease = k.e || a.ease; Object.values(a.tracks).forEach((l) => l.forEach((q) => { delete q.e; })); })], [T.keys.length > 1 ? `Delete ${T.keys.length} keyframes` : 'Delete keyframe', deleteKeys, { danger: true, key: 'Del' }]]);
}
