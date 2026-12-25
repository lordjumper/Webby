// Ready-made movements, shown moving, and the ones people save themselves.
import { h, icon, clone, uid } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { ease } from './generate.js';
import { tracksOf, inside, PATH, PATHS } from './motion.js';
import { iconBtn, seg, dialog, toast } from './controls.js';
const { state } = st;

const K = (...a) => a.map(([t, v, e]) => ({ t, v, ...(e ? { e } : {}) })), whole = (d) => ({ [PATH]: K([0, '0%'], [d, '100%']) });
const small = (p, k) => ({ ...p, pts: p.pts.map((q) => q.map((v) => Math.round(v * k))) });
const PRESETS = [
  ['When it appears', [
    ['Rise', { trigger: 'view', duration: 900, ease: 'expo', tracks: { translate: K([0, '0px 60px'], [900, '0px 0px']), opacity: K([0, '0'], [900, '1']) } }],
    ['Pop', { trigger: 'view', duration: 900, ease: 'spring', tracks: { scale: K([0, '0'], [900, '1']), opacity: K([0, '0', 'linear'], [150, '1']) } }],
    ['Drop in', { trigger: 'view', duration: 1100, ease: 'bouncy', tracks: { translate: K([0, '0px -220px'], [1100, '0px 0px']), opacity: K([0, '0', 'linear'], [200, '1']) } }],
    ['Slide in', { trigger: 'view', duration: 900, ease: 'expo', tracks: { translate: K([0, '-160px 0px'], [900, '0px 0px']), opacity: K([0, '0'], [600, '1']) } }],
    ['Swoop in', { trigger: 'view', duration: 1300, ease: 'expo', path: { pts: [[-320, -140], [-190, 60], [0, 0]] }, tracks: { ...whole(1300), opacity: K([0, '0', 'linear'], [300, '1']) } }],
    ['Focus', { trigger: 'view', duration: 900, ease: 'out', tracks: { filter: K([0, 'blur(16px)'], [900, 'blur(0px)']), opacity: K([0, '0'], [700, '1']) } }]]],
  ['All the time', [
    ['Float', { trigger: 'load', loop: 'infinite', direction: 'alternate', duration: 2400, ease: 'inout', tracks: { translate: K([0, '0px 0px'], [2400, '0px -18px']) } }],
    ['Pulse', { trigger: 'load', loop: 'infinite', duration: 1600, ease: 'inout', tracks: { scale: K([0, '1'], [800, '1.06'], [1600, '1']) } }],
    ['Sway', { trigger: 'load', loop: 'infinite', direction: 'alternate', duration: 2200, ease: 'inout', tracks: { rotate: K([0, '-5deg'], [2200, '5deg']) } }],
    ['Spin', { trigger: 'load', loop: 'infinite', duration: 8000, ease: 'linear', tracks: { rotate: K([0, '0deg'], [8000, '360deg']) } }],
    ['Orbit', { trigger: 'load', loop: 'infinite', duration: 7000, ease: 'linear', path: small(PATHS.circle[1], 0.5), tracks: whole(7000) }],
    ['Colour cycle', { trigger: 'load', loop: 'infinite', duration: 6000, ease: 'linear', tracks: { filter: K([0, 'hue-rotate(0deg)'], [6000, 'hue-rotate(360deg)']) } }]]],
  ['When pointed at or clicked', [
    ['Lift on hover', { trigger: 'hover', duration: 350, ease: 'out', tracks: { translate: K([0, '0px 0px'], [350, '0px -10px']), scale: K([0, '1'], [350, '1.04']) } }],
    ['Wobble on hover', { trigger: 'hover', duration: 600, ease: 'smooth', tracks: { rotate: K([0, '0deg'], [150, '-4deg'], [300, '3deg'], [450, '-2deg'], [600, '0deg']) } }],
    ['Shake', { trigger: 'click', duration: 500, ease: 'smooth', tracks: { translate: K([0, '0px 0px'], [100, '-9px 0px'], [200, '8px 0px'], [300, '-6px 0px'], [400, '4px 0px'], [500, '0px 0px']) } }]]],
  ['As you scroll', [
    ['Scroll spin', { trigger: 'scroll', duration: 1000, ease: 'linear', tracks: { rotate: K([0, '-90deg'], [1000, '90deg']) } }],
    ['Unfold with scroll', { trigger: 'scroll', duration: 1000, ease: 'linear', tracks: { 'clip-path': K([0, 'inset(30% 30% 30% 30%)'], [500, 'inset(0% 0% 0% 0%)']) } }],
    ['Wander', { trigger: 'scroll', duration: 1000, ease: 'linear', path: { pts: [[-180, 0], [-60, -70], [60, 70], [180, 0]] }, tracks: whole(1000) }]]],
];
const mine = () => state.prefs?.presets || [];
export const groups = () => [...(mine().length ? [['Yours', mine().map((p) => [p.name, p])]] : []), ...PRESETS];

