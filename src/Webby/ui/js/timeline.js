import { h, icon, clamp, drag, round } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { EASINGS } from './generate.js';
import { seek, computed } from './canvas.js';
import { iconBtn, select, num, text, menu, popover, closePopover } from './controls.js';
const { state, root, primary, activeAnim } = st;
const T = state.timeline;

const PROPS = [['translate', 'Move', '0px 0px'], ['scale', 'Scale', '1'], ['rotate', 'Rotate', '0deg'], ['opacity', 'Opacity', '1'], ['filter', 'Filter', 'blur(0px)'], ['color', 'Text colour'], ['background-color', 'Fill colour'], ['border-radius', 'Roundness'], ['width', 'Width'], ['height', 'Height'], ['left', 'Left'], ['top', 'Top'], ['clip-path', 'Mask', 'inset(0% 0% 0% 0%)'], ['box-shadow', 'Shadow'], ['letter-spacing', 'Letter spacing'], ['transform', '3D transform', 'perspective(900px) rotateY(0deg)'], ['background-position', 'Background position'], ['font-variation-settings', 'Variable font']];
const label = (p) => PROPS.find((x) => x[0] === p)?.[1] || p;
let host, laneW = 600, scale = 1;
export function initTimeline(el) {
  host = el;
  st.on('timeline', draw); st.on('sel', draw);
  st.on('doc', () => { if (!host.contains(document.activeElement?.closest?.('input')) || document.querySelector('.drag-shield')) draw(); });
  new ResizeObserver(() => { const w = host.querySelector('.tl-ruler')?.clientWidth; if (w && Math.abs(w - laneW) > 2) draw(); }).observe(host);
}
export function toggleTimeline(open = !T.open) {
  T.open = open; T.playing = false; T.rec = open && T.rec;
  if (open && !activeAnim()) T.animId = primary().anims?.[0]?.id || null;
  st.emit('timeline');
}
const frame = () => 1000 / state.project.fps;
const snapT = (t) => Math.round(Math.round(t / frame()) * frame());
export function setTime(t) {
  const a = activeAnim(); if (!a) return;
  T.time = clamp(t, 0, a.duration); seek(T.time);
  const head = host.querySelector('.tl-head'), out = host.querySelector('.tl-time');
  if (head) head.style.left = `${T.time * scale}px`;
  if (out) out.textContent = clock();
  if (!T.playing) host.querySelectorAll('.tl-val').forEach((i) => { if (document.activeElement !== i) i.value = valueAt(a, i.dataset.p); });
}
export const step = (n) => { T.playing = false; setTime(snapT(T.time + n * frame())); draw(); };
const clock = () => `${(T.time / 1000).toFixed(2)}s  ·  frame ${Math.round(T.time / frame())}`;
const valueAt = (a, p) => a.tracks[p].find((k) => Math.abs(k.t - T.time) < 2)?.v ?? computed(primary().id, p);
export function play() {
  const a = activeAnim(); if (!a) return;
  T.playing = !T.playing;
  if (T.playing) {
    if (T.time >= a.duration - 1) T.time = 0;
    let last = performance.now();
    const loop = (now) => { if (!T.playing || !T.open) return; let t = T.time + now - last; last = now; if (t >= a.duration) { if (a.loop === 'infinite' || a.loop > 1) t %= a.duration; else { T.playing = false; setTime(a.duration); return draw(); } } setTime(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  draw();
}

const kid = (p, t) => `${p}|${t}`;
const picked = (a = activeAnim()) => (T.open && a ? Object.entries(a.tracks).flatMap(([p, l]) => l.filter((k) => T.keys.includes(kid(p, k.t))).map((k) => [p, k])) : []);
export const keysPicked = () => picked().length;
export function pickKeys(list) { T.keys = list; draw(); }
export function pickAllKeys() {
  const a = activeAnim(); if (!T.open || !a) return false;
  const all = Object.entries(a.tracks).flatMap(([p, l]) => l.map((k) => kid(p, k.t)));
  if (!all.length || all.every((k) => T.keys.includes(k))) return false;
  pickKeys(all); return true;
}
export function deleteKeys() { const ids = T.keys; T.keys = []; upd((x) => { for (const p of Object.keys(x.tracks)) { x.tracks[p] = x.tracks[p].filter((k) => !ids.includes(kid(p, k.t))); if (!x.tracks[p].length) delete x.tracks[p]; } }); }
export function copyKeys() { const l = picked(), t0 = Math.min(...l.map(([, k]) => k.t)); state.keyClip = l.map(([p, k]) => ({ p, t: k.t - t0, v: k.v, e: k.e })); state.clipboard = null; }
export function pasteKeys() {
  const at = snapT(T.time), c = state.keyClip; if (!c?.length || !activeAnim()) return;
  upd((x) => { x.duration = Math.max(x.duration, ...c.map((k) => at + k.t)); T.keys = c.map((k) => { const t = Math.round(at + k.t); st.setKey(x, k.p, t, k.v, k.e); return kid(k.p, x.tracks[k.p].find((q) => Math.abs(q.t - t) < 2).t); }); });
}
export function moveKeys(dt, key) {
  const a = activeAnim(), ts = picked(a).map(([, k]) => k.t); if (!ts.length) return;
  dt = clamp(dt, -Math.min(...ts), a.duration - Math.max(...ts)); if (!dt) return;
  upd((x) => {
    const mine = new Set(T.keys), next = [];
    for (const [p, l] of Object.entries(x.tracks)) {
      const go = l.filter((k) => mine.has(kid(p, k.t))), stay = l.filter((k) => !mine.has(kid(p, k.t)));
      go.forEach((k) => { k.t = Math.round(k.t + dt); next.push(kid(p, k.t)); });
      x.tracks[p] = [...go, ...stay.filter((k) => !go.some((g) => Math.abs(g.t - k.t) < 2))].sort((c, d) => c.t - d.t);
    }
    T.keys = next;
  }, key);
}
export const nudgeKeys = (n) => moveKeys(n * frame(), 'nudge');

const upd = (fn, key) => st.commit(() => fn(activeAnim()), key ? `anim:${key}` : '');

function draw() {
  if (!host) return;
  host.hidden = !T.open;
  if (!T.open || !state.project) return;
  const n = primary(), a = activeAnim();
  if (!a) {
    T.playing = false;
    host.replaceChildren(h('div', { class: 'tl-bar' }, h('strong', {}, 'Timeline'), h('span', { class: 'grow' }), iconBtn('x', 'Close timeline', () => toggleTimeline(false))),
      h('div', { class: 'empty flat' }, h('p', {}, n === root() ? 'Select something on the page to animate it.' : `${n.name} has no animation yet.`), n === root() ? null : h('button', { class: 'btn primary', onclick: () => st.addAnim() }, 'Animate it')));
    return;
  }
  const set = (k) => (v) => upd((x) => { x[k] = v; }, k);
  const bar = h('div', { class: 'tl-bar' },
    iconBtn('skip-back', 'Back to start', () => { T.playing = false; setTime(0); draw(); }), iconBtn('step-back', 'Previous frame ( , )', () => step(-1)), iconBtn(T.playing ? 'pause' : 'play', 'Play (Space)', play), iconBtn('step-forward', 'Next frame ( . )', () => step(1)),
    h('button', { class: `rec ${T.rec ? 'on' : ''}`, 'aria-pressed': String(!!T.rec), title: 'While recording, moving, resizing or styling this element sets keyframes at the playhead', onclick: () => { T.rec = !T.rec; draw(); st.emit('sel'); } }, h('i'), 'Record'),
    h('span', { class: 'tl-time' }, clock()), h('span', { class: 'grow' }),
    n.anims.length > 1 ? select({ value: a.id, options: n.anims.map((x) => [x.id, x.name]), set: (v) => { T.animId = v; T.time = 0; st.emit('timeline'); } }) : h('div', { class: 'w110' }, text({ value: a.name, set: (v) => set('name')(v || a.name) })),
    select({ value: a.trigger, options: [['load', 'On load'], ['view', 'When seen'], ['hover', 'On hover'], ['click', 'On click'], ['scroll', 'With scroll']], set: set('trigger') }),
    num({ label: 'Length', value: `${a.duration}ms`, unit: 'ms', step: 50, min: 50, set: (v) => { const d = Math.max(50, toMs(v)); upd((x) => { const k = d / x.duration; Object.values(x.tracks).forEach((l) => l.forEach((q) => { q.t = Math.round(q.t * k); })); x.duration = d; }, 'dur'); } }),
    a.trigger === 'scroll' ? null : num({ label: 'Wait', value: `${a.delay || 0}ms`, unit: 'ms', step: 50, min: 0, set: (v) => set('delay')(toMs(v)) }),
    a.trigger === 'scroll' ? null : select({ value: String(a.loop), options: [['1', 'Once'], ['2', 'Twice'], ['3', '3 times'], ['infinite', 'Forever']], set: (v) => set('loop')(v === 'infinite' ? v : +v) }),
    a.trigger === 'scroll' ? null : select({ value: a.direction, options: [['normal', 'Forwards'], ['reverse', 'Backwards'], ['alternate', 'There and back']], set: set('direction') }),
    select({ value: String(state.project.fps), options: [['12', '12 fps'], ['24', '24 fps'], ['30', '30 fps'], ['60', '60 fps']], set: (v) => st.commit(() => { state.project.fps = +v; }) }),
    iconBtn('x', 'Close timeline', () => toggleTimeline(false)));

  const span = a.duration * 1.08;
  laneW = Math.max(200, host.clientWidth - 288); scale = laneW / span;
  const every = [50, 100, 250, 500, 1000, 2000, 5000].find((x) => x * scale > 56) || 10000, ticks = [];
  for (let t = 0; t <= span; t += every) ticks.push(h('span', { style: { left: `${t * scale}px` } }, `${round(t / 1000, 2)}s`));
  if (frame() * scale > 5) for (let i = 0; i * frame() <= span; i++) ticks.push(h('i', { style: { left: `${i * frame() * scale}px` } }));
  const ruler = h('div', { class: 'tl-ruler', onpointerdown: (e) => { T.playing = false; const go = (x) => setTime(snapT((x - ruler.getBoundingClientRect().left) / scale)); go(e.clientX); drag(e, { cursor: 'ew-resize', move: (_, __, ev) => go(ev.clientX), up: draw }); } }, ticks);

  const rows = Object.entries(a.tracks).map(([p, keys]) => {
    const here = keys.find((k) => Math.abs(k.t - T.time) < 2);
    const val = h('input', { class: 'in mono tl-val', value: here?.v ?? computed(n.id, p), spellcheck: false, 'aria-label': `${label(p)} at the playhead`, onchange: () => { if (!CSS.supports(p, val.value)) { st.emit('toast', `"${val.value}" isn't a valid ${label(p).toLowerCase()}.`); return draw(); } upd((x) => st.setKey(x, p, T.time, val.value)); val.blur(); draw(); }, onkeydown: (e) => e.key === 'Enter' && val.blur() });
    val.dataset.p = p;
    const lane = h('div', { class: 'lane', onpointerdown: (e) => { if (e.target === lane && T.keys.length && !e.shiftKey) pickKeys([]); }, ondblclick: (e) => { if (e.target !== lane) return; const t = snapT((e.clientX - lane.getBoundingClientRect().left) / scale); setTime(t); upd((x) => st.setKey(x, p, t, computed(n.id, p))); } });
    keys.slice(0, -1).forEach((k, i) => lane.append(h('b', { style: { left: `${k.t * scale}px`, width: `${(keys[i + 1].t - k.t) * scale}px` } })));
    keys.forEach((k, i) => lane.append(h('button', { class: `kf ${T.keys.includes(kid(p, k.t)) ? 'on' : ''}`, 'aria-label': `${label(p)} keyframe at ${k.t}ms`, title: `${k.v}\n${EASINGS[k.e || a.ease]?.[0] || 'Custom'}\nDrag to move, right-click for easing, Shift-click to select more`, style: { left: `${k.t * scale}px` },
      oncontextmenu: (e) => { e.preventDefault(); if (!T.keys.includes(kid(p, k.t))) pickKeys([kid(p, k.t)]); keyMenu(e, p, i); },
      onpointerdown: (e) => {
        if (e.button) return; e.stopPropagation(); const id = kid(p, k.t), had = T.keys.includes(id);
        if (e.shiftKey || e.ctrlKey) { e.preventDefault(); return pickKeys(had ? T.keys.filter((x) => x !== id) : [...T.keys, id]); }
        if (!had) { T.keys = [id]; host.querySelectorAll('.kf.on').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); }
        T.playing = false; const t0 = k.t, ts = picked(a).map(([, q]) => q.t), lo = Math.min(...ts), hi = Math.max(...ts), by = (dx) => clamp(snapT(t0 + dx / scale) - t0, -lo, a.duration - hi); let moved = false; setTime(t0);
        const all = [...host.querySelectorAll('.kf.on')].map((b) => [b, parseFloat(b.style.left)]);
        drag(e, { cursor: 'ew-resize', move: (dx) => { if (Math.abs(dx) < 3 && !moved) return; moved = true; all.forEach(([b, x0]) => { b.style.left = `${x0 + by(dx) * scale}px`; }); }, up: (dx) => { if (!moved) { T.keys = [id]; draw(); return; } const d = by(dx); moveKeys(d); setTime(t0 + d); draw(); } });
      } })));
    return h('div', { class: 'tl-row' }, h('div', { class: 'tl-name' }, h('span', { title: p }, label(p)), val, h('button', { class: `kbtn ${here ? 'on' : ''}`, title: here ? 'Remove this keyframe' : 'Add a keyframe here', 'aria-label': 'Toggle keyframe', onclick: () => (here ? delKey(p, here.t) : upd((x) => st.setKey(x, p, T.time, computed(n.id, p)))) }, icon('diamond', 12))), lane);
  });
  const others = [];
  M.walk(root(), (o) => { for (const b of o.anims || []) if (b !== a && b.trigger === a.trigger && ['load', 'view'].includes(a.trigger)) others.push([o, b]); });
  const otherRows = others.map(([o, b]) => {
    const off = (b.delay || 0) - (a.delay || 0);
    const bar_ = h('button', { class: 'obar', title: `${o.name}: drag to change when it starts`, style: { left: `${off * scale}px`, width: `${b.duration * scale}px` }, onpointerdown: (e) => { const d0 = b.delay || 0; let mv = false; drag(e, { move: (dx) => { if (Math.abs(dx) > 3) mv = true; if (mv) bar_.style.left = `${(snapT(Math.max(0, d0 + dx / scale)) - (a.delay || 0)) * scale}px`; }, up: (dx) => { if (mv) st.commit(() => { b.delay = Math.max(0, snapT(d0 + dx / scale)); }); else { T.animId = b.id; st.select(o.id); T.animId = b.id; st.emit('timeline'); } } }); } }, b.name);
    return h('div', { class: 'tl-row dim2' }, h('div', { class: 'tl-name' }, h('span', {}, o.name)), h('div', { class: 'lane' }, bar_));
  });
  const addBtn = h('button', { class: 'btn small', onclick: () => {
    const free = PROPS.filter(([p]) => !a.tracks[p]);
    const custom = h('input', { class: 'in mono', placeholder: 'Any CSS property', onkeydown: (e) => { if (e.key === 'Enter' && custom.value.trim()) { closePopover(); addTrack(custom.value.trim()); } } });
    popover(addBtn, h('div', { class: 'menu scrolly' }, free.map(([p, l, d]) => h('button', { onclick: () => { closePopover(); addTrack(p, d); } }, h('span', {}, l))), custom), { width: 190 });
  } }, icon('plus', 13), 'Property');
  const addTrack = (p, d) => { let v = computed(n.id, p); if (!v || v === 'none' || v === 'auto' || v === 'normal') v = d || v; if (!v) return st.emit('toast', `"${p}" can't be animated here.`); upd((x) => { st.setKey(x, p, T.time, v); }); };
  const keep = host.querySelector('.tl-rows')?.scrollTop || 0;
  host.replaceChildren(bar, h('div', { class: 'tl-body' }, h('div', { class: 'tl-top' }, h('div', { class: 'tl-name' }, h('strong', {}, n.name), addBtn), ruler),
    h('div', { class: 'tl-rows' }, rows.length ? rows : h('p', { class: 'hint pad' }, 'Press Record, move the playhead, then move or restyle the element. Or add a property.'), otherRows),
    h('div', { class: 'tl-over' }, h('div', { class: 'tl-end', title: 'End of the animation', style: { left: `${a.duration * scale}px` } }), h('div', { class: 'tl-head', style: { left: `${T.time * scale}px` } }))));
  host.querySelector('.tl-rows').scrollTop = keep;
}
const toMs = (v) => { const m = /^([\d.]+)\s*(s|ms)?$/.exec(String(v).trim()); return m ? Math.round(parseFloat(m[1]) * (m[2] === 's' ? 1000 : 1)) : 0; };
const delKey = (p, t) => upd((x) => { x.tracks[p] = x.tracks[p].filter((q) => q.t !== t); if (!x.tracks[p].length) delete x.tracks[p]; });
function keyMenu(e, p, i) {
  const a = activeAnim(), k = a.tracks[p][i];
  menu({ x: e.clientX, y: e.clientY }, [...Object.entries(EASINGS).map(([id, [l]]) => [l, () => upd(() => { picked().forEach(([, q]) => { q.e = id; }); }), { on: (k.e || a.ease) === id }]), '-',
    ['Custom curve…', () => curve(k.e, (v) => upd(() => { picked().forEach(([, q]) => { q.e = v; }); })), { icon: 'spline' }],
    ['Use for the whole animation', () => upd((x) => { x.ease = k.e || x.ease; Object.values(x.tracks).forEach((l) => l.forEach((q) => { delete q.e; })); })], [T.keys.length > 1 ? `Delete ${T.keys.length} keyframes` : 'Delete keyframe', deleteKeys, { danger: true, key: 'Del' }]]);
}
function curve(cur, set) {
  const m = /cubic-bezier\(([^)]+)\)/.exec(EASINGS[cur]?.[1] || cur || ''), c = m ? m[1].split(',').map(Number) : [0.4, 0, 0.2, 1];
  const svg = h('div', { class: 'curve' });
  const W = 200, y = (v) => 150 - v * 100, x = (v) => 20 + v * 160;
  const paint = () => { svg.innerHTML = `<svg width="${W}" height="200" viewBox="0 0 200 200"><path class="ax" d="M20 150H180M20 50H180"/><path class="hl" d="M20 150L${x(c[0])} ${y(c[1])}M180 50L${x(c[2])} ${y(c[3])}"/><path class="cv" d="M20 150C${x(c[0])} ${y(c[1])} ${x(c[2])} ${y(c[3])} 180 50"/><circle data-i="0" cx="${x(c[0])}" cy="${y(c[1])}" r="7"/><circle data-i="2" cx="${x(c[2])}" cy="${y(c[3])}" r="7"/></svg>`; };
  svg.onpointerdown = (e) => { const i = e.target.dataset.i; if (i === undefined) return; const s = [c[+i], c[+i + 1]]; drag(e, { move: (dx, dy) => { c[+i] = round(clamp(s[0] + dx / 160, 0, 1), 2); c[+i + 1] = round(clamp(s[1] - dy / 100, -0.5, 1.5), 2); paint(); }, up: () => set(`cubic-bezier(${c.join(',')})`) }); };
  paint();
  popover(host.querySelector('.kf.on') || host.querySelector('.tl-ruler'), svg, { width: 216 });
}
