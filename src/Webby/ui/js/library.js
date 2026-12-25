import { h, icon, clone } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import * as C from './components.js';
import { call } from './host.js';
import { insertDrag, reveal } from './canvas.js';
import { dialog, confirmBox, iconBtn, menu, toast } from './controls.js';
const { state } = st;

let items = null;
const changed = new Set();
export const onLibrary = (fn) => changed.add(fn);
const set = (list) => { items = list; changed.forEach((f) => f()); };
export const loadLibrary = async () => set(await call('library.list').catch(() => []));

const rulesFor = (css, names, frames) => {
  const s = new CSSStyleSheet(); try { s.replaceSync(css); } catch { return ''; }
  const hit = (sel) => [...sel.matchAll(/\.([\w-]+)/g)].some((m) => names.has(m[1]));
  const go = (list) => [...list].map((r) => (r.selectorText ? (hit(r.selectorText) ? r.cssText : '') : r.type === CSSRule.KEYFRAMES_RULE ? (frames(r.name) ? r.cssText : '') : r.media ? ((x) => (x ? `@media ${r.media.mediaText} {\n${x}\n}` : ''))(go(r.cssRules)) : '')).filter(Boolean).join('\n');
  return go(s.cssRules);
};

export function pack(node, project, page, assets = state.assets) {
  const n = C.plain(node), ids = new Set(), names = new Set(), mark = `c${Date.now().toString(36)}-`;
  M.walk(n, (x) => { ids.add(x.id); (x.classes || []).forEach((c) => names.add(c)); });
  M.walk(n, (x) => {
    const to = x.attrs?.href || '';
    if (to.startsWith('page:') || (to.startsWith('el:') && !ids.has(to.slice(3)))) x.attrs.href = '#';
    if (x.actions) x.actions = x.actions.filter((a) => !a.target || ids.has(a.target));
    delete x.tr;
  });
  let css = rulesFor(`${project.css}\n${page.css}`, names, (k) => JSON.stringify(n).includes(k));
  // class names from one page could mean something else on another
  if (css) {
    css = css.replace(/\.([\w-]+)/g, (m, c) => (names.has(c) ? `.${mark}${c}` : m));
    M.walk(n, (x) => { if (x.classes) x.classes = x.classes.map((c) => mark + c); });
  }
  const text = JSON.stringify(n) + css, fonts = project.fonts.filter((f) => text.includes(f.family));
  const lives = new Set(); M.walk(n, (x) => { if (x.live) lives.add(`live/${x.live.dir}`); });
  const files = new Set([...text.matchAll(/assets\/[^"'()\\]+/g)].map((m) => m[0]).concat(fonts.map((f) => f.file)).filter((f) => assets.some((a) => a.path === f)));
  [...files].forEach((f) => { const dir = /^assets\/models\/.+\//.exec(f)?.[0]; if (dir) assets.forEach((a) => a.path.startsWith(dir) && files.add(a.path)); });
  return { item: { node: n, css, fonts }, files: [...files, ...lives] };
}

export function saveToLibrary() {
  const n = st.primary(), i = h('input', { class: 'in', value: n.name, maxlength: 80 });
  dialog('Save to my library', h('label', { class: 'field' }, 'Name', i, h('small', {}, 'It stays on this PC with its pictures and fonts. Find it in Insert, in every project.')), [['Cancel', () => {}], ['Save', async () => {
    const p = pack(n, state.project, st.page());
    try { set(await call('library.save', { name: i.value.trim() || n.name, ...p })); toast('Saved to My components.'); } catch (e) { toast(e.message, true); return false; }
  }, 'primary']]); i.select();
}

const bringIn = async (item, node) => unpack(item, node, await call('library.use', { id: item.id }));
export function unpack(item, node, { map, assets }) {
  const swap = (t) => Object.entries(map).reduce((s, [a, b]) => s.replaceAll(a, b), t);
  state.assets = assets; st.emit('assets');
  Object.assign(node, JSON.parse(swap(JSON.stringify(node))));
  M.walk(node, (x) => { const to = x.live && map[`live/${x.live.dir}`]; if (to) x.live = { ...x.live, dir: to.slice(5) }; });
  const pr = state.project, css = swap(item.css || ''), fonts = JSON.parse(swap(JSON.stringify(item.fonts || []))).filter((f) => !pr.fonts.some((x) => x.family === f.family && x.weight === f.weight && x.style === f.style));
  if (fonts.length || (css && !pr.css.includes(css))) st.commit(() => { pr.fonts.push(...fonts); if (css && !pr.css.includes(css)) pr.css = `${pr.css}\n${css}`.trim(); });
}

export function libraryList(match) {
  if (!items) { loadLibrary(); return []; }
  const list = items.filter((x) => match(x.name));
  if (!list.length) return items.length ? [] : [h('p', { class: 'hint pad' }, 'Right-click anything on your page and choose Save to my library to use it again in any project.')];
  const more = (x) => (e) => menu(e.currentTarget, [['Rename', () => { const i = h('input', { class: 'in', value: x.name, maxlength: 80 }); dialog('Rename component', h('label', { class: 'field' }, 'Name', i), [['Cancel', () => {}], ['Rename', async () => { set(await call('library.rename', { id: x.id, name: i.value.trim() || x.name })); }, 'primary']]); i.select(); }],
    ['Delete', async () => { if (await confirmBox('Delete component', `“${x.name}” leaves your library and moves to the Recycle Bin. Copies already on your pages stay.`, 'Delete', true)) set(await call('library.remove', { id: x.id })); }, { danger: true }]]);
  const add = (x) => async () => { const n = clone(x.node); await bringIn(x, n); const m = st.insertSmart(n); setTimeout(() => reveal(m.id), 60); };
  return [h('h3', {}, 'My components'), h('div', { class: 'blist' }, list.map((x) => h('div', { class: 'blk' },
    h('button', { title: `Drag ${x.name} onto the page, or click to add it`, onpointerdown: (e) => { if (e.button === 0) insertDrag(e, x.name, 'component', () => clone(x.node), (n) => bringIn(x, n)); }, onkeydown: (e) => { if (e.key === 'Enter') add(x)(); } }, icon('component', 16), h('span', { class: 'grow' }, x.name)),
    iconBtn('ellipsis', `More for ${x.name}`, more(x), { size: 14 }))))];
}
