import { h, icon, clamp, drag, $ } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { BREAKPOINTS, BASE_CSS, ALL_FEATURE_CSS, themeCss, treeCss, renderHtml, describe, attrString, googleFontsUrl, linkedIds } from './generate.js';
import { esc } from './util.js';
import { fileName } from './output.js';
import { PROJECT_URL } from './host.js';
import { iconBtn } from './controls.js';
import { addPage, pageMenu } from './left.js';
const { state } = st;

const SHRINK = { desktop: 0.25, tablet: 0.36, mobile: 0.6 }, TALL = { desktop: 900, tablet: 1100, mobile: 844 }, GAP = 64, MAX = 1250;
let host, world, lines, open = false, touched = false, view = { x: 0, y: 0, z: 1 }, sel = null, hover = null;
const cards = new Map();
export const boardOpen = () => open;

export function initBoard(el) {
  host = el;
  lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lines.setAttribute('class', 'bd-lines');
  world = h('div', { class: 'bd-world' });
  world.append(lines);
  host.append(world, h('div', { class: 'bd-bar' }, h('button', { class: 'btn', onclick: () => addPage() }, icon('plus', 15), 'Add a page'), iconBtn('layout-grid', 'Tidy up', tidy), iconBtn('maximize', 'Show all pages (Ctrl 0)', () => fit(true))));
  host.addEventListener('pointerdown', (e) => { if (e.target !== host && e.target !== world || e.button > 1) return; select(null); const { x, y } = view; drag(e, { cursor: 'grabbing', move: (dx, dy) => { touched = true; view.x = x + dx; view.y = y + dy; place(); } }); });
  host.addEventListener('wheel', (e) => {
    e.preventDefault(); touched = true;
    if (!e.ctrlKey) { view.x -= e.shiftKey ? e.deltaY : e.deltaX; view.y -= e.shiftKey ? 0 : e.deltaY; return place(); }
    const r = host.getBoundingClientRect(), z = clamp(view.z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 0.1, 3), k = z / view.z, x = e.clientX - r.left, y = e.clientY - r.top;
    view = { z, x: x - (x - view.x) * k, y: y - (y - view.y) * k }; place();
  }, { passive: false });
  st.on('doc', () => { if (open) draw(); }); st.on('view', () => { if (open) { touched = false; draw(); fit(); } });
  new ResizeObserver(() => { if (open && !touched) fit(); }).observe(host);
}

export function showBoard(on) {
  if (open === on) return;
  open = on; host.hidden = !on; $('#app').classList.toggle('boarding', on);
  if (!on) { cards.forEach((c) => c.el.remove()); cards.clear(); return; }
  sel = st.page().id; touched = false; draw(); fit(); cards.get(sel)?.el.focus({ preventScroll: true });
}
const openPage = (p) => { showBoard(false); st.goPage(p.id); st.emit('board'); };

export function picture(p, pr = state.project, bp = state.bp) {
  const vh = TALL[bp] / 100;
  const env = { project: pr, linked: linkedIds(pr), href: () => '#', find: () => null, features: new Set(), libs: new Set(), assets: new Set(), asset: (a) => PROJECT_URL + a.split('/').map(encodeURIComponent).join('/') };
  // vh units would grow with the frame
  const still = (css) => css.replace(/(-?\d*\.?\d+)[dsl]?vh\b/g, (_, n) => `${n * vh}px`);
  let looks = '';
  M.walk(p.root, (n) => {
    if (n.fx.shader) { const c = n.fx.shader.colors || []; looks += `.${n.cls}{background-image:linear-gradient(115deg, ${c.slice(0, 3).join(', ') || '#888, #444'})}\n`; }
    if (n.fx.w3d) looks += `.${n.cls}{background:radial-gradient(circle at 50% 50%, color-mix(in srgb, ${n.fx.w3d.color || '#aaaaaa'} 85%, transparent) 0 min(24%, 190px), transparent calc(min(24%, 190px) + 1px)) center / 100% 100% no-repeat}\n`;
  });
  const body = attrString(describe(p.root, env, null).attrs), inner = p.root.children.map((c) => renderHtml(c, env, 1, p.root)).join('').replace(/(<iframe\b[^>]*?)\ssrc="[^"]*"([^>]*\sdata-live=)/g, '$1$2').replace(/ loading="lazy"/g, '').replace(/ autoplay(="[^"]*")?/g, '');
  const css = still(`${themeCss(pr, PROJECT_URL, 'base')}\n${BASE_CSS}\n${ALL_FEATURE_CSS}\n${treeCss(p.root, { prefix: PROJECT_URL, anims: false })}\n${`${pr.css}\n${p.css}`.replace(/url\((["']?)assets\//g, `url($1${PROJECT_URL}assets/`)}`);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${esc(googleFontsUrl(pr) || 'data:text/css,')}"><style>${css.replace(/<\/style/gi, '')}\n${looks}html{overflow:hidden;height:auto!important}body{min-height:0!important}img:not([src]),img[src=""]{background:rgb(128 128 128/.25)}[data-reveal],[data-text]{opacity:1!important;clip-path:none!important}</style></head><body${body}>${still(inner)}</body></html>`;
}

