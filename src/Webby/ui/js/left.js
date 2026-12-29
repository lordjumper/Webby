import { h, icon, slug, fmtSize, clone, $, esc } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { ELEMENTS, BLOCKS, make } from './elements.js';
import { dataPanel } from './datapanel.js';
import { FONTS, SCROLLBARS, scrollbarOf } from './generate.js';
import { insertDrag, reveal } from './canvas.js';
import { iconBtn, menu, dialog, confirmBox, color, select, toggle, colorPopover, fontPicker, row, toast } from './controls.js';
import { call, PROJECT_URL } from './host.js';
import { fileName } from './output.js';
import { retarget } from './logic-nodes.js';
import { otherLook } from './look.js';
import { pluginButtons } from './plugins.js';
import { libraryPanel, libraryHits, setLibraryQuery, onLibrary, loadLibrary } from './library.js';
const { state, root } = st;

export const TABS = [['insert', 'plus', 'Insert'], ['library', 'component', 'Library'], ['layers', 'layers', 'Layers'], ['pages', 'files', 'Pages'], ['assets', 'images', 'Files'], ['data', 'database', 'Data'], ['theme', 'palette', 'Theme']];
let host, tab = 'insert', query = '', shut = new Set(), drawRail = () => {};
// a panel can be split off to stay open at the bottom of the left or right side
let docks = { left: '', right: '' }, keepDocks = () => {};
const dockEl = (side) => $(`#${side}-dock`), dockedAt = (k) => (docks.left === k ? 'left' : docks.right === k ? 'right' : '');
export function setDocks(next, save) {
  if (save) keepDocks = save;
  docks = { left: '', right: '' }; for (const s of ['left', 'right']) if (TABS.some(([k]) => k === next?.[s]) && !Object.values(docks).includes(next[s])) docks[s] = next[s];
  if (dockedAt(tab)) tab = TABS.find(([k]) => !dockedAt(k))[0];
  for (const s of ['left', 'right']) { dockEl(s).hidden = !docks[s]; $(`#${s}`).classList.toggle('split', !!docks[s]); if (!docks[s]) dockEl(s).replaceChildren(); }
  drawRail(); draw();
}
export function dock(k, side) {
  const next = { ...docks }; for (const s of ['left', 'right']) if (next[s] === k) next[s] = ''; if (side) next[side] = k; else tab = k;
  setDocks(next); keepDocks(docks); if (side) st.emit('dock', side);
}
const dockMenu = (at, k) => { const now = dockedAt(k); menu(at, [['Keep open on the left', () => dock(k, 'left'), { icon: 'panel-left', on: now === 'left' }], ['Keep open on the right', () => dock(k, 'right'), { icon: 'panel-right', on: now === 'right' }], now ? '-' : null, now ? ['Put it back', () => dock(k, ''), { icon: 'undo-2' }] : null]); };
// drag a tab onto the bottom of either side to split it off
function railDrag(e, k) {
  const x0 = e.clientX, y0 = e.clientY; if (e.button) return; let zones = null, over = '';
  const move = (ev) => {
    if (!zones && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
    zones ||= ['left', 'right'].map((s) => { const r = $(`#${s}`).getBoundingClientRect(); if (!r.width) return null; const z = h('div', { class: 'dockzone', style: { left: `${r.left}px`, width: `${r.width}px`, top: `${r.top + r.height * 0.45}px`, height: `${r.height * 0.55}px` } }, 'Keep it open here'); z.side = s; document.body.append(z); return z; }).filter(Boolean);
    over = ''; for (const z of zones) { const r = z.getBoundingClientRect(), on = ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; z.classList.toggle('on', on); if (on) over = z.side; }
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!zones) return; zones.forEach((z) => z.remove()); dragged = true; setTimeout(() => { dragged = false; }); if (over) dock(k, over); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
let dragged = false;
function openTab(k) {
  const side = dockedAt(k); if (side) { st.emit('dock', side); const d = dockEl(side); d.classList.remove('flash'); void d.offsetWidth; d.classList.add('flash'); return; }
  const same = tab === k; tab = k; drawRail(); draw(); st.emit('rail', same);
}
const shows = (k) => tab === k || !!dockedAt(k);
export function initLeft(el, rail) {
  host = el;
  drawRail = () => rail.replaceChildren(...TABS.map(([k, i, l]) => h('button', { class: `${tab === k ? 'on' : ''} ${dockedAt(k) ? 'docked' : ''}`, title: l, 'aria-label': l, onclick: () => !dragged && openTab(k), onpointerdown: (e) => railDrag(e, k), oncontextmenu: (e) => { e.preventDefault(); dockMenu({ x: e.clientX, y: e.clientY }, k); } }, icon(i, 18), h('span', {}, l))));
  drawRail();
  st.on('doc', () => draw((k, at) => k !== 'insert' && !at.contains(document.activeElement?.closest?.('input'))));
  st.on('sel', () => { if (shows('layers')) { state.sel.forEach((id) => M.pathTo(root(), id).slice(0, -1).forEach((n) => shut.delete(n.id))); draw((k) => k === 'layers'); document.querySelector('.ly.on')?.scrollIntoView({ block: 'nearest' }); } });
  onLibrary(() => draw((k) => k === 'library')); loadLibrary();
  st.on('plugins', () => draw((k) => k === 'insert'));
  for (const k of ['library', 'data']) st.on(k, () => { if (dockedAt(k)) return draw((x) => x === k); tab = k; drawRail(); draw(); });
  st.on('assets', () => draw((k) => k === 'assets')); st.on('page', () => draw()); st.on('screen', () => draw((k) => k === 'layers' || k === 'pages'));
}
function draw(which) {
  if (!state.project) return;
  document.querySelector('.peek')?.remove();
  for (const [k, at] of [[tab, host], [docks.left, dockEl('left')], [docks.right, dockEl('right')]]) {
    if (!k || (typeof which === 'function' && !which(k, at))) continue;
    const top = $('.scroll', at)?.scrollTop || 0;
    at.replaceChildren(...{ insert, library: libraryPanel, layers, pages, assets, theme, data: () => dataPanel(head) }[k]());
    at.querySelector('.ph')?.append(iconBtn(at === host ? 'panel-bottom' : 'x', at === host ? 'Keep this panel open' : 'Stop keeping this open', (e) => (at === host ? dockMenu(e.currentTarget, k) : dock(k, '')), { size: 15, class: 'pinit' }));
    const s = $('.scroll', at); if (s) s.scrollTop = top;
  }
}
const head = (t, ...x) => h('div', { class: 'ph' }, h('h2', {}, t), x);

function insert() {
  const list = h('div', { class: 'scroll' });
  const tile = ([key, label, ic]) => h('button', { class: 'tile', title: `Drag ${label} onto the page, or click to add it`, onpointerdown: (e) => { if (e.button === 0) insertDrag(e, label, ic, () => make(key)); }, onkeydown: (e) => { if (e.key === 'Enter') { const n = st.insertSmart(make(key)); setTimeout(() => reveal(n.id), 60); } } }, icon(ic, 20), h('span', {}, label));
  const fill = () => {
    const f = (l) => !query || l.toLowerCase().includes(query.toLowerCase());
    const groups = ELEMENTS.map((g) => [g.group, g.items.filter((i) => f(i[1]) || f(g.group))]).filter((g) => g[1].length);
    const blocks = BLOCKS.filter((b) => f(b[1])), hits = query ? libraryHits(f) : 0, extra = pluginButtons('insert').filter((b) => f(b.label));
    list.replaceChildren(
      ...(query && hits ? [h('button', { class: 'lib-hits', onclick: () => { setLibraryQuery(query); st.emit('library'); } }, icon('component', 15), h('span', { class: 'grow' }, `${hits} more in your library`), icon('chevron-right', 14))] : []),
      ...groups.flatMap(([g, items]) => [h('h3', {}, g), h('div', { class: 'tiles' }, items.map(tile))]),
      ...(blocks.length ? [h('h3', {}, 'Ready-made sections'), h('div', { class: 'blist' }, blocks.map(([key, label]) => h('div', { class: 'blk' }, h('button', { onpointerdown: (e) => { if (e.button === 0) insertDrag(e, label, 'panels-top-left', () => make(key)); } }, icon('panels-top-left', 16), label))))] : []),
      ...(extra.length ? [h('h3', {}, 'From your plugins'), h('div', { class: 'blist' }, extra.map((b) => h('div', { class: 'blk' }, h('button', { title: `${b.label}, from ${b.of}`, onclick: b.press }, icon(b.icon, 16), h('span', { class: 'clip' }, b.label)))))] : []),
      ...(!groups.length && !blocks.length && !extra.length && !hits ? [h('p', { class: 'hint pad' }, `Nothing called “${query}”.`)] : []));
  };
  fill();
  return [h('div', { class: 'ph' }, h('input', { class: 'in search', placeholder: 'Search elements', value: query, oninput: (e) => { query = e.target.value; fill(); } })), list];
}

function layers() {
  const list = h('div', { class: 'scroll layers', role: 'tree' });
  let dragging = null;
  const add = (n, depth, away) => {
    const kids = n.children?.length, closed = shut.has(n.id), on = state.sel.includes(n.id);
    const name = h('span', { class: 'nm' }, n.name);
    const r = h('div', { class: `ly ${on ? 'on' : ''} ${n.hidden ? 'off' : ''} ${away || M.offScreen(st.page(), n, st.screen()) ? 'elsewhere' : ''} ${n.comp ? 'linked' : ''}`, role: 'treeitem', 'aria-selected': String(on), style: { paddingLeft: `${8 + depth * 14}px` },
      onpointerdown: (e) => {
        if (e.button !== 0 || e.target.closest('button, input')) return;
        const x0 = e.clientX, y0 = e.clientY;
        const mv = (ev) => { if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 4) { if (!state.sel.includes(n.id)) st.select(n.id); dragging = st.topPicks().map((q) => q.id); list.classList.add('dragging'); } if (dragging) over(ev); };
        const up = (ev) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!dragging) { st.select(n.id, { add: ev.shiftKey || ev.ctrlKey }); reveal(n.id); } else drop(); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up);
      },
      ondblclick: (e) => { if (e.target.closest('button')) return; const i = h('input', { class: 'in', value: n.name, onblur: () => { if (i.value.trim() && i.value !== n.name) st.commit(() => { n.name = i.value.trim(); }); draw(); }, onkeydown: (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') i.blur(); if (ev.key === 'Escape') { i.value = n.name; i.blur(); } } }); name.replaceWith(i); i.select(); },
      oncontextmenu: (e) => { e.preventDefault(); if (!state.sel.includes(n.id)) st.select(n.id); st.emit('menu', { x: e.clientX, y: e.clientY }); },
    }, kids ? h('button', { class: 'tw', 'aria-label': closed ? 'Expand' : 'Collapse', onclick: () => { closed ? shut.delete(n.id) : shut.add(n.id); draw(); } }, icon(closed ? 'chevron-right' : 'chevron-down', 13)) : h('span', { class: 'tw' }), icon(n.comp ? 'link' : M.TYPES[n.type].icon, 14), name,
    n.anims?.length || Object.keys(n.fx).some((k) => ['reveal', 'text', 'scroll'].includes(k)) ? h('i', { class: 'moves', title: 'Has motion' }) : null,
    h('button', { class: `eye ${n.locked ? 'stay' : ''}`, title: n.locked ? 'Unlock' : 'Lock', 'aria-label': 'Lock', onclick: () => st.commit(() => { n.locked = !n.locked; }) }, icon(n.locked ? 'lock' : 'lock-open', 13)),
    h('button', { class: `eye ${n.hidden ? 'stay' : ''}`, title: n.hidden ? 'Show (hidden layers are left out of the export)' : 'Hide and leave out of the export', 'aria-label': 'Hide', onclick: () => st.commit(() => { n.hidden = !n.hidden; }) }, icon(n.hidden ? 'eye-off' : 'eye', 13)));
    r.node = n;
    list.append(r);
    if (kids && !closed) n.children.forEach((c) => add(c, depth + 1, away || M.offScreen(st.page(), n, st.screen())));
  };
  root().children.forEach((c) => add(c, 0));
  if (!root().children.length) list.append(h('p', { class: 'hint pad' }, 'Everything you add to the page shows up here.'));
  let where = null;
  const over = (e) => {
    list.querySelectorAll('.above,.below,.into').forEach((x) => x.classList.remove('above', 'below', 'into'));
    const r = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ly');
    where = null;
    if (!r || dragging.some((id) => M.contains(st.byId(id), r.node.id))) return;
    const b = r.getBoundingClientRect(), f = (e.clientY - b.top) / b.height, into = M.isContainer(r.node) && f > 0.28 && f < 0.72;
    r.classList.add(into ? 'into' : f < 0.5 ? 'above' : 'below');
    const p = M.parentOf(root(), r.node.id);
    where = into ? [r.node.id, r.node.children.length] : [p.id, p.children.indexOf(r.node) + (f < 0.5 ? 0 : 1)];
  };
  const drop = () => { const ids = dragging; dragging = null; if (where) st.moveNodes(ids, ...where); draw(); };
  return [head('Layers'), list];
}

export function addPage(then = (p) => st.goPage(p.id)) {
  const i = h('input', { class: 'in', value: 'New page' });
  dialog('Add a page', h('label', { class: 'field' }, 'Name', i), [['Cancel', () => {}], ['Add page', () => { const name = i.value.trim() || 'New page'; let p; st.commit(() => { p = M.newPage(state.project, name); uniqueSlug(p); }); then(p); }, 'primary']]); i.select();
}
export function pageMenu(at, p, go) {
  const pr = state.project, k = pr.pages.indexOf(p), stay = (x) => st.goPage(x.id);
  menu(at, [
    ['Open', () => go(p)], ['Page settings', () => { go(p); st.emit('settings'); }],
    ['Duplicate', () => { let c; st.commit(() => { c = clone(p); c.id = Math.random().toString(36).slice(2, 9); delete c.board; c.name += ' copy'; pr.pages.splice(k + 1, 0, c); const kids = c.root.children; c.root = M.N('page', c.name, '', { styles: c.root.styles, fx: c.root.fx }); c.root.cls = ''; uniqueSlug(c); const ids = {}; kids.forEach((x) => { M.adopt(pr, x, { ids }); c.root.children.push(x); }); retarget(c.logic, ids); }); stay(c); }],
    k ? ['Make home page', () => st.commit(() => { if (state.project.notFound === p.id) delete state.project.notFound; const old = pr.pages[0]; pr.pages.splice(k, 1); pr.pages.unshift(p); if (old.slug === 'index' || !old.slug) old.slug = slug(old.name); })] : null,
    k && p.id !== pr.notFound ? ['Use as the 404 page', () => st.commit(() => { state.project.notFound = p.id; })] : null, p.id === pr.notFound ? ['Make it an ordinary page', () => st.commit(() => { delete state.project.notFound; })] : null,
    pr.pages.length > 1 ? '-' : null,
    pr.pages.length > 1 ? ['Delete', async () => { if (await confirmBox('Delete page', `Delete “${p.name}” and everything on it?`, 'Delete page', true)) { const next = pr.pages.find((x) => x !== p); if (st.page() === p) stay(next); st.commit(() => { state.project.pages = state.project.pages.filter((x) => x.id !== p.id); if (state.project.notFound === p.id) delete state.project.notFound; }); } }, { danger: true }] : null,
  ]);
}
function pages() {
  const pr = state.project, go = (p) => st.goPage(p.id), whole = (p) => { if (p !== st.page()) go(p); st.setScreen(''); };
  // the screens of a page sit under it, as parts of it
  const parts = (p) => (p.screens?.length ? h('div', { class: 'pg-parts', role: 'group', 'aria-label': `Screens on ${p.name}` }, p.screens.map((s) => { const on = p === st.page() && st.screen() === s.id; return h('button', { class: on ? 'on' : '', 'aria-current': String(on), title: `Show only this part of ${p.name}`, onclick: () => { if (p !== st.page()) go(p); st.setScreen(s.id); } }, icon('app-window', 13), h('span', {}, s.name)); })) : null);
  return [head('Pages', iconBtn('layout-dashboard', 'See all pages', () => st.emit('allpages')), iconBtn('plus', 'Add a page', () => addPage())), h('div', { class: 'scroll' }, pr.pages.map((p, k) => [h('div', { class: `pg ${p === st.page() ? 'on' : ''}` },
    h('button', { class: 'grow', onclick: () => whole(p) }, icon(p.id === pr.notFound ? 'file-question-mark' : k ? 'file' : 'house', 15), h('span', {}, p.name), h('small', {}, fileName(pr, p))),
    iconBtn('ellipsis', `Options for ${p.name}`, (e) => pageMenu(e.currentTarget, p, go), { size: 15 })), parts(p)]),
    h('div', { class: 'pg-more' }, pr.pages.some((p) => p.id === pr.notFound) ? null : h('button', { class: 'btn small', onclick: addNotFound }, icon('file-question-mark', 14), 'Add a 404 page'), h('button', { class: 'btn small', onclick: () => st.emit('import') }, icon('import', 14), 'Bring in pages')))];
}
function addNotFound() {
  let p;
  st.commit(() => {
    const pr = state.project, home = M.N('button', 'Back home', 'padding:14px 24px;border-radius:10px;background:var(--accent);color:var(--on-accent);font-weight:600', { html: 'Go to the home page', attrs: { href: `page:${pr.pages[0].id}` } });
    p = M.newPage(pr, 'Page not found', [M.N('section', 'Not found', 'min-height:100vh;display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:24px;padding:96px 6vw', { children: [
      M.N('heading', 'Heading', 'font-size:clamp(40px, 6vw, 88px);line-height:1;letter-spacing:-0.03em;max-width:14ch', { tag: 'h1', html: 'This page isn’t here' }),
      M.N('text', 'Text', 'font-size:19px;color:var(--muted);max-width:46ch', { html: 'The link may be old, or the address may have a typo in it.' }), home] })]);
    uniqueSlug(p); pr.notFound = p.id;
  });
  st.goPage(p.id);
}
function uniqueSlug(p) { const all = state.project.pages; const base = slug(p.name) || 'page'; let s = base === 'index' ? 'index-page' : base; for (let i = 2; all.some((x) => x !== p && x.slug === s); i++) s = `${base}-${i}`; p.slug = s; const used = M.classNames(state.project); let c = `page-${s}`; if (p.root.cls !== c) { for (let i = 2; used.has(c); i++) c = `page-${s}-${i}`; p.root.cls = c; } }

const url = (p) => PROJECT_URL + p.split('/').map(encodeURIComponent).join('/');
function took(res) {
  state.assets = res.assets; st.emit('assets');
  if (res.skipped.length) toast(`Skipped ${res.skipped.join(', ')}: that file type isn't supported.`);
  const fonts = res.added.filter((a) => a.startsWith('assets/fonts/'));
  if (fonts.length) { st.commit(() => fonts.forEach((f) => state.project.fonts.push({ family: f.split('/').pop().replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), file: f }))); toast('Font added. Pick it from any font menu.'); }
  return res.added;
}
export async function importAssets(kind) { try { return took(await call('assets.import', { kind })); } catch (e) { toast(e.message); return []; } }
export async function dropFiles(files) { try { return took(await call('assets.drop', {}, files)); } catch (e) { toast(e.message); return []; } }
const thumb = (a) => (a.kind === 'images' ? h('span', { class: 'th', style: { backgroundImage: `url("${url(a.path)}")` } }) : h('span', { class: 'th' }, icon({ models: 'box', video: 'clapperboard', audio: 'music', fonts: 'type', lottie: 'sparkles' }[a.kind] || 'file', 22)));
export function pickAsset(kind) {
  const list = state.assets.filter((a) => a.kind === kind);
  if (!list.length) return importAssets(kind).then((a) => a[0] || null);
  return new Promise((res) => {
    let v = null;
    const close = dialog({ images: 'Choose an image', models: 'Choose a 3D model', video: 'Choose a video', lottie: 'Choose a Lottie file' }[kind] || 'Choose a file', h('div', { class: 'agrid big' }, list.map((a) => h('button', { class: 'as', title: a.path, onclick: () => { v = a.path; close(); } }, thumb(a), h('span', {}, a.name)))), [['Import a file', async () => { const a = await importAssets(kind); if (!a.length) return false; v = a[0]; }, 'primary']], { width: 640, onclose: () => res(v) });
  });
}
export function nodeFor(path) {
  const k = path.split('/')[1];
  if (k === 'images') { const n = make('image'); n.attrs.src = path; n.name = path.split('/').pop().replace(/\.\w+$/, ''); delete n.styles.desktop['aspect-ratio']; if (path.endsWith('.svg')) { n.styles.desktop = { width: '240px' }; } return n; }
  if (k === 'video') { const n = make('video'); n.attrs.src = path; return n; }
  if (k === 'models') { const n = make('model'); n.fx.w3d.src = path; n.name = path.split('/').pop().replace(/\.\w+$/, ''); return n; }
  if (k === 'lottie') { const n = make('lottie'); n.fx.lottie.src = path; return n; }
  if (k === 'audio') return M.N('embed', 'Audio', 'width:100%;max-width:480px', { html: `<audio controls src="${esc(path)}" style="width:100%"></audio>` });
  return null;
}
function assets() {
  const list = state.assets.filter((a) => a.kind !== 'support');
  return [head('Files', iconBtn('folder-open', 'Show in Explorer', () => call('shell.folder')), iconBtn('plus', 'Import files', () => importAssets())),
    h('div', { class: 'scroll' }, list.length ? h('div', { class: 'agrid' }, list.map((a) => h('div', { class: 'as', title: `${a.path}\n${fmtSize(a.size)}`, onpointerdown: (e) => { if (e.button === 0 && !e.target.closest('button') && nodeFor(a.path)) insertDrag(e, a.name, 'file', () => nodeFor(a.path)); } }, thumb(a), h('span', {}, a.name), iconBtn('x', `Delete ${a.name}`, async () => {
      const used = JSON.stringify(state.project).split(a.path).length - 1;
      if (await confirmBox('Delete file', used ? `“${a.name}” is used in ${used} place${used > 1 ? 's' : ''}. Those will show nothing. It moves to the Recycle Bin.` : `“${a.name}” moves to the Recycle Bin.`, 'Delete file', true)) { await call('assets.delete', { path: a.path }); state.assets = await call('assets.list'); if (a.kind === 'fonts') st.commit(() => { state.project.fonts = state.project.fonts.filter((f) => f.file !== a.path); }); st.emit('assets'); }
    }, { size: 12 })))) : h('div', { class: 'empty' }, icon('image-plus', 26), h('p', {}, 'Drop images, video, fonts or 3D models anywhere in the window.'), h('button', { class: 'btn', onclick: () => importAssets() }, 'Import files')))];
}

const FONT_PAIRS = [['Instrument Sans', 'Instrument Sans'], ['Bricolage Grotesque', 'Hanken Grotesk'], ['Fraunces', 'Figtree'], ['Space Grotesk', 'Space Grotesk'], ['Syne', 'Work Sans'], ['Instrument Serif', 'DM Sans'], ['Anton', 'Archivo'], ['JetBrains Mono', 'JetBrains Mono']];
function theme() {
  const t = state.project.theme, fonts = Object.keys(FONTS), dark = state.project.dark?.on ? state.project.dark : null;
  const pick = (k) => fontPicker({ value: `"${t.fonts[k]}"`, themeOptions: false, fonts, set: (_, name) => st.commit(() => { state.project.theme.fonts[k] = name; }) });
  const sb = scrollbarOf(state.project), setSb = (k) => (v) => st.commit(() => { state.project.theme.scrollbar = { ...sb, ...state.project.theme.scrollbar, [k]: v }; }, `scrollbar${k}`);
  return [head('Theme'), h('div', { class: 'scroll padded' },
    h('p', { class: 'hint' }, 'Change these and every element using them follows.'),
    h('h3', {}, 'Colours'),
    dark ? h('div', { class: 'tc-head' }, h('span', {}, dark.base === 'dark' ? 'Dark' : 'Light'), h('span', {}, dark.base === 'dark' ? 'Light' : 'Dark')) : null,
    t.colors.map((c, i) => h('div', { class: 'tc' }, h('button', { class: 'sw', style: { background: c.value }, 'aria-label': `Change ${c.name}`, onclick: (e) => { const b = e.currentTarget; colorPopover(b, c.value, (v) => { if (/^var/.test(v)) return; b.style.background = v; st.commit(() => { state.project.theme.colors[i].value = v; }, `theme${i}`); }); } }), dark ? h('button', { class: 'sw', style: { background: dark.colors[c.key] || c.value }, 'aria-label': `Change ${c.name} in the ${dark.base === 'dark' ? 'light' : 'dark'} version`, onclick: (e) => { const b = e.currentTarget; colorPopover(b, dark.colors[c.key] || c.value, (v) => { if (/^var/.test(v)) return; b.style.background = v; if (state.look !== 'other') st.setLook('other'); st.commit(() => { state.project.dark.colors[c.key] = v; }, `dark${i}`); }); } }) : null, h('input', { class: 'in bare', value: c.name, 'aria-label': 'Colour name', onchange: (e) => st.commit(() => { state.project.theme.colors[i].name = e.target.value || c.name; }) }), i > 6 ? iconBtn('x', `Remove ${c.name}`, () => st.commit(() => { state.project.theme.colors.splice(i, 1); }), { size: 13 }) : null)),
    h('button', { class: 'btn small', onclick: () => st.commit(() => { let i = 1; while (t.colors.some((c) => c.key === `extra-${i}`)) i++; state.project.theme.colors.push({ key: `extra-${i}`, name: `Extra ${i}`, value: '#c98a2b' }); }) }, icon('plus', 14), 'Add colour'),
    h('h3', {}, 'Dark mode'), row('Light and dark', toggle({ value: !!dark, label: 'Light and dark', set: (v) => { st.commit(() => { const p = state.project; if (v) p.dark = { auto: true, ...otherLook(p.theme.colors), ...p.dark, on: true }; else p.dark.on = false; }); if (!v) st.setLook(''); draw(); } })),
    dark ? [row('Automatic', toggle({ value: dark.auto !== false, label: 'Follow the visitor', set: (v) => st.commit(() => { state.project.dark.auto = v; }) })), h('p', { class: 'hint' }, 'Uses whichever version their phone or computer is set to. For a switch on the page, add Light and dark switch from Insert.'), h('div', { class: 'rows' }, h('button', { class: 'btn small', onclick: () => st.setLook(state.look ? '' : 'other') }, icon(state.look ? 'sun' : 'moon', 14), state.look ? 'Show the usual look' : 'Show the other look'), h('button', { class: 'btn small', onclick: () => st.commit(() => { Object.assign(state.project.dark, otherLook(state.project.theme.colors)); }) }, 'Pick colours again'))] : h('p', { class: 'hint' }, 'Webby works out a second set of colours that you can adjust.'),
    h('h3', {}, 'Fonts'), row('Headings', pick('head')), row('Text', pick('body')),
    h('h3', {}, 'Scroll bar'), row('Style', select({ value: sb.style, options: Object.entries(SCROLLBARS), set: setSb('style') })),
    ['system', 'hidden'].includes(sb.style) ? null : [row('Handle', color({ value: sb.thumb, clear: false, set: setSb('thumb') })), row('Track', color({ value: sb.track, clear: false, set: setSb('track') })), h('p', { class: 'hint' }, 'Shows in Preview and on the finished site.')],
    h('h3', {}, 'Pairings'), h('div', { class: 'pairs' }, FONT_PAIRS.map(([a, b]) => h('button', { class: t.fonts.head === a && t.fonts.body === b ? 'on' : '', onclick: () => st.commit(() => { state.project.theme.fonts = { head: a, body: b }; }) }, h('strong', {}, a), h('span', {}, b === a ? 'on its own' : `with ${b}`)))))];
}
