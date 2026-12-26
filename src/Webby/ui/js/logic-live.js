// The page running beside its logic: steps light up as they run, and it can be paused and taken one step at a time
import { h, icon, clamp, drag, debounce } from './util.js';
import * as st from './store.js';
import { call } from './host.js';
import { BREAKPOINTS } from './generate.js';
import { deskW } from './canvas.js';
import { buildSite, pageFile } from './exporter.js';
import { langsOf, onlyOnce } from './output.js';
import { iconBtn, menu, toast } from './controls.js';
import { shape } from './logic-nodes.js';
import { expand, outside } from './logic-own.js';
const { state } = st;

export const live = { on: false, paused: false, at: '', vals: {}, vars: {}, errs: {}, trail: { steps: new Set(), wires: new Set() } };
let host, ui, el, frame, origin = '', runs = [], picked = 0, built = '', wide = 0.44, turn = 0, moving = false;
// given: node(id), names(id) of an element, paint(fresh), show(id), follow(id)
export function initLive(box, given) {
  host = box; ui = given; addEventListener('message', hear);
  new ResizeObserver(size).observe(host); st.on('view', () => { if (live.on) size(); }); st.on('doc', stale);
  st.on('page', () => { if (live.on && !moving && st.page().id !== live.page) start(); });
}
// only what changes how the page works, so moving a step about doesn't count
const print = () => { const p = st.page(), l = p.logic || {}; return JSON.stringify([p.id, p.root, p.css, p.js, state.project.steps, l.vars, l.wires, (l.nodes || []).map((n) => [n.id, n.t, n.p])]); };
const stale = debounce(() => { if (live.on) el?.classList.toggle('stale', print() !== built); }, 150);
const clear = () => { Object.assign(live, { at: '', vals: {}, vars: {}, errs: {}, trail: { steps: new Set(), wires: new Set() } }); runs = []; picked = 0; };

export async function start() {
  const me = ++turn, first = !live.on, p = st.page(); clear(); learn(); live.on = true; live.page = p.id; built = print();
  if (first) { live.paused = false; ui.toggle(); make(); }
  let at; try { at = await call('preview.write', buildSite({ preview: true, watch: { paused: live.paused } })); } catch (e) { if (me === turn) { stop(); toast(e.message); } return; }
  if (me !== turn || !live.on) return;
  origin = new URL(at.url).origin; const lang = state.lang && langsOf(state.project).length && !onlyOnce(state.project, p) ? `${state.lang}/` : '';
  frame?.remove(); frame = h('iframe', { title: 'Your page, running', src: at.url + lang + pageFile(p), allow: 'autoplay; fullscreen' }); el.querySelector('.lv-page').replaceChildren(frame);
  el.classList.remove('stale'); size(); draw(); ui.paint();
}
export function stop() { if (!live.on) return; turn++; live.on = live.paused = false; clear(); frame = null; el?.remove(); el = null; host.style.removeProperty('--live'); ui.toggle(); ui.paint(); }
const tell = (k) => frame?.contentWindow?.postMessage({ webbyTell: k }, origin);
export function pause(on = !live.paused) { if (!live.on) return; live.paused = on; live.at = ''; tell(on ? 'pause' : 'play'); draw(); ui.paint(); }
export function next() { if (!live.on) return; if (!live.paused) return pause(true); tell('step'); }
// saved values live in the browser, so they have to be let go of before starting again
async function forget() { const f = frame; await new Promise((r) => { const done = (e) => { if (e.source === f?.contentWindow && e.data?.forgot) end(); }, end = () => { removeEventListener('message', done); r(); }; addEventListener('message', done); setTimeout(end, 500); tell('forget'); }); if (live.on) start(); }

