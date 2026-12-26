// Packs: part of the library in one file, to share. Making one, and looking a stranger's over before it's let in.
import { h, icon } from './util.js';
import * as M from './model.js';
import { call } from './host.js';
import { dialog, toast } from './controls.js';
import { NODES } from './logic-nodes.js';
import { shapeOf, expand } from './logic-own.js';

export const KINDS = { '': ['component', 'Component'], step: ['workflow', 'Logic step'], starter: ['layout-template', 'Starter'] };
export const kindOf = (x) => KINDS[x.kind || ''] || KINDS[''];

// ---- is it put together the way Webby expects? Throws if not
const no = () => { throw new Error('damaged'); };
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : no()), str = (x) => (typeof x === 'string' ? x : no()), list = (x) => (Array.isArray(x) ? x : no()), maybe = (x, f) => (x === undefined || x === null ? x : f(x));
const PLAIN = /^[\w~-]{1,120}$/, plain = (x) => (PLAIN.test(str(x)) ? x : no());
function tree(root) {
  let count = 0; const ids = new Set();
  const go = (n, deep) => {
    obj(n); if (deep > 200 || ++count > 40000 || !Object.hasOwn(M.TYPES, str(n.type))) no(); plain(n.id); if (ids.has(n.id)) no(); ids.add(n.id);
    str(n.name); maybe(n.cls, (c) => c === '' || plain(c)); maybe(n.tag, (t) => /^[a-z][a-z0-9-]{0,30}$/i.test(str(t)) || no()); maybe(n.html, str); maybe(n.css, str); obj(n.fx);
    for (const [k, v] of Object.entries(obj(n.attrs))) if (!/^[\w:.-]{1,60}$/.test(k) || (v !== null && typeof v === 'object')) no();
    for (const s of Object.values(obj(n.styles))) for (const v of Object.values(obj(s))) if (v !== null && typeof v === 'object') no();
    maybe(n.classes, (l) => list(l).forEach(plain)); maybe(n.anims, (l) => list(l).forEach((a) => { obj(a); obj(a.tracks); })); maybe(n.actions, (l) => list(l).forEach(obj));
    if (M.TYPES[n.type].leaf) maybe(n.children, no); else list(n.children).forEach((c) => go(c, deep + 1));
  };
  go(root, 0);
}
function graph(l) {
  list(l.nodes).forEach((n) => { obj(n); plain(n.id); if (!Object.hasOwn(NODES, str(n.t)) && n.t !== 'own') no(); obj(n.p); if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) no(); });
  list(l.wires).forEach((w) => { obj(w); [w.from, w.port, w.to, w.into].forEach(str); }); list(l.vars).forEach((v) => { obj(v); plain(v.id); str(v.name); });
}
function step(s) {
  obj(s); plain(s.id); str(s.name); graph(s); list(s.start).forEach(str);
  list(s.ins).forEach((i) => { obj(i); str(i.k); str(i.l); if (!['val', 'el', 'var'].includes(i.t)) no(); list(i.to).forEach(list); }); list(s.outs).forEach((o) => { list(o); str(o[0]); str(o[1]); list(o[2]).forEach(list); }); list(s.gives).forEach((g) => list(g).forEach(str));
}
const font = (f) => { obj(f); str(f.family); str(f.file); };
function whole(pr) {
  obj(pr); obj(pr.theme); list(pr.theme.colors).forEach((c) => { obj(c); plain(c.key); str(c.value); }); obj(pr.theme.fonts); if (!list(pr.pages).length) no(); list(pr.fonts).forEach(font);
  for (const k of ['css', 'js', 'head']) str(pr[k]); for (const k of ['blocks', 'external']) list(pr[k]); obj(pr.libs);
  pr.pages.forEach((p) => { obj(p); plain(p.id); str(p.name); if (!/^[\w./-]{1,200}$/.test(str(p.slug)) || p.slug.includes('..')) no(); for (const k of ['title', 'desc', 'head', 'css', 'js']) str(p[k]); tree(p.root); if (p.root.type !== 'page') no(); maybe(p.logic, graph); });
  maybe(pr.steps, (l) => list(l).forEach(step)); maybe(pr.components, (l) => list(l).forEach((c) => { obj(c); str(c.name); }));
}
// a project from a pack, with anything Webby needs filled in
export const readStarter = (text, name) => { const pr = { ...M.newProject(name), ...obj(JSON.parse(text)), name }; whole(pr); return pr; };
export function sound(x) {
  try {
    if (x.kind === 'starter') readStarter(x.project, x.name);
    else if (x.kind === 'step') { step(x.step); maybe(x.more, (l) => list(l).forEach(step)); shapeOf(x.step); const l = expand({ vars: [], wires: [], nodes: [{ id: 'a', t: 'own', x: 0, y: 0, p: { step: x.step.id, shape: shapeOf(x.step) } }] }, [x.step, ...(x.more || [])]); list(l.nodes); }
    else { tree(x.node); if (x.node.type === 'page') no(); maybe(x.css, str); maybe(x.fonts, (l) => list(l).forEach(font)); }
    return true;
  } catch { return false; }
}

