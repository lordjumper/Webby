import { h, icon, clamp, round, drag, debounce, parseUnit, $ } from './util.js';
import * as M from './model.js';
import { BREAKPOINTS, BASE_CSS, ALL_FEATURE_CSS, describe, treeCss, themeCss, googleFontsUrl, linkedIds, VOID, ease } from './generate.js';
import * as st from './store.js';
import { PROJECT_URL } from './host.js';
import { translate, held } from './output.js';
const { state, byId, root } = st;
const said = (n, lang) => (lang && n.tr?.[lang]?.html) || n.html;

const LIVE = ['shader', 'particles', 'w3d', 'lottie', 'scene'];
let stage, wrap, frame, overlay, doc, win, zoom = 1, userZoom = 0, frameW = 1440;
let hoverId = null, editing = null, dropLine, guides, marks = [];
const cache = new Map();
export const canvas = { get doc() { return doc; }, get win() { return win; }, get zoom() { return zoom; } };
export const elOf = (id) => (id === root().id ? doc.body : cache.get(id)?.el);
const asset = (p) => PROJECT_URL + p.split('/').map(encodeURIComponent).join('/');

export async function initCanvas(host) {
  stage = host;
  frame = h('iframe', { class: 'frame', title: 'Page canvas' });
  overlay = h('div', { class: 'overlay', tabIndex: -1 });
  wrap = h('div', { class: 'frame-wrap' }, frame, overlay);
  stage.append(wrap);
  await new Promise((r) => { frame.onload = r; frame.src = 'canvas.html'; });
  win = frame.contentWindow; doc = frame.contentDocument;
  $('#w-base', doc).textContent = BASE_CSS + ALL_FEATURE_CSS;
  dropLine = h('div', { class: 'drop-line' }); guides = h('div', { class: 'guides' });
  overlay.append(dropLine, guides);
  new ResizeObserver(layout).observe(stage);
  overlay.addEventListener('pointerdown', onDown);
  overlay.addEventListener('pointermove', onHover);
  overlay.addEventListener('pointerleave', () => { hoverId = null; });
  overlay.addEventListener('contextmenu', (e) => { e.preventDefault(); const n = hit(e); if (n && !state.sel.includes(n.id)) st.select(n.id); st.emit('menu', { x: e.clientX, y: e.clientY }); });
  stage.addEventListener('wheel', onWheel, { passive: false });
  doc.addEventListener('pointerdown', (e) => { if (editing && !editing.el.contains(e.target)) endEdit(); }, true);
  doc.addEventListener('keydown', (e) => { if (editing) { if (e.key === 'Escape') { e.preventDefault(); endEdit(); } e.stopPropagation(); } else st.emit('key', e); });
  doc.addEventListener('click', (e) => e.preventDefault(), true);
  st.on('doc', render); st.on('sel', () => { showPath(); renderCss(); });
  st.on('page', () => { cache.forEach(free); cache.clear(); doc.body.replaceChildren(); win.scrollTo(0, 0); });
  st.on('view', () => { layout(); renderCss(); });
  st.on('timeline', syncAnims);
  requestAnimationFrame(tick);
}

