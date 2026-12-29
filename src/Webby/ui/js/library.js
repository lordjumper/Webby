import { h, icon, clone } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import * as C from './components.js';
import { call } from './host.js';
import { insertDrag, reveal } from './canvas.js';
import { picture } from './board.js';
import { dialog, confirmBox, iconBtn, menu, toast } from './controls.js';
import { kindOf, makePack, installPack, readStarter } from './packs.js';
import { within } from './logic-own.js';
const { state } = st;

let items = null;
const changed = new Set();
export const onLibrary = (fn) => changed.add(fn);
const set = (list) => { items = list; changed.forEach((f) => f()); };
export const loadLibrary = async () => set(await call('library.list').catch(() => []));
export const savedSteps = () => (items || []).filter((x) => x.kind === 'step'), savedStarters = () => (items || []).filter((x) => x.kind === 'starter');
export async function install(files, args) { if (!items) await loadLibrary(); await installPack(items, (list, folder) => { shut.delete(`m:${folder}`); set(list); toast(`${folder} is in your library.`, state.project ? ['Show', () => st.emit('library')] : undefined); }, files, args); }
export async function pack_(folder) { if (!items) await loadLibrary(); makePack(items, folder); }
// every file of the project that some text mentions. A 3D model brings the ones beside it
function filesIn(text, assets, extra = []) {
  const files = new Set([...text.matchAll(/assets\/[^"'()\\]+/g)].map((m) => m[0]).concat(extra).filter((f) => assets.some((a) => a.path === f)));
  [...files].forEach((f) => { const dir = /^assets\/models\/.+\//.exec(f)?.[0]; if (dir) assets.forEach((a) => a.path.startsWith(dir) && files.add(a.path)); });
  return [...files];
}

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
  return { item: { node: n, css, fonts }, files: [...filesIn(text, assets, fonts.map((f) => f.file)), ...lives] };
}

const folders = () => [...new Set((items || []).map((x) => x.group || '').filter(Boolean))].sort((a, b) => a.localeCompare(b));
const folderField = (value = '') => { const id = 'lib-folders', i = h('input', { class: 'in', value, placeholder: 'None', maxlength: 60 }); i.setAttribute('list', id); return [i, h('datalist', { id }, folders().map((f) => h('option', { value: f })))]; };
let lastFolder = '';
export async function saveToLibrary() {
  if (!items) await loadLibrary();
  const n = st.primary(), i = h('input', { class: 'in', value: n.name, maxlength: 80 }), [folder, list] = folderField(lastFolder);
  dialog('Save to my library', [h('label', { class: 'field' }, 'Name', i, h('small', {}, 'It stays on this PC with its pictures and fonts. Find it in Library, in every project.')), h('label', { class: 'field' }, 'Folder', folder), list], [['Cancel', () => {}], ['Save', async () => {
    const p = pack(n, state.project, st.page()); lastFolder = p.item.group = folder.value.trim();
    try { set(await call('library.save', { name: i.value.trim() || n.name, ...p })); toast('Saved to your library.', ['Show', () => st.emit('library')]); } catch (e) { toast(e.message); return false; }
  }, 'primary']]); i.select();
}

// one of your own Logic steps, with the ones inside it
export async function keepStep(id) {
  if (!items) await loadLibrary();
  const pr = state.project, need = within(pr.steps || [], id), def = clone(pr.steps.find((s) => s.id === id)), more = clone(pr.steps.filter((s) => s.id !== id && need.has(s.id))), was = savedSteps().filter((x) => x.step.id === id), pages = new Set(pr.pages.map((p) => p.id));
  // another project has other pages
  for (const s of [def, ...more]) for (const n of s.nodes) if (n.t === 'go' && pages.has(n.p.to)) n.p.to = 'again'; else if (n.t === 'toscreen') n.p.to = '';
  const i = h('input', { class: 'in', value: def.name, maxlength: 80 }), [folder, list] = folderField(was[0]?.group ?? lastFolder);
  dialog('Save to my library', [h('label', { class: 'field' }, 'Name', i, h('small', {}, was.length ? 'This takes the place of the one you saved before. Projects already using it stay as they are.' : 'Find it in Logic, under Your own, in every project.')), h('label', { class: 'field' }, 'Folder', folder), list], [['Cancel', () => {}], ['Save', async () => {
    const name = i.value.trim() || def.name; def.name = name.slice(0, 40); lastFolder = folder.value.trim();
    try { set(await call('library.saveMany', { items: [{ name, item: { kind: 'step', step: def, more, group: lastFolder }, files: filesIn(JSON.stringify([def, more]), state.assets) }], replace: was.map((x) => x.id) })); toast('Saved to your library.', ['Show', () => st.emit('library')]); } catch (e) { toast(e.message); return false; }
  }, 'primary']]); i.select();
}
// what to add to this project so a saved step works in it. Steps it already has stay as they are
export async function bringStep(x) {
  let list = clone([x.step, ...(x.more || [])]);
  if (x.files?.length) { const { map, assets } = await call('library.use', { id: x.id }); state.assets = assets; st.emit('assets'); list = JSON.parse(Object.entries(map).reduce((s, [a, b]) => s.replaceAll(a, b), JSON.stringify(list))); }
  return list;
}
// the whole project, to start others from. What ties it to one site stays behind
export async function saveStarter() {
  if (!items) await loadLibrary();
  const pr = clone(state.project), i = h('input', { class: 'in', value: pr.name, maxlength: 80 }), [folder, list] = folderField(lastFolder);
  Object.assign(pr, { url: '', redirects: undefined }); if (pr.data) Object.assign(pr.data, { supabase: { url: '', key: '' }, widgets: {}, turnstile: '', ...(pr.data.auth ? { auth: { ...pr.data.auth, issuer: '' } } : {}) });
  const colour = (k) => pr.theme.colors.find((c) => c.key === k)?.value || '';
  dialog('Save as a starter', [h('p', { class: 'hint' }, 'A starter is a copy of this whole project. Pick it on the start screen to begin a new one from it.'), h('label', { class: 'field' }, 'Name', i), h('label', { class: 'field' }, 'Folder', folder), list, h('p', { class: 'hint' }, 'Its web address, redirects, Supabase details and visitor counters stay behind. The words, pictures and forms come along, so look those over before you share it.')], [['Cancel', () => {}], ['Save', async () => {
    const name = i.value.trim() || pr.name, text = JSON.stringify({ ...pr, name }), lives = new Set(); pr.pages.forEach((p) => M.walk(p.root, (n) => { if (n.live) lives.add(`live/${n.live.dir}`); })); lastFolder = folder.value.trim();
    try { set(await call('library.save', { name, item: { kind: 'starter', project: text, group: lastFolder, look: { bg: colour('bg'), ink: colour('ink'), accent: colour('accent') } }, files: [...filesIn(text, state.assets), ...lives] })); toast('Saved. Find it on the start screen.'); } catch (e) { toast(e.message); return false; }
  }, 'primary']]); i.select();
}
export const starterProject = async (x, name) => readStarter(await call('library.starter', { id: x.id }), name);

// every linked component at once, in folders named after the page each one is on
export async function saveAllLinked() {
  if (!items) await loadLibrary();
  const pr = state.project, many = pr.pages.length > 1, all = homes().map(({ def, page }) => { const group = many && page ? page.name : pr.name, was = items.filter((x) => !x.kind && x.name === def.name && (x.group || '') === group); return { def, page, group, was, on: !was.length }; });
  const list = h('div', { class: 'imp-pages lib-pick' }), count = h('span', { class: 'grow dimtext' });
  const say = () => { const k = all.filter((x) => x.on); count.textContent = `${k.length} of ${all.length} chosen${k.some((x) => x.was.length) ? ', and saved ones get replaced' : ''}`; };
  const fill = () => { let last; list.replaceChildren(...all.flatMap((x) => [x.group !== last ? h('h3', {}, last = x.group) : null, h('label', {}, h('input', { type: 'checkbox', checked: x.on, onchange: (e) => { x.on = e.target.checked; say(); } }), h('span', { class: 'grow clip' }, x.def.name), x.was.length ? h('small', {}, 'already saved') : null)]).filter(Boolean)); say(); };
  fill();
  dialog('Save linked components to my library', [h('p', { class: 'hint' }, 'They keep their pictures and fonts, and work in every project. Each page becomes a folder.'), h('div', { class: 'tr-tools' }, count, h('button', { class: 'link', onclick: () => { all.forEach((x) => { x.on = true; }); fill(); } }, 'All'), h('button', { class: 'link', onclick: () => { all.forEach((x) => { x.on = false; }); fill(); } }, 'None')), list], [['Cancel', () => {}], ['Save', async () => {
    const some = all.filter((x) => x.on); if (!some.length) return;
    try {
      const packed = some.map((x) => { const p = pack(C.instance(pr, x.def.id), pr, x.page || st.page()); p.item.group = x.group; return { name: x.def.name, ...p }; });
      set(await call('library.saveMany', { items: packed.reverse(), replace: some.flatMap((x) => x.was.map((w) => w.id)) })); toast(`${some.length} component${some.length > 1 ? 's' : ''} saved to your library.`);
    } catch (e) { toast(e.message); return false; }
  }, 'primary']], { width: 480 });
}
// each linked component with the page it is on, in page order
function homes() { const pr = state.project, uses = C.copies(pr); return (pr.components || []).map((def) => { const l = uses.get(def.id); return { def, uses: l.length, page: l[0]?.page }; }).sort((a, b) => (a.page ? pr.pages.indexOf(a.page) : 1e3) - (b.page ? pr.pages.indexOf(b.page) : 1e3)); }

const bringIn = async (item, node) => unpack(item, node, await call('library.use', { id: item.id }));
export function unpack(item, node, { map, assets }) {
  const swap = (t) => Object.entries(map).reduce((s, [a, b]) => s.replaceAll(a, b), t);
  state.assets = assets; st.emit('assets');
  Object.assign(node, JSON.parse(swap(JSON.stringify(node))));
  M.walk(node, (x) => { const to = x.live && map[`live/${x.live.dir}`]; if (to) x.live = { ...x.live, dir: to.slice(5) }; });
  const pr = state.project, css = swap(item.css || ''), fonts = JSON.parse(swap(JSON.stringify(item.fonts || []))).filter((f) => !pr.fonts.some((x) => x.family === f.family && x.weight === f.weight && x.style === f.style));
  if (fonts.length || (css && !pr.css.includes(css))) st.commit(() => { pr.fonts.push(...fonts); if (css && !pr.css.includes(css)) pr.css = `${pr.css}\n${css}`.trim(); });
}

// a small live picture of a component while the pointer rests on it
let peekT, peekEl;
const unpeek = () => { clearTimeout(peekT); peekEl?.remove(); peekEl = null; };
function peek(e, make) {
  unpeek(); const at = e.currentTarget;
  peekT = setTimeout(() => {
    if (!at.isConnected) return;
    let html; try { const { node, css = '' } = make(), root = M.N('page', 'Preview', '', { children: [node] }); root.cls = 'preview-root'; html = picture({ root, css: `${css}\nbody.preview-root{display:flex;flex-direction:column;align-items:center;justify-content:center;position:absolute;inset:0;padding:24px}` }, state.project, 'desktop'); } catch { return; }
    const r = at.getBoundingClientRect(), frame = h('iframe', { sandbox: 'allow-same-origin', tabIndex: -1, 'aria-hidden': 'true' });
    peekEl = h('div', { class: 'peek' }, frame); frame.srcdoc = html; document.body.append(peekEl);
    frame.onload = () => { const b = frame.contentDocument?.body, big = b?.firstElementChild?.getBoundingClientRect(); if (!big) return; const z = Math.min(1, 280 / (big.width + 40), 200 / (big.height + 40)); const w = 300 / z, hh = 220 / z; Object.assign(frame.style, { width: `${w}px`, height: `${hh}px`, transform: `scale(${z})` }); };
    Object.assign(peekEl.style, { left: `${r.right + 40}px`, top: `${Math.min(innerHeight - 236, Math.max(8, r.top - 90))}px` });
  }, 280);
}

const shut = new Set();
let query = '';
export const libraryHits = (match) => (items || []).filter((x) => match(x.name)).length + (state.project.components || []).filter((x) => match(x.name)).length + (state.project.blocks || []).filter((x) => match(x.name)).length;
export function setLibraryQuery(q) { query = q; }
export function libraryPanel() {
  if (!items) loadLibrary();
  const body = h('div', { class: 'scroll', onscroll: unpeek }), folder = (key, name, n, rows, tools) => {
    const closed = shut.has(key) && !query; return [h('div', { class: 'lib-f' }, h('button', { class: 'grow', 'aria-expanded': String(!closed), onclick: () => { closed ? shut.delete(key) : shut.add(key); fill(); } }, icon(closed ? 'chevron-right' : 'chevron-down', 13), h('span', { class: 'clip' }, name), h('small', {}, n)), tools), closed ? null : h('div', { class: 'blist' }, rows)];
  };
  const item = (name, ic, title, make, bring, look, tools, extra) => h('div', { class: 'blk', onpointerenter: (e) => peek(e, look), onpointerleave: unpeek }, h('button', { title, onpointerdown: (e) => { unpeek(); if (e.button === 0) insertDrag(e, name, ic, make, bring); }, onkeydown: async (e) => { if (e.key !== 'Enter') return; unpeek(); const n = make(); await bring?.(n); const m = st.insertSmart(n); setTimeout(() => reveal(m.id), 60); } }, icon(ic, 16), h('span', { class: 'grow clip' }, name), extra), tools);
  const askFolder = (title, value, then) => { const [i, l] = folderField(value); dialog(title, [h('label', { class: 'field' }, 'Folder', i), l], [['Cancel', () => {}], ['Move', async () => { set(await call('library.move', { ids: then, group: i.value.trim() })); }, 'primary']]); i.select(); };
  const say = (x) => kindOf(x)[1].toLowerCase(), more = (x) => (e) => { unpeek(); menu(e.currentTarget, [['Rename', () => { const i = h('input', { class: 'in', value: x.name, maxlength: 80 }); dialog(`Rename ${say(x)}`, h('label', { class: 'field' }, 'Name', i), [['Cancel', () => {}], ['Rename', async () => { set(await call('library.rename', { id: x.id, name: i.value.trim() || x.name })); }, 'primary']]); i.select(); }], ['Move to folder…', () => askFolder(`Move ${x.name}`, x.group || '', [x.id])],
    ['Delete', async () => { if (await confirmBox(`Delete ${say(x)}`, `“${x.name}” leaves your library and moves to the Recycle Bin. ${x.kind === 'starter' ? 'Projects you made from it stay.' : x.kind ? 'Projects already using it stay as they are.' : 'Copies already on your pages stay.'}`, 'Delete', true)) set(await call('library.remove', { id: x.id })); }, { danger: true }]]); };
  const whole = (name, list) => iconBtn('ellipsis', `More for ${name}`, (e) => menu(e.currentTarget, [['Rename folder…', () => askFolder(`Rename ${name}`, name, list.map((x) => x.id))], ['Make a pack from it…', () => pack_(name)], ['Delete folder', async () => { if (await confirmBox('Delete folder', `${name} and the ${list.length} thing${list.length > 1 ? 's' : ''} in it move to the Recycle Bin. Copies already on your pages stay.`, 'Delete', true)) set(await call('library.removeMany', { ids: list.map((x) => x.id) })); }, { danger: true }]]), { size: 14 });
  const fill = () => {
    unpeek(); const q = query.trim().toLowerCase(), hit = (n, g = '') => !q || n.toLowerCase().includes(q) || g.toLowerCase().includes(q), pr = state.project, out = [];
    const mine = (items || []).filter((x) => hit(x.name, x.group)), row = (x) => (x.kind ? h('div', { class: 'blk' }, h('button', { title: x.kind === 'step' ? `Use ${x.name} in Logic` : `Start a new project from ${x.name}`, onclick: () => st.emit(x.kind === 'step' ? 'usestep' : 'starter', x) }, icon(kindOf(x)[0], 16), h('span', { class: 'grow clip' }, x.name), h('small', {}, kindOf(x)[1])), iconBtn('ellipsis', `More for ${x.name}`, more(x), { size: 14 })) : item(x.name, 'component', `Drag ${x.name} onto the page, or press Enter to add it`, () => clone(x.node), (n) => bringIn(x, n), () => ({ node: clone(x.node), css: x.css }), iconBtn('ellipsis', `More for ${x.name}`, more(x), { size: 14 })));
    if (mine.length) { out.push(h('h3', {}, 'My library')); const loose = mine.filter((x) => !x.group); if (loose.length) out.push(h('div', { class: 'blist' }, loose.map(row))); for (const f of folders()) { const l = mine.filter((x) => x.group === f); if (l.length) out.push(...folder(`m:${f}`, f, l.length, l.map(row), whole(f, l))); } }
    const linked = homes().filter((x) => hit(x.def.name, x.page?.name)), many = new Set(homes().map((x) => x.page?.id)).size > 1;
    const link = ({ def: c, uses }) => item(c.name, 'link', 'Every copy stays the same. Drag one onto the page.', () => C.instance(pr, c.id), undefined, () => ({ node: C.instance(pr, c.id), css: st.page().css }), iconBtn('x', `Remove ${c.name}`, async () => { if (await confirmBox('Remove linked component', `“${c.name}” leaves this list. The copies stay on your pages, but no longer change together.`, 'Remove')) { st.commit(() => C.removeDef(state.project, c.id)); fill(); } }, { size: 13 }), h('small', {}, uses));
    if (linked.length) {
      out.push(h('h3', { class: 'lib-h' }, h('span', { class: 'grow' }, 'Linked here'), q ? null : h('button', { class: 'link', title: 'Use them in every project', onclick: saveAllLinked }, 'Save all to my library')));
      if (many) for (const p of [...pr.pages, null]) { const l = linked.filter((x) => (x.page || null) === p); if (l.length) out.push(...folder(`l:${p?.id}`, p?.name || 'Not on a page', l.length, l.map(link))); } else out.push(h('div', { class: 'blist' }, linked.map(link)));
    }
    const own = (pr.blocks || []).filter((b) => hit(b.name)); if (own.length) out.push(h('h3', {}, 'My blocks in this project'), h('div', { class: 'blist' }, own.map((b) => item(b.name, 'package', `Drag ${b.name} onto the page`, () => clone(b.node), undefined, () => ({ node: clone(b.node), css: st.page().css }), iconBtn('x', `Delete ${b.name}`, () => { st.commit(() => { pr.blocks = pr.blocks.filter((x) => x.id !== b.id); }); fill(); }, { size: 13 })))));
    if (!out.length) out.push(h('p', { class: 'hint pad' }, q ? `Nothing called “${query}”.` : 'Right-click anything on your page and choose Save to my library to use it again in any project.'));
    body.replaceChildren(...out.filter(Boolean));
  };
  fill();
  return [h('div', { class: 'ph' }, h('input', { class: 'in search', placeholder: 'Search your library', value: query, oninput: (e) => { query = e.target.value; fill(); } }), iconBtn('package', 'Packs: share part of your library', (e) => menu(e.currentTarget, [['Install a pack…', () => install(), { icon: 'package-open' }], ['Make a pack…', () => pack_(), { icon: 'package-plus' }], '-', ['Save this project as a starter…', saveStarter, { icon: 'layout-template' }]]))), body];
}
