// Screens: the parts of one page that aren't all there at once, such as a menu, an error or a second step.
// They only sort what the canvas shows. page.screens: [{ id, name }], and node.screens: the ids it is on. None means every screen.
import { h, icon, uid } from './util.js';
import * as M from './model.js';
import * as st from './store.js';
import { menu, select, dialog, confirmBox, toast, iconBtn } from './controls.js';
const { state } = st;
let bar, shown;

export const screensOf = () => st.page().screens || [];
export const screensFor = (n) => screensOf().filter((s) => n.screens?.includes(s.id));
const nameIn = (id) => screensOf().find((s) => s.id === id)?.name || `all of ${st.page().name}`;

export function initScreens(host) {
  bar = host;
  ['doc', 'page', 'screen'].forEach((e) => st.on(e, draw));
  st.on('sel', () => { follow(); draw(); });
}
// choosing something that is on another screen goes to that screen
export function follow() {
  if (!state.project || !st.screen() || !state.sel.length) return;
  const p = st.page(), path = M.pathTo(st.root(), state.sel.at(-1)), seen = (s) => !path.some((n) => M.offScreen(p, n, s));
  if (!seen(st.screen())) st.setScreen(screensOf().find((s) => seen(s.id))?.id || '');
}

function draw() {
  if (!bar) return;
  const l = state.project ? screensOf() : [], now = l.length ? st.screen() : '';
  bar.hidden = !l.length; if (!l.length) return bar.replaceChildren();
  const had = bar.contains(document.activeElement) ? document.activeElement.dataset.screen : undefined, x = bar.querySelector('.scr-list')?.scrollLeft || 0;
  const tab = (id, name) => h('button', { class: id === now ? 'on' : '', role: 'tab', 'aria-selected': String(id === now), 'data-screen': id, title: `Show only ${name}`, onclick: () => st.setScreen(id), oncontextmenu: (e) => { e.preventDefault(); options({ x: e.clientX, y: e.clientY }, id); }, ondblclick: () => rename(id) }, name);
  const list = h('div', { class: 'scr-list', role: 'tablist', 'aria-label': 'Screens on this page', onwheel: (e) => { if (!e.deltaX) list.scrollLeft += e.deltaY; } }, l.map((s) => tab(s.id, s.name)));
  const page = st.page(), first = page === state.project.pages[0];
  bar.replaceChildren(h('button', { class: `scr-page ${now ? '' : 'on'}`, 'aria-pressed': String(!now), 'data-screen': '', title: `Show all of ${page.name} at once`, onclick: () => st.setScreen('') }, icon(first ? 'house' : 'file', 14), h('span', {}, page.name)), list, now ? iconBtn('ellipsis', `Options for ${nameIn(now)}`, (e) => options(e.currentTarget, now), { size: 15 }) : '', iconBtn('plus', 'Add a screen', () => addScreen(), { size: 15 }));
  list.scrollLeft = x; if (now !== shown) { shown = now; list.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } if (had !== undefined) [...bar.querySelectorAll('[data-screen]')].find((b) => b.dataset.screen === had)?.focus();
}

function options(at, id) {
  const l = screensOf(), i = l.findIndex((s) => s.id === id), move = (d) => () => st.commit(() => { const a = st.page().screens; a.splice(i + d, 0, a.splice(i, 1)[0]); });
  const picked = st.topPicks(), all = picked.length && picked.every((n) => n.screens?.includes(id));
  menu(at, [picked.length ? [all ? 'Take the selected element off' : 'Put the selected element on it', () => put(id, !all), { icon: all ? 'minus' : 'plus' }] : null, ['Rename', () => rename(id), { icon: 'pencil' }], ['Move left', move(-1), { off: i === 0 }], ['Move right', move(1), { off: i === l.length - 1 }], '-', ['Delete', () => remove(id), { danger: true }]]);
}
const ask = (title, value, yes, done, more) => { const i = h('input', { class: 'in', value, maxLength: 60 }); dialog(title, [h('label', { class: 'field' }, 'Name', i), more], [['Cancel', () => {}], [yes, () => { if (!i.value.trim()) return false; done(i.value.trim()); }, 'primary']]); i.select(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.closest('.dialog').querySelector('.primary').click(); } }); };
const rename = (id) => ask('Rename the screen', nameIn(id), 'Rename', (name) => st.commit(() => { screensOf().find((s) => s.id === id).name = name; }));

