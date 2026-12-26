// Plugins people add to their own Webby. Each sits in a sealed frame (plugin.html) and asks for things by message; whatever it asks is checked here
import { h, icon, iconBody, uid, clone, drag, clamp, debounce, expand, $ } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { call, hear } from './host.js';
import { fromHtml } from './code.js';
import { dialog, confirmBox, menu, toggle, iconBtn, toast } from './controls.js';
const { state } = st;

let list = [], box, front = 20, redraw; const live = new Map(), logs = new Map(), subs = new Set();
export const onPlugins = (fn) => subs.add(fn);
const told = () => { subs.forEach((f) => f()); redraw?.(); };
const pick = (name) => (iconBody(name) ? name : 'puzzle');
const running = () => list.filter((p) => live.get(p.id)?.ready);
export const pluginsOn = () => list.some((p) => p.on && p.yes);
export const pluginButtons = (where) => running().flatMap((p) => live.get(p.id).buttons.filter((b) => b.where === where).map((b) => ({ ...b, of: p.name, press: () => tell(live.get(p.id), { run: b.run }) })));

// ---- what a plugin sees of a page. Only these names are promised to stay the same
const seen = (n) => ({ id: n.id, type: n.type, name: n.name, tag: n.tag || M.TYPES[n.type].tag, class: n.cls || '', classes: [...(n.classes || [])], attrs: clone(n.attrs || {}), styles: clone(n.styles || {}), ...(n.hidden ? { hidden: true } : {}), ...(M.TYPES[n.type].leaf ? { html: n.html || '' } : { children: (n.children || []).map(seen) }) });
const pageOf = (p) => ({ id: p.id, name: p.name, slug: p.slug, title: p.title, description: p.desc });
const isText = (x, what, most = 200000) => { if (typeof x !== 'string' || x.length > most) throw new Error(`${what} should be text.`); return x; };
const plainObject = (x, what) => { if (!x || typeof x !== 'object' || Array.isArray(x)) throw new Error(`${what} should be an object.`); return x; };
const get = (id) => M.find(st.root(), isText(id, 'id', 200)) || (() => { throw new Error('There’s no element with that id on this page.'); })();
const LOOKS = /^(desktop|tablet|mobile)(:(hover|focus))?$/;

function change(n, c) {
  if ('name' in c) n.name = isText(c.name, 'name', 200) || n.name;
  if ('html' in c) { if (!M.TYPES[n.type].leaf || M.TYPES[n.type].raw === false) throw new Error(`${n.name} has no words of its own. Change the elements inside it.`); n.html = isText(c.html, 'html', 2e6); }
  if ('hidden' in c) { if (c.hidden) n.hidden = true; else delete n.hidden; }
  if ('attrs' in c) for (const [k, v] of Object.entries(plainObject(c.attrs, 'attrs'))) { if (!/^[a-zA-Z_][\w:.-]{0,60}$/.test(k) || ['class', 'style'].includes(k)) throw new Error(`${k} can’t be set here. Use styles or classes.`); if (v === null || v === '' && k !== 'alt') delete n.attrs[k]; else if (typeof v === 'object') throw new Error(`${k} should be text.`); else n.attrs[k] = typeof v === 'number' ? String(v) : v; }
  if ('classes' in c) { if (!Array.isArray(c.classes) || c.classes.some((x) => !/^[a-zA-Z_][\w-]{0,80}$/.test(x))) throw new Error('classes should be a list of class names.'); n.classes = [...new Set(c.classes)].filter((x) => x !== n.cls); }
  if ('styles' in c) for (const [size, props] of Object.entries(plainObject(c.styles, 'styles'))) {
    if (!LOOKS.test(size)) throw new Error(`styles has “${size}” in it. It takes desktop, tablet and mobile, with :hover or :focus after them.`);
    for (const [k, v] of Object.entries(plainObject(props, size))) { if (!/^-{0,2}[a-z][a-z0-9-]*$/i.test(k)) throw new Error(`${k} isn’t a style.`); if (v !== null && !['string', 'number'].includes(typeof v) || /[{}]/.test(String(v))) throw new Error(`${k} should be text.`); for (const [a, b] of Object.entries(v === null || v === '' ? { [k]: '' } : expand(k, String(v)))) { if (b === '') { if (n.styles[size]) delete n.styles[size][a]; } else (n.styles[size] ||= {})[a] = b; } }
  }
}
function edit(changes) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 2000) throw new Error('Give a list of changes.');
  // tried on a copy first, so a mistake half way leaves the page as it was
  const go = () => changes.map((c) => {
    plainObject(c, 'A change'); const r = st.root();
    if (c.do === 'update') { const n = get(c.id); change(n, c); return n.id; }
    if (c.do === 'remove') { const n = get(c.id), p = M.parentOf(r, n.id); if (!p) throw new Error('The page itself can’t be removed.'); p.children.splice(p.children.indexOf(n), 1); return n.id; }
    if (c.do === 'insert') {
      const made = fromHtml(isText(c.html, 'html', 2e6), []); if (!made.length) throw new Error('There’s nothing in that HTML.');
      let into = c.into ? get(c.into) : state.sel.length ? get(state.sel[0]) : r, at; if (!c.into) while (into !== r && !M.isContainer(into)) { const p = M.parentOf(r, into.id); at = p.children.indexOf(into) + 1; into = p; }
      if (!M.isContainer(into) && into !== r) throw new Error(`${into.name} can’t hold other elements.`);
      at ??= into === r && r.children.at(-1)?.tag === 'footer' ? r.children.length - 1 : into.children.length;
      for (const n of made) { M.walk(n, (x) => { delete x.isNew; }); M.adopt(state.project, n); into.children.splice(at++, 0, n); } return made[0].id;
    }
    throw new Error(`There’s no change called “${c.do}”. It takes insert, update and remove.`);
  });
  const p = st.page(), root = p.root; p.root = clone(root); try { go(); } finally { p.root = root; }
  return st.commit(go);
}