const cardW = () => BREAKPOINTS[state.bp].width * SHRINK[state.bp];
function draw() {
  const pr = state.project, w = cardW();
  cards.forEach((c, id) => { if (!pr.pages.some((p) => p.id === id)) { c.el.remove(); cards.delete(id); } });
  pr.pages.forEach((p, i) => {
    let c = cards.get(p.id);
    if (!c) { c = build(p.id); cards.set(p.id, c); world.append(c.el); }
    c.name.replaceChildren(icon(i ? 'file' : 'house', 13), h('span', {}, p.name), h('small', {}, fileName(pr, p)));
    c.el.setAttribute('aria-label', `${p.name}. Press Enter to open.`);
    c.el.style.width = `${w}px`;
    const html = picture(p) + state.bp;
    if (c.html !== html) { c.html = html; c.frame.style.width = `${BREAKPOINTS[state.bp].width}px`; c.frame.style.transform = `scale(${SHRINK[state.bp]})`; c.frame.srcdoc = html.slice(0, -state.bp.length); }
  });
  spread(); place();
}
const pageOf = (id) => state.project.pages.find((p) => p.id === id);
function build(id) {
  const frame = h('iframe', { class: 'bd-frame', sandbox: 'allow-same-origin', tabIndex: -1, 'aria-hidden': 'true' }), name = h('div', { class: 'bd-name' }), shot = h('div', { class: 'bd-shot' }, frame);
  const c = { frame, name, html: '', h: 225 };
  frame.onload = () => { measure(c); const d = frame.contentDocument; d?.fonts?.ready.then(() => measure(c)); setTimeout(() => measure(c), 1200); };
  c.shot = shot;
  let last = 0;
  c.el = h('div', { class: 'bd-card', tabIndex: 0, role: 'button', 'data-page': id, onpointerenter: () => { hover = id; link(); }, onpointerleave: () => { hover = null; link(); },
    oncontextmenu: (e) => { e.preventDefault(); select(id); pageMenu({ x: e.clientX, y: e.clientY }, pageOf(id), openPage); },
    onkeydown: (e) => {
      if (e.target !== c.el) return;
      if (e.key === 'Enter') { e.preventDefault(); return openPage(pageOf(id)); }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
      e.preventDefault(); touched = true; const n = e.shiftKey ? 100 : 20; move(id, c.x + d[0] * n, c.y + d[1] * n, `board:${id}`);
    },
    onpointerdown: (e) => {
      if (e.button || e.target.closest('.ib')) return;
      e.stopPropagation(); select(id); c.el.focus({ preventScroll: true });
      if (e.timeStamp - last < 400) { last = 0; e.preventDefault(); return openPage(pageOf(id)); } // dblclick doesn't fire here
      last = e.timeStamp; const { x, y } = c; let moved = false; c.el.classList.add('lift');
      drag(e, { cursor: 'grabbing', move: (dx, dy) => { if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; last = 0; touched = true; c.x = x + dx / view.z; c.y = y + dy / view.z; place(); }, up: () => { c.el.classList.remove('lift'); if (moved) move(id, c.x, c.y); } });
    } }, h('div', { class: 'bd-head' }, name, iconBtn('ellipsis', 'Page options', (e) => { select(id); pageMenu(e.currentTarget, pageOf(id), openPage); }, { size: 14 })), shot);
  return c;
}
function measure(c) {
  const b = c.frame.contentDocument?.body; if (!open || !b) return;
  const full = Math.max(b.scrollHeight, 400), k = SHRINK[state.bp], hh = Math.min(full * k, MAX);
  c.shot.classList.toggle('more', full * k > MAX + 1);
  if (Math.abs(c.h - hh) < 1) return;
  c.h = hh; c.frame.style.height = `${Math.ceil(hh / k)}px`; c.shot.style.height = `${hh}px`;
  spread(); touched ? place() : fit();
}
function select(id) { sel = id; cards.forEach((c, k) => c.el.classList.toggle('on', k === id)); link(); }
function move(id, x, y, key = '') { st.commit(() => { state.project.pages.forEach((p) => { const c = cards.get(p.id); if (c) p.board ||= { x: Math.round(c.x), y: Math.round(c.y) }; }); pageOf(id).board = { x: Math.round(x), y: Math.round(y) }; }, key); }

