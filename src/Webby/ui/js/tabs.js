import { h, $, icon } from './util.js';
import * as st from './store.js';
import { call, filesDone } from './host.js';
import { iconBtn } from './controls.js';
import { pack, unpack } from './library.js';
const { state } = st;

let tabs = [], act, moving = false;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const current = () => (state.project ? tabs.find((t) => same(t.path, state.path)) : null);
export const openTabs = () => tabs;

// act: { open(path), enter(res, view), home(), flush(), remember(paths), fail(e) }
export function initTabs(actions, saved = []) {
  act = actions;
  tabs = saved.filter((t) => t?.path).map(({ path, name }) => ({ path, name }));
  ['doc', 'page', 'save'].forEach((e) => st.on(e, () => { const t = current(); if (t && t.name !== state.project.name) { t.name = state.project.name; draw(); } }));
  draw();
}
const keep = () => act.remember(tabs.map(({ path, name }) => ({ path, name })));

// put the open project away with its place and undo steps
export async function leave() {
  if (!state.project) return;
  await filesDone(); await act.flush();
  const t = current(); if (!t) return;
  if (state.clipboard && same(state.clipFrom || '', state.path)) { const pr = state.project, pg = st.page(), list = state.assets; state.clipPack = state.clipboard.map((n) => pack(n, pr, pg, list)); }
  t.view = st.stash();
}
export function entered() {
  const t = current(); if (t) t.name = state.project.name; else tabs.push({ path: state.path, name: state.project.name });
  keep(); draw();
}
async function once(fn) { if (moving) return; moving = true; try { await fn(); } catch (e) { act.fail(e); } finally { moving = false; draw(); } }

export const goTab = (t) => once(async () => {
  if (!t || t === current()) return;
  await leave();
  try { act.enter(await act.open(t.path), t.view); } catch (e) {
    tabs = tabs.filter((x) => x !== t); keep();
    if (!state.project) act.home(); throw e;
  }
});
export const closeTab = (t = current()) => once(async () => {
  if (!t) return;
  const i = tabs.indexOf(t), here = t === current();
  if (here) { await filesDone(); await act.flush(); }
  tabs.splice(i, 1); keep();
  if (!here) return;
  const next = tabs[i] || tabs[i - 1];
  if (next) { try { return act.enter(await act.open(next.path), next.view); } catch (e) { act.fail(e); } }
  await act.home();
});
export const stepTab = (d) => { if (tabs.length) goTab(tabs[(tabs.indexOf(current()) + d + tabs.length) % tabs.length]); };
export const tabAt = (path) => tabs.find((t) => same(t.path, path));

// copied in one project, pasted in another: its pictures, fonts and styles come too
export async function paste() {
  if (state.clipboard && state.clipPack && !same(state.clipFrom || '', state.path)) {
    const from = state.clipFrom, nodes = [];
    for (const p of state.clipPack) { const n = structuredClone(p.item.node); await unpack(p.item, n, await call('assets.bring', { from, files: p.files })); nodes.push(n); }
    Object.assign(state, { clipboard: nodes, clipFrom: state.path, clipPack: null });
  }
  st.paste();
}

export function draw() {
  const bar = $('#tabs'), on = current(), home = !state.project;
  bar.hidden = !tabs.length; document.body.classList.toggle('has-tabs', tabs.length > 0);
  bar.replaceChildren(
    iconBtn('house', 'Start', () => once(act.home), { on: home, size: 15 }),
    h('div', { class: 'tabs-in', role: 'tablist', 'aria-label': 'Open projects', onwheel: (e) => { e.currentTarget.scrollLeft += e.deltaY; } }, tabs.map((t) => h('div', { class: `ptab ${t === on ? 'on' : ''}`, onauxclick: (e) => { if (e.button === 1) { e.preventDefault(); closeTab(t); } } },
      h('button', { class: 'clip', role: 'tab', 'aria-selected': String(t === on), title: t.path, onclick: () => goTab(t) }, t.name || t.path.split('\\').pop()),
      iconBtn('x', `Close ${t.name}`, () => closeTab(t), { size: 12 })))),
    iconBtn('plus', 'Open another project', () => once(act.home), { size: 15 }));
  bar.querySelector('.ptab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}