const GAP = 120;
export function apply(name, p, each) {
  const l = st.selected().filter((n) => n !== st.root()), a = clone(p), T = state.timeline;
  if (l.length < 2) return st.addAnim({ ...a, name, ...(each ? { each: GAP } : {}) });
  const ids = []; st.commit(() => l.forEach((n, i) => { const id = uid(); ids.push(id); (n.anims ||= []).push({ delay: 0, loop: 1, direction: 'normal', ...clone(a), id, name: st.freeName(n, name), delay: (a.delay || 0) + (['view', 'load'].includes(a.trigger) ? i * GAP : 0) }); }));
  Object.assign(T, { open: true, animId: ids.at(-1), more: ids, time: 0, keys: [] }); st.emit('timeline'); st.emit('sel');
}
export function savePreset(a) {
  const i = h('input', { class: 'in', value: a.name });
  dialog('Save this movement', h('label', { class: 'field' }, 'Name', i, h('small', {}, 'You can use it in any project.')), [['Cancel', () => {}], ['Save', () => { const { id, ...rest } = clone(a), name = i.value.trim() || a.name; st.emit('pref', { presets: [...mine().filter((p) => p.name !== name), { ...rest, name }] }); toast(`Saved. Find ${name} under Yours when you add a movement.`); }, 'primary']]); i.select();
}
// a little box doing the movement over and over, with a rest in between
function card(name, p, go, own) {
  const dot = h('i'), move = () => {
    if (!dot.isConnected || dot.getAnimations().length) return; const ends = p.loop !== 'infinite', full = ends ? Math.max(p.duration, 500) + 900 : p.duration;
    for (const [prop, keys] of tracksOf(p)) { const js = prop.replace(/-(\w)/g, (_, c) => c.toUpperCase()), list = keys.map((k) => ({ offset: Math.min(1, k.t / full), [js]: k.v, easing: ease(k.e || p.ease) })); if (list.at(-1).offset < 1) list.push({ offset: 1, [js]: keys.at(-1).v }); try { dot.animate(list, { duration: full, iterations: Infinity, direction: ends ? 'normal' : p.direction || 'normal' }); } catch { /* can't be shown */ } }
  }, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!still) requestAnimationFrame(move);
  return h('div', { class: 'mcard' }, h('button', { title: `Add ${name}`, onclick: go, onpointerenter: move, onpointerleave: () => still && dot.getAnimations().forEach((x) => x.cancel()) }, h('span', {}, h('b', {}, dot)), h('em', {}, name)), own ? iconBtn('x', `Forget ${name}`, () => { st.emit('pref', { presets: mine().filter((x) => x !== p) }); st.emit('timeline'); }, { size: 12 }) : null);
}
let on = 'this';
export function gallery(done = () => {}) {
  const n = st.primary(), l = st.selected(), many = l.length > 1, kids = !many && M.isContainer(n) ? inside(n).length : 0, each = kids > 1 && on === 'each', el = h('div', { class: 'mvs-in' });
  if (kids > 1) el.append(h('div', { class: 'mvs-on' }, seg({ value: on, off: false, options: [['this', null, 'The whole thing'], ['each', null, `The ${kids} things inside, one after another`]], set: (v) => { on = v; el.replaceWith(gallery(done)); } })));
  if (many) el.append(h('p', { class: 'hint' }, `The ${l.length} things you selected will go one after another.`));
  for (const [title, list] of groups()) el.append(h('h4', {}, title), h('div', { class: 'mcards' }, list.map(([name, p]) => card(name, p, () => { done(); apply(name, p, each && p.trigger !== undefined); }, title === 'Yours'))));
  return el;
}