// ---- does it bring code that would run on a finished site?
const RUNS = /<\s*(script|iframe|object|embed)\b|\bon[a-z]{3,}\s*=|(javascript|vbscript)\s*:|srcdoc/i;
export function hasCode(x) {
  const inTree = (root) => { let hit = false; M.walk(root, (n) => { if (n.type === 'embed' || n.live || RUNS.test(n.html || '') || Object.entries(n.attrs).some(([k, v]) => /^(on|srcdoc)/i.test(k) || /^\s*(javascript|vbscript|data:text)/i.test(String(v)))) hit = true; }); return hit; };
  const inGraph = (l) => !!l?.nodes.some((n) => n.t === 'code');
  if (x.kind === 'step') return [x.step, ...(x.more || [])].some(inGraph);
  if (x.kind !== 'starter') return inTree(x.node);
  const pr = readStarter(x.project, x.name); return !!(pr.js.trim() || pr.head.trim() || pr.external.length || pr.data?.apis?.length || (pr.steps || []).some(inGraph) || pr.pages.some((p) => p.js.trim() || p.head.trim() || inGraph(p.logic) || inTree(p.root)));
}

// ---- windows
const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
export const counted = (l) => [['', 'component'], ['step', 'Logic step'], ['starter', 'starter']].map(([k, w]) => [l.filter((x) => (x.kind || '') === k).length, w]).filter(([n]) => n).map(([n, w]) => many(n, w)).join(', ');
const rowOf = (x, on, set, note) => h('label', {}, h('input', { type: 'checkbox', checked: on, disabled: !set, onchange: (e) => set(e.target.checked) }), icon(kindOf(x)[0], 15), h('span', { class: 'grow clip', title: x.name }, x.name), note ? h('small', {}, note) : null);

// items: the library. first: the folder it was opened from, if any
export function makePack(items, first) {
  if (!items.length) return toast('Save something to your library first, then you can put it in a pack.');
  const on = new Set(items.filter((x) => first !== undefined && (x.group || '') === first).map((x) => x.id)), groups = [...new Set(items.map((x) => x.group || ''))].sort((a, b) => (b === first) - (a === first) || a.localeCompare(b));
  const name = h('input', { class: 'in', value: first || '', placeholder: 'Game pack', maxlength: 60 }), by = h('input', { class: 'in', placeholder: 'Leave empty if you like', maxlength: 60 }), about = h('input', { class: 'in', placeholder: 'What’s in it, or how to use it', maxlength: 400 });
  const box = h('div', { class: 'imp-pages lib-pick' }), count = h('span', { class: 'grow dimtext' }), say = () => { count.textContent = on.size ? counted(items.filter((x) => on.has(x.id))) : 'Nothing chosen yet'; };
  const fill = () => { box.replaceChildren(...groups.flatMap((g) => [groups.length > 1 || g ? h('h3', {}, g || 'Not in a folder') : null, ...items.filter((x) => (x.group || '') === g).map((x) => rowOf(x, on.has(x.id), (v) => { v ? on.add(x.id) : on.delete(x.id); say(); }))]).filter(Boolean)); say(); };
  fill(); const all = (v) => () => { items.forEach((x) => (v ? on.add(x.id) : on.delete(x.id))); fill(); };
  dialog('Make a pack', [h('p', { class: 'hint' }, 'A pack is one file you can give to anyone with Webby. Pictures and fonts go with it, so only share what you’re allowed to.'), h('label', { class: 'field' }, 'Name', name), h('label', { class: 'field' }, 'Made by', by), h('label', { class: 'field' }, 'About', about), h('div', { class: 'tr-tools' }, count, h('button', { class: 'link', onclick: all(true) }, 'All'), h('button', { class: 'link', onclick: all(false) }, 'None')), box], [['Cancel', () => {}], ['Save pack', async () => {
    if (!name.value.trim()) { name.focus(); return false; } if (!on.size) { toast('Choose something to put in it.'); return false; }
    try { const to = await call('pack.make', { ids: items.filter((x) => on.has(x.id)).map((x) => x.id), name: name.value.trim(), by: by.value.trim(), about: about.value.trim() }); if (!to) return false; toast('Your pack is ready.', ['Show it', () => call('pack.reveal').catch(() => {})]); } catch (e) { toast(e.message); return false; }
  }, 'primary']], { width: 480 });
}