// ---- answering
const NEEDS = { project: 'read', page: 'read', selected: 'read', element: 'read', select: 'read', edit: 'change', undo: 'change' }, may = (p, what) => p.can.includes(what) || (what === 'read' && p.can.includes('change'));
const DOES = {
  project: () => ({ name: state.project.name, language: state.project.lang || 'en', address: state.project.url || '', pages: state.project.pages.map(pageOf), page: st.page().id, colors: state.project.theme.colors.map(({ key, name, value }) => ({ key, name, value })), fonts: { ...state.project.theme.fonts } }),
  page: () => ({ ...pageOf(st.page()), root: seen(st.root()) }), selected: () => (state.sel.length ? st.selected().map(seen) : []), element: (p, a) => { const n = M.find(st.root(), String(a.id)); return n ? seen(n) : null; },
  select: (p, a) => { st.select((Array.isArray(a.ids) ? a.ids : []).filter((id) => M.find(st.root(), String(id)))); }, edit: (p, a) => edit(a.list), undo: (p, a) => (a.redo ? st.doRedo() : st.doUndo()),
  panel: (p, a, f) => { f.title = String(a.title || p.name).slice(0, 60); const w = clamp(+a.width || 320, 200, 900), t = clamp(+a.height || 360, 100, 900); Object.assign(f.win.style, { width: `${w}px`, height: `${t + 38}px` }); f.panel = true; $('strong', f.win).textContent = f.title; if (a.open || f.was) open(p.id); told(); },
  open: (p, a, f) => { if (f.panel) open(p.id); }, close: (p, a, f) => { f.win.hidden = true; },
  button: (p, a, f) => { if (f.buttons.length >= 40) throw new Error('That’s too many buttons.'); f.buttons.push({ run: String(a.run), label: isText(a.label, 'label', 60), icon: pick(a.icon), where: ['tools', 'element', 'insert'].includes(a.where) ? a.where : 'tools' }); told(); },
  toast: (p, a) => toast(`${p.name}: ${isText(a.text, 'text', 300)}`), keep: (p, a) => call('plugin.keep', { id: p.id, text: isText(a.text, 'That', 2e6) }),
};
const tell = (f, m) => f.frame.contentWindow?.postMessage(m, location.origin);
const look = () => { const cs = getComputedStyle(document.documentElement); return { dark: document.documentElement.dataset.theme === 'dark', colors: Object.fromEntries(['panel', 'field', 'hover', 'line', 'ink', 'ink-2', 'ink-3', 'accent', 'danger'].map((k) => [k, cs.getPropertyValue(`--${k}`).trim()])) }; };
function note(id, kind, text) { const l = logs.get(id) || logs.set(id, []).get(id); l.push({ kind, text, at: new Date() }); if (l.length > 200) l.shift(); redraw?.(id); }
async function onMessage(e) {
  if (e.origin !== location.origin || !e.data?.webbyPlugin) return; const id = e.data.webbyPlugin, f = live.get(id), p = list.find((x) => x.id === id), m = e.data.say;
  if (!f || !p || e.source !== f.frame.contentWindow || !m || typeof m !== 'object') return; const a = m.args && typeof m.args === 'object' ? m.args : {};
  if (m.what === 'log') return note(id, ['warn', 'error'].includes(a.kind) ? a.kind : 'log', String(a.text).slice(0, 4000));
  if (m.what === 'hello') { const data = await call('plugin.data', { id }).catch(() => null); f.ready = true; f.buttons = []; tell(f, { look: look(), start: { data } }); return told(); }
  const back = (x) => tell(f, { n: m.n, ...x });
  try {
    if (!Object.hasOwn(DOES, m.what)) throw new Error(`Webby has nothing called ${m.what}.`); const need = NEEDS[m.what];
    if (need && !may(p, need)) throw new Error(`Add "${need}" to can in plugin.json first.`); if (need && !state.project) throw new Error('No project is open.');
    back({ result: await DOES[m.what](p, a, f) });
  } catch (x) { back({ error: x.message }); }
}
const event = (name, detail) => { for (const p of running()) if (may(p, 'read')) tell(live.get(p.id), { event: name, detail }); };

