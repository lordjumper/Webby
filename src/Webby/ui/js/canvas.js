import { h, icon, clamp, round, drag, debounce, parseUnit, $ } from './util.js';
import * as M from './model.js';
import { tracksOf, targets } from './motion.js';
import { BREAKPOINTS, BASE_CSS, ALL_FEATURE_CSS, describe, treeCss, themeCss, googleFontsUrl, linkedIds, VOID, ease } from './generate.js';
import * as st from './store.js';
import { PROJECT_URL } from './host.js';
import { translate, held } from './output.js';
const { state, byId, root } = st;
const said = (n, lang) => (lang && n.tr?.[lang]?.html) || n.html;

const LIVE = ['shader', 'particles', 'w3d', 'lottie', 'scene', 'glass'];
let stage, wrap, frame, overlay, doc, win, zoom = 1, userZoom = 0, frameW = 1440, frameH = 800, viewH = 800, wide = 0, note = '';
// the desktop page is as wide as this window unless a size is chosen, so the canvas, the preview and full screen all match
export const deskW = () => wide || Math.max(1024, innerWidth);
export const chosenW = () => wide;
export function setDeskW(w) { wide = w || 0; layout(); }
let hoverId = null, editing = null, dropLine, guides, marks = [];
const cache = new Map();
export const canvas = { get overlay() { return overlay; }, get doc() { return doc; }, get win() { return win; }, get zoom() { return zoom; } };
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
  $('#w-base', doc).textContent = tall(BASE_CSS + ALL_FEATURE_CSS);
  addEventListener('resize', () => layout());
  dropLine = h('div', { class: 'drop-line' }); guides = h('div', { class: 'guides' });
  overlay.append(dropLine, guides);
  new ResizeObserver(layout).observe(stage); new win.ResizeObserver(hug).observe(doc.body);
  stage.addEventListener('pointerdown', (e) => { if (e.target === stage && !e.button) { if (editing) endEdit(); st.select([]); } });
  overlay.addEventListener('pointerdown', onDown);
  overlay.addEventListener('pointermove', onHover);
  overlay.addEventListener('pointerleave', () => { hoverId = null; });
  overlay.addEventListener('contextmenu', (e) => { e.preventDefault(); const n = hit(e); if (n && !state.sel.includes(n.id)) st.select(n.id); st.emit('menu', { x: e.clientX, y: e.clientY }); });
  stage.addEventListener('wheel', onWheel, { passive: false });
  doc.addEventListener('pointerdown', (e) => { if (editing && !editing.el.contains(e.target)) endEdit(); }, true);
  doc.addEventListener('keydown', (e) => { if (editing) { if (e.key === 'Escape') { e.preventDefault(); endEdit(); } e.stopPropagation(); } else st.emit('key', e); });
  doc.addEventListener('click', (e) => e.preventDefault(), true);
  st.on('doc', render); st.on('screen', () => { if (state.project) { hoverId = null; render(); } }); st.on('sel', () => { showPath(); renderCss(); });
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
  win.Webby.refresh(); hug();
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
  if (node.hidden || M.offScreen(st.page(), node, st.screen())) c.el.style.display = 'none'; else if (c.el.style.display === 'none') c.el.style.display = '';
  if (d.html !== undefined) {
    if (c.html !== d.html && editing?.id !== node.id) { free(c); c.el.innerHTML = d.html; c.html = d.html; }
  } else if (!VOID.has(d.tag)) place(c.inner, d.children.map((k) => build(k, node, seen)));
  mountLive(c, d, node);
  return c.el;
}
function place(host, kids) {
  const keep = new Set(kids), next = (e) => { while (e && !e.dataset?.w) e = e.nextElementSibling; return e || null; };
  for (const e of [...host.children]) if (e.dataset?.w && !keep.has(e)) e.remove();
  let at = next(host.firstElementChild);
  for (const k of kids) { if (k === at) at = next(at.nextElementSibling); else host.insertBefore(k, at); }
}
function mountLive(c, d, node) {
  for (const name of LIVE) {
    const attr = d.attrs[`data-${name}`];
    const val = attr && (name === 'glass' ? attr + JSON.stringify(node.styles) + state.bp : name === 'scene' ? attr + (node.children || []).map((k) => k.id) : /var\(/.test(attr) ? attr + JSON.stringify([state.look, state.project.dark, state.project.theme.colors]) : attr);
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
// the canvas is taller than a real window when it's zoomed out, so heights such as 72vh go by the real one
const tall = (css) => css.replace(/(-?\d*\.?\d+)[sdl]?vh\b/g, 'calc($1 * var(--w-vh, 1vh))');
export function renderCss() {
  if (!state.project) return;
  const set = (id, css) => { const s = $(id, doc); css = tall(css); if (s.textContent !== css) s.textContent = css; };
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
let room;
// zoomed out there's room for more than one window of page, so a short page ends where it would for a visitor instead of being stretched
function hug() {
  if (!room || !doc || !stage.clientWidth) return;
  let { fh, pad } = room; const desk = state.bp === 'desktop';
  if (desk && fh > viewH) { frame.style.height = `${viewH}px`; fh = Math.min(fh, Math.max(viewH, doc.documentElement.scrollHeight)); }
  frame.style.height = `${fh}px`; frameH = fh;
  Object.assign(wrap.style, { height: `${fh * zoom}px`, margin: `${desk ? pad : Math.max(pad, (stage.clientHeight - fh * zoom) / 2)}px auto` });
}
export function layout() {
  if (!doc || !stage.clientWidth) return;
  frameW = state.bp === 'desktop' ? deskW() : BREAKPOINTS[state.bp].width;
  const pad = state.bp === 'desktop' && !userZoom && frameW >= stage.clientWidth ? 0 : 24, W = stage.clientWidth - pad * 2, H = stage.clientHeight - pad * 2;
  zoom = userZoom || Math.min(1, W / frameW);
  const fh = state.bp === 'mobile' ? Math.min(844, H / zoom) : H / zoom;
  viewH = state.bp === 'desktop' ? (innerHeight - (document.querySelector('#top')?.offsetHeight || 0)) / Math.min(1, innerWidth / frameW) : fh; doc.documentElement.style.setProperty('--w-vh', `${viewH / 100}px`);
  room = { fh, pad };
  Object.assign(frame.style, { width: `${frameW}px`, transform: `scale(${zoom})` }); wrap.style.width = `${frameW * zoom}px`; hug();
  st.emit('zoom');
}
const toFrame = (e) => { const r = overlay.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }; };
const inFrame = (e) => { const r = overlay.getBoundingClientRect(), s = stage.getBoundingClientRect(); return e.clientX > Math.max(r.left, s.left) && e.clientX < Math.min(r.right, s.right) && e.clientY > Math.max(r.top, s.top) && e.clientY < (state.bp === 'desktop' ? s.bottom : Math.min(r.bottom, s.bottom)); };
// below the end of a short page counts as its end
const dropFrame = (e) => { const p = toFrame(e); return { x: p.x, y: Math.min(p.y, frameH - 1) }; };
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
    const key = `${b.x}|${b.y}|${b.w}|${b.h}|${b.rot}|${solo}|${n.name}|${!!editing}|${note}`;
    if (key === m.key) return;
    m.key = key;
    const pos = win.getComputedStyle(el).position, loose = pos === 'absolute' || pos === 'fixed';
    m.el.className = `mk${solo ? ' solo' : ''}${loose ? ' loose' : ''}${b.y < 24 ? ' low' : ''}${b.w < 40 || b.h < 40 ? ' tiny' : ''}`;
    m.el.style.cssText = `transform:translate(${b.x}px,${b.y}px) rotate(${b.rot}deg);width:${b.w}px;height:${b.h}px`;
    const t = editing ? '' : `${n.name}  ${Math.round(b.w / zoom)} × ${Math.round(b.h / zoom)}${note ? `  ·  ${note}` : ''}`;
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
// ---- placing things so they stay where they look right on any screen
// the box something placed freely is measured from
function around(el) {
  const p = win.getComputedStyle(el).position === 'fixed' ? null : el.offsetParent; if (!p || (p === doc.body && win.getComputedStyle(p).position === 'static')) return { l: 0, t: 0, w: doc.documentElement.clientWidth, h: viewH };
  const r = p.getBoundingClientRect(); return { l: r.left + p.clientLeft, t: r.top + p.clientTop, w: p.clientWidth, h: p.clientHeight };
}
export const isLoose = (n) => ['absolute', 'fixed'].includes(win.getComputedStyle(elOf(n.id)).position);
// how far the box's left edge moves for each pixel the page gets wider
function drift(el) {
  const a = around(el).l; frame.style.width = `${frameW + 200}px`; const b = around(el).l; frame.style.width = `${frameW}px`; return Math.round(((b - a) / 200) * 1000) / 1000;
}
function spot(n) {
  const el = elOf(n.id), cs = win.getComputedStyle(el), own = (k) => st.cascaded(n, k), num = (v) => parseFloat(v) || 0, both = (a, b) => /\d/.test(own(a)) && /\d/.test(own(b));
  const autoX = own('margin-left') === 'auto' || own('margin-right') === 'auto', autoY = own('margin-top') === 'auto' || own('margin-bottom') === 'auto';
  const s = { n, el, x: num(cs.left) + (autoX ? num(cs.marginLeft) : 0), y: num(cs.top) + (autoY ? num(cs.marginTop) : 0), r: num(cs.right), b: num(cs.bottom), w: (el.offsetWidth || el.getBoundingClientRect().width) + (autoX ? 0 : num(cs.marginLeft) + num(cs.marginRight)), h: el.offsetHeight || el.getBoundingClientRect().height, W: around(el).w, H: around(el).h, autoX, autoY,
    stretchX: both('left', 'right') && !autoX && !own('width'), stretchY: both('top', 'bottom') && !autoY && !own('height'), low: !/\d/.test(own('top')) && /\d/.test(own('bottom')) };
  // hanging outside a small box, it's really placed on the page, so it goes by the page
  const box = around(el), page = doc.documentElement.clientWidth, mid = s.x + s.w / 2;
  if (!s.stretchX && box.w < page * 0.8 && (mid < 0 || mid > box.w || s.w > box.w)) Object.assign(s, { x: s.x + box.l, W: page, from: box.l, drift: drift(el) });
  return s;
}
function hold(s, side, x, w = s.w) {
  if (s.from === undefined) return st.holdTo(side, x, w, s.W);
  const c = Math.round((({ left: 0, centre: 0.5, right: 1 })[side] - s.drift) * 1000) / 10, k = Math.round((x - s.from - (c / 100) * s.W) * 2) / 2;
  return { left: c ? `calc(${c}vw ${k < 0 ? '-' : '+'} ${Math.abs(k)}px)` : `${k}px`, right: '' };
}
const store = (n) => (n.styles[state.bp] ||= {});
function write(n, map) { const s = store(n); for (const [k, v] of Object.entries(map)) if (v) s[k] = v; else if (state.bp !== 'desktop' && (delete s[k], st.cascaded(n, k))) s[k] = k.startsWith('margin') ? '0px' : 'auto'; else delete s[k]; }
export const sideNow = (n) => { const l = st.cascaded(n, 'left'), r = st.cascaded(n, 'right'), v = /([\d.]+)vw/.exec(l); if (v) return v[1] > 75 ? 'right' : 'centre'; return st.cascaded(n, 'margin-left') === 'auto' || /50%/.test(l) ? 'centre' : /\d/.test(r) && !/\d/.test(l) ? 'right' : 'left'; };
// puts something at x, held to the side it's nearest or the one chosen for it
function putX(s, x, side = s.n.stick || st.sideOf(x, s.w, s.W)) {
  if (s.stretchX) { write(s.n, { left: px(x), right: px(s.r - (x - s.x)) }); return ''; }
  write(s.n, { ...hold(s, side, x), ...(s.autoX ? { 'margin-left': '', 'margin-right': '' } : {}) });
  // without a width of its own it would be squeezed as it nears the edge
  if (!st.cascaded(s.n, 'width') && !['IMG', 'VIDEO', 'CANVAS', 'svg', 'INPUT', 'TEXTAREA', 'SELECT'].includes(s.el.tagName)) {
    const one = M.isText(s.n) && s.h < (parseFloat(win.getComputedStyle(s.el).lineHeight) || 24) * 1.9 + parseFloat(win.getComputedStyle(s.el).paddingTop) * 2;
    store(s.n).width = 'max-content'; if (!one && !st.cascaded(s.n, 'max-width')) store(s.n)['max-width'] = `${Math.ceil(s.w)}px`;
  }
  const mid = x + s.w / 2 - s.W / 2; return Math.abs(mid) < 1 ? 'Centred' : side === 'right' ? `${Math.round(s.W - x - s.w)} from the right` : side === 'left' ? `${Math.round(x)} from the left` : `${Math.round(Math.abs(mid))} ${mid < 0 ? 'left' : 'right'} of centre`;
}
function putY(s, y) {
  if (s.stretchY) write(s.n, { top: px(y), bottom: px(s.b - (y - s.y)) }); else if (s.low) store(s.n).bottom = px(s.b - (y - s.y)); else write(s.n, { top: px(y), bottom: '', ...(s.autoY ? { 'margin-top': '', 'margin-bottom': '' } : {}) });
}
export const moveBy = (n, dx, dy) => { const s = spot(n); if (dx) putX(s, s.x + dx); if (dy) putY(s, s.y + dy); };
export const moveTo = (n, x) => st.commit(() => putX(spot(n), x), `moveto:${n.id}`);
export const spotOf = (n) => spot(n);
// how something placed freely follows the page when it gets wider; choosing the same one again goes back to working it out
export const stickTo = (side) => st.commit(() => st.selected().filter(isLoose).forEach((n) => { const s = spot(n); if (n.stick === side) delete n.stick; else n.stick = side; putX(s, s.x); }));

// lines something up in the box it's in, whatever kind of box that is
export function alignTo(where) {
  const [axis, k] = { left: ['x', 0], centre: ['x', 1], right: ['x', 2], top: ['y', 0], middle: ['y', 1], bottom: ['y', 2], fill: ['f', 0] }[where], flex = ['flex-start', 'center', 'flex-end'][k];
  const picks = st.topPicks().filter((n) => !n.locked); if (!picks.length) return;
  const spots = new Map(picks.filter(isLoose).map((n) => [n, spot(n)]));
  st.commit(() => picks.forEach((n) => {
    const s = spots.get(n);
    if (s) {
      if (axis === 'f') return write(n, { top: '0px', left: '0px', right: '0px', bottom: '0px', width: '100%', height: '100%', 'max-width': '', 'max-height': '' });
      if (axis === 'x') { s.stretchX = false; delete n.stick; return putX(s, [0, (s.W - s.w) / 2, s.W - s.w][k], ['left', 'centre', 'right'][k]); }
      const o = Math.round(s.h) / 2; return write(n, k === 2 ? { bottom: '0px', top: '' } : { top: k ? `calc(50% - ${o}px)` : '0px', bottom: '', ...(s.autoY ? { 'margin-top': '', 'margin-bottom': '' } : {}) });
    }
    const p = M.parentOf(root(), n.id), host = p === root() ? doc.body : cache.get(p.id).inner, ps = win.getComputedStyle(host), el = elOf(n.id), flexy = ps.display.includes('flex'), col = flexy && ps.flexDirection.startsWith('column'), grid = ps.display.includes('grid');
    const pad = parseFloat(ps.paddingLeft) + parseFloat(ps.paddingRight), full = el.offsetWidth >= host.clientWidth - pad - 1;
    if (axis === 'f') return write(n, { width: '100%', 'max-width': '', 'align-self': '', 'justify-self': '', 'margin-left': '', 'margin-right': '' });
    const auto = (a, b) => ({ [a]: k ? 'auto' : '', [b]: k === 1 ? 'auto' : '' });
    if (axis === 'x') {
      if (M.isText(n)) write(n, { 'text-align': ['left', 'center', 'right'][k] });
      else if (full && !flexy && !grid) return;
      if (col) return write(n, { 'align-self': flex, 'margin-left': '', 'margin-right': '' });
      if (grid) return write(n, { 'justify-self': ['start', 'center', 'end'][k] });
      return write(n, { ...auto('margin-left', 'margin-right'), ...(!flexy && !st.cascaded(n, 'width') && !M.isText(n) && k ? { width: 'fit-content' } : {}) });
    }
    if (col) return write(n, auto('margin-top', 'margin-bottom'));
    if (flexy || grid) return write(n, { 'align-self': flex });
  }));
}
function freeDrag(picks, asKey) {
  const items = picks.map((n) => {
    const el = elOf(n.id), cs = win.getComputedStyle(el);
    const t = cs.translate === 'none' ? ['0', '0'] : cs.translate.split(' ');
    return { ...spot(n), tx: parseFloat(t[0]) || 0, ty: parseFloat(t[1]) || 0 };
  });
  const start = elOf(picks.at(-1).id).getBoundingClientRect(), lines = snapLines(picks), key = `move:${Date.now()}`;
  return {
    move(dx, dy, ev) {
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      if (!ev.altKey) { const s = snap(start, dx, dy, lines); dx = s.dx; dy = s.dy; drawGuides(s.g); } else drawGuides([]);
      st.commit(() => items.forEach((i) => {
        if (asKey) return st.setKey(st.activeAnim(), 'translate', state.timeline.time, `${Math.round(i.tx + dx)}px ${Math.round(i.ty + dy)}px`);
        note = putX(i, i.x + dx); putY(i, i.y + dy);
      }), key);
    },
    up() { drawGuides([]); note = ''; st.endMerge(); },
  };
}
function snapLines(picks) {
  const p = M.parentOf(root(), picks[0].id), xs = [], ys = [];
  const add = (r) => { xs.push(r.left, r.left + r.width / 2, r.right); ys.push(r.top, r.top + r.height / 2, r.bottom); };
  add((elOf(p.id)).getBoundingClientRect()); xs.push(doc.documentElement.clientWidth / 2);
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
  const pr = (el.offsetParent || doc.body).getBoundingClientRect(), loose = ['absolute', 'fixed'].includes(cs.position), at = loose ? spot(n) : null, top = parseFloat(cs.top) || 0;
  const host = (el.parentElement || doc.body), hs = win.getComputedStyle(host), innerW = host.clientWidth - parseFloat(hs.paddingLeft) - parseFloat(hs.paddingRight);
  const unit = (v, prop, base) => { const u = parseUnit(st.cascaded(n, prop))?.u; return u === '%' ? `${round((v / base) * 100, 1)}%` : u === 'vw' ? `${round((v / win.innerWidth) * 100, 1)}vw` : u === 'vh' ? `${round((v / viewH) * 100, 1)}vh` : px(v); };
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
      const m = {}; note = '';
      if (/[ew]/.test(dir)) {
        const most = loose ? at.W : innerW, inRow = !loose && hs.display.includes('flex') && hs.flexDirection.startsWith('row'), all = !inRow && !ev.altKey && (loose ? Math.abs(at.x) < 8 / zoom && Math.abs(w - most) < 10 / zoom : w > most - 10 / zoom);
        m.width = all ? '100%' : unit(w, 'width', most); if (all) note = 'Full width';
        // it may get smaller on a smaller screen, but never sticks out
        if (!recording()) { if (!loose && !inRow) m['max-width'] = '100%'; else if (st.cascaded(n, 'max-width')) m['max-width'] = 'none'; }
      }
      if (/[ns]/.test(dir)) { m.height = unit(hh, 'height', pr.height); if (!recording()) { if (st.cascaded(n, 'aspect-ratio')) m['aspect-ratio'] = 'auto'; if (parseFloat(cs.minHeight) > hh) m['min-height'] = '0'; } }
      if (loose && !recording()) {
        const x = at.x + (dir.includes('w') ? r.w - w : 0) / (ev.altKey ? 2 : 1) - (ev.altKey && !dir.includes('w') ? (w - r.w) / 2 : 0);
        if (/[ew]/.test(dir) && !at.stretchX) Object.assign(m, hold(at, n.stick || st.sideOf(x, w, at.W), x, w), at.autoX ? { 'margin-left': '', 'margin-right': '' } : {});
        if (dir.includes('n') || ev.altKey) m.top = px(top + (r.h - hh) / (ev.altKey ? 2 : 1));
      }
      st.setStyles(m, `resize:${n.id}`);
    },
    up: () => { note = ''; st.endMerge(); },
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
  const name = picks.length > 1 ? `${picks.length} elements` : picks[0].name, words = h('span', {}, name), ghost = h('div', { class: 'ghost' }, icon(M.TYPES[picks[0].type].icon, 14), words);
  const from = picks.map((n) => elOf(n.id).getBoundingClientRect()), home = M.parentOf(root(), picks[0].id); let side = '', grab = null;
  // dragged sideways without leaving its place, it lines up left, centre or right instead
  const sideways = (dx, x) => {
    if (!target || target.free || target.parent !== home || home === root() || picks.some((n) => !home.children.includes(n)) || Math.abs(dx) < 24) return '';
    const i = home.children.indexOf(picks[0]), last = home.children.indexOf(picks.at(-1)); if (target.index < i || target.index > last + 1) return '';
    const cs = win.getComputedStyle(cache.get(home.id).inner); if (!(cs.display === 'block' || (cs.display.includes('flex') && cs.flexDirection.startsWith('column')))) return '';
    const l = target.box.left + parseFloat(cs.paddingLeft), w = target.box.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); if (from[0].width >= w - 1 && !M.isText(picks[0])) return '';
    const k = Math.max(0, Math.min(2, Math.floor(((x - l) / w) * 3))); drawGuides([['v', l + (w * k) / 2]]); return ['left', 'centre', 'right'][k];
  };
  document.body.append(ghost);
  picks.forEach((n) => { const e = elOf(n.id); e.style.opacity = '.35'; });
  let target = null;
  return {
    move(dx, dy, ev) {
      Object.assign(ghost.style, { left: `${ev.clientX + 12}px`, top: `${ev.clientY + 12}px` });
      edgeScroll(ev);
      const at = toFrame(ev); grab ||= { x: at.x - dx, y: at.y - dy };
      target = inFrame(ev) ? (({ x, y }) => dropAt(x, y, { section: picks.every(isSection), exclude: picks }))(dropFrame(ev)) : null;
      drawGuides([]); side = sideways(dx, at.x); words.textContent = side ? `Line up ${side}` : name;
      showDrop(side ? null : target);
    },
    up() {
      ghost.remove(); showDrop(null); drawGuides([]);
      picks.forEach((n) => { elOf(n.id).style.opacity = ''; });
      if (!target) return;
      if (side) return alignTo(side);
      // it lands where it's held, not with its corner under the mouse
      if (target.free) { st.commit(() => picks.forEach((n, i) => { const r = from[i]; st.floatIn(n, target.free.x - (grab.x - r.left), target.free.y - (grab.y - r.top), r.width, target.box.width); if (!n.styles.desktop.width && !M.isText(n)) n.styles.desktop.width = `${Math.ceil(r.width)}px`; }), 'drop-free'); }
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
      if (inFrame(ev)) { edgeScroll(ev); const p = dropFrame(ev); target = dropAt(p.x, p.y, { section: isSection(ghost.node) }); } else target = null;
      showDrop(target);
    },
    async up() {
      showDrop(null);
      if (!ghost) { const fresh = make(); if (ready) await ready(fresh); const n = st.insertSmart(fresh); setTimeout(() => reveal(n.id), 60); return; }
      ghost.remove();
      if (!target) return;
      if (ready) await ready(ghost.node);
      if (target.free) st.floatIn(ghost.node, target.free.x, target.free.y, parseUnit(ghost.node.styles.desktop.width)?.u === 'px' ? parseFloat(ghost.node.styles.desktop.width) : 0, target.box.width);
      if (target.parent === root() && !isSection(ghost.node) && win.getComputedStyle(doc.body).display === 'block' && !/fixed|absolute/.test(ghost.node.styles.desktop.position || '') && ghost.node.name !== 'Divider') {
        const n = ghost.node; ghost.node = M.N('section', 'Section', 'display:flex;flex-direction:column;gap:32px;padding:96px 6vw', { children: [n] });
      }
      st.insert(ghost.node, target.parent, target.index);
    },
  });
}
export function dropPoint(ev) { if (!inFrame(ev)) return null; const p = dropFrame(ev); const n = nodeAt(p.x, p.y); return { over: n, target: dropAt(p.x, p.y, {}) }; }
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
  const first = st.lead();
  if (!first) return;
  const [curNode, cur] = first;
  M.walk(root(), (n) => {
    for (const a of n.anims || []) {
      if (a !== cur && !t.more.includes(a.id) && (a.trigger !== cur.trigger || !['load', 'view'].includes(a.trigger) || n === curNode)) continue;
      for (const [who, later] of targets(n, a)) for (const [prop, keys] of tracksOf(a)) {
        const el = elOf(who.id); if (!el) continue;
        try {
          const jsProp = prop.startsWith('--') ? prop : prop.replace(/-(\w)/g, (_, c) => c.toUpperCase());
          const an = el.animate(keys.map((k) => ({ offset: Math.min(1, k.t / a.duration), [jsProp]: k.v, easing: ease(k.e || a.ease) })), { duration: a.duration, delay: st.startOf(a) - st.startOf(cur) + later, fill: 'both' });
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
