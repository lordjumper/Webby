import { S, uid, slug, clone } from './util.js';

// leaf: no child elements
export const TYPES = {
  page: { label: 'Page', icon: 'file', tag: 'body' },
  section: { label: 'Section', icon: 'rows-3', tag: 'section' },
  box: { label: 'Box', icon: 'square', tag: 'div' },
  text: { label: 'Text', icon: 'type', tag: 'p', leaf: true, text: true },
  heading: { label: 'Heading', icon: 'heading', tag: 'h2', leaf: true, text: true },
  button: { label: 'Button', icon: 'mouse-pointer-click', tag: 'a', leaf: true, text: true },
  image: { label: 'Image', icon: 'image', tag: 'img', leaf: true },
  video: { label: 'Video', icon: 'clapperboard', tag: 'video', leaf: true },
  svg: { label: 'SVG', icon: 'pen-tool', tag: 'div', leaf: true },
  embed: { label: 'Code', icon: 'code', tag: 'div', leaf: true },
  iframe: { label: 'Embed', icon: 'app-window', tag: 'iframe', leaf: true, raw: false },
  live: { label: 'Live page', icon: 'app-window', tag: 'iframe', leaf: true, raw: false },
  frames: { label: 'Frame animation', icon: 'film', tag: 'div', leaf: true },
  model: { label: '3D', icon: 'box', tag: 'div', leaf: true, raw: false },
  lottie: { label: 'Lottie', icon: 'sparkles', tag: 'div', leaf: true, raw: false },
  form: { label: 'Form', icon: 'text-cursor-input', tag: 'form' },
  input: { label: 'Field', icon: 'text-cursor-input', tag: 'input', leaf: true },
};
export const isContainer = (n) => !TYPES[n.type]?.leaf;
export const isText = (n) => !!TYPES[n.type]?.text;
export const isFree = (n) => !!n.free;

export function N(type, name, css = '', extra = {}) {
  const { tablet, mobile, hover, focus, children, attrs, ...rest } = extra;
  const styles = { desktop: S(css) };
  if (hover) styles['desktop:hover'] = S(hover);
  if (focus) styles['desktop:focus'] = S(focus);
  if (tablet) styles.tablet = S(tablet);
  if (mobile) styles.mobile = S(mobile);
  const n = { id: uid(), type, name, cls: '', attrs: attrs || {}, styles, fx: {}, ...rest };
  if (!TYPES[type].leaf) n.children = children || [];
  return n;
}

export function walk(node, fn, parent = null) {
  if (fn(node, parent) === false) return;
  (node.children || []).slice().forEach((c) => walk(c, fn, node));
}
export function find(root, id) { let r = null; walk(root, (n) => { if (n.id === id) r = n; return !r; }); return r; }
export function parentOf(root, id) { let r = null; walk(root, (n, p) => { if (n.id === id) r = p; return !r; }); return r; }
export function pathTo(root, id) {
  const go = (n) => { if (n.id === id) return [n]; for (const c of n.children || []) { const p = go(c); if (p) return [n, ...p]; } return null; };
  return go(root) || [];
}
// is this left out of the canvas while that screen is showing? Something on the screen brings the boxes around it along
export function offScreen(page, node, screen) {
  if (!screen || !node.screens?.length) return false;
  const real = new Set((page.screens || []).map((s) => s.id)), mine = node.screens.filter((s) => real.has(s));
  if (!mine.length || mine.includes(screen)) return false;
  let inside = false; walk(node, (n) => { if (n.screens?.includes(screen)) inside = true; return !inside; });
  return !inside;
}
// what shows and what hides when the site goes to a screen. Things on no screen are left as they are
export function screenParts(page, screen) {
  const real = new Set((page.screens || []).map((s) => s.id)), show = [], hide = [];
  if (real.has(screen)) walk(page.root, (n) => { if (n !== page.root && !n.hidden && n.screens?.some((s) => real.has(s))) (offScreen(page, n, screen) ? hide : show).push(n); });
  return { show, hide };
}
export const contains = (node, id) => !!find(node, id);

export function classNames(project) { const s = new Set(); project.pages.forEach((p) => walk(p.root, (n) => { s.add(n.cls); })); return s; }

export function adopt(project, node, { keepIds = false, ids = {} } = {}) {
  const used = classNames(project).add('js'); // the page itself gets class js
  walk(node, (n) => {
    if (!keepIds) { const id = uid(); ids[n.id] = id; n.id = id; }
    const base = slug(n.cls ? n.cls.replace(/-\d+$/, '') : n.name) || n.type;
    const root = /^\d/.test(base) ? `e-${base}` : base;
    let c = root;
    for (let i = 2; used.has(c); i++) c = `${root}-${i}`;
    used.add(c); n.cls = c;
  });
  walk(node, (n) => {
    (n.actions || []).forEach((a) => { if (ids[a.target]) a.target = ids[a.target]; });
    const h = n.attrs.href; if (h?.startsWith('el:') && ids[h.slice(3)]) n.attrs.href = `el:${ids[h.slice(3)]}`;
  });
  return node;
}
export const copyNode = (n) => clone(n);

export const DEFAULT_THEME = {
  colors: [
    { key: 'bg', name: 'Background', value: '#ffffff' }, { key: 'surface', name: 'Surface', value: '#f4f5f6' }, { key: 'ink', name: 'Text', value: '#15171a' },
    { key: 'muted', name: 'Muted text', value: '#646a73' }, { key: 'line', name: 'Lines', value: '#e2e4e8' }, { key: 'accent', name: 'Accent', value: '#1f6f5c' }, { key: 'on-accent', name: 'On accent', value: '#ffffff' },
  ],
  fonts: { head: 'Instrument Sans', body: 'Instrument Sans' },
};
export function newPage(project, name, sections = []) {
  const root = N('page', name, '', { children: sections });
  root.cls = '';
  const page = { id: uid(), name, slug: slug(name) || 'page', title: '', desc: '', head: '', css: '', js: '', root };
  project.pages.push(page);
  root.cls = `page-${page.slug}`;
  sections.forEach((s, i) => { root.children.splice(i, 1); adopt(project, s, { keepIds: true }); root.children.splice(i, 0, s); });
  return page;
}
export function newProject(name, theme = DEFAULT_THEME) {
  return { version: 1, name, lang: 'en', url: '', favicon: '', fps: 30, smooth: false, transitions: false, theme: clone(theme), fonts: [], pages: [], css: '', js: '', head: '', blocks: [], external: [], libs: {} };
}