function rows(list) {
  const W = host.clientWidth || 1200, H = host.clientHeight || 700; let per = 1, best = 0;
  for (let n = 1; n <= list.length; n++) { let hh = 0; for (let i = 0; i < list.length; i += n) hh += Math.max(...list.slice(i, i + n).map((c) => c.h)) + GAP + 30; const z = Math.min(W / (n * (cardW() + GAP)), H / hh); if (z > best) { best = z; per = n; } }
  const out = []; let y = 0;
  for (let i = 0; i < list.length; i += per) { const row = list.slice(i, i + per); row.forEach((c, k) => out.push([k * (cardW() + GAP), y])); y += Math.max(...row.map((c) => c.h)) + GAP + 30; }
  return out;
}
function spread() {
  const all = state.project.pages.map((p) => [p, cards.get(p.id)]).filter(([, c]) => c), fresh = all.filter(([p]) => !p.board), set = all.filter(([p]) => p.board);
  set.forEach(([p, c]) => { c.x = p.board.x; c.y = p.board.y; });
  const x0 = set.length ? Math.max(...set.map(([, c]) => c.x)) + cardW() + GAP : 0, y0 = set.length ? Math.min(...set.map(([, c]) => c.y)) : 0, at = rows(fresh.map(([, c]) => c));
  fresh.forEach(([, c], i) => { c.x = x0 + at[i][0]; c.y = y0 + at[i][1]; });
}
function tidy() {
  const at = rows(state.project.pages.map((p) => cards.get(p.id)));
  st.commit(() => state.project.pages.forEach((p, i) => { p.board = { x: Math.round(at[i][0]), y: Math.round(at[i][1]) }; })); fit(true);
}
export function fit(always) {
  if (!open || !cards.size || (!always && touched)) return;
  const l = [...cards.values()], x0 = Math.min(...l.map((c) => c.x)), y0 = Math.min(...l.map((c) => c.y)) - 34, x1 = Math.max(...l.map((c) => c.x)) + cardW(), y1 = Math.max(...l.map((c) => c.y + c.h)), pad = 48, W = host.clientWidth, H = host.clientHeight - 40;
  if (!W) return;
  const z = clamp(Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (y1 - y0)), 0.1, 1.2);
  view = { z, x: (W - (x1 - x0) * z) / 2 - x0 * z, y: (H - (y1 - y0) * z) / 2 - y0 * z }; place();
}
function place() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`; world.style.setProperty('--z', view.z);
  host.style.backgroundPosition = `${view.x}px ${view.y}px`;
  cards.forEach((c) => { c.el.style.left = `${c.x}px`; c.el.style.top = `${c.y}px`; });
  cards.forEach((c, k) => c.el.classList.toggle('on', k === sel)); link();
}
function link() {
  const id = hover || sel, from = cards.get(id), p = from && pageOf(id), to = new Set();
  if (p) M.walk(p.root, (n) => { if (n.hidden) return false; const v = n.attrs.href; if (v?.startsWith('page:')) to.add(v.slice(5)); if (v?.startsWith('el:')) { const t = state.project.pages.find((g) => M.find(g.root, v.slice(3))); if (t) to.add(t.id); } });
  to.delete(id);
  const w = cardW();
  lines.innerHTML = [...to].map((k) => cards.get(k)).filter(Boolean).map((c) => {
    const right = c.x > from.x + w / 2, left = c.x + w / 2 < from.x, x1 = from.x + (right ? w : left ? 0 : w / 2), x2 = c.x + (right ? 0 : left ? w : w / 2), y1 = from.y + (right || left ? 60 : c.y > from.y ? from.h : 0), y2 = c.y + (right || left ? 60 : c.y > from.y ? 0 : c.h), m = (x1 + x2) / 2;
    return `<path vector-effect="non-scaling-stroke" d="M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}"/><circle cx="${x2}" cy="${y2}" r="${5 / view.z}"/>`;
  }).join('');
}