// ---- frames and their windows
function open(id) { const f = live.get(id); if (!f) return; f.win.hidden = false; f.win.style.zIndex = ++front > 38 ? (front = 21) : front; keepIn(f); }
function keepIn(f) { const w = f.win; if (w.hidden) return; w.style.left = `${clamp(w.offsetLeft, 0, Math.max(0, innerWidth - w.offsetWidth))}px`; w.style.top = `${clamp(w.offsetTop, 0, Math.max(0, innerHeight - Math.min(w.offsetHeight, 80)))}px`; }
function load(p, was) {
  const f = { buttons: [], was: was && !was.win.hidden }, frame = h('iframe', { title: p.name, src: `plugin.html?${p.id}` }), at = was ? { left: was.win.style.left, top: was.win.style.top } : { left: `${Math.max(84, innerWidth - 640 - live.size * 24)}px`, top: `${150 + live.size * 24}px` };
  const win = h('section', { class: 'pl-win', hidden: true, 'aria-label': p.name, style: at, onpointerdown: () => { win.style.zIndex = ++front > 38 ? (front = 21) : front; } }, h('header', { onpointerdown: (e) => { if (e.target.closest('button')) return; const x = win.offsetLeft, y = win.offsetTop; drag(e, { cursor: 'grabbing', move: (dx, dy) => { win.style.left = `${x + dx}px`; win.style.top = `${y + dy}px`; keepIn(f); } }); } }, icon(pick(p.icon), 15), h('strong', { class: 'grow clip' }, p.name), p.dev ? iconBtn('refresh-cw', 'Load it again', () => reload(p.id), { size: 14 }) : null, iconBtn('x', 'Close', () => { win.hidden = true; }, { size: 14 })), frame);
  Object.assign(f, { win, frame }); live.set(p.id, f); box.append(win);
}
const unload = (id) => { const f = live.get(id); f?.win.remove(); live.delete(id); return f; };
async function refresh(again) {
  list = await call('plugin.list').catch(() => []);
  for (const id of [...live.keys()]) if (!list.some((p) => p.id === id && p.on && p.yes)) unload(id);
  for (const p of list) if (p.on && p.yes && (!live.has(p.id) || p.id === again)) load(p, unload(p.id)); told();
}
export async function reload(id) { logs.delete(id); await refresh(id); const p = list.find((x) => x.id === id); if (p?.problem) note(id, 'error', p.problem); }
export function initPlugins() {
  box = document.body.appendChild(h('div', { id: 'plugins' })); addEventListener('message', onMessage); addEventListener('resize', () => live.forEach(keepIn));
  const soon = new Map(); hear('plugin', ({ id }) => { clearTimeout(soon.get(id)); soon.set(id, setTimeout(() => reload(id), 250)); });
  st.on('sel', () => event('select', [...state.sel])); st.on('page', () => event('page', st.page().id)); st.on('doc', debounce(() => { if (state.project) event('change'); }, 200)); st.on('open', () => event('project', state.project.name));
  new MutationObserver(() => running().forEach((p) => tell(live.get(p.id), { look: look() }))).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return refresh();
}
export const openers = () => running().filter((p) => live.get(p.id).panel).map((p) => ({ label: live.get(p.id).title, icon: pick(p.icon), press: () => open(p.id) }));