const free = (c) => { c.live.forEach((l) => l.dispose()); c.live.clear(); };
let env;
export function render() {
  const p = state.project;
  env = { project: p, lang: state.lang, asset, href: () => '#', linked: linkedIds(p), find: (id) => { for (const g of p.pages) { const n = M.find(g.root, id); if (n) return n; } return null; }, features: new Set(), libs: new Set(), assets: new Set() };
  const seen = new Set();
  doc.body.className = [root().cls, ...(root().classes || [])].join(' ');
  const pd = describe(root(), env, null);
  syncAttrs(doc.body, pd.attrs, doc.body._attrs || {}); doc.body._attrs = pd.attrs;
  place(doc.body, root().children.map((n) => build(n, root(), seen)));
  mountLive({ el: doc.body, live: (doc.body._live ||= new Map()) }, pd, root());
  cache.forEach((c, id) => { if (!seen.has(id)) { free(c); cache.delete(id); } });
  renderCss(); showPath(); syncAnims();
  win.Webby.refresh();
}
function syncAttrs(el, next, prev) {
  for (const k of Object.keys(prev)) if (!(k in next)) el.removeAttribute(k);
  for (const [k, v] of Object.entries(next)) if (prev[k] !== v && k !== 'autoplay') el.setAttribute(k, v === true ? '' : v);
}
function build(node, parent, seen) {
  seen.add(node.id);
  const d = describe(node, env, parent);
  const shape = [d.tag, ...d.wraps].join('>');
  let c = cache.get(node.id);
  if (!c || c.shape !== shape) {
    if (c) free(c);
    const el = ['svg'].includes(d.tag) ? doc.createElementNS('http://www.w3.org/2000/svg', d.tag) : doc.createElement(d.tag);
    let inner = el;
    d.wraps.forEach((w) => { const x = doc.createElement('div'); x.className = w; inner.append(x); inner = x; });
    c = { el, inner, shape, attrs: {}, html: undefined, live: new Map() };
    cache.set(node.id, c);
  }
  delete d.attrs.loading;
  if (node.live) { d.attrs.src = held(d.attrs.src); delete d.attrs.sandbox; } // the frame inside is the sealed one
  if (d.tag === 'img' && !d.attrs.src) { d.attrs.src = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/%3E'; d.attrs['data-w-ph'] = ''; }
  if ((d.tag === 'video' || d.tag === 'iframe') && !d.attrs.src) d.attrs['data-w-ph'] = '';
  if (['frames', 'lottie'].includes(node.type) && !(node.fx.frames?.images?.length || node.fx.lottie?.src)) d.attrs['data-w-ph'] = '';
  if (M.isContainer(node) && !node.children.length && !['height', 'min-height', 'aspect-ratio'].some((k) => node.styles.desktop[k])) d.attrs['data-w-empty'] = '';
  d.attrs['data-w'] = node.id;
  const shown = c.el.classList.contains('is-shown');
  syncAttrs(c.el, d.attrs, c.attrs); c.attrs = d.attrs;
  if (shown) c.el.classList.add('is-shown');
  if (node.hidden) c.el.style.display = 'none'; else if (c.el.style.display === 'none') c.el.style.display = '';
  if (d.html !== undefined) {
    if (c.html !== d.html && editing?.id !== node.id) { free(c); c.el.innerHTML = d.html; c.html = d.html; }
  } else if (!VOID.has(d.tag)) place(c.inner, d.children.map((k) => build(k, node, seen)));
  mountLive(c, d, node);
  return c.el;
}
function place(host, kids) {
  let cur = [...host.children].filter((e) => e.dataset?.w);
  cur.filter((e) => !kids.includes(e)).forEach((e) => e.remove());
  kids.forEach((k, i) => { cur = [...host.children].filter((e) => e.dataset?.w); if (cur[i] !== k) host.insertBefore(k, cur[i] || null); });
}
function mountLive(c, d, node) {
  for (const name of LIVE) {
    const attr = d.attrs[`data-${name}`];
    const val = attr && (name === 'scene' ? attr + (node.children || []).map((k) => k.id) : /var\(/.test(attr) ? attr + JSON.stringify([state.look, state.project.dark, state.project.theme.colors]) : attr);
    const old = c.live.get(name);
    if (old?.val === val) continue;
    if (!val) { old.dispose(); c.live.delete(name); continue; }
    const entry = { val, dispose() { clearTimeout(this.t); this.off?.(); old?.dispose(); } };
    entry.t = setTimeout(() => {
      old?.dispose(); entry.dispose = () => entry.off?.();
      if (!c.el.isConnected) return;
      entry.off = name === 'w3d' ? ((v) => () => v.dispose())(win.Webby3D.mount(c.el)) : win.Webby.mount(name, c.el);
    }, old ? 180 : 0);
    c.live.set(name, entry);
  }
}
let fontUrl = '';
export function renderCss() {
  if (!state.project) return;
  const set = (id, css) => { const s = $(id, doc); if (s.textContent !== css) s.textContent = css; };
  set('#w-theme', themeCss(state.project, PROJECT_URL, state.look || 'base'));
  const dk = state.project.dark; if (dk?.on) doc.documentElement.dataset.look = state.look === 'other' ? (dk.base === 'dark' ? 'light' : 'dark') : dk.base; else delete doc.documentElement.dataset.look;
  set('#w-page', treeCss(root(), { prefix: PROJECT_URL, anims: false, includeHidden: true, forceState: state.st ? { id: st.primary().id, state: state.st } : null }));
  set('#w-custom', `${state.project.css}\n${st.page().css}`.replace(/url\((["']?)assets\//g, `url($1${PROJECT_URL}assets/`));
  const f = googleFontsUrl(state.project);
  if (f !== fontUrl) { fontUrl = f; $('#w-fonts', doc).href = f; }
}
function showPath() {
  doc.querySelectorAll('.is-shown').forEach((e) => e.classList.remove('is-shown'));
  doc.querySelectorAll('details[data-peek]').forEach((e) => { e.open = false; delete e.dataset.peek; });
  state.sel.forEach((id) => M.pathTo(root(), id).forEach((n) => { if (n !== root()) elOf(n.id)?.classList.add('is-shown'); }));
  // working on something inside a closed menu opens it
  state.sel.forEach((id) => { for (let e = elOf(id)?.parentElement; e; e = e.parentElement) if (e.localName === 'details' && !e.open) { e.open = true; e.dataset.peek = ''; } });
}

export function setZoom(z) { userZoom = z; layout(); st.emit('zoom'); }
export function layout() {
  if (!stage || !stage.clientWidth) return;
  frameW = BREAKPOINTS[state.bp].width;
  const pad = state.bp === 'desktop' && !userZoom ? 0 : 24, W = stage.clientWidth - pad * 2, H = stage.clientHeight - pad * 2;
  if (state.bp === 'desktop' && !userZoom && W > frameW) frameW = W;
  zoom = userZoom || Math.min(1, W / frameW);
  const fh = state.bp === 'mobile' ? Math.min(844, H / zoom) : H / zoom;
  Object.assign(frame.style, { width: `${frameW}px`, height: `${fh}px`, transform: `scale(${zoom})` });
  Object.assign(wrap.style, { width: `${frameW * zoom}px`, height: `${fh * zoom}px`, margin: `${Math.max(pad, (stage.clientHeight - fh * zoom) / 2)}px auto` });
  st.emit('zoom');
}
const toFrame = (e) => { const r = overlay.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
const inFrame = (e) => { const r = overlay.getBoundingClientRect(), s = stage.getBoundingClientRect(); return e.clientX > Math.max(r.left, s.left) && e.clientX < Math.min(r.right, s.right) && e.clientY > Math.max(r.top, s.top) && e.clientY < Math.min(r.bottom, s.bottom); };
function nodeAt(x, y) {
  for (const e of doc.elementsFromPoint(x, y)) {
    const w = e.closest('[data-w]');
    if (!w) continue;
    const n = byId(w.dataset.w);
    if (n && !M.pathTo(root(), n.id).some((p) => p.locked)) return n;
  }
  return null;
}
const hit = (e) => { const p = toFrame(e); return nodeAt(p.x, p.y); };
function onHover(e) { hoverId = e.buttons ? null : hit(e)?.id || null; }
function onWheel(e) {
  e.preventDefault();
  if (e.ctrlKey) return setZoom(clamp(round(zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12), 3), 0.15, 3));
  if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY))) stage.scrollLeft += e.deltaX || e.deltaY;
  else win.scrollBy(0, e.deltaY / zoom);
}
export function reveal(id) {
  const el = elOf(id);
  if (!el || el === doc.body) return;
  const r = el.getBoundingClientRect();
  if (r.bottom < 60 || r.top > win.innerHeight - 60) win.scrollTo({ top: win.scrollY + r.top - Math.max(40, (win.innerHeight - r.height) / 2), behavior: 'smooth' });
}

function boxOf(el) {
  const r = el.getBoundingClientRect();
  const cs = win.getComputedStyle(el), rot = parseFloat(cs.rotate) || 0;
  if (!rot || el.offsetWidth === undefined) return { x: r.left * zoom, y: r.top * zoom, w: r.width * zoom, h: r.height * zoom, rot: 0 };
  const sc = parseFloat(cs.scale) || 1, w = el.offsetWidth * sc, hh = el.offsetHeight * sc;
  return { x: (r.left + r.width / 2 - w / 2) * zoom, y: (r.top + r.height / 2 - hh / 2) * zoom, w: w * zoom, h: hh * zoom, rot };
}
const HANDLES = ['n', 'e', 's', 'w', 'nw', 'ne', 'se', 'sw'];
function mark(i) {
  if (marks[i]) return marks[i];
  const label = h('div', { class: 'mk-label' });
  const el = h('div', { class: 'mk' }, label, h('div', { class: 'mk-rot', title: 'Rotate', onpointerdown: startRotate }), HANDLES.map((k) => h('div', { class: `hd hd-${k}`, onpointerdown: (e) => startResize(e, k) })));
  overlay.append(el);
  return (marks[i] = { el, label, key: '' });
}
let hoverMark, lastText = '';
function tick() {
  requestAnimationFrame(tick);
  if (!state.project || !stage.offsetParent) return;
  hoverMark ||= overlay.appendChild(h('div', { class: 'mk-hover' }));
  const hv = hoverId && !state.sel.includes(hoverId) && !editing ? elOf(hoverId) : null;
  hoverMark.style.display = hv ? '' : 'none';
  if (hv) { const b = boxOf(hv); hoverMark.style.cssText = `transform:translate(${b.x}px,${b.y}px) rotate(${b.rot}deg);width:${b.w}px;height:${b.h}px`; }
  const ids = state.sel;
  ids.forEach((id, i) => {
    const m = mark(i), el = elOf(id), n = byId(id);
    if (!el || !n) { m.el.style.display = 'none'; m.key = ''; return; }
    const b = boxOf(el), solo = ids.length === 1 && !editing && !n.locked;
    const key = `${b.x}|${b.y}|${b.w}|${b.h}|${b.rot}|${solo}|${n.name}|${!!editing}`;
    if (key === m.key) return;
    m.key = key;
    const pos = win.getComputedStyle(el).position, loose = pos === 'absolute' || pos === 'fixed';
    m.el.className = `mk${solo ? ' solo' : ''}${loose ? ' loose' : ''}${b.y < 24 ? ' low' : ''}${b.w < 40 || b.h < 40 ? ' tiny' : ''}`;
    m.el.style.cssText = `transform:translate(${b.x}px,${b.y}px) rotate(${b.rot}deg);width:${b.w}px;height:${b.h}px`;
    const t = editing ? '' : `${n.name}  ${Math.round(b.w / zoom)} × ${Math.round(b.h / zoom)}`;
    m.label.textContent = t; m.label.style.display = t ? '' : 'none';
  });
  for (let i = ids.length; i < marks.length; i++) { marks[i].el.style.display = 'none'; marks[i].key = ''; }
}

let lastTap = { id: null, at: 0 };
const recording = () => state.timeline.open && state.timeline.rec && st.activeAnim();
function onDown(e) {
  if (e.button !== 0 || e.target.closest('.hd, .mk-rot')) return;
  if (editing) endEdit();
  document.activeElement?.blur?.();
  overlay.focus({ preventScroll: true });
  const n = hit(e);
  if (!n) { if (!e.shiftKey) st.select([]); return; }
  if (e.shiftKey) { st.select(n.id, { add: true }); return; }
  const inside = state.sel.some((id) => { const s = byId(id); return s && M.contains(s, n.id); });
  if (!inside) st.select(n.id);
  let mode = null, ctl;
  drag(e, {
    move(dx, dy, ev) {
      if (!mode) {
        if (Math.hypot(dx, dy) < 4) return;
        const picks = st.topPicks().filter((x) => !x.locked);
        if (!picks.length) return;
        const loose = picks.every((p) => ['absolute', 'fixed'].includes(win.getComputedStyle(elOf(p.id)).position));
        mode = recording() ? 'key' : loose ? 'free' : 'flow';
        ctl = mode === 'flow' ? flowDrag(picks) : freeDrag(picks, mode === 'key');
        hoverId = null;
      }
      ctl.move(dx / zoom, dy / zoom, ev);
    },
    up(dx, dy, ev) {
      if (mode) return ctl.up(ev);
      if (inside) st.select(n.id);
      // the overlay swallows dblclick
      const twice = lastTap.id === n.id && ev.timeStamp - lastTap.at < 400;
      lastTap = { id: twice ? null : n.id, at: ev.timeStamp };
      if (twice && M.isText(n)) editText(n.id);
      if (twice && n.live) st.emit('live', n);
    },
  });
}

const px = (v) => `${Math.round(v)}px`;
function freeDrag(picks, asKey) {
  const items = picks.map((n) => {
    const el = elOf(n.id), cs = win.getComputedStyle(el);
    const useR = !st.cascaded(n, 'left') && st.cascaded(n, 'right'), useB = !st.cascaded(n, 'top') && st.cascaded(n, 'bottom');
    const t = cs.translate === 'none' ? ['0', '0'] : cs.translate.split(' ');
    return { n, useR, useB, x: parseFloat(useR ? cs.right : cs.left) || 0, y: parseFloat(useB ? cs.bottom : cs.top) || 0, tx: parseFloat(t[0]) || 0, ty: parseFloat(t[1]) || 0 };
  });
  const start = elOf(picks.at(-1).id).getBoundingClientRect(), lines = snapLines(picks), key = `move:${Date.now()}`;
  return {
    move(dx, dy, ev) {
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      if (!ev.altKey) { const s = snap(start, dx, dy, lines); dx = s.dx; dy = s.dy; drawGuides(s.g); } else drawGuides([]);
      st.commit(() => items.forEach((i) => {
        if (asKey) return st.setKey(st.activeAnim(), 'translate', state.timeline.time, `${Math.round(i.tx + dx)}px ${Math.round(i.ty + dy)}px`);
        const s = (i.n.styles[state.bp] ||= {});
        s[i.useR ? 'right' : 'left'] = px(i.x + (i.useR ? -dx : dx)); s[i.useB ? 'bottom' : 'top'] = px(i.y + (i.useB ? -dy : dy));
      }), key);
    },
    up() { drawGuides([]); st.endMerge(); },
  };
}
function snapLines(picks) {
  const p = M.parentOf(root(), picks[0].id), xs = [], ys = [];
  const add = (r) => { xs.push(r.left, r.left + r.width / 2, r.right); ys.push(r.top, r.top + r.height / 2, r.bottom); };
  add((elOf(p.id)).getBoundingClientRect());
  p.children.filter((c) => !picks.includes(c)).forEach((c) => { const el = elOf(c.id); if (el) add(el.getBoundingClientRect()); });
  return { xs, ys };
}
function snap(r, dx, dy, { xs, ys }) {
  const tol = 6 / zoom, g = [];
  const best = (pts, lines) => { let b = null; for (const p of pts) for (const l of lines) { const d = l - p; if (Math.abs(d) < tol && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, l }; } return b; };
  const bx = best([r.left + dx, r.left + r.width / 2 + dx, r.right + dx], xs), by = best([r.top + dy, r.top + r.height / 2 + dy, r.bottom + dy], ys);
  if (bx) { dx += bx.d; g.push(['v', bx.l]); } if (by) { dy += by.d; g.push(['h', by.l]); }
  return { dx, dy, g };
}
const drawGuides = (g) => guides.replaceChildren(...g.map(([k, v]) => h('i', { class: `guide-${k}`, style: k === 'v' ? { left: `${v * zoom}px` } : { top: `${v * zoom}px` } })));

function startResize(e, dir) {
  e.stopPropagation();
  const n = st.primary(), el = elOf(n.id), cs = win.getComputedStyle(el), r = { w: el.offsetWidth || el.getBoundingClientRect().width, h: el.offsetHeight || el.getBoundingClientRect().height };
  const pr = (el.offsetParent || doc.body).getBoundingClientRect(), loose = ['absolute', 'fixed'].includes(cs.position), left = parseFloat(cs.left) || 0, top = parseFloat(cs.top) || 0;
  const host = (el.parentElement || doc.body), hs = win.getComputedStyle(host), innerW = host.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight);
  const unit = (v, prop, base) => { const u = parseUnit(st.cascaded(n, prop))?.u; return u === '%' ? `${round((v / base) * 100, 1)}%` : u === 'vw' ? `${round((v / win.innerWidth) * 100, 1)}vw` : u === 'vh' ? `${round((v / win.innerHeight) * 100, 1)}vh` : px(v); };
  const rad = ((parseFloat(cs.rotate) || 0) * Math.PI) / 180;
  drag(e, {
    cursor: getComputedStyle(e.target).cursor,
    move(dx, dy, ev) {
      dx /= zoom; dy /= zoom;
      [dx, dy] = [dx * Math.cos(rad) + dy * Math.sin(rad), dy * Math.cos(rad) - dx * Math.sin(rad)];
      let w = r.w + (dir.includes('e') ? dx : dir.includes('w') ? -dx : 0), hh = r.h + (dir.includes('s') ? dy : dir.includes('n') ? -dy : 0);
      if (ev.altKey) { w += w - r.w; hh += hh - r.h; }
      if (ev.shiftKey && dir.length === 2) hh = w * (r.h / r.w);
      w = Math.max(4, w); hh = Math.max(4, hh);
      const m = {};
      if (/[ew]/.test(dir)) { m.width = unit(w, 'width', loose ? pr.width : innerW); if (st.cascaded(n, 'max-width') && !recording()) m['max-width'] = 'none'; }
      if (/[ns]/.test(dir)) { m.height = unit(hh, 'height', pr.height); if (!recording()) { if (st.cascaded(n, 'aspect-ratio')) m['aspect-ratio'] = 'auto'; if (parseFloat(cs.minHeight) > hh) m['min-height'] = '0'; } }
      if (loose && !recording()) {
        if (dir.includes('w') || ev.altKey) m.left = px(left + (r.w - w) / (ev.altKey ? 2 : 1));
        if (dir.includes('n') || ev.altKey) m.top = px(top + (r.h - hh) / (ev.altKey ? 2 : 1));
      }
      st.setStyles(m, `resize:${n.id}`);
    },
    up: st.endMerge,
  });
}
function startRotate(e) {
  e.stopPropagation();
  const el = elOf(st.primary().id), r = el.getBoundingClientRect(), o = overlay.getBoundingClientRect();
  const cx = o.left + (r.left + r.width / 2) * zoom, cy = o.top + (r.top + r.height / 2) * zoom, a0 = Math.atan2(e.clientY - cy, e.clientX - cx), r0 = parseFloat(win.getComputedStyle(el).rotate) || 0;
  drag(e, { cursor: 'grabbing', move(dx, dy, ev) { let a = r0 + ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180) / Math.PI; if (ev.shiftKey) a = Math.round(a / 15) * 15; st.setStyles({ rotate: `${round(a, 1)}deg` }, 'rotate'); }, up: st.endMerge });
}

function dropAt(x, y, { section, exclude = [] }) {
  const r = root();
  let node = section ? r : nodeAt(x, y) || r;
  while (!M.isContainer(node) || exclude.some((n) => M.contains(n, node.id))) node = M.parentOf(r, node.id) || r;
  if (node !== r) {
    const b = elOf(node.id).getBoundingClientRect(), t = 7 / zoom;
    if (node.children.length && (y - b.top < t || b.bottom - y < t)) node = M.parentOf(r, node.id);
  }
  const host = node === r ? doc.body : cache.get(node.id).inner, hb = host.getBoundingClientRect();
  if (M.isFree(node)) return { parent: node, index: node.children.length, free: { x: x - hb.left, y: y - hb.top }, box: hb };
  const cs = win.getComputedStyle(host);
  const horiz = (cs.display.includes('flex') && cs.flexDirection.startsWith('row')) || (cs.display.includes('grid') && cs.gridTemplateColumns.split(' ').length > 1);
  let best = null;
  node.children.forEach((c, i) => {
    if (exclude.includes(c)) return;
    const el = elOf(c.id); if (!el) return;
    const p = win.getComputedStyle(el);
    if (['absolute', 'fixed'].includes(p.position) || p.display === 'none') return;
    const b = el.getBoundingClientRect(), d = Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
    if (!best || d < best.d) best = { d, i, b };
  });
  if (!best) return { parent: node, index: node.children.length, box: hb };
  const after = horiz ? x > best.b.left + best.b.width / 2 : y > best.b.top + best.b.height / 2, b = best.b;
  return { parent: node, index: best.i + (after ? 1 : 0), box: hb, line: horiz ? { x: after ? b.right : b.left, y: b.top, h: b.height } : { x: b.left, y: after ? b.bottom : b.top, w: b.width } };
}
function showDrop(t) {
  if (!t) { dropLine.className = 'drop-line'; return; }
  const l = t.line, z = zoom;
  dropLine.className = `drop-line on${l ? '' : ' area'}`;
  dropLine.style.cssText = l ? `left:${l.x * z - (l.h ? 1.5 : 0)}px;top:${l.y * z - (l.w ? 1.5 : 0)}px;width:${l.w ? l.w * z : 3}px;height:${l.h ? l.h * z : 3}px` : `left:${t.box.left * z}px;top:${t.box.top * z}px;width:${t.box.width * z}px;height:${t.box.height * z}px`;
}
function edgeScroll(ev) {
  const s = stage.getBoundingClientRect(), d = ev.clientY < s.top + 50 ? -1 : ev.clientY > s.bottom - 50 ? 1 : 0;
  if (d) win.scrollBy(0, d * 14);
}
const isSection = (n) => n.type === 'section';
function flowDrag(picks) {
  const ghost = h('div', { class: 'ghost' }, icon(M.TYPES[picks[0].type].icon, 14), picks.length > 1 ? `${picks.length} elements` : picks[0].name);
  document.body.append(ghost);
  picks.forEach((n) => { const e = elOf(n.id); e.style.opacity = '.35'; });
  let target = null;
  return {
    move(dx, dy, ev) {
      Object.assign(ghost.style, { left: `${ev.clientX + 12}px`, top: `${ev.clientY + 12}px` });
      edgeScroll(ev);
      target = inFrame(ev) ? (({ x, y }) => dropAt(x, y, { section: picks.every(isSection), exclude: picks }))(toFrame(ev)) : null;
      showDrop(target);
    },
    up() {
      ghost.remove(); showDrop(null);
      picks.forEach((n) => { elOf(n.id).style.opacity = ''; });
      if (!target) return;
      if (target.free) picks.forEach((n, i) => st.floatIn(n, target.free.x + i * 20, target.free.y + i * 20));
      st.moveNodes(picks.map((n) => n.id), target.parent.id, target.index);
    },
  };
}
export function insertDrag(e, label, iconName, make, ready) {
  let ghost, target;
  drag(e, {
    cursor: 'grabbing',
    move(dx, dy, ev) {
      if (!ghost) { if (Math.hypot(dx, dy) < 4) return; ghost = h('div', { class: 'ghost' }, icon(iconName, 14), label); document.body.append(ghost); ghost.node = make(); }
      Object.assign(ghost.style, { left: `${ev.clientX + 12}px`, top: `${ev.clientY + 12}px` });
      if (inFrame(ev)) { edgeScroll(ev); const p = toFrame(ev); target = dropAt(p.x, p.y, { section: isSection(ghost.node) }); } else target = null;
      showDrop(target);
    },
    async up() {
      showDrop(null);
      if (!ghost) { const fresh = make(); if (ready) await ready(fresh); const n = st.insertSmart(fresh); setTimeout(() => reveal(n.id), 60); return; }
      ghost.remove();
      if (!target) return;
      if (ready) await ready(ghost.node);
      if (target.free) st.floatIn(ghost.node, target.free.x, target.free.y);
      if (target.parent === root() && !isSection(ghost.node) && win.getComputedStyle(doc.body).display === 'block' && !/fixed|absolute/.test(ghost.node.styles.desktop.position || '') && ghost.node.name !== 'Divider') {
        const n = ghost.node; ghost.node = M.N('section', 'Section', 'display:flex;flex-direction:column;gap:32px;padding:96px 6vw', { children: [n] });
      }
      st.insert(ghost.node, target.parent, target.index);
    },
  });
}
export function dropPoint(ev) { if (!inFrame(ev)) return null; const p = toFrame(ev); const n = nodeAt(p.x, p.y); return { over: n, target: dropAt(p.x, p.y, {}) }; }
export { showDrop };

export function editText(id) {
  const n = byId(id), el = elOf(id);
  if (!n || !el || !M.isText(n) || n.locked) return;
  if (editing) endEdit();
  st.select(id);
  editing = { id, el };
  overlay.classList.add('through');
  el.contentEditable = 'true';
  el.focus();
  const s = win.getSelection(); s.selectAllChildren(el);
  el.addEventListener('paste', pastePlain);
  st.emit('textedit', el);
}
function pastePlain(e) { e.preventDefault(); doc.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }
export function endEdit() {
  if (!editing) return;
  const { id, el } = editing;
  el.removeEventListener('paste', pastePlain);
  el.removeAttribute('contenteditable');
  win.getSelection().removeAllRanges();
  overlay.classList.remove('through');
  const html = el.innerHTML.replace(/<div><br><\/div>/g, '<br>').replace(/<div>/g, '<br>').replace(/<\/div>/g, '').replace(/&nbsp;/g, ' ').replace(/ style="[^"]*"/g, '').replaceAll(PROJECT_URL, '').trim();
  editing = null;
  st.emit('textedit', null);
  const n = byId(id), c = cache.get(id), lang = state.lang;
  if (n && (said(n, lang) || '') !== html) { c.html = undefined; st.commit(() => { if (lang) translate({ node: n, key: 'html', from: n.html || '' }, lang, html); else n.html = html; }); }
}
export const isEditing = () => !!editing;

let running = [];
export function syncAnims() {
  running.forEach((a) => a.cancel()); running = [];
  const t = state.timeline;
  if (!t.open || !state.project) return;
  const cur = st.activeAnim();
  if (!cur) return;
  M.walk(root(), (n) => {
    for (const a of n.anims || []) {
      if (a !== cur && (a.trigger !== cur.trigger || !['load', 'view'].includes(a.trigger) || n === st.primary())) continue;
      const el = elOf(n.id);
      for (const [prop, keys] of Object.entries(a.tracks)) {
        if (!keys.length || !el) continue;
        try {
          const jsProp = prop.startsWith('--') ? prop : prop.replace(/-(\w)/g, (_, c) => c.toUpperCase());
          const an = el.animate(keys.map((k) => ({ offset: Math.min(1, k.t / a.duration), [jsProp]: k.v, easing: ease(k.e || a.ease) })), { duration: a.duration, delay: a === cur ? 0 : (a.delay || 0) - (cur.delay || 0), fill: 'both' });
          an.pause(); running.push(an);
        } catch { /* invalid value */ }
      }
    }
  });
  seek(t.time);
}
export function seek(ms) { running.forEach((a) => { a.currentTime = ms; }); }
export function playOnce(id, kind) {
  const el = elOf(id);
  if (kind === 'reveal') win.Webby.playReveal(el);
  if (kind === 'text') win.Webby.playText(el);
  if (['draw', 'counter', 'morph'].includes(kind)) { const off = win.Webby.mount(kind, el); if (kind === 'morph') setTimeout(off, 6000); }
}
export const computed = (id, prop) => { const el = elOf(id); return el ? win.getComputedStyle(el).getPropertyValue(prop) : ''; };