export function addScreen(then) {
  const picked = st.topPicks(), tick = h('input', { type: 'checkbox', checked: true }), name = picked.length === 1 ? picked[0].name : `Screen ${screensOf().length + 1}`;
  ask('Add a screen', name, 'Add screen', (v) => {
    const s = { id: uid(), name: v }; st.commit(() => { (st.page().screens ||= []).push(s); if (picked.length && tick.checked) picked.forEach((n) => on(n, s.id, true)); });
    st.setScreen(s.id); follow(); then?.(s.id);
  }, [picked.length ? h('label', { class: 'do-tick' }, tick, picked.length === 1 ? `Put ${picked[0].name} on it` : `Put the ${picked.length} selected elements on it`) : null, h('p', { class: 'hint' }, `A screen is a part of ${st.page().name}, such as a menu, a pop-up or a second step, that you can edit on its own. It has no web address. If it needs one, add a page instead.`), h('p', { class: 'hint' }, 'Screens only change what you see here. To switch between them on your site, use Go to screen in Actions or Logic.')]);
}
// the box in Logic and Actions that says which screen to go to. back puts the box right if no screen gets made
export const screenSelect = (v, set, back) => select({ value: screensOf().some((s) => s.id === v) ? v : '', ph: 'Choose…', options: [...screensOf().map((s) => [s.id, s.name]), ['+', 'New screen…']], set: (x) => { if (x !== '+') return set(x); back(); addScreen(set); } });
async function remove(id) {
  if (!await confirmBox('Delete this screen?', `Everything on “${nameIn(id)}” stays on the page. Only the screen goes.`, 'Delete screen', true)) return;
  st.commit(() => { const p = st.page(); p.screens = p.screens.filter((s) => s.id !== id); if (!p.screens.length) delete p.screens; M.walk(p.root, (n) => { on(n, id, false); }); });
  st.setScreen('');
}
function on(n, id, yes) { const l = (n.screens || []).filter((x) => x !== id); if (yes) l.push(id); if (l.length) n.screens = l; else delete n.screens; }
export function put(id, yes) {
  const l = st.topPicks(); if (!l.length) return;
  st.commit(() => l.forEach((n) => on(n, id, yes)));
  const was = st.screen(); follow(); if (st.screen() !== was) toast(`Now on ${nameIn(st.screen())}.`);
}
// what the inspector and the right-click menu offer
export function screenMenu(at) {
  const l = st.topPicks(); if (!l.length) return;
  const all = (id) => l.every((n) => n.screens?.includes(id)), none = l.every((n) => !screensFor(n).length);
  menu(at, [screensOf().length ? ['Every screen', () => { st.commit(() => l.forEach((n) => { delete n.screens; })); }, { on: none }] : null, ...screensOf().map((s) => [s.name, () => put(s.id, !all(s.id)), { on: all(s.id) }]), screensOf().length ? '-' : null, ['New screen…', () => addScreen(), { icon: 'plus' }]]);
}
// the button at the top: the first screen, or a way to jump between them
export const topMenu = (at) => (screensOf().length ? menu(at, [[`All of ${st.page().name}`, () => st.setScreen(''), { on: !st.screen() }], ...screensOf().map((s) => [s.name, () => st.setScreen(s.id), { on: st.screen() === s.id }]), '-', ['Add a screen…', () => addScreen(), { icon: 'plus' }]]) : addScreen());