// ---- turning one on
const asksFor = (p) => [p.can.includes('change') ? ['pencil', 'See and change the project you have open, including adding code to its pages'] : p.can.includes('read') ? ['eye', 'See the project you have open'] : null, ...p.internet.map((u) => ['globe', `Talk to ${u.replace(/^https?:\/\//, '')}${p.can.length ? ', and send it what it sees' : ''}`])].filter(Boolean);
const allow = (p) => new Promise((done) => {
  let yes = false; const l = asksFor(p);
  dialog(`Turn on ${p.name}?`, [p.by ? h('p', { class: 'dimtext' }, `Made by ${p.by}`) : null, p.about ? h('p', {}, p.about) : null, l.length ? h('p', {}, 'It wants to:') : h('p', {}, 'It doesn’t ask to see your project or use the internet.'), h('ul', { class: 'pl-asks' }, l.map(([ic, t]) => h('li', {}, icon(ic, 15), h('span', {}, t)))), h('p', { class: 'hint' }, 'It can’t reach your files, your keys, or anything else. If it starts asking for more, it stops until you agree.')], [['Cancel', () => {}], ['Turn on', () => { yes = true; }, 'primary']], { onclose: () => done(yes) });
});
async function turn(p, on) {
  if (on && !p.yes && !(await allow(p))) return false;
  try { await (on ? call('plugin.switch', { id: p.id, on: true, asks: p.asks }) : call('plugin.off', { id: p.id })); if (on) logs.delete(p.id); await refresh(); return true; } catch (e) { toast(e.message); await refresh(); return false; }
}
async function added(id) { if (!id) return; await refresh(); const p = list.find((x) => x.id === id); if (!p) return; if (p.problem) return toast(p.problem); if (await turn(p, true)) { for (let i = 0; i < 30 && !live.get(id)?.panel; i++) await new Promise((r) => setTimeout(r, 60)); if (state.project) open(id); else toast(`${p.name} is on. Open a project to use it.`); } }
export async function addPlugin(how, files) { try { await added(await call('plugin.add', { how }, files)); } catch (e) { toast(e.message); } }
export const isPlugin = (files) => [...(files || [])].some((f) => /\.webbyplugin$/i.test(f.name));

