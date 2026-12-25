// Draws the path of the open animation over the page, with points to pull about.
import { h, drag, round } from './util.js';
import * as st from './store.js';
import { canvas, elOf } from './canvas.js';
import { table, PATH, PATHS, simplify, targets } from './motion.js';
import { menu } from './controls.js';
const { state } = st, T = state.timeline;
let svg, key = '', drawing = null;

export function initPathTool() { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'pathtool'); canvas.overlay.append(svg); svg.addEventListener('pointerdown', down); svg.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); }); requestAnimationFrame(tick); }
const current = () => { const l = T.open && state.project ? st.lead() : null; return l && l[1].path && l[1].tracks[PATH]?.length ? l : null; };
// the middle of the thing when it isn't moved, on the page as shown
function origin([n, a]) {
  const el = elOf(targets(n, a)[0]?.[0].id); if (!el) return null; const r = el.getBoundingClientRect(), [x = 0, y = 0] = (canvas.win.getComputedStyle(el).translate.match(/-?[\d.]+(?=px)/g) || []).map(Number);
  return [r.left + r.width / 2 - x, r.top + r.height / 2 - y];
}
function tick() {
  requestAnimationFrame(tick);
  const l = current(), o = l && !T.playing && !drawing ? origin(l) : null;
  if (!o) { if (key) { key = ''; svg.replaceChildren(); } return; }
  const p = l[1].path, z = canvas.zoom, k = `${round(o[0], 1)}|${round(o[1], 1)}|${z}|${JSON.stringify(p)}`; if (k === key) return; key = k;
  const at = ([x, y]) => [round((o[0] + x) * z, 1), round((o[1] + y) * z, 1)], d = table(p).line.map((q, i) => `${i ? 'L' : 'M'}${at(q).join(' ')}`).join('');
  svg.innerHTML = `<path class="pt-out" d="${d}"/><path class="pt-line" d="${d}"/><path class="pt-hit" d="${d}"><title>Click to add a point</title></path>${p.pts.map((q, i) => { const [x, y] = at(q); return `<circle class="${i ? '' : 'first'}" data-i="${i}" cx="${x}" cy="${y}" r="6"><title>${i ? 'Drag to move, right-click to remove' : 'Where it starts'}</title></circle>`; }).join('')}`;
}
function down(e) {
  const l = current(), i = e.target.dataset?.i, hit = e.target.classList.contains('pt-hit'); if (!l || (i === undefined && !hit)) return; e.stopPropagation(); e.preventDefault();
  const [n, a] = l, live = () => st.lead()?.[1].path, z = canvas.zoom;
  if (e.button === 2 && i !== undefined) return menu({ x: e.clientX, y: e.clientY }, [['Remove this point', () => st.commit(() => { live().pts.splice(+i, 1); }), { danger: true, off: a.path.pts.length < 3 }]]);
  if (e.button) return;
  let at = +i;
  if (hit) { const o = origin(l), r = canvas.overlay.getBoundingClientRect(), x = (e.clientX - r.left) / z - o[0], y = (e.clientY - r.top) / z - o[1], near = table(a.path).line.reduce((b, q) => (Math.hypot(q[0] - x, q[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? q : b)); at = near[3] + 1; st.commit(() => { a.path.pts.splice(at, 0, [Math.round(x), Math.round(y)]); }, `path:${a.id}:${at}`); }
  const [x0, y0] = live().pts[at];
  drag(e, { cursor: 'move', move: (dx, dy) => { if (!dx && !dy) return; st.commit(() => { live().pts[at] = [Math.round(x0 + dx / z), Math.round(y0 + dy / z)]; }, `path:${a.id}:${at}`); }, up: st.endMerge });
}
const whole = (a) => [{ t: 0, v: '0%' }, { t: a.duration, v: '100%' }];
export function setPath(a, path) {
  st.commit(() => {
    const turn = a.path?.turn; a.path = { ...structuredClone(path), ...(turn ? { turn } : {}) }; if (!a.tracks[PATH]?.length) a.tracks[PATH] = whole(a); delete a.tracks.translate;
  }); T.prop = `${a.id}|${PATH}`; st.emit('timeline');
}
// keep where it already moves to, and make that the path
export function pathFromMoves(a) { const pts = (a.tracks.translate || []).map((k) => (String(k.v).match(/^(-?[\d.]+)(?:px)?(?:\s+(-?[\d.]+)(?:px)?)?$/) || []).slice(1).map((v) => Math.round(+v || 0))); return pts.length > 1 && pts.every((p) => p.length === 2) ? { pts } : null; }
export function drawPath() {
  const l = st.lead(); if (!l) return; drawing?.(); const [, a] = l, o = origin(l), pts = [], z = canvas.zoom; if (!o) return;
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); line.innerHTML = '<path class="pt-line"/>'; const pad = h('div', { class: 'pathdraw' }, h('span', {}, 'Draw where it should go. Esc to cancel'));
  pad.append(line); canvas.overlay.append(pad);
  const stop = () => { pad.remove(); removeEventListener('keydown', esc, true); drawing = null; }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); stop(); } }; addEventListener('keydown', esc, true); drawing = stop;
  pad.addEventListener('pointerdown', (e) => {
    e.stopPropagation(); if (e.button) return; pad.firstChild.remove(); const r = canvas.overlay.getBoundingClientRect(), add = (ev) => { pts.push([(ev.clientX - r.left) / z - o[0], (ev.clientY - r.top) / z - o[1]]); line.firstChild.setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${(p[0] + o[0]) * z} ${(p[1] + o[1]) * z}`).join('')); };
    add(e); drag(e, { cursor: 'crosshair', move: (_, __, ev) => add(ev), up: () => {
      stop(); const far = pts.reduce((m, p) => Math.max(m, Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1])), 0); if (far < 20) return st.emit('toast', 'That was too short to follow. Hold the button and drag.');
      let out = simplify(pts, 5); for (let t = 8; out.length > 24; t *= 1.5) out = simplify(pts, t); out = out.map((p) => p.map(Math.round));
      const loop = far > 90 && Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) < 36; if (loop && out.length > 3) out.pop(); if (Math.hypot(...out[0]) < 40) out[0] = [0, 0];
      setPath(a, { pts: out, ...(loop ? { closed: true } : {}) });
    } });
  });
}
export const pathMenu = (at, a) => menu(at, [['Draw it on the page', drawPath, { icon: 'pencil' }], '-', ...Object.values(PATHS).map(([l, p]) => [l, () => setPath(a, p)]), ...(a.path ? ['-', ['Point the way it’s going', () => st.commit(() => { a.path.turn = !a.path.turn; }), { on: !!a.path.turn }], ['Join the ends', () => st.commit(() => { a.path.closed = !a.path.closed; }), { on: !!a.path.closed }], ['Play it backwards', () => st.commit(() => { a.path.pts.reverse(); })], ['Remove the path', () => { st.commit(() => { delete a.path; delete a.tracks[PATH]; }); }, { danger: true }]] : [])]);
