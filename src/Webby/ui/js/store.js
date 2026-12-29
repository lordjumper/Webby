import { clone, debounce, uid, expand, fnGet, fnSet } from './util.js';
import { find, parentOf, walk, adopt, copyNode, isContainer, isFree, contains, offScreen, pathTo, N } from './model.js';
import { call, useProject } from './host.js';
import { sync } from './components.js';

export const state = {
  project: null, path: '', assets: [], pageId: '', sel: [], bp: 'desktop', st: '',
  timeline: { open: false, animId: null, time: 0, playing: false, rec: false, keys: [], more: [], view: 'keys', prop: null, zoom: 1, from: 0 },
  look: '', lang: '', screen: '',
  clipboard: null, keyClip: null, styleClip: null,
};
const subs = {};
export const on = (ev, fn) => { (subs[ev] ||= []).push(fn); };
export const emit = (ev, d) => (subs[ev] || []).forEach((f) => f(d));

export const page = () => state.project.pages.find((p) => p.id === state.pageId) || state.project.pages[0];
export const root = () => page().root;
// the screen the canvas is showing, or '' for everything
const firstScreen = (p) => p?.screens?.[0]?.id || '';
export const screen = () => (state.screen && page().screens?.some((s) => s.id === state.screen) ? state.screen : '');
export const byId = (id) => find(root(), id);
export const selected = () => { const l = state.sel.map(byId).filter(Boolean); return l.length ? l : [root()]; };
export const primary = () => selected().at(-1);

export function select(ids, { add } = {}) {
  ids = [].concat(ids || []).filter((i) => i && i !== root().id);
  const nextSel = add ? (state.sel.includes(ids[0]) ? state.sel.filter((i) => i !== ids[0]) : [...state.sel, ...ids]) : ids;
  if (nextSel.join() === state.sel.join()) return;
  state.sel = nextSel;
  state.st = '';
  const n = primary();
  if (!(n.anims || []).some((a) => a.id === state.timeline.animId)) { state.timeline.animId = n.anims?.[0]?.id || null; state.timeline.keys = []; }
  emit('sel');
}

let undo = [], redo = [], lastKey = '', lastAt = 0;
const snap = () => ({ json: JSON.stringify(state.project), pageId: state.pageId, sel: [...state.sel] });
// changes with the same key within 1s become one undo step
export function commit(fn, key = '') {
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 1000) { undo.push(snap()); if (undo.length > 150) undo.shift(); }
  lastKey = key; lastAt = now; redo = [];
  const r = fn();
  sync(state.project, state.pageId);
  changed();
  return r;
}
export const endMerge = () => { lastKey = ''; };
function changed() { emit('doc'); save(); }
function travel(from, to) {
  const s = from.pop();
  if (!s) return;
  to.push(snap());
  state.project = JSON.parse(s.json); state.pageId = s.pageId;
  state.sel = s.sel.filter((i) => byId(i)); lastKey = '';
  emit('page'); emit('sel'); changed();
}
export const doUndo = () => travel(undo, redo);
export const doRedo = () => travel(redo, undo);
export const canUndo = () => undo.length > 0;
export const canRedo = () => redo.length > 0;

export let saveState = 'saved';
const setSave = (s) => { saveState = s; emit('save'); };
let writing = Promise.resolve();
export function saveNow() {
  save_.cancel();
  if (!state.project || !state.path) return Promise.resolve();
  const json = JSON.stringify(state.project, null, 1), path = state.path;
  setSave('saving');
  writing = writing.catch(() => {}).then(() => call('project.save', { json, path })).then(() => setSave(save_.pending() ? 'dirty' : 'saved'), (e) => { setSave('error'); emit('toast', `Couldn't save: ${e.message}`); throw e; });
  return writing;
}
const save_ = debounce(() => saveNow().catch(() => {}), 700);
const save = () => { setSave('dirty'); save_(); };

const sorted = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
// what a tab keeps while another project is showing
export const stash = () => ({ json: sorted(state.project), undo, redo, pageId: state.pageId, sel: [...state.sel], bp: state.bp, look: state.look, lang: state.lang, screen: state.screen });
export function load(res, was) {
  useProject(res.path);
  const back = was && was.json === sorted(res.project) ? was : null;
  undo = back?.undo || []; redo = back?.redo || []; lastKey = '';
  Object.assign(state, { project: res.project, path: res.path, assets: res.assets, pageId: res.project.pages[0].id, sel: [], bp: 'desktop', st: '', look: '', lang: '', screen: firstScreen(res.project.pages[0]) });
  Object.assign(state.timeline, { open: false, animId: null, time: 0, playing: false, rec: false, keys: [], more: [], prop: null, zoom: 1, from: 0 });
  if (back) { state.pageId = back.pageId; Object.assign(state, { bp: back.bp, look: back.look, lang: back.lang, screen: back.screen || '' }); state.sel = back.sel.filter((i) => byId(i)); }
  saveState = 'saved';
  emit('open'); emit('page'); emit('doc'); emit('sel'); emit('save');
}