// ---- the window. tryOut opens a project made for trying things
export function pluginsDialog(tryOut) {
  const rows = h('div', { class: 'pl-list' }), opened = new Set();
  const says = (p) => { const l = logs.get(p.id) || [], bad = l.filter((x) => x.kind === 'error').length; return [h('button', { class: `link ${bad ? 'bad' : ''}`, 'aria-expanded': String(opened.has(p.id)), onclick: () => { opened.has(p.id) ? opened.delete(p.id) : opened.add(p.id); draw(); } }, bad ? `${bad} error${bad > 1 ? 's' : ''}` : `Messages${l.length ? ` (${l.length})` : ''}`), opened.has(p.id) ? h('div', { class: 'pl-log mono' }, l.length ? l.map((x) => h('div', { class: x.kind }, h('time', {}, x.at.toLocaleTimeString([], { hour12: false })), h('span', {}, x.text))) : h('p', { class: 'dimtext' }, 'Nothing yet. Whatever the plugin writes with console.log, and any mistakes in it, show up here.')) : null]; };
  const more = (p) => (e) => menu(e.currentTarget, [live.get(p.id)?.panel ? ['Open it', () => { close(); open(p.id); }, { icon: 'panel-top', off: !state.project }] : null, ['Load it again', () => reload(p.id), { icon: 'refresh-cw', off: !p.on }], ['Show its folder', () => call('shell.folder', { path: p.dir }), { icon: 'folder-open' }], ['Save as a file to share…', async () => { try { if (await call('plugin.pack', { id: p.id })) toast('Saved. Anyone with Webby can add it.'); } catch (x) { toast(x.message); } }, { icon: 'package', off: !!p.problem }], '-',
    ['Remove', async () => { if (await confirmBox(`Remove ${p.name}`, p.dev ? 'Webby forgets it. Its folder stays where it is.' : 'It moves to the Recycle Bin.', 'Remove', true)) { await call('plugin.remove', { id: p.id }); logs.delete(p.id); await refresh(); } }, { danger: true }]]);
  const draw = () => {
    if (!rows.isConnected && rows.dataset.on) { redraw = null; return; } const top = new Map([...rows.querySelectorAll('.pl-log')].map((x) => [x.parentElement.dataset.id, x.scrollTop + x.clientHeight >= x.scrollHeight - 4 ? -1 : x.scrollTop]));
    rows.replaceChildren(...(list.length ? list.map((p) => h('div', { class: 'pl-row', 'data-id': p.id }, h('div', { class: 'pl-top' }, icon(pick(p.icon), 18), h('div', { class: 'grow' }, h('strong', {}, p.name), h('small', { class: 'clip' }, [p.version, p.by && `by ${p.by}`, p.dev && 'from your folder'].filter(Boolean).join(', '))), iconBtn('ellipsis', `More for ${p.name}`, more(p), { size: 15 }), p.problem ? null : toggle({ value: p.on && p.yes, label: `Turn ${p.name} on`, set: (v) => turn(p, v) })), p.problem ? h('p', { class: 'pl-bad' }, p.problem) : p.about ? h('p', { class: 'hint' }, p.about) : null, p.on && !p.yes && !p.problem ? h('p', { class: 'pl-bad' }, 'It’s asking for something new, so it’s off until you turn it on again.') : null, ...(p.on || logs.get(p.id)?.length ? says(p) : [])))
      : [h('p', { class: 'hint' }, 'Plugins add your own panels, buttons and tools to Webby. Make one in JavaScript, or add one somebody gave you.')]));
    rows.querySelectorAll('.pl-log').forEach((x) => { const t = top.get(x.parentElement.dataset.id) ?? -1; x.scrollTop = t < 0 ? x.scrollHeight : t; });
  };
  const make = () => { const i = h('input', { class: 'in', value: 'My plugin', maxlength: 40 }); dialog('New plugin', h('label', { class: 'field' }, 'Name', i, h('small', {}, 'It starts as a small working example with a guide, in Documents\\Webby\\Plugins. Save a file in there and Webby loads it again by itself.')), [['Cancel', () => {}], ['Make it', async () => { try { const id = await call('plugin.new', { name: i.value.trim() || 'My plugin' }); await refresh(); if (await turn(list.find((p) => p.id === id), true)) { close(); if (!state.project) await tryOut(); for (let k = 0; k < 40 && !live.get(id)?.panel; k++) await new Promise((r) => setTimeout(r, 60)); open(id); call('shell.folder', { path: list.find((p) => p.id === id).dir }); } } catch (e) { toast(e.message); return false; } }, 'primary']]); i.select(); };
  const close = dialog('Plugins', [rows, h('div', { class: 'pl-add' }, h('button', { class: 'btn', onclick: make }, icon('plus', 14), 'New plugin'), h('button', { class: 'btn', onclick: () => addPlugin('folder') }, icon('folder-open', 14), 'Add a folder'), h('button', { class: 'btn', onclick: () => addPlugin('file') }, icon('package-open', 14), 'Add a file')), h('p', { class: 'hint' }, 'Trying one out? ', h('button', { class: 'link', onclick: async () => { close(); await tryOut(); } }, 'Open a test project'), 'so your own sites stay as they are.')], [['Done', () => {}, 'primary']], { width: 540, onclose: () => { redraw = null; } });
  draw(); rows.dataset.on = 1; redraw = draw; refresh();
}