function make() {
  const grip = h('div', { class: 'lv-size', role: 'separator', tabIndex: 0, 'aria-label': 'Width of the page', title: 'Drag to change the width', onpointerdown: (e) => { const w = wide; drag(e, { cursor: 'ew-resize', move: (dx) => { wide = clamp(w - dx / host.clientWidth, 0.2, 0.7); size(); } }); }, onkeydown: (e) => { const d = { ArrowLeft: 0.03, ArrowRight: -0.03 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); wide = clamp(wide + d, 0.2, 0.7); size(); } } });
  el = h('section', { class: 'lg-live', 'aria-label': 'Your page, running' }, grip, h('header', {}), h('div', { class: 'lv-page' }), h('div', { class: 'lv-log' })); host.append(el);
}
function size() {
  if (!el) return; host.style.setProperty('--live', `${Math.round(wide * 100)}%`); if (!frame) return;
  const box = frame.parentElement, w = state.bp === 'desktop' ? deskW() : BREAKPOINTS[state.bp].width, z = Math.min(1, box.clientWidth / w);
  Object.assign(frame.style, { width: `${w}px`, height: `${100 / z}%`, transform: z < 1 ? `scale(${z})` : '' });
}
const about = (id) => { const n = ui.node(id), d = n && shape(n); if (!d) return ['A step that’s gone', 'square']; const what = n.t === 'key' ? n.p.key : n.t === 'named' ? n.p.name : ui.name(n.p.el); return [`${d.l}${what ? `: ${what}` : ''}`, d.i]; };
function draw() {
  if (!el) return;
  el.querySelector('header').replaceChildren(
    iconBtn(live.paused ? 'play' : 'pause', live.paused ? 'Carry on' : 'Pause', () => pause(), { on: live.paused }), iconBtn('step-forward', 'One step at a time', next), h('button', { class: 'btn small lv-again', title: 'Start the page again with your latest changes', onclick: start }, icon('rotate-ccw', 13), 'Restart'),
    h('span', { class: 'grow clip lv-say', role: 'status' }, live.paused ? (live.at ? `Next: ${about(live.at)[0]}` : 'Paused. Use the page, then take a step') : 'Running'),
    iconBtn('ellipsis', 'More', (e) => menu(e.currentTarget, [['Forget saved values and restart', forget, { icon: 'eraser' }]]), { size: 15 }), iconBtn('x', 'Stop', stop, { size: 15 }));
  const log = el.querySelector('.lv-log'), low = log.scrollHeight - log.scrollTop - log.clientHeight < 30, now = shown();
  log.replaceChildren(...(runs.length ? runs.map((r) => { const [l, i] = about(r.by), set = Object.entries(r.set).slice(-4).map(([k, v]) => `${k} ${v === '' ? 'empty' : v}`).join(', ');
    return h('button', { class: `lv-run ${r === now ? 'on' : ''} ${r.err ? 'bad' : ''}`, title: 'Show what ran', onclick: () => { picked = r.no; trail(); draw(); ui.paint(); ui.show(r.by); } }, icon(r.err ? 'triangle-alert' : i, 14), h('span', { class: 'clip lv-what' }, l), h('span', { class: 'clip grow lv-set' }, r.err || set), h('small', {}, r.times > 1 ? `${r.times} times` : r.count ? `${r.count} step${r.count === 1 ? '' : 's'}` : 'nothing after it')); }) : [h('p', { class: 'hint' }, 'Use your page above. Everything it sets off shows up here.')]));
  if (low) log.scrollTop = log.scrollHeight;
}
const shown = () => runs.find((r) => r.no === picked) || runs.findLast((r) => !r.timed) || runs.at(-1);
const trail = () => { const r = shown(); live.trail = { steps: new Set(r?.steps), wires: new Set(r?.wires) }; };
const soonDraw = debounce(draw, 60);
// a step made of other steps shows what the ones inside it are doing
let inside = null;
const learn = () => { const l = st.page().logic, x = l?.nodes.some((n) => n.t === 'own') && expand(l, state.project.steps); inside = x ? { gave: x.gave, lines: new Map(x.wires.map((w) => [`${w.from} ${w.port} ${w.to} ${w.into}`, w.was])) } : null; };
function outward(m) {
  if (!inside) return; const each = (o, f) => { const r = {}; for (const [k, v] of Object.entries(o || {})) { const to = f(k); if (to) r[to] = v; } return r; };
  m.vals = each(m.vals, (k) => inside.gave.get(k) || (k.split(' ')[0].includes('~') ? '' : k)); m.errs = each(m.errs, outside); m.vars = each(m.vars, (k) => (k.includes('~') ? '' : k)); m.at = m.at && outside(m.at);
  for (const r of m.runs || []) { r.by = outside(r.by); r.steps = [...new Set(r.steps.map(outside))]; r.wires = r.wires.map((w) => { const was = inside.lines.get(w); return was === '-' ? '' : was || w; }).filter(Boolean); r.set = each(r.set, (k) => k.replace(/ ~\S+$/, '')); }
}
function hear(e) {
  const m = e.data; if (!live.on || !frame || e.source !== frame.contentWindow || e.origin !== origin || !m?.webbyTrace || m.forgot) return;
  if (m.key) return m.key === 'F8' ? pause() : next();
  if (m.first) { clear(); live.page = m.page; if (st.page().id !== m.page && state.project.pages.some((p) => p.id === m.page)) { moving = true; try { st.goPage(m.page); } finally { moving = false; } built = print(); } learn(); }
  if (m.page !== live.page) return; outward(m);
  Object.assign(live.vals, m.vals); Object.assign(live.vars, m.vars); Object.assign(live.errs, m.errs); const fresh = { steps: new Set(), wires: new Set(), vars: Object.keys(m.vars || {}) };
  for (const r of m.runs || []) {
    const i = runs.findIndex((x) => x.no === r.no), last = runs.at(-1); if (r.count || i < 0) { fresh.steps.add(r.by); r.steps.forEach((s) => fresh.steps.add(s)); r.wires.forEach((w) => fresh.wires.add(w)); }
    r.times = 1; if (i >= 0) { r.times = runs[i].times; runs[i] = r; } else { if (r.timed && last?.timed && last.by === r.by && last.no !== picked) { r.times = last.times + 1; runs.pop(); } else picked = r.timed ? picked : 0; runs.push(r); }
  }
  if (runs.length > 60) runs = runs.slice(-60);
  const was = live.at; live.at = m.paused && live.paused ? m.at : ''; trail(); soonDraw(); ui.paint(fresh); if (live.at && live.at !== was) ui.follow(live.at);
}