export const styleKey = () => state.bp + (state.st ? `:${state.st}` : '');
export const ownStyle = (n, prop) => n.styles[styleKey()]?.[prop] ?? '';
export function cascaded(n, prop) {
  const chain = { desktop: ['desktop'], tablet: ['tablet', 'desktop'], mobile: ['mobile', 'tablet', 'desktop'] }[state.bp];
  if (state.st) for (const b of chain) { const v = n.styles[`${b}:${state.st}`]?.[prop]; if (v) return v; }
  for (const b of chain) { const v = n.styles[b]?.[prop]; if (v) return v; }
  return '';
}
function put(n, prop, value) {
  const k = styleKey();
  for (const [p, v] of Object.entries(value === '' || value == null ? { [prop]: '' } : expand(prop, String(value)))) {
    if (v === '') { if (n.styles[k]) delete n.styles[k][p]; } else (n.styles[k] ||= {})[p] = v;
  }
  if (n.styles[k] && !Object.keys(n.styles[k]).length && k !== 'desktop') delete n.styles[k];
}
export const activeAnim = (n = primary()) => (n.anims || []).find((a) => a.id === state.timeline.animId) || null;
// the animations open in the timeline, in page order. The first pinned one leads when what's selected has none
export function openAnims() {
  const t = state.timeline, on = activeAnim(), out = []; if (!on && !t.more.length) return out;
  walk(root(), (n) => { for (const a of n.anims || []) if (a === on || t.more.includes(a.id)) out.push([n, a]); });
  return out;
}
export const lead = () => { const l = openAnims(), on = activeAnim(); return l.find(([, a]) => a === on) || l[0] || null; };
export const startOf = (a) => (a.trigger === 'scroll' ? 0 : a.delay || 0);
export const NOT_ANIMATED = /^(display|position|flex-|grid-|justify-|align-|overflow|font-family|text-align|z-index|object-|cursor|background-image|mix-blend|white-space|text-transform|gap)/;

export function setStyles(map, key) {
  const n0 = primary(), t = state.timeline;
  commit(() => {
    if (t.open && t.rec && activeAnim(n0)) {
      for (const [p, v] of Object.entries(map)) if (v !== '' && !NOT_ANIMATED.test(p)) setKey(activeAnim(n0), p, t.time, v); else selected().forEach((n) => put(n, p, v));
    } else selected().forEach((n) => Object.entries(map).forEach(([p, v]) => put(n, p, v)));
  }, key || `style:${Object.keys(map)[0]}:${state.sel}`);
}
export const setStyle = (p, v) => setStyles({ [p]: v });
export const styleFn = (prop, name, arg) => setStyle(prop, fnSet(cascaded(primary(), prop), name, arg));
export const readFn = (prop, name) => fnGet(cascaded(primary(), prop), name);

export const edit = (fn, key) => commit(() => selected().forEach(fn), key ? `${key}:${state.sel}` : '');
export const setFx = (name, value, key) => edit((n) => { if (value) n.fx[name] = value; else delete n.fx[name]; }, key && `fx:${name}:${key}`);

export function setKey(anim, prop, t, v, e) {
  const list = (anim.tracks[prop] ||= []);
  t = Math.round(Math.min(Math.max(0, t), anim.duration));
  const k = list.find((x) => Math.abs(x.t - t) < 2);
  if (k) { k.v = v; if (e) k.e = e; } else { list.push({ t, v, ...(e ? { e } : {}) }); list.sort((a, b) => a.t - b.t); }
}
// two animations on one thing can't share a name
export function freeName(n, name) { let k = name, i = 1; while ((n.anims || []).some((a) => a.name === k)) k = `${name} ${++i}`; return k; }
export function addAnim(preset = {}) {
  const n = primary();
  const a = { id: uid(), name: `Animation ${(n.anims?.length || 0) + 1}`, trigger: n === root() ? 'load' : 'view', duration: 1000, delay: 0, loop: 1, direction: 'normal', ease: 'expo', tracks: {}, ...clone(preset) };
  a.id = uid(); a.name = freeName(n, a.name);
  commit(() => { (n.anims ||= []).push(a); });
  Object.assign(state.timeline, { open: true, animId: a.id, time: 0, keys: [] });
  emit('timeline'); emit('sel');
  return a;
}