// files: something dropped on the window. done(list) gets the library afterwards
export async function installPack(items, done, files, args = {}) {
  let p; try { p = await call('pack.open', args, files); } catch (e) { return toast(e.message); } if (!p) return;
  const good = p.items.filter(sound), bad = p.items.length - good.length + p.skipped; let kept = false;
  if (!good.length) { call('pack.cancel').catch(() => {}); return toast('That pack is damaged, so nothing was added.'); }
  const on = new Set(good.map((x) => x.at)), code = new Set(good.filter(hasCode).map((x) => x.at)), taken = new Set(items.map((x) => (x.group || '').toLowerCase())), was = items.filter((x) => (x.group || '').toLowerCase() === p.name.toLowerCase());
  let spare = p.name; for (let i = 2; taken.has(spare.toLowerCase()); i++) spare = `${p.name} ${i}`;
  const where = h('select', { class: 'in' }, h('option', { value: 'new' }, `Keep both, and call this one ${spare}`), h('option', { value: 'swap' }, `Replace the ${was.length} already in ${p.name}`));
  dialog(`Install ${p.name}`, [
    p.by ? h('p', { class: 'dimtext' }, `Made by ${p.by}`) : null, p.about ? h('p', {}, p.about) : null, h('p', { class: 'hint' }, `${counted(good)}. ${good.length === 1 ? 'It goes' : 'They go'} in a folder in your library, ready for any project.`),
    h('div', { class: 'imp-pages lib-pick' }, good.map((x) => rowOf(x, true, (v) => (v ? on.add(x.at) : on.delete(x.at)), code.has(x.at) ? 'has code' : ''))),
    code.size ? h('p', { class: 'imp-warn' }, `${code.size === good.length ? (code.size === 1 ? 'This has' : 'These have') : `${code.size} of these ${code.size === 1 ? 'has' : 'have'}`} code that would run on your finished site and for its visitors. Only install ${code.size === 1 ? 'it' : 'them'} if you trust whoever made this pack.`) : null,
    bad ? h('p', { class: 'hint' }, `${many(bad, 'thing')} in this pack ${bad === 1 ? 'was' : 'were'} left out, because Webby can’t use ${bad === 1 ? 'it' : 'them'}.`) : null,
    was.length ? h('label', { class: 'field' }, `You already have a folder called ${p.name}`, where, h('small', {}, 'Replaced ones go to the Recycle Bin. Copies on your pages stay.')) : null,
  ], [['Cancel', () => {}], ['Install', async () => {
    if (!on.size) { toast('Choose something to install.'); return false; } const swap = was.length && where.value === 'swap';
    try { const l = await call('pack.install', { token: p.token, keep: [...on], group: swap ? was[0].group : spare, replace: swap ? was.map((x) => x.id) : [] }); kept = true; done(l, swap ? was[0].group : spare); } catch (e) { toast(e.message); return false; }
  }, 'primary']], { width: 480, onclose: () => { if (!kept) call('pack.cancel').catch(() => {}); } });
}
export const isPack = (files) => [...(files || [])].some((f) => /\.webbypack$/i.test(f.name));