// something new belongs to the screen it was added on, unless the box it is in already does
function land(node, parent) {
  const now = screen(); if (!now) return;
  if (pathTo(root(), parent.id).some((p) => p.screens?.length)) delete node.screens; else node.screens = [now];
}
export function insert(node, parent, index, { selectIt = true } = {}) {
  return commit(() => {
    adopt(state.project, node);
    parent.children.splice(index ?? parent.children.length, 0, node); land(node, parent);
    if (selectIt) { state.sel = [node.id]; state.st = ''; queueMicrotask(() => emit('sel')); }
    return node;
  });
}
export function insertSmart(node) {
  const r = root(), sec = node.type === 'section';
  let ref = state.sel.length ? primary() : null;
  if (sec) {
    let top = ref; while (top && parentOf(r, top.id) !== r) top = parentOf(r, top.id);
    let i = top ? r.children.indexOf(top) + 1 : r.children.length;
    if (!top && r.children.at(-1)?.tag === 'footer') i--;
    return insert(node, r, i);
  }
  if (!ref) {
    const last = r.children.filter((c) => c.tag !== 'footer').at(-1);
    if (last && isContainer(last)) ref = last;
    else { const s = N('section', 'Section', 'display:flex;flex-direction:column;gap:32px;padding:120px 6vw'); insert(s, r); ref = s; }
  }
  if (isContainer(ref)) { if (isFree(ref)) floatIn(node, 40, 40); return insert(node, ref); }
  const p = parentOf(r, ref.id);
  if (isFree(p)) floatIn(node, 40, 40);
  return insert(node, p, p.children.indexOf(ref) + 1);
}
// Something placed freely belongs to the left, the centre or the right of its box, so it stays put when the page gets wider.
// x: its left edge, w: its width, W: the width of the box
export function sideOf(x, w, W) { const mid = (x + w / 2) / W; return !(W > 0) || !(w > 0) ? 'left' : w > W * 0.6 || (mid > 0.36 && mid < 0.64) ? 'centre' : mid >= 0.64 ? 'right' : 'left'; }
const half = (v) => Math.round(v * 2) / 2;
export function holdTo(side, x, w, W) {
  if (side === 'right') return { left: '', right: `${half(W - x - w)}px` };
  if (side === 'left') return { left: `${half(x)}px`, right: '' };
  const o = half(x - W / 2); return { left: o ? `calc(50% ${o < 0 ? '-' : '+'} ${Math.abs(o)}px)` : '50%', right: '' };
}
export function floatIn(node, x, y, w, W) {
  const d = node.styles.desktop, m = holdTo(sideOf(x, w, W), x, w, W);
  delete d.left; delete d.right; Object.assign(d, { position: 'absolute', top: `${Math.round(y)}px` }, m.left ? { left: m.left } : { right: m.right });
  if (d.width === '100%') d.width = '420px';
}
export const unfloat = (node) => { delete node.stick; ['position', 'left', 'top', 'right', 'bottom'].forEach((k) => delete node.styles.desktop[k]); };

export function topPicks() {
  const out = [];
  walk(root(), (n) => { if (state.sel.includes(n.id)) { out.push(n); return false; } });
  return out;
}
export function moveNodes(ids, parentId, index) {
  const r = root(), target = find(r, parentId);
  if (!target || !isContainer(target) || ids.some((i) => contains(find(r, i), parentId))) return;
  commit(() => {
    const anchor = target.children[index] && !ids.includes(target.children[index].id) ? target.children[index] : target.children.slice(index).find((c) => !ids.includes(c.id));
    const nodes = ids.map((i) => { const p = parentOf(r, i); return p.children.splice(p.children.findIndex((c) => c.id === i), 1)[0]; });
    target.children.splice(anchor ? target.children.indexOf(anchor) : target.children.length, 0, ...nodes);
  });
}
export function remove(moving) {
  const picks = topPicks().filter((n) => !n.locked);
  if (!picks.length) return; const ids = []; picks.forEach((p) => walk(p, (n) => { ids.push(n.id); }));
  commit(() => { picks.forEach((n) => { const p = parentOf(root(), n.id); p.children.splice(p.children.indexOf(n), 1); }); state.sel = []; });
  emit('sel'); if (moving !== true) emit('removed', { ids, name: picks.length > 1 ? `${picks.length} elements` : picks[0].name });
}
export function selectAll() {
  const p = state.sel.length ? parentOf(root(), state.sel[0]) || root() : root();
  state.sel = p.children.filter((c) => !c.hidden && !c.locked && !offScreen(page(), c, screen())).map((c) => c.id); state.st = ''; emit('sel');
}
export function duplicate() {
  const picks = topPicks();
  if (!picks.length) return;
  commit(() => {
    state.sel = picks.map((n) => {
      const p = parentOf(root(), n.id), c = copyNode(n);
      adopt(state.project, c);
      if (isFree(p)) for (const k of ['left', 'right', 'top']) { const v = c.styles.desktop[k] || '', by = k === 'right' ? -20 : 20; if (/^-?[\d.]+px$/.test(v)) c.styles.desktop[k] = `${parseFloat(v) + by}px`; else if (/^(50%|calc\((50%|[\d.]+vw) [+-] [\d.]+px\))$/.test(v)) { const m = /([+-]) ([\d.]+)px/.exec(v), o = (m ? parseFloat(m[1] + m[2]) : 0) + by; c.styles.desktop[k] = `calc(${/[\d.]+(%|vw)/.exec(v)[0]} ${o < 0 ? '-' : '+'} ${Math.abs(o)}px)`; } }
      p.children.splice(p.children.indexOf(n) + 1, 0, c);
      return c.id;
    });
  });
  emit('sel');
}
export function copy() { const p = topPicks(); if (p.length) { state.clipboard = clone(p); state.keyClip = null; state.clipFrom = state.path; state.clipPack = null; } }
export function paste() {
  if (!state.clipboard) return;
  const nodes = clone(state.clipboard);
  commit(() => {
    const ref = state.sel.length ? primary() : null, r = root();
    let parent = r, index = r.children.length;
    if (ref) { const p = parentOf(r, ref.id); if (p) { parent = p; index = p.children.indexOf(ref) + 1; } }
    if (ref && isContainer(ref) && !ref.children.length) { parent = ref; index = 0; }
    if (nodes[0].type === 'section') { while (parent !== r) { const p = parentOf(r, parent.id); index = p.children.indexOf(parent) + 1; parent = p; } }
    nodes.forEach((n, i) => { adopt(state.project, n); parent.children.splice(index + i, 0, n); land(n, parent); });
    state.sel = nodes.map((n) => n.id);
  });
  emit('sel');
}
export const copyStyle = () => { const n = primary(); state.styleClip = clone({ styles: n.styles, css: n.css }); };
export const pasteStyle = () => { if (state.styleClip) edit((n) => { n.styles = clone(state.styleClip.styles); n.css = state.styleClip.css; }); };
export function group() {
  const picks = topPicks();
  if (!picks.length) return;
  commit(() => {
    const p = parentOf(root(), picks[0].id), i = p.children.indexOf(picks[0]);
    const g = N('box', 'Group', isFree(p) ? 'position:absolute;inset:0' : 'display:flex;flex-direction:column;gap:16px');
    if (isFree(p)) g.free = true;
    const on = picks[0].screens; if (on && picks.every((n) => String(n.screens) === String(on))) { g.screens = on; picks.forEach((n) => { delete n.screens; }); }
    adopt(state.project, g);
    picks.forEach((n) => { const q = parentOf(root(), n.id); q.children.splice(q.children.indexOf(n), 1); });
    g.children = picks; p.children.splice(Math.min(i, p.children.length), 0, g); state.sel = [g.id];
  });
  emit('sel');
}
export function ungroup() {
  const n = primary();
  if (n === root() || !n.children?.length) return;
  commit(() => { const p = parentOf(root(), n.id); n.children.forEach((c) => { if (n.screens && !c.screens) c.screens = [...n.screens]; }); p.children.splice(p.children.indexOf(n), 1, ...n.children); state.sel = n.children.map((c) => c.id); });
  emit('sel');
}
export function arrange(where) {
  const n = primary(), p = parentOf(root(), n.id);
  if (!p) return;
  commit(() => {
    const i = p.children.indexOf(n); p.children.splice(i, 1);
    p.children.splice({ front: p.children.length, back: 0, up: Math.min(i + 1, p.children.length), down: Math.max(0, i - 1) }[where], 0, n);
  });
}
export function setScreen(id) { if (state.screen === id) return; state.screen = id; emit('screen'); }
export function goPage(id) { if (id !== state.pageId) state.screen = firstScreen(state.project.pages.find((p) => p.id === id)); state.pageId = id; state.sel = []; state.st = ''; Object.assign(state.timeline, { animId: null, time: 0, playing: false }); emit('page'); emit('doc'); emit('sel'); }
export function setLook(look) { state.look = look; emit('doc'); }
export function setLang(lang) { state.lang = lang; emit('doc'); emit('sel'); }
export function replace(project) {
  commit(() => { state.project = project; if (!project.pages.some((p) => p.id === state.pageId)) state.pageId = project.pages[0].id; state.sel = []; state.lang = ''; state.look = ''; });
  emit('page'); emit('doc'); emit('sel');
}
export function setBp(bp) { state.bp = bp; emit('view'); emit('sel'); }
export function setSt(st) { state.st = st; emit('view'); emit('sel'); }
